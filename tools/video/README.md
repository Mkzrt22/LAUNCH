# Fabrication de la vidéo de démonstration

Ces outils ont servi à monter `public/decouvrir/video/demo.mp4`. Ils permettent de la refaire **sans nouvelle génération Higgsfield**, par exemple :

- pour afficher une nouvelle adresse sur l'écran de fin ;
- après une modification des écrans de l'application.

L'origine des éléments générés par IA (voix, musique, plans animés) et leurs identifiants sont décrits dans [docs/VIDEO.md](../../docs/VIDEO.md).

Ces outils ne font pas partie de l'application : `npm install` ne les installe pas et les tests ne les lancent pas.

## Prérequis

- **Node.js 22** et **Playwright** avec Chromium : installation globale, ou `npm install --no-save playwright` puis `npx playwright install chromium`.
- **ffmpeg** et **ffprobe**, avec libx264.
- **Python 3.10 ou plus**, avec numpy et Pillow : `pip install numpy pillow`.
- La police **Inter**, pour les titres : `apt install fonts-inter`, ou https://rsms.me/inter/.
- Facultatif, pour recaler les sous-titres si la voix change : **faster-whisper** (`pip install faster-whisper`). Le modèle `large-v3-turbo` (1,6 Go environ) est téléchargé au premier lancement.

## Dossier de travail

Par défaut `tools/video/work/` (ignoré par git), ou le dossier indiqué par la variable `VIDEO_WORK`.

```
work/
  sources/voix/voix01.mp3 … voix10.mp3    voix off, une phrase par plan
  sources/musique.mp3                      musique
  sources/ouverture.mp4, sources/fin.mp4   plans animés
  vo/        voix préparées           (process_vo.py)
  rec/       captures de l'application (record.cjs)
  layers/    fonds, cadres et titres   (layers.cjs)
  out/       montage                   (compose.py)
```

Les sources se téléchargent depuis l'historique Higgsfield du compte, puis se renomment ainsi :

| Fichier | Génération Higgsfield |
|---|---|
| `voix/voix01.mp3` | `ea80933e-84f4-446d-aaa7-cbad0ad02d9a` |
| `voix/voix02.mp3` | `8a2e9ade-2266-4484-a96d-51157ac1c5aa` |
| `voix/voix03.mp3` | `0cac4e83-f038-4449-8e57-730f1dccf250` |
| `voix/voix04.mp3` | `f2f8b04d-b810-4642-9b5e-cf83fa9f7a40` |
| `voix/voix05.mp3` | `8ae38f10-f247-4709-aea0-5e3c801647ce` |
| `voix/voix06.mp3` | `7c7f5ebf-cc50-415b-ae52-fef948de44b0` |
| `voix/voix07.mp3` | `0413eeb6-43e3-4e0f-a797-c34a45ecfa4d` |
| `voix/voix08.mp3` | `f299b1da-60f6-4fc7-91e4-c7703d99add6` |
| `voix/voix09.mp3` | `349d5bc0-c36f-4d15-970f-b9ab2672dd47` |
| `voix/voix10.mp3` | `605f7f8c-3a7b-4bc7-ba12-c7e6881d73cb` |
| `musique.mp3` | `90018df5-3bcd-40fa-87ec-7071798a94df` |
| `ouverture.mp4` | `3995da31-ae96-44be-a0a4-ed7e9e5a356f` |
| `fin.mp4` | `4a5c13e6-f755-47c6-a3cd-9bdae1c569c9` |

## Étapes

Toutes les commandes se lancent depuis la racine du dépôt.

### 1. Voix off

```bash
python3 tools/video/process_vo.py
```

Le script coupe les silences de début et de fin et retire le claquement de fin de fichier. Il raccourcit aussi les pauses trop longues, sans jamais accélérer la voix.

### 2. Captures de l'application

Démarrer une démonstration **neuve** dans un autre terminal. Les séquences modifient les données : elles valident des soins, marquent une transmission comme lue et valident un échange de postes. Il faut donc une base neuve, avec un nouveau nom de fichier, à chaque enregistrement complet.

```bash
PORT=3000 DB_PATH=/tmp/aidesoin-video-1.db SEED_DEMO=1 AIDESOIN_SKIP_DOTENV=1 npm start
```

Lancer ensuite toutes les séquences, ou seulement celles à refaire :

```bash
node tools/video/record.cjs                    # toutes
node tools/video/record.cjs tournee planning   # seulement celles-ci
```

| Appareil | Compte | Séquences |
|---|---|---|
| Téléphone | `demo.as` | `accueil`, `tournee`, `transmissions`, `surveillance`, `alertes`, `fin-de-poste`, `hors-ligne` |
| Ordinateur | `demo.cadre` | `planning`, `pilotage` |

Autre adresse de serveur : `BASE=http://localhost:3110 node tools/video/record.cjs`.

### 3. Fonds, cadres et titres

```bash
node tools/video/layers.cjs
DEMO_HOST=demo.mon-domaine.fr node tools/video/layers.cjs   # autre adresse sur l'écran de fin
```

Les textes des titres sont dans `SCENES`, `introText` et `outroText`.

### 4. Montage

```bash
python3 tools/video/compose.py tools/video/work/out/demo                # environ 1 minute
python3 tools/video/compose.py tools/video/work/out/apercu --preview 20  # 20 premières secondes
```

Le script produit deux fichiers :

- `demo.master.mov` : vidéo de qualité maître (son PCM) ;
- `demo.audio.wav` : mixage seul.

La chronologie suit la voix off :

- chaque plan dure le temps de sa phrase, plus une marge ;
- une capture trop courte garde sa dernière image.

### 5. Sous-titres

```bash
python3 tools/video/captions.py public/decouvrir/video/demo.fr.vtt
```

L'horodatage des mots de la voix actuelle est dans `words.json`.

Si une phrase change :

1. le refaire :

   ```bash
   python3 tools/video/words.py tools/video/work/vo/voice*.wav > tools/video/words.json
   ```

2. ajuster le découpage des sous-titres dans `CUES` (`captions.py`).

### 6. Version web et affiche

```bash
ffmpeg -i tools/video/work/out/demo.master.mov -map 0:v:0 -map 0:a:0 \
  -c:v libx264 -preset slow -crf 25 -profile:v high -level:v 4.1 -pix_fmt yuv420p -g 120 \
  -c:a aac -b:a 112k -ar 48000 -ac 2 -movflags +faststart \
  -metadata title="AideSoin — démonstration" \
  -metadata comment="Écrans réels de la démonstration AideSoin (données fictives). Voix off, musique et plans illustrés générés par IA avec Higgsfield." \
  public/decouvrir/video/demo.mp4

ffmpeg -ss 5 -i tools/video/work/out/demo.master.mov -frames:v 1 -vf scale=1280:720:flags=lanczos /tmp/affiche.png
python3 -c "from PIL import Image; Image.open('/tmp/affiche.png').convert('RGB').save('public/decouvrir/video/demo-affiche.webp', quality=82, method=6)"
```

### 7. Vérifications

- `npm test` : lecteur, sous-titres, service par plages d'octets, index MP4 en tête du fichier.
- Regarder la vidéo en entier, avec et sans sous-titres.
- Contrôler la voix sur le mixage final, avec la commande ci-dessous. La transcription doit reprendre le texte mot pour mot. Une ligne parasite en fin de fichier, sur la musique seule, est un artefact connu de Whisper.

  ```bash
  python3 tools/video/asr.py large-v3-turbo tools/video/work/out/demo.audio.wav
  ```

- Si la durée change, mettre à jour « 1 min 34 » dans `public/decouvrir/index.html`.

## Cas fréquents

**Nouvelle adresse pour la démonstration**

1. Refaire l'étape 3 avec `DEMO_HOST`.
2. Refaire les étapes 4 et 6.

Les captures sont nécessaires : si le dossier de travail a disparu, les refaire (étape 2).

**Écrans de l'application modifiés**

Refaire les séquences concernées (étape 2), puis les étapes 4 et 6.

**Texte de la voix off modifié**

1. Regénérer la phrase avec Higgsfield : modèle `text2speech_v2`, variante ElevenLabs, voix « Elodie » (`8b95a259-62fd-545d-b0f0-7b521a972b6b`). Écrire « Aide-Soin » dans le texte, pour la prononciation.
2. Vérifier la phrase avec `asr.py`.
3. Remplacer `voixNN.mp3`.
4. Refaire les étapes 1, 4, 5 et 6.
5. Mettre à jour la transcription de la page (`public/decouvrir/index.html`) et [docs/VIDEO.md](../../docs/VIDEO.md).

**Plans animés**

Leurs images de départ se refont avec `python3 tools/video/keyframes.py`. C'est utile seulement pour les regénérer avec Higgsfield, ce qui coûte des crédits ; leurs consignes sont dans docs/VIDEO.md.
