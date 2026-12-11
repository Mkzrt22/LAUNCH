// Exports CSV (compatibles Excel) et export complet d'un dossier (droit d'accès RGPD).
import { Router } from 'express';
import { q } from '../db/index.js';
import config from '../config.js';
import { requirePerm } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { idParam, isDate } from '../lib/validate.js';
import { HttpError, localDate, addDays, toCsv, dayBoundsIso, parseJson } from '../lib/util.js';
import { OBSERVATION_TYPES, TRANSMISSION_CATEGORIES, INCIDENT_TYPES, CARE_STATUS, MEALS } from '../lib/catalog.js';
import { residentOr404, residentLabel, AUTHOR_SQL } from '../lib/helpers.js';

const router = Router();
router.use(requirePerm('exports'));

const fr = (iso) => (iso ? new Date(iso).toLocaleString('fr-FR', { timeZone: config.timezone }) : '');
const sectorOf = (req) => (req.query.sector ? Number(req.query.sector) : null);
const period = (req, defDays = 30) => {
  const to = isDate(req.query.to) ? req.query.to : localDate();
  const from = isDate(req.query.from) ? req.query.from : addDays(to, -defDays + 1);
  if (from > to) throw new HttpError(400, 'Période invalide');
  return { from, to, fromIso: dayBoundsIso(from).from, toIso: dayBoundsIso(to).to };
};
const fileSafe = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9-]+/g, '_');

function obsValue(o) {
  const def = OBSERVATION_TYPES[o.type];
  if (!def) return o.value;
  if (def.kind === 'double') return `${o.value}/${o.value2}`;
  if (def.kind === 'meal') return `${MEALS[o.text_value] || o.text_value} : ${o.value} %`;
  if (def.kind === 'choice') return def.options[o.text_value] || o.text_value;
  if (def.kind === 'stool') return `Bristol ${o.value}${o.text_value ? ` (${def.options[o.text_value]})` : ''}`;
  return `${o.value} ${def.unit || ''}`.trim();
}

router.get('/resident/:id/observations.csv', (req, res) => {
  const id = idParam(req.params.id);
  const r = residentOr404(id);
  const p = period(req);
  const rows = q.all(
    `SELECT o.*, ${AUTHOR_SQL} AS author FROM observations o JOIN users u ON u.id = o.user_id
     WHERE o.resident_id = ? AND o.deleted_at IS NULL AND o.date BETWEEN ? AND ? ORDER BY o.measured_at`, id, p.from, p.to,
  );
  audit(req, 'export', 'resident', id, { kind: 'observations', ...p });
  res.type('text/csv').attachment(`surveillances_${fileSafe(r.last_name)}_${p.from}_${p.to}.csv`).send(toCsv(rows, [
    { label: 'Date', value: (o) => fr(o.measured_at) },
    { label: 'Type', value: (o) => OBSERVATION_TYPES[o.type]?.label || o.type },
    { label: 'Valeur', value: obsValue },
    { label: 'Commentaire', key: 'comment' },
    { label: 'Saisi par', key: 'author' },
  ]));
});

router.get('/resident/:id/transmissions.csv', (req, res) => {
  const id = idParam(req.params.id);
  const r = residentOr404(id);
  const p = period(req, 90);
  const rows = q.all(
    `SELECT t.*, ${AUTHOR_SQL} AS author FROM transmissions t JOIN users u ON u.id = t.user_id
     WHERE t.resident_id = ? AND t.deleted_at IS NULL AND t.created_at >= ? AND t.created_at < ? ORDER BY t.created_at`, id, p.fromIso, p.toIso,
  );
  audit(req, 'export', 'resident', id, { kind: 'transmissions', ...p });
  res.type('text/csv').attachment(`transmissions_${fileSafe(r.last_name)}_${p.from}_${p.to}.csv`).send(toCsv(rows, transmissionColumns(false)));
});

function transmissionColumns(withResident) {
  return [
    { label: 'Date', value: (t) => fr(t.created_at) },
    ...(withResident ? [{ label: 'Résident', value: (t) => (t.resident_last_name ? `${t.resident_last_name} ${t.resident_first_name} (${t.resident_room || '-'})` : 'Général') }] : []),
    { label: 'Catégorie', value: (t) => TRANSMISSION_CATEGORIES[t.category] || t.category },
    { label: 'Priorité', key: 'priority' },
    { label: 'Cible', key: 'target' },
    { label: 'Données', key: 'data' },
    { label: 'Actions', key: 'action' },
    { label: 'Résultats', key: 'result' },
    { label: 'Auteur', key: 'author' },
  ];
}

router.get('/transmissions.csv', (req, res) => {
  const p = period(req, 7);
  const rows = q.all(
    `SELECT t.*, ${AUTHOR_SQL} AS author, r.first_name AS resident_first_name, r.last_name AS resident_last_name, r.room AS resident_room
     FROM transmissions t JOIN users u ON u.id = t.user_id LEFT JOIN residents r ON r.id = t.resident_id
     WHERE t.deleted_at IS NULL AND t.created_at >= ? AND t.created_at < ?
       ${sectorOf(req) ? 'AND (r.sector_id = ? OR t.resident_id IS NULL)' : ''} ORDER BY t.created_at`,
    p.fromIso, p.toIso, ...(sectorOf(req) ? [sectorOf(req)] : []),
  );
  audit(req, 'export', 'transmissions', null, p);
  res.type('text/csv').attachment(`transmissions_${p.from}_${p.to}.csv`).send(toCsv(rows, transmissionColumns(true)));
});

router.get('/incidents.csv', (req, res) => {
  const p = period(req, 90);
  const rows = q.all(
    `SELECT i.*, ${AUTHOR_SQL} AS author, r.first_name AS rf, r.last_name AS rl, r.room AS rr FROM incidents i
     JOIN users u ON u.id = i.user_id LEFT JOIN residents r ON r.id = i.resident_id
     WHERE i.deleted_at IS NULL AND i.occurred_at >= ? AND i.occurred_at < ?
       ${sectorOf(req) ? 'AND r.sector_id = ?' : ''} ORDER BY i.occurred_at`,
    p.fromIso, p.toIso, ...(sectorOf(req) ? [sectorOf(req)] : []),
  );
  audit(req, 'export', 'incidents', null, p);
  res.type('text/csv').attachment(`evenements-indesirables_${p.from}_${p.to}.csv`).send(toCsv(rows, [
    { label: 'Date', value: (i) => fr(i.occurred_at) },
    { label: 'Type', value: (i) => INCIDENT_TYPES[i.type] || i.type },
    { label: 'Résident', value: (i) => (i.rl ? `${i.rl} ${i.rf} (${i.rr || '-'})` : '') },
    { label: 'Lieu', key: 'location' },
    { label: 'Gravité', key: 'severity' },
    { label: 'Description', key: 'description' },
    { label: 'Circonstances', key: 'circumstances' },
    { label: 'Conséquences', key: 'consequences' },
    { label: 'Mesures immédiates', key: 'actions_taken' },
    { label: 'IDE prévenu(e)', value: (i) => (i.nurse_informed ? 'oui' : 'non') },
    { label: 'Médecin prévenu', value: (i) => (i.doctor_informed ? 'oui' : 'non') },
    { label: 'Famille prévenue', value: (i) => (i.family_informed ? 'oui' : 'non') },
    { label: 'Statut', key: 'status' },
    { label: 'Analyse', key: 'analysis' },
    { label: 'Actions correctives', key: 'corrective_actions' },
    { label: 'Déclarant', key: 'author' },
  ]));
});

router.get('/care.csv', (req, res) => {
  const p = period(req, 7);
  const rows = q.all(
    `SELECT l.*, ct.label, ct.category, ct.slot, r.first_name, r.last_name, r.room, ${AUTHOR_SQL} AS author
     FROM care_logs l JOIN care_tasks ct ON ct.id = l.task_id JOIN residents r ON r.id = l.resident_id JOIN users u ON u.id = l.user_id
     WHERE l.date BETWEEN ? AND ? ${req.query.sector ? 'AND r.sector_id = ?' : ''} ORDER BY l.date, CAST(r.room AS INTEGER)`,
    p.from, p.to, ...(req.query.sector ? [Number(req.query.sector)] : []),
  );
  audit(req, 'export', 'care_logs', null, p);
  res.type('text/csv').attachment(`soins_${p.from}_${p.to}.csv`).send(toCsv(rows, [
    { label: 'Date', key: 'date' },
    { label: 'Résident', value: (l) => `${l.last_name} ${l.first_name}` },
    { label: 'Chambre', key: 'room' },
    { label: 'Moment', key: 'slot' },
    { label: 'Soin', key: 'label' },
    { label: 'Statut', value: (l) => CARE_STATUS[l.status] || l.status },
    { label: 'Commentaire', key: 'comment' },
    { label: 'Validé par', key: 'author' },
    { label: 'Heure de validation', value: (l) => fr(l.done_at) },
  ]));
});

/** Export complet d'un dossier résident (JSON) — droit d'accès / portabilité */
router.get('/resident/:id/dossier.json', (req, res) => {
  const id = idParam(req.params.id);
  const r = residentOr404(id);
  const data = {
    exported_at: new Date().toISOString(),
    resident: { ...r, devices: parseJson(r.devices, []) },
    care_tasks: q.all('SELECT * FROM care_tasks WHERE resident_id = ?', id),
    care_logs: q.all('SELECT * FROM care_logs WHERE resident_id = ?', id),
    transmissions: q.all('SELECT * FROM transmissions WHERE resident_id = ?', id),
    observations: q.all('SELECT * FROM observations WHERE resident_id = ?', id),
    alerts: q.all('SELECT * FROM alerts WHERE resident_id = ?', id),
    incidents: q.all('SELECT * FROM incidents WHERE resident_id = ?', id),
    wounds: q.all('SELECT * FROM wounds WHERE resident_id = ?', id),
    wound_notes: q.all('SELECT n.* FROM wound_notes n JOIN wounds w ON w.id = n.wound_id WHERE w.resident_id = ?', id),
    assessments: q.all('SELECT * FROM assessments WHERE resident_id = ?', id).map((a) => ({ ...a, answers: parseJson(a.answers, {}) })),
  };
  audit(req, 'export', 'resident', id, { kind: 'dossier_complet' });
  res.attachment(`dossier_${fileSafe(residentLabel(r))}.json`).json(data);
});

export default router;
