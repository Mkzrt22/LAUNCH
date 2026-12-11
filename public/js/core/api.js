// Client de l'API REST : JSON, protection CSRF, gestion des erreurs et mode hors ligne.
import { state, emit } from './store.js';
import * as outbox from './outbox.js';

export class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

function buildUrl(path, params) {
  const url = new URL(`/api${path}`, location.origin);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
    }
  }
  return url.pathname + url.search;
}

async function send(method, path, body, params) {
  let res;
  try {
    res = await fetch(buildUrl(path, params), {
      method,
      credentials: 'same-origin',
      headers: {
        'X-Requested-With': 'AideSoin',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Connexion au serveur impossible. Vérifiez le réseau.');
  }
  const isJson = (res.headers.get('content-type') || '').includes('application/json');
  const data = isJson ? await res.json().catch(() => null) : null;
  if (!res.ok) {
    const message = data?.error || (res.status === 503 ? 'Service indisponible (hors ligne ?)' : `Erreur ${res.status}`);
    const err = new ApiError(res.status, message, data?.details);
    if (res.status === 401 && path !== '/auth/login' && path !== '/auth/me') emit('unauthorized');
    if (res.status === 403 && data?.details?.code === 'MUST_CHANGE_PASSWORD') emit('must-change-password');
    throw err;
  }
  return data;
}

/**
 * Requête avec mise en file d'attente hors ligne pour les saisies terrain.
 * options.queue = libellé lisible (ex. « Validation de soin ») pour activer le mode hors ligne.
 */
async function mutate(method, path, body, options = {}) {
  if (options.queue && body && typeof body === 'object' && !Array.isArray(body) && !body.client_uuid && !body.items) {
    body = { ...body, client_uuid: uuid() };
  }
  if (options.queue && Array.isArray(body?.items)) {
    body = { ...body, items: body.items.map((it) => ({ client_uuid: uuid(), ...it })) };
  }
  try {
    return await send(method, path, body);
  } catch (err) {
    if (options.queue && err.status === 0) {
      await outbox.enqueue({ method, path, body, label: options.queue });
      emit('queued', options.queue);
      return { queued: true, ...body };
    }
    throw err;
  }
}

export const api = {
  get: (path, params) => send('GET', path, undefined, params),
  post: (path, body = {}, options) => mutate('POST', path, body, options),
  put: (path, body = {}, options) => mutate('PUT', path, body, options),
  patch: (path, body = {}, options) => mutate('PATCH', path, body, options),
  del: (path, options) => mutate('DELETE', path, undefined, options),
  url: (path, params) => buildUrl(path, params),
  /** Téléchargement d'un fichier (CSV/JSON) en conservant le cookie de session */
  async download(path, params) {
    const res = await fetch(buildUrl(path, params), { credentials: 'same-origin' });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      throw new ApiError(res.status, data?.error || `Erreur ${res.status}`);
    }
    const blob = await res.blob();
    const cd = res.headers.get('content-disposition') || '';
    const name = decodeURIComponent((cd.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i) || [])[1] || 'export');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  },
};

export function flushOutbox() {
  return outbox.flush((method, path, body) => send(method, path, body));
}

// Reprise automatique des envois en attente
window.addEventListener('online', () => {
  state.online = true;
  emit('online', true);
  flushOutbox();
});
window.addEventListener('offline', () => {
  state.online = false;
  emit('online', false);
});
setInterval(() => { if (navigator.onLine && state.outboxCount) flushOutbox(); }, 30000);
