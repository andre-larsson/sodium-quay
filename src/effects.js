import { T, V3 } from './three.js';
import { rnd } from './util.js';
import { scene, camera, flash, view } from './gfx.js';
import { mat, heatReg, glowTex, UNIT } from './assets.js';

/* ---- particles: a fixed pool of small cubes, reused in a ring */
const PM = {
  spark: mat(0xffc466, { basic: 1, heat: .9 }), hot: mat(0xff6a3a, { basic: 1, heat: 1 }),
  dark: mat(0x2a3034), wood: mat(0xb08a55, { em: .2 }), glass: mat(0xbfe9ff, { basic: 1 }),
  snow: mat(0xdfeaf0, { basic: 1 }), red: mat(0xe2452b, { basic: 1, heat: .8 }), teal: mat(0x35c2c8, { basic: 1, heat: .4 })
};
const parts = [];
for (let i = 0; i < 260; i++) { const m = new T.Mesh(UNIT, PM.spark); m.visible = false; scene.add(m); parts.push({ m, v: new V3(), life: 0, g: 9 }); }
let partI = 0;

/* n particles of a PM kind from point p; sp = speed, size in metres, up = extra upward push */
export function burst(p, n, kind, sp, size, up) {
  for (let i = 0; i < n; i++) {
    const q = parts[partI = (partI + 1) % parts.length];
    q.m.material = PM[kind]; q.m.visible = true; q.m.position.copy(p);
    const s = size * rnd(.5, 1.2); q.m.scale.set(s, s, s);
    q.v.set(rnd(-1, 1), rnd(-.3, 1) + (up || 0), rnd(-1, 1)).multiplyScalar(sp * rnd(.4, 1));
    q.life = rnd(.35, .8); q.g = (kind === 'spark' || kind === 'hot') ? 6 : 10;
  }
}
export function clearParticles() { for (const q of parts) { q.life = 0; q.m.visible = false; } }

/* ---- flashes: additive sprites that grow and fade (muzzle flashes, explosions) */
const flashes = [];
for (let i = 0; i < 16; i++) {
  const s = new T.Sprite(new T.SpriteMaterial({ map: glowTex, blending: T.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
  s.visible = false; scene.add(s); flashes.push({ s, t: 0, d: 1, size: 1 });
}
let flashI = 0;
export function boomFx(p, size, color, d) {
  const f = flashes[flashI = (flashI + 1) % flashes.length];
  f.s.position.copy(p); f.s.material.color.setHex(color); f.s.material.opacity = 1; f.s.visible = true; f.t = 0; f.d = d; f.size = size;
}

/* one shared point light, pulsed by shots and explosions */
const FLASH_K = 40;
export function flashLight(p, i) { flash.position.copy(p); flash.intensity = Math.max(flash.intensity, i * FLASH_K); }

export function fxUpdate(dt) {
  for (const q of parts) {
    if (q.life <= 0) continue;
    q.life -= dt; q.v.y -= q.g * dt; q.m.position.addScaledVector(q.v, dt); q.m.rotation.x += dt * 7; q.m.rotation.z += dt * 5;
    if (q.life <= 0) q.m.visible = false;
  }
  for (const f of flashes) {
    if (!f.s.visible) continue;
    f.t += dt; const k = f.t / f.d;
    if (k >= 1) f.s.visible = false;
    else { const sc = f.size * (.35 + .65 * k); f.s.scale.set(sc, sc, 1); f.s.material.opacity = 1 - k; }
  }
  flash.intensity = Math.max(0, flash.intensity - dt * 14 * FLASH_K);
}

/* ---- snow: points that fall and wrap around the camera */
const SN = 800, snowPos = new Float32Array(SN * 3);
for (let i = 0; i < SN; i++) { snowPos[i * 3] = rnd(-22, 22); snowPos[i * 3 + 1] = rnd(0, 16); snowPos[i * 3 + 2] = rnd(-22, 22); }
const snowGeo = new T.BufferGeometry(); snowGeo.setAttribute('position', new T.BufferAttribute(snowPos, 3));
export const snow = new T.Points(snowGeo, heatReg(new T.PointsMaterial({ color: 0xe6f0f1, size: .1, transparent: true, opacity: .85, depthWrite: false })));
snow.frustumCulled = false; scene.add(snow);

export function snowUpdate(dt) {
  if (!snow.visible) return;
  // three.js sizes points for the full canvas; the view is drawn view.K times smaller
  snow.material.size = .075 / view.K;
  const cx = camera.position.x, cz = camera.position.z;
  for (let i = 0; i < SN; i++) {
    const j = i * 3;
    snowPos[j + 1] -= dt * (1.5 + (i % 5) * .3); snowPos[j] += dt * (.7 + (i % 3) * .2);
    if (snowPos[j + 1] < 0) snowPos[j + 1] += 16;
    const dx = snowPos[j] - cx, dz = snowPos[j + 2] - cz;
    if (dx > 22) snowPos[j] -= 44; else if (dx < -22) snowPos[j] += 44;
    if (dz > 22) snowPos[j + 2] -= 44; else if (dz < -22) snowPos[j + 2] += 44;
  }
  snowGeo.attributes.position.needsUpdate = true;
}
