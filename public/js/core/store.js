// État global de l'application et bus d'événements.
export const state = {
  user: null,
  permissions: new Set(),
  meta: null,          // référentiels (GET /api/meta)
  settings: null,      // paramètres publics de l'établissement
  sectors: [],
  badges: {},
  online: navigator.onLine,
  outboxCount: 0,
  sector: null,        // secteur sélectionné (filtre global), null = tous
  publicInfo: null,    // nom de l'appli / établissement (écran de connexion)
};

const listeners = new Map();

/** S'abonne à un événement ; retourne la fonction de désabonnement */
export function on(event, fn) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(fn);
  return () => listeners.get(event)?.delete(fn);
}

export function emit(event, data) {
  for (const fn of listeners.get(event) || []) {
    try { fn(data); } catch (e) { console.error(`[événement ${event}]`, e); }
  }
}

export function can(perm) {
  return state.permissions.has(perm);
}

export function setSector(id) {
  state.sector = id ? Number(id) : null;
  try { localStorage.setItem('aidesoin.sector', state.sector ?? ''); } catch { /* ignore */ }
  emit('sector', state.sector);
}

export function sectorName(id) {
  return state.sectors.find((s) => s.id === Number(id))?.name || '';
}

export function sectorColor(id) {
  return state.sectors.find((s) => s.id === Number(id))?.color || 'var(--primary)';
}

export function label(group, key) {
  const g = state.meta?.[group];
  if (!g) return key ?? '';
  const v = g[key];
  if (v === undefined || v === null) return key ?? '';
  return typeof v === 'object' ? v.label : v;
}

export function shiftDef(code) {
  return state.settings?.shifts?.find((s) => s.code === code) || null;
}
