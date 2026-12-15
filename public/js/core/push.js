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
  const reg = (await registration()) || (await navigator.serviceWorker.ready);
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub, publicKey)) { await sub.unsubscribe().catch(() => {}); sub = null; }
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
  return api.post('/push/subscriptions', { ...sub.toJSON(), device_label: deviceLabel() });
}

/** Désactive les notifications sur cet appareil (et prévient le serveur). */
export async function disablePush({ silent = false } = {}) {
  const sub = await currentSubscription();
  if (!sub) return null;
  let res = null;
  try { res = await api.post('/push/subscriptions/remove', { endpoint: sub.endpoint }); } catch (e) { if (!silent) throw e; }
  await sub.unsubscribe().catch(() => {});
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
