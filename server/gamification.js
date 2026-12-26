import crypto from 'node:crypto';
import { query, queryAll, queryOne } from './db.js';
import { addDaysToDateStr, getWeekdayOfDateStr, todayInTimezone } from './dates.js';
import { createAndDispatchNotification } from './push.js';

export function xpForLevel(level) {
  return Math.round(100 * Math.pow(level, 1.35));
}

export function levelFromXp(xp) {
  let level = 1;
  let remaining = Math.max(0, Number(xp) || 0);
  while (remaining >= xpForLevel(level)) {
    remaining -= xpForLevel(level);
    level++;
  }
  return {
    level,
    currentLevelXp: remaining,
    nextLevelXp: xpForLevel(level),
  };
}

export async function computeHabitStreak(habitRow, userId, timezone) {
  const logs = await queryAll(
    `SELECT local_date, completed FROM habit_logs
     WHERE user_id = $1 AND habit_id = $2 AND completed = 1
     ORDER BY local_date DESC`,
    [userId, habitRow.id]
  );

  if (logs.length === 0) return { current: 0, longest: 0 };

  const completedSet = new Set(logs.map((l) => l.local_date));
  let targetDays = [0, 1, 2, 3, 4, 5, 6];
  try {
    targetDays = JSON.parse(habitRow.target_days || '[0,1,2,3,4,5,6]');
  } catch {
    targetDays = [0, 1, 2, 3, 4, 5, 6];
  }
  const targetSet = new Set(targetDays);

  const today = todayInTimezone(timezone);
  let current = 0;
  let cursor = completedSet.has(today) ? today : addDaysToDateStr(today, -1);

  for (let i = 0; i < 400; i++) {
    const dow = getWeekdayOfDateStr(cursor);
    if (!targetSet.has(dow) && !completedSet.has(cursor)) {
      cursor = addDaysToDateStr(cursor, -1);
      continue;
    }
    if (completedSet.has(cursor)) {
      current++;
      cursor = addDaysToDateStr(cursor, -1);
    } else {
      break;
    }
  }

  const sortedAsc = Array.from(completedSet).sort();
  let longest = 0;
  let run = 0;
  let prev = null;
  for (const d of sortedAsc) {
    if (!prev) {
      run = 1;
    } else {
      let gapCursor = addDaysToDateStr(prev, 1);
      let broken = false;
      while (gapCursor < d) {
        if (targetSet.has(getWeekdayOfDateStr(gapCursor))) {
          broken = true;
          break;
        }
        gapCursor = addDaysToDateStr(gapCursor, 1);
      }
      run = broken ? 1 : run + 1;
    }
    if (run > longest) longest = run;
    prev = d;
  }

  return { current, longest };
}

export async function computeChallengeStreak(challengeId, userId, timezone) {
  const logs = await queryAll(
    `SELECT local_date FROM challenge_checkins
     WHERE user_id = $1 AND challenge_id = $2 AND completed = 1
     ORDER BY local_date DESC`,
    [userId, challengeId]
  );

  if (logs.length === 0) return { current: 0, longest: 0, completedDays: 0 };

  const set = new Set(logs.map((l) => l.local_date));
  const today = todayInTimezone(timezone);
  let cursor = set.has(today) ? today : addDaysToDateStr(today, -1);
  let current = 0;
  while (set.has(cursor)) {
    current++;
    cursor = addDaysToDateStr(cursor, -1);
  }

  const asc = Array.from(set).sort();
  let longest = 0;
  let run = 0;
  let prev = null;
  for (const d of asc) {
    run = prev && addDaysToDateStr(prev, 1) === d ? run + 1 : 1;
    if (run > longest) longest = run;
    prev = d;
  }

  return { current, longest, completedDays: set.size };
}

export async function awardXp(userId, delta) {
  const user = await queryOne(`SELECT id, xp, level FROM users WHERE id = $1`, [userId]);
  if (!user || delta === 0) return null;

  const newXp = Math.max(0, Number(user.xp) + delta);
  const { level: newLevel } = levelFromXp(newXp);
  const leveledUp = newLevel > Number(user.level);

  await query(
    `UPDATE users SET xp = $1, level = $2, updated_at = $3 WHERE id = $4`,
    [newXp, newLevel, new Date().toISOString(), userId]
  );

  if (leveledUp) {
    await createAndDispatchNotification({
      userId,
      category: 'achievements',
      title: `Level ${newLevel} Achieved!`,
      body: `Your consistency moved you up to Level ${newLevel} with ${newXp} XP.`,
      url: '/profile',
      dedupeKey: `level-up:${userId}:${newLevel}`,
      meta: { level: newLevel, xp: newXp },
    });
  }

  return { xp: newXp, level: newLevel, leveledUp };
}

const ACHIEVEMENT_DEFS = [
  { code: 'first_habit_done', title: 'First Step', description: 'Complete your very first habit check-in.', icon: 'sparkles', color: '#22D3EE', xp: 25 },
  { code: 'streak_3', title: 'Momentum Builder', description: 'Reach a 3-day streak on any habit.', icon: 'flame', color: '#F59E0B', xp: 40 },
  { code: 'streak_7', title: '7-Day Unstoppable', description: 'Complete a 7-day streak on any habit.', icon: 'flame', color: '#FB7185', xp: 80 },
  { code: 'streak_30', title: 'Monthly Master', description: 'Maintain a 30-day habit streak.', icon: 'crown', color: '#A78BFA', xp: 250 },
  { code: 'perfect_day', title: 'Perfect Day', description: 'Complete every scheduled habit today.', icon: 'check-circle', color: '#34D399', xp: 60 },
  { code: 'first_goal_done', title: 'Goal Crusher', description: 'Complete your first goal.', icon: 'target', color: '#6366F1', xp: 120 },
  { code: 'challenge_done', title: 'Challenge Champion', description: 'Finish a full daily challenge.', icon: 'trophy', color: '#FBBF24', xp: 180 },
  { code: 'habits_25', title: 'Discipline Engine', description: 'Log 25 total habit completions.', icon: 'zap', color: '#22D3EE', xp: 100 },
  { code: 'consistency_30', title: 'Monthly Consistency', description: 'Complete habits across 20 different days in a single month.', icon: 'award', color: '#34D399', xp: 200 },
];

export async function evaluateAchievements(userId, timezone) {
  const unlockedRows = await queryAll(
    `SELECT code FROM achievements WHERE user_id = $1`,
    [userId]
  );
  const unlockedSet = new Set(unlockedRows.map((r) => r.code));

  const totalCompletedRow = await queryOne(
    `SELECT COUNT(*)::int AS cnt FROM habit_logs WHERE user_id = $1 AND completed = 1`,
    [userId]
  );
  const totalCompleted = totalCompletedRow?.cnt || 0;

  const habits = await queryAll(
    `SELECT * FROM habits WHERE user_id = $1 AND archived = 0`,
    [userId]
  );

  let maxStreak = 0;
  const today = todayInTimezone(timezone);
  const todayDow = getWeekdayOfDateStr(today);
  let scheduledTodayCount = 0;
  let completedTodayCount = 0;

  for (const h of habits) {
    const { current, longest } = await computeHabitStreak(h, userId, timezone);
    if (Math.max(current, longest) > maxStreak) maxStreak = Math.max(current, longest);

    let days = [0, 1, 2, 3, 4, 5, 6];
    try {
      days = JSON.parse(h.target_days || '[0,1,2,3,4,5,6]');
    } catch {
      days = [0, 1, 2, 3, 4, 5, 6];
    }
    if (days.includes(todayDow)) {
      scheduledTodayCount++;
      const log = await queryOne(
        `SELECT completed FROM habit_logs WHERE habit_id = $1 AND local_date = $2`,
        [h.id, today]
      );
      if (log?.completed) completedTodayCount++;
    }
  }

  const completedGoals =
    (await queryOne(
      `SELECT COUNT(*)::int AS cnt FROM goals WHERE user_id = $1 AND status = 'completed'`,
      [userId]
    ))?.cnt || 0;

  const completedChallenges =
    (await queryOne(
      `SELECT COUNT(*)::int AS cnt FROM challenges WHERE user_id = $1 AND status = 'completed'`,
      [userId]
    ))?.cnt || 0;

  const currentMonthPrefix = today.slice(0, 7);
  const monthActiveDays =
    (await queryOne(
      `SELECT COUNT(DISTINCT local_date)::int AS cnt FROM habit_logs
       WHERE user_id = $1 AND completed = 1 AND local_date LIKE $2`,
      [userId, `${currentMonthPrefix}%`]
    ))?.cnt || 0;

  const checks = {
    first_habit_done: totalCompleted >= 1,
    streak_3: maxStreak >= 3,
    streak_7: maxStreak >= 7,
    streak_30: maxStreak >= 30,
    perfect_day: scheduledTodayCount >= 1 && completedTodayCount >= scheduledTodayCount,
    first_goal_done: completedGoals >= 1,
    challenge_done: completedChallenges >= 1,
    habits_25: totalCompleted >= 25,
    consistency_30: monthActiveDays >= 20,
  };

  const newlyUnlocked = [];
  for (const def of ACHIEVEMENT_DEFS) {
    if (unlockedSet.has(def.code)) continue;
    if (!checks[def.code]) continue;

    const id = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const res = await query(
      `INSERT INTO achievements (id, user_id, code, title, description, icon, color, xp_awarded, unlocked_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (user_id, code) DO NOTHING`,
      [id, userId, def.code, def.title, def.description, def.icon, def.color, def.xp, nowIso]
    );
    if (res.rowCount > 0) {
      newlyUnlocked.push(def);
      await awardXp(userId, def.xp);
      await createAndDispatchNotification({
        userId,
        category: 'achievements',
        title: `Badge Unlocked: ${def.title}`,
        body: `${def.description} (+${def.xp} XP)`,
        url: '/achievements',
        dedupeKey: `achievement:${userId}:${def.code}`,
        meta: { code: def.code, xp: def.xp },
      });
    }
  }

  return newlyUnlocked;
}

export function getAchievementCatalog() {
  return ACHIEVEMENT_DEFS;
}
