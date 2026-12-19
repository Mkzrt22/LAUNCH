# Images de départ (16:9) des plans animés : illustration sur le dégradé de la marque, sans texte.
# Elles ont servi de point de départ aux plans animés générés avec Higgsfield (docs/VIDEO.md).
# Usage : keyframes.py [dossier_sortie] [largeur]   (par défaut : <VIDEO_WORK>/key, 1280)
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.environ.get('VIDEO_WORK') or os.path.join(HERE, 'work')  # dossier de travail (sources et fichiers produits)
root = os.path.abspath(os.path.join(HERE, '..', '..'))
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(WORK, 'key')
W = int(sys.argv[2]) if len(sys.argv) > 2 else 1280
os.makedirs(out, exist_ok=True)
H = W * 9 // 16
s = W / 1280


def gradient(w, h):
    # linear-gradient(150deg, #1f7a68 0%, #155a4c 55%, #0f3f36 100%) comme le panneau de connexion
    stops = [(0.0, (0x1f, 0x7a, 0x68)), (0.55, (0x15, 0x5a, 0x4c)), (1.0, (0x0f, 0x3f, 0x36))]
    ang = np.deg2rad(150)
    dx, dy = np.sin(ang), -np.cos(ang)
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    proj = (xs - w / 2) * dx + (ys - h / 2) * dy
    half = abs(w / 2 * dx) + abs(h / 2 * dy)
    t = (proj + half) / (2 * half)
    img = np.zeros((h, w, 3), np.float32)
    for c in range(3):
        img[..., c] = np.interp(t, [p for p, _ in stops], [col[c] for _, col in stops])
    return Image.fromarray(img.round().astype(np.uint8), 'RGB').convert('RGBA')


def place(bg, art_path, height, right_margin):
    art = Image.open(art_path).convert('RGBA')
    w = round(art.width * height / art.height)
    art = art.resize((w, height), Image.LANCZOS)
    x = bg.width - w - right_margin
    y = (bg.height - height) // 2
    # Ombre douce (équivalent de drop-shadow(0 14px 28px rgba(0,0,0,.18)))
    alpha = art.getchannel('A').point(lambda a: int(a * 0.18))
    shadow = Image.new('RGBA', art.size, (0, 0, 0, 0))
    shadow.putalpha(alpha)
    pad = int(40 * s)
    sh = Image.new('RGBA', (w + 2 * pad, height + 2 * pad), (0, 0, 0, 0))
    sh.alpha_composite(shadow, (pad, pad))
    sh = sh.filter(ImageFilter.GaussianBlur(14 * s))
    bg.alpha_composite(sh, (x - pad, y - pad + int(14 * s)))
    bg.alpha_composite(art, (x, y))
    return (x, y, w, height)


intro = gradient(W, H)
box1 = place(intro, f'{root}/public/img/soins-ensemble.webp', int(600 * s), int(70 * s))
intro.convert('RGB').save(f'{out}/key-intro.png')

outro = gradient(W, H)
box2 = place(outro, f'{root}/public/decouvrir/img/equipe-960.webp', int(620 * s), int(80 * s))
outro.convert('RGB').save(f'{out}/key-outro.png')
print('intro', box1, 'outro', box2)
