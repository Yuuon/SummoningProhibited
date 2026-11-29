/**
 * Local Chrome Headless WebGL E2E QA for v0.4 Desire S2 Dual-Entry Frontend (`dist/`)
 * against the REAL `dist/v04-desire.mjs` backend.
 *
 * - Uses local Chrome binary + Node native WebSocket CDP (zero external npm installs, zero Playwright).
 * - Preserves Chrome's own sandbox (NEVER passes `--no-sandbox`).
 * - Uses ephemeral `os.tmpdir()` Chrome profile — NEVER touches real user saves.
 * - Covers:
 *   1. Single-canvas WebGL (`body > * === ['CANVAS']`, zero HTML UI elements) and save-key isolation
 *      (all 10 legacy v0.1/v0.2 + v0.3 expedition keys stay byte-for-byte untouched across every context).
 *   2. S2 Dual-Entry Opening:
 *      - Two neutral clues rendered on WebGL canvas with NO dedicated opening popup (`dialogKind === null`).
 *      - Scene hotspots (`scene:road` & `scene:witch-road`) AND web-like minimap (`map:node:broker` &
 *        `map:node:witch`) + expanded map simultaneously show both 1-hour exits.
 *      - Both exits support confirmation, cancel-at-0-cost, and movement from both scene hotspots and minimap.
 *   3. Route B full E2E (Witch first -> Ledger 3 read-only columns -> Trace ticket -> 2-source identity ->
 *      Regular 1-tael AND Complete 2-tael delivery, mouse + touch):
 *      - `ask-witch` renders `witch-claim` as 说法 / 人物说法 (never 事实) in result & Journal, 0 identity sources.
 *      - `read-ledger` renders same-page read-only 总栏 / 现银栏 / 兑票栏 on WebGL canvas in both result &
 *        Journal with zero clickable section hits and zero fabricated evidence sources.
 *      - `trace-ticket` follows 辛七 ticket number with clerk -> unlocks `lodging`.
 *      - Two-source identity gate enforced (`compare-archive` + `read-wrist` alone stays locked until `check-clinic`).
 *      - Route B Regular delivery (`settle-one`, 18h / 64pts, 70 base, no unverified historical 1-tael leak).
 *      - Route B Complete delivery (`settle-two`, touch + mouse, 25h / 70pts, 90 base, `payment-ledger` same-source
 *        dedup `sameSourceCount: 2`, escort return lock on `market` & `witch`, 1-tael concession preview & cancel,
 *        5-step witness handover ribbon).
 *   4. Old Route A full regression (mouse + touch, save-home/reload/continue, regular 1-tael & optimal 2-tael,
 *      plus isolated P2 repeat `show-contract` regression).
 *   5. Old S1 independent save continuation (`test/fixtures/desire-s1-saves.json`):
 *      - `legacy.active`: resumes at `lodging` via main menu continue button, upgraded in place to `desire-s2`
 *        with `witch` revealed on minimap and 3 read-only ledger columns in Journal, completes identity & settles.
 *      - `legacy.fresh`: opens at `market` with both exits and lets player take Entry B (`firstEntrance: 'B'`).
 *      - `legacy.one`: opens completed S1 settlement report preserving original `desire-s1` config and 70 score.
 *   6. Zero console/page errors.
 */

import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CHECKOUT_ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(CHECKOUT_ROOT, 'dist');
const S1_FIXTURES_PATH = path.join(CHECKOUT_ROOT, 'test', 'fixtures', 'desire-s1-saves.json');
const S2_FIXTURES_PATH = path.join(CHECKOUT_ROOT, 'test', 'fixtures', 'desire-s2-saves.json');

const CHROME_CANDIDATES = [
  process.env.CHROME_BINARY,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
].filter(Boolean);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.css': 'text/css; charset=utf-8',
};

const ISOLATED_KEYS = [
  'summoning-prototype-v01',
  'summoning-prototype-v01:home',
  'summoning-prototype-v01:reform:justice',
  'summoning-prototype-v01:reform:justice:home',
  'summoning-prototype-v01:reform:wary',
  'summoning-prototype-v01:reform:wary:home',
  'summoning-prototype-v03:expedition:wary',
  'summoning-prototype-v03:expedition:wary:home',
  'summoning-prototype-v03:expedition:indecisive',
  'summoning-prototype-v03:expedition:indecisive:home',
];
const V04_KEY = 'summoning-prototype-v04:desire:self-interested';
const V04_HOME_KEY = V04_KEY + ':home';

const overlaps = (a, b) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const inside = (a, b) =>
  a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
const center = h => [Math.round(h.x + h.w / 2), Math.round(h.y + h.h / 2)];
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function findChrome() {
  for (const bin of CHROME_CANDIDATES) {
    try {
      await fs.access(bin);
      return bin;
    } catch {
      // next candidate
    }
  }
  throw new Error('Local Chrome binary not found. Set CHROME_BINARY to run browser QA.');
}

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const sockets = new Set();
    const server = http.createServer(async (req, res) => {
      try {
        const u = new URL(req.url, 'http://127.0.0.1');
        const rel = decodeURIComponent(u.pathname).replace(/^\/+/, '');
        const target = path.resolve(rootDir, rel);
        if (!target.startsWith(rootDir)) {
          res.writeHead(403).end('Forbidden');
          return;
        }
        const stat = await fs.stat(target).catch(() => null);
        const filePath = stat?.isDirectory() ? path.join(target, 'index.html') : target;
        const data = await fs.readFile(filePath);
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME[ext] || 'application/octet-stream',
          'Cache-Control': 'no-store',
        });
        res.end(data);
      } catch {
        res.writeHead(404).end('Not Found');
      }
    });
    server.on('connection', socket => {
      sockets.add(socket);
      socket.once('close', () => sockets.delete(socket));
    });
    const closeServer = async () => {
      server.closeIdleConnections?.();
      server.closeAllConnections?.();
      for (const s of sockets) s.destroy();
      await new Promise(done => server.close(() => done()));
    };
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port, closeServer });
    });
  });
}

function launchChrome(chromeBin, userDataDir) {
  return new Promise((resolve, reject) => {
    // Preserve Chrome sandbox: never pass --no-sandbox
    const args = [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--disable-sync',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--window-size=1440,810',
      'about:blank',
    ];
    const proc = spawn(chromeBin, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        proc.kill('SIGKILL');
        reject(new Error('Timed out waiting for Chrome DevTools endpoint.\n' + stderr));
      }
    }, 15000);
    proc.stderr.on('data', chunk => {
      stderr += chunk.toString();
      const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match && !settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ proc, browserWsUrl: match[1] });
      }
    });
    proc.on('exit', code => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(new Error(`Chrome exited early (${code}):\n${stderr}`));
      }
    });
  });
}

async function shutdownChrome(proc, browserCdp) {
  if (browserCdp) {
    await Promise.race([
      browserCdp.send('Browser.close').catch(() => {}),
      new Promise(resolve => {
        const t = setTimeout(resolve, 1500);
        t.unref?.();
      }),
    ]);
    await browserCdp.close();
  }
  if (proc) {
    const waitForExit = timeoutMs =>
      new Promise(resolve => {
        if (proc.exitCode !== null || proc.signalCode !== null) {
          resolve(true);
          return;
        }
        let done = false;
        const onExit = () => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve(true);
        };
        const timer = setTimeout(() => {
          if (done) return;
          done = true;
          proc.off('exit', onExit);
          resolve(false);
        }, timeoutMs);
        timer.unref?.();
        proc.once('exit', onExit);
      });

    if (!(await waitForExit(2000))) {
      try { proc.kill('SIGTERM'); } catch {}
      if (!(await waitForExit(2000))) {
        try { proc.kill('SIGKILL'); } catch {}
        await waitForExit(1000);
      }
    }
    proc.stderr?.removeAllListeners();
    proc.stderr?.destroy();
    proc.unref?.();
  }
}

class CDPClient {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    const failPending = reason => {
      for (const entry of this.pending.values()) {
        entry.reject(new Error(`CDP ${entry.method}: ${reason}`));
      }
      this.pending.clear();
    };
    ws.addEventListener('message', ev => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id) {
        const entry = this.pending.get(msg.id);
        if (entry) {
          this.pending.delete(msg.id);
          if (msg.error) entry.reject(new Error(`CDP ${entry.method}: ${msg.error.message}`));
          else entry.resolve(msg.result);
        }
      } else if (msg.method) {
        for (const fn of this.listeners.get(msg.method) || []) fn(msg.params);
      }
    });
    ws.addEventListener('close', () => failPending('socket closed'));
    ws.addEventListener('error', () => failPending('socket error'));
  }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', () => reject(new Error('WebSocket failed: ' + url)), { once: true });
    });
    return new CDPClient(ws);
  }
  send(method, params = {}) {
    if (this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error(`CDP ${method}: socket not open (${this.ws.readyState})`));
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }
  async close(timeoutMs = 1500) {
    for (const entry of this.pending.values()) {
      entry.reject(new Error(`CDP ${entry.method}: client closed`));
    }
    this.pending.clear();
    this.listeners.clear();
    if (this.ws.readyState === WebSocket.CLOSED) return;
    await new Promise(resolve => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(finish, timeoutMs);
      timer.unref?.();
      this.ws.addEventListener('close', finish, { once: true });
      this.ws.addEventListener('error', finish, { once: true });
      try {
        if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
          this.ws.close();
        }
      } catch {
        finish();
      }
    });
  }
}

const TEXT_CAPTURE_HOOK = `(() => {
  if (globalThis.__qaTextCaptureInstalled) return;
  globalThis.__qaTextCaptureInstalled = true;
  globalThis.__qaTextLog = { fill: [], measure: [] };
  const rec = (bucket, font, text) => {
    const log = globalThis.__qaTextLog;
    if (!log) return;
    log[bucket].push({ font: String(font || ''), text: String(text ?? '') });
  };
  for (const Ctor of [globalThis.OffscreenCanvasRenderingContext2D, globalThis.CanvasRenderingContext2D]) {
    if (!Ctor?.prototype) continue;
    const origFill = Ctor.prototype.fillText;
    Ctor.prototype.fillText = function(text, ...rest) {
      rec('fill', this.font, text);
      return origFill.call(this, text, ...rest);
    };
    const origMeasure = Ctor.prototype.measureText;
    Ctor.prototype.measureText = function(text, ...rest) {
      rec('measure', this.font, text);
      return origMeasure.call(this, text, ...rest);
    };
  }
})();`;

async function createPageDriver(cdp, errors, { captureText = false } = {}) {
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  if (captureText) {
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: TEXT_CAPTURE_HOOK });
  }
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 810,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });

  cdp.on('Runtime.exceptionThrown', params => {
    errors.push(params.exceptionDetails?.exception?.description || params.exceptionDetails?.text || 'pageerror');
  });
  cdp.on('Runtime.consoleAPICalled', params => {
    if (params.type === 'error') {
      errors.push((params.args || []).map(a => a.value ?? a.description ?? '').join(' '));
    }
  });

  const evalJs = async expr => {
    const res = await cdp.send('Runtime.evaluate', {
      expression: expr,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
    }
    return res.result?.value;
  };

  const waitUntil = async (fnExpr, timeoutMs = 8000, label = 'condition') => {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (await evalJs(fnExpr)) return;
      await sleep(45);
    }
    throw new Error('Timed out waiting for ' + label);
  };

  const setViewport = async (width, height, { mobile = false, deviceScaleFactor = 1 } = {}) => {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor,
      mobile,
    });
    await evalJs(`new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`);
  };

  const logicalToViewport = async (lx, ly) =>
    evalJs(`(() => {
      const c = document.getElementById('game');
      const b = c.getBoundingClientRect();
      const W = 1440, H = 810;
      const scale = Math.min(b.width / W, b.height / H);
      const vw = scale * W, vh = scale * H;
      const vx = b.left + (b.width - vw) / 2;
      const vy = b.top + (b.height - vh) / 2;
      return [vx + (${lx}) * vw / W, vy + (${ly}) * vh / H];
    })()`);

  const hoverLogical = async (lx, ly) => {
    const [vx, vy] = await logicalToViewport(lx, ly);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: vx, y: vy, button: 'none' });
    await sleep(60);
  };

  const click = async (x, y) => {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    await sleep(110);
  };

  const tap = async (x, y) => {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x, y, id: 1, radiusX: 6, radiusY: 6, force: 1 }],
    });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(120);
  };

  const clickLogical = async (lx, ly, useTouch = false) => {
    const [vx, vy] = await logicalToViewport(lx, ly);
    if (useTouch) await tap(vx, vy);
    else await click(vx, vy);
  };

  const dbg = () => evalJs('window.__uiHitDebug?.()');
  const hitById = async id => {
    await waitUntil('!!window.__uiHitDebug && window.__uiHitDebug().inputReady === true', 6000, 'inputReady before ' + id);
    const d = await dbg();
    const h = d?.hits?.find(x => x.id === id);
    assert.ok(h, `expected hit '${id}', found: ${(d?.hits || []).map(x => x.id).join(', ')}`);
    return h;
  };
  const clickHit = async (id, useTouch = false) => {
    const h = await hitById(id);
    if (h.cssRect) {
      const [vx, vy] = [Math.round(h.cssRect.x + h.cssRect.w / 2), Math.round(h.cssRect.y + h.cssRect.h / 2)];
      if (useTouch) await tap(vx, vy);
      else await click(vx, vy);
      return h;
    }
    await clickLogical(...center(h), useTouch);
    return h;
  };

  const doSceneAction = async (hotspotId, actionId, { useTouch = false, expectResultDialog = true } = {}) => {
    await clickHit('scene:' + hotspotId, useTouch);
    await waitUntil(`window.__uiHitDebug?.().radialTarget === ${JSON.stringify(hotspotId)}`, 4000, 'radial ' + hotspotId);
    await clickHit('radial:' + actionId, useTouch);
    await waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'confirm ' + actionId);
    await clickHit('confirm-ok', useTouch);
    if (expectResultDialog) {
      await waitUntil(
        `window.__uiHitDebug?.().dialogKind === 'result' || window.__uiHitDebug?.().dialogKind === 'v04-scene'`,
        4000,
        'result/scene ' + actionId
      );
      const outcome = await dbg();
      if (outcome.dialogKind === 'v04-scene') {
        await sleep(120);
        await clickHit('scene-play:skip', useTouch);
      } else {
        await clickHit('result-back', useTouch);
      }
      await waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'explore after ' + actionId);
    }
  };

  const travelScene = async (hotspotId, actionId, destNodeId, useTouch = false) => {
    await clickHit('scene:' + hotspotId, useTouch);
    await waitUntil(`window.__uiHitDebug?.().radialTarget === ${JSON.stringify(hotspotId)}`, 4000, 'radial ' + hotspotId);
    await clickHit('radial:' + actionId, useTouch);
    await waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'travel confirm ' + actionId);
    await clickHit('confirm-ok', useTouch);
    await waitUntil(
      `window.__uiHitDebug?.().position === ${JSON.stringify(destNodeId)} && (window.__uiHitDebug?.().dialogKind === null || window.__uiHitDebug?.().dialogKind === 'v04-scene')`,
      4000,
      'arrived ' + destNodeId
    );
    if ((await dbg())?.dialogKind === 'v04-scene') {
      await sleep(120);
      await clickHit('scene-play:skip', useTouch);
      await waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'explore after travel scene ' + destNodeId);
    }
  };

  const travelMap = async (nodeId, useTouch = false) => {
    await clickHit('map:node:' + nodeId, useTouch);
    await waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'travel confirm ' + nodeId);
    await clickHit('confirm-ok', useTouch);
    await waitUntil(
      `window.__uiHitDebug?.().position === ${JSON.stringify(nodeId)} && (window.__uiHitDebug?.().dialogKind === null || window.__uiHitDebug?.().dialogKind === 'v04-scene')`,
      4000,
      'arrived ' + nodeId
    );
    if ((await dbg())?.dialogKind === 'v04-scene') {
      await sleep(120);
      await clickHit('scene-play:skip', useTouch);
      await waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'explore after travel scene ' + nodeId);
    }
  };

  const confirmSettlement = async (actionId, { useTouch = false, clearLogBeforeComplete = false } = {}) => {
    await clickHit('radial:' + actionId, useTouch);
    await waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'confirm ' + actionId);
    await clickHit('confirm-ok', useTouch);
    await waitUntil(
      `window.__uiHitDebug?.().dialogKind === 'v04-scene' || window.__uiHitDebug?.().dialogKind === 'complete'`,
      5000,
      'settlement scene/complete ' + actionId
    );
    const cur = await dbg();
    if (cur.dialogKind === 'v04-scene') {
      assert.equal(cur.scenePlayer.actionId, actionId, `settlement plays ${actionId} beats before report`);
      assert.equal(cur.scenePlayer.beatCount, actionId === 'settle-one' ? 8 : 7, `${actionId} beat count matches contract`);
      await sleep(120);
      if (clearLogBeforeComplete) await clearTextLog();
      await clickHit('scene-play:skip', useTouch);
      await waitUntil(`window.__uiHitDebug?.().dialogKind === 'complete'`, 5000, 'settlement complete after scene ' + actionId);
    }
  };

  const clearTextLog = () => evalJs(`(() => { window.__qaTextLog = { fill: [], measure: [] }; })()`);
  const readTextLog = async () => {
    await evalJs(`new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`);
    return evalJs(`(() => {
      const log = window.__qaTextLog || { fill: [], measure: [] };
      const isResultBodyFont = f => /^500 (?:17|20)px /.test(f);
      const fillBody = log.fill.filter(e => isResultBodyFont(e.font)).map(e => e.text).join('');
      const measureBody = log.measure.filter(e => isResultBodyFont(e.font)).map(e => e.text).join('');
      const allFill = log.fill.map(e => e.text).join(' ');
      const allMeasure = log.measure.map(e => e.text).join(' ');
      return { fillBody, measureBody, allFill, allMeasure };
    })()`);
  };

  const key = async (k, code = k) => {
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code });
    await sleep(110);
  };

  return {
    evalJs,
    waitUntil,
    setViewport,
    logicalToViewport,
    hoverLogical,
    click,
    tap,
    key,
    clickLogical,
    dbg,
    hitById,
    clickHit,
    doSceneAction,
    travelScene,
    travelMap,
    confirmSettlement,
    clearTextLog,
    readTextLog,
  };
}

async function openIsolatedContext(browserCdp, debugOrigin, browserWsUrl, errors, { captureText = false } = {}) {
  const { browserContextId } = await browserCdp.send('Target.createBrowserContext');
  const { targetId } = await browserCdp.send('Target.createTarget', {
    url: 'about:blank',
    browserContextId,
  });
  const allTargets = await (
    await fetch(`${debugOrigin}/json/list`, { headers: { Connection: 'close' } })
  ).json();
  const target = allTargets.find(t => t.id === targetId);
  const wsUrl =
    target?.webSocketDebuggerUrl ||
    `${new URL(browserWsUrl).origin}/devtools/page/${targetId}`;
  const pageCdp = await CDPClient.connect(wsUrl);
  const driver = await createPageDriver(pageCdp, errors, { captureText });
  return {
    browserContextId,
    targetId,
    cdp: pageCdp,
    driver,
    async dispose() {
      await browserCdp.send('Target.closeTarget', { targetId }).catch(() => {});
      await browserCdp.send('Target.disposeBrowserContext', { browserContextId }).catch(() => {});
      await pageCdp.close();
    },
  };
}

async function run() {
  const realExists = await fs.access(path.join(DIST_DIR, 'v04-desire.mjs')).then(() => true).catch(() => false);
  assert.equal(realExists, true, 'dist/v04-desire.mjs must exist to verify real v0.4 Desire S3 integration');
  const s1Fixtures = JSON.parse(await fs.readFile(S1_FIXTURES_PATH, 'utf8'));
  const s2Fixtures = JSON.parse(await fs.readFile(S2_FIXTURES_PATH, 'utf8'));

  const chromeBin = await findChrome();
  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'v04-desire-s3-qa-'));
  const { closeServer, port } = await startStaticServer(DIST_DIR);
  const origin = `http://127.0.0.1:${port}`;

  const seededSnapshot = {};
  for (const k of ISOLATED_KEYS) {
    seededSnapshot[k] = k.endsWith(':home') ? 'saved' : JSON.stringify({ sentinel: k, v: 42 });
  }

  let proc;
  let browserCdp;
  const openContexts = [];
  const summary = { ok: true, backendMode: 'real-dist-v04-desire-s3' };

  try {
    const launched = await launchChrome(chromeBin, userDataDir);
    proc = launched.proc;
    browserCdp = await CDPClient.connect(launched.browserWsUrl);
    const debugOrigin = new URL(launched.browserWsUrl).origin.replace(/^ws/, 'http');
    const errors = [];

    const seedIsolatedKeys = async (driver, extra = {}) => {
      await driver.evalJs(`(() => {
        const data = ${JSON.stringify(seededSnapshot)};
        for (const [k, v] of Object.entries(data)) localStorage.setItem(k, v);
        localStorage.removeItem(${JSON.stringify(V04_KEY)});
        localStorage.removeItem(${JSON.stringify(V04_HOME_KEY)});
        const extra = ${JSON.stringify(extra)};
        for (const [k, v] of Object.entries(extra)) {
          if (v === null) localStorage.removeItem(k);
          else localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
        }
      })()`);
    };

    const assertIsolatedUnchanged = async (driver, stage) => {
      const current = await driver.evalJs(
        `Object.fromEntries(${JSON.stringify(ISOLATED_KEYS)}.map(k => [k, localStorage.getItem(k)]))`
      );
      assert.deepEqual(current, seededSnapshot, `all 10 legacy+v0.3 keys must stay byte-for-byte untouched at: ${stage}`);
    };

    // =========================================================================
    // CONTEXT 1: Dual-Entry Opening + Route B (Witch -> Ledger 3 cols -> Trace
    //            Ticket -> Regular 1-tael AND Complete 2-tael, Mouse + Touch)
    // =========================================================================
    const ctxB = await openIsolatedContext(browserCdp, debugOrigin, launched.browserWsUrl, errors, { captureText: true });
    openContexts.push(ctxB);
    const b = ctxB.driver;

    await ctxB.cdp.send('Page.navigate', { url: `${origin}/` });
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === 'home' && window.__uiHitDebug?.().inputReady === true`, 6000, 'home ready');
    assert.deepEqual(
      await b.evalJs(`Array.from(document.body.children).map(el => el.tagName)`),
      ['CANVAS'],
      'Single-canvas WebGL: zero HTML UI elements'
    );
    await seedIsolatedKeys(b);

    // Invalid & conflicting route params must not touch any save key
    await ctxB.cdp.send('Page.navigate', { url: `${origin}/?desire=invalid-profile` });
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === 'home' && window.__uiHitDebug?.().inputReady === true`, 6000, 'invalid desire home');
    await assertIsolatedUnchanged(b, 'invalid desire param');
    assert.equal(await b.evalJs(`localStorage.getItem(${JSON.stringify(V04_KEY)})`), null);

    await ctxB.cdp.send('Page.navigate', { url: `${origin}/?desire=self-interested&expedition=wary` });
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === 'home' && window.__uiHitDebug?.().inputReady === true`, 6000, 'conflicting params home');
    await assertIsolatedUnchanged(b, 'conflicting params');
    assert.equal(await b.evalJs(`localStorage.getItem(${JSON.stringify(V04_KEY)})`), null);

    // Enter v0.4 Desire S2 via Main Menu button
    await ctxB.cdp.send('Page.navigate', { url: `${origin}/` });
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === 'home' && window.__uiHitDebug?.().inputReady === true`, 6000, 'home before desire click');
    const homeDbg = await b.dbg();
    const desireBtn = homeDbg.hits.find(h => h.id === 'home-desire-self-interested');
    assert.ok(desireBtn, 'standalone v0.4 Desire menu entry exists');
    for (const h of homeDbg.hits) {
      if (h.id !== desireBtn.id && h.id.startsWith('home-')) {
        assert.ok(!overlaps(desireBtn, h), `desire button must not overlap ${h.id}`);
      }
    }

    await b.clearTextLog();
    await b.click(...center(desireBtn));
    await b.waitUntil(
      `location.search.includes('desire=self-interested') && window.__uiHitDebug?.().mode === 'v04-desire' && window.__uiHitDebug?.().dialogKind === null`,
      8000,
      'entered real v0.4 desire S2'
    );

    const openDbg = await b.dbg();
    const openText = await b.readTextLog();
    assert.equal(openDbg.position, 'market');
    assert.equal(openDbg.dialogKind, null, 'opening brief shows inline without dedicated modal/popup');
    assert.equal(openDbg.firstEntrance, null);
    assert.equal(openDbg.configId, 'desire-s2');
    assert.equal(openDbg.saveKey, V04_KEY);
    assert.equal(openDbg.boxSlots.length, 0, 'S2 empty-handed has no camera or recorder');
    assert.match(openDbg.areaDescription, /中介所柜员.*兑票.*魔女.*签名/);
    assert.ok(openText.allFill.includes('中介所柜员') && openText.allFill.includes('魔女住在集市另一头'), 'both opening neutral clues drawn on WebGL canvas');
    assert.ok(!openText.allFill.includes('伪造') && !openText.allFill.includes('无法兑付'), 'opening does not prematurely leak seal/forgery');

    // Both 1-hour exits simultaneously visible on Scene Hotspots AND Mesh Minimap
    const roadHit = await b.hitById('scene:road');
    const witchRoadHit = await b.hitById('scene:witch-road');
    assert.ok(!overlaps(roadHit, witchRoadHit), 'scene exit hotspots road and witch-road do not overlap');
    assert.deepEqual(openDbg.minimapNodes.map(n => n.id), ['market', 'broker', 'witch']);
    const mmBroker = openDbg.minimapNodes.find(n => n.id === 'broker');
    const mmWitch = openDbg.minimapNodes.find(n => n.id === 'witch');
    assert.equal(mmBroker.canTravel, true);
    assert.equal(mmBroker.travelCost, 1);
    assert.equal(mmWitch.canTravel, true);
    assert.equal(mmWitch.travelCost, 1);
    for (let i = 0; i < openDbg.minimapNodes.length; i++) {
      for (let j = i + 1; j < openDbg.minimapNodes.length; j++) {
        assert.ok(!overlaps(openDbg.minimapNodes[i].rect, openDbg.minimapNodes[j].rect), 'opening minimap nodes do not overlap');
      }
    }

    // Expanded map shows both 1-hour exits & cancels cleanly
    await b.clickHit('map:expand');
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === 'expanded-map'`, 4000, 'expanded map open');
    const expOpen = await b.dbg();
    assert.equal(expOpen.expandedMapNodes.length, 3);
    assert.ok(expOpen.expandedMapEdges.some(e => (e.from === 'market' && e.to === 'broker') && e.cost === 1 && e.activeFromCurrent));
    assert.ok(expOpen.expandedMapEdges.some(e => (e.from === 'market' && e.to === 'witch') && e.cost === 1 && e.activeFromCurrent));
    await b.clickHit('modal-close');
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'expanded map closed');

    // Verify chip geometry, Astra P2 repro coords (536,409) & (970,409), left/right chip edges, and door centers (mouse 1440x810)
    assert.ok(roadHit.chip && witchRoadHit.chip, 'both market exit hits expose shared chip rect');
    assert.equal(roadHit.chip.label, '中介所方向 · 1时');
    assert.equal(witchRoadHit.chip.label, '魔女住处方向 · 1时');
    assert.equal(roadHit.hitRects?.length, 2);
    assert.equal(witchRoadHit.hitRects?.length, 2);
    for (const ra of roadHit.hitRects) {
      for (const rb of witchRoadHit.hitRects) {
        assert.ok(!overlaps(ra, rb), 'road and witch-road body/chip hitRects do not overlap');
      }
    }

    const roadMidY = Math.round(roadHit.chip.y + roadHit.chip.h / 2);
    const witchMidY = Math.round(witchRoadHit.chip.y + witchRoadHit.chip.h / 2);

    // 1) road right chip edge at exact Astra repro (536, 409): hover + click -> cancel at 0 cost
    await b.hoverLogical(536, 409);
    assert.equal((await b.dbg()).hover, 'scene:road', 'hovering (536, 409) highlights scene:road');
    assert.equal(await b.evalJs(`document.getElementById('game').style.cursor`), 'pointer');
    await b.clickLogical(536, 409);
    await b.waitUntil(`window.__uiHitDebug?.().radialTarget === 'road'`, 4000, 'road radial from (536,409)');
    await b.clickHit('radial:market-broker');
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'confirm market-broker');
    await b.clickHit('confirm-cancel');
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'cancel market-broker');
    assert.equal((await b.dbg()).elapsed, 0);
    assert.equal((await b.dbg()).firstEntrance, null);
    await b.clickLogical(20, 20);
    await b.waitUntil(`window.__uiHitDebug?.().radialTarget === null`, 4000, 'road radial dismissed');

    // road left chip edge, far right chip edge, door center all open radial; just outside chip & under wing do not
    for (const [tag, pt] of [
      ['road-left-edge', [Math.round(roadHit.chip.x + 4), roadMidY]],
      ['road-far-right-edge', [Math.round(roadHit.chip.x + roadHit.chip.w - 4), roadMidY]],
      ['road-door-center', center(roadHit)],
    ]) {
      await b.clickLogical(pt[0], pt[1]);
      await b.waitUntil(`window.__uiHitDebug?.().radialTarget === 'road'`, 4000, `radial from ${tag}`);
      await b.clickLogical(20, 20);
      await b.waitUntil(`window.__uiHitDebug?.().radialTarget === null`, 4000, `dismiss after ${tag}`);
    }
    await b.clickLogical(Math.round(roadHit.chip.x + roadHit.chip.w + 6), roadMidY);
    assert.equal((await b.dbg()).radialTarget, null, 'outside right of road chip does not trigger hit');
    await b.clickLogical(Math.round(roadHit.chip.x + 4), Math.round(roadHit.y + roadHit.h - 6));
    assert.equal((await b.dbg()).radialTarget, null, 'empty street below road chip wing does not trigger hit');

    // 2) witch-road right chip edge at exact Astra repro (970, 409): hover + click -> cancel at 0 cost
    await b.hoverLogical(970, 409);
    assert.equal((await b.dbg()).hover, 'scene:witch-road', 'hovering (970, 409) highlights scene:witch-road');
    assert.equal(await b.evalJs(`document.getElementById('game').style.cursor`), 'pointer');
    await b.clickLogical(970, 409);
    await b.waitUntil(`window.__uiHitDebug?.().radialTarget === 'witch-road'`, 4000, 'witch-road radial from (970,409)');
    await b.clickHit('radial:market-witch');
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'confirm market-witch cancel');
    await b.clickHit('confirm-cancel');
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'cancel market-witch');
    assert.equal((await b.dbg()).elapsed, 0);
    assert.equal((await b.dbg()).firstEntrance, null);
    await b.clickLogical(20, 20);
    await b.waitUntil(`window.__uiHitDebug?.().radialTarget === null`, 4000, 'witch-road radial dismissed');

    for (const [tag, pt] of [
      ['witch-left-edge', [Math.round(witchRoadHit.chip.x + 4), witchMidY]],
      ['witch-far-right-edge', [Math.round(witchRoadHit.chip.x + witchRoadHit.chip.w - 4), witchMidY]],
      ['witch-door-center', center(witchRoadHit)],
    ]) {
      await b.clickLogical(pt[0], pt[1]);
      await b.waitUntil(`window.__uiHitDebug?.().radialTarget === 'witch-road'`, 4000, `radial from ${tag}`);
      await b.clickLogical(20, 20);
      await b.waitUntil(`window.__uiHitDebug?.().radialTarget === null`, 4000, `dismiss after ${tag}`);
    }

    // Enter Route B via witch-road right chip edge (970, 409) -> radial -> confirm (1 hour)
    await b.clickLogical(970, 409);
    await b.waitUntil(`window.__uiHitDebug?.().radialTarget === 'witch-road'`, 4000, 'witch-road radial enter B');
    await b.clickHit('radial:market-witch');
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'confirm enter B');
    await b.clickHit('confirm-ok');
    await b.waitUntil(
      `window.__uiHitDebug?.().position === 'witch' && window.__uiHitDebug?.().dialogKind === null`,
      4000,
      'arrived witch from chip right edge'
    );
    assert.equal((await b.dbg()).firstEntrance, 'B');
    assert.equal((await b.dbg()).elapsed, 1);

    // Ask witch -> v04-scene portrait dialogue (or fallback result) & Clue Board mark `witch-claim` as 说法 (NOT 事实), 0 identity sources
    await b.clickHit('scene:witch');
    await b.waitUntil(`window.__uiHitDebug?.().radialTarget === 'witch'`, 4000, 'witch radial');
    await b.clickHit('radial:ask-witch');
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'confirm ask-witch');
    await b.clearTextLog();
    await b.clickHit('confirm-ok');
    await b.waitUntil(
      `window.__uiHitDebug?.().dialogKind === 'v04-scene' || window.__uiHitDebug?.().dialogKind === 'result'`,
      4000,
      'scene/result ask-witch'
    );
    const witchOut = await b.dbg();
    if (witchOut.dialogKind === 'v04-scene') {
      assert.equal(witchOut.scenePlayer.presentationStyle, 'overhead-speech', 'ask-witch plays scene-NPC speech until official full-body witch asset exists');
      assert.equal(witchOut.scenePlayer.speakerId, 'witch');
      assert.equal(witchOut.scenePlayer.speakerLabel, '魔女');
      await sleep(120);
      await b.clickHit('scene-play:skip');
    } else {
      const witchResText = await b.readTextLog();
      assert.ok(witchResText.allFill.includes('[说法]'), 'witch testimony result tagged as [说法]');
      assert.ok(!witchResText.allFill.includes('[事实]'), 'witch testimony result never tagged as [事实]');
      await b.clickHit('result-back');
    }
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'after ask-witch');

    await b.clearTextLog();
    await b.clickHit('journal');
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal'`, 4000, 'journal/board after ask-witch');
    const jWitch = await b.dbg();
    if (jWitch.boardState) {
      const witchCard = jWitch.boardState.cards.find(c => c.id === 'witch-claim');
      assert.ok(witchCard, 'Clue Board contains witch-claim');
      assert.equal(witchCard.kind, 'claim', 'witch-claim marked as claim (说法), never fact');
      assert.equal(jWitch.boardState.claimCount, 1);
      assert.equal(jWitch.boardState.factCount, 0);
      assert.deepEqual(jWitch.verifiedSources, []);
    } else {
      assert.equal(jWitch.journalEntry.id, 'witch-claim');
      assert.equal(jWitch.journalEntry.kind, 'claim');
      assert.equal(jWitch.journalEntry.isClaim, true);
      assert.equal(jWitch.journalEntry.isFact, false);
      assert.equal(jWitch.journalEntry.mediaBadge, '人物说法');
      assert.deepEqual(jWitch.verifiedSources, []);
    }
    await b.clickHit('modal-close');
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'close witch journal/board');

    // Travel witch -> broker via scene hotspot (`scene:road` -> `radial:witch-broker`)
    await b.travelScene('road', 'witch-broker', 'broker');
    assert.equal((await b.dbg()).firstEntrance, 'B');

    // Before read-ledger, trace-ticket is not shown on clerk
    await b.clickHit('scene:clerk');
    await b.waitUntil(`window.__uiHitDebug?.().radialTarget === 'clerk'`, 4000, 'clerk radial before ledger');
    assert.equal((await b.dbg()).hits.find(h => h.id === 'radial:trace-ticket'), undefined, 'trace-ticket hidden before read-ledger');
    await b.clickHit('radial:dismiss');

    // Read ledger -> v04-scene thought beats & Clue Board 3 read-only columns (总栏, 现银栏, 兑票栏) rendered on WebGL canvas, zero section hits, no fabricated sources
    await b.clickHit('scene:ledger');
    await b.waitUntil(`window.__uiHitDebug?.().radialTarget === 'ledger'`, 4000, 'ledger radial');
    await b.clickHit('radial:read-ledger');
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'confirm read-ledger');
    await b.clearTextLog();
    await b.clickHit('confirm-ok');
    await b.waitUntil(
      `window.__uiHitDebug?.().dialogKind === 'v04-scene' || window.__uiHitDebug?.().dialogKind === 'result'`,
      4000,
      'scene/result read-ledger'
    );
    const ledgerOut = await b.dbg();
    if (ledgerOut.dialogKind === 'v04-scene') {
      assert.equal(ledgerOut.scenePlayer.presentationStyle, 'thought', 'read-ledger plays investigator thought');
      assert.equal(ledgerOut.scenePlayer.speakerId, 'investigator');
      await sleep(120);
      await b.clickHit('scene-play:skip');
    } else {
      const ledgerResText = await b.readTextLog();
      assert.deepEqual(
        ledgerOut.resultSections.map(s => s.label),
        ['总栏', '现银栏', '兑票栏'],
        'result modal exposes 3 read-only ledger sections'
      );
      assert.ok(
        ledgerResText.allFill.includes('总栏') &&
          ledgerResText.allFill.includes('现银栏') &&
          ledgerResText.allFill.includes('兑票栏'),
        'all 3 ledger columns drawn on WebGL result canvas'
      );
      assert.ok(
        !ledgerOut.hits.some(h => /section|总栏|现银|兑票/.test(h.id) || /总栏|现银|兑票/.test(h.label || '')),
        'ledger columns register zero clickable hit boxes (strictly read-only)'
      );
      await b.clickHit('result-back');
    }
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'after read-ledger');

    // Verify Clue Board (or fallback Journal) renders 3 read-only ledger columns & exact source counts (2 entries, 2 unique sources)
    await b.clearTextLog();
    await b.clickHit('journal');
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal'`, 4000, 'journal/board on ledger');
    let jLedger = await b.dbg();
    if (jLedger.boardState) {
      if (jLedger.boardState.selectedCardId !== 'ledger-read') {
        await b.clickHit('board:card:ledger-read');
        await b.waitUntil(`window.__uiHitDebug?.().boardState?.selectedCardId === 'ledger-read'`, 4000, 'select ledger-read card');
        jLedger = await b.dbg();
      }
      const jLedgerText = await b.readTextLog();
      const ledgerCard = jLedger.boardState.cards.find(c => c.id === 'ledger-read');
      assert.ok(ledgerCard && ledgerCard.kind === 'fact', 'ledger-read is a fact card on Clue Board');
      assert.deepEqual(
        jLedger.boardState.selectedCardSections.map(s => s.label),
        ['总栏', '现银栏', '兑票栏'],
        'Clue Board exposes 3 read-only ledger sections'
      );
      assert.ok(
        jLedgerText.allMeasure.includes('总栏') &&
          jLedgerText.allMeasure.includes('现银栏') &&
          jLedgerText.allMeasure.includes('兑票栏') &&
          jLedgerText.allMeasure.includes('同页只读分栏'),
        `Clue Board draws all 3 read-only ledger columns on WebGL canvas, got: ${jLedgerText.allMeasure.slice(0, 300)}`
      );
      assert.ok(
        !jLedger.hits.some(h => /section|总栏|现银|兑票/.test(h.id) || /总栏|现银|兑票/.test(h.label || '')),
        'Clue Board ledger columns register zero clickable hit boxes (strictly read-only)'
      );
      assert.equal(jLedger.boardState.cards.length, 2, '3 columns do not add extra evidence cards');
      assert.equal(jLedger.boardState.uniqueSourceCount, 2, '3 columns do not fabricate extra sources');
      assert.equal(jLedger.boardState.factCount, 1);
      assert.equal(jLedger.boardState.claimCount, 1);
    } else {
      const jLedgerText = await b.readTextLog();
      assert.equal(jLedger.journalEntry.id, 'ledger-read');
      assert.equal(jLedger.journalEntry.isFact, true);
      assert.deepEqual(jLedger.journalEntry.sections.map(s => s.label), ['总栏', '现银栏', '兑票栏']);
      assert.ok(
        jLedgerText.allMeasure.includes('总栏') &&
          jLedgerText.allMeasure.includes('现银栏') &&
          jLedgerText.allMeasure.includes('兑票栏') &&
          jLedgerText.allMeasure.includes('同页只读分栏'),
        `journal draws all 3 read-only ledger columns on WebGL canvas, got: ${jLedgerText.allMeasure.slice(0, 300)}`
      );
      assert.ok(
        !jLedger.hits.some(h => /section|总栏|现银|兑票/.test(h.id) || /总栏|现银|兑票/.test(h.label || '')),
        'journal ledger columns register zero clickable hit boxes (strictly read-only)'
      );
      assert.equal(jLedger.evidenceSummary.totalCount, 2, '3 columns do not add extra evidence entries');
      assert.equal(jLedger.evidenceSummary.uniqueSourceCount, 2, '3 columns do not fabricate extra sources');
      assert.equal(jLedger.evidenceSummary.factCount, 1);
      assert.equal(jLedger.evidenceSummary.claimCount, 1);
    }
    await b.clickHit('modal-close');
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'close ledger journal/board');

    // Follow 辛七 ticket number to clerk (`trace-ticket`) -> unlocks lodging
    await b.doSceneAction('clerk', 'trace-ticket');
    assert.ok((await b.dbg()).minimapNodes.some(n => n.id === 'lodging'), 'trace-ticket unlocks lodging');

    // Lodging + 2-source identity verification gate
    await b.travelMap('lodging');
    await b.doSceneAction('contract', 'show-contract');
    await b.doSceneAction('hero', 'compare-archive');
    await b.doSceneAction('hero', 'read-wrist');
    await b.clickHit('scene:hero');
    await b.waitUntil(`window.__uiHitDebug?.().radialTarget === 'hero'`, 4000, 'hero radial single source');
    await b.clickHit('radial:confirm-identity');
    await sleep(100);
    assert.equal((await b.dbg()).dialogKind, null, 'confirm-identity stays locked with only 1 identity source');
    await b.clickHit('radial:dismiss');

    await b.travelMap('clinic');
    await b.doSceneAction('medic', 'check-clinic');
    await b.travelMap('lodging');
    await b.doSceneAction('hero', 'confirm-identity');
    assert.equal((await b.dbg()).identityConfirmed, true);

    // Route B Regular Delivery (`settle-one`, 18h / 64pts)
    await b.travelMap('clinic');
    await b.travelMap('market');
    await b.doSceneAction('scale', 'invite-parties');
    await b.clickHit('scene:scale');
    await b.waitUntil(`window.__uiHitDebug?.().radialTarget === 'scale'`, 4000, 'scale radial B regular');
    assert.equal((await b.dbg()).hits.find(h => h.id === 'radial:settle-two'), undefined, 'uninvestigated 2-tael hidden');
    await b.confirmSettlement('settle-one');

    const bReg = await b.dbg();
    assert.equal(bReg.firstEntrance, 'B');
    assert.equal(bReg.elapsed, 18);
    assert.equal(bReg.settlementColumns.find(c => c.id === 'baseScore').valueText, '70');
    assert.equal(bReg.settlementColumns.find(c => c.id === 'totalScore').valueText, '64');
    assert.ok(!(bReg.settlementOutcomeLines || []).join(' ').includes('原先实收一两'), 'unverified 1-tael not leaked');
    summary.routeBRegular = {
      firstEntrance: bReg.firstEntrance,
      elapsed: bReg.elapsed,
      baseScore: bReg.settlementColumns.find(c => c.id === 'baseScore').valueText,
      totalScore: bReg.settlementColumns.find(c => c.id === 'totalScore').valueText,
    };

    // Route B Complete Delivery (`settle-two`, 25h / 70pts) via minimap + touch
    await b.clickHit('v03:restart', true);
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().position === 'market' && window.__uiHitDebug?.().elapsed === 0`, 5000, 'restarted for B complete');

    // Enter B via minimap click (`map:node:witch`) using touch!
    await b.travelMap('witch', true);
    assert.equal((await b.dbg()).firstEntrance, 'B');
    await b.doSceneAction('witch', 'ask-witch', { useTouch: true });
    await b.travelMap('broker', true);
    await b.doSceneAction('ledger', 'read-ledger', { useTouch: true });
    await b.doSceneAction('clerk', 'trace-ticket', { useTouch: true });
    await b.doSceneAction('register', 'check-seal', { useTouch: true });
    await b.travelMap('lodging', true);
    await b.doSceneAction('contract', 'show-contract', { useTouch: true });
    await b.doSceneAction('hero', 'compare-archive', { useTouch: true });
    await b.doSceneAction('hero', 'read-wrist', { useTouch: true });
    await b.travelMap('clinic', true);
    await b.doSceneAction('medic', 'check-clinic', { useTouch: true });
    await b.travelMap('lodging', true);
    await b.doSceneAction('hero', 'confirm-identity', { useTouch: true });

    // Escort hero to broker, verify-receipt via `accompanying-hero`, check same-source dedup & escort return lock on minimap
    await b.travelMap('broker', true);
    await b.doSceneAction('accompanying-hero', 'verify-receipt', { useTouch: true });
    const escortDbg = await b.dbg();
    assert.equal(escortDbg.minimapNodes.find(n => n.id === 'market').blockedTravel, true, 'escort blocks market on minimap');
    assert.equal(escortDbg.minimapNodes.find(n => n.id === 'witch').blockedTravel, true, 'escort blocks witch on minimap');
    assert.equal(escortDbg.minimapNodes.find(n => n.id === 'lodging').canTravel, true, 'escort allows return to lodging');

    // Verify receipt-verified & ledger-read share same source on Clue Board (stacked under `payment-ledger`)
    await b.clickHit('journal', true);
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal'`, 4000, 'journal/board on receipt-verified');
    const jRec = await b.dbg();
    if (jRec.boardState) {
      const payCards = jRec.boardState.cards.filter(c => c.source === 'payment-ledger' && c.stackId === 'payment-ledger');
      assert.ok(payCards.some(c => c.id === 'receipt-verified') && payCards.some(c => c.id === 'ledger-read'), 'receipt-verified and ledger-read share payment-ledger source stack');
      assert.equal(payCards.length, 2, 'receipt-verified and ledger-read form a 2-card same-source stack');
    } else {
      assert.equal(jRec.journalEntry.id, 'receipt-verified');
      assert.equal(jRec.journalEntry.sameSourceCount, 2, 'receipt-verified and ledger-read share payment-ledger source');
    }
    await b.clickHit('modal-close', true);
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'close receipt journal/board');

    await b.travelMap('lodging', true);
    await b.doSceneAction('contract', 'agree-price', { useTouch: true });
    await b.travelMap('clinic', true);
    await b.travelMap('market', true);
    await b.doSceneAction('scale', 'invite-parties', { useTouch: true });

    // Preview 1-tael (concession warning) and cancel at 0 cost
    const beforePreviewElapsed = (await b.dbg()).elapsed;
    await b.clickHit('scene:scale', true);
    await b.waitUntil(`window.__uiHitDebug?.().radialTarget === 'scale'`, 4000, 'scale radial B complete');
    await b.clearTextLog();
    await b.clickHit('radial:settle-one', true);
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'preview late 1-tael');
    const previewOneText = await b.readTextLog();
    assert.ok(previewOneText.allFill.includes('少拿一两'), 'late 1-tael confirm shows concession warning');
    await b.clickHit('confirm-cancel', true);
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'cancelled late 1-tael');
    assert.equal((await b.dbg()).elapsed, beforePreviewElapsed, 'cancelling late 1-tael spends 0 time');

    // Confirm 2-tael optimal delivery via touch
    await b.clearTextLog();
    await b.confirmSettlement('settle-two', { useTouch: true, clearLogBeforeComplete: true });

    const bFull = await b.dbg();
    const bFullText = await b.readTextLog();
    assert.equal(bFull.firstEntrance, 'B');
    assert.equal(bFull.elapsed, 25);
    assert.equal(bFull.parTime, 15);
    assert.equal(bFull.settlementColumns.find(c => c.id === 'baseScore').valueText, '90');
    assert.equal(bFull.settlementColumns.find(c => c.id === 'totalScore').valueText, '70');
    assert.deepEqual(bFull.settlementNotes, [], 'empty-handed B has no settlement notes');
    assert.equal(bFull.settlementLayout.notesBox, null, 'empty-handed B omits notesBox');
    assert.ok(!bFullText.allFill.includes('已留存契文影像'), 'empty-handed B draws no contract photo note');
    assert.deepEqual(
      bFull.handoverSteps.map(s => s.label),
      ['勇者展开原契', '公秤员读约款', '现银二两上秤', '勇者先收银再交契', '自愿送返']
    );
    assert.ok((bFull.settlementOutcomeLines || []).join(' ').includes('仍拒认召唤责任'));
    await assertIsolatedUnchanged(b, 'after Route B regular + complete');
    summary.routeBComplete = {
      firstEntrance: bFull.firstEntrance,
      elapsed: bFull.elapsed,
      baseScore: bFull.settlementColumns.find(c => c.id === 'baseScore').valueText,
      totalScore: bFull.settlementColumns.find(c => c.id === 'totalScore').valueText,
      handoverSteps: bFull.handoverSteps.map(s => s.label),
    };
    await ctxB.dispose();
    openContexts.pop();

    // =========================================================================
    // CONTEXT 2: Old Route A Regression (Minimap + Scene Exit A, Save/Reload,
    //            Regular 1-tael 15h/70pts, Optimal 2-tael 23h/74pts, Repeat Contract)
    // =========================================================================
    const ctxA = await openIsolatedContext(browserCdp, debugOrigin, launched.browserWsUrl, errors, { captureText: true });
    openContexts.push(ctxA);
    const a = ctxA.driver;

    await ctxA.cdp.send('Page.navigate', { url: `${origin}/` });
    await a.waitUntil(`window.__uiHitDebug?.().dialogKind === 'home' && window.__uiHitDebug?.().inputReady === true`, 6000, 'ctxA home');
    await seedIsolatedKeys(a);
    await a.clickHit('home-desire-self-interested');
    await a.waitUntil(
      `location.search.includes('desire=self-interested') && window.__uiHitDebug?.().mode === 'v04-desire' && window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true`,
      8000,
      'ctxA entered'
    );

    // Missing-identity invite-parties stays locked with non-leaking reason
    await a.clickHit('scene:scale');
    await a.waitUntil(`window.__uiHitDebug?.().radialTarget === 'scale'`, 4000, 'ctxA scale radial');
    await a.clickHit('radial:invite-parties');
    await sleep(100);
    const lockedA = await a.dbg();
    assert.equal(lockedA.dialogKind, null);
    assert.equal(lockedA.elapsed, 0);
    assert.ok(lockedA.radialReason && lockedA.radialReason.includes('确认身份'));
    await a.clickHit('radial:dismiss');

    // Enter Route A via minimap (`map:node:broker`) -> ask-clerk -> lodging -> show-contract -> save-home & reload
    await a.travelMap('broker');
    assert.equal((await a.dbg()).firstEntrance, 'A');
    await a.doSceneAction('clerk', 'ask-clerk');
    await a.travelMap('lodging');
    await a.doSceneAction('contract', 'show-contract');

    // Save & return home, reload, continue
    await a.clickHit('menu');
    await a.waitUntil(`window.__uiHitDebug?.().dialogKind === 'menu'`, 4000, 'ctxA menu');
    await a.clickHit('menu-save-home');
    await a.waitUntil(`window.__uiHitDebug?.().dialogKind === 'home'`, 4000, 'ctxA home after save');
    await ctxA.cdp.send('Page.navigate', { url: `${origin}/?desire=self-interested` });
    await a.waitUntil(`window.__uiHitDebug?.().dialogKind === 'home' && window.__uiHitDebug?.().inputReady === true`, 6000, 'ctxA reloaded home');
    const contHit = await a.hitById('home-desire-self-interested');
    assert.ok(contHit.label.includes('继续'));
    await a.click(...center(contHit));
    await a.waitUntil(`window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().position === 'lodging'`, 5000, 'ctxA resumed lodging');
    assert.equal((await a.dbg()).elapsed, 5);
    assert.equal((await a.dbg()).firstEntrance, 'A');

    // Complete Route A Regular (15h / 70pts)
    await a.doSceneAction('hero', 'compare-archive');
    await a.doSceneAction('hero', 'read-wrist');
    await a.travelMap('clinic');
    await a.doSceneAction('medic', 'check-clinic');
    await a.travelMap('lodging');
    await a.doSceneAction('hero', 'confirm-identity');
    await a.travelMap('clinic');
    await a.travelMap('market');
    await a.doSceneAction('scale', 'invite-parties');
    await a.clickHit('scene:scale');
    await a.waitUntil(`window.__uiHitDebug?.().radialTarget === 'scale'`, 4000, 'ctxA scale settle-one');
    await a.confirmSettlement('settle-one');
    const aReg = await a.dbg();
    assert.equal(aReg.firstEntrance, 'A');
    assert.equal(aReg.elapsed, 15);
    assert.equal(aReg.settlementColumns.find(c => c.id === 'totalScore').valueText, '70');
    summary.routeARegular = {
      firstEntrance: aReg.firstEntrance,
      elapsed: aReg.elapsed,
      totalScore: aReg.settlementColumns.find(c => c.id === 'totalScore').valueText,
    };

    // Route A Optimal (23h / 74pts) via scene hotspot exit `scene:road` + touch
    await a.clickHit('v03:restart', true);
    await a.waitUntil(`window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().elapsed === 0`, 5000, 'ctxA restart');
    await a.travelScene('road', 'market-broker', 'broker', true);
    await a.doSceneAction('clerk', 'ask-clerk', { useTouch: true });
    await a.doSceneAction('ledger', 'read-ledger', { useTouch: true });
    await a.doSceneAction('register', 'check-seal', { useTouch: true });
    await a.travelMap('lodging', true);
    await a.doSceneAction('contract', 'show-contract', { useTouch: true });
    await a.doSceneAction('hero', 'compare-archive', { useTouch: true });
    await a.doSceneAction('hero', 'read-wrist', { useTouch: true });
    await a.travelMap('clinic', true);
    await a.doSceneAction('medic', 'check-clinic', { useTouch: true });
    await a.travelMap('lodging', true);
    await a.doSceneAction('hero', 'confirm-identity', { useTouch: true });
    await a.travelMap('broker', true);
    await a.doSceneAction('accompanying-hero', 'verify-receipt', { useTouch: true });
    await a.travelMap('lodging', true);
    await a.doSceneAction('contract', 'agree-price', { useTouch: true });
    await a.travelMap('clinic', true);
    await a.travelMap('market', true);
    await a.doSceneAction('scale', 'invite-parties', { useTouch: true });
    await a.clickHit('scene:scale', true);
    await a.waitUntil(`window.__uiHitDebug?.().radialTarget === 'scale'`, 4000, 'ctxA scale settle-two');
    await a.confirmSettlement('settle-two', { useTouch: true });
    const aOpt = await a.dbg();
    assert.equal(aOpt.firstEntrance, 'A');
    assert.equal(aOpt.elapsed, 23);
    assert.equal(aOpt.settlementColumns.find(c => c.id === 'totalScore').valueText, '74');
    await assertIsolatedUnchanged(a, 'after Route A regular + optimal');
    summary.routeAOptimal = {
      firstEntrance: aOpt.firstEntrance,
      elapsed: aOpt.elapsed,
      totalScore: aOpt.settlementColumns.find(c => c.id === 'totalScore').valueText,
    };
    await ctxA.dispose();
    openContexts.pop();

    // =========================================================================
    // CONTEXT 3: Old S1 Independent Save Continuation (`desire-s1-saves.json`)
    // =========================================================================
    const ctxS1 = await openIsolatedContext(browserCdp, debugOrigin, launched.browserWsUrl, errors, { captureText: true });
    openContexts.push(ctxS1);
    const s1 = ctxS1.driver;

    await ctxS1.cdp.send('Page.navigate', { url: `${origin}/` });
    await s1.waitUntil(`window.__uiHitDebug?.().dialogKind === 'home' && window.__uiHitDebug?.().inputReady === true`, 6000, 'ctxS1 home');

    // 3a. legacy.active (v04-desire-s1 at lodging, elapsed 7, firstEntrance A) -> resumes upgraded in place to desire-s2
    await seedIsolatedKeys(s1, {
      [V04_KEY]: s1Fixtures.active,
      [V04_HOME_KEY]: 'saved',
    });
    await ctxS1.cdp.send('Page.navigate', { url: `${origin}/?desire=self-interested` });
    await s1.waitUntil(`window.__uiHitDebug?.().dialogKind === 'home' && window.__uiHitDebug?.().inputReady === true`, 6000, 'ctxS1 active home');
    const s1ContBtn = await s1.hitById('home-desire-self-interested');
    assert.ok(s1ContBtn.label.includes('继续'), 'S1 active save shows Continue button');
    await s1.click(...center(s1ContBtn));
    await s1.waitUntil(`window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().position === 'lodging'`, 6000, 'ctxS1 active resumed');

    const s1ActiveDbg = await s1.dbg();
    assert.equal(s1ActiveDbg.configId, 'desire-s2', 'S1 active save upgraded in place to desire-s2');
    assert.equal(s1ActiveDbg.elapsed, 7);
    assert.equal(s1ActiveDbg.firstEntrance, 'A');
    assert.ok(s1ActiveDbg.minimapNodes.some(n => n.id === 'witch'), 'upgraded S1 active save exposes witch on minimap');

    // Open Clue Board (or Journal) on upgraded S1 active save -> ledger-read has 3 read-only columns!
    await s1.clickHit('journal');
    await s1.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal'`, 4000, 'ctxS1 journal/board');
    let s1J = await s1.dbg();
    if (s1J.boardState) {
      if (s1J.boardState.selectedCardId !== 'ledger-read') {
        await s1.clickHit('board:card:ledger-read');
        await s1.waitUntil(`window.__uiHitDebug?.().boardState?.selectedCardId === 'ledger-read'`, 4000, 'ctxS1 select ledger-read');
        s1J = await s1.dbg();
      }
      assert.equal(s1J.boardState.selectedCardId, 'ledger-read');
      assert.deepEqual(s1J.boardState.selectedCardSections.map(s => s.label), ['总栏', '现银栏', '兑票栏']);
    } else {
      // ledger-read is index 0 (evidence: ['ledger-read', 'clerk-lead', 'contract-terms'])
      await s1.clickHit('proof-prev');
      await s1.clickHit('proof-prev');
      await sleep(100);
      s1J = await s1.dbg();
      assert.equal(s1J.journalEntry.id, 'ledger-read');
      assert.deepEqual(s1J.journalEntry.sections.map(s => s.label), ['总栏', '现银栏', '兑票栏']);
    }
    await s1.clickHit('modal-close');
    await s1.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'ctxS1 close journal/board');

    // Also verify repeat show-contract from S1 active save draws contract terms (not "已完成")
    await s1.clickHit('scene:contract', true);
    await s1.waitUntil(`window.__uiHitDebug?.().radialTarget === 'contract'`, 4000, 'ctxS1 contract radial');
    await s1.clickHit('radial:show-contract', true);
    await s1.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'ctxS1 confirm repeat contract');
    await s1.clearTextLog();
    await s1.clickHit('confirm-ok', true);
    await s1.waitUntil(
      `window.__uiHitDebug?.().dialogKind === 'v04-scene' || window.__uiHitDebug?.().dialogKind === 'result'`,
      4000,
      'ctxS1 scene/result repeat contract'
    );
    const repDbg = await s1.dbg();
    if (repDbg.dialogKind === 'v04-scene') {
      assert.equal(repDbg.scenePlayer.actionId, 'show-contract');
      const beatTexts = [repDbg.scenePlayer.fullText];
      if (repDbg.scenePlayer.beatCount > 1) {
        await sleep(160);
        await s1.clickHit('scene-play:advance', true);
        let cur = await s1.dbg();
        if (cur.scenePlayer?.beatIndex === 0) {
          await sleep(160);
          await s1.clickHit('scene-play:advance', true);
          cur = await s1.dbg();
        }
        if (cur.scenePlayer?.fullText) beatTexts.push(cur.scenePlayer.fullText);
      }
      const joined = beatTexts.join(' ');
      assert.ok(joined.includes('签') && joined.includes('三两'), `repeat show-contract scene speaks contract terms, got: ${joined}`);
      assert.ok(!joined.includes('已完成'), 'repeat show-contract never falls back to 已完成');
      await sleep(140);
      await s1.clickHit('scene-play:skip', true);
    } else {
      const repText = await s1.readTextLog();
      assert.ok(repText.fillBody.includes('魔女签名') && repText.fillBody.includes('报酬三两'), 'repeat show-contract renders contract terms');
      assert.ok(!repText.fillBody.includes('已完成'), 'repeat show-contract never falls back to 已完成');
      await s1.clickHit('result-back', true);
    }
    await s1.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'ctxS1 after repeat contract');

    // Finish S1 active run to settlement
    await s1.doSceneAction('hero', 'compare-archive');
    await s1.doSceneAction('hero', 'read-wrist');
    await s1.travelMap('clinic');
    await s1.doSceneAction('medic', 'check-clinic');
    await s1.travelMap('lodging');
    await s1.doSceneAction('hero', 'confirm-identity');
    await s1.travelMap('clinic');
    await s1.travelMap('market');
    await s1.doSceneAction('scale', 'invite-parties');
    await s1.clickHit('scene:scale');
    await s1.waitUntil(`window.__uiHitDebug?.().radialTarget === 'scale'`, 4000, 'ctxS1 scale settle');
    await s1.confirmSettlement('settle-one');
    const s1Settled = await s1.dbg();
    assert.equal(s1Settled.firstEntrance, 'A');
    assert.equal(s1Settled.phase, 'complete');

    // 3b. legacy.fresh (v04-desire-s1 at market, revision 0) -> opens dual-entry & allows taking Entry B
    await seedIsolatedKeys(s1, { [V04_KEY]: s1Fixtures.fresh, [V04_HOME_KEY]: null });
    await ctxS1.cdp.send('Page.navigate', { url: `${origin}/?desire=self-interested` });
    await s1.waitUntil(`window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().position === 'market'`, 6000, 'ctxS1 fresh loaded');
    await s1.travelScene('witch-road', 'market-witch', 'witch');
    const s1FreshB = await s1.dbg();
    assert.equal(s1FreshB.firstEntrance, 'B');
    assert.equal(s1FreshB.configId, 'desire-s2');

    // 3c. legacy.one (completed v04-desire-s1 report) -> preserves original desire-s1 config & score 70
    await seedIsolatedKeys(s1, { [V04_KEY]: s1Fixtures.one, [V04_HOME_KEY]: null });
    await ctxS1.cdp.send('Page.navigate', { url: `${origin}/?desire=self-interested` });
    await s1.waitUntil(`window.__uiHitDebug?.().dialogKind === 'complete' && window.__uiHitDebug?.().inputReady === true`, 6000, 'ctxS1 completed loaded');
    const s1OneDbg = await s1.dbg();
    assert.equal(s1OneDbg.configId, 'desire-s1', 'completed S1 report preserves desire-s1 configId');
    assert.equal(s1OneDbg.settlementColumns.find(c => c.id === 'totalScore').valueText, '70');
    await assertIsolatedUnchanged(s1, 'after all S1 save continuation checks');
    summary.s1SaveContinuation = {
      activeUpgradedConfigId: s1ActiveDbg.configId,
      activeSettledElapsed: s1Settled.elapsed,
      freshEnteredB: s1FreshB.firstEntrance,
      completedPreservedConfigId: s1OneDbg.configId,
      completedPreservedScore: s1OneDbg.settlementColumns.find(c => c.id === 'totalScore').valueText,
    };
    await ctxS1.dispose();
    openContexts.pop();

    // =========================================================================
    // CONTEXT 4: Narrow-Screen Real Touch Chip-Hit QA (390x844 & 844x390)
    // =========================================================================
    const ctxTouch = await openIsolatedContext(browserCdp, debugOrigin, launched.browserWsUrl, errors);
    openContexts.push(ctxTouch);
    const t = ctxTouch.driver;

    await ctxTouch.cdp.send('Page.navigate', { url: `${origin}/` });
    await t.waitUntil(`window.__uiHitDebug?.().dialogKind === 'home' && window.__uiHitDebug?.().inputReady === true`, 6000, 'ctxTouch home');
    await seedIsolatedKeys(t);

    // 4a. Portrait 390x844 real touch
    await t.setViewport(390, 844, { mobile: true, deviceScaleFactor: 2 });
    await ctxTouch.cdp.send('Page.navigate', { url: `${origin}/?desire=self-interested` });
    await t.waitUntil(
      `window.__uiHitDebug?.().mode === 'v04-desire' && window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true`,
      8000,
      '390x844 desire ready'
    );
    const pRoad = await t.hitById('scene:road');
    const pWitch = await t.hitById('scene:witch-road');
    const pRoadMidY = pRoad.chip.y + pRoad.chip.h / 2;
    const pWitchMidY = pWitch.chip.y + pWitch.chip.h / 2;

    // Portrait: tap road right chip edge (536, 409) -> confirm -> cancel (0 cost)
    await t.clickLogical(536, 409, true);
    await t.waitUntil(`window.__uiHitDebug?.().radialTarget === 'road'`, 4000, '390x844 road radial (536,409)');
    await t.clickHit('radial:market-broker', true);
    await t.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, '390x844 road confirm');
    await t.clickHit('confirm-cancel', true);
    await t.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, '390x844 road cancel');
    assert.equal((await t.dbg()).elapsed, 0);
    assert.equal((await t.dbg()).firstEntrance, null);
    await t.clickLogical(20, 20, true); // dismiss radial
    await t.waitUntil(`window.__uiHitDebug?.().radialTarget === null`, 4000, '390x844 dismiss road radial');

    // Portrait: tap road left chip edge & door center; witch-road left chip edge & door center
    await t.clickLogical(pRoad.chip.x + 8, pRoadMidY, true);
    await t.waitUntil(`window.__uiHitDebug?.().radialTarget === 'road'`, 4000, '390x844 road left chip');
    await t.clickLogical(...center(pRoad), true);
    await t.waitUntil(`window.__uiHitDebug?.().radialTarget === null`, 4000, '390x844 road door center toggle');

    await t.clickLogical(pWitch.chip.x + 8, pWitchMidY, true);
    await t.waitUntil(`window.__uiHitDebug?.().radialTarget === 'witch-road'`, 4000, '390x844 witch left chip');
    await t.clickLogical(...center(pWitch), true);
    await t.waitUntil(`window.__uiHitDebug?.().radialTarget === null`, 4000, '390x844 witch door center toggle');

    // Portrait: tap witch-road right chip edge (970, 409) -> confirm -> arrive witch (1 hour)
    await t.clickLogical(970, 409, true);
    await t.waitUntil(`window.__uiHitDebug?.().radialTarget === 'witch-road'`, 4000, '390x844 witch radial (970,409)');
    await t.clickHit('radial:market-witch', true);
    await t.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, '390x844 witch confirm');
    await t.clickHit('confirm-ok', true);
    await t.waitUntil(
      `window.__uiHitDebug?.().position === 'witch' && window.__uiHitDebug?.().dialogKind === null`,
      4000,
      '390x844 arrived witch'
    );
    assert.equal((await t.dbg()).elapsed, 1);
    assert.equal((await t.dbg()).firstEntrance, 'B');

    // 4b. Landscape 844x390 real touch (fresh market run)
    await t.setViewport(844, 390, { mobile: true, deviceScaleFactor: 2 });
    await seedIsolatedKeys(t);
    await ctxTouch.cdp.send('Page.navigate', { url: `${origin}/?desire=self-interested` });
    await t.waitUntil(
      `window.__uiHitDebug?.().mode === 'v04-desire' && window.__uiHitDebug?.().position === 'market' && window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true`,
      8000,
      '844x390 desire ready'
    );
    const lRoad = await t.hitById('scene:road');
    const lWitch = await t.hitById('scene:witch-road');
    const lRoadMidY = lRoad.chip.y + lRoad.chip.h / 2;
    const lWitchMidY = lWitch.chip.y + lWitch.chip.h / 2;

    // Landscape: tap witch-road right chip edge (970, 409) -> confirm -> cancel (0 cost)
    await t.clickLogical(970, 409, true);
    await t.waitUntil(`window.__uiHitDebug?.().radialTarget === 'witch-road'`, 4000, '844x390 witch radial (970,409)');
    await t.clickHit('radial:market-witch', true);
    await t.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, '844x390 witch confirm');
    await t.clickHit('confirm-cancel', true);
    await t.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, '844x390 witch cancel');
    assert.equal((await t.dbg()).elapsed, 0);
    assert.equal((await t.dbg()).firstEntrance, null);
    await t.clickLogical(20, 20, true);
    await t.waitUntil(`window.__uiHitDebug?.().radialTarget === null`, 4000, '844x390 dismiss witch radial');

    // Landscape: tap witch-road far right edge & door center; road left chip edge & door center
    await t.clickLogical(lWitch.chip.x + lWitch.chip.w - 6, lWitchMidY, true);
    await t.waitUntil(`window.__uiHitDebug?.().radialTarget === 'witch-road'`, 4000, '844x390 witch far right chip');
    await t.clickLogical(...center(lWitch), true);
    await t.waitUntil(`window.__uiHitDebug?.().radialTarget === null`, 4000, '844x390 witch door center toggle');

    await t.clickLogical(lRoad.chip.x + 6, lRoadMidY, true);
    await t.waitUntil(`window.__uiHitDebug?.().radialTarget === 'road'`, 4000, '844x390 road left chip');
    await t.clickLogical(...center(lRoad), true);
    await t.waitUntil(`window.__uiHitDebug?.().radialTarget === null`, 4000, '844x390 road door center toggle');

    // Landscape: tap road right chip edge (536, 409) -> confirm -> arrive broker (1 hour)
    await t.clickLogical(536, 409, true);
    await t.waitUntil(`window.__uiHitDebug?.().radialTarget === 'road'`, 4000, '844x390 road radial (536,409)');
    await t.clickHit('radial:market-broker', true);
    await t.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, '844x390 road confirm');
    await t.clickHit('confirm-ok', true);
    await t.waitUntil(
      `window.__uiHitDebug?.().position === 'broker' && window.__uiHitDebug?.().dialogKind === null`,
      4000,
      '844x390 arrived broker'
    );
    assert.equal((await t.dbg()).elapsed, 1);
    assert.equal((await t.dbg()).firstEntrance, 'A');
    await assertIsolatedUnchanged(t, 'after 390x844 and 844x390 touch chip QA');

    summary.chipHitQa = {
      desktopMouse1440x810: { roadRepro: [536, 409], witchRepro: [970, 409], cancelCost: 0, confirmCost: 1 },
      mobileTouch390x844: { cancelCost: 0, confirmDestination: 'witch', confirmCost: 1 },
      mobileTouch844x390: { cancelCost: 0, confirmDestination: 'broker', confirmCost: 1 },
    };
    await ctxTouch.dispose();
    openContexts.pop();

    // =========================================================================
    // CONTEXT 5: S3 I06 Ledger-Photo-Only (22h / 76pts, NO notes, parTime=15)
    //            + Equip Cancel/Confirm, Pre-Read Disabled Reasons, Unselected
    //            Camera Gate, Mouse/Touch Item Select/Deselect, Radial Cancel
    // =========================================================================
    const ctxS3Ledger = await openIsolatedContext(browserCdp, debugOrigin, launched.browserWsUrl, errors, { captureText: true });
    openContexts.push(ctxS3Ledger);
    const l = ctxS3Ledger.driver;

    await ctxS3Ledger.cdp.send('Page.navigate', { url: `${origin}/` });
    await l.waitUntil(`window.__uiHitDebug?.().dialogKind === 'home' && window.__uiHitDebug?.().inputReady === true`, 6000, 'ctxS3Ledger home');
    await seedIsolatedKeys(l);
    await l.clickHit('home-desire-self-interested');
    await l.waitUntil(
      `location.search.includes('desire=self-interested') && window.__uiHitDebug?.().mode === 'v04-desire' && window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true`,
      8000,
      'ctxS3Ledger entered'
    );
    assert.deepEqual(
      await l.evalJs(`Array.from(document.body.children).map(el => el.tagName)`),
      ['CANVAS'],
      'S3 single-canvas WebGL'
    );

    // Default empty-handed + kit hotspot non-overlapping
    const s3Open = await l.dbg();
    assert.equal(s3Open.boxSlots.length, 0, 'S3 starts empty-handed by default');
    assert.equal(s3Open.firstEntrance, null);
    const kitHit = await l.hitById('scene:kit');
    for (const otherId of ['scene:road', 'scene:witch-road', 'scene:scale']) {
      const oh = await l.hitById(otherId);
      assert.ok(!overlaps(kitHit, oh), `kit does not overlap ${otherId}`);
    }

    // Equip camera preview -> cancel at 0 cost -> confirm -> 1x1 I06 (5/5), 0 elapsed, firstEntrance still null
    await l.clickHit('scene:kit');
    await l.waitUntil(`window.__uiHitDebug?.().radialTarget === 'kit'`, 4000, 'kit radial');
    await l.clickHit('radial:equip-camera');
    await l.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm' && window.__uiHitDebug?.().confirmMode === 'pickup'`, 4000, 'equip pickup preview');
    assert.equal((await l.dbg()).pickupPreviewState.fits, true);
    await l.clickHit('confirm-cancel');
    await l.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'cancel equip preview');
    let d5 = await l.dbg();
    assert.equal(d5.boxSlots.length, 0, 'cancelling equip leaves box empty');
    assert.equal(d5.elapsed, 0);
    assert.equal(d5.revision, 0);
    assert.equal(d5.firstEntrance, null);

    await l.clickHit('radial:equip-camera');
    await l.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm' && window.__uiHitDebug?.().confirmMode === 'pickup'`, 4000, 'reopen equip preview');
    await l.clearTextLog();
    await l.clickHit('confirm-ok');
    await l.waitUntil(`window.__uiHitDebug?.().dialogKind === 'result'`, 4000, 'equip result modal');
    const equipText = await l.readTextLog();
    assert.ok(equipText.allFill.includes('即时相机') && equipText.allFill.includes('5/5'), 'equip result displays camera and 5/5 film');
    await l.clickHit('result-back');
    await l.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'back to market after equip');
    d5 = await l.dbg();
    assert.equal(d5.elapsed, 0);
    assert.equal(d5.firstEntrance, null);
    assert.equal(d5.cameraUsesLeft, 5);
    assert.equal(d5.cameraMaxUses, 5);
    assert.equal(d5.boxSlots.length, 1);
    assert.equal(d5.boxSlots[0].itemId, 'I06');
    assert.equal(d5.boxSlots[0].width, 1);
    assert.equal(d5.boxSlots[0].height, 1);
    assert.equal(d5.hits.find(h => h.id === 'scene:kit'), undefined, 'kit disappears after equipping camera');

    // Route B to broker
    await l.travelScene('witch-road', 'market-witch', 'witch');
    await l.doSceneAction('witch', 'ask-witch');
    await l.travelScene('road', 'witch-broker', 'broker');

    // Before read-ledger: shoot-ledger shows backend disabled reason in both radial (touch) & use-picker (Escape restores selectedItem=null)
    await l.clickHit('scene:ledger', true);
    await l.waitUntil(`window.__uiHitDebug?.().radialTarget === 'ledger'`, 4000, 'ledger radial pre-read');
    const preShotHit = await l.hitById('radial:shoot-ledger');
    assert.equal(preShotHit.disabled, true);
    assert.ok(preShotHit.disabledReason && preShotHit.disabledReason.includes('原始材料'));
    await l.clickLogical(...center(preShotHit), true);
    await sleep(100);
    d5 = await l.dbg();
    assert.equal(d5.dialogKind, null, 'disabled pre-read shoot-ledger never opens confirm');
    assert.equal(d5.cameraUsesLeft, 5);
    assert.equal(d5.radialReason, preShotHit.disabledReason);
    await l.clickHit('radial:dismiss', true);

    await l.clickHit('v03:use-picker');
    await l.waitUntil(`window.__uiHitDebug?.().dialogKind === 'use-target-picker'`, 4000, 'use-picker pre-read');
    const prePick = await l.hitById('use-pick:shoot-ledger');
    assert.equal(prePick.disabled, true);
    assert.ok(prePick.disabledReason && prePick.disabledReason.includes('原始材料'));
    await l.clickLogical(...center(prePick));
    await sleep(100);
    assert.equal((await l.dbg()).dialogKind, 'use-target-picker', 'clicking disabled picker entry does nothing');
    await l.key('Escape');
    await l.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'escape closes pre-read use-picker');
    assert.equal((await l.dbg()).selectedItem, null, 'Escape from use-picker restores previous unselected state');

    // Read ledger -> unselected camera gate on scene:ledger
    await l.doSceneAction('ledger', 'read-ledger');
    await l.clickHit('scene:ledger');
    await l.waitUntil(`window.__uiHitDebug?.().radialTarget === 'ledger'`, 4000, 'ledger radial unselected');
    const unselHit = await l.hitById('radial:shoot-ledger');
    assert.equal(unselHit.disabled, true);
    assert.ok(unselHit.disabledReason && unselHit.disabledReason.includes('选中即时相机'));
    await l.clickLogical(...center(unselHit));
    await sleep(100);
    assert.equal((await l.dbg()).dialogKind, null, 'unselected camera never opens confirm or pre-infers tool selection');
    assert.equal((await l.dbg()).selectedItem, null);
    await l.clickHit('radial:dismiss');

    // Mouse & touch select/deselect item:camera-1
    await l.clickHit('item:camera-1', false);
    assert.equal((await l.dbg()).selectedItem, 'camera-1', 'mouse selects camera');
    await l.clickHit('item:camera-1', false);
    assert.equal((await l.dbg()).selectedItem, null, 'mouse deselects camera');
    await l.clickHit('item:camera-1', true);
    assert.equal((await l.dbg()).selectedItem, 'camera-1', 'touch selects camera');
    await l.clickHit('item:camera-1', true);
    assert.equal((await l.dbg()).selectedItem, null, 'touch deselects camera');

    // Select camera -> radial shoot-ledger -> confirm -> CANCEL (0 time, 0 film) -> confirm -> 4/5 film
    const elapsedBeforeLedgerShot = (await l.dbg()).elapsed;
    await l.clickHit('item:camera-1', false);
    await l.clickHit('scene:ledger', false);
    await l.waitUntil(`window.__uiHitDebug?.().radialTarget === 'ledger'`, 4000, 'ledger radial with camera');
    await l.clearTextLog();
    await l.clickHit('radial:shoot-ledger', false);
    await l.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'confirm shoot-ledger');
    const shotConfirmText = await l.readTextLog();
    assert.ok(shotConfirmText.allFill.includes('相纸') && shotConfirmText.allFill.includes('5/5'), 'confirm shows 相纸 and 5/5');
    await l.clickHit('confirm-cancel', false);
    await l.waitUntil(`window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().radialTarget === 'ledger'`, 4000, 'cancelled shoot-ledger');
    d5 = await l.dbg();
    assert.equal(d5.elapsed, elapsedBeforeLedgerShot, 'cancelling shoot-ledger spends 0 time');
    assert.equal(d5.cameraUsesLeft, 5, 'cancelling shoot-ledger spends 0 film');
    assert.equal(d5.selectedItem, 'camera-1', 'cancelling shoot-ledger keeps camera selected');

    // Now confirm shoot-ledger -> plays 1-beat investigator thought + independent film feedback
    await l.clickHit('radial:shoot-ledger', false);
    await l.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 're-confirm shoot-ledger');
    await l.clickHit('confirm-ok', false);
    await l.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 4000, 'scene shoot-ledger');
    const ledgerShotScene = await l.dbg();
    assert.equal(ledgerShotScene.scenePlayer.actionId, 'shoot-ledger');
    assert.equal(ledgerShotScene.scenePlayer.presentationStyle, 'thought');
    assert.equal(ledgerShotScene.scenePlayer.beatCount, 1);
    assert.ok(ledgerShotScene.scenePlayer.fullText.includes('手印和辛七票号'));
    assert.deepEqual(ledgerShotScene.scenePlayer.feedback, ['耗时 1 · 用纸 1 张 · 余 4 张']);
    await sleep(140);
    await l.clickHit('scene-play:skip', false);
    await l.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'after shoot-ledger');
    d5 = await l.dbg();
    assert.equal(d5.cameraUsesLeft, 4, 'shoot-ledger decrements film 5 -> 4');
    assert.equal(d5.elapsed, 5);
    assert.equal(d5.selectedItem, null, 'camera deselects after successful shot');

    // Duplicate shot on ledger stays disabled with 0 cost
    await l.clickHit('v03:use-picker');
    await l.waitUntil(`window.__uiHitDebug?.().dialogKind === 'use-target-picker'`, 4000, 'use-picker after ledger shot');
    const dupLedgerPick = await l.hitById('use-pick:shoot-ledger');
    assert.equal(dupLedgerPick.disabled, true);
    assert.ok(dupLedgerPick.disabledReason && dupLedgerPick.disabledReason.includes('已记入案卷'));
    await l.clickLogical(...center(dupLedgerPick));
    await sleep(100);
    assert.equal((await l.dbg()).cameraUsesLeft, 4);
    assert.equal((await l.dbg()).elapsed, 5);
    await l.clickHit('use-pick:cancel');
    await l.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'closed dup picker');

    // Finish B ledger-photo-only path (22h / 76pts, NO notes)
    await l.doSceneAction('clerk', 'trace-ticket');
    await l.doSceneAction('register', 'check-seal');
    await l.travelMap('lodging');

    // Before show-contract: contract has no pickup & shoot-contract is disabled; hero show-ledger-photo is disabled
    await l.clickHit('scene:contract');
    await l.waitUntil(`window.__uiHitDebug?.().radialTarget === 'contract'`, 4000, 'contract radial pre-show');
    assert.equal((await l.dbg()).hits.find(h => h.id.includes('pickup')), undefined, 'original contract cannot be picked up');
    const preContractShot = await l.hitById('radial:shoot-contract');
    assert.equal(preContractShot.disabled, true);
    assert.ok(preContractShot.disabledReason && preContractShot.disabledReason.includes('原始材料'));
    await l.clickHit('radial:dismiss');

    await l.clickHit('scene:hero');
    await l.waitUntil(`window.__uiHitDebug?.().radialTarget === 'hero'`, 4000, 'hero radial pre-show');
    const preShowPhoto = await l.hitById('radial:show-ledger-photo');
    assert.equal(preShowPhoto.disabled, true);
    assert.ok(preShowPhoto.disabledReason && preShowPhoto.disabledReason.includes('原始材料'));
    await l.clickHit('radial:dismiss');

    await l.doSceneAction('contract', 'show-contract');
    await l.doSceneAction('hero', 'compare-archive');
    await l.doSceneAction('hero', 'read-wrist');
    await l.travelMap('clinic');
    await l.doSceneAction('medic', 'check-clinic');
    await l.travelMap('lodging');
    await l.doSceneAction('hero', 'confirm-identity');
    await l.clickHit('scene:hero');
    await l.waitUntil(`window.__uiHitDebug?.().radialTarget === 'hero'`, 4000, 'hero radial show-ledger-photo');
    await l.clickHit('radial:show-ledger-photo');
    await l.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'confirm show-ledger-photo');
    await l.clickHit('confirm-ok');
    await l.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 4000, 'scene show-ledger-photo');
    const showPhotoScene = await l.dbg();
    assert.equal(showPhotoScene.scenePlayer.actionId, 'show-ledger-photo');
    assert.equal(showPhotoScene.scenePlayer.presentationStyle, 'overhead-speech');
    assert.equal(showPhotoScene.scenePlayer.speakerId, 'hero');
    assert.equal(showPhotoScene.scenePlayer.speakerLabel, '勇者');
    assert.equal(showPhotoScene.scenePlayer.beatCount, 3);
    assert.deepEqual(showPhotoScene.scenePlayer.feedback, []);
    await sleep(140);
    await l.clickHit('scene-play:skip');
    await l.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'after show-ledger-photo');
    await l.doSceneAction('contract', 'agree-price');
    await l.travelMap('clinic');
    await l.travelMap('market');
    await l.doSceneAction('scale', 'invite-parties');
    await l.clearTextLog();
    await l.clickHit('scene:scale');
    await l.waitUntil(`window.__uiHitDebug?.().radialTarget === 'scale'`, 4000, 'scale radial ledger-only');
    await l.confirmSettlement('settle-two', { clearLogBeforeComplete: true });

    const s3LedgerDone = await l.dbg();
    const s3LedgerText = await l.readTextLog();
    assert.equal(s3LedgerDone.firstEntrance, 'B');
    assert.equal(s3LedgerDone.elapsed, 22);
    assert.equal(s3LedgerDone.parTime, 15);
    assert.equal(s3LedgerDone.cameraUsesLeft, 4);
    assert.equal(s3LedgerDone.settlementColumns.find(c => c.id === 'baseScore').valueText, '90');
    assert.equal(s3LedgerDone.settlementColumns.find(c => c.id === 'timeAdjustment').valueText, '-14');
    assert.equal(s3LedgerDone.settlementColumns.find(c => c.id === 'totalScore').valueText, '76');
    assert.deepEqual(s3LedgerDone.settlementNotes, [], 'ledger-photo-only omits notes');
    assert.equal(s3LedgerDone.settlementLayout.notesBox, null, 'ledger-photo-only has no notesBox');
    assert.ok(!s3LedgerText.allFill.includes('已留存契文影像') && !s3LedgerText.allFill.includes('附注：'), 'ledger-photo-only renders no notes text');
    await assertIsolatedUnchanged(l, 'after S3 ledger-photo-only');
    summary.s3RouteBLedgerOnly = {
      elapsed: s3LedgerDone.elapsed,
      parTime: s3LedgerDone.parTime,
      baseScore: s3LedgerDone.settlementColumns.find(c => c.id === 'baseScore').valueText,
      totalScore: s3LedgerDone.settlementColumns.find(c => c.id === 'totalScore').valueText,
      cameraUsesLeft: s3LedgerDone.cameraUsesLeft,
      notes: s3LedgerDone.settlementNotes,
    };
    await ctxS3Ledger.dispose();
    openContexts.pop();

    // =========================================================================
    // CONTEXT 6: S3 I06 Both Photos (23h / 74pts, WITH Original Contract Notes)
    //            + Touch Picker Cancel + Both Photos Displayed in Journal +
    //            Save/Reload Mid-Run + Real Old S2 Saves (`desire-s2-saves.json`)
    // =========================================================================
    const ctxS3Both = await openIsolatedContext(browserCdp, debugOrigin, launched.browserWsUrl, errors, { captureText: true });
    openContexts.push(ctxS3Both);
    const s3 = ctxS3Both.driver;

    await ctxS3Both.cdp.send('Page.navigate', { url: `${origin}/` });
    await s3.waitUntil(`window.__uiHitDebug?.().dialogKind === 'home' && window.__uiHitDebug?.().inputReady === true`, 6000, 'ctxS3Both home');
    await seedIsolatedKeys(s3);
    await s3.clickHit('home-desire-self-interested', true);
    await s3.waitUntil(
      `location.search.includes('desire=self-interested') && window.__uiHitDebug?.().mode === 'v04-desire' && window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true`,
      8000,
      'ctxS3Both entered'
    );

    // Equip camera via touch -> B -> ask-witch -> broker -> read-ledger -> shoot-ledger via touch use-picker
    await s3.doSceneAction('kit', 'equip-camera', { useTouch: true });
    await s3.travelMap('witch', true);
    await s3.doSceneAction('witch', 'ask-witch', { useTouch: true });
    await s3.travelMap('broker', true);
    await s3.doSceneAction('ledger', 'read-ledger', { useTouch: true });
    await s3.clickHit('v03:use-picker', true);
    await s3.waitUntil(`window.__uiHitDebug?.().dialogKind === 'use-target-picker'`, 4000, 'touch use-picker ledger');
    await s3.clickHit('use-pick:shoot-ledger', true);
    await s3.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'touch confirm shoot-ledger');
    await s3.clickHit('confirm-ok', true);
    await s3.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 4000, 'touch scene shoot-ledger');
    const s3LedgerShot = await s3.dbg();
    assert.equal(s3LedgerShot.scenePlayer.actionId, 'shoot-ledger');
    assert.equal(s3LedgerShot.scenePlayer.presentationStyle, 'thought');
    assert.deepEqual(s3LedgerShot.scenePlayer.feedback, ['耗时 1 · 用纸 1 张 · 余 4 张']);
    await sleep(140);
    await s3.clickHit('scene-play:skip', true);
    await s3.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'after touch shoot-ledger');
    assert.equal((await s3.dbg()).cameraUsesLeft, 4);

    await s3.doSceneAction('clerk', 'trace-ticket', { useTouch: true });
    await s3.doSceneAction('register', 'check-seal', { useTouch: true });
    await s3.travelMap('lodging', true);
    await s3.doSceneAction('contract', 'show-contract', { useTouch: true });

    // Touch use-picker cancel on shoot-contract (0 time, 0 film)
    const elapsedPreContract = (await s3.dbg()).elapsed;
    await s3.clickHit('v03:use-picker', true);
    await s3.waitUntil(`window.__uiHitDebug?.().dialogKind === 'use-target-picker'`, 4000, 'touch picker contract');
    await s3.clickHit('use-pick:shoot-contract', true);
    await s3.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'touch confirm cancel contract');
    await s3.clickHit('confirm-cancel', true);
    await s3.waitUntil(`window.__uiHitDebug?.().dialogKind === 'use-target-picker'`, 4000, 'touch cancelled back to picker');
    assert.equal((await s3.dbg()).cameraUsesLeft, 4, 'touch picker cancel spends 0 film');
    assert.equal((await s3.dbg()).elapsed, elapsedPreContract, 'touch picker cancel spends 0 time');
    await s3.clickHit('use-pick:cancel', true);
    await s3.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'touch picker closed');
    assert.equal((await s3.dbg()).selectedItem, null);

    // Touch select item:camera-1 -> scene:contract -> radial:shoot-contract -> confirm -> 1-beat scene (3/5 film)
    await s3.clickHit('item:camera-1', true);
    assert.equal((await s3.dbg()).selectedItem, 'camera-1');
    await s3.clickHit('scene:contract', true);
    await s3.waitUntil(`window.__uiHitDebug?.().radialTarget === 'contract'`, 4000, 'touch contract radial');
    await s3.clickHit('radial:shoot-contract', true);
    await s3.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'touch confirm shoot-contract');
    await s3.clickHit('confirm-ok', true);
    await s3.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 4000, 'touch scene shoot-contract');
    const s3ContractShot = await s3.dbg();
    assert.equal(s3ContractShot.scenePlayer.actionId, 'shoot-contract');
    assert.equal(s3ContractShot.scenePlayer.presentationStyle, 'thought');
    assert.equal(s3ContractShot.scenePlayer.beatCount, 1);
    assert.ok(s3ContractShot.scenePlayer.fullText.includes('三两的约款和签名'));
    assert.deepEqual(s3ContractShot.scenePlayer.feedback, ['耗时 1 · 用纸 1 张 · 余 3 张']);
    await sleep(140);
    await s3.clickHit('scene-play:skip', true);
    await s3.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'after touch shoot-contract');
    const afterBothShots = await s3.dbg();
    assert.equal(afterBothShots.cameraUsesLeft, 3, 'both photos reduce film 5 -> 4 -> 3');
    assert.equal(afterBothShots.elapsed, 11);
    assert.deepEqual(afterBothShots.verifiedSources, [], 'both photos add 0 identity sources');

    // Verify BOTH photos are displayed on Clue Board (or Journal) with original sources, derivedFrom, same-source stacking & paper-only limitations
    await s3.clearTextLog();
    await s3.clickHit('journal', true);
    await s3.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal'`, 4000, 'journal/board both photos');
    const jdInit = await s3.dbg();
    if (jdInit.boardState) {
      const pContract = jdInit.boardState.cards.find(c => c.id === 'photo-contract');
      const pLedger = jdInit.boardState.cards.find(c => c.id === 'photo-ledger');
      assert.ok(pContract, 'photo-contract present on Clue Board');
      assert.ok(pLedger, 'photo-ledger present on Clue Board');
      assert.equal(pContract.source, 'original-contract');
      assert.equal(pContract.sourceLabel, '勇者持有的签名原契');
      assert.equal(pContract.derivedFrom, 'contract-terms');
      assert.equal(pContract.stackId, 'original-contract');
      assert.equal(pLedger.source, 'payment-ledger');
      assert.equal(pLedger.sourceLabel, '中介所付款账页');
      assert.equal(pLedger.derivedFrom, 'ledger-read');
      assert.equal(pLedger.stackId, 'payment-ledger');
      assert.equal(jdInit.evidenceSummary.photoCount, 2, 'both photos counted in evidence summary');
      assert.equal(jdInit.cameraUsesLeft, 3, '3/5 film preserved');
      // Expand both same-source stacks and select photo cards to verify drawn WebGL labels & paper-only limitation
      if (jdInit.hits.some(h => h.id === 'board:stack:account:original-contract')) {
        await s3.clickHit('board:stack:account:original-contract', true);
        await s3.waitUntil(`window.__uiHitDebug?.().boardState?.expandedStacks?.includes('account:original-contract')`, 4000, 'expand contract stack');
      }
      if ((await s3.dbg()).hits.some(h => h.id === 'board:card:photo-contract')) {
        await s3.clickHit('board:card:photo-contract', true);
      } else if ((await s3.dbg()).hits.some(h => h.id === 'board:page:account:next')) {
        await s3.clickHit('board:page:account:next', true);
        await s3.clickHit('board:card:photo-contract', true);
      }
      await s3.waitUntil(`window.__uiHitDebug?.().boardState?.selectedCardId === 'photo-contract'`, 4000, 'selected photo-contract');
      const boardText = await s3.readTextLog();
      assert.ok(
        (boardText.allFill + ' ' + boardText.allMeasure).includes('手持原契影像'),
        'photo-contract title drawn on WebGL Clue Board'
      );
      assert.ok(
        (boardText.allFill + ' ' + boardText.allMeasure).includes('原件'),
        'Clue Board displays derivedFrom original jump / paper-only note'
      );
    } else {
      let jPhotoContract = null;
      let jPhotoLedger = null;
      let journalAllText = '';
      for (let i = 0; i < 12; i++) {
        const jd = await s3.dbg();
        const jt = await s3.readTextLog();
        journalAllText += ' ' + jt.allFill + ' ' + jt.allMeasure;
        if (jd.journalEntry?.id === 'photo-contract') jPhotoContract = jd.journalEntry;
        if (jd.journalEntry?.id === 'photo-ledger') jPhotoLedger = jd.journalEntry;
        if (jPhotoContract && jPhotoLedger) break;
        const prevBtn = jd.hits.find(h => h.id === 'proof-prev');
        if (!prevBtn) break;
        await s3.clickLogical(...center(prevBtn), true);
      }
      assert.ok(jPhotoContract, 'photo-contract displayed in Journal');
      assert.ok(jPhotoLedger, 'photo-ledger displayed in Journal');
      assert.equal(jPhotoContract.mediaBadge, '现场照片');
      assert.equal(jPhotoContract.sourceLabel, '勇者持有的签名原契');
      assert.equal(jPhotoContract.derivedFromLabel, '原契约定三两');
      assert.equal(jPhotoContract.sameSourceCount, 2);
      assert.equal(jPhotoLedger.mediaBadge, '现场照片');
      assert.equal(jPhotoLedger.sourceLabel, '中介所付款账页');
      assert.equal(jPhotoLedger.derivedFromLabel, '同一张付款账页');
      assert.equal(jPhotoLedger.sameSourceCount, 2);
      assert.equal((await s3.dbg()).evidenceSummary.photoCount, 2, 'both photos counted in evidence summary');
      assert.ok(journalAllText.includes('勇者手中的原契影像') && journalAllText.includes('账页的收讫栏和票号影像'), 'both photo titles drawn on WebGL Journal');
      assert.ok(journalAllText.includes('原持有人') && journalAllText.includes('3/5'), 'Journal renders paper-only limitation and 3/5 film');
    }
    await s3.clickHit('modal-close', true);
    await s3.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'close both-photos journal/board');

    // Mid-run save-home -> real page reload -> continue preserves camera 3/5 & both photos
    await s3.clickHit('menu', true);
    await s3.waitUntil(`window.__uiHitDebug?.().dialogKind === 'menu'`, 4000, 's3 menu');
    await s3.clickHit('menu-save-home', true);
    await s3.waitUntil(`window.__uiHitDebug?.().dialogKind === 'home'`, 4000, 's3 saved home');
    await ctxS3Both.cdp.send('Page.navigate', { url: `${origin}/?desire=self-interested` });
    await s3.waitUntil(`window.__uiHitDebug?.().dialogKind === 'home' && window.__uiHitDebug?.().inputReady === true`, 6000, 's3 reloaded home');
    await s3.clickHit('home-desire-self-interested', true);
    await s3.waitUntil(`window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().position === 'lodging'`, 6000, 's3 resumed lodging');
    const s3Resumed = await s3.dbg();
    assert.equal(s3Resumed.elapsed, 11);
    assert.equal(s3Resumed.cameraUsesLeft, 3);
    assert.equal(s3Resumed.evidenceSummary.photoCount, 2);

    // Complete B both-photos run (23h / 74pts, WITH notes below 4 columns)
    await s3.doSceneAction('hero', 'compare-archive', { useTouch: true });
    await s3.doSceneAction('hero', 'read-wrist', { useTouch: true });
    await s3.travelMap('clinic', true);
    await s3.doSceneAction('medic', 'check-clinic', { useTouch: true });
    await s3.travelMap('lodging', true);
    await s3.doSceneAction('hero', 'confirm-identity', { useTouch: true });
    await s3.doSceneAction('hero', 'show-ledger-photo', { useTouch: true });
    await s3.doSceneAction('contract', 'agree-price', { useTouch: true });
    await s3.travelMap('clinic', true);
    await s3.travelMap('market', true);
    await s3.doSceneAction('scale', 'invite-parties', { useTouch: true });
    await s3.clearTextLog();
    await s3.clickHit('scene:scale', true);
    await s3.waitUntil(`window.__uiHitDebug?.().radialTarget === 'scale'`, 4000, 'scale radial both photos');
    await s3.confirmSettlement('settle-two', { useTouch: true, clearLogBeforeComplete: true });

    const s3BothDone = await s3.dbg();
    const s3BothText = await s3.readTextLog();
    assert.equal(s3BothDone.firstEntrance, 'B');
    assert.equal(s3BothDone.elapsed, 23);
    assert.equal(s3BothDone.parTime, 15);
    assert.equal(s3BothDone.cameraUsesLeft, 3);
    assert.equal(s3BothDone.settlementColumns.find(c => c.id === 'baseScore').valueText, '90');
    assert.equal(s3BothDone.settlementColumns.find(c => c.id === 'timeAdjustment').valueText, '-16');
    assert.equal(s3BothDone.settlementColumns.find(c => c.id === 'totalScore').valueText, '74');
    assert.deepEqual(s3BothDone.settlementNotes, ['已留存契文影像，可供复查']);
    const nb = s3BothDone.settlementLayout.notesBox;
    const sc0 = s3BothDone.settlementLayout.scoreColumns[0].rect;
    const tb = s3BothDone.settlementLayout.timeBox;
    assert.ok(nb, 'both-photos settlement renders notesBox');
    assert.ok(nb.y > sc0.y + sc0.h, 'notesBox sits strictly below 4 score columns');
    assert.ok(nb.y + nb.h < tb.y, 'notesBox sits strictly above time comparison box');
    assert.ok(s3BothText.allFill.includes('附注：已留存契文影像，可供复查'), 'WebGL canvas draws contract photo settlement note');

    // Real Old S2 Save Fixtures (`test/fixtures/desire-s2-saves.json`): active continues, settled/expired preserved
    await seedIsolatedKeys(s3, { [V04_KEY]: s2Fixtures.active, [V04_HOME_KEY]: 'saved' });
    await ctxS3Both.cdp.send('Page.navigate', { url: `${origin}/?desire=self-interested` });
    await s3.waitUntil(`window.__uiHitDebug?.().dialogKind === 'home' && window.__uiHitDebug?.().inputReady === true`, 6000, 's2 active home');
    const s2ContBtn = await s3.hitById('home-desire-self-interested');
    assert.ok(s2ContBtn.label.includes('继续'), 'S2 active save shows Continue button');
    await s3.click(...center(s2ContBtn));
    await s3.waitUntil(`window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().position === 'lodging'`, 6000, 's2 active resumed');
    const s2ActiveDbg = await s3.dbg();
    assert.equal(s2ActiveDbg.elapsed, 15);
    assert.equal(s2ActiveDbg.firstEntrance, 'B');
    assert.equal(s2ActiveDbg.boxSlots.length, 0, 'upgraded S2 active save continues empty-handed');
    await s3.travelMap('broker');
    await s3.doSceneAction('accompanying-hero', 'verify-receipt');
    await s3.travelMap('lodging');
    await s3.doSceneAction('contract', 'agree-price');
    await s3.travelMap('clinic');
    await s3.travelMap('market');
    await s3.doSceneAction('scale', 'invite-parties');
    await s3.clickHit('scene:scale');
    await s3.waitUntil(`window.__uiHitDebug?.().radialTarget === 'scale'`, 4000, 's2 active scale');
    await s3.confirmSettlement('settle-two');
    const s2Settled = await s3.dbg();
    assert.equal(s2Settled.elapsed, 25);
    assert.equal(s2Settled.settlementColumns.find(c => c.id === 'totalScore').valueText, '70');
    assert.deepEqual(s2Settled.settlementNotes, []);

    // S2 settled 1-tael preserved verbatim
    await seedIsolatedKeys(s3, { [V04_KEY]: s2Fixtures.one, [V04_HOME_KEY]: null });
    await ctxS3Both.cdp.send('Page.navigate', { url: `${origin}/?desire=self-interested` });
    await s3.waitUntil(`window.__uiHitDebug?.().dialogKind === 'complete' && window.__uiHitDebug?.().inputReady === true`, 6000, 's2.one loaded');
    const s2OneDbg = await s3.dbg();
    assert.equal(s2OneDbg.elapsed, 25);
    assert.equal(s2OneDbg.settlementColumns.find(c => c.id === 'totalScore').valueText, '50');
    assert.deepEqual(s2OneDbg.settlementNotes, []);

    // S2 settled 2-tael preserved verbatim
    await seedIsolatedKeys(s3, { [V04_KEY]: s2Fixtures.two, [V04_HOME_KEY]: null });
    await ctxS3Both.cdp.send('Page.navigate', { url: `${origin}/?desire=self-interested` });
    await s3.waitUntil(`window.__uiHitDebug?.().dialogKind === 'complete' && window.__uiHitDebug?.().inputReady === true`, 6000, 's2.two loaded');
    const s2TwoDbg = await s3.dbg();
    assert.equal(s2TwoDbg.elapsed, 25);
    assert.equal(s2TwoDbg.settlementColumns.find(c => c.id === 'totalScore').valueText, '70');
    assert.deepEqual(s2TwoDbg.settlementNotes, []);

    // S2 expired save preserved verbatim
    await seedIsolatedKeys(s3, { [V04_KEY]: s2Fixtures.expired, [V04_HOME_KEY]: null });
    await ctxS3Both.cdp.send('Page.navigate', { url: `${origin}/?desire=self-interested` });
    await s3.waitUntil(`window.__uiHitDebug?.().dialogKind === 'failed' && window.__uiHitDebug?.().inputReady === true`, 6000, 's2.expired loaded');
    const s2ExpDbg = await s3.dbg();
    assert.equal(s2ExpDbg.elapsed, 40);
    assert.equal(s2ExpDbg.phase, 'failed');
    assert.deepEqual(s2ExpDbg.settlementNotes, []);

    await assertIsolatedUnchanged(s3, 'after all S3 camera + S2 save continuation checks');
    summary.s3RouteBBothPhotos = {
      elapsed: s3BothDone.elapsed,
      parTime: s3BothDone.parTime,
      baseScore: s3BothDone.settlementColumns.find(c => c.id === 'baseScore').valueText,
      totalScore: s3BothDone.settlementColumns.find(c => c.id === 'totalScore').valueText,
      cameraUsesLeft: s3BothDone.cameraUsesLeft,
      notes: s3BothDone.settlementNotes,
    };
    summary.s2SaveContinuation = {
      activeSettledElapsed: s2Settled.elapsed,
      activeSettledScore: s2Settled.settlementColumns.find(c => c.id === 'totalScore').valueText,
      oneScore: s2OneDbg.settlementColumns.find(c => c.id === 'totalScore').valueText,
      twoScore: s2TwoDbg.settlementColumns.find(c => c.id === 'totalScore').valueText,
      expiredPhase: s2ExpDbg.phase,
    };
    await ctxS3Both.dispose();
    openContexts.pop();

    assert.deepEqual(errors, [], 'Zero console/page errors during full real v0.4 S2+S3 Chrome E2E QA');
    summary.isolatedKeysVerified = ISOLATED_KEYS.length;
    summary.errors = errors.length;
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    for (const ctx of openContexts) {
      await ctx.dispose().catch(() => {});
    }
    await shutdownChrome(proc, browserCdp);
    await closeServer();
    await fs.rm(userDataDir, { recursive: true, force: true }).catch(() => {});
  }
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
