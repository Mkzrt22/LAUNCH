// Nouveautés de l'application, de la plus récente à la plus ancienne.
// L'identifiant de la première édition est mémorisé dans les préférences (news_seen) quand la personne
// a vu ou fermé le bandeau « Quoi de neuf ? » de l'accueil : ajoutez une édition en tête pour qu'il réapparaisse.
export const NEWS = [
  {
    id: '2026-12',
    title: 'Décembre 2026',
    items: [
      {
        icon: 'clipboard-check', href: '#/fin-de-poste',
        title: '« Avant de partir » : la check-list de fin de poste',
        text: 'Soins restant à valider, alertes non vues, surveillances et transmissions du poste : ce qu\'il reste à vérifier avant la relève, avec un rappel sur le téléphone.',
      },
      {
        icon: 'utensils', href: '#/nutrition',
        title: 'Suivi nutritionnel',
        text: 'Pesées du mois et éléments de repérage de la dénutrition selon la recommandation HAS 2021, à partir des pesées et des repas tracés. Le diagnostic reste posé par les professionnels.',
      },
      {
        icon: 'link', href: '#/contentions',
        title: 'Suivi des contentions',
        text: 'Prescription, surveillances programmées, mobilisations et réévaluation, avec des rappels.',
      },
      {
        icon: 'calendar-check', href: '#/agenda',
        title: 'Agenda des résidents',
        text: 'Consultations, examens et sorties, avec les préparatifs à cocher : à jeun, ordonnance, transport, dossier de liaison…',
      },
      {
        icon: 'bell', href: '#/profil',
        title: 'Notifications sur le téléphone',
        text: 'Alertes, messages et rappels, sans aucune donnée de santé dans la notification. À activer dans Mon profil.',
      },
      {
        icon: 'calendar', href: '#/profil',
        title: 'Mon planning dans l\'agenda du téléphone',
        text: 'Vos postes s\'affichent dans l\'agenda de votre téléphone et se mettent à jour d\'eux-mêmes. À activer dans Mon profil.',
      },
      {
        icon: 'qr',
        title: 'Étiquettes QR des chambres',
        text: 'Scanner l\'étiquette de la porte avec l\'appareil photo ouvre directement le dossier du résident.',
      },
      {
        icon: 'smartphone', href: '#/aide',
        title: 'Plus confortable sur téléphone',
        text: 'Tirer l\'écran vers le bas pour actualiser (application installée), vibration à chaque validation et cette aide intégrée.',
      },
    ],
  },
];

export const LATEST_NEWS = NEWS[0].id;
