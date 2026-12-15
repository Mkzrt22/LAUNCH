// Fiche de relève imprimable : alertes, transmissions, soins non réalisés, rendez-vous, contentions et événements d'une journée.
import { h, icon, mount } from '../core/dom.js';
import { state, label, sectorName } from '../core/store.js';
import { api } from '../core/api.js';
import { errorBox, sectorSelect } from '../core/ui.js';
import { today, careDate, longDate, dateTime, time, residentName, userName } from '../core/format.js';
import { setQuery } from '../core/router.js';

export default async function printHandover(ctx) {
  ctx.setTitle('Fiche de relève');
  const f = { date: ctx.query.date || careDate(), sector: ctx.query.sector ? Number(ctx.query.sector) : state.sector };
  const pageEl = h('div.print-page.handover', { attrs: { tabindex: '0' } });
  const est = state.settings?.establishment || {};

  async function load() {
    mount(pageEl, h('div.page-loading', null, h('div.spinner')));
    try {
      const d = await api.get('/handover', { date: f.date, sector: f.sector || '' });
      if (!ctx.isActive()) return;
      render(d);
    } catch (err) {
      mount(pageEl, errorBox(err, load));
    }
  }

  const apptTable = (list) => h('table', null,
    h('thead', null, h('tr', null, h('th', null, 'Heure'), h('th', null, 'Résident'), h('th', null, 'Rendez-vous'), h('th', null, 'Transport / préparation'), h('th', null, 'Statut'))),
    h('tbody', null, list.map((a) => h('tr', null,
      h('td.nowrap', null, a.time || 'Journée', a.departure_time ? h('div.tiny', null, `départ ${a.departure_time}`) : null),
      h('td', null, resLabel(a)),
      h('td', null, h('strong', null, a.title), h('div.tiny', null, [label('appointment_kinds', a.kind), a.practitioner, a.location].filter(Boolean).join(' · '))),
      h('td', null, a.transport && a.transport !== 'aucun' ? label('appointment_transports', a.transport) : '',
        Object.keys(a.prep || {}).length ? h('div.tiny', null, Object.keys(a.prep).map((k) => `${a.prep[k] ? '☑' : '☐'} ${label('appointment_prep', k)}`).join(' · ')) : null),
      h('td', null, label('appointment_status', a.status), a.outcome ? h('div.tiny', null, a.outcome) : null)))));

  const resLabel = (x) => (x.resident_id || x.room || x.resident_room ? `${x.resident_room ?? x.room ?? ''} — ${residentName(x, { civility: false })}` : 'Général');

  function render(d) {
    const byResident = new Map();
    for (const t of d.transmissions) {
      const key = t.resident_id || 0;
      if (!byResident.has(key)) byResident.set(key, []);
      byResident.get(key).push(t);
    }
    mount(pageEl,
      h('header.handover-head', null,
        h('div', null,
          h('h1', null, 'Fiche de relève'),
          h('div', null, 'Journée de soins du ', longDate(d.date), f.sector ? ` — ${sectorName(f.sector)}` : ' — tous secteurs'),
          h('div.tiny', null, `Période : du ${dateTime(d.from)} au ${dateTime(d.to)}`)),
        h('div.handover-est', null,
          h('strong', null, est.name || state.settings?.app_name || ''),
          h('div', null, `Imprimé le ${dateTime(new Date().toISOString())}`),
          h('div', null, `par ${userName(state.user)}`))),

      h('h2', null, `Alertes en cours (${d.alerts.length})`),
      d.alerts.length ? h('table', null,
        h('thead', null, h('tr', null, h('th', null, 'Niveau'), h('th', null, 'Résident'), h('th', null, 'Alerte'), h('th', null, 'Depuis'))),
        h('tbody', null, d.alerts.map((a) => h('tr', null,
          h('td', null, label('alert_levels', a.level)),
          h('td', null, a.resident_id ? resLabel(a) : '—'),
          h('td', null, h('strong', null, a.title), a.message ? h('div', null, a.message) : null),
          h('td.nowrap', null, dateTime(a.created_at))))))
        : h('p', null, 'Aucune alerte en cours.'),

      h('h2', null, `Transmissions (${d.transmissions.length})`),
      d.transmissions.length ? h('table', null,
        h('thead', null, h('tr', null, h('th', null, 'Résident'), h('th', null, 'Heure'), h('th', null, 'Cible'), h('th', null, 'Données / Actions / Résultats'), h('th', null, 'Auteur'))),
        h('tbody', null, [...byResident.values()].flatMap((list) => list.map((t, i) => h('tr', { class: { urgent: t.priority === 'urgente' } },
          i === 0 ? h('td', { rowSpan: list.length }, h('strong', null, resLabel(t))) : null,
          h('td.nowrap', null, time(t.created_at)),
          h('td', null, h('strong', null, t.target), t.priority !== 'normale' ? h('div', null, `(${label('priorities', t.priority)})`) : null,
            h('div.tiny', null, label('transmission_categories', t.category))),
          h('td', null,
            t.data ? h('div', null, h('strong', null, 'D : '), t.data) : null,
            t.action ? h('div', null, h('strong', null, 'A : '), t.action) : null,
            t.result ? h('div', null, h('strong', null, 'R : '), t.result) : null),
          h('td', null, t.author, t.shift ? h('div.tiny', null, `poste ${t.shift}`) : null))))))
        : h('p', null, 'Aucune transmission ce jour.'),

      h('h2', null, `Soins non réalisés ou partiels (${d.not_done.length})`),
      d.not_done.length ? h('table', null,
        h('thead', null, h('tr', null, h('th', null, 'Résident'), h('th', null, 'Soin'), h('th', null, 'Statut'), h('th', null, 'Commentaire'), h('th', null, 'Par'))),
        h('tbody', null, d.not_done.map((n) => h('tr', null,
          h('td', null, `${n.room} — ${residentName(n, { civility: false })}`),
          h('td', null, n.label),
          h('td', null, label('care_status', n.status)),
          h('td', null, n.comment || ''),
          h('td', null, n.author)))))
        : h('p', null, 'Tous les soins validés ont été réalisés (les soins non validés n\'apparaissent pas ici).'),

      h('h2', null, `Rendez-vous du jour (${(d.appointments || []).length})`),
      d.appointments?.length ? apptTable(d.appointments) : h('p', null, 'Aucun rendez-vous ce jour.'),
      d.tomorrow?.length ? [
        h('h2', null, `Rendez-vous du lendemain (${d.tomorrow.length})`),
        d.tomorrow.some((a) => 'a_jeun' in a.prep) ? h('p', null, h('strong', null, 'À jeun à partir de minuit : '),
          d.tomorrow.filter((a) => 'a_jeun' in a.prep).map((a) => `ch. ${a.resident_room || '–'} ${residentName(a, { civility: false })}`).join(', '), '.') : null,
        apptTable(d.tomorrow)] : null,

      d.restraints?.length ? [
        h('h2', null, `Contentions en cours (${d.restraints.length})`),
        h('table', null,
          h('thead', null, h('tr', null, h('th', null, 'Résident'), h('th', null, 'Dispositif'), h('th', null, 'Prescription'), h('th', null, 'Contrôles'), h('th', null, 'État'))),
          h('tbody', null, d.restraints.map((x) => h('tr', null,
            h('td', null, resLabel(x)),
            h('td', null, label('restraint_types', x.type), h('div.tiny', null, [label('restraint_periods', x.period), x.period_details].filter(Boolean).join(' — '))),
            h('td', null, x.expired ? h('strong', null, 'Échue : à réévaluer') : `Jusqu'au ${dateTime(x.valid_until)}`, h('div.tiny', null, x.prescriber)),
            h('td', null, `${x.period_checks} contrôle${x.period_checks > 1 ? 's' : ''}`, h('div.tiny', null, `toutes les ${x.check_minutes} min`),
              x.period_anomalies.map((c) => h('div.tiny', null, h('strong', null, `Anomalie ${time(c.checked_at)} : `), c.comment || ''))),
            h('td', null, x.applied ? 'En place' : 'Retirée', x.applied && x.overdue_minutes > 0 ? h('div.tiny', null, h('strong', null, 'Contrôle en retard')) : null)))))] : null,

      h('h2', null, `Événements indésirables (${d.incidents.length})`),
      d.incidents.length ? h('table', null,
        h('thead', null, h('tr', null, h('th', null, 'Heure'), h('th', null, 'Type'), h('th', null, 'Résident'), h('th', null, 'Description'))),
        h('tbody', null, d.incidents.map((i) => h('tr', null,
          h('td.nowrap', null, time(i.occurred_at)),
          h('td', null, label('incident_types', i.type), h('div.tiny', null, `Gravité : ${label('incident_severity', i.severity).toLowerCase()}`)),
          h('td', null, i.resident_id ? resLabel(i) : '—'),
          h('td', null, i.description, i.actions_taken ? h('div', null, h('strong', null, 'Mesures : '), i.actions_taken) : null)))))
        : h('p', null, 'Aucun événement déclaré ce jour.'),

      h('h2', null, 'Notes de relève'),
      h('div.handover-notes', null, h('div'), h('div'), h('div'), h('div')),
      h('footer.handover-foot', null, 'Document confidentiel — contient des données de santé couvertes par le secret professionnel. Ne pas laisser à la vue des visiteurs ; à détruire après usage.'));
  }

  const dateInput = h('input.input', { type: 'date', value: f.date, max: today(), attrs: { 'aria-label': 'Journée de soins' }, onChange: (e) => { if (!e.target.value) return; f.date = e.target.value; setQuery({ date: f.date }); load(); } });
  const toolbar = h('div.print-toolbar.wrap', null,
    h('a.btn', { href: '#/transmissions' }, icon('arrow-left', 'icon-sm'), 'Retour'),
    dateInput,
    sectorSelect(f.sector, (v) => { f.sector = v; setQuery({ sector: v || null }); load(); }),
    h('button.btn.btn-primary', { onClick: () => window.print() }, icon('printer'), 'Imprimer'));

  const root = h('div.page.print-wrap', null, toolbar, pageEl);
  await load();
  return root;
}
