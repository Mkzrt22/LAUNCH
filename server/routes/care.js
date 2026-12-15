// Plan de soins (tâches récurrentes) et validation des soins réalisés ("ma tournée").
import { Router } from 'express';
import { q, getSettings } from '../db/index.js';
import { requirePerm, can } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { broadcast } from '../lib/events.js';
import { validate, idParam, isDate } from '../lib/validate.js';
import { HttpError, nowIso, localDate, addDays, weekdayIndex, parseJson, daysBetween, careDate } from '../lib/util.js';
import { CARE_CATEGORIES, CARE_STATUS, SLOTS } from '../lib/catalog.js';
import { residentOr404, AUTHOR_SQL } from '../lib/helpers.js';
import { appointmentsBetween } from '../lib/agenda.js';
import { listRestraints } from '../lib/restraints.js';

const router = Router();
const SLOT_ORDER = Object.keys(SLOTS);

const taskSchema = {
  resident_id: { type: 'int', required: true, min: 1, label: 'Résident' },
  category: { type: 'enum', values: Object.keys(CARE_CATEGORIES), required: true, label: 'Catégorie' },
  label: { type: 'string', required: true, max: 160, label: 'Intitulé' },
  details: { type: 'text', nullable: true, max: 2000, label: 'Consignes' },
  slot: { type: 'enum', values: SLOT_ORDER, required: true, label: 'Moment' },
  time: { type: 'time', nullable: true, label: 'Heure' },
  days: { type: 'string', pattern: /^[01]{7}$/, default: '1111111', label: 'Jours' },
  active: { type: 'bool', label: 'Active' },
};

const logSchema = {
  task_id: { type: 'int', required: true, min: 1, label: 'Soin' },
  date: { type: 'date', label: 'Date' },
  status: { type: 'enum', values: Object.keys(CARE_STATUS), required: true, label: 'Statut' },
  comment: { type: 'text', nullable: true, max: 1000, label: 'Commentaire' },
  client_uuid: { type: 'string', nullable: true, max: 64, label: 'Identifiant client' },
};

function checkLogDate(user, date) {
  const today = localDate();
  const diff = daysBetween(date, today);
  if (diff < 0) throw new HttpError(400, 'Impossible de valider un soin dans le futur');
  const maxBack = can(user, 'care.plan') ? 7 : 2;
  if (diff > maxBack) throw new HttpError(400, `Validation rétroactive limitée à ${maxBack} jours`);
}

// ── Vue du jour ───────────────────────────────────────────────────────
router.get('/day', (req, res) => {
  const date = isDate(req.query.date) ? req.query.date : careDate(getSettings());
  const wd = weekdayIndex(date);
  const where = ["r.archived = 0", "r.status = 'present'", 'ct.active = 1'];
  const params = [];
  if (req.query.sector) { where.push('r.sector_id = ?'); params.push(Number(req.query.sector)); }
  if (req.query.resident_id) { where.push('r.id = ?'); params.push(Number(req.query.resident_id)); }
  if (req.query.slot && SLOT_ORDER.includes(req.query.slot)) { where.push('ct.slot = ?'); params.push(req.query.slot); }

  const rows = q.all(
    `SELECT ct.*, r.first_name, r.last_name, r.room, r.sector_id, r.mobility, r.transfer_aid, r.texture,
            r.hydration_texture, r.fall_risk, r.swallowing_risk, r.pressure_risk, r.wandering_risk, r.cognitive,
            r.continence, r.allergies, r.devices,
            l.id AS log_id, l.status AS log_status, l.comment AS log_comment, l.done_at AS log_done_at,
            l.user_id AS log_user_id, (u.first_name || ' ' || u.last_name) AS log_author
     FROM care_tasks ct
     JOIN residents r ON r.id = ct.resident_id
     LEFT JOIN care_logs l ON l.task_id = ct.id AND l.date = ?
     LEFT JOIN users u ON u.id = l.user_id
     WHERE ${where.join(' AND ')}
     ORDER BY CAST(r.room AS INTEGER), r.room, r.last_name`,
    date, ...params,
  ).filter((t) => t.days[wd] === '1');

  const byResident = new Map();
  let done = 0;
  for (const t of rows) {
    if (!byResident.has(t.resident_id)) {
      byResident.set(t.resident_id, {
        resident: {
          id: t.resident_id, first_name: t.first_name, last_name: t.last_name, room: t.room, sector_id: t.sector_id,
          mobility: t.mobility, transfer_aid: t.transfer_aid, texture: t.texture, hydration_texture: t.hydration_texture,
          fall_risk: t.fall_risk, swallowing_risk: t.swallowing_risk, pressure_risk: t.pressure_risk,
          wandering_risk: t.wandering_risk, cognitive: t.cognitive, continence: t.continence,
          allergies: t.allergies, devices: parseJson(t.devices, []),
        },
        tasks: [],
      });
    }
    if (t.log_id) done++;
    byResident.get(t.resident_id).tasks.push({
      id: t.id, category: t.category, label: t.label, details: t.details, slot: t.slot, time: t.time,
      log: t.log_id ? { id: t.log_id, status: t.log_status, comment: t.log_comment, done_at: t.log_done_at, user_id: t.log_user_id, author: t.log_author } : null,
    });
  }
  const residents = [...byResident.values()];
  for (const g of residents) {
    g.tasks.sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot) || String(a.time || '99').localeCompare(String(b.time || '99')));
  }
  // Rendez-vous du jour : signalés sur la carte du résident (départ, à jeun)
  // La nuit, la journée de soins est celle de la veille : on y ajoute les rendez-vous du matin qui vient (à jeun…)
  const until = date === careDate(getSettings()) && localDate() > date ? localDate() : date;
  const appts = appointmentsBetween(date, until, { sector: req.query.sector ? Number(req.query.sector) : null });
  for (const g of residents) {
    g.appointments = appts.filter((a) => a.resident_id === g.resident.id).map((a) => ({
      id: a.id, kind: a.kind, title: a.title, time: a.time, departure_time: a.departure_time, status: a.status,
      fasting: 'a_jeun' in a.prep, date: a.date, end_date: a.end_date,
    }));
  }
  // Contentions en cours : état de la surveillance sur la carte du résident
  const restraints = listRestraints({ sector: req.query.sector ? Number(req.query.sector) : null });
  for (const g of residents) {
    g.restraints = restraints.filter((x) => x.resident_id === g.resident.id).map((x) => ({
      id: x.id, type: x.type, applied: x.applied, due_at: x.due_at, overdue_minutes: x.overdue_minutes,
      release_overdue_minutes: x.release_overdue_minutes, expired: x.expired,
    }));
  }
  res.json({ date, residents, stats: { planned: rows.length, done } });
});

// ── Plan de soins ─────────────────────────────────────────────────────
router.get('/tasks', (req, res) => {
  const residentId = idParam(req.query.resident_id, 'Résident');
  residentOr404(residentId);
  const rows = q.all(
    `SELECT ct.*, (u.first_name || ' ' || u.last_name) AS author FROM care_tasks ct LEFT JOIN users u ON u.id = ct.created_by
     WHERE ct.resident_id = ? ORDER BY ct.active DESC, ct.slot, ct.time`, residentId,
  );
  rows.sort((a, b) => b.active - a.active || SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot) || String(a.time || '').localeCompare(String(b.time || '')));
  res.json(rows.map((t) => ({ ...t, active: !!t.active })));
});

router.post('/tasks', requirePerm('care.plan'), (req, res) => {
  const body = validate(taskSchema, req.body || {});
  residentOr404(body.resident_id);
  const now = nowIso();
  const id = q.insert('care_tasks', { ...body, active: body.active === false ? 0 : 1, created_by: req.user.id, created_at: now, updated_at: now });
  audit(req, 'create', 'care_task', id, { resident_id: body.resident_id, label: body.label });
  broadcast('care', { resident_id: body.resident_id });
  res.status(201).json(q.get('SELECT * FROM care_tasks WHERE id = ?', id));
});

router.patch('/tasks/:id', requirePerm('care.plan'), (req, res) => {
  const id = idParam(req.params.id);
  const task = q.get('SELECT * FROM care_tasks WHERE id = ?', id);
  if (!task) throw new HttpError(404, 'Soin introuvable');
  const { resident_id, ...schema } = taskSchema; // le résident ne change pas
  const body = validate(schema, req.body || {}, { partial: true });
  q.update('care_tasks', id, { ...body, updated_at: nowIso() });
  audit(req, 'update', 'care_task', id, { fields: Object.keys(body) });
  broadcast('care', { resident_id: task.resident_id });
  res.json(q.get('SELECT * FROM care_tasks WHERE id = ?', id));
});

router.delete('/tasks/:id', requirePerm('care.plan'), (req, res) => {
  const id = idParam(req.params.id);
  const task = q.get('SELECT * FROM care_tasks WHERE id = ?', id);
  if (!task) throw new HttpError(404, 'Soin introuvable');
  // Désactivation (l'historique des validations est conservé)
  q.run('UPDATE care_tasks SET active = 0, updated_at = ? WHERE id = ?', nowIso(), id);
  audit(req, 'deactivate', 'care_task', id);
  broadcast('care', { resident_id: task.resident_id });
  res.json({ ok: true });
});

// ── Validation des soins ──────────────────────────────────────────────
function upsertLog(req, body) {
  const date = body.date || careDate(getSettings());
  checkLogDate(req.user, date);
  if (body.client_uuid) {
    const dup = q.get('SELECT * FROM care_logs WHERE client_uuid = ?', body.client_uuid);
    if (dup) return dup; // rejeu hors ligne déjà traité
  }
  const task = q.get('SELECT * FROM care_tasks WHERE id = ?', body.task_id);
  if (!task) throw new HttpError(404, 'Soin introuvable');
  if ((body.status === 'refuse' || body.status === 'non_fait') && !body.comment) {
    // Un commentaire est fortement recommandé, mais on ne bloque pas la saisie
  }
  const now = nowIso();
  q.run(
    `INSERT INTO care_logs (task_id, resident_id, date, status, comment, user_id, done_at, client_uuid)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(task_id, date) DO UPDATE SET status = excluded.status, comment = excluded.comment,
       user_id = excluded.user_id, done_at = excluded.done_at`,
    task.id, task.resident_id, date, body.status, body.comment || null, req.user.id, now, body.client_uuid || null,
  );
  const log = q.get('SELECT * FROM care_logs WHERE task_id = ? AND date = ?', task.id, date);
  audit(req, 'validate', 'care_log', log.id, { task_id: task.id, status: body.status, date });
  return log;
}

router.post('/logs', requirePerm('care.validate'), (req, res) => {
  const body = validate(logSchema, req.body || {});
  const log = upsertLog(req, body);
  broadcast('care', { resident_id: log.resident_id, date: log.date });
  res.status(201).json(log);
});

router.post('/logs/bulk', requirePerm('care.validate'), (req, res) => {
  const body = validate({
    date: { type: 'date', label: 'Date' },
    items: { type: 'array', required: true, min: 1, max: 200, label: 'Soins' },
  }, req.body || {});
  const results = q.tx(() => body.items.map((it) => upsertLog(req, validate(logSchema, { ...it, date: body.date || it.date }))));
  const residents = [...new Set(results.map((r) => r.resident_id))];
  broadcast('care', { residents });
  res.status(201).json(results);
});

router.delete('/logs/:id', requirePerm('care.validate'), (req, res) => {
  const id = idParam(req.params.id);
  const log = q.get('SELECT * FROM care_logs WHERE id = ?', id);
  if (!log) throw new HttpError(404, 'Validation introuvable');
  if (log.user_id !== req.user.id && !can(req.user, 'care.plan')) {
    throw new HttpError(403, 'Seul son auteur ou un(e) infirmier(e) peut annuler cette validation');
  }
  if (log.date < addDays(localDate(), -1) && !can(req.user, 'care.plan')) {
    throw new HttpError(403, 'Cette validation est trop ancienne pour être annulée');
  }
  q.run('DELETE FROM care_logs WHERE id = ?', id);
  audit(req, 'cancel', 'care_log', id, { task_id: log.task_id, date: log.date, status: log.status });
  broadcast('care', { resident_id: log.resident_id, date: log.date });
  res.json({ ok: true });
});

// ── Historique d'un soin / d'un résident ─────────────────────────────
router.get('/history', (req, res) => {
  const residentId = idParam(req.query.resident_id, 'Résident');
  const days = Math.min(Math.max(Number(req.query.days) || 7, 1), 60);
  const from = addDays(localDate(), -days + 1);
  const rows = q.all(
    `SELECT l.*, ct.label, ct.category, ct.slot, ${AUTHOR_SQL} AS author FROM care_logs l
     JOIN care_tasks ct ON ct.id = l.task_id JOIN users u ON u.id = l.user_id
     WHERE l.resident_id = ? AND l.date >= ? ORDER BY l.date DESC, l.done_at DESC`, residentId, from,
  );
  res.json(rows);
});

// ── Statistiques de réalisation (encadrement) ───────────────────────
router.get('/stats', requirePerm('stats.view'), (req, res) => {
  const to = isDate(req.query.to) ? req.query.to : localDate();
  const from = isDate(req.query.from) ? req.query.from : addDays(to, -13);
  if (daysBetween(from, to) > 92 || daysBetween(from, to) < 0) throw new HttpError(400, 'Période invalide (92 jours maximum)');
  const sector = req.query.sector ? Number(req.query.sector) : null;
  const tasks = q.all(
    `SELECT ct.id, ct.category, ct.days, ct.created_at, r.sector_id FROM care_tasks ct JOIN residents r ON r.id = ct.resident_id
     WHERE ct.active = 1 AND r.archived = 0 AND r.status = 'present' ${sector ? 'AND r.sector_id = ?' : ''}`,
    ...(sector ? [sector] : []),
  );
  const logs = q.all(
    `SELECT l.task_id, l.date, l.status, ct.category FROM care_logs l JOIN care_tasks ct ON ct.id = l.task_id
     JOIN residents r ON r.id = l.resident_id WHERE l.date BETWEEN ? AND ? ${sector ? 'AND r.sector_id = ?' : ''}`,
    from, to, ...(sector ? [sector] : []),
  );
  const logKey = new Map(logs.map((l) => [`${l.task_id}|${l.date}`, l]));
  const days = [];
  const byCategory = {};
  const byStatus = Object.fromEntries(Object.keys(CARE_STATUS).map((k) => [k, 0]));
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const wd = weekdayIndex(d);
    let planned = 0; let done = 0;
    for (const t of tasks) {
      if (t.days[wd] !== '1' || t.created_at.slice(0, 10) > d) continue;
      planned++;
      const l = logKey.get(`${t.id}|${d}`);
      byCategory[t.category] ??= { planned: 0, done: 0 };
      byCategory[t.category].planned++;
      if (l) {
        done++;
        byCategory[t.category].done++;
        byStatus[l.status]++;
      }
    }
    days.push({ date: d, planned, done, rate: planned ? Math.round((done / planned) * 100) : null });
  }
  res.json({ from, to, days, by_category: byCategory, by_status: byStatus });
});

export default router;
