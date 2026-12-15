// Abonnement au planning (iCalendar) : lien secret, contenu du flux, révocation et format RFC 5545.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { startServer } from './harness.js';
import { icsEscape, icsFold, shiftCalendar } from '../server/lib/ical.js';

/** Déplie les lignes (RFC 5545 § 3.1) et renvoie les évènements sous forme d'objets */
function parseIcs(text) {
  const lines = text.replace(/\r\n[ \t]/g, '').split('\r\n').filter(Boolean);
  const events = [];
  let cur = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') cur = {};
    else if (line === 'END:VEVENT') { events.push(cur); cur = null; } else if (cur) {
      const i = line.indexOf(':');
      cur[line.slice(0, i)] = line.slice(i + 1);
    }
  }
  return { lines, events };
}

describe('Agenda personnel (iCalendar)', () => {
  let srv;
  let q;
  before(async () => { srv = await startServer(); q = srv.db.q; });
  after(async () => { await srv.stop(); });

  const feed = (path) => fetch(srv.base + path);

  test('connexion requise pour gérer le lien', async () => {
    const anon = srv.client();
    assert.equal((await anon.get('/api/calendar/token')).status, 401);
    assert.equal((await anon.post('/api/calendar/token', {})).status, 401);
  });

  test('création, contenu du flux, empreinte seule en base et dernière utilisation', async () => {
    const c = await srv.as('l.petit');
    const user = q.get("SELECT id FROM users WHERE username = 'l.petit'");
    assert.deepEqual((await c.get('/api/calendar/token')).data, { active: false });

    const created = await c.post('/api/calendar/token', {});
    assert.equal(created.status, 201);
    const { token, path } = created.data;
    assert.match(token, /^[A-Za-z0-9_-]{32}$/);
    assert.equal(path, `/ical/${token}.ics`);

    const stored = q.get('SELECT token_hash, last_used_at FROM calendar_tokens WHERE user_id = ?', user.id);
    assert.equal(stored.token_hash, crypto.createHash('sha256').update(token).digest('hex'), 'seule l\'empreinte est conservée');
    assert.equal(stored.last_used_at, null);
    assert.ok(q.get("SELECT 1 AS x FROM audit_log WHERE action = 'create' AND entity = 'calendar' AND user_id = ?", user.id), 'création journalisée');

    const res = await feed(path);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /^text\/calendar/);
    assert.match(res.headers.get('cache-control'), /private/);
    assert.equal(res.headers.get('x-robots-tag'), 'noindex');
    const text = await res.text();
    assert.ok(text.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'));
    assert.ok(text.endsWith('END:VCALENDAR\r\n'));
    assert.equal(text.replace(/\r\n/g, '').includes('\n'), false, 'fins de ligne CRLF uniquement');
    for (const line of text.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, `ligne trop longue : ${line}`);

    // Mêmes postes que le planning (hors repos), postes de nuit terminés le lendemain matin
    const { events } = parseIcs(text);
    const from = new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10);
    const expected = q.get(
      `SELECT COUNT(*) AS n FROM schedule WHERE user_id = ? AND date >= ? AND shift_code NOT IN ('R')`, user.id, from,
    ).n;
    assert.ok(expected > 0);
    assert.equal(events.length, expected);
    const night = events.find((e) => e.SUMMARY === 'Nuit (N)');
    assert.ok(night, 'un poste de nuit');
    const date = night.UID.match(/^poste-\d+-(\d{4}-\d{2}-\d{2})@aidesoin$/)[1];
    assert.equal(night.UID, `poste-${user.id}-${date}@aidesoin`);
    assert.equal(night.DTSTART.slice(0, 8), date.replace(/-/g, ''));
    const next = new Date(`${date}T12:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    assert.equal(night.DTEND.slice(0, 8), next.toISOString().slice(0, 10).replace(/-/g, ''), 'fin le lendemain');
    assert.match(night.DTEND, /^\d{8}T0[56]0000Z$/, '07:00 heure de Paris');

    // Aucune donnée de résident ni d'un(e) collègue
    for (const r of q.all('SELECT last_name FROM residents')) assert.equal(text.includes(r.last_name), false, `résident ${r.last_name}`);
    for (const u of q.all("SELECT last_name FROM users WHERE username <> 'l.petit'")) assert.equal(text.includes(`Postes de ${u.last_name}`), false);
    assert.ok(text.includes('Laura Petit'));

    const st = (await c.get('/api/calendar/token')).data;
    assert.equal(st.active, true);
    assert.ok(st.last_used_at, 'dernière utilisation enregistrée');
    assert.equal(st.token, undefined, 'le lien n\'est plus jamais réaffiché');
  });

  test('absences et formations en journée entière, sans les repos', async () => {
    const c = await srv.as('f.diallo');
    const { data } = await c.post('/api/calendar/token', {});
    const { events } = parseIcs(await (await feed(data.path)).text());
    const leave = events.find((e) => e.CATEGORIES === 'Absence');
    assert.ok(leave, 'congés de démonstration');
    assert.ok(leave['DTSTART;VALUE=DATE'] && leave['DTEND;VALUE=DATE']);
    assert.equal(leave.TRANSP, 'TRANSPARENT');
    assert.equal(leave.LOCATION, undefined, 'pas de lieu pour une absence');
    assert.ok(!events.some((e) => /^Repos/.test(e.SUMMARY)));
  });

  test('nouveau lien : l\'ancien cesse de fonctionner ; désactivation', async () => {
    const c = await srv.as('demo.as');
    const first = (await c.post('/api/calendar/token', {})).data;
    assert.equal((await feed(first.path)).status, 200);
    const second = (await c.post('/api/calendar/token', {})).data;
    assert.notEqual(second.token, first.token);
    assert.equal((await feed(first.path)).status, 404, 'ancien lien révoqué');
    assert.equal((await feed(second.path)).status, 200);

    const off = await c.del('/api/calendar/token');
    assert.equal(off.status, 200);
    assert.deepEqual(off.data, { active: false });
    assert.equal((await feed(second.path)).status, 404);
    assert.equal((await feed(second.path.replace(/\.ics$/, ''))).status, 404, 'page d\'abonnement désactivée aussi');
  });

  test('page d\'abonnement ouverte depuis le QR code', async () => {
    const c = await srv.as('t.garnier');
    const { data } = await c.post('/api/calendar/token', {});
    const res = await feed(`/ical/${data.token}`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /^text\/html/);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const html = await res.text();
    assert.ok(html.includes(`href="webcal://${srv.base.replace(/^http:\/\//, '')}/ical/${data.token}.ics"`), 'abonnement webcal');
    assert.ok(html.includes(`calendar.google.com/calendar/r?cid=${encodeURIComponent(`webcal://${srv.base.replace(/^http:\/\//, '')}/ical/${data.token}.ics`)}`));
    assert.ok(!html.includes('Garnier'), 'aucun nom affiché');
    assert.ok(!/<script|style=/.test(html), 'compatible avec la politique de sécurité du contenu');

    const bad = await feed(`/ical/${'B'.repeat(32)}`);
    assert.equal(bad.status, 404);
    assert.match(await bad.text(), /Lien d'agenda invalide/);
  });

  test('compte désactivé, liens invalides', async () => {
    const c = await srv.as('n.benali');
    const { data } = await c.post('/api/calendar/token', {});
    q.run("UPDATE users SET active = 0 WHERE username = 'n.benali'");
    assert.equal((await feed(data.path)).status, 404, 'compte désactivé');
    q.run("UPDATE users SET active = 1 WHERE username = 'n.benali'");
    assert.equal((await feed(data.path)).status, 200);

    for (const bad of [`/ical/${'A'.repeat(32)}.ics`, '/ical/court.ics', '/ical/court', `/ical/${data.token}.txt`, `/ical/${data.token.slice(0, -1)}%2F.ics`]) {
      assert.equal((await feed(bad)).status, 404, bad);
    }
  });

  test('échappement, pliage UTF-8 et heures d\'été / d\'hiver', () => {
    assert.equal(icsEscape('a;b,c\\d\ne'), 'a\\;b\\,c\\\\d\\ne');
    const long = `DESCRIPTION:${'é'.repeat(120)}`;
    const folded = icsFold(long);
    for (const line of folded.split('\r\n')) {
      assert.ok(Buffer.byteLength(line) <= 75);
      assert.ok(!line.includes('�'), 'aucun caractère coupé');
    }
    assert.equal(folded.replace(/\r\n /g, ''), long);

    const settings = { establishment: { name: 'EHPAD' }, shifts: [{ code: 'N', label: 'Nuit', kind: 'travail', start: '21:00', end: '07:00' }] };
    const cal = shiftCalendar({
      user: { id: 1, first_name: 'A', last_name: 'B' }, settings,
      shifts: [{ date: '2026-03-28', shift_code: 'N' }, { date: '2026-10-24', shift_code: 'N' }],
    });
    const { events } = parseIcs(cal);
    assert.deepEqual(events.map((e) => [e.DTSTART, e.DTEND]), [
      ['20260328T200000Z', '20260329T050000Z'], // passage à l'heure d'été : nuit de 9 h
      ['20261024T190000Z', '20261025T060000Z'], // retour à l'heure d'hiver : nuit de 11 h
    ]);
  });
});
