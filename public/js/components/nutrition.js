// Nutrition : saisie rapide d'une pesée, critères de dénutrition (HAS 2021), bilan nutritionnel.
import { h, icon, mount } from '../core/dom.js';
import { state, can } from '../core/store.js';
import { api } from '../core/api.js';
import { modal, field, segmented, badge, withLoading, ok, confirm } from '../core/ui.js';
import { date, today, num, residentName } from '../core/format.js';
import { showAlerts } from './observation-form.js';

const meta = (k) => state.meta?.[k] || {};

/** 52,8 kg */
export const kg = (v) => (v === null || v === undefined ? '—' : `${num(v, 1)} kg`);
/** +0,4 % / −5,7 % */
export function signedPct(v) {
  if (v === null || v === undefined) return '—';
  const abs = num(Math.abs(v), 1);
  return `${v > 0 ? '+' : v < 0 ? '−' : ''}${abs} %`;
}
export function signedKg(v) {
  if (v === null || v === undefined) return '';
  return `${v > 0 ? '+' : v < 0 ? '−' : '±'}${num(Math.abs(v), 1)} kg`;
}
/** Tonalité d'une variation de poids : perte ≥ 5 % en rouge, ≥ 2 % en orange */
export const changeTone = (v, strong = 5) => (v === null || v === undefined ? '' : v <= -strong ? 'danger' : v <= -2 ? 'warning' : '');

/** Badges de repérage et de diagnostic */
export function screeningBadges(x, { compact = false } = {}) {
  const out = [];
  if (x.screening === 'criteres_reunis') out.push(badge(x.severe ? (compact ? 'Critères HAS · sévère' : 'Critères HAS réunis · critère de sévérité') : 'Critères HAS réunis', 'danger', 'alert'));
  else if (x.screening === 'a_surveiller') out.push(badge('À surveiller', 'warning'));
  if (x.assessment && x.assessment_current) {
    const c = meta('nutrition_conclusions')[x.assessment.conclusion];
    if (c) out.push(badge(`${c.label} (bilan du ${date(x.assessment.assessed_at)})`, c.tone === 'success' ? 'success' : c.tone, 'clipboard-check'));
  }
  if (x.weighing?.frequency === 'hebdomadaire') out.push(badge('Pesée hebdomadaire', 'info', 'repeat'));
  return out;
}

// ── Pesée ─────────────────────────────────────────────────────────────
/**
 * Champ de saisie d'un poids (Entrée pour valider). Contrôle de cohérence avec la dernière pesée.
 * options : { resident: {id, …}, last: {value, date}|null, onSaved(res) }
 */
export function weighInput({ resident, last, onSaved, compact = false }) {
  // Champ texte + clavier décimal : la virgule est acceptée quel que soit le navigateur
  const input = h('input.input.weigh-value', {
    type: 'text', inputMode: 'decimal', autocomplete: 'off', placeholder: 'kg',
    attrs: { 'aria-label': `Poids de ${residentName(resident)} en kilos`, enterkeyhint: 'done' },
  });
  const btn = h('button.btn.btn-primary', { type: 'submit', attrs: { 'aria-label': `Enregistrer le poids de ${residentName(resident)}` } },
    icon('check'), compact ? null : h('span.btn-label', null, 'Enregistrer'));
  const form = h('form.weigh-form', { attrs: { novalidate: true } }, input, btn);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    withLoading(btn, async () => {
      const raw = String(input.value).replace(/\s/g, '').replace(',', '.');
      const value = /^\d+(\.\d+)?$/.test(raw) ? Number(raw) : NaN;
      if (!Number.isFinite(value) || value < 20 || value > 250) {
        input.classList.add('invalid');
        input.focus();
        throw new Error('Poids invalide : saisissez une valeur entre 20 et 250 kg.');
      }
      input.classList.remove('invalid');
      if (last?.value) {
        const pct = ((value - last.value) / last.value) * 100;
        if (Math.abs(pct) >= 5) {
          const goOn = await confirm(
            `Écart de ${signedPct(pct)} avec la dernière pesée (${kg(last.value)} le ${date(last.date)}).`,
            { title: 'Vérifier la pesée', okLabel: 'Enregistrer quand même', detail: 'Repesez si possible : même balance, même moment de la journée, vêtements légers, après passage aux toilettes.' },
          );
          if (!goOn) return;
        }
      }
      const res = await api.post('/observations', { items: [{ resident_id: resident.id, type: 'poids', value: Math.round(value * 10) / 10, measured_at: new Date().toISOString() }] }, { queue: 'Pesée' });
      input.value = '';
      if (!res.queued) {
        ok(`Poids enregistré : ${kg(value)}${last?.value ? ` (${signedKg(Math.round((value - last.value) * 10) / 10)})` : ''}`);
        showAlerts(res.alerts);
      }
      onSaved?.(res);
    });
  });
  return form;
}

// ── Critères ─────────────────────────────────────────────────────────
function criterionRow(c) {
  const st = c.met === true ? ['met', 'alert', 'Critère présent'] : c.met === false ? ['ok', 'check', 'Critère absent'] : ['unknown', 'help-circle', c.clinical ? 'À évaluer' : 'Donnée manquante'];
  return h(`li.criterion.${st[0]}`, null,
    h('span.criterion-icon', { attrs: { 'aria-hidden': 'true' } }, icon(st[1], 'icon-sm')),
    h('div.criterion-main', null,
      h('div.criterion-label', null, c.label, h('span.sr-only', null, ` : ${st[2]}`)),
      c.detail ? h('div.small.muted', null, c.detail) : null,
      c.threshold ? h('div.tiny.muted', null, `Seuil : ${c.threshold}`) : null));
}

export function criteriaPanel(x) {
  const col = (title, list, sub) => h('div.criteria-col', null,
    h('h3.criteria-title', null, title, sub ? h('span.tiny.muted', null, ` ${sub}`) : null),
    h('ul.criteria-list', null, list.map(criterionRow)));
  const pheno = x.criteria.phenotypic.some((c) => c.met);
  const etio = x.criteria.etiologic.some((c) => c.met);
  const conclusion = x.screening === 'criteres_reunis'
    ? h('div.callout.callout-danger.small', null, icon('alert'), h('div', null,
      h('strong', null, x.severe ? 'Critères de dénutrition réunis, avec un critère de sévérité. ' : 'Critères de dénutrition réunis. '),
      'Prévenir l\'infirmier(e) et le médecin : le diagnostic est posé par le médecin.'))
    : x.screening === 'a_surveiller'
      ? h('div.callout.callout-warning.small', null, icon('info'), h('div', null,
        h('strong', null, pheno ? 'Un critère phénotypique est présent. ' : 'Un critère étiologique est présent. '),
        'Renforcer la surveillance (pesée hebdomadaire, suivi des repas) et compléter l\'évaluation.'))
      : null;
  return h('div.criteria', null,
    conclusion,
    h('div.criteria-grid', null,
      col('Critères phénotypiques', x.criteria.phenotypic, '(au moins 1)'),
      col('Critères étiologiques', x.criteria.etiologic, '(au moins 1)'),
      col('Sévérité', x.criteria.severity, '(1 critère suffit)')),
    h('p.tiny.muted', null, `Diagnostic : au moins 1 critère phénotypique et 1 critère étiologique (HAS, novembre 2021${x.senior === false ? ' ; seuils d\'IMC de l\'adulte avant 70 ans' : ''}). `,
      'L\'application calcule les critères mesurables pour aider au repérage ; le diagnostic reste médical.', etio && !pheno ? ' Sans critère phénotypique, il ne s\'agit pas d\'une dénutrition.' : ''));
}

// ── Bilan nutritionnel (infirmier) ───────────────────────────────────
const TRI = [['1', 'Oui'], ['0', 'Non'], ['', 'Non évalué']];
const triValue = (v) => (v === null || v === undefined || v === '' ? null : v === '1' || v === 1 || v === true);

/** Sarcopénie (EWGSOP 2019) à partir des mesures saisies */
function sarcopenia(sex, g, c, m) {
  const clean = (v) => (Number.isFinite(v) ? v : null);
  const grip = clean(g); const chair = clean(c); const calf = clean(m);
  const gripLow = grip === null ? null : grip < (sex === 'M' ? 27 : 16);
  const chairLow = chair === null ? null : chair > 15;
  const strength = gripLow || chairLow ? true : gripLow === false || chairLow === false ? false : null;
  const mass = calf === null ? null : calf < 31;
  if (strength === false || mass === false) return { value: false, strength, mass };
  if (strength && mass) return { value: true, strength, mass };
  return { value: null, strength, mass };
}

export function openAssessmentForm(x, { onSaved } = {}) {
  const r = x.resident;
  const numInput = (label) => h('input.input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', attrs: { 'aria-label': label } });
  const day = h('input.input', { type: 'date', value: today(), max: today() });
  const grip = numInput('Force de préhension en kilos');
  const chair = numInput('Temps pour 5 levers de chaise en secondes');
  const calf = numInput('Tour de mollet en centimètres');
  const sarcoHint = h('div.small.muted', { attrs: { 'aria-live': 'polite' } });
  let sarcoTouched = false;
  const sarco = segmented(TRI, '', () => { sarcoTouched = true; }, { cls: 'segmented-sm' });
  // Valeur numérique saisie (virgule acceptée) ; NaN si la saisie n'est pas un nombre
  const val = (el) => { const raw = String(el.value).replace(/\s/g, '').replace(',', '.'); return raw === '' ? null : /^\d+(\.\d+)?$/.test(raw) ? Number(raw) : NaN; };
  const updateSarco = () => {
    const s = sarcopenia(r.sex, val(grip), val(chair), val(calf));
    const yes = (v) => (v === null ? 'non mesurée' : v ? 'réduite' : 'normale');
    sarcoHint.textContent = `Force musculaire : ${yes(s.strength)} · masse musculaire : ${yes(s.mass)}`
      + (s.value === true ? ' → sarcopénie confirmée.' : s.value === false ? ' → pas de sarcopénie.' : '.');
    if (!sarcoTouched) sarco.setValue(s.value === null ? '' : s.value ? '1' : '0');
  };
  for (const el of [grip, chair, calf]) el.addEventListener('input', updateSarco);
  updateSarco();

  const malab = segmented(TRI, '', null, { cls: 'segmented-sm' });
  const pathoNote = h('input.input', { type: 'text', maxLength: 300, placeholder: 'Ex. : infection en cours, insuffisance cardiaque, escarre, cancer…', attrs: { 'aria-label': 'Précision sur la situation pathologique' } });
  const pathoNoteField = field('Laquelle ?', pathoNote);
  pathoNoteField.hidden = true;
  const patho = segmented(TRI, '', (v) => { pathoNoteField.hidden = v !== '1'; }, { cls: 'segmented-sm' });
  const albumin = numInput('Albuminémie en grammes par litre');

  // Conclusion proposée à partir des critères calculés et saisis
  const suggest = () => {
    const pheno = x.criteria.phenotypic.some((c) => c.key !== 'sarcopenie' && c.met) || triValue(sarco.getValue()) === true;
    const etio = x.criteria.etiologic.some((c) => c.key === 'apports' && c.met) || triValue(malab.getValue()) === true || triValue(patho.getValue()) === true;
    const severe = x.criteria.severity.some((c) => c.key !== 'albumine' && c.met) || (val(albumin) !== null && val(albumin) <= 30);
    if (pheno && etio) return severe ? 'denutrition_severe' : 'denutrition';
    return null;
  };
  const conclusions = Object.entries(meta('nutrition_conclusions')).map(([k, v]) => [k, v.label]);
  const conclusion = segmented(conclusions, x.assessment_current ? x.assessment.conclusion : null, null);
  const suggestion = h('div.small', { attrs: { 'aria-live': 'polite' } });
  const refreshSuggestion = () => {
    const s = suggest();
    mount(suggestion, s
      ? [icon('info', 'icon-sm'), ` D'après les critères : ${meta('nutrition_conclusions')[s].label.toLowerCase()}.`]
      : [icon('info', 'icon-sm'), ' Critères insuffisants pour un diagnostic de dénutrition à ce stade.']);
  };
  for (const el of [grip, chair, calf, albumin]) el.addEventListener('input', refreshSuggestion);
  for (const seg of [sarco, malab, patho]) seg.addEventListener('click', () => setTimeout(refreshSuggestion));
  refreshSuggestion();

  const measures = new Set(x.assessment_current ? x.assessment.measures : []);
  const chips = h('div.chips', { attrs: { role: 'group', 'aria-label': 'Mesures mises en place' } },
    Object.entries(meta('nutrition_measures')).map(([k, lbl]) => {
      const b = h('button.chip', { type: 'button', class: { active: measures.has(k) }, attrs: { 'aria-pressed': String(measures.has(k)) } }, lbl);
      b.addEventListener('click', () => {
        if (measures.has(k)) measures.delete(k); else measures.add(k);
        b.classList.toggle('active', measures.has(k));
        b.setAttribute('aria-pressed', String(measures.has(k)));
      });
      return b;
    }));
  const doctor = h('input.input', { type: 'text', maxLength: 120, value: r.doctor_name || '' });
  const note = h('textarea.textarea', { rows: 2, maxLength: 2000, placeholder: 'Objectifs, prochaine réévaluation, avis de la diététicienne…' });
  const error = h('div.callout.callout-danger.small', { hidden: true, attrs: { role: 'alert' } }, icon('alert'), h('div'));

  const btn = h('button.btn.btn-primary', { type: 'button' }, icon('check'), 'Enregistrer le bilan');
  const m = modal({
    title: `Bilan nutritionnel — ${residentName(r)}`,
    size: 'lg',
    body: h('div.stack', null,
      h('div.callout.callout-info.small', null, icon('info'), h('div', null,
        'Poids, IMC et apports sont calculés automatiquement à partir des saisies. Complétez ici les critères cliniques, puis la conclusion posée ou confirmée par le médecin.')),
      error,
      field('Date du bilan', day),
      h('div.form-section', null, icon('activity', 'icon-sm'), 'Sarcopénie (EWGSOP 2019)'),
      h('div.form-grid', null,
        field('Force de préhension (kg)', grip, { hint: r.sex === 'M' ? 'Réduite si < 27 kg' : 'Réduite si < 16 kg (femme), < 27 kg (homme)' }),
        field('5 levers de chaise (secondes)', chair, { hint: 'Réduite si > 15 s' }),
        field('Tour de mollet (cm)', calf, { hint: 'Masse musculaire réduite si < 31 cm (ou DEXA, impédancemétrie)' })),
      sarcoHint,
      h('div.check-row', null, h('span.check-label', null, 'Sarcopénie confirmée'), sarco),
      h('div.form-section', null, icon('stethoscope', 'icon-sm'), 'Critères étiologiques'),
      h('div.small.muted', null, 'Apports alimentaires : ', x.criteria.etiologic[0].detail, '.'),
      h('div.check-row', null, h('span.check-label', null, 'Absorption réduite (malabsorption, maldigestion)'), malab),
      h('div.check-row', null, h('span.check-label', null, 'Situation pathologique (aiguë, chronique ou maligne évolutive)'), patho),
      pathoNoteField,
      h('div.form-section', null, icon('test-tube', 'icon-sm'), 'Sévérité'),
      field('Albuminémie (g/L)', albumin, { hint: 'Critère de sévérité si ≤ 30 g/L (dosage par immunonéphélémétrie ou immunoturbidimétrie)' }),
      h('div.form-section', null, icon('clipboard-check', 'icon-sm'), 'Conclusion'),
      suggestion,
      h('div.field', null, h('label', null, 'Conclusion ', h('span.req', null, '*')), conclusion),
      field('Médecin', doctor),
      h('div.field', null, h('label', null, 'Mesures mises en place'), chips),
      field('Commentaire', note)),
    footer: [h('button.btn', { type: 'button', onClick: () => m.close() }, 'Annuler'), btn],
  });

  btn.addEventListener('click', () => withLoading(btn, async () => {
    error.hidden = true;
    const bad = [[grip, 'force de préhension'], [chair, 'levers de chaise'], [calf, 'tour de mollet'], [albumin, 'albuminémie']].find(([el]) => Number.isNaN(val(el)));
    if (bad) {
      error.hidden = false;
      error.lastElementChild.textContent = `Valeur invalide (${bad[1]}) : saisissez un nombre, par exemple 14,5.`;
      bad[0].classList.add('invalid');
      bad[0].focus();
      return;
    }
    const c = conclusion.getValue();
    if (!c) {
      error.hidden = false;
      error.lastElementChild.textContent = 'Choisissez la conclusion du bilan.';
      error.scrollIntoView({ block: 'nearest' });
      return;
    }
    const body = {
      assessed_at: day.value || null,
      grip_kg: val(grip), chair_stand_s: val(chair), calf_cm: val(calf),
      sarcopenia: triValue(sarco.getValue()),
      malabsorption: triValue(malab.getValue()),
      pathology: triValue(patho.getValue()),
      pathology_note: pathoNote.value.trim() || null,
      albumin_g_l: val(albumin),
      conclusion: c,
      measures: [...measures],
      doctor: doctor.value.trim() || null,
      note: note.value.trim() || null,
    };
    try {
      const res = await api.post(`/nutrition/resident/${r.id}/assessments`, body);
      m.close();
      ok('Bilan nutritionnel enregistré');
      onSaved?.(res);
    } catch (err) {
      error.hidden = false;
      error.lastElementChild.textContent = err.message;
    }
  }));
  return m;
}

/** Historique des bilans */
export function assessmentList(list) {
  if (!list?.length) return h('p.small.muted', null, 'Aucun bilan nutritionnel enregistré.');
  const C = meta('nutrition_conclusions');
  const M = meta('nutrition_measures');
  return h('ul.nutri-assessments', null, list.map((a) => h('li', null,
    h('div.row.wrap.gap-s', null,
      h('strong', null, date(a.assessed_at)),
      C[a.conclusion] ? badge(C[a.conclusion].label, C[a.conclusion].tone) : null,
      a.doctor ? h('span.small.muted', null, a.doctor) : null,
      a.author_last_name ? h('span.small.muted', null, `saisi par ${a.author_first_name} ${a.author_last_name}`) : null),
    h('div.small', null, [
      a.sarcopenia === 1 ? 'sarcopénie confirmée' : a.sarcopenia === 0 ? 'pas de sarcopénie' : null,
      a.pathology === 1 ? `situation pathologique${a.pathology_note ? ` (${a.pathology_note})` : ''}` : null,
      a.malabsorption === 1 ? 'absorption réduite' : null,
      a.albumin_g_l ? `albuminémie ${num(a.albumin_g_l, 1)} g/L` : null,
      a.calf_cm ? `tour de mollet ${num(a.calf_cm, 1)} cm` : null,
      a.grip_kg ? `préhension ${num(a.grip_kg, 1)} kg` : null,
    ].filter(Boolean).join(' · ')),
    a.measures?.length ? h('div.row.wrap.gap-xs.mt-s', null, a.measures.map((k) => badge(M[k] || k, 'neutral'))) : null,
    a.note ? h('div.small.muted.mt-s', null, a.note) : null)));
}

export const canAssess = () => can('nutrition.assess');
