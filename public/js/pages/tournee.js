// Ma tournée : validation des soins de la journée, résident par résident, créneau par créneau.
// Conçue pour un usage au doigt sur tablette / téléphone, y compris hors connexion.
import { h, icon, mount, debounce } from '../core/dom.js';
import { state, can, label, setSector } from '../core/store.js';
import { api } from '../core/api.js';
import {
  modal, field, ok, fail, toast, empty, errorBox, roomBadge, riskBadges, progress, categoryIcon, sectorSelect, badge, confirm, withLoading, switchInput, haptic,
} from '../core/ui.js';
import { careDate, addDays, dayLabel, shortDate, time, residentName, today as todayStr, currentSlot } from '../core/format.js';
import { setQuery } from '../core/router.js';
import { openTransmissionForm } from '../components/transmission-form.js';
import { openObservationForm } from '../components/observation-form.js';

/** Pastille de contention : en place, contrôle en retard, prescription échue */
function restraintPill(x) {
  const label = state.meta.restraint_types?.[x.type]?.label || 'Contention';
  const late = x.applied && (x.overdue_minutes > 0 || x.release_overdue_minutes > 0);
  const text = late ? 'Contrôle contention' : x.expired ? 'Contention à réévaluer' : x.applied ? `Contention${x.due_at ? ` · ${time(x.due_at)}` : ''}` : null;
  if (!text) return null;
  return h(`a.badge.badge-${late ? 'danger' : 'warning'}`, {
    href: '#/contentions',
    attrs: { title: `${label}${late ? ' : surveillance en retard' : x.due_at ? ` : prochain contrôle à ${time(x.due_at)}` : ''}` },
  }, icon(late ? 'clock' : 'link', 'icon-sm'), text);
}

const STATUS_ICON = { fait: 'check', partiel: 'minus', refuse: 'x', reporte: 'clock', non_fait: 'x' };
const STATUS_TONE = { fait: 'success', partiel: 'warning', refuse: 'danger', reporte: 'info', non_fait: 'danger' };
const TRANSMISSION_CATEGORY = {
  hygiene: 'soins', elimination: 'elimination', alimentation: 'alimentation', hydratation: 'hydratation', mobilisation: 'mobilite',
  prevention: 'peau', confort: 'soins', surveillance: 'soins', social: 'animation', autre: 'autre',
};

export default async function tournee(ctx) {
  ctx.setTitle('Ma tournée');
  const root = h('div.page.tournee');
  const maxBack = can('care.plan') ? 7 : 2;
  const filters = {
    date: ctx.query.date || careDate(),
    slot: ctx.query.slot || null, // null : moment en cours au premier chargement
    todo: ctx.query.todo === '1',
    q: '',
  };
  let data = null;
  let busy = 0; // nombre de validations en cours (on évite de recharger pendant la saisie)

  const listEl = h('div.stack.gap-m');
  const headerEl = h('div');
  const slotBarEl = h('div.slot-bar.mb-m', { attrs: { role: 'tablist', 'aria-label': 'Moment de la journée' } });
  const summaryEl = h('div');

  async function load({ silent = false } = {}) {
    if (!silent) mount(listEl, h('div.page-loading', null, h('div.spinner')));
    try {
      data = await api.get('/care/day', { date: filters.date, sector: state.sector || '' });
      if (!ctx.isActive()) return;
      if (!filters.slot) {
        const now = currentSlot();
        const hasPending = data.residents.some((g) => g.tasks.some((t) => t.slot === now));
        filters.slot = filters.date === careDate() && hasPending ? now : 'all';
      }
      render();
    } catch (err) {
      mount(listEl, errorBox(err, () => load()));
    }
  }

  // ── Calculs ───────────────────────────────────────────────────────
  const visibleTasks = (g) => g.tasks.filter((t) => (filters.slot === 'all' || t.slot === filters.slot) && (!filters.todo || !t.log));
  const matchesSearch = (g) => {
    if (!filters.q) return true;
    const s = filters.q.toLowerCase();
    return `${g.resident.last_name} ${g.resident.first_name} ${g.resident.room}`.toLowerCase().includes(s);
  };
  function slotCounts() {
    const counts = {};
    for (const g of data.residents) {
      for (const t of g.tasks) {
        counts[t.slot] ??= { planned: 0, done: 0 };
        counts[t.slot].planned++;
        if (t.log) counts[t.slot].done++;
      }
    }
    return counts;
  }

  // ── Rendu ─────────────────────────────────────────────────────────
  function renderHeader() {
    const isToday = filters.date === careDate();
    const canPrev = filters.date > addDays(todayStr(), -maxBack);
    const dateNav = h('div.row.gap-xs.date-nav', null,
      h('button.btn.btn-icon', { disabled: !canPrev, attrs: { 'aria-label': 'Jour précédent' }, onClick: () => changeDate(addDays(filters.date, -1)) }, icon('chevron-left')),
      h('div.date-nav-label', null, h('div.strong', null, isToday ? 'Aujourd\'hui' : dayLabel(filters.date)), h('div.tiny.muted', null, shortDate(filters.date))),
      h('button.btn.btn-icon', { disabled: isToday, attrs: { 'aria-label': 'Jour suivant' }, onClick: () => changeDate(addDays(filters.date, 1)) }, icon('chevron-right')),
      !isToday ? h('button.btn.btn-sm.btn-ghost', { onClick: () => changeDate(careDate()) }, 'Aujourd\'hui') : null);
    const search = h('input.input', {
      type: 'search', placeholder: 'Nom ou chambre…', value: filters.q, attrs: { 'aria-label': 'Rechercher un résident' },
      onInput: debounce((e) => { filters.q = e.target.value.trim(); renderList(); }, 200),
    });
    const todo = switchInput('À faire uniquement', filters.todo, (v) => { filters.todo = v; setQuery({ todo: v ? '1' : null }); renderList(); renderSlots(); });
    mount(headerEl,
      h('div.page-header', null,
        h('div', null, h('h1.page-title', null, 'Ma tournée'), h('div.page-subtitle', null, 'Touchez la case pour valider un soin ; touchez à nouveau pour un autre statut.')),
        h('div.page-actions', null, dateNav)),
      h('div.filters', null,
        sectorSelect(state.sector, (v) => setSector(v)),
        h('div.grow', null, search),
        todo),
      !isToday ? h('div.callout.callout-warning.small.mb-m', null, icon('clock'), h('div', null,
        `Vous consultez la journée du ${shortDate(filters.date)}. Les validations seront enregistrées à cette date (rattrapage limité à ${maxBack} jours).`)) : null);
  }

  function renderSlots() {
    const counts = slotCounts();
    const slots = state.settings?.slots || {};
    const total = Object.values(counts).reduce((a, c) => ({ planned: a.planned + c.planned, done: a.done + c.done }), { planned: 0, done: 0 });
    const chip = (key, text, c) => h('button.chip', {
      class: { active: filters.slot === key }, attrs: { role: 'tab', 'aria-selected': String(filters.slot === key) },
      onClick: () => { filters.slot = key; setQuery({ slot: key === 'all' ? null : key }); renderSlots(); renderList(); },
    }, text, c ? h('span.chip-count', { class: { complete: c.planned && c.done === c.planned } }, `${c.done}/${c.planned}`) : null);
    mount(slotBarEl,
      chip('all', 'Toute la journée', total),
      Object.entries(slots).filter(([k]) => counts[k]).map(([k, s]) => chip(k, s.label, counts[k])));
    mount(summaryEl, total.planned ? h('div.card.mb-m', null, h('div.card-body', null,
      h('div.row.between.mb-s', null,
        h('span.strong', null, `${total.done} soin${total.done > 1 ? 's' : ''} validé${total.done > 1 ? 's' : ''} sur ${total.planned}`),
        h('span.small.muted', null, `${Math.round((total.done / total.planned) * 100)} %`)),
      progress(total.done, total.planned, total.done === total.planned ? 'success' : '', 'Soins validés'))) : null);
  }

  function renderList() {
    if (!data) return;
    const found = data.residents.filter(matchesSearch);
    const groups = found.map((g) => ({ g, tasks: visibleTasks(g) })).filter((x) => x.tasks.length);
    if (!data.residents.length) {
      mount(listEl, empty('clipboard', 'Aucun soin planifié', 'Le plan de soins des résidents de ce secteur est vide pour cette journée.'));
      return;
    }
    if (!groups.length) {
      const inSlot = (g) => g.tasks.some((t) => filters.slot === 'all' || t.slot === filters.slot);
      if (!found.length) mount(listEl, empty('search', 'Aucun résident trouvé', `Aucun résident ne correspond à «\u00a0${filters.q}\u00a0».`));
      else if (filters.todo && found.some(inSlot)) mount(listEl, empty('check-circle', 'Tout est fait !', 'Tous les soins de ce moment sont validés. Merci !'));
      else mount(listEl, empty('clock', 'Aucun soin sur ce moment', 'Choisissez un autre moment de la journée.'));
      return;
    }
    mount(listEl, groups.map(({ g, tasks }) => residentCard(g, tasks)));
  }

  function render() {
    renderHeader();
    renderSlots();
    renderList();
  }

  function residentCard(g, tasks) {
    const r = g.resident;
    const pending = tasks.filter((t) => !t.log);
    const allDone = g.tasks.every((t) => t.log);
    const info = [
      r.transfer_aid && r.transfer_aid !== 'aucune' ? state.meta.resident_options.transfer_aid[r.transfer_aid] : null,
      r.mobility ? state.meta.resident_options.mobility[r.mobility] : null,
      r.texture && r.texture !== 'normale' ? `Texture ${state.meta.resident_options.texture[r.texture].toLowerCase()}` : null,
      r.hydration_texture && r.hydration_texture !== 'normale' ? state.meta.resident_options.hydration_texture[r.hydration_texture] : null,
    ].filter(Boolean);
    const card = h('section.card.care-resident', { class: { complete: allDone } },
      h('div.card-header', null,
        roomBadge(r.room),
        h('div.grow', null,
          h('a.strong', { href: `#/residents/${r.id}` }, residentName(r, { civility: false })),
          h('div.row.wrap.gap-xs.mt-xs', null, riskBadges(r, { compact: true }),
            info.map((t) => h('span.tiny.muted.info-pill', null, t)),
            r.allergies ? h('span.badge.badge-danger', { attrs: { title: r.allergies } }, icon('alert', 'icon-sm'), 'Allergie') : null,
            (g.appointments || []).filter((a) => a.status === 'prevu').map((a) => [
              a.fasting ? h('span.badge.badge-warning', { attrs: { title: `À jeun : ${a.title}` } }, icon('alert-triangle', 'icon-sm'), 'À jeun') : null,
              h('a.badge.badge-info', { href: '#/agenda', attrs: { title: `${a.title}${a.time ? ` à ${a.time}` : ''}` } }, icon('calendar-check', 'icon-sm'),
                a.end_date && a.date < data.date ? 'Absent(e)' : a.departure_time ? `Départ ${a.departure_time}` : a.time ? `RDV ${a.time}` : 'RDV'),
            ]),
            (g.restraints || []).map((x) => restraintPill(x)))),
        h('div.row.gap-xs.care-resident-actions', null,
          can('transmissions.write') ? h('button.btn.btn-icon.btn-ghost', { attrs: { 'aria-label': 'Transmission', title: 'Nouvelle transmission' }, onClick: () => openTransmissionForm({ resident_id: r.id }) }, icon('edit')) : null,
          can('observations.write') ? h('button.btn.btn-icon.btn-ghost', { attrs: { 'aria-label': 'Surveillance', title: 'Saisir une surveillance' }, onClick: () => openObservationForm({ resident_id: r.id }) }, icon('activity')) : null,
          pending.length > 1 && can('care.validate') ? h('button.btn.btn-sm.btn-success', { onClick: (e) => validateAll(e.currentTarget, g, pending) }, icon('check-circle', 'icon-sm'), h('span.hide-mobile', null, 'Tout valider'), h('span.only-mobile', null, 'Tout')) : null,
          allDone ? badge('Terminé', 'success', 'check') : null)),
      h('div', null, tasks.map((t) => taskRow(g, t))));
    return card;
  }

  function taskRow(g, t) {
    const status = t.log?.status;
    const row = h('div.task', { class: [status || '', t.log?.pending ? 'pending' : ''] });
    const check = h('button.task-check', {
      disabled: !can('care.validate'),
      attrs: {
        'aria-label': status ? `${t.label} : ${label('care_status', status)}. Modifier` : `Valider : ${t.label}`,
        'aria-pressed': String(!!status),
      },
      onClick: () => (status ? openStatusDialog(g, t) : quickValidate(g, t)),
    }, status ? icon(STATUS_ICON[status]) : null);
    row.append(
      check,
      categoryIcon(t.category),
      h('div.task-main', null,
        h('div.task-label', null, t.label),
        t.details ? h('div.task-details', null, t.details) : null,
        h('div.task-meta', null,
          t.time ? h('span.task-time', null, t.time) : h('span', null, state.settings?.slots?.[t.slot]?.label || t.slot),
          status ? h('span', null, badge(label('care_status', status), STATUS_TONE[status])) : null,
          t.log ? h('span', null, t.log.pending ? 'En attente d\'envoi' : `${t.log.author || 'Vous'}${t.log.done_at ? ` · ${time(t.log.done_at)}` : ''}`) : null,
          t.log?.comment ? h('span.task-comment', null, `« ${t.log.comment} »`) : null)),
      can('care.validate') ? h('button.btn.btn-icon.btn-ghost', { attrs: { 'aria-label': `Autre statut pour ${t.label}`, title: 'Autre statut, commentaire' }, onClick: () => openStatusDialog(g, t) }, icon('dots')) : null);
    return row;
  }

  // ── Actions ───────────────────────────────────────────────────────
  async function saveLog(t, status, comment = null) {
    busy++;
    const previous = t.log;
    t.log = { status, comment, author: `${state.user.first_name} ${state.user.last_name}`, done_at: new Date().toISOString(), user_id: state.user.id, pending: true };
    renderSlots(); renderList();
    try {
      const res = await api.post('/care/logs', { task_id: t.id, date: filters.date, status, comment }, { queue: 'Validation de soin' });
      if (res.queued) {
        toast('Hors connexion : la validation sera envoyée dès le retour du réseau.', 'warning');
      } else {
        t.log = { ...t.log, id: res.id, pending: false, done_at: res.done_at };
      }
      return true;
    } catch (err) {
      t.log = previous;
      fail(err);
      return false;
    } finally {
      busy--;
      renderSlots(); renderList();
    }
  }

  function quickValidate(g, t) {
    haptic('success');
    return saveLog(t, 'fait');
  }

  async function validateAll(btn, g, pending) {
    if (!(await confirm(`Valider ${pending.length} soins comme « Fait » pour ${residentName(g.resident, { civility: false })} ?`, { okLabel: 'Tout valider' }))) return;
    await withLoading(btn, async () => {
      busy++;
      try {
        const items = pending.map((t) => ({ task_id: t.id, status: 'fait' }));
        const res = await api.post('/care/logs/bulk', { date: filters.date, items }, { queue: 'Validation de soins' });
        const byTask = new Map((Array.isArray(res) ? res : []).map((l) => [l.task_id, l]));
        for (const t of pending) {
          const l = byTask.get(t.id);
          t.log = { id: l?.id, status: 'fait', author: `${state.user.first_name} ${state.user.last_name}`, done_at: l?.done_at || new Date().toISOString(), user_id: state.user.id, pending: !l };
        }
        ok(res.queued ? 'Hors connexion : validations mises en attente.' : `${pending.length} soins validés.`);
      } finally {
        busy--;
        renderSlots(); renderList();
      }
    });
  }

  function openStatusDialog(g, t) {
    let status = t.log?.status || 'fait';
    const comment = h('textarea.textarea', { rows: 2, value: t.log?.comment || '', placeholder: 'Ex. : refus, souhaite la douche demain ; fait avec l\'aide d\'un collègue…' });
    const hint = h('div.callout.callout-info.small', { hidden: true }, icon('info'),
      h('div', null, 'Un soin refusé ou non fait doit être expliqué. Pensez à prévenir l\'infirmier(e) et à faire une transmission si nécessaire.'));
    const updateHint = () => { hint.hidden = !['refuse', 'non_fait', 'reporte'].includes(status); };
    const choices = h('div.status-choices', { attrs: { role: 'radiogroup' } });
    const renderChoices = () => mount(choices, Object.entries(state.meta.care_status).map(([k, v]) => h('button.status-choice', {
      type: 'button', class: [`st-${k}`, { active: status === k }], attrs: { role: 'radio', 'aria-checked': String(status === k) },
      onClick: () => { status = k; renderChoices(); updateHint(); },
    }, h('span.status-dot', null, icon(STATUS_ICON[k], 'icon-sm')), v)));
    renderChoices();
    updateHint();
    const transmitBox = h('input', { type: 'checkbox' });
    const saveBtn = h('button.btn.btn-primary', { type: 'button' }, icon('check'), 'Enregistrer');
    const cancelLogBtn = t.log?.id && (t.log.user_id === state.user.id || can('care.plan'))
      ? h('button.btn.btn-ghost.text-danger', { type: 'button' }, icon('trash', 'icon-sm'), 'Annuler la validation') : null;
    const m = modal({
      title: t.label,
      body: h('div.stack', null,
        h('div.small.muted', null, residentName(g.resident, { civility: false, room: true }), ' · ', state.settings?.slots?.[t.slot]?.label || '', t.time ? ` · ${t.time}` : ''),
        t.details ? h('div.callout.callout-info.small', null, icon('info'), h('div', null, t.details)) : null,
        field('Statut', choices),
        hint,
        field('Commentaire', comment),
        can('transmissions.write') ? h('label.check', null, transmitBox, h('span', null, 'Rédiger aussi une transmission')) : null),
      footer: [cancelLogBtn, h('span.spacer'), h('button.btn', { type: 'button', onClick: () => m.close() }, 'Fermer'), saveBtn],
    });
    saveBtn.addEventListener('click', async () => {
      const text = comment.value.trim() || null;
      if (['refuse', 'non_fait'].includes(status) && !text) {
        comment.classList.add('invalid'); comment.focus();
        toast('Précisez la raison dans le commentaire.', 'warning');
        return;
      }
      m.close();
      haptic(status === 'fait' ? 'success' : 'tap');
      const saved = await saveLog(t, status, text);
      if (saved && transmitBox.checked) {
        openTransmissionForm({
          resident_id: g.resident.id,
          category: TRANSMISSION_CATEGORY[t.category] || 'soins',
          target: status === 'refuse' ? 'Refus de soin' : t.label,
          data: `${t.label} : ${label('care_status', status).toLowerCase()}${text ? `. ${text}` : ''}`,
        });
      }
    });
    cancelLogBtn?.addEventListener('click', async () => {
      if (!(await confirm('Annuler cette validation ? Le soin repassera « à faire ».', { danger: true, okLabel: 'Annuler la validation' }))) return;
      try {
        await api.del(`/care/logs/${t.log.id}`);
        t.log = null;
        m.close();
        ok('Validation annulée.');
        renderSlots(); renderList();
      } catch (err) { fail(err); }
    });
  }

  function changeDate(d) {
    filters.date = d;
    setQuery({ date: d === careDate() ? null : d });
    renderHeader();
    load();
  }

  // ── Temps réel ────────────────────────────────────────────────────
  const reload = debounce(() => { if (!busy) load({ silent: true }); }, 1500);
  ctx.on('rt:care', reload);
  ctx.on('rt:restraint', reload);
  ctx.on('sector', () => { renderHeader(); load(); });
  ctx.on('online', reload);

  mount(root, headerEl, summaryEl, slotBarEl, listEl);
  renderHeader();
  await load();
  return root;
}
