import { V3 } from './three.js';
import { $, clamp, tmpA } from './util.js';
import { camera, fx, view, wrap, viewWindow } from './gfx.js';
import { game, pl, world, overlay, WEAP, HEAT_TIME, ACTIVE_MIN, ACTIVE_MAX, mult } from './state.js';
import { clatter, sheetShow } from './menu.js';

/* The DOM HUD (score, health, ammo), the menu screens, and the 2D canvas over the 3D view. */

/* Show one menu screen by id, or none. Also syncs the HUD and the hidden cursor to game.mode.
   The title's sign shows the 3D view in its window; everywhere else the view fills the screen. */
export function show(id) {
  for (const s of ['title', 'tally', 'over', 'pause']) $(s).hidden = s !== id;
  $('hud').hidden = game.mode !== 'play';
  wrap.classList.toggle('playing', game.mode === 'play' && !game.paused);
  sheetShow(null); viewWindow(id === 'title' ? $('pano') : null);
  const sc = id && $(id), b = sc && sc.querySelector('button.primary');
  if (sc) clatter(sc);
  if (b && document.activeElement !== b) try { b.focus({ preventScroll: true }); } catch { /* focus is a nicety */ }
}

/* fill a <dl> with [label, value, class?] rows */
export function statRows(el, rows) {
  el.textContent = '';
  for (const [k, v, cls] of rows) {
    const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = k; dd.textContent = v;
    if (cls) dd.className = cls; el.append(dt, dd);
  }
}

/* Redraw the DOM HUD. Runs only when game.hudDirty is set. */
export function hudDraw() {
  game.hudDirty = false;
  $('skip').hidden = !game.opening;
  $('score').textContent = String(game.score).padStart(6, '0');
  const c = $('combo'), mu = mult(); c.textContent = '×' + mu; c.classList.toggle('x1', mu === 1);
  const h = $('health'); let s = '';
  for (let i = 0; i < game.maxHealth; i++) s += i < game.health ? '<i></i>' : '<i class="off"></i>';
  h.innerHTML = s; h.classList.toggle('low', game.health <= 2); h.setAttribute('aria-label', 'Health ' + Math.max(0, game.health) + ' of ' + game.maxHealth);
  const w = WEAP[pl.weapon]; s = '';
  for (let i = 0; i < w.mag; i++) s += i < pl.mag ? '<i></i>' : '<i class="off"></i>';
  $('ammo').innerHTML = s;
  $('wname').textContent = w.name + (w.reserve === Infinity ? '' : ' · ' + pl.reserve + ' spare');
}

/* The heat sight's countdown bar; s = seconds left. */
let heatShown = -1;
export function heatDraw(s) {
  const k = Math.ceil(s / HEAT_TIME * 100);
  if (k === heatShown) return;
  heatShown = k; $('heat').hidden = k <= 0; $('heatFill').style.width = k + '%';
}

/* The Reload button's active-reload progress bar and flash, for touch and mouse alike. */
export function reloadDraw() {
  const b = $('bReload'), p = b.querySelector('.rprog');
  const active = game.mode === 'play' && pl.reloading && pl.reload > 0;
  const k = active ? clamp(1 - pl.reload / pl.reloadDur, 0, 1) : 0;
  const inZone = active && !pl.reloadTry && k >= ACTIVE_MIN && k <= ACTIVE_MAX;
  b.classList.toggle('reloading', active);
  b.classList.toggle('in-zone', inZone);
  b.classList.toggle('missed', active && pl.reloadTry);
  b.classList.toggle('flash', game.mode === 'play' && pl.reloadFlash > 0);
  const pct = (k * 100).toFixed(1) + '%';
  b.style.setProperty('--rp', pct);
  if (p) p.style.width = pct;
}

/* ---- overlay canvas */
const tmpS = new V3();

/* world point to CSS pixels, or null when it is behind the camera */
export function toScreen(v) {
  tmpS.copy(v).project(camera);
  if (tmpS.z > 1 || tmpS.z < -1) return null;
  return { x: (tmpS.x * .5 + .5) * view.W, y: (-tmpS.y * .5 + .5) * view.H };
}

function pxPerM(v) { return view.H / (2 * Math.tan(camera.fov * Math.PI / 360) * Math.max(1, v.distanceTo(camera.position))); }

/* The warning brackets: they close in as k goes 0 to 1 and flash for the last quarter. */
function drawTele(x, y, r, k) {
  r = Math.max(13, r);
  const g = r * (1 + 1.5 * (1 - k)), a = r * .55, hot = k > .75;
  fx.strokeStyle = hot ? ((game.time * 12 | 0) % 2 ? '#ffffff' : '#ff5a36') : '#ffb238';
  fx.lineWidth = 2 + 2 * k; fx.beginPath();
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    fx.moveTo(x + sx * g, y + sy * (g - a)); fx.lineTo(x + sx * g, y + sy * g); fx.lineTo(x + sx * (g - a), y + sy * g);
  }
  fx.stroke();
}

export function drawFx(dt) {
  const W = view.W, H = view.H;
  fx.clearRect(0, 0, W, H);
  if (game.mode !== 'play') return;
  // warning brackets on anything about to hurt the player
  for (const e of world.ents) {
    if (!e.alive || !(e.tele > 0)) continue;
    const p = e.telePos(tmpA), s = toScreen(p); if (!s) continue;
    drawTele(s.x, s.y, pxPerM(p) * (e.type === 'boss' ? 1.5 : e.type === 'proj' ? .6 : .72), e.tele);
  }
  const tr = overlay.tracers;
  for (let i = tr.length - 1; i >= 0; i--) {
    const t = tr[i]; t.t -= dt; if (t.t <= 0) { tr.splice(i, 1); continue; }
    const s = toScreen(t.a); if (!s) continue;
    fx.strokeStyle = 'rgba(255,226,168,' + Math.min(1, t.t / .16).toFixed(2) + ')'; fx.lineWidth = 3;
    fx.beginPath(); fx.moveTo(s.x, s.y); fx.lineTo(t.ex, t.ey); fx.stroke();
  }
  // score popups
  fx.font = '700 22px "Big Shoulders Display","Arial Narrow",sans-serif'; fx.textAlign = 'center';
  const pp = overlay.popups;
  for (let i = pp.length - 1; i >= 0; i--) {
    const p = pp[i]; p.t += dt; if (p.t > .95) { pp.splice(i, 1); continue; }
    const s = toScreen(p.p); if (!s) continue;
    fx.globalAlpha = 1 - Math.max(0, p.t - .55) / .4;
    fx.fillStyle = 'rgba(0,0,0,.6)'; fx.fillText(p.text, s.x + 1, s.y - p.t * 44 + 2);
    fx.fillStyle = p.color; fx.fillText(p.text, s.x, s.y - p.t * 44);
  }
  fx.globalAlpha = 1;
  // hit markers
  const mk = overlay.marks;
  for (let i = mk.length - 1; i >= 0; i--) {
    const m = mk[i]; m.t -= dt; if (m.t <= 0) { mk.splice(i, 1); continue; }
    fx.strokeStyle = '#ffb238'; fx.lineWidth = 2.5; fx.beginPath();
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { fx.moveTo(m.x + a * 9, m.y + b * 9); fx.lineTo(m.x + a * 17, m.y + b * 17); }
    fx.stroke();
  }
  // crosshair, with the reload ring
  if (pl.seen && !game.paused && (!pl.touch || pl.kick > 0)) {
    const x = pl.mx, y = pl.my, r = 13 + pl.kick * 9;
    fx.strokeStyle = 'rgba(0,0,0,.55)'; fx.lineWidth = 4; fx.beginPath(); fx.arc(x, y, r, 0, 6.283); fx.stroke();
    fx.strokeStyle = '#e6f0f1'; fx.lineWidth = 1.8; fx.beginPath(); fx.arc(x, y, r, 0, 6.283);
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { fx.moveTo(x + a * (r - 5), y + b * (r - 5)); fx.lineTo(x + a * (r + 7), y + b * (r + 7)); }
    fx.stroke();
    fx.fillStyle = '#ff5a36'; fx.fillRect(x - 1.5, y - 1.5, 3, 3);
    if (pl.reload > 0) {
      const rr = r + 11, a0 = -Math.PI / 2, tau = Math.PI * 2;
      const k = clamp(1 - pl.reload / pl.reloadDur, 0, 1);
      const a1 = a0 + tau * ACTIVE_MIN, a2 = a0 + tau * ACTIVE_MAX;
      const inZone = !pl.reloadTry && k >= ACTIVE_MIN && k <= ACTIVE_MAX;
      // full reload ring track
      fx.strokeStyle = 'rgba(230,240,241,.22)'; fx.lineWidth = 2; fx.beginPath(); fx.arc(x, y, rr, 0, tau); fx.stroke();
      // marked active-reload segment and bounding ticks
      fx.strokeStyle = pl.reloadTry ? 'rgba(142,163,174,.32)' : inZone ? '#ffffff' : 'rgba(230,240,241,.75)';
      fx.lineWidth = inZone ? 6 : 4; fx.beginPath(); fx.arc(x, y, rr, a1, a2); fx.stroke();
      fx.lineWidth = 2; fx.beginPath();
      for (const a of [a1, a2]) {
        const ca = Math.cos(a), sa = Math.sin(a);
        fx.moveTo(x + ca * (rr - 4.5), y + sa * (rr - 4.5)); fx.lineTo(x + ca * (rr + 4.5), y + sa * (rr + 4.5));
      }
      fx.stroke();
      // current reload progress arc
      fx.strokeStyle = inZone ? '#ffffff' : '#ffb238'; fx.lineWidth = 3; fx.beginPath(); fx.arc(x, y, rr, a0, a0 + tau * k); fx.stroke();
    } else if (pl.reloadFlash > 0) {
      const f = pl.reloadFlash / .28, rr = r + 11 + (1 - f) * 8;
      fx.strokeStyle = 'rgba(255,226,168,' + f.toFixed(2) + ')'; fx.lineWidth = 3.5 * f + 1;
      fx.beginPath(); fx.arc(x, y, rr, 0, 6.283); fx.stroke();
    } else if (pl.mag <= 0) {
      fx.font = '700 18px "Big Shoulders Display","Arial Narrow",sans-serif'; fx.fillStyle = '#ffb238'; fx.fillText('RELOAD', x, y + r + 28);
    }
  }
  // red edge: a flash on damage, a slow pulse at low health
  const low = game.health <= 2 ? .18 + Math.sin(game.time * 5) * .08 : 0, v = Math.max(game.vig * .6, low);
  if (v > .01) {
    const gr = fx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .3, W / 2, H / 2, Math.max(W, H) * .72);
    gr.addColorStop(0, 'rgba(255,60,30,0)'); gr.addColorStop(1, 'rgba(255,60,30,' + v.toFixed(3) + ')');
    fx.fillStyle = gr; fx.fillRect(0, 0, W, H);
  }
}
