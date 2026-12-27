import { $ } from './util.js';
import { overlay } from './state.js';

/* floating text at a world position, drawn by hud.js */
export function popup(p, text, color) {
  overlay.popups.push({ p: p.clone(), text, color: color || '#ffb238', t: 0 });
}

/* the big centre-screen message */
let bannerTimer = 0;
export function banner(big, small, ms) {
  const b = $('banner'); b.textContent = '';
  const s = document.createElement('strong'); s.textContent = big; b.append(s);
  if (small) { const e = document.createElement('span'); e.textContent = small; b.append(e); }
  b.classList.add('show'); bannerHide(ms || 1800);
}

/* take it away after ms, whatever it was given at first */
export function bannerHide(ms) {
  clearTimeout(bannerTimer); bannerTimer = setTimeout(() => $('banner').classList.remove('show'), ms);
}
