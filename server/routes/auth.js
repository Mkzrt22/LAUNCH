// Routes d'authentification : connexion, déconnexion, profil, changement de mot de passe.
import { Router } from 'express';
import config from '../config.js';
import { q, getSettings } from '../db/index.js';
import {
  verifyPassword, hashPassword, createSession, destroySession, destroyUserSessions,
  publicUser, permissionsFor, passwordPolicyError, requireAuth,
} from '../lib/auth.js';
import { rateLimit } from '../lib/security.js';
import { audit } from '../lib/audit.js';
import { validate } from '../lib/validate.js';
import { HttpError, nowIso, localDate, currentShift, currentSlot, careDate } from '../lib/util.js';

const router = Router();

// Empreinte factice pour égaliser le temps de réponse quand l'identifiant n'existe pas
let dummyHash = null;
hashPassword('mot-de-passe-factice-0').then((h) => { dummyHash = h; });

export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  key: (req) => `${req.ip}`,
  message: 'Trop de tentatives de connexion. Patientez quelques minutes.',
});

router.post('/login', loginLimiter, async (req, res) => {
  const body = validate({
    username: { type: 'string', required: true, max: 80, label: 'Identifiant' },
    password: { type: 'string', required: true, max: 200, label: 'Mot de passe' },
  }, req.body || {});

  const user = q.get('SELECT * FROM users WHERE username = ?', body.username);
  const now = Date.now();

  if (user?.locked_until && Date.parse(user.locked_until) > now) {
    audit(req, 'login_locked', 'user', user.id, null, user.id);
    const minutes = Math.ceil((Date.parse(user.locked_until) - now) / 60000);
    throw new HttpError(423, `Compte temporairement verrouillé après plusieurs échecs. Réessayez dans ${minutes} min ou contactez votre cadre.`);
  }

  const ok = user ? await verifyPassword(body.password, user.password_hash) : (await verifyPassword(body.password, dummyHash || ''), false);

  if (!user || !ok || !user.active) {
    if (user) {
      const attempts = user.failed_attempts + 1;
      const lock = attempts >= config.maxFailedLogins ? new Date(now + config.lockMinutes * 60000).toISOString() : null;
      q.run('UPDATE users SET failed_attempts = ?, locked_until = ? WHERE id = ?', lock ? 0 : attempts, lock, user.id);
      audit(req, lock ? 'account_locked' : 'login_failed', 'user', user.id, { attempts }, user.id);
    } else {
      audit(req, 'login_failed', 'user', null, { username: body.username.slice(0, 80) }, null);
    }
    throw new HttpError(401, 'Identifiant ou mot de passe incorrect');
  }

  q.run('UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = ? WHERE id = ?', nowIso(), user.id);
  createSession(res, user, req);
  audit(req, 'login', 'user', user.id, null, user.id);
  res.json({ user: publicUser(user), permissions: permissionsFor(user.role) });
});

router.post('/logout', (req, res) => {
  if (req.user) audit(req, 'logout', 'user', req.user.id);
  destroySession(req, res);
  res.json({ ok: true });
});

router.get('/me', (req, res, next) => {
  // Sans session : réponse 200 explicite (l'écran de connexion s'affiche sans erreur réseau)
  if (!req.user) return res.json({ user: null, permissions: [] });
  return requireAuth(req, res, next);
}, (req, res) => {
  const settings = getSettings();
  res.json({
    user: publicUser(req.user),
    permissions: permissionsFor(req.user.role),
    today: localDate(),
    care_date: careDate(settings),
    current_shift: currentShift(settings),
    current_slot: currentSlot(settings),
    server_time: nowIso(),
  });
});

router.post('/change-password', requireAuth, async (req, res) => {
  const body = validate({
    current: { type: 'string', required: true, max: 200, label: 'Mot de passe actuel' },
    next: { type: 'string', required: true, max: 200, label: 'Nouveau mot de passe' },
  }, req.body || {});
  if (!(await verifyPassword(body.current, req.user.password_hash))) {
    audit(req, 'password_change_failed', 'user', req.user.id);
    throw new HttpError(400, 'Le mot de passe actuel est incorrect');
  }
  const err = passwordPolicyError(body.next, req.user);
  if (err) throw new HttpError(400, err);
  if (body.next === body.current) throw new HttpError(400, "Le nouveau mot de passe doit être différent de l'ancien");
  q.run('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?', await hashPassword(body.next), req.user.id);
  destroyUserSessions(req.user.id, req);
  audit(req, 'password_changed', 'user', req.user.id);
  res.json({ ok: true });
});

router.patch('/preferences', requireAuth, (req, res) => {
  const body = validate({
    theme: { type: 'enum', values: ['auto', 'clair', 'sombre'] },
    font_size: { type: 'enum', values: ['normal', 'grand', 'tres_grand'] },
    default_sector: { type: 'int', nullable: true, min: 1 },
    high_contrast: { type: 'bool' },
    sound: { type: 'bool' },
    haptics: { type: 'bool' },
    // Dernière édition des nouveautés vue (bandeau « Quoi de neuf ? » de l'accueil)
    news_seen: { type: 'string', max: 20 },
  }, req.body || {}, { partial: true });
  let prefs = {};
  try { prefs = JSON.parse(req.user.preferences || '{}'); } catch { /* ignore */ }
  prefs = { ...prefs, ...body };
  q.run('UPDATE users SET preferences = ? WHERE id = ?', JSON.stringify(prefs), req.user.id);
  res.json({ preferences: prefs });
});

export default router;
