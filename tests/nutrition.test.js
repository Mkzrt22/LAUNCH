// Suivi nutritionnel : critères de dénutrition (HAS 2021), fréquence des pesées, bilans, droits et migration.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { startServer } from './harness.js';
import {
  nutritionStatus, chumleaHeight, sarcopeniaFromMeasures, bmiOf, ageAt, HAS,
} from '../server/lib/nutrition.js';
import { addDays } from '../server/lib/util.js';

const TODAY = '2026-12-15';
const d = (n) => addDays(TODAY, -n);
/** Repas principaux : `perDay` repas par jour pendant `days` jours complets avant aujourd'hui */
const meals = (pct, days = 14, perDay = 3) => {
  const out = [];
  for (let i = 1; i <= days; i++) for (let k = 0; k < perDay; k++) out.push({ value: pct, date: d(i) });
  return out;
};
const resident = (over = {}) => ({ id: 1, sex: 'F', birth_date: '1935-03-02', height_cm: 160, usual_weight_kg: null, ...over });
const status = (r, { weights = [], mealList = meals(90), assessment = null } = {}) =>
  nutritionStatus(r, { weights, meals: mealList, assessment, today: TODAY });
const crit = (x, group, key) => x.criteria[group].find((c) => c.key === key);

describe('Critères HAS 2021 (calcul)', () => {
  test('formules : IMC, âge, Chumlea (HAS), sarcopénie EWGSOP 2019', () => {
    assert.equal(Math.round(bmiOf(56.32, 160) * 10) / 10, 22);
    assert.equal(bmiOf(60, null), null);
    assert.equal(ageAt('1935-12-16', TODAY), 90);
    assert.equal(ageAt('1935-12-15', TODAY), 91);
    // Femme de 85 ans, 48 cm : 84,88 − 0,24 × 85 + 1,83 × 48 ; homme : 64,19 − 0,04 × 85 + 2,03 × 48
    assert.equal(chumleaHeight('F', 85, 48), 152.3);
    assert.equal(chumleaHeight('M', 85, 48), 158.2);
    assert.equal(chumleaHeight(null, 85, 48), null);
    assert.equal(sarcopeniaFromMeasures({ sex: 'F', grip_kg: 14, calf_cm: 29 }).value, 1);
    assert.equal(sarcopeniaFromMeasures({ sex: 'F', grip_kg: 20, calf_cm: 29 }).value, 0, 'force normale : pas de sarcopénie');
    assert.equal(sarcopeniaFromMeasures({ sex: 'M', grip_kg: 20, calf_cm: 29 }).value, 1, 'seuil masculin : 27 kg');
    assert.equal(sarcopeniaFromMeasures({ sex: 'F', chair_stand_s: 18, calf_cm: 30 }).value, 1, '5 levers de chaise > 15 s');
    assert.equal(sarcopeniaFromMeasures({ sex: 'F', grip_kg: 14 }).value, null, 'masse musculaire non mesurée');
    assert.equal(sarcopeniaFromMeasures({ sex: 'F', grip_kg: 14, calf_cm: 33 }).value, 0);
  });

  test('perte de poids ≥ 5 % en 1 mois et apports ≤ 50 % sur 7 jours : critères réunis, non sévère', () => {
    const x = status(resident(), { weights: [{ value: 60, date: d(30) }, { value: 56.6, date: d(0) }], mealList: meals(40) });
    assert.equal(x.weight.change1m_pct, -5.7);
    assert.equal(crit(x, 'phenotypic', 'perte_poids').met, true);
    assert.equal(crit(x, 'phenotypic', 'imc').met, false, 'IMC 22,1 : pas < 22');
    assert.equal(crit(x, 'etiologic', 'apports').met, true);
    assert.equal(x.screening, 'criteres_reunis');
    assert.equal(x.severe, false);
    assert.equal(x.weighing.frequency, 'hebdomadaire');
    assert.deepEqual(x.weighing.reasons, ['apports réduits', 'perte de poids']);
  });

  test('sévérité : perte ≥ 15 % en 6 mois, IMC < 20, albuminémie ≤ 30 g/L (bilan)', () => {
    const loss = status(resident(), { weights: [{ value: 70, date: d(182) }, { value: 59, date: d(0) }], mealList: meals(40) });
    assert.equal(loss.weight.change6m_pct, -15.7);
    assert.equal(crit(loss, 'severity', 'perte_severe').met, true);
    assert.equal(loss.severe, true);

    const thin = status(resident(), { weights: [{ value: 50, date: d(31) }, { value: 50, date: d(0) }], mealList: meals(40) });
    assert.equal(thin.bmi, 19.5);
    assert.equal(crit(thin, 'phenotypic', 'imc').met, true);
    assert.equal(crit(thin, 'severity', 'imc_severe').met, true);
    assert.equal(thin.severe, true);

    const albumin = status(resident(), {
      weights: [{ value: 55, date: d(0) }],
      mealList: meals(90),
      assessment: { assessed_at: d(10), sarcopenia: 1, malabsorption: 0, pathology: 1, pathology_note: 'Pneumopathie', albumin_g_l: 29, conclusion: 'denutrition_severe', measures: '["cno"]' },
    });
    assert.equal(crit(albumin, 'phenotypic', 'sarcopenie').met, true);
    assert.equal(crit(albumin, 'etiologic', 'pathologie').met, true);
    assert.match(crit(albumin, 'etiologic', 'pathologie').detail, /Pneumopathie/);
    assert.equal(crit(albumin, 'severity', 'albumine').met, true);
    assert.equal(albumin.screening, 'criteres_reunis');
    assert.equal(albumin.severe, true);
    assert.equal(albumin.assessment_current, true);
    assert.equal(albumin.weighing.frequency, 'hebdomadaire', 'dénutrition diagnostiquée : pesée hebdomadaire');
  });

  test('obésité : l\'IMC n\'est pas un critère, la perte de poids le reste', () => {
    const x = status(resident(), { weights: [{ value: 88, date: d(30) }, { value: 82, date: d(0) }], mealList: meals(40) });
    assert.ok(x.obese);
    assert.equal(crit(x, 'phenotypic', 'imc').met, false);
    assert.match(crit(x, 'phenotypic', 'imc').detail, /obésité/);
    assert.equal(crit(x, 'severity', 'imc_severe').met, null);
    assert.equal(crit(x, 'phenotypic', 'perte_poids').met, true);
    assert.equal(x.screening, 'criteres_reunis');
  });

  test('avant 70 ans : seuils d\'IMC de l\'adulte (< 18,5 ; sévère ≤ 17)', () => {
    const young = resident({ birth_date: '1961-01-10' });
    const x = status(young, { weights: [{ value: 50, date: d(0) }] });
    assert.equal(x.senior, false);
    assert.equal(x.bmi, 19.5);
    assert.equal(crit(x, 'phenotypic', 'imc').met, false);
    assert.match(crit(x, 'phenotypic', 'imc').threshold, /moins de 70 ans/);
    const thin = status(young, { weights: [{ value: 45, date: d(0) }] });
    assert.equal(thin.bmi, 17.6);
    assert.equal(crit(thin, 'phenotypic', 'imc').met, true);
    assert.equal(crit(thin, 'severity', 'imc_severe').met, false);
    const limit = status(young, { weights: [{ value: 43.52, date: d(0) }] });
    assert.equal(limit.bmi, 17);
    assert.equal(crit(limit, 'severity', 'imc_severe').met, true, 'adulte : IMC ≤ 17');
    assert.equal(crit(limit, 'severity', 'imc_severe').label, 'IMC ≤ 17');
  });

  test('données insuffisantes : critères inconnus plutôt que faux', () => {
    const x = status(resident({ height_cm: null }), { weights: [{ value: 60, date: d(45) }], mealList: meals(30, 3) });
    assert.equal(x.weight.change1m_pct, null, 'aucune pesée entre 21 et 40 jours avant la dernière');
    assert.equal(crit(x, 'phenotypic', 'perte_poids').met, null);
    assert.equal(crit(x, 'phenotypic', 'imc').met, null);
    assert.equal(crit(x, 'etiologic', 'apports').met, null, '9 repas sur 7 jours : pas assez pour conclure');
    assert.deepEqual(x.missing, ['taille', 'apports']);
    assert.equal(x.screening, 'rien');
  });

  test('apports : réduction prolongée sur 14 jours (repère < 75 %) et poids habituel', () => {
    const x = status(resident({ usual_weight_kg: 64 }), { weights: [{ value: 57, date: d(2) }], mealList: meals(70) });
    assert.equal(crit(x, 'etiologic', 'apports').met, true);
    assert.equal(x.weight.change_usual_pct, -10.9);
    assert.equal(crit(x, 'phenotypic', 'perte_poids').met, true);
    assert.match(crit(x, 'phenotypic', 'perte_poids').detail, /poids habituel/);
    assert.equal(x.screening, 'criteres_reunis');
  });

  test('fréquence des pesées : mensuelle par défaut, due si pas de pesée ce mois-ci', () => {
    const ok = status(resident(), { weights: [{ value: 60, date: '2026-12-02' }] });
    assert.equal(ok.weighing.frequency, 'mensuelle');
    assert.equal(ok.weighing.due, false);
    const late = status(resident(), { weights: [{ value: 60, date: '2026-11-28' }] });
    assert.equal(late.weighing.due, true);
    assert.equal(status(resident(), { weights: [] }).weighing.due, true);
    // Hebdomadaire : due au-delà de 7 jours
    const weekly = (n) => status(resident(), { weights: [{ value: 60, date: d(n) }], mealList: meals(40) }).weighing;
    assert.equal(weekly(6).due, false);
    assert.equal(weekly(7).due, true);
  });

  test('un bilan de plus de 6 mois n\'est plus pris en compte', () => {
    const old = { assessed_at: d(HAS.assessmentValidityDays + 1), sarcopenia: 1, malabsorption: null, pathology: 1, albumin_g_l: 25, conclusion: 'denutrition_severe', measures: '[]' };
    const x = status(resident(), { weights: [{ value: 60, date: d(0) }], assessment: old });
    assert.equal(x.assessment_current, false);
    assert.equal(crit(x, 'phenotypic', 'sarcopenie').met, null);
    assert.equal(crit(x, 'severity', 'albumine').met, null);
    assert.equal(x.assessment.conclusion, 'denutrition_severe', 'le dernier bilan reste consultable');
  });
});

describe('Migration d\'une base existante (version 1)', () => {
  test('les colonnes et la table du suivi nutritionnel sont ajoutées sans perte de données', async () => {
    const dbmod = await import('../server/db/index.js');
    const file = path.join(os.tmpdir(), `aidesoin-migration-${process.pid}-${Date.now()}.db`);
    try {
      dbmod.open(file);
      dbmod.close();
      // Retour à l'état d'une base créée avant le suivi nutritionnel
      const raw = new DatabaseSync(file);
      raw.exec(`DROP TABLE nutrition_assessments;
        ALTER TABLE residents DROP COLUMN height_cm;
        ALTER TABLE residents DROP COLUMN height_source;
        ALTER TABLE residents DROP COLUMN usual_weight_kg;
        UPDATE schema_version SET version = 1;
        INSERT INTO residents (first_name, last_name, room, created_at, updated_at) VALUES ('Jeanne', 'Ancienne', '7', '2025-01-01', '2025-01-01');`);
      raw.close();

      dbmod.open(file);
      const cols = dbmod.q.all('PRAGMA table_info(residents)').map((c) => c.name);
      for (const c of ['height_cm', 'height_source', 'usual_weight_kg']) assert.ok(cols.includes(c), `colonne ${c}`);
      assert.equal(dbmod.q.get('SELECT version FROM schema_version').version, 2);
      assert.ok(dbmod.q.get("SELECT name FROM sqlite_master WHERE name = 'nutrition_assessments'"));
      assert.equal(dbmod.q.get("SELECT last_name FROM residents WHERE first_name = 'Jeanne'").last_name, 'Ancienne');
      dbmod.close();
      // Réouverture : migration idempotente
      dbmod.open(file);
      assert.equal(dbmod.q.get('SELECT version FROM schema_version').version, 2);
    } finally {
      dbmod.close();
      for (const f of [file, `${file}-wal`, `${file}-shm`]) fs.rmSync(f, { force: true });
    }
  });
});

describe('Suivi nutritionnel (API)', () => {
  let srv;
  let q;
  before(async () => { srv = await startServer(); q = srv.db.q; });
  after(async () => { await srv.stop(); });

  const byName = (list, name) => list.find((x) => x.resident.last_name === name);

  test('vue d\'ensemble : indicateurs, tri des chambres, repérage des profils de démonstration', async () => {
    const ide = await srv.as('demo.ide');
    const r = await ide.get('/api/nutrition');
    assert.equal(r.status, 200);
    const { kpis, residents } = r.data;
    assert.equal(kpis.residents, residents.filter((x) => x.resident.status === 'present').length);
    for (const k of ['weighed_this_month', 'due', 'weekly', 'weight_loss', 'criteria', 'severe', 'low_intake', 'missing_height', 'diagnosed']) {
      assert.equal(typeof kpis[k], 'number', k);
    }
    const rooms = residents.map((x) => x.resident.room);
    assert.deepEqual(rooms, [...rooms].sort((a, b) => String(a).localeCompare(String(b), 'fr', { numeric: true })));
    assert.equal(byName(residents, 'Mercier').screening, 'criteres_reunis');
    assert.equal(byName(residents, 'Clément').severe, true);
    assert.equal(byName(residents, 'Lefebvre').assessment.conclusion, 'denutrition');
    assert.equal(byName(residents, 'Fontaine').obese, true);
    assert.ok(byName(residents, 'Picard').missing.includes('taille'));
    // Filtre par secteur
    const sector = byName(residents, 'Mercier').resident.sector_id;
    const filtered = await ide.get(`/api/nutrition?sector=${sector}`);
    assert.ok(filtered.data.residents.length > 0);
    assert.ok(filtered.data.residents.every((x) => x.resident.sector_id === sector));
    // Accessible à l'aide-soignant(e) (pesées)
    assert.equal((await (await srv.as('demo.as')).get('/api/nutrition')).status, 200);
    assert.equal((await srv.client().get('/api/nutrition')).status, 401);
  });

  test('détail d\'un résident et résumé dans le dossier', async () => {
    const ide = await srv.as('demo.ide');
    const id = q.get("SELECT id FROM residents WHERE last_name = 'Mercier'").id;
    const r = await ide.get(`/api/nutrition/resident/${id}`);
    assert.equal(r.status, 200);
    assert.ok(r.data.history.length >= 6);
    assert.equal(r.data.intake_days.length, 14);
    assert.ok(Array.isArray(r.data.assessments));
    assert.equal((await ide.get('/api/nutrition/resident/99999')).status, 404);
    const file = await ide.get(`/api/residents/${id}`);
    assert.equal(file.data.summary.nutrition.screening, 'criteres_reunis');
    assert.equal(file.data.summary.nutrition.frequency, 'hebdomadaire');
  });

  test('une pesée met à jour le suivi du mois', async () => {
    const as = await srv.as('demo.as');
    const due = (await as.get('/api/nutrition')).data.residents.find((x) => x.weighing.due && x.weight.last && x.resident.status === 'present');
    assert.ok(due, 'au moins un résident à peser dans les données de démonstration');
    const w = Math.round(due.weight.last.value * 10) / 10;
    const r = await as.post('/api/observations', { items: [{ resident_id: due.resident.id, type: 'poids', value: w, measured_at: new Date().toISOString() }] });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    const after = (await as.get(`/api/nutrition/resident/${due.resident.id}`)).data;
    assert.equal(after.weighing.weighed_this_month, true);
    assert.equal(after.weighing.due, false);
  });

  test('bilan nutritionnel : réservé aux infirmier(e)s, validé, tracé, sarcopénie déduite des mesures', async () => {
    const id = q.get("SELECT id FROM residents WHERE last_name = 'Mercier'").id;
    const body = { grip_kg: 14, calf_cm: 29, pathology: true, pathology_note: 'Infection urinaire', albumin_g_l: 28, conclusion: 'denutrition_severe', measures: ['cno', 'collations', 'cno'], doctor: 'Dr Test' };
    const as = await srv.as('demo.as');
    assert.equal((await as.post(`/api/nutrition/resident/${id}/assessments`, body)).status, 403);

    const ide = await srv.as('demo.ide');
    const before = (await ide.get('/api/badges')).data.nutrition;
    assert.ok(before >= 1, 'badge : critères réunis sans bilan');
    assert.equal((await as.get('/api/badges')).data.nutrition, 0, 'pas de badge pour l\'aide-soignant(e)');

    for (const bad of [
      { ...body, conclusion: undefined },
      { ...body, conclusion: 'peut_etre' },
      { ...body, measures: ['inconnue'] },
      { ...body, albumin_g_l: 200 },
      { ...body, assessed_at: addDays(new Date().toISOString().slice(0, 10), 3) },
    ]) {
      const r = await ide.post(`/api/nutrition/resident/${id}/assessments`, bad);
      assert.equal(r.status, 400, JSON.stringify(bad));
    }

    const r = await ide.post(`/api/nutrition/resident/${id}/assessments`, body);
    assert.equal(r.status, 201, JSON.stringify(r.data));
    const a = r.data.assessments[0];
    assert.equal(a.sarcopenia, 1, 'déduite de la force de préhension et du tour de mollet');
    assert.deepEqual(a.measures, ['cno', 'collations']);
    assert.equal(a.pathology_note, 'Infection urinaire');
    assert.equal(r.data.assessment_current, true);
    assert.equal(r.data.severe, true);
    assert.equal(r.data.criteria.severity.find((c) => c.key === 'albumine').met, true);
    assert.ok(q.get("SELECT 1 FROM audit_log WHERE entity = 'nutrition_assessment' AND entity_id = ? AND action = 'create'", String(a.id)));
    assert.equal((await ide.get('/api/badges')).data.nutrition, before - 1);

    // Précision ignorée si la situation pathologique n'est pas retenue ; sarcopénie explicite conservée
    const r2 = await ide.post(`/api/nutrition/resident/${id}/assessments`, { pathology: false, pathology_note: 'x', sarcopenia: null, grip_kg: 14, calf_cm: 29, conclusion: 'denutrition' });
    assert.equal(r2.status, 201);
    assert.equal(r2.data.assessments[0].pathology_note, null);
    assert.equal(r2.data.assessments[0].sarcopenia, null, 'non évaluée : la valeur saisie prime sur le calcul');
  });

  test('taille, origine de la mesure et poids habituel dans la fiche', async () => {
    const id = q.get("SELECT id FROM residents WHERE last_name = 'Picard'").id;
    const ide = await srv.as('demo.ide');
    const r = await ide.patch(`/api/residents/${id}`, { height_cm: 158.2, height_source: 'chumlea', usual_weight_kg: 78 });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.height_cm, 158.2);
    assert.equal(r.data.height_source, 'chumlea');
    const n = (await ide.get(`/api/nutrition/resident/${id}`)).data;
    assert.ok(n.bmi > 20 && n.bmi < 40);
    assert.ok(!n.missing.includes('taille'));
    assert.equal(n.weight.change_usual_pct, Math.round(((n.weight.last.value - 78) / 78) * 1000) / 10);
    assert.equal((await ide.patch(`/api/residents/${id}`, { height_cm: 300 })).status, 400);
    assert.equal((await ide.patch(`/api/residents/${id}`, { height_source: 'estimee' })).status, 400);
    // L'aide-soignant(e) ne modifie que la vie quotidienne
    assert.equal((await (await srv.as('demo.as')).patch(`/api/residents/${id}`, { height_cm: 160 })).status, 403);
  });
});
