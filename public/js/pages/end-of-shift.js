// Avant de partir : check-list de fin de poste.
// Soins non validés, saisies hors connexion, alertes, contentions, hydratation, repas à tracer ;
// puis, pour information, transmissions, pesées et rendez-vous à préparer ; enfin relève et déconnexion.
import { h, icon, mount } from '../core/dom.js';
import { state, can, setSector } from '../core/store.js';
import { api, flushOutbox } from '../core/api.js';
import { errorBox, sectorSelect, roomBadge, badge, confirm, withLoading, ok } from '../core/ui.js';
import { residentName, plural, num, dateTime } from '../core/format.js';
import { alertItem } from '../components/alert-item.js';
import { openObservationForm } from '../components/observation-form.js';
import { openTransmissionForm } from '../components/transmission-form.js';
import { logout } from '../app.js';
import { setQuery } from '../core/router.js';

/** « 14 h 15 », « 7 h » */
const hm = (t) => { if (!t) return ''; const [hh, mm] = t.split(':'); return `${Number(hh)} h${mm === '00' ? '' : ` ${mm}`}`; };
const meta = (k) => state.meta?.[k] || {};

/** Libellé du poste : « Matin · 6 h 45 → 14 h 15 · fin dans 25 min » */
function shiftLine(shift) {
  if (!shift) return 'Aucun poste en cours d\'après le planning : choisissez votre poste.';
  const left = shift.minutes_left;
  const when = left > 90 && left > shiftLength(shift) ? `commence à ${hm(shift.start)}`
    : left > 90 ? `fin à ${hm(shift.end)}`
      : left > 0 ? `fin dans ${left} min`
        : left === 0 ? 'se termine maintenant' : `terminé depuis ${hours(-left)}`;
  const origin = shift.chosen ? ' (poste choisi)' : shift.scheduled ? '' : ' (horaires de l\'établissement)';
  return `${shift.label} · ${hm(shift.start)} → ${hm(shift.end)} · ${when}${origin}`;
}
/** Durée du poste en minutes */
function shiftLength(shift) { return Math.round((Date.parse(shift.ends_at) - Date.parse(shift.starts_at)) / 60000); }
/** « 45 min », « 2 h 10 » */
function hours(min) { return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${String(min % 60).padStart(2, '0')}` : ''}`; }

export default async function endOfShiftPage(ctx) {
  let data = null;
  let shiftCode = ctx.query.poste || '';
  const shiftPick = h('select.select', {
    attrs: { 'aria-label': 'Poste' },
    onChange: (e) => { shiftCode = e.target.value; setQuery({ poste: shiftCode || null }); load(); },
  });
  const summary = h('div.eos-summary-wrap', { attrs: { 'aria-live': 'polite' } });
  const body = h('div.stack.gap-s.eos-list');
  const subtitle = h('div.page-subtitle');

  async function load() {
    try {
      data = await api.get('/end-of-shift', { sector: state.sector || '', shift: shiftCode });
      if (!ctx.isActive()) return;
      renderShiftPick();
      render();
    } catch (err) {
      mount(body, errorBox(err, load));
    }
  }

  /** Une ligne de la check-list : verte et repliée si tout est fait, détaillée sinon */
  function item({ id, title, status, text, details, actions }) {
    const ic = status === 'ok' ? 'check' : status === 'todo' ? 'alert-triangle' : 'info';
    const srState = status === 'ok' ? 'fait' : status === 'todo' ? 'à vérifier' : 'pour information';
    return h(`section.card.eos-item.${status}`, { id: `eos-${id}` },
      h('div.eos-head', null,
        h('span.eos-icon', { attrs: { 'aria-hidden': 'true' } }, icon(ic)),
        h('div.eos-main', null,
          h('h2.eos-title', null, title, h('span.sr-only', null, ` (${srState})`)),
          text ? h('div.eos-text', null, text) : null),
        actions?.length ? h('div.eos-actions', null, actions) : null),
      details ? h('div.eos-details', null, details) : null);
  }

  function residentLine(res, extra, tab = null) {
    return h('li.eos-row', null,
      roomBadge(res.room),
      h('div.eos-row-main', null,
        h('a.strong', { href: `#/residents/${res.id}${tab ? `?tab=${tab}` : ''}` }, residentName(res)),
        extra));
  }

  /** Poste détecté par défaut ; l'agent peut en choisir un autre si le planning n'est pas à jour */
  function renderShiftPick() {
    const detected = !shiftCode && data.shift ? ` (${data.shift.label.toLowerCase()})` : '';
    mount(shiftPick, [
      h('option', { value: '', selected: !shiftCode }, `Poste du planning${detected}`),
      ...data.shifts.map((s) => h('option', { value: s.code, selected: s.code === shiftCode }, `${s.label} · ${hm(s.start)} → ${hm(s.end)}`)),
    ]);
  }

  function render() {
    const d = data;
    mount(subtitle, shiftLine(d.shift));
    const outboxCount = state.outboxCount || 0;
    const blocking = d.remaining + outboxCount;
    const nodes = [];

    // 1. Soins du poste
    const SL = state.settings?.slots || {};
    const slotLabels = d.slots.map((s) => SL[s]?.label || meta('slots')[s] || s).join(', ').toLowerCase();
    // Tournée ouverte sur le premier créneau où il reste des soins
    const firstSlot = d.slots.find((s) => d.care.residents.some((x) => x.tasks.some((t) => t.slot === s)));
    nodes.push(item({
      id: 'soins',
      title: 'Soins du poste',
      status: !d.shift ? 'info' : d.care.pending ? 'todo' : 'ok',
      text: !d.shift ? 'Choisissez votre poste en haut de la page pour voir les soins qu\'il reste à valider.'
        : !d.slots.length ? 'Aucun créneau de soins sur ce poste.'
        : d.care.planned ? `${d.care.done} / ${d.care.planned} soins validés (${slotLabels})${d.care.pending ? ` : ${plural(d.care.pending, 'soin reste', 'soins restent')} à valider ou à noter « non fait » avec le motif.` : '.'}`
          : `Aucun soin planifié (${slotLabels}).`,
      details: d.care.pending ? h('ul.eos-rows', null, d.care.residents.map((x) => residentLine(x.resident,
        h('div.small.muted', null, x.tasks.map((t) => `${t.time ? `${t.time} ` : ''}${t.label}`).join(' · ')), 'soins'))) : null,
      actions: d.care.pending && can('care.validate') ? [h('a.btn.btn-sm.btn-primary', { href: `#/tournee?date=${d.care_date}${firstSlot ? `&slot=${firstSlot}` : ''}` }, icon('clipboard-check', 'icon-sm'), 'Ouvrir la tournée')] : null,
    }));

    // 2. Saisies hors connexion
    nodes.push(item({
      id: 'hors-ligne',
      title: 'Saisies hors connexion',
      status: outboxCount ? 'todo' : 'ok',
      text: outboxCount
        ? `${plural(outboxCount, 'saisie n\'a', 'saisies n\'ont')} pas encore été ${outboxCount > 1 ? 'envoyées' : 'envoyée'}. ${navigator.onLine ? 'Envoyez-les avant de partir.' : 'Reconnectez-vous au réseau (Wi-Fi) avant de partir : elles seraient perdues à la déconnexion.'}`
        : 'Toutes vos saisies sont envoyées.',
      actions: outboxCount && navigator.onLine ? [h('button.btn.btn-sm.btn-primary', {
        onClick: (e) => withLoading(e.currentTarget, async () => { await flushOutbox(); ok('Saisies envoyées.'); render(); }),
      }, icon('refresh', 'icon-sm'), 'Envoyer maintenant')] : null,
    }));

    // 3. Alertes
    nodes.push(item({
      id: 'alertes',
      title: 'Alertes à prendre en compte',
      status: d.alerts.count ? 'todo' : 'ok',
      text: d.alerts.count
        ? `${plural(d.alerts.count, 'alerte n\'a', 'alertes n\'ont')} pas été prise${d.alerts.count > 1 ? 's' : ''} en compte${d.alerts.critical ? `, dont ${d.alerts.critical} critique${d.alerts.critical > 1 ? 's' : ''}` : ''}. Prenez-les en compte ou transmettez-les à l'équipe suivante.`
        : 'Aucune alerte en attente.',
      details: d.alerts.count ? h('div.stack.gap-s', null, d.alerts.list.map((a) => alertItem(a, { onChange: load }))) : null,
      actions: d.alerts.count > d.alerts.list.length ? [h('a.btn.btn-sm', { href: '#/alertes' }, 'Toutes les alertes')] : null,
    }));

    // 4. Contentions
    if (d.restraints.length || can('restraints.check')) {
      const types = meta('restraint_types');
      nodes.push(item({
        id: 'contentions',
        title: 'Surveillance des contentions',
        status: d.restraints.length ? 'todo' : 'ok',
        text: d.restraints.length ? `${plural(d.restraints.length, 'contrôle ou mobilisation en retard', 'contrôles ou mobilisations en retard')}.` : 'Aucun contrôle en retard.',
        details: d.restraints.length ? h('ul.eos-rows', null, d.restraints.map((x) => residentLine(
          { id: x.resident_id, room: x.resident_room, first_name: x.resident_first_name, last_name: x.resident_last_name },
          h('div.small', null, `${types[x.type]?.label || types[x.type] || x.type} : `,
            x.overdue_minutes > 0 ? `contrôle en retard de ${x.overdue_minutes} min` : `mobilisation en retard de ${x.release_overdue_minutes} min`), 'contentions'))) : null,
        actions: d.restraints.length ? [h('a.btn.btn-sm.btn-primary', { href: '#/contentions' }, icon('link', 'icon-sm'), 'Contentions')] : null,
      }));
    }

    // 5. Hydratation (à partir de 11 h)
    if (d.hydration.expected_pct >= 30) {
      const list = d.hydration.residents;
      nodes.push(item({
        id: 'hydratation',
        title: 'Hydratation',
        status: list.length ? 'todo' : 'ok',
        text: list.length
          ? `${plural(list.length, 'résident est', 'résidents sont')} très en retard sur l'objectif à cette heure (moins de la moitié des ${d.hydration.expected_pct} % attendus). Proposer à boire, tracer, et transmettre.`
          : 'Pas de retard important sur les objectifs d\'hydratation.',
        details: list.length ? h('ul.eos-rows', null, list.map((x) => residentLine(x.resident,
          h('div.row.wrap.gap-s', null,
            h('span.small.tabular', null, `${num(x.total, 0)} mL sur ${num(x.target, 0)} mL (attendu vers ${num(x.expected, 0)} mL)`),
            can('observations.write') ? h('button.btn.btn-sm.btn-ghost', { onClick: () => openObservationForm({ resident_id: x.resident.id, group: 'apports', onSaved: load }) }, icon('cup', 'icon-sm'), 'Boisson') : null)))) : null,
      }));
    }

    // 6. Repas des résidents en suivi nutritionnel
    if (d.meals.keys.length) {
      const M = meta('meals');
      const list = d.meals.residents;
      nodes.push(item({
        id: 'repas',
        title: 'Repas à tracer',
        status: list.length ? 'todo' : 'ok',
        text: list.length
          ? `Résidents en suivi nutritionnel : ${plural(d.counts.meals, 'repas n\'est pas tracé', 'repas ne sont pas tracés')} (part consommée).`
          : 'Les repas des résidents en suivi nutritionnel sont tracés.',
        details: list.length ? h('ul.eos-rows', null, list.map((x) => residentLine(x.resident,
          h('div.row.wrap.gap-s', null,
            h('span.small', null, x.meals.map((k) => M[k] || k).join(', ')),
            can('observations.write') ? h('button.btn.btn-sm.btn-ghost', { onClick: () => openObservationForm({ resident_id: x.resident.id, group: 'apports', onSaved: load }) }, icon('utensils', 'icon-sm'), 'Saisir') : null), 'nutrition'))) : null,
      }));
    }

    // 7. Pour information
    if (d.transmissions.mine !== null && can('transmissions.write')) {
      nodes.push(item({
        id: 'transmissions',
        title: 'Transmissions',
        status: 'info',
        text: d.transmissions.mine
          ? `Vous avez écrit ${plural(d.transmissions.mine, 'transmission', 'transmissions')} pendant ce poste.`
          : 'Aucune transmission écrite pendant ce poste. Un changement à signaler à l\'équipe suivante ?',
        actions: [h('button.btn.btn-sm', { onClick: () => openTransmissionForm({ onSaved: load }) }, icon('edit', 'icon-sm'), 'Transmission')],
      }));
    }
    if (d.weighing.due) {
      nodes.push(item({
        id: 'pesees',
        title: 'Pesées du mois',
        status: 'info',
        text: `${plural(d.weighing.due, 'pesée reste', 'pesées restent')} à faire (${d.weighing.weighed} / ${d.weighing.residents} résidents pesés ce mois-ci).`,
        actions: [h('a.btn.btn-sm', { href: '#/nutrition' }, icon('scale', 'icon-sm'), 'Pesées')],
      }));
    }
    if (d.appointments.length) {
      const K = meta('appointment_kinds');
      nodes.push(item({
        id: 'rendez-vous',
        title: 'Rendez-vous à préparer (24 h)',
        status: 'info',
        text: 'À transmettre à l\'équipe suivante : préparation, jeûne, transport.',
        details: h('ul.eos-rows', null, d.appointments.map((a) => residentLine(
          { id: a.resident_id, room: a.resident_room, first_name: a.resident_first_name, last_name: a.resident_last_name, sex: a.sex },
          h('div.row.wrap.gap-xs', null,
            h('span.small', null, `${dateTime(a.starts_at)} · ${K[a.kind]?.label || K[a.kind] || a.title || 'Rendez-vous'}`),
            'a_jeun' in a.prep ? badge('À jeun', 'warning', 'alert-triangle') : null,
            a.transport && a.transport !== 'aucun' && !a.transport_booked ? badge('Transport à réserver', 'warning') : null), 'agenda'))),
        actions: [h('a.btn.btn-sm', { href: '#/agenda' }, 'Agenda')],
      }));
    }

    // Bilan
    const todo = nodes.filter((n) => n.classList.contains('todo')).length;
    mount(summary, h(`div.card.eos-summary.${blocking ? 'todo' : 'ok'}`, null,
      h('div.eos-summary-icon', { attrs: { 'aria-hidden': 'true' } }, icon(blocking ? 'clipboard-check' : 'check-circle')),
      h('div.grow', null,
        h('div.eos-summary-title', null, blocking ? `${plural(todo, 'point', 'points')} à vérifier avant de partir` : 'Tout est en ordre'),
        h('div.small', null, blocking
          ? 'Validez ou notez ce qui reste (« non fait » avec le motif), puis transmettez à l\'équipe suivante.'
          : 'Merci pour votre poste. Pensez à vous déconnecter si l\'appareil est partagé.')),
      h('div.eos-summary-actions', null,
        h('a.btn', { href: '#/imprimer/releve' }, icon('printer', 'icon-sm'), 'Fiche de relève'),
        h(`button.btn${blocking ? '' : '.btn-primary'}`, {
          onClick: async () => {
            if (blocking && !(await confirm(`Il reste ${plural(todo, 'point', 'points')} à vérifier. Vous déconnecter quand même ?`, { title: 'Avant de partir', okLabel: 'Se déconnecter' }))) return;
            logout();
          },
        }, icon('logout', 'icon-sm'), 'Se déconnecter'))));
    // Les points à vérifier d'abord, puis ce qui est fait, puis l'information
    const order = { todo: 0, ok: 1, info: 2 };
    const rank = (n) => order[['todo', 'ok', 'info'].find((c) => n.classList.contains(c))];
    mount(body, nodes.sort((a, b) => rank(a) - rank(b)));
  }

  ctx.setTitle('Avant de partir');
  ctx.on('sector', load);
  let t;
  const later = () => { clearTimeout(t); t = setTimeout(load, 600); };
  for (const ev of ['rt:care', 'rt:alert', 'rt:restraint', 'rt:observation', 'rt:transmission', 'rt:nutrition', 'rt:appointment']) ctx.on(ev, later);
  ctx.on('outbox', () => { if (data) render(); });
  const timer = setInterval(load, 5 * 60000); // l'heure avance : durée restante, hydratation attendue
  ctx.onCleanup(() => { clearTimeout(t); clearInterval(timer); });

  const root = h('div.page.eos-page', null,
    h('div.page-header', null,
      h('div', null, h('h1.page-title', null, 'Avant de partir'), subtitle),
      h('div.page-actions', null, shiftPick, sectorSelect(state.sector, (v) => setSector(v)))),
    summary,
    body,
    h('p.tiny.muted.mt-m', null, 'La liste se met à jour automatiquement au fil des saisies de l\'équipe.'));
  body.append(h('div.page-loading', null, h('div.spinner')));
  await load();
  return root;
}
