import { T, V3 } from './three.js';
import { world } from './state.js';
import { mat, ribTex, crateTex, hazTex, grainTex, iconTex, UNIT, CYL, GLASS } from './assets.js';
import { sfx } from './audio.js';
import { burst } from './effects.js';
import { box, glow, pool, addEnt, entRemove, proxy } from './world.js';
import { addScore, explode, grant } from './combat.js';

/* ---- scenery */
const CONT_COL = [0xa8432f, 0x2f6f73, 0xc08a2e, 0x2c4a6e, 0x8c97a0, 0x4d7a45, 0x7a3550];

/* a shipping container, 2.44 wide and 2.6 high; alongX turns its long side along x */
export function container(x, y, z, alongX, ci, len) {
  len = len || 6;
  return box(alongX ? len : 2.44, 2.6, alongX ? 2.44 : len, 0, x, y, z, { mat: mat(CONT_COL[ci % CONT_COL.length], { map: ribTex }) });
}

/* an open-ended shipping container facing +z, with hinged double doors that swing open on openDoor(id) */
export function ambushContainer(x, y, z, ci, id) {
  const cm = mat(CONT_COL[ci % CONT_COL.length], { map: ribTex });
  box(.14, 2.6, 6, 0, x - 1.15, y, z, { mat: cm });
  box(.14, 2.6, 6, 0, x + 1.15, y, z, { mat: cm });
  box(2.16, 2.6, .16, 0, x, y, z - 2.92, { mat: cm });
  box(2.44, .14, 6, 0, x, y + 2.46, z, { mat: cm });
  box(2.16, .04, 5.8, 0x0b1216, x, y + .01, z, { solid: false });
  const zDoor = z + 2.95, lp = new T.Group(), rp = new T.Group();
  lp.position.set(x - 1.08, y, zDoor); rp.position.set(x + 1.08, y, zDoor);
  world.G.add(lp, rp);
  box(1.08, 2.44, .08, 0, .54, .02, 0, { parent: lp, mat: cm, solid: false });
  box(.05, 2.36, .11, 0x8c97a0, .92, .06, .03, { parent: lp, solid: false });
  box(.16, .06, .14, 0xffb238, .98, 1.08, .05, { parent: lp, solid: false });
  box(1.08, 2.44, .08, 0, -.54, .02, 0, { parent: rp, mat: cm, solid: false });
  box(.05, 2.36, .11, 0x8c97a0, -.92, .06, .03, { parent: rp, solid: false });
  const pos = new V3(x, y + 1.1, zDoor);
  const e = {
    type: 'door', id, alive: true, hittable: false, proxies: [], pos, opened: false, t: 0,
    open() {
      if (this.opened) return;
      this.opened = true; this.t = 0;
      burst(pos, 10, 'spark', 3.2, .06); burst(pos, 8, 'snow', 2.4, .08, .3);
    },
    update(dt) {
      if (!this.opened || this.t >= .5) return;
      this.t = Math.min(.5, this.t + dt);
      const u = Math.min(1, this.t / .36), swing = 1 - Math.pow(1 - u, 3);
      const bounce = this.t > .36 ? Math.sin((this.t - .36) / .14 * Math.PI) * .06 : 0;
      const a = (2.02 + bounce) * swing;
      lp.rotation.y = -a; rp.rotation.y = a;
    }
  };
  return addEnt(e);
}

export function openDoor(id) {
  const e = world.ents.find(o => o.alive && o.type === 'door' && o.id === id);
  if (!e) return null;
  e.open();
  return e.pos;
}

/* h containers stacked, with a cap of snow; R is the stage's seeded random function */
export function stack(R, x, z, alongX, h, y) {
  y = y || 0;
  for (let k = 0; k < h; k++) container(x, y + k * 2.6, z, alongX, Math.floor(R() * 7));
  if (h) box(alongX ? 5.8 : 2.3, .07, alongX ? 2.3 : 5.8, 0xdfeaf0, x, y + h * 2.6, z, { solid: false });
}

/* a three-high wall behind the front row, drawn as one box */
export function backStack(R, x, z, alongX) {
  box(alongX ? 6 : 2.44, 7.8, alongX ? 2.44 : 6, 0, x, 0, z, { mat: mat(CONT_COL[Math.floor(R() * 7)], { map: ribTex }) });
}

export function crate(x, y, z, ry) { return box(1.3, 1.15, .8, 0, x, y, z, { surface: 'wood', mat: mat(0xb08a55, { map: crateTex }), ry }); }

export function barrier(x, y, z, ry) {
  box(2, 1.02, .5, 0x9aa3a6, x, y, z, { ry, surface: 'concrete', map: grainTex });
  box(2.02, .2, .52, 0xffb238, x, y + .62, z, { ry, solid: false });
}

export function farCrane(x, z, ry) {
  const g = new T.Group(); g.position.set(x, 0, z); g.rotation.y = ry || 0; world.G.add(g);
  // far cranes are unlit and ignore the fog, so they stay a faint outline against the sky
  const P = (w, h, d, px, py, pz) => box(w, h, d, 0x13232b, px, py, pz, { parent: g, basic: 1, fog: false });
  P(1.5, 38, 1.5, -7, 0, -5); P(1.5, 38, 1.5, 7, 0, -5); P(1.5, 38, 1.5, -7, 0, 5); P(1.5, 38, 1.5, 7, 0, 5);
  P(16, 2, 12, 0, 38, 0); P(3, 2.4, 62, 0, 42, -8); P(1, 9, 1, 0, 44, 0);
  glow(0, 54, 0, 0xff3b2e, 5, g, false);
}

export function forklift(x, z) {
  const y = 0xe0a020, d = 0x1d2327;
  box(1.3, .9, 2.1, y, x, .25, z); box(1.2, 1.2, 1.1, d, x, 1.15, z - .3); box(1.4, .5, .5, d, x, 0, z - .6); box(1.4, .5, .5, d, x, 0, z + .6);
  box(.12, 2.6, .12, d, x - .4, 0, z + 1.15); box(.12, 2.6, .12, d, x + .4, 0, z + 1.15);
  box(.12, .08, 1.1, d, x - .3, .15, z + 1.7, { solid: false }); box(.12, .08, 1.1, d, x + .3, .15, z + 1.7, { solid: false });
}

/* ---- things that react to being shot */

/* a yellow drum: explodes, and sets off other drums nearby */
export function drum(x, z, y) {
  y = y || 0;
  const m = new T.Mesh(CYL, mat(0xf2c230, { map: hazTex, em: .3 }));
  m.scale.set(.66, .95, .66); m.position.set(x, y + .475, z); world.G.add(m);
  const e = {
    type: 'barrel', alive: true, hittable: true, proxies: [m], mesh: m, pos: new V3(x, y + .5, z), fuse: -1,
    update(dt) { if (this.fuse >= 0) { this.fuse -= dt; if (this.fuse < 0) this.blow(); } },
    blow() { if (!this.alive) return; entRemove(this); addScore(50, this.pos, ''); explode(this.pos, 3.2, { src: this }); },
    onHit() { this.blow(); return true; }
  };
  m.userData.ent = e; return addEnt(e);
}

/* a teal case; item is 'med', 'auto', 'scatter' or 'thermal' */
export function supply(x, z, item, y) {
  y = y || 0;
  box(1, .14, .8, 0x6b5a3a, x, y, z, { solid: false });
  const m = new T.Mesh(UNIT, mat(0xffffff, { basic: 1, map: iconTex(item), heat: .45 }));
  m.scale.set(.8, .6, .6); m.position.set(x, y + .44, z); world.G.add(m);
  const gl = glow(x, y + .5, z, 0x35c2c8, 2.6);
  const pos = new V3(x, y + .5, z);
  const e = {
    type: 'supply', alive: true, hittable: true, proxies: [m], mesh: m, t: Math.random() * 6,
    update(dt) { this.t += dt; gl.material.opacity = .65 + Math.sin(this.t * 4) * .3; },
    onHit() { entRemove(this); gl.visible = false; burst(pos, 14, 'teal', 4, .1, .5); grant(item, pos); return true; }
  };
  m.userData.ent = e; return addEnt(e);
}

/* a lit lamp head with its glow and ground pool; shooting it puts it out */
export function lampHead(x, y, z, poolY) {
  const head = new T.Mesh(UNIT, mat(0xffc56a, { basic: 1, heat: 1 }));
  head.scale.set(.6, .16, .34); head.position.set(x, y, z); world.G.add(head);
  const gl = glow(x, y - .1, z, 0xffa53a, 5.5), pm = pool(x, z, 0xffa53a, 7, poolY || 0);
  const e = {
    type: 'lamp', alive: true, hittable: true, proxies: [], mesh: head, update() {},
    onHit() {
      this.hittable = false; world.hitDirty = true; head.material = mat(0x1a1f22); gl.visible = false; pm.visible = false;
      burst(head.position, 12, 'spark', 5, .07); burst(head.position, 6, 'glass', 3, .06); sfx.glass(head.position); addScore(25, head.position, ''); return true;
    }
  };
  proxy(world.G, .9, .6, .7, x, y, z, e, 'lamp'); return addEnt(e);
}

/* a post with a lamp on an arm pointing (dx, dz) */
export function lampPost(x, z, dx, dz, h) {
  h = h || 7;
  box(.16, h, .16, 0x2c363b, x, 0, z, { map: grainTex });
  box(Math.abs(dx) * 1.6 + .1, .1, Math.abs(dz) * 1.6 + .1, 0x2c363b, x + dx * .8, h - .1, z + dz * .8, { solid: false });
  lampHead(x + dx * 1.6, h - .24, z + dz * 1.6);
}

/* a pane that stops one bullet and shatters */
export function glassPane(x, y, z, w, h) {
  const m = new T.Mesh(UNIT, GLASS); m.scale.set(w, h, .05); m.position.set(x, y + h / 2, z); world.G.add(m);
  const e = {
    type: 'glass', alive: true, hittable: true, proxies: [m], mesh: m, update() {},
    onHit(zone, pt) { entRemove(this); burst(pt, 22, 'glass', 4, .09); sfx.glass(pt); addScore(20, pt, ''); return true; }
  };
  m.userData.ent = e; return addEnt(e);
}
