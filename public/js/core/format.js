// Formatage (dates en français, noms, nombres) — fuseau horaire de l'établissement.
import { state } from './store.js';

const TZ = () => state.settings?.timezone || 'Europe/Paris';
const cache = new Map();
function fmt(opts) {
  const key = JSON.stringify(opts) + TZ();
  if (!cache.has(key)) cache.set(key, new Intl.DateTimeFormat('fr-FR', { timeZone: TZ(), ...opts }));
  return cache.get(key);
}
const pad = (n) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' (date locale de l'établissement) */
export function today(date = new Date()) {
  const p = Object.fromEntries(fmt({ year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

export function nowTime(date = new Date()) {
  return fmt({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
}

/** Journée de soins : avant le début du créneau du matin, on est encore sur la veille */
export function careDate(date = new Date()) {
  const start = state.settings?.slots?.matin?.start || '06:45';
  const t = nowTime(date);
  return t < start ? addDays(today(date), -1) : today(date);
}

/** Moment de soins en cours (matin, midi, après-midi, soir, nuit) selon les horaires paramétrés */
export function currentSlot(date = new Date()) {
  const t = nowTime(date);
  for (const [key, sl] of Object.entries(state.settings?.slots || {})) {
    if (sl.start <= sl.end ? t >= sl.start && t < sl.end : t >= sl.start || t < sl.end) return key;
  }
  return 'matin';
}

export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function dateFromStr(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
}

/** 'ven. 11 déc.' */
export function shortDate(dateStr) {
  if (!dateStr) return '';
  return new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(dateFromStr(dateStr.slice(0, 10)));
}

/** 'vendredi 11 décembre 2026' */
export function longDate(dateStr) {
  if (!dateStr) return '';
  return new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(dateFromStr(dateStr.slice(0, 10)));
}

/** '11/12/2026' */
export function date(dateStr) {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

export function time(iso) {
  if (!iso) return '';
  return fmt({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
}

export function dateTime(iso) {
  if (!iso) return '';
  return fmt({ day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
}

/** Jour local d'un instant ISO */
export function isoDay(iso) {
  return today(new Date(iso));
}

/** 'il y a 5 min', 'hier à 14:05', '11/12 à 14:05' */
export function relative(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 45) return "à l'instant";
  if (diff < 3600) return `il y a ${Math.round(diff / 60)} min`;
  const day = isoDay(iso);
  const t = today();
  if (day === t) return `aujourd'hui à ${time(iso)}`;
  if (day === addDays(t, -1)) return `hier à ${time(iso)}`;
  if (diff < 6 * 86400) return `${shortDate(day)} à ${time(iso)}`;
  return `${date(day)} à ${time(iso)}`;
}

export function dayLabel(dateStr) {
  const t = today();
  if (dateStr === t) return "Aujourd'hui";
  if (dateStr === addDays(t, -1)) return 'Hier';
  if (dateStr === addDays(t, 1)) return 'Demain';
  return longDate(dateStr);
}

export function age(birthDate) {
  if (!birthDate) return null;
  const [y, m, d] = birthDate.split('-').map(Number);
  const [ty, tm, td] = today().split('-').map(Number);
  let a = ty - y;
  if (tm < m || (tm === m && td < d)) a--;
  return a;
}

export function num(n, digits = 1) {
  if (n === null || n === undefined || Number.isNaN(n)) return '–';
  return Number(n).toLocaleString('fr-FR', { maximumFractionDigits: digits });
}

export function pct(part, total) {
  return total ? Math.round((part / total) * 100) : 0;
}

/** 'Mme DUBOIS Marguerite' */
export function residentName(r, { civility = true, room = false } = {}) {
  if (!r) return '';
  const first = r.first_name ?? r.resident_first_name;
  const last = r.last_name ?? r.resident_last_name;
  const sex = r.sex;
  const civ = civility && sex ? (sex === 'F' ? 'Mme ' : 'M. ') : '';
  const rm = room && (r.room ?? r.resident_room) ? ` · ch. ${r.room ?? r.resident_room}` : '';
  return `${civ}${(last || '').toUpperCase()} ${first || ''}${rm}`.trim();
}

export function userName(u) {
  if (!u) return '';
  return `${u.first_name || ''} ${u.last_name || ''}`.trim();
}

export function initials(first = '', last = '') {
  return `${(first || '').trim()[0] || ''}${(last || '').trim()[0] || ''}`.toUpperCase();
}

export function plural(n, one, many) {
  return `${n} ${n > 1 ? many : one}`;
}

/** Valeur lisible d'une observation */
export function obsValue(o) {
  const def = state.meta?.observation_types?.[o.type];
  if (!def) return String(o.value ?? o.text_value ?? '');
  switch (def.kind) {
    case 'double': return `${o.value}/${o.value2} ${def.unit}`;
    case 'meal': return `${state.meta.meals[o.text_value] || o.text_value} : ${o.value} %`;
    case 'choice': return def.options[o.text_value] || o.text_value;
    case 'stool': return `Bristol ${o.value}${o.text_value ? ` · ${def.options[o.text_value]}` : ''}`;
    default: return `${num(o.value, 2)} ${def.unit || ''}`.trim();
  }
}

export function localDateTimeInput(date = new Date()) {
  return `${today(date)}T${nowTime(date)}`;
}

/** Convertit une valeur d'<input type="datetime-local"> (heure de l'établissement) en ISO UTC */
export function inputToIso(value) {
  if (!value) return null;
  const [d, t] = value.split('T');
  const [y, m, day] = d.split('-').map(Number);
  const [hh, mm] = t.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, day, hh, mm);
  const offset = (ms) => {
    const p = Object.fromEntries(fmt({ year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
    return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - ms) / 60000;
  };
  let ts = guess - offset(guess) * 60000;
  ts = guess - offset(ts) * 60000;
  return new Date(ts).toISOString();
}

export { pad };

// ── Couleurs lisibles (contraste WCAG AA ≥ 4,5:1) ─────────────────────
// Les couleurs des postes et des secteurs sont choisies par l'établissement : on choisit le
// texte (blanc ou foncé) le plus lisible et, si besoin, on assombrit légèrement le fond.
const DARK_TEXT = '#0b1f1b';
const linear = (c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const luminance = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
const DARK_L = luminance([11, 31, 27]);

export function contrastRatio(hexA, hexB) {
  const rgb = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex); return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)); };
  const [a, b] = [luminance(rgb(hexA)), luminance(rgb(hexB))].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

/** { background, color } lisibles pour un fond coloré quelconque. */
export function readableColors(hex, fallback = '#607d8b') {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '') || /^#?([0-9a-f]{6})$/i.exec(fallback);
  const rgb = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  const L = luminance(rgb);
  const onWhite = 1.05 / (L + 0.05);
  const onDark = (L + 0.05) / (DARK_L + 0.05);
  if (onDark >= 4.5 && onDark >= onWhite) return { background: `#${m[1].toLowerCase()}`, color: DARK_TEXT };
  let k = 1;
  while (1.05 / (luminance(rgb.map((c) => c * k)) + 0.05) < 4.6 && k > 0.2) k -= 0.03;
  const bg = `#${rgb.map((c) => Math.round(c * k).toString(16).padStart(2, '0')).join('')}`;
  return { background: bg, color: '#fff' };
}
