# Architecture et référence de l'API

## 1. Vue d'ensemble

```
Navigateur (PWA)                                   Serveur Node.js 22
┌──────────────────────────────┐   HTTPS + JSON   ┌─────────────────────────────────────┐
│ index.html + modules ES      │ ───────────────▶ │ Express 5                            │
│  core/   routeur, API, DOM   │                  │  sécurité : en-têtes, CSRF, débit    │
│  pages/  chargées à la       │ ◀─── SSE ─────── │  authentification (cookie session)   │
│          demande             │  (temps réel)    │  routes REST /api/...                │
│ service worker (sw.js)       │                  │  règles d'alerte (périodiques)       │
│ IndexedDB : file hors ligne  │                  │  rappels (chaque minute)             │
│ notifications (Push API)     │ ◀── Web Push ─── │  envoi Web Push (RFC 8291 / 8292)    │
└──────────────────────────────┘   (FCM, APNs…)   │ SQLite (node:sqlite, mode WAL)       │
                                                  └─────────────────────────────────────┘
```

Le même serveur sert aussi la **page de présentation** publique `/decouvrir/` (HTML statique, sans script en ligne) et le flux iCalendar `/ical/<jeton>.ics` des agents qui ont abonné leur agenda.

Les fichiers statiques (`server/lib/static.js`) sont compressés (Brotli ou gzip) et gardés en mémoire, sauf les vidéos : elles sont lues sur le disque et servies par plages d'octets (requêtes `Range`, réponses 206), comme l'exige Safari.

Principes :
- **Aucune étape de compilation** : le code du navigateur est servi tel quel (modules ES).
- **Une seule dépendance** côté serveur (Express). SQLite est intégré à Node.js 22.
- **Le serveur fait foi** : droits, validations, calculs de scores, corrections de quiz et alertes sont exécutés côté serveur.
- **Sécurité par construction** : l'interface est construite avec une fonction `h()` qui crée des nœuds DOM (jamais de `innerHTML`), la CSP interdit tout script ou style en ligne.

## 2. Modèle de données (principales tables)

| Table | Contenu |
|---|---|
| `users`, `sessions` | Personnel (rôle, secteur, préférences, verrouillage) et sessions (empreinte SHA-256 du jeton) |
| `sectors` | Secteurs / unités (dont unité protégée) |
| `residents` | Identité, séjour, GIR, autonomie, textures, risques (chute, fausse route, escarre, fugue), appareillages, habitudes de vie, contacts, directives anticipées |
| `care_tasks`, `care_logs` | Plan de soins (moment, heure, jours de la semaine) et validations (une par soin et par jour de soins) |
| `transmissions`, `transmission_reads` | Transmissions ciblées DAR et accusés de lecture par personne |
| `observations` | Mesures : constantes, repas, hydratation, selles, urines, sommeil, humeur |
| `alerts` | Alertes automatiques (clé de règle pour la déduplication) et manuelles |
| `incidents` | Événements indésirables et leur analyse |
| `wounds`, `wound_notes` | Plaies / escarres et leur suivi |
| `assessments` | Évaluations (Norton, Braden, Algoplus, MNA-SF) |
| `schedule`, `swap_requests` | Planning (un poste par agent et par jour) et échanges |
| `announcements`, `channels`, `messages`… | Communication d'équipe |
| `protocols`, `protocol_acks`, `quiz_results` | Protocoles versionnés, lectures attestées, résultats de formation |
| `audit_log` | Journal d'audit (qui, quoi, quand, IP) |
| `settings` | Paramètres de l'établissement (JSON) |
| `push_subscriptions`, `app_secrets` | Abonnements Web Push par appareil ; clés VAPID et adresse publique |
| `appointments` | Agenda des résidents : rendez-vous, préparation (JSON), transport, retour, rappels envoyés |
| `restraints`, `restraint_checks`, `restraint_events` | Prescriptions de contention, contrôles de surveillance, historique (pose, retrait, reconduction, arrêt) |
| `nutrition_assessments` | Bilans nutritionnels (critères cliniques, conclusion, mesures) |
| `calendar_tokens` | Liens d'abonnement iCalendar (empreinte du jeton seulement) |
| `shift_reminders` | Rappels de fin de poste déjà envoyés (un par agent et par poste) |

Les éléments de dossier ne sont jamais effacés physiquement : `deleted_at` / `deleted_by` (suppression logique tracée).

### Journée de soins
La journée de soins commence à l'heure de début du moment « matin » (06:45 par défaut). Entre minuit et 06:45, les soins de nuit sont rattachés à la journée de la veille (`careDate()` côté serveur et client). La fiche de relève couvre la même fenêtre.

## 3. Sécurité

| Élément | Mise en œuvre |
|---|---|
| Mots de passe | `scrypt` (N=2^15), sel aléatoire, politique : 10 caractères, lettres + chiffres, sans le nom |
| Session | Jeton aléatoire 32 octets, cookie `aidesoin_sid` httpOnly, SameSite=Strict, Secure en production ; expiration après inactivité et durée maximale |
| CSRF | En-tête `X-Requested-With: AideSoin` obligatoire sur toute requête `/api` + contrôle de l'en-tête `Origin` |
| Force brute | 20 tentatives / 15 min par IP ; verrouillage du compte 15 min après 5 échecs |
| Débit | 600 requêtes / min par utilisateur |
| En-têtes | CSP stricte (`default-src 'self'`, pas de `unsafe-inline`), `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy`, COOP/CORP |
| Premier accès | Mot de passe temporaire → changement obligatoire (toutes les routes renvoient 403 `MUST_CHANGE_PASSWORD` sinon) |
| Audit | Connexions, échecs, verrouillages, consultations de dossier (`view`), créations, modifications, suppressions, exports |

## 4. Temps réel

`GET /api/events` (Server-Sent Events). Types d'événements : `transmission`, `alert`, `message`, `announcement`, `care`, `observation`, `incident`, `wound`, `assessment`, `schedule`, `swap`, `resident`, `protocol`, `settings`, `appointment`, `restraint`, `nutrition`. Les données transmises sont minimales (identifiants) : le client recharge ce dont il a besoin via l'API, avec ses propres droits.

## 5. Hors ligne

- **Service worker** (`/sw.js`, généré par le serveur avec la version des fichiers) : fichiers statiques en cache d'abord ; lectures d'API usuelles en réseau d'abord avec repli sur le cache. La page de présentation n'est pas mise en cache, et les requêtes vidéo (plages d'octets) passent directement au réseau.
- **File d'attente** (IndexedDB) : les saisies terrain (validations de soins, transmissions, surveillances, pesées, contrôles de contention, rendez-vous, déclarations) faites sans réseau sont stockées avec l'identifiant de l'utilisateur et un `client_uuid`, puis rejouées automatiquement. Le serveur ignore un `client_uuid` déjà reçu (pas de doublon).
- À la déconnexion volontaire, le cache d'API est vidé et l'appareil se désabonne des notifications du compte.

## 5 bis. Notifications push et rappels

- **Web Push sans service tiers** (`server/lib/webpush.js`) : chiffrement `aes128gcm` (RFC 8291) et jeton VAPID ES256 (RFC 8292) avec le module `crypto` de Node. Seuls les services de push connus (Google, Mozilla, Apple, Microsoft, plus `PUSH_EXTRA_HOSTS`) sont contactés (protection SSRF). Un abonnement expiré (404/410) est supprimé.
- **Confidentialité** (`server/lib/notify.js`) : par défaut, type d'événement et chambre seulement, ni nom ni donnée de santé ; l'aperçu du contenu est une option de l'administrateur. Les catégories cliniques (alertes, rappels, fin de poste) ne sont envoyées que pendant les postes de l'agent si `on_duty_only` (valeur par défaut).
- **Abonnement de l'appareil** (`public/js/core/push.js`, `syncPush`), vérifié à chaque ouverture de session :
  - s'il appartient à un autre compte (tablette partagée, session expirée sans déconnexion), il est retiré ;
  - s'il appartient à la même personne mais que le serveur l'a perdu (base remise à zéro, clés VAPID changées), il est réenregistré sans nouvelle demande, l'autorisation étant déjà accordée ;
  - quand le réabonnement exige un geste (iPhone), l'invitation à activer réapparaît.

  Le compte qui a activé l'abonnement est mémorisé dans le stockage local de l'appareil (`aidesoin.pushOwner`).
- **Rappels** (`server/lib/scheduler.js`, chaque minute) : départ en rendez-vous, jeûne (veille au soir et matin), surveillance et mobilisation des contentions, prescription de contention échue (alerte), fin de poste (15 à 30 min avant la fin, s'il reste des points).

## 5 ter. Interface

- **Routeur** à base de `#/chemin?param=…` ; chaque page est un module chargé à la demande, avec squelette de chargement et page « introuvable ».
- **Aide intégrée** (`pages/help.js`) et **nouveautés** (`core/news.js`) : la dernière version vue est enregistrée dans les préférences (`news_seen`) pour n'afficher le bandeau qu'une fois.
- **Application installée** : tirer pour actualiser (`core/pull-refresh.js`), vibration courte à la validation (`haptic()` dans `core/ui.js`, désactivable).

## 6. Référence de l'API

Toutes les routes sont préfixées par `/api`, échangent du JSON et exigent l'en-tête `X-Requested-With: AideSoin`. Sauf mention contraire, une session est requise. Entre crochets : permission nécessaire (voir `server/lib/auth.js`). Les erreurs ont la forme `{ "error": "message en français", "details": … }`.

### Public
| Méthode | Route | Description |
|---|---|---|
| GET | `/health` | État du service |
| GET | `/settings/public` | Nom de l'application et de l'établissement, mode démonstration |
| GET | `/ical/<jeton>.ics` *(hors `/api`)* | Planning personnel au format iCalendar (jeton secret, révocable ; 30 requêtes / min) |
| GET | `/decouvrir/` *(hors `/api`)* | Page de présentation (balises de partage selon `PUBLIC_URL`, indexation selon `SITE_INDEXABLE`) |

### Authentification — `/auth`
| Méthode | Route | Description |
|---|---|---|
| POST | `/auth/login` | `{ username, password }` → utilisateur + permissions, pose le cookie |
| POST | `/auth/logout` | Ferme la session |
| GET | `/auth/me` | Utilisateur courant, permissions, date du jour, journée de soins, poste et moment en cours (`{ user: null }` sans session) |
| POST | `/auth/change-password` | `{ current, next }` |
| PATCH | `/auth/preferences` | Thème, taille du texte, contraste, secteur par défaut, vibration (`haptics`), dernière nouveauté vue (`news_seen`) |

### Référentiels et paramètres
| Méthode | Route | Description |
|---|---|---|
| GET | `/meta` | Listes de valeurs (catégories, statuts, types de mesures…), paramètres publics, secteurs |
| GET / PUT | `/settings` [settings.manage] | Paramètres complets : `establishment`, `shifts`, `slots`, `thresholds`, `security`, `app_name` |
| GET | `/sectors` | Secteurs |
| POST / PATCH | `/sectors`, `/sectors/:id` [sectors.manage] | Création / modification (un fil de discussion est créé avec le secteur) |

### Personnel — `/users`
| Méthode | Route | Description |
|---|---|---|
| GET | `/users` | Annuaire (coordonnées réservées à l'encadrement ; `?all=1` inclut les comptes désactivés) |
| POST | `/users` [users.manage] | Création → `temporary_password` |
| PATCH | `/users/:id` [users.manage] | Modification, réactivation |
| POST | `/users/:id/reset-password` [users.manage] | Nouveau mot de passe temporaire |
| POST | `/users/:id/unlock` [users.manage] | Déverrouillage |
| DELETE | `/users/:id` [users.manage] | Désactivation (sessions fermées) |

### Résidents — `/residents`
| Méthode | Route | Description |
|---|---|---|
| GET | `/residents` | Liste (`sector`, `q`, `include_inactive=1`) avec nombre d'alertes, plaies ouvertes, transmissions non lues |
| GET | `/residents/:id` | Dossier + synthèse (dernières mesures, alertes, plaies, évaluations, apports du jour, soins du jour, chutes) — consultation tracée |
| POST | `/residents` [residents.edit] | Admission |
| PATCH | `/residents/:id` | [residents.edit] tout le dossier ; [residents.edit_life] habitudes, préférences, horaires, appareillages uniquement |
| POST | `/residents/:id/archive` [residents.edit] | Sortie / archivage |
| GET | `/residents/:id/timeline` | Chronologie (`days`) |
| GET | `/residents/by-room/:room` | Résident(s) d'une chambre (étiquettes QR) |

### Soins — `/care`
| Méthode | Route | Description |
|---|---|---|
| GET | `/care/day` | Soins du jour groupés par résident (`date`, `sector`, `resident_id`, `slot`) |
| GET | `/care/tasks` | Plan de soins d'un résident (`resident_id`) |
| POST / PATCH / DELETE | `/care/tasks[/:id]` [care.plan] | Gestion du plan de soins (`days` = masque lundi→dimanche, ex. `1111100`) |
| POST | `/care/logs` [care.validate] | `{ task_id, date?, status, comment?, client_uuid? }` — une validation par soin et par jour |
| POST | `/care/logs/bulk` [care.validate] | `{ date?, items: [...] }` |
| DELETE | `/care/logs/:id` [care.validate] | Annulation (auteur ou IDE) |
| GET | `/care/history` | Historique d'un résident (`resident_id`, `days`) |
| GET | `/care/stats` [stats.view] | Réalisation par jour, catégorie et statut (`from`, `to`, `sector`) |

### Transmissions — `/transmissions`
| Méthode | Route | Description |
|---|---|---|
| GET | `/transmissions` | Filtres : `resident_id`, `general=1`, `sector`, `category`, `priority`, `author`, `unread=1`, `date`, `since`, `q`, `before`, `limit` (par défaut : 3 derniers jours) |
| GET | `/transmissions/:id` | Détail et lecteurs |
| POST | `/transmissions` [transmissions.write] | `{ resident_id?, category, target, data?, action?, result?, priority }` — urgente ⇒ alerte critique |
| PATCH | `/transmissions/:id` | Auteur dans le délai paramétré, ou modérateur |
| DELETE | `/transmissions/:id` | Auteur dans l'heure, ou modérateur (suppression logique) |
| POST | `/transmissions/read` | `{ ids: [...] }` |
| POST | `/transmissions/read-all` | Tout marquer lu (7 jours, `resident_id` facultatif) |

### Surveillance — `/observations`
| Méthode | Route | Description |
|---|---|---|
| POST | `/observations` [observations.write] | Une mesure ou `{ items: [...] }` → `{ items, alerts }` (contrôle des bornes, saisie rétroactive limitée) |
| GET | `/observations` | `resident_id`, `type` (liste), `date` ou `days` |
| GET | `/observations/series` | Série pour graphique (`resident_id`, `type`, `days`) — cumul journalier pour l'hydratation, moyenne pour les repas |
| GET | `/observations/sheet` | Feuille de saisie d'un secteur pour une journée (`date`, `types`, `sector`) |
| DELETE | `/observations/:id` | Auteur sous 24 h ou [observations.delete_any] |

### Alertes — `/alerts`
| Méthode | Route | Description |
|---|---|---|
| GET | `/alerts` | `status` (`open` par défaut, `active`, `prise_en_compte`, `resolue`), `resident_id`, `sector`, `level` |
| POST | `/alerts` [alerts.create] | Signalement manuel |
| POST | `/alerts/:id/ack` [alerts.ack] | « Vu » |
| POST | `/alerts/:id/resolve` [alerts.resolve] | Résolution avec note |

Règles automatiques (`server/lib/alerts.js`) : seuils de température, SpO₂, tension, pouls, glycémie, douleur, fréquence respiratoire ; perte de poids (≥ 5 % en 1 mois, ≥ 10 % en 6 mois) ; et toutes les 30 minutes : jours sans selles, hydratation et alimentation de la veille, chutes sur 30 jours. Les seuils sont paramétrables.

### Événements indésirables — `/incidents`
| Méthode | Route | Description |
|---|---|---|
| GET | `/incidents` | `resident_id`, `type`, `status`, `sector`, `days` |
| GET | `/incidents/:id` | Détail |
| POST | `/incidents` [incidents.write] | Déclaration (une chute crée une alerte et alimente la règle « chutes répétées ») |
| PATCH | `/incidents/:id` | Auteur (complément avant analyse) ou [incidents.analyze] (statut, analyse, actions correctives) |

### Plaies et évaluations
| Méthode | Route | Description |
|---|---|---|
| GET | `/wounds` | Plaies (`resident_id`, `status`) |
| POST | `/wounds` [wounds.write] | Signalement |
| POST | `/wounds/:id/notes` [wounds.write] | Suivi (stade, taille, observation) |
| PATCH | `/wounds/:id` [wounds.manage] | Mise à jour, cicatrisation |
| GET | `/assessments/scales` | Définition des échelles |
| GET | `/assessments` | Historique (`resident_id`) |
| POST | `/assessments` [assessments.write] | `{ resident_id, scale, answers }` → score calculé par le serveur, alerte / mise à jour du risque si nécessaire |

### Agenda des résidents — `/agenda`
| Méthode | Route | Description |
|---|---|---|
| GET | `/agenda` | Rendez-vous d'une période (`from`, `to` : 3 mois au plus, `sector`, `resident_id`, `kind`, `include_cancelled=1`) |
| GET | `/agenda/resident/:id`, `/agenda/:id` | Rendez-vous d'un résident / détail |
| POST / PATCH | `/agenda[/:id]` [agenda.write] | Création / modification (type, date, heure, départ, lieu, transport, accompagnement, préparation) |
| POST | `/agenda/:id/prep` [agenda.write] | `{ item, done }` — cocher un élément de préparation |
| POST | `/agenda/:id/done`, `/agenda/:id/cancel`, `/agenda/:id/reopen` [agenda.write] | Réalisé (retour), annulé (motif), rouvert |
| DELETE | `/agenda/:id` [agenda.delete] | Suppression (saisie erronée) |

### Contentions — `/restraints`
| Méthode | Route | Description |
|---|---|---|
| GET | `/restraints`, `/restraints/resident/:id`, `/restraints/:id` | Prescriptions en cours (retards de surveillance, échéances), historique |
| POST / PATCH | `/restraints[/:id]` [restraints.manage] | Prescription : dispositif, motif, alternatives essayées, prescripteur, horaires, surveillance, mobilisation, validité, information, annexe |
| POST | `/restraints/:id/renew`, `/restraints/:id/stop` [restraints.manage] | Reconduction / arrêt (motif) |
| POST | `/restraints/:id/apply` [restraints.check] | `{ applied, comment? }` — mise en place / retrait |
| POST | `/restraints/:id/checks` [restraints.check] | `{ items, still_applied, comment?, checked_at?, client_uuid? }` — contrôle ; un point non conforme lève une alerte (critique pour la respiration) |

### Nutrition — `/nutrition`
| Méthode | Route | Description |
|---|---|---|
| GET | `/nutrition` | Vue d'ensemble d'un secteur : pesées du mois, critères de dénutrition, indicateurs |
| GET | `/nutrition/resident/:id` | Poids, IMC, apports 7 et 14 jours, critères HAS 2021, bilans |
| POST | `/nutrition/resident/:id/assessments` [nutrition.assess] | Bilan nutritionnel (critères cliniques, conclusion, mesures) |

### Notifications et agenda personnel — `/push`, `/calendar`
| Méthode | Route | Description |
|---|---|---|
| GET | `/push/config` | Clé publique VAPID, catégories, préférences, appareils abonnés |
| POST | `/push/subscriptions` | Abonnement de l'appareil (`endpoint`, `p256dh`, `auth`, `device_label`) |
| POST / DELETE | `/push/subscriptions/remove`, `/push/subscriptions/:id` | Désabonnement |
| PUT | `/push/prefs` | `{ categories?, on_duty_only? }` |
| POST | `/push/test` | Notification de test |
| GET / POST / DELETE | `/calendar/token` | État / création (le lien n'est renvoyé qu'une fois, l'ancien est révoqué) / désactivation du lien iCalendar |

### Planning — `/schedule`
| Méthode | Route | Description |
|---|---|---|
| GET | `/schedule` | Mois (`month=YYYY-MM`) : jours, agents, postes |
| GET | `/schedule/today` | Équipe d'un jour (`date`) |
| GET | `/schedule/mine` | Mes postes à venir |
| PUT | `/schedule` [schedule.manage] | `{ entries: [{ user_id, date, shift_code|null, note?, sector_id? }] }` |
| POST | `/schedule/pattern` [schedule.manage] | Application d'un roulement |
| GET / POST | `/schedule/swaps` | Demandes d'échange / nouvelle demande [swaps.request] |
| POST | `/schedule/swaps/:id/respond` | Réponse du collègue `{ accept }` |
| POST | `/schedule/swaps/:id/decide` [swaps.decide] | Validation `{ approve, note }` (les postes sont échangés) |
| POST | `/schedule/swaps/:id/cancel` | Annulation par le demandeur |

### Communication — `/comms`
| Méthode | Route | Description |
|---|---|---|
| GET | `/comms/announcements` | Annonces en cours (`all=1` pour les expirées) |
| POST / PATCH / DELETE | `/comms/announcements[/:id]` [announcements.write] | Gestion |
| POST | `/comms/announcements/:id/read` | Accusé de lecture |
| GET | `/comms/announcements/:id/reads` [announcements.write] | Lecteurs |
| GET | `/comms/channels` | Fils de discussion (non-lus, dernier message) |
| POST | `/comms/channels/direct` | `{ user_id }` → conversation directe |
| POST | `/comms/channels` [users.manage] | Nouveau fil public |
| GET / POST | `/comms/channels/:id/messages` | Lecture (`before`, `after`) / envoi [messages.write] |
| DELETE | `/comms/messages/:id` | Suppression de son message |
| POST | `/comms/channels/:id/read` | Marquer lu |

### Protocoles et formation
| Méthode | Route | Description |
|---|---|---|
| GET | `/protocols`, `/protocols/:id` | Liste (avec état de lecture) / contenu |
| POST / PATCH | `/protocols[/:id]` [protocols.edit] | Création / modification (nouvelle version si le contenu change) |
| POST | `/protocols/:id/ack` | « J'ai lu et compris » (version courante) |
| GET | `/protocols/:id/acks` [protocols.acks] | Suivi des lectures |
| GET | `/quizzes`, `/quizzes/:id` | Quiz (sans les réponses) |
| POST | `/quizzes/:id/submit` | `{ answers: [index…] }` → score et corrections |
| GET | `/quizzes/results` | Mes résultats ; `all=1` [quiz.results_all] pour l'équipe |

### Tableau de bord, recherche, pilotage
| Méthode | Route | Description |
|---|---|---|
| GET | `/badges` | Compteurs (transmissions non lues, alertes, messages, échanges, protocoles…) |
| GET | `/dashboard` | Accueil (`sector`) |
| GET | `/search` | Recherche globale (`q`) : résidents, protocoles, personnel |
| GET | `/handover` | Fiche de relève d'une journée de soins (`date`, `sector`) |
| GET | `/end-of-shift` | Check-list « Avant de partir » du poste en cours ou choisi (`shift`, `sector`) |
| GET | `/stats` [stats.view] | Indicateurs (`days`) : GIR/GMP, chutes, événements, alertes, transmissions, observations, plaies, protocoles, quiz |

### Journal et exports
| Méthode | Route | Description |
|---|---|---|
| GET | `/audit` [audit.view] | `user_id`, `entity`, `action`, `from`, `to`, `limit`, `offset` → `{ total, rows }` |
| GET | `/audit/export.csv` [audit.view] | Export |
| GET | `/exports/transmissions.csv`, `/exports/incidents.csv`, `/exports/care.csv` [exports] | Exports CSV (`from`, `to`, `sector`) — séparateur `;`, UTF-8 avec BOM (Excel), formules neutralisées |
| GET | `/exports/resident/:id/observations.csv`, `…/transmissions.csv`, `…/dossier.json` [exports] | Exports d'un dossier (droit d'accès / portabilité) |
| GET | `/events` | Flux temps réel (SSE) |

## 7. Ajouter une page

1. Créer `public/js/pages/ma-page.js` :
   ```js
   import { h } from '../core/dom.js';
   import { api } from '../core/api.js';
   import { pageHeader } from '../core/ui.js';

   export default async function (ctx) {
     ctx.setTitle('Ma page');
     const data = await api.get('/...');
     return h('div.page', null, pageHeader('Ma page'), /* … */);
   }
   ```
2. Déclarer la route dans `public/js/app.js` (`route('/ma-page', () => import('./pages/ma-page.js'))`) et, si besoin, l'entrée de menu dans `NAV`.
3. Styles : réutiliser les classes de `public/css/app.css` (liste en tête du fichier) ; styles spécifiques dans un fichier `pages-*.css`. Ne jamais utiliser d'attribut `style` ni de `<script>` en ligne (CSP).

## 8. Ajouter une route API

1. Créer ou compléter un fichier dans `server/routes/` : valider l'entrée avec `validate()`, vérifier les droits avec `requirePerm()` / `can()`, tracer avec `audit()`, notifier avec `broadcast()`.
2. Monter le routeur dans `server/app.js`.
3. Ajouter un test dans `tests/api.test.js`.
