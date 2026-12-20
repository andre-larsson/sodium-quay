import { T, V3 } from './three.js';
import { EYE, clamp } from './util.js';
import { view } from './gfx.js';
import { game, world, rail } from './state.js';
import { STAGES, loadStage } from './stages.js';
import { startWave } from './rail.js';
import { spawnBoss } from './boss.js';
import { headPos } from './figures.js';
import { toScreen } from './hud.js';
import { newGame, toTitle } from './flow.js';

/* Test hooks, loaded only with ?debug=1 or #debug. Use them from the browser console:
     sodiumQuay.check(aspect)  list hidden or off-screen targets and blocked walk paths, for every stage;
                               aspect is width / height, 16 / 9 if left out
     sodiumQuay.go(stage, n)   start a game standing at rail node n of a stage
     sodiumQuay.targets()      screen positions of what can be shot right now
     sodiumQuay.state()        a summary of the game state */
window.sodiumQuay = {
  go(stage, node) {
    newGame(stage);
    const n = STAGES[stage].rail[node];
    rail.i = node; rail.pos.set(n.p[0], EYE, n.p[1]); rail.look.fromArray(n.l); rail.phase = 'hold'; rail.hold = 0;
    if (n.boss) spawnBoss();
    rail.wave = n.w ? startWave(n) : null;
  },

  check(aspect = 16 / 9) {
    // same field-of-view rule as resize() in gfx.js
    const fov = clamp(2 * Math.atan(Math.tan(46 * Math.PI / 180) / aspect) * 180 / Math.PI, 56, 100);
    const out = [], cam = new T.PerspectiveCamera(fov, aspect, .1, 280), rc = new T.Raycaster();
    STAGES.forEach((st, si) => {
      loadStage(si);
      const boxes = world.solids.map(m => new T.Box3().setFromObject(m).expandByScalar(.3));
      st.rail.forEach((n, ni) => {
        const eye = new V3(n.p[0], EYE, n.p[1]);
        if (ni > 0) {
          const a = new V3(st.rail[ni - 1].p[0], EYE, st.rail[ni - 1].p[1]);
          for (let k = 0; k <= 30; k++) {
            const q = a.clone().lerp(eye, k / 30);
            boxes.forEach((b, bi) => { if (b.containsPoint(q)) out.push(`S${si} N${ni} path blocked near ${q.x.toFixed(1)},${q.z.toFixed(1)} by solid ${bi}`); });
          }
        }
        if (!n.w) return;
        cam.position.copy(eye); cam.lookAt(new V3().fromArray(n.l)); cam.updateMatrixWorld();
        n.w.forEach((s, wi) => {
          if (s.from && s.to && !s.p) return;
          const p = new V3().fromArray(s.p || s.to), tall = s.k === 'heavy' ? 1.18 : 1;
          for (const [nm, hy] of [['head', 1.62 * tall], ['chest', 1.2 * tall]]) {
            const t = p.clone(); t.y += hy;
            const dir = t.clone().sub(eye), dist = dir.length(); rc.set(eye, dir.normalize());
            const h = rc.intersectObjects(world.solids, false);
            if (h.length && h[0].distance < dist - .15) out.push(`S${si} N${ni} W${wi} ${s.k || 'grunt'} ${nm} hidden at ${h[0].point.x.toFixed(1)},${h[0].point.y.toFixed(1)},${h[0].point.z.toFixed(1)}`);
            const q = t.clone().project(cam);
            if (nm === 'head' && (Math.abs(q.x) > .9 || Math.abs(q.y) > .88)) out.push(`S${si} N${ni} W${wi} off screen ${q.x.toFixed(2)},${q.y.toFixed(2)}`);
          }
        });
      });
    });
    toTitle();
    return out;
  },

  targets() {
    const o = [];
    for (const e of world.ents) {
      if (!e.alive || !e.hittable) continue;
      let p = null;
      if (e.type === 'fig' && e.hostile && e.mesh && (e.state === 'aim' || e.state === 'run')) p = headPos(e);
      else if (e.type === 'proj') p = e.mesh.position;
      else if (e.type === 'boss') p = e.telePos(new V3());
      const s = p && toScreen(p);
      if (s && s.x > 4 && s.y > 4 && s.x < view.W - 4 && s.y < view.H - 4) o.push({ x: s.x, y: s.y, t: e.type });
    }
    return o;
  },

  state: () => ({
    mode: game.mode, stage: game.stage, node: rail.i, phase: rail.phase, score: game.score, health: game.health,
    ents: world.ents.filter(e => e.alive).length, left: rail.wave ? rail.wave.left : null
  })
};
