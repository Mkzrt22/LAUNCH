// Notifications côté navigateur (public/js/core/push.js) : remise en cohérence de
// l'abonnement de l'appareil à l'ouverture d'une session, avec un navigateur simulé
// (service de push factice, stockage local en mémoire) et le vrai serveur.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { startServer, PASSWORD } from './harness.js';

let srv;
let push;
let cookie = ''; // session de la personne connectée dans le navigateur simulé
const realFetch = globalThis.fetch;

// ── Navigateur simulé ─────────────────────────────────────────────────
const storage = new Map();
const fake = { sub: null, log: [], refuse: false, permission: 'granted' };
const b64u = (buf) => Buffer.from(buf).toString('base64url');

function makeSub(rec) {
  return {
    endpoint: rec.endpoint,
    options: { applicationServerKey: new Uint8Array(Buffer.from(rec.key, 'base64url')).buffer },
    toJSON: () => ({ endpoint: rec.endpoint, expirationTime: null, keys: { p256dh: rec.p256dh, auth: rec.auth } }),
    unsubscribe: async () => { fake.log.push('unsubscribe'); fake.sub = null; return true; },
  };
}
function newSub(keyB64u) {
  const ua = crypto.createECDH('prime256v1'); ua.generateKeys();
  fake.sub = {
    endpoint: `https://fcm.googleapis.com/fcm/send/test-${crypto.randomBytes(6).toString('hex')}`,
    key: keyB64u,
    p256dh: ua.getPublicKey().toString('base64url'),
    auth: crypto.randomBytes(16).toString('base64url'),
  };
  return fake.sub;
}
const pushManager = {
  getSubscription: async () => (fake.sub ? makeSub(fake.sub) : null),
  subscribe: async ({ applicationServerKey }) => {
    if (fake.refuse) { fake.log.push('subscribe-refused'); throw new DOMException('Geste requis', 'NotAllowedError'); }
    fake.log.push('subscribe');
    return makeSub(newSub(b64u(applicationServerKey)));
  },
};
const registration = { pushManager };

function installBrowser() {
  globalThis.window = {
    isSecureContext: true, PushManager: class {}, Notification: class {},
    addEventListener() {}, matchMedia: () => ({ matches: false }),
  };
  globalThis.location = { origin: 'http://localhost' };
  globalThis.localStorage = {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: (k) => storage.delete(k),
  };
  globalThis.Notification = {
    get permission() { return fake.permission; },
    requestPermission: async () => fake.permission,
  };
  Object.defineProperty(globalThis.navigator, 'serviceWorker', {
    configurable: true,
    value: { getRegistration: async () => registration, ready: Promise.resolve(registration) },
  });
  // Les requêtes de l'application partent vers le serveur de test, avec la session en cours
  globalThis.fetch = (url, opts = {}) => realFetch(srv.base + url, {
    ...opts, headers: { ...(opts.headers || {}), ...(cookie ? { Cookie: cookie } : {}) },
  });
}

async function loginAs(username) {
  const res = await realFetch(`${srv.base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'AideSoin' },
    body: JSON.stringify({ username, password: PASSWORD }),
  });
  assert.equal(res.status, 200);
  cookie = res.headers.get('set-cookie').split(';')[0];
  const me = await (await globalThis.fetch('/api/auth/me')).json();
  return me.user.id;
}

const config = async (endpoint) => (await globalThis.fetch(`/api/push/config${endpoint ? `?endpoint=${encodeURIComponent(endpoint)}` : ''}`)).json();
const serverKnows = async (endpoint) => (await config(endpoint)).this_device;
const removeOnServer = (endpoint) => globalThis.fetch('/api/push/subscriptions/remove', {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'AideSoin' }, body: JSON.stringify({ endpoint }),
});
const owner = () => storage.get('aidesoin.pushOwner') ?? null;
const otherKey = () => { const k = crypto.createECDH('prime256v1'); k.generateKeys(); return k.getPublicKey().toString('base64url'); };

before(async () => {
  srv = await startServer();
  installBrowser();
  // Le module API programme une relance périodique : elle ne doit pas retenir le processus
  const realSetInterval = globalThis.setInterval;
  globalThis.setInterval = (fn, ms) => { const t = realSetInterval(fn, ms); t.unref?.(); return t; };
  try { push = await import('../public/js/core/push.js'); } finally { globalThis.setInterval = realSetInterval; }
});
after(async () => {
  globalThis.fetch = realFetch;
  await srv.stop();
});

describe('abonnement de l\'appareil à l\'ouverture de session', () => {
  let asId;
  let ideId;
  let publicKey;

  test('aucun abonnement : rien à faire', async () => {
    asId = await loginAs('demo.as');
    publicKey = (await config()).public_key;
    assert.equal(await push.syncPush(asId), 'none');
  });

  test('même personne, serveur remis à zéro avec de nouvelles clés : réabonnée sans rien demander', async () => {
    const old = newSub(otherKey());
    storage.set('aidesoin.pushOwner', String(asId));
    fake.log = [];
    assert.equal(await push.syncPush(asId), 'renewed');
    assert.deepEqual(fake.log, ['unsubscribe', 'subscribe']);
    assert.notEqual(fake.sub.endpoint, old.endpoint);
    assert.equal(fake.sub.key, publicKey);
    assert.ok(await serverKnows(fake.sub.endpoint));
    assert.equal(owner(), String(asId));
  });

  test('une autre personne se connecte sur l\'appareil (session expirée) : abonnement retiré', async () => {
    const left = fake.sub.endpoint;
    ideId = await loginAs('demo.ide');
    fake.log = [];
    assert.equal(await push.syncPush(ideId), 'dropped');
    assert.deepEqual(fake.log, ['unsubscribe']);
    assert.equal(fake.sub, null);
    assert.equal(owner(), null);
    // Rien n'a été enregistré au nom de la nouvelle personne
    assert.equal(await serverKnows(left), false);
    assert.equal(await push.pushSynced(), 'dropped');
  });

  test('activation puis retour de la même personne (verrouillage) : abonnement conservé', async () => {
    await push.enablePush(publicKey);
    assert.equal(owner(), String(ideId));
    const endpoint = fake.sub.endpoint;
    fake.log = [];
    assert.equal(await push.syncPush(ideId), 'ok');
    assert.deepEqual(fake.log, []);
    assert.equal(fake.sub.endpoint, endpoint);
  });

  test('enregistrement perdu par le serveur, mêmes clés : réenregistré sans réabonnement', async () => {
    await removeOnServer(fake.sub.endpoint);
    assert.equal(await serverKnows(fake.sub.endpoint), false);
    fake.log = [];
    assert.equal(await push.syncPush(ideId), 'renewed');
    assert.deepEqual(fake.log, []);
    assert.ok(await serverKnows(fake.sub.endpoint));
  });

  test('réabonnement impossible sans geste (iPhone) : abonnement retiré, l\'invitation pourra réapparaître', async () => {
    fake.sub.key = otherKey();
    await removeOnServer(fake.sub.endpoint);
    fake.refuse = true;
    fake.log = [];
    try {
      assert.equal(await push.syncPush(ideId), 'dropped');
    } finally { fake.refuse = false; }
    assert.deepEqual(fake.log, ['unsubscribe', 'subscribe-refused']);
    assert.equal(fake.sub, null);
    assert.equal(owner(), null);
  });

  test('déconnexion volontaire : abonnement et propriétaire effacés', async () => {
    await push.enablePush(publicKey);
    const endpoint = fake.sub.endpoint;
    assert.ok(await serverKnows(endpoint));
    await push.disablePush();
    assert.equal(fake.sub, null);
    assert.equal(owner(), null);
    assert.equal(await serverKnows(endpoint), false);
  });

  test('notifications bloquées dans le navigateur : rien n\'est modifié', async () => {
    newSub(publicKey);
    fake.permission = 'denied';
    fake.log = [];
    try {
      assert.equal(await push.syncPush(ideId), 'skip');
    } finally { fake.permission = 'granted'; }
    assert.deepEqual(fake.log, []);
    assert.ok(fake.sub);
  });
});
