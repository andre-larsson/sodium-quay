import { T } from './three.js';
import { world } from './state.js';
import { mat, heatReg, tiled, glowTex, groundTex, signTex, UNIT, PLANE, PROXY_MAT } from './assets.js';

/* Building blocks for stages. Positions give the BASE of a box: y is where its bottom sits. */

/* A box in the current stage. o: mat options (map, em, basic, fog, heat), ry = yaw,
   surface: impact sound (most boxes are steel), solid: false = bullets pass through, parent = add to a group instead of the stage. */
export function box(w, h, d, color, x, y, z, o) {
  o = o || {};
  const m = new T.Mesh(UNIT, o.mat || mat(color, o));
  m.scale.set(w, h, d); m.position.set(x, y + h / 2, z);
  if (o.ry) m.rotation.y = o.ry;
  if (o.parent) o.parent.add(m);
  else { world.G.add(m); m.updateMatrix(); m.matrixAutoUpdate = false; if (o.solid !== false) { m.userData.surface = o.surface || 'metal'; world.solids.push(m); } }
  return m;
}

export function ground(color, size) {
  const m = new T.Mesh(PLANE, mat(color, { map: tiled(groundTex, size / 4, size / 4) })); m.scale.set(size, size, 1); m.rotation.x = -Math.PI / 2;
  m.userData.surface = 'concrete'; world.G.add(m); world.solids.push(m); return m;
}

/* a box that belongs to a group (figures, the gunboat); y is the base, as with box().
   geo = another shape for it, such as a prism() from assets.js */
export function part(g, w, h, d, m, x, y, z, geo) {
  const b = new T.Mesh(geo || UNIT, m); b.scale.set(w, h, d); b.position.set(x, y + h / 2, z); g.add(b); return b;
}

/* a shape of thickness w that runs from point a to point b in a group: arms */
const UP = new T.Vector3(0, 1, 0), tmpD = new T.Vector3();
export function strut(g, geo, w, m, a, b) {
  const s = new T.Mesh(geo, m), L = tmpD.subVectors(b, a).length();
  s.scale.set(w, L, w); s.position.copy(a).addScaledVector(tmpD, .5); s.quaternion.setFromUnitVectors(UP, tmpD.normalize()); g.add(s); return s;
}

/* a soft light; fog = false for far beacons that must show through the fog */
export function glow(x, y, z, color, size, parent, fog) {
  const m = new T.SpriteMaterial({ map: glowTex, color, blending: T.AdditiveBlending, depthWrite: false, transparent: true, fog: fog !== false });
  world.glows.push(m);
  const s = new T.Sprite(m);
  s.scale.set(size, size, 1); s.position.set(x, y, z); (parent || world.G).add(s); return s;
}

/* dispose every per-stage SpriteMaterial created by glow(); keeps the shared glowTex alive */
export function clearGlows() {
  for (const m of world.glows) m.dispose();
  world.glows.length = 0;
}

/* a pool of lamp light painted on the ground */
const poolMats = {};
export function pool(x, z, color, r, y) {
  // a heat camera does not see light on the ground, so the heat sight hides the pools
  const pm = poolMats[color] || (poolMats[color] = heatReg(new T.MeshBasicMaterial({ map: glowTex, color, blending: T.AdditiveBlending, transparent: true, depthWrite: false, opacity: .3 }), -1));
  const m = new T.Mesh(PLANE, pm); m.rotation.x = -Math.PI / 2; m.scale.set(r * 2, r * 2, 1); m.position.set(x, (y || 0) + .03, z);
  world.G.add(m); return m;
}

export function sign(txt, w, h, x, y, z, ry, fg, bg) {
  const m = new T.Mesh(PLANE, mat(0xffffff, { basic: 1, map: signTex(txt, fg || '#081419', bg || '#ffb238') }));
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
