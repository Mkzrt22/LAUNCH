// Contentions : carte de suivi (état, prochain contrôle), contrôle de surveillance en un geste ou détaillé,
// prescription, reconduction, arrêt et historique.
import { h, icon } from '../core/dom.js';
import { state, can } from '../core/store.js';
import { api } from '../core/api.js';
import { modal, field, select, checkbox, switchInput, segmented, badge, roomBadge, withLoading, ok, fail, toast, residentSelect, promptText, spinner, errorBox } from '../core/ui.js';
import { residentName, time, dateTime, relative, today, plural, date as fmtDate, localDateTimeInput, inputToIso } from '../core/format.js';
import { getResidents } from './residents-cache.js';

export const typeDef = (t) => state.meta.restraint_types?.[t] || { label: 'Contention', hint: '' };
const CHECK_ITEMS = () => state.meta.restraint_check_items || {};
const vibrate = (ms = 15) => { try { navigator.vibrate?.(ms); } catch { /* non pris en charge */ } };

/** Durée lisible : « 12 min », « 1 h 05 » */
export function duration(min) {
  if (min < 60) return `${min} min`;
  const hh = Math.floor(min / 60);
  const mm = min % 60;
  return mm ? `${hh} h ${String(mm).padStart(2, '0')}` : `${hh} h`;
}

const sameDay = (iso) => iso && today(new Date(iso)) === today();
/** « 14:05 » aujourd'hui, sinon « 16/12 à 14:05 » */
const when = (iso) => (sameDay(iso) ? time(iso) : `${fmtDate(today(new Date(iso))).slice(0, 5)} à ${time(iso)}`);

/** Degré d'urgence (tri) : contrôle en retard > mobilisation en retard > prescription échue > en place > retirée */
export function urgency(r) {
  if (r.status !== 'active') return -1;
  if (r.applied && r.overdue_minutes > 0) return 5;
  if (r.applied && r.release_overdue_minutes > 0) return 4;
  if (r.expired) return 3;
  if (r.applied) return 2;
  return r.annex_due ? 1 : 0;
}

/** Indicateurs de suivi d'une contention */
export function restraintBadges(r, { compact = false } = {}) {
  if (r.status !== 'active') return [badge('Arrêtée', 'neutral', 'x')];
  const out = [];
  out.push(r.applied ? badge('En place', 'warning', 'lock') : badge('Retirée', 'neutral', 'unlock'));
  if (r.applied && r.due_at) {
    out.push(r.overdue_minutes > 0
      ? badge(`Contrôle en retard de ${duration(r.overdue_minutes)}`, 'danger', 'clock')
      : badge(`Prochain contrôle ${time(r.due_at)}`, 'info', 'clock'));
  }
  if (r.applied && r.release_due_at) {
    out.push(r.release_overdue_minutes > 0
      ? badge('Détacher et mobiliser maintenant', 'danger', 'walk')
      : badge(`Mobiliser avant ${time(r.release_due_at)}`, 'neutral', 'walk'));
  }
  if (r.expired) out.push(badge('Prescription échue : à réévaluer', 'danger', 'alert-triangle'));
  else if (!compact && r.expires_in_minutes <= 6 * 60) out.push(badge(`Prescription jusqu'à ${when(r.valid_until)}`, 'warning', 'file-text'));
  if (!compact) {
    if (r.annex_due) out.push(badge(r.annex_date ? 'Annexe au contrat à réévaluer' : 'Annexe au contrat à établir', 'warning', 'file-text'));
    if (!r.informed_resident && !r.informed_family) out.push(badge('Information du résident et des proches à faire', 'warning', 'info'));
  }
  return out;
}

// ── Actions ───────────────────────────────────────────────────────────

/** Contrôle « rien à signaler » en un geste : les points d'état sont conformes */
export async function quickCheck(r, onChange, btn) {
  const items = Object.fromEntries(Object.entries(CHECK_ITEMS()).filter(([, d]) => d.kind === 'state').map(([k]) => [k, true]));
  return withLoading(btn, async () => {
    try {
      const res = await api.post(`/restraints/${r.id}/checks`, { items }, { queue: 'Contrôle de contention' });
      vibrate();
      if (!res.queued) ok(`Contrôle enregistré — ${residentName(r, { civility: true, room: true })}`);
      onChange?.(res);
    } catch (err) { fail(err); }
  });
}

/** Pose ou retrait du dispositif */
export async function toggleApplied(r, onChange, btn) {
  return withLoading(btn, async () => {
    try {
      const res = await api.post(`/restraints/${r.id}/apply`, { applied: !r.applied }, { queue: r.applied ? 'Retrait de contention' : 'Pose de contention' });
      vibrate();
      if (res.warning) toast(res.warning, 'warning', { duration: 8000 });
      else if (!res.queued) ok(r.applied ? 'Contention retirée' : 'Contention mise en place');
      onChange?.(res);
    } catch (err) { fail(err); }
  });
}

/** Contrôle détaillé : état constaté, soins proposés, observation */
export function openCheckForm(r, { onSaved } = {}) {
  const defs = CHECK_ITEMS();
  const states = Object.entries(defs).filter(([, d]) => d.kind === 'state');
  const actions = Object.entries(defs).filter(([, d]) => d.kind === 'action');
  const values = Object.fromEntries(states.map(([k]) => [k, true]));
  const warn = h('div.callout.callout-danger', { hidden: true, attrs: { role: 'alert' } });
  const refreshWarn = () => {
    const bad = states.filter(([k]) => values[k] === false);
    warn.hidden = !bad.length;
    if (!bad.length) return;
    warn.replaceChildren(icon('alert-triangle'), h('div', null,
      values.respiration === false
        ? h('strong', null, 'Urgence : desserrez ou retirez immédiatement la contention et appelez l\'infirmier(e).')
        : h('strong', null, 'Prévenez l\'infirmier(e) : une alerte sera créée pour l\'équipe.'),
      h('div.small', null, 'Décrivez ce que vous avez constaté et ce que vous avez fait.')));
  };
  const stateRows = states.map(([k, d]) => {
    const row = h('div.check-row', null, h('span.check-label', { id: `chk-${k}` }, d.label, d.critical ? h('span.sr-only', null, ' (vital)') : null));
    const seg = segmented([['ok', 'Conforme'], ['ko', 'Problème']], 'ok', (v) => {
      values[k] = v === 'ok';
      row.classList.toggle('bad', v === 'ko');
      refreshWarn();
    }, { cls: 'segmented-sm' });
    seg.setAttribute('aria-labelledby', `chk-${k}`);
    row.append(seg);
    return row;
  });
  const actionBoxes = Object.fromEntries(actions.map(([k, d]) => [k, checkbox(d.label, false)]));
  if (r.release_overdue_minutes > 0) actionBoxes.mobilisation?.classList.add('highlight');
  const error = h('div.callout.callout-danger', { hidden: true, attrs: { role: 'alert' } });
  const still = switchInput('La contention reste en place après ce contrôle', true);
  const comment = h('textarea.textarea', { rows: 3, maxLength: 1000, placeholder: 'Ex. : rougeur à la taille, ceinture desserrée d\'un cran ; résident agité, IDE prévenue' });
  comment.addEventListener('input', () => { if (comment.value.trim()) error.hidden = true; });
  const at = h('input.input', { type: 'datetime-local', value: localDateTimeInput(), max: localDateTimeInput(), min: localDateTimeInput(new Date(Date.now() - 12 * 3600e3)) });
  const late = h('details.small', null, h('summary', null, 'Saisie différée (contrôle fait plus tôt)'), field('Heure du contrôle', at));
  const btn = h('button.btn.btn-primary', null, icon('check'), 'Enregistrer le contrôle');
  const m = modal({
    title: 'Contrôle de la contention',
    size: 'lg',
    body: h('div.stack', null,
      h('div.row.gap-s.wrap', null, roomBadge(r.resident_room, 'avatar-sm'), h('strong', null, residentName(r, { civility: true })),
        h('span.muted', null, `· ${typeDef(r.type).label}`)),
      r.last_check_at ? h('p.small.muted', null, `Dernier contrôle ${relative(r.last_check_at)}.`) : null,
      error,
      h('fieldset.prep-fieldset', null, h('legend', null, 'État constaté'), h('div.check-rows', null, stateRows)),
      warn,
      h('fieldset.prep-fieldset', null, h('legend', null, 'Soins proposés'), h('div.prep-grid', null, Object.values(actionBoxes)),
        r.release_minutes ? h('p.tiny.muted', null, `Détacher et mobiliser au moins toutes les ${duration(r.release_minutes)}.`) : null),
      field('Observation', comment, { hint: 'Obligatoire en cas de problème' }),
      still,
      late),
    footer: [h('button.btn', { onClick: () => m.close() }, 'Annuler'), btn],
  });
  btn.addEventListener('click', () => withLoading(btn, async () => {
    error.hidden = true;
    const items = { ...values };
    for (const [k, box] of Object.entries(actionBoxes)) if (box.input.checked) items[k] = true;
    const problem = states.some(([k]) => values[k] === false);
    if (problem && !comment.value.trim()) {
      error.replaceChildren(icon('alert'), h('div', null, 'Décrivez le problème constaté.'));
      error.hidden = false;
      comment.focus();
      return;
    }
    const body = { items, comment: comment.value.trim() || null, still_applied: still.input.checked };
    if (late.open && at.value) body.checked_at = inputToIso(at.value);
    try {
      const res = await api.post(`/restraints/${r.id}/checks`, body, { queue: 'Contrôle de contention' });
      vibrate(problem ? [30, 60, 30] : 15);
      if (!res.queued) ok(problem ? 'Contrôle enregistré — alerte transmise à l\'équipe' : 'Contrôle enregistré');
      m.close();
      onSaved?.(res);
    } catch (err) {
      error.replaceChildren(icon('alert'), h('div', null, err.message));
      error.hidden = false;
    }
  }));
  return m;
}

const VALIDITY = [['24', '24 h (recommandé)'], ['48', '48 h'], ['72', '72 h'], ['168', '7 jours']];
const CHECK_FREQ = [['30', 'Toutes les 30 min'], ['60', 'Toutes les heures (recommandé)'], ['90', 'Toutes les 1 h 30'], ['120', 'Toutes les 2 h'], ['180', 'Toutes les 3 h'], ['240', 'Toutes les 4 h']];
const RELEASE_FREQ = [['', 'Sans objet'], ['60', 'Toutes les heures'], ['120', 'Toutes les 2 h'], ['180', 'Toutes les 3 h'], ['240', 'Toutes les 4 h']];

/** Prescription (création ou modification) */
export async function openRestraintForm({ restraint: r = null, resident_id = null, onSaved } = {}) {
  const T = state.meta.restraint_types;
  const residents = await getResidents();
  const resSel = residentSelect(residents, r?.resident_id || resident_id || '', { required: true });
  if (r) resSel.disabled = true;
  let type = r?.type || 'barrieres';
  const typeSel = select(Object.fromEntries(Object.entries(T).map(([k, v]) => [k, v.label])), type);
  if (r) typeSel.disabled = true;
  const typeHint = h('div.hint');
  const details = h('input.input', { value: r?.details || '', maxLength: 300, placeholder: 'Ex. : deux barrières complètes, ceinture pelvienne' });
  const period = select(state.meta.restraint_periods, r?.period || 'nuit');
  const periodDetails = h('input.input', { value: r?.period_details || '', maxLength: 200, placeholder: 'Ex. : du coucher au lever, de 14 h à 18 h' });
  const reason = h('textarea.textarea', { rows: 3, maxLength: 2000, placeholder: 'Risque précis justifiant la mesure (ex. : se lève seul(e) sans pouvoir tenir debout, 3 chutes en 2 mois)' });
  reason.value = r?.reason || '';
  const alternatives = h('textarea.textarea', { rows: 3, maxLength: 2000, placeholder: 'Mesures essayées ou écartées, et pourquoi' });
  alternatives.value = r?.alternatives || '';
  const altChips = h('div.chips', null, state.meta.restraint_alternatives.map((txt) => h('button.chip', {
    type: 'button',
    onClick: () => {
      const lines = alternatives.value.split('\n').map((l) => l.trim()).filter(Boolean);
      if (!lines.includes(txt)) alternatives.value = [...lines, txt].join('\n');
      alternatives.focus();
    },
  }, icon('plus', 'icon-sm'), txt)));
  const prescriber = h('input.input', { value: r?.prescriber || '', maxLength: 120, required: true, placeholder: 'Ex. : Dr Leclerc' });
  const prescribedAt = h('input.input', { type: 'datetime-local', value: localDateTimeInput(), max: localDateTimeInput() });
  const validity = select(VALIDITY, '24');
  const checkFreq = select(CHECK_FREQ, String(r?.check_minutes || 60));
  const releaseFreq = select(RELEASE_FREQ, r ? String(r.release_minutes ?? '') : String(T[type].release ?? ''));
  const informedResident = checkbox('Le résident a été informé (raisons et buts de la mesure)', !!r?.informed_resident);
  const informedFamily = checkbox('Les proches ou la personne de confiance ont été informés', !!r?.informed_family);
  const consent = h('textarea.textarea', { rows: 2, maxLength: 2000, placeholder: 'Ex. : accord de la fille (personne de confiance) par téléphone le…' });
  consent.value = r?.consent_notes || '';
  const annex = h('input.input', { type: 'date', value: r?.annex_date || '', max: today() });
  const applyNow = r ? null : checkbox('Mettre en place maintenant', false);

  resSel.addEventListener('change', () => {
    const res = residents.find((x) => String(x.id) === resSel.value);
    if (res?.doctor_name && !prescriber.value) prescriber.value = res.doctor_name;
  });
  if (!r && resident_id) {
    const res = residents.find((x) => x.id === Number(resident_id));
    if (res?.doctor_name) prescriber.value = res.doctor_name;
  }
  const refresh = () => { typeHint.textContent = T[type].hint || ''; };
  typeSel.addEventListener('change', () => {
    type = typeSel.value;
    releaseFreq.value = String(T[type].release ?? '');
    refresh();
  });
  refresh();

  const error = h('div.callout.callout-danger', { hidden: true, attrs: { role: 'alert' } });
  const btn = h('button.btn.btn-primary', null, icon('check'), r ? 'Enregistrer' : 'Enregistrer la prescription');
  const m = modal({
    title: r ? 'Modifier la contention' : 'Nouvelle contention',
    size: 'lg',
    body: h('div.stack', null,
      r ? null : h('div.callout.callout-info', { attrs: { role: 'note' } }, icon('info'),
        h('div.small', null, 'La contention reste une mesure d\'exception : prescription médicale motivée, après échec des alternatives, '
          + 'surveillance programmée et réévaluation au moins toutes les 24 h (recommandations ANAES/HAS). Les barrières de lit relevées sont une contention.')),
      error,
      h('div.form-grid', null,
        field('Résident', resSel, { required: true }),
        field('Dispositif', typeSel, { required: true }),
        h('div.span-2', null, typeHint),
        field('Précisions sur le matériel', details, { cls: 'span-2' }),
        field('Période', period),
        field('Horaires', periodDetails),
        field('Motif (risque justifiant la mesure)', reason, { required: true, cls: 'span-2' }),
        field('Alternatives essayées', alternatives, { required: true, cls: 'span-2', hint: 'Touchez une proposition pour l\'ajouter' }),
        h('div.span-2', null, altChips),
        field('Médecin prescripteur', prescriber, { required: true }),
        r ? h('div.field', null, h('span.label', null, 'Prescription en cours'), h('div.small', null, `Du ${dateTime(r.prescribed_at)} au ${dateTime(r.valid_until)}`),
          h('div.hint', null, 'Pour la prolonger, utilisez « Reconduire ».'))
          : field('Date et heure de la prescription', prescribedAt),
        r ? null : field('Validité', validity, { hint: 'À réévaluer au plus tard à l\'échéance' }),
        field('Surveillance', checkFreq, { hint: 'Respiration, peau, installation, confort' }),
        field('Détacher et mobiliser', releaseFreq, { hint: 'Change, boisson, marche ou installation différente' }),
        h('fieldset.field.span-2.prep-fieldset', null,
          h('legend', null, 'Information et consentement'),
          informedResident, informedFamily,
          field('Précisions', consent)),
        field('Annexe au contrat de séjour signée le', annex, { hint: 'À réévaluer au moins tous les 6 mois' }),
        applyNow ? h('div.field.field-check', null, applyNow) : null)),
    footer: [h('button.btn', { onClick: () => m.close() }, 'Annuler'), btn],
  });

  btn.addEventListener('click', () => withLoading(btn, async () => {
    error.hidden = true;
    const failMsg = (msg, el) => { error.replaceChildren(icon('alert'), h('div', null, msg)); error.hidden = false; el?.focus(); };
    if (!resSel.value) return failMsg('Choisissez le résident.', resSel);
    if (!reason.value.trim()) return failMsg('Indiquez le motif de la contention.', reason);
    if (!alternatives.value.trim()) return failMsg('Indiquez les alternatives essayées.', alternatives);
    if (!prescriber.value.trim()) return failMsg('Indiquez le médecin prescripteur.', prescriber);
    const body = {
      details: details.value.trim() || null,
      period: period.value,
      period_details: periodDetails.value.trim() || null,
      reason: reason.value.trim(),
      alternatives: alternatives.value.trim(),
      prescriber: prescriber.value.trim(),
      check_minutes: Number(checkFreq.value),
      release_minutes: releaseFreq.value ? Number(releaseFreq.value) : null,
      informed_resident: informedResident.input.checked,
      informed_family: informedFamily.input.checked,
      consent_notes: consent.value.trim() || null,
      annex_date: annex.value || null,
    };
    try {
      let res;
      if (r) {
        res = await api.patch(`/restraints/${r.id}`, body);
        ok('Contention modifiée');
      } else {
        Object.assign(body, {
          resident_id: Number(resSel.value), type,
          prescribed_at: inputToIso(prescribedAt.value) || null,
          validity_hours: Number(validity.value),
          applied: applyNow.input.checked,
        });
        res = await api.post('/restraints', body);
        ok('Prescription de contention enregistrée');
      }
      m.close();
      onSaved?.(res);
    } catch (err) { failMsg(err.message); }
    return null;
  }));
  return m;
}

/** Reconduction après réévaluation */
export function openRenewForm(r, { onSaved } = {}) {
  const prescriber = h('input.input', { value: r.prescriber || '', maxLength: 120, required: true });
  const prescribedAt = h('input.input', { type: 'datetime-local', value: localDateTimeInput(), max: localDateTimeInput() });
  const validity = select(VALIDITY, String(r.validity_hours || 24));
  const note = h('textarea.textarea', { rows: 3, maxLength: 2000, placeholder: 'Ex. : bénéfice/risque réévalué en équipe ; détecteur de sortie de lit commandé, à réessayer dès réception' });
  const error = h('div.callout.callout-danger', { hidden: true, attrs: { role: 'alert' } });
  const btn = h('button.btn.btn-primary', null, icon('repeat'), 'Reconduire');
  const m = modal({
    title: 'Reconduire la contention',
    body: h('div.stack', null,
      h('p.small', null, `${residentName(r, { civility: true, room: true })} — ${typeDef(r.type).label}`),
      h('p.small.muted', null, r.expired ? `Prescription échue depuis le ${dateTime(r.valid_until)}.` : `Prescription en cours jusqu'au ${dateTime(r.valid_until)}.`),
      error,
      h('div.form-grid', null,
        field('Médecin prescripteur', prescriber, { required: true }),
        field('Date et heure de la nouvelle prescription', prescribedAt),
        field('Validité', validity),
        field('Réévaluation', note, { cls: 'span-2', hint: 'Toujours nécessaire ? Alternatives à retenter ? Effets observés ?' }))),
    footer: [h('button.btn', { onClick: () => m.close() }, 'Annuler'), btn],
  });
  btn.addEventListener('click', () => withLoading(btn, async () => {
    error.hidden = true;
    if (!prescriber.value.trim()) { error.replaceChildren(icon('alert'), h('div', null, 'Indiquez le médecin prescripteur.')); error.hidden = false; return; }
    try {
      const res = await api.post(`/restraints/${r.id}/renew`, {
        prescriber: prescriber.value.trim(), prescribed_at: inputToIso(prescribedAt.value) || null,
        validity_hours: Number(validity.value), note: note.value.trim() || null,
      });
      ok(`Contention reconduite jusqu'au ${dateTime(res.valid_until)}`);
      m.close();
      onSaved?.(res);
    } catch (err) { error.replaceChildren(icon('alert'), h('div', null, err.message)); error.hidden = false; }
  }));
  return m;
}

export async function stopRestraint(r, onChange) {
  const reason = await promptText({
    title: 'Arrêter la contention', label: 'Motif de l\'arrêt', required: true, multiline: false, okLabel: 'Arrêter la contention',
    placeholder: 'Ex. : plus nécessaire après réévaluation, remplacée par un lit bas',
  });
  if (!reason) return;
  try {
    const res = await api.post(`/restraints/${r.id}/stop`, { reason });
    ok('Contention arrêtée');
    onChange?.(res);
  } catch (err) { fail(err); }
}

// ── Historique ────────────────────────────────────────────────────────

const EVENT_LABELS = {
  prescribe: 'Prescription', renew: 'Reconduction', update: 'Modification', apply: 'Mise en place', remove: 'Retrait', stop: 'Arrêt',
};

function checkSummary(c) {
  const defs = CHECK_ITEMS();
  const problems = Object.entries(c.items).filter(([k, v]) => defs[k]?.kind === 'state' && v === false).map(([k]) => defs[k].label);
  const done = Object.entries(c.items).filter(([k, v]) => defs[k]?.kind === 'action' && v).map(([k]) => defs[k].label);
  return h('div', null,
    problems.length ? h('div.text-danger.strong', null, icon('alert-triangle', 'icon-sm'), ' ', problems.join(' ; ')) : h('div', null, icon('check', 'icon-sm'), ' Rien à signaler'),
    done.length ? h('div.small.muted', null, done.join(' · ')) : null,
    c.comment ? h('div.small', null, c.comment) : null);
}

export async function openRestraintDetail(id, { onChange } = {}) {
  const content = h('div.stack', null, spinner());
  const m = modal({ title: 'Suivi de la contention', size: 'lg', body: content, footer: [h('button.btn', { onClick: () => m.close() }, 'Fermer')] });
  try {
    const r = await api.get(`/restraints/${id}`);
    const dl = (pairs) => h('dl.kv', null, pairs.filter(([, v]) => v).map(([k, v]) => [h('dt', null, k), h('dd', null, v)]));
    content.replaceChildren(
      h('div.row.gap-s.wrap', null, roomBadge(r.resident_room, 'avatar-sm'),
        h('a.strong', { href: `#/residents/${r.resident_id}`, onClick: () => m.close() }, residentName(r, { civility: true })),
        h('span.muted', null, `· ${typeDef(r.type).label}`)),
      h('div.row.wrap.gap-xs', null, restraintBadges(r)),
      h('section', null, h('h3.restraint-h', null, 'Prescription'),
        dl([
          ['Dispositif', [typeDef(r.type).label, r.details].filter(Boolean).join(' — ')],
          ['Période', [state.meta.restraint_periods[r.period], r.period_details].filter(Boolean).join(' — ')],
          ['Motif', r.reason],
          ['Alternatives essayées', r.alternatives],
          ['Prescripteur', r.prescriber],
          ['Prescription', `du ${dateTime(r.prescribed_at)} au ${dateTime(r.valid_until)}`],
          ['Surveillance', `toutes les ${duration(r.check_minutes)}${r.release_minutes ? ` · détacher et mobiliser toutes les ${duration(r.release_minutes)}` : ''}`],
          ['Information', [r.informed_resident ? 'résident informé' : 'résident non informé', r.informed_family ? 'proches informés' : 'proches non informés'].join(' · ')],
          ['Consentement', r.consent_notes],
          ['Annexe au contrat', r.annex_date ? `signée le ${fmtDate(r.annex_date)} · à réévaluer avant le ${fmtDate(r.annex_review_date)}` : 'à établir'],
          ['Arrêt', r.status !== 'active' ? `${dateTime(r.stopped_at)} — ${r.stop_reason}` : null],
        ])),
      h('section', null, h('h3.restraint-h', null, `Contrôles des 7 derniers jours (${r.checks.length})`),
        r.checks.length
          ? h('ul.restraint-log', null, r.checks.map((c) => h('li', { class: { anomaly: c.anomaly } },
            h('span.restraint-log-when', null, relative(c.checked_at)),
            checkSummary(c),
            h('span.tiny.muted', null, [c.user_first_name, c.user_last_name].filter(Boolean).join(' ')))))
          : h('p.small.muted', null, 'Aucun contrôle enregistré.')),
      h('section', null, h('h3.restraint-h', null, 'Historique'),
        h('ul.restraint-log', null, r.events.map((e) => h('li', null,
          h('span.restraint-log-when', null, dateTime(e.created_at)),
          h('div', null, h('strong', null, EVENT_LABELS[e.action] || e.action),
            e.details?.prescriber ? ` — ${e.details.prescriber}` : '',
            e.details?.reason ? ` — ${e.details.reason}` : '',
            e.details?.note ? h('div.small', null, e.details.note) : null,
            e.details?.comment ? h('div.small', null, e.details.comment) : null,
            e.details?.from_check ? h('span.small.muted', null, ' (lors d\'un contrôle)') : null),
          h('span.tiny.muted', null, [e.user_first_name, e.user_last_name].filter(Boolean).join(' ')))))),
    );
    if (r.status === 'active') {
      const actions = restraintActions(r, { onChange: (res) => { m.close(); onChange?.(res); }, full: true });
      if (actions.length) content.append(h('div.row.wrap.gap-xs', null, actions));
    }
  } catch (err) {
    content.replaceChildren(errorBox(err));
  }
  return m;
}

// ── Carte ─────────────────────────────────────────────────────────────

function restraintActions(r, { onChange, full = false, compact = false } = {}) {
  const out = [];
  if (r.status !== 'active') return out;
  if (can('restraints.check')) {
    if (r.applied) {
      out.push(h('button.btn.btn-sm.btn-success', { onClick: (e) => quickCheck(r, onChange, e.currentTarget), attrs: { title: 'Respiration, peau, installation et confort conformes' } },
        icon('check', 'icon-sm'), compact ? 'RAS' : 'Contrôle RAS'));
    }
    if (!compact) {
      out.push(h('button.btn.btn-sm', { onClick: () => openCheckForm(r, { onSaved: onChange }) }, icon('clipboard-check', 'icon-sm'), r.applied ? 'Contrôle détaillé' : 'Contrôle'));
      out.push(h('button.btn.btn-sm', { onClick: (e) => toggleApplied(r, onChange, e.currentTarget) },
        icon(r.applied ? 'unlock' : 'lock', 'icon-sm'), r.applied ? 'Retirer' : 'Mettre en place'));
    }
  }
  if (!compact && can('restraints.manage')) {
    out.push(h('button.btn.btn-sm', { class: { 'btn-primary': r.expired }, onClick: () => openRenewForm(r, { onSaved: onChange }) }, icon('repeat', 'icon-sm'), 'Reconduire'));
    out.push(h('button.btn.btn-sm.btn-ghost', { onClick: () => openRestraintForm({ restraint: r, onSaved: onChange }) }, icon('edit', 'icon-sm'), 'Modifier'));
    out.push(h('button.btn.btn-sm.btn-ghost', { onClick: () => stopRestraint(r, onChange) }, icon('x', 'icon-sm'), 'Arrêter'));
  }
  if (!full && !compact) out.push(h('button.btn.btn-sm.btn-ghost', { onClick: () => openRestraintDetail(r.id, { onChange }) }, icon('list', 'icon-sm'), 'Suivi'));
  return out;
}

/**
 * @param {object} r contention (API /restraints)
 * @param {{ showResident?: boolean, onChange?: Function, compact?: boolean }} opts
 */
export function restraintCard(r, { showResident = true, onChange, compact = false } = {}) {
  const def = typeDef(r.type);
  const u = urgency(r);
  const lastCheck = r.last_check_at
    ? `Dernier contrôle ${relative(r.last_check_at)}${r.checks_24h ? ` · ${plural(r.checks_24h, 'contrôle', 'contrôles')} en 24 h` : ''}`
    : 'Aucun contrôle enregistré';
  const actions = restraintActions(r, { onChange, compact });
  return h('article.restraint', { class: { urgent: u >= 4, expired: r.expired, applied: r.applied && r.status === 'active', stopped: r.status !== 'active', compact } },
    h('div.restraint-main', null,
      showResident ? h('div.row.gap-s.wrap.restraint-who', null,
        roomBadge(r.resident_room, 'avatar-sm'),
        h('a.strong', { href: `#/residents/${r.resident_id}?tab=contentions` }, residentName(r, { civility: false }))) : null,
      h('div.restraint-title', null,
        h('span.restraint-icon', { attrs: { 'aria-hidden': 'true' } }, icon('link', 'icon-sm')),
        h('span', null, h('strong', null, def.label), r.details && !compact ? h('span.muted', null, ` — ${r.details}`) : null)),
      compact ? null : h('div.small.muted', null, [state.meta.restraint_periods[r.period], r.period_details].filter(Boolean).join(' — ')),
      h('div.row.wrap.gap-xs', null, restraintBadges(r, { compact })),
      r.status === 'active' ? h('div.tiny.muted', null, lastCheck,
        r.anomalies_24h ? h('span.text-danger.strong', null, ` · ${plural(r.anomalies_24h, 'anomalie', 'anomalies')} en 24 h`) : null) : null,
      r.status !== 'active' && r.stop_reason ? h('div.small.muted', null, `Arrêtée le ${dateTime(r.stopped_at)} : ${r.stop_reason}`) : null,
      actions.length ? h('div.row.wrap.gap-xs.restraint-actions', null, actions) : null));
}

/** Rappel des bonnes pratiques, repliable */
export function restraintGuide() {
  return h('details.callout.callout-info.restraint-guide', null,
    h('summary', null, icon('info'), ' Rappel : les règles d\'une contention (recommandations ANAES/HAS)'),
    h('ul.small', null,
      h('li', null, 'Mesure d\'exception, après échec des alternatives (lit bas, détecteur, présence, révision des traitements…).'),
      h('li', null, 'Prescription médicale motivée, après évaluation bénéfice/risque en équipe ; reconduite après réévaluation au moins toutes les 24 h.'),
      h('li', null, 'Surveillance programmée et tracée : respiration, peau aux points de contact, installation, confort ; boire, aller aux toilettes, bouger.'),
      h('li', null, 'Matériel adapté, fixé au cadre du lit ou du fauteuil — jamais au matelas ni aux barrières ; intimité et dignité préservées.'),
      h('li', null, 'Résident et proches informés, consentement recherché ; annexe au contrat de séjour réévaluée au moins tous les 6 mois.'),
      h('li', null, 'Au moindre signe de détresse (respiration, compression, agitation majeure) : retirer et appeler l\'infirmier(e).')));
}

