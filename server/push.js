import crypto from 'node:crypto';
import webpush from 'web-push';
import { query, queryAll, queryOne } from './db.js';
import { getLocalParts, isWithinQuietHours } from './dates.js';

let configuredVapid = null;

export async function ensureVapidKeys() {
  if (configuredVapid) return configuredVapid;

  let publicKey = process.env.VAPID_PUBLIC_KEY;
  let privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || 'mailto:admin@hudi-habit-tracker.local';

  if (!publicKey || !privateKey) {
    const pubRow = await queryOne(`SELECT value FROM server_secrets WHERE key = 'vapid_public_key'`);
    const privRow = await queryOne(`SELECT value FROM server_secrets WHERE key = 'vapid_private_key'`);

    if (pubRow?.value && privRow?.value) {
      publicKey = pubRow.value;
      privateKey = privRow.value;
    } else {
      const generated = webpush.generateVAPIDKeys();
      publicKey = generated.publicKey;
      privateKey = generated.privateKey;
      const now = new Date().toISOString();
      await query(
        `INSERT INTO server_secrets (key, value, created_at)
         VALUES ($1, $2, $3)
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
        ['vapid_public_key', publicKey, now]
      );
      await query(
        `INSERT INTO server_secrets (key, value, created_at)
         VALUES ($1, $2, $3)
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
        ['vapid_private_key', privateKey, now]
      );
    }
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);
  configuredVapid = { publicKey, subject };
  return configuredVapid;
}

export async function getPublicVapidKey() {
  const cfg = await ensureVapidKeys();
  return cfg.publicKey;
}

export function validatePushSubscription(sub) {
  if (!sub || typeof sub !== 'object') return { valid: false, error: 'Invalid subscription payload' };
  const endpoint = sub.endpoint;
  const p256dh = sub.keys?.p256dh;
  const auth = sub.keys?.auth;

  if (typeof endpoint !== 'string' || !endpoint.startsWith('https://')) {
    return { valid: false, error: 'Subscription endpoint must be a valid HTTPS URL' };
  }
  try {
    new URL(endpoint);
  } catch {
    return { valid: false, error: 'Malformed subscription endpoint URL' };
  }
  if (typeof p256dh !== 'string' || p256dh.length < 16) {
    return { valid: false, error: 'Missing or invalid p256dh key' };
  }
  if (typeof auth !== 'string' || auth.length < 8) {
    return { valid: false, error: 'Missing or invalid auth key' };
  }

  return {
    valid: true,
    endpoint,
    p256dh,
    auth,
    expirationTime: sub.expirationTime ? String(sub.expirationTime) : null,
  };
}

export async function getUserPreferences(userId) {
  let row = await queryOne(`SELECT * FROM notification_preferences WHERE user_id = $1`, [userId]);
  if (!row) {
    const now = new Date().toISOString();
    await query(
      `INSERT INTO notification_preferences (user_id, updated_at)
       VALUES ($1, $2) ON CONFLICT (user_id) DO NOTHING`,
      [userId, now]
    );
    row = await queryOne(`SELECT * FROM notification_preferences WHERE user_id = $1`, [userId]);
  }
  return {
    userId: row.user_id,
    pushEnabled: Boolean(row.push_enabled),
    habitsEnabled: Boolean(row.habits_enabled),
    goalsEnabled: Boolean(row.goals_enabled),
    challengesEnabled: Boolean(row.challenges_enabled),
    disciplineEnabled: Boolean(row.discipline_enabled),
    achievementsEnabled: Boolean(row.achievements_enabled),
    quietHoursEnabled: Boolean(row.quiet_hours_enabled),
    quietStart: row.quiet_start,
    quietEnd: row.quiet_end,
    morningTime: row.morning_time,
    eveningTime: row.evening_time,
    weeklyReviewDay: Number(row.weekly_review_day),
    weeklyReviewTime: row.weekly_review_time,
    updatedAt: row.updated_at,
  };
}

function isCategoryEnabled(prefs, category) {
  if (category === 'habits') return prefs.habitsEnabled;
  if (category === 'goals') return prefs.goalsEnabled;
  if (category === 'challenges') return prefs.challengesEnabled;
  if (category === 'discipline') return prefs.disciplineEnabled;
  if (category === 'achievements') return prefs.achievementsEnabled;
  return true;
}

export async function createAndDispatchNotification({
  userId,
  category = 'discipline',
  title,
  body,
  url = '/dashboard',
  tag,
  meta = {},
  dedupeKey = null,
  bypassQuietHours = false,
  bypassCategoryCheck = false,
}) {
  await ensureVapidKeys();

  const user = await queryOne(`SELECT id, timezone FROM users WHERE id = $1`, [userId]);
  if (!user) return { skipped: true, reason: 'user_not_found' };

  if (dedupeKey) {
    const existing = await queryOne(
      `SELECT id FROM notification_deliveries WHERE dedupe_key = $1`,
      [dedupeKey]
    );
    if (existing) return { skipped: true, reason: 'duplicate' };
  }

  const prefs = await getUserPreferences(userId);
  if (!bypassCategoryCheck && !isCategoryEnabled(prefs, category)) {
    return { skipped: true, reason: 'category_disabled' };
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const notificationId = crypto.randomUUID();

  await query(
    `INSERT INTO notifications (id, user_id, category, title, body, url, read, meta_json, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, 0, $7, $8)`,
    [notificationId, userId, category, title, body, url, JSON.stringify(meta), nowIso]
  );

  const localNow = getLocalParts(now, user.timezone);
  const inQuietHours =
    !bypassQuietHours &&
    prefs.quietHoursEnabled &&
    isWithinQuietHours(localNow.time, prefs.quietStart, prefs.quietEnd);

  let pushSent = 0;
  let pushFailed = 0;
  let pushRemoved = 0;
  let pushSkippedReason = null;

  if (!prefs.pushEnabled) {
    pushSkippedReason = 'push_disabled';
  } else if (inQuietHours) {
    pushSkippedReason = 'quiet_hours';
  } else {
    const subs = await queryAll(`SELECT * FROM push_subscriptions WHERE user_id = $1`, [userId]);

    if (subs.length === 0) {
      pushSkippedReason = 'no_subscriptions';
    } else {
      const payload = JSON.stringify({
        id: notificationId,
        title,
        body,
        category,
        url,
        tag: tag || `hudi-${category}-${notificationId.slice(0, 8)}`,
        icon: '/icons/icon-192x192.png',
        badge: '/icons/icon-96x96.png',
        timestamp: Date.now(),
      });

      for (const sub of subs) {
        const pushSub = {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        };
        const result = await sendWithRetry(pushSub, payload);
        if (result.ok) {
          pushSent++;
        } else if (result.expired) {
          await query(`DELETE FROM push_subscriptions WHERE id = $1`, [sub.id]);
          pushRemoved++;
        } else {
          pushFailed++;
        }
      }
    }
  }

  if (dedupeKey) {
    try {
      await query(
        `INSERT INTO notification_deliveries (id, user_id, dedupe_key, channel, status, attempts, last_error, sent_at)
         VALUES ($1, $2, $3, $4, $5, 1, $6, $7)
         ON CONFLICT (dedupe_key) DO NOTHING`,
        [
          crypto.randomUUID(),
          userId,
          dedupeKey,
          pushSent > 0 ? 'push+in_app' : 'in_app',
          pushFailed > 0 && pushSent === 0 ? 'partial' : 'sent',
          pushSkippedReason,
          nowIso,
        ]
      );
    } catch {
      // ignore race
    }
  }

  return {
    notificationId,
    pushSent,
    pushFailed,
    pushRemoved,
    pushSkippedReason,
  };
}

async function sendWithRetry(subscription, payload, maxAttempts = 2) {
  let lastErr = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await webpush.sendNotification(subscription, payload, { TTL: 60 * 60 * 12 });
      return { ok: true };
    } catch (err) {
      lastErr = err;
      const status = err?.statusCode;
      if (status === 404 || status === 410) {
        return { ok: false, expired: true, error: err?.message || 'Subscription expired' };
      }
      if (status && status >= 400 && status < 500 && status !== 429) {
        return { ok: false, expired: false, error: err?.message || `HTTP ${status}` };
      }
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 350 * attempt));
      }
    }
  }
  return { ok: false, expired: false, error: lastErr?.message || 'Push delivery failed' };
}
