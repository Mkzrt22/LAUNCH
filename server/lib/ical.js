// Agenda personnel au format iCalendar (RFC 5545) : les postes du planning d'un(e) soignant(e),
// à ajouter comme « calendrier par abonnement » sur son téléphone. Aucune donnée de résident.
import crypto from 'node:crypto';
import config from '../config.js';
import { localToIso, addDays } from './util.js';

const KIND_LABEL = { travail: 'Travail', formation: 'Formation', absence: 'Absence', repos: 'Repos' };

/** Échappement des valeurs texte (RFC 5545 § 3.3.11) */
export function icsEscape(s) {
  return String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Pliage des lignes à 75 octets sans couper un caractère UTF-8 (RFC 5545 § 3.1) */
export function icsFold(line) {
  const bytes = Buffer.from(line, 'utf8');
  if (bytes.length <= 75) return line;
  const parts = [];
  let start = 0;
  let limit = 75;
  while (start < bytes.length) {
    let end = Math.min(start + limit, bytes.length);
    while (end < bytes.length && end > start && (bytes[end] & 0xc0) === 0x80) end--;
    parts.push(bytes.subarray(start, end).toString('utf8'));
    start = end;
    limit = 74; // les lignes de continuation commencent par une espace
  }
  return parts.join('\r\n ');
}

/** '2026-12-15T05:45:00.000Z' → '20261215T054500Z' (les dates SQLite sans fuseau sont lues en UTC) */
function icsUtc(value) {
  const str = String(value ?? '');
  let d = new Date(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(str) ? `${str.replace(' ', 'T')}Z` : str);
  if (Number.isNaN(d.getTime())) d = new Date();
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}
const icsDate = (d) => d.replace(/-/g, '');

/**
 * @param {{ user: object, shifts: Array<{date, shift_code, note, updated_at, sector_name}>, settings: object, now?: Date }} p
 * @returns {string} calendrier iCalendar (lignes CRLF)
 */
export function shiftCalendar({ user, shifts, settings, now = new Date() }) {
  const est = settings.establishment || {};
  const defs = Object.fromEntries((settings.shifts || []).map((s) => [s.code, s]));
  const location = [est.name, est.address].filter(Boolean).join(', ');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//AideSoin//Planning//FR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsEscape(`Mon planning — ${est.name || settings.app_name || 'AideSoin'}`)}`,
    `X-WR-CALDESC:${icsEscape(`Postes de ${user.first_name} ${user.last_name}, mis à jour automatiquement depuis AideSoin.`)}`,
    `X-WR-TIMEZONE:${config.timezone}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT4H',
    'X-PUBLISHED-TTL:PT4H',
  ];
  for (const row of shifts) {
    const def = defs[row.shift_code];
    if (def?.kind === 'repos') continue;
    const kind = def?.kind || 'travail';
    lines.push('BEGIN:VEVENT', `UID:poste-${user.id}-${row.date}@aidesoin`, `DTSTAMP:${icsUtc(now.toISOString())}`);
    if (row.updated_at) lines.push(`LAST-MODIFIED:${icsUtc(row.updated_at)}`);
    if (def?.start && def?.end) {
      const endDate = def.end <= def.start ? addDays(row.date, 1) : row.date; // poste de nuit
      lines.push(`DTSTART:${icsUtc(localToIso(row.date, def.start))}`, `DTEND:${icsUtc(localToIso(endDate, def.end))}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${icsDate(row.date)}`, `DTEND;VALUE=DATE:${icsDate(addDays(row.date, 1))}`);
    }
    const label = def?.label || row.shift_code;
    lines.push(`SUMMARY:${icsEscape(kind === 'travail' ? `${label} (${row.shift_code})` : label)}`);
    const desc = [
      row.sector_name ? `Secteur : ${row.sector_name}` : null,
      def?.start && def?.end ? `Horaires : ${def.start} – ${def.end}` : null,
      row.note ? `Note : ${row.note}` : null,
      'Planning AideSoin : en cas de doute, l\'application fait foi.',
    ].filter(Boolean).join('\n');
    lines.push(`DESCRIPTION:${icsEscape(desc)}`);
    if (location && kind !== 'absence') lines.push(`LOCATION:${icsEscape(location)}`);
    lines.push(`CATEGORIES:${icsEscape(KIND_LABEL[kind] || 'Travail')}`);
    lines.push(`TRANSP:${kind === 'travail' || kind === 'formation' ? 'OPAQUE' : 'TRANSPARENT'}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(icsFold).join('\r\n')}\r\n`;
}

/** Jeton d'abonnement : la valeur n'est jamais stockée, seulement son empreinte */
export const newCalendarToken = () => crypto.randomBytes(24).toString('base64url');
export const hashCalendarToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');
