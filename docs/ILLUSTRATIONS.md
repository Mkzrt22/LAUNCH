# Illustrations — origine et retouches

Les deux illustrations de l'application ont été générées par IA avec **Higgsfield**, le 19 décembre 2026. Le modèle a été choisi automatiquement par Higgsfield (usage « illustration »).

Les images sont en PNG 2K, format 4:3, sur fond transparent, avec deux variantes par demande.

Ce document garde la trace de leur origine, comme le demande la liste de contrôle de [LANCEMENT.md](LANCEMENT.md) (§ 9.4).

Les plans animés de la vidéo de démonstration partent de ces illustrations : leur origine est décrite dans [VIDEO.md](VIDEO.md).

> **Avant la commercialisation** : vérifier que l'abonnement Higgsfield utilisé autorise l'usage commercial des images générées.

## Fichiers

| Fichier | Où | Génération (identifiant Higgsfield) |
|---|---|---|
| `public/img/soins-ensemble.webp` | Panneau gauche de l'écran de connexion (grands écrans, masqué sous 780 px de hauteur) | `491e3be6-c73c-40b6-8d16-9ebcb233c7f6` |
| `public/decouvrir/img/equipe-480.webp`, `equipe-960.webp` | Section « Pour qui » de la page de présentation | `76320c91-1d9e-48d9-b967-bad4761ab4fc` |
| `public/decouvrir/img/equipe-sombre-480.webp`, `equipe-sombre-960.webp` | Même section, quand l'appareil est en mode sombre | Retouche locale de la précédente |

## Retouches faites après génération

1. **Recadrage** sur le dessin : les pixels transparents en bordure sont retirés, avec une marge de 1,5 %.
2. **Export WebP** :
   - qualité 76, transparence conservée ;
   - deux largeurs pour la page de présentation (480 et 960 px), servies avec `srcset`.
3. **Variante sombre** de l'équipe :
   - le disque menthe est repeint en vert sombre (`#1c3f38`), avec la même teinte que les cartes du site en mode sombre ;
   - les bords lissés des traits sont recalculés ;
   - les personnages ne sont pas modifiés.

   Un disque clair éblouissait sur le fond sombre de la page.

## Consignes de génération

Les consignes ont été rédigées en anglais. Toutes deux demandent « no text, no letters, no numbers, no logos » : les écrans et le porte-bloc n'affichent que des formes abstraites et des coches.

**Écran de connexion** — consigne d'origine :

> Warm flat vector-style editorial illustration in a modern healthcare app aesthetic, with a subtle paper grain. A friendly caregiver in teal scrubs kneels beside an elderly woman with white hair sitting in a cozy armchair; both smile and look together at a tablet the caregiver holds, its screen showing simple abstract checklist shapes with green check marks (no readable text). A glass of water and a small potted plant on a little side table. The two figures are framed by one large soft mint-green circle behind them. Palette: deep teal #1f7a68, light teal #7cc7b5, mint #e7f4f1, warm coral #f08a6c, sand #f3dfc1, cream #fffaf2, dark green-charcoal outlines #1d2b29. Clean shapes, gentle rounded forms, dignified and caring mood, centered composition with generous margins. Fully transparent background outside the circle. No text, no letters, no numbers, no logos, no watermark.

**Équipe** — l'illustration précédente a servi de référence de style, avec cette consigne :

> Use the reference image only as a style guide: same warm flat vector-style editorial illustration, same dark green-charcoal outlines, same subtle paper grain, same palette (deep teal #1f7a68, light teal #7cc7b5, mint #e7f4f1, warm coral #f08a6c, sand #f3dfc1, cream #fffaf2). New scene: a small nursing-home care team of three people standing side by side and chatting warmly, framed by one large soft mint-green circle behind them. Left: a female care assistant in teal scrubs holding a tablet. Middle: a male nurse in light blue scrubs with a stethoscope around his neck, smiling and looking at a smartphone. Right: a female head nurse wearing a white coat over a sand-colored top, holding a clipboard, gesturing kindly. Diverse, friendly, dignified, natural proportions, full figures, generous margins, centered composition. Screens and clipboard show only abstract shapes and green check marks. Fully transparent background outside the circle. No text, no letters, no numbers, no logos, no watermark.

## Remplacer une illustration

Garder le même nom de fichier et des proportions proches, ou ajuster `width` et `height` dans le code :

- `public/js/pages/login.js` pour l'écran de connexion ;
- `public/decouvrir/index.html` pour la page de présentation.

Les deux illustrations sont décoratives (`alt=""`) : le texte voisin porte déjà l'information.

Le service worker met automatiquement en cache la nouvelle version de l'écran de connexion, car sa version est calculée à partir du contenu des fichiers. La page de présentation, elle, n'est pas mise en cache.
