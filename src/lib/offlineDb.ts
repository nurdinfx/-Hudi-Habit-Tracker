/* Real IndexedDB Offline Store — strictly scoped by userId & cleared on logout */

const DB_NAME = 'lifeos-offline-v1';
const DB_VERSION = 1;

export interface PendingMutation {
  clientMutationId: string;
  userId: string;
  type: 'habit_checkin' | 'challenge_checkin' | 'notification_read';
  payload: Record<string, unknown>;
  clientCreatedAt: string;
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('snapshots')) {
        db.createObjectStore('snapshots', { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains('queue')) {
        const store = db.createObjectStore('queue', { keyPath: 'clientMutationId' });
        store.createIndex('userId', 'userId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveSnapshot<T>(userId: string, section: string, data: T): Promise<void> {
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('snapshots', 'readwrite');
      tx.objectStore('snapshots').put({
        key: `${userId}:${section}`,
        userId,
        section,
        data,
        savedAt: new Date().toISOString(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore storage quota errors gracefully
  }
}

export async function loadSnapshot<T>(userId: string, section: string): Promise<{ data: T; savedAt: string } | null> {
  try {
    const db = await openOfflineDb();
    const record = await new Promise<{ data: T; savedAt: string } | null>((resolve, reject) => {
      const tx = db.transaction('snapshots', 'readonly');
      const req = tx.objectStore('snapshots').get(`${userId}:${section}`);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return record;
  } catch {
    return null;
  }
}

export async function enqueueMutation(
  userId: string,
  type: PendingMutation['type'],
  payload: Record<string, unknown>
): Promise<PendingMutation> {
  const mutation: PendingMutation = {
    clientMutationId: crypto.randomUUID(),
    userId,
    type,
    payload: { ...payload, clientCreatedAt: new Date().toISOString() },
    clientCreatedAt: new Date().toISOString(),
  };

  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('queue', 'readwrite');
    tx.objectStore('queue').put(mutation);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();

  // Attempt to register Background Sync when supported
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if ('sync' in reg) {
        await (reg as ServiceWorkerRegistration & { sync: { register: (t: string) => Promise<void> } }).sync.register('lifeos-sync-queue');
      }
    }
  } catch {
    // browsers without Background Sync still flush on online event
  }

  return mutation;
}

export async function getPendingMutations(userId: string): Promise<PendingMutation[]> {
  try {
    const db = await openOfflineDb();
    const items = await new Promise<PendingMutation[]>((resolve, reject) => {
      const tx = db.transaction('queue', 'readonly');
      const idx = tx.objectStore('queue').index('userId');
      const req = idx.getAll(userId);
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return items.sort((a, b) => a.clientCreatedAt.localeCompare(b.clientCreatedAt));
  } catch {
    return [];
  }
}

export async function removeMutations(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('queue', 'readwrite');
      const store = tx.objectStore('queue');
      for (const id of ids) store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

/** Wipe a user's cached offline snapshots on logout for strict privacy. */
export async function clearUserOfflineData(userId?: string): Promise<void> {
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['snapshots', 'queue'], 'readwrite');
      if (!userId) {
        tx.objectStore('snapshots').clear();
        tx.objectStore('queue').clear();
      } else {
        const snapStore = tx.objectStore('snapshots');
        const snapReq = snapStore.openCursor();
        snapReq.onsuccess = () => {
          const cursor = snapReq.result;
          if (cursor) {
            if (cursor.value?.userId === userId) cursor.delete();
            cursor.continue();
          }
        };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}
