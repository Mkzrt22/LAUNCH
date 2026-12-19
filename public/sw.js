// Service worker AideSoin : fonctionnement hors ligne et mises à jour.
// Les constantes VERSION et ASSETS sont injectées par le serveur (voir server/app.js).
/* global VERSION, ASSETS */
const STATIC_CACHE = `aidesoin-static-${VERSION}`;
const API_CACHE = 'aidesoin-api';

// Lectures d'API conservées pour la consultation hors ligne
const API_OFFLINE = [
  /^\/api\/auth\/me$/, /^\/api\/meta$/, /^\/api\/settings\/public$/, /^\/api\/dashboard/, /^\/api\/badges$/,
  /^\/api\/residents/, /^\/api\/care\/day/, /^\/api\/care\/tasks/, /^\/api\/transmissions/, /^\/api\/observations/,
  /^\/api\/alerts/, /^\/api\/protocols/, /^\/api\/schedule/, /^\/api\/assessments/, /^\/api\/wounds/, /^\/api\/users$/,
  /^\/api\/quizzes/, /^\/api\/comms/,
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(STATIC_CACHE).then((cache) => cache.addAll(ASSETS)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('aidesoin-static-') && k !== STATIC_CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'skip-waiting') self.skipWaiting();
  if (event.data?.type === 'clear-api-cache') event.waitUntil(caches.delete(API_CACHE));
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname === '/api/events' || url.pathname.startsWith('/api/exports') || url.pathname.startsWith('/api/audit')) return;

  if (url.pathname.startsWith('/api/')) {
    event.respondWith(networkFirst(req, url));
    return;
  }
  if (url.pathname === '/sw.js' || url.pathname.startsWith('/ical/')) return;
  // Vidéo de la page de présentation : lue par plages d'octets, directement par le navigateur
  // (Safari ne lit pas une vidéo relayée par un service worker sans réponses 206)
  if (req.headers.has('range') || req.destination === 'video' || req.destination === 'audio') return;
  event.respondWith(staticFirst(req, url));
});

async function networkFirst(req, url) {
  const cacheable = API_OFFLINE.some((re) => re.test(url.pathname));
  try {
    const res = await fetch(req);
    if (cacheable && res.ok) {
      const cache = await caches.open(API_CACHE);
      cache.put(req, res.clone());
    }
    if (res.status === 401) caches.delete(API_CACHE);
    return res;
  } catch {
    if (cacheable) {
      const cached = await caches.match(req, { cacheName: API_CACHE });
      if (cached) {
        const headers = new Headers(cached.headers);
        headers.set('X-From-Cache', '1');
        return new Response(cached.body, { status: cached.status, headers });
      }
    }
    return new Response(JSON.stringify({ error: 'Hors ligne : donnée non disponible sur cet appareil.' }), {
      status: 503, headers: { 'Content-Type': 'application/json' },
    });
  }
}

async function staticFirst(req, url) {
  const cache = await caches.open(STATIC_CACHE);
  const key = url.pathname === '/' ? '/index.html' : url.pathname;
  const cached = await cache.match(key);
  const network = fetch(req).then((res) => {
    if (res.ok && ASSETS.includes(key)) cache.put(key, res.clone());
    return res;
  }).catch(() => null);
  if (cached) return cached;
  const res = await network;
  if (res) return res;
  if (req.mode === 'navigate') return (await cache.match('/index.html')) || new Response('Hors ligne', { status: 503 });
  return new Response('', { status: 504 });
}

// ── Notifications push ──────────────────────────────────────────────────
// Chaque message reçu affiche obligatoirement une notification (exigence d'iOS et de Chrome).
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data ? event.data.text() : '' }; }
  const critical = data.category === 'alert_critical';
  const options = {
    body: data.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-96.png',
    timestamp: data.ts || Date.now(),
    requireInteraction: critical,
    vibrate: critical ? [250, 120, 250, 120, 500] : [120, 60, 120],
    data: { url: data.url || '/#/' },
  };
  if (data.tag) { options.tag = data.tag; options.renotify = true; }
  event.waitUntil((async () => {
    await self.registration.showNotification(data.title || 'AideSoin', options);
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of windows) w.postMessage({ type: 'push', category: data.category || null });
    if ('setAppBadge' in self.navigator) {
      try { await self.navigator.setAppBadge((await self.registration.getNotifications()).length); } catch { /* ignore */ }
    }
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/#/', self.location.origin);
  if (target.origin !== self.location.origin) return;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const win = windows.find((w) => new URL(w.url).origin === self.location.origin);
    if (win) {
      await win.focus();
      win.postMessage({ type: 'navigate', hash: target.hash || '#/' });
    } else {
      await self.clients.openWindow(target.href);
    }
    if ('setAppBadge' in self.navigator) {
      try {
        const left = (await self.registration.getNotifications()).length;
        if (left) await self.navigator.setAppBadge(left); else await self.navigator.clearAppBadge();
      } catch { /* ignore */ }
    }
  })());
});

// Le navigateur a renouvelé l'abonnement : on le réenregistre (si la session est encore valide).
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil((async () => {
    try {
      const headers = { 'X-Requested-With': 'AideSoin' };
      const cfg = await (await fetch('/api/push/config', { credentials: 'same-origin', headers })).json();
      if (!cfg.public_key) return;
      const sub = event.newSubscription || await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cfg.public_key });
      await fetch('/api/push/subscriptions', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...sub.toJSON(), device_label: 'Abonnement renouvelé' }),
      });
    } catch { /* l'utilisateur réactivera depuis son profil */ }
  })());
});
