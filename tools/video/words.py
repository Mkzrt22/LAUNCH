# Horodatage mot à mot de la voix off traitée (pour les sous-titres) : JSON sur la sortie standard
import json
import os
import subprocess
import sys

import numpy as np
from faster_whisper import WhisperModel


def load(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], check=True, capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.environ.get('VIDEO_WORK') or os.path.join(HERE, 'work')  # dossier de travail (sources et fichiers produits)
MODELS = os.environ.get('WHISPER_MODELS') or os.path.join(WORK, 'whisper-models')
model = WhisperModel('large-v3-turbo', device='cpu', compute_type='int8', download_root=MODELS)
out = {}
for f in sys.argv[1:]:
    segs, _ = model.transcribe(load(f), language='fr', word_timestamps=True, beam_size=5)
    words = []
    for s in segs:
        for w in s.words or []:
            words.append([round(w.start, 3), round(w.end, 3), w.word.strip()])
    out[f.rsplit('/', 1)[-1]] = words
print(json.dumps(out, ensure_ascii=False))
