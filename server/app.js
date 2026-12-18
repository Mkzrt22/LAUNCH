// Construction de l'application Express (API + fichiers statiques de la PWA).
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import config from './config.js';
import { authenticate, requireAuth } from './lib/auth.js';
import { securityHeaders, csrfGuard, rateLimit } from './lib/security.js';
import { staticFiles, compressApi, staticImportGraph } from './lib/static.js';
import { sseHandler } from './lib/events.js';
import { HttpError } from './lib/util.js';
import { getSettings, q } from './db/index.js';

import authRoutes from './routes/auth.js';
import usersRoutes from './routes/users.js';
import residentsRoutes from './routes/residents.js';
import careRoutes from './routes/care.js';
import transmissionsRoutes from './routes/transmissions.js';
import observationsRoutes from './routes/observations.js';
import alertsRoutes from './routes/alerts.js';
import incidentsRoutes from './routes/incidents.js';
import woundsRoutes from './routes/wounds.js';
import assessmentsRoutes from './routes/assessments.js';
import scheduleRoutes from './routes/schedule.js';
import messagesRoutes from './routes/messages.js';
import protocolsRoutes from './routes/protocols.js';
import quizRoutes from './routes/quiz.js';
import dashboardRoutes from './routes/dashboard.js';
import settingsRoutes from './routes/settings.js';
import auditRoutes from './routes/audit.js';
import exportsRoutes from './routes/exports.js';
import pushRoutes from './routes/push.js';
import agendaRoutes from './routes/agenda.js';
import restraintRoutes from './routes/restraints.js';
import calendarRoutes, { icalFeed } from './routes/calendar.js';
import nutritionRoutes from './routes/nutrition.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('etag', 'strong');
  if (config.trustProxy) app.set('trust proxy', 1);

  app.use(securityHeaders);
  app.use(express.json({ limit: '1mb' }));
  app.use(authenticate);

  // Aucune réponse de l'API ne doit être mise en cache par un intermédiaire (données de santé)
  app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  app.use('/api', compressApi());

  // ── Routes publiques ────────────────────────────────────────────────
  app.get('/api/health', (req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));
  app.get('/api/settings/public', (req, res) => {
    const s = getSettings();
    res.json({ app_name: s.app_name, establishment_name: s.establishment.name, demo: config.seedDemo && !!q.get("SELECT 1 FROM users WHERE username = 'demo.as'") });
  });

  // Agenda personnel par abonnement (applications d'agenda : pas de session, jeton secret dans l'URL)
  app.get('/ical/:file', rateLimit({ windowMs: 60 * 1000, max: 30, message: 'Trop de requêtes' }), icalFeed);

  app.use('/api', csrfGuard);
  app.use('/api/auth', authRoutes);

  // ── Routes protégées ────────────────────────────────────────────────
  const api = express.Router();
  api.use(requireAuth);
  api.use(rateLimit({ windowMs: 60 * 1000, max: 600, key: (req) => `u${req.user.id}` }));
  api.get('/events', sseHandler);
  api.use('/users', usersRoutes);
  api.use('/residents', residentsRoutes);
  api.use('/care', careRoutes);
  api.use('/transmissions', transmissionsRoutes);
  api.use('/observations', observationsRoutes);
  api.use('/alerts', alertsRoutes);
  api.use('/incidents', incidentsRoutes);
  api.use('/wounds', woundsRoutes);
  api.use('/assessments', assessmentsRoutes);
  api.use('/schedule', scheduleRoutes);
  api.use('/comms', messagesRoutes);
  api.use('/protocols', protocolsRoutes);
  api.use('/quizzes', quizRoutes);
  api.use('/audit', auditRoutes);
  api.use('/exports', exportsRoutes);
  api.use('/push', pushRoutes);
  api.use('/agenda', agendaRoutes);
  api.use('/restraints', restraintRoutes);
  api.use('/calendar', calendarRoutes);
  api.use('/nutrition', nutritionRoutes);
  api.use('/', settingsRoutes);
  api.use('/', dashboardRoutes);
  app.use('/api', api);

  app.use('/api', (req, res, next) => next(new HttpError(404, 'Ressource introuvable')));

  // ── Interface (PWA) ─────────────────────────────────────────────────
  // Le service worker reçoit la liste des fichiers à mettre en cache et une version calculée
  // à partir de leur contenu : toute modification déclenche la mise à jour sur les appareils.
  let swCache = null;
  app.get('/sw.js', (req, res) => {
    if (!swCache || !config.isProd) swCache = buildServiceWorker();
    res.set({ 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-cache', 'Service-Worker-Allowed': '/' });
    res.send(swCache);
  });

  // Page de présentation (site vitrine), hors de l'application
  // (le routeur ignore la barre finale : on ne redirige que l'adresse sans barre)
  app.get('/decouvrir', (req, res, next) => (req.path.endsWith('/') ? next() : res.redirect(301, '/decouvrir/')));

  app.use(staticFiles(config.publicDir, {
    dev: !config.isProd,
    transform: { '/index.html': injectModulePreloads, '/decouvrir/index.html': siteMeta },
  }));

  // ── Gestion des erreurs ─────────────────────────────────────────────
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') err = new HttpError(400, 'JSON invalide');
    if (err.type === 'entity.too.large') err = new HttpError(413, 'Requête trop volumineuse');
    const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
    if (status >= 500) console.error(`[erreur] ${req.method} ${req.originalUrl}`, err);
    const message = status >= 500 && config.isProd ? 'Erreur interne du serveur' : err.message;
    if (req.originalUrl.startsWith('/api')) {
      res.status(status).json({ error: message, ...(err.details ? { details: err.details } : {}) });
    } else {
      res.status(status).type('text/plain').send(message);
    }
  });

  return app;
}

// La page de présentation (et ses captures d'écran) n'est pas mise en cache sur les appareils
const NOT_CACHED_DIRS = ['/decouvrir'];

function listAssets(dir, base = '') {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = `${base}/${entry.name}`;
    if (entry.isDirectory()) { if (!NOT_CACHED_DIRS.includes(rel)) out.push(...listAssets(path.join(dir, entry.name), rel)); }
    else if (!['/sw.js'].includes(rel) && !entry.name.startsWith('.')) out.push(rel);
  }
  return out;
}

// Précharge les modules importés statiquement par l'application : le navigateur les télécharge
// en parallèle au lieu de les découvrir un par un.
function injectModulePreloads(html) {
  const modules = staticImportGraph(config.publicDir, 'js/app.js').filter((m) => m !== 'js/app.js');
  const links = modules.map((m) => `  <link rel="modulepreload" href="/${m}">`).join('\n');
  return html.replace('</head>', `${links}\n</head>`);
}

/** Page de présentation : indexation et adresses absolues des aperçus de lien (réseaux sociaux, messageries) */
export function siteMeta(html) {
  let out = html;
  if (config.siteIndexable) out = out.replace('<meta name="robots" content="noindex, nofollow">', '<meta name="robots" content="index, follow">');
  if (config.publicUrl) {
    out = out
      .replace('<meta property="og:image" content="/', `<meta property="og:image" content="${config.publicUrl}/`)
      .replace('<meta property="og:type"', `<link rel="canonical" href="${config.publicUrl}/decouvrir/">\n  <meta property="og:url" content="${config.publicUrl}/decouvrir/">\n  <meta property="og:type"`);
  }
  return out;
}

function buildServiceWorker() {
  const assets = listAssets(config.publicDir).sort();
  const hash = crypto.createHash('sha256');
  for (const a of assets) hash.update(a).update(fs.readFileSync(path.join(config.publicDir, a)));
  const source = fs.readFileSync(path.join(config.publicDir, 'sw.js'), 'utf8');
  const version = hash.digest('hex').slice(0, 12);
  return `const VERSION = '${version}';\nconst ASSETS = ${JSON.stringify(assets)};\n${source}`;
}

export default createApp;
