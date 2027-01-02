import { T, V3 } from './three.js';
import { rnd, clamp, smooth, tmpA, tmpB } from './util.js';
import { camera } from './gfx.js';
import { mat, prism, coatTex, legTex, maskTex, faceTex, vestTex, grainTex, PLANE, SHADOW } from './assets.js';
import { game, world, mult } from './state.js';
import { sfx } from './audio.js';
import { say, bark, pick } from './voice.js';
import { burst, boomFx } from './effects.js';
import { part, strut, addEnt, entRemove, proxy } from './world.js';
import { banner } from './ui.js';
import { addScore, hurt, launch, tracer } from './combat.js';

/* People: raiders (grunt, heavy, thrower) and dock workers.

   A spawn spec, as written in a stage's rail (stages.js):
     k     'grunt' (default) | 'heavy' | 'thrower' | 'worker'
     p     [x, y, z] where the figure stands; y is the floor height there
     from  start point; the figure runs from it to p. Without it the figure rises in place.
     to    with from and no p: runs across and exits cleanly (workers score safe, raiders vanish)
     speed optional running speed in m/s
     d     delay in seconds after the wave starts
     c     'crate' | 'bar': cover placed in front of p when the stage loads
     roof  rises out of the box it stands on (drop 1.95 m)
     drop  how far below p the figure starts and ducks

   States: wait -> rise or run -> aim -> (fire) -> duck -> rise ... ; cower for workers; dying. */

const FIG = {
  grunt: { coat: 0xe2452b, legs: 0x20262b },
  heavy: { coat: 0xb5351f, legs: 0x20262b },
  thrower: { coat: 0xe2452b, legs: 0x3a2a22 },
  worker: { coat: 0x2d4f7c, legs: 0x2d4f7c }
};

/* Low-polygon people, as on a 32-bit console: prisms with a painted face, coat and boots.
   A figure stands on its origin and faces +z. The heat values are for the heat sight:
   raiders run hot, a worker's vest and hard hat stay cool, guns and armour are cold. */
const LEG = prism(5, 1.35), TORSO = prism(8, 1.16), HEAD = prism(6, .9), ARM = prism(5, .8), CAP = prism(6, .75), BAND = prism(8, 1.02);

export function makeFigure(kind) {
  const g = new T.Group(), c = FIG[kind], raider = kind !== 'worker'; g.rotation.order = 'YXZ';
  const hot = raider ? .85 : .6;
  const coat = mat(c.coat, { map: coatTex, em: .42, heat: hot }), legs = mat(c.legs, { map: legTex, em: .3, heat: hot - .15 });
  const head = mat(0xffffff, { map: raider ? maskTex : faceTex, em: raider ? .4 : .5, heat: raider ? 1 : .8 });
  const sh = new T.Mesh(PLANE, SHADOW); sh.rotation.x = -Math.PI / 2; sh.scale.set(1, .75, 1); sh.position.y = .09; g.add(sh);
  const l1 = part(g, .2, .84, .22, legs, -.13, 0, 0, LEG), l2 = part(g, .2, .84, .22, legs, .13, 0, 0, LEG);
  part(g, .56, .64, .34, coat, 0, .82, 0, TORSO);
  part(g, .29, .29, .29, head, 0, 1.46, 0, HEAD);
  if (raider) {
    // arms forward on a gun
    const gun = mat(0x0c0f11, { map: grainTex, em: .1 }), glove = mat(0x14181b, { em: .2, heat: .5 });
    strut(g, ARM, .16, coat, new V3(-.28, 1.37, .02), new V3(-.08, 1.29, .5));
    strut(g, ARM, .16, coat, new V3(.28, 1.37, .02), new V3(.08, 1.29, .5));
    part(g, .2, .1, .12, glove, 0, 1.23, .5);
    part(g, .07, .11, .62, gun, 0, 1.27, .6);
    if (kind === 'heavy') {
      // steel chest plate, helmet and shoulder guards
      const st = mat(0x76838f, { map: grainTex, em: .4, heat: .25 });
      part(g, .66, .5, .42, st, 0, .92, 0, TORSO); part(g, .35, .17, .35, st, 0, 1.64, 0, CAP);
      part(g, .15, .1, .3, st, -.33, 1.39, 0); part(g, .15, .1, .3, st, .33, 1.39, 0);
      g.scale.setScalar(1.18);
    } else if (kind === 'thrower') {
      // yellow belt and cap
      const ye = mat(0xf2c230, { em: .6, heat: .6 });
      part(g, .6, .1, .37, ye, 0, 1.1, 0, BAND); part(g, .33, .12, .33, ye, 0, 1.68, 0, CAP);
    } else part(g, .32, .1, .32, mat(0x14181b, { em: .2, heat: .7 }), 0, 1.69, 0, CAP);
  } else {
    // lime vest with bands, white hard hat, hands up
    const white = mat(0xf4f7f8, { em: .75, heat: .15 }), skin = mat(0xd9a37a, { em: .35, heat: .8 });
    part(g, .61, .46, .38, mat(0xffffff, { map: vestTex, em: .8, heat: .3 }), 0, .97, 0, TORSO);
    part(g, .35, .14, .35, white, 0, 1.68, 0, CAP); part(g, .37, .03, .44, white, 0, 1.68, .03);
    for (const s of [-1, 1]) {
      strut(g, ARM, .15, coat, new V3(s * .29, 1.38, 0), new V3(s * .38, 1.9, 0));
      part(g, .12, .13, .12, skin, s * .38, 1.88, 0);
    }
  }
  g.userData.legs = [l1, l2]; g.userData.shadow = sh;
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
    warned: false, vo: Math.random() < .5 ? 'w1' : 'w2',   // vo: which of the two dock worker voices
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
  // a dock worker always calls out, which cuts off a raider; raiders shout now and then
  if (!e.hostile) bark(pick(e.vo + '.see'), g.position, { force: true, rest: 1 });
  else if (Math.random() < (e.kind === 'heavy' ? .8 : .5)) bark(pick(e.kind === 'heavy' ? 'heavy.see' : 'raid.see'), g.position);
}

function figArrive(e) {
  if (e.leaving || (e.s.from && !e.s.p)) { figGone(e, !e.hostile); return; }
  if (e.hostile) { e.state = 'aim'; e.warned = false; e.aimDur = e.aimT = aimTime(e.kind) * (e.shots ? .8 : 1); }
  else e.state = 'cower';
  e.t = 0;
}

/* The figure leaves without being shot. safe = a worker who got away, which scores. */
export function figGone(e, safe) {
  if (!e.alive) return;
  if (e.hostile && e.state !== 'dying' && e.wave) e.wave.left--;
  if (safe && !e.hostile && e.state !== 'dying') { game.stats.safe++; addScore(200, headPos(e), 'SAFE '); if (game.mode === 'play') bark(e.vo + '.safe', headPos(e)); }
  entRemove(e);
}

/* A raider gives up: one that can duck goes down behind its cover and is gone; another is gone at once. */
export function figLeave(e) {
  if (!e.alive || !e.hostile || e.state === 'dying') return;
  if (e.mesh && e.canDuck) { e.state = 'duck'; e.leaving = true; e.t = 0; e.tele = 0; }
  else figGone(e);
}

export function figKill(e, head, silent) {
  if (e.state === 'dying' || e.state === 'wait') return;
  const hp = headPos(e);
  e.state = 'dying'; e.t = 0; e.hittable = false; e.tele = 0; world.hitDirty = true; e.mesh.userData.shadow.visible = false;
  if (e.wave) e.wave.left--;
  burst(hp, 8, 'red', 3.5, .08);
  if (silent) return;
  game.stats.kills++;
  const base = ({ grunt: 100, heavy: 300, thrower: 150 })[e.kind] + (head ? 100 : 0);
  if (head) { game.stats.heads++; sfx.head(hp); } else sfx.down(hp);
  addScore(base * mult(), hp, head ? 'HEAD ' : '');
  // one of the raiders still standing reports it, or the one who fell does
  const mate = e.wave && e.wave.figs.find(f => f !== e && f.alive && f.hostile && f.mesh && f.state !== 'dying');
  if (mate && Math.random() < .3) bark('raid.down.1', mate.mesh.position);
  else if (!head && Math.random() < .25) bark('raid.down.2', hp);
}

export function workerDown(e) {
  if (e.state === 'dying' || e.state === 'wait') return;
  const hp = headPos(e);
  e.state = 'dying'; e.t = 0; e.hittable = false; world.hitDirty = true; e.mesh.userData.shadow.visible = false;
  game.stats.workersHit++; sfx.bad(); say('holdfire', { ttl: 2 }); addScore(-1000, hp, ''); banner('Dock worker hit', '−1000 and one health', 1500);
  hurt(1, true);
}

function figHit(e, zone, pt, dmg) {
  if (e.state === 'dying') return false;
  if (!e.hostile) { workerDown(e); return false; }
  const head = zone === 'head';
  e.hp -= head ? 99 : dmg;
  if (e.hp <= 0) figKill(e, head);
  else { e.aimT = Math.min(e.aimDur, e.aimT + .45); burst(pt, 6, 'spark', 3, .06); sfx.clank(pt); addScore(20, pt, 'ARMOR '); if (Math.random() < .5) bark('heavy.armor', pt); }
  return true;
}

function enemyFire(e) {
  e.shots++;
  const m = e.mesh.position;
  tmpA.set(m.x, m.y + 1.28, m.z); tmpB.copy(camera.position).sub(tmpA).normalize(); tmpA.addScaledVector(tmpB, .9);
  boomFx(tmpA, 1.7, 0xffe2a8, .1); sfx.eshot(tmpA);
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
      const d = e.dest || e.p, dx = d.x - m.x, dz = d.z - m.z, L = Math.hypot(dx, dz);
      const sp = (e.s.speed || (e.hostile ? (e.s.from && !e.s.p ? 5 : 3.9) : 4.6)) * dt;
      e.walk += dt * 11;
      const sw = Math.sin(e.walk) * .2, lg = g.userData.legs; lg[0].position.z = sw; lg[1].position.z = -sw;
      if (L <= sp) { m.x = d.x; m.z = d.z; lg[0].position.z = lg[1].position.z = 0; figArrive(e); }
      else { m.x += dx / L * sp; m.z += dz / L * sp; g.rotation.y = Math.atan2(dx, dz); }
      break;
    }
    case 'aim': {
      // start the attack countdown only once the raider is in view
      tmpA.copy(m).sub(camera.position); camera.getWorldDirection(tmpB);
      if (tmpA.dot(tmpB) <= 0) break;
      // e.tele (0..1) drives the closing brackets on the overlay
      e.aimT -= dt; e.tele = clamp(1 - e.aimT / e.aimDur, .01, 1);
      // the brackets flash for the last quarter: a double beep from where the raider stands
      if (e.tele > .75 && !e.warned) { e.warned = true; sfx.warn(m); }
      if (e.aimT <= 0) {
        e.tele = 0;
        tmpA.copy(m).sub(camera.position); camera.getWorldDirection(tmpB);
        if (tmpA.dot(tmpB) > 0) { if (e.kind === 'thrower') { e.shots++; launch(headPos(e), 'grenade'); bark('raid.nade', m, { force: true }); } else enemyFire(e); }
        if (!e.alive || game.mode !== 'play') return;
        if (e.canDuck) { e.state = 'duck'; e.t = 0; e.duckT = rnd(1.1, 1.9); }
        else { e.aimDur = e.aimT = aimTime(e.kind) * .85; e.warned = false; }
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
