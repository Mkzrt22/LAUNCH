# Montage de la vidéo de démonstration : scènes, fondus enchaînés, titres animés, voix off et musique.
# Usage : compose.py <sortie> [--preview SECONDES] [--audio-only]
#   écrit <sortie>.master.mov (H.264 qualité maître, son PCM) et <sortie>.audio.wav
import json
import math
import os
import subprocess
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.environ.get('VIDEO_WORK') or os.path.join(HERE, 'work')  # dossier de travail (sources et fichiers produits)
FPS = 30
W, H = 1920, 1080
SR = 48000
XF = 0.4  # durée des fondus enchaînés (s)

LAYOUT = json.load(open(f'{WORK}/layers/layout.json'))
PHONE, DESK = LAYOUT['PHONE'], LAYOUT['DESK']


def probe_duration(path):
    return float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path],
                                capture_output=True, check=True, text=True).stdout)


# ── Chronologie : chaque scène suit sa phrase de voix off ──────────────────
DUR = {k: probe_duration(f'{WORK}/vo/voice{k:02d}.wav') for k in range(1, 11)}
LEAD, TAIL = 0.30, 0.45
VO_START, CUT = {}, {}
for k in range(1, 11):
    VO_START[k] = 2.70 if k == 1 else CUT[k - 1] + (0.5 if k == 10 else LEAD)
    CUT[k] = VO_START[k] + DUR[k] + TAIL
END = VO_START[10] + DUR[10] + 3.4
BEGIN = {k: (0.0 if k == 1 else CUT[k - 1]) for k in range(1, 11)}
FINISH = {k: (END if k == 10 else CUT[k]) for k in range(1, 11)}

PHONE_CLIPS = {2: 'accueil', 3: 'tournee', 4: 'transmissions', 5: 'surveillance', 6: 'alertes', 7: 'fin-de-poste', 9: 'hors-ligne'}
DESK_SWITCH = 6.2  # bascule planning → pilotage dans la scène 8 (s)


def ease(x):
    x = min(1.0, max(0.0, x))
    return 1 - (1 - x) ** 3


def smooth(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


# ── Calques ───────────────────────────────────────────────────────────────
def rgba(name):
    return np.asarray(Image.open(f'{WORK}/layers/{name}.png').convert('RGBA'))


class Overlay:
    def __init__(self, name):
        a = rgba(name)
        ys, xs = np.where(a[..., 3] > 0)
        self.y0, self.y1, self.x0, self.x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        crop = a[self.y0:self.y1, self.x0:self.x1].astype(np.float32) / 255.0
        self.alpha = crop[..., 3:4]
        self.rgb = crop[..., :3] * self.alpha

    def draw(self, dst, opacity=1.0, dy=0):
        if opacity <= 0.002:
            return
        y0, y1 = self.y0 + dy, self.y1 + dy
        sy0, sy1 = 0, self.y1 - self.y0
        if y0 < 0:
            sy0, y0 = -y0, 0
        if y1 > H:
            sy1 -= y1 - H
            y1 = H
        region = dst[y0:y1, self.x0:self.x1].astype(np.float32) / 255.0
        a = self.alpha[sy0:sy1] * opacity
        out = region * (1 - a) + self.rgb[sy0:sy1] * opacity
        dst[y0:y1, self.x0:self.x1] = np.clip(out * 255 + 0.5, 0, 255).astype(np.uint8)


BG_PHONE = rgba('bg-phone')[..., :3].copy()
BG_DESK = rgba('bg-desk')[..., :3].copy()
OVER_PHONE = Overlay('over-phone')
OVER_DESK = Overlay('over-desk')
TEXT = {k: Overlay(f'text-s{k}') for k in range(2, 10)}
TEXT_INTRO = Overlay('text-intro')
TEXT_OUTRO = Overlay('text-outro')


# ── Lecture des séquences ─────────────────────────────────────────────────
class Clip:
    def __init__(self, path, w, h, vf, hold_start=0.0):
        self.p = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', path, '-map', '0:v:0', '-vf', vf, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
                                  stdout=subprocess.PIPE)
        self.w, self.h, self.size = w, h, w * h * 3
        self.idx, self.last, self.eof = -1, None, False
        self.hold = int(round(hold_start * FPS))

    def frame(self, i):
        j = max(0, i - self.hold)
        while self.idx < j and not self.eof:
            buf = self.p.stdout.read(self.size)
            if len(buf) < self.size:
                self.eof = True
                break
            self.last = np.frombuffer(buf, np.uint8).reshape(self.h, self.w, 3)
            self.idx += 1
        return self.last

    def close(self):
        # Lecture interrompue volontairement : arrêt immédiat, sans message « Broken pipe »
        self.p.kill()
        self.p.stdout.close()
        self.p.wait()


CLIPS = {}


def clip(key):
    if key not in CLIPS:
        if key == 'intro':
            CLIPS[key] = Clip(f'{WORK}/sources/ouverture.mp4', W, H, f'framerate={FPS},scale={W}:{H}:flags=lanczos', hold_start=1.6)
        elif key == 'outro':
            CLIPS[key] = Clip(f'{WORK}/sources/fin.mp4', W, H, f'framerate={FPS},scale={W}:{H}:flags=lanczos', hold_start=0.6)
        elif key in ('planning', 'pilotage'):
            CLIPS[key] = Clip(f'{WORK}/rec/{key}.mp4', DESK['contentW'], DESK['contentH'], f'fps={FPS}')
        else:
            CLIPS[key] = Clip(f'{WORK}/rec/{key}.mp4', PHONE['screenW'], PHONE['appH'], f'fps={FPS}')
    return CLIPS[key]


def release(key):
    if key in CLIPS:
        CLIPS.pop(key).close()


def text_anim(lt, delay=0.15, dur=0.5, rise=18):
    k = ease((lt - delay) / dur)
    return k, int(round(rise * (1 - k)))


# ── Rendu d'une scène à l'instant local lt ────────────────────────────────
def render(k, lt):
    li = max(0, int(round(lt * FPS)))
    if k == 1:
        f = clip('intro').frame(li).copy()
        o, dy = text_anim(lt, delay=0.45, dur=0.8, rise=22)
        TEXT_INTRO.draw(f, o, dy)
        return f
    if k == 10:
        f = clip('outro').frame(li).copy()
        o, dy = text_anim(lt, delay=0.55, dur=0.8, rise=22)
        TEXT_OUTRO.draw(f, o, dy)
        return f
    if k == 8:
        f = BG_DESK.copy()
        x, y = DESK['contentX'], DESK['contentY']
        hx = 0.175
        if lt < DESK_SWITCH + hx:
            a = clip('planning').frame(li)
        if lt > DESK_SWITCH - hx:
            b = clip('pilotage').frame(max(0, int(round((lt - DESK_SWITCH + hx) * FPS))))
        if lt <= DESK_SWITCH - hx:
            shot = a
        elif lt >= DESK_SWITCH + hx:
            shot = b
            release('planning')
        else:
            w = smooth((lt - (DESK_SWITCH - hx)) / (2 * hx))
            shot = (a.astype(np.float32) * (1 - w) + b.astype(np.float32) * w + 0.5).astype(np.uint8)
        f[y:y + DESK['contentH'], x:x + DESK['contentW']] = shot
        OVER_DESK.draw(f)
        o, dy = text_anim(lt)
        TEXT[8].draw(f, o, dy)
        return f
    f = BG_PHONE.copy()
    shot = clip(PHONE_CLIPS[k]).frame(li)
    x, y = PHONE['appX'], PHONE['appY']
    f[y:y + PHONE['appH'], x:x + PHONE['screenW']] = shot
    OVER_PHONE.draw(f)
    o, dy = text_anim(lt)
    TEXT[k].draw(f, o, dy)
    return f


def frame_at(t):
    active = [k for k in range(1, 11) if BEGIN[k] - XF / 2 <= t < FINISH[k] + XF / 2]
    if len(active) == 1:
        k = active[0]
        return render(k, t - BEGIN[k])
    a, b = active[0], active[-1]
    w = smooth((t - (BEGIN[b] - XF / 2)) / XF)
    fa = render(a, t - BEGIN[a]).astype(np.float32)
    fb = render(b, t - BEGIN[b]).astype(np.float32)
    return (fa * (1 - w) + fb * w + 0.5).astype(np.uint8)


def keys_of(k):
    return {1: ['intro'], 10: ['outro'], 8: ['planning', 'pilotage']}.get(k, [PHONE_CLIPS.get(k)])


# ── Audio : voix off posée sur la chronologie, musique atténuée sous la voix ─
def decode(path, ch):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', str(ch), '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, ch).copy()


def build_audio(path):
    n = int(math.ceil(END * SR))
    voice = np.zeros(n, np.float32)
    for k in range(1, 11):
        v = decode(f'{WORK}/vo/voice{k:02d}.wav', 1)[:, 0]
        # Même niveau pour toutes les phrases (RMS des passages parlés)
        frames = v[: len(v) // 480 * 480].reshape(-1, 480)
        rms = np.sqrt((frames ** 2).mean(axis=1))
        voiced = rms[rms > rms.max() * 0.1]
        g = 0.1 / float(np.sqrt((voiced ** 2).mean()))
        s = int(round(VO_START[k] * SR))
        voice[s:s + len(v)] += v[: n - s] * g
    music = decode(f'{WORK}/sources/musique.mp3', 2)[:n]
    if len(music) < n:
        music = np.vstack([music, np.zeros((n - len(music), 2), np.float32)])
    t = np.arange(n) / SR
    duck_a, duck_b = VO_START[1] - 0.5, VO_START[10] + DUR[10] + 0.25
    free_db, duck_db = -6.5, -17.0
    pts_t = [0, duck_a, duck_a + 0.6, duck_b, duck_b + 0.8, END]
    pts_g = [free_db, free_db, duck_db, duck_db, free_db, free_db]
    gain = 10 ** (np.interp(t, pts_t, pts_g) / 20)
    fade = np.clip((END - t) / 1.2, 0, 1)  # fondu final
    mix = music * (gain * fade)[:, None] + voice[:, None]
    pcm = (np.clip(mix, -1, 1) * 32767).astype('<i2').tobytes()
    raw_path = path + '.raw.wav'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '2', '-i', '-', raw_path], input=pcm, check=True)
    # Normalisation du volume (deux passes, linéaire) : −16 LUFS, crête −1,5 dBTP
    meas = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', raw_path, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-'],
                          capture_output=True, text=True).stderr
    j = json.loads(meas[meas.rindex('{'):meas.rindex('}') + 1])
    af = (f"loudnorm=I=-16:TP=-1.5:LRA=11:linear=true:measured_I={j['input_i']}:measured_TP={j['input_tp']}:"
          f"measured_LRA={j['input_lra']}:measured_thresh={j['input_thresh']}:offset={j['target_offset']}")
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', raw_path, '-af', af, '-ar', str(SR), path], check=True)
    return j


def main():
    out = sys.argv[1]
    preview = None
    if '--preview' in sys.argv:
        preview = float(sys.argv[sys.argv.index('--preview') + 1])
    audio = out + '.audio.wav'
    stats = build_audio(audio)
    print('chronologie :', json.dumps({'vo_start': {k: round(v, 2) for k, v in VO_START.items()}, 'cuts': {k: round(v, 2) for k, v in CUT.items()}, 'end': round(END, 2)}))
    print('audio mesuré avant normalisation :', stats['input_i'], 'LUFS')
    if '--audio-only' in sys.argv:
        return
    total = int(round((preview or END) * FPS))
    enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                            '-i', audio, '-map', '0:v', '-map', '1:a', '-shortest',
                            '-c:v', 'libx264', '-preset', 'slow', '-crf', '12', '-pix_fmt', 'yuv420p',
                            '-c:a', 'pcm_s16le', out + '.master.mov'], stdin=subprocess.PIPE)
    done = set()
    for i in range(total):
        t = i / FPS
        enc.stdin.write(frame_at(t).tobytes())
        for k in range(1, 11):
            if k not in done and t > FINISH[k] + XF:
                for key in keys_of(k):
                    release(key)
                done.add(k)
        if i % 300 == 0:
            print(f'  image {i}/{total}', flush=True)
    enc.stdin.close()
    enc.wait()
    for key in list(CLIPS):
        release(key)
    print('maître écrit :', out + '.master.mov')


main()
