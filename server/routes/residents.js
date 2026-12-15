// Dossier résident : liste, fiche, création/modification, chronologie.
import { Router } from 'express';
import { q, getSettings } from '../db/index.js';
import { requirePerm, can } from '../lib/auth.js';
import { audit, diffFields } from '../lib/audit.js';
import { validate, idParam } from '../lib/validate.js';
import { HttpError, nowIso, localDate, addDays, weekdayIndex, parseJson, careDate } from '../lib/util.js';
import { RESIDENT_OPTIONS } from '../lib/catalog.js';
import { residentOr404, formatResident, AUTHOR_SQL } from '../lib/helpers.js';
import { broadcast } from '../lib/events.js';
import { upcomingForResident } from '../lib/agenda.js';
import { listRestraints } from '../lib/restraints.js';
import { nutritionBrief } from '../lib/nutrition.js';

const router = Router();
const O = RESIDENT_OPTIONS;
const keys = (o) => Object.keys(o);

const residentSchema = {
  first_name: { type: 'string', required: true, max: 80, label: 'Prénom' },
  last_name: { type: 'string', required: true, max: 80, label: 'Nom' },
  birth_name: { type: 'string', nullable: true, max: 80, label: 'Nom de naissance' },
  sex: { type: 'enum', values: ['F', 'M'], nullable: true, label: 'Sexe' },
  birth_date: { type: 'date', nullable: true, label: 'Date de naissance' },
  room: { type: 'string', nullable: true, max: 20, label: 'Chambre' },
  sector_id: { type: 'int', nullable: true, min: 1, label: 'Secteur' },
  admission_date: { type: 'date', nullable: true, label: "Date d'entrée" },
  gir: { type: 'int', nullable: true, min: 1, max: 6, label: 'GIR' },
  status: { type: 'enum', values: keys(O.status), label: 'Statut' },
  allergies: { type: 'text', nullable: true, max: 1000, label: 'Allergies' },
  medical_notes: { type: 'text', nullable: true, max: 4000, label: 'Informations de soins' },
  diet: { type: 'string', nullable: true, max: 200, label: 'Régime' },
  texture: { type: 'enum', values: keys(O.texture), label: 'Texture' },
  hydration_texture: { type: 'enum', values: keys(O.hydration_texture), label: 'Texture des liquides' },
  mobility: { type: 'enum', values: keys(O.mobility), label: 'Mobilité' },
  transfer_aid: { type: 'enum', values: keys(O.transfer_aid), label: 'Aide aux transferts' },
  continence: { type: 'enum', values: keys(O.continence), label: 'Continence' },
  cognitive: { type: 'enum', values: keys(O.cognitive), label: 'Troubles cognitifs' },
  fall_risk: { type: 'int', min: 0, max: 2, label: 'Risque de chute' },
  swallowing_risk: { type: 'int', min: 0, max: 2, label: 'Risque de fausse route' },
  wandering_risk: { type: 'int', min: 0, max: 2, label: 'Risque de fugue' },
  pressure_risk: { type: 'int', min: 0, max: 2, label: "Risque d'escarre" },
  hydration_target_ml: { type: 'int', min: 500, max: 3000, label: 'Objectif hydrique' },
  height_cm: { type: 'number', nullable: true, min: 100, max: 220, label: 'Taille' },
  height_source: { type: 'enum', nullable: true, values: ['toise', 'chumlea', 'declaree'], label: 'Mesure de la taille' },
  usual_weight_kg: { type: 'number', nullable: true, min: 20, max: 250, label: 'Poids habituel' },
  devices: { type: 'array', max: 30, of: { type: 'enum', values: keys(O.devices) }, label: 'Appareillages' },
  habits: { type: 'text', nullable: true, max: 4000, label: 'Habitudes de vie' },
  preferences: { type: 'text', nullable: true, max: 4000, label: 'Goûts et préférences' },
  wake_time: { type: 'time', nullable: true, label: 'Heure de lever' },
  bed_time: { type: 'time', nullable: true, label: 'Heure de coucher' },
  doctor_name: { type: 'string', nullable: true, max: 120, label: 'Médecin traitant' },
  doctor_phone: { type: 'string', nullable: true, max: 30, label: 'Téléphone du médecin' },
  trusted_person_name: { type: 'string', nullable: true, max: 120, label: 'Personne de confiance' },
  trusted_person_relation: { type: 'string', nullable: true, max: 60, label: 'Lien' },
  trusted_person_phone: { type: 'string', nullable: true, max: 30, label: 'Téléphone' },
  advance_directives: { type: 'bool', label: 'Directives anticipées' },
  advance_directives_place: { type: 'string', nullable: true, max: 200, label: 'Lieu des directives anticipées' },
  notes: { type: 'text', nullable: true, max: 4000, label: 'Notes' },
};

// Champs modifiables par toute l'équipe (vie quotidienne)
const LIFE_FIELDS = ['habits', 'preferences', 'wake_time', 'bed_time', 'devices'];

const ALERT_RANK_SQL = "MAX(CASE a.level WHEN 'critique' THEN 2 WHEN 'attention' THEN 1 ELSE 0 END)";

router.get('/', (req, res) => {
  const where = ['r.archived = 0'];
  const params = [];
  if (req.query.include_inactive !== '1') where.push("r.status IN ('present','hospitalise','absent')");
  if (req.query.sector) { where.push('r.sector_id = ?'); params.push(Number(req.query.sector)); }
  if (req.query.q) {
    const term = `%${String(req.query.q).trim().slice(0, 50)}%`;
    where.push('(r.last_name LIKE ? OR r.first_name LIKE ? OR r.room LIKE ? OR r.birth_name LIKE ?)');
    params.push(term, term, term, term);
  }
  const rows = q.all(
    `SELECT r.*, s.name AS sector_name, s.color AS sector_color,
       (SELECT COUNT(*) FROM alerts a WHERE a.resident_id = r.id AND a.status != 'resolue') AS alerts_count,
       (SELECT ${ALERT_RANK_SQL} FROM alerts a WHERE a.resident_id = r.id AND a.status != 'resolue') AS alert_rank,
       (SELECT COUNT(*) FROM wounds w WHERE w.resident_id = r.id AND w.status = 'ouverte') AS open_wounds,
       (SELECT COUNT(*) FROM transmissions t WHERE t.resident_id = r.id AND t.deleted_at IS NULL
          AND t.created_at >= ? AND NOT EXISTS (SELECT 1 FROM transmission_reads tr WHERE tr.transmission_id = t.id AND tr.user_id = ?)) AS unread_transmissions
     FROM residents r LEFT JOIN sectors s ON s.id = r.sector_id
     WHERE ${where.join(' AND ')}
     ORDER BY CAST(r.room AS INTEGER), r.room, r.last_name`,
    new Date(Date.now() - 3 * 86400000).toISOString(), req.user.id, ...params,
  );
  res.json(rows.map((r) => {
    const f = formatResident(r);
    // Liste allégée
    delete f.medical_notes; delete f.notes; delete f.habits; delete f.preferences;
    return f;
  }));
});

/** Résidents d'une chambre : étiquettes QR collées dans les chambres */
router.get('/by-room/:room', (req, res) => {
  const room = String(req.params.room || '').trim().slice(0, 20);
  if (!room) throw new HttpError(400, 'Chambre invalide');
  res.json(q.all(
    `SELECT id, first_name, last_name, sex, room, status, sector_id FROM residents
     WHERE archived = 0 AND status IN ('present','hospitalise','absent') AND room = ? COLLATE NOCASE ORDER BY last_name`, room,
  ));
});

router.get('/:id', (req, res) => {
  const id = idParam(req.params.id);
  const r = residentOr404(id);
  const today = localDate();
  const sector = r.sector_id ? q.get('SELECT name, color FROM sectors WHERE id = ?', r.sector_id) : null;

  // Dernière valeur de chaque type d'observation
  const latest = q.all(
    `SELECT o.type, o.value, o.value2, o.text_value, o.measured_at, ${AUTHOR_SQL} AS author
     FROM observations o JOIN users u ON u.id = o.user_id
     WHERE o.id IN (SELECT MAX(id) FROM observations WHERE resident_id = ? AND deleted_at IS NULL GROUP BY type)`,
    id,
  );
  const alerts = q.all("SELECT * FROM alerts WHERE resident_id = ? AND status != 'resolue' ORDER BY created_at DESC", id);
  const wounds = q.all("SELECT * FROM wounds WHERE resident_id = ? AND status = 'ouverte' ORDER BY opened_at DESC", id);
  const assessments = q.all(
    `SELECT a.scale, a.score, a.interpretation, a.level, a.created_at FROM assessments a
     WHERE a.id IN (SELECT MAX(id) FROM assessments WHERE resident_id = ? GROUP BY scale)`, id,
  );
  const hydrationToday = q.get("SELECT COALESCE(SUM(value),0) s FROM observations WHERE resident_id = ? AND type = 'hydratation' AND date = ? AND deleted_at IS NULL", id, today).s;
  const mealsToday = q.all("SELECT text_value AS meal, value FROM observations WHERE resident_id = ? AND type = 'repas' AND date = ? AND deleted_at IS NULL ORDER BY measured_at", id, today);
  // Soins : journée de soins (la nuit est rattachée à la veille)
  const careDay = careDate(getSettings());
  const wd = weekdayIndex(careDay);
  const tasks = q.all('SELECT id, days FROM care_tasks WHERE resident_id = ? AND active = 1', id).filter((t) => t.days[wd] === '1');
  const doneToday = q.get('SELECT COUNT(*) n FROM care_logs WHERE resident_id = ? AND date = ?', id, careDay).n;
  const falls90 = q.get("SELECT COUNT(*) n FROM incidents WHERE resident_id = ? AND type = 'chute' AND deleted_at IS NULL AND occurred_at >= ?", id, new Date(Date.now() - 90 * 86400000).toISOString()).n;

  // Traçabilité des consultations : une entrée par utilisateur et par dossier toutes les 5 minutes au plus
  // (les rafraîchissements automatiques de la fiche ne multiplient pas les lignes du journal)
  const recentView = q.get(
    "SELECT 1 FROM audit_log WHERE user_id = ? AND action = 'view' AND entity = 'resident' AND entity_id = ? AND created_at >= ?",
    req.user.id, String(id), new Date(Date.now() - 5 * 60000).toISOString(),
  );
  if (!recentView) audit(req, 'view', 'resident', id);
  res.json({
    ...formatResident(r),
    sector_name: sector?.name || null,
    sector_color: sector?.color || null,
    summary: {
      latest, alerts, wounds, assessments,
      hydration_today: hydrationToday,
      meals_today: mealsToday,
      care_today: { planned: tasks.length, done: doneToday, date: careDay },
      falls_90_days: falls90,
      next_appointments: upcomingForResident(id, 3),
      restraints: listRestraints({ residentId: id }),
      nutrition: nutritionBrief(id),
    },
  });
});

router.post('/', requirePerm('residents.edit'), (req, res) => {
  const body = validate(residentSchema, req.body || {});
  if (body.sector_id && !q.get('SELECT id FROM sectors WHERE id = ?', body.sector_id)) throw new HttpError(400, 'Secteur inconnu');
  const now = nowIso();
  const id = q.insert('residents', { ...body, created_at: now, updated_at: now });
  audit(req, 'create', 'resident', id);
  broadcast('resident', { id });
  res.status(201).json(formatResident(q.get('SELECT * FROM residents WHERE id = ?', id)));
});

router.patch('/:id', (req, res) => {
  const id = idParam(req.params.id);
  const before = residentOr404(id);
  const body = validate(residentSchema, req.body || {}, { partial: true });
  const fullAccess = can(req.user, 'residents.edit');
  if (!fullAccess) {
    if (!can(req.user, 'residents.edit_life')) throw new HttpError(403, 'Droits insuffisants');
    const forbidden = Object.keys(body).filter((k) => !LIFE_FIELDS.includes(k));
    if (forbidden.length) {
      throw new HttpError(403, "Vous ne pouvez modifier que les habitudes de vie, préférences et appareillages. Les autres informations sont gérées par l'équipe infirmière.");
    }
  }
  if (body.sector_id && !q.get('SELECT id FROM sectors WHERE id = ?', body.sector_id)) throw new HttpError(400, 'Secteur inconnu');
  const changed = diffFields(before, body);
  q.update('residents', id, { ...body, updated_at: nowIso() });
  audit(req, 'update', 'resident', id, { fields: changed });
  broadcast('resident', { id });
  res.json(formatResident(q.get('SELECT * FROM residents WHERE id = ?', id)));
});

router.post('/:id/archive', requirePerm('residents.edit'), (req, res) => {
  const id = idParam(req.params.id);
  residentOr404(id);
  q.run('UPDATE residents SET archived = 1, updated_at = ? WHERE id = ?', nowIso(), id);
  audit(req, 'archive', 'resident', id);
  res.json({ ok: true });
});

/** Chronologie : transmissions, observations, soins non standards, incidents, évaluations */
router.get('/:id/timeline', (req, res) => {
  const id = idParam(req.params.id);
  residentOr404(id);
  const days = Math.min(Math.max(Number(req.query.days) || 7, 1), 90);
  const since = new Date(Date.now() - days * 86400000).toISOString();
  const sinceDate = addDays(localDate(), -days);
  const items = [];

  for (const t of q.all(
    `SELECT t.*, ${AUTHOR_SQL} AS author, u.role AS author_role FROM transmissions t JOIN users u ON u.id = t.user_id
     WHERE t.resident_id = ? AND t.deleted_at IS NULL AND t.created_at >= ?`, id, since,
  )) items.push({ kind: 'transmission', at: t.created_at, data: t });

  for (const o of q.all(
    `SELECT o.*, ${AUTHOR_SQL} AS author FROM observations o JOIN users u ON u.id = o.user_id
     WHERE o.resident_id = ? AND o.deleted_at IS NULL AND o.measured_at >= ?`, id, since,
  )) items.push({ kind: 'observation', at: o.measured_at, data: o });

  for (const c of q.all(
    `SELECT l.*, ct.label, ct.category, ${AUTHOR_SQL} AS author FROM care_logs l
     JOIN care_tasks ct ON ct.id = l.task_id JOIN users u ON u.id = l.user_id
     WHERE l.resident_id = ? AND l.date >= ? AND (l.status != 'fait' OR l.comment IS NOT NULL)`, id, sinceDate,
  )) items.push({ kind: 'care', at: c.done_at, data: c });

  for (const i of q.all(
    `SELECT i.*, ${AUTHOR_SQL} AS author FROM incidents i JOIN users u ON u.id = i.user_id
     WHERE i.resident_id = ? AND i.deleted_at IS NULL AND i.occurred_at >= ?`, id, since,
  )) items.push({ kind: 'incident', at: i.occurred_at, data: i });

  for (const a of q.all(
    `SELECT a.id, a.scale, a.score, a.interpretation, a.level, a.created_at, ${AUTHOR_SQL} AS author FROM assessments a
     JOIN users u ON u.id = a.user_id WHERE a.resident_id = ? AND a.created_at >= ?`, id, since,
  )) items.push({ kind: 'assessment', at: a.created_at, data: a });

  for (const al of q.all('SELECT * FROM alerts WHERE resident_id = ? AND created_at >= ?', id, since)) {
    items.push({ kind: 'alert', at: al.created_at, data: al });
  }

  // Rendez-vous réalisés ou annulés sur la période (le jour même pour les rendez-vous passés)
  for (const a of q.all(
    `SELECT a.*, (u.first_name || ' ' || u.last_name) AS author FROM appointments a LEFT JOIN users u ON u.id = COALESCE(a.done_by, a.updated_by)
     WHERE a.resident_id = ? AND a.status != 'prevu' AND a.date >= ? AND a.date <= ?`, id, sinceDate, localDate(),
  )) items.push({ kind: 'appointment', at: a.done_at || a.starts_at, data: { ...a, prep: parseJson(a.prep, {}) } });

  items.sort((a, b) => (a.at < b.at ? 1 : -1));
  res.json(items.slice(0, 500));
});

export default router;
