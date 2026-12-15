// Suivi nutritionnel : pesées, IMC, apports des repas et aide au repérage de la dénutrition.
//
// Référence : HAS, « Diagnostic de la dénutrition chez la personne de 70 ans et plus », novembre 2021.
//  - Diagnostic : au moins 1 critère phénotypique ET au moins 1 critère étiologique.
//  - Phénotypiques : perte de poids ≥ 5 % en 1 mois, ou ≥ 10 % en 6 mois, ou ≥ 10 % par rapport au poids
//    habituel ; IMC < 22 kg/m² ; sarcopénie confirmée (EWGSOP 2019).
//  - Étiologiques : prise alimentaire réduite d'au moins 50 % pendant plus d'1 semaine, ou toute réduction
//    pendant plus de 2 semaines ; absorption réduite ; situation pathologique (aiguë, chronique, maligne).
//  - Sévérité (1 critère suffit) : IMC < 20 ; perte ≥ 10 % en 1 mois, ≥ 15 % en 6 mois ou ≥ 15 % par rapport
//    au poids habituel ; albuminémie ≤ 30 g/L.
//  - En situation d'obésité (IMC ≥ 30), l'IMC n'est pas un critère.
//  - Surveillance en EHPAD : poids à l'entrée puis au moins une fois par mois ; au moins une fois par semaine
//    en cas d'événement intercurrent ou de baisse de l'appétit ou des apports.
// Avant 70 ans, les seuils d'IMC de l'adulte s'appliquent (HAS 2019 : < 18,5 ; sévère ≤ 17).
//
// L'application calcule les critères mesurables (poids, IMC, apports tracés) : c'est une aide au repérage.
// Le diagnostic est posé par le médecin ; l'infirmier(e) consigne le bilan et sa conclusion.
import { q } from '../db/index.js';
import { localDate, addDays, daysBetween, parseJson } from './util.js';

export const HAS = {
  loss1m: 5, loss6m: 10, lossUsual: 10,
  severeLoss1m: 10, severeLoss6m: 15, severeLossUsual: 15,
  bmi70: 22, severeBmi70: 20, bmiAdult: 18.5, severeBmiAdult: 17, obesity: 30,
  albumin: 30,
  intakeWeek: 50, // moyenne des repas principaux sur 7 jours (part de la portion servie)
  intakeTwoWeeks: 75, // repère retenu pour « toute réduction » prolongée : moyenne sur 14 jours
  minMeals7: 10, minMeals14: 20,
  gripF: 16, gripM: 27, chairStand: 15, calf: 31,
  assessmentValidityDays: 180,
};

const MAIN_MEALS = ['petit_dejeuner', 'dejeuner', 'diner'];
const round1 = (v) => (v === null || v === undefined ? null : Math.round(v * 10) / 10);
/** Nombre à la française : virgule décimale et vrai signe moins (−6,1) */
const fr = (v) => String(v).replace('-', '\u2212').replace('.', ',');
const pctChange = (from, to) => (from > 0 ? ((to - from) / from) * 100 : null);

export function ageAt(birthDate, day) {
  if (!birthDate) return null;
  const [y, m, d] = birthDate.split('-').map(Number);
  const [ty, tm, td] = day.split('-').map(Number);
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
}

export function bmiOf(weightKg, heightCm) {
  if (!weightKg || !heightCm) return null;
  const m = heightCm / 100;
  return weightKg / (m * m);
}

/** Taille estimée à partir de la hauteur talon-genou (formule de Chumlea, reprise par la HAS) */
export function chumleaHeight(sex, age, kneeHeightCm) {
  if (!kneeHeightCm || !age || !['F', 'M'].includes(sex)) return null;
  const h = sex === 'F' ? 84.88 - 0.24 * age + 1.83 * kneeHeightCm : 64.19 - 0.04 * age + 2.03 * kneeHeightCm;
  return round1(h);
}

/** Sarcopénie (EWGSOP 2019) à partir des mesures : force réduite ET masse musculaire réduite (tour de mollet) */
export function sarcopeniaFromMeasures({ sex, grip_kg: grip, chair_stand_s: chair, calf_cm: calf }) {
  const gripLow = grip !== null && grip !== undefined ? grip < (sex === 'M' ? HAS.gripM : HAS.gripF) : null;
  const chairLow = chair !== null && chair !== undefined ? chair > HAS.chairStand : null;
  const strength = gripLow === true || chairLow === true ? true : gripLow === false || chairLow === false ? false : null;
  const mass = calf !== null && calf !== undefined ? calf < HAS.calf : null;
  if (strength === false || mass === false) return { value: 0, strength, mass };
  if (strength && mass) return { value: 1, strength, mass };
  return { value: null, strength, mass };
}

/** Poids de référence le plus proche de « date − jours visés », dans la fenêtre [min, max] jours avant */
function reference(weights, last, minDays, maxDays, targetDays) {
  let best = null;
  for (const w of weights) {
    const d = daysBetween(w.date, last.date);
    if (d < minDays || d > maxDays) continue;
    if (!best || Math.abs(d - targetDays) < Math.abs(daysBetween(best.date, last.date) - targetDays)) best = w;
  }
  return best;
}

const criterion = (key, label, met, detail, extra = {}) => ({ key, label, met, detail, ...extra });

/**
 * État nutritionnel d'un résident.
 * @param {object} r résident (id, sex, birth_date, height_cm, usual_weight_kg…)
 * @param {{ weights: Array<{value, date}>, meals: Array<{value, date}>, assessment: object|null, today: string }} data
 */
export function nutritionStatus(r, { weights, meals, assessment, today }) {
  const sorted = [...weights].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const last = sorted.at(-1) || null;
  const age = ageAt(r.birth_date, today);
  const senior = age === null || age >= 70;
  const bmiLimit = senior ? HAS.bmi70 : HAS.bmiAdult;
  const severeBmiLimit = senior ? HAS.severeBmi70 : HAS.severeBmiAdult;

  // ── Poids ──
  const weight = { last, previous: sorted.length > 1 ? sorted.at(-2) : null, count: sorted.length };
  if (last) {
    const m1 = reference(sorted, last, 21, 40, 30);
    const m6 = reference(sorted, last, 150, 200, 182);
    weight.ref1m = m1;
    weight.ref6m = m6;
    weight.change1m_pct = m1 ? round1(pctChange(m1.value, last.value)) : null;
    weight.change6m_pct = m6 ? round1(pctChange(m6.value, last.value)) : null;
    weight.change_usual_pct = r.usual_weight_kg ? round1(pctChange(r.usual_weight_kg, last.value)) : null;
    weight.change_previous_kg = weight.previous ? round1(last.value - weight.previous.value) : null;
  }
  const bmi = last ? round1(bmiOf(last.value, r.height_cm)) : null;
  const obese = bmi !== null && bmi >= HAS.obesity;

  // ── Apports (repas principaux, jours complets) ──
  const window = (days) => {
    const from = addDays(today, -days);
    const list = meals.filter((m) => m.date >= from && m.date < today);
    return { avg: list.length ? Math.round(list.reduce((s, m) => s + m.value, 0) / list.length) : null, n: list.length };
  };
  const w7 = window(7);
  const w14 = window(14);
  const intake = { avg7: w7.avg, n7: w7.n, avg14: w14.avg, n14: w14.n };
  const intakeKnown = w7.n >= HAS.minMeals7 || w14.n >= HAS.minMeals14;
  const lowWeek = w7.n >= HAS.minMeals7 && w7.avg <= HAS.intakeWeek;
  const lowTwoWeeks = w14.n >= HAS.minMeals14 && w14.avg < HAS.intakeTwoWeeks;

  // ── Bilan infirmier récent (critères cliniques) ──
  const a = assessment && daysBetween(assessment.assessed_at, today) <= HAS.assessmentValidityDays ? assessment : null;
  const yesNo = (v) => (v === null || v === undefined ? null : !!v);

  // ── Critères phénotypiques ──
  const losses = [];
  if (weight.change1m_pct !== null && weight.change1m_pct <= -HAS.loss1m) losses.push(`${fr(weight.change1m_pct)} % en 1 mois`);
  if (weight.change6m_pct !== null && weight.change6m_pct <= -HAS.loss6m) losses.push(`${fr(weight.change6m_pct)} % en 6 mois`);
  if (weight.change_usual_pct !== null && weight.change_usual_pct <= -HAS.lossUsual) losses.push(`${fr(weight.change_usual_pct)} % par rapport au poids habituel`);
  const lossKnown = weight.change1m_pct !== null || weight.change6m_pct !== null || weight.change_usual_pct !== null;
  const phenotypic = [
    criterion('perte_poids', 'Perte de poids', losses.length ? true : lossKnown ? false : null,
      losses.length ? losses.join(' ; ') : lossKnown ? 'Pas de perte significative' : 'Pas de pesée de référence (il y a 1 ou 6 mois) ni de poids habituel',
      { threshold: `≥ ${HAS.loss1m} % en 1 mois, ≥ ${HAS.loss6m} % en 6 mois ou ≥ ${HAS.lossUsual} % du poids habituel` }),
    criterion('imc', 'IMC', obese ? false : bmi === null ? null : bmi < bmiLimit,
      bmi === null ? (r.height_cm ? 'Pas de poids enregistré' : 'Taille à renseigner') : obese ? `${fr(bmi)} kg/m² : obésité, l'IMC n'est pas un critère` : `${fr(bmi)} kg/m²`,
      { threshold: `< ${fr(bmiLimit)} kg/m²${senior ? '' : ' (adulte de moins de 70 ans)'}` }),
    criterion('sarcopenie', 'Sarcopénie confirmée', a ? yesNo(a.sarcopenia) : null,
      a ? (a.sarcopenia === null || a.sarcopenia === undefined ? 'Non évaluée au dernier bilan' : a.sarcopenia ? 'Oui (bilan)' : 'Non (bilan)') : 'À évaluer : force de préhension ou levers de chaise, et masse musculaire',
      { clinical: true }),
  ];

  // ── Critères étiologiques ──
  const intakeDetail = intakeKnown
    ? `Repas principaux : ${w7.avg ?? '—'} % en moyenne sur 7 jours, ${w14.avg ?? '—'} % sur 14 jours`
    : `Pas assez de repas tracés (${w14.n} sur 14 jours)`;
  const etiologic = [
    criterion('apports', 'Apports alimentaires réduits', lowWeek || lowTwoWeeks ? true : intakeKnown ? false : null, intakeDetail,
      { threshold: `≤ ${HAS.intakeWeek} % sur 7 jours ou < ${HAS.intakeTwoWeeks} % sur 14 jours (repère)` }),
    criterion('absorption', 'Absorption réduite', a ? yesNo(a.malabsorption) : null,
      a ? (a.malabsorption === null || a.malabsorption === undefined ? 'Non évaluée' : a.malabsorption ? 'Oui (bilan)' : 'Non (bilan)') : 'À évaluer (malabsorption, maldigestion)', { clinical: true }),
    criterion('pathologie', 'Situation pathologique', a ? yesNo(a.pathology) : null,
      a ? (a.pathology ? `Oui${a.pathology_note ? ` : ${a.pathology_note}` : ''}` : a.pathology === 0 ? 'Non (bilan)' : 'Non évaluée') : 'À évaluer (pathologie aiguë, chronique ou maligne évolutive)', { clinical: true }),
  ];

  // ── Sévérité ──
  const severeLosses = [];
  if (weight.change1m_pct !== null && weight.change1m_pct <= -HAS.severeLoss1m) severeLosses.push('≥ 10 % en 1 mois');
  if (weight.change6m_pct !== null && weight.change6m_pct <= -HAS.severeLoss6m) severeLosses.push('≥ 15 % en 6 mois');
  if (weight.change_usual_pct !== null && weight.change_usual_pct <= -HAS.severeLossUsual) severeLosses.push('≥ 15 % du poids habituel');
  const severity = [
    // ≥ 70 ans : IMC < 20 (HAS 2021) ; adulte : IMC ≤ 17 (HAS 2019)
    criterion('imc_severe', senior ? `IMC < ${fr(severeBmiLimit)}` : `IMC ≤ ${fr(severeBmiLimit)}`,
      bmi === null || obese ? null : senior ? bmi < severeBmiLimit : bmi <= severeBmiLimit, bmi === null ? '' : `${fr(bmi)} kg/m²`),
    criterion('perte_severe', 'Perte de poids sévère', severeLosses.length ? true : lossKnown ? false : null, severeLosses.join(' ; ')),
    criterion('albumine', `Albuminémie ≤ ${HAS.albumin} g/L`, a && a.albumin_g_l !== null && a.albumin_g_l !== undefined ? a.albumin_g_l <= HAS.albumin : null,
      a && a.albumin_g_l ? `${fr(a.albumin_g_l)} g/L` : 'Non dosée', { clinical: true }),
  ];

  const anyPheno = phenotypic.some((c) => c.met);
  const anyEtio = etiologic.some((c) => c.met);
  const screening = anyPheno && anyEtio ? 'criteres_reunis' : anyPheno || anyEtio ? 'a_surveiller' : 'rien';
  const severe = screening === 'criteres_reunis' && severity.some((c) => c.met);

  // ── Fréquence de pesée (HAS : au moins mensuelle, hebdomadaire si baisse des apports ou dénutrition) ──
  const measures = a ? parseJson(a.measures, []) : [];
  const weeklyReasons = [];
  if (measures.includes('pesee_hebdo')) weeklyReasons.push('prescrite au bilan');
  if (a && a.conclusion !== 'non_denutri') weeklyReasons.push('dénutrition');
  if (lowWeek || lowTwoWeeks) weeklyReasons.push('apports réduits');
  if (weight.change1m_pct !== null && weight.change1m_pct <= -HAS.loss1m) weeklyReasons.push('perte de poids');
  const frequency = weeklyReasons.length ? 'hebdomadaire' : 'mensuelle';
  const daysSince = last ? daysBetween(last.date, today) : null;
  const weighedThisMonth = !!last && last.date.slice(0, 7) === today.slice(0, 7);
  const due = !last || (frequency === 'hebdomadaire' ? daysSince >= 7 : !weighedThisMonth);

  const missing = [];
  if (!r.height_cm) missing.push('taille');
  if (!last) missing.push('poids');
  if (!intakeKnown) missing.push('apports');

  return {
    age,
    senior,
    weight,
    bmi,
    obese,
    intake,
    criteria: { phenotypic, etiologic, severity },
    screening,
    severe,
    weighing: { frequency, reasons: weeklyReasons, due, weighed_this_month: weighedThisMonth, days_since: daysSince },
    missing,
    assessment: assessment ? formatAssessment(assessment) : null,
    assessment_current: !!a,
  };
}

export function formatAssessment(a) {
  if (!a) return null;
  return { ...a, measures: parseJson(a.measures, []), sarcopenia: a.sarcopenia ?? null, malabsorption: a.malabsorption ?? null, pathology: a.pathology ?? null };
}

const RESIDENT_COLS = 'r.id, r.first_name, r.last_name, r.sex, r.birth_date, r.room, r.sector_id, r.status, r.height_cm, r.height_source, r.usual_weight_kg, r.admission_date, r.doctor_name';

function load(residents, today, weightDays = 220) {
  if (!residents.length) return new Map();
  const ids = residents.map((r) => r.id);
  const marks = ids.map(() => '?').join(',');
  const weights = q.all(
    `SELECT resident_id, value, date, measured_at FROM observations
     WHERE type = 'poids' AND deleted_at IS NULL AND resident_id IN (${marks}) AND date >= ? ORDER BY date, measured_at`,
    ...ids, addDays(today, -weightDays),
  );
  const meals = q.all(
    `SELECT resident_id, value, date FROM observations
     WHERE type = 'repas' AND deleted_at IS NULL AND text_value IN ('${MAIN_MEALS.join("','")}') AND resident_id IN (${marks}) AND date >= ?`,
    ...ids, addDays(today, -14),
  );
  const assessments = q.all(
    `SELECT a.*, u.first_name AS author_first_name, u.last_name AS author_last_name FROM nutrition_assessments a
     LEFT JOIN users u ON u.id = a.created_by
     WHERE a.resident_id IN (${marks}) AND a.id = (SELECT id FROM nutrition_assessments b WHERE b.resident_id = a.resident_id ORDER BY assessed_at DESC, id DESC LIMIT 1)`,
    ...ids,
  );
  const map = new Map(ids.map((id) => [id, { weights: [], meals: [], assessment: null }]));
  // Une seule pesée par jour : la dernière saisie du jour fait foi
  for (const w of weights) {
    const list = map.get(w.resident_id).weights;
    if (list.length && list.at(-1).date === w.date) list[list.length - 1] = { value: w.value, date: w.date };
    else list.push({ value: w.value, date: w.date });
  }
  for (const m of meals) map.get(m.resident_id).meals.push(m);
  for (const a of assessments) map.get(a.resident_id).assessment = a;
  return map;
}

/** Vue d'ensemble pour un secteur (ou tout l'établissement) : pesées du mois et repérage */
export function nutritionOverview({ sector = null, today = localDate() } = {}) {
  const residents = q.all(
    `SELECT ${RESIDENT_COLS} FROM residents r WHERE r.archived = 0 AND r.status IN ('present','hospitalise','absent')
     ${sector ? 'AND r.sector_id = ?' : ''} ORDER BY r.room COLLATE NOCASE, r.last_name`,
    ...(sector ? [sector] : []),
  );
  residents.sort((a, b) => String(a.room ?? '').localeCompare(String(b.room ?? ''), 'fr', { numeric: true }) || a.last_name.localeCompare(b.last_name, 'fr'));
  const data = load(residents, today);
  const list = residents.map((r) => ({ resident: r, ...nutritionStatus(r, { ...data.get(r.id), today }) }));
  const present = list.filter((x) => x.resident.status === 'present');
  return {
    today,
    month: today.slice(0, 7),
    kpis: {
      residents: present.length,
      weighed_this_month: present.filter((x) => x.weighing.weighed_this_month).length,
      due: present.filter((x) => x.weighing.due).length,
      weekly: present.filter((x) => x.weighing.frequency === 'hebdomadaire').length,
      weight_loss: present.filter((x) => x.criteria.phenotypic[0].met).length,
      criteria: present.filter((x) => x.screening === 'criteres_reunis').length,
      severe: present.filter((x) => x.severe).length,
      low_intake: present.filter((x) => x.criteria.etiologic[0].met).length,
      missing_height: present.filter((x) => !x.resident.height_cm).length,
      diagnosed: present.filter((x) => x.assessment && x.assessment.conclusion !== 'non_denutri').length,
    },
    residents: list,
  };
}

/** Résumé pour la synthèse du dossier résident */
export function nutritionBrief(residentId, { today = localDate() } = {}) {
  const r = q.get(`SELECT ${RESIDENT_COLS} FROM residents r WHERE r.id = ?`, residentId);
  if (!r) return null;
  const x = nutritionStatus(r, { ...load([r], today).get(r.id), today });
  return {
    screening: x.screening,
    severe: x.severe,
    bmi: x.bmi,
    obese: x.obese,
    last: x.weight.last,
    change1m_pct: x.weight.change1m_pct ?? null,
    change6m_pct: x.weight.change6m_pct ?? null,
    frequency: x.weighing.frequency,
    due: x.weighing.due,
    intake7: x.intake.avg7,
    assessment: x.assessment_current ? { conclusion: x.assessment.conclusion, assessed_at: x.assessment.assessed_at } : null,
  };
}

/** Détail pour un résident : courbe de poids sur 12 mois, apports jour par jour, historique des bilans */
export function residentNutrition(residentId, { today = localDate() } = {}) {
  const r = q.get(`SELECT ${RESIDENT_COLS} FROM residents r WHERE r.id = ?`, residentId);
  if (!r) return null;
  const data = load([r], today).get(r.id);
  const status = nutritionStatus(r, { ...data, today });
  const history = q.all(
    `SELECT value, date, measured_at FROM observations WHERE resident_id = ? AND type = 'poids' AND deleted_at IS NULL AND date >= ?
     ORDER BY measured_at`, r.id, addDays(today, -365),
  );
  const days = [];
  for (let i = 14; i >= 1; i--) {
    const d = addDays(today, -i);
    const list = data.meals.filter((m) => m.date === d);
    days.push({ date: d, avg: list.length ? Math.round(list.reduce((s, m) => s + m.value, 0) / list.length) : null, n: list.length });
  }
  const assessments = q.all(
    `SELECT a.*, u.first_name AS author_first_name, u.last_name AS author_last_name FROM nutrition_assessments a
     LEFT JOIN users u ON u.id = a.created_by WHERE a.resident_id = ? ORDER BY a.assessed_at DESC, a.id DESC LIMIT 20`, r.id,
  ).map(formatAssessment);
  return { resident: r, ...status, history, intake_days: days, assessments };
}
