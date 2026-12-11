// Événements indésirables : déclaration (chute, fausse route…), analyse par l'encadrement.
import { Router } from 'express';
import { q } from '../db/index.js';
import { requirePerm, can } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { broadcast } from '../lib/events.js';
import { validate, idParam } from '../lib/validate.js';
import { HttpError, nowIso } from '../lib/util.js';
import { INCIDENT_TYPES, INCIDENT_SEVERITY, INCIDENT_STATUS } from '../lib/catalog.js';
import { residentOr404, AUTHOR_SQL } from '../lib/helpers.js';
import { raiseAlert, runPeriodicChecks } from '../lib/alerts.js';

const router = Router();

const schema = {
  resident_id: { type: 'int', nullable: true, min: 1, label: 'Résident' },
  type: { type: 'enum', values: Object.keys(INCIDENT_TYPES), required: true, label: 'Type' },
  occurred_at: { type: 'datetime', required: true, label: 'Date et heure' },
  location: { type: 'string', nullable: true, max: 160, label: 'Lieu' },
  description: { type: 'text', required: true, max: 4000, label: 'Description' },
  circumstances: { type: 'text', nullable: true, max: 4000, label: 'Circonstances' },
  consequences: { type: 'text', nullable: true, max: 4000, label: 'Conséquences' },
  injuries: { type: 'text', nullable: true, max: 2000, label: 'Blessures constatées' },
  witness: { type: 'string', nullable: true, max: 200, label: 'Témoin(s)' },
  actions_taken: { type: 'text', nullable: true, max: 4000, label: 'Mesures immédiates' },
  severity: { type: 'enum', values: Object.keys(INCIDENT_SEVERITY), default: 'mineure', label: 'Gravité' },
  nurse_informed: { type: 'bool', default: false, label: 'Infirmier(e) prévenu(e)' },
  doctor_informed: { type: 'bool', default: false, label: 'Médecin prévenu' },
  family_informed: { type: 'bool', default: false, label: 'Famille prévenue' },
  client_uuid: { type: 'string', nullable: true, max: 64 },
};

const SELECT = `SELECT i.*, ${AUTHOR_SQL} AS author, r.first_name AS resident_first_name, r.last_name AS resident_last_name,
    r.room AS resident_room, (an.first_name || ' ' || an.last_name) AS analyzed_by_name
  FROM incidents i JOIN users u ON u.id = i.user_id
  LEFT JOIN residents r ON r.id = i.resident_id
  LEFT JOIN users an ON an.id = i.analyzed_by`;

router.get('/', (req, res) => {
  const where = ['i.deleted_at IS NULL'];
  const params = [];
  if (req.query.resident_id) { where.push('i.resident_id = ?'); params.push(Number(req.query.resident_id)); }
  if (req.query.type && INCIDENT_TYPES[req.query.type]) { where.push('i.type = ?'); params.push(req.query.type); }
  if (req.query.status && INCIDENT_STATUS[req.query.status]) { where.push('i.status = ?'); params.push(req.query.status); }
  if (req.query.sector) { where.push('r.sector_id = ?'); params.push(Number(req.query.sector)); }
  const days = Math.min(Number(req.query.days) || 90, 730);
  where.push('i.occurred_at >= ?'); params.push(new Date(Date.now() - days * 86400000).toISOString());
  res.json(q.all(`${SELECT} WHERE ${where.join(' AND ')} ORDER BY i.occurred_at DESC LIMIT 500`, ...params));
});

router.get('/:id', (req, res) => {
  const id = idParam(req.params.id);
  const i = q.get(`${SELECT} WHERE i.id = ? AND i.deleted_at IS NULL`, id);
  if (!i) throw new HttpError(404, 'Déclaration introuvable');
  res.json(i);
});

router.post('/', requirePerm('incidents.write'), (req, res) => {
  const body = validate(schema, req.body || {});
  if (body.client_uuid) {
    const dup = q.get('SELECT id FROM incidents WHERE client_uuid = ?', body.client_uuid);
    if (dup) return res.json(q.get(`${SELECT} WHERE i.id = ?`, dup.id));
  }
  if (Date.parse(body.occurred_at) > Date.now() + 10 * 60000) throw new HttpError(400, "La date de l'événement ne peut pas être dans le futur");
  let resident = null;
  if (body.resident_id) resident = residentOr404(body.resident_id);
  const now = nowIso();
  const id = q.insert('incidents', { ...body, user_id: req.user.id, created_at: now, updated_at: now });
  if (resident) {
    const label = INCIDENT_TYPES[body.type];
    raiseAlert({
      resident_id: resident.id,
      level: body.severity === 'grave' ? 'critique' : 'attention',
      title: `${label} déclarée`,
      message: body.description.slice(0, 300),
      source: 'manuel', source_id: id, created_by: req.user.id,
      rule_key: `incident_${id}`,
    });
    if (body.type === 'chute') runPeriodicChecks();
  }
  audit(req, 'create', 'incident', id, { type: body.type, severity: body.severity, resident_id: body.resident_id });
  broadcast('incident', { id, resident_id: body.resident_id, type: body.type });
  res.status(201).json(q.get(`${SELECT} WHERE i.id = ?`, id));
});

router.patch('/:id', (req, res) => {
  const id = idParam(req.params.id);
  const inc = q.get('SELECT * FROM incidents WHERE id = ? AND deleted_at IS NULL', id);
  if (!inc) throw new HttpError(404, 'Déclaration introuvable');
  const isManager = can(req.user, 'incidents.analyze');
  let body;
  if (isManager) {
    const { resident_id, client_uuid, ...editable } = schema;
    body = validate({
      ...editable,
      status: { type: 'enum', values: Object.keys(INCIDENT_STATUS), label: 'Statut' },
      analysis: { type: 'text', nullable: true, max: 6000, label: 'Analyse' },
      corrective_actions: { type: 'text', nullable: true, max: 6000, label: 'Actions correctives' },
    }, req.body || {}, { partial: true });
    if (body.analysis !== undefined || body.corrective_actions !== undefined || body.status) body.analyzed_by = req.user.id;
  } else {
    // L'auteur peut compléter sa déclaration tant qu'elle n'est pas analysée
    if (inc.user_id !== req.user.id || inc.status !== 'declare') throw new HttpError(403, 'Seul son auteur peut compléter cette déclaration avant analyse');
    body = validate({
      consequences: schema.consequences, injuries: schema.injuries, actions_taken: schema.actions_taken,
      nurse_informed: schema.nurse_informed, doctor_informed: schema.doctor_informed, family_informed: schema.family_informed,
      circumstances: schema.circumstances, witness: schema.witness,
    }, req.body || {}, { partial: true });
  }
  q.update('incidents', id, { ...body, updated_at: nowIso() });
  audit(req, 'update', 'incident', id, { fields: Object.keys(body) });
  broadcast('incident', { id });
  res.json(q.get(`${SELECT} WHERE i.id = ?`, id));
});

export default router;
