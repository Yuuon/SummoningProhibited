/**
 * Local Chrome Headless WebGL QA for Stage 1 Frontend (`dist/`).
 *
 * - Uses project local Chrome binary + Node 23 native WebSocket CDP (zero external npm installs).
 * - Uses ephemeral `os.tmpdir()` Chrome profile — NEVER touches any real user saves.
 * - Verifies:
 *   1. Single-canvas WebGL (zero HTML UI) across Main Menu, Legacy, Reform, and v0.3 Expedition.
 *   2. Independent 《征战》多疑 entry in Main Menu and isolated save namespace
 *      (`summoning-prototype-v03:expedition:wary` + `:home`).
 *   3. All 6 legacy save/home keys seeded with synthetic valid saves remain byte-for-byte
 *      untouched across v0.3 play, save-home, reload, settlement, abandon, and invalid route param.
 *   4. Both Stage-1 empty-handed routes (Main Gate & Freight Road) played end-to-end via real WebGL
 *      clicks (minimap + expanded map + scene hotspots + radial arc menu + single-action confirm):
 *      - 7 revealed minimap nodes clickable, inside LAYOUT.map, zero pairwise overlap.
 *      - Action gates never bypassed (non-adjacent & disabled travel edges never open confirm or spend time).
 *      - Cancel confirm restores radial/map without spending time.
 *      - 4-column Settlement (`解法 | 起评分 | 耗时调整 | 总分`) + `elapsed / parTime` displayed verbatim.
 *   5. Legacy v0.1 & both Reform routes read back synthetic saves cleanly without cross-contamination.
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
const V03_KEY = 'summoning-prototype-v03:expedition:wary';
const V03_HOME_KEY = V03_KEY + ':home';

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

async function run() {
  const realEngineExists = await fs.access(path.join(DIST_DIR, 'v03-engine.mjs')).then(() => true).catch(() => false);
  assert.equal(realEngineExists, true, 'dist/v03-engine.mjs must exist to verify real engine integration');

  const chromeBin = await findChrome();
  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'v03-stage1-qa-'));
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
        await sleep(50);
      }
      throw new Error('Timed out waiting for ' + label);
    };

    const move = async (x, y) => {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
      await sleep(80);
    };
    const click = async (x, y) => {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
      await sleep(125);
    };
    const key = async (k, code = k) => {
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code });
      await sleep(125);
    };
    const shotDir = process.env.QA_SHOT_DIR || null;
    if (shotDir) await fs.mkdir(shotDir, { recursive: true });
    const shot = async name => {
      if (!shotDir) return;
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(path.join(shotDir, name + '.png'), Buffer.from(data, 'base64'));
    };
    const dbg = () => evalJs('window.__uiHitDebug?.()');
    const hitById = async id => {
      await waitUntil(`window.__uiHitDebug?.().inputReady && window.__uiHitDebug().hits.some(h => h.id === ${JSON.stringify(id)})`, 5000, 'rendered hit ' + id);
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

    const readLegacySnapshot = () =>
      evalJs(`Object.fromEntries(${JSON.stringify(LEGACY_KEYS)}.map(k => [k, localStorage.getItem(k)]))`);

    const assertLegacyUnchanged = async (expected, stage) => {
      const current = await readLegacySnapshot();
      assert.deepEqual(current, expected, `all 6 legacy keys must remain untouched at stage: ${stage}`);
    };

    const assertSingleWebGLCanvas = async stage => {
      const bodyTags = await evalJs('Array.from(document.querySelectorAll("body > *")).map(e => e.tagName)');
      assert.deepEqual(bodyTags, ['CANVAS'], `${stage}: body contains ONLY single CANVAS`);
      const hasWebgl = await evalJs('document.querySelector("canvas").getContext("webgl") instanceof WebGLRenderingContext');
      assert.equal(hasWebgl, true, `${stage}: canvas uses WebGLRenderingContext`);
    };

    const doRadialAction = async (hotspotId, actionId) => {
      await clickHit('scene:' + hotspotId);
      let d = await dbg();
      assert.equal(d.radialTarget, hotspotId);
      const nextRevision = d.revision + 1;
      await clickHit('radial:' + actionId);
      if (['identify', 'wary-neutral'].includes(actionId)) {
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

    // 1. Navigate to origin and seed ALL 6 synthetic legacy keys (zero real user saves!)
    await cdp.send('Page.navigate', { url: `${origin}/` });
    await waitUntil('!!window.__uiHitDebug && window.__uiHitDebug().inputReady === true', 8000, 'initial home ready');
    await assertSingleWebGLCanvas('home');

    const seededLegacy = await evalJs(`(async () => {
      const { createRun, dispatch, saveKeyForProfile } = await import('/game.mjs');
      const act = (s, id) => dispatch(s, { type: 'act', id });
      const legacy = act(act(createRun(0, 5), 'go-office'), 'take-key');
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

    await cdp.send('Page.reload', { ignoreCache: true });
    await waitUntil('!!window.__uiHitDebug && window.__uiHitDebug().inputReady === true', 8000, 'reloaded home ready');

    // Verify debug helper never leaks save fields
    let d = await dbg();
    assert.equal(d.dialogKind, 'home');
    await shot('01-home-menu');
    for (const forbidden of ['wallet', 'seed', 'reports', 'items', 'evidence', 'state', 'save']) {
      assert.equal(Object.hasOwn(d, forbidden), false, 'debug helper must not expose ' + forbidden);
    }

    // 2. Click independent 《征战》多疑 entry in Main Menu
    await clickHit('home-expedition-wary');
    await waitUntil('location.search.includes("expedition=wary") && !!window.__uiHitDebug && window.__uiHitDebug().v03Status === "ready" && window.__uiHitDebug().inputReady === true', 8000, 'v03 expedition ready');
    await assertSingleWebGLCanvas('v03-start');
    await assertLegacyUnchanged(seededLegacy, 'after entering v03 expedition');

    // Verify independent save key created and legacy keys untouched
    const v03InitialSave = await evalJs(`JSON.parse(localStorage.getItem(${JSON.stringify(V03_KEY)}))`);
    assert.equal(v03InitialSave.position, 'Z01');
    assert.equal(v03InitialSave.elapsed, 0);

    // 3. ROUTE 1 (Main Gate empty-handed) + 7-node minimap + action gates + cancel + save/reload
    d = await dbg();
    assert.equal(d.position, 'Z01');
    assert.equal(d.minimapNodes.length, 3, 'before reading receipt, only 3 nodes are revealed');

    const assertMinimapNonOverlap = (dbgState, expectedCount, label) => {
      assert.equal(dbgState.minimapNodes.length, expectedCount, `${label}: expected ${expectedCount} revealed nodes`);
      const mapHits = dbgState.hits.filter(h => h.id.startsWith('map:node:'));
      assert.equal(mapHits.length, expectedCount, `${label}: all ${expectedCount} minimap nodes have clickable hit rects`);
      const expandHit = dbgState.hits.find(h => h.id === 'map:expand');
      assert.ok(expandHit, `${label}: minimap expand button exists`);
      for (let i = 0; i < mapHits.length; i++) {
        assert.ok(inside(mapHits[i], dbgState.minimapBounds), `${label}: ${mapHits[i].id} inside minimap bounds`);
        assert.ok(!overlaps(mapHits[i], expandHit), `${label}: ${mapHits[i].id} does not overlap expand button`);
        for (let j = i + 1; j < mapHits.length; j++) {
          assert.ok(!overlaps(mapHits[i], mapHits[j]), `${label}: ${mapHits[i].id} and ${mapHits[j].id} do not overlap`);
        }
      }
    };

    const expandDirectedEndpoints = edges => {
      const out = [];
      for (const e of edges) {
        out.push(`${e.from}=>${e.to}`);
        if (e.bidirectional) out.push(`${e.to}=>${e.from}`);
      }
      return out.sort();
    };

    const assertEdgesMatchCurrentEngine = async (dbgState, surface, label) => {
      const expected = await evalJs(`(async () => {
        const { loadV03Save, v03View } = await import('/v03-engine.mjs');
        const st = loadV03Save(localStorage.getItem(${JSON.stringify(V03_KEY)}));
        return v03View(st).region.edges.map(e => e.from + '=>' + e.to).sort();
      })()`);
      const visualEdges = surface === 'expanded' ? dbgState.expandedMapEdges : dbgState.minimapEdges;
      assert.ok(Array.isArray(visualEdges), `${label} [${surface}]: visualEdges exposed`);
      assert.deepEqual(
        expandDirectedEndpoints(visualEdges),
        expected,
        `${label} [${surface}]: rendered edges cover exact engine directed endpoint multiset`
      );
      return visualEdges;
    };

    // Read receipt via radial menu -> reveals 6 exploration nodes
    d = await doRadialAction('Z01-1', 'read-receipt');
    assertMinimapNonOverlap(d, 6, 'after read-receipt');
    const z01MinimapEdges = await assertEdgesMatchCurrentEngine(d, 'minimap', 'after read-receipt at Z01');
    assert.equal(
      z01MinimapEdges.filter(e => (e.from === 'Z01' && e.to === 'Z02A') || (e.from === 'Z02A' && e.to === 'Z01')).length,
      1,
      'minimap at Z01 has exactly one Z01<->Z02A edge'
    );
    const z02aZ04Mini = z01MinimapEdges.find(e => e.from === 'Z02A' && e.to === 'Z04');
    assert.ok(z02aZ04Mini && z02aZ04Mini.id === 'register-gate' && z02aZ04Mini.bidirectional && !z02aZ04Mini.activeFromCurrent, 'minimap at Z01 preserves non-adjacent Z02A<->Z04');

    // Action gate check 1: clicking non-adjacent unvisited Z04 from Z01 must NOT teleport or spend time
    const elapsedBeforeGate = d.elapsed;
    await clickHit('map:node:Z04');
    d = await dbg();
    assert.equal(d.dialogKind, null, 'non-adjacent Z04 does not open confirm');
    assert.equal(d.position, 'Z01');
    assert.equal(d.elapsed, elapsedBeforeGate);
    assert.ok(d.mapFeedbackText && d.mapFeedbackText.includes('不可直达'));

    // Test Expanded Mesh Map (`G` key) -> all 6 nodes non-overlapping + full edge endpoints incl. Z02A<->Z04
    await key('g', 'KeyG');
    d = await dbg();
    assert.equal(d.dialogKind, 'expanded-map');
    const z01ExpandedEdges = await assertEdgesMatchCurrentEngine(d, 'expanded', 'after read-receipt at Z01');
    const z02aZ04Exp = z01ExpandedEdges.find(e => e.from === 'Z02A' && e.to === 'Z04');
    assert.ok(z02aZ04Exp && z02aZ04Exp.id === 'register-gate' && z02aZ04Exp.bidirectional && !z02aZ04Exp.activeFromCurrent, 'expanded map at Z01 preserves non-adjacent Z02A<->Z04');
    const expHits = d.hits.filter(h => h.id.startsWith('expanded:node:'));
    assert.equal(expHits.length, 6);
    for (let i = 0; i < expHits.length; i++) {
      for (let j = i + 1; j < expHits.length; j++) {
        assert.ok(!overlaps(expHits[i], expHits[j]), 'expanded map nodes do not overlap');
      }
    }
    await key('Escape');
    assert.equal((await dbg()).dialogKind, null);

    // Early warehouse visit (T01 reversibility) + blocked travel action gate (Z05 -> Z04 needs admission)
    d = await travelViaMinimap('Z05');
    const z04BlockedHit = d.hits.find(h => h.id === 'map:node:Z04');
    assert.ok(z04BlockedHit && z04BlockedHit.disabled && z04BlockedHit.disabledReason, 'Z04 travel from Z05 is blocked before admission');
    await move(...center(z04BlockedHit));
    assert.equal(await evalJs('document.querySelector("canvas").style.cursor'), 'not-allowed');
    const elapsedAtZ05 = d.elapsed;
    await click(...center(z04BlockedHit));
    d = await dbg();
    assert.equal(d.dialogKind, null, 'blocked travel does not open confirm');
    assert.equal(d.position, 'Z05');
    assert.equal(d.elapsed, elapsedAtZ05, 'blocked travel spends no time');
    assert.ok(d.mapFeedbackText && d.mapFeedbackText.includes(z04BlockedHit.disabledReason));

    // Dismissing the expanded map preserves position and clock.
    await clickHit('map:expand');
    await key('Escape', 'Escape');
    d = await dbg();
    assert.equal(d.dialogKind, null);
    assert.equal(d.position, 'Z05');
    assert.equal(d.elapsed, elapsedAtZ05);
    d = await travelViaMinimap('Z01');
    assert.ok(d.elapsed > elapsedAtZ05);

    // Test H hide HUD, M pause menu -> save-home -> reload -> continue
    await key('h', 'KeyH');
    assert.equal((await dbg()).hudHidden, true);
    assert.equal((await dbg()).hits.filter(h => h.id.startsWith('map:node:')).length, 0);
    await key('h', 'KeyH');
    assert.equal((await dbg()).hudHidden, false);

    await key('m', 'KeyM');
    assert.equal((await dbg()).dialogKind, 'menu');
    await clickHit('menu-save-home');
    assert.equal((await dbg()).dialogKind, 'home');
    assert.equal(await evalJs(`localStorage.getItem(${JSON.stringify(V03_HOME_KEY)})`), 'saved');
    await assertLegacyUnchanged(seededLegacy, 'after v03 save-home');

    await cdp.send('Page.reload', { ignoreCache: true });
    await waitUntil('!!window.__uiHitDebug && window.__uiHitDebug().v03Status === "ready" && window.__uiHitDebug().inputReady === true', 8000, 'reloaded v03 home');
    assert.equal((await dbg()).dialogKind, 'home');
    await clickHit('home-expedition-wary');
    d = await dbg();
    assert.equal(d.dialogKind, null);
    assert.equal(d.position, 'Z01');
    assert.equal(d.elapsed, elapsedAtZ05 + 2, 'resumed exact elapsed time after reload');

    // Complete Route 1 via Main Gate: Z01 -> Z02A -> sign-gate -> check-window -> Z04 (reveals Z03 -> 7 nodes!) -> ask-medic & ask-registrar -> Z05 -> match & identify -> wary-neutral
    await travelViaMinimap('Z02A');
    await doRadialAction('Z02A-0', 'sign-gate');
    await doRadialAction('Z02A-0', 'check-window');
    d = await travelViaMinimap('Z04');
    assertMinimapNonOverlap(d, 7, 'at Z04 (all 7 exploration nodes revealed)');
    await assertEdgesMatchCurrentEngine(d, 'minimap', 'at Z04 (7 nodes)');
    await shot('02-v03-7node-minimap');
    await key('g', 'KeyG');
    d = await dbg();
    assert.equal(d.dialogKind, 'expanded-map');
    await assertEdgesMatchCurrentEngine(d, 'expanded', 'at Z04 (7 nodes)');
    await shot('03-v03-expanded-map');
    const expHits7 = d.hits.filter(h => h.id.startsWith('expanded:node:'));
    assert.equal(expHits7.length, 7, 'expanded map displays all 7 revealed nodes');
    for (let i = 0; i < expHits7.length; i++) {
      for (let j = i + 1; j < expHits7.length; j++) {
        assert.ok(!overlaps(expHits7[i], expHits7[j]), '7-node expanded map nodes do not overlap');
      }
    }
    await key('Escape');
    await doRadialAction('Z04-0', 'ask-medic');
    await doRadialAction('Z04-1', 'ask-registrar');
    await travelViaMinimap('Z05');

    // Check radial disabled reason on `identify` before matching wrist & notch
    await clickHit('scene:Z05-0');
    d = await dbg();
    const idHitDisabled = d.hits.find(h => h.id === 'radial:identify');
    assert.ok(idHitDisabled && idHitDisabled.disabled && idHitDisabled.disabledReason);
    await click(...center(idHitDisabled));
    d = await dbg();
    assert.equal(d.dialogKind, null);
    assert.equal(d.radialReason, idHitDisabled.disabledReason);
    await key('Escape');

    await doRadialAction('Z05-0', 'match-wrist');
    await doRadialAction('Z05-0', 'match-notch');
    const beforeIdentify = await dbg();
    const readSlot = () => evalJs(`localStorage.getItem(${JSON.stringify(V03_KEY)})`);
    const beforeIdentifySave = await readSlot();
    await clickHit('scene:Z05-0');
    await clickHit('radial:identify');
    assert.equal((await dbg()).dialogKind, 'confirm');
    await clickHit('confirm-cancel');
    d = await dbg();
    assert.equal(d.radialTarget, 'Z05-0');
    assert.equal(d.position, beforeIdentify.position);
    assert.equal(d.elapsed, beforeIdentify.elapsed);
    assert.equal(d.revision, beforeIdentify.revision);
    assert.equal(await readSlot(), beforeIdentifySave);
    await clickHit('radial:identify');
    await clickHit('confirm-ok');
    assert.equal((await dbg()).revision, beforeIdentify.revision + 1);
    await clickHit('result-back');
    assert.equal((await dbg()).identityConfirmed, true);

    // Inspect Journal in v0.3 mode
    await clickHit('journal');
    assert.equal((await dbg()).dialogKind, 'journal');
    await key('Escape');

    // Settle Route 1 via wary-neutral
    d = await doRadialAction('Z05-1', 'wary-neutral');
    assert.equal(d.phase, 'complete');
    assert.equal(d.dialogKind, 'complete');
    await shot('04-v03-settlement-route1');
    assert.ok(d.settlementColumns && d.settlementColumns.length === 4);
    assert.deepEqual(d.settlementColumns.map(c => c.title), ['解法', '起评分', '耗时调整', '总分']);
    assert.equal(d.settlementColumns[1].numericValue, 70);
    assert.equal(typeof d.settlementColumns[2].numericValue, 'number');
    assert.equal(typeof d.settlementColumns[3].numericValue, 'number');
    assert.equal(d.settlementTime.parTime, 13);
    assert.equal(d.settlementTime.elapsedTime, d.elapsed);
    for (let i = 0; i < d.settlementLayout.scoreColumns.length; i++) {
      assert.ok(inside(d.settlementLayout.scoreColumns[i].rect, d.settlementLayout.panel));
      for (let j = i + 1; j < d.settlementLayout.scoreColumns.length; j++) {
        assert.ok(!overlaps(d.settlementLayout.scoreColumns[i].rect, d.settlementLayout.scoreColumns[j].rect));
      }
    }
    const route1Save = await evalJs(`JSON.parse(localStorage.getItem(${JSON.stringify(V03_KEY)}))`);
    assert.equal(route1Save.firstEntrance, 'gate', 'Route 1 recorded gate entrance');
    await assertLegacyUnchanged(seededLegacy, 'after Route 1 settlement');

    // 4. ROUTE 2 (Freight Road empty-handed) end-to-end via real WebGL clicks
    await clickHit('v03:restart');
    d = await dbg();
    assert.equal(d.dialogKind, null);
    assert.equal(d.position, 'Z01');
    assert.equal(d.elapsed, 0);

    await doRadialAction('Z01-1', 'read-receipt');
    await travelViaMinimap('Z02B');
    await travelViaMinimap('Z03');

    // Action gate check at Z03: Z04 (shed-post) must be blocked before compare-waybill
    d = await dbg();
    const z04ShedBlocked = d.hits.find(h => h.id === 'map:node:Z04');
    assert.ok(z04ShedBlocked && z04ShedBlocked.disabled && z04ShedBlocked.disabledReason);
    const elapsedAtZ03 = d.elapsed;
    await click(...center(z04ShedBlocked));
    d = await dbg();
    assert.equal(d.dialogKind, null);
    assert.equal(d.elapsed, elapsedAtZ03);
    assert.ok(d.mapFeedbackText && d.mapFeedbackText.includes(z04ShedBlocked.disabledReason));

    await doRadialAction('Z03-0', 'compare-waybill');
    await travelViaMinimap('Z04');
    await doRadialAction('Z04-0', 'ask-medic');
    await doRadialAction('Z04-1', 'ask-registrar');
    await travelViaMinimap('Z05');
    await doRadialAction('Z05-0', 'match-wrist');
    await doRadialAction('Z05-0', 'match-notch');
    await doRadialAction('Z05-0', 'identify');
    d = await doRadialAction('Z05-1', 'wary-neutral');

    assert.equal(d.phase, 'complete');
    assert.equal(d.dialogKind, 'complete');
    assert.equal(d.settlementColumns.length, 4);
    assert.equal(d.settlementTime.parTime, 13);
    const route2Save = await evalJs(`JSON.parse(localStorage.getItem(${JSON.stringify(V03_KEY)}))`);
    assert.equal(route2Save.firstEntrance, 'freight', 'Route 2 recorded freight entrance');
    assert.ok(route2Save.evidence.includes('waybill') && !route2Save.evidence.includes('gate-log'));
    await assertLegacyUnchanged(seededLegacy, 'after Route 2 settlement');

    // 5. Abandon & Return to Home + Unknown Expedition Param isolation
    await clickHit('v03:restart');
    await doRadialAction('Z01-1', 'read-receipt');
    await key('m', 'KeyM');
    await clickHit('menu-abandon');
    await clickHit('abandon-confirm');
    assert.equal((await dbg()).dialogKind, 'home');
    assert.equal(await evalJs(`localStorage.getItem(${JSON.stringify(V03_HOME_KEY)})`), 'idle');
    await assertLegacyUnchanged(seededLegacy, 'after v03 abandon');

    // Unknown expedition param must NOT write to legacy key
    await cdp.send('Page.navigate', { url: `${origin}/?expedition=nonexistent` });
    await waitUntil('!!window.__uiHitDebug && window.__uiHitDebug().inputReady === true', 8000, 'unknown expedition param');
    assert.equal((await dbg()).dialogKind, 'home');
    await assertLegacyUnchanged(seededLegacy, 'after unknown expedition param');

    // 6. Verify legacy v0.1 + both Reform routes still read back their synthetic saves cleanly
    await cdp.send('Page.navigate', { url: `${origin}/` });
    await waitUntil('!!window.__uiHitDebug && window.__uiHitDebug().inputReady === true', 8000, 'legacy home');
    await clickHit('home-continue');
    await assertSingleWebGLCanvas('legacy-continued');
    const legacyState = await evalJs(`JSON.parse(localStorage.getItem('summoning-prototype-v01'))`);
    assert.equal(legacyState.area, 'office');
    assert.ok(legacyState.items.includes('key'));
    await key('m', 'KeyM');
    await clickHit('menu-save-home');

    for (const [profile, expectedEvidence] of [['justice', 'arrival-copy'], ['wary', 'witness']]) {
      await cdp.send('Page.navigate', { url: `${origin}/?reform=${profile}` });
      await waitUntil('!!window.__uiHitDebug && window.__uiHitDebug().inputReady === true', 8000, `reform-${profile} home`);
      await clickHit('home-reform-' + profile);
      await assertSingleWebGLCanvas(`reform-${profile}-continued`);
      const rState = await evalJs(`JSON.parse(localStorage.getItem('summoning-prototype-v01:reform:${profile}'))`);
      assert.equal(rState.reform, profile);
      assert.ok(rState.evidence.includes(expectedEvidence));
      await key('m', 'KeyM');
      await clickHit('menu-save-home');
    }

    // All 6 legacy keys still match exact synthetic saves & home markers
    await assertLegacyUnchanged(seededLegacy, 'final 6-key preservation check');
    assert.deepEqual(errors, [], 'zero console/page errors across entire Chrome WebGL QA run');

    console.log(
      `Stage 1 Local Chrome WebGL QA PASSED (real dist/v03-engine.mjs):
- Single CANVAS WebGL verified across Home, v0.3 Expedition, Legacy v0.1, Reform justice/wary
- Route 1 (Main Gate, firstEntrance=gate, elapsed=${route1Save.elapsed}, total=${route1Save.report.breakdown.total}) & Route 2 (Freight Road, firstEntrance=freight, elapsed=${route2Save.elapsed}, total=${route2Save.report.breakdown.total}) completed end-to-end via real WebGL clicks
- 7 minimap nodes & expanded map verified clickable inside bounds with zero overlap; action gates enforced (non-adjacent & blocked edges never bypass or spend time)
- 4-column Settlement (解法/起评分/耗时调整/总分) & elapsed/parTime verified
- All 6 synthetic legacy save/home keys preserved byte-for-byte; zero real user saves touched; zero console/page errors.`
    );
  } finally {
    if (cdp) cdp.close();
    if (proc) {
      proc.kill('SIGTERM');
      await sleep(200);
      if (proc.exitCode === null) proc.kill('SIGKILL');
      // Chrome helpers can inherit stderr after the browser has exited.
      proc.stderr.destroy();
      proc.stdout.destroy();
    }
    server.closeAllConnections?.();
    server.close();
    await fs.rm(userDataDir, { recursive: true, force: true }).catch(() => {});
  }
}

run().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
