/* Checks the game's sound in a headless Chrome. It cannot tell whether anything sounds good: a person does that.

     npm run dev                                   (in another terminal)
     node tools/sound-check.mjs [URL] [--hear] [--keep DIR]

   URL is the game's page, http://localhost:5173/sodium-quay/ if left out.
   Chrome is started with its autoplay rule off, so this does not test that the first click unlocks the sound.
   It checks that the page loads without errors and the stage layouts are sound, that every voice line loads,
   that the music follows the game (title, patrol, combat, boss, clear, over), that all sound holds while the game
   is paused or its tab is hidden, that cut lines and left stages leave nothing sounding, and that every sound
   effect plays. It prints the level of each bus alone, so the mix can be set by numbers.
   --hear also records the announcer, the radio and the barks over combat music and gunfire, and has whisper.cpp
   (../whisper.cpp or $WHISPER_DIR) transcribe the recordings: the words that survive the arcade effects and the mix.
   --keep DIR saves those recordings as WAV files. */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { open } from './browser.mjs';

const args = process.argv.slice(2);
const hear = args.includes('--hear');
const keepAt = args.includes('--keep') ? args[args.indexOf('--keep') + 1] : null;
const base = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--keep') || 'http://localhost:5173/sodium-quay/';
const WHISPER = process.env.WHISPER_DIR || resolve(import.meta.dirname, '../../whisper.cpp');
const sleep = s => new Promise(r => setTimeout(r, s * 1000));
let failures = 0;
const ok = (pass, what, detail = '') => { if (!pass) failures++; console.log(`${pass ? 'ok  ' : 'FAIL'}  ${what}${detail ? ': ' + detail : ''}`); };

const page = await open(base + '?debug=1');
const run = x => page.run(x);
// a click as a person makes it: the pointer goes down, which is what starts the audio, then the click
const click = sel => run(`(el => { el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); el.click(); })(document.querySelector(${JSON.stringify(sel)}))`);
try {
  await page.until('!!window.sodiumQuay', 15);
  const layout = await run('sodiumQuay.check()');
  ok(layout.length === 0, 'stage layouts', layout.join('; '));

  // ---- start-up: the first click, on nothing in particular, starts the audio, the title music and the voices,
  // and nobody speaks: the game's name is kept for Start
  await run(`document.getElementById('title').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`);
  await page.until(`sodiumQuay.sound().clock === 'running'`);
  await page.until(`['pistol', 'auto', 'scatter'].every(w => sodiumQuay.sound().guns.includes(w))`);
  ok(true, 'all three gunshot recordings decoded');
  await page.until('sodiumQuay.sound().sounds.length === 20', 20);
  ok(true, 'all 20 harbour, weapon, footstep, impact and gunboat recordings decoded');
  await page.until(`(v => v.ready.length + v.failed.length === v.lines)(sodiumQuay.sound().voice)`, 20);
  const v = await run('sodiumQuay.sound().voice');
  let spoke = null;
  for (let i = 0; i < 15 && !spoke; i++) { const s = await run('sodiumQuay.sound().voice'); spoke = s.speaking || s.queue[0] || null; await sleep(.1); }
  ok(!spoke, 'the first click starts the sound and nobody speaks', spoke ? 'spoke ' + spoke : '');
  const pressed = () => run(`[...document.querySelectorAll('.ann[aria-pressed="true"]')].map(b => b.dataset.a).join(' ')`);
  ok((await pressed()) === 'default default', 'announcer starts on Default');
  await click('.diff[data-d="0"]'); await sleep(.3);
  ok((await run('sodiumQuay.sound().voice.speaking')) === null, 'Default: a difficulty button says nothing');
  await click('#title .ann[data-a="full"]');
  await click('.diff[data-d="0"]'); await sleep(.3);
  ok((await run('sodiumQuay.sound().voice.speaking')) === 'diff.0', 'Full: a difficulty button says its name');
  ok(v.failed.length === 0 && v.ready.length === v.lines, 'voice lines loaded', `${v.ready.length} of ${v.lines}` + (v.failed.length ? ', failed: ' + v.failed.join(' ') : ''));
  await page.until(`(m => m && m.playing && m.cue === 'title')(sodiumQuay.sound().music)`);
  ok(true, 'title music plays');

  // ---- the music follows the game
  const cue = async (want, seconds = 6) => {
    try { await page.until(`(m => m && m.cue === '${want}')(sodiumQuay.sound().music)`, seconds); ok(true, `music cue ${want}`); }
    catch { ok(false, `music cue ${want}`, 'is ' + JSON.stringify((await run('sodiumQuay.sound().music') || {}).cue)); }
  };
  // Start: the game's name, the stage, then the radio, and the game waits until they have been said
  const opening = async pg => {
    const ids = [];
    for (const t0 = Date.now(); Date.now() - t0 < 22000; await sleep(.1)) {
      const s = await pg.run('({ id: sodiumQuay.sound().voice.speaking, node: sodiumQuay.state().node })');
      if (s.id && ids[ids.length - 1] !== s.id) ids.push(s.id);
      if (s.node > 0) return { ids: ids.filter(id => !id.startsWith('diff.')).join(' '), waited: !s.id };   // a difficulty button's own line may still be ending
    }
    return { ids: ids.join(' '), waited: false };
  };
  await click('#start');
  const first = await opening(page);
  ok(first.ids === 'title stage.1 radio.s1', 'Start: the name, the stage, then the radio', first.ids);
  ok(first.waited, 'the walk starts when the opening has been said');
  await cue('combat');   // the first wave
  await run(`sodiumQuay.go(0, 1)`);
  const st = await run('sodiumQuay.state()');
  await cue(st.left > 0 ? 'combat' : 'patrol');

  // ---- pause holds the audio clock, resume lets it go
  await click('#bPause'); await sleep(.4);
  const t0 = await run('sodiumQuay.sound().time'); await sleep(.5);
  const t1 = await run('sodiumQuay.sound().time');
  ok((await run('sodiumQuay.sound().clock')) === 'suspended' && t1 === t0, 'pause holds the sound');
  await click('#resume');
  await page.until(`sodiumQuay.sound().clock === 'running'`);
  ok(true, 'resume lets it go');

  // ---- every sound effect runs
  const fx = await run(`(() => {
    const bad = [], effects = sodiumQuay.sfx;
    const variants = {
      shot: ['pistol', 'auto', 'scatter'], launch: ['rocket', 'grenade'], combo: [3],
      step: ['snow', 'concrete', 'deck'], impact: ['metal', 'wood', 'concrete', 'water']
    };
    for (const k of Object.keys(effects)) {
      try {
        if (k === 'charge') effects.charge(.3, null)();
        else if (k === 'reload') { effects.reload(.85, 'pistol'); effects.reload(1.15, 'auto'); effects.reload(1.3, 'scatter'); }
        else for (const arg of variants[k] || [null]) effects[k](arg, null);
      } catch (e) { bad.push(k + ': ' + e.message); }
    }
    return { n: Object.keys(effects).length, bad };
  })()`);
  ok(fx.bad.length === 0, 'sound effects', `${fx.n} effects` + (fx.bad.length ? ', ' + fx.bad.join('; ') : ''));
  await sleep(1.5);

  // ---- boss, clear and game over
  await run(`sodiumQuay.go(2, sodiumQuay.bossNode(2))`);
  await cue('boss', 8);
  await run(`sodiumQuay.die()`);
  await cue('over');
  ok((await run('sodiumQuay.state().mode')) === 'over', 'game over screen');
  await click('#retry');
  // the radio's last word on the gunboat is not cut off by the announcer when the stage clears
  await run(`sodiumQuay.say('radio.sunk', { cut: true })`); await sleep(.6);
  await run(`sodiumQuay.clear()`);
  const after = await run('sodiumQuay.sound().voice');
  ok(after.speaking === 'radio.sunk' && after.queue[0] === 'win', 'the radio finishes before "Port secured!"', `speaking ${after.speaking}, then ${after.queue.join(' ')}`);
  await cue('clear');
  await cue('title', 12);   // the fanfare hands over to the title music
  await click('#next');
  ok((await run('sodiumQuay.state().mode')) === 'title', 'back at the title');

  // ---- the announcer setting: "Default" leaves the name and the stage, drops the other calls, and never the radio
  const voice = () => run('sodiumQuay.sound().voice');
  await click('#title .ann[data-a="default"]');
  ok((await pressed()) === 'default default' && (await run(`localStorage.getItem('sodium-quay.announcer')`)) === 'default', 'Default: both button groups show it, and it is saved');
  await click('.diff[data-d="1"]'); await sleep(.2);
  ok((await voice()).speaking === null, 'Default: a difficulty button says nothing');
  await click('#start'); await sleep(.3);
  let av = await voice();
  ok(av.speaking === 'title' && av.queue.join(' ') === 'stage.1 radio.s1', 'Default: Start still gives the name, the stage and the radio', `${av.speaking}, then ${av.queue.join(' ')}`);
  await run(`sodiumQuay.say('reload', { ttl: 30 }); sodiumQuay.say('clear', { cut: true, ttl: 30 })`);
  av = await voice();
  ok(av.speaking === 'title' && av.queue.join(' ') === 'stage.1 radio.s1', 'Default: calls in play are dropped, and cut nothing off', `${av.speaking}, then ${av.queue.join(' ')}`);
  // dying while the opening is still being said: it stops, and the radio calls for the inspector
  await run('sodiumQuay.die()'); await sleep(.2);
  av = await voice();
  ok(av.speaking === 'radio.over' && av.queue.length === 0, 'Default: game over stops the briefing, and the radio calls', `${av.speaking}, then ${av.queue.join(' ')}`);
  await click('#retry'); await sleep(.3);
  // back to Full, a call in the queue and one being said, then Default from the pause screen
  await click('#bPause'); await click('#pause .ann[data-a="full"]');
  await run(`sodiumQuay.say('clear', { cut: true, ttl: 30 }); sodiumQuay.say('reload.1', { ttl: 30 }); sodiumQuay.say('radio.s2', { ttl: 30 })`);
  av = await voice();
  const before = `${av.speaking}, then ${av.queue.join(' ')}`;
  await click('#pause .ann[data-a="default"]');
  av = await voice();
  ok(before === 'clear, then reload.1 radio.s2' && av.speaking === 'radio.s2' && av.queue.length === 0, 'Default, set in a pause: the announcer stops and the radio goes on', `${before} -> ${av.speaking}, then ${av.queue.join(' ')}`);
  await click('#pause .ann[data-a="full"]');
  ok((await pressed()) === 'full full' && (await run(`localStorage.getItem('sodium-quay.announcer')`)) === 'full', 'Full again');
  // a call with variants says one of them, and waits in the queue once however often it is asked for
  await run(`sodiumQuay.say('clear', { cut: true, ttl: 30 }); sodiumQuay.say('holdfire', { ttl: 30 }); sodiumQuay.say('holdfire', { ttl: 30 })`);
  av = await voice();
  ok(av.speaking === 'clear' && av.queue.length === 1 && /^holdfire\.\d$/.test(av.queue[0]), 'a dock worker hit: one of its lines, queued once', `${av.speaking}, then ${av.queue.join(' ')}`);
  await run('sodiumQuay.hush()');
  await click('#quit2'); await sleep(.3);

  // ---- a click during the opening skips it, and is not a shot
  await click('#start'); await sleep(1);
  const waits = await run('sodiumQuay.state().opening');
  await click('#fx'); await sleep(.2);
  av = await voice();
  ok(waits && av.speaking === null && av.queue.length === 0 && !(await run('sodiumQuay.state().opening')) && (await run(`document.querySelectorAll('#ammo .off').length`)) === 0, 'a click skips the opening and fires no shot', `${av.speaking}, then ${av.queue.join(' ')}`);

  // ---- the next stage and a retry wait for their opening too
  await run('sodiumQuay.clear()'); await sleep(.2);
  await click('#next');
  const next = await opening(page);
  ok(next.ids === 'stage.2 radio.s2' && next.waited, 'the next stage waits for its opening', next.ids);
  await run('sodiumQuay.die()'); await sleep(.2);
  await click('#retry');
  const again = await opening(page);
  ok(again.ids === 'stage.2 radio.s2' && again.waited, 'a retry waits for its opening', again.ids);
  await run('sodiumQuay.title()'); await sleep(.3);

  // ---- a cut line takes the radio's static with it, and its caption goes at once
  await run(`sodiumQuay.say('radio.s1', { cut: true })`); await sleep(1);
  const mid = await run(`sodiumQuay.levels(.4)`);
  await run(`sodiumQuay.hush()`); await sleep(.3);
  const cut = await run(`sodiumQuay.levels(.6)`);
  ok(mid.vox.peak > -40 && cut.vox.peak < -60 && await run(`document.getElementById('radio').hidden`), 'a cut radio line is silent, static and all', `vox peak ${mid.vox.peak} dB while speaking, ${cut.vox.peak} dB after the cut`);

  // ---- the gunboat's gun does not go on winding up over a menu
  await run(`void sodiumQuay.sfx.charge(1.6, null)`); await sleep(.9);
  const wind = await run(`sodiumQuay.levels(.3)`);
  await run(`sodiumQuay.title()`); await sleep(.4);
  const still = await run(`sodiumQuay.levels(.6)`);
  ok(wind.fx.peak > -60 && still.fx.peak < -60, 'leaving a stage stops the gun winding up', `fx peak ${wind.fx.peak} dB while winding, ${still.fx.peak} dB at the title`);

  // ---- a hidden tab holds the sound; the title comes back by itself, a game stays paused
  const hide = h => run(`Object.defineProperty(document, 'hidden', { configurable: true, get: () => ${h} }); document.dispatchEvent(new Event('visibilitychange'))`);
  await hide(true); await sleep(.3);
  const hidden = await run('sodiumQuay.sound().clock');
  await hide(false); await sleep(.3);
  ok(hidden === 'suspended' && (await run('sodiumQuay.sound().clock')) === 'running', 'a hidden tab holds the title music, and it comes back');
  await click('#start'); await sleep(.3); await hide(true); await sleep(.3); await hide(false); await sleep(.3);
  ok((await run('sodiumQuay.sound().clock')) === 'suspended' && !(await run(`document.getElementById('pause').hidden`)), 'a game hidden in a tab comes back paused and silent');
  await click('#quit2'); await sleep(.3);
  ok((await run('sodiumQuay.sound().clock')) === 'running' && (await run('sodiumQuay.state().mode')) === 'title', 'quitting from pause starts the sound again');

  // ---- an audition clip plays through a speaker's effects (the clips are not in git: tools/talk.py --audition makes them)
  for (const [name, who] of [['announcer.adam', 'announcer'], ['radio.kore', 'radio']]) {
    const played = await run(`sodiumQuay.audition('${name}', '${who}').catch(() => 'none')`);
    if (played === 'none') console.log(`skip  audition ${name}: no talk/audition/${name}.mp3`);
    else { await sleep(.3); ok(played === true && (await run('sodiumQuay.sound().voice.speaking')) === '~audition', `audition ${name} as ${who}`); }
  }
  await run('sodiumQuay.hush()');

  // The title has no stage sound. Audition each bed there, including a quick succession of restarts.
  for (const kind of ['yard', 'shed', 'pier']) {
    await run(`for (let i = 0; i < 4; i++) sodiumQuay.ambience('${kind}')`);
    await sleep(.6);
    const bed = (await run('sodiumQuay.levels(.7)')).ambience;
    ok(bed.rms > -50 && bed.rms < -23, kind + ' ambience after restarts', bed.rms + ' dB');
    if (kind === 'shed') {
      await run("sodiumQuay.ambienceCue('blackout')");
      await sleep(3);
      const dark = (await run('sodiumQuay.levels(.7)')).ambience;
      ok(dark.rms < bed.rms - 5 && dark.rms > -65, 'fans coast down to outside wind', dark.rms + ' dB');
    }
    if (kind === 'pier') {
      await run("sodiumQuay.say('radio.s1', {cut: true})");
      await sleep(.2);
      const radio = (await run('sodiumQuay.levels(.6)')).ambience;
      ok(radio.rms < bed.rms - 4, 'radio dips the pier ambience', radio.rms + ' dB');
      await run('sodiumQuay.hush()');
    }
    await run('sodiumQuay.title()'); await sleep(.4);
    ok((await run('sodiumQuay.levels(.3)')).ambience.peak < -90, kind + ' ambience stops at title');
  }

  // ---- levels, each bus alone
  const lv = async (what, seconds, setup) => { if (setup) await run(setup); const l = await run(`sodiumQuay.levels(${seconds})`); console.log(`      ${what.padEnd(34)} ` + Object.entries(l).map(([k, x]) => `${k} ${String(x.rms).padStart(6)} rms ${String(x.peak).padStart(6)} peak`).join('   ')); return l; };
  console.log('levels (dB full scale; fx, vox and music are before the master gain, master is at the limiter):');
  // from here the game stays on the title screen, and the check holds the music where it wants it
  const music = async (cue, n) => { await run(`sodiumQuay.music(${JSON.stringify(cue)}, ${n})`); await sleep(1.5); };
  await run(`sodiumQuay.hush()`);
  await music('title', 0); await lv('title music', 5);
  await music('patrol', 0); await lv('patrol music, intensity 0', 5);
  await music('combat', 0); await lv('combat music, intensity 0', 6);
  await music('combat', 1); await lv('combat music, intensity 1', 6);
  await music('combat', 2); await lv('combat music, intensity 2', 6);
  await music('boss', 2); await lv('boss music, intensity 2', 6);
  await music('combat', 2);
  const shots = (w, every) => `window.__iv = setInterval(() => sodiumQuay.sfx.shot('${w}'), ${every})`;
  await lv('pistol, 4 shots a second', 3, shots('pistol', 250)); await run('clearInterval(window.__iv)');
  await lv('carbine, held', 3, shots('auto', 95)); await run('clearInterval(window.__iv)');
  await lv('explosion', 2, `sodiumQuay.sfx.boom(null)`);
  await lv('announcer: stage.1', 5, `sodiumQuay.say('stage.1', { cut: true })`);
  await lv('radio: radio.s1', 7, `sodiumQuay.say('radio.s1', { cut: true })`);
  await run('sodiumQuay.hush()');   // the radio line may still be on the air
  await lv('raider bark: raid.see.2', 2.2, `sodiumQuay.bark('raid.see.2')`);
  await lv('worker bark: w2.see.2', 2.5, `sodiumQuay.bark('w2.see.2')`);

  // ---- can the words be made out, after the effects and in the mix?
  if (hear) {
    const cli = join(WHISPER, 'build/bin/whisper-cli'), model = join(WHISPER, 'models/ggml-base.en.bin');
    if (!existsSync(cli) || !existsSync(model)) ok(false, '--hear', `needs whisper.cpp at ${WHISPER}`);
    else {
      const dir = keepAt ? (mkdirSync(keepAt, { recursive: true }), keepAt) : mkdtempSync(join(tmpdir(), 'sodium-quay-hear-'));
      const lines = await run('Object.fromEntries(Object.entries(sodiumQuay.lines).map(([k, l]) => [k, l]))');
      const same = { quay: 'key', pier: 'peer', sight: 'site', side: 'site', berth: 'birth', c: 'sea', see: 'sea', ours: 'hours', motorslup: 'motorsloop', sloup: 'sloop', "it's": 'its', breakwater: 'brakewater', 1: 'one', 2: 'two', 3: 'three', 7: 'seven' };
      const norm = s => s.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter(Boolean).map(w => same[w] || (/^(kw|qu|qw)[aeiy]+$/.test(w) ? 'key' : w)).join('');   // "kway", however whisper spells it; which way Quay is said is checked on the clean takes, by tools/talk_drama.py
      const wav = (rec, file) => {
        const pcm = Buffer.from(rec.pcm, 'base64'), h = Buffer.alloc(44);
        h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
        h.writeUInt32LE(rec.rate, 24); h.writeUInt32LE(rec.rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
        writeFileSync(file, Buffer.concat([h, pcm]));
      };
      const heardIn = file => {
        const f16 = file.replace(/\.wav$/, '.16k.wav');
        spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', file, '-ar', '16000', '-ac', '1', f16]);
        return spawnSync(cli, ['-m', model, '-f', f16, '-nt', '-np']).stdout.toString().replace(/\s+/g, ' ').trim();
      };
      // each condition: the line alone through its effects, then over combat music at full intensity and held carbine fire
      const ids = ['title', 'stage.1', 'reload.1', 'med', 'heat', 'warning', 'holdfire.2', 'combo.4.1', 'combo.5.2', 'clear', 'over', 'radio.s1', 'radio.boss', 'raid.see.2', 'raid.nade', 'heavy.see.1', 'w1.see.1', 'w2.see.2'];
      for (const mix of [false, true]) {
        let heardRight = 0;
        if (mix) { await music('combat', 2); await run(shots('auto', 95)); } else await music(null, 0);
        for (const id of ids) {
          const who = lines[id].who, main = who === 'announcer' || who === 'announcer2' || who === 'radio';
          const secs = .3 + await run(`sodiumQuay.seconds('${id}')`) + 1.3;   // the lead, the line, its echo
          await page.until('!sodiumQuay.sound().voice.speaking', 12);   // the line before has ended
          const rec = run(`sodiumQuay.record(${secs.toFixed(1)})`);
          await sleep(.3);
          await run(main ? `sodiumQuay.say('${id}', { cut: true })` : `sodiumQuay.bark('${id}')`);
          const file = join(dir, `${mix ? 'mix' : 'alone'}.${id}.wav`);
          wav(await rec, file);
          const heard = heardIn(file), right = norm(heard).includes(norm(lines[id].text));
          if (right) heardRight++;
          console.log(`      ${mix ? 'in the mix' : 'alone     '}  ${id.padEnd(12)} ${right ? 'heard' : 'NOT HEARD'}: wrote "${lines[id].text}", whisper heard "${heard}"`);
        }
        if (mix) await run('clearInterval(window.__iv)');
        // alone, the effects must leave the words whole; in the mix this is a measure, not a pass mark
        if (mix) console.log(`      in the mix: ${heardRight} of ${ids.length} lines heard word for word over full-intensity music and held fire`);
        // whisper's small model is harder of hearing than a person. With the Drama 3 voices it misses a few short calls
        // ("Warning!" is "Morning!" to it in every take), so this fails until they are clearer or a person has judged them:
        // tools/voice-check.mjs lists every line.
        else ok(heardRight >= ids.length - 2, 'voices through their effects', `${heardRight} of ${ids.length} heard word for word`);
      }
      if (keepAt) console.log('      recordings kept in ' + resolve(dir));
    }
  }

  // ---- Start as the very first thing pressed: the same opening, with the clips still loading when it is asked for
  const fresh = await open(base + '?debug=1');
  try {
    await fresh.until('!!window.sodiumQuay', 15);
    await fresh.run(`(el => { el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); el.click(); })(document.getElementById('start'))`);
    const got = await opening(fresh);
    ok(got.ids === 'title stage.1 radio.s1' && got.waited && fresh.errors.length === 0, 'Start as the first click: the name, the stage, then the radio', got.ids + (fresh.errors.length ? ' | ' + fresh.errors[0] : ''));
    // the announcer setting is still there after the page is loaded again
    await fresh.run(`document.querySelector('#title .ann[data-a="full"]').click(); document.getElementById('bMute').click(); location.reload()`);
    await sleep(1); await fresh.until('!!window.sodiumQuay && document.readyState === "complete"', 15);
    ok(await fresh.run(`sodiumQuay.sound().muted && document.getElementById('bMute').textContent.startsWith('Sound off')`), 'mute survives a reload before audio starts');
    const kept = await fresh.run(`[...document.querySelectorAll('.ann[aria-pressed="true"]')].map(b => b.dataset.a).join(' ')`);
    ok(kept === 'full full', 'the announcer setting survives a reload', kept);
  } finally { await fresh.close(); }

  ok(page.errors.length === 0, 'no errors in the console', page.errors.slice(0, 5).join(' | '));
} catch (e) {
  ok(false, 'the check itself', e.message + (page.errors.length ? ' | console: ' + page.errors.slice(0, 5).join(' | ') : ''));
} finally {
  await page.close();
}
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
