// Calques fixes du montage (1920×1080), rendus par Chromium : fonds, téléphone, navigateur, titres.
// Usage : [DEMO_HOST=adresse] node layers.cjs [dossier_sortie]   (par défaut : <VIDEO_WORK>/layers)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const WORK = process.env.VIDEO_WORK || path.join(__dirname, 'work');
const OUT = process.argv[2] || path.join(WORK, 'layers');
// Adresse de la démonstration, affichée dans la barre du navigateur et sur l'écran de fin
const HOST = process.env.DEMO_HOST || 'aidesoin-demo.onrender.com';
const W = 1920;
const H = 1080;

// Géométrie partagée avec le compositeur
const PHONE = { screenX: 365, screenY: 96, screenW: 390, statusH: 44, appH: 844, radius: 46, bezel: 14 };
PHONE.appX = PHONE.screenX;
PHONE.appY = PHONE.screenY + PHONE.statusH;
PHONE.screenH = PHONE.statusH + PHONE.appH;
const DESK = { winX: 430, winY: 68, barH: 44, contentW: 1440, contentH: 900, radius: 14 };
DESK.contentX = DESK.winX;
DESK.contentY = DESK.winY + DESK.barH;

const logo = fs.readFileSync(path.join(ROOT, 'public/icons/icon.svg'), 'utf8').replace('<svg ', '<svg class="logo" ');

const BASE_CSS = `
  @font-face { font-family: 'InterV'; src: local('Inter'); }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: ${W}px; height: ${H}px; overflow: hidden; background: transparent; }
  body { font-family: 'Inter', sans-serif; -webkit-font-smoothing: antialiased; position: relative; }
  .display { font-family: 'Inter Display', 'Inter', sans-serif; }
`;

const phoneBg = () => `
  <style>
    .bg { position: absolute; inset: 0; background: linear-gradient(135deg, #f5fbf8 0%, #e8f4ef 55%, #dcefe7 100%); }
    .halo { position: absolute; width: 860px; height: 860px; border-radius: 50%; left: ${PHONE.screenX + PHONE.screenW / 2 - 430}px; top: ${H / 2 - 430}px;
      background: radial-gradient(circle, rgba(31,122,104,0.16) 0%, rgba(31,122,104,0.07) 45%, rgba(31,122,104,0) 70%); }
    .dot { position: absolute; border-radius: 50%; background: rgba(31,122,104,0.07); }
    .body { position: absolute; left: ${PHONE.screenX - PHONE.bezel}px; top: ${PHONE.screenY - PHONE.bezel}px;
      width: ${PHONE.screenW + 2 * PHONE.bezel}px; height: ${PHONE.screenH + 2 * PHONE.bezel}px; border-radius: ${PHONE.radius + PHONE.bezel}px;
      background: #1b2321; box-shadow: 0 40px 80px rgba(15,63,54,0.28), 0 12px 24px rgba(15,63,54,0.18); }
    .screen { position: absolute; left: ${PHONE.screenX}px; top: ${PHONE.screenY}px; width: ${PHONE.screenW}px; height: ${PHONE.screenH}px; background: #fff; border-radius: ${PHONE.radius}px; }
  </style>
  <div class="bg"></div><div class="halo"></div>
  <div class="dot" style="width:220px;height:220px;right:-60px;top:-70px"></div>
  <div class="dot" style="width:140px;height:140px;right:180px;bottom:-50px"></div>
  <div class="body"></div><div class="screen"></div>`;

// Cadre du téléphone posé par-dessus l'écran : bord arrondi, barre d'état, encoche
const phoneOver = () => {
  const x = PHONE.screenX - PHONE.bezel;
  const y = PHONE.screenY - PHONE.bezel;
  const w = PHONE.screenW + 2 * PHONE.bezel;
  const h = PHONE.screenH + 2 * PHONE.bezel;
  const r = PHONE.radius;
  const sx = PHONE.screenX; const sy = PHONE.screenY; const sw = PHONE.screenW; const sh = PHONE.screenH;
  const outer = `M${x + r + PHONE.bezel},${y} H${x + w - r - PHONE.bezel} A${r + PHONE.bezel},${r + PHONE.bezel} 0 0 1 ${x + w},${y + r + PHONE.bezel} V${y + h - r - PHONE.bezel} A${r + PHONE.bezel},${r + PHONE.bezel} 0 0 1 ${x + w - r - PHONE.bezel},${y + h} H${x + r + PHONE.bezel} A${r + PHONE.bezel},${r + PHONE.bezel} 0 0 1 ${x},${y + h - r - PHONE.bezel} V${y + r + PHONE.bezel} A${r + PHONE.bezel},${r + PHONE.bezel} 0 0 1 ${x + r + PHONE.bezel},${y} Z`;
  const inner = `M${sx + r},${sy} H${sx + sw - r} A${r},${r} 0 0 1 ${sx + sw},${sy + r} V${sy + sh - r} A${r},${r} 0 0 1 ${sx + sw - r},${sy + sh} H${sx + r} A${r},${r} 0 0 1 ${sx},${sy + sh - r} V${sy + r} A${r},${r} 0 0 1 ${sx + r},${sy} Z`;
  return `
  <style>
    .status { position: absolute; left: ${sx}px; top: ${sy}px; width: ${sw}px; height: ${PHONE.statusH}px; background: #ffffff;
      display: flex; align-items: center; justify-content: space-between; padding: 6px 30px 0 34px; font: 600 16px 'Inter', sans-serif; color: #111; }
    .island { position: absolute; left: ${sx + sw / 2 - 58}px; top: ${sy + 9}px; width: 116px; height: 32px; border-radius: 16px; background: #0b0f0e; }
    .icons { display: flex; gap: 6px; align-items: center; }
  </style>
  <div class="status"><span>15:30</span><span class="icons">
    <svg width="18" height="12" viewBox="0 0 18 12"><rect x="0" y="8" width="3" height="4" rx="1" fill="#111"/><rect x="5" y="5.5" width="3" height="6.5" rx="1" fill="#111"/><rect x="10" y="3" width="3" height="9" rx="1" fill="#111"/><rect x="15" y="0" width="3" height="12" rx="1" fill="#111"/></svg>
    <svg width="16" height="12" viewBox="0 0 16 12"><path d="M8 11.5 5.6 9a3.4 3.4 0 0 1 4.8 0zM2.8 6.2a7.4 7.4 0 0 1 10.4 0l-1.5 1.5a5.3 5.3 0 0 0-7.4 0zM0 3.4a11.3 11.3 0 0 1 16 0l-1.5 1.5a9.2 9.2 0 0 0-13 0z" fill="#111"/></svg>
    <svg width="27" height="13" viewBox="0 0 27 13"><rect x="0.5" y="0.5" width="22" height="12" rx="3.5" fill="none" stroke="#111" opacity="0.4"/><rect x="2" y="2" width="16" height="9" rx="2" fill="#111"/><rect x="24" y="4" width="2" height="5" rx="1" fill="#111" opacity="0.4"/></svg>
  </span></div>
  <div class="island"></div>
  <svg width="${W}" height="${H}" style="position:absolute;left:0;top:0"><path d="${outer} ${inner}" fill="#1b2321" fill-rule="evenodd"/>
    <path d="${outer}" fill="none" stroke="#2c3633" stroke-width="2"/></svg>`;
};

const deskBg = () => `
  <style>
    .bg { position: absolute; inset: 0; background: linear-gradient(135deg, #f5fbf8 0%, #e8f4ef 55%, #dcefe7 100%); }
    .dot { position: absolute; border-radius: 50%; background: rgba(31,122,104,0.07); }
    .win { position: absolute; left: ${DESK.winX}px; top: ${DESK.winY}px; width: ${DESK.contentW}px; height: ${DESK.barH + DESK.contentH}px;
      border-radius: ${DESK.radius}px; background: #fff; box-shadow: 0 40px 80px rgba(15,63,54,0.25), 0 10px 22px rgba(15,63,54,0.15); overflow: hidden; }
    .bar { height: ${DESK.barH}px; background: #edf2f0; border-bottom: 1px solid #dde5e2; display: flex; align-items: center; padding: 0 18px; gap: 8px; }
    .bar i { width: 13px; height: 13px; border-radius: 50%; display: inline-block; }
    .url { margin-left: 120px; flex: 0 1 560px; height: 28px; border-radius: 8px; background: #fff; border: 1px solid #dbe3e0; display: flex; align-items: center; gap: 8px; padding: 0 12px;
      font: 500 15px 'Inter', sans-serif; color: #4b5a56; }
  </style>
  <div class="bg"></div>
  <div class="dot" style="width:300px;height:300px;left:-120px;bottom:-110px"></div>
  <div class="dot" style="width:160px;height:160px;left:240px;top:-60px"></div>
  <div class="win"><div class="bar"><i style="background:#f26b5e"></i><i style="background:#f5bf4f"></i><i style="background:#5fc454"></i>
    <span class="url"><svg width="12" height="14" viewBox="0 0 12 14"><rect x="1" y="6" width="10" height="7.5" rx="1.6" fill="#6b7a76"/><path d="M3 6V4.2a3 3 0 0 1 6 0V6" fill="none" stroke="#6b7a76" stroke-width="1.6"/></svg>${HOST}</span></div></div>`;

// Coins arrondis du contenu de la fenêtre (posés par-dessus la capture)
const deskOver = () => {
  const x = DESK.contentX; const y = DESK.contentY + DESK.contentH; const r = DESK.radius;
  return `<svg width="${W}" height="${H}" style="position:absolute;left:0;top:0">
    <path d="M${x},${y - r} V${y} H${x + r} A${r},${r} 0 0 1 ${x},${y - r} Z" fill="#e4f1ec"/>
    <path d="M${x + DESK.contentW},${y - r} V${y} H${x + DESK.contentW - r} A${r},${r} 0 0 0 ${x + DESK.contentW},${y - r} Z" fill="#dff0e9"/></svg>`;
};

// Bloc de titre d'une scène (téléphone : colonne de droite ; ordinateur : colonne de gauche)
const sceneText = ({ eyebrow, title, sub, note, side }) => {
  const box = side === 'desk'
    ? `left: 70px; width: 330px;`
    : `left: 890px; width: 900px;`;
  const tSize = side === 'desk' ? 54 : 76;
  const sSize = side === 'desk' ? 27 : 36;
  return `
  <style>
    .block { position: absolute; ${box} top: 0; height: ${H}px; display: flex; flex-direction: column; justify-content: center; gap: 0; }
    .eyebrow { align-self: flex-start; font: 700 ${side === 'desk' ? 19 : 22}px 'Inter', sans-serif; letter-spacing: 0.14em; text-transform: uppercase; color: #1f7a68;
      background: rgba(31,122,104,0.11); padding: 9px 16px; border-radius: 999px; margin-bottom: 26px; }
    h1 { font: 700 ${tSize}px/1.07 'Inter Display', 'Inter', sans-serif; letter-spacing: -0.022em; color: #0f3f36; text-wrap: balance; }
    p { font: 500 ${sSize}px/1.38 'Inter', sans-serif; color: #3c5d55; margin-top: 26px; text-wrap: pretty; }
    .note { display: flex; align-items: center; gap: 14px; margin-top: 22px; font: 600 ${side === 'desk' ? 22 : 28}px 'Inter', sans-serif; color: #1f7a68; }
    .note svg { flex: none; }
  </style>
  <div class="block">
    <span class="eyebrow">${eyebrow}</span>
    <h1>${title}</h1>
    ${sub ? `<p>${sub}</p>` : ''}
    ${note ? `<div class="note"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#1f7a68" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>${note}</div>` : ''}
  </div>`;
};

const introText = () => `
  <style>
    .block { position: absolute; left: 118px; top: 0; height: ${H}px; width: 760px; display: flex; flex-direction: column; justify-content: center; color: #fff; }
    .brand { display: flex; align-items: center; gap: 26px; }
    .logo { width: 116px; height: 116px; filter: drop-shadow(0 10px 24px rgba(0,0,0,0.25)); }
    .name { font: 700 112px/1 'Inter Display', 'Inter', sans-serif; letter-spacing: -0.03em; }
    p { font: 500 44px/1.3 'Inter', sans-serif; margin-top: 34px; color: rgba(255,255,255,0.92); text-wrap: balance; }
    .line { width: 96px; height: 6px; border-radius: 3px; background: #8fdcc3; margin-top: 40px; }
  </style>
  <div class="block"><div class="brand">${logo}<span class="name">AideSoin</span></div>
    <p>L'application des équipes soignantes en EHPAD</p><span class="line"></span></div>`;

const outroText = () => `
  <style>
    .block { position: absolute; left: 118px; top: 0; height: ${H}px; width: 740px; display: flex; flex-direction: column; justify-content: center; color: #fff; }
    .brand { display: flex; align-items: center; gap: 18px; }
    .logo { width: 72px; height: 72px; filter: drop-shadow(0 8px 18px rgba(0,0,0,0.25)); }
    .name { font: 700 64px/1 'Inter Display', 'Inter', sans-serif; letter-spacing: -0.03em; }
    h1 { font: 700 62px/1.1 'Inter Display', 'Inter', sans-serif; letter-spacing: -0.02em; margin-top: 40px; text-wrap: balance; }
    .cta { align-self: flex-start; margin-top: 46px; background: #fff; color: #155a4c; font: 700 36px 'Inter', sans-serif; padding: 20px 34px; border-radius: 18px;
      box-shadow: 0 14px 30px rgba(0,0,0,0.22); display: flex; align-items: center; gap: 14px; }
    .url { margin-top: 22px; font: 600 34px 'Inter', sans-serif; color: #a9ead5; letter-spacing: 0.005em; }
    .fine { margin-top: 10px; font: 500 24px 'Inter', sans-serif; color: rgba(255,255,255,0.78); }
  </style>
  <div class="block"><div class="brand">${logo}<span class="name">AideSoin</span></div>
    <h1>Moins de papier, plus de temps pour les résidents.</h1>
    <span class="cta">Essayez la démo<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#155a4c" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></svg></span>
    <span class="url">${HOST}</span>
    <span class="fine">Comptes de démonstration en un clic · données fictives</span></div>`;

const SCENES = {
  s2: { eyebrow: 'Accueil', title: "Sa journée en un coup d'œil", sub: 'Poste, résidents et soins à faire, dès la connexion.' },
  s3: { eyebrow: 'Tournée', title: 'Un toucher pour valider un soin', sub: "L'heure et le nom du soignant sont enregistrés." },
  s4: { eyebrow: 'Transmissions ciblées', title: "L'équipe informée en temps réel", sub: "Chacun voit ce qu'il lui reste à lire." },
  s5: { eyebrow: 'Surveillance', title: 'Repas, hydratation, élimination', sub: 'Noté en un instant, au plus près du résident.' },
  s6: { eyebrow: 'Alertes', title: "Selon les seuils de l'établissement", sub: "Une alerte prévient l'équipe quand une valeur les dépasse." },
  s7: { eyebrow: 'Fin de poste', title: 'Avant de partir', sub: 'Ce qui reste à faire, pour bien préparer la relève.' },
  s8: { eyebrow: 'Encadrement', title: 'Organiser et piloter', sub: 'Planning du service, échanges de postes, indicateurs.', side: 'desk' },
  s9: { eyebrow: 'Hors ligne', title: 'Même sans réseau', sub: 'Les saisies sont conservées, puis envoyées au retour du réseau.', note: 'Des droits adaptés à chaque rôle' },
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const render = async (name, html, transparent) => {
    await page.setContent(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>${BASE_CSS}</style></head><body>${html}</body></html>`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(OUT, `${name}.png`), omitBackground: transparent });
  };
  await render('bg-phone', phoneBg(), false);
  await render('over-phone', phoneOver(), true);
  await render('bg-desk', deskBg(), false);
  await render('over-desk', deskOver(), true);
  await render('text-intro', introText(), true);
  await render('text-outro', outroText(), true);
  for (const [k, v] of Object.entries(SCENES)) await render(`text-${k}`, sceneText({ ...v, side: v.side || 'phone' }), true);
  fs.writeFileSync(path.join(OUT, 'layout.json'), JSON.stringify({ PHONE, DESK, SCENES }, null, 1));
  await browser.close();
  console.log('calques prêts');
})().catch((e) => { console.error(e); process.exit(1); });
