// Fin de poste : ce qu'il reste à vérifier avant de partir.
//   - soins du poste non validés, alertes non prises en compte, surveillances de contention en retard,
//     hydratation en retard sur l'objectif, repas non tracés des résidents en suivi nutritionnel ;
//   - pour information : transmissions écrites pendant le poste, pesées du mois, rendez-vous à préparer.
// Un rappel push est envoyé 30 minutes avant la fin du poste s'il reste des points à vérifier.
import { q, getSettings } from '../db/index.js';
import { localDate, localTime, localToIso, addDays, careDate, weekdayIndex, nowIso } from './util.js';
import { listRestraints } from './restraints.js';
import { nutritionOverview } from './nutrition.js';
import { appointmentsBetween, computeTimes } from './agenda.js';
import { notify } from './notify.js';

const MINUTE = 60000;
const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

/** Intervalles [début, fin[ en minutes depuis minuit (découpés si l'horaire passe minuit) */
function ranges(start, end) {
  const a = toMin(start); const b = toMin(end);
  return a < b ? [[a, b]] : [[a, 1440], [0, b]];
}
function overlap(r1, r2) {
  let total = 0;
  for (const [a, b] of r1) for (const [c, d] of r2) total += Math.max(0, Math.min(b, d) - Math.max(a, c));
  return total;
}

/** Créneaux de soins couverts par un poste (au moins une heure en commun) */
export function slotsForShift(shift, settings = getSettings()) {
  if (!shift?.start || !shift?.end) return [];
  const sr = ranges(shift.start, shift.end);
  return Object.entries(settings.slots || {}).filter(([, s]) => overlap(ranges(s.start, s.end), sr) >= 60).map(([k]) => k);
}

/** Bornes d'un poste commencé le jour `date` */
function bounds(def, date) {
  const startsAt = Date.parse(localToIso(date, def.start));
  const endDate = toMin(def.end) <= toMin(def.start) ? addDays(date, 1) : date;
  return { startsAt, endsAt: Date.parse(localToIso(endDate, def.end)) };
}

function describe(def, date, startsAt, endsAt, now, scheduled) {
  return {
    code: def.code, label: def.label, start: def.start, end: def.end, date,
    starts_at: new Date(startsAt).toISOString(),
    ends_at: new Date(endsAt).toISOString(),
    minutes_left: Math.round((endsAt - now.getTime()) / MINUTE),
    scheduled,
  };
}

/**
 * Poste de l'agent d'après le planning (la nuit commencée la veille comprise) : poste en cours,
 * terminé depuis moins de 2 h ou commençant dans l'heure. À défaut de planning, poste théorique
 * en cours (matin, soir ou nuit) ; quand deux postes se chevauchent, celui qui se termine le premier.
 */
export function shiftOf(userId, now = new Date(), settings = getSettings()) {
  const defs = (settings.shifts || []).filter((s) => s.start && s.end && (s.kind || 'travail') === 'travail');
  const today = localDate(now);
  const t = now.getTime();
  const rows = userId ? q.all('SELECT date, shift_code FROM schedule WHERE user_id = ? AND date IN (?, ?)', userId, today, addDays(today, -1)) : [];
  const candidates = [];
  for (const row of rows) {
    const def = defs.find((s) => s.code === row.shift_code);
    if (!def) continue;
    const { startsAt, endsAt } = bounds(def, row.date);
    if (t >= startsAt - 60 * MINUTE && t <= endsAt + 120 * MINUTE) {
      // Priorité au poste en cours, puis au plus proche
      const distance = t < startsAt ? startsAt - t : t > endsAt ? t - endsAt : 0;
      candidates.push({ distance, shift: describe(def, row.date, startsAt, endsAt, now, true) });
    }
  }
  if (candidates.length) return candidates.sort((a, b) => a.distance - b.distance)[0].shift;
  // Planning renseigné pour aujourd'hui (repos, congé, formation ou poste à une autre heure) : pas de poste en cours
  if (rows.some((r) => r.date === today)) return null;
  // Sans planning : postes M, S, N paramétrés
  const theoretical = [];
  for (const code of ['M', 'S', 'N']) {
    const def = defs.find((s) => s.code === code);
    if (!def) continue;
    for (const date of [today, addDays(today, -1)]) {
      const { startsAt, endsAt } = bounds(def, date);
      if (t >= startsAt && t < endsAt) theoretical.push(describe(def, date, startsAt, endsAt, now, false));
    }
  }
  return theoretical.sort((a, b) => a.minutes_left - b.minutes_left)[0] || null;
}

/**
 * Poste choisi par l'agent (planning absent ou inexact) : l'occurrence en cours, sinon la plus proche
 * (terminée depuis peu ou commençant bientôt).
 */
export function shiftByCode(code, now = new Date(), settings = getSettings()) {
  const def = (settings.shifts || []).find((s) => s.code === code && s.start && s.end && (s.kind || 'travail') === 'travail');
  if (!def) return null;
  const today = localDate(now);
  const t = now.getTime();
  const options = [addDays(today, -1), today, addDays(today, 1)].map((date) => {
    const { startsAt, endsAt } = bounds(def, date);
    const distance = t < startsAt ? startsAt - t : t > endsAt ? t - endsAt : 0;
    return { distance, shift: describe(def, date, startsAt, endsAt, now, false) };
  });
  // À distance égale (entre deux postes), on préfère celui qui vient de se terminer
  return options.sort((a, b) => a.distance - b.distance || a.shift.minutes_left - b.shift.minutes_left)[0].shift;
}

/** Postes de travail proposés au choix */
export function workShifts(settings = getSettings()) {
  return (settings.shifts || []).filter((s) => s.start && s.end && (s.kind || 'travail') === 'travail')
    .map((s) => ({ code: s.code, label: s.label, start: s.start, end: s.end }));
}

// Repas principaux et créneau correspondant
const MEAL_SLOT = { petit_dejeuner: 'matin', dejeuner: 'midi', diner: 'soir' };

const residentFields = (r) => ({ id: r.id, first_name: r.first_name, last_name: r.last_name, sex: r.sex, room: r.room });
const byRoom = (a, b) => String(a.room ?? '').localeCompare(String(b.room ?? ''), 'fr', { numeric: true });

/**
 * Check-list de fin de poste pour un agent.
 * @param {{id: number}} user
 * @param {{ sector?: number|null, now?: Date, shiftCode?: string|null }} options  shiftCode : poste choisi par l'agent
 */
export function endOfShift(user, { sector = null, now = new Date(), shiftCode = null } = {}) {
  const settings = getSettings();
  const chosen = shiftCode ? shiftByCode(shiftCode, now, settings) : null;
  const shift = chosen ? { ...chosen, chosen: true } : shiftOf(user.id, now, settings);
  const slots = slotsForShift(shift, settings);
  const day = careDate(settings, now);
  const today = localDate(now);
  const nowMin = toMin(localTime(now));
  const secWhere = sector ? 'AND r.sector_id = ?' : '';
  const sp = sector ? [Number(sector)] : [];

  // 1. Soins des créneaux du poste non validés
  const wd = weekdayIndex(day);
  const tasks = slots.length ? q.all(
    `SELECT ct.id, ct.label, ct.slot, ct.time, ct.days, ct.category, r.id AS rid, r.first_name, r.last_name, r.sex, r.room,
       (SELECT status FROM care_logs l WHERE l.task_id = ct.id AND l.date = ?) AS status
     FROM care_tasks ct JOIN residents r ON r.id = ct.resident_id
     WHERE ct.active = 1 AND r.archived = 0 AND r.status = 'present' AND ct.slot IN (${slots.map(() => '?').join(',')}) ${secWhere}`,
    day, ...slots, ...sp,
  ).filter((t) => t.days[wd] === '1') : [];
  const pending = new Map();
  for (const t of tasks.filter((x) => !x.status)) {
    if (!pending.has(t.rid)) pending.set(t.rid, { resident: residentFields({ ...t, id: t.rid }), tasks: [] });
    pending.get(t.rid).tasks.push({ id: t.id, label: t.label, slot: t.slot, time: t.time, category: t.category });
  }
  // Ordre chronologique depuis le début du poste (la nuit : 23 h 30 avant 0 h 30) ; sans heure : à la fin
  const origin = shift?.start ? toMin(shift.start) : 0;
  const when = (t) => (t.time ? (toMin(t.time) - origin + 1440) % 1440 : 1440);
  for (const x of pending.values()) x.tasks.sort((a, b) => when(a) - when(b));
  const pendingCount = tasks.filter((x) => !x.status).length;
  const care = {
    planned: tasks.length,
    done: tasks.length - pendingCount,
    pending: pendingCount,
    residents: [...pending.values()].sort((a, b) => byRoom(a.resident, b.resident)),
  };

  // 2. Alertes non prises en compte
  const alerts = q.all(
    `SELECT a.*, r.first_name AS resident_first_name, r.last_name AS resident_last_name, r.room AS resident_room, r.sex AS resident_sex
     FROM alerts a LEFT JOIN residents r ON r.id = a.resident_id
     WHERE a.status = 'active' ${sector ? 'AND (r.sector_id = ? OR a.resident_id IS NULL)' : ''}
     ORDER BY CASE a.level WHEN 'critique' THEN 0 WHEN 'attention' THEN 1 ELSE 2 END, a.created_at DESC`, ...sp,
  );

  // 3. Contentions : contrôles ou mobilisations en retard
  const restraints = listRestraints({ sector, now })
    .filter((x) => x.applied && (x.overdue_minutes > 0 || x.release_overdue_minutes > 0))
    .map((x) => ({
      id: x.id, type: x.type, resident_id: x.resident_id, resident_first_name: x.resident_first_name,
      resident_last_name: x.resident_last_name, resident_room: x.resident_room,
      overdue_minutes: x.overdue_minutes, release_overdue_minutes: x.release_overdue_minutes,
    }));

  // 4. Hydratation : part de l'objectif attendue à cette heure (0 % à 7 h, 100 % à 20 h) ;
  //    un résident est signalé sous la moitié de cette part. Sans objet avant 11 h.
  const expected = Math.min(1, Math.max(0, (nowMin - 7 * 60) / (13 * 60)));
  const hydration = expected >= 0.3 ? q.all(
    `SELECT r.id, r.first_name, r.last_name, r.sex, r.room, r.hydration_target_ml AS target,
       COALESCE((SELECT SUM(value) FROM observations o WHERE o.resident_id = r.id AND o.type = 'hydratation' AND o.date = ? AND o.deleted_at IS NULL), 0) AS total
     FROM residents r WHERE r.archived = 0 AND r.status = 'present' ${secWhere}`, today, ...sp,
  ).filter((r) => r.total < r.target * expected * 0.5).sort(byRoom)
    .map((r) => ({ resident: residentFields(r), total: r.total, target: r.target, expected: Math.round(r.target * expected) })) : [];

  // 5. Repas du poste non tracés, pour les résidents en suivi nutritionnel (pesée hebdomadaire ou critère présent)
  const nutrition = nutritionOverview({ sector, today });
  const meals = Object.entries(MEAL_SLOT)
    .filter(([, slot]) => slots.includes(slot) && settings.slots?.[slot] && toMin(settings.slots[slot].start) <= nowMin && day === today)
    .map(([k]) => k);
  const followed = nutrition.residents.filter((x) => x.resident.status === 'present'
    && (x.weighing.frequency === 'hebdomadaire' || x.screening !== 'rien'));
  let mealsMissing = [];
  if (meals.length && followed.length) {
    const ids = followed.map((x) => x.resident.id);
    const traced = new Set(q.all(
      `SELECT resident_id, text_value FROM observations WHERE type = 'repas' AND date = ? AND deleted_at IS NULL
       AND text_value IN (${meals.map(() => '?').join(',')}) AND resident_id IN (${ids.map(() => '?').join(',')})`,
      today, ...meals, ...ids,
    ).map((o) => `${o.resident_id}:${o.text_value}`));
    mealsMissing = followed
      .map((x) => ({ resident: residentFields(x.resident), meals: meals.filter((k) => !traced.has(`${x.resident.id}:${k}`)) }))
      .filter((x) => x.meals.length);
  }

  // 6. Pour information
  const mine = shift
    ? q.get('SELECT COUNT(*) n FROM transmissions WHERE user_id = ? AND deleted_at IS NULL AND created_at >= ?', user.id, shift.starts_at).n
    : null;
  const horizon = now.getTime() + 24 * 3600 * 1000;
  const appointments = appointmentsBetween(today, addDays(today, 1), { sector })
    .filter((a) => a.status === 'prevu')
    .map((a) => ({ ...a, starts_at: computeTimes(a).starts_at }))
    .filter((a) => Date.parse(a.starts_at) > now.getTime() && Date.parse(a.starts_at) <= horizon
      && (Object.keys(a.prep).length || (a.transport && a.transport !== 'aucun')));

  const counts = {
    care: care.pending,
    alerts: alerts.length,
    restraints: restraints.length,
    hydration: hydration.length,
    meals: mealsMissing.reduce((s, x) => s + x.meals.length, 0),
  };
  return {
    now: now.toISOString(),
    today,
    care_date: day,
    sector: sector ? Number(sector) : null,
    shift,
    shifts: workShifts(settings),
    slots,
    care,
    alerts: { count: alerts.length, critical: alerts.filter((a) => a.level === 'critique').length, list: alerts.slice(0, 10) },
    restraints,
    hydration: { expected_pct: Math.round(expected * 100), residents: hydration },
    meals: { keys: meals, residents: mealsMissing },
    weighing: { due: nutrition.kpis.due, weighed: nutrition.kpis.weighed_this_month, residents: nutrition.kpis.residents },
    transmissions: { mine },
    appointments,
    counts,
    remaining: Object.values(counts).reduce((s, n) => s + n, 0),
  };
}

/** Résumé court (notification) : uniquement des nombres, aucune donnée de santé */
export function endOfShiftSummary(c) {
  const parts = [];
  const n = (v, one, many) => `${v} ${v > 1 ? many : one}`;
  if (c.care) parts.push(n(c.care, 'soin non validé', 'soins non validés'));
  if (c.alerts) parts.push(n(c.alerts, 'alerte à prendre en compte', 'alertes à prendre en compte'));
  if (c.restraints) parts.push(n(c.restraints, 'surveillance de contention en retard', 'surveillances de contention en retard'));
  if (c.hydration) parts.push(n(c.hydration, 'hydratation en retard', 'hydratations en retard'));
  if (c.meals) parts.push(n(c.meals, 'repas à tracer', 'repas à tracer'));
  return parts.join(' · ');
}

/** « 14 h 15 », « 7 h » */
const hhmm = (t) => { const [h, m] = t.split(':'); return `${Number(h)} h${m === '00' ? '' : ` ${m}`}`; };

/**
 * Rappel 30 minutes avant la fin du poste (tâche à la minute). Envoyé une seule fois par poste,
 * et seulement s'il reste des points à vérifier.
 * @param {Date} now
 * @param {{ checklist?: typeof endOfShift }} options  checklist : remplaçable dans les tests
 */
export function endOfShiftReminders(now = new Date(), { checklist = endOfShift } = {}) {
  const settings = getSettings();
  const defs = (settings.shifts || []).filter((s) => s.start && s.end && (s.kind || 'travail') === 'travail');
  if (!defs.length) return 0;
  const today = localDate(now);
  const t = now.getTime();
  const rows = q.all(
    `SELECT s.user_id, s.date, s.shift_code, u.sector_id, u.preferences FROM schedule s JOIN users u ON u.id = s.user_id
     WHERE u.active = 1 AND s.date IN (?, ?)
       AND EXISTS (SELECT 1 FROM push_subscriptions p WHERE p.user_id = s.user_id)
       AND NOT EXISTS (SELECT 1 FROM shift_reminders sr WHERE sr.user_id = s.user_id AND sr.date = s.date AND sr.shift_code = s.shift_code)`,
    today, addDays(today, -1),
  );
  let sent = 0;
  for (const row of rows) {
    const def = defs.find((s) => s.code === row.shift_code);
    if (!def) continue;
    const { endsAt } = bounds(def, row.date);
    const left = (endsAt - t) / MINUTE;
    if (left > 30 || left < 15) continue;
    q.run('INSERT OR IGNORE INTO shift_reminders (user_id, date, shift_code, sent_at) VALUES (?, ?, ?, ?)', row.user_id, row.date, row.shift_code, nowIso());
    let sector = row.sector_id || null;
    try { sector = JSON.parse(row.preferences || '{}').default_sector || sector; } catch { /* préférences illisibles */ }
    const check = checklist({ id: row.user_id }, { sector, now });
    if (!check.remaining) continue;
    notify([row.user_id], 'end_of_shift', {
      title: `Fin de poste à ${hhmm(def.end)}`,
      body: `Avant de partir : ${endOfShiftSummary(check.counts)}.`,
      url: '/#/fin-de-poste',
      tag: 'fin-de-poste',
    }, { ttl: 3600, now });
    sent++;
  }
  // Ménage : les rappels de plus de 30 jours ne servent plus
  q.run('DELETE FROM shift_reminders WHERE date < ?', addDays(today, -30));
  return sent;
}
