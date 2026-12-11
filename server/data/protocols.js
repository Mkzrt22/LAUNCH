/*
 * Protocoles et fiches pratiques pour aides-soignants en EHPAD.
 *
 * AVERTISSEMENT : ce contenu est INDICATIF. Il s'appuie sur des
 * recommandations générales (HAS, ANESM, SF2H, OMS) mais ne remplace ni les
 * protocoles validés de l'établissement, ni les prescriptions médicales.
 * Il DOIT être relu, adapté et validé par l'IDEC (infirmier(ère)
 * coordinateur(trice)) et le médecin coordonnateur avant toute mise en
 * production. Les fiches sont modifiables dans l'application par les
 * cadres et infirmiers.
 *
 * Format du champ "content" : markdown léger (## / ### titres, listes "- "
 * et "1. ", **gras**, "> " encadré d'alerte, "---" séparateur).
 */

export default [
  {
    slug: 'prevention-escarres',
    title: 'Prévention des escarres',
    category: 'Prévention',
    summary:
      "Repérer les résidents à risque, changer régulièrement les appuis et surveiller la peau pour éviter l'apparition d'escarres.",
    content: `## Pourquoi c'est important

Une escarre est une plaie due à une compression prolongée des tissus entre un plan dur (lit, fauteuil) et un relief osseux. Chez la personne âgée immobile, dénutrie ou incontinente, elle peut apparaître en quelques heures. La prévention est un soin quotidien de toute l'équipe.

## Les zones à surveiller

- Allongé sur le dos : sacrum, talons, coudes, omoplates, arrière de la tête.
- Allongé sur le côté : hanche (trochanter), malléoles, genoux, oreille, épaule.
- Assis au fauteuil : ischions (fesses), sacrum, talons, coudes.
- Sous les dispositifs : lunettes à oxygène (oreilles), sondes, attelles, chaussures trop serrées.

## Repérer le risque

Le risque est évalué à l'entrée puis régulièrement par l'infirmier(ère) à l'aide d'une échelle (Braden ou Norton). L'aide-soignant(e) contribue en signalant :

- une perte de mobilité ou une personne qui ne se repositionne plus seule ;
- une incontinence nouvelle ou majorée ;
- une baisse de l'alimentation ou de l'hydratation ;
- une fièvre, une somnolence, une fin de vie.

## Les gestes de prévention

### 1. Changer les appuis

- Respecter le plan de changement de position prescrit dans le plan de soins (souvent toutes les 2 à 3 heures, à adapter au risque et au support).
- Alterner dos, côté droit, côté gauche. Privilégier le **décubitus latéral à 30°** (calé avec un coussin dans le dos) plutôt qu'à 90° sur la hanche.
- Mettre les talons « dans le vide » avec un coussin sous les mollets.
- Au fauteuil, ne pas dépasser la durée prévue et encourager les soulèvements si la personne le peut.
- Tracer chaque changement de position dans l'application.

### 2. Utiliser les bons supports

- Matelas et coussin de siège adaptés au niveau de risque (mousse haute résilience, air, etc.) : vérifier leur bon fonctionnement (gonflage, alarme).
- Ne pas superposer alèses, draps pliés et protections sous la personne : chaque épaisseur diminue l'efficacité du support.
- Les **bouées et anneaux sont proscrits** : ils créent une zone de compression.

### 3. Protéger la peau

- Peau propre et sèche : changer rapidement une protection souillée, sécher par tamponnement, sans frotter.
- Draps bien tirés, sans plis ni miettes.
- Éviter le cisaillement : lors des transferts, soulever plutôt que tirer ; utiliser le drap de glisse ou le lève-personne.

> **Ne pas masser ni frictionner les zones rougies.** Les massages, frictions, glaçons et séchages au sèche-cheveux sont proscrits : ils aggravent les lésions.

### 4. Nutrition et hydratation

- Encourager l'alimentation et proposer à boire régulièrement.
- Signaler toute baisse des apports : la dénutrition est un facteur de risque majeur.

## Observer et alerter

À chaque soin, observer les points d'appui. Test simple : appuyer quelques secondes avec le doigt sur une rougeur.

- La rougeur **blanchit** puis recolore : surveillance rapprochée et décharge de la zone.
- La rougeur **ne blanchit pas** : c'est une escarre débutante (stade 1). **Alerter l'infirmier(ère) immédiatement** et décharger totalement la zone.

Signaler aussi : phlyctène (bulle), peau chaude ou indurée, zone noirâtre, douleur au point d'appui.

## Transmission

Noter dans l'application : la zone, l'aspect, la taille approximative, l'heure, l'infirmier(ère) prévenu(e), et les mesures prises (décharge, changement de support).

---

Le soin d'une escarre constituée (pansement, détersion) relève de l'infirmier(ère) sur prescription.`,
  },
  {
    slug: 'toilette-au-lit',
    title: 'Toilette au lit et respect de la pudeur',
    category: 'Hygiène & soins',
    summary:
      "Réaliser une toilette complète au lit en sécurité, dans le respect de l'intimité, de l'autonomie et du confort du résident.",
    content: `## Principes

La toilette est un soin d'hygiène, mais aussi un moment de relation, d'observation et de maintien de l'autonomie. Elle se fait **avec** le résident, pas sur lui.

- Respecter les habitudes de vie (horaire, produits, ordre préféré).
- Faire faire tout ce que la personne peut faire elle-même, même si c'est plus long.
- Recueillir le consentement : un refus se respecte, on peut différer et revenir plus tard.

## Préparation

1. Frapper, attendre, entrer, se présenter et expliquer le soin.
2. Fermer la porte, tirer le rideau, mettre si possible un panneau « soin en cours ».
3. Vérifier la température de la pièce, fermer la fenêtre.
4. Préparer tout le matériel avant de commencer : bassine, eau à bonne température (vérifiée au poignet ou au thermomètre), savon doux, gants et serviettes de toilette, linge propre, protection si besoin, sac à linge sale, matériel de soins de bouche, peigne, rasoir.
5. Hygiène des mains (SHA), tablier de protection, gants si contact avec liquides biologiques ou peau lésée.
6. Monter le lit à hauteur de travail, abaisser la barrière du côté où l'on travaille.

## Déroulement

### Respect de la pudeur

- Ne découvrir que la partie du corps que l'on lave, recouvrir aussitôt avec une serviette ou le drap.
- Ne pas laisser la personne nue, même quelques instants.
- Ne pas interrompre le soin pour une conversation entre collègues, ne pas sortir en laissant la porte ouverte.
- Si quelqu'un frappe pendant le soin, demander d'attendre.

### Ordre de la toilette : du plus propre au plus sale

1. Visage : yeux sans savon, de l'angle interne vers l'angle externe, une face du gant par œil.
2. Cou, oreilles, derrière les oreilles.
3. Bras, aisselles, mains (bien sécher entre les doigts).
4. Thorax, sous les seins, abdomen, nombril, plis.
5. Jambes, pieds, entre les orteils.
6. Dos, puis siège.
7. Toilette intime en dernier, avec un gant et une eau propres, d'avant en arrière.

Changer l'eau et les gants de toilette dès qu'ils sont souillés et toujours avant la toilette intime.

### Sécher et protéger

- Sécher par tamponnement, en insistant sur les plis (aine, sous les seins, entre les orteils).
- Appliquer un soin hydratant sur la peau sèche en effleurant, **sans masser les points d'appui**.

### Habillage

- Proposer le choix des vêtements.
- En cas d'hémiplégie : on **habille d'abord le côté atteint** et on **déshabille d'abord le côté valide**.
- Remettre lunettes, appareils auditifs et prothèses dentaires propres.

## Observer pendant la toilette

C'est un moment privilégié pour repérer :

- rougeurs, plaies, hématomes, œdèmes, mycoses dans les plis ;
- douleur à la mobilisation, essoufflement ;
- changement de comportement, confusion ;
- état des ongles, des pieds, de la bouche.

> Tout hématome ou lésion inexpliqué(e) doit être signalé à l'infirmier(ère) et tracé.

## Après le soin

- Lit en position basse, barrières selon prescription, sonnette et objets personnels à portée de main.
- Évacuer le linge sale et les déchets selon les circuits, nettoyer la bassine.
- Hygiène des mains.
- Valider le soin dans l'application et transmettre les observations.`,
  },
  {
    slug: 'hygiene-mains-precautions-standard',
    title: 'Hygiène des mains et précautions standard',
    category: 'Hygiène & soins',
    summary:
      "Les règles de base appliquées à chaque soin, pour chaque résident, afin d'éviter la transmission des infections.",
    content: `## Les précautions standard

Elles s'appliquent **à tous les résidents, pour tous les soins**, quel que soit leur statut infectieux connu. Elles protègent le résident et le soignant.

## Tenue et prérequis

- Avant-bras dégagés (manches courtes).
- Ongles courts, sans vernis, sans faux ongles ni résine.
- **Aucun bijou** aux mains et aux poignets (bagues, alliance, montre, bracelet).
- Cheveux attachés.
- Tenue professionnelle propre, changée chaque jour et dès qu'elle est souillée.

## Hygiène des mains

### Friction hydro-alcoolique (SHA) : la référence

- Sur des mains visiblement propres et sèches.
- Une dose suffisante pour couvrir toute la surface des mains.
- Frotter jusqu'à séchage complet (environ 20 à 30 secondes) : paumes, dos des mains, entre les doigts, pouces, bout des doigts et ongles, poignets.

### Lavage au savon doux

Uniquement :

- si les mains sont visiblement sales ou mouillées par des liquides biologiques ;
- en cas de gale ou d'infection à Clostridioides difficile (selon protocole : lavage au savon puis, après séchage, friction SHA).

Ne pas faire SHA et lavage à la suite sans raison : cela abîme la peau.

### Les 5 moments de l'hygiène des mains (OMS)

1. Avant de toucher un résident.
2. Avant un geste propre ou aseptique.
3. Après un risque d'exposition à un liquide biologique.
4. Après avoir touché un résident.
5. Après avoir touché l'environnement du résident.

## Les gants

- Porter des gants **uniquement** en cas de risque de contact avec du sang, des liquides biologiques, une muqueuse ou une peau lésée, ou si le soignant a des lésions aux mains.
- Une paire de gants = un résident = un soin.
- Changer de gants entre deux soins chez un même résident lorsqu'on passe d'une zone sale à une zone propre.
- Faire une friction SHA **avant de mettre** et **après avoir retiré** les gants.
- Ne jamais circuler dans les couloirs avec des gants.

> Porter des gants en permanence est une fausse sécurité : des gants souillés transportent les germes d'un résident à l'autre.

## Protection de la tenue et du visage

- Tablier plastique à usage unique pour les soins mouillants ou souillants (toilette, change).
- Surblouse à manches longues en cas d'exposition importante (selon protocole).
- Masque chirurgical si le soignant tousse, ou si le résident présente une toux.
- Lunettes de protection en cas de risque de projection.

## Hygiène respiratoire

- Tousser ou éternuer dans un mouchoir à usage unique, le jeter, puis friction SHA.
- Proposer un masque au résident qui tousse lorsqu'il sort de sa chambre.

## Environnement, linge et déchets

- Nettoyer et désinfecter le matériel partagé (chariot, lève-personne, tensiomètre) entre deux résidents.
- Linge sale : ne pas le poser au sol, ne pas le plaquer contre sa tenue, l'évacuer directement dans le sac adapté.
- Excreta (urines, selles) : gestion selon le protocole (lave-bassin, sacs protecteurs), sans rinçage à la douchette qui crée des projections.
- Déchets : respecter les filières (DAOM, DASRI) affichées dans l'établissement.

## Accident d'exposition au sang (AES)

En cas de piqûre, coupure ou projection sur une muqueuse :

1. Ne pas faire saigner. Nettoyer à l'eau et au savon, rincer, puis désinfecter (ou rincer abondamment l'œil au sérum physiologique ou à l'eau).
2. Prévenir immédiatement l'infirmier(ère) et le cadre.
3. Consulter dans l'heure selon la procédure AES affichée (un traitement préventif peut être nécessaire).
4. Déclarer l'accident du travail.`,
  },
  {
    slug: 'prevention-et-conduite-chutes',
    title: 'Chutes : prévention et conduite à tenir',
    category: 'Prévention',
    summary:
      "Réduire le risque de chute au quotidien et savoir réagir face à un résident au sol : ne pas relever dans la précipitation, alerter, surveiller, déclarer.",
    content: `## Les chutes en EHPAD

La chute est fréquente chez la personne âgée et peut avoir des conséquences graves : fracture, traumatisme crânien, station prolongée au sol, peur de retomber et perte d'autonomie. Une grande partie des chutes peut être évitée.

## Prévenir au quotidien

### L'environnement

- Éclairage suffisant, veilleuse la nuit, interrupteur accessible.
- Sol dégagé et sec : signaler les sols mouillés, ranger fils et objets.
- Lit en **position basse** quand le résident est couché, freins serrés.
- Sonnette, lunettes, verre d'eau, déambulateur toujours à portée de main.
- Fauteuils et fauteuils roulants freinés lors des transferts.

### La personne

- Chaussage fermé, à la bonne taille, avec semelle antidérapante (pas de chaussons ouverts ni de chaussettes seules).
- Lunettes propres et appareils auditifs en place.
- Aides techniques adaptées et utilisées (canne, déambulateur) : ne pas les ranger hors de portée.
- **Lever progressif** : faire asseoir au bord du lit quelques instants avant de se mettre debout (risque d'hypotension orthostatique).
- Proposer régulièrement d'aller aux toilettes, notamment avant le coucher et la nuit.
- Encourager la marche et l'activité physique : l'immobilité augmente le risque.
- Signaler une somnolence inhabituelle, un vertige, une confusion, un changement de traitement.

## Conduite à tenir face à un résident au sol

> **Ne pas relever immédiatement.** Un relevage précipité peut aggraver une fracture ou un traumatisme.

1. **Sécuriser** : rester près de la personne, la rassurer, l'appeler par son nom.
2. **Évaluer** sans la bouger : est-elle consciente ? Respire-t-elle normalement ? Se plaint-elle d'une douleur ? Saigne-t-elle ? A-t-elle une déformation d'un membre (jambe raccourcie, pied tourné vers l'extérieur) ?
3. **Alerter l'infirmier(ère)** (ou le 15 en l'absence d'infirmier(ère) et en cas de signe de gravité).
4. **Couvrir** la personne pour éviter le refroidissement, glisser un coussin sous la tête si cela ne provoque aucune douleur.

### Ne pas relever si :

- perte de connaissance, même brève, ou somnolence ;
- douleur, notamment à la hanche, au dos, à la nuque ;
- déformation d'un membre, impossibilité de bouger ;
- saignement important, plaie à la tête ;
- difficulté respiratoire, malaise.

Dans ces cas, laisser la personne au sol, la couvrir, ne pas lui donner à boire ni à manger et attendre l'infirmier(ère) ou les secours.

### Relever, uniquement sans signe de gravité

- Après accord de l'infirmier(ère), relever à deux soignants ou avec un lève-personne, en suivant les techniques apprises en formation (ne jamais tirer sous les bras).
- Si la personne en est capable, la guider pour se relever seule : se mettre sur le côté, à quatre pattes, prendre appui sur une chaise stable.

## Après la chute

- Installer confortablement, vérifier la sonnette.
- Surveiller dans les 24 à 48 heures : douleur, apparition d'un hématome, difficulté à marcher, somnolence, confusion, vomissements, maux de tête. Prévenir l'infirmier(ère) au moindre changement (vigilance particulière si la personne prend un anticoagulant).
- Penser aux conséquences psychologiques : peur de retomber, repli.

## Déclarer la chute

Chaque chute, même sans conséquence, est **déclarée dans l'application** (module Événements) :

- date, heure et lieu ;
- circonstances (ce que faisait la personne, chaussage, éclairage, sol) ;
- témoin ou chute découverte ;
- conséquences constatées ;
- personnes prévenues (infirmier(ère), médecin, famille).

Ces déclarations permettent à l'équipe et au médecin coordonnateur d'analyser les causes et d'adapter la prévention.`,
  },
  {
    slug: 'fausse-route-deglutition',
    title: 'Fausse route et troubles de la déglutition',
    category: 'Alimentation',
    summary:
      "Prévenir les fausses routes lors des repas et des boissons, et connaître les gestes d'urgence en cas d'obstruction des voies aériennes.",
    content: `## Comprendre

Une fausse route survient quand un aliment, une boisson ou de la salive passe dans les voies respiratoires au lieu de l'œsophage. Les troubles de la déglutition sont fréquents chez la personne âgée (maladies neurologiques, AVC, démence, fatigue, prothèse mal adaptée). Ils exposent au risque d'étouffement et de pneumopathie.

## Signes d'alerte à signaler

- Toux pendant ou juste après le repas ou la boisson.
- Voix mouillée ou « gargouillante » après avoir avalé.
- Raclements de gorge répétés, larmoiement, rougeur du visage.
- Aliments gardés longtemps en bouche, repas très long, refus de manger.
- Fièvre ou encombrement bronchique inexpliqués.

Toute suspicion est transmise à l'infirmier(ère), qui fera évaluer la déglutition (médecin, orthophoniste) et adapter les textures.

## Prévenir pendant le repas

### Installation

- Personne **assise bien droite**, au fauteuil ou au lit avec le buste relevé à la verticale, pieds calés.
- **Tête légèrement penchée en avant**, menton vers la poitrine au moment d'avaler.
- Ne jamais faire manger ou boire une personne allongée ou la tête en arrière.
- Le soignant **s'assoit à côté**, à la hauteur de la personne, pour éviter qu'elle lève la tête.

### Pendant le repas

- Environnement calme : télévision éteinte, éviter de parler à la personne pendant qu'elle avale.
- Petites bouchées (cuillère à café), attendre que la bouchée soit avalée avant la suivante.
- Respecter strictement la **texture prescrite** : normale, hachée, mixée, lisse ; eau épaissie ou gélifiée.
- Ne pas mélanger textures solides et liquides dans la même bouchée sauf si la texture le prévoit.
- Vérifier la bouche à la fin du repas (résidus alimentaires).
- Prothèses dentaires propres et bien en place.

### Après le repas

- Garder la position assise au moins 30 minutes.
- Soins de bouche pour éliminer les résidus.

> Une personne qui somnole ou qui est agitée ne doit pas être alimentée : reporter et signaler.

## Conduite à tenir en cas de fausse route

### Obstruction partielle

La personne **tousse, peut parler ou respirer** :

- La laisser tousser, l'encourager, rester avec elle.
- **Ne pas taper dans le dos** et ne pas lui donner à boire.
- Appeler l'infirmier(ère) et surveiller.

### Obstruction totale

La personne **ne peut plus parler, ni tousser, ni respirer**, porte les mains à la gorge, devient bleue :

1. Appeler à l'aide immédiatement (infirmier(ère), collègue, 15).
2. **Jusqu'à 5 claques dans le dos** : se placer sur le côté et légèrement en arrière, pencher la personne en avant en soutenant sa poitrine, frapper vigoureusement entre les omoplates avec le plat de la main.
3. Si inefficace, **jusqu'à 5 compressions abdominales (manœuvre de Heimlich)** : se placer derrière la personne, poing fermé au creux de l'estomac (au-dessus du nombril, sous le sternum), l'autre main par-dessus, tirer fortement vers soi et vers le haut.
4. Alterner 5 claques et 5 compressions jusqu'à désobstruction.

Personne assise au fauteuil : les claques se font en la penchant en avant ; les compressions se font derrière le dossier si possible, sinon l'installer pour pouvoir se placer derrière elle. Chez une personne très corpulente, les compressions se font sur le thorax (milieu du sternum).

### Si la personne perd connaissance

- L'allonger au sol, appeler le 15, débuter la réanimation cardio-pulmonaire (voir fiche Urgence vitale).

### Après une désobstruction

Même si tout semble rentré dans l'ordre, **un avis médical est obligatoire** (risque de lésions ou de pneumopathie d'inhalation). Tracer l'événement dans l'application.`,
  },
  {
    slug: 'hydratation-canicule',
    title: 'Hydratation, déshydratation et canicule',
    category: 'Alimentation',
    summary:
      "Assurer des apports hydriques suffisants tout au long de la journée, repérer les signes de déshydratation et appliquer les mesures en période de forte chaleur.",
    content: `## Pourquoi la personne âgée se déshydrate facilement

- La sensation de soif diminue avec l'âge : la personne ne réclame pas à boire.
- Troubles cognitifs, dépendance pour saisir un verre, troubles de la déglutition.
- Peur d'aller aux toilettes ou de l'incontinence.
- Fièvre, diarrhée, vomissements, forte chaleur, certains médicaments.

La déshydratation peut entraîner confusion, chute, infection urinaire, constipation, insuffisance rénale et décès.

## Les bons réflexes au quotidien

- Les besoins en boisson d'une personne âgée sont d'environ **1 à 1,5 litre par jour** (hors restrictions médicales), à adapter selon la prescription.
- **Proposer à boire régulièrement**, sans attendre la demande : à chaque passage en chambre, au lever, aux repas, aux collations, à chaque activité.
- Verre plein et à portée de main, adapté (verre à encoche, gobelet à anses, paille selon avis).
- Varier les boissons : eau, eau aromatisée, tisanes, jus, potages, laitages, fruits riches en eau.
- Respecter la texture prescrite (eau gélifiée ou épaissie en cas de troubles de la déglutition).
- **Tracer les quantités bues** dans l'application pour les résidents sous surveillance hydrique.

> Certains résidents ont une restriction hydrique prescrite (insuffisance cardiaque par exemple) : toujours vérifier le plan de soins.

## Signes de déshydratation à signaler

- Bouche et langue sèches, lèvres gercées.
- Urines rares, foncées, malodorantes.
- Fatigue, somnolence inhabituelle, confusion, agitation.
- Vertiges, chute, faiblesse.
- Constipation, fièvre.
- Perte de poids rapide.

Le pli cutané est peu fiable chez la personne âgée : ne pas s'y fier seul.

**Alerter l'infirmier(ère)** si un signe apparaît ou si les apports de la journée sont nettement insuffisants (repère : moins d'un litre).

## Période de canicule

L'établissement active son plan (plan bleu) lors des alertes canicule. Rôle de l'aide-soignant(e) :

### Rafraîchir les lieux

- Fermer volets, rideaux et fenêtres pendant la journée ; aérer la nuit et tôt le matin.
- Installer les résidents dans les espaces rafraîchis plusieurs heures par jour.
- Éteindre les appareils qui chauffent inutilement.

### Rafraîchir les personnes

- Vêtements amples, légers, en coton, de couleur claire.
- Brumisation du visage et des bras, linge humide sur la nuque, douche ou toilette tiède.
- Limiter les activités et sorties aux heures chaudes.

### Faire boire et manger

- Augmenter la fréquence des propositions de boisson (fraîches mais pas glacées).
- Proposer des aliments riches en eau : fruits, crudités, yaourts, glaces, soupes froides.
- Éviter l'alcool et les boissons très sucrées en grande quantité.

### Surveiller

- Température corporelle, comportement, diurèse, poids selon consignes.
- Signes de coup de chaleur à signaler **immédiatement** : température élevée, peau chaude et sèche, confusion, malaise, maux de tête, vomissements.

## Transmission

Noter les quantités bues, les refus, les signes observés et les actions menées. La traçabilité permet à l'équipe suivante de poursuivre la surveillance.`,
  },
  {
    slug: 'denutrition',
    title: 'Dénutrition : repérage et prévention',
    category: 'Alimentation',
    summary:
      "La dénutrition est fréquente en EHPAD : surveiller le poids et les ingesta, enrichir l'alimentation et alerter rapidement.",
    content: `## Une urgence silencieuse

La dénutrition touche une part importante des résidents d'EHPAD. Elle favorise les chutes, les infections, les escarres, la fatigue et la perte d'autonomie. Elle s'installe souvent progressivement, sans que personne ne s'en aperçoive.

## Causes fréquentes

- Perte d'appétit, troubles du goût, isolement, dépression.
- Problèmes dentaires, prothèse mal adaptée, douleurs buccales.
- Troubles de la déglutition, textures peu appétissantes.
- Troubles cognitifs : oubli de manger, déambulation (dépense importante).
- Maladie aiguë, infection, douleur, constipation, médicaments.

## Surveillance du poids

- Pesée à l'entrée, puis **au moins une fois par mois**, et plus souvent si risque ou dénutrition connue.
- Toujours dans les mêmes conditions : même balance (étalonnée), même moment de la journée, vêtements légers comparables, si possible après avoir uriné.
- Saisir le poids dans l'application : l'historique et les alertes de perte de poids sont calculés automatiquement.

### Critères de perte de poids à connaître

Selon les recommandations de la HAS pour la personne de 70 ans et plus, une perte de poids :

- d'au moins **5 % en 1 mois**,
- ou d'au moins **10 % en 6 mois**,
- ou d'au moins 10 % par rapport au poids habituel avant la maladie,

est un critère de dénutrition. Le diagnostic est posé par le médecin, mais **l'aide-soignant(e) doit signaler sans attendre** toute perte de poids.

Exemple : une résidente de 60 kg qui pèse 57 kg un mois plus tard a perdu 5 % de son poids.

## Surveillance des apports (ingesta)

- Noter pour chaque repas la part consommée : rien, un quart, la moitié, trois quarts, tout.
- Pour une surveillance précise, la fiche alimentaire sur 3 jours est demandée par l'infirmier(ère) ou le diététicien.
- Noter aussi les collations et les compléments nutritionnels consommés.

## Prévenir et agir

### Rendre le repas agréable

- Installation confortable, ambiance calme, présentation soignée même en texture modifiée.
- Respecter les goûts, les habitudes, les convictions religieuses.
- Laisser le temps de manger, réchauffer le plat si besoin.
- Aider sans faire à la place quand c'est possible.

### Enrichir sans augmenter le volume

Selon le protocole de l'établissement et en lien avec la cuisine :

- poudre de lait, fromage râpé, crème, beurre, œuf dans les potages, purées et laitages ;
- fractionner : collations le matin, au goûter et en soirée ;
- **limiter le jeûne nocturne** (repère : moins de 12 heures entre le dîner et le petit-déjeuner), proposer une collation la nuit si la personne est réveillée.

### Compléments nutritionnels oraux

Les compléments sont **prescrits** par le médecin. Les servir à la bonne température, de préférence à distance des repas ou selon la prescription, et noter la quantité prise.

> Une personne qui mange moins de la moitié de ses repas pendant plusieurs jours doit être signalée à l'infirmier(ère).

## Transmission

Tracer : poids, quantités consommées, refus et motifs (douleur, fatigue, goût), difficultés de mastication ou de déglutition, état bucco-dentaire.`,
  },
  {
    slug: 'aide-au-repas',
    title: 'Aide au repas',
    category: 'Alimentation',
    summary:
      "Accompagner le résident pendant le repas en sécurité, en préservant son autonomie, son plaisir et sa dignité.",
    content: `## Le repas, un moment essentiel

Le repas répond à un besoin vital, mais c'est aussi un moment de plaisir, de repère dans la journée et de lien social. L'aide au repas demande du temps et de l'attention.

## Avant le repas

1. Proposer d'aller aux toilettes et de se laver les mains (ou lingette).
2. Installer la personne **assise, bien droite**, au plus près de la table, pieds au sol ou calés.
3. Mettre en place lunettes, appareils auditifs et **prothèses dentaires** propres.
4. Protéger les vêtements avec une serviette si la personne l'accepte (éviter les bavoirs infantilisants).
5. Vérifier la **texture et le régime prescrits** sur le plan de soins (mixé, haché, sans sel, diabétique, sans porc, allergies...).
6. Hygiène des mains du soignant.

## Pendant le repas

### Favoriser l'autonomie

- Couper la viande, ouvrir les emballages, beurrer le pain uniquement si nécessaire.
- Proposer des aides techniques prescrites ou conseillées par l'ergothérapeute : couverts à gros manche, assiette à rebord, verre à encoche, set antidérapant.
- Guider la main de la personne plutôt que de faire à sa place.
- Stimuler verbalement : rappeler le plat, encourager.

### Si la personne a besoin d'une aide totale

- **S'asseoir à côté d'elle, à sa hauteur**, jamais debout au-dessus d'elle.
- Présenter le menu, nommer chaque plat, faire sentir et goûter.
- Petites bouchées, à la cuillère à café, en attendant la déglutition complète.
- Respecter son rythme, ne pas presser, ne pas enchaîner les bouchées.
- Proposer à boire régulièrement pendant le repas (texture adaptée).
- Ne pas mélanger tous les plats dans la même assiette.
- Essuyer la bouche délicatement, avec respect.

### Communication et respect

- Parler à la personne, pas au-dessus d'elle avec un collègue.
- Éviter de faire manger deux personnes en même temps.
- Respecter les goûts et les refus : proposer une alternative, ne jamais forcer.
- Ne pas commenter négativement ce que la personne mange.

> Si la personne tousse, s'étouffe, a une voix mouillée ou somnole, interrompre le repas et appliquer la fiche Fausse route.

## Après le repas

- Garder la position assise au moins 30 minutes.
- Soins de bouche et entretien des prothèses.
- Raccompagner ou installer confortablement, sonnette à portée.

## Tracer

Saisir dans l'application la part consommée de chaque plat et les boissons, ainsi que les difficultés observées : refus, fatigue, difficulté à mâcher, douleur dentaire, toux. Ces informations sont essentielles pour repérer une dénutrition ou des troubles de la déglutition.`,
  },
  {
    slug: 'douleur-reperage',
    title: 'Repérer et transmettre la douleur',
    category: 'Hygiène & soins',
    summary:
      "La douleur est souvent sous-estimée chez la personne âgée. L'aide-soignant(e) joue un rôle clé pour la repérer, l'évaluer avec des outils adaptés et la transmettre.",
    content: `## Une douleur souvent silencieuse

Beaucoup de personnes âgées n'expriment pas leur douleur : elles pensent que c'est normal avec l'âge, ne veulent pas déranger, ou ne peuvent plus communiquer (démence, aphasie). Une douleur non traitée entraîne repli, agitation, refus de soins, troubles du sommeil, perte d'appétit et chutes.

## Signes qui doivent faire penser à une douleur

- Plaintes, gémissements, cris, notamment lors de la mobilisation ou des soins.
- Visage crispé, grimaces, front plissé, mâchoires serrées, regard inquiet.
- Position antalgique, protection d'une zone, refus de bouger.
- Agitation, agressivité, ou au contraire repli et prostration inhabituels.
- Refus de manger, de se lever, de participer aux activités.
- Troubles du sommeil.

## Évaluer avec un outil

L'évaluation se fait avec les outils validés de l'établissement, disponibles dans le module Évaluations :

### La personne peut communiquer

- **Échelle numérique** : « Sur une échelle de 0 à 10, 0 pas de douleur et 10 la pire douleur imaginable, combien avez-vous mal ? »
- **Échelle verbale simple** : absente, faible, modérée, intense, extrêmement intense.
- Demander aussi : où, depuis quand, à quel moment (au repos, à la mobilisation).

### La personne ne peut pas communiquer : Algoplus

L'échelle Algoplus est adaptée à la douleur aiguë chez la personne âgée non communicante. On observe 5 items, chacun coté 0 (non) ou 1 (oui) :

1. **Visage** : froncement des sourcils, grimaces, crispation, mâchoires serrées, visage figé.
2. **Regard** : regard inattentif, fixe, lointain ou suppliant, pleurs, yeux fermés.
3. **Plaintes** : « Aïe », « J'ai mal », gémissements, cris.
4. **Corps** : retrait ou protection d'une zone, refus de mobilisation, attitudes figées.
5. **Comportements** : agitation ou agressivité, agrippement.

> Un score **supérieur ou égal à 2 sur 5** permet de suspecter une douleur : prévenir l'infirmier(ère).

L'évaluation est répétée après la mise en place d'un traitement pour vérifier son efficacité.

## Rôle de l'aide-soignant(e)

- Observer à chaque soin, en particulier lors de la toilette et des transferts.
- Évaluer avec l'outil adapté si formé(e), et saisir le score dans l'application.
- **Transmettre sans délai à l'infirmier(ère)** : la prescription et l'administration des antalgiques relèvent de l'infirmier(ère) et du médecin.
- Adapter ses gestes : mobiliser doucement, prévenir avant de toucher, installer confortablement, proposer des coussins de positionnement.
- Laisser le temps à un traitement d'agir avant un soin douloureux (en lien avec l'infirmier(ère) qui peut anticiper).

## Mesures de confort non médicamenteuses

- Installation et positionnement soigneux.
- Environnement calme, lumière douce.
- Présence, paroles rassurantes, toucher doux si la personne l'accepte.
- Distraction : musique, conversation, activité appréciée.

## Transmission

Préciser : la localisation, l'intensité (score et échelle utilisée), le moment (repos, soin, mobilisation), les signes observés, l'infirmier(ère) prévenu(e) et le résultat après les actions mises en place.`,
  },
  {
    slug: 'alzheimer-communication',
    title: 'Communiquer avec une personne atteinte de la maladie d\'Alzheimer',
    category: 'Troubles cognitifs',
    summary:
      "Adapter sa communication et répondre aux troubles du comportement par une approche bienveillante et non médicamenteuse.",
    content: `## Comprendre la maladie

La maladie d'Alzheimer et les maladies apparentées altèrent la mémoire, le langage, l'orientation, le jugement et la reconnaissance. La personne garde pourtant ses émotions, sa sensibilité, sa mémoire ancienne et souvent la capacité à percevoir le ton, les gestes et l'attitude du soignant.

> Les troubles du comportement ne sont pas des caprices : ils sont souvent l'expression d'un besoin, d'une peur ou d'une douleur que la personne ne peut pas dire.

## Les bases de la communication

### Avant de parler

- Se présenter à chaque fois : « Bonjour madame Martin, je suis Sophie, l'aide-soignante. »
- Se placer **face à la personne, à hauteur de ses yeux**, dans son champ de vision ; ne pas arriver par derrière.
- Capter le regard, sourire, attendre son attention.
- Réduire les bruits : télévision, radio, conversations.

### En parlant

- Phrases **courtes et simples**, une seule idée et **une seule consigne à la fois**.
- Voix calme, débit lent, ton chaleureux ; ne pas crier ni infantiliser.
- Questions fermées ou choix limités : « Voulez-vous le pull bleu ou le rouge ? »
- Laisser du temps pour répondre, reformuler avec les mêmes mots si besoin.
- Accompagner les mots de gestes : montrer l'objet, mimer l'action.
- Appeler la personne par son nom, la vouvoyer (sauf souhait exprimé et inscrit au projet de vie).

### Ce qu'il faut éviter

- Contredire, argumenter ou mettre en échec : « Vous ne vous rappelez pas ? Je vous l'ai déjà dit ! »
- Corriger systématiquement les erreurs de date ou de lieu.
- Parler de la personne devant elle comme si elle n'était pas là.
- Les gestes brusques et la précipitation.

## Valider les émotions

Quand une personne réclame sa mère ou veut « rentrer chez elle pour faire à manger aux enfants », ne pas la ramener brutalement à la réalité. Accueillir l'émotion : « Vous pensez à votre maman. Parlez-moi d'elle. » Cette approche (validation) apaise souvent plus qu'une explication.

## Répondre aux troubles du comportement

### Rechercher une cause

Avant tout, se demander : la personne a-t-elle mal ? Faim, soif ? Envie d'aller aux toilettes ? Est-elle constipée ? Fatiguée ? A-t-elle trop chaud ou froid ? Le bruit ou l'agitation autour d'elle la perturbent-ils ? Un changement récent (soignant, chambre, traitement) a-t-il eu lieu ?

### Opposition ou refus de soins

- Ne pas insister ni forcer : **différer le soin** et revenir un peu plus tard.
- Proposer qu'un(e) autre collègue essaie.
- Simplifier le soin, expliquer chaque geste, laisser faire ce que la personne peut faire.

### Agitation et déambulation

- Déambuler peut répondre à un besoin : laisser marcher dans un espace sécurisé.
- Proposer une activité qui a du sens pour la personne (plier du linge, regarder un album photo, musique).
- Être vigilant en fin de journée : l'agitation augmente souvent à cette période.

### Agressivité

- Garder son calme, ne pas répondre à l'agressivité, ne pas se sentir visé(e) personnellement.
- Se mettre en sécurité, garder une distance, ne pas bloquer la personne.
- Utiliser la diversion, changer de sujet ou de lieu.
- Passer le relais à un(e) collègue si besoin.

## Transmettre précisément

Décrire objectivement ce qui s'est passé :

- **Avant** : le contexte, le moment, ce qui a pu déclencher.
- **Pendant** : le comportement observé, factuellement (ne pas écrire seulement « agressif »).
- **Après** : ce qui a apaisé ou non.

Ces observations permettent à l'équipe d'identifier ce qui fonctionne et de construire des réponses communes inscrites dans le projet de soins.`,
  },
  {
    slug: 'contention',
    title: 'Contention physique : cadre et surveillance',
    category: 'Prévention',
    summary:
      "La contention est une mesure d'exception, uniquement sur prescription médicale, avec une surveillance rigoureuse et une réévaluation régulière.",
    content: `## Définition

La contention physique passive regroupe tous les moyens qui limitent les mouvements d'une personne et qu'elle ne peut pas retirer elle-même : ceinture pelvienne ou abdominale au fauteuil, sangles, gilet, **barrières de lit**, tablette fixée au fauteuil, fauteuil basculé empêchant de se lever.

> Les barrières de lit relevées sont une contention. Elles nécessitent elles aussi une prescription.

## Un cadre strict

- La contention est une **mesure d'exception**, utilisée uniquement quand les alternatives ont échoué et pour la sécurité de la personne.
- Elle nécessite une **prescription médicale** écrite, motivée, précisant le type de matériel, les moments et la durée.
- Elle est **réévaluée régulièrement** par le médecin et l'équipe ; elle n'est jamais définitive.
- Le résident (dans la mesure du possible) et ses proches ou sa personne de confiance sont **informés** et leur avis recherché.
- Elle est inscrite dans le dossier et le plan de soins.

**Un(e) aide-soignant(e) ne met jamais en place une contention de sa propre initiative**, même « pour la nuit » ou « juste le temps du repas ».

## Risques de la contention

- Escarres, perte musculaire, perte de la marche, incontinence.
- Agitation, angoisse, sentiment d'humiliation, repli.
- Chutes plus graves (enjamber une barrière), strangulation ou asphyxie avec un matériel inadapté ou mal posé.

## Privilégier les alternatives

- Lit en position très basse, tapis au sol au pied du lit.
- Détecteurs de sortie de lit, veilleuse, sonnette accessible.
- Accompagnement aux toilettes régulier, réponse rapide aux besoins.
- Activités et accompagnement de la déambulation.
- Réévaluation de la douleur et des traitements.

## Mise en place

- Utiliser **uniquement du matériel homologué**, adapté à la morphologie, en bon état ; jamais de draps, liens, ceintures de fortune.
- Respecter la notice : serrage (pouvoir glisser une main), position, fixation sur la partie fixe du lit ou du fauteuil.
- Expliquer à la personne ce que l'on fait et pourquoi.
- Sonnette toujours à portée de main.

## Surveillance

Selon la prescription et le protocole de l'établissement, surveiller et tracer régulièrement :

- le **confort** et la position, l'absence de glissement ;
- l'**état cutané** sous et autour de la contention ;
- la **circulation** (couleur, chaleur des extrémités) ;
- l'hydratation, l'alimentation, l'élimination (proposer les toilettes) ;
- l'**état psychique** : angoisse, agitation, cris.

Des **temps de libération** et de mobilisation sont programmés dans la journée (marche, changement de position, accompagnement aux toilettes).

## Transmission

Tracer dans l'application : l'heure de mise en place et de retrait, les surveillances réalisées, les réactions de la personne et tout incident. Signaler à l'infirmier(ère) toute anomalie ou tout besoin de réévaluation.`,
  },
  {
    slug: 'soins-de-bouche-protheses',
    title: 'Soins de bouche et prothèses dentaires',
    category: 'Hygiène & soins',
    summary:
      "Une bonne hygiène bucco-dentaire prévient douleurs, infections, dénutrition et pneumopathies. Entretien quotidien des dents et des prothèses.",
    content: `## Pourquoi c'est important

Une mauvaise hygiène buccale entraîne caries, douleurs, infections, mauvaise haleine, difficultés à manger et favorise les pneumopathies par inhalation. Une prothèse mal entretenue ou mal adaptée blesse et peut faire refuser les repas.

## Fréquence

- Brossage des dents et/ou nettoyage des prothèses **au moins matin et soir**, idéalement après chaque repas.
- Soins de bouche plus fréquents chez la personne qui ne s'alimente pas, qui respire par la bouche, sous oxygène ou en fin de vie.

## Dents naturelles

1. Installer la personne assise ou le buste relevé, tête légèrement penchée en avant.
2. Friction SHA, gants.
3. Brosse à dents souple et dentifrice fluoré (petite quantité).
4. Brosser toutes les faces, de la gencive vers la dent, sans oublier la langue délicatement.
5. Faire rincer ou essuyer avec une compresse humide si la personne ne peut pas cracher.
6. Encourager la personne à le faire elle-même autant que possible.

## Prothèses dentaires

### Retrait et nettoyage

1. Retirer la prothèse (celle du haut en premier), avec une compresse pour une bonne prise.
2. Nettoyer **au-dessus d'un lavabo rempli d'eau** ou d'une serviette pliée, pour éviter la casse en cas de chute.
3. Brosser toutes les faces avec une **brosse dédiée** et du savon doux ou un produit adapté (éviter les dentifrices abrasifs qui rayent la résine).
4. Rincer abondamment à l'eau froide ou tiède (jamais d'eau chaude qui déforme la prothèse).
5. Nettoyer la bouche (gencives, palais, langue) pendant que la prothèse est retirée.

### Conservation

- Selon le protocole de l'établissement : la nuit, la prothèse propre est généralement conservée **au sec dans une boîte ventilée identifiée** au nom du résident, ou dans la solution prévue.
- La boîte est nettoyée régulièrement.
- **Ne jamais envelopper une prothèse dans une serviette en papier** : c'est la première cause de perte (jetée avec le plateau).

> Chaque prothèse et chaque boîte doivent être identifiées au nom du résident. Une prothèse perdue est difficile et coûteuse à refaire.

## Observer et signaler

Signaler à l'infirmier(ère) :

- plaie, rougeur, ulcération, saignement des gencives ;
- dépôts blancs (mycose), langue très chargée ou sèche ;
- dent cassée, mobile, douloureuse ;
- prothèse cassée, qui blesse ou qui ne tient plus ;
- mauvaise haleine persistante, refus de manger.

Un bain de bouche ou un traitement local ne sont utilisés que **sur prescription**.

## Personne en fin de vie ou non communicante

- Soins de bouche doux et fréquents avec compresses ou bâtonnets humidifiés selon le protocole.
- Tête tournée sur le côté pour éviter l'inhalation de liquide.
- Humidifier les lèvres, appliquer un baume pour éviter les gerçures.
- Respecter les refus : ne jamais forcer l'ouverture de la bouche.

## Traçabilité

Valider le soin dans l'application et noter toute anomalie observée.`,
  },
  {
    slug: 'incontinence-change',
    title: 'Incontinence, change et prévention des dermites',
    category: 'Hygiène & soins',
    summary:
      "Préserver la continence autant que possible, choisir et changer la protection de façon adaptée, et protéger la peau.",
    content: `## Préserver la continence avant tout

L'incontinence n'est pas une fatalité liée à l'âge. Beaucoup de résidents peuvent garder une continence avec un accompagnement adapté.

- **Proposer les toilettes régulièrement**, à heures fixes et selon les habitudes (au lever, après les repas, avant le coucher).
- Répondre rapidement aux sonnettes et aux demandes.
- Faciliter l'accès : chemin dégagé et éclairé, rehausseur, barres d'appui, chaise percée ou urinal à proximité la nuit.
- Vêtements faciles à retirer.
- Encourager une hydratation suffisante (moins boire augmente les infections et la constipation).

> Ne pas mettre une protection « par précaution » à une personne continente : cela fait perdre la continence et la dignité.

## Choisir la protection

- Le type, la taille et le niveau d'absorption sont définis lors d'une évaluation (par l'infirmier(ère) ou le référent continence) et inscrits au plan de soins.
- Une protection trop grande fuit, une protection trop petite blesse.
- **Ne jamais superposer deux protections** : cela n'augmente pas l'absorption, provoque macération, fuites et lésions.
- Utiliser l'indicateur d'humidité s'il existe.

## Réaliser le change

1. Frapper, se présenter, expliquer, fermer la porte et le rideau.
2. Friction SHA, tablier de protection, gants.
3. Préparer le matériel : protection, nécessaire de toilette, sac à déchets.
4. Retirer la protection d'avant en arrière en observant les urines et les selles.
5. Toilette intime **d'avant en arrière** avec un savon doux, rincer, puis **sécher par tamponnement** sans frotter, en insistant sur les plis.
6. Retirer les gants, friction SHA, nouvelle paire si nécessaire.
7. Mettre en place la nouvelle protection, bien centrée, sans plis, avec les élastiques des cuisses bien positionnés dans le pli de l'aine.
8. Réinstaller confortablement, sonnette à portée, friction SHA.

Changer la protection **dès qu'elle est souillée par des selles**, et selon le rythme prévu pour les urines.

## Protéger la peau

L'humidité et le contact prolongé avec les urines et les selles provoquent une **dermite associée à l'incontinence** : rougeur, peau irritée, suintante, douloureuse.

- Toilette douce, produits adaptés, pas d'eau de Cologne ni d'antiseptique.
- Une crème ou un film barrière peut être utilisé selon le protocole ou la prescription, en couche fine.
- Ne pas masser les zones rouges.

Différence à connaître : la dermite touche les zones en contact avec les urines et les selles (plis, fesses) ; l'escarre se situe sur un point d'appui osseux. Dans le doute, **montrer à l'infirmier(ère)**.

## Observer et tracer

- Selles : fréquence, consistance (échelle de Bristol dans l'application), couleur, présence de sang.
- Urines : quantité estimée, couleur, odeur forte, douleur ou brûlure.
- Constipation : signaler l'absence de selles selon le seuil défini (souvent 3 jours).
- Toute rougeur ou lésion cutanée.

Ces informations sont saisies dans le module Suivi de l'application.`,
  },
  {
    slug: 'fin-de-vie-soins-confort',
    title: 'Accompagnement de fin de vie et soins de confort',
    category: 'Fin de vie',
    summary:
      "Accompagner le résident en fin de vie et ses proches : priorité au confort, au soulagement, à la présence et au respect des volontés.",
    content: `## Les principes

En fin de vie, l'objectif n'est plus de guérir mais de **soulager et d'accompagner**. Les soins palliatifs visent le confort physique, psychologique, social et spirituel de la personne et le soutien de ses proches. La loi encadre les droits du patient en fin de vie (refus de l'obstination déraisonnable, directives anticipées, personne de confiance, soulagement de la souffrance).

## Connaître les volontés de la personne

- **Directives anticipées** et **personne de confiance** : savoir si elles existent et où elles sont consignées (l'information figure dans la fiche du résident).
- Habitudes, souhaits, convictions religieuses ou spirituelles, personnes qu'elle souhaite voir.
- Les décisions médicales (limitation des traitements, sédation) sont prises par le médecin, après une procédure collégiale le cas échéant, et doivent être connues de l'équipe.

## Les soins de confort

### Soins de bouche

La bouche sèche est l'un des inconforts les plus fréquents :

- soins de bouche doux et fréquents, humidification avec des compresses ou bâtonnets humides ;
- baume sur les lèvres ;
- petites quantités d'eau, d'eau gélifiée ou de glace pilée si la personne peut avaler et selon l'avis infirmier.

### Hygiène et peau

- Toilette adaptée à l'état et aux souhaits de la personne : elle peut être allégée, fractionnée ou décalée ; le confort prime.
- Changements de position pour le confort plutôt qu'à horaire strict : trouver la position où la personne est apaisée.
- Matelas adapté, coussins de positionnement, draps sans plis.

### Alimentation et hydratation

- Ne jamais forcer à manger ou à boire : proposer des aliments **plaisir**, en petites quantités.
- Les décisions concernant l'hydratation ou l'alimentation artificielles relèvent de l'équipe médicale.

### Surveiller et signaler à l'infirmier(ère)

- Douleur (avec les échelles adaptées), agitation, angoisse.
- Respiration difficile, encombrement (râles), pauses respiratoires.
- Fièvre, sueurs, nausées, vomissements.
- Rétention urinaire, constipation.

## La présence et la relation

- Entrer avec douceur, se présenter, parler à la personne même si elle semble ne pas répondre : l'audition est souvent conservée.
- Toucher doux si la personne l'accepte, tenir la main.
- Ambiance apaisée : lumière douce, musique appréciée, objets familiers.
- Respecter les moments de silence.

## Accompagner les proches

- Accueillir, être disponible, écouter.
- Informer sur ce que l'on fait pour le confort ; orienter vers l'infirmier(ère) ou le médecin pour les informations médicales.
- Faciliter leur présence, y compris la nuit selon l'organisation de l'établissement.
- Proposer de participer à certains soins s'ils le souhaitent (soins de bouche, hydratation des lèvres).

> Ne pas hésiter à faire appel à l'équipe mobile de soins palliatifs ou à l'HAD selon l'organisation de l'établissement : ils soutiennent aussi les équipes.

## Prendre soin de soi et de l'équipe

Accompagner la fin de vie est éprouvant. Il est normal d'être touché(e). En parler en équipe, avec le cadre ou le psychologue, participer aux temps de reprise après un décès.

## Transmission

Tracer les soins de confort réalisés, les signes d'inconfort observés, les réactions de la personne, la présence des proches et leurs questions.`,
  },
  {
    slug: 'epidemie-isolement',
    title: 'Épidémies : gastro-entérite, grippe, COVID, gale',
    category: 'Prévention',
    summary:
      "Reconnaître une situation épidémique, appliquer les précautions complémentaires adaptées et limiter la propagation dans l'établissement.",
    content: `## Les bons réflexes

En collectivité, une infection se propage très vite. L'aide-soignant(e) est souvent le premier à repérer des symptômes. Signaler rapidement permet de mettre en place les mesures à temps.

**Signaler à l'infirmier(ère)** sans attendre : fièvre, toux, diarrhée, vomissements, démangeaisons, éruption, chez un résident ou plusieurs.

Le signalement aux autorités sanitaires (ARS) est assuré par la direction, l'IDEC ou le médecin coordonnateur selon des critères définis (repère national pour les infections respiratoires aiguës et les gastro-entérites : au moins 5 cas en 4 jours chez les résidents).

## Toujours : précautions standard

Hygiène des mains, port des gants et tabliers selon les situations, gestion des excreta, entretien de l'environnement (voir fiche Hygiène des mains et précautions standard). Les précautions ci-dessous s'y **ajoutent**.

## Gastro-entérite aiguë

Transmission par contact (mains, surfaces, selles, vomissements).

- **Précautions complémentaires contact** : signalétique sur la porte, tablier ou surblouse et gants pour les soins.
- Hygiène des mains : friction SHA ; lavage préalable au savon si les mains sont souillées et selon le protocole (notamment si Clostridioides difficile est suspecté).
- Matériel dédié dans la chambre (thermomètre, tensiomètre).
- Repas en chambre pendant la phase aiguë selon les consignes.
- Nettoyage et désinfection renforcés des surfaces et des sanitaires, avec le produit désigné par le protocole (souvent eau de Javel).
- Surveiller l'hydratation, proposer à boire très régulièrement, tracer les selles et vomissements.

## Grippe et COVID-19 (infections respiratoires)

Transmission par gouttelettes et aérosols, et par les mains.

- **Précautions complémentaires gouttelettes** : masque chirurgical pour le soignant dès l'entrée dans la chambre, masque FFP2 selon le protocole pour certains soins.
- Masque pour le résident lorsqu'il sort de sa chambre, s'il le tolère.
- Aérer régulièrement la chambre.
- Limiter les déplacements et regrouper les soins.
- Surveiller température, saturation en oxygène, fréquence respiratoire, hydratation et alimentation, selon les consignes infirmières.

> La vaccination des résidents et des professionnels contre la grippe et le COVID-19 est la meilleure protection collective.

## Gale

Transmission par contact cutané direct prolongé et par le linge.

- **Précautions complémentaires contact** renforcées : surblouse à manches longues, gants pour tout contact cutané.
- **Lavage des mains au savon** : la solution hydro-alcoolique est inefficace sur le parasite de la gale.
- Linge et literie : lavage à 60 °C minimum, ou mise en sac fermé et traitement selon le protocole.
- Le traitement est prescrit par le médecin et réalisé pour le résident et les personnes contacts **en même temps**, selon le planning défini.
- Matériel dédié, nettoyage de l'environnement selon le protocole.

## Organisation pendant une épidémie

- Respecter la signalétique et l'organisation définie : soins des résidents non malades avant ceux des résidents malades quand c'est possible.
- Linge sale et déchets évacués dans les circuits prévus, sacs fermés dans la chambre.
- Informer les familles et les visiteurs des mesures (hygiène des mains, masque) selon les consignes de la direction.
- Le soignant malade le signale à son encadrement : il ne doit pas venir travailler contagieux sans avis.
- Maintenir le lien et la stimulation pour les résidents en chambre (visites courtes, appels, activités individuelles).

## Traçabilité

Tracer les symptômes, les mesures mises en place et leur levée. Le tableau de bord de l'application permet à l'IDEC de suivre le nombre de cas.`,
  },
  {
    slug: 'transmissions-ciblees-dar',
    title: 'Bien rédiger ses transmissions ciblées (DAR)',
    category: 'Organisation',
    summary:
      "Les transmissions assurent la continuité des soins. La méthode des transmissions ciblées DAR permet d'écrire des informations claires, factuelles et utiles.",
    content: `## Pourquoi transmettre

Les transmissions permettent à toute l'équipe (jour, nuit, infirmier(ère)s, médecins) de connaître l'état de chaque résident et d'assurer la **continuité et la sécurité des soins**. Elles sont aussi une trace écrite du travail réalisé : ce qui n'est pas écrit est considéré comme non fait.

## La méthode des transmissions ciblées

Une transmission ciblée s'organise autour d'une **cible** et de trois rubriques : Données, Actions, Résultats.

### La cible

C'est le sujet de la transmission, en quelques mots : un problème, un comportement, un événement, un changement.

Exemples : douleur, chute, refus de soin, anxiété, constipation, alimentation, sommeil, plaie, retour d'hospitalisation.

### D comme Données

Ce que l'on a observé ou ce que la personne a dit, de façon **objective**.

- Faits observés : « Visage crispé, gémit lors de la mobilisation de la jambe droite. »
- Paroles rapportées entre guillemets : « J'ai mal au genou depuis ce matin. »
- Mesures : température, poids, quantité bue, score de douleur.

### A comme Actions

Ce qui a été fait : soin réalisé, personne prévenue, mesure mise en place.

- « Installée au lit avec un coussin sous le genou. IDE prévenue à 10h15. »

### R comme Résultats

L'effet des actions, l'évolution, souvent constatée plus tard (par soi-même ou l'équipe suivante).

- « À 11h, dit être soulagée, score de douleur passé de 6 à 2. »

> Si le résultat n'est pas encore connu, laisser la rubrique ouverte : l'équipe suivante la complétera.

## Les règles d'une bonne transmission

- **Factuelle** : décrire ce que l'on voit, pas ce que l'on pense.
- **Précise** : heure, quantité, localisation, durée.
- **Concise** : aller à l'essentiel, une cible par sujet.
- **Pertinente** : ne transmettre que ce qui est utile à la prise en charge (changement, problème, événement).
- **Sans jugement** : éviter les termes comme « pénible », « capricieux », « agressif », « de mauvaise volonté ». Décrire plutôt le comportement.
- **Sans abréviation ambiguë**.
- **Identifiée** : l'application enregistre automatiquement l'auteur, la date et l'heure.

### Exemples à éviter et à préférer

À éviter : « Mme D. a été agressive ce matin. »

À préférer : « Lors de la toilette à 8h, Mme D. a repoussé la soignante et crié Laissez-moi. Soin interrompu, reproposé à 9h30 par une autre soignante : accepté, toilette réalisée au lavabo. »

À éviter : « Mange mal. »

À préférer : « A mangé un quart du déjeuner, refuse la viande, dit avoir mal aux dents. IDE informée. »

## Niveau d'importance

Dans l'application, choisir le bon niveau :

- **Normal** : information de suivi.
- **Important** : à lire impérativement par l'équipe suivante.
- **Urgent** : nécessite une action rapide (prévenir aussi l'infirmier(ère) oralement).

## Transmissions orales

Les transmissions écrites ne remplacent pas le temps de relève oral entre équipes, qui permet d'échanger et de poser des questions. **Lire les transmissions** non lues au début de chaque poste.

## Confidentialité

Les informations sont couvertes par le secret professionnel et partagées uniquement entre professionnels participant à la prise en charge. Ne jamais les communiquer à des tiers, ni les commenter dans les espaces publics ou sur les réseaux sociaux.`,
  },
  {
    slug: 'bientraitance-maltraitance',
    title: 'Bientraitance et repérage de la maltraitance',
    category: 'Organisation',
    summary:
      "Adopter au quotidien une posture bientraitante, savoir repérer les situations de maltraitance et connaître l'obligation de signalement.",
    content: `## La bientraitance au quotidien

La bientraitance est une culture et une manière d'être, faites de respect, d'écoute et d'attention à la personne, à ses choix et à son rythme. Elle se construit en équipe, dans les gestes du quotidien.

### Gestes simples

- Frapper et attendre avant d'entrer, se présenter.
- Vouvoyer et appeler la personne par son nom (le tutoiement ou un surnom uniquement à sa demande).
- Expliquer chaque soin, demander l'accord, respecter un refus.
- Respecter l'intimité : porte fermée, corps couvert pendant les soins.
- Respecter le rythme : heure de lever, de coucher, de toilette, temps du repas.
- Laisser faire seul(e) ce que la personne peut faire.
- Proposer des choix : vêtements, activités, boissons.
- Parler **à** la personne et non **devant** elle de sujets qui ne la concernent pas.
- Répondre rapidement aux sonnettes.
- Respecter les objets personnels, le courrier, les visites.

## La maltraitance

La loi définit la maltraitance comme un geste, une parole, une action ou un défaut d'action qui compromet ou porte atteinte au développement, aux droits, aux besoins fondamentaux ou à la santé d'une personne en situation de vulnérabilité. Elle peut être ponctuelle ou durable, intentionnelle ou non, individuelle ou liée à l'organisation (institutionnelle).

### Les différentes formes

- **Physique** : coups, bousculades, gestes brusques, contention abusive.
- **Psychologique** : insultes, moqueries, menaces, chantage, infantilisation, humiliation, isolement.
- **Négligences** : protection non changée, sonnette ignorée, repas non aidé, manque d'hydratation, soins oubliés.
- **Matérielle et financière** : vol, détournement d'argent, pressions sur les dons ou héritages.
- **Médicale ou médicamenteuse** : excès ou privation de traitements, douleur non prise en compte.
- **Atteinte aux droits** : non-respect de l'intimité, de la liberté d'aller et venir, de la vie privée, du droit de choisir.
- **Sexuelle** : tout acte ou propos à caractère sexuel non consenti.

> La maltraitance n'est pas toujours spectaculaire. La négligence par manque de temps ou par habitude (« on a toujours fait comme ça ») est la forme la plus fréquente.

## Signes d'alerte chez un résident

- Hématomes, blessures inexpliquées ou explications incohérentes.
- Peur, repli, sursaut au contact, changement soudain de comportement.
- Perte de poids, déshydratation, mauvaise hygiène inexpliquées.
- Disparition d'argent ou d'objets, inquiétude lors de certaines visites.
- Propos de la personne : toujours les prendre au sérieux.

## Que faire ?

1. **Protéger** la personne si elle est en danger immédiat.
2. **Ne pas rester seul(e)** : en parler sans attendre à l'infirmier(ère), au cadre, à la direction.
3. **Écrire** ce que l'on a vu ou entendu, de façon factuelle, avec date et heure.
4. Ne pas mener l'enquête soi-même et ne pas confronter la personne suspectée.

Tout professionnel témoin ou informé d'une maltraitance a l'**obligation d'agir et de signaler**. Le signalement peut être fait auprès de la direction, et si nécessaire auprès des autorités (ARS, procureur de la République). Le numéro national **3977** permet aussi de signaler une situation ou d'obtenir des conseils.

La loi **protège le salarié** qui témoigne ou relate de bonne foi des mauvais traitements : il ne peut pas être sanctionné pour cela.

## Prévenir en équipe

- Parler des situations difficiles en réunion, sans culpabiliser.
- Demander de l'aide quand on se sent épuisé(e) ou dépassé(e) : l'épuisement favorise la maltraitance involontaire.
- Participer aux formations et aux temps d'analyse des pratiques.
- Se référer à la charte des droits et libertés de la personne accueillie, affichée dans l'établissement.`,
  },
  {
    slug: 'urgence-vitale',
    title: 'Urgence vitale : les premiers gestes',
    category: 'Urgences',
    summary:
      "Face à un malaise, une perte de connaissance ou un arrêt cardiaque : protéger, alerter, et réaliser les gestes de premiers secours en attendant l'infirmier(ère) et les secours.",
    content: `## Les numéros

- **Infirmier(ère) de garde ou d'astreinte** : numéro affiché dans le poste de soins et dans l'application (Paramètres de l'établissement).
- **15** : SAMU (urgence médicale).
- **112** : numéro d'urgence européen.
- **18** : pompiers.

Lors de l'appel au 15 : se présenter, donner l'adresse exacte et l'accès, l'étage et la chambre, décrire ce que l'on voit, répondre aux questions et **ne pas raccrocher le premier**. Envoyer quelqu'un accueillir les secours.

> Les décisions de limitation des traitements (non-réanimation) éventuellement prises par le médecin doivent être connues de l'équipe à l'avance et figurer dans le dossier. En cas de doute, débuter les gestes et appeler le 15.

## 1. Protéger et évaluer

1. S'assurer que l'environnement est sans danger.
2. Parler à la personne, lui demander de serrer la main, d'ouvrir les yeux : **est-elle consciente ?**
3. Si elle ne répond pas : appeler à l'aide, basculer doucement la tête en arrière et élever le menton pour libérer les voies aériennes.
4. **Respire-t-elle normalement ?** Regarder le ventre et la poitrine se soulever, écouter, sentir le souffle, pendant 10 secondes au maximum.

## 2. La personne est consciente : malaise

- L'installer en position confortable : allongée, ou demi-assise si elle respire mal.
- La rassurer, desserrer les vêtements, ne pas lui donner à boire sans avis.
- Prévenir immédiatement l'infirmier(ère), qui mesurera les paramètres (pression artérielle, pouls, glycémie, saturation) et décidera de la conduite à tenir.
- Noter l'heure, les signes (douleur thoracique, difficulté à parler, bouche déviée, faiblesse d'un côté, sueurs, pâleur), et surveiller sans quitter la personne.

> Signes d'AVC : visage paralysé d'un côté, bras qui retombe, difficulté à parler. L'heure de début des signes est capitale : la noter et alerter immédiatement.

## 3. Inconsciente qui respire : position latérale de sécurité (PLS)

1. Retirer les lunettes, mettre la personne sur le dos, jambes allongées.
2. Placer le bras le plus proche à angle droit, coude plié.
3. Saisir l'autre bras, placer le dos de sa main contre la joue de la personne, côté soignant, et la maintenir.
4. Relever la jambe opposée, genou plié, pied au sol.
5. Tirer sur le genou pour faire rouler la personne vers soi, en accompagnant la tête.
6. Ajuster la jambe du dessus (hanche et genou à angle droit), ouvrir la bouche.
7. Alerter (infirmier(ère), 15) et surveiller la respiration en permanence.

Au lit, la personne peut être tournée sur le côté en sécurité en attendant l'aide.

## 4. Inconsciente qui ne respire pas (ou respiration anormale) : arrêt cardiaque

1. **Alerter** : appeler à l'aide, faire appeler le 15 et l'infirmier(ère), faire chercher le **défibrillateur (DAE)**.
2. Installer la personne **sur un plan dur** (au sol ; au lit, utiliser la planche ou le plan dur prévu si le lit ne permet pas des compressions efficaces).
3. **Compressions thoraciques** : talon de la main au milieu de la poitrine, l'autre main par-dessus, bras tendus, enfoncer de 5 à 6 cm, à un rythme de 100 à 120 par minute, en laissant la poitrine remonter entre chaque compression.
4. Si l'on est formé : alterner 30 compressions et 2 insufflations ; sinon, compressions seules en continu.
5. **Dès que le DAE arrive** : l'allumer et suivre ses instructions vocales (coller les électrodes sur la peau nue et sèche, ne plus toucher la personne pendant l'analyse et le choc).
6. Se relayer toutes les 2 minutes si possible, ne pas interrompre les compressions jusqu'à l'arrivée des secours ou la reprise d'une respiration normale.

## 5. Autres situations

- **Hémorragie** : appuyer fortement sur la plaie avec une compresse ou un linge propre (gants), allonger la personne, alerter.
- **Étouffement** : voir la fiche Fausse route (claques dans le dos, compressions abdominales).
- **Brûlure** : refroidir à l'eau tempérée au moins 10 minutes, alerter.

## Après l'urgence

- Tracer dans l'application : heure, circonstances, gestes réalisés, personnes prévenues.
- Participer au temps d'échange en équipe : les situations d'urgence sont éprouvantes.
- Se former régulièrement : AFGSU et recyclages organisés par l'établissement.`,
  },
  {
    slug: 'deces-soins-post-mortem',
    title: 'Décès : soins post mortem et accompagnement',
    category: 'Fin de vie',
    summary:
      "Réaliser les soins après un décès dans le respect de la personne, de ses convictions et de ses proches, en lien avec l'infirmier(ère) et le médecin.",
    content: `## Avant tout soin

- Le décès est **constaté par un médecin**, qui établit le certificat de décès. Les soins post mortem débutent après ce constat, selon l'organisation de l'établissement.
- Prévenir l'infirmier(ère) et le cadre ; l'annonce aux proches est faite par le médecin, l'infirmier(ère) ou le cadre selon l'organisation.
- **Se renseigner sur les souhaits** de la personne et de sa famille : convictions religieuses ou culturelles, rites particuliers, vêtements souhaités, objets à conserver. Dans certaines traditions, la toilette est réalisée par des membres de la communauté ou de la famille : demander avant d'agir.
- Vérifier si la famille souhaite participer ou voir le défunt avant la toilette.

## Les soins post mortem

Ils se réalisent idéalement dans les deux heures qui suivent le décès, à deux soignants, avec respect, comme pour une personne vivante : on frappe, on parle doucement, on respecte la pudeur.

### Préparation

- Précautions standard (friction SHA, tablier, gants).
- Matériel de toilette, linge propre, vêtements choisis, protection, sac pour les effets personnels.
- Les dispositifs médicaux (perfusion, sonde, pansement) sont retirés par l'**infirmier(ère)** ou selon sa délégation et le protocole.

### Déroulement

1. Mettre le lit à plat, allonger le corps sur le dos, retirer les coussins sauf un oreiller fin sous la tête.
2. Fermer délicatement les yeux (une compresse humide posée quelques minutes peut aider).
3. Remettre la **prothèse dentaire** en place si possible, fermer la bouche (un rouleau de linge sous le menton peut aider, à retirer avant l'arrivée de la famille ou des opérateurs funéraires selon les consignes).
4. Réaliser une toilette complète, mettre une protection.
5. Habiller la personne avec les vêtements souhaités, coiffer, raser si c'est son habitude.
6. Placer les bras le long du corps ou les mains jointes selon les souhaits.
7. Mettre en place le **bracelet d'identification** selon la procédure.

### Effets personnels et bijoux

- Retirer les bijoux **en présence d'un témoin** (sauf souhait de la famille de les laisser, à tracer), les inventorier et les remettre selon la procédure de l'établissement.
- Inventorier les effets personnels, remplir les documents prévus, signer à deux.

### La chambre

- Ranger, aérer, baisser le chauffage, lumière douce.
- Retirer le matériel de soins.
- Préparer un cadre apaisé pour la venue des proches (chaise, mouchoirs, éventuellement une fleur ou un objet cher au défunt).

> Ne jamais laisser le corps découvert, la porte ouverte ou le visage recouvert d'un drap sans l'accord de la famille.

## Accompagner les proches

- Les accueillir avec calme et disponibilité, leur laisser le temps.
- Les orienter vers le cadre ou l'infirmier(ère) pour les démarches et les questions médicales.
- Respecter leurs réactions : pleurs, colère, silence.

## Les autres résidents et l'équipe

- Informer les résidents avec tact, selon la politique de l'établissement et les souhaits de la famille ; être attentif aux résidents proches du défunt.
- Un décès touche aussi les soignants : en parler en équipe, participer aux temps de reprise, solliciter le psychologue si besoin.

## Traçabilité

Tracer l'heure des soins, les personnes présentes, l'inventaire des effets personnels et bijoux, les souhaits exprimés et respectés.`,
  },
  {
    slug: 'transferts-mobilisation',
    title: 'Transferts et mobilisation en sécurité',
    category: 'Prévention',
    summary:
      "Mobiliser et transférer les résidents en préservant leur autonomie, leur confort et le dos des soignants, avec les aides techniques adaptées.",
    content: `## Principes

Chaque transfert est une occasion de maintenir l'autonomie de la personne. C'est aussi une situation à risque pour le résident (chute, douleur, lésion cutanée) et pour le soignant (troubles musculo-squelettiques). Le mode de transfert de chaque résident est indiqué dans sa fiche (seul, aide d'une personne, deux personnes, lève-personne, verticalisateur).

> Respecter le mode de transfert prévu. Ne jamais utiliser seul(e) un lève-personne si le protocole prévoit deux soignants.

## Avant le transfert

1. Expliquer à la personne ce que l'on va faire, demander sa participation.
2. Évaluer ses capacités du jour : fatigue, douleur, vigilance peuvent varier.
3. Préparer l'environnement : dégager l'espace, rapprocher le fauteuil, **serrer les freins** du lit et du fauteuil, relever les repose-pieds.
4. Lit à bonne hauteur (hauteur de hanche du soignant pour les soins, adaptée à la personne pour se lever).
5. Vérifier le chaussage.

## Les bons gestes pour le soignant

- Dos droit, jambes fléchies, pieds écartés pour une bonne base d'appui.
- Rester proche de la personne, éviter les torsions du tronc : pivoter avec les pieds.
- **Ne jamais tirer la personne sous les bras** (risque de luxation de l'épaule et de douleurs).
- Utiliser le poids du corps plutôt que la force des bras.
- Demander de l'aide dès que nécessaire.

## Aides techniques

- **Drap de glisse** : pour remonter une personne dans le lit ou la tourner sans frottement (limite le cisaillement de la peau).
- **Guidon de transfert** et **verticalisateur** : pour les personnes qui tiennent partiellement debout.
- **Lève-personne** : pour les personnes qui ne peuvent pas se mettre debout. Choisir la sangle à la bonne taille, vérifier son état et l'état du lève-personne (batterie, freins).
- **Planche de transfert** : pour passer du lit au fauteuil en position assise.
- Ceinture de marche selon l'avis du kinésithérapeute ou de l'ergothérapeute.

Signaler tout matériel défectueux et ne pas l'utiliser.

## Exemple : du lit au fauteuil avec l'aide d'un soignant

1. Faire asseoir la personne au bord du lit en passant par le côté (rouler sur le côté, descendre les jambes, se redresser en poussant sur le bras).
2. Laisser quelques instants assis : vérifier l'absence de malaise ou de vertige.
3. Pieds bien à plat, légèrement en arrière des genoux ; fauteuil placé à côté, freiné.
4. La personne se penche en avant, prend appui sur le lit ou les accoudoirs, se lève à son rythme sur un décompte commun.
5. Pivoter vers le fauteuil, s'asseoir en contrôlant la descente, se reculer au fond du fauteuil.
6. Installer confortablement : coussin, repose-pieds, sonnette et objets à portée.

## Repositionnement au lit

- Remonter la personne à deux soignants avec un drap de glisse, ou en l'aidant à pousser sur ses jambes si elle le peut.
- Lit à plat pendant le repositionnement si l'état le permet.
- Bien positionner le corps : alignement, coussins de calage, talons dégagés.

## Après

- Observer la peau (points d'appui), la tolérance, la douleur.
- Tracer toute difficulté : fatigue inhabituelle, refus, douleur, changement des capacités. Ces informations permettent de faire réévaluer le mode de transfert par l'équipe (infirmier(ère), kinésithérapeute, ergothérapeute).`,
  },
  {
    slug: 'sommeil-nuit',
    title: 'Le travail de nuit : sommeil et surveillance',
    category: 'Organisation',
    summary:
      "Favoriser un sommeil de qualité, assurer les surveillances nocturnes et réagir aux situations fréquentes de la nuit.",
    content: `## Le rôle de l'équipe de nuit

La nuit, l'équipe est réduite et souvent sans infirmier(ère) sur place. L'aide-soignant(e) assure la sécurité, le confort et le repos des résidents, réalise les surveillances prévues et sait quand alerter l'infirmier(ère) d'astreinte ou le 15.

## Prise de poste

- Lire attentivement les transmissions écrites de la journée dans l'application, en particulier les messages importants et urgents.
- Assister à la relève orale avec l'équipe du soir.
- Repérer les résidents à surveiller : retour d'hospitalisation, fièvre, chute dans la journée, fin de vie, agitation, consignes particulières.
- Vérifier le matériel : téléphone, trousse d'urgence, DAE, numéros d'astreinte.

## Favoriser le sommeil

- Respecter les habitudes de coucher de chacun : heure, rituel, lumière, porte ouverte ou fermée, objets familiers.
- Proposer les toilettes avant le coucher.
- Installation confortable, température de la chambre adaptée, couverture supplémentaire si besoin.
- Lit en position basse, sonnette à portée, veilleuse selon les souhaits.
- Limiter le bruit dans les couloirs : chariots, conversations, portes, téléphone.
- Regrouper les soins (changes, changements de position) pour limiter les réveils, sauf prescription contraire.
- Éclairage minimal lors des passages : lampe de poche dirigée vers le sol.

## Les surveillances

- Passages réguliers selon le planning de l'établissement, plus fréquents pour les résidents signalés.
- Observer sans réveiller : respiration, position, couleur, agitation.
- Réaliser les changes, changements de position et surveillances prévus au plan de soins, et les **valider dans l'application**.
- Proposer à boire aux résidents réveillés.

## Situations fréquentes la nuit

### Le résident ne dort pas

- Rechercher une cause : douleur, besoin d'uriner, faim, soif, angoisse, froid, bruit.
- Proposer une boisson chaude, une collation, une présence rassurante quelques minutes.
- Ne pas imposer le retour au lit : certains résidents ont un rythme décalé ; proposer un fauteuil confortable dans un lieu calme et surveillé.

### Agitation, déambulation, confusion

- Rester calme, rassurer, éclairer doucement pour éviter les hallucinations liées à la pénombre.
- Accompagner plutôt que contraindre (voir fiche Communication Alzheimer).
- Signaler une confusion d'apparition brutale à l'infirmier(ère) : elle peut révéler une infection, une déshydratation, une rétention urinaire ou une douleur.

### Chute

Appliquer la fiche Chutes : ne pas relever en cas de signe de gravité, alerter l'infirmier(ère) d'astreinte, déclarer dans l'application.

### Situation d'urgence

> Ne pas hésiter : en cas de doute sur une situation grave (difficulté respiratoire, douleur thoracique, perte de connaissance, signe d'AVC), appeler le **15** puis prévenir l'infirmier(ère) d'astreinte.

## Fin de poste

- Rédiger des transmissions claires sur la nuit de chaque résident concerné : sommeil, comportements, soins réalisés, événements.
- Transmettre oralement à l'équipe du matin les points importants.

## Prendre soin de soi

Le travail de nuit perturbe l'horloge biologique : repas réguliers et légers, hydratation, temps de pause, sommeil protégé en journée.`,
  },
];
