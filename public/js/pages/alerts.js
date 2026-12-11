// Alertes : automatiques (seuils, règles de surveillance) et signalements manuels.
import { h, icon, mount, debounce } from '../core/dom.js';
import { state, can, setSector } from '../core/store.js';
import { api } from '../core/api.js';
import { modal, field, segmented, withLoading, ok, empty, errorBox, tabs, sectorSelect, residentSelect, kpi, count } from '../core/ui.js';
import { setQuery } from '../core/router.js';
import { refreshBadges } from '../core/realtime.js';
import { alertItem } from '../components/alert-item.js';
import { getResidents } from '../components/residents-cache.js';

const LEVELS = [['', 'Tous niveaux'], ['critique', 'Critiques'], ['attention', 'Attention'], ['info', 'Information']];

async function openAlertForm(onSaved) {
  const residents = await getResidents();
  const resSel = residentSelect(residents, '', { placeholder: '— Alerte générale (sans résident) —' });
  let level = 'attention';
  const levelSel = segmented(state.meta.alert_levels, level, (v) => { level = v; });
  const title = h('input.input', { maxLength: 160, placeholder: 'Ex. : Résident(e) inhabituellement somnolent(e)' });
  const message = h('textarea.textarea', { rows: 3, placeholder: 'Ce que vous avez constaté, ce qui a été fait…' });
  const btn = h('button.btn.btn-danger', { type: 'button' }, icon('bell'), 'Signaler');
  const m = modal({
    title: 'Signaler une alerte',
    body: h('div.stack', null,
      h('div.callout.callout-danger.small', null, icon('alert'), h('div', null, 'En cas d\'urgence vitale, appelez d\'abord le 15 puis prévenez l\'infirmier(e). Cette alerte informe l\'équipe mais ne remplace pas l\'appel.')),
      field('Résident', resSel),
      field('Niveau', levelSel),
      field('Objet', title, { required: true }),
      field('Détails', message)),
    footer: [h('button.btn', { type: 'button', onClick: () => m.close() }, 'Annuler'), btn],
  });
  btn.addEventListener('click', () => withLoading(btn, async () => {
    if (!title.value.trim()) { title.classList.add('invalid'); title.focus(); throw new Error('Indiquez l\'objet de l\'alerte.'); }
    await api.post('/alerts', {
      resident_id: resSel.value ? Number(resSel.value) : null, level, title: title.value.trim(), message: message.value.trim() || null,
    });
    ok('Alerte signalée à l\'équipe.');
    m.close();
    onSaved?.();
  }));
}

export default async function alerts(ctx) {
  ctx.setTitle('Alertes');
  const root = h('div.page.alerts-page');
  const f = { status: ctx.query.status === 'resolue' ? 'resolue' : 'open', level: ctx.query.level || '' };
  let items = [];
  const listEl = h('div.stack.gap-s');
  const kpisEl = h('div.grid-4.mb-m');
  const tabsHost = h('div.mb-m');
  const levelChips = h('div.row.wrap.gap-s');

  async function load() {
    try {
      items = await api.get('/alerts', { status: f.status, sector: state.sector || '', limit: f.status === 'resolue' ? 150 : 300 });
      if (!ctx.isActive()) return;
      render();
    } catch (err) {
      mount(listEl, errorBox(err, load));
    }
  }

  function render() {
    const open = f.status === 'open';
    const by = (lvl) => items.filter((a) => a.level === lvl).length;
    mount(kpisEl, open ? [
      kpi('Critiques', String(by('critique')), { ic: 'alert', tone: by('critique') ? 'danger' : 'success' }),
      kpi('Attention', String(by('attention')), { ic: 'alert', tone: by('attention') ? 'warning' : '' }),
      kpi('Information', String(by('info')), { ic: 'info' }),
      kpi('Non vues', String(items.filter((a) => a.status === 'active').length), { ic: 'eye', sub: 'à prendre en compte' }),
    ] : null);
    kpisEl.hidden = !open;
    mount(levelChips, LEVELS.map(([k, t]) => h('button.chip', {
      class: { active: f.level === k },
      onClick: () => { f.level = k; setQuery({ level: k || null }); render(); },
    }, t, k ? count(by(k)) : null)));
    const list = items.filter((a) => !f.level || a.level === f.level);
    if (!list.length) {
      mount(listEl, empty(open ? 'check-circle' : 'inbox', open ? 'Aucune alerte en cours' : 'Aucune alerte résolue récemment',
        open ? 'Les alertes apparaissent automatiquement lorsqu\'une mesure dépasse un seuil ou qu\'une surveillance manque.' : null));
      return;
    }
    mount(listEl, list.map((a) => alertItem(a, { onChange: () => { load(); refreshBadges(); } })));
  }

  mount(tabsHost, tabs([['open', 'En cours'], ['resolue', 'Résolues']], f.status, (k) => {
    f.status = k;
    setQuery({ status: k === 'open' ? null : k });
    mount(listEl, h('div.page-loading', null, h('div.spinner')));
    load();
  }));

  mount(root,
    h('div.page-header', null,
      h('div', null, h('h1.page-title', null, 'Alertes'), h('div.page-subtitle', null, 'Seuils dépassés, surveillances manquantes et signalements de l\'équipe')),
      h('div.page-actions', null,
        can('alerts.create') ? h('button.btn.btn-danger', { onClick: () => openAlertForm(() => { load(); refreshBadges(); }) }, icon('bell'), 'Signaler une alerte') : null)),
    tabsHost,
    kpisEl,
    h('div.filters', null, sectorSelect(state.sector, (v) => setSector(v)), levelChips),
    listEl,
    h('details.card.card-flat.mt-l.small', null,
      h('summary.card-body.strong', null, 'Comment fonctionnent les alertes automatiques ?'),
      h('div.card-body.stack.gap-xs', null,
        h('div', null, '• Une mesure hors des seuils définis par l\'établissement (température, saturation, tension, douleur…) crée une alerte immédiatement.'),
        h('div', null, '• Toutes les 30 minutes, l\'application vérifie : absence de selles, hydratation et alimentation insuffisantes, chutes répétées, perte de poids.'),
        h('div', null, '• « Vu » signale à l\'équipe que quelqu\'un s\'en occupe. Seul(e) un(e) infirmier(e) ou l\'encadrement peut résoudre une alerte.'),
        h('div', null, '• Une alerte automatique se résout d\'elle-même lorsque la situation redevient normale (ex. : selles enregistrées).'))));

  ctx.on('sector', load);
  ctx.on('rt:alert', debounce(load, 700));
  mount(listEl, h('div.page-loading', null, h('div.spinner')));
  await load();
  return root;
}
