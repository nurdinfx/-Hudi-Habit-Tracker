import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Check, CalendarDays } from 'lucide-react';
import { api } from '../lib/api';
import { useApp } from '../contexts/AppContext';
import { useToast } from '../contexts/ToastContext';
import type { HabitHistoryResponse } from '../types';
import { Card } from './ui';
import { cn, DAY_SHORT, fireCelebration, triggerHaptic } from '../lib/utils';

function shiftMonth(monthStr: string, delta: number): string {
  const [y, m] = monthStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatMonthTitle(monthStr: string): string {
  const [y, m] = monthStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function HabitMonthGrid({
  onChanged,
  refreshToken = 0,
}: {
  onChanged?: () => void;
  refreshToken?: number;
}) {
  const { user, setUser } = useApp();
  const { pushToast } = useToast();
  const [month, setMonth] = useState<string>(() => new Date().toISOString().slice(0, 7));
  const [data, setData] = useState<HabitHistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyCell, setBusyCell] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    if (!user || !navigator.onLine) return;
    setLoading(true);
    try {
      const res = await api<HabitHistoryResponse>(`/api/habits/history?month=${month}`);
      setData(res);
    } catch {
      // ignore offline
    } finally {
      setLoading(false);
    }
  }, [user, month]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory, refreshToken]);

  const toggleCell = async (habitId: string, date: string, currentlyCompleted: boolean, targetCount: number) => {
    const key = `${habitId}:${date}`;
    setBusyCell(key);
    triggerHaptic(12);
    const nextCompleted = !currentlyCompleted;

    // Optimistic update
    setData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        habits: prev.habits.map((h) => {
          if (h.id !== habitId) return h;
          const prevCell = h.cells[date] || { completed: false, count: 0, scheduled: true };
          const nextCells = {
            ...h.cells,
            [date]: {
              ...prevCell,
              completed: nextCompleted,
              count: nextCompleted ? targetCount : 0,
            },
          };
          const completedInMonth = Object.values(nextCells).filter((c) => c.completed).length;
          return { ...h, cells: nextCells, completedInMonth };
        }),
      };
    });

    if (nextCompleted) fireCelebration('small');

    try {
      const res = await api<{ xp: { xp: number; level: number } | null }>(
        `/api/habits/${habitId}/checkin`,
        {
          method: 'POST',
          body: JSON.stringify({ localDate: date, completed: nextCompleted }),
        }
      );
      if (res.xp && user) {
        setUser({ ...user, xp: res.xp.xp, level: res.xp.level });
      }
      await loadHistory();
      onChanged?.();
    } catch (err) {
      pushToast({
        title: 'Ma suuragelin in la beddelo',
        message: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
      loadHistory();
    } finally {
      setBusyCell(null);
    }
  };

  if (loading && !data) {
    return <div className="h-56 animate-pulse rounded-3xl bg-slate-200/60 dark:bg-slate-800/50" />;
  }

  if (!data || data.habits.length === 0) {
    return null;
  }

  return (
    <Card className="overflow-hidden p-0">
      {/* Header + Month Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 px-4 py-3.5 dark:border-slate-800/80 sm:px-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/12 text-cyan-400">
            <CalendarDays className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Maalmahaaga oo Dhan (Monthly Tracker)
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Taabo <span className="font-bold text-cyan-500">+</span> si aad u saxdo maalin •{' '}
              <span className="font-bold text-emerald-500">✓</span> waa maalin la sameeyay
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 rounded-2xl bg-slate-100 p-1 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setMonth((m) => shiftMonth(m, -1))}
            className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 transition hover:bg-white dark:text-slate-300 dark:hover:bg-slate-900"
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[126px] text-center text-xs font-bold text-slate-900 dark:text-white">
            {formatMonthTitle(month)}
          </span>
          <button
            type="button"
            onClick={() => setMonth((m) => shiftMonth(m, 1))}
            className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 transition hover:bg-white dark:text-slate-300 dark:hover:bg-slate-900"
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Matrix */}
      <div className="overflow-x-auto pb-2">
        <table className="w-full min-w-[780px] border-collapse">
          <thead>
            <tr className="border-b border-slate-200/70 bg-slate-50/70 dark:border-slate-800/70 dark:bg-slate-900/50">
              <th className="sticky left-0 z-10 w-44 bg-slate-50 px-4 py-2.5 text-left text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:bg-[#0D1424] dark:text-slate-400">
                Habit
              </th>
              {data.days.map((d) => (
                <th
                  key={d.date}
                  className={cn(
                    'px-1 py-2 text-center text-[10px] font-semibold',
                    d.isToday
                      ? 'bg-cyan-500/15 text-cyan-500'
                      : 'text-slate-500 dark:text-slate-400'
                  )}
                >
                  <div className="leading-none opacity-70">{DAY_SHORT[d.dow]}</div>
                  <div className="mt-1 font-bold">{d.day}</div>
                </th>
              ))}
              <th className="px-3 py-2.5 text-right text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Score
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/60">
            {data.habits.map((h) => (
              <tr key={h.id} className="group hover:bg-slate-50/60 dark:hover:bg-slate-800/25">
                <td className="sticky left-0 z-10 bg-white px-4 py-2.5 dark:bg-[#0F172A]">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: h.color }}
                    />
                    <span className="max-w-[135px] truncate text-xs font-bold text-slate-900 dark:text-white">
                      {h.title}
                    </span>
                  </div>
                </td>
                {data.days.map((d) => {
                  const cell = h.cells[d.date];
                  const completed = Boolean(cell?.completed);
                  const isBusy = busyCell === `${h.id}:${d.date}`;
                  return (
                    <td
                      key={d.date}
                      className={cn(
                        'px-0.5 py-2 text-center',
                        d.isToday && 'bg-cyan-500/10'
                      )}
                    >
                      <button
                        type="button"
                        disabled={isBusy || d.isFuture}
                        onClick={() => toggleCell(h.id, d.date, completed, h.targetCount)}
                        title={`${h.title} • ${d.date} • ${completed ? 'Done (click to undo)' : 'Click + to mark done'}`}
                        className={cn(
                          'mx-auto flex h-7 w-7 items-center justify-center rounded-lg border text-xs font-bold transition active:scale-90',
                          completed
                            ? 'border-transparent text-slate-950 shadow-sm'
                            : d.isFuture
                              ? 'cursor-not-allowed border-transparent bg-slate-100/50 text-slate-300 dark:bg-slate-800/30 dark:text-slate-700'
                              : 'border-dashed border-slate-300 bg-slate-50 text-slate-400 hover:border-cyan-400 hover:bg-cyan-500/10 hover:text-cyan-400 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-500'
                        )}
                        style={completed ? { backgroundColor: h.color } : undefined}
                      >
                        {completed ? (
                          <Check className="h-3.5 w-3.5 stroke-[3]" />
                        ) : d.isFuture ? (
                          <span className="h-1 w-1 rounded-full bg-current" />
                        ) : (
                          <Plus className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </td>
                  );
                })}
                <td className="px-3 py-2.5 text-right">
                  <span
                    className="inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold"
                    style={{
                      backgroundColor: `${h.color}22`,
                      color: h.color,
                    }}
                  >
                    {h.monthRate}%
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
