/* LIFE OS Service Worker — v1.0.0
 * Handles:
 *  - Versioned app shell & static asset caching
 *  - Safe offline fallback (NEVER caches private API auth/user responses indiscriminately)
 *  - Real Web Push event handling & notificationclick deep linking
 *  - Automatic updates via SKIP_WAITING message
 *  - Background Sync hook to flush offline mutation queue
 */

const SW_VERSION = 'hudi-v2.0.0';
const SHELL_CACHE = `${SW_VERSION}-shell`;
const ASSET_CACHE = `${SW_VERSION}-assets`;

const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/icon-192x192.png',
  '/icons/icon-512x512.png',
  '/icons/maskable-192x192.png',
  '/icons/apple-touch-icon.png',
  '/icons/icon-96x96.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(PRECACHE_URLS).catch(() => {}))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => (key.startsWith('lifeos-') || key.startsWith('hudi-')) && !key.startsWith(SW_VERSION))
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (event.data?.type === 'GET_VERSION') {
    event.ports[0]?.postMessage({ version: SW_VERSION });
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // NEVER cache API requests in the Service Worker HTTP cache (avoids leaking private user data).
  // Structured user data offline caching is strictly scoped per userId inside IndexedDB and wiped on logout.
  if (url.pathname.startsWith('/api/')) {
    return;
  }

  // HTML navigations: network-first, fall back to cached app shell
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put('/index.html', copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match('/index.html');
          return cached || Response.error();
        })
    );
    return;
  }

  // Static JS, CSS, fonts, images, icons: stale-while-revalidate
  if (
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname.startsWith('/splash/') ||
    url.pathname === '/manifest.webmanifest'
  ) {
    event.respondWith(
      caches.open(ASSET_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((res) => {
            if (res.ok) cache.put(request, res.clone());
            return res;
          })
          .catch(() => null);
        return cached || (await networkPromise) || Response.error();
      })
    );
  }
});

// ======================================================
// REAL WEB PUSH EVENT
// ======================================================
self.addEventListener('push', (event) => {
  let payload = {
    title: 'Hudi-Habit-Tracker',
    body: 'You have a new discipline reminder.',
    url: '/dashboard',
    icon: '/icons/icon-192x192.png',
    badge: '/icons/icon-96x96.png',
    tag: 'lifeos-notification',
    category: 'discipline',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text();
    }
  }

  const options = {
    body: payload.body,
    icon: payload.icon || '/icons/icon-192x192.png',
    badge: payload.badge || '/icons/icon-96x96.png',
    tag: payload.tag || `lifeos-${Date.now()}`,
    renotify: true,
    vibrate: [120, 60, 120],
    data: {
      url: payload.url || '/dashboard',
      id: payload.id || null,
      category: payload.category || 'discipline',
    },
    actions: [
      { action: 'open', title: 'Open Hudi-Habit-Tracker' },
      { action: 'dismiss', title: 'Dismiss' },
    ],
    timestamp: payload.timestamp || Date.now(),
  };

  event.waitUntil(
    (async () => {
      await self.registration.showNotification(payload.title, options);
      // Notify any open clients to refresh their unread badge live
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clients) {
        client.postMessage({ type: 'PUSH_RECEIVED', payload });
      }
    })()
  );
});

// ======================================================
// NOTIFICATION CLICK HANDLER
// ======================================================
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'dismiss') return;

  const targetPath = event.notification.data?.url || '/dashboard';
  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    (async () => {
      const allClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of allClients) {
        if (new URL(client.url).origin === self.location.origin && 'focus' in client) {
          client.postMessage({ type: 'NAVIGATE', url: targetPath });
          await client.focus();
          return;
        }
      }
      if (self.clients.openWindow) {
        await self.clients.openWindow(targetUrl);
      }
    })()
  );
});

// ======================================================
// BACKGROUND SYNC (Offline queue flush trigger)
// ======================================================
self.addEventListener('sync', (event) => {
  if (event.tag === 'lifeos-sync-queue') {
    event.waitUntil(
      (async () => {
        const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const client of clients) {
          client.postMessage({ type: 'TRIGGER_SYNC' });
        }
      })()
    );
  }
});
