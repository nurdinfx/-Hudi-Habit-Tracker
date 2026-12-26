import { api } from './api';
import { detectPlatform } from './utils';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function registerServiceWorker(onUpdateAvailable?: (reg: ServiceWorkerRegistration) => void) {
  if (!('serviceWorker' in navigator)) return null;
  try {
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });

    // Check if an update is already waiting
    if (reg.waiting && navigator.serviceWorker.controller) {
      onUpdateAvailable?.(reg);
    }

    reg.addEventListener('updatefound', () => {
      const installing = reg.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          onUpdateAvailable?.(reg);
        }
      });
    });

    // Periodically check for SW updates while open
    setInterval(() => {
      reg.update().catch(() => {});
    }, 30 * 60 * 1000);

    return reg;
  } catch (err) {
    console.warn('[LIFE OS SW] Registration failed:', err);
    return null;
  }
}

export function applyServiceWorkerUpdate(reg: ServiceWorkerRegistration) {
  if (reg.waiting) {
    reg.waiting.postMessage({ type: 'SKIP_WAITING' });
    navigator.serviceWorker.addEventListener(
      'controllerchange',
      () => {
        window.location.reload();
      },
      { once: true }
    );
  }
}

export async function getCurrentPushSubscription(): Promise<PushSubscription | null> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

export async function subscribeToPushNotifications(): Promise<{
  ok: boolean;
  reason?: string;
  subscription?: PushSubscription;
}> {
  const platform = detectPlatform();
  if (!platform.supportsPush) {
    return {
      ok: false,
      reason: platform.iosRequiresInstallForPush
        ? 'On iPhone/iPad, tap Share → Add to Home Screen first. Web Push is supported inside the installed Hudi-Habit-Tracker app (iOS 16.4+).'
        : 'This browser does not support Web Push notifications.',
    };
  }

  // Must be triggered by an explicit user action
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      ok: false,
      reason:
        permission === 'denied'
          ? 'Notifications are blocked in your browser settings. Enable them to receive reminders.'
          : 'Notification permission was dismissed.',
    };
  }

  const { publicKey } = await api<{ publicKey: string }>('/api/push/vapid-public-key');
  const reg = await navigator.serviceWorker.ready;

  let subscription = await reg.pushManager.getSubscription();
  if (!subscription) {
    subscription = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }

  await api('/api/push/subscribe', {
    method: 'POST',
    body: JSON.stringify({
      subscription: subscription.toJSON(),
      deviceLabel: platform.deviceLabel,
    }),
  });

  return { ok: true, subscription };
}

export async function unsubscribeFromPushNotifications(): Promise<boolean> {
  try {
    const sub = await getCurrentPushSubscription();
    if (sub) {
      const endpoint = sub.endpoint;
      await sub.unsubscribe();
      await api('/api/push/unsubscribe', {
        method: 'DELETE',
        body: JSON.stringify({ endpoint }),
      });
    } else {
      await api('/api/push/unsubscribe', { method: 'DELETE', body: JSON.stringify({}) });
    }
    return true;
  } catch {
    return false;
  }
}
