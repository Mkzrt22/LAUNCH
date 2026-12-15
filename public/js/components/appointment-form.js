// Formulaire de rendez-vous : consultation, examen, hospitalisation programmée, sortie, visite…
import { h, icon } from '../core/dom.js';
import { state } from '../core/store.js';
import { api } from '../core/api.js';
import { modal, field, select, checkbox, withLoading, ok, residentSelect } from '../core/ui.js';
import { today, addDays } from '../core/format.js';
import { getResidents } from './residents-cache.js';

const REMINDERS = [['', 'Aucun rappel'], ['15', '15 min avant'], ['30', '30 min avant'], ['60', '1 h avant'], ['120', '2 h avant']];
const REPEATS = [['', 'Ne se répète pas'], ['week', 'Chaque semaine'], ['2weeks', 'Toutes les 2 semaines'], ['month', 'Chaque mois']];
const PLACEHOLDERS = {
  consultation: 'Ex. : Consultation cardiologie',
  examen: 'Ex. : Prise de sang, radiographie du bassin',
  hospitalisation: 'Ex. : Pose de prothèse de hanche',
  medecin: 'Ex. : Renouvellement d\'ordonnance',
  paramedical: 'Ex. : Kinésithérapie, pédicure',
  bien_etre: 'Ex. : Coiffeur — couleur',
  visite: 'Ex. : Visite de sa fille et de ses petits-enfants',
  sortie: 'Ex. : Déjeuner en famille',
  autre: 'Objet du rendez-vous',
};

/**
 * @param {{ appointment?: object, resident_id?: number, date?: string, kind?: string, onSaved?: Function }} options
 */
export async function openAppointmentForm(options = {}) {
  const a = options.appointment || null;
  const K = state.meta.appointment_kinds;
  const P = state.meta.appointment_prep;
  const residents = await getResidents();

  const resSel = residentSelect(residents, a?.resident_id || options.resident_id || '', { required: true });
  if (a) resSel.disabled = true;
  let kind = a?.kind || options.kind || 'consultation';
  const kindSel = select(Object.fromEntries(Object.entries(K).map(([k, v]) => [k, v.label])), kind);
  const kindHint = h('div.hint');
  const title = h('input.input', { value: a?.title || '', maxLength: 160, required: true });
  const practitioner = h('input.input', { value: a?.practitioner || '', maxLength: 120, placeholder: 'Ex. : Dr Morel' });
  const location = h('input.input', { value: a?.location || '', maxLength: 200, placeholder: 'Ex. : Hôpital — service de cardiologie, 2e étage' });
  const date = h('input.input', { type: 'date', value: a?.date || options.date || today(), required: true, min: addDays(today(), -31) });
  const time = h('input.input', { type: 'time', value: a?.time || '' });
  const departure = h('input.input', { type: 'time', value: a?.departure_time || '' });
  const multi = checkbox('Sur plusieurs jours (hospitalisation, séjour en famille…)', !!a?.end_date);
  const endDate = h('input.input', { type: 'date', value: a?.end_date || '' });
  const endTime = h('input.input', { type: 'time', value: a?.end_time || '' });
  const transport = select(state.meta.appointment_transports, a?.transport || 'aucun');
  const booked = checkbox('Transport réservé', !!a?.transport_booked);
  const escort = h('input.input', { value: a?.escort || '', maxLength: 120, placeholder: 'Ex. : sa fille, un(e) soignant(e), seul(e)' });
  const notes = h('textarea.textarea', { rows: 2, maxLength: 2000, placeholder: 'Consignes particulières (ex. : apporter le dernier bilan, prévoir un change)' });
  notes.value = a?.notes || '';
  const remind = select(REMINDERS, a ? (a.remind_minutes ?? '') : String(K[kind].remind ?? ''));
  const repeat = select(REPEATS, '');
  const repeatCount = h('input.input', { type: 'number', min: 2, max: 52, value: 4, attrs: { 'aria-label': 'Nombre de rendez-vous' } });

  // Préparation : éléments cochés = à préparer pour ce rendez-vous
  let prepTouched = !!a;
  const prepBoxes = Object.fromEntries(Object.entries(P).map(([k, def]) => {
    const box = checkbox(def.label, a ? k in a.prep : K[kind].prep.includes(k), () => { prepTouched = true; });
    if (def.hint) box.title = def.hint;
    return [k, box];
  }));

  const externalOnly = [];
  const block = (...nodes) => { const el = h('div.span-2.form-grid.form-subgrid', null, ...nodes); return el; };
  const transportBlock = block(
    field('Heure de départ', departure, { hint: 'Prise en charge par le transport ou la famille' }),
    field('Transport', transport),
    h('div.field.field-check', null, booked),
    field('Accompagnant', escort));
  externalOnly.push(transportBlock);
  const endBlock = block(field('Date de retour', endDate), field('Heure de retour', endTime));

  const repeatBlock = a ? null : block(
    field('Répétition', repeat),
    field('Nombre de rendez-vous', repeatCount, { hint: 'Toute la série est créée d\'un coup (52 au maximum)' }));

  function refresh() {
    const def = K[kind];
    kindHint.textContent = def.hint || '';
    title.placeholder = PLACEHOLDERS[kind] || '';
    for (const el of externalOnly) el.hidden = !def.external;
    endBlock.hidden = !multi.input.checked;
    if (repeatBlock) repeatCount.closest('.field').hidden = !repeat.value;
  }
  kindSel.addEventListener('change', () => {
    kind = kindSel.value;
    if (!prepTouched) for (const [k, box] of Object.entries(prepBoxes)) box.input.checked = K[kind].prep.includes(k);
    if (!a) remind.value = String(K[kind].remind ?? '');
    refresh();
  });
  multi.input.addEventListener('change', () => {
    if (multi.input.checked && !endDate.value) endDate.value = addDays(date.value || today(), 1);
    refresh();
  });
  repeat.addEventListener('change', refresh);

  const error = h('div.callout.callout-danger', { hidden: true, attrs: { role: 'alert' } });
  const btn = h('button.btn.btn-primary', null, icon('check'), a ? 'Enregistrer' : 'Ajouter à l\'agenda');
  const m = modal({
    title: a ? 'Modifier le rendez-vous' : 'Nouveau rendez-vous',
    size: 'lg',
    body: h('div.stack', null,
      error,
      h('div.form-grid', null,
        field('Résident', resSel, { required: true }),
        field('Type', kindSel, {}),
        h('div.span-2', null, kindHint),
        field('Motif', title, { required: true, cls: 'span-2' }),
        field('Praticien / intervenant', practitioner),
        field('Lieu', location),
        field('Date', date, { required: true }),
        field('Heure', time, { hint: 'Laisser vide si l\'heure n\'est pas connue' }),
        h('div.span-2', null, multi),
        endBlock,
        transportBlock,
        h('fieldset.field.span-2.prep-fieldset', null,
          h('legend', null, 'Préparation à prévoir'),
          h('div.prep-grid', null, Object.values(prepBoxes))),
        field('Consignes', notes, { cls: 'span-2' }),
        field('Rappel sur les téléphones de l\'équipe', remind, { hint: 'Avant le départ, ou avant le rendez-vous s\'il n\'y a pas de départ' }),
        repeatBlock),
      a?.series_id ? h('p.tiny.muted', null, icon('repeat', 'icon-sm'), ' Ce rendez-vous fait partie d\'une série : seule cette date est modifiée.') : null),
    footer: [h('button.btn', { onClick: () => m.close() }, 'Annuler'), btn],
  });
  refresh();

  btn.addEventListener('click', () => withLoading(btn, async () => {
    error.hidden = true;
    const fail = (msg, el) => { error.replaceChildren(icon('alert'), h('div', null, msg)); error.hidden = false; el?.focus(); return null; };
    if (!resSel.value) return fail('Choisissez le résident.', resSel);
    if (!title.value.trim()) return fail('Indiquez le motif du rendez-vous.', title);
    if (!date.value) return fail('Indiquez la date.', date);
    const external = K[kind].external;
    const prep = {};
    for (const [k, box] of Object.entries(prepBoxes)) if (box.input.checked) prep[k] = a ? !!a.prep[k] : false;
    const body = {
      kind,
      title: title.value.trim(),
      practitioner: practitioner.value.trim() || null,
      location: location.value.trim() || null,
      date: date.value,
      time: time.value || null,
      end_date: multi.input.checked ? endDate.value || null : null,
      end_time: multi.input.checked ? endTime.value || null : null,
      departure_time: external ? departure.value || null : null,
      transport: external ? transport.value : 'aucun',
      transport_booked: external && transport.value !== 'aucun' ? booked.input.checked : false,
      escort: external ? escort.value.trim() || null : null,
      prep,
      notes: notes.value.trim() || null,
      remind_minutes: remind.value === '' ? null : Number(remind.value),
    };
    if (body.departure_time && body.time && body.departure_time > body.time) return fail('L\'heure de départ doit précéder l\'heure du rendez-vous.', departure);
    if (body.end_date && body.end_date < body.date) return fail('La date de retour ne peut pas précéder la date de départ.', endDate);
    if (body.remind_minutes !== null && !body.time && !body.departure_time) return fail('Pour recevoir un rappel, indiquez l\'heure du rendez-vous ou du départ.', time);
    try {
      let res;
      if (a) {
        res = await api.patch(`/agenda/${a.id}`, body);
        ok('Rendez-vous modifié');
      } else {
        body.resident_id = Number(resSel.value);
        if (repeat.value) body.repeat = { every: repeat.value, count: Number(repeatCount.value) };
        res = await api.post('/agenda', body, { queue: 'Nouveau rendez-vous' });
        if (!res.queued) ok(res.created > 1 ? `${res.created} rendez-vous ajoutés à l'agenda` : 'Rendez-vous ajouté à l\'agenda');
      }
      m.close();
      options.onSaved?.(res);
    } catch (err) {
      fail(err.message);
    }
    return null;
  }));
  return m;
}
