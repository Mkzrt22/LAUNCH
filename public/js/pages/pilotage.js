// Pilotage : indicateurs qualité et activité pour l'encadrement (cadre de santé, IDEC, infirmier(e)s).
import { h, icon, mount } from '../core/dom.js';
import { state, can, sectorName, label } from '../core/store.js';
import { api } from '../core/api.js';
import { setQuery } from '../core/router.js';
import {
  kpi, empty, pageHeader, sectorSelect, segmented, withLoading, errorBox, loadingPage, ok,
} from '../core/ui.js';
import { barChart, hBars } from '../core/charts.js';
import { today, careDate, addDays, num, longDate, date as frDate, plural } from '../core/format.js';

const PERIODS = [[7, '7 jours'], [30, '30 jours'], [90, '3 mois'], [365, '12 mois']];
const PERIOD_TEXT = { 7: '7 derniers jours', 30: '30 derniers jours', 90: '3 derniers mois', 365: '12 derniers mois' };
const CARE_MAX_DAYS = 92; // limite de l'API /care/stats

/** Libellés lisibles des règles d'alerte (rule_key ou source) */
const RULES = {
  temp_haute: 'Fièvre',
  temp_basse: 'Hypothermie',
  spo2_basse: 'Saturation basse',
  tension: 'Tension artérielle',
  pouls: 'Pouls anormal',
  respiration: 'Fréquence respiratoire',
  glycemie: 'Glycémie',
  douleur: 'Douleur',
  perte_poids: 'Perte de poids',
  constipation: 'Constipation',
  diarrhee: 'Diarrhée',
  retention: 'Rétention urinaire',
  comportement: 'Troubles du comportement',
  hydratation: 'Hydratation insuffisante',
  apports: 'Apports alimentaires',
  chutes_repetees: 'Chutes répétées',
  denutrition: 'Dénutrition (MNA)',
  incident: 'Événement indésirable',
  wound: 'Plaie / escarre',
  manuel: 'Signalement manuel',
  observation: 'Observation',
  regle: 'Règle automatique',
};

const CARE_STATUS_COLORS = {
  fait: 'var(--success)', partiel: 'var(--warning)', refuse: 'var(--danger)', reporte: 'var(--info)', non_fait: 'var(--danger)', non_trace: 'var(--border-strong)',
};

const rateTone = (r) => (r === null || r === undefined ? '' : r >= 90 ? 'success' : r >= 70 ? 'warning' : 'danger');
const rateColor = (r) => ({ success: 'var(--success)', warning: 'var(--warning)', danger: 'var(--danger)' }[rateTone(r)] || 'var(--primary)');
const ddmm = (d) => frDate(d).slice(0, 5);
/** Maximum « rond » pour que les graduations (quarts) tombent sur des entiers */
const intMax = (values) => Math.max(4, Math.ceil(Math.max(0, ...values) / 4) * 4);

/** Numéro de semaine identique à strftime('%Y-%W') de SQLite (semaine commençant le lundi) */
function sqliteWeek(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const yday = Math.round((dt - Date.UTC(y, 0, 1)) / 86400000);
  const wdMon0 = (dt.getUTCDay() + 6) % 7;
  return `${y}-${String(Math.floor((yday + 7 - wdMon0) / 7)).padStart(2, '0')}`;
}

function ruleLabel(rule) {
  if (!rule) return 'Autre';
  if (RULES[rule]) return RULES[rule];
  const prefix = rule.split('_')[0];
  return RULES[prefix] || rule;
}

function card(title, ic, content, { sub, legend, cls = '' } = {}) {
  return h(`section.card${cls ? `.${cls}` : ''}`, null,
    h('div.card-header', null, h('h2.card-title', null, icon(ic), title), sub ? h('span.muted.small.pilot-sub', null, sub) : null),
    h('div.card-body', null, content, legend || null));
}

function legendItems(items) {
  return h('div.chart-legend', null, items.map(([color, text]) => h('span', null, h('span.dot', { style: { background: color } }), text)));
}

export default async function pilotage(ctx) {
  if (!can('stats.view')) {
    return h('div.page', null, empty('lock', 'Accès réservé', "Le pilotage est réservé à l'encadrement et aux infirmier(e)s."));
  }
  let days = PERIODS.some(([d]) => d === Number(ctx.query.days)) ? Number(ctx.query.days) : 30;
  let sector = ctx.query.sector ? Number(ctx.query.sector) : state.sector;
  if (sector && !state.sectors.some((s) => s.id === sector)) sector = null;

  const body = h('div.pilot-body');
  let loadId = 0;

  // NB : l'option « cls » de segmented() produit un sélecteur invalide (espace) : on ajoute la classe après coup
  function periodControl() {
    const seg = segmented(PERIODS, days, (v) => { days = Number(v); setQuery({ days }); load(); });
    seg.classList.add('pilot-period');
    seg.setAttribute('aria-label', 'Période');
    return seg;
  }

  const controls = h('div.filters.pilot-controls', null,
    periodControl(),
    sectorSelect(sector, (v) => { sector = v; setQuery({ sector: v }); load(); }),
    h('a.btn.btn-sm', { href: '#/imprimer/releve' }, icon('printer'), h('span.btn-label', null, 'Fiche de relève')));

  async function load() {
    const id = ++loadId;
    mount(body, loadingPage());
    try {
      const to = careDate();
      const careFrom = addDays(to, -Math.min(days, CARE_MAX_DAYS) + 1);
      const [stats, care] = await Promise.all([
        api.get('/stats', { days }),
        api.get('/care/stats', { from: careFrom, to, sector }),
      ]);
      if (id !== loadId || !ctx.isActive()) return;
      mount(body, render(stats, care, to));
    } catch (err) {
      if (id !== loadId) return;
      mount(body, errorBox(err, load));
    }
  }

  function render(stats, care, careToday) {
    const meta = state.meta || {};
    // ── Soins : traçabilité (journée en cours exclue de la moyenne)
    const closedDays = care.days.filter((d) => d.date < careToday);
    const planned = closedDays.reduce((s, d) => s + d.planned, 0);
    const traced = closedDays.reduce((s, d) => s + d.done, 0);
    const traceRate = planned ? Math.round((traced / planned) * 100) : null;
    const totalPlanned = care.days.reduce((s, d) => s + d.planned, 0);
    const statusTotal = Object.values(care.by_status).reduce((s, n) => s + n, 0);
    const doneRate = totalPlanned ? Math.round((((care.by_status.fait || 0) + (care.by_status.partiel || 0)) / totalPlanned) * 100) : null;

    // ── Indicateurs établissement
    const falls = stats.incidents_by_type.find((t) => t.type === 'chute')?.n || 0;
    const alertsTotal = stats.alerts_by_level.reduce((s, a) => s + a.n, 0);
    const alertsCrit = stats.alerts_by_level.find((a) => a.level === 'critique')?.n || 0;
    const periodText = PERIOD_TEXT[days];
    const careDaysText = days > CARE_MAX_DAYS ? `${CARE_MAX_DAYS} derniers jours` : periodText;

    const kpis = h('div.grid-4.pilot-kpis', null,
      kpi('Résidents accompagnés', num(stats.residents.total, 0), { ic: 'users', sub: `${plural(stats.staff.active, 'professionnel actif', 'professionnels actifs')}`, href: '#/residents' }),
      kpi('GMP', stats.residents.gmp ?? '–', { ic: 'layers', sub: 'GIR moyen pondéré (grille AGGIR)' }),
      kpi('Chutes', num(falls, 0), { ic: 'walk', tone: falls ? 'warning' : 'success', sub: periodText, href: '#/evenements' }),
      kpi('Plaies ouvertes', num(stats.wounds.open, 0), {
        ic: 'bandage', tone: stats.wounds.escarres ? 'danger' : stats.wounds.open ? 'warning' : 'success',
        sub: `dont ${plural(stats.wounds.escarres, 'escarre', 'escarres')}`,
      }),
      kpi('Alertes déclenchées', num(alertsTotal, 0), { ic: 'bell', tone: alertsCrit ? 'danger' : '', sub: `dont ${plural(alertsCrit, 'critique', 'critiques')} · ${periodText}`, href: '#/alertes' }),
      kpi('Traçabilité des soins', traceRate === null ? '–' : `${traceRate} %`, {
        ic: 'clipboard-check', tone: rateTone(traceRate),
        sub: planned ? `${num(traced, 0)} / ${num(planned, 0)} soins tracés${doneRate !== null ? ` · ${doneRate} % réalisés` : ''}` : 'Aucun soin planifié',
      }),
      kpi('Lecture des protocoles', stats.protocols.rate === null ? '–' : `${stats.protocols.rate} %`, {
        ic: 'book', tone: rateTone(stats.protocols.rate), sub: 'Versions en vigueur lues par l\'équipe', href: '#/protocoles',
      }),
      kpi('Score moyen aux quiz', stats.quiz.avg_pct === null ? '–' : `${stats.quiz.avg_pct} %`, {
        ic: 'award', tone: stats.quiz.avg_pct === null ? '' : stats.quiz.avg_pct >= 80 ? 'success' : stats.quiz.avg_pct >= 50 ? 'warning' : 'danger',
        sub: `${plural(stats.quiz.attempts, 'quiz réalisé', 'quiz réalisés')}`, href: '#/formation',
      }));

    // ── Soins par jour
    const careBars = care.days.map((d) => {
      const current = d.date >= careToday;
      return {
        label: ddmm(d.date),
        value: d.rate ?? 0,
        cls: d.rate === null || current ? 'muted' : rateTone(d.rate),
        title: `${longDate(d.date)} : ${d.done}/${d.planned} soins tracés${d.rate !== null ? ` (${d.rate} %)` : ''}${current ? ' — journée en cours' : ''}`,
      };
    });
    const careChart = card('Traçabilité des soins par jour', 'clipboard-check',
      barChart(careBars, { max: 100, unit: '%', label: 'Pourcentage de soins tracés par jour', target: 90 }),
      {
        sub: `${careDaysText}${sector ? ` · ${sectorName(sector)}` : ''}`,
        legend: legendItems([['var(--success)', '≥ 90 %'], ['var(--warning)', '70 à 89 %'], ['var(--danger)', '< 70 %'], ['var(--border-strong)', 'Journée en cours / sans soin'], ['var(--danger)', 'Objectif 90 % (pointillés)']]),
        cls: 'span-all',
      });

    // ── Soins par catégorie et par statut
    const cats = Object.entries(care.by_category)
      .map(([k, v]) => ({ key: k, label: meta.care_categories?.[k]?.label || k, planned: v.planned, done: v.done, rate: v.planned ? Math.round((v.done / v.planned) * 100) : 0 }))
      .sort((a, b) => b.planned - a.planned);
    const catChart = card('Traçabilité par catégorie de soin', 'layers',
      cats.length
        ? hBars(cats.map((c) => ({ label: c.label, value: c.rate, color: rateColor(c.rate) })), { max: 100, format: (v) => `${v} %` })
        : h('div.empty.small', null, 'Aucun soin planifié'),
      { sub: careDaysText });
    const statusItems = Object.entries(meta.care_status || {}).map(([k, lbl]) => ({ label: lbl, value: care.by_status[k] || 0, color: CARE_STATUS_COLORS[k] }));
    statusItems.push({ label: 'Non tracé', value: Math.max(0, totalPlanned - statusTotal), color: CARE_STATUS_COLORS.non_trace });
    const statusChart = card('Soins par statut', 'check-circle',
      totalPlanned ? hBars(statusItems, { max: totalPlanned, format: (v) => `${num(v, 0)} (${Math.round((v / totalPlanned) * 100)} %)` }) : h('div.empty.small', null, 'Aucun soin planifié'),
      { sub: `${careDaysText} · journée en cours incluse` });

    // ── Répartition GIR
    const gir = stats.residents.gir || {};
    const girTotal = Object.values(gir).reduce((s, n) => s + n, 0);
    const girChart = card('Répartition par GIR', 'users',
      girTotal
        ? [hBars([1, 2, 3, 4, 5, 6].map((g) => ({ label: `GIR ${g}`, value: gir[g] || 0, color: g <= 2 ? 'var(--danger)' : g <= 4 ? 'var(--warning)' : 'var(--success)' })),
          { format: (v) => `${v} (${Math.round((v / girTotal) * 100)} %)` }),
        h('p.tiny.muted.mt-s', null, 'GIR 1-2 : dépendance totale ou sévère · GIR 3-4 : dépendance partielle · GIR 5-6 : autonomie relative.')]
        : h('div.empty.small', null, 'GIR non renseignés'),
      { sub: `${girTotal} résident(s) évalué(s) sur ${stats.residents.total}` });

    // ── Chutes par semaine (semaines sans chute incluses)
    const sinceDay = addDays(today(), -days + 1);
    const fallsMap = new Map(stats.falls_by_week.map((w) => [w.week, w.n]));
    const weeks = [];
    for (let d = sinceDay; d <= today(); d = addDays(d, 1)) {
      const key = sqliteWeek(d);
      if (!weeks.length || weeks[weeks.length - 1].key !== key) weeks.push({ key, first: d });
    }
    const fallsChart = card('Chutes par semaine', 'walk',
      falls ? barChart(weeks.map((w) => {
        const n = fallsMap.get(w.key) || 0;
        return { label: `sem. ${ddmm(w.first)}`, value: n, cls: n >= 3 ? 'danger' : n ? 'warning' : 'muted', title: `Semaine du ${frDate(w.first)} : ${plural(n, 'chute', 'chutes')}` };
      }), { showValues: weeks.length <= 16, max: intMax(weeks.map((w) => fallsMap.get(w.key) || 0)), height: 170, label: 'Nombre de chutes par semaine' })
        : h('div.empty.small', null, icon('check-circle'), h('div', null, 'Aucune chute déclarée sur la période')),
      { sub: `${periodText} · ${plural(falls, 'chute', 'chutes')}`, cls: 'span-all' });

    // ── Événements indésirables par type
    const incidentsChart = card('Événements indésirables par type', 'flag',
      stats.incidents_by_type.length
        ? hBars(stats.incidents_by_type.map((t) => ({ label: meta.incident_types?.[t.type] || t.type, value: t.n })))
        : h('div.empty.small', null, 'Aucun événement déclaré'),
      { sub: periodText });

    // ── Alertes par règle (les alertes liées à un événement / une plaie sont regroupées)
    const rules = new Map();
    for (const r of stats.alerts_by_rule) {
      const lbl = ruleLabel(r.rule);
      rules.set(lbl, (rules.get(lbl) || 0) + r.n);
    }
    const levelColors = { critique: 'var(--danger)', attention: 'var(--warning)', info: 'var(--info)' };
    const alertsChart = card('Alertes par motif', 'bell',
      rules.size
        ? [hBars([...rules.entries()].sort((a, b) => b[1] - a[1]).map(([lbl, value]) => ({ label: lbl, value }))),
          h('div.chart-legend.mt-s', null, stats.alerts_by_level.map((a) => h('span', null, h('span.dot', { style: { background: levelColors[a.level] || 'var(--text-3)' } }),
            `${label('alert_levels', a.level)} : ${a.n}`)))]
        : h('div.empty.small', null, 'Aucune alerte sur la période'),
      { sub: `${periodText} · 12 motifs les plus fréquents` });

    // ── Transmissions par jour (jours sans transmission inclus)
    const trMap = new Map(stats.transmissions_by_day.map((t) => [t.day, t.n]));
    const trItems = [];
    const sinceUtc = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
    const todayUtc = new Date().toISOString().slice(0, 10);
    for (let d = sinceUtc; d <= todayUtc; d = addDays(d, 1)) {
      const n = trMap.get(d) || 0;
      trItems.push({ label: ddmm(d), value: n, title: `${longDate(d)} : ${plural(n, 'transmission', 'transmissions')}` });
    }
    const trTotal = stats.transmissions_by_day.reduce((s, t) => s + t.n, 0);
    const trChart = card('Transmissions écrites par jour', 'file-text',
      trTotal ? barChart(trItems, { max: intMax(trItems.map((t) => t.value)), label: 'Nombre de transmissions par jour' }) : h('div.empty.small', null, 'Aucune transmission'),
      { sub: `${periodText} · ${num(trTotal, 0)} au total · ${num(trTotal / Math.max(1, trItems.length), 1)} / jour`, cls: 'span-all' });

    // ── Observations par type
    const obsChart = card('Surveillances saisies par type', 'activity',
      stats.observations_by_type.length
        ? hBars(stats.observations_by_type.map((o) => ({ label: meta.observation_types?.[o.type]?.label || o.type, value: o.n })))
        : h('div.empty.small', null, 'Aucune observation'),
      { sub: periodText });

    return h('div.stack.gap-m', null,
      kpis,
      h('div.grid-2.pilot-charts', null, careChart, catChart, statusChart, girChart, incidentsChart, alertsChart, obsChart, fallsChart, trChart),
      exportsCard(),
      h('p.tiny.muted', null,
        'Les indicateurs « établissement » (résidents, GIR, chutes, alertes, transmissions, protocoles, quiz) portent sur l\'ensemble des secteurs ; '
        + 'la traçabilité des soins et l\'export des soins suivent le secteur sélectionné. Données calculées le ',
        longDate(today()), '.'));
  }

  function exportsCard() {
    if (!can('exports')) return null;
    const from = addDays(today(), -days + 1);
    const to = today();
    const dl = (path, params) => (e) => withLoading(e.currentTarget, async () => {
      await api.download(path, params);
      ok('Export téléchargé');
    });
    return card('Exports (CSV compatibles Excel)', 'download', h('div.stack', null,
      h('div.row.wrap.gap-s', null,
        h('button.btn', { onClick: dl('/exports/transmissions.csv', { from, to }) }, icon('file-text'), 'Transmissions'),
        h('button.btn', { onClick: dl('/exports/incidents.csv', { from, to }) }, icon('flag'), 'Événements indésirables'),
        h('button.btn', { onClick: dl('/exports/care.csv', { from, to, sector }) }, icon('clipboard-check'), `Soins tracés${sector ? ` · ${sectorName(sector)}` : ''}`),
        h('a.btn.btn-ghost', { href: '#/imprimer/releve' }, icon('printer'), 'Fiche de relève imprimable'),
        can('audit.view') ? h('a.btn.btn-ghost', { href: '#/admin/audit?action=export' }, icon('shield'), 'Exports déjà réalisés') : null),
      h('div.callout.callout-warning', null, icon('lock'),
        h('div.small', null, `Période exportée : du ${frDate(from)} au ${frDate(to)}. `,
          'Ces fichiers contiennent des données de santé : chaque export est tracé dans le journal d\'audit. '
          + 'Enregistrez-les uniquement sur un poste sécurisé de l\'établissement et supprimez-les après usage.'))),
    { sub: PERIOD_TEXT[days] });
  }

  load();
  return h('div.page', null,
    pageHeader('Pilotage', 'Indicateurs qualité, activité et prévention des risques'),
    controls,
    body);
}
