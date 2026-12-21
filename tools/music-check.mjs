/* How restless is the music? A bot plays the game in a headless Chrome and counts how often the cue and the
   intensity change: what the game asks for every frame (as the music followed it before 2026-12-21), and what
   the music is told now that it cools down slowly (musicFollow in src/music.js).

     npm run dev                           in another terminal
     node tools/music-check.mjs [URL] [--seconds N] [--aim P]

   The bot shoots at a target about three times a second and hits with probability P (0.8 if left out), so its
   combo builds and breaks as a player's does. It reloads, retries when it dies and goes on to the next stage.
   It is a stand-in for a player, to compare the two side by side, not a measure of how the music feels. */
import { open } from './browser.mjs';

const args = process.argv.slice(2);
const num = (flag, d) => args.includes(flag) ? +args[args.indexOf(flag) + 1] : d;
const seconds = num('--seconds', 150), aim = num('--aim', .8);
const base = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--')) || 'http://localhost:5173/sodium-quay/';

const page = await open(base + '?debug=1');
try {
  await page.until('!!window.sodiumQuay');
  const r = await page.run(`new Promise(done => {
    const c = document.getElementById('fx'), press = (el, type, o) => el.dispatchEvent(new PointerEvent(type, Object.assign({ bubbles: true, button: 0 }, o)));
    const click = id => { const el = document.getElementById(id); press(el, 'pointerdown'); el.click(); };
    const S = { play: 0, asked: { cue: 0, n: 0, at: [0, 0, 0], cues: {} }, held: { cue: 0, n: 0, at: [0, 0, 0], cues: {} }, shots: 0, deaths: 0, stages: 0, frames: 0 };
    let last = null, shots = 0, t = performance.now();
    const raf = () => { S.frames++; requestAnimationFrame(raf); }; raf();
    click('start');
    const bot = setInterval(() => {
      const st = sodiumQuay.state();
      if (st.mode === 'over') { S.deaths++; click('retry'); return; }
      if (st.mode === 'tally') { S.stages++; click(document.getElementById('next').offsetParent ? 'next' : 'quit2'); return; }
      if (st.mode === 'title') { click('start'); return; }
      const ts = sodiumQuay.targets(), r = c.getBoundingClientRect();
      if (!ts.length) return;
      if (++shots % 6 === 0) { dispatchEvent(new KeyboardEvent('keydown', { key: 'r' })); return; }
      const hit = Math.random() < ${aim}, p = hit ? ts[Math.random() * ts.length | 0] : { x: 12, y: 12 };
      press(c, 'pointerdown', { clientX: r.left + p.x, clientY: r.top + p.y }); dispatchEvent(new PointerEvent('pointerup'));
      S.shots++;
    }, 330);
    const watch = setInterval(() => {
      const now = performance.now(), dt = (now - t) / 1000; t = now;
      if (sodiumQuay.state().mode !== 'play') { last = null; return; }
      const h = sodiumQuay.sound().held, cur = { asked: h.asked, held: { cue: h.cue, n: h.n } };
      S.play += dt;
      for (const k of ['asked', 'held']) {
        S[k].at[cur[k].n] += dt; S[k].cues[cur[k].cue] = (S[k].cues[cur[k].cue] || 0) + dt;
        if (last) { if (last[k].cue !== cur[k].cue) S[k].cue++; if (last[k].n !== cur[k].n) S[k].n++; }
      }
      last = cur;
    }, 50);
    setTimeout(() => { clearInterval(bot); clearInterval(watch); sodiumQuay.title(); done(S); }, ${seconds * 1000});
  })`);
  const min = r.play / 60, pct = (x, of) => Math.round(100 * x / of) + '%';
  console.log(`${r.play.toFixed(0)} s of play in ${seconds} s (${(r.frames / seconds).toFixed(0)} frames a second), ${r.shots} shots at ${aim} aim, ${r.deaths} deaths, ${r.stages} stages cleared`);
  for (const [k, name] of [['asked', 'as the game asks (before)'], ['held', 'as the music follows (now) ']]) {
    const s = r[k];
    console.log(`${name}: cue changes ${(s.cue / min).toFixed(1)} a minute, intensity changes ${(s.n / min).toFixed(1)} a minute; ` +
      `time at intensity 0/1/2: ${s.at.map(x => pct(x, r.play)).join(' / ')}; cues: ${Object.entries(s.cues).map(([c, x]) => c + ' ' + pct(x, r.play)).join(', ')}`);
  }
  // the music must be steadier than the game's wishes: this is what musicFollow is for
  const steady = r.held.cue <= r.asked.cue / 2 && r.held.n <= r.asked.n;
  console.log(steady ? 'ok    the music changes less often than the game asks' : 'FAIL  the music changes as often as the game asks');
  if (!steady) process.exitCode = 1;
  if (page.errors.length) { console.log('console errors:\n  ' + page.errors.join('\n  ')); process.exitCode = 1; }
} finally { await page.close(); }
