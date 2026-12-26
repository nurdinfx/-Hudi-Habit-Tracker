import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { clearUserOfflineData, getPendingMutations, removeMutations } from '../lib/offlineDb';
import { applyServiceWorkerUpdate, registerServiceWorker } from '../lib/pwa';
import { detectPlatform } from '../lib/utils';
import type { User } from '../types';
import { useToast } from './ToastContext';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface AppContextValue {
  user: User | null;
  authLoading: boolean;
  refreshUser: () => Promise<void>;
  setUser: React.Dispatch<React.SetStateAction<User | null>>;
  logout: () => Promise<void>;
  theme: 'dark' | 'light';
  toggleTheme: () => Promise<void>;

  // Online & Sync state
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  lastSyncedAt: string | null;
  refreshPendingCount: () => Promise<void>;
  flushOfflineQueue: () => Promise<number>;

  // Unread notifications
  unreadCount: number;
  setUnreadCount: React.Dispatch<React.SetStateAction<number>>;
  refreshUnreadCount: () => Promise<void>;

  // PWA Installation & Updates
  platform: ReturnType<typeof detectPlatform>;
  canInstallNative: boolean;
  isInstalled: boolean;
  promptInstall: () => Promise<void>;
  installGuideOpen: boolean;
  setInstallGuideOpen: React.Dispatch<React.SetStateAction<boolean>>;
  swUpdateReady: boolean;
  applySwUpdate: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const { pushToast } = useToast();
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('lifeos-theme');
    return saved === 'light' ? 'light' : 'dark';
  });

  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [isSyncing, setIsSyncing] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);

  const [platform, setPlatform] = useState(() => detectPlatform());
  const deferredPromptRef = useRef<BeforeInstallPromptEvent | null>(null);
  const [canInstallNative, setCanInstallNative] = useState(false);
  const [isInstalled, setIsInstalled] = useState(() => detectPlatform().isStandalone);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);
  const swRegRef = useRef<ServiceWorkerRegistration | null>(null);
  const [swUpdateReady, setSwUpdateReady] = useState(false);

  // Sync HTML class & meta theme-color with theme
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('lifeos-theme', theme);
  }, [theme]);

  // Register real Service Worker & update notifications
  useEffect(() => {
    registerServiceWorker((reg) => {
      swRegRef.current = reg;
      setSwUpdateReady(true);
    }).then((reg) => {
      if (reg) swRegRef.current = reg;
    });
  }, []);

  const applySwUpdate = useCallback(() => {
    if (swRegRef.current) {
      applyServiceWorkerUpdate(swRegRef.current);
    }
  }, []);

  // Capture real beforeinstallprompt (Chrome / Samsung Internet / Edge / Android)
  useEffect(() => {
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      deferredPromptRef.current = e as BeforeInstallPromptEvent;
      setCanInstallNative(true);
    };
    const handleInstalled = () => {
      deferredPromptRef.current = null;
      setCanInstallNative(false);
      setIsInstalled(true);
      setPlatform(detectPlatform());
      pushToast({
        title: 'Hudi-Habit-Tracker Installed!',
        message: 'Launch Hudi-Habit-Tracker directly from your home screen anytime.',
        variant: 'success',
      });
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, [pushToast]);

  const promptInstall = useCallback(async () => {
    if (deferredPromptRef.current) {
      await deferredPromptRef.current.prompt();
      const choice = await deferredPromptRef.current.userChoice;
      if (choice.outcome === 'accepted') {
        setCanInstallNative(false);
        deferredPromptRef.current = null;
      }
      return;
    }
    // Fall back to visual platform install guide modal (especially iPhone Safari / Samsung Internet)
    setInstallGuideOpen(true);
  }, []);

  // Fetch authenticated user
  const refreshUser = useCallback(async () => {
    try {
      const data = await api<{ user: User }>('/api/auth/me');
      setUser(data.user);
      setTheme(data.user.theme === 'light' ? 'light' : 'dark');
    } catch {
      setUser(null);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const refreshUnreadCount = useCallback(async () => {
    if (!user || !navigator.onLine) return;
    try {
      const data = await api<{ unreadCount: number }>('/api/notifications?limit=10');
      setUnreadCount(data.unreadCount);
    } catch {
      // ignore offline
    }
  }, [user]);

  useEffect(() => {
    if (user) refreshUnreadCount();
  }, [user, refreshUnreadCount]);

  const refreshPendingCount = useCallback(async () => {
    if (!user) {
      setPendingCount(0);
      return;
    }
    const items = await getPendingMutations(user.id);
    setPendingCount(items.length);
  }, [user]);

  useEffect(() => {
    refreshPendingCount();
  }, [refreshPendingCount]);

  const flushOfflineQueue = useCallback(async () => {
    if (!user || !navigator.onLine) return 0;
    const items = await getPendingMutations(user.id);
    if (items.length === 0) {
      setPendingCount(0);
      return 0;
    }
    setIsSyncing(true);
    try {
      const res = await api<{
        syncedAt: string;
        results: Array<{ clientMutationId: string; status: string }>;
      }>('/api/sync/batch', {
        method: 'POST',
        body: JSON.stringify({
          mutations: items.map((i) => ({
            clientMutationId: i.clientMutationId,
            type: i.type,
            payload: i.payload,
          })),
        }),
      });
      const processedIds = res.results
        .filter((r) => r.status !== 'error')
        .map((r) => r.clientMutationId);
      await removeMutations(processedIds);
      setLastSyncedAt(res.syncedAt);
      const remaining = await getPendingMutations(user.id);
      setPendingCount(remaining.length);
      if (processedIds.length > 0) {
        pushToast({
          title: 'Offline changes synced',
          message: `${processedIds.length} pending action${processedIds.length === 1 ? '' : 's'} synchronized safely.`,
          variant: 'success',
        });
      }
      return processedIds.length;
    } catch {
      return 0;
    } finally {
      setIsSyncing(false);
    }
  }, [user, pushToast]);

  // Listen to online/offline & Service Worker messages
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      flushOfflineQueue();
    };
    const handleOffline = () => {
      setIsOnline(false);
      pushToast({
        title: 'You are offline',
        message: 'Check-ins will be queued safely and synced when you reconnect.',
        variant: 'info',
      });
    };

    const handleSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'PUSH_RECEIVED') {
        refreshUnreadCount();
        const p = event.data.payload;
        if (p?.title) {
          pushToast({
            title: p.title,
            message: p.body,
            variant: 'notification',
          });
        }
      } else if (event.data?.type === 'TRIGGER_SYNC') {
        flushOfflineQueue();
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    navigator.serviceWorker?.addEventListener('message', handleSwMessage);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      navigator.serviceWorker?.removeEventListener('message', handleSwMessage);
    };
  }, [flushOfflineQueue, pushToast, refreshUnreadCount]);

  // Periodically check unread count when online
  useEffect(() => {
    if (!user) return;
    const t = setInterval(() => {
      if (navigator.onLine) refreshUnreadCount();
    }, 45000);
    return () => clearInterval(t);
  }, [user, refreshUnreadCount]);

  const toggleTheme = useCallback(async () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    if (user && navigator.onLine) {
      try {
        const res = await api<{ user: User }>('/api/auth/profile', {
          method: 'PATCH',
          body: JSON.stringify({ theme: next }),
        });
        setUser(res.user);
      } catch {
        // keep local theme
      }
    }
  }, [theme, user]);

  const logout = useCallback(async () => {
    const uid = user?.id;
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    if (uid) await clearUserOfflineData(uid);
    setUser(null);
    setUnreadCount(0);
    setPendingCount(0);
  }, [user]);

  return (
    <AppContext.Provider
      value={{
        user,
        authLoading,
        refreshUser,
        setUser,
        logout,
        theme,
        toggleTheme,
        isOnline,
        isSyncing,
        pendingCount,
        lastSyncedAt,
        refreshPendingCount,
        flushOfflineQueue,
        unreadCount,
        setUnreadCount,
        refreshUnreadCount,
        platform,
        canInstallNative,
        isInstalled,
        promptInstall,
        installGuideOpen,
        setInstallGuideOpen,
        swUpdateReady,
        applySwUpdate,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
