# Préparation de la voix off : suppression du clic de fin, silences de début/fin ajustés,
# pauses internes trop longues raccourcies (coupe dans le silence, jamais d'étirement),
# puis export WAV 48 kHz mono.
# Usage : process_vo.py [dossier_prises] [dossier_sortie]
#   par défaut : <VIDEO_WORK>/sources/voix (voix01.mp3 … voix10.mp3) → <VIDEO_WORK>/vo
import json
import os
import subprocess
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.environ.get('VIDEO_WORK') or os.path.join(HERE, 'work')  # dossier de travail (sources et fichiers produits)
SR = 48000
# Phrase -> prise retenue (identifiants Higgsfield dans docs/VIDEO.md)
TAKES = {k: f'voix{k:02d}.mp3' for k in range(1, 11)}
HEAD = 0.04      # silence conservé avant la première syllabe (s)
TAIL = 0.18      # silence conservé après la dernière syllabe (s)
MAX_PAUSE = 0.5  # pause interne maximale (s)
KEEP_PAUSE = 0.42 # durée d'une pause raccourcie (s)
FRAME = 0.01
THRESH_DB = -46.0


def decode(path):
    # Recette « clic de fin » : on retire les 30 dernières ms et on fond la fin sur 60 ms
    raw = subprocess.run([
        'ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR),
        '-af', 'areverse,atrim=start=0.030,asetpts=N/SR/TB,afade=t=in:st=0:d=0.060,areverse',
        '-f', 'f32le', '-'], check=True, capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


def frames_db(x):
    n = int(SR * FRAME)
    m = len(x) // n
    rms = np.sqrt(np.mean(x[: m * n].reshape(m, n) ** 2, axis=1) + 1e-12)
    return 20 * np.log10(rms)


def process(x):
    db = frames_db(x)
    voiced = np.where(db > THRESH_DB)[0]
    first, last = voiced[0], voiced[-1]
    n = int(SR * FRAME)
    start = max(0, first * n - int(HEAD * SR))
    end = min(len(x), (last + 1) * n + int(TAIL * SR))
    # Repérage des pauses internes (suites de trames silencieuses entre first et last)
    cuts = []
    i = first
    while i <= last:
        if db[i] <= THRESH_DB:
            j = i
            while j <= last and db[j] <= THRESH_DB:
                j += 1
            dur = (j - i) * FRAME
            if dur > MAX_PAUSE:
                # On garde le début et la fin du silence, on retire le milieu
                keep_half = KEEP_PAUSE / 2
                cut_a = i * n + int(keep_half * SR)
                cut_b = j * n - int(keep_half * SR)
                peak = float(np.max(np.abs(x[cut_a:cut_b]))) if cut_b > cut_a else 0.0
                cuts.append((cut_a, cut_b, (round(dur, 3), round(20 * np.log10(peak + 1e-9), 1))))
            i = j
        else:
            i += 1
    pieces = []
    pos = start
    fade = int(0.008 * SR)
    for a, b, _ in cuts:
        seg = x[pos:a].copy()
        pieces.append(seg)
        pos = b
    pieces.append(x[pos:end].copy())
    # Petits fondus aux raccords (dans le silence, donc inaudibles)
    out = []
    for k, seg in enumerate(pieces):
        if k > 0 and len(seg) > fade:
            seg[:fade] *= np.linspace(0, 1, fade, dtype=np.float32)
        if k < len(pieces) - 1 and len(seg) > fade:
            seg[-fade:] *= np.linspace(1, 0, fade, dtype=np.float32)
        out.append(seg)
    y = np.concatenate(out)
    return y, [c[2] for c in cuts]


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(WORK, 'sources', 'voix')
    dst = sys.argv[2] if len(sys.argv) > 2 else os.path.join(WORK, 'vo')
    os.makedirs(dst, exist_ok=True)
    report = {}
    for line, name in TAKES.items():
        x = decode(f'{src}/{name}')
        y, cut = process(x)
        out = f'{dst}/voice{line:02d}.wav'
        pcm = (np.clip(y, -1, 1) * 32767).astype('<i2').tobytes()
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-', out],
                       input=pcm, check=True)
        report[line] = {'take': name, 'in': round(len(x) / SR, 3), 'out': round(len(y) / SR, 3), 'pauses_cut': cut}
    print(json.dumps(report, indent=1))


main()
