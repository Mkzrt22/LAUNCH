// Notifications push : vecteurs de test officiels (RFC 8291, RFC 8292) et intégration API.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { startServer } from './harness.js';
import {
  encryptPayload, decryptPayload, vapidAuthorization, generateVapidKeys, checkVapidKeys,
} from '../server/lib/webpush.js';

const b = (s) => Buffer.from(s, 'base64url');

describe('Chiffrement Web Push (RFC 8291 §5)', () => {
  const V = {
    plaintext: 'V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24',
    as_private: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
    ua_private: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
    ua_public: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
    auth_secret: 'BTBZMqHH6r4Tts7J_aSIgg',
    salt: 'DGv6ra1nlYgDCS1FRnbzlw',
    body: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
  };

  test("reproduit exactement l'exemple de la RFC", () => {
    const out = encryptPayload(b(V.plaintext), { p256dh: V.ua_public, auth: V.auth_secret }, {
      salt: b(V.salt), asPrivateKey: b(V.as_private),
    });
    assert.equal(out.length, 144);
    assert.ok(out.equals(b(V.body)), 'le message chiffré doit être identique au vecteur de la RFC');
  });

  test('déchiffrement du vecteur RFC', () => {
    const clear = decryptPayload(b(V.body), { uaPrivateKey: V.ua_private, p256dh: V.ua_public, auth: V.auth_secret });
    assert.equal(clear.toString('utf8'), 'When I grow up, I want to be a watermelon');
  });

  test('aller-retour avec des clés aléatoires et du texte accentué', () => {
    const ua = crypto.createECDH('prime256v1'); ua.generateKeys();
    const keys = { p256dh: ua.getPublicKey().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') };
    const msg = JSON.stringify({ title: 'Alerte critique — chambre 14', body: 'Évaluer rapidement' });
    const enc1 = encryptPayload(msg, keys);
    const enc2 = encryptPayload(msg, keys);
    assert.ok(!enc1.equals(enc2), 'sel et clé éphémère différents à chaque envoi');
    const clear = decryptPayload(enc1, { uaPrivateKey: ua.getPrivateKey().toString('base64url'), ...keys });
    assert.equal(clear.toString('utf8'), msg);
  });

  test('refuse une clé de navigateur invalide', () => {
    assert.throws(() => encryptPayload('x', { p256dh: 'AAAA', auth: 'BTBZMqHH6r4Tts7J_aSIgg' }));
  });
});

describe('Authentification VAPID (RFC 8292)', () => {
  test('vecteur de vérification de la RFC 8292 §2.4 (format de signature JOSE)', () => {
    const t = 'eyJ0eXAiOiJKV1QiLCJhbGciOiJFUzI1NiJ9.eyJhdWQiOiJodHRwczovL3B1c2guZXhhbXBsZS5uZXQiLCJleHAiOjE0NTM1MjM3NjgsInN1YiI6Im1haWx0bzpwdXNoQGV4YW1wbGUuY29tIn0.i3CYb7t4xfxCDquptFOepC9GAu_HLGkMlMuCGSK2rpiUfnK9ojFwDXb1JrErtmysazNjjvW2L9OkSSHzvoD1oA';
    const k = b('BA1Hxzyi1RUM1b5wjxsn7nGxAszw2u61m164i3MrAIxHF6YK5h4SDYic-dRuU_RCPCfA5aq9ojSwk5Y2EmClBPs');
    const key = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: k.subarray(1, 33).toString('base64url'), y: k.subarray(33).toString('base64url') }, format: 'jwk' });
    const [h, c, s] = t.split('.');
    assert.ok(crypto.verify('sha256', Buffer.from(`${h}.${c}`), { key, dsaEncoding: 'ieee-p1363' }, b(s)));
  });

  test('génère un jeton valide, signé et correctement daté', () => {
    const keys = generateVapidKeys();
    assert.ok(checkVapidKeys(keys));
    assert.equal(b(keys.publicKey).length, 65);
    const now = Date.UTC(2026, 11, 15, 10, 0, 0);
    const header = vapidAuthorization('https://fcm.googleapis.com/fcm/send/abc', { ...keys, subject: 'mailto:test@example.org' }, now);
    const m = /^vapid t=([^,]+), k=(.+)$/.exec(header);
    assert.ok(m, header);
    assert.equal(m[2], keys.publicKey);
    const [h, c, s] = m[1].split('.');
    const claims = JSON.parse(b(c).toString());
    assert.equal(claims.aud, 'https://fcm.googleapis.com');
    assert.equal(claims.sub, 'mailto:test@example.org');
    assert.ok(claims.exp > now / 1000 && claims.exp <= now / 1000 + 24 * 3600);
    const pub = b(keys.publicKey);
    const key = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: pub.subarray(1, 33).toString('base64url'), y: pub.subarray(33).toString('base64url') }, format: 'jwk' });
    assert.equal(b(s).length, 64);
    assert.ok(crypto.verify('sha256', Buffer.from(`${h}.${c}`), { key, dsaEncoding: 'ieee-p1363' }, b(s)));
  });

  test('détecte des clés incohérentes', () => {
    const a = generateVapidKeys();
    const c = generateVapidKeys();
    assert.equal(checkVapidKeys({ publicKey: a.publicKey, privateKey: c.privateKey }), false);
  });
});

describe('Notifications : API et ciblage', () => {
  let srv;
  let notifyLib;
  const sent = [];
  const devices = {};

  before(async () => {
    srv = await startServer();
    notifyLib = await import('../server/lib/notify.js');
    // Transport simulé : déchiffre comme le ferait le navigateur
    notifyLib.setPushTransport(async (sub, payload, vapid, opts) => {
      const device = Object.values(devices).find((d) => d.endpoint === sub.endpoint);
      const body = encryptPayload(payload, sub.keys);
      const clear = decryptPayload(body, { uaPrivateKey: device.priv, ...sub.keys });
      sent.push({ endpoint: sub.endpoint, user: device.user, msg: JSON.parse(clear.toString()), opts, auth: vapidAuthorization(sub.endpoint, vapid) });
      if (device.gone) return { ok: false, status: 410, gone: true };
      return { ok: true, status: 201, gone: false };
    });
  });
  after(async () => { notifyLib.setPushTransport(null); await srv.stop(); });

  async function subscribe(username, { gone = false } = {}) {
    const ua = crypto.createECDH('prime256v1'); ua.generateKeys();
    const endpoint = `https://fcm.googleapis.com/fcm/send/${username}-${crypto.randomBytes(6).toString('hex')}`;
    const keys = { p256dh: ua.getPublicKey().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') };
    devices[username] = { endpoint, priv: ua.getPrivateKey().toString('base64url'), user: username, gone };
    const c = await srv.as(username);
    const r = await c.post('/api/push/subscriptions', { endpoint, keys, device_label: 'Téléphone test' });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    return r;
  }

  test('configuration : clé publique VAPID et préférences par défaut selon le rôle', async () => {
    const as = await srv.as('demo.as');
    const r = await as.get('/api/push/config');
    assert.equal(r.status, 200);
    assert.equal(b(r.data.public_key).length, 65);
    assert.equal(r.data.prefs.categories.alert_critical, true);
    assert.equal(r.data.prefs.on_duty_only, true);
    const admin = await srv.as('admin');
    const ra = await admin.get('/api/push/config');
    assert.equal(ra.data.prefs.categories.alert_critical, false);
  });

  test("refuse les adresses qui ne sont pas des services de push (anti-SSRF)", async () => {
    const c = await srv.as('demo.as');
    const keys = { p256dh: generateVapidKeys().publicKey, auth: crypto.randomBytes(16).toString('base64url') };
    for (const endpoint of ['http://fcm.googleapis.com/x', 'https://169.254.169.254/latest', 'https://evil.example.com/push', 'https://fcm.googleapis.com.evil.com/x']) {
      const r = await c.post('/api/push/subscriptions', { endpoint, keys });
      assert.equal(r.status, 400, endpoint);
    }
    const bad = await c.post('/api/push/subscriptions', { endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { p256dh: 'abc', auth: keys.auth } });
    assert.equal(bad.status, 400);
  });

  test('notification de test chiffrée de bout en bout', async () => {
    await subscribe('demo.as');
    const c = await srv.as('demo.as');
    sent.length = 0;
    const r = await c.post('/api/push/test');
    assert.equal(r.status, 200);
    assert.equal(r.data.sent, 1);
    assert.equal(sent[0].msg.title, 'AideSoin — notification de test');
    assert.match(sent[0].auth, /^vapid t=.+, k=.+$/);
  });

  test("alerte critique : envoyée seulement pendant le poste (par défaut), sans donnée de santé", async () => {
    const { flushNotifications, notifyAlert, isOnDuty } = notifyLib;
    const { q } = srv.db;
    const as = q.get("SELECT id FROM users WHERE username = 'demo.as'");
    const resident = q.get('SELECT id, room, sector_id FROM residents WHERE sector_id = (SELECT sector_id FROM users WHERE id = ?) LIMIT 1', as.id);
    const alert = { id: 999001, resident_id: resident.id, level: 'critique', title: 'Température 39,6 °C' };

    sent.length = 0;
    const onDuty = isOnDuty(as.id);
    notifyAlert(alert);
    await flushNotifications();
    const forAs = sent.filter((s) => s.user === 'demo.as');
    assert.equal(forAs.length, onDuty ? 1 : 0, `en poste : ${onDuty}`);

    // Hors poste : l'agent peut choisir de tout recevoir
    const c = await srv.as('demo.as');
    const p = await c.put('/api/push/prefs', { on_duty_only: false });
    assert.equal(p.status, 200);
    sent.length = 0;
    notifyAlert({ ...alert, id: 999002 });
    await flushNotifications();
    const msg = sent.find((s) => s.user === 'demo.as')?.msg;
    assert.ok(msg, 'notification reçue');
    assert.equal(msg.title, `Alerte critique — chambre ${resident.room}`);
    assert.ok(!msg.body.includes('39,6'), 'pas de valeur clinique sur l\'écran verrouillé');
    assert.equal(msg.url, `/#/residents/${resident.id}`);
    assert.equal(sent.find((s) => s.user === 'demo.as').opts.urgency, 'high');

    // Catégorie désactivée → rien
    await c.put('/api/push/prefs', { categories: { alert_critical: false } });
    sent.length = 0;
    notifyAlert({ ...alert, id: 999003 });
    await flushNotifications();
    assert.equal(sent.filter((s) => s.user === 'demo.as').length, 0);
    await c.put('/api/push/prefs', { categories: { alert_critical: true }, on_duty_only: true });
  });

  test("aperçu du contenu : désactivé par défaut, activable par l'administrateur", async () => {
    const { flushNotifications, notifyAlert } = notifyLib;
    const { q } = srv.db;
    const as = q.get("SELECT id FROM users WHERE username = 'demo.as'");
    const resident = q.get('SELECT id FROM residents WHERE sector_id = (SELECT sector_id FROM users WHERE id = ?) LIMIT 1', as.id);
    const c = await srv.as('demo.as');
    await c.put('/api/push/prefs', { on_duty_only: false });
    const admin = await srv.as('admin');
    const cadre = await srv.as('demo.cadre');
    assert.equal((await cadre.put('/api/settings', { notifications: { show_details: true } })).status, 403);
    const r = await admin.put('/api/settings', { notifications: { show_details: true } });
    assert.equal(r.status, 200);
    assert.equal(r.data.notifications.show_details, true);
    sent.length = 0;
    notifyAlert({ id: 999010, resident_id: resident.id, level: 'critique', title: 'Saturation 87 %' });
    await flushNotifications();
    assert.equal(sent.find((s) => s.user === 'demo.as')?.msg.body, 'Saturation 87 %');
    await admin.put('/api/settings', { notifications: { show_details: false } });
    await c.put('/api/push/prefs', { on_duty_only: true });
  });

  test('isOnDuty suit le planning (poste de nuit à cheval sur minuit compris)', async () => {
    const { isOnDuty } = notifyLib;
    const { q, getSettings } = srv.db;
    const u = q.get("SELECT id FROM users WHERE username = 'demo.ide'");
    const night = getSettings().shifts.find((s) => s.code === 'N');
    assert.ok(night);
    q.run('DELETE FROM schedule WHERE user_id = ? AND date IN (?, ?)', u.id, '2027-03-09', '2027-03-10');
    q.run("INSERT INTO schedule (user_id, date, shift_code, updated_at) VALUES (?, '2027-03-09', 'N', '2027-01-01T00:00:00Z')", u.id);
    const { localToIso } = await import('../server/lib/util.js');
    assert.equal(isOnDuty(u.id, new Date(localToIso('2027-03-10', '03:00'))), true, 'en pleine nuit');
    assert.equal(isOnDuty(u.id, new Date(localToIso('2027-03-09', '12:00'))), false, 'la veille à midi');
    assert.equal(isOnDuty(u.id, new Date(localToIso('2027-03-10', '12:00'))), false, 'le lendemain midi');
  });

  test('message direct : seul le destinataire est notifié', async () => {
    await subscribe('demo.ide');
    const { flushNotifications } = notifyLib;
    const { q } = srv.db;
    const ide = q.get("SELECT id FROM users WHERE username = 'demo.ide'");
    const as = await srv.as('demo.as');
    const ch = await as.post('/api/comms/channels/direct', { user_id: ide.id });
    assert.ok([200, 201].includes(ch.status), JSON.stringify(ch.data));
    sent.length = 0;
    const m = await as.post(`/api/comms/channels/${ch.data.id}/messages`, { body: 'Peux-tu passer voir M. Bonnet ?' });
    assert.equal(m.status, 201);
    await flushNotifications();
    assert.deepEqual(sent.map((s) => s.user), ['demo.ide']);
    assert.match(sent[0].msg.title, /^Message de Sophie L\.$/);
    assert.ok(!sent[0].msg.body.includes('Bonnet'), 'contenu masqué par défaut');
  });

  test('échange de postes : le collègue est notifié', async () => {
    const { flushNotifications } = notifyLib;
    const { q } = srv.db;
    const { localDate, addDays } = await import('../server/lib/util.js');
    const asUser = q.get("SELECT id FROM users WHERE username = 'demo.as'");
    const ide = q.get("SELECT id FROM users WHERE username = 'demo.ide'");
    const d = addDays(localDate(), 20);
    q.run("INSERT INTO schedule (user_id, date, shift_code, updated_at) VALUES (?, ?, 'M', '2026-01-01T00:00:00Z') ON CONFLICT(user_id, date) DO UPDATE SET shift_code = 'M'", asUser.id, d);
    const as = await srv.as('demo.as');
    sent.length = 0;
    const r = await as.post('/api/schedule/swaps', { target_user_id: ide.id, requester_date: d, target_date: d });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    await flushNotifications();
    const msg = sent.find((s) => s.user === 'demo.ide')?.msg;
    assert.ok(msg);
    assert.equal(msg.title, "Demande d'échange de poste");
  });

  test('un abonnement expiré (410) est supprimé', async () => {
    await subscribe('demo.cadre', { gone: true });
    const c = await srv.as('demo.cadre');
    const r = await c.post('/api/push/test');
    assert.equal(r.data.removed, 1);
    assert.equal(r.data.devices.length, 0);
  });

  test("désabonnement de l'appareil", async () => {
    const c = await srv.as('demo.as');
    const r = await c.post('/api/push/subscriptions/remove', { endpoint: devices['demo.as'].endpoint });
    assert.equal(r.status, 200);
    assert.equal(r.data.removed, 1);
  });
});
