/* A headless Chrome to run the game in, with no dependencies: Node 22 or later and Chrome on this machine.
   Sound plays without a click (--autoplay-policy), into Chrome's own silent output.

     const page = await open('http://localhost:5173/sodium-quay/?debug=1');
     await page.run('sodiumQuay.check()');     // evaluates in the page; a promise is awaited
     page.errors                               // console errors and uncaught exceptions so far
     await page.close();

   CHROME names the browser's program when it is not google-chrome. */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export async function open(url, { width = 1280, height = 720 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'sodium-quay-chrome-'));
  const chrome = spawn(process.env.CHROME || 'google-chrome', [
    '--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + dir, '--no-first-run', '--mute-audio',
    '--autoplay-policy=no-user-gesture-required', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    `--window-size=${width},${height}`, 'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  const wsUrl = await new Promise((ok, no) => {
    let err = '';
    chrome.stderr.on('data', d => { err += d; const m = /DevTools listening on (ws:\S+)/.exec(err); if (m) ok(m[1]); });
    chrome.on('exit', () => no(new Error('Chrome did not start:\n' + err)));
    setTimeout(() => no(new Error('Chrome did not start in 20 s:\n' + err)), 20000);
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('no connection to Chrome')); });
  let seq = 0;
  const waiting = new Map(), errors = [];
  let onLoad = null;
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && waiting.has(m.id)) { const [ok, no] = waiting.get(m.id); waiting.delete(m.id); if (m.error) no(new Error(m.error.message)); else ok(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value ?? a.description).join(' '));
    else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push(m.params.entry.text + ' ' + (m.params.entry.url || ''));
    else if (m.method === 'Page.loadEventFired' && onLoad) onLoad();
  };
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => { const id = ++seq; waiting.set(id, [ok, no]); ws.send(JSON.stringify({ id, method, params, sessionId })); });
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const cmd = (method, params) => send(method, params, sessionId);
  await cmd('Page.enable'); await cmd('Runtime.enable'); await cmd('Log.enable');
  const loaded = new Promise(ok => { onLoad = ok; });
  await cmd('Page.navigate', { url });
  await loaded;

  return {
    errors,
    async run(expression) {
      const r = await cmd('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    },
    /* wait until the expression is true, or throw after `seconds` */
    async until(expression, seconds = 10) {
      for (const t0 = Date.now(); Date.now() - t0 < seconds * 1000;) {
        if (await this.run(expression)) return;
        await new Promise(r => setTimeout(r, 100));
      }
      throw new Error(`still false after ${seconds} s: ${expression}`);
    },
    async screenshot() { return Buffer.from((await cmd('Page.captureScreenshot', { format: 'png' })).data, 'base64'); },
    async close() { try { ws.close(); } catch { /* gone */ } chrome.kill(); await new Promise(r => chrome.on('exit', r)); rmSync(dir, { recursive: true, force: true }); }
  };
}
