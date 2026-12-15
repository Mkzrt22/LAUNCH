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

// ── Agenda des résidents ──────────────────────────────────────────────
// external : le résident quitte l'établissement (transport, documents, préparation).
// prep : éléments de préparation proposés par défaut. remind : rappel par défaut (minutes avant le départ).
export const APPOINTMENT_KINDS = {
  consultation: { label: 'Consultation', hint: 'Médecin spécialiste, ophtalmologiste, dentiste…', icon: 'stethoscope', external: true, prep: ['dlu', 'ordonnance', 'carte_vitale', 'appareils'], remind: 60 },
  examen: { label: 'Examen', hint: 'Prise de sang, radiographie, scanner, échographie…', icon: 'test-tube', external: true, prep: ['dlu', 'ordonnance', 'carte_vitale'], remind: 60 },
  hospitalisation: { label: 'Hospitalisation programmée', hint: 'Entrée prévue à l\'hôpital ou en clinique', icon: 'bed', external: true, prep: ['dlu', 'ordonnance', 'carte_vitale', 'traitement', 'appareils', 'tenue', 'famille'], remind: 60 },
  medecin: { label: 'Passage du médecin', hint: 'Visite du médecin traitant ou du médecin coordonnateur', icon: 'stethoscope', external: false, prep: [], remind: 15 },
  paramedical: { label: 'Soins paramédicaux', hint: 'Kinésithérapeute, pédicure, orthophoniste, ergothérapeute…', icon: 'hand', external: false, prep: [], remind: 15 },
  bien_etre: { label: 'Coiffure, esthétique', hint: 'Coiffeur, manucure, socio-esthétique', icon: 'scissors', external: false, prep: [], remind: null },
  visite: { label: 'Visite de proches', hint: 'Famille, amis, bénévoles', icon: 'users', external: false, prep: [], remind: null },
  sortie: { label: 'Sortie', hint: 'Repas en famille, sortie organisée, week-end', icon: 'map', external: true, prep: ['traitement', 'tenue', 'appareils'], remind: 30 },
  autre: { label: 'Autre', hint: '', icon: 'calendar', external: false, prep: [], remind: null },
};

export const APPOINTMENT_TRANSPORTS = {
  aucun: 'Aucun (sur place)',
  famille: 'Par la famille',
  ambulance: 'Ambulance',
  vsl: 'VSL',
  taxi: 'Taxi conventionné',
  etablissement: "Véhicule de l'établissement",
};

export const APPOINTMENT_PREP = {
  a_jeun: { label: 'À jeun', hint: 'Ni repas ni boisson sucrée avant l\'examen : prévenir l\'équipe de nuit' },
  dlu: { label: 'Dossier de liaison d\'urgence (DLU) imprimé' },
  ordonnance: { label: 'Ordonnance, courrier du médecin' },
  carte_vitale: { label: 'Carte Vitale et carte de mutuelle' },
  examens: { label: 'Résultats et imagerie des examens précédents' },
  traitement: { label: 'Traitement à emporter (préparé par l\'infirmier/ère)' },
  appareils: { label: 'Lunettes, appareils auditifs, prothèses dentaires' },
  tenue: { label: 'Tenue adaptée et change de rechange' },
  repas: { label: 'Repas ou collation décalé(e)' },
  famille: { label: 'Famille ou personne de confiance prévenue' },
};

export const APPOINTMENT_STATUS = { prevu: 'Prévu', fait: 'Réalisé', annule: 'Annulé' };

// ── Contentions physiques (ANAES/HAS 2000) ────────────────────────────
// release : délai par défaut avant de détacher et mobiliser (minutes), null si sans objet.
export const RESTRAINT_TYPES = {
  barrieres: { label: 'Barrières de lit', hint: 'Les barrières relevées sont une contention : elles exigent une prescription.', release: null },
  ceinture_fauteuil: { label: 'Ceinture ou sangle au fauteuil', hint: 'Fixée au fauteuil, jamais serrée : passer la main à plat.', release: 120 },
  tablette: { label: 'Tablette de fauteuil', hint: 'Empêche de se lever seul(e) : à retirer régulièrement.', release: 120 },
  sangle_lit: { label: 'Sangle de maintien au lit', hint: 'Toujours fixée au cadre du lit, jamais au matelas ni aux barrières.', release: 120 },
  combinaison: { label: 'Combinaison / grenouillère', hint: 'Limite l\'accès aux protections ou aux pansements.', release: null },
  fauteuil_bascule: { label: 'Fauteuil basculé / coquille', hint: 'Contention passive : la personne ne peut pas se lever seule.', release: 120 },
  autre: { label: 'Autre dispositif', hint: '', release: null },
};

export const RESTRAINT_PERIODS = {
  nuit: 'La nuit',
  jour: 'Le jour',
  repas: 'Pendant les repas',
  permanente: 'Jour et nuit',
  ponctuelle: 'Ponctuellement, dans des situations précises',
};

// state : point d'état (non coché = anomalie) ; action : soin proposé (non coché = non fait)
export const RESTRAINT_CHECK_ITEMS = {
  respiration: { label: 'Respiration normale, aucune compression', kind: 'state', critical: true },
  peau: { label: 'Peau saine aux points de contact et d\'appui', kind: 'state' },
  installation: { label: 'Matériel bien installé et fixé au cadre', kind: 'state' },
  confort: { label: 'Position confortable, ni agitation ni douleur', kind: 'state' },
  hydratation: { label: 'Boisson proposée', kind: 'action' },
  elimination: { label: 'Élimination ou change proposé', kind: 'action' },
  mobilisation: { label: 'Détaché(e) et mobilisé(e)', kind: 'action' },
};

export const RESTRAINT_ALTERNATIVES = [
  'Lit bas (Alzheimer) avec tapis au sol',
  'Détecteur de chute ou de sortie de lit',
  'Présence, accompagnement, activités adaptées',
  'Aménagement de la chambre (éclairage nocturne, obstacles retirés)',
  'Révision des traitements (sédatifs, hypotenseurs)',
  'Chaussage, aides techniques et programme de marche',
  'Accompagnement aux toilettes programmé',
];

// ── Nutrition : dépistage de la dénutrition (HAS, novembre 2021, personne de 70 ans et plus) ──
export const NUTRITION_CONCLUSIONS = {
  non_denutri: { label: 'Pas de dénutrition', tone: 'success' },
  denutrition: { label: 'Dénutrition modérée', tone: 'warning' },
  denutrition_severe: { label: 'Dénutrition sévère', tone: 'danger' },
};

export const NUTRITION_MEASURES = {
  enrichissement: 'Enrichissement de l\'alimentation',
  cno: 'Compléments nutritionnels oraux (CNO)',
  collations: 'Repas fractionnés, collations',
  aide_repas: 'Aide ou stimulation pendant les repas',
  texture: 'Texture adaptée (avis orthophoniste si troubles de déglutition)',
  bucco_dentaire: 'Soins et avis bucco-dentaires',
  dieteticien: 'Avis de la diététicienne',
  suivi_apports: 'Suivi des apports à chaque repas',
  pesee_hebdo: 'Pesée hebdomadaire',
};

export const HEIGHT_SOURCES = {
  toise: 'Mesurée (toise)',
  chumlea: 'Estimée (hauteur talon-genou, formule de Chumlea)',
  declaree: 'Déclarée (pièce d\'identité, famille)',
};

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
    appointment_kinds: APPOINTMENT_KINDS,
    appointment_transports: APPOINTMENT_TRANSPORTS,
    appointment_prep: APPOINTMENT_PREP,
    appointment_status: APPOINTMENT_STATUS,
    restraint_types: RESTRAINT_TYPES,
    restraint_periods: RESTRAINT_PERIODS,
    restraint_check_items: RESTRAINT_CHECK_ITEMS,
    restraint_alternatives: RESTRAINT_ALTERNATIVES,
    nutrition_conclusions: NUTRITION_CONCLUSIONS,
    nutrition_measures: NUTRITION_MEASURES,
    height_sources: HEIGHT_SOURCES,
  };
}
