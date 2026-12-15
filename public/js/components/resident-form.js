// Formulaire de création / modification d'un dossier résident.
// - Infirmier(e), cadre, admin (residents.edit) : toutes les informations.
// - Aide-soignant(e) (residents.edit_life) : uniquement la vie quotidienne (habitudes, préférences,
//   heures de lever/coucher, appareillages) — le serveur refuse le reste.
import { h, icon } from '../core/dom.js';
import { state, can } from '../core/store.js';
import { api } from '../core/api.js';
import { modal, field, select, segmented, checkbox, switchInput, withLoading, ok, toast } from '../core/ui.js';
import { residentName, today, age as ageOf, num } from '../core/format.js';
import { invalidateResidents } from './residents-cache.js';

const LIFE_FIELDS = ['habits', 'preferences', 'wake_time', 'bed_time', 'devices'];

const opts = (key) => state.meta?.resident_options?.[key] || {};

/** Définition des sections et des champs du formulaire */
function sections() {
  const RISK = [[0, 'Faible'], [1, 'Modéré'], [2, 'Élevé']];
  return [
    ['Identité', 'user', [
      { key: 'last_name', label: 'Nom d\'usage', type: 'text', required: true, max: 80, autocomplete: 'off' },
      { key: 'first_name', label: 'Prénom', type: 'text', required: true, max: 80 },
      { key: 'birth_name', label: 'Nom de naissance', type: 'text', max: 80 },
      { key: 'sex', label: 'Sexe', type: 'seg', options: [['F', 'Femme'], ['M', 'Homme']], allowNone: true },
      { key: 'birth_date', label: 'Date de naissance', type: 'date' },
    ]],
    ['Séjour', 'home', [
      { key: 'room', label: 'Chambre', type: 'text', max: 20 },
      { key: 'sector_id', label: 'Secteur', type: 'select', int: true, options: state.sectors.map((s) => [s.id, s.name]), placeholder: '— Aucun —' },
      { key: 'admission_date', label: 'Date d\'entrée', type: 'date' },
      { key: 'status', label: 'Statut', type: 'select', options: opts('status'), default: 'present' },
      { key: 'gir', label: 'GIR (AGGIR)', type: 'select', int: true, options: [1, 2, 3, 4, 5, 6].map((g) => [g, `GIR ${g}`]), placeholder: '— Non évalué —', hint: 'GIR 1 : dépendance totale … GIR 6 : autonomie.' },
    ]],
    ['Santé & risques', 'heart', [
      { key: 'allergies', label: 'Allergies', type: 'textarea', rows: 2, max: 1000, span: true, placeholder: 'Médicaments, aliments, latex… (laisser vide si aucune connue)' },
      { key: 'medical_notes', label: 'Informations utiles aux soins', type: 'textarea', rows: 4, max: 4000, span: true, placeholder: 'Antécédents utiles, consignes particulières de l\'infirmier(e) ou du médecin…' },
      { key: 'fall_risk', label: 'Risque de chute', type: 'seg', options: RISK, int: true, default: 0 },
      { key: 'swallowing_risk', label: 'Risque de fausse route', type: 'seg', options: RISK, int: true, default: 0 },
      { key: 'pressure_risk', label: 'Risque d\'escarre', type: 'seg', options: RISK, int: true, default: 0 },
      { key: 'wandering_risk', label: 'Risque de fugue / déambulation', type: 'seg', options: RISK, int: true, default: 0 },
    ]],
    ['Autonomie', 'walk', [
      { key: 'mobility', label: 'Mobilité', type: 'select', options: opts('mobility'), default: 'autonome' },
      { key: 'transfer_aid', label: 'Aide aux transferts', type: 'select', options: opts('transfer_aid'), default: 'aucune' },
      { key: 'continence', label: 'Continence', type: 'select', options: opts('continence'), default: 'continent' },
      { key: 'cognitive', label: 'Troubles cognitifs', type: 'select', options: opts('cognitive'), default: 'normal' },
    ]],
    ['Alimentation', 'utensils', [
      { key: 'diet', label: 'Régime', type: 'text', max: 200, placeholder: 'Ex. : normal, diabétique, sans sel, enrichi…' },
      { key: 'hydration_target_ml', label: 'Objectif hydrique (mL / jour)', type: 'number', min: 500, max: 3000, step: 50, default: 1500 },
      { key: 'texture', label: 'Texture des repas', type: 'select', options: opts('texture'), default: 'normale' },
      { key: 'hydration_texture', label: 'Texture des liquides', type: 'select', options: opts('hydration_texture'), default: 'normale' },
      { key: 'height_cm', label: 'Taille (cm)', type: 'height', hint: 'Sert au calcul de l\'IMC (repérage de la dénutrition).' },
      { key: 'height_source', label: 'Mesure de la taille', type: 'select', options: state.meta?.height_sources || {}, placeholder: '— Non précisée —' },
      { key: 'usual_weight_kg', label: 'Poids habituel (kg)', type: 'number', decimal: true, min: 20, max: 250, step: 0.1, hint: 'Avant l\'entrée ou avant la maladie : sert à mesurer la perte de poids.' },
    ]],
    ['Vie quotidienne', 'smile', [
      { key: 'wake_time', label: 'Heure de lever habituelle', type: 'time' },
      { key: 'bed_time', label: 'Heure de coucher habituelle', type: 'time' },
      { key: 'habits', label: 'Habitudes de vie', type: 'textarea', rows: 4, max: 4000, span: true, placeholder: 'Rituels du matin et du soir, toilette (douche/lavabo), sieste, activités appréciées…' },
      { key: 'preferences', label: 'Goûts et préférences', type: 'textarea', rows: 3, max: 4000, span: true, placeholder: 'Aliments aimés / refusés, boissons, prénom d\'usage, musique, religion, ce qui apaise…' },
      { key: 'devices', label: 'Appareillages et aides techniques', type: 'devices', span: true },
    ]],
    ['Contacts', 'phone', [
      { key: 'doctor_name', label: 'Médecin traitant', type: 'text', max: 120 },
      { key: 'doctor_phone', label: 'Téléphone du médecin', type: 'tel', max: 30 },
      { key: 'trusted_person_name', label: 'Personne de confiance', type: 'text', max: 120 },
      { key: 'trusted_person_relation', label: 'Lien', type: 'text', max: 60, placeholder: 'Fille, fils, conjoint(e), ami(e)…' },
      { key: 'trusted_person_phone', label: 'Téléphone de la personne de confiance', type: 'tel', max: 30 },
      { key: 'advance_directives', label: 'Directives anticipées', type: 'switch', switchLabel: 'Le résident a rédigé des directives anticipées', default: false },
      { key: 'advance_directives_place', label: 'Où sont-elles conservées ?', type: 'text', max: 200, placeholder: 'Ex. : dossier médical, copie chez la personne de confiance…' },
      { key: 'notes', label: 'Notes', type: 'textarea', rows: 3, max: 4000, span: true },
    ]],
  ];
}

/** Crée le contrôle d'un champ ; retourne { el, get } */
function control(def, value) {
  const v = value === undefined || value === null ? def.default ?? null : value;
  switch (def.type) {
    case 'text':
    case 'tel': {
      const el = h('input.input', { type: def.type, value: v ?? '', maxLength: def.max, placeholder: def.placeholder || '', required: def.required, autocomplete: def.autocomplete || null });
      return { el, input: el, get: () => (el.value.trim() || null) };
    }
    case 'textarea': {
      const el = h('textarea.textarea', { value: v ?? '', rows: def.rows || 3, maxLength: def.max, placeholder: def.placeholder || '' });
      return { el, input: el, get: () => (el.value.trim() || null) };
    }
    case 'date':
    case 'time': {
      const el = h('input.input', { type: def.type, value: v ?? '', max: def.type === 'date' ? today() : null });
      return { el, input: el, get: () => el.value || null };
    }
    case 'number': {
      // Décimales : champ texte + clavier décimal, pour accepter la virgule sur tous les navigateurs
      const el = def.decimal
        ? h('input.input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', value: v ?? '' })
        : h('input.input', { type: 'number', inputMode: 'numeric', value: v ?? '', min: def.min, max: def.max, step: def.step || 1 });
      return { el, input: el, get: () => decimal(el.value) };
    }
    case 'height': {
      // Taille mesurée, ou estimée par la hauteur talon-genou (formule de Chumlea reprise par la HAS)
      const input = h('input.input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', value: v ?? '' });
      const knee = h('input.input.knee-input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', placeholder: 'cm', attrs: { 'aria-label': 'Hauteur talon-genou en centimètres' } });
      const calc = h('button.btn.btn-sm', { type: 'button' }, 'Estimer la taille');
      const out = h('div.small', { attrs: { 'aria-live': 'polite' } });
      const details = h('details.chumlea', null,
        h('summary.small', null, 'Le résident ne tient pas debout ? Estimer la taille'),
        h('div.stack.gap-xs.mt-s', null,
          h('div.small.muted', null, 'Hauteur talon-genou : résident allongé sur le dos, genou et cheville pliés à angle droit ; mesurer de la plante du pied jusqu\'au-dessus du genou.'),
          h('div.row.gap-s', null, knee, calc),
          out));
      return { el: h('div.stack.gap-xs', null, input, details), input, labelFor: input, knee, calc, out, get: () => decimal(input.value) };
    }
    case 'select': {
      const el = select(def.options, v ?? '', def.placeholder !== undefined ? { placeholder: def.placeholder } : {});
      return { el, input: el, get: () => (el.value === '' ? null : def.int ? Number(el.value) : el.value) };
    }
    case 'seg': {
      const el = segmented(def.options, v, null, { allowNone: !!def.allowNone });
      return { el, get: () => { const x = el.getValue(); return x === null || x === undefined || x === '' ? null : def.int ? Number(x) : x; } };
    }
    case 'switch': {
      const el = switchInput(def.switchLabel || def.label, !!v);
      return { el, input: el.input, get: () => el.input.checked };
    }
    case 'devices': {
      const current = new Set(Array.isArray(v) ? v : []);
      const boxes = Object.entries(opts('devices')).map(([k, lbl]) => {
        const c = checkbox(lbl, current.has(k));
        c.dataset.key = k;
        return c;
      });
      const el = h('div.checks.device-checks', { attrs: { role: 'group' } }, boxes);
      return { el, get: () => boxes.filter((b) => b.input.checked).map((b) => b.dataset.key) };
    }
    default:
      throw new Error(`Type de champ inconnu : ${def.type}`);
  }
}

/** Nombre saisi avec virgule ou point ; null si vide, NaN si invalide */
function decimal(value) {
  const raw = String(value ?? '').replace(/\s/g, '').replace(',', '.');
  if (raw === '') return null;
  return /^\d+(\.\d+)?$/.test(raw) ? Number(raw) : NaN;
}

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Ouvre le formulaire. options : { resident (objet complet pour une modification), onSaved(resident) }
 */
export async function openResidentForm({ resident = null, onSaved } = {}) {
  const fullAccess = can('residents.edit');
  if (!fullAccess && !can('residents.edit_life')) { toast('Vous n\'avez pas le droit de modifier ce dossier.', 'error'); return null; }
  if (!resident && !fullAccess) { toast('Seule l\'équipe infirmière peut créer un dossier résident.', 'error'); return null; }

  const controls = new Map();
  const blocks = [];
  for (const [title, ic, defs] of sections()) {
    const visible = defs.filter((d) => fullAccess || LIFE_FIELDS.includes(d.key));
    if (!visible.length) continue;
    blocks.push(h('div.form-section', null, icon(ic, 'icon-sm'), title));
    for (const def of visible) {
      const c = control(def, resident ? resident[def.key] : undefined);
      controls.set(def.key, { def, ...c });
      if (c.labelFor && !c.labelFor.id) c.labelFor.id = `f${Math.random().toString(36).slice(2, 9)}`;
      const wrapped = c.input && c.input === c.el ? field(def.label, c.el, { required: def.required, hint: def.hint, cls: def.span ? 'span-2' : '' })
        : h(`div.field${def.span ? '.span-2' : ''}`, null, h('label', c.labelFor ? { htmlFor: c.labelFor.id } : null, def.label), c.el, def.hint ? h('div.hint', null, def.hint) : null);
      blocks.push(wrapped);
    }
  }

  // Estimation de la taille (Chumlea) : utilise le sexe et la date de naissance saisis dans le formulaire
  const hc = controls.get('height_cm');
  if (hc?.calc) {
    hc.calc.addEventListener('click', () => {
      const sex = controls.get('sex')?.get();
      const birth = controls.get('birth_date')?.get();
      const years = birth ? ageOf(birth) : null;
      const kneeCm = decimal(hc.knee.value);
      const say = (msg, bad = false) => { hc.out.textContent = msg; hc.out.classList.toggle('text-danger', bad); };
      if (!sex) return say('Renseignez d\'abord le sexe du résident (section Identité).', true);
      if (!years) return say('Renseignez d\'abord la date de naissance (section Identité).', true);
      if (!(kneeCm >= 30 && kneeCm <= 70)) { hc.knee.focus(); return say('Saisissez une hauteur talon-genou entre 30 et 70 cm.', true); }
      const est = Math.round((sex === 'F' ? 84.88 - 0.24 * years + 1.83 * kneeCm : 64.19 - 0.04 * years + 2.03 * kneeCm) * 10) / 10;
      hc.input.value = String(est);
      const src = controls.get('height_source');
      if (src?.input) src.input.value = 'chumlea';
      return say(`Taille estimée : ${num(est, 1)} cm (${sex === 'F' ? 'femme' : 'homme'} de ${years} ans). Elle sera enregistrée avec le dossier.`);
    });
  }

  const intro = !fullAccess
    ? h('div.callout.callout-info.small', null, icon('info'), h('div', null,
      'Vous pouvez compléter la vie quotidienne du résident (habitudes, préférences, appareillages). ',
      'Les autres informations du dossier sont mises à jour par l\'équipe infirmière.'))
    : null;
  const error = h('div.callout.callout-danger.small', { hidden: true }, icon('alert'), h('div'));

  const btn = h('button.btn.btn-primary', { type: 'button' }, icon('check'), resident ? 'Enregistrer' : 'Créer le dossier');
  const m = modal({
    title: resident ? `Modifier — ${residentName(resident, { civility: false })}` : 'Nouveau résident',
    size: 'xl',
    body: h('div.stack', null, intro, error, h('form.form-grid.resident-form', { onSubmit: (e) => e.preventDefault(), attrs: { novalidate: true } }, blocks)),
    footer: [
      h('span.small.muted.spacer', null, fullAccess ? 'Les champs marqués * sont obligatoires.' : ''),
      h('button.btn', { type: 'button', onClick: () => m.close() }, 'Annuler'),
      btn,
    ],
  });

  const showError = (msg, key) => {
    error.hidden = false;
    error.lastElementChild.textContent = msg;
    const c = key && controls.get(key);
    if (c?.input) { c.input.classList.add('invalid'); c.input.focus(); }
    error.scrollIntoView({ block: 'nearest' });
  };

  btn.addEventListener('click', () => withLoading(btn, async () => {
    error.hidden = true;
    for (const c of controls.values()) c.input?.classList.remove('invalid');
    const data = {};
    for (const [key, c] of controls) data[key] = c.get();

    if (fullAccess) {
      if (!data.last_name) return showError('Le nom est obligatoire.', 'last_name');
      if (!data.first_name) return showError('Le prénom est obligatoire.', 'first_name');
      if (data.hydration_target_ml !== null && (data.hydration_target_ml < 500 || data.hydration_target_ml > 3000)) {
        return showError('L\'objectif hydrique doit être compris entre 500 et 3000 mL.', 'hydration_target_ml');
      }
      if (data.hydration_target_ml === null) data.hydration_target_ml = 1500;
      if (data.height_cm !== null && !(data.height_cm >= 100 && data.height_cm <= 220)) return showError('La taille doit être comprise entre 100 et 220 cm.', 'height_cm');
      if (data.usual_weight_kg !== null && !(data.usual_weight_kg >= 20 && data.usual_weight_kg <= 250)) return showError('Le poids habituel doit être compris entre 20 et 250 kg.', 'usual_weight_kg');
      if (data.height_cm === null) data.height_source = null;
    }

    let body = data;
    if (resident) {
      body = {};
      for (const [k, v] of Object.entries(data)) if (!same(v, resident[k])) body[k] = v;
      if (!Object.keys(body).length) { toast('Aucune modification.', 'info'); m.close(); return; }
    }
    let saved;
    try {
      saved = resident ? await api.patch(`/residents/${resident.id}`, body) : await api.post('/residents', body);
    } catch (err) {
      return showError(err.message, err.details?.field);
    }
    invalidateResidents();
    ok(resident ? 'Dossier mis à jour.' : 'Dossier résident créé.');
    m.close();
    onSaved?.(saved);
  }));
  return m;
}
