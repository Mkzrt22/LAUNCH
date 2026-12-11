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
  if (url.pathname === '/sw.js') return;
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
