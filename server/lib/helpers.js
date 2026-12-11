// Fonctions d'accès aux données réutilisées par plusieurs routes.
import { q } from '../db/index.js';
import { HttpError, parseJson, age } from './util.js';

export function residentOr404(id) {
  const r = q.get('SELECT * FROM residents WHERE id = ?', id);
  if (!r) throw new HttpError(404, 'Résident introuvable');
  return r;
}

export function residentLabel(r) {
  if (!r) return '';
  return `${r.last_name.toUpperCase()} ${r.first_name}${r.room ? ` (ch. ${r.room})` : ''}`;
}

/** Formate une ligne résident pour l'API */
export function formatResident(r) {
  if (!r) return r;
  return {
    ...r,
    devices: parseJson(r.devices, []),
    advance_directives: !!r.advance_directives,
    archived: !!r.archived,
    age: age(r.birth_date),
  };
}

/** Sous-requête SQL standard donnant le nom de l'auteur */
export const AUTHOR_SQL = "(u.first_name || ' ' || u.last_name)";
