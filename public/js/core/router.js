// Routeur à base de hash (#/residents/12) avec chargement paresseux des pages.
//
// Une page est un module exportant par défaut : async function (ctx) → Node
//   ctx.params   : paramètres d'URL (/residents/:id → { id })
//   ctx.query    : paramètres après « ? » (#/transmissions?unread=1)
//   ctx.root     : conteneur de la page
//   ctx.onCleanup(fn) : fonction appelée en quittant la page
//   ctx.on(event, fn) : abonnement au bus d'événements, désabonné automatiquement
//   ctx.setTitle(titre) : titre affiché dans la barre supérieure
import { h, icon, mount } from './dom.js';
import { on as busOn, emit } from './store.js';
import { pageSkeleton, errorBox, empty } from './ui.js';

const routes = [];
let current = null;
let rootEl = null;
let renderId = 0;

export function route(pattern, loader, options = {}) {
  const keys = [];
  const re = new RegExp(`^${pattern.replace(/\/:([a-zA-Z_]+)/g, (_, k) => { keys.push(k); return '/([^/]+)'; })}/?$`);
  routes.push({ pattern, re, keys, loader, ...options });
}

export function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = raw.split('?');
  return { path: path || '/', query: Object.fromEntries(new URLSearchParams(qs || '')) };
}

export function navigate(path, { replace = false } = {}) {
  const target = `#${path}`;
  if (location.hash === target) return render();
  if (replace) history.replaceState(null, '', target);
  else location.hash = target;
  if (replace) render();
  return undefined;
}

export function currentPath() {
  return parseHash().path;
}

/** Met à jour les paramètres de requête sans recharger la page */
export function setQuery(params) {
  const { path, query } = parseHash();
  const next = { ...query, ...params };
  for (const k of Object.keys(next)) if (next[k] === null || next[k] === undefined || next[k] === '') delete next[k];
  const qs = new URLSearchParams(next).toString();
  history.replaceState(null, '', `#${path}${qs ? `?${qs}` : ''}`);
}

export async function render() {
  if (!rootEl) return;
  const { path, query } = parseHash();
  const match = routes.map((r) => ({ r, m: path.match(r.re) })).find((x) => x.m);
  const id = ++renderId;
  // Nettoyage de la page précédente
  if (current) {
    for (const fn of current.cleanups) { try { fn(); } catch (e) { console.error(e); } }
    current = null;
  }
  if (!match) {
    emit('route', { path, route: null });
    emit('title', 'Page introuvable');
    mount(rootEl, h('div.page', null, empty('map', 'Page introuvable', 'Ce lien ne correspond à aucune page de l\'application.',
      h('a.btn.btn-primary', { href: '#/' }, icon('home'), 'Retour à l\'accueil'))));
    announcePage('Page introuvable');
    return;
  }
  const params = Object.fromEntries(match.r.keys.map((k, i) => [k, decodeURIComponent(match.m[i + 1])]));
  const ctx = {
    params, query, path, root: rootEl, cleanups: [],
    onCleanup(fn) { this.cleanups.push(fn); },
    on(event, fn) { this.cleanups.push(busOn(event, fn)); },
    setTitle(t) { emit('title', t); },
    isActive() { return id === renderId; },
  };
  current = ctx;
  emit('route', { path, route: match.r });
  if (match.r.title) emit('title', match.r.title);
  mount(rootEl, pageSkeleton());
  try {
    const mod = await match.r.loader();
    if (id !== renderId) return;
    const node = await mod.default(ctx);
    if (id !== renderId) return;
    mount(rootEl, node);
    window.scrollTo(0, 0);
    announcePage(match.r.title);
  } catch (err) {
    console.error(err);
    if (id !== renderId) return;
    mount(rootEl, h('div.page', null, errorBox(err, () => render())));
    announcePage(match.r.title);
  }
}

let firstRender = true;
// Chaque écran a un titre de niveau 1 (au besoin invisible) qui reçoit le focus après une
// navigation : les lecteurs d'écran annoncent ainsi la nouvelle page.
function announcePage(title) {
  if (!rootEl) return;
  let h1 = [...rootEl.querySelectorAll('h1')].find((x) => x.getClientRects().length > 0);
  if (!h1) {
    h1 = h('h1.sr-only', null, title || document.title);
    rootEl.prepend(h1);
  }
  if (firstRender) { firstRender = false; return; }
  if (!h1.hasAttribute('tabindex')) h1.setAttribute('tabindex', '-1');
  const active = document.activeElement;
  // Ne pas voler le focus d'un champ (ex. recherche globale qui navigue)
  if (active && active !== document.body && rootEl.contains(active)) return;
  h1.focus({ preventScroll: true });
}

export function start(root) {
  rootEl = root;
  window.addEventListener('hashchange', render);
  render();
}

export function stop() {
  window.removeEventListener('hashchange', render);
  if (current) for (const fn of current.cleanups) { try { fn(); } catch { /* ignore */ } }
  current = null;
  rootEl = null;
}

export function getRoutes() { return routes; }
