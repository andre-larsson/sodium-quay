import SCRIPT from '../talk/script.txt?raw';
import { $ } from './util.js';
import { game } from './state.js';
import { AU, onAudio, ambienceRadio, place, strip, nz, tn } from './audio.js';

/* Spoken lines. The words, the speakers and the ids are in talk/script.txt; tools/talk.py packs each line as a
   clean clip, public/talk/<id>.mp3, voiced by Fish Audio Drama 3 or by Kokoro (the script says which speaker is
   whose). The arcade sound is made here, per speaker (PROFILE):
   each clip is crushed once after decoding, to a low sample rate and few bits as on an old sound board,
   and played through a band-pass, a drive and an echo. The radio also gets static and a squelch.

   say(id)      the two announcers and the radio: one at a time, in a short queue, over ducked music
   bark(id, p)  raiders and dock workers: from their place in the scene, dropped when someone is already talking */

/* rate, bits: what the clip is crushed to.  hp, lp: the band it plays in.  peak: a boost at [Hz, dB].
   low: a shelf boost below [Hz, dB], for a bigger chest.
   drive: how hard it is pushed into the clipper.  echo: level of the slapback, slap: its delay (95 ms).  rev: reverb send.
   vary: random change in speed per line.  speed: playback speed, which lowers or raises the voice.
   duck: what the music is turned down to while it speaks.  radio: static and a squelch round the line. */
/* Set for the Drama 3 voices (2026-12-21). Their shouted barks come out of the drive about 3 dB louder than Kokoro's
   spoken ones did, so the barks' gains are lower than they were; with ?voices=kokoro the barks are that much quieter. */
const PROFILE = {
  announcer: { rate: 11025, bits: 8, hp: 80, low: [220, 4], lp: 5200, peak: [2400, 5], drive: 2.4, gain: .95, echo: .3, rev: .2, speed: .95, duck: .4 },
  /* The second announcer (2026-12-21). Crushed to 11025 Hz as he is, she lost the first sound of her words ("First aid!"
     was "Birthday!" to whisper's small model, "Sidearm." "Thidarm!"): a woman's S, F and H lie higher than a man's. And
     his slapback, at any delay from 50 to 200 ms and even at half its level, made her "First aid!" "First day!" or
     "Birthday!" in the mix: she speaks faster than he does. So she is crushed to 16000 Hz and plays dry, close where he
     booms in the hall. Through these effects the small model hears 16 of her 17 lines; at first it heard 8. Her loudest
     second is about 1.4 dB under his, which with her voice in the ear's best band sounds as loud. */
  announcer2: { rate: 16000, bits: 8, hp: 150, lp: 7000, peak: [3000, 4], drive: 2.6, gain: 1.1, rev: .2, duck: .4 },
  raider: { rate: 9000, bits: 7, hp: 260, lp: 3800, peak: [1800, 4], drive: 2.8, gain: .55, rev: .5, vary: .07 },
  heavy: { rate: 8000, bits: 6, hp: 200, lp: 3000, peak: [1200, 4], drive: 3.6, gain: .78, rev: .5, speed: .93, vary: .03 },
  worker: { rate: 9000, bits: 7, hp: 350, lp: 4000, peak: [2000, 3], drive: 1.8, gain: .58, rev: .45, vary: .05 },
  worker2: { rate: 9000, bits: 7, hp: 350, lp: 4000, peak: [2200, 3], drive: 1.8, gain: .58, rev: .45, vary: .05 },
  radio: { rate: 7000, bits: 8, hp: 520, lp: 2700, peak: [1700, 6], drive: 4, gain: .85, duck: .55, radio: true }
};

/* id -> { who, text }, from the script */
export const LINES = {};
{
  let who = null;
  for (const raw of SCRIPT.split('\n')) {
    const s = raw.trim();
    if (!s || s[0] === '#' || /^(voice|drama|respell) /.test(s)) continue;
    if (s.startsWith('== ')) { who = s.slice(3).trim(); continue; }
    const m = /^([a-z0-9.]+):\s+(.+)$/.exec(s);
    // the words: [Word](/phonemes/) as the word, and no [directions]
    if (m && who) LINES[m[1]] = { who, text: m[2].replace(/\[([^\]]+)\]\(\/[^/]*\/\)/g, '$1').replace(/\[[^\]]*\]\s*/g, '').trim() };
  }
}

/* One of the numbered variants of a line: pick('raid.see') is raid.see.1, raid.see.2... never the same twice running. */
const lastPick = {};
export function pick(stem) {
  const ids = Object.keys(LINES).filter(k => k.startsWith(stem + '.') && /^\d+$/.test(k.slice(stem.length + 1)));
  if (!ids.length) return stem;
  let id; do id = ids[Math.random() * ids.length | 0]; while (ids.length > 1 && id === lastPick[stem]);
  return lastPick[stem] = id;
}

/* ---- loading: fetch at start-up, decode and crush when the audio context exists */
const raw = {}, buf = {}, failed = {};

/* The clip as an old sound board would play it: every `hold` samples become their average, stored in a few bits.
   The bits are spent as such boards spent them, on a curve (mu-law) with small steps for quiet sounds and large
   ones for loud: with even steps the quiet consonants fall under the first step, and "Grenade!" loses its G. */
const MU = 255, LOG_MU = Math.log(1 + MU);
function crush(c, b, rate, bits) {
  const src = b.getChannelData(0), n = src.length, out = c.createBuffer(1, n, b.sampleRate), d = out.getChannelData(0);
  const hold = Math.max(1, b.sampleRate / rate), q = Math.pow(2, bits - 1);
  for (let a = 0; a < n; a += hold) {
    const i0 = Math.floor(a), i1 = Math.min(n, Math.floor(a + hold));
    let s = 0; for (let i = i0; i < i1; i++) s += src[i];
    s /= Math.max(1, i1 - i0);
    const y = Math.round(Math.log(1 + MU * Math.min(1, Math.abs(s))) / LOG_MU * q) / q;
    const v = Math.sign(s) * (Math.exp(y * LOG_MU) - 1) / MU;
    for (let i = i0; i < i1; i++) d[i] = v;
  }
  return out;
}

function decode(id) {
  const c = AU.ctx, data = raw[id]; if (!c || !data || buf[id]) return;
  delete raw[id];
  const P = PROFILE[LINES[id].who];
  // the callback form, which every browser has
  c.decodeAudioData(data, b => { buf[id] = crush(c, b, P.rate, P.bits); pump(); }, () => { failed[id] = true; pump(); });
}

/* Two sets of clips while André compares them (2026-12-21): the game's, in which the speakers with a `drama` line
   in the script are Fish Audio Drama 3's, and Kokoro's of every line, played with ?voices=kokoro in the address. */
export const VOICES = /[?&]voices=kokoro\b/.test(location.search) ? 'kokoro' : 'game';
const DIR = import.meta.env.BASE_URL + (VOICES === 'kokoro' ? 'talk/kokoro/' : 'talk/');

for (const id of Object.keys(LINES)) {
  fetch(DIR + id + '.mp3')
    .then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
    .then(b => { raw[id] = b; decode(id); })
    .catch(() => { failed[id] = true; });
}
onAudio(() => { for (const id of Object.keys(raw)) decode(id); setInterval(pump, 120); });

/* how long a line takes to say, in seconds, or 0 while it is not loaded: for the debug checks */
export const lineSeconds = id => buf[id] ? buf[id].duration / (PROFILE[LINES[id].who].speed || 1) : 0;

/* which lines are ready, still loading, or could not be loaded: for the debug checks */
const real = o => Object.keys(o).filter(k => k[0] !== '~');   // without the audition clip
export const voiceState = () => ({ set: VOICES, ready: real(buf), failed: real(failed), lines: real(LINES).length, queue: queue.map(e => e.id), speaking: cur ? cur.id : null });

/* ---- playing a clip through its speaker's effects */
const curves = {};
function curve(k) {
  if (curves[k]) return curves[k];
  const n = 1024, a = new Float32Array(n), m = Math.tanh(k);
  for (let i = 0; i < n; i++) a[i] = Math.tanh((i / (n - 1) * 2 - 1) * k) / m;
  return curves[k] = a;
}

/* Returns the source, already started, how long it plays, and stop(), which cuts the line off with everything
   round it (the radio's static and closing squelch too). s = { pan, vol, far } from place(), or nothing. */
function play(id, s) {
  const c = AU.ctx, P = PROFILE[LINES[id].who], t = c.currentTime + .02;
  const speed = (P.speed || 1) * (1 + (Math.random() - .5) * 2 * (P.vary || 0));
  let extra = null;   // the gain the radio's static and squelch go through, so a cut line takes them with it
  const src = c.createBufferSource(); src.buffer = buf[id]; src.playbackRate.value = speed;
  const dur = buf[id].duration / speed;
  const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = P.hp;
  const pk = c.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = P.peak[0]; pk.gain.value = P.peak[1]; pk.Q.value = 1;
  const ws = c.createWaveShaper(); ws.curve = curve(P.drive);
  // far voices lose their top
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = P.lp * (s ? 1 - .45 * s.far : 1);
  const out = strip(s ? s.pan : 0, P.rev || 0, P.gain * (s ? s.vol : 1), AU.vox);
  src.connect(hp);
  if (P.low) { const ls = c.createBiquadFilter(); ls.type = 'lowshelf'; ls.frequency.value = P.low[0]; ls.gain.value = P.low[1]; hp.connect(ls); ls.connect(pk); }
  else hp.connect(pk);
  pk.connect(ws); ws.connect(lp); lp.connect(out);
  if (P.echo) {
    // slapback: one clear repeat and a fainter one, as in a hall of arcade cabinets
    const dl = c.createDelay(.5), fb = c.createGain(), wet = c.createGain();
    dl.delayTime.value = P.slap || .095; fb.gain.value = .28; wet.gain.value = P.echo;
    lp.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(wet); wet.connect(AU.vox);
  }
  if (P.radio) {
    // the squelch opens, static under the line, and the squelch closes
    const band = c.createBiquadFilter(); band.type = 'bandpass'; band.frequency.value = 1800; band.Q.value = .8;
    extra = c.createGain(); band.connect(extra); extra.connect(AU.vox);
    tn(t - .02, .035, 'square', 1250, 1250, .05, band); nz(t - .02, .07, 'highpass', 1500, 3000, .22, band);
    const st = c.createBufferSource(), sg = c.createGain(); st.buffer = AU.nb; st.loop = true;
    sg.gain.setValueAtTime(.045, t); sg.gain.setValueAtTime(.045, t + dur); sg.gain.linearRampToValueAtTime(0, t + dur + .05);
    st.connect(sg); sg.connect(band); st.start(t); st.stop(t + dur + .1);
    nz(t + dur, .12, 'highpass', 1200, 2600, .25, band);
  }
  src.start(t);
  const stop = () => {
    try { src.stop(); } catch { /* not started, or ended */ }
    if (extra) { extra.gain.cancelScheduledValues(c.currentTime); extra.gain.setTargetAtTime(0, c.currentTime, .01); }
  };
  return { src, dur, stop };
}

/* ---- the announcer and the radio */
const queue = [], said = {};
let cur = null, capUntil = 0;

/* How much the announcer says: 'default', only the game's name and the stage as a stage starts, or 'full', every
   call (André, 2026-12-21: the Drama 3 announcer is "a bit too much"; he asked for this setting). It holds for
   both announcers. The radio, the raiders and the dock workers are not the announcer's and always speak.
   Saved in the browser. */
const ANN_KEY = 'sodium-quay.announcer';
let announcer = 'default';
try { if (localStorage.getItem(ANN_KEY) === 'full') announcer = 'full'; } catch { /* storage may be unavailable */ }
const INTRO = /^(title|stage\.\d+)$/;
const announcers = who => who === 'announcer' || who === 'announcer2';
const allowed = id => announcer === 'full' || !LINES[id] || !announcers(LINES[id].who) || INTRO.test(id);
export const announcerMode = () => announcer;
export function setAnnouncer(mode) {
  announcer = mode === 'full' ? 'full' : 'default';
  try { localStorage.setItem(ANN_KEY, announcer); } catch { /* ignore */ }
  // drop the calls that are no longer wanted, the one being said too; the radio's lines stay
  for (let i = queue.length - 1; i >= 0; i--) if (!allowed(queue[i].id)) queue.splice(i, 1);
  if (cur && !allowed(cur.id)) {
    const s = cur; cur = null; s.stop();
    if (AU.duck) AU.duck.gain.setTargetAtTime(1, AU.ctx.currentTime, .1);
    pump();
  }
}

/* Show the radio's words, or take them away: after a moment when the line has ended, at once when it was cut. */
function caption(text, atOnce) {
  const el = $('radio'); if (!el) return;
  capUntil = 0;
  if (text) { el.lastElementChild.textContent = text; el.hidden = false; }
  else if (atOnce) el.hidden = true;
  else capUntil = game.time + .7;
}

export function captionUpdate() {
  if (capUntil && game.time >= capUntil) caption(null, true);
}

function pump() {
  const c = AU.ctx; if (!c || cur) return;
  while (queue.length) {
    const e = queue[0];
    if (c.currentTime > e.until || failed[e.id]) { queue.shift(); continue; }
    if (!buf[e.id]) return;   // still loading: wait for it, up to its time limit
    queue.shift();
    const P = PROFILE[LINES[e.id].who], p = play(e.id), me = cur = { id: e.id, stop: p.stop };
    said[e.key] = c.currentTime;
    AU.duck.gain.setTargetAtTime(P.duck || 1, c.currentTime, .04);
    ambienceRadio(P.radio || false);
    if (P.radio) caption(LINES[e.id].text);
    p.src.onended = () => {
      if (cur !== me) return;
      cur = null; AU.duck.gain.setTargetAtTime(1, c.currentTime, .25);
      if (P.radio) { ambienceRadio(false); caption(null); }
      pump();
    };
    return;
  }
}

/* Say a line. A call that has numbered variants, and no line of its own, says one of them: say('holdfire') is
   holdfire.1, holdfire.2... picked by pick(). The gap and the check for a call already waiting go by the call.
   o.cut: stop what is being said and forget what is waiting. o.ttl: seconds the line may wait for its turn before
   it is dropped as stale (2.5). o.gap: not again within this many seconds of the last time it was said. */
export function say(key, o = {}) {
  const c = AU.ctx; if (!c) return;
  const t = c.currentTime;
  if (o.gap && said[key] != null && t - said[key] < o.gap) return;
  if (queue.some(e => e.key === key) && !o.cut) return;
  const id = LINES[key] ? key : pick(key);
  if (!LINES[id] || !allowed(id)) return;   // before the cut: a call nobody hears cuts nothing off
  if (o.cut) hushMain();
  queue.push({ key, id, until: t + (o.ttl == null ? 2.5 : o.ttl) });
  pump();
}

/* Is one of these lines being said, or waiting for its turn? Not when the sound is off: nobody hears them. */
export const saying = ids => !AU.muted && (!!cur && ids.includes(cur.id) || queue.some(e => ids.includes(e.id)));

function hushMain() {
  queue.length = 0;
  if (cur) { const s = cur; cur = null; s.stop(); }
  if (AU.duck) AU.duck.gain.setTargetAtTime(1, AU.ctx.currentTime, .1);
  ambienceRadio(false);
  caption(null, true);
}

/* ---- raiders and dock workers */
let barking = null, barkFree = 0;

/* A short line from a world position. Dropped when another bark is playing or just ended, unless o.force,
   which cuts the other one off: for calls the player needs to hear, such as a dock worker or "Grenade!". */
export function bark(id, p, o = {}) {
  const c = AU.ctx; if (!c || !buf[id]) return;
  const t = c.currentTime;
  if (t < barkFree && !o.force) return;
  if (barking) barking.stop();
  const b = play(id, place(p));
  barking = b; barkFree = t + b.dur + (o.rest == null ? .5 : o.rest);
  b.src.onended = () => { if (barking === b) barking = null; };
}

/* For choosing a voice by ear (debug, on the dev server): play talk/audition/NAME.mp3, a clip tools/talk.py --audition
   wrote, through the arcade effects of the speaker `who`. */
export function audition(name, who = 'announcer') {
  const c = AU.ctx; if (!c || !PROFILE[who]) return Promise.resolve(false);
  return fetch(import.meta.env.BASE_URL + 'talk/audition/' + name + '.mp3').then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
    .then(data => new Promise((ok, no) => c.decodeAudioData(data, ok, no)))
    .then(b => {
      voiceHush();
      LINES['~audition'] = { who, text: name }; buf['~audition'] = crush(c, b, PROFILE[who].rate, PROFILE[who].bits);
      queue.push({ key: '~audition', id: '~audition', until: c.currentTime + 5 }); pump();
      return true;
    });
}

/* Stop every voice: on the way to the title, and when a stage starts again. */
export function voiceHush() {
  if (!AU.ctx) return;
  hushMain();
  if (barking) { barking.stop(); barking = null; }
  barkFree = 0;
}
