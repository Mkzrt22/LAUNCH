// Suivi nutritionnel : pesées du mois, repérage de la dénutrition (HAS 2021) et bilans nutritionnels.
import { Router } from 'express';
import { q } from '../db/index.js';
import { requirePerm } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { validate, idParam } from '../lib/validate.js';
import { HttpError, nowIso, localDate } from '../lib/util.js';
import { NUTRITION_CONCLUSIONS, NUTRITION_MEASURES } from '../lib/catalog.js';
import { residentOr404 } from '../lib/helpers.js';
import { broadcast } from '../lib/events.js';
import { nutritionOverview, residentNutrition, sarcopeniaFromMeasures } from '../lib/nutrition.js';

const router = Router();

router.get('/', (req, res) => {
  const sector = req.query.sector ? idParam(req.query.sector) : null;
  res.json(nutritionOverview({ sector }));
});

router.get('/resident/:id', (req, res) => {
  const id = idParam(req.params.id);
  residentOr404(id);
  res.json(residentNutrition(id));
});

const assessmentSchema = {
  assessed_at: { type: 'date', nullable: true, label: 'Date du bilan' },
  grip_kg: { type: 'number', nullable: true, min: 0, max: 80, label: 'Force de préhension' },
  chair_stand_s: { type: 'number', nullable: true, min: 1, max: 180, label: '5 levers de chaise' },
  calf_cm: { type: 'number', nullable: true, min: 10, max: 70, label: 'Tour de mollet' },
  sarcopenia: { type: 'bool', nullable: true, label: 'Sarcopénie confirmée' },
  malabsorption: { type: 'bool', nullable: true, label: 'Absorption réduite' },
  pathology: { type: 'bool', nullable: true, label: 'Situation pathologique' },
  pathology_note: { type: 'string', nullable: true, max: 300, label: 'Précision sur la situation pathologique' },
  albumin_g_l: { type: 'number', nullable: true, min: 5, max: 60, label: 'Albuminémie' },
  conclusion: { type: 'enum', required: true, values: Object.keys(NUTRITION_CONCLUSIONS), label: 'Conclusion' },
  measures: { type: 'array', max: 20, of: { type: 'enum', values: Object.keys(NUTRITION_MEASURES) }, label: 'Mesures' },
  doctor: { type: 'string', nullable: true, max: 120, label: 'Médecin' },
  note: { type: 'text', nullable: true, max: 2000, label: 'Commentaire' },
};

const bit = (v) => (v === null || v === undefined ? null : v ? 1 : 0);

router.post('/resident/:id/assessments', requirePerm('nutrition.assess'), (req, res) => {
  const id = idParam(req.params.id);
  const r = residentOr404(id);
  const raw = req.body || {};
  const b = validate(assessmentSchema, raw);
  const today = localDate();
  const day = b.assessed_at || today;
  if (day > today) throw new HttpError(400, 'La date du bilan ne peut pas être dans le futur');
  // Sarcopénie : déduite des mesures si elle n'est pas renseignée explicitement
  let sarcopenia = b.sarcopenia;
  if (!('sarcopenia' in raw) || raw.sarcopenia === undefined) sarcopenia = sarcopeniaFromMeasures({ sex: r.sex, ...b }).value;
  const measures = [...new Set(b.measures || [])];
  const newId = q.insert('nutrition_assessments', {
    resident_id: id,
    assessed_at: day,
    grip_kg: b.grip_kg,
    chair_stand_s: b.chair_stand_s,
    calf_cm: b.calf_cm,
    sarcopenia: bit(sarcopenia),
    malabsorption: bit(b.malabsorption),
    pathology: bit(b.pathology),
    pathology_note: b.pathology ? b.pathology_note : null,
    albumin_g_l: b.albumin_g_l,
    conclusion: b.conclusion,
    measures: JSON.stringify(measures),
    doctor: b.doctor,
    note: b.note,
    created_by: req.user.id,
    created_at: nowIso(),
  });
  audit(req, 'create', 'nutrition_assessment', newId, { resident_id: id, conclusion: b.conclusion });
  broadcast('nutrition', { resident_id: id });
  res.status(201).json(residentNutrition(id));
});

export default router;
