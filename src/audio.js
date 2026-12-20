import { game } from './state.js';

/* All sound is synthesized with Web Audio; the game ships no audio files. */
export const AU = { ctx: null, out: null, mus: null, lp: null, nb: null, muted: false, next: 0, step: 0, heat: 0 };

/* Call from a click or key handler: browsers only start audio on a user gesture. */
export function audioInit() {
  if (AU.ctx) { if (AU.ctx.state === 'suspended') AU.ctx.resume(); return; }
  try {
    const C = window.AudioContext || window.webkitAudioContext, c = AU.ctx = new C();
    const comp = c.createDynamicsCompressor(); comp.connect(c.destination);
    AU.out = c.createGain(); AU.out.gain.value = AU.muted ? 0 : .5; AU.out.connect(comp);
    AU.mus = c.createGain(); AU.mus.gain.value = .55; AU.mus.connect(AU.out);
    AU.lp = c.createBiquadFilter(); AU.lp.type = 'lowpass'; AU.lp.frequency.value = 520; AU.lp.connect(AU.mus);
    const b = c.createBuffer(1, c.sampleRate, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    AU.nb = b; AU.next = c.currentTime + .1;
  } catch { AU.ctx = null; }
}

const now = () => AU.ctx ? AU.ctx.currentTime : 0;

/* filtered noise burst */
function nz(t, dur, type, f0, f1, peak, dest) {
  const c = AU.ctx; if (!c) return;
  const s = c.createBufferSource(); s.buffer = AU.nb; s.loop = true;
  const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = c.createGain(); g.gain.setValueAtTime(peak, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(dest || AU.out); s.start(t, Math.random() * .5); s.stop(t + dur + .03);
}

/* pitched tone with a slide from f0 to f1 */
function tn(t, dur, type, f0, f1, peak, dest) {
  const c = AU.ctx; if (!c) return;
  const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = c.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(peak, t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(g); g.connect(dest || AU.out); o.start(t); o.stop(t + dur + .03);
}

export const sfx = {
  shot(w) {
    const t = now();
    if (w === 'scatter') { nz(t, .32, 'lowpass', 2600, 300, .9); tn(t, .25, 'sine', 120, 40, .8); }
    else if (w === 'auto') { nz(t, .1, 'bandpass', 1800, 700, .6); tn(t, .08, 'square', 220, 90, .22); }
    else { nz(t, .16, 'lowpass', 3800, 500, .7); tn(t, .12, 'sine', 190, 60, .6); }
  },
  eshot() { const t = now(); nz(t, .14, 'bandpass', 900, 400, .45); tn(t, .1, 'sawtooth', 140, 70, .2); },
  down() { tn(now(), .14, 'square', 520, 180, .15); },
  head() { const t = now(); tn(t, .07, 'square', 980, 980, .13); tn(t + .06, .12, 'square', 1470, 1470, .13); },
  clank() { const t = now(); tn(t, .06, 'square', 320, 240, .14); nz(t, .05, 'highpass', 3000, 5000, .2); },
  reload(d) { const t = now(); nz(t, .04, 'highpass', 2500, 4000, .35); nz(t + d * .55, .05, 'highpass', 1800, 3000, .4); tn(t + d * .92, .05, 'square', 700, 900, .07); },
  empty() { nz(now(), .03, 'highpass', 4000, 6000, .25); },
  boom() { const t = now(); nz(t, .9, 'lowpass', 1400, 60, 1); tn(t, .6, 'sine', 90, 28, .9); },
  glass() { const t = now(); nz(t, .25, 'highpass', 5000, 2500, .4); tn(t, .1, 'triangle', 2400, 1800, .1); tn(t + .05, .12, 'triangle', 3100, 2200, .08); },
  hurt() { const t = now(); tn(t, .3, 'sawtooth', 220, 70, .4); nz(t, .2, 'lowpass', 700, 200, .5); },
  pick() { const t = now(); [660, 880, 1320].forEach((f, i) => tn(t + i * .07, .12, 'triangle', f, f, .2)); },
  bad() { const t = now(); tn(t, .18, 'sawtooth', 300, 280, .25); tn(t + .2, .3, 'sawtooth', 200, 180, .25); },
  clear() { const t = now(); [392, 523, 659, 784].forEach((f, i) => tn(t + i * .14, .3, 'triangle', f, f, .22)); }
};

/* Music: a 16-step loop over four bars. `heat` eases toward 1 in combat and adds drums and hats. */
const BASS = [73.42, 73.42, 87.31, 65.41];
const BPAT = [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 0];
const LEAD = [0, 0, 587.3, 0, 0, 0, 523.3, 0, 0, 0, 440, 0, 0, 349.2, 0, 0];
export function music(combat) {
  const c = AU.ctx; if (!c || game.mode !== 'play' || game.paused) return;
  const sd = 60 / 104 / 4;
  AU.heat += ((combat ? 1 : 0) - AU.heat) * .04;
  if (AU.next < c.currentTime) AU.next = c.currentTime + .05;
  while (AU.next < c.currentTime + .15) {
    const t = AU.next, s = AU.step % 16, bar = (AU.step >> 4) % 4, h = AU.heat;
    if (s % 8 === 0 || (h > .5 && s % 4 === 0)) tn(t, .16, 'sine', 120, 38, .7, AU.mus);
    if (BPAT[s]) { const f = BASS[bar] * (s === 13 ? 1.5 : 1); tn(t, sd * 1.6, 'sawtooth', f, f, .2 + .12 * h, AU.lp); }
    if (h > .4 && s % 2 === 1) nz(t, .03, 'highpass', 7000, 9000, .1, AU.mus);
    if (h > .5 && s % 8 === 4) nz(t, .12, 'bandpass', 1800, 900, .22, AU.mus);
    if (h < .6 && LEAD[s] && bar % 2 === 0) tn(t, .5, 'triangle', LEAD[s], LEAD[s], .05, AU.mus);
    AU.next += sd; AU.step++;
  }
}
