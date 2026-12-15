// Service des fichiers de l'interface, sans dépendance : compression Brotli / gzip
// mise en cache en mémoire, ETag fort, réponses 304, et préchargement des modules
// JavaScript injecté dans index.html (évite la cascade de requêtes au premier chargement).
//
// Sur un téléphone en 4G, la compression divise par 4 à 5 le volume téléchargé.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};
const COMPRESSIBLE = new Set(['.html', '.js', '.mjs', '.css', '.svg', '.json', '.webmanifest', '.txt', '.xml']);

/** Choisit l'encodage préféré accepté par le client (br, puis gzip). */
export function pickEncoding(acceptEncoding = '') {
  const accepted = new Map();
  for (const part of String(acceptEncoding).toLowerCase().split(',')) {
    const [name, ...params] = part.trim().split(';').map((x) => x.trim());
    if (!name) continue;
    const qParam = params.find((p) => p.startsWith('q='));
    const q = qParam ? Number(qParam.slice(2)) : 1;
    accepted.set(name, Number.isFinite(q) ? q : 0);
  }
  const ok = (name) => (accepted.get(name) ?? (accepted.has('*') ? accepted.get('*') : 0)) > 0;
  if (ok('br')) return 'br';
  if (ok('gzip')) return 'gzip';
  return null;
}

function compress(buf, encoding, { fast = false } = {}) {
  if (encoding === 'br') {
    return zlib.brotliCompressSync(buf, {
      params: {
        [zlib.constants.BROTLI_PARAM_QUALITY]: fast ? 5 : 11,
        [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buf.length,
      },
    });
  }
  return zlib.gzipSync(buf, { level: fast ? 6 : 9 });
}

/** Liste des modules importés statiquement (récursivement) à partir d'un module d'entrée. */
export function staticImportGraph(publicDir, entry) {
  const seen = new Set();
  const visit = (rel) => {
    if (seen.has(rel)) return;
    const file = path.join(publicDir, rel);
    if (!fs.existsSync(file)) return;
    seen.add(rel);
    const src = fs.readFileSync(file, 'utf8');
    // import … from './x.js'  |  import './x.js'  |  export … from './x.js'  (pas les import() dynamiques)
    const re = /^\s*(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"](\.{1,2}\/[^'"]+)['"]/gm;
    let m;
    while ((m = re.exec(src))) {
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1]));
      visit(target);
    }
  };
  visit(entry);
  return [...seen];
}

/**
 * Crée le middleware de service des fichiers statiques.
 * @param {string} publicDir
 * @param {{ dev?: boolean, transform?: Record<string,(s:string)=>string> }} opts
 */
export function staticFiles(publicDir, { dev = false, transform = {} } = {}) {
  const root = path.resolve(publicDir);
  const cache = new Map(); // rel → entrée

  function load(rel, stat) {
    const file = path.join(root, rel);
    let body = fs.readFileSync(file);
    if (transform[rel]) body = Buffer.from(transform[rel](body.toString('utf8')), 'utf8');
    const ext = path.extname(rel).toLowerCase();
    const hash = crypto.createHash('sha1').update(body).digest('base64url').slice(0, 20);
    const entry = {
      rel,
      mtimeMs: stat.mtimeMs,
      body,
      type: TYPES[ext] || 'application/octet-stream',
      compressible: COMPRESSIBLE.has(ext) && body.length > 512,
      etag: `"${hash}"`,
      variants: {}, // encodage → Buffer (calculé à la première demande)
    };
    cache.set(rel, entry);
    return entry;
  }

  function resolve(urlPath) {
    let rel;
    try { rel = decodeURIComponent(urlPath); } catch { return null; }
    if (rel.includes('\0')) return null;
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.resolve(root, `.${rel}`);
    if (file !== root && !file.startsWith(root + path.sep)) return null;
    // Fichiers et dossiers cachés interdits
    if (path.relative(root, file).split(path.sep).some((seg) => seg.startsWith('.'))) return null;
    return { rel: `/${path.relative(root, file).split(path.sep).join('/')}`, file };
  }

  return function serveStatic(req, res, next) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const target = resolve(req.path);
    if (!target) return next();

    let entry = cache.get(target.rel);
    if (!entry || dev) {
      let stat;
      try { stat = fs.statSync(target.file); } catch { return next(); }
      if (!stat.isFile()) return next();
      if (!entry || entry.mtimeMs !== stat.mtimeMs) entry = load(target.rel, stat);
    }

    const encoding = entry.compressible ? pickEncoding(req.headers['accept-encoding']) : null;
    let body = entry.body;
    let etag = entry.etag;
    if (encoding) {
      if (!entry.variants[encoding]) entry.variants[encoding] = compress(entry.body, encoding, { fast: dev });
      const encoded = entry.variants[encoding];
      if (encoded.length < body.length) {
        body = encoded;
        etag = `${entry.etag.slice(0, -1)}-${encoding === 'br' ? 'br' : 'gz'}"`;
        res.setHeader('Content-Encoding', encoding);
      }
    }
    if (entry.compressible) res.setHeader('Vary', 'Accept-Encoding');
    res.setHeader('Content-Type', entry.type);
    res.setHeader('ETag', etag);
    // Toujours revalider : les mises à jour de l'application sont gérées par le service worker
    res.setHeader('Cache-Control', 'no-cache');

    const inm = req.headers['if-none-match'];
    if (inm && inm.split(',').map((s) => s.trim().replace(/^W\//, '')).includes(etag)) {
      res.removeHeader('Content-Encoding');
      res.statusCode = 304;
      return res.end();
    }
    res.setHeader('Content-Length', body.length);
    res.statusCode = 200;
    if (req.method === 'HEAD') return res.end();
    res.end(body);
  };
}

/**
 * Compresse les réponses de l'API (JSON, CSV) au-delà d'un certain volume.
 * Les flux SSE (/api/events) écrivent directement et ne passent pas par res.send.
 */
export function compressApi({ threshold = 1400 } = {}) {
  return function apiCompression(req, res, next) {
    const encoding = pickEncoding(req.headers['accept-encoding']);
    if (!encoding) return next();
    const send = res.send.bind(res);
    res.send = function compressedSend(body) {
      const type = res.getHeader('Content-Type');
      if (
        type && !res.getHeader('Content-Encoding') && req.method !== 'HEAD' &&
        (typeof body === 'string' || Buffer.isBuffer(body))
      ) {
        const buf = typeof body === 'string' ? Buffer.from(body, 'utf8') : body;
        if (buf.length >= threshold) {
          res.setHeader('Content-Encoding', encoding);
          res.setHeader('Vary', 'Accept-Encoding');
          return send(compress(buf, encoding, { fast: true }));
        }
      }
      return send(body);
    };
    next();
  };
}
