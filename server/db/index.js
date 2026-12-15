// Accès à la base SQLite (module natif node:sqlite, aucune dépendance compilée).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import config from '../config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_VERSION = 2;

// Valeurs par défaut des paramètres de l'établissement
export const DEFAULT_SETTINGS = {
  app_name: 'AideSoin',
  establishment: {
    name: 'EHPAD de démonstration',
    address: '',
    phone: '',
    finess: '',
    emergency_phone: '15',
    on_call_phone: '',
  },
  shifts: [
    { code: 'M', label: 'Matin', start: '06:45', end: '14:15', color: '#e8a317', kind: 'travail' },
    { code: 'S', label: 'Soir', start: '13:45', end: '21:15', color: '#2f6fc6', kind: 'travail' },
    { code: 'N', label: 'Nuit', start: '21:00', end: '07:00', color: '#5b4b9a', kind: 'travail' },
    { code: 'J', label: 'Journée', start: '08:30', end: '16:30', color: '#23845a', kind: 'travail' },
    { code: 'F', label: 'Formation', start: '09:00', end: '17:00', color: '#0b7a7c', kind: 'formation' },
    { code: 'R', label: 'Repos', color: '#b7c3c9', kind: 'repos' },
    { code: 'CA', label: 'Congés', color: '#8bc34a', kind: 'absence' },
    { code: 'MA', label: 'Arrêt maladie', color: '#e57373', kind: 'absence' },
  ],
  slots: {
    matin: { label: 'Matin', start: '06:45', end: '11:30' },
    midi: { label: 'Midi', start: '11:30', end: '14:00' },
    apres_midi: { label: 'Après-midi', start: '14:00', end: '18:00' },
    soir: { label: 'Soir', start: '18:00', end: '21:30' },
    nuit: { label: 'Nuit', start: '21:30', end: '06:45' },
  },
  thresholds: {
    temp_high: 38, temp_critical: 39, temp_low: 35.5,
    spo2_low: 94, spo2_critical: 90,
    sys_high: 180, sys_critical: 200, sys_low: 90, dia_high: 110,
    pulse_high: 120, pulse_low: 45,
    gly_low: 0.7, gly_high: 3.0,
    pain: 4, pain_critical: 7,
    resp_high: 25,
    weight_loss_pct_month: 5,
    no_stool_days: 3,
    hydration_min_ml: 1000,
    meal_min_pct: 50,
    falls_30_days: 2,
  },
  security: {
    idle_lock_minutes: 10,
    transmission_edit_hours: 24,
  },
  notifications: {
    // Afficher le détail (motif d'alerte, extrait de message) dans les notifications push.
    // Désactivé par défaut : l'écran verrouillé d'un téléphone peut être vu par d'autres personnes.
    show_details: false,
  },
};

let db = null;
const stmtCache = new Map();
let txDepth = 0;

// node:sqlite n'accepte ni undefined ni booléens : on normalise les paramètres
function norm(params) {
  return params.map((p) => {
    if (p === undefined) return null;
    if (p === true) return 1;
    if (p === false) return 0;
    if (p !== null && typeof p === 'object' && !(p instanceof Uint8Array)) return JSON.stringify(p);
    return p;
  });
}

function stmt(sql) {
  let s = stmtCache.get(sql);
  if (!s) {
    s = db.prepare(sql);
    stmtCache.set(sql, s);
  }
  return s;
}

// Conversion des objets à prototype nul renvoyés par node:sqlite en objets JS classiques
const plain = (row) => (row ? { ...row } : row);

export function open(dbPath = config.dbPath) {
  if (db) return db;
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  migrate();
  return db;
}

export function close() {
  if (db) {
    stmtCache.clear();
    db.close();
    db = null;
  }
}

/** Ajoute une colonne absente d'une table existante (migration idempotente) */
function ensureColumn(table, column, definition) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!columns.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}

function migrate() {
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  db.exec(schema);
  const row = db.prepare('SELECT version FROM schema_version LIMIT 1').get();
  if (!row) db.prepare('INSERT INTO schema_version (version) VALUES (?)').run(SCHEMA_VERSION);
  // Version 2 : taille et poids habituel (suivi nutritionnel). CREATE TABLE IF NOT EXISTS ne modifie pas
  // une table existante : les colonnes ajoutées depuis sont créées ici, sans perte de données.
  ensureColumn('residents', 'height_cm', 'REAL');
  ensureColumn('residents', 'height_source', 'TEXT');
  ensureColumn('residents', 'usual_weight_kg', 'REAL');
  if (row && row.version < SCHEMA_VERSION) db.prepare('UPDATE schema_version SET version = ?').run(SCHEMA_VERSION);
  // Paramètres par défaut manquants
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)').run(key, JSON.stringify(value));
  }
}

export const q = {
  get(sql, ...params) { return plain(stmt(sql).get(...norm(params))); },
  all(sql, ...params) { return stmt(sql).all(...norm(params)).map(plain); },
  run(sql, ...params) {
    const r = stmt(sql).run(...norm(params));
    return { changes: Number(r.changes), id: Number(r.lastInsertRowid) };
  },
  exec(sql) { db.exec(sql); },
  // Transaction (réentrante grâce aux SAVEPOINT)
  tx(fn) {
    const name = `sp_${txDepth}`;
    db.exec(txDepth === 0 ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${name}`);
    txDepth++;
    try {
      const result = fn();
      txDepth--;
      db.exec(txDepth === 0 ? 'COMMIT' : `RELEASE ${name}`);
      return result;
    } catch (err) {
      txDepth--;
      db.exec(txDepth === 0 ? 'ROLLBACK' : `ROLLBACK TO ${name}`);
      throw err;
    }
  },
  // Construction d'un INSERT à partir d'un objet
  insert(table, obj) {
    const keys = Object.keys(obj);
    const sql = `INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`;
    return q.run(sql, ...keys.map((k) => obj[k])).id;
  },
  // Construction d'un UPDATE à partir d'un objet
  update(table, id, obj) {
    const keys = Object.keys(obj);
    if (!keys.length) return 0;
    const sql = `UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`;
    return q.run(sql, ...keys.map((k) => obj[k]), id).changes;
  },
};

// ── Paramètres ─────────────────────────────────────────────────────────
export function getSettings() {
  const rows = q.all('SELECT key, value FROM settings');
  const out = structuredClone(DEFAULT_SETTINGS);
  for (const r of rows) {
    try {
      const v = JSON.parse(r.value);
      out[r.key] = (v && typeof v === 'object' && !Array.isArray(v) && out[r.key] && !Array.isArray(out[r.key]))
        ? { ...out[r.key], ...v }
        : v;
    } catch { /* valeur corrompue : on garde la valeur par défaut */ }
  }
  return out;
}

export function getSetting(key) {
  return getSettings()[key];
}

export function setSetting(key, value) {
  q.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, JSON.stringify(value));
}

export default { open, close, q, getSettings, getSetting, setSetting };
