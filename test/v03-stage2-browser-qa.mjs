/**
 * Local Chrome Headless WebGL QA for Stage 2 Frontend (`dist/`).
 *
 * - Uses local Chrome binary + Node 23 native WebSocket CDP (zero external npm installs).
 * - Uses ephemeral `os.tmpdir()` Chrome profile — NEVER touches real user saves.
 * - Verifies:
 *   1. Single-canvas WebGL (zero HTML UI) across Home, v0.3 Wary, v0.3 Indecisive, Legacy v0.1, Reform.
 *   2. Discoverable independent 《征战》没主见 entry + isolated namespaces
 *      (`summoning-prototype-v03:expedition:indecisive` & `:home`, separate from `:wary` and all 6 legacy keys).
 *   3. Stage 1 wary save compatibility + non-destructive corrupt-save protection.
 *   4. All 2 personalities × 2 entrances empty-handed routes (4 routes) played end-to-end via real WebGL clicks:
 *      - Wary × Main Gate empty-handed (camera 5/5 untouched)
 *      - Wary × Freight Road empty-handed (camera 5/5 untouched)
 *      - Indecisive × Main Gate empty-handed (Normal ending with hero confirmation + outcome display)
 *      - Indecisive × Freight Road empty-handed (Optimal ending with 2 trait cues, both concerns, Z06B step-out, hero self-statement)
 *      - P2 Z06B step-out visual/reload check: after identify & before ask-both-to-leave shows "谁说了算";
 *        after ask-both-to-leave both granary scene and expanded map render "门外" without "谁说了算";
 *        after real page reload & resume neither old phrase appears, both concerns remain readable, and hero completes optimal return.
 *   5. T08 check: wary original/seal does NOT unlock indecisive Z06B optimal; two independent trait cues do not count as identity proof.
 *   6. Camera UX & T03 check:
 *      - Shows remaining uses (5/5 -> 4/5), picker + radial selection + confirm,
 *      - Cancel in confirm (both from picker and from radial) deducts 0 uses and 0 time,
 *      - Duplicate shot is disabled (`alreadyDone`) with 0 side effects,
 *      - Journal distinguishes Photo vs Original, shows source, deduplicates same-source count,
 *      - Photo cannot verify seal (disabled with readable non-spoiler reason), courier fallback completes optimal.
 *   7. All 6 legacy save/home keys preserved byte-for-byte; zero console/page errors.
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
  const chromeBin = await findChrome();
  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'v03-stage2-qa-'));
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
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `(() => {
        const fillText = [];
        let recordingLive = false;
        let liveMeasured = [];
        const wrapProto = proto => {
          if (!proto || proto.__qaTextWrapped) return;
          Object.defineProperty(proto, '__qaTextWrapped', { value: true });
          const origFill = proto.fillText;
          if (typeof origFill === 'function') {
            proto.fillText = function(text, ...rest) {
              fillText.push({ text: String(text ?? ''), font: String(this.font ?? '') });
              if (fillText.length > 6000) fillText.splice(0, fillText.length - 6000);
              return origFill.call(this, text, ...rest);
            };
          }
          const origMeasure = proto.measureText;
          if (typeof origMeasure === 'function') {
            proto.measureText = function(text) {
              if (recordingLive) {
                liveMeasured.push({ text: String(text ?? ''), font: String(this.font ?? '') });
              }
              return origMeasure.call(this, text);
            };
          }
        };
        if (typeof OffscreenCanvasRenderingContext2D !== 'undefined') wrapProto(OffscreenCanvasRenderingContext2D.prototype);
        if (typeof CanvasRenderingContext2D !== 'undefined') wrapProto(CanvasRenderingContext2D.prototype);
        globalThis.__qaTextCapture = {
          clearFill: () => { fillText.length = 0; },
          getFill: () => fillText.slice(),
          startLive: () => { liveMeasured = []; recordingLive = true; },
          stopLive: () => { recordingLive = false; return liveMeasured.slice(); },
        };
      })();`,
    });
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
    const key = async (k, code = k) => {
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code });
      await sleep(110);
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
      await waitUntil('!!window.__uiHitDebug && window.__uiHitDebug().inputReady === true', 6000, 'inputReady before ' + id);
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
    const clearFillText = () => evalJs('window.__qaTextCapture?.clearFill()');
    const getFillText = () => evalJs('window.__qaTextCapture?.getFill() ?? []');
    const sampleLiveText = async (waitMs = 150) => {
      await evalJs('window.__qaTextCapture?.startLive()');
      await sleep(waitMs);
      return evalJs('window.__qaTextCapture?.stopLive() ?? []');
    };
    const hasCanvasText = (entries, needle, fontSize = null) =>
      entries.some(e => e.text.includes(needle) && (!fontSize || e.font.includes(`${fontSize}px`)));

    const readLegacySnapshot = () =>
      evalJs(`Object.fromEntries(${JSON.stringify(LEGACY_KEYS)}.map(k => [k, localStorage.getItem(k)]))`);
    const assertLegacyUnchanged = async (expected, stage) => {
      const current = await readLegacySnapshot();
      assert.deepEqual(current, expected, `all 6 legacy keys untouched at: ${stage}`);
    };
    const assertSingleWebGLCanvas = async stage => {
      const bodyTags = await evalJs('Array.from(document.querySelectorAll("body > *")).map(e => e.tagName)');
      assert.deepEqual(bodyTags, ['CANVAS'], `${stage}: single CANVAS`);
      const hasWebgl = await evalJs('document.querySelector("canvas").getContext("webgl") instanceof WebGLRenderingContext');
      assert.equal(hasWebgl, true, `${stage}: WebGLRenderingContext`);
    };

    const doRadialAction = async (hotspotId, actionId) => {
      await clickHit('scene:' + hotspotId);
      await waitUntil(`window.__uiHitDebug?.().radialTarget === ${JSON.stringify(hotspotId)}`, 4000, `radial opened on ${hotspotId}`);
      let d = await dbg();
      assert.equal(d.radialTarget, hotspotId, `radial opened on ${hotspotId}`);
      await clickHit('radial:' + actionId);
      await waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, `confirm opened for ${actionId}`);
      d = await dbg();
      assert.equal(d.dialogKind, 'confirm', `confirm opened for ${actionId}`);
      await clickHit('confirm-ok');
      await waitUntil(`window.__uiHitDebug?.().v03Busy === false && window.__uiHitDebug?.().inputReady === true && window.__uiHitDebug?.().dialogKind !== 'confirm'`, 6000, `commit finished for ${actionId}`);
      d = await dbg();
      if (d.dialogKind === 'result') {
        await clickHit('result-back');
        await waitUntil(`window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true`, 4000, `result closed for ${actionId}`);
      }
      return dbg();
    };

    const travelViaMinimap = async destNodeId => {
      await clickHit('map:node:' + destNodeId);
      await waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, `minimap confirm for ${destNodeId}`);
      let d = await dbg();
      assert.equal(d.dialogKind, 'confirm', `minimap click on ${destNodeId} opens confirm`);
      await clickHit('confirm-ok');
      await waitUntil(`window.__uiHitDebug?.().v03Busy === false && window.__uiHitDebug?.().inputReady === true && window.__uiHitDebug?.().position === ${JSON.stringify(destNodeId)}`, 6000, `arrived at ${destNodeId}`);
      d = await dbg();
      assert.equal(d.position, destNodeId, `arrived at ${destNodeId}`);
      return d;
    };

    // 1. Seed all 6 synthetic legacy keys
    await cdp.send('Page.navigate', { url: `${origin}/` });
    await waitUntil('!!window.__uiHitDebug && window.__uiHitDebug().inputReady === true', 8000, 'home ready');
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
    await waitUntil('!!window.__uiHitDebug && window.__uiHitDebug().inputReady === true', 8000, 'reloaded home');

    // Verify both v0.3 entries exist cleanly on Home without overlapping legacy buttons
    let d = await dbg();
    assert.equal(d.dialogKind, 'home');
    for (const forbidden of ['wallet', 'seed', 'reports', 'items', 'evidence', 'state', 'save']) {
      assert.equal(Object.hasOwn(d, forbidden), false, 'debug helper never exposes ' + forbidden);
    }
    const waryHomeBtn = d.hits.find(h => h.id === 'home-expedition-wary');
    const indHomeBtn = d.hits.find(h => h.id === 'home-expedition-indecisive');
    assert.ok(waryHomeBtn && indHomeBtn, 'Home displays both wary and indecisive v0.3 entries');
    assert.ok(!overlaps(waryHomeBtn, indHomeBtn), 'wary and indecisive buttons do not overlap');
    await shot('stage2-01-home');

    // 2. Stage 1 wary save compatibility check: seed a valid Stage 1 wary save and verify it resumes with empty box
    await evalJs(`localStorage.setItem(${JSON.stringify(WARY_KEY)}, JSON.stringify({
      version: 'v03-stage1',
      configId: 'expedition-stage1-trial-1',
      caseId: 'campaign',
      profile: 'wary',
      seed: 0,
      revision: 1,
      phase: 'explore',
      position: 'Z01',
      visited: ['Z01'],
      elapsed: 1,
      firstEntrance: null,
      evidence: ['receipt'],
      confirmed: false,
      report: null,
      history: ['read-receipt']
    }))`);
    await clickHit('home-expedition-wary');
    await waitUntil('location.search.includes("expedition=wary") && window.__uiHitDebug?.().v03Status === "ready" && window.__uiHitDebug?.().inputReady === true', 8000, 'stage1 wary resumed');
    d = await dbg();
    assert.equal(d.profile, 'wary');
    assert.equal(d.elapsed, 1);
    assert.equal(d.cameraUsesLeft, null, 'Stage 1 wary save resumes under Stage 1 rules (empty box, no migration)');
    assert.equal(d.minimapNodes.length, 6);
    await assertLegacyUnchanged(seededLegacy, 'after Stage 1 wary save resume');

    // 3. Corrupt-save non-destructive check on indecisive slot
    const corruptRaw = '{"corrupt":true,"profile":"wary"}';
    await evalJs(`localStorage.setItem(${JSON.stringify(IND_KEY)}, ${JSON.stringify(corruptRaw)})`);
    await cdp.send('Page.navigate', { url: `${origin}/?expedition=indecisive` });
    await waitUntil('window.__uiHitDebug?.().dialogKind === "v03-corrupt-save" && window.__uiHitDebug?.().inputReady === true', 8000, 'corrupt save modal');
    assert.equal(await evalJs(`localStorage.getItem(${JSON.stringify(IND_KEY)})`), corruptRaw, 'corrupt raw save preserved until player consents');
    await clickHit('v03-corrupt-new');
    await waitUntil('window.__uiHitDebug?.().v03Status === "ready" && window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true', 8000, 'indecisive fresh start');
    await assertSingleWebGLCanvas('indecisive-start');

    // 4. ROUTE A: Indecisive × Main Gate empty-handed (Normal ending) + T08 check (original/seal does NOT unlock Z06B optimal)
    d = await dbg();
    assert.equal(d.profile, 'indecisive');
    assert.equal(d.cameraUsesLeft, 5);
    assert.equal(d.cameraMaxUses, 5);

    await doRadialAction('Z01-1', 'read-receipt');
    await doRadialAction('Z01-1', 'take-original'); // Hold wary original for T08 check
    await doRadialAction('Z01-1', 'ask-courier');   // Hold wary seal for T08 check
    await travelViaMinimap('Z02A');
    await doRadialAction('Z02A-0', 'sign-gate');
    await travelViaMinimap('Z04');
    await doRadialAction('Z04-0', 'ask-medic');     // Grants medic + medic-cue
    await doRadialAction('Z04-1', 'ask-registrar');
    await travelViaMinimap('Z05');
    await doRadialAction('Z05-0', 'match-wrist');
    await doRadialAction('Z05-0', 'match-notch');
    await doRadialAction('Z05-0', 'identify');
    d = await dbg();
    assert.equal(d.identityConfirmed, true);
    assert.ok(d.areaDescription && d.areaDescription.includes('谁说了算'), 'Z06B confrontation description shown after identify');

    // T08: Even with receipt-original + seal in hand, Z06B ask-both-to-leave MUST stay locked!
    await clickHit('scene:Z05-1');
    d = await dbg();
    const lockedLeave = d.hits.find(h => h.id === 'radial:ask-both-to-leave');
    assert.ok(lockedLeave && lockedLeave.disabled && lockedLeave.disabledReason, 'T08: wary original/seal cannot unlock indecisive optimal');
    assert.ok(lockedLeave.disabledReason.includes('担心'), 'T08 locked reason is readable public copy');
    await click(...center(lockedLeave));
    assert.equal((await dbg()).dialogKind, null);
    assert.equal((await dbg()).radialReason, lockedLeave.disabledReason);
    await key('Escape');

    // Check Journal distinguishes Original (`receipt-original`) and Trait Cue (`medic-cue`)
    await clickHit('journal');
    d = await dbg();
    assert.equal(d.dialogKind, 'journal');
    let sawOriginal = false;
    let sawTraitCue = false;
    for (let i = 0; i < 20; i++) {
      d = await dbg();
      if (d.journalEntry?.mediaKind === 'original') sawOriginal = true;
      if (d.journalEntry?.mediaKind === 'traitCue') sawTraitCue = true;
      const prevBtn = d.hits.find(h => h.id === 'proof-prev');
      if (!prevBtn) break;
      await click(...center(prevBtn));
    }
    assert.equal(sawOriginal, true, 'Journal renders Original media badge');
    assert.equal(sawTraitCue, true, 'Journal renders Trait Cue media badge');
    await key('Escape');

    // Restart clean empty-handed Indecisive × Main Gate (Normal ending)
    await key('m', 'KeyM');
    await clickHit('menu-abandon');
    await clickHit('abandon-confirm');
    await clickHit('home-expedition-indecisive');
    await waitUntil('window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true', 6000, 'indecisive clean gate');

    await doRadialAction('Z01-1', 'read-receipt');
    await travelViaMinimap('Z02A');
    await doRadialAction('Z02A-0', 'sign-gate');
    await travelViaMinimap('Z04');
    await doRadialAction('Z04-0', 'ask-medic');
    await doRadialAction('Z04-1', 'ask-registrar');
    await travelViaMinimap('Z05');
    await doRadialAction('Z05-0', 'match-wrist');
    await doRadialAction('Z05-0', 'match-notch');
    await doRadialAction('Z05-0', 'identify');
    await doRadialAction('Z05-1', 'explain-return');
    d = await doRadialAction('Z05-1', 'personal-confirm');
    assert.equal(d.phase, 'complete');
    assert.equal(d.dialogKind, 'complete');
    assert.equal(d.cameraUsesLeft, 5, 'Indecisive × Gate empty-handed kept camera 5/5');
    assert.equal(d.settlementColumns[1].numericValue, 70);
    assert.ok(d.settlementOutcomeLines && d.settlementOutcomeLines.length >= 2, 'Indecisive normal renders hero quote & outcome');
    const indGateSave = await evalJs(`JSON.parse(localStorage.getItem(${JSON.stringify(IND_KEY)}))`);
    assert.equal(indGateSave.firstEntrance, 'gate');
    assert.equal(indGateSave.elapsed, 13);
    await shot('stage2-02-indecisive-normal-settlement');

    // 5. ROUTE B: Indecisive × Freight Road empty-handed (Optimal ending + 2 trait cues + Z06B退场 + 勇者自述)
    await clickHit('v03:restart');
    await waitUntil('window.__uiHitDebug?.().v03Busy === false && window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().position === "Z01" && window.__uiHitDebug?.().elapsed === 0 && window.__uiHitDebug?.().inputReady === true', 6000, 'restarted indecisive freight');
    d = await dbg();
    assert.equal(d.position, 'Z01');
    assert.equal(d.elapsed, 0);
    assert.equal(d.cameraUsesLeft, 5);

    await doRadialAction('Z01-1', 'read-receipt');
    await travelViaMinimap('Z01B');
    await doRadialAction('Z01B-0', 'check-barracks'); // Trait cue #1 (guard-cue) — must NOT count as identity source
    assert.equal((await dbg()).identityConfirmed, false);
    await doRadialAction('Z01B-0', 'ask-coach');      // Party concern #1 (coach-concern)
    await travelViaMinimap('Z01');
    await travelViaMinimap('Z02B');
    await travelViaMinimap('Z03');
    await doRadialAction('Z03-0', 'compare-waybill');
    await doRadialAction('Z03-0', 'ask-escort');      // Party concern #2 (receiver-concern)
    await travelViaMinimap('Z04');
    await doRadialAction('Z04-0', 'ask-medic');       // Trait cue #2 (medic-cue) + medic
    await doRadialAction('Z04-1', 'ask-registrar');
    await travelViaMinimap('Z05');
    await doRadialAction('Z05-0', 'match-wrist');
    await doRadialAction('Z05-0', 'match-notch');
    await doRadialAction('Z05-0', 'identify');
    // P2 check (after identify, before step-out): granary scene & expanded map both render "谁说了算"
    await waitUntil('window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true', 6000, 'Z05 scene ready after identify');
    d = await dbg();
    assert.equal(d.position, 'Z05');
    assert.equal(d.identityConfirmed, true);
    assert.ok(d.areaDescription && d.areaDescription.includes('谁说了算'), 'P2 pre-leave: Z05 areaDescription shows confrontation ("谁说了算")');
    const preLeaveFillAll = await getFillText();
    const preLeaveSceneLive = await sampleLiveText();
    assert.ok(hasCanvasText(preLeaveFillAll, '谁说了算', 12), 'P2 pre-leave: Canvas fillText rendered "谁说了算" on granary scene');
    assert.ok(hasCanvasText(preLeaveSceneLive, '谁说了算', 12), 'P2 pre-leave: live granary scene renders "谁说了算"');
    assert.equal(hasCanvasText(preLeaveSceneLive, '门外', 12), false, 'P2 pre-leave: granary scene does not show witnesses outside yet');

    await clickHit('map:expand');
    await waitUntil('window.__uiHitDebug?.().dialogKind === "expanded-map" && window.__uiHitDebug?.().inputReady === true', 6000, 'P2 pre-leave expanded map ready');
    const preLeaveMapLive = await sampleLiveText();
    const preLeaveMapFill = await getFillText();
    assert.ok(hasCanvasText(preLeaveMapFill, '谁说了算', 13), 'P2 pre-leave: Canvas fillText rendered "谁说了算" on expanded map');
    assert.ok(hasCanvasText(preLeaveMapLive, '谁说了算', 13), 'P2 pre-leave: live expanded map renders "谁说了算"');
    assert.equal(hasCanvasText(preLeaveMapLive, '门外', 13), false, 'P2 pre-leave: expanded map does not show witnesses outside yet');
    await clickHit('modal-close');
    await waitUntil('window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true', 6000, 'P2 pre-leave expanded map closed');

    // P2 check (after ask-both-to-leave): granary scene & expanded map both switch to new state ("门外", no "谁说了算")
    await clearFillText();
    await doRadialAction('Z05-1', 'ask-both-to-leave'); // Z06B step-out (ordinary data-driven interact)
    await waitUntil('window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true', 6000, 'P2 post-leave scene ready');
    d = await dbg();
    assert.equal(d.position, 'Z05');
    assert.ok(d.areaDescription && d.areaDescription.includes('门外'), 'P2 post-leave: Z05 areaDescription updates to witnesses outside ("门外")');
    assert.equal(d.areaDescription.includes('谁说了算'), false, 'P2 post-leave: Z05 areaDescription no longer contains "谁说了算"');
    const postLeaveSceneLive = await sampleLiveText();
    const postLeaveSceneFill = await getFillText();
    assert.ok(hasCanvasText(postLeaveSceneFill, '门外', 12), 'P2 post-leave: Canvas fillText rendered "门外" on granary scene');
    assert.equal(hasCanvasText(postLeaveSceneFill, '谁说了算'), false, 'P2 post-leave: Canvas fillText did not render "谁说了算"');
    assert.ok(hasCanvasText(postLeaveSceneLive, '门外', 12), 'P2 post-leave: live granary scene renders "门外"');
    assert.equal(hasCanvasText(postLeaveSceneLive, '谁说了算'), false, 'P2 post-leave: live granary scene no longer renders "谁说了算"');

    await clickHit('map:expand');
    await waitUntil('window.__uiHitDebug?.().dialogKind === "expanded-map" && window.__uiHitDebug?.().inputReady === true', 6000, 'P2 post-leave expanded map ready');
    const postLeaveMapLive = await sampleLiveText();
    const postLeaveMapFill = await getFillText();
    assert.ok(hasCanvasText(postLeaveMapFill, '门外', 13), 'P2 post-leave: Canvas fillText rendered "门外" on expanded map');
    assert.equal(hasCanvasText(postLeaveMapFill, '谁说了算'), false, 'P2 post-leave: expanded map Canvas fillText has no "谁说了算"');
    assert.ok(hasCanvasText(postLeaveMapLive, '门外', 13), 'P2 post-leave: live expanded map renders "门外"');
    assert.equal(hasCanvasText(postLeaveMapLive, '谁说了算'), false, 'P2 post-leave: live expanded map has no "谁说了算"');
    await clickHit('modal-close');
    await waitUntil('window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true', 6000, 'P2 post-leave expanded map closed');

    // P2 check (real reload & resume): save to home, reload document (clearing WebGL glyph cache), continue run,
    // verify neither granary scene nor expanded map paints "谁说了算", both show "门外",
    // both concerns remain readable in Journal, and hero self-statement still completes optimal send-back.
    await key('m', 'KeyM');
    await clickHit('menu-save-home');
    await waitUntil('window.__uiHitDebug?.().dialogKind === "home" && window.__uiHitDebug?.().inputReady === true', 8000, 'saved indecisive to home before reload');
    assert.equal(await evalJs(`localStorage.getItem(${JSON.stringify(IND_HOME_KEY)})`), 'saved');

    await evalJs('window.__qaPreReload = true');
    await cdp.send('Page.reload', { ignoreCache: true });
    await waitUntil('window.__qaPreReload !== true && window.__uiHitDebug?.().v03Status === "ready" && window.__uiHitDebug?.().dialogKind === "home" && window.__uiHitDebug?.().inputReady === true', 8000, 'reloaded indecisive home after step-out');
    const resumeIndBtn = await hitById('home-expedition-indecisive');
    assert.ok(resumeIndBtn.label.includes('继续征战'), `expected continue button after reload, got: ${resumeIndBtn.label}`);
    await click(...center(resumeIndBtn));
    await waitUntil('window.__uiHitDebug?.().v03Status === "ready" && window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true', 8000, 'resumed indecisive at Z05 after reload');

    d = await dbg();
    assert.equal(d.position, 'Z05', 'post-reload resume stays at Z05');
    assert.equal(d.identityConfirmed, true, 'post-reload resume preserves confirmed identity');
    assert.equal(d.cameraUsesLeft, 5, 'post-reload resume preserves camera 5/5');
    assert.ok(d.areaDescription && d.areaDescription.includes('门外'), 'post-reload Z05 areaDescription still shows "门外"');
    assert.equal(d.areaDescription.includes('谁说了算'), false, 'post-reload Z05 areaDescription has no "谁说了算"');
    const reloadedSceneLive = await sampleLiveText();
    const reloadedSceneFill = await getFillText();
    assert.ok(hasCanvasText(reloadedSceneFill, '门外', 12), 'post-reload Canvas fillText rendered "门外" on granary scene');
    assert.equal(hasCanvasText(reloadedSceneFill, '谁说了算'), false, 'post-reload Canvas fillText never painted "谁说了算" on granary scene');
    assert.ok(hasCanvasText(reloadedSceneLive, '门外', 12), 'post-reload live granary scene renders "门外"');
    assert.equal(hasCanvasText(reloadedSceneLive, '谁说了算'), false, 'post-reload live granary scene has no "谁说了算"');

    await clickHit('map:expand');
    await waitUntil('window.__uiHitDebug?.().dialogKind === "expanded-map" && window.__uiHitDebug?.().inputReady === true', 6000, 'post-reload expanded map ready');
    const reloadedMapLive = await sampleLiveText();
    const reloadedMapFill = await getFillText();
    assert.ok(hasCanvasText(reloadedMapFill, '门外', 13), 'post-reload Canvas fillText rendered "门外" on expanded map');
    assert.equal(hasCanvasText(reloadedMapFill, '谁说了算'), false, 'post-reload Canvas fillText never painted "谁说了算" on expanded map');
    assert.ok(hasCanvasText(reloadedMapLive, '门外', 13), 'post-reload live expanded map renders "门外"');
    assert.equal(hasCanvasText(reloadedMapLive, '谁说了算'), false, 'post-reload live expanded map has no "谁说了算"');
    await clickHit('modal-close');
    await waitUntil('window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true', 6000, 'post-reload expanded map closed');

    // Verify both parties' concerns remain readable in Journal after reload & resume
    await clickHit('journal');
    await waitUntil('window.__uiHitDebug?.().dialogKind === "journal" && window.__uiHitDebug?.().inputReady === true', 6000, 'post-reload journal ready');
    let sawCoachConcern = false;
    let sawReceiverConcern = false;
    let sawBothSteppedOut = false;
    for (let i = 0; i < 20; i++) {
      await waitUntil('window.__uiHitDebug?.().dialogKind === "journal" && window.__uiHitDebug?.().inputReady === true', 6000, 'journal entry painted');
      d = await dbg();
      if (d.journalEntry?.id === 'coach-concern') sawCoachConcern = true;
      if (d.journalEntry?.id === 'receiver-concern') sawReceiverConcern = true;
      if (d.journalEntry?.id === 'both-stepped-out') sawBothSteppedOut = true;
      const prevBtn = d.hits.find(h => h.id === 'proof-prev');
      if (!prevBtn) break;
      await click(...center(prevBtn));
    }
    const postJournalFill = await getFillText();
    assert.equal(sawCoachConcern, true, 'post-reload Journal still exposes coach-concern');
    assert.equal(sawReceiverConcern, true, 'post-reload Journal still exposes receiver-concern');
    assert.equal(sawBothSteppedOut, true, 'post-reload Journal still exposes both-stepped-out');
    assert.ok(hasCanvasText(postJournalFill, '教官担心'), 'post-reload Journal Canvas fillText rendered coach concern');
    assert.ok(hasCanvasText(postJournalFill, '接应人担心'), 'post-reload Journal Canvas fillText rendered receiver concern');
    assert.equal(hasCanvasText(postJournalFill, '谁说了算'), false, 'post-reload Canvas fillText still never painted "谁说了算"');
    await key('Escape');
    await waitUntil('window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true', 6000, 'post-reload journal closed');

    d = await doRadialAction('Z05-1', 'choose-return'); // Z06B hero self-statement & return
    assert.equal(d.phase, 'complete');
    assert.equal(d.dialogKind, 'complete');
    assert.equal(d.campaignStatus, 'awaitingTransition', 'Stage 4 starting Z07 settles into awaitingTransition before G01');
    assert.equal(d.caseIndex, 0, 'Z07 settlement stays on Case 1 prior to transition');
    assert.equal(d.identityConfirmed, true, 'Z07 settlement preserves confirmed identity');
    assert.equal(d.cameraUsesLeft, 5, 'Indecisive × Freight empty-handed kept camera 5/5');
    assert.equal(d.cameraMaxUses, 5);
    assert.equal(d.settlementColumns[1].numericValue, 90);
    assert.ok(d.settlementOutcomeLines.some(l => l.includes('勇者：')), 'Optimal settlement displays hero self-statement');
    assert.ok(d.settlementOutcomeLines.some(l => l.includes('两人留在门外')), 'Optimal settlement displays concrete result');
    const indZ07Revision = d.revision;
    const indZ07Elapsed = d.elapsed;
    const indZ07VerifiedSources = d.verifiedSources;
    const indZ07EvidenceSummary = d.evidenceSummary;
    const indZ07BoxSlots = d.boxSlots;
    const indFreightSave = await evalJs(`JSON.parse(localStorage.getItem(${JSON.stringify(IND_KEY)}))`);
    assert.equal(indFreightSave.firstEntrance, 'freight');
    assert.ok(indFreightSave.evidence.includes('guard-cue') && indFreightSave.evidence.includes('medic-cue'));
    assert.ok(indFreightSave.evidence.includes('both-stepped-out'));
    await shot('stage2-03-indecisive-optimal-settlement');

    // Stage 4 starting Z07 awaitingTransition: finish-home saves & returns (`saved`, not `idle`; finalReturn->idle is covered by Stage 4 QA),
    // shows same-slot continue button across reload, restores exact identity/camera/evidence, and allows clean switch to wary without cross-slot bleed
    const finishHomeBtn = await clickHit('v03:finish-home');
    assert.equal(finishHomeBtn.label, '存返主菜单', 'Z07 awaitingTransition finish-home displays save-and-return copy');
    await waitUntil('window.__uiHitDebug?.().dialogKind === "home" && window.__uiHitDebug?.().inputReady === true', 8000, 'indecisive Z07 awaitingTransition saved to home');
    assert.equal(await evalJs(`localStorage.getItem(${JSON.stringify(IND_HOME_KEY)})`), 'saved', 'Z07 awaitingTransition finish-home writes saved marker');
    const indZ07ContinueImmediate = await hitById('home-expedition-indecisive');
    assert.ok(indZ07ContinueImmediate.label.includes('继续征战'), `expected same-slot continue button on home, got: ${indZ07ContinueImmediate.label}`);

    await evalJs('window.__qaZ07PreReload = true');
    await cdp.send('Page.reload', { ignoreCache: true });
    await waitUntil('window.__qaZ07PreReload !== true && window.__uiHitDebug?.().v03Status === "ready" && window.__uiHitDebug?.().dialogKind === "home" && window.__uiHitDebug?.().inputReady === true', 8000, 'reloaded home with saved Z07 awaitingTransition');
    assert.equal(await evalJs(`localStorage.getItem(${JSON.stringify(IND_HOME_KEY)})`), 'saved', 'saved marker persists across reload at Z07 awaitingTransition');
    const indZ07ContinueReloaded = await hitById('home-expedition-indecisive');
    assert.ok(indZ07ContinueReloaded.label.includes('继续征战'), `expected same-slot continue button after reload, got: ${indZ07ContinueReloaded.label}`);
    await click(...center(indZ07ContinueReloaded));
    await waitUntil('window.__uiHitDebug?.().v03Status === "ready" && window.__uiHitDebug?.().dialogKind === "complete" && window.__uiHitDebug?.().inputReady === true', 8000, 'resumed indecisive Z07 awaitingTransition');

    d = await dbg();
    assert.equal(d.profile, 'indecisive', 'resumed Z07 keeps indecisive profile');
    assert.equal(d.phase, 'complete', 'resumed Z07 stays on complete settlement');
    assert.equal(d.campaignStatus, 'awaitingTransition', 'resumed Z07 remains awaitingTransition');
    assert.equal(d.caseIndex, 0, 'resumed Z07 stays on Case 1');
    assert.equal(d.revision, indZ07Revision, 'resumed Z07 revision unchanged');
    assert.equal(d.elapsed, indZ07Elapsed, 'resumed Z07 elapsed unchanged');
    assert.equal(d.identityConfirmed, true, 'resumed Z07 preserves confirmed identity');
    assert.deepEqual(d.verifiedSources, indZ07VerifiedSources, 'resumed Z07 preserves verified identity sources');
    assert.equal(d.cameraUsesLeft, 5, 'resumed Z07 preserves camera 5/5');
    assert.equal(d.cameraMaxUses, 5, 'resumed Z07 preserves camera maxUses 5');
    assert.deepEqual(d.boxSlots, indZ07BoxSlots, 'resumed Z07 preserves suitcase camera/items');
    assert.deepEqual(d.evidenceSummary, indZ07EvidenceSummary, 'resumed Z07 preserves evidence summary');
    assert.equal(d.settlementColumns[1].numericValue, 90, 'resumed Z07 preserves optimal score');
    assert.ok(d.settlementOutcomeLines.some(l => l.includes('勇者：')), 'resumed Z07 preserves hero self-statement');
    assert.ok(d.settlementOutcomeLines.some(l => l.includes('两人留在门外')), 'resumed Z07 preserves concrete result');
    assert.equal(await evalJs(`localStorage.getItem(${JSON.stringify(IND_HOME_KEY)})`), null, 'continuing saved Z07 clears :home marker while active');
    const indZ07ResumedSave = await evalJs(`JSON.parse(localStorage.getItem(${JSON.stringify(IND_KEY)}))`);
    assert.deepEqual(indZ07ResumedSave.evidence, indFreightSave.evidence, 'resumed Z07 preserves exact evidence list');
    assert.deepEqual(indZ07ResumedSave, indFreightSave, 'resumed Z07 save payload unchanged');

    // Return to home again from resumed Z07 awaitingTransition, snapshot saved indecisive slot, then switch to wary
    await clickHit('v03:finish-home');
    await waitUntil('window.__uiHitDebug?.().dialogKind === "home" && window.__uiHitDebug?.().inputReady === true', 8000, 'returned to home after Z07 resume');
    assert.equal(await evalJs(`localStorage.getItem(${JSON.stringify(IND_HOME_KEY)})`), 'saved', 'returning to home after Z07 resume writes saved');
    const indSnapshot = await evalJs(`({save: localStorage.getItem(${JSON.stringify(IND_KEY)}), home: localStorage.getItem(${JSON.stringify(IND_HOME_KEY)})})`);
    assert.equal(indSnapshot.home, 'saved');

    // 6. Switch to Wary (fresh Stage 2 run) via Home button -> verify Camera UX (cancel / success / duplicate / photo vs original / photo cannot verify seal / courier fallback)
    await clickHit('home-expedition-wary');
    await waitUntil('location.search.includes("expedition=wary") && window.__uiHitDebug?.().v03Status === "ready" && window.__uiHitDebug?.().inputReady === true', 8000, 'wary ready');
    // Reset from the Stage 1 wary save we seeded earlier to get fresh Stage 2 wary with camera 5/5
    await key('m', 'KeyM');
    await clickHit('menu-abandon');
    await clickHit('abandon-confirm');
    await clickHit('home-expedition-wary');
    await waitUntil('window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().cameraUsesLeft === 5 && window.__uiHitDebug?.().inputReady === true', 8000, 'stage2 wary fresh');
    await assertSingleWebGLCanvas('wary-stage2-start');

    // Read receipt first
    await doRadialAction('Z01-1', 'read-receipt');

    // Camera Cancel Test #1 (via Suitcase `选对象` picker -> confirm -> cancel)
    await clickHit('v03:use-picker');
    d = await dbg();
    assert.equal(d.dialogKind, 'use-target-picker');
    assert.equal(d.cameraUsesLeft, 5);
    await shot('stage2-04-camera-picker');
    await clickHit('use-pick:shoot-receipt');
    d = await dbg();
    assert.equal(d.dialogKind, 'confirm');
    await clickHit('confirm-cancel');
    d = await dbg();
    assert.equal(d.dialogKind, 'use-target-picker', 'cancel returns cleanly to picker');
    assert.equal(d.cameraUsesLeft, 5, 'picker cancel deducts 0 camera uses');
    assert.equal(d.elapsed, 1, 'picker cancel deducts 0 time');
    await clickHit('use-pick:cancel');
    assert.equal((await dbg()).dialogKind, null);

    // Camera Cancel Test #2 (via selecting camera in suitcase -> scene hotspot radial -> confirm -> cancel)
    await clickHit('item:camera-1');
    await clickHit('scene:Z01-1');
    await clickHit('radial:shoot-receipt');
    assert.equal((await dbg()).dialogKind, 'confirm');
    await clickHit('confirm-cancel');
    d = await dbg();
    assert.equal(d.dialogKind, null);
    assert.equal(d.radialTarget, 'Z01-1');
    assert.equal(d.cameraUsesLeft, 5, 'radial cancel deducts 0 camera uses');
    assert.equal(d.elapsed, 1, 'radial cancel deducts 0 time');

    // Camera Success Test (confirm shoot-receipt -> 4/5)
    await clickHit('radial:shoot-receipt');
    await clickHit('confirm-ok');
    d = await dbg();
    if (d.dialogKind === 'result') await clickHit('result-back');
    d = await dbg();
    assert.equal(d.cameraUsesLeft, 4, 'successful photo decrements cameraUsesLeft 5 -> 4');
    assert.equal(d.elapsed, 2);

    // Camera Duplicate Shot Test (picker shows shoot-receipt disabled, clicking has 0 side effect)
    await clickHit('v03:use-picker');
    d = await dbg();
    const dupPick = d.hits.find(h => h.id === 'use-pick:shoot-receipt');
    assert.ok(dupPick && dupPick.disabled && dupPick.disabledReason, 'already photographed subject is disabled');
    await click(...center(dupPick));
    d = await dbg();
    assert.equal(d.dialogKind, 'use-target-picker', 'clicking duplicate shot does not open confirm');
    assert.equal(d.cameraUsesLeft, 4);
    assert.equal(d.elapsed, 2);
    await clickHit('use-pick:cancel');

    // Journal verification: photo badge, source, same-source dedup, cannotVerifySeal (non-spoiler)
    await clickHit('journal');
    d = await dbg();
    assert.equal(d.dialogKind, 'journal');
    assert.equal(d.journalEntry?.id, 'photo-receipt');
    assert.equal(d.journalEntry?.mediaKind, 'photo');
    assert.equal(d.journalEntry?.mediaBadge, '现场照片');
    assert.equal(d.journalEntry?.cannotVerifySeal, true);
    assert.equal(d.journalEntry?.sourceLabel, '驿站回执');
    assert.equal(d.journalEntry?.sameSourceCount, 2, 'receipt + photo-receipt share 1 source');
    assert.equal(d.evidenceSummary?.totalCount, 2);
    assert.equal(d.evidenceSummary?.uniqueSourceCount, 1, 'same-source photo does not inflate independent source count');
    assert.ok(d.journalEntry?.capabilityNote.includes('火漆') && !d.journalEntry?.capabilityNote.includes('信使'));
    await shot('stage2-05-journal-photo');
    await key('Escape');

    // T03: Proceed to Z05 with photo (no original) -> show photo -> inspect-seal BLOCKED with readable reason -> courier fallback -> optimal!
    await travelViaMinimap('Z02A');
    await doRadialAction('Z02A-0', 'sign-gate');
    await travelViaMinimap('Z04');
    await doRadialAction('Z04-0', 'ask-medic');
    await doRadialAction('Z04-1', 'ask-registrar');
    await travelViaMinimap('Z05');
    await doRadialAction('Z05-0', 'match-wrist');
    await doRadialAction('Z05-0', 'match-notch');
    await doRadialAction('Z05-0', 'identify');
    await doRadialAction('Z05-0', 'show-receipt-photo');

    // Verify photo cannot verify seal
    await clickHit('scene:Z05-1');
    d = await dbg();
    const sealBlocked = d.hits.find(h => h.id === 'radial:inspect-seal');
    assert.ok(sealBlocked && sealBlocked.disabled && sealBlocked.disabledReason, 'T03: photo cannot verify seal');
    await click(...center(sealBlocked));
    d = await dbg();
    assert.equal(d.dialogKind, null);
    assert.equal(d.radialReason, sealBlocked.disabledReason);
    await key('Escape');

    // Courier fallback -> optimal
    await travelViaMinimap('Z01');
    await doRadialAction('Z01-1', 'ask-courier');
    await travelViaMinimap('Z05');
    await doRadialAction('Z05-1', 'compare-chains');
    d = await doRadialAction('Z05-1', 'wary-private');
    assert.equal(d.phase, 'complete');
    assert.equal(d.settlementColumns[1].numericValue, 90);
    assert.equal(d.cameraUsesLeft, 4);

    // 7. ROUTE C & D: Wary × Main Gate empty-handed & Wary × Freight Road empty-handed (camera 5/5 untouched)
    await clickHit('v03:restart');
    await waitUntil('window.__uiHitDebug?.().v03Busy === false && window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().position === "Z01" && window.__uiHitDebug?.().elapsed === 0 && window.__uiHitDebug?.().inputReady === true', 6000, 'restarted wary gate');
    await doRadialAction('Z01-1', 'read-receipt');
    await travelViaMinimap('Z02A');
    await doRadialAction('Z02A-0', 'sign-gate');
    await travelViaMinimap('Z04');
    await doRadialAction('Z04-0', 'ask-medic');
    await doRadialAction('Z04-1', 'ask-registrar');
    await travelViaMinimap('Z05');
    await doRadialAction('Z05-0', 'match-wrist');
    await doRadialAction('Z05-0', 'match-notch');
    await doRadialAction('Z05-0', 'identify');
    d = await doRadialAction('Z05-1', 'wary-neutral');
    assert.equal(d.phase, 'complete');
    assert.equal(d.cameraUsesLeft, 5, 'Wary × Gate empty-handed kept camera 5/5');
    const waryGateSave = await evalJs(`JSON.parse(localStorage.getItem(${JSON.stringify(WARY_KEY)}))`);
    assert.equal(waryGateSave.firstEntrance, 'gate');
    assert.equal(waryGateSave.elapsed, 13);

    await clickHit('v03:restart');
    await waitUntil('window.__uiHitDebug?.().v03Busy === false && window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().position === "Z01" && window.__uiHitDebug?.().elapsed === 0 && window.__uiHitDebug?.().inputReady === true', 6000, 'restarted wary gate');
    await doRadialAction('Z01-1', 'read-receipt');
    await travelViaMinimap('Z02B');
    await travelViaMinimap('Z03');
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
    assert.equal(d.cameraUsesLeft, 5, 'Wary × Freight empty-handed kept camera 5/5');
    const waryFreightSave = await evalJs(`JSON.parse(localStorage.getItem(${JSON.stringify(WARY_KEY)}))`);
    assert.equal(waryFreightSave.firstEntrance, 'freight');
    assert.equal(waryFreightSave.elapsed, 16);

    // Verify indecisive slot untouched during all wary play
    const indAfterWary = await evalJs(`({save: localStorage.getItem(${JSON.stringify(IND_KEY)}), home: localStorage.getItem(${JSON.stringify(IND_HOME_KEY)})})`);
    assert.deepEqual(indAfterWary, indSnapshot, 'indecisive save & home untouched during wary runs');

    // 8. Final Legacy 6-key compatibility & zero error check
    await assertLegacyUnchanged(seededLegacy, 'after all Stage 2 wary + indecisive + camera runs');
    await cdp.send('Page.navigate', { url: `${origin}/` });
    await waitUntil('window.__uiHitDebug?.().dialogKind === "home" && window.__uiHitDebug?.().inputReady === true', 8000, 'back on legacy home');
    await clickHit('home-continue');
    await assertSingleWebGLCanvas('legacy-continued');
    const legacyState = await evalJs(`JSON.parse(localStorage.getItem('summoning-prototype-v01'))`);
    assert.equal(legacyState.area, 'office');
    await key('m', 'KeyM');
    await clickHit('menu-save-home');
    await assertLegacyUnchanged(seededLegacy, 'final 6-key check');
    assert.deepEqual(errors, [], 'zero console/page errors across entire Stage 2 Chrome WebGL QA run');

    console.log(
      `Stage 2 Local Chrome WebGL QA PASSED (real dist/v03-engine.mjs):
- Single CANVAS WebGL verified across Home, v0.3 Wary, v0.3 Indecisive, Legacy v0.1
- Stage 1 wary save resumed compatibly (empty box); corrupt indecisive save preserved until explicit overwrite
- 4 empty-handed routes completed via real WebGL clicks (camera 5/5 untouched):
  * Wary × Gate (elapsed=${waryGateSave.elapsed}) & Wary × Freight (elapsed=${waryFreightSave.elapsed})
  * Indecisive × Gate normal (elapsed=${indGateSave.elapsed}, hero quote+result rendered) & Indecisive × Freight optimal (elapsed=${indFreightSave.elapsed}, 2 trait cues + Z06B step-out + hero self-statement rendered)
- T08 verified: wary original/seal does not unlock indecisive Z06B optimal
- P2 Z06B post-step-out verified via real Canvas fillText + live frame + reload/resume: "谁说了算" before ask-both-to-leave; granary scene & expanded map switch to "门外" without "谁说了算" immediately and after reload/resume; both concerns remain readable in Journal before hero self-statement optimal completion
- Stage 4 Z07 awaitingTransition finish-home verified: writes :home="saved", shows same-slot continue button across reload, restores exact identity/camera/evidence, and switches cleanly to wary without cross-slot contamination
- Camera & T03 verified: picker + radial cancel deducts 0 uses/0 time; capture 5->4; duplicate blocked; Journal distinguishes Photo vs Original with source & same-source dedup; photo cannot verify seal; courier fallback completes optimal
- All 6 legacy keys + indecisive/wary namespaces strictly isolated; zero console/page errors.`
    );
  } finally {
    if (cdp) cdp.close();
    if (proc) {
      proc.kill('SIGTERM');
      await sleep(200);
      if (proc.exitCode === null) proc.kill('SIGKILL');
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
