// Headless capture + verification for TIMBER RUN!'s staging presets.
// Standard library only: starts the static server, drives the installed Chrome
// over the DevTools protocol, saves one PNG per preset, and reports console
// errors / external network requests.
//
//   node tools/capture.mjs                 # all presets into screenshots/
//   node tools/capture.mjs hero defeat     # a subset
//
// Needs a local Chrome. Set CHROME=/path/to/chrome if it is not found.

import { execFileSync, spawn } from 'node:child_process';
import { mkdtemp, mkdir, rename, writeFile } from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shotsDir = join(root, 'screenshots');
const PORT = 8123;
const DEBUG_PORT = 9333;
const BASE = `http://127.0.0.1:${PORT}`;

const ALL = [
  { name: 'menu', file: '01-menu.png' },
  { name: 'hero', file: '02-hero.png' },
  { name: 'elemental', file: '03-elemental.png' },
  { name: 'defeat', file: '04-defeat.png' },
];

const requested = process.argv.slice(2);
const presets = requested.length ? ALL.filter((p) => requested.includes(p.name)) : ALL;
if (requested.length && presets.length !== requested.length) {
  console.error(`unknown preset(s): ${requested.filter((n) => !ALL.some((p) => p.name === n)).join(', ')}`);
  process.exit(2);
}

function findChrome() {
  const candidates = [
    process.env.CHROME,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Write through a temp file and retry the swap: on Windows an indexer or
 * antivirus scan can briefly lock a fresh PNG and fail the whole capture.
 */
async function writePng(file, data) {
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, data);
  for (let attempt = 0; attempt < 12; attempt++) {
    try {
      await rename(tmp, file);
      return;
    } catch {
      await sleep(150);
    }
  }
  await writeFile(file, data);
}

async function waitFor(url, timeout = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      const res = await fetch(url);
      if (res.ok) return res;
    } catch { /* not up yet */ }
    await sleep(150);
  }
  throw new Error(`timed out waiting for ${url}`);
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const pending = new Map();
    const listeners = [];
    let nextId = 0;
    ws.addEventListener('open', () => {
      resolve({
        ws,
        send(method, params = {}) {
          return new Promise((res, rej) => {
            const id = ++nextId;
            pending.set(id, { res, rej });
            ws.send(JSON.stringify({ id, method, params }));
          });
        },
        on(fn) { listeners.push(fn); },
      });
    });
    ws.addEventListener('error', reject);
    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message));
        else res(msg.result);
        return;
      }
      for (const fn of listeners) fn(msg);
    });
  });
}

/**
 * Chrome's true-colour PNGs can run past the dossier's 256 KiB per-image cap.
 * If Pillow is available, palette-reduce only the oversized shots in place;
 * without it, the files are left as captured and the warning names the risk.
 */
function shrinkOversized(files) {
  const oversize = files.filter((f) => existsSync(f) && statSync(f).size > 262144);
  if (!oversize.length) return;
  const script = [
    'from PIL import Image',
    'import sys',
    'for p in sys.argv[1:]:',
    "    im = Image.open(p).convert('RGB')",
    "    im.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG).save(p, format='PNG', optimize=True)",
  ].join('\n');
  for (const bin of ['python', 'python3']) {
    try {
      execFileSync(bin, ['-c', script, ...oversize], { stdio: 'ignore' });
      return;
    } catch { /* try the next interpreter */ }
  }
  console.warn(`warning: ${oversize.length} screenshot(s) over 256 KiB and no Pillow found; the dossier will refuse them`);
}

async function main() {
  const chrome = findChrome();
  if (!chrome) {
    console.error('Chrome not found. Set CHROME=/path/to/chrome.');
    process.exit(2);
  }
  await mkdir(shotsDir, { recursive: true });

  const server = spawn(process.execPath, [join(root, 'serve.ts'), '--port', String(PORT)], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stderr.on('data', (d) => process.stderr.write(`[server] ${d}`));
  await waitFor(`${BASE}/index.html`);

  const profile = await mkdtemp(join(tmpdir(), 'timberrun-shot-'));
  const browser = spawn(chrome, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${profile}`,
    '--window-size=1280,720',
    '--hide-scrollbars',
    '--mute-audio',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-sync',
    '--disable-features=Translate,OptimizationHints,MediaRouter',
    '--enable-unsafe-swiftshader',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  browser.stderr.on('data', (d) => {
    const line = String(d);
    if (/ERROR|FATAL/i.test(line) && !/GCM|registration_request/.test(line)) process.stderr.write(`[chrome] ${line}`);
  });

  let cdp;
  try {
    await waitFor(`http://127.0.0.1:${DEBUG_PORT}/json/version`);
    const list = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
    const page = list.find((t) => t.type === 'page');
    if (!page) throw new Error('no page target');
    cdp = await connect(page.webSocketDebuggerUrl);

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');
    await cdp.send('Network.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280, height: 720, deviceScaleFactor: 1, mobile: false,
    });

    let errors = [];
    let requests = [];
    cdp.on((msg) => {
      if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails;
        errors.push(d.exception?.description ?? d.text ?? 'exception');
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        errors.push(msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
      } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
        errors.push(msg.params.entry.text);
      } else if (msg.method === 'Network.requestWillBeSent') {
        const url = msg.params.request.url;
        // browser-internal resources (NTP searchbox, theme) are not the game
        if (!/^(chrome|chrome-untrusted|devtools):/.test(url)) requests.push(url);
      }
    });

    async function loadAndWait(url, predicate) {
      errors = [];
      requests = [];
      await cdp.send('Page.navigate', { url });
      await sleep(400);
      const start = Date.now();
      while (Date.now() - start < 15000) {
        const { result } = await cdp.send('Runtime.evaluate', {
          expression: predicate, returnByValue: true,
        });
        if (result.value === true) return;
        await sleep(100);
      }
      throw new Error(`staging did not become ready: ${url}`);
    }

    const report = [];
    for (const preset of presets) {
      await loadAndWait(`${BASE}/?shot=${preset.name}`, 'window.__shotReady === true');
      await sleep(350);
      const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
      await writePng(join(shotsDir, preset.file), Buffer.from(shot.data, 'base64'));
      const external = requests.filter((u) => !u.startsWith(BASE) && !/^(data|blob|about):/.test(u));
      report.push({ preset: preset.name, file: `screenshots/${preset.file}`, errors: [...errors], external });
    }

    // normal boot: no ?shot, should land on the main menu with a live game loop
    errors = [];
    requests = [];
    await cdp.send('Page.navigate', { url: `${BASE}/` });
    await sleep(1500);
    const { result } = await cdp.send('Runtime.evaluate', {
      expression: `(() => ({
        menuVisible: !document.getElementById('menu').classList.contains('hidden'),
        hudHidden: document.getElementById('hud').classList.contains('hidden'),
        title: document.getElementById('title')?.textContent.trim(),
        canvasWidth: document.getElementById('game')?.width || 0,
        presets: window.__stagePresets || [],
        staged: Boolean(window.__stageName),
      }))()`,
      returnByValue: true,
    });
    const normal = {
      ...result.value,
      errors: [...errors],
      external: requests.filter((u) => !u.startsWith(BASE) && !/^(data|blob|about):/.test(u)),
    };

    // normal gameplay must actually start: click Play, settle, and check the
    // player is standing on island blocks rather than falling through the void
    const playResult = await cdp.send('Runtime.evaluate', {
      expression: `(async () => {
        document.getElementById('btn-play').click();
        await new Promise((r) => setTimeout(r, 1400));
        const { player, world } = window.__debugScene;
        const x = Math.floor(player.pos.x), z = Math.floor(player.pos.z);
        let groundBelow = false;
        for (let y = Math.floor(player.pos.y) - 1; y >= 0; y--) {
          if (world.isSolid(x, y, z)) { groundBelow = true; break; }
        }
        return { y: +player.pos.y.toFixed(2), health: player.health, groundBelow };
      })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    const spawn = playResult.result?.value ?? null;
    normal.spawn = spawn;

    // exercise the programmatic staging API on the freshly booted page
    const apiResult = await cdp.send('Runtime.evaluate', {
      expression: `(async () => {
        const staged = await window.__stageShot('hero');
        const on = window.__setFrozen(true);
        const off = window.__setFrozen(false);
        return { staged, on, off, stage: window.__stageName };
      })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    const api = apiResult.result?.value ?? null;

    shrinkOversized(presets.map((p) => join(shotsDir, p.file)));

    console.log(JSON.stringify({ presets: report, normal, api }, null, 2));
    const failed = report.some((r) => r.errors.length || r.external.length) ||
      normal.errors.length || normal.external.length || !normal.menuVisible || !normal.hudHidden ||
      !spawn || !spawn.groundBelow || spawn.y < 5 ||
      !api || api.staged !== true || api.on !== true || api.off !== false;
    if (failed) process.exitCode = 1;
  } finally {
    try { cdp?.ws.close(); } catch { /* closed */ }
    browser.kill();
    server.kill();
  }
}

main().catch((err) => {
  console.error(err.stack || String(err));
  process.exit(1);
});
