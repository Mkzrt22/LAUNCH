// Paramètres de l'établissement : identité, secteurs, postes et horaires, seuils d'alerte, sécurité.
import { h, icon, mount } from '../core/dom.js';
import { state, can } from '../core/store.js';
import { api } from '../core/api.js';
import { setQuery, render as rerender } from '../core/router.js';
import {
  modal, field, select, checkbox, switchInput, withLoading, badge, empty, pageHeader, tabs,
  errorBox, ok, confirm,
} from '../core/ui.js';
import { num, readableColors } from '../core/format.js';

const TABS = [
  ['etablissement', 'Établissement'],
  ['secteurs', 'Secteurs'],
  ['postes', 'Postes & horaires'],
  ['seuils', "Seuils d'alerte"],
  ['securite', 'Sécurité'],
];

const SHIFT_KINDS = { travail: 'Travail', formation: 'Formation', repos: 'Repos', absence: 'Absence' };
const REQUIRED_SHIFTS = ['M', 'S', 'N', 'R'];
const SLOT_KEYS = ['matin', 'midi', 'apres_midi', 'soir', 'nuit'];

/** Seuils : [clé, libellé, opérateur, unité, pas, valeur par défaut] regroupés par thème */
const THRESHOLD_GROUPS = [
  ['Température', 'thermometer', [
    ['temp_high', 'Fièvre (alerte « attention »)', '≥', '°C', 0.1, 38],
    ['temp_critical', 'Fièvre élevée (alerte critique)', '≥', '°C', 0.1, 39],
    ['temp_low', 'Hypothermie', '<', '°C', 0.1, 35.5],
  ]],
  ['Saturation en oxygène', 'wind', [
    ['spo2_low', 'Saturation basse', '<', '%', 1, 94],
    ['spo2_critical', 'Saturation très basse (critique)', '<', '%', 1, 90],
  ]],
  ['Tension artérielle', 'activity', [
    ['sys_high', 'Systolique élevée', '≥', 'mmHg', 1, 180],
    ['sys_critical', 'Systolique critique', '≥', 'mmHg', 1, 200],
    ['sys_low', 'Systolique basse (critique si 10 mmHg en dessous)', '<', 'mmHg', 1, 90],
    ['dia_high', 'Diastolique élevée', '≥', 'mmHg', 1, 110],
  ]],
  ['Pouls et respiration', 'heart', [
    ['pulse_high', 'Pouls rapide', '>', 'bpm', 1, 120],
    ['pulse_low', 'Pouls lent', '<', 'bpm', 1, 45],
    ['resp_high', 'Fréquence respiratoire élevée', '>', '/min', 1, 25],
  ]],
  ['Glycémie', 'droplet', [
    ['gly_low', 'Hypoglycémie (critique)', '<', 'g/L', 0.01, 0.7],
    ['gly_high', 'Hyperglycémie', '>', 'g/L', 0.01, 3],
  ]],
  ['Douleur', 'zap', [
    ['pain', 'Douleur (EVA / EN)', '≥', '/10', 1, 4],
    ['pain_critical', 'Douleur intense (critique)', '≥', '/10', 1, 7],
  ]],
  ['Nutrition, hydratation et élimination', 'utensils', [
    ['weight_loss_pct_month', 'Perte de poids sur 1 mois', '≥', '%', 0.5, 5],
    ['hydration_min_ml', 'Hydratation minimale de la veille (critique sous la moitié)', '<', 'mL/j', 50, 1000],
    ['meal_min_pct', 'Apports alimentaires moyens de la veille', '<', '%', 5, 50],
    ['no_stool_days', 'Jours sans selles (critique à +2 jours)', '≥', 'jours', 1, 3],
  ]],
  ['Chutes', 'walk', [
    ['falls_30_days', 'Chutes répétées sur 30 jours', '≥', 'chutes', 1, 2],
  ]],
];

/** Recharge les référentiels partagés (menu, formulaires) après une modification */
async function reloadMeta() {
  try {
    const meta = await api.get('/meta');
    state.meta = meta;
    state.settings = meta.settings;
    state.sectors = meta.sectors;
  } catch { /* l'événement temps réel « settings » prendra le relais */ }
}

function errorCallout() {
  const el = h('div.callout.callout-danger', { hidden: true, attrs: { role: 'alert' } });
  el.show = (msg) => { mount(el, icon('alert'), h('div', null, msg)); el.hidden = false; };
  el.clear = () => { el.hidden = true; };
  return el;
}

/** Champ avec unité accolée (le libellé cible bien la zone de saisie) */
function fieldWithUnit(labelText, input, unit, hint) {
  input.id = input.id || `f${Math.random().toString(36).slice(2, 9)}`;
  return h('div.field', null, h('label', { htmlFor: input.id }, labelText),
    h('div.input-group', null, input, h('span.addon', null, unit)),
    hint ? h('div.hint', null, hint) : null);
}

function saveBar(btn, error, extra) {
  return h('div.stack.mt-m', null, error, h('div.row.wrap.gap-s', null, btn, extra || null));
}

export default async function adminSettings(ctx) {
  if (!can('settings.manage')) {
    return h('div.page', null, empty('lock', 'Accès réservé', 'Les paramètres de l\'établissement sont réservés à l\'administrateur.'));
  }

  let settings;
  let sectors;
  try {
    [settings, sectors] = await Promise.all([api.get('/settings'), api.get('/sectors')]);
  } catch (err) {
    return h('div.page', null, pageHeader('Paramètres'), errorBox(err, () => rerender()));
  }

  let current = TABS.some(([k]) => k === ctx.query.tab) ? ctx.query.tab : 'etablissement';
  const content = h('div.settings-content');
  const tabBar = tabs(TABS, current, (k) => { current = k; setQuery({ tab: k }); renderTab(); });

  async function saveSettings(btn, error, payload, message) {
    error.clear();
    await withLoading(btn, async () => {
      try {
        settings = await api.put('/settings', payload);
        await reloadMeta();
        ok(message || 'Paramètres enregistrés');
      } catch (err) {
        error.show(err.message);
      }
    });
  }

  // ── Établissement ───────────────────────────────────────────────────
  function establishmentTab() {
    const e = settings.establishment || {};
    const inputs = {
      app_name: h('input.input', { value: settings.app_name || '', maxLength: 40, required: true }),
      name: h('input.input', { value: e.name || '', maxLength: 160, required: true }),
      address: h('textarea.textarea', { value: e.address || '', maxLength: 300, rows: 2 }),
      phone: h('input.input', { type: 'tel', value: e.phone || '', maxLength: 30 }),
      finess: h('input.input', { value: e.finess || '', maxLength: 20, inputMode: 'numeric' }),
      emergency_phone: h('input.input', { type: 'tel', value: e.emergency_phone || '', maxLength: 30 }),
      on_call_phone: h('input.input', { type: 'tel', value: e.on_call_phone || '', maxLength: 30 }),
    };
    const error = errorCallout();
    const btn = h('button.btn.btn-primary', {
      onClick: () => {
        const v = (k) => inputs[k].value.trim() || null;
        if (!v('app_name') || !v('name')) return error.show("Le nom de l'application et le nom de l'établissement sont obligatoires.");
        return saveSettings(btn, error, {
          app_name: v('app_name'),
          establishment: { name: v('name'), address: v('address'), phone: v('phone'), finess: v('finess'), emergency_phone: v('emergency_phone'), on_call_phone: v('on_call_phone') },
        }, 'Informations de l\'établissement enregistrées');
      },
    }, icon('check'), 'Enregistrer');
    return h('div.card', null,
      h('div.card-header', null, h('h2.card-title', null, icon('home'), 'Identité de l\'établissement')),
      h('div.card-body', null,
        h('div.form-grid', null,
          field("Nom de l'application", inputs.app_name, { required: true, hint: 'Affiché dans le menu et l\'écran de connexion.' }),
          field("Nom de l'établissement", inputs.name, { required: true }),
          field('Adresse', inputs.address, { cls: 'span-2' }),
          field('Téléphone (standard)', inputs.phone),
          field('N° FINESS', inputs.finess, { hint: 'Identifiant national de l\'établissement (9 chiffres).' }),
          field("Numéro d'urgence", inputs.emergency_phone, { hint: 'Affiché sur l\'accueil et les fiches de liaison (ex. 15).' }),
          field("Téléphone de l'astreinte (IDE / cadre)", inputs.on_call_phone)),
        saveBar(btn, error)));
  }

  // ── Secteurs ────────────────────────────────────────────────────────
  function sectorsTab() {
    const list = h('div.table-wrap', { attrs: { tabindex: '0' } }, h('table.table.rtable', null,
      h('thead', null, h('tr', null, ['Secteur', 'Étage', 'Résidents', 'Ordre', 'Statut', ''].map((t) => h('th', { attrs: { scope: 'col' } }, t)))),
      h('tbody', null, sectors.length ? sectors.map((s) => h('tr', { class: { inactive: !s.active } },
        h('td', { dataset: { label: 'Secteur' } }, h('div.row.gap-s', null, h('span.color-swatch', { style: { background: s.color } }),
          h('span.strong', null, s.name), s.protected ? badge('Unité protégée', 'warning', 'lock') : null)),
        h('td', { dataset: { label: 'Étage' } }, s.floor || h('span.muted', null, '—')),
        h('td.num', { dataset: { label: 'Résidents' } }, num(s.residents_count || 0, 0)),
        h('td.num', { dataset: { label: 'Ordre' } }, String(s.position ?? 0)),
        h('td', { dataset: { label: 'Statut' } }, s.active ? badge('Actif', 'success') : badge('Inactif', 'neutral')),
        h('td', { dataset: { label: 'Actions' } }, can('sectors.manage')
          ? h('button.btn.btn-sm.btn-ghost', { onClick: () => sectorForm(s), attrs: { 'aria-label': `Modifier le secteur ${s.name}` } }, icon('edit', 'icon-sm'), 'Modifier') : null)))
        : h('tr', null, h('td', { colSpan: 6 }, empty('layers', 'Aucun secteur'))))));
    return h('div.card', null,
      h('div.card-header', null, h('h2.card-title', null, icon('layers'), 'Secteurs / unités de vie'), h('div.spacer'),
        can('sectors.manage') ? h('button.btn.btn-primary.btn-sm', { onClick: () => sectorForm() }, icon('plus'), 'Nouveau secteur') : null),
      h('div.card-body', null, list,
        h('p.tiny.muted.mt-s', null, 'Créer un secteur crée aussi son fil de discussion d\'équipe. Un secteur désactivé n\'apparaît plus dans les filtres, mais son historique est conservé.')));
  }

  function sectorForm(s = null) {
    const name = h('input.input', { value: s?.name || '', maxLength: 80, required: true });
    const floor = h('input.input', { value: s?.floor || '', maxLength: 40, placeholder: 'Ex. : Rez-de-chaussée, 1er étage' });
    const color = h('input.input.color-input', { type: 'color', value: s?.color || '#2f7d6d', attrs: { 'aria-label': 'Couleur du secteur' } });
    const position = h('input.input', { type: 'number', min: 0, max: 100, step: 1, value: s?.position ?? sectors.length });
    const prot = checkbox('Unité protégée (UVP / unité Alzheimer)', !!s?.protected);
    const active = switchInput('Secteur actif', s ? !!s.active : true);
    const error = errorCallout();
    const btn = h('button.btn.btn-primary', { onClick: submit }, icon('check'), s ? 'Enregistrer' : 'Créer le secteur');
    const m = modal({
      title: s ? `Secteur « ${s.name} »` : 'Nouveau secteur',
      body: h('div.stack', null, h('div.form-grid', null,
        field('Nom', name, { required: true, cls: 'span-2' }),
        field('Étage / bâtiment', floor),
        field('Couleur', color, { hint: 'Repère visuel dans les listes et le planning.' }),
        field("Ordre d'affichage", position),
        h('div.field', null, h('span.field-label', null, 'Options'), prot, active)), error),
      footer: [h('button.btn', { onClick: () => m.close() }, 'Annuler'), btn],
    });
    function submit() {
      error.clear();
      if (!name.value.trim()) { name.classList.add('invalid'); return error.show('Le nom du secteur est obligatoire.'); }
      const body = {
        name: name.value.trim(), floor: floor.value.trim() || null, color: color.value,
        protected: prot.input.checked, position: Number(position.value) || 0, active: active.input.checked,
      };
      return withLoading(btn, async () => {
        try {
          if (s) await api.patch(`/sectors/${s.id}`, body);
          else await api.post('/sectors', body);
          sectors = await api.get('/sectors');
          await reloadMeta();
          m.close();
          ok(s ? 'Secteur mis à jour' : 'Secteur créé');
          renderTab();
        } catch (err) { error.show(err.message); }
      });
    }
  }

  // ── Postes & créneaux ──────────────────────────────────────────────
  function shiftsTab() {
    let shifts = (settings.shifts || []).map((x) => ({ ...x }));
    const tbody = h('tbody');
    const error = errorCallout();

    const renderRows = () => mount(tbody, shifts.map((sh, i) => {
      const locked = REQUIRED_SHIFTS.includes(sh.code) && (settings.shifts || []).some((x) => x.code === sh.code);
      const set = (k) => (e) => {
        sh[k] = e.target.value;
        if (k === 'color') { const rc = readableColors(e.target.value); preview.style.background = rc.background; preview.style.color = rc.color; }
        if (k === 'code') { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); sh.code = e.target.value; preview.textContent = sh.code; }
      };
      const preview = h('span.shift-swatch', { style: readableColors(sh.color) }, sh.code);
      return h('tr', null,
        h('td', { dataset: { label: 'Code' } }, h('div.row.gap-s', null, preview,
          h('input.input.input-code', { value: sh.code, maxLength: 4, readOnly: locked, attrs: { 'aria-label': 'Code', title: locked ? 'Poste obligatoire' : '' }, onInput: set('code') }))),
        h('td', { dataset: { label: 'Libellé' } }, h('input.input', { value: sh.label, maxLength: 40, attrs: { 'aria-label': 'Libellé' }, onInput: set('label') })),
        h('td', { dataset: { label: 'Début' } }, h('input.input.input-time', { type: 'time', value: sh.start || '', attrs: { 'aria-label': 'Heure de début' }, onInput: set('start') })),
        h('td', { dataset: { label: 'Fin' } }, h('input.input.input-time', { type: 'time', value: sh.end || '', attrs: { 'aria-label': 'Heure de fin' }, onInput: set('end') })),
        h('td', { dataset: { label: 'Couleur' } }, h('input.input.color-input', { type: 'color', value: sh.color, attrs: { 'aria-label': 'Couleur' }, onInput: set('color') })),
        h('td', { dataset: { label: 'Type' } }, select(SHIFT_KINDS, sh.kind, { attrs: { 'aria-label': 'Type' }, onChange: set('kind') })),
        h('td', { dataset: { label: 'Supprimer' } }, locked
          ? h('span.tiny.muted', { attrs: { title: 'Les postes M, S, N et R sont obligatoires' } }, 'Obligatoire')
          : h('button.btn.btn-sm.btn-ghost', {
            attrs: { 'aria-label': `Supprimer le poste ${sh.label}` },
            onClick: async () => {
              if (sh.code && !(await confirm(`Supprimer le poste « ${sh.label || sh.code} » ?`, { detail: 'Les jours de planning déjà saisis avec ce code resteront enregistrés mais n\'auront plus de libellé ni de couleur.', danger: true, okLabel: 'Supprimer' }))) return;
              shifts.splice(i, 1); renderRows();
            },
          }, icon('trash', 'icon-sm'))));
    }));
    renderRows();

    const addBtn = h('button.btn.btn-sm', {
      onClick: () => {
        if (shifts.length >= 20) return error.show('20 postes au maximum.');
        shifts.push({ code: '', label: '', start: '', end: '', color: '#607d8b', kind: 'travail' });
        renderRows();
        tbody.querySelector('tr:last-child input')?.focus();
        return undefined;
      },
    }, icon('plus'), 'Ajouter un poste');

    const saveBtn = h('button.btn.btn-primary', {
      onClick: () => {
        error.clear();
        const clean = shifts.map((sh) => ({ code: (sh.code || '').trim(), label: (sh.label || '').trim(), start: sh.start || null, end: sh.end || null, color: sh.color, kind: sh.kind }));
        const missing = clean.find((sh) => !sh.code || !sh.label);
        if (missing) return error.show('Chaque poste doit avoir un code et un libellé.');
        const codes = clean.map((sh) => sh.code);
        if (new Set(codes).size !== codes.length) return error.show('Les codes de poste doivent être uniques.');
        const absent = REQUIRED_SHIFTS.filter((c) => !codes.includes(c));
        if (absent.length) return error.show(`Postes obligatoires manquants : ${absent.join(', ')}.`);
        const halfTime = clean.find((sh) => (sh.start && !sh.end) || (!sh.start && sh.end));
        if (halfTime) return error.show(`Poste « ${halfTime.label} » : renseignez à la fois l'heure de début et de fin (ou aucune).`);
        return saveSettings(saveBtn, error, { shifts: clean }, 'Postes enregistrés').then(() => { shifts = (settings.shifts || []).map((x) => ({ ...x })); renderRows(); });
      },
    }, icon('check'), 'Enregistrer les postes');

    // Créneaux de soins
    const slotInputs = {};
    const slotError = errorCallout();
    const slotRows = SLOT_KEYS.map((k) => {
      const sl = settings.slots?.[k] || {};
      slotInputs[k] = {
        label: h('input.input', { value: sl.label || '', maxLength: 30, attrs: { 'aria-label': `Libellé du créneau ${k}` } }),
        start: h('input.input.input-time', { type: 'time', value: sl.start || '', attrs: { 'aria-label': 'Début' } }),
        end: h('input.input.input-time', { type: 'time', value: sl.end || '', attrs: { 'aria-label': 'Fin' } }),
      };
      return h('tr', null,
        h('td', { dataset: { label: 'Créneau' } }, slotInputs[k].label),
        h('td', { dataset: { label: 'Début' } }, slotInputs[k].start),
        h('td', { dataset: { label: 'Fin' } }, slotInputs[k].end));
    });
    const slotBtn = h('button.btn.btn-primary', {
      onClick: () => {
        slotError.clear();
        const slots = {};
        for (const k of SLOT_KEYS) {
          const v = { label: slotInputs[k].label.value.trim(), start: slotInputs[k].start.value, end: slotInputs[k].end.value };
          if (!v.label || !v.start || !v.end) return slotError.show('Chaque créneau doit avoir un libellé, une heure de début et de fin.');
          slots[k] = v;
        }
        return saveSettings(slotBtn, slotError, { slots }, 'Créneaux de soins enregistrés');
      },
    }, icon('check'), 'Enregistrer les créneaux');

    return h('div.stack.gap-m', null,
      h('div.card', null,
        h('div.card-header', null, h('h2.card-title', null, icon('calendar'), 'Postes du planning'), h('div.spacer'), addBtn),
        h('div.card-body', null,
          h('p.small.muted.mb-s', null, 'Codes utilisés dans le planning de l\'équipe. Les postes M (matin), S (soir), N (nuit) et R (repos) sont obligatoires. Un poste de nuit peut finir le lendemain (ex. 21:00 → 07:00).'),
          h('div.table-wrap', { attrs: { tabindex: '0' } }, h('table.table.rtable.shift-editor', null,
            h('thead', null, h('tr', null, ['Code', 'Libellé', 'Début', 'Fin', 'Couleur', 'Type', ''].map((t) => h('th', { attrs: { scope: 'col' } }, t)))),
            tbody)),
          saveBar(saveBtn, error))),
      h('div.card', null,
        h('div.card-header', null, h('h2.card-title', null, icon('clock'), 'Créneaux de soins')),
        h('div.card-body', null,
          h('p.small.muted.mb-s', null, 'Moments de la journée utilisés pour organiser la tournée. La journée de soins commence au début du créneau « matin » : avant cette heure, les soins de nuit sont rattachés à la veille.'),
          h('div.table-wrap', { attrs: { tabindex: '0' } }, h('table.table.rtable', null,
            h('thead', null, h('tr', null, ['Créneau', 'Début', 'Fin'].map((t) => h('th', { attrs: { scope: 'col' } }, t)))),
            h('tbody', null, slotRows))),
          saveBar(slotBtn, slotError))));
  }

  // ── Seuils d'alerte ────────────────────────────────────────────────
  function thresholdsTab() {
    const t = settings.thresholds || {};
    const inputs = {};
    const error = errorCallout();
    const groups = THRESHOLD_GROUPS.map(([title, ic, items]) => h('fieldset.card.card-flat.threshold-group', null,
      h('legend.card-title', null, icon(ic), title),
      items.map(([key, lbl, op, unit, step, def]) => {
        inputs[key] = h('input.input.input-threshold', { type: 'number', step, min: 0, max: 10000, value: t[key] ?? def, required: true, inputMode: 'decimal' });
        return h('div.threshold-row', null,
          h('label', { htmlFor: (inputs[key].id = `th-${key}`) }, lbl),
          h('div.threshold-input', null,
            h('span.threshold-op', { attrs: { 'aria-hidden': 'true' } }, op),
            h('div.input-group', null, inputs[key], h('span.addon', null, unit))),
          h('div.tiny.muted.threshold-default', null, `Défaut : ${op} ${num(def, 2)} ${unit}`));
      })));

    const btn = h('button.btn.btn-primary', {
      onClick: () => {
        error.clear();
        const values = {};
        for (const [key, el] of Object.entries(inputs)) {
          el.classList.remove('invalid');
          const v = el.value === '' ? NaN : Number(el.value);
          if (!Number.isFinite(v) || v < 0 || v > 10000) { el.classList.add('invalid'); el.focus(); return error.show('Valeur invalide : saisissez un nombre positif.'); }
          values[key] = v;
        }
        const incoherent = [
          [values.temp_critical > values.temp_high, 'La fièvre critique doit être supérieure au seuil de fièvre.'],
          [values.temp_low < values.temp_high, "Le seuil d'hypothermie doit être inférieur au seuil de fièvre."],
          [values.spo2_critical < values.spo2_low, 'La saturation critique doit être inférieure à la saturation basse.'],
          [values.sys_critical > values.sys_high, 'La systolique critique doit être supérieure à la systolique élevée.'],
          [values.sys_low < values.sys_high, 'La systolique basse doit être inférieure à la systolique élevée.'],
          [values.pulse_low < values.pulse_high, 'Le pouls lent doit être inférieur au pouls rapide.'],
          [values.gly_low < values.gly_high, "L'hypoglycémie doit être inférieure à l'hyperglycémie."],
          [values.pain_critical > values.pain, 'La douleur critique doit être supérieure au seuil de douleur.'],
          [values.pain <= 10 && values.pain_critical <= 10, 'Les seuils de douleur sont sur une échelle de 0 à 10.'],
          [values.spo2_low <= 100 && values.meal_min_pct <= 100 && values.weight_loss_pct_month <= 100, 'Les pourcentages ne peuvent pas dépasser 100.'],
        ].find(([good]) => !good);
        if (incoherent) return error.show(incoherent[1]);
        return saveSettings(btn, error, { thresholds: values }, "Seuils d'alerte enregistrés");
      },
    }, icon('check'), 'Enregistrer les seuils');

    const resetBtn = h('button.btn.btn-ghost', {
      onClick: async () => {
        if (!(await confirm('Remettre tous les seuils à leur valeur par défaut ? (Il faudra ensuite enregistrer.)', { okLabel: 'Rétablir' }))) return;
        for (const [, , items] of THRESHOLD_GROUPS) for (const [key, , , , , def] of items) inputs[key].value = def;
      },
    }, icon('refresh'), 'Valeurs par défaut');

    return h('div.stack.gap-m', null,
      h('div.callout.callout-info', null, icon('info'), h('div.small', null,
        'Ces seuils déclenchent les alertes automatiques à la saisie des surveillances (constantes, poids, douleur) et lors des contrôles périodiques (selles, hydratation, repas, chutes). ',
        h('strong', null, 'Ils doivent être validés par le médecin coordonnateur'), ' et peuvent être individualisés dans le projet de soins de chaque résident.')),
      h('div.threshold-grid', null, groups),
      saveBar(btn, error, resetBtn));
  }

  // ── Sécurité ───────────────────────────────────────────────────────
  function securityTab() {
    const sec = settings.security || {};
    const idle = h('input.input', { type: 'number', min: 1, max: 120, step: 1, value: sec.idle_lock_minutes ?? 10, required: true });
    const edit = h('input.input', { type: 'number', min: 0, max: 168, step: 1, value: sec.transmission_edit_hours ?? 24, required: true });
    const error = errorCallout();
    const btn = h('button.btn.btn-primary', {
      onClick: () => {
        error.clear();
        const a = Number(idle.value); const b = Number(edit.value);
        if (!Number.isInteger(a) || a < 1 || a > 120) return error.show('Verrouillage : entre 1 et 120 minutes.');
        if (!Number.isInteger(b) || b < 0 || b > 168) return error.show('Délai de modification : entre 0 et 168 heures.');
        return saveSettings(btn, error, { security: { idle_lock_minutes: a, transmission_edit_hours: b } }, 'Paramètres de sécurité enregistrés');
      },
    }, icon('check'), 'Enregistrer');
    return h('div.stack.gap-m', null,
      h('div.card', null,
        h('div.card-header', null, h('h2.card-title', null, icon('lock'), 'Sessions et traçabilité')),
        h('div.card-body', null,
          h('div.form-grid', null,
            fieldWithUnit('Verrouillage automatique après inactivité', idle, 'minutes',
              'Sur les postes partagés et tablettes, l\'écran se verrouille après ce délai (avec 30 s d\'avertissement). Recommandé : 5 à 15 min.'),
            fieldWithUnit('Modification des transmissions par leur auteur', edit, 'heures',
              'Au-delà, seul l\'encadrement peut corriger une transmission (traçabilité du dossier de soins). 0 = jamais.')),
          saveBar(btn, error))),
      notificationsPrivacyCard(),
      h('div.callout', null, icon('shield'), h('div.small', null,
        h('div.strong', null, 'Réglages fixés par le serveur'),
        h('ul.plain-list', null,
          h('li', null, 'Durée maximale d\'une session : 12 h par défaut (variable SESSION_MAX_HOURS) ; déconnexion après 60 min sans activité (SESSION_IDLE_MINUTES).'),
          h('li', null, 'Verrouillage d\'un compte 15 min après 5 échecs de connexion ; mots de passe d\'au moins 10 caractères avec lettres et chiffres, stockés chiffrés (scrypt).'),
          h('li', null, 'Toutes les consultations de dossiers, modifications et exports sont tracés dans le journal d\'audit.'),
          h('li', null, 'En production, l\'hébergement des données de santé doit être certifié HDS (voir docs/CONFORMITE.md).')))));
  }

  /** Confidentialité des notifications sur l'écran verrouillé des téléphones */
  function notificationsPrivacyCard() {
    const error = errorCallout();
    const details = switchInput('Afficher un aperçu du contenu dans les notifications', !!settings.notifications?.show_details);
    const btn = h('button.btn.btn-primary', {
      onClick: () => saveSettings(btn, error, { notifications: { show_details: details.input.checked } }, 'Réglage des notifications enregistré'),
    }, icon('check'), 'Enregistrer');
    return h('div.card', null,
      h('div.card-header', null, h('h2.card-title', null, icon('bell'), 'Notifications sur les téléphones')),
      h('div.card-body', null,
        h('p.small.muted', null,
          'Par défaut, une notification indique seulement le type d\'événement et la chambre (« Alerte critique — chambre 12 », « Message de Julie M. »), '
          + 'sans aucune donnée de santé : elle peut s\'afficher sur un écran verrouillé, visible de tous. Le détail s\'ouvre dans l\'application, après connexion.'),
        details,
        h('p.tiny.muted.mt-s', null,
          'Activé, l\'aperçu reprend le libellé de l\'alerte ou le début du message. À réserver aux établissements dont les téléphones sont professionnels, '
          + 'verrouillés par code et configurés pour masquer le contenu des notifications sur l\'écran verrouillé.'),
        saveBar(btn, error)));
  }

  function renderTab() {
    const fn = { etablissement: establishmentTab, secteurs: sectorsTab, postes: shiftsTab, seuils: thresholdsTab, securite: securityTab }[current];
    mount(content, fn());
  }
  renderTab();

  return h('div.page', null,
    pageHeader('Paramètres', state.settings?.establishment?.name || 'Établissement'),
    tabBar,
    content);
}
