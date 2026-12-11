// Consultation du journal d'audit (encadrement / administration).
import { Router } from 'express';
import { q } from '../db/index.js';
import { requirePerm } from '../lib/auth.js';
import { isDate } from '../lib/validate.js';
import { localToIso, addDays, toCsv } from '../lib/util.js';

const router = Router();

function query(req) {
  const where = [];
  const params = [];
  if (req.query.user_id) { where.push('a.user_id = ?'); params.push(Number(req.query.user_id)); }
  if (req.query.entity) { where.push('a.entity = ?'); params.push(String(req.query.entity)); }
  if (req.query.entity_id) { where.push('a.entity_id = ?'); params.push(String(req.query.entity_id)); }
  if (req.query.action) { where.push('a.action = ?'); params.push(String(req.query.action)); }
  if (isDate(req.query.from)) { where.push('a.created_at >= ?'); params.push(localToIso(req.query.from)); }
  if (isDate(req.query.to)) { where.push('a.created_at < ?'); params.push(localToIso(addDays(req.query.to, 1))); }
  return { where: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

router.get('/', requirePerm('audit.view'), (req, res) => {
  const { where, params } = query(req);
  const limit = Math.min(Number(req.query.limit) || 100, 1000);
  const offset = Math.max(Number(req.query.offset) || 0, 0);
  const total = q.get(`SELECT COUNT(*) n FROM audit_log a ${where}`, ...params).n;
  const rows = q.all(
    `SELECT a.*, (u.first_name || ' ' || u.last_name) AS user_name, u.role AS user_role
     FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ${where}
     ORDER BY a.id DESC LIMIT ${limit} OFFSET ${offset}`, ...params,
  );
  res.json({ total, rows });
});

router.get('/export.csv', requirePerm('audit.view'), (req, res) => {
  const { where, params } = query(req);
  const rows = q.all(
    `SELECT a.*, (u.first_name || ' ' || u.last_name) AS user_name FROM audit_log a LEFT JOIN users u ON u.id = a.user_id
     ${where} ORDER BY a.id DESC LIMIT 50000`, ...params,
  );
  res.type('text/csv').attachment('journal-audit.csv').send(toCsv(rows, [
    { label: 'Date (UTC)', key: 'created_at' },
    { label: 'Utilisateur', key: 'user_name' },
    { label: 'Action', key: 'action' },
    { label: 'Objet', key: 'entity' },
    { label: 'Identifiant', key: 'entity_id' },
    { label: 'Détails', key: 'details' },
    { label: 'Adresse IP', key: 'ip' },
  ]));
});

export default router;
