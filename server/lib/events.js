// Diffusion d'événements en temps réel (Server-Sent Events) vers les navigateurs connectés.
import { can } from './auth.js';

const clients = new Set();
let counter = 0;

export function sseHandler(req, res) {
  res.set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();
  res.write('retry: 5000\n\n');
  const client = { id: ++counter, res, user: req.user };
  clients.add(client);
  const ping = setInterval(() => res.write(`: ping ${Date.now()}\n\n`), 25000);
  req.on('close', () => {
    clearInterval(ping);
    clients.delete(client);
  });
}

/**
 * Envoie un événement à tous les clients (éventuellement filtrés).
 * @param {string} type  ex. 'transmission', 'alert', 'message', 'care', 'schedule'
 * @param {object} data  charge utile légère (identifiants) — les données détaillées sont relues via l'API
 * @param {object} opts  { userIds: [..], perm: 'xxx', excludeUserId }
 */
export function broadcast(type, data = {}, opts = {}) {
  const payload = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const c of clients) {
    if (opts.userIds && !opts.userIds.includes(c.user.id)) continue;
    if (opts.perm && !can(c.user, opts.perm)) continue;
    if (opts.excludeUserId && c.user.id === opts.excludeUserId) continue;
    try { c.res.write(payload); } catch { clients.delete(c); }
  }
}

export function connectedUserIds() {
  return [...new Set([...clients].map((c) => c.user.id))];
}

/** Ferme toutes les connexions d'un utilisateur (désactivation, changement de mot de passe) */
export function disconnectUser(userId) {
  for (const c of clients) {
    if (c.user.id === userId) {
      try { c.res.end(); } catch { /* ignore */ }
      clients.delete(c);
    }
  }
}

export function closeAll() {
  for (const c of clients) { try { c.res.end(); } catch { /* ignore */ } }
  clients.clear();
}
