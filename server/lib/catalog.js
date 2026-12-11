// Référentiels (listes de valeurs) partagés entre le serveur et l'interface via GET /api/meta.

export const SLOTS = {
  matin: 'Matin',
  midi: 'Midi',
  apres_midi: 'Après-midi',
  soir: 'Soir',
  nuit: 'Nuit',
};

export const CARE_CATEGORIES = {
  hygiene: { label: 'Hygiène', icon: 'droplet' },
  elimination: { label: 'Élimination', icon: 'refresh' },
  alimentation: { label: 'Alimentation', icon: 'utensils' },
  hydratation: { label: 'Hydratation', icon: 'cup' },
  mobilisation: { label: 'Mobilisation / transferts', icon: 'move' },
  prevention: { label: 'Prévention (escarres, chutes)', icon: 'shield' },
  confort: { label: 'Confort / bien-être', icon: 'heart' },
  surveillance: { label: 'Surveillance', icon: 'eye' },
  social: { label: 'Vie sociale / animation', icon: 'users' },
  autre: { label: 'Autre', icon: 'dots' },
};

export const CARE_STATUS = {
  fait: 'Fait',
  partiel: 'Fait partiellement',
  refuse: 'Refusé par le résident',
  reporte: 'Reporté',
  non_fait: 'Non fait',
};

export const TRANSMISSION_CATEGORIES = {
  soins: 'Soins / hygiène',
  alimentation: 'Alimentation',
  hydratation: 'Hydratation',
  elimination: 'Élimination',
  sommeil: 'Sommeil',
  comportement: 'Comportement / humeur',
  douleur: 'Douleur',
  peau: 'État cutané',
  mobilite: 'Mobilité',
  chute: 'Chute',
  respiratoire: 'Respiratoire',
  famille: 'Famille / entourage',
  medical: 'Information médicale',
  animation: 'Vie sociale / animation',
  organisation: 'Organisation du service',
  autre: 'Autre',
};

export const PRIORITIES = {
  normale: 'Normale',
  importante: 'Importante',
  urgente: 'Urgente',
};

export const SHIFT_NAMES = { matin: 'Matin', soir: 'Soir', nuit: 'Nuit' };

export const MEALS = {
  petit_dejeuner: 'Petit-déjeuner',
  dejeuner: 'Déjeuner',
  gouter: 'Goûter',
  diner: 'Dîner',
  collation: 'Collation de nuit',
};

export const OBSERVATION_TYPES = {
  tension: { label: 'Tension artérielle', short: 'TA', unit: 'mmHg', kind: 'double', min: 50, max: 260, min2: 30, max2: 160, step: 1, group: 'constantes' },
  pouls: { label: 'Pouls', short: 'Pouls', unit: 'bpm', kind: 'number', min: 20, max: 220, step: 1, group: 'constantes' },
  temperature: { label: 'Température', short: 'T°', unit: '°C', kind: 'number', min: 32, max: 43, step: 0.1, group: 'constantes' },
  spo2: { label: 'Saturation en oxygène', short: 'SpO₂', unit: '%', kind: 'number', min: 50, max: 100, step: 1, group: 'constantes' },
  frequence_respiratoire: { label: 'Fréquence respiratoire', short: 'FR', unit: '/min', kind: 'number', min: 4, max: 60, step: 1, group: 'constantes' },
  glycemie: { label: 'Glycémie capillaire', short: 'Gly', unit: 'g/L', kind: 'number', min: 0.2, max: 6, step: 0.01, group: 'constantes' },
  poids: { label: 'Poids', short: 'Poids', unit: 'kg', kind: 'number', min: 20, max: 250, step: 0.1, group: 'constantes' },
  douleur: { label: 'Douleur (échelle numérique)', short: 'Douleur', unit: '/10', kind: 'number', min: 0, max: 10, step: 1, group: 'constantes' },
  hydratation: { label: 'Hydratation', short: 'Boissons', unit: 'mL', kind: 'number', min: 10, max: 3000, step: 10, group: 'apports' },
  repas: {
    label: 'Repas', short: 'Repas', unit: '%', kind: 'meal', min: 0, max: 100, step: 25, group: 'apports',
    options: MEALS,
  },
  selles: {
    label: 'Selles', short: 'Selles', unit: 'Bristol', kind: 'stool', min: 1, max: 7, step: 1, group: 'elimination',
    options: { peu: 'Peu abondantes', normal: 'Normales', abondant: 'Abondantes' },
  },
  urines: {
    label: 'Urines', short: 'Urines', kind: 'choice', group: 'elimination',
    options: { normal: 'Normales', peu: 'Peu abondantes / concentrées', abondant: 'Abondantes', foncees: 'Foncées / odorantes', brulures: 'Brûlures signalées', absence: 'Absence de miction' },
  },
  sommeil: {
    label: 'Sommeil', short: 'Nuit', kind: 'choice', group: 'bien_etre',
    options: { bon: 'Bonne nuit', reveils: 'Réveils fréquents', agite: 'Agitation', insomnie: 'Insomnie', deambulation: 'Déambulation nocturne' },
  },
  humeur: {
    label: 'Humeur / comportement', short: 'Humeur', kind: 'choice', group: 'bien_etre',
    options: { calme: 'Calme / souriant(e)', triste: 'Triste / replié(e)', anxieux: 'Anxieux(se)', agite: 'Agité(e)', agressif: 'Agressif(ve)', confus: 'Confus(e) / désorienté(e)', apathique: 'Apathique' },
  },
};

export const BRISTOL = {
  1: 'Type 1 — petites billes dures (constipation sévère)',
  2: 'Type 2 — saucisse grumeleuse (constipation)',
  3: 'Type 3 — saucisse craquelée (normal)',
  4: 'Type 4 — saucisse lisse et molle (normal)',
  5: 'Type 5 — morceaux mous (tendance diarrhée)',
  6: 'Type 6 — morceaux floconneux, pâteux (diarrhée)',
  7: 'Type 7 — liquide (diarrhée sévère)',
};

export const INCIDENT_TYPES = {
  chute: 'Chute',
  fausse_route: 'Fausse route',
  malaise: 'Malaise',
  agressivite: 'Agressivité / violence',
  fugue: 'Fugue / disparition',
  erreur_soin: 'Erreur ou omission de soin',
  materiel: 'Problème de matériel',
  maltraitance: 'Suspicion de maltraitance',
  autre: 'Autre événement indésirable',
};

export const INCIDENT_SEVERITY = { mineure: 'Mineure', moderee: 'Modérée', grave: 'Grave' };
export const INCIDENT_STATUS = { declare: 'Déclaré', en_analyse: 'En analyse', clos: 'Clos' };

export const WOUND_TYPES = {
  escarre: 'Escarre',
  rougeur: 'Rougeur persistante (risque escarre)',
  plaie: 'Plaie',
  dermabrasion: 'Dermabrasion / déchirure cutanée',
  hematome: 'Hématome',
  brulure: 'Brûlure',
  ulcere: 'Ulcère',
  dermite: 'Dermite / irritation',
  autre: 'Autre',
};

export const WOUND_LOCATIONS = [
  'Sacrum', 'Coccyx', 'Ischion droit', 'Ischion gauche', 'Talon droit', 'Talon gauche',
  'Trochanter droit', 'Trochanter gauche', 'Malléole droite', 'Malléole gauche',
  'Omoplate droite', 'Omoplate gauche', 'Coude droit', 'Coude gauche', 'Occiput',
  'Oreille droite', 'Oreille gauche', 'Jambe droite', 'Jambe gauche', 'Bras droit', 'Bras gauche',
  'Pli inguinal', 'Pli sous-mammaire', 'Autre',
];

export const RESIDENT_OPTIONS = {
  status: { present: 'Présent(e)', hospitalise: 'Hospitalisé(e)', absent: 'Absent(e) (famille…)', sorti: 'Sorti(e)', decede: 'Décédé(e)' },
  texture: { normale: 'Normale', tendre: 'Tendre', hachee: 'Hachée', mixee: 'Mixée', lisse: 'Mixée lisse' },
  hydration_texture: { normale: 'Liquides normaux', epaissie: 'Liquides épaissis', eau_gelifiee: 'Eau gélifiée' },
  mobility: { autonome: 'Autonome', canne: 'Canne', deambulateur: 'Déambulateur', fauteuil: 'Fauteuil roulant', alite: 'Alité(e)' },
  transfer_aid: { aucune: 'Aucune aide', une_personne: 'Aide d\'une personne', deux_personnes: 'Aide de deux personnes', verticalisateur: 'Verticalisateur', leve_personne: 'Lève-personne' },
  continence: { continent: 'Continent(e)', urinaire_occasionnelle: 'Incontinence urinaire occasionnelle', urinaire: 'Incontinence urinaire', mixte: 'Incontinence urinaire et fécale', sonde: 'Sonde urinaire', stomie: 'Stomie' },
  cognitive: { normal: 'Pas de trouble connu', legers: 'Troubles légers', moderes: 'Troubles modérés', severes: 'Troubles sévères' },
  risk: { 0: 'Faible', 1: 'Modéré', 2: 'Élevé' },
  devices: {
    lunettes: 'Lunettes',
    appareil_auditif_d: 'Appareil auditif droit',
    appareil_auditif_g: 'Appareil auditif gauche',
    prothese_haut: 'Prothèse dentaire haut',
    prothese_bas: 'Prothèse dentaire bas',
    canne: 'Canne',
    deambulateur: 'Déambulateur',
    fauteuil: 'Fauteuil roulant',
    matelas_air: 'Matelas à air / anti-escarres',
    coussin: 'Coussin anti-escarres',
    barrieres: 'Barrières de lit (sur prescription)',
    lit_bas: 'Lit bas / Alzheimer',
    oxygene: 'Oxygène',
    bas_contention: 'Bas de contention',
    bracelet: 'Bracelet anti-fugue',
    protections: 'Protections (change)',
  },
};

export const ALERT_LEVELS = { info: 'Information', attention: 'Attention', critique: 'Critique' };
export const ALERT_STATUS = { active: 'Active', prise_en_compte: 'Prise en compte', resolue: 'Résolue' };

export function meta() {
  return {
    slots: SLOTS,
    care_categories: CARE_CATEGORIES,
    care_status: CARE_STATUS,
    transmission_categories: TRANSMISSION_CATEGORIES,
    priorities: PRIORITIES,
    shift_names: SHIFT_NAMES,
    meals: MEALS,
    observation_types: OBSERVATION_TYPES,
    bristol: BRISTOL,
    incident_types: INCIDENT_TYPES,
    incident_severity: INCIDENT_SEVERITY,
    incident_status: INCIDENT_STATUS,
    wound_types: WOUND_TYPES,
    wound_locations: WOUND_LOCATIONS,
    resident_options: RESIDENT_OPTIONS,
    alert_levels: ALERT_LEVELS,
    alert_status: ALERT_STATUS,
  };
}
