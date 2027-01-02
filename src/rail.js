import { rnd, smooth, EYE, REDUCED } from './util.js';
import { camera, view } from './gfx.js';
import { game, pl, rail, hooks } from './state.js';
import { spawnFigure, figGone } from './figures.js';
import { openDoor } from './props.js';
import { spawnBoss } from './boss.js';
import { sfx, ambienceCue } from './audio.js';
import { saying } from './voice.js';
import { bannerHide } from './ui.js';

/* The camera walk. rail.phase is 'move' (walking to node i), 'hold' (standing at node i
   until its wave is cleared), or 'done'. Node format: see stages.js. */

/* Every stage stands at its first node until its opening has been said. This many seconds is the longest it
   waits, in case the browser holds the sound and the lines never end. */
const OPENING_MAX = 20;

export function startWave(n) {
  const w = { left: 0, t: 0, pass: !!n.pass, figs: [] };
  for (const s of n.w) spawnFigure(s, w);
  return w;
}

export function railStart({ rail: nodes, footing }) {
  rail.footing = footing;
  rail.nodes = nodes; rail.i = 0; const n = nodes[0];
  rail.pos.set(n.p[0], EYE, n.p[1]); rail.look.fromArray(n.l); rail.phase = 'hold'; rail.hold = 0; rail.walk = 0;
  rail.wave = n.w ? startWave(n) : null;
}

function railNext() {
  rail.i++;
  if (rail.i >= rail.nodes.length) { rail.phase = 'done'; hooks.stageClear(); return; }
  const n = rail.nodes[rail.i];
  if (n.cue) ambienceCue(n.cue);
  rail.fp.copy(rail.pos); rail.fl.copy(rail.look); rail.tp.set(n.p[0], EYE, n.p[1]); rail.tl.fromArray(n.l);
  rail.dur = n.t || Math.max(1.1, rail.fp.distanceTo(rail.tp) / 3.4); rail.t = 0; rail.phase = 'move'; rail.wave = null;
}

export function railUpdate(dt) {
  if (rail.phase === 'move') {
    // a footstep at the bottom of each bob of the head
    const st = Math.floor(rail.walk * 7.5 / Math.PI + .5);
    rail.t += dt / rail.dur; rail.walk += dt;
    if (Math.floor(rail.walk * 7.5 / Math.PI + .5) !== st) sfx.step(rail.footing);
    const k = smooth(Math.min(1, rail.t));
    rail.pos.lerpVectors(rail.fp, rail.tp, k); rail.look.lerpVectors(rail.fl, rail.tl, k);
    if (rail.t >= 1) {
      const n = rail.nodes[rail.i];
      const doorPos = n.open ? openDoor(n.open) : null;
      if (n.arriveCue) ambienceCue(n.arriveCue, doorPos);
      if (n.boss) spawnBoss(n);
      rail.wave = n.w ? startWave(n) : null; rail.phase = 'hold'; rail.hold = 0;
    }
  } else if (rail.phase === 'hold') {
    rail.hold += dt;
    if (game.opening && (rail.hold > OPENING_MAX || !saying(game.opening))) {
      game.opening = null; game.hudDirty = true;
      bannerHide(Math.max(0, 2.2 - rail.hold) * 1000);   // after an early skip, not over the first raiders
    }
    const n = rail.nodes[rail.i], w = rail.wave;
    if (w) {
      w.t += dt;
      // safety net: after 45 s any raider still up retreats, so a wave can never block the game
      if (w.t > 45 && w.left > 0) for (const e of w.figs) if (e.alive && e.hostile && e.state !== 'dying') figGone(e);
    }
    const done = !game.opening && (!w || w.pass || w.left <= 0) && (!n.boss || game.bossDead);
    if (done && rail.hold >= (n.wait || (w && !w.pass ? .7 : .05))) railNext();
  }
}

/* Place the camera on the rail, then add head bob, a slight lean toward the cursor, and shake. */
export function camUpdate(dt) {
  camera.position.copy(rail.pos);
  if (rail.phase === 'move' && !REDUCED) { camera.position.y += Math.sin(rail.walk * 7.5) * .035; camera.position.x += Math.sin(rail.walk * 3.75) * .02; }
  camera.lookAt(rail.look);
  if (pl.seen && !pl.touch) { camera.rotateY(-(pl.mx / view.W - .5) * .07); camera.rotateX(-(pl.my / view.H - .5) * .05); }
  if (game.shake > 0) {
    const s = game.shake * (REDUCED ? .005 : .022);
    camera.rotateZ(rnd(-s, s)); camera.rotateX(rnd(-s, s)); game.shake = Math.max(0, game.shake - dt * 2.4);
  }
}
