// Liste des résidents mise en cache pour les sélecteurs (formulaires).
import { api } from '../core/api.js';
import { on } from '../core/store.js';

let cache = null;
let pending = null;
on('rt:resident', () => { cache = null; });
on('logout', () => { cache = null; });

export async function getResidents({ force = false } = {}) {
  if (cache && !force) return cache;
  if (!pending) {
    pending = api.get('/residents').then((list) => { cache = list; return list; }).finally(() => { pending = null; });
  }
  return pending;
}

export function invalidateResidents() { cache = null; }
