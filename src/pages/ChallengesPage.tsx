import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Plus, Flame, Trash2, CheckCircle2, Trophy, Clock, Camera } from 'lucide-react';
import { api } from '../lib/api';
import { useApp } from '../contexts/AppContext';
import { useToast } from '../contexts/ToastContext';
import type { Challenge } from '../types';
import { Card, EmptyState, Modal } from '../components/ui';
import { ImagePicker, compressImageToDataUrl } from '../components/ImagePicker';
import { cn, fireCelebration, triggerHaptic } from '../lib/utils';

export function ChallengesPage() {
  const { user } = useApp();
  const { pushToast } = useToast();
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [today, setToday] = useState('');
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [durationDays, setDurationDays] = useState(30);
  const [reminderTime, setReminderTime] = useState('19:00');
  const [color, setColor] = useState('#34D399');
  const [imageUrl, setImageUrl] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api<{ today: string; challenges: Challenge[] }>('/api/challenges');
      setChallenges(res.challenges);
      setToday(res.today);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  const createChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/api/challenges', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          durationDays: Number(durationDays) || 30,
          startDate: today || undefined,
          reminderTime: reminderTime || null,
          color,
          imageUrl,
        }),
      });
      setOpen(false);
      setTitle('');
      setDescription('');
      setImageUrl(null);
      pushToast({ title: 'Challenge started!', variant: 'success' });
      load();
    } catch (err) {
      pushToast({ title: 'Failed', message: err instanceof Error ? err.message : undefined, variant: 'error' });
    }
  };

  const toggleCheckin = async (c: Challenge) => {
    triggerHaptic(14);
    try {
      const res = await api<{ challenge: Challenge; completedChallenge: boolean }>(
        `/api/challenges/${c.id}/checkin`,
        { method: 'POST', body: JSON.stringify({ localDate: today, completed: !c.checkedInToday }) }
      );
      setChallenges((prev) => prev.map((x) => (x.id === c.id ? res.challenge : x)));
      if (res.completedChallenge) {
        fireCelebration('big');
        pushToast({ title: `Challenge Completed: ${c.title}!`, variant: 'success' });
      } else if (!c.checkedInToday) {
        fireCelebration('small');
      }
    } catch {
      // ignore
    }
  };

  const remove = async (c: Challenge) => {
    if (!confirm(`Delete challenge "${c.title}"?`)) return;
    await api(`/api/challenges/${c.id}`, { method: 'DELETE' });
    setChallenges((prev) => prev.filter((x) => x.id !== c.id));
  };

  const changeChallengeImage = async (challengeId: string, file: File) => {
    try {
      const compressed = await compressImageToDataUrl(file);
      const res = await api<{ challenge: Challenge }>(`/api/challenges/${challengeId}`, {
        method: 'PATCH',
        body: JSON.stringify({ imageUrl: compressed }),
      });
      setChallenges((prev) => prev.map((c) => (c.id === challengeId ? res.challenge : c)));
      pushToast({ title: 'Sawirka challenge-ka waa la cusboonaysiiyay', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Upload failed', message: err instanceof Error ? err.message : undefined, variant: 'error' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-400">
            Daily Commitments
          </p>
          <h1 className="font-display mt-1 text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
            Challenges
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-4 py-2.5 text-xs font-semibold text-slate-950 shadow-lg transition active:scale-95"
        >
          <Plus className="h-4 w-4" /> Start Challenge
        </button>
      </div>

      {loading ? (
        <div className="h-40 animate-pulse rounded-3xl bg-slate-200/60 dark:bg-slate-800/50" />
      ) : challenges.length === 0 ? (
        <EmptyState
          icon={<Flame className="h-7 w-7" />}
          title="No active challenges"
          description="Launch a 7-day, 21-day, or 30-day sprint with real start/end dates and streak protection alerts."
          action={
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="rounded-2xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-4 py-2.5 text-xs font-semibold text-slate-950"
            >
              Launch First Challenge
            </button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {challenges.map((c) => (
            <Card key={c.id} className="overflow-hidden p-0">
              {c.imageUrl && (
                <div className="relative h-40 w-full overflow-hidden">
                  <img src={c.imageUrl} alt={c.title} className="h-full w-full object-cover" />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-transparent" />
                </div>
              )}
              <div className="space-y-4 p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white">{c.title}</h3>
                    {c.status === 'completed' && (
                      <Trophy className="h-4 w-4 text-amber-400" />
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {c.startDate} → {c.endDate} ({c.durationDays} days)
                  </p>
                  {c.reminderTime && (
                    <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-cyan-500">
                      <Clock className="h-3 w-3" /> Daily reminder {c.reminderTime}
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
                        if (f) changeChallengeImage(c.id, f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => remove(c)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-500"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div>
                <div className="mb-1 flex justify-between text-xs font-semibold">
                  <span className="text-slate-500 dark:text-slate-400">
                    {c.completedDays} / {c.durationDays} days completed
                  </span>
                  <span className="inline-flex items-center gap-1 text-amber-500">
                    <Flame className="h-3.5 w-3.5" /> {c.currentStreak}d streak
                  </span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${c.progress}%` }}
                    transition={{ duration: 0.6 }}
                    className="h-full rounded-full"
                    style={{ backgroundColor: c.color }}
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => toggleCheckin(c)}
                className={cn(
                  'flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-semibold transition active:scale-[0.98]',
                  c.checkedInToday
                    ? 'bg-emerald-500/15 text-emerald-500 ring-1 ring-emerald-500/30'
                    : 'bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 shadow-md'
                )}
              >
                <CheckCircle2 className="h-4 w-4" />
                {c.checkedInToday ? 'Checked In Today' : 'Check In for Today'}
              </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Start New Challenge" subtitle="Starts today in your local timezone">
        <form onSubmit={createChallenge} className="space-y-4">
          <ImagePicker value={imageUrl} onChange={setImageUrl} label="Sawirka Challenge-ka (Cover Image — ikhtiyaari)" />
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. 30-Day Sugar Free, No Missed Fajr, Daily Walk"
            className="w-full rounded-2xl border border-slate-300 bg-transparent px-4 py-2.5 text-sm dark:border-slate-700"
          />
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            placeholder="Challenge rules"
            className="w-full rounded-2xl border border-slate-300 bg-transparent px-4 py-2.5 text-sm dark:border-slate-700"
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-medium text-slate-500">Duration (days)</label>
              <input
                type="number"
                min={3}
                max={365}
                value={durationDays}
                onChange={(e) => setDurationDays(Number(e.target.value))}
                className="min-h-[44px] w-full min-w-0 rounded-2xl border border-slate-300 bg-transparent px-3.5 py-2.5 text-sm dark:border-slate-700"
              />
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-medium text-slate-500">Daily Reminder</label>
              <input
                type="time"
                value={reminderTime}
                onChange={(e) => setReminderTime(e.target.value)}
                className="w-full min-w-0 rounded-2xl border border-slate-300 bg-transparent px-3.5 py-2.5 text-sm dark:border-slate-700"
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {['#34D399', '#22D3EE', '#6366F1', '#F59E0B', '#FB7185'].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                className={cn('h-8 w-8 rounded-full transition active:scale-95', color === c && 'ring-2 ring-white ring-offset-2 ring-offset-slate-900')}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
          <button
            type="submit"
            className="w-full rounded-2xl bg-gradient-to-r from-emerald-500 to-cyan-500 py-3 text-sm font-semibold text-slate-950"
          >
            Launch Challenge
          </button>
        </form>
      </Modal>
    </div>
  );
}
