// Transmissions ciblées : lecture (non lues d'abord), recherche, filtres, rédaction.
import { h, icon, mount, debounce } from '../core/dom.js';
import { state, can, setSector } from '../core/store.js';
import { api } from '../core/api.js';
import { select, empty, errorBox, ok, withLoading, tabs, sectorSelect, count } from '../core/ui.js';
import { today, addDays, dayLabel, isoDay } from '../core/format.js';
import { setQuery } from '../core/router.js';
import { refreshBadges } from '../core/realtime.js';
import { transmissionItem } from '../components/transmission-item.js';
import { openTransmissionForm } from '../components/transmission-form.js';

const PAGE = 60;

export default async function transmissions(ctx) {
  ctx.setTitle('Transmissions');
  const root = h('div.page.transmissions-page');
  const f = {
    view: ctx.query.unread === '1' ? 'unread' : ctx.query.view || (ctx.query.date ? 'day' : 'recent'),
    date: ctx.query.date || today(),
    category: ctx.query.category || '',
    priority: ctx.query.priority || '',
    q: ctx.query.q || '',
    general: ctx.query.general === '1',
  };
  let items = [];
  let hasMore = false;

  const listEl = h('div.stack.gap-s');
  const moreEl = h('div.center.mt-m');
  const tabsEl = h('div');
  const dayNav = h('div');

  function params(extra = {}) {
    const p = {
      sector: state.sector || '',
      category: f.category,
      priority: f.priority,
      q: f.q,
      general: f.general ? '1' : '',
      limit: PAGE,
      ...extra,
    };
    if (f.view === 'unread') p.unread = '1';
    if (f.view === 'day') p.date = f.date;
    if (f.view === 'recent' && f.q) p.since = new Date(Date.now() - 30 * 86400000).toISOString(); // recherche sur 30 jours
    return p;
  }

  async function load() {
    mount(listEl, h('div.page-loading', null, h('div.spinner')));
    mount(moreEl);
    try {
      items = await api.get('/transmissions', params());
      if (!ctx.isActive()) return;
      hasMore = items.length >= PAGE;
      renderList();
    } catch (err) {
      mount(listEl, errorBox(err, load));
    }
  }

  async function loadMore(btn) {
    await withLoading(btn, async () => {
      const next = await api.get('/transmissions', params({ before: items[items.length - 1].id }));
      items = items.concat(next);
      hasMore = next.length >= PAGE;
      renderList();
    });
  }

  function renderList() {
    if (!items.length) {
      const msg = f.view === 'unread'
        ? empty('check-circle', 'Vous êtes à jour', 'Aucune transmission non lue sur les 3 derniers jours.')
        : empty('inbox', 'Aucune transmission', f.q ? 'Aucun résultat pour cette recherche.' : 'Aucune transmission pour ces critères.');
      mount(listEl, msg);
      mount(moreEl);
      return;
    }
    // Regroupement par jour
    const groups = new Map();
    for (const t of items) {
      const d = isoDay(t.created_at);
      if (!groups.has(d)) groups.set(d, []);
      groups.get(d).push(t);
    }
    const onChange = (kind) => {
      // Une transmission lue reste affichée (marquée lue) pour ne pas faire sauter la liste
      if (kind === 'read') refreshBadges();
      if (kind === 'edit' || kind === 'delete') load();
    };
    mount(listEl, [...groups.entries()].map(([d, list]) => h('section.stack.gap-s', null,
      h('h2.day-title', null, dayLabel(d), h('span.muted.small', null, ` · ${list.length}`)),
      list.map((t) => transmissionItem(t, { onChange })))));
    mount(moreEl, hasMore ? h('button.btn', { onClick: (e) => loadMore(e.currentTarget) }, 'Afficher plus') : null);
  }

  function renderTabs() {
    const unread = state.badges?.transmissions || 0;
    mount(tabsEl, tabs([
      ['unread', 'À lire', count(unread)],
      ['recent', '3 derniers jours'],
      ['day', 'Par jour'],
    ], f.view, (v) => {
      f.view = v;
      setQuery({ view: v === 'recent' ? null : v, unread: null, date: v === 'day' ? f.date : null });
      renderDayNav();
      load();
    }));
  }

  function renderDayNav() {
    if (f.view !== 'day') { mount(dayNav); return; }
    const input = h('input.input', { type: 'date', value: f.date, max: today(), onChange: (e) => { if (e.target.value) setDate(e.target.value); } });
    mount(dayNav, h('div.row.gap-s.mb-m.wrap', null,
      h('button.btn.btn-icon', { attrs: { 'aria-label': 'Jour précédent' }, onClick: () => setDate(addDays(f.date, -1)) }, icon('chevron-left')),
      input,
      h('button.btn.btn-icon', { disabled: f.date >= today(), attrs: { 'aria-label': 'Jour suivant' }, onClick: () => setDate(addDays(f.date, 1)) }, icon('chevron-right')),
      h('span.strong', null, dayLabel(f.date)),
      h('span.spacer'),
      h('a.btn.btn-sm', { href: `#/imprimer/releve?date=${f.date}` }, icon('printer', 'icon-sm'), 'Fiche de relève')));
  }

  function setDate(d) {
    f.date = d;
    setQuery({ date: d });
    renderDayNav();
    load();
  }

  async function markAllRead(btn) {
    await withLoading(btn, async () => {
      const res = await api.post('/transmissions/read-all', {});
      ok(res.marked ? `${res.marked} transmission(s) marquée(s) comme lue(s).` : 'Tout était déjà lu.');
      refreshBadges();
      await load();
    });
  }

  const search = h('input.input', {
    type: 'search', placeholder: 'Rechercher (cible, texte)…', value: f.q, attrs: { 'aria-label': 'Rechercher' },
    onInput: debounce((e) => { f.q = e.target.value.trim(); setQuery({ q: f.q || null }); load(); }, 350),
  });
  const catSel = select(state.meta.transmission_categories, f.category, { placeholder: 'Toutes catégories', attrs: { 'aria-label': 'Catégorie' } });
  catSel.addEventListener('change', () => { f.category = catSel.value; setQuery({ category: f.category || null }); load(); });
  const prioSel = select(state.meta.priorities, f.priority, { placeholder: 'Toutes priorités', attrs: { 'aria-label': 'Priorité' } });
  prioSel.addEventListener('change', () => { f.priority = prioSel.value; setQuery({ priority: f.priority || null }); load(); });
  const generalChip = h('button.chip', {
    class: { active: f.general },
    onClick: () => { f.general = !f.general; generalChip.classList.toggle('active', f.general); setQuery({ general: f.general ? '1' : null }); load(); },
  }, icon('users', 'icon-sm'), 'Générales');

  mount(root,
    h('div.page-header', null,
      h('div', null, h('h1.page-title', null, 'Transmissions'), h('div.page-subtitle', null, 'Transmissions ciblées : Données – Actions – Résultats')),
      h('div.page-actions', null,
        h('button.btn', { onClick: (e) => markAllRead(e.currentTarget) }, icon('check', 'icon-sm'), h('span.hide-mobile', null, 'Tout marquer comme lu'), h('span.only-mobile', null, 'Tout lu')),
        can('transmissions.write') ? h('button.btn.btn-primary', { onClick: () => openTransmissionForm({ onSaved: load }) }, icon('plus'), 'Nouvelle transmission') : null)),
    tabsEl,
    h('div.filters.mt-m', null,
      sectorSelect(state.sector, (v) => setSector(v)),
      catSel, prioSel, generalChip,
      h('div.grow', null, search)),
    dayNav,
    listEl,
    moreEl);

  renderTabs();
  renderDayNav();
  ctx.on('sector', load);
  ctx.on('badges', renderTabs);
  let pendingRt = false;
  ctx.on('rt:transmission', debounce(() => {
    // Ne recharge pas brutalement si l'utilisateur a chargé plusieurs pages
    if (items.length <= PAGE) load(); else if (!pendingRt) { pendingRt = true; ok('Nouvelles transmissions disponibles.'); }
  }, 800));
  await load();
  return root;
}

