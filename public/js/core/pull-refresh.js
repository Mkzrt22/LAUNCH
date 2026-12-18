// « Tirer pour actualiser » dans l'application installée sur téléphone ou tablette : en plein écran,
// le navigateur ne propose plus ce geste. Tirer la page vers le bas, depuis le haut, recharge l'écran en cours.
// enablePullToRefresh(onRefresh) → fonction qui retire le geste (déconnexion).
import { h, icon } from './dom.js';
import { isStandalone } from './push.js';

const THRESHOLD = 72; // distance (amortie) à atteindre pour déclencher
const MAX = 120;
const HIDDEN = -48; // position de repos de la pastille, cachée sous la barre supérieure

export function enablePullToRefresh(onRefresh, { force = false } = {}) {
  if (!force && !(isStandalone() && ('ontouchstart' in window || navigator.maxTouchPoints > 0))) return () => {};
  const root = document.documentElement;
  root.classList.add('ptr-enabled');
  const indicator = h('div.ptr-indicator', { attrs: { 'aria-hidden': 'true' } }, icon('refresh'));
  const live = h('div.sr-only', { attrs: { role: 'status', 'aria-live': 'polite' } });
  document.body.append(indicator, live);

  let startY = null;
  let startX = 0;
  let pull = 0;
  let tracking = false;
  let busy = false;

  const place = (y, rotate = 0) => { indicator.style.transform = `translate(-50%, ${y}px) rotate(${rotate}deg)`; };
  const reset = () => {
    startY = null; pull = 0; tracking = false;
    indicator.classList.remove('dragging', 'ready', 'loading');
    indicator.style.opacity = '';
    place(HIDDEN);
  };
  // Pas de geste par-dessus une fenêtre, le menu, l'écran de verrouillage, un champ ou une zone qui défile
  const blocked = (target) => document.querySelector('.modal-backdrop, .drawer, .lock-overlay')
    || target.closest?.('input, textarea, select, [contenteditable="true"], .ptr-ignore');
  // Saisie en cours (champ actif) : on ne recharge pas l'écran sous les doigts de la personne
  const typing = () => !!document.activeElement?.matches?.('input:not([type=checkbox]):not([type=radio]):not([type=button]), textarea, select, [contenteditable="true"]');
  const scrolledParent = (el) => {
    for (let n = el; n && n !== document.body && n !== root; n = n.parentElement) if (n.scrollTop > 0) return true;
    return false;
  };

  function onStart(e) {
    startY = null;
    if (busy || e.touches.length !== 1 || window.scrollY > 0 || typing() || blocked(e.target) || scrolledParent(e.target)) return;
    startY = e.touches[0].clientY;
    startX = e.touches[0].clientX;
    pull = 0;
    tracking = false;
  }

  function onMove(e) {
    if (startY === null) return;
    const dy = e.touches[0].clientY - startY;
    const dx = e.touches[0].clientX - startX;
    if (!tracking) {
      // Geste horizontal ou vers le haut : on laisse faire le navigateur
      if (dy < -4 || Math.abs(dx) > Math.max(10, Math.abs(dy))) { startY = null; return; }
      if (dy < 8) return;
      tracking = true;
      indicator.classList.add('dragging');
    }
    if (window.scrollY > 0) { reset(); return; }
    pull = Math.min(MAX, Math.max(0, dy - 8) * 0.55);
    place(HIDDEN + pull, pull * 2.5);
    indicator.style.opacity = String(Math.min(1, pull / (THRESHOLD * 0.6)));
    indicator.classList.toggle('ready', pull >= THRESHOLD);
    if (e.cancelable) e.preventDefault();
  }

  async function onEnd() {
    if (startY === null || !tracking) { startY = null; return; }
    startY = null;
    indicator.classList.remove('dragging');
    if (pull < THRESHOLD) { reset(); return; }
    busy = true;
    indicator.classList.add('loading');
    place(HIDDEN + THRESHOLD * 0.85);
    live.textContent = 'Actualisation…';
    const started = Date.now();
    try { await onRefresh(); } catch { /* l'écran affiche lui-même l'erreur */ }
    // Laisse le temps de voir la pastille tourner, même si l'actualisation est instantanée
    setTimeout(() => { busy = false; live.textContent = 'Écran actualisé'; reset(); }, Math.max(0, 450 - (Date.now() - started)));
  }

  const opts = { passive: true };
  window.addEventListener('touchstart', onStart, opts);
  window.addEventListener('touchmove', onMove, { passive: false });
  window.addEventListener('touchend', onEnd, opts);
  window.addEventListener('touchcancel', reset, opts);
  reset();

  return () => {
    window.removeEventListener('touchstart', onStart, opts);
    window.removeEventListener('touchmove', onMove, { passive: false });
    window.removeEventListener('touchend', onEnd, opts);
    window.removeEventListener('touchcancel', reset, opts);
    indicator.remove();
    live.remove();
    root.classList.remove('ptr-enabled');
  };
}
