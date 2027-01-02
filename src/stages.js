import { T } from './three.js';
import { $, rng } from './util.js';
import { scene, hemi, moon, heatView, LIGHT_K } from './gfx.js';
import { mat, tiled, ribTex, crateTex, wrapTex, groundTex, grainTex, PLANE } from './assets.js';
import { game, world, overlay } from './state.js';
import { clearParticles, snow } from './effects.js';
import { box, ground, glow, clearGlows, sign } from './world.js';
import { container, ambushContainer, stack, backStack, crate, barrier, drum, supply, lampHead, lampPost, glassPane, farCrane, forklift } from './props.js';

/* Stages. Each has a build() that places scenery, and a rail: the list of points the camera walks to.

   A rail node:
     p     [x, z] where the camera stops (eye height is fixed)
     l     [x, y, z] the point it looks at
     t     seconds for the move to this node (default: from the distance)
     wait  seconds to stand here when there is no wave
     w     the wave: spawn specs, see figures.js. The walk goes on when every raider is down.
     pass  true = passing wave; the walk continues without waiting for kills (raiders need a from/to exit)
     cue   soundscape change on the walk to this node
     arriveCue  soundscape change on arrival at this node
     open  id of an ambushContainer whose doors swing open on arrival
     boss  1 = the gunboat appears here
     crew  with boss: two lists of spawn specs, the raiders that come onto the pier as the gunboat's health
           falls below two thirds and below one third (boss.js)

   Axes: x is right, z is toward the player, so the walk mostly heads toward negative z.
   After changing a layout, load the page with ?debug=1 and run sodiumQuay.check() in the console:
   it lists targets that are hidden or off screen from their node, and places where the walk hits scenery. */

function buildYard() {
  ground(0x2b363c, 600);
  const R = rng(7), P = 6.2, L = i => -P * i;
  // lane A runs toward -z between two container walls; a height of 0 is a gap raiders step out of
  const LH = [2, 2, 1, 0, 2, 0, 1, 2, 0, 2, 3, 0, 2], RH = [1, 2, 2, 2, 0, 0, 2, 3, 0, 2, 1];
  for (let i = -1; i <= 12; i++) { stack(R, -5.42, L(i), false, i < 0 ? 2 : LH[i]); backStack(R, -8, L(i), false); }
  for (let i = -1; i <= 10; i++) { stack(R, 5.42, L(i), false, i < 0 ? 2 : RH[i]); backStack(R, 8, L(i), false); }
  // lane B turns right and runs toward +x at z = -70.4; bay j = 2 holds the ambush container facing the lane
  const NH = [2, 3, 2, 2, 0, 3, 2, 2, 0, 3, 2];
  for (let j = -1; j <= 10; j++) {
    if (j === 2) continue;
    const x = -3.3 + P * j; stack(R, x, -75.6, true, j < 0 ? 3 : NH[j]); backStack(R, x, -78.2, true);
  }
  stack(R, 7.2, -77.38, false, 2);
  ambushContainer(9.75, 0, -77.38, 1, 'yard-ambush');
  container(9.75, 2.6, -77.38, false, 4); box(2.3, .07, 5.8, 0xdfeaf0, 9.75, 5.2, -77.38, { solid: false });
  box(1.25, 5.2, 6, 0, 11.65, 0, -77.38, { mat: mat(0x2c4a6e, { map: ribTex }) });
  const SH = [2, 3, 0, 2, 2, 0, 2, 2, 2];
  for (let j = 0; j <= 8; j++) { const x = 9.9 + P * j; stack(R, x, -65.2, true, SH[j]); backStack(R, x, -62.6, true); }
  // lane paint and snow drifts
  for (let z = -3; z > -60; z -= 5) box(.16, .02, 2, 0x8a6a2a, 0, .005, z, { solid: false });
  for (let x = 6; x < 56; x += 5) box(2, .02, .16, 0x8a6a2a, x, .005, -70.4, { solid: false });
  for (let i = 0; i < 26; i++) {
    const s = R() < .5 ? -1 : 1;
    if (i < 15) box(.9 + R(), .13, 2 + R() * 3, 0x93a7b0, s * 3.75, 0, -R() * 62, { solid: false });
    else box(2 + R() * 3, .13, .9 + R(), 0x93a7b0, 8 + R() * 48, 0, -70.4 + s * 3.5, { solid: false });
  }
  for (let k = 0; k < 5; k++) { const s = k % 2 ? 1 : -1; lampPost(s * 3.95, -9.3 - 12.4 * k, -s, 0); }
  lampPost(13.2, -74.0, 0, 1); lampPost(20, -66.7, 0, -1); lampPost(33, -74.1, 0, 1); lampPost(45, -66.7, 0, -1);
  // Shed C facade at the east end
  box(2, 16, 46, 0, 64, 0, -70.4, { mat: mat(0x26363f, { map: ribTex }) });
  box(.3, 6, 8, 0x0b1216, 62.9, 0, -70.4); box(.34, .4, 8.8, 0xffb238, 62.9, 6, -70.4, { solid: false, basic: 1 });
  sign('SHED C', 9, 3.2, 62.85, 8.4, -70.4, -Math.PI / 2);
  lampHead(61.6, 7.2, -66); lampHead(61.6, 7.2, -74.8);
  farCrane(-34, -120, .3); farCrane(30, -135, -.2); farCrane(95, -110, 1.2);
  drum(3.4, -35.6); drum(3.9, -36.4); drum(17.4, -67.4); drum(18.2, -67.2);
  supply(3.2, -41, 'auto'); supply(-3.3, -56, 'med'); supply(26, -73.2, 'scatter'); supply(-3.3, -34.5, 'thermal');
}

function buildShed() {
  ground(0x30393e, 300);
  const R = rng(21), wall = 0x1c2428;
  const wm = { surface: 'concrete', map: tiled(grainTex, 12, 3) };
  box(.5, 10, 90, wall, -15.25, 0, -35, wm); box(.5, 10, 90, wall, 15.25, 0, -35, wm);
  box(31, 10, .5, wall, 0, 0, -76.25, { surface: 'concrete' }); box(31, 10, .5, wall, 0, 0, 8.25, { surface: 'concrete' }); box(31, .4, 90, 0x12181b, 0, 10, -35);
  for (let z = -5; z > -76; z -= 10) box(30, .3, .3, 0x2a3439, 0, 8.6, z, { solid: false });
  for (let z = 2; z > -58; z -= 6) { box(.12, .02, 3, 0x8a6a2a, -3.9, .005, z, { solid: false }); box(.12, .02, 3, 0x8a6a2a, 3.9, .005, z, { solid: false }); }
  // rows of wrapped pallet loads either side of the aisle; a height of 0 is a gap
  const Zk = k => -4 - 2.2 * k;
  const LH = [2, 3, 2, 1, 2, 0, 0, 2, 1, 1, 2, 2, 0, 0, 3, 1, 1, 2, 3, 0, 0, 2];
  const RH = [1, 2, 3, 2, 2, 2, 0, 0, 2, 1, 3, 2, 2, 0, 0, 2, 2, 1, 3, 2, 0, 0];
  const LC = [0xcfd6d8, 0xb89868, 0x8fa7b3];
  const load = (x, z, h) => { for (let i = 0; i < h; i++) box(2, 1.25, 2.16, 0, x, i * 1.25, z, { surface: 'wood', mat: mat(LC[Math.floor(R() * 3)], { map: wrapTex }) }); };
  const tall = (x, z) => box(2, 3.75, 2.16, 0, x, 0, z, { surface: 'wood', mat: mat(LC[Math.floor(R() * 3)], { map: wrapTex }) });
  for (let k = -3; k <= 21; k++) { load(-5.2, Zk(k), k < 0 ? 2 : LH[k]); load(5.2, Zk(k), k < 0 ? 2 : RH[k]); tall(-7.5, Zk(k)); tall(7.5, Zk(k)); }
  for (let z = 2; z > -58; z -= 4) { box(1.4, 8, 3.8, 0, -13, 0, z, { mat: mat(0x3a4a55, { map: ribTex }) }); box(1.4, 8, 3.8, 0, 13, 0, z, { mat: mat(0x3a4a55, { map: ribTex }) }); }
  forklift(3, -10);
  for (const z of [-8, -20, -32, -44, -56]) { box(.04, 3, .04, 0x111417, 0, 7, z, { solid: false }); lampHead(0, 6.9, z); }
  // mezzanine: open balcony on the left, glazed office on the right
  box(30, .3, 16, 0x39464d, 0, 3.1, -68);
  for (const x of [-12, -4, 4, 12]) box(.4, 3.1, .4, 0x39464d, x, 0, -60.4);
  box(15.4, .08, .08, 0xffb238, -7.2, 4.4, -60.1, { solid: false }); box(15.4, .06, .06, 0x55636b, -7.2, 3.9, -60.1, { solid: false });
  for (let x = -14.8; x < .6; x += 1.9) box(.07, 1.05, .07, 0x55636b, x, 3.4, -60.1, { solid: false });
  box(11, .7, .2, 0x2f3b42, 6, 3.4, -60.3); box(11, 1.6, .2, 0x2f3b42, 6, 5.9, -60.3);
  for (const x of [.6, 4.25, 7.75, 11.4]) box(.3, 1.8, .2, 0x2f3b42, x, 4.1, -60.3);
  box(.2, 4.1, 8, 0x2f3b42, .5, 3.4, -64.4); box(11.2, .2, 8.4, 0x2f3b42, 6, 7.5, -64.4);
  box(11, 4.1, .2, 0x6b5326, 6, 3.4, -66.5, { em: .7, heat: .35 });
  glassPane(2.42, 4.1, -60.3, 3.3, 1.8); glassPane(6, 4.1, -60.3, 3.2, 1.8); glassPane(9.58, 4.1, -60.3, 3.3, 1.8);
  sign('BONDED GOODS', 6, 1, 6, 6.7, -60.18, 0, '#ffb238', '#2f3b42');
  // roller door to the pier
  box(7, 5, .3, 0, 0, 0, -75.9, { mat: mat(0x55666f, { map: ribTex }) }); sign('PIER →', 4, 1.3, 0, 5.9, -75.95, 0);
  box(2.4, 1.2, 1.6, 0, -9, 0, -70, { surface: 'wood', mat: mat(0xb08a55, { map: crateTex }) }); box(2.4, 1.2, 1.6, 0, 9.5, 0, -71, { surface: 'wood', mat: mat(0xb08a55, { map: crateTex }) });
  drum(2.8, -44.2); drum(3.5, -45);
  supply(3.3, -22.5, 'auto'); supply(-3.2, -52, 'med'); supply(3.3, -39.5, 'thermal');
}

function buildPier() {
  const R = rng(33);
  const sea = new T.Mesh(PLANE, mat(0x0b2a35, { em: .45 })); sea.scale.set(700, 700, 1); sea.rotation.x = -Math.PI / 2; sea.position.set(0, -1.2, -40);
  sea.userData.surface = 'water'; world.G.add(sea); world.solids.push(sea);
  // the pier deck: x from -7 (sea side) to 9 (ship side)
  box(16, 3, 96, 0x343e43, 1, -3, -38, { surface: 'concrete', map: tiled(groundTex, 4, 24) });
  box(.25, .02, 96, 0x8a6a2a, -6.6, .005, -38, { solid: false });
  for (let z = 6; z > -86; z -= 8) box(.5, .5, .5, 0x14191c, -6.3, 0, z);
  // ladder tops at the sea side, where the gunboat's raiders climb up (the crew of the last rail node)
  for (const z of [-56.6, -60.5, -68.5]) for (const s of [-.34, .34]) {
    box(.07, .95, .07, 0xf2c230, -6.85, 0, z + s, { solid: false }); box(.5, .07, .07, 0xf2c230, -7.06, .9, z + s, { solid: false });
  }
  for (let i = 0; i < 40; i++) box(2 + R() * 4, .16, 2 + R() * 4, 0x9db4bd, -10 - R() * 70, -1.24, 10 - R() * 130, { solid: false, ry: R() * 3 });
  for (let i = 0; i < 14; i++) box(1 + R() * 2, .1, 1 + R() * 3, 0x93a7b0, -5 + R() * 13, 0, -R() * 84, { solid: false });
  // the freighter: deck at y = 6.5, raiders stand behind its low bulwark
  box(16, 3.5, 78, 0x6e2f26, 18, -2, -40); box(16, 5, 78, 0x1c2a36, 18, 1.5, -40); box(16.1, .3, 78.1, 0xd8e2e6, 18, 5.4, -40, { solid: false });
  box(.3, .45, 78, 0x1c2a36, 10.15, 6.5, -40);
  for (let z = -6; z > -58; z -= 6.2) { stack(R, 15, z, false, 1 + Math.floor(R() * 2), 6.5); stack(R, 18, z, false, 1 + Math.floor(R() * 3), 6.5); }
  box(14, 11, 16, 0xcdd6da, 18, 6.5, -70);
  for (const y of [9, 12, 15]) box(.1, .8, 12, 0xffe2a8, 10.95, y, -70, { solid: false, basic: 1, heat: .5 });
  box(2.2, .25, 10, 0xcdd6da, 10.4, 10, -67); box(.06, .06, 10, 0xcdd6da, 9.4, 11.1, -67, { solid: false });
  for (let z = -62; z >= -72; z -= 2) box(.06, .85, .06, 0xcdd6da, 9.4, 10.25, z, { solid: false });
  sign('TORSVIK', 14, 2.2, 9.98, 3.4, -30, -Math.PI / 2, '#d8e2e6', '#1c2a36');
  // gantry crane across the pier
  const cy = 0xb9862a;
  for (const z of [-30, -40]) { box(.9, 24, .9, cy, -6, 0, z); box(.9, 24, .9, cy, 8, 0, z); box(15, 1, 1, cy, 1, 24, z, { solid: false }); }
  box(1, 1, 11, cy, -6, 24, -35, { solid: false }); box(1, 1, 11, cy, 8, 24, -35, { solid: false });
  box(44, 1.4, 1.4, cy, 8, 25, -35, { solid: false }); box(3, 2.6, 3, 0x26363f, 2, 21.4, -35, { solid: false });
  glow(8, 27.5, -35, 0xff3b2e, 5);
  // truck with a container, crate stack
  box(2.4, 2.5, 2.4, 0x35505e, 4.5, .5, -42.3); box(2, .7, .05, 0x9fdcea, 4.5, 2, -41.07, { solid: false, basic: 1 });
  box(2.6, .9, .9, 0x111417, 4.5, 0, -42.3); box(2.3, .9, 12, 0x171c1f, 4.5, 0, -50);
  box(2.44, .5, 12.6, 0x23292d, 4.5, .9, -50.1); container(4.5, 1.4, -50, false, 1, 12);
  box(3, 2.4, 2, 0, -4.5, 0, -36, { surface: 'wood', mat: mat(0xb08a55, { map: crateTex }) });
  lampPost(-6, -8, 1, 0); lampPost(8.4, -12, -1, 0); lampPost(-6, -48, 1, 0); lampPost(8.4, -58, -1, 0);
  farCrane(-70, -190, .4); farCrane(50, -180, -.3);
  glow(-70, 2.5, -120, 0x35ff9a, 3); glow(-45, 2.5, -150, 0xff4a3a, 3);
  drum(3.9, -28.2); drum(4.6, -28.9);
  supply(-3.2, -21.5, 'scatter'); supply(-3.2, -33, 'med'); supply(1.5, -47, 'auto'); supply(-4.8, -60.5, 'thermal');
  supply(-5.3, -57.9, 'med');   // in view at the gunboat, between the places its raiders come up
}

/* env: [sky and fog colour, fog density, sky light, moon light, snow] */
export const STAGES = [
  { name: 'Quay 7', card: 'Container yard · 02:40', env: [0x0d2029, .022, 1.3, .7, true], ambience: 'yard', footing: 'snow', build: buildYard, rail: [
    { p: [0, 0], l: [0, 1.6, -30], wait: 2 },
    { p: [0, -6], l: [0, 1.6, -30], w: [{ p: [-1.9, 0, -19.5], c: 'crate' }, { p: [2.4, 0, -24.8], from: [6, 0, -24.8], d: 1.2 }] },
    { p: [0, -16], l: [0, 1.8, -42], w: [{ p: [-4.7, 5.2, -43.4], roof: 1 }, { k: 'worker', from: [-6.2, 0, -31], to: [6.2, 0, -31], d: .8 }, { p: [1.9, 0, -36], c: 'bar', d: 1.6 }] },
    { p: [0, -30], l: [-1, 1.8, -52], w: [{ k: 'heavy', p: [-2.2, 0, -49.6], from: [-6.2, 0, -49.6] }, { p: [2.2, 0, -44], c: 'crate', d: .8 }, { p: [4.7, 5.2, -55.8], roof: 1, d: 1.5 }, { k: 'worker', p: [-2.6, 0, -40.5], c: 'bar', d: 2 }] },
    { p: [0, -46], l: [1, 1.9, -66], w: [{ k: 'thrower', p: [-2.2, 0, -64], c: 'crate' }, { p: [2.5, 0, -67.5], from: [7, 0, -69], d: 1 }, { p: [-2.5, 5.2, -75.1], roof: 1, d: 2 }] },
    { p: [0, -60], l: [8, 1.6, -70.4], t: 2.4, cue: 'turn', pass: true, w: [{ k: 'worker', from: [8.2, 0, -69.2], to: [-6.2, 0, -68.2] }] },
    { p: [3, -70.4], l: [30, 1.7, -70.4], arriveCue: 'snap', open: 'yard-ambush', w: [
      { p: [6.8, 0, -69.7], from: [9.75, 0, -75.2], d: .15, speed: 4.6 },
      { k: 'worker', p: [8.8, 0, -72.2], from: [9.75, 0, -75.2], d: 1.25 },
      { p: [28.5, 5.2, -65.7], roof: 1, d: 1.8 },
      { p: [17.5, 0, -69.2], c: 'crate', d: 2.3 }
    ] },
    { p: [10, -70.4], l: [36, 1.7, -70.4], pass: true, w: [{ from: [21.9, 0, -76.4], to: [21.9, 0, -64.4] }] },
    { p: [18, -70.4], l: [40, 1.7, -70.4], w: [{ k: 'heavy', p: [38, 0, -69], from: [40.9, 0, -64.6], d: .5 }, { p: [30, 0, -72.6], c: 'bar' }, { k: 'thrower', p: [34, 0, -68.2], c: 'crate', d: 1.5 }, { p: [40.1, 5.2, -75.1], roof: 1, d: 2.5 }] },
    { p: [34, -70.4], l: [56, 2.2, -70.4], w: [{ k: 'heavy', p: [45.5, 0, -72.2], from: [46.3, 0, -76.3] }, { p: [53.3, 5.2, -65.7], roof: 1, d: 1 }, { p: [49, 0, -69.2], c: 'bar', d: .6 }, { p: [51.5, 0, -72], c: 'bar', d: 1.8 }, { k: 'worker', p: [43, 0, -67.6], c: 'bar', d: .3 }] },
    { p: [46, -70.4], l: [64, 3, -70.4] }
  ] },
  { name: 'Shed C', card: 'Bonded warehouse · 02:52', env: [0x0e171b, .02, 1.1, .35, false], ambience: 'shed', footing: 'concrete', build: buildShed, rail: [
    { p: [0, 2], l: [0, 1.6, -20], wait: 2 },
    { p: [0, -4], l: [0, 1.6, -24], w: [{ p: [-1.8, 0, -14.5], c: 'crate' }, { p: [2.6, 0, -18.3], from: [5.6, 0, -18.3], d: 1 }, { p: [-4.6, 1.25, -23.8], roof: 1, d: 2 }] },
    { p: [0, -14], l: [.5, 1.7, -34], w: [{ k: 'heavy', p: [-2.4, 0, -31.5], from: [-5.6, 0, -31.5] }, { p: [2.4, 0, -30], c: 'crate', d: 1 }, { p: [4.7, 3.75, -26], roof: 1, d: 2 }, { k: 'worker', p: [-2.6, 0, -37], c: 'crate', d: 1.5 }] },
    { p: [0, -28], l: [0, 1.8, -48], w: [{ k: 'thrower', p: [-2.2, 0, -42], c: 'crate' }, { p: [2.8, 0, -34.5], from: [5.8, 0, -34.5], d: .6 }, { p: [-2.6, 0, -46.9], from: [-5.6, 0, -46.9], d: 1.5 }, { p: [-4.5, 1.25, -39.2], roof: 1, d: 2.5 }, { p: [1.7, 0, -46.2], c: 'bar', d: 3 }] },
    { p: [0, -42], l: [1, 3.6, -60], w: [{ p: [2.5, 3.4, -60.95], drop: 1.1 }, { p: [9.5, 3.4, -60.95], drop: 1.1, d: 1.2 }, { k: 'worker', p: [6, 3.4, -60.95], drop: 1.1, d: .6 }, { p: [-6, 3.4, -61.2], from: [-12.5, 3.4, -61.2], d: 1.8 }, { k: 'heavy', p: [-2, 0, -56.5], from: [-3, 0, -66], d: 2.5 }, { p: [3, 0, -50], from: [5.6, 0, -49.1], d: 3.2 }] },
    { p: [0, -50], l: [0, 3.2, -62], w: [{ k: 'thrower', p: [-8.2, 3.4, -61.2], from: [-13, 3.4, -61.2] }, { p: [6, 3.4, -60.95], drop: 1.1, d: 1 }, { k: 'heavy', p: [3, 0, -57.5], from: [4, 0, -66], d: 1.5 }, { p: [-4, 0, -57.5], from: [-5, 0, -66], d: 2.5 }] },
    { p: [0, -55], l: [0, 1.8, -74] }
  ] },
  { name: 'Pier end', card: 'Berth 3 · 03:05', env: [0x0c1d27, .018, 1.3, .75, true], ambience: 'pier', footing: 'deck', build: buildPier, rail: [
    { p: [0, 3], l: [0, 2, -20], wait: 2 },
    { p: [0, -4], l: [1, 2.4, -24], w: [{ p: [-2.2, 0, -15], c: 'crate' }, { p: [2.8, 0, -19], c: 'crate', d: .8 }, { p: [10.75, 6.5, -22], drop: 1.25, d: 1.6 }] },
    { p: [0, -14], l: [1.5, 2.6, -34], w: [{ k: 'thrower', p: [-3.4, 0, -30.5], from: [-6.45, 0, -31.3] }, { p: [10.75, 6.5, -30], drop: 1.25, d: .5 }, { p: [10.75, 6.5, -38], drop: 1.25, d: 2 }, { k: 'worker', p: [-1.6, 0, -27], c: 'bar', d: 1 }, { p: [2.6, 0, -30], c: 'bar', d: 1 }] },
    { p: [0, -28], l: [2, 2.6, -50], w: [{ p: [4.1, 4, -47], roof: 1 }, { p: [4.1, 4, -53], roof: 1, d: 1.5 }, { k: 'heavy', p: [-2, 0, -40], from: [-5, 0, -38.3], d: .5 }, { k: 'thrower', p: [10.75, 6.5, -46], drop: 1.25, d: 2.5 }] },
    { p: [-1, -42], l: [0, 2.4, -62], w: [{ p: [-3, 0, -52], c: 'crate' }, { p: [1, 0, -56], c: 'crate', d: .7 }, { k: 'heavy', p: [2.5, 0, -59.5], from: [4.5, 0, -57.6], d: 1.5 }, { p: [10.2, 10.25, -65], from: [10.4, 10.25, -71], d: 1 }, { k: 'worker', p: [-4, 0, -48], c: 'bar', d: .5 }] },
    { p: [-2, -56], l: [-22, 1.2, -72], t: 2.6, cue: 'approach', boss: 1, crew: [
      [{ p: [-6.3, 0, -68.5], roof: 1, d: .4 }, { p: [-6.3, 0, -60.5], roof: 1, d: 1.8 }],
      [{ p: [-6.3, 0, -56.6], roof: 1, d: .4 }, { k: 'heavy', p: [-5, 0, -70.5], from: [-2.5, 0, -85], d: .8 }]
    ] }
  ] }
];

/* Throw away the current stage and build stage i, with the cover its waves ask for. */
export function loadStage(i) {
  heatView(false); game.heat = 0;
  clearGlows();
  if (world.G) scene.remove(world.G);
  world.G = new T.Group(); scene.add(world.G);
  world.solids = []; world.ents = []; world.hitDirty = true;
  overlay.tracers.length = 0; overlay.popups.length = 0; overlay.marks.length = 0;
  game.bossDead = false; $('boss').hidden = true;
  clearParticles();
  const st = STAGES[i];
  st.build();
  for (const n of st.rail) if (n.w) for (const s of n.w) if (s.c) {
    // cover sits 0.8 m from the raider, toward the point the camera will stand at
    const dx = n.p[0] - s.p[0], dz = n.p[1] - s.p[2], L = Math.hypot(dx, dz) || 1;
    (s.c === 'bar' ? barrier : crate)(s.p[0] + dx / L * .8, s.p[1], s.p[2] + dz / L * .8, Math.atan2(dx, dz));
  }
  const e = st.env;
  scene.background.setHex(e[0]); scene.fog.color.setHex(e[0]); scene.fog.density = e[1];
  hemi.intensity = e[2] * LIGHT_K; moon.intensity = e[3] * LIGHT_K; snow.visible = e[4];
  scene.updateMatrixWorld(true);
}
