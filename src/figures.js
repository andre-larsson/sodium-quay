import { T, V3 } from './three.js';
import { rnd, clamp, smooth, tmpA, tmpB } from './util.js';
import { camera } from './gfx.js';
import { mat } from './assets.js';
import { game, world, mult } from './state.js';
import { sfx } from './audio.js';
import { burst, boomFx } from './effects.js';
import { part, addEnt, entRemove, proxy } from './world.js';
import { banner } from './ui.js';
import { addScore, hurt, launch, tracer } from './combat.js';

/* People: raiders (grunt, heavy, thrower) and dock workers.

   A spawn spec, as written in a stage's rail (stages.js):
     k     'grunt' (default) | 'heavy' | 'thrower' | 'worker'
     p     [x, y, z] where the figure stands; y is the floor height there
     from  start point; the figure runs from it to p. Without it the figure rises in place.
     to    with from and no p: a worker who runs across and leaves safe
     d     delay in seconds after the wave starts
     c     'crate' | 'bar': cover placed in front of p when the stage loads
     roof  rises out of the box it stands on (drop 1.95 m)
     drop  how far below p the figure starts and ducks

   States: wait -> rise or run -> aim -> (fire) -> duck -> rise ... ; cower for workers; dying. */

const FIG = {
  grunt: { coat: 0xe2452b, legs: 0x20262b, head: 0x14181b },
  heavy: { coat: 0xb5351f, legs: 0x20262b, head: 0x14181b },
  thrower: { coat: 0xe2452b, legs: 0x3a2a22, head: 0x14181b },
  worker: { coat: 0x2d4f7c, legs: 0x2d4f7c, head: 0xd9a37a }
};

export function makeFigure(kind) {
  const g = new T.Group(), c = FIG[kind]; g.rotation.order = 'YXZ';
  const coat = mat(c.coat, { em: .42 }), legs = mat(c.legs, { em: .3 }), head = mat(c.head, { em: .35 });
  const l1 = part(g, .2, .82, .22, legs, -.13, 0, 0), l2 = part(g, .2, .82, .22, legs, .13, 0, 0);
  part(g, .54, .62, .3, coat, 0, .82, 0);
  part(g, .25, .27, .25, head, 0, 1.47, 0);
  if (kind === 'worker') {
    // lime vest with bands, white hard hat, hands up
    const vest = mat(0xc9f23a, { em: .8 }), band = mat(0xe8f0f2, { em: .8 });
    part(g, .58, .44, .34, vest, 0, .96, 0);
    part(g, .6, .06, .36, band, 0, 1.06, 0); part(g, .6, .06, .36, band, 0, 1.24, 0);
    part(g, .31, .13, .33, mat(0xf4f7f8, { em: .75 }), 0, 1.7, 0);
    part(g, .13, .55, .13, coat, -.35, 1.36, 0); part(g, .13, .55, .13, coat, .35, 1.36, 0);
    part(g, .13, .12, .13, head, -.35, 1.91, 0); part(g, .13, .12, .13, head, .35, 1.91, 0);
  } else {
    // red coat, masked head with a bright visor slit, arms forward on a gun
    part(g, .2, .06, .03, mat(0xffe2a8, { basic: 1, fog: false }), 0, 1.58, .13);
    part(g, .13, .13, .5, coat, -.24, 1.22, .28); part(g, .13, .13, .5, coat, .24, 1.22, .28);
    part(g, .07, .13, .62, mat(0x0c0f11, { em: .1 }), 0, 1.24, .6);
    if (kind === 'heavy') {
      const st = mat(0x76838f, { em: .4 });
      part(g, .62, .5, .38, st, 0, .9, 0); part(g, .31, .14, .31, st, 0, 1.68, 0);
      part(g, .2, .12, .34, st, -.37, 1.34, 0); part(g, .2, .12, .34, st, .37, 1.34, 0);
      g.scale.setScalar(1.18);
    } else {
      part(g, .29, .08, .29, mat(0x14181b, { em: .2 }), 0, 1.72, 0);
      if (kind === 'thrower') { const ye = mat(0xf2c230, { em: .6 }); part(g, .56, .1, .32, ye, 0, 1.1, 0); part(g, .3, .09, .3, ye, 0, 1.74, 0); }
    }
  }
  g.userData.legs = [l1, l2];
  return g;
}

/* seconds a raider aims before firing; scaled by difficulty */
const aimTime = kind => ({ grunt: 2.3, heavy: 2.9, thrower: 2.2 })[kind] * game.aimK;

export function headPos(e) {
  const p = e.mesh ? e.mesh.position : e.p;
  return new V3(p.x, p.y + (e.kind === 'heavy' ? 1.9 : 1.62), p.z);
}

export function spawnFigure(s, wave) {
  const kind = s.k || 'grunt';
  const e = {
    type: 'fig', kind, hostile: kind !== 'worker', alive: true, hittable: false, proxies: [], wave, s,
    hp: kind === 'heavy' ? 3 : 1, state: 'wait', t: -(s.d || 0), mesh: null,
    p: new V3().fromArray(s.p || s.to), from: s.from ? new V3().fromArray(s.from) : null,
    drop: s.drop || (s.roof ? 1.95 : .85), canDuck: !s.from, aimT: 0, aimDur: 1, tele: 0, leaving: false, walk: 0, shots: 0, duckT: 1,
    update(dt) { figUpdate(this, dt); },
    onHit(zone, pt, dmg) { return figHit(this, zone, pt, dmg); },
    telePos(v) { const m = this.mesh.position; return v.set(m.x, m.y + (this.kind === 'heavy' ? 1.5 : 1.3), m.z); }
  };
  wave.figs.push(e);
  if (e.hostile) wave.left++;
  return addEnt(e);
}

function figAppear(e) {
  const g = e.mesh = makeFigure(e.kind);
  // hit boxes are a little larger than the body, so distant targets are fair
  proxy(g, .8, 1.5, .62, 0, .75, 0, e, 'body'); proxy(g, .46, .46, .46, 0, 1.63, 0, e, 'head');
  if (e.from) { g.position.copy(e.from); e.state = 'run'; }
  else { g.position.copy(e.p); g.position.y -= e.drop; e.state = 'rise'; }
  e.t = 0; e.hittable = true; world.hitDirty = true; world.G.add(g);
}

function figArrive(e) {
  if (e.leaving) { figGone(e, true); return; }
  if (e.hostile) { e.state = 'aim'; e.aimDur = e.aimT = aimTime(e.kind) * (e.shots ? .8 : 1); }
  else if (e.s.from && !e.s.p) { figGone(e, true); return; }
  else e.state = 'cower';
  e.t = 0;
}

/* The figure leaves without being shot. safe = a worker who got away, which scores. */
export function figGone(e, safe) {
  if (!e.alive) return;
  if (e.hostile && e.state !== 'dying' && e.wave) e.wave.left--;
  if (safe && !e.hostile && e.state !== 'dying') { game.stats.safe++; addScore(200, headPos(e), 'SAFE '); }
  entRemove(e);
}

export function figKill(e, head, silent) {
  if (e.state === 'dying' || e.state === 'wait') return;
  const hp = headPos(e);
  e.state = 'dying'; e.t = 0; e.hittable = false; e.tele = 0; world.hitDirty = true;
  if (e.wave) e.wave.left--;
  burst(hp, 8, 'red', 3.5, .08);
  if (silent) return;
  game.stats.kills++;
  const base = ({ grunt: 100, heavy: 300, thrower: 150 })[e.kind] + (head ? 100 : 0);
  if (head) { game.stats.heads++; sfx.head(); } else sfx.down();
  addScore(base * mult(), hp, head ? 'HEAD ' : '');
}

export function workerDown(e) {
  if (e.state === 'dying' || e.state === 'wait') return;
  const hp = headPos(e);
  e.state = 'dying'; e.t = 0; e.hittable = false; world.hitDirty = true;
  game.stats.workersHit++; sfx.bad(); addScore(-1000, hp, ''); banner('Dock worker hit', '−1000 and one health', 1500);
  hurt(1, true);
}

function figHit(e, zone, pt, dmg) {
  if (e.state === 'dying') return false;
  if (!e.hostile) { workerDown(e); return false; }
  const head = zone === 'head';
  e.hp -= head ? 99 : dmg;
  if (e.hp <= 0) figKill(e, head);
  else { e.aimT = Math.min(e.aimDur, e.aimT + .45); burst(pt, 6, 'spark', 3, .06); sfx.clank(); addScore(20, pt, 'ARMOR '); }
  return true;
}

function enemyFire(e) {
  e.shots++;
  const m = e.mesh.position;
  tmpA.set(m.x, m.y + 1.28, m.z); tmpB.copy(camera.position).sub(tmpA).normalize(); tmpA.addScaledVector(tmpB, .9);
  boomFx(tmpA, 1.7, 0xffe2a8, .1); sfx.eshot();
  tracer(tmpA, .16);
  hurt(1);
}

function figUpdate(e, dt) {
  e.t += dt;
  if (e.state === 'wait') { if (e.t >= 0) figAppear(e); return; }
  const g = e.mesh, m = g.position;
  e.tele = 0;
  switch (e.state) {
    case 'rise': {
      const k = Math.min(1, e.t / .38); m.y = e.p.y - e.drop * (1 - smooth(k));
      if (k >= 1) figArrive(e);
      break;
    }
    case 'run': {
      const d = e.dest || e.p, dx = d.x - m.x, dz = d.z - m.z, L = Math.hypot(dx, dz), sp = (e.hostile ? 3.9 : 4.6) * dt;
      e.walk += dt * 11;
      const sw = Math.sin(e.walk) * .2, lg = g.userData.legs; lg[0].position.z = sw; lg[1].position.z = -sw;
      if (L <= sp) { m.x = d.x; m.z = d.z; lg[0].position.z = lg[1].position.z = 0; figArrive(e); }
      else { m.x += dx / L * sp; m.z += dz / L * sp; g.rotation.y = Math.atan2(dx, dz); }
      break;
    }
    case 'aim': {
      // e.tele (0..1) drives the closing brackets on the overlay
      e.aimT -= dt; e.tele = clamp(1 - e.aimT / e.aimDur, .01, 1);
      if (e.aimT <= 0) {
        e.tele = 0;
        tmpA.copy(m).sub(camera.position); camera.getWorldDirection(tmpB);
        if (tmpA.dot(tmpB) > 0) { if (e.kind === 'thrower') { e.shots++; launch(headPos(e), 'grenade'); } else enemyFire(e); }
        if (!e.alive || game.mode !== 'play') return;
        if (e.canDuck) { e.state = 'duck'; e.t = 0; e.duckT = rnd(1.1, 1.9); }
        else e.aimDur = e.aimT = aimTime(e.kind) * .85;
      }
      break;
    }
    case 'duck': {
      const k = Math.min(1, e.t / .28); m.y = e.p.y - e.drop * smooth(k);
      if (e.leaving) { if (k >= 1) figGone(e, true); break; }
      if (e.t > e.duckT) { e.state = 'rise'; e.t = 0; }
      break;
    }
    case 'cower': {
      if (e.wave.left <= 0 || e.t > 14) { e.state = 'duck'; e.leaving = true; e.t = 0; }
      break;
    }
    case 'dying': {
      const k = Math.min(1, e.t / .4); g.rotation.x = -1.45 * smooth(k);
      if (e.t > 1.1) m.y -= dt * 1.6;
      if (e.t > 2) entRemove(e);
      return;
    }
  }
  if (!e.alive) return;
  if (e.state !== 'run') g.rotation.y = Math.atan2(camera.position.x - m.x, camera.position.z - m.z);
  // left behind by the walk
  tmpA.copy(m).sub(camera.position); camera.getWorldDirection(tmpB); tmpB.y = 0;
  if (tmpA.dot(tmpB) < -1.5) figGone(e, !e.hostile);
}
