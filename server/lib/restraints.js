// Contentions physiques : état de la surveillance, rappels et alertes.
// Référence : ANAES/HAS 2000, « Limiter les risques de la contention physique de la personne âgée ».
//  - prescription médicale motivée, réévaluée au moins toutes les 24 h ;
//  - surveillance programmée (au moins toutes les heures), détacher et mobiliser régulièrement ;
//  - information du résident et des proches ; annexe au contrat de séjour réévaluée tous les 6 mois.
import { q } from '../db/index.js';
import { nowIso, parseJson, localDate } from './util.js';
import { RESTRAINT_TYPES, RESTRAINT_CHECK_ITEMS } from './catalog.js';
import { notify, staffForResident } from './notify.js';
import { raiseAlert, autoResolve } from './alerts.js';
import { broadcast } from './events.js';

const MINUTE = 60000;
const REMIND_GRACE_MIN = 10;

export const RESTRAINT_SELECT = `
  SELECT r.*, res.first_name AS resident_first_name, res.last_name AS resident_last_name, res.room AS resident_room,
         res.sex AS sex, res.sector_id AS resident_sector_id, res.status AS resident_status,
         (SELECT MAX(c.checked_at) FROM restraint_checks c WHERE c.restraint_id = r.id) AS last_check_at,
         (SELECT MAX(c.checked_at) FROM restraint_checks c WHERE c.restraint_id = r.id AND json_extract(c.items, '$.mobilisation') = 1) AS last_release_at,
         (SELECT COUNT(*) FROM restraint_checks c WHERE c.restraint_id = r.id AND c.checked_at >= ?) AS checks_24h,
         (SELECT COUNT(*) FROM restraint_checks c WHERE c.restraint_id = r.id AND c.anomaly = 1 AND c.checked_at >= ?) AS anomalies_24h
  FROM restraints r JOIN residents res ON res.id = r.resident_id`;

const maxIso = (...xs) => xs.filter(Boolean).sort().pop() || null;

/** Six mois après une date 'YYYY-MM-DD' */
function plusSixMonths(d) {
  const [y, m, dd] = d.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + 6, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(dd, last));
  return t.toISOString().slice(0, 10);
}

/** Ajoute l'état calculé : prochain contrôle, retards, prescription expirée, annexe à réévaluer. */
export function formatRestraint(r, now = new Date()) {
  if (!r) return r;
  const t = now.getTime();
  const out = { ...r, applied: !!r.applied, informed_resident: !!r.informed_resident, informed_family: !!r.informed_family };
  delete out.reminded_at; delete out.release_reminded_at;
  out.expired = r.status === 'active' && Date.parse(r.valid_until) < t;
  out.expires_in_minutes = Math.round((Date.parse(r.valid_until) - t) / MINUTE);
  out.annex_review_date = r.annex_date ? plusSixMonths(r.annex_date) : null;
  out.annex_due = r.status === 'active' && (!r.annex_date || out.annex_review_date <= localDate(now));
  out.due_at = null; out.overdue_minutes = 0; out.release_due_at = null; out.release_overdue_minutes = 0;
  if (r.status === 'active' && r.applied) {
    const ref = maxIso(r.last_check_at, r.applied_since);
    if (ref) {
      out.due_at = new Date(Date.parse(ref) + r.check_minutes * MINUTE).toISOString();
      out.overdue_minutes = Math.max(0, Math.floor((t - Date.parse(out.due_at)) / MINUTE));
    }
    if (r.release_minutes) {
      const rel = maxIso(r.last_release_at, r.applied_since);
      if (rel) {
        out.release_due_at = new Date(Date.parse(rel) + r.release_minutes * MINUTE).toISOString();
        out.release_overdue_minutes = Math.max(0, Math.floor((t - Date.parse(out.release_due_at)) / MINUTE));
      }
    }
  }
  return out;
}

export function listRestraints({ status = 'active', sector = null, residentId = null, now = new Date() } = {}) {
  const where = ['res.archived = 0'];
  const params = [];
  if (status !== 'all') { where.push('r.status = ?'); params.push(status); }
  if (sector) { where.push('res.sector_id = ?'); params.push(Number(sector)); }
  if (residentId) { where.push('r.resident_id = ?'); params.push(Number(residentId)); }
  const since = new Date(now.getTime() - 24 * 3600 * 1000).toISOString();
  return q.all(
    `${RESTRAINT_SELECT} WHERE ${where.join(' AND ')}
     ORDER BY r.status, r.applied DESC, CAST(res.room AS INTEGER), res.room, r.id`, since, since, ...params,
  ).map((r) => formatRestraint(r, now));
}

export function getRestraint(id, now = new Date()) {
  const since = new Date(now.getTime() - 24 * 3600 * 1000).toISOString();
  return formatRestraint(q.get(`${RESTRAINT_SELECT} WHERE r.id = ?`, since, since, id), now);
}

export function logEvent(restraintId, userId, action, details = null) {
  q.insert('restraint_events', {
    restraint_id: restraintId, user_id: userId, action, details: details ? JSON.stringify(details) : null, created_at: nowIso(),
  });
}

/** Libellé court du dispositif : « Barrières de lit (la nuit) » */
export function restraintLabel(r) {
  return RESTRAINT_TYPES[r.type]?.label || 'Contention';
}

export const expiryRuleKey = (id) => `contention_prescription_${id}`;
export const anomalyRuleKey = (id) => `contention_anomalie_${id}`;

/** Résout les alertes liées à une contention (reconduction, arrêt). */
export function resolveRestraintAlerts(r, { expiry = true, anomaly = false, note } = {}) {
  if (expiry) autoResolve(r.resident_id, expiryRuleKey(r.id), note || 'Résolue : prescription reconduite ou contention arrêtée');
  if (anomaly) autoResolve(r.resident_id, anomalyRuleKey(r.id), note || 'Résolue : contention arrêtée');
}

/** Points de surveillance non conformes d'un contrôle */
export function checkProblems(items) {
  return Object.entries(RESTRAINT_CHECK_ITEMS)
    .filter(([k, def]) => def.kind === 'state' && items[k] === false)
    .map(([k]) => k);
}

/**
 * Tâche à la minute : rappels de surveillance et de mobilisation, alertes de prescription expirée.
 * Retourne le nombre de rappels et d'alertes émis.
 */
export function restraintReminders(now = new Date()) {
  let n = 0;
  const since = new Date(now.getTime() - 24 * 3600 * 1000).toISOString();
  const rows = q.all(
    `${RESTRAINT_SELECT} WHERE r.status = 'active' AND res.archived = 0 AND res.status = 'present'`, since, since,
  );
  for (const row of rows) {
    const r = formatRestraint(row, now);
    const where = r.resident_room ? ` — chambre ${r.resident_room}` : '';
    // 1. Contrôle en retard
    if (r.applied && r.overdue_minutes >= REMIND_GRACE_MIN) {
      const ref = maxIso(row.last_check_at, row.applied_since);
      if (!row.reminded_at || row.reminded_at < ref) {
        q.run('UPDATE restraints SET reminded_at = ? WHERE id = ?', now.toISOString(), r.id);
        const since = Math.round((now.getTime() - Date.parse(ref)) / MINUTE);
        notify(staffForResident(r.resident_id, 'restraints.check'), 'reminder', {
          title: `Surveillance de contention${where}`,
          body: `${restraintLabel(r)} : dernier contrôle il y a ${since >= 120 ? `${Math.floor(since / 60)} h ${String(since % 60).padStart(2, '0')}` : `${since} min`}. Passez voir le résident.`,
          url: '/#/contentions',
          tag: `contention-${r.id}`,
        }, { urgency: 'high', ttl: 1800, topic: `cont${r.id}`, now });
        n++;
      }
    }
    // 2. Détacher et mobiliser
    if (r.applied && r.release_due_at && r.release_overdue_minutes >= REMIND_GRACE_MIN) {
      const ref = maxIso(row.last_release_at, row.applied_since);
      if (!row.release_reminded_at || row.release_reminded_at < ref) {
        q.run('UPDATE restraints SET release_reminded_at = ? WHERE id = ?', now.toISOString(), r.id);
        notify(staffForResident(r.resident_id, 'restraints.check'), 'reminder', {
          title: `Détacher et mobiliser${where}`,
          body: `${restraintLabel(r)} en place depuis plus de ${Math.round(r.release_minutes / 60)} h sans mobilisation.`,
          url: '/#/contentions',
          tag: `contention-mob-${r.id}`,
        }, { urgency: 'high', ttl: 1800, topic: `contm${r.id}`, now });
        n++;
      }
    }
    // 3. Prescription expirée : une alerte par échéance (pas de nouvelle alerte si l'équipe l'a déjà traitée)
    if (r.expired) {
      const already = q.get('SELECT 1 FROM alerts WHERE rule_key = ? AND resident_id = ? AND created_at >= ?', expiryRuleKey(r.id), r.resident_id, r.valid_until);
      if (!already) {
        const a = raiseAlert({
          resident_id: r.resident_id, rule_key: expiryRuleKey(r.id), level: 'attention', source: 'contention', source_id: r.id,
          title: `Contention : prescription à réévaluer (${restraintLabel(r).toLowerCase()})`,
          message: `La prescription de ${r.prescriber} est arrivée à échéance. La contention doit être réévaluée par le médecin et l'équipe, puis reconduite par écrit ou arrêtée (recommandations ANAES/HAS).`,
        });
        if (a) { broadcast('restraint', { id: r.id, resident_id: r.resident_id }); n++; }
      }
    }
  }
  return n;
}

/** Contentions en cours avec les contrôles d'une période (fiche de relève) */
export function restraintPeriodSummary(fromIso, toIso, sector = null) {
  return listRestraints({ status: 'active', sector }).map((r) => ({
    ...r,
    period_checks: q.get('SELECT COUNT(*) n FROM restraint_checks WHERE restraint_id = ? AND checked_at >= ? AND checked_at < ?', r.id, fromIso, toIso).n,
    period_anomalies: q.all('SELECT checked_at, comment, items FROM restraint_checks WHERE restraint_id = ? AND anomaly = 1 AND checked_at >= ? AND checked_at < ? ORDER BY checked_at', r.id, fromIso, toIso)
      .map((c) => ({ ...c, items: parseJson(c.items, {}) })),
  }));
}
