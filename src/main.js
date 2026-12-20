import './style.css';
import { renderer, camera, resize, render, heatView } from './gfx.js';
import { game, pl, world, rail, WEAP, HEAT_TIME } from './state.js';
import { $ } from './util.js';
import { music } from './audio.js';
import { fxUpdate, snowUpdate } from './effects.js';
import { shoot, finishReload } from './combat.js';
import { railUpdate, camUpdate } from './rail.js';
import { hudDraw, heatDraw, drawFx } from './hud.js';
import { toTitle } from './flow.js';
import { syncDifficulty } from './input.js';

/* Entry point: the frame loop and start-up. See README.md for a map of the modules. */

let last = 0;
function frame(ts) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (ts - last) / 1000 || 0); last = ts;
  if (game.mode === 'title') {
    // slow drift over the first stage behind the menu
    game.time += dt;
    camera.position.set(.6 + Math.sin(game.time * .21) * .5, 2.2 + Math.sin(game.time * .33) * .12, 3);
    camera.lookAt(-1.2 + Math.sin(game.time * .17) * .8, 2.6, -30);
    fxUpdate(dt); snowUpdate(dt);
  } else if (!game.paused) {
    game.time += dt;
    if (game.mode === 'play') {
      pl.cool = Math.max(0, pl.cool - dt); pl.kick = Math.max(0, pl.kick - dt * 6);
      game.invuln = Math.max(0, game.invuln - dt); game.vig = Math.max(0, game.vig - dt * 1.6); game.heat = Math.max(0, game.heat - dt);
      if (pl.reload > 0) { pl.reload -= dt; if (pl.reload <= 0) finishReload(); }
      railUpdate(dt);
    }
    // railUpdate can end the stage, so check the mode again
    if (game.mode === 'play') {
      camUpdate(dt); camera.updateMatrixWorld();
      for (const e of world.ents.slice()) if (e.alive) e.update(dt);
      if (world.ents.length > 60) world.ents = world.ents.filter(e => e.alive);
      if (pl.held && WEAP[pl.weapon].auto) shoot();
      music(!!(rail.wave && rail.wave.left > 0) || !$('boss').hidden);
      if (game.hudDirty) hudDraw();
    }
    fxUpdate(dt); snowUpdate(dt);
  }
  // the heat sight: on while its timer runs, with static as it switches on and as it runs out
  const heat = game.mode === 'play' ? game.heat : 0;
  heatView(heat > 0); heatDraw(heat);
  render(game.time, heat > 0 ? Math.max(1 - (HEAT_TIME - heat) / .3, 1 - heat / 1.5, 0) : 0);
  drawFx(game.paused ? 0 : dt);
}

function boot() {
  resize(); addEventListener('resize', resize);
  syncDifficulty(); toTitle();
  requestAnimationFrame(frame);
}

if (renderer) {
  boot();
  if (location.hash === '#debug' || /[?&]debug=1/.test(location.search)) import('./debug.js');
}
