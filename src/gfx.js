import { T } from './three.js';
import { $, clamp } from './util.js';

export const wrap = $('game'), glc = $('gl'), fxc = $('fx'), fx = fxc.getContext('2d');

export function fail(msg) {
  const f = $('fail'); f.textContent = msg; f.hidden = false; $('start').disabled = true;
}

export let renderer = null;
try {
  renderer = new T.WebGLRenderer({ canvas: glc, antialias: true });
  renderer.outputColorSpace = T.LinearSRGBColorSpace;
} catch {
  fail('This browser could not start WebGL, which the game needs.');
}

/* three.js light units: values in this game are written in the older scale, times pi */
export const LIGHT_K = Math.PI;

export const scene = new T.Scene();
scene.background = new T.Color(0x0d2029);
scene.fog = new T.FogExp2(0x0d2029, 0.012);
export const camera = new T.PerspectiveCamera(60, 1, 0.1, 280);
export const hemi = new T.HemisphereLight(0x8fb4cc, 0x1b2a30, 0.95 * LIGHT_K); scene.add(hemi);
export const moon = new T.DirectionalLight(0xbcd8ff, 0.55 * LIGHT_K); moon.position.set(-30, 60, 20); scene.add(moon);
export const flash = new T.PointLight(0xffc878, 0, 34, 2); scene.add(flash);

export const view = { W: 1, H: 1, DPR: 1 };
export function resize() {
  view.W = wrap.clientWidth || 1; view.H = wrap.clientHeight || 1;
  view.DPR = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(view.DPR); renderer.setSize(view.W, view.H, false);
  camera.aspect = view.W / view.H;
  // keep roughly the same horizontal view on every screen shape
  camera.fov = clamp(2 * Math.atan(Math.tan(46 * Math.PI / 180) / camera.aspect) * 180 / Math.PI, 56, 100);
  camera.updateProjectionMatrix();
  fxc.width = Math.round(view.W * view.DPR); fxc.height = Math.round(view.H * view.DPR);
  fx.setTransform(view.DPR, 0, 0, view.DPR, 0, 0);
}
