import { V3 } from './three.js';
import { clamp, rnd } from './util.js';
import { camera } from './gfx.js';
import { game } from './state.js';

/* Sound effects, and the mixer everything else plays through. Gunfire blends recordings with synthesized effects.

   ambience ->  fx (effects) ─┐
                vox (voices) ─┼─> out (master; 0 when muted) -> limiter -> speakers
     mus -> duck (music) ─────┤
     rev (shared reverb) ─────┘
   Voices are in voice.js and the music in music.js; both wait for audioInit() through onAudio().
   A new sound goes into fx, vox or mus, never straight into out. */
export const AU = { ctx: null, lim: null, out: null, fx: null, ambience: null, vox: null, mus: null, duck: null, rev: null, nb: null, guns: {}, sounds: {}, muted: false };

const MUTE_KEY = 'sodium-quay.muted';
try { AU.muted = localStorage.getItem(MUTE_KEY) === 'true'; } catch { /* storage may be unavailable */ }

const MASTER = .6, ready = [];

/* Run fn once the audio context exists (at once if it already does). */
export function onAudio(fn) { if (AU.ctx) fn(); else ready.push(fn); }

/* Call from a click or key handler: browsers only start audio on a user gesture. */
export function audioInit() {
  if (AU.ctx) { if (AU.ctx.state === 'suspended' && !game.paused) AU.ctx.resume(); return; }
  try {
    const C = window.AudioContext || window.webkitAudioContext, c = AU.ctx = new C();
    const lim = AU.lim = c.createDynamicsCompressor();
    lim.threshold.value = -10; lim.knee.value = 6; lim.ratio.value = 10; lim.attack.value = .003; lim.release.value = .14; lim.connect(c.destination);
    const bus = (v, to) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    AU.out = bus(AU.muted ? 0 : MASTER, lim);
    AU.fx = bus(.8, AU.out); AU.vox = bus(1, AU.out);
    AU.ambience = bus(1, AU.fx);
    AU.duck = bus(1, AU.out); AU.mus = bus(.62, AU.duck);
    // one second of noise, for every noise burst
    const b = c.createBuffer(1, c.sampleRate, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    AU.nb = b;
    // the reverb: noise that dies away, as the echo of a yard between steel walls
    const n = Math.floor(c.sampleRate * 1.5), ir = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const x = ir.getChannelData(ch);
      for (let i = 0; i < n; i++) x[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2) * (i < 400 ? i / 400 : 1);
    }
    const cv = c.createConvolver(); cv.buffer = ir; cv.connect(bus(.5, AU.out));
    AU.rev = cv;
  } catch { AU.ctx = null; return; }
  for (const fn of ready.splice(0)) fn();
}

/* Pausing the game stops the audio clock, so effects, voices and music all hold and pick up where they were. */
export function audioPause(p) {
  const c = AU.ctx; if (!c) return;
  if (p && c.state === 'running') c.suspend(); else if (!p && c.state === 'suspended') c.resume();
}

export function audioMute(m) {
  AU.muted = m; if (AU.out) AU.out.gain.value = m ? 0 : MASTER;
  try { localStorage.setItem(MUTE_KEY, String(m)); } catch { /* ignore */ }
}

const now = () => AU.ctx ? AU.ctx.currentTime : 0;

/* long sounds that are still running, by the function that stops each */
const running = new Set();

/* Stop the long sounds: when a stage is loaded or left, so the gunboat's gun does not wind up over a menu. */
export function sfxHush() { for (const stop of [...running]) stop(); }
const vary = (k = .06) => 1 + (Math.random() - .5) * 2 * k;

/* filtered noise burst */
export function nz(t, dur, type, f0, f1, peak, dest, q) {
  const c = AU.ctx; if (!c) return;
  const s = c.createBufferSource(); s.buffer = AU.nb; s.loop = true;
  const f = c.createBiquadFilter(); f.type = type; if (q) f.Q.value = q;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = c.createGain(); g.gain.setValueAtTime(peak, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(dest || AU.fx); s.start(t, Math.random() * .5); s.stop(t + dur + .03);
}

/* pitched tone with a slide from f0 to f1 */
export function tn(t, dur, type, f0, f1, peak, dest) {
  const c = AU.ctx; if (!c) return;
  const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = c.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(peak, t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(g); g.connect(dest || AU.fx); o.start(t); o.stop(t + dur + .03);
}

/* Where a world position is heard: pan from its place on screen, vol and far (0 near, 1 far) from its distance. */
const tmp = new V3();
export function place(p) {
  if (!p) return { pan: 0, vol: 1, far: 0 };
  const d = p.distanceTo(camera.position);
  tmp.copy(p).project(camera);
  return { pan: clamp(tmp.z > 1 ? -tmp.x : tmp.x, -1, 1) * .8, vol: clamp(1.2 - d / 70, .4, 1), far: clamp(d / 50, 0, 1) };
}

/* A channel strip for one sound: its level, where it sits between the speakers, and how much reverb it gets.
   `to` is the bus it plays on, fx if left out. */
export function strip(pan, rev, vol, to) {
  const c = AU.ctx; if (!c) return null;
  const g = c.createGain(); g.gain.value = vol == null ? 1 : vol;
  let o = g;
  if (pan && c.createStereoPanner) { o = c.createStereoPanner(); o.pan.value = pan; g.connect(o); }
  o.connect(to || AU.fx);
  if (rev) { const s = c.createGain(); s.gain.value = rev; o.connect(s); s.connect(AU.rev); }
  return g;
}

/* sound at a world position */
const at = (p, rev) => { const s = place(p); return [strip(s.pan, rev, s.vol), s]; };

/* Fetch before the first gesture. Never replay a missed cue when its sound arrives. */
function loadSound(bank, name, path) {
  fetch(import.meta.env.BASE_URL + path)
    .then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
    .then(data => onAudio(() => {
      AU.ctx.decodeAudioData(data, b => { bank[name] = b; }, () => console.warn('Cannot decode', path));
    }))
    .catch(e => console.warn('Cannot load', path, e));
}
for (const w of ['pistol', 'auto', 'scatter']) loadSound(AU.guns, w, 'guns/' + w + '.wav');
for (const name of [
  'container-wind', 'yard-latch', 'ventilation', 'power-cut', 'pilings', 'ice-line',
  'p9', 'kr7', 'sweeper', 'snow', 'concrete', 'deck', 'steel-hit', 'office-glass', 'drum',
  'diesel', 'shutters', 'naval-gun', 'stall', 'sinking'
]) loadSound(AU.sounds, name, 'sound/' + name + '.mp3');

/* The steps, latch and ice takes each hold several individually faded sounds. */
function play(name, dest, level, rate = 1, t = now(), offset = 0, length) {
  const buffer = AU.sounds[name]; if (!buffer) return null;
  const s = AU.ctx.createBufferSource(), gain = strip(0, 0, level, dest);
  s.buffer = buffer; s.playbackRate.value = rate; s.connect(gain);
  s.start(t, offset, length ?? buffer.duration);
  const stop = () => {
    if (!running.delete(stop)) return;
    gain.gain.setTargetAtTime(0, now(), .012); s.stop(now() + .08);
  };
  running.add(stop); s.onended = () => running.delete(stop);
  return stop;
}

/* Stereo loops have an eight-second crossfaded cycle with half a second
   of matching audio at either end to keep the MP3 edges out of the loop. */
function loop(name, dest, level) {
  const s = AU.ctx.createBufferSource(), gain = strip(0, 0, 0, dest);
  s.buffer = AU.sounds[name]; s.loop = true; s.loopStart = .5; s.loopEnd = 8.5;
  s.connect(gain); s.start(now(), rnd(.5, 8.5));
  gain.gain.setTargetAtTime(level, now(), .28);
  bed.sources.push(s);
  return { source: s, level: gain.gain };
}

/* One soundscape for the whole walk. Continuous layers run on the audio clock.
   The frame loop adds the short, irregular sounds, so no wall timers survive a pause or retry. */
let bed = null;

export function startAmbience(kind) {
  const c = AU.ctx; if (!c) return;
  if (bed) bed.stop();
  const t = now(), sources = [], mix = strip(0, 0, 0, AU.ambience);
  mix.gain.setTargetAtTime(1, t, .25);
  const b = bed = {
    kind, mix, sources, stop, radio: false, warningEnd: 0, level: 1,
    detail: t + rnd(2, 4), wave: t + .5, quiet: false, blackout: false
  };
  function stop() {
    running.delete(stop);
    bed = null;
    const end = now() + .24;
    mix.gain.setTargetAtTime(0, now(), .035);
    for (const s of sources) s.stop(end);
    sources[0].onended = () => mix.disconnect();
  }
  running.add(stop);

  // The filters give the same noise different colours. Offset the loops and run
  // them at different speeds so the gusts and machinery never repeat together.
  function layer(out, hz, level, q) {
    const g = c.createGain(); g.gain.value = level; g.connect(out);
    const s = q ? c.createBufferSource() : c.createOscillator();
    let band;
    if (q) {
      s.buffer = AU.nb; s.loop = true; s.playbackRate.value = rnd(.54, .97);
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = q; f.frequency.value = hz;
      s.connect(f); f.connect(g); s.start(t, Math.random());
      band = f.frequency;
    } else {
      s.frequency.value = hz; s.connect(g); s.start(t);
    }
    sources.push(s);
    return { gain: g.gain, band, frequency: s.frequency };
  }
  function modulate(param, hz, depth) {
    const o = c.createOscillator(), g = c.createGain();
    o.frequency.value = hz; g.gain.value = depth;
    o.connect(g); g.connect(param); o.start(t); sources.push(o);
    return o.frequency;
  }

  const wind = b.wind = strip(-.25, 0, kind === 'pier' ? .72 : 1, mix);
  const air = layer(wind, kind === 'shed' ? 170 : 340, kind === 'shed' ? .16 : kind === 'yard' ? .15 : .23, .75);
  modulate(air.gain, .17, .08);
  modulate(air.band, .093, 65);
  if (kind === 'yard') {
    const whistle = layer(wind, 670, .28, 17);
    modulate(whistle.band, .17, 100);
    modulate(whistle.gain, .17, .2);
    const diesel = strip(.42, 0, 1, mix);
    layer(diesel, 56, .021);
    layer(diesel, 112.6, .012);
    modulate(layer(diesel, 155, .25, 2).gain, 14, .16);
  } else if (kind === 'shed') {
    const hum = b.hum = strip(.3, 0, 1, mix);
    layer(hum, 100, .019); layer(hum, 200, .007); layer(hum, 400, .004);
    const fans = b.fans = strip(0, 0, 1, mix);
    b.synth = strip(0, 0, 1, fans);
    b.blades = modulate(layer(b.synth, 480, .19, 1).gain, 6.4, .055);
    layer(b.synth, 1160, .083, 1.4);
    b.rotor = [layer(b.synth, 77, .023), layer(b.synth, 154, .012)];
  } else {
    layer(wind, 970, .08, .9);
    const engine = b.engine = strip(.58, 0, 1, mix);
    layer(engine, 43, .035); layer(engine, 86, .018);
    modulate(layer(engine, 125, .22, 1.4).gain, 3.8, .095);
    b.synth = strip(0, 0, 1, mix);
    modulate(layer(b.synth, 560, .11, .65).gain, .32, .06);
  }
  blendAmbience(b);
}

/* Crossfade into the recording even if it decodes during the first walk.
   The yard still whistles in gusts, the shed keeps its hum, the pier its wind and freighter. */
const beds = { yard: 'container-wind', shed: 'ventilation', pier: 'pilings' };
function blendAmbience(b) {
  const name = beds[b.kind];
  if (b.recording || b.blackout || !AU.sounds[name]) return;
  b.recording = loop(name, b.kind === 'yard' ? b.wind : b.fans || b.mix, .32);
  if (b.synth) b.synth.gain.setTargetAtTime(.26, now(), .28);
}

/* A few short metal contacts, with the loudest one first. */
function latch(t, d, snap = false) {
  if (play('yard-latch', d, .55, vary(), t, snap ? 1.2 : Math.floor(rnd(0, 2)) * .6, .6)) return;
  for (const offset of [0, .046, .13, .163]) {
    const k = offset ? .4 : 1;
    nz(t + offset, .056, 'bandpass', 3500 * vary(.2), 620, .43 * k, d);
    tn(t + offset, .12, 'triangle', 510 * vary(), 380, .088 * k, d);
    tn(t + offset, .17, 'sine', 1210 * vary(), 1100, .045 * k, d);
  }
}

/* Bubbles ringing briefly as they rise through the splash. */
function droplets(t, d, level) {
  for (let i = 0; i < 9; i++) {
    const f = rnd(280, 1150);
    tn(t + rnd(.02, .35), rnd(.035, .09), 'sine', f, f * 2.4, level * vary(.4), d);
  }
}

function creak(t, d, hz) {
  // Friction catches and releases more slowly as the tension comes off.
  for (let i = 0; i < 10; i++) {
    const f = hz * (1.3 - i * .046) * vary();
    nz(t + .023 * i + .003 * i * i, .14, 'bandpass', f, f * .86, .56, d, 4);
  }
}

export function ambienceCue(cue, pos) {
  const b = bed, t = now(); if (!b) return;
  if (cue === 'turn' && b.kind === 'yard') {
    b.quiet = true;
    b.wind.gain.cancelScheduledValues(t);
    b.wind.gain.setTargetAtTime(.08, t, .4);
  } else if (cue === 'snap' && b.kind === 'yard') {
    b.quiet = false;
    latch(t, strip(pos ? place(pos).pan : -.55, 0, 1, b.mix), true);
    b.detail = t + rnd(4, 8);
    b.wind.gain.setTargetAtTime(1, t, .95);
  } else if (cue === 'blackout' && b.kind === 'shed' && !b.blackout) {
    b.blackout = true;
    play('power-cut', b.mix, .45);
    if (b.recording) b.recording.source.playbackRate.setTargetAtTime(.22, t, 1.3);
    b.hum.gain.setTargetAtTime(0, t, .012);
    b.fans.gain.setTargetAtTime(0, t, 1.15);
    b.blades.setTargetAtTime(.5, t, 1.6);
    for (const o of b.rotor) o.frequency.setTargetAtTime(20, t, 1.6);
    b.detail = t + rnd(4, 6);
  } else if (cue === 'approach' && b.kind === 'pier') {
    b.engine.gain.setTargetAtTime(.13, t, .6);
  }
}

function duckAmbience() {
  const b = bed, t = now(); if (!b) return;
  const level = t < b.warningEnd ? .16 : b.radio ? .34 : 1;
  if (level !== b.level) {
    b.mix.gain.setTargetAtTime(level, t, level < b.level ? .015 : .28);
    b.level = level;
  }
}
export function ambienceRadio(active) {
  if (bed) { bed.radio = active; duckAmbience(); }
}
function warning(seconds) {
  if (bed) { bed.warningEnd = Math.max(bed.warningEnd, now() + seconds); duckAmbience(); }
}

export function ambienceUpdate() {
  const b = bed; if (!b) return;
  const t = now();
  duckAmbience();
  blendAmbience(b);
  if (b.kind === 'pier' && !b.recording && t >= b.wave) {
    const water = strip(rnd(-.9, -.35), 0, rnd(.6, 1), b.mix);
    nz(t, .56, 'bandpass', 420 * vary(.3), 130, .68, water, .9);
    droplets(t, water, .052);
    nz(t + .065, .76, 'bandpass', 1550 * vary(.4), 450, .17, water, .85);
    for (let i = 0; i < 5; i++) nz(t + rnd(.02, .38), .12, 'bandpass', rnd(600, 2200), 3500, .1, water, 2);
    b.wave = t + rnd(.65, 2.2);
  }
  if (t < b.detail || b.quiet) return;
  b.detail = t + rnd(4, 9);
  const d = strip(rnd(-.8, .8), 0, rnd(.35, .58), b.mix);
  if (b.kind === 'yard') {
    // The gust that shakes a loose latch.
    b.wind.gain.setTargetAtTime(1.6, t, .21);
    b.wind.gain.setTargetAtTime(1, t + .5, .5);
    latch(t + .36, d);
  } else if (b.kind === 'shed') {
    if (b.blackout) creak(t, d, 315);
    else if (!b.recording) for (let i = 0; i < 9; i++) nz(t + .066 * i + rnd(0, .014), .09, 'bandpass', 1550 * vary(.3), 380, .24, d, 1.5);
  } else if (play('ice-line', d, .58, vary(), t, Math.floor(rnd(0, 3)), 1)) return;
  else if (Math.random() < .5) creak(t, d, 520);
  else {
    for (const a of [t, t + rnd(.16, .43)]) {
      tn(a, .28, 'sine', 153 * vary(.2), 76, .2, d);
      nz(a, .14, 'bandpass', 2300, 470, .32, d);
    }
  }
}

/* The recording supplies the crack and reflections. Keep a little randomized
   low-mid grit and a short bass pulse under it. */
function report(t, w, rate, volume, hz, dur, d) {
  const b = AU.guns[w], c = AU.ctx;
  if (b) {
    const s = c.createBufferSource(), g = c.createGain();
    s.buffer = b; s.playbackRate.value = rate * vary(.045);
    g.gain.value = volume * .8 * vary(.04);
    s.connect(g); g.connect(d); s.start(t);
  } else {
    nz(t, .02, 'highpass', 4400, 7000, .45 * volume, d);
    nz(t, dur, 'lowpass', 3900 * rate, 380, .85 * volume, d);
  }
  const f = hz * vary(), level = volume * (b ? .38 : .58);
  tn(t, dur, 'sine', f * 1.15, f * .55, level, d);
  nz(t + .002, dur, 'bandpass', f * 5, f * 1.6, level * 2.6, d, .8);
}

/* Follow Motorslup across the screen. The engine is part of the pier mix,
   so the warning and radio dips also reach it. */
export function boatEngine(p, speed) {
  const b = bed;
  if (!b || b.kind !== 'pier' || !AU.sounds.diesel) return;
  if (!b.boat) {
    const pan = AU.ctx.createStereoPanner?.();
    if (pan) pan.connect(b.mix);
    b.boat = { ...loop('diesel', pan || b.mix, 0), pan };
  }
  const { pan, level, source } = b.boat, t = now();
  if (pan) pan.pan.setTargetAtTime(place(p).pan, t, .08);
  level.setTargetAtTime(speed ? .36 : 0, t, speed ? .32 : .09);
  source.playbackRate.setTargetAtTime(.72 + speed * .55, t, .3);
}

let lastStep = 0, stopReload;
export function cancelReloadSound() {
  if (stopReload) stopReload();
  stopReload = null;
}

export const sfx = {
  /* The player's weapons. The carbine cycles every 95 ms, so keep its report short. */
  shot(w) {
    const t = now(), d = strip(0, w === 'scatter' ? .3 : w === 'auto' ? .18 : .25); if (!d) return;
    if (w === 'scatter') {
      report(t, w, .96, 1.24, 84, .23, d);
    } else if (w === 'auto') {
      report(t, w, 1, .95, 119, .14, d);
      nz(t + .036, .045, 'bandpass', 3200 * vary(), 1400, .28, d, 2);   // bolt
    } else {
      report(t, 'pistol', .94, 1.1, 101, .21, d);
      nz(t + .057, .055, 'highpass', 2400, 4200, .21, d);   // slide
    }
  },
  /* a raider's shot, from where the raider stands */
  eshot(p) {
    const t = now(), [d, s] = at(p, .5); if (!d) return;
    const f = AU.ctx.createBiquadFilter();
    f.frequency.value = 5500 - 4300 * s.far;
    f.connect(d);
    report(t, 'auto', 1.14, .58, 135, .14, f);
  },
  down(p) { const t = now(), [d] = at(p, .2); if (!d) return; tn(t, .16, 'square', 520, 160, .13, d); tn(t, .12, 'sine', 160, 60, .32, d); nz(t, .08, 'lowpass', 900, 200, .22, d); },
  head(p) {
    const t = now(), [d] = at(p, .25); if (!d) return;
    nz(t, .04, 'highpass', 6000, 9000, .2, d); tn(t, .07, 'square', 980, 980, .13, d); tn(t + .06, .14, 'square', 1470, 1470, .13, d); tn(t + .06, .2, 'triangle', 2940, 2940, .05, d);
  },
  /* a bullet on armour or on the gunboat's hull: a few partials that are not in tune */
  clank(p) {
    const t = now(), [d] = at(p, .35), f = 560 * vary(.12); if (!d) return;
    nz(t, .04, 'highpass', 3200, 5200, .2, d);
    [1, 1.48, 2.37, 3.1].forEach((m, i) => tn(t, .07 + .04 * i, i % 2 ? 'triangle' : 'square', f * m, f * m * .985, .09 / (1 + i * .6), d));
  },
  /* Let the impact travel back from the target, just behind the gun's crack. */
  impact(surface, p) {
    const [d, s] = at(p, surface === 'water' ? .08 : .26); if (!d) return;
    const t = now() + .036 + .084 * s.far, f = vary(.14);
    if (surface === 'water') {
      droplets(t, d, .11);
      nz(t, .31, 'bandpass', 3800, 420, .48, d, .7);
      nz(t + .025, .32, 'lowpass', 1300, 220, .52, d);
      for (let i = 0; i < 5; i++) nz(t + rnd(.07, .24), .055, 'bandpass', rnd(900, 3800), 5200, .13, d, 2);
    } else if (surface === 'wood') {
      nz(t, .09, 'bandpass', 2300, 400, .48, d);
      tn(t, .13, 'triangle', 240 * f, 105 * f, .25, d);
      nz(t + .022, .11, 'bandpass', 640, 190, .64, d);
    } else if (surface === 'concrete') {
      nz(t, .065, 'highpass', 3200, 6400, .32, d);
      nz(t, .085, 'bandpass', 1100 * f, 390, .55, d);
      for (let i = 0; i < 3; i++) nz(t + rnd(.03, .13), .035, 'bandpass', rnd(2200, 5200), 1500, .24, d);
    } else {
      if (play('steel-hit', d, .34, f, t)) return;
      nz(t, .04, 'highpass', 3600, 7100, .24, d);
      for (const hz of [830, 2260, 3670]) tn(t, .22, 'sine', hz * f, hz * f * .95, .075, d);
    }
  },
  /* magazine out, magazine in, slide */
  reload(dur, weapon) {
    const t = now(), d = strip(0, .12); if (!d) return;
    cancelReloadSound();
    const name = { pistol: 'p9', auto: 'kr7', scatter: 'sweeper' }[weapon];
    if (AU.sounds[name]) {
      stopReload = play(name, d, 1, AU.sounds[name].duration / dur);
      return;
    }
    const g = strip(0, 0, 1, d);
    const stop = () => {
      if (!running.delete(stop)) return;
      g.gain.cancelScheduledValues(now());
      g.gain.setTargetAtTime(0, now(), .008);
    };
    running.add(stop);
    stopReload = stop;
    nz(t, .035, 'highpass', 2500, 4200, .32, g); tn(t, .03, 'square', 260, 180, .07, g);
    nz(t + dur * .5, .05, 'highpass', 1700, 3200, .4, g); tn(t + dur * .5, .04, 'square', 190, 140, .1, g);
    nz(t + dur * .84, .07, 'bandpass', 2600, 1200, .36, g, 2); nz(t + dur * .93, .03, 'highpass', 3000, 5000, .34, g); tn(t + dur * .93, .05, 'square', 700, 950, .05, g);
  },
  /* active reload succeeded: crisp magazine seat and slide snap */
  activeReload() {
    const t = now(), d = strip(0, .14); if (!d) return;
    nz(t, .028, 'highpass', 3200, 5800, .4, d);
    tn(t, .04, 'square', 640, 960, .11, d);
    nz(t + .036, .045, 'bandpass', 3400, 1800, .36, d, 2.2);
    tn(t + .04, .085, 'triangle', 1240, 1580, .11, d);
  },
  empty() { const t = now(); nz(t, .025, 'highpass', 4200, 6500, .3); tn(t, .03, 'square', 1300, 900, .05); },
  /* an explosion: a crack, a long low roar, and debris coming down */
  boom(p) {
    const t = now(), [d] = at(p, .6); if (!d) return;
    if (play('drum', d, 1.15, vary(.08))) return;
    nz(t, .02, 'highpass', 3000, 6000, .6, d); nz(t, 1, 'lowpass', 1700, 55, 1, d); nz(t + .03, .5, 'bandpass', 500, 120, .55, d);
    tn(t, .7, 'sine', 95, 26, .95, d); tn(t, .25, 'triangle', 180, 50, .45, d);
    for (let i = 0; i < 6; i++) nz(t + .12 + Math.random() * .7, .05 + Math.random() * .06, 'bandpass', 1200 + Math.random() * 2600, 600, .15, d, 3);
  },
  glass(p) {
    const t = now(), [d] = at(p, .4); if (!d) return;
    if (play('office-glass', d, .74, vary(.08))) return;
    nz(t, .25, 'highpass', 5000, 2500, .4, d);
    for (let i = 0; i < 5; i++) { const f = 2200 + Math.random() * 2800; tn(t + Math.random() * .16, .08 + Math.random() * .1, 'triangle', f, f * .9, .07, d); }
  },
  hurt() {
    const t = now(), d = strip(0, .15); if (!d) return;
    tn(t, .32, 'sawtooth', 230, 65, .36, d); tn(t, .32, 'sawtooth', 237, 60, .28, d); nz(t, .22, 'lowpass', 800, 180, .5, d); tn(t, .18, 'sine', 90, 45, .7, d);
  },
  pick() { const t = now(), d = strip(0, .3); if (!d) return; [660, 880, 1320, 1760].forEach((f, i) => { tn(t + i * .06, .1, 'square', f, f, .1, d); tn(t + i * .06, .16, 'triangle', f * 2, f * 2, .06, d); }); },
  bad() {
    const t = now();
    tn(t, .2, 'sawtooth', 300, 280, .24); tn(t, .2, 'square', 150, 140, .14); tn(t + .22, .34, 'sawtooth', 200, 170, .26); tn(t + .22, .34, 'square', 100, 85, .16);
  },
  /* the brackets on a raider have started to flash: the shot is close */
  warn(p) {
    warning(.45);
    const t = now(), [d] = at(p, .1); if (!d) return;
    // Keep both pulses above the radio, including for a distant shooter.
    for (const a of [t, t + .085]) tn(a, .075, 'square', 1900, 1900, .19, d);
  },
  /* the multiplier went up to m */
  combo(m) { const t = now(), f = 440 * Math.pow(1.189, m); tn(t, .07, 'square', f, f, .1); tn(t + .07, .14, 'square', f * 1.5, f * 1.5, .1); tn(t + .07, .2, 'triangle', f * 3, f * 3, .05); },
  heatOn() { const t = now(), d = strip(0, .3); if (!d) return; tn(t, .5, 'sawtooth', 120, 1800, .12, d); nz(t, .5, 'bandpass', 600, 5000, .2, d, 4); tn(t + .45, .25, 'triangle', 1800, 1800, .09, d); },
  heatOff() { const t = now(), d = strip(0, .3); if (!d) return; tn(t, .6, 'sawtooth', 1400, 90, .12, d); nz(t, .4, 'bandpass', 4000, 500, .16, d, 4); },
  /* a rocket leaving the gunboat, or a grenade leaving a hand */
  launch(kind, p) {
    warning(.5);
    const t = now(), [d] = at(p, .4); if (!d) return;
    if (kind === 'rocket') { nz(t, .6, 'bandpass', 400, 2600, .4, d, 2.5); tn(t, .6, 'sawtooth', 90, 230, .14, d); }
    else nz(t, .28, 'bandpass', 900, 1900, .2, d, 3);
  },
  /* The gunboat's gun winding up over dur seconds. Returns a function that cuts it short. */
  charge(dur, p) {
    warning(dur);
    const c = AU.ctx, t = now(), [d] = at(p, .3); if (!d) return () => {};
    const shutters = play('shutters', d, .54, Math.max(1, 1.35 / dur));
    const o = c.createOscillator(), g = c.createGain(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(880, t + dur);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.15, t + dur);
    o.connect(g); g.connect(d); o.start(t); o.stop(t + dur + .05);
    const stop = () => { running.delete(stop); if (shutters) shutters(); try { g.gain.cancelScheduledValues(c.currentTime); g.gain.setTargetAtTime(0, c.currentTime, .02); o.stop(c.currentTime + .12); } catch { /* already stopped */ } };
    running.add(stop); o.onended = () => running.delete(stop);
    return stop;
  },
  /* Start the cannon's rumble with the crack so they decay as one blast. */
  cannon(p) {
    const t = now(), [d] = at(p, .48); if (!d) return;
    if (play('naval-gun', d, 1.65, vary(.03))) return;
    report(t, 'scatter', .55, 1.1, 58, .34, d);
    nz(t, 1.2, 'lowpass', 680, 90, 1.05, d);
  },
  jam(p) {
    const t = now(), [d] = at(p, .1); if (!d) return;
    const stop = play('stall', d, .66);
    if (stop) return stop;
    tn(t, .25, 'sawtooth', 900, 120, .18); nz(t, .15, 'bandpass', 3000, 800, .28, null, 3);
  },
  sink(p) {
    const [d] = at(p, .18);
    return !!d && !!play('sinking', d, 1, 1.16);
  },
  /* One heel strike and the sole landing, timed by the camera bob. */
  step(surface) {
    const t = now(), f = vary(.1);
    if (AU.sounds[surface]) {
      lastStep = (lastStep + 1 + Math.floor(rnd(0, 3))) % 4;
      play(surface, AU.fx, surface === 'concrete' ? .4 : .24, vary(.04), t, lastStep * .4, .4);
      return;
    }
    if (surface === 'concrete' || surface === 'deck') {
      const deck = surface === 'deck', d = strip(0, deck ? .16 : .55); if (!d) return;
      nz(t, .045, 'bandpass', (deck ? 850 : 2300) * f, 440, .22, d);
      nz(t + .038, .105, 'lowpass', deck ? 680 : 1450, 140, .34, d);
      tn(t, deck ? .23 : .13, 'sine', (deck ? 103 : 185) * f, deck ? 61 : 110, deck ? .13 : .074, d);
      if (deck) tn(t + .03, .19, 'triangle', 224 * f, 201 * f, .034, d);
    } else {
      nz(t, .09, 'bandpass', 1300 * vary(.25), 500, .1, null, 1.2);
      nz(t, .05, 'lowpass', 300, 120, .16);
    }
  },
  /* a menu button. Not while the game is paused: the clock is stopped, and the click would sound on resume. */
  ui() { if (AU.ctx && AU.ctx.state === 'running') tn(now(), .04, 'square', 880, 1320, .07); }
};
