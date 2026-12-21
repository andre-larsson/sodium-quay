import { MusicPlayer } from '../vendor/musicbox/player.js';
import SCORE from '../music/sodium-quay.scrim?raw';
import { AU, onAudio } from './audio.js';

/* The soundtrack: music/sodium-quay.scrim, a musicbox score, played by the musicbox player in vendor/musicbox.
   The score has a cue for each state of the game (title, patrol, combat, boss, clear, over) and three layers:
   the game names the cue and the intensity (0 to 2) every frame (musicFollow), and the player changes on a
   beat or a bar.

   The music heats up at once and cools down slowly, so that it does not flicker between calm and intense
   (André found that it switched too much, 2026-12-21). The walks between two waves are 3 to 6 seconds and a
   combo ends with one missed shot, so without this the cue fell back to patrol after every wave and the
   layers dropped out at every miss.
     CALM   seconds without a raider before the fight's cue gives way to patrol. Longer than any walk between
            two waves, so within a stage patrol is the lead-in and the fight's music then stays.
     STEP   seconds the game must ask for less before the intensity falls one step: 8 bars at 144 BPM. */
const CALM = 8, STEP = 8 * 4 * 60 / 144, FADE_UP = .5, FADE_DOWN = 2.5;

let player = null, want = 'title', level = 0, forced = false;

onAudio(() => {
  try {
    player = new MusicPlayer({ context: AU.ctx, destination: AU.mus, intensity: level });
    player.load(SCORE);
    player.play(want, { intensity: level });
  } catch (e) {
    // the game plays on without music
    console.warn('music: ' + e.message);
    player = null;
  }
});

const hold = { calm: 0, low: 0, asked: { cue: 'title', n: 0 } };

/* What the game wants now, every frame: a cue and an intensity. dt is game time, so a pause stops the clocks. */
export function musicFollow(cue, n, dt) {
  hold.asked = { cue, n };
  const fight = c => c === 'combat' || c === 'boss';
  if (cue === 'patrol' && fight(want) && (hold.calm += dt) < CALM) cue = want;
  else hold.calm = 0;
  if (cue !== 'patrol' && !fight(cue)) { hold.low = 0; musicLevel(n); }   // menus and endings: at once
  else if (n >= level) { hold.low = 0; musicLevel(n); }
  else if ((hold.low += dt) >= STEP) { hold.low = 0; musicLevel(level - 1); }
  musicCue(cue);
}

function musicCue(cue) {
  if (forced || cue === want) return;
  want = cue;
  if (player) player.goto(cue);
}

function musicLevel(n) {
  if (forced || n === level) return;
  const fade = n > level ? FADE_UP : FADE_DOWN;
  level = n;
  if (player) player.setIntensity(n, { fade });
}

/* for the debug checks: what the game asked for last, and what the music was told */
export const musicHeld = () => ({ asked: hold.asked, cue: want, n: level });

/* For the debug checks: hold a cue and an intensity whatever the game does. A cue of null is silence;
   musicForce() gives the music back to the game. */
export function musicForce(cue, n = 0) {
  if (cue === undefined) { forced = false; want = null; if (player) level = player.intensity; return; }
  forced = true; if (!player) return;
  if (cue === null) player.stop(.1); else player.goto(cue, { at: 'now', via: false });
  player.setIntensity(n, { fade: .1 });
}

/* for the debug checks */
export const musicState = () => player ? player.state : null;
