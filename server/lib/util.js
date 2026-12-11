// Outils communs : dates dans le fuseau de l'établissement, erreurs HTTP, divers.
import crypto from 'node:crypto';
import config from '../config.js';

export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const nowIso = () => new Date().toISOString();

const dateFmtCache = new Map();
function partsIn(date, tz = config.timezone) {
  let fmt = dateFmtCache.get(tz);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    });
    dateFmtCache.set(tz, fmt);
  }
  const p = Object.fromEntries(fmt.formatToParts(date).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second };
}

const pad = (n) => String(n).padStart(2, '0');

/** Jour local 'YYYY-MM-DD' dans le fuseau de l'établissement */
export function localDate(date = new Date()) {
  const p = partsIn(date instanceof Date ? date : new Date(date));
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}

/** Heure locale 'HH:MM' */
export function localTime(date = new Date()) {
  const p = partsIn(date instanceof Date ? date : new Date(date));
  return `${pad(p.h)}:${pad(p.mi)}`;
}

/** Décalage (minutes) du fuseau de l'établissement à un instant donné */
function tzOffsetMinutes(utcMs) {
  const p = partsIn(new Date(utcMs));
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s);
  return Math.round((asUtc - utcMs) / 60000);
}

/** Convertit une date + heure locales de l'établissement en ISO UTC */
export function localToIso(dateStr, timeStr = '00:00') {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [h, mi] = timeStr.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, h, mi);
  let ts = guess - tzOffsetMinutes(guess) * 60000;
  ts = guess - tzOffsetMinutes(ts) * 60000; // second passage pour les changements d'heure
  return new Date(ts).toISOString();
}

/** Ajoute n jours à une date 'YYYY-MM-DD' */
export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

/** Jour de la semaine : 0 = lundi … 6 = dimanche */
export function weekdayIndex(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

/** Nombre de jours entre deux dates 'YYYY-MM-DD' */
export function daysBetween(a, b) {
  const ta = Date.UTC(...a.split('-').map((x, i) => (i === 1 ? x - 1 : +x)));
  const tb = Date.UTC(...b.split('-').map((x, i) => (i === 1 ? x - 1 : +x)));
  return Math.round((tb - ta) / 86400000);
}

/** Bornes UTC d'une journée locale */
export function dayBoundsIso(dateStr) {
  return { from: localToIso(dateStr, '00:00'), to: localToIso(addDays(dateStr, 1), '00:00') };
}

export function monthDays(month /* 'YYYY-MM' */) {
  const [y, m] = month.split('-').map(Number);
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => `${month}-${pad(i + 1)}`);
}

const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

/** Poste en cours (matin / soir / nuit) selon les horaires paramétrés */
export function currentShift(settings, date = new Date()) {
  const shifts = settings.shifts || [];
  const m = shifts.find((s) => s.code === 'M');
  const s = shifts.find((x) => x.code === 'S');
  const n = shifts.find((x) => x.code === 'N');
  const now = toMin(localTime(date));
  const mStart = toMin(m?.start || '06:45');
  const sStart = toMin(s?.start || '13:45');
  const nStart = toMin(n?.start || '21:00');
  if (now >= mStart && now < sStart) return 'matin';
  if (now >= sStart && now < nStart) return 'soir';
  return 'nuit';
}

/**
 * Journée de soins : elle commence avec le créneau du matin. Entre minuit et le début du matin,
 * les soins de nuit appartiennent encore à la journée de la veille.
 */
export function careDate(settings, date = new Date()) {
  const start = toMin(settings.slots?.matin?.start || '06:45');
  const d = localDate(date);
  return toMin(localTime(date)) < start ? addDays(d, -1) : d;
}

/** Créneau de soins en cours (matin, midi, apres_midi, soir, nuit) */
export function currentSlot(settings, date = new Date()) {
  const now = toMin(localTime(date));
  for (const [key, s] of Object.entries(settings.slots || {})) {
    const a = toMin(s.start); const b = toMin(s.end);
    if (a <= b ? now >= a && now < b : now >= a || now < b) return key;
  }
  return 'matin';
}

export const uuid = () => crypto.randomUUID();

export function parseJson(str, fallback) {
  if (str === null || str === undefined) return fallback;
  try { return JSON.parse(str); } catch { return fallback; }
}

export function age(birthDate, ref = localDate()) {
  if (!birthDate) return null;
  const [y, m, d] = birthDate.split('-').map(Number);
  const [ry, rm, rd] = ref.split('-').map(Number);
  let a = ry - y;
  if (rm < m || (rm === m && rd < d)) a--;
  return a;
}

export function fullName(u) {
  if (!u) return '';
  return `${u.first_name || ''} ${u.last_name || ''}`.trim();
}

/** Échappement CSV (séparateur ;, compatible Excel français) */
export function toCsv(rows, columns) {
  const esc = (v) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    // Neutralise les formules (injection CSV)
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[";\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const header = columns.map((c) => esc(c.label)).join(';');
  const lines = rows.map((r) => columns.map((c) => esc(typeof c.value === 'function' ? c.value(r) : r[c.key])).join(';'));
  return '﻿' + [header, ...lines].join('\r\n');
}
