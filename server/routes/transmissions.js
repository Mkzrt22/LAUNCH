// Transmissions ciblées (méthode DAR : Données – Actions – Résultats).
import { Router } from 'express';
import { q, getSettings } from '../db/index.js';
import { requirePerm, can } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { broadcast } from '../lib/events.js';
import { validate, idParam, isDate } from '../lib/validate.js';
import { HttpError, nowIso, currentShift, dayBoundsIso, localDate, addDays } from '../lib/util.js';
import { TRANSMISSION_CATEGORIES, PRIORITIES } from '../lib/catalog.js';
import { residentOr404, AUTHOR_SQL } from '../lib/helpers.js';
import { raiseAlert } from '../lib/alerts.js';

const router = Router();

const schema = {
  resident_id: { type: 'int', nullable: true, min: 1, label: 'Résident' },
  category: { type: 'enum', values: Object.keys(TRANSMISSION_CATEGORIES), required: true, label: 'Catégorie' },
  target: { type: 'string', required: true, max: 160, label: 'Cible' },
  data: { type: 'text', nullable: true, max: 4000, label: 'Données' },
  action: { type: 'text', nullable: true, max: 4000, label: 'Actions' },
  result: { type: 'text', nullable: true, max: 4000, label: 'Résultats' },
  priority: { type: 'enum', values: Object.keys(PRIORITIES), default: 'normale', label: 'Priorité' },
  client_uuid: { type: 'string', nullable: true, max: 64 },
};

const SELECT = `SELECT t.*, ${AUTHOR_SQL} AS author, u.role AS author_role,
    r.first_name AS resident_first_name, r.last_name AS resident_last_name, r.room AS resident_room, r.sector_id AS resident_sector_id,
    EXISTS (SELECT 1 FROM transmission_reads tr WHERE tr.transmission_id = t.id AND tr.user_id = ?) AS is_read,
    (SELECT COUNT(*) FROM transmission_reads tr2 WHERE tr2.transmission_id = t.id) AS read_count
  FROM transmissions t
  JOIN users u ON u.id = t.user_id
  LEFT JOIN residents r ON r.id = t.resident_id`;

const fmt = (t) => ({ ...t, is_read: !!t.is_read });

router.get('/', (req, res) => {
  const where = ['t.deleted_at IS NULL'];
  const params = [req.user.id];
  if (req.query.resident_id) { where.push('t.resident_id = ?'); params.push(Number(req.query.resident_id)); }
  if (req.query.general === '1') where.push('t.resident_id IS NULL');
  if (req.query.sector) { where.push('(r.sector_id = ? OR t.resident_id IS NULL)'); params.push(Number(req.query.sector)); }
  if (req.query.category && TRANSMISSION_CATEGORIES[req.query.category]) { where.push('t.category = ?'); params.push(req.query.category); }
  if (req.query.priority && PRIORITIES[req.query.priority]) { where.push('t.priority = ?'); params.push(req.query.priority); }
  if (req.query.author) { where.push('t.user_id = ?'); params.push(Number(req.query.author)); }
  if (req.query.unread === '1') {
    where.push('NOT EXISTS (SELECT 1 FROM transmission_reads tr WHERE tr.transmission_id = t.id AND tr.user_id = ?)');
    params.push(req.query.unread === '1' ? req.user.id : 0);
    where.push('t.user_id != ?'); params.push(req.user.id);
  }
  if (isDate(req.query.date)) {
    const b = dayBoundsIso(req.query.date);
    where.push('t.created_at >= ? AND t.created_at < ?'); params.push(b.from, b.to);
  } else if (req.query.since) {
    where.push('t.created_at >= ?'); params.push(new Date(Date.parse(req.query.since) || 0).toISOString());
  } else if (!req.query.resident_id) {
    // Par défaut : les 3 derniers jours
    where.push('t.created_at >= ?'); params.push(dayBoundsIso(addDays(localDate(), -2)).from);
  }
  if (req.query.q) {
    const term = `%${String(req.query.q).slice(0, 60)}%`;
    where.push('(t.target LIKE ? OR t.data LIKE ? OR t.action LIKE ? OR t.result LIKE ?)');
    params.push(term, term, term, term);
  }
  if (req.query.before) { where.push('t.id < ?'); params.push(Number(req.query.before)); }
  const limit = Math.min(Number(req.query.limit) || 100, 300);
  const rows = q.all(`${SELECT} WHERE ${where.join(' AND ')} ORDER BY t.created_at DESC, t.id DESC LIMIT ${limit}`, ...params);
  res.json(rows.map(fmt));
});

router.get('/:id', (req, res) => {
  const id = idParam(req.params.id);
  const t = q.get(`${SELECT} WHERE t.id = ? AND t.deleted_at IS NULL`, req.user.id, id);
  if (!t) throw new HttpError(404, 'Transmission introuvable');
  const readers = q.all(
    `SELECT tr.read_at, ${AUTHOR_SQL} AS name, u.role FROM transmission_reads tr JOIN users u ON u.id = tr.user_id
     WHERE tr.transmission_id = ? ORDER BY tr.read_at`, id,
  );
  res.json({ ...fmt(t), readers });
});

router.post('/', requirePerm('transmissions.write'), (req, res) => {
  const body = validate(schema, req.body || {});
  if (!body.data && !body.action && !body.result) throw new HttpError(400, 'Renseignez au moins les Données, les Actions ou les Résultats');
  if (body.client_uuid) {
    const dup = q.get('SELECT id FROM transmissions WHERE client_uuid = ?', body.client_uuid);
    if (dup) return res.status(200).json(fmt(q.get(`${SELECT} WHERE t.id = ?`, req.user.id, dup.id)));
  }
  let resident = null;
  if (body.resident_id) resident = residentOr404(body.resident_id);
  const id = q.tx(() => {
    const newId = q.insert('transmissions', {
      ...body, user_id: req.user.id, shift: currentShift(getSettings()), created_at: nowIso(),
    });
    // L'auteur a forcément "lu" sa transmission
    q.run('INSERT INTO transmission_reads (transmission_id, user_id, read_at) VALUES (?, ?, ?)', newId, req.user.id, nowIso());
    if (body.priority === 'urgente' && resident) {
      raiseAlert({
        resident_id: resident.id, level: 'critique', title: `Transmission urgente : ${body.target}`,
        message: body.data || body.action || null, source: 'manuel', source_id: newId, created_by: req.user.id,
      });
    }
    return newId;
  });
  audit(req, 'create', 'transmission', id, { resident_id: body.resident_id, priority: body.priority });
  broadcast('transmission', { id, resident_id: body.resident_id, priority: body.priority, author_id: req.user.id });
  res.status(201).json(fmt(q.get(`${SELECT} WHERE t.id = ?`, req.user.id, id)));
});

router.patch('/:id', requirePerm('transmissions.write'), (req, res) => {
  const id = idParam(req.params.id);
  const t = q.get('SELECT * FROM transmissions WHERE id = ? AND deleted_at IS NULL', id);
  if (!t) throw new HttpError(404, 'Transmission introuvable');
  const hours = getSettings().security.transmission_edit_hours ?? 24;
  const isAuthor = t.user_id === req.user.id;
  if (!can(req.user, 'transmissions.moderate')) {
    if (!isAuthor) throw new HttpError(403, "Vous ne pouvez modifier que vos propres transmissions");
    if (Date.now() - Date.parse(t.created_at) > hours * 3600000) throw new HttpError(403, `Modification possible pendant ${hours} h seulement. Rédigez une nouvelle transmission.`);
  }
  const { resident_id, client_uuid, ...editable } = schema;
  const body = validate(editable, req.body || {}, { partial: true });
  q.update('transmissions', id, { ...body, edited_at: nowIso() });
  audit(req, 'update', 'transmission', id, { fields: Object.keys(body), previous: { target: t.target, data: t.data, action: t.action, result: t.result } });
  broadcast('transmission', { id, resident_id: t.resident_id, edited: true });
  res.json(fmt(q.get(`${SELECT} WHERE t.id = ?`, req.user.id, id)));
});

router.delete('/:id', requirePerm('transmissions.write'), (req, res) => {
  const id = idParam(req.params.id);
  const t = q.get('SELECT * FROM transmissions WHERE id = ? AND deleted_at IS NULL', id);
  if (!t) throw new HttpError(404, 'Transmission introuvable');
  const isAuthor = t.user_id === req.user.id;
  if (!can(req.user, 'transmissions.moderate') && !(isAuthor && Date.now() - Date.parse(t.created_at) < 3600000)) {
    throw new HttpError(403, "Suppression possible par l'auteur dans l'heure, ou par l'encadrement");
  }
  // Suppression logique : la transmission reste dans la base pour la traçabilité
  q.run('UPDATE transmissions SET deleted_at = ?, deleted_by = ? WHERE id = ?', nowIso(), req.user.id, id);
  audit(req, 'delete', 'transmission', id, { target: t.target });
  broadcast('transmission', { id, deleted: true });
  res.json({ ok: true });
});

router.post('/read', (req, res) => {
  const body = validate({ ids: { type: 'array', required: true, max: 500, of: { type: 'int', min: 1 } } }, req.body || {});
  const now = nowIso();
  q.tx(() => {
    for (const id of body.ids) q.run('INSERT OR IGNORE INTO transmission_reads (transmission_id, user_id, read_at) SELECT id, ?, ? FROM transmissions WHERE id = ?', req.user.id, now, id);
  });
  res.json({ ok: true });
});

router.post('/read-all', (req, res) => {
  const where = ['t.deleted_at IS NULL', 't.created_at >= ?'];
  const params = [new Date(Date.now() - 7 * 86400000).toISOString()];
  if (req.body?.resident_id) { where.push('t.resident_id = ?'); params.push(Number(req.body.resident_id)); }
  const r = q.run(
    `INSERT OR IGNORE INTO transmission_reads (transmission_id, user_id, read_at)
     SELECT t.id, ?, ? FROM transmissions t WHERE ${where.join(' AND ')}`,
    req.user.id, nowIso(), ...params,
  );
  res.json({ ok: true, marked: r.changes });
});

export default router;
