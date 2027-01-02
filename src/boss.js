import { T, V3 } from './three.js';
import { $, rnd, clamp, angDiff, tmpA } from './util.js';
import { mat } from './assets.js';
import { game, world, DIFF, mult } from './state.js';
import { boatEngine, sfx } from './audio.js';
import { say } from './voice.js';
import { burst, boomFx } from './effects.js';
import { part, glow, addEnt, entRemove, proxy } from './world.js';
import { popup, banner } from './ui.js';
import { addScore, hurt, launch, tracer } from './combat.js';
import { spawnFigure, figLeave } from './figures.js';

/* The gunboat Motorslup, at the end of the pier. It sails back and forth along a line off the pier and fires
   rockets, which can be shot down. Its hull is armoured: a hit there takes 1 of its health.

   The blue core on the cabin roof is behind shutters. They open while the gun winds up. A hit on the core then
   jams the gun and stalls the boat for STALL seconds: it stops, it holds its fire, and the core stays open.
   A hit on the open core takes CORE health. A stall ends when the next part of the fight starts, so one stall
   cannot take the boat through more than one part.

   The fight has three parts, by the boat's health: above two thirds, above one third, and the rest (PARTS).
   Each part is faster and fires more rockets in a volley. As the second and the third part start, raiders
   come onto the pier: the `crew` waves of the rail node (stages.js). When the boat sinks, the raiders still
   standing leave. */

const BC = new V3(-25, 0, -71);       // centre of its run
const BP = new V3(.625, 0, -.781);    // direction of its run

const STALL = 3.2, CORE = 5;

/* speed: how fast it sails its run.  rockets: how many in a volley.  every: seconds between volleys.
   gun: seconds from one gun burst to the next wind-up.  wind: seconds of wind-up, scaled by difficulty. */
const PARTS = [
  { speed: .42, rockets: 1, every: 3.6, gun: 6, wind: 1.9 },
  { speed: .52, rockets: 2, every: 4.4, gun: 5, wind: 1.9 },
  { speed: .64, rockets: 3, every: 5.2, gun: 4.2, wind: 1.7 }
];

/* n = the rail node the boat appears at; n.crew lists the raiders of the second and the third part */
export function spawnBoss(n) {
  const g = new T.Group(); g.rotation.order = 'YXZ'; g.scale.setScalar(1.3);
  const hull = mat(0x3c4c4f, { em: .3 }), red = mat(0xe2452b, { em: .5 }), dark = mat(0x1a2124, { em: .25 });
  part(g, 3, 1.3, 9, hull, 0, -.3, 0); part(g, 2.1, 1.1, 2, hull, 0, -.2, 5.2); part(g, 3.06, .22, 9.06, red, 0, .45, 0);
  part(g, 2, 1.3, 2.6, dark, 0, 1, -1); part(g, 2.04, .3, 2.64, mat(0xffe2a8, { basic: 1, heat: .6 }), 0, 1.7, -1);
  part(g, 1.1, .5, 1.1, dark, 0, 1, 2.4); part(g, .18, .18, 1.7, dark, 0, 1.25, 3.3);
  part(g, 1.3, .7, 1.2, mat(0x1a2124, { em: .25, heat: .7 }), 0, 1, -3.4);   // the engine housing runs hot
  part(g, .5, .5, .5, mat(0x7ff3ff, { basic: 1, fog: false, heat: 1 }), 0, 2.3, -1);
  // the core's shutters: two halves that slide apart
  const shut = mat(0x55666f, { em: .35 }), sh = [part(g, .34, .66, .66, shut, -.17, 2.3, -1), part(g, .34, .66, .66, shut, .17, 2.3, -1)];
  const cg = glow(0, 2.55, -1, 0x7ff3ff, 2.6, g);
  world.G.add(g);
  const max = DIFF[game.diff].boss;
  const e = {
    type: 'boss', alive: true, hittable: true, proxies: [], mesh: g, hp: max, max, t: 0, u: -1.2, yaw: 0, spd: PARTS[0].speed,
    part: 0, rocketT: 3, volley: 0, volT: 0, gunT: 7, wind: 1, tele: 0, teleOn: false, stall: 0, open: 0, dying: -1, stopCharge: null,
    crew: { left: 0, t: 0, pass: false, figs: [] },
    update(dt) {
      this.t += dt;
      if (this.dying >= 0) {
        this.dying += dt;
        if (Math.random() < dt * 5) {
          tmpA.set(rnd(-1.5, 1.5), rnd(.5, 2.5), rnd(-5, 5)); g.localToWorld(tmpA);
          boomFx(tmpA, 7, 0xffb238, .4); burst(tmpA, 10, 'hot', 7, .16, .5);
          if (!this.sinkSound) sfx.boom(tmpA);
          game.shake = Math.max(game.shake, .4);
        }
        g.position.y -= dt * .55; g.rotation.z += dt * .12;
        if (this.dying > 3.2) { entRemove(this); game.bossDead = true; }
        return;
      }
      const now = this.hp > this.max * 2 / 3 ? 0 : this.hp > this.max / 3 ? 1 : 2;
      while (this.part < now) this.nextPart();
      const P = PARTS[this.part];
      if (this.stall > 0) {
        this.stall -= dt;
        if (this.stall <= 0) { this.stall = 0; this.gunT = P.gun * .6; this.rocketT = Math.max(this.rocketT, 1); }
      }
      const stalled = this.stall > 0;
      // it sails its run; stalled, it drifts to a stop
      this.spd += ((stalled ? .03 : P.speed) - this.spd) * Math.min(1, dt * 3);
      this.u += dt * this.spd;
      const s = Math.sin(this.u), dir = Math.cos(this.u) >= 0 ? 1 : -1;
      g.position.set(BC.x + BP.x * s * 10, -1.1 + Math.sin(this.t * 1.7) * .1, BC.z + BP.z * s * 10);
      boatEngine(g.position, stalled ? 0 : this.spd);
      this.yaw += angDiff(Math.atan2(BP.x * dir, BP.z * dir), this.yaw) * Math.min(1, dt * 2.4);
      // the more it has taken, the more it lists; stalled, it shudders
      g.rotation.y = this.yaw; g.rotation.z = Math.sin(this.t * 1.3) * .05 + this.part * .045 + (stalled ? Math.sin(this.t * 31) * .02 : 0);
      if (!stalled && Math.random() < dt * 14) { tmpA.set(rnd(-1, 1), -.2, -4.8); g.localToWorld(tmpA); burst(tmpA, 1, 'snow', 1.6, .16, .6); }
      // smoke from the engine in the second part, and fire on deck in the third
      if (this.part > 0 && Math.random() < dt * 7) { tmpA.set(rnd(-.4, .4), 1.7, -3.4); g.localToWorld(tmpA); burst(tmpA, 1, 'dark', 1.2, .34, 1.4); }
      if (this.part > 1 && Math.random() < dt * 9) { tmpA.set(rnd(-1.2, 1.2), .8, rnd(-2.5, 4)); g.localToWorld(tmpA); burst(tmpA, 1, 'hot', 1.4, .22, 1.2); }
      // the shutters, and the core's light behind them
      const open = this.teleOn || stalled;
      this.open += ((open ? 1 : 0) - this.open) * Math.min(1, dt * 14);
      sh[0].position.x = -.17 - this.open * .36; sh[1].position.x = .17 + this.open * .36;
      cg.material.opacity = (.12 + .88 * this.open) * (.7 + Math.sin(this.t * (stalled ? 26 : 6)) * .3);
      cg.scale.setScalar(1.6 + 1.8 * this.open);
      if (stalled && Math.random() < dt * 12) burst(this.telePos(tmpA), 2, 'spark', 3.5, .07, .4);
      if (stalled) return;
      // rockets: a volley fans out, so that each rocket is a target of its own
      this.rocketT -= dt;
      if (this.rocketT <= 0) { this.rocketT = P.every; this.volley = P.rockets; this.volT = 0; }
      if (this.volley > 0) {
        this.volT -= dt;
        if (this.volT <= 0) {
          this.volT = .4; this.volley--;
          tmpA.set(0, 1.9, -3.4); g.localToWorld(tmpA); boomFx(tmpA, 2.5, 0xff5a36, .2);
          launch(tmpA, 'rocket', (P.rockets - 1 - this.volley - (P.rockets - 1) / 2) * 2.6);
        }
      }
      // gun burst, with a wind-up the player can cancel
      if (!this.teleOn) {
        this.gunT -= dt;
        if (this.gunT <= 0) { this.teleOn = true; this.tele = .01; this.wind = P.wind * game.aimK; this.stopCharge = sfx.charge(this.wind, this.telePos(tmpA)); }
      } else {
        this.tele += dt / this.wind;
        if (this.tele >= 1) {
          this.teleOn = false; this.tele = 0; this.gunT = P.gun;
          tmpA.set(0, 1.3, 4.2); g.localToWorld(tmpA); boomFx(tmpA, 3, 0xffe2a8, .12); sfx.cannon(tmpA);
          tracer(tmpA, .2); hurt(1);
        }
      }
    },
    /* The next part of the fight starts: a blast on deck that ends a stall, a word from the radio, and raiders
       on the pier. */
    nextPart() {
      this.part++;
      if (this.stall > 0) { this.stopStall?.(); this.stall = 0; this.gunT = PARTS[this.part].gun * .6; }
      tmpA.set(rnd(-1, 1), 1.2, rnd(-3, 3)); g.localToWorld(tmpA);
      boomFx(tmpA, 9, 0xffb238, .45); burst(tmpA, 18, 'hot', 8, .18, .6); burst(tmpA, 10, 'dark', 6, .24, .8); sfx.boom(tmpA); game.shake = Math.max(game.shake, .5);
      say(this.part === 1 ? 'radio.crew' : 'radio.half', { ttl: 8 });
      const specs = n && n.crew && n.crew[this.part - 1];
      if (specs) { for (const s of specs) spawnFigure(s, this.crew); this.crew.t = 0; }
    },
    telePos(v) { v.set(0, 2.55, -1); return g.localToWorld(v); },
    onHit(zone, pt, dmg) {
      if (this.dying >= 0) return false;
      let d = dmg;
      if (zone === 'core' && (this.teleOn || this.stall > 0)) {
        d = CORE * dmg;
        if (this.teleOn) {
          this.teleOn = false; this.tele = 0; this.stall = STALL;
          addScore(300 * mult(), pt, 'JAMMED '); if (this.stopCharge) this.stopCharge();
          this.stopStall = sfx.jam(pt); say('jam', { ttl: 1, gap: 4 });
        } else popup(pt, 'CORE', '#7ff3ff');
      }
      bossDamage(this, d, pt); return true;
    }
  };
  proxy(g, 3.4, 2.6, 9.8, 0, 1, 0, e, 'hull'); proxy(g, 1.3, 1.3, 1.3, 0, 2.6, -1, e, 'core');
  e.update(0);
  $('boss').hidden = false; $('bossFill').style.width = '100%';
  banner('Gunboat Motorslup', 'When its gun charges, hit the blue core', 2600);
  say('warning', { cut: true, ttl: 4 }); say('radio.boss', { ttl: 12 });
  return addEnt(e);
}

export function bossDamage(e, d, pt) {
  if (e.dying >= 0) return;
  e.hp -= d; addScore(10 * d); burst(pt, 4, 'spark', 4, .07); sfx.clank(pt);
  $('bossFill').style.width = clamp(e.hp / e.max * 100, 0, 100) + '%';
  if (e.hp <= 0) {
    e.dying = 0; e.hittable = false; e.tele = 0; world.hitDirty = true; addScore(5000, e.mesh.position, '');
    boatEngine(e.mesh.position, 0);
    e.stopStall?.();
    e.sinkSound = sfx.sink(e.mesh.position);
    for (const o of world.ents) if (o.type === 'proj') entRemove(o);
    for (const f of e.crew.figs) figLeave(f);
    $('boss').hidden = true; banner('Motorslup is sinking', '', 2200);
    if (e.stopCharge) e.stopCharge(); say('radio.sunk', { cut: true, ttl: 5 });
  }
}
