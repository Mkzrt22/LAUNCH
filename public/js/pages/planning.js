// Planning des équipes : mon planning, équipe du jour, planning du service et échanges de postes.
import { h, icon, mount, debounce } from '../core/dom.js';
import { state, can, on, shiftDef } from '../core/store.js';
import { api } from '../core/api.js';
import { setQuery } from '../core/router.js';
import { refreshBadges } from '../core/realtime.js';
import {
  today, addDays, shortDate, longDate, dayLabel, dateFromStr, relative, userName, num, nowTime, plural,
} from '../core/format.js';
import {
  pageHeader, tabs, empty, errorBox, loadingPage, avatar, badge, count, modal, field, select, checkbox,
  withLoading, ok, fail, confirm, promptText,
} from '../core/ui.js';

const ROLE_LABELS = {
  aide_soignant: 'Aide-soignant(e)',
  infirmier: 'Infirmier(e)',
  cadre: 'Cadre de santé / IDEC',
  admin: 'Administrateur',
};
const ROLE_GROUPS = [['cadre', 'Encadrement'], ['infirmier', 'Infirmier(e)s'], ['aide_soignant', 'Aides-soignant(e)s']];
const WEEKDAYS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
const SWAP_STATUS = {
  en_attente: ['En attente de réponse du/de la collègue', 'warning', 'clock'],
  acceptee: ['Acceptée, en attente de validation', 'info', 'check'],
  validee: ['Validée', 'success', 'check-circle'],
  refusee: ['Refusée', 'danger', 'x-circle'],
  annulee: ['Annulée', 'neutral', 'x'],
};
const isDateStr = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
const isMonthStr = (v) => /^\d{4}-\d{2}$/.test(v || '');

// ── Postes ────────────────────────────────────────────────────────────
const allShifts = () => state.settings?.shifts || [];
const isWork = (code) => ['travail', 'formation'].includes(shiftDef(code)?.kind);
const shiftColor = (code) => shiftDef(code)?.color || '#90a4ae';
const shiftName = (code) => (code ? shiftDef(code)?.label || code : 'Non planifié');
const shiftHoursText = (def) => (def?.start && def?.end ? `${def.start} – ${def.end}` : '');

/** Couleur de texte lisible sur un fond donné */
function textOn(hex) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '');
  if (!m) return '#fff';
  const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16) / 255);
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.62 ? '#17302b' : '#fff';
}

/** Durée (en heures) d'un poste, nuit comprise */
function shiftHours(code) {
  const def = shiftDef(code);
  if (!def?.start || !def?.end || !isWork(code)) return 0;
  const [a, b] = def.start.split(':').map(Number);
  const [c, d] = def.end.split(':').map(Number);
  let minutes = c * 60 + d - (a * 60 + b);
  if (minutes <= 0) minutes += 1440;
  return minutes / 60;
}

function swatch(code) {
  if (!code || code === '-') return h('span.shift-swatch.none', { attrs: { title: code === '-' ? 'Jour inchangé' : 'Non planifié' } }, '–');
  const color = shiftColor(code);
  return h('span.shift-swatch', { style: { background: color, color: textOn(color) }, attrs: { title: shiftName(code) } }, code);
}

function shiftTag(code) {
  return h('span.shift-tag', null, swatch(code), h('span', null, shiftName(code)));
}

function legend() {
  return h('div.shift-legend', { attrs: { 'aria-label': 'Légende des postes' } },
    allShifts().map((s) => h('span', null, swatch(s.code), s.label, s.start ? h('span.muted', null, `${s.start}–${s.end}`) : null)));
}

const monthLabel = (month) => new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(dateFromStr(`${month}-01`));
function addMonths(month, n) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}
const weekday = (d) => dateFromStr(d).getUTCDay();
const isWeekend = (d) => [0, 6].includes(weekday(d));

/** Le poste du jour est-il déjà terminé ? */
function shiftOver(code) {
  const def = shiftDef(code);
  if (!def?.start || !def?.end || def.end <= def.start) return false;
  return nowTime() >= def.end;
}

/** Groupe de champs avec intitulé (pour les contrôles qui ne sont pas des <input>) */
function group(text, control) {
  return h('div.field', null, h('label', null, text), control);
}

// ── Cache local (collègues, plannings mensuels) ──────────────────────
let colleaguesCache = null;
async function colleagues() {
  if (!colleaguesCache) colleaguesCache = (await api.get('/users')).filter((u) => u.active !== false && u.role !== 'admin');
  return colleaguesCache;
}
on('logout', () => { colleaguesCache = null; });

function colleagueSelect(list, value, props = {}) {
  const me = state.user?.id;
  return h('select.select', props,
    h('option', { value: '' }, props.placeholder || '— Choisir —'),
    ROLE_GROUPS.map(([role, title]) => {
      const items = list.filter((u) => u.role === role && u.id !== me);
      if (!items.length) return null;
      return h('optgroup', { label: title }, items.map((u) => h('option', { value: u.id, selected: String(u.id) === String(value ?? '') },
        `${u.first_name} ${u.last_name}${u.sector_name ? ` — ${u.sector_name}` : ''}`)));
    }));
}

// ═════════════════════════════════════════════════════════════════════
export default async function planningPage(ctx) {
  const TABS = ['moi', 'equipe', 'service', 'echanges'];
  let active = TABS.includes(ctx.query.tab) ? ctx.query.tab : 'moi';
  const view = {
    day: isDateStr(ctx.query.date) ? ctx.query.date : today(),
    month: isMonthStr(ctx.query.month) ? ctx.query.month : today().slice(0, 7),
    sector: null,
    swapFilter: 'open',
  };
  const me = state.user.id;
  const manage = can('schedule.manage');
  const manager = can('swaps.decide');
  const content = h('div');

  const swapCount = h('span', null, count(state.badges?.swaps || 0));
  ctx.on('badges', () => mount(swapCount, count(state.badges?.swaps || 0)));

  const tabBar = tabs([
    ['moi', 'Mon planning'],
    ['equipe', 'Équipe du jour'],
    ['service', 'Planning du service'],
    ['echanges', 'Échanges', swapCount],
  ], active, (k) => { active = k; syncQuery(); show(); });

  function syncQuery() {
    setQuery({
      tab: active === 'moi' ? null : active,
      date: active === 'equipe' && view.day !== today() ? view.day : null,
      month: active === 'service' && view.month !== today().slice(0, 7) ? view.month : null,
    });
  }

  // Rendu de l'onglet actif (silencieux = sans écran de chargement, scroll conservé)
  let seq = 0;
  async function show({ silent = false } = {}) {
    const id = ++seq;
    const prevWrap = content.querySelector('.planning-wrap');
    const scroll = silent && prevWrap ? [prevWrap.scrollLeft, prevWrap.scrollTop] : null;
    if (!silent) mount(content, loadingPage());
    try {
      const node = await RENDER[active]();
      if (id !== seq || !ctx.isActive()) return;
      mount(content, node);
      const act = tabBar.querySelector('.tab.active');
      if (act && tabBar.scrollWidth > tabBar.clientWidth) tabBar.scrollLeft = Math.max(0, act.offsetLeft - 24);
      const wrap = content.querySelector('.planning-wrap');
      if (wrap && scroll) { wrap.scrollLeft = scroll[0]; wrap.scrollTop = scroll[1]; } else if (wrap) scrollToToday(wrap);
    } catch (err) {
      if (id !== seq || !ctx.isActive()) return;
      mount(content, errorBox(err, () => show()));
    }
  }

  function scrollToToday(wrap) {
    requestAnimationFrame(() => {
      const th = wrap.querySelector('thead th.today');
      const who = wrap.querySelector('thead th.who');
      if (th && who) wrap.scrollLeft = Math.max(0, th.offsetLeft - who.offsetWidth - 3 * th.offsetWidth);
    });
  }

  const refresh = debounce(() => show({ silent: true }), 350);
  ctx.on('rt:schedule', refresh);
  ctx.on('rt:swap', refresh);

  // ── Onglet « Mon planning » ──────────────────────────────────────────
  async function renderMine() {
    const rows = await api.get('/schedule/mine');
    const byDate = new Map(rows.map((r) => [r.date, r]));
    const t = today();
    const days = Array.from({ length: 42 }, (_, i) => addDays(t, i));
    const next = rows.find((r) => isWork(r.shift_code) && !(r.date === t && shiftOver(r.shift_code)));
    const worked = rows.filter((r) => isWork(r.shift_code));
    const hours = worked.reduce((sum, r) => sum + shiftHours(r.shift_code), 0);
    const restDays = rows.filter((r) => shiftDef(r.shift_code)?.kind === 'repos').length;
    const leave = rows.filter((r) => shiftDef(r.shift_code)?.kind === 'absence').length;
    const canSwap = can('swaps.request');

    let nextCard;
    if (next) {
      const def = shiftDef(next.shift_code);
      const color = shiftColor(next.shift_code);
      nextCard = h('div.card.next-shift', null,
        h('div.next-shift-badge', { style: { background: color, color: textOn(color) } }, next.shift_code),
        h('div.next-shift-main', null,
          h('div.tiny.muted.uppercase', null, next.date === t ? 'Poste du jour' : 'Prochain poste'),
          h('div.next-shift-title', null, `${def?.label || next.shift_code} · ${dayLabel(next.date)}`),
          h('div.small.text-2', null, [next.date !== t && dayLabel(next.date) !== longDate(next.date) ? longDate(next.date) : null, shiftHoursText(def)].filter(Boolean).join(' · ')),
          next.note ? h('div.small.mt-s', null, icon('info', 'icon-sm'), ' ', next.note) : null),
        h('a.btn.btn-ghost', { href: `#/planning?tab=equipe&date=${next.date}` }, icon('users'), h('span.btn-label', null, 'Voir l\'équipe')));
    } else {
      nextCard = h('div.callout.callout-info', null, icon('info'), h('div', null, 'Aucun poste travaillé planifié dans les six prochaines semaines.'));
    }

    // Semaines (lundi → dimanche)
    const weeks = [];
    let current = null;
    for (const d of days) {
      const wd = (weekday(d) + 6) % 7;
      if (!current || wd === 0) {
        current = { start: addDays(d, -wd), cells: Array.from({ length: wd }, () => null) };
        weeks.push(current);
      }
      current.cells.push(d);
    }

    const dayCell = (d) => {
      if (!d) return h('div.my-shift.pad', { attrs: { 'aria-hidden': 'true' } });
      const e = byDate.get(d);
      const code = e?.shift_code;
      const def = shiftDef(code);
      const color = code ? shiftColor(code) : null;
      const swappable = canSwap && code && isWork(code);
      const props = {
        class: { today: d === t, 'no-shift': !code, weekend: isWeekend(d) },
        style: code ? { background: color, color: textOn(color) } : null,
        attrs: { title: `${longDate(d)} : ${shiftName(code)}${e?.note ? ` (${e.note})` : ''}${swappable ? ' — cliquer pour proposer un échange' : ''}` },
      };
      const children = [
        h('div.d', null, d === t ? "Aujourd'hui" : shortDate(d).replace(/\.$/, '')),
        h('div.code', null, code || '—'),
        h('div.s', null, code ? def?.label || code : 'Non planifié'),
        def?.start ? h('div.tiny.hrs', null, `${def.start}–${def.end}`) : null,
        e?.note ? h('div.tiny.truncate.note', null, e.note) : null,
      ];
      return swappable
        ? h('button.my-shift', { type: 'button', ...props, onClick: () => openSwapForm({ requester_date: d }) }, children)
        : h('div.my-shift', props, children);
    };

    return h('div.stack.gap-m', null,
      nextCard,
      h('div.grid-4.mine-kpis', null,
        h('div.kpi', null, h('div.kpi-label', null, icon('calendar', 'icon-sm'), 'Postes travaillés'), h('div.kpi-value', null, String(worked.length)), h('div.kpi-sub', null, 'sur 6 semaines')),
        h('div.kpi', null, h('div.kpi-label', null, icon('clock', 'icon-sm'), 'Heures planifiées'), h('div.kpi-value', null, `${num(hours, 1)} h`), h('div.kpi-sub', null, 'amplitude des postes')),
        h('div.kpi', null, h('div.kpi-label', null, icon('moon', 'icon-sm'), 'Repos'), h('div.kpi-value', null, String(restDays)), h('div.kpi-sub', null, 'jours')),
        h('div.kpi', null, h('div.kpi-label', null, icon('sun', 'icon-sm'), 'Congés / absences'), h('div.kpi-value', null, String(leave)), h('div.kpi-sub', null, 'jours'))),
      h('div.card', null,
        h('div.card-header', null, h('div.card-title', null, icon('calendar'), 'Mes six prochaines semaines'), h('div.spacer'),
          canSwap ? h('button.btn.btn-sm', { onClick: () => openSwapForm({}) }, icon('repeat'), 'Demander un échange') : null),
        h('div.card-body.stack', null,
          canSwap ? h('div.small.muted', null, 'Astuce : touchez un jour travaillé pour proposer un échange à un(e) collègue.') : null,
          weeks.map((w) => h('div.week-block', null,
            h('div.week-title', null, `Semaine du ${shortDate(w.start).replace(/\.$/, '')}`),
            h('div.my-shifts.week', null, w.cells.map(dayCell)))),
          legend())));
  }

  // ── Onglet « Équipe du jour » ────────────────────────────────────────
  async function renderTeam() {
    const data = await api.get('/schedule/today', { date: view.day });
    const setDay = (d) => { view.day = d; syncQuery(); show(); };
    const dateInput = h('input.input', {
      type: 'date', value: view.day, attrs: { 'aria-label': 'Date' },
      onChange: (e) => { if (isDateStr(e.target.value)) setDay(e.target.value); },
    });
    const nav = h('div.filters.day-nav', null,
      h('button.btn.btn-icon', { onClick: () => setDay(addDays(view.day, -1)), attrs: { 'aria-label': 'Jour précédent' } }, icon('chevron-left')),
      dateInput,
      h('button.btn.btn-icon', { onClick: () => setDay(addDays(view.day, 1)), attrs: { 'aria-label': 'Jour suivant' } }, icon('chevron-right')),
      view.day !== today() ? h('button.btn', { onClick: () => setDay(today()) }, "Aujourd'hui") : null,
      h('div.strong.day-nav-label', null, dayLabel(view.day)));

    const mine = data.shifts.find((s) => s.users.some((u) => u.id === me));
    const person = (u, extra) => h('div.list-item', { class: { me: u.id === me } },
      avatar(u.first_name, u.last_name),
      h('div.list-item-main', null,
        h('div.list-item-title', null, `${u.first_name} ${u.last_name}`, u.id === me ? h('span.muted.small', null, ' (vous)') : null),
        h('div.list-item-meta', null, [ROLE_LABELS[u.role] || u.role, u.sector_name, u.note].filter(Boolean).join(' · ')),
        extra || null),
      u.id !== me ? h('div.row.gap-xs', null,
        u.phone ? h('a.btn.btn-ghost.btn-icon', { href: `tel:${u.phone.replace(/[^\d+]/g, '')}`, attrs: { 'aria-label': `Appeler ${u.first_name} ${u.last_name}`, title: u.phone } }, icon('phone')) : null,
        can('messages.write') ? h('a.btn.btn-ghost.btn-icon', { href: `#/messages?to=${u.id}`, attrs: { 'aria-label': `Écrire à ${u.first_name} ${u.last_name}`, title: 'Envoyer un message' } }, icon('message')) : null) : null);

    const cards = data.shifts
      .filter((s) => s.users.length || s.kind === 'travail')
      .map((s) => h('div.card', null,
        h('div.card-header', null,
          swatch(s.code),
          h('div.card-title', null, s.label),
          h('span.small.muted', null, shiftHoursText(s)),
          h('div.spacer'),
          badge(plural(s.users.length, 'agent', 'agents'), s.users.length ? 'primary' : 'warning')),
        s.users.length
          ? h('div.list', null, s.users.map((u) => person(u)))
          : h('div.card-body.small.muted', null, 'Aucun agent planifié sur ce poste.')));

    const absentCard = data.absent.length ? h('div.card', null,
      h('div.card-header', null, h('div.card-title', null, icon('user'), 'Absents'), h('div.spacer'), badge(String(data.absent.length))),
      h('div.list', null, data.absent.map((u) => person(u, h('div.mt-s', null, shiftTag(u.shift_code)))))) : null;

    const total = data.shifts.reduce((n, s) => n + s.users.length, 0);
    return h('div.stack.gap-m', null,
      nav,
      mine ? h('div.callout.callout-success', null, icon('check-circle'),
        h('div', null, `Vous êtes de ${mine.label.toLowerCase()} ${view.day === today() ? "aujourd'hui" : 'ce jour-là'}`, mine.start ? ` (${mine.start} – ${mine.end})` : '', '.')) : null,
      total ? null : h('div.callout.callout-warning', null, icon('alert'), h('div', null, 'Aucun agent n\'est planifié ce jour-là.')),
      h('div.grid.team-grid', null, cards, absentCard));
  }

  // ── Onglet « Planning du service » ───────────────────────────────────
  async function renderService() {
    const data = await api.get('/schedule', { month: view.month });
    const t = today();
    const setMonth = (m) => { view.month = m; syncQuery(); show(); };
    const tableHolder = h('div');

    const sectorFilter = h('select.select', {
      attrs: { 'aria-label': 'Filtrer par secteur' },
      onChange: (e) => { view.sector = e.target.value ? Number(e.target.value) : null; renderTable(); },
    }, h('option', { value: '' }, 'Tous les secteurs'),
    state.sectors.map((s) => h('option', { value: s.id, selected: view.sector === s.id }, s.name)));

    const toolbar = h('div.filters.month-nav', null,
      h('button.btn.btn-icon', { onClick: () => setMonth(addMonths(view.month, -1)), attrs: { 'aria-label': 'Mois précédent' } }, icon('chevron-left')),
      h('div.strong.month-label', null, monthLabel(view.month)),
      h('button.btn.btn-icon', { onClick: () => setMonth(addMonths(view.month, 1)), attrs: { 'aria-label': 'Mois suivant' } }, icon('chevron-right')),
      view.month !== t.slice(0, 7) ? h('button.btn', { onClick: () => setMonth(t.slice(0, 7)) }, 'Ce mois-ci') : null,
      sectorFilter,
      h('div.spacer'),
      manage ? h('button.btn.btn-primary', { onClick: () => openPattern(data) }, icon('repeat'), h('span.btn-label', null, 'Appliquer un roulement')) : null,
      h('button.btn.no-print', { onClick: () => window.print(), attrs: { title: 'Imprimer le planning' } }, icon('printer'), h('span.btn-label', null, 'Imprimer')));

    function renderTable() {
      const prev = tableHolder.querySelector('.planning-wrap');
      const sc = prev ? [prev.scrollLeft, prev.scrollTop] : null;
      mount(tableHolder, buildTable());
      const wrap = tableHolder.querySelector('.planning-wrap');
      if (wrap && sc) { wrap.scrollLeft = sc[0]; wrap.scrollTop = sc[1]; }
    }

    function buildTable() {
      const users = data.users.filter((u) => !view.sector || u.sector_id === view.sector);
      if (!users.length) return empty('users', 'Aucun agent', 'Aucun agent ne correspond à ce filtre.');
      const dayClass = (d) => ({ weekend: isWeekend(d), today: d === t });
      const head = h('thead', null, h('tr', null,
        h('th.who', null, 'Agent'),
        data.days.map((d) => h('th', { class: dayClass(d), attrs: { title: longDate(d), scope: 'col' } },
          h('div.tiny', null, WEEKDAYS[weekday(d)]), h('div', null, String(Number(d.slice(8)))))),
        h('th.total', { attrs: { title: 'Heures planifiées (amplitude des postes)' } }, 'Heures')));

      const body = h('tbody');
      const groups = [...ROLE_GROUPS, ...[...new Set(users.map((u) => u.role))].filter((r) => !ROLE_GROUPS.some(([g]) => g === r)).map((r) => [r, ROLE_LABELS[r] || r])];
      for (const [role, title] of groups) {
        const list = users.filter((u) => u.role === role);
        if (!list.length) continue;
        body.appendChild(h('tr.group-row', null,
          h('th.who', { attrs: { scope: 'colgroup' } }, `${title} (${list.length})`),
          h('td', { colSpan: data.days.length + 1 })));
        for (const u of list) body.appendChild(userRow(u, dayClass));
      }

      // Effectifs par poste et par jour
      const workShifts = allShifts().filter((s) => s.kind === 'travail' && users.some((u) => data.days.some((d) => data.entries[u.id]?.[d]?.shift_code === s.code)));
      const foot = h('tfoot', null, workShifts.map((s) => h('tr.staff-row', null,
        h('th.who', { attrs: { scope: 'row' } }, h('span.row.gap-s', null, swatch(s.code), `Effectif ${s.label.toLowerCase()}`)),
        data.days.map((d) => {
          const n = users.filter((u) => data.entries[u.id]?.[d]?.shift_code === s.code).length;
          return h('td', { class: { ...dayClass(d), zero: n === 0 } }, String(n));
        }),
        h('td.total'))));

      return h('div.planning-wrap', null, h('table.planning', null, head, body, foot));
    }

    function userRow(u, dayClass) {
      const entries = data.entries[u.id] || {};
      const hours = data.days.reduce((sum, d) => sum + shiftHours(entries[d]?.shift_code), 0);
      return h('tr', { class: { me: u.id === me } },
        h('th.who', { attrs: { scope: 'row' } },
          h('div.who-name', null, `${u.first_name} ${u.last_name}`),
          h('div.tiny.muted.truncate', null, [u.job_title || ROLE_LABELS[u.role], u.sector_name].filter(Boolean).join(' · '))),
        data.days.map((d) => {
          const e = entries[d];
          const code = e?.shift_code;
          const color = code ? shiftColor(code) : null;
          const title = `${u.first_name} ${u.last_name} — ${shortDate(d)} : ${shiftName(code)}${e?.note ? ` (${e.note})` : ''}`;
          const props = {
            class: { 'shift-cell': true, empty: !code, editable: manage, 'has-note': !!e?.note },
            style: code ? { background: color, color: textOn(color) } : null,
            attrs: { title, 'aria-label': title },
          };
          const cell = manage
            ? h('button', { type: 'button', ...props, onClick: () => editCell(u, d) }, code || '')
            : h('div', props, code || '');
          return h('td', { class: dayClass(d) }, cell);
        }),
        h('td.total.tabular', null, hours ? `${num(hours, 1)} h` : '–'));
    }

    function editCell(u, d) {
      const e = data.entries[u.id]?.[d] || {};
      let code = e.shift_code || null;
      const note = h('input.input', { value: e.note || '', maxLength: 200, placeholder: 'Ex. : remplacement, renfort, formation…' });
      const sectorSel = select(state.sectors.map((s) => [s.id, s.name]), e.sector_id, { placeholder: 'Secteur habituel de l\'agent' });
      const picker = h('div.shift-picker', { attrs: { role: 'radiogroup', 'aria-label': 'Poste' } });
      const renderPicker = () => mount(picker,
        allShifts().map((s) => h('button.shift-choice', {
          type: 'button', class: { active: code === s.code }, attrs: { role: 'radio', 'aria-checked': String(code === s.code) },
          onClick: () => { code = s.code; renderPicker(); },
        }, swatch(s.code), h('span.strong', null, s.label), s.start ? h('span.tiny.muted', null, `${s.start}–${s.end}`) : null)),
        h('button.shift-choice', {
          type: 'button', class: { active: !code }, attrs: { role: 'radio', 'aria-checked': String(!code) },
          onClick: () => { code = null; renderPicker(); },
        }, swatch(null), h('span.strong', null, 'Non planifié')));
      renderPicker();
      const m = modal({
        title: `${u.first_name} ${u.last_name} — ${shortDate(d)}`,
        body: h('div.stack', null,
          h('div.small.muted', null, longDate(d)),
          group('Poste', picker),
          field('Note', note),
          field("Secteur d'affectation", sectorSel, { hint: 'À renseigner en cas de renfort dans un autre secteur.' })),
        footer: [
          h('button.btn', { onClick: () => m.close() }, 'Annuler'),
          h('button.btn.btn-primary', {
            onClick: (ev) => withLoading(ev.currentTarget, async () => {
              const entry = {
                user_id: u.id, date: d, shift_code: code,
                note: note.value.trim() || null,
                sector_id: sectorSel.value ? Number(sectorSel.value) : null,
              };
              await api.put('/schedule', { entries: [entry] });
              data.entries[u.id] ??= {};
              if (code) data.entries[u.id][d] = { shift_code: code, note: entry.note, sector_id: entry.sector_id };
              else delete data.entries[u.id][d];
              m.close();
              renderTable();
              ok('Planning mis à jour');
            }),
          }, icon('check'), 'Enregistrer'),
        ],
      });
    }

    renderTable();
    return h('div.stack.gap-m', null,
      toolbar,
      manage ? h('div.small.muted.no-print', null, 'Touchez une case pour modifier le poste d\'un agent.') : null,
      h('div.print-only.strong', null, `Planning — ${monthLabel(view.month)}`),
      tableHolder,
      legend());
  }

  function openPattern(data) {
    const userSel = colleagueSelect(data.users, '', { placeholder: '— Choisir un agent —' });
    // Un cadre peut aussi se planifier lui-même : on ajoute l'utilisateur courant s'il figure au planning
    const self = data.users.find((u) => u.id === me);
    if (self) userSel.appendChild(h('option', { value: self.id }, `${self.first_name} ${self.last_name} (vous)`));
    const start = h('input.input', { type: 'date', value: data.days[0] });
    const end = h('input.input', { type: 'date', value: data.days[data.days.length - 1] });
    const pattern = h('input.input', { value: 'M M S S R R', placeholder: 'M M S S R R', attrs: { autocapitalize: 'characters', spellcheck: 'false' } });
    const preview = h('div.pattern-preview');
    const overwrite = checkbox('Écraser les postes déjà planifiés sur la période', false);
    const parse = () => pattern.value.trim().toUpperCase().split(/[\s,;]+/).filter(Boolean);
    const invalid = () => parse().filter((c) => c !== '-' && !shiftDef(c));
    const updatePreview = () => {
      const codes = parse();
      const bad = invalid();
      if (!codes.length) return mount(preview, h('div.small.muted', null, 'Saisissez au moins un code.'));
      if (bad.length) return mount(preview, h('div.small.text-danger', null, `Code(s) inconnu(s) : ${bad.join(', ')}`));
      return mount(preview, h('div.row.wrap.gap-xs', null, codes.map((c) => swatch(c))), h('div.tiny.muted', null, `Cycle de ${plural(codes.length, 'jour', 'jours')}, répété sur toute la période.`));
    };
    pattern.addEventListener('input', updatePreview);
    updatePreview();
    const codesHelp = allShifts().map((s) => `${s.code} = ${s.label}`).join(' · ');
    const m = modal({
      title: 'Appliquer un roulement',
      body: h('div.stack', null,
        field('Agent', userSel, { required: true }),
        h('div.form-grid', null, field('Du', start, { required: true }), field('Au', end, { required: true })),
        field('Cycle', pattern, { required: true, hint: `Codes séparés par des espaces (${codesHelp}). « - » laisse le jour inchangé.` }),
        preview,
        overwrite,
        h('div.callout.callout-info.small', null, icon('info'), h('div', null, 'Sans « Écraser », seuls les jours encore vides sont remplis : les congés et échanges déjà saisis sont conservés.'))),
      footer: [
        h('button.btn', { onClick: () => m.close() }, 'Annuler'),
        h('button.btn.btn-primary', {
          onClick: (ev) => {
            if (!userSel.value) { userSel.classList.add('invalid'); userSel.focus(); return undefined; }
            if (!parse().length || invalid().length) { pattern.classList.add('invalid'); pattern.focus(); return undefined; }
            if (!start.value || !end.value || end.value < start.value) { end.classList.add('invalid'); end.focus(); return undefined; }
            return withLoading(ev.currentTarget, async () => {
              const res = await api.post('/schedule/pattern', {
                user_id: Number(userSel.value), start_date: start.value, end_date: end.value,
                pattern: parse(), overwrite: overwrite.input.checked,
              });
              m.close();
              ok(`Roulement appliqué : ${plural(res.count, 'jour planifié', 'jours planifiés')}`);
              show({ silent: true });
            });
          },
        }, icon('check'), 'Appliquer'),
      ],
    });
  }

  // ── Onglet « Échanges » ──────────────────────────────────────────────
  async function renderSwaps() {
    const list = await api.get('/schedule/swaps');
    const isOpen = (s) => ['en_attente', 'acceptee'].includes(s.status);
    const needsMe = (s) => (s.target_user_id === me && s.status === 'en_attente') || (manager && s.status === 'acceptee');
    const todo = list.filter(needsMe);
    const pending = list.filter((s) => isOpen(s) && !needsMe(s));
    const done = list.filter((s) => !isOpen(s));

    const section = (title, items, emptyText) => h('section.stack.gap-s', null,
      h('h2.section-title', null, title, items.length ? h('span.badge.badge-neutral', null, String(items.length)) : null),
      items.length ? h('div.grid.swap-grid', null, items.map(swapCard)) : h('div.small.muted', null, emptyText));

    return h('div.stack.gap-l', null,
      h('div.swap-intro', null,
        h('div.callout.callout-info.small', null, icon('repeat'),
          h('div', null, h('div.strong', null, 'Comment ça marche ?'),
            h('ol.steps', null,
              h('li', null, 'Vous proposez un échange de poste à un(e) collègue.'),
              h('li', null, 'Il/elle accepte (ou refuse) la demande.'),
              h('li', null, 'L\'encadrement valide : le planning des deux agents est mis à jour automatiquement.')))),
        can('swaps.request') ? h('button.btn.btn-primary', { onClick: () => openSwapForm({}) }, icon('plus'), 'Nouvelle demande') : null),
      section(manager ? 'À traiter' : 'En attente de votre réponse', todo, 'Rien à traiter pour le moment.'),
      section('En cours', pending, 'Aucune demande en cours.'),
      section('Historique', done.slice(0, 30), 'Aucune demande traitée.'));
  }

  function swapCard(s) {
    const [lbl, tone, ic] = SWAP_STATUS[s.status] || [s.status, 'neutral', 'info'];
    const isRequester = s.requester_id === me;
    const isTarget = s.target_user_id === me;
    const open = ['en_attente', 'acceptee'].includes(s.status);
    const needsMe = (isTarget && s.status === 'en_attente') || (manager && s.status === 'acceptee');
    const name = (n, mine) => (mine ? 'Vous' : n);
    const leg = (who, mine, date, code) => h('div.swap-leg', null,
      h('div.strong', null, name(who, mine)),
      h('div.small', null, shortDate(date)),
      open ? shiftTag(code) : null);

    const actions = [];
    if (isTarget && s.status === 'en_attente') {
      actions.push(
        h('button.btn.btn-success', { onClick: (ev) => withLoading(ev.currentTarget, () => respond(s, true)) }, icon('check'), 'Accepter'),
        h('button.btn', { onClick: (ev) => withLoading(ev.currentTarget, () => respond(s, false)) }, icon('x'), 'Refuser'),
      );
    }
    if (manager && s.status === 'acceptee') {
      actions.push(
        h('button.btn.btn-success', { onClick: (ev) => withLoading(ev.currentTarget, () => decide(s, true)) }, icon('check-circle'), 'Valider l\'échange'),
        h('button.btn', { onClick: (ev) => withLoading(ev.currentTarget, () => decide(s, false)) }, icon('x'), 'Refuser'),
      );
    } else if (manager && s.status === 'en_attente' && !isTarget) {
      actions.push(h('button.btn.btn-sm', { onClick: (ev) => withLoading(ev.currentTarget, () => decide(s, false)) }, icon('x'), 'Refuser'));
    }
    if (isRequester && open) {
      actions.push(h('button.btn.btn-ghost', { onClick: (ev) => withLoading(ev.currentTarget, () => cancel(s)) }, 'Annuler ma demande'));
    }

    return h('div.card.swap-card', { class: { 'tone-warning': needsMe } },
      h('div.card-body.stack.gap-s', null,
        h('div.row.wrap.between', null, badge(lbl, tone, ic), h('span.tiny.muted', null, `Demandée ${relative(s.created_at)}`)),
        h('div.swap-legs', null,
          leg(s.requester_name, isRequester, s.requester_date, s.requester_shift),
          h('span.swap-arrow', { attrs: { 'aria-label': 'échange avec' } }, icon('repeat')),
          leg(s.target_name, isTarget, s.target_date, s.target_shift)),
        s.reason ? h('div.small', null, h('span.muted', null, 'Motif : '), s.reason) : null,
        s.decision_note ? h('div.small', null, h('span.muted', null, 'Note de l\'encadrement : '), s.decision_note) : null,
        s.decided_by_name ? h('div.tiny.muted', null, `${s.status === 'validee' ? 'Validée' : 'Traitée'} par ${s.decided_by_name} ${relative(s.decided_at)}`) : null),
      actions.length ? h('div.card-footer', null, actions) : null);
  }

  async function afterSwapChange(message) {
    ok(message);
    refreshBadges();
    await show({ silent: true });
  }

  async function respond(s, accept) {
    if (!accept && !(await confirm(`Refuser l'échange proposé par ${s.requester_name} ?`, { okLabel: 'Refuser', danger: true }))) return;
    await api.post(`/schedule/swaps/${s.id}/respond`, { accept });
    await afterSwapChange(accept ? 'Échange accepté : il doit maintenant être validé par l\'encadrement.' : 'Échange refusé.');
  }

  async function decide(s, approve) {
    let note = null;
    if (approve) {
      const okGo = await confirm(`Valider l'échange entre ${s.requester_name} et ${s.target_name} ?`, {
        okLabel: 'Valider', detail: 'Le planning des deux agents sera modifié automatiquement.',
      });
      if (!okGo) return;
    } else {
      note = await promptText({ title: 'Refuser l\'échange', label: 'Motif du refus (visible par les agents)', placeholder: 'Ex. : effectif insuffisant ce jour-là', okLabel: 'Refuser' });
      if (note === null) return;
    }
    await api.post(`/schedule/swaps/${s.id}/decide`, { approve, note: note || null });
    await afterSwapChange(approve ? 'Échange validé : le planning a été mis à jour.' : 'Échange refusé.');
  }

  async function cancel(s) {
    if (!(await confirm('Annuler cette demande d\'échange ?', { okLabel: 'Annuler la demande', danger: true }))) return;
    await api.post(`/schedule/swaps/${s.id}/cancel`);
    await afterSwapChange('Demande annulée.');
  }

  // ── Formulaire de demande d'échange ──────────────────────────────────
  async function openSwapForm({ requester_date: initialDate }) {
    let users; let mine;
    try {
      [users, mine] = await Promise.all([colleagues(), api.get('/schedule/mine')]);
    } catch (err) {
      fail(err);
      return undefined;
    }
    const myShifts = new Map(mine.map((r) => [r.date, r.shift_code]));
    const monthCache = new Map();
    const shiftOf = async (userId, d) => {
      const month = d.slice(0, 7);
      if (!monthCache.has(month)) monthCache.set(month, api.get('/schedule', { month }).catch(() => null));
      const data = await monthCache.get(month);
      return data?.entries?.[userId]?.[d]?.shift_code || null;
    };

    const t = today();
    const myDate = h('input.input', { type: 'date', min: t, value: initialDate || '' });
    const myInfo = h('div.swap-info');
    const colleague = colleagueSelect(users, '', { placeholder: '— Choisir un(e) collègue —' });
    const theirDate = h('input.input', { type: 'date', min: t, value: initialDate || '' });
    const theirInfo = h('div.swap-info');
    const reason = h('textarea.textarea', { maxLength: 500, placeholder: 'Ex. : rendez-vous médical, événement familial…' });
    const summary = h('div');
    let lastMyDate = myDate.value;
    let myCode = null; let theirCode = null;

    async function update() {
      myCode = myDate.value ? myShifts.get(myDate.value) || null : null;
      if (!myDate.value) mount(myInfo);
      else if (myDate.value < t) mount(myInfo, h('span.text-danger', null, 'La date doit être à venir.'));
      else if (!myShifts.has(myDate.value) && myDate.value > addDays(t, 41)) mount(myInfo, h('span.muted', null, 'Date au-delà de votre planning connu.'));
      else if (!isWork(myCode)) mount(myInfo, h('span.text-danger', null, icon('alert', 'icon-sm'), ` Vous n'avez pas de poste travaillé ce jour-là (${shiftName(myCode)}).`));
      else mount(myInfo, h('span', null, 'Votre poste : '), shiftTag(myCode));

      const uid = Number(colleague.value);
      if (!uid || !theirDate.value) { mount(theirInfo); theirCode = null; } else {
        mount(theirInfo, h('span.muted', null, 'Recherche du poste…'));
        theirCode = await shiftOf(uid, theirDate.value);
        const u = users.find((x) => x.id === uid);
        mount(theirInfo, h('span', null, `Poste de ${u?.first_name || 'votre collègue'} : `), shiftTag(theirCode));
      }
      const u = users.find((x) => x.id === uid);
      if (u && isWork(myCode) && myDate.value && theirDate.value) {
        const same = myDate.value === theirDate.value;
        mount(summary, h('div.callout.callout-info.small', null, icon('repeat'), h('div', null,
          same
            ? `Le ${shortDate(myDate.value)}, vous échangez votre poste (${shiftName(myCode)}) contre celui de ${u.first_name} (${shiftName(theirCode)}).`
            : `${u.first_name} reprend votre poste du ${shortDate(myDate.value)} (${shiftName(myCode)}) ; vous reprenez son poste du ${shortDate(theirDate.value)} (${shiftName(theirCode)}).`,
          ' L\'échange devra être accepté par votre collègue puis validé par l\'encadrement.')));
      } else mount(summary);
    }

    myDate.addEventListener('change', () => {
      if (!theirDate.value || theirDate.value === lastMyDate) theirDate.value = myDate.value;
      lastMyDate = myDate.value;
      update();
    });
    theirDate.addEventListener('change', update);
    colleague.addEventListener('change', update);
    update();

    const m = modal({
      title: 'Demander un échange de poste',
      body: h('div.stack', null,
        h('div.form-grid', null,
          h('div', null, field('Ma date', myDate, { required: true }), myInfo),
          h('div', null, field('Collègue', colleague, { required: true }))),
        h('div.form-grid', null,
          h('div', null, field('Date du poste de mon/ma collègue', theirDate, { required: true, hint: 'Identique à la vôtre pour un échange le même jour.' }), theirInfo)),
        summary,
        field('Motif', reason, { hint: 'Facultatif — visible par votre collègue et l\'encadrement.' })),
      footer: [
        h('button.btn', { onClick: () => m.close() }, 'Annuler'),
        h('button.btn.btn-primary', {
          onClick: (ev) => {
            if (!myDate.value) { myDate.classList.add('invalid'); myDate.focus(); return undefined; }
            if (!colleague.value) { colleague.classList.add('invalid'); colleague.focus(); return undefined; }
            if (!theirDate.value) { theirDate.classList.add('invalid'); theirDate.focus(); return undefined; }
            return withLoading(ev.currentTarget, async () => {
              await api.post('/schedule/swaps', {
                target_user_id: Number(colleague.value),
                requester_date: myDate.value,
                target_date: theirDate.value,
                reason: reason.value.trim() || null,
              });
              m.close();
              const u = users.find((x) => x.id === Number(colleague.value));
              ok(`Demande envoyée à ${u ? `${u.first_name} ${u.last_name}` : 'votre collègue'}.`);
              if (active !== 'echanges') { active = 'echanges'; tabBar.setActive('echanges'); syncQuery(); }
              show();
            });
          },
        }, icon('send'), 'Envoyer la demande'),
      ],
    });
    return m;
  }

  const RENDER = { moi: renderMine, equipe: renderTeam, service: renderService, echanges: renderSwaps };

  show();
  return h('div.page.planning-page', null,
    pageHeader('Planning', 'Postes, équipe du jour et échanges entre collègues'),
    tabBar,
    content);
}
