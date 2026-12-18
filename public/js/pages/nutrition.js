// Nutrition : pesées du mois, repérage de la dénutrition (critères HAS 2021) et repères pour l'équipe.
import { h, icon, mount } from '../core/dom.js';
import { state, can, setSector } from '../core/store.js';
import { api } from '../core/api.js';
import { setQuery } from '../core/router.js';
import { tabs, empty, errorBox, sectorSelect, kpi, roomBadge, badge, segmented, progress } from '../core/ui.js';
import { residentName, date, plural, longDate, today } from '../core/format.js';
import {
  kg, signedPct, changeTone, screeningBadges, weighInput, criteriaPanel, openAssessmentForm, canAssess,
} from '../components/nutrition.js';

const VIEWS = [['pesees', 'Pesées du mois'], ['reperage', 'Repérage'], ['reperes', 'Repères HAS']];
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const monthLabel = (ym) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

export default async function nutritionPage(ctx) {
  let view = VIEWS.some(([k]) => k === ctx.query.vue) ? ctx.query.vue : 'pesees';
  let filter = ctx.query.filtre === 'tous' ? 'tous' : 'a_peser';
  let data = null;

  const kpis = h('div.grid-4.mb-m.nutri-kpis');
  const body = h('div.stack.gap-s', { attrs: { 'aria-live': 'polite' } });

  async function load() {
    try {
      data = await api.get('/nutrition', { sector: state.sector || '' });
      if (!ctx.isActive()) return;
      render();
    } catch (err) {
      mount(body, errorBox(err, load));
    }
  }

  function render() {
    const k = data.kpis;
    mount(kpis,
      kpi(`Pesés en ${MONTHS[Number(data.month.slice(5, 7)) - 1]}`, `${k.weighed_this_month}/${k.residents}`, {
        sub: k.due ? `${plural(k.due, 'pesée', 'pesées')} à faire` : 'toutes les pesées sont faites', ic: 'check-circle', tone: k.due ? '' : 'success',
      }),
      kpi('Perte de poids', String(k.weight_loss), { sub: '≥ 5 % en 1 mois ou ≥ 10 % en 6 mois', ic: 'activity', tone: k.weight_loss ? 'warning' : 'success' }),
      kpi('Critères HAS réunis', String(k.criteria), { sub: k.severe ? `dont ${k.severe} avec critère de sévérité` : 'aide au repérage', ic: 'alert', tone: k.criteria ? 'danger' : 'success' }),
      kpi('Apports réduits', String(k.low_intake), { sub: 'repas principaux (7 ou 14 jours)', ic: 'utensils', tone: k.low_intake ? 'warning' : 'success' }));
    if (view === 'pesees') renderWeighing();
    else if (view === 'reperage') renderScreening();
    else renderGuide();
  }

  // ── Pesées du mois ──
  function renderWeighing() {
    const all = data.residents.filter((x) => x.resident.status === 'present');
    const due = all.filter((x) => x.weighing.due);
    const list = filter === 'a_peser' ? due : all;
    const seg = segmented([['a_peser', `À peser (${due.length})`], ['tous', `Tous (${all.length})`]], filter, (v) => {
      filter = v || 'a_peser';
      setQuery({ filtre: filter === 'tous' ? 'tous' : null });
      renderWeighing();
    });
    const k = data.kpis;
    const head = h('div.card.card-body.weigh-head', null,
      h('div.row.wrap.gap-m', null,
        h('div.grow', null,
          h('div.strong', null, `Pesées de ${monthLabel(data.month)}`),
          progress(k.weighed_this_month, k.residents, k.due ? '' : 'success', 'Pesées du mois'),
          h('div.small.muted.mt-s', null, `${k.weighed_this_month} résident(s) pesé(s) sur ${k.residents}`,
            k.weekly ? ` · ${plural(k.weekly, 'pesée hebdomadaire', 'pesées hebdomadaires')} (perte de poids, apports réduits ou dénutrition)` : '')),
        seg),
      h('details.small.weigh-tips', null,
        h('summary', null, icon('info', 'icon-sm'), 'Bien peser'),
        h('ul', null,
          h('li', null, 'Toujours la même balance (ou le même fauteuil-balance), étalonnée.'),
          h('li', null, 'Le matin de préférence, avant le petit-déjeuner et après le passage aux toilettes, en vêtements légers.'),
          h('li', null, 'Au moins une fois par mois, et chaque semaine en cas de perte de poids, de baisse de l\'appétit ou d\'événement (infection, hospitalisation).'),
          h('li', null, 'Un écart important avec la pesée précédente ? Repeser avant d\'enregistrer, puis prévenir l\'infirmier(e).'))));

    if (!list.length) {
      mount(body, head, empty('check-circle', 'Toutes les pesées sont à jour', 'Chaque résident a été pesé selon sa fréquence de suivi.',
        h('button.btn', { onClick: () => { filter = 'tous'; setQuery({ filtre: 'tous' }); renderWeighing(); } }, 'Voir tous les résidents')));
      return;
    }
    const canWeigh = can('observations.write');
    mount(body, head, h('div.card', null, h('ul.weigh-list', null, list.map((x) => weighRow(x, canWeigh)))));
  }

  function weighRow(x, canWeigh) {
    const r = x.resident;
    const w = x.weight;
    const last = w.last;
    const lastEl = last
      ? h('div.weigh-last', null,
        h('span.strong.tabular', null, kg(last.value)),
        h('span.small.muted', null, ` le ${date(last.date)}`),
        w.change1m_pct !== null && w.change1m_pct !== undefined
          ? h(`span.small.weigh-change${changeTone(w.change1m_pct) ? `.${changeTone(w.change1m_pct)}` : ''}`, null, ` · ${signedPct(w.change1m_pct)} en 1 mois`) : null)
      : h('div.small.muted', null, 'Jamais pesé(e)');
    const status = x.weighing.due
      ? badge(x.weighing.frequency === 'hebdomadaire' ? 'Pesée de la semaine à faire' : 'À peser ce mois-ci', 'warning')
      : badge(x.weighing.frequency === 'hebdomadaire' ? `Pesé(e) il y a ${plural(x.weighing.days_since, 'jour', 'jours')}` : 'Pesé(e) ce mois-ci', 'success', 'check');
    return h('li.weigh-row', null,
      roomBadge(r.room),
      h('div.weigh-who', null,
        h('a.strong', { href: `#/residents/${r.id}?tab=nutrition` }, residentName(r)),
        lastEl,
        h('div.row.wrap.gap-xs', null, status, x.weighing.frequency === 'hebdomadaire' ? badge('Hebdomadaire', 'info', 'repeat') : null)),
      canWeigh && r.status === 'present' ? weighInput({ resident: r, last, onSaved: () => load() }) : null);
  }

  // ── Repérage ──
  function renderScreening() {
    const rank = (x) => (x.screening === 'criteres_reunis' ? (x.severe ? 4 : 3) : x.screening === 'a_surveiller' ? 2 : x.missing.includes('taille') ? 1 : 0);
    const list = data.residents.filter((x) => x.resident.status === 'present' && rank(x) > 0).sort((a, b) => rank(b) - rank(a));
    if (!list.length) {
      mount(body, empty('smile', 'Aucun signe d\'alerte nutritionnel', 'Aucun critère de dénutrition n\'est présent d\'après les pesées et les repas tracés.', null, { tone: 'success' }));
      return;
    }
    mount(body, list.map((x) => screeningCard(x)));
  }

  function screeningCard(x) {
    const r = x.resident;
    const w = x.weight;
    const facts = [
      ['Poids', w.last ? kg(w.last.value) : '—', '', w.last ? `le ${date(w.last.date)}` : null],
      ['IMC', x.bmi !== null ? `${String(x.bmi).replace('.', ',')} kg/m²` : r.height_cm ? '—' : 'taille à renseigner'],
      ['1 mois', signedPct(w.change1m_pct), changeTone(w.change1m_pct)],
      ['6 mois', signedPct(w.change6m_pct), changeTone(w.change6m_pct, 10)],
      ['Repas 7 j', x.intake.avg7 !== null ? `${x.intake.avg7} %` : '—', x.intake.avg7 !== null && x.intake.avg7 <= 50 ? 'danger' : x.intake.avg7 !== null && x.intake.avg7 < 75 ? 'warning' : ''],
      ['Repas 14 j', x.intake.avg14 !== null ? `${x.intake.avg14} %` : '—', x.intake.avg14 !== null && x.intake.avg14 < 75 ? 'warning' : ''],
    ];
    const needsAssessment = x.screening === 'criteres_reunis' && !x.assessment_current;
    return h(`section.card.nutri-card${x.screening === 'criteres_reunis' ? '.alert' : x.screening === 'a_surveiller' ? '.watch' : ''}`, null,
      h('div.card-body.stack.gap-s', null,
        h('div.row.wrap.gap-s', null,
          roomBadge(r.room),
          h('h2.nutri-name', null, h('a.strong', { href: `#/residents/${r.id}?tab=nutrition` }, residentName(r))),
          x.age ? h('span.small.muted', null, `${x.age} ans`) : null,
          h('span.spacer'),
          screeningBadges(x, { compact: true })),
        h('dl.nutri-facts', null, facts.map(([k, v, tone, sub]) => h('div', null, h('dt', null, k),
          h(`dd${tone ? `.${tone}` : ''}`, null, v, sub ? h('span.nutri-fact-sub', null, sub) : null)))),
        x.screening === 'rien' && x.missing.includes('taille')
          ? h('div.small.muted', null, icon('info', 'icon-sm'), ' Taille non renseignée : l\'IMC ne peut pas être calculé (mesure à la toise, ou estimation par la hauteur talon-genou dans la fiche du résident).')
          : h('details.nutri-details', { open: x.screening === 'criteres_reunis' }, h('summary', null, 'Détail des critères'), criteriaPanel(x)),
        needsAssessment ? h('div.callout.callout-warning.small', null, icon('clipboard-check'), h('div', null, h('strong', null, 'Bilan nutritionnel à réaliser. '),
          'Compléter les critères cliniques (sarcopénie, pathologie, albuminémie) et consigner la conclusion du médecin.')) : null,
        h('div.row.wrap.gap-s', null,
          canAssess() ? h('button.btn.btn-sm', { class: { 'btn-primary': needsAssessment }, onClick: () => openAssessmentForm(x, { onSaved: load }) }, icon('clipboard-check', 'icon-sm'), 'Bilan nutritionnel') : null,
          h('a.btn.btn-sm.btn-ghost', { href: `#/residents/${r.id}?tab=nutrition` }, icon('chart', 'icon-sm'), 'Courbe de poids et repas'))));
  }

  // ── Repères HAS ──
  function renderGuide() {
    const row = (a, b, c) => h('tr', null, h('td', null, a), h('td', null, b), h('td', null, c));
    mount(body,
      h('section.card', null, h('div.card-header', null, h('h2.card-title', null, icon('book', 'icon-sm'), 'Diagnostic de la dénutrition (HAS, novembre 2021)')),
        h('div.card-body.stack', null,
          h('p', null, 'Chez la personne de 70 ans et plus, le diagnostic repose sur ', h('strong', null, 'au moins 1 critère phénotypique et au moins 1 critère étiologique'), '. La sévérité est ensuite évaluée (1 critère suffit).'),
          h('div.table-wrap', { attrs: { tabindex: '0', role: 'region', 'aria-label': 'Critères de dénutrition' } },
            h('table.table.nutri-table', null,
              h('thead', null, h('tr', null, h('th', null, 'Critères phénotypiques'), h('th', null, 'Critères étiologiques'), h('th', null, 'Dénutrition sévère'))),
              h('tbody', null,
                row('Perte de poids ≥ 5 % en 1 mois, ou ≥ 10 % en 6 mois, ou ≥ 10 % par rapport au poids habituel avant la maladie',
                  'Prise alimentaire réduite d\'au moins 50 % pendant plus d\'1 semaine, ou toute réduction pendant plus de 2 semaines',
                  'Perte de poids ≥ 10 % en 1 mois, ou ≥ 15 % en 6 mois, ou ≥ 15 % du poids habituel'),
                row('IMC < 22 kg/m²', 'Absorption réduite (malabsorption, maldigestion)', 'IMC < 20 kg/m²'),
                row('Sarcopénie confirmée : force réduite (préhension < 16 kg femme / < 27 kg homme, ou 5 levers de chaise > 15 s) et masse musculaire réduite',
                  'Situation pathologique, avec ou sans syndrome inflammatoire : aiguë, chronique ou maligne évolutive',
                  'Albuminémie ≤ 30 g/L (immunonéphélémétrie ou immunoturbidimétrie)')))),
          h('ul.small', null,
            h('li', null, 'Une personne en situation d\'obésité (IMC ≥ 30) peut être dénutrie : l\'IMC n\'est alors pas un critère, mais la perte de poids et la sarcopénie le restent.'),
            h('li', null, 'L\'albuminémie n\'est pas un critère de diagnostic, seulement de sévérité.'),
            h('li', null, 'Si le critère étiologique disparaît (reprise de l\'alimentation), le diagnostic persiste tant que le critère phénotypique persiste.'),
            h('li', null, 'Taille : mesurée à la toise. Si la personne ne tient pas debout, l\'estimer par la hauteur talon-genou (formule de Chumlea, proposée dans la fiche du résident).')))),
      h('section.card', null, h('div.card-header', null, h('h2.card-title', null, icon('scale', 'icon-sm'), 'Surveillance en EHPAD')),
        h('div.card-body', null, h('ul', null,
          h('li', null, 'Poids à l\'entrée, puis ', h('strong', null, 'au moins une fois par mois'), ', et à la sortie.'),
          h('li', null, h('strong', null, 'Au moins une fois par semaine'), ' (poids, appétit, consommations) en cas d\'événement intercurrent (infection, chirurgie…) ou de baisse de l\'appétit ou des apports.'),
          h('li', null, 'Toujours sur le même dispositif de pesée. Surveiller aussi l\'état bucco-dentaire, la mastication et la déglutition.'),
          h('li', null, 'Dans AideSoin : le pourcentage de chaque repas, saisi en surveillance, alimente le suivi des apports ; chaque pesée met à jour la courbe et les critères.')))),
      h('p.tiny.muted', null, 'Source : Haute Autorité de santé, « Diagnostic de la dénutrition chez la personne de 70 ans et plus », recommandation de bonne pratique, novembre 2021. ',
        'Le repère « moyenne des repas < 75 % sur 14 jours » pour une réduction prolongée des apports est propre à l\'application.'));
  }

  const viewTabs = tabs(VIEWS, view, (k) => { view = k; setQuery({ vue: k === 'pesees' ? null : k }); render(); });

  ctx.setTitle('Nutrition');
  ctx.on('sector', load);
  let t;
  const later = () => { clearTimeout(t); t = setTimeout(load, 500); };
  ctx.on('rt:observation', later);
  ctx.on('rt:nutrition', later);
  ctx.on('rt:resident', later);
  ctx.onCleanup(() => clearTimeout(t));

  const root = h('div.page.nutrition-page', null,
    h('div.page-header', null,
      h('div', null,
        h('h1.page-title', null, 'Nutrition'),
        h('div.page-subtitle', null, `Pesées et repérage de la dénutrition — ${longDate(today())}`)),
      h('div.page-actions', null, sectorSelect(state.sector, (v) => setSector(v)))),
    kpis,
    viewTabs,
    body);
  body.append(h('div.page-loading', null, h('div.spinner')));
  await load();
  return root;
}
