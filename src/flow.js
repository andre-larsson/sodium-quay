import { $ } from './util.js';
import { game, pl, world, hooks, DIFF, newStats } from './state.js';
import { AU, sfx } from './audio.js';
import { entRemove } from './world.js';
import { banner } from './ui.js';
import { setWeapon } from './combat.js';
import { makeFigure } from './figures.js';
import { STAGES, loadStage } from './stages.js';
import { railStart } from './rail.js';
import { show, statRows } from './hud.js';

/* Moving between the title, the stages, the tally and game over. */

const BEST_KEY = 'sodium-quay.best';
try {
  // 'kallhamn.best' is the key from before the game was renamed
  const cur = localStorage.getItem(BEST_KEY), old = localStorage.getItem('kallhamn.best');
  game.best = +(cur || old) || 0;
  if (!cur && old) localStorage.setItem(BEST_KEY, old);
} catch { /* storage may be unavailable */ }

function saveBest() {
  if (game.score <= game.best) return;
  game.best = game.score;
  try { localStorage.setItem(BEST_KEY, String(game.best)); } catch { /* ignore */ }
}

/* The title screen shows the first stage with a few posed figures. */
export function toTitle() {
  game.mode = 'title'; game.paused = false; loadStage(0);
  const deco = (k, x, y, z) => { const f = makeFigure(k); f.position.set(x, y, z); f.rotation.y = Math.atan2(.6 - x, 3 - z); world.G.add(f); };
  deco('grunt', 2.6, 0, -13); deco('grunt', 4.9, 5.2, -12.4); deco('heavy', 3.4, 0, -22); deco('worker', .9, 0, -18); deco('grunt', 4.9, 5.2, -43.4);
  $('best').textContent = game.best ? 'Best ' + game.best : '';
  show('title');
}

export function newGame(stage) {
  const d = DIFF[game.diff];
  game.aimK = d.aim; game.maxHealth = game.health = d.hp; game.score = 0; setWeapon('pistol'); beginStage(stage);
}

export function beginStage(i) {
  loadStage(i);
  game.stage = i; game.mode = 'play'; game.paused = false; game.score0 = game.score; game.combo = 0; game.invuln = 0; game.vig = 0; game.shake = 0;
  game.stats = newStats(); pl.reload = 0; pl.held = false;
  railStart(STAGES[i].rail);
  $('stageLbl').textContent = (i + 1) + '/' + STAGES.length + ' · ' + STAGES[i].name;
  game.hudDirty = true; show(null); banner(STAGES[i].name, STAGES[i].card, 2200);
}

export function retryStage() {
  game.score = game.score0; game.health = game.maxHealth; setWeapon('pistol'); beginStage(game.stage);
}

export function nextStage() {
  if (game.stage === STAGES.length - 1) toTitle();
  else { game.health = Math.min(game.maxHealth, game.health + 2); beginStage(game.stage + 1); }
}

function stageClear() {
  const st = game.stats, win = game.stage === STAGES.length - 1;
  for (const o of world.ents) if (o.type === 'proj') entRemove(o);
  const acc = st.shots ? Math.round(st.hits / st.shots * 100) : 0;
  const bonus = acc * 20 + game.health * 100 + (st.dmg === 0 ? 2000 : 0);
  game.score += bonus; game.mode = 'tally'; saveBest(); sfx.clear();
  $('tallyEyebrow').textContent = win ? 'Shift complete · ' + DIFF[game.diff].n : 'Stage ' + (game.stage + 1) + ' of ' + STAGES.length;
  $('tallyTitle').textContent = win ? 'Port secured' : STAGES[game.stage].name + ' cleared';
  statRows($('tallyStats'), [
    ['Raiders down', st.kills], ['Headshots', st.heads], ['Accuracy', acc + ' %'],
    ['Workers safe', st.safe + (st.workersHit ? ' (' + st.workersHit + ' hit)' : '')],
    ['Stage bonus', '+' + bonus + (st.dmg === 0 ? ' untouched' : '')], ['Score', game.score, 'total']
  ]);
  $('next').textContent = win ? 'Play again' : 'Continue to ' + STAGES[game.stage + 1].name;
  show('tally');
}

function gameOver() {
  game.mode = 'over'; saveBest(); pl.held = false;
  statRows($('overStats'), [['Stage', (game.stage + 1) + ' · ' + STAGES[game.stage].name], ['Raiders down', game.stats.kills], ['Score', game.score, 'total']]);
  show('over');
}

hooks.stageClear = stageClear;
hooks.gameOver = gameOver;

export function setPause(p) {
  if (game.mode !== 'play' || game.paused === p) return;
  game.paused = p; pl.held = false; show(p ? 'pause' : null);
}

export function setMute(m) {
  AU.muted = m; if (AU.out) AU.out.gain.value = m ? 0 : .5;
  $('bMute').firstChild.textContent = m ? 'Sound off ' : 'Sound on ';
}
