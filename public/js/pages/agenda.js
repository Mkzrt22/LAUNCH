// Agenda des résidents : rendez-vous du jour, de la semaine et des 30 prochains jours.
import { h, icon, mount } from '../core/dom.js';
import { state, can, setSector } from '../core/store.js';
import { api } from '../core/api.js';
import { setQuery } from '../core/router.js';
import { tabs, select, checkbox, empty, errorBox, sectorSelect, roomBadge } from '../core/ui.js';
import { today, addDays, dayLabel, shortDate, longDate, residentName, plural } from '../core/format.js';
import { appointmentItem, agendaSummary, kindDef } from '../components/appointment-item.js';
import { openAppointmentForm } from '../components/appointment-form.js';

const VIEWS = [['jour', 'Jour'], ['semaine', 'Semaine'], ['liste', '30 prochains jours']];
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');

/** Lundi de la semaine d'une date */
function monday(d) {
  const [y, m, dd] = d.split('-').map(Number);
  const wd = (new Date(Date.UTC(y, m - 1, dd)).getUTCDay() + 6) % 7;
  return addDays(d, -wd);
}

const covers = (a, d) => a.date <= d && (a.end_date || a.date) >= d;

export default async function agendaPage(ctx) {
  let view = VIEWS.some(([k]) => k === ctx.query.vue) ? ctx.query.vue : 'jour';
  let day = isDate(ctx.query.date) ? ctx.query.date : today();
  let kind = state.meta.appointment_kinds[ctx.query.type] ? ctx.query.type : '';
  let showCancelled = false;
  let list = [];

  const root = h('div.page.agenda-page');
  const body = h('div.agenda-body', { attrs: { 'aria-live': 'polite' } });

  function range() {
    if (view === 'semaine') { const from = monday(day); return [from, addDays(from, 6)]; }
    if (view === 'liste') return [day, addDays(day, 29)];
    return [day, addDays(day, 1)]; // le lendemain sert à l'encart « à jeun demain »
  }

  async function load() {
    const [from, to] = range();
    try {
      list = await api.get('/agenda', { from, to, sector: state.sector || '', kind, include_cancelled: showCancelled ? '1' : '' });
      if (!ctx.isActive()) return;
      renderBody();
    } catch (err) {
      mount(body, errorBox(err, load));
    }
  }
  const reload = () => load();

  // ── Barre d'outils ─────────────────────────────────────────────────
  const dateInput = h('input.input.agenda-date', { type: 'date', value: day, attrs: { 'aria-label': 'Date affichée' } });
  dateInput.addEventListener('change', () => { if (isDate(dateInput.value)) go(dateInput.value); });
  const step = () => (view === 'semaine' ? 7 : view === 'liste' ? 30 : 1);
  function go(d) {
    day = d;
    dateInput.value = d;
    setQuery({ date: d === today() ? null : d });
    renderHeading();
    load();
  }
  const kindSel = select(Object.fromEntries(Object.entries(state.meta.appointment_kinds).map(([k, v]) => [k, v.label])), kind,
    { placeholder: 'Tous les types', attrs: { 'aria-label': 'Type de rendez-vous' }, onChange: (e) => { kind = e.target.value; setQuery({ type: kind || null }); load(); } });
  const cancelledBox = checkbox('Afficher les annulés', false, (v) => { showCancelled = v; load(); });
  const heading = h('h2.agenda-heading');
  function renderHeading() {
    const [from, to] = range();
    heading.textContent = view === 'jour' ? dayLabel(day) + (day === today() ? ` — ${longDate(day)}` : '')
      : view === 'semaine' ? `Semaine du ${shortDate(from)} au ${shortDate(to)}`
        : `Du ${shortDate(from)} au ${shortDate(to)}`;
  }

  const viewTabs = tabs(VIEWS, view, (k) => { view = k; setQuery({ vue: k === 'jour' ? null : k }); renderHeading(); load(); });

  // ── Vues ───────────────────────────────────────────────────────────
  function dayView() {
    const items = list.filter((a) => covers(a, day));
    const allDay = items.filter((a) => !a.time || (a.end_date && a.date !== day));
    const timed = items.filter((a) => !allDay.includes(a));
    const tomorrowFasting = list.filter((a) => a.date === addDays(day, 1) && 'a_jeun' in a.prep && a.status === 'prevu');
    const nodes = [];
    if (items.length) nodes.push(h('p.small.muted.mb-s', null, agendaSummary(items)));
    if (tomorrowFasting.length) {
      nodes.push(h('div.callout.callout-warning.mb-m', { attrs: { role: 'note' } }, icon('alert-triangle'),
        h('div', null,
          h('strong', null, `À jeun ${day === today() ? 'demain matin' : `le ${shortDate(addDays(day, 1))}`} : `),
          tomorrowFasting.map((a, i) => h('span', null, i ? ', ' : '', h('a', { href: `#/residents/${a.resident_id}?tab=agenda` }, `ch. ${a.resident_room || '–'} ${residentName(a, { civility: false })}`),
            ` — ${a.title}${a.time ? ` à ${a.time}` : ''}`)),
          h('div.small', null, 'À transmettre à l\'équipe de nuit : pas de collation sucrée après minuit.'))));
    }
    if (!items.length) {
      nodes.push(empty('calendar-check', 'Aucun rendez-vous', day === today() ? 'Rien de prévu aujourd\'hui pour ce secteur.' : `Rien de prévu ${dayLabel(day).toLowerCase()}.`,
        can('agenda.write') ? h('button.btn.btn-primary', { onClick: () => openAppointmentForm({ date: day, onSaved: reload }) }, icon('plus'), 'Ajouter un rendez-vous') : null));
      return nodes;
    }
    if (allDay.length) {
      nodes.push(h('section.agenda-group', null,
        h('h3.agenda-group-title', null, 'Toute la journée'),
        h('div.stack.gap-s', null, allDay.map((a) => appointmentItem(a, { onChange: reload, day })))));
    }
    if (timed.length) {
      nodes.push(h('section.agenda-group', null,
        allDay.length ? h('h3.agenda-group-title', null, 'Dans la journée') : null,
        h('div.stack.gap-s', null, timed.map((a) => appointmentItem(a, { onChange: reload, day })))));
    }
    return nodes;
  }

  function weekView() {
    const [from] = range();
    const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
    return h('div.agenda-week', null, days.map((d) => {
      const items = list.filter((a) => covers(a, d));
      return h('section.agenda-col', { class: { today: d === today() } },
        h('button.agenda-col-head', { onClick: () => { view = 'jour'; viewTabs.setActive('jour'); setQuery({ vue: null }); go(d); }, attrs: { title: `Afficher le ${longDate(d)}` } },
          h('span.strong.agenda-col-date', null, shortDate(d)),
          h('span.sr-only', null, ` : ${items.length ? plural(items.length, 'rendez-vous', 'rendez-vous') : 'aucun rendez-vous'}, afficher la journée`),
          items.length ? h('span.badge.badge-primary', { attrs: { 'aria-hidden': 'true' } }, String(items.length)) : null),
        items.length
          ? h('ul.agenda-mini', null, items.map((a) => h('li', { class: { cancelled: a.status === 'annule', done: a.status === 'fait' } },
            h('a', { href: `#/residents/${a.resident_id}?tab=agenda` },
              h('span.agenda-mini-time', null, a.end_date && a.date !== d ? '…' : (a.time || 'Journée')),
              roomBadge(a.resident_room, 'avatar-xs'),
              h('span.agenda-mini-title', null, icon(kindDef(a.kind).icon || 'calendar', 'icon-sm'), ' ', a.title),
              'a_jeun' in a.prep && a.status === 'prevu' ? h('span.badge.badge-warning.badge-xs', null, 'À jeun') : null))))
          : h('div.tiny.muted.agenda-col-empty', null, '—'));
    }));
  }

  function listView() {
    const [from, to] = range();
    const nodes = [];
    for (let d = from; d <= to; d = addDays(d, 1)) {
      const items = list.filter((a) => a.date === d || (d === from && covers(a, d)));
      if (!items.length) continue;
      nodes.push(h('section.agenda-group', null,
        h('h3.agenda-group-title', null, dayLabel(d), h('span.muted.small', null, ` · ${agendaSummary(items)}`)),
        h('div.stack.gap-s', null, items.map((a) => appointmentItem(a, { onChange: reload, day: d })))));
    }
    return nodes.length ? nodes : [empty('calendar-check', 'Aucun rendez-vous prévu', 'Rien dans les 30 prochains jours pour ces critères.')];
  }

  function renderBody() {
    renderHeading();
    mount(body, view === 'semaine' ? weekView() : view === 'liste' ? listView() : dayView());
  }

  // ── Page ───────────────────────────────────────────────────────────
  ctx.setTitle('Agenda');
  ctx.on('sector', load);
  let t;
  ctx.on('rt:appointment', () => { clearTimeout(t); t = setTimeout(load, 500); });
  ctx.onCleanup(() => clearTimeout(t));

  mount(root,
    h('div.page-header', null,
      h('div', null,
        h('h1.page-title', null, 'Agenda des résidents'),
        h('div.page-subtitle', null, 'Consultations, examens, hospitalisations programmées, sorties et visites')),
      h('div.page-actions', null,
        sectorSelect(state.sector, (v) => setSector(v)),
        h('button.btn.no-print', { onClick: () => window.print(), attrs: { 'aria-label': 'Imprimer l\'agenda affiché' } }, icon('printer'), h('span.btn-label', null, 'Imprimer')),
        can('agenda.write') ? h('button.btn.btn-primary', { onClick: () => openAppointmentForm({ date: day >= today() ? day : today(), onSaved: reload }) }, icon('plus'), 'Nouveau rendez-vous') : null)),
    viewTabs,
    h('div.agenda-toolbar.no-print', null,
      h('div.row.gap-xs', null,
        h('button.btn.btn-icon', { attrs: { 'aria-label': 'Période précédente' }, onClick: () => go(addDays(day, -step())) }, icon('chevron-left')),
        dateInput,
        h('button.btn.btn-icon', { attrs: { 'aria-label': 'Période suivante' }, onClick: () => go(addDays(day, step())) }, icon('chevron-right')),
        h('button.btn.btn-ghost', { onClick: () => go(today()) }, "Aujourd'hui")),
      h('span.spacer'),
      kindSel,
      cancelledBox),
    heading,
    body);

  renderHeading();
  body.append(h('div.page-loading', null, h('div.spinner')));
  await load();
  return root;
}
