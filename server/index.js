// Point d'entrée du serveur AideSoin.
import config from './config.js';
import { open, close, q } from './db/index.js';
import { createApp } from './app.js';
import { purgeExpiredSessions } from './lib/auth.js';
import { runPeriodicChecks } from './lib/alerts.js';
import { closeAll } from './lib/events.js';
import { ensureInitialData } from './db/seed.js';
import { startScheduler, stopScheduler } from './lib/scheduler.js';

open();
await ensureInitialData();

const app = createApp();
const server = app.listen(config.port, () => {
  console.log(`\n  ✚ AideSoin démarré sur http://localhost:${config.port}  (${config.env})`);
  console.log(`    Base de données : ${config.dbPath}`);
  if (!config.isProd && q.get("SELECT 1 FROM users WHERE username = 'demo.as'")) {
    console.log('    Comptes de démonstration : voir README.md (mot de passe : Demo2026!)\n');
  }
});

// Tâches périodiques
const periodic = setInterval(() => {
  try {
    purgeExpiredSessions();
    const n = runPeriodicChecks();
    if (n) console.log(`[alertes] ${n} nouvelle(s) alerte(s) automatique(s)`);
  } catch (e) {
    console.error('[tâches périodiques]', e);
  }
}, config.periodicCheckMinutes * 60 * 1000);
setTimeout(() => { try { runPeriodicChecks(); } catch (e) { console.error(e); } }, 2000).unref();
// Rappels (agenda, surveillances) : vérifiés chaque minute
startScheduler();

function shutdown(signal) {
  console.log(`\n[${signal}] arrêt en cours…`);
  clearInterval(periodic);
  stopScheduler();
  closeAll();
  server.close(() => {
    close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
