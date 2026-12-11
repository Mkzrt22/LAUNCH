// Alertes : liste, prise en compte, résolution, signalement manuel.
import { Router } from 'express';
import { q } from '../db/index.js';
import { requirePerm } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { broadcast } from '../lib/events.js';
import { validate, idParam } from '../lib/validate.js';
import { HttpError, nowIso } from '../lib/util.js';
import { raiseAlert } from '../lib/alerts.js';
import { residentOr404 } from '../lib/helpers.js';

const router = Router();

const SELECT = `SELECT a.*, r.first_name AS resident_first_name, r.last_name AS resident_last_name, r.room AS resident_room,
    r.sector_id AS resident_sector_id,
    (cu.first_name || ' ' || cu.last_name) AS created_by_name,
    (au.first_name || ' ' || au.last_name) AS ack_by_name,
    (ru.first_name || ' ' || ru.last_name) AS resolved_by_name
  FROM alerts a
  LEFT JOIN residents r ON r.id = a.resident_id
  LEFT JOIN users cu ON cu.id = a.created_by
  LEFT JOIN users au ON au.id = a.ack_by
  LEFT JOIN users ru ON ru.id = a.resolved_by`;

router.get('/', (req, res) => {
  const where = [];
  const params = [];
  const status = req.query.status || 'open';
  if (status === 'open') where.push("a.status != 'resolue'");
  else if (['active', 'prise_en_compte', 'resolue'].includes(status)) { where.push('a.status = ?'); params.push(status); }
  if (req.query.resident_id) { where.push('a.resident_id = ?'); params.push(Number(req.query.resident_id)); }
  if (req.query.sector) { where.push('r.sector_id = ?'); params.push(Number(req.query.sector)); }
  if (req.query.level) { where.push('a.level = ?'); params.push(String(req.query.level)); }
  const limit = Math.min(Number(req.query.limit) || 200, 500);
  const rows = q.all(
    `${SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY CASE a.status WHEN 'active' THEN 0 WHEN 'prise_en_compte' THEN 1 ELSE 2 END,
              CASE a.level WHEN 'critique' THEN 0 WHEN 'attention' THEN 1 ELSE 2 END, a.created_at DESC
     LIMIT ${limit}`, ...params,
  );
  res.json(rows);
});

router.post('/', requirePerm('alerts.create'), (req, res) => {
  const body = validate({
    resident_id: { type: 'int', nullable: true, min: 1, label: 'Résident' },
    level: { type: 'enum', values: ['info', 'attention', 'critique'], required: true, label: 'Niveau' },
    title: { type: 'string', required: true, max: 160, label: 'Objet' },
    message: { type: 'text', nullable: true, max: 2000, label: 'Message' },
  }, req.body || {});
  if (body.resident_id) residentOr404(body.resident_id);
  const alert = raiseAlert({ ...body, source: 'manuel', created_by: req.user.id });
  audit(req, 'create', 'alert', alert.id, { level: body.level });
  res.status(201).json(alert);
});

router.post('/:id/ack', requirePerm('alerts.ack'), (req, res) => {
  const id = idParam(req.params.id);
  const a = q.get('SELECT * FROM alerts WHERE id = ?', id);
  if (!a) throw new HttpError(404, 'Alerte introuvable');
  if (a.status !== 'active') throw new HttpError(409, 'Cette alerte a déjà été prise en compte');
  q.run("UPDATE alerts SET status = 'prise_en_compte', ack_by = ?, ack_at = ? WHERE id = ?", req.user.id, nowIso(), id);
  audit(req, 'ack', 'alert', id);
  broadcast('alert', { id, resident_id: a.resident_id });
  res.json(q.get(`${SELECT} WHERE a.id = ?`, id));
});

router.post('/:id/resolve', requirePerm('alerts.resolve'), (req, res) => {
  const id = idParam(req.params.id);
  const body = validate({ note: { type: 'text', nullable: true, max: 2000, label: 'Note' } }, req.body || {});
  const a = q.get('SELECT * FROM alerts WHERE id = ?', id);
  if (!a) throw new HttpError(404, 'Alerte introuvable');
  if (a.status === 'resolue') throw new HttpError(409, 'Alerte déjà résolue');
  q.run(
    "UPDATE alerts SET status = 'resolue', resolved_by = ?, resolved_at = ?, note = ?, ack_by = COALESCE(ack_by, ?), ack_at = COALESCE(ack_at, ?) WHERE id = ?",
    req.user.id, nowIso(), body.note, req.user.id, nowIso(), id,
  );
  audit(req, 'resolve', 'alert', id);
  broadcast('alert', { id, resident_id: a.resident_id });
  res.json(q.get(`${SELECT} WHERE a.id = ?`, id));
});

export default router;
