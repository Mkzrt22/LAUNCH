// Notifications push (Web Push) sans dépendance externe.
//
//   • RFC 8291 : chiffrement du message (ECDH P-256 + HKDF + AES-128-GCM, encodage aes128gcm)
//   • RFC 8292 : authentification du serveur auprès du service de push (VAPID, JWT ES256)
//   • RFC 8030 : envoi HTTP (TTL, Urgency, Topic)
//
// Le contenu des notifications est chiffré de bout en bout : le service de push (Google,
// Apple, Mozilla) ne peut pas le lire. Par prudence, on n'y met toutefois aucune donnée de
// santé détaillée (voir server/lib/notify.js).
import crypto from 'node:crypto';

const b64u = (buf) => Buffer.from(buf).toString('base64url');
const fromB64u = (s) => Buffer.from(String(s), 'base64url');

// ── Clés VAPID ──────────────────────────────────────────────────────────

/** Génère une paire de clés VAPID (base64url). */
export function generateVapidKeys() {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  return {
    publicKey: b64u(ecdh.getPublicKey()), // point non compressé, 65 octets
    privateKey: b64u(ecdh.getPrivateKey().length === 32 ? ecdh.getPrivateKey() : Buffer.concat([Buffer.alloc(32 - ecdh.getPrivateKey().length), ecdh.getPrivateKey()])),
  };
}

function signingKey(publicKey, privateKey) {
  const pub = fromB64u(publicKey);
  if (pub.length !== 65 || pub[0] !== 4) throw new Error('Clé publique VAPID invalide');
  const d = fromB64u(privateKey);
  if (d.length !== 32) throw new Error('Clé privée VAPID invalide');
  return crypto.createPrivateKey({
    key: { kty: 'EC', crv: 'P-256', d: b64u(d), x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) },
    format: 'jwk',
  });
}

/** Vérifie la cohérence d'une paire de clés VAPID (la clé publique correspond à la privée). */
export function checkVapidKeys({ publicKey, privateKey }) {
  try {
    const ecdh = crypto.createECDH('prime256v1');
    ecdh.setPrivateKey(fromB64u(privateKey));
    return ecdh.getPublicKey().equals(fromB64u(publicKey));
  } catch {
    return false;
  }
}

const jwtCache = new Map(); // audience → { token, exp }

/** En-tête Authorization VAPID pour un point de terminaison donné. */
export function vapidAuthorization(endpoint, { publicKey, privateKey, subject }, now = Date.now()) {
  const aud = new URL(endpoint).origin;
  const nowS = Math.floor(now / 1000);
  const cached = jwtCache.get(aud);
  // Jeton réutilisé tant qu'il reste plus d'une heure de validité (Apple déconseille de le
  // renouveler plus d'une fois par heure).
  if (cached && cached.key === publicKey && cached.exp - nowS > 3600) return `vapid t=${cached.token}, k=${publicKey}`;
  const exp = nowS + 12 * 3600; // ≤ 24 h exigé par la RFC 8292
  const header = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const claims = b64u(JSON.stringify({ aud, exp, sub: subject }));
  const data = `${header}.${claims}`;
  const sig = crypto.sign('sha256', Buffer.from(data), { key: signingKey(publicKey, privateKey), dsaEncoding: 'ieee-p1363' });
  const token = `${data}.${b64u(sig)}`;
  jwtCache.set(aud, { token, exp, key: publicKey });
  return `vapid t=${token}, k=${publicKey}`;
}

// ── Chiffrement du message (RFC 8291) ───────────────────────────────────

/**
 * Chiffre un message pour un abonnement.
 * @param {Buffer|string} payload
 * @param {{ p256dh: string, auth: string }} keys clés de l'abonnement (base64url)
 * @param {{ salt?: Buffer, asPrivateKey?: Buffer, recordSize?: number }} [testing] valeurs imposées (tests)
 */
export function encryptPayload(payload, keys, testing = {}) {
  const uaPublic = fromB64u(keys.p256dh);
  const authSecret = fromB64u(keys.auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4) throw new Error('Clé p256dh invalide');
  if (authSecret.length < 16) throw new Error('Secret auth invalide');
  const plaintext = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload), 'utf8');
  const recordSize = testing.recordSize || 4096;
  if (plaintext.length + 1 + 16 > recordSize - 86 && recordSize === 4096) throw new Error('Notification trop volumineuse');

  const ecdh = crypto.createECDH('prime256v1');
  if (testing.asPrivateKey) ecdh.setPrivateKey(testing.asPrivateKey);
  else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const ecdhSecret = ecdh.computeSecret(uaPublic);

  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0', 'latin1'), uaPublic, asPublic]);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', ecdhSecret, authSecret, keyInfo, 32));
  const salt = testing.salt || crypto.randomBytes(16);
  const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0', 'latin1'), 16));
  const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0', 'latin1'), 12));

  // Un seul enregistrement : contenu suivi du délimiteur 0x02 (dernier enregistrement)
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const ciphertext = Buffer.concat([cipher.update(Buffer.concat([plaintext, Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);

  const header = Buffer.alloc(16 + 4 + 1);
  salt.copy(header, 0);
  header.writeUInt32BE(recordSize, 16);
  header.writeUInt8(asPublic.length, 20);
  return Buffer.concat([header, asPublic, ciphertext]);
}

/** Déchiffre un message (côté navigateur) — utilisé uniquement par les tests. */
export function decryptPayload(body, { uaPrivateKey, p256dh, auth }) {
  const salt = body.subarray(0, 16);
  const idlen = body.readUInt8(20);
  const asPublic = body.subarray(21, 21 + idlen);
  const data = body.subarray(21 + idlen);
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.setPrivateKey(fromB64u(uaPrivateKey));
  const ecdhSecret = ecdh.computeSecret(asPublic);
  const uaPublic = fromB64u(p256dh);
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0', 'latin1'), uaPublic, asPublic]);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', ecdhSecret, fromB64u(auth), keyInfo, 32));
  const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0', 'latin1'), 16));
  const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0', 'latin1'), 12));
  const decipher = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
  decipher.setAuthTag(data.subarray(data.length - 16));
  const padded = Buffer.concat([decipher.update(data.subarray(0, data.length - 16)), decipher.final()]);
  let end = padded.length - 1;
  while (end >= 0 && padded[end] === 0) end -= 1;
  if (padded[end] !== 2) throw new Error('Délimiteur invalide');
  return padded.subarray(0, end);
}

// ── Envoi ───────────────────────────────────────────────────────────────

/**
 * Envoie une notification.
 * @returns {Promise<{ ok: boolean, status: number, gone: boolean, reason?: string }>}
 *   gone = true si l'abonnement n'existe plus (à supprimer).
 */
export async function sendPush(subscription, payload, vapid, { ttl = 24 * 3600, urgency = 'normal', topic, fetchImpl = fetch, timeoutMs = 10000 } = {}) {
  const body = encryptPayload(typeof payload === 'string' ? payload : JSON.stringify(payload), subscription.keys);
  const headers = {
    'Content-Type': 'application/octet-stream',
    'Content-Encoding': 'aes128gcm',
    TTL: String(Math.max(1, Math.round(ttl))),
    Urgency: urgency,
    Authorization: vapidAuthorization(subscription.endpoint, vapid),
  };
  if (topic) headers.Topic = String(topic).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(subscription.endpoint, { method: 'POST', headers, body, signal: ctrl.signal });
    const gone = res.status === 404 || res.status === 410;
    let reason;
    if (!res.ok) reason = (await res.text().catch(() => '')).slice(0, 300);
    return { ok: res.ok, status: res.status, gone, reason };
  } catch (err) {
    return { ok: false, status: 0, gone: false, reason: err.name === 'AbortError' ? 'Délai dépassé' : err.message };
  } finally {
    clearTimeout(timer);
  }
}
