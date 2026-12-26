import React, { useEffect, useState } from 'react';
import {
  Smartphone,
  Globe,
  LogOut,
  Download,
  Bell,
  CheckCircle2,
  Trash2,
  RefreshCw,
} from 'lucide-react';
import { api } from '../lib/api';
import { useApp } from '../contexts/AppContext';
import { useToast } from '../contexts/ToastContext';
import type { User } from '../types';
import { Card } from '../components/ui';
import { getTimezonesList } from '../lib/utils';

interface PushSubRow {
  id: string;
  deviceLabel: string;
  createdAt: string;
}

export function ProfilePage() {
  const {
    user,
    setUser,
    logout,
    platform,
    isInstalled,
    canInstallNative,
    promptInstall,
    isOnline,
    pendingCount,
    flushOfflineQueue,
  } = useApp();
  const { pushToast } = useToast();

  const [name, setName] = useState(user?.name || '');
  const [timezone, setTimezone] = useState(user?.timezone || 'UTC');
  const [saving, setSaving] = useState(false);
  const [devices, setDevices] = useState<PushSubRow[]>([]);

  const loadDevices = async () => {
    try {
      const res = await api<{ subscriptions: PushSubRow[] }>('/api/push/status');
      setDevices(res.subscriptions);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (user) {
      setName(user.name);
      setTimezone(user.timezone);
      loadDevices();
    }
  }, [user]);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api<{ user: User }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name: name.trim(), timezone }),
      });
      setUser(res.user);
      pushToast({ title: 'Profile saved', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Save failed', message: err instanceof Error ? err.message : undefined, variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const removeDevice = async (id: string) => {
    await api('/api/push/unsubscribe', {
      method: 'DELETE',
      body: JSON.stringify({ subscriptionId: id }),
    });
    setDevices((prev) => prev.filter((d) => d.id !== id));
    pushToast({ title: 'Device removed from push alerts', variant: 'info' });
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-500">
          Account & Device
        </p>
        <h1 className="font-display mt-1 text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
          Profile & PWA Settings
        </h1>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-4 text-sm font-bold text-slate-900 dark:text-white">
            Account Details
          </h2>
          <form onSubmit={saveProfile} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-500">Display Name</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full rounded-2xl border border-slate-300 bg-transparent px-4 py-2.5 text-sm dark:border-slate-700"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-500">Email</label>
              <input
                value={user?.email || ''}
                disabled
                className="w-full rounded-2xl border border-slate-200 bg-slate-100/80 px-4 py-2.5 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <Globe className="h-3.5 w-3.5" /> Timezone
              </label>
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full rounded-2xl border border-slate-300 bg-white px-4 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900"
              >
                {getTimezonesList().map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-2xl bg-gradient-to-r from-cyan-500 to-indigo-500 py-2.5 text-sm font-semibold text-white"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </form>
        </Card>

        <div className="space-y-4">
          <Card className="space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Smartphone className="h-4 w-4 text-cyan-400" /> PWA Installation Status
            </h2>
            <div className="flex items-center gap-3 rounded-2xl bg-slate-100/80 p-3 dark:bg-slate-800/60">
              <img src="/icons/icon-192x192.png" alt="Hudi-Habit-Tracker" className="h-12 w-12 rounded-xl" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {platform.deviceLabel}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isInstalled ? 'Running in standalone app mode' : 'Running in web browser'}
                </p>
              </div>
              {isInstalled ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-500" />
              ) : (
                <button
                  type="button"
                  onClick={promptInstall}
                  className="inline-flex items-center gap-1 rounded-xl bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950"
                >
                  <Download className="h-3.5 w-3.5" /> {canInstallNative ? 'Install' : 'Guide'}
                </button>
              )}
            </div>
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Network: {isOnline ? 'Online' : 'Offline'} • Pending: {pendingCount}</span>
              {isOnline && pendingCount > 0 && (
                <button
                  type="button"
                  onClick={flushOfflineQueue}
                  className="inline-flex items-center gap-1 font-semibold text-cyan-500"
                >
                  <RefreshCw className="h-3 w-3" /> Sync now
                </button>
              )}
            </div>
          </Card>

          <Card className="space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Bell className="h-4 w-4 text-indigo-400" /> Subscribed Push Devices ({devices.length})
            </h2>
            {devices.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No push devices registered yet. Enable push notifications in the Notifications tab.
              </p>
            ) : (
              devices.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between rounded-xl bg-slate-100/80 px-3 py-2 text-xs dark:bg-slate-800/60"
                >
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">{d.deviceLabel}</p>
                    <p className="text-[10px] text-slate-400">
                      Registered {new Date(d.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeDevice(d.id)}
                    className="text-rose-500"
                    aria-label="Remove device"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </Card>

          <button
            type="button"
            onClick={logout}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 py-3 text-sm font-semibold text-rose-500 transition hover:bg-rose-500/20"
          >
            <LogOut className="h-4 w-4" /> Sign out of Hudi-Habit-Tracker
          </button>
        </div>
      </div>
    </div>
  );
}
