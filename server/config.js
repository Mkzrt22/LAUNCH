// Configuration centrale de l'application (variables d'environnement + valeurs par défaut).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');

// Chargement du fichier .env s'il existe (fonction native de Node.js ≥ 21.7)
const envFile = path.join(ROOT_DIR, '.env');
if (fs.existsSync(envFile) && !process.env.AIDESOIN_SKIP_DOTENV) {
  try { process.loadEnvFile(envFile); } catch (e) { console.warn('[config] .env illisible :', e.message); }
}

const env = process.env;
const bool = (v, d = false) => (v === undefined || v === '' ? d : ['1', 'true', 'yes', 'oui'].includes(String(v).toLowerCase()));
const int = (v, d) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : d; };

const isProd = env.NODE_ENV === 'production';
/** Origine http(s) valide (« https://exemple.fr »), sinon chaîne vide */
function originOf(v) {
  try { const u = new URL(String(v || '').trim()); return ['http:', 'https:'].includes(u.protocol) ? u.origin : ''; } catch { return ''; }
}

export const config = {
  env: env.NODE_ENV || 'development',
  isProd,
  port: int(env.PORT, 3000),
  dbPath: env.DB_PATH || path.join(ROOT_DIR, 'data', 'aidesoin.db'),
  seedDemo: bool(env.SEED_DEMO, !isProd),
  adminPassword: env.ADMIN_PASSWORD || '',
  timezone: env.TZ_ESTABLISHMENT || 'Europe/Paris',
  sessionMaxHours: int(env.SESSION_MAX_HOURS, 12),
  sessionIdleMinutes: int(env.SESSION_IDLE_MINUTES, 60),
  cookieSecure: isProd ? true : bool(env.COOKIE_SECURE, false),
  trustProxy: bool(env.TRUST_PROXY, false),
  publicDir: path.join(ROOT_DIR, 'public'),
  // Adresse publique (aperçus de lien de la page de présentation) : PUBLIC_URL, ou celle fournie par Render
  publicUrl: originOf(env.PUBLIC_URL || env.RENDER_EXTERNAL_URL),
  // Page de présentation indexable par les moteurs de recherche : par défaut seulement en démonstration
  siteIndexable: bool(env.SITE_INDEXABLE, bool(env.SEED_DEMO, !isProd)),
  // Verrouillage du compte après N échecs de connexion pendant X minutes
  maxFailedLogins: 5,
  lockMinutes: 15,
  // Intervalle de vérification des règles d'alerte périodiques
  periodicCheckMinutes: 30,
  // Notifications push (Web Push). Les clés sont générées automatiquement si absentes.
  vapid: {
    enabled: bool(env.PUSH_ENABLED, true),
    publicKey: env.VAPID_PUBLIC_KEY || '',
    privateKey: env.VAPID_PRIVATE_KEY || '',
    // Contact de l'exploitant (mailto: ou https:), transmis aux services de push
    subject: env.VAPID_SUBJECT || '',
    // Hôtes de services de push supplémentaires autorisés (séparés par des virgules)
    extraHosts: (env.PUSH_EXTRA_HOSTS || '').split(',').map((s) => s.trim()).filter(Boolean),
  },
};

export default config;
