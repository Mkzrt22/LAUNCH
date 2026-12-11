// Validation des données reçues par l'API (sans dépendance externe).
//
// Un schéma est un objet { champ: spec } où spec contient :
//   type      : 'string' | 'text' | 'int' | 'number' | 'bool' | 'date' | 'time' | 'datetime' | 'enum' | 'array' | 'json'
//   required  : champ obligatoire (ignoré en mode partiel)
//   nullable  : accepte null / chaîne vide (convertie en null)
//   min / max : bornes (longueur pour les chaînes, valeur pour les nombres, taille pour les tableaux)
//   values    : valeurs autorisées (type enum)
//   of        : spec des éléments (type array)
//   label     : libellé lisible pour les messages d'erreur
//   default   : valeur par défaut si absent (hors mode partiel)
import { HttpError } from './util.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function fail(field, spec, msg) {
  const name = spec.label || field;
  throw new HttpError(400, `« ${name} » : ${msg}`, { field });
}

function isValidDate(s) {
  if (!DATE_RE.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function coerce(field, spec, raw) {
  if (raw === null || raw === undefined || (raw === '' && spec.type !== 'string' && spec.type !== 'text') || (raw === '' && spec.nullable)) {
    if (spec.nullable || !spec.required) return null;
    fail(field, spec, 'valeur obligatoire');
  }
  switch (spec.type) {
    case 'string':
    case 'text': {
      if (typeof raw !== 'string' && typeof raw !== 'number') fail(field, spec, 'texte attendu');
      const s = String(raw).trim();
      const max = spec.max ?? (spec.type === 'text' ? 10000 : 255);
      if (s.length > max) fail(field, spec, `${max} caractères maximum`);
      if (spec.min && s.length < spec.min) fail(field, spec, `${spec.min} caractères minimum`);
      if (spec.pattern && !spec.pattern.test(s)) fail(field, spec, 'format invalide');
      if (s === '' && spec.required) fail(field, spec, 'valeur obligatoire');
      return s === '' && spec.nullable ? null : s;
    }
    case 'int':
    case 'number': {
      const n = typeof raw === 'number' ? raw : Number(String(raw).replace(',', '.'));
      if (!Number.isFinite(n)) fail(field, spec, 'nombre attendu');
      if (spec.type === 'int' && !Number.isInteger(n)) fail(field, spec, 'nombre entier attendu');
      if (spec.min !== undefined && n < spec.min) fail(field, spec, `minimum ${spec.min}`);
      if (spec.max !== undefined && n > spec.max) fail(field, spec, `maximum ${spec.max}`);
      return n;
    }
    case 'bool':
      if (typeof raw === 'boolean') return raw;
      if (raw === 1 || raw === '1' || raw === 'true') return true;
      if (raw === 0 || raw === '0' || raw === 'false') return false;
      return fail(field, spec, 'oui/non attendu');
    case 'date':
      if (typeof raw !== 'string' || !isValidDate(raw)) fail(field, spec, 'date invalide (AAAA-MM-JJ)');
      return raw;
    case 'time':
      if (typeof raw !== 'string' || !TIME_RE.test(raw)) fail(field, spec, 'heure invalide (HH:MM)');
      return raw;
    case 'datetime': {
      if (typeof raw !== 'string') fail(field, spec, 'date/heure invalide');
      const t = Date.parse(raw);
      if (Number.isNaN(t)) fail(field, spec, 'date/heure invalide');
      return new Date(t).toISOString();
    }
    case 'enum':
      if (!spec.values.includes(raw)) fail(field, spec, `valeur non autorisée (${spec.values.join(', ')})`);
      return raw;
    case 'array': {
      if (!Array.isArray(raw)) fail(field, spec, 'liste attendue');
      if (spec.max !== undefined && raw.length > spec.max) fail(field, spec, `${spec.max} éléments maximum`);
      if (spec.min !== undefined && raw.length < spec.min) fail(field, spec, `${spec.min} éléments minimum`);
      return spec.of ? raw.map((x, i) => coerce(`${field}[${i}]`, { ...spec.of, label: `${spec.label || field} n°${i + 1}`, required: true }, x)) : raw;
    }
    case 'json':
      if (spec.max !== undefined && JSON.stringify(raw).length > spec.max) fail(field, spec, 'contenu trop volumineux');
      return raw;
    default:
      throw new Error(`Type de validation inconnu : ${spec.type}`);
  }
}

/**
 * Valide `data` selon `schema`. Retourne un nouvel objet ne contenant que les champs du schéma.
 * @param {object} options { partial: true } pour les mises à jour partielles (PATCH)
 */
export function validate(schema, data, { partial = false } = {}) {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new HttpError(400, 'Corps de requête JSON invalide');
  }
  const out = {};
  for (const [field, spec] of Object.entries(schema)) {
    const present = Object.prototype.hasOwnProperty.call(data, field) && data[field] !== undefined;
    if (!present) {
      if (partial) continue;
      if (spec.default !== undefined) { out[field] = typeof spec.default === 'function' ? spec.default() : spec.default; continue; }
      if (spec.required) fail(field, spec, 'valeur obligatoire');
      continue;
    }
    out[field] = coerce(field, spec, data[field]);
  }
  return out;
}

/** Lecture sûre d'un identifiant numérique dans l'URL */
export function idParam(value, label = 'identifiant') {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, `${label} invalide`);
  return n;
}

export const isDate = isValidDate;
