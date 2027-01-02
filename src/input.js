import { $ } from './util.js';
import { fxc } from './gfx.js';
import { game, pl, setDifficulty } from './state.js';
import { AU, audioInit, audioPause, sfx } from './audio.js';
import { say, announcerMode, setAnnouncer } from './voice.js';
import { shoot, reloadInput } from './combat.js';
import { toTitle, newGame, retryStage, nextStage, skipOpening, setPause, setMute } from './flow.js';

/* Pointer, keyboard and button wiring. The overlay canvas takes the aiming and shooting. */

function setPtr(e) {
  const r = fxc.getBoundingClientRect();
  pl.mx = e.clientX - r.left; pl.my = e.clientY - r.top; pl.seen = true; pl.touch = e.pointerType === 'touch';
}

fxc.addEventListener('pointermove', setPtr);
fxc.addEventListener('pointerdown', e => {
  setPtr(e);
  if (game.mode !== 'play' || game.paused) return;
  e.preventDefault(); audioInit();
  // no shots while the opening is being said: a click skips it
  if (game.opening) { skipOpening(); return; }
  if (e.button === 2) { reloadInput(); return; }
  if (e.button !== 0) return;
  pl.held = true; shoot();
});
addEventListener('pointerup', () => { pl.held = false; });
addEventListener('pointercancel', () => { pl.held = false; });
fxc.addEventListener('contextmenu', e => e.preventDefault());

addEventListener('keydown', e => {
  if (game.mode !== 'play' || e.repeat) return;
  const k = e.key.toLowerCase();
  if (k === 'p' || k === 'escape') { setPause(!game.paused); e.preventDefault(); }
  else if (game.paused) return;
  else if (game.opening && (k === ' ' || k === 'enter')) { skipOpening(); e.preventDefault(); }
  else if (k === 'r' || k === ' ') { reloadInput(); e.preventDefault(); }
  else if (k === 'm') setMute(!AU.muted);
});
// A hidden tab pauses the game and holds all sound, the menu music too.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { setPause(true); audioPause(true); } else if (!game.paused) audioPause(false);
});

// Sound starts with the first click, tap or key anywhere, so the title screen has its music.
addEventListener('pointerdown', audioInit, true);
addEventListener('keydown', audioInit, true);
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('button')) sfx.ui(); });

$('bReload').onclick = () => reloadInput();
$('bPause').onclick = () => setPause(true);
$('bMute').onclick = () => setMute(!AU.muted);
$('resume').onclick = () => setPause(false);
$('quit').onclick = $('quit2').onclick = () => toTitle();
$('retry').onclick = () => { audioInit(); retryStage(); };
$('next').onclick = () => { audioInit(); nextStage(); };
$('start').onclick = () => { audioInit(); newGame(0); };

export function syncDifficulty() {
  for (const o of document.querySelectorAll('.diff')) o.setAttribute('aria-pressed', +o.dataset.d === game.diff ? 'true' : 'false');
}

/* How much the announcer says: the same two buttons on the title screen and on the pause screen. */
function syncAnnouncer() {
  for (const o of document.querySelectorAll('.ann')) o.setAttribute('aria-pressed', o.dataset.a === announcerMode() ? 'true' : 'false');
}
for (const b of document.querySelectorAll('.ann')) b.onclick = () => { setAnnouncer(b.dataset.a); syncAnnouncer(); };
syncAnnouncer();

for (const b of document.querySelectorAll('.diff')) b.onclick = () => { setDifficulty(+b.dataset.d); syncDifficulty(); say('diff.' + game.diff, { cut: true }); };
