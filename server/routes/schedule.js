// Planning des équipes : roulements, équipe du jour, demandes d'échange de poste.
import { Router } from 'express';
import { q, getSettings } from '../db/index.js';
import { requirePerm, can } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { broadcast } from '../lib/events.js';
import { validate, idParam, isDate } from '../lib/validate.js';
import { HttpError, nowIso, localDate, addDays, monthDays, daysBetween } from '../lib/util.js';
import { notify, usersWithPerm } from '../lib/notify.js';

/** 'YYYY-MM-DD' → « lun. 21 déc. » */
const frDay = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const firstName = (id) => {
  const u = q.get('SELECT first_name, last_name FROM users WHERE id = ?', id);
  return u ? `${u.first_name} ${u.last_name.charAt(0)}.` : 'Un(e) collègue';
};
const SWAP_URL = '/#/planning?tab=echanges';

const router = Router();

const shiftCodes = () => getSettings().shifts.map((s) => s.code);
const isWork = (code) => ['travail', 'formation'].includes(getSettings().shifts.find((s) => s.code === code)?.kind);

router.get('/', (req, res) => {
  const month = /^\d{4}-\d{2}$/.test(req.query.month || '') ? req.query.month : localDate().slice(0, 7);
  const days = monthDays(month);
  const users = q.all(
    `SELECT u.id, u.first_name, u.last_name, u.role, u.job_title, u.sector_id, s.name AS sector_name
     FROM users u LEFT JOIN sectors s ON s.id = u.sector_id
     WHERE u.active = 1 AND u.role != 'admin' ORDER BY CASE u.role WHEN 'cadre' THEN 0 WHEN 'infirmier' THEN 1 ELSE 2 END, u.last_name`,
  );
  const rows = q.all('SELECT user_id, date, shift_code, note, sector_id FROM schedule WHERE date BETWEEN ? AND ?', days[0], days[days.length - 1]);
  const entries = {};
  for (const r of rows) {
    entries[r.user_id] ??= {};
    entries[r.user_id][r.date] = { shift_code: r.shift_code, note: r.note, sector_id: r.sector_id };
  }
  res.json({ month, days, users, entries, shifts: getSettings().shifts });
});

router.get('/today', (req, res) => {
  const date = isDate(req.query.date) ? req.query.date : localDate();
  const rows = q.all(
    `SELECT sc.shift_code, sc.sector_id, sc.note, u.id, u.first_name, u.last_name, u.role, u.phone, s.name AS sector_name
     FROM schedule sc JOIN users u ON u.id = sc.user_id LEFT JOIN sectors s ON s.id = COALESCE(sc.sector_id, u.sector_id)
     WHERE sc.date = ? AND u.active = 1 ORDER BY u.role, u.last_name`, date,
  );
  // Numéros de téléphone personnels : visibles uniquement par l'encadrement (comme GET /users)
  if (!can(req.user, 'users.manage')) for (const r of rows) delete r.phone;
  const shifts = getSettings().shifts.filter((s) => s.kind === 'travail' || s.kind === 'formation');
  res.json({
    date,
    shifts: shifts.map((s) => ({ ...s, users: rows.filter((r) => r.shift_code === s.code) })),
    absent: rows.filter((r) => !shifts.some((s) => s.code === r.shift_code) && r.shift_code !== 'R'),
  });
});

router.get('/mine', (req, res) => {
  const from = localDate();
  const to = addDays(from, 41);
  res.json(q.all('SELECT date, shift_code, note FROM schedule WHERE user_id = ? AND date BETWEEN ? AND ? ORDER BY date', req.user.id, from, to));
});

router.put('/', requirePerm('schedule.manage'), (req, res) => {
  const body = validate({ entries: { type: 'array', required: true, max: 2000, label: 'Planning' } }, req.body || {});
  const codes = shiftCodes();
  const entrySchema = {
    user_id: { type: 'int', required: true, min: 1, label: 'Agent' },
    date: { type: 'date', required: true, label: 'Date' },
    shift_code: { type: 'string', nullable: true, max: 8, label: 'Poste' },
    note: { type: 'string', nullable: true, max: 200, label: 'Note' },
    sector_id: { type: 'int', nullable: true, min: 1, label: 'Secteur' },
  };
  const now = nowIso();
  let count = 0;
  const changed = new Map(); // user_id → dates modifiées (à venir)
  const horizon = addDays(localDate(), 30);
  q.tx(() => {
    for (const raw of body.entries) {
      const e = validate(entrySchema, raw);
      if (e.shift_code && !codes.includes(e.shift_code)) throw new HttpError(400, `Code de poste inconnu : ${e.shift_code}`);
      const before = q.get('SELECT shift_code FROM schedule WHERE user_id = ? AND date = ?', e.user_id, e.date)?.shift_code || null;
      if (before !== (e.shift_code || null) && e.date >= localDate() && e.date <= horizon && e.user_id !== req.user.id) {
        if (!changed.has(e.user_id)) changed.set(e.user_id, []);
        changed.get(e.user_id).push(e.date);
      }
      if (!e.shift_code) {
        q.run('DELETE FROM schedule WHERE user_id = ? AND date = ?', e.user_id, e.date);
      } else {
        q.run(
          `INSERT INTO schedule (user_id, date, shift_code, note, sector_id, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id, date) DO UPDATE SET shift_code = excluded.shift_code, note = excluded.note,
             sector_id = excluded.sector_id, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
          e.user_id, e.date, e.shift_code, e.note, e.sector_id, req.user.id, now,
        );
      }
      count++;
    }
  });
  audit(req, 'update', 'schedule', null, { count });
  broadcast('schedule', {});
  for (const [uid, dates] of changed) {
    dates.sort();
    const list = dates.slice(0, 4).map(frDay).join(', ') + (dates.length > 4 ? '…' : '');
    notify([uid], 'schedule', {
      title: 'Votre planning a été modifié',
      body: `${dates.length > 1 ? `${dates.length} jours modifiés` : 'Jour modifié'} : ${list}`,
      url: '/#/planning',
      tag: 'schedule',
    }, { ttl: 72 * 3600, topic: 'schedule' });
  }
  res.json({ ok: true, count });
});

/** Applique un cycle de roulement (ex. M M S S R R N N R R) à un agent sur une période */
router.post('/pattern', requirePerm('schedule.manage'), (req, res) => {
  const body = validate({
    user_id: { type: 'int', required: true, min: 1, label: 'Agent' },
    start_date: { type: 'date', required: true, label: 'Début' },
    end_date: { type: 'date', required: true, label: 'Fin' },
    pattern: { type: 'array', required: true, min: 1, max: 56, of: { type: 'string', max: 8 }, label: 'Cycle' },
    overwrite: { type: 'bool', default: false, label: 'Écraser' },
  }, req.body || {});
  const codes = shiftCodes();
  for (const c of body.pattern) if (c !== '-' && !codes.includes(c)) throw new HttpError(400, `Code de poste inconnu : ${c}`);
  const span = daysBetween(body.start_date, body.end_date);
  if (span < 0 || span > 366) throw new HttpError(400, 'Période invalide (1 an maximum)');
  if (!q.get('SELECT id FROM users WHERE id = ? AND active = 1', body.user_id)) throw new HttpError(404, 'Agent introuvable');
  const now = nowIso();
  let count = 0;
  q.tx(() => {
    for (let i = 0; i <= span; i++) {
      const code = body.pattern[i % body.pattern.length];
      if (code === '-') continue;
      const date = addDays(body.start_date, i);
      const sql = body.overwrite
        ? `INSERT INTO schedule (user_id, date, shift_code, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(user_id, date) DO UPDATE SET shift_code = excluded.shift_code, updated_by = excluded.updated_by, updated_at = excluded.updated_at`
        : 'INSERT OR IGNORE INTO schedule (user_id, date, shift_code, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)';
      count += q.run(sql, body.user_id, date, code, req.user.id, now).changes;
    }
  });
  audit(req, 'pattern', 'schedule', body.user_id, { start: body.start_date, end: body.end_date, pattern: body.pattern.join(' ') });
  broadcast('schedule', {});
  if (count && body.user_id !== req.user.id && body.end_date >= localDate()) {
    notify([body.user_id], 'schedule', {
      title: 'Votre planning a été mis à jour',
      body: `Roulement appliqué du ${frDay(body.start_date)} au ${frDay(body.end_date)}`,
      url: '/#/planning',
      tag: 'schedule',
    }, { ttl: 72 * 3600, topic: 'schedule' });
  }
  res.json({ ok: true, count });
});

// ── Échanges de postes ────────────────────────────────────────────────
const SWAP_SELECT = `SELECT sw.*,
    (ru.first_name || ' ' || ru.last_name) AS requester_name,
    (tu.first_name || ' ' || tu.last_name) AS target_name,
    (du.first_name || ' ' || du.last_name) AS decided_by_name,
    (SELECT shift_code FROM schedule WHERE user_id = sw.requester_id AND date = sw.requester_date) AS requester_shift,
    (SELECT shift_code FROM schedule WHERE user_id = sw.target_user_id AND date = sw.target_date) AS target_shift
  FROM swap_requests sw
  JOIN users ru ON ru.id = sw.requester_id
  JOIN users tu ON tu.id = sw.target_user_id
  LEFT JOIN users du ON du.id = sw.decided_by`;

router.get('/swaps', (req, res) => {
  const manager = can(req.user, 'swaps.decide');
  const rows = manager && req.query.mine !== '1'
    ? q.all(`${SWAP_SELECT} ORDER BY CASE sw.status WHEN 'acceptee' THEN 0 WHEN 'en_attente' THEN 1 ELSE 2 END, sw.created_at DESC LIMIT 200`)
    : q.all(`${SWAP_SELECT} WHERE sw.requester_id = ? OR sw.target_user_id = ? ORDER BY sw.created_at DESC LIMIT 100`, req.user.id, req.user.id);
  res.json(rows);
});

router.post('/swaps', requirePerm('swaps.request'), (req, res) => {
  const body = validate({
    target_user_id: { type: 'int', required: true, min: 1, label: 'Collègue' },
    requester_date: { type: 'date', required: true, label: 'Votre date' },
    target_date: { type: 'date', required: true, label: 'Date du collègue' },
    reason: { type: 'text', nullable: true, max: 500, label: 'Motif' },
  }, req.body || {});
  if (body.target_user_id === req.user.id) throw new HttpError(400, 'Choisissez un(e) collègue');
  const today = localDate();
  if (body.requester_date < today || body.target_date < today) throw new HttpError(400, 'Les dates doivent être à venir');
  const target = q.get('SELECT id FROM users WHERE id = ? AND active = 1', body.target_user_id);
  if (!target) throw new HttpError(404, 'Collègue introuvable');
  const mine = q.get('SELECT shift_code FROM schedule WHERE user_id = ? AND date = ?', req.user.id, body.requester_date);
  if (!mine || !isWork(mine.shift_code)) throw new HttpError(400, "Vous n'avez pas de poste travaillé à cette date");
  const id = q.insert('swap_requests', { ...body, requester_id: req.user.id, status: 'en_attente', created_at: nowIso() });
  audit(req, 'create', 'swap_request', id);
  broadcast('swap', { id }, { userIds: [body.target_user_id] });
  notify([body.target_user_id], 'swap', {
    title: "Demande d'échange de poste",
    body: `${firstName(req.user.id)} vous propose un échange (${frDay(body.requester_date)}${body.target_date !== body.requester_date ? ` ↔ ${frDay(body.target_date)}` : ''})`,
    url: SWAP_URL,
    tag: `swap-${id}`,
  }, { ttl: 72 * 3600 });
  res.status(201).json(q.get(`${SWAP_SELECT} WHERE sw.id = ?`, id));
});

router.post('/swaps/:id/respond', (req, res) => {
  const id = idParam(req.params.id);
  const body = validate({ accept: { type: 'bool', required: true, label: 'Réponse' } }, req.body || {});
  const sw = q.get('SELECT * FROM swap_requests WHERE id = ?', id);
  if (!sw) throw new HttpError(404, 'Demande introuvable');
  if (sw.target_user_id !== req.user.id) throw new HttpError(403, "Cette demande ne vous est pas adressée");
  if (sw.status !== 'en_attente') throw new HttpError(409, 'Cette demande a déjà reçu une réponse');
  q.run('UPDATE swap_requests SET status = ?, responded_at = ? WHERE id = ?', body.accept ? 'acceptee' : 'refusee', nowIso(), id);
  audit(req, body.accept ? 'accept' : 'refuse', 'swap_request', id);
  broadcast('swap', { id }, { userIds: [sw.requester_id] });
  if (body.accept) broadcast('swap', { id }, { perm: 'swaps.decide' });
  notify([sw.requester_id], 'swap', {
    title: body.accept ? 'Échange accepté' : 'Échange refusé',
    body: `${firstName(req.user.id)} a ${body.accept ? 'accepté — en attente de validation par l\'encadrement' : 'refusé votre demande'} (${frDay(sw.requester_date)})`,
    url: SWAP_URL,
    tag: `swap-${id}`,
  }, { ttl: 72 * 3600 });
  if (body.accept) {
    notify(usersWithPerm('swaps.decide'), 'swap', {
      title: 'Échange de postes à valider',
      body: `${firstName(sw.requester_id)} et ${firstName(sw.target_user_id)} (${frDay(sw.requester_date)})`,
      url: SWAP_URL,
      tag: `swap-${id}`,
    }, { ttl: 72 * 3600 });
  }
  res.json(q.get(`${SWAP_SELECT} WHERE sw.id = ?`, id));
});

router.post('/swaps/:id/decide', requirePerm('swaps.decide'), (req, res) => {
  const id = idParam(req.params.id);
  const body = validate({
    approve: { type: 'bool', required: true, label: 'Décision' },
    note: { type: 'text', nullable: true, max: 500, label: 'Note' },
  }, req.body || {});
  const sw = q.get('SELECT * FROM swap_requests WHERE id = ?', id);
  if (!sw) throw new HttpError(404, 'Demande introuvable');
  if (!['acceptee', 'en_attente'].includes(sw.status)) throw new HttpError(409, 'Demande déjà traitée');
  if (body.approve && sw.status !== 'acceptee') throw new HttpError(409, "Le/la collègue n'a pas encore accepté l'échange");
  const now = nowIso();
  q.tx(() => {
    if (body.approve) {
      // Échange des postes des deux agents sur chacune des dates concernées
      const swapDay = (date) => {
        const a = q.get('SELECT shift_code FROM schedule WHERE user_id = ? AND date = ?', sw.requester_id, date);
        const b = q.get('SELECT shift_code FROM schedule WHERE user_id = ? AND date = ?', sw.target_user_id, date);
        const set = (uid, code) => {
          if (code) q.run(`INSERT INTO schedule (user_id, date, shift_code, note, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(user_id, date) DO UPDATE SET shift_code = excluded.shift_code, note = excluded.note, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
          uid, date, code, `Échange n°${id}`, req.user.id, now);
          else q.run('DELETE FROM schedule WHERE user_id = ? AND date = ?', uid, date);
        };
        set(sw.requester_id, b?.shift_code || null);
        set(sw.target_user_id, a?.shift_code || null);
      };
      swapDay(sw.requester_date);
      if (sw.target_date !== sw.requester_date) swapDay(sw.target_date);
    }
    q.run('UPDATE swap_requests SET status = ?, decided_by = ?, decided_at = ?, decision_note = ? WHERE id = ?',
      body.approve ? 'validee' : 'refusee', req.user.id, now, body.note, id);
  });
  audit(req, body.approve ? 'approve' : 'reject', 'swap_request', id);
  broadcast('swap', { id }, { userIds: [sw.requester_id, sw.target_user_id] });
  if (body.approve) broadcast('schedule', {});
  notify([sw.requester_id, sw.target_user_id], 'swap', {
    title: body.approve ? 'Échange validé' : "Échange refusé par l'encadrement",
    body: body.approve ? `Votre planning est mis à jour (${frDay(sw.requester_date)}${sw.target_date !== sw.requester_date ? ` ↔ ${frDay(sw.target_date)}` : ''})` : `Échange du ${frDay(sw.requester_date)}${body.note ? ` : ${body.note.slice(0, 100)}` : ''}`,
    url: SWAP_URL,
    tag: `swap-${id}`,
  }, { ttl: 72 * 3600 });
  res.json(q.get(`${SWAP_SELECT} WHERE sw.id = ?`, id));
});

router.post('/swaps/:id/cancel', (req, res) => {
  const id = idParam(req.params.id);
  const sw = q.get('SELECT * FROM swap_requests WHERE id = ?', id);
  if (!sw) throw new HttpError(404, 'Demande introuvable');
  if (sw.requester_id !== req.user.id) throw new HttpError(403, 'Seul le demandeur peut annuler');
  if (!['en_attente', 'acceptee'].includes(sw.status)) throw new HttpError(409, 'Demande déjà traitée');
  q.run("UPDATE swap_requests SET status = 'annulee' WHERE id = ?", id);
  audit(req, 'cancel', 'swap_request', id);
  broadcast('swap', { id }, { userIds: [sw.target_user_id] });
  notify([sw.target_user_id], 'swap', {
    title: "Demande d'échange annulée",
    body: `${firstName(req.user.id)} a annulé sa demande (${frDay(sw.requester_date)})`,
    url: SWAP_URL,
    tag: `swap-${id}`,
  }, { ttl: 24 * 3600 });
  res.json({ ok: true });
});

export default router;
