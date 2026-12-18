// Composants d'interface réutilisables : notifications, fenêtres modales, formulaires, badges…
import { h, icon, mount } from './dom.js';
import { state, label } from './store.js';
import { initials, residentName } from './format.js';

// ── Notifications ─────────────────────────────────────────────────────
let toastRoot = null;
export function toast(message, type = 'info', { action, duration = 4500 } = {}) {
  if (!toastRoot) {
    toastRoot = h('div.toasts', { attrs: { role: 'status', 'aria-live': 'polite' } });
    document.body.appendChild(toastRoot);
  }
  const ic = { success: 'check-circle', error: 'alert', warning: 'alert', info: 'info' }[type] || 'info';
  const el = h(`div.toast.toast-${type}`, null, icon(ic), h('div', null, message),
    action ? h('button', { onClick: () => { action.onClick(); el.remove(); } }, action.label) : null);
  toastRoot.appendChild(el);
  setTimeout(() => el.remove(), duration);
  return el;
}
export const ok = (m) => toast(m, 'success');
export const fail = (err) => toast(err?.message || String(err), 'error', { duration: 6500 });

// ── Fenêtres modales ──────────────────────────────────────────────────
const openModals = [];
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && openModals.length) openModals[openModals.length - 1].close();
});

/**
 * modal({ title, body, footer, size: 'sm'|'lg'|'xl', onClose })
 * body/footer : nœud(s) DOM. Retourne { el, body, close, setBody, setFooter }.
 */
export function modal({ title, body, footer, size = '', onClose, dismissible = true } = {}) {
  const bodyEl = h('div.modal-body');
  const footerEl = h('div.modal-footer');
  const box = h(`div.modal${size ? `.modal-${size}` : ''}`, { attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': title || 'Fenêtre' } },
    h('div.modal-header', null,
      h('div.modal-title', null, title || ''),
      dismissible ? h('button.btn.btn-ghost.btn-icon', { attrs: { 'aria-label': 'Fermer' }, onClick: () => api.close() }, icon('x')) : null),
    bodyEl, footerEl);
  const backdrop = h('div.modal-backdrop', { onMousedown: (e) => { if (e.target === backdrop && dismissible) api.close(); } }, box);
  const prevFocus = document.activeElement;
  const api = {
    el: box,
    body: bodyEl,
    close(result) {
      if (!backdrop.isConnected) return;
      backdrop.remove();
      openModals.splice(openModals.indexOf(api), 1);
      document.body.style.overflow = openModals.length ? 'hidden' : '';
      prevFocus?.focus?.();
      onClose?.(result);
    },
    setBody(...nodes) { mount(bodyEl, ...nodes); },
    setFooter(...nodes) { mount(footerEl, ...nodes); footerEl.hidden = !nodes.flat().filter(Boolean).length; },
  };
  api.setBody(body);
  api.setFooter(footer);
  document.body.appendChild(backdrop);
  document.body.style.overflow = 'hidden';
  openModals.push(api);
  setTimeout(() => (box.querySelector('[autofocus], input:not([type=hidden]), select, textarea') || box.querySelector('button'))?.focus(), 30);
  return api;
}

export function confirm(message, { title = 'Confirmation', okLabel = 'Confirmer', danger = false, detail } = {}) {
  return new Promise((resolve) => {
    let result = false;
    const m = modal({
      title, size: 'sm',
      body: h('div.stack', null, h('p', null, message), detail ? h('p.muted.small', null, detail) : null),
      footer: [
        h('button.btn', { onClick: () => m.close() }, 'Annuler'),
        h(`button.btn.${danger ? 'btn-danger' : 'btn-primary'}`, { onClick: () => { result = true; m.close(); } }, okLabel),
      ],
      onClose: () => resolve(result),
    });
  });
}

/** Demande une saisie texte (motif, commentaire…) */
export function promptText({ title, label: lbl, placeholder = '', okLabel = 'Valider', required = false, multiline = true, value = '' }) {
  return new Promise((resolve) => {
    let result = null;
    const input = multiline ? h('textarea.textarea', { placeholder, value }) : h('input.input', { placeholder, value });
    const submit = () => {
      if (required && !input.value.trim()) { input.classList.add('invalid'); input.focus(); return; }
      result = input.value.trim();
      m.close();
    };
    const m = modal({
      title, size: 'sm',
      body: field(lbl, input),
      footer: [h('button.btn', { onClick: () => m.close() }, 'Annuler'), h('button.btn.btn-primary', { onClick: submit }, okLabel)],
      onClose: () => resolve(result),
    });
  });
}

// ── Formulaires ───────────────────────────────────────────────────────
export function field(labelText, control, { hint, required, cls } = {}) {
  const id = control.id || `f${Math.random().toString(36).slice(2, 9)}`;
  if (control.tagName && !control.id) control.id = id;
  return h(`div.field${cls ? `.${cls}` : ''}`, null,
    labelText ? h('label', { htmlFor: id }, labelText, required ? h('span.req', null, ' *') : null) : null,
    control,
    hint ? h('div.hint', null, hint) : null);
}

/** <select> à partir d'un objet {valeur: libellé} ou d'un tableau [[valeur, libellé]] */
export function select(options, value, props = {}) {
  const entries = Array.isArray(options) ? options : Object.entries(options).map(([k, v]) => [k, typeof v === 'object' ? v.label : v]);
  const el = h('select.select', props,
    props.placeholder !== undefined ? h('option', { value: '' }, props.placeholder) : null,
    entries.map(([k, v]) => h('option', { value: k, selected: String(k) === String(value ?? '') }, v)));
  return el;
}

/** Groupe de boutons à choix unique. onChange(valeur). */
export function segmented(options, value, onChange, { cls = '', allowNone = false } = {}) {
  const entries = Array.isArray(options) ? options : Object.entries(options).map(([k, v]) => [k, typeof v === 'object' ? v.label : v]);
  let current = value;
  const wrap = h('div.segmented', { class: cls || null, attrs: { role: 'radiogroup' } });
  const render = () => {
    mount(wrap, entries.map(([k, v]) => h('button', {
      type: 'button',
      class: { active: String(k) === String(current ?? '') },
      attrs: { role: 'radio', 'aria-checked': String(String(k) === String(current ?? '')) },
      onClick: () => {
        current = allowNone && String(k) === String(current) ? null : k;
        render();
        onChange?.(current);
      },
    }, v)));
  };
  render();
  wrap.getValue = () => current;
  wrap.setValue = (v) => { current = v; render(); };
  return wrap;
}

export function checkbox(labelText, checked, onChange, props = {}) {
  const input = h('input', { type: 'checkbox', checked, onChange: (e) => onChange?.(e.target.checked), ...props });
  const el = h('label.check', null, input, h('span', null, labelText));
  el.input = input;
  return el;
}

export function switchInput(labelText, checked, onChange) {
  const input = h('input', { type: 'checkbox', checked, onChange: (e) => onChange?.(e.target.checked) });
  const el = h('label.switch', null, input, h('span', null, labelText));
  el.input = input;
  return el;
}

/** Exécute une action asynchrone en affichant l'état de chargement sur un bouton */
export async function withLoading(btn, fn) {
  if (btn?.classList.contains('loading')) return undefined;
  btn?.classList.add('loading');
  btn && (btn.disabled = true);
  try {
    return await fn();
  } catch (err) {
    fail(err);
    return undefined;
  } finally {
    if (btn) { btn.classList.remove('loading'); btn.disabled = false; }
  }
}

/** Lit les valeurs d'un formulaire construit avec des name="…" */
export function formValues(form) {
  const out = {};
  for (const el of form.querySelectorAll('[name]')) {
    if (el.type === 'checkbox') out[el.name] = el.checked;
    else if (el.type === 'number') out[el.name] = el.value === '' ? null : Number(el.value);
    else out[el.name] = el.value === '' ? null : el.value;
  }
  return out;
}

// ── Affichage ─────────────────────────────────────────────────────────
export function badge(text, tone = 'neutral', ic) {
  return h(`span.badge.badge-${tone}`, null, ic ? icon(ic) : null, text);
}

export function count(n, cls = '') {
  return n ? h(`span.count${cls ? `.${cls}` : ''}`, null, n > 99 ? '99+' : String(n)) : null;
}

// État vide illustré. tone « success » (vert) pour les bonnes nouvelles : « Tout est fait », « Aucune alerte »…
// Par défaut, l'icône check-circle prend ce ton.
export function empty(ic, title, text, action, { tone = ic === 'check-circle' ? 'success' : '' } = {}) {
  return h(`div.empty${tone ? `.empty-${tone}` : ''}`, null,
    h('div.empty-art', null, icon(ic)),
    h('div.empty-title', null, title), text ? h('div.small', null, text) : null,
    action ? h('div.mt-m', null, action) : null);
}

// Retour haptique (téléphones Android ; iOS ne permet pas la vibration depuis le web).
// Désactivable dans Mon profil. tap : validation simple ; warning : statut à signaler.
const HAPTICS = { tap: 12, success: 15, warning: [30, 60, 30] };
export function haptic(kind = 'tap') {
  if (state.user?.preferences?.haptics === false) return;
  try { navigator.vibrate?.(HAPTICS[kind] ?? HAPTICS.tap); } catch { /* non pris en charge */ }
}

export function spinner() {
  return h('div.spinner', { attrs: { role: 'progressbar', 'aria-label': 'Chargement' } });
}

export function loadingPage() {
  return h('div.page-loading', null, spinner());
}

// Squelette affiché pendant le chargement d'un écran (apparition retardée pour éviter un flash)
export function pageSkeleton() {
  return h('div.page-skeleton', { attrs: { role: 'status', 'aria-label': 'Chargement' } },
    h('div.skeleton.sk-title'), h('div.skeleton.sk-sub'),
    h('div.sk-row', null, h('div.skeleton.sk-chip'), h('div.skeleton.sk-chip'), h('div.skeleton.sk-chip')),
    h('div.sk-grid', null, [0, 1, 2].map(() => h('div.skeleton.sk-card'))),
    h('div.skeleton.sk-block'), h('div.skeleton.sk-block.short'));
}

export function errorBox(err, retry) {
  return h('div.callout.callout-danger.mt-m', null, icon('alert'),
    h('div.spinner-free', null, h('div.strong', null, 'Impossible de charger les données'), h('div.small', null, err?.message || String(err)),
      retry ? h('button.btn.btn-sm.mt-s', { onClick: retry }, icon('refresh'), 'Réessayer') : null));
}

const AVATAR_COLORS = ['#1f7a68', '#2f66b3', '#8e44ad', '#c2185b', '#b35418', '#0e7490', '#5e35b1', '#00727d', '#6d4c41', '#2e7d32'];
export function avatar(first, last, cls = '') {
  const txt = initials(first, last);
  const color = AVATAR_COLORS[(txt.charCodeAt(0) + (txt.charCodeAt(1) || 0)) % AVATAR_COLORS.length];
  return h(`span.avatar${cls ? `.${cls}` : ''}`, { style: { background: color }, attrs: { 'aria-hidden': 'true' } }, txt);
}

export function roomBadge(room, cls = '') {
  return h(`span.avatar.room${cls ? `.${cls}` : ''}`, { attrs: { title: `Chambre ${room}` } }, room || '–');
}

export function progress(value, total, tone, label = 'Progression') {
  const p = total ? Math.min(100, Math.round((value / total) * 100)) : 0;
  const t = tone || (p >= 90 ? 'success' : p >= 50 ? '' : 'warning');
  return h('div.progress', { attrs: { role: 'progressbar', 'aria-label': label, 'aria-valuetext': `${value} sur ${total}`, 'aria-valuenow': p, 'aria-valuemin': 0, 'aria-valuemax': 100 } },
    h(`div.progress-bar${t ? `.${t}` : ''}`, { style: { width: `${p}%` } }));
}

export function kpi(labelText, value, { sub, tone, ic, href } = {}) {
  return h(href ? 'a.kpi' : 'div.kpi', { class: tone ? `tone-${tone}` : '', href },
    h('div.kpi-label', null, ic ? icon(ic, 'icon-sm') : null, labelText),
    h('div.kpi-value', null, value),
    sub ? h('div.kpi-sub', null, sub) : null);
}

export function levelBadge(level) {
  const map = { critique: ['Critique', 'danger', 'alert'], attention: ['Attention', 'warning', 'alert'], info: ['Info', 'info', 'info'] };
  const [t, tone, ic] = map[level] || [level, 'neutral', 'info'];
  return badge(t, tone, ic);
}

export function priorityBadge(p) {
  if (p === 'urgente') return badge('Urgente', 'danger', 'zap');
  if (p === 'importante') return badge('Importante', 'warning', 'alert');
  return null;
}

/** Pastilles de risques d'un résident */
export function riskBadges(r, { compact = false } = {}) {
  const items = [];
  const add = (lvl, ic, text, title) => { if (lvl > 0) items.push(h(`span.risk.r${lvl}`, { attrs: { title } }, icon(ic), compact ? null : text)); };
  add(r.fall_risk, 'walk', 'Chute', `Risque de chute ${lvl(r.fall_risk)}`);
  add(r.swallowing_risk, 'alert', 'Fausse route', `Risque de fausse route ${lvl(r.swallowing_risk)}`);
  add(r.pressure_risk, 'bandage', 'Escarre', `Risque d'escarre ${lvl(r.pressure_risk)}`);
  add(r.wandering_risk, 'move', 'Fugue', `Risque de fugue / déambulation ${lvl(r.wandering_risk)}`);
  return items.length ? h('span.risks', null, items) : null;
}
const lvl = (n) => ({ 1: 'modéré', 2: 'élevé' }[n] || 'faible');

export function categoryIcon(category) {
  const def = state.meta?.care_categories?.[category];
  return h(`span.cat-icon.cat-${category}`, { attrs: { title: def?.label || category } }, icon(def?.icon || 'dots', 'icon-sm'));
}

/** Liste déroulante de résidents (avec recherche par saisie, regroupée par secteur) */
export function residentSelect(residents, value, props = {}) {
  const bySector = new Map();
  for (const r of residents) {
    const key = r.sector_name || 'Sans secteur';
    if (!bySector.has(key)) bySector.set(key, []);
    bySector.get(key).push(r);
  }
  return h('select.select', props,
    h('option', { value: '' }, props.placeholder || '— Choisir un résident —'),
    [...bySector.entries()].map(([sector, list]) => h('optgroup', { label: sector },
      list.map((r) => h('option', { value: r.id, selected: String(r.id) === String(value ?? '') }, `${r.room ? `${r.room} · ` : ''}${residentName(r, { civility: false })}`)))));
}

/** Barre d'onglets ; onChange(clé). Retourne l'élément avec setActive(). */
export function tabs(items, active, onChange) {
  const el = h('div.tabs', { attrs: { role: 'tablist' } });
  let current = active;
  const render = () => mount(el, items.filter(Boolean).map(([key, text, extra]) => h('button.tab', {
    class: { active: key === current }, attrs: { role: 'tab', 'aria-selected': String(key === current) },
    onClick: () => { current = key; render(); onChange(key); },
  }, text, extra || null)));
  render();
  el.setActive = (k) => { current = k; render(); };
  return el;
}

export function sectorSelect(value, onChange, { all = 'Tous les secteurs', cls = '' } = {}) {
  return h(`select.select${cls ? `.${cls}` : ''}`, { onChange: (e) => onChange(e.target.value ? Number(e.target.value) : null), attrs: { 'aria-label': 'Secteur' } },
    h('option', { value: '' }, all),
    state.sectors.map((s) => h('option', { value: s.id, selected: Number(value) === s.id }, s.name)));
}

export function metaLabel(group, key) { return label(group, key); }

export function pageHeader(title, subtitle, actions = []) {
  return h('div.page-header', null,
    h('div', null, h('h1.page-title', null, title), subtitle ? h('div.page-subtitle', null, subtitle) : null),
    actions?.length ? h('div.page-actions', null, actions) : null);
}
