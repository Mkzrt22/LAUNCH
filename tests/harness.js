// Outils communs aux tests d'intégration : serveur en mémoire avec données de démonstration
// et petit client HTTP gérant le cookie de session.
import assert from 'node:assert/strict';

process.env.AIDESOIN_SKIP_DOTENV = '1';
process.env.NODE_ENV = 'test';
process.env.DB_PATH = ':memory:';
process.env.SEED_DEMO = '1';
process.env.COOKIE_SECURE = '0';

export const PASSWORD = 'Demo2026!';

export async function startServer() {
  const db = await import('../server/db/index.js');
  db.open();
  const { ensureInitialData } = await import('../server/db/seed.js');
  await ensureInitialData();
  const { createApp } = await import('../server/app.js');
  let server;
  await new Promise((resolve) => { server = createApp().listen(0, '127.0.0.1', resolve); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const sessions = {};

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
      login: (username, password = PASSWORD) => call('POST', '/api/auth/login', { username, password }),
    };
  }

  async function as(username) {
    if (!sessions[username]) {
      const c = client();
      const r = await c.login(username);
      assert.equal(r.status, 200, `connexion ${username} : ${JSON.stringify(r.data)}`);
      sessions[username] = c;
    }
    return sessions[username];
  }

  async function stop() {
    const { closeAll } = await import('../server/lib/events.js');
    closeAll();
    await new Promise((resolve) => server.close(resolve));
    db.close();
  }

  return { base, db, client, as, stop };
}
