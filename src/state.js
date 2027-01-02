import { V3 } from './three.js';

export const DIFF = [
  { n: 'Deckhand', aim: 1.4, hp: 8, boss: 105 },
  { n: 'Inspector', aim: 1, hp: 6, boss: 160 },
  { n: 'Harbor master', aim: .72, hp: 5, boss: 195 }
];

export const WEAP = {
  pistol: { name: 'P9 sidearm', mag: 12, reserve: Infinity, cool: .13, reload: .85, pellets: 1, spread: 0, auto: false },
  auto: { name: 'KR-7 carbine', mag: 30, reserve: 60, cool: .095, reload: 1.15, pellets: 1, spread: 9, auto: true },
  scatter: { name: 'Deck sweeper', mag: 6, reserve: 18, cool: .5, reload: 1.3, pellets: 7, spread: 36, auto: false }
};

/* seconds a heat sight lasts, and how many of them, at the end, it takes to fade to the normal view */
export const HEAT_TIME = 12, HEAT_FADE = 1.5;

/* active reload window as a fraction of the weapon's normal reload time */
export const ACTIVE_MIN = .55, ACTIVE_MAX = .75;

const DIFF_KEY = 'sodium-quay.diff';
function savedDiff() {
  try {
    const raw = localStorage.getItem(DIFF_KEY);
    if (raw === null || !/^\d+$/.test(raw)) return 1;
    const d = Number(raw);
    return d >= 0 && d < DIFF.length ? d : 1;
  } catch { return 1; }
}

export const newStats = () => ({ shots: 0, hits: 0, kills: 0, heads: 0, safe: 0, workersHit: 0, dmg: 0 });

/* mode: 'title' | 'play' | 'tally' | 'over'; run: when the run started, its id in scores.js;
   opening: the lines a stage waits for before the walk starts, or null (rail.js) */
export const game = {
  mode: 'title', run: 0, stage: 0, score: 0, score0: 0, combo: 0, health: 6, maxHealth: 6, diff: savedDiff(), aimK: 1,
  shake: 0, vig: 0, invuln: 0, heat: 0, paused: false, bossDead: false, opening: null, best: 0, time: 0, hudDirty: true, stats: newStats()
};

export function setDifficulty(d) {
  const n = Number(d);
  if (!Number.isInteger(n) || n < 0 || n >= DIFF.length) return;
  game.diff = n;
  try { localStorage.setItem(DIFF_KEY, String(n)); } catch { /* ignore */ }
}

export const pl = {
  weapon: 'pistol', mag: 12, reserve: 0, cool: 0, reload: 0, reloadDur: 1, reloading: false, reloadTry: false, reloadFlash: 0,
  held: false, kick: 0, mx: 0, my: 0, seen: false, touch: false
};

/* the loaded stage: G is its scene group, solids block bullets, ents are everything that updates or can be hit */
export const world = { G: null, solids: [], ents: [], hitList: [], hitDirty: true, glows: [] };

/* things drawn on the 2D overlay */
export const overlay = { tracers: [], popups: [], marks: [] };

/* the camera walk; see rail.js */
export const rail = {
  nodes: [], footing: 'snow', i: 0, phase: 'idle', t: 0, dur: 1, hold: 0, walk: 0, wave: null,
  fp: new V3(), fl: new V3(), tp: new V3(), tl: new V3(), pos: new V3(), look: new V3()
};

/* set by flow.js, so combat and rail code can end a stage without importing it */
export const hooks = { gameOver() {}, stageClear() {} };

export const mult = () => 1 + Math.min(4, Math.floor(game.combo / 4));
