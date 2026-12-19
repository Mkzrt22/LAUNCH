// Enregistrement des séquences réelles de l'application (Chromium sans interface + capture CDP).
// Chaque séquence produit des images JPEG horodatées puis une vidéo 30 i/s à cadence fixe.
// Usage : BASE=http://localhost:3000 node record.cjs [séquence…]
// À lancer sur une démonstration fraîchement initialisée (SEED_DEMO=1, base neuve) : voir README.md.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const BASE = process.env.BASE || 'http://localhost:3000';
const WORK = process.env.VIDEO_WORK || path.join(__dirname, 'work');
const OUT = path.join(WORK, 'rec');
const ONLY = process.argv.slice(2);

// Indicateur de toucher (cercle qui s'estompe) et masquage de la pastille « Démo »
const INIT = `(() => {
  const ring = (x, y, size) => {
    const d = document.createElement('div');
    Object.assign(d.style, { position: 'fixed', left: (x - size / 2) + 'px', top: (y - size / 2) + 'px', width: size + 'px', height: size + 'px',
      borderRadius: '50%', background: 'rgba(15, 63, 54, 0.28)', border: '2px solid rgba(255, 255, 255, 0.95)',
      boxShadow: '0 0 0 1px rgba(15, 63, 54, 0.25), 0 4px 14px rgba(0, 0, 0, 0.18)', zIndex: '2147483647', pointerEvents: 'none' });
    document.documentElement.appendChild(d);
    d.animate([{ transform: 'scale(0.55)', opacity: 1 }, { transform: 'scale(1)', opacity: 1, offset: 0.35 }, { transform: 'scale(1.15)', opacity: 0 }],
      { duration: 650, easing: 'ease-out' }).onfinish = () => d.remove();
  };
  window.addEventListener('pointerdown', (e) => ring(e.clientX, e.clientY, window.__ringSize || 48), { capture: true, passive: true });
  const css = document.createElement('style');
  css.textContent = '.demo-pill{display:none!important}';
  document.addEventListener('DOMContentLoaded', () => document.head.appendChild(css));
})();`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Recorder {
  constructor(page, maxWidth, maxHeight) { this.page = page; this.maxWidth = maxWidth; this.maxHeight = maxHeight; }
  async start(name) {
    this.name = name;
    this.dir = path.join(OUT, name);
    fs.rmSync(this.dir, { recursive: true, force: true });
    fs.mkdirSync(this.dir, { recursive: true });
    this.frames = [];
    this.client = await this.page.context().newCDPSession(this.page);
    this.client.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
      const file = path.join(this.dir, `f${String(this.frames.length).padStart(5, '0')}.jpg`);
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
      this.frames.push({ file, t: metadata.timestamp });
      this.client.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    });
    this.t0 = Date.now() / 1000;
    await this.client.send('Page.startScreencast', { format: 'jpeg', quality: 95, maxWidth: this.maxWidth, maxHeight: this.maxHeight, everyNthFrame: 1 });
    await sleep(150);
  }
  async stop() {
    const t1 = Date.now() / 1000;
    await this.client.send('Page.stopScreencast');
    await this.client.detach();
    const fr = this.frames;
    if (!fr.length) throw new Error(`aucune image pour ${this.name}`);
    // Liste « concat » : chaque image dure jusqu'à la suivante ; la première commence au départ
    const lines = [];
    const start = Math.min(this.t0, fr[0].t);
    for (let i = 0; i < fr.length; i++) {
      const from = i === 0 ? start : fr[i].t;
      const to = i + 1 < fr.length ? fr[i + 1].t : t1;
      lines.push(`file '${path.basename(fr[i].file)}'`, `duration ${Math.max(0.001, to - from).toFixed(4)}`);
    }
    lines.push(`file '${path.basename(fr[fr.length - 1].file)}'`);
    fs.writeFileSync(path.join(this.dir, 'list.txt'), lines.join('\n') + '\n');
    const mp4 = path.join(OUT, `${this.name}.mp4`);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', path.join(this.dir, 'list.txt'),
      '-vf', 'fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2:in_range=pc:out_range=tv,format=yuv420p',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '12', mp4]);
    const dur = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mp4]).toString().trim();
    console.log(`${this.name} : ${fr.length} images, ${Number(dur).toFixed(2)} s`);
  }
}

// Défilement fluide (accélération puis décélération) jusqu'à une position
async function scrollTo(page, y, ms = 1200) {
  await page.evaluate(([target, dur]) => new Promise((res) => {
    const se = document.scrollingElement;
    const y0 = se.scrollTop;
    const y1 = Math.max(0, Math.min(target, se.scrollHeight - innerHeight));
    const t0 = performance.now();
    const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const step = (now) => { const k = Math.min(1, (now - t0) / dur); se.scrollTop = y0 + (y1 - y0) * ease(k); if (k < 1) requestAnimationFrame(step); else res(); };
    requestAnimationFrame(step);
  }), [y, ms]);
}

// Amène un élément à la hauteur voulue de l'écran (défilement fluide)
async function bring(page, locator, atY, ms = 1200) {
  const box = await locator.boundingBox();
  const cur = await page.evaluate(() => document.scrollingElement.scrollTop);
  await scrollTo(page, cur + box.y - atY, ms);
}

async function tap(page, locator, mobile = true) {
  const box = await locator.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  if (mobile) await page.touchscreen.tap(x, y);
  else { await page.mouse.move(x, y); await page.mouse.down(); await sleep(60); await page.mouse.up(); }
}

async function login(page, user) {
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.locator('form input').nth(0).fill(user);
  await page.locator('input[type="password"]').fill('Demo2026!');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await page.waitForFunction(() => !document.querySelector('.auth'), null, { timeout: 30000 });
  await page.waitForLoadState('networkidle');
  await sleep(800);
}

async function go(page, hash, wait = 900) {
  await page.evaluate((h) => { location.hash = h; }, hash);
  await page.waitForLoadState('networkidle');
  await sleep(wait);
  await page.evaluate(() => { document.scrollingElement.scrollTop = 0; });
  await sleep(200);
}

const want = (n) => !ONLY.length || ONLY.includes(n);

async function phone(browser) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true,
    locale: 'fr-FR', timezoneId: 'Europe/Paris', bypassCSP: true, colorScheme: 'light',
  });
  await ctx.addInitScript(INIT);
  const page = await ctx.newPage();
  await login(page, 'demo.as');
  // Bandeau de bienvenue fermé une fois pour toutes
  const close = page.locator('.news-banner button[aria-label="Fermer"]');
  if (await close.count()) { await close.click(); await sleep(400); }
  const rec = new Recorder(page, 390, 844);

  if (want('accueil')) {
    await go(page, '#/');
    await rec.start('accueil');
    await sleep(1600);
    await scrollTo(page, 260, 1800);
    await sleep(1700);
    await scrollTo(page, 560, 1800);
    await sleep(3000);
    await rec.stop();
  }

  if (want('tournee')) {
    await go(page, '#/tournee');
    const first = page.locator('button.task-check[aria-label^="Valider :"]').first();
    await rec.start('tournee');
    await sleep(1100);
    await bring(page, first, 470, 1300);
    await sleep(500);
    await tap(page, page.locator('button.task-check[aria-label^="Valider :"]').first());
    await sleep(1300);
    await tap(page, page.locator('button.task-check[aria-label^="Valider :"]').first());
    await sleep(1400);
    await scrollTo(page, 0, 1300);
    await sleep(2200);
    await rec.stop();
  }

  if (want('transmissions')) {
    await go(page, '#/transmissions');
    await rec.start('transmissions');
    await sleep(1100);
    await tap(page, page.getByRole('tab', { name: /À lire/ }));
    await sleep(1500);
    const lu = page.getByRole('button', { name: 'Lu', exact: true }).first();
    const box = await lu.boundingBox();
    if (box && box.y > 620) { await bring(page, lu, 560, 1300); await sleep(500); }
    await tap(page, page.getByRole('button', { name: 'Lu', exact: true }).first());
    await sleep(1500);
    await scrollTo(page, 0, 1100);
    await sleep(2600);
    await rec.stop();
  }

  if (want('surveillance')) {
    await go(page, '#/surveillance');
    await rec.start('surveillance');
    await sleep(900);
    const gouter = page.locator('button[aria-label="Goûter : 75 %"]').first();
    await bring(page, gouter, 520, 1200);
    await sleep(500);
    await tap(page, gouter);
    await sleep(1300);
    await scrollTo(page, 0, 900);
    await sleep(300);
    await tap(page, page.getByRole('tab', { name: 'Hydratation' }));
    await sleep(1300);
    const add = page.locator('button[aria-label^="Ajouter "][aria-label$=" mL"]').nth(1);
    const box = await add.boundingBox();
    if (box && box.y > 640) { await bring(page, add, 560, 1100); await sleep(400); }
    await tap(page, page.locator('button[aria-label^="Ajouter "][aria-label$=" mL"]').nth(1));
    await sleep(2800);
    await rec.stop();
  }

  if (want('alertes')) {
    await go(page, '#/alertes');
    await rec.start('alertes');
    await sleep(1500);
    const card = page.locator('main .card.tone-danger').first();
    await bring(page, card, 150, 2200);
    await sleep(4200);
    await rec.stop();
  }

  if (want('fin-de-poste')) {
    await go(page, '#/fin-de-poste');
    await rec.start('fin-de-poste');
    await sleep(2000);
    await scrollTo(page, 330, 2200);
    await sleep(4300);
    await rec.stop();
  }

  if (want('hors-ligne')) {
    await go(page, '#/tournee');
    const pending = page.locator('button.task-check[aria-label^="Valider :"]').first();
    const box = await pending.boundingBox();
    const cur = await page.evaluate(() => document.scrollingElement.scrollTop);
    await page.evaluate((y) => { document.scrollingElement.scrollTop = y; }, cur + box.y - 520);
    await sleep(500);
    await rec.start('hors-ligne');
    await sleep(900);
    await ctx.setOffline(true);
    await sleep(1600);
    await tap(page, page.locator('button.task-check[aria-label^="Valider :"]').first());
    await sleep(3600);
    await ctx.setOffline(false);
    await sleep(3800);
    await rec.stop();
  }
  await ctx.close();
}

async function desktop(browser) {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: 'fr-FR', timezoneId: 'Europe/Paris', bypassCSP: true, colorScheme: 'light',
  });
  await ctx.addInitScript(INIT + ';window.__ringSize = 40;');
  const page = await ctx.newPage();
  await login(page, 'demo.cadre');
  const close = page.locator('.news-banner button[aria-label="Fermer"]');
  if (await close.count()) { await close.click(); await sleep(400); }
  const rec = new Recorder(page, 1440, 900);

  if (want('planning')) {
    await go(page, '#/planning');
    await page.getByRole('tab', { name: 'Planning du service' }).click();
    await sleep(900);
    await rec.start('planning');
    await sleep(1800);
    await tap(page, page.getByRole('tab', { name: /Échanges/ }), false);
    await sleep(1500);
    await tap(page, page.getByRole('button', { name: "Valider l'échange" }).first(), false);
    await sleep(1100);
    await tap(page, page.locator('.modal').getByRole('button', { name: 'Valider', exact: true }), false);
    await sleep(2300);
    await rec.stop();
  }

  if (want('pilotage')) {
    await go(page, '#/pilotage', 1400);
    await rec.start('pilotage');
    await sleep(1400);
    await scrollTo(page, 380, 2200);
    await sleep(2800);
    await rec.stop();
  }
  await ctx.close();
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  try {
    if (['accueil', 'tournee', 'transmissions', 'surveillance', 'alertes', 'fin-de-poste', 'hors-ligne'].some(want)) await phone(browser);
    if (['planning', 'pilotage'].some(want)) await desktop(browser);
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
