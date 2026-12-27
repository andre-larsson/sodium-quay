import { T } from './three.js';
import { $, clamp } from './util.js';
import { setHeat } from './assets.js';

export const wrap = $('game'), glc = $('gl'), fxc = $('fx'), fx = fxc.getContext('2d');

export function fail(msg) {
  const f = $('fail'); f.textContent = msg; f.hidden = false; $('start').disabled = true;
}

export let renderer = null;
try {
  renderer = new T.WebGLRenderer({ canvas: glc, antialias: false });
  renderer.outputColorSpace = T.LinearSRGBColorSpace;
} catch {
  fail('This browser could not start WebGL, which the game needs.');
}

/* three.js light units: values in this game are written in the older scale, times pi */
export const LIGHT_K = Math.PI;

export const scene = new T.Scene();
scene.background = new T.Color(0x0d2029);
scene.fog = new T.FogExp2(0x0d2029, 0.022);
export const camera = new T.PerspectiveCamera(60, 1, 0.1, 280);
export const hemi = new T.HemisphereLight(0x8fb4cc, 0x1b2a30, 0.95 * LIGHT_K); scene.add(hemi);
export const moon = new T.DirectionalLight(0xbcd8ff, 0.55 * LIGHT_K); moon.position.set(-30, 60, 20); scene.add(moon);
export const flash = new T.PointLight(0xffc878, 0, 34, 2); scene.add(flash);

/* ---- the low-resolution screen
   The 3D view is drawn about LINES pixels high into a texture, then copied to the canvas with
   every pixel a sharp square. The copy also dithers the colours down to 15 bits, and paints the
   heat sight: there, the scene arrives in greys (see assets.js) and becomes heat-camera colours.
   While the heat sight fades out, the scene is drawn twice, as each view sees it, and the copy blends the two. */
const LINES = 240;
/* The title's sign shows the view in a window, a wide strip: fewer lines there. */
const WIN_LINES = 88;
const target = () => new T.WebGLRenderTarget(4, 4, { minFilter: T.NearestFilter, magFilter: T.NearestFilter });
const low = target(), hot = target();
const post = new T.ShaderMaterial({
  depthTest: false, depthWrite: false,
  uniforms: {
    tMap: { value: low.texture }, tHeat: { value: hot.texture }, uRes: { value: new T.Vector2(4, 4) }, uCrop: { value: new T.Vector2(1, 1) },
    uHeat: { value: 0 }, uNoise: { value: 0 }, uTime: { value: 0 }
  },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `
    uniform sampler2D tMap, tHeat; uniform vec2 uRes, uCrop; uniform float uHeat, uNoise, uTime;
    varying vec2 vUv;
    float b2(vec2 a) { a = floor(a); return fract(a.x / 2. + a.y * a.y * .75); }
    float bayer(vec2 a) { return b2(.5 * a) * .25 + b2(a); }
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    vec3 ramp(float t) {
      vec3 a = vec3(.05, .02, .24), b = vec3(.27, .06, .62), c = vec3(.70, .12, .58), d = vec3(1., .40, .08), e = vec3(1., .84, .24), f = vec3(1., 1., .92);
      if (t < .10) return mix(a, b, t / .10);
      if (t < .30) return mix(b, c, (t - .10) / .20);
      if (t < .52) return mix(c, d, (t - .30) / .22);
      if (t < .78) return mix(d, e, (t - .52) / .26);
      return mix(e, f, clamp((t - .78) / .22, 0., 1.));
    }
    void main() {
      vec2 p = floor(vUv * uCrop * uRes);
      vec3 c = texture2D(tMap, (p + .5) / uRes).rgb;
      if (uHeat > 0.) {
        float l = dot(texture2D(tHeat, (p + .5) / uRes).rgb, vec3(.30, .59, .11));
        l += (hash(p + fract(uTime) * 61.) - .5) * (.035 + uNoise * .6);
        l *= 1. - .07 * mod(p.y, 2.);
        c = mix(c, ramp(clamp(l, 0., 1.)), uHeat);
      }
      c = floor(c * 31. + bayer(p)) / 31.;
      gl_FragColor = vec4(c, 1.);
    }`
});
const postScene = new T.Scene(), postCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const quad = new T.Mesh(new T.PlaneGeometry(2, 2), post); quad.frustumCulled = false; postScene.add(quad);

/* Draw one frame. heat: how much of the heat sight shows, 0 (none) to 1 (all). noise (0..1) adds static to it. */
export function render(time, heat, noise) {
  post.uniforms.uTime.value = time % 64; post.uniforms.uHeat.value = heat; post.uniforms.uNoise.value = noise || 0;
  if (win.w < 2 || win.h < 2) { renderer.setRenderTarget(null); renderer.clear(); return; }   // the window is hidden
  if (heat > 0) { heatView(true); renderer.setRenderTarget(hot); renderer.render(scene, camera); }
  if (heat < 1) { heatView(false); renderer.setRenderTarget(low); renderer.render(scene, camera); }
  renderer.setRenderTarget(null); renderer.render(postScene, postCam);
}

/* Make the scene look as the heat sight sees it, or as normal. render() does this for each view it draws.
   Stages set the sky and fog, so switch it off before loading one. */
let heatSave = null;
export function heatView(on) {
  if (on === !!heatSave) return;
  setHeat(on);
  if (on) {
    // a heat camera sees further through the fog
    heatSave = { c: scene.fog.color.getHex(), d: scene.fog.density };
    scene.fog.color.setHex(0x0a0a0a); scene.background.setHex(0x0a0a0a); scene.fog.density *= .5;
  } else {
    scene.fog.color.setHex(heatSave.c); scene.background.setHex(heatSave.c); scene.fog.density = heatSave.d; heatSave = null;
  }
}

/* K = screen pixels per low-resolution pixel */
export const view = { W: 1, H: 1, DPR: 1, K: 1 };

/* The part of the screen the 3D view is drawn in, in CSS pixels: all of it, or the box of the element given to
   viewWindow. The title's sign covers the rest of the canvas. */
const win = { x: 0, y: 0, w: 1, h: 1 };
let winEl = null;
const winWatch = new ResizeObserver(() => resize());
export function viewWindow(el) {
  if (el === winEl) return;
  if (winEl) winWatch.unobserve(winEl);
  winEl = el; if (el) winWatch.observe(el);
  resize();
}

export function resize() {
  view.W = wrap.clientWidth || 1; view.H = wrap.clientHeight || 1;
  view.DPR = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(view.DPR); renderer.setSize(view.W, view.H, false);
  const r = winEl && winEl.getBoundingClientRect(), o = r && wrap.getBoundingClientRect();
  win.x = r ? r.left - o.left : 0; win.y = r ? r.top - o.top : 0; win.w = r ? r.width : view.W; win.h = r ? r.height : view.H;
  renderer.setViewport(win.x, view.H - win.y - win.h, win.w, win.h);
  // each low-resolution pixel covers a whole number of screen pixels, so they all look the same size
  const cw = Math.max(1, Math.round(win.w * view.DPR)), ch = Math.max(1, Math.round(win.h * view.DPR));
  const k = Math.max(1, Math.round(ch / (winEl ? WIN_LINES : LINES))), lw = Math.ceil(cw / k), lh = Math.ceil(ch / k);
  view.K = k; low.setSize(lw, lh); hot.setSize(lw, lh); post.uniforms.uRes.value.set(lw, lh); post.uniforms.uCrop.value.set(cw / (lw * k), ch / (lh * k));
  camera.aspect = cw / ch;
  // keep roughly the same horizontal view on every screen shape, and in the window whatever its shape
  camera.fov = clamp(2 * Math.atan(Math.tan(46 * Math.PI / 180) / camera.aspect) * 180 / Math.PI, winEl ? 9 : 56, winEl ? 50 : 100);
  camera.updateProjectionMatrix();
  fxc.width = Math.round(view.W * view.DPR); fxc.height = Math.round(view.H * view.DPR);
  fx.setTransform(view.DPR, 0, 0, view.DPR, 0, 0);
}
