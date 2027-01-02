import './style.css';
import { renderer, camera, resize, render } from './gfx.js';
import { game, pl, world, rail, WEAP, HEAT_TIME, HEAT_FADE, mult } from './state.js';
import { $, smooth } from './util.js';
import { AU, sfx, ambienceUpdate } from './audio.js';
import { captionUpdate } from './voice.js';
import { bannerUpdate } from './ui.js';
import { musicFollow } from './music.js';
import { fxUpdate, snowUpdate } from './effects.js';
import { shoot, finishReload } from './combat.js';
import { railUpdate, camUpdate } from './rail.js';
import { hudDraw, heatDraw, reloadDraw, drawFx } from './hud.js';
import { toTitle, setMute } from './flow.js';
import { syncDifficulty } from './input.js';

/* Entry point: the frame loop and start-up. See README.md for a map of the modules. */

let last = 0;
function frame(ts) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (ts - last) / 1000 || 0); last = ts;
  const t0 = game.time;
  if (game.mode === 'title') {
    // the heat camera in the sign's window: a slow sweep along the pier, from over the water
    game.time += dt;
    camera.position.set(7, 1.55 + Math.sin(game.time * .33) * .05, 6);
    camera.lookAt(-17 + Math.sin(game.time * .17) * 4, 2.1, -50);
    fxUpdate(dt); snowUpdate(dt);
  } else if (!game.paused) {
    game.time += dt;
    if (game.mode === 'play') {
      pl.cool = Math.max(0, pl.cool - dt); pl.kick = Math.max(0, pl.kick - dt * 6); pl.reloadFlash = Math.max(0, pl.reloadFlash - dt);
      game.invuln = Math.max(0, game.invuln - dt); game.vig = Math.max(0, game.vig - dt * 1.6);
      if (game.heat > 0) { const h = game.heat; game.heat = Math.max(0, h - dt); if (h > HEAT_FADE && game.heat <= HEAT_FADE) sfx.heatOff(); }
      if (pl.reload > 0) { pl.reload = Math.max(0, pl.reload - dt); if (pl.reload <= 0) finishReload(); }
      railUpdate(dt);
    }
    // railUpdate can end the stage, so check the mode again
    if (game.mode === 'play') {
      camUpdate(dt); camera.updateMatrixWorld();
      for (const e of world.ents.slice()) if (e.alive) e.update(dt);
      if (world.ents.length > 60) world.ents = world.ents.filter(e => e.alive);
      if (pl.held && WEAP[pl.weapon].auto) shoot();
      if (game.hudDirty) hudDraw();
    }
    fxUpdate(dt); snowUpdate(dt);
  }
  if (!game.paused) { ambienceUpdate(); captionUpdate(); bannerUpdate(); }
  soundtrack(game.time - t0);
  // the heat sight: on while its timer runs, with a burst of static as it switches on; it fades out as the timer ends
  const heat = game.mode === 'play' ? game.heat : 0;
  heatDraw(heat); reloadDraw();
  render(game.time, game.mode === 'title' ? 1 : smooth(Math.min(1, heat / HEAT_FADE)), heat > 0 ? Math.max(1 - (HEAT_TIME - heat) / .3, 0) : 0);
  drawFx(game.paused ? 0 : dt);
}

/* Name the music's cue and its intensity from the state of the game. The combo raises the intensity, and so
   does low health; the gunboat's music is always at least at 1. The music follows these at once on the way up
   and slowly on the way down: see musicFollow. dt is the game time that passed, 0 in a pause. */
function soundtrack(dt) {
  let cue = 'title', n = 0;
  if (game.mode === 'play') {
    const boss = !$('boss').hidden;
    cue = boss ? 'boss' : rail.wave && rail.wave.left > 0 ? 'combat' : 'patrol';
    n = game.health <= 2 ? 2 : Math.min(2, mult() - 1 + (boss ? 1 : 0));
  } else if (game.mode === 'tally') cue = 'clear';
  else if (game.mode === 'over') cue = 'over';
  musicFollow(cue, n, dt);
}

function boot() {
  resize(); addEventListener('resize', resize);
  setMute(AU.muted); syncDifficulty(); toTitle();
  requestAnimationFrame(frame);
}

if (renderer) {
  boot();
  if (location.hash === '#debug' || /[?&]debug=1/.test(location.search)) import('./debug.js');
}
