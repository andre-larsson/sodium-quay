"""The game's Drama 3 voices: designs a voice for each speaker that has a `drama` line in talk/script.txt, then
renders takes of that speaker's lines with Fish Audio Drama 3, checks each take, and picks one, for tools/talk.py
to pack. Adapted from the same tools of hotwire-bay-2.

Usage (with the Python of a Drama 3 install, ../drama3-tts or $DRAMA3_DIR, and whisper.cpp at ../whisper.cpp):
  ../drama3-tts/.venv/bin/python tools/talk_drama.py --design            a voice for each speaker that has none
  ../drama3-tts/.venv/bin/python tools/talk_drama.py --design --only radio --redo   design one again
  ../drama3-tts/.venv/bin/python tools/talk_drama.py --use announcer=3   take candidate 3 as the announcer
  ../drama3-tts/.venv/bin/python tools/talk_drama.py                     takes for every line that lacks them
  ../drama3-tts/.venv/bin/python tools/talk_drama.py --only radio        one speaker
  ../drama3-tts/.venv/bin/python tools/talk_drama.py --report            what has a take, and what failed and why
  ../drama3-tts/.venv/bin/python tools/talk_drama.py --recheck           check the takes again and pick again
  ... --queue DIR      use a Drama 3 that is already loaded: `say.py --queue DIR > DIR/../say.out`
Then pack: ../kokoro-tts/.venv/bin/python tools/talk.py

Drama 3 needs the whole GPU and about 36 GB of free RAM, and takes 5 to 8 minutes to load, so this script keeps
one say.py loaded and hands it one batch of takes after another.

A voice (--design). Drama 3 has no fixed voices: it casts one from a description (DESIGN below), a different one
for each seed, and it clones a voice from a clip, copying the clip's delivery too. So each speaker gets a
reference clip: a line in character, in the delivery its game lines need. --design renders --seeds candidates
from the description, drops any that whisper does not hear word for word, that squeal or run on, clones a few of
the speaker's game lines from each of the rest, and keeps the candidates whose clones say their words and are
still that voice. Of those it takes the one whose clones stay closest to it; for a speaker marked low, the
one whose cloned lines are lowest in pitch, of those nearly as close. It writes talk/refs/<speaker>.flac and .txt, and, to judge by ear,
talk/audition/drama/: every candidate with its cloned lines, and index.html to play them. The pick is made by
measurement, so it is provisional: --use SPEAKER=SEED takes another candidate.

Takes. Every line gets --seeds takes (4), each cloned from the speaker's reference with the speaker's direction
in front. A take passes when:
  words   whisper (large-v3-turbo) hears the words of the line. A word the script respells (Quay, said "kway")
          must be heard with its kw sound: "key" fails
  length  it ends before the length cap, with no long sound before the first word or after the last, and is
          not much longer than its words need
  squeal  no whistle (one loud pure tone) longer than SQUEAL_MAX
  voice   it sounds at least VOICE_MIN like the reference (WavLM speaker vectors; lower for the short lines,
          on which the vectors are unsteady)
Of the passing takes, those that whisper's small model (base.en, harder of hearing) hears right too come first,
and of those the pick is the take most like the reference. A line with no passing take keeps its best one as a note,
and tools/talk.py does not pack it: change the line, or render more seeds.
Takes and checks live in talk/.cache/drama (not in git): <key>.s<seed>.wav and <key>.json.
"""
import argparse
import difflib
import html
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from talk import DRAMA, DRAMA_SETTINGS, REFS, ROOT, SCRIPT, drama_key, drama_ref, drama_text, parse, spoken  # noqa: E402

DRAMA3 = Path(os.environ.get('DRAMA3_DIR', ROOT.parent / 'drama3-tts'))
WHISPER = Path(os.environ.get('WHISPER_DIR', ROOT.parent / 'whisper.cpp'))
AUDITION = ROOT / 'talk' / 'audition' / 'drama'
SQUEAL_MAX, TAIL_MAX, HEAD_MAX = 0.2, 0.8, 0.8
VOICE_MIN, VOICE_MIN_SHORT, SHORT = 0.75, 0.55, 1.5   # SHORT: seconds of speech below which the lower limit holds
STAY_MIN = 0.7

# The cast. For each speaker: the scene, the name it is cast under, whether to prefer a low voice, the game lines
# the candidates are tried on, and one or more styles: a label, the description Drama 3 casts the voice from, and
# a reference line in character. Every later line copies the reference's delivery, so it is written as the
# game's lines are: short calls. Candidate s is of style (s - 1) % the number of styles, so two styles alternate.
ARCADE = 'Scene: an arcade hall in the nineteen-nineties. A light-gun shooting game plays, and its announcer calls out every event of the game over loud music.'
YARD = 'Scene: a gunfight at night in a frozen container port. Voices shout across the yard, between the stacks.'
DESIGN = {
    'announcer': {'scene': ARCADE, 'cast': 'Announcer', 'low': True, 'try': ['title', 'reload', 'stage.1', 'warning'], 'styles': [
        # the first six candidates were of the ring style only: all of them shouted at 270 to 340 Hz, and squealed
        ('deep', 'the announcer voice of an arcade game: a man with a very deep, resonant bass voice, like the narrator of a film trailer. He speaks slowly, '
                 'with great weight and authority, firm and commanding, and he never shouts or raises his pitch',
         '[very deep, slow, commanding] Welcome, inspector. [firm] Take aim. Good shot. [with weight] Stage clear. [grand] The port is secured.'),
        ('ring', 'the announcer of an arcade game, a big man with a huge, deep, gravelly voice, like a ring announcer at a title fight: '
                 'booming, slow and theatrical, every word punched and drawn out',
         '[booming, drawn out] Welcome, inspector! [punchy] Take aim! Good shot! [louder] Stage clear! [triumphant] The port is secured!')]},
    # The second announcer (2026-12-21): she calls what happens in play. She must not sound like port control, the
    # other woman, who is low, dry and hoarse on a radio: so a clear, bright voice, or a cool one that is smooth.
    'announcer2': {'scene': 'Scene: an arcade hall in the nineteen-nineties. A light-gun shooting game plays, and its two announcers, a man and a woman, '
                            'call out the events of the game over loud music. This is the woman.',
                   'cast': 'Announcer', 'low': False, 'try': ['holdfire.2', 'med', 'reload.1', 'combo.5.2'], 'styles': [
        ('caller', 'the second announcer of an arcade game: a woman in her thirties with a clear, bright, confident voice, like a sports commentator. '
                   'She calls each event short, sharp and punchy, with energy, and she never screams or squeals',
         '[crisp, confident] Reload! First aid! Carbine! [sharp, stern] Hold your fire! That\'s a worker! [bright, impressed] Nice shot! Unstoppable!'),
        ('cool', 'the second announcer of an arcade game: a woman with a smooth, cool, low alto voice, like a late-night radio host. Every word lands firm '
                 'and clear, unhurried and sure of herself, and she never shouts',
         '[cool, firm] Reload. First aid. Carbine. [sharp, stern] Hold your fire! That\'s a worker! [low, impressed] Nice shot. Unstoppable.')]},
    'radio': {'scene': 'Scene: the control room of a container port at night, during a raid. The dispatcher talks to an inspector out in the yard, over a hand-held radio.',
              'cast': 'Dispatch', 'low': True, 'try': ['radio.s3', 'radio.half', 'radio.over'], 'styles': [
        ('dispatcher', 'a port-control dispatcher, a woman in her forties with a low, dry, slightly hoarse voice, clipped, fast and urgent, used to giving orders over a radio',
         '[clipped, urgent] Inspector, this is port control. The Breakwater crew is inside the fence. [firmly] Move up the lane and check every container. Do not let them reach the freighter.')]},
    'raider': {'scene': YARD, 'cast': 'Raider', 'low': False, 'try': ['raid.see.1', 'raid.nade', 'raid.down.2'], 'styles': [
        ('raider', 'an armed raider in his thirties with a rough, hoarse voice, shouting across the yard, angry and out of breath',
         '[shouting] There he is! By the containers! [yelling] Open fire! [angry] Don\'t let the inspector through! Move, move!')]},
    'heavy': {'scene': YARD, 'cast': 'Bruiser', 'low': True, 'try': ['heavy.see.1', 'heavy.see.2', 'heavy.armor'], 'styles': [
        # the bruiser style alone shouted its game lines at 330 to 370 Hz: no lower than the other raiders
        ('growl', 'a huge raider in heavy armour, a giant of a man with a very deep, low, growling bass voice. He is slow, calm and menacing, sure of himself, '
                  'and he never shouts or raises his pitch',
         '[low, menacing growl] Out of my way. [slow, mocking] You picked the wrong pier, inspector. [deep, threatening] Nobody gets past me. Nobody.'),
        ('bruiser', 'a huge raider in heavy armour, a giant of a man with a very deep, slow, growling voice, loud and sure of himself, with an English accent',
         '[growling, loud] Out of my way! [mocking] You picked the wrong pier, inspector. [shouting] Nobody gets past me! Nobody!')]},
    'worker': {'scene': YARD, 'cast': 'Docker', 'low': False, 'try': ['w1.see.1', 'w1.see.2', 'w1.safe'], 'styles': [
        ('docker', 'a dock worker in his fifties caught in the gunfight, terrified, breathless and pleading, his voice cracking',
         '[terrified, pleading] Don\'t shoot! Please, don\'t shoot! [desperate] I work here! I only drive the forklift! [relieved] Thank you. Thank you, inspector!')]},
    'worker2': {'scene': YARD, 'cast': 'Crane operator', 'low': False, 'try': ['w2.see.1', 'w2.see.2', 'w2.safe'], 'styles': [
        ('operator', 'a young woman who works the cranes, caught in the gunfight, frightened and breathless, her voice high and shaking',
         '[frightened, pleading] Don\'t shoot! Please, I work here! [desperate] I\'m only the crane operator! [relieved] Oh, thank you. Thank you!')]},
}


def style(v, s):
    """(label, description, reference line) of candidate s of speaker v."""
    st = DESIGN[v]['styles']
    return st[(s - 1) % len(st)]


# ---- the checks -----------------------------------------------------------------
# words that sound the same: whisper may write either, and may split or join a compound
SAME = {'pier': 'peer', 'sight': 'site', 'berth': 'birth', 'c': 'sea', 'see': 'sea', 'ours': 'hours', 'motorslup': 'motorsloop',
        'sloup': 'sloop', "it's": 'its', 'breakwater': 'brakewater', 'harbour': 'harbor', '1': 'one', '2': 'two', '3': 'three', '7': 'seven',
        'ok': 'okay', 'grenades': 'grenade', "i'm": 'im', 'theyve': "they've", 'youre': "you're"}
KEY = {'key', 'keys', 'kee', 'ki', 'keith', 'q'}             # the dictionary's "quay": a fail
KW = re.compile(r'^(kw|qu|qw|cw)[aeiy]')                      # "kway", "quay", "quai", "kwei", "quake"...


def tokens(text, respelled=()):
    """A line as whisper is expected to hear it. With respelled words in the line, a word with a kw sound (Quay,
    said "kway") becomes <kw>, and stays itself if heard as "key". Another respelled word (Motorslup) is in SAME."""
    out = []
    for w in re.findall(r"[a-z0-9']+", re.sub(r'\[[^\]]*\]|\([^)]*\)|\*[^*]*\*', ' ', text.lower()).replace('’', "'").replace('-', ' ')):
        w = w.strip("'")
        if not w:
            continue
        if respelled and KW.match(w) and w not in ('quite', 'quick', 'quiet', 'question', 'queen'):
            out.append('<kw>')
        elif respelled and w in KEY:
            out.append('<key>')
        else:
            out.append(SAME.get(w, w))
    return out


def word_errors(script, heard, respelled=()):
    a, b = tokens(script, respelled), tokens(heard, respelled)
    if ''.join(a) == ''.join(b):   # "deck hand" heard as "deckhand"
        return 0, []
    errs, notes = 0, []
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(a=a, b=b, autojunk=False).get_opcodes():
        if op != 'equal':
            errs += max(i2 - i1, j2 - j1)
            notes.append(f'{" ".join(a[i1:i2]) or "-"} > {" ".join(b[j1:j2]) or "-"}')
    return errs, notes


def load16(wav):
    r = subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-i', str(wav), '-f', 'f32le', '-ar', '16000', '-ac', '1', 'pipe:'],
                       capture_output=True, check=True)
    return np.frombuffer(r.stdout, np.float32).copy()


def squeal(x, sr=16000):
    """The longest loud whistle, in seconds: 40 ms Hann frames, 20 ms apart, in which one pure tone above 1200 Hz
    holds most of the energy. A shout is loud and high too, but its energy is spread over many harmonics: the
    check hotwire-bay-2 used (high and tonal) failed nearly every shouted candidate here."""
    x = np.asarray(x, np.float64)
    if not len(x) or np.abs(x).max() <= 0:
        return 0.0
    x = x / np.abs(x).max()
    n, h = int(0.040 * sr), int(0.020 * sr)
    if len(x) < n:
        return 0.0
    win, f = np.hanning(n), np.fft.rfftfreq(n, 1 / sr)
    frames = np.stack([x[s:s + n] * win for s in range(0, len(x) - n + 1, h)])
    rms = np.sqrt((frames ** 2).mean(1))
    p = np.abs(np.fft.rfft(frames, axis=1)) ** 2 + 1e-20
    k = p.argmax(1)
    near = np.abs(np.arange(p.shape[1])[None, :] - k[:, None]) <= 2   # the peak and the two bins either side
    pure = (p * near).sum(1) / p.sum(1)
    bad = (rms > 0.08) & (f[k] > 1200) & (pure > 0.6)
    best = cur = 0
    for b in bad:
        cur = cur + 1 if b else 0
        best = max(best, cur)
    return best * h / sr


def pitch(x, sr=16000):
    """The median pitch of the voiced frames, in Hz, or 0: the first strong peak of the autocorrelation of 64 ms
    Hann frames, between 55 and 450 Hz. Rough: on a creaky or shouted voice it can be an octave out (pYIN was
    worse), so it only breaks ties between candidates, and the spectrogram is the better witness."""
    x = np.asarray(x, np.float64)
    n, h, lo, hi = 1024, 256, sr // 450, sr // 55
    if len(x) < n:
        return 0.0
    win = np.hanning(n)
    wac = np.fft.irfft(np.abs(np.fft.rfft(win, 2 * n)) ** 2)[:hi + 2]
    peak, f0 = np.abs(x).max(), []
    for s in range(0, len(x) - n, h):
        fr = x[s:s + n]
        if np.sqrt((fr ** 2).mean()) < 0.06 * peak:
            continue
        fr = (fr - fr.mean()) * win
        ac = np.fft.irfft(np.abs(np.fft.rfft(fr, 2 * n)) ** 2)[:hi + 2] / wac
        if ac[0] <= 0:
            continue
        ac = ac / ac[0]
        seg = ac[lo:hi + 1]
        m = seg.max()
        if m < 0.5:
            continue
        for k in range(lo + 1, hi):   # the first local peak nearly as high as the highest
            if ac[k] >= 0.9 * m and ac[k] >= ac[k - 1] and ac[k] >= ac[k + 1]:
                f0.append(sr / k)
                break
    return float(np.median(f0)) if f0 else 0.0


class Voices:
    """WavLM speaker vectors, on the CPU (the GPU is Drama 3's)."""
    def __init__(self):
        os.environ.setdefault('HF_HUB_OFFLINE', '1')
        import torch
        from transformers import AutoFeatureExtractor, WavLMForXVector
        torch.set_num_threads(8)
        self.torch = torch
        self.fe = AutoFeatureExtractor.from_pretrained('microsoft/wavlm-base-plus-sv')
        self.net = WavLMForXVector.from_pretrained('microsoft/wavlm-base-plus-sv').eval()
        self.refs = {}

    def emb(self, x):
        if len(x) < 8000:   # the net needs a little length: a one-word take is padded with silence
            x = np.concatenate([x, np.zeros(8000 - len(x), np.float32)])
        with self.torch.inference_mode():
            e = self.net(**self.fe(x, sampling_rate=16000, return_tensors='pt')).embeddings[0]
        return (e / e.norm()).numpy()

    def ref(self, name):
        if name not in self.refs:
            r = drama_ref(name)
            self.refs[name] = self.emb(load16(r[0])) if r else None
        return self.refs[name]


PAD = 0.5   # seconds of silence at either end for whisper, which helps it with one-word clips


def whisper(wavs, tmp, model='large-v3-turbo'):
    """Word by word, with times in the clip: {wav: (text, [(word, t0, t1), ...])}. With the small model base.en,
    the second and harder-of-hearing listener, the times are rough."""
    out, todo = {}, []
    tmp.mkdir(parents=True, exist_ok=True)
    for w in wavs:
        w16 = tmp / (Path(w).stem + '.16k.wav')
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', str(w), '-af', f'adelay={int(PAD * 1000)},apad=pad_dur={PAD}', '-ar', '16000', '-ac', '1', str(w16)], check=True)
        todo.append((w, w16))
    if not todo:
        return out
    cmd = [str(WHISPER / 'build/bin/whisper-cli'), '-m', str(WHISPER / f'models/ggml-{model}.bin'), '-l', 'en', '-t', '16',
           '-np', '-ml', '1', '-sow', '-oj'] + (['-dtw', 'large.v3.turbo'] if model == 'large-v3-turbo' else [])
    for _, w16 in todo:
        cmd += ['-f', str(w16)]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for w, w16 in todo:
        j = Path(str(w16) + '.json')
        r = json.loads(j.read_text(errors='replace'))
        words = [(s['text'].strip(), s['offsets']['from'] / 1000 - PAD, s['offsets']['to'] / 1000 - PAD) for s in r['transcription'] if s['text'].strip()]
        out[w] = (''.join(s['text'] for s in r['transcription']).strip(), words)
        w16.unlink()
        j.unlink()
    return out


def check(text, wav, heard, said, respelled=(), like=None, slow=1.0):
    """The checks of one take of `text` (the words as spoken, no directions). like: (Voices, reference vector).
    slow: how much longer than a game line the take may run (a drawn-out reference line)."""
    x = load16(wav)
    dur = len(x) / 16000
    said_text, words = heard
    errs, notes = word_errors(text, said_text, respelled)
    nw = len(text.split())
    cap = 3.0 + 0.9 * nw   # say.py's own cap: a take that reaches it never ended
    env = np.sqrt(np.convolve(x * x, np.ones(160) / 160, mode='same')) if len(x) else np.zeros(1)
    loud = np.nonzero(env > env.max() * 10 ** (-35 / 20))[0] / 16000 if env.max() > 0 else np.array([0.0])
    real = [w for w in words if re.search(r'[a-z0-9]', w[0].lower())]
    tail = float(loud[-1] - real[-1][2]) if real else dur
    head = float(real[0][1] - loud[0]) if real else dur
    speech = float(loud[-1] - loud[0])
    r = {'heard': said_text, 'errors': errs, 'diff': notes, 'seconds': round(dur, 2), 'speech': round(speech, 2), 'tail': round(tail, 2),
         'head': round(head, 2), 'squeal': round(squeal(x), 2), 'pitch': round(pitch(x)), 'finish': said.get('finish'), 'error': said.get('error')}
    fails = []
    if said.get('error') or not len(x):
        fails.append('render')
    if errs:
        fails.append('words')
    if dur >= cap * 0.98 or tail > TAIL_MAX or head > HEAD_MAX or speech > (1.2 + 0.75 * nw) * slow:
        fails.append('length')
    if r['squeal'] > SQUEAL_MAX:
        fails.append('squeal')
    if like is not None and like[1] is not None:
        r['voice'] = round(float(like[0].emb(x) @ like[1]), 3)
        if r['voice'] < (VOICE_MIN_SHORT if speech < SHORT else VOICE_MIN):
            fails.append('voice')
    r['fails'] = fails
    return r


# ---- Drama 3, kept loaded -------------------------------------------------------
class Drama3:
    """say.py --queue: ours, started here and stopped at the end, or one that is already loaded (--queue DIR)."""
    def __init__(self, queue=None):
        self.own = queue is None
        self.queue = Path(queue) if queue else DRAMA / 'queue'
        self.out = self.queue.parent / 'say.out'
        self.proc = None
        if self.own:
            self.queue.mkdir(parents=True, exist_ok=True)
            for f in self.queue.iterdir():
                f.unlink()
            self.proc = subprocess.Popen([str(DRAMA3 / '.venv/bin/python'), str(DRAMA3 / 'say.py'), '--queue', str(self.queue)], cwd=str(DRAMA3),
                                         stdout=open(self.out, 'w'), stderr=open(self.queue.parent / 'say.err', 'w'))
            print('loading Drama 3 (5 to 8 minutes)...', flush=True)
        elif not self.queue.is_dir():
            sys.exit(f'--queue: no folder {self.queue}')

    def run(self, name, jobs):
        """Render the jobs, and give say.py's report of each: {out: {seconds, finish, error...}}."""
        name = f'{name}-{int(time.time())}'
        with open(self.queue / (name + '.jsonl'), 'w') as f:
            for j in jobs:
                f.write(json.dumps({**DRAMA_SETTINGS, **j}) + '\n')
        t0 = time.time()
        while not (self.queue / (name + '.done')).exists():
            if self.proc is not None and self.proc.poll() is not None:
                sys.exit(f'Drama 3 stopped (exit {self.proc.returncode}): see {self.queue.parent / "say.err"}')
            time.sleep(2)
        time.sleep(0.5)
        said = {}
        for line in self.out.read_text(errors='replace').splitlines() if self.out.exists() else []:
            if line.startswith('{'):
                r = json.loads(line)
                said[r.get('out')] = r
        secs = sum(said.get(j['out'], {}).get('seconds', 0) for j in jobs)
        print(f'  {len(jobs)} takes, {secs:.0f} s of speech, in {(time.time() - t0) / 60:.1f} min', flush=True)
        return said

    def stop(self):
        if self.own:
            (self.queue / 'STOP').write_text('')
            try:
                self.proc.wait(timeout=120)
            except subprocess.TimeoutExpired:
                self.proc.kill()


def mp3(wavs, out, gap=0.5):
    """The clips one after another, as one MP3 to listen to."""
    parts = []
    for w in wavs:
        r = subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-i', str(w), '-af',
                            'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse',
                            '-f', 'f32le', '-ar', '24000', '-ac', '1', 'pipe:'], capture_output=True, check=True)
        x = np.frombuffer(r.stdout, np.float32)
        parts += [x / max(1e-6, np.abs(x).max()) * 0.7 if len(x) else x, np.zeros(int(gap * 24000), np.float32)]
    out.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(['ffmpeg', '-y', '-hide_banner', '-loglevel', 'error', '-f', 'f32le', '-ar', '24000', '-ac', '1', '-i', 'pipe:', '-codec:a', 'libmp3lame',
                    '-b:a', '64k', str(out)], input=np.concatenate(parts).tobytes(), check=True)


# ---- a voice for each speaker ---------------------------------------------------
def cand_wav(v, s):
    return DRAMA / 'design' / f'{v}.s{s}.wav'


def spoken_ref(v, s):
    return re.sub(r'\s+', ' ', re.sub(r'\[[^\]]*\]', ' ', style(v, s)[2])).strip()


def use(v, s, why=''):
    """Take candidate s as the reference of speaker v."""
    w = cand_wav(v, s)
    if not w.exists():
        sys.exit(f'no candidate {s} of {v}: {w}')
    REFS.mkdir(parents=True, exist_ok=True)
    trim = 'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse'
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', str(w), '-af', trim, '-ar', '44100', '-ac', '1', str(REFS / f'{v}.flac')], check=True)
    (REFS / f'{v}.txt').write_text(spoken_ref(v, s) + '\n', encoding='utf-8')
    picks = json.loads((REFS / 'picks.json').read_text()) if (REFS / 'picks.json').exists() else {}
    label, desc, line = style(v, s)
    picks[v] = {'seed': s, 'style': label, 'why': why or 'chosen by ear', 'description': desc, 'line': line}
    (REFS / 'picks.json').write_text(json.dumps(picks, indent=1) + '\n')
    print(f'{v}: candidate {s} ({label}) is the reference: {why or "chosen by ear"}')


def all_cands():
    f = DRAMA / 'design' / 'design.json'
    return json.loads(f.read_text()) if f.exists() else []


def pick(v, mine):
    """Choose the reference of speaker v among its checked candidates, by measurement."""
    for c in mine:
        print(v, f's{c["seed"]}', style(v, c['seed'])[0], 'fails', c['fails'], c.get('diff') or '', 'secs', c.get('seconds'), 'squeal', c.get('squeal'), 'pitch', c.get('pitch'), 'depth', c.get('depth'),
              'stay', c.get('stay'), 'clones', [(k['id'], k['fails'], k.get('heard'), k.get('voice'), k.get('pitch')) for k in c.get('clones', [])], flush=True)
    good = [c for c in mine if not c['fails'] and c['clone_fails'] == 0 and c['stay'] >= STAY_MIN]
    why = 'its clones say their words and stay closest to it'
    if not good:   # the least bad, said plainly
        good = sorted([c for c in mine if not c['fails']], key=lambda c: (c['clone_fails'], -c['stay']))[:1]
        why = 'NO candidate passed every check: this is the least bad'
    if not good:
        print(v, 'NO candidate could be used')
        return
    top = max(c['stay'] for c in good)
    best = max(good, key=lambda c: c['stay'])
    if DESIGN[v]['low'] and len(good) > 1:
        best = min([c for c in good if c['stay'] >= top - 0.05], key=lambda c: c['depth'] or 999)
        why = f'the lowest voice in its cloned lines ({best["depth"]} Hz) of the candidates whose clones say their words and stay close to it'
    use(v, best['seed'], why + ', by measurement and not by ear')


def design(args, voices, lines, respell):
    names = [v for v in DESIGN if v in voices and voices[v].get('drama') is not None and (not args.only or v == args.only)]
    names = [v for v in names if args.redo or args.repick or drama_ref(v) is None]
    if not names:
        print('every Drama 3 speaker has a reference: --redo designs again')
        return
    old = [c for c in all_cands() if c['voice'] not in names or args.repick]
    if args.repick:
        for v in names:
            pick(v, [c for c in old if c['voice'] == v])
        return audition(voices, lines)
    text_of = {lid: t for lid, _, t in lines}
    resp = set(respell) | {w.lower() for w in respell.values()}
    (DRAMA / 'design').mkdir(parents=True, exist_ok=True)
    d3 = Drama3(args.queue)
    try:
        vm = Voices()
        cands = [{'voice': v, 'seed': s, 'style': style(v, s)[0], 'wav': str(cand_wav(v, s))} for v in names for s in range(1, args.seeds + 1)]
        todo = [c for c in cands if args.redo or not Path(c['wav']).exists()]
        said = d3.run('design', [{'scene': f'{DESIGN[c["voice"]]["scene"]}\nCharacters:\n- {DESIGN[c["voice"]]["cast"]}: {style(c["voice"], c["seed"])[1]}',
                                  'text': f'{DESIGN[c["voice"]]["cast"]}: {style(c["voice"], c["seed"])[2]}', 'out': c['wav'], 'seed': c['seed']} for c in todo]) if todo else {}
        heard = whisper([c['wav'] for c in cands if Path(c['wav']).exists()], DRAMA / 'tmp')
        for c in cands:
            if not Path(c['wav']).exists():
                c['fails'] = ['render']
                continue
            c.update(check(spoken_ref(c['voice'], c['seed']), c['wav'], heard[c['wav']], said.get(c['wav'], {'finish': 'eos'}), slow=1.5))
            c['emb'] = vm.emb(load16(c['wav']))
        # the speaker's own lines, cloned from each candidate that passed
        ok = [c for c in cands if not c['fails']]
        jobs = []
        for c in ok:
            c['clones'] = []
            for lid in DESIGN[c['voice']]['try']:
                w = str(DRAMA / 'design' / f'{c["voice"]}.s{c["seed"]}.{lid}.wav')
                c['clones'].append({'id': lid, 'wav': w})
                if args.redo or c in todo or not Path(w).exists():
                    jobs.append({'text': drama_text(voices[c['voice']], text_of[lid], respell), 'out': w, 'seed': 1,
                                 'refs': [[c['wav'], '<|speaker:0|> ' + spoken_ref(c['voice'], c['seed'])]]})
        said = d3.run('clone', jobs) if jobs else {}
        heard = whisper([k['wav'] for c in ok for k in c['clones'] if Path(k['wav']).exists()], DRAMA / 'tmp')
        for c in ok:
            for k in c['clones']:
                if not Path(k['wav']).exists():
                    k.update({'fails': ['render'], 'errors': 9, 'voice': 0.0})
                    continue
                k.update(check(spoken(text_of[k['id']]), k['wav'], heard[k['wav']], said.get(k['wav'], {'finish': 'eos'}), resp, (vm, c['emb'])))
            c['stay'] = round(float(np.mean([k.get('voice', 0.0) for k in c['clones']])), 3)
            c['clone_fails'] = sum(1 for k in c['clones'] if [f for f in k['fails'] if f != 'voice'])
            c['depth'] = round(float(np.mean([k.get('pitch', 0) for k in c['clones']])))   # the pitch of its game lines
    finally:
        d3.stop()
    for c in cands:
        c.pop('emb', None)
    (DRAMA / 'design' / 'design.json').write_text(json.dumps(old + cands, indent=1))
    for v in names:
        pick(v, [c for c in cands if c['voice'] == v])
    audition(voices, lines)


def audition(voices, lines):
    """talk/audition/drama/: every candidate with its cloned lines, as one clip each, and a page to play them."""
    cands = all_cands()
    picks = json.loads((REFS / 'picks.json').read_text()) if (REFS / 'picks.json').exists() else {}
    AUDITION.mkdir(parents=True, exist_ok=True)
    rows = []
    for c in cands:
        if not Path(c['wav']).exists():
            continue
        name = f'{c["voice"]}.s{c["seed"]}.mp3'
        mp3([c['wav']] + [k['wav'] for k in c.get('clones', []) if Path(k['wav']).exists()], AUDITION / name)
        picked = picks.get(c['voice'], {}).get('seed') == c['seed']
        note = ('failed: ' + ', '.join(c['fails'])) if c['fails'] else f'about {c.get("depth")} Hz in its game lines, stays {c.get("stay")}, {c.get("clone_fails")} cloned lines failed'
        rows.append((c['voice'], f'<tr{" class=pick" if picked else ""}><td>{c["voice"]} {c["seed"]}, {c.get("style", "")}{" (in the game)" if picked else ""}</td>'
                                 f'<td><audio controls preload="none" src="{name}"></audio></td><td>{html.escape(note)}</td></tr>'))
    body = ''.join(f'<h2>{v}</h2><p>{html.escape(" / ".join(f"{lab}: {d}" for lab, d, _ in DESIGN[v]["styles"]))}</p><table>{"".join(r for vv, r in rows if vv == v)}</table>' for v in DESIGN if any(vv == v for vv, _ in rows))
    (AUDITION / 'index.html').write_text(
        '<!doctype html><meta charset="utf-8"><title>Sodium Quay: Drama 3 voices</title><style>body{font:16px/1.5 system-ui;max-width:60rem;margin:2rem auto;padding:0 1rem}'
        'td{padding:.3rem .8rem .3rem 0;vertical-align:middle}.pick td:first-child{font-weight:700}p{color:#555;max-width:45rem}</style>'
        '<h1>Drama 3 voice candidates</h1><p>Each clip is a candidate\'s reference line, then a few game lines cloned from it, clean (the game adds its arcade effects). '
        'To take another: <code>../drama3-tts/.venv/bin/python tools/talk_drama.py --use announcer=3</code>, then render the lines again.</p>' + body, encoding='utf-8')
    print(f'{len(rows)} candidates to hear in {AUDITION.relative_to(ROOT)}/index.html')


# ---- takes of the lines ---------------------------------------------------------
def choose(st):
    """Pick among a line's takes: of the passing ones, first those the second listener heard right too, then the
    one most like the reference. Else note the best failed one."""
    good = [(t.get('errors2', 1) == 0, t.get('voice', 0), -int(s)) for s, t in st['takes'].items() if not t['fails']]
    if good:
        st['pick'], st['passed'] = -max(good)[2], True
    else:
        usable = [(len(t['fails']), t.get('errors', 99), -t.get('voice', 0), int(s)) for s, t in st['takes'].items() if 'render' not in t['fails']]
        st['pick'], st['passed'] = (min(usable)[3] if usable else None), False


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('--only', help='one speaker')
    ap.add_argument('--ids', help='a regular expression the id must match')
    ap.add_argument('--seeds', type=int, default=0, help='takes per line (default 4), or candidates per voice with --design (default 5)')
    ap.add_argument('--design', action='store_true')
    ap.add_argument('--redo', action='store_true', help='with --design: design again a speaker that has a reference')
    ap.add_argument('--repick', action='store_true', help='with --design: choose again among the candidates there are, rendering nothing')
    ap.add_argument('--use', metavar='SPEAKER=SEED', help='take another candidate as a speaker\'s reference')
    ap.add_argument('--report', action='store_true')
    ap.add_argument('--recheck', action='store_true')
    ap.add_argument('--second', action='store_true', help='have the second listener hear every take again, and pick again')
    ap.add_argument('--queue', help='the queue folder of a say.py that is already loaded')
    args = ap.parse_args()
    voices, lines, respell = parse(SCRIPT)
    if args.use:
        v, s = args.use.split('=')
        use(v, int(s))
        return audition(voices, lines)
    if args.design or args.repick:
        args.seeds = args.seeds or 5
        return design(args, voices, lines, respell)
    args.seeds = args.seeds or 4
    resp = set(respell) | {w.lower() for w in respell.values()}
    jobs = []
    for lid, vn, text in lines:
        v = voices[vn]
        if v.get('drama') is None or (args.only and vn != args.only) or (args.ids and not re.search(args.ids, lid)):
            continue
        if drama_ref(vn) is None:
            sys.exit(f'{vn} has no reference yet: run with --design')
        jobs.append({'voice': vn, 'id': lid, 'text': text, 'key': drama_key(vn, v, text, respell), 'prompt': drama_text(v, text, respell)})
    DRAMA.mkdir(parents=True, exist_ok=True)

    def state(j):
        f = DRAMA / (j['key'] + '.json')
        return json.loads(f.read_text()) if f.exists() else {'takes': {}}

    def save(j, st):
        st.update({'voice': j['voice'], 'id': j['id'], 'text': j['text'], 'prompt': j['prompt']})
        choose(st)
        (DRAMA / (j['key'] + '.json')).write_text(json.dumps(st, indent=1))

    def wav(j, s):
        return str(DRAMA / f'{j["key"]}.s{s}.wav')

    def second(pairs):
        """The second listener, whisper's small base.en model, hears each take as the game gets it (trimmed,
        levelled, 16 kHz MP3: tools/talk.py's own steps). A take it hears right too is clearer, and is preferred.
        It is harder of hearing than a person, so it does not fail a take."""
        import talk
        pairs = [(j, s) for j, s in pairs if Path(wav(j, s)).exists()]
        (DRAMA / 'tmp').mkdir(parents=True, exist_ok=True)
        heard = {}
        for j, s in pairs:
            f = DRAMA / 'tmp' / 'second.mp3'
            talk.mp3(talk.master(talk.trim(talk.decode(wav(j, s)))), f)
            heard[(j['key'], s)] = talk.transcribe(f)
        for j in jobs:
            st = state(j)
            for jj, s in pairs:
                if jj is j and str(s) in st['takes']:
                    t = st['takes'][str(s)]
                    t['heard2'] = heard[(j['key'], s)]
                    t['errors2'] = word_errors(spoken(j['text']), t['heard2'], resp)[0]
            if st['takes']:
                save(j, st)

    if args.second:
        second([(j, int(s)) for j in jobs for s in state(j)['takes']])
        return report(jobs, state)
    if args.report:
        return report(jobs, state)
    if args.recheck:
        vm = Voices()
        heard = whisper([wav(j, s) for j in jobs for s in state(j)['takes'] if Path(wav(j, s)).exists()], DRAMA / 'tmp')
        for j in jobs:
            st = state(j)
            for s, old in st['takes'].items():
                if Path(wav(j, s)).exists():
                    st['takes'][s] = {**{k: old[k] for k in ('heard2', 'errors2') if k in old},
                                      **check(spoken(j['text']), wav(j, s), heard[wav(j, s)], {'finish': old.get('finish'), 'error': old.get('error')}, resp, (vm, vm.ref(j['voice'])))}
            if st['takes']:
                save(j, st)
        return report(jobs, state)

    todo = [(j, s) for j in jobs for s in range(1, args.seeds + 1) if str(s) not in state(j)['takes']]
    print(f'{len(jobs)} lines for Drama 3, {len(todo)} takes to render', flush=True)
    if todo:
        d3 = Drama3(args.queue)
        try:
            vm = Voices()
            refs = {v: [[str(drama_ref(v)[0]), '<|speaker:0|> ' + drama_ref(v)[1]]] for v in {j['voice'] for j in jobs}}
            said = d3.run('lines', [{'text': j['prompt'], 'out': wav(j, s), 'refs': refs[j['voice']], 'seed': s} for j, s in todo])
        finally:
            d3.stop()
        heard = whisper([wav(j, s) for j, s in todo if Path(wav(j, s)).exists()], DRAMA / 'tmp')
        for j in jobs:
            st = state(j)
            for jj, s in todo:
                if jj is j:
                    w = wav(j, s)
                    st['takes'][str(s)] = (check(spoken(j['text']), w, heard[w], said.get(w, {}), resp, (vm, vm.ref(j['voice']))) if Path(w).exists()
                                           else {'fails': ['render'], 'error': said.get(w, {}).get('error')})
            save(j, st)
        second(todo)
    report(jobs, state)


def report(jobs, state):
    ok = [j for j in jobs if state(j).get('passed')]
    print(f'{len(ok)} of {len(jobs)} lines have a passing take')
    for j in jobs:
        st = state(j)
        takes = st['takes']
        n = sum(1 for t in takes.values() if not t['fails'])
        if st.get('passed'):
            t = takes[str(st['pick'])]
            n2 = sum(1 for x in takes.values() if not x['fails'] and x.get('errors2') == 0)
            print(f'  ok    {j["voice"]}/{j["id"]}: take {st["pick"]} picked, {n} of {len(takes)} takes passed ({n2} also by the second listener), {t["speech"]} s, voice {t.get("voice")}, {t["pitch"]} Hz'
                  + (f'  SECOND LISTENER heard "{t.get("heard2")}"' if t.get('errors2') else ''))
        else:
            print(f'  FAIL  {j["voice"]}/{j["id"]} "{spoken(j["text"])}": ' + '; '.join(f's{s} {",".join(t["fails"])} heard "{t.get("heard")}" voice {t.get("voice")} speech {t.get("speech")}' for s, t in takes.items()))


if __name__ == '__main__':
    main()
