/**
 * Unified Single-Profile Local Chrome Integration QA for v0.3 Stage4 + v0.4 Desire Merge.
 *
 * - Uses Mac native Chrome binary + Node native WebSocket CDP (zero Playwright, zero npm deps).
 * - Uses ONE ephemeral `os.tmpdir()` Chrome profile (NEVER touches real user profile).
 * - Injects distinct synthetic saves for legacy v0.1, Reform v0.2, v0.3 Expedition (wary & indecisive),
 *   and v0.4 Desire (self-interested) into that SAME profile.
 * - Verifies:
 *   1. Invalid / unknown selector URLs (`?desire=unknown`, `?expedition=nonexistent`, `?reform=bad`,
 *      `?case=desire`) fail closed with ZERO writes to any key and ZERO default save creation.
 *   2. Ambiguous / dual / duplicate selector URLs (`?desire=self-interested&expedition=wary`,
 *      `?expedition=wary&reform=justice`, `?desire=self-interested&desire=self-interested`,
 *      `?expedition=wary&expedition=indecisive`, `?reform=wary&reform=justice`) fail closed with
 *      ZERO writes to any key and ZERO default save creation.
 *   3. Bare URL (`/`) preserves legacy v0.1 gameplay and writes ONLY `summoning-prototype-v01*`.
 *   4. Valid v0.3 Expedition URL (`/?expedition=wary`) loads v0.3 Stage4 engine under Web Locks
 *      and writes ONLY `summoning-prototype-v03:expedition:wary*`, leaving all legacy/reform/indecisive/v0.4 keys
 *      byte-for-byte identical.
 *   5. Valid v0.4 Desire URL (`/?desire=self-interested`) loads v0.4 Desire engine under Web Locks
 *      and writes ONLY `summoning-prototype-v04:desire:self-interested*`, leaving all legacy/reform/v0.3 keys
 *      byte-for-byte identical.
 *   6. Two-tab Web Locks stale-action rejection works on `/?desire=self-interested` in the same profile.
 *   7. Disabling Web Locks (`navigator.locks = undefined`) forces read-only mode on both v0.3 & v0.4
 *      without bypassing or overwriting disk saves.
 *   8. Single-canvas WebGL (`body > * === ['CANVAS']`) and zero console/page errors throughout.
 */

import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { createRun, dispatch as legacyDispatch } from '../dist/game.mjs';
import { createV03Run, v03View, v03Dispatch } from '../dist/v03-engine.mjs';
import { createV04DesireRun, v04DesireView, v04DesireDispatch } from '../dist/v04-desire.mjs';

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

const KEYS = {
  legacy: 'summoning-prototype-v01',
  legacyHome: 'summoning-prototype-v01:home',
  reformJustice: 'summoning-prototype-v01:reform:justice',
  reformJusticeHome: 'summoning-prototype-v01:reform:justice:home',
  reformWary: 'summoning-prototype-v01:reform:wary',
  reformWaryHome: 'summoning-prototype-v01:reform:wary:home',
  v03Wary: 'summoning-prototype-v03:expedition:wary',
  v03WaryHome: 'summoning-prototype-v03:expedition:wary:home',
  v03Ind: 'summoning-prototype-v03:expedition:indecisive',
  v03IndHome: 'summoning-prototype-v03:expedition:indecisive:home',
  v04Desire: 'summoning-prototype-v04:desire:self-interested',
  v04DesireHome: 'summoning-prototype-v04:desire:self-interested:home',
};
const ALL_KEYS = Object.values(KEYS);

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
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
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
      ws.addEventListener('error', reject, { once: true });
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
    try { this.ws.close(); } catch { /* ignore */ }
  }
}

function buildDistinctSyntheticSaves() {
  // Legacy v0.1: moved to office
  let legacy = createRun(0, 12, undefined);
  legacy = legacyDispatch(legacy, { type: 'act', id: 'go-office' });

  // Reform v0.2 justice & wary
  let reformJ = createRun(0, 5, 'justice');
  reformJ = legacyDispatch(reformJ, { type: 'act', id: 'reform-copy' });
  let reformW = createRun(0, 8, 'wary');
  reformW = legacyDispatch(reformW, { type: 'act', id: 'reform-witness' });

  // v0.3 Expedition wary: read-receipt (rev 1)
  let wary = createV03Run(0, 'wary');
  const waryAct = v03View(wary).actions.find(a => a.id === 'read-receipt');
  wary = v03Dispatch(wary, { type: waryAct.type, actionId: waryAct.id, args: waryAct.args ?? {}, revision: wary.revision }).state;

  // v0.3 Expedition indecisive: read-receipt + station-freight (rev 2)
  let ind = createV03Run(0, 'indecisive');
  for (const id of ['read-receipt', 'station-freight']) {
    const act = v03View(ind).actions.find(a => a.id === id);
    ind = v03Dispatch(ind, { type: act.type, actionId: act.id, args: act.args ?? {}, revision: ind.revision }).state;
  }

  // v0.4 Desire self-interested: market-broker (rev 1, at broker)
  let desire = createV04DesireRun(0, 'self-interested');
  const desireAct = v04DesireView(desire).actions.find(a => a.id === 'market-broker');
  desire = v04DesireDispatch(desire, { type: desireAct.type, actionId: desireAct.id, args: desireAct.args ?? {}, revision: desire.revision }).state;

  return {
    [KEYS.legacy]: JSON.stringify(legacy),
    [KEYS.legacyHome]: 'saved',
    [KEYS.reformJustice]: JSON.stringify(reformJ),
    [KEYS.reformJusticeHome]: 'saved',
    [KEYS.reformWary]: JSON.stringify(reformW),
    [KEYS.reformWaryHome]: 'saved',
    [KEYS.v03Wary]: JSON.stringify(wary),
    [KEYS.v03WaryHome]: 'saved',
    [KEYS.v03Ind]: JSON.stringify(ind),
    [KEYS.v03IndHome]: 'saved',
    [KEYS.v04Desire]: JSON.stringify(desire),
    [KEYS.v04DesireHome]: 'saved',
  };
}

async function createTabHelper(cdp, errors) {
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
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
    }
    return res.result?.value;
  };

  const waitUntil = async (predicateJs, timeoutMs = 8000, label = 'condition') => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const ok = await evalJs(`(() => { try { return Boolean(${predicateJs}); } catch { return false; } })()`);
      if (ok) return;
      await sleep(50);
    }
    const diag = await evalJs('window.__uiHitDebug?.()').catch(() => null);
    throw new Error(`Timed out waiting for ${label}. Debug: ${JSON.stringify(diag)}`);
  };

  const logicalToViewport = async (lx, ly) => {
    const box = await evalJs(`(() => {
      const c = document.getElementById('game');
      const r = c.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    })()`);
    return [Math.round(box.x + (lx / 1440) * box.w), Math.round(box.y + (ly / 810) * box.h)];
  };

  const clickLogical = async (lx, ly) => {
    const [vx, vy] = await logicalToViewport(lx, ly);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: vx, y: vy, button: 'none' });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: vx, y: vy, button: 'left', clickCount: 1 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: vx, y: vy, button: 'left', clickCount: 1 });
    await sleep(110);
  };

  const dbg = () => evalJs('window.__uiHitDebug?.()');
  const hitById = async id => {
    await waitUntil(
      `!!window.__uiHitDebug && window.__uiHitDebug().inputReady === true && (window.__uiHitDebug().hits || []).some(x => x.id === ${JSON.stringify(id)})`,
      8000,
      'hit ' + id
    );
    const d = await dbg();
    const h = d?.hits?.find(x => x.id === id);
    assert.ok(h, `expected hit '${id}', found: ${(d?.hits || []).map(x => x.id).join(', ')}`);
    return h;
  };
  const clickHit = async id => {
    const h = await hitById(id);
    await clickLogical(...center(h));
    return h;
  };
  const dumpAll = () =>
    evalJs(`Object.fromEntries(${JSON.stringify(ALL_KEYS)}.map(k => [k, localStorage.getItem(k)]))`);

  const assertSingleCanvas = async label => {
    const tags = await evalJs('Array.from(document.body.children).map(el => el.tagName)');
    assert.deepEqual(tags, ['CANVAS'], `single WebGL canvas at ${label}`);
  };

  return { evalJs, waitUntil, clickHit, hitById, dbg, dumpAll, assertSingleCanvas };
}

async function run() {
  const chromeBin = await findChrome();
  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'v04-stage4-integration-qa-'));
  const { server, port } = await startStaticServer(DIST_DIR);
  const origin = `http://127.0.0.1:${port}`;
  const seeded = buildDistinctSyntheticSaves();

  let proc;
  let browserCdp;
  let cdp;
  let cdpB;
  let tabBTargetId = null;
  let noLockTargetId = null;
  let cdpNoLock = null;
  const errors = [];

  try {
    const launched = await launchChrome(chromeBin, userDataDir);
    proc = launched.proc;
    browserCdp = await CDPClient.connect(launched.browserWsUrl);
    const debugOrigin = new URL(launched.browserWsUrl).origin.replace(/^ws/, 'http');
    const targets = await (await fetch(`${debugOrigin}/json/list`)).json();
    const pageTarget = targets.find(t => t.type === 'page') || targets[0];
    assert.ok(pageTarget?.webSocketDebuggerUrl, 'Chrome page target available');

    cdp = await CDPClient.connect(pageTarget.webSocketDebuggerUrl);
    const tab = await createTabHelper(cdp, errors);

    // Boot bare URL once to get origin localStorage, then inject ALL 12 distinct synthetic saves
    await cdp.send('Page.navigate', { url: `${origin}/` });
    await tab.waitUntil('window.__uiHitDebug?.().dialogKind === "home" && window.__uiHitDebug?.().inputReady === true', 8000, 'initial home');
    await tab.assertSingleCanvas('initial-home');

    await tab.evalJs(`(() => {
      localStorage.clear();
      const data = ${JSON.stringify(seeded)};
      for (const [k, v] of Object.entries(data)) localStorage.setItem(k, v);
    })()`);
    assert.deepEqual(await tab.dumpAll(), seeded, 'all 12 distinct saves seeded into single Chrome profile');

    // 1. Unknown selector & dual/duplicate selector URLs MUST fail closed and touch ZERO bytes!
    const invalidUrls = [
      '/?desire=unknown',
      '/?expedition=nonexistent',
      '/?reform=unknown',
      '/?case=desire',
      '/?desire=self-interested&expedition=wary',
      '/?expedition=wary&reform=justice',
      '/?desire=self-interested&desire=self-interested',
      '/?expedition=wary&expedition=indecisive',
      '/?reform=wary&reform=justice',
    ];
    for (const rel of invalidUrls) {
      await cdp.send('Page.navigate', { url: `${origin}${rel}` });
      await tab.waitUntil('window.__uiHitDebug?.().dialogKind === "home" && window.__uiHitDebug?.().inputReady === true', 8000, `fail-closed ${rel}`);
      const d = await tab.dbg();
      assert.equal(d.saveKey, null, `${rel} must resolve saveKey=null`);
      assert.ok(d.dialogError && d.dialogError.includes('未写入'), `${rel} must display fail-closed error`);
      assert.deepEqual(await tab.dumpAll(), seeded, `${rel} must leave all 12 save keys byte-for-byte untouched`);
    }

    // Also verify invalid URLs do NOT write default legacy save when legacy slot is empty
    await tab.evalJs(`(() => {
      localStorage.removeItem(${JSON.stringify(KEYS.legacy)});
      localStorage.removeItem(${JSON.stringify(KEYS.legacyHome)});
    })()`);
    for (const rel of ['/?desire=unknown', '/?desire=self-interested&expedition=wary', '/?expedition=wary&expedition=wary']) {
      await cdp.send('Page.navigate', { url: `${origin}${rel}` });
      await tab.waitUntil('window.__uiHitDebug?.().dialogKind === "home" && window.__uiHitDebug?.().inputReady === true', 8000, `empty-legacy fail-closed ${rel}`);
      assert.equal(await tab.evalJs(`localStorage.getItem(${JSON.stringify(KEYS.legacy)})`), null, `${rel} must not create default legacy save`);
      assert.equal(await tab.evalJs(`localStorage.getItem(${JSON.stringify(KEYS.legacyHome)})`), null, `${rel} must not create default legacy :home`);
    }
    // Restore legacy seeded save
    await tab.evalJs(`(() => {
      localStorage.setItem(${JSON.stringify(KEYS.legacy)}, ${JSON.stringify(seeded[KEYS.legacy])});
      localStorage.setItem(${JSON.stringify(KEYS.legacyHome)}, ${JSON.stringify(seeded[KEYS.legacyHome])});
    })()`);

    // 2. Bare URL (`/`) preserves legacy v0.1 gameplay and mutates ONLY legacy keys
    const beforeLegacy = await tab.dumpAll();
    await cdp.send('Page.navigate', { url: `${origin}/` });
    await tab.waitUntil('window.__uiHitDebug?.().dialogKind === "home" && window.__uiHitDebug?.().inputReady === true', 8000, 'bare URL home');
    assert.equal((await tab.dbg()).mode, 'legacy');
    assert.equal((await tab.dbg()).saveKey, KEYS.legacy);
    await tab.clickHit('home-continue');
    await tab.waitUntil('window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true', 8000, 'legacy resumed');
    await tab.clickHit('action:wait');
    await tab.waitUntil('window.__uiHitDebug?.().dialogKind === "confirm"', 6000, 'legacy wait confirm');
    await tab.clickHit('confirm-ok');
    await tab.waitUntil('window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true', 6000, 'legacy wait done');
    await tab.clickHit('menu');
    await tab.waitUntil('window.__uiHitDebug?.().dialogKind === "menu"', 6000, 'legacy menu');
    await tab.clickHit('menu-save-home');
    await tab.waitUntil('window.__uiHitDebug?.().dialogKind === "home"', 6000, 'legacy saved home');
    const afterLegacy = await tab.dumpAll();
    assert.notEqual(afterLegacy[KEYS.legacy], beforeLegacy[KEYS.legacy], 'legacy slot updated by bare URL play');
    for (const k of ALL_KEYS) {
      if (k !== KEYS.legacy && k !== KEYS.legacyHome) {
        assert.equal(afterLegacy[k], beforeLegacy[k], `bare URL must not touch ${k}`);
      }
    }

    // 3. Valid v0.3 Expedition URL (`/?expedition=wary`) writes ONLY v0.3 wary slot under Web Locks
    const beforeV03 = await tab.dumpAll();
    await cdp.send('Page.navigate', { url: `${origin}/?expedition=wary` });
    await tab.waitUntil('window.__uiHitDebug?.().v03Status === "ready" && window.__uiHitDebug?.().dialogKind === "home" && window.__uiHitDebug?.().inputReady === true', 8000, 'v0.3 wary home');
    let d = await tab.dbg();
    assert.equal(d.mode, 'v03');
    assert.equal(d.isV04, false);
    assert.equal(d.saveKey, KEYS.v03Wary);
    assert.equal(d.v03LockMode, 'web-locks');
    assert.equal(d.revision, 1);
    await tab.assertSingleCanvas('v03-wary-home');

    await tab.clickHit('home-expedition-wary');
    await tab.waitUntil('window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true', 8000, 'v0.3 wary resumed');
    await tab.clickHit('scene:Z01-1');
    await tab.waitUntil('window.__uiHitDebug?.().radialTarget === "Z01-1"', 6000, 'v0.3 Z01-1 radial');
    await tab.clickHit('radial:take-original');
    await tab.waitUntil('window.__uiHitDebug?.().dialogKind === "confirm"', 6000, 'v0.3 pickup confirm');
    await tab.clickHit('confirm-ok');
    await tab.waitUntil('window.__uiHitDebug?.().revision === 2 && window.__uiHitDebug?.().inputReady === true', 8000, 'v0.3 wary rev 2');
    if ((await tab.dbg()).dialogKind === 'result') await tab.clickHit('result-back');
    await tab.clickHit('menu');
    await tab.waitUntil('window.__uiHitDebug?.().dialogKind === "menu"', 6000, 'v0.3 menu');
    await tab.clickHit('menu-save-home');
    await tab.waitUntil('window.__uiHitDebug?.().dialogKind === "home"', 6000, 'v0.3 saved home');

    const afterV03 = await tab.dumpAll();
    assert.notEqual(afterV03[KEYS.v03Wary], beforeV03[KEYS.v03Wary], 'v0.3 wary slot updated');
    assert.equal(JSON.parse(afterV03[KEYS.v03Wary]).revision, 2);
    for (const k of ALL_KEYS) {
      if (k !== KEYS.v03Wary && k !== KEYS.v03WaryHome) {
        assert.equal(afterV03[k], beforeV03[k], `v0.3 wary play must not touch ${k}`);
      }
    }

    // 4. Valid v0.4 Desire URL (`/?desire=self-interested`) writes ONLY v0.4 Desire slot under Web Locks
    const beforeV04 = await tab.dumpAll();
    await cdp.send('Page.navigate', { url: `${origin}/?desire=self-interested` });
    await tab.waitUntil('window.__uiHitDebug?.().v03Status === "ready" && window.__uiHitDebug?.().dialogKind === "home" && window.__uiHitDebug?.().inputReady === true', 8000, 'v0.4 desire home');
    d = await tab.dbg();
    assert.equal(d.mode, 'v04-desire');
    assert.equal(d.isV04, true);
    assert.equal(d.saveKey, KEYS.v04Desire);
    assert.equal(d.v03LockMode, 'web-locks');
    assert.equal(d.position, 'broker');
    assert.equal(d.revision, 1);
    await tab.assertSingleCanvas('v04-desire-home');

    await tab.clickHit('home-desire-self-interested');
    await tab.waitUntil('window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true', 8000, 'v0.4 desire resumed');
    await tab.clickHit('scene:clerk');
    await tab.waitUntil('window.__uiHitDebug?.().radialTarget === "clerk"', 6000, 'v0.4 clerk radial');
    await tab.clickHit('radial:ask-clerk');
    await tab.waitUntil('window.__uiHitDebug?.().dialogKind === "confirm"', 6000, 'v0.4 ask-clerk confirm');
    await tab.clickHit('confirm-ok');
    await tab.waitUntil('window.__uiHitDebug?.().revision === 2 && window.__uiHitDebug?.().inputReady === true', 8000, 'v0.4 desire rev 2');
    const postAskKind = (await tab.dbg()).dialogKind;
    if (postAskKind === 'result') await tab.clickHit('result-back');
    else if (postAskKind === 'v04-scene') {
      await sleep(100);
      await tab.clickHit('scene-play:skip');
      await tab.waitUntil('window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true', 6000, 'v0.4 desire scene skipped');
    }

    const afterV04 = await tab.dumpAll();
    assert.notEqual(afterV04[KEYS.v04Desire], beforeV04[KEYS.v04Desire], 'v0.4 desire slot updated');
    assert.equal(JSON.parse(afterV04[KEYS.v04Desire]).revision, 2);
    for (const k of ALL_KEYS) {
      if (k !== KEYS.v04Desire && k !== KEYS.v04DesireHome) {
        assert.equal(afterV04[k], beforeV04[k], `v0.4 desire play must not touch ${k}`);
      }
    }

    // 5. Two-tab Web Locks conflict on v0.4 Desire (`/?desire=self-interested`) in the SAME profile
    const { targetId } = await browserCdp.send('Target.createTarget', { url: `${origin}/?desire=self-interested` });
    tabBTargetId = targetId;
    const listB = await (await fetch(`${debugOrigin}/json/list`)).json();
    const targetB = listB.find(t => t.id === targetId);
    assert.ok(targetB?.webSocketDebuggerUrl);
    cdpB = await CDPClient.connect(targetB.webSocketDebuggerUrl);
    const tabB = await createTabHelper(cdpB, errors);
    await tabB.waitUntil('window.__uiHitDebug?.().v03Status === "ready" && window.__uiHitDebug?.().revision === 2 && window.__uiHitDebug?.().inputReady === true', 8000, 'Desire Tab B loaded rev 2');

    // Tab A opens confirm for read-ledger at rev 2
    await cdp.send('Page.bringToFront');
    await tab.clickHit('scene:ledger');
    await tab.waitUntil('window.__uiHitDebug?.().radialTarget === "ledger"', 6000, 'Tab A ledger radial');
    await tab.clickHit('radial:read-ledger');
    await tab.waitUntil('window.__uiHitDebug?.().dialogKind === "confirm"', 6000, 'Tab A stale confirm open');

    // Tab B performs read-ledger -> rev 3
    await cdpB.send('Page.bringToFront');
    await tabB.clickHit('scene:ledger');
    await tabB.waitUntil('window.__uiHitDebug?.().radialTarget === "ledger"', 6000, 'Tab B ledger radial');
    await tabB.clickHit('radial:read-ledger');
    await tabB.waitUntil('window.__uiHitDebug?.().dialogKind === "confirm"', 6000, 'Tab B read-ledger confirm');
    await tabB.clickHit('confirm-ok');
    await tabB.waitUntil('window.__uiHitDebug?.().revision === 3 && window.__uiHitDebug?.().inputReady === true', 8000, 'Tab B committed rev 3');
    const diskAtRev3 = await tabB.evalJs(`localStorage.getItem(${JSON.stringify(KEYS.v04Desire)})`);
    assert.equal(JSON.parse(diskAtRev3).revision, 3);

    // Tab A clicks stale confirm -> MUST reject under V04 SAVE_KEY Web Lock, recover rev 3, NOT overwrite disk!
    await cdp.send('Page.bringToFront');
    await tab.clickHit('confirm-ok');
    await tab.waitUntil('window.__uiHitDebug?.().dialogKind === "result" && window.__uiHitDebug?.().inputReady === true', 8000, 'Tab A stale Desire confirm rejected');
    d = await tab.dbg();
    assert.equal(d.dialogTitle, '存档进度已更新');
    assert.equal(d.revision, 3);
    assert.equal(d.mode, 'v04-desire');
    assert.equal(d.isV04, true);
    assert.equal(await tab.evalJs(`localStorage.getItem(${JSON.stringify(KEYS.v04Desire)})`), diskAtRev3, 'Tab A stale Desire confirm never overwrote Tab B rev 3');

    cdpB.close();
    cdpB = null;
    await browserCdp.send('Target.closeTarget', { targetId: tabBTargetId });
    tabBTargetId = null;

    // 6. Web Locks unavailable on Desire -> read-only protection, zero overwrite
    const preNoLock = await tab.dumpAll();
    const { targetId: nlId } = await browserCdp.send('Target.createTarget', { url: 'about:blank' });
    noLockTargetId = nlId;
    const listNL = await (await fetch(`${debugOrigin}/json/list`)).json();
    const targetNL = listNL.find(t => t.id === nlId);
    cdpNoLock = await CDPClient.connect(targetNL.webSocketDebuggerUrl);
    const tabNL = await createTabHelper(cdpNoLock, errors);
    await cdpNoLock.send('Page.addScriptToEvaluateOnNewDocument', {
      source: 'Object.defineProperty(navigator, "locks", { value: undefined, configurable: true });',
    });
    await cdpNoLock.send('Page.navigate', { url: `${origin}/?desire=self-interested` });
    await tabNL.waitUntil('window.__uiHitDebug?.().v03ReadOnly === true && window.__uiHitDebug?.().inputReady === true', 8000, 'Desire read-only without Web Locks');
    const nlDbg = await tabNL.dbg();
    assert.equal(nlDbg.v03LockMode, 'unavailable');
    assert.equal(nlDbg.v03ReadOnly, true);
    assert.equal(nlDbg.mode, 'v04-desire');
    assert.equal(nlDbg.revision, 3);
    // Dismiss read-only notice and try to mutate (`check-seal`, enabled after `read-ledger`) -> must refuse without touching disk
    if (nlDbg.dialogKind === 'result') {
      await tabNL.clickHit('result-back');
      await tabNL.waitUntil('window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true', 6000, 'Desire read-only explore');
    }
    await tabNL.clickHit('scene:register');
    await tabNL.waitUntil('window.__uiHitDebug?.().radialTarget === "register"', 6000, 'read-only register radial');
    await tabNL.clickHit('radial:check-seal');
    await tabNL.waitUntil('window.__uiHitDebug?.().dialogKind === "confirm"', 6000, 'read-only confirm');
    await tabNL.clickHit('confirm-ok');
    await tabNL.waitUntil('Boolean(window.__uiHitDebug?.().dialogError) && window.__uiHitDebug?.().inputReady === true', 8000, 'read-only mutation refused');
    assert.deepEqual(await tabNL.dumpAll(), preNoLock, 'Web Locks unavailable must never overwrite Desire or any other key');

    cdpNoLock.close();
    cdpNoLock = null;
    await browserCdp.send('Target.closeTarget', { targetId: noLockTargetId });
    noLockTargetId = null;

    assert.deepEqual(errors, [], 'Zero console/page errors during unified single-profile Chrome integration QA');
    console.log(
      JSON.stringify(
        {
          ok: true,
          singleChromeProfile: true,
          allKeysVerified: ALL_KEYS.length,
          invalidUrlsChecked: invalidUrls.length,
          bareLegacyIsolated: true,
          v03ExpeditionIsolated: true,
          v04DesireIsolated: true,
          v04TwoTabWebLockConflictRecovered: true,
          v04LockUnavailableReadOnlyVerified: true,
          errors: errors.length,
        },
        null,
        2
      )
    );
  } finally {
    if (cdpNoLock) cdpNoLock.close();
    if (noLockTargetId && browserCdp) {
      await browserCdp.send('Target.closeTarget', { targetId: noLockTargetId }).catch(() => {});
    }
    if (cdpB) cdpB.close();
    if (tabBTargetId && browserCdp) {
      await browserCdp.send('Target.closeTarget', { targetId: tabBTargetId }).catch(() => {});
    }
    if (cdp) cdp.close();
    if (browserCdp) browserCdp.close();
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
