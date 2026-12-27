import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Home,
  CheckSquare,
  ListTodo,
  Target,
  Flame,
  Bell,
  Clock,
  Trophy,
  User as UserIcon,
  Sun,
  Moon,
  Download,
  Wifi,
  WifiOff,
  RefreshCw,
  LogOut,
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
  Sparkles,
  CheckCheck,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { api } from '../lib/api';
import type { NotificationItem } from '../types';
import { cn, formatRelativeTime } from '../lib/utils';
import { InstallModal } from './InstallModal';

const SIDEBAR_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: Home },
  { to: '/habits', label: 'Habits', icon: CheckSquare },
  { to: '/todos', label: 'To-Do List', icon: ListTodo },
  { to: '/goals', label: 'Goals', icon: Target },
  { to: '/challenges', label: 'Challenges', icon: Flame },
  { to: '/reminders', label: 'Reminders', icon: Clock },
  { to: '/notifications', label: 'Notifications', icon: Bell },
  { to: '/achievements', label: 'Achievements', icon: Trophy },
  { to: '/profile', label: 'Profile', icon: UserIcon },
];

const MOBILE_TABS = [
  { to: '/dashboard', label: 'Home', icon: Home },
  { to: '/habits', label: 'Habits', icon: CheckSquare },
  { to: '/todos', label: 'To-Do List', icon: ListTodo },
  { to: '/goals', label: 'Goals', icon: Target },
  { to: '/challenges', label: 'Challenges', icon: Flame },
  { to: '/profile', label: 'Profile', icon: UserIcon },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    user,
    logout,
    theme,
    toggleTheme,
    isOnline,
    isSyncing,
    pendingCount,
    flushOfflineQueue,
    unreadCount,
    setUnreadCount,
    isInstalled,
    canInstallNative,
    promptInstall,
    swUpdateReady,
    applySwUpdate,
  } = useApp();

  const [collapsed, setCollapsed] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [recentNotifs, setRecentNotifs] = useState<NotificationItem[]>([]);
  const [notifLoading, setNotifLoading] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const navigate = useNavigate();

  // Close dropdown on outside click
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  // Close sheets on route change
  useEffect(() => {
    setMoreOpen(false);
    setNotifOpen(false);
  }, [location.pathname]);

  const openNotifDropdown = async () => {
    const next = !notifOpen;
    setNotifOpen(next);
    if (next && isOnline) {
      setNotifLoading(true);
      try {
        const res = await api<{ unreadCount: number; notifications: NotificationItem[] }>(
          '/api/notifications?limit=6'
        );
        setRecentNotifs(res.notifications);
        setUnreadCount(res.unreadCount);
      } catch {
        // ignore
      } finally {
        setNotifLoading(false);
      }
    }
  };

  const markAllRead = async () => {
    try {
      await api('/api/notifications/read-all', { method: 'POST' });
      setRecentNotifs((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  };

  const initials = (user?.name || 'U')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  return (
    <div className="relative flex min-h-[100dvh] bg-[#F4F7FB] text-slate-900 dark:bg-[#090D16] dark:text-slate-100">
      {/* Ambient Animated Background Orbs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="mesh-orb absolute -left-32 -top-32 h-[420px] w-[420px] rounded-full bg-cyan-500/12 blur-[120px] dark:bg-cyan-500/10" />
        <div className="mesh-orb-delayed absolute -right-24 top-1/3 h-[380px] w-[380px] rounded-full bg-indigo-500/12 blur-[120px] dark:bg-indigo-500/12" />
        <div className="mesh-orb absolute bottom-0 left-1/3 h-[320px] w-[320px] rounded-full bg-emerald-500/10 blur-[120px] dark:bg-emerald-500/8" />
      </div>

      {/* Desktop Collapsible Sidebar */}
      <motion.aside
        animate={{ width: collapsed ? 84 : 256 }}
        transition={{ type: 'spring', stiffness: 320, damping: 32 }}
        className="sticky top-0 z-30 hidden h-[100dvh] shrink-0 flex-col border-r border-slate-200/80 bg-white/80 backdrop-blur-xl dark:border-slate-800/80 dark:bg-[#0B1120]/85 lg:flex"
      >
        <div className="flex h-16 items-center justify-between px-4">
          <div className="flex min-w-0 items-center gap-3">
            <img
              src="/icons/icon-192x192.png"
              alt="Hudi-Habit-Tracker"
              className="h-9 w-9 shrink-0 rounded-xl shadow-md shadow-cyan-500/20"
            />
            {!collapsed && (
              <div className="min-w-0">
                <p className="font-display truncate text-base font-bold tracking-tight text-slate-900 dark:text-white">
                  Hudi-Habit-Tracker
                </p>
                <p className="truncate text-[10px] font-medium uppercase tracking-widest text-emerald-400">
                  Habit Tracker
                </p>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200/60 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={cn(
                  'group relative flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-medium transition',
                  active
                    ? 'text-cyan-600 dark:text-cyan-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100'
                )}
              >
                {active && (
                  <motion.span
                    layoutId="sidebar-active-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-2xl bg-cyan-500/12 ring-1 ring-cyan-500/20 dark:bg-cyan-500/15"
                  />
                )}
                <Icon className="relative z-10 h-5 w-5 shrink-0" />
                {!collapsed && <span className="relative z-10 truncate">{item.label}</span>}
                {item.to === '/notifications' && unreadCount > 0 && (
                  <span
                    className={cn(
                      'relative z-10 ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-[10px] font-bold text-white',
                      collapsed && 'absolute right-1.5 top-1.5 h-4 min-w-4 px-1 text-[9px]'
                    )}
                  >
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-slate-200/80 p-3 dark:border-slate-800/80">
          {!isInstalled && (
            <button
              type="button"
              onClick={promptInstall}
              className={cn(
                'mb-2 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-500 to-indigo-500 px-3 py-2.5 text-xs font-semibold text-white shadow-lg shadow-cyan-500/20 transition hover:opacity-95 active:scale-[0.98]',
                collapsed && 'px-0'
              )}
            >
              <Download className="h-4 w-4 shrink-0" />
              {!collapsed && <span>{canInstallNative ? 'Install App' : 'Install Guide'}</span>}
            </button>
          )}
          <button
            type="button"
            onClick={logout}
            className="flex w-full items-center justify-center gap-2 rounded-2xl px-3 py-2 text-xs font-medium text-slate-500 transition hover:bg-rose-500/10 hover:text-rose-500"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Sign out</span>}
          </button>
        </div>
      </motion.aside>

      {/* Main Content Area */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 border-b border-slate-200/70 bg-white/75 backdrop-blur-xl pt-safe dark:border-slate-800/70 dark:bg-[#090D16]/75">
          <div className="flex h-14 items-center justify-between gap-2 px-4 sm:h-16 sm:px-6">
            {/* Mobile Brand */}
            <div className="flex items-center gap-2.5 lg:hidden">
              <img
                src="/icons/icon-192x192.png"
                alt="Hudi-Habit-Tracker"
                className="h-8 w-8 rounded-xl shadow-md shadow-cyan-500/20"
              />
              <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white">
                Hudi-Habit-Tracker
              </span>
            </div>

            {/* Online / Offline / Pending Sync Pill */}
            <div className="hidden items-center gap-2 sm:flex">
              <button
                type="button"
                onClick={() => isOnline && pendingCount > 0 && flushOfflineQueue()}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition',
                  !isOnline
                    ? 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-300'
                    : pendingCount > 0 || isSyncing
                      ? 'border-cyan-500/30 bg-cyan-500/10 text-cyan-600 dark:text-cyan-300'
                      : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                )}
              >
                {!isOnline ? (
                  <WifiOff className="h-3.5 w-3.5" />
                ) : isSyncing ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Wifi className="h-3.5 w-3.5" />
                )}
                <span>
                  {!isOnline
                    ? `Offline${pendingCount > 0 ? ` • ${pendingCount} pending` : ''}`
                    : isSyncing
                      ? 'Syncing...'
                      : pendingCount > 0
                        ? `${pendingCount} pending • Sync`
                        : 'Synced'}
                </span>
              </button>
            </div>

            {/* Right Controls */}
            <div className="flex items-center gap-1.5 sm:gap-2">
              {!isInstalled && (
                <button
                  type="button"
                  onClick={promptInstall}
                  className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-cyan-500 to-indigo-500 px-3 py-1.5 text-xs font-semibold text-white shadow-md shadow-cyan-500/20 transition active:scale-95 lg:hidden"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Install</span>
                </button>
              )}

              {/* Quick More sheet trigger on mobile */}
              <button
                type="button"
                onClick={() => setMoreOpen(true)}
                aria-label="More modules"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden"
              >
                <MoreHorizontal className="h-5 w-5" />
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Toggle color theme"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {theme === 'dark' ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
              </button>

              {/* Notification Center Dropdown */}
              <div ref={dropdownRef} className="relative">
                <button
                  type="button"
                  onClick={openNotifDropdown}
                  aria-label="Notifications"
                  className="relative flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <Bell className="h-[18px] w-[18px]" />
                  <AnimatePresence>
                    {unreadCount > 0 && (
                      <motion.span
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                        exit={{ scale: 0 }}
                        className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white ring-2 ring-white dark:ring-[#090D16]"
                      >
                        {unreadCount > 9 ? '9+' : unreadCount}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </button>

                <AnimatePresence>
                  {notifOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 10, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 8, scale: 0.96 }}
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute right-0 mt-2 w-[min(90vw,340px)] overflow-hidden rounded-3xl border border-slate-200 bg-white/95 shadow-2xl backdrop-blur-xl dark:border-slate-700/80 dark:bg-slate-900/95"
                    >
                      <div className="flex items-center justify-between border-b border-slate-200/80 px-4 py-3 dark:border-slate-800">
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          Notifications
                        </span>
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={markAllRead}
                            className="inline-flex items-center gap-1 text-xs font-medium text-cyan-500 hover:text-cyan-400"
                          >
                            <CheckCheck className="h-3.5 w-3.5" /> Mark all read
                          </button>
                        )}
                      </div>
                      <div className="max-h-80 overflow-y-auto">
                        {notifLoading ? (
                          <p className="p-6 text-center text-xs text-slate-500">Loading...</p>
                        ) : recentNotifs.length === 0 ? (
                          <p className="p-6 text-center text-xs text-slate-500">
                            No notifications yet. You are all caught up!
                          </p>
                        ) : (
                          recentNotifs.map((n) => (
                            <button
                              key={n.id}
                              type="button"
                              onClick={async () => {
                                if (!n.read) {
                                  api(`/api/notifications/${n.id}/read`, { method: 'POST' }).catch(() => {});
                                  setUnreadCount((c) => Math.max(0, c - 1));
                                }
                                setNotifOpen(false);
                                navigate(n.url || '/notifications');
                              }}
                              className={cn(
                                'flex w-full items-start gap-3 border-b border-slate-100 px-4 py-3 text-left transition hover:bg-slate-50 dark:border-slate-800/70 dark:hover:bg-slate-800/60',
                                !n.read && 'bg-cyan-500/5'
                              )}
                            >
                              <span
                                className={cn(
                                  'mt-1.5 h-2 w-2 shrink-0 rounded-full',
                                  n.read ? 'bg-slate-300 dark:bg-slate-700' : 'bg-cyan-400'
                                )}
                              />
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                                  {n.title}
                                </p>
                                <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500 dark:text-slate-400">
                                  {n.body}
                                </p>
                                <p className="mt-1 text-[10px] text-slate-400">
                                  {formatRelativeTime(n.createdAt)}
                                </p>
                              </div>
                            </button>
                          ))
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          navigate('/notifications');
                        }}
                        className="block w-full py-2.5 text-center text-xs font-semibold text-cyan-500 transition hover:bg-slate-50 dark:hover:bg-slate-800/60"
                      >
                        View Notification Center
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Avatar */}
              <button
                type="button"
                onClick={() => navigate('/profile')}
                style={{ backgroundColor: user?.avatarColor || '#22D3EE' }}
                className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-slate-950 shadow-sm transition active:scale-95"
                title={user?.name}
              >
                {initials}
              </button>
            </div>
          </div>

          {/* Mobile Offline Strip */}
          {(!isOnline || pendingCount > 0) && (
            <div className="flex items-center justify-between bg-amber-500/15 px-4 py-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-200 sm:hidden">
              <span className="inline-flex items-center gap-1.5">
                {!isOnline ? <WifiOff className="h-3 w-3" /> : <RefreshCw className="h-3 w-3" />}
                {!isOnline
                  ? `Offline mode • ${pendingCount} change${pendingCount === 1 ? '' : 's'} queued`
                  : `${pendingCount} offline change${pendingCount === 1 ? '' : 's'} waiting to sync`}
              </span>
              {isOnline && pendingCount > 0 && (
                <button type="button" onClick={flushOfflineQueue} className="font-bold underline">
                  Sync now
                </button>
              )}
            </div>
          )}

          {/* Service Worker Update Banner */}
          {swUpdateReady && (
            <div className="flex items-center justify-between bg-indigo-500/15 px-4 py-2 text-xs font-medium text-indigo-700 dark:text-indigo-200">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5" /> A new version of Hudi-Habit-Tracker is ready.
              </span>
              <button
                type="button"
                onClick={applySwUpdate}
                className="rounded-lg bg-indigo-500 px-2.5 py-1 text-[11px] font-semibold text-white"
              >
                Update
              </button>
            </div>
          )}
        </header>

        {/* Page Content with smooth animated transitions */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-5 sm:px-6 lg:pb-10">
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200/80 bg-white/88 backdrop-blur-xl pb-safe dark:border-slate-800/80 dark:bg-[#0B1120]/90 lg:hidden">
        <div className="grid grid-cols-5 px-2 pt-1.5 pb-1">
          {MOBILE_TABS.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className="relative flex flex-col items-center justify-center gap-1 py-1"
              >
                {active && (
                  <motion.span
                    layoutId="mobile-tab-pill"
                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                    className="absolute inset-x-2 top-0.5 bottom-0.5 rounded-2xl bg-cyan-500/12 dark:bg-cyan-500/18"
                  />
                )}
                <Icon
                  className={cn(
                    'relative z-10 h-5 w-5 transition',
                    active ? 'text-cyan-500 dark:text-cyan-400' : 'text-slate-500 dark:text-slate-400'
                  )}
                />
                <span
                  className={cn(
                    'relative z-10 text-[10px] font-semibold',
                    active ? 'text-cyan-600 dark:text-cyan-300' : 'text-slate-500 dark:text-slate-400'
                  )}
                >
                  {item.label}
                </span>
              </NavLink>
            );
          })}
        </div>
      </nav>

      {/* Mobile "More" Bottom Sheet */}
      <AnimatePresence>
        {moreOpen && (
          <div className="fixed inset-0 z-50 flex items-end lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMoreOpen(false)}
              className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm"
            />
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              className="relative z-10 w-full rounded-t-[28px] border-t border-slate-200 bg-white p-5 pb-safe dark:border-slate-800 dark:bg-[#0F172A]"
            >
              <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
              <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">More Modules</h3>
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { to: '/todos', label: 'To-Do List', icon: ListTodo, color: 'text-emerald-400' },
                  { to: '/reminders', label: 'Reminders', icon: Clock, color: 'text-cyan-400' },
                  { to: '/notifications', label: `Alerts${unreadCount > 0 ? ` (${unreadCount})` : ''}`, icon: Bell, color: 'text-rose-400' },
                  { to: '/achievements', label: 'Achievements', icon: Trophy, color: 'text-amber-400' },
                ].map((m) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.to}
                      type="button"
                      onClick={() => navigate(m.to)}
                      className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-left text-sm font-semibold text-slate-900 transition active:scale-95 dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                    >
                      <Icon className={cn('h-5 w-5', m.color)} />
                      <span>{m.label}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    promptInstall();
                  }}
                  className="flex items-center gap-3 rounded-2xl border border-cyan-500/30 bg-cyan-500/10 p-3.5 text-left text-sm font-semibold text-cyan-600 transition active:scale-95 dark:text-cyan-300"
                >
                  <Download className="h-5 w-5" />
                  <span>Install App</span>
                </button>
              </div>
              <button
                type="button"
                onClick={logout}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-rose-500/10 py-3 text-sm font-semibold text-rose-500"
              >
                <LogOut className="h-4 w-4" /> Sign out
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Install Guide Modal */}
      <InstallModal />
    </div>
  );
}
