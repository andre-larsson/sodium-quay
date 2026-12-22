import { $, rng, REDUCED } from './util.js';
import { game } from './state.js';
import { scoresDraw } from './scores.js';

/* The menus' sign: its split-flap lettering, its worn steel, the "How to play" and "High scores" sheets and the
   arrow keys. */

/* ---- split-flap lettering
   Every heading with class "flaps" is a row of flaps, one per letter. A word is a group, so a long name wraps
   between words. The text is also kept as plain text for screen readers. */
const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const TICK = 45;   // milliseconds a flap shows a letter on its way to the right one
const timers = new WeakMap();

export function flaps(el, text) {
  const sr = document.createElement('span'), row = document.createElement('span');
  sr.className = 'sr'; sr.textContent = text; row.className = 'cells'; row.setAttribute('aria-hidden', 'true');
  for (const word of text.toUpperCase().split(' ')) {
    const w = document.createElement('span'); w.className = 'word';
    for (const ch of word) {
      const f = document.createElement('span'), i = document.createElement('i');
      f.className = 'flap'; i.dataset.c = i.textContent = ch; if (ch === 'W') i.className = 'wide'; f.append(i); w.append(f);
    }
    row.append(w);
  }
  el.replaceChildren(sr, row);
  clatter(el);
}

/* Run the flaps of a sign, or of every sign in a screen, through a few letters, left to right, to their text. */
export function clatter(el) {
  if (!el.classList.contains('flaps')) { for (const f of el.querySelectorAll('.flaps')) clatter(f); return; }
  clearInterval(timers.get(el));
  const cells = [...el.querySelectorAll('.flap i')];
  const settle = () => { for (const c of cells) c.textContent = c.dataset.c; };
  if (REDUCED || !cells[0] || !cells[0].animate) { settle(); return; }
  let n = 0;
  const step = () => {
    cells.forEach((c, k) => {
      const left = 2 + k - n;   // steps until this flap shows its own letter
      if (left < 0) return;
      c.textContent = left ? GLYPHS[Math.random() * GLYPHS.length | 0] : c.dataset.c;
      c.animate({ transform: ['scaleY(.3)', 'scaleY(1)'] }, { duration: TICK });
    });
    if (++n > cells.length + 2) clearInterval(timers.get(el));
  };
  step(); timers.set(el, setInterval(step, TICK));
}

for (const el of document.querySelectorAll('.flaps')) flaps(el, el.textContent.trim());

/* ---- worn steel and paint
   One tile of scuffs, scratches and specks, drawn here like every other texture of the game. It is see-through
   but for its marks, so the same tile wears the steel and the yellow plates: style.css lays it on as --grunge. */
function grunge() {
  const N = 512, c = document.createElement('canvas'), g = c.getContext('2d'), R = rng(40);
  c.width = c.height = N;
  // every mark is drawn again one tile away, so the tile has no seams
  const wrapped = draw => { for (const dx of [0, -N]) for (const dy of [0, -N]) { g.save(); g.translate(dx, dy); draw(); g.restore(); } };
  for (let i = 0; i < 40; i++) {
    const x = R() * N, y = R() * N, r = 40 + R() * 110, dark = R() < .6;
    wrapped(() => {
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, dark ? 'rgba(0,0,0,.07)' : 'rgba(255,255,255,.025)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    });
  }
  for (let i = 0; i < 6000; i++) {
    const x = R() * N | 0, y = R() * N | 0, w = 1 + (R() * 2 | 0), h = 1 + (R() * 2 | 0);
    g.fillStyle = R() < .55 ? 'rgba(0,0,0,' + (.1 + R() * .3).toFixed(2) + ')' : 'rgba(255,255,255,' + (.03 + R() * .09).toFixed(2) + ')';
    wrapped(() => g.fillRect(x, y, w, h));
  }
  g.lineCap = 'round';
  for (let i = 0; i < 170; i++) {
    const x = R() * N, y = R() * N, a = (R() - .5) * 1.1 + (R() < .5 ? 0 : 1.571), l = 6 + R() * R() * 70;
    g.strokeStyle = R() < .5 ? 'rgba(0,0,0,' + (.12 + R() * .2).toFixed(2) + ')' : 'rgba(255,255,255,' + (.05 + R() * .09).toFixed(2) + ')';
    g.lineWidth = .6 + R() * .9;
    wrapped(() => { g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); });
  }
  c.toBlob(b => { if (b) document.documentElement.style.setProperty('--grunge', 'url(' + URL.createObjectURL(b) + ')'); });
}
grunge();

/* ---- the sheets, "How to play" and "High scores": the sign's flaps change to say which, and the sheet takes the
   place of the window and the menu. id: 'help', 'scores', or null for the menu */
const SHEETS = { help: { name: 'How to play', opener: 'howto' }, scores: { name: 'High scores', opener: 'toScores' } };
let sheet = null;
export function sheetShow(id, focus) {
  if (id === sheet) return;
  const to = id ? id + 'Back' : SHEETS[sheet].opener;
  sheet = id;
  for (const k in SHEETS) $(k).hidden = k !== id;
  $('menu').hidden = $('panoRow').hidden = !!id;
  if (id === 'scores') scoresDraw(game.diff);
  flaps($('board'), id ? SHEETS[id].name : 'Sodium Quay');
  if (focus) try { $(to).focus({ preventScroll: true }); } catch { /* focus is a nicety */ }
}
for (const k in SHEETS) { $(SHEETS[k].opener).onclick = () => sheetShow(k, true); $(k + 'Back').onclick = () => sheetShow(null, true); }
// on a screen too low for the sign it scrolls, and the 3D view has to stay in its window
$('title').addEventListener('scroll', () => dispatchEvent(new Event('resize')), { passive: true });

/* ---- arrow keys walk the buttons of the menu that is showing, and the name field: up and down by row, left and right
   within one */
addEventListener('keydown', e => {
  const sc = document.querySelector('.screen:not([hidden])');
  if (!sc) return;
  if (e.key === 'Escape' && sheet) { sheetShow(null, true); return; }
  const dir = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (!dir || (e.target.tagName === 'INPUT' && /Left|Right/.test(e.key))) return;   // in the name they move the caret
  const bs = [...sc.querySelectorAll('button,input')].filter(b => b.offsetParent && !b.disabled), at = bs.indexOf(document.activeElement);
  if (!bs.length) return;
  e.preventDefault();
  let to = bs[at + dir];
  if (at < 0) to = bs[0];
  else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    // the nearest row above or below; in it, the chosen option, or else the button nearest in line
    const mid = b => { const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height }; };
    const me = mid(bs[at]), off = bs.map(mid), rows = off.filter(o => (o.y - me.y) * dir > (o.h + me.h) / 4);
    if (!rows.length) return;
    const y = rows.reduce((a, o) => Math.abs(o.y - me.y) < Math.abs(a.y - me.y) ? o : a).y;
    const row = bs.filter((b, i) => Math.abs(off[i].y - y) < off[i].h / 2);
    to = row.find(b => b.getAttribute('aria-pressed') === 'true') || row.reduce((a, b) => Math.abs(mid(b).x - me.x) < Math.abs(mid(a).x - me.x) ? b : a);
  }
  if (to) to.focus();
});
