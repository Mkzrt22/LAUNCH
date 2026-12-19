# Transcription de contrôle de la voix off (faster-whisper) : langue détectée, texte, mots peu sûrs
# Usage : asr.py <modèle, ex. large-v3-turbo> <fichier audio>…
import json
import os
import subprocess
import sys

import numpy as np
from faster_whisper import WhisperModel

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.environ.get('VIDEO_WORK') or os.path.join(HERE, 'work')  # dossier de travail (sources et fichiers produits)
MODELS = os.environ.get('WHISPER_MODELS') or os.path.join(WORK, 'whisper-models')


def load(path):
    # Décodage par ffmpeg (16 kHz mono) : évite l'incompatibilité de PyAV
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], check=True, capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


model_name = sys.argv[1]
files = sys.argv[2:]
model = WhisperModel(model_name, device="cpu", compute_type="int8", download_root=MODELS)
for f in files:
    # Détection de langue sans forcer le français, pour repérer un accent trop marqué
    segs, info = model.transcribe(load(f), language=None, word_timestamps=True, beam_size=5, vad_filter=False)
    words = []
    text = []
    for s in segs:
        text.append(s.text.strip())
        for w in s.words or []:
            words.append((round(w.start, 2), round(w.end, 2), w.word.strip(), round(w.probability, 2)))
    low = [w for w in words if w[3] < 0.6]
    print(json.dumps({
        "file": f.rsplit("/", 1)[-1],
        "lang": info.language,
        "lang_p": round(info.language_probability, 3),
        "text": " ".join(text),
        "first": words[0][0] if words else None,
        "last": words[-1][1] if words else None,
        "low_conf": low,
    }, ensure_ascii=False))
