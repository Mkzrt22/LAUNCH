# Conformité réglementaire et sécurité des données de santé

> **Avertissement** — Ce document est une synthèse de travail rédigée pour aider le porteur de projet à se repérer. **Ce n'est pas un avis juridique.** Les textes cités évoluent régulièrement (Code de la santé publique, référentiels de l'ANS, doctrine CNIL). Avant toute mise en production avec de vraies données de résidents, faites valider l'ensemble par un **juriste spécialisé en droit de la santé et du numérique** et par un **DPO** (délégué à la protection des données). Les points marqués « à vérifier » sont des zones où nous ne sommes pas certains de l'application exacte au secteur médico-social.

---

## Sommaire

1. [Pourquoi c'est critique](#1-pourquoi-cest-critique)
2. [RGPD appliqué aux données de santé](#2-rgpd-appliqué-aux-données-de-santé)
3. [Hébergement de données de santé (HDS)](#3-hébergement-de-données-de-santé-hds)
4. [Secret professionnel, équipe de soins et accès selon le rôle](#4-secret-professionnel-équipe-de-soins-et-accès-selon-le-rôle)
5. [Référentiels de l'Agence du numérique en santé (ANS)](#5-référentiels-de-lagence-du-numérique-en-santé-ans)
6. [Dispositif médical (marquage CE) : où se situe l'application ?](#6-dispositif-médical-marquage-ce--où-se-situe-lapplication-)
7. [Droit du travail : l'outil trace l'activité des salariés](#7-droit-du-travail--loutil-trace-lactivité-des-salariés)
8. [Ce qui est déjà implémenté dans le code](#8-ce-qui-est-déjà-implémenté-dans-le-code)
9. [Check-list avant production](#9-check-list-avant-production)
10. [Ressources officielles](#10-ressources-officielles)

---

## 1. Pourquoi c'est critique

L'application manipule des **données de santé de personnes vulnérables** (résidents âgés, souvent avec troubles cognitifs) : constantes, alimentation, élimination, chutes, escarres, douleur, comportement, transmissions nominatives. En droit français et européen, c'est la catégorie de données la plus protégée. Conséquences concrètes :

- un hébergement **certifié HDS** est obligatoire dès qu'un tiers (vous, l'éditeur) héberge ces données pour le compte de l'EHPAD ;
- une **analyse d'impact (AIPD)** est attendue avant la mise en œuvre ;
- une fuite de données expose l'établissement **et** l'éditeur à des sanctions CNIL (jusqu'à 20 M€ ou 4 % du CA mondial), à des actions en responsabilité, et surtout à une perte de confiance qui peut tuer un produit naissant ;
- les directions d'EHPAD et les groupes vous poseront ces questions **dès le premier rendez-vous commercial** : avoir des réponses claires est un argument de vente.

---

## 2. RGPD appliqué aux données de santé

### 2.1 Une catégorie particulière (art. 9 RGPD)

Les données concernant la santé sont des « catégories particulières de données » dont le traitement est **interdit par principe** (art. 9.1), sauf exceptions (art. 9.2). Pour un EHPAD, l'exception la plus pertinente est généralement l'**art. 9.2.h** : traitement nécessaire aux fins de la médecine préventive, des diagnostics médicaux, de la prise en charge sanitaire ou sociale, ou de la gestion des systèmes et des services de soins de santé ou de protection sociale, par des professionnels soumis au secret.

Il faut en plus une **base légale au sens de l'art. 6**. Selon le statut de l'établissement, on retient souvent :

| Statut de l'EHPAD | Base légale (art. 6) fréquemment retenue | Remarque |
|---|---|---|
| Public (CCAS, hospitalier, autonome) | Mission d'intérêt public (6.1.e) | DPO obligatoire (organisme public) |
| Privé associatif / commercial | Obligation légale (6.1.c) et/ou exécution du contrat de séjour (6.1.b) | À arbitrer par le DPO de l'établissement |

> La CNIL a publié un **référentiel dédié aux traitements mis en œuvre pour l'accueil, l'hébergement et l'accompagnement des personnes âgées et en situation de handicap** (secteur social et médico-social). C'est le document de référence à lire en priorité : il précise finalités, données pertinentes, destinataires et durées de conservation recommandées. Le texte exact et sa date sont à vérifier sur cnil.fr.

### 2.2 Qui est responsable de quoi ?

| Rôle RGPD | Qui ? | Obligations principales |
|---|---|---|
| **Responsable de traitement** | **L'EHPAD** (ou le groupe gestionnaire) | Détermine les finalités ; tient le registre ; réalise l'AIPD ; informe les résidents/familles ; gère les droits ; notifie les violations à la CNIL |
| **Sous-traitant (art. 28)** | **Vous, l'éditeur** de l'application (SaaS) | Agir uniquement sur instruction documentée ; garantir la sécurité ; confidentialité du personnel ; aider le client pour les droits, l'AIPD, les violations ; supprimer/restituer les données en fin de contrat ; tenir un registre des traitements en tant que sous-traitant |
| **Sous-traitant ultérieur** | L'hébergeur HDS, le prestataire d'e-mails, de supervision… | Doit être autorisé par le client et lié par un contrat aux mêmes obligations |

**Contrat de sous-traitance (DPA)** : obligatoire entre l'EHPAD et vous. Il doit contenir au minimum les mentions de l'art. 28.3 (objet, durée, nature et finalité, types de données, catégories de personnes, obligations et droits du responsable, sous-traitants ultérieurs, mesures de sécurité, sort des données en fin de contrat, audits). Préparez un modèle type dès maintenant : les acheteurs le demanderont.

### 2.3 Registre des traitements

- **L'EHPAD** inscrit le traitement « Suivi des soins et transmissions par l'équipe soignante » dans son registre.
- **Vous** tenez un registre « sous-traitant » (art. 30.2) listant les catégories de traitements effectués pour le compte de chaque client.
- Pensez aussi à vos propres traitements (comptes clients, facturation, support, prospection).

### 2.4 AIPD (analyse d'impact relative à la protection des données)

La liste CNIL des traitements pour lesquels une AIPD est requise inclut les **traitements de données de santé mis en œuvre par les établissements de santé ou médico-sociaux pour la prise en charge des personnes**. L'AIPD est donc à considérer comme **obligatoire** pour l'EHPAD client.

En pratique, l'éditeur doit fournir un **kit AIPD** : description fonctionnelle, flux de données, mesures de sécurité, sous-traitants, localisation des données. L'outil gratuit **PIA de la CNIL** peut servir de support.

### 2.5 DPO

- **Obligatoire** pour les organismes publics (EHPAD publics) et pour les organismes dont l'activité de base consiste en un traitement à grande échelle de données sensibles (art. 37).
- Pour un EHPAD privé isolé, la notion de « grande échelle » est discutée ; la désignation reste **fortement recommandée** (souvent mutualisée au niveau du groupe ou externalisée).
- **Pour vous, éditeur** : dès que vous hébergez les données de plusieurs établissements, vous traitez très probablement des données sensibles à grande échelle. Prévoyez un DPO (interne ou externalisé) dès le pilote.

### 2.6 Information des résidents et des familles

- Information claire (art. 13) : finalité, base légale, destinataires (équipe de soins), durée de conservation, droits, coordonnées du DPO, existence d'un hébergeur HDS.
- Supports possibles : livret d'accueil, contrat de séjour, affichage, note remise au résident et/ou à son représentant légal ou personne de confiance.
- Adapter l'information aux personnes avec troubles cognitifs (et à leurs mesures de protection juridique : tutelle, curatelle, habilitation familiale).
- Le **Conseil de la vie sociale (CVS)** peut être informé du déploiement de l'outil (bonne pratique).

### 2.7 Droits des personnes

L'application doit permettre à l'EHPAD de répondre aux demandes :

| Droit | Ce que l'outil doit permettre |
|---|---|
| Accès (art. 15) | Exporter l'ensemble des données d'un résident (fiche, transmissions, observations, événements) — *l'export CSV/impression prévu est une base, à compléter par un export complet* |
| Rectification (art. 16) | Corriger une donnée, avec **traçabilité** de l'ancienne valeur (on ne réécrit pas l'histoire d'un dossier de soins) |
| Effacement (art. 17) | Souvent **limité** par l'obligation de conservation du dossier ; la suppression logique tracée est adaptée |
| Opposition / limitation | À analyser au cas par cas avec le DPO (la base légale « mission d'intérêt public » ou « obligation légale » limite l'opposition) |

> Rappel : l'accès d'un résident à son dossier de santé relève aussi du Code de la santé publique (art. L.1111-7 CSP), avec ses propres délais.

### 2.8 Durée de conservation

**À définir avec le DPO de chaque établissement.** Repères connus :

- Pour les **établissements de santé**, l'**art. R.1112-7 CSP** fixe la conservation du dossier médical à **20 ans à compter de la date du dernier séjour** (avec des règles particulières pour les mineurs et en cas de décès — 10 ans après le décès).
- Le **secteur médico-social** (dont les EHPAD) n'est pas forcément soumis au même article : il faut vérifier le cadre applicable (référentiel CNIL du secteur, règles d'archivage public pour les EHPAD publics, partie médicale tenue par le médecin coordonnateur, etc.).
- Données non médicales (planning, messagerie d'équipe, annonces) : durée beaucoup plus courte, à justifier (quelques mois à quelques années).
- Journaux d'audit / traces d'accès : durée à définir (la CNIL recommande en général de 6 mois à 1 an pour les journaux techniques, mais les traces d'accès au dossier de soins peuvent justifier plus longtemps — à arbitrer).

L'application doit à terme proposer une **purge/archivage automatique paramétrable** par type de données.

### 2.9 Violations de données

- **L'EHPAD** (responsable de traitement) notifie la CNIL **dans les 72 heures** après en avoir pris connaissance (art. 33), et informe les personnes concernées en cas de risque élevé (art. 34).
- **Vous** (sous-traitant) devez prévenir l'EHPAD **dans les meilleurs délais** (le contrat fixe souvent 24 à 48 h) avec les informations nécessaires.
- Dans le secteur santé, une obligation de **signalement des incidents graves de sécurité des systèmes d'information** auprès de l'ARS / du CERT Santé (art. L.1111-8-2 CSP) existe pour certaines structures ; son application exacte aux ESSMS est **à vérifier**.
- Préparez dès maintenant une **procédure de gestion d'incident** écrite (qui fait quoi, contacts, modèles de notification).

---

## 3. Hébergement de données de santé (HDS)

### 3.1 Le principe (art. L.1111-8 CSP)

Toute personne qui **héberge des données de santé à caractère personnel** recueillies à l'occasion d'activités de prévention, de diagnostic, de soins **ou de suivi social et médico-social**, **pour le compte** de la personne physique ou morale à l'origine de leur production, doit être **certifiée HDS**.

Pour notre application en mode SaaS : l'EHPAD produit les données, vous les hébergez pour lui → **l'hébergement doit être certifié HDS**. Ce n'est pas optionnel, et un « simple » VPS ou un hébergement mutualisé classique **ne convient pas** pour des données réelles.

### 3.2 Ce que ça implique concrètement

- La certification est délivrée par des **organismes certificateurs accrédités** (COFRAC ou équivalent européen), selon un **référentiel HDS** publié par l'ANS. Une nouvelle version du référentiel a été publiée en 2024, avec notamment des exigences renforcées sur la **localisation des données dans l'Espace économique européen** et la transparence sur les accès depuis des pays tiers (détails et calendrier de transition à vérifier).
- Le référentiel distingue des **activités** (infrastructure physique, infrastructure virtuelle, plateforme d'hébergement, administration et exploitation du système d'information, sauvegarde externalisée). Le certificat de votre hébergeur doit **couvrir les activités que vous lui confiez**.
- **Point d'attention majeur** : si **vous** administrez vous-même l'application en production (accès aux serveurs, aux bases, aux sauvegardes), l'activité d'« administration et exploitation du SI contenant les données de santé » peut **vous** concerner directement. Deux options :
  1. faire appel à un **hébergeur « infogéreur » certifié** qui prend en charge cette administration ;
  2. faire certifier votre propre structure (lourd pour une start-up, mais possible à moyen terme).
  → **À valider avec l'hébergeur et un conseil spécialisé avant de signer.**
- Le **contrat d'hébergement** doit comporter des clauses spécifiques prévues par le CSP (art. R.1111-11 et suivants — à vérifier dans la version en vigueur) : description des prestations, localisation, sécurité, réversibilité, sort des données en fin de contrat, etc.

### 3.3 Où trouver un hébergeur certifié ?

La **seule source fiable** est la **liste officielle des hébergeurs certifiés publiée par l'Agence du numérique en santé** sur **esante.gouv.fr** (rubrique « Hébergement des données de santé »). Elle indique pour chaque acteur le périmètre exact de certification et la date d'échéance du certificat.

À titre d'exemple seulement, plusieurs grands fournisseurs de cloud communiquent sur une offre certifiée HDS (OVHcloud, Scaleway, 3DS Outscale, ou encore les offres HDS d'AWS, Microsoft Azure et Google Cloud). **Vérifiez systématiquement sur la liste officielle** que la certification est en cours de validité et couvre le service précis que vous comptez utiliser (une offre certifiée ne signifie pas que *tous* les services du fournisseur le sont).

Critères de choix complémentaires :

- souveraineté / exposition aux lois extraterritoriales (certains clients publics ou groupes exigeront un hébergeur européen, voire qualifié **SecNumCloud** par l'ANSSI) ;
- base de données **PostgreSQL managée** disponible dans le périmètre HDS ;
- sauvegardes chiffrées et géographiquement séparées ;
- coût d'entrée raisonnable pour un pilote ;
- qualité du support et capacité d'infogérance.

### 3.4 Et pour la démo / le développement ?

Tant que l'application ne contient **que des données fictives** (le jeu de démonstration fourni), un hébergement classique est acceptable. **Ne jamais importer de vraies données de résidents** (même « pour tester ») sur un environnement non HDS. En mode démonstration (`SEED_DEMO=1`), l'écran de connexion présente les comptes de démonstration et une pastille « Démo » reste visible en haut de l'application.

Le fichier `render.yaml` permet de publier une démonstration en ligne (Render, formule gratuite). Ce service n'est **pas** certifié HDS : il ne doit servir qu'à présenter l'application avec les données fictives, qui sont d'ailleurs recréées à chaque redémarrage.

---

## 4. Secret professionnel, équipe de soins et accès selon le rôle

### 4.1 Le cadre (art. L.1110-4 et L.1110-12 CSP)

- Toute personne prise en charge par un professionnel ou un établissement du secteur **social ou médico-social** a droit au **respect de sa vie privée et du secret des informations** la concernant.
- Les professionnels peuvent **échanger et partager** des informations relatives à une même personne **à condition** qu'ils participent tous à sa prise en charge et que ces informations soient **strictement nécessaires** à la coordination ou à la continuité des soins, à la prévention ou au suivi médico-social et social.
- Au sein d'une **équipe de soins** (notion définie à l'art. L.1110-12), les informations sont réputées confiées à l'ensemble de l'équipe.
- La personne doit être **informée** de ce partage et dispose d'un **droit d'opposition** (sauf exceptions). Les modalités de partage entre professionnels de santé et professionnels du social/médico-social sont précisées par voie réglementaire (décret de 2016 — à vérifier).

### 4.2 Traduction dans l'application

| Principe | Mise en œuvre |
|---|---|
| Besoin d'en connaître | Accès par **rôle** (aide-soignant·e, infirmier·ère, cadre/IDEC, administrateur) ; à terme, possibilité de restreindre par **secteur/unité** |
| Minimisation | Ne collecter que ce qui sert aux soins quotidiens ; pas de diagnostic médical détaillé (cela relève du dossier médical tenu par le médecin) |
| Traçabilité | **Journal d'audit** : qui a consulté/créé/modifié/supprimé quoi, quand, depuis quelle adresse |
| Imputabilité | **Comptes nominatifs obligatoires** ; jamais de compte partagé « tablette-étage-2 », même si c'est plus pratique |
| Intérimaires / remplaçants | Comptes temporaires avec **date d'expiration**, désactivés automatiquement |
| Départ d'un salarié | Désactivation immédiate du compte (procédure RH ↔ administrateur) |

> **Tablettes partagées** : c'est l'usage réel en EHPAD. La déconnexion automatique sur inactivité et la purge du cache hors ligne à la déconnexion sont indispensables, mais il faut aussi former les équipes à **se déconnecter** et équiper les tablettes d'une gestion de flotte (MDM) avec verrouillage et effacement à distance.

---

## 5. Référentiels de l'Agence du numérique en santé (ANS)

Ces référentiels ne sont pas tous juridiquement opposables à un outil complémentaire comme le nôtre, mais ils **conditionnent l'accès aux financements publics, aux grands comptes et à l'interopérabilité**. Les exigences précises évoluent : se référer à **esante.gouv.fr** et aux documents officiels.

| Référentiel / programme | De quoi s'agit-il ? | Impact pour l'application |
|---|---|---|
| **INS** (Identité nationale de santé) | Identifiant unique de la personne (issu du NIR) et traits d'identité de référence, à utiliser pour référencer les données de santé. Obligation d'usage pour les acteurs de santé et du médico-social depuis 2021. Implique le respect du **référentiel national d'identitovigilance (RNIV)** et l'usage du téléservice INSi (qualification de l'identité). | À intégrer en V2 : champ INS + statut de qualification de l'identité ; idéalement récupéré depuis le DUI de l'établissement plutôt que ressaisi. |
| **Pro Santé Connect** / **e-CPS** | Fédérateur d'identité de l'État permettant aux professionnels de santé de s'authentifier avec leur carte CPS ou e-CPS (application mobile). | Authentification forte « standard » du secteur. Pertinent pour les IDE, médecins ; la couverture des aides-soignant·e·s par l'e-CPS est à vérifier. |
| **PGSSI-S** (Politique générale de sécurité des SI de santé) | Corpus de référentiels et guides : authentification des acteurs de santé, imputabilité, force probante, etc. | Le **référentiel d'authentification** encadre les moyens acceptables pour accéder à des données de santé ; un simple mot de passe peut ne pas suffire pour certains accès (notamment à distance) → MFA à prévoir. |
| **Ségur du numérique en santé** / **programme ESMS numérique** | Programmes de financement publics (piloté notamment par la CNSA pour le médico-social) visant à généraliser le **DUI** dans les ESSMS et à les rendre interopérables (DMP/Mon espace santé, MSSanté, INS…). Les logiciels financés doivent être **référencés** selon des exigences publiées. | Notre application n'est pas un DUI complet : elle se positionne en **complément mobile** ou doit **interopérer** avec le DUI de l'établissement. Être compatible avec ces programmes est un argument commercial fort. |
| **DUI** (Dossier usager informatisé) | Logiciel de dossier de l'usager utilisé par l'ESSMS (administratif, projet personnalisé, soins…). | Risque de **double saisie** si l'outil ne communique pas avec le DUI → priorité d'interopérabilité (API, imports/exports, standards). |
| **Interopérabilité** (CI-SIS, MSSanté, Mon espace santé) | Cadre d'interopérabilité des SI de santé, messagerie sécurisée de santé, espace numérique de santé du patient. | À étudier en V2/V3 selon les besoins des clients ; ne pas promettre de conformité tant qu'elle n'est pas démontrée. |

Autres repères utiles :

- **Doctrine du numérique en santé** (ANS) : document cadre annuel, utile pour aligner la roadmap.
- **Cybersécurité** : guides ANSSI / CERT Santé ; programme national de cybersécurité des établissements (surtout sanitaires, mais les attentes gagnent le médico-social).
- **Mots de passe** : recommandation CNIL de 2022 sur les mots de passe (longueur/complexité minimales, mesures complémentaires comme le blocage après échecs).

---

## 6. Dispositif médical (marquage CE) : où se situe l'application ?

Le **règlement (UE) 2017/745** (MDR) qualifie de **dispositif médical** un logiciel destiné par son fabricant à des fins médicales spécifiques : diagnostic, prévention, **surveillance (monitoring)**, prédiction, pronostic, traitement ou atténuation d'une maladie. La **règle 11** de classification place la plupart des logiciels d'aide à la décision en classe IIa ou plus, ce qui implique un organisme notifié, un système de management de la qualité (ISO 13485), une évaluation clinique… soit des mois de travail et un budget conséquent.

**Positionnement recommandé pour la V1** : un **outil de traçabilité, de coordination et d'organisation du travail** de l'équipe (transmissions, plan de soins, planning, fiches), **sans finalité médicale propre**. Dans ce cadre, l'application n'est en principe pas un dispositif médical.

**Zones de vigilance** (risque de requalification — **à vérifier** avec un consultant réglementaire ou auprès de l'ANSM) :

| Fonction | Risque | Précaution |
|---|---|---|
| Alertes sur les constantes (fièvre, SpO2, TA, perte de poids) | Peut être vue comme de la **surveillance** à finalité médicale | Présenter les seuils comme **paramétrés par l'établissement** sous la responsabilité de l'IDE/médecin ; formulation « à signaler à l'infirmier·ère », jamais « diagnostic » ; pas de calcul de risque propriétaire |
| Échelles (Braden, Norton, Algoplus, MNA-SF…) | Calcul de score = aide à l'évaluation | Restituer le score de l'échelle validée **sans interprétation thérapeutique** ; citer la source ; l'interprétation reste au soignant |
| Repérage de la dénutrition (critères HAS 2021) | Rassembler des critères peut être vu comme une **aide au diagnostic** | Présenter les critères mesurables (poids, IMC, apports tracés) comme une **aide au repérage**, citer la recommandation et ses seuils, rappeler que **le diagnostic est posé par le médecin** ; la conclusion du bilan est saisie par un professionnel |
| Surveillance des contentions | Rappels de surveillance et alertes en cas d'anomalie | Mettre en œuvre la **prescription médicale** et la recommandation ANAES/HAS 2000 (traçabilité), sans décider à la place de l'équipe ; fréquence de surveillance fixée par le prescripteur |
| Rappels et check-list de fin de poste | Faible : organisation du travail | Formuler en termes de **tâches à tracer ou à transmettre**, jamais de conduite thérapeutique |
| Future IA (rédaction de transmissions, détection de signaux faibles) | **Fort risque** si l'IA suggère un diagnostic ou une conduite à tenir | Limiter l'IA à la **mise en forme du texte** saisi par le soignant ; validation humaine systématique ; analyse réglementaire **avant** développement |

La **destination revendiquée** (notice, site web, plaquette commerciale, démo) compte autant que le code : n'écrivez jamais « détecte la déshydratation » ou « prévient les chutes » sans avoir tranché la question réglementaire.

---

## 7. Droit du travail : l'outil trace l'activité des salariés

Point souvent oublié : une application qui enregistre **qui a fait quel soin, à quelle heure** permet de fait de **contrôler l'activité des salariés**. En conséquence (à faire valider par un juriste en droit social) :

- **Information et consultation du CSE** de l'établissement avant la mise en place (Code du travail, art. L.2312-38 sur les moyens de contrôle de l'activité des salariés) ;
- **Information individuelle préalable** des salariés (art. L.1222-4) ;
- prévoir dans la documentation que les données servent à la **continuité et à la traçabilité des soins**, pas à l'évaluation individuelle de la performance — et s'y tenir dans les fonctionnalités (éviter les classements nominatifs de « productivité »).

C'est aussi un enjeu d'**adoption** : si les équipes perçoivent l'outil comme un « mouchard », elles ne l'utiliseront pas.

---

## 8. Ce qui est déjà implémenté dans le code

État vérifié dans le code de la version actuelle (fichiers de référence entre parenthèses). Un audit indépendant (test d'intrusion) reste indispensable avant la mise en production.

| Mesure | Détail | Référence |
|---|---|---|
| Sessions sécurisées | Jeton aléatoire stocké côté serveur (empreinte SHA-256 en base), cookie **httpOnly**, **SameSite=Strict**, `Secure` en production ; expiration après inactivité (`SESSION_IDLE_MINUTES`, 60 min par défaut) et durée maximale (`SESSION_MAX_HOURS`, 12 h) (`server/lib/auth.js`) | Protection contre le vol de session et le CSRF |
| Protection CSRF complémentaire | En-tête `X-Requested-With: AideSoin` exigé et contrôle de l'en-tête `Origin` sur toutes les requêtes modifiantes (`server/lib/security.js`) | OWASP |
| Hachage des mots de passe | **scrypt** (module `crypto` de Node.js), sel unique par utilisateur, comparaison à temps constant ; politique de complexité ; changement obligatoire du mot de passe provisoire à la première connexion | Recommandations CNIL / ANSSI |
| Verrouillage de compte | Blocage 15 min après 5 échecs consécutifs (HTTP 423), déblocage possible par un cadre/administrateur | Recommandation CNIL mots de passe |
| Limitation de débit | Connexion : 20 tentatives / 15 min / adresse IP ; API : 600 requêtes / min / utilisateur | Anti force brute / abus |
| En-têtes de sécurité | **CSP** stricte (aucun script ni style en ligne), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` + `frame-ancestors 'none'`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, HSTS en production | OWASP |
| Contrôle d'accès par rôle | Aide-soignant·e, infirmier·ère, cadre/IDEC, administrateur ; permissions vérifiées **côté serveur** sur chaque route (`server/lib/auth.js`). Exemples : l'aide-soignant·e ne modifie que les informations de vie quotidienne du résident ; les numéros de téléphone du personnel ne sont visibles que des cadres | Besoin d'en connaître |
| Journal d'audit | Création, modification, suppression **et consultation** des dossiers résidents (une consultation journalisée au plus toutes les 5 min par utilisateur et par résident), connexions, échecs, déconnexions, exports ; consultable et exportable par les cadres et l'administrateur (`server/lib/audit.js`, page « Journal d'audit ») | Traçabilité, imputabilité |
| Suppression logique tracée | Les éléments du dossier (transmissions, mesures, soins…) ne sont pas effacés physiquement ; l'auteur et la date de suppression sont conservés | Intégrité du dossier de soins |
| Déconnexion automatique | Verrouillage de l'écran après inactivité côté interface (tablettes partagées) en plus de l'expiration de session côté serveur | |
| Purge des données locales | À la déconnexion, le cache API du service worker est vidé. La file d'attente hors ligne est rattachée à l'utilisateur : en cas de déconnexion volontaire avec des saisies non envoyées, l'utilisateur est averti puis la file est effacée ; en cas de verrouillage automatique, elle est conservée pour ce seul utilisateur et envoyée à sa reconnexion | Confidentialité sur appareil partagé |
| Idempotence hors ligne | Chaque saisie hors ligne porte un identifiant unique (`client_uuid`) : un renvoi ne crée jamais de doublon | Intégrité des données |
| Validation des entrées | Contrôle des types, longueurs et plages de valeurs côté serveur (`server/lib/validate.js`) ; requêtes SQL paramétrées ; interface construite via le DOM (aucune injection HTML) | OWASP (injection, XSS) |
| Données de démonstration | Jeu de données **entièrement fictif** (`server/db/seed.js`) ; en mode démonstration, une pastille « Démo » reste affichée en haut de l'écran | Aucune donnée réelle en démo |
| Notifications push | Par défaut, **ni nom de résident ni donnée de santé** dans une notification (type d'événement et chambre seulement), car elle peut s'afficher sur un écran verrouillé ; l'aperçu du contenu est une option de l'administrateur. Alertes et rappels de soins envoyés **pendant les postes** seulement (préférence par défaut). Contenu chiffré de bout en bout (RFC 8291) ; seuls les services de push connus sont contactés ; désabonnement de l'appareil à la déconnexion, et à la connexion d'un autre compte sur le même appareil (`server/lib/notify.js`, `server/lib/webpush.js`, `public/js/core/push.js`) | Confidentialité, droit à la déconnexion |
| Planning dans l'agenda personnel | Lien iCalendar personnel contenant **les horaires de l'agent seulement** (ni résident, ni collègue) ; seul le hachage du jeton est conservé ; lien affiché une fois, révocable, création et suppression journalisées (`server/routes/calendar.js`) | Minimisation |
| Étiquettes QR des chambres | Le QR code ne contient que l'adresse de l'application et le numéro de chambre ; l'ouverture du dossier exige une session (`public/js/pages/print-qr.js`) | Minimisation |

**Ce qui n'est pas (encore) implémenté** et relève de l'hébergeur ou d'une évolution : chiffrement de la base au repos (à assurer par l'hébergeur HDS ou le chiffrement du disque), authentification forte (carte CPS / e-CPS / Pro Santé Connect, double facteur), sauvegardes externalisées automatiques (un script de sauvegarde est décrit dans le README), interconnexion avec le DPI de l'établissement, INS (identité nationale de santé).

---

## 9. Check-list avant production

Cochez au fur et à mesure. Les éléments **en gras** sont bloquants.

### Hébergement et infrastructure
- [ ] **Choisir un hébergeur certifié HDS** (vérifié sur la liste officielle esante.gouv.fr) couvrant les activités confiées
- [ ] **Clarifier qui administre la production** (infogérance certifiée ou certification propre) et signer le contrat d'hébergement avec les clauses réglementaires
- [ ] **HTTPS obligatoire** partout (TLS 1.2 minimum, idéalement 1.3), HSTS activé, redirection HTTP → HTTPS
- [ ] **Migrer SQLite → PostgreSQL managé** dans le périmètre HDS (SQLite convient au pilote local/démo, pas à une production multi-utilisateurs hébergée)
- [ ] **Chiffrement au repos** des bases et des volumes
- [ ] **Sauvegardes chiffrées**, automatiques, externalisées (site distinct), avec **tests de restauration** réguliers et documentés
- [ ] Séparation stricte des environnements (démo / recette / production) ; aucune donnée réelle hors production
- [ ] Gestion des secrets (variables d'environnement, coffre-fort), rotation des clés
- [ ] Mises à jour de sécurité du système et des dépendances (`npm audit`, Dependabot ou équivalent)
- [ ] Supervision et alerting (disponibilité, erreurs, espace disque)

### Authentification et accès
- [ ] **Authentification forte (MFA)** au moins pour les comptes cadre/administrateur et tout accès à distance
- [ ] Étudier **Pro Santé Connect / e-CPS** pour les professionnels éligibles
- [ ] **Politique de mots de passe** conforme à la recommandation CNIL (longueur, complexité ou phrase de passe, renouvellement sur compromission)
- [ ] Comptes temporaires à expiration pour les intérimaires ; procédure de désactivation au départ
- [ ] Restriction d'accès par secteur/unité si demandée par l'établissement
- [ ] Revue périodique des habilitations (trimestrielle)

### Traçabilité et sécurité applicative
- [ ] **Journalisation centralisée** et protégée en intégrité (les traces ne doivent pas être modifiables par un administrateur applicatif)
- [ ] Durées de conservation définies pour chaque type de données et purge/archivage automatisés
- [ ] Export complet des données d'un résident (droit d'accès) et procédure de réversibilité en fin de contrat
- [ ] **Revue de code sécurité** indépendante
- [ ] **Test d'intrusion (pentest)** par un prestataire qualifié (idéalement PASSI) avant le premier client réel, puis annuellement
- [ ] Gestion des appareils : recommandation MDM pour les tablettes, verrouillage écran, effacement à distance

### Continuité
- [ ] **PRA/PCA** : objectifs de reprise (RTO/RPO) définis et testés
- [ ] **Procédure dégradée papier** fournie aux EHPAD en cas d'indisponibilité (les soins ne s'arrêtent pas quand le wifi tombe)
- [ ] Procédure de gestion des incidents de sécurité et des violations de données (contacts, délais, modèles de notification)

### Juridique et RGPD
- [ ] **Contrat de sous-traitance (art. 28)** type prêt à signer
- [ ] Registre des traitements en tant que sous-traitant
- [ ] **Kit AIPD** fourni aux établissements (description, flux, mesures, sous-traitants)
- [ ] DPO désigné (interne ou externalisé)
- [ ] Modèle de note d'information résidents/familles fourni aux établissements
- [ ] Liste des sous-traitants ultérieurs (hébergeur, e-mails, support) tenue à jour et communiquée
- [ ] Analyse « dispositif médical » documentée (positionnement, formulations commerciales relues)
- [ ] Note pour le CSE des établissements (information-consultation)
- [ ] Vérification des licences des échelles d'évaluation intégrées (certaines, comme Braden ou MNA®, sont protégées)
- [ ] CGU / mentions légales / politique de confidentialité
- [ ] Assurances : RC professionnelle **et** cyber-risques

### Organisationnel
- [ ] Clause de confidentialité dans les contrats de toute personne ayant accès à la production
- [ ] Formation sécurité de l'équipe technique
- [ ] Documentation d'exploitation (déploiement, sauvegarde, restauration, rotation des secrets)
- [ ] Retirer les comptes et mots de passe de démonstration de toute instance de production

---

## 10. Ressources officielles

| Organisme | Ressource | Où |
|---|---|---|
| CNIL | Référentiel du secteur social et médico-social (personnes âgées / handicap), guide AIPD, outil PIA, recommandation mots de passe, guide de la sécurité des données personnelles | cnil.fr |
| ANS (Agence du numérique en santé) | Référentiel HDS et **liste des hébergeurs certifiés**, INS, Pro Santé Connect, PGSSI-S, doctrine du numérique en santé | esante.gouv.fr |
| CNSA | Programme ESMS numérique, financement du DUI | cnsa.fr |
| HAS | Référentiel d'évaluation de la qualité des ESSMS | has-sante.fr |
| ANSM | Qualification des logiciels en dispositifs médicaux | ansm.sante.fr |
| ANSSI / CERT Santé | Guides d'hygiène informatique, prestataires qualifiés (PASSI, SecNumCloud) | cyber.gouv.fr |
| Légifrance | Code de la santé publique (L.1110-4, L.1110-12, L.1111-7, L.1111-8, R.1112-7…), Code du travail | legifrance.gouv.fr |

---

*Document de travail — à mettre à jour à chaque évolution réglementaire ou fonctionnelle significative. Dernière rédaction : décembre 2026.*
