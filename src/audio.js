import { V3 } from './three.js';
import { clamp } from './util.js';
import { camera } from './gfx.js';
import { game } from './state.js';

/* Sound effects, and the mixer everything else plays through. Gunfire blends recordings with synthesized effects.

   The mixer:   fx (effects) ─┐
                vox (voices) ─┼─> out (master; 0 when muted) -> limiter -> speakers
     mus -> duck (music) ─────┤
     rev (shared reverb) ─────┘
   Voices are in voice.js and the music in music.js; both wait for audioInit() through onAudio().
   A new sound goes into fx, vox or mus, never straight into out. */
export const AU = { ctx: null, lim: null, out: null, fx: null, vox: null, mus: null, duck: null, rev: null, nb: null, guns: {}, muted: false };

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

/* Start fetching before the first gesture. A late or missing take leaves the
   synthesized shot in place, never a delayed shot after the trigger is up. */
for (const w of ['pistol', 'auto', 'scatter']) {
  fetch(import.meta.env.BASE_URL + 'guns/' + w + '.wav')
    .then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
    .then(data => onAudio(() => {
      AU.ctx.decodeAudioData(data, b => { AU.guns[w] = b; }, () => console.warn('Cannot decode gunshot', w));
    }))
    .catch(e => console.warn('Cannot load gunshot', w, e));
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
  /* magazine out, magazine in, slide */
  reload(dur) {
    const t = now(), d = strip(0, .12); if (!d) return;
    nz(t, .035, 'highpass', 2500, 4200, .32, d); tn(t, .03, 'square', 260, 180, .07, d);
    nz(t + dur * .5, .05, 'highpass', 1700, 3200, .4, d); tn(t + dur * .5, .04, 'square', 190, 140, .1, d);
    nz(t + dur * .84, .07, 'bandpass', 2600, 1200, .36, d, 2); nz(t + dur * .93, .03, 'highpass', 3000, 5000, .34, d); tn(t + dur * .93, .05, 'square', 700, 950, .05, d);
  },
  empty() { const t = now(); nz(t, .025, 'highpass', 4200, 6500, .3); tn(t, .03, 'square', 1300, 900, .05); },
  /* an explosion: a crack, a long low roar, and debris coming down */
  boom(p) {
    const t = now(), [d] = at(p, .6); if (!d) return;
    nz(t, .02, 'highpass', 3000, 6000, .6, d); nz(t, 1, 'lowpass', 1700, 55, 1, d); nz(t + .03, .5, 'bandpass', 500, 120, .55, d);
    tn(t, .7, 'sine', 95, 26, .95, d); tn(t, .25, 'triangle', 180, 50, .45, d);
    for (let i = 0; i < 6; i++) nz(t + .12 + Math.random() * .7, .05 + Math.random() * .06, 'bandpass', 1200 + Math.random() * 2600, 600, .15, d, 3);
  },
  glass(p) {
    const t = now(), [d] = at(p, .4); if (!d) return;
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
  warn(p) { const t = now(), [d] = at(p, .1); if (!d) return; tn(t, .05, 'square', 1900, 1900, .09, d); tn(t + .08, .05, 'square', 1900, 1900, .09, d); },
  /* the multiplier went up to m */
  combo(m) { const t = now(), f = 440 * Math.pow(1.189, m); tn(t, .07, 'square', f, f, .1); tn(t + .07, .14, 'square', f * 1.5, f * 1.5, .1); tn(t + .07, .2, 'triangle', f * 3, f * 3, .05); },
  heatOn() { const t = now(), d = strip(0, .3); if (!d) return; tn(t, .5, 'sawtooth', 120, 1800, .12, d); nz(t, .5, 'bandpass', 600, 5000, .2, d, 4); tn(t + .45, .25, 'triangle', 1800, 1800, .09, d); },
  heatOff() { const t = now(), d = strip(0, .3); if (!d) return; tn(t, .6, 'sawtooth', 1400, 90, .12, d); nz(t, .4, 'bandpass', 4000, 500, .16, d, 4); },
  /* a rocket leaving the gunboat, or a grenade leaving a hand */
  launch(kind, p) {
    const t = now(), [d] = at(p, .4); if (!d) return;
    if (kind === 'rocket') { nz(t, .6, 'bandpass', 400, 2600, .4, d, 2.5); tn(t, .6, 'sawtooth', 90, 230, .14, d); }
    else nz(t, .28, 'bandpass', 900, 1900, .2, d, 3);
  },
  /* The gunboat's gun winding up over dur seconds. Returns a function that cuts it short. */
  charge(dur, p) {
    const c = AU.ctx, t = now(), [d] = at(p, .3); if (!d) return () => {};
    const o = c.createOscillator(), g = c.createGain(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(880, t + dur);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.15, t + dur);
    o.connect(g); g.connect(d); o.start(t); o.stop(t + dur + .05);
    const stop = () => { running.delete(stop); try { g.gain.cancelScheduledValues(c.currentTime); g.gain.setTargetAtTime(0, c.currentTime, .02); o.stop(c.currentTime + .12); } catch { /* already stopped */ } };
    running.add(stop); o.onended = () => running.delete(stop);
    return stop;
  },
  /* Start the cannon's rumble with the crack so they decay as one blast. */
  cannon(p) {
    const t = now(), [d] = at(p, .48); if (!d) return;
    report(t, 'scatter', .55, 1.1, 58, .34, d);
    nz(t, 1.2, 'lowpass', 680, 90, 1.05, d);
  },
  jam() { const t = now(); tn(t, .25, 'sawtooth', 900, 120, .18); nz(t, .15, 'bandpass', 3000, 800, .28, null, 3); },
  /* a boot in the snow */
  step() { const t = now(); nz(t, .09, 'bandpass', 1300 * vary(.25), 500, .1, null, 1.2); nz(t, .05, 'lowpass', 300, 120, .16); },
  /* a menu button. Not while the game is paused: the clock is stopped, and the click would sound on resume. */
  ui() { if (AU.ctx && AU.ctx.state === 'running') tn(now(), .04, 'square', 880, 1320, .07); }
};
