import { V3 } from './three.js';

export const $ = id => document.getElementById(id);
export const rnd = (a, b) => a + Math.random() * (b - a);
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const smooth = t => t * t * (3 - 2 * t);
export const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/* seeded random numbers, so each stage is built the same way every time */
export function rng(a) {
  return () => {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const EYE = 1.65;

/* scratch vectors: never hold one across a call into another module */
export const tmpA = new V3(), tmpB = new V3();
