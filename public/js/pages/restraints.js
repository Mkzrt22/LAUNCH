// Contentions : prescriptions en cours, surveillance du moment, réévaluations et registre.
import { h, icon, mount } from '../core/dom.js';
import { state, can, setSector } from '../core/store.js';
import { api } from '../core/api.js';
import { setQuery } from '../core/router.js';
import { tabs, empty, errorBox, sectorSelect, kpi } from '../core/ui.js';
import { plural, longDate, today } from '../core/format.js';
import { restraintCard, restraintGuide, urgency, openRestraintForm } from '../components/restraint.js';

const VIEWS = [['active', 'En cours'], ['arretee', 'Arrêtées']];

export default async function restraintsPage(ctx) {
  let view = ctx.query.vue === 'arretees' ? 'arretee' : 'active';
  let list = [];

  const root = h('div.page.restraints-page');
  const kpis = h('div.grid-4.mb-m.restraint-kpis');
  const body = h('div.stack.gap-s.restraint-list', { attrs: { 'aria-live': 'polite' } });
  const printHead = h('div.print-only.restraint-print-head', null,
    h('h2', null, ['Registre des contentions', state.settings?.establishment?.name].filter(Boolean).join(' — ')),
    h('p.small', null, `Édité le ${longDate(today())}`));

  async function load() {
    try {
      list = await api.get('/restraints', { status: view, sector: state.sector || '' });
      if (!ctx.isActive()) return;
      render();
    } catch (err) {
      mount(body, errorBox(err, load));
    }
  }
  const reload = () => load();

  function render() {
    const active = list.filter((r) => r.status === 'active');
    if (view === 'active') {
      const applied = active.filter((r) => r.applied).length;
      const late = active.filter((r) => r.applied && (r.overdue_minutes > 0 || r.release_overdue_minutes > 0)).length;
      const expired = active.filter((r) => r.expired).length;
      const paperwork = active.filter((r) => r.annex_due || (!r.informed_resident && !r.informed_family)).length;
      mount(kpis,
        kpi('En place maintenant', String(applied), { sub: `sur ${plural(active.length, 'prescription', 'prescriptions')}`, ic: 'lock' }),
        kpi('Surveillances en retard', String(late), { tone: late ? 'danger' : 'success', sub: late ? 'à faire maintenant' : 'tout est à jour', ic: 'clock' }),
        kpi('Prescriptions à réévaluer', String(expired), { tone: expired ? 'warning' : 'success', sub: 'échues', ic: 'repeat' }),
        kpi('Démarches à régulariser', String(paperwork), { tone: paperwork ? 'warning' : 'success', sub: 'annexe ou information', ic: 'file-text' }));
      kpis.hidden = false;
    } else {
      kpis.hidden = true;
    }
    const sorted = [...list].sort((a, b) => urgency(b) - urgency(a)
      || String(a.resident_room || '').localeCompare(String(b.resident_room || ''), 'fr', { numeric: true }));
    if (!sorted.length) {
      mount(body, empty('link',
        view === 'active' ? 'Aucune contention en cours' : 'Aucune contention arrêtée',
        view === 'active' ? 'La contention doit rester l\'exception : tant mieux !' : 'Les contentions arrêtées restent consultables ici avec leur historique.',
        view === 'active' && can('restraints.manage')
          ? h('button.btn.btn-primary', { onClick: () => openRestraintForm({ onSaved: reload }) }, icon('plus'), 'Nouvelle contention') : null));
      return;
    }
    mount(body, sorted.map((r) => restraintCard(r, { onChange: reload })));
  }

  const viewTabs = tabs(VIEWS, view, (k) => { view = k; setQuery({ vue: k === 'arretee' ? 'arretees' : null }); load(); });

  ctx.setTitle('Contentions');
  ctx.on('sector', load);
  let t;
  ctx.on('rt:restraint', () => { clearTimeout(t); t = setTimeout(load, 400); });
  // Les retards évoluent avec le temps : actualisation chaque minute
  const timer = setInterval(() => { if (!document.hidden) load(); }, 60 * 1000);
  ctx.onCleanup(() => { clearTimeout(t); clearInterval(timer); });

  mount(root,
    h('div.page-header', null,
      h('div', null,
        h('h1.page-title', null, 'Contentions'),
        h('div.page-subtitle', null, 'Prescriptions, surveillance programmée et réévaluation')),
      h('div.page-actions', null,
        sectorSelect(state.sector, (v) => setSector(v)),
        h('button.btn.no-print', { onClick: () => window.print(), attrs: { 'aria-label': 'Imprimer le registre des contentions' } }, icon('printer'), h('span.btn-label', null, 'Registre')),
        can('restraints.manage') ? h('button.btn.btn-primary', { onClick: () => openRestraintForm({ onSaved: reload }) }, icon('plus'), 'Nouvelle contention') : null)),
    printHead,
    h('div.no-print', null, restraintGuide()),
    viewTabs,
    kpis,
    body);

  body.append(h('div.page-loading', null, h('div.spinner')));
  await load();
  return root;
}
