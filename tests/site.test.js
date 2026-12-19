// Page de présentation (/decouvrir), préférences de confort (vibration, nouveautés vues)
// et contenu des « Nouveautés ».
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './harness.js';

let srv;
before(async () => { srv = await startServer(); });
after(async () => { await srv.stop(); });

describe('préférences de confort', () => {
  test('vibration et dernière édition des nouveautés vue : enregistrées et renvoyées par /auth/me', async () => {
    const c = await srv.as('demo.as');
    const r = await c.patch('/api/auth/preferences', { haptics: false, news_seen: '2026-12' });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.preferences.haptics, false);
    assert.equal(r.data.preferences.news_seen, '2026-12');
    // Les autres préférences sont conservées
    assert.ok('default_sector' in r.data.preferences);
    const me = await c.get('/api/auth/me');
    assert.equal(me.data.user.preferences.haptics, false);
    assert.equal(me.data.user.preferences.news_seen, '2026-12');
  });

  test('valeurs invalides refusées, champs inconnus ignorés', async () => {
    const c = await srv.as('demo.ide');
    assert.equal((await c.patch('/api/auth/preferences', { haptics: 'peut-être' })).status, 400);
    assert.equal((await c.patch('/api/auth/preferences', { news_seen: 'x'.repeat(21) })).status, 400);
    const r = await c.patch('/api/auth/preferences', { theme: 'sombre', is_admin: true });
    assert.equal(r.status, 200);
    assert.equal(r.data.preferences.theme, 'sombre');
    assert.ok(!('is_admin' in r.data.preferences));
  });

  test('préférences réservées à la personne connectée', async () => {
    const anon = srv.client();
    assert.equal((await anon.patch('/api/auth/preferences', { haptics: true })).status, 401);
  });
});

describe('page de présentation', () => {
  test('/decouvrir redirige vers /decouvrir/, servie en HTML avec aperçu de lien', async () => {
    const res = await fetch(`${srv.base}/decouvrir`, { redirect: 'manual' });
    assert.equal(res.status, 301);
    assert.equal(res.headers.get('location'), '/decouvrir/');
    const page = await fetch(`${srv.base}/decouvrir/`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type'), /text\/html/);
    const html = await page.text();
    assert.match(html, /<html lang="fr">/);
    assert.match(html, /<meta property="og:image" content="\/decouvrir\/img\/apercu\.jpg">/);
    // Démonstration (SEED_DEMO) : page indexable par défaut
    assert.match(html, /<meta name="robots" content="index, follow">/);
    // Pas de script ni de style en ligne (CSP stricte)
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/);
    assert.doesNotMatch(html, /\sstyle="/);
  });

  test('adresse publique : aperçu de lien et adresse canonique absolus', async () => {
    const { config } = await import('../server/config.js');
    const { siteMeta } = await import('../server/app.js');
    const html = '<meta name="robots" content="noindex, nofollow">\n  <meta property="og:image" content="/decouvrir/img/apercu.jpg">\n  <meta property="og:type" content="website">';
    const saved = { publicUrl: config.publicUrl, siteIndexable: config.siteIndexable };
    try {
      Object.assign(config, { publicUrl: 'https://aidesoin.exemple.fr', siteIndexable: false });
      const out = siteMeta(html);
      assert.match(out, /content="noindex, nofollow"/);
      assert.match(out, /og:image" content="https:\/\/aidesoin\.exemple\.fr\/decouvrir\/img\/apercu\.jpg"/);
      assert.match(out, /<link rel="canonical" href="https:\/\/aidesoin\.exemple\.fr\/decouvrir\/">/);
      assert.match(out, /og:url" content="https:\/\/aidesoin\.exemple\.fr\/decouvrir\/"/);
      Object.assign(config, { publicUrl: '', siteIndexable: true });
      const out2 = siteMeta(html);
      assert.match(out2, /content="index, follow"/);
      assert.doesNotMatch(out2, /canonical/);
    } finally {
      Object.assign(config, saved);
    }
  });

  test('le service worker ne met pas la page de présentation en cache, mais précharge les écrans', async () => {
    const sw = await (await fetch(`${srv.base}/sw.js`)).text();
    assert.doesNotMatch(sw, /\/decouvrir\//);
    for (const asset of ['/js/pages/help.js', '/js/core/news.js', '/js/core/pull-refresh.js', '/js/components/news-banner.js']) {
      assert.ok(sw.includes(`"${asset}"`), `${asset} absent du préchargement`);
    }
  });

  test('images de la page de présentation servies en WebP', async () => {
    const res = await fetch(`${srv.base}/decouvrir/img/tournee-360.webp`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'image/webp');
  });

  test('chaque fichier cité par la page (src et srcset, y compris la variante sombre) existe', async () => {
    const html = await (await fetch(`${srv.base}/decouvrir/`)).text();
    const urls = new Set();
    for (const [, v] of html.matchAll(/\ssrc="([^"]+)"/g)) urls.add(v);
    for (const [, v] of html.matchAll(/\ssrcset="([^"]+)"/g)) {
      for (const part of v.split(',')) urls.add(part.trim().split(/\s+/)[0]);
    }
    const local = [...urls].filter((u) => u.startsWith('/'));
    assert.ok(local.includes('/decouvrir/img/equipe-sombre-480.webp'), 'variante sombre de l\'illustration absente');
    for (const u of local) {
      const res = await fetch(`${srv.base}${u}`);
      assert.equal(res.status, 200, `${u} introuvable`);
    }
  });
});

describe('écran de connexion', () => {
  test('illustration servie en WebP et préchargée pour le hors-ligne', async () => {
    const res = await fetch(`${srv.base}/img/soins-ensemble.webp`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'image/webp');
    const sw = await (await fetch(`${srv.base}/sw.js`)).text();
    assert.ok(sw.includes('"/img/soins-ensemble.webp"'), 'illustration absente du préchargement');
  });
});

describe('nouveautés', () => {
  test('éditions bien formées, icônes existantes et liens internes', async () => {
    const { NEWS, LATEST_NEWS } = await import('../public/js/core/news.js');
    const { ICONS } = await import('../public/js/core/icons.js');
    assert.ok(NEWS.length >= 1);
    assert.equal(LATEST_NEWS, NEWS[0].id);
    const ids = NEWS.map((e) => e.id);
    assert.equal(new Set(ids).size, ids.length, 'identifiants en double');
    for (const ed of NEWS) {
      // L'identifiant est stocké dans les préférences (20 caractères au plus)
      assert.match(ed.id, /^\d{4}-\d{2}[a-z]?$/);
      assert.ok(ed.title && ed.items.length);
      for (const it of ed.items) {
        assert.ok(it.title && it.text, `élément incomplet dans ${ed.id}`);
        assert.ok(ICONS[it.icon], `icône inconnue : ${it.icon}`);
        if (it.href) assert.match(it.href, /^#\//);
      }
    }
  });
});

describe('démonstration en ligne (render.yaml)', () => {
  test('service cohérent avec package.json, la version de Node et la route de santé', async () => {
    const fs = await import('node:fs');
    const yaml = fs.readFileSync(new URL('../render.yaml', import.meta.url), 'utf8');
    const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    const field = (k) => yaml.match(new RegExp(`^\\s+${k}: (.+)$`, 'm'))?.[1].trim();
    assert.equal(field('runtime'), 'node');
    assert.equal(field('plan'), 'free');
    assert.equal(field('startCommand'), 'npm start');
    assert.ok(pkg.scripts.start, 'script « start » absent');
    assert.match(field('buildCommand'), /^npm ci\b/);
    assert.ok(fs.existsSync(new URL('../package-lock.json', import.meta.url)), 'npm ci exige package-lock.json');
    // Démonstration : données fictives, application derrière le proxy HTTPS de Render
    for (const [k, v] of [['NODE_ENV', 'production'], ['SEED_DEMO', '"1"'], ['TRUST_PROXY', '"1"']]) {
      assert.match(yaml, new RegExp(`- key: ${k}\\n\\s+value: ${v}\\n`), `${k} attendu à ${v}`);
    }
    // Aucune clé secrète dans le fichier
    assert.doesNotMatch(yaml, /VAPID_PRIVATE_KEY:\s*\S|value: [A-Za-z0-9_-]{40,}/);
    // Version de Node épinglée compatible avec « engines »
    const major = Number(fs.readFileSync(new URL('../.node-version', import.meta.url), 'utf8').trim().split('.')[0]);
    const min = Number(pkg.engines.node.match(/(\d+)/)[1]);
    assert.ok(major >= min, `.node-version (${major}) < engines (${pkg.engines.node})`);
    // La route de santé surveillée par Render répond
    const health = field('healthCheckPath');
    const r = await fetch(srv.base + health);
    assert.equal(r.status, 200);
    assert.equal((await r.json()).status, 'ok');
  });
});
