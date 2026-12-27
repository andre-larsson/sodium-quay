import { T } from './three.js';
import { rng } from './util.js';

/* Every texture is drawn on a canvas at load; the game ships no image files.
   The look is a mid-1990s 32-bit console: small grainy textures with no smoothing. */
function canvasTex(w, h, draw, rep) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  // blocky up close; mip levels stop the far ones from shimmering
  t.magFilter = T.NearestFilter; t.minFilter = T.NearestMipmapNearestFilter;
  if (rep) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
  return t;
}

/* per-pixel brightness noise, the same on every load */
function grain(g, w, h, amt, seed) {
  const R = rng(seed), d = g.getImageData(0, 0, w, h), a = d.data;
  for (let i = 0; i < a.length; i += 4) { const k = 1 + (R() - .5) * amt; a[i] *= k; a[i + 1] *= k; a[i + 2] *= k; }
  g.putImageData(d, 0, 0);
}

/* n small marks of a colour, each up to sw by sh pixels */
function specks(g, R, n, w, h, color, sw, sh) {
  g.fillStyle = color;
  for (let i = 0; i < n; i++) g.fillRect(R() * w | 0, R() * h | 0, 1 + (R() * sw | 0), 1 + (R() * sh | 0));
}

/* A copy of a texture that repeats rx by ry times across a face. */
const tiles = new Map();
export function tiled(tex, rx, ry) {
  const k = tex.uuid + '|' + rx + '|' + ry;
  let t = tiles.get(k);
  if (!t) { t = tex.clone(); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx, ry); t.needsUpdate = true; tiles.set(k, t); }
  return t;
}

/* corrugated container side; the material's colour tints it */
export const ribTex = canvasTex(64, 64, (g, w, h) => {
  const R = rng(11);
  g.fillStyle = '#e4e4e4'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 8; i++) {
    g.fillStyle = 'rgba(0,0,0,.32)'; g.fillRect(i * 8, 0, 3, h);
    g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(i * 8 + 3, 0, 1, h);
    g.fillStyle = 'rgba(0,0,0,.1)'; g.fillRect(i * 8 + 7, 0, 1, h);
  }
  // dirt creeping up from the bottom rail, streaks running down from the top one
  for (let i = 0; i < 30; i++) { const hh = 3 + (R() * 16 | 0); g.fillStyle = `rgba(44,26,12,${(.1 + R() * .22).toFixed(2)})`; g.fillRect(R() * w | 0, h - 3 - hh, 1 + (R() * 2 | 0), hh); }
  for (let i = 0; i < 16; i++) { g.fillStyle = `rgba(30,20,10,${(.08 + R() * .16).toFixed(2)})`; g.fillRect(R() * w | 0, 3, 1, 4 + (R() * 20 | 0)); }
  specks(g, R, 26, w, h, 'rgba(0,0,0,.2)', 2, 1); specks(g, R, 18, w, h, 'rgba(255,255,255,.2)', 2, 1);
  // a stencilled marking, too small to read
  g.fillStyle = 'rgba(255,255,255,.4)'; for (let r = 0; r < 3; r++) g.fillRect(42, 13 + r * 4, 7 + (R() * 11 | 0), 2);
  g.fillStyle = 'rgba(0,0,0,.36)'; g.fillRect(0, 0, w, 3); g.fillRect(0, h - 3, w, 3);
  grain(g, w, h, .24, 12);
}, [3, 1]);

/* tarmac and concrete; one tile covers 4 m */
export const groundTex = canvasTex(64, 64, (g, w, h) => {
  const R = rng(31);
  g.fillStyle = '#c4c4c4'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(0,0,0,${(.05 + R() * .1).toFixed(2)})`; g.fillRect(R() * w | 0, R() * h | 0, 6 + (R() * 16 | 0), 4 + (R() * 12 | 0)); }
  g.fillStyle = 'rgba(0,0,0,.13)'; for (let i = 0; i < 64; i += 16) { g.fillRect(i, 0, 1, h); g.fillRect(0, i, w, 1); }
  specks(g, R, 90, w, h, 'rgba(0,0,0,.22)', 2, 2); specks(g, R, 50, w, h, 'rgba(255,255,255,.3)', 1, 1);
  g.strokeStyle = 'rgba(0,0,0,.3)'; g.lineWidth = 1;
  g.beginPath(); g.moveTo(5, 20); g.lineTo(19, 26); g.lineTo(24, 41); g.moveTo(40, 4); g.lineTo(47, 18); g.lineTo(60, 22); g.stroke();
  grain(g, w, h, .34, 32);
});

export const glowTex = canvasTex(64, 64, (g, w, h) => {
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.25, 'rgba(255,255,255,.5)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, w, h);
});
glowTex.magFilter = T.LinearFilter; glowTex.minFilter = T.LinearFilter;

/* plank crate with a frame and a brace */
export const crateTex = canvasTex(64, 64, g => {
  const R = rng(41);
  g.fillStyle = '#f0f0f0'; g.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 64; i += 11) { g.fillStyle = 'rgba(0,0,0,.26)'; g.fillRect(0, i, 64, 1); g.fillStyle = 'rgba(0,0,0,.07)'; g.fillRect(0, i + 1, 64, 3); }
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(60,30,0,${(.06 + R() * .12).toFixed(2)})`; g.fillRect(R() * 64 | 0, R() * 64 | 0, 4 + (R() * 12 | 0), 1); }
  g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 9; g.beginPath(); g.moveTo(6, 58); g.lineTo(58, 6); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 5; g.beginPath(); g.moveTo(6, 58); g.lineTo(58, 6); g.stroke();
  g.fillStyle = 'rgba(0,0,0,.42)'; g.fillRect(0, 0, 64, 7); g.fillRect(0, 57, 64, 7); g.fillRect(0, 0, 7, 64); g.fillRect(57, 0, 7, 64);
  g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(1, 1, 62, 4); g.fillRect(1, 58, 62, 4); g.fillRect(1, 1, 4, 62); g.fillRect(58, 1, 4, 62);
  g.fillStyle = 'rgba(0,0,0,.6)'; for (const [x, y] of [[3, 3], [60, 3], [3, 60], [60, 60]]) g.fillRect(x - 1, y - 1, 2, 2);
  grain(g, 64, 64, .26, 42);
});

/* oil drum: a hazard band, hoops and rust */
export const hazTex = canvasTex(128, 64, g => {
  const R = rng(51);
  g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 64);
  g.fillStyle = '#141414'; g.fillRect(0, 22, 128, 20);
  g.fillStyle = '#fff';
  for (let i = -2; i < 12; i++) { g.beginPath(); g.moveTo(i * 16, 42); g.lineTo(i * 16 + 8, 42); g.lineTo(i * 16 + 20, 22); g.lineTo(i * 16 + 12, 22); g.fill(); }
  g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(0, 0, 128, 4); g.fillRect(0, 60, 128, 4); g.fillRect(0, 18, 128, 2); g.fillRect(0, 44, 128, 2);
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(70,30,6,${(.12 + R() * .25).toFixed(2)})`; g.fillRect(R() * 128 | 0, R() < .5 ? R() * 12 | 0 : 50 + (R() * 12 | 0), 1 + (R() * 3 | 0), 1 + (R() * 4 | 0)); }
  grain(g, 128, 64, .24, 52);
});

/* shrink-wrapped pallet load */
export const wrapTex = canvasTex(64, 64, g => {
  const R = rng(61);
  g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(0, 18, 64, 3); g.fillRect(0, 44, 64, 3); g.fillRect(20, 0, 2, 64); g.fillRect(42, 0, 2, 64);
  for (let i = 0; i < 22; i++) { g.fillStyle = `rgba(255,255,255,${(.2 + R() * .3).toFixed(2)})`; g.fillRect(R() * 64 | 0, R() * 64 | 0, 2 + (R() * 9 | 0), 1); }
  specks(g, R, 30, 64, 64, 'rgba(0,0,0,.12)', 6, 1);
  g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 58, 64, 6);
  g.strokeStyle = 'rgba(0,0,0,.3)'; g.lineWidth = 2; g.strokeRect(1, 1, 62, 62);
  grain(g, 64, 64, .2, 62);
});

/* plain worn surface: steel, guns */
export const grainTex = canvasTex(32, 32, g => {
  const R = rng(71);
  g.fillStyle = '#eee'; g.fillRect(0, 0, 32, 32);
  specks(g, R, 16, 32, 32, 'rgba(0,0,0,.2)', 5, 1); specks(g, R, 10, 32, 32, 'rgba(255,255,255,.3)', 4, 1);
  grain(g, 32, 32, .3, 72);
});

/* ---- textures for people. Each wraps around a prism: the middle of the canvas is the front. */

/* padded winter coat: quilted rows, a zip and a collar */
export const coatTex = canvasTex(64, 64, g => {
  const R = rng(81);
  g.fillStyle = '#f2f2f2'; g.fillRect(0, 0, 64, 64);
  for (let y = 9; y < 64; y += 9) { g.fillStyle = 'rgba(0,0,0,.34)'; g.fillRect(0, y, 64, 1); g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(0, y + 1, 64, 1); g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(0, y - 2, 64, 2); }
  g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, 0, 64, 5);            // collar
  g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(31, 5, 2, 59);           // zip
  g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(20, 40, 7, 1); g.fillRect(37, 40, 7, 1);   // pockets
  g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, 60, 64, 4);
  specks(g, R, 24, 64, 64, 'rgba(0,0,0,.14)', 3, 2);
  grain(g, 64, 64, .22, 82);
});

/* trouser leg with a boot at the bottom */
export const legTex = canvasTex(16, 32, g => {
  g.fillStyle = '#eee'; g.fillRect(0, 0, 16, 32);
  g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(0, 12, 16, 1); g.fillRect(7, 0, 1, 24);
  g.fillStyle = 'rgba(0,0,0,.7)'; g.fillRect(0, 25, 16, 7);
  g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(0, 25, 16, 1);
  grain(g, 16, 32, .26, 92);
});

/* a raider's head: knitted balaclava with one opening for the eyes */
export const maskTex = canvasTex(64, 32, g => {
  g.fillStyle = '#1b2024'; g.fillRect(0, 0, 64, 32);
  g.fillStyle = 'rgba(255,255,255,.07)'; for (let y = 1; y < 32; y += 3) g.fillRect(0, y, 64, 1);
  g.fillStyle = '#0c0e10'; g.fillRect(24, 9, 16, 9);
  g.fillStyle = '#d7a17c'; g.fillRect(25, 10, 14, 7);
  g.fillStyle = '#8a5a40'; g.fillRect(25, 10, 14, 2); g.fillRect(31, 12, 2, 5);
  g.fillStyle = '#f4efe6'; g.fillRect(27, 13, 3, 2); g.fillRect(34, 13, 3, 2);
  g.fillStyle = '#101010'; g.fillRect(28, 13, 1, 2); g.fillRect(35, 13, 1, 2);
  g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(28, 22, 8, 2);
  grain(g, 64, 32, .3, 102);
});

/* a dock worker's face */
export const faceTex = canvasTex(64, 32, g => {
  g.fillStyle = '#d9a37a'; g.fillRect(0, 0, 64, 32);
  g.fillStyle = '#5a4030'; g.fillRect(0, 0, 18, 32); g.fillRect(46, 0, 18, 32); g.fillRect(0, 0, 64, 5);   // hair at the back and sides
  g.fillStyle = '#b5805c'; g.fillRect(18, 10, 3, 9); g.fillRect(43, 10, 3, 9);                             // ears
  g.fillStyle = '#4a3324'; g.fillRect(25, 10, 5, 1); g.fillRect(34, 10, 5, 1);
  g.fillStyle = '#f4efe6'; g.fillRect(26, 12, 3, 2); g.fillRect(35, 12, 3, 2);
  g.fillStyle = '#20140c'; g.fillRect(27, 12, 1, 2); g.fillRect(36, 12, 1, 2);
  g.fillStyle = '#b07a58'; g.fillRect(31, 13, 2, 6); g.fillRect(30, 18, 4, 1);
  g.fillStyle = '#7a3f34'; g.fillRect(28, 23, 8, 2);
  g.fillStyle = 'rgba(70,50,40,.3)'; g.fillRect(22, 21, 20, 11);                                          // stubble
  grain(g, 64, 32, .2, 112);
});

/* high-visibility vest: lime with two reflective bands */
export const vestTex = canvasTex(64, 32, g => {
  g.fillStyle = '#c9f23a'; g.fillRect(0, 0, 64, 32);
  g.fillStyle = '#f2f6f7'; g.fillRect(0, 7, 64, 4); g.fillRect(0, 20, 64, 4);
  g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(0, 11, 64, 1); g.fillRect(0, 24, 64, 1);
  g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(31, 0, 2, 32);
  g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, 0, 64, 2);
  grain(g, 64, 32, .16, 122);
});

const shadowTex = canvasTex(32, 32, g => {
  const r = g.createRadialGradient(16, 16, 2, 16, 16, 16);
  r.addColorStop(0, 'rgba(0,0,0,.8)'); r.addColorStop(.6, 'rgba(0,0,0,.6)'); r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r; g.fillRect(0, 0, 32, 32);
});

const iconCache = {};
export function iconTex(k) {
  if (iconCache[k]) return iconCache[k];
  return iconCache[k] = canvasTex(64, 64, g => {
    g.fillStyle = '#12868d'; g.fillRect(0, 0, 64, 64);
    g.strokeStyle = '#dff7f8'; g.lineWidth = 4; g.strokeRect(4, 4, 56, 56);
    g.fillStyle = '#fff';
    if (k === 'med') { g.fillRect(26, 14, 12, 36); g.fillRect(14, 26, 36, 12); }
    else if (k === 'auto') { for (let i = 0; i < 3; i++) { g.fillRect(16 + i * 12, 24, 8, 24); g.beginPath(); g.arc(20 + i * 12, 24, 4, Math.PI, 0); g.fill(); } }
    else if (k === 'thermal') {
      // a sight ring around a hot spot
      g.fillRect(30, 9, 4, 11); g.fillRect(30, 44, 4, 11); g.fillRect(9, 30, 11, 4); g.fillRect(44, 30, 11, 4);
      g.lineWidth = 4; g.strokeStyle = '#fff'; g.beginPath(); g.arc(32, 32, 17, 0, 6.3); g.stroke();
      g.fillStyle = '#ff8a2a'; g.beginPath(); g.arc(32, 32, 9, 0, 6.3); g.fill();
      g.fillStyle = '#ffe9a8'; g.fillRect(29, 29, 6, 6);
    }
    else { g.lineWidth = 5; g.strokeStyle = '#fff'; for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(32, 50); g.lineTo(32 + i * 10, 16); g.stroke(); } }
  });
}

const signCache = {};
export function signTex(txt, fg, bg) {
  const k = txt + '|' + fg + '|' + bg;
  return signCache[k] || (signCache[k] = canvasTex(256, 96, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg;
    g.font = '900 78px "Big Shoulders Display","Arial Narrow",Impact,sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, w / 2, h / 2 + 5, w - 16);
    grain(g, w, h, .16, 132);
  }));
}

/* ---- the heat sight
   Each material has a heat from 0 (cold) to 1 (hottest). While the sight is on, materials are
   repainted in greys: cold ones dark, by their own brightness, and hot ones bright. The screen
   shader in gfx.js then turns that grey into heat-camera colours. A heat below 0 hides the material. */
const heatList = [];
let heatOn = false;
/* Stands in for a glow map in the heat sight. A material that lost its map would need another shader, and the
   view switches every frame while the sight fades out. */
const WHITE = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); WHITE.needsUpdate = true;

function toHeat(h) {
  const m = h.m;
  if (h.heat < 0) { m.visible = false; return; }
  if (h.heat > 0) {
    if (m.emissive) {
      m.color.setScalar(h.heat * .3); m.emissive.setScalar(h.heat * .8);
      if (m.emissiveMap) { h.em = m.emissiveMap; m.emissiveMap = WHITE; }
    } else m.color.setScalar(h.heat);
  } else {
    const c = m.color; m.color.setScalar(.04 + .12 * (c.r * .3 + c.g * .59 + c.b * .11));
    if (m.emissive) m.emissive.setScalar(0);
  }
}

function fromHeat(h) {
  const m = h.m;
  m.visible = true; m.color.setHex(h.c);
  if (m.emissive) m.emissive.setHex(h.e);
  if (h.em) { m.emissiveMap = h.em; h.em = null; }
}

/* Give a material a heat. mat() does this for the materials it makes. */
export function heatReg(m, heat) {
  const h = { m, heat: heat || 0, c: m.color.getHex(), e: m.emissive ? m.emissive.getHex() : 0, em: null };
  heatList.push(h);
  if (heatOn) toHeat(h);
  return m;
}

export function setHeat(on) {
  if (on === heatOn) return;
  heatOn = on;
  for (const h of heatList) (on ? toHeat : fromHeat)(h);
}

/* Materials are shared: one per colour and option set.
   o.map = texture, o.em = glow as a fraction of the colour, o.basic = unlit,
   o.fog = false to ignore fog, o.heat = how hot it looks in the heat sight (default 0, cold). */
const mats = new Map();
export function mat(color, o) {
  o = o || {};
  const k = color + '|' + (o.map ? o.map.uuid : '') + '|' + (o.em || 0) + '|' + (o.basic ? 1 : 0) + '|' + (o.fog === false ? 0 : 1) + '|' + (o.heat || 0);
  let m = mats.get(k);
  if (!m) {
    if (o.basic) m = new T.MeshBasicMaterial({ color, map: o.map || null, fog: o.fog !== false });
    else {
      m = new T.MeshLambertMaterial({ color, map: o.map || null });
      // the glow follows the texture, so dark marks stay dark
      if (o.em) { m.emissive = new T.Color(color).multiplyScalar(o.em); if (o.map) m.emissiveMap = o.map; }
    }
    heatReg(m, o.heat);
    mats.set(k, m);
  }
  return m;
}

export const UNIT = new T.BoxGeometry(1, 1, 1);
export const CYL = new T.CylinderGeometry(.5, .5, 1, 10);
export const PLANE = new T.PlaneGeometry(1, 1);
export const PROXY_MAT = new T.MeshBasicMaterial({ color: 0xff00ff });
export const GLASS = heatReg(new T.MeshBasicMaterial({ color: 0x9fdcea, transparent: true, opacity: .24, depthWrite: false }));
export const SHADOW = new T.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });

/* An n-sided prism one unit high and one unit across at its base; its top is `taper` times
   as wide. The seam of its texture is at the back. Used for the bodies and limbs of people. */
const prisms = new Map();
export function prism(n, taper) {
  const k = n + '|' + taper;
  let p = prisms.get(k);
  if (!p) { p = new T.CylinderGeometry(.5 * taper, .5, 1, n, 1, false, Math.PI); prisms.set(k, p); }
  return p;
}
