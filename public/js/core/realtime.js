// Temps réel : flux d'événements serveur (SSE) + rafraîchissement des compteurs.
import { state, emit } from './store.js';
import { api } from './api.js';

let source = null;
let badgeTimer = null;

const EVENTS = ['transmission', 'alert', 'message', 'announcement', 'care', 'observation', 'incident', 'wound', 'assessment',
  'schedule', 'swap', 'resident', 'protocol', 'settings', 'appointment', 'restraint', 'nutrition'];

export async function refreshBadges() {
  if (!state.user) return;
  try {
    state.badges = await api.get('/badges');
    emit('badges', state.badges);
  } catch { /* hors ligne : on garde les compteurs précédents */ }
}

const scheduleBadges = (() => {
  let t;
  return () => { clearTimeout(t); t = setTimeout(refreshBadges, 400); };
})();

export function connect() {
  disconnect();
  if (!('EventSource' in window)) return;
  source = new EventSource('/api/events');
  for (const type of EVENTS) {
    source.addEventListener(type, (e) => {
      let data = {};
      try { data = JSON.parse(e.data); } catch { /* ignore */ }
      emit(`rt:${type}`, data);
      emit('rt', { type, data });
      scheduleBadges();
    });
  }
  source.onopen = () => emit('rt-status', true);
  source.onerror = () => emit('rt-status', false);
  refreshBadges();
  badgeTimer = setInterval(refreshBadges, 60000);
}

export function disconnect() {
  if (source) { source.close(); source = null; }
  clearInterval(badgeTimer);
}
