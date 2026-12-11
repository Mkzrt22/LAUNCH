// Tests d'intégration de l'API AideSoin (node:test, base SQLite en mémoire, données de démonstration).
// Lancement : npm test
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';

process.env.AIDESOIN_SKIP_DOTENV = '1';
process.env.NODE_ENV = 'test';
process.env.DB_PATH = ':memory:';
process.env.SEED_DEMO = '1';
process.env.COOKIE_SECURE = '0';

const PASSWORD = 'Demo2026!';
let server;
let base;
let db;

before(async () => {
  db = await import('../server/db/index.js');
  db.open();
  const { ensureInitialData } = await import('../server/db/seed.js');
  await ensureInitialData();
  const { createApp } = await import('../server/app.js');
  await new Promise((resolve) => {
    server = createApp().listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  const { closeAll } = await import('../server/lib/events.js');
  closeAll();
  await new Promise((resolve) => server.close(resolve));
  db.close();
});

/** Petit client HTTP avec cookie de session */
function client() {
  let cookie = '';
  const call = async (method, path, body, { headers = {}, raw = false } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: {
        'X-Requested-With': 'AideSoin',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    if (raw) return res;
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data, headers: res.headers };
  };
  return {
    get: (p, o) => call('GET', p, undefined, o),
    post: (p, b = {}, o) => call('POST', p, b, o),
    put: (p, b = {}, o) => call('PUT', p, b, o),
    patch: (p, b = {}, o) => call('PATCH', p, b, o),
    del: (p, o) => call('DELETE', p, undefined, o),
    async login(username, password = PASSWORD) {
      const r = await call('POST', '/api/auth/login', { username, password });
      return r;
    },
    get cookie() { return cookie; },
  };
}

const sessions = {};
async function as(username) {
  if (!sessions[username]) {
    const c = client();
    const r = await c.login(username);
    assert.equal(r.status, 200, `connexion ${username} : ${JSON.stringify(r.data)}`);
    sessions[username] = c;
  }
  return sessions[username];
}

// ── Utilitaires ──────────────────────────────────────────────────────
describe('utilitaires', () => {
  test('toCsv : séparateur point-virgule, BOM et neutralisation des formules', async () => {
    const { toCsv } = await import('../server/lib/util.js');
    const csv = toCsv([{ a: '=1+1', b: 'texte; avec "guillemets"' }], [{ key: 'a', label: 'Colonne A' }, { key: 'b', label: 'Colonne B' }]);
    assert.ok(csv.startsWith('﻿'), 'BOM UTF-8 attendu');
    assert.match(csv, /Colonne A;Colonne B/);
    assert.doesNotMatch(csv, /(^|;)=1\+1/m, 'une cellule ne doit pas commencer par =');
    assert.match(csv, /"texte; avec ""guillemets"""/);
  });

  test('careDate : la nuit appartient à la journée de soins de la veille', async () => {
    const { careDate, localToIso } = await import('../server/lib/util.js');
    const settings = { slots: { matin: { start: '06:45', end: '11:30' } } };
    assert.equal(careDate(settings, new Date(localToIso('2026-03-10', '02:30'))), '2026-03-09');
    assert.equal(careDate(settings, new Date(localToIso('2026-03-10', '07:00'))), '2026-03-10');
  });

  test('échelles : calcul des scores et interprétation', async () => {
    const { computeScore, SCALES } = await import('../server/data/scales.js');
    for (const scale of Object.values(SCALES)) {
      const min = Object.fromEntries(scale.items.map((it) => [it.key, Math.min(...it.options.map(([v]) => v))]));
      const max = Object.fromEntries(scale.items.map((it) => [it.key, Math.max(...it.options.map(([v]) => v))]));
      const a = computeScore(scale.id, min);
      const b = computeScore(scale.id, max);
      assert.ok(a.score <= b.score, scale.id);
      assert.ok(a.interpretation && b.interpretation, `interprétation ${scale.id}`);
    }
    assert.equal(computeScore('norton', { etat_general: 1, etat_mental: 1, activite: 1, mobilite: 1, incontinence: 1 }).level, 'eleve');
    assert.equal(computeScore('norton', { etat_general: 4, etat_mental: 4, activite: 4, mobilite: 4, incontinence: 4 }).score, 20);
    assert.throws(() => computeScore('norton', {}), /Réponse manquante/);
  });

  test('politique de mot de passe', async () => {
    const { passwordPolicyError } = await import('../server/lib/auth.js');
    assert.ok(passwordPolicyError('court1', {}));
    assert.ok(passwordPolicyError('sanschiffreaucun', {}));
    assert.ok(passwordPolicyError('martin2026xyz', { first_name: 'Claire', last_name: 'Martin', username: 'demo.cadre' }));
    assert.equal(passwordPolicyError('Bonjour-Soleil-42', { first_name: 'Claire', last_name: 'Martin', username: 'demo.cadre' }), null);
  });
});

// ── Sécurité et authentification ─────────────────────────────────────
describe('sécurité', () => {
  test('santé et informations publiques', async () => {
    const c = client();
    assert.equal((await c.get('/api/health')).status, 200);
    const pub = await c.get('/api/settings/public');
    assert.equal(pub.status, 200);
    assert.ok(pub.data.app_name);
  });

  test('en-têtes de sécurité (CSP stricte)', async () => {
    const res = await client().get('/api/health', { raw: true });
    const csp = res.headers.get('content-security-policy') || '';
    assert.match(csp, /default-src 'self'/);
    assert.doesNotMatch(csp, /unsafe-inline/);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  });

  test('protection CSRF : en-tête obligatoire et origine contrôlée', async () => {
    const noHeader = await fetch(`${base}/api/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'demo.as', password: PASSWORD }),
    });
    assert.equal(noHeader.status, 403);
    const badOrigin = await client().post('/api/auth/login', { username: 'demo.as', password: PASSWORD }, { headers: { Origin: 'https://malveillant.example' } });
    assert.equal(badOrigin.status, 403);
  });

  test('accès refusé sans session', async () => {
    const r = await client().get('/api/residents');
    assert.equal(r.status, 401);
  });

  test('connexion : cookie httpOnly et SameSite strict', async () => {
    const c = client();
    const res = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'AideSoin' },
      body: JSON.stringify({ username: 'demo.ide', password: PASSWORD }),
    });
    assert.equal(res.status, 200);
    const cookie = res.headers.get('set-cookie');
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Strict/i);
    assert.ok(c);
  });

  test('mauvais mot de passe puis verrouillage après 5 échecs', async () => {
    const c = client();
    for (let i = 0; i < 5; i++) {
      const r = await c.login('k.moreau', 'mauvais-mot-de-passe');
      assert.equal(r.status, 401);
    }
    const locked = await c.login('k.moreau');
    assert.equal(locked.status, 423, 'le compte doit être verrouillé même avec le bon mot de passe');
    // Déverrouillage par le cadre
    const cadre = await as('demo.cadre');
    const users = await cadre.get('/api/users?all=1');
    const k = users.data.find((u) => u.username === 'k.moreau');
    assert.equal((await cadre.post(`/api/users/${k.id}/unlock`)).status, 200);
    assert.equal((await client().login('k.moreau')).status, 200);
  });

  test('déconnexion : la session est détruite', async () => {
    const c = client();
    await c.login('i.roux');
    assert.equal((await c.get('/api/auth/me')).status, 200);
    await c.post('/api/auth/logout');
    const me = await c.get('/api/auth/me');
    assert.equal(me.data.user, null);
    assert.equal((await c.get('/api/residents')).status, 401);
  });
});

// ── Droits par rôle ──────────────────────────────────────────────────
describe('droits', () => {
  test('aide-soignant(e) : permissions limitées', async () => {
    const asA = await as('demo.as');
    const me = await asA.get('/api/auth/me');
    assert.equal(me.data.user.role, 'aide_soignant');
    assert.ok(me.data.permissions.includes('care.validate'));
    assert.ok(!me.data.permissions.includes('users.manage'));
    assert.equal((await asA.get('/api/audit')).status, 403);
    assert.equal((await asA.get('/api/stats')).status, 403);
    assert.equal((await asA.put('/api/settings', { thresholds: {} })).status, 403);
    assert.equal((await asA.post('/api/residents', { first_name: 'Test', last_name: 'Test' })).status, 403);
  });

  test('dossier résident : l\'aide-soignant(e) ne modifie que la vie quotidienne', async () => {
    const asA = await as('demo.as');
    const list = await asA.get('/api/residents');
    const r = list.data[0];
    const okRes = await asA.patch(`/api/residents/${r.id}`, { habits: 'Aime écouter la radio le matin.' });
    assert.equal(okRes.status, 200);
    assert.equal(okRes.data.habits, 'Aime écouter la radio le matin.');
    const ko = await asA.patch(`/api/residents/${r.id}`, { allergies: 'Aucune' });
    assert.equal(ko.status, 403);
  });

  test('la consultation d\'un dossier est tracée dans le journal', async () => {
    const ide = await as('demo.ide');
    const r = (await ide.get('/api/residents')).data[1];
    await ide.get(`/api/residents/${r.id}`);
    const admin = await as('admin');
    const log = await admin.get(`/api/audit?entity=resident&action=view`);
    assert.equal(log.status, 200);
    const items = log.data.rows;
    assert.ok(log.data.total >= items.length);
    assert.ok(items.some((e) => String(e.entity_id) === String(r.id)), 'consultation non tracée');
  });

  test('cadre : création d\'un agent avec mot de passe temporaire', async () => {
    const cadre = await as('demo.cadre');
    const created = await cadre.post('/api/users', { username: 'test.nouvelle', first_name: 'Nina', last_name: 'Essai', role: 'aide_soignant' });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    assert.ok(created.data.temporary_password);
    // Un cadre ne peut pas créer d'administrateur
    const admin = await cadre.post('/api/users', { username: 'test.admin', first_name: 'A', last_name: 'B', role: 'admin' });
    assert.equal(admin.status, 403);
    // Première connexion : changement de mot de passe obligatoire
    const c = client();
    assert.equal((await c.login('test.nouvelle', created.data.temporary_password)).status, 200);
    const blocked = await c.get('/api/residents');
    assert.equal(blocked.status, 403);
    const changed = await c.post('/api/auth/change-password', { current: created.data.temporary_password, next: 'Nouveau-Depart-2027' });
    assert.equal(changed.status, 200, JSON.stringify(changed.data));
    assert.equal((await c.get('/api/residents')).status, 200);
  });
});

// ── Soins ─────────────────────────────────────────────────────────────
describe('tournée de soins', () => {
  test('validation, modification et annulation d\'un soin', async () => {
    const asA = await as('demo.as');
    const day = await asA.get('/api/care/day');
    assert.equal(day.status, 200);
    assert.ok(day.data.residents.length > 0);
    const task = day.data.residents.flatMap((g) => g.tasks).find((t) => !t.log) || day.data.residents[0].tasks[0];
    const first = await asA.post('/api/care/logs', { task_id: task.id, date: day.data.date, status: 'fait' });
    assert.equal(first.status, 201);
    const second = await asA.post('/api/care/logs', { task_id: task.id, date: day.data.date, status: 'refuse', comment: 'Refus' });
    assert.equal(second.status, 201);
    assert.equal(second.data.id, first.data.id, 'une seule validation par soin et par jour');
    assert.equal(second.data.status, 'refuse');
    assert.equal((await asA.del(`/api/care/logs/${second.data.id}`)).status, 200);
  });

  test('idempotence des envois hors ligne (client_uuid)', async () => {
    const asA = await as('demo.as');
    const day = await asA.get('/api/care/day');
    const task = day.data.residents.flatMap((g) => g.tasks)[1];
    const body = { task_id: task.id, date: day.data.date, status: 'fait', client_uuid: 'test-uuid-0001' };
    const a = await asA.post('/api/care/logs', body);
    const b = await asA.post('/api/care/logs', body);
    assert.equal(a.data.id, b.data.id);
  });

  test('pas de validation dans le futur ni trop ancienne', async () => {
    const asA = await as('demo.as');
    const { addDays, localDate } = await import('../server/lib/util.js');
    const day = await asA.get('/api/care/day');
    const task = day.data.residents[0].tasks[0];
    assert.equal((await asA.post('/api/care/logs', { task_id: task.id, date: addDays(localDate(), 2), status: 'fait' })).status, 400);
    assert.equal((await asA.post('/api/care/logs', { task_id: task.id, date: addDays(localDate(), -10), status: 'fait' })).status, 400);
  });

  test('plan de soins réservé aux infirmier(e)s', async () => {
    const asA = await as('demo.as');
    const ide = await as('demo.ide');
    const r = (await ide.get('/api/residents')).data[0];
    const body = { resident_id: r.id, category: 'confort', label: 'Massage des mains', slot: 'apres_midi', time: '15:00', days: '1010100' };
    assert.equal((await asA.post('/api/care/tasks', body)).status, 403);
    const created = await ide.post('/api/care/tasks', body);
    assert.equal(created.status, 201);
    assert.equal(created.data.days, '1010100');
  });
});

// ── Surveillance et alertes ──────────────────────────────────────────
describe('surveillance et alertes', () => {
  test('une température élevée déclenche une alerte critique', async () => {
    const asA = await as('demo.as');
    const r = (await asA.get('/api/residents')).data[3];
    const res = await asA.post('/api/observations', { resident_id: r.id, type: 'temperature', value: 39.4 });
    assert.equal(res.status, 201);
    assert.ok(res.data.alerts.some((a) => a.level === 'critique'), JSON.stringify(res.data.alerts));
    const alerts = await asA.get(`/api/alerts?resident_id=${r.id}`);
    assert.ok(alerts.data.some((a) => a.status !== 'resolue' && /Fièvre|Température/i.test(a.title)));
  });

  test('contrôle des valeurs saisies', async () => {
    const asA = await as('demo.as');
    const r = (await asA.get('/api/residents')).data[0];
    assert.equal((await asA.post('/api/observations', { resident_id: r.id, type: 'temperature', value: 50 })).status, 400);
    assert.equal((await asA.post('/api/observations', { resident_id: r.id, type: 'tension', value: 80, value2: 120 })).status, 400);
    assert.equal((await asA.post('/api/observations', { resident_id: r.id, type: 'repas', value: 50 })).status, 400);
    const future = new Date(Date.now() + 3 * 3600000).toISOString();
    assert.equal((await asA.post('/api/observations', { resident_id: r.id, type: 'pouls', value: 70, measured_at: future })).status, 400);
  });

  test('saisie groupée et suppression par l\'auteur', async () => {
    const asA = await as('demo.as');
    const r = (await asA.get('/api/residents')).data[2];
    const res = await asA.post('/api/observations', {
      items: [
        { resident_id: r.id, type: 'hydratation', value: 200 },
        { resident_id: r.id, type: 'repas', value: 75, text_value: 'dejeuner' },
        { resident_id: r.id, type: 'selles', value: 4, text_value: 'normal' },
      ],
    });
    assert.equal(res.status, 201);
    assert.equal(res.data.items.length, 3);
    assert.equal((await asA.del(`/api/observations/${res.data.items[0].id}`)).status, 200);
    // Un(e) autre aide-soignant(e) ne peut pas supprimer
    const other = await as('n.benali');
    assert.equal((await other.del(`/api/observations/${res.data.items[1].id}`)).status, 403);
  });

  test('prise en compte et résolution d\'une alerte', async () => {
    const asA = await as('demo.as');
    const ide = await as('demo.ide');
    const open = await asA.get('/api/alerts');
    const a = open.data.find((x) => x.status === 'active');
    assert.ok(a, 'au moins une alerte active attendue (données de démonstration)');
    assert.equal((await asA.post(`/api/alerts/${a.id}/ack`)).status, 200);
    assert.equal((await asA.post(`/api/alerts/${a.id}/resolve`, {})).status, 403);
    const resolved = await ide.post(`/api/alerts/${a.id}/resolve`, { note: 'Contrôle normal.' });
    assert.equal(resolved.status, 200);
    assert.equal(resolved.data.status, 'resolue');
  });
});

// ── Transmissions ────────────────────────────────────────────────────
describe('transmissions', () => {
  test('rédaction, lecture et transmission urgente', async () => {
    const asA = await as('demo.as');
    const ide = await as('demo.ide');
    const r = (await asA.get('/api/residents')).data[4];
    const created = await asA.post('/api/transmissions', {
      resident_id: r.id, category: 'comportement', target: 'Agitation', data: 'Agité(e) en fin de journée.', priority: 'urgente',
    });
    assert.equal(created.status, 201);
    const unread = await ide.get('/api/transmissions?unread=1');
    assert.ok(unread.data.some((t) => t.id === created.data.id));
    await ide.post('/api/transmissions/read', { ids: [created.data.id] });
    const after = await ide.get('/api/transmissions?unread=1');
    assert.ok(!after.data.some((t) => t.id === created.data.id));
    const alerts = await ide.get(`/api/alerts?resident_id=${r.id}`);
    assert.ok(alerts.data.some((a) => a.level === 'critique'), 'une transmission urgente doit créer une alerte critique');
  });

  test('une transmission vide est refusée', async () => {
    const asA = await as('demo.as');
    assert.equal((await asA.post('/api/transmissions', { category: 'autre', target: '' })).status, 400);
  });
});

// ── Planning ─────────────────────────────────────────────────────────
describe('planning', () => {
  test('échange de poste : acceptation puis validation par le cadre', async () => {
    const asA = await as('demo.as');
    const cadre = await as('demo.cadre');
    const swaps = await asA.get('/api/schedule/swaps');
    const sw = swaps.data.find((s) => s.status === 'en_attente' && s.target_username === 'demo.as')
      || swaps.data.find((s) => s.status === 'en_attente');
    assert.ok(sw, 'demande d\'échange de démonstration attendue');
    const month = sw.requester_date.slice(0, 7);
    const before = await cadre.get(`/api/schedule?month=${month}`);
    const codeOf = (data, uid, date) => data.entries[uid]?.[date]?.shift_code || null;
    const reqBefore = codeOf(before.data, sw.requester_id, sw.requester_date);
    const tgtBefore = codeOf(before.data, sw.target_user_id, sw.requester_date);

    assert.equal((await cadre.post(`/api/schedule/swaps/${sw.id}/decide`, { approve: true })).status, 409, 'validation impossible avant acceptation');
    assert.equal((await asA.post(`/api/schedule/swaps/${sw.id}/respond`, { accept: true })).status, 200);
    const decided = await cadre.post(`/api/schedule/swaps/${sw.id}/decide`, { approve: true, note: 'OK' });
    assert.equal(decided.status, 200, JSON.stringify(decided.data));
    const afterSched = await cadre.get(`/api/schedule?month=${month}`);
    assert.equal(codeOf(afterSched.data, sw.requester_id, sw.requester_date), tgtBefore);
    assert.equal(codeOf(afterSched.data, sw.target_user_id, sw.requester_date), reqBefore);
  });

  test('les numéros personnels du personnel ne sont visibles que par l\'encadrement', async () => {
    const asA = await as('demo.as');
    const cadre = await as('demo.cadre');
    const users = (r) => [...r.data.shifts.flatMap((s) => s.users), ...r.data.absent];
    assert.ok(users(await asA.get('/api/schedule/today')).every((u) => !('phone' in u)));
    assert.ok(users(await cadre.get('/api/schedule/today')).some((u) => 'phone' in u));
  });

  test('seul l\'encadrement modifie le planning', async () => {
    const asA = await as('demo.as');
    const me = (await asA.get('/api/auth/me')).data.user;
    const r = await asA.put('/api/schedule', { entries: [{ user_id: me.id, date: '2027-01-05', shift_code: 'R' }] });
    assert.equal(r.status, 403);
  });
});

// ── Évaluations, protocoles, formation ───────────────────────────────
describe('évaluations, protocoles et formation', () => {
  test('évaluation Norton calculée par le serveur', async () => {
    const ide = await as('demo.ide');
    const r = (await ide.get('/api/residents')).data[5];
    const res = await ide.post('/api/assessments', {
      resident_id: r.id, scale: 'norton', answers: { etat_general: 2, etat_mental: 2, activite: 1, mobilite: 2, incontinence: 2, score: 99 },
    });
    assert.equal(res.status, 201, JSON.stringify(res.data));
    assert.equal(res.data.score, 9);
    assert.equal(res.data.level, 'eleve');
    const after = await ide.get(`/api/residents/${r.id}`);
    assert.equal(after.data.pressure_risk, 2, 'le risque d\'escarre du résident doit passer à « élevé »');
  });

  test('lecture attestée d\'un protocole', async () => {
    const asA = await as('demo.as');
    const list = await asA.get('/api/protocols');
    assert.ok(list.data.length >= 15);
    const p = list.data.find((x) => !x.acked) || list.data[0];
    assert.equal((await asA.post(`/api/protocols/${p.id}/ack`)).status, 200);
    const again = await asA.get('/api/protocols');
    assert.ok(again.data.find((x) => x.id === p.id).acked);
  });

  test('quiz : les réponses ne sont pas envoyées au client, la correction est serveur', async () => {
    const asA = await as('demo.as');
    const quizzes = await asA.get('/api/quizzes');
    const qz = await asA.get(`/api/quizzes/${quizzes.data[0].id}`);
    assert.equal(qz.status, 200);
    const json = JSON.stringify(qz.data);
    assert.doesNotMatch(json, /"answer"\s*:/, 'la bonne réponse ne doit pas être exposée');
    const answers = qz.data.questions.map(() => 0);
    const res = await asA.post(`/api/quizzes/${quizzes.data[0].id}/submit`, { answers });
    assert.equal(res.status, 200, JSON.stringify(res.data));
    assert.equal(res.data.total, qz.data.questions.length);
  });
});

// ── Pilotage, exports, journal ───────────────────────────────────────
describe('encadrement', () => {
  test('tableau de bord et statistiques', async () => {
    const cadre = await as('demo.cadre');
    const dash = await cadre.get('/api/dashboard');
    assert.equal(dash.status, 200);
    assert.ok(dash.data.care_total.planned > 0);
    const stats = await cadre.get('/api/stats?days=30');
    assert.equal(stats.status, 200);
    assert.ok(stats.data.residents.gmp > 0);
    const care = await cadre.get('/api/care/stats');
    assert.equal(care.status, 200);
    assert.equal(care.data.days.length, 14);
  });

  test('export CSV des transmissions', async () => {
    const cadre = await as('demo.cadre');
    const res = await cadre.get('/api/exports/transmissions.csv', { raw: true });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/csv/);
    const text = await res.text();
    assert.ok(text.includes(';'));
  });

  test('fiche de relève', async () => {
    const asA = await as('demo.as');
    const res = await asA.get('/api/handover');
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.data.transmissions));
    assert.ok(res.data.from < res.data.to);
  });

  test('journal d\'audit réservé et exportable', async () => {
    const admin = await as('admin');
    const res = await admin.get('/api/audit?limit=10');
    assert.equal(res.status, 200);
    const csv = await admin.get('/api/audit/export.csv', { raw: true });
    assert.equal(csv.status, 200);
  });

  test('paramètres : seuils modifiables par l\'administrateur', async () => {
    const admin = await as('admin');
    const settings = await admin.get('/api/settings');
    const thresholds = { ...settings.data.thresholds, temp_high: 38.2 };
    const res = await admin.put('/api/settings', { thresholds });
    assert.equal(res.status, 200, JSON.stringify(res.data));
    const meta = await admin.get('/api/meta');
    assert.equal(meta.data.settings.thresholds.temp_high, 38.2);
  });
});
