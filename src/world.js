import { T } from './three.js';
import { world } from './state.js';
import { mat, glowTex, signTex, UNIT, PLANE, PROXY_MAT } from './assets.js';

/* Building blocks for stages. Positions give the BASE of a box: y is where its bottom sits. */

/* A box in the current stage. o: mat options (map, em, basic), ry = yaw,
   solid: false = bullets pass through, parent = add to a group instead of the stage. */
export function box(w, h, d, color, x, y, z, o) {
  o = o || {};
  const m = new T.Mesh(UNIT, o.mat || mat(color, o));
  m.scale.set(w, h, d); m.position.set(x, y + h / 2, z);
  if (o.ry) m.rotation.y = o.ry;
  if (o.parent) o.parent.add(m);
  else { world.G.add(m); m.updateMatrix(); m.matrixAutoUpdate = false; if (o.solid !== false) world.solids.push(m); }
  return m;
}

export function ground(color, size) {
  const m = new T.Mesh(PLANE, mat(color)); m.scale.set(size, size, 1); m.rotation.x = -Math.PI / 2;
  world.G.add(m); world.solids.push(m); return m;
}

/* a box that belongs to a group (figures, the gunboat); y is the base, as with box() */
export function part(g, w, h, d, m, x, y, z) {
  const b = new T.Mesh(UNIT, m); b.scale.set(w, h, d); b.position.set(x, y + h / 2, z); g.add(b); return b;
}

export function glow(x, y, z, color, size, parent) {
  const s = new T.Sprite(new T.SpriteMaterial({ map: glowTex, color, blending: T.AdditiveBlending, depthWrite: false, transparent: true }));
  s.scale.set(size, size, 1); s.position.set(x, y, z); (parent || world.G).add(s); return s;
}

/* a pool of lamp light painted on the ground */
const poolMats = {};
export function pool(x, z, color, r, y) {
  const pm = poolMats[color] || (poolMats[color] = new T.MeshBasicMaterial({ map: glowTex, color, blending: T.AdditiveBlending, transparent: true, depthWrite: false, opacity: .42 }));
  const m = new T.Mesh(PLANE, pm); m.rotation.x = -Math.PI / 2; m.scale.set(r * 2, r * 2, 1); m.position.set(x, (y || 0) + .03, z);
  world.G.add(m); return m;
}

export function sign(txt, w, h, x, y, z, ry, fg, bg) {
  const m = new T.Mesh(PLANE, new T.MeshBasicMaterial({ map: signTex(txt, fg || '#081419', bg || '#ffb238') }));
  m.scale.set(w, h, 1); m.position.set(x, y, z); m.rotation.y = ry || 0; world.G.add(m); return m;
}

/* ---- entities
   An entity is a plain object: { type, alive, hittable, proxies, mesh, update(dt), onHit(zone, point, dmg) }.
   proxies are the meshes a bullet can hit; onHit returns false when the hit should count as a miss. */
export function addEnt(e) { world.ents.push(e); world.hitDirty = true; return e; }

export function entRemove(e) {
  if (!e.alive) return;
  e.alive = false;
  if (e.mesh && e.mesh.parent) e.mesh.parent.remove(e.mesh);
  world.hitDirty = true;
}

/* an invisible hit box; three.js still ray-tests meshes that are not visible */
export function proxy(parent, w, h, d, x, y, z, ent, zone) {
  const m = new T.Mesh(UNIT, PROXY_MAT); m.scale.set(w, h, d); m.position.set(x, y, z); m.visible = false;
  m.userData.ent = ent; m.userData.zone = zone; parent.add(m); ent.proxies.push(m); return m;
}

export function rebuildHits() {
  world.hitList = world.solids.slice();
  for (const e of world.ents) if (e.alive && e.hittable) for (const p of e.proxies) world.hitList.push(p);
  world.hitDirty = false;
}
