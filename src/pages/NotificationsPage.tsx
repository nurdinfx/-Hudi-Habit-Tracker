import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  BellOff,
  CheckCheck,
  Trash2,
  Send,
  ShieldAlert,
  Settings,
  Moon,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  getCurrentPushSubscription,
  subscribeToPushNotifications,
  unsubscribeFromPushNotifications,
} from '../lib/pwa';
import { useApp } from '../contexts/AppContext';
import { useToast } from '../contexts/ToastContext';
import type { NotificationItem, NotificationPreferences } from '../types';
import { Card, EmptyState } from '../components/ui';
import { cn, formatRelativeTime } from '../lib/utils';

const CATEGORIES = ['all', 'habits', 'goals', 'challenges', 'discipline', 'achievements'] as const;

export function NotificationsPage() {
  const { user, platform, setUnreadCount, unreadCount, setInstallGuideOpen } = useApp();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [tab, setTab] = useState<'inbox' | 'preferences'>('inbox');
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('all');
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [busyPush, setBusyPush] = useState(false);

  const load = useCallback(async () => {
    try {
      const [nRes, pRes] = await Promise.all([
        api<{ unreadCount: number; notifications: NotificationItem[] }>(
          `/api/notifications?category=${category}`
        ),
        api<{ preferences: NotificationPreferences }>('/api/notifications/preferences'),
      ]);
      setItems(nRes.notifications);
      setUnreadCount(nRes.unreadCount);
      setPrefs(pRes.preferences);
      const sub = await getCurrentPushSubscription();
      setPushSubscribed(Boolean(sub));
    } catch {
      // ignore
    }
  }, [category, setUnreadCount]);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  const handleEnablePush = async () => {
    setBusyPush(true);
    try {
      const res = await subscribeToPushNotifications();
      if (res.ok) {
        setPushSubscribed(true);
        pushToast({
          title: 'Web Push enabled!',
          message: 'This device will receive real notifications even when Hudi-Habit-Tracker is closed.',
          variant: 'success',
        });
      } else {
        pushToast({ title: 'Push not enabled', message: res.reason, variant: 'info' });
        if (platform.iosRequiresInstallForPush) setInstallGuideOpen(true);
      }
    } catch (err) {
      pushToast({
        title: 'Push error',
        message: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    } finally {
      setBusyPush(false);
    }
  };

  const handleDisablePush = async () => {
    setBusyPush(true);
    await unsubscribeFromPushNotifications();
    setPushSubscribed(false);
    pushToast({ title: 'Push notifications unsubscribed for this device', variant: 'info' });
    setBusyPush(false);
  };

  const sendTestPush = async () => {
    try {
      const res = await api<{ pushSent: number; pushSkippedReason: string | null }>(
        '/api/push/test',
        { method: 'POST' }
      );
      pushToast({
        title: 'Test notification sent',
        message:
          res.pushSent > 0
            ? `Delivered to ${res.pushSent} subscribed device(s) + inbox.`
            : `Saved to inbox (Push skipped: ${res.pushSkippedReason || 'no active device'}).`,
        variant: res.pushSent > 0 ? 'success' : 'info',
      });
      load();
    } catch (err) {
      pushToast({ title: 'Test failed', message: err instanceof Error ? err.message : undefined, variant: 'error' });
    }
  };

  const markRead = async (n: NotificationItem) => {
    if (!n.read) {
      const res = await api<{ unreadCount: number }>(`/api/notifications/${n.id}/read`, {
        method: 'POST',
      });
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
      setUnreadCount(res.unreadCount);
    }
    navigate(n.url || '/dashboard');
  };

  const markAllRead = async () => {
    await api('/api/notifications/read-all', { method: 'POST' });
    setItems((prev) => prev.map((x) => ({ ...x, read: true })));
    setUnreadCount(0);
  };

  const deleteOne = async (id: string) => {
    const res = await api<{ unreadCount: number }>(`/api/notifications/${id}`, {
      method: 'DELETE',
    });
    setItems((prev) => prev.filter((x) => x.id !== id));
    setUnreadCount(res.unreadCount);
  };

  const updatePref = async (patch: Partial<NotificationPreferences>) => {
    if (!prefs) return;
    setPrefs({ ...prefs, ...patch });
    const res = await api<{ preferences: NotificationPreferences }>(
      '/api/notifications/preferences',
      { method: 'PATCH', body: JSON.stringify(patch) }
    );
    setPrefs(res.preferences);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-500">
            Smart Notification Center
          </p>
          <h1 className="font-display mt-1 text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
            Notifications {unreadCount > 0 && <span className="text-rose-500">({unreadCount})</span>}
          </h1>
        </div>

        <div className="flex rounded-2xl bg-slate-200/70 p-1 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setTab('inbox')}
            className={cn(
              'rounded-xl px-4 py-1.5 text-xs font-semibold transition',
              tab === 'inbox' ? 'bg-white text-slate-900 shadow dark:bg-slate-900 dark:text-white' : 'text-slate-500'
            )}
          >
            Inbox
          </button>
          <button
            type="button"
            onClick={() => setTab('preferences')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-semibold transition',
              tab === 'preferences' ? 'bg-white text-slate-900 shadow dark:bg-slate-900 dark:text-white' : 'text-slate-500'
            )}
          >
            <Settings className="h-3.5 w-3.5" /> Preferences
          </button>
        </div>
      </div>

      {/* Real Web Push Activation Banner */}
      <Card className="flex flex-wrap items-center justify-between gap-4 border-cyan-500/25 bg-gradient-to-r from-cyan-500/10 to-indigo-500/10">
        <div className="flex items-start gap-3">
          {pushSubscribed ? (
            <Bell className="mt-0.5 h-6 w-6 shrink-0 text-emerald-400" />
          ) : (
            <BellOff className="mt-0.5 h-6 w-6 shrink-0 text-cyan-400" />
          )}
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              {pushSubscribed
                ? 'Push Notifications Active on This Device'
                : 'Enable Real Push Notifications'}
            </p>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              {platform.iosRequiresInstallForPush
                ? 'On iPhone/iPad, install Hudi-Habit-Tracker to your Home Screen first (iOS 16.4+) to unlock Web Push.'
                : `Browser detected: ${platform.deviceLabel}. Uses standard Web Push + server VAPID keys.`}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {pushSubscribed ? (
            <>
              <button
                type="button"
                onClick={sendTestPush}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950"
              >
                <Send className="h-3.5 w-3.5" /> Send Test
              </button>
              <button
                type="button"
                disabled={busyPush}
                onClick={handleDisablePush}
                className="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
              >
                Disable
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={busyPush}
              onClick={handleEnablePush}
              className="rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-500 px-4 py-2 text-xs font-semibold text-white shadow-md"
            >
              {busyPush ? 'Enabling...' : 'Enable Push Notifications'}
            </button>
          )}
        </div>
      </Card>

      {platform.iosRequiresInstallForPush && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          <p>
            Apple Safari only allows Web Push inside apps added to the Home Screen on iOS 16.4+.{' '}
            <button
              type="button"
              onClick={() => setInstallGuideOpen(true)}
              className="font-bold underline"
            >
              Open iPhone Install Guide
            </button>
          </p>
        </div>
      )}

      {tab === 'inbox' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCategory(c)}
                  className={cn(
                    'rounded-full px-3 py-1 text-xs font-semibold capitalize transition',
                    category === c
                      ? 'bg-cyan-500 text-slate-950'
                      : 'bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  )}
                >
                  {c}
                </button>
              ))}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-500"
              >
                <CheckCheck className="h-4 w-4" /> Mark all read
              </button>
            )}
          </div>

          {items.length === 0 ? (
            <EmptyState
              icon={<Bell className="h-7 w-7" />}
              title="No notifications in this category"
              description="Reminders, streak alerts, goal deadlines, and unlocked badges will appear here."
            />
          ) : (
            <div className="space-y-2.5">
              {items.map((n) => (
                <Card
                  key={n.id}
                  className={cn(
                    'flex items-start justify-between gap-3 p-4',
                    !n.read && 'ring-1 ring-cyan-500/35 bg-cyan-500/5'
                  )}
                >
                  <button
                    type="button"
                    onClick={() => markRead(n)}
                    className="flex min-w-0 flex-1 items-start gap-3 text-left"
                  >
                    <span
                      className={cn(
                        'mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full',
                        n.read ? 'bg-slate-300 dark:bg-slate-700' : 'bg-cyan-400'
                      )}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">{n.title}</p>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{n.body}</p>
                      <p className="mt-1.5 text-[10px] font-medium text-slate-400">
                        <span className="capitalize text-cyan-500">{n.category}</span> •{' '}
                        {formatRelativeTime(n.createdAt)} •{' '}
                        {new Date(n.createdAt).toLocaleString()}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteOne(n.id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-500"
                    aria-label="Delete notification"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </Card>
              ))}
            </div>
          )}
        </div>
      ) : (
        prefs && (
          <div className="grid gap-4 md:grid-cols-2">
            <Card className="space-y-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Notification Categories
              </h3>
              {(
                [
                  ['habitsEnabled', 'Habit Reminders', 'Morning, workout, reading, worship, saving & custom habits'],
                  ['goalsEnabled', 'Goal Alerts', 'Upcoming deadlines, milestones & overdue alerts'],
                  ['challengesEnabled', 'Challenge Alerts', 'Daily check-ins, streak warnings & celebrations'],
                  ['disciplineEnabled', 'Daily Discipline', 'Morning plan, evening review & weekly review'],
                  ['achievementsEnabled', 'Achievements', 'Unlocked badges & level-up alerts'],
                ] as const
              ).map(([key, label, desc]) => (
                <div key={key} className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">{label}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">{desc}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => updatePref({ [key]: !prefs[key] })}
                    className={cn(
                      'relative h-6 w-11 shrink-0 rounded-full transition',
                      prefs[key] ? 'bg-cyan-500' : 'bg-slate-300 dark:bg-slate-700'
                    )}
                  >
                    <span
                      className={cn(
                        'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all',
                        prefs[key] ? 'left-5.5' : 'left-0.5'
                      )}
                    />
                  </button>
                </div>
              ))}
            </Card>

            <Card className="space-y-4">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Moon className="h-4 w-4 text-indigo-400" /> Quiet Hours & Daily Routine
              </h3>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Enable Quiet Hours
                </span>
                <button
                  type="button"
                  onClick={() => updatePref({ quietHoursEnabled: !prefs.quietHoursEnabled })}
                  className={cn(
                    'relative h-6 w-11 rounded-full transition',
                    prefs.quietHoursEnabled ? 'bg-indigo-500' : 'bg-slate-300 dark:bg-slate-700'
                  )}
                >
                  <span
                    className={cn(
                      'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all',
                      prefs.quietHoursEnabled ? 'left-5.5' : 'left-0.5'
                    )}
                  />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">Quiet Start</label>
                  <input
                    type="time"
                    value={prefs.quietStart}
                    onChange={(e) => updatePref({ quietStart: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-xs dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">Quiet End</label>
                  <input
                    type="time"
                    value={prefs.quietEnd}
                    onChange={(e) => updatePref({ quietEnd: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-xs dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">Morning Routine</label>
                  <input
                    type="time"
                    value={prefs.morningTime}
                    onChange={(e) => updatePref({ morningTime: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-xs dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">Evening Review</label>
                  <input
                    type="time"
                    value={prefs.eveningTime}
                    onChange={(e) => updatePref({ eveningTime: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-xs dark:border-slate-700"
                  />
                </div>
              </div>
            </Card>
          </div>
        )
      )}
    </div>
  );
}
