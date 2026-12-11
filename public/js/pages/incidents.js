// Événements indésirables : déclarations (chutes, fausses routes…) et analyse par l'encadrement.
import { h, icon, mount, debounce } from '../core/dom.js';
import { state, can, label, setSector } from '../core/store.js';
import { api } from '../core/api.js';
import { modal, field, select, withLoading, ok, empty, errorBox, badge, sectorSelect, kpi, checkbox } from '../core/ui.js';
import { dateTime, relative, residentName, today, addDays } from '../core/format.js';
import { setQuery } from '../core/router.js';
import { refreshBadges } from '../core/realtime.js';
import { openIncidentForm } from '../components/incident-form.js';

const SEV_TONE = { mineure: 'neutral', moderee: 'warning', grave: 'danger' };
const STATUS_TONE = { declare: 'info', en_analyse: 'warning', clos: 'success' };
const TYPE_ICON = { chute: 'walk', fausse_route: 'alert', malaise: 'heart', agressivite: 'zap', fugue: 'move', erreur_soin: 'clipboard', materiel: 'sliders', maltraitance: 'shield', autre: 'flag' };

function kv(pairs) {
  return h('dl.kv', null, pairs.filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => [h('dt', null, k), h('dd.pre', null, v)]));
}

async function openIncidentDetail(id, onChange) {
  const inc = await api.get(`/incidents/${id}`);
  const manager = can('incidents.analyze');
  const isAuthor = inc.user_id === state.user.id;
  const canComplete = !manager && isAuthor && inc.status === 'declare';
  const yesNo = (v) => (v ? 'Oui' : 'Non');

  const body = h('div.stack', null,
    h('div.row.wrap.gap-s', null,
      badge(label('incident_types', inc.type), 'primary', TYPE_ICON[inc.type]),
      badge(`Gravité ${label('incident_severity', inc.severity).toLowerCase()}`, SEV_TONE[inc.severity]),
      badge(label('incident_status', inc.status), STATUS_TONE[inc.status])),
    kv([
      ['Résident', inc.resident_id ? residentName(inc, { civility: false, room: true }) : 'Aucun'],
      ['Date et heure', dateTime(inc.occurred_at)],
      ['Lieu', inc.location],
      ['Déclaré par', `${inc.author} · ${relative(inc.created_at)}`],
      ['Description', inc.description],
      ['Circonstances', inc.circumstances],
      ['Blessures', inc.injuries],
      ['Conséquences', inc.consequences],
      ['Mesures immédiates', inc.actions_taken],
      ['Témoin(s)', inc.witness],
      ['Prévenus', `IDE : ${yesNo(inc.nurse_informed)} · Médecin : ${yesNo(inc.doctor_informed)} · Famille : ${yesNo(inc.family_informed)}`],
    ]),
    inc.analysis || inc.corrective_actions ? h('div.callout.callout-info', null, icon('clipboard-check'), h('div.stack.gap-xs', null,
      h('strong', null, `Analyse${inc.analyzed_by_name ? ` — ${inc.analyzed_by_name}` : ''}`),
      inc.analysis ? h('div.pre.small', null, inc.analysis) : null,
      inc.corrective_actions ? h('div.small', null, h('strong', null, 'Actions correctives : '), h('span.pre', null, inc.corrective_actions)) : null)) : null);

  const footer = [h('button.btn', { type: 'button', onClick: () => m.close() }, 'Fermer')];

  if (manager) {
    const statusSel = select(state.meta.incident_status, inc.status);
    const analysis = h('textarea.textarea', { rows: 4, value: inc.analysis || '', placeholder: 'Causes identifiées (méthode des 5 pourquoi, ALARM…), facteurs contributifs' });
    const actions = h('textarea.textarea', { rows: 3, value: inc.corrective_actions || '', placeholder: 'Actions décidées, responsables, échéances' });
    body.append(h('hr'), h('h3.strong', null, 'Analyse (encadrement)'),
      h('div.form-grid', null,
        field('Statut', statusSel),
        h('div'),
        field('Analyse des causes', analysis, { cls: 'span-2' }),
        field('Actions correctives', actions, { cls: 'span-2' })));
    const save = h('button.btn.btn-primary', { type: 'button' }, icon('check'), 'Enregistrer l\'analyse');
    save.addEventListener('click', () => withLoading(save, async () => {
      await api.patch(`/incidents/${inc.id}`, { status: statusSel.value, analysis: analysis.value.trim() || null, corrective_actions: actions.value.trim() || null });
      ok('Analyse enregistrée.');
      m.close();
      onChange?.();
      refreshBadges();
    }));
    footer.push(save);
  } else if (canComplete) {
    const injuries = h('textarea.textarea', { rows: 2, value: inc.injuries || '' });
    const consequences = h('textarea.textarea', { rows: 2, value: inc.consequences || '' });
    const actionsTaken = h('textarea.textarea', { rows: 2, value: inc.actions_taken || '' });
    const doctor = checkbox('Médecin prévenu', !!inc.doctor_informed);
    const family = checkbox('Famille prévenue', !!inc.family_informed);
    const nurse = checkbox('Infirmier(e) prévenu(e)', !!inc.nurse_informed);
    body.append(h('hr'), h('h3.strong', null, 'Compléter ma déclaration'),
      h('div.form-grid', null,
        field('Blessures constatées', injuries),
        field('Conséquences', consequences),
        field('Mesures immédiates', actionsTaken, { cls: 'span-2' }),
        h('div.checks.span-2', null, nurse, doctor, family)));
    const save = h('button.btn.btn-primary', { type: 'button' }, icon('check'), 'Enregistrer');
    save.addEventListener('click', () => withLoading(save, async () => {
      await api.patch(`/incidents/${inc.id}`, {
        injuries: injuries.value.trim() || null, consequences: consequences.value.trim() || null, actions_taken: actionsTaken.value.trim() || null,
        nurse_informed: nurse.input.checked, doctor_informed: doctor.input.checked, family_informed: family.input.checked,
      });
      ok('Déclaration complétée.');
      m.close();
      onChange?.();
    }));
    footer.push(save);
  }
  const m = modal({ title: `Déclaration n° ${inc.id}`, size: 'lg', body, footer });
}

export default async function incidents(ctx) {
  ctx.setTitle('Événements indésirables');
  const root = h('div.page.incidents-page');
  const f = { type: ctx.query.type || '', status: ctx.query.status || '', days: Number(ctx.query.days) || 90 };
  let items = [];
  const listEl = h('div.stack.gap-s');
  const kpisEl = h('div.grid-4.mb-m');

  async function load() {
    try {
      items = await api.get('/incidents', { type: f.type, status: f.status, days: f.days, sector: state.sector || '' });
      if (!ctx.isActive()) return;
      render();
    } catch (err) {
      mount(listEl, errorBox(err, load));
    }
  }

  function render() {
    const falls = items.filter((i) => i.type === 'chute').length;
    const grave = items.filter((i) => i.severity === 'grave').length;
    const toAnalyze = items.filter((i) => i.status === 'declare').length;
    mount(kpisEl,
      kpi('Déclarations', String(items.length), { ic: 'flag', sub: `sur ${f.days} jours` }),
      kpi('Chutes', String(falls), { ic: 'walk', tone: falls ? 'warning' : '' }),
      kpi('Graves', String(grave), { ic: 'alert', tone: grave ? 'danger' : '' }),
      kpi('À analyser', String(toAnalyze), { ic: 'clipboard', tone: toAnalyze && can('incidents.analyze') ? 'warning' : '' }));
    if (!items.length) {
      mount(listEl, empty('shield', 'Aucune déclaration', 'Aucun événement indésirable sur cette période.'));
      return;
    }
    mount(listEl, items.map((i) => h('button.card.card-link.incident-card', { type: 'button', onClick: () => openIncidentDetail(i.id, load) },
      h('div.card-body.row.top.gap-m', null,
        h(`span.incident-icon.sev-${i.severity}`, null, icon(TYPE_ICON[i.type] || 'flag')),
        h('div.grow', null,
          h('div.row.wrap.gap-s', null,
            h('strong', null, label('incident_types', i.type)),
            badge(label('incident_severity', i.severity), SEV_TONE[i.severity]),
            badge(label('incident_status', i.status), STATUS_TONE[i.status])),
          h('div.small.mt-xs', null,
            i.resident_id ? h('span.strong', null, residentName(i, { civility: false, room: true })) : h('span.muted', null, 'Sans résident'),
            ' · ', dateTime(i.occurred_at), i.location ? ` · ${i.location}` : ''),
          h('div.small.text-2.mt-xs.clamp-2', null, i.description),
          h('div.tiny.muted.mt-xs', null, `Déclaré par ${i.author}${i.analyzed_by_name ? ` · analysé par ${i.analyzed_by_name}` : ''}`)),
        icon('chevron-right', 'muted')))));
  }

  const typeSel = select(state.meta.incident_types, f.type, { placeholder: 'Tous les types', attrs: { 'aria-label': 'Type' } });
  typeSel.addEventListener('change', () => { f.type = typeSel.value; setQuery({ type: f.type || null }); load(); });
  const statusSel = select(state.meta.incident_status, f.status, { placeholder: 'Tous les statuts', attrs: { 'aria-label': 'Statut' } });
  statusSel.addEventListener('change', () => { f.status = statusSel.value; setQuery({ status: f.status || null }); load(); });
  const daysSel = select([[30, '30 derniers jours'], [90, '3 derniers mois'], [180, '6 derniers mois'], [365, '12 derniers mois']], f.days, { attrs: { 'aria-label': 'Période' } });
  daysSel.addEventListener('change', () => { f.days = Number(daysSel.value); setQuery({ days: f.days === 90 ? null : f.days }); load(); });

  mount(root,
    h('div.page-header', null,
      h('div', null, h('h1.page-title', null, 'Événements indésirables'),
        h('div.page-subtitle', null, 'Déclarer pour comprendre et prévenir — démarche qualité, sans recherche de faute')),
      h('div.page-actions', null,
        can('exports') ? h('button.btn', { onClick: (e) => withLoading(e.currentTarget, () => api.download('/exports/incidents.csv', { from: addDays(today(), -f.days + 1), to: today() })) }, icon('download', 'icon-sm'), 'Export CSV') : null,
        can('incidents.write') ? h('button.btn.btn-danger', { onClick: () => openIncidentForm({ onSaved: () => { load(); refreshBadges(); } }) }, icon('flag'), 'Déclarer un événement') : null)),
    kpisEl,
    h('div.filters', null, sectorSelect(state.sector, (v) => setSector(v)), typeSel, statusSel, daysSel),
    listEl);

  ctx.on('sector', load);
  ctx.on('rt:incident', debounce(load, 700));
  mount(listEl, h('div.page-loading', null, h('div.spinner')));
  if (ctx.query.id) openIncidentDetail(Number(ctx.query.id), load).catch(() => {});
  await load();
  return root;
}
