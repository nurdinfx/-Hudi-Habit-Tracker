import express from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { query, queryAll, queryOne } from './db.js';
import {
  clearSessionCookie,
  createSession,
  getTokenFromRequest,
  hashPassword,
  requireAuth,
  revokeSessionByToken,
  sanitizeUser,
  setSessionCookie,
  verifyPassword,
} from './auth.js';
import {
  addDaysToDateStr,
  getLocalParts,
  getWeekdayOfDateStr,
  normalizeTimezone,
  todayInTimezone,
} from './dates.js';
import {
  awardXp,
  computeChallengeStreak,
  computeHabitStreak,
  evaluateAchievements,
  getAchievementCatalog,
  levelFromXp,
} from './gamification.js';
import {
  createAndDispatchNotification,
  getPublicVapidKey,
  getUserPreferences,
  validatePushSubscription,
} from './push.js';

export const apiRouter = express.Router();

const AVATAR_COLORS = ['#22D3EE', '#6366F1', '#34D399', '#F59E0B', '#FB7185', '#A78BFA', '#38BDF8'];

function parseJsonArray(raw, fallback = []) {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

async function formatHabit(row, userId, timezone) {
  const today = todayInTimezone(timezone);
  const targetDays = parseJsonArray(row.target_days, [0, 1, 2, 3, 4, 5, 6]);
  const todayLog = await queryOne(
    `SELECT * FROM habit_logs WHERE habit_id = $1 AND local_date = $2`,
    [row.id, today]
  );

  const streak = await computeHabitStreak(row, userId, timezone);

  const weekStart = addDaysToDateStr(today, -6);
  const weekLogs = await queryAll(
    `SELECT local_date, completed, count FROM habit_logs
     WHERE habit_id = $1 AND local_date >= $2 AND local_date <= $3`,
    [row.id, weekStart, today]
  );
  const weekMap = new Map(weekLogs.map((l) => [l.local_date, l]));

  const last7Days = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDaysToDateStr(today, -i);
    const l = weekMap.get(d);
    last7Days.push({
      date: d,
      completed: Boolean(l?.completed),
      count: Number(l?.count || 0),
      scheduled: targetDays.includes(getWeekdayOfDateStr(d)),
    });
  }

  const totalRow = await queryOne(
    `SELECT COUNT(*)::int AS cnt FROM habit_logs WHERE habit_id = $1 AND completed = 1`,
    [row.id]
  );

  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    icon: row.icon,
    color: row.color,
    frequency: row.frequency,
    targetDays,
    targetCount: Number(row.target_count),
    unit: row.unit,
    reminderTime: row.reminder_time,
    archived: Boolean(row.archived),
    todayCount: Number(todayLog?.count || 0),
    completedToday: Boolean(todayLog?.completed),
    todayNote: todayLog?.note || '',
    scheduledToday: targetDays.includes(getWeekdayOfDateStr(today)),
    currentStreak: streak.current,
    longestStreak: streak.longest,
    totalCompletions: totalRow?.cnt || 0,
    last7Days,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function formatGoal(row, userId) {
  const milestones = (
    await queryAll(
      `SELECT * FROM goal_milestones WHERE user_id = $1 AND goal_id = $2 ORDER BY sort_order ASC, created_at ASC`,
      [userId, row.id]
    )
  ).map((m) => ({
    id: m.id,
    goalId: m.goal_id,
    title: m.title,
    completed: Boolean(m.completed),
    dueDate: m.due_date,
    completedAt: m.completed_at,
    sortOrder: Number(m.sort_order),
  }));

  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    color: row.color,
    targetDate: row.target_date,
    imageUrl: row.image_url || null,
    status: row.status,
    progress: Number(row.progress),
    milestones,
    completedAt: row.completed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function formatChallenge(row, userId, timezone) {
  const today = todayInTimezone(timezone);
  const checkins = await queryAll(
    `SELECT local_date, completed, note FROM challenge_checkins
     WHERE user_id = $1 AND challenge_id = $2 ORDER BY local_date ASC`,
    [userId, row.id]
  );

  const checkedSet = new Set(checkins.filter((c) => c.completed).map((c) => c.local_date));
  const streak = await computeChallengeStreak(row.id, userId, timezone);
  const progress = Math.min(
    100,
    Math.round((streak.completedDays / Math.max(1, Number(row.duration_days))) * 100)
  );

  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    color: row.color,
    durationDays: Number(row.duration_days),
    startDate: row.start_date,
    endDate: row.end_date,
    imageUrl: row.image_url || null,
    status: row.status,
    reminderTime: row.reminder_time,
    checkedInToday: checkedSet.has(today),
    completedDays: streak.completedDays,
    currentStreak: streak.current,
    longestStreak: streak.longest,
    progress,
    checkins: checkins.map((c) => ({
      date: c.local_date,
      completed: Boolean(c.completed),
      note: c.note,
    })),
    completedAt: row.completed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function formatReminder(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    scheduledDate: row.scheduled_date,
    scheduledTime: row.scheduled_time,
    repeatType: row.repeat_type,
    weekdays: parseJsonArray(row.weekdays, [0, 1, 2, 3, 4, 5, 6]),
    habitId: row.habit_id,
    goalId: row.goal_id,
    enabled: Boolean(row.enabled),
    lastSentAt: row.last_sent_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function recalcGoalProgress(goalId, userId) {
  const goal = await queryOne(`SELECT * FROM goals WHERE id = $1 AND user_id = $2`, [goalId, userId]);
  if (!goal) return null;
  const milestones = await queryAll(
    `SELECT completed FROM goal_milestones WHERE goal_id = $1 AND user_id = $2`,
    [goalId, userId]
  );

  if (milestones.length === 0) return goal;
  const done = milestones.filter((m) => m.completed).length;
  const progress = Math.round((done / milestones.length) * 100);
  const nowIso = new Date().toISOString();
  const status = progress === 100 ? 'completed' : goal.status === 'completed' ? 'active' : goal.status;
  const completedAt = status === 'completed' ? goal.completed_at || nowIso : null;

  await query(
    `UPDATE goals SET progress = $1, status = $2, completed_at = $3, updated_at = $4 WHERE id = $5 AND user_id = $6`,
    [progress, status, completedAt, nowIso, goalId, userId]
  );

  return queryOne(`SELECT * FROM goals WHERE id = $1 AND user_id = $2`, [goalId, userId]);
}

async function performHabitCheckin({ userId, timezone, habitId, localDate, count, completed, note }) {
  const habit = await queryOne(`SELECT * FROM habits WHERE id = $1 AND user_id = $2`, [habitId, userId]);
  if (!habit) return { error: 'Habit not found', status: 404 };

  const targetDate =
    localDate && /^\d{4}-\d{2}-\d{2}$/.test(localDate) ? localDate : todayInTimezone(timezone);

  const existing = await queryOne(
    `SELECT * FROM habit_logs WHERE habit_id = $1 AND local_date = $2`,
    [habitId, targetDate]
  );

  const wasCompleted = Boolean(existing?.completed);
  const newCount =
    typeof count === 'number'
      ? Math.max(0, count)
      : typeof completed === 'boolean'
        ? completed
          ? Number(habit.target_count)
          : 0
        : wasCompleted
          ? 0
          : Number(habit.target_count);
  const newCompleted = typeof completed === 'boolean' ? completed : newCount >= Number(habit.target_count);
  const nowIso = new Date().toISOString();

  if (existing) {
    await query(
      `UPDATE habit_logs
       SET count = $1, completed = $2, note = COALESCE($3, note), completed_at = $4, updated_at = $5
       WHERE id = $6 AND user_id = $7`,
      [
        newCount,
        newCompleted ? 1 : 0,
        note !== undefined ? String(note) : null,
        newCompleted ? existing.completed_at || nowIso : null,
        nowIso,
        existing.id,
        userId,
      ]
    );
  } else {
    await query(
      `INSERT INTO habit_logs (id, user_id, habit_id, local_date, count, completed, note, completed_at, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        crypto.randomUUID(),
        userId,
        habitId,
        targetDate,
        newCount,
        newCompleted ? 1 : 0,
        String(note || ''),
        newCompleted ? nowIso : null,
        nowIso,
        nowIso,
      ]
    );
  }

  let xpResult = null;
  let newAchievements = [];
  if (!wasCompleted && newCompleted) {
    xpResult = await awardXp(userId, 15);
    newAchievements = await evaluateAchievements(userId, timezone);
  } else if (wasCompleted && !newCompleted) {
    xpResult = await awardXp(userId, -15);
  }

  const updatedHabit = await formatHabit(habit, userId, timezone);
  return {
    habit: updatedHabit,
    localDate: targetDate,
    xp: xpResult,
    newAchievements,
    serverUpdatedAt: nowIso,
  };
}

// ======================================================
// HEALTH
// ======================================================
apiRouter.get('/health', async (req, res) => {
  try {
    await query('SELECT 1');
    res.json({
      ok: true,
      service: 'Hudi-Habit-Tracker API',
      database: 'supabase-postgresql',
      timestamp: new Date().toISOString(),
      version: '2.0.0',
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ======================================================
// AUTHENTICATION
// ======================================================
const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(160),
  password: z.string().min(6).max(128),
  timezone: z.string().optional(),
});

apiRouter.post('/auth/register', async (req, res, next) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data' });
    }

    const email = parsed.data.email.toLowerCase();
    const existing = await queryOne(`SELECT id FROM users WHERE email = $1`, [email]);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const id = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const { hash, salt } = hashPassword(parsed.data.password);
    const timezone = normalizeTimezone(parsed.data.timezone || 'UTC');
    const avatarColor = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];

    await query(
      `INSERT INTO users (id, name, email, password_hash, password_salt, timezone, avatar_color, theme, xp, level, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'dark', 0, 1, $8, $9)`,
      [id, parsed.data.name, email, hash, salt, timezone, avatarColor, nowIso, nowIso]
    );

    await query(
      `INSERT INTO notification_preferences (user_id, updated_at) VALUES ($1, $2)`,
      [id, nowIso]
    );

    const user = await queryOne(`SELECT * FROM users WHERE id = $1`, [id]);
    const session = await createSession(id, req.headers['user-agent']);
    setSessionCookie(res, session.rawToken, req);

    createAndDispatchNotification({
      userId: id,
      category: 'discipline',
      title: `Ku soo dhawoow Hudi-Habit-Tracker, ${parsed.data.name.split(' ')[0]}!`,
      body: 'Guushu waxay ka bilaabataa caadooyinka yaryar. Samee caadadaadii ugu horreysay maanta!',
      url: '/habits',
      bypassCategoryCheck: true,
      bypassQuietHours: true,
    }).catch(() => {});

    res.status(201).json({
      user: { ...sanitizeUser(user), ...levelFromXp(user.xp) },
      token: session.rawToken,
    });
  } catch (err) {
    next(err);
  }
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

apiRouter.post('/auth/login', async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please enter a valid email and password' });
    }

    const email = parsed.data.email.toLowerCase();
    const user = await queryOne(`SELECT * FROM users WHERE email = $1`, [email]);
    if (!user || !verifyPassword(parsed.data.password, user.password_salt, user.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const session = await createSession(user.id, req.headers['user-agent']);
    setSessionCookie(res, session.rawToken, req);

    res.json({
      user: { ...sanitizeUser(user), ...levelFromXp(user.xp) },
      token: session.rawToken,
    });
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/auth/logout', async (req, res, next) => {
  try {
    const token = getTokenFromRequest(req);
    await revokeSessionByToken(token);
    clearSessionCookie(res);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

apiRouter.get('/auth/me', requireAuth, (req, res) => {
  res.json({
    user: { ...sanitizeUser(req.user), ...levelFromXp(req.user.xp) },
    localNow: getLocalParts(new Date(), req.user.timezone),
  });
});

apiRouter.patch('/auth/profile', requireAuth, async (req, res, next) => {
  try {
    const schema = z.object({
      name: z.string().trim().min(2).max(80).optional(),
      timezone: z.string().optional(),
      theme: z.enum(['dark', 'light']).optional(),
      avatarColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid profile update' });

    const nowIso = new Date().toISOString();
    const nextName = parsed.data.name ?? req.user.name;
    const nextTz = parsed.data.timezone ? normalizeTimezone(parsed.data.timezone) : req.user.timezone;
    const nextTheme = parsed.data.theme ?? req.user.theme;
    const nextColor = parsed.data.avatarColor ?? req.user.avatar_color;

    await query(
      `UPDATE users SET name = $1, timezone = $2, theme = $3, avatar_color = $4, updated_at = $5 WHERE id = $6`,
      [nextName, nextTz, nextTheme, nextColor, nowIso, req.user.id]
    );

    const updated = await queryOne(`SELECT * FROM users WHERE id = $1`, [req.user.id]);
    res.json({ user: { ...sanitizeUser(updated), ...levelFromXp(updated.xp) } });
  } catch (err) {
    next(err);
  }
});

// ======================================================
// PUSH NOTIFICATIONS
// ======================================================
apiRouter.get('/push/vapid-public-key', async (req, res, next) => {
  try {
    const publicKey = await getPublicVapidKey();
    res.json({ publicKey });
  } catch (err) {
    next(err);
  }
});

apiRouter.get('/push/status', requireAuth, async (req, res, next) => {
  try {
    const subs = await queryAll(
      `SELECT id, device_label, user_agent, expiration_time, created_at, updated_at
       FROM push_subscriptions WHERE user_id = $1 ORDER BY updated_at DESC`,
      [req.user.id]
    );

    res.json({
      configured: true,
      subscriptionCount: subs.length,
      subscriptions: subs.map((s) => ({
        id: s.id,
        deviceLabel: s.device_label || 'Browser Device',
        userAgent: s.user_agent,
        expirationTime: s.expiration_time,
        createdAt: s.created_at,
        updatedAt: s.updated_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/push/subscribe', requireAuth, async (req, res, next) => {
  try {
    const { subscription, deviceLabel } = req.body || {};
    const check = validatePushSubscription(subscription);
    if (!check.valid) return res.status(400).json({ error: check.error });

    const nowIso = new Date().toISOString();
    const existing = await queryOne(
      `SELECT id FROM push_subscriptions WHERE endpoint = $1`,
      [check.endpoint]
    );

    if (existing) {
      await query(
        `UPDATE push_subscriptions
         SET user_id = $1, p256dh = $2, auth = $3, expiration_time = $4, user_agent = $5, device_label = $6, updated_at = $7
         WHERE id = $8`,
        [
          req.user.id,
          check.p256dh,
          check.auth,
          check.expirationTime,
          String(req.headers['user-agent'] || '').slice(0, 300),
          String(deviceLabel || 'Device').slice(0, 80),
          nowIso,
          existing.id,
        ]
      );
    } else {
      await query(
        `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, expiration_time, user_agent, device_label, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          crypto.randomUUID(),
          req.user.id,
          check.endpoint,
          check.p256dh,
          check.auth,
          check.expirationTime,
          String(req.headers['user-agent'] || '').slice(0, 300),
          String(deviceLabel || 'Device').slice(0, 80),
          nowIso,
          nowIso,
        ]
      );
    }

    await query(
      `UPDATE notification_preferences SET push_enabled = 1, updated_at = $1 WHERE user_id = $2`,
      [nowIso, req.user.id]
    );

    res.status(201).json({ ok: true });
  } catch (err) {
    next(err);
  }
});

apiRouter.delete('/push/unsubscribe', requireAuth, async (req, res, next) => {
  try {
    const { endpoint, subscriptionId } = req.body || {};
    if (endpoint) {
      await query(`DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2`, [
        req.user.id,
        endpoint,
      ]);
    } else if (subscriptionId) {
      await query(`DELETE FROM push_subscriptions WHERE user_id = $1 AND id = $2`, [
        req.user.id,
        subscriptionId,
      ]);
    } else {
      await query(`DELETE FROM push_subscriptions WHERE user_id = $1`, [req.user.id]);
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/push/test', requireAuth, async (req, res, next) => {
  try {
    const result = await createAndDispatchNotification({
      userId: req.user.id,
      category: 'discipline',
      title: 'Hudi-Habit-Tracker Push Active',
      body: `Real Web Push verified for ${req.user.name} at ${getLocalParts(new Date(), req.user.timezone).time} (${req.user.timezone}).`,
      url: '/notifications',
      bypassQuietHours: true,
      bypassCategoryCheck: true,
      meta: { test: true },
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// ======================================================
// DASHBOARD
// ======================================================
apiRouter.get('/dashboard', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user.id;
    const tz = req.user.timezone;
    const localNow = getLocalParts(new Date(), tz);
    const today = localNow.date;

    const habitRows = await queryAll(
      `SELECT * FROM habits WHERE user_id = $1 AND archived = 0 ORDER BY created_at ASC`,
      [userId]
    );
    const habits = await Promise.all(habitRows.map((r) => formatHabit(r, userId, tz)));

    const scheduledToday = habits.filter((h) => h.scheduledToday);
    const completedToday = scheduledToday.filter((h) => h.completedToday);
    const completionRate =
      scheduledToday.length > 0
        ? Math.round((completedToday.length / scheduledToday.length) * 100)
        : 0;

    const bestCurrentStreak = habits.reduce((max, h) => Math.max(max, h.currentStreak), 0);
    const bestLongestStreak = habits.reduce((max, h) => Math.max(max, h.longestStreak), 0);

    const start28 = addDaysToDateStr(today, -27);
    const logs28 = await queryAll(
      `SELECT local_date, COUNT(*)::int AS cnt FROM habit_logs
       WHERE user_id = $1 AND completed = 1 AND local_date >= $2 AND local_date <= $3
       GROUP BY local_date`,
      [userId, start28, today]
    );
    const logsByDate = new Map(logs28.map((r) => [r.local_date, r.cnt]));

    const weeklyTrend = [];
    for (let i = 6; i >= 0; i--) {
      const d = addDaysToDateStr(today, -i);
      const dow = getWeekdayOfDateStr(d);
      const scheduled = habitRows.filter((h) =>
        parseJsonArray(h.target_days, [0, 1, 2, 3, 4, 5, 6]).includes(dow)
      );
      const doneCount = logsByDate.get(d) || 0;
      const rate =
        scheduled.length > 0 ? Math.min(100, Math.round((doneCount / scheduled.length) * 100)) : 0;
      const label = new Intl.DateTimeFormat('en-US', {
        weekday: 'short',
        timeZone: 'UTC',
      }).format(new Date(`${d}T12:00:00Z`));
      weeklyTrend.push({ date: d, label, completed: doneCount, scheduled: scheduled.length, rate });
    }

    const heatmap = [];
    for (let i = 27; i >= 0; i--) {
      const d = addDaysToDateStr(today, -i);
      heatmap.push({ date: d, count: logsByDate.get(d) || 0 });
    }

    const catMap = new Map();
    for (const h of habits) {
      const cur = catMap.get(h.category) || { category: h.category, total: 0, completedToday: 0 };
      cur.total++;
      if (h.completedToday) cur.completedToday++;
      catMap.set(h.category, cur);
    }

    const goalRows = await queryAll(
      `SELECT * FROM goals WHERE user_id = $1 ORDER BY status ASC, updated_at DESC`,
      [userId]
    );
    const goals = await Promise.all(goalRows.map((g) => formatGoal(g, userId)));

    const challengeRows = await queryAll(
      `SELECT * FROM challenges WHERE user_id = $1 AND status = 'active' ORDER BY created_at DESC`,
      [userId]
    );
    const challenges = await Promise.all(challengeRows.map((c) => formatChallenge(c, userId, tz)));

    const unreadNotifications =
      (await queryOne(`SELECT COUNT(*)::int AS cnt FROM notifications WHERE user_id = $1 AND read = 0`, [userId]))?.cnt || 0;
    const totalCheckins =
      (await queryOne(`SELECT COUNT(*)::int AS cnt FROM habit_logs WHERE user_id = $1 AND completed = 1`, [userId]))?.cnt || 0;
    const achievementCount =
      (await queryOne(`SELECT COUNT(*)::int AS cnt FROM achievements WHERE user_id = $1`, [userId]))?.cnt || 0;

    const upcomingReminders = (
      await queryAll(
        `SELECT * FROM reminders WHERE user_id = $1 AND enabled = 1 ORDER BY scheduled_time ASC LIMIT 4`,
        [userId]
      )
    ).map(formatReminder);

    res.json({
      localNow,
      timezone: tz,
      stats: {
        totalHabits: habits.length,
        scheduledToday: scheduledToday.length,
        completedToday: completedToday.length,
        completionRate,
        bestCurrentStreak,
        bestLongestStreak,
        totalCheckins,
        activeGoals: goals.filter((g) => g.status === 'active').length,
        completedGoals: goals.filter((g) => g.status === 'completed').length,
        activeChallenges: challenges.length,
        unreadNotifications,
        achievementCount,
        ...levelFromXp(req.user.xp),
        xp: Number(req.user.xp || 0),
      },
      habitsToday: scheduledToday,
      weeklyTrend,
      heatmap,
      categories: Array.from(catMap.values()),
      activeGoals: goals.filter((g) => g.status === 'active').slice(0, 4),
      activeChallenges: challenges.slice(0, 3),
      upcomingReminders,
    });
  } catch (err) {
    next(err);
  }
});

// ======================================================
// HABITS
// ======================================================
apiRouter.get('/habits', requireAuth, async (req, res, next) => {
  try {
    const includeArchived = req.query.archived === 'true';
    const rows = includeArchived
      ? await queryAll(`SELECT * FROM habits WHERE user_id = $1 ORDER BY created_at DESC`, [req.user.id])
      : await queryAll(`SELECT * FROM habits WHERE user_id = $1 AND archived = 0 ORDER BY created_at ASC`, [req.user.id]);

    const habits = await Promise.all(rows.map((r) => formatHabit(r, req.user.id, req.user.timezone)));
    res.json({ today: todayInTimezone(req.user.timezone), habits });
  } catch (err) {
    next(err);
  }
});

// Monthly real history grid for all habits (supports ?month=YYYY-MM)
apiRouter.get('/habits/history', requireAuth, async (req, res, next) => {
  try {
    const tz = req.user.timezone;
    const today = todayInTimezone(tz);
    const requested = typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
      ? req.query.month
      : today.slice(0, 7);

    const [year, month] = requested.split('-').map(Number);
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const startDate = `${requested}-01`;
    const endDate = `${requested}-${String(daysInMonth).padStart(2, '0')}`;

    const habitRows = await queryAll(
      `SELECT * FROM habits WHERE user_id = $1 AND archived = 0 ORDER BY created_at ASC`,
      [req.user.id]
    );
    const logs = await queryAll(
      `SELECT habit_id, local_date, count, completed FROM habit_logs
       WHERE user_id = $1 AND local_date >= $2 AND local_date <= $3`,
      [req.user.id, startDate, endDate]
    );

    const logMap = new Map();
    for (const l of logs) {
      logMap.set(`${l.habit_id}:${l.local_date}`, {
        count: Number(l.count || 0),
        completed: Boolean(l.completed),
      });
    }

    const days = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const date = `${requested}-${String(d).padStart(2, '0')}`;
      days.push({
        day: d,
        date,
        dow: getWeekdayOfDateStr(date),
        isToday: date === today,
        isFuture: date > today,
      });
    }

    const habits = habitRows.map((h) => {
      const targetDays = parseJsonArray(h.target_days, [0, 1, 2, 3, 4, 5, 6]);
      const cells = {};
      let completedInMonth = 0;
      let scheduledUpToToday = 0;

      for (const dayInfo of days) {
        const entry = logMap.get(`${h.id}:${dayInfo.date}`);
        const completed = Boolean(entry?.completed);
        const scheduled = targetDays.includes(dayInfo.dow);
        cells[dayInfo.date] = {
          completed,
          count: entry?.count || 0,
          scheduled,
        };
        if (completed) completedInMonth++;
        if (scheduled && !dayInfo.isFuture) scheduledUpToToday++;
      }

      const monthRate = scheduledUpToToday > 0
        ? Math.min(100, Math.round((completedInMonth / scheduledUpToToday) * 100))
        : 0;

      return {
        id: h.id,
        title: h.title,
        color: h.color,
        category: h.category,
        targetCount: Number(h.target_count),
        unit: h.unit,
        completedInMonth,
        monthRate,
        cells,
      };
    });

    res.json({ month: requested, today, days, habits });
  } catch (err) {
    next(err);
  }
});

const habitSchema = z.object({
  title: z.string().trim().min(1).max(100),
  description: z.string().max(400).optional(),
  category: z.string().trim().min(1).max(40).optional(),
  icon: z.string().trim().max(40).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  frequency: z.enum(['daily', 'weekdays', 'weekends', 'custom']).optional(),
  targetDays: z.array(z.number().int().min(0).max(6)).min(1).max(7).optional(),
  targetCount: z.number().int().min(1).max(1000).optional(),
  unit: z.string().trim().max(30).optional(),
  reminderTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
});

apiRouter.post('/habits', requireAuth, async (req, res, next) => {
  try {
    const parsed = habitSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid habit data' });
    }
    const d = parsed.data;
    const freq = d.frequency || 'daily';
    const defaultDays =
      freq === 'weekdays' ? [1, 2, 3, 4, 5] : freq === 'weekends' ? [0, 6] : d.targetDays || [0, 1, 2, 3, 4, 5, 6];

    const id = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    await query(
      `INSERT INTO habits (id, user_id, title, description, category, icon, color, frequency, target_days, target_count, unit, reminder_time, archived, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 0, $13, $14)`,
      [
        id,
        req.user.id,
        d.title,
        d.description || '',
        d.category || 'discipline',
        d.icon || 'check',
        d.color || '#22D3EE',
        freq,
        JSON.stringify(d.targetDays || defaultDays),
        d.targetCount || 1,
        d.unit || 'times',
        d.reminderTime || null,
        nowIso,
        nowIso,
      ]
    );

    const row = await queryOne(`SELECT * FROM habits WHERE id = $1 AND user_id = $2`, [id, req.user.id]);
    res.status(201).json({ habit: await formatHabit(row, req.user.id, req.user.timezone) });
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/habits/templates', requireAuth, async (req, res, next) => {
  try {
    const templates = [
      { title: 'Morning Hydration', category: 'health', color: '#22D3EE', icon: 'droplets', targetCount: 1, unit: 'glass', reminderTime: '07:00' },
      { title: 'Workout Session', category: 'fitness', color: '#34D399', icon: 'dumbbell', targetCount: 1, unit: 'session', reminderTime: '08:00' },
      { title: 'Read 20 Pages', category: 'learning', color: '#6366F1', icon: 'book-open', targetCount: 20, unit: 'pages', reminderTime: '20:00' },
      { title: 'Daily Worship / Reflection', category: 'worship', color: '#A78BFA', icon: 'heart', targetCount: 1, unit: 'session', reminderTime: '06:00' },
      { title: 'Save Daily Budget', category: 'finance', color: '#F59E0B', icon: 'wallet', targetCount: 1, unit: 'entry', reminderTime: '18:00' },
    ];
    const nowIso = new Date().toISOString();
    const created = [];
    for (const t of templates) {
      const exists = await queryOne(
        `SELECT id FROM habits WHERE user_id = $1 AND title = $2 AND archived = 0`,
        [req.user.id, t.title]
      );
      if (exists) continue;
      const id = crypto.randomUUID();
      await query(
        `INSERT INTO habits (id, user_id, title, description, category, icon, color, frequency, target_days, target_count, unit, reminder_time, archived, created_at, updated_at)
         VALUES ($1, $2, $3, '', $4, $5, $6, 'daily', '[0,1,2,3,4,5,6]', $7, $8, $9, 0, $10, $11)`,
        [id, req.user.id, t.title, t.category, t.icon, t.color, t.targetCount, t.unit, t.reminderTime, nowIso, nowIso]
      );
      const row = await queryOne(`SELECT * FROM habits WHERE id = $1`, [id]);
      created.push(await formatHabit(row, req.user.id, req.user.timezone));
    }
    res.status(201).json({ created });
  } catch (err) {
    next(err);
  }
});

apiRouter.patch('/habits/:id', requireAuth, async (req, res, next) => {
  try {
    const existing = await queryOne(
      `SELECT * FROM habits WHERE id = $1 AND user_id = $2`,
      [req.params.id, req.user.id]
    );
    if (!existing) return res.status(404).json({ error: 'Habit not found' });

    const parsed = habitSchema.partial().extend({ archived: z.boolean().optional() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update' });
    const d = parsed.data;
    const nowIso = new Date().toISOString();

    await query(
      `UPDATE habits SET
         title = $1, description = $2, category = $3, icon = $4, color = $5,
         frequency = $6, target_days = $7, target_count = $8, unit = $9,
         reminder_time = $10, archived = $11, updated_at = $12
       WHERE id = $13 AND user_id = $14`,
      [
        d.title ?? existing.title,
        d.description ?? existing.description,
        d.category ?? existing.category,
        d.icon ?? existing.icon,
        d.color ?? existing.color,
        d.frequency ?? existing.frequency,
        d.targetDays ? JSON.stringify(d.targetDays) : existing.target_days,
        d.targetCount ?? existing.target_count,
        d.unit ?? existing.unit,
        d.reminderTime !== undefined ? d.reminderTime : existing.reminder_time,
        d.archived !== undefined ? (d.archived ? 1 : 0) : existing.archived,
        nowIso,
        existing.id,
        req.user.id,
      ]
    );

    const row = await queryOne(`SELECT * FROM habits WHERE id = $1`, [existing.id]);
    res.json({ habit: await formatHabit(row, req.user.id, req.user.timezone) });
  } catch (err) {
    next(err);
  }
});

apiRouter.delete('/habits/:id', requireAuth, async (req, res, next) => {
  try {
    const info = await query(`DELETE FROM habits WHERE id = $1 AND user_id = $2`, [
      req.params.id,
      req.user.id,
    ]);
    if (info.rowCount === 0) return res.status(404).json({ error: 'Habit not found' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/habits/:id/checkin', requireAuth, async (req, res, next) => {
  try {
    const result = await performHabitCheckin({
      userId: req.user.id,
      timezone: req.user.timezone,
      habitId: req.params.id,
      localDate: req.body?.localDate,
      count: req.body?.count,
      completed: req.body?.completed,
      note: req.body?.note,
    });
    if (result.error) return res.status(result.status || 400).json({ error: result.error });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// ======================================================
// GOALS & MILESTONES
// ======================================================
apiRouter.get('/goals', requireAuth, async (req, res, next) => {
  try {
    const rows = await queryAll(
      `SELECT * FROM goals WHERE user_id = $1 ORDER BY status ASC, created_at DESC`,
      [req.user.id]
    );
    const goals = await Promise.all(rows.map((r) => formatGoal(r, req.user.id)));
    res.json({ goals });
  } catch (err) {
    next(err);
  }
});

const imageUrlSchema = z
  .string()
  .max(600000, 'Image is too large (max ~450KB compressed)')
  .refine(
    (v) => v.startsWith('data:image/') || v.startsWith('https://') || v.startsWith('http://'),
    'Must be a valid image'
  )
  .nullable()
  .optional();

const goalSchema = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().max(600).optional(),
  category: z.string().trim().max(40).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  imageUrl: imageUrlSchema,
  progress: z.number().int().min(0).max(100).optional(),
  status: z.enum(['active', 'completed', 'paused']).optional(),
  milestones: z.array(z.object({ title: z.string().trim().min(1).max(140), dueDate: z.string().nullable().optional() })).optional(),
});

apiRouter.post('/goals', requireAuth, async (req, res, next) => {
  try {
    const parsed = goalSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid goal data' });
    const d = parsed.data;
    const id = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    await query(
      `INSERT INTO goals (id, user_id, title, description, category, color, target_date, image_url, status, progress, completed_at, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        id, req.user.id, d.title, d.description || '', d.category || 'personal',
        d.color || '#6366F1', d.targetDate || null, d.imageUrl || null, d.status || 'active',
        d.progress || 0, d.status === 'completed' ? nowIso : null, nowIso, nowIso,
      ]
    );

    if (d.milestones?.length) {
      for (let idx = 0; idx < d.milestones.length; idx++) {
        const m = d.milestones[idx];
        await query(
          `INSERT INTO goal_milestones (id, user_id, goal_id, title, completed, due_date, sort_order, created_at, updated_at)
           VALUES ($1, $2, $3, $4, 0, $5, $6, $7, $8)`,
          [crypto.randomUUID(), req.user.id, id, m.title, m.dueDate || null, idx, nowIso, nowIso]
        );
      }
    }

    const row = await queryOne(`SELECT * FROM goals WHERE id = $1`, [id]);
    res.status(201).json({ goal: await formatGoal(row, req.user.id) });
  } catch (err) {
    next(err);
  }
});

apiRouter.patch('/goals/:id', requireAuth, async (req, res, next) => {
  try {
    const existing = await queryOne(
      `SELECT * FROM goals WHERE id = $1 AND user_id = $2`,
      [req.params.id, req.user.id]
    );
    if (!existing) return res.status(404).json({ error: 'Goal not found' });

    const parsed = goalSchema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid goal update' });
    const d = parsed.data;
    const nowIso = new Date().toISOString();
    const nextProgress = d.progress !== undefined ? d.progress : Number(existing.progress);
    const nextStatus = d.status ?? (nextProgress === 100 ? 'completed' : existing.status);
    const completedNow = existing.status !== 'completed' && nextStatus === 'completed';

    await query(
      `UPDATE goals SET title = $1, description = $2, category = $3, color = $4, target_date = $5, image_url = $6, status = $7, progress = $8, completed_at = $9, updated_at = $10
       WHERE id = $11 AND user_id = $12`,
      [
        d.title ?? existing.title, d.description ?? existing.description, d.category ?? existing.category,
        d.color ?? existing.color, d.targetDate !== undefined ? d.targetDate : existing.target_date,
        d.imageUrl !== undefined ? d.imageUrl : existing.image_url,
        nextStatus, nextStatus === 'completed' ? 100 : nextProgress,
        nextStatus === 'completed' ? existing.completed_at || nowIso : null,
        nowIso, existing.id, req.user.id,
      ]
    );

    let newAchievements = [];
    if (completedNow) {
      await awardXp(req.user.id, 60);
      await createAndDispatchNotification({
        userId: req.user.id,
        category: 'goals',
        title: `Goal Completed: ${d.title ?? existing.title}`,
        body: 'Hambalyo! You earned +60 XP.',
        url: '/goals',
        dedupeKey: `goal-complete:${existing.id}`,
      });
      newAchievements = await evaluateAchievements(req.user.id, req.user.timezone);
    }

    const row = await queryOne(`SELECT * FROM goals WHERE id = $1`, [existing.id]);
    res.json({ goal: await formatGoal(row, req.user.id), newAchievements, completedNow });
  } catch (err) {
    next(err);
  }
});

apiRouter.delete('/goals/:id', requireAuth, async (req, res, next) => {
  try {
    const info = await query(`DELETE FROM goals WHERE id = $1 AND user_id = $2`, [req.params.id, req.user.id]);
    if (info.rowCount === 0) return res.status(404).json({ error: 'Goal not found' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/goals/:id/milestones', requireAuth, async (req, res, next) => {
  try {
    const goal = await queryOne(`SELECT * FROM goals WHERE id = $1 AND user_id = $2`, [req.params.id, req.user.id]);
    if (!goal) return res.status(404).json({ error: 'Goal not found' });
    const title = String(req.body?.title || '').trim();
    if (!title) return res.status(400).json({ error: 'Milestone title is required' });

    const countRow = await queryOne(`SELECT COUNT(*)::int AS cnt FROM goal_milestones WHERE goal_id = $1`, [goal.id]);
    const nowIso = new Date().toISOString();
    await query(
      `INSERT INTO goal_milestones (id, user_id, goal_id, title, completed, due_date, sort_order, created_at, updated_at)
       VALUES ($1, $2, $3, $4, 0, $5, $6, $7, $8)`,
      [crypto.randomUUID(), req.user.id, goal.id, title.slice(0, 140), req.body?.dueDate || null, countRow?.cnt || 0, nowIso, nowIso]
    );

    const updatedGoal = await recalcGoalProgress(goal.id, req.user.id);
    res.status(201).json({ goal: await formatGoal(updatedGoal, req.user.id) });
  } catch (err) {
    next(err);
  }
});

apiRouter.patch('/milestones/:id', requireAuth, async (req, res, next) => {
  try {
    const m = await queryOne(
      `SELECT * FROM goal_milestones WHERE id = $1 AND user_id = $2`,
      [req.params.id, req.user.id]
    );
    if (!m) return res.status(404).json({ error: 'Milestone not found' });

    const completed = req.body?.completed !== undefined ? Boolean(req.body.completed) : !m.completed;
    const nowIso = new Date().toISOString();
    await query(
      `UPDATE goal_milestones SET completed = $1, title = $2, completed_at = $3, updated_at = $4
       WHERE id = $5 AND user_id = $6`,
      [completed ? 1 : 0, req.body?.title ? String(req.body.title).trim().slice(0, 140) : m.title, completed ? nowIso : null, nowIso, m.id, req.user.id]
    );

    const prevGoal = await queryOne(`SELECT status FROM goals WHERE id = $1`, [m.goal_id]);
    const updatedGoal = await recalcGoalProgress(m.goal_id, req.user.id);

    let newAchievements = [];
    if (!m.completed && completed) {
      await awardXp(req.user.id, 20);
      await createAndDispatchNotification({
        userId: req.user.id,
        category: 'goals',
        title: `Milestone Completed!`,
        body: `"${m.title}" checked off (${updatedGoal.progress}% complete).`,
        url: '/goals',
        dedupeKey: `milestone:${m.id}:${nowIso.slice(0, 10)}`,
      });
      if (prevGoal.status !== 'completed' && updatedGoal.status === 'completed') {
        await awardXp(req.user.id, 60);
        newAchievements = await evaluateAchievements(req.user.id, req.user.timezone);
      }
    }

    res.json({ goal: await formatGoal(updatedGoal, req.user.id), newAchievements });
  } catch (err) {
    next(err);
  }
});

apiRouter.delete('/milestones/:id', requireAuth, async (req, res, next) => {
  try {
    const m = await queryOne(`SELECT * FROM goal_milestones WHERE id = $1 AND user_id = $2`, [req.params.id, req.user.id]);
    if (!m) return res.status(404).json({ error: 'Milestone not found' });
    await query(`DELETE FROM goal_milestones WHERE id = $1 AND user_id = $2`, [m.id, req.user.id]);
    const updatedGoal = await recalcGoalProgress(m.goal_id, req.user.id);
    res.json({ goal: await formatGoal(updatedGoal, req.user.id) });
  } catch (err) {
    next(err);
  }
});

// ======================================================
// CHALLENGES
// ======================================================
apiRouter.get('/challenges', requireAuth, async (req, res, next) => {
  try {
    const rows = await queryAll(
      `SELECT * FROM challenges WHERE user_id = $1 ORDER BY status ASC, created_at DESC`,
      [req.user.id]
    );
    const challenges = await Promise.all(rows.map((r) => formatChallenge(r, req.user.id, req.user.timezone)));
    res.json({ today: todayInTimezone(req.user.timezone), challenges });
  } catch (err) {
    next(err);
  }
});

const challengeSchema = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().max(500).optional(),
  category: z.string().trim().max(40).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  durationDays: z.number().int().min(3).max(365).optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  reminderTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
  imageUrl: imageUrlSchema,
});

apiRouter.post('/challenges', requireAuth, async (req, res, next) => {
  try {
    const parsed = challengeSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid challenge data' });
    const d = parsed.data;
    const duration = d.durationDays || 30;
    const startDate = d.startDate || todayInTimezone(req.user.timezone);
    const endDate = addDaysToDateStr(startDate, duration - 1);
    const id = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    await query(
      `INSERT INTO challenges (id, user_id, title, description, category, color, duration_days, start_date, end_date, image_url, status, reminder_time, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'active', $11, $12, $13)`,
      [id, req.user.id, d.title, d.description || '', d.category || 'discipline', d.color || '#34D399', duration, startDate, endDate, d.imageUrl || null, d.reminderTime || '19:00', nowIso, nowIso]
    );

    const row = await queryOne(`SELECT * FROM challenges WHERE id = $1`, [id]);
    res.status(201).json({ challenge: await formatChallenge(row, req.user.id, req.user.timezone) });
  } catch (err) {
    next(err);
  }
});

apiRouter.patch('/challenges/:id', requireAuth, async (req, res, next) => {
  try {
    const existing = await queryOne(
      `SELECT * FROM challenges WHERE id = $1 AND user_id = $2`,
      [req.params.id, req.user.id]
    );
    if (!existing) return res.status(404).json({ error: 'Challenge not found' });

    const parsed = challengeSchema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid challenge update' });
    const d = parsed.data;
    const nowIso = new Date().toISOString();

    await query(
      `UPDATE challenges SET title = $1, description = $2, color = $3, reminder_time = $4, image_url = $5, updated_at = $6
       WHERE id = $7 AND user_id = $8`,
      [
        d.title ?? existing.title,
        d.description ?? existing.description,
        d.color ?? existing.color,
        d.reminderTime !== undefined ? d.reminderTime : existing.reminder_time,
        d.imageUrl !== undefined ? d.imageUrl : existing.image_url,
        nowIso,
        existing.id,
        req.user.id,
      ]
    );

    const row = await queryOne(`SELECT * FROM challenges WHERE id = $1`, [existing.id]);
    res.json({ challenge: await formatChallenge(row, req.user.id, req.user.timezone) });
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/challenges/:id/checkin', requireAuth, async (req, res, next) => {
  try {
    const challenge = await queryOne(
      `SELECT * FROM challenges WHERE id = $1 AND user_id = $2`,
      [req.params.id, req.user.id]
    );
    if (!challenge) return res.status(404).json({ error: 'Challenge not found' });

    const localDate =
      req.body?.localDate && /^\d{4}-\d{2}-\d{2}$/.test(req.body.localDate)
        ? req.body.localDate
        : todayInTimezone(req.user.timezone);

    const existing = await queryOne(
      `SELECT * FROM challenge_checkins WHERE challenge_id = $1 AND local_date = $2`,
      [challenge.id, localDate]
    );
    const nowIso = new Date().toISOString();
    const nextCompleted = req.body?.completed !== undefined ? Boolean(req.body.completed) : !existing?.completed;

    if (existing) {
      await query(
        `UPDATE challenge_checkins SET completed = $1, note = COALESCE($2, note), updated_at = $3 WHERE id = $4`,
        [nextCompleted ? 1 : 0, req.body?.note ?? null, nowIso, existing.id]
      );
    } else {
      await query(
        `INSERT INTO challenge_checkins (id, user_id, challenge_id, local_date, completed, note, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [crypto.randomUUID(), req.user.id, challenge.id, localDate, nextCompleted ? 1 : 0, String(req.body?.note || ''), nowIso, nowIso]
      );
    }

    let newAchievements = [];
    let completedChallenge = false;
    if (!existing?.completed && nextCompleted) {
      await awardXp(req.user.id, 20);
      const { completedDays } = await computeChallengeStreak(challenge.id, req.user.id, req.user.timezone);
      if (completedDays >= Number(challenge.duration_days) && challenge.status !== 'completed') {
        completedChallenge = true;
        await query(
          `UPDATE challenges SET status = 'completed', completed_at = $1, updated_at = $2 WHERE id = $3`,
          [nowIso, nowIso, challenge.id]
        );
        await createAndDispatchNotification({
          userId: req.user.id,
          category: 'challenges',
          title: `Challenge Completed: ${challenge.title}!`,
          body: `Incredible discipline — you completed all ${challenge.duration_days} days!`,
          url: '/challenges',
          dedupeKey: `challenge-complete:${challenge.id}`,
        });
      }
      newAchievements = await evaluateAchievements(req.user.id, req.user.timezone);
    }

    const row = await queryOne(`SELECT * FROM challenges WHERE id = $1`, [challenge.id]);
    res.json({
      challenge: await formatChallenge(row, req.user.id, req.user.timezone),
      completedChallenge,
      newAchievements,
    });
  } catch (err) {
    next(err);
  }
});

apiRouter.delete('/challenges/:id', requireAuth, async (req, res, next) => {
  try {
    const info = await query(`DELETE FROM challenges WHERE id = $1 AND user_id = $2`, [req.params.id, req.user.id]);
    if (info.rowCount === 0) return res.status(404).json({ error: 'Challenge not found' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ======================================================
// REMINDERS
// ======================================================
apiRouter.get('/reminders', requireAuth, async (req, res, next) => {
  try {
    const rows = await queryAll(
      `SELECT * FROM reminders WHERE user_id = $1 ORDER BY enabled DESC, scheduled_time ASC`,
      [req.user.id]
    );
    res.json({ timezone: req.user.timezone, reminders: rows.map(formatReminder) });
  } catch (err) {
    next(err);
  }
});

const reminderSchema = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().max(400).optional(),
  category: z.enum(['habits', 'goals', 'challenges', 'discipline']).optional(),
  scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  scheduledTime: z.string().regex(/^\d{2}:\d{2}$/),
  repeatType: z.enum(['once', 'daily', 'weekdays', 'weekends', 'weekly', 'custom']).optional(),
  weekdays: z.array(z.number().int().min(0).max(6)).optional(),
  habitId: z.string().nullable().optional(),
  goalId: z.string().nullable().optional(),
  enabled: z.boolean().optional(),
});

apiRouter.post('/reminders', requireAuth, async (req, res, next) => {
  try {
    const parsed = reminderSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reminder data' });
    const d = parsed.data;
    const id = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    let habitId = null;
    if (d.habitId) {
      const h = await queryOne(`SELECT id FROM habits WHERE id = $1 AND user_id = $2`, [d.habitId, req.user.id]);
      if (h) habitId = h.id;
    }
    let goalId = null;
    if (d.goalId) {
      const g = await queryOne(`SELECT id FROM goals WHERE id = $1 AND user_id = $2`, [d.goalId, req.user.id]);
      if (g) goalId = g.id;
    }

    await query(
      `INSERT INTO reminders (id, user_id, title, description, category, scheduled_date, scheduled_time, repeat_type, weekdays, habit_id, goal_id, enabled, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [
        id, req.user.id, d.title, d.description || '', d.category || 'habits',
        d.scheduledDate || null, d.scheduledTime, d.repeatType || 'daily',
        JSON.stringify(d.weekdays?.length ? d.weekdays : [0, 1, 2, 3, 4, 5, 6]),
        habitId, goalId, d.enabled !== undefined ? (d.enabled ? 1 : 0) : 1, nowIso, nowIso,
      ]
    );

    const row = await queryOne(`SELECT * FROM reminders WHERE id = $1`, [id]);
    res.status(201).json({ reminder: formatReminder(row) });
  } catch (err) {
    next(err);
  }
});

apiRouter.patch('/reminders/:id', requireAuth, async (req, res, next) => {
  try {
    const existing = await queryOne(
      `SELECT * FROM reminders WHERE id = $1 AND user_id = $2`,
      [req.params.id, req.user.id]
    );
    if (!existing) return res.status(404).json({ error: 'Reminder not found' });

    const parsed = reminderSchema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reminder update' });
    const d = parsed.data;
    const nowIso = new Date().toISOString();

    await query(
      `UPDATE reminders SET
         title = $1, description = $2, category = $3, scheduled_date = $4, scheduled_time = $5,
         repeat_type = $6, weekdays = $7, habit_id = $8, goal_id = $9, enabled = $10, updated_at = $11
       WHERE id = $12 AND user_id = $13`,
      [
        d.title ?? existing.title, d.description ?? existing.description, d.category ?? existing.category,
        d.scheduledDate !== undefined ? d.scheduledDate : existing.scheduled_date,
        d.scheduledTime ?? existing.scheduled_time, d.repeatType ?? existing.repeat_type,
        d.weekdays ? JSON.stringify(d.weekdays) : existing.weekdays,
        d.habitId !== undefined ? d.habitId : existing.habit_id,
        d.goalId !== undefined ? d.goalId : existing.goal_id,
        d.enabled !== undefined ? (d.enabled ? 1 : 0) : existing.enabled,
        nowIso, existing.id, req.user.id,
      ]
    );

    const row = await queryOne(`SELECT * FROM reminders WHERE id = $1`, [existing.id]);
    res.json({ reminder: formatReminder(row) });
  } catch (err) {
    next(err);
  }
});

apiRouter.delete('/reminders/:id', requireAuth, async (req, res, next) => {
  try {
    const info = await query(`DELETE FROM reminders WHERE id = $1 AND user_id = $2`, [req.params.id, req.user.id]);
    if (info.rowCount === 0) return res.status(404).json({ error: 'Reminder not found' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ======================================================
// NOTIFICATIONS & PREFERENCES
// ======================================================
apiRouter.get('/notifications', requireAuth, async (req, res, next) => {
  try {
    const category = req.query.category;
    const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 100));
    const rows =
      category && category !== 'all'
        ? await queryAll(
            `SELECT * FROM notifications WHERE user_id = $1 AND category = $2 ORDER BY created_at DESC LIMIT $3`,
            [req.user.id, String(category), limit]
          )
        : await queryAll(
            `SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`,
            [req.user.id, limit]
          );

    const unreadCount =
      (await queryOne(`SELECT COUNT(*)::int AS cnt FROM notifications WHERE user_id = $1 AND read = 0`, [req.user.id]))?.cnt || 0;

    res.json({
      unreadCount,
      notifications: rows.map((n) => ({
        id: n.id,
        category: n.category,
        title: n.title,
        body: n.body,
        url: n.url,
        read: Boolean(n.read),
        readAt: n.read_at,
        meta: (() => {
          try {
            return JSON.parse(n.meta_json || '{}');
          } catch {
            return {};
          }
        })(),
        createdAt: n.created_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/notifications/:id/read', requireAuth, async (req, res, next) => {
  try {
    await query(
      `UPDATE notifications SET read = 1, read_at = $1 WHERE id = $2 AND user_id = $3`,
      [new Date().toISOString(), req.params.id, req.user.id]
    );
    const unreadCount =
      (await queryOne(`SELECT COUNT(*)::int AS cnt FROM notifications WHERE user_id = $1 AND read = 0`, [req.user.id]))?.cnt || 0;
    res.json({ ok: true, unreadCount });
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/notifications/read-all', requireAuth, async (req, res, next) => {
  try {
    await query(
      `UPDATE notifications SET read = 1, read_at = $1 WHERE user_id = $2 AND read = 0`,
      [new Date().toISOString(), req.user.id]
    );
    res.json({ ok: true, unreadCount: 0 });
  } catch (err) {
    next(err);
  }
});

apiRouter.delete('/notifications/clear-read', requireAuth, async (req, res, next) => {
  try {
    await query(`DELETE FROM notifications WHERE user_id = $1 AND read = 1`, [req.user.id]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

apiRouter.delete('/notifications/:id', requireAuth, async (req, res, next) => {
  try {
    await query(`DELETE FROM notifications WHERE id = $1 AND user_id = $2`, [req.params.id, req.user.id]);
    const unreadCount =
      (await queryOne(`SELECT COUNT(*)::int AS cnt FROM notifications WHERE user_id = $1 AND read = 0`, [req.user.id]))?.cnt || 0;
    res.json({ ok: true, unreadCount });
  } catch (err) {
    next(err);
  }
});

apiRouter.get('/notifications/preferences', requireAuth, async (req, res, next) => {
  try {
    res.json({ preferences: await getUserPreferences(req.user.id) });
  } catch (err) {
    next(err);
  }
});

apiRouter.patch('/notifications/preferences', requireAuth, async (req, res, next) => {
  try {
    const current = await getUserPreferences(req.user.id);
    const schema = z.object({
      pushEnabled: z.boolean().optional(),
      habitsEnabled: z.boolean().optional(),
      goalsEnabled: z.boolean().optional(),
      challengesEnabled: z.boolean().optional(),
      disciplineEnabled: z.boolean().optional(),
      achievementsEnabled: z.boolean().optional(),
      quietHoursEnabled: z.boolean().optional(),
      quietStart: z.string().regex(/^\d{2}:\d{2}$/).optional(),
      quietEnd: z.string().regex(/^\d{2}:\d{2}$/).optional(),
      morningTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
      eveningTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
      weeklyReviewDay: z.number().int().min(0).max(6).optional(),
      weeklyReviewTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid preferences' });
    const d = parsed.data;
    const nowIso = new Date().toISOString();

    await query(
      `UPDATE notification_preferences SET
        push_enabled = $1, habits_enabled = $2, goals_enabled = $3, challenges_enabled = $4,
        discipline_enabled = $5, achievements_enabled = $6, quiet_hours_enabled = $7,
        quiet_start = $8, quiet_end = $9, morning_time = $10, evening_time = $11,
        weekly_review_day = $12, weekly_review_time = $13, updated_at = $14
       WHERE user_id = $15`,
      [
        (d.pushEnabled ?? current.pushEnabled) ? 1 : 0,
        (d.habitsEnabled ?? current.habitsEnabled) ? 1 : 0,
        (d.goalsEnabled ?? current.goalsEnabled) ? 1 : 0,
        (d.challengesEnabled ?? current.challengesEnabled) ? 1 : 0,
        (d.disciplineEnabled ?? current.disciplineEnabled) ? 1 : 0,
        (d.achievementsEnabled ?? current.achievementsEnabled) ? 1 : 0,
        (d.quietHoursEnabled ?? current.quietHoursEnabled) ? 1 : 0,
        d.quietStart ?? current.quietStart,
        d.quietEnd ?? current.quietEnd,
        d.morningTime ?? current.morningTime,
        d.eveningTime ?? current.eveningTime,
        d.weeklyReviewDay ?? current.weeklyReviewDay,
        d.weeklyReviewTime ?? current.weeklyReviewTime,
        nowIso,
        req.user.id,
      ]
    );

    res.json({ preferences: await getUserPreferences(req.user.id) });
  } catch (err) {
    next(err);
  }
});

// ======================================================
// ACHIEVEMENTS
// ======================================================
apiRouter.get('/achievements', requireAuth, async (req, res, next) => {
  try {
    const unlocked = await queryAll(
      `SELECT * FROM achievements WHERE user_id = $1 ORDER BY unlocked_at DESC`,
      [req.user.id]
    );
    const unlockedMap = new Map(unlocked.map((u) => [u.code, u]));

    const catalog = getAchievementCatalog().map((def) => {
      const u = unlockedMap.get(def.code);
      return { ...def, unlocked: Boolean(u), unlockedAt: u?.unlocked_at || null };
    });

    res.json({
      ...levelFromXp(req.user.xp),
      xp: Number(req.user.xp || 0),
      unlockedCount: unlocked.length,
      totalCount: catalog.length,
      achievements: catalog,
    });
  } catch (err) {
    next(err);
  }
});

// ======================================================
// OFFLINE SYNC ENGINE
// ======================================================
apiRouter.post('/sync/batch', requireAuth, async (req, res, next) => {
  try {
    const mutations = Array.isArray(req.body?.mutations) ? req.body.mutations : [];
    const results = [];

    for (const m of mutations) {
      const clientMutationId = String(m?.clientMutationId || '');
      const type = String(m?.type || '');
      const payload = m?.payload || {};

      if (!clientMutationId || !type) {
        results.push({ clientMutationId, status: 'rejected', error: 'Missing mutation ID or type' });
        continue;
      }

      const already = await queryOne(
        `SELECT status, result_json FROM sync_mutations WHERE user_id = $1 AND client_mutation_id = $2`,
        [req.user.id, clientMutationId]
      );
      if (already) {
        results.push({
          clientMutationId,
          status: 'duplicate',
          data: JSON.parse(already.result_json || '{}'),
        });
        continue;
      }

      let opStatus = 'applied';
      let opResult = {};
      let conflict = null;

      try {
        if (type === 'habit_checkin') {
          const targetDate = payload.localDate || todayInTimezone(req.user.timezone);
          const existingLog = await queryOne(
            `SELECT updated_at, completed FROM habit_logs WHERE habit_id = $1 AND local_date = $2 AND user_id = $3`,
            [payload.habitId, targetDate, req.user.id]
          );

          if (
            existingLog &&
            payload.clientCreatedAt &&
            existingLog.updated_at > payload.clientCreatedAt &&
            Boolean(existingLog.completed) !== Boolean(payload.completed)
          ) {
            conflict = {
              strategy: 'last_write_wins',
              winner: 'server',
              serverUpdatedAt: existingLog.updated_at,
            };
            opStatus = 'conflict_resolved';
            opResult = { conflict, keptServerState: true };
          } else {
            const out = await performHabitCheckin({
              userId: req.user.id,
              timezone: req.user.timezone,
              habitId: payload.habitId,
              localDate: payload.localDate,
              count: payload.count,
              completed: payload.completed,
              note: payload.note,
            });
            if (out.error) {
              opStatus = 'rejected';
              opResult = { error: out.error };
            } else {
              opResult = { habitId: payload.habitId, completed: out.habit.completedToday, localDate: out.localDate };
            }
          }
        } else if (type === 'notification_read') {
          await query(
            `UPDATE notifications SET read = 1, read_at = $1 WHERE id = $2 AND user_id = $3`,
            [new Date().toISOString(), payload.notificationId, req.user.id]
          );
          opResult = { ok: true };
        } else if (type === 'challenge_checkin') {
          const challenge = await queryOne(
            `SELECT * FROM challenges WHERE id = $1 AND user_id = $2`,
            [payload.challengeId, req.user.id]
          );
          if (!challenge) {
            opStatus = 'rejected';
            opResult = { error: 'Challenge not found' };
          } else {
            const targetDate = payload.localDate || todayInTimezone(req.user.timezone);
            const nowIso = new Date().toISOString();
            const ex = await queryOne(
              `SELECT id FROM challenge_checkins WHERE challenge_id = $1 AND local_date = $2`,
              [challenge.id, targetDate]
            );
            if (ex) {
              await query(
                `UPDATE challenge_checkins SET completed = $1, updated_at = $2 WHERE id = $3`,
                [payload.completed ? 1 : 0, nowIso, ex.id]
              );
            } else {
              await query(
                `INSERT INTO challenge_checkins (id, user_id, challenge_id, local_date, completed, note, created_at, updated_at)
                 VALUES ($1, $2, $3, $4, $5, '', $6, $7)`,
                [crypto.randomUUID(), req.user.id, challenge.id, targetDate, payload.completed ? 1 : 0, nowIso, nowIso]
              );
            }
            opResult = { ok: true };
          }
        } else {
          opStatus = 'rejected';
          opResult = { error: `Unknown mutation type: ${type}` };
        }

        await query(
          `INSERT INTO sync_mutations (id, user_id, client_mutation_id, type, status, result_json, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (user_id, client_mutation_id) DO NOTHING`,
          [crypto.randomUUID(), req.user.id, clientMutationId, type, opStatus, JSON.stringify(opResult), new Date().toISOString()]
        );
      } catch (err) {
        opStatus = 'error';
        opResult = { error: err?.message || 'Sync error' };
      }

      results.push({ clientMutationId, status: opStatus, data: opResult, conflict });
    }

    res.json({ syncedAt: new Date().toISOString(), results });
  } catch (err) {
    next(err);
  }
});

// ======================================================
// TODOS (Prioritized Professional To-Do List)
// ======================================================
const PRIORITY_RANK = { urgent: 0, high: 1, medium: 2, low: 3 };

function formatTodo(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    priority: row.priority,
    category: row.category,
    dueDate: row.due_date,
    completed: Boolean(row.completed),
    completedAt: row.completed_at,
    sortOrder: Number(row.sort_order || 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

apiRouter.get('/todos', requireAuth, async (req, res, next) => {
  try {
    const rows = await queryAll(
      `SELECT * FROM todos WHERE user_id = $1 ORDER BY completed ASC, sort_order ASC, created_at DESC`,
      [req.user.id]
    );
    const todos = rows.map(formatTodo).sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      const prDiff = (PRIORITY_RANK[a.priority] ?? 2) - (PRIORITY_RANK[b.priority] ?? 2);
      if (prDiff !== 0) return prDiff;
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      return b.createdAt.localeCompare(a.createdAt);
    });
    res.json({ todos, today: todayInTimezone(req.user.timezone) });
  } catch (err) {
    next(err);
  }
});

const todoSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().max(500).optional(),
  priority: z.enum(['urgent', 'high', 'medium', 'low']).optional(),
  category: z.string().trim().max(40).optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  completed: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
});

apiRouter.post('/todos', requireAuth, async (req, res, next) => {
  try {
    const parsed = todoSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid todo data' });
    const d = parsed.data;
    const id = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const maxRow = await queryOne(`SELECT COALESCE(MAX(sort_order), 0)::int AS m FROM todos WHERE user_id = $1`, [req.user.id]);

    await query(
      `INSERT INTO todos (id, user_id, title, description, priority, category, due_date, completed, completed_at, sort_order, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 0, NULL, $8, $9, $10)`,
      [
        id,
        req.user.id,
        d.title,
        d.description || '',
        d.priority || 'medium',
        d.category || 'personal',
        d.dueDate || null,
        d.sortOrder ?? ((maxRow?.m || 0) + 1),
        nowIso,
        nowIso,
      ]
    );

    const row = await queryOne(`SELECT * FROM todos WHERE id = $1`, [id]);
    res.status(201).json({ todo: formatTodo(row) });
  } catch (err) {
    next(err);
  }
});

apiRouter.patch('/todos/reorder', requireAuth, async (req, res, next) => {
  try {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    const nowIso = new Date().toISOString();
    for (const item of items) {
      if (!item?.id || typeof item.sortOrder !== 'number') continue;
      await query(
        `UPDATE todos SET sort_order = $1, updated_at = $2 WHERE id = $3 AND user_id = $4`,
        [Math.round(item.sortOrder), nowIso, String(item.id), req.user.id]
      );
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

apiRouter.patch('/todos/:id', requireAuth, async (req, res, next) => {
  try {
    const existing = await queryOne(`SELECT * FROM todos WHERE id = $1 AND user_id = $2`, [req.params.id, req.user.id]);
    if (!existing) return res.status(404).json({ error: 'Task not found' });

    const parsed = todoSchema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid task update' });
    const d = parsed.data;
    const nowIso = new Date().toISOString();
    const wasCompleted = Boolean(existing.completed);
    const nextCompleted = d.completed !== undefined ? d.completed : wasCompleted;

    await query(
      `UPDATE todos SET
         title = $1, description = $2, priority = $3, category = $4,
         due_date = $5, completed = $6, completed_at = $7, sort_order = $8, updated_at = $9
       WHERE id = $10 AND user_id = $11`,
      [
        d.title ?? existing.title,
        d.description ?? existing.description,
        d.priority ?? existing.priority,
        d.category ?? existing.category,
        d.dueDate !== undefined ? d.dueDate : existing.due_date,
        nextCompleted ? 1 : 0,
        nextCompleted ? existing.completed_at || nowIso : null,
        d.sortOrder ?? existing.sort_order,
        nowIso,
        existing.id,
        req.user.id,
      ]
    );

    let xp = null;
    if (!wasCompleted && nextCompleted) xp = await awardXp(req.user.id, 10);
    else if (wasCompleted && !nextCompleted) xp = await awardXp(req.user.id, -10);

    const row = await queryOne(`SELECT * FROM todos WHERE id = $1`, [existing.id]);
    res.json({ todo: formatTodo(row), xp });
  } catch (err) {
    next(err);
  }
});

apiRouter.delete('/todos/:id', requireAuth, async (req, res, next) => {
  try {
    const info = await query(`DELETE FROM todos WHERE id = $1 AND user_id = $2`, [req.params.id, req.user.id]);
    if (info.rowCount === 0) return res.status(404).json({ error: 'Task not found' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
