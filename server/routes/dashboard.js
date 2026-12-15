// Tableau de bord, compteurs (badges), statistiques et recherche globale.
import { Router } from 'express';
import { q, getSettings } from '../db/index.js';
import { requirePerm, can } from '../lib/auth.js';
import { localDate, addDays, weekdayIndex, currentShift, currentSlot, careDate, localToIso, HttpError } from '../lib/util.js';
import { SLOTS } from '../lib/catalog.js';
import { AUTHOR_SQL } from '../lib/helpers.js';
import { appointmentsBetween } from '../lib/agenda.js';
import { listRestraints, restraintPeriodSummary } from '../lib/restraints.js';
import { nutritionOverview } from '../lib/nutrition.js';
import { endOfShift, shiftOf, workShifts } from '../lib/endshift.js';
import { idParam } from '../lib/validate.js';

const router = Router();

function badges(user) {
  const since = new Date(Date.now() - 3 * 86400000).toISOString();
  const transmissions = q.get(
    `SELECT COUNT(*) n FROM transmissions t WHERE t.deleted_at IS NULL AND t.created_at >= ? AND t.user_id != ?
       AND NOT EXISTS (SELECT 1 FROM transmission_reads tr WHERE tr.transmission_id = t.id AND tr.user_id = ?)`,
    since, user.id, user.id,
  ).n;
  const alerts = q.get("SELECT COUNT(*) n FROM alerts WHERE status = 'active'").n;
  const critical = q.get("SELECT COUNT(*) n FROM alerts WHERE status = 'active' AND level = 'critique'").n;
  const announcements = q.get(
    `SELECT COUNT(*) n FROM announcements a WHERE (a.expires_at IS NULL OR a.expires_at >= ?)
       AND NOT EXISTS (SELECT 1 FROM announcement_reads ar WHERE ar.announcement_id = a.id AND ar.user_id = ?)`,
    localDate(), user.id,
  ).n;
  const messages = q.get(
    `SELECT COUNT(*) n FROM messages m JOIN channels c ON c.id = m.channel_id
     WHERE m.deleted_at IS NULL AND m.user_id != ?
       AND (c.kind = 'public' OR EXISTS (SELECT 1 FROM channel_members cm WHERE cm.channel_id = c.id AND cm.user_id = ?))
       AND m.id > COALESCE((SELECT last_read_id FROM channel_reads cr WHERE cr.channel_id = c.id AND cr.user_id = ?), 0)`,
    user.id, user.id, user.id,
  ).n;
  let swaps = q.get("SELECT COUNT(*) n FROM swap_requests WHERE target_user_id = ? AND status = 'en_attente'", user.id).n;
  if (can(user, 'swaps.decide')) swaps += q.get("SELECT COUNT(*) n FROM swap_requests WHERE status = 'acceptee'").n;
  const protocols = q.get(
    `SELECT COUNT(*) n FROM protocols p WHERE p.published = 1
       AND NOT EXISTS (SELECT 1 FROM protocol_acks pa WHERE pa.protocol_id = p.id AND pa.user_id = ? AND pa.version = p.version)`, user.id,
  ).n;
  const incidents = can(user, 'incidents.analyze') ? q.get("SELECT COUNT(*) n FROM incidents WHERE status = 'declare' AND deleted_at IS NULL").n : 0;
  // Contentions qui demandent une action maintenant : surveillance ou mobilisation en retard, prescription échue
  const restraints = can(user, 'restraints.check')
    ? listRestraints().filter((r) => (r.applied && (r.overdue_minutes > 0 || r.release_overdue_minutes > 0)) || r.expired).length
    : 0;
  // Dénutrition : critères HAS réunis sans bilan nutritionnel récent (infirmier(e)s et encadrement)
  const nutrition = can(user, 'nutrition.assess')
    ? nutritionOverview().residents.filter((x) => x.resident.status === 'present' && x.screening === 'criteres_reunis' && !x.assessment_current).length
    : 0;
  return { transmissions, alerts, critical_alerts: critical, announcements, messages, swaps, protocols, incidents, restraints, nutrition };
}

router.get('/badges', (req, res) => res.json(badges(req.user)));

/** Check-list « avant de partir » : ce qu'il reste à faire ou à vérifier sur le poste en cours */
router.get('/end-of-shift', (req, res) => {
  const sector = req.query.sector ? idParam(req.query.sector) : null;
  const code = typeof req.query.shift === 'string' && req.query.shift ? req.query.shift : null;
  if (code && !workShifts().some((s) => s.code === code)) throw new HttpError(400, 'Poste inconnu');
  res.json(endOfShift(req.user, { sector, shiftCode: code }));
});

router.get('/dashboard', (req, res) => {
  const settings = getSettings();
  const today = localDate();
  const careDay = careDate(settings);
  const wd = weekdayIndex(careDay);
  const prefs = (() => { try { return JSON.parse(req.user.preferences || '{}'); } catch { return {}; } })();
  const sector = req.query.sector ? Number(req.query.sector) : (prefs.default_sector || null);
  const secWhere = sector ? 'AND r.sector_id = ?' : '';
  const secParams = sector ? [sector] : [];

  // Soins du jour par créneau
  const tasks = q.all(
    `SELECT ct.id, ct.slot, ct.days, (SELECT status FROM care_logs l WHERE l.task_id = ct.id AND l.date = ?) AS status
     FROM care_tasks ct JOIN residents r ON r.id = ct.resident_id
     WHERE ct.active = 1 AND r.archived = 0 AND r.status = 'present' ${secWhere}`, careDay, ...secParams,
  ).filter((t) => t.days[wd] === '1');
  const careBySlot = Object.fromEntries(Object.keys(SLOTS).map((s) => [s, { planned: 0, done: 0 }]));
  for (const t of tasks) {
    careBySlot[t.slot].planned++;
    if (t.status) careBySlot[t.slot].done++;
  }

  const alerts = q.all(
    `SELECT a.*, r.first_name AS resident_first_name, r.last_name AS resident_last_name, r.room AS resident_room
     FROM alerts a LEFT JOIN residents r ON r.id = a.resident_id
     WHERE a.status != 'resolue' ${sector ? 'AND (r.sector_id = ? OR a.resident_id IS NULL)' : ''}
     ORDER BY CASE a.status WHEN 'active' THEN 0 ELSE 1 END, CASE a.level WHEN 'critique' THEN 0 WHEN 'attention' THEN 1 ELSE 2 END, a.created_at DESC
     LIMIT 8`, ...secParams,
  );
  const alertCounts = Object.fromEntries(q.all(
    `SELECT a.level, COUNT(*) n FROM alerts a LEFT JOIN residents r ON r.id = a.resident_id
     WHERE a.status != 'resolue' ${sector ? 'AND (r.sector_id = ? OR a.resident_id IS NULL)' : ''} GROUP BY a.level`, ...secParams,
  ).map((r) => [r.level, r.n]));

  const transmissions = q.all(
    `SELECT t.id, t.target, t.category, t.priority, t.created_at, t.resident_id, t.data, ${AUTHOR_SQL} AS author,
       r.first_name AS resident_first_name, r.last_name AS resident_last_name, r.room AS resident_room
     FROM transmissions t JOIN users u ON u.id = t.user_id LEFT JOIN residents r ON r.id = t.resident_id
     WHERE t.deleted_at IS NULL AND t.created_at >= ? AND t.user_id != ?
       AND NOT EXISTS (SELECT 1 FROM transmission_reads tr WHERE tr.transmission_id = t.id AND tr.user_id = ?)
       ${sector ? 'AND (r.sector_id = ? OR t.resident_id IS NULL)' : ''}
     ORDER BY CASE t.priority WHEN 'urgente' THEN 0 WHEN 'importante' THEN 1 ELSE 2 END, t.created_at DESC LIMIT 6`,
    new Date(Date.now() - 3 * 86400000).toISOString(), req.user.id, req.user.id, ...secParams,
  );

  const announcements = q.all(
    `SELECT a.id, a.title, a.body, a.priority, a.pinned, a.created_at, ${AUTHOR_SQL} AS author,
       EXISTS (SELECT 1 FROM announcement_reads ar WHERE ar.announcement_id = a.id AND ar.user_id = ?) AS is_read
     FROM announcements a JOIN users u ON u.id = a.author_id
     WHERE a.expires_at IS NULL OR a.expires_at >= ? ORDER BY a.pinned DESC, a.created_at DESC LIMIT 3`, req.user.id, today,
  ).map((a) => ({ ...a, is_read: !!a.is_read, pinned: !!a.pinned }));

  const myShift = q.get('SELECT shift_code, note FROM schedule WHERE user_id = ? AND date = ?', req.user.id, today);
  const nextShifts = q.all(
    "SELECT date, shift_code FROM schedule WHERE user_id = ? AND date > ? AND shift_code NOT IN ('R') ORDER BY date LIMIT 4", req.user.id, today,
  );
  const team = q.all(
    `SELECT sc.shift_code, u.id, u.first_name, u.last_name, u.role FROM schedule sc JOIN users u ON u.id = sc.user_id
     WHERE sc.date = ? AND u.active = 1 AND sc.shift_code IN ('M','S','N','J') ORDER BY sc.shift_code, u.role, u.last_name`, today,
  );

  const watch = q.all(
    `SELECT r.id, r.first_name, r.last_name, r.room, r.fall_risk, r.swallowing_risk, r.pressure_risk, r.wandering_risk,
       (SELECT COUNT(*) FROM alerts a WHERE a.resident_id = r.id AND a.status != 'resolue') AS alerts_count
     FROM residents r WHERE r.archived = 0 AND r.status = 'present' ${secWhere}
       AND (r.fall_risk = 2 OR r.swallowing_risk = 2 OR r.pressure_risk = 2 OR r.wandering_risk = 2
            OR EXISTS (SELECT 1 FROM alerts a WHERE a.resident_id = r.id AND a.status != 'resolue'))
     ORDER BY alerts_count DESC, CAST(r.room AS INTEGER) LIMIT 10`, ...secParams,
  );

  const mmdd = today.slice(5);
  const birthdays = q.all(
    `SELECT r.id, r.first_name, r.last_name, r.room, r.birth_date FROM residents r
     WHERE r.archived = 0 AND r.status = 'present' AND substr(r.birth_date, 6, 5) = ? ${secWhere}`, mmdd, ...secParams,
  );

  const hydration = q.all(
    `SELECT r.id, r.first_name, r.last_name, r.room, r.hydration_target_ml,
       COALESCE((SELECT SUM(value) FROM observations o WHERE o.resident_id = r.id AND o.type = 'hydratation' AND o.date = ? AND o.deleted_at IS NULL), 0) AS total
     FROM residents r WHERE r.archived = 0 AND r.status = 'present' ${secWhere}`, today, ...secParams,
  );

  // Agenda : rendez-vous du jour, et résidents à jeun demain (à transmettre à l'équipe de nuit)
  const agendaToday = appointmentsBetween(today, today, { sector });
  const tomorrow = addDays(today, 1);
  const agendaTomorrow = appointmentsBetween(tomorrow, tomorrow, { sector });

  res.json({
    today, care_date: careDay, sector,
    agenda: {
      today: agendaToday,
      tomorrow_count: agendaTomorrow.length,
      tomorrow_fasting: agendaTomorrow.filter((a) => 'a_jeun' in a.prep),
    },
    restraints: listRestraints({ sector }),
    nutrition: (() => {
      const n = nutritionOverview({ sector });
      return { residents: n.kpis.residents, weighed: n.kpis.weighed_this_month, due: n.kpis.due, criteria: n.kpis.criteria };
    })(),
    current_shift: currentShift(settings),
    shift: shiftOf(req.user.id, new Date(), settings),
    current_slot: currentSlot(settings),
    my_shift: myShift || null,
    next_shifts: nextShifts,
    care_by_slot: careBySlot,
    care_total: { planned: tasks.length, done: tasks.filter((t) => t.status).length },
    alerts, alert_counts: alertCounts,
    transmissions,
    announcements,
    team,
    watch,
    birthdays,
    hydration: {
      residents: hydration.length,
      total_ml: hydration.reduce((s, r) => s + r.total, 0),
      low: hydration.filter((r) => r.total < r.hydration_target_ml * 0.5).length,
    },
    badges: badges(req.user),
  });
});

// GIR → points pour le calcul du GMP (GIR moyen pondéré)
const GIR_POINTS = { 1: 1000, 2: 840, 3: 660, 4: 420, 5: 250, 6: 70 };

router.get('/stats', requirePerm('stats.view'), (req, res) => {
  const days = Math.min(Math.max(Number(req.query.days) || 30, 7), 365);
  const sinceIso = new Date(Date.now() - days * 86400000).toISOString();
  const sinceDate = addDays(localDate(), -days + 1);

  const residents = q.all("SELECT gir, sex, birth_date, sector_id FROM residents WHERE archived = 0 AND status IN ('present','hospitalise','absent')");
  const girCounts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  let girPoints = 0; let girN = 0;
  for (const r of residents) if (r.gir) { girCounts[r.gir]++; girPoints += GIR_POINTS[r.gir]; girN++; }

  const incidentsByType = q.all('SELECT type, COUNT(*) n FROM incidents WHERE deleted_at IS NULL AND occurred_at >= ? GROUP BY type ORDER BY n DESC', sinceIso);
  const fallsByWeek = q.all(
    `SELECT strftime('%Y-%W', occurred_at) AS week, MIN(substr(occurred_at,1,10)) AS first_day, COUNT(*) n FROM incidents
     WHERE type = 'chute' AND deleted_at IS NULL AND occurred_at >= ? GROUP BY week ORDER BY week`, sinceIso,
  );
  const alertsByLevel = q.all('SELECT level, COUNT(*) n FROM alerts WHERE created_at >= ? GROUP BY level', sinceIso);
  const alertsByRule = q.all("SELECT COALESCE(rule_key, source) AS rule, COUNT(*) n FROM alerts WHERE created_at >= ? GROUP BY rule ORDER BY n DESC LIMIT 12", sinceIso);
  // Regroupement par jour local (et non UTC)
  const byDay = new Map();
  for (const t of q.all('SELECT created_at FROM transmissions WHERE deleted_at IS NULL AND created_at >= ?', sinceIso)) {
    const day = localDate(new Date(t.created_at));
    byDay.set(day, (byDay.get(day) || 0) + 1);
  }
  const transmissionsByDay = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, n]) => ({ day, n }));
  const observationsByType = q.all('SELECT type, COUNT(*) n FROM observations WHERE deleted_at IS NULL AND date >= ? GROUP BY type ORDER BY n DESC', sinceDate);
  const wounds = q.get("SELECT COUNT(*) n, SUM(CASE WHEN type = 'escarre' THEN 1 ELSE 0 END) escarres FROM wounds WHERE status = 'ouverte'");
  const activeStaff = q.get("SELECT COUNT(*) n FROM users WHERE active = 1 AND role != 'admin'").n;
  const protocolAck = q.get(
    `SELECT COUNT(*) total, SUM(CASE WHEN EXISTS (SELECT 1 FROM protocol_acks pa WHERE pa.protocol_id = p.id AND pa.user_id = u.id AND pa.version = p.version) THEN 1 ELSE 0 END) acked
     FROM protocols p CROSS JOIN users u WHERE p.published = 1 AND u.active = 1 AND u.role != 'admin'`,
  );
  const quiz = q.get('SELECT COUNT(*) n, AVG(CAST(score AS REAL) / total) avg FROM quiz_results WHERE created_at >= ?', sinceIso);

  res.json({
    days,
    residents: { total: residents.length, gir: girCounts, gmp: girN ? Math.round(girPoints / girN) : null },
    incidents_by_type: incidentsByType,
    falls_by_week: fallsByWeek,
    alerts_by_level: alertsByLevel,
    alerts_by_rule: alertsByRule,
    transmissions_by_day: transmissionsByDay,
    observations_by_type: observationsByType,
    wounds: { open: wounds.n || 0, escarres: wounds.escarres || 0 },
    staff: { active: activeStaff },
    protocols: { rate: protocolAck.total ? Math.round((protocolAck.acked / protocolAck.total) * 100) : null },
    quiz: { attempts: quiz.n, avg_pct: quiz.avg !== null ? Math.round(quiz.avg * 100) : null },
  });
});

router.get('/search', (req, res) => {
  const term = String(req.query.q || '').trim();
  if (term.length < 2) return res.json({ residents: [], protocols: [], users: [] });
  const like = `%${term.slice(0, 50)}%`;
  res.json({
    residents: q.all(
      `SELECT id, first_name, last_name, room, status FROM residents WHERE archived = 0
       AND (last_name LIKE ? OR first_name LIKE ? OR room LIKE ? OR birth_name LIKE ?) ORDER BY last_name LIMIT 10`, like, like, like, like,
    ),
    protocols: q.all('SELECT id, title, category FROM protocols WHERE published = 1 AND (title LIKE ? OR summary LIKE ? OR content LIKE ?) ORDER BY title LIMIT 8', like, like, like),
    users: q.all("SELECT id, first_name, last_name, role FROM users WHERE active = 1 AND (last_name LIKE ? OR first_name LIKE ?) ORDER BY last_name LIMIT 8", like, like),
  });
});

/** Fiche de transmission du poste : tout ce qui s'est passé pendant une journée/poste */
router.get('/handover', (req, res) => {
  const settings = getSettings();
  // Journée de soins : du début du poste du matin au lendemain même heure (la nuit appartient à la veille)
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '') ? req.query.date : careDate(settings);
  const dayStart = settings.slots?.matin?.start || '06:45';
  const b = { from: localToIso(date, dayStart), to: localToIso(addDays(date, 1), dayStart) };
  const sector = req.query.sector ? Number(req.query.sector) : null;
  const secWhere = sector ? 'AND (r.sector_id = ? OR t.resident_id IS NULL)' : '';
  const transmissions = q.all(
    `SELECT t.*, ${AUTHOR_SQL} AS author, r.first_name AS resident_first_name, r.last_name AS resident_last_name, r.room AS resident_room
     FROM transmissions t JOIN users u ON u.id = t.user_id LEFT JOIN residents r ON r.id = t.resident_id
     WHERE t.deleted_at IS NULL AND t.created_at >= ? AND t.created_at < ? ${secWhere}
     ORDER BY CAST(r.room AS INTEGER), t.created_at`, b.from, b.to, ...(sector ? [sector] : []),
  );
  const notDone = q.all(
    `SELECT l.status, l.comment, ct.label, r.first_name, r.last_name, r.room, ${AUTHOR_SQL} AS author
     FROM care_logs l JOIN care_tasks ct ON ct.id = l.task_id JOIN residents r ON r.id = l.resident_id JOIN users u ON u.id = l.user_id
     WHERE l.date = ? AND l.status != 'fait' ${sector ? 'AND r.sector_id = ?' : ''} ORDER BY CAST(r.room AS INTEGER)`, date, ...(sector ? [sector] : []),
  );
  const incidents = q.all(
    `SELECT i.*, r.first_name AS resident_first_name, r.last_name AS resident_last_name, r.room AS resident_room
     FROM incidents i LEFT JOIN residents r ON r.id = i.resident_id
     WHERE i.deleted_at IS NULL AND i.occurred_at >= ? AND i.occurred_at < ? ${sector ? 'AND r.sector_id = ?' : ''}`, b.from, b.to, ...(sector ? [sector] : []),
  );
  const alerts = q.all(
    `SELECT a.*, r.first_name AS resident_first_name, r.last_name AS resident_last_name, r.room AS resident_room
     FROM alerts a LEFT JOIN residents r ON r.id = a.resident_id
     WHERE a.status != 'resolue' ${sector ? 'AND (r.sector_id = ? OR a.resident_id IS NULL)' : ''}
     ORDER BY CASE a.level WHEN 'critique' THEN 0 WHEN 'attention' THEN 1 ELSE 2 END, CAST(r.room AS INTEGER), a.created_at`, ...(sector ? [sector] : []),
  );
  const appointments = appointmentsBetween(date, date, { sector });
  const nextDay = addDays(date, 1);
  const tomorrow = appointmentsBetween(nextDay, nextDay, { sector });
  const restraints = restraintPeriodSummary(b.from, b.to, sector);
  res.json({ date, from: b.from, to: b.to, sector, transmissions, not_done: notDone, incidents, alerts, appointments, tomorrow, restraints });
});

export default router;
