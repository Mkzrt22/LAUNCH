// Accueil : vue d'ensemble du poste (soins à faire, alertes, transmissions non lues, équipe…).
import { h, icon, mount } from '../core/dom.js';
import { state, can, shiftDef, setSector } from '../core/store.js';
import { api } from '../core/api.js';
import {
  kpi, badge, empty, errorBox, avatar, roomBadge, progress, riskBadges, sectorSelect, priorityBadge,
} from '../core/ui.js';
import { longDate, shortDate, residentName, relative, userName, age, num, pct, readableColors, nowTime } from '../core/format.js';
import { openTransmissionForm } from '../components/transmission-form.js';
import { openObservationForm } from '../components/observation-form.js';
import { openIncidentForm } from '../components/incident-form.js';
import { alertItem } from '../components/alert-item.js';
import { pushBanner } from '../components/notifications-card.js';
import { newsBanner } from '../components/news-banner.js';
import { appointmentItem } from '../components/appointment-item.js';
import { restraintCard, urgency } from '../components/restraint.js';

const SHIFT_LABEL = { matin: 'équipe du matin', soir: 'équipe du soir', nuit: 'équipe de nuit' };
const ROLE_LABEL = { aide_soignant: 'AS', infirmier: 'IDE', cadre: 'Cadre', admin: 'Admin' };

/** Contentions en place ou demandant une action (prescription échue) — contrôle RAS en un geste */
function restraintsCard(list, onChange) {
  const shown = list.filter((r) => r.applied || r.expired).sort((a, b) => urgency(b) - urgency(a));
  if (!list.length) return null;
  const late = shown.filter((r) => urgency(r) >= 4).length;
  return h('section.card.dash-restraints', null,
    h('div.card-header', null,
      h('h2.card-title', null, icon('link'), 'Contentions', late ? h('span.badge.badge-danger.ml-s', null, `${late} en retard`) : null),
      h('a.btn.btn-sm.btn-ghost', { href: '#/contentions' }, 'Suivi', icon('chevron-right', 'icon-sm'))),
    shown.length
      ? h('div', null, shown.map((r) => restraintCard(r, { compact: true, onChange })))
      : h('div.card-body', null, h('div.muted.small', null, `Aucune contention en place en ce moment (${list.length} prescrite${list.length > 1 ? 's' : ''}).`)));
}

function greeting() {
  const hNow = Number(nowTime().slice(0, 2)); // « 02 h » en français : on part de « HH:MM »
  if (hNow >= 18 || hNow < 5) return 'Bonsoir';
  return 'Bonjour';
}

function shiftChip(code) {
  const def = shiftDef(code);
  if (!def) return h('span.badge.badge-neutral', null, code);
  const rc = readableColors(def.color);
  return h('span.shift-chip', { style: { '--shift-color': rc.background, '--shift-text': rc.color } }, h('span.shift-chip-code', null, def.code), def.label,
    def.start ? h('span.muted.small', null, ` ${def.start}–${def.end}`) : null);
}

export default async function dashboard(ctx) {
  const root = h('div.page.dashboard');
  let data = null;

  async function load() {
    try {
      data = await api.get('/dashboard', { sector: state.sector || '' });
      if (!ctx.isActive()) return;
      render();
    } catch (err) {
      mount(root, errorBox(err, load));
    }
  }

  const banner = pushBanner(); // conservés entre deux rafraîchissements
  const news = newsBanner();

  function render() {
    const d = data;
    const u = state.user;
    const slots = state.settings?.slots || {};
    const careRate = pct(d.care_total.done, d.care_total.planned);
    const quick = [
      can('care.validate') ? h('a.btn.btn-primary.btn-lg', { href: '#/tournee' }, icon('clipboard-check'), 'Ma tournée') : null,
      can('transmissions.write') ? h('button.btn.btn-lg', { onClick: () => openTransmissionForm({ onSaved: load }) }, icon('edit'), 'Transmission') : null,
      can('observations.write') ? h('button.btn.btn-lg', { onClick: () => openObservationForm({ onSaved: load }) }, icon('activity'), 'Surveillance') : null,
      can('incidents.write') ? h('button.btn.btn-lg', { onClick: () => openIncidentForm({ onSaved: load }) }, icon('flag'), h('span.hide-mobile', null, 'Déclarer un événement'), h('span.only-mobile', null, 'Événement')) : null,
    ];

    const sectorFilter = sectorSelect(state.sector, (v) => setSector(v), { all: 'Tous les secteurs' });

    mount(root,
      h('div.page-header', null,
        h('div', null,
          h('h1.page-title', null, `${greeting()} ${u.first_name}`),
          h('div.page-subtitle', null, longDate(d.today), ' · ', h('span.strong', null, SHIFT_LABEL[d.current_shift] || ''),
            d.care_date !== d.today ? h('span.muted', null, ` · journée de soins du ${shortDate(d.care_date)}`) : null)),
        h('div.page-actions', null, sectorFilter)),

      news,
      banner,

      // Fin de poste proche (45 min avant) ou terminée depuis moins de 2 h : poste du planning,
      // ou horaires de l'établissement pour les soignants sans planning
      d.shift && d.shift.minutes_left <= 45 && d.shift.minutes_left >= -120
        && (d.shift.scheduled || ['aide_soignant', 'infirmier'].includes(state.user?.role)) ? h('a.card.mb-m.eos-banner', { href: '#/fin-de-poste' },
        h('div.card-body.row.gap-m', null,
          icon('clipboard-check', 'icon-lg'),
          h('div.grow', null,
            h('div.strong', null, d.shift.minutes_left > 0 ? `Votre poste se termine dans ${d.shift.minutes_left} min` : 'Votre poste est terminé'),
            h('div.small', null, 'Avant de partir : soins à valider, alertes, saisies en attente… la check-list fait le point.')),
          h('span.btn.btn-primary', null, 'Avant de partir', icon('chevron-right', 'icon-sm')))) : null,

      // Mon poste
      h('div.card.mb-m.my-shift-card', null,
        h('div.card-body.row.wrap.gap-m', null,
          h('div.stack.gap-xs', null,
            h('div.tiny.muted.upper', null, 'Mon poste aujourd\'hui'),
            d.my_shift ? shiftChip(d.my_shift.shift_code) : h('span.muted', null, 'Non planifié(e)'),
            d.my_shift?.note ? h('div.small.muted', null, d.my_shift.note) : null),
          d.next_shifts.length ? h('div.stack.gap-xs', null,
            h('div.tiny.muted.upper', null, 'Prochains postes'),
            h('div.row.wrap.gap-s', null, d.next_shifts.map((s) => h('span.small.row.gap-xs', null, h('span.muted', null, shortDate(s.date)), shiftChip(s.shift_code))))) : null,
          h('span.spacer'),
          h('div.row.wrap.gap-s.quick-actions', null, quick))),

      // Indicateurs
      h('div.grid-4.mb-m', null,
        kpi('Soins réalisés', `${careRate} %`, {
          sub: `${d.care_total.done} / ${d.care_total.planned} soins de la journée`, ic: 'clipboard-check',
          tone: careRate >= 80 ? 'success' : careRate < 40 ? 'warning' : '', href: '#/tournee',
        }),
        kpi('Alertes en cours', String((d.alert_counts.critique || 0) + (d.alert_counts.attention || 0) + (d.alert_counts.info || 0)), {
          sub: d.alert_counts.critique ? `dont ${d.alert_counts.critique} critique(s)` : 'Aucune alerte critique', ic: 'bell',
          tone: d.alert_counts.critique ? 'danger' : d.alert_counts.attention ? 'warning' : 'success', href: '#/alertes',
        }),
        kpi('Transmissions non lues', String(d.badges.transmissions), { sub: 'sur les 3 derniers jours', ic: 'file-text', tone: d.badges.transmissions ? 'warning' : 'success', href: '#/transmissions?unread=1' }),
        kpi('Hydratation du jour', `${num(d.hydration.total_ml / 1000, 1)} L`, {
          sub: d.hydration.low ? `${d.hydration.low} résident(s) sous 50 % de l'objectif` : `${d.hydration.residents} résidents suivis`, ic: 'cup',
          tone: d.hydration.low ? 'warning' : '', href: '#/surveillance?tab=hydratation',
        })),

      h('div.dashboard-grid', null,
        // Colonne principale
        h('div.stack.gap-m', null,
          // Soins par créneau
          h('section.card', null,
            h('div.card-header', null, h('h2.card-title', null, icon('clipboard-check'), 'Soins de la journée'),
              h('a.btn.btn-sm.btn-ghost', { href: '#/tournee' }, 'Ouvrir la tournée', icon('chevron-right', 'icon-sm'))),
            h('div.card-body.stack.gap-s', null,
              Object.entries(d.care_by_slot).filter(([, v]) => v.planned).map(([slot, v]) => h('a.slot-progress', { href: `#/tournee?slot=${slot}`, class: { current: slot === d.current_slot } },
                h('div.row.between', null,
                  h('span.strong', null, slots[slot]?.label || slot, slot === d.current_slot ? h('span.badge.badge-primary.ml-s', null, 'En cours') : null),
                  h('span.small.tabular', null, `${v.done} / ${v.planned}`)),
                progress(v.done, v.planned, '', 'Soins validés'))),
              !d.care_total.planned ? h('div.muted.small', null, 'Aucun soin planifié.') : null)),

          // Alertes
          h('section.card', null,
            h('div.card-header', null, h('h2.card-title', null, icon('bell'), 'Alertes en cours'),
              h('a.btn.btn-sm.btn-ghost', { href: '#/alertes' }, 'Toutes les alertes', icon('chevron-right', 'icon-sm'))),
            h('div.card-body.stack.gap-s', null,
              d.alerts.length ? d.alerts.map((a) => alertItem(a, { onChange: load })) : empty('check-circle', 'Aucune alerte en cours', 'Tout est sous contrôle.'))),

          // Contentions : surveillance du moment
          restraintsCard(d.restraints || [], load),

          // Transmissions non lues
          h('section.card', null,
            h('div.card-header', null, h('h2.card-title', null, icon('file-text'), 'Transmissions à lire'),
              h('a.btn.btn-sm.btn-ghost', { href: '#/transmissions?unread=1' }, 'Tout voir', icon('chevron-right', 'icon-sm'))),
            d.transmissions.length
              ? h('div.list', null, d.transmissions.map((t) => h('a.list-item.unread', { href: t.resident_id ? `#/residents/${t.resident_id}?tab=transmissions` : '#/transmissions?unread=1' },
                h('div.list-item-main', null,
                  h('div.list-item-title.row.wrap.gap-s', null, t.target, priorityBadge(t.priority)),
                  h('div.list-item-meta', null, t.resident_id ? residentName(t, { civility: false, room: true }) : 'Transmission générale', ' · ', t.author, ' · ', relative(t.created_at)),
                  t.data ? h('div.small.text-2.truncate', null, t.data) : null),
                icon('chevron-right', 'muted'))))
              : h('div.card-body', null, empty('inbox', 'Vous êtes à jour', 'Aucune transmission non lue.')))),

        // Colonne latérale
        h('div.stack.gap-m', null,
          // Annonces
          d.announcements.length ? h('section.card', null,
            h('div.card-header', null, h('h2.card-title', null, icon('flag'), 'Annonces'),
              h('a.btn.btn-sm.btn-ghost', { href: '#/messages?tab=annonces' }, 'Tout voir')),
            h('div.list', null, d.announcements.map((a) => h('a.list-item', { href: '#/messages?tab=annonces', class: { unread: !a.is_read } },
              h('div.list-item-main', null,
                h('div.list-item-title.row.gap-s.wrap', null, a.pinned ? icon('pin', 'icon-sm') : null, a.title, a.priority === 'importante' ? badge('Important', 'warning') : null),
                h('div.list-item-meta', null, a.author, ' · ', relative(a.created_at))))))) : null,

          // Agenda du jour
          h('section.card.dash-agenda', null,
            h('div.card-header', null, h('h2.card-title', null, icon('calendar-check'), 'Agenda du jour'),
              h('a.btn.btn-sm.btn-ghost', { href: '#/agenda' }, 'Agenda', icon('chevron-right', 'icon-sm'))),
            d.agenda.today.length
              ? h('div', null, d.agenda.today.map((a) => appointmentItem(a, { compact: true, day: d.today })))
              : h('div.card-body', null, h('div.muted.small', null, 'Aucun rendez-vous aujourd\'hui', d.agenda.tomorrow_count ? ` · ${d.agenda.tomorrow_count} demain` : '', '.')),
            d.agenda.tomorrow_fasting.length ? h('div.card-body', null,
              h('div.callout.callout-warning.small', { attrs: { role: 'note' } }, icon('alert-triangle'),
                h('div', null, h('strong', null, 'À jeun demain matin : '),
                  d.agenda.tomorrow_fasting.map((a, i) => h('span', null, i ? ', ' : '', h('a', { href: `#/residents/${a.resident_id}?tab=agenda` }, `ch. ${a.resident_room || '–'}`), a.time ? ` (${a.time})` : ''))))) : null),

          // À surveiller
          h('section.card', null,
            h('div.card-header', null, h('h2.card-title', null, icon('eye'), 'Résidents à surveiller')),
            d.watch.length
              ? h('div.list', null, d.watch.map((r) => h('a.list-item', { href: `#/residents/${r.id}` },
                roomBadge(r.room),
                h('div.list-item-main', null,
                  h('div.list-item-title', null, residentName(r, { civility: false })),
                  h('div.row.wrap.gap-xs.mt-xs', null, riskBadges(r, { compact: true }), r.alerts_count ? badge(`${r.alerts_count} alerte${r.alerts_count > 1 ? 's' : ''}`, 'danger') : null)),
                icon('chevron-right', 'muted'))))
              : h('div.card-body', null, h('div.muted.small', null, 'Aucun résident à risque élevé.'))),

          // Équipe présente
          h('section.card', null,
            h('div.card-header', null, h('h2.card-title', null, icon('users'), 'Équipe du jour'),
              can('schedule.read') ? h('a.btn.btn-sm.btn-ghost', { href: '#/planning?tab=jour' }, 'Planning') : null),
            d.team.length ? h('div.card-body.stack.gap-s', null,
              ['M', 'J', 'S', 'N'].filter((code) => d.team.some((t) => t.shift_code === code)).map((code) => h('div', null,
                h('div.row.gap-s.mb-xs', null, shiftChip(code)),
                h('div.row.wrap.gap-s', null, d.team.filter((t) => t.shift_code === code).map((t) => h('span.team-member', { attrs: { title: userName(t) } },
                  avatar(t.first_name, t.last_name, 'avatar-sm'), h('span.small', null, `${t.first_name} ${t.last_name[0]}.`), h('span.tiny.muted', null, ROLE_LABEL[t.role] || '')))))))
              : h('div.card-body', null, h('div.muted.small', null, 'Planning du jour non renseigné.'))),

          // Anniversaires
          d.birthdays.length ? h('section.card.birthday-card', null,
            h('div.card-body.row.gap-m', null, icon('gift', 'icon-lg text-primary'),
              h('div', null, h('div.strong', null, 'Anniversaire aujourd\'hui'),
                d.birthdays.map((r) => h('div', null, h('a', { href: `#/residents/${r.id}` }, residentName(r, { civility: true })), ` — ${age(r.birth_date)} ans`))))) : null,

          // Rappels
          h('section.card.card-flat', null,
            h('div.card-body.small.stack.gap-xs', null,
              h('div.strong.row.gap-s', null, icon('info', 'icon-sm'), 'Rappels'),
              d.badges.protocols ? h('a', { href: '#/protocoles' }, `${d.badges.protocols} protocole(s) à lire ou relire`) : h('span.muted', null, 'Tous les protocoles sont lus.'),
              d.badges.swaps ? h('a', { href: '#/planning?tab=echanges' }, `${d.badges.swaps} demande(s) d'échange de poste en attente`) : null,
              d.badges.incidents ? h('a', { href: '#/evenements' }, `${d.badges.incidents} déclaration(s) d'événement à analyser`) : null,
              d.nutrition?.due ? h('a', { href: '#/nutrition' }, `${d.nutrition.due} pesée(s) à faire (${d.nutrition.weighed}/${d.nutrition.residents} résidents pesés ce mois-ci)`) : null,
              d.badges.nutrition ? h('a', { href: '#/nutrition?vue=reperage' }, `${d.badges.nutrition} résident(s) avec critères de dénutrition : bilan nutritionnel à réaliser`) : null,
              h('a', { href: '#/fin-de-poste' }, icon('check-circle', 'icon-sm'), ' Check-list de fin de poste'),
              h('a', { href: '#/imprimer/releve' }, icon('printer', 'icon-sm'), ' Imprimer la fiche de relève'))))));
  }

  ctx.setTitle('Accueil');
  ctx.on('sector', load);
  for (const ev of ['rt:alert', 'rt:transmission', 'rt:care', 'rt:announcement', 'rt:schedule', 'rt:appointment', 'rt:restraint', 'rt:nutrition']) ctx.on(ev, debounceLoad());
  function debounceLoad() {
    let t;
    return () => { clearTimeout(t); t = setTimeout(load, 600); };
  }
  const timer = setInterval(load, 5 * 60 * 1000);
  ctx.onCleanup(() => clearInterval(timer));

  root.append(h('div.page-loading', null, h('div.spinner')));
  await load();
  return root;
}
