// Affichage d'un rendez-vous de l'agenda (liste du jour, fiche résident, tableau de bord)
// avec la préparation à cocher et les actions (réalisé, modifier, annuler…).
import { h, icon } from '../core/dom.js';
import { state, can } from '../core/store.js';
import { api } from '../core/api.js';
import { modal, field, badge, roomBadge, withLoading, ok, fail, confirm, checkbox } from '../core/ui.js';
import { residentName, shortDate, dayLabel, today, plural } from '../core/format.js';
import { openAppointmentForm } from './appointment-form.js';

const STATUS_TONE = { prevu: 'info', fait: 'success', annule: 'neutral' };

export const kindDef = (k) => state.meta.appointment_kinds?.[k] || { label: k, icon: 'calendar' };

/** Libellé horaire : « 14:30 », « Journée », « jusqu'au ven. 7 juil. » */
export function whenText(a, { day = null } = {}) {
  if (a.end_date && a.end_date !== a.date) {
    if (day && day > a.date && day < a.end_date) return 'Absent(e) toute la journée';
    if (day && day === a.end_date) return a.end_time ? `Retour vers ${a.end_time}` : 'Retour prévu';
    return `${a.time ? `${a.time} · ` : ''}jusqu'au ${shortDate(a.end_date)}`;
  }
  if (!a.time) return 'Dans la journée';
  return a.end_time ? `${a.time} – ${a.end_time}` : a.time;
}

/** Petits indicateurs : à jeun, transport, préparation */
export function appointmentFlags(a) {
  const prepKeys = Object.keys(a.prep || {});
  const done = prepKeys.filter((k) => a.prep[k]).length;
  return [
    'a_jeun' in (a.prep || {}) && a.status === 'prevu' ? badge('À jeun', 'warning', 'alert-triangle') : null,
    a.departure_time && a.status === 'prevu' ? badge(`Départ ${a.departure_time}`, 'primary', 'clock') : null,
    a.transport && a.transport !== 'aucun' ? badge(state.meta.appointment_transports[a.transport] + (a.transport_booked ? '' : ' à réserver'), a.transport_booked ? 'neutral' : 'warning', 'truck') : null,
    prepKeys.length && a.status === 'prevu' ? badge(`Préparation ${done}/${prepKeys.length}`, done === prepKeys.length ? 'success' : 'neutral', 'clipboard-check') : null,
  ].filter(Boolean);
}

/** Saisie du retour quand le rendez-vous est réalisé */
export function markDone(a, onChange) {
  const outcome = h('textarea.textarea', { rows: 4, placeholder: 'Ex. : examen réalisé, compte rendu remis à l\'infirmière, nouveau rendez-vous dans 3 mois…' });
  const btn = h('button.btn.btn-success', null, icon('check'), 'Enregistrer');
  const m = modal({
    title: `${kindDef(a.kind).label} réalisé(e)`,
    body: h('div.stack', null,
      h('p.small.muted', null, `${residentName(a, { civility: true, room: true })} — ${a.title}`),
      field('Retour, consignes à transmettre', outcome, { hint: 'Une transmission ciblée reste nécessaire pour toute information de soins importante.' })),
    footer: [h('button.btn', { onClick: () => m.close() }, 'Annuler'), btn],
  });
  btn.addEventListener('click', () => withLoading(btn, async () => {
    const res = await api.post(`/agenda/${a.id}/done`, { outcome: outcome.value.trim() || null }, { queue: 'Rendez-vous réalisé' });
    if (!res.queued) ok('Rendez-vous noté comme réalisé');
    m.close();
    onChange?.(res);
  }));
}

/** Annulation avec motif, et option « annuler aussi les suivants » pour une série */
export function cancelAppointment(a, onChange) {
  const reason = h('input.input', { maxLength: 300, placeholder: 'Ex. : reporté par le cabinet, résident hospitalisé…' });
  const series = a.series_id ? checkbox('Annuler aussi les rendez-vous suivants de cette série', false) : null;
  const btn = h('button.btn.btn-danger', null, 'Annuler le rendez-vous');
  const m = modal({
    title: 'Annuler le rendez-vous',
    size: 'sm',
    body: h('div.stack', null,
      h('p.small', null, `${residentName(a, { civility: true, room: true })} — ${a.title}, ${dayLabel(a.date).toLowerCase()}${a.time ? ` à ${a.time}` : ''}`),
      field('Motif', reason),
      series),
    footer: [h('button.btn', { onClick: () => m.close() }, 'Retour'), btn],
  });
  btn.addEventListener('click', () => withLoading(btn, async () => {
    const res = await api.post(`/agenda/${a.id}/cancel`, { reason: reason.value.trim() || null, series: !!series?.input.checked });
    ok(res.cancelled > 1 ? `${res.cancelled} rendez-vous annulés` : 'Rendez-vous annulé');
    m.close();
    onChange?.(res);
  }));
}

async function removeAppointment(a, onChange) {
  let series = false;
  if (a.series_id) {
    const box = checkbox('Supprimer aussi les rendez-vous suivants de cette série', false);
    const okDel = await new Promise((resolve) => {
      let result = false;
      const m = modal({
        title: 'Supprimer le rendez-vous', size: 'sm',
        body: h('div.stack', null, h('p', null, 'Supprimer définitivement ce rendez-vous saisi par erreur ?'), box),
        footer: [h('button.btn', { onClick: () => m.close() }, 'Annuler'), h('button.btn.btn-danger', { onClick: () => { result = true; m.close(); } }, 'Supprimer')],
        onClose: () => resolve(result),
      });
    });
    if (!okDel) return;
    series = box.input.checked;
  } else if (!await confirm('Supprimer définitivement ce rendez-vous saisi par erreur ?', { okLabel: 'Supprimer', danger: true, detail: 'Pour un rendez-vous qui n\'a pas eu lieu, préférez « Annuler » : il restera visible dans l\'historique.' })) {
    return;
  }
  try {
    const res = await api.del(`/agenda/${a.id}${series ? '?series=1' : ''}`);
    ok(res.deleted > 1 ? `${res.deleted} rendez-vous supprimés` : 'Rendez-vous supprimé');
    onChange?.(res);
  } catch (err) { fail(err); }
}

/**
 * @param {object} a rendez-vous (API /agenda)
 * @param {{ showResident?: boolean, onChange?: Function, day?: string, compact?: boolean }} opts
 */
export function appointmentItem(a, { showResident = true, onChange, day = null, compact = false } = {}) {
  const def = kindDef(a.kind);
  const writable = can('agenda.write');
  const external = def.external;
  const past = (a.end_date || a.date) < today();

  // Préparation : cases à cocher enregistrées immédiatement
  const prepKeys = Object.keys(a.prep || {});
  const prepList = prepKeys.length && a.status === 'prevu' && !compact
    ? h('ul.appt-prep', { attrs: { 'aria-label': 'Préparation' } }, prepKeys.map((k) => {
      const box = checkbox(state.meta.appointment_prep[k]?.label || k, !!a.prep[k], async (checked) => {
        box.input.disabled = true;
        try {
          const res = await api.post(`/agenda/${a.id}/prep`, { item: k, done: checked }, { queue: 'Préparation du rendez-vous' });
          if (!res.queued) a.prep = res.prep;
          if (checked && navigator.vibrate) navigator.vibrate(15);
        } catch (err) {
          box.input.checked = !checked;
          fail(err);
        } finally { box.input.disabled = !writable; }
      }, { disabled: !writable });
      return h('li', { class: { done: !!a.prep[k], fasting: k === 'a_jeun' } }, box);
    }))
    : null;

  const actions = [];
  if (!compact && writable) {
    if (a.status === 'prevu') {
      actions.push(h('button.btn.btn-sm.btn-success', { onClick: () => markDone(a, onChange) }, icon('check', 'icon-sm'), 'Réalisé'));
      actions.push(h('button.btn.btn-sm', { onClick: () => openAppointmentForm({ appointment: a, onSaved: onChange }) }, icon('edit', 'icon-sm'), 'Modifier'));
      if (external) actions.push(h('a.btn.btn-sm', { href: `#/imprimer/dlu/${a.resident_id}?rdv=${a.id}`, attrs: { title: 'Imprimer le dossier de liaison d\'urgence pour ce rendez-vous' } }, icon('printer', 'icon-sm'), 'DLU'));
      actions.push(h('button.btn.btn-sm.btn-ghost', { onClick: () => cancelAppointment(a, onChange) }, icon('x', 'icon-sm'), 'Annuler'));
    } else {
      actions.push(h('button.btn.btn-sm.btn-ghost', {
        onClick: async (e) => withLoading(e.currentTarget, async () => { await api.post(`/agenda/${a.id}/reopen`); ok('Rendez-vous remis à « prévu »'); onChange?.(); }),
      }, icon('refresh', 'icon-sm'), 'Rouvrir'));
    }
    if (can('agenda.delete')) actions.push(h('button.btn.btn-sm.btn-ghost.btn-icon', { attrs: { 'aria-label': 'Supprimer le rendez-vous', title: 'Supprimer' }, onClick: () => removeAppointment(a, onChange) }, icon('trash', 'icon-sm')));
  }

  const meta = [
    a.practitioner,
    a.location,
    a.escort ? `Accompagnant : ${a.escort}` : null,
  ].filter(Boolean).join(' · ');

  return h('article.appt', { class: { [`appt-${a.status}`]: true, compact, overdue: a.status === 'prevu' && past } },
    h('div.appt-time', null,
      h('span.appt-hour', null, whenText(a, { day })),
      a.departure_time && a.status === 'prevu' && !compact ? h('span.tiny.muted', null, `départ ${a.departure_time}`) : null),
    h('div.appt-main', null,
      showResident ? h('div.row.gap-s.wrap.appt-who', null,
        roomBadge(a.resident_room, 'avatar-sm'),
        h('a.strong', { href: `#/residents/${a.resident_id}?tab=agenda` }, residentName(a, { civility: false }))) : null,
      h('div.appt-title', null,
        h('span.appt-kind', { attrs: { title: def.label } }, icon(def.icon || 'calendar', 'icon-sm')),
        h('span.appt-title-text', null, h('span.sr-only', null, `${def.label} : `), a.title)),
      meta && !compact ? h('div.small.muted', null, meta) : null,
      h('div.row.wrap.gap-xs', null,
        a.status !== 'prevu' ? badge(state.meta.appointment_status[a.status], STATUS_TONE[a.status], a.status === 'fait' ? 'check' : 'x') : null,
        a.status === 'prevu' && past ? badge('À clôturer', 'warning') : null,
        appointmentFlags(a),
        a.series_id && !compact ? h('span.badge', { attrs: { title: 'Rendez-vous répété' } }, icon('repeat', 'icon-sm'), 'Série') : null),
      a.notes && !compact ? h('div.small.appt-notes', null, icon('info', 'icon-sm'), h('span', null, a.notes)) : null,
      prepList,
      a.status === 'fait' && a.outcome && !compact ? h('div.small.appt-outcome', null, h('strong', null, 'Retour : '), a.outcome,
        a.done_by_name ? h('span.muted', null, ` — ${a.done_by_name}`) : null) : null,
      a.status === 'annule' && a.cancel_reason && !compact ? h('div.small.muted', null, `Motif d'annulation : ${a.cancel_reason}`) : null,
      actions.length ? h('div.row.wrap.gap-xs.appt-actions', null, actions) : null));
}

/** Résumé d'une liste de rendez-vous : « 3 rendez-vous · 2 départs · 1 à jeun » */
export function agendaSummary(list) {
  const active = list.filter((a) => a.status === 'prevu');
  const departures = active.filter((a) => kindDef(a.kind).external).length;
  const fasting = active.filter((a) => 'a_jeun' in a.prep).length;
  return [
    plural(list.length, 'rendez-vous', 'rendez-vous'),
    departures ? plural(departures, 'sortie de l\'établissement', 'sorties de l\'établissement') : null,
    fasting ? `${fasting} à jeun` : null,
  ].filter(Boolean).join(' · ');
}
