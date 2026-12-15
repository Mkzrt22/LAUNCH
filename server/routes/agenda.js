// Agenda des résidents : consultations, examens, hospitalisations programmées, sorties, visites…
import { Router } from 'express';
import crypto from 'node:crypto';
import { q } from '../db/index.js';
import { requirePerm } from '../lib/auth.js';
import { audit, diffFields } from '../lib/audit.js';
import { validate, idParam, isDate } from '../lib/validate.js';
import { HttpError, nowIso, localDate, addDays, daysBetween } from '../lib/util.js';
import { APPOINTMENT_KINDS, APPOINTMENT_TRANSPORTS, APPOINTMENT_PREP } from '../lib/catalog.js';
import { residentOr404 } from '../lib/helpers.js';
import { broadcast } from '../lib/events.js';
import {
  computeTimes, appointmentsBetween, formatAppointment, resetReminders, APPOINTMENT_SELECT,
} from '../lib/agenda.js';

const router = Router();

const schema = {
  resident_id: { type: 'int', required: true, min: 1, label: 'Résident' },
  kind: { type: 'enum', values: Object.keys(APPOINTMENT_KINDS), required: true, label: 'Type' },
  title: { type: 'string', required: true, max: 160, label: 'Motif' },
  practitioner: { type: 'string', nullable: true, max: 120, label: 'Praticien / intervenant' },
  location: { type: 'string', nullable: true, max: 200, label: 'Lieu' },
  date: { type: 'date', required: true, label: 'Date' },
  time: { type: 'time', nullable: true, label: 'Heure' },
  end_date: { type: 'date', nullable: true, label: 'Date de retour' },
  end_time: { type: 'time', nullable: true, label: 'Heure de fin / de retour' },
  departure_time: { type: 'time', nullable: true, label: 'Heure de départ' },
  transport: { type: 'enum', values: Object.keys(APPOINTMENT_TRANSPORTS), default: 'aucun', label: 'Transport' },
  transport_booked: { type: 'bool', default: false, label: 'Transport réservé' },
  escort: { type: 'string', nullable: true, max: 120, label: 'Accompagnant' },
  prep: { type: 'json', max: 2000, default: () => ({}), label: 'Préparation' },
  notes: { type: 'text', nullable: true, max: 2000, label: 'Consignes' },
  remind_minutes: { type: 'int', nullable: true, min: 0, max: 24 * 60, label: 'Rappel' },
};

/** Normalise la liste de préparation : { élément connu: booléen } */
function cleanPrep(prep) {
  if (prep === null || prep === undefined) return {};
  const out = {};
  if (Array.isArray(prep)) {
    for (const k of prep) if (APPOINTMENT_PREP[k]) out[k] = false;
    return out;
  }
  if (typeof prep !== 'object') throw new HttpError(400, '« Préparation » : format invalide');
  for (const [k, v] of Object.entries(prep)) {
    if (!APPOINTMENT_PREP[k]) throw new HttpError(400, `« Préparation » : élément inconnu (${k})`);
    out[k] = !!v;
  }
  return out;
}

/** Contrôles de cohérence entre champs */
function checkConsistency(a) {
  if (a.end_date && a.end_date < a.date) throw new HttpError(400, 'La date de retour ne peut pas précéder la date du rendez-vous');
  if (a.end_date && daysBetween(a.date, a.end_date) > 90) throw new HttpError(400, 'Une absence programmée ne peut pas dépasser 90 jours');
  if (a.end_time && !a.time && !a.end_date) throw new HttpError(400, "Indiquez l'heure de début avant l'heure de fin");
  if (a.time && a.end_time && (!a.end_date || a.end_date === a.date) && a.end_time <= a.time) {
    throw new HttpError(400, "L'heure de fin doit suivre l'heure de début");
  }
  if (a.departure_time && a.time && a.departure_time > a.time) {
    throw new HttpError(400, "L'heure de départ doit précéder l'heure du rendez-vous");
  }
}

function getOr404(id) {
  const a = q.get(`${APPOINTMENT_SELECT} WHERE a.id = ?`, id);
  if (!a) throw new HttpError(404, 'Rendez-vous introuvable');
  return a;
}

function changed(a) {
  broadcast('appointment', { id: a.id, resident_id: a.resident_id });
}

// ── Lecture ───────────────────────────────────────────────────────────

router.get('/', (req, res) => {
  const from = isDate(req.query.from) ? req.query.from : localDate();
  const to = isDate(req.query.to) ? req.query.to : addDays(from, 6);
  if (to < from) throw new HttpError(400, 'Période invalide');
  if (daysBetween(from, to) > 92) throw new HttpError(400, 'Période limitée à 3 mois');
  const kind = APPOINTMENT_KINDS[req.query.kind] ? req.query.kind : null;
  res.json(appointmentsBetween(from, to, {
    sector: req.query.sector ? Number(req.query.sector) || null : null,
    residentId: req.query.resident_id ? Number(req.query.resident_id) || null : null,
    includeCancelled: req.query.include_cancelled === '1',
    kind,
  }));
});

/** Historique et rendez-vous à venir d'un résident */
router.get('/resident/:id', (req, res) => {
  const id = idParam(req.params.id);
  residentOr404(id);
  const today = localDate();
  const upcoming = q.all(
    `${APPOINTMENT_SELECT} WHERE a.resident_id = ? AND COALESCE(a.end_date, a.date) >= ? AND a.status != 'annule'
     ORDER BY a.date, COALESCE(a.departure_time, a.time, '00:00') LIMIT 100`, id, today,
  ).map(formatAppointment);
  const past = q.all(
    `${APPOINTMENT_SELECT} WHERE a.resident_id = ? AND (COALESCE(a.end_date, a.date) < ? OR a.status = 'annule')
     ORDER BY a.date DESC, a.time DESC LIMIT 100`, id, today,
  ).map(formatAppointment);
  res.json({ upcoming, past });
});

router.get('/:id', (req, res) => {
  res.json(formatAppointment(getOr404(idParam(req.params.id))));
});

// ── Création (avec répétition éventuelle) ───────────────────────────

const REPEAT = { week: 7, '2weeks': 14, month: 'month' };

function shiftDate(date, every, i) {
  if (every === 'month') {
    const [y, m, d] = date.split('-').map(Number);
    const target = new Date(Date.UTC(y, m - 1 + i, 1));
    const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
    target.setUTCDate(Math.min(d, last));
    return target.toISOString().slice(0, 10);
  }
  return addDays(date, every * i);
}

router.post('/', requirePerm('agenda.write'), (req, res) => {
  const body = validate(schema, req.body || {});
  const resident = residentOr404(body.resident_id);
  if (resident.archived) throw new HttpError(400, 'Ce dossier est archivé');
  body.prep = cleanPrep(body.prep);
  checkConsistency(body);
  if (body.date < addDays(localDate(), -31)) throw new HttpError(400, 'Date trop ancienne');

  const repeat = req.body?.repeat || null;
  let count = 1;
  let every = null;
  if (repeat) {
    every = REPEAT[repeat.every];
    count = Number(repeat.count);
    if (!every || !Number.isInteger(count) || count < 2 || count > 52) throw new HttpError(400, 'Répétition invalide (2 à 52 fois)');
    if (body.end_date) throw new HttpError(400, 'Une absence de plusieurs jours ne peut pas être répétée');
  }
  const seriesId = count > 1 ? crypto.randomUUID() : null;
  const now = nowIso();
  const ids = q.tx(() => {
    const out = [];
    for (let i = 0; i < count; i++) {
      const a = { ...body, date: every ? shiftDate(body.date, every, i) : body.date };
      out.push(q.insert('appointments', {
        ...a, ...computeTimes(a), prep: JSON.stringify(a.prep), series_id: seriesId,
        created_by: req.user.id, created_at: now, updated_by: req.user.id, updated_at: now,
      }));
    }
    return out;
  });
  audit(req, 'create', 'appointment', ids[0], { resident_id: body.resident_id, kind: body.kind, count });
  broadcast('appointment', { id: ids[0], resident_id: body.resident_id });
  res.status(201).json({ ...formatAppointment(getOr404(ids[0])), created: ids.length });
});

// ── Modification ──────────────────────────────────────────────────────

router.patch('/:id', requirePerm('agenda.write'), (req, res) => {
  const id = idParam(req.params.id);
  const before = getOr404(id);
  const body = validate({ ...schema, resident_id: { ...schema.resident_id, required: false } }, req.body || {}, { partial: true });
  delete body.resident_id; // un rendez-vous ne change pas de résident
  if (body.prep !== undefined) body.prep = cleanPrep(body.prep);
  const merged = { ...before, ...body, prep: body.prep ?? before.prep };
  checkConsistency(merged);
  const timesChanged = ['date', 'time', 'departure_time', 'remind_minutes'].some((k) => k in body && body[k] !== before[k]);
  const update = { ...body, updated_by: req.user.id, updated_at: nowIso() };
  if (body.prep !== undefined) update.prep = JSON.stringify(body.prep);
  Object.assign(update, computeTimes(merged));
  q.update('appointments', id, update);
  if (timesChanged) resetReminders(id);
  audit(req, 'update', 'appointment', id, { fields: diffFields(before, body) });
  changed(before);
  res.json(formatAppointment(getOr404(id)));
});

/** Coche / décoche un élément de préparation (toute l'équipe) */
router.post('/:id/prep', requirePerm('agenda.write'), (req, res) => {
  const id = idParam(req.params.id);
  const a = getOr404(id);
  const { item, done } = validate({
    item: { type: 'enum', values: Object.keys(APPOINTMENT_PREP), required: true, label: 'Élément' },
    done: { type: 'bool', required: true, label: 'Fait' },
  }, req.body || {});
  const prep = formatAppointment(a).prep;
  if (!(item in prep)) throw new HttpError(400, "Cet élément ne fait pas partie de la préparation de ce rendez-vous");
  prep[item] = done;
  q.run('UPDATE appointments SET prep = ?, updated_by = ?, updated_at = ? WHERE id = ?', JSON.stringify(prep), req.user.id, nowIso(), id);
  changed(a);
  res.json(formatAppointment(getOr404(id)));
});

/** Rendez-vous réalisé, avec le retour (compte rendu, consignes) */
router.post('/:id/done', requirePerm('agenda.write'), (req, res) => {
  const id = idParam(req.params.id);
  const a = getOr404(id);
  if (a.status === 'annule') throw new HttpError(409, 'Ce rendez-vous a été annulé');
  const { outcome } = validate({ outcome: { type: 'text', nullable: true, max: 2000, label: 'Retour' } }, req.body || {});
  const now = nowIso();
  q.run("UPDATE appointments SET status = 'fait', outcome = ?, done_by = ?, done_at = ?, updated_by = ?, updated_at = ? WHERE id = ?",
    outcome ?? null, req.user.id, now, req.user.id, now, id);
  audit(req, 'complete', 'appointment', id);
  changed(a);
  res.json(formatAppointment(getOr404(id)));
});

/** Annulation (avec le motif) ; series = true annule aussi les rendez-vous suivants de la série */
router.post('/:id/cancel', requirePerm('agenda.write'), (req, res) => {
  const id = idParam(req.params.id);
  const a = getOr404(id);
  const { reason, series } = validate({
    reason: { type: 'string', nullable: true, max: 300, label: "Motif d'annulation" },
    series: { type: 'bool', default: false, label: 'Série' },
  }, req.body || {});
  const now = nowIso();
  const r = series && a.series_id
    ? q.run("UPDATE appointments SET status = 'annule', cancel_reason = ?, updated_by = ?, updated_at = ? WHERE series_id = ? AND date >= ? AND status = 'prevu'",
      reason ?? null, req.user.id, now, a.series_id, a.date)
    : q.run("UPDATE appointments SET status = 'annule', cancel_reason = ?, updated_by = ?, updated_at = ? WHERE id = ?",
      reason ?? null, req.user.id, now, id);
  audit(req, 'cancel', 'appointment', id, { count: r.changes });
  changed(a);
  res.json({ ...formatAppointment(getOr404(id)), cancelled: r.changes });
});

/** Revenir à « prévu » (erreur de saisie) */
router.post('/:id/reopen', requirePerm('agenda.write'), (req, res) => {
  const id = idParam(req.params.id);
  const a = getOr404(id);
  q.run("UPDATE appointments SET status = 'prevu', done_by = NULL, done_at = NULL, cancel_reason = NULL, updated_by = ?, updated_at = ? WHERE id = ?",
    req.user.id, nowIso(), id);
  audit(req, 'reopen', 'appointment', id);
  changed(a);
  res.json(formatAppointment(getOr404(id)));
});

router.delete('/:id', requirePerm('agenda.delete'), (req, res) => {
  const id = idParam(req.params.id);
  const a = getOr404(id);
  const r = req.query.series === '1' && a.series_id
    ? q.run('DELETE FROM appointments WHERE series_id = ? AND date >= ?', a.series_id, a.date)
    : q.run('DELETE FROM appointments WHERE id = ?', id);
  audit(req, 'delete', 'appointment', id, { resident_id: a.resident_id, count: r.changes });
  changed(a);
  res.json({ ok: true, deleted: r.changes });
});

export default router;
