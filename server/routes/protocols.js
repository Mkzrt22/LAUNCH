// Protocoles et fiches techniques, avec attestation de lecture.
import { Router } from 'express';
import { q } from '../db/index.js';
import { requirePerm, can } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { broadcast } from '../lib/events.js';
import { validate, idParam } from '../lib/validate.js';
import { HttpError, nowIso } from '../lib/util.js';
import { AUTHOR_SQL } from '../lib/helpers.js';

const router = Router();

const schema = {
  title: { type: 'string', required: true, max: 160, label: 'Titre' },
  category: { type: 'string', required: true, max: 60, label: 'Catégorie' },
  summary: { type: 'text', nullable: true, max: 600, label: 'Résumé' },
  content: { type: 'text', required: true, max: 60000, label: 'Contenu' },
  published: { type: 'bool', default: true, label: 'Publié' },
};

const slugify = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);

router.get('/', (req, res) => {
  const editor = can(req.user, 'protocols.edit');
  const rows = q.all(
    `SELECT p.id, p.slug, p.title, p.category, p.summary, p.version, p.published, p.updated_at,
       EXISTS (SELECT 1 FROM protocol_acks pa WHERE pa.protocol_id = p.id AND pa.user_id = ? AND pa.version = p.version) AS acked
     FROM protocols p ${editor ? '' : 'WHERE p.published = 1'} ORDER BY p.category, p.title`, req.user.id,
  );
  res.json(rows.map((r) => ({ ...r, acked: !!r.acked, published: !!r.published })));
});

router.get('/:id', (req, res) => {
  const id = idParam(req.params.id);
  const p = q.get(
    `SELECT p.*, (u.first_name || ' ' || u.last_name) AS updated_by_name,
       (SELECT acked_at FROM protocol_acks pa WHERE pa.protocol_id = p.id AND pa.user_id = ? AND pa.version = p.version) AS acked_at
     FROM protocols p LEFT JOIN users u ON u.id = p.updated_by WHERE p.id = ?`, req.user.id, id,
  );
  if (!p || (!p.published && !can(req.user, 'protocols.edit'))) throw new HttpError(404, 'Protocole introuvable');
  res.json({ ...p, published: !!p.published });
});

router.post('/', requirePerm('protocols.edit'), (req, res) => {
  const body = validate(schema, req.body || {});
  let slug = slugify(body.title) || `protocole-${Date.now()}`;
  if (q.get('SELECT id FROM protocols WHERE slug = ?', slug)) slug = `${slug}-${Date.now().toString(36)}`;
  const id = q.insert('protocols', { ...body, slug, version: 1, updated_by: req.user.id, updated_at: nowIso() });
  audit(req, 'create', 'protocol', id, { title: body.title });
  broadcast('protocol', { id });
  res.status(201).json(q.get('SELECT * FROM protocols WHERE id = ?', id));
});

router.patch('/:id', requirePerm('protocols.edit'), (req, res) => {
  const id = idParam(req.params.id);
  const p = q.get('SELECT * FROM protocols WHERE id = ?', id);
  if (!p) throw new HttpError(404, 'Protocole introuvable');
  const body = validate(schema, req.body || {}, { partial: true });
  // Toute modification du contenu crée une nouvelle version (nouvelle attestation de lecture requise)
  const newVersion = body.content !== undefined && body.content !== p.content ? p.version + 1 : p.version;
  q.update('protocols', id, { ...body, version: newVersion, updated_by: req.user.id, updated_at: nowIso() });
  audit(req, 'update', 'protocol', id, { version: newVersion });
  broadcast('protocol', { id });
  res.json(q.get('SELECT * FROM protocols WHERE id = ?', id));
});

router.post('/:id/ack', (req, res) => {
  const id = idParam(req.params.id);
  const p = q.get('SELECT * FROM protocols WHERE id = ? AND published = 1', id);
  if (!p) throw new HttpError(404, 'Protocole introuvable');
  q.run('INSERT OR IGNORE INTO protocol_acks (protocol_id, user_id, version, acked_at) VALUES (?, ?, ?, ?)', id, req.user.id, p.version, nowIso());
  audit(req, 'ack', 'protocol', id, { version: p.version });
  res.json({ ok: true, version: p.version });
});

/** Suivi des attestations de lecture (encadrement) */
router.get('/:id/acks', requirePerm('protocols.acks'), (req, res) => {
  const id = idParam(req.params.id);
  const p = q.get('SELECT * FROM protocols WHERE id = ?', id);
  if (!p) throw new HttpError(404, 'Protocole introuvable');
  res.json({
    version: p.version,
    users: q.all(
      `SELECT u.id, ${AUTHOR_SQL} AS name, u.role, pa.acked_at FROM users u
       LEFT JOIN protocol_acks pa ON pa.user_id = u.id AND pa.protocol_id = ? AND pa.version = ?
       WHERE u.active = 1 AND u.role != 'admin' ORDER BY pa.acked_at IS NULL DESC, u.last_name`, id, p.version,
    ),
  });
});

export default router;
