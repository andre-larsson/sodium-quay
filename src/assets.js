import { T } from './three.js';

/* Every texture is drawn on a canvas at load; the game ships no image files. */
function canvasTex(w, h, draw, rep) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  if (rep) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
  return t;
}

export const ribTex = canvasTex(64, 64, (g, w, h) => {
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 8; i++) { g.fillStyle = 'rgba(0,0,0,.24)'; g.fillRect(i * 8, 0, 3, h); g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(i * 8 + 3, 0, 1, h); }
  g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, 0, w, 3); g.fillRect(0, h - 3, w, 3);
}, [3, 1]);

export const glowTex = canvasTex(64, 64, (g, w, h) => {
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.25, 'rgba(255,255,255,.5)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, w, h);
});

export const crateTex = canvasTex(64, 64, g => {
  g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = 'rgba(0,0,0,.16)'; for (let i = 0; i < 64; i += 16) g.fillRect(i, 0, 2, 64);
  g.strokeStyle = 'rgba(0,0,0,.42)'; g.lineWidth = 6; g.strokeRect(3, 3, 58, 58);
  g.beginPath(); g.moveTo(6, 6); g.lineTo(58, 58); g.stroke();
});

export const hazTex = canvasTex(128, 64, g => {
  g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 64);
  g.fillStyle = '#141414'; g.fillRect(0, 22, 128, 20);
  g.fillStyle = '#fff';
  for (let i = -2; i < 12; i++) { g.beginPath(); g.moveTo(i * 16, 42); g.lineTo(i * 16 + 8, 42); g.lineTo(i * 16 + 20, 22); g.lineTo(i * 16 + 12, 22); g.fill(); }
  g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(0, 0, 128, 4); g.fillRect(0, 60, 128, 4);
});

export const wrapTex = canvasTex(64, 64, g => {
  g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(0, 18, 64, 3); g.fillRect(0, 44, 64, 3); g.fillRect(20, 0, 2, 64); g.fillRect(42, 0, 2, 64);
  g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 58, 64, 6);
  g.strokeStyle = 'rgba(0,0,0,.3)'; g.lineWidth = 2; g.strokeRect(1, 1, 62, 62);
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
    else { g.lineWidth = 5; g.strokeStyle = '#fff'; for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(32, 50); g.lineTo(32 + i * 10, 16); g.stroke(); } }
  });
}

export function signTex(txt, fg, bg) {
  return canvasTex(256, 96, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg;
    g.font = '900 78px "Big Shoulders Display","Arial Narrow",Impact,sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, w / 2, h / 2 + 5, w - 16);
  });
}

/* Materials are shared: one per colour and option set.
   o.em = glow as a fraction of the colour, o.basic = unlit, o.fog = false to ignore fog. */
const mats = new Map();
export function mat(color, o) {
  o = o || {};
  const k = color + '|' + (o.map ? o.map.uuid : '') + '|' + (o.em || 0) + '|' + (o.basic ? 1 : 0) + '|' + (o.fog === false ? 0 : 1);
  let m = mats.get(k);
  if (!m) {
    if (o.basic) m = new T.MeshBasicMaterial({ color, map: o.map || null, fog: o.fog !== false });
    else { m = new T.MeshLambertMaterial({ color, map: o.map || null }); if (o.em) m.emissive = new T.Color(color).multiplyScalar(o.em); }
    mats.set(k, m);
  }
  return m;
}

export const UNIT = new T.BoxGeometry(1, 1, 1);
export const CYL = new T.CylinderGeometry(.5, .5, 1, 12);
export const PLANE = new T.PlaneGeometry(1, 1);
export const PROXY_MAT = new T.MeshBasicMaterial({ color: 0xff00ff });
export const GLASS = new T.MeshBasicMaterial({ color: 0x9fdcea, transparent: true, opacity: .24, depthWrite: false });
