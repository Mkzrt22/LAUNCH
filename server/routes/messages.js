// Communication d'équipe : annonces de l'encadrement, canaux de discussion, messages directs.
import { Router } from 'express';
import { q } from '../db/index.js';
import { requirePerm, can } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { broadcast } from '../lib/events.js';
import { validate, idParam } from '../lib/validate.js';
import { HttpError, nowIso, localDate } from '../lib/util.js';
import { AUTHOR_SQL } from '../lib/helpers.js';
import { notify, showDetails } from '../lib/notify.js';

const router = Router();

// ── Annonces ──────────────────────────────────────────────────────────
const annSchema = {
  title: { type: 'string', required: true, max: 160, label: 'Titre' },
  body: { type: 'text', required: true, max: 6000, label: 'Message' },
  priority: { type: 'enum', values: ['normale', 'importante'], default: 'normale', label: 'Priorité' },
  pinned: { type: 'bool', default: false, label: 'Épinglée' },
  expires_at: { type: 'date', nullable: true, label: "Date d'expiration" },
};

router.get('/announcements', (req, res) => {
  const today = localDate();
  const rows = q.all(
    `SELECT a.*, ${AUTHOR_SQL} AS author, u.role AS author_role,
       EXISTS (SELECT 1 FROM announcement_reads ar WHERE ar.announcement_id = a.id AND ar.user_id = ?) AS is_read,
       (SELECT COUNT(*) FROM announcement_reads ar2 WHERE ar2.announcement_id = a.id) AS read_count
     FROM announcements a JOIN users u ON u.id = a.author_id
     WHERE ${req.query.all === '1' ? '1=1' : '(a.expires_at IS NULL OR a.expires_at >= ?)'}
     ORDER BY a.pinned DESC, a.created_at DESC LIMIT 100`,
    req.user.id, ...(req.query.all === '1' ? [] : [today]),
  );
  res.json(rows.map((r) => ({ ...r, is_read: !!r.is_read, pinned: !!r.pinned })));
});

router.post('/announcements', requirePerm('announcements.write'), (req, res) => {
  const body = validate(annSchema, req.body || {});
  const id = q.insert('announcements', { ...body, author_id: req.user.id, created_at: nowIso() });
  q.run('INSERT INTO announcement_reads (announcement_id, user_id, read_at) VALUES (?, ?, ?)', id, req.user.id, nowIso());
  audit(req, 'create', 'announcement', id);
  broadcast('announcement', { id, priority: body.priority });
  notify(q.all('SELECT id FROM users WHERE active = 1 AND id != ?', req.user.id).map((u) => u.id), 'announcement', {
    title: body.priority === 'importante' ? 'Annonce importante' : 'Nouvelle annonce',
    body: showDetails() ? body.title : 'Ouvrez AideSoin pour la lire.',
    url: '/#/messages?tab=annonces',
    tag: `announcement-${id}`,
  }, { urgency: body.priority === 'importante' ? 'high' : 'normal', ttl: 48 * 3600 });
  res.status(201).json(q.get('SELECT * FROM announcements WHERE id = ?', id));
});

router.patch('/announcements/:id', requirePerm('announcements.write'), (req, res) => {
  const id = idParam(req.params.id);
  const a = q.get('SELECT * FROM announcements WHERE id = ?', id);
  if (!a) throw new HttpError(404, 'Annonce introuvable');
  if (a.author_id !== req.user.id && !can(req.user, 'users.manage')) throw new HttpError(403, "Seul l'auteur ou l'encadrement peut modifier cette annonce");
  const body = validate(annSchema, req.body || {}, { partial: true });
  q.update('announcements', id, body);
  audit(req, 'update', 'announcement', id);
  broadcast('announcement', { id });
  res.json(q.get('SELECT * FROM announcements WHERE id = ?', id));
});

router.delete('/announcements/:id', requirePerm('announcements.write'), (req, res) => {
  const id = idParam(req.params.id);
  const a = q.get('SELECT * FROM announcements WHERE id = ?', id);
  if (!a) throw new HttpError(404, 'Annonce introuvable');
  if (a.author_id !== req.user.id && !can(req.user, 'users.manage')) throw new HttpError(403, "Seul l'auteur ou l'encadrement peut supprimer cette annonce");
  q.run('DELETE FROM announcements WHERE id = ?', id);
  audit(req, 'delete', 'announcement', id, { title: a.title });
  broadcast('announcement', { id, deleted: true });
  res.json({ ok: true });
});

router.post('/announcements/:id/read', (req, res) => {
  const id = idParam(req.params.id);
  q.run('INSERT OR IGNORE INTO announcement_reads (announcement_id, user_id, read_at) SELECT id, ?, ? FROM announcements WHERE id = ?', req.user.id, nowIso(), id);
  res.json({ ok: true });
});

router.get('/announcements/:id/reads', requirePerm('announcements.write'), (req, res) => {
  const id = idParam(req.params.id);
  res.json(q.all(
    `SELECT u.id, ${AUTHOR_SQL} AS name, u.role, ar.read_at FROM users u
     LEFT JOIN announcement_reads ar ON ar.user_id = u.id AND ar.announcement_id = ?
     WHERE u.active = 1 AND u.role != 'admin' ORDER BY ar.read_at IS NULL DESC, u.last_name`, id,
  ));
});

// ── Canaux & messages ─────────────────────────────────────────────────
function canAccessChannel(user, ch) {
  if (!ch) return false;
  if (ch.kind === 'public') return true;
  return !!q.get('SELECT 1 FROM channel_members WHERE channel_id = ? AND user_id = ?', ch.id, user.id);
}

router.get('/channels', (req, res) => {
  const rows = q.all(
    `SELECT c.*,
       COALESCE((SELECT last_read_id FROM channel_reads cr WHERE cr.channel_id = c.id AND cr.user_id = ?), 0) AS last_read_id,
       (SELECT MAX(id) FROM messages m WHERE m.channel_id = c.id AND m.deleted_at IS NULL) AS last_message_id,
       (SELECT created_at FROM messages m WHERE m.channel_id = c.id AND m.deleted_at IS NULL ORDER BY id DESC LIMIT 1) AS last_message_at,
       (SELECT body FROM messages m WHERE m.channel_id = c.id AND m.deleted_at IS NULL ORDER BY id DESC LIMIT 1) AS last_message
     FROM channels c
     WHERE c.kind = 'public' OR EXISTS (SELECT 1 FROM channel_members cm WHERE cm.channel_id = c.id AND cm.user_id = ?)
     ORDER BY c.kind DESC, c.name`,
    req.user.id, req.user.id,
  );
  for (const c of rows) {
    c.unread = q.get('SELECT COUNT(*) n FROM messages WHERE channel_id = ? AND id > ? AND user_id != ? AND deleted_at IS NULL', c.id, c.last_read_id, req.user.id).n;
    if (c.kind === 'direct') {
      const other = q.get(
        `SELECT u.id, u.first_name, u.last_name, u.role FROM channel_members cm JOIN users u ON u.id = cm.user_id
         WHERE cm.channel_id = ? AND cm.user_id != ?`, c.id, req.user.id,
      );
      c.other_user = other || null;
      c.name = other ? `${other.first_name} ${other.last_name}` : 'Conversation';
    }
  }
  res.json(rows);
});

router.post('/channels/direct', (req, res) => {
  const body = validate({ user_id: { type: 'int', required: true, min: 1, label: 'Destinataire' } }, req.body || {});
  if (body.user_id === req.user.id) throw new HttpError(400, 'Choisissez un autre destinataire');
  if (!q.get('SELECT id FROM users WHERE id = ? AND active = 1', body.user_id)) throw new HttpError(404, 'Destinataire introuvable');
  const key = [req.user.id, body.user_id].sort((a, b) => a - b).join(':');
  let ch = q.get('SELECT * FROM channels WHERE direct_key = ?', key);
  if (!ch) {
    const id = q.tx(() => {
      const cid = q.insert('channels', { name: 'Message direct', kind: 'direct', direct_key: key, created_at: nowIso() });
      q.run('INSERT INTO channel_members (channel_id, user_id) VALUES (?, ?), (?, ?)', cid, req.user.id, cid, body.user_id);
      return cid;
    });
    ch = q.get('SELECT * FROM channels WHERE id = ?', id);
  }
  res.json(ch);
});

router.post('/channels', requirePerm('users.manage'), (req, res) => {
  const body = validate({
    name: { type: 'string', required: true, max: 60, label: 'Nom' },
    description: { type: 'string', nullable: true, max: 200, label: 'Description' },
    sector_id: { type: 'int', nullable: true, min: 1, label: 'Secteur' },
  }, req.body || {});
  const id = q.insert('channels', { ...body, kind: 'public', created_at: nowIso() });
  audit(req, 'create', 'channel', id);
  res.status(201).json(q.get('SELECT * FROM channels WHERE id = ?', id));
});

router.get('/channels/:id/messages', (req, res) => {
  const id = idParam(req.params.id);
  const ch = q.get('SELECT * FROM channels WHERE id = ?', id);
  if (!canAccessChannel(req.user, ch)) throw new HttpError(404, 'Canal introuvable');
  const before = Number(req.query.before) || Number.MAX_SAFE_INTEGER;
  const after = Number(req.query.after) || 0;
  const rows = q.all(
    `SELECT m.id, m.channel_id, m.user_id, m.body, m.created_at, m.deleted_at, ${AUTHOR_SQL} AS author, u.role AS author_role
     FROM messages m JOIN users u ON u.id = m.user_id
     WHERE m.channel_id = ? AND m.id < ? AND m.id > ? ORDER BY m.id DESC LIMIT 60`, id, before, after,
  ).reverse();
  res.json(rows.map((m) => (m.deleted_at ? { ...m, body: '' } : m)));
});

router.post('/channels/:id/messages', requirePerm('messages.write'), (req, res) => {
  const id = idParam(req.params.id);
  const ch = q.get('SELECT * FROM channels WHERE id = ?', id);
  if (!canAccessChannel(req.user, ch)) throw new HttpError(404, 'Canal introuvable');
  const body = validate({ body: { type: 'text', required: true, max: 4000, label: 'Message' } }, req.body || {});
  const mid = q.insert('messages', { channel_id: id, user_id: req.user.id, body: body.body, created_at: nowIso() });
  q.run(`INSERT INTO channel_reads (channel_id, user_id, last_read_id) VALUES (?, ?, ?)
         ON CONFLICT(channel_id, user_id) DO UPDATE SET last_read_id = excluded.last_read_id`, id, req.user.id, mid);
  const members = ch.kind === 'direct' ? q.all('SELECT user_id FROM channel_members WHERE channel_id = ?', id).map((m) => m.user_id) : undefined;
  broadcast('message', { channel_id: id, id: mid, author_id: req.user.id }, members ? { userIds: members } : {});
  if (members) {
    // Messages directs uniquement : les canaux d'équipe ne déclenchent pas de notification
    notify(members.filter((uid) => uid !== req.user.id), 'message', {
      title: `Message de ${req.user.first_name} ${(req.user.last_name || '').charAt(0)}.`,
      body: showDetails() ? body.body.slice(0, 140) : 'Nouveau message dans AideSoin',
      url: `/#/messages/${id}`,
      tag: `channel-${id}`,
    }, { urgency: 'high', ttl: 24 * 3600, topic: `ch${id}` });
  }
  res.status(201).json(q.get(`SELECT m.*, ${AUTHOR_SQL} AS author, u.role AS author_role FROM messages m JOIN users u ON u.id = m.user_id WHERE m.id = ?`, mid));
});

router.delete('/messages/:id', (req, res) => {
  const id = idParam(req.params.id);
  const m = q.get('SELECT * FROM messages WHERE id = ?', id);
  if (!m) throw new HttpError(404, 'Message introuvable');
  if (m.user_id !== req.user.id && !can(req.user, 'users.manage')) throw new HttpError(403, "Vous ne pouvez supprimer que vos messages");
  q.run('UPDATE messages SET deleted_at = ? WHERE id = ?', nowIso(), id);
  audit(req, 'delete', 'message', id);
  broadcast('message', { channel_id: m.channel_id, id, deleted: true });
  res.json({ ok: true });
});

router.post('/channels/:id/read', (req, res) => {
  const id = idParam(req.params.id);
  const ch = q.get('SELECT * FROM channels WHERE id = ?', id);
  if (!canAccessChannel(req.user, ch)) throw new HttpError(404, 'Canal introuvable');
  const last = q.get('SELECT MAX(id) m FROM messages WHERE channel_id = ?', id).m || 0;
  q.run(`INSERT INTO channel_reads (channel_id, user_id, last_read_id) VALUES (?, ?, ?)
         ON CONFLICT(channel_id, user_id) DO UPDATE SET last_read_id = MAX(last_read_id, excluded.last_read_id)`, id, req.user.id, last);
  res.json({ ok: true });
});

export default router;
