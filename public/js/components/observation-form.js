// Saisie de mesures et observations pour un résident (constantes, apports, élimination, bien-être).
import { h, icon, mount } from '../core/dom.js';
import { state } from '../core/store.js';
import { api } from '../core/api.js';
import { modal, field, select, segmented, withLoading, ok, toast, residentSelect, levelBadge } from '../core/ui.js';
import { localDateTimeInput, inputToIso, residentName } from '../core/format.js';
import { getResidents } from './residents-cache.js';

const GROUPS = [
  ['constantes', 'Constantes', 'thermometer'],
  ['apports', 'Repas & boissons', 'utensils'],
  ['elimination', 'Élimination', 'refresh'],
  ['bien_etre', 'Sommeil & humeur', 'smile'],
];

function numberInput(def, placeholder) {
  return h('input.input', { type: 'number', inputMode: 'decimal', step: def.step || 'any', min: def.min, max: def.max, placeholder: placeholder || '' });
}

/**
 * options : { resident_id, group: 'constantes'|'apports'|'elimination'|'bien_etre', onSaved(result) }
 */
export async function openObservationForm(options = {}) {
  const T = state.meta.observation_types;
  const residents = options.resident_id ? null : await getResidents();
  let group = options.group || 'constantes';
  const resSel = residents ? residentSelect(residents, '', {}) : null;
  const when = h('input.input', { type: 'datetime-local', value: localDateTimeInput() });
  const comment = h('input.input', { placeholder: 'Commentaire (facultatif)', maxLength: 500 });

  // Constantes
  const sys = numberInput(T.tension, 'Systolique');
  const dia = numberInput({ ...T.tension, min: T.tension.min2, max: T.tension.max2 }, 'Diastolique');
  const inputs = {
    pouls: numberInput(T.pouls, 'bpm'),
    temperature: numberInput(T.temperature, '°C'),
    spo2: numberInput(T.spo2, '%'),
    frequence_respiratoire: numberInput(T.frequence_respiratoire, '/min'),
    glycemie: numberInput(T.glycemie, 'g/L'),
    poids: numberInput(T.poids, 'kg'),
  };
  let pain = null;
  const painSel = segmented(Array.from({ length: 11 }, (_, i) => [i, String(i)]), null, (v) => { pain = v; }, { allowNone: true });

  // Apports
  let meal = null; let mealPct = null; let drink = null;
  const mealSel = segmented(state.meta.meals, null, (v) => { meal = v; }, { allowNone: true });
  const pctSel = segmented([[0, '0 %'], [25, '25 %'], [50, '50 %'], [75, '75 %'], [100, '100 %']], null, (v) => { mealPct = v; }, { allowNone: true });
  const drinkCustom = h('input.input', { type: 'number', min: 10, max: 3000, step: 10, placeholder: 'Autre quantité (mL)' });
  const drinkSel = segmented([[50, '50 mL'], [100, '100 mL'], [150, '150 mL'], [200, '200 mL'], [250, '250 mL'], [300, '300 mL']], null, (v) => { drink = v; drinkCustom.value = ''; }, { allowNone: true });

  // Élimination
  let bristol = null; let stoolQty = null; let urine = null;
  const bristolSel = segmented(Object.entries(state.meta.bristol).map(([k]) => [k, `Type ${k}`]), null, (v) => { bristol = v; bristolHint.textContent = v ? state.meta.bristol[v] : ''; }, { allowNone: true });
  const bristolHint = h('div.hint');
  const stoolSel = segmented(T.selles.options, null, (v) => { stoolQty = v; }, { allowNone: true });
  const urineSel = segmented(T.urines.options, null, (v) => { urine = v; }, { allowNone: true });

  // Bien-être
  let sleep = null; let mood = null;
  const sleepSel = segmented(T.sommeil.options, null, (v) => { sleep = v; }, { allowNone: true });
  const moodSel = segmented(T.humeur.options, null, (v) => { mood = v; }, { allowNone: true });

  const sections = {
    constantes: h('div.form-grid', null,
      h('div.field', null, h('label', null, 'Tension artérielle (mmHg)'), h('div.row.gap-s', null, sys, h('span.muted', null, '/'), dia)),
      field('Pouls (bpm)', inputs.pouls),
      field('Température (°C)', inputs.temperature),
      field('Saturation SpO₂ (%)', inputs.spo2),
      field('Fréquence respiratoire (/min)', inputs.frequence_respiratoire),
      field('Glycémie capillaire (g/L)', inputs.glycemie, { hint: 'Acte selon délégation / protocole de l\'établissement.' }),
      field('Poids (kg)', inputs.poids),
      h('div.field.span-2', null, h('label', null, 'Douleur — échelle numérique (0 = aucune, 10 = maximale)'), painSel)),
    apports: h('div.stack', null,
      h('div.field', null, h('label', null, 'Repas'), mealSel),
      h('div.field', null, h('label', null, 'Quantité consommée'), pctSel),
      h('hr'),
      h('div.field', null, h('label', null, 'Boisson'), drinkSel, drinkCustom)),
    elimination: h('div.stack', null,
      h('div.field', null, h('label', null, 'Selles — échelle de Bristol'), bristolSel, bristolHint),
      h('div.field', null, h('label', null, 'Quantité'), stoolSel),
      h('hr'),
      h('div.field', null, h('label', null, 'Urines'), urineSel)),
    bien_etre: h('div.stack', null,
      h('div.field', null, h('label', null, 'Sommeil (nuit écoulée)'), sleepSel),
      h('div.field', null, h('label', null, 'Humeur / comportement'), moodSel)),
  };
  const body = h('div');
  const tabsEl = h('div.tabs');
  const renderTabs = () => {
    mount(tabsEl, GROUPS.map(([k, t, ic]) => h('button.tab', { type: 'button', class: { active: k === group }, onClick: () => { group = k; renderTabs(); mount(body, sections[group]); } }, icon(ic, 'icon-sm'), t)));
  };
  renderTabs();
  mount(body, sections[group]);

  const resident = options.resident_id ? (await getResidents()).find((r) => r.id === Number(options.resident_id)) : null;
  const btn = h('button.btn.btn-primary', { type: 'button' }, icon('check'), 'Enregistrer');
  const m = modal({
    title: resident ? `Surveillance — ${residentName(resident, { civility: false })}` : 'Nouvelle surveillance',
    size: 'lg',
    body: h('div.stack', null,
      resSel ? field('Résident', resSel) : null,
      tabsEl,
      body,
      h('div.form-grid', null, field('Date et heure', when), field('Commentaire', comment))),
    footer: [h('span.small.muted.spacer', null, 'Seuls les champs remplis sont enregistrés.'), h('button.btn', { type: 'button', onClick: () => m.close() }, 'Annuler'), btn],
  });

  btn.addEventListener('click', () => withLoading(btn, async () => {
    const rid = Number(options.resident_id || resSel?.value);
    if (!rid) throw new Error('Choisissez un résident.');
    const measured_at = inputToIso(when.value) || new Date().toISOString();
    const base = { resident_id: rid, measured_at, comment: comment.value.trim() || null };
    const items = [];
    const num = (el) => (el.value === '' ? null : Number(String(el.value).replace(',', '.')));
    if (sys.value || dia.value) items.push({ ...base, type: 'tension', value: num(sys), value2: num(dia) });
    for (const [type, el] of Object.entries(inputs)) if (el.value !== '') items.push({ ...base, type, value: num(el) });
    if (pain !== null && pain !== undefined) items.push({ ...base, type: 'douleur', value: Number(pain) });
    if (meal || mealPct !== null) {
      if (!meal || mealPct === null || mealPct === undefined) throw new Error('Repas : choisissez le repas ET la quantité consommée.');
      items.push({ ...base, type: 'repas', text_value: meal, value: Number(mealPct) });
    }
    const ml = drinkCustom.value ? Number(drinkCustom.value) : drink;
    if (ml) items.push({ ...base, type: 'hydratation', value: Number(ml) });
    if (bristol) items.push({ ...base, type: 'selles', value: Number(bristol), text_value: stoolQty || null });
    if (urine) items.push({ ...base, type: 'urines', text_value: urine });
    if (sleep) items.push({ ...base, type: 'sommeil', text_value: sleep });
    if (mood) items.push({ ...base, type: 'humeur', text_value: mood });
    if (!items.length) throw new Error('Aucune mesure saisie.');
    const res = await api.post('/observations', { items }, { queue: 'Surveillance' });
    m.close();
    if (!res.queued) {
      ok(`${items.length} mesure(s) enregistrée(s).`);
      showAlerts(res.alerts);
    }
    options.onSaved?.(res);
  }));
  return m;
}

/** Affiche les alertes déclenchées par une saisie */
export function showAlerts(alerts = []) {
  if (!alerts?.length) return;
  const m = modal({
    title: 'Alerte déclenchée',
    size: 'sm',
    body: h('div.stack', null, alerts.map((a) => h(`div.callout.${a.level === 'critique' ? 'callout-danger' : 'callout-warning'}`, null, icon('alert'),
      h('div', null, h('div.row.gap-s', null, levelBadge(a.level), h('strong', null, a.title)), a.message ? h('div.small.mt-s', null, a.message) : null)))),
    footer: [h('a.btn', { href: '#/alertes', onClick: () => m.close() }, 'Voir les alertes'), h('button.btn.btn-primary', { onClick: () => m.close() }, 'J\'ai compris')],
  });
  if (alerts.some((a) => a.level === 'critique')) toast('Alerte critique : prévenez immédiatement l\'infirmier(e).', 'error', { duration: 8000 });
}
