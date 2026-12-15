// Dossier résident : synthèse, chronologie, transmissions, surveillance, soins, évaluations,
// plaies, événements et fiche administrative.
import { h, icon, mount, debounce } from '../core/dom.js';
import { state, can, label } from '../core/store.js';
import { api } from '../core/api.js';
import {
  modal, field, select, segmented, withLoading, ok, fail, confirm, badge, count, empty, errorBox, loadingPage,
  progress, riskBadges, categoryIcon, tabs, levelBadge, priorityBadge,
} from '../core/ui.js';
import { setQuery, navigate } from '../core/router.js';
import {
  residentName, initials, date, dateTime, time, relative, shortDate, longDate, today, addDays, isoDay, num, obsValue, plural,
} from '../core/format.js';
import { lineChart, barChart } from '../core/charts.js';
import { refreshBadges } from '../core/realtime.js';
import { alertItem } from '../components/alert-item.js';
import { transmissionItem } from '../components/transmission-item.js';
import { openTransmissionForm } from '../components/transmission-form.js';
import { openObservationForm } from '../components/observation-form.js';
import { openIncidentForm } from '../components/incident-form.js';
import { openResidentForm } from '../components/resident-form.js';
import { invalidateResidents } from '../components/residents-cache.js';
import { appointmentItem } from '../components/appointment-item.js';
import { openAppointmentForm } from '../components/appointment-form.js';
import { restraintCard, restraintGuide, openRestraintForm, urgency } from '../components/restraint.js';
import {
  kg, signedPct, changeTone, screeningBadges, weighInput, criteriaPanel, openAssessmentForm, assessmentList, canAssess,
} from '../components/nutrition.js';

// ── Utilitaires ───────────────────────────────────────────────────────
const RO = () => state.meta.resident_options;
const opt = (group, key) => (key === null || key === undefined || key === '' ? null : RO()[group]?.[key] ?? key);
const RISK = { 0: 'Faible', 1: 'Modéré', 2: 'Élevé' };
const DAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const DAY_NAMES = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const STATUS_TONE = { fait: 'success', partiel: 'warning', refuse: 'danger', reporte: 'info', non_fait: 'danger' };
const LEVEL_TONE = {
  eleve: 'danger', tres_eleve: 'danger', douleur: 'danger', denutrition: 'danger',
  modere: 'warning', risque: 'warning',
  faible: 'success', aucun: 'success', absence: 'success', normal: 'success',
};
const SEVERITY_TONE = { mineure: 'neutral', moderee: 'warning', grave: 'danger' };
const INCIDENT_STATUS_TONE = { declare: 'info', en_analyse: 'warning', clos: 'success' };
const ddmm = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const dash = (v) => (v === null || v === undefined || v === '' ? h('span.muted', null, '—') : v);

let scalesPromise = null;
function getScales() {
  if (!scalesPromise) scalesPromise = api.get('/assessments/scales').catch((e) => { scalesPromise = null; throw e; });
  return scalesPromise;
}
const scaleMax = (s) => s.items.reduce((sum, it) => sum + Math.max(...it.options.map(([v]) => v)), 0);

/** Valeur hors des seuils d'alerte de l'établissement ? */
function outOfRange(type, v, v2) {
  const t = state.settings?.thresholds || {};
  if (v === null || v === undefined) return false;
  switch (type) {
    case 'temperature': return v >= t.temp_high || v <= t.temp_low;
    case 'spo2': return v < t.spo2_low;
    case 'tension': return v >= t.sys_high || v <= t.sys_low || (v2 ?? 0) >= t.dia_high;
    case 'pouls': return v >= t.pulse_high || v <= t.pulse_low;
    case 'glycemie': return v < t.gly_low || v > t.gly_high;
    case 'douleur': return v >= t.pain;
    case 'frequence_respiratoire': return v >= t.resp_high;
    default: return false;
  }
}

function card(title, ic, body, { actions, cls = '', flush = false } = {}) {
  return h(`section.card${cls ? `.${cls}` : ''}`, null,
    h('div.card-header', null, h('h2.card-title', null, ic ? icon(ic, 'icon-sm') : null, title),
      actions ? [h('span.spacer'), h('div.row.gap-s.wrap', null, actions)] : null),
    flush ? body : h('div.card-body', null, body));
}

function kv(pairs) {
  return h('dl.kv', null, pairs.filter(Boolean).map(([k, v]) => [h('dt', null, k), h('dd', null, dash(v))]));
}

/** Tuile « Poids » de la synthèse : dernier poids et évolution sur 1 mois */
function nutritionTile(n) {
  if (!n) return null;
  const change = n.change1m_pct !== null && n.change1m_pct !== undefined ? ` (${signedPct(n.change1m_pct)} en 1 mois)` : '';
  const tone = { danger: 'danger', warning: 'warn' }[changeTone(n.change1m_pct)] || (n.due ? 'warn' : '');
  return tile('Poids', n.last ? `${kg(n.last.value)}${change}` : 'Jamais pesé(e)', tone);
}

function tile(lbl, value, tone) {
  return h(`div.info-tile${tone ? `.${tone}` : ''}`, null, h('div.label', null, lbl), h('div.value', null, dash(value)));
}

function daysDots(days) {
  if (days === '1111111') return h('span.small', null, 'Tous les jours');
  return h('span.day-dots', { attrs: { role: 'img', 'aria-label': `Jours : ${[...days].map((c, i) => (c === '1' ? DAY_NAMES[i] : null)).filter(Boolean).join(', ')}` } },
    [...days].map((c, i) => h('span', { class: { on: c === '1' }, attrs: { 'aria-hidden': 'true' } }, DAYS[i])));
}

function telLink(phone) {
  if (!phone) return null;
  return h('a.icon-text', { href: `tel:${phone.replace(/[^\d+]/g, '')}` }, icon('phone', 'icon-sm'), phone);
}

/** Icône + texte sur une ligne (les SVG sont en display: block) */
const iconText = (ic, text, cls = '') => h(`span.icon-text${cls ? `.${cls}` : ''}`, null, icon(ic, 'icon-sm'), text);

// Suggestions d'intitulés pour le plan de soins
const TASK_SUGGESTIONS = {
  hygiene: ['Toilette complète au lit', 'Aide à la toilette au lavabo', 'Douche', 'Rasage', 'Soins de bouche', 'Soins des ongles', 'Shampooing', 'Habillage'],
  elimination: ['Change de protection', 'Accompagnement aux toilettes', 'Surveillance des selles', 'Vidange de la poche à urine'],
  alimentation: ['Aide au repas', 'Installation pour le repas', 'Collation enrichie', 'Surveillance des quantités consommées'],
  hydratation: ['Proposer à boire', 'Eau gélifiée', 'Tour d\'hydratation'],
  mobilisation: ['Lever et installation au fauteuil', 'Coucher', 'Aide à la marche', 'Transfert au lève-personne', 'Verticalisation'],
  prevention: ['Changement de position', 'Surveillance des points d\'appui', 'Mise en place des bas de contention', 'Vérification du matelas à air'],
  confort: ['Mise en place des appareils auditifs', 'Mise en place des lunettes', 'Soins des pieds', 'Massage des mains', 'Installation au calme'],
  surveillance: ['Prise des constantes', 'Pesée', 'Évaluation de la douleur', 'Passage de nuit', 'Surveillance du comportement'],
  social: ['Accompagnement à l\'animation', 'Promenade', 'Appel vidéo avec la famille'],
  autre: [],
};

// ── Page ──────────────────────────────────────────────────────────────
export default async function residentPage(ctx) {
  const id = Number(ctx.params.id);
  if (!Number.isInteger(id) || id < 1) throw new Error('Identifiant de résident invalide');
  let r = await api.get(`/residents/${id}`);
  ctx.setTitle(residentName(r, { civility: false }));

  const TAB_KEYS = ['synthese', 'chronologie', 'transmissions', 'surveillance', 'nutrition', 'soins', 'agenda', 'contentions', 'evaluations', 'plaies', 'evenements', 'fiche'];
  let tab = TAB_KEYS.includes(ctx.query.tab) ? ctx.query.tab : 'synthese';

  // État propre à chaque onglet (conservé lors des rafraîchissements)
  const ui = { tlDays: 7, tlKind: 'all', trDays: 30, svDays: 30, svType: '', incDays: 365 };

  const headerEl = h('div.resident-header');
  const tabsWrap = h('div.resident-tabs');
  const content = h('div.tab-content', { attrs: { role: 'tabpanel' } });
  let tabToken = 0;

  const refreshAll = debounce(async () => {
    if (!ctx.isActive()) return;
    try {
      r = await api.get(`/residents/${id}`);
      if (!ctx.isActive()) return;
      renderHeader();
      renderTabs();
      showTab(tab, { silent: true });
    } catch (err) {
      if (err.status === 404) navigate('/residents');
    }
  }, 700);
  const refreshTab = debounce(() => { if (ctx.isActive()) showTab(tab, { silent: true }); }, 500);

  // ── En-tête ─────────────────────────────────────────────────────────
  function renderHeader() {
    const canEdit = can('residents.edit') || can('residents.edit_life');
    const metaItems = [
      r.room ? h('span', null, icon('home', 'icon-sm'), ` Chambre ${r.room}`) : null,
      r.sector_name ? h('span', null, h('span.dot', { style: { background: r.sector_color || null } }), ` ${r.sector_name}`) : null,
      r.age !== null && r.age !== undefined ? h('span', null, `${r.age} ans`, r.birth_date ? h('span.muted', null, ` (${r.sex === 'M' ? 'né' : 'née'} le ${date(r.birth_date)})`) : null) : null,
      r.gir ? h('span', null, `GIR ${r.gir}`) : null,
      r.admission_date ? h('span.muted', null, `Entrée le ${date(r.admission_date)}`) : null,
    ].filter(Boolean);
    const statusTone = { hospitalise: 'warning', absent: 'info', sorti: 'neutral', decede: 'neutral' }[r.status];
    mount(headerEl,
      h('a.btn.btn-ghost.btn-sm.mb-s.no-print', { href: '#/residents' }, icon('arrow-left', 'icon-sm'), 'Résidents'),
      h('div.card.card-body', null,
        h('div.resident-hero', null,
          h('span.avatar.avatar-xl', { attrs: { 'aria-hidden': 'true' } }, initials(r.first_name, r.last_name)),
          h('div.grow', null,
            h('h1.page-title', null, residentName(r)),
            r.birth_name ? h('div.small.muted', null, `Nom de naissance : ${r.birth_name}`) : null,
            h('div.resident-hero-meta', null, metaItems),
            h('div.row.wrap.gap-xs.mt-s', null,
              statusTone ? badge(opt('status', r.status), statusTone) : null,
              r.archived ? badge('Dossier archivé', 'neutral', 'lock') : null,
              riskBadges(r),
              r.summary.alerts.length ? badge(plural(r.summary.alerts.length, 'alerte en cours', 'alertes en cours'), r.summary.alerts.some((a) => a.level === 'critique') ? 'danger' : 'warning', 'bell') : null)),
          h('div.page-actions.resident-actions', null,
            can('transmissions.write') ? h('button.btn.btn-primary', { attrs: { 'aria-label': 'Nouvelle transmission', title: 'Nouvelle transmission' }, onClick: () => openTransmissionForm({ resident_id: id, onSaved: refreshAll }) }, icon('message'), h('span.btn-label', null, 'Transmission')) : null,
            can('observations.write') ? h('button.btn', { attrs: { 'aria-label': 'Saisir une surveillance', title: 'Saisir une surveillance' }, onClick: () => openObservationForm({ resident_id: id, onSaved: refreshAll }) }, icon('activity'), h('span.btn-label', null, 'Surveillance')) : null,
            can('incidents.write') ? h('button.btn', { attrs: { 'aria-label': 'Déclarer un événement indésirable', title: 'Déclarer un événement indésirable' }, onClick: () => openIncidentForm({ resident_id: id, onSaved: refreshAll }) }, icon('flag'), h('span.btn-label', null, 'Événement')) : null,
            h('a.btn', { href: `#/imprimer/dlu/${id}`, attrs: { title: 'Imprimer le dossier de liaison d\'urgence', 'aria-label': 'DLU : imprimer le dossier de liaison d\'urgence' } }, icon('printer'), h('span.btn-label', null, 'DLU')),
            canEdit ? h('button.btn.btn-ghost', { attrs: { 'aria-label': 'Modifier le dossier', title: 'Modifier le dossier' }, onClick: () => openResidentForm({ resident: r, onSaved: refreshAll }) }, icon('edit'), h('span.btn-label', null, 'Modifier')) : null)),
        r.allergies ? h('div.callout.callout-danger.mt-m', { attrs: { role: 'note' } }, icon('alert'),
          h('div', null, h('strong', null, 'Allergies : '), h('span.allergy', null, r.allergies))) : null));
  }

  // ── Onglets ─────────────────────────────────────────────────────────
  function renderTabs() {
    const s = r.summary;
    const el = tabs([
      ['synthese', 'Synthèse', count(s.alerts.length, s.alerts.some((a) => a.level === 'critique') ? 'danger' : '')],
      ['chronologie', 'Chronologie'],
      ['transmissions', 'Transmissions'],
      ['surveillance', 'Surveillance'],
      ['nutrition', 'Nutrition', s.nutrition?.screening === 'criteres_reunis'
        ? h('span.tab-flag', { attrs: { title: 'Critères de dénutrition réunis' } }, h('span.sr-only', null, ' (critères de dénutrition réunis)')) : null],
      ['soins', 'Soins'],
      ['agenda', 'Rendez-vous', count(s.next_appointments?.length || 0, 'neutral')],
      showRestraintTab() ? ['contentions', 'Contentions', count(s.restraints?.length || 0, s.restraints?.some((x) => urgency(x) >= 3) ? '' : 'neutral')] : null,
      ['evaluations', 'Évaluations'],
      ['plaies', 'Plaies', count(s.wounds.length, 'warning')],
      ['evenements', 'Événements'],
      ['fiche', 'Fiche'],
    ], tab, (k) => { setQuery({ tab: k === 'synthese' ? null : k }); showTab(k); });
    mount(tabsWrap, el);
  }

  async function showTab(key, { silent = false } = {}) {
    tab = key;
    const token = ++tabToken;
    if (!silent) mount(content, loadingPage());
    try {
      const node = await RENDERERS[key]();
      if (token !== tabToken || !ctx.isActive()) return;
      mount(content, node);
    } catch (err) {
      if (token !== tabToken || !ctx.isActive()) return;
      console.error(err);
      mount(content, errorBox(err, () => showTab(key)));
    }
  }

  function goTab(k) {
    setQuery({ tab: k === 'synthese' ? null : k });
    tabsWrap.firstChild?.setActive?.(k);
    showTab(k);
    tabsWrap.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  // ════════════════════════════════════════════════════════════════════
  // Synthèse
  // ════════════════════════════════════════════════════════════════════
  async function renderSynthese() {
    const s = r.summary;
    const T = state.meta.observation_types;
    const scales = await getScales().catch(() => []);
    const left = []; const right = [];

    const n = s.nutrition;
    if (n && n.screening === 'criteres_reunis') {
      left.push(h('div.callout.callout-danger', { attrs: { role: 'note' } }, icon('utensils'),
        h('div.grow', null,
          h('strong', null, n.severe ? 'Critères de dénutrition réunis, dont un critère de sévérité. ' : 'Critères de dénutrition réunis. '),
          n.assessment ? `Bilan nutritionnel du ${date(n.assessment.assessed_at)} : ${state.meta.nutrition_conclusions?.[n.assessment.conclusion]?.label.toLowerCase() || n.assessment.conclusion}.`
            : 'Prévenir l\'infirmier(e) et le médecin pour un bilan nutritionnel.',
          h('div.mt-s', null, h('button.btn.btn-sm', { onClick: () => goTab('nutrition') }, icon('chart', 'icon-sm'), 'Voir le suivi nutritionnel')))));
    }

    if (s.alerts.length) {
      left.push(card('Alertes en cours', 'bell', h('div.stack', null, s.alerts.map((a) => alertItem(a, { showResident: false, onChange: refreshAll }))),
        { actions: [h('a.btn.btn-sm.btn-ghost', { href: '#/alertes' }, 'Toutes les alertes')] }));
    }

    // Informations essentielles
    const devices = (r.devices || []).map((d) => opt('devices', d));
    const t = r.transfer_aid;
    left.push(card('Informations essentielles', 'info', h('div.info-tiles', null,
      tile('Texture des repas', opt('texture', r.texture), r.texture && r.texture !== 'normale' ? 'warn' : ''),
      tile('Liquides', opt('hydration_texture', r.hydration_texture), r.hydration_texture && r.hydration_texture !== 'normale' ? 'warn' : ''),
      tile('Régime', r.diet),
      tile('Mobilité', opt('mobility', r.mobility), r.mobility === 'alite' ? 'warn' : ''),
      tile('Transferts', opt('transfer_aid', t), ['deux_personnes', 'verticalisateur', 'leve_personne'].includes(t) ? 'warn' : ''),
      tile('Continence', opt('continence', r.continence)),
      tile('Troubles cognitifs', opt('cognitive', r.cognitive), ['moderes', 'severes'].includes(r.cognitive) ? 'warn' : ''),
      tile('Objectif hydrique', `${num(r.hydration_target_ml, 0)} mL / jour`),
      nutritionTile(s.nutrition),
      tile('IMC', s.nutrition?.bmi ? `${num(s.nutrition.bmi, 1)} kg/m²` : r.height_cm ? null : 'Taille à renseigner',
        s.nutrition?.bmi && !s.nutrition.obese && s.nutrition.bmi < (r.age !== null && r.age < 70 ? 18.5 : 22) ? 'danger' : ''),
      tile('Chutes (90 jours)', String(s.falls_90_days), s.falls_90_days >= 2 ? 'danger' : s.falls_90_days ? 'warn' : ''),
      h('div.info-tile.span-all', null, h('div.label', null, 'Appareillages'),
        h('div.value', null, devices.length ? h('div.row.wrap.gap-xs', null, devices.map((d) => badge(d, 'neutral'))) : dash(null))))));

    // Dernières constantes
    const latest = [...s.latest]
      .filter((o) => !['hydratation', 'repas'].includes(o.type))
      .sort((a, b) => Object.keys(T).indexOf(a.type) - Object.keys(T).indexOf(b.type));
    left.push(card('Dernières mesures', 'activity', latest.length ? h('div.list', null, latest.map((o) => h('div.list-item', null,
      h('div.list-item-main', null,
        h('div.list-item-title', null, T[o.type]?.label || o.type),
        h('div.list-item-meta', null, `${relative(o.measured_at)} · ${o.author}`)),
      h(`div.strong.tabular${outOfRange(o.type, o.value, o.value2) ? '.text-danger' : ''}`, null, obsValue(o)))))
      : empty('activity', 'Aucune mesure enregistrée'), {
      flush: !!latest.length,
      actions: [h('button.btn.btn-sm.btn-ghost', { onClick: () => goTab('surveillance') }, icon('chart', 'icon-sm'), 'Courbes')],
    }));

    // Habitudes de vie
    const hasLife = r.habits || r.preferences || r.wake_time || r.bed_time;
    left.push(card('Habitudes de vie & préférences', 'smile', hasLife ? h('div.stack', null,
      (r.wake_time || r.bed_time) ? h('div.row.wrap.gap-m', null,
        r.wake_time ? iconText('sun', `Lever vers ${r.wake_time}`) : null,
        r.bed_time ? iconText('moon', `Coucher vers ${r.bed_time}`) : null) : null,
      r.habits ? h('div', null, h('div.tiny.muted.upper', null, 'Habitudes'), h('div.pre', null, r.habits)) : null,
      r.preferences ? h('div', null, h('div.tiny.muted.upper', null, 'Goûts et préférences'), h('div.pre', null, r.preferences)) : null)
      : empty('smile', 'Habitudes non renseignées', 'Les connaître aide à respecter les rythmes et les envies du résident.'), {
      actions: can('residents.edit_life') ? [h('button.btn.btn-sm.btn-ghost', { onClick: () => openResidentForm({ resident: r, onSaved: refreshAll }) }, icon('edit', 'icon-sm'), 'Compléter')] : null,
    }));

    // Aujourd'hui
    const target = r.hydration_target_ml || 1500;
    const mealsByKey = {};
    for (const m of s.meals_today) mealsByKey[m.meal] = m.value;
    const mealKeys = Object.keys(state.meta.meals).filter((k) => k !== 'collation' || mealsByKey[k] !== undefined);
    const care = s.care_today;
    right.push(card('Aujourd\'hui', 'calendar', h('div.stack', null,
      h('div', null,
        h('div.row.between', null, iconText('cup', 'Hydratation', 'strong'),
          h('span.tabular', null, h('strong', null, `${num(s.hydration_today, 0)}`), ` / ${num(target, 0)} mL`)),
        h('div.mt-xs', null, progress(s.hydration_today, target, '', 'Hydratation du jour'))),
      h('div', null,
        h('div.mb-xs', null, iconText('utensils', 'Repas', 'strong')),
        h('div.row.wrap.gap-xs', null, mealKeys.map((k) => {
          const v = mealsByKey[k];
          const tone = v === undefined ? 'neutral' : v < (state.settings?.thresholds?.meal_min_pct ?? 50) ? 'danger' : v < 75 ? 'warning' : 'success';
          return badge(`${state.meta.meals[k]} : ${v === undefined ? '—' : `${v} %`}`, tone);
        }))),
      care.planned ? h('div', null,
        h('div.row.between', null, iconText('clipboard-check', 'Soins validés', 'strong'),
          h('span.tabular', null, h('strong', null, String(care.done)), ` / ${care.planned}`)),
        h('div.mt-xs', null, progress(care.done, care.planned, '', 'Soins validés'))) : null), {
      actions: can('observations.write') ? [h('button.btn.btn-sm', { onClick: () => openObservationForm({ resident_id: id, group: 'apports', onSaved: refreshAll }) }, icon('plus', 'icon-sm'), 'Repas / boisson')] : null,
    }));

    // Contentions en cours (et barrières notées sans prescription)
    const restraintNodes = [];
    if (barriersWithoutPrescription()) {
      restraintNodes.push(h('div.callout.callout-warning.small', { attrs: { role: 'note' } }, icon('alert-triangle'),
        h('div', null, 'Barrières de lit indiquées dans la fiche, sans prescription de contention en cours. ',
          'Les barrières relevées sont une contention : elles nécessitent une prescription médicale et une surveillance.')));
    }
    if (s.restraints?.length) restraintNodes.push(h('div', null, s.restraints.map((x) => restraintCard(x, { showResident: false, onChange: refreshAll }))));
    if (restraintNodes.length) {
      left.unshift(card('Contentions', 'link', h('div.stack.gap-s', null, restraintNodes), {
        flush: !!s.restraints?.length && !barriersWithoutPrescription(),
        cls: 'dash-restraints',
        actions: [
          can('restraints.manage') && barriersWithoutPrescription() ? h('button.btn.btn-sm', { onClick: () => openRestraintForm({ resident_id: id, onSaved: refreshAll }) }, icon('plus', 'icon-sm'), 'Saisir la prescription') : null,
          h('button.btn.btn-sm.btn-ghost', { onClick: () => goTab('contentions') }, 'Suivi'),
        ].filter(Boolean),
      }));
    }

    // Prochains rendez-vous
    if (s.next_appointments?.length || can('agenda.write')) {
      right.push(card('Prochains rendez-vous', 'calendar-check', s.next_appointments?.length
        ? h('div', null, s.next_appointments.map((a) => appointmentItem(a, { compact: true, showResident: false })))
        : h('div.muted.small', null, 'Aucun rendez-vous prévu.'), {
        flush: !!s.next_appointments?.length,
        cls: 'dash-agenda',
        actions: [
          can('agenda.write') ? h('button.btn.btn-sm.btn-ghost', { onClick: () => openAppointmentForm({ resident_id: id, onSaved: refreshAll }) }, icon('plus', 'icon-sm'), 'Ajouter') : null,
          s.next_appointments?.length ? h('button.btn.btn-sm.btn-ghost', { onClick: () => goTab('agenda') }, 'Tout voir') : null,
        ].filter(Boolean),
      }));
    }

    // Plaies
    if (s.wounds.length) {
      right.push(card('Plaies en cours', 'bandage', h('div.list', null, s.wounds.map((w) => h('div.list-item', null,
        h('div.list-item-main', null,
          h('div.list-item-title', null, `${label('wound_types', w.type)} — ${w.location}`),
          h('div.list-item-meta', null, `Depuis le ${date(w.opened_at)}${w.size ? ` · ${w.size}` : ''}`)),
        w.stage ? badge(`Stade ${w.stage}`, w.stage >= 2 ? 'danger' : 'warning') : null))),
      { flush: true, actions: [h('button.btn.btn-sm.btn-ghost', { onClick: () => goTab('plaies') }, 'Suivi')] }));
    }

    // Évaluations
    const byScale = new Map(s.assessments.map((a) => [a.scale, a]));
    right.push(card('Évaluations', 'clipboard', scales.length ? h('div.list', null, scales.map((sc) => {
      const a = byScale.get(sc.id);
      return h('div.list-item', null,
        h('div.list-item-main', null,
          h('div.list-item-title', null, sc.title),
          h('div.list-item-meta', null, a ? `${a.interpretation} · ${date(isoDay(a.created_at))}` : 'Jamais évaluée')),
        a ? badge(`${a.score} / ${scaleMax(sc)}`, LEVEL_TONE[a.level] || 'neutral') : null);
    })) : empty('clipboard', 'Aucune évaluation'), {
      flush: !!scales.length,
      actions: [h('button.btn.btn-sm.btn-ghost', { onClick: () => goTab('evaluations') }, can('assessments.write') ? 'Évaluer' : 'Détail')],
    }));

    // Contacts
    right.push(card('Contacts & directives', 'phone', kv([
      ['Médecin traitant', r.doctor_name ? h('span', null, r.doctor_name, r.doctor_phone ? h('div', null, telLink(r.doctor_phone)) : null) : null],
      ['Personne de confiance', r.trusted_person_name ? h('span', null, r.trusted_person_name,
        r.trusted_person_relation ? h('span.muted', null, ` (${r.trusted_person_relation})`) : null,
        r.trusted_person_phone ? h('div', null, telLink(r.trusted_person_phone)) : null) : null],
      ['Directives anticipées', r.advance_directives ? h('span', null, badge('Oui', 'info'), r.advance_directives_place ? ` — ${r.advance_directives_place}` : '') : 'Non / non connues'],
    ])));

    return h('div.grid-2.resident-synthese', null, h('div.stack.gap-m', null, left), h('div.stack.gap-m', null, right));
  }

  // ════════════════════════════════════════════════════════════════════
  // Chronologie
  // ════════════════════════════════════════════════════════════════════
  const TL_KINDS = [['all', 'Tout'], ['transmission', 'Transmissions'], ['observation', 'Mesures'], ['care', 'Soins'], ['incident', 'Événements'], ['assessment', 'Évaluations'], ['alert', 'Alertes'], ['appointment', 'Rendez-vous']];

  function timelineEntry(item, scalesById) {
    const d = item.data;
    const T = state.meta.observation_types;
    let cls = ''; let ic = 'info'; let title; let body = null; const who = d.author || null;
    switch (item.kind) {
      case 'transmission':
        ic = 'message';
        cls = d.priority === 'urgente' ? 'danger' : d.priority === 'importante' ? 'warning' : '';
        title = [h('strong', null, d.target), ' ', badge(label('transmission_categories', d.category), 'neutral'), ' ', priorityBadge(d.priority)];
        body = h('div.dar.small', null,
          d.data ? [h('div.k', null, 'D'), h('div.v', null, d.data)] : null,
          d.action ? [h('div.k', null, 'A'), h('div.v', null, d.action)] : null,
          d.result ? [h('div.k', null, 'R'), h('div.v', null, d.result)] : null);
        break;
      case 'observation': {
        ic = 'activity';
        const alert = outOfRange(d.type, d.value, d.value2);
        cls = alert ? 'warning' : 'muted';
        title = [T[d.type]?.label || d.type, ' : ', h(`strong${alert ? '.text-danger' : ''}`, null, obsValue(d))];
        body = d.comment ? h('div.small.text-2', null, d.comment) : null;
        break;
      }
      case 'care':
        ic = 'clipboard-check';
        cls = ['refuse', 'non_fait'].includes(d.status) ? 'warning' : 'muted';
        title = [d.label, ' ', badge(label('care_status', d.status), STATUS_TONE[d.status] || 'neutral')];
        body = d.comment ? h('div.small.text-2', null, d.comment) : null;
        break;
      case 'incident':
        ic = 'flag'; cls = 'danger';
        title = [h('strong', null, label('incident_types', d.type)), ' ', badge(label('incident_severity', d.severity), SEVERITY_TONE[d.severity] || 'neutral')];
        body = h('div.small.text-2.pre', null, d.description);
        break;
      case 'assessment':
        ic = 'clipboard';
        cls = LEVEL_TONE[d.level] === 'danger' ? 'warning' : '';
        title = [scalesById.get(d.scale)?.title || d.scale, ' : ', h('strong', null, String(d.score)), ' ', badge(d.interpretation, LEVEL_TONE[d.level] || 'neutral')];
        break;
      case 'alert':
        ic = 'bell';
        cls = d.level === 'critique' ? 'danger' : 'warning';
        title = [h('strong', null, d.title), ' ', levelBadge(d.level), d.status === 'resolue' ? [' ', badge('Résolue', 'success', 'check')] : null];
        body = d.message ? h('div.small.text-2', null, d.message) : null;
        break;
      case 'appointment':
        ic = 'calendar-check';
        cls = d.status === 'annule' ? 'muted' : '';
        title = [h('strong', null, d.title), ' ', badge(label('appointment_status', d.status), d.status === 'fait' ? 'success' : 'neutral'),
          d.practitioner || d.location ? h('span.muted.small', null, ` ${[d.practitioner, d.location].filter(Boolean).join(' · ')}`) : null];
        body = d.outcome ? h('div.small.text-2', null, d.outcome) : d.cancel_reason ? h('div.small.text-2', null, `Motif d'annulation : ${d.cancel_reason}`) : null;
        break;
      default:
        title = item.kind;
    }
    return h(`div.timeline-item${cls ? `.${cls}` : ''}`, null,
      h('div.timeline-date', null, iconText(ic, `${time(item.at)}${who ? ` · ${who}` : ''}`)),
      h('div.timeline-title', null, title),
      body);
  }

  async function renderChronologie() {
    const [items, scales] = await Promise.all([api.get(`/residents/${id}/timeline`, { days: ui.tlDays }), getScales().catch(() => [])]);
    const scalesById = new Map(scales.map((s) => [s.id, s]));
    const listEl = h('div');
    const draw = () => {
      const rows = ui.tlKind === 'all' ? items : items.filter((i) => i.kind === ui.tlKind);
      if (!rows.length) { mount(listEl, empty('clock', 'Rien sur la période', 'Élargissez la période ou changez de filtre.')); return; }
      const nodes = []; let day = null;
      for (const it of rows) {
        const d = isoDay(it.at);
        if (d !== day) { day = d; nodes.push(h('div.timeline-day', null, longDate(d))); }
        nodes.push(timelineEntry(it, scalesById));
      }
      mount(listEl, h('div.timeline', null, nodes));
    };
    draw();
    const counts = Object.fromEntries(TL_KINDS.map(([k]) => [k, k === 'all' ? items.length : items.filter((i) => i.kind === k).length]));
    return h('div.stack', null,
      h('div.filters.mb-0', null,
        segmented([[7, '7 jours'], [14, '14 jours'], [30, '30 jours']], ui.tlDays, (v) => { ui.tlDays = Number(v) || 7; showTab('chronologie'); }),
        h('span.spacer'),
        select(TL_KINDS.map(([k, t]) => [k, `${t} (${counts[k]})`]), ui.tlKind, {
          attrs: { 'aria-label': 'Type d\'élément' }, onChange: (e) => { ui.tlKind = e.target.value; draw(); },
        })),
      h('div.card.card-body', null, listEl));
  }

  // ════════════════════════════════════════════════════════════════════
  // Transmissions
  // ════════════════════════════════════════════════════════════════════
  async function renderTransmissions() {
    const since = new Date(Date.now() - ui.trDays * 86400000).toISOString();
    const rows = await api.get('/transmissions', { resident_id: id, since, limit: 300 });
    const unread = rows.filter((t) => !t.is_read && t.user_id !== state.user.id).length;
    const onChange = (kind) => { if (kind === 'read') refreshBadges(); else refreshTab(); };
    return h('div.stack', null,
      h('div.filters.mb-0', null,
        segmented([[3, '3 jours'], [7, '7 jours'], [30, '30 jours'], [90, '90 jours']], ui.trDays, (v) => { ui.trDays = Number(v) || 30; showTab('transmissions'); }),
        h('span.spacer'),
        unread ? h('button.btn', {
          onClick: (e) => withLoading(e.currentTarget, async () => {
            await api.post('/transmissions/read-all', { resident_id: id });
            ok('Transmissions marquées comme lues.');
            refreshBadges();
            showTab('transmissions', { silent: true });
          }),
        }, icon('check'), `Tout marquer comme lu (${unread})`) : null,
        can('transmissions.write') ? h('button.btn.btn-primary', { onClick: () => openTransmissionForm({ resident_id: id, onSaved: refreshTab }) }, icon('plus'), 'Nouvelle transmission') : null),
      rows.length
        ? h('div.card', null, rows.map((t) => transmissionItem(t, { showResident: false, onChange })))
        : h('div.card', null, empty('message', 'Aucune transmission sur la période')));
  }

  // ════════════════════════════════════════════════════════════════════
  // Surveillance (courbes)
  // ════════════════════════════════════════════════════════════════════
  function chartDefs() {
    const th = state.settings?.thresholds || {};
    const band = (from, to) => (from === undefined && to === undefined ? null : { from, to, cls: 'band-danger' });
    return [
      { type: 'poids', unit: 'kg', digits: 1 },
      { type: 'temperature', unit: '°C', digits: 1, yMin: 35, yMax: 39.5, bands: [th.temp_high !== undefined ? band(th.temp_high, undefined) : null, th.temp_low !== undefined ? band(undefined, th.temp_low) : null] },
      { type: 'tension', unit: 'mmHg', digits: 0, bands: [th.sys_high !== undefined ? band(th.sys_high, undefined) : null], legend: true },
      { type: 'pouls', unit: 'bpm', digits: 0, bands: [th.pulse_high !== undefined ? band(th.pulse_high, undefined) : null, th.pulse_low !== undefined ? band(undefined, th.pulse_low) : null] },
      { type: 'spo2', unit: '%', digits: 0, yMax: 100, bands: [th.spo2_low !== undefined ? band(undefined, th.spo2_low) : null] },
      { type: 'glycemie', unit: 'g/L', digits: 2, bands: [th.gly_high !== undefined ? band(th.gly_high, undefined) : null, th.gly_low !== undefined ? band(undefined, th.gly_low) : null] },
      { type: 'douleur', unit: '/10', digits: 0, yMin: 0, yMax: 10, bands: [th.pain !== undefined ? band(th.pain, undefined) : null] },
      { type: 'frequence_respiratoire', unit: '/min', digits: 0, bands: [th.resp_high !== undefined ? band(th.resp_high, undefined) : null] },
      { type: 'hydratation', unit: 'mL', bar: true },
      { type: 'repas', unit: '%', bar: true },
      { type: 'selles', unit: '', bar: true, fill: true },
    ];
  }

  function chartCard(def, series) {
    const T = state.meta.observation_types;
    const th = state.settings?.thresholds || {};
    const title = T[def.type]?.label || def.type;
    const pts = series.points || [];
    let chart; let headline = null; let note = null;
    if (!def.bar) {
      const points = pts.map((p) => ({
        t: Date.parse(p.at), y: p.value, y2: p.value2, label: dateTime(p.at), alert: outOfRange(def.type, p.value, p.value2),
      }));
      let { yMin, yMax } = def;
      if (def.type === 'poids' && pts.length) {
        yMin = Math.floor(Math.min(...pts.map((p) => p.value)) - 1);
        yMax = Math.ceil(Math.max(...pts.map((p) => p.value)) + 1);
      }
      chart = lineChart(points, { unit: def.unit, digits: def.digits, yMin, yMax, bands: (def.bands || []).filter(Boolean), label: `Courbe : ${title}` });
      const last = pts[pts.length - 1];
      if (last) {
        headline = h(`span.strong.tabular${outOfRange(def.type, last.value, last.value2) ? '.text-danger' : ''}`, null,
          def.type === 'tension' ? `${last.value}/${last.value2} mmHg` : `${num(last.value, def.digits)} ${def.unit}`);
        note = `Dernière mesure ${relative(last.at)} · ${plural(pts.length, 'mesure', 'mesures')}`;
      }
      if (def.type === 'poids' && pts.length >= 2) {
        const diff = pts[pts.length - 1].value - pts[0].value;
        const pctv = (diff / pts[0].value) * 100;
        const tone = pctv <= -(th.weight_loss_pct_month ?? 5) ? 'danger' : pctv <= -2 ? 'warning' : 'neutral';
        note = h('span', null, note, ' · ', badge(`${diff > 0 ? '+' : ''}${num(diff, 1)} kg (${pctv > 0 ? '+' : ''}${num(pctv, 1)} %) sur la période`, tone));
      }
    } else if (def.type === 'selles') {
      const map = new Map(pts.map((p) => [p.date, p]));
      const items = [];
      for (let d = addDays(today(), -ui.svDays + 1); d <= today(); d = addDays(d, 1)) {
        const p = map.get(d);
        items.push({
          label: ddmm(d), value: p?.value || 0,
          cls: p ? (p.max >= 6 ? 'warning' : p.min <= 2 ? 'warning' : 'success') : 'muted',
          title: p ? `${shortDate(d)} : ${plural(p.value, 'selle', 'selles')} (Bristol ${p.min}${p.max !== p.min ? `–${p.max}` : ''})` : `${shortDate(d)} : aucune selle notée`,
        });
      }
      chart = barChart(items, { unit: 'selle(s)', max: 3, label: 'Histogramme des selles' });
      const lastDay = pts.length ? pts[pts.length - 1].date : null;
      const since = lastDay ? Math.round((Date.parse(today()) - Date.parse(lastDay)) / 86400000) : null;
      headline = lastDay ? h(`span.strong${since >= (th.no_stool_days ?? 3) ? '.text-danger' : ''}`, null, since === 0 ? 'Aujourd\'hui' : since === 1 ? 'Hier' : `Il y a ${since} jours`) : null;
      note = lastDay ? `Dernières selles notées le ${date(lastDay)}` : 'Aucune selle notée sur la période';
    } else {
      const isHydra = def.type === 'hydratation';
      const target = isHydra ? (r.hydration_target_ml || 1500) : null;
      const items = pts.map((p) => {
        let cls;
        if (isHydra) cls = p.value < (th.hydration_min_ml ?? 1000) ? 'danger' : p.value < target ? 'warning' : 'success';
        else cls = p.value < (th.meal_min_pct ?? 50) ? 'danger' : p.value < 75 ? 'warning' : 'success';
        return { label: ddmm(p.date), value: p.value, cls, title: `${shortDate(p.date)} : ${num(p.value, 0)} ${def.unit} (${plural(p.n, 'saisie', 'saisies')})` };
      });
      chart = barChart(items, { unit: def.unit, target: target || undefined, max: isHydra ? undefined : 100, label: `Histogramme : ${title}` });
      if (pts.length) {
        const avg = Math.round(pts.reduce((a, p) => a + p.value, 0) / pts.length);
        headline = h('span.strong.tabular', null, `moy. ${num(avg, 0)} ${def.unit}`);
        note = isHydra ? `Objectif : ${num(target, 0)} mL / jour (ligne pointillée)` : 'Moyenne journalière des quantités consommées';
      }
    }
    return h('section.card.chart-card', null,
      h('div.card-header', null, h('h2.card-title', null, title), h('span.spacer'), headline),
      h('div.card-body', null,
        chart,
        def.legend && pts.length ? h('div.chart-legend', null, h('span', null, h('span.legend-swatch.s1'), 'Systolique'), h('span', null, h('span.legend-swatch.s2'), 'Diastolique')) : null,
        note ? h('div.tiny.muted.mt-s', null, note) : null));
  }

  async function renderSurveillance() {
    const defs = chartDefs();
    const T = state.meta.observation_types;
    const [series, rows] = await Promise.all([
      Promise.all(defs.map((d) => api.get('/observations/series', { resident_id: id, type: d.type, days: ui.svDays }).catch(() => ({ points: [] })))),
      api.get('/observations', { resident_id: id, days: ui.svDays, limit: 300, type: ui.svType || '' }),
    ]);
    const withData = []; const without = [];
    defs.forEach((d, i) => {
      const always = ['poids', 'temperature', 'tension', 'hydratation', 'repas', 'selles'].includes(d.type);
      if (series[i].points?.length || always) withData.push(chartCard(d, series[i]));
      else without.push(T[d.type]?.label || d.type);
    });

    const canDeleteAny = can('observations.delete_any');
    const delBtn = (o) => {
      const own = o.user_id === state.user.id && Date.now() - Date.parse(o.created_at) < 24 * 3600000;
      if (!own && !canDeleteAny) return null;
      return h('button.btn.btn-sm.btn-ghost.btn-icon', {
        attrs: { 'aria-label': 'Supprimer la mesure', title: 'Supprimer la mesure' },
        onClick: async () => {
          if (!(await confirm(`Supprimer la mesure « ${T[o.type]?.label} : ${obsValue(o)} » du ${dateTime(o.measured_at)} ?`, { danger: true, okLabel: 'Supprimer', detail: 'La suppression est tracée dans le journal.' }))) return;
          try { await api.del(`/observations/${o.id}`); ok('Mesure supprimée.'); refreshAll(); } catch (e) { fail(e); }
        },
      }, icon('trash', 'icon-sm'));
    };

    const typeOptions = [['', 'Toutes les mesures'], ...Object.entries(T).map(([k, v]) => [k, v.label])];
    const PAGE = 40;
    let shown = PAGE;
    const tbody = h('tbody');
    const moreWrap = h('div.card-footer.center');
    const obsRow = (o) => h('tr', null,
      h('td.nowrap', null, dateTime(o.measured_at)),
      h('td', null, T[o.type]?.label || o.type),
      h(`td.strong${outOfRange(o.type, o.value, o.value2) ? '.text-danger' : ''}`, null, obsValue(o)),
      h('td.hide-mobile.small', null, o.comment || ''),
      h('td.hide-mobile.small.muted', null, o.author),
      h('td', null, delBtn(o)));
    const drawRows = () => {
      mount(tbody, rows.slice(0, shown).map(obsRow));
      moreWrap.hidden = shown >= rows.length;
      mount(moreWrap, h('button.btn.btn-sm', { type: 'button', onClick: () => { shown += PAGE * 2; drawRows(); } },
        icon('chevron-down', 'icon-sm'), `Afficher plus (${rows.length - Math.min(shown, rows.length)} restantes)`));
    };
    drawRows();
    const table = rows.length ? h('div', null, h('div.table-wrap.flush', null, h('table.table', null,
      h('thead', null, h('tr', null, h('th', null, 'Date'), h('th', null, 'Mesure'), h('th', null, 'Valeur'), h('th.hide-mobile', null, 'Commentaire'), h('th.hide-mobile', null, 'Saisi par'), h('th', null, h('span.sr-only', null, 'Actions')))),
      tbody)), moreWrap)
      : empty('activity', 'Aucune mesure sur la période');

    return h('div.stack', null,
      h('div.filters.mb-0', null,
        segmented([[7, '7 jours'], [30, '30 jours'], [90, '90 jours']], ui.svDays, (v) => { ui.svDays = Number(v) || 30; showTab('surveillance'); }),
        h('span.spacer'),
        can('observations.write') ? h('button.btn.btn-primary', { onClick: () => openObservationForm({ resident_id: id, onSaved: refreshAll }) }, icon('plus'), 'Saisir une mesure') : null),
      h('div.grid-2.charts-grid', null, withData),
      without.length ? h('div.small.muted', null, `Pas de mesure sur la période : ${without.join(', ')}.`) : null,
      card('Détail des mesures', 'list', table, {
        flush: !!rows.length,
        actions: [select(typeOptions, ui.svType, { attrs: { 'aria-label': 'Type de mesure' }, onChange: (e) => { ui.svType = e.target.value; showTab('surveillance', { silent: true }); } })],
      }));
  }

  // ════════════════════════════════════════════════════════════════════
  // Soins (plan de soins + historique)
  // ════════════════════════════════════════════════════════════════════
  function openTaskForm(task = null) {
    const cats = state.meta.care_categories;
    const catSel = select(cats, task?.category || 'hygiene');
    const lbl = h('input.input', { value: task?.label || '', maxLength: 160, placeholder: 'Ex. : Aide à la toilette au lavabo', list: 'care-task-suggestions', required: true });
    const datalist = h('datalist#care-task-suggestions');
    const fillSuggestions = () => mount(datalist, (TASK_SUGGESTIONS[catSel.value] || []).map((s) => h('option', { value: s })));
    catSel.addEventListener('change', fillSuggestions);
    fillSuggestions();
    const details = h('textarea.textarea', { value: task?.details || '', rows: 3, maxLength: 2000, placeholder: 'Consignes particulières, matériel, habitudes à respecter…' });
    const slotSel = segmented(state.meta.slots, task?.slot || 'matin', null);
    const timeInput = h('input.input', { type: 'time', value: task?.time || '' });
    let days = (task?.days || '1111111').split('');
    const daysEl = h('div.day-toggle', { attrs: { role: 'group', 'aria-label': 'Jours de la semaine' } });
    const renderDays = () => mount(daysEl,
      days.map((c, i) => h('button', {
        type: 'button', class: { on: c === '1' }, attrs: { 'aria-pressed': String(c === '1'), 'aria-label': DAY_NAMES[i] },
        onClick: () => { days[i] = days[i] === '1' ? '0' : '1'; renderDays(); },
      }, DAYS[i])),
      h('span.spacer'),
      h('button.chip', { type: 'button', onClick: () => { days = '1111111'.split(''); renderDays(); } }, 'Tous les jours'),
      h('button.chip', { type: 'button', onClick: () => { days = '1111100'.split(''); renderDays(); } }, 'Lun → ven'),
      h('button.chip', { type: 'button', onClick: () => { days = '0000011'.split(''); renderDays(); } }, 'Week-end'));
    renderDays();

    const btn = h('button.btn.btn-primary', { type: 'button' }, icon('check'), task ? 'Enregistrer' : 'Ajouter au plan de soins');
    const m = modal({
      title: task ? 'Modifier le soin' : 'Nouveau soin au plan de soins',
      size: 'lg',
      body: h('div.form-grid', null,
        field('Catégorie', catSel),
        h('div', null, field('Intitulé', lbl, { required: true }), datalist),
        field('Consignes', details, { cls: 'span-2' }),
        h('div.field.span-2', null, h('label', null, 'Moment de la journée'), slotSel),
        field('Heure (facultatif)', timeInput, { hint: 'Pour un soin à heure fixe (ex. changement de position).' }),
        h('div.field.span-2', null, h('label', null, 'Jours'), daysEl)),
      footer: [h('button.btn', { type: 'button', onClick: () => m.close() }, 'Annuler'), btn],
    });
    btn.addEventListener('click', () => withLoading(btn, async () => {
      const body = {
        category: catSel.value, label: lbl.value.trim(), details: details.value.trim() || null,
        slot: slotSel.getValue(), time: timeInput.value || null, days: days.join(''),
      };
      if (!body.label) { lbl.classList.add('invalid'); lbl.focus(); throw new Error('Indiquez l\'intitulé du soin.'); }
      if (!body.days.includes('1')) throw new Error('Choisissez au moins un jour.');
      if (task) await api.patch(`/care/tasks/${task.id}`, body);
      else await api.post('/care/tasks', { ...body, resident_id: id });
      ok(task ? 'Soin modifié.' : 'Soin ajouté au plan de soins.');
      m.close();
      refreshAll();
    }));
    return m;
  }

  async function renderSoins() {
    const [tasks, history] = await Promise.all([
      api.get('/care/tasks', { resident_id: id }),
      api.get('/care/history', { resident_id: id, days: 7 }),
    ]);
    const canPlan = can('care.plan');
    const active = tasks.filter((t) => t.active);
    const inactive = tasks.filter((t) => !t.active);

    const taskRow = (t) => h('div.task.plan-task', { class: { inactive: !t.active } },
      categoryIcon(t.category),
      h('div.task-time', null, t.time || '—'),
      h('div.task-main', null,
        h('div.task-label', null, t.label),
        t.details ? h('div.task-details.pre', null, t.details) : null,
        h('div.task-meta', null, h('span', null, label('care_categories', t.category)), daysDots(t.days))),
      canPlan ? h('div.row.gap-xs', null,
        h('button.btn.btn-sm.btn-ghost.btn-icon', { attrs: { 'aria-label': `Modifier « ${t.label} »`, title: 'Modifier' }, onClick: () => openTaskForm(t) }, icon('edit', 'icon-sm')),
        t.active
          ? h('button.btn.btn-sm.btn-ghost.btn-icon', {
            attrs: { 'aria-label': `Retirer « ${t.label} » du plan`, title: 'Retirer du plan de soins' },
            onClick: async () => {
              if (!(await confirm(`Retirer « ${t.label} » du plan de soins ?`, { okLabel: 'Retirer', danger: true, detail: 'L\'historique des validations est conservé. Le soin pourra être réactivé.' }))) return;
              try { await api.del(`/care/tasks/${t.id}`); ok('Soin retiré du plan.'); refreshAll(); } catch (e) { fail(e); }
            },
          }, icon('x', 'icon-sm'))
          : h('button.btn.btn-sm', {
            onClick: (e) => withLoading(e.currentTarget, async () => { await api.patch(`/care/tasks/${t.id}`, { active: true }); ok('Soin réactivé.'); refreshAll(); }),
          }, icon('refresh', 'icon-sm'), 'Réactiver')) : null);

    const slots = Object.entries(state.meta.slots);
    const planBody = active.length ? h('div', null, slots.map(([key, name]) => {
      const list = active.filter((t) => t.slot === key);
      if (!list.length) return null;
      const def = state.settings?.slots?.[key];
      return h('div.plan-slot', null,
        h('div.plan-slot-title', null, name, def?.start ? h('span.muted', null, ` · ${def.start}–${def.end}`) : null, h('span.muted', null, ` · ${list.length}`)),
        list.map(taskRow));
    })) : empty('clipboard', 'Aucun soin planifié', canPlan ? 'Ajoutez les soins réguliers du résident : ils apparaîtront dans la tournée.' : 'Le plan de soins est établi par l\'équipe infirmière.');

    // Historique sur 7 jours
    const histBody = history.length ? h('div.table-wrap', { attrs: { tabindex: '0' } }, h('table.table', null,
      h('thead', null, h('tr', null, h('th', null, 'Jour'), h('th', null, 'Soin'), h('th', null, 'Statut'), h('th.hide-mobile', null, 'Commentaire'), h('th.hide-mobile', null, 'Par'))),
      h('tbody', null, history.map((l) => h('tr', null,
        h('td.nowrap', null, shortDate(l.date), h('div.tiny.muted', null, `${label('slots', l.slot)} · ${time(l.done_at)}`)),
        h('td', null, h('div.row.gap-s', null, categoryIcon(l.category), h('span', null, l.label))),
        h('td', null, badge(label('care_status', l.status), STATUS_TONE[l.status] || 'neutral'), l.comment ? h('div.small.text-2.only-mobile.mt-xs', null, l.comment) : null),
        h('td.hide-mobile.small', null, l.comment || ''),
        h('td.hide-mobile.small.muted', null, l.author))))))
      : empty('clock', 'Aucune validation sur les 7 derniers jours');

    const stats = {};
    for (const l of history) stats[l.status] = (stats[l.status] || 0) + 1;

    return h('div.stack.gap-m', null,
      card('Plan de soins', 'clipboard-check', planBody, {
        flush: !!active.length,
        actions: [
          h('a.btn.btn-sm.btn-ghost', { href: '#/tournee' }, icon('list', 'icon-sm'), 'Tournée'),
          canPlan ? h('button.btn.btn-sm.btn-primary', { onClick: () => openTaskForm() }, icon('plus', 'icon-sm'), 'Ajouter un soin') : null,
        ],
      }),
      inactive.length ? h('details.card.card-body', null, h('summary.strong', null, `Soins retirés du plan (${inactive.length})`), h('div.mt-s', null, inactive.map(taskRow))) : null,
      card('Historique — 7 derniers jours', 'clock', h('div', null,
        history.length ? h('div.row.wrap.gap-xs.mb-s', null, Object.entries(stats).map(([k, n]) => badge(`${label('care_status', k)} : ${n}`, STATUS_TONE[k] || 'neutral'))) : null,
        histBody)));
  }

  // ════════════════════════════════════════════════════════════════════
  // Évaluations
  // ════════════════════════════════════════════════════════════════════
  function openAssessment(scale) {
    const answers = {};
    const max = scaleMax(scale);
    const scoreEl = h('div.scale-score', null, '–');
    const progressEl = h('div.small.muted');
    const btn = h('button.btn.btn-primary', { type: 'button', disabled: true }, icon('check'), 'Enregistrer l\'évaluation');
    const update = () => {
      const n = Object.keys(answers).length;
      const sum = Object.values(answers).reduce((a, b) => a + b, 0);
      scoreEl.textContent = n ? `${sum} / ${max}` : '–';
      progressEl.textContent = n === scale.items.length ? 'Toutes les questions sont renseignées.' : `${n} / ${scale.items.length} critères renseignés`;
      btn.disabled = n !== scale.items.length;
    };
    const items = scale.items.map((it, i) => h('div.scale-item', null,
      h('div.strong', { id: `scale-q-${i}` }, it.label),
      it.hint ? h('div.small.muted', null, it.hint) : null,
      h('div.mt-s', null, (() => {
        const seg = segmented(it.options.map(([v, t]) => [v, `${t} (${v})`]), null, (v) => { if (v === null || v === undefined) delete answers[it.key]; else answers[it.key] = Number(v); update(); }, { allowNone: true });
        seg.setAttribute('aria-labelledby', `scale-q-${i}`);
        return seg;
      })())));
    update();
    const m = modal({
      title: scale.title,
      size: 'lg',
      body: h('div.stack', null,
        h('div.callout.callout-info.small', null, icon('info'), h('div', null, h('strong', null, scale.purpose), h('div', null, scale.description))),
        h('div', null, items),
        h('div.card.card-flat.card-body.row.between.sticky-score', null, h('div', null, h('div.small.muted', null, 'Score provisoire'), progressEl), scoreEl)),
      footer: [h('button.btn', { type: 'button', onClick: () => m.close() }, 'Annuler'), btn],
    });
    btn.addEventListener('click', () => withLoading(btn, async () => {
      const res = await api.post('/assessments', { resident_id: id, scale: scale.id, answers });
      const tone = LEVEL_TONE[res.level] || 'info';
      m.setBody(h('div.stack.center', null,
        h('div.small.muted', null, scale.title),
        h('div.scale-score', null, `${res.score} / ${max}`),
        h('div', null, badge(res.interpretation, tone)),
        res.advice ? h(`div.callout.callout-${tone === 'neutral' ? 'info' : tone}.mt-m`, { style: { textAlign: 'left' } }, icon(tone === 'success' ? 'check-circle' : 'info'), h('div', null, h('strong', null, 'Conduite à tenir : '), res.advice)) : null));
      m.setFooter(h('button.btn.btn-primary', { type: 'button', onClick: () => m.close() }, 'Fermer'));
      ok('Évaluation enregistrée.');
      refreshAll();
    }));
    return m;
  }

  function openAssessmentDetail(scale, a) {
    const m = modal({
      title: `${scale.title} — ${date(isoDay(a.created_at))}`,
      body: h('div.stack', null,
        h('div.row.between', null, h('div', null, badge(a.interpretation, LEVEL_TONE[a.level] || 'neutral'), h('div.small.muted.mt-s', null, `Par ${a.author}, ${relative(a.created_at)}`)),
          h('div.scale-score', null, `${a.score} / ${scaleMax(scale)}`)),
        h('div.table-wrap', { attrs: { tabindex: '0' } }, h('table.table', null, h('tbody', null, scale.items.map((it) => {
          const v = a.answers?.[it.key];
          const opt2 = it.options.find(([val]) => val === v);
          return h('tr', null, h('td', null, it.label), h('td.strong', null, opt2 ? `${opt2[1]} (${v})` : '—'));
        })))),
        scale.advice?.[a.level] ? h('div.callout.small', null, icon('info'), h('div', null, scale.advice[a.level])) : null),
      footer: [h('button.btn', { onClick: () => m.close() }, 'Fermer')],
    });
  }

  async function renderEvaluations() {
    const [scales, history] = await Promise.all([getScales(), api.get('/assessments', { resident_id: id })]);
    const canWrite = can('assessments.write');
    return h('div.stack.gap-m', null,
      h('div.callout.small', null, icon('info'), h('div', null,
        'Le score est calculé automatiquement. Une évaluation défavorable (douleur, dénutrition, risque d\'escarre élevé) alerte l\'équipe infirmière.')),
      h('div.grid-2', null, scales.map((sc) => {
        const list = history.filter((a) => a.scale === sc.id);
        const last = list[0];
        const max = scaleMax(sc);
        const pts = [...list].reverse().map((a) => ({ t: Date.parse(a.created_at), y: a.score, label: date(isoDay(a.created_at)) }));
        return h('section.card', null,
          h('div.card-header', null, h('div', null, h('h2.card-title', null, sc.title), h('div.small.muted', null, sc.purpose)), h('span.spacer'),
            canWrite ? h('button.btn.btn-sm.btn-primary', { onClick: () => openAssessment(sc) }, icon('plus', 'icon-sm'), 'Évaluer') : null),
          h('div.card-body', null,
            last ? h('div.row.between.wrap', null,
              h('div', null, badge(last.interpretation, LEVEL_TONE[last.level] || 'neutral'), h('div.tiny.muted.mt-s', null, `${date(isoDay(last.created_at))} · ${last.author}`)),
              h('div.scale-score', null, h('span', null, String(last.score)), h('span.muted.small', null, ` / ${max}`)))
              : h('div.muted.small', null, 'Jamais évaluée pour ce résident.'),
            pts.length >= 2 ? h('div.mt-s', null, lineChart(pts, { height: 130, digits: 0, yMin: sc.range?.[0] ?? 0, yMax: sc.range?.[1] ?? max, label: `Évolution du score ${sc.title}` })) : null,
            list.length ? h('div.list.mt-s', null, list.slice(0, 5).map((a) => h('button.list-item.clickable.assessment-row', { type: 'button', onClick: () => openAssessmentDetail(sc, a) },
              h('div.list-item-main', null, h('div.small', null, `${date(isoDay(a.created_at))} — ${a.interpretation}`), h('div.tiny.muted', null, a.author)),
              h('strong.tabular', null, String(a.score)), icon('chevron-right', 'icon-sm muted')))) : null));
      })));
  }

  // ════════════════════════════════════════════════════════════════════
  // Plaies
  // ════════════════════════════════════════════════════════════════════
  function openWoundForm() {
    const typeSel = select(state.meta.wound_types, 'rougeur');
    const loc = h('input.input', { list: 'wound-locations', maxLength: 120, placeholder: 'Ex. : Sacrum, talon droit…', required: true });
    const datalist = h('datalist#wound-locations', null, (state.meta.wound_locations || []).map((l) => h('option', { value: l })));
    let stage = null;
    const stageSel = segmented([[1, 'Stade 1'], [2, 'Stade 2'], [3, 'Stade 3'], [4, 'Stade 4']], null, (v) => { stage = v ? Number(v) : null; }, { allowNone: true });
    const stageField = h('div.field.span-2', null, h('label', null, 'Stade de l\'escarre'), stageSel,
      h('div.hint', null, 'Stade 1 : rougeur qui ne blanchit pas à la pression · 2 : phlyctène / abrasion · 3 : perte de peau, tissu sous-cutané visible · 4 : atteinte profonde (muscle, os).'));
    const size = h('input.input', { maxLength: 60, placeholder: 'Ex. : 2 × 3 cm' });
    const openedAt = h('input.input', { type: 'date', value: today(), max: today() });
    const desc = h('textarea.textarea', { rows: 3, maxLength: 2000, placeholder: 'Aspect, couleur, écoulement, douleur, circonstances…' });
    const tip = h('div.callout.callout-warning.small', null, icon('alert'), h('div', null, 'Escarre ou rougeur : une alerte est envoyée à l\'équipe. Soulagez l\'appui et prévenez l\'infirmier(e).'));
    const syncType = () => { stageField.hidden = typeSel.value !== 'escarre'; tip.hidden = !['escarre', 'rougeur'].includes(typeSel.value); };
    typeSel.addEventListener('change', syncType);
    syncType();
    const btn = h('button.btn.btn-primary', { type: 'button' }, icon('check'), 'Signaler');
    const m = modal({
      title: 'Signaler une plaie',
      size: 'lg',
      body: h('div.stack', null, tip, h('div.form-grid', null,
        field('Type', typeSel),
        h('div', null, field('Localisation', loc, { required: true }), datalist),
        stageField,
        field('Taille', size),
        field('Date de constat', openedAt),
        field('Description', desc, { cls: 'span-2' }))),
      footer: [h('button.btn', { type: 'button', onClick: () => m.close() }, 'Annuler'), btn],
    });
    btn.addEventListener('click', () => withLoading(btn, async () => {
      if (!loc.value.trim()) { loc.classList.add('invalid'); loc.focus(); throw new Error('Indiquez la localisation.'); }
      await api.post('/wounds', {
        resident_id: id, type: typeSel.value, location: loc.value.trim(),
        stage: typeSel.value === 'escarre' ? stage : null, size: size.value.trim() || null,
        description: desc.value.trim() || null, opened_at: openedAt.value || today(),
      });
      ok('Plaie signalée.');
      m.close();
      refreshAll();
    }));
  }

  function openWoundNote(w) {
    const note = h('textarea.textarea', { rows: 3, maxLength: 2000, placeholder: 'Évolution, soin réalisé, aspect, douleur…', required: true });
    let stage = null;
    const stageSel = segmented([[1, '1'], [2, '2'], [3, '3'], [4, '4']], w.stage, (v) => { stage = v ? Number(v) : null; }, { allowNone: true });
    const size = h('input.input', { maxLength: 60, placeholder: w.size || 'Ex. : 2 × 3 cm' });
    const btn = h('button.btn.btn-primary', { type: 'button' }, icon('check'), 'Ajouter');
    const m = modal({
      title: `Suivi — ${label('wound_types', w.type)} (${w.location})`,
      body: h('div.form-grid', null,
        field('Observation', note, { cls: 'span-2', required: true }),
        w.type === 'escarre' ? h('div.field', null, h('label', null, 'Stade actuel'), stageSel) : null,
        field('Taille actuelle', size)),
      footer: [h('button.btn', { type: 'button', onClick: () => m.close() }, 'Annuler'), btn],
    });
    btn.addEventListener('click', () => withLoading(btn, async () => {
      if (!note.value.trim()) { note.classList.add('invalid'); note.focus(); throw new Error('Décrivez l\'observation.'); }
      const body = { note: note.value.trim(), size: size.value.trim() || null };
      if (w.type === 'escarre' && stage && stage !== w.stage) body.stage = stage;
      await api.post(`/wounds/${w.id}/notes`, body);
      ok('Observation ajoutée.');
      m.close();
      refreshAll();
    }));
  }

  async function renderPlaies() {
    const wounds = await api.get('/wounds', { resident_id: id });
    const canWrite = can('wounds.write');
    const canManage = can('wounds.manage');
    const setStatus = async (w, status) => {
      const healed = status === 'cicatrisee';
      if (!(await confirm(healed ? 'Marquer cette plaie comme cicatrisée ? L\'alerte associée sera résolue.' : 'Rouvrir le suivi de cette plaie ?', { okLabel: healed ? 'Cicatrisée' : 'Rouvrir' }))) return;
      try { await api.patch(`/wounds/${w.id}`, { status }); ok(healed ? 'Plaie marquée cicatrisée.' : 'Suivi rouvert.'); refreshAll(); } catch (e) { fail(e); }
    };
    const woundCard = (w) => {
      const open = w.status === 'ouverte';
      return h(`section.card${open && (w.type === 'escarre' && w.stage >= 2) ? '.tone-danger' : ''}`, null,
        h('div.card-header', null,
          h('div', null,
            h('h2.card-title', null, icon('bandage', 'icon-sm'), `${label('wound_types', w.type)} — ${w.location}`),
            h('div.small.muted', null, `Constatée le ${date(w.opened_at)} par ${w.author}${w.closed_at ? ` · cicatrisée le ${date(w.closed_at)}` : ''}`)),
          h('span.spacer'),
          h('div.row.gap-xs.wrap', null,
            w.stage ? badge(`Stade ${w.stage}`, w.stage >= 2 ? 'danger' : 'warning') : null,
            w.size ? badge(w.size, 'neutral') : null,
            open ? badge('En cours', 'warning') : badge('Cicatrisée', 'success', 'check'))),
        h('div.card-body', null,
          w.description ? h('p.pre', null, w.description) : null,
          w.notes.length ? h('div.timeline.mt-s', null, w.notes.map((n) => h('div.timeline-item.muted', null,
            h('div.timeline-date', null, `${dateTime(n.created_at)} · ${n.author}`),
            h('div.pre', null, n.note),
            (n.stage || n.size) ? h('div.tiny.muted', null, [n.stage ? `Stade ${n.stage}` : null, n.size].filter(Boolean).join(' · ')) : null)))
            : h('div.small.muted', null, 'Aucune observation de suivi.')),
        (canWrite && open) || canManage ? h('div.card-footer', null,
          canWrite && open ? h('button.btn.btn-sm', { onClick: () => openWoundNote(w) }, icon('plus', 'icon-sm'), 'Ajouter une observation') : null,
          h('span.spacer'),
          canManage && open ? h('button.btn.btn-sm.btn-success', { onClick: () => setStatus(w, 'cicatrisee') }, icon('check', 'icon-sm'), 'Cicatrisée') : null,
          canManage && !open ? h('button.btn.btn-sm.btn-ghost', { onClick: () => setStatus(w, 'ouverte') }, icon('refresh', 'icon-sm'), 'Rouvrir') : null) : null);
    };
    const open = wounds.filter((w) => w.status === 'ouverte');
    const closed = wounds.filter((w) => w.status !== 'ouverte');
    return h('div.stack.gap-m', null,
      h('div.row.wrap', null,
        h('div.small.muted.grow', null, open.length ? plural(open.length, 'plaie en cours de suivi', 'plaies en cours de suivi') : 'Aucune plaie en cours.'),
        canWrite ? h('button.btn.btn-primary', { onClick: openWoundForm }, icon('plus'), 'Signaler une plaie') : null),
      open.length ? open.map(woundCard) : h('div.card', null, empty('bandage', 'Aucune plaie en cours', 'Signalez toute rougeur persistante : c\'est le premier stade de l\'escarre.')),
      closed.length ? h('details', null, h('summary.strong.mb-s', null, `Plaies cicatrisées (${closed.length})`), h('div.stack.mt-s', null, closed.map(woundCard))) : null);
  }

  // ════════════════════════════════════════════════════════════════════
  // Événements indésirables
  // ════════════════════════════════════════════════════════════════════
  async function renderEvenements() {
    const rows = await api.get('/incidents', { resident_id: id, days: ui.incDays });
    const falls = rows.filter((i) => i.type === 'chute');
    return h('div.stack.gap-m', null,
      h('div.grid-3', null,
        h('div.kpi', { class: r.summary.falls_90_days >= 2 ? 'tone-danger' : '' }, h('div.kpi-label', null, icon('walk', 'icon-sm'), 'Chutes (90 jours)'), h('div.kpi-value', null, String(r.summary.falls_90_days))),
        h('div.kpi', null, h('div.kpi-label', null, icon('walk', 'icon-sm'), 'Chutes (12 mois)'), h('div.kpi-value', null, String(falls.length))),
        h('div.kpi', null, h('div.kpi-label', null, icon('flag', 'icon-sm'), 'Événements (12 mois)'), h('div.kpi-value', null, String(rows.length)))),
      h('div.row.wrap', null,
        h('span.spacer'),
        can('incidents.write') ? h('button.btn.btn-danger', { onClick: () => openIncidentForm({ resident_id: id, onSaved: refreshAll }) }, icon('flag'), 'Déclarer un événement') : null),
      rows.length ? h('div.card', null, rows.map((i) => h('article.incident-row', null,
        h('div.row.wrap.gap-s', null,
          h('strong', null, label('incident_types', i.type)),
          badge(label('incident_severity', i.severity), SEVERITY_TONE[i.severity] || 'neutral'),
          badge(label('incident_status', i.status), INCIDENT_STATUS_TONE[i.status] || 'neutral'),
          h('span.spacer'),
          h('span.small.muted', null, dateTime(i.occurred_at))),
        h('div.pre.mt-s', null, i.description),
        i.injuries ? h('div.small.mt-s', null, h('strong', null, 'Conséquences : '), i.injuries) : null,
        i.actions_taken ? h('div.small.mt-xs', null, h('strong', null, 'Mesures immédiates : '), i.actions_taken) : null,
        i.corrective_actions ? h('div.small.mt-xs', null, h('strong', null, 'Actions correctives : '), i.corrective_actions) : null,
        h('div.tiny.muted.mt-s', null, [i.location, `Déclaré par ${i.author}`, i.analyzed_by_name ? `analysé par ${i.analyzed_by_name}` : null].filter(Boolean).join(' · ')))))
        : h('div.card', null, empty('flag', 'Aucun événement sur les 12 derniers mois')));
  }

  // ════════════════════════════════════════════════════════════════════
  // Fiche administrative
  // ════════════════════════════════════════════════════════════════════
  async function renderFiche() {
    const canEdit = can('residents.edit') || can('residents.edit_life');
    const exportBtn = (text, path) => h('button.btn.btn-sm', {
      onClick: (e) => withLoading(e.currentTarget, () => api.download(path)),
    }, icon('download', 'icon-sm'), text);
    const archive = async () => {
      if (!(await confirm(`Archiver le dossier de ${residentName(r)} ? Il n'apparaîtra plus dans les listes.`, { danger: true, okLabel: 'Archiver', detail: 'Les données sont conservées (traçabilité). À utiliser après une sortie définitive ou un décès.' }))) return;
      try { await api.post(`/residents/${id}/archive`); invalidateResidents(); ok('Dossier archivé.'); navigate('/residents'); } catch (e) { fail(e); }
    };
    return h('div.stack.gap-m', null,
      h('div.row.wrap.gap-s', null,
        h('span.spacer'),
        canEdit ? h('button.btn.btn-primary', { onClick: () => openResidentForm({ resident: r, onSaved: refreshAll }) }, icon('edit'), 'Modifier la fiche') : null),
      h('div.grid-2', null,
        card('Identité', 'user', kv([
          ['Nom d\'usage', r.last_name?.toUpperCase()],
          ['Prénom', r.first_name],
          ['Nom de naissance', r.birth_name],
          ['Sexe', r.sex === 'F' ? 'Femme' : r.sex === 'M' ? 'Homme' : null],
          ['Date de naissance', r.birth_date ? `${date(r.birth_date)} (${r.age} ans)` : null],
        ])),
        card('Séjour', 'home', kv([
          ['Chambre', r.room],
          ['Secteur', r.sector_name],
          ['Date d\'entrée', r.admission_date ? date(r.admission_date) : null],
          ['Statut', opt('status', r.status)],
          ['GIR', r.gir ? `GIR ${r.gir}` : null],
        ])),
        card('Santé & risques', 'heart', kv([
          ['Allergies', r.allergies ? h('span.allergy', null, r.allergies) : 'Aucune connue'],
          ['Informations de soins', r.medical_notes ? h('span.pre', null, r.medical_notes) : null],
          ['Risque de chute', RISK[r.fall_risk]],
          ['Risque de fausse route', RISK[r.swallowing_risk]],
          ['Risque d\'escarre', RISK[r.pressure_risk]],
          ['Risque de fugue', RISK[r.wandering_risk]],
        ])),
        card('Autonomie', 'walk', kv([
          ['Mobilité', opt('mobility', r.mobility)],
          ['Transferts', opt('transfer_aid', r.transfer_aid)],
          ['Continence', opt('continence', r.continence)],
          ['Troubles cognitifs', opt('cognitive', r.cognitive)],
          ['Appareillages', (r.devices || []).length ? r.devices.map((d) => opt('devices', d)).join(', ') : null],
        ])),
        card('Alimentation', 'utensils', kv([
          ['Régime', r.diet],
          ['Texture des repas', opt('texture', r.texture)],
          ['Texture des liquides', opt('hydration_texture', r.hydration_texture)],
          ['Objectif hydrique', `${num(r.hydration_target_ml, 0)} mL / jour`],
        ])),
        card('Vie quotidienne', 'smile', kv([
          ['Lever', r.wake_time],
          ['Coucher', r.bed_time],
          ['Habitudes', r.habits ? h('span.pre', null, r.habits) : null],
          ['Préférences', r.preferences ? h('span.pre', null, r.preferences) : null],
        ])),
        card('Contacts', 'phone', kv([
          ['Médecin traitant', r.doctor_name],
          ['Téléphone', telLink(r.doctor_phone)],
          ['Personne de confiance', r.trusted_person_name ? `${r.trusted_person_name}${r.trusted_person_relation ? ` (${r.trusted_person_relation})` : ''}` : null],
          ['Téléphone', telLink(r.trusted_person_phone)],
          ['Directives anticipées', r.advance_directives ? `Oui${r.advance_directives_place ? ` — ${r.advance_directives_place}` : ''}` : 'Non / non connues'],
        ])),
        card('Notes', 'file-text', r.notes ? h('div.pre', null, r.notes) : h('div.muted.small', null, 'Aucune note.'))),
      can('exports') || can('residents.edit') ? card('Exports & archivage', 'download', h('div.stack', null,
        can('exports') ? h('div.row.wrap.gap-s', null,
          exportBtn('Mesures — 30 jours (CSV)', `/exports/resident/${id}/observations.csv`),
          exportBtn('Transmissions — 90 jours (CSV)', `/exports/resident/${id}/transmissions.csv`),
          exportBtn('Dossier complet (JSON)', `/exports/resident/${id}/dossier.json`)) : null,
        can('exports') ? h('div.tiny.muted', null, 'Chaque export est tracé dans le journal d\'audit. Les fichiers contiennent des données de santé : ne les stockez que sur un support sécurisé.') : null,
        can('residents.edit') && !r.archived ? h('div', null, h('button.btn.btn-sm.btn-outline', { onClick: archive }, icon('lock', 'icon-sm'), 'Archiver le dossier')) : null)) : null,
      h('div.tiny.muted', null, `Dossier créé le ${dateTime(r.created_at)} · dernière mise à jour ${relative(r.updated_at)}`));
  }

  // ════════════════════════════════════════════════════════════════════
  // Rendez-vous
  // ════════════════════════════════════════════════════════════════════
  async function renderAgenda() {
    const { upcoming, past } = await api.get(`/agenda/resident/${id}`);
    const onChange = () => refreshAll();
    return h('div.stack.gap-m', null,
      h('div.row.wrap.gap-s', null,
        h('p.small.muted.grow', null, 'Consultations, examens, hospitalisations programmées, sorties et visites. Les rappels arrivent sur les téléphones de l\'équipe en poste.'),
        can('agenda.write') ? h('button.btn.btn-primary', { onClick: () => openAppointmentForm({ resident_id: id, onSaved: onChange }) }, icon('plus'), 'Nouveau rendez-vous') : null),
      card('À venir', 'calendar-check', upcoming.length
        ? h('div.stack.gap-s', null, upcoming.map((a) => appointmentItem(a, { showResident: false, onChange })))
        : empty('calendar-check', 'Aucun rendez-vous prévu')),
      past.length ? card('Historique', 'clock', h('div.stack.gap-s', null, past.map((a) => appointmentItem(a, { showResident: false, onChange })))) : null);
  }

  // ════════════════════════════════════════════════════════════════════
  // Contentions
  // ════════════════════════════════════════════════════════════════════
  function barriersWithoutPrescription() {
    return (r.devices || []).includes('barrieres') && !(r.summary.restraints || []).some((x) => x.type === 'barrieres');
  }
  function showRestraintTab() {
    return !!r.summary.restraints?.length || can('restraints.manage') || barriersWithoutPrescription();
  }

  async function renderContentions() {
    const { active, stopped } = await api.get(`/restraints/resident/${id}`);
    const onChange = () => refreshAll();
    return h('div.stack.gap-m', null,
      h('div.row.wrap.gap-s', null,
        h('p.small.muted.grow', null, 'Prescription, surveillance programmée, mobilisation et réévaluation. Chaque contrôle est tracé et les rappels arrivent sur les téléphones de l\'équipe en poste.'),
        can('restraints.manage') ? h('button.btn.btn-primary', { onClick: () => openRestraintForm({ resident_id: id, onSaved: onChange }) }, icon('plus'), 'Nouvelle contention') : null),
      barriersWithoutPrescription() ? h('div.callout.callout-warning', { attrs: { role: 'note' } }, icon('alert-triangle'),
        h('div', null, h('strong', null, 'Barrières de lit sans prescription. '), 'La fiche du résident indique des barrières de lit : faites établir une prescription ou retirez-les de la fiche si elles ne sont plus utilisées.')) : null,
      restraintGuide(),
      card('En cours', 'link', active.length
        ? h('div.stack.gap-s', null, active.sort((a, b) => urgency(b) - urgency(a)).map((x) => restraintCard(x, { showResident: false, onChange })))
        : empty('link', 'Aucune contention en cours', 'La contention reste une mesure d\'exception.')),
      stopped.length ? card('Contentions arrêtées', 'clock', h('div.stack.gap-s', null, stopped.map((x) => restraintCard(x, { showResident: false, onChange })))) : null);
  }

  // ════════════════════════════════════════════════════════════════════
  // Nutrition
  // ════════════════════════════════════════════════════════════════════
  async function renderNutrition() {
    const x = await api.get(`/nutrition/resident/${id}`);
    const w = x.weight;
    const res = x.resident;
    const SRC = { toise: 'mesurée', chumlea: 'estimée (talon-genou)', declaree: 'déclarée' };
    const toneOf = (v, strong) => ({ danger: 'danger', warning: 'warn' }[changeTone(v, strong)] || '');
    const since = (pctV, ref) => (pctV === null || pctV === undefined ? null : `${signedPct(pctV)}${ref ? ` (${kg(ref.value)} le ${date(ref.date)})` : ''}`);
    const meals = (avg, nb) => (avg === null ? 'Pas assez de repas tracés' : `${avg} % (${plural(nb, 'repas', 'repas')})`);
    const bmiLow = x.criteria.phenotypic.find((c) => c.key === 'imc')?.met;
    const tiles = h('div.info-tiles', null,
      tile('Dernier poids', w.last ? `${kg(w.last.value)} le ${date(w.last.date)}` : 'Jamais pesé(e)', w.last ? '' : 'warn'),
      tile('IMC', x.bmi !== null ? `${num(x.bmi, 1)} kg/m²${x.obese ? ' (obésité)' : ''}` : res.height_cm ? null : 'Taille à renseigner',
        x.criteria.severity.find((c) => c.key === 'imc_severe')?.met ? 'danger' : bmiLow ? 'warn' : ''),
      tile('Taille', res.height_cm ? `${num(res.height_cm, 0)} cm${SRC[res.height_source] ? ` · ${SRC[res.height_source]}` : ''}` : null),
      tile('Évolution sur 1 mois', since(w.change1m_pct, w.ref1m), toneOf(w.change1m_pct, 5)),
      tile('Évolution sur 6 mois', since(w.change6m_pct, w.ref6m), toneOf(w.change6m_pct, 10)),
      tile('Poids habituel', res.usual_weight_kg ? `${kg(res.usual_weight_kg)}${w.change_usual_pct !== null && w.change_usual_pct !== undefined ? ` · ${signedPct(w.change_usual_pct)}` : ''}` : null,
        toneOf(w.change_usual_pct, 10)),
      tile('Repas, 7 derniers jours', meals(x.intake.avg7, x.intake.n7), x.intake.avg7 === null ? '' : x.intake.avg7 <= 50 ? 'danger' : x.intake.avg7 < 75 ? 'warn' : ''),
      tile('Repas, 14 derniers jours', meals(x.intake.avg14, x.intake.n14), x.intake.avg14 !== null && x.intake.avg14 < 75 ? 'warn' : ''),
      tile('Pesée', x.weighing.frequency === 'hebdomadaire' ? `Chaque semaine (${x.weighing.reasons.join(', ')})` : 'Chaque mois', x.weighing.due ? 'warn' : ''));

    // Courbe de poids sur 12 mois, avec la zone d'IMC bas
    const pts = x.history.map((o) => ({ t: Date.parse(o.measured_at), y: o.value, label: date(o.date) }));
    const bands = [];
    if (res.height_cm && !x.obese) {
      const m2 = (res.height_cm / 100) ** 2;
      bands.push({ to: Math.round((x.senior === false ? 18.5 : 22) * m2 * 10) / 10, cls: 'band-danger' });
    }
    const weightChart = lineChart(pts, { unit: 'kg', digits: 1, bands, label: `Courbe de poids sur 12 mois : ${pts.length} pesée(s)` });

    // Repas principaux jour par jour
    const bars = x.intake_days.map((d) => ({
      label: String(Number(d.date.slice(8, 10))),
      value: d.avg ?? 2, // petit repère gris pour un jour sans repas tracé (différent de « rien mangé »)
      cls: d.avg === null ? 'muted' : d.avg <= 50 ? 'danger' : d.avg < 75 ? 'warning' : 'success',
      title: d.avg === null ? `${date(d.date)} : aucun repas tracé` : `${date(d.date)} : ${d.avg} % en moyenne (${plural(d.n, 'repas', 'repas')})`,
    }));
    const tracked = x.intake_days.filter((d) => d.avg !== null);
    const intakeChart = tracked.length ? barChart(bars, { max: 100, target: 75, unit: '%', label: `Repas principaux des 14 derniers jours : moyenne ${x.intake.avg14 ?? '—'} %` })
      : empty('utensils', 'Aucun repas tracé sur 14 jours', 'Le pourcentage consommé à chaque repas se saisit dans Surveillance → Repas.');

    const needsAssessment = x.screening === 'criteres_reunis' && !x.assessment_current;
    const assessBtn = canAssess() ? h('button.btn.btn-sm', { class: { 'btn-primary': needsAssessment }, onClick: () => openAssessmentForm(x, { onSaved: refreshAll }) },
      icon('clipboard-check', 'icon-sm'), 'Bilan nutritionnel') : null;
    const canWeigh = can('observations.write') && res.status === 'present';
    const badges = screeningBadges(x);

    return h('div.stack', null,
      badges.length || x.weighing.due ? h('div.row.wrap.gap-xs', null, badges,
        x.weighing.due ? badge(x.weighing.frequency === 'hebdomadaire' ? 'Pesée de la semaine à faire' : 'Pesée du mois à faire', 'warning', 'scale') : null) : null,
      card('Poids et apports', 'scale', h('div.stack', null,
        tiles,
        canWeigh || (!res.height_cm && can('residents.edit')) ? h('div.weigh-inline', null,
          canWeigh ? h('div.small.strong', null, 'Nouvelle pesée') : null,
          h('div.row.wrap.gap-s', null,
            canWeigh ? weighInput({ resident: res, last: w.last, onSaved: refreshAll }) : null,
            !res.height_cm && can('residents.edit') ? h('button.btn.btn-ghost', { onClick: () => openResidentForm({ resident: r, onSaved: refreshAll }) }, icon('edit', 'icon-sm'), 'Renseigner la taille') : null)) : null)),
      h('div.grid-2.charts-grid', null,
        card('Courbe de poids sur 12 mois', 'chart', h('div', null,
          weightChart,
          bands.length && pts.length ? h('div.chart-legend', null, h('span', null, h('span.legend-swatch.band'), `Zone d'IMC < ${x.senior === false ? '18,5' : '22'} kg/m²`)) : null)),
        card('Repas principaux, 14 derniers jours', 'utensils', h('div', null,
          intakeChart,
          tracked.length ? h('div.tiny.muted.mt-s', null, 'Moyenne du petit-déjeuner, du déjeuner et du dîner (% de la portion servie). Pointillés : 75 %. Repère gris : aucun repas tracé ce jour-là.') : null))),
      card('Critères de dénutrition (HAS 2021)', 'clipboard-check', criteriaPanel(x), { actions: assessBtn ? [assessBtn] : null }),
      card('Bilans nutritionnels', 'clock', assessmentList(x.assessments)));
  }

  const RENDERERS = {
    nutrition: renderNutrition,
    synthese: renderSynthese,
    agenda: renderAgenda,
    contentions: renderContentions,
    chronologie: renderChronologie,
    transmissions: renderTransmissions,
    surveillance: renderSurveillance,
    soins: renderSoins,
    evaluations: renderEvaluations,
    plaies: renderPlaies,
    evenements: renderEvenements,
    fiche: renderFiche,
  };

  // ── Temps réel ──────────────────────────────────────────────────────
  const concerns = (d) => d && (d.resident_id === id || (Array.isArray(d.residents) && d.residents.includes(id)));
  ctx.on('rt:resident', (d) => { if (d?.id === id) refreshAll(); });
  ctx.on('rt:observation', (d) => { if (concerns(d)) refreshAll(); });
  ctx.on('rt:alert', (d) => { if (concerns(d)) refreshAll(); });
  ctx.on('rt:care', (d) => { if (concerns(d)) refreshAll(); });
  ctx.on('rt:wound', (d) => { if (concerns(d)) refreshAll(); });
  ctx.on('rt:assessment', (d) => { if (concerns(d)) refreshAll(); });
  ctx.on('rt:appointment', (d) => { if (concerns(d)) refreshAll(); });
  ctx.on('rt:restraint', (d) => { if (concerns(d)) refreshAll(); });
  ctx.on('rt:nutrition', (d) => { if (concerns(d)) refreshAll(); });
  ctx.on('rt:incident', (d) => { if (concerns(d) || (d && !d.resident_id && ['evenements', 'chronologie'].includes(tab))) refreshAll(); });
  ctx.on('rt:transmission', (d) => {
    if (!['transmissions', 'chronologie'].includes(tab)) return;
    if (concerns(d) || d?.deleted || d?.edited) refreshTab();
  });

  renderHeader();
  renderTabs();
  showTab(tab);

  return h('div.page.resident-page', null, headerEl, tabsWrap, content);
}
