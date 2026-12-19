# Vidéo de démonstration — contenu, fabrication et origine

La page de présentation (`/decouvrir/`, section « En vidéo ») propose une vidéo de **1 min 34** : une journée d'équipe dans AideSoin, de la prise de poste à la relève.

- Les **écrans** sont ceux de l'application, enregistrés sur la démonstration (résidents et soignants fictifs).
- La **voix off**, la **musique** et les **plans illustrés** d'ouverture et de fin ont été générés par IA avec **Higgsfield**, le 19 décembre 2026.

Ce document garde la trace de leur origine, comme pour les illustrations ([ILLUSTRATIONS.md](ILLUSTRATIONS.md)) et selon la liste de contrôle de [LANCEMENT.md](LANCEMENT.md) (§ 9.4).

> **Avant la commercialisation** : vérifier que l'abonnement Higgsfield utilisé autorise l'usage commercial de la voix, de la musique et des vidéos générées.

## Fichiers

| Fichier | Contenu |
|---|---|
| `public/decouvrir/video/demo.mp4` | Vidéo H.264 1920 × 1080, 30 images/s, son AAC stéréo 112 kb/s ; 8,7 Mo. Index placé en tête du fichier (`faststart`) : la lecture commence avant la fin du téléchargement. |
| `public/decouvrir/video/demo-affiche.webp` | Affiche montrée avant la lecture (1280 × 720, 48 Ko) : image de la 5ᵉ seconde. |
| `public/decouvrir/video/demo.fr.vtt` | Sous-titres français (WebVTT, 21 sous-titres de 2 lignes au plus), calés sur les mots de la voix off et placés dans la zone libre de chaque plan. |

## Déroulé

| Temps | Plan | Images |
|---|---|---|
| 0:00 | Ouverture : logo et accroche | Plan illustré animé (IA) |
| 0:10 | Accueil sur téléphone | Capture de l'application |
| 0:19 | Tournée : deux soins validés d'un toucher | Capture |
| 0:27 | Transmissions : une transmission marquée comme lue | Capture |
| 0:36 | Surveillance : goûter à 75 %, puis +100 mL d'hydratation | Capture |
| 0:46 | Alertes classées par niveau | Capture |
| 0:54 | « Avant de partir » : ce qui reste à faire, fiche de relève | Capture |
| 1:02 | Sur ordinateur : échange de postes validé, puis pilotage | Capture |
| 1:13 | Hors connexion : saisie conservée puis envoyée au retour du réseau | Capture |
| 1:23 | Fin : « Essayez la démo », adresse de la démonstration | Plan illustré animé (IA) |

La transcription complète, avec la description des images, est sur la page, sous la vidéo.

## Sur la page de présentation

- **Rien n'est téléchargé avant la lecture** (`preload="none"`) : seulement l'affiche (48 Ko) et les sous-titres (1 Ko compressés). Pas de lecture automatique.
- Le bouton **« Voir la vidéo »** de la présentation fait défiler la page jusqu'au lecteur et lance la lecture. Le lecteur prend le focus : on peut le piloter au clavier.
- **Accessibilité** (RGAA, thème 4 « Multimédia ») : sous-titres synchronisés, activés par défaut ; transcription avec description des images, dans un bloc dépliable.
- **Transparence** : la légende sous la vidéo indique que la voix off, la musique et les illustrations sont générées par IA. Les métadonnées du fichier MP4 le précisent aussi.
- **Serveur** : les vidéos sont servies par plages d'octets (requêtes `Range`, réponses 206), sans être chargées en mémoire. Safari (iPhone, iPad, Mac) l'exige pour lire une vidéo, et la barre de lecture permet d'avancer sans attendre la fin du téléchargement.
- **Service worker** : il laisse passer la vidéo et ne la met pas en cache. La page de présentation n'est de toute façon pas disponible hors connexion.

## Origine des éléments

### Voix off

- **Modèle** : Higgsfield `text2speech_v2`, variante ElevenLabs.
- **Voix** : voix prédéfinie « Elodie » (`8b95a259-62fd-545d-b0f0-7b521a972b6b`), choisie parmi quatre voix françaises pour la netteté de son articulation.
- **Texte** : une phrase par plan. Le nom est écrit « Aide-Soin » dans le texte envoyé, pour une prononciation naturelle.

| Plan | Phrase | Génération (identifiant Higgsfield) |
|---|---|---|
| 1 | AideSoin accompagne les équipes soignantes d'EHPAD au quotidien, de jour comme de nuit. | `ea80933e-84f4-446d-aaa7-cbad0ad02d9a` |
| 2 | Sur son téléphone, chacun retrouve son poste, ses résidents et les soins de la journée. | `8a2e9ade-2266-4484-a96d-51157ac1c5aa` |
| 3 | Pendant la tournée, un simple toucher valide le soin, avec l'heure et le nom du soignant. | `0cac4e83-f038-4449-8e57-730f1dccf250` |
| 4 | Les transmissions ciblées sont partagées en temps réel, et chacun voit ce qu'il lui reste à lire. | `f2f8b04d-b810-4642-9b5e-cf83fa9f7a40` |
| 5 | Repas, hydratation, élimination : chaque surveillance se note en un instant, au plus près du résident. | `8ae38f10-f247-4709-aea0-5e3c801647ce` |
| 6 | Si une valeur dépasse les seuils fixés par l'établissement, une alerte prévient l'équipe. | `7c7f5ebf-cc50-415b-ae52-fef948de44b0` |
| 7 | Avant de partir, une liste rappelle ce qui reste à faire, pour bien préparer la relève. | `0413eeb6-43e3-4e0f-a797-c34a45ecfa4d` |
| 8 | Sur ordinateur, l'encadrement organise le planning, valide les échanges de postes et suit les indicateurs du service. | `f299b1da-60f6-4fc7-91e4-c7703d99add6` |
| 9 | Même sans réseau, les saisies sont conservées, et chacun n'accède qu'aux informations utiles à son rôle. | `349d5bc0-c36f-4d15-970f-b9ab2672dd47` |
| 10 | Avec AideSoin, moins de papier, et plus de temps pour les résidents. Essayez la démo ! | `605f7f8c-3a7b-4bc7-ba12-c7e6881d73cb` |

**Retouches**, sans modifier la voix elle-même :

- silences de début et de fin coupés, petit claquement de fin de fichier retiré ;
- pauses de plus d'une demi-seconde ramenées à 0,42 s (aucune accélération) ;
- volume égalisé d'une phrase à l'autre.

**Contrôle** : chaque phrase, puis le mixage final, ont été retranscrits par reconnaissance vocale (Whisper large-v3-turbo) et comparés mot à mot au texte.

### Musique

- **Modèle** : Higgsfield `elevenlabs_music_v2_5`, 95 s, instrumentale.
- **Génération** : `90018df5-3bcd-40fa-87ec-7071798a94df`.
- **Consigne** :

  > Gentle, warm and hopeful instrumental background music for a calm product demo video about a caregiving app for nursing-home staff. Soft felt piano melody, delicate acoustic guitar plucks, warm string pads, light brushed percussion entering after the intro. Around 90 BPM, steady and unobtrusive, leaves room for a voice-over, no big build-ups or drops. Ends with a soft, resolved final chord. No vocals.

- **Mixage** : musique abaissée de 17 dB pendant la voix off, fondu final de 1,2 s. Mixage complet normalisé à −16 LUFS (niveau courant des vidéos en ligne), crête à −1,5 dBTP au plus.

### Plans illustrés (ouverture et fin)

- **Modèle** : Higgsfield `grok_video_v15_lite`, 720p, 16:9 ; 9 s pour l'ouverture, 10 s pour la fin.
- **Image de départ** : une illustration du site ([ILLUSTRATIONS.md](ILLUSTRATIONS.md)) posée sur le dégradé vert de la marque, avec la partie gauche laissée vide pour le texte.
  - Ouverture : la soignante et la résidente (image envoyée : `9b266e6a-f74c-43eb-808b-5bae1a28ec5f`).
  - Fin : l'équipe (image envoyée : `481755ae-60e4-47a5-9700-b8c51a7d0b7a`).
- **Générations** : ouverture `3995da31-ae96-44be-a0a4-ed7e9e5a356f`, fin `4a5c13e6-f755-47c6-a3cd-9bdae1c569c9`.
- **Consignes** :

  > Subtle, gentle animation of this flat vector illustration. The kneeling caregiver in green scrubs taps the tablet and looks up at the elderly woman with a warm smile; the elderly woman in the armchair nods slowly and smiles back; the plant leaves sway very slightly. Natural breathing, small calm movements only. Static locked-off camera, no zoom, no pan. Keep the exact flat illustration style, line work and colors, the pale mint circle and the plain dark teal gradient background unchanged, with the empty left side kept empty. No text, no new objects, no morphing.

  > Subtle, gentle animation of this flat vector illustration of three healthcare colleagues. The caregiver holding the tablet glances at her colleagues and smiles, the male nurse holding the phone nods and smiles, the manager in the white coat gestures warmly with her open hand while talking. Natural breathing, small friendly movements only, everyone stays in place. Static locked-off camera, no zoom, no pan. Keep the exact flat illustration style, line work and colors, the pale mint circle and the plain dark teal gradient background unchanged, with the empty left side kept empty. No text, no new objects, no morphing.

- Le texte (logo, accroche, bouton « Essayez la démo », adresse) est **ajouté au montage**, il n'est pas généré par l'IA. Chaque image des deux plans a été vérifiée : style conservé, visages stables, pas de texte parasite.

### Captures de l'application

- Enregistrées sur un serveur local avec les données de démonstration (`SEED_DEMO=1`), dans Chromium : téléphone en 390 × 844, ordinateur en 1440 × 900, 30 images/s.
- Intégrées **pixel pour pixel**, sans mise à l'échelle, dans un cadre de téléphone ou de fenêtre de navigateur. Un cercle discret montre chaque toucher.
- Comptes utilisés : aide-soignante (plans 2 à 7 et 9) et cadre (plan 8).
- Le passage hors connexion est simulé par le navigateur (réseau coupé), pas par une retouche d'image.
- Pendant l'enregistrement, le bandeau de bienvenue est fermé et la pastille « Démo » est masquée.

### Formulations

Les phrases suivent les règles de [CONFORMITE.md](CONFORMITE.md) (§ 6) : AideSoin est présenté comme un outil d'organisation et de traçabilité, sans finalité médicale. Les alertes se déclenchent selon les « seuils fixés par l'établissement ».

### Coût

Environ 38 crédits Higgsfield :

- quatre essais de voix ;
- treize phrases, dont trois reprises ;
- la musique ;
- les deux plans animés.

## Mettre à jour la vidéo

Les outils de fabrication sont dans [`tools/video/`](../tools/video/README.md) : captures de l'application, titres, montage, sous-titres. Le mode d'emploi y est détaillé étape par étape. Les fichiers d'origine (phrases, musique, plans animés) se retrouvent dans l'historique Higgsfield du compte, grâce aux identifiants ci-dessus.

Cas les plus probables :

- **Nouvelle adresse pour la démonstration** (nom de domaine) : l'écran de fin affiche `aidesoin-demo.onrender.com`. Refaire les titres avec la nouvelle adresse (`DEMO_HOST`), puis le montage ; voix et musique inchangées.
- **Écrans modifiés** : réenregistrer les plans concernés sur la démonstration. Voix et musique restent les mêmes tant que le texte ne change pas.
- **Texte modifié** : regénérer la phrase avec la même voix et le même modèle, puis recaler le plan, les sous-titres et la transcription de la page.

En remplaçant les fichiers :

- garder les mêmes noms : les navigateurs rechargent d'eux-mêmes, car l'ETag change ;
- si la durée change, mettre à jour « 1 min 34 » dans `public/decouvrir/index.html` (bouton et légende) ;
- garder un fichier MP4 avec l'index en tête, par exemple avec cet encodage :

  ```bash
  ffmpeg -i montage.mov -c:v libx264 -preset slow -crf 25 -profile:v high -level:v 4.1 \
    -pix_fmt yuv420p -g 120 -c:a aac -b:a 112k -ar 48000 -ac 2 -movflags +faststart demo.mp4
  ```

Les tests (`tests/site.test.js`, « vidéo de démonstration ») vérifient :

- le lecteur : pas de lecture automatique ni de préchargement ;
- les sous-titres : ordre, chevauchements, longueur des lignes ;
- le service par plages d'octets ;
- l'index en tête du fichier MP4.
