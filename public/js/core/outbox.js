// File d'attente hors ligne : les saisies faites sans réseau sont conservées dans IndexedDB
// puis envoyées automatiquement au retour de la connexion (avec identifiant client anti-doublon).
import { state, emit } from './store.js';

const DB_NAME = 'aidesoin';
const STORE = 'outbox';
let dbPromise = null;

function db() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function tx(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(STORE, mode);
    const store = t.objectStore(STORE);
    const result = fn(store);
    t.oncomplete = () => resolve(result?.result ?? result);
    t.onerror = () => reject(t.error);
  });
}

export async function enqueue(entry) {
  await tx('readwrite', (s) => s.add({ ...entry, created_at: new Date().toISOString(), user_id: state.user?.id }));
  await refreshCount();
}

export async function list() {
  return tx('readonly', (s) => s.getAll());
}

async function remove(id) {
  return tx('readwrite', (s) => s.delete(id));
}

export async function clear() {
  try { await tx('readwrite', (s) => s.clear()); } catch { /* ignore */ }
  await refreshCount();
}

export async function refreshCount() {
  try {
    const all = await list();
    state.outboxCount = all.filter((e) => e.user_id === state.user?.id).length;
  } catch {
    state.outboxCount = 0;
  }
  emit('outbox', state.outboxCount);
}

let flushing = false;
/** Envoie les éléments en attente. `send` est la fonction réseau (fournie par api.js). */
export async function flush(send) {
  if (flushing || !navigator.onLine || !state.user) return { sent: 0, failed: 0 };
  flushing = true;
  let sent = 0; let failed = 0;
  try {
    const items = (await list()).filter((e) => e.user_id === state.user.id);
    for (const item of items) {
      try {
        await send(item.method, item.path, item.body);
        await remove(item.id);
        sent++;
      } catch (err) {
        if (err.status && err.status >= 400 && err.status < 500 && err.status !== 401 && err.status !== 408 && err.status !== 429) {
          // Refus définitif (donnée invalide) : on retire l'élément et on prévient
          await remove(item.id);
          failed++;
          emit('outbox-error', { item, error: err });
        } else {
          break; // réseau toujours indisponible : on réessaiera
        }
      }
    }
  } finally {
    flushing = false;
    await refreshCount();
  }
  if (sent) emit('outbox-sent', sent);
  return { sent, failed };
}
