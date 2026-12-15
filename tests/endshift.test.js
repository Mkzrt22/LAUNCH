// Fin de poste : détection du poste, check-list « Avant de partir » et rappel push.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { startServer } from './harness.js';

let srv;
let lib;
let util;
let q;
let asUser;
// Jour de référence : le planning de démonstration en est vidé autour de cette date
const D = '2030-03-13';

const at = (date, time) => new Date(util.localToIso(date, time));
function plan(rows) {
  q.run('DELETE FROM schedule WHERE date BETWEEN ? AND ?', util.addDays(D, -3), util.addDays(D, 3));
  for (const [date, code] of rows) {
    q.run("INSERT INTO schedule (user_id, date, shift_code, updated_at) VALUES (?, ?, ?, '2030-01-01T00:00:00Z')", asUser.id, date, code);
  }
}

before(async () => {
  srv = await startServer();
  lib = await import('../server/lib/endshift.js');
  util = await import('../server/lib/util.js');
  q = srv.db.q;
  asUser = q.get("SELECT id, sector_id FROM users WHERE username = 'demo.as'");
});
after(async () => { await srv.stop(); });

describe('Poste en cours', () => {
  test('créneaux de soins couverts par chaque poste (au moins une heure en commun)', () => {
    const defs = Object.fromEntries(srv.db.getSettings().shifts.map((s) => [s.code, s]));
    assert.deepEqual(lib.slotsForShift(defs.M), ['matin', 'midi']);
    assert.deepEqual(lib.slotsForShift(defs.S), ['apres_midi', 'soir']);
    assert.deepEqual(lib.slotsForShift(defs.N), ['nuit']);
    assert.deepEqual(lib.slotsForShift(defs.J), ['matin', 'midi', 'apres_midi']);
    assert.deepEqual(lib.slotsForShift(null), []);
    assert.deepEqual(lib.slotsForShift(defs.R), [], 'un repos n\'a pas d\'horaires');
  });

  test('sans planning : horaires de l\'établissement, le poste qui se termine le premier', () => {
    plan([]);
    let s = lib.shiftOf(asUser.id, at(D, '10:00'));
    assert.equal(s.code, 'M');
    assert.equal(s.scheduled, false);
    assert.equal(s.minutes_left, 255);
    s = lib.shiftOf(asUser.id, at(D, '14:00'));
    assert.equal(s.code, 'M', 'chevauchement matin / soir : le matin finit à 14 h 15');
    assert.equal(s.minutes_left, 15);
    s = lib.shiftOf(asUser.id, at(D, '03:00'));
    assert.equal(s.code, 'N');
    assert.equal(s.date, util.addDays(D, -1), 'la nuit commencée la veille');
    assert.equal(s.minutes_left, 240);
    assert.equal(lib.shiftOf(asUser.id, at(D, '21:10')).code, 'S');
  });

  test('planning : du début (1 h avant) à 2 h après la fin, puis plus de poste', () => {
    plan([[D, 'M']]);
    let s = lib.shiftOf(asUser.id, at(D, '05:50'));
    assert.equal(s.code, 'M');
    assert.equal(s.scheduled, true);
    assert.equal(s.minutes_left, 505);
    assert.equal(lib.shiftOf(asUser.id, at(D, '13:45')).minutes_left, 30);
    s = lib.shiftOf(asUser.id, at(D, '16:00'));
    assert.equal(s.code, 'M');
    assert.equal(s.minutes_left, -105, 'terminé depuis 1 h 45');
    assert.equal(lib.shiftOf(asUser.id, at(D, '16:30')), null, 'poste terminé : pas de poste théorique du soir');
    assert.equal(lib.shiftOf(asUser.id, at(D, '20:00')), null);
  });

  test('nuit à cheval sur minuit, repos et formation', () => {
    plan([[util.addDays(D, -1), 'N'], [D, 'R']]);
    let s = lib.shiftOf(asUser.id, at(D, '06:30'));
    assert.equal(s.code, 'N');
    assert.equal(s.date, util.addDays(D, -1));
    assert.equal(s.minutes_left, 30);
    assert.equal(lib.shiftOf(asUser.id, at(D, '10:00')), null, 'jour de repos');

    plan([[util.addDays(D, -1), 'N'], [D, 'N']]);
    assert.equal(lib.shiftOf(asUser.id, at(D, '06:30')).date, util.addDays(D, -1));
    s = lib.shiftOf(asUser.id, at(D, '20:30'));
    assert.equal(s.date, D, 'la nuit suivante commence dans 30 min');
    assert.equal(s.minutes_left, 630);
    assert.equal(lib.shiftOf(asUser.id, at(D, '14:00')), null);

    plan([[D, 'F']]);
    assert.equal(lib.shiftOf(asUser.id, at(D, '10:00')), null, 'formation : pas de fin de poste de soins');
  });

  test('poste choisi par l\'agent : occurrence en cours, sinon la plus proche', () => {
    let s = lib.shiftByCode('S', at(D, '10:00'));
    assert.equal(s.date, D);
    assert.equal(s.minutes_left, 675);
    s = lib.shiftByCode('M', at(D, '15:00'));
    assert.equal(s.date, D);
    assert.equal(s.minutes_left, -45);
    s = lib.shiftByCode('N', at(D, '02:00'));
    assert.equal(s.date, util.addDays(D, -1));
    assert.equal(lib.shiftByCode('R', at(D, '10:00')), null);
    assert.equal(lib.shiftByCode('XX', at(D, '10:00')), null);
  });
});

describe('Check-list « Avant de partir »', () => {
  const user = () => ({ id: asUser.id });
  let nutrition;
  before(async () => { nutrition = await import('../server/lib/nutrition.js'); });

  test('soins du poste : non validés, triés depuis le début du poste', () => {
    plan([[D, 'M']]);
    const now = at(D, '13:30');
    const c = lib.endOfShift(user(), { now });
    assert.equal(c.shift.code, 'M');
    assert.deepEqual(c.slots, ['matin', 'midi']);
    assert.equal(c.care_date, D);
    assert.ok(c.care.planned > 0, 'des soins sont planifiés le matin et le midi');
    assert.equal(c.care.done, 0);
    assert.equal(c.care.pending, c.care.planned);
    assert.equal(c.care.residents.reduce((n, x) => n + x.tasks.length, 0), c.care.pending);
    // Minutes écoulées depuis le début du poste (6 h 45) ; sans heure : à la fin
    const since = (t) => (t.time ? (Number(t.time.slice(0, 2)) * 60 + Number(t.time.slice(3)) - 405 + 1440) % 1440 : 1440);
    for (const x of c.care.residents) {
      for (const t of x.tasks) assert.ok(['matin', 'midi'].includes(t.slot));
      const order = x.tasks.map(since);
      assert.deepEqual(order, [...order].sort((a, b) => a - b), `ordre chronologique (${x.resident.last_name})`);
    }
    // Un soin validé disparaît de la liste
    const first = c.care.residents[0].tasks[0];
    q.run("INSERT INTO care_logs (task_id, resident_id, date, status, user_id, done_at) VALUES (?, ?, ?, 'fait', ?, ?)",
      first.id, c.care.residents[0].resident.id, D, asUser.id, now.toISOString());
    const c2 = lib.endOfShift(user(), { now });
    assert.equal(c2.care.done, 1);
    assert.equal(c2.care.pending, c.care.pending - 1);
    assert.ok(!c2.care.residents.some((x) => x.tasks.some((t) => t.id === first.id)));
    assert.equal(c2.remaining, Object.values(c2.counts).reduce((s, n) => s + n, 0));
    assert.equal(c2.counts.care, c2.care.pending);
  });

  test('la nuit : soins de la nuit commencée la veille, pas de repas à tracer', () => {
    plan([[util.addDays(D, -1), 'N']]);
    const c = lib.endOfShift(user(), { now: at(D, '06:30') });
    assert.deepEqual(c.slots, ['nuit']);
    assert.equal(c.care_date, util.addDays(D, -1));
    assert.deepEqual(c.meals.keys, []);
    assert.equal(c.hydration.expected_pct, 0);
    assert.deepEqual(c.hydration.residents, []);
  });

  test('hydratation : seuls les résidents très en retard sur l\'objectif, à partir de 11 h', () => {
    const morning = lib.endOfShift(user(), { now: at(D, '10:00'), shiftCode: 'M' });
    assert.equal(morning.hydration.expected_pct, 23);
    assert.deepEqual(morning.hydration.residents, [], 'trop tôt pour juger');
    const c = lib.endOfShift(user(), { now: at(D, '16:00'), shiftCode: 'S' });
    assert.equal(c.hydration.expected_pct, 69);
    assert.ok(c.hydration.residents.length > 0, 'aucune boisson tracée ce jour-là');
    const x = c.hydration.residents[0];
    assert.equal(x.expected, Math.round(x.target * (16 * 60 - 7 * 60) / (13 * 60)));
    q.run("INSERT INTO observations (resident_id, type, value, measured_at, date, user_id, created_at) VALUES (?, 'hydratation', ?, ?, ?, ?, ?)",
      x.resident.id, x.target / 2, at(D, '15:00').toISOString(), D, asUser.id, at(D, '15:00').toISOString());
    const c2 = lib.endOfShift(user(), { now: at(D, '16:00'), shiftCode: 'S' });
    assert.ok(!c2.hydration.residents.some((y) => y.resident.id === x.resident.id), 'la moitié de l\'objectif suffit à 16 h');
    assert.equal(c2.hydration.residents.length, c.hydration.residents.length - 1);
  });

  test('repas à tracer : seulement les résidents en suivi nutritionnel, repas commencés', () => {
    const early = lib.endOfShift(user(), { now: at(D, '11:00'), shiftCode: 'M' });
    assert.deepEqual(early.meals.keys, ['petit_dejeuner'], 'le déjeuner n\'a pas commencé');
    // Un résident en suivi : bilan récent concluant à une dénutrition (pesée hebdomadaire)
    const none = lib.endOfShift(user(), { now: at(D, '13:30'), shiftCode: 'M' });
    const followedRes = q.get("SELECT id FROM residents WHERE archived = 0 AND status = 'present' ORDER BY id DESC LIMIT 1");
    q.run("INSERT INTO nutrition_assessments (resident_id, assessed_at, conclusion, measures, created_by, created_at) VALUES (?, ?, 'denutrition', '[]', ?, ?)",
      followedRes.id, util.addDays(D, -10), asUser.id, at(util.addDays(D, -10), '10:00').toISOString());
    const c = lib.endOfShift(user(), { now: at(D, '13:30'), shiftCode: 'M' });
    assert.deepEqual(c.meals.keys, ['petit_dejeuner', 'dejeuner']);
    assert.equal(c.meals.residents.length, none.meals.residents.length + 1);
    assert.deepEqual(c.meals.residents.find((x) => x.resident.id === followedRes.id)?.meals, ['petit_dejeuner', 'dejeuner']);
    const followed = nutrition.nutritionOverview({ today: D }).residents.filter((x) => x.weighing.frequency === 'hebdomadaire' || x.screening !== 'rien');
    for (const x of c.meals.residents) assert.ok(followed.some((f) => f.resident.id === x.resident.id), 'résident en suivi');
    assert.ok(c.meals.residents.length <= followed.length);
    // Petit-déjeuner tracé : il ne reste que le déjeuner
    const r = { id: followedRes.id };
    q.run("INSERT INTO observations (resident_id, type, value, text_value, measured_at, date, user_id, created_at) VALUES (?, 'repas', 3, 'petit_dejeuner', ?, ?, ?, ?)",
      r.id, at(D, '08:30').toISOString(), D, asUser.id, at(D, '08:30').toISOString());
    const c2 = lib.endOfShift(user(), { now: at(D, '13:30'), shiftCode: 'M' });
    assert.deepEqual(c2.meals.residents.find((x) => x.resident.id === r.id).meals, ['dejeuner']);
    assert.equal(c2.counts.meals, c.counts.meals - 1);
  });

  test('transmissions écrites pendant le poste', () => {
    const prev = lib.endOfShift(user(), { now: at(D, '13:30'), shiftCode: 'M' });
    q.run("INSERT INTO transmissions (user_id, category, target, data, created_at) VALUES (?, 'general', 'Test', 'RAS', ?)", asUser.id, at(D, '09:00').toISOString());
    q.run("INSERT INTO transmissions (user_id, category, target, data, created_at) VALUES (?, 'general', 'Veille', 'RAS', ?)", asUser.id, at(util.addDays(D, -1), '20:00').toISOString());
    const c = lib.endOfShift(user(), { now: at(D, '13:30'), shiftCode: 'M' });
    assert.equal(c.transmissions.mine, prev.transmissions.mine + 1, 'seulement celles du poste');
  });

  test('rendez-vous à préparer dans les 24 h (transport ou préparation)', async () => {
    const ide = await srv.as('demo.ide');
    const resident = q.get("SELECT id FROM residents WHERE archived = 0 AND status = 'present' ORDER BY id LIMIT 1");
    const next = util.addDays(D, 1);
    const amb = await ide.post('/api/agenda', { resident_id: resident.id, kind: 'consultation', title: 'Cardiologie', date: next, time: '10:00', transport: 'ambulance' });
    assert.equal(amb.status, 201, JSON.stringify(amb.data));
    const plain = await ide.post('/api/agenda', { resident_id: resident.id, kind: 'visite', title: 'Visite', date: next, time: '11:00' });
    assert.equal(plain.status, 201, JSON.stringify(plain.data));
    const c = lib.endOfShift(user(), { now: at(D, '13:30'), shiftCode: 'M' });
    const ids = c.appointments.map((a) => a.id);
    assert.ok(ids.includes(amb.data.id), 'demain 10 h, en ambulance');
    assert.ok(!ids.includes(plain.data.id), 'rien à préparer');
    assert.equal(c.appointments.find((a) => a.id === amb.data.id).starts_at, util.localToIso(next, '10:00'));
    const tooEarly = lib.endOfShift(user(), { now: at(D, '09:00'), shiftCode: 'M' });
    assert.ok(!tooEarly.appointments.some((a) => a.id === amb.data.id), 'au-delà de 24 h');
  });

  test('filtre par secteur et alertes en attente', () => {
    const all = lib.endOfShift(user(), { now: at(D, '13:30'), shiftCode: 'M' });
    const active = q.get("SELECT COUNT(*) n FROM alerts WHERE status = 'active'").n;
    assert.equal(all.alerts.count, active);
    assert.ok(all.alerts.list.length <= 10);
    const sector = asUser.sector_id;
    assert.ok(sector);
    const mine = lib.endOfShift(user(), { now: at(D, '13:30'), shiftCode: 'M', sector });
    assert.equal(mine.sector, sector);
    const sectorOf = (id) => q.get('SELECT sector_id FROM residents WHERE id = ?', id).sector_id;
    assert.ok(mine.care.residents.length > 0);
    for (const x of mine.care.residents) assert.equal(sectorOf(x.resident.id), sector);
    for (const x of mine.meals.residents) assert.equal(sectorOf(x.resident.id), sector);
    for (const a of mine.alerts.list) if (a.resident_id) assert.equal(sectorOf(a.resident_id), sector);
    assert.ok(mine.care.planned < all.care.planned);
  });

  test('résumé de notification : des nombres, aucune donnée de santé', () => {
    assert.equal(lib.endOfShiftSummary({ care: 3, alerts: 1, restraints: 0, hydration: 2, meals: 1 }),
      '3 soins non validés · 1 alerte à prendre en compte · 2 hydratations en retard · 1 repas à tracer');
    assert.equal(lib.endOfShiftSummary({ care: 0, alerts: 0, restraints: 1, hydration: 0, meals: 0 }), '1 surveillance de contention en retard');
    assert.equal(lib.endOfShiftSummary({}), '');
  });
});

describe('API /api/end-of-shift', () => {
  test('réservée aux utilisateurs connectés', async () => {
    const anon = srv.client();
    assert.equal((await anon.get('/api/end-of-shift')).status, 401);
  });

  test('check-list du poste, poste choisi et secteur', async () => {
    const c = await srv.as('demo.as');
    const r = await c.get('/api/end-of-shift');
    assert.equal(r.status, 200);
    for (const k of ['shift', 'shifts', 'slots', 'care', 'alerts', 'restraints', 'hydration', 'meals', 'weighing', 'transmissions', 'appointments', 'counts', 'remaining']) {
      assert.ok(k in r.data, k);
    }
    assert.deepEqual(r.data.shifts.map((s) => s.code), ['M', 'S', 'N', 'J'], 'postes de travail seulement');
    const m = await c.get(`/api/end-of-shift?shift=M&sector=${asUser.sector_id}`);
    assert.equal(m.status, 200);
    assert.equal(m.data.shift.code, 'M');
    assert.equal(m.data.shift.chosen, true);
    assert.deepEqual(m.data.slots, ['matin', 'midi']);
    assert.equal(m.data.sector, asUser.sector_id);
    assert.equal((await c.get('/api/end-of-shift?shift=R')).status, 400, 'repos');
    assert.equal((await c.get('/api/end-of-shift?shift=ZZ')).status, 400);
    assert.equal((await c.get('/api/end-of-shift?sector=abc')).status, 400);
  });

  test('le tableau de bord indique le poste en cours', async () => {
    const c = await srv.as('demo.as');
    const r = await c.get('/api/dashboard');
    assert.equal(r.status, 200);
    assert.ok('shift' in r.data);
  });
});

describe('Rappel de fin de poste', () => {
  let notifyLib;
  const sent = [];

  before(async () => {
    notifyLib = await import('../server/lib/notify.js');
    notifyLib.setPushTransport(async (sub, payload, vapid, opts) => {
      sent.push({ endpoint: sub.endpoint, msg: JSON.parse(payload), opts });
      return { ok: true, status: 201, gone: false };
    });
    const c = await srv.as('demo.as');
    const ua = crypto.createECDH('prime256v1'); ua.generateKeys();
    const s = await c.post('/api/push/subscriptions', {
      endpoint: `https://fcm.googleapis.com/fcm/send/fin-${crypto.randomBytes(4).toString('hex')}`,
      keys: { p256dh: ua.getPublicKey().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') },
    });
    assert.equal(s.status, 201);
  });
  after(() => notifyLib.setPushTransport(null));

  test('30 minutes avant la fin, une seule fois, sans nom de résident', async () => {
    plan([[D, 'M']]);
    q.run('DELETE FROM shift_reminders');
    sent.length = 0;
    assert.equal(lib.endOfShiftReminders(at(D, '13:40')), 0, 'trop tôt (35 min)');
    assert.equal(lib.endOfShiftReminders(at(D, '13:50')), 1);
    assert.equal(lib.endOfShiftReminders(at(D, '13:55')), 0, 'déjà envoyé');
    await notifyLib.flushNotifications();
    assert.equal(sent.length, 1);
    const { msg, opts } = sent[0];
    assert.equal(msg.title, 'Fin de poste à 14 h 15');
    assert.match(msg.body, /^Avant de partir : \d+ /);
    assert.equal(msg.url, '/#/fin-de-poste');
    assert.equal(msg.tag, 'fin-de-poste');
    assert.equal(msg.category, 'end_of_shift');
    assert.equal(opts.ttl, 3600);
    const names = q.all('SELECT last_name FROM residents').map((r) => r.last_name);
    assert.ok(!names.some((n) => msg.body.includes(n)), 'aucun nom sur l\'écran verrouillé');
  });

  test('poste de nuit : rappel le matin, heure sans minutes', async () => {
    plan([[util.addDays(D, -1), 'N'], [D, 'R']]);
    q.run('DELETE FROM shift_reminders');
    sent.length = 0;
    assert.equal(lib.endOfShiftReminders(at(D, '06:40')), 1);
    await notifyLib.flushNotifications();
    assert.equal(sent[0]?.msg.title, 'Fin de poste à 7 h');
  });

  test('rien à vérifier : pas de rappel ; repos : pas de rappel', async () => {
    plan([[D, 'S']]);
    q.run('DELETE FROM shift_reminders');
    sent.length = 0;
    const calls = [];
    const checklist = (u, o) => { calls.push(o); return { remaining: 0, counts: {} }; };
    assert.equal(lib.endOfShiftReminders(at(D, '20:50'), { checklist }), 0);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].sector, asUser.sector_id, 'secteur de l\'agent');
    assert.equal(lib.endOfShiftReminders(at(D, '20:55'), { checklist }), 0);
    assert.equal(calls.length, 1, 'évalué une seule fois par poste');
    plan([[D, 'R']]);
    q.run('DELETE FROM shift_reminders');
    assert.equal(lib.endOfShiftReminders(at(D, '13:50')), 0);
    await notifyLib.flushNotifications();
    assert.equal(sent.length, 0);
  });

  test('préférence désactivée : pas de notification', async () => {
    const c = await srv.as('demo.as');
    const cfg = await c.get('/api/push/config');
    assert.equal(cfg.data.prefs.categories.end_of_shift, true, 'activé par défaut pour les soignants');
    assert.equal((await c.put('/api/push/prefs', { categories: { end_of_shift: false } })).status, 200);
    plan([[D, 'M']]);
    q.run('DELETE FROM shift_reminders');
    sent.length = 0;
    lib.endOfShiftReminders(at(D, '13:50'));
    await notifyLib.flushNotifications();
    assert.equal(sent.length, 0);
    await c.put('/api/push/prefs', { categories: { end_of_shift: true } });
  });

  test('le planificateur inclut le rappel de fin de poste', async () => {
    const { tick } = await import('../server/lib/scheduler.js');
    const out = tick();
    assert.ok('fin de poste' in out);
  });
});
