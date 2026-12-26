import { query, queryAll, queryOne } from './db.js';
import { addDaysToDateStr, diffDays, getLocalParts } from './dates.js';
import { createAndDispatchNotification, getUserPreferences } from './push.js';
import { computeChallengeStreak } from './gamification.js';

let schedulerHandle = null;
let isRunning = false;

export function startScheduler(intervalMs = 30000) {
  if (schedulerHandle) return;
  setTimeout(() => runSchedulerTick().catch((e) => console.error('[scheduler]', e.message)), 6000);
  schedulerHandle = setInterval(() => {
    runSchedulerTick().catch((e) => console.error('[scheduler]', e.message));
  }, intervalMs);
  console.log(`[Hudi-Habit-Tracker] Notification scheduler started (${Math.round(intervalMs / 1000)}s interval)`);
}

export function stopScheduler() {
  if (schedulerHandle) {
    clearInterval(schedulerHandle);
    schedulerHandle = null;
  }
}

export async function runSchedulerTick(now = new Date()) {
  if (isRunning) return;
  isRunning = true;
  try {
    const users = await queryAll(`SELECT id, name, timezone FROM users`);
    for (const user of users) {
      const local = getLocalParts(now, user.timezone);
      const prefs = await getUserPreferences(user.id);

      await processCustomReminders(user, local);
      await processHabitReminderTimes(user, local);
      await processDisciplineAlerts(user, local, prefs);
      await processGoalAlerts(user, local, prefs);
      await processChallengeAlerts(user, local, prefs);
    }
  } finally {
    isRunning = false;
  }
}

function shouldReminderFireToday(reminder, local) {
  let weekdays = [0, 1, 2, 3, 4, 5, 6];
  try {
    weekdays = JSON.parse(reminder.weekdays || '[0,1,2,3,4,5,6]');
  } catch {
    weekdays = [0, 1, 2, 3, 4, 5, 6];
  }

  switch (reminder.repeat_type) {
    case 'once':
      return reminder.scheduled_date === local.date;
    case 'daily':
      return true;
    case 'weekdays':
      return local.dayOfWeek >= 1 && local.dayOfWeek <= 5;
    case 'weekends':
      return local.dayOfWeek === 0 || local.dayOfWeek === 6;
    case 'weekly':
    case 'custom':
      return weekdays.includes(local.dayOfWeek);
    default:
      return true;
  }
}

async function processCustomReminders(user, local) {
  const reminders = await queryAll(
    `SELECT * FROM reminders WHERE user_id = $1 AND enabled = 1`,
    [user.id]
  );

  for (const r of reminders) {
    if (r.scheduled_time !== local.time) continue;
    if (!shouldReminderFireToday(r, local)) continue;

    const dedupeKey = `reminder:${r.id}:${local.date}:${local.time}`;
    const url = r.habit_id ? '/habits' : r.goal_id ? '/goals' : '/reminders';

    const result = await createAndDispatchNotification({
      userId: user.id,
      category: r.category || 'habits',
      title: r.title,
      body: r.description || 'Scheduled reminder from Hudi-Habit-Tracker.',
      url,
      dedupeKey,
      meta: { reminderId: r.id, habitId: r.habit_id, goalId: r.goal_id },
    });

    if (!result.skipped) {
      await query(
        `UPDATE reminders SET last_sent_at = $1, updated_at = $2 WHERE id = $3`,
        [new Date().toISOString(), new Date().toISOString(), r.id]
      );
      if (r.repeat_type === 'once') {
        await query(`UPDATE reminders SET enabled = 0 WHERE id = $1`, [r.id]);
      }
    }
  }
}

async function processHabitReminderTimes(user, local) {
  const habits = await queryAll(
    `SELECT * FROM habits WHERE user_id = $1 AND archived = 0 AND reminder_time = $2`,
    [user.id, local.time]
  );

  for (const h of habits) {
    let targetDays = [0, 1, 2, 3, 4, 5, 6];
    try {
      targetDays = JSON.parse(h.target_days || '[0,1,2,3,4,5,6]');
    } catch {
      targetDays = [0, 1, 2, 3, 4, 5, 6];
    }
    if (!targetDays.includes(local.dayOfWeek)) continue;

    const log = await queryOne(
      `SELECT completed FROM habit_logs WHERE habit_id = $1 AND local_date = $2`,
      [h.id, local.date]
    );
    if (log?.completed) continue;

    await createAndDispatchNotification({
      userId: user.id,
      category: 'habits',
      title: `Habit Reminder: ${h.title}`,
      body: h.description || `Time to complete your ${h.category} habit (${h.target_count} ${h.unit}).`,
      url: '/habits',
      dedupeKey: `habit:${h.id}:${local.date}:${local.time}`,
      meta: { habitId: h.id },
    });
  }
}

async function processDisciplineAlerts(user, local, prefs) {
  if (!prefs.disciplineEnabled) return;

  const habits = await queryAll(
    `SELECT * FROM habits WHERE user_id = $1 AND archived = 0`,
    [user.id]
  );
  if (habits.length === 0) return;

  const scheduledToday = habits.filter((h) => {
    try {
      return JSON.parse(h.target_days || '[0,1,2,3,4,5,6]').includes(local.dayOfWeek);
    } catch {
      return true;
    }
  });
  if (scheduledToday.length === 0) return;

  let completedTodayCount = 0;
  for (const h of scheduledToday) {
    const log = await queryOne(
      `SELECT completed FROM habit_logs WHERE habit_id = $1 AND local_date = $2`,
      [h.id, local.date]
    );
    if (log?.completed) completedTodayCount++;
  }

  if (prefs.morningTime === local.time && completedTodayCount < scheduledToday.length) {
    await createAndDispatchNotification({
      userId: user.id,
      category: 'discipline',
      title: `Good morning, ${user.name.split(' ')[0]}`,
      body: `You have ${scheduledToday.length} habit${scheduledToday.length === 1 ? '' : 's'} scheduled today. Maanta dadaal, berri isbeddel!`,
      url: '/dashboard',
      dedupeKey: `discipline:morning:${user.id}:${local.date}`,
    });
  }

  if (prefs.eveningTime === local.time) {
    const remaining = scheduledToday.length - completedTodayCount;
    const body =
      remaining === 0
        ? `Perfect day! All ${scheduledToday.length} habits completed today.`
        : `You completed ${completedTodayCount}/${scheduledToday.length} habits today. ${remaining} remaining before the day ends.`;
    await createAndDispatchNotification({
      userId: user.id,
      category: 'discipline',
      title: remaining === 0 ? 'Evening Review: Perfect Day!' : 'Evening Progress Review',
      body,
      url: '/habits',
      dedupeKey: `discipline:evening:${user.id}:${local.date}`,
    });
  }

  if (
    Number(prefs.weeklyReviewDay) === local.dayOfWeek &&
    prefs.weeklyReviewTime === local.time
  ) {
    const weekAgo = addDaysToDateStr(local.date, -6);
    const weeklyDoneRow = await queryOne(
      `SELECT COUNT(*)::int AS cnt FROM habit_logs
       WHERE user_id = $1 AND completed = 1 AND local_date >= $2 AND local_date <= $3`,
      [user.id, weekAgo, local.date]
    );
    const weeklyDone = weeklyDoneRow?.cnt || 0;

    await createAndDispatchNotification({
      userId: user.id,
      category: 'discipline',
      title: 'Weekly Discipline Review',
      body: `You logged ${weeklyDone} habit completion${weeklyDone === 1 ? '' : 's'} over the past 7 days. Joogtayntu waa furaha guusha!`,
      url: '/dashboard',
      dedupeKey: `discipline:weekly:${user.id}:${local.date}`,
    });
  }
}

async function processGoalAlerts(user, local, prefs) {
  if (!prefs.goalsEnabled) return;
  if (local.time !== '09:00') return;

  const activeGoals = await queryAll(
    `SELECT * FROM goals WHERE user_id = $1 AND status = 'active' AND target_date IS NOT NULL AND target_date != ''`,
    [user.id]
  );

  for (const g of activeGoals) {
    const delta = diffDays(g.target_date, local.date);
    if (delta === 2 || delta === 1) {
      await createAndDispatchNotification({
        userId: user.id,
        category: 'goals',
        title: `Upcoming Deadline: ${g.title}`,
        body: `Due in ${delta} day${delta === 1 ? '' : 's'} (${g.target_date}). Current progress: ${g.progress}%.`,
        url: '/goals',
        dedupeKey: `goal:due:${g.id}:${local.date}`,
        meta: { goalId: g.id, targetDate: g.target_date },
      });
    } else if (delta < 0) {
      await createAndDispatchNotification({
        userId: user.id,
        category: 'goals',
        title: `Overdue Goal: ${g.title}`,
        body: `Target date ${g.target_date} has passed (${Math.abs(delta)} day${Math.abs(delta) === 1 ? '' : 's'} overdue).`,
        url: '/goals',
        dedupeKey: `goal:overdue:${g.id}:${local.date}`,
        meta: { goalId: g.id, targetDate: g.target_date },
      });
    }
  }
}

async function processChallengeAlerts(user, local, prefs) {
  if (!prefs.challengesEnabled) return;

  const challenges = await queryAll(
    `SELECT * FROM challenges WHERE user_id = $1 AND status = 'active'`,
    [user.id]
  );

  for (const c of challenges) {
    if (local.date < c.start_date || local.date > c.end_date) continue;

    const targetTime = c.reminder_time || '19:00';
    if (local.time !== targetTime) continue;

    const todayDone = await queryOne(
      `SELECT completed FROM challenge_checkins WHERE challenge_id = $1 AND local_date = $2 AND completed = 1`,
      [c.id, local.date]
    );
    if (todayDone) continue;

    const { current } = await computeChallengeStreak(c.id, user.id, user.timezone);
    const title =
      current > 0
        ? `Protect your ${current}-day streak: ${c.title}`
        : `Daily Challenge Check-in: ${c.title}`;
    const body =
      current > 0
        ? `Check in before midnight so you keep your ${current}-day challenge streak alive!`
        : `Check in today to stay on track with your ${c.duration_days}-day challenge.`;

    await createAndDispatchNotification({
      userId: user.id,
      category: 'challenges',
      title,
      body,
      url: '/challenges',
      dedupeKey: `challenge:${c.id}:${local.date}`,
      meta: { challengeId: c.id },
    });
  }
}
