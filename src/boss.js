import { T, V3 } from './three.js';
import { $, rnd, clamp, angDiff, tmpA } from './util.js';
import { mat } from './assets.js';
import { game, world, DIFF, mult } from './state.js';
import { sfx } from './audio.js';
import { say } from './voice.js';
import { burst, boomFx } from './effects.js';
import { part, glow, addEnt, entRemove, proxy } from './world.js';
import { popup, banner } from './ui.js';
import { addScore, hurt, launch, tracer } from './combat.js';

/* The gunboat at the end of the pier. It sails back and forth along a line off the pier,
   fires rockets (which can be shot down), and winds up a gun burst that a hit on the blue core cancels.
   Below half health it moves faster and fires rockets in pairs. */

const BC = new V3(-25, 0, -71);       // centre of its run
const BP = new V3(.625, 0, -.781);    // direction of its run

export function spawnBoss() {
  const g = new T.Group(); g.rotation.order = 'YXZ'; g.scale.setScalar(1.3);
  const hull = mat(0x3c4c4f, { em: .3 }), red = mat(0xe2452b, { em: .5 }), dark = mat(0x1a2124, { em: .25 });
  part(g, 3, 1.3, 9, hull, 0, -.3, 0); part(g, 2.1, 1.1, 2, hull, 0, -.2, 5.2); part(g, 3.06, .22, 9.06, red, 0, .45, 0);
  part(g, 2, 1.3, 2.6, dark, 0, 1, -1); part(g, 2.04, .3, 2.64, mat(0xffe2a8, { basic: 1, heat: .6 }), 0, 1.7, -1);
  part(g, 1.1, .5, 1.1, dark, 0, 1, 2.4); part(g, .18, .18, 1.7, dark, 0, 1.25, 3.3);
  part(g, 1.3, .7, 1.2, mat(0x1a2124, { em: .25, heat: .7 }), 0, 1, -3.4);   // the engine housing runs hot
  part(g, .5, .5, .5, mat(0x7ff3ff, { basic: 1, fog: false, heat: 1 }), 0, 2.3, -1);
  const cg = glow(0, 2.55, -1, 0x7ff3ff, 2.6, g);
  world.G.add(g);
  const max = DIFF[game.diff].boss;
  const e = {
    type: 'boss', alive: true, hittable: true, proxies: [], mesh: g, hp: max, max, t: 0, u: -1.2, yaw: 0,
    rocketT: 3, extra: -1, gunT: 5, tele: 0, teleOn: false, dying: -1, half: false, stopCharge: null,
    update(dt) {
      this.t += dt;
      if (this.dying >= 0) {
        this.dying += dt;
        if (Math.random() < dt * 5) {
          tmpA.set(rnd(-1.5, 1.5), rnd(.5, 2.5), rnd(-5, 5)); g.localToWorld(tmpA);
          boomFx(tmpA, 7, 0xffb238, .4); burst(tmpA, 10, 'hot', 7, .16, .5); sfx.boom(tmpA); game.shake = Math.max(game.shake, .4);
        }
        g.position.y -= dt * .55; g.rotation.z += dt * .12;
        if (this.dying > 3.2) { entRemove(this); game.bossDead = true; }
        return;
      }
      const ph = this.hp < this.max * .5 ? 1 : 0;
      if (ph && !this.half) { this.half = true; say('radio.half', { ttl: 4 }); }
      this.u += dt * (ph ? .62 : .42);
      const s = Math.sin(this.u), dir = Math.cos(this.u) >= 0 ? 1 : -1;
      g.position.set(BC.x + BP.x * s * 10, -1.1 + Math.sin(this.t * 1.7) * .1, BC.z + BP.z * s * 10);
      this.yaw += angDiff(Math.atan2(BP.x * dir, BP.z * dir), this.yaw) * Math.min(1, dt * 2.4);
      g.rotation.y = this.yaw; g.rotation.z = Math.sin(this.t * 1.3) * .05;
      if (Math.random() < dt * 14) { tmpA.set(rnd(-1, 1), -.2, -4.8); g.localToWorld(tmpA); burst(tmpA, 1, 'snow', 1.6, .16, .6); }
      cg.material.opacity = .7 + Math.sin(this.t * 6) * .3;
      // rockets
      this.rocketT -= dt;
      if (this.rocketT <= 0) { this.rocketT = ph ? 2.5 : 3.6; this.fireRocket(); if (ph) this.extra = .45; }
      if (this.extra >= 0) { this.extra -= dt; if (this.extra < 0) this.fireRocket(); }
      // gun burst, with a wind-up the player can cancel
      if (!this.teleOn) { this.gunT -= dt; if (this.gunT <= 0) { this.teleOn = true; this.tele = .01; this.stopCharge = sfx.charge(1.9 * game.aimK, this.telePos(tmpA)); } }
      else {
        this.tele += dt / (1.9 * game.aimK);
        if (this.tele >= 1) {
          this.teleOn = false; this.tele = 0; this.gunT = ph ? 4.6 : 6;
          tmpA.set(0, 1.3, 4.2); g.localToWorld(tmpA); boomFx(tmpA, 3, 0xffe2a8, .12); sfx.cannon(tmpA);
          tracer(tmpA, .2); hurt(1);
        }
      }
    },
    fireRocket() { tmpA.set(0, 1.9, -3.4); g.localToWorld(tmpA); boomFx(tmpA, 2.5, 0xff5a36, .2); launch(tmpA, 'rocket'); },
    telePos(v) { v.set(0, 2.3, -1); return g.localToWorld(v); },
    onHit(zone, pt, dmg) {
      if (this.dying >= 0) return false;
      let d = dmg;
      if (zone === 'core') {
        d = 3 * dmg;
        if (this.teleOn) { this.teleOn = false; this.tele = 0; this.gunT = 4; addScore(300 * mult(), pt, 'JAMMED '); if (this.stopCharge) this.stopCharge(); sfx.jam(); say('jam', { ttl: 1, gap: 4 }); }
        else popup(pt, 'CORE', '#7ff3ff');
      }
      bossDamage(this, d, pt); return true;
    }
  };
  proxy(g, 3.4, 2.6, 9.8, 0, 1, 0, e, 'hull'); proxy(g, 1, 1, 1, 0, 2.6, -1, e, 'core');
  e.update(0);
  $('boss').hidden = false; $('bossFill').style.width = '100%';
  banner('Gunboat Skarv', 'Hit the blue core to jam its gun', 2600);
  say('warning', { cut: true, ttl: 4 }); say('radio.boss', { ttl: 12 });
  return addEnt(e);
}

export function bossDamage(e, d, pt) {
  if (e.dying >= 0) return;
  e.hp -= d; addScore(10 * d); burst(pt, 4, 'spark', 4, .07); sfx.clank(pt);
  $('bossFill').style.width = clamp(e.hp / e.max * 100, 0, 100) + '%';
  if (e.hp <= 0) {
    e.dying = 0; e.hittable = false; e.tele = 0; world.hitDirty = true; addScore(5000, e.mesh.position, '');
    for (const o of world.ents) if (o.type === 'proj') entRemove(o);
    $('boss').hidden = true; banner('Skarv is sinking', '', 2200);
    if (e.stopCharge) e.stopCharge(); say('radio.sunk', { cut: true, ttl: 5 });
  }
}
