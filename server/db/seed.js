// Données initiales : compte administrateur (production) ou jeu de démonstration complet.
// Toutes les personnes de la démonstration sont FICTIVES. Les numéros de téléphone utilisent
// les plages réservées à la fiction (01 99 00 xx xx / 06 39 98 xx xx).
//
// Usage CLI :  npm run seed          → réinitialise la base avec les données de démonstration
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import config from '../config.js';
import { open, close, q, getSettings, setSetting } from './index.js';
import { hashPassword, generatePassword } from '../lib/auth.js';
import { evaluateObservation, runPeriodicChecks } from '../lib/alerts.js';
import { nowIso, localDate, localTime, localToIso, addDays, daysBetween, weekdayIndex, currentShift, currentSlot, careDate } from '../lib/util.js';
import PROTOCOLS from '../data/protocols.js';

export const DEMO_PASSWORD = 'Demo2026!';

// ── Générateur pseudo-aléatoire déterministe (démo reproductible) ─────
function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let rnd = prng(20261211);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const between = (min, max) => min + rnd() * (max - min);
const chance = (p) => rnd() < p;
const round = (n, d = 0) => Math.round(n * 10 ** d) / 10 ** d;
const hm = (h, m = 0) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;

// ── Protocoles (contenu de référence) ─────────────────────────────────
export function seedProtocols(userId = null) {
  const now = nowIso();
  let n = 0;
  for (const p of PROTOCOLS) {
    const r = q.run(
      'INSERT OR IGNORE INTO protocols (slug, title, category, summary, content, version, published, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, 1, 1, ?, ?)',
      p.slug, p.title, p.category, p.summary || null, p.content, userId, now,
    );
    n += r.changes;
  }
  return n;
}

// ── Production : compte administrateur initial ───────────────────────
async function createInitialAdmin() {
  const fromEnv = !!config.adminPassword;
  const password = config.adminPassword || generatePassword(16);
  const id = q.insert('users', {
    username: 'admin', first_name: 'Administrateur', last_name: 'Système', role: 'admin', job_title: 'Administrateur',
    password_hash: await hashPassword(password), must_change_password: fromEnv ? 0 : 1, created_at: nowIso(),
  });
  const sectorId = q.insert('sectors', { name: 'Secteur 1', floor: 'RDC', color: '#2f7d6d', position: 1 });
  q.insert('channels', { name: 'Équipe', description: "Canal général de toute l'équipe", kind: 'public', created_at: nowIso() });
  q.insert('channels', { name: 'Secteur 1', description: "Discussion de l'équipe du secteur", kind: 'public', sector_id: sectorId, created_at: nowIso() });
  seedProtocols(id);
  console.log('\n  ┌──────────────────────────────────────────────────────────┐');
  console.log('  │  Compte administrateur créé                              │');
  console.log('  │  Identifiant : admin                                     │');
  if (!fromEnv) console.log(`  │  Mot de passe temporaire : ${password.padEnd(30)}│`);
  else console.log('  │  Mot de passe : celui de la variable ADMIN_PASSWORD      │');
  console.log('  │  (à changer à la première connexion)                     │');
  console.log('  └──────────────────────────────────────────────────────────┘\n');
}

/** Appelée au démarrage du serveur : initialise une base vide */
export async function ensureInitialData() {
  const hasUsers = q.get('SELECT COUNT(*) n FROM users').n > 0;
  if (!hasUsers) {
    if (config.seedDemo) await seedDemo();
    else await createInitialAdmin();
  } else if (q.get('SELECT COUNT(*) n FROM protocols').n === 0) {
    seedProtocols();
  }
}

// ═════════════════════════════════════════════════════════════════════
//  Jeu de démonstration
// ═════════════════════════════════════════════════════════════════════

const SECTORS = [
  { name: 'Les Lilas', floor: 'Rez-de-chaussée', color: '#2f7d6d', protected: 0, position: 1 },
  { name: 'Les Roses', floor: '1er étage', color: '#c2185b', protected: 0, position: 2 },
  { name: 'Les Iris — unité protégée', floor: '2e étage', color: '#5e35b1', protected: 1, position: 3 },
];

// sector = index dans SECTORS (null = tous)
const STAFF = [
  { username: 'admin', first_name: 'Admin', last_name: 'Démo', role: 'admin', job_title: 'Administrateur', sector: null },
  { username: 'demo.cadre', first_name: 'Claire', last_name: 'Martin', role: 'cadre', job_title: 'Infirmière coordinatrice (IDEC)', sector: null, pattern: 'JJJJJRR' },
  { username: 'demo.ide', first_name: 'Julien', last_name: 'Bernard', role: 'infirmier', job_title: 'Infirmier', sector: null, pattern: 'MMSSRRMSRR' },
  { username: 'c.girard', first_name: 'Céline', last_name: 'Girard', role: 'infirmier', job_title: 'Infirmière', sector: null, pattern: 'SSRRMMRRMS' },
  { username: 'demo.as', first_name: 'Sophie', last_name: 'Lefèvre', role: 'aide_soignant', job_title: 'Aide-soignante', sector: 0, pattern: 'MMSSRRMMRR' },
  { username: 'n.benali', first_name: 'Nadia', last_name: 'Benali', role: 'aide_soignant', job_title: 'Aide-soignante', sector: 0, pattern: 'SSRRMMSSRR' },
  { username: 't.garnier', first_name: 'Thomas', last_name: 'Garnier', role: 'aide_soignant', job_title: 'Aide-soignant', sector: 1, pattern: 'MMRRSSMMRR' },
  { username: 'f.diallo', first_name: 'Fatou', last_name: 'Diallo', role: 'aide_soignant', job_title: 'Aide-soignante', sector: 1, pattern: 'RRMMSSRRMS' },
  { username: 'k.moreau', first_name: 'Kévin', last_name: 'Moreau', role: 'aide_soignant', job_title: 'Aide-soignant', sector: 2, pattern: 'MSRRMMSSRR' },
  { username: 'i.roux', first_name: 'Isabelle', last_name: 'Roux', role: 'aide_soignant', job_title: 'Aide médico-psychologique', sector: 2, pattern: 'SMMRRSSMRR' },
  { username: 'l.petit', first_name: 'Laura', last_name: 'Petit', role: 'aide_soignant', job_title: 'Aide-soignante de nuit', sector: null, pattern: 'NNRRNNNRRR' },
  { username: 'm.chauvin', first_name: 'Mickaël', last_name: 'Chauvin', role: 'aide_soignant', job_title: 'Aide-soignant de nuit', sector: null, pattern: 'RRNNRRRNNN' },
];

const DOCTORS = [
  ['Dr Anne Leclerc', '01 99 00 10 01'],
  ['Dr Paul Renaud', '01 99 00 10 02'],
  ['Dr Sylvie Marchand', '01 99 00 10 03'],
];

// Profils des résidents (fictifs)
const RESIDENTS = [
  // ── Les Lilas (RDC) ──
  { f: 'Marguerite', l: 'Dubois', sex: 'F', born: '1934-03-12', room: '10', s: 0, gir: 4, mob: 'deambulateur', tr: 'aucune', cont: 'urinaire_occasionnelle', cog: 'legers', tex: 'normale', hyd: 'normale', fall: 2, swal: 0, wand: 0, press: 0, dev: ['lunettes', 'deambulateur', 'protections'], diet: 'Sans sel', all: 'Pénicilline', med: 'Insuffisance cardiaque : surveiller les œdèmes des chevilles et l\'essoufflement. Pesée hebdomadaire.', habits: 'Aime lire le journal au petit-déjeuner. Se lève tôt.', prefs: 'Café au lait. N\'aime pas le poisson. Mots croisés l\'après-midi.', wake: '06:30', bed: '21:00', trust: ['Hélène Dubois', 'Fille'] },
  { f: 'René', l: 'Lambert', sex: 'M', born: '1938-11-02', room: '11', s: 0, gir: 5, mob: 'canne', tr: 'aucune', cont: 'continent', cog: 'normal', tex: 'normale', hyd: 'normale', fall: 1, swal: 0, wand: 0, press: 0, dev: ['lunettes', 'appareil_auditif_d', 'canne'], diet: 'Diabétique', all: null, med: 'Diabète de type 2 : glycémie capillaire le matin (IDE). Signaler tout malaise, sueurs, confusion.', habits: 'Ancien boulanger. Promenade dans le jardin chaque matin si le temps le permet.', prefs: 'Aime parler de football. Thé sans sucre.', wake: '07:00', bed: '22:00', trust: ['Michel Lambert', 'Fils'] },
  { f: 'Simone', l: 'Laurent', sex: 'F', born: '1931-07-24', room: '12', s: 0, gir: 3, mob: 'fauteuil', tr: 'une_personne', cont: 'urinaire', cog: 'legers', tex: 'tendre', hyd: 'normale', fall: 1, swal: 1, wand: 0, press: 1, dev: ['lunettes', 'prothese_haut', 'prothese_bas', 'fauteuil', 'coussin', 'protections'], diet: 'Normal', all: null, med: 'Arthrose sévère des genoux. Douleur à la mobilisation : prévenir l\'IDE si EN ≥ 4.', habits: 'Aime être coiffée et maquillée légèrement. Messe à la télévision le dimanche.', prefs: 'Musique : Édith Piaf. Aime les fleurs.', wake: '08:00', bed: '20:30', trust: ['Jacques Laurent', 'Neveu'] },
  { f: 'Germaine', l: 'Lefebvre', sex: 'F', born: '1929-01-30', room: '13', s: 0, gir: 2, mob: 'alite', tr: 'leve_personne', cont: 'mixte', cog: 'moderes', tex: 'mixee', hyd: 'eau_gelifiee', fall: 0, swal: 2, wand: 0, press: 2, dev: ['matelas_air', 'barrieres', 'protections'], diet: 'Hyperprotéiné', all: 'Iode', med: 'Escarre talon droit stade 2 suivie par l\'IDE. Changements de position toutes les 3 h. Risque élevé de fausse route : position assise à 90° pour les repas.', habits: 'Apprécie la présence, aime qu\'on lui tienne la main. Réagit à la voix douce.', prefs: 'Compotes, crèmes desserts. Radio (musique classique).', wake: '08:30', bed: '20:00', trust: ['Brigitte Lefebvre', 'Fille'], ad: 1 },
  { f: 'Marcel', l: 'Bonnet', sex: 'M', born: '1936-05-18', room: '14', s: 0, gir: 4, mob: 'deambulateur', tr: 'une_personne', cont: 'urinaire_occasionnelle', cog: 'legers', tex: 'normale', hyd: 'normale', fall: 2, swal: 0, wand: 0, press: 0, dev: ['deambulateur', 'appareil_auditif_d', 'appareil_auditif_g', 'bas_contention'], diet: 'Sans sel', all: null, med: 'Hypotension orthostatique : lever progressif (assis au bord du lit 1 minute avant de se lever). Bas de contention le jour.', habits: 'Ancien instituteur. Aime jouer aux cartes (belote) avec les autres résidents.', prefs: 'Vin rouge le dimanche (autorisé par le médecin). Pas de lait.', wake: '07:30', bed: '21:30', trust: ['Sylvie Bonnet', 'Épouse'] },
  { f: 'Paulette', l: 'Girard', sex: 'F', born: '1940-09-09', room: '15', s: 0, gir: 5, mob: 'autonome', tr: 'aucune', cont: 'continent', cog: 'normal', tex: 'normale', hyd: 'normale', fall: 0, swal: 0, wand: 0, press: 0, dev: ['lunettes'], diet: 'Normal', all: 'Fraises', med: null, habits: 'Très autonome, participe à toutes les animations. Fait sa toilette seule, aide pour le dos.', prefs: 'Chocolat, tricot, jeux de société.', wake: '07:30', bed: '22:30', trust: ['Nathalie Girard', 'Fille'] },
  { f: 'Odette', l: 'Mercier', sex: 'F', born: '1933-12-01', room: '16', s: 0, gir: 3, mob: 'deambulateur', tr: 'une_personne', cont: 'urinaire', cog: 'moderes', tex: 'hachee', hyd: 'normale', fall: 2, swal: 1, wand: 0, press: 1, dev: ['deambulateur', 'prothese_haut', 'protections', 'lit_bas'], diet: 'Enrichi', all: null, med: 'Perte de poids récente : surveillance alimentaire et pesée hebdomadaire. Compléments nutritionnels oraux à 10 h et 16 h.', habits: 'Fatigable l\'après-midi, sieste après le déjeuner.', prefs: 'Préfère le sucré. Aime les visites de son petit-fils.', wake: '08:00', bed: '20:30', trust: ['Laurent Mercier', 'Fils'] },
  { f: 'André', l: 'Masson', sex: 'M', born: '1937-02-14', room: '17', s: 0, gir: 4, mob: 'canne', tr: 'aucune', cont: 'urinaire_occasionnelle', cog: 'legers', tex: 'normale', hyd: 'normale', fall: 1, swal: 0, wand: 0, press: 0, dev: ['lunettes', 'canne', 'prothese_haut', 'prothese_bas'], diet: 'Diabétique', all: null, med: 'Diabète de type 2 et BPCO : signaler tout essoufflement inhabituel.', habits: 'Regarde les informations à 13 h. Ancien cheminot.', prefs: 'Aime le jardinage (bacs surélevés du jardin).', wake: '07:00', bed: '21:30', trust: ['Christine Masson', 'Fille'] },
  // ── Les Roses (1er étage) ──
  { f: 'Yvonne', l: 'Blanc', sex: 'F', born: '1930-06-21', room: '110', s: 1, gir: 2, mob: 'fauteuil', tr: 'verticalisateur', cont: 'mixte', cog: 'moderes', tex: 'mixee', hyd: 'epaissie', fall: 1, swal: 2, wand: 0, press: 2, dev: ['fauteuil', 'coussin', 'matelas_air', 'protections', 'lunettes'], diet: 'Hyperprotéiné', all: null, med: 'Séquelles d\'AVC (hémiplégie gauche). Installer côté droit pour communiquer. Liquides épaissis.', habits: 'Aime être installée près de la fenêtre.', prefs: 'Chansons françaises anciennes.', wake: '08:30', bed: '20:00', trust: ['Pierre Blanc', 'Fils'] },
  { f: 'Georges', l: 'Henry', sex: 'M', born: '1935-04-03', room: '111', s: 1, gir: 3, mob: 'deambulateur', tr: 'une_personne', cont: 'urinaire', cog: 'legers', tex: 'normale', hyd: 'normale', fall: 2, swal: 0, wand: 0, press: 1, dev: ['deambulateur', 'lunettes', 'protections'], diet: 'Sans sel', all: 'Aspirine', med: 'Maladie de Parkinson : traitements à heures fixes (IDE). Blocages à la marche : laisser le temps, ne pas tirer.', habits: 'Aime écouter la radio le soir.', prefs: 'Café noir. Lecture des journaux sportifs.', wake: '07:00', bed: '21:00', trust: ['Monique Henry', 'Épouse'] },
  { f: 'Marcelle', l: 'Guérin', sex: 'F', born: '1928-10-15', room: '112', s: 1, gir: 2, mob: 'alite', tr: 'leve_personne', cont: 'mixte', cog: 'severes', tex: 'lisse', hyd: 'eau_gelifiee', fall: 0, swal: 2, wand: 0, press: 2, dev: ['matelas_air', 'barrieres', 'protections'], diet: 'Hyperprotéiné', all: null, med: 'Fin de vie possible à moyen terme : soins de confort prioritaires. Soins de bouche pluriquotidiens.', habits: 'Apaisée par le toucher-massage des mains et la musique douce.', prefs: 'Parfum lavande.', wake: '09:00', bed: '20:00', trust: ['Danielle Guérin', 'Fille'], ad: 1 },
  { f: 'Lucienne', l: 'Faure', sex: 'F', born: '1939-08-27', room: '113', s: 1, gir: 4, mob: 'canne', tr: 'aucune', cont: 'urinaire_occasionnelle', cog: 'legers', tex: 'normale', hyd: 'normale', fall: 1, swal: 0, wand: 0, press: 0, dev: ['canne', 'lunettes', 'appareil_auditif_g'], diet: 'Normal', all: null, med: null, habits: 'Très sociable. Participe à la chorale du jeudi.', prefs: 'Thé au jasmin, biscuits.', wake: '07:30', bed: '22:00', trust: ['Éric Faure', 'Fils'] },
  { f: 'Lucien', l: 'Roussel', sex: 'M', born: '1932-01-19', room: '114', s: 1, gir: 3, mob: 'fauteuil', tr: 'deux_personnes', cont: 'sonde', cog: 'legers', tex: 'tendre', hyd: 'normale', fall: 1, swal: 1, wand: 0, press: 2, dev: ['fauteuil', 'coussin', 'prothese_haut', 'oxygene'], diet: 'Diabétique', all: null, med: 'Sonde urinaire à demeure (soins IDE). Oxygène 2 L/min la nuit. Diabète : glycémie le matin.', habits: 'Ancien marin, aime raconter ses voyages.', prefs: 'Poisson, mots fléchés.', wake: '08:00', bed: '21:00', trust: ['Annie Roussel', 'Fille'] },
  { f: 'Denise', l: 'Rousseau', sex: 'F', born: '1936-03-05', room: '115', s: 1, gir: 4, mob: 'deambulateur', tr: 'aucune', cont: 'urinaire', cog: 'legers', tex: 'normale', hyd: 'normale', fall: 2, swal: 0, wand: 0, press: 0, dev: ['deambulateur', 'lunettes', 'protections', 'bas_contention'], diet: 'Sans sel', all: null, med: 'Ostéoporose : vigilance accrue en cas de chute (risque de fracture).', habits: 'Aime se promener dans le couloir après le dîner.', prefs: 'Soupe le soir.', wake: '07:00', bed: '21:00', trust: ['Patrick Rousseau', 'Fils'] },
  { f: 'Raymonde', l: 'Chevalier', sex: 'F', born: '1927-11-11', room: '116', s: 1, gir: 3, mob: 'fauteuil', tr: 'une_personne', cont: 'urinaire', cog: 'moderes', tex: 'hachee', hyd: 'normale', fall: 1, swal: 1, wand: 0, press: 1, dev: ['fauteuil', 'lunettes', 'prothese_bas', 'protections'], diet: 'Enrichi', all: 'Lactose', med: 'Intolérance au lactose : laits et yaourts sans lactose.', habits: 'Doyenne de l\'étage (99 ans). Aime qu\'on lui lise le courrier.', prefs: 'Jus d\'orange, chansons d\'opérette.', wake: '08:30', bed: '20:00', trust: ['Gérard Chevalier', 'Petit-fils'] },
  { f: 'Robert', l: 'Picard', sex: 'M', born: '1941-05-30', room: '117', s: 1, gir: 5, mob: 'autonome', tr: 'aucune', cont: 'continent', cog: 'normal', tex: 'normale', hyd: 'normale', fall: 0, swal: 0, wand: 0, press: 0, dev: ['lunettes'], diet: 'Normal', all: null, med: 'Dépression : être attentif aux signes de repli, au sommeil et à l\'appétit.', habits: 'Aime marcher dans le parc. Fumeur (espace extérieur dédié).', prefs: 'Échecs, histoire.', wake: '08:00', bed: '23:00', trust: ['Sandrine Picard', 'Fille'] },
  // ── Les Iris (unité protégée, 2e étage) ──
  { f: 'Colette', l: 'Gauthier', sex: 'F', born: '1935-02-22', room: '210', s: 2, gir: 2, mob: 'autonome', tr: 'aucune', cont: 'mixte', cog: 'severes', tex: 'hachee', hyd: 'normale', fall: 2, swal: 1, wand: 2, press: 0, dev: ['bracelet', 'protections'], diet: 'Enrichi', all: null, med: 'Maladie d\'Alzheimer évoluée. Déambulation importante, risque de fugue. Manger-mains (finger food) adapté.', habits: 'Pliait le linge chez elle : lui proposer de plier des serviettes l\'apaise.', prefs: 'Gâteaux secs, accordéon.', wake: '06:30', bed: '20:30', trust: ['Isabelle Gauthier', 'Fille'] },
  { f: 'Fernand', l: 'Leroy', sex: 'M', born: '1933-09-08', room: '211', s: 2, gir: 2, mob: 'deambulateur', tr: 'une_personne', cont: 'mixte', cog: 'severes', tex: 'mixee', hyd: 'normale', fall: 2, swal: 2, wand: 1, press: 1, dev: ['deambulateur', 'prothese_haut', 'prothese_bas', 'protections', 'lit_bas'], diet: 'Enrichi', all: null, med: 'Démence mixte. Agitation en fin de journée (syndrome crépusculaire) : approche calme, éviter la confrontation.', habits: 'Ancien agriculteur, se lève tôt. Parler de ses vaches le rassure.', prefs: 'Café, pain beurré.', wake: '06:00', bed: '20:00', trust: ['Bernard Leroy', 'Fils'] },
  { f: 'Madeleine', l: 'Perrin', sex: 'F', born: '1930-12-17', room: '212', s: 2, gir: 3, mob: 'autonome', tr: 'aucune', cont: 'urinaire', cog: 'moderes', tex: 'normale', hyd: 'normale', fall: 1, swal: 0, wand: 2, press: 0, dev: ['bracelet', 'lunettes', 'protections'], diet: 'Normal', all: null, med: 'Maladie d\'Alzheimer. Anxiété le soir : rassurer, rituel du coucher.', habits: 'Cherche souvent « sa maison ». Valider l\'émotion plutôt que contredire.', prefs: 'Photos de famille, musique des années 50.', wake: '07:30', bed: '21:00', trust: ['Chantal Perrin', 'Fille'] },
  { f: 'Suzanne', l: 'Robin', sex: 'F', born: '1938-04-29', room: '213', s: 2, gir: 2, mob: 'fauteuil', tr: 'une_personne', cont: 'mixte', cog: 'severes', tex: 'mixee', hyd: 'eau_gelifiee', fall: 1, swal: 2, wand: 0, press: 2, dev: ['fauteuil', 'coussin', 'protections'], diet: 'Hyperprotéiné', all: null, med: 'Communication verbale très limitée : utiliser l\'échelle Algoplus pour repérer la douleur.', habits: 'Aime les caresses du chat de l\'établissement.', prefs: 'Desserts lactés.', wake: '08:30', bed: '20:00', trust: ['Alain Robin', 'Époux'] },
  { f: 'Henriette', l: 'Morel', sex: 'F', born: '1932-08-06', room: '214', s: 2, gir: 3, mob: 'deambulateur', tr: 'une_personne', cont: 'urinaire', cog: 'moderes', tex: 'tendre', hyd: 'normale', fall: 2, swal: 1, wand: 1, press: 1, dev: ['deambulateur', 'lunettes', 'prothese_haut', 'protections'], diet: 'Normal', all: 'Codéine', med: 'Troubles cognitifs modérés, chutes à répétition : chaussures fermées, lit bas.', habits: 'Aime chanter. Participe à l\'atelier musique.', prefs: 'Tisane le soir.', wake: '07:30', bed: '20:30', trust: ['Martine Morel', 'Belle-fille'] },
  { f: 'Gisèle', l: 'Fournier', sex: 'F', born: '1936-10-10', room: '215', s: 2, gir: 3, mob: 'autonome', tr: 'aucune', cont: 'urinaire', cog: 'moderes', tex: 'normale', hyd: 'normale', fall: 1, swal: 0, wand: 1, press: 0, dev: ['lunettes', 'protections'], diet: 'Diabétique', all: null, med: 'Diabète et troubles cognitifs : surveiller les prises alimentaires (oublis de repas).', habits: 'Ancienne couturière, aime manipuler des tissus.', prefs: 'Pommes, émissions de cuisine.', wake: '07:00', bed: '21:00', trust: ['Olivier Fournier', 'Fils'] },
  { f: 'Andrée', l: 'Clément', sex: 'F', born: '1929-05-25', room: '216', s: 2, gir: 1, mob: 'alite', tr: 'leve_personne', cont: 'mixte', cog: 'severes', tex: 'lisse', hyd: 'eau_gelifiee', fall: 0, swal: 2, wand: 0, press: 2, dev: ['matelas_air', 'barrieres', 'protections'], diet: 'Hyperprotéiné', all: null, med: 'Grabataire. Prévention escarres renforcée. Hydratation à la cuillère (eau gélifiée).', habits: 'S\'apaise avec la voix et le toucher.', prefs: 'Musique classique douce.', wake: '09:00', bed: '19:30', trust: ['Françoise Clément', 'Fille'], ad: 1 },
  { f: 'Roger', l: 'Fontaine', sex: 'M', born: '1940-07-14', room: '217', s: 2, gir: 2, mob: 'autonome', tr: 'aucune', cont: 'urinaire', cog: 'severes', tex: 'normale', hyd: 'normale', fall: 1, swal: 0, wand: 2, press: 0, dev: ['bracelet', 'protections'], diet: 'Normal', all: null, med: 'Démence fronto-temporale. Désinhibition possible : rester calme, recadrer avec bienveillance.', habits: 'Marche beaucoup. Aime aider à mettre la table.', prefs: 'Pétanque, chansons de Brassens.', wake: '06:30', bed: '21:30', trust: ['Corinne Fontaine', 'Fille'] },
];

// Situations nutritionnelles de démonstration : IMC cible, appétit (part des repas consommée), évolution du poids
const NUTRITION_PROFILES = {
  Mercier: { bmi: 23.4, weekly: true },                       // perte de poids récente, apports faibles : bilan à faire
  Lefebvre: { bmi: 20.6, weekly: true, appetite: 0.62, usual: 1.06 }, // dénutrition déjà diagnostiquée, CNO
  Clément: { bmi: 19.4, appetite: 0.5, decline: 0.085 },      // IMC < 20 : critère de sévérité
  Fontaine: { bmi: 31.2 },                                    // obésité : l'IMC n'est pas un critère
  Picard: { noHeight: true },                                 // taille à renseigner
  Leroy: { noHeight: true },
};

// ── Génération du plan de soins à partir du profil ───────────────────
function buildCarePlan(r) {
  const t = [];
  const add = (category, label, slot, time = null, details = null, days = '1111111') => t.push({ category, label, slot, time, details, days });
  const showerDay = '0000000'.split('');
  showerDay[Math.floor(rnd() * 6)] = '1';

  // Hygiène
  if (r.mob === 'alite') add('hygiene', 'Toilette complète au lit', 'matin', '08:30', 'À deux soignants. Vérifier les points d\'appui pendant la toilette. Respecter la pudeur.');
  else if (['fauteuil', 'deambulateur'].includes(r.mob) || r.cog === 'severes') add('hygiene', 'Toilette au lavabo avec aide', 'matin', r.wake > '08:00' ? '09:00' : '08:00', 'Stimuler l\'autonomie : laisser faire ce que le résident peut faire seul.');
  else add('hygiene', 'Aide partielle à la toilette (dos, pieds)', 'matin', '08:30');
  if (r.mob !== 'alite') add('hygiene', 'Douche', 'matin', '10:00', 'Vérifier la température de l\'eau. Hydrater la peau après la douche.', showerDay.join(''));
  add('hygiene', 'Habillage', 'matin', null, r.cog !== 'normal' ? 'Proposer 2 tenues au choix maximum, dans l\'ordre d\'habillage.' : null);
  if (r.dev.includes('prothese_haut') || r.dev.includes('prothese_bas')) {
    add('hygiene', 'Soins de bouche et entretien des prothèses', 'soir', '20:00', 'Retirer, brosser, rincer et ranger les prothèses dans leur boîte nominative.');
    add('hygiene', 'Mise en place des prothèses dentaires', 'matin', null);
  } else if (r.swal === 2 || r.mob === 'alite') {
    add('hygiene', 'Soins de bouche', 'soir', '20:00', 'Bâtonnets humidifiés. Hydrater les lèvres.');
  }
  if (r.dev.includes('appareil_auditif_d') || r.dev.includes('appareil_auditif_g')) {
    add('confort', 'Mettre les appareils auditifs', 'matin');
    add('confort', 'Retirer et ranger les appareils auditifs', 'soir', null, 'Les ranger dans leur boîte, porte ouverte pour sécher.');
  }
  if (r.dev.includes('lunettes')) add('confort', 'Lunettes propres et à portée de main', 'matin');
  if (r.dev.includes('bas_contention')) {
    add('prevention', 'Pose des bas de contention', 'matin', '08:00', 'Avant le lever, jambes non œdématiées.');
    add('prevention', 'Retrait des bas de contention', 'soir', '20:30');
  }
  // Lever / coucher
  if (r.mob !== 'alite') {
    const how = { leve_personne: 'Lève-personne, à deux soignants.', deux_personnes: 'Transfert à deux soignants.', verticalisateur: 'Verticalisateur.', une_personne: 'Aide d\'une personne.', aucune: null }[r.tr];
    add('mobilisation', 'Lever et installation au fauteuil', 'matin', r.wake, how);
    add('mobilisation', 'Aide au coucher', 'soir', r.bed, r.fall === 2 ? 'Lit en position basse, sonnette et lumière à portée.' : null);
  } else {
    add('mobilisation', 'Installation au fauteuil coquille (si état le permet)', 'apres_midi', '14:30', 'Lève-personne, 2 soignants. Durée maximale 2 h.');
  }
  // Alimentation
  const needHelp = ['mixee', 'lisse'].includes(r.tex) || r.cog === 'severes' || r.mob === 'alite';
  const texLabel = { normale: '', tendre: ' (texture tendre)', hachee: ' (texture hachée)', mixee: ' (texture mixée)', lisse: ' (mixé lisse)' }[r.tex];
  add('alimentation', `${needHelp ? 'Aide au' : 'Installation pour le'} petit-déjeuner${texLabel}`, 'matin', r.wake > '08:00' ? '08:45' : '08:00', r.swal ? 'Position assise à 90°, menton légèrement fléchi.' : null);
  add('alimentation', `${needHelp ? 'Aide au repas' : 'Installation et surveillance du repas'}${texLabel}`, 'midi', '12:00', r.swal === 2 ? 'Risque élevé de fausse route : petites bouchées, ne pas presser, rester présent.' : null);
  add('alimentation', `${needHelp ? 'Aide au' : 'Installation pour le'} dîner${texLabel}`, 'soir', '18:30', r.swal === 2 ? 'Rester présent pendant tout le repas.' : null);
  add('alimentation', 'Goûter', 'apres_midi', '16:00', r.diet === 'Diabétique' ? 'Goûter adapté (sans sucre ajouté).' : null);
  if (r.diet === 'Enrichi' || r.diet === 'Hyperprotéiné') add('alimentation', 'Complément nutritionnel oral', 'matin', '10:00', 'Servi frais. Noter la quantité prise.');
  // Hydratation
  const hydLabel = { normale: 'Proposer à boire', epaissie: 'Proposer à boire (liquides épaissis)', eau_gelifiee: 'Hydratation (eau gélifiée)' }[r.hyd];
  add('hydratation', hydLabel, 'matin', '10:30', 'Noter les quantités bues dans la feuille d\'hydratation.');
  add('hydratation', hydLabel, 'apres_midi', '15:00');
  if (r.mob === 'alite' || r.cog === 'severes') add('hydratation', hydLabel, 'soir', '20:00');
  // Élimination
  if (['urinaire', 'mixte', 'urinaire_occasionnelle'].includes(r.cont)) {
    add('elimination', 'Change / contrôle de la protection', 'matin', '07:30');
    add('elimination', 'Change / contrôle de la protection', 'midi', '13:30');
    add('elimination', 'Change / contrôle de la protection', 'apres_midi', '17:00');
    add('elimination', 'Change pour la nuit', 'soir', '20:30');
    add('elimination', 'Contrôle de la protection', 'nuit', '00:30', 'Ne pas réveiller si protection sèche.');
    add('elimination', 'Change si nécessaire', 'nuit', '04:30');
  } else if (r.cont === 'continent' && r.mob !== 'autonome') {
    add('elimination', 'Accompagnement aux toilettes', 'apres_midi', '14:00');
  }
  if (r.cont === 'sonde') add('surveillance', 'Vider la poche à urine et noter la diurèse', 'matin', '07:00', 'Poche toujours sous le niveau de la vessie.');
  // Prévention escarres
  if (r.press === 2) {
    for (const [slot, time] of [['matin', '09:30'], ['midi', '12:30'], ['apres_midi', '15:30'], ['soir', '19:00'], ['nuit', '23:00'], ['nuit', '03:00']]) {
      add('prevention', 'Changement de position', slot, time, 'Alterner décubitus dorsal / latéral 30°. Talons en décharge. Ne pas masser les zones rougies.');
    }
    add('prevention', 'Surveillance des points d\'appui', 'matin', null, 'Sacrum, talons, ischions, coudes, oreilles. Toute rougeur persistante → transmettre et prévenir l\'IDE.');
  } else if (r.press === 1) {
    add('prevention', 'Surveillance des points d\'appui', 'matin', null, 'Lors de la toilette.');
  }
  // Chutes / déambulation
  if (r.fall === 2) add('prevention', 'Prévention des chutes : chaussage, éclairage, sonnette à portée', 'soir', '21:00');
  if (r.wand >= 1) add('surveillance', 'Vérifier la présence du résident (déambulation)', 'apres_midi', '16:30', 'Signaler immédiatement toute absence.');
  // Nuit
  add('surveillance', 'Ronde de surveillance', 'nuit', '23:30', 'Respiration, confort, position, protection.');
  add('surveillance', 'Ronde de surveillance', 'nuit', '03:30');
  // Pesée
  if (r.diet === 'Enrichi' || r.diet === 'Hyperprotéiné' || r.med?.includes('Pesée')) add('surveillance', 'Pesée hebdomadaire', 'matin', '07:45', 'Même balance, même heure, avant le petit-déjeuner.', '1000000');
  // Vie sociale
  if (r.cog !== 'severes' && r.mob !== 'alite') add('social', 'Proposer l\'animation du jour', 'apres_midi', '14:30', null, '0110110');
  if (r.cog === 'severes' && r.mob !== 'alite') add('social', 'Activité sensorielle / atelier mémoire', 'apres_midi', '15:00', 'Atelier en petit groupe (Snoezelen, musique, pliage).', '1010100');
  if (r.mob === 'alite') add('confort', 'Moment de présence / toucher-massage des mains', 'apres_midi', '16:30', 'Musique douce, lumière tamisée.');
  return t;
}

// ── Transmissions types ───────────────────────────────────────────────
const TRANSMISSION_TEMPLATES = [
  { cat: 'sommeil', target: 'Nuit agitée', d: 'S\'est levé(e) à plusieurs reprises entre 1 h et 4 h, cherchait la porte.', a: 'Raccompagné(e) en chambre, rassuré(e), proposition d\'une boisson chaude.', r: 'S\'est rendormi(e) vers 4 h 30.' },
  { cat: 'alimentation', target: 'Refus alimentaire', d: 'N\'a mangé que quelques bouchées au déjeuner. Dit ne pas avoir faim.', a: 'Proposition d\'un dessert lacté et d\'un complément. Installation au calme.', r: 'A pris la moitié du dessert. À surveiller au dîner.' },
  { cat: 'douleur', target: 'Douleur genou droit', d: 'Grimace à la mobilisation, cote sa douleur à 5/10.', a: 'IDE prévenu(e), installation confortable, coussin sous le genou.', r: 'Antalgique donné par l\'IDE. Réévaluation à 2/10 une heure après.' },
  { cat: 'peau', target: 'Rougeur sacrum', d: 'Rougeur qui ne blanchit pas à la pression, environ 3 cm, constatée lors de la toilette.', a: 'IDE prévenu(e). Mise en décharge, changement de position toutes les 3 h.', r: 'À réévaluer à chaque change.' },
  { cat: 'comportement', target: 'Anxiété en fin de journée', d: 'Très anxieux(se) vers 17 h, demande à rentrer chez lui/elle, pleure.', a: 'Écoute, validation de l\'émotion, promenade dans le jardin, appel de sa fille.', r: 'Apaisé(e) après l\'appel téléphonique.' },
  { cat: 'elimination', target: 'Constipation', d: 'Pas de selles depuis 3 jours, ventre ballonné, inconfort.', a: 'Information de l\'IDE, hydratation renforcée, pruneaux proposés au petit-déjeuner.', r: 'En attente.' },
  { cat: 'hydratation', target: 'Hydratation insuffisante', d: 'Boit très peu (environ 600 mL), langue sèche.', a: 'Eau gélifiée proposée toutes les heures, jus de fruits apprécié. IDE informé(e).', r: 'Environ 1 000 mL en fin de journée.' },
  { cat: 'famille', target: 'Visite de la famille', d: 'Visite de sa fille cet après-midi, qui signale que sa mère se plaint de ses prothèses dentaires.', a: 'Information transmise à l\'IDE pour avis dentiste.', r: 'RDV à prévoir.' },
  { cat: 'soins', target: 'Refus de toilette', d: 'Refus catégorique de la douche ce matin, opposant(e).', a: 'Pas de forçage, nouvelle proposition à 11 h par un(e) autre soignant(e).', r: 'Toilette au lavabo acceptée à 11 h.' },
  { cat: 'mobilite', target: 'Marche plus difficile', d: 'Marche moins assurée que d\'habitude, se tient aux murs.', a: 'Accompagnement systématique dans les déplacements, déambulateur rapproché. IDE informé(e).', r: 'Surveillance à poursuivre, kiné à solliciter.' },
  { cat: 'animation', target: 'Atelier chant', d: 'A participé avec plaisir à l\'atelier chant, a retrouvé les paroles de plusieurs chansons.', a: 'Encouragé(e) à participer la semaine prochaine.', r: 'Très souriant(e) tout l\'après-midi.' },
  { cat: 'respiratoire', target: 'Toux grasse', d: 'Toux grasse depuis ce matin, encombrement. Température 37,8 °C.', a: 'IDE prévenu(e), position demi-assise, hydratation.', r: 'Médecin appelé par l\'IDE.' },
  { cat: 'comportement', target: 'Agressivité verbale lors du soin', d: 'A crié et repoussé le soignant pendant le change.', a: 'Soin différé, approche en binôme 20 minutes plus tard, explications à chaque geste.', r: 'Change réalisé dans le calme.' },
  { cat: 'alimentation', target: 'Bon appétit retrouvé', d: 'A tout mangé au déjeuner et au dîner, a redemandé du dessert.', a: 'Félicitations, menu préféré noté.', r: null },
  { cat: 'sommeil', target: 'Bonne nuit', d: 'Nuit calme, a dormi de 21 h à 6 h sans réveil.', a: 'Rondes réalisées, protection changée à 4 h 30.', r: null },
];

const GENERAL_TRANSMISSIONS = [
  { cat: 'organisation', target: 'Lève-personne du 1er étage en panne', d: 'Le lève-personne du 1er étage ne charge plus.', a: 'Signalé au service technique. Utiliser celui du RDC en attendant.', r: null, priority: 'importante' },
  { cat: 'organisation', target: 'Livraison de protections', d: 'Livraison de protections reçue ce matin.', a: 'Rangée dans la réserve du RDC.', r: null, priority: 'normale' },
  { cat: 'organisation', target: 'Cas de gastro-entérite', d: 'Deux résidents du 1er présentent des vomissements depuis cette nuit.', a: 'Précautions contact mises en place, chariot dédié. IDEC informée.', r: 'Surveillance des autres résidents.', priority: 'importante' },
];

// ── Insertion de la démonstration ────────────────────────────────────
export async function seedDemo() {
  rnd = prng(20261211);
  const settings = getSettings();
  const now = nowIso();
  const today = localDate();
  const shiftNow = currentShift(settings);
  const slotNow = currentSlot(settings);
  const slotOrder = ['matin', 'midi', 'apres_midi', 'soir', 'nuit'];
  const passwordHash = await hashPassword(DEMO_PASSWORD);

  setSetting('establishment', {
    name: 'EHPAD Les Tilleuls (démonstration)', address: '12 rue des Tilleuls, 00000 Exemple-sur-Loire',
    phone: '01 99 00 00 00', finess: '000000000', emergency_phone: '15', on_call_phone: '06 39 98 00 01',
  });

  q.tx(() => {
    // Secteurs
    const sectorIds = SECTORS.map((s) => q.insert('sectors', s));

    // Personnel
    const users = STAFF.map((s, i) => ({
      ...s,
      id: q.insert('users', {
        username: s.username, first_name: s.first_name, last_name: s.last_name, role: s.role, job_title: s.job_title,
        sector_id: s.sector !== null ? sectorIds[s.sector] : null, phone: `06 39 98 10 ${String(10 + i).padStart(2, '0')}`,
        password_hash: passwordHash, must_change_password: 0,
        preferences: JSON.stringify(s.sector !== null ? { default_sector: sectorIds[s.sector] } : {}),
        created_at: addDays(today, -200) + 'T08:00:00.000Z', last_login_at: now,
      }),
    }));
    const byName = Object.fromEntries(users.map((u) => [u.username, u]));
    const careStaff = users.filter((u) => u.role !== 'admin');
    const dayAS = users.filter((u) => u.role === 'aide_soignant' && !u.username.match(/petit|chauvin/));
    const nightAS = users.filter((u) => ['l.petit', 'm.chauvin'].includes(u.username));
    const nurses = users.filter((u) => u.role === 'infirmier');
    const authorFor = (slot, sectorIdx) => {
      if (slot === 'nuit') return pick(nightAS);
      const pool = dayAS.filter((u) => u.sector === sectorIdx);
      return pick(pool.length ? pool : dayAS);
    };

    // Résidents + plans de soins
    const residents = RESIDENTS.map((r, i) => {
      const doc = DOCTORS[i % DOCTORS.length];
      const admission = addDays(today, -Math.round(between(60, 1400)));
      const id = q.insert('residents', {
        first_name: r.f, last_name: r.l, sex: r.sex, birth_date: r.born, room: r.room, sector_id: sectorIds[r.s],
        admission_date: admission, gir: r.gir, status: 'present', allergies: r.all, medical_notes: r.med, diet: r.diet,
        texture: r.tex, hydration_texture: r.hyd, mobility: r.mob, transfer_aid: r.tr, continence: r.cont, cognitive: r.cog,
        fall_risk: r.fall, swallowing_risk: r.swal, wandering_risk: r.wand, pressure_risk: r.press,
        hydration_target_ml: r.mob === 'alite' ? 1300 : 1500, devices: JSON.stringify(r.dev),
        habits: r.habits, preferences: r.prefs, wake_time: r.wake, bed_time: r.bed,
        doctor_name: doc[0], doctor_phone: doc[1],
        trusted_person_name: r.trust[0], trusted_person_relation: r.trust[1], trusted_person_phone: `06 39 98 20 ${String(10 + i).padStart(2, '0')}`,
        advance_directives: r.ad ? 1 : 0, advance_directives_place: r.ad ? 'Dossier médical (bureau infirmier)' : null,
        created_at: admission + 'T10:00:00.000Z', updated_at: now,
      });
      const plan = buildCarePlan(r);
      const tasks = plan.map((t) => ({
        ...t,
        id: q.insert('care_tasks', { ...t, resident_id: id, active: 1, created_by: byName['demo.ide'].id, created_at: addDays(today, -60) + 'T09:00:00.000Z', updated_at: now }),
      }));
      return { ...r, id, sectorIdx: r.s, tasks };
    });
    const R = (lastName) => residents.find((r) => r.l === lastName);

    // Validation des soins : 30 jours d'historique + journée en cours
    const doneSlotsToday = slotOrder.slice(0, Math.max(0, slotOrder.indexOf(slotNow)));
    const careToday = careDate(settings);
    // Créneau en cours : soins prévus depuis plus de 10 minutes, presque tous déjà validés
    const minutes = (hhmm) => { const [hh, mm] = hhmm.split(':').map(Number); return hh * 60 + mm; };
    const slotStart = minutes(settings.slots?.[slotNow]?.start || '00:00');
    const elapsed = (hhmm) => (minutes(hhmm) - slotStart + 1440) % 1440;
    const nowInSlot = elapsed(localTime());
    const doneInCurrentSlot = (t) => t.slot === slotNow && t.time && elapsed(t.time) + 10 <= nowInSlot && chance(0.85);
    for (let d = 30; d >= 0; d--) {
      const date = addDays(careToday, -d);
      const wd = weekdayIndex(date);
      for (const r of residents) {
        for (const t of r.tasks) {
          if (t.days[wd] !== '1') continue;
          if (d === 0 && !doneSlotsToday.includes(t.slot) && !doneInCurrentSlot(t)) continue;
          if (d > 0 && chance(0.03)) continue; // quelques oublis de traçabilité
          let status = 'fait'; let comment = null;
          const x = rnd();
          if (x < 0.03) { status = 'refuse'; comment = pick(['Refus, reproposé plus tard.', 'Refuse ce matin, opposant(e).', 'Ne souhaite pas, respecté.']); }
          else if (x < 0.05) { status = 'partiel'; comment = pick(['Fatigué(e), fait en partie.', 'Douleur, soin écourté.']); }
          else if (x < 0.06) { status = 'reporte'; comment = 'Reporté : résident(e) en animation.'; }
          const author = authorFor(t.slot, r.sectorIdx);
          const time = t.time || { matin: '09:00', midi: '12:30', apres_midi: '15:30', soir: '19:30', nuit: '02:00' }[t.slot];
          q.insert('care_logs', {
            task_id: t.id, resident_id: r.id, date, status, comment, user_id: author.id,
            done_at: localToIso(t.slot === 'nuit' && time < '12:00' ? addDays(date, 1) : date, time),
          });
        }
      }
    }

    // ── Observations ─────────────────────────────────────────────────
    const obs = (r, type, date, time, value, value2 = null, text = null, comment = null, author = null) => {
      const u = author || authorFor(time >= '21:30' || time < '06:45' ? 'nuit' : 'matin', r.sectorIdx);
      if (Date.parse(localToIso(date, time)) > Date.now()) return null; // pas de mesure dans le futur
      return q.insert('observations', {
        resident_id: r.id, type, value, value2, text_value: text, measured_at: localToIso(date, time), date,
        user_id: u.id, comment, created_at: localToIso(date, time),
      });
    };
    const recentObsIds = [];
    for (const r of residents) {
      const baseWeight = r.sex === 'F' ? between(50, 70) : between(62, 84);
      const baseSys = between(115, 145);
      const isDiab = r.diet === 'Diabétique';
      const losing = r.l === 'Mercier';
      // Taille et poids habituel : IMC cible, quelques situations typiques pour la démonstration
      const prof = NUTRITION_PROFILES[r.l] || {};
      const heightCm = round(Math.sqrt(baseWeight / (prof.bmi || between(22.8, 28.5))) * 100, 0);
      q.run('UPDATE residents SET height_cm = ?, height_source = ?, usual_weight_kg = ? WHERE id = ?',
        prof.noHeight ? null : heightCm, prof.noHeight ? null : r.mob === 'alite' ? 'chumlea' : 'toise',
        prof.usual ? round(baseWeight * prof.usual, 1) : null, r.id);
      // Pesées : une fois par mois (jour propre à chaque résident) sur 7 mois, chaque semaine si suivi renforcé
      const weightAt = (daysAgo) => {
        if (losing) return daysAgo > 63 ? baseWeight * between(0.996, 1.004) : baseWeight * (1 - ((63 - daysAgo) / 7) * 0.0135);
        if (prof.decline) return baseWeight * (1 + (daysAgo / 182) * prof.decline) + between(-0.2, 0.2);
        return baseWeight + between(-0.5, 0.5);
      };
      const weighDay = String(1 + ((r.id * 7) % 23)).padStart(2, '0');
      const weighDates = new Set();
      for (let m = 6; m >= 0; m--) {
        const [y, mo] = today.split('-').map(Number);
        weighDates.add(`${new Date(Date.UTC(y, mo - 1 - m, 1)).toISOString().slice(0, 8)}${weighDay}`);
      }
      if (prof.weekly || losing) for (let w = 8; w >= 0; w--) weighDates.add(addDays(today, -w * 7 - 1));
      for (const date of [...weighDates].sort()) {
        if (date > today) continue;
        const id = obs(r, 'poids', date, '07:45', round(weightAt(daysBetween(date, today)), 1));
        if (id && date >= addDays(today, -2)) recentObsIds.push(id);
      }
      // Constantes tous les 3 jours (quotidien pour certains)
      const every = ['Lefebvre', 'Guérin', 'Roussel', 'Clément'].includes(r.l) ? 1 : 3;
      for (let d = 30; d >= 0; d -= every) {
        const date = addDays(today, -d);
        if (d === 0 && slotOrder.indexOf(slotNow) < 1 && every > 1) continue;
        const ids = [
          obs(r, 'tension', date, '08:15', Math.round(baseSys + between(-12, 12)), Math.round(between(62, 85))),
          obs(r, 'pouls', date, '08:15', Math.round(between(62, 92))),
          obs(r, 'temperature', date, '08:15', round(between(36.2, 37.3), 1)),
          obs(r, 'spo2', date, '08:15', Math.round(between(93, 99))),
        ];
        if (d <= 1) recentObsIds.push(...ids);
      }
      if (isDiab) {
        for (let d = 14; d >= 0; d--) {
          const id = obs(r, 'glycemie', addDays(today, -d), '07:30', round(between(0.95, 1.9), 2), null, null, null, pick(nurses));
          if (d <= 1) recentObsIds.push(id);
        }
      }
      // Repas et hydratation (14 jours)
      const appetite = prof.appetite ?? (losing ? 0.45 : r.cog === 'severes' ? 0.85 : 0.92);
      const tracked = r.mob === 'alite' || r.swal >= 1 || r.cog === 'severes' || losing || r.diet === 'Enrichi';
      for (let d = 14; d >= 0; d--) {
        const date = addDays(today, -d);
        const meals = [['petit_dejeuner', '08:30', 'matin'], ['dejeuner', '12:45', 'midi'], ['gouter', '16:15', 'apres_midi'], ['diner', '19:00', 'soir']];
        for (const [meal, time, slot] of meals) {
          if (d === 0 && slotOrder.indexOf(slot) > slotOrder.indexOf(slotNow)) continue;
          const pct = Math.max(0, Math.min(100, Math.round((appetite + between(-0.3, 0.2)) * 4) * 25));
          obs(r, 'repas', date, time, pct, null, meal);
        }
        if (tracked) {
          const lowYesterday = r.l === 'Robin' && d === 1;
          const drinks = [['08:30', 200], ['10:30', 150], ['12:45', 200], ['15:00', 150], ['16:15', 150], ['18:30', 200], ['20:00', 100]];
          for (const [time, ml] of drinks) {
            const slot = time < '11:30' ? 'matin' : time < '14:00' ? 'midi' : time < '18:00' ? 'apres_midi' : 'soir';
            if (d === 0 && slotOrder.indexOf(slot) > slotOrder.indexOf(slotNow)) continue;
            if (lowYesterday && chance(0.5)) continue;
            obs(r, 'hydratation', date, time, Math.round(ml * between(lowYesterday ? 0.4 : 0.7, 1.15) / 10) * 10);
          }
        }
        // Selles
        const constipated = r.l === 'Bonnet';
        if (!(constipated && d <= 4) && chance(0.6)) obs(r, 'selles', date, pick(['07:30', '10:00', '14:00', '20:30']), pick([3, 4, 4, 4, 5, 2]), null, pick(['normal', 'normal', 'peu']));
        // Sommeil
        if (d >= 1 && chance(0.7)) obs(r, 'sommeil', date, '06:00', null, null, r.cog === 'severes' ? pick(['bon', 'reveils', 'agite', 'deambulation']) : pick(['bon', 'bon', 'bon', 'reveils']), null, pick(nightAS));
      }
      // Douleur pour certains résidents
      if (['Laurent', 'Henry', 'Robin'].includes(r.l)) {
        for (let d = 10; d >= 0; d -= 2) obs(r, 'douleur', addDays(today, -d), '10:00', Math.round(between(1, 4)));
      }
    }
    // Fièvre aujourd'hui chez un résident + douleur intense chez un autre
    // (la veille si l'on initialise la démonstration avant 9 h)
    const feverDay = Date.parse(localToIso(today, '08:40')) <= Date.now() ? today : addDays(today, -1);
    recentObsIds.push(obs(R('Roussel'), 'temperature', feverDay, '07:50', 38.4, null, null, 'Frissons au réveil', byName['demo.ide']));
    recentObsIds.push(obs(R('Laurent'), 'douleur', feverDay, '08:40', 6, null, null, 'Douleur genoux au lever', byName['demo.as']));

    // Évaluation des règles d'alerte sur les mesures récentes
    for (const id of recentObsIds.filter(Boolean)) {
      const o = q.get('SELECT * FROM observations WHERE id = ?', id);
      evaluateObservation(o);
    }

    // ── Transmissions (3 derniers jours) ─────────────────────────────
    const transIds = [];
    for (let d = 2; d >= 0; d--) {
      const date = addDays(today, -d);
      for (let k = 0; k < 9; k++) {
        const r = pick(residents);
        const tpl = pick(TRANSMISSION_TEMPLATES);
        const hour = d === 0 ? Math.min(Math.floor(between(6, 23)), Math.max(7, new Date().getHours() - 1)) : Math.floor(between(6, 23));
        const time = hm(hour, Math.floor(between(0, 59)));
        const author = hour < 7 || hour >= 21 ? pick(nightAS) : chance(0.25) ? pick(nurses) : authorFor('matin', r.sectorIdx);
        const priority = tpl.cat === 'peau' || tpl.cat === 'douleur' || tpl.cat === 'respiratoire' ? 'importante' : 'normale';
        const created = localToIso(date, time);
        if (Date.parse(created) > Date.now()) continue;
        const shift = time >= '06:45' && time < '13:45' ? 'matin' : time >= '13:45' && time < '21:00' ? 'soir' : 'nuit';
        transIds.push(q.insert('transmissions', {
          resident_id: r.id, user_id: author.id, category: tpl.cat, target: tpl.target, data: tpl.d, action: tpl.a, result: tpl.r,
          priority, shift, created_at: created,
        }));
      }
    }
    for (const [i, g] of GENERAL_TRANSMISSIONS.entries()) {
      transIds.push(q.insert('transmissions', {
        resident_id: null, user_id: (i === 2 ? byName['demo.ide'] : byName['t.garnier']).id, category: g.cat, target: g.target,
        data: g.d, action: g.a, result: g.r, priority: g.priority, shift: 'matin', created_at: localToIso(addDays(today, Date.parse(localToIso(today, '10:15')) > Date.now() ? -i - 1 : -i), '10:15'),
      }));
    }
    // Lecture : les transmissions anciennes sont lues par la plupart des soignants
    for (const tid of transIds) {
      const t = q.get('SELECT user_id, created_at FROM transmissions WHERE id = ?', tid);
      const ageH = (Date.now() - Date.parse(t.created_at)) / 3600000;
      for (const u of careStaff) {
        if (u.id === t.user_id || (ageH > 18 && chance(0.85)) || (ageH > 6 && chance(0.4))) {
          q.run('INSERT OR IGNORE INTO transmission_reads (transmission_id, user_id, read_at) VALUES (?, ?, ?)', tid, u.id, t.created_at);
        }
      }
    }

    // ── Événements indésirables ──────────────────────────────────────
    const incident = (r, type, daysAgo, time, data) => q.insert('incidents', {
      resident_id: r.id, type, occurred_at: localToIso(addDays(today, -daysAgo), time), user_id: data.author.id,
      created_at: localToIso(addDays(today, -daysAgo), time), updated_at: now,
      location: data.location, description: data.description, circumstances: data.circumstances || null,
      consequences: data.consequences || null, injuries: data.injuries || null, witness: data.witness || null,
      actions_taken: data.actions || null, severity: data.severity || 'mineure', nurse_informed: 1,
      doctor_informed: data.doctor ? 1 : 0, family_informed: data.family ? 1 : 0, status: data.status || 'declare',
      analysis: data.analysis || null, corrective_actions: data.corrective || null, analyzed_by: data.analysis ? byName['demo.cadre'].id : null,
    });
    incident(R('Morel'), 'chute', 18, '06:40', { author: byName['l.petit'], location: 'Chambre, près du lit', description: 'Retrouvée assise au sol au pied du lit lors de la ronde.', circumstances: 'Voulait aller aux toilettes seule, chaussons non mis.', injuries: 'Aucune lésion visible.', actions: 'Non relevée avant l\'examen de l\'IDE. Relevée à deux. Surveillance neurologique.', status: 'clos', analysis: 'Lever nocturne pour élimination. Absence de chaussage.', corrective: 'Accompagnement aux toilettes à 0 h 30 et 4 h 30. Veilleuse allumée. Chaussons fermés au pied du lit.', family: 1 });
    incident(R('Morel'), 'chute', 4, '17:20', { author: byName['k.moreau'], location: 'Couloir du 2e étage', description: 'Chute en marchant sans son déambulateur.', injuries: 'Hématome avant-bras gauche.', actions: 'IDE prévenue, glace, surveillance.', severity: 'moderee', doctor: 1, family: 1, status: 'en_analyse', analysis: 'Deuxième chute en moins de 3 semaines.' });
    incident(R('Bonnet'), 'chute', 9, '07:10', { author: byName['demo.as'], location: 'Salle de bain', description: 'Malaise au lever avec chute, se relève difficilement.', circumstances: 'Lever rapide sans temps d\'assise au bord du lit (hypotension orthostatique connue).', injuries: 'Aucune.', actions: 'Allongé, jambes surélevées, constantes prises (TA 95/60), IDE prévenu.', status: 'clos', analysis: 'Hypotension orthostatique.', corrective: 'Rappel du protocole de lever progressif. Bas de contention avant le lever.' });
    incident(R('Leroy'), 'fausse_route', 2, '12:25', { author: byName['i.roux'], location: 'Salle à manger du 2e', description: 'Toux importante pendant le repas, visage rouge.', actions: 'Repas arrêté, penché en avant, claques dans le dos. Récupération rapide. IDE prévenu.', severity: 'moderee', status: 'declare' });
    incident(R('Fontaine'), 'agressivite', 1, '18:05', { author: byName['n.benali'], location: 'Couloir', description: 'A bousculé une autre résidente qui lui barrait le passage.', consequences: 'Pas de blessure.', actions: 'Séparation des deux résidents, apaisement, diversion (mettre la table).', status: 'declare' });

    // ── Plaies ───────────────────────────────────────────────────────
    const w1 = q.insert('wounds', { resident_id: R('Lefebvre').id, type: 'escarre', location: 'Talon droit', stage: 2, size: '2 x 1,5 cm', description: 'Phlyctène percée, fond rose.', status: 'ouverte', opened_at: addDays(today, -12), user_id: byName['demo.ide'].id, created_at: now });
    q.insert('wound_notes', { wound_id: w1, user_id: byName['demo.ide'].id, stage: 2, size: '2,5 x 2 cm', note: 'Pansement hydrocolloïde. Talon en décharge (coussin).', created_at: localToIso(addDays(today, -12), '10:00') });
    q.insert('wound_notes', { wound_id: w1, user_id: byName['c.girard'].id, stage: 2, size: '2 x 1,5 cm', note: 'Évolution favorable, bords propres. Poursuite des soins.', created_at: localToIso(addDays(today, -5), '10:30') });
    q.insert('wounds', { resident_id: R('Clément').id, type: 'rougeur', location: 'Sacrum', stage: 1, size: '3 cm', description: 'Rougeur ne blanchissant pas à la pression.', status: 'ouverte', opened_at: addDays(today, -1), user_id: byName['k.moreau'].id, created_at: now });
    q.insert('wounds', { resident_id: R('Henry').id, type: 'dermabrasion', location: 'Bras gauche', size: '4 cm', description: 'Déchirure cutanée lors d\'un transfert.', status: 'cicatrisee', opened_at: addDays(today, -25), closed_at: addDays(today, -10), user_id: byName['t.garnier'].id, created_at: now });

    // ── Évaluations ──────────────────────────────────────────────────
    const assess = (r, scale, answers, score, interpretation, level, daysAgo, author) => q.insert('assessments', {
      resident_id: r.id, scale, answers: JSON.stringify(answers), score, interpretation, level, user_id: author.id,
      created_at: localToIso(addDays(today, -daysAgo), '11:00'),
    });
    assess(R('Lefebvre'), 'braden', { perception: 2, humidite: 2, activite: 1, mobilite: 2, nutrition: 2, friction: 1 }, 10, 'Risque élevé (10–12)', 'eleve', 12, byName['demo.ide']);
    assess(R('Guérin'), 'norton', { etat_general: 2, etat_mental: 2, activite: 1, mobilite: 1, incontinence: 1 }, 7, "Risque élevé d'escarre (≤ 12)", 'eleve', 20, byName['c.girard']);
    assess(R('Clément'), 'braden', { perception: 1, humidite: 2, activite: 1, mobilite: 1, nutrition: 2, friction: 1 }, 8, 'Risque très élevé (≤ 9)', 'tres_eleve', 6, byName['demo.ide']);
    assess(R('Robin'), 'algoplus', { visage: 1, regard: 0, plaintes: 1, corps: 1, comportements: 0 }, 3, 'Douleur probable (score ≥ 2)', 'douleur', 3, byName['k.moreau']);
    assess(R('Robin'), 'algoplus', { visage: 0, regard: 0, plaintes: 1, corps: 0, comportements: 0 }, 1, 'Douleur peu probable (score < 2)', 'absence', 1, byName['i.roux']);
    assess(R('Mercier'), 'mnasf', { appetit: 1, poids: 0, motricite: 1, stress: 2, neuro: 1, imc: 1 }, 6, 'Dénutrition probable (0–7)', 'denutrition', 7, byName['demo.ide']);
    assess(R('Blanc'), 'norton', { etat_general: 3, etat_mental: 2, activite: 2, mobilite: 2, incontinence: 1 }, 10, "Risque élevé d'escarre (≤ 12)", 'eleve', 30, byName['c.girard']);

    // ── Bilans nutritionnels (critères HAS 2021) ─────────────────────
    const nutri = (r, daysAgo, data, author) => q.insert('nutrition_assessments', {
      resident_id: r.id, assessed_at: addDays(today, -daysAgo), grip_kg: null, chair_stand_s: null, calf_cm: null,
      sarcopenia: null, malabsorption: null, pathology: null, pathology_note: null, albumin_g_l: null, doctor: null, note: null,
      ...data, measures: JSON.stringify(data.measures || []), created_by: author.id, created_at: localToIso(addDays(today, -daysAgo), '14:30'),
    });
    const doctorName = (r) => q.get('SELECT doctor_name FROM residents WHERE id = ?', r.id).doctor_name;
    nutri(R('Lefebvre'), 45, {
      calf_cm: 28.5, malabsorption: 0, pathology: 1, pathology_note: 'Escarre du talon droit (stade 2)', albumin_g_l: 31.5,
      conclusion: 'denutrition', measures: ['enrichissement', 'cno', 'collations', 'suivi_apports', 'pesee_hebdo', 'dieteticien'],
      doctor: doctorName(R('Lefebvre')), note: 'CNO à 10 h et 16 h, enrichissement des purées. Réévaluation dans un mois avec la diététicienne.',
    }, byName['demo.ide']);
    nutri(R('Robin'), 95, {
      calf_cm: 32, malabsorption: 0, pathology: 0, conclusion: 'non_denutri', measures: ['suivi_apports'],
      note: 'Poids stable, apports satisfaisants avec la texture mixée.',
    }, byName['c.girard']);

    // ── Planning (mois en cours et suivant) ─────────────────────────
    const start = addDays(today.slice(0, 8) + '01', -weekdayIndex(today.slice(0, 8) + '01')); // lundi précédant le 1er du mois
    const end = addDays(start, 70);
    for (const [idx, u] of users.entries()) {
      if (!u.pattern) continue;
      const pattern = u.pattern.split('');
      for (let i = 0, d = start; d <= end; i++, d = addDays(d, 1)) {
        let code = pattern[(i + idx) % pattern.length];
        if (u.role === 'cadre') code = pattern[weekdayIndex(d)];
        q.run('INSERT OR REPLACE INTO schedule (user_id, date, shift_code, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)', u.id, d, code, byName['demo.cadre'].id, now);
      }
    }
    // L'aide-soignante de démonstration travaille au poste en cours aujourd'hui
    const demoCode = { matin: 'M', soir: 'S', nuit: 'N' }[shiftNow];
    q.run('INSERT OR REPLACE INTO schedule (user_id, date, shift_code, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)', byName['demo.as'].id, today, demoCode, byName['demo.cadre'].id, now);
    // Quelques congés / formations
    q.run("UPDATE schedule SET shift_code = 'CA', note = 'Congés annuels' WHERE user_id = ? AND date BETWEEN ? AND ?", byName['f.diallo'].id, addDays(today, 10), addDays(today, 16));
    q.run("UPDATE schedule SET shift_code = 'F', note = 'Formation gestes et postures' WHERE user_id = ? AND date = ?", byName['t.garnier'].id, addDays(today, 5));
    // Demandes d'échange
    const findWork = (uid, from) => {
      for (let i = 0; i < 20; i++) {
        const d = addDays(from, i);
        const e = q.get('SELECT shift_code FROM schedule WHERE user_id = ? AND date = ?', uid, d);
        if (e && ['M', 'S', 'N', 'J'].includes(e.shift_code)) return d;
      }
      return addDays(from, 3);
    };
    const nDate = findWork(byName['n.benali'].id, addDays(today, 3));
    q.insert('swap_requests', { requester_id: byName['n.benali'].id, requester_date: nDate, target_user_id: byName['demo.as'].id, target_date: nDate, reason: 'Rendez-vous médical en fin de journée.', status: 'en_attente', created_at: now });
    const gDate = findWork(byName['t.garnier'].id, addDays(today, 6));
    q.insert('swap_requests', { requester_id: byName['t.garnier'].id, requester_date: gDate, target_user_id: byName['f.diallo'].id, target_date: gDate, reason: 'Mariage d\'un ami.', status: 'acceptee', responded_at: now, created_at: now });

    // ── Annonces ─────────────────────────────────────────────────────
    const ann = (title, body, priority, pinned, author, daysAgo) => q.insert('announcements', { title, body, priority, pinned, author_id: author.id, created_at: localToIso(addDays(today, -daysAgo), '09:00') });
    const a1 = ann('Épidémie de grippe : mesures renforcées', 'Plusieurs cas de grippe sont confirmés dans le secteur. Jusqu\'à nouvel ordre :\n\n- port du masque chirurgical pour tous les soins ;\n- friction hydro-alcoolique avant et après chaque résident ;\n- repas en chambre pour les résidents symptomatiques ;\n- signaler toute fièvre ou toux à l\'IDE sans attendre.\n\nMerci à toutes et à tous pour votre vigilance.', 'importante', 1, byName['demo.cadre'], 1);
    ann('Repas de Noël et animation', 'Le repas de Noël aura lieu le 24 décembre à midi en salle de restaurant, avec la chorale de l\'école voisine à 15 h. Pensez à vérifier les textures adaptées avec la cuisine. Les familles sont les bienvenues (inscription à l\'accueil).', 'normale', 0, byName['demo.cadre'], 3);
    ann('Nouveau protocole : prévention des chutes', 'Le protocole « Prévention et conduite à tenir face aux chutes » a été mis à jour. Merci de le lire et de valider votre lecture dans l\'onglet Protocoles avant la fin du mois.', 'normale', 0, byName['demo.ide'], 6);
    for (const u of careStaff) if (chance(0.5) && u.username !== 'demo.as') q.run('INSERT OR IGNORE INTO announcement_reads (announcement_id, user_id, read_at) VALUES (?, ?, ?)', a1, u.id, now);

    // ── Messagerie ───────────────────────────────────────────────────
    const general = q.insert('channels', { name: 'Équipe', description: 'Canal général de toute l\'équipe', kind: 'public', created_at: now });
    const sectorChannels = SECTORS.map((s, i) => q.insert('channels', { name: `Secteur ${s.name.split(' — ')[0]}`, description: `Discussion de l'équipe du secteur ${s.name}`, kind: 'public', sector_id: sectorIds[i], created_at: now }));
    const msg = (ch, user, body, minutesAgo) => q.insert('messages', { channel_id: ch, user_id: user.id, body, created_at: new Date(Date.now() - minutesAgo * 60000).toISOString() });
    msg(general, byName['demo.cadre'], 'Bonjour à tous ! Rappel : réunion d\'équipe jeudi à 14 h en salle de pause (point sur les transmissions et le plan grippe).', 60 * 26);
    msg(general, byName['t.garnier'], 'Bien noté, je serai là.', 60 * 25);
    msg(general, byName['f.diallo'], 'Est-ce que quelqu\'un sait où est rangé le deuxième pèse-personne ?', 60 * 5);
    msg(general, byName['n.benali'], 'Il est dans la réserve du RDC, à côté des protections 👍', 60 * 4.5);
    msg(general, byName['demo.ide'], 'Pensez à noter les hydratations sur la feuille du jour, surtout pour les résidents à risque (alertes automatiques le lendemain matin).', 90);
    msg(sectorChannels[0], byName['n.benali'], 'Mme Dubois a demandé son journal ce matin, il n\'a pas été livré. Je l\'ai signalé à l\'accueil.', 60 * 3);
    msg(sectorChannels[0], byName['demo.as'], 'Merci Nadia ! Je passe la voir après les toilettes.', 60 * 2.8);
    msg(sectorChannels[2], byName['k.moreau'], 'M. Leroy était très agité hier soir, la diversion avec les photos de la ferme a bien marché.', 60 * 14);
    msg(sectorChannels[2], byName['i.roux'], 'Super idée, je le note dans ses habitudes de vie.', 60 * 13);
    const dm = q.insert('channels', { name: 'Message direct', kind: 'direct', direct_key: [byName['demo.ide'].id, byName['demo.as'].id].sort((a, b) => a - b).join(':'), created_at: now });
    q.run('INSERT INTO channel_members (channel_id, user_id) VALUES (?, ?), (?, ?)', dm, byName['demo.ide'].id, dm, byName['demo.as'].id);
    msg(dm, byName['demo.ide'], 'Sophie, peux-tu reprendre la température de M. Roussel vers 11 h ? Il avait 38,4 ce matin.', 45);
    for (const u of careStaff) {
      if (u.username === 'demo.as') continue;
      for (const ch of [general, ...sectorChannels]) {
        const last = q.get('SELECT MAX(id) m FROM messages WHERE channel_id = ?', ch).m || 0;
        q.run('INSERT OR REPLACE INTO channel_reads (channel_id, user_id, last_read_id) VALUES (?, ?, ?)', ch, u.id, chance(0.6) ? last : Math.max(0, last - 2));
      }
    }

    // ── Protocoles, attestations, quiz ───────────────────────────────
    seedProtocols(byName['demo.ide'].id);
    const protocols = q.all('SELECT id, version FROM protocols');
    for (const u of careStaff) {
      for (const p of protocols) if (chance(u.username === 'demo.as' ? 0.3 : 0.55)) q.run('INSERT OR IGNORE INTO protocol_acks (protocol_id, user_id, version, acked_at) VALUES (?, ?, ?, ?)', p.id, u.id, p.version, now);
    }
    const quizIds = ['quiz-escarres', 'quiz-chutes', 'quiz-hygiene-mains', 'quiz-transmissions', 'quiz-fausse-route'];
    for (const u of careStaff.filter((x) => x.role === 'aide_soignant')) {
      for (const qid of quizIds) {
        if (!chance(0.5)) continue;
        const score = Math.round(between(4, 8));
        q.insert('quiz_results', { user_id: u.id, quiz_id: qid, score, total: 8, answers: '[]', created_at: localToIso(addDays(today, -Math.round(between(1, 40))), '15:00') });
      }
    }

    // ── Agenda des résidents ─────────────────────────────────────────
    const appt = (resident, data, author = byName['demo.ide']) => {
      const a = {
        transport: 'aucun', transport_booked: 0, prep: {}, remind_minutes: null, ...data, resident_id: resident.id,
      };
      const startsAt = localToIso(a.date, a.time || '00:00');
      const ref = a.departure_time || a.time;
      const remindAt = a.remind_minutes !== null && ref ? new Date(Date.parse(localToIso(a.date, ref)) - a.remind_minutes * 60000).toISOString() : null;
      return q.insert('appointments', {
        ...a, prep: JSON.stringify(a.prep), starts_at: startsAt, remind_at: remindAt,
        created_by: author.id, created_at: now, updated_by: author.id, updated_at: now,
      });
    };
    const hourIn = (n) => { // heure ronde n heures après maintenant (bornée à la journée)
      const hNow = Number(localTime().slice(0, 2));
      return `${String(Math.min(22, Math.max(8, hNow + n))).padStart(2, '0')}:30`;
    };
    // Aujourd'hui
    const cardioTime = hourIn(3);
    const [ch, cm] = cardioTime.split(':').map(Number);
    const cardioDeparture = `${String(ch - 1).padStart(2, '0')}:${String(cm + 15).padStart(2, '0')}`; // 45 min avant
    appt(R('Dubois'), {
      kind: 'consultation', title: 'Consultation de cardiologie', practitioner: 'Dr Morel', location: 'Centre hospitalier — cardiologie, 2e étage',
      date: today, time: cardioTime, departure_time: cardioDeparture, transport: 'vsl', transport_booked: 1, escort: 'Sa fille Hélène (rejoint sur place)',
      prep: { dlu: true, ordonnance: true, carte_vitale: false, appareils: false }, remind_minutes: 30,
      notes: 'Apporter le dernier ECG et le relevé de poids de la semaine.',
    });
    appt(R('Laurent'), { kind: 'bien_etre', title: 'Coiffeur — coupe et mise en plis', location: 'Salon de coiffure (rez-de-chaussée)', date: today, time: hourIn(1) }, byName['demo.as']);
    appt(R('Girard'), { kind: 'visite', title: 'Visite de sa fille et de ses petits-enfants', date: today, time: hourIn(4), notes: 'Goûter prévu en salle des familles.' }, byName['demo.as']);
    appt(R('Henry'), { kind: 'paramedical', title: 'Kinésithérapie — marche et équilibre', practitioner: 'M. Caron, kinésithérapeute', date: today, time: hourIn(2), remind_minutes: 15 });
    // Demain : prise de sang à jeun, passage du médecin
    appt(R('Lambert'), {
      kind: 'examen', title: 'Bilan sanguin (glycémie à jeun, HbA1c)', practitioner: 'Laboratoire — prélèvement sur place', location: 'Chambre 11',
      date: addDays(today, 1), time: '07:45', prep: { a_jeun: false, ordonnance: true },
      notes: 'Prélèvement par l\'IDE. Petit-déjeuner après le prélèvement ; décaler l\'insuline selon la prescription.',
    });
    appt(R('Masson'), { kind: 'medecin', title: 'Passage du médecin traitant — renouvellement', practitioner: DOCTORS[7 % DOCTORS.length][0], date: addDays(today, 1), time: '14:00', remind_minutes: 15 });
    // Cette semaine et les suivantes
    appt(R('Roussel'), {
      kind: 'examen', title: 'Radiographie du thorax', location: 'Cabinet de radiologie du centre-ville', date: addDays(today, 3), time: '10:15', departure_time: '09:30',
      transport: 'ambulance', transport_booked: 0, escort: 'Ambulancier seul', prep: { dlu: false, ordonnance: false, carte_vitale: false, examens: false, appareils: false }, remind_minutes: 60,
      notes: 'Transport allongé non nécessaire : fauteuil. Oxygène portable à prévoir.',
    });
    appt(R('Bonnet'), {
      kind: 'hospitalisation', title: 'Pose d\'un stimulateur cardiaque', practitioner: 'Pr Lemoine', location: 'Clinique du Parc — cardiologie',
      date: addDays(today, 8), time: '08:00', departure_time: '07:15', end_date: addDays(today, 11), end_time: '16:00',
      transport: 'ambulance', transport_booked: 1, escort: 'Son épouse rejoint la clinique',
      prep: { a_jeun: false, dlu: false, ordonnance: false, carte_vitale: false, traitement: false, appareils: false, tenue: false, famille: true }, remind_minutes: 60,
    });
    appt(R('Picard'), { kind: 'sortie', title: 'Déjeuner chez sa fille', date: addDays(today, 5), time: '11:30', end_time: '17:30', transport: 'famille', transport_booked: 1, escort: 'Sa fille Sandrine', prep: { traitement: false, tenue: false }, remind_minutes: 30 }, byName['demo.as']);
    appt(R('Faure'), { kind: 'consultation', title: 'Consultation ORL — appareil auditif', practitioner: 'Dr Benoît', location: 'Cabinet ORL, 4 place du Marché', date: addDays(today, 6), time: '15:00', departure_time: '14:30', transport: 'taxi', transport_booked: 1, escort: 'Bénévole de l\'association', prep: { carte_vitale: false, appareils: false, ordonnance: false }, remind_minutes: 30 });
    // Série : kinésithérapie deux fois par semaine pour M. Henry (mardi et vendredi sur 4 semaines)
    const series = 'demo-kine-henry';
    for (let i = 1; i <= 21; i++) {
      const d = addDays(today, i);
      if (![1, 4].includes(weekdayIndex(d))) continue;
      q.run('INSERT INTO appointments (resident_id, kind, title, practitioner, date, time, starts_at, series_id, created_by, created_at, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        R('Henry').id, 'paramedical', 'Kinésithérapie — marche et équilibre', 'M. Caron, kinésithérapeute', d, '10:30', localToIso(d, '10:30'), series, byName['demo.ide'].id, now, byName['demo.ide'].id, now);
    }
    // Historique : rendez-vous passés
    const past = appt(R('Mercier'), { kind: 'consultation', title: 'Consultation diététique', practitioner: 'Mme Vidal, diététicienne', date: addDays(today, -6), time: '11:00', prep: { appareils: true } });
    q.run("UPDATE appointments SET status = 'fait', outcome = 'Enrichissement des repas confirmé, compléments oraux maintenus. Pesée hebdomadaire. Prochain point dans 1 mois.', done_by = ?, done_at = ? WHERE id = ?",
      byName['demo.ide'].id, localToIso(addDays(today, -6), '12:00'), past);
    const cancelled = appt(R('Gauthier'), { kind: 'consultation', title: 'Consultation mémoire', practitioner: 'Dr Arnaud, gériatre', location: 'Hôpital de jour gériatrique', date: addDays(today, -2), time: '14:00', transport: 'vsl', transport_booked: 1 });
    q.run("UPDATE appointments SET status = 'annule', cancel_reason = 'Reportée par l''hôpital (médecin absent) — nouvelle date à confirmer.' WHERE id = ?", cancelled);

    // ── Contentions (prescriptions, poses, surveillances) ───────────
    const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
    const hNow = Number(localTime().slice(0, 2));
    const isNight = hNow >= 20 || hNow < 7;
    const nightStart = Math.min(Date.parse(localToIso(hNow >= 20 ? today : addDays(today, -1), '20:00')), Date.now() - 5 * 60000);
    const okItems = (extra = {}) => ({ respiration: true, peau: true, installation: true, confort: true, ...extra });
    const doctorOf = (resident) => q.get('SELECT doctor_name FROM residents WHERE id = ?', resident.id).doctor_name;
    const restraint = (resident, data, author = byName['demo.ide']) => {
      const id = q.insert('restraints', {
        period: 'nuit', validity_hours: 24, check_minutes: 60, release_minutes: null, informed_resident: 0, informed_family: 1,
        status: 'active', applied: 0, created_by: author.id, updated_at: now, ...data, resident_id: resident.id,
        valid_until: new Date(Date.parse(data.prescribed_at) + (data.validity_hours || 24) * 3600000).toISOString(),
      });
      q.insert('restraint_events', { restraint_id: id, user_id: author.id, action: 'prescribe', details: JSON.stringify({ prescriber: data.prescriber, validity_hours: data.validity_hours || 24 }), created_at: data.created_at });
      return id;
    };
    const rEvent = (id, user, action, at, details = null) => q.insert('restraint_events', { restraint_id: id, user_id: user.id, action, details: details ? JSON.stringify(details) : null, created_at: at });
    const rCheck = (id, resident, user, at, items, comment = null) => q.insert('restraint_checks', {
      restraint_id: id, resident_id: resident.id, user_id: user.id, checked_at: at, items: JSON.stringify(items),
      anomaly: Object.entries(items).some(([k, v]) => ['respiration', 'peau', 'installation', 'confort'].includes(k) && v === false) ? 1 : 0, comment,
    });
    // Reconductions quotidiennes des 3 derniers jours (la dernière est la prescription en cours)
    const renewals = (id, prescriber, lastAt) => {
      for (let d = 3; d >= 1; d--) rEvent(id, byName['demo.ide'], 'renew', new Date(Date.parse(lastAt) - d * 24 * 3600000).toISOString(), { prescriber });
      rEvent(id, byName['demo.ide'], 'renew', lastAt, { prescriber, note: 'Réévaluation en équipe : mesure toujours nécessaire, alternatives maintenues.' });
    };
    // Surveillances horaires d'une nuit (de la pose à 7 h, ou jusqu'à maintenant si la nuit est en cours)
    const nightRound = (id, resident) => {
      const end = isNight ? Date.now() - 20 * 60000 : Date.parse(localToIso(today, '06:55'));
      let i = 0;
      for (let t = nightStart + 55 * 60000; t <= end; t += 60 * 60000, i++) {
        rCheck(id, resident, nightAS[i % nightAS.length], new Date(t).toISOString(),
          okItems(i % 3 === 1 ? { hydratation: true, elimination: true, mobilisation: true } : {}));
      }
      rEvent(id, nightAS[0], 'apply', new Date(nightStart).toISOString());
      if (isNight) {
        q.run('UPDATE restraints SET applied = 1, applied_since = ? WHERE id = ?', new Date(nightStart).toISOString(), id);
      } else {
        rEvent(id, dayAS[0], 'remove', new Date(Math.min(Date.parse(localToIso(today, '07:15')), Date.now() - 5 * 60000)).toISOString());
      }
    };

    const r1 = restraint(R('Lefebvre'), {
      type: 'barrieres', details: 'Deux barrières complètes', period_details: 'Du coucher (20 h) au lever',
      reason: 'Matelas à air qui rend le bord du lit instable ; mouvements nocturnes avec risque de chute du lit.',
      alternatives: 'Lit bas avec tapis au sol essayé (incompatible avec le matelas à air). Passages rapprochés en début de nuit et veilleuse.',
      prescriber: doctorOf(R('Lefebvre')), prescribed_at: ago(180), consent_notes: 'Sa fille Brigitte, personne de confiance, a été informée et a donné son accord.',
      annex_date: addDays(today, -60), created_at: ago(30 * 24 * 60),
    });
    renewals(r1, doctorOf(R('Lefebvre')), ago(180));
    nightRound(r1, R('Lefebvre'));

    const r2 = restraint(R('Guérin'), {
      type: 'barrieres', details: 'Deux barrières, protections en mousse', period: 'permanente',
      reason: 'Alitement complet, mouvements involontaires des membres : risque de chute du lit.',
      alternatives: 'Lit bas Alzheimer non disponible ; installation en décubitus latéral avec coussins de positionnement.',
      prescriber: doctorOf(R('Guérin')), prescribed_at: ago(300), check_minutes: 60, applied: 1, applied_since: ago(6 * 24 * 60),
      consent_notes: 'Mme Guérin ne peut pas exprimer son avis. Sa fille a été informée lors de la réunion de projet de soins.',
      annex_date: addDays(today, -190), created_at: ago(6 * 24 * 60),
    }, byName['c.girard']);
    renewals(r2, doctorOf(R('Guérin')), ago(300));
    for (let i = 0; i < 8; i++) {
      rCheck(r2, R('Guérin'), i < 4 ? pick(dayAS) : pick(nightAS), ago(40 + i * 60),
        okItems(i % 3 === 0 ? { hydratation: true, elimination: true, mobilisation: true } : { hydratation: i % 2 === 0 }));
    }

    const r3 = restraint(R('Clément'), {
      type: 'barrieres', details: 'Deux barrières complètes', period_details: 'La nuit et pendant les siestes',
      reason: 'Grabataire, glissements vers le bord du lit pendant le sommeil.',
      alternatives: 'Cale de positionnement, lit en position basse.',
      prescriber: doctorOf(R('Clément')), prescribed_at: ago(26 * 60), created_at: ago(20 * 24 * 60),
      consent_notes: 'Information de la famille à confirmer.', informed_family: 0,
    });
    rEvent(r3, byName['demo.ide'], 'renew', ago(26 * 60), { prescriber: doctorOf(R('Clément')) });
    nightRound(r3, R('Clément'));

    const r4 = restraint(R('Robin'), {
      type: 'ceinture_fauteuil', details: 'Ceinture pelvienne', period: 'jour', period_details: 'Au fauteuil, de 10 h à 12 h et de 14 h à 18 h',
      reason: 'Se lève brusquement du fauteuil sans pouvoir tenir debout : 3 chutes en 2 mois malgré les mesures en place.',
      alternatives: 'Détecteur de sortie de fauteuil, accompagnement aux activités, chaussage adapté, révision du traitement sédatif avec le médecin.',
      prescriber: doctorOf(R('Robin')), prescribed_at: ago(240), release_minutes: 120, applied: 1, applied_since: ago(100), informed_resident: 1,
      consent_notes: 'Expliqué à Mme Robin avec des mots simples ; son fils a donné son accord.', annex_date: addDays(today, -30), created_at: ago(45 * 24 * 60),
    }, byName['c.girard']);
    renewals(r4, doctorOf(R('Robin')), ago(240));
    rEvent(r4, byName['demo.as'], 'apply', ago(100));
    rCheck(r4, R('Robin'), byName['demo.as'], ago(72), okItems({ hydratation: true }));
    rCheck(r4, R('Robin'), pick(dayAS), ago(24 * 60 + 60), okItems({ hydratation: true, elimination: true, mobilisation: true }));
    rCheck(r4, R('Robin'), pick(dayAS), ago(24 * 60 + 120), { respiration: true, peau: false, installation: true, confort: true, hydratation: true },
      'Rougeur sous la ceinture côté gauche : ceinture desserrée d\'un cran, IDE prévenue. Rougeur disparue au contrôle suivant.');

    const r5 = restraint(R('Morel'), {
      type: 'tablette', period: 'jour', reason: 'Chutes répétées en se levant seule du fauteuil.',
      alternatives: 'Programme de marche avec le kinésithérapeute.', prescriber: doctorOf(R('Morel')), prescribed_at: ago(12 * 24 * 60),
      release_minutes: 120, created_at: ago(40 * 24 * 60), informed_resident: 1,
    });
    q.run("UPDATE restraints SET status = 'arretee', stop_reason = ?, stopped_at = ?, stopped_by = ? WHERE id = ?",
      'Remplacée par un détecteur de sortie de fauteuil et un accompagnement à la marche (réévaluation en équipe).', ago(10 * 24 * 60), byName['demo.ide'].id, r5);
    rEvent(r5, byName['demo.ide'], 'stop', ago(10 * 24 * 60), { reason: 'Remplacée par un détecteur de sortie de fauteuil et un accompagnement à la marche.' });
  });

  runPeriodicChecks();
  console.log('[seed] Données de démonstration chargées (mot de passe des comptes : ' + DEMO_PASSWORD + ').');
}

// ── Exécution en ligne de commande ───────────────────────────────────
if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  const reset = process.argv.includes('--reset');
  if (reset && config.dbPath !== ':memory:') {
    for (const suffix of ['', '-wal', '-shm']) {
      try { fs.unlinkSync(config.dbPath + suffix); } catch { /* absent */ }
    }
  }
  open();
  if (q.get('SELECT COUNT(*) n FROM users').n > 0) {
    console.log('La base contient déjà des données. Utilisez --reset pour la réinitialiser.');
  } else {
    await seedDemo();
  }
  close();
}
