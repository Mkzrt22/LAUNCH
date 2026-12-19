# AideSoin

**L'application des équipes soignantes en EHPAD** — tournée de soins, transmissions ciblées, surveillance des résidents, alertes selon les seuils de l'établissement, check-list de fin de poste, agenda des résidents, contentions, suivi nutritionnel, planning, messagerie d'équipe, protocoles et formation.

Application web installable (PWA) : elle fonctionne sur **tablette, téléphone et ordinateur**, y compris **hors connexion** (les saisies sont mises en file d'attente puis envoyées au retour du réseau), avec **notifications** sur le téléphone.

AideSoin est un outil d'**organisation et de traçabilité** des soins : les seuils d'alerte sont fixés par l'établissement et l'interprétation clinique revient aux professionnels.

> Toutes les données de démonstration (résidents, personnel, numéros de téléphone) sont **fictives**.
> Les protocoles et quiz fournis sont des **contenus indicatifs** à faire valider par l'IDEC et le médecin coordonnateur de chaque établissement.

---

## Sommaire

1. [Fonctionnalités](#fonctionnalités)
2. [Démarrage rapide](#démarrage-rapide) — et [démonstration en ligne sur Render](#démonstration-en-ligne-en-5-minutes-render)
3. [Comptes de démonstration](#comptes-de-démonstration)
4. [Rôles et droits](#rôles-et-droits)
5. [Configuration](#configuration)
6. [Déploiement](#déploiement)
7. [Sécurité et données de santé](#sécurité-et-données-de-santé)
8. [Architecture technique](#architecture-technique)
9. [Tests](#tests)
10. [Documentation complémentaire](#documentation-complémentaire)

---

## Fonctionnalités

### Au quotidien (aides-soignant·es)
| Module | Ce qu'il permet |
|---|---|
| **Accueil** | Mon poste du jour et les suivants, soins réalisés par moment de la journée, alertes en cours, transmissions à lire, annonces, résidents à surveiller, équipe présente, anniversaires. |
| **Ma tournée** | Plan de soins du jour par résident, filtré sur le moment en cours (matin, midi, après-midi, soir, nuit). **Un toucher = soin validé.** Autres statuts : partiel, refusé, reporté, non fait (avec commentaire obligatoire pour refus / non fait et proposition de transmission). « Tout valider » par résident. Rattrapage limité à 2 jours (7 pour les IDE). |
| **Transmissions ciblées** | Méthode **DAR** (Données – Actions – Résultats), cibles suggérées par catégorie, priorité (une transmission **urgente** déclenche une alerte), lecture / non-lu par personne, recherche, filtres, vue par jour, fiche de relève imprimable. |
| **Surveillance** | Feuilles de saisie rapide du secteur : **repas** (0 à 100 % par repas), **hydratation** (+50 à +250 mL, objectif individuel, alerte sous le seuil), **élimination** (échelle de Bristol, urines, jours sans selles), **constantes** (TA, pouls, T°, SpO₂, FR, glycémie, douleur EN, poids — valeurs hors seuil en rouge), **nuit & humeur**. |
| **Alertes** | Automatiques selon les **seuils fixés par l'établissement** (constantes, température, saturation, douleur, perte de poids ≥ 5 %/mois, jours sans selles, hydratation ou alimentation sous l'objectif, chutes répétées) et manuelles. « Vu » / « Résolu » tracés. Résolution automatique quand les valeurs reviennent dans les seuils. |
| **Avant de partir** | Check-list de fin de poste : soins du poste à valider, saisies hors connexion, alertes non prises en compte, surveillances de contention en retard, hydratation, repas à tracer, transmissions, pesées du mois, rendez-vous des 24 h. Bandeau 45 min avant la fin du poste, rappel par notification, fiche de relève, déconnexion confirmée s'il reste des points. |
| **Événements indésirables** | Déclaration de chute, fausse route, malaise, agressivité, fugue, erreur de soin… (lieu, circonstances, blessures, personnes prévenues), consignes de sécurité. Analyse des causes et actions correctives par l'encadrement. |
| **Agenda des résidents** | Consultations, examens, hospitalisations programmées, sorties et visites ; vues jour, semaine et 30 jours ; préparation à cocher (à jeun, ordonnance, DLU, carte Vitale, transport…) ; encart « à jeun demain » pour l'équipe de nuit ; retour du rendez-vous ou motif d'annulation ; rappels de départ et de jeûne. |
| **Contentions** | Selon la recommandation ANAES/HAS 2000 : prescription médicale motivée (alternatives essayées, validité, information, annexe au contrat de séjour), pose et retrait, surveillance programmée (« Contrôle RAS » en un toucher ou contrôle détaillé : respiration, peau, installation, confort), mobilisation, reconduction ou arrêt ; alerte en cas d'anomalie, rappels de surveillance. |
| **Nutrition** | Pesées du mois (mensuelles, hebdomadaires si besoin), IMC, repas des 14 derniers jours, aide au repérage selon les critères HAS 2021 (≥ 70 ans), bilan nutritionnel par l'infirmier·ère avec conclusion posée ou confirmée par le médecin. |
| **Dossier résident** | Synthèse (risques, allergies, texture, aide aux transferts, appareillages, objectif hydrique, habitudes de vie), chronologie, transmissions, courbes de surveillance, nutrition, plan de soins, rendez-vous, contentions, évaluations (**Norton, Braden, Algoplus, MNA-SF**), plaies et escarres, événements, fiche administrative, **DLU** (dossier de liaison d'urgence) imprimable, exports. **Étiquettes QR** des chambres : le dossier s'ouvre avec l'appareil photo du téléphone. |

### Équipe
| Module | Ce qu'il permet |
|---|---|
| **Planning** | Mon planning, équipe du jour, planning mensuel du service (édition par l'encadrement, application de roulements), **échanges de poste** (demande → acceptation du collègue → validation du cadre), **abonnement depuis l'agenda du téléphone** (lien iCalendar personnel, révocable). |
| **Messagerie** | Fils de discussion d'équipe et de secteur, messages directs, **annonces** (épinglées, importantes, accusés de lecture). Temps réel. |
| **Protocoles** | 21 protocoles de bonnes pratiques (escarres, chutes, fausses routes, hydratation, dénutrition, douleur, Alzheimer, contention, fin de vie, urgences…), lecture attestée et versionnée, suivi des lectures par l'encadrement. |
| **Formation** | 11 quiz de 8 questions corrigés côté serveur, avec explications ; résultats individuels et par équipe. |

### Encadrement et administration
| Module | Ce qu'il permet |
|---|---|
| **Pilotage** | GMP, répartition GIR, taux de réalisation des soins, chutes par semaine, événements par type, alertes par règle, transmissions, lecture des protocoles, scores de formation, exports CSV. |
| **Personnel** | Comptes, rôles, secteurs, mots de passe temporaires, déverrouillage, désactivation. |
| **Paramètres** | Établissement, secteurs, postes et horaires, moments de soins, **seuils d'alerte**, délais de sécurité, contenu des notifications. |
| **Journal d'audit** | Connexions, consultations de dossiers, créations, modifications, suppressions — filtrable et exportable. |
| **Profil** | Thème clair/sombre, taille du texte, contraste élevé, vibration, secteur par défaut, notifications de l'appareil, planning dans l'agenda du téléphone, changement de mot de passe, installation de l'application. |

### Transversal
- **Hors connexion** : consultation des dernières données et saisies en file d'attente (soins, transmissions, surveillances, pesées, contrôles de contention, rendez-vous, déclarations), envoi automatique et anti-doublon au retour du réseau.
- **Temps réel** : nouvelles transmissions, alertes, messages et validations diffusés instantanément (SSE).
- **Notifications push** (Web Push, sans service tiers) : alertes, messages, échanges, rappels de rendez-vous et de contention, fin de poste. Par défaut **sans donnée de santé** (type d'événement et chambre), et pendant les postes seulement pour les alertes et rappels de soins.
- **Aide intégrée** : fiches pas à pas avec recherche, rubrique « Nouveautés », bandeau de bienvenue.
- **Confort sur téléphone** : tirer l'écran vers le bas pour actualiser (application installée), vibration à la validation, écrans de chargement, mises en page adaptées.
- **Page de présentation** publique (`/decouvrir/`) avec captures d'écran, illustrations (variante adaptée au mode sombre) et **vidéo de démonstration** de 1 min 34 (sous-titres, transcription), lien depuis l'écran de connexion.
- **Tablette partagée** : verrouillage automatique après inactivité (10 min par défaut), cache effacé à la déconnexion.
- **Accessibilité** : grandes cibles tactiles, contraste élevé, trois tailles de texte, navigation clavier, libellés pour lecteurs d'écran.
- **Journée de soins** : la nuit est rattachée à la journée commencée la veille (jusqu'au début du poste du matin).

---

## Démarrage rapide

Prérequis : **Node.js 22.13 ou plus récent** (le moteur SQLite intégré à Node est utilisé : aucune base à installer).

```bash
npm install
npm start
```

Ouvrir **http://localhost:3000**. Au premier lancement, la base `data/aidesoin.db` est créée et remplie avec un établissement fictif complet (3 secteurs, 24 résidents, 12 soignant·es, 14 jours d'historique).

Autres commandes :

```bash
npm run dev     # redémarrage automatique à chaque modification
npm run seed    # réinitialise la base de démonstration
npm test        # tests d'intégration de l'API
npm run icons   # régénère les icônes PNG à partir de public/icons/icon.svg (nécessite Playwright)
npm run vapid   # génère une paire de clés pour les notifications push
```

### Démonstration en ligne en 5 minutes (Render)

Pour essayer l'application sur un téléphone sans rien installer, le fichier [`render.yaml`](render.yaml) décrit un service prêt à l'emploi :

1. pousser ce dépôt sur GitHub (ou GitLab) ;
2. sur [dashboard.render.com](https://dashboard.render.com) : **New → Blueprint**, choisir le dépôt, puis **Apply** ;
3. ouvrir `https://aidesoin-demo.onrender.com` (ou l'adresse affichée par Render) sur le téléphone, puis *Ajouter à l'écran d'accueil*.

> ⚠ **Démonstration uniquement, avec des données fictives.** Sur la formule gratuite, le disque n'est pas conservé : la base de démonstration est recréée à chaque redémarrage, et le service se met en veille après 15 minutes sans visite (environ une minute pour se réveiller). **Ne jamais y saisir de données réelles** : un hébergement certifié HDS est obligatoire pour les données de santé (voir [`docs/CONFORMITE.md`](docs/CONFORMITE.md)).

---

## Comptes de démonstration

Mot de passe commun : **`Demo2026!`**

| Identifiant | Rôle | Pour tester |
|---|---|---|
| `demo.as` | Aide-soignante (Sophie Lefèvre, secteur Les Lilas) | Tournée, surveillance, transmissions, échange de poste à accepter |
| `demo.ide` | Infirmier (Julien Bernard) | Plan de soins, évaluations, résolution d'alertes, plaies |
| `demo.cadre` | Cadre de santé / IDEC (Claire Martin) | Pilotage, planning, validation des échanges, analyse des événements, personnel |
| `admin` | Administrateur | Paramètres, secteurs, seuils d'alerte, journal d'audit |

D'autres agents existent (`n.benali`, `t.garnier`, `f.diallo`, `k.moreau`, `i.roux`, `c.girard`, `l.petit`, `m.chauvin`), même mot de passe.

---

## Rôles et droits

Les droits sont vérifiés **côté serveur** sur chaque requête (`server/lib/auth.js`).

| Action | Aide-soignant·e | Infirmier·ère | Cadre / IDEC | Admin |
|---|:-:|:-:|:-:|:-:|
| Consulter les résidents, valider les soins, transmissions, surveillances | ✔ | ✔ | ✔ | ✔ |
| Modifier habitudes de vie, préférences, appareillages | ✔ | ✔ | ✔ | ✔ |
| Rendez-vous des résidents, pesées, surveillance, pose et retrait des contentions | ✔ | ✔ | ✔ | ✔ |
| Modifier le dossier (santé, risques, identité), plan de soins | | ✔ | ✔ | ✔ |
| Prescription de contention (saisie, reconduction, arrêt), bilan nutritionnel, étiquettes QR | | ✔ | ✔ | ✔ |
| Résoudre une alerte, gérer les plaies, supprimer une mesure d'un tiers | | ✔ | ✔ | ✔ |
| Annonces, protocoles, statistiques, exports | | ✔ | ✔ | ✔ |
| Planning, échanges, personnel, analyse des événements, journal d'audit | | | ✔ | ✔ |
| Paramètres de l'établissement, secteurs | | | | ✔ |

Un cadre ne peut créer ou modifier que des comptes aides-soignant·es et infirmier·ères.

---

## Configuration

Copier `.env.example` en `.env` :

| Variable | Défaut | Rôle |
|---|---|---|
| `PORT` | `3000` | Port HTTP |
| `NODE_ENV` | `development` | `production` active le cookie `Secure` et désactive la démo |
| `DB_PATH` | `data/aidesoin.db` | Fichier SQLite |
| `SEED_DEMO` | `1` hors production | Charge l'établissement fictif au premier démarrage |
| `ADMIN_PASSWORD` | *(vide)* | Mot de passe initial du compte `admin` en production (sinon généré et affiché **une seule fois** dans les logs, à changer à la première connexion) |
| `TZ_ESTABLISHMENT` | `Europe/Paris` | Fuseau horaire de l'établissement |
| `SESSION_MAX_HOURS` | `12` | Durée maximale d'une session |
| `SESSION_IDLE_MINUTES` | `60` | Expiration serveur après inactivité |
| `COOKIE_SECURE` | `0` (forcé à `1` en production) | Cookie réservé au HTTPS |
| `TRUST_PROXY` | `0` | Mettre `1` derrière un reverse proxy (Caddy, nginx, Render…) |
| `PUBLIC_URL` | *(vide)* | Adresse publique (`https://…`) utilisée pour les aperçus de lien de la page de présentation ; sur Render, `RENDER_EXTERNAL_URL` est utilisée automatiquement |
| `SITE_INDEXABLE` | comme `SEED_DEMO` | `1` : la page de présentation peut être indexée par les moteurs de recherche |
| `PUSH_ENABLED` | `1` | Notifications push |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | *(générées)* | Clés des notifications push (`npm run vapid`) ; à défaut, générées au premier démarrage et conservées en base |
| `VAPID_SUBJECT` | adresse du site | Contact de l'exploitant (`mailto:` ou `https:`) transmis aux services de push |
| `PUSH_EXTRA_HOSTS` | *(vide)* | Services de push supplémentaires autorisés (liste séparée par des virgules) |

Les postes, horaires, seuils d'alerte et délais se règlent ensuite dans **Administration → Paramètres**.

---

## Déploiement

### Docker (recommandé)

```bash
# Adapter le nom de domaine dans Caddyfile, puis :
docker compose up -d
docker compose logs app   # mot de passe administrateur initial
```

`docker-compose.yml` lance l'application et un reverse proxy **Caddy** qui obtient automatiquement un certificat HTTPS. La base SQLite est stockée dans le volume `aidesoin-data`.

### Sauvegardes

La base est un unique fichier SQLite (mode WAL). Sauvegarde à chaud recommandée :

```bash
sqlite3 /data/aidesoin.db ".backup '/sauvegardes/aidesoin-$(date +%F).db'"
```

Chiffrer les sauvegardes, les stocker chez un hébergeur **HDS**, et tester régulièrement la restauration.

---

## Sécurité et données de santé

**L'application traite des données de santé.** Avant toute utilisation réelle, lire attentivement [`docs/CONFORMITE.md`](docs/CONFORMITE.md) : hébergement **certifié HDS obligatoire**, AIPD, registre des traitements, information des résidents, consultation du CSE, etc.

Mesures intégrées :
- mots de passe hachés avec **scrypt**, politique de robustesse, changement obligatoire à la première connexion ;
- verrouillage du compte après 5 échecs (15 min), limitation de débit ;
- session par cookie **httpOnly / SameSite=Strict / Secure**, expiration après inactivité et durée maximale ;
- protection **CSRF** (en-tête dédié + contrôle d'origine), **CSP stricte** sans script ni style en ligne, en-têtes de sécurité ;
- contrôle d'accès par rôle côté serveur, journal d'audit incluant **les consultations de dossiers** ;
- suppressions logiques tracées, requêtes SQL paramétrées, interface construite sans `innerHTML` ;
- verrouillage automatique de l'écran, effacement du cache local à la déconnexion, file hors ligne cloisonnée par utilisateur.

Signaler une vulnérabilité : contacter l'éditeur en privé (ne pas ouvrir de ticket public).

---

## Architecture technique

```
server/
  index.js            démarrage, tâches périodiques (alertes, purge des sessions, rappels)
  app.js              Express : sécurité, API, service worker, page de présentation, fichiers statiques
  config.js           configuration (.env)
  db/                 schéma SQLite, accès aux données, données de démonstration
  lib/                authentification, droits, validation, alertes, audit, temps réel (SSE),
                      notifications push (Web Push), rappels, agenda, contentions, nutrition,
                      fin de poste, iCalendar
  routes/             API REST (auth, résidents, soins, transmissions, observations, alertes,
                      événements, plaies, évaluations, agenda, contentions, nutrition, planning,
                      messagerie, protocoles, quiz, tableau de bord, push, paramètres, audit, exports)
  data/               échelles d'évaluation, protocoles, quiz
public/
  index.html, manifest.webmanifest, sw.js (service worker), icons/
  decouvrir/          page de présentation publique (HTML, CSS, captures et illustrations WebP,
                      vidéo de démonstration MP4 et ses sous-titres)
  img/                illustration de l'écran de connexion
  css/                design system (app.css) + styles par groupe de pages
  js/core/            DOM sécurisé, routeur, API, hors ligne, temps réel, push, graphiques, formatage
  js/components/      formulaires et éléments partagés
  js/pages/           une page = un module chargé à la demande
tests/                tests d'intégration (node:test)
tools/video/          fabrication de la vidéo de démonstration (captures, titres, montage, sous-titres)
docs/                 conformité, plan de lancement, guide utilisateur, origine des illustrations et de la vidéo
render.yaml           démonstration en ligne sur Render (Blueprint)
```

- **Backend** : Node.js 22, Express 5 (seule dépendance), SQLite intégré (`node:sqlite`).
- **Frontend** : JavaScript natif (modules ES), aucune étape de compilation, aucun framework.
- **Temps réel** : Server-Sent Events.
- **Hors ligne** : service worker (cache réseau d'abord pour l'API, cache d'abord pour les fichiers) + IndexedDB pour la file d'attente.

La référence de l'API est décrite dans [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

---

## Tests

```bash
npm test
```

Les tests démarrent l'application sur une base **en mémoire** avec les données de démonstration et vérifient notamment : sécurité (CSRF, CSP, cookies, verrouillage de compte, déconnexion), droits par rôle, traçabilité des consultations, validation des soins (unicité, idempotence hors ligne, bornes de dates), contrôles de saisie, déclenchement et résolution d'alertes, transmissions urgentes, échanges de postes, calcul des échelles, protocoles, quiz (réponses non exposées), statistiques, exports et paramètres ; notifications push (chiffrement Web Push, préférences, confidentialité, hôtes autorisés), agenda et rappels, contentions, nutrition (critères HAS 2021), check-list de fin de poste, abonnement iCalendar, QR codes, page de présentation (dont la vidéo : sous-titres, service par plages d'octets) et préférences d'affichage.

---

## Documentation complémentaire

- [`docs/GUIDE-UTILISATEUR.md`](docs/GUIDE-UTILISATEUR.md) — prise en main par les équipes
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — architecture et référence de l'API
- [`docs/CONFORMITE.md`](docs/CONFORMITE.md) — RGPD, HDS, référentiels ANS, check-list avant production
- [`docs/LANCEMENT.md`](docs/LANCEMENT.md) — marché, offre, plan de lancement et pilote
- [`docs/ILLUSTRATIONS.md`](docs/ILLUSTRATIONS.md) — origine des illustrations (génération IA), retouches, droits à vérifier
- [`docs/VIDEO.md`](docs/VIDEO.md) — vidéo de démonstration : fabrication, origine de la voix, de la musique et des plans animés, mise à jour
