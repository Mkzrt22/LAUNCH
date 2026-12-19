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
      await res.body?.cancel(); // la vidéo n'est pas téléchargée en entier
    }
  });
});

describe('vidéo de démonstration', () => {
  const MP4 = '/decouvrir/video/demo.mp4';

  test('lecteur sans lecture automatique ni préchargement, avec affiche, sous-titres et transcription', async () => {
    const html = await (await fetch(`${srv.base}/decouvrir/`)).text();
    const tag = html.match(/<video\b[^>]*>/)?.[0];
    assert.ok(tag, 'lecteur vidéo absent');
    assert.match(tag, /\scontrols\b/);
    assert.match(tag, /\spreload="none"/);
    assert.match(tag, /\splaysinline\b/);
    assert.doesNotMatch(tag, /\sautoplay\b/);
    assert.match(tag, /\sposter="\/decouvrir\/video\/demo-affiche\.webp"/);
    assert.match(html, /<source src="\/decouvrir\/video\/demo\.mp4" type="video\/mp4">/);
    assert.match(html, /<track kind="captions" src="\/decouvrir\/video\/demo\.fr\.vtt" srclang="fr" label="Français" default>/);
    assert.match(html, /<details class="transcript">/);
    // Le bouton de la présentation mène à la vidéo
    assert.match(html, /href="#video" data-play-video/);
    const poster = await fetch(`${srv.base}/decouvrir/video/demo-affiche.webp`);
    assert.equal(poster.status, 200);
    assert.equal(poster.headers.get('content-type'), 'image/webp');
  });

  test('sous-titres WebVTT : type, ordre chronologique, sans chevauchement, lignes courtes', async () => {
    const res = await fetch(`${srv.base}/decouvrir/video/demo.fr.vtt`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'text/vtt; charset=utf-8');
    const text = await res.text();
    assert.match(text, /^WEBVTT\n/);
    const secs = (s) => { const [h, m, x] = s.split(':'); return Number(h) * 3600 + Number(m) * 60 + Number(x); };
    const cues = [...text.matchAll(/^(\d{2}:\d{2}:\d{2}\.\d{3}) --> (\d{2}:\d{2}:\d{2}\.\d{3})[^\n]*\n((?:.+\n?)+)/gm)]
      .map(([, a, b, body]) => ({ start: secs(a), end: secs(b), lines: body.trim().split('\n') }));
    assert.ok(cues.length >= 10, `${cues.length} sous-titres`);
    let last = 0;
    for (const c of cues) {
      assert.ok(c.start >= last, `chevauchement à ${c.start}`);
      assert.ok(c.end > c.start);
      assert.ok(c.lines.length <= 2, 'plus de deux lignes');
      for (const l of c.lines) assert.ok(l.length <= 42, `ligne trop longue : ${l}`);
      last = c.end;
    }
    assert.ok(last < 94.1, 'sous-titre après la fin de la vidéo');
  });

  test('fichier MP4 servi par plages d\'octets (lecture sur iPhone, avance rapide)', async () => {
    const fs = await import('node:fs');
    const size = fs.statSync(new URL(`../public${MP4}`, import.meta.url)).size;
    const head = await fetch(`${srv.base}${MP4}`, { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(head.headers.get('content-type'), 'video/mp4');
    assert.equal(head.headers.get('accept-ranges'), 'bytes');
    assert.equal(Number(head.headers.get('content-length')), size);
    assert.equal(head.headers.get('content-encoding'), null);
    const etag = head.headers.get('etag');

    const first = await fetch(`${srv.base}${MP4}`, { headers: { Range: 'bytes=0-99' } });
    assert.equal(first.status, 206);
    assert.equal(first.headers.get('content-range'), `bytes 0-99/${size}`);
    const bytes = Buffer.from(await first.arrayBuffer());
    assert.equal(bytes.length, 100);
    assert.equal(bytes.subarray(4, 8).toString('latin1'), 'ftyp');

    const tail = await fetch(`${srv.base}${MP4}`, { headers: { Range: 'bytes=-10' } });
    assert.equal(tail.status, 206);
    assert.equal(tail.headers.get('content-range'), `bytes ${size - 10}-${size - 1}/${size}`);
    assert.equal((await tail.arrayBuffer()).byteLength, 10);

    const beyond = await fetch(`${srv.base}${MP4}`, { headers: { Range: `bytes=${size}-` } });
    assert.equal(beyond.status, 416);
    assert.equal(beyond.headers.get('content-range'), `bytes */${size}`);
    await beyond.arrayBuffer();

    // If-Range : plage accordée pour la même version, fichier entier sinon
    const same = await fetch(`${srv.base}${MP4}`, { headers: { Range: 'bytes=0-9', 'If-Range': etag } });
    assert.equal(same.status, 206);
    await same.arrayBuffer();
    const other = await fetch(`${srv.base}${MP4}`, { method: 'HEAD', headers: { Range: 'bytes=0-9', 'If-Range': '"autre"' } });
    assert.equal(other.status, 200);
    assert.equal(Number(other.headers.get('content-length')), size);

    const cached = await fetch(`${srv.base}${MP4}`, { headers: { 'If-None-Match': etag } });
    assert.equal(cached.status, 304);
  });

  test('MP4 optimisé pour le web : l\'index (moov) précède les données (mdat)', async () => {
    const res = await fetch(`${srv.base}${MP4}`, { headers: { Range: 'bytes=0-65535' } });
    const buf = Buffer.from(await res.arrayBuffer());
    const boxes = [];
    for (let i = 0; i + 8 <= buf.length && boxes.length < 8;) {
      const len = buf.readUInt32BE(i);
      boxes.push(buf.subarray(i + 4, i + 8).toString('latin1'));
      if (len < 8) break;
      i += len;
    }
    assert.equal(boxes[0], 'ftyp');
    assert.ok(boxes.includes('moov'), `boîtes lues : ${boxes.join(', ')}`);
    assert.ok(!boxes.includes('mdat') || boxes.indexOf('moov') < boxes.indexOf('mdat'));
  });

  test('lecture de l\'en-tête Range', async () => {
    const { parseRange } = await import('../server/lib/static.js');
    assert.deepEqual(parseRange('bytes=0-99', 1000), { start: 0, end: 99 });
    assert.deepEqual(parseRange('bytes=500-', 1000), { start: 500, end: 999 });
    assert.deepEqual(parseRange('bytes=-100', 1000), { start: 900, end: 999 });
    assert.deepEqual(parseRange('bytes=-5000', 1000), { start: 0, end: 999 });
    assert.deepEqual(parseRange('bytes=900-5000', 1000), { start: 900, end: 999 });
    assert.equal(parseRange('bytes=1000-', 1000), 'unsatisfiable');
    assert.equal(parseRange('bytes=-0', 1000), 'unsatisfiable');
    assert.equal(parseRange('bytes=0-', 0), 'unsatisfiable');
    // Ignorés : le fichier entier est envoyé
    for (const h of [undefined, '', 'bytes=5-3', 'bytes=0-1,5-6', 'items=0-5', 'bytes=-', 'bytes=a-b']) {
      assert.equal(parseRange(h, 1000), null, String(h));
    }
  });

  test('le service worker laisse passer la vidéo (plages d\'octets) sans la mettre en cache', async () => {
    const sw = await (await fetch(`${srv.base}/sw.js`)).text();
    assert.doesNotMatch(sw, /\/decouvrir\/video/);
    assert.match(sw, /req\.headers\.has\('range'\)/);
    assert.match(sw, /req\.destination === 'video'/);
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
