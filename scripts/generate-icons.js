// Génère les icônes PNG de la PWA à partir de public/icons/icon.svg.
// Nécessite Playwright (outil de développement, non installé en production) :
//   npx playwright install chromium   (une seule fois)
//   npm run icons
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const iconsDir = path.join(root, 'public', 'icons');
const svg = fs.readFileSync(path.join(iconsDir, 'icon.svg'), 'utf8');

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  try {
    ({ chromium } = createRequire(import.meta.url)('playwright')); // installation globale (NODE_PATH)
  } catch {
    console.error('Playwright est requis : npm i -D playwright && npx playwright install chromium');
    process.exit(1);
  }
}

// Icône « maskable » : le logo est réduit dans la zone de sécurité (80 %) sur un fond plein.
const maskable = svg
  .replace('<rect width="512" height="512" rx="112" fill="url(#g)"/>', '<rect width="512" height="512" fill="url(#g)"/><g transform="translate(51.2 51.2) scale(0.8)">')
  .replace('</svg>', '</g></svg>');

const targets = [
  ['icon-192.png', svg, 192],
  ['icon-512.png', svg, 512],
  ['icon-maskable-512.png', maskable, 512],
  ['apple-touch-icon.png', maskable, 180],
  // Badge monochrome affiché dans la barre d'état Android à côté des notifications
  ['badge-96.png', fs.readFileSync(path.join(iconsDir, 'badge.svg'), 'utf8'), 96],
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, source, size] of targets) {
  await page.setViewportSize({ width: size, height: size });
  const dataUrl = `data:image/svg+xml;base64,${Buffer.from(source).toString('base64')}`;
  await page.setContent(`<html><body style="margin:0;background:transparent"><img src="${dataUrl}" width="${size}" height="${size}"></body></html>`);
  await page.waitForLoadState('load');
  await page.screenshot({ path: path.join(iconsDir, name), omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  console.log(`✓ ${name} (${size}×${size})`);
}
await browser.close();
