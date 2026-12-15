// Liste des résidents : recherche, filtre par secteur, statut et risques.
import { h, icon, mount, debounce } from '../core/dom.js';
import { state, can, setSector } from '../core/store.js';
import { api } from '../core/api.js';
import { pageHeader, sectorSelect, roomBadge, riskBadges, badge, empty, errorBox, spinner, segmented } from '../core/ui.js';
import { navigate, setQuery } from '../core/router.js';
import { plural } from '../core/format.js';
import { openResidentForm } from '../components/resident-form.js';

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const QUICK_FILTERS = [
  ['alertes', 'Avec alertes', 'alert', (r) => r.alerts_count > 0],
  ['transmissions', 'Transmissions non lues', 'message', (r) => r.unread_transmissions > 0],
  ['chute', 'Risque de chute', 'walk', (r) => r.fall_risk >= 1],
  ['fausse_route', 'Fausse route', 'alert', (r) => r.swallowing_risk >= 1],
  ['escarre', 'Risque d\'escarre / plaie', 'bandage', (r) => r.pressure_risk >= 1 || r.open_wounds > 0],
  ['fugue', 'Fugue / déambulation', 'move', (r) => r.wandering_risk >= 1],
];

const SORTS = [['chambre', 'Chambre'], ['nom', 'Nom'], ['alertes', 'Alertes']];

function residentCard(r) {
  const civ = r.sex === 'F' ? 'Mme' : r.sex === 'M' ? 'M.' : '';
  const statusBadge = r.status !== 'present'
    ? badge(state.meta.resident_options.status[r.status] || r.status, r.status === 'hospitalise' ? 'warning' : r.status === 'decede' || r.status === 'sorti' ? 'neutral' : 'info')
    : null;
  const meta = [
    r.age !== null && r.age !== undefined ? `${r.age} ans` : null,
    r.gir ? `GIR ${r.gir}` : null,
    r.texture && r.texture !== 'normale' ? `Texture ${state.meta.resident_options.texture[r.texture]?.toLowerCase()}` : null,
    r.hydration_texture && r.hydration_texture !== 'normale' ? state.meta.resident_options.hydration_texture[r.hydration_texture] : null,
    state.meta.resident_options.mobility[r.mobility] || null,
  ].filter(Boolean);
  const alertTone = r.alert_rank === 2 ? 'danger' : r.alert_rank === 1 ? 'warning' : 'info';
  return h('a.card.card-link.resident-card', {
    href: `#/residents/${r.id}`,
    class: { 'is-inactive': ['sorti', 'decede'].includes(r.status), 'has-critical': r.alert_rank === 2 },
  },
  roomBadge(r.room, 'avatar-lg'),
  h('div.resident-card-main', null,
    h('div.resident-name', null, civ ? `${civ} ` : '', h('span.last', null, r.last_name), ` ${r.first_name}`),
    h('div.small.muted', null, meta.join(' · ')),
    h('div.row.wrap.gap-xs.mt-s', null,
      statusBadge,
      r.allergies ? badge('Allergies', 'danger', 'alert') : null,
      riskBadges(r)),
    !state.sector && r.sector_name ? h('div.tiny.muted.mt-s', null, h('span.dot', { style: { background: r.sector_color || null } }), ' ', r.sector_name) : null),
  h('div.resident-card-flags', null,
    r.alerts_count ? badge(String(r.alerts_count), alertTone, 'bell') : null,
    r.unread_transmissions ? badge(String(r.unread_transmissions), 'primary', 'message') : null,
    r.open_wounds ? badge(String(r.open_wounds), 'warning', 'bandage') : null,
    icon('chevron-right', 'muted')));
}

export default async function residentsPage(ctx) {
  let search = ctx.query.q || '';
  let includeInactive = ctx.query.tous === '1' && can('residents.edit');
  let quick = ctx.query.filtre || null;
  let sort = ctx.query.tri || 'chambre';
  let list = [];
  let loadId = 0;

  const listEl = h('div.residents-list');
  const summaryEl = h('div.small.muted');

  const render = () => {
    const terms = norm(search).split(/\s+/).filter(Boolean);
    let rows = list.filter((r) => {
      if (!terms.length) return true;
      const hay = norm(`${r.last_name} ${r.first_name} ${r.birth_name || ''} ${r.room || ''} ch${r.room || ''}`);
      return terms.every((t) => hay.includes(t));
    });
    const qf = QUICK_FILTERS.find((f) => f[0] === quick);
    if (qf) rows = rows.filter(qf[3]);
    if (sort === 'nom') rows = [...rows].sort((a, b) => a.last_name.localeCompare(b.last_name, 'fr') || a.first_name.localeCompare(b.first_name, 'fr'));
    if (sort === 'alertes') rows = [...rows].sort((a, b) => (b.alert_rank ?? -1) - (a.alert_rank ?? -1) || b.alerts_count - a.alerts_count || String(a.room).localeCompare(String(b.room), 'fr', { numeric: true }));

    const present = list.filter((r) => r.status === 'present').length;
    const hosp = list.filter((r) => r.status === 'hospitalise').length;
    const withAlerts = list.filter((r) => r.alerts_count > 0).length;
    mount(summaryEl,
      plural(present, 'résident présent', 'résidents présents'),
      hosp ? ` · ${plural(hosp, 'hospitalisé(e)', 'hospitalisé(e)s')}` : '',
      withAlerts ? ` · ${withAlerts} avec alerte en cours` : '',
      rows.length !== list.length ? ` · ${plural(rows.length, 'résultat affiché', 'résultats affichés')}` : '');

    if (!rows.length) {
      mount(listEl, empty('users', list.length ? 'Aucun résident ne correspond' : 'Aucun résident',
        list.length ? 'Modifiez la recherche ou les filtres.' : 'Aucun résident dans ce secteur.',
        list.length && (search || quick) ? h('button.btn', { onClick: () => { search = ''; quick = null; searchInput.value = ''; renderQuick(); sync(); render(); } }, 'Effacer les filtres') : null));
      return;
    }
    // Regroupement par secteur quand tous les secteurs sont affichés et le tri est par chambre
    if (!state.sector && sort === 'chambre' && state.sectors.length > 1) {
      const groups = new Map();
      for (const r of rows) {
        const k = r.sector_name || 'Sans secteur';
        if (!groups.has(k)) groups.set(k, { color: r.sector_color, rows: [] });
        groups.get(k).rows.push(r);
      }
      mount(listEl, [...groups.entries()].map(([name, g]) => h('section.mb-l', null,
        h('h2.sector-heading', null, h('span.dot', { style: { background: g.color || null } }), name, h('span.muted.small', null, ` · ${g.rows.length}`)),
        h('div.grid.residents-grid', null, g.rows.map(residentCard)))));
    } else {
      mount(listEl, h('div.grid.residents-grid', null, rows.map(residentCard)));
    }
  };

  const sync = () => setQuery({ q: search || null, tous: includeInactive ? '1' : null, filtre: quick, tri: sort === 'chambre' ? null : sort });

  const load = async () => {
    const id = ++loadId;
    if (!list.length) mount(listEl, h('div.page-loading', null, spinner()));
    try {
      const rows = await api.get('/residents', { sector: state.sector || '', include_inactive: includeInactive ? 1 : '' });
      if (id !== loadId || !ctx.isActive()) return;
      list = rows;
      render();
    } catch (err) {
      if (id !== loadId) return;
      mount(listEl, errorBox(err, load));
    }
  };

  const searchInput = h('input.input.grow', {
    type: 'search', value: search, placeholder: 'Rechercher un nom, une chambre…',
    attrs: { 'aria-label': 'Rechercher un résident', enterkeyhint: 'search' },
    onInput: debounce((e) => { search = e.target.value; sync(); render(); }, 150),
  });
  const sectorSel = sectorSelect(state.sector, (v) => { setSector(v); });
  ctx.on('sector', () => { sectorSel.value = state.sector ?? ''; load(); });

  const quickEl = h('div.filters.quick-filters');
  const renderQuick = () => mount(quickEl, QUICK_FILTERS.map(([key, text, ic]) => h('button.chip', {
    type: 'button', class: { active: quick === key }, attrs: { 'aria-pressed': String(quick === key) },
    onClick: () => { quick = quick === key ? null : key; renderQuick(); sync(); render(); },
  }, icon(ic, 'icon-sm'), text)));
  renderQuick();

  const sortSel = segmented(SORTS, sort, (v) => { sort = v || 'chambre'; sync(); render(); });
  const inactiveToggle = can('residents.edit') ? h('label.check', null,
    h('input', { type: 'checkbox', checked: includeInactive, onChange: (e) => { includeInactive = e.target.checked; sync(); load(); } }),
    h('span', null, 'Inclure sortis et décédés')) : null;

  const actions = [];
  if (can('residents.edit')) {
    actions.push(h('a.btn', { href: '#/imprimer/qr', attrs: { 'aria-label': 'Étiquettes QR des chambres', title: 'Étiquettes QR des chambres' } },
      icon('qr'), h('span.btn-label', null, 'Étiquettes QR')));
    actions.push(h('button.btn.btn-primary', {
      attrs: { 'aria-label': 'Nouveau résident' },
      onClick: () => openResidentForm({ onSaved: (r) => navigate(`/residents/${r.id}?tab=fiche`) }),
    }, icon('user-plus'), h('span.btn-label', null, 'Nouveau résident')));
  }

  // Temps réel
  const refresh = debounce(load, 600);
  ctx.on('rt:resident', refresh);
  ctx.on('rt:alert', refresh);
  ctx.on('rt:transmission', refresh);
  ctx.on('rt:wound', refresh);

  load();

  return h('div.page.residents-page', null,
    pageHeader('Résidents', summaryEl, actions),
    h('div.filters', null, searchInput, sectorSel, h('div.row.gap-s.wrap', null, h('span.small.muted', null, 'Tri :'), sortSel), inactiveToggle),
    quickEl,
    listEl);
}
