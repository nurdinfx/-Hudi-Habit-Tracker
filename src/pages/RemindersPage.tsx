import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Clock, Trash2, Globe, Bell } from 'lucide-react';
import { api } from '../lib/api';
import { useApp } from '../contexts/AppContext';
import { useToast } from '../contexts/ToastContext';
import type { Goal, Habit, Reminder } from '../types';
import { Card, EmptyState, Modal } from '../components/ui';
import { DAY_SHORT, cn } from '../lib/utils';

export function RemindersPage() {
  const { user } = useApp();
  const { pushToast } = useToast();
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<Reminder['category']>('habits');
  const [scheduledDate, setScheduledDate] = useState('');
  const [scheduledTime, setScheduledTime] = useState('08:00');
  const [repeatType, setRepeatType] = useState<Reminder['repeatType']>('daily');
  const [weekdays, setWeekdays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [habitId, setHabitId] = useState('');
  const [goalId, setGoalId] = useState('');

  const load = useCallback(async () => {
    try {
      const [remRes, habRes, goalRes] = await Promise.all([
        api<{ reminders: Reminder[] }>('/api/reminders'),
        api<{ habits: Habit[] }>('/api/habits'),
        api<{ goals: Goal[] }>('/api/goals'),
      ]);
      setReminders(remRes.reminders);
      setHabits(habRes.habits);
      setGoals(goalRes.goals);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/api/reminders', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          category,
          scheduledDate: scheduledDate || null,
          scheduledTime,
          repeatType,
          weekdays,
          habitId: habitId || null,
          goalId: goalId || null,
          enabled: true,
        }),
      });
      setOpen(false);
      setTitle('');
      setDescription('');
      setScheduledDate('');
      setHabitId('');
      setGoalId('');
      pushToast({ title: 'Reminder scheduled on server', variant: 'success' });
      load();
    } catch (err) {
      pushToast({ title: 'Save failed', message: err instanceof Error ? err.message : undefined, variant: 'error' });
    }
  };

  const toggleEnabled = async (r: Reminder) => {
    const res = await api<{ reminder: Reminder }>(`/api/reminders/${r.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled: !r.enabled }),
    });
    setReminders((prev) => prev.map((x) => (x.id === r.id ? res.reminder : x)));
  };

  const remove = async (r: Reminder) => {
    await api(`/api/reminders/${r.id}`, { method: 'DELETE' });
    setReminders((prev) => prev.filter((x) => x.id !== r.id));
  };

  const toggleDay = (d: number) => {
    setWeekdays((prev) =>
      prev.includes(d) ? (prev.length > 1 ? prev.filter((x) => x !== d) : prev) : [...prev, d].sort()
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-cyan-500">
            <Globe className="h-3.5 w-3.5" /> Server Scheduler • {user?.timezone}
          </p>
          <h1 className="font-display mt-1 text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
            Custom Reminders
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-cyan-500 to-indigo-500 px-4 py-2.5 text-xs font-semibold text-white shadow-lg"
        >
          <Plus className="h-4 w-4" /> New Reminder
        </button>
      </div>

      <Card className="flex items-start gap-3 border-cyan-500/25 bg-cyan-500/5 text-xs text-slate-600 dark:text-slate-300">
        <Bell className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
        <p>
          Reminders run on the <strong>Hudi-Habit-Tracker server scheduler</strong> using your timezone (
          <strong>{user?.timezone}</strong>), with deduplication and quiet-hours support — they do
          not rely on browser tabs staying open or <code>setTimeout</code>.
        </p>
      </Card>

      {loading ? (
        <div className="h-32 animate-pulse rounded-3xl bg-slate-200/60 dark:bg-slate-800/50" />
      ) : reminders.length === 0 ? (
        <EmptyState
          icon={<Clock className="h-7 w-7" />}
          title="No custom reminders"
          description="Schedule habit, workout, reading, worship, saving, or goal alerts on your exact timezone."
          action={
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="rounded-2xl bg-gradient-to-r from-cyan-500 to-indigo-500 px-4 py-2.5 text-xs font-semibold text-white"
            >
              Schedule First Reminder
            </button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {reminders.map((r) => (
            <Card key={r.id} className={cn('space-y-3', !r.enabled && 'opacity-65')}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-display text-2xl font-bold text-cyan-500">
                      {r.scheduledTime}
                    </span>
                    <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold capitalize text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {r.repeatType}
                    </span>
                  </div>
                  <h3 className="mt-1 text-base font-bold text-slate-900 dark:text-white">
                    {r.title}
                  </h3>
                  {r.description && (
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {r.description}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => toggleEnabled(r)}
                  className={cn(
                    'relative h-7 w-12 shrink-0 rounded-full transition',
                    r.enabled ? 'bg-cyan-500' : 'bg-slate-300 dark:bg-slate-700'
                  )}
                  aria-label="Toggle reminder"
                >
                  <span
                    className={cn(
                      'absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all',
                      r.enabled ? 'left-6' : 'left-1'
                    )}
                  />
                </button>
              </div>
              <div className="flex items-center justify-between border-t border-slate-200/70 pt-2.5 text-[11px] text-slate-500 dark:border-slate-800/70 dark:text-slate-400">
                <span className="capitalize">
                  Category: {r.category}
                  {r.scheduledDate ? ` • ${r.scheduledDate}` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => remove(r)}
                  className="inline-flex items-center gap-1 text-rose-500 hover:underline"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Schedule Reminder" subtitle={`Timezone: ${user?.timezone}`}>
        <form onSubmit={create} className="space-y-4">
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Reminder title (e.g. Evening Reading)"
            className="w-full rounded-2xl border border-slate-300 bg-transparent px-4 py-2.5 text-sm dark:border-slate-700"
          />
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Description (optional)"
            className="w-full rounded-2xl border border-slate-300 bg-transparent px-4 py-2.5 text-sm dark:border-slate-700"
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-medium text-slate-500">Time</label>
              <input
                type="time"
                required
                value={scheduledTime}
                onChange={(e) => setScheduledTime(e.target.value)}
                className="w-full min-w-0 rounded-2xl border border-slate-300 bg-transparent px-3.5 py-2.5 text-sm dark:border-slate-700"
              />
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-medium text-slate-500">Repeat</label>
              <select
                value={repeatType}
                onChange={(e) => setRepeatType(e.target.value as Reminder['repeatType'])}
                className="min-h-[44px] w-full min-w-0 rounded-2xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="daily">Daily</option>
                <option value="weekdays">Weekdays</option>
                <option value="weekends">Weekends</option>
                <option value="custom">Selected Days</option>
                <option value="once">One Time</option>
              </select>
            </div>
          </div>
          {repeatType === 'once' && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-500">Date</label>
              <input
                type="date"
                required
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className="w-full rounded-2xl border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
              />
            </div>
          )}
          {(repeatType === 'custom' || repeatType === 'weekly') && (
            <div className="grid grid-cols-7 gap-1.5">
              {DAY_SHORT.map((lbl, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => toggleDay(idx)}
                  className={cn(
                    'rounded-xl py-2 text-xs font-bold',
                    weekdays.includes(idx) ? 'bg-cyan-500 text-slate-950' : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
                  )}
                >
                  {lbl}
                </button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <select
              value={habitId}
              onChange={(e) => setHabitId(e.target.value)}
              className="w-full rounded-2xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="">Link habit (optional)</option>
              {habits.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.title}
                </option>
              ))}
            </select>
            <select
              value={goalId}
              onChange={(e) => setGoalId(e.target.value)}
              className="w-full rounded-2xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="">Link goal (optional)</option>
              {goals.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title}
                </option>
              ))}
            </select>
          </div>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as Reminder['category'])}
            className="w-full rounded-2xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="habits">Habits</option>
            <option value="goals">Goals</option>
            <option value="challenges">Challenges</option>
            <option value="discipline">Daily Discipline</option>
          </select>
          <button
            type="submit"
            className="w-full rounded-2xl bg-gradient-to-r from-cyan-500 to-indigo-500 py-3 text-sm font-semibold text-white"
          >
            Save Scheduled Reminder
          </button>
        </form>
      </Modal>
    </div>
  );
}
