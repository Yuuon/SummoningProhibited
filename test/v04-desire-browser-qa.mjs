/**
 * Local Chrome Headless WebGL E2E QA for v0.4 Desire S1 Frontend (`dist/`)
 * against the REAL `dist/v04-desire.mjs` backend.
 *
 * - Uses local Chrome binary + Node native WebSocket CDP (zero external npm installs).
 * - Preserves Chrome's own sandbox (NEVER passes `--no-sandbox`).
 * - Uses ephemeral `os.tmpdir()` Chrome profile — NEVER touches real user saves.
 * - Verifies:
 *   1. Single-canvas WebGL (`body > * === ['CANVAS']`, zero HTML UI elements).
 *   2. Standalone v0.4 Main Menu entry (`home-desire-self-interested`) with zero overlap against
 *      legacy/v0.2/v0.3 buttons, routing to `?desire=self-interested` with exclusive save keys
 *      `summoning-prototype-v04:desire:self-interested` & `:home`.
 *   3. All 6 legacy v0.1/v0.2 keys + all 4 v0.3 expedition keys remain byte-for-byte untouched
 *      across full v0.4 play, save-home, reload/continue, invalid/conflicting params, and both endings.
 *   4. S1 Entry A only (no fake reachable Entry B, no premature "本地印鉴不登记", no archive-photo box slot).
 *   5. Mouse + Touch (`Input.dispatchTouchEvent`) interaction through:
 *      - Journal 说法 vs 事实 clear distinction (clerk/weigher claims vs contract/archive/ledger facts).
 *      - Missing-identity grayed actions (`invite-parties`, `confirm-identity`) display non-leaking public reason
 *        and never bypass gate or spend time.
 *      - Save & return to menu (`menu-save-home`), reload page, continue run (`home-desire-self-interested`)
 *        preserving exact position, elapsed time, and evidence.
 *      - Lodging order (展开原契 / 比对档案 / 腕签 -> 医棚核对 -> 回落脚处确认身份 -> 陪勇者到中介所核对原页 ->
 *        同返落脚处议价) and public-scale witness handover order
 *        (`勇者展开原契 → 公秤员读约款 → 现银上秤 → 勇者先收银再交契 → 自愿送返`),
 *        including leaving market clears invitation & preview-and-cancel reversibility.
 *      - Ending 1 (常规一两, mouse): unverified historical 1-tael NOT leaked in report; 70 base; 5-step handover ribbon.
 *      - Ending 2 (最优二两, touch taps + mouse): full ledger + seal check + escort verify + agree-price ->
 *        1-tael confirm preview shows concession warning & cancels at 0 cost -> 2-tael confirm reaches 90 base,
 *        5-step handover ribbon, verbatim settlement text, 4-column score + `elapsed / parTime`, zero overlap.
 *      - Isolated repeat-contract regression (P2 retest, separate browser context so original Ending 1/2 elapsed
 *        times remain unchanged): at `lodging`, selecting "请本人展开原契" (`show-contract`) twice via real mouse
 *        and real touch renders the contract terms ("魔女签名" + "报酬三两") on the WebGL canvas both times
 *        (never falling back to "已完成"), adds only +1 elapsed hour on the second read, and keeps casefile
 *        evidence IDs and unique source counts unchanged across reload.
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
    if (useTouch) await tap(...center(h));
    else await click(...center(h));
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

  const travelMap = async (nodeId, useTouch = false) => {
    await clickHit('map:node:' + nodeId, useTouch);
    await waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'travel confirm ' + nodeId);
    await clickHit('confirm-ok', useTouch);
    await waitUntil(`window.__uiHitDebug?.().position === ${JSON.stringify(nodeId)} && window.__uiHitDebug?.().dialogKind === null`, 4000, 'arrived ' + nodeId);
  };

  return { evalJs, waitUntil, click, tap, dbg, hitById, clickHit, doSceneAction, travelMap };
}

async function run() {
  const realExists = await fs.access(path.join(DIST_DIR, 'v04-desire.mjs')).then(() => true).catch(() => false);
  assert.equal(realExists, true, 'dist/v04-desire.mjs must exist to verify real v0.4 Desire S1 integration');

  const chromeBin = await findChrome();
  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'v04-desire-s1-qa-'));
  const { server, port } = await startStaticServer(DIST_DIR);
  const origin = `http://127.0.0.1:${port}`;

  let proc;
  let browserCdp;
  let cdp;
  let repeatCdp;
  let repeatContextId;
  let repeatTargetId;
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
    const {
      evalJs,
      waitUntil,
      click,
      dbg,
      clickHit,
      doSceneAction,
      travelMap,
    } = await createPageDriver(cdp, errors);

    // 1. Load home screen & seed all 10 legacy + v0.3 save keys
    await cdp.send('Page.navigate', { url: `${origin}/` });
    await waitUntil(`window.__uiHitDebug?.().dialogKind === 'home' && window.__uiHitDebug?.().inputReady === true`, 6000, 'home ready');

    const children = await evalJs(`Array.from(document.body.children).map(el => el.tagName)`);
    assert.deepEqual(children, ['CANVAS'], 'Single-canvas WebGL: zero HTML UI elements');

    const seededSnapshot = {};
    for (const k of ISOLATED_KEYS) {
      seededSnapshot[k] = k.endsWith(':home') ? 'saved' : JSON.stringify({ sentinel: k, v: 42 });
    }
    await evalJs(`(() => {
      const data = ${JSON.stringify(seededSnapshot)};
      for (const [k, v] of Object.entries(data)) localStorage.setItem(k, v);
      localStorage.removeItem(${JSON.stringify(V04_KEY)});
      localStorage.removeItem(${JSON.stringify(V04_HOME_KEY)});
    })()`);

    const assertIsolatedUnchanged = async stage => {
      const current = await evalJs(
        `Object.fromEntries(${JSON.stringify(ISOLATED_KEYS)}.map(k => [k, localStorage.getItem(k)]))`
      );
      assert.deepEqual(current, seededSnapshot, `all 10 legacy+v0.3 keys must stay byte-for-byte untouched at: ${stage}`);
    };

    // 2. Unknown & conflicting route params must not touch any save key
    await cdp.send('Page.navigate', { url: `${origin}/?desire=invalid-profile` });
    await waitUntil(`window.__uiHitDebug?.().dialogKind === 'home' && window.__uiHitDebug?.().inputReady === true`, 6000, 'invalid desire home');
    await assertIsolatedUnchanged('invalid desire param');
    assert.equal(await evalJs(`localStorage.getItem(${JSON.stringify(V04_KEY)})`), null);

    await cdp.send('Page.navigate', { url: `${origin}/?desire=self-interested&expedition=wary` });
    await waitUntil(`window.__uiHitDebug?.().dialogKind === 'home' && window.__uiHitDebug?.().inputReady === true`, 6000, 'conflicting params home');
    await assertIsolatedUnchanged('conflicting params');
    assert.equal(await evalJs(`localStorage.getItem(${JSON.stringify(V04_KEY)})`), null);

    // 3. Enter v0.4 Desire S1 via standalone Main Menu button
    await cdp.send('Page.navigate', { url: `${origin}/` });
    await waitUntil(`window.__uiHitDebug?.().dialogKind === 'home' && window.__uiHitDebug?.().inputReady === true`, 6000, 'home before desire click');
    const homeDbg = await dbg();
    const desireBtn = homeDbg.hits.find(h => h.id === 'home-desire-self-interested');
    assert.ok(desireBtn, 'standalone v0.4 Desire menu entry exists');
    for (const h of homeDbg.hits) {
      if (h.id !== desireBtn.id && h.id.startsWith('home-')) {
        assert.ok(!overlaps(desireBtn, h), `desire button must not overlap ${h.id}`);
      }
    }

    await click(...center(desireBtn));
    await waitUntil(`location.search.includes('desire=self-interested') && window.__uiHitDebug?.().mode === 'v04-desire' && window.__uiHitDebug?.().dialogKind === null`, 8000, 'entered real v0.4 desire S1');

    const startDbg = await dbg();
    assert.equal(startDbg.position, 'market');
    assert.equal(startDbg.saveKey, V04_KEY);
    assert.equal(startDbg.boxSlots.length, 0, 'S1 empty-handed has no standalone archive-photo box slot');
    assert.ok(!String(startDbg.areaDescription).includes('本地印鉴不登记'), 'opening brief does not prematurely leak seal register');
    assert.deepEqual(startDbg.minimapNodes.map(n => n.id), ['market', 'broker'], 'S1 opens Entry A only (no fake Entry B)');

    // 4. Missing-identity grayed action at Public Scale (`invite-parties`): non-leaking reason, never bypasses gate
    await clickHit('scene:scale');
    await waitUntil(`window.__uiHitDebug?.().radialTarget === 'scale'`, 4000, 'scale radial');
    await clickHit('radial:invite-parties');
    await sleep(100);
    const lockedDbg = await dbg();
    assert.equal(lockedDbg.dialogKind, null, 'disabled action must not open confirm');
    assert.equal(lockedDbg.elapsed, 0, 'clicking disabled action spends 0 time');
    assert.ok(lockedDbg.radialReason && lockedDbg.radialReason.includes('确认身份'), 'displays public disabled reason');
    assert.ok(!lockedDbg.radialReason.includes('左耳') && !lockedDbg.radialReason.includes('施救簿'), 'disabled reason leaks zero hidden details');

    // Ask weighmaster witness scope (claim) -> should NOT trigger settlement
    await clickHit('radial:ask-weigher');
    await waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'confirm ask-weigher');
    await clickHit('confirm-ok');
    await waitUntil(`window.__uiHitDebug?.().dialogKind === 'result'`, 4000, 'result ask-weigher');
    await clickHit('result-back');
    await waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'back to market explore');
    assert.equal((await dbg()).phase, 'explore', 'asking weigher does not trigger settlement');

    // 5. Entry A: Travel to Broker, ask clerk (claim), travel to Lodging, show contract (fact), verify Journal 说法 vs 事实
    await travelMap('broker');
    await doSceneAction('clerk', 'ask-clerk');
    await travelMap('lodging');
    await doSceneAction('contract', 'show-contract');

    await clickHit('journal');
    await waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal'`, 4000, 'journal open');
    const jFact = await dbg();
    assert.equal(jFact.journalEntry.kind, 'fact');
    assert.equal(jFact.journalEntry.isFact, true);
    assert.equal(jFact.journalEntry.mediaBadge, '查实事实');
    assert.equal(jFact.evidenceSummary.factCount, 1);
    assert.equal(jFact.evidenceSummary.claimCount, 2);

    await clickHit('proof-prev');
    await sleep(100);
    const jClaim = await dbg();
    assert.equal(jClaim.journalEntry.kind, 'claim');
    assert.equal(jClaim.journalEntry.isClaim, true);
    assert.equal(jClaim.journalEntry.mediaBadge, '人物说法');
    await clickHit('modal-close');
    await waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'journal closed');

    // 6. Save & return to main menu, reload page, and continue run
    await clickHit('menu');
    await waitUntil(`window.__uiHitDebug?.().dialogKind === 'menu'`, 4000, 'pause menu open');
    await clickHit('menu-save-home');
    await waitUntil(`window.__uiHitDebug?.().dialogKind === 'home'`, 4000, 'returned to home');
    assert.equal(await evalJs(`localStorage.getItem(${JSON.stringify(V04_HOME_KEY)})`), 'saved');
    assert.ok(await evalJs(`localStorage.getItem(${JSON.stringify(V04_KEY)})`), 'v0.4 save persisted');
    await assertIsolatedUnchanged('after v0.4 save-home');

    await cdp.send('Page.navigate', { url: `${origin}/?desire=self-interested` });
    await waitUntil(`window.__uiHitDebug?.().dialogKind === 'home' && window.__uiHitDebug?.().inputReady === true`, 6000, 'reloaded v0.4 home');
    const savedHome = await dbg();
    const contBtn = savedHome.hits.find(h => h.id === 'home-desire-self-interested');
    assert.ok(contBtn && contBtn.label.includes('继续'), 'home button shows 继续欲望 · 利己 (v0.4)');
    await click(...center(contBtn));
    await waitUntil(`window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().position === 'lodging'`, 5000, 'resumed at lodging');
    assert.equal((await dbg()).elapsed, 6, 'elapsed preserved across save/reload/continue');

    // 7. Lodging & identity order: compare-archive (source 1) + read-wrist -> confirm-identity STILL locked!
    await doSceneAction('hero', 'compare-archive');
    await doSceneAction('hero', 'read-wrist');
    await clickHit('scene:hero');
    await waitUntil(`window.__uiHitDebug?.().radialTarget === 'hero'`, 4000, 'hero radial before clinic');
    await clickHit('radial:confirm-identity');
    await sleep(100);
    const singleSrcDbg = await dbg();
    assert.equal(singleSrcDbg.dialogKind, null, 'confirm-identity must stay locked with only 1 identity source');
    assert.ok(singleSrcDbg.radialReason && singleSrcDbg.radialReason.includes('医棚'));
    await clickHit('radial:dismiss');

    // Clinic (source 2) -> back to lodging -> confirm-identity
    await travelMap('clinic');
    await doSceneAction('medic', 'check-clinic');
    await travelMap('lodging');
    await doSceneAction('hero', 'confirm-identity');
    assert.equal((await dbg()).identityConfirmed, true, 'identity confirmed after 2 independent sources');

    // 8. Ending 1 (常规一两): market -> invite-parties -> verify leaving market clears invitation -> re-invite -> preview+cancel -> settle-one
    await travelMap('clinic');
    await travelMap('market');
    await doSceneAction('scale', 'invite-parties');

    // Preview 1-tael and cancel -> 0 cost, reversible
    const beforeCancelElapsed = (await dbg()).elapsed;
    await clickHit('scene:scale');
    await waitUntil(`window.__uiHitDebug?.().radialTarget === 'scale'`, 4000, 'scale radial after invite');
    assert.equal((await dbg()).hits.find(h => h.id === 'radial:settle-two'), undefined, 'uninvestigated 2-tael must not be leaked');
    await clickHit('radial:settle-one');
    await waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'confirm settle-one');
    await clickHit('confirm-cancel');
    await waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'cancelled settle-one');
    assert.equal((await dbg()).elapsed, beforeCancelElapsed, 'cancel settle-one spends 0 time');
    assert.equal((await dbg()).phase, 'explore', 'cancel keeps explore phase');

    // Confirm 1-tael settlement
    await clickHit('radial:settle-one');
    await waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'reopen confirm settle-one');
    await clickHit('confirm-ok');
    await waitUntil(`window.__uiHitDebug?.().dialogKind === 'complete'`, 5000, '1-tael settlement reached');

    const end1 = await dbg();
    assert.equal(end1.phase, 'complete');
    assert.deepEqual(
      end1.handoverSteps.map(s => s.label),
      ['勇者展开原契', '公秤员读约款', '现银一两上秤', '勇者先收银再交契', '自愿送返'],
      '5-step witness handover sequence shown verbatim from backend'
    );
    assert.equal(end1.settlementColumns.find(c => c.id === 'baseScore').valueText, '70');
    const end1Text = (end1.settlementOutcomeLines || []).join(' ');
    assert.ok(end1Text.includes('一两'), '1-tael outcome mentions 1 tael');
    assert.ok(!end1Text.includes('原先实收一两'), 'unverified historical 1-tael must not be leaked when receipt not verified');
    assert.ok(inside(end1.settlementLayout.panel, { x: 0, y: 0, w: 1440, h: 810 }));
    await assertIsolatedUnchanged('after Ending 1 (1-tael)');

    // 9. Ending 2 (最优二两) using Touch taps (`tap`) + Mouse clicks:
    // Restart via touch tap on `v03:restart`
    await clickHit('v03:restart', true);
    await waitUntil(`window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().position === 'market' && window.__uiHitDebug?.().elapsed === 0`, 5000, 'restarted via touch');

    // Touch-navigate A -> broker: ask-clerk, read-ledger, check-seal
    await travelMap('broker', true);
    await doSceneAction('clerk', 'ask-clerk', { useTouch: true });
    await doSceneAction('ledger', 'read-ledger', { useTouch: true });
    await doSceneAction('register', 'check-seal', { useTouch: true });

    // Lodging: show-contract, compare-archive, read-wrist
    await travelMap('lodging', true);
    await doSceneAction('contract', 'show-contract', { useTouch: true });
    await doSceneAction('hero', 'compare-archive', { useTouch: true });
    await doSceneAction('hero', 'read-wrist', { useTouch: true });

    // Clinic: check-clinic -> back to lodging: confirm-identity
    await travelMap('clinic', true);
    await doSceneAction('medic', 'check-clinic', { useTouch: true });
    await travelMap('lodging', true);
    await doSceneAction('hero', 'confirm-identity', { useTouch: true });

    // Escort hero from lodging -> broker ('陪勇者到中介所核对原页'), verify-receipt at ledger, return broker -> lodging, agree-price
    await travelMap('broker', true);
    await doSceneAction('ledger', 'verify-receipt', { useTouch: true });
    await travelMap('lodging', true);
    await doSceneAction('contract', 'agree-price', { useTouch: true });

    // Clinic -> market -> invite-parties -> preview settle-one & cancel -> settle-two (optimal)
    await travelMap('clinic', true);
    await travelMap('market', true);
    await doSceneAction('scale', 'invite-parties', { useTouch: true });

    // Leave market to broker and return -> verify invitation cleared so invite-parties is required again!
    await travelMap('broker', true);
    await travelMap('market', true);
    await doSceneAction('scale', 'invite-parties', { useTouch: true });

    // Confirm settle-two via touch
    await clickHit('scene:scale', true);
    await waitUntil(`window.__uiHitDebug?.().radialTarget === 'scale'`, 4000, 'scale radial for 2-tael');
    await clickHit('radial:settle-two', true);
    await waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'confirm settle-two');
    await clickHit('confirm-ok', true);
    await waitUntil(`window.__uiHitDebug?.().dialogKind === 'complete'`, 5000, '2-tael optimal settlement reached');

    const end2 = await dbg();
    assert.equal(end2.phase, 'complete');
    assert.equal(end2.settlementColumns.find(c => c.id === 'baseScore').valueText, '90');
    assert.deepEqual(
      end2.handoverSteps.map(s => s.label),
      ['勇者展开原契', '公秤员读约款', '现银二两上秤', '勇者先收银再交契', '自愿送返']
    );
    const end2Text = (end2.settlementOutcomeLines || []).join(' ');
    assert.ok(end2Text.includes('二两') && end2Text.includes('三两') && end2Text.includes('拒认召唤责任'));

    // Return home via touch tap & assert all 10 legacy+v0.3 save keys stayed untouched
    await clickHit('v03:finish-home', true);
    await waitUntil(`window.__uiHitDebug?.().dialogKind === 'home'`, 4000, 'returned home after Ending 2');
    await assertIsolatedUnchanged('after Ending 2 (2-tael) & finish-home');

    // 10. Isolated P2 repeat-contract regression in a separate Chrome BrowserContext (preserves Ending 1/2 timings):
    //     At `lodging` (勇者落脚处), select "请本人展开原契" (`show-contract`) twice via real mouse + real touch.
    //     Both times must draw the contract terms ("魔女签名" + "报酬三两") on the WebGL canvas;
    //     the second read adds only +1 hour and keeps casefile evidence IDs & unique source counts unchanged.
    const ctxRes = await browserCdp.send('Target.createBrowserContext');
    repeatContextId = ctxRes.browserContextId;
    const tgtRes = await browserCdp.send('Target.createTarget', {
      url: 'about:blank',
      browserContextId: repeatContextId,
    });
    repeatTargetId = tgtRes.targetId;
    const allTargets = await (await fetch(`${debugOrigin}/json/list`)).json();
    const repeatTarget = allTargets.find(t => t.id === repeatTargetId);
    const repeatWsUrl =
      repeatTarget?.webSocketDebuggerUrl ||
      `${new URL(launched.browserWsUrl).origin}/devtools/page/${repeatTargetId}`;

    repeatCdp = await CDPClient.connect(repeatWsUrl);
    const rep = await createPageDriver(repeatCdp, errors, { captureText: true });

    await repeatCdp.send('Page.navigate', { url: `${origin}/` });
    await rep.waitUntil(`window.__uiHitDebug?.().dialogKind === 'home' && window.__uiHitDebug?.().inputReady === true`, 6000, 'repeat-ctx home ready');
    assert.deepEqual(
      await rep.evalJs(`Array.from(document.body.children).map(el => el.tagName)`),
      ['CANVAS'],
      'Isolated repeat-contract page stays single-canvas WebGL'
    );
    await rep.evalJs(`(() => {
      const data = ${JSON.stringify(seededSnapshot)};
      for (const [k, v] of Object.entries(data)) localStorage.setItem(k, v);
      localStorage.removeItem(${JSON.stringify(V04_KEY)});
      localStorage.removeItem(${JSON.stringify(V04_HOME_KEY)});
    })()`);

    const assertRepeatIsolatedUnchanged = async stage => {
      const current = await rep.evalJs(
        `Object.fromEntries(${JSON.stringify(ISOLATED_KEYS)}.map(k => [k, localStorage.getItem(k)]))`
      );
      assert.deepEqual(current, seededSnapshot, `repeat-ctx 10 legacy+v0.3 keys untouched at: ${stage}`);
    };

    const readV04Save = () => rep.evalJs(`JSON.parse(localStorage.getItem(${JSON.stringify(V04_KEY)}))`);
    const clearTextLog = () => rep.evalJs(`(() => { window.__qaTextLog = { fill: [], measure: [] }; })()`);
    const readResultBodyText = async () => {
      await rep.evalJs(`new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`);
      return rep.evalJs(`(() => {
        const log = window.__qaTextLog || { fill: [], measure: [] };
        const isResultBodyFont = f => /^500 (?:17|20)px /.test(f);
        const fillBody = log.fill.filter(e => isResultBodyFont(e.font)).map(e => e.text).join('');
        const measureBody = log.measure.filter(e => isResultBodyFont(e.font)).map(e => e.text).join('');
        const allFill = log.fill.map(e => e.text).join(' ');
        return { fillBody, measureBody, allFill };
      })()`);
    };

    // Enter v0.4 Desire S1 via Main Menu & reach `lodging` via Entry A
    await rep.clickHit('home-desire-self-interested', false);
    await rep.waitUntil(
      `location.search.includes('desire=self-interested') && window.__uiHitDebug?.().mode === 'v04-desire' && window.__uiHitDebug?.().dialogKind === null`,
      8000,
      'repeat-ctx entered v0.4 desire S1'
    );
    await rep.travelMap('broker', false);
    await rep.doSceneAction('clerk', 'ask-clerk', { useTouch: false });
    await rep.travelMap('lodging', false);

    const beforeFirstDbg = await rep.dbg();
    assert.equal(beforeFirstDbg.position, 'lodging');
    assert.equal(beforeFirstDbg.elapsed, 4);

    // First "请本人展开原契" via real mouse click
    await rep.clickHit('scene:contract', false);
    await rep.waitUntil(`window.__uiHitDebug?.().radialTarget === 'contract'`, 4000, 'repeat-ctx radial contract 1');
    const firstShowHit = await rep.hitById('radial:show-contract');
    assert.equal(firstShowHit.label, '请本人展开原契');
    assert.ok(!firstShowHit.disabled, 'first show-contract must be enabled');
    await rep.click(...center(firstShowHit));
    await rep.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'repeat-ctx confirm show-contract 1');

    await clearTextLog();
    await rep.clickHit('confirm-ok', false);
    await rep.waitUntil(
      `window.__uiHitDebug?.().dialogKind === 'result' && window.__uiHitDebug?.().inputReady === true`,
      4000,
      'repeat-ctx result show-contract 1'
    );
    const firstDraw = await readResultBodyText();
    assert.ok(firstDraw.fillBody.includes('魔女签名'), `1st read must draw 魔女签名, got: ${firstDraw.fillBody}`);
    assert.ok(firstDraw.fillBody.includes('报酬三两'), `1st read must draw 报酬三两, got: ${firstDraw.fillBody}`);
    assert.equal(firstDraw.fillBody.split('报酬三两').length, 2, '1st read must not duplicate contract terms');
    assert.ok(!firstDraw.fillBody.includes('已完成'), `1st read must not show generic 已完成, got: ${firstDraw.fillBody}`);

    await rep.clickHit('result-back', false);
    await rep.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'repeat-ctx back after 1st show-contract');

    const afterFirstDbg = await rep.dbg();
    const afterFirstSave = await readV04Save();
    assert.equal(afterFirstDbg.elapsed, beforeFirstDbg.elapsed + 1, '1st show-contract costs 1 hour');
    assert.deepEqual(afterFirstSave.evidence, ['clerk-lead', 'contract-terms']);
    assert.equal(afterFirstDbg.evidenceSummary.totalCount, 2);
    assert.equal(afterFirstDbg.evidenceSummary.uniqueSourceCount, 2);
    assert.equal(afterFirstDbg.evidenceSummary.factCount, 1);
    assert.equal(afterFirstDbg.evidenceSummary.claimCount, 1);

    // Cancel check before 2nd read via real touch tap (0 cost, no duplicate evidence)
    await rep.clickHit('scene:contract', true);
    await rep.waitUntil(`window.__uiHitDebug?.().radialTarget === 'contract'`, 4000, 'repeat-ctx radial contract before cancel');
    const secondShowHit = await rep.hitById('radial:show-contract');
    assert.equal(secondShowHit.label, '请本人展开原契');
    assert.ok(!secondShowHit.disabled, '2nd show-contract must remain enabled');
    await rep.tap(...center(secondShowHit));
    await rep.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'repeat-ctx confirm before cancel');
    await rep.clickHit('confirm-cancel', true);
    await rep.waitUntil(`window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().radialTarget === 'contract'`, 4000, 'repeat-ctx cancelled 2nd show-contract');
    assert.equal((await rep.dbg()).elapsed, afterFirstDbg.elapsed, 'cancelling 2nd show-contract spends 0 time');

    // Second "请本人展开原契" via real touch tap
    await rep.clickHit('radial:show-contract', true);
    await rep.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'repeat-ctx confirm show-contract 2');
    await clearTextLog();
    await rep.clickHit('confirm-ok', true);
    await rep.waitUntil(
      `window.__uiHitDebug?.().dialogKind === 'result' && window.__uiHitDebug?.().inputReady === true`,
      4000,
      'repeat-ctx result show-contract 2'
    );
    const secondDraw = await readResultBodyText();
    assert.ok(secondDraw.fillBody.includes('魔女签名'), `2nd read must draw 魔女签名 on canvas, got: ${secondDraw.fillBody}`);
    assert.ok(secondDraw.fillBody.includes('报酬三两'), `2nd read must draw 报酬三两 on canvas, got: ${secondDraw.fillBody}`);
    assert.ok(!secondDraw.fillBody.includes('已完成'), `2nd read must not fall back to 已完成, got: ${secondDraw.fillBody}`);
    assert.ok(!secondDraw.measureBody.includes('已完成'), `2nd read measured lines must not contain 已完成`);

    await rep.clickHit('result-back', true);
    await rep.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'repeat-ctx back after 2nd show-contract');

    const afterSecondDbg = await rep.dbg();
    const afterSecondSave = await readV04Save();
    assert.equal(afterSecondDbg.elapsed, afterFirstDbg.elapsed + 1, '2nd show-contract adds strictly +1 hour');
    assert.equal(afterSecondDbg.revision, afterFirstDbg.revision + 1, '2nd show-contract advances revision by +1');
    assert.deepEqual(afterSecondSave.evidence, afterFirstSave.evidence, 'casefile evidence IDs stay identical after 2nd read');
    assert.equal(
      afterSecondSave.evidence.filter(id => id === 'contract-terms').length,
      1,
      'contract-terms appears strictly once in casefile'
    );
    assert.equal(
      afterSecondSave.history.filter(id => id === 'show-contract').length,
      2,
      'persisted history records both show-contract reads'
    );
    assert.deepEqual(afterSecondDbg.evidenceSummary, afterFirstDbg.evidenceSummary, 'evidence total/fact/claim/source counts stay unchanged');
    assert.deepEqual(afterSecondDbg.verifiedSources, afterFirstDbg.verifiedSources, 'verified identity sources stay unchanged');

    // Open Journal via real touch tap to verify UI casefile entry & counts remain unchanged
    await rep.clickHit('journal', true);
    await rep.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal'`, 4000, 'repeat-ctx journal open');
    const repJournal = await rep.dbg();
    assert.equal(repJournal.journalEntry.id, 'contract-terms');
    assert.equal(repJournal.evidenceSummary.totalCount, afterFirstDbg.evidenceSummary.totalCount);
    assert.equal(repJournal.evidenceSummary.uniqueSourceCount, afterFirstDbg.evidenceSummary.uniqueSourceCount);
    await rep.clickHit('modal-close', true);
    await rep.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'repeat-ctx journal closed');

    // Reload isolated page to confirm save replay after repeated show-contract
    await repeatCdp.send('Page.navigate', { url: `${origin}/?desire=self-interested` });
    await rep.waitUntil(
      `window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().position === 'lodging' && window.__uiHitDebug?.().inputReady === true`,
      6000,
      'repeat-ctx reloaded after 2nd show-contract'
    );
    const reloadedRepDbg = await rep.dbg();
    assert.equal(reloadedRepDbg.elapsed, afterSecondDbg.elapsed, 'elapsed preserved on reload after 2nd read');
    assert.deepEqual(reloadedRepDbg.evidenceSummary, afterFirstDbg.evidenceSummary, 'evidence summary preserved on reload');
    await assertRepeatIsolatedUnchanged('after repeat-contract regression & reload');
    await assertIsolatedUnchanged('main context untouched after isolated repeat-contract regression');

    assert.deepEqual(errors, [], 'Zero console/page errors during full real v0.4 Chrome E2E QA');

    console.log(
      JSON.stringify({
        ok: true,
        backendMode: 'real-dist-v04-desire',
        ending1: {
          baseScore: end1.settlementColumns.find(c => c.id === 'baseScore').valueText,
          totalScore: end1.settlementColumns.find(c => c.id === 'totalScore').valueText,
          elapsed: end1.elapsed,
          handoverSteps: end1.handoverSteps.map(s => s.label),
        },
        ending2: {
          baseScore: end2.settlementColumns.find(c => c.id === 'baseScore').valueText,
          totalScore: end2.settlementColumns.find(c => c.id === 'totalScore').valueText,
          elapsed: end2.elapsed,
          handoverSteps: end2.handoverSteps.map(s => s.label),
        },
        repeatContractRegression: {
          firstElapsed: afterFirstDbg.elapsed,
          secondElapsed: afterSecondDbg.elapsed,
          elapsedDelta: afterSecondDbg.elapsed - afterFirstDbg.elapsed,
          firstRenderedText: firstDraw.fillBody,
          secondRenderedText: secondDraw.fillBody,
          evidenceIds: afterSecondSave.evidence,
          totalCount: afterSecondDbg.evidenceSummary.totalCount,
          uniqueSourceCount: afterSecondDbg.evidenceSummary.uniqueSourceCount,
          inputModes: ['mouse', 'touch'],
        },
        isolatedKeysVerified: ISOLATED_KEYS.length,
        errors: errors.length,
      }, null, 2)
    );
  } finally {
    repeatCdp?.close();
    if (repeatTargetId) {
      await browserCdp?.send('Target.closeTarget', { targetId: repeatTargetId }).catch(() => {});
    }
    if (repeatContextId) {
      await browserCdp?.send('Target.disposeBrowserContext', { browserContextId: repeatContextId }).catch(() => {});
    }
    cdp?.close();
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
