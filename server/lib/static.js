// Service des fichiers de l'interface, sans dépendance : compression Brotli / gzip
// mise en cache en mémoire, ETag fort, réponses 304, et préchargement des modules
// JavaScript injecté dans index.html (évite la cascade de requêtes au premier chargement).
// Les vidéos sont lues sur le disque par plages d'octets (requêtes Range, réponses 206).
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
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.vtt': 'text/vtt; charset=utf-8',
};
const COMPRESSIBLE = new Set(['.html', '.js', '.mjs', '.css', '.svg', '.json', '.webmanifest', '.txt', '.xml', '.vtt']);
// Vidéos : ni mises en mémoire ni compressées, mais servies par plages d'octets.
// Safari (iPhone, iPad, Mac) refuse de lire une vidéo sans réponses 206, et la barre
// de lecture permet d'avancer sans attendre la fin du téléchargement.
const STREAMED = new Set(['.mp4', '.webm']);

/**
 * Lit un en-tête Range à une seule plage d'octets (« bytes=0-499 », « bytes=500- », « bytes=-500 »).
 * Renvoie { start, end } (bornes incluses), null si l'en-tête est absent, invalide ou demande
 * plusieurs plages (le fichier entier est alors envoyé), ou 'unsatisfiable' si la plage
 * est hors du fichier (réponse 416).
 */
export function parseRange(header, size) {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header).trim());
  if (!m || (m[1] === '' && m[2] === '')) return null;
  let start;
  let end;
  if (m[1] === '') {
    const suffix = Number(m[2]); // les derniers octets du fichier
    if (suffix === 0) return 'unsatisfiable';
    start = Math.max(size - suffix, 0);
    end = size - 1;
  } else {
    start = Number(m[1]);
    if (m[2] !== '' && Number(m[2]) < start) return null;
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start >= size) return 'unsatisfiable';
  return { start, end };
}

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
    const ext = path.extname(rel).toLowerCase();
    if (STREAMED.has(ext)) {
      // Lu sur le disque à chaque requête ; ETag tiré de la taille et de la date du fichier
      const entry = {
        rel,
        file,
        mtimeMs: stat.mtimeMs,
        size: stat.size,
        body: null,
        type: TYPES[ext],
        compressible: false,
        etag: `"${stat.size.toString(36)}-${Math.floor(stat.mtimeMs).toString(36)}"`,
      };
      cache.set(rel, entry);
      return entry;
    }
    let body = fs.readFileSync(file);
    if (transform[rel]) body = Buffer.from(transform[rel](body.toString('utf8')), 'utf8');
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
    // Une vidéo n'est pas gardée en mémoire : sa taille et sa date sont relues à chaque requête
    if (!entry || dev || entry.body === null) {
      let stat;
      try { stat = fs.statSync(target.file); } catch { return next(); }
      if (!stat.isFile()) return next();
      if (!entry || entry.mtimeMs !== stat.mtimeMs || (entry.body === null && entry.size !== stat.size)) entry = load(target.rel, stat);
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
    if (entry.body === null) return sendRanges(req, res, entry);
    res.setHeader('Content-Length', body.length);
    res.statusCode = 200;
    if (req.method === 'HEAD') return res.end();
    res.end(body);
  };
}

/** Vidéo : fichier entier (200) ou plage demandée (206), lus en flux depuis le disque. */
function sendRanges(req, res, entry) {
  res.setHeader('Accept-Ranges', 'bytes');
  let start = 0;
  let end = entry.size - 1;
  // If-Range : la plage ne vaut que pour la version connue du client, sinon tout le fichier
  const ifRange = req.headers['if-range'];
  const range = !ifRange || ifRange.trim() === entry.etag ? parseRange(req.headers.range, entry.size) : null;
  if (range === 'unsatisfiable') {
    res.setHeader('Content-Range', `bytes */${entry.size}`);
    res.statusCode = 416;
    return res.end();
  }
  if (range) {
    ({ start, end } = range);
    res.statusCode = 206;
    res.setHeader('Content-Range', `bytes ${start}-${end}/${entry.size}`);
  } else {
    res.statusCode = 200;
  }
  res.setHeader('Content-Length', Math.max(end - start + 1, 0));
  if (req.method === 'HEAD' || entry.size === 0) return res.end();
  const stream = fs.createReadStream(entry.file, { start, end });
  stream.on('error', (err) => res.destroy(err));
  res.on('close', () => stream.destroy());
  stream.pipe(res);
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
