// Moteur d'alertes : règles déclenchées à la saisie d'une observation et vérifications périodiques.
// Les seuils sont paramétrables (Paramètres > Seuils d'alerte).
import { q, getSettings } from '../db/index.js';
import { broadcast } from './events.js';
import { notifyAlert } from './notify.js';
import { nowIso, localDate, addDays, daysBetween } from './util.js';

/** 'YYYY-MM-DD' → 'JJ/MM/AAAA' pour les messages */
const frDate = (d) => (d ? d.split('-').reverse().join('/') : '');

const LEVEL_RANK = { info: 0, attention: 1, critique: 2 };

/**
 * Crée une alerte, ou relève le niveau d'une alerte identique encore ouverte (déduplication par rule_key).
 * @returns {object|null} l'alerte créée ou mise à jour
 */
export function raiseAlert({ resident_id = null, rule_key = null, level, title, message = null, source = 'regle', source_id = null, created_by = null }) {
  if (rule_key) {
    const existing = q.get(
      "SELECT * FROM alerts WHERE rule_key = ? AND IFNULL(resident_id, 0) = IFNULL(?, 0) AND status != 'resolue' ORDER BY id DESC LIMIT 1",
      rule_key, resident_id,
    );
    if (existing) {
      if (LEVEL_RANK[level] > LEVEL_RANK[existing.level]) {
        q.run("UPDATE alerts SET level = ?, title = ?, message = ?, status = 'active', source_id = ? WHERE id = ?", level, title, message, source_id, existing.id);
        broadcast('alert', { id: existing.id, resident_id, level });
        notifyAlert({ ...existing, level, title, message });
        return { ...existing, level, title, message };
      }
      return null;
    }
  }
  const id = q.insert('alerts', {
    resident_id, rule_key, level, title, message, source, source_id, created_by, created_at: nowIso(), status: 'active',
  });
  broadcast('alert', { id, resident_id, level });
  const alert = q.get('SELECT * FROM alerts WHERE id = ?', id);
  notifyAlert(alert);
  return alert;
}

export function autoResolve(resident_id, rule_key, note = 'Résolue automatiquement : la situation est revenue à la normale') {
  const r = q.run(
    "UPDATE alerts SET status = 'resolue', resolved_at = ?, note = COALESCE(note, ?) WHERE resident_id = ? AND rule_key = ? AND status != 'resolue'",
    nowIso(), note, resident_id, rule_key,
  );
  if (r.changes) broadcast('alert', { resident_id, resolved: true });
}

const fmt = (n, d = 1) => Number(n).toLocaleString('fr-FR', { maximumFractionDigits: d });

/** Évalue une observation qui vient d'être saisie. Retourne la liste des alertes déclenchées. */
export function evaluateObservation(obs) {
  const t = getSettings().thresholds;
  const out = [];
  const add = (rule_key, level, title, message) => {
    const a = raiseAlert({ resident_id: obs.resident_id, rule_key, level, title, message, source: 'observation', source_id: obs.id, created_by: obs.user_id });
    if (a) out.push(a);
  };
  const v = obs.value;
  switch (obs.type) {
    case 'temperature':
      if (v >= t.temp_critical) add('temp_haute', 'critique', `Fièvre élevée : ${fmt(v)} °C`, 'Prévenir immédiatement l\'infirmier(e).');
      else if (v >= t.temp_high) add('temp_haute', 'attention', `Fièvre : ${fmt(v)} °C`, 'Prévenir l\'infirmier(e), surveiller et hydrater.');
      else if (v < t.temp_low) add('temp_basse', 'attention', `Hypothermie : ${fmt(v)} °C`, 'Réchauffer et prévenir l\'infirmier(e).');
      break;
    case 'spo2':
      if (v < t.spo2_critical) add('spo2_basse', 'critique', `Saturation très basse : ${fmt(v, 0)} %`, 'Prévenir immédiatement l\'infirmier(e).');
      else if (v < t.spo2_low) add('spo2_basse', 'attention', `Saturation basse : ${fmt(v, 0)} %`, 'Contrôler la mesure et prévenir l\'infirmier(e).');
      break;
    case 'tension': {
      const sys = v; const dia = obs.value2;
      if (sys >= t.sys_critical || sys < t.sys_low - 10) add('tension', 'critique', `Tension anormale : ${sys}/${dia ?? '?'} mmHg`, 'Contrôler et prévenir immédiatement l\'infirmier(e).');
      else if (sys >= t.sys_high || (dia && dia >= t.dia_high)) add('tension', 'attention', `Tension élevée : ${sys}/${dia ?? '?'} mmHg`, 'Contrôler au repos et prévenir l\'infirmier(e).');
      else if (sys < t.sys_low) add('tension', 'attention', `Tension basse : ${sys}/${dia ?? '?'} mmHg`, 'Risque de chute : prévenir l\'infirmier(e).');
      break;
    }
    case 'pouls':
      if (v > t.pulse_high) add('pouls', 'attention', `Pouls rapide : ${v} bpm`, 'Contrôler au repos et prévenir l\'infirmier(e).');
      else if (v < t.pulse_low) add('pouls', 'attention', `Pouls lent : ${v} bpm`, 'Contrôler et prévenir l\'infirmier(e).');
      break;
    case 'frequence_respiratoire':
      if (v > t.resp_high) add('respiration', 'attention', `Fréquence respiratoire élevée : ${v}/min`, 'Prévenir l\'infirmier(e).');
      break;
    case 'glycemie':
      if (v < t.gly_low) add('glycemie', 'critique', `Hypoglycémie : ${fmt(v, 2)} g/L`, 'Resucrer selon le protocole et prévenir immédiatement l\'infirmier(e).');
      else if (v > t.gly_high) add('glycemie', 'attention', `Hyperglycémie : ${fmt(v, 2)} g/L`, 'Prévenir l\'infirmier(e).');
      break;
    case 'douleur':
      if (v >= t.pain_critical) add('douleur', 'critique', `Douleur intense : ${v}/10`, 'Prévenir immédiatement l\'infirmier(e) pour évaluation et traitement.');
      else if (v >= t.pain) add('douleur', 'attention', `Douleur : ${v}/10`, 'Prévenir l\'infirmier(e) et réévaluer.');
      break;
    case 'poids':
      checkWeightLoss(obs, t, add);
      break;
    case 'selles':
      autoResolve(obs.resident_id, 'constipation');
      if (v >= 6) {
        const recent = q.get(
          "SELECT COUNT(*) n FROM observations WHERE resident_id = ? AND type = 'selles' AND value >= 6 AND deleted_at IS NULL AND measured_at >= ?",
          obs.resident_id, new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
        ).n;
        if (recent >= 3) add('diarrhee', 'attention', `Diarrhée : ${recent} selles liquides en 24 h`, 'Risque de déshydratation : hydrater, prévenir l\'infirmier(e), précautions complémentaires contact.');
      }
      break;
    case 'urines':
      if (obs.text_value === 'absence') add('retention', 'attention', 'Absence de miction signalée', 'Risque de rétention urinaire : prévenir l\'infirmier(e).');
      break;
    case 'humeur':
      if (obs.text_value === 'agressif') add('comportement', 'info', 'Agressivité signalée', 'Rechercher une cause (douleur, peur, besoin) et transmettre.');
      break;
    default:
      break;
  }
  return out;
}

function checkWeightLoss(obs, t, add) {
  const ref = (fromDays, toDays) => q.get(
    `SELECT value, date FROM observations WHERE resident_id = ? AND type = 'poids' AND deleted_at IS NULL
       AND date BETWEEN ? AND ? ORDER BY ABS(julianday(date) - julianday(?)) LIMIT 1`,
    obs.resident_id, addDays(obs.date, -toDays), addDays(obs.date, -fromDays), addDays(obs.date, -Math.round((fromDays + toDays) / 2)),
  );
  const month = ref(21, 40);
  if (month && month.value > 0) {
    const pct = ((month.value - obs.value) / month.value) * 100;
    if (pct >= t.weight_loss_pct_month) {
      add('perte_poids', pct >= 10 ? 'critique' : 'attention', `Perte de poids : −${fmt(pct)} % en 1 mois`,
        `${fmt(month.value)} kg le ${frDate(month.date)} → ${fmt(obs.value)} kg. Risque de dénutrition : prévenir l'infirmier(e) / la diététicienne.`);
      return;
    }
  }
  const sixMonths = ref(150, 200);
  if (sixMonths && sixMonths.value > 0) {
    const pct = ((sixMonths.value - obs.value) / sixMonths.value) * 100;
    if (pct >= 10) {
      // HAS 2021 : une perte ≥ 15 % en 6 mois est un critère de dénutrition sévère
      const severe = pct >= 15;
      add('perte_poids', severe ? 'critique' : 'attention', `Perte de poids${severe ? ' sévère' : ''} : −${fmt(pct)} % en 6 mois`,
        `${fmt(sixMonths.value)} kg le ${frDate(sixMonths.date)} → ${fmt(obs.value)} kg. Risque de dénutrition : prévenir l'infirmier(e).`);
    }
  }
}

/**
 * Vérifications périodiques (constipation, hydratation, apports alimentaires, chutes répétées).
 * Résout automatiquement les alertes dont la condition n'est plus remplie.
 */
export function runPeriodicChecks() {
  const t = getSettings().thresholds;
  const today = localDate();
  const yesterday = addDays(today, -1);
  const residents = q.all("SELECT id, admission_date, created_at, hydration_target_ml FROM residents WHERE archived = 0 AND status = 'present'");
  let raised = 0;

  for (const r of residents) {
    // 1. Absence de selles depuis N jours
    const lastStool = q.get("SELECT MAX(date) d FROM observations WHERE resident_id = ? AND type = 'selles' AND deleted_at IS NULL", r.id).d;
    const since = lastStool || r.admission_date || r.created_at.slice(0, 10);
    const days = daysBetween(since, today);
    if (days >= t.no_stool_days) {
      const a = raiseAlert({
        resident_id: r.id, rule_key: 'constipation', level: days >= t.no_stool_days + 2 ? 'critique' : 'attention',
        title: `Pas de selles depuis ${days} jours`,
        message: lastStool ? `Dernières selles notées le ${frDate(lastStool)}. Prévenir l'infirmier(e), favoriser l'hydratation et la mobilisation.` : 'Aucune selle enregistrée. Vérifier et transmettre.',
      });
      if (a) raised++;
    } else {
      autoResolve(r.id, 'constipation');
    }

    // 2. Hydratation insuffisante hier (si le suivi hydrique est actif pour ce résident)
    const tracked = q.get("SELECT COUNT(*) n FROM observations WHERE resident_id = ? AND type = 'hydratation' AND deleted_at IS NULL AND date >= ?", r.id, addDays(today, -7)).n;
    if (tracked) {
      const total = q.get("SELECT COALESCE(SUM(value), 0) s FROM observations WHERE resident_id = ? AND type = 'hydratation' AND deleted_at IS NULL AND date = ?", r.id, yesterday).s;
      if (total < t.hydration_min_ml) {
        const a = raiseAlert({
          resident_id: r.id, rule_key: 'hydratation', level: total < t.hydration_min_ml / 2 ? 'critique' : 'attention',
          title: `Hydratation insuffisante hier : ${total} mL`,
          message: `Objectif du résident : ${r.hydration_target_ml} mL/jour. Proposer à boire régulièrement, prévenir l'infirmier(e).`,
        });
        if (a) raised++;
      } else {
        autoResolve(r.id, 'hydratation');
      }
    }

    // 3. Apports alimentaires insuffisants hier (moyenne des repas principaux)
    const meals = q.all("SELECT value FROM observations WHERE resident_id = ? AND type = 'repas' AND deleted_at IS NULL AND date = ? AND text_value IN ('petit_dejeuner','dejeuner','diner')", r.id, yesterday);
    if (meals.length >= 2) {
      const avg = meals.reduce((s, m) => s + m.value, 0) / meals.length;
      if (avg < t.meal_min_pct) {
        const a = raiseAlert({
          resident_id: r.id, rule_key: 'apports', level: 'attention',
          title: `Apports alimentaires faibles hier (${Math.round(avg)} % en moyenne)`,
          message: 'Rechercher une cause (douleur dentaire, texture, humeur), proposer des alternatives, enrichir, transmettre.',
        });
        if (a) raised++;
      } else {
        autoResolve(r.id, 'apports');
      }
    }

    // 4. Chutes répétées sur 30 jours
    const falls = q.get("SELECT COUNT(*) n FROM incidents WHERE resident_id = ? AND type = 'chute' AND deleted_at IS NULL AND occurred_at >= ?", r.id, new Date(Date.now() - 30 * 86400000).toISOString()).n;
    if (falls >= t.falls_30_days) {
      const a = raiseAlert({
        resident_id: r.id, rule_key: 'chutes_repetees', level: 'attention',
        title: `${falls} chutes en 30 jours`,
        message: 'Réévaluer le risque de chute (chaussage, environnement, traitements, éclairage), en parler en équipe.',
      });
      if (a) raised++;
    } else {
      autoResolve(r.id, 'chutes_repetees', 'Résolue automatiquement : moins de chutes sur les 30 derniers jours');
    }
  }
  return raised;
}
