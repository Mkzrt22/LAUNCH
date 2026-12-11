// Verrouillage automatique après inactivité (tablettes partagées dans les services).
import { h, icon } from './dom.js';
import { state } from './store.js';

let timer = null;
let countdownTimer = null;
let overlay = null;
let onLock = null;
let last = Date.now();
const WARNING_SECONDS = 30;

function minutes() {
  return state.settings?.security?.idle_lock_minutes || 10;
}

function activity() {
  last = Date.now();
  if (overlay) return; // l'utilisateur doit cliquer sur « Je suis là »
  schedule();
}

function schedule() {
  clearTimeout(timer);
  timer = setTimeout(warn, Math.max(5, minutes() * 60 - WARNING_SECONDS) * 1000);
}

function warn() {
  if (overlay) return;
  let remaining = WARNING_SECONDS;
  const countEl = h('div.lock-count', null, String(remaining));
  overlay = h('div.lock-overlay', null, h('div.lock-box', null,
    icon('lock', 'icon-lg'),
    h('h2.mt-s', null, 'Êtes-vous toujours là ?'),
    h('p.muted', null, 'Pour protéger les données des résidents, la session va être verrouillée.'),
    countEl,
    h('button.btn.btn-primary.btn-lg.btn-block.mt-m', { onClick: dismiss }, 'Je suis là'),
    h('button.btn.btn-ghost.btn-block.mt-s', { onClick: lockNow }, 'Verrouiller maintenant')));
  document.body.appendChild(overlay);
  countdownTimer = setInterval(() => {
    remaining--;
    countEl.textContent = String(remaining);
    if (remaining <= 0) lockNow();
  }, 1000);
}

function dismiss() {
  clearInterval(countdownTimer);
  overlay?.remove();
  overlay = null;
  schedule();
}

function lockNow() {
  clearInterval(countdownTimer);
  overlay?.remove();
  overlay = null;
  stop();
  onLock?.();
}

const EVENTS = ['pointerdown', 'keydown', 'touchstart', 'wheel'];

export function start(lockHandler) {
  onLock = lockHandler;
  for (const e of EVENTS) window.addEventListener(e, activity, { passive: true });
  document.addEventListener('visibilitychange', checkOnVisible);
  schedule();
}

// Au retour sur l'onglet (tablette mise en veille), on vérifie le temps écoulé
function checkOnVisible() {
  if (document.visibilityState === 'visible' && Date.now() - last > minutes() * 60000) lockNow();
}

export function stop() {
  clearTimeout(timer);
  clearInterval(countdownTimer);
  for (const e of EVENTS) window.removeEventListener(e, activity);
  document.removeEventListener('visibilitychange', checkOnVisible);
}
