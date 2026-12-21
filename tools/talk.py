"""The game's voices: packs talk/script.txt into public/talk/<id>.mp3, from Kokoro and Fish Audio Drama 3.

A speaker with a `drama` line in the script is voiced by Drama 3: tools/talk_drama.py renders takes of its lines
and picks one of each, and this script masters the picks. Every line is also rendered with Kokoro, into
public/talk/kokoro/, which the game plays with ?voices=kokoro in the address: the set to compare against, and
the whole of a speaker that has no `drama` line.

Usage (with the Python of a Kokoro install, kokoro-onnx and misaki, at ../kokoro-tts or $KOKORO_DIR):
  ../kokoro-tts/.venv/bin/python tools/talk.py              render the lines that changed
  ../kokoro-tts/.venv/bin/python tools/talk.py --only radio one speaker, or ids that start with the text
  ../kokoro-tts/.venv/bin/python tools/talk.py --force      render every line again
  ../kokoro-tts/.venv/bin/python tools/talk.py --check      also transcribe every clip with whisper.cpp
                                                            (../whisper.cpp or $WHISPER_DIR) and list the
                                                            lines whose words differ
  ../kokoro-tts/.venv/bin/python tools/talk.py --preview    also write talk/preview.mp3: every line in order
  ../kokoro-tts/.venv/bin/python tools/talk.py --audition   write talk/audition/: other Kokoro voices and
                                                            pronunciations to compare by ear (AUDITION below)
  ../kokoro-tts/.venv/bin/python tools/talk.py --kokoro-missing   Kokoro for a Drama 3 line without a passing take

A voice is one of Kokoro's (am_adam) or a blend of them (am_onyx*0.5+am_adam*0.5): a blend is a voice of its own,
which helps when a stock voice is too recognisable or lacks something another has.

Each clip is clean speech: silence trimmed, set to -16 LUFS through a soft limiter, MP3 at 16 kHz mono.
The arcade effects are added in the browser (src/voice.js), so they can be tuned without rendering again.
talk/built.json remembers what each clip was rendered from; a clip whose line was removed is deleted.
"""
import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
KOKORO = Path(os.environ.get('KOKORO_DIR', ROOT.parent / 'kokoro-tts'))
WHISPER = Path(os.environ.get('WHISPER_DIR', ROOT.parent / 'whisper.cpp'))
SCRIPT = ROOT / 'talk' / 'script.txt'
BUILT = ROOT / 'talk' / 'built.json'
OUT = ROOT / 'public' / 'talk'
KOUT = OUT / 'kokoro'
REFS = ROOT / 'talk' / 'refs'             # <speaker>.flac and .txt: the clip Drama 3 clones a speaker from
DRAMA = ROOT / 'talk' / '.cache' / 'drama'   # takes and their checks, not in git
DRAMA_SETTINGS = {'temperature': 1.0, 'top_p': 1.0, 'top_k': 0}   # Fish Audio's recommended sampling
SR, OUT_SR, KBPS = 24000, 16000, '24k'
LUFS = -16.0
RENDER = 2   # raise to render everything again after a change to the trimming or the levels


def parse(path):
    """The script: {voice name: {kokoro, speed, gb, drama}}, [(id, voice name, text)] in file order, and
    {word: its spelling for Drama 3}."""
    voices, lines, cur, seen, respell = {}, [], None, set(), {}
    for n, raw in enumerate(path.read_text(encoding='utf-8').splitlines(), 1):
        s = raw.split('#')[0].strip() if raw.lstrip().startswith('#') or ' #' in raw else raw.strip()
        if not s:
            continue
        p = s.split()
        if p[0] == 'voice':
            if len(p) != 5 or p[4] not in ('us', 'gb'):
                sys.exit(f'{path.name}:{n}: voice NAME KOKORO SPEED us|gb')
            voices[p[1]] = {'kokoro': p[2], 'speed': float(p[3]), 'gb': p[4] == 'gb'}
        elif p[0] == 'drama':
            m = re.match(r'drama\s+(\w+):\s*(.*)$', s)
            if not m or m[1] not in voices:
                sys.exit(f'{path.name}:{n}: drama NAME: [direction], after the voice line of NAME')
            voices[m[1]]['drama'] = m[2].strip()
        elif p[0] == 'respell':
            if len(p) != 3:
                sys.exit(f'{path.name}:{n}: respell WORD SPELLING')
            respell[p[1].lower()] = p[2]
        elif p[0] == '==':
            cur = p[1]
            if cur not in voices:
                sys.exit(f'{path.name}:{n}: no voice called {cur}')
        else:
            m = re.match(r'([a-z0-9.]+):\s+(.+)$', s)
            if not m or cur is None:
                sys.exit(f'{path.name}:{n}: expected "id: text" after a "== VOICE" line')
            if m[1] in seen:
                sys.exit(f'{path.name}:{n}: the id {m[1]} is used twice')
            seen.add(m[1])
            lines.append((m[1], cur, m[2]))
    return voices, lines, respell


MARKUP = r'\[([^\]]+)\]\(/[^/]*/\)'   # misaki's [Word](/phonemes/)
DIRECTION = r'\[[^\]]*\](?!\()'         # [relieved]: how Drama 3 is to say what follows


def kokoro_text(text):
    """A line for Kokoro: no directions, which it would read out."""
    return ' '.join(re.sub(DIRECTION, ' ', text).split())


def spoken(text):
    """The words of a line: no directions, and [Word](/phonemes/) as the word."""
    return re.sub(MARKUP, r'\1', kokoro_text(text))


def drama_text(voice, text, respell):
    """What Drama 3 is given: a marked-up word in its respelling, and the speaker's direction in front unless the
    line starts with a direction of its own."""
    def word(m):
        w = respell.get(m[1].lower(), m[1])
        return w.capitalize() if m[1][0].isupper() else w
    t = re.sub(MARKUP, word, text)
    return t.strip() if re.match(DIRECTION, t.strip()) else (voice['drama'] + ' ' + t).strip()


def drama_ref(name):
    """(clip, transcript) of the speaker's reference, or None when it has not been designed yet."""
    f = REFS / f'{name}.flac'
    return (f, f.with_suffix('.txt').read_text(encoding='utf-8').strip()) if f.exists() and f.with_suffix('.txt').exists() else None


def drama_key(name, voice, text, respell):
    """The name of a line's takes in talk/.cache/drama: changes with the text, the direction and the reference."""
    ref = drama_ref(name)
    r = [hashlib.sha1(ref[0].read_bytes()).hexdigest(), ref[1]] if ref else None
    return hashlib.sha1(json.dumps([name, drama_text(voice, text, respell), r, DRAMA_SETTINGS, 1]).encode()).hexdigest()[:16]


def drama_pick(key):
    """The take tools/talk_drama.py picked for a line, if one passed its checks."""
    f = DRAMA / f'{key}.json'
    st = json.loads(f.read_text()) if f.exists() else {}
    w = DRAMA / f'{key}.s{st.get("pick")}.wav'
    return w if st.get('passed') and w.exists() else None


class TTS:
    def __init__(self):
        from kokoro_onnx import Kokoro
        from misaki import en, espeak
        self.k = Kokoro(str(KOKORO / 'kokoro-v1.0.onnx'), str(KOKORO / 'voices-v1.0.bin'))
        self.g2p = {gb: en.G2P(trf=False, british=gb, fallback=espeak.EspeakFallback(british=gb)) for gb in (False, True)}

    def style(self, spec):
        """The style of a voice, or of a blend: am_onyx*0.5+am_adam*0.5. The weights are scaled to add up to 1."""
        parts = [(p.split('*') + ['1'])[:2] for p in spec.split('+')]
        for name, _ in parts:
            if name not in self.k.voices:
                sys.exit(f'Kokoro has no voice called {name}')
        total = sum(float(w) for _, w in parts)
        return sum(self.k.get_voice_style(name) * (float(w) / total) for name, w in parts)

    def render(self, text, voice):
        phonemes, _ = self.g2p[voice['gb']](text)
        audio, sr = self.k.create(phonemes, voice=self.style(voice['kokoro']), speed=voice['speed'], is_phonemes=True)
        assert sr == SR, sr
        return np.asarray(audio, dtype=np.float32)


def trim(x):
    """Cut the silence at both ends down to a breath, with short fades so the cut does not click."""
    w = int(0.01 * SR)
    env = np.sqrt(np.convolve(x * x, np.ones(w) / w, mode='same'))
    on = np.nonzero(env > env.max() * 10 ** (-40 / 20))[0]   # within 40 dB of the loudest
    if not len(on):
        return np.zeros(0, np.float32)
    y = x[max(0, on[0] - int(0.015 * SR)):min(len(x), on[-1] + int(0.06 * SR))].copy()
    a, b = int(0.004 * SR), int(0.03 * SR)
    y[:a] *= np.linspace(0, 1, a, dtype=np.float32)
    y[-b:] *= np.linspace(1, 0, b, dtype=np.float32)
    return y


def loudness(x):
    """Integrated loudness (LUFS) by ffmpeg's ebur128. A short clip is repeated: the meter needs a few seconds."""
    gap = np.zeros(int(0.1 * SR), np.float32)
    one = np.concatenate([x, gap])
    y = np.tile(one, max(1, int(np.ceil(4 * SR / len(one)))))
    r = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', 'pipe:', '-af', 'ebur128', '-f', 'null', '-'],
                       input=y.tobytes(), capture_output=True)
    m = re.findall(r'I:\s+(-?[\d.]+) LUFS', r.stderr.decode())
    return float(m[-1]) if m else -20.0


def limit(x, knee=0.5):
    a = np.abs(x)
    over = a > knee
    y = x.copy()
    y[over] = np.sign(x[over]) * (knee + (0.97 - knee) * np.tanh((a[over] - knee) / (0.97 - knee)))
    return y


def master(x):
    """The clip at -16 LUFS through the limiter."""
    g = 10 ** ((LUFS - loudness(x)) / 20)
    for _ in range(2):
        g *= 10 ** ((LUFS - loudness(limit(x * g))) / 20)
    return limit(x * g)


def mp3(y, path):
    r = subprocess.run(['ffmpeg', '-y', '-hide_banner', '-loglevel', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', 'pipe:',
                        '-ar', str(OUT_SR), '-codec:a', 'libmp3lame', '-b:a', KBPS, str(path)], input=y.tobytes(), capture_output=True)
    if r.returncode:
        sys.exit(r.stderr.decode())


def decode(path, sr=SR):
    r = subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-i', str(path), '-f', 'f32le', '-ar', str(sr), '-ac', '1', 'pipe:'],
                       capture_output=True, check=True)
    return np.frombuffer(r.stdout, np.float32).copy()


# words that sound the same: whisper may write either, and so may split or join a compound (deck hand, medkit)
SAME = {'kway': 'key', 'quay': 'key', 'pier': 'peer', 'sight': 'site', 'berth': 'birth', 'c': 'sea', 'see': 'sea', 'ours': 'hours',
        'motorslup': 'motorsloop', 'sloup': 'sloop', "it's": 'its', 'breakwater': 'brakewater',
        '1': 'one', '2': 'two', '3': 'three', '7': 'seven'}


def words(s):
    """A line as whisper is expected to hear it: no brackets, case, punctuation or spaces, and one spelling per sound."""
    s = spoken(s).lower()
    return ''.join(SAME.get(w, w) for w in re.sub(r"[^a-z0-9' ]+", ' ', s).split())


def transcribe(path, model='ggml-base.en.bin'):
    """What whisper.cpp hears in a clip. A second of silence at each end helps it with one-word clips."""
    cli, mod = WHISPER / 'build' / 'bin' / 'whisper-cli', WHISPER / 'models' / model
    if not cli.exists() or not mod.exists():
        sys.exit(f'--check needs whisper.cpp built at {WHISPER} with models/{model} (or set WHISPER_DIR)')
    x = decode(path, 16000)
    pad = np.zeros(16000, np.float32)
    with tempfile.TemporaryDirectory() as d:
        wav = Path(d) / 'c.wav'
        subprocess.run(['ffmpeg', '-y', '-hide_banner', '-loglevel', 'error', '-f', 'f32le', '-ar', '16000', '-ac', '1', '-i', 'pipe:', str(wav)],
                       input=np.concatenate([pad, x, pad]).tobytes(), check=True)
        r = subprocess.run([str(cli), '-m', str(mod), '-f', str(wav), '-nt', '-np'], capture_output=True)
    return ' '.join(r.stdout.decode().split())


# Takes to compare by ear: for each group a text, and label -> (voice, speed, gb). Each is written to
# talk/audition/GROUP.LABEL.mp3 as clean speech. In the game with ?debug=1 on the dev server,
# sodiumQuay.audition('announcer.adam', 'announcer') plays one through a speaker's arcade effects.
QUAY = {'key': 'Quay', 'kway': '[Quay](/kwˈA/)', 'kay': '[Quay](/kˈA/)'}
AUDITION = {
    'announcer': ('Sodium {quay}! Stage one. {quay} seven. Reload! Warning! Hold your fire! Stage clear!', {
        'onyx-adam': ('am_onyx*0.5+am_adam*0.5', 0.88, False),   # in the game
        'adam': ('am_adam', 0.88, False),
        'onyx': ('am_onyx', 0.88, False),
        'michael': ('am_michael', 0.88, False),
        'lewis-adam': ('bm_lewis*0.5+am_adam*0.5', 0.88, False),
        'onyx-michael': ('am_onyx*0.6+am_michael*0.4', 0.88, False),
    }),
    'radio': ('Inspector, the Breakwater crew is inside the fence. Clear {quay} seven. Gunboat off the pier! Keep firing!', {
        'kore-emma': ('af_kore*0.5+bf_emma*0.5', 1.05, False),   # in the game
        'kore': ('af_kore', 1.05, False),
        'nicole-emma': ('af_nicole*0.4+bf_emma*0.6', 1.05, False),
        'alice-nova': ('bf_alice*0.5+af_nova*0.5', 1.05, True),
        'emma': ('bf_emma', 1.05, True),
        'heart': ('af_heart', 1.05, False),                       # the voice it had first
    }),
}


def audition():
    tts, out = TTS(), ROOT / 'talk' / 'audition'
    out.mkdir(parents=True, exist_ok=True)
    for f in out.glob('*.mp3'):
        f.unlink()
    for group, (text, takes) in AUDITION.items():
        for label, (spec, speed, gb) in takes.items():
            mp3(master(trim(tts.render(text.format(quay=QUAY['kway']), {'kokoro': spec, 'speed': speed, 'gb': gb}))), out / f'{group}.{label}.mp3')
    # the name of the game three ways, in the announcer's voice
    spec, speed, gb = AUDITION['announcer'][1]['onyx-adam']
    for label, word in QUAY.items():
        mp3(master(trim(tts.render(f'Sodium {word}! Stage one. {word} seven.', {'kokoro': spec, 'speed': speed, 'gb': gb}))), out / f'quay.{label}.mp3')
    print(f'{len(list(out.glob("*.mp3")))} clips in {out.relative_to(ROOT)}')


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('--only', help='a speaker, or the start of an id')
    ap.add_argument('--force', action='store_true')
    ap.add_argument('--check', action='store_true')
    ap.add_argument('--preview', action='store_true')
    ap.add_argument('--audition', action='store_true')
    ap.add_argument('--kokoro-missing', action='store_true', help='Kokoro for a Drama 3 line that has no passing take yet')
    args = ap.parse_args()
    if args.audition:
        return audition()

    voices, lines, respell = parse(SCRIPT)
    built = json.loads(BUILT.read_text()) if BUILT.exists() else {}
    KOUT.mkdir(parents=True, exist_ok=True)
    tts, made, lacking, by = None, 0, [], {}
    for lid, vn, text in lines:
        if args.only and vn != args.only and not lid.startswith(args.only):
            continue
        v, b, f = voices[vn], built.setdefault(lid, {}), OUT / f'{lid}.mp3'
        if 'kokoro' not in b:
            b.clear()   # a record from before there were two sets
        # Kokoro's clip, always: the set to compare against
        kv = {k: v[k] for k in ('kokoro', 'speed', 'gb')}
        kkey = hashlib.sha1(json.dumps([RENDER, kv, kokoro_text(text)]).encode()).hexdigest()[:12]
        kf = KOUT / f'{lid}.mp3'
        if args.force or not kf.exists() or b.get('kokoro', {}).get('key') != kkey:
            tts = tts or TTS()
            y = master(trim(tts.render(kokoro_text(text), kv)))
            mp3(y, kf)
            b['kokoro'] = {'key': kkey, 'voice': v['kokoro'], 'seconds': round(len(y) / SR, 2), 'lufs': round(loudness(y), 1), 'bytes': kf.stat().st_size}
            made += 1
            print(f'kokoro/{lid}: {b["kokoro"]["seconds"]} s, {b["kokoro"]["lufs"]} LUFS ({v["kokoro"]})')
        # the game's clip: Drama 3's picked take, or Kokoro's clip again
        pick = drama_pick(drama_key(vn, v, text, respell)) if v.get('drama') is not None else None
        if v.get('drama') is not None and pick is None:
            lacking.append(lid)
            if not args.kokoro_missing:
                continue
        if pick is not None:
            gkey = hashlib.sha1(json.dumps([RENDER, hashlib.sha1(pick.read_bytes()).hexdigest()]).encode()).hexdigest()[:12]
            if args.force or not f.exists() or b.get('game', {}).get('key') != gkey:
                y = master(trim(decode(pick)))
                mp3(y, f)
                b['game'] = {'key': gkey, 'voice': 'Drama 3', 'take': pick.name, 'seconds': round(len(y) / SR, 2), 'lufs': round(loudness(y), 1), 'bytes': f.stat().st_size}
                made += 1
                print(f'{lid}: {b["game"]["seconds"]} s, {b["game"]["lufs"]} LUFS (Drama 3, {pick.name})')
        elif args.force or not f.exists() or b.get('game', {}).get('key') != 'kokoro:' + kkey:
            shutil.copyfile(kf, f)
            b['game'] = {**b['kokoro'], 'key': 'kokoro:' + kkey}
        by[b['game']['voice'] == 'Drama 3'] = by.get(b['game']['voice'] == 'Drama 3', 0) + 1
    ids = {lid for lid, _, _ in lines}
    for d in (OUT, KOUT):
        for f in d.glob('*.mp3'):
            if f.stem not in ids:
                f.unlink()
                print(f'{f.relative_to(OUT)}: removed, no longer in the script')
    built = {k: built[k] for k in sorted(built) if k in ids}
    BUILT.write_text(json.dumps(built, indent=1) + '\n')
    missing = [lid for lid in sorted(ids) if not (OUT / f'{lid}.mp3').exists()]
    total = sum(f.stat().st_size for f in OUT.glob('*.mp3'))
    ktotal = sum(f.stat().st_size for f in KOUT.glob('*.mp3'))
    print(f'{made} rendered. The game: {len(ids) - len(missing)} of {len(ids)} clips in {OUT.relative_to(ROOT)}, {total / 1024:.0f} KB '
          f'({by.get(True, 0)} by Drama 3, {by.get(False, 0)} by Kokoro). Kokoro\'s set: {len(list(KOUT.glob("*.mp3")))} clips, {ktotal / 1024:.0f} KB'
          + (f'; missing: {" ".join(missing)}' if missing else ''))
    if lacking:
        print(f'{len(lacking)} Drama 3 lines have no passing take: {" ".join(lacking)}. '
              + ('They are Kokoro\'s for now.' if args.kokoro_missing else 'Run tools/talk_drama.py, or give --kokoro-missing.'))

    if args.preview:
        gap = np.zeros(int(0.35 * SR), np.float32)
        x = np.concatenate([c for lid, _, _ in lines if (OUT / f'{lid}.mp3').exists() for c in (decode(OUT / f'{lid}.mp3'), gap)])
        mp3(x, ROOT / 'talk' / 'preview.mp3')
        print(f'talk/preview.mp3: {len(x) / SR:.0f} s')

    if args.check:
        bad = 0
        for lid, vn, text in lines:
            if args.only and vn != args.only and not lid.startswith(args.only):
                continue
            if not (OUT / f'{lid}.mp3').exists():
                continue
            heard = transcribe(OUT / f'{lid}.mp3')
            if words(heard) != words(text):
                bad += 1
                print(f'DIFFERS {lid} ({vn}): wrote "{spoken(text)}", whisper heard "{heard}"')
        print(f'whisper: {bad} lines differ' if bad else 'whisper: every line heard as written')
    if lacking and not args.kokoro_missing:
        sys.exit(1)


if __name__ == '__main__':
    main()
