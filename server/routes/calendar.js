// Planning personnel dans l'agenda du téléphone : lien d'abonnement iCalendar à jeton secret.
import { Router } from 'express';
import { q, getSettings } from '../db/index.js';
import { audit } from '../lib/audit.js';
import { HttpError, nowIso, localDate, addDays } from '../lib/util.js';
import { shiftCalendar, newCalendarToken, hashCalendarToken } from '../lib/ical.js';

const router = Router();

const status = (userId) => {
  const row = q.get('SELECT created_at, last_used_at FROM calendar_tokens WHERE user_id = ?', userId);
  return row ? { active: true, created_at: row.created_at, last_used_at: row.last_used_at } : { active: false };
};

router.get('/token', (req, res) => res.json(status(req.user.id)));

/** Crée (ou remplace) le lien : l'ancien lien cesse aussitôt de fonctionner */
router.post('/token', (req, res) => {
  const token = newCalendarToken();
  const now = nowIso();
  q.run(
    `INSERT INTO calendar_tokens (user_id, token_hash, created_at) VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET token_hash = excluded.token_hash, created_at = excluded.created_at, last_used_at = NULL`,
    req.user.id, hashCalendarToken(token), now,
  );
  audit(req, 'create', 'calendar', req.user.id);
  res.status(201).json({ ...status(req.user.id), token, path: `/ical/${token}.ics` });
});

router.delete('/token', (req, res) => {
  const r = q.run('DELETE FROM calendar_tokens WHERE user_id = ?', req.user.id);
  if (r.changes) audit(req, 'delete', 'calendar', req.user.id);
  res.json({ active: false });
});

export default router;

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * Page d'abonnement /ical/<jeton> (sans extension), ouverte en scannant le QR code affiché sur ordinateur :
 * propose l'abonnement à l'agenda du téléphone plutôt qu'un simple import ponctuel du fichier.
 */
function landingPage(req, res, token) {
  const s = getSettings();
  const est = esc(s.establishment?.name || s.app_name || 'AideSoin');
  let body;
  if (token) {
    const feed = `${req.protocol}://${req.get('host')}/ical/${token}.ics`;
    const webcal = feed.replace(/^https?:/, 'webcal:');
    body = `<h1>Mon planning dans l'agenda du téléphone</h1>
      <p class="muted">${est}</p>
      <a class="btn btn-primary btn-lg btn-block" href="${esc(webcal)}">iPhone, iPad ou Mac : s'abonner</a>
      <a class="btn btn-lg btn-block" href="https://calendar.google.com/calendar/r?cid=${esc(encodeURIComponent(webcal))}" rel="noopener noreferrer">Android : Google Agenda</a>
      <div class="field"><label for="u">Autre application d'agenda : copiez ce lien</label>
      <input class="input calendar-url" id="u" readonly value="${esc(feed)}"></div>
      <p class="tiny muted">Ce lien est personnel : il donne accès à vos horaires seulement (ni résident, ni collègue). Vous pouvez le désactiver à tout moment depuis « Mon profil » dans AideSoin.</p>`;
  } else {
    res.status(404);
    body = `<h1>Lien d'agenda invalide</h1>
      <p>Ce lien a été désactivé ou remplacé. Créez un nouveau lien depuis « Mon profil » dans AideSoin.</p>`;
  }
  res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }).type('html').send(`<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><meta name="theme-color" content="#1f7a68">
<link rel="icon" href="/icons/icon.svg" type="image/svg+xml"><link rel="stylesheet" href="/css/app.css"><link rel="stylesheet" href="/css/pages-v2.css">
<title>Planning — agenda du téléphone</title></head>
<body><main class="ical-landing"><section class="card"><div class="card-body stack">
<img class="ical-logo" src="/icons/icon.svg" alt="" width="56" height="56">
${body}
</div></section></main></body></html>`);
}

/**
 * Flux public /ical/<jeton>.ics, lu par les applications d'agenda (sans cookie de session).
 * Contient uniquement les postes de la personne : ni résident, ni collègue.
 */
export function icalFeed(req, res) {
  const m = /^([A-Za-z0-9_-]{20,64})(\.ics)?$/.exec(req.params.file || '');
  const row = m && q.get(
    `SELECT t.user_id, t.last_used_at, u.id, u.first_name, u.last_name, u.active
     FROM calendar_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = ?`, hashCalendarToken(m[1]),
  );
  const valid = !!(row && row.active);
  if (m && !m[2]) return landingPage(req, res, valid ? m[1] : null);
  if (!valid) throw new HttpError(404, 'Calendrier introuvable');
  const now = new Date();
  if (!row.last_used_at || Date.parse(row.last_used_at) < now.getTime() - 3600 * 1000) {
    q.run('UPDATE calendar_tokens SET last_used_at = ? WHERE user_id = ?', now.toISOString(), row.user_id);
  }
  const today = localDate(now);
  const shifts = q.all(
    `SELECT s.date, s.shift_code, s.note, s.updated_at, sec.name AS sector_name
     FROM schedule s LEFT JOIN users u ON u.id = s.user_id LEFT JOIN sectors sec ON sec.id = COALESCE(s.sector_id, u.sector_id)
     WHERE s.user_id = ? AND s.date BETWEEN ? AND ? ORDER BY s.date`,
    row.user_id, addDays(today, -60), addDays(today, 180),
  );
  res.set({
    'Content-Type': 'text/calendar; charset=utf-8',
    'Content-Disposition': 'inline; filename="planning.ics"',
    'Cache-Control': 'private, max-age=900',
    'X-Robots-Tag': 'noindex',
  });
  res.send(shiftCalendar({ user: row, shifts, settings: getSettings(), now }));
}
