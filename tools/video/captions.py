# Sous-titres WebVTT de la vidéo de démonstration, calés sur les mots de la voix off
# (horodatage des mots : words.json, produit par words.py ; chronologie identique à compose.py).
# Les textes ci-dessous reprennent la voix off mot pour mot (orthographe de la marque : AideSoin).
# Usage : captions.py <sortie.vtt>
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.environ.get('VIDEO_WORK') or os.path.join(HERE, 'work')  # dossier de travail (sources et fichiers produits)
NB = '\u00a0'  # espace insécable avant « : » et « ! »


def probe_duration(path):
    return float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path],
                                capture_output=True, check=True, text=True).stdout)


# Même chronologie que compose.py
DUR = {k: probe_duration(f'{WORK}/vo/voice{k:02d}.wav') for k in range(1, 11)}
LEAD, TAIL = 0.30, 0.45
VO_START, CUT = {}, {}
for k in range(1, 11):
    VO_START[k] = 2.70 if k == 1 else CUT[k - 1] + (0.5 if k == 10 else LEAD)
    CUT[k] = VO_START[k] + DUR[k] + TAIL

# Placement : dans la zone libre de chaque plan (à côté du téléphone, sous le titre des plans illustrés,
# au centre de la fenêtre d'ordinateur)
LEFT = 'position:26% size:50% align:center'
RIGHT = 'position:70% size:56% align:center'
DESK = 'position:60% size:60% align:center'
PLACE = {1: LEFT, 2: RIGHT, 3: RIGHT, 4: RIGHT, 5: RIGHT, 6: RIGHT, 7: RIGHT, 8: DESK, 9: RIGHT, 10: LEFT}

# (phrase, premier mot, dernier mot) : indices dans words.json
CUES = {
    1: [("AideSoin accompagne les équipes\nsoignantes d'EHPAD au quotidien,", 0, 9), ('de jour comme de nuit.', 10, 14)],
    2: [('Sur son téléphone,\nchacun retrouve son poste,', 0, 6), ('ses résidents et les soins\nde la journée.', 7, 14)],
    3: [('Pendant la tournée,\nun simple toucher valide le soin,', 0, 8), ("avec l'heure et le nom du soignant.", 9, 16)],
    4: [('Les transmissions ciblées\nsont partagées en temps réel,', 0, 7), ("et chacun voit\nce qu'il lui reste à lire.", 8, 17)],
    5: [(f'Repas, hydratation, élimination{NB}:', 0, 2), ('chaque surveillance se note\nen un instant,', 3, 9), ('au plus près du résident.', 10, 14)],
    6: [("Si une valeur dépasse les seuils\nfixés par l'établissement,", 0, 9), ("une alerte prévient l'équipe.", 10, 14)],
    7: [('Avant de partir, une liste rappelle\nce qui reste à faire,', 0, 10), ('pour bien préparer la relève.', 11, 15)],
    8: [("Sur ordinateur,\nl'encadrement organise le planning,", 0, 6), ('valide les échanges de postes\net suit les indicateurs du service.', 7, 17)],
    9: [('Même sans réseau,\nles saisies sont conservées,', 0, 6), ("et chacun n'accède qu'aux\ninformations utiles à son rôle.", 7, 17)],
    10: [('Avec AideSoin, moins de papier,\net plus de temps pour les résidents.', 0, 12), (f'Essayez la démo{NB}!', 13, 15)],
}
PRE, POST, GAP, MIN = 0.08, 0.30, 0.04, 1.2

words = json.load(open(os.path.join(HERE, 'words.json'), encoding='utf-8'))


def ts(t):
    ms = int(round(t * 1000))
    h, ms = divmod(ms, 3600000)
    m, ms = divmod(ms, 60000)
    s, ms = divmod(ms, 1000)
    return f'{h:02d}:{m:02d}:{s:02d}.{ms:03d}'


cues = []
for k in range(1, 11):
    w = words[f'voice{k:02d}.wav']
    for text, a, b in CUES[k]:
        cues.append({'k': k, 'text': text, 'start': VO_START[k] + w[a][0] - PRE, 'end': VO_START[k] + w[b][1] + POST})

# Pas de chevauchement, durée minimale, et jamais au-delà du changement de plan
for i, c in enumerate(cues):
    nxt = cues[i + 1]['start'] if i + 1 < len(cues) else None
    limit = min(nxt - GAP if nxt is not None else 1e9, CUT[c['k']])
    c['end'] = min(max(c['end'], c['start'] + MIN), limit)
    assert c['end'] - c['start'] >= 0.9, c
    for line in c['text'].split('\n'):
        assert len(line) <= 36, line

out = ['WEBVTT', '', 'NOTE', 'AideSoin — vidéo de démonstration : sous-titres en français.', '']
for i, c in enumerate(cues, 1):
    out += [str(i), f"{ts(c['start'])} --> {ts(c['end'])} {PLACE[c['k']]}", c['text'], '']
open(sys.argv[1], 'w', encoding='utf-8').write('\n'.join(out))
print(f'{len(cues)} sous-titres, de {ts(cues[0]["start"])} à {ts(cues[-1]["end"])}')
