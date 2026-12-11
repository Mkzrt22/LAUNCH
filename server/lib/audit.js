// Journal d'audit : traçabilité des accès et des modifications (exigence données de santé).
import { q } from '../db/index.js';
import { nowIso } from './util.js';

/**
 * @param {import('express').Request|null} req
 * @param {string} action   ex. 'create', 'update', 'delete', 'view', 'login', 'login_failed'
 * @param {string} entity   ex. 'resident', 'transmission'
 * @param {string|number} entityId
 * @param {object} details  informations complémentaires (jamais de mot de passe)
 */
export function audit(req, action, entity = null, entityId = null, details = null, userId = undefined) {
  try {
    q.run(
      'INSERT INTO audit_log (user_id, action, entity, entity_id, details, ip, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      userId !== undefined ? userId : req?.user?.id ?? null,
      action,
      entity,
      entityId === null || entityId === undefined ? null : String(entityId),
      details ? JSON.stringify(details).slice(0, 4000) : null,
      req?.ip ?? null,
      nowIso(),
    );
  } catch (e) {
    console.error('[audit] échec écriture :', e.message);
  }
}

/** Liste des champs modifiés entre deux objets (pour le journal) */
export function diffFields(before, after) {
  const changed = {};
  for (const k of Object.keys(after)) {
    const a = before?.[k];
    const b = after[k];
    const na = a === undefined ? null : a;
    const nb = typeof b === 'boolean' ? (b ? 1 : 0) : (b !== null && typeof b === 'object' ? JSON.stringify(b) : b);
    if (String(na) !== String(nb)) changed[k] = true;
  }
  return Object.keys(changed);
}
