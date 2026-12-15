// Agenda des résidents : calcul des horaires, lecture des rendez-vous et rappels automatiques.
import { q, getSettings } from '../db/index.js';
import { localDate, localTime, localToIso, addDays, parseJson, nowIso } from './util.js';
import { APPOINTMENT_KINDS, APPOINTMENT_TRANSPORTS } from './catalog.js';
import { notify, staffForResident, showDetails } from './notify.js';

const MINUTE = 60000;

/** Heure de début (ISO UTC) et heure du rappel « départ » d'un rendez-vous. */
export function computeTimes(a) {
  const startsAt = localToIso(a.date, a.time || '00:00');
  const ref = a.departure_time || a.time;
  const remindAt = a.remind_minutes !== null && a.remind_minutes !== undefined && ref
    ? new Date(Date.parse(localToIso(a.date, ref)) - a.remind_minutes * MINUTE).toISOString()
    : null;
  return { starts_at: startsAt, remind_at: remindAt };
}

export const APPOINTMENT_SELECT = `
  SELECT a.*, r.first_name AS resident_first_name, r.last_name AS resident_last_name, r.room AS resident_room,
         r.sex AS sex, r.sector_id AS resident_sector_id, r.status AS resident_status,
         (cu.first_name || ' ' || cu.last_name) AS created_by_name,
         (du.first_name || ' ' || du.last_name) AS done_by_name
  FROM appointments a
  JOIN residents r ON r.id = a.resident_id
  LEFT JOIN users cu ON cu.id = a.created_by
  LEFT JOIN users du ON du.id = a.done_by`;

export const APPOINTMENT_ORDER = 'ORDER BY a.date, COALESCE(a.departure_time, a.time, \'00:00\'), a.time, CAST(r.room AS INTEGER), r.room';

export function formatAppointment(a) {
  if (!a) return a;
  const out = { ...a, prep: parseJson(a.prep, {}), transport_booked: !!a.transport_booked };
  delete out.reminders;
  return out;
}

/** Rendez-vous d'une journée (ou d'une période) : ceux qui commencent ou se poursuivent ces jours-là. */
export function appointmentsBetween(from, to, { sector = null, residentId = null, includeCancelled = false, kind = null } = {}) {
  const where = ['a.date <= ?', 'COALESCE(a.end_date, a.date) >= ?', 'r.archived = 0'];
  const params = [to, from];
  if (!includeCancelled) where.push("a.status != 'annule'");
  if (sector) { where.push('r.sector_id = ?'); params.push(Number(sector)); }
  if (residentId) { where.push('a.resident_id = ?'); params.push(Number(residentId)); }
  if (kind) { where.push('a.kind = ?'); params.push(kind); }
  return q.all(`${APPOINTMENT_SELECT} WHERE ${where.join(' AND ')} ${APPOINTMENT_ORDER}`, ...params).map(formatAppointment);
}

/** Prochains rendez-vous prévus d'un résident. */
export function upcomingForResident(residentId, limit = 3) {
  return q.all(
    `${APPOINTMENT_SELECT} WHERE a.resident_id = ? AND a.status = 'prevu' AND COALESCE(a.end_date, a.date) >= ? ${APPOINTMENT_ORDER} LIMIT ?`,
    residentId, localDate(), limit,
  ).map(formatAppointment);
}

// ── Rappels ───────────────────────────────────────────────────────────

const minus = (hhmm, minutes) => {
  const [h, m] = hhmm.split(':').map(Number);
  const t = (((h * 60 + m - minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

/**
 * Heures des rappels « à jeun » : la veille juste avant l'arrivée de l'équipe de nuit,
 * puis le jour même juste avant l'arrivée de l'équipe du matin (les deux équipes présentes).
 */
export function fastingTimes(settings = getSettings()) {
  const shift = (code, def) => settings.shifts.find((s) => s.code === code)?.start || def;
  return { eve: minus(shift('N', '21:00'), 15), morning: minus(shift('M', '06:45'), 25) };
}

function markSent(a, key, now) {
  const sent = parseJson(a.reminders, {});
  sent[key] = now.toISOString();
  q.run('UPDATE appointments SET reminders = ? WHERE id = ?', JSON.stringify(sent), a.id);
}

const kindLabel = (a) => APPOINTMENT_KINDS[a.kind]?.label || 'Rendez-vous';
const roomOf = (a) => (a.resident_room ? ` — chambre ${a.resident_room}` : '');

/**
 * Envoie les rappels dus (appelé chaque minute). Retourne le nombre de rappels envoyés.
 * - « départ » : N minutes avant l'heure de départ (ou du rendez-vous) ;
 * - « à jeun » : la veille au soir et le matin même.
 */
export function agendaReminders(now = new Date()) {
  let sent = 0;
  const details = showDetails();

  // 1. Rappel avant le départ / le rendez-vous
  const due = q.all(
    `${APPOINTMENT_SELECT} WHERE a.status = 'prevu' AND a.remind_at IS NOT NULL AND a.remind_at <= ? AND a.remind_at >= ?
       AND r.archived = 0 AND r.status = 'present'`,
    now.toISOString(), new Date(now.getTime() - 6 * 3600 * 1000).toISOString(),
  );
  for (const a of due) {
    if (parseJson(a.reminders, {}).depart) continue;
    markSent(a, 'depart', now);
    // Rendez-vous déjà passé (serveur arrêté au moment du rappel) : on n'envoie plus rien
    const refAt = Date.parse(a.remind_at) + (a.remind_minutes || 0) * MINUTE;
    if (refAt < now.getTime() - 15 * MINUTE) continue;
    const at = a.departure_time ? `Départ à ${a.departure_time}` : `Rendez-vous à ${a.time}`;
    const transport = a.transport && a.transport !== 'aucun' ? ` · ${APPOINTMENT_TRANSPORTS[a.transport]}` : '';
    notify(staffForResident(a.resident_id, 'agenda.write'), 'reminder', {
      title: `${at}${roomOf(a)}`,
      body: details ? `${a.title}${a.location ? ` — ${a.location}` : ''}${transport}` : `${kindLabel(a)} : préparer le résident. Détail dans AideSoin.`,
      url: '/#/agenda',
      tag: `rdv-${a.id}`,
    }, { urgency: 'high', ttl: 3600, topic: `rdv${a.id}`, now });
    sent++;
  }

  // 2. Rappels « à jeun »
  const settings = getSettings();
  const times = fastingTimes(settings);
  const today = localDate(now);
  const hhmm = localTime(now);
  const fasting = (date) => q.all(
    `${APPOINTMENT_SELECT} WHERE a.status = 'prevu' AND a.date = ? AND json_extract(a.prep, '$.a_jeun') IS NOT NULL
       AND r.archived = 0 AND r.status = 'present'`, date,
  );
  if (hhmm >= times.eve) {
    for (const a of fasting(addDays(today, 1))) {
      if (parseJson(a.reminders, {}).eve) continue;
      markSent(a, 'eve', now);
      notify(staffForResident(a.resident_id, 'agenda.write'), 'reminder', {
        title: `À jeun à partir de minuit${roomOf(a)}`,
        body: `${details ? a.title : kindLabel(a)} demain${a.time ? ` à ${a.time}` : ''}. Pas de collation de nuit sucrée.`,
        url: '/#/agenda',
        tag: `jeun-${a.id}`,
      }, { ttl: 6 * 3600, topic: `jeun${a.id}`, now });
      sent++;
    }
  }
  if (hhmm >= times.morning && hhmm < '12:00') {
    for (const a of fasting(today)) {
      const r = parseJson(a.reminders, {});
      if (r.morning) continue;
      markSent(a, 'morning', now);
      if (a.time && a.time <= hhmm) continue; // examen déjà passé
      notify(staffForResident(a.resident_id, 'agenda.write'), 'reminder', {
        title: `À jeun ce matin${roomOf(a)}`,
        body: `${details ? a.title : kindLabel(a)}${a.time ? ` à ${a.time}` : ''} : pas de petit-déjeuner avant l'examen.`,
        url: '/#/agenda',
        tag: `jeun-${a.id}`,
      }, { urgency: 'high', ttl: 4 * 3600, topic: `jeun${a.id}`, now });
      sent++;
    }
  }
  return sent;
}

/** Remet à zéro les rappels quand la date ou l'heure change. */
export function resetReminders(id) {
  q.run("UPDATE appointments SET reminders = '{}' WHERE id = ?", id);
}

export { nowIso };
