// Aide intégrée : guides pas à pas, questions fréquentes et nouveautés.
//   #/aide?q=hors+ligne    → recherche
//   #/aide?sujet=tournee   → ouvre une fiche
//   #/aide?section=nouveautes
import { h, icon, mount, debounce } from '../core/dom.js';
import { state, can } from '../core/store.js';
import { setQuery } from '../core/router.js';
import { pageHeader, empty } from '../core/ui.js';
import { NEWS } from '../core/news.js';

const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Petits constructeurs de contenu
const p = (...c) => h('p', null, ...c);
const b = (t) => h('strong', null, t);
const steps = (...items) => h('ol.help-steps', null, items.map((x) => h('li', null, x)));
const list = (...items) => h('ul.help-list', null, items.map((x) => h('li', null, x)));
const go = (href, text) => h('a.help-link', { href }, text, icon('chevron-right', 'icon-sm'));
const q = (t) => `«\u00a0${t}\u00a0»`;

const isManager = () => can('stats.view') || can('users.manage') || can('settings.manage');

const SECTIONS = [
  { key: 'debut', title: 'Premiers pas', icon: 'play' },
  { key: 'quotidien', title: 'Au quotidien', icon: 'clipboard-check' },
  { key: 'securite', title: 'Hors connexion et sécurité', icon: 'shield' },
  { key: 'encadrement', title: 'Encadrement', icon: 'chart', show: isManager },
];

const TOPICS = [
  // ── Premiers pas ──
  {
    id: 'installer', section: 'debut', icon: 'smartphone', title: 'Installer l\'application sur le téléphone',
    keys: 'installer écran d\'accueil android iphone ipad tablette pwa raccourci icône plein écran',
    body: () => [
      p('L\'application s\'installe directement depuis le navigateur, sans passer par un magasin d\'applications.'),
      list(
        [b('Android (Chrome) : '), 'menu ⋮ en haut à droite, puis ', q('Installer l\'application'), ' (ou ', q('Ajouter à l\'écran d\'accueil'), ').'],
        [b('iPhone et iPad (Safari) : '), 'bouton Partager (carré avec une flèche), puis ', q('Sur l\'écran d\'accueil'), '.'],
      ),
      p('Elle s\'ouvre ensuite en plein écran, comme une application classique, et peut recevoir les notifications.'),
      go('#/profil', 'Voir l\'installation dans Mon profil'),
    ],
  },
  {
    id: 'secteur', section: 'debut', icon: 'layers', title: 'Choisir mon secteur',
    keys: 'secteur étage unité filtre par défaut',
    body: () => [
      p('Le sélecteur de secteur, en haut de la tournée, des résidents, des transmissions et de la surveillance, filtre ce qui s\'affiche. Le choix est conservé sur l\'appareil.'),
      p('Le secteur proposé à l\'ouverture de l\'application se règle dans Mon profil, rubrique ', q('Affichage et confort de lecture'), '.'),
      go('#/profil', 'Régler mon secteur par défaut'),
    ],
  },
  {
    id: 'notifications', section: 'debut', icon: 'bell', title: 'Recevoir les notifications sur le téléphone',
    keys: 'notification push alerte rappel son sonnerie iphone android pendant mes postes',
    body: () => [
      steps(['Ouvrez ', b('Mon profil'), ', rubrique ', q('Notifications'), '.'], ['Touchez ', q('Activer sur cet appareil'), ' puis acceptez la demande du téléphone.'], 'Choisissez les catégories qui vous concernent (alertes, messages, échanges de poste…).'),
      p('Une notification indique seulement qu\'une information vous attend : elle ne contient aucune donnée de santé. Les alertes et rappels de soins peuvent être limités à vos heures de poste.'),
      p(b('Sur iPhone : '), 'installez d\'abord l\'application sur l\'écran d\'accueil (iOS 16.4 ou plus récent), puis activez les notifications depuis l\'application installée.'),
      go('#/profil', 'Activer les notifications'),
    ],
  },
  {
    id: 'affichage', section: 'debut', icon: 'sun', title: 'Adapter l\'affichage : thème sombre, taille du texte',
    keys: 'mode sombre nuit clair taille police texte grand contraste vibration lisibilité',
    body: () => [
      p('Dans Mon profil, rubrique ', q('Affichage et confort de lecture'), ' :'),
      list(
        [b('Thème sombre'), ' pour reposer les yeux la nuit (ou ', q('Automatique'), ' pour suivre le réglage du téléphone) ;'],
        [b('Taille du texte'), ' grande ou très grande ;'],
        [b('Contraste élevé'), ' pour renforcer les textes et les bordures ;'],
        [b('Vibration'), ' à chaque validation (téléphones Android).'],
      ),
      go('#/profil', 'Ouvrir Mon profil'),
    ],
  },
  {
    id: 'agenda-telephone', section: 'debut', icon: 'calendar', title: 'Voir mon planning dans l\'agenda du téléphone',
    keys: 'planning agenda calendrier google outlook ical ics postes horaires synchroniser',
    body: () => [
      p('Dans Mon profil, rubrique ', q('Mon planning dans l\'agenda du téléphone'), ', touchez ', q('Ajouter à mon agenda'), '. Vos postes apparaissent alors dans l\'agenda habituel du téléphone et se mettent à jour d\'eux-mêmes.'),
      p('Ce lien est personnel : ne le partagez pas. En cas de doute, ', q('Créer un nouveau lien'), ' désactive l\'ancien.'),
      go('#/profil', 'Ajouter mon planning à mon agenda'),
    ],
  },

  // ── Au quotidien ──
  {
    id: 'tournee', section: 'quotidien', icon: 'clipboard-check', title: 'Valider un soin pendant la tournée',
    keys: 'tournée soin valider case fait partiel refusé reporté non fait motif rattrapage tout valider plan de soins',
    body: () => [
      steps(
        ['Ouvrez ', b('Ma tournée'), ' et choisissez le moment de la journée (matin, midi, après-midi, soir, nuit).'],
        ['Touchez la case d\'un soin : il est validé ', q('Fait'), ', à votre nom et à l\'heure.'],
        ['Touchez-la à nouveau pour un autre statut : fait partiellement, refusé par le résident, reporté ou non fait. Le motif est demandé pour un refus ou un soin non fait.'],
      ),
      p(b('Tout valider'), ' enregistre en une fois les soins restants d\'un résident. L\'interrupteur ', q('À faire uniquement'), ' masque ce qui est déjà fait.'),
      p('Oubli ? Vous pouvez encore saisir les soins des ', b(`${can('care.plan') ? 7 : 2} jours précédents`), ' avec les flèches de date.'),
      go('#/tournee', 'Ouvrir ma tournée'),
    ],
  },
  {
    id: 'transmissions', section: 'quotidien', icon: 'file-text', title: 'Rédiger une transmission ciblée',
    keys: 'transmission ciblée dar données actions résultats cible relève urgent priorité lu non lu',
    body: () => [
      steps(
        ['Dans ', b('Transmissions'), ' (ou depuis le dossier du résident), touchez ', q('Nouvelle transmission'), '.'],
        ['Indiquez la ', b('cible'), ' : le sujet en quelques mots (ex. : douleur, refus alimentaire, chute).'],
        ['Complétez ', b('D'), 'onnées (ce que vous avez observé), ', b('A'), 'ctions (ce qui a été fait) et ', b('R'), 'ésultats (l\'évolution, ce qui reste à surveiller).'],
      ),
      p('Vos collègues la voient aussitôt ; elle reste ', q('non lue'), ' pour chacun jusqu\'à sa lecture. Une transmission urgente prévient aussi l\'équipe par une alerte.'),
      go('#/transmissions', 'Ouvrir les transmissions'),
    ],
  },
  {
    id: 'surveillance', section: 'quotidien', icon: 'activity', title: 'Saisir les repas, l\'hydratation et les constantes',
    keys: 'surveillance repas hydratation boisson verre élimination selles urines constantes tension pouls température douleur poids sommeil humeur seuil',
    body: () => [
      p('Dans ', b('Surveillance'), ', choisissez l\'onglet (repas, hydratation, élimination, constantes, nuit et humeur), puis touchez la valeur sur la ligne du résident. Une saisie erronée se retire d\'un toucher.'),
      p('Lorsqu\'une mesure dépasse un seuil fixé par l\'établissement, une alerte est créée pour l\'équipe concernée. L\'interprétation reste celle des professionnels de santé.'),
      go('#/surveillance', 'Ouvrir la surveillance'),
    ],
  },
  {
    id: 'alertes', section: 'quotidien', icon: 'bell', title: 'Traiter une alerte',
    keys: 'alerte vu résoudre résolue seuil prise en compte',
    body: () => [
      list(
        [b('Vu'), ' indique à l\'équipe que vous avez pris l\'alerte en compte.'],
        [b('Résoudre'), ' la clôt, avec une note si besoin (infirmiers et cadres).'],
      ),
      p('Chaque action garde la trace de qui l\'a faite et quand.'),
      go('#/alertes', 'Voir les alertes'),
    ],
  },
  {
    id: 'fin-de-poste', section: 'quotidien', icon: 'clipboard', title: 'Avant de partir : la check-list de fin de poste',
    keys: 'fin de poste relève départ check-list oubli rappel avant de partir',
    body: () => [
      p('L\'écran ', b('Avant de partir'), ' rassemble ce qui reste à vérifier sur votre poste : soins non validés, alertes non vues, surveillances et pesées attendues, transmissions non lues, rendez-vous à venir.'),
      p('Le poste est déduit de votre planning ; vous pouvez en choisir un autre en haut de l\'écran. Un rappel peut aussi arriver sur le téléphone peu avant la fin du poste.'),
      go('#/fin-de-poste', 'Ouvrir la check-list'),
    ],
  },
  {
    id: 'evenement', section: 'quotidien', icon: 'flag', title: 'Déclarer une chute ou un événement indésirable',
    keys: 'chute événement indésirable déclaration fausse route agressivité fugue incident',
    body: () => [
      p('Depuis l\'accueil, touchez ', q('Déclarer un événement'), ', ou ouvrez ', b('Événements indésirables'), '. Décrivez ce qui s\'est passé et les mesures prises : une alerte prévient l\'équipe et l\'encadrement assure le suivi de la déclaration.'),
      go('#/evenements', 'Ouvrir les événements'),
    ],
  },
  {
    id: 'qr', section: 'quotidien', icon: 'qr', title: 'Ouvrir un dossier en scannant la porte',
    keys: 'qr code étiquette chambre porte scanner appareil photo',
    body: () => [
      p('Visez l\'étiquette QR de la chambre avec l\'appareil photo du téléphone : le dossier du résident s\'ouvre dans l\'application (après connexion si besoin).'),
      can('residents.edit') ? p('Les étiquettes s\'impriment depuis ', b('Résidents'), ', bouton ', q('Étiquettes QR'), '.') : null,
    ],
  },
  {
    id: 'messages', section: 'quotidien', icon: 'message', title: 'Écrire à un collègue ou à l\'équipe',
    keys: 'message messagerie discussion secteur annonce collègue cadre',
    body: () => [
      p('Dans ', b('Messages'), ' : messages directs, discussions par secteur et annonces de l\'encadrement. La recherche en haut de l\'écran permet aussi de retrouver un collègue.'),
      go('#/messages', 'Ouvrir la messagerie'),
    ],
  },
  {
    id: 'planning', section: 'quotidien', icon: 'repeat', title: 'Consulter mon planning et proposer un échange',
    keys: 'planning poste horaire échange remplacement repos congé',
    body: () => [
      p('Dans ', b('Planning'), ', retrouvez vos postes et ceux de l\'équipe. Pour échanger un poste, proposez l\'échange à un collègue : il s\'applique une fois accepté par ce collègue puis validé par le cadre.'),
      go('#/planning', 'Ouvrir le planning'),
    ],
  },

  // ── Hors connexion et sécurité ──
  {
    id: 'hors-ligne', section: 'securite', icon: 'wifi-off', title: 'Sans réseau (Wi-Fi coupé, sous-sol…)',
    keys: 'hors ligne hors connexion réseau wifi synchronisation en attente envoi',
    body: () => [
      p('Les écrans déjà consultés restent lisibles. Vos saisies (soins, surveillance, transmissions, pesées, contentions, événements, rendez-vous) sont conservées sur l\'appareil et envoyées automatiquement au retour du réseau.'),
      p('Le badge ', q('en attente'), ' en haut de l\'écran indique combien de saisies restent à envoyer. Évitez de vous déconnecter tant qu\'il est affiché.'),
    ],
  },
  {
    id: 'verrouillage', section: 'securite', icon: 'lock', title: 'Pourquoi l\'application se verrouille-t-elle ?',
    keys: 'verrouillage session inactivité déconnexion automatique sécurité',
    body: () => [
      p(`Après ${state.settings?.security?.idle_lock_minutes || 10} minutes sans activité (réglage de l'établissement), la session se verrouille pour protéger les données des résidents. Reconnectez-vous pour reprendre là où vous en étiez.`),
    ],
  },
  {
    id: 'tablette', section: 'securite', icon: 'logout', title: 'Utiliser une tablette partagée',
    keys: 'tablette partagée appareil commun déconnexion fin de poste',
    body: () => [
      p('En fin de poste, déconnectez-vous (menu, puis ', q('Se déconnecter'), ') : l\'appareil cesse aussi de recevoir vos notifications. Le collègue suivant se connecte avec son propre compte.'),
    ],
  },
  {
    id: 'mot-de-passe', section: 'securite', icon: 'key', title: 'Mot de passe oublié ou à changer',
    keys: 'mot de passe oublié changer réinitialiser compte bloqué verrouillé',
    body: () => [
      p('Pour le changer : Mon profil, rubrique ', q('Mot de passe'), '.'),
      p('Oublié ou compte bloqué après plusieurs essais ? Demandez à votre cadre ou à l\'administrateur de le réinitialiser : vous choisirez un nouveau mot de passe à la connexion suivante.'),
    ],
  },
  {
    id: 'limites', section: 'securite', icon: 'info', title: 'Ce que l\'application ne fait pas',
    keys: 'diagnostic médical dispositif responsabilité seuils interprétation',
    body: () => [
      p('AideSoin organise et trace le travail de l\'équipe. Elle ne pose pas de diagnostic et ne remplace pas le jugement des professionnels : les seuils d\'alerte sont fixés par l\'établissement et l\'interprétation revient aux infirmiers, au médecin coordonnateur et aux médecins traitants.'),
    ],
  },

  // ── Encadrement ──
  {
    id: 'pilotage', section: 'encadrement', icon: 'chart', title: 'Suivre les indicateurs',
    keys: 'pilotage indicateurs statistiques qualité traçabilité export gir',
    show: () => can('stats.view'),
    body: () => [
      p(b('Pilotage'), ' présente la traçabilité des soins, les chutes, les alertes, la lecture des protocoles et les résultats des quiz, sur 7 jours, 30 jours, 3 ou 12 mois, par secteur. Les données s\'exportent pour les rapports.'),
      go('#/pilotage', 'Ouvrir le pilotage'),
    ],
  },
  {
    id: 'personnel', section: 'encadrement', icon: 'user-plus', title: 'Créer un compte et réinitialiser un mot de passe',
    keys: 'personnel compte utilisateur rôle création désactiver réinitialiser',
    show: () => can('users.manage'),
    body: () => [
      p('Dans ', b('Personnel'), ', créez les comptes avec leur rôle (aide-soignant, infirmier, cadre, administrateur). Un mot de passe temporaire est fourni ; la personne le remplace à sa première connexion. Désactivez le compte d\'un agent qui quitte l\'établissement.'),
      go('#/admin/personnel', 'Ouvrir le personnel'),
    ],
  },
  {
    id: 'parametres', section: 'encadrement', icon: 'sliders', title: 'Paramétrer l\'établissement',
    keys: 'paramètres secteurs postes horaires créneaux seuils alertes établissement',
    show: () => can('settings.manage'),
    body: () => [
      p('Dans ', b('Paramètres'), ' : secteurs, horaires des postes et des moments de soins, seuils d\'alerte de la surveillance et règles de sécurité (verrouillage).'),
      go('#/admin/parametres', 'Ouvrir les paramètres'),
    ],
  },
];

function topicNode(t) {
  const body = h('div.help-body', null, t.body());
  const node = h('details.help-topic', { id: `aide-${t.id}` },
    h('summary', null, h('span.help-topic-icon', null, icon(t.icon, 'icon-sm')), h('span.grow', null, t.title), icon('chevron-down', 'icon-sm help-chevron')),
    body);
  node._search = norm(`${t.title} ${t.keys} ${body.textContent}`);
  return node;
}

function newsSection() {
  return h('section.help-section.help-news', { id: 'aide-nouveautes' },
    h('h2.help-section-title', null, icon('sparkles'), 'Nouveautés'),
    NEWS.map((ed) => h('div.card', null,
      h('div.card-header', null, h('h3.card-title', null, ed.title)),
      h('ul.news-list', null, ed.items.map((it) => h('li', null,
        h('span.news-icon', null, icon(it.icon, 'icon-sm')),
        h('div.grow', null, h('div.strong', null, it.title), h('div.small.muted', null, it.text),
          it.href && it.href !== '#/aide' ? go(it.href, 'Ouvrir') : null)))))));
}

export default async function helpPage(ctx) {
  const query = ctx.query || {};
  const sections = SECTIONS.filter((s) => !s.show || s.show()).map((s) => {
    const topics = TOPICS.filter((t) => t.section === s.key && (!t.show || t.show())).map(topicNode);
    return { ...s, topics, node: h('section.help-section', { id: `aide-${s.key}` }, h('h2.help-section-title', null, icon(s.icon), s.title), topics) };
  }).filter((s) => s.topics.length);
  const news = newsSection();
  const noResult = h('div', { hidden: true });

  const search = h('input.input', {
    type: 'search', value: query.q || '', placeholder: 'Rechercher : hors ligne, transmission, mot de passe…',
    attrs: { 'aria-label': 'Rechercher dans l\'aide' },
  });
  const apply = () => {
    const terms = norm(search.value).split(/\s+/).filter(Boolean);
    let shown = 0;
    for (const s of sections) {
      let inSection = 0;
      for (const t of s.topics) {
        const match = terms.every((w) => t._search.includes(w));
        t.hidden = !match;
        if (match) inSection++;
        // Une recherche ouvre les fiches trouvées (jusqu'à 3) ; l'effacer les referme
        if (terms.length) t.open = match && shown + inSection <= 3;
      }
      s.node.hidden = !inSection;
      shown += inSection;
    }
    news.hidden = !!terms.length;
    noResult.hidden = shown > 0;
    if (!shown) {
      mount(noResult, empty('search', 'Aucune fiche ne correspond', 'Essayez un autre mot, ou posez la question à votre cadre de santé.',
        h('a.btn', { href: '#/messages' }, icon('message'), 'Écrire un message')));
    }
  };
  search.addEventListener('input', debounce(() => { setQuery({ q: search.value.trim() || null }); apply(); }, 150));

  const scrollTo = (el) => el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const jump = h('div.help-jump', { attrs: { role: 'navigation', 'aria-label': 'Rubriques de l\'aide' } },
    [...sections.map((s) => h('button.chip', { type: 'button', onClick: () => { search.value = ''; apply(); scrollTo(s.node); } }, s.title)),
      h('button.chip', { type: 'button', onClick: () => { search.value = ''; apply(); scrollTo(news); } }, icon('sparkles', 'icon-sm'), 'Nouveautés')]);

  const contact = h('div.card.help-contact', null,
    h('div.row.gap-m.wrap', null,
      h('span.help-topic-icon.lg', null, icon('help-circle')),
      h('div.grow', null, h('div.strong', null, 'Une question sans réponse ?'),
        h('div.small.muted', null, 'Votre cadre de santé ou le référent de l\'application peut vous aider. La page de présentation décrit aussi toutes les fonctions.')),
      h('div.row.gap-s.wrap', null,
        h('a.btn', { href: '#/messages' }, icon('message'), 'Écrire un message'),
        h('a.btn.btn-ghost', { href: '/decouvrir/' }, 'Présentation', icon('external', 'icon-sm')))));

  const page = h('div.page.help-page', null,
    pageHeader('Aide', 'Guides pas à pas, questions fréquentes et nouveautés de l\'application'),
    h('div.help-search', null, icon('search'), search),
    jump,
    noResult,
    sections.map((s) => s.node),
    news,
    contact);

  if (query.q) apply();
  // Ouverture directe d'une fiche ou de la rubrique « Nouveautés »
  requestAnimationFrame(() => {
    if (query.sujet) {
      const t = page.querySelector(`#aide-${CSS.escape(query.sujet)}`);
      if (t) { t.open = true; scrollTo(t); }
    } else if (query.section === 'nouveautes') scrollTo(news);
  });
  return page;
}
