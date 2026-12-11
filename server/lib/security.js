// En-têtes de sécurité, protection CSRF, limitation de débit.
import config from '../config.js';
import { HttpError } from './util.js';

/** En-têtes HTTP de sécurité (équivalent minimal de helmet) */
export function securityHeaders(req, res, next) {
  res.set({
    'Content-Security-Policy': [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self'",
      "img-src 'self' data: blob:",
      "font-src 'self'",
      "connect-src 'self'",
      "manifest-src 'self'",
      "worker-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
    ].join('; '),
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  });
  if (config.isProd) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
}

/**
 * Protection CSRF : toute requête modifiant des données doit
 *  - porter l'en-tête personnalisé X-Requested-With (impossible à envoyer cross-origin sans CORS),
 *  - et, si l'en-tête Origin est présent, provenir du même hôte.
 * Le cookie de session est en outre SameSite=Strict.
 */
export function csrfGuard(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('x-requested-with') !== 'AideSoin') {
    return next(new HttpError(403, 'Requête refusée (protection CSRF)'));
  }
  const origin = req.get('origin');
  if (origin) {
    try {
      const host = new URL(origin).host;
      if (host !== req.get('host')) return next(new HttpError(403, 'Origine non autorisée'));
    } catch {
      return next(new HttpError(403, 'Origine invalide'));
    }
  }
  next();
}

/** Limiteur de débit en mémoire (fenêtre glissante simple) */
export function rateLimit({ windowMs, max, key = (req) => req.ip, message = 'Trop de requêtes, réessayez plus tard.' }) {
  const hits = new Map();
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
  }, Math.min(windowMs, 60000));
  timer.unref();
  const middleware = (req, res, next) => {
    const k = key(req);
    const now = Date.now();
    let entry = hits.get(k);
    if (!entry || entry.reset < now) {
      entry = { count: 0, reset: now + windowMs };
      hits.set(k, entry);
    }
    entry.count++;
    res.set('RateLimit-Remaining', String(Math.max(0, max - entry.count)));
    if (entry.count > max) {
      res.set('Retry-After', String(Math.ceil((entry.reset - now) / 1000)));
      return next(new HttpError(429, message));
    }
    next();
  };
  middleware.reset = () => hits.clear();
  return middleware;
}
