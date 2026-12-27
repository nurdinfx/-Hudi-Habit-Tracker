import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Plus, Flame, Trash2, Clock, Sparkles, Edit3 } from 'lucide-react';
import { api } from '../lib/api';
import { enqueueMutation, loadSnapshot, saveSnapshot } from '../lib/offlineDb';
import { useApp } from '../contexts/AppContext';
import { useToast } from '../contexts/ToastContext';
import type { Habit } from '../types';
import { AnimatedCheck, Card, EmptyState, Modal } from '../components/ui';
import { HabitMonthGrid } from '../components/HabitMonthGrid';
import {
  CATEGORY_COLORS,
  DAY_SHORT,
  cn,
  fireCelebration,
  triggerHaptic,
} from '../lib/utils';

const CATEGORIES = ['health', 'fitness', 'learning', 'worship', 'finance', 'discipline', 'personal'];

export function HabitsPage() {
  const { user, refreshPendingCount, setUser } = useApp();
  const { pushToast } = useToast();
  const [habits, setHabits] = useState<Habit[]>([]);
  const [today, setToday] = useState('');
  const [loading, setLoading] = useState(true);
  const [gridRefresh, setGridRefresh] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Habit | null>(null);

  // Form state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('discipline');
  const [color, setColor] = useState('#22D3EE');
  const [targetCount, setTargetCount] = useState(1);
  const [unit, setUnit] = useState('times');
  const [targetDays, setTargetDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [reminderTime, setReminderTime] = useState('');

  const load = useCallback(async () => {
    if (!user) return;
    try {
      if (navigator.onLine) {
        const res = await api<{ today: string; habits: Habit[] }>('/api/habits');
        setHabits(res.habits);
        setToday(res.today);
        await saveSnapshot(user.id, 'habits', res);
      } else {
        const cached = await loadSnapshot<{ today: string; habits: Habit[] }>(user.id, 'habits');
        if (cached?.data) {
          setHabits(cached.data.habits);
          setToday(cached.data.today);
        }
      }
    } catch {
      const cached = await loadSnapshot<{ today: string; habits: Habit[] }>(user.id, 'habits');
      if (cached?.data) {
        setHabits(cached.data.habits);
        setToday(cached.data.today);
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setDescription('');
    setCategory('discipline');
    setColor('#22D3EE');
    setTargetCount(1);
    setUnit('times');
    setTargetDays([0, 1, 2, 3, 4, 5, 6]);
    setReminderTime('');
    setModalOpen(true);
  };

  const openEdit = (h: Habit) => {
    setEditing(h);
    setTitle(h.title);
    setDescription(h.description);
    setCategory(h.category);
    setColor(h.color);
    setTargetCount(h.targetCount);
    setUnit(h.unit);
    setTargetDays(h.targetDays);
    setReminderTime(h.reminderTime || '');
    setModalOpen(true);
  };

  const saveHabit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        category,
        color,
        frequency: targetDays.length === 7 ? 'daily' : 'custom',
        targetDays: targetDays.length ? targetDays : [0, 1, 2, 3, 4, 5, 6],
        targetCount: Math.max(1, Number(targetCount) || 1),
        unit: unit.trim() || 'times',
        reminderTime: reminderTime || null,
      };
      if (editing) {
        await api(`/api/habits/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        pushToast({ title: 'Habit updated', variant: 'success' });
      } else {
        await api('/api/habits', { method: 'POST', body: JSON.stringify(payload) });
        pushToast({ title: 'Habit created', variant: 'success' });
      }
      setModalOpen(false);
      load();
    } catch (err) {
      pushToast({
        title: 'Save failed',
        message: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    }
  };

  const deleteHabit = async (h: Habit) => {
    if (!confirm(`Delete "${h.title}" and its logs?`)) return;
    try {
      await api(`/api/habits/${h.id}`, { method: 'DELETE' });
      setHabits((prev) => prev.filter((item) => item.id !== h.id));
      pushToast({ title: 'Habit deleted', variant: 'info' });
    } catch (err) {
      pushToast({ title: 'Delete failed', message: err instanceof Error ? err.message : undefined, variant: 'error' });
    }
  };

  const toggleCheck = async (h: Habit) => {
    if (!user) return;
    triggerHaptic(14);
    const nextCompleted = !h.completedToday;

    setHabits((prev) =>
      prev.map((item) =>
        item.id === h.id
          ? {
              ...item,
              completedToday: nextCompleted,
              todayCount: nextCompleted ? item.targetCount : 0,
              pendingSync: !navigator.onLine,
            }
          : item
      )
    );
    if (nextCompleted) fireCelebration('small');

    if (!navigator.onLine) {
      await enqueueMutation(user.id, 'habit_checkin', {
        habitId: h.id,
        localDate: today || new Date().toISOString().slice(0, 10),
        completed: nextCompleted,
        count: nextCompleted ? h.targetCount : 0,
      });
      await refreshPendingCount();
      pushToast({
        title: 'Queued offline',
        message: `"${h.title}" will sync automatically when online.`,
        variant: 'info',
      });
      return;
    }

    try {
      const res = await api<{
        xp: { xp: number; level: number } | null;
        newAchievements: Array<{ title: string }>;
      }>(`/api/habits/${h.id}/checkin`, {
        method: 'POST',
        body: JSON.stringify({ localDate: today, completed: nextCompleted }),
      });
      if (res.xp) setUser({ ...user, xp: res.xp.xp, level: res.xp.level });
      if (res.newAchievements?.length) {
        fireCelebration('big');
        pushToast({ title: `Badge Unlocked: ${res.newAchievements[0].title}`, variant: 'success' });
      }
      setGridRefresh((n) => n + 1);
      load();
    } catch {
      load();
    }
  };

  const addStarterTemplates = async () => {
    try {
      const res = await api<{ created: Habit[] }>('/api/habits/templates', { method: 'POST' });
      pushToast({
        title: 'Starter habits added',
        message: `Added ${res.created.length} daily habits with zero fake history.`,
        variant: 'success',
      });
      load();
    } catch (err) {
      pushToast({ title: 'Could not add templates', message: err instanceof Error ? err.message : undefined, variant: 'error' });
    }
  };

  const toggleDay = (d: number) => {
    setTargetDays((prev) =>
      prev.includes(d) ? (prev.length > 1 ? prev.filter((x) => x !== d) : prev) : [...prev, d].sort()
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-500">
            Daily Execution {today ? `• ${today}` : ''}
          </p>
          <h1 className="font-display mt-1 text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
            Habits
          </h1>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-cyan-500 to-indigo-500 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-cyan-500/20 transition active:scale-95"
          >
            <Plus className="h-4 w-4" /> New Habit
          </button>
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-3xl bg-slate-200/60 dark:bg-slate-800/50" />
          ))}
        </div>
      ) : habits.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="h-7 w-7" />}
          title="Start your real habit system"
          description="Create custom habits tailored to your routine, or add clean starter habits (no fake dates or logs)."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={openCreate}
                className="rounded-2xl bg-gradient-to-r from-cyan-500 to-indigo-500 px-4 py-2.5 text-xs font-semibold text-white"
              >
                Create Custom Habit
              </button>
              <button
                type="button"
                onClick={addStarterTemplates}
                className="rounded-2xl border border-slate-300 px-4 py-2.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                Add Starter Pack (5 Habits)
              </button>
            </div>
          }
        />
      ) : (
        <div className="space-y-6">
          {/* Interactive Monthly Grid with + / Checkmark for every single day */}
          <HabitMonthGrid refreshToken={gridRefresh} onChanged={load} />

          <div className="grid gap-4 md:grid-cols-2">
          {habits.map((h) => (
            <motion.div key={h.id} layout>
              <Card className={cn('space-y-3', h.completedToday && 'ring-1 ring-emerald-500/30')}>
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => toggleCheck(h)}
                    className="mt-0.5 transition active:scale-90"
                    aria-label={`Toggle ${h.title}`}
                  >
                    <AnimatedCheck checked={h.completedToday} color={h.color} size={30} />
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h3
                        className={cn(
                          'truncate text-base font-bold',
                          h.completedToday
                            ? 'text-slate-500 line-through dark:text-slate-400'
                            : 'text-slate-900 dark:text-white'
                        )}
                      >
                        {h.title}
                      </h3>
                      {h.pendingSync && (
                        <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[9px] font-bold text-amber-500">
                          Pending sync
                        </span>
                      )}
                    </div>
                    {h.description && (
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {h.description}
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-medium">
                      <span
                        className="rounded-full px-2 py-0.5 capitalize text-slate-950"
                        style={{ backgroundColor: `${h.color}CC` }}
                      >
                        {h.category}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {h.targetCount} {h.unit}
                      </span>
                      {h.reminderTime && (
                        <span className="inline-flex items-center gap-1 text-cyan-500">
                          <Clock className="h-3 w-3" /> {h.reminderTime}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 px-2.5 py-1 text-xs font-bold text-amber-500">
                      <Flame className={cn('h-3.5 w-3.5', h.currentStreak > 0 && 'animate-pulse')} />
                      {h.currentStreak}d
                    </span>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(h)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
                        aria-label="Edit habit"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteHabit(h)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-500"
                        aria-label="Delete habit"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Real 7-Day Mini Tracker */}
                <div className="flex items-center justify-between border-t border-slate-200/70 pt-3 dark:border-slate-800/70">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Best: <strong className="text-slate-900 dark:text-white">{h.longestStreak}d</strong> • Total:{' '}
                    <strong className="text-slate-900 dark:text-white">{h.totalCompletions}</strong>
                  </span>
                  <div className="flex items-center gap-1.5">
                    {h.last7Days.map((day) => (
                      <div
                        key={day.date}
                        title={`${day.date}: ${day.completed ? 'Done' : day.scheduled ? 'Missed' : 'Rest day'}`}
                        className={cn(
                          'h-3.5 w-3.5 rounded-md transition',
                          day.completed
                            ? ''
                            : day.scheduled
                              ? 'bg-slate-200 dark:bg-slate-800'
                              : 'border border-dashed border-slate-300 dark:border-slate-700'
                        )}
                        style={day.completed ? { backgroundColor: h.color } : undefined}
                      />
                    ))}
                  </div>
                </div>
              </Card>
            </motion.div>
          ))}
          </div>
        </div>
      )}

      {/* Create / Edit Habit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Habit' : 'New Habit'}
        subtitle="Configure schedule, target, and optional daily push reminder"
      >
        <form onSubmit={saveHabit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Habit Title
            </label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Morning Workout, Read Quran, Save $10"
              className="w-full rounded-2xl border border-slate-300 bg-transparent px-4 py-2.5 text-sm outline-none focus:border-cyan-500 dark:border-slate-700"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Description (optional)
            </label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short motivation or rule"
              className="w-full rounded-2xl border border-slate-300 bg-transparent px-4 py-2.5 text-sm outline-none focus:border-cyan-500 dark:border-slate-700"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  setColor(CATEGORY_COLORS[e.target.value] || '#22D3EE');
                }}
                className="min-h-[44px] w-full min-w-0 rounded-2xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm capitalize dark:border-slate-700 dark:bg-slate-900"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Daily Reminder (optional)
              </label>
              <input
                type="time"
                value={reminderTime}
                onChange={(e) => setReminderTime(e.target.value)}
                className="w-full min-w-0 rounded-2xl border border-slate-300 bg-transparent px-3.5 py-2.5 text-sm dark:border-slate-700"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Target Amount
              </label>
              <input
                type="number"
                min={1}
                value={targetCount}
                onChange={(e) => setTargetCount(Number(e.target.value))}
                className="w-full rounded-2xl border border-slate-300 bg-transparent px-3 py-2.5 text-sm dark:border-slate-700"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Unit
              </label>
              <input
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="pages, mins, times"
                className="w-full rounded-2xl border border-slate-300 bg-transparent px-3 py-2.5 text-sm dark:border-slate-700"
              />
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Repeat Days
            </label>
            <div className="grid grid-cols-7 gap-1.5">
              {DAY_SHORT.map((lbl, idx) => {
                const selected = targetDays.includes(idx);
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => toggleDay(idx)}
                    className={cn(
                      'rounded-xl py-2 text-xs font-bold transition',
                      selected
                        ? 'bg-cyan-500 text-slate-950'
                        : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                    )}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>
          </div>
          <button
            type="submit"
            className="w-full rounded-2xl bg-gradient-to-r from-cyan-500 to-indigo-500 py-3 text-sm font-semibold text-white shadow-lg"
          >
            {editing ? 'Save Changes' : 'Create Habit'}
          </button>
        </form>
      </Modal>
    </div>
  );
}
