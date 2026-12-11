// Suivi des plaies et escarres.
import { Router } from 'express';
import { q } from '../db/index.js';
import { requirePerm } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { broadcast } from '../lib/events.js';
import { validate, idParam } from '../lib/validate.js';
import { HttpError, nowIso, localDate } from '../lib/util.js';
import { WOUND_TYPES } from '../lib/catalog.js';
import { residentOr404, AUTHOR_SQL } from '../lib/helpers.js';
import { raiseAlert } from '../lib/alerts.js';

const router = Router();

router.get('/', (req, res) => {
  const where = [];
  const params = [];
  if (req.query.resident_id) { where.push('w.resident_id = ?'); params.push(Number(req.query.resident_id)); }
  if (req.query.status) { where.push('w.status = ?'); params.push(String(req.query.status)); }
  const wounds = q.all(
    `SELECT w.*, ${AUTHOR_SQL} AS author, r.first_name AS resident_first_name, r.last_name AS resident_last_name, r.room AS resident_room
     FROM wounds w JOIN users u ON u.id = w.user_id JOIN residents r ON r.id = w.resident_id
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY w.status, w.opened_at DESC`, ...params,
  );
  for (const w of wounds) {
    w.notes = q.all(
      `SELECT n.*, ${AUTHOR_SQL} AS author FROM wound_notes n JOIN users u ON u.id = n.user_id WHERE n.wound_id = ? ORDER BY n.created_at DESC`, w.id,
    );
  }
  res.json(wounds);
});

router.post('/', requirePerm('wounds.write'), (req, res) => {
  const body = validate({
    resident_id: { type: 'int', required: true, min: 1, label: 'Résident' },
    type: { type: 'enum', values: Object.keys(WOUND_TYPES), required: true, label: 'Type' },
    location: { type: 'string', required: true, max: 120, label: 'Localisation' },
    stage: { type: 'int', nullable: true, min: 1, max: 4, label: 'Stade' },
    size: { type: 'string', nullable: true, max: 60, label: 'Taille' },
    description: { type: 'text', nullable: true, max: 2000, label: 'Description' },
    opened_at: { type: 'date', label: 'Date de constat' },
  }, req.body || {});
  const r = residentOr404(body.resident_id);
  const id = q.insert('wounds', { ...body, opened_at: body.opened_at || localDate(), user_id: req.user.id, created_at: nowIso() });
  if (body.type === 'escarre' || body.type === 'rougeur') {
    raiseAlert({
      resident_id: r.id, level: body.type === 'escarre' && (body.stage || 0) >= 2 ? 'critique' : 'attention',
      title: `${WOUND_TYPES[body.type]} signalée : ${body.location}${body.stage ? ` (stade ${body.stage})` : ''}`,
      message: "Informer l'infirmier(e), mettre en place les mesures de prévention (décharge de l'appui, changements de position).",
      source: 'manuel', source_id: id, created_by: req.user.id, rule_key: `wound_${id}`,
    });
  }
  audit(req, 'create', 'wound', id, { resident_id: body.resident_id, type: body.type });
  broadcast('wound', { resident_id: r.id });
  res.status(201).json(q.get('SELECT * FROM wounds WHERE id = ?', id));
});

router.post('/:id/notes', requirePerm('wounds.write'), (req, res) => {
  const id = idParam(req.params.id);
  const w = q.get('SELECT * FROM wounds WHERE id = ?', id);
  if (!w) throw new HttpError(404, 'Plaie introuvable');
  const body = validate({
    note: { type: 'text', required: true, max: 2000, label: 'Observation' },
    stage: { type: 'int', nullable: true, min: 1, max: 4, label: 'Stade' },
    size: { type: 'string', nullable: true, max: 60, label: 'Taille' },
  }, req.body || {});
  const noteId = q.insert('wound_notes', { ...body, wound_id: id, user_id: req.user.id, created_at: nowIso() });
  const upd = {};
  if (body.stage) upd.stage = body.stage;
  if (body.size) upd.size = body.size;
  if (Object.keys(upd).length) q.update('wounds', id, upd);
  audit(req, 'create', 'wound_note', noteId, { wound_id: id });
  broadcast('wound', { resident_id: w.resident_id });
  res.status(201).json(q.get('SELECT * FROM wound_notes WHERE id = ?', noteId));
});

router.patch('/:id', requirePerm('wounds.manage'), (req, res) => {
  const id = idParam(req.params.id);
  const w = q.get('SELECT * FROM wounds WHERE id = ?', id);
  if (!w) throw new HttpError(404, 'Plaie introuvable');
  const body = validate({
    status: { type: 'enum', values: ['ouverte', 'cicatrisee'], label: 'Statut' },
    stage: { type: 'int', nullable: true, min: 1, max: 4, label: 'Stade' },
    size: { type: 'string', nullable: true, max: 60, label: 'Taille' },
    location: { type: 'string', max: 120, label: 'Localisation' },
    description: { type: 'text', nullable: true, max: 2000, label: 'Description' },
  }, req.body || {}, { partial: true });
  if (body.status === 'cicatrisee' && w.status !== 'cicatrisee') body.closed_at = localDate();
  if (body.status === 'ouverte') body.closed_at = null;
  q.update('wounds', id, body);
  if (body.status === 'cicatrisee') {
    q.run("UPDATE alerts SET status = 'resolue', resolved_by = ?, resolved_at = ?, note = 'Plaie cicatrisée' WHERE rule_key = ? AND status != 'resolue'", req.user.id, nowIso(), `wound_${id}`);
  }
  audit(req, 'update', 'wound', id, { fields: Object.keys(body) });
  broadcast('wound', { resident_id: w.resident_id });
  res.json(q.get('SELECT * FROM wounds WHERE id = ?', id));
});

export default router;
