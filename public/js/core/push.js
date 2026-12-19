// Notifications push côté navigateur : compatibilité, abonnement, désabonnement, badge de l'icône.
import { api } from './api.js';

export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;

/**
 * État de prise en charge sur cet appareil.
 * @returns {{ ok: boolean, reason?: 'ios-install'|'unsupported'|'insecure'|'denied' }}
 */
export function pushSupport() {
  if (!window.isSecureContext) return { ok: false, reason: 'insecure' };
  const api = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (!api) return { ok: false, reason: isIos() && !isStandalone() ? 'ios-install' : 'unsupported' };
  if (Notification.permission === 'denied') return { ok: false, reason: 'denied' };
  return { ok: true };
}

function b64uToBytes(s) {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function sameKey(sub, publicKey) {
  const k = sub?.options?.applicationServerKey;
  if (!k) return true;
  const a = new Uint8Array(k);
  const b = b64uToBytes(publicKey);
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

async function registration() {
  if (!('serviceWorker' in navigator)) return null;
  return (await navigator.serviceWorker.getRegistration()) || null;
}

/** Abonnement push actuel de ce navigateur (ou null). */
export async function currentSubscription() {
  const reg = await registration();
  try { return reg?.pushManager ? await reg.pushManager.getSubscription() : null; } catch { return null; }
}

export function deviceLabel() {
  const ua = navigator.userAgent;
  const os = /android/i.test(ua) ? 'Android' : isIos() ? 'iPhone / iPad' : /windows/i.test(ua) ? 'Windows' : /mac os x/i.test(ua) ? 'Mac' : /linux/i.test(ua) ? 'Linux' : 'Appareil';
  const browser = /edg\//i.test(ua) ? 'Edge' : /firefox\//i.test(ua) ? 'Firefox' : /samsungbrowser/i.test(ua) ? 'Samsung Internet'
    : /chrome\//i.test(ua) ? 'Chrome' : /safari\//i.test(ua) ? 'Safari' : 'navigateur';
  return `${os} · ${browser}${isStandalone() ? ' (application)' : ''}`;
}

// Compte qui a activé l'abonnement de ce navigateur : permet de distinguer, à
// l'ouverture d'une session, la même personne (abonnement à renouveler) d'une autre
// (abonnement à retirer, sur une tablette partagée).
const OWNER_KEY = 'aidesoin.pushOwner';
function getOwner() { try { return localStorage.getItem(OWNER_KEY); } catch { return null; } }
function setOwner(id) {
  try {
    if (id === null || id === undefined) localStorage.removeItem(OWNER_KEY);
    else localStorage.setItem(OWNER_KEY, String(id));
  } catch { /* stockage indisponible */ }
}

let sessionUserId = null;

/** Abonne le navigateur (si besoin) et l'enregistre au nom de la personne connectée. */
async function subscribeAndRegister(publicKey) {
  const reg = (await registration()) || (await navigator.serviceWorker.ready);
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub, publicKey)) {
    // Clés du serveur changées : l'ancien abonnement ne peut plus servir
    await api.post('/push/subscriptions/remove', { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
    sub = null;
  }
  if (!sub) {
    try {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBytes(publicKey) });
    } catch (err) {
      const msg = err?.name === 'NotAllowedError'
        ? 'Le navigateur a refusé l\'abonnement (navigation privée ou notifications désactivées pour ce site).'
        : err?.name === 'AbortError'
          ? 'Le service de notifications du navigateur ne répond pas. Vérifiez la connexion puis réessayez.'
          : `Abonnement impossible : ${err?.message || err}`;
      throw new Error(msg);
    }
  }
  const res = await api.post('/push/subscriptions', { ...sub.toJSON(), device_label: deviceLabel() });
  setOwner(sessionUserId);
  return res;
}

/**
 * Active les notifications sur cet appareil. À appeler directement depuis un geste de
 * l'utilisateur (clic) : c'est une exigence d'iOS.
 */
export async function enablePush(publicKey) {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error(permission === 'denied'
      ? 'Les notifications sont bloquées pour AideSoin. Autorisez-les dans les réglages du navigateur ou du téléphone.'
      : 'Autorisation non accordée.');
  }
  return subscribeAndRegister(publicKey);
}

async function reconcile(userId) {
  if (!pushSupport().ok || Notification.permission !== 'granted') return 'skip';
  const sub = await currentSubscription();
  if (!sub) return 'none';
  const cfg = await api.get(`/push/config?endpoint=${encodeURIComponent(sub.endpoint)}`);
  if (!cfg.enabled) return 'disabled';
  if (cfg.this_device && sameKey(sub, cfg.public_key)) { setOwner(userId); return 'ok'; }
  if (!cfg.this_device && getOwner() !== String(userId)) {
    // Abonnement laissé par un autre compte (session expirée ou verrouillée sans
    // déconnexion) : cet appareil ne doit plus recevoir ses notifications.
    await sub.unsubscribe().catch(() => {});
    setOwner(null);
    return 'dropped';
  }
  // Même personne, abonnement perdu par le serveur (démonstration remise à zéro) ou
  // clés changées : réenregistré sans nouvelle demande, l'autorisation étant acquise.
  try {
    await subscribeAndRegister(cfg.public_key);
    return 'renewed';
  } catch {
    // Impossible sans geste de l'utilisateur (iPhone) : la proposition d'activation réapparaît
    await (await currentSubscription())?.unsubscribe().catch(() => {});
    setOwner(null);
    return 'dropped';
  }
}

let syncing = Promise.resolve('none');

/**
 * À l'ouverture d'une session : remet en cohérence l'abonnement de ce navigateur avec
 * la personne connectée (voir reconcile). Ne bloque pas le démarrage.
 */
export function syncPush(userId) {
  sessionUserId = userId;
  syncing = reconcile(userId).catch(() => 'error');
  return syncing;
}

/** Attend la fin de la remise en cohérence lancée par syncPush. */
export function pushSynced() { return syncing; }

/** Désactive les notifications sur cet appareil (et prévient le serveur). */
export async function disablePush({ silent = false } = {}) {
  const sub = await currentSubscription();
  if (!sub) return null;
  let res = null;
  try { res = await api.post('/push/subscriptions/remove', { endpoint: sub.endpoint }); } catch (e) { if (!silent) throw e; }
  await sub.unsubscribe().catch(() => {});
  setOwner(null);
  return res;
}

/** Pastille numérique sur l'icône de l'application (iPhone/iPad installés, ordinateurs). */
export function setAppBadge(n) {
  try {
    if (!('setAppBadge' in navigator)) return;
    if (n > 0) navigator.setAppBadge(n).catch(() => {});
    else navigator.clearAppBadge().catch(() => {});
  } catch { /* non pris en charge */ }
}
