// Feuilles de surveillance du secteur : repas, hydratation, élimination, constantes, nuit & humeur.
// Saisie rapide « au lit du résident » : un toucher = une mesure enregistrée.
import { h, icon, mount, debounce } from '../core/dom.js';
import { state, can, setSector } from '../core/store.js';
import { api } from '../core/api.js';
import { empty, errorBox, fail, toast, tabs, sectorSelect, roomBadge, progress, confirm, haptic } from '../core/ui.js';
import { today, addDays, dayLabel, shortDate, time, residentName, num, inputToIso, dateFromStr } from '../core/format.js';
import { setQuery } from '../core/router.js';
import { openObservationForm, showAlerts } from '../components/observation-form.js';

const TABS = [
  ['repas', 'Repas', 'utensils', 'repas'],
  ['hydratation', 'Hydratation', 'cup', 'hydratation'],
  ['elimination', 'Élimination', 'refresh', 'selles,urines'],
  ['constantes', 'Constantes', 'thermometer', 'tension,pouls,temperature,spo2,frequence_respiratoire,glycemie,douleur,poids'],
  ['nuit', 'Nuit & humeur', 'moon', 'sommeil,humeur'],
];
const MAIN_MEALS = ['petit_dejeuner', 'dejeuner', 'gouter', 'diner'];
const MEAL_TIME = { petit_dejeuner: '08:00', dejeuner: '12:15', gouter: '16:00', diner: '18:45', collation: '21:30' };
const DEFAULT_TIME = { hydratation: '12:00', selles: '10:00', urines: '10:00', sommeil: '07:00', humeur: '15:00' };
/** Nombre de jours entre une date (YYYY-MM-DD) et la date de référence */
function daysSince(dateStr, ref) {
  if (!dateStr) return 99;
  return Math.round((dateFromStr(ref) - dateFromStr(dateStr)) / 86400000);
}

const CONST_COLS = [
  ['tension', 'TA'], ['pouls', 'Pouls'], ['temperature', 'T°'], ['spo2', 'SpO₂'], ['frequence_respiratoire', 'FR'],
  ['douleur', 'Douleur'], ['glycemie', 'Glycémie'], ['poids', 'Poids'],
];

export default async function surveillance(ctx) {
  ctx.setTitle('Surveillance');
  const root = h('div.page.surveillance-page');
  const T = state.meta.observation_types;
  const th = state.settings?.thresholds || {};
  const maxBack = can('observations.delete_any') ? 7 : 2;
  const f = {
    tab: TABS.some((t) => t[0] === ctx.query.tab) ? ctx.query.tab : 'repas',
    date: ctx.query.date || today(),
    q: '',
  };
  let sheet = null;
  const rows = new Map();

  const listEl = h('div.card.sheet');
  const headerEl = h('div');
  const tabsHost = h('div.mb-m');

  // ── Chargement ────────────────────────────────────────────────────
  async function load({ silent = false } = {}) {
    if (!silent) mount(listEl, h('div.page-loading', null, h('div.spinner')));
    const types = TABS.find((t) => t[0] === f.tab)[3];
    try {
      sheet = await api.get('/observations/sheet', { date: f.date, types, sector: state.sector || '' });
      if (!ctx.isActive()) return;
      renderList();
    } catch (err) {
      mount(listEl, errorBox(err, () => load()));
    }
  }

  // ── Enregistrement ────────────────────────────────────────────────
  function measuredAt(type, meal) {
    if (f.date === today()) return new Date().toISOString();
    return inputToIso(`${f.date}T${(meal && MEAL_TIME[meal]) || DEFAULT_TIME[type] || '12:00'}`);
  }

  async function add(r, obs, { silentOk = false } = {}) {
    const body = { resident_id: r.id, measured_at: measuredAt(obs.type, obs.text_value), ...obs };
    const local = { id: null, ...body, user_id: state.user.id, author: `${state.user.first_name} ${state.user.last_name}`, pending: true };
    r.entries.push(local);
    refreshRow(r);
    haptic();
    try {
      const res = await api.post('/observations', body, { queue: 'Surveillance' });
      if (res.queued) {
        toast('Hors connexion : la saisie sera envoyée dès le retour du réseau.', 'warning');
      } else {
        Object.assign(local, res.items[0], { pending: false, author: local.author });
        if (!silentOk) showAlerts(res.alerts);
      }
    } catch (err) {
      r.entries.splice(r.entries.indexOf(local), 1);
      fail(err);
    }
    refreshRow(r);
  }

  async function remove(r, entry, { ask = false } = {}) {
    if (!entry.id) return false;
    if (ask && !(await confirm(`Supprimer cette saisie (${describe(entry)}) ?`, { danger: true, okLabel: 'Supprimer' }))) return false;
    try {
      await api.del(`/observations/${entry.id}`);
      r.entries.splice(r.entries.indexOf(entry), 1);
      refreshRow(r);
      return true;
    } catch (err) {
      fail(err);
      return false;
    }
  }

  function describe(o) {
    const def = T[o.type];
    if (!def) return '';
    if (def.kind === 'double') return `${o.value}/${o.value2}`;
    if (def.kind === 'meal') return `${state.meta.meals[o.text_value]} ${o.value} %`;
    if (def.kind === 'choice') return def.options[o.text_value] || o.text_value;
    if (def.kind === 'stool') return `Bristol ${o.value}`;
    return `${num(o.value, 2)} ${def.unit || ''}`.trim();
  }

  // ── Rendu ─────────────────────────────────────────────────────────
  function renderHeader() {
    const isToday = f.date === today();
    const minDate = addDays(today(), -maxBack);
    mount(headerEl,
      h('div.page-header', null,
        h('div', null, h('h1.page-title', null, 'Surveillance'),
          h('div.page-subtitle', null, 'Feuilles de saisie du secteur — un toucher enregistre la mesure.')),
        h('div.page-actions', null,
          h('div.row.gap-xs.date-nav', null,
            h('button.btn.btn-icon', { disabled: f.date <= minDate, attrs: { 'aria-label': 'Jour précédent' }, onClick: () => setDate(addDays(f.date, -1)) }, icon('chevron-left')),
            h('div.date-nav-label', null, h('div.strong', null, dayLabel(f.date)), h('div.tiny.muted', null, shortDate(f.date))),
            h('button.btn.btn-icon', { disabled: isToday, attrs: { 'aria-label': 'Jour suivant' }, onClick: () => setDate(addDays(f.date, 1)) }, icon('chevron-right'))),
          can('observations.write') ? h('button.btn.btn-primary', { onClick: () => openObservationForm({ onSaved: () => load({ silent: true }) }) }, icon('plus'), 'Saisie détaillée') : null)),
      h('div.filters', null,
        sectorSelect(state.sector, (v) => setSector(v)),
        h('div.grow', null, h('input.input', {
          type: 'search', placeholder: 'Nom ou chambre…', attrs: { 'aria-label': 'Rechercher un résident' }, value: f.q,
          onInput: debounce((e) => { f.q = e.target.value.trim().toLowerCase(); renderList(); }, 200),
        }))),
      !isToday ? h('div.callout.callout-warning.small.mb-m', null, icon('clock'),
        h('div', null, `Saisie rétroactive pour le ${shortDate(f.date)} : l'heure de mesure sera l'heure habituelle du repas ou de la mesure.`)) : null);
  }

  function renderTabs() {
    mount(tabsHost, tabs(TABS.map(([k, t, ic]) => [k, h('span.row.gap-xs', null, icon(ic, 'icon-sm'), t)]), f.tab, (k) => {
      f.tab = k;
      setQuery({ tab: k });
      load();
    }));
  }

  function setDate(d) {
    f.date = d;
    setQuery({ date: d === today() ? null : d });
    renderHeader();
    load();
  }

  function renderList() {
    rows.clear();
    const list = sheet.residents.filter((r) => !f.q || `${r.last_name} ${r.first_name} ${r.room}`.toLowerCase().includes(f.q));
    if (!sheet.residents.length) { mount(listEl, h('div.card-body', null, empty('users', 'Aucun résident', 'Aucun résident présent dans ce secteur.'))); return; }
    if (!list.length) { mount(listEl, h('div.card-body', null, empty('search', 'Aucun résultat'))); return; }
    const summary = summaryFor(list);
    mount(listEl,
      summary ? h('div.sheet-summary', null, summary) : null,
      f.tab === 'constantes' ? constantsTable(list) : list.map((r) => {
        const el = rowFor(r);
        rows.set(r.id, el);
        return el;
      }));
  }

  function refreshRow(r) {
    const old = rows.get(r.id);
    if (f.tab === 'constantes') { renderList(); return; }
    const el = rowFor(r);
    if (old?.isConnected) old.replaceWith(el);
    rows.set(r.id, el);
    const sum = listEl.querySelector('.sheet-summary');
    if (sum) mount(sum, summaryFor(sheet.residents));
  }

  function summaryFor(list) {
    if (f.tab === 'hydratation') {
      const total = list.reduce((s, r) => s + sumHydration(r), 0);
      const low = list.filter((r) => sumHydration(r) < (r.hydration_target_ml || 1500) * 0.5).length;
      return h('div.row.wrap.gap-m.small', null,
        h('span', null, icon('cup', 'icon-sm'), ' Total secteur : ', h('strong', null, `${num(total / 1000, 1)} L`)),
        low ? h('span.text-warning', null, icon('alert', 'icon-sm'), ` ${low} résident(s) sous 50 % de l'objectif`) : h('span.text-success', null, 'Objectifs en bonne voie'));
    }
    if (f.tab === 'repas') {
      const missing = list.filter((r) => !r.entries.length).length;
      return h('div.small.muted', null, `Touchez le pourcentage consommé pour chaque repas.${missing ? ` ${missing} résident(s) sans saisie.` : ''}`);
    }
    if (f.tab === 'elimination') {
      const late = list.filter((r) => daysSince(r.last_stool, f.date) >= (th.no_stool_days || 3)).length;
      return h('div.small', null, late ? h('span.text-warning', null, icon('alert', 'icon-sm'), ` ${late} résident(s) sans selles depuis ${th.no_stool_days || 3} jours ou plus`) : h('span.muted', null, 'Transit : aucun retard signalé.'));
    }
    return null;
  }

  function residentCell(r, extra) {
    return h('div.row.gap-s.sheet-resident', null,
      roomBadge(r.room),
      h('div.grow', null,
        h('a.strong', { href: `#/residents/${r.id}` }, residentName(r, { civility: false })),
        h('div.tiny.muted', null, extra)));
  }

  function rowFor(r) {
    switch (f.tab) {
      case 'repas': return mealRow(r);
      case 'hydratation': return hydrationRow(r);
      case 'elimination': return eliminationRow(r);
      case 'nuit': return nightRow(r);
      default: return h('div');
    }
  }

  // Repas
  function mealRow(r) {
    const meta = state.meta.resident_options;
    const info = [
      r.texture && r.texture !== 'normale' ? `Texture ${meta.texture[r.texture]?.toLowerCase()}` : null,
      r.hydration_texture && r.hydration_texture !== 'normale' ? meta.hydration_texture[r.hydration_texture] : null,
      r.diet || null,
    ].filter(Boolean).join(' · ');
    const lastFor = (meal) => [...r.entries].reverse().find((e) => e.type === 'repas' && e.text_value === meal);
    return h('div.sheet-row', null,
      residentCell(r, h('span', null, info || 'Texture normale', r.swallowing_risk === 2 ? h('span.text-danger.strong', null, ' · Risque de fausse route') : null,
        r.allergies ? h('span.text-danger', null, ` · Allergie : ${r.allergies}`) : null)),
      h('div.meal-grid', null, MAIN_MEALS.map((meal) => {
        const cur = lastFor(meal);
        return h('div.meal-cell', null,
          h('span.tiny', null, state.meta.meals[meal]),
          h('div.quick-buttons', null, [0, 25, 50, 75, 100].map((p) => h(`button.p${p}`, {
            type: 'button',
            class: { active: cur && Number(cur.value) === p, pending: cur?.pending && Number(cur.value) === p },
            disabled: !can('observations.write'),
            attrs: { 'aria-label': `${state.meta.meals[meal]} : ${p} %`, 'aria-pressed': String(!!cur && Number(cur.value) === p) },
            onClick: async () => {
              if (cur && Number(cur.value) === p) { await remove(r, cur, { ask: true }); return; }
              if (cur && !(await remove(r, cur))) return;
              await add(r, { type: 'repas', text_value: meal, value: p });
            },
          }, p === 0 ? '0' : `${p}%`))));
      })));
  }

  // Hydratation
  function sumHydration(r) { return r.entries.filter((e) => e.type === 'hydratation').reduce((s, e) => s + Number(e.value || 0), 0); }
  function hydrationRow(r) {
    const total = sumHydration(r);
    const target = r.hydration_target_ml || 1500;
    const ratio = total / target;
    const mine = [...r.entries].reverse().find((e) => e.type === 'hydratation' && e.user_id === state.user.id && e.id);
    const custom = h('input.input.input-sm', { type: 'number', min: 10, max: 2000, step: 10, placeholder: 'mL', attrs: { 'aria-label': 'Autre quantité en mL' } });
    return h('div.sheet-row', { class: { 'row-warning': f.date !== today() ? ratio < 0.66 : false } },
      residentCell(r, [
        `Objectif ${num(target, 0)} mL`,
        r.hydration_texture && r.hydration_texture !== 'normale' ? ` · ${state.meta.resident_options.hydration_texture[r.hydration_texture]}` : '',
      ].join('')),
      h('div.stack.gap-s', null,
        h('div.row.gap-s', null,
          h('span.hydra-total', { class: { 'text-danger': ratio < 0.5, 'text-warning': ratio >= 0.5 && ratio < 0.8, 'text-success': ratio >= 1 } }, `${num(total, 0)} mL`),
          h('div.grow', null, progress(total, target, ratio >= 1 ? 'success' : ratio < 0.5 ? 'danger' : 'warning', 'Hydratation du jour')),
          h('span.tiny.muted.nowrap', null, `${Math.round(ratio * 100)} %`)),
        h('div.quick-buttons', null,
          [50, 100, 150, 200, 250].map((ml) => h('button', {
            type: 'button', disabled: !can('observations.write'), attrs: { 'aria-label': `Ajouter ${ml} mL` },
            onClick: () => add(r, { type: 'hydratation', value: ml }, { silentOk: true }),
          }, `+${ml}`)),
          h('form.row.gap-xs', {
            onSubmit: (e) => {
              e.preventDefault();
              const v = Number(custom.value);
              if (!v) return;
              custom.value = '';
              add(r, { type: 'hydratation', value: v }, { silentOk: true });
            },
          }, custom, h('button', { type: 'submit', attrs: { 'aria-label': 'Ajouter la quantité saisie' } }, icon('plus', 'icon-sm'))),
          mine ? h('button.undo', { type: 'button', attrs: { title: 'Annuler ma dernière saisie' }, onClick: () => remove(r, mine) }, icon('repeat', 'icon-sm'), ` −${mine.value}`) : null),
        r.entries.length ? h('div.tiny.muted', null, r.entries.filter((e) => e.type === 'hydratation').map((e) => `${e.measured_at ? time(e.measured_at) : ''} ${e.value} mL`).join(' · ')) : null));
  }

  // Élimination
  function eliminationRow(r) {
    const stools = r.entries.filter((e) => e.type === 'selles');
    const urines = r.entries.filter((e) => e.type === 'urines');
    const today_ = stools.length > 0;
    const days = today_ ? 0 : daysSince(r.last_stool, f.date);
    const late = days >= (th.no_stool_days || 3);
    return h('div.sheet-row', { class: { 'row-warning': late } },
      residentCell(r, today_ ? h('span.text-success', null, 'Selles aujourd\'hui')
        : r.last_stool ? h('span', { class: { 'text-danger': late, strong: late } }, `Dernières selles : ${shortDate(r.last_stool)} (J+${days})`)
          : h('span.text-warning', null, 'Aucune selle enregistrée')),
      h('div.stack.gap-s', null,
        h('div.row.wrap.gap-s', null,
          h('span.tiny.muted.uppercase.elim-label', null, 'Selles'),
          h('div.quick-buttons', null, [1, 2, 3, 4, 5, 6, 7].map((b) => h('button', {
            type: 'button', disabled: !can('observations.write'),
            class: { 'bristol-hard': b <= 2, 'bristol-soft': b >= 6 },
            attrs: { title: state.meta.bristol[b], 'aria-label': state.meta.bristol[b] },
            onClick: () => add(r, { type: 'selles', value: b, text_value: 'normal' }),
          }, String(b))))),
        h('div.row.wrap.gap-s', null,
          h('span.tiny.muted.uppercase.elim-label', null, 'Urines'),
          h('div.quick-buttons', null, Object.entries(T.urines.options).map(([k, v]) => h('button', {
            type: 'button', disabled: !can('observations.write'), attrs: { title: v },
            onClick: () => add(r, { type: 'urines', text_value: k }),
          }, v.split(' /')[0])))),
        stools.length || urines.length ? h('div.row.wrap.gap-xs', null, [...stools, ...urines].map((e) => entryChip(r, e))) : null));
  }

  // Nuit & humeur
  function nightRow(r) {
    const last = (type) => [...r.entries].reverse().find((e) => e.type === type);
    const group = (type) => {
      const cur = last(type);
      return h('div.row.wrap.gap-s', null,
        h('span.tiny.muted.uppercase.elim-label', null, T[type].label.split(' /')[0]),
        h('div.quick-buttons', null, Object.entries(T[type].options).map(([k, v]) => h('button', {
          type: 'button', disabled: !can('observations.write'),
          class: { active: cur?.text_value === k },
          onClick: () => add(r, { type, text_value: k }),
        }, v))));
    };
    return h('div.sheet-row', null,
      residentCell(r, r.entries.length ? r.entries.map((e) => `${time(e.measured_at)} ${describe(e)}`).join(' · ') : 'Aucune saisie'),
      h('div.stack.gap-s', null, group('sommeil'), group('humeur')));
  }

  function entryChip(r, e) {
    return h('span.chip.entry-chip', { class: { pending: e.pending } },
      h('span.tiny.muted', null, e.measured_at ? time(e.measured_at) : ''), describe(e),
      e.id ? h('button.chip-remove', { type: 'button', attrs: { 'aria-label': `Supprimer ${describe(e)}` }, onClick: () => remove(r, e, { ask: true }) }, icon('x', 'icon-sm')) : null);
  }

  // Constantes : tableau récapitulatif
  function outOfRange(o) {
    switch (o.type) {
      case 'temperature': return o.value >= th.temp_high || o.value < th.temp_low;
      case 'spo2': return o.value < th.spo2_low;
      case 'tension': return o.value >= th.sys_high || o.value < th.sys_low || o.value2 >= th.dia_high;
      case 'pouls': return o.value > th.pulse_high || o.value < th.pulse_low;
      case 'glycemie': return o.value < th.gly_low || o.value > th.gly_high;
      case 'douleur': return o.value >= th.pain;
      case 'frequence_respiratoire': return o.value > th.resp_high;
      default: return false;
    }
  }
  function constantsTable(list) {
    return h('div.table-wrap', { attrs: { tabindex: '0' } }, h('table.table.constants-table', null,
      h('thead', null, h('tr', null, h('th', null, 'Résident'), CONST_COLS.map(([, l]) => h('th.center', null, l)), h('th'))),
      h('tbody', null, list.map((r) => {
        const last = (type) => [...r.entries].reverse().find((e) => e.type === type);
        return h('tr', null,
          h('td', null, residentCell(r, r.entries.length ? `${r.entries.length} mesure(s)` : 'Aucune mesure')),
          CONST_COLS.map(([type]) => {
            const o = last(type);
            return h('td.center.tabular', { class: { 'cell-alert': o && outOfRange(o) } },
              o ? h('span', { attrs: { title: `${time(o.measured_at)} · ${o.author || ''}` } }, describe(o).replace(/ (mmHg|bpm|°C|%|\/min|g\/L|kg|\/10)$/, '')) : h('span.muted', null, '–'));
          }),
          h('td', null, can('observations.write') ? h('button.btn.btn-sm', { onClick: () => openObservationForm({ resident_id: r.id, group: 'constantes', onSaved: () => load({ silent: true }) }) }, icon('plus', 'icon-sm'), 'Saisir') : null));
      }))));
  }

  // ── Initialisation ────────────────────────────────────────────────
  mount(root, headerEl, tabsHost, listEl);
  renderHeader();
  renderTabs();
  ctx.on('sector', () => { renderHeader(); load(); });
  ctx.on('rt:observation', debounce(() => load({ silent: true }), 2000));
  await load();
  return root;
}

