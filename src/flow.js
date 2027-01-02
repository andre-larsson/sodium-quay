import { $ } from './util.js';
import { game, pl, world, rail, hooks, DIFF, newStats } from './state.js';
import { AU, audioPause, audioMute, sfxHush, startAmbience } from './audio.js';
import { say, voiceHush } from './voice.js';
import { entRemove } from './world.js';
import { banner } from './ui.js';
import { setWeapon } from './combat.js';
import { makeFigure } from './figures.js';
import { STAGES, loadStage } from './stages.js';
import { railStart } from './rail.js';
import { show, statRows } from './hud.js';
import { flaps } from './menu.js';
import { scoreRecord, scoreSign } from './scores.js';

/* Moving between the title, the stages, the tally and game over. */

const BEST_KEY = 'sodium-quay.best';
try {
  // 'kallhamn.best' is the key from before the game was renamed
  const cur = localStorage.getItem(BEST_KEY), old = localStorage.getItem('kallhamn.best');
  game.best = +(cur || old) || 0;
  if (!cur && old) localStorage.setItem(BEST_KEY, old);
} catch { /* storage may be unavailable */ }

/* Keep the best score and the run's row in the high scores. Returns the run's place there: see scoreRecord. */
function saveScore(win) {
  if (game.score > game.best) {
    game.best = game.score;
    try { localStorage.setItem(BEST_KEY, String(game.best)); } catch { /* ignore */ }
  }
  return scoreRecord(win);
}

/* The title's sign has a window on the pier, the last stage, with a few posed figures: see the camera in main.js. */
export function toTitle() {
  game.mode = 'title'; game.paused = false; sfxHush(); voiceHush(); audioPause(false); loadStage(STAGES.length - 1);
  const deco = (k, x, y, z, ry) => { const f = makeFigure(k); f.position.set(x, y, z); f.rotation.y = ry; world.G.add(f); };
  deco('worker', 1.6, 0, 1.2, 1.1); deco('grunt', -.5, 0, -4.6, .8); deco('heavy', .8, 0, -11, .5); deco('worker', 1.6, 0, -19.4, .3); deco('grunt', 5.6, 0, -10, 0); deco('grunt', 8.3, 0, -24, -.1);
  $('best').textContent = game.best ? 'Best ' + game.best : '';
  show('title');
}

export function newGame(stage) {
  const d = DIFF[game.diff];
  game.aimK = d.aim; game.maxHealth = game.health = d.hp; game.score = 0; game.run = Date.now(); setWeapon('pistol'); beginStage(stage, true);
}

/* seconds each line of the opening may wait for the one before it, and for its clip to load */
const OPENING_TTL = { title: 5, stage: 8, radio: 14 };

/* The walk waits until the opening has been said (rail.js) or the player skips it. fresh: a new game, started from
   the title, in which the announcer says the game's name first. */
export function beginStage(i, fresh) {
  sfxHush(); loadStage(i);
  game.stage = i; game.mode = 'play'; game.paused = false; game.score0 = game.score; game.combo = 0; game.invuln = 0; game.vig = 0; game.shake = 0;
  game.stats = newStats(); pl.reload = 0; pl.reloading = false; pl.reloadTry = false; pl.reloadFlash = 0; pl.held = false;
  railStart(STAGES[i]);
  startAmbience(STAGES[i].ambience);
  $('stageLbl').textContent = (i + 1) + '/' + STAGES.length + ' · ' + STAGES[i].name;
  // the announcer names the stage, then port control comes on the radio
  game.opening = [...(fresh ? ['title'] : []), 'stage.' + (i + 1), 'radio.s' + (i + 1)];
  game.hudDirty = true; show(null); banner(STAGES[i].name, STAGES[i].card, fresh ? 4500 : 2200);
  voiceHush();
  for (const id of game.opening) say(id, { ttl: OPENING_TTL[id.split('.')[0]] });
}

/* A click or a key during the opening. Not in the first moment: that is the second half of a double click on the
   button that started the stage. */
export function skipOpening() { if (rail.hold > .6) voiceHush(); }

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
  game.score += bonus; game.mode = 'tally'; sfxHush();
  // the row is saved after every stage; it is signed when the run ends
  const at = saveScore(win); scoreSign($('tallyStats'), win ? at : null);
  // after the gunboat the radio is still saying that it is going down: the announcer waits for it
  if (!win) voiceHush();
  say(win ? 'win' : 'clear', { ttl: 8 }); if (st.dmg === 0) say('untouched', { ttl: 10 }); if (win) say('radio.win', { ttl: 18 });
  $('tallyEyebrow').textContent = win ? 'Shift complete · ' + DIFF[game.diff].n : 'Stage ' + (game.stage + 1) + ' of ' + STAGES.length;
  flaps($('tallyTitle'), win ? 'Port secured' : STAGES[game.stage].name + ' cleared');
  statRows($('tallyStats'), [
    ['Raiders down', st.kills], ['Headshots', st.heads], ['Accuracy', acc + ' %'],
    ['Workers safe', st.safe + (st.workersHit ? ' (' + st.workersHit + ' hit)' : '')],
    ['Stage bonus', '+' + bonus + (st.dmg === 0 ? ' untouched' : '')], ['Score', game.score, 'total']
  ]);
  $('next').textContent = win ? 'Play again' : 'Continue to ' + STAGES[game.stage + 1].name;
  show('tally');
}

function gameOver() {
  game.mode = 'over'; pl.held = false; sfxHush(); scoreSign($('overStats'), saveScore(false));
  // whatever was being said stops here, also when the announcer is set to say nothing at this point
  voiceHush(); say('over', { ttl: 5 }); say('radio.over', { ttl: 10 });
  statRows($('overStats'), [['Stage', (game.stage + 1) + ' · ' + STAGES[game.stage].name], ['Raiders down', game.stats.kills], ['Score', game.score, 'total']]);
  show('over');
}

hooks.stageClear = stageClear;
hooks.gameOver = gameOver;

export function setPause(p) {
  if (game.mode !== 'play' || game.paused === p) return;
  game.paused = p; pl.held = false; audioPause(p); show(p ? 'pause' : null);
}

export function setMute(m) {
  if (m !== AU.muted) audioMute(m);
  $('bMute').firstChild.textContent = m ? 'Sound off ' : 'Sound on ';
}
