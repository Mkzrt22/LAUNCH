// Observations et surveillances : constantes, repas, hydratation, élimination, sommeil, humeur.
import { Router } from 'express';
import { q } from '../db/index.js';
import { requirePerm, can } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { broadcast } from '../lib/events.js';
import { validate, idParam, isDate } from '../lib/validate.js';
import { HttpError, nowIso, localDate, addDays } from '../lib/util.js';
import { OBSERVATION_TYPES } from '../lib/catalog.js';
import { residentOr404, AUTHOR_SQL } from '../lib/helpers.js';
import { evaluateObservation } from '../lib/alerts.js';

const router = Router();

const baseSchema = {
  resident_id: { type: 'int', required: true, min: 1, label: 'Résident' },
  type: { type: 'enum', values: Object.keys(OBSERVATION_TYPES), required: true, label: 'Type' },
  value: { type: 'number', nullable: true, label: 'Valeur' },
  value2: { type: 'number', nullable: true, label: 'Valeur 2' },
  text_value: { type: 'string', nullable: true, max: 60, label: 'Précision' },
  measured_at: { type: 'datetime', nullable: true, label: 'Date de la mesure' },
  comment: { type: 'text', nullable: true, max: 1000, label: 'Commentaire' },
  client_uuid: { type: 'string', nullable: true, max: 64 },
};

/** Contrôles spécifiques à chaque type d'observation */
function checkByType(o) {
  const def = OBSERVATION_TYPES[o.type];
  const inRange = (v, min, max, label) => {
    if (v === null || v === undefined) throw new HttpError(400, `${label} : valeur obligatoire`);
    if (v < min || v > max) throw new HttpError(400, `${label} : valeur hors limites (${min} à ${max} ${def.unit || ''})`);
  };
  switch (def.kind) {
    case 'number':
      inRange(o.value, def.min, def.max, def.label);
      o.value2 = null;
      if (o.type !== 'hydratation') o.text_value = null;
      break;
    case 'double':
      inRange(o.value, def.min, def.max, 'Tension systolique');
      inRange(o.value2, def.min2, def.max2, 'Tension diastolique');
      if (o.value2 >= o.value) throw new HttpError(400, 'La diastolique doit être inférieure à la systolique');
      break;
    case 'meal':
      inRange(o.value, 0, 100, 'Quantité consommée');
      if (!def.options[o.text_value]) throw new HttpError(400, 'Repas : précisez lequel (petit-déjeuner, déjeuner…)');
      o.value2 = null;
      break;
    case 'stool':
      inRange(o.value, 1, 7, 'Échelle de Bristol');
      if (o.text_value && !def.options[o.text_value]) throw new HttpError(400, 'Quantité de selles invalide');
      o.value2 = null;
      break;
    case 'choice':
      if (!def.options[o.text_value]) throw new HttpError(400, `${def.label} : choix invalide`);
      o.value = null; o.value2 = null;
      break;
    default:
      break;
  }
  return o;
}

function insertObservation(req, raw) {
  const o = checkByType(validate(baseSchema, raw));
  if (o.client_uuid) {
    const dup = q.get('SELECT * FROM observations WHERE client_uuid = ?', o.client_uuid);
    if (dup) return { obs: dup, alerts: [] };
  }
  residentOr404(o.resident_id);
  const measured = o.measured_at ? Date.parse(o.measured_at) : Date.now();
  if (measured > Date.now() + 10 * 60000) throw new HttpError(400, 'La date de mesure ne peut pas être dans le futur');
  const maxBackDays = can(req.user, 'observations.delete_any') ? 30 : 3;
  if (measured < Date.now() - maxBackDays * 86400000) throw new HttpError(400, `Saisie rétroactive limitée à ${maxBackDays} jours`);
  const measuredIso = new Date(measured).toISOString();
  const id = q.insert('observations', {
    resident_id: o.resident_id, type: o.type, value: o.value, value2: o.value2, text_value: o.text_value,
    measured_at: measuredIso, date: localDate(new Date(measured)), user_id: req.user.id, comment: o.comment,
    created_at: nowIso(), client_uuid: o.client_uuid,
  });
  const obs = q.get('SELECT * FROM observations WHERE id = ?', id);
  const alerts = evaluateObservation(obs);
  return { obs, alerts };
}

router.post('/', requirePerm('observations.write'), (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items : [req.body || {}];
  if (items.length > 200) throw new HttpError(400, '200 mesures maximum par envoi');
  const results = q.tx(() => items.map((it) => insertObservation(req, it)));
  const created = results.map((r) => r.obs);
  const alerts = results.flatMap((r) => r.alerts);
  audit(req, 'create', 'observation', created.map((o) => o.id).join(','), { types: [...new Set(created.map((o) => o.type))], count: created.length });
  broadcast('observation', { residents: [...new Set(created.map((o) => o.resident_id))] });
  res.status(201).json({ items: created, alerts });
});

router.get('/', (req, res) => {
  const where = ['o.deleted_at IS NULL'];
  const params = [];
  if (req.query.resident_id) { where.push('o.resident_id = ?'); params.push(idParam(req.query.resident_id)); }
  if (req.query.type) {
    const types = String(req.query.type).split(',').filter((t) => OBSERVATION_TYPES[t]);
    if (types.length) { where.push(`o.type IN (${types.map(() => '?').join(',')})`); params.push(...types); }
  }
  if (isDate(req.query.date)) { where.push('o.date = ?'); params.push(req.query.date); }
  const days = Math.min(Number(req.query.days) || 14, 365);
  if (!isDate(req.query.date)) { where.push('o.date >= ?'); params.push(addDays(localDate(), -days + 1)); }
  const limit = Math.min(Number(req.query.limit) || 500, 2000);
  res.json(q.all(
    `SELECT o.*, ${AUTHOR_SQL} AS author FROM observations o JOIN users u ON u.id = o.user_id
     WHERE ${where.join(' AND ')} ORDER BY o.measured_at DESC LIMIT ${limit}`, ...params,
  ));
});

/** Séries pour les graphiques (une courbe par type) */
router.get('/series', (req, res) => {
  const residentId = idParam(req.query.resident_id, 'Résident');
  const type = String(req.query.type || '');
  if (!OBSERVATION_TYPES[type]) throw new HttpError(400, 'Type inconnu');
  const days = Math.min(Math.max(Number(req.query.days) || 30, 1), 365);
  const from = addDays(localDate(), -days + 1);
  if (type === 'hydratation') {
    const rows = q.all("SELECT date, SUM(value) AS total, COUNT(*) AS n FROM observations WHERE resident_id = ? AND type = 'hydratation' AND deleted_at IS NULL AND date >= ? GROUP BY date ORDER BY date", residentId, from);
    return res.json({ type, mode: 'daily', points: rows.map((r) => ({ date: r.date, value: r.total, n: r.n })) });
  }
  if (type === 'repas') {
    const rows = q.all("SELECT date, AVG(value) AS avg, COUNT(*) AS n FROM observations WHERE resident_id = ? AND type = 'repas' AND deleted_at IS NULL AND date >= ? GROUP BY date ORDER BY date", residentId, from);
    return res.json({ type, mode: 'daily', points: rows.map((r) => ({ date: r.date, value: Math.round(r.avg), n: r.n })) });
  }
  if (type === 'selles') {
    const rows = q.all("SELECT date, COUNT(*) AS n, MIN(value) AS min, MAX(value) AS max FROM observations WHERE resident_id = ? AND type = 'selles' AND deleted_at IS NULL AND date >= ? GROUP BY date ORDER BY date", residentId, from);
    return res.json({ type, mode: 'daily', points: rows.map((r) => ({ date: r.date, value: r.n, min: r.min, max: r.max })) });
  }
  const rows = q.all('SELECT measured_at, value, value2, text_value FROM observations WHERE resident_id = ? AND type = ? AND deleted_at IS NULL AND date >= ? ORDER BY measured_at', residentId, type, from);
  res.json({ type, mode: 'points', points: rows.map((r) => ({ at: r.measured_at, value: r.value, value2: r.value2, text: r.text_value })) });
});

/** Feuille de saisie d'un secteur pour une journée (repas, hydratation, selles…) */
router.get('/sheet', (req, res) => {
  const date = isDate(req.query.date) ? req.query.date : localDate();
  const types = String(req.query.types || 'repas,hydratation').split(',').filter((t) => OBSERVATION_TYPES[t]);
  if (!types.length) throw new HttpError(400, 'Types invalides');
  const where = ["r.archived = 0", "r.status = 'present'"];
  const params = [];
  if (req.query.sector) { where.push('r.sector_id = ?'); params.push(Number(req.query.sector)); }
  const residents = q.all(
    `SELECT r.id, r.first_name, r.last_name, r.room, r.sector_id, r.texture, r.hydration_texture, r.diet,
            r.hydration_target_ml, r.swallowing_risk, r.allergies
     FROM residents r WHERE ${where.join(' AND ')} ORDER BY CAST(r.room AS INTEGER), r.room, r.last_name`, ...params,
  );
  const ids = residents.map((r) => r.id);
  const obs = ids.length ? q.all(
    `SELECT o.id, o.resident_id, o.type, o.value, o.value2, o.text_value, o.measured_at, o.user_id, ${AUTHOR_SQL} AS author
     FROM observations o JOIN users u ON u.id = o.user_id
     WHERE o.date = ? AND o.deleted_at IS NULL AND o.type IN (${types.map(() => '?').join(',')})
       AND o.resident_id IN (${ids.map(() => '?').join(',')}) ORDER BY o.measured_at`,
    date, ...types, ...ids,
  ) : [];
  const byRes = new Map(residents.map((r) => [r.id, { ...r, entries: [] }]));
  for (const o of obs) byRes.get(o.resident_id)?.entries.push(o);
  // Dernières selles (utile pour la surveillance du transit)
  if (types.includes('selles')) {
    for (const r of byRes.values()) {
      r.last_stool = q.get("SELECT MAX(date) d FROM observations WHERE resident_id = ? AND type = 'selles' AND deleted_at IS NULL", r.id).d;
    }
  }
  res.json({ date, types, residents: [...byRes.values()] });
});

router.delete('/:id', requirePerm('observations.write'), (req, res) => {
  const id = idParam(req.params.id);
  const o = q.get('SELECT * FROM observations WHERE id = ? AND deleted_at IS NULL', id);
  if (!o) throw new HttpError(404, 'Mesure introuvable');
  const recentOwn = o.user_id === req.user.id && Date.now() - Date.parse(o.created_at) < 24 * 3600000;
  if (!recentOwn && !can(req.user, 'observations.delete_any')) {
    throw new HttpError(403, "Suppression possible par l'auteur dans les 24 h, ou par un(e) infirmier(e)");
  }
  q.run('UPDATE observations SET deleted_at = ?, deleted_by = ? WHERE id = ?', nowIso(), req.user.id, id);
  audit(req, 'delete', 'observation', id, { type: o.type, value: o.value, value2: o.value2, text_value: o.text_value });
  broadcast('observation', { residents: [o.resident_id] });
  res.json({ ok: true });
});

export default router;
