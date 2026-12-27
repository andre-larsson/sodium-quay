/* Every spoken line through its speaker's arcade effects, alone: how loud it comes out, and whether whisper.cpp's
   small model still hears the words. For tuning PROFILE in src/voice.js, and for comparing the two sets of clips.

     npm run dev                                in another terminal
     node tools/voice-check.mjs [URL] [--voices kokoro] [--only announcer] [--keep DIR]

   Needs whisper.cpp at ../whisper.cpp or $WHISPER_DIR, and ffmpeg. The small model is harder of hearing than a
   person: a miss is a line to listen to, not a verdict. It cannot tell whether a voice sounds good. */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { open } from './browser.mjs';

const args = process.argv.slice(2);
const opt = f => args.includes(f) ? args[args.indexOf(f) + 1] : null;
const base = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--')) || 'http://localhost:5173/sodium-quay/';
const WHISPER = process.env.WHISPER_DIR || resolve(import.meta.dirname, '../../whisper.cpp');
const cli = join(WHISPER, 'build/bin/whisper-cli'), model = join(WHISPER, 'models/ggml-base.en.bin');
if (!existsSync(cli) || !existsSync(model)) { console.error(`needs whisper.cpp at ${WHISPER}`); process.exit(1); }
const dir = opt('--keep') ? (mkdirSync(opt('--keep'), { recursive: true }), opt('--keep')) : mkdtempSync(join(tmpdir(), 'sodium-quay-voices-'));
const sleep = s => new Promise(r => setTimeout(r, s * 1000));
// words that sound the same; "kway" however whisper spells it
const same = { pier: 'peer', sight: 'site', berth: 'birth', c: 'sea', see: 'sea', ours: 'hours', motorslup: 'motorsloop', sloup: 'sloop', "it's": 'its', breakwater: 'brakewater', 1: 'one', 2: 'two', 3: 'three', 7: 'seven' };
const norm = s => s.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter(Boolean).map(w => same[w] || (/^(kw|qu|qw)[aeiy]+$/.test(w) ? 'key' : w === 'quay' ? 'key' : w)).join('');

const page = await open(base + '?debug=1' + (opt('--voices') ? '&voices=' + opt('--voices') : ''));
try {
  await page.until('!!window.sodiumQuay');
  await page.run(`document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`);
  await page.run(`document.querySelector('#title .ann[data-a="full"]').click()`);
  await page.until('sodiumQuay.sound().voice.ready.length + sodiumQuay.sound().voice.failed.length >= sodiumQuay.sound().voice.lines', 20);
  await page.run('sodiumQuay.music(null, 0)');
  const lines = await page.run('Object.fromEntries(Object.entries(sodiumQuay.lines).filter(([k]) => k[0] !== "~"))');
  const set = await page.run('sodiumQuay.sound().voice.set');
  const by = {};
  for (const [id, l] of Object.entries(lines)) {
    if (opt('--only') && l.who !== opt('--only')) continue;
    const main = l.who === 'announcer' || l.who === 'announcer2' || l.who === 'radio', secs = (.3 + await page.run(`sodiumQuay.seconds('${id}')`) + 1.3).toFixed(1);   // the lead, the line, its echo
    await page.until('!sodiumQuay.sound().voice.speaking', 15); await sleep(.25);
    const lv = page.run(`sodiumQuay.levels(${secs})`), rec = page.run(`sodiumQuay.record(${secs})`);
    await sleep(.3);
    await page.run(main ? `sodiumQuay.say('${id}', { cut: true })` : `sodiumQuay.bark('${id}')`);
    const [levels, r] = [await lv, await rec];
    const pcm = Buffer.from(r.pcm, 'base64'), h = Buffer.alloc(44), file = join(dir, `${set}.${id}.wav`);
    h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
    h.writeUInt32LE(r.rate, 24); h.writeUInt32LE(r.rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
    writeFileSync(file, Buffer.concat([h, pcm]));
    // the loudest stretch of the line: the level of its loudest second, from the recording (after the master gain)
    const x = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2), w = Math.min(x.length, r.rate);
    let sum = 0, best = 0; for (let i = 0; i < x.length; i++) { sum += x[i] * x[i]; if (i >= w) sum -= x[i - w] * x[i - w]; if (i >= w - 1) best = Math.max(best, sum); }
    const loud = 10 * Math.log10(best / w / 32768 / 32768 + 1e-12);
    const f16 = file.replace(/\.wav$/, '.16k.wav');
    spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', file, '-ar', '16000', '-ac', '1', f16]);
    const heard = spawnSync(cli, ['-m', model, '-f', f16, '-nt', '-np']).stdout.toString().replace(/\s+/g, ' ').trim();
    const right = norm(heard).includes(norm(l.text));
    const b = by[l.who] ||= { n: 0, right: 0, loud: [], peak: [] };
    b.n++; b.right += right; b.loud.push(loud); b.peak.push(levels.vox.peak);
    console.log(`${right ? 'heard    ' : 'NOT HEARD'}  ${l.who.padEnd(9)} ${id.padEnd(12)} loudest second ${loud.toFixed(1).padStart(6)} dB, vox peak ${String(levels.vox.peak).padStart(6)} dB  "${l.text}"${right ? '' : ' -> "' + heard + '"'}`);
  }
  const mean = a => (a.reduce((p, c) => p + c, 0) / a.length).toFixed(1);
  let n = 0, right = 0;
  console.log(`\n${set} voices, each line alone through its effects:`);
  for (const [who, b] of Object.entries(by)) { n += b.n; right += b.right; console.log(`  ${who.padEnd(9)} ${b.right} of ${b.n} heard, loudest second ${mean(b.loud)} dB on average (${Math.min(...b.loud).toFixed(1)} to ${Math.max(...b.loud).toFixed(1)}), vox peak up to ${Math.max(...b.peak)} dB`); }
  console.log(`  all       ${right} of ${n} heard`);
  if (opt('--keep')) console.log('recordings kept in ' + resolve(dir));
  if (page.errors.length) { console.log('console errors:\n  ' + page.errors.join('\n  ')); process.exitCode = 1; }
} finally { await page.close(); }
