// Paramètres de l'établissement, secteurs et référentiels.
import { Router } from 'express';
import { q, getSettings, setSetting, DEFAULT_SETTINGS } from '../db/index.js';
import { requirePerm } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { broadcast } from '../lib/events.js';
import { validate, idParam } from '../lib/validate.js';
import { HttpError } from '../lib/util.js';
import { meta } from '../lib/catalog.js';
import config from '../config.js';

const router = Router();

export function publicSettings() {
  const s = getSettings();
  return {
    app_name: s.app_name,
    timezone: config.timezone,
    establishment: s.establishment,
    shifts: s.shifts,
    slots: s.slots,
    thresholds: s.thresholds,
    security: { idle_lock_minutes: s.security.idle_lock_minutes, transmission_edit_hours: s.security.transmission_edit_hours },
  };
}

/** Référentiels + paramètres publics + secteurs : chargés une fois au démarrage de l'interface */
router.get('/meta', (req, res) => {
  res.json({
    ...meta(),
    settings: publicSettings(),
    sectors: q.all('SELECT * FROM sectors WHERE active = 1 ORDER BY position, name'),
  });
});

router.get('/settings', requirePerm('settings.manage'), (req, res) => res.json(getSettings()));

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const COLOR = /^#[0-9a-fA-F]{6}$/;

router.put('/settings', requirePerm('settings.manage'), (req, res) => {
  const body = req.body || {};
  const changed = [];
  if (body.app_name !== undefined) {
    const v = validate({ app_name: { type: 'string', required: true, max: 40, label: "Nom de l'application" } }, body);
    setSetting('app_name', v.app_name); changed.push('app_name');
  }
  if (body.establishment !== undefined) {
    const v = validate({
      name: { type: 'string', required: true, max: 160, label: "Nom de l'établissement" },
      address: { type: 'string', nullable: true, max: 300, label: 'Adresse' },
      phone: { type: 'string', nullable: true, max: 30, label: 'Téléphone' },
      finess: { type: 'string', nullable: true, max: 20, label: 'N° FINESS' },
      emergency_phone: { type: 'string', nullable: true, max: 30, label: "Numéro d'urgence" },
      on_call_phone: { type: 'string', nullable: true, max: 30, label: "Téléphone de l'astreinte" },
    }, body.establishment);
    setSetting('establishment', v); changed.push('establishment');
  }
  if (body.shifts !== undefined) {
    if (!Array.isArray(body.shifts) || !body.shifts.length || body.shifts.length > 20) throw new HttpError(400, 'Liste des postes invalide');
    const shifts = body.shifts.map((s) => validate({
      code: { type: 'string', required: true, max: 4, pattern: /^[A-Z0-9]+$/, label: 'Code du poste' },
      label: { type: 'string', required: true, max: 40, label: 'Libellé du poste' },
      start: { type: 'string', nullable: true, pattern: TIME, label: 'Début' },
      end: { type: 'string', nullable: true, pattern: TIME, label: 'Fin' },
      color: { type: 'string', required: true, pattern: COLOR, label: 'Couleur' },
      kind: { type: 'enum', values: ['travail', 'formation', 'repos', 'absence'], required: true, label: 'Type' },
    }, s));
    const codes = shifts.map((s) => s.code);
    if (new Set(codes).size !== codes.length) throw new HttpError(400, 'Les codes de poste doivent être uniques');
    for (const c of ['M', 'S', 'N', 'R']) if (!codes.includes(c)) throw new HttpError(400, `Le poste « ${c} » est obligatoire`);
    setSetting('shifts', shifts); changed.push('shifts');
  }
  if (body.slots !== undefined) {
    const slots = {};
    for (const key of Object.keys(DEFAULT_SETTINGS.slots)) {
      const s = body.slots[key];
      if (!s) throw new HttpError(400, `Créneau « ${key} » manquant`);
      slots[key] = validate({
        label: { type: 'string', required: true, max: 30, label: 'Libellé' },
        start: { type: 'string', required: true, pattern: TIME, label: 'Début' },
        end: { type: 'string', required: true, pattern: TIME, label: 'Fin' },
      }, s);
    }
    setSetting('slots', slots); changed.push('slots');
  }
  if (body.thresholds !== undefined) {
    const spec = {};
    for (const k of Object.keys(DEFAULT_SETTINGS.thresholds)) spec[k] = { type: 'number', required: true, min: 0, max: 10000, label: k };
    setSetting('thresholds', validate(spec, { ...getSettings().thresholds, ...body.thresholds })); changed.push('thresholds');
  }
  if (body.security !== undefined) {
    const v = validate({
      idle_lock_minutes: { type: 'int', required: true, min: 1, max: 120, label: 'Verrouillage après inactivité (min)' },
      transmission_edit_hours: { type: 'int', required: true, min: 0, max: 168, label: 'Délai de modification des transmissions (h)' },
    }, { ...getSettings().security, ...body.security });
    setSetting('security', v); changed.push('security');
  }
  if (body.notifications !== undefined) {
    const v = validate({
      show_details: { type: 'bool', required: true, label: 'Détail dans les notifications' },
    }, { ...getSettings().notifications, ...body.notifications });
    setSetting('notifications', v); changed.push('notifications');
  }
  audit(req, 'update', 'settings', null, { keys: changed });
  broadcast('settings', {});
  res.json(getSettings());
});

// ── Secteurs ──────────────────────────────────────────────────────────
const sectorSchema = {
  name: { type: 'string', required: true, max: 80, label: 'Nom' },
  floor: { type: 'string', nullable: true, max: 40, label: 'Étage' },
  color: { type: 'string', pattern: COLOR, default: '#2f7d6d', label: 'Couleur' },
  protected: { type: 'bool', default: false, label: 'Unité protégée' },
  position: { type: 'int', min: 0, max: 100, default: 0, label: 'Ordre' },
  active: { type: 'bool', default: true, label: 'Actif' },
};

router.get('/sectors', (req, res) => {
  res.json(q.all(
    `SELECT s.*, (SELECT COUNT(*) FROM residents r WHERE r.sector_id = s.id AND r.archived = 0 AND r.status IN ('present','hospitalise','absent')) AS residents_count
     FROM sectors s ORDER BY s.position, s.name`,
  ));
});

router.post('/sectors', requirePerm('sectors.manage'), (req, res) => {
  const body = validate(sectorSchema, req.body || {});
  const id = q.insert('sectors', body);
  q.insert('channels', { name: `Secteur ${body.name}`, description: `Discussion de l'équipe du secteur ${body.name}`, kind: 'public', sector_id: id, created_at: new Date().toISOString() });
  audit(req, 'create', 'sector', id);
  broadcast('settings', {});
  res.status(201).json(q.get('SELECT * FROM sectors WHERE id = ?', id));
});

router.patch('/sectors/:id', requirePerm('sectors.manage'), (req, res) => {
  const id = idParam(req.params.id);
  if (!q.get('SELECT id FROM sectors WHERE id = ?', id)) throw new HttpError(404, 'Secteur introuvable');
  const body = validate(sectorSchema, req.body || {}, { partial: true });
  q.update('sectors', id, body);
  audit(req, 'update', 'sector', id);
  broadcast('settings', {});
  res.json(q.get('SELECT * FROM sectors WHERE id = ?', id));
});

export default router;
