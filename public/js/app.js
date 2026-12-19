// Point d'entrée de l'interface : démarrage, coquille (menu, barre supérieure), routes.
import { h, icon, mount, debounce } from './core/dom.js';
import { state, on, emit, can, setSector } from './core/store.js';
import { api, flushOutbox, ApiError } from './core/api.js';
import * as outbox from './core/outbox.js';
import * as router from './core/router.js';
import * as realtime from './core/realtime.js';
import * as idle from './core/idle.js';
import { toast, count, avatar } from './core/ui.js';
import { residentName } from './core/format.js';
import { disablePush, setAppBadge, syncPush } from './core/push.js';
import { enablePullToRefresh } from './core/pull-refresh.js';

const app = document.getElementById('app');

// ── Routes ────────────────────────────────────────────────────────────
const P = (name) => () => import(`./pages/${name}.js`);
router.route('/', P('dashboard'), { title: 'Accueil' });
router.route('/tournee', P('tournee'), { title: 'Ma tournée' });
router.route('/residents', P('residents'), { title: 'Résidents' });
router.route('/residents/:id', P('resident'), { title: 'Dossier résident' });
router.route('/agenda', P('agenda'), { title: 'Agenda' });
router.route('/contentions', P('restraints'), { title: 'Contentions' });
router.route('/transmissions', P('transmissions'), { title: 'Transmissions' });
router.route('/surveillance', P('surveillance'), { title: 'Surveillance' });
router.route('/nutrition', P('nutrition'), { title: 'Nutrition' });
router.route('/fin-de-poste', P('end-of-shift'), { title: 'Avant de partir' });
router.route('/alertes', P('alerts'), { title: 'Alertes' });
router.route('/evenements', P('incidents'), { title: 'Événements indésirables' });
router.route('/planning', P('planning'), { title: 'Planning' });
router.route('/messages', P('messages'), { title: 'Messages' });
router.route('/messages/:id', P('messages'), { title: 'Messages' });
router.route('/protocoles', P('protocols'), { title: 'Protocoles' });
router.route('/protocoles/:id', P('protocol'), { title: 'Protocole' });
router.route('/formation', P('formation'), { title: 'Formation' });
router.route('/formation/:id', P('quiz'), { title: 'Quiz' });
router.route('/pilotage', P('pilotage'), { title: 'Pilotage' });
router.route('/admin/personnel', P('admin-users'), { title: 'Personnel' });
router.route('/admin/parametres', P('admin-settings'), { title: 'Paramètres' });
router.route('/admin/audit', P('audit'), { title: "Journal d'audit" });
router.route('/profil', P('profile'), { title: 'Mon profil' });
router.route('/aide', P('help'), { title: 'Aide' });
router.route('/imprimer/dlu/:id', P('print-dlu'), { title: 'Dossier de liaison d\'urgence' });
router.route('/imprimer/releve', P('print-handover'), { title: 'Fiche de relève' });
router.route('/imprimer/qr', P('print-qr'), { title: 'Étiquettes QR des chambres' });
router.route('/chambre/:room', P('room'), { title: 'Chambre' });

// ── Navigation ────────────────────────────────────────────────────────
const NAV = [
  { section: 'Au quotidien' },
  { href: '#/', label: 'Accueil', icon: 'home', match: /^\/$/ },
  { href: '#/tournee', label: 'Ma tournée', icon: 'clipboard-check', match: /^\/tournee/ },
  { href: '#/residents', label: 'Résidents', icon: 'users', match: /^\/residents/ },
  { href: '#/agenda', label: 'Agenda', icon: 'calendar-check', match: /^\/agenda/ },
  { href: '#/contentions', label: 'Contentions', icon: 'link', match: /^\/contentions/, badge: 'restraints' },
  { href: '#/transmissions', label: 'Transmissions', icon: 'file-text', match: /^\/transmissions/, badge: 'transmissions' },
  { href: '#/surveillance', label: 'Surveillance', icon: 'activity', match: /^\/surveillance/ },
  { href: '#/nutrition', label: 'Nutrition', icon: 'utensils', match: /^\/nutrition/, badge: 'nutrition' },
  { href: '#/alertes', label: 'Alertes', icon: 'bell', match: /^\/alertes/, badge: 'alerts' },
  { href: '#/evenements', label: 'Événements indésirables', icon: 'flag', match: /^\/evenements/, badge: 'incidents' },
  { section: 'Équipe' },
  { href: '#/planning', label: 'Planning', icon: 'calendar', match: /^\/planning/, badge: 'swaps' },
  { href: '#/messages', label: 'Messages', icon: 'message', match: /^\/messages/, badgeFn: (b) => (b.messages || 0) + (b.announcements || 0) },
  { href: '#/protocoles', label: 'Protocoles', icon: 'book', match: /^\/protocoles/, badge: 'protocols', badgeCls: 'neutral' },
  { href: '#/formation', label: 'Formation', icon: 'award', match: /^\/formation/ },
  { href: '#/aide', label: 'Aide', icon: 'help-circle', match: /^\/aide/ },
  { section: 'Encadrement', perm: 'stats.view' },
  { href: '#/pilotage', label: 'Pilotage', icon: 'chart', match: /^\/pilotage/, perm: 'stats.view' },
  { href: '#/admin/personnel', label: 'Personnel', icon: 'user-plus', match: /^\/admin\/personnel/, perm: 'users.manage' },
  { href: '#/admin/audit', label: "Journal d'audit", icon: 'shield', match: /^\/admin\/audit/, perm: 'audit.view' },
  { href: '#/admin/parametres', label: 'Paramètres', icon: 'sliders', match: /^\/admin\/parametres/, perm: 'settings.manage' },
];

const BOTTOM = [
  { href: '#/', label: 'Accueil', icon: 'home', match: /^\/$/ },
  { href: '#/tournee', label: 'Tournée', icon: 'clipboard-check', match: /^\/tournee/ },
  { href: '#/residents', label: 'Résidents', icon: 'users', match: /^\/residents/ },
  { href: '#/transmissions', label: 'Transmis.', icon: 'file-text', match: /^\/transmissions/, badge: 'transmissions' },
];

function badgeValue(item) {
  if (item.badgeFn) return item.badgeFn(state.badges || {});
  return item.badge ? state.badges?.[item.badge] || 0 : 0;
}

function navLinks(items, onClick) {
  return items.filter((i) => !i.perm || can(i.perm)).map((i) => {
    if (i.section) return h('div.nav-section', null, i.section);
    const a = h('a', { href: i.href, dataset: { nav: i.href }, onClick }, icon(i.icon), h('span', null, i.label), count(badgeValue(i), i.badgeCls || ''));
    a._item = i;
    return a;
  });
}

function updateNavState() {
  const path = router.currentPath();
  for (const a of document.querySelectorAll('[data-nav]')) {
    const item = a._item;
    if (!item) continue;
    a.classList.toggle('active', item.match.test(path));
    const old = a.querySelector('.count');
    const n = badgeValue(item);
    const fresh = count(n, item.badgeCls || '');
    if (old && fresh) old.replaceWith(fresh);
    else if (old) old.remove();
    else if (fresh) a.appendChild(fresh);
  }
  const menuBadge = document.getElementById('menu-badge');
  const pending = (state.badges?.alerts || 0) + (state.badges?.messages || 0) + (state.badges?.swaps || 0);
  if (menuBadge) menuBadge.replaceChildren(...(pending ? [count(pending)] : []));
  // Pastille sur l'icône de l'application installée
  setAppBadge(state.user ? pending : 0);
}

// ── Recherche globale ─────────────────────────────────────────────────
function searchBox() {
  const results = h('div.search-results', { hidden: true });
  const input = h('input.input', { type: 'search', placeholder: 'Rechercher un résident, un protocole…', attrs: { 'aria-label': 'Recherche' } });
  const close = () => { results.hidden = true; };
  const run = debounce(async () => {
    const term = input.value.trim();
    if (term.length < 2) return close();
    try {
      const r = await api.get('/search', { q: term });
      const groups = [];
      if (r.residents.length) groups.push(h('div.group-title', null, 'Résidents'), ...r.residents.map((x) => h('a', { href: `#/residents/${x.id}`, onClick: close }, icon('user'), `${x.room ? `${x.room} · ` : ''}${residentName(x, { civility: false })}`)));
      if (r.protocols.length) groups.push(h('div.group-title', null, 'Protocoles'), ...r.protocols.map((x) => h('a', { href: `#/protocoles/${x.id}`, onClick: close }, icon('book'), x.title)));
      if (r.users.length) groups.push(h('div.group-title', null, 'Équipe'), ...r.users.map((x) => h('a', { href: `#/messages?to=${x.id}`, onClick: close }, icon('message'), `${x.first_name} ${x.last_name}`)));
      mount(results, groups.length ? groups : h('div.muted.small', { style: { padding: '0.75rem' } }, 'Aucun résultat'));
      results.hidden = false;
    } catch { close(); }
  }, 250);
  input.addEventListener('input', run);
  input.addEventListener('focus', () => { if (input.value.trim().length >= 2) run(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { input.value = ''; close(); input.blur(); }
    if (e.key === 'Enter') results.querySelector('a')?.click();
  });
  document.addEventListener('click', (e) => { if (!wrap.contains(e.target)) close(); });
  const wrap = h('div.search-box', null, icon('search'), input, results);
  return wrap;
}

// ── Coquille ──────────────────────────────────────────────────────────
/** Instance de démonstration : rappel permanent que les données sont fictives */
function demoPill() {
  if (!state.publicInfo?.demo) return null;
  return h('span.status-pill.demo-pill', { attrs: { title: 'Démonstration : données fictives. Ne saisissez aucune donnée réelle.' } },
    icon('info', 'icon-sm'), 'Démo', h('span.sr-only', null, ' : données fictives, ne saisissez aucune donnée réelle'));
}

function connectionPill() {
  const el = h('span.status-pill');
  const update = () => {
    el.className = 'status-pill';
    if (!state.online) {
      el.classList.add('offline');
      mount(el, icon('cloud-off', 'icon-sm'), h('span.hide-mobile', null, 'Hors ligne'), state.outboxCount ? ` · ${state.outboxCount}` : '');
    } else if (state.outboxCount) {
      el.classList.add('sync');
      mount(el, icon('refresh', 'icon-sm'), `${state.outboxCount} en attente`);
    } else {
      el.hidden = true;
      return;
    }
    el.hidden = false;
  };
  on('online', update);
  on('outbox', update);
  update();
  return el;
}

function openDrawer() {
  const close = () => { backdrop.remove(); drawer.remove(); };
  const drawer = h('nav.drawer', { attrs: { 'aria-label': 'Menu' } },
    brand(),
    h('div.nav', null, navLinks(NAV, close)),
    h('div.sidebar-footer', null, userChip(close), h('button.btn.btn-ghost.btn-block.mt-s', { onClick: () => { close(); logout(); } }, icon('logout'), 'Se déconnecter')));
  const backdrop = h('div.drawer-backdrop', { onClick: close });
  document.body.append(backdrop, drawer);
  updateNavState();
}

function brand() {
  return h('a.brand', { href: '#/' },
    h('img.brand-logo', { src: '/icons/icon.svg', alt: '' }),
    h('div', null, h('div.brand-name', null, state.settings?.app_name || 'AideSoin'), h('div.brand-sub', null, state.settings?.establishment?.name || '')));
}

function userChip(onClick) {
  const u = state.user;
  return h('a.user-chip', { href: '#/profil', onClick }, avatar(u.first_name, u.last_name, 'avatar-sm'),
    h('div.who', null, h('div', null, `${u.first_name} ${u.last_name}`), h('div', null, u.job_title || u.role_label)));
}

function renderShell() {
  const title = h('div.topbar-title.only-mobile', null, state.settings?.app_name || 'AideSoin');
  on('title', (t) => { title.textContent = t; document.title = `${t} · ${state.settings?.app_name || 'AideSoin'}`; });
  const main = h('main.main', { id: 'main', attrs: { tabindex: '-1' } });
  const offlineBanner = h('div.offline-banner', { hidden: state.online }, icon('cloud-off', 'icon-sm'), ' Mode hors ligne : vos saisies sont conservées sur l\'appareil et seront envoyées au retour du réseau.');
  on('online', (v) => { offlineBanner.hidden = v; });

  const shell = h('div.shell', null,
    h('aside.sidebar', null,
      brand(),
      h('nav.nav', { attrs: { 'aria-label': 'Navigation principale' } }, navLinks(NAV)),
      h('div.sidebar-footer', null, userChip(), h('button.btn.btn-ghost.btn-block.btn-sm.mt-s', { onClick: logout }, icon('logout'), 'Se déconnecter'))),
    h('header.topbar', null,
      h('button.btn.btn-ghost.btn-icon.only-mobile', { onClick: openDrawer, attrs: { 'aria-label': 'Menu' } }, icon('menu')),
      title,
      searchBox(),
      h('div.spacer.hide-mobile'),
      demoPill(),
      connectionPill(),
      h('a.btn.btn-ghost.btn-icon', { href: '#/alertes', attrs: { title: 'Alertes' }, style: { position: 'relative' } }, icon('bell'), h('span.sr-only', null, 'Alertes'),
        h('span', { id: 'bell-badge', style: { position: 'absolute', top: '2px', right: '0' } })),
      h('a.hide-mobile', { href: '#/profil', attrs: { title: 'Mon profil' } }, avatar(state.user.first_name, state.user.last_name, 'avatar-sm'))),
    h('div', { style: { gridArea: 'main', minWidth: 0 } }, offlineBanner, main),
    h('nav.bottom-nav', { attrs: { 'aria-label': 'Navigation rapide' } },
      BOTTOM.map((i) => {
        const a = h('a', { href: i.href, dataset: { nav: i.href } }, icon(i.icon), h('span', null, i.label), count(badgeValue(i)));
        a._item = i;
        return a;
      }),
      h('button', { onClick: openDrawer, attrs: { 'aria-haspopup': 'dialog' } }, icon('grid'), h('span', null, 'Plus'), h('span', { id: 'menu-badge' }))));

  mount(app, shell);
  const updateBell = () => {
    const el = document.getElementById('bell-badge');
    if (el) el.replaceChildren(...(state.badges?.alerts ? [count(state.badges.alerts)] : []));
  };
  on('badges', () => { updateNavState(); updateBell(); });
  on('route', () => { updateNavState(); document.querySelectorAll('.drawer, .drawer-backdrop').forEach((e) => e.remove()); });
  router.start(main);
}

// ── Préférences d'affichage ───────────────────────────────────────────
export function applyPreferences(prefs = state.user?.preferences || {}) {
  const root = document.documentElement;
  const theme = prefs.theme || 'auto';
  const dark = theme === 'sombre' || (theme === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  root.dataset.theme = dark ? 'sombre' : 'clair';
  root.dataset.font = prefs.font_size || 'normal';
  if (prefs.high_contrast) root.dataset.contrast = 'haut'; else delete root.dataset.contrast;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#172221' : '#1f7a68');
}
window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => applyPreferences());

// ── Session ───────────────────────────────────────────────────────────
async function loadSession() {
  const me = await api.get('/auth/me');
  if (!me.user) throw new ApiError(401, 'Non connecté');
  state.user = me.user;
  state.permissions = new Set(me.permissions);
  state.serverDay = { today: me.today, care_date: me.care_date };
  applyPreferences(me.user.preferences);
  return me;
}

async function loadMeta() {
  const meta = await api.get('/meta');
  state.meta = meta;
  state.settings = meta.settings;
  state.sectors = meta.sectors;
  let saved = null;
  try { saved = localStorage.getItem('aidesoin.sector'); } catch { /* ignore */ }
  const def = state.user.preferences?.default_sector;
  state.sector = saved !== null && saved !== '' ? Number(saved) : (saved === '' ? null : def || null);
  if (state.sector && !state.sectors.some((s) => s.id === state.sector)) state.sector = null;
}

// Tirer pour actualiser : seulement dans l'application installée (voir core/pull-refresh.js)
let stopPullToRefresh = () => {};

async function startApp() {
  await loadMeta();
  // Notifications : abonnement de cet appareil à renouveler ou à retirer (appareil partagé)
  syncPush(state.user.id);
  renderShell();
  stopPullToRefresh();
  stopPullToRefresh = enablePullToRefresh(() => Promise.all([router.render(), realtime.refreshBadges()]));
  realtime.connect();
  idle.start(() => logout({ locked: true }));
  await outbox.refreshCount();
  if (state.outboxCount) flushOutbox();
}

export async function afterLogin() {
  await loadSession();
  if (state.user.must_change_password) return showLogin({ mustChange: true });
  return startApp();
}

async function clearLocalData() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    reg?.active?.postMessage({ type: 'clear-api-cache' });
    await caches?.delete('aidesoin-api');
  } catch { /* ignore */ }
}

export async function logout({ locked = false } = {}) {
  const username = state.user?.username;
  if (state.outboxCount && !locked) {
    const { confirm } = await import('./core/ui.js');
    const okToLeave = await confirm(`${state.outboxCount} saisie(s) hors ligne n'ont pas encore été envoyées. Si vous vous déconnectez maintenant, elles seront perdues.`, { title: 'Saisies en attente', okLabel: 'Se déconnecter quand même', danger: true });
    if (!okToLeave) return;
    await outbox.clear();
  }
  // Déconnexion volontaire : cet appareil ne reçoit plus les notifications de ce compte
  // (indispensable sur une tablette partagée). Le verrouillage automatique les conserve.
  if (!locked) { try { await disablePush({ silent: true }); } catch { /* ignore */ } }
  try { await api.post('/auth/logout'); } catch { /* hors ligne */ }
  idle.stop();
  realtime.disconnect();
  router.stop();
  stopPullToRefresh();
  await clearLocalData();
  state.user = null;
  state.permissions = new Set();
  state.badges = {};
  emit('logout');
  showLogin({ username, locked });
}

async function showLogin(opts = {}) {
  const { default: loginPage } = await import('./pages/login.js');
  mount(app, await loginPage({ ...opts, onSuccess: afterLogin }));
}

on('unauthorized', () => {
  if (!state.user) return;
  toast('Votre session a expiré. Merci de vous reconnecter.', 'warning');
  const username = state.user.username;
  idle.stop(); realtime.disconnect(); router.stop(); stopPullToRefresh();
  state.user = null;
  showLogin({ username });
});
on('must-change-password', () => showLogin({ mustChange: true }));
on('queued', (labelText) => toast(`${labelText} enregistré(e) hors ligne : envoi automatique au retour du réseau.`, 'warning'));
on('outbox-sent', (n) => toast(`${n} saisie(s) hors ligne synchronisée(s).`, 'success'));
on('outbox-error', ({ item, error }) => toast(`Saisie hors ligne refusée (${item.label}) : ${error.message}`, 'error', { duration: 9000 }));
on('rt:settings', async () => { try { await loadMeta(); } catch { /* ignore */ } });

// ── Installation de l'application (PWA) ──────────────────────────────
// L'événement arrive souvent avant l'ouverture de la page Profil : on le mémorise.
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  state.installPrompt = e;
});
window.addEventListener('appinstalled', () => { state.installPrompt = null; });

// ── Service worker ────────────────────────────────────────────────────
function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  // Rechargement uniquement après une mise à jour demandée par l'utilisateur
  // (pas lors de la toute première installation, qui ne doit pas effacer l'écran en cours).
  let updateRequested = false;
  navigator.serviceWorker.register('/sw.js').then((reg) => {
    const promptUpdate = (worker) => toast('Une nouvelle version de l\'application est disponible.', 'info', {
      duration: 30000,
      action: { label: 'Mettre à jour', onClick: () => { updateRequested = true; worker.postMessage({ type: 'skip-waiting' }); } },
    });
    if (reg.waiting && navigator.serviceWorker.controller) promptUpdate(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) promptUpdate(w);
      });
    });
    setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000);
  }).catch((e) => console.warn('Service worker non enregistré', e));
  // Messages du service worker : clic sur une notification, notification reçue
  navigator.serviceWorker.addEventListener('message', (event) => {
    const msg = event.data || {};
    if (msg.type === 'navigate' && typeof msg.hash === 'string' && msg.hash.startsWith('#/')) {
      if (state.user) location.hash = msg.hash;
    }
    if (msg.type === 'push' && state.user) realtime.refreshBadges();
  });
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading || !updateRequested) return;
    reloading = true;
    location.reload();
  });
}

// ── Démarrage ─────────────────────────────────────────────────────────
async function boot() {
  applyPreferences({});
  registerServiceWorker();
  try { state.publicInfo = await api.get('/settings/public'); } catch { state.publicInfo = null; }
  try {
    await loadSession();
    if (state.user.must_change_password) return showLogin({ mustChange: true });
    await startApp();
  } catch (err) {
    if (err.status === 401 || err.status === 503 || err.status === 0) return showLogin({ offline: err.status !== 401 });
    console.error(err);
    showLogin();
  }
  return undefined;
}

// Exposé pour les pages (sélection du secteur)
export { setSector };
boot();
