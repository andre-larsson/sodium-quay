import { $ } from './util.js';
import { fxc } from './gfx.js';
import { game, pl } from './state.js';
import { AU, audioInit } from './audio.js';
import { shoot, startReload } from './combat.js';
import { toTitle, newGame, retryStage, nextStage, setPause, setMute } from './flow.js';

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
  if (e.button === 2) { startReload(); return; }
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
  else if (k === 'r' || k === ' ') { startReload(); e.preventDefault(); }
  else if (k === 'm') setMute(!AU.muted);
});
document.addEventListener('visibilitychange', () => { if (document.hidden) setPause(true); });

$('bReload').onclick = () => startReload();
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
for (const b of document.querySelectorAll('.diff')) b.onclick = () => { game.diff = +b.dataset.d; syncDifficulty(); };
