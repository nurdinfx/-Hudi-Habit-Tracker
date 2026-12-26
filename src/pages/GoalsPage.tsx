import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Plus, Target, Trash2, Calendar, CheckCircle2, AlertCircle, Camera } from 'lucide-react';
import { api } from '../lib/api';
import { useApp } from '../contexts/AppContext';
import { useToast } from '../contexts/ToastContext';
import type { Goal } from '../types';
import { AnimatedCheck, Card, EmptyState, Modal } from '../components/ui';
import { ImagePicker, compressImageToDataUrl } from '../components/ImagePicker';
import { cn, fireCelebration, triggerHaptic } from '../lib/utils';

export function GoalsPage() {
  const { user } = useApp();
  const { pushToast } = useToast();
  const [goals, setGoals] = useState<Goal[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [color, setColor] = useState('#6366F1');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [milestonesText, setMilestonesText] = useState('');
  const [newMilestoneByGoal, setNewMilestoneByGoal] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const res = await api<{ goals: Goal[] }>('/api/goals');
      setGoals(res.goals);
    } catch {
      // ignore offline
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  const createGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const milestones = milestonesText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .map((t) => ({ title: t }));
      await api('/api/goals', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          targetDate: targetDate || null,
          imageUrl,
          color,
          milestones,
        }),
      });
      setOpen(false);
      setTitle('');
      setDescription('');
      setTargetDate('');
      setImageUrl(null);
      setMilestonesText('');
      pushToast({ title: 'Goal created', variant: 'success' });
      load();
    } catch (err) {
      pushToast({ title: 'Could not create goal', message: err instanceof Error ? err.message : undefined, variant: 'error' });
    }
  };

  const toggleMilestone = async (milestoneId: string, current: boolean) => {
    triggerHaptic(12);
    try {
      const res = await api<{ goal: Goal; newAchievements: Array<{ title: string }> }>(
        `/api/milestones/${milestoneId}`,
        { method: 'PATCH', body: JSON.stringify({ completed: !current }) }
      );
      setGoals((prev) => prev.map((g) => (g.id === res.goal.id ? res.goal : g)));
      if (!current && res.goal.status === 'completed') {
        fireCelebration('big');
        pushToast({ title: `Goal Completed: ${res.goal.title}!`, variant: 'success' });
      } else if (!current) {
        fireCelebration('small');
      }
    } catch {
      // ignore
    }
  };

  const addMilestone = async (goalId: string) => {
    const val = (newMilestoneByGoal[goalId] || '').trim();
    if (!val) return;
    try {
      const res = await api<{ goal: Goal }>(`/api/goals/${goalId}/milestones`, {
        method: 'POST',
        body: JSON.stringify({ title: val }),
      });
      setGoals((prev) => prev.map((g) => (g.id === goalId ? res.goal : g)));
      setNewMilestoneByGoal((prev) => ({ ...prev, [goalId]: '' }));
    } catch {
      // ignore
    }
  };

  const updateProgress = async (goal: Goal, progress: number) => {
    try {
      const res = await api<{ goal: Goal; completedNow: boolean }>(`/api/goals/${goal.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ progress }),
      });
      setGoals((prev) => prev.map((g) => (g.id === goal.id ? res.goal : g)));
      if (res.completedNow) {
        fireCelebration('big');
        pushToast({ title: `Goal Completed: ${goal.title}!`, variant: 'success' });
      }
    } catch {
      // ignore
    }
  };

  const removeGoal = async (g: Goal) => {
    if (!confirm(`Delete goal "${g.title}"?`)) return;
    await api(`/api/goals/${g.id}`, { method: 'DELETE' });
    setGoals((prev) => prev.filter((item) => item.id !== g.id));
  };

  const changeGoalImage = async (goalId: string, file: File) => {
    try {
      const compressed = await compressImageToDataUrl(file);
      const res = await api<{ goal: Goal }>(`/api/goals/${goalId}`, {
        method: 'PATCH',
        body: JSON.stringify({ imageUrl: compressed }),
      });
      setGoals((prev) => prev.map((g) => (g.id === goalId ? res.goal : g)));
      pushToast({ title: 'Sawirka goal-ka waa la cusboonaysiiyay', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Upload failed', message: err instanceof Error ? err.message : undefined, variant: 'error' });
    }
  };

  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-400">
            Long-Term Direction
          </p>
          <h1 className="font-display mt-1 text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
            Goals
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-indigo-500 to-cyan-500 px-4 py-2.5 text-xs font-semibold text-white shadow-lg transition active:scale-95"
        >
          <Plus className="h-4 w-4" /> New Goal
        </button>
      </div>

      {loading ? (
        <div className="h-40 animate-pulse rounded-3xl bg-slate-200/60 dark:bg-slate-800/50" />
      ) : goals.length === 0 ? (
        <EmptyState
          icon={<Target className="h-7 w-7" />}
          title="No goals yet"
          description="Set clear goals with real deadlines and milestones. LIFE OS will alert you automatically before due dates."
          action={
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="rounded-2xl bg-gradient-to-r from-indigo-500 to-cyan-500 px-4 py-2.5 text-xs font-semibold text-white"
            >
              Create Your First Goal
            </button>
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {goals.map((goal) => {
            const overdue =
              goal.status === 'active' && goal.targetDate && goal.targetDate < todayIso;
            return (
              <Card key={goal.id} className="overflow-hidden p-0">
                {goal.imageUrl && (
                  <div className="relative h-40 w-full overflow-hidden">
                    <img src={goal.imageUrl} alt={goal.title} className="h-full w-full object-cover" />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-transparent" />
                  </div>
                )}
                <div className="space-y-4 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                        {goal.title}
                      </h3>
                      {goal.status === 'completed' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-500">
                          <CheckCircle2 className="h-3 w-3" /> Completed
                        </span>
                      )}
                      {overdue && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-500">
                          <AlertCircle className="h-3 w-3" /> Overdue
                        </span>
                      )}
                    </div>
                    {goal.description && (
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {goal.description}
                      </p>
                    )}
                    {goal.targetDate && (
                      <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        <Calendar className="h-3.5 w-3.5" /> Target: {goal.targetDate}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <label
                      className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-cyan-500/15 hover:text-cyan-400"
                      title="Ku dar ama beddel sawir"
                    >
                      <Camera className="h-4 w-4" />
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) changeGoalImage(goal.id, f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => removeGoal(goal)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-500"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Progress bar */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs font-semibold">
                    <span className="text-slate-500 dark:text-slate-400">Progress</span>
                    <span style={{ color: goal.color }}>{goal.progress}%</span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${goal.progress}%` }}
                      transition={{ duration: 0.6 }}
                      className="h-full rounded-full"
                      style={{ backgroundColor: goal.color }}
                    />
                  </div>
                  {goal.milestones.length === 0 && (
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={goal.progress}
                      onChange={(e) => updateProgress(goal, Number(e.target.value))}
                      className="mt-2 w-full accent-cyan-500"
                    />
                  )}
                </div>

                {/* Milestones */}
                <div className="space-y-2 border-t border-slate-200/70 pt-3 dark:border-slate-800/70">
                  {goal.milestones.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => toggleMilestone(m.id, m.completed)}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition hover:bg-slate-100 dark:hover:bg-slate-800/60"
                    >
                      <AnimatedCheck checked={m.completed} color={goal.color} size={22} />
                      <span
                        className={cn(
                          'text-xs font-medium',
                          m.completed
                            ? 'text-slate-400 line-through'
                            : 'text-slate-800 dark:text-slate-200'
                        )}
                      >
                        {m.title}
                      </span>
                    </button>
                  ))}

                  <div className="flex gap-2 pt-1">
                    <input
                      value={newMilestoneByGoal[goal.id] || ''}
                      onChange={(e) =>
                        setNewMilestoneByGoal((p) => ({ ...p, [goal.id]: e.target.value }))
                      }
                      onKeyDown={(e) => e.key === 'Enter' && addMilestone(goal.id)}
                      placeholder="Add a milestone..."
                      className="flex-1 rounded-xl border border-slate-200 bg-transparent px-3 py-1.5 text-xs outline-none focus:border-cyan-500 dark:border-slate-700"
                    />
                    <button
                      type="button"
                      onClick={() => addMilestone(goal.id)}
                      className="rounded-xl bg-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:bg-slate-800 dark:text-slate-200"
                    >
                      Add
                    </button>
                  </div>
                </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Create Goal" subtitle="Track milestones and real target dates">
        <form onSubmit={createGoal} className="space-y-4">
          <ImagePicker value={imageUrl} onChange={setImageUrl} label="Sawirka Hadafka (Goal Image — ikhtiyaari)" />
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Goal title (e.g. Save $5,000 Emergency Fund)"
            className="w-full rounded-2xl border border-slate-300 bg-transparent px-4 py-2.5 text-sm dark:border-slate-700"
          />
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            placeholder="Why does this goal matter?"
            className="w-full rounded-2xl border border-slate-300 bg-transparent px-4 py-2.5 text-sm dark:border-slate-700"
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="min-w-0">
              <label className="mb-1.5 block text-xs font-medium text-slate-500">Target Date</label>
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="w-full min-w-0 rounded-2xl border border-slate-300 bg-transparent px-3.5 py-2.5 text-sm dark:border-slate-700"
              />
            </div>
            <div className="min-w-0">
              <label className="mb-1.5 block text-xs font-medium text-slate-500">Accent Color</label>
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                {['#6366F1', '#22D3EE', '#34D399', '#F59E0B', '#FB7185'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    className={cn(
                      'h-8 w-8 rounded-full transition active:scale-95',
                      color === c && 'ring-2 ring-white ring-offset-2 ring-offset-slate-900'
                    )}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">
              Milestones (one per line, optional)
            </label>
            <textarea
              value={milestonesText}
              onChange={(e) => setMilestonesText(e.target.value)}
              rows={3}
              placeholder={'Set up savings account\nSave first $1,000\nReach halfway mark'}
              className="w-full rounded-2xl border border-slate-300 bg-transparent px-4 py-2.5 text-sm dark:border-slate-700"
            />
          </div>
          <button
            type="submit"
            className="w-full rounded-2xl bg-gradient-to-r from-indigo-500 to-cyan-500 py-3 text-sm font-semibold text-white"
          >
            Create Goal
          </button>
        </form>
      </Modal>
    </div>
  );
}
