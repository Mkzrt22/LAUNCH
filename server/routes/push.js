// Notifications push : configuration, abonnements des appareils, préférences, test.
import { Router } from 'express';
import config from '../config.js';
import { q } from '../db/index.js';
import { audit } from '../lib/audit.js';
import { validate, idParam } from '../lib/validate.js';
import { HttpError, nowIso, parseJson } from '../lib/util.js';
import {
  NOTIFY_CATEGORIES, notifyPrefsOf, getVapid, isAllowedEndpoint, rememberPublicOrigin, notifyUsers,
} from '../lib/notify.js';

const router = Router();
const B64U = /^[A-Za-z0-9_-]+={0,2}$/;

function devices(userId) {
  return q.all(
    'SELECT id, device_label, created_at, last_success_at, last_error FROM push_subscriptions WHERE user_id = ? ORDER BY created_at DESC',
    userId,
  );
}

router.get('/config', (req, res) => {
  const enabled = config.vapid.enabled;
  res.json({
    enabled,
    public_key: enabled ? getVapid().publicKey : null,
    categories: Object.entries(NOTIFY_CATEGORIES).map(([key, c]) => ({ key, label: c.label, hint: c.hint || null, clinical: !!c.clinical })),
    prefs: notifyPrefsOf(req.user),
    devices: devices(req.user.id),
    this_device: !!(req.query.endpoint && q.get(
      'SELECT 1 AS ok FROM push_subscriptions WHERE endpoint = ? AND user_id = ?', String(req.query.endpoint).slice(0, 2000), req.user.id,
    )),
  });
});

/** Enregistre (ou réattribue) l'abonnement push de cet appareil. */
router.post('/subscriptions', (req, res) => {
  if (!config.vapid.enabled) throw new HttpError(503, 'Les notifications sont désactivées sur ce serveur');
  const body = validate({
    endpoint: { type: 'string', required: true, max: 2000, label: 'Adresse de notification' },
    p256dh: { type: 'string', required: true, max: 200, label: 'Clé' },
    auth: { type: 'string', required: true, max: 100, label: 'Secret' },
    device_label: { type: 'string', nullable: true, max: 80, label: 'Appareil' },
  }, {
    endpoint: req.body?.endpoint,
    p256dh: req.body?.keys?.p256dh ?? req.body?.p256dh,
    auth: req.body?.keys?.auth ?? req.body?.auth,
    device_label: req.body?.device_label ?? null,
  });
  if (!isAllowedEndpoint(body.endpoint)) throw new HttpError(400, 'Service de notification non reconnu');
  if (!B64U.test(body.p256dh) || Buffer.from(body.p256dh, 'base64url').length !== 65) throw new HttpError(400, 'Clé de chiffrement invalide');
  if (!B64U.test(body.auth) || Buffer.from(body.auth, 'base64url').length < 16) throw new HttpError(400, 'Secret invalide');

  rememberPublicOrigin(req.get('origin'));
  const existing = q.get('SELECT id, user_id FROM push_subscriptions WHERE endpoint = ?', body.endpoint);
  if (existing) {
    // Appareil partagé : l'abonnement suit la personne connectée
    q.run(`UPDATE push_subscriptions SET user_id = ?, p256dh = ?, auth = ?, device_label = ?, fail_count = 0, last_error = NULL
           WHERE id = ?`, req.user.id, body.p256dh, body.auth, body.device_label, existing.id);
  } else {
    q.insert('push_subscriptions', {
      user_id: req.user.id, endpoint: body.endpoint, p256dh: body.p256dh, auth: body.auth,
      device_label: body.device_label, created_at: nowIso(),
    });
  }
  audit(req, 'subscribe', 'push', null, { device: body.device_label || null });
  res.status(201).json({ ok: true, devices: devices(req.user.id) });
});

/** Désabonne cet appareil (déconnexion, désactivation). */
router.post('/subscriptions/remove', (req, res) => {
  const endpoint = String(req.body?.endpoint || '');
  const r = q.run('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?', endpoint, req.user.id);
  if (r.changes) audit(req, 'unsubscribe', 'push', null);
  res.json({ ok: true, removed: r.changes, devices: devices(req.user.id) });
});

/** Retire un autre appareil de la liste. */
router.delete('/subscriptions/:id', (req, res) => {
  const id = idParam(req.params.id);
  const r = q.run('DELETE FROM push_subscriptions WHERE id = ? AND user_id = ?', id, req.user.id);
  if (!r.changes) throw new HttpError(404, 'Appareil introuvable');
  audit(req, 'unsubscribe', 'push', id);
  res.json({ ok: true, devices: devices(req.user.id) });
});

router.put('/prefs', (req, res) => {
  const catSpec = Object.fromEntries(Object.keys(NOTIFY_CATEGORIES).map((k) => [k, { type: 'bool' }]));
  const categories = validate(catSpec, req.body?.categories || {}, { partial: true });
  const { on_duty_only } = validate({ on_duty_only: { type: 'bool' } }, req.body || {}, { partial: true });
  const prefs = parseJson(req.user.preferences, {});
  const current = notifyPrefsOf(req.user);
  prefs.notifications = {
    categories: { ...current.categories, ...categories },
    on_duty_only: typeof on_duty_only === 'boolean' ? on_duty_only : current.on_duty_only,
  };
  q.run('UPDATE users SET preferences = ? WHERE id = ?', JSON.stringify(prefs), req.user.id);
  res.json({ prefs: prefs.notifications });
});

/** Envoie une notification de test à tous les appareils de l'utilisateur. */
router.post('/test', async (req, res) => {
  if (!config.vapid.enabled) throw new HttpError(503, 'Les notifications sont désactivées sur ce serveur');
  const stats = await notifyUsers([req.user.id], 'message', {
    title: 'AideSoin — notification de test',
    body: 'Les notifications fonctionnent sur cet appareil.',
    url: '/#/profil',
    tag: 'test',
  }, { force: true, urgency: 'high', ttl: 600 });
  res.json({ ...stats, devices: devices(req.user.id) });
});

export default router;
