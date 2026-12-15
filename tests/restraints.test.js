// Contentions : prescription, pose, surveillance programmée, anomalies, réévaluation, rappels et intégrations.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { startServer } from './harness.js';

describe('Contentions', () => {
  let srv;
  let q;
  let lib;
  let residents; // résidents présents du secteur de demo.as, sans contention de démonstration
  const minutesAgo = (n) => new Date(Date.now() - n * 60000).toISOString();

  before(async () => {
    srv = await startServer();
    q = srv.db.q;
    lib = await import('../server/lib/restraints.js');
    const as = q.get("SELECT sector_id FROM users WHERE username = 'demo.as'");
    residents = q.all(
      `SELECT id, room, sector_id FROM residents WHERE sector_id = ? AND status = 'present' AND archived = 0
         AND id NOT IN (SELECT resident_id FROM restraints) ORDER BY id`, as.sector_id,
    );
    assert.ok(residents.length >= 6, 'assez de résidents pour les essais');
  });
  after(async () => { await srv.stop(); });

  const base = (resident, extra = {}) => ({
    resident_id: resident.id, type: 'ceinture_fauteuil', period: 'jour',
    reason: 'Se lève seul(e) sans pouvoir tenir debout, chutes répétées',
    alternatives: 'Détecteur de sortie de fauteuil, accompagnement aux activités', prescriber: 'Dr Leclerc', ...extra,
  });

  test('données de démonstration cohérentes', async () => {
    const c = await srv.as('demo.ide');
    const r = await c.get('/api/restraints');
    assert.equal(r.status, 200);
    assert.ok(r.data.length >= 4, 'au moins 4 contentions en cours');
    assert.ok(r.data.some((x) => x.expired), 'une prescription échue à réévaluer');
    assert.ok(r.data.some((x) => x.applied && x.overdue_minutes > 0), 'une surveillance en retard');
    const stopped = await c.get('/api/restraints?status=arretee');
    assert.ok(stopped.data.length >= 1 && stopped.data.every((x) => x.status === 'arretee'));
    assert.ok(r.data.every((x) => x.reminded_at === undefined), 'état interne non exposé');
  });

  test('prescription : droits, champs obligatoires, échéance, doublon', async () => {
    const res = residents[0];
    const as = await srv.as('demo.as');
    assert.equal((await as.post('/api/restraints', base(res))).status, 403, 'un(e) aide-soignant(e) ne prescrit pas');
    const ide = await srv.as('demo.ide');
    for (const bad of [
      base(res, { reason: '' }),
      base(res, { alternatives: '   ' }),
      base(res, { prescriber: '' }),
      base(res, { type: 'camisole' }),
      base(res, { validity_hours: 0 }),
      base(res, { check_minutes: 5 }),
      base(res, { prescribed_at: minutesAgo(25 * 60) }), // déjà échue
      base(res, { prescribed_at: new Date(Date.now() + 3600e3).toISOString() }), // future
    ]) {
      const r = await ide.post('/api/restraints', bad);
      assert.equal(r.status, 400, `${JSON.stringify(bad)} → ${r.status} ${JSON.stringify(r.data)}`);
    }
    const at = minutesAgo(30);
    const r = await ide.post('/api/restraints', base(res, { prescribed_at: at }));
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.equal(r.data.valid_until, new Date(Date.parse(at) + 24 * 3600e3).toISOString());
    assert.equal(r.data.release_minutes, 120, 'mobilisation par défaut selon le dispositif');
    assert.equal(r.data.check_minutes, 60);
    assert.equal(r.data.applied, false);
    assert.equal(r.data.expired, false);
    assert.equal(r.data.annex_due, true, 'annexe au contrat à établir');
    const dup = await ide.post('/api/restraints', base(res));
    assert.equal(dup.status, 409, 'un même dispositif n\'est prescrit qu\'une fois');
    const bars = await ide.post('/api/restraints', base(res, { type: 'barrieres', period: 'nuit' }));
    assert.equal(bars.status, 201);
    assert.equal(bars.data.release_minutes, null);
    const detail = await ide.get(`/api/restraints/${r.data.id}`);
    assert.deepEqual(detail.data.events.map((e) => e.action), ['prescribe']);
  });

  test('pose, contrôles et calcul des échéances', async () => {
    const res = residents[1];
    const ide = await srv.as('demo.ide');
    const as = await srv.as('demo.as');
    const { data: r } = await ide.post('/api/restraints', base(res, { check_minutes: 60, release_minutes: 120 }));
    const applied = await as.post(`/api/restraints/${r.id}/apply`, { applied: true });
    assert.equal(applied.status, 200);
    assert.equal(applied.data.applied, true);
    assert.equal(applied.data.due_at, new Date(Date.parse(applied.data.applied_since) + 60 * 60000).toISOString());
    assert.equal(applied.data.release_due_at, new Date(Date.parse(applied.data.applied_since) + 120 * 60000).toISOString());

    // Contrôle simple : prochain contrôle une heure après
    const uuid = crypto.randomUUID();
    const c1 = await as.post(`/api/restraints/${r.id}/checks`, { items: { respiration: true, peau: true, installation: true, confort: true, hydratation: true }, client_uuid: uuid });
    assert.equal(c1.status, 201, JSON.stringify(c1.data));
    assert.equal(c1.data.anomaly, false);
    assert.equal(c1.data.restraint.due_at, new Date(Date.parse(c1.data.checked_at) + 60 * 60000).toISOString());
    assert.equal(c1.data.restraint.checks_24h, 1);
    // Rejeu hors ligne : pas de doublon
    const replay = await as.post(`/api/restraints/${r.id}/checks`, { items: { respiration: true }, client_uuid: uuid });
    assert.equal(replay.status, 200);
    assert.equal(replay.data.duplicate, true);
    assert.equal(q.get('SELECT COUNT(*) n FROM restraint_checks WHERE restraint_id = ?', r.id).n, 1);
    // Mobilisation : repart pour 2 h
    const c2 = await as.post(`/api/restraints/${r.id}/checks`, { items: { respiration: true, mobilisation: true } });
    assert.equal(c2.data.restraint.release_due_at, new Date(Date.parse(c2.data.checked_at) + 120 * 60000).toISOString());
    // Saisie différée bornée, points inconnus refusés
    for (const bad of [
      { items: { respiration: true }, checked_at: minutesAgo(13 * 60) },
      { items: { respiration: true }, checked_at: new Date(Date.now() + 3600e3).toISOString() },
      { items: { inconnu: true } },
      { items: [true] },
    ]) {
      const b = await as.post(`/api/restraints/${r.id}/checks`, bad);
      assert.equal(b.status, 400, JSON.stringify(bad));
    }
    // Saisie différée acceptée (contrôle fait il y a 20 min)
    const late = await as.post(`/api/restraints/${r.id}/checks`, { items: { respiration: true }, checked_at: minutesAgo(20) });
    assert.equal(late.status, 201);
    // Contrôle avec retrait
    const off = await as.post(`/api/restraints/${r.id}/checks`, { items: { respiration: true, peau: true }, still_applied: false });
    assert.equal(off.data.restraint.applied, false);
    assert.equal(off.data.restraint.due_at, null);
    // Un contrôle sur une contention retirée la remet en place
    const on = await as.post(`/api/restraints/${r.id}/checks`, { items: { respiration: true } });
    assert.equal(on.data.restraint.applied, true);
    const detail = await ide.get(`/api/restraints/${r.id}`);
    assert.equal(detail.data.checks.length, 5);
    assert.deepEqual(detail.data.events.map((e) => e.action), ['apply', 'remove', 'apply', 'prescribe']);
  });

  test('anomalie : alerte (critique si respiration), arrêt qui résout les alertes', async () => {
    const res = residents[2];
    const ide = await srv.as('demo.ide');
    const as = await srv.as('demo.as');
    const { data: r } = await ide.post('/api/restraints', base(res, { applied: true }));
    const key = `contention_anomalie_${r.id}`;
    const c1 = await as.post(`/api/restraints/${r.id}/checks`, { items: { respiration: true, peau: false }, comment: 'Rougeur sous la ceinture' });
    assert.equal(c1.data.anomaly, true);
    let alert = q.get("SELECT * FROM alerts WHERE rule_key = ? AND status != 'resolue'", key);
    assert.equal(alert.level, 'attention');
    assert.equal(alert.resident_id, res.id);
    assert.ok(alert.message.includes('Rougeur sous la ceinture'));
    await as.post(`/api/restraints/${r.id}/checks`, { items: { respiration: false }, comment: 'Gêne respiratoire, ceinture retirée' });
    alert = q.get("SELECT * FROM alerts WHERE rule_key = ? AND status != 'resolue'", key);
    assert.equal(alert.level, 'critique', 'la détresse respiratoire relève l\'alerte au niveau critique');
    assert.equal(q.get('SELECT COUNT(*) n FROM alerts WHERE rule_key = ?', key).n, 1, 'une seule alerte, mise à jour');
    const list = await ide.get(`/api/restraints?resident_id=${res.id}`);
    assert.equal(list.data[0].anomalies_24h, 2);

    assert.equal((await as.post(`/api/restraints/${r.id}/stop`, { reason: 'x' })).status, 403);
    assert.equal((await ide.post(`/api/restraints/${r.id}/stop`, {})).status, 400, 'motif obligatoire');
    const stop = await ide.post(`/api/restraints/${r.id}/stop`, { reason: 'Plus nécessaire après réévaluation' });
    assert.equal(stop.data.status, 'arretee');
    assert.equal(stop.data.applied, false);
    assert.equal(q.get("SELECT COUNT(*) n FROM alerts WHERE rule_key = ? AND status != 'resolue'", key).n, 0);
    assert.equal((await as.post(`/api/restraints/${r.id}/checks`, { items: { respiration: true } })).status, 409);
    assert.equal((await as.post(`/api/restraints/${r.id}/apply`, { applied: true })).status, 409);
    assert.equal((await ide.post(`/api/restraints/${r.id}/renew`, { prescriber: 'Dr X' })).status, 409);
    // Après l'arrêt, le même dispositif peut être prescrit à nouveau
    assert.equal((await ide.post('/api/restraints', base(res))).status, 201);
  });

  test('prescription échue : une alerte par échéance, résolue par la reconduction', async () => {
    const res = residents[3];
    const ide = await srv.as('demo.ide');
    const { data: r } = await ide.post('/api/restraints', base(res, { type: 'tablette' }));
    q.run('UPDATE restraints SET prescribed_at = ?, valid_until = ? WHERE id = ?', minutesAgo(25 * 60), minutesAgo(60), r.id);
    const key = `contention_prescription_${r.id}`;
    lib.restraintReminders(new Date());
    lib.restraintReminders(new Date());
    assert.equal(q.get('SELECT COUNT(*) n FROM alerts WHERE rule_key = ?', key).n, 1, 'une seule alerte');
    const alert = q.get('SELECT * FROM alerts WHERE rule_key = ?', key);
    assert.equal(alert.level, 'attention');
    assert.equal(alert.source, 'contention');
    // Alerte traitée par l'équipe mais prescription toujours échue : pas de nouvelle alerte pour la même échéance
    q.run("UPDATE alerts SET status = 'resolue' WHERE id = ?", alert.id);
    lib.restraintReminders(new Date());
    assert.equal(q.get('SELECT COUNT(*) n FROM alerts WHERE rule_key = ?', key).n, 1);
    q.run("UPDATE alerts SET status = 'active' WHERE id = ?", alert.id);

    const before = await ide.get(`/api/restraints/${r.id}`);
    assert.equal(before.data.expired, true);
    assert.equal((await ide.post(`/api/restraints/${r.id}/renew`, {})).status, 400, 'prescripteur obligatoire');
    const renew = await ide.post(`/api/restraints/${r.id}/renew`, { prescriber: 'Dr Renaud', validity_hours: 48, note: 'Toujours nécessaire' });
    assert.equal(renew.status, 200, JSON.stringify(renew.data));
    assert.equal(renew.data.expired, false);
    assert.equal(renew.data.prescriber, 'Dr Renaud');
    assert.equal(renew.data.validity_hours, 48);
    assert.ok(Date.parse(renew.data.valid_until) > Date.now() + 47 * 3600e3);
    assert.equal(q.get('SELECT status FROM alerts WHERE id = ?', alert.id).status, 'resolue');
    const detail = await ide.get(`/api/restraints/${r.id}`);
    assert.equal(detail.data.events[0].action, 'renew');
    assert.equal(detail.data.events[0].details.note, 'Toujours nécessaire');
    const audit = q.get("SELECT * FROM audit_log WHERE entity = 'restraint' AND entity_id = ? AND action = 'renew'", String(r.id));
    assert.ok(audit, 'reconduction tracée au journal d\'audit');
  });

  test('modification : champs autorisés seulement', async () => {
    const res = residents[4];
    const ide = await srv.as('demo.ide');
    const { data: r } = await ide.post('/api/restraints', base(res, { type: 'sangle_lit', period: 'nuit' }));
    const p = await ide.patch(`/api/restraints/${r.id}`, { type: 'barrieres', details: 'Sangle abdominale fixée au cadre', informed_family: true, annex_date: '2026-11-02' });
    assert.equal(p.status, 200);
    assert.equal(p.data.type, 'sangle_lit', 'le dispositif ne change pas');
    assert.equal(p.data.details, 'Sangle abdominale fixée au cadre');
    assert.equal(p.data.informed_family, true);
    assert.equal(p.data.annex_review_date, '2027-05-02');
    assert.equal((await ide.patch(`/api/restraints/${r.id}`, { reason: '' })).status, 400);
    const detail = await ide.get(`/api/restraints/${r.id}`);
    const upd = detail.data.events.find((e) => e.action === 'update');
    assert.deepEqual(upd.details.fields.sort(), ['annex_date', 'details', 'informed_family']);
  });

  describe('rappels sur les téléphones', () => {
    let notifyLib;
    const sent = [];
    let res;

    before(async () => {
      res = residents[5];
      notifyLib = await import('../server/lib/notify.js');
      notifyLib.setPushTransport(async (sub, payload) => {
        sent.push({ endpoint: sub.endpoint, msg: JSON.parse(payload) });
        return { ok: true, status: 201, gone: false };
      });
      const c = await srv.as('demo.as');
      const ua = crypto.createECDH('prime256v1'); ua.generateKeys();
      const s = await c.post('/api/push/subscriptions', {
        endpoint: `https://fcm.googleapis.com/fcm/send/contention-${crypto.randomBytes(4).toString('hex')}`,
        keys: { p256dh: ua.getPublicKey().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') },
      });
      assert.equal(s.status, 201);
      await c.put('/api/push/prefs', { on_duty_only: false });
    });
    after(() => notifyLib.setPushTransport(null));

    test('surveillance en retard : un rappel par période, sans donnée médicale', async () => {
      const ide = await srv.as('demo.ide');
      const { data: r } = await ide.post('/api/restraints', base(res, { type: 'fauteuil_bascule', release_minutes: null, applied: true }));
      q.run('UPDATE restraints SET applied_since = ? WHERE id = ?', minutesAgo(65), r.id);
      sent.length = 0;
      lib.restraintReminders(new Date());
      await notifyLib.flushNotifications();
      const mine = () => sent.filter((s) => s.msg.tag === `contention-${r.id}`);
      assert.equal(mine().length, 0, 'pas de rappel avant 10 min de retard');
      q.run('UPDATE restraints SET applied_since = ? WHERE id = ?', minutesAgo(75), r.id);
      lib.restraintReminders(new Date());
      lib.restraintReminders(new Date(Date.now() + 60000));
      await notifyLib.flushNotifications();
      assert.equal(mine().length, 1, 'un seul rappel pour ce retard');
      assert.equal(mine()[0].msg.title, `Surveillance de contention — chambre ${res.room}`);
      assert.equal(mine()[0].msg.category, 'reminder');
      assert.ok(!mine()[0].msg.body.includes('chutes'), 'motif médical absent de la notification');
      // Contrôle fait, puis nouveau retard une heure plus tard : nouveau rappel
      const as = await srv.as('demo.as');
      await as.post(`/api/restraints/${r.id}/checks`, { items: { respiration: true } });
      lib.restraintReminders(new Date(Date.now() + 30 * 60000));
      await notifyLib.flushNotifications();
      assert.equal(mine().length, 1);
      lib.restraintReminders(new Date(Date.now() + 75 * 60000));
      await notifyLib.flushNotifications();
      assert.equal(mine().length, 2);
      // Contention retirée : plus de rappel
      await as.post(`/api/restraints/${r.id}/apply`, { applied: false });
      lib.restraintReminders(new Date(Date.now() + 200 * 60000));
      await notifyLib.flushNotifications();
      assert.equal(mine().length, 2);
    });

    test('mobilisation en retard : rappel dédié', async () => {
      const ide = await srv.as('demo.ide');
      const { data: r } = await ide.post('/api/restraints', base(res, { type: 'ceinture_fauteuil', applied: true, release_minutes: 120 }));
      q.run('UPDATE restraints SET applied_since = ? WHERE id = ?', minutesAgo(135), r.id);
      const as = await srv.as('demo.as');
      await as.post(`/api/restraints/${r.id}/checks`, { items: { respiration: true, peau: true } }); // contrôle à jour, sans mobilisation
      sent.length = 0;
      lib.restraintReminders(new Date());
      lib.restraintReminders(new Date());
      await notifyLib.flushNotifications();
      const mob = sent.filter((s) => s.msg.tag === `contention-mob-${r.id}`);
      assert.equal(mob.length, 1);
      assert.equal(mob[0].msg.title, `Détacher et mobiliser — chambre ${res.room}`);
      assert.equal(sent.filter((s) => s.msg.tag === `contention-${r.id}`).length, 0, 'contrôle à jour : pas de rappel de surveillance');
      const list = await as.get(`/api/restraints?resident_id=${res.id}`);
      assert.ok(list.data.find((x) => x.id === r.id).release_overdue_minutes >= 15);
    });

    test('planificateur : la tâche des contentions est enregistrée', async () => {
      const { tick } = await import('../server/lib/scheduler.js');
      const out = tick(new Date());
      assert.ok('contentions' in out);
      assert.equal(typeof out.contentions, 'number');
    });
  });

  test('intégrations : fiche résident, accueil, tournée, relève, compteurs', async () => {
    const ide = await srv.as('demo.ide');
    const robin = q.get("SELECT r.id, r.sector_id FROM residents r WHERE r.last_name = 'Robin'");
    const byRes = await ide.get(`/api/restraints/resident/${robin.id}`);
    assert.equal(byRes.status, 200);
    assert.equal(byRes.data.active.length, 1);
    const file = await ide.get(`/api/residents/${robin.id}`);
    assert.equal(file.data.summary.restraints.length, 1);
    assert.equal(file.data.summary.restraints[0].type, 'ceinture_fauteuil');
    const dash = await ide.get(`/api/dashboard?sector=${robin.sector_id}`);
    assert.ok(dash.data.restraints.some((x) => x.resident_id === robin.id));
    assert.ok(dash.data.restraints.every((x) => x.resident_sector_id === robin.sector_id), 'filtré par secteur');
    const day = await ide.get(`/api/care/day?sector=${robin.sector_id}`);
    const g = day.data.residents.find((x) => x.resident.id === robin.id);
    assert.equal(g.restraints.length, 1);
    assert.ok('due_at' in g.restraints[0]);
    const handover = await ide.get(`/api/handover?sector=${robin.sector_id}`);
    const h = handover.data.restraints.find((x) => x.resident_id === robin.id);
    assert.ok(h, 'contention présente sur la fiche de relève');
    assert.equal(typeof h.period_checks, 'number');
    const badges = await ide.get('/api/badges');
    assert.ok(badges.data.restraints >= 1, 'au moins une contention demande une action');
    const meta = await ide.get('/api/meta');
    assert.ok(meta.data.restraint_types.barrieres);
    assert.ok(meta.data.restraint_check_items.respiration.critical);
  });
});
