/**
 * Local Chrome Headless WebGL E2E QA for Stage 3 Frontend (`dist/`).
 *
 * - Uses local Chrome binary + Node native WebSocket CDP (zero external npm installs).
 * - Preserves Chrome's own sandbox (never passes `--no-sandbox`).
 * - Uses ephemeral `os.tmpdir()` Chrome profile — NEVER touches real user saves.
 * - Verifies:
 *   1. Single-canvas WebGL (`body > * === ['CANVAS']`, zero HTML UI elements) + accessible `aria-label`.
 *   2. Real 3×3 suitcase rendering for I01–I06 (1×1, 1×2/2×1 rotated, 2×2), mouse + touch input.
 *   3. Pickup preview & atomic discard+pickup confirmation:
 *      - Direct fit cup enters immediately. Canceling wedge orientation preserves items + 0 time.
 *      - I02 wooden wedge 1×2 auto-rotating to 2×1 (`rotation: 90`) alongside 2×2 cup + camera + receipt.
 *      - I02 wooden wedge `use-wedge` via suitcase `选对象` picker -> enters Z03 with exception record, wedge consumed.
 *      - T04 shape conflict at Z03 (`cup-1` 2×2 + `camera-1` + `receipt-1` vs `cabinet-1` 2×2):
 *        - Opens pickup preview modal (`fits: false`, discard option `cup-1`),
 *        - Cancel keeps all items & 0 time / same revision,
 *        - Atomic confirm swaps `cup-1` -> `cabinet-1` while keeping `receipt-1` & `camera-1` with zero cell overlap.
 *      - Independent `discard` from suitcase (`v03:discard-item`): cancel keeps item, confirm removes at 0 cost.
 *   4. T05 dual-point sampling (`I04` `pairMatch`):
 *      - Single contact projects only 1 endpoint (photos never masquerade as endpoints), proceed disabled, cancel deducts 0 uses & 0 time.
 *      - Dual contact projects 2 endpoints, selecting first disables identical endpoint on second column,
 *        confirm cancel deducts 0 uses & 0 time, valid confirm deducts 1 use & grants `S`, enabling M+S identification without R.
 *   5. Legacy 6 save/home keys untouched byte-for-byte + zero console/page errors.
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

const LEGACY_KEYS = [
  'summoning-prototype-v01',
  'summoning-prototype-v01:home',
  'summoning-prototype-v01:reform:justice',
  'summoning-prototype-v01:reform:justice:home',
  'summoning-prototype-v01:reform:wary',
  'summoning-prototype-v01:reform:wary:home',
];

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

function assertBoxGridValid(slots, label) {
  const occupied = new Set();
  for (const s of slots) {
    assert.ok(s.x >= 0 && s.y >= 0 && s.x + s.width <= 3 && s.y + s.height <= 3, `${label}: ${s.instanceId} within 3x3`);
    for (let dy = 0; dy < s.height; dy++) {
      for (let dx = 0; dx < s.width; dx++) {
        const key = `${s.x + dx},${s.y + dy}`;
        assert.equal(occupied.has(key), false, `${label}: no overlap at (${key}) for ${s.instanceId}`);
        occupied.add(key);
      }
    }
  }
}

async function run() {
  const chromeBin = await findChrome();
  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'v03-stage3-qa-'));
  const { server, port } = await startStaticServer(DIST_DIR);
  const origin = `http://127.0.0.1:${port}`;

  let proc;
  let cdp;
  try {
    const launched = await launchChrome(chromeBin, userDataDir);
    proc = launched.proc;
    const debugOrigin = new URL(launched.browserWsUrl).origin.replace(/^ws/, 'http');
    const targets = await (await fetch(`${debugOrigin}/json/list`)).json();
    const pageTarget = targets.find(t => t.type === 'page') || targets[0];
    assert.ok(pageTarget?.webSocketDebuggerUrl, 'Chrome page target available');

    cdp = await CDPClient.connect(pageTarget.webSocketDebuggerUrl);
    const errors = [];
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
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

    const key = async (k, code = k) => {
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code });
      await sleep(110);
    };

    const dbg = () => evalJs('window.__uiHitDebug?.()');
    const hitById = async id => {
      await waitUntil(`window.__uiHitDebug?.().inputReady && window.__uiHitDebug().hits.some(h => h.id === ${JSON.stringify(id)})`, 6000, 'rendered hit ' + id);
      const d = await dbg();
      const h = d?.hits?.find(x => x.id === id);
      assert.ok(h, `expected hit '${id}', found: ${(d?.hits || []).map(x => x.id).join(', ')}`);
      return h;
    };
    const clickHit = async id => {
      const h = await hitById(id);
      await click(...center(h));
      return h;
    };
    const tapHit = async id => {
      const h = await hitById(id);
      await tap(...center(h));
      return h;
    };

    const shot = async name => {
      const dir = process.env.QA_SHOT_DIR;
      if (!dir) return;
      await fs.mkdir(dir, { recursive: true });
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(path.join(dir, name + '.png'), Buffer.from(data, 'base64'), { flag: 'wx' });
    };

    const assertSingleWebGLCanvas = async stage => {
      const bodyTags = await evalJs('Array.from(document.querySelectorAll("body > *")).map(e => e.tagName)');
      assert.deepEqual(bodyTags, ['CANVAS'], `${stage}: single CANVAS, zero HTML game elements`);
      const hasWebgl = await evalJs('document.querySelector("canvas").getContext("webgl") instanceof WebGLRenderingContext');
      assert.equal(hasWebgl, true, `${stage}: WebGLRenderingContext`);
    };

    const doRadialAction = async (hotspotId, actionId) => {
      await clickHit('scene:' + hotspotId);
      let d = await dbg();
      assert.equal(d.radialTarget, hotspotId);
      const nextRevision = d.revision + 1;
      await clickHit('radial:' + actionId);
      if (['identify'].includes(actionId)) {
        assert.equal((await dbg()).dialogKind, 'confirm', actionId);
        await clickHit('confirm-ok');
      }
      await waitUntil('window.__uiHitDebug?.().inputReady && window.__uiHitDebug().revision === ' + nextRevision, 6000, 'committed ' + actionId);
      d = await dbg();
      if (d.dialogKind === 'result') {
        await clickHit('result-back');
      }
      return dbg();
    };

    const travelViaMinimap = async destNodeId => {
      await clickHit('map:node:' + destNodeId);
      await waitUntil('window.__uiHitDebug?.().inputReady && window.__uiHitDebug().position === ' + JSON.stringify(destNodeId), 6000, 'arrived at ' + destNodeId);
      const d = await dbg();
      assert.equal(d.dialogKind, null);
      assert.equal(d.position, destNodeId, `arrived at ${destNodeId}`);
      return d;
    };

    // 1. Seed all 6 legacy keys to verify zero contamination
    await cdp.send('Page.navigate', { url: `${origin}/` });
    await waitUntil('!!window.__uiHitDebug && window.__uiHitDebug().inputReady === true', 8000, 'home ready');
    await assertSingleWebGLCanvas('home');

    const seededLegacy = await evalJs(`(async () => {
      const { createRun, dispatch, saveKeyForProfile } = await import('/game.mjs');
      const act = (s, id) => dispatch(s, { type: 'act', id });
      const legacy = act(createRun(0, 5), 'go-office');
      const rJustice = act(createRun(0, 3, 'justice'), 'reform-copy');
      const rWary = act(createRun(0, 4, 'wary'), 'reform-witness');
      const pairs = [
        [saveKeyForProfile(), JSON.stringify(legacy)],
        [saveKeyForProfile() + ':home', 'saved'],
        [saveKeyForProfile('justice'), JSON.stringify(rJustice)],
        [saveKeyForProfile('justice') + ':home', 'saved'],
        [saveKeyForProfile('wary'), JSON.stringify(rWary)],
        [saveKeyForProfile('wary') + ':home', 'saved'],
      ];
      localStorage.clear();
      for (const [k, v] of pairs) localStorage.setItem(k, v);
      return Object.fromEntries(pairs);
    })()`);

    // 2. Launch fresh Stage 3 wary expedition
    await cdp.send('Page.navigate', { url: `${origin}/?expedition=wary` });
    await waitUntil('window.__uiHitDebug?.().v03Status === "ready" && window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true', 8000, 'wary stage3 ready');
    await assertSingleWebGLCanvas('wary-stage3-start');

    let d = await dbg();
    assert.equal(d.boxSlots.length, 1, 'starts with camera I06 in 3x3 box');
    assert.equal(d.boxSlots[0].itemId, 'I06');
    assertBoxGridValid(d.boxSlots, 'initial box');

    await doRadialAction('Z01-1', 'read-receipt');
    const saveKey = 'summoning-prototype-v03:expedition:wary';
    const readSlot = () => evalJs(`localStorage.getItem(${JSON.stringify(saveKey)})`);
    const afterReading = await readSlot();

    // The cabinet fits without a discard or rotation, but it moves both held items.
    await travelViaMinimap('Z02B');
    await clickHit('scene:freight-cart');
    await clickHit('radial:take-wedge');
    await clickHit('confirm-ok'); // Accept the default upright wedge.
    await clickHit('result-back');
    const beforeCabinet = await doRadialAction('Z02B-roads', 'wait-freight');
    const pose = (view, id) => {
      const {x, y, rotation} = view.boxSlots.find(it => it.instanceId === id);
      return [x, y, rotation];
    };
    assert.deepEqual(pose(beforeCabinet, 'camera-1'), [0, 0, 0]);
    assert.deepEqual(pose(beforeCabinet, 'wedge-1'), [1, 0, 0]);
    const beforeCabinetSave = await readSlot();
    await evalJs(`(() => {
      window.cabinetSaveWrites = 0;
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, value) {
        setItem.call(this, key, value);
        if (this === localStorage && key === ${JSON.stringify(saveKey)}) window.cabinetSaveWrites++;
      };
    })()`);
    await clickHit('scene:Z03-0');
    await clickHit('radial:take-cabinet');
    d = await dbg();
    assert.equal(d.confirmMode, 'pickup');
    assert.equal(d.pickupPreviewState.actionId, 'take-cabinet');
    assert.equal(d.pickupPreviewState.fits, true);
    assert.equal(d.hits.some(h => h.id === 'pickup-rotate'), false);
    await shot('cabinet-moves-held-items');
    await clickHit('confirm-cancel');
    assert.equal(await readSlot(), beforeCabinetSave);
    assert.equal((await dbg()).elapsed, beforeCabinet.elapsed);
    assert.equal(await evalJs('window.cabinetSaveWrites'), 0);
    await clickHit('radial:take-cabinet');
    await clickHit('confirm-ok');
    await hitById('result-back');
    d = await dbg();
    assert.equal(await evalJs('window.cabinetSaveWrites'), 1);
    assert.equal(d.revision, beforeCabinet.revision + 1);
    assert.equal(d.elapsed, beforeCabinet.elapsed + 1);
    assert.deepEqual(pose(d, 'cabinet-1'), [0, 0, 0]);
    assert.deepEqual(pose(d, 'camera-1'), [0, 2, 0]);
    assert.deepEqual(pose(d, 'wedge-1'), [2, 0, 0]);

    // Resume the original cup/receipt route at the branch point.
    await evalJs(`localStorage.setItem(${JSON.stringify(saveKey)}, ${JSON.stringify(afterReading)})`);
    await cdp.send('Page.reload');
    await waitUntil('window.__uiHitDebug?.().revision === 1 && window.__uiHitDebug().inputReady', 8000, 'restored receipt');
    // A square cup that fits goes straight into the case.
    await clickHit('scene:Z01-1');
    const cupRevision = (await dbg()).revision;
    await tapHit('radial:take-cup');
    d = await dbg();
    assert.equal(d.dialogKind, 'result');
    assert.equal(d.revision, cupRevision + 1);
    if (d.dialogKind === 'result') await tapHit('result-back');
    d = await dbg();
    assert.equal(d.boxSlots.some(s => s.instanceId === 'cup-1' && s.width === 2 && s.height === 2), true, 'I05 2x2 placed in 3x3 box');
    assertBoxGridValid(d.boxSlots, 'after take-cup');
    // Bag tool hotspot stays hidden while no item is selected
    assert.equal(d.hits.some(h => h.id === 'scene:bag-at-Z01'), false, 'bag-at-Z01 hidden when no item selected');

    await doRadialAction('Z01-1', 'take-original');
    d = await dbg();
    assert.equal(d.boxSlots.length, 3, 'camera + cup + receipt in 3x3 box');
    assertBoxGridValid(d.boxSlots, 'after take-original');

    // 4. Go to Z02B -> take I02 wedge (1x2 rotatable), test 0°↔90° rotation preview toggle -> confirm -> use-wedge via suitcase picker -> arrive Z03
    await travelViaMinimap('Z02B');
    await clickHit('scene:freight-cart');
    await clickHit('radial:take-wedge');
    d = await dbg();
    assert.equal(d.dialogKind, 'confirm');
    assert.equal(d.confirmMode, 'pickup');
    assert.ok(d.hits.some(h => h.id === 'pickup-rotate'), 'rotatable I02 offers 0°↔90° rotation preview toggle');
    const ariaPickup = await evalJs('document.querySelector("canvas").getAttribute("aria-label")');
    assert.ok(ariaPickup.includes('拾取预览'));
    const beforeWedge = d;
    const savedBeforeWedge = await readSlot();
    await clickHit('pickup-rotate');
    await clickHit('confirm-cancel');
    d = await dbg();
    assert.equal(d.revision, beforeWedge.revision);
    assert.equal(d.elapsed, beforeWedge.elapsed);
    assert.deepEqual(d.boxSlots, beforeWedge.boxSlots);
    await clickHit('radial:take-wedge');
    await clickHit('pickup-rotate');
    await clickHit('confirm-ok');
    await shot('wedge-upright');
    const upright = (await dbg()).boxSlots.find(s => s.instanceId === 'wedge-1');
    assert.deepEqual([upright.rotation, upright.width, upright.height, upright.x, upright.y], [0, 1, 2, 2, 0]);

    // Restore this fixture's exact pre-pickup save and accept the default.
    await evalJs(`localStorage.setItem(${JSON.stringify(saveKey)}, ${JSON.stringify(savedBeforeWedge)})`);
    await cdp.send('Page.reload');
    await waitUntil('window.__uiHitDebug?.().position === "Z02B" && window.__uiHitDebug().inputReady && window.__uiHitDebug().revision === ' + beforeWedge.revision, 8000, 'restored pre-wedge run');
    await clickHit('scene:freight-cart');
    await clickHit('radial:take-wedge');
    await clickHit('confirm-ok');
    d = await dbg();
    if (d.dialogKind === 'result') await clickHit('result-back');
    d = await dbg();
    const wedge = d.boxSlots.find(s => s.instanceId === 'wedge-1');
    await shot('wedge-default');
    assert.ok(wedge.rotatable);
    assert.deepEqual([wedge.rotation, wedge.width, wedge.height, wedge.x, wedge.y], [90, 2, 1, 0, 2]);
    assert.equal(wedge.usesLeft, 1);
    assertBoxGridValid(d.boxSlots, 'after take-wedge');

    // Select wedge in suitcase -> open use picker -> cancel once (0 uses/0 time) -> confirm use-wedge -> lands at Z03
    await clickHit('item:wedge-1');
    await clickHit('v03:use-picker');
    d = await dbg();
    assert.equal(d.dialogKind, 'use-target-picker');
    await clickHit('use-pick:use-wedge');
    assert.equal((await dbg()).dialogKind, 'confirm');
    const revBeforeWedgeCancel = (await dbg()).revision;
    await clickHit('confirm-cancel');
    d = await dbg();
    assert.equal(d.dialogKind, 'use-target-picker');
    assert.equal(d.revision, revBeforeWedgeCancel, 'wedge use cancel did not dispatch');
    assert.equal(d.boxSlots.some(s => s.instanceId === 'wedge-1'), true);
    await clickHit('use-pick:use-wedge');
    await clickHit('confirm-ok');
    d = await dbg();
    assert.equal(d.position, 'Z03', 'use-wedge moved to Z03');
    assert.equal(d.boxSlots.some(s => s.instanceId === 'wedge-1'), false, 'consumed wedge removed from box');
    assertBoxGridValid(d.boxSlots, 'at Z03 after use-wedge');

    // 5. T04 shape conflict at Z03: holding cup (2x2) + camera (1x1) + receipt (1x1), try taking cabinet (2x2)
    await clickHit('scene:Z03-0');
    await clickHit('radial:take-cabinet');
    d = await dbg();
    assert.equal(d.dialogKind, 'confirm');
    assert.equal(d.confirmMode, 'pickup');
    assert.equal(d.pickupPreviewState?.fits, false, 'two 2x2 items conflict in 3x3 box');
    assert.equal(d.pickupPreviewState?.discardOptionCount, 1, 'minimal discard option (cup-1) shown');
    assert.ok(d.hits.some(h => h.id === 'pickup-discard:0'), 'discard option button rendered');

    // Cancel keeps cup-1, receipt-1, camera-1 untouched and spends 0 time
    const revBeforeConflictCancel = d.revision;
    const elapsedBeforeConflictCancel = d.elapsed;
    await clickHit('confirm-cancel');
    d = await dbg();
    assert.equal(d.revision, revBeforeConflictCancel);
    assert.equal(d.elapsed, elapsedBeforeConflictCancel);
    assert.equal(d.boxSlots.some(s => s.instanceId === 'cup-1'), true, 'cancel kept cup-1');
    assert.equal(d.boxSlots.some(s => s.instanceId === 'cabinet-1'), false, 'cancel did not take cabinet-1');

    // Reopen take-cabinet -> click discard option -> atomic confirm swaps cup-1 -> cabinet-1
    await clickHit('radial:take-cabinet');
    await clickHit('pickup-discard:0');
    await clickHit('confirm-ok');
    d = await dbg();
    if (d.dialogKind === 'result') await clickHit('result-back');
    d = await dbg();
    assert.equal(d.boxSlots.some(s => s.instanceId === 'cup-1'), false, 'cup-1 atomically discarded');
    assert.equal(d.boxSlots.some(s => s.instanceId === 'cabinet-1' && s.width === 2 && s.height === 2), true, 'cabinet-1 atomically placed');
    assert.equal(d.boxSlots.some(s => s.instanceId === 'receipt-1'), true, 'receipt-1 preserved');
    assert.equal(d.boxSlots.some(s => s.instanceId === 'camera-1'), true, 'camera-1 preserved');
    assertBoxGridValid(d.boxSlots, 'after atomic cabinet swap');

    // 6. Independent discard from suitcase (`v03:discard-item`): cancel keeps item, confirm removes at 0 cost
    await clickHit('item:cabinet-1');
    await clickHit('v03:discard-item');
    d = await dbg();
    assert.equal(d.dialogKind, 'confirm');
    assert.equal(d.confirmMode, 'discard');
    const elapsedBeforeDiscard = d.elapsed;
    await clickHit('confirm-cancel');
    d = await dbg();
    assert.equal(d.boxSlots.some(s => s.instanceId === 'cabinet-1'), true, 'discard cancel kept cabinet-1');
    await clickHit('v03:discard-item');
    await clickHit('confirm-ok');
    d = await dbg();
    if (d.dialogKind === 'result') await clickHit('result-back');
    d = await dbg();
    assert.equal(d.boxSlots.some(s => s.instanceId === 'cabinet-1'), false, 'independent discard removed cabinet-1');
    assert.equal(d.elapsed, elapsedBeforeDiscard, 'independent discard spent 0 time');

    // 7. T05 dual-point sampling (I04 strip): single contact blocked -> dual contact -> pairMatch -> M+S identify without R
    await doRadialAction('Z03-0', 'compare-waybill');
    await travelViaMinimap('Z04');
    await doRadialAction('ruin-stone', 'take-strip');
    await doRadialAction('ruin-stone', 'touch-stone');
    await doRadialAction('Z04-0', 'ask-medic');

    // Open pair-match-picker with only 1 contacted endpoint
    await clickHit('item:strip-1');
    await clickHit('v03:pair-picker');
    d = await dbg();
    assert.equal(d.dialogKind, 'pair-match-picker');
    assert.ok(d.hits.some(h => h.id === 'pair-first:stone-residue'), 'stone-residue shown');
    assert.equal(d.hits.some(h => h.id === 'pair-first:object-residue'), false, 'uncontacted object-residue not projected');
    assert.equal(d.hits.some(h => h.id === 'pair-proceed'), false, 'proceed disabled when only 1 endpoint contacted');
    const revBeforePairCancel = d.revision;
    await clickHit('pair-cancel');
    d = await dbg();
    assert.equal(d.dialogKind, null);
    assert.equal(d.revision, revBeforePairCancel);
    assert.equal(d.boxSlots.find(s => s.instanceId === 'strip-1')?.usesLeft, 1, 'single-contact cancel kept strip uses=1');

    // Travel to Z05, touch object-contact, verify dual-point selection + same-endpoint guard + cancel + confirm
    await travelViaMinimap('Z05');
    await doRadialAction('Z05-0', 'match-wrist');
    await doRadialAction('Z05-0', 'touch-object');

    await clickHit('item:strip-1');
    await clickHit('v03:pair-picker');
    d = await dbg();
    assert.equal(d.dialogKind, 'pair-match-picker');
    await clickHit('pair-first:stone-residue');
    d = await dbg();
    const sameSecondHit = d.hits.find(h => h.id === 'pair-second:stone-residue');
    assert.ok(sameSecondHit && sameSecondHit.disabled, 'selecting stone-residue as first disables it on second column');
    await clickHit('pair-second:object-residue');
    d = await dbg();
    assert.ok(d.hits.some(h => h.id === 'pair-proceed'), 'proceed enabled after choosing two distinct endpoints');

    // Step to confirm, then cancel once (0 uses, 0 time)
    await clickHit('pair-proceed');
    d = await dbg();
    assert.equal(d.dialogKind, 'confirm');
    const revBeforeConfirmCancel = d.revision;
    await clickHit('confirm-cancel');
    d = await dbg();
    assert.equal(d.dialogKind, 'pair-match-picker', 'confirm cancel returned to pair-match-picker');
    assert.equal(d.revision, revBeforeConfirmCancel);
    assert.equal(d.boxSlots.find(s => s.instanceId === 'strip-1')?.usesLeft, 1);

    // Now confirm valid pairMatch -> grants S, consumes strip-1
    await clickHit('pair-proceed');
    await clickHit('confirm-ok');
    d = await dbg();
    if (d.dialogKind === 'result') await clickHit('result-back');
    d = await dbg();
    assert.equal(d.boxSlots.some(s => s.instanceId === 'strip-1'), false, 'strip-1 consumed after valid pairMatch');
    assert.ok(d.verifiedSources.includes('M') && d.verifiedSources.includes('S'), 'M and S verified');
    assert.equal(d.verifiedSources.includes('R'), false, 'R was never needed');

    // Identify with M+S
    await doRadialAction('Z05-0', 'identify');
    d = await dbg();
    assert.equal(d.identityConfirmed, true, 'M+S confirmed identity cleanly');
    await assertSingleWebGLCanvas('after-ms-identify');

    // 8. Verify all 6 legacy save/home keys untouched byte-for-byte + zero runtime errors
    const currentLegacy = await evalJs(
      `Object.fromEntries(${JSON.stringify(LEGACY_KEYS)}.map(k => [k, localStorage.getItem(k)]))`
    );
    assert.deepEqual(currentLegacy, seededLegacy, 'all 6 legacy keys untouched byte-for-byte');
    assert.deepEqual(errors, [], 'zero console/page errors during Stage 3 browser QA');
    console.log('STAGE3_BROWSER_QA_PASS');
  } finally {
    if (cdp) cdp.close();
    if (proc) {
      proc.kill('SIGTERM');
      await sleep(150);
      if (!proc.killed) proc.kill('SIGKILL');
    }
    server.close();
    await fs.rm(userDataDir, { recursive: true, force: true }).catch(() => {});
  }
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
