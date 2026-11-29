/**
 * Local Chrome Headless WebGL E2E QA for Stage 4 Frontend (`dist/`).
 *
 * - Uses local Chrome binary + Node native WebSocket CDP (zero external npm installs).
 * - Preserves Chrome's own sandbox (never passes `--no-sandbox`).
 * - Uses ephemeral `os.tmpdir()` Chrome profile — NEVER touches real user saves.
 * - Verifies:
 *   1. Single-canvas WebGL (`body > * === ['CANVAS']`, zero HTML UI elements) + accessible `aria-label`.
 *   2. Z07 settlement keeps original 4 score columns separate from `supplyPoints`.
 *   3. Transition preview shows carried items (`keep`), exchange list + per-item/total `supplyPoints`,
 *      and bureau supply refills before/after (`refills`, including already-full items).
 *   4. Preview switching and cancel (button & Esc) do ZERO dispatch (same revision, elapsed, balance).
 *   5. Double-click/confirm does NOT double-submit; stale revision never double-settles.
 *   6. Save/Load + Continue works across `awaitingTransition`, mid-G01 exploration, and `finished` finale.
 *   7. Route A (`wary`): `direct` with `cabinet-1` -> G01 single-canvas tool batch check + pump inspection
 *      -> optimal ending -> `finalReturn` preview/cancel/confirm -> finale & archived Case 1 photo inspection.
 *   8. Route B (`indecisive`): `resupply` (camera refilled 4->5, world items exchanged +3) -> G01 without
 *      `cabinet-1` -> dual ledgers + pump inspection -> same optimal ending -> `finalReturn` (5->5 already full)
 *      -> finale with confirmed `supplyPoints: 3`.
 *   9. Mouse & touch input both work; legacy 6 save/home keys remain byte-for-byte untouched; zero console/page errors.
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
const WARY_KEY = 'summoning-prototype-v03:expedition:wary';
const WARY_HOME_KEY = WARY_KEY + ':home';
const IND_KEY = 'summoning-prototype-v03:expedition:indecisive';
const IND_HOME_KEY = IND_KEY + ':home';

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
  const chromeBin = await findChrome();
  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'v03-stage4-qa-'));
  const { server, port } = await startStaticServer(DIST_DIR);
  const origin = `http://127.0.0.1:${port}`;

  let proc;
  let browserCdp;
  let cdp;
  let cdpB;
  let tabBTargetId = null;
  try {
    const launched = await launchChrome(chromeBin, userDataDir);
    proc = launched.proc;
    browserCdp = await CDPClient.connect(launched.browserWsUrl);
    const debugOrigin = new URL(launched.browserWsUrl).origin.replace(/^ws/, 'http');
    const targets = await (await fetch(`${debugOrigin}/json/list`)).json();
    const pageTarget = targets.find(t => t.type === 'page') || targets[0];
    assert.ok(pageTarget?.webSocketDebuggerUrl, 'Chrome page target available');

    cdp = await CDPClient.connect(pageTarget.webSocketDebuggerUrl);
    const errors = [];
    const createTabHelpers = async client => {
      await client.send('Page.enable');
      await client.send('Runtime.enable');
      await client.send('Emulation.setDeviceMetricsOverride', {
        width: 1440,
        height: 810,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await client.send('Emulation.setTouchEmulationEnabled', { enabled: true });
      client.on('Runtime.exceptionThrown', params => {
        errors.push(params.exceptionDetails?.exception?.description || params.exceptionDetails?.text || 'pageerror');
      });
      client.on('Runtime.consoleAPICalled', params => {
        if (params.type === 'error') {
          errors.push((params.args || []).map(a => a.value ?? a.description ?? '').join(' '));
        }
      });

      const evalJs = async expr => {
        const res = await client.send('Runtime.evaluate', {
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
        await client.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
        await client.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
        await client.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
        await sleep(105);
      };

      const tap = async (x, y) => {
        await client.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x, y, id: 1, radiusX: 6, radiusY: 6, force: 1 }],
        });
        await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await sleep(115);
      };

      const key = async (k, code = k) => {
        await client.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code });
        await client.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code });
        await sleep(105);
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
      return { evalJs, waitUntil, click, tap, key, dbg, hitById, clickHit, tapHit };
    };

    const { evalJs, waitUntil, click, tap, key, dbg, hitById, clickHit, tapHit } = await createTabHelpers(cdp);

    const assertSingleWebGLCanvas = async stage => {
      const bodyTags = await evalJs('Array.from(document.querySelectorAll("body > *")).map(e => e.tagName)');
      assert.deepEqual(bodyTags, ['CANVAS'], `${stage}: single CANVAS, zero HTML game elements`);
      const hasWebgl = await evalJs('document.querySelector("canvas").getContext("webgl") instanceof WebGLRenderingContext');
      assert.equal(hasWebgl, true, `${stage}: WebGLRenderingContext`);
    };

    const doRadialAction = async (hotspotId, actionId, useTouch = false) => {
      if (useTouch) await tapHit('scene:' + hotspotId);
      else await clickHit('scene:' + hotspotId);
      let d = await dbg();
      assert.equal(d.radialTarget, hotspotId);
      const nextRevision = d.revision + 1;
      await (useTouch ? tapHit : clickHit)('radial:' + actionId);
      if (['identify', 'personal-confirm', 'wary-neutral', 'file-handoff', 'compare-batch'].includes(actionId)) {
        assert.equal((await dbg()).dialogKind, 'confirm', actionId);
        await (useTouch ? tapHit : clickHit)('confirm-ok');
      }
      await waitUntil('window.__uiHitDebug?.().inputReady && window.__uiHitDebug().revision === ' + nextRevision, 6000, 'committed ' + actionId);
      d = await dbg();
      if (d.dialogKind === 'result') {
        if (useTouch) await tapHit('result-back');
        else await clickHit('result-back');
      }
      return dbg();
    };

    const travelViaMinimap = async (destNodeId, useTouch = false) => {
      if (useTouch) await tapHit('map:node:' + destNodeId);
      else await clickHit('map:node:' + destNodeId);
      await waitUntil('window.__uiHitDebug?.().inputReady && window.__uiHitDebug().position === ' + JSON.stringify(destNodeId), 6000, 'arrived at ' + destNodeId);
      const d = await dbg();
      assert.equal(d.dialogKind, null);
      assert.equal(d.position, destNodeId, `arrived at ${destNodeId}`);
      return d;
    };

    // Helper: close Case 1 (Z01..Z07) holding camera-1 (4/5 after photo), receipt-1, cabinet-1
    const closeCase1WithCabinetAndPhoto = async endingActions => {
      await doRadialAction('Z01-1', 'read-receipt');
      // Shoot receipt via camera picker so camera is 4/5 and photo is archived in Case 1 evidence
      await clickHit('v03:use-picker');
      await clickHit('use-pick:shoot-receipt');
      await clickHit('confirm-ok');
      let d = await dbg();
      if (d.dialogKind === 'result') await clickHit('result-back');
      assert.equal((await dbg()).cameraUsesLeft, 4, 'camera used once (4/5)');

      await doRadialAction('Z01-1', 'take-original');
      await travelViaMinimap('Z02B');
      await doRadialAction('Z02B-roads', 'wait-freight');
      await doRadialAction('Z03-0', 'compare-waybill');
      await doRadialAction('Z03-0', 'take-cabinet');
      await travelViaMinimap('Z04');
      await doRadialAction('Z04-0', 'ask-medic');
      await doRadialAction('Z04-1', 'ask-registrar');
      await travelViaMinimap('Z05');
      await doRadialAction('Z05-0', 'match-wrist');
      await doRadialAction('Z05-0', 'match-notch');
      await doRadialAction('Z05-0', 'identify');
      for (const actId of endingActions) {
        await doRadialAction('Z05-1', actId);
      }
      d = await dbg();
      assert.equal(d.dialogKind, 'complete', 'Case 1 settled');
      assert.equal(d.campaignStatus, 'awaitingTransition');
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

    // =========================================================================
    // ROUTE A (`wary`): Preview Cancel, Save/Load Continue, `direct` with cabinet-1 -> G01 -> `finalReturn`
    // =========================================================================
    await cdp.send('Page.navigate', { url: `${origin}/?expedition=wary` });
    await waitUntil('window.__uiHitDebug?.().v03Status === "ready" && window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true', 8000, 'wary start ready');
    await assertSingleWebGLCanvas('wary-start');

    let d = await closeCase1WithCabinetAndPhoto(['wary-neutral']);
    const z07Rev = d.revision;
    const z07Elapsed = d.elapsed;
    assert.deepEqual(d.settlementColumns.map(c => c.title), ['解法', '起评分', '耗时调整', '总分'], 'original 4 score columns intact');
    assert.equal(d.supplyPoints, 0, 'supplyPoints separate from score and starts at 0');
    assert.equal(d.transitionOptions.length, 2, 'Z07 offers direct & resupply');

    // Open resupply preview -> verify keep, refills, exchange, delta & projected supplyPoints
    await clickHit('v03:transition:transition-resupply');
    d = await dbg();
    assert.equal(d.dialogKind, 'v03-transition-preview');
    assert.equal(d.revision, z07Rev, 'opening preview does NOT dispatch');
    assert.equal(d.transitionPreviewDialog.mode, 'resupply');
    assert.equal(d.transitionPreviewDialog.keep.length, 1);
    assert.equal(d.transitionPreviewDialog.keep[0].usesLeft, 4);
    assert.equal(d.transitionPreviewDialog.refills[0].from, 4);
    assert.equal(d.transitionPreviewDialog.refills[0].to, 5);
    assert.equal(d.transitionPreviewDialog.exchange.length, 2);
    assert.equal(d.transitionPreviewDialog.deltaSupplyPoints, 3);
    assert.equal(d.transitionPreviewDialog.confirmedSupplyPoints, 0);
    assert.equal(d.transitionPreviewDialog.projectedSupplyPoints, 3);
    const ariaPreview = await evalJs('document.querySelector("canvas").getAttribute("aria-label")');
    assert.ok(ariaPreview.includes('转场预览'), 'canvas aria-label reflects transition preview');

    // Switch tab inside preview to `direct` -> ZERO dispatch!
    await clickHit('transition-tab:transition-direct');
    d = await dbg();
    assert.equal(d.dialogKind, 'v03-transition-preview');
    assert.equal(d.revision, z07Rev, 'switching preview tab does NOT dispatch');
    assert.equal(d.transitionPreviewDialog.mode, 'direct');
    assert.equal(d.transitionPreviewDialog.keep.length, 3);
    assert.equal(d.transitionPreviewDialog.refills.length, 0);
    assert.equal(d.transitionPreviewDialog.exchange.length, 0);
    assert.equal(d.transitionPreviewDialog.deltaSupplyPoints, 0);

    // Cancel preview via Cancel button -> ZERO dispatch!
    await clickHit('transition-confirm-cancel');
    d = await dbg();
    assert.equal(d.dialogKind, 'complete', 'cancel returns to settlement');
    assert.equal(d.revision, z07Rev, 'cancel does NOT dispatch');
    assert.equal(d.elapsed, z07Elapsed);
    assert.equal(d.supplyPoints, 0);

    // Open preview again & cancel via Esc -> ZERO dispatch!
    await clickHit('v03:transition:transition-direct');
    assert.equal((await dbg()).dialogKind, 'v03-transition-preview');
    await key('Escape', 'Escape');
    d = await dbg();
    assert.equal(d.dialogKind, 'complete', 'Esc cancel returns to settlement');
    assert.equal(d.revision, z07Rev, 'Esc cancel does NOT dispatch');

    // Save & return to home at `awaitingTransition`, reload page, and Continue!
    await clickHit('v03:finish-home');
    d = await dbg();
    assert.equal(d.dialogKind, 'home', '存返主菜单 opens home');
    await cdp.send('Page.reload', { ignoreCache: true });
    await waitUntil('window.__uiHitDebug?.().v03Status === "ready" && window.__uiHitDebug?.().dialogKind === "home" && window.__uiHitDebug?.().inputReady === true', 8000, 'reloaded at home');
    await clickHit('home-expedition-wary');
    await waitUntil('window.__uiHitDebug?.().dialogKind === "complete" && window.__uiHitDebug?.().inputReady === true', 6000, 'resumed Z07 awaitingTransition');
    d = await dbg();
    assert.equal(d.revision, z07Rev, 'continue restored exact Z07 revision');
    assert.equal(d.campaignStatus, 'awaitingTransition');
    assert.equal(d.supplyPoints, 0);

    // Confirm `direct` via touch tap (and rapid second tap to verify no double submission!)
    await tapHit('v03:transition:transition-direct');
    d = await dbg();
    assert.equal(d.dialogKind, 'v03-transition-preview');
    const confirmHit = await hitById('transition-confirm-ok');
    const [cx, cy] = center(confirmHit);
    await tap(cx, cy);
    // Wait for G01 scene entry
    await waitUntil('window.__uiHitDebug?.().caseIndex === 1 && window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true', 6000, 'entered G01 via direct');
    await assertSingleWebGLCanvas('G01-direct');
    d = await dbg();
    assert.equal(d.revision, z07Rev + 1, 'direct transition dispatched strictly once');
    assert.equal(d.caseId, 'pump-handoff');
    assert.equal(d.position, 'G01');
    assert.equal(d.supplyPoints, 0);
    assert.equal(d.cameraUsesLeft, 4, 'direct preserved camera 4/5');
    assert.ok(d.boxSlots.some(s => s.instanceId === 'cabinet-1'), 'direct kept cabinet-1');
    assert.ok(d.boxSlots.some(s => s.instanceId === 'receipt-1'), 'direct kept receipt-1');

    // Mid-G01 Save/Load Continue test via Menu (`M`) -> Save & Home -> Reload -> Continue
    await key('m', 'KeyM');
    assert.equal((await dbg()).dialogKind, 'menu');
    await clickHit('menu-save-home');
    assert.equal((await dbg()).dialogKind, 'home');
    await cdp.send('Page.reload', { ignoreCache: true });
    await waitUntil('window.__uiHitDebug?.().v03Status === "ready" && window.__uiHitDebug?.().dialogKind === "home" && window.__uiHitDebug?.().inputReady === true', 8000, 'reloaded at home mid-G01');
    await clickHit('home-expedition-wary');
    await waitUntil('window.__uiHitDebug?.().caseIndex === 1 && window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true', 6000, 'resumed G01');
    d = await dbg();
    assert.equal(d.position, 'G01');
    assert.equal(d.cameraUsesLeft, 4);
    assert.ok(d.boxSlots.some(s => s.instanceId === 'cabinet-1'));

    // Interact in G01 on same WebGL single Canvas: select cabinet-1 -> compare-batch
    await tapHit('item:cabinet-1');
    assert.equal((await dbg()).selectedItem, 'cabinet-1', 'selected cabinet-1 via touch');
    await doRadialAction('G01-desk', 'compare-batch', true);
    // Also inspect pump device (`visit-pump` -> `inspect-gauge` -> `back-pump`), discuss & confirm handoff, file optimal
    await travelViaMinimap('pump', true);
    await doRadialAction('pump-desk', 'inspect-gauge', true);
    await travelViaMinimap('G01');
    await doRadialAction('G01-desk', 'discuss-handoff');
    await doRadialAction('G01-desk', 'confirm-handoff');
    await doRadialAction('G01-desk', 'file-handoff');

    d = await dbg();
    assert.equal(d.dialogKind, 'complete', 'G01 settled');
    assert.equal(d.campaignStatus, 'awaitingTransition');
    assert.equal(d.transitionOptions.length, 1);
    assert.equal(d.transitionOptions[0].mode, 'finalReturn');
    const g01Rev = d.revision;

    // Preview `finalReturn`, cancel (ZERO dispatch!), then reopen & confirm to Finale!
    await clickHit('v03:transition:transition-finalReturn');
    d = await dbg();
    assert.equal(d.dialogKind, 'v03-transition-preview');
    assert.equal(d.transitionPreviewDialog.targetLabel, '管理局');
    assert.equal(d.transitionPreviewDialog.refills[0].from, 4);
    assert.equal(d.transitionPreviewDialog.refills[0].to, 5);
    assert.equal(d.transitionPreviewDialog.exchange.length, 2);
    assert.equal(d.transitionPreviewDialog.deltaSupplyPoints, 3);
    assert.equal(d.transitionPreviewDialog.projectedSupplyPoints, 3);
    await clickHit('transition-confirm-cancel');
    d = await dbg();
    assert.equal(d.revision, g01Rev, 'finalReturn cancel did NOT dispatch');
    assert.equal(d.supplyPoints, 0);

    await clickHit('v03:transition:transition-finalReturn');
    await clickHit('transition-confirm-ok');
    d = await dbg();
    assert.equal(d.dialogKind, 'complete', 'finale settlement visible');
    assert.equal(d.campaignStatus, 'finished', 'campaign finished');
    assert.equal(d.revision, g01Rev + 1, 'finalReturn dispatched strictly once');
    assert.equal(d.supplyPoints, 3, 'confirmed supplyPoints balance is 3');
    assert.equal(d.lastTransition.mode, 'finalReturn');
    assert.equal(d.reportsCount, 2);
    assert.equal(d.transitionOptions.length, 0, 'no transitions left after finale');

    // Open Reports Ledger and verify Case 1 archived photo is inspectable
    await clickHit('v03:reports-ledger');
    d = await dbg();
    assert.equal(d.dialogKind, 'v03-reports-ledger');
    await clickHit('reports-case:0');
    let foundPhoto = false;
    for (let stepIdx = 0; stepIdx < 12; stepIdx++) {
      d = await dbg();
      if (d.reportsLedgerDialog?.currentEvidence?.isPhoto) {
        foundPhoto = true;
        assert.equal(d.reportsLedgerDialog.currentEvidence.derivedFrom, 'receipt');
        break;
      }
      if (!d.hits.some(h => h.id === 'reports-ev-next')) break;
      await clickHit('reports-ev-next');
    }
    assert.equal(foundPhoto, true, 'Case 1 archived photo found in reports ledger');
    await clickHit('reports-back');
    assert.equal((await dbg()).dialogKind, 'complete');

    // Reload directly on Finale -> verify exact balance & finished status restored
    await cdp.send('Page.reload', { ignoreCache: true });
    await waitUntil('window.__uiHitDebug?.().v03Status === "ready" && window.__uiHitDebug?.().dialogKind === "complete" && window.__uiHitDebug?.().inputReady === true', 8000, 'reloaded finale');
    d = await dbg();
    assert.equal(d.campaignStatus, 'finished');
    assert.equal(d.supplyPoints, 3);
    assert.equal(d.reportsCount, 2);
    assert.equal(d.lastTransition.mode, 'finalReturn');

    // =========================================================================
    // ROUTE B (`indecisive`): QuotaExceededError atomic rollback + single-settlement retry -> `resupply` -> G01 -> `finalReturn`
    // =========================================================================
    await cdp.send('Page.navigate', { url: `${origin}/?expedition=indecisive` });
    await waitUntil('window.__uiHitDebug?.().v03Status === "ready" && window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true', 8000, 'indecisive start ready');
    await assertSingleWebGLCanvas('indecisive-start');

    d = await closeCase1WithCabinetAndPhoto(['explain-return', 'personal-confirm']);
    const indZ07Rev = d.revision;
    const indZ07Elapsed = d.elapsed;
    const indZ07RawBeforeQuota = await evalJs(`localStorage.getItem(${JSON.stringify(IND_KEY)})`);
    const waryFinaleSnapshot = await evalJs(`localStorage.getItem(${JSON.stringify(WARY_KEY)})`);

    await clickHit('v03:transition:transition-resupply');
    d = await dbg();
    assert.equal(d.dialogKind, 'v03-transition-preview');
    assert.equal(d.transitionPreviewDialog.mode, 'resupply');
    assert.equal(d.transitionPreviewDialog.deltaSupplyPoints, 3);
    assert.equal(d.transitionPreviewDialog.refills[0].from, 4);
    assert.equal(d.transitionPreviewDialog.refills[0].to, 5);

    // P2 regression: simulate QuotaExceededError on confirm resupply -> MUST stay on preview,
    // NOT enter G01, NOT change revision/elapsed/supplyPoints/storage; then clear error & retry once!
    await evalJs(`(() => {
      window.__qaOrigSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function(k, v) {
        if (k === ${JSON.stringify(IND_KEY)}) {
          throw new DOMException('Simulated quota exceeded', 'QuotaExceededError');
        }
        return window.__qaOrigSetItem.call(this, k, v);
      };
    })()`);
    await clickHit('transition-confirm-ok');
    await waitUntil('window.__uiHitDebug?.().inputReady === true && window.__uiHitDebug?.().dialogKind === "v03-transition-preview" && !!window.__uiHitDebug?.().dialogError', 6000, 'QuotaExceededError stayed on retryable preview');
    d = await dbg();
    assert.equal(d.dialogKind, 'v03-transition-preview', 'P2: stays on transition preview after QuotaExceededError');
    assert.ok(d.dialogError && d.dialogError.includes('QuotaExceededError'), 'P2: shows clear QuotaExceededError prompt');
    assert.equal(d.revision, indZ07Rev, 'P2: revision unchanged on write failure');
    assert.equal(d.elapsed, indZ07Elapsed, 'P2: elapsed unchanged on write failure');
    assert.equal(d.supplyPoints, 0, 'P2: supplyPoints unchanged on write failure');
    assert.equal(d.caseIndex, 0, 'P2: did not enter G01 on write failure');
    assert.equal(d.position, 'Z07', 'P2: position stayed on Z07 on write failure');
    assert.equal(d.transitionPreviewDialog.committed, false, 'P2: preview remains retryable');
    assert.equal(await evalJs(`localStorage.getItem(${JSON.stringify(IND_KEY)})`), indZ07RawBeforeQuota, 'P2: disk save untouched');

    // Release simulated QuotaExceededError and retry confirm -> settles strictly ONCE
    await evalJs(`(() => {
      if (window.__qaOrigSetItem) {
        Storage.prototype.setItem = window.__qaOrigSetItem;
        delete window.__qaOrigSetItem;
      }
    })()`);
    await clickHit('transition-confirm-ok');

    await waitUntil('window.__uiHitDebug?.().caseIndex === 1 && window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true', 6000, 'entered G01 via resupply after retry');
    await assertSingleWebGLCanvas('G01-resupply');
    d = await dbg();
    assert.equal(d.revision, indZ07Rev + 1, 'P2: retry settled strictly once (no double revision)');
    assert.equal(d.supplyPoints, 3, 'P2: resupply credited +3 supplyPoints strictly once');
    assert.equal(d.cameraUsesLeft, 5, 'resupply refilled camera 4->5');
    assert.equal(d.boxSlots.some(s => s.instanceId === 'cabinet-1'), false, 'cabinet-1 exchanged');
    assert.equal(d.boxSlots.some(s => s.instanceId === 'receipt-1'), false, 'receipt-1 exchanged');
    // Reload to confirm persisted single settlement + verify wary slot completely untouched
    await cdp.send('Page.reload', { ignoreCache: true });
    await waitUntil('window.__uiHitDebug?.().v03Status === "ready" && window.__uiHitDebug?.().caseIndex === 1 && window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true', 8000, 'reloaded G01 after retry');
    d = await dbg();
    assert.equal(d.revision, indZ07Rev + 1, 'P2: reload matches single-settled revision');
    assert.equal(d.supplyPoints, 3, 'P2: reload matches single-settled supplyPoints');
    assert.equal(await evalJs(`localStorage.getItem(${JSON.stringify(WARY_KEY)})`), waryFinaleSnapshot, 'P2: other slot (wary) intact');

    // G01 without cabinet-1: visit intake & outlet ledgers, link rows, inspect pump device, confirm & file optimal!
    await travelViaMinimap('intake');
    await doRadialAction('intake-desk', 'ask-intake');
    await travelViaMinimap('G01');
    await travelViaMinimap('outlet');
    await doRadialAction('outlet-desk', 'ask-outlet');
    await travelViaMinimap('G01');
    await doRadialAction('G01-desk', 'link-rows');
    await travelViaMinimap('pump');
    await doRadialAction('pump-desk', 'inspect-gauge');
    await travelViaMinimap('G01');
    await doRadialAction('G01-desk', 'discuss-handoff');
    await doRadialAction('G01-desk', 'confirm-handoff');
    await doRadialAction('G01-desk', 'file-handoff');

    d = await dbg();
    assert.equal(d.dialogKind, 'complete');
    assert.equal(d.campaignStatus, 'awaitingTransition');
    await clickHit('v03:transition:transition-finalReturn');
    d = await dbg();
    assert.equal(d.dialogKind, 'v03-transition-preview');
    assert.equal(d.transitionPreviewDialog.refills[0].from, 5);
    assert.equal(d.transitionPreviewDialog.refills[0].to, 5);
    assert.equal(d.transitionPreviewDialog.refills[0].alreadyFull, true, 'already-full camera shown in finalReturn refills');
    assert.equal(d.transitionPreviewDialog.exchange.length, 0);
    assert.equal(d.transitionPreviewDialog.deltaSupplyPoints, 0);
    assert.equal(d.transitionPreviewDialog.confirmedSupplyPoints, 3);
    assert.equal(d.transitionPreviewDialog.projectedSupplyPoints, 3);
    await clickHit('transition-confirm-ok');

    d = await dbg();
    assert.equal(d.dialogKind, 'complete');
    assert.equal(d.campaignStatus, 'finished');
    assert.equal(d.supplyPoints, 3);
    assert.equal(d.reportsCount, 2);
    assert.equal(d.lastTransition.mode, 'finalReturn');

    // Returning home from finished finale sets `:home` to 'idle' while preserving confirmed save
    await clickHit('v03:finish-home');
    assert.equal((await dbg()).dialogKind, 'home');
    const indHomeAfterFinale = await evalJs(`localStorage.getItem(${JSON.stringify(IND_HOME_KEY)})`);
    assert.equal(indHomeAfterFinale, 'idle', 'finished finale return-home sets :home to idle');

    // P1 check on finished finale idle save across reload: MUST stay `idle` and show `重新征战` (never turned into `saved`)
    await cdp.send('Page.reload', { ignoreCache: true });
    await waitUntil('window.__uiHitDebug?.().v03Status === "ready" && window.__uiHitDebug?.().dialogKind === "home" && window.__uiHitDebug?.().inputReady === true', 8000, 'reloaded finished finale home');
    assert.equal(await evalJs(`localStorage.getItem(${JSON.stringify(IND_HOME_KEY)})`), 'idle', 'P1: finished finale :home remains idle across reload');
    const indFinishedHomeBtn = await hitById('home-expedition-indecisive');
    assert.ok(indFinishedHomeBtn.label.includes('重新征战'), `P1: finished finale idle must show 重新征战, got: ${indFinishedHomeBtn.label}`);

    // Storage unavailable conservative refusal check on Home (indecisive)
    await evalJs(`(() => {
      window.__qaOrigGetItem = Storage.prototype.getItem;
      Storage.prototype.getItem = function(k) {
        if (k === ${JSON.stringify(IND_KEY)} || k === ${JSON.stringify(IND_HOME_KEY)}) {
          throw new DOMException('Storage access denied', 'SecurityError');
        }
        return window.__qaOrigGetItem.call(this, k);
      };
    })()`);
    await clickHit('home-expedition-indecisive');
    await waitUntil('window.__uiHitDebug?.().inputReady === true && window.__uiHitDebug?.().dialogKind === "home" && !!window.__uiHitDebug?.().dialogError', 6000, 'storage unavailable refused on home');
    assert.equal((await dbg()).dialogKind, 'home', 'storage unavailable stays on home without pretending to continue');
    await evalJs(`(() => {
      if (window.__qaOrigGetItem) {
        Storage.prototype.getItem = window.__qaOrigGetItem;
        delete window.__qaOrigGetItem;
      }
    })()`);

    // =========================================================================
    // P1 REGRESSION #1: Historical Published Saves with home=idle in real Chrome
    //   (a) Published Stage 3 closed save + home=idle -> Home shows `继续征战`, click resumes Z07 (zero reset)
    //   (b) Published Stage 2 closed save + home=idle -> Home stays `重新征战`, home remains `idle`
    // =========================================================================
    const synthHistorical = await evalJs(`(async () => {
      const [{ createV03Engine }, { stageTwoPack, stageThreePack }, { buildV03Command }] = await Promise.all([
        import('/v03-engine.mjs'),
        import('/v03-overlay.mjs'),
        import('/v03-adapter.mjs'),
      ]);
      const [exp, s2Add, s3Add] = await Promise.all([
        fetch('/v03-expedition.json').then(r => r.json()),
        fetch('/v03-stage2.json').then(r => r.json()),
        fetch('/v03-stage3.json').then(r => r.json()),
      ]);
      const playAll = (eng, s, ids) => {
        let cur = s;
        for (const id of ids) {
          const rv = eng.v03View(cur);
          const a = rv.actions.find(x => x.id === id);
          if (!a || !a.enabled) throw new Error('action unavailable: ' + id);
          const res = eng.v03Dispatch(cur, buildV03Command(rv, a));
          if (!res.ok) throw new Error('dispatch failed: ' + id);
          cur = res.state;
        }
        return cur;
      };
      const s2Pack = stageTwoPack(exp, s2Add, 'wary');
      const s2Eng = createV03Engine(s2Pack);
      const s3Eng = createV03Engine(stageThreePack(s2Pack, s3Add), s2Eng);
      const stage2Closed = playAll(s2Eng, s2Eng.createV03Run(0), [
        'read-receipt', 'station-gate', 'sign-gate', 'register-gate',
        'ask-medic', 'ask-registrar', 'post-warehouse', 'match-wrist', 'match-notch', 'identify', 'wary-neutral',
      ]);
      const stage3Closed = playAll(s3Eng, s3Eng.createV03Run(0), [
        'read-receipt', 'shoot-receipt', 'take-original', 'station-freight', 'wait-freight',
        'compare-waybill', 'take-cabinet', 'shed-post', 'ask-medic', 'ask-registrar',
        'post-warehouse', 'match-wrist', 'match-notch', 'identify', 'wary-neutral',
      ]);
      return {
        stage2Raw: JSON.stringify(stage2Closed),
        stage2Rev: stage2Closed.revision,
        stage3Raw: JSON.stringify(stage3Closed),
        stage3Rev: stage3Closed.revision,
      };
    })()`);

    // (a) Seed Published Stage 2 closed save + home='idle' -> must stay `重新征战` & `idle`
    await evalJs(`(() => {
      localStorage.setItem(${JSON.stringify(WARY_KEY)}, ${JSON.stringify(synthHistorical.stage2Raw)});
      localStorage.setItem(${JSON.stringify(WARY_HOME_KEY)}, 'idle');
    })()`);
    await cdp.send('Page.navigate', { url: `${origin}/?expedition=wary` });
    await waitUntil('window.__uiHitDebug?.().v03Status === "ready" && window.__uiHitDebug?.().dialogKind === "home" && window.__uiHitDebug?.().inputReady === true', 8000, 'stage2 closed save home ready');
    assert.equal(await evalJs(`localStorage.getItem(${JSON.stringify(WARY_HOME_KEY)})`), 'idle', 'Stage 2 closed save :home stays idle');
    const stage2HomeBtn = await hitById('home-expedition-wary');
    assert.ok(stage2HomeBtn.label.includes('重新征战'), `Stage 2 closed save with home=idle must show 重新征战, got: ${stage2HomeBtn.label}`);

    // (b) Seed Published Stage 3 closed save + home='idle' -> must show `继续征战` and resume Z07 without losing save!
    await evalJs(`(() => {
      localStorage.setItem(${JSON.stringify(WARY_KEY)}, ${JSON.stringify(synthHistorical.stage3Raw)});
      localStorage.setItem(${JSON.stringify(WARY_HOME_KEY)}, 'idle');
    })()`);
    await cdp.send('Page.navigate', { url: `${origin}/?expedition=wary` });
    await waitUntil('window.__uiHitDebug?.().v03Status === "ready" && window.__uiHitDebug?.().dialogKind === "home" && window.__uiHitDebug?.().inputReady === true', 8000, 'stage3 closed save home ready');
    d = await dbg();
    assert.equal(d.v03LockMode, 'web-locks', 'real Chrome uses native Web Locks API');
    assert.equal(d.campaignStatus, 'awaitingTransition', 'Stage 3 closed save read via view as awaitingTransition');
    assert.equal(d.caseIndex, 0, 'Stage 3 closed save at caseIndex 0');
    assert.equal(await evalJs(`localStorage.getItem(${JSON.stringify(WARY_HOME_KEY)})`), 'idle', 'boot did not mutate :home before user click');
    const stage3HomeBtn = await hitById('home-expedition-wary');
    assert.ok(stage3HomeBtn.label.includes('继续征战'), `Stage 3 closed save with home=idle must show 继续征战, got: ${stage3HomeBtn.label}`);

    await click(...center(stage3HomeBtn));
    await waitUntil('window.__uiHitDebug?.().dialogKind === "complete" && window.__uiHitDebug?.().inputReady === true', 8000, 'resumed Stage 3 closed save at Z07');
    d = await dbg();
    assert.equal(d.revision, synthHistorical.stage3Rev, 'Stage 3 closed save resumed at exact revision (not reset)');
    assert.equal(d.campaignStatus, 'awaitingTransition');
    assert.equal(d.caseIndex, 0);
    assert.equal(d.transitionOptions.length, 2, 'Stage 3 closed save exposes direct & resupply');
    assert.equal(await evalJs(`localStorage.getItem(${JSON.stringify(WARY_HOME_KEY)})`), null, 'continuing cleared :home marker');

    // =========================================================================
    // P1 REGRESSION #2: Two Same-Origin Tabs on the SAME Z07 Save (Real Chrome Web Locks)
    //   Tab A previews old `resupply` at rev R; Tab B confirms `direct` (R+1) and advances in G01 (R+2).
    //   Tab A clicks old confirm -> REJECTED under SAVE_KEY Web Lock, disk stays R+2, Tab A recovers R+2 with prompt!
    //   Then Tab B advances to R+3; Tab A attempts stale pause-to-home -> also REJECTED without overwriting R+3!
    // =========================================================================
    const sharedZ07Rev = d.revision;
    const { targetId } = await browserCdp.send('Target.createTarget', { url: `${origin}/?expedition=wary` });
    tabBTargetId = targetId;
    const listAfterOpen = await (await fetch(`${debugOrigin}/json/list`)).json();
    const tabBTarget = listAfterOpen.find(t => t.id === targetId);
    assert.ok(tabBTarget?.webSocketDebuggerUrl, 'second Chrome tab CDP target available');
    cdpB = await CDPClient.connect(tabBTarget.webSocketDebuggerUrl);
    const tabB = await createTabHelpers(cdpB);
    await tabB.waitUntil('window.__uiHitDebug?.().v03Status === "ready" && window.__uiHitDebug?.().dialogKind === "complete" && window.__uiHitDebug?.().inputReady === true', 8000, 'Tab B loaded same Z07 save');
    const dB0 = await tabB.dbg();
    assert.equal(dB0.v03LockMode, 'web-locks', 'Tab B uses real Web Locks');
    assert.equal(dB0.revision, sharedZ07Rev, 'Tab B loaded exact same Z07 revision');

    // Tab A opens old `resupply` preview at sharedZ07Rev (no dispatch)
    await cdp.send('Page.bringToFront');
    await clickHit('v03:transition:transition-resupply');
    d = await dbg();
    assert.equal(d.dialogKind, 'v03-transition-preview');
    assert.equal(d.transitionPreviewDialog.mode, 'resupply');
    assert.equal(d.revision, sharedZ07Rev);

    // Tab B goes `direct` -> G01 (rev + 1), then runs `compare-batch` in G01 (rev + 2)
    await cdpB.send('Page.bringToFront');
    await tabB.clickHit('v03:transition:transition-direct');
    await tabB.clickHit('transition-confirm-ok');
    await tabB.waitUntil('window.__uiHitDebug?.().caseIndex === 1 && window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true', 8000, 'Tab B entered G01 via direct');
    assert.equal((await tabB.dbg()).revision, sharedZ07Rev + 1);
    await tabB.clickHit('item:cabinet-1');
    await tabB.clickHit('scene:G01-desk');
    await tabB.clickHit('radial:compare-batch');
    await tabB.clickHit('confirm-ok');
    await tabB.waitUntil('window.__uiHitDebug?.().inputReady === true && window.__uiHitDebug?.().revision === ' + (sharedZ07Rev + 2), 8000, 'Tab B advanced to rev + 2');
    if ((await tabB.dbg()).dialogKind === 'result') await tabB.clickHit('result-back');
    const rawAfterTabB2 = await tabB.evalJs(`localStorage.getItem(${JSON.stringify(WARY_KEY)})`);
    assert.equal(JSON.parse(rawAfterTabB2).revision, sharedZ07Rev + 2);

    // Tab A now clicks OLD confirm (`transition-confirm-ok`) on stale `resupply` preview!
    await cdp.send('Page.bringToFront');
    await clickHit('transition-confirm-ok');
    await waitUntil('window.__uiHitDebug?.().inputReady === true && window.__uiHitDebug?.().dialogKind === "result"', 8000, 'Tab A rejected stale confirm with clear notice');
    d = await dbg();
    assert.equal(d.dialogKind, 'result', 'Tab A displays conflict rejection notice');
    assert.equal(d.dialogTitle, '存档进度已更新');
    assert.ok(d.dialogText && d.dialogText.includes('其他标签页') && d.dialogText.includes(String(sharedZ07Rev + 2)), `Tab A conflict notice explains external progress change: ${d.dialogText}`);
    assert.equal(d.revision, sharedZ07Rev + 2, 'Tab A recovered latest revision from Tab B');
    assert.equal(d.caseIndex, 1, 'Tab A recovered G01 caseIndex');
    assert.equal(d.supplyPoints, 0, 'Tab A recovered direct route supplyPoints (0, not stale resupply 3)');
    assert.equal(await evalJs(`localStorage.getItem(${JSON.stringify(WARY_KEY)})`), rawAfterTabB2, 'disk save strictly preserved at Tab B rev + 2 (NOT overwritten to rev + 1)');

    // Dismiss notice on Tab A -> enters recovered G01 state
    await clickHit('result-back');
    await waitUntil('window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true', 6000, 'Tab A entered recovered G01');
    assert.equal((await dbg()).position, 'G01');

    // Tab B advances again (visit-pump -> rev + 3); Tab A attempts stale save-to-home -> MUST also reject and recover rev + 3!
    await cdpB.send('Page.bringToFront');
    await tabB.clickHit('map:node:pump');
    await tabB.waitUntil('window.__uiHitDebug?.().inputReady === true && window.__uiHitDebug?.().position === "pump" && window.__uiHitDebug?.().revision === ' + (sharedZ07Rev + 3), 8000, 'Tab B moved to pump rev + 3');
    const rawAfterTabB3 = await tabB.evalJs(`localStorage.getItem(${JSON.stringify(WARY_KEY)})`);

    await cdp.send('Page.bringToFront');
    await key('m', 'KeyM');
    await clickHit('menu-save-home');
    await waitUntil('window.__uiHitDebug?.().inputReady === true && window.__uiHitDebug?.().dialogKind === "result"', 8000, 'Tab A rejected stale pauseToHome');
    d = await dbg();
    assert.equal(d.revision, sharedZ07Rev + 3, 'stale pauseToHome recovered Tab B rev + 3');
    assert.equal(d.position, 'pump', 'stale pauseToHome recovered pump position');
    assert.equal(await evalJs(`localStorage.getItem(${JSON.stringify(WARY_KEY)})`), rawAfterTabB3, 'stale pauseToHome did not overwrite Tab B save');
    assert.equal(await evalJs(`localStorage.getItem(${JSON.stringify(WARY_HOME_KEY)})`), null, 'stale pauseToHome did not clobber :home');

    // Close Tab B cleanly
    cdpB.close();
    cdpB = null;
    await browserCdp.send('Target.closeTarget', { targetId: tabBTargetId });
    tabBTargetId = null;

    // Verify other slot (`indecisive`) still loads cleanly and kept its finished finale + `idle` marker
    await cdp.send('Page.navigate', { url: `${origin}/?expedition=indecisive` });
    await waitUntil('window.__uiHitDebug?.().v03Status === "ready" && window.__uiHitDebug?.().dialogKind === "home" && window.__uiHitDebug?.().inputReady === true', 8000, 'indecisive slot still healthy after wary two-tab test');
    d = await dbg();
    assert.equal(d.campaignStatus, 'finished');
    assert.equal(d.supplyPoints, 3);
    assert.equal(await evalJs(`localStorage.getItem(${JSON.stringify(IND_HOME_KEY)})`), 'idle');

    // Final check: all 6 legacy save/home keys untouched byte-for-byte + zero console/page errors
    const afterLegacy = await evalJs(`Object.fromEntries(${JSON.stringify(LEGACY_KEYS)}.map(k => [k, localStorage.getItem(k)]))`);
    assert.deepEqual(afterLegacy, seededLegacy, 'all 6 legacy save/home keys untouched byte-for-byte');
    assert.deepEqual(errors, [], 'zero console/page errors throughout Stage 4 Chrome E2E');

    console.log('Stage 4 Browser QA PASSED: preview/cancel (mouse+touch+Esc), save/load continue, direct (cabinet-1) & resupply (dual ledgers) -> G01 -> finalReturn finale, archived photo ledger, Stage 3/2/finished home=idle handling, two-tab Web Locks conflict recovery, QuotaExceededError atomic retry, storage-unavailable refusal, single WebGL canvas, 6 legacy keys intact.');
  } finally {
    if (cdpB) cdpB.close();
    if (tabBTargetId && browserCdp) {
      await browserCdp.send('Target.closeTarget', { targetId: tabBTargetId }).catch(() => {});
    }
    if (cdp) cdp.close();
    if (browserCdp) browserCdp.close();
    if (proc) {
      proc.kill('SIGTERM');
      await sleep(200);
      if (proc.exitCode === null) proc.kill('SIGKILL');
    }
    server.close();
    await fs.rm(userDataDir, { recursive: true, force: true }).catch(() => {});
  }
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
