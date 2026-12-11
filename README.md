# AideSoin

**L'application des équipes soignantes en EHPAD** — tournée de soins, transmissions ciblées, surveillance des résidents, alertes automatiques, planning, messagerie d'équipe, protocoles et formation.

Application web installable (PWA) : elle fonctionne sur **tablette, téléphone et ordinateur**, y compris **hors connexion** (les saisies sont mises en file d'attente puis envoyées au retour du réseau).

> Toutes les données de démonstration (résidents, personnel, numéros de téléphone) sont **fictives**.
> Les protocoles et quiz fournis sont des **contenus indicatifs** à faire valider par l'IDEC et le médecin coordonnateur de chaque établissement.

---

## Sommaire

1. [Fonctionnalités](#fonctionnalités)
2. [Démarrage rapide](#démarrage-rapide)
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
| **Alertes** | Automatiques (seuils de constantes, fièvre, désaturation, douleur, perte de poids ≥ 5 %/mois, constipation, hydratation ou alimentation insuffisantes, chutes répétées) et manuelles. « Vu » / « Résolu » tracés. Résolution automatique quand la situation redevient normale. |
| **Événements indésirables** | Déclaration de chute, fausse route, malaise, agressivité, fugue, erreur de soin… (lieu, circonstances, blessures, personnes prévenues), consignes de sécurité. Analyse des causes et actions correctives par l'encadrement. |
| **Dossier résident** | Synthèse (risques, allergies, texture, aide aux transferts, appareillages, objectif hydrique, habitudes de vie), chronologie, transmissions, courbes de surveillance, plan de soins, évaluations (**Norton, Braden, Algoplus, MNA-SF**), plaies et escarres, événements, fiche administrative, **DLU** (dossier de liaison d'urgence) imprimable, exports. |

### Équipe
| Module | Ce qu'il permet |
|---|---|
| **Planning** | Mon planning, équipe du jour, planning mensuel du service (édition par l'encadrement, application de roulements), **échanges de poste** (demande → acceptation du collègue → validation du cadre). |
| **Messagerie** | Fils de discussion d'équipe et de secteur, messages directs, **annonces** (épinglées, importantes, accusés de lecture). Temps réel. |
| **Protocoles** | 21 protocoles de bonnes pratiques (escarres, chutes, fausses routes, hydratation, dénutrition, douleur, Alzheimer, contention, fin de vie, urgences…), lecture attestée et versionnée, suivi des lectures par l'encadrement. |
| **Formation** | 11 quiz de 8 questions corrigés côté serveur, avec explications ; résultats individuels et par équipe. |

### Encadrement et administration
| Module | Ce qu'il permet |
|---|---|
| **Pilotage** | GMP, répartition GIR, taux de réalisation des soins, chutes par semaine, événements par type, alertes par règle, transmissions, lecture des protocoles, scores de formation, exports CSV. |
| **Personnel** | Comptes, rôles, secteurs, mots de passe temporaires, déverrouillage, désactivation. |
| **Paramètres** | Établissement, secteurs, postes et horaires, moments de soins, **seuils d'alerte**, délais de sécurité. |
| **Journal d'audit** | Connexions, consultations de dossiers, créations, modifications, suppressions — filtrable et exportable. |
| **Profil** | Thème clair/sombre, taille du texte, contraste élevé, secteur par défaut, changement de mot de passe, installation de l'application. |

### Transversal
- **Hors connexion** : consultation des dernières données et saisies en file d'attente (soins, transmissions, surveillances, déclarations), envoi automatique et anti-doublon au retour du réseau.
- **Temps réel** : nouvelles transmissions, alertes, messages et validations diffusés instantanément (SSE).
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
```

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
| Modifier le dossier (santé, risques, identité), plan de soins | | ✔ | ✔ | ✔ |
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
| `TRUST_PROXY` | `0` | Mettre `1` derrière un reverse proxy |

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
  index.js            démarrage, tâches périodiques (alertes, purge des sessions)
  app.js              Express : sécurité, API, service worker, fichiers statiques
  config.js           configuration (.env)
  db/                 schéma SQLite, accès aux données, données de démonstration
  lib/                authentification, droits, validation, alertes, audit, temps réel (SSE)
  routes/             API REST (auth, résidents, soins, transmissions, observations, alertes,
                      événements, plaies, évaluations, planning, messagerie, protocoles, quiz,
                      tableau de bord, paramètres, audit, exports)
  data/               échelles d'évaluation, protocoles, quiz
public/
  index.html, manifest.webmanifest, sw.js (service worker), icons/
  css/                design system (app.css) + styles par groupe de pages
  js/core/            DOM sécurisé, routeur, API, hors ligne, temps réel, graphiques, formatage
  js/components/      formulaires et éléments partagés
  js/pages/           une page = un module chargé à la demande
tests/                tests d'intégration (node:test)
docs/                 conformité, plan de lancement, guide utilisateur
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

Les tests démarrent l'application sur une base **en mémoire** avec les données de démonstration et vérifient notamment : sécurité (CSRF, CSP, cookies, verrouillage de compte, déconnexion), droits par rôle, traçabilité des consultations, validation des soins (unicité, idempotence hors ligne, bornes de dates), contrôles de saisie, déclenchement et résolution d'alertes, transmissions urgentes, échanges de postes, calcul des échelles, protocoles, quiz (réponses non exposées), statistiques, exports et paramètres.

---

## Documentation complémentaire

- [`docs/GUIDE-UTILISATEUR.md`](docs/GUIDE-UTILISATEUR.md) — prise en main par les équipes
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — architecture et référence de l'API
- [`docs/CONFORMITE.md`](docs/CONFORMITE.md) — RGPD, HDS, référentiels ANS, check-list avant production
- [`docs/LANCEMENT.md`](docs/LANCEMENT.md) — marché, offre, plan de lancement et pilote
