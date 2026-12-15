// Agenda des résidents : API, cohérence des horaires, séries, préparation et rappels automatiques.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { startServer } from './harness.js';

describe('Agenda des résidents', () => {
  let srv;
  let resident; // résident du secteur de demo.as
  let other; // résident d'un autre secteur
  let util;

  before(async () => {
    srv = await startServer();
    util = await import('../server/lib/util.js');
    const { q } = srv.db;
    const as = q.get("SELECT sector_id FROM users WHERE username = 'demo.as'");
    resident = q.get("SELECT id, room, sector_id FROM residents WHERE sector_id = ? AND status = 'present' ORDER BY id LIMIT 1", as.sector_id);
    other = q.get("SELECT id, room, sector_id FROM residents WHERE sector_id != ? AND status = 'present' ORDER BY id LIMIT 1", as.sector_id);
  });
  after(async () => { await srv.stop(); });

  const inDays = (n) => util.addDays(util.localDate(), n);

  test('création : horaires calculés, préparation, rappel', async () => {
    const c = await srv.as('demo.as');
    const date = inDays(3);
    const r = await c.post('/api/agenda', {
      resident_id: resident.id, kind: 'consultation', title: 'Consultation cardiologie', practitioner: 'Dr Morel',
      location: 'Hôpital — cardiologie', date, time: '14:30', departure_time: '13:45', transport: 'vsl', transport_booked: true,
      prep: { dlu: false, carte_vitale: false, a_jeun: false }, remind_minutes: 30,
    });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.equal(r.data.status, 'prevu');
    assert.equal(r.data.starts_at, util.localToIso(date, '14:30'));
    assert.equal(r.data.remind_at, new Date(Date.parse(util.localToIso(date, '13:45')) - 30 * 60000).toISOString());
    assert.deepEqual(r.data.prep, { dlu: false, carte_vitale: false, a_jeun: false });
    assert.equal(r.data.transport_booked, true);
    assert.equal(r.data.resident_room, resident.room);
    assert.equal(r.data.reminders, undefined, 'état interne non exposé');
  });

  test('contrôles de cohérence', async () => {
    const c = await srv.as('demo.as');
    const base = { resident_id: resident.id, kind: 'examen', title: 'Prise de sang', date: inDays(2) };
    const bad = [
      { ...base, time: '08:00', departure_time: '09:00' },
      { ...base, end_date: inDays(1) },
      { ...base, time: '10:00', end_time: '09:00' },
      { ...base, kind: 'inconnu' },
      { ...base, prep: { inconnu: true } },
      { ...base, date: '2026-02-30' },
      { ...base, resident_id: 999999 },
    ];
    for (const b of bad) {
      const r = await c.post('/api/agenda', b);
      assert.ok([400, 404].includes(r.status), `${JSON.stringify(b)} → ${r.status}`);
    }
  });

  test('liste par période et secteur, absences de plusieurs jours', async () => {
    const c = await srv.as('demo.ide');
    const h = await c.post('/api/agenda', {
      resident_id: other.id, kind: 'hospitalisation', title: 'Pose de prothèse de hanche', date: inDays(5), time: '08:00', end_date: inDays(9),
      prep: ['dlu', 'traitement'],
    });
    assert.equal(h.status, 201, JSON.stringify(h.data));
    assert.deepEqual(h.data.prep, { dlu: false, traitement: false });
    // Le séjour apparaît chaque jour jusqu'au retour
    const mid = await c.get(`/api/agenda?from=${inDays(7)}&to=${inDays(7)}`);
    assert.ok(mid.data.some((a) => a.id === h.data.id), 'en cours le 3e jour');
    const after = await c.get(`/api/agenda?from=${inDays(10)}&to=${inDays(12)}`);
    assert.ok(!after.data.some((a) => a.id === h.data.id));
    // Filtre secteur
    const sec = await c.get(`/api/agenda?from=${inDays(0)}&to=${inDays(14)}&sector=${resident.sector_id}`);
    assert.ok(sec.data.length >= 1);
    assert.ok(sec.data.every((a) => a.resident_sector_id === resident.sector_id));
    // Période trop longue
    assert.equal((await c.get(`/api/agenda?from=${inDays(0)}&to=${inDays(200)}`)).status, 400);
  });

  test('série hebdomadaire et annulation des rendez-vous suivants', async () => {
    const c = await srv.as('demo.ide');
    const r = await c.post('/api/agenda', {
      resident_id: resident.id, kind: 'paramedical', title: 'Kinésithérapie', date: inDays(1), time: '10:00',
      repeat: { every: 'week', count: 4 },
    });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.equal(r.data.created, 4);
    const list = (await c.get(`/api/agenda?from=${inDays(0)}&to=${inDays(30)}&resident_id=${resident.id}&kind=paramedical`)).data;
    assert.deepEqual(list.map((a) => a.date), [1, 8, 15, 22].map(inDays));
    const third = list[2];
    const cancel = await c.post(`/api/agenda/${third.id}/cancel`, { reason: 'Fin de la prescription', series: true });
    assert.equal(cancel.status, 200);
    assert.equal(cancel.data.cancelled, 2);
    const rest = (await c.get(`/api/agenda?from=${inDays(0)}&to=${inDays(30)}&resident_id=${resident.id}&kind=paramedical`)).data;
    assert.equal(rest.length, 2);
    const withCancelled = (await c.get(`/api/agenda?from=${inDays(0)}&to=${inDays(30)}&resident_id=${resident.id}&kind=paramedical&include_cancelled=1`)).data;
    assert.equal(withCancelled.filter((a) => a.status === 'annule').length, 2);
    assert.equal((await c.post('/api/agenda', { resident_id: resident.id, kind: 'autre', title: 'x', date: inDays(1), repeat: { every: 'week', count: 99 } })).status, 400);
  });

  test('préparation, réalisation, réouverture, droits de suppression', async () => {
    const as = await srv.as('demo.as');
    const r = await as.post('/api/agenda', { resident_id: resident.id, kind: 'examen', title: 'Radio du thorax', date: inDays(0), time: '23:00', prep: ['dlu', 'ordonnance'] });
    const id = r.data.id;
    const p = await as.post(`/api/agenda/${id}/prep`, { item: 'dlu', done: true });
    assert.equal(p.status, 200);
    assert.deepEqual(p.data.prep, { dlu: true, ordonnance: false });
    assert.equal((await as.post(`/api/agenda/${id}/prep`, { item: 'a_jeun', done: true })).status, 400, 'élément hors préparation');
    const d = await as.post(`/api/agenda/${id}/done`, { outcome: 'Pas de foyer infectieux. Compte rendu remis à l\'IDE.' });
    assert.equal(d.data.status, 'fait');
    assert.equal(d.data.done_by_name, 'Sophie Lefèvre');
    const ro = await as.post(`/api/agenda/${id}/reopen`);
    assert.equal(ro.data.status, 'prevu');
    assert.equal(ro.data.done_by, null);
    assert.equal((await as.del(`/api/agenda/${id}`)).status, 403, "une aide-soignante annule mais ne supprime pas");
    const ide = await srv.as('demo.ide');
    assert.equal((await ide.del(`/api/agenda/${id}`)).status, 200);
    assert.equal((await ide.get(`/api/agenda/${id}`)).status, 404);
  });

  test('modification : les rappels repartent si la date change', async () => {
    const c = await srv.as('demo.ide');
    const { q } = srv.db;
    const r = await c.post('/api/agenda', { resident_id: resident.id, kind: 'consultation', title: 'Ophtalmologie', date: inDays(4), time: '11:00', remind_minutes: 60 });
    q.run(`UPDATE appointments SET reminders = '{"depart":"x"}' WHERE id = ?`, r.data.id);
    const p = await c.patch(`/api/agenda/${r.data.id}`, { time: '15:00', resident_id: other.id });
    assert.equal(p.status, 200, JSON.stringify(p.data));
    assert.equal(p.data.resident_id, resident.id, 'le résident ne change pas');
    assert.equal(p.data.starts_at, util.localToIso(inDays(4), '15:00'));
    assert.equal(p.data.remind_at, util.localToIso(inDays(4), '14:00'));
    assert.equal(q.get('SELECT reminders FROM appointments WHERE id = ?', r.data.id).reminders, '{}');
    assert.equal((await c.patch(`/api/agenda/${r.data.id}`, { departure_time: '16:00' })).status, 400);
  });

  test('tableau de bord, fiche résident, tournée et relève', async () => {
    const c = await srv.as('demo.as');
    const today = util.localDate();
    const r = await c.post('/api/agenda', { resident_id: resident.id, kind: 'bien_etre', title: 'Coiffeur', date: today, time: '23:30' });
    const fasting = await c.post('/api/agenda', { resident_id: resident.id, kind: 'examen', title: 'Bilan sanguin', date: inDays(1), time: '07:30', prep: ['a_jeun'] });
    const dash = await c.get('/api/dashboard');
    assert.ok(dash.data.agenda.today.some((a) => a.id === r.data.id));
    assert.ok(dash.data.agenda.tomorrow_fasting.some((a) => a.id === fasting.data.id));
    const res = await c.get(`/api/residents/${resident.id}`);
    assert.ok(res.data.summary.next_appointments.length >= 1);
    const ho = await c.get(`/api/handover?date=${today}`);
    assert.ok(ho.data.appointments.some((a) => a.id === r.data.id));
    assert.ok(ho.data.tomorrow.some((a) => a.id === fasting.data.id));
    const hist = await c.get(`/api/agenda/resident/${resident.id}`);
    assert.ok(hist.data.upcoming.some((a) => a.id === fasting.data.id));
  });

  describe('rappels automatiques', () => {
    let notifyLib;
    let agenda;
    const sent = [];

    before(async () => {
      notifyLib = await import('../server/lib/notify.js');
      agenda = await import('../server/lib/agenda.js');
      notifyLib.setPushTransport(async (sub, payload) => {
        sent.push({ endpoint: sub.endpoint, msg: JSON.parse(payload) });
        return { ok: true, status: 201, gone: false };
      });
      // Un téléphone abonné pour demo.as, qui accepte les rappels même hors poste
      const c = await srv.as('demo.as');
      const ua = crypto.createECDH('prime256v1'); ua.generateKeys();
      const s = await c.post('/api/push/subscriptions', {
        endpoint: `https://fcm.googleapis.com/fcm/send/agenda-${crypto.randomBytes(4).toString('hex')}`,
        keys: { p256dh: ua.getPublicKey().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') },
      });
      assert.equal(s.status, 201);
      await c.put('/api/push/prefs', { on_duty_only: false });
    });
    after(() => notifyLib.setPushTransport(null));

    test('rappel avant le départ : une seule fois, sans détail médical', async () => {
      const c = await srv.as('demo.ide');
      const date = inDays(6);
      const r = await c.post('/api/agenda', {
        resident_id: resident.id, kind: 'consultation', title: 'Consultation neurologie', date, time: '10:00', departure_time: '09:15', transport: 'ambulance', remind_minutes: 45,
      });
      const at = new Date(Date.parse(util.localToIso(date, '09:15')) - 45 * 60000);
      sent.length = 0;
      agenda.agendaReminders(new Date(at.getTime() - 60000));
      await notifyLib.flushNotifications();
      assert.equal(sent.filter((s) => s.msg.tag === `rdv-${r.data.id}`).length, 0, 'pas avant l\'heure');
      agenda.agendaReminders(at);
      agenda.agendaReminders(new Date(at.getTime() + 60000));
      await notifyLib.flushNotifications();
      const mine = sent.filter((s) => s.msg.tag === `rdv-${r.data.id}`);
      assert.equal(mine.length, 1, 'un seul rappel');
      assert.equal(mine[0].msg.title, `Départ à 09:15 — chambre ${resident.room}`);
      assert.ok(!mine[0].msg.body.includes('neurologie'), 'motif masqué sur l\'écran verrouillé');
      assert.equal(mine[0].msg.category, 'reminder');
    });

    test('rendez-vous dont l\'heure est passée : pas de rappel tardif', async () => {
      const c = await srv.as('demo.ide');
      const date = inDays(8);
      const r = await c.post('/api/agenda', { resident_id: resident.id, kind: 'examen', title: 'Scanner', date, time: '10:00', remind_minutes: 30 });
      sent.length = 0;
      agenda.agendaReminders(new Date(Date.parse(util.localToIso(date, '11:00'))));
      await notifyLib.flushNotifications();
      assert.equal(sent.filter((s) => s.msg.tag === `rdv-${r.data.id}`).length, 0);
    });

    test('à jeun : la veille au soir et le matin même', async () => {
      const c = await srv.as('demo.ide');
      const date = inDays(11);
      const r = await c.post('/api/agenda', { resident_id: resident.id, kind: 'examen', title: 'Prise de sang', date, time: '08:00', prep: ['a_jeun', 'ordonnance'] });
      const times = agenda.fastingTimes();
      sent.length = 0;
      const eve = new Date(Date.parse(util.localToIso(util.addDays(date, -1), times.eve)));
      agenda.agendaReminders(new Date(eve.getTime() - 60000));
      agenda.agendaReminders(eve);
      agenda.agendaReminders(new Date(eve.getTime() + 5 * 60000));
      await notifyLib.flushNotifications();
      let mine = sent.filter((s) => s.msg.tag === `jeun-${r.data.id}`);
      assert.equal(mine.length, 1);
      assert.equal(mine[0].msg.title, `À jeun à partir de minuit — chambre ${resident.room}`);
      agenda.agendaReminders(new Date(Date.parse(util.localToIso(date, times.morning))));
      await notifyLib.flushNotifications();
      mine = sent.filter((s) => s.msg.tag === `jeun-${r.data.id}`);
      assert.equal(mine.length, 2);
      assert.equal(mine[1].msg.title, `À jeun ce matin — chambre ${resident.room}`);
    });

    test("le planificateur exécute les tâches sans s'interrompre sur une erreur", async () => {
      const { tick, addJob } = await import('../server/lib/scheduler.js');
      addJob('boom', () => { throw new Error('test'); });
      const errors = [];
      const orig = console.error;
      console.error = (...a) => errors.push(a.join(' '));
      try {
        const out = tick();
        assert.equal(typeof out.agenda, 'number');
        assert.equal(out.boom, null);
      } finally { console.error = orig; }
      assert.ok(errors.some((e) => e.includes('boom')));
    });
  });
});
