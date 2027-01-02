import { T, V3 } from './three.js';
import { EYE, clamp } from './util.js';
import { view } from './gfx.js';
import { game, pl, world, rail, hooks, mult } from './state.js';
import { STAGES, loadStage } from './stages.js';
import { startWave } from './rail.js';
import { openDoor } from './props.js';
import { spawnBoss } from './boss.js';
import { headPos } from './figures.js';
import { toScreen } from './hud.js';
import { newGame, toTitle } from './flow.js';
import { AU, sfx, ambienceCue, startAmbience, sfxHush } from './audio.js';
import { say, bark, audition, voiceHush, voiceState, lineSeconds, LINES } from './voice.js';
import { hurt, setWeapon } from './combat.js';
import { musicState, musicForce, musicHeld } from './music.js';

/* Test hooks, loaded only with ?debug=1 or #debug. Use them from the browser console:
     sodiumQuay.check(aspect)  list hidden or off-screen targets and blocked walk paths, for every stage;
                               aspect is width / height, 16 / 9 if left out
     sodiumQuay.go(stage, n)   start a game standing at rail node n of a stage
     sodiumQuay.targets()      screen positions of what can be shot right now; k = how far its warning brackets
                               have closed, 0 to 1
     sodiumQuay.state()        a summary of the game state
     sodiumQuay.boss()         the gunboat's health, the part of its fight and whether its core is open
     sodiumQuay.weapon(k)      take the weapon 'pistol', 'auto' or 'scatter', with its full ammunition
     sodiumQuay.sound()        the audio clock, which voice lines are loaded, and what the music is playing
     sodiumQuay.levels(s)      a promise of the peak and RMS level (dB) of each bus over s seconds
     sodiumQuay.record(s)      a promise of s seconds of what the speakers get: { rate, pcm } with 16-bit mono
                               samples in base64. tools/sound-check.mjs uses these.
     sodiumQuay.sfx, .say(id), .bark(id), .lines   the sound effects and the voices, to try by hand
     sodiumQuay.seconds(id)    how long a line takes to say
     sodiumQuay.hush(), .title(), .die(), .clear(), .bossNode(stage)   steps the sound check takes:
                               stop the voices, go to the title, lose, clear the stage, find the gunboat's stop
     sodiumQuay.audition(name, who)   play talk/audition/NAME.mp3 through the arcade effects of a speaker
                               ('announcer' if left out), to choose a voice by ear; dev server only
     sodiumQuay.music(cue, n)  hold a cue of the music at intensity n (0 to 2) whatever the game does;
                               a cue of null is silence, and music() gives it back to the game */
window.sodiumQuay = {
  go(stage, node) {
    newGame(stage); game.opening = null;   // the opening is said, but the game does not wait for it
    const n = STAGES[stage].rail[node];
    rail.i = node; rail.pos.set(n.p[0], EYE, n.p[1]); rail.look.fromArray(n.l); rail.phase = 'hold'; rail.hold = 0;
    const doorPos = n.open ? openDoor(n.open) : null;
    if (n.arriveCue) ambienceCue(n.arriveCue, doorPos);
    else if (n.cue === 'approach') ambienceCue(n.cue);
    if (n.boss) spawnBoss(n);
    rail.wave = n.w ? startWave(n) : null;
  },

  check(aspect = 16 / 9) {
    // same field-of-view rule as resize() in gfx.js
    const fov = clamp(2 * Math.atan(Math.tan(46 * Math.PI / 180) / aspect) * 180 / Math.PI, 56, 100);
    const out = [], cam = new T.PerspectiveCamera(fov, aspect, .1, 280), rc = new T.Raycaster();
    STAGES.forEach((st, si) => {
      loadStage(si);
      const boxes = world.solids.map(m => new T.Box3().setFromObject(m).expandByScalar(.3));
      st.rail.forEach((n, ni) => {
        const eye = new V3(n.p[0], EYE, n.p[1]);
        if (ni > 0) {
          const a = new V3(st.rail[ni - 1].p[0], EYE, st.rail[ni - 1].p[1]);
          for (let k = 0; k <= 30; k++) {
            const q = a.clone().lerp(eye, k / 30);
            boxes.forEach((b, bi) => { if (b.containsPoint(q)) out.push(`S${si} N${ni} path blocked near ${q.x.toFixed(1)},${q.z.toFixed(1)} by solid ${bi}`); });
          }
        }
        // the wave of the node, and the raiders that come onto the pier during the gunboat's fight
        const specs = (n.w || []).concat(...(n.crew || []));
        if (!specs.length) return;
        cam.position.copy(eye); cam.lookAt(new V3().fromArray(n.l)); cam.updateMatrixWorld();
        specs.forEach((s, wi) => {
          const crossing = !!(s.from && s.to && !s.p);
          if (n.pass && (s.k || 'grunt') !== 'worker' && !crossing) out.push(`S${si} N${ni} W${wi} passing raider has no exit`);
          const tall = s.k === 'heavy' ? 1.18 : 1;
          const visibleFrom = (pos, fromEye, camView) => {
            for (const [nm, hy] of [['head', 1.62 * tall], ['chest', 1.2 * tall]]) {
              const t = pos.clone(); t.y += hy;
              const dir = t.clone().sub(fromEye), dist = dir.length(); rc.set(fromEye, dir.normalize());
              const h = rc.intersectObjects(world.solids, false);
              if (h.length && h[0].distance < dist - .15) return { ok: false, nm, hit: h[0].point };
              const q = t.clone().project(camView);
              if (nm === 'head' && (Math.abs(q.x) > .9 || Math.abs(q.y) > .88)) return { ok: false, off: q };
            }
            return { ok: true };
          };
          if (crossing) {
            const a = new V3().fromArray(s.from), b = new V3().fromArray(s.to);
            const next = n.pass && st.rail[ni + 1];
            const views = [{ eye, look: new V3().fromArray(n.l) }];
            if (next) {
              const e2 = new V3(next.p[0], EYE, next.p[1]), l2 = new V3().fromArray(next.l);
              views.push({ eye: eye.clone().lerp(e2, .5), look: views[0].look.clone().lerp(l2, .5) });
            }
            let seen = false;
            for (const v of views) {
              cam.position.copy(v.eye); cam.lookAt(v.look); cam.updateMatrixWorld();
              for (const u of [.25, .5, .75]) if (visibleFrom(a.clone().lerp(b, u), v.eye, cam).ok) { seen = true; break; }
              if (seen) break;
            }
            cam.position.copy(eye); cam.lookAt(new V3().fromArray(n.l)); cam.updateMatrixWorld();
            if (!seen) out.push(`S${si} N${ni} W${wi} ${s.k || 'grunt'} crossing path never visible`);
            return;
          }
          const p = new V3().fromArray(s.p || s.to);
          for (const [nm, hy] of [['head', 1.62 * tall], ['chest', 1.2 * tall]]) {
            const t = p.clone(); t.y += hy;
            const dir = t.clone().sub(eye), dist = dir.length(); rc.set(eye, dir.normalize());
            const h = rc.intersectObjects(world.solids, false);
            if (h.length && h[0].distance < dist - .15) out.push(`S${si} N${ni} W${wi} ${s.k || 'grunt'} ${nm} hidden at ${h[0].point.x.toFixed(1)},${h[0].point.y.toFixed(1)},${h[0].point.z.toFixed(1)}`);
            const q = t.clone().project(cam);
            if (nm === 'head' && (Math.abs(q.x) > .9 || Math.abs(q.y) > .88)) out.push(`S${si} N${ni} W${wi} off screen ${q.x.toFixed(2)},${q.y.toFixed(2)}`);
          }
        });
      });
    });
    toTitle();
    return out;
  },

  targets() {
    const o = [];
    for (const e of world.ents) {
      if (!e.alive || !e.hittable) continue;
      let p = null;
      if (e.type === 'fig' && e.hostile && e.mesh && (e.state === 'aim' || e.state === 'run')) p = headPos(e);
      else if (e.type === 'proj') p = e.mesh.position;
      else if (e.type === 'boss') p = e.telePos(new V3());
      const s = p && toScreen(p);
      if (s && s.x > 4 && s.y > 4 && s.x < view.W - 4 && s.y < view.H - 4) o.push({ x: s.x, y: s.y, t: e.type, k: e.tele || 0 });
    }
    return o;
  },

  ambience(kind) { if (kind) startAmbience(kind); else sfxHush(); },
  ambienceCue,
  sfx, say, audition, lines: LINES, seconds: lineSeconds, music: musicForce, hush: voiceHush, title: toTitle,
  die() { game.health = 1; hurt(1, true); },
  weapon: setWeapon,
  clear() { hooks.stageClear(); },
  bossNode: stage => STAGES[stage].rail.findIndex(n => n.boss),
  bark: id => bark(id, new V3(0, EYE, rail.pos.z - 12), { force: true }),

  sound: () => ({ clock: AU.ctx ? AU.ctx.state : 'none', time: AU.ctx ? AU.ctx.currentTime : 0, muted: AU.muted, guns: Object.keys(AU.guns), sounds: Object.keys(AU.sounds), voice: voiceState(), music: musicState(), held: musicHeld() }),

  levels(seconds = 2) {
    const c = AU.ctx; if (!c) return Promise.resolve(null);
    const taps = { ambience: AU.ambience, fx: AU.fx, vox: AU.vox, music: AU.duck, master: AU.lim }, m = {};
    for (const k in taps) { const a = c.createAnalyser(); a.fftSize = 1024; taps[k].connect(a); m[k] = { a, buf: new Float32Array(1024), peak: 0, sum: 0, n: 0 }; }
    return new Promise(done => {
      const iv = setInterval(() => {
        for (const k in m) { const x = m[k]; x.a.getFloatTimeDomainData(x.buf); for (const v of x.buf) { x.peak = Math.max(x.peak, Math.abs(v)); x.sum += v * v; x.n++; } }
      }, 20);
      setTimeout(() => {
        clearInterval(iv);
        const db = v => v > 0 ? +(20 * Math.log10(v)).toFixed(1) : -120, out = {};
        for (const k in m) { taps[k].disconnect(m[k].a); out[k] = { peak: db(m[k].peak), rms: db(Math.sqrt(m[k].sum / Math.max(1, m[k].n))) }; }
        done(out);
      }, seconds * 1000);
    });
  },

  record(seconds = 3) {
    const c = AU.ctx; if (!c) return Promise.resolve(null);
    const sp = c.createScriptProcessor(4096, 2, 1), mute = c.createGain(), parts = [];
    mute.gain.value = 0; AU.lim.connect(sp); sp.connect(mute); mute.connect(c.destination);
    sp.onaudioprocess = e => { const l = e.inputBuffer.getChannelData(0), r = e.inputBuffer.getChannelData(1), x = new Float32Array(l.length); for (let i = 0; i < l.length; i++) x[i] = (l[i] + r[i]) / 2; parts.push(x); };
    return new Promise(done => setTimeout(() => {
      AU.lim.disconnect(sp); sp.disconnect(); sp.onaudioprocess = null;
      const n = parts.reduce((a, p) => a + p.length, 0), pcm = new Int16Array(n); let o = 0;
      for (const p of parts) for (const v of p) pcm[o++] = Math.max(-1, Math.min(1, v)) * 32767;
      const u = new Uint8Array(pcm.buffer); let s = '';
      for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
      done({ rate: c.sampleRate, pcm: btoa(s) });
    }, seconds * 1000));
  },

  /* the gunboat: its health, the part of the fight (0 to 2), whether its core is open, and its raiders still up */
  boss() {
    const e = world.ents.find(o => o.type === 'boss' && o.alive);
    return e ? { hp: e.hp, max: e.max, part: e.part, open: e.teleOn || e.stall > 0, stall: e.stall, crew: e.crew.left, dying: e.dying >= 0 } : null;
  },

  state: () => ({
    mode: game.mode, stage: game.stage, node: rail.i, phase: rail.phase, score: game.score, health: game.health, time: game.time,
    combo: game.combo, mult: mult(), diff: game.diff, mag: pl.mag, reserve: pl.reserve,
    reloading: pl.reloading, reload: pl.reload, reloadTry: pl.reloadTry,
    ents: world.ents.filter(e => e.alive).length, glows: world.glows.length,
    left: rail.wave ? rail.wave.left : null, opening: !!game.opening
  })
};
