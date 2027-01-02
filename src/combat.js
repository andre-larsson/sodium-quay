import { T } from './three.js';
import { rnd, clamp, tmpA, tmpB } from './util.js';
import { camera, view } from './gfx.js';
import { mat } from './assets.js';
import { game, pl, world, overlay, hooks, WEAP, HEAT_TIME, ACTIVE_MIN, ACTIVE_MAX, mult } from './state.js';
import { cancelReloadSound, sfx } from './audio.js';
import { say } from './voice.js';
import { burst, boomFx, flashLight } from './effects.js';
import { part, glow, addEnt, entRemove, proxy, rebuildHits } from './world.js';
import { popup, banner } from './ui.js';
import { figKill, workerDown } from './figures.js';
import { bossDamage } from './boss.js';

/* ---- score and damage */
export function addScore(n, p, label) {
  game.score = Math.max(0, game.score + n); game.hudDirty = true;
  if (p) popup(p, (label || '') + (n > 0 ? '+' + n : n), n < 0 ? '#ff5a36' : '#ffb238');
}

/* The player takes n damage. A short grace period follows each hit; force skips it. */
export function hurt(n, force) {
  if (game.mode !== 'play') return false;
  if (game.invuln > 0 && !force) return false;
  game.health -= n; game.invuln = .9; game.shake = Math.max(game.shake, .8); game.vig = 1; game.combo = 0;
  game.stats.dmg += n; game.hudDirty = true;
  sfx.hurt();
  if (game.health <= 0) hooks.gameOver();
  else if (game.health <= 2) say('danger', { gap: 25 });
  return true;
}

/* ---- pickups */
export function grant(item, pos) {
  sfx.pick();
  say(item === 'thermal' ? 'heat' : item);
  if (item === 'med') { game.health = Math.min(game.maxHealth, game.health + 2); banner('Med kit', '+2 health', 1100); }
  else if (item === 'thermal') { game.heat = HEAT_TIME; sfx.heatOn(); banner('Heat sight', 'Raiders glow for ' + HEAT_TIME + ' seconds', 1300); }
  else { setWeapon(item); banner(WEAP[item].name, item === 'auto' ? 'Hold to fire' : 'Wide spread', 1300); }
  addScore(100, pos, ''); game.hudDirty = true;
}

/* ---- thrown and fired things that fly at the player and can be shot down.
   side: metres the flight bows out to one side of the straight line, so that the rockets of a volley fan out */
export function launch(from, kind, side) {
  const g = new T.Group(); g.position.copy(from);
  const dx = camera.position.x - from.x, dz = camera.position.z - from.z, bow = (side || 0) / (Math.hypot(dx, dz) || 1);
  part(g, .26, .26, .26, mat(kind === 'rocket' ? 0xdfe6e8 : 0x2e3a2c, { em: .5, heat: .9 }), 0, -.13, 0);
  const gl = glow(0, 0, 0, 0xff5a36, kind === 'rocket' ? 2.4 : 1.7, g);
  world.G.add(g); sfx.launch(kind, from);
  const e = {
    type: 'proj', kind, alive: true, hittable: true, proxies: [], mesh: g, a: from.clone(), t: 0,
    dur: (kind === 'rocket' ? 2.6 : 1.9) * (.6 + .4 * game.aimK), tele: 0,
    update(dt) {
      this.t += dt; const k = this.t / this.dur;
      tmpB.copy(camera.position); tmpB.y -= .25;
      const arc = 4 * k * (1 - k);
      g.position.lerpVectors(this.a, tmpB, k); g.position.y += (kind === 'rocket' ? 1.2 : 3) * arc;
      g.position.x += dz * bow * arc; g.position.z -= dx * bow * arc;
      g.rotation.x += dt * 9; gl.material.opacity = .6 + Math.sin(this.t * 30) * .4;
      if (kind === 'rocket' && Math.random() < .6) burst(g.position, 1, 'hot', 1, .1);
      this.tele = k > .35 ? k : 0;
      if (k >= 1) { entRemove(this); boomFx(g.position, 9, 0xffb238, .4); sfx.boom(g.position); game.shake = 1; hurt(1); }
    },
    telePos(v) { return v.copy(g.position); },
    onHit() { entRemove(this); addScore(150 * mult(), g.position, ''); explode(g.position.clone(), 2.4, { safe: true }); return true; }
  };
  proxy(g, 1.05, 1.05, 1.05, 0, 0, 0, e, 'proj');
  return addEnt(e);
}

/* A blast of radius r at p. o.src = the entity that blew up, o.safe = cannot hurt the player. */
export function explode(p, r, o) {
  o = o || {};
  boomFx(p, r * 3.2, 0xffb238, .45); boomFx(p, r * 1.8, 0xfff1c8, .22);
  burst(p, 26, 'hot', 9, .16, .6); burst(p, 14, 'dark', 7, .22, .8);
  sfx.boom(p);
  const dc = p.distanceTo(camera.position);
  game.shake = Math.max(game.shake, clamp(1.4 - dc / 22, .2, 1)); flashLight(p, 3);
  for (const e of world.ents.slice()) {
    if (!e.alive || e === o.src) continue;
    if (e.type === 'fig') {
      if (!e.mesh || e.state === 'dying') continue;
      tmpA.copy(e.mesh.position); tmpA.y += 1;
      if (tmpA.distanceTo(p) < r) { if (e.hostile) figKill(e, false); else workerDown(e); }
    } else if (e.type === 'barrel') { if (e.fuse < 0 && e.pos.distanceTo(p) < r + .8) e.fuse = .12 + Math.random() * .1; }
    else if (e.type === 'boss') { if (e.mesh.position.distanceTo(p) < r + 4) bossDamage(e, 5, p); }
  }
  if (!o.safe && dc < r * .7) hurt(1);
}

/* ---- the player's weapon */
export function setWeapon(k) {
  cancelReloadSound();
  const w = WEAP[k];
  pl.weapon = k; pl.mag = w.mag; pl.reserve = w.reserve === Infinity ? 0 : w.reserve;
  pl.reload = 0; pl.reloading = false; pl.reloadTry = false; pl.reloadFlash = 0; pl.cool = .15;
  game.hudDirty = true;
}

export function startReload() {
  if (game.mode !== 'play' || game.paused) return;
  const w = WEAP[pl.weapon];
  if (pl.reloading || pl.reload > 0 || pl.mag >= w.mag) return;
  if (w.reserve !== Infinity && pl.reserve <= 0) { if (pl.mag <= 0) setWeapon('pistol'); return; }
  pl.reload = pl.reloadDur = w.reload; pl.reloading = true; pl.reloadTry = false;
  sfx.reload(w.reload, pl.weapon);
}

/* Player reload press: start a reload, or spend the one active-reload attempt during an active reload. */
export function reloadInput() {
  if (game.mode !== 'play' || game.paused) return;
  if (!pl.reloading || pl.reload <= 0) { startReload(); return; }
  if (pl.reloadTry) return;
  pl.reloadTry = true;
  const k = 1 - pl.reload / pl.reloadDur;
  if (k >= ACTIVE_MIN && k <= ACTIVE_MAX) {
    cancelReloadSound();
    sfx.activeReload();
    pl.reloadFlash = .28;
    pl.cool = 0;
    finishReload();
  }
}

export function finishReload() {
  if (!pl.reloading) return;
  pl.reloading = false; pl.reload = 0; pl.reloadTry = false;
  const w = WEAP[pl.weapon];
  if (w.reserve === Infinity) pl.mag = w.mag;
  else { const n = Math.min(w.mag - pl.mag, pl.reserve); pl.mag += n; pl.reserve -= n; }
  game.hudDirty = true;
}

const ray = new T.Raycaster(), ndc = new T.Vector2();
const OVERKILL_GRACE = .25;

/* one bullet through screen point (x, y); returns 'hit', 'overkill', or 'miss' */
function rayShot(x, y, impacts) {
  ndc.set(x / view.W * 2 - 1, -(y / view.H * 2 - 1)); ray.setFromCamera(ndc, camera);
  if (world.hitDirty) rebuildHits();
  const hits = ray.intersectObjects(world.hitList, false);
  const h = hits[0], ent = h && h.object.userData.ent;
  if (ent) return ent.alive && ent.onHit(h.object.userData.zone, h.point, 1) !== false ? 'hit' : 'miss';
  const hitDist = h ? h.distance : Infinity;
  // For the first 0.25 s after a raider enters dying, follow-up rounds into their hit boxes are neutral.
  const falling = [];
  for (const e of world.ents) {
    if (e.alive && e.type === 'fig' && e.hostile && e.state === 'dying' && e.mesh && e.t <= OVERKILL_GRACE) {
      e.mesh.updateMatrixWorld(true);
      for (const p of e.proxies) falling.push(p);
    }
  }
  if (falling.length) {
    const oh = ray.intersectObjects(falling, false);
    if (oh.length && oh[0].distance < hitDist) return 'overkill';
  }
  if (!h) return 'miss';
  const surface = h.object.userData.surface;
  // Share one impact per surface across the spread. Keep the centre pellet's position first.
  if (impacts.size < 2 && !impacts.has(surface)) { sfx.impact(surface, h.point); impacts.add(surface); }
  burst(h.point, 4, surface === 'water' ? 'snow' : 'spark', 3, .05, .3);
  return 'miss';
}

export function shoot() {
  if (game.mode !== 'play' || game.paused) return;
  const w = WEAP[pl.weapon];
  if (pl.reload > 0 || pl.cool > 0) return;
  if (pl.mag <= 0) { sfx.empty(); startReload(); return; }
  pl.mag--; pl.cool = w.cool; pl.kick = 1; game.stats.shots++; game.hudDirty = true;
  sfx.shot(pl.weapon);
  camera.getWorldDirection(tmpA); tmpB.copy(camera.position).addScaledVector(tmpA, 1.5); flashLight(tmpB, 1.5);
  const sp = w.spread * view.H / 720;
  const impacts = new Set();
  let any = false, overkill = false;
  for (let i = 0; i < w.pellets; i++) {
    const a = Math.random() * 6.283, r = (i || w.auto) ? Math.sqrt(Math.random()) * sp : 0;
    const res = rayShot(pl.mx + Math.cos(a) * r, pl.my + Math.sin(a) * r, impacts);
    if (res === 'hit') any = true;
    else if (res === 'overkill') overkill = true;
  }
  if (game.mode !== 'play') return;
  if (any) {
    const m0 = mult();
    game.stats.hits++; game.combo++; overlay.marks.push({ x: pl.mx, y: pl.my, t: .18 });
    // the multiplier went up: a rising blip, and a word from the announcer
    if (mult() > m0) { sfx.combo(mult()); say('combo.' + mult(), { ttl: 1, gap: 10 }); }
  } else if (!overkill) game.combo = 0;
  if (pl.mag <= 0 && w.reserve !== Infinity && pl.reserve <= 0) { setWeapon('pistol'); banner('Back to the sidearm', '', 900); say('pistol', { ttl: 1.5 }); }
  else if (pl.mag <= 0) say('reload', { ttl: .8, gap: 8 });
}

/* an enemy's shot: a streak from its muzzle toward the bottom of the screen */
export function tracer(from, life) {
  overlay.tracers.push({ a: from.clone(), t: life, ex: rnd(.25, .75) * view.W, ey: view.H + 30 });
}
