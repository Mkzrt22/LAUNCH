// Notifications push : préférences des utilisateurs, ciblage et envoi.
//
// Règles de confidentialité :
//   • aucune donnée de santé ni nom de résident dans une notification (seulement la chambre),
//     sauf si l'administrateur active « afficher le détail » (Paramètres > Notifications) ;
//   • les alertes de soins ne sont envoyées, par défaut, que pendant les postes de l'agent
//     (droit à la déconnexion), d'après le planning.
import config from '../config.js';
import { q, getSettings } from '../db/index.js';
import { can } from './auth.js';
import { sendPush, generateVapidKeys, checkVapidKeys } from './webpush.js';
import { nowIso, localDate, addDays, localToIso, parseJson } from './util.js';

export const NOTIFY_CATEGORIES = {
  alert_critical: { label: 'Alertes critiques', hint: 'Fièvre élevée, saturation basse, chute grave…', clinical: true },
  alert_warning: { label: 'Alertes « attention »', hint: 'Hydratation insuffisante, constipation, perte de poids…', clinical: true },
  message: { label: 'Messages directs', hint: 'Quand un(e) collègue vous écrit' },
  announcement: { label: "Annonces de l'encadrement" },
  swap: { label: 'Échanges de postes', hint: 'Demandes, réponses et validations' },
  schedule: { label: 'Modifications de mon planning' },
  reminder: { label: 'Rappels de soins', hint: 'Départs en rendez-vous, résidents à jeun, surveillances de contention', clinical: true },
  end_of_shift: { label: 'Fin de poste', hint: '30 min avant la fin de votre poste, s\'il reste des soins à valider ou des points à vérifier', clinical: true },
};

/** Préférences par défaut selon le rôle. */
export function defaultNotifyPrefs(role) {
  const clinical = role !== 'admin';
  return {
    categories: {
      alert_critical: clinical,
      alert_warning: false,
      message: true,
      announcement: true,
      swap: true,
      schedule: true,
      reminder: clinical,
      end_of_shift: clinical,
    },
    on_duty_only: clinical,
  };
}

export function notifyPrefsOf(user) {
  const prefs = parseJson(user.preferences, {}).notifications || {};
  const def = defaultNotifyPrefs(user.role);
  return {
    categories: { ...def.categories, ...(prefs.categories || {}) },
    on_duty_only: typeof prefs.on_duty_only === 'boolean' ? prefs.on_duty_only : def.on_duty_only,
  };
}

// ── Clés VAPID ──────────────────────────────────────────────────────────

function secret(key) {
  return q.get('SELECT value FROM app_secrets WHERE key = ?', key)?.value || null;
}
function setSecret(key, value) {
  q.run(`INSERT INTO app_secrets (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`, key, value, nowIso());
}

let vapidCache = null;

/** Clés VAPID : variables d'environnement, sinon générées une fois et conservées en base. */
export function getVapid() {
  if (vapidCache) return { ...vapidCache, subject: vapidSubject() };
  let keys = null;
  if (config.vapid.publicKey && config.vapid.privateKey) {
    keys = { publicKey: config.vapid.publicKey, privateKey: config.vapid.privateKey };
    if (!checkVapidKeys(keys)) {
      console.error('[push] VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY incohérentes : clés générées automatiquement à la place.');
      keys = null;
    }
  }
  if (!keys) {
    keys = parseJson(secret('vapid_keys'), null);
    if (!keys || !checkVapidKeys(keys)) {
      keys = generateVapidKeys();
      setSecret('vapid_keys', JSON.stringify(keys));
    }
  }
  vapidCache = keys;
  return { ...keys, subject: vapidSubject() };
}

/** Réinitialise le cache (tests, rotation des clés). */
export function resetVapidCache() { vapidCache = null; }

function vapidSubject() {
  if (config.vapid.subject) return config.vapid.subject;
  const origin = secret('public_origin');
  if (origin) return origin;
  return 'mailto:notifications@aidesoin.invalid';
}

/** Mémorise l'adresse publique HTTPS de l'application (sert d'identifiant VAPID « sub »). */
export function rememberPublicOrigin(origin) {
  if (!origin || !/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(origin)) return;
  if (/localhost|127\.0\.0\.1/.test(origin)) return;
  if (secret('public_origin') !== origin) setSecret('public_origin', origin);
}

// ── Sécurité : seuls les services de push connus sont contactés (anti-SSRF) ──
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^android\.googleapis\.com$/,
  /^jmt\d+\.google\.com$/, // navigateurs basés sur Chromium (hors Chrome)
  /^(updates\.)?push\.services\.mozilla\.com$/,
  /^([a-z0-9-]+\.)*push\.apple\.com$/,
  /^[a-z0-9-]+\.notify\.windows\.com$/,
];

export function isAllowedEndpoint(endpoint) {
  let url;
  try { url = new URL(endpoint); } catch { return false; }
  if (url.protocol !== 'https:' || url.username || url.password) return false;
  const extra = config.vapid.extraHosts;
  return PUSH_HOSTS.some((re) => re.test(url.hostname)) || extra.includes(url.hostname);
}

// ── Présence au poste ───────────────────────────────────────────────────

/** L'agent est-il en poste (avec 30 min de marge) d'après le planning ? */
export function isOnDuty(userId, now = new Date()) {
  const shifts = getSettings().shifts || [];
  const today = localDate(now);
  const rows = q.all('SELECT date, shift_code FROM schedule WHERE user_id = ? AND date IN (?, ?)', userId, today, addDays(today, -1));
  const margin = 30 * 60000;
  const t = now.getTime();
  for (const row of rows) {
    const def = shifts.find((s) => s.code === row.shift_code);
    if (!def || !def.start || !def.end || !['travail', 'formation'].includes(def.kind || 'travail')) continue;
    const start = Date.parse(localToIso(row.date, def.start));
    const endDate = def.end <= def.start ? addDays(row.date, 1) : row.date;
    const end = Date.parse(localToIso(endDate, def.end));
    if (t >= start - margin && t <= end + margin) return true;
  }
  return false;
}

// ── Envoi ───────────────────────────────────────────────────────────────

let transport = sendPush;
/** Remplace le transport réseau (tests). */
export function setPushTransport(fn) { transport = fn || sendPush; }

const pending = new Set();
/** Attend la fin des envois en cours (tests, arrêt propre). */
export async function flushNotifications() {
  while (pending.size) await Promise.allSettled([...pending]);
}

export function showDetails() {
  return !!getSettings().notifications?.show_details;
}

/**
 * Envoie une notification à des utilisateurs, selon leurs préférences.
 * @param {number[]} userIds
 * @param {keyof NOTIFY_CATEGORIES} category
 * @param {{ title: string, body?: string, url?: string, tag?: string }} message
 * @param {{ urgency?: string, ttl?: number, topic?: string, now?: Date, force?: boolean }} opts
 * @returns {Promise<{ targeted: number, sent: number, failed: number, removed: number }>}
 */
export async function notifyUsers(userIds, category, message, opts = {}) {
  const stats = { targeted: 0, sent: 0, failed: 0, removed: 0 };
  if (!config.vapid.enabled) return stats;
  const ids = [...new Set((userIds || []).filter(Boolean).map(Number))];
  if (!ids.length) return stats;
  const cat = NOTIFY_CATEGORIES[category];
  if (!cat) throw new Error(`Catégorie de notification inconnue : ${category}`);

  const users = q.all(`SELECT id, role, preferences FROM users WHERE active = 1 AND id IN (${ids.map(() => '?').join(',')})`, ...ids);
  const targets = users.filter((u) => {
    if (opts.force) return true;
    const p = notifyPrefsOf(u);
    if (!p.categories[category]) return false;
    if (cat.clinical && p.on_duty_only && !isOnDuty(u.id, opts.now)) return false;
    return true;
  }).map((u) => u.id);
  if (!targets.length) return stats;

  const subs = q.all(`SELECT * FROM push_subscriptions WHERE user_id IN (${targets.map(() => '?').join(',')})`, ...targets);
  stats.targeted = subs.length;
  if (!subs.length) return stats;
  const vapid = getVapid();
  const payload = JSON.stringify({
    title: String(message.title || 'AideSoin').slice(0, 120),
    body: String(message.body || '').slice(0, 240),
    url: message.url || '/#/',
    tag: message.tag || category,
    category,
    ts: Date.now(),
  });

  await Promise.all(subs.map(async (s) => {
    let r;
    try {
      r = await transport({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, vapid, {
        urgency: opts.urgency || 'normal',
        ttl: opts.ttl || 12 * 3600,
        topic: opts.topic,
      });
    } catch (err) {
      r = { ok: false, status: 0, gone: false, reason: err.message };
    }
    if (r.ok) {
      stats.sent += 1;
      q.run('UPDATE push_subscriptions SET last_success_at = ?, last_error = NULL, fail_count = 0 WHERE id = ?', nowIso(), s.id);
    } else if (r.gone || (s.fail_count >= 50)) {
      stats.removed += 1;
      q.run('DELETE FROM push_subscriptions WHERE id = ?', s.id);
    } else {
      stats.failed += 1;
      q.run('UPDATE push_subscriptions SET last_error = ?, fail_count = fail_count + 1 WHERE id = ?',
        `${r.status || ''} ${r.reason || ''}`.trim().slice(0, 300), s.id);
    }
  }));
  return stats;
}

/** Version « tir et oubli » : n'interrompt jamais la requête en cours. */
export function notify(userIds, category, message, opts) {
  if (!config.vapid.enabled) return;
  const p = notifyUsers(userIds, category, message, opts)
    .catch((err) => console.error('[push]', err.message))
    .finally(() => pending.delete(p));
  pending.add(p);
}

// ── Ciblages courants ───────────────────────────────────────────────────

/** Soignants concernés par un résident (même secteur ou tous secteurs). */
export function staffForResident(residentId, perm = 'alerts.ack') {
  const r = residentId ? q.get('SELECT sector_id FROM residents WHERE id = ?', residentId) : null;
  const users = q.all('SELECT id, role, sector_id FROM users WHERE active = 1');
  return users.filter((u) => can(u, perm) && (!r?.sector_id || !u.sector_id || u.sector_id === r.sector_id)).map((u) => u.id);
}

export function usersWithPerm(perm) {
  return q.all('SELECT id, role FROM users WHERE active = 1').filter((u) => can(u, perm)).map((u) => u.id);
}

/** Notification d'alerte (sans donnée de santé par défaut). */
export function notifyAlert(alert) {
  if (!alert || !['critique', 'attention'].includes(alert.level)) return;
  const r = alert.resident_id ? q.get('SELECT room FROM residents WHERE id = ?', alert.resident_id) : null;
  const critical = alert.level === 'critique';
  const where = r?.room ? ` — chambre ${r.room}` : '';
  notify(staffForResident(alert.resident_id), critical ? 'alert_critical' : 'alert_warning', {
    title: `${critical ? 'Alerte critique' : 'Alerte'}${where}`,
    body: showDetails() ? alert.title : 'Ouvrez AideSoin pour voir le détail et la prendre en charge.',
    url: alert.resident_id ? `/#/residents/${alert.resident_id}` : '/#/alertes',
    tag: `alert-${alert.id}`,
  }, { urgency: critical ? 'high' : 'normal', ttl: critical ? 2 * 3600 : 8 * 3600, topic: `alert${alert.id}` });
}
