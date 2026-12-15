// Contentions physiques : prescription, pose et retrait, surveillance programmée, réévaluation, arrêt.
// Chaque étape est tracée (restraint_events + journal d'audit) : c'est le registre de l'établissement.
import { Router } from 'express';
import { q } from '../db/index.js';
import { requirePerm } from '../lib/auth.js';
import { audit, diffFields } from '../lib/audit.js';
import { validate, idParam } from '../lib/validate.js';
import { HttpError, nowIso, parseJson } from '../lib/util.js';
import { RESTRAINT_TYPES, RESTRAINT_PERIODS, RESTRAINT_CHECK_ITEMS } from '../lib/catalog.js';
import { residentOr404 } from '../lib/helpers.js';
import { broadcast } from '../lib/events.js';
import { raiseAlert } from '../lib/alerts.js';
import {
  listRestraints, getRestraint, logEvent, resolveRestraintAlerts, checkProblems, anomalyRuleKey, restraintLabel,
} from '../lib/restraints.js';

const router = Router();
const HOUR = 3600 * 1000;

const schema = {
  resident_id: { type: 'int', required: true, min: 1, label: 'Résident' },
  type: { type: 'enum', values: Object.keys(RESTRAINT_TYPES), required: true, label: 'Dispositif' },
  details: { type: 'string', nullable: true, max: 300, label: 'Précisions sur le dispositif' },
  period: { type: 'enum', values: Object.keys(RESTRAINT_PERIODS), default: 'nuit', label: 'Période' },
  period_details: { type: 'string', nullable: true, max: 200, label: 'Horaires' },
  reason: { type: 'text', required: true, max: 2000, label: 'Motif' },
  alternatives: { type: 'text', required: true, max: 2000, label: 'Alternatives essayées' },
  prescriber: { type: 'string', required: true, max: 120, label: 'Médecin prescripteur' },
  prescribed_at: { type: 'datetime', nullable: true, label: 'Date de la prescription' },
  validity_hours: { type: 'int', min: 1, max: 168, default: 24, label: 'Durée de validité' },
  check_minutes: { type: 'int', min: 15, max: 240, default: 60, label: 'Fréquence de surveillance' },
  release_minutes: { type: 'int', nullable: true, min: 30, max: 480, label: 'Mobilisation' },
  informed_resident: { type: 'bool', default: false, label: 'Résident informé' },
  informed_family: { type: 'bool', default: false, label: 'Proches informés' },
  consent_notes: { type: 'text', nullable: true, max: 2000, label: 'Information et consentement' },
  annex_date: { type: 'date', nullable: true, label: 'Annexe au contrat de séjour' },
  applied: { type: 'bool', default: false, label: 'En place' },
};

// Champs modifiables après la prescription (le dispositif et le résident ne changent pas :
// un autre dispositif est une nouvelle prescription ; l'échéance change par la reconduction).
const EDITABLE = ['details', 'period', 'period_details', 'reason', 'alternatives', 'prescriber', 'check_minutes',
  'release_minutes', 'informed_resident', 'informed_family', 'consent_notes', 'annex_date'];
const editSchema = Object.fromEntries(EDITABLE.map((k) => [k, { ...schema[k], default: undefined }]));

const addHours = (iso, hours) => new Date(Date.parse(iso) + hours * HOUR).toISOString();

/** Une prescription ne peut être ni future, ni déjà échue au moment où on la saisit. */
function checkPrescription(prescribedAt, validityHours, now = Date.now()) {
  const t = Date.parse(prescribedAt);
  if (t > now + 5 * 60 * 1000) throw new HttpError(400, 'La date de prescription ne peut pas être dans le futur');
  if (t + validityHours * HOUR <= now) {
    throw new HttpError(400, 'Cette prescription est déjà arrivée à échéance : saisissez la date de la nouvelle prescription');
  }
}

function getOr404(id) {
  const r = getRestraint(id);
  if (!r) throw new HttpError(404, 'Contention introuvable');
  return r;
}

function activeOr409(r) {
  if (r.status !== 'active') throw new HttpError(409, 'Cette contention a été arrêtée');
}

function changed(r) {
  broadcast('restraint', { id: r.id, resident_id: r.resident_id });
}

// ── Lecture ───────────────────────────────────────────────────────────

router.get('/', (req, res) => {
  const status = ['active', 'arretee', 'all'].includes(req.query.status) ? req.query.status : 'active';
  res.json(listRestraints({
    status,
    sector: req.query.sector ? Number(req.query.sector) || null : null,
    residentId: req.query.resident_id ? Number(req.query.resident_id) || null : null,
  }));
});

router.get('/resident/:id', (req, res) => {
  const id = idParam(req.params.id);
  residentOr404(id);
  const all = listRestraints({ status: 'all', residentId: id });
  res.json({
    active: all.filter((r) => r.status === 'active'),
    stopped: all.filter((r) => r.status !== 'active').sort((a, b) => (b.stopped_at || '').localeCompare(a.stopped_at || '')).slice(0, 20),
  });
});

router.get('/:id', (req, res) => {
  const r = getOr404(idParam(req.params.id));
  const days = Math.min(31, Math.max(1, Number(req.query.days) || 7));
  const since = new Date(Date.now() - days * 24 * HOUR).toISOString();
  r.checks = q.all(
    `SELECT c.*, u.first_name AS user_first_name, u.last_name AS user_last_name
     FROM restraint_checks c LEFT JOIN users u ON u.id = c.user_id
     WHERE c.restraint_id = ? AND c.checked_at >= ? ORDER BY c.checked_at DESC LIMIT 300`, r.id, since,
  ).map((c) => ({ ...c, items: parseJson(c.items, {}), anomaly: !!c.anomaly }));
  r.events = q.all(
    `SELECT e.*, u.first_name AS user_first_name, u.last_name AS user_last_name
     FROM restraint_events e LEFT JOIN users u ON u.id = e.user_id
     WHERE e.restraint_id = ? ORDER BY e.created_at DESC, e.id DESC LIMIT 200`, r.id,
  ).map((e) => ({ ...e, details: parseJson(e.details, null) }));
  res.json(r);
});

// ── Prescription ──────────────────────────────────────────────────────

router.post('/', requirePerm('restraints.manage'), (req, res) => {
  const body = validate(schema, req.body || {});
  const resident = residentOr404(body.resident_id);
  if (resident.archived) throw new HttpError(400, 'Ce dossier est archivé');
  const now = nowIso();
  const prescribedAt = body.prescribed_at || now;
  checkPrescription(prescribedAt, body.validity_hours);
  const dup = q.get("SELECT id FROM restraints WHERE resident_id = ? AND type = ? AND status = 'active'", body.resident_id, body.type);
  if (dup) {
    throw new HttpError(409, 'Ce dispositif est déjà prescrit pour ce résident : reconduisez ou modifiez la prescription en cours');
  }
  const release = Object.prototype.hasOwnProperty.call(req.body, 'release_minutes')
    ? body.release_minutes
    : RESTRAINT_TYPES[body.type].release;
  const id = q.tx(() => {
    const newId = q.insert('restraints', {
      ...body,
      release_minutes: release ?? null,
      prescribed_at: prescribedAt,
      valid_until: addHours(prescribedAt, body.validity_hours),
      applied_since: body.applied ? now : null,
      status: 'active',
      created_by: req.user.id,
      created_at: now,
      updated_at: now,
    });
    logEvent(newId, req.user.id, 'prescribe', { prescriber: body.prescriber, validity_hours: body.validity_hours });
    if (body.applied) logEvent(newId, req.user.id, 'apply');
    return newId;
  });
  audit(req, 'create', 'restraint', id, { resident_id: body.resident_id, type: body.type });
  const r = getOr404(id);
  changed(r);
  res.status(201).json(r);
});

router.patch('/:id', requirePerm('restraints.manage'), (req, res) => {
  const id = idParam(req.params.id);
  const before = getOr404(id);
  activeOr409(before);
  const body = validate(editSchema, req.body || {}, { partial: true });
  for (const k of ['reason', 'alternatives', 'prescriber']) {
    if (k in body && !body[k]) throw new HttpError(400, `« ${schema[k].label} » : valeur obligatoire`);
  }
  if (!Object.keys(body).length) return res.json(before);
  const fields = diffFields({ ...before, informed_resident: +before.informed_resident, informed_family: +before.informed_family }, body);
  q.update('restraints', id, { ...body, updated_at: nowIso() });
  logEvent(id, req.user.id, 'update', { fields });
  audit(req, 'update', 'restraint', id, { fields });
  changed(before);
  return res.json(getOr404(id));
});

/** Réévaluation : nouvelle prescription (même dispositif) avec sa propre échéance */
router.post('/:id/renew', requirePerm('restraints.manage'), (req, res) => {
  const id = idParam(req.params.id);
  const r = getOr404(id);
  activeOr409(r);
  const body = validate({
    prescriber: { ...schema.prescriber },
    prescribed_at: { ...schema.prescribed_at },
    validity_hours: { ...schema.validity_hours, default: r.validity_hours },
    note: { type: 'text', nullable: true, max: 2000, label: 'Réévaluation' },
  }, req.body || {});
  const prescribedAt = body.prescribed_at || nowIso();
  checkPrescription(prescribedAt, body.validity_hours);
  const validUntil = addHours(prescribedAt, body.validity_hours);
  q.tx(() => {
    q.update('restraints', id, {
      prescriber: body.prescriber, prescribed_at: prescribedAt, validity_hours: body.validity_hours,
      valid_until: validUntil, updated_at: nowIso(),
    });
    logEvent(id, req.user.id, 'renew', { prescriber: body.prescriber, valid_until: validUntil, note: body.note || null });
  });
  resolveRestraintAlerts(r, { note: `Résolue : prescription reconduite par ${body.prescriber}` });
  audit(req, 'renew', 'restraint', id, { prescriber: body.prescriber, validity_hours: body.validity_hours });
  changed(r);
  res.json(getOr404(id));
});

router.post('/:id/stop', requirePerm('restraints.manage'), (req, res) => {
  const id = idParam(req.params.id);
  const r = getOr404(id);
  activeOr409(r);
  const { reason } = validate({ reason: { type: 'string', required: true, max: 300, label: "Motif de l'arrêt" } }, req.body || {});
  const now = nowIso();
  q.tx(() => {
    q.update('restraints', id, {
      status: 'arretee', applied: 0, applied_since: null, stop_reason: reason, stopped_at: now, stopped_by: req.user.id, updated_at: now,
    });
    logEvent(id, req.user.id, 'stop', { reason });
  });
  resolveRestraintAlerts(r, { expiry: true, anomaly: true, note: `Résolue : contention arrêtée (${reason})` });
  audit(req, 'stop', 'restraint', id, { reason });
  changed(r);
  res.json(getOr404(id));
});

// ── Au quotidien : pose, retrait, surveillance ─────────────────────────

/** Pose ou retrait du dispositif (toute l'équipe) */
router.post('/:id/apply', requirePerm('restraints.check'), (req, res) => {
  const id = idParam(req.params.id);
  const r = getOr404(id);
  activeOr409(r);
  const { applied, comment } = validate({
    applied: { type: 'bool', required: true, label: 'En place' },
    comment: { type: 'string', nullable: true, max: 300, label: 'Commentaire' },
  }, req.body || {});
  if (applied !== r.applied) {
    const now = nowIso();
    q.tx(() => {
      q.update('restraints', id, { applied: applied ? 1 : 0, applied_since: applied ? now : null, updated_at: now });
      logEvent(id, req.user.id, applied ? 'apply' : 'remove', comment ? { comment } : null);
    });
    audit(req, applied ? 'apply' : 'remove', 'restraint', id);
    changed(r);
  }
  const out = getOr404(id);
  if (applied && out.expired) {
    out.warning = 'La prescription est arrivée à échéance : faites réévaluer la contention par le médecin dès que possible.';
  }
  res.json(out);
});

const checkSchema = {
  items: { type: 'json', required: true, max: 1000, label: 'Points de surveillance' },
  comment: { type: 'text', nullable: true, max: 1000, label: 'Observation' },
  still_applied: { type: 'bool', default: true, label: 'Toujours en place' },
  checked_at: { type: 'datetime', nullable: true, label: 'Heure du contrôle' },
  client_uuid: { type: 'string', nullable: true, max: 64 },
};

/** Contrôle de surveillance : points d'état (conforme / non) et soins proposés */
router.post('/:id/checks', requirePerm('restraints.check'), (req, res) => {
  const id = idParam(req.params.id);
  const body = validate(checkSchema, req.body || {});
  if (body.client_uuid) {
    const dup = q.get('SELECT * FROM restraint_checks WHERE client_uuid = ?', body.client_uuid);
    if (dup) return res.status(200).json({ ...dup, items: parseJson(dup.items, {}), anomaly: !!dup.anomaly, duplicate: true });
  }
  const r = getOr404(id);
  activeOr409(r);
  if (!body.items || typeof body.items !== 'object' || Array.isArray(body.items)) throw new HttpError(400, '« Points de surveillance » : format invalide');
  const items = {};
  for (const [k, v] of Object.entries(body.items)) {
    if (!RESTRAINT_CHECK_ITEMS[k]) throw new HttpError(400, `Point de surveillance inconnu (${k})`);
    if (v !== null && v !== undefined) items[k] = !!v;
  }
  const now = Date.now();
  let checkedAt = body.checked_at || new Date(now).toISOString();
  const t = Date.parse(checkedAt);
  if (t > now + 2 * 60 * 1000) throw new HttpError(400, "L'heure du contrôle ne peut pas être dans le futur");
  if (t < now - 12 * HOUR) throw new HttpError(400, 'Contrôle trop ancien (12 h au maximum)');
  if (t > now) checkedAt = new Date(now).toISOString();
  const problems = checkProblems(items);
  const anomaly = problems.length > 0;
  const checkId = q.tx(() => {
    const cid = q.insert('restraint_checks', {
      restraint_id: id, resident_id: r.resident_id, user_id: req.user.id, checked_at: checkedAt,
      items: JSON.stringify(items), anomaly: anomaly ? 1 : 0, comment: body.comment || null, client_uuid: body.client_uuid || null,
    });
    if (body.still_applied && !r.applied) {
      q.update('restraints', id, { applied: 1, applied_since: checkedAt, updated_at: nowIso() });
      logEvent(id, req.user.id, 'apply', { from_check: true });
    } else if (!body.still_applied && r.applied) {
      q.update('restraints', id, { applied: 0, applied_since: null, updated_at: nowIso() });
      logEvent(id, req.user.id, 'remove', { from_check: true });
    }
    return cid;
  });
  if (anomaly) {
    const labels = problems.map((k) => RESTRAINT_CHECK_ITEMS[k].label.toLowerCase());
    raiseAlert({
      resident_id: r.resident_id,
      rule_key: anomalyRuleKey(id),
      level: items.respiration === false ? 'critique' : 'attention',
      title: `Contention : anomalie à la surveillance (${restraintLabel(r).toLowerCase()})`,
      message: `Point(s) non conforme(s) : ${labels.join(' ; ')}.${body.comment ? ` ${body.comment}` : ''} Prévenir l'infirmier(e) et réévaluer la contention.`,
      source: 'contention',
      source_id: id,
      created_by: req.user.id,
    });
  }
  audit(req, 'check', 'restraint', id, { anomaly });
  changed(r);
  const check = q.get('SELECT * FROM restraint_checks WHERE id = ?', checkId);
  return res.status(201).json({ ...check, items, anomaly, restraint: getOr404(id) });
});

export default router;
