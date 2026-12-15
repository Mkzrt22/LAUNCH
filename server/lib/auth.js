// Authentification : mots de passe (scrypt), sessions par cookie httpOnly, rôles et permissions.
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import config from '../config.js';
import { q } from '../db/index.js';
import { HttpError, nowIso, parseJson } from './util.js';

const scrypt = promisify(crypto.scrypt);
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };
export const COOKIE_NAME = 'aidesoin_sid';

// ── Rôles & permissions ───────────────────────────────────────────────
export const ROLES = {
  aide_soignant: 'Aide-soignant(e)',
  infirmier: 'Infirmier(e)',
  cadre: 'Cadre de santé / IDEC',
  admin: 'Administrateur',
};

const ALL = ['aide_soignant', 'infirmier', 'cadre', 'admin'];
const NURSE_UP = ['infirmier', 'cadre', 'admin'];
const MANAGER = ['cadre', 'admin'];

export const PERMISSIONS = {
  'residents.read': ALL,
  'residents.edit': NURSE_UP,
  'residents.edit_life': ALL,          // habitudes de vie, préférences, appareillages
  'care.validate': ALL,
  'care.plan': NURSE_UP,
  'transmissions.write': ALL,
  'transmissions.moderate': MANAGER,
  'observations.write': ALL,
  'observations.delete_any': NURSE_UP,
  'alerts.create': ALL,
  'alerts.ack': ALL,
  'alerts.resolve': NURSE_UP,
  'incidents.write': ALL,
  'incidents.analyze': MANAGER,
  'wounds.write': ALL,
  'wounds.manage': NURSE_UP,
  'assessments.write': ALL,
  'schedule.read': ALL,
  'schedule.manage': MANAGER,
  'swaps.request': ALL,
  'swaps.decide': MANAGER,
  'announcements.write': NURSE_UP,
  'messages.write': ALL,
  'protocols.edit': NURSE_UP,
  'protocols.acks': MANAGER,
  'quiz.results_all': MANAGER,
  'users.manage': MANAGER,
  'sectors.manage': ['admin'],
  'settings.manage': ['admin'],
  'audit.view': MANAGER,
  'stats.view': NURSE_UP,
  'exports': NURSE_UP,
  'agenda.write': ALL,               // rendez-vous, sorties, visites des résidents
  'agenda.delete': NURSE_UP,
  'restraints.check': ALL,           // surveillance, pose et retrait des contentions
  'restraints.manage': NURSE_UP,     // saisie de la prescription, reconduction, arrêt
  'nutrition.assess': NURSE_UP,      // bilan nutritionnel : critères cliniques, conclusion, mesures
};

export function can(user, perm) {
  if (!user) return false;
  const roles = PERMISSIONS[perm];
  if (!roles) throw new Error(`Permission inconnue : ${perm}`);
  return roles.includes(user.role);
}

export function permissionsFor(role) {
  return Object.entries(PERMISSIONS).filter(([, roles]) => roles.includes(role)).map(([p]) => p);
}

// ── Mots de passe ─────────────────────────────────────────────────────
export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password, stored) {
  try {
    const [algo, N, r, p, saltB64, keyB64] = String(stored).split('$');
    if (algo !== 'scrypt') return false;
    const expected = Buffer.from(keyB64, 'base64');
    const key = await scrypt(password, Buffer.from(saltB64, 'base64'), expected.length, { N: +N, r: +r, p: +p });
    return crypto.timingSafeEqual(key, expected);
  } catch {
    return false;
  }
}

/** Retourne un message d'erreur si le mot de passe ne respecte pas la politique, sinon null */
export function passwordPolicyError(pw, user) {
  if (typeof pw !== 'string' || pw.length < 10) return 'Le mot de passe doit contenir au moins 10 caractères.';
  if (pw.length > 200) return 'Mot de passe trop long.';
  if (!/[a-zA-Z]/.test(pw) || !/\d/.test(pw)) return 'Le mot de passe doit contenir des lettres et des chiffres.';
  if (user && [user.username, user.first_name, user.last_name].filter(Boolean).some((x) => pw.toLowerCase().includes(String(x).toLowerCase()))) {
    return 'Le mot de passe ne doit pas contenir votre nom ou identifiant.';
  }
  return null;
}

/** Mot de passe temporaire lisible (sans caractères ambigus) */
export function generatePassword(length = 12) {
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) out += alphabet[bytes[i] % alphabet.length];
  // garantit au moins un chiffre
  return /\d/.test(out) ? out : out.slice(0, -1) + '7';
}

// ── Cookies & sessions ────────────────────────────────────────────────
export function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k) {
      try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
    }
  }
  return out;
}

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function setCookie(res, value, maxAgeSec) {
  const parts = [
    `${COOKIE_NAME}=${value}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${maxAgeSec}`,
  ];
  if (config.cookieSecure) parts.push('Secure');
  res.append('Set-Cookie', parts.join('; '));
}

export function createSession(res, user, req) {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = new Date();
  const expires = new Date(now.getTime() + config.sessionMaxHours * 3600 * 1000);
  q.run(
    'INSERT INTO sessions (id, user_id, created_at, expires_at, last_seen_at, user_agent, ip) VALUES (?, ?, ?, ?, ?, ?, ?)',
    sha256(token), user.id, now.toISOString(), expires.toISOString(), now.toISOString(),
    String(req.get('user-agent') || '').slice(0, 255), req.ip,
  );
  setCookie(res, token, config.sessionMaxHours * 3600);
  return token;
}

export function destroySession(req, res) {
  const token = parseCookies(req.headers.cookie)[COOKIE_NAME];
  if (token) q.run('DELETE FROM sessions WHERE id = ?', sha256(token));
  setCookie(res, '', 0);
}

export function destroyUserSessions(userId, exceptReq) {
  const token = exceptReq ? parseCookies(exceptReq.headers.cookie)[COOKIE_NAME] : null;
  if (token) q.run('DELETE FROM sessions WHERE user_id = ? AND id != ?', userId, sha256(token));
  else q.run('DELETE FROM sessions WHERE user_id = ?', userId);
}

export function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    username: u.username,
    first_name: u.first_name,
    last_name: u.last_name,
    role: u.role,
    role_label: ROLES[u.role],
    job_title: u.job_title,
    sector_id: u.sector_id,
    phone: u.phone,
    email: u.email,
    active: !!u.active,
    must_change_password: !!u.must_change_password,
    preferences: parseJson(u.preferences, {}),
    last_login_at: u.last_login_at,
    created_at: u.created_at,
  };
}

/** Middleware : charge l'utilisateur à partir du cookie de session (sans l'exiger) */
export function authenticate(req, res, next) {
  const token = parseCookies(req.headers.cookie)[COOKIE_NAME];
  if (!token) return next();
  const sid = sha256(token);
  const s = q.get('SELECT * FROM sessions WHERE id = ?', sid);
  if (!s) return next();
  const now = Date.now();
  const idleLimit = config.sessionIdleMinutes * 60 * 1000;
  if (Date.parse(s.expires_at) < now || Date.parse(s.last_seen_at) + idleLimit < now) {
    q.run('DELETE FROM sessions WHERE id = ?', sid);
    return next();
  }
  const user = q.get('SELECT * FROM users WHERE id = ? AND active = 1', s.user_id);
  if (!user) return next();
  // Mise à jour de la dernière activité (au plus une fois par minute)
  if (now - Date.parse(s.last_seen_at) > 60 * 1000) {
    q.run('UPDATE sessions SET last_seen_at = ? WHERE id = ?', nowIso(), sid);
  }
  req.user = user;
  req.sessionId = sid;
  next();
}

export function requireAuth(req, res, next) {
  if (!req.user) return next(new HttpError(401, 'Session expirée ou non connectée'));
  // Changement de mot de passe obligatoire : seules quelques routes restent accessibles
  if (req.user.must_change_password) {
    const allowed = ['/api/auth/me', '/api/auth/change-password', '/api/auth/logout', '/api/settings/public'];
    if (!allowed.includes(req.originalUrl.split('?')[0])) {
      return next(new HttpError(403, 'Vous devez changer votre mot de passe avant de continuer', { code: 'MUST_CHANGE_PASSWORD' }));
    }
  }
  next();
}

export function requirePerm(...perms) {
  return (req, res, next) => {
    if (!req.user) return next(new HttpError(401, 'Non connecté'));
    if (!perms.every((p) => can(req.user, p))) {
      return next(new HttpError(403, "Vous n'avez pas les droits nécessaires pour cette action"));
    }
    next();
  };
}

/** Nettoyage périodique des sessions expirées */
export function purgeExpiredSessions() {
  const idleCutoff = new Date(Date.now() - config.sessionIdleMinutes * 60 * 1000).toISOString();
  q.run('DELETE FROM sessions WHERE expires_at < ? OR last_seen_at < ?', nowIso(), idleCutoff);
}
