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
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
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
    const proc = spawn(chromeBin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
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

class CDPClient {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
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
  close() {
    try { this.ws.close(); } catch {}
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
      await waitUntil(`window.__uiHitDebug?.().dialogKind === 'result'`, 4000, 'result ' + actionId);
      await clickHit('result-back', useTouch);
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
      `window.__uiHitDebug?.().position === ${JSON.stringify(destNodeId)} && window.__uiHitDebug?.().dialogKind === null`,
      4000,
      'arrived ' + destNodeId
    );
  };

  const travelMap = async (nodeId, useTouch = false) => {
    await clickHit('map:node:' + nodeId, useTouch);
    await waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'travel confirm ' + nodeId);
    await clickHit('confirm-ok', useTouch);
    await waitUntil(
      `window.__uiHitDebug?.().position === ${JSON.stringify(nodeId)} && window.__uiHitDebug?.().dialogKind === null`,
      4000,
      'arrived ' + nodeId
    );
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

  return {
    evalJs,
    waitUntil,
    setViewport,
    logicalToViewport,
    hoverLogical,
    click,
    tap,
    clickLogical,
    dbg,
    hitById,
    clickHit,
    doSceneAction,
    travelScene,
    travelMap,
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
  const allTargets = await (await fetch(`${debugOrigin}/json/list`)).json();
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
      pageCdp.close();
      await browserCdp.send('Target.closeTarget', { targetId }).catch(() => {});
      await browserCdp.send('Target.disposeBrowserContext', { browserContextId }).catch(() => {});
    },
  };
}

async function run() {
  const realExists = await fs.access(path.join(DIST_DIR, 'v04-desire.mjs')).then(() => true).catch(() => false);
  assert.equal(realExists, true, 'dist/v04-desire.mjs must exist to verify real v0.4 Desire S2 integration');
  const s1Fixtures = JSON.parse(await fs.readFile(S1_FIXTURES_PATH, 'utf8'));

  const chromeBin = await findChrome();
  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'v04-desire-s2-qa-'));
  const { server, port } = await startStaticServer(DIST_DIR);
  const origin = `http://127.0.0.1:${port}`;

  const seededSnapshot = {};
  for (const k of ISOLATED_KEYS) {
    seededSnapshot[k] = k.endsWith(':home') ? 'saved' : JSON.stringify({ sentinel: k, v: 42 });
  }

  let proc;
  let browserCdp;
  const openContexts = [];
  const summary = { ok: true, backendMode: 'real-dist-v04-desire-s2' };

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

    // Ask witch -> result modal & Journal mark `witch-claim` as 说法 (NOT 事实), 0 identity sources
    await b.clickHit('scene:witch');
    await b.waitUntil(`window.__uiHitDebug?.().radialTarget === 'witch'`, 4000, 'witch radial');
    await b.clickHit('radial:ask-witch');
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'confirm ask-witch');
    await b.clearTextLog();
    await b.clickHit('confirm-ok');
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === 'result'`, 4000, 'result ask-witch');
    const witchResText = await b.readTextLog();
    assert.ok(witchResText.allFill.includes('[说法]'), 'witch testimony result tagged as [说法]');
    assert.ok(!witchResText.allFill.includes('[事实]'), 'witch testimony result never tagged as [事实]');
    await b.clickHit('result-back');
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'after ask-witch');

    await b.clickHit('journal');
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal'`, 4000, 'journal after ask-witch');
    const jWitch = await b.dbg();
    assert.equal(jWitch.journalEntry.id, 'witch-claim');
    assert.equal(jWitch.journalEntry.kind, 'claim');
    assert.equal(jWitch.journalEntry.isClaim, true);
    assert.equal(jWitch.journalEntry.isFact, false);
    assert.equal(jWitch.journalEntry.mediaBadge, '人物说法');
    assert.deepEqual(jWitch.verifiedSources, []);
    await b.clickHit('modal-close');
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'close witch journal');

    // Travel witch -> broker via scene hotspot (`scene:road` -> `radial:witch-broker`)
    await b.travelScene('road', 'witch-broker', 'broker');
    assert.equal((await b.dbg()).firstEntrance, 'B');

    // Before read-ledger, trace-ticket is not shown on clerk
    await b.clickHit('scene:clerk');
    await b.waitUntil(`window.__uiHitDebug?.().radialTarget === 'clerk'`, 4000, 'clerk radial before ledger');
    assert.equal((await b.dbg()).hits.find(h => h.id === 'radial:trace-ticket'), undefined, 'trace-ticket hidden before read-ledger');
    await b.clickHit('radial:dismiss');

    // Read ledger -> 3 read-only columns (总栏, 现银栏, 兑票栏) rendered on WebGL canvas, zero section hits, no fabricated sources
    await b.clickHit('scene:ledger');
    await b.waitUntil(`window.__uiHitDebug?.().radialTarget === 'ledger'`, 4000, 'ledger radial');
    await b.clickHit('radial:read-ledger');
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'confirm read-ledger');
    await b.clearTextLog();
    await b.clickHit('confirm-ok');
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === 'result'`, 4000, 'result read-ledger');
    const ledgerResDbg = await b.dbg();
    const ledgerResText = await b.readTextLog();
    assert.deepEqual(
      ledgerResDbg.resultSections.map(s => s.label),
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
      !ledgerResDbg.hits.some(h => /section|总栏|现银|兑票/.test(h.id) || /总栏|现银|兑票/.test(h.label || '')),
      'ledger columns register zero clickable hit boxes (strictly read-only)'
    );
    await b.clickHit('result-back');
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'after read-ledger');

    // Verify Journal renders 3 read-only ledger columns & exact source counts (2 entries, 2 unique sources)
    await b.clearTextLog();
    await b.clickHit('journal');
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal'`, 4000, 'journal on ledger');
    const jLedger = await b.dbg();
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
    await b.clickHit('modal-close');
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'close ledger journal');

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
    await b.clickHit('radial:settle-one');
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'confirm B settle-one');
    await b.clickHit('confirm-ok');
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === 'complete'`, 5000, 'B regular settlement complete');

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

    // Escort hero to broker, verify-receipt, check same-source dedup & escort return lock on minimap
    await b.travelMap('broker', true);
    await b.doSceneAction('ledger', 'verify-receipt', { useTouch: true });
    const escortDbg = await b.dbg();
    assert.equal(escortDbg.minimapNodes.find(n => n.id === 'market').blockedTravel, true, 'escort blocks market on minimap');
    assert.equal(escortDbg.minimapNodes.find(n => n.id === 'witch').blockedTravel, true, 'escort blocks witch on minimap');
    assert.equal(escortDbg.minimapNodes.find(n => n.id === 'lodging').canTravel, true, 'escort allows return to lodging');

    // Verify receipt-verified & ledger-read share same source in Journal (`sameSourceCount: 2`)
    await b.clickHit('journal', true);
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal'`, 4000, 'journal on receipt-verified');
    const jRec = await b.dbg();
    assert.equal(jRec.journalEntry.id, 'receipt-verified');
    assert.equal(jRec.journalEntry.sameSourceCount, 2, 'receipt-verified and ledger-read share payment-ledger source');
    await b.clickHit('modal-close', true);
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'close receipt journal');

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
    await b.clickHit('radial:settle-two', true);
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'confirm B settle-two');
    await b.clickHit('confirm-ok', true);
    await b.waitUntil(`window.__uiHitDebug?.().dialogKind === 'complete'`, 5000, 'B complete settlement reached');

    const bFull = await b.dbg();
    assert.equal(bFull.firstEntrance, 'B');
    assert.equal(bFull.elapsed, 25);
    assert.equal(bFull.parTime, 15);
    assert.equal(bFull.settlementColumns.find(c => c.id === 'baseScore').valueText, '90');
    assert.equal(bFull.settlementColumns.find(c => c.id === 'totalScore').valueText, '70');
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
    await a.clickHit('radial:settle-one');
    await a.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'ctxA confirm settle-one');
    await a.clickHit('confirm-ok');
    await a.waitUntil(`window.__uiHitDebug?.().dialogKind === 'complete'`, 5000, 'ctxA regular complete');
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
    await a.doSceneAction('ledger', 'verify-receipt', { useTouch: true });
    await a.travelMap('lodging', true);
    await a.doSceneAction('contract', 'agree-price', { useTouch: true });
    await a.travelMap('clinic', true);
    await a.travelMap('market', true);
    await a.doSceneAction('scale', 'invite-parties', { useTouch: true });
    await a.clickHit('scene:scale', true);
    await a.waitUntil(`window.__uiHitDebug?.().radialTarget === 'scale'`, 4000, 'ctxA scale settle-two');
    await a.clickHit('radial:settle-two', true);
    await a.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'ctxA confirm settle-two');
    await a.clickHit('confirm-ok', true);
    await a.waitUntil(`window.__uiHitDebug?.().dialogKind === 'complete'`, 5000, 'ctxA optimal complete');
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

    // Open Journal on upgraded S1 active save -> ledger-read has 3 read-only columns!
    await s1.clickHit('journal');
    await s1.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal'`, 4000, 'ctxS1 journal');
    // ledger-read is index 0 (evidence: ['ledger-read', 'clerk-lead', 'contract-terms'])
    await s1.clickHit('proof-prev');
    await s1.clickHit('proof-prev');
    await sleep(100);
    const s1J = await s1.dbg();
    assert.equal(s1J.journalEntry.id, 'ledger-read');
    assert.deepEqual(s1J.journalEntry.sections.map(s => s.label), ['总栏', '现银栏', '兑票栏']);
    await s1.clickHit('modal-close');
    await s1.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'ctxS1 close journal');

    // Also verify repeat show-contract from S1 active save draws contract terms (not "已完成")
    await s1.clickHit('scene:contract', true);
    await s1.waitUntil(`window.__uiHitDebug?.().radialTarget === 'contract'`, 4000, 'ctxS1 contract radial');
    await s1.clickHit('radial:show-contract', true);
    await s1.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'ctxS1 confirm repeat contract');
    await s1.clearTextLog();
    await s1.clickHit('confirm-ok', true);
    await s1.waitUntil(`window.__uiHitDebug?.().dialogKind === 'result'`, 4000, 'ctxS1 result repeat contract');
    const repText = await s1.readTextLog();
    assert.ok(repText.fillBody.includes('魔女签名') && repText.fillBody.includes('报酬三两'), 'repeat show-contract renders contract terms');
    assert.ok(!repText.fillBody.includes('已完成'), 'repeat show-contract never falls back to 已完成');
    await s1.clickHit('result-back', true);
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
    await s1.clickHit('radial:settle-one');
    await s1.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'ctxS1 confirm settle');
    await s1.clickHit('confirm-ok');
    await s1.waitUntil(`window.__uiHitDebug?.().dialogKind === 'complete'`, 5000, 'ctxS1 active settled');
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

    assert.deepEqual(errors, [], 'Zero console/page errors during full real v0.4 S2 Chrome E2E QA');
    summary.isolatedKeysVerified = ISOLATED_KEYS.length;
    summary.errors = errors.length;
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    for (const ctx of openContexts) {
      await ctx.dispose().catch(() => {});
    }
    browserCdp?.close();
    if (proc) {
      proc.kill('SIGTERM');
      await new Promise(r => proc.once('exit', r)).catch(() => {});
    }
    server.close();
    await fs.rm(userDataDir, { recursive: true, force: true }).catch(() => {});
  }
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
