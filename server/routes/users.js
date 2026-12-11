// Gestion du personnel (comptes utilisateurs).
import { Router } from 'express';
import { q } from '../db/index.js';
import {
  requirePerm, can, hashPassword, generatePassword, publicUser, destroyUserSessions, ROLES,
} from '../lib/auth.js';
import { audit, diffFields } from '../lib/audit.js';
import { disconnectUser } from '../lib/events.js';
import { validate, idParam } from '../lib/validate.js';
import { HttpError, nowIso } from '../lib/util.js';

const router = Router();

const ROLE_VALUES = Object.keys(ROLES);
const userSchema = {
  username: { type: 'string', required: true, min: 3, max: 60, pattern: /^[a-zA-Z0-9._-]+$/, label: 'Identifiant' },
  first_name: { type: 'string', required: true, max: 80, label: 'Prénom' },
  last_name: { type: 'string', required: true, max: 80, label: 'Nom' },
  role: { type: 'enum', values: ROLE_VALUES, required: true, label: 'Rôle' },
  job_title: { type: 'string', nullable: true, max: 120, label: 'Fonction' },
  sector_id: { type: 'int', nullable: true, min: 1, label: 'Secteur' },
  phone: { type: 'string', nullable: true, max: 30, label: 'Téléphone' },
  email: { type: 'string', nullable: true, max: 160, pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, label: 'E-mail' },
  active: { type: 'bool', label: 'Actif' },
};

/** Un cadre ne peut gérer que les aides-soignants et infirmiers ; l'administrateur gère tout. */
function assertCanManageRole(actor, role) {
  if (actor.role === 'admin') return;
  if (!['aide_soignant', 'infirmier'].includes(role)) {
    throw new HttpError(403, 'Seul un administrateur peut gérer les comptes cadre et administrateur');
  }
}

// Liste du personnel (tous les utilisateurs connectés : utile pour la messagerie et le planning)
router.get('/', (req, res) => {
  const manager = can(req.user, 'users.manage');
  const includeInactive = manager && req.query.all === '1';
  const rows = q.all(
    `SELECT u.*, s.name AS sector_name FROM users u LEFT JOIN sectors s ON s.id = u.sector_id
     ${includeInactive ? '' : 'WHERE u.active = 1'} ORDER BY u.last_name, u.first_name`,
  );
  res.json(rows.map((u) => {
    const pub = publicUser(u);
    const out = {
      id: pub.id, first_name: pub.first_name, last_name: pub.last_name, role: pub.role,
      role_label: pub.role_label, job_title: pub.job_title, sector_id: pub.sector_id,
      sector_name: u.sector_name, active: pub.active,
    };
    if (manager) {
      Object.assign(out, {
        username: u.username, phone: u.phone, email: u.email, last_login_at: u.last_login_at,
        must_change_password: !!u.must_change_password, created_at: u.created_at,
        locked: !!(u.locked_until && Date.parse(u.locked_until) > Date.now()),
      });
    }
    return out;
  }));
});

router.post('/', requirePerm('users.manage'), async (req, res) => {
  const body = validate(userSchema, req.body || {});
  assertCanManageRole(req.user, body.role);
  if (q.get('SELECT id FROM users WHERE username = ?', body.username)) {
    throw new HttpError(409, 'Cet identifiant est déjà utilisé');
  }
  const tempPassword = generatePassword();
  const id = q.insert('users', {
    ...body,
    active: body.active === false ? 0 : 1,
    password_hash: await hashPassword(tempPassword),
    must_change_password: 1,
    created_at: nowIso(),
  });
  audit(req, 'create', 'user', id, { username: body.username, role: body.role });
  res.status(201).json({ user: publicUser(q.get('SELECT * FROM users WHERE id = ?', id)), temporary_password: tempPassword });
});

router.patch('/:id', requirePerm('users.manage'), (req, res) => {
  const id = idParam(req.params.id);
  const target = q.get('SELECT * FROM users WHERE id = ?', id);
  if (!target) throw new HttpError(404, 'Utilisateur introuvable');
  const body = validate(userSchema, req.body || {}, { partial: true });
  assertCanManageRole(req.user, target.role);
  if (body.role) assertCanManageRole(req.user, body.role);
  if (id === req.user.id && (body.role && body.role !== target.role)) throw new HttpError(400, 'Vous ne pouvez pas modifier votre propre rôle');
  if (id === req.user.id && body.active === false) throw new HttpError(400, 'Vous ne pouvez pas désactiver votre propre compte');
  if (body.username && body.username.toLowerCase() !== target.username.toLowerCase()
      && q.get('SELECT id FROM users WHERE username = ?', body.username)) {
    throw new HttpError(409, 'Cet identifiant est déjà utilisé');
  }
  const changed = diffFields(target, body);
  q.update('users', id, body);
  if (body.active === false) { destroyUserSessions(id); disconnectUser(id); }
  audit(req, 'update', 'user', id, { fields: changed });
  res.json(publicUser(q.get('SELECT * FROM users WHERE id = ?', id)));
});

router.post('/:id/reset-password', requirePerm('users.manage'), async (req, res) => {
  const id = idParam(req.params.id);
  const target = q.get('SELECT * FROM users WHERE id = ?', id);
  if (!target) throw new HttpError(404, 'Utilisateur introuvable');
  assertCanManageRole(req.user, target.role);
  const tempPassword = generatePassword();
  q.run('UPDATE users SET password_hash = ?, must_change_password = 1, failed_attempts = 0, locked_until = NULL WHERE id = ?', await hashPassword(tempPassword), id);
  destroyUserSessions(id);
  disconnectUser(id);
  audit(req, 'reset_password', 'user', id);
  res.json({ temporary_password: tempPassword });
});

router.post('/:id/unlock', requirePerm('users.manage'), (req, res) => {
  const id = idParam(req.params.id);
  const target = q.get('SELECT * FROM users WHERE id = ?', id);
  if (!target) throw new HttpError(404, 'Utilisateur introuvable');
  q.run('UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = ?', id);
  audit(req, 'unlock', 'user', id);
  res.json({ ok: true });
});

router.delete('/:id', requirePerm('users.manage'), (req, res) => {
  const id = idParam(req.params.id);
  if (id === req.user.id) throw new HttpError(400, 'Vous ne pouvez pas désactiver votre propre compte');
  const target = q.get('SELECT * FROM users WHERE id = ?', id);
  if (!target) throw new HttpError(404, 'Utilisateur introuvable');
  assertCanManageRole(req.user, target.role);
  q.run('UPDATE users SET active = 0 WHERE id = ?', id);
  destroyUserSessions(id);
  disconnectUser(id);
  audit(req, 'deactivate', 'user', id);
  res.json({ ok: true });
});

export default router;
