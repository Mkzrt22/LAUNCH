// Échelles d'évaluation (Norton, Braden, Algoplus, MNA-SF).
import { Router } from 'express';
import { q } from '../db/index.js';
import { requirePerm } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { broadcast } from '../lib/events.js';
import { validate, idParam } from '../lib/validate.js';
import { HttpError, nowIso, parseJson } from '../lib/util.js';
import { SCALES, scaleDefinitions, computeScore } from '../data/scales.js';
import { residentOr404, AUTHOR_SQL } from '../lib/helpers.js';
import { raiseAlert } from '../lib/alerts.js';

const router = Router();

router.get('/scales', (req, res) => res.json(scaleDefinitions()));

router.get('/', (req, res) => {
  const residentId = idParam(req.query.resident_id, 'Résident');
  const where = ['a.resident_id = ?'];
  const params = [residentId];
  if (req.query.scale && SCALES[req.query.scale]) { where.push('a.scale = ?'); params.push(req.query.scale); }
  const rows = q.all(
    `SELECT a.*, ${AUTHOR_SQL} AS author FROM assessments a JOIN users u ON u.id = a.user_id
     WHERE ${where.join(' AND ')} ORDER BY a.created_at DESC LIMIT 200`, ...params,
  );
  res.json(rows.map((r) => ({ ...r, answers: parseJson(r.answers, {}) })));
});

router.post('/', requirePerm('assessments.write'), (req, res) => {
  const body = validate({
    resident_id: { type: 'int', required: true, min: 1, label: 'Résident' },
    scale: { type: 'enum', values: Object.keys(SCALES), required: true, label: 'Échelle' },
    answers: { type: 'json', required: true, max: 4000, label: 'Réponses' },
  }, req.body || {});
  const r = residentOr404(body.resident_id);
  let result;
  try {
    result = computeScore(body.scale, body.answers);
  } catch (e) {
    throw new HttpError(400, e.message);
  }
  // On ne conserve que les réponses attendues
  const answers = Object.fromEntries(SCALES[body.scale].items.map((it) => [it.key, Number(body.answers[it.key])]));
  const id = q.insert('assessments', {
    resident_id: r.id, scale: body.scale, answers, score: result.score,
    interpretation: result.interpretation, level: result.level, user_id: req.user.id, created_at: nowIso(),
  });
  // Alertes associées
  const s = SCALES[body.scale];
  if ((body.scale === 'algoplus' && result.level === 'douleur')) {
    raiseAlert({ resident_id: r.id, rule_key: 'douleur', level: 'attention', title: `Algoplus ${result.score}/5 : douleur probable`, message: s.advice.douleur, source: 'observation', source_id: id, created_by: req.user.id });
  }
  if (['braden', 'norton'].includes(body.scale) && ['eleve', 'tres_eleve'].includes(result.level)) {
    q.run('UPDATE residents SET pressure_risk = 2, updated_at = ? WHERE id = ?', nowIso(), r.id);
  }
  if (body.scale === 'mnasf' && result.level === 'denutrition') {
    raiseAlert({ resident_id: r.id, rule_key: 'denutrition', level: 'attention', title: `MNA-SF ${result.score}/14 : dénutrition probable`, message: s.advice.denutrition, source: 'observation', source_id: id, created_by: req.user.id });
  }
  audit(req, 'create', 'assessment', id, { scale: body.scale, score: result.score });
  broadcast('assessment', { resident_id: r.id });
  res.status(201).json({ id, ...result, scale: body.scale, answers, created_at: nowIso() });
});

export default router;
