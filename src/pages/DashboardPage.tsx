import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Flame,
  Target,
  Trophy,
  Plus,
  Clock,
  Sparkles,
  RefreshCw,
  ArrowRight,
  CheckCircle2,
  Download,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { api } from '../lib/api';
import { enqueueMutation, loadSnapshot, saveSnapshot } from '../lib/offlineDb';
import { useApp } from '../contexts/AppContext';
import { useToast } from '../contexts/ToastContext';
import type { DashboardData, Habit } from '../types';
import { AnimatedCheck, AnimatedCounter, Card, ProgressRing } from '../components/ui';
import { cn, fireCelebration, formatDateLong, triggerHaptic } from '../lib/utils';

export function DashboardPage() {
  const {
    user,
    isOnline,
    refreshPendingCount,
    setUnreadCount,
    setUser,
    isInstalled,
    canInstallNative,
    promptInstall,
  } = useApp();
  const { pushToast } = useToast();

  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadDashboard = useCallback(async (isPull = false) => {
    if (!user) return;
    if (isPull) setRefreshing(true);
    try {
      if (navigator.onLine) {
        const res = await api<DashboardData>('/api/dashboard');
        setData(res);
        setUnreadCount(res.stats.unreadNotifications);
        await saveSnapshot(user.id, 'dashboard', res);
      } else {
        const cached = await loadSnapshot<DashboardData>(user.id, 'dashboard');
        if (cached?.data) setData(cached.data);
      }
    } catch {
      const cached = await loadSnapshot<DashboardData>(user.id, 'dashboard');
      if (cached?.data) setData(cached.data);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user, setUnreadCount]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const toggleHabitToday = async (habit: Habit) => {
    if (!user || !data) return;
    triggerHaptic(14);
    const nextCompleted = !habit.completedToday;

    // Optimistic update
    const updatedHabits = data.habitsToday.map((h) =>
      h.id === habit.id
        ? {
            ...h,
            completedToday: nextCompleted,
            todayCount: nextCompleted ? h.targetCount : 0,
            pendingSync: !navigator.onLine,
          }
        : h
    );
    const completedCount = updatedHabits.filter((h) => h.completedToday).length;
    const rate =
      updatedHabits.length > 0 ? Math.round((completedCount / updatedHabits.length) * 100) : 0;

    setData({
      ...data,
      habitsToday: updatedHabits,
      stats: {
        ...data.stats,
        completedToday: completedCount,
        completionRate: rate,
      },
    });

    if (nextCompleted && completedCount === updatedHabits.length && updatedHabits.length > 0) {
      fireCelebration('big');
      pushToast({ title: 'Perfect Day!', message: 'Every scheduled habit completed today.', variant: 'success' });
    } else if (nextCompleted) {
      fireCelebration('small');
    }

    if (!navigator.onLine) {
      await enqueueMutation(user.id, 'habit_checkin', {
        habitId: habit.id,
        localDate: data.localNow.date,
        completed: nextCompleted,
        count: nextCompleted ? habit.targetCount : 0,
      });
      await refreshPendingCount();
      pushToast({
        title: 'Saved offline',
        message: `"${habit.title}" will sync automatically when you reconnect.`,
        variant: 'info',
      });
      return;
    }

    try {
      const res = await api<{
        xp: { xp: number; level: number; leveledUp: boolean } | null;
        newAchievements: Array<{ title: string }>;
      }>(`/api/habits/${habit.id}/checkin`, {
        method: 'POST',
        body: JSON.stringify({
          localDate: data.localNow.date,
          completed: nextCompleted,
        }),
      });
      if (res.xp && user) {
        setUser({ ...user, xp: res.xp.xp, level: res.xp.level });
      }
      if (res.newAchievements?.length) {
        fireCelebration('big');
        pushToast({
          title: `Badge Unlocked: ${res.newAchievements[0].title}`,
          variant: 'success',
        });
      }
      loadDashboard();
    } catch (err) {
      pushToast({ title: 'Could not update habit', message: err instanceof Error ? err.message : undefined, variant: 'error' });
      loadDashboard();
    }
  };

  const greeting = (() => {
    const hr = data?.localNow.hour ?? new Date().getHours();
    if (hr < 12) return 'Good morning';
    if (hr < 17) return 'Good afternoon';
    return 'Good evening';
  })();

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-3xl bg-slate-200/60 dark:bg-slate-800/50" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-3xl bg-slate-200/60 dark:bg-slate-800/50" />
          ))}
        </div>
      </div>
    );
  }

  const stats = data?.stats;

  return (
    <div className="space-y-6">
      {/* Header Greeting */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-500">
            {data?.localNow ? formatDateLong(data.localNow.date) : 'Today'} • {data?.timezone || user?.timezone}
          </p>
          <h1 className="font-display mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
            {greeting}, {user?.name.split(' ')[0]}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => loadDashboard(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white/80 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-white dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-200"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
            Refresh
          </button>
          <Link
            to="/habits"
            className="inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-cyan-500 to-indigo-500 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-cyan-500/20 transition active:scale-95"
          >
            <Plus className="h-3.5 w-3.5" /> New Habit
          </Link>
        </div>
      </div>

      {/* Install Prompt Banner (only shown when NOT installed) */}
      {!isInstalled && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-cyan-500/30 bg-gradient-to-r from-cyan-500/12 via-indigo-500/10 to-emerald-500/10 p-4"
        >
          <div className="flex items-center gap-3">
            <img
              src="/icons/icon-192x192.png"
              alt="Hudi-Habit-Tracker"
              className="h-11 w-11 rounded-2xl shadow-md"
            />
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                Install Hudi-Habit-Tracker on your Home Screen
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Full-screen app experience, offline check-ins & real push reminders on iPhone and Samsung.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={promptInstall}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-cyan-500 to-indigo-500 px-4 py-2 text-xs font-semibold text-white shadow-md transition active:scale-95"
          >
            <Download className="h-3.5 w-3.5" />
            {canInstallNative ? 'Install Hudi-Habit-Tracker' : 'How to Install'}
          </button>
        </motion.div>
      )}

      {/* Staggered KPI Row */}
      <motion.div
        initial="hidden"
        animate="show"
        variants={{
          hidden: {},
          show: { transition: { staggerChildren: 0.06 } },
        }}
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        {[
          {
            label: "Today's Completion",
            value: stats?.completionRate || 0,
            suffix: '%',
            sub: `${stats?.completedToday || 0} of ${stats?.scheduledToday || 0} habits done`,
            icon: CheckCircle2,
            color: 'text-cyan-400',
            bg: 'bg-cyan-500/12',
          },
          {
            label: 'Best Active Streak',
            value: stats?.bestCurrentStreak || 0,
            suffix: 'd',
            sub: `All-time best: ${stats?.bestLongestStreak || 0} days`,
            icon: Flame,
            color: 'text-amber-400',
            bg: 'bg-amber-500/12',
          },
          {
            label: 'Active Goals',
            value: stats?.activeGoals || 0,
            suffix: '',
            sub: `${stats?.completedGoals || 0} completed`,
            icon: Target,
            color: 'text-indigo-400',
            bg: 'bg-indigo-500/12',
          },
          {
            label: `Level ${stats?.level || 1}`,
            value: stats?.xp || 0,
            suffix: ' XP',
            sub: `${stats?.achievementCount || 0} badges unlocked`,
            icon: Trophy,
            color: 'text-emerald-400',
            bg: 'bg-emerald-500/12',
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <motion.div
              key={kpi.label}
              variants={{
                hidden: { opacity: 0, y: 14 },
                show: { opacity: 1, y: 0 },
              }}
            >
              <Card className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {kpi.label}
                  </p>
                  <p className="font-display mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
                    <AnimatedCounter value={kpi.value} suffix={kpi.suffix} />
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{kpi.sub}</p>
                </div>
                <div className={cn('flex h-10 w-10 items-center justify-center rounded-2xl', kpi.bg)}>
                  <Icon className={cn('h-5 w-5', kpi.color)} />
                </div>
              </Card>
            </motion.div>
          );
        })}
      </motion.div>

      {/* Progress Ring + 7-Day Trend Chart */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="flex flex-col items-center justify-center text-center">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Daily Discipline Score
          </p>
          <ProgressRing
            progress={stats?.completionRate || 0}
            size={156}
            strokeWidth={12}
            color={stats?.completionRate === 100 ? '#34D399' : '#22D3EE'}
          >
            <span className="font-display text-3xl font-bold text-slate-900 dark:text-white">
              <AnimatedCounter value={stats?.completionRate || 0} suffix="%" />
            </span>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {stats?.completedToday || 0}/{stats?.scheduledToday || 0} done
            </span>
          </ProgressRing>
          <div className="mt-4 w-full">
            <div className="mb-1 flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>Level {stats?.level || 1} XP</span>
              <span>
                {stats?.currentLevelXp || 0} / {stats?.nextLevelXp || 100}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <motion.div
                initial={{ width: 0 }}
                animate={{
                  width: `${Math.min(100, Math.round(((stats?.currentLevelXp || 0) / Math.max(1, stats?.nextLevelXp || 100)) * 100))}%`,
                }}
                transition={{ duration: 0.7 }}
                className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-indigo-500"
              />
            </div>
          </div>
        </Card>

        <Card className="lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Real 7-Day Consistency
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Calculated live from your actual daily check-ins
              </p>
            </div>
            {!isOnline && (
              <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-amber-500">
                Cached snapshot
              </span>
            )}
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data?.weeklyTrend || []}>
                <defs>
                  <linearGradient id="lifeosTrend" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#22D3EE" stopOpacity={0.38} />
                    <stop offset="95%" stopColor="#6366F1" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" vertical={false} />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#94A3B8', fontSize: 12 }}
                />
                <YAxis
                  domain={[0, 100]}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#94A3B8', fontSize: 11 }}
                  tickFormatter={(v) => `${v}%`}
                  width={36}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    border: '1px solid rgba(148,163,184,0.2)',
                    borderRadius: '14px',
                    color: '#F8FAFC',
                    fontSize: '12px',
                  }}
                  formatter={(value: number, _name, item) => [
                    `${value}% (${item.payload.completed}/${item.payload.scheduled})`,
                    'Completion',
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="rate"
                  stroke="#22D3EE"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#lifeosTrend)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Today's Habits + Upcoming Reminders & Active Goals */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Today&apos;s Habits
            </h2>
            <Link
              to="/habits"
              className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-500 hover:text-cyan-400"
            >
              Manage all <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {!data?.habitsToday.length ? (
            <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center dark:border-slate-700">
              <Sparkles className="mx-auto mb-2 h-8 w-8 text-cyan-400" />
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                No habits scheduled yet
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Add your first real daily habit to start tracking streaks and XP.
              </p>
              <Link
                to="/habits"
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950"
              >
                <Plus className="h-3.5 w-3.5" /> Create Habit
              </Link>
            </div>
          ) : (
            <div className="space-y-2.5">
              {data.habitsToday.map((habit) => (
                <motion.button
                  key={habit.id}
                  type="button"
                  whileTap={{ scale: 0.985 }}
                  onClick={() => toggleHabitToday(habit)}
                  className={cn(
                    'flex w-full items-center gap-3.5 rounded-2xl border p-3.5 text-left transition',
                    habit.completedToday
                      ? 'border-emerald-500/25 bg-emerald-500/5'
                      : 'border-slate-200/80 bg-white/60 hover:border-cyan-500/30 dark:border-slate-800 dark:bg-slate-900/50'
                  )}
                >
                  <AnimatedCheck checked={habit.completedToday} color={habit.color} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p
                        className={cn(
                          'truncate text-sm font-semibold',
                          habit.completedToday
                            ? 'text-slate-500 line-through dark:text-slate-400'
                            : 'text-slate-900 dark:text-white'
                        )}
                      >
                        {habit.title}
                      </p>
                      {habit.pendingSync && (
                        <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[9px] font-bold text-amber-500">
                          Pending sync
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {habit.category} • {habit.targetCount} {habit.unit}
                      {habit.reminderTime ? ` • Reminder ${habit.reminderTime}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 rounded-full bg-amber-500/12 px-2.5 py-1 text-xs font-bold text-amber-500">
                    <Flame className={cn('h-3.5 w-3.5', habit.currentStreak > 0 && 'animate-pulse')} />
                    {habit.currentStreak}
                  </div>
                </motion.button>
              ))}
            </div>
          )}
        </Card>

        <div className="space-y-4">
          {/* 28-Day Real Activity Heatmap */}
          <Card>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Last 28 Days Activity
            </h2>
            <p className="mb-3 text-[11px] text-slate-500 dark:text-slate-400">
              {stats?.totalCheckins || 0} total real completions
            </p>
            <div className="grid grid-cols-7 gap-1.5">
              {(data?.heatmap || []).map((cell) => {
                const intensity =
                  cell.count === 0
                    ? 'bg-slate-200 dark:bg-slate-800/80'
                    : cell.count === 1
                      ? 'bg-cyan-500/35'
                      : cell.count === 2
                        ? 'bg-cyan-500/65'
                        : 'bg-emerald-400';
                return (
                  <div
                    key={cell.date}
                    title={`${cell.date}: ${cell.count} completed`}
                    className={cn('aspect-square rounded-md transition', intensity)}
                  />
                );
              })}
            </div>
          </Card>

          {/* Upcoming Reminders */}
          <Card>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Active Reminders
              </h2>
              <Link to="/reminders" className="text-xs font-semibold text-cyan-500">
                Manage
              </Link>
            </div>
            {!data?.upcomingReminders.length ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No scheduled reminders yet.
              </p>
            ) : (
              <div className="space-y-2">
                {data.upcomingReminders.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between rounded-xl bg-slate-100/80 px-3 py-2 dark:bg-slate-800/60"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                        {r.title}
                      </p>
                      <p className="text-[10px] capitalize text-slate-500 dark:text-slate-400">
                        {r.repeatType}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/12 px-2 py-0.5 text-[11px] font-bold text-cyan-500">
                      <Clock className="h-3 w-3" /> {r.scheduledTime}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
