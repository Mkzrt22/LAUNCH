# Plan de lancement — Application mobile pour les équipes soignantes en EHPAD

> Ce plan est un **document de travail** destiné au porteur de projet. Les chiffres de marché sont des **ordres de grandeur à vérifier** auprès des sources officielles (DREES, CNSA, ATIH). Les prix et budgets sont des **hypothèses** à confronter au terrain, pas des engagements. Pour tout ce qui touche à la réglementation, se reporter à [`CONFORMITE.md`](./CONFORMITE.md).

---

## Sommaire

1. [Proposition de valeur](#1-proposition-de-valeur)
2. [Contexte marché en France](#2-contexte-marché-en-france)
3. [Concurrence et positionnement](#3-concurrence-et-positionnement)
4. [Étapes de lancement](#4-étapes-de-lancement)
5. [Indicateurs de succès](#5-indicateurs-de-succès)
6. [Modèle économique](#6-modèle-économique)
7. [Coûts à prévoir](#7-coûts-à-prévoir)
8. [Financements et aides possibles](#8-financements-et-aides-possibles)
9. [Juridique](#9-juridique)
10. [Roadmap produit sur 12 mois](#10-roadmap-produit-sur-12-mois)
11. [Risques principaux](#11-risques-principaux)
12. [Check-list avant le premier EHPAD pilote](#12-check-list-avant-le-premier-ehpad-pilote)

---

## 1. Proposition de valeur

### 1.1 Le problème

Dans beaucoup d'EHPAD, l'organisation des soins quotidiens repose encore sur :

- des **transmissions orales ou papier** (cahiers, classeurs, feuilles de soins cochées en fin de poste) qui se perdent, sont illisibles ou incomplètes ;
- une **double saisie** : le papier pendant le poste, puis le logiciel (DUI) sur un poste fixe en fin de journée, quand il reste du temps ;
- des logiciels pensés pour le bureau infirmier, **peu adaptés à l'usage debout, en chambre, avec des gants**, sur un poste fixe souvent occupé ;
- un **turnover élevé et un recours fréquent à l'intérim** : le remplaçant arrive sans connaître les résidents, leurs habitudes, leurs risques (fausses routes, chutes, texture des repas, prothèses…) ;
- une **traçabilité insuffisante** au regard des exigences de qualité (évaluation HAS des ESSMS) et des attentes des familles.

### 1.2 Ce que l'application apporte, par cible

| Cible | Ce qu'elle gagne | Message clé |
|---|---|---|
| **Aides-soignant·e·s** (utilisateurs principaux) | Sa tournée du poste sur une tablette/un smartphone ; valider un soin en 2 touches ; voir les transmissions importantes avant d'entrer dans la chambre ; fiches résident (habitudes, appareillages, texture, risques) ; protocoles et fiches techniques sous la main ; planning et échanges de postes | « Moins de papier, moins d'oublis, plus de temps auprès des résidents. » |
| **Infirmier·ère·s / IDEC / cadres de santé** | Vision en temps réel de l'avancement des soins ; alertes paramétrées (hydratation, selles, constantes, poids) ; transmissions ciblées structurées (DAR) ; déclaration et suivi des chutes et escarres ; planning de l'équipe ; annonces | « Savoir ce qui a été fait, ce qui reste à faire et qui doit être vu, sans courir après l'information. » |
| **Directions d'EHPAD / groupes** | Traçabilité pour l'évaluation HAS ; indicateurs qualité (chutes, escarres, taux de réalisation) ; intégration des intérimaires facilitée ; outil apprécié des équipes (argument de fidélisation et d'attractivité) ; conformité (HDS, RGPD, audit) | « Une meilleure qualité de soins démontrable, des équipes mieux outillées, sans projet informatique lourd. » |
| **Familles** (indirectement) | Meilleure continuité de prise en charge ; réponses plus précises de l'équipe | (Pas d'accès famille en V1 — à étudier plus tard avec prudence) |

### 1.3 Les fonctionnalités qui différencient

1. **Mobile d'abord, hors ligne** : fonctionne sur le smartphone ou la tablette, continue de fonctionner quand le wifi est mauvais (fréquent dans les étages), synchronise ensuite.
2. **Pensée pour l'aide-soignant·e**, pas seulement pour l'infirmier·ère ou l'administration.
3. **Fiche « essentiel du résident »** pour les remplaçants : habitudes, appareillages (lunettes, prothèses dentaires, appareils auditifs), texture, hydratation, aide aux déplacements, risques.
4. **Déploiement en quelques jours** (PWA, pas d'installation lourde, pas de store), formation en moins d'une heure.

---

## 2. Contexte marché en France

> **Ordres de grandeur à vérifier** dans les publications récentes de la **DREES** (enquête EHPA), de la **CNSA** et de l'annuaire FINESS.

| Indicateur | Ordre de grandeur | Source à consulter |
|---|---|---|
| Nombre d'EHPAD | environ **7 500** | DREES (enquête EHPA), FINESS |
| Nombre de places | environ **600 000** | DREES, CNSA |
| Répartition par statut | grosso modo : un peu moins de la moitié publics, environ un tiers privés non lucratifs, environ un quart privés commerciaux | DREES |
| Personnel | plusieurs centaines de milliers de professionnels, dont une large part d'aides-soignant·e·s | DREES, ATIH |

Tendances favorables (à étayer avec des sources) :

- **Vieillissement démographique** : hausse attendue du nombre de personnes très âgées et dépendantes dans les prochaines décennies.
- **Tensions de recrutement et turnover** dans les métiers du soin : forte demande d'outils qui facilitent l'intégration et le travail quotidien.
- **Politiques publiques de numérisation du médico-social** : programme **ESMS numérique** et **Ségur du numérique** (financement du DUI, interopérabilité).
- **Exigence de qualité et de transparence** accrue depuis les crises du secteur (évaluation HAS des ESSMS tous les 5 ans, contrôles renforcés).

Segments à considérer :

| Segment | Avantages | Inconvénients |
|---|---|---|
| EHPAD indépendants (privés associatifs, publics autonomes) | Décision rapide, besoin réel, idéal pour un pilote | Budgets serrés, vente au cas par cas |
| Groupes privés commerciaux et associatifs | Volume, déploiement en série | Cycles de vente longs (6–18 mois), exigences fortes (sécurité, interop, références) |
| EHPAD publics / hospitaliers | Nombreux | **Commande publique** (marchés publics, centrales d'achat), délais |

---

## 3. Concurrence et positionnement

### 3.1 Le paysage

- **Logiciels de DUI / dossier de soins pour EHPAD** déjà installés dans une grande partie des établissements (par exemple NetSoins, Titan, PSI de Cegi — liste non exhaustive, **à compléter par une veille sérieuse**). Ces éditeurs proposent souvent des modules ou applications mobiles.
- **Outils de planning RH** spécialisés santé/médico-social.
- **Solutions de transmissions mobiles** et applications de niche (communication d'équipe, protocoles, formation).
- **Le papier et WhatsApp** : le vrai concurrent dans de nombreux établissements (et un problème de conformité pour eux — argument commercial).

### 3.2 Deux stratégies possibles

| Stratégie | Description | Pour | Contre |
|---|---|---|---|
| **A. Complément mobile simple** | Cibler les EHPAD qui ont un DUI vieillissant ou pas de mobilité, ou qui sont encore au papier pour les soins de base ; l'app couvre le quotidien de l'AS | Démarrage rapide, produit focalisé | Risque de double saisie avec le DUI → frein à l'adoption |
| **B. Couche mobile interopérable** | Se connecter aux DUI existants (import des résidents, export des transmissions et soins réalisés) | Lève le principal frein, élargit le marché | Dépend de la coopération (et des API) des éditeurs de DUI ; développement plus long |

**Recommandation** : commencer par **A** avec 1–3 pilotes (EHPAD sans mobilité ou au papier), tout en concevant dès maintenant l'architecture pour **B** (identifiants externes, API d'import/export, modèle de données documenté). Identifier très tôt **quel DUI** utilisent les pilotes.

### 3.3 Ne pas faire

- Ne pas prétendre remplacer un DUI complet (administratif, facturation, projet personnalisé, dossier médical, circuit du médicament) : c'est un autre métier, très concurrentiel et fortement réglementé.
- Ne pas toucher au **circuit du médicament** (préparation/administration) en V1 : responsabilité infirmière, exigences élevées, risque réglementaire.

---

## 4. Étapes de lancement

### Étape 0 — Préparation (semaines 1 à 4)

- Démo fonctionnelle avec **données fictives** (déjà disponible dans le dépôt), publiable en ligne en quelques minutes pour la faire essayer sur téléphone (`render.yaml`, voir le README).
- Positionnement réglementaire écrit (cf. CONFORMITE.md) et formulations commerciales relues.
- Supports : page de présentation en ligne (`/decouvrir/`, captures réelles de l'application et vidéo de démonstration de 1 min 34, sous-titrée), présentation de 10 diapositives, fiche produit d'une page.

### Étape 1 — Validation terrain (semaines 2 à 8)

Objectif : vérifier que le problème est réel et prioritaire, et que la solution est utilisable.

- **15 à 25 entretiens** : aides-soignant·e·s (au moins 10, dont des intérimaires et des équipes de nuit), IDE/IDEC, cadres, quelques directeurs.
- Questions clés : comment se font les transmissions aujourd'hui ? Combien de temps par poste ? Quels oublis/incidents ? Quels outils et quel DUI ? Quels appareils disponibles (tablettes, smartphones pro) ? Wifi dans les étages ?
- **Tests utilisateurs** de la démo : observer un·e AS valider une tournée sans aide, chronométrer, noter les blocages.
- Livrable : synthèse des enseignements + liste priorisée des ajustements.

> Astuce : passer **une journée (et une nuit) en observation** dans un EHPAD apprend plus que dix réunions.

### Étape 2 — Pilote dans 1 à 3 EHPAD (mois 3 à 6)

- **Prérequis bloquant : hébergement HDS** opérationnel et documents RGPD signés (voir check-list §12).
- Choisir des EHPAD **motivés**, avec une direction et une IDEC sponsors, et des tailles différentes si possible.
- Démarrer sur **une unité/un étage**, puis étendre à l'établissement après 4 à 6 semaines si les indicateurs sont bons.
- **Convention de pilote** : durée (3 mois), gratuité ou tarif réduit, engagements réciproques (référent sur place, retours réguliers, autorisation de citer l'établissement comme référence si succès).
- Accompagnement : formation sur site (sessions de 45 min par équipe, y compris **la nuit**), présence les premiers jours, ligne de support, point hebdomadaire avec l'IDEC.
- Équipement : clarifier **qui fournit les appareils** (l'EHPAD, vous en location, ou financement dédié) ; éviter l'usage de téléphones personnels pour des données de santé (ou l'encadrer strictement).

### Étape 3 — Itérations (en continu pendant le pilote)

- Cycle de livraison court (toutes les 1 à 2 semaines).
- Tableau des retours terrain trié par fréquence et gravité.
- Mesure systématique des indicateurs (§5) avant/après.

### Étape 4 — Passage à l'échelle (à partir du mois 6–9)

- Études de cas chiffrées issues des pilotes (avec accord des établissements).
- Prospection ciblée (régions des pilotes d'abord, effet réseau entre directeurs et IDEC).
- Salons et réseaux du secteur (fédérations d'établissements, associations de directeurs, événements Silver économie / santé numérique).
- Partenariats : éditeurs de DUI (intégration), groupements d'achat, fournisseurs de matériel (tablettes durcies).
- Structuration : support, documentation, onboarding standardisé, premier recrutement commercial/déploiement.

---

## 5. Indicateurs de succès

| Indicateur | Mesure | Cible indicative pilote |
|---|---|---|
| **Adoption** | % de soignants actifs chaque semaine / soignants inscrits | > 70 % à 6 semaines |
| **Couverture des postes** | % de postes (matin, soir, **nuit**) avec au moins une saisie | > 90 % |
| **Transmissions saisies** | Nombre de transmissions par résident et par semaine | En hausse vs. papier (base à mesurer) |
| **Réalisation des soins tracée** | % de tâches du plan de soins validées (fait/refus/reporté) | > 80 % |
| **Temps gagné** | Temps de transmission en fin de poste (chronométré avant/après) | − 10 à − 20 min par poste (hypothèse à vérifier) |
| **Satisfaction** | Questionnaire court (note /10, NPS) aux AS, IDE, IDEC | ≥ 7/10 chez les AS |
| **Qualité perçue** | Retour IDEC/cadre sur la complétude de l'information | Qualitatif |
| **Fiabilité** | Disponibilité, incidents, pertes de données | 0 perte de données, > 99,5 % de disponibilité |
| **Conversion** | Pilote → contrat payant | ≥ 1 sur 3 pilotes |

> Mesurer l'**état initial** (temps, oublis, transmissions perdues) **avant** le déploiement : sans base de comparaison, impossible de prouver le gain.

---

## 6. Modèle économique

### 6.1 Formules possibles

| Modèle | Principe | Pour | Contre |
|---|---|---|---|
| **SaaS par lit et par mois** | Prix proportionnel à la capacité de l'établissement | Lisible pour les directions (raisonnent en lits), suit la taille | Revenus modestes sur les petits établissements |
| **SaaS forfaitaire par établissement** | Paliers (ex. < 60 lits, 60–100, > 100) | Simple, prévisible | Moins juste |
| **Frais de mise en service** | Paramétrage, import, formation, présence au démarrage | Couvre les coûts de déploiement | Frein à l'achat si trop élevé |
| **Licence groupe** | Tarif négocié multi-établissements | Volume | Négociation longue, pression sur les prix |

### 6.2 Fourchettes indicatives — **HYPOTHÈSES à valider**

| Élément | Fourchette hypothétique |
|---|---|
| Abonnement | **2 à 6 € HT par lit et par mois** |
| Exemple : EHPAD de 80 lits à 4 €/lit/mois | 320 € HT/mois ≈ **3 840 € HT/an** |
| Mise en service + formation | **500 à 2 000 € HT** selon la taille et l'accompagnement |
| Options futures | Interopérabilité DUI, statistiques qualité avancées, multi-établissements |

Ces montants sont à confronter :
- au **budget informatique** réel des EHPAD (souvent très contraint),
- aux **prix des modules mobiles** des DUI existants,
- à la **valeur perçue** mesurée pendant les pilotes (temps gagné × coût horaire).

### 6.3 Points d'équilibre (exercice simple)

Avec les hypothèses ci-dessus (≈ 3 800 €/an par EHPAD de 80 lits), **30 établissements** représentent environ 115 k€ de revenus récurrents annuels, **100 établissements** environ 380 k€. À comparer aux coûts du §7 : il faut viser rapidement des **groupes** ou un **volume** significatif pour financer conformité, support et développement.

---

## 7. Coûts à prévoir

Ordres de grandeur **très indicatifs**, à affiner avec des devis.

| Poste | Estimation indicative | Remarques |
|---|---|---|
| Hébergement HDS (pilote) | quelques centaines d'€ par mois | Dépend de l'hébergeur, de l'infogérance, des sauvegardes ; augmente avec le nombre de clients |
| Infogérance HDS (si externalisée) | variable, souvent le poste le plus important de l'infra | Voir CONFORMITE.md §3.2 |
| Test d'intrusion | ~5 à 15 k€ par campagne | Prestataire qualifié (PASSI recommandé) |
| DPO externalisé | ~quelques centaines d'€ à ~1 k€ par mois | Selon le volume |
| Juriste / avocat (contrats, CGU, DPA, analyse DM) | ~5 à 15 k€ au démarrage | |
| Assurance RC pro + cyber | ~1 à 5 k€ par an au démarrage | Selon garanties |
| Matériel de démo (tablettes) | ~1 à 3 k€ | Éventuellement prêt aux pilotes |
| Déplacements / présence sur site | à budgéter par pilote | Indispensable au démarrage |
| Développement et support | **le poste principal** (salaires ou prestataires) | |
| Certification HDS propre (si choisie plus tard) | plusieurs dizaines de k€ (audit, mise en conformité, temps interne) | À éviter au démarrage en s'appuyant sur un infogéreur certifié |

---

## 8. Financements et aides possibles

> Dispositifs **à vérifier** (conditions, montants et calendriers changent régulièrement).

| Dispositif | Pour qui / quoi | Interlocuteur |
|---|---|---|
| **Bourse French Tech**, prêts d'amorçage, aides à l'innovation | Start-up innovantes en phase de création | **Bpifrance** |
| **Concours i-Nov / i-Lab** | Projets innovants (santé numérique possible) | Bpifrance, ministère |
| **French Tech Tremplin** | Entrepreneurs sous-représentés | Mission French Tech |
| **CIR / CII** (crédits d'impôt recherche / innovation), statut **JEI** | Dépenses de R&D et d'innovation | Impôts, avec accompagnement |
| **Incubateurs santé / Silver économie** | Accompagnement, réseau, parfois financement | Incubateurs régionaux, technopoles, accélérateurs santé |
| **Aides régionales à l'innovation** | Variable selon la région | Conseil régional, agence régionale d'innovation |
| **France 2030** (volets santé numérique) | Appels à projets ciblés | Bpifrance, ANS, ministère |
| **Programme ESMS numérique** | **Finance les établissements** (pas l'éditeur) pour s'équiper en DUI interopérable | CNSA, ARS — argument pour les clients si l'outil s'inscrit dans le cadre |
| **Expérimentations « article 51 »** | Innovations organisationnelles en santé avec financement dérogatoire | ARS, ministère — à étudier si projet d'organisation des soins |
| **Prêt d'honneur** | Fonds propres du fondateur | Réseau Entreprendre, Initiative France |

---

## 9. Juridique

### 9.1 Structure

- Société commerciale classique (**SAS** souvent privilégiée pour sa souplesse et l'entrée d'investisseurs) ; faire valider par un expert-comptable/avocat.
- Pacte d'associés si plusieurs fondateurs (répartition, vesting, sortie).

### 9.2 Contrats et documents

| Document | Contenu clé |
|---|---|
| **Contrat de service SaaS / CGV** | Périmètre, niveaux de service (disponibilité, support), prix, durée, résiliation, **réversibilité** (restitution des données), responsabilité |
| **CGU** | Règles d'usage par les soignants (compte nominatif, confidentialité, bon usage) |
| **Contrat de sous-traitance RGPD (art. 28)** | Obligatoire — voir CONFORMITE.md §2.2 |
| **Contrat d'hébergement HDS** | Avec l'hébergeur, clauses réglementaires |
| **Convention de pilote** | Durée, gratuité/tarif, engagements, droit de citer la référence, sortie |
| **Politique de confidentialité / mentions légales** | Site web et application |
| **Note d'information CSE / salariés** | À fournir aux établissements (l'outil trace l'activité) |

### 9.3 Assurances

- **RC professionnelle** (éditeur de logiciel) — vérifier explicitement la couverture du secteur santé.
- **Assurance cyber** (violation de données, interruption de service, frais de notification).

### 9.4 Propriété intellectuelle

- **Code** : s'assurer que la société détient bien les droits (contrats de travail, contrats de prestation avec clause de cession, licences des dépendances open source compatibles avec un usage commercial).
- **Marque** : recherche d'antériorité puis dépôt à l'**INPI** (et éventuellement EUIPO) ; vérifier la disponibilité du nom de domaine.
- **Contenus intégrés — vigilance particulière** :
  - Certaines **échelles d'évaluation sont protégées** : par exemple l'**échelle de Braden** (droits détenus par ses auteurs) et le **MNA®** (marque et droits de Nestlé). Leur **usage commercial dans un logiciel peut nécessiter une autorisation ou une licence** : contacter les ayants droit avant la commercialisation, ou retirer ces échelles de la version vendue.
  - D'autres échelles sont d'usage plus libre (ex. Norton, Algoplus, échelle de Bristol) mais **vérifier systématiquement** les conditions et citer les sources.
  - **Illustrations** (écran de connexion, page de présentation) : générées par IA avec Higgsfield. Avant la commercialisation, vérifier que l'abonnement utilisé autorise l'usage commercial des images générées. Leur origine (outil, date, consignes, retouches) est consignée dans [ILLUSTRATIONS.md](ILLUSTRATIONS.md).
  - **Vidéo de démonstration** : voix off, musique et plans illustrés générés par IA avec Higgsfield (modèles ElevenLabs pour la voix et la musique). Mêmes vérifications avant la commercialisation ; origine détaillée dans [VIDEO.md](VIDEO.md). L'écran de fin affiche l'adresse de la démonstration : à refaire en cas de changement d'adresse.
  - **Protocoles et fiches** : rédiger ses propres contenus ou obtenir l'autorisation ; citer les recommandations officielles (HAS, sociétés savantes) sans les recopier intégralement ; faire relire par un·e IDE/médecin coordonnateur.
- **Données** : les données de soins appartiennent à l'établissement (et concernent les résidents) — ne pas les réutiliser (statistiques, IA) sans base juridique, accord contractuel et anonymisation réelle.

---

## 10. Roadmap produit sur 12 mois

| Période | Version | Contenu principal |
|---|---|---|
| **M0 – M3** | **V1 pilote** | Démo → produit pilote : tournée et plan de soins, transmissions ciblées, suivi (constantes, hydratation, alimentation, élimination), chutes/escarres, planning, messagerie/annonces, protocoles, échelles, audit. **Hébergement HDS**, HTTPS, PostgreSQL, sauvegardes. Documents RGPD. Premier pilote. |
| **M3 – M6** | **V1.x** | Itérations issues du terrain ; **MFA** ; comptes intérimaires temporaires ; restriction par secteur ; export complet résident et réversibilité ; purge paramétrable ; statistiques simples pour IDEC ; pentest. 2–3 pilotes. |
| **M6 – M9** | **V2 interop** | **Connecteurs DUI** (import résidents, export soins/transmissions) avec 1 ou 2 éditeurs prioritaires ; **INS** ; **Pro Santé Connect / e-CPS** ; notifications natives si les notifications de la PWA ne suffisent pas ; amélioration du hors ligne. Premiers contrats payants. |
| **M9 – M12** | **V2.x / V3** | **Mode multi-établissement** (groupes : administration centralisée, comparaison d'indicateurs) ; **statistiques qualité** (chutes, escarres, taux de réalisation, hydratation) utiles pour l'évaluation HAS ; **application native** (iOS/Android) si les retours le justifient (MDM, notifications fiables, lecteurs NFC en chambre) ; **IA d'aide à la rédaction** des transmissions **avec garde-fous**. |

**Déjà livré dans la version de démonstration** (en avance sur cette feuille de route) : notifications push de la PWA (sans donnée de santé par défaut, pendant les postes), check-list « Avant de partir » de fin de poste, agenda des résidents (préparation, jeûne, transport, rappels), suivi des contentions (prescription, surveillance, réévaluation), suivi nutritionnel (pesées, critères HAS 2021), étiquettes QR des chambres, planning dans l'agenda du téléphone, aide intégrée et page de présentation. À valider avec les équipes pendant le pilote.

### Garde-fous pour l'IA d'aide à la rédaction

- Rôle limité à **reformuler/structurer** (ex. en DAR) le texte saisi ou dicté par le soignant ; **jamais** de diagnostic ni de conduite à tenir.
- **Validation humaine obligatoire** avant enregistrement ; la transmission reste signée par le soignant.
- Fournisseur d'IA compatible avec les **exigences HDS / RGPD** (localisation, absence de réutilisation des données pour l'entraînement, contrat de sous-traitance).
- **Analyse « dispositif médical »** préalable (cf. CONFORMITE.md §6).
- Possibilité de **désactiver** la fonction par établissement ; mention claire dans l'interface.
- Évaluation de la qualité (erreurs, hallucinations) sur des exemples fictifs avant toute mise en production.

---

## 11. Risques principaux

| Risque | Probabilité | Impact | Mitigation |
|---|---|---|---|
| Faible adoption par les AS (manque de temps, d'appareils, perçu comme du contrôle) | Moyenne | Élevé | Co-conception avec des AS, ergonomie « 2 touches », formation sur site, communication sur le but (soins, pas surveillance), appareils fournis |
| Double saisie avec le DUI | Élevée | Élevé | Cibler d'abord les établissements sans mobilité ; prioriser l'interopérabilité en V2 |
| Retard ou coût de la conformité HDS | Moyenne | Élevé | Démarrer tôt avec un infogéreur certifié ; budgéter |
| Incident de sécurité / fuite | Faible à moyenne | Très élevé | Mesures CONFORMITE.md, pentest, assurance cyber, procédure d'incident |
| Requalification en dispositif médical | Faible (si positionnement maîtrisé) | Élevé | Positionnement « organisation/traçabilité », formulations relues, avis réglementaire |
| Cycles de vente longs | Élevée | Moyen | Pilotes à courte boucle de décision, références, ciblage d'EHPAD indépendants au départ |
| Wifi insuffisant dans les étages | Élevée | Moyen | Mode hors ligne, audit wifi avant pilote |
| Dépendance à un fondateur unique / compétences | Moyenne | Élevé | Documentation, code testé, recherche d'un associé complémentaire (soignant·e ou commercial·e santé) |

---

## 12. Check-list avant le premier EHPAD pilote

### Produit
- [ ] Démo testée par au moins **5 aides-soignant·e·s** hors pilote, ajustements faits
- [ ] Parcours critiques fiables : connexion, tournée, validation d'un soin, transmission, déclaration de chute, mode hors ligne et resynchronisation
- [ ] Paramétrage de l'établissement prêt : secteurs/unités, horaires des postes, seuils d'alerte validés par l'IDEC/médecin coordonnateur
- [ ] Import des résidents et des comptes (fichier ou saisie assistée) testé
- [ ] Contenus (protocoles, fiches) **relus par un·e IDE** et adaptés aux pratiques de l'établissement
- [ ] Échelles sous licence retirées ou autorisations obtenues
- [ ] Droits d'usage commercial des illustrations et de la vidéo (voix off, musique, plans animés) vérifiés (conditions de l'outil de génération)
- [ ] Comptes et mots de passe de démonstration supprimés de l'instance pilote
- [ ] Procédure dégradée papier remise à l'établissement

### Technique et sécurité
- [ ] **Hébergement HDS** en place (certification vérifiée sur esante.gouv.fr, périmètre couvrant les activités confiées)
- [ ] HTTPS, PostgreSQL managé, chiffrement au repos
- [ ] **Sauvegardes automatiques testées** (restauration réalisée au moins une fois)
- [ ] Supervision et alertes actives
- [ ] Revue de sécurité faite (pentest idéalement avant, au plus tard pendant le pilote)
- [ ] Procédure de gestion d'incident et contacts d'urgence définis

### Juridique et RGPD
- [ ] Convention de pilote signée
- [ ] **Contrat de sous-traitance RGPD (art. 28)** signé
- [ ] Kit AIPD remis au DPO de l'établissement ; AIPD réalisée par l'établissement
- [ ] Note d'information résidents/familles fournie
- [ ] **CSE informé et consulté** ; salariés informés
- [ ] CGU acceptées par chaque utilisateur à la première connexion
- [ ] Assurances RC pro et cyber souscrites

### Terrain
- [ ] Sponsors identifiés : direction + IDEC + **un·e AS référent·e par équipe** (y compris la nuit)
- [ ] **Audit wifi** des étages réalisé
- [ ] Appareils disponibles, configurés (verrouillage, idéalement MDM), chargeurs, supports muraux ou étuis
- [ ] Planning de formation calé sur les **trois postes** (matin, soir, nuit)
- [ ] Mesures « avant » réalisées (temps de transmission, oublis, questionnaire de satisfaction initial)
- [ ] Rituel de suivi : point hebdomadaire avec l'IDEC, canal de remontée des bugs/idées
- [ ] Critères de réussite et de passage à l'échelle **écrits et partagés** avec la direction

---

*Document de travail — à mettre à jour après chaque étape (entretiens, pilote, premiers contrats). Dernière rédaction : décembre 2026.*
