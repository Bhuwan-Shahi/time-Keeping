type QueueItem = {
  id: string;
  payload: Record<string, unknown>;
  createdAt: string;
};

const DB_NAME = 'rtq-offline';
const STORE_NAME = 'queue';

function openDb() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE_NAME, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => void | T) {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, mode);
    const store = tx.objectStore(STORE_NAME);
    const result = run(store) as T;
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
  });
}

export async function queueSplit(payload: Record<string, unknown>) {
  const item: QueueItem = { id: crypto.randomUUID(), payload, createdAt: new Date().toISOString() };
  await withStore('readwrite', (store) => store.put(item));
}

export async function listQueuedSplits() {
  const db = await openDb();
  return new Promise<QueueItem[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result as QueueItem[]);
    request.onerror = () => reject(request.error);
    tx.onerror = () => reject(tx.error);
  });
}

export async function removeQueuedSplit(id: string) {
  await withStore('readwrite', (store) => store.delete(id));
}
