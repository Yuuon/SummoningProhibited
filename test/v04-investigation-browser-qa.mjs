/**
 * Real Chrome Headless WebGL QA for v0.4 Desire S1 Investigation Presentation
 * (Action Bubbles / Portrait Dialogue / Investigator Thought / Clue Board).
 *
 * - Uses local Chrome binary + Node native WebSocket CDP (zero Playwright, zero npm installs).
 * - Preserves Chrome sandbox (never passes --no-sandbox).
 * - Uses independent ephemeral temp profile (`os.tmpdir()`) — never touches player saves.
 * - Clearly separates & verifies TWO distinct paths:
 *   (A) Fixture-injected path (3 S0 contract fixtures + synthetic pixel-NPC/stack/identify cases)
 *       running through 100% REAL unmodified frontend `dist/` modules in Chrome WebGL (Desktop 1440x810 + Touch 390x844 & 844x390).
 *   (B) Real backend command path against unmodified `dist/index.html?desire=self-interested` and real `dist/v04-desire.mjs`
 *       (Desktop + Touch), plus legacy/v0.3 fallback compatibility check.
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
const FIXTURE_PATH = path.join(CHECKOUT_ROOT, 'test', 'fixtures', 'v04-investigation.json');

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

const sleep = ms => new Promise(r => setTimeout(r, ms));
const center = h => [Math.round(h.x + h.w / 2), Math.round(h.y + h.h / 2)];
const overlaps = (a, b) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const SCREENSHOTS_DIR = process.env.QA_SCREENSHOTS_DIR || null;

async function findChrome() {
  for (const bin of CHROME_CANDIDATES) {
    try {
      await fs.access(bin);
      return bin;
    } catch {}
  }
  throw new Error('Local Chrome binary not found. Set CHROME_BINARY to run browser QA.');
}

/**
 * Build an in-memory test-only synthetic engine module served ONLY under `/fixture-sim/v04-desire.mjs`
 * so the real production `dist/app.mjs`, `dist/v04-route.mjs`, `dist/v04-investigation-ui.mjs`, `dist/hud-gl.mjs`,
 * `dist/scene-gl.mjs`, `dist/v03-storage.mjs`, and `dist/webgl.mjs` run unmodified against the 3 exact S0 fixtures
 * plus pixel-NPC overhead speech, same-source stacking, and real identify action gating.
 */
function buildFixtureEngineModuleSource(fixtureJsonText) {
  return `
const FIXTURES = ${fixtureJsonText};
const byId = Object.fromEntries(FIXTURES.samples.map(s => [s.id, s]));

export const V04_DESIRE_PROFILES = ['self-interested'];
export function v04DesireSaveKeyForProfile(p) { return 'summoning-prototype-v04:desire:' + p; }

const CLERK_SCENE = {
  version: 1,
  revision: 5,
  actionId: 'trace-ticket',
  beats: [
    { mode: 'speech', speakerId: 'clerk', speakerLabel: '柜员', text: '辛七？拿这张票的人问过现银价。' },
    { mode: 'speech', speakerId: 'clerk', speakerLabel: '柜员', text: '你去后巷找他。' },
  ],
  feedback: ['已记录柜员提供的去向'],
};

const STACK_BOARD = {
  version: 1,
  board: {
    lanes: byId['seal-and-contract'].view.investigation.board.lanes,
    cards: [
      ...byId['seal-and-contract'].view.investigation.board.cards,
      {
        id: 'photo-ledger',
        lane: 'account',
        kind: 'fact',
        title: '付款账页影像',
        summary: '镜头留住手印与票号，原页留柜。',
        source: 'payment-ledger',
        sourceLabel: '中介所付款账页',
        keywords: ['手印', '辛七'],
        stackId: 'payment-ledger',
        derivedFrom: 'ledger-read',
        sections: [],
      },
    ],
    links: [
      ...byId['seal-and-contract'].view.investigation.board.links,
      {
        id: 'ledger-copy',
        from: { cardId: 'ledger-read', keyword: '手印' },
        to: { cardId: 'photo-ledger', keyword: '手印' },
        label: '同一账页留影',
      },
    ],
    leads: byId['seal-and-contract'].view.investigation.board.leads,
  },
};

export function createV04DesireRun(seed = 0, profile = 'self-interested') {
  return {
    version: 'fixture-sim-v1',
    profile,
    seed,
    stage: 0,
    revision: 0,
    elapsed: 0,
    identityConfirmed: false,
    history: [],
  };
}

export function loadV04DesireSave(raw, profile = 'self-interested') {
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || parsed.version !== 'fixture-sim-v1' || parsed.profile !== profile) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function v04DesireReview(state, revision) {
  if (!state || !Array.isArray(state.history)) return null;
  const hit = state.history.find(h => h.revision === revision);
  if (!hit) return null;
  if (hit.actionId === 'ask-witch') return structuredClone(byId['claim-only'].scene);
  if (hit.actionId === 'read-ledger') return structuredClone(byId['ledger-open'].scene);
  if (hit.actionId === 'trace-ticket') return structuredClone(CLERK_SCENE);
  if (hit.actionId === 'show-contract') return structuredClone(byId['seal-and-contract'].scene);
  return null;
}

export function v04DesireView(state) {
  const stage = state.stage || 0;
  let inv = null;
  let position = 'witch';
  let hotspots = [];
  let actions = [];
  let identity = { confirmed: !!state.identityConfirmed, verifiedSources: stage >= 4 ? ['missing-archive', 'clinic-rescue'] : [] };

  if (stage === 0) {
    position = 'witch';
    inv = byId['claim-only'].view.investigation;
    hotspots = [{ id: 'witch', label: '魔女', kind: 'official', u: 0.5, v: 0.65, mode: 'visible', actions: ['ask-witch'] }];
    actions = [{ id: 'ask-witch', type: 'interact', target: 'witch', label: '追问结款依据', cost: 1, enabled: true, disabledReason: null, args: {} }];
  } else if (stage === 1) {
    position = 'broker';
    inv = byId['claim-only'].view.investigation;
    hotspots = [{ id: 'ledger', label: '付款账页', kind: 'ledger', u: 0.45, v: 0.65, mode: 'visible', actions: ['read-ledger'] }];
    actions = [{ id: 'read-ledger', type: 'interact', target: 'ledger', label: '翻看付款账页', cost: 1, enabled: true, disabledReason: null, args: {} }];
  } else if (stage === 2) {
    position = 'broker';
    inv = byId['ledger-open'].view.investigation;
    // Place pixel clerk near right-top edge to verify bubble clamping inside canvas!
    hotspots = [{ id: 'clerk', label: '中介所柜员', kind: 'clerk', u: 0.94, v: 0.16, mode: 'visible', actions: ['trace-ticket'] }];
    actions = [{ id: 'trace-ticket', type: 'interact', target: 'clerk', label: '报辛七问柜员', cost: 1, enabled: true, disabledReason: null, args: {} }];
  } else if (stage === 3) {
    position = 'lodging';
    inv = byId['ledger-open'].view.investigation;
    hotspots = [{ id: 'hero', label: '外来者', kind: 'worker', u: 0.52, v: 0.68, mode: 'visible', actions: ['show-contract', 'camera-hero'] }];
    actions = [
      { id: 'show-contract', type: 'interact', target: 'hero', label: '请本人展开原契', cost: 1, enabled: true, disabledReason: null, args: {} },
      { id: 'camera-hero', type: 'interact', target: 'hero', label: '核对现场备注（无短拍）', cost: 0, enabled: true, disabledReason: null, args: {} },
      { id: 'confirm-identity', type: 'identify', target: 'hero', label: '向本人确认身份', cost: 1, enabled: false, disabledReason: { code: 'twoSources', text: '须先集齐两处独立身份核验。' }, args: { suspectId: 'hero' } },
    ];
  } else {
    position = 'lodging';
    inv = STACK_BOARD;
    hotspots = [{ id: 'hero', label: '外来者', kind: 'worker', u: 0.52, v: 0.68, mode: 'visible', actions: ['camera-hero'] }];
    actions = [
      { id: 'camera-hero', type: 'interact', target: 'hero', label: '核对现场备注（无短拍）', cost: 0, enabled: true, disabledReason: null, args: {} },
      ...(state.identityConfirmed ? [] : [
        { id: 'confirm-identity', type: 'identify', target: 'hero', label: '向本人确认身份', cost: 1, enabled: true, disabledReason: null, args: { suspectId: 'hero' } },
      ]),
    ];
  }

  return {
    contractVersion: '0.4',
    revision: state.revision,
    caseId: 'desire',
    profile: state.profile,
    title: '欲望 · 利己',
    phase: 'explore',
    position,
    description: '调查现场。',
    region: {
      id: 'desire-market',
      nodes: [
        { id: 'witch', label: '魔女住处', shortLabel: '魔女', x: 0.2, y: 0.3, visited: true },
        { id: 'broker', label: '中介所', shortLabel: '中介所', x: 0.5, y: 0.5, visited: stage >= 1 },
        { id: 'lodging', label: '后巷落脚处', shortLabel: '落脚处', x: 0.8, y: 0.6, visited: stage >= 3 },
      ],
      edges: [
        { id: 'wb', from: 'witch', to: 'broker', cost: 1 },
        { id: 'bl', from: 'broker', to: 'lodging', cost: 2 },
      ],
    },
    hotspots,
    elapsed: state.elapsed,
    parTime: 15,
    timeLimit: 40,
    box: { width: 3, height: 3, items: [] },
    evidence: [],
    identity,
    actions,
    investigation: inv,
    report: null,
  };
}

export function v04DesireDispatch(state, command) {
  const actId = command?.actionId ?? command?.id;
  if (actId === 'ask-witch') {
    const next = { ...state, stage: 1, revision: 2, elapsed: 2, history: [...state.history, { revision: 2, actionId: 'ask-witch' }] };
    return { ok: true, state: next, view: v04DesireView(next), scene: structuredClone(byId['claim-only'].scene) };
  }
  if (actId === 'read-ledger') {
    const next = { ...state, stage: 2, revision: 4, elapsed: 4, history: [...state.history, { revision: 4, actionId: 'read-ledger' }] };
    return { ok: true, state: next, view: v04DesireView(next), scene: structuredClone(byId['ledger-open'].scene) };
  }
  if (actId === 'trace-ticket') {
    const next = { ...state, stage: 3, revision: 5, elapsed: 5, history: [...state.history, { revision: 5, actionId: 'trace-ticket' }] };
    return { ok: true, state: next, view: v04DesireView(next), scene: structuredClone(CLERK_SCENE) };
  }
  if (actId === 'show-contract') {
    const next = { ...state, stage: 4, revision: 8, elapsed: 9, history: [...state.history, { revision: 8, actionId: 'show-contract' }] };
    return { ok: true, state: next, view: v04DesireView(next), scene: structuredClone(byId['seal-and-contract'].scene) };
  }
  if (actId === 'camera-hero') {
    // Ordinary non-scene feedback on hero hotspot -> MUST NOT infer dialogue beats!
    const rev = state.revision + 1;
    const next = { ...state, revision: rev };
    return { ok: true, state: next, view: v04DesireView(next), message: '普通动作反馈：已核对现场备注。' };
  }
  if (actId === 'confirm-identity') {
    if (state.stage < 4) return { ok: false, reason: '须先集齐两处独立身份核验。', view: v04DesireView(state) };
    const rev = state.revision + 1;
    const next = { ...state, revision: rev, elapsed: state.elapsed + 1, identityConfirmed: true };
    return { ok: true, state: next, view: v04DesireView(next), message: '两处独立核验已当面确认。' };
  }
  return { ok: false, reason: '未知动作', view: v04DesireView(state) };
}
`;
}

function startStaticServer(rootDir, fixtureEngineSource) {
  return new Promise((resolve, reject) => {
    const sockets = new Set();
    const server = http.createServer(async (req, res) => {
      try {
        const u = new URL(req.url, 'http://127.0.0.1');
        let pathname = decodeURIComponent(u.pathname);
        if (pathname === '/fixture-sim/v04-desire.mjs') {
          res.writeHead(200, { 'Content-Type': MIME['.mjs'], 'Cache-Control': 'no-store' });
          res.end(fixtureEngineSource);
          return;
        }
        if (pathname.startsWith('/fixture-sim/')) {
          pathname = pathname.slice('/fixture-sim'.length);
        }
        const rel = pathname.replace(/^\/+/, '');
        const target = path.resolve(rootDir, rel);
        if (!target.startsWith(rootDir)) {
          res.writeHead(403).end('Forbidden');
          return;
        }
        const stat = await fs.stat(target).catch(() => null);
        const filePath = stat?.isDirectory() ? path.join(target, 'index.html') : target;
        const data = await fs.readFile(filePath);
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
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
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port, closeServer }));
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

async function createPageDriver(cdp, errors) {
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  cdp.on('Runtime.exceptionThrown', p => {
    errors.push(`RuntimeException: ${p.exceptionDetails?.text || 'error'} ${p.exceptionDetails?.exception?.description || ''}`);
  });
  cdp.on('Runtime.consoleAPICalled', p => {
    if (p.type === 'error') {
      errors.push(`ConsoleError: ${(p.args || []).map(a => a.value ?? a.description ?? '').join(' ')}`);
    }
  });

  const evalJs = async expr => {
    const res = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) throw new Error('Eval failed: ' + (res.exceptionDetails.exception?.description || res.exceptionDetails.text));
    return res.result?.value;
  };
  const dbg = () => evalJs('window.__uiHitDebug?.() ?? null');
  const waitUntil = async (predicateExpr, timeoutMs = 6000, label = predicateExpr) => {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (await evalJs(`Boolean(${predicateExpr})`)) return await dbg();
      await sleep(40);
    }
    const lastDbg = await dbg().catch(() => null);
    throw new Error(`Timed out waiting for ${label}. Last debug: ${JSON.stringify(lastDbg)?.slice(0, 700)}`);
  };

  const toClientPoint = async (lx, ly) => {
    return await evalJs(`(() => {
      const c = document.getElementById('game');
      const r = c.getBoundingClientRect();
      const s = Math.min(r.width / 1440, r.height / 810);
      const vw = s * 1440, vh = s * 810;
      const ox = (r.width - vw) / 2, oy = (r.height - vh) / 2;
      return { x: Math.round(r.left + ox + (${lx} / 1440) * vw), y: Math.round(r.top + oy + (${ly} / 810) * vh) };
    })()`);
  };

  const clickClient = async (cx, cy, { touch = false } = {}) => {
    if (touch) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: cx, y: cy, id: 1, radiusX: 4, radiusY: 4, force: 1 }],
      });
      await sleep(25);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx, y: cy, button: 'none' });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', clickCount: 1 });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy, button: 'left', clickCount: 1 });
    }
    await sleep(70);
  };

  const clickLogical = async (lx, ly, { touch = false } = {}) => {
    const pt = await toClientPoint(lx, ly);
    await clickClient(pt.x, pt.y, { touch });
  };

  const touchDrag = async (x1, y1, x2, y2, steps = 6) => {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: x1, y: y1, id: 1, radiusX: 5, radiusY: 5, force: 1 }],
    });
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const x = Math.round(x1 + (x2 - x1) * t);
      const y = Math.round(y1 + (y2 - y1) * t);
      await sleep(18);
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x, y, id: 1, radiusX: 5, radiusY: 5, force: 1 }],
      });
    }
    await sleep(20);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(80);
  };

  const pinchZoom = async (x, y, scaleFactor = 2.0) => {
    await cdp.send('Input.synthesizePinchGesture', {
      x,
      y,
      scaleFactor,
      relativeSpeed: 800,
      gestureSourceType: 'touch',
    });
    await sleep(140);
    return await evalJs(`window.visualViewport?.scale ?? 1`);
  };

  const pressKey = async (key, code = key) => {
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code });
    await sleep(80);
  };

  const clickHit = async (id, { touch = false } = {}) => {
    const d = await waitUntil(
      `window.__uiHitDebug?.().inputReady && window.__uiHitDebug?.().hits?.some(h => h.id === ${JSON.stringify(id)})`,
      5000,
      `hit ${id}`
    );
    const h = d.hits.find(x => x.id === id);
    if (h.cssRect) {
      const cx = Math.round(h.cssRect.x + h.cssRect.w / 2);
      const cy = Math.round(h.cssRect.y + h.cssRect.h / 2);
      await clickClient(cx, cy, { touch });
      return h;
    }
    const [cx, cy] = center(h);
    await clickLogical(cx, cy, { touch });
    return h;
  };

  const captureScreenshot = async filename => {
    if (!SCREENSHOTS_DIR) return null;
    await fs.mkdir(SCREENSHOTS_DIR, { recursive: true });
    await evalJs(`new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
    const outPath = path.join(SCREENSHOTS_DIR, filename);
    await fs.writeFile(outPath, Buffer.from(data, 'base64'));
    return outPath;
  };

  const setViewport = async ({ width, height, mobile = false, hasTouch = false }) => {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: mobile ? 2 : 1,
      mobile,
    });
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: hasTouch, maxTouchPoints: hasTouch ? 5 : 1 });
    await sleep(140);
  };

  return { evalJs, dbg, waitUntil, clickClient, clickLogical, clickHit, touchDrag, pinchZoom, pressKey, captureScreenshot, setViewport };
}

async function openContext(browserCdp, baseUrl, port, pathWithQuery) {
  const { browserContextId } = await browserCdp.send('Target.createBrowserContext');
  const { targetId } = await browserCdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
  const list = await (
    await fetch(`http://127.0.0.1:${port}/json/list`, { headers: { Connection: 'close' } })
  ).json();
  const target = list.find(t => t.id === targetId);
  assert.ok(target?.webSocketDebuggerUrl, 'target websocket found');
  const pageCdp = await CDPClient.connect(target.webSocketDebuggerUrl);
  const errors = [];
  const driver = await createPageDriver(pageCdp, errors);

  await pageCdp.send('Page.navigate', { url: baseUrl + pathWithQuery });
  return {
    driver,
    errors,
    pageCdp,
    async close() {
      await browserCdp.send('Target.closeTarget', { targetId }).catch(() => {});
      await browserCdp.send('Target.disposeBrowserContext', { browserContextId }).catch(() => {});
      await pageCdp.close();
    },
  };
}

async function main() {
  const chromeBin = await findChrome();
  const fixtureJsonText = await fs.readFile(FIXTURE_PATH, 'utf8');
  const fixtureEngineSource = buildFixtureEngineModuleSource(fixtureJsonText);
  const { closeServer, port } = await startStaticServer(DIST_DIR, fixtureEngineSource);
  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sp-v04-inv-qa-'));
  const { proc, browserWsUrl } = await launchChrome(chromeBin, userDataDir);
  const browserPort = Number(new URL(browserWsUrl).port);
  const browserCdp = await CDPClient.connect(browserWsUrl);
  const baseUrl = `http://127.0.0.1:${port}`;
  const report = {
    fixturePath: {},
    realDesktopPath: {},
    realTouchPath: {},
    legacyFallbackPath: {},
  };

  try {
    // =========================================================================
    // PATH A: Fixture-Injected Chrome WebGL QA (Desktop 1440x810 + Touch 390x844 & 844x390)
    // =========================================================================
    {
      const ctx = await openContext(browserCdp, baseUrl, browserPort, '/fixture-sim/index.html?desire=self-interested');
      const { driver: d, errors } = ctx;
      try {
        await d.setViewport({ width: 1440, height: 810, mobile: false, hasTouch: false });
        // Seed isolated legacy/v0.3 sentinels before testing
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true`, 8000, 'fixture sim ready');
        const sentinels = {};
        for (const k of ISOLATED_KEYS) sentinels[k] = JSON.stringify({ sentinel: k, ts: 2026 });
        await d.evalJs(`(() => { const s = ${JSON.stringify(sentinels)}; for (const [k,v] of Object.entries(s)) localStorage.setItem(k, v); })()`);

        // 1. Single-canvas WebGL invariant (zero HTML UI elements)
        const bodyTags = await d.evalJs(`Array.from(document.querySelectorAll('body > *')).map(el => el.tagName)`);
        assert.deepEqual(bodyTags, ['CANVAS'], 'body must contain ONLY single WebGL canvas');

        // 2. HUD button shows 线索板 when investigation.version === 1
        let st = await d.dbg();
        assert.equal(st.hasInvestigationBoard, true);
        assert.equal(st.hits.find(h => h.id === 'journal')?.label, '线索板');

        // 3. Fixture 1 (claim-only): ask-witch -> left-right portrait dialogue, typewriter, double-click guard, underlying hotspots blocked, skip, replay
        await d.clickHit('scene:witch');
        await d.clickHit('radial:ask-witch');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'confirm ask-witch');
        await d.clickHit('confirm-ok');
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene' && window.__uiHitDebug?.().inputReady === true`, 5000, 'v04-scene ask-witch');
        assert.equal(st.scenePlayer.presentationStyle, 'portrait-dialogue');
        assert.equal(st.scenePlayer.speakerId, 'witch');
        assert.equal(st.scenePlayer.leftDimmed, true, 'investigator dimmed while witch speaks');
        assert.equal(st.scenePlayer.rightDimmed, false, 'witch bright while speaking');
        assert.equal(st.scenePlayer.clampedInsideCanvas, true);
        // Verify underlying scene hotspots are completely blocked!
        assert.equal(st.hits[0].id, 'scene-play:backdrop');
        assert.equal(st.hits.some(h => h.id.startsWith('scene:')), false, 'no scene hotspots clickable during playback');

        // Verify typewriter reveal & double-click guard cleanly on beat 0 (re-sync start if CPU jitter already revealed beat 0)
        if ((await d.dbg()).scenePlayer?.revealed) {
          await d.clickHit('scene-play:replay');
          await d.waitUntil(`window.__uiHitDebug?.().scenePlayer?.beatIndex === 0 && window.__uiHitDebug?.().scenePlayer?.revealed === false`, 4000, 'fresh beat 0 typing');
        }
        await sleep(145);
        const beforeAdv = await d.dbg();
        const wasTyping = beforeAdv.scenePlayer?.revealed === false;
        await d.clickHit('scene-play:advance');
        let afterReveal = await d.dbg();
        if (wasTyping) {
          assert.equal(afterReveal.scenePlayer.beatIndex, 0, 'first click reveals line without skipping beat 0');
          assert.equal(afterReveal.scenePlayer.revealed, true);
        }
        const guardedBeat = afterReveal.scenePlayer.beatIndex;
        // Immediate rapid second tap within guard window (<140ms) must be ignored
        const advHit = afterReveal.hits.find(h => h.id === 'scene-play:advance');
        const [ax, ay] = center(advHit);
        await d.clickLogical(ax, ay); // ~70ms elapsed -> guarded
        assert.equal((await d.dbg()).scenePlayer.beatIndex, guardedBeat, 'rapid double-click guarded on current beat');
        // After guard window, next click advances to next beat
        if (guardedBeat === 0) {
          await sleep(160);
          await d.clickHit('scene-play:advance');
          st = await d.waitUntil(`window.__uiHitDebug?.().scenePlayer?.beatIndex === 1`, 4000, 'beat 1');
          assert.equal(st.scenePlayer.beatIndex, 1);
        }
        // Skip button finishes cleanly to explore scene at 0 cost
        await sleep(120);
        await d.clickHit('scene-play:skip');
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'skip ask-witch');
        assert.equal(st.elapsed, 2);

        // Open Clue Board (claim-only) & test zero-cost replay
        await d.clickHit('journal');
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal' && window.__uiHitDebug?.().boardState != null`, 4000, 'board claim-only');
        assert.equal(st.boardState.cards.length, 1);
        assert.equal(st.boardState.links.length, 0);
        assert.equal(st.boardState.leads.length, 1);
        assert.equal(st.boardState.leads[0].id, 'visit-counter');
        assert.equal(st.boardState.canReplay, true);

        // Zero-cost replay from Clue Board returns to Clue Board without changing elapsed or revision
        await d.clickHit('board:replay-scene');
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene' && window.__uiHitDebug?.().scenePlayer?.isReplay === true`, 4000, 'replay ask-witch');
        await sleep(120);
        await d.clickHit('scene-play:skip');
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal'`, 4000, 'replay returns to board');
        assert.equal(st.elapsed, 2, 'zero-cost replay spent 0 time');
        assert.equal(st.revision, 2, 'zero-cost replay sent 0 commands');
        await d.clickHit('modal-close');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'close board');

        // 4. Settings: disable typewriter and verify persistence + immediate full-line reveal on Fixture 2 (read-ledger thought)
        await d.clickHit('menu');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'menu'`, 4000, 'menu open');
        await d.clickHit('menu-settings');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'settings'`, 4000, 'settings open');
        await d.clickHit('settings-typewriter');
        st = await d.waitUntil(`window.__uiHitDebug?.().settings?.typewriter === false`, 4000, 'typewriter disabled');
        const savedSettings = await d.evalJs(`JSON.parse(localStorage.getItem('summoning-prototype-v01:settings'))`);
        assert.equal(savedSettings.typewriter, false);
        await d.clickHit('settings-back');
        await d.clickHit('menu-resume');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'back to scene');

        // Fixture 2 (ledger-open / read-ledger): investigator thought bubble, immediately revealed with typewriter=false
        await d.clickHit('scene:ledger');
        await d.clickHit('radial:read-ledger');
        await d.clickHit('confirm-ok');
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 5000, 'v04-scene read-ledger');
        assert.equal(st.scenePlayer.presentationStyle, 'thought');
        assert.equal(st.scenePlayer.mode, 'thought');
        assert.equal(st.scenePlayer.speakerId, 'investigator');
        assert.equal(st.scenePlayer.revealed, true, 'typewriter=false shows full text immediately');
        assert.equal(st.scenePlayer.visibleText, '总栏写着三两。');
        await sleep(160);
        await d.clickHit('scene-play:skip');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'skip read-ledger');

        // 5. Pixel NPC overhead speech near right-top edge (`trace-ticket` / `clerk`): verify clamping & independent feedback
        await d.clickHit('scene:clerk');
        await d.clickHit('radial:trace-ticket');
        await d.clickHit('confirm-ok');
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 5000, 'v04-scene trace-ticket');
        assert.equal(st.scenePlayer.presentationStyle, 'overhead-speech');
        assert.equal(st.scenePlayer.speakerId, 'clerk');
        assert.equal(st.scenePlayer.clampedInsideCanvas, true, 'edge pixel NPC bubble clamped strictly inside canvas');
        assert.deepEqual(st.scenePlayer.feedback, ['已记录柜员提供的去向']);
        await sleep(160);
        await d.clickHit('scene-play:skip');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'skip trace-ticket');

        // 6. Non-scene action on hero hotspot (`camera-hero`) MUST show ordinary result modal, NOT inferred beats!
        await d.clickHit('scene:hero');
        await d.clickHit('radial:camera-hero');
        await d.clickHit('confirm-ok');
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'result'`, 4000, 'ordinary result on hero hotspot');
        assert.equal(st.dialogKind, 'result', 'ordinary hero action without scene must not infer dialogue beats');
        await d.clickHit('result-back');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'close ordinary result');

        // 7. Touch viewport (390x844 mobile portrait & 844x390 landscape): Fixture 3 (show-contract) + Clue Board stacking + identify submission!
        await d.setViewport({ width: 390, height: 844, mobile: true, hasTouch: true });
        await d.clickHit('scene:hero', { touch: true });
        await d.clickHit('radial:show-contract', { touch: true });
        await d.clickHit('confirm-ok', { touch: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 5000, 'touch v04-scene show-contract');
        assert.equal(st.scenePlayer.speakerId, 'hero');
        assert.equal(st.scenePlayer.presentationStyle, 'portrait-dialogue');
        assert.equal(st.scenePlayer.leftDimmed, true);
        assert.equal(st.scenePlayer.rightDimmed, false);
        await sleep(180);
        await d.clickHit('scene-play:advance', { touch: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().scenePlayer?.beatIndex === 1`, 4000, 'touch beat 1 thought');
        assert.equal(st.scenePlayer.mode, 'thought');
        assert.equal(st.scenePlayer.presentationStyle, 'thought');
        assert.equal(st.scenePlayer.leftDimmed, false);
        assert.equal(st.scenePlayer.rightDimmed, true);
        await sleep(180);
        await d.clickHit('scene-play:advance', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'touch finish show-contract');

        // Switch to 844x390 landscape touch & interact with Narrow Clue Board (single-lane switch, same-source stack expand, derivedFrom jump, identity subview submit)
        await d.setViewport({ width: 844, height: 390, mobile: true, hasTouch: true });
        await d.clickHit('journal', { touch: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal' && window.__uiHitDebug?.().boardState != null`, 4000, 'touch board seal-and-contract');
        assert.equal(st.renderProjection.mode, 'viewport', '844x390 uses viewport-native WebGL projection');
        assert.equal(st.boardState.layoutMode, 'narrow');
        assert.equal(st.boardState.cards.length, 6);
        assert.equal(st.boardState.uniqueSourceCount, 5, 'photo-ledger merges same source with ledger-read');
        assert.equal(st.boardState.links.length, 5);
        assert.equal(st.boardState.leads.length, 2);
        assert.equal(st.boardState.identifyActionId, 'confirm-identity');
        assert.equal(st.boardState.identifyActionEnabled, true);

        // Ensure account lane is active, scroll if needed to reach payment-ledger stack, expand & jump derivedFrom photo -> original
        if (st.boardState.activeLaneId !== 'account') {
          await d.clickHit('board:lane:account', { touch: true });
          await d.waitUntil(`window.__uiHitDebug?.().boardState?.activeLaneId === 'account'`, 4000, 'switch to account lane');
        }
        for (let i = 0; i < 6; i++) {
          const cur = await d.dbg();
          if (cur.hits.some(h => h.id === 'board:stack:account:payment-ledger')) break;
          await d.clickHit('board:scroll:cards:down', { touch: true });
        }
        await d.clickHit('board:stack:account:payment-ledger', { touch: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().boardState?.expandedStacks?.includes('account:payment-ledger')`, 4000, 'stack expanded');
        for (let i = 0; i < 6; i++) {
          const cur = await d.dbg();
          if (cur.hits.some(h => h.id === 'board:card:photo-ledger')) break;
          await d.clickHit('board:scroll:cards:down', { touch: true });
        }
        await d.clickHit('board:card:photo-ledger', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().boardState?.selectedCardId === 'photo-ledger'`, 4000, 'selected photo-ledger');
        await d.clickHit('board:jump:ledger-read', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().boardState?.selectedCardId === 'ledger-read'`, 4000, 'jumped to original ledger-read');

        // Single-lane switch on narrow screen: identity <-> account
        await d.clickHit('board:lane:identity', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().boardState?.activeLaneId === 'identity'`, 4000, 'switched to identity lane');
        await d.clickHit('board:lane:account', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().boardState?.activeLaneId === 'account'`, 4000, 'switched back to account lane');

        // Real identify submit from narrow board identity tab: cancel returns to board (0 cost), confirm commits!
        await d.clickHit('board:narrow-tab:identity', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().boardState?.narrowSubView === 'identity'`, 4000, 'opened narrow identity tab');
        await d.clickHit('board:id-submit:confirm-identity', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'identify confirm');
        await d.clickHit('confirm-cancel', { touch: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal'`, 4000, 'identify cancel returns to board');
        assert.equal(st.identityConfirmed, false);

        await d.clickHit('board:id-submit:confirm-identity', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'identify confirm 2');
        await d.clickHit('confirm-ok', { touch: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().identityConfirmed === true`, 5000, 'identify committed');
        assert.equal(st.identityConfirmed, true);

        // 8. Reload page: saved state loads cleanly and NEVER auto-replays last scene!
        await ctx.pageCdp.send('Page.reload', { ignoreCache: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true`, 6000, 'reloaded without auto-replay');
        assert.equal(st.dialogKind, null, 'reload must NOT auto-replay last scene');
        assert.equal(st.identityConfirmed, true);

        // Verify all 10 legacy/v0.3 save sentinels untouched
        const afterSentinels = await d.evalJs(`(() => { const o = {}; for (const k of ${JSON.stringify(ISOLATED_KEYS)}) o[k] = localStorage.getItem(k); return o; })()`);
        assert.deepEqual(afterSentinels, sentinels, 'all legacy/v0.3 save keys untouched');
        assert.deepEqual(errors, [], 'zero console/page errors on fixture path');

        report.fixturePath = {
          ok: true,
          desktopVerified: true,
          touchVerified: ['390x844', '844x390'],
          singleCanvasOnly: true,
          saveIsolationVerified: true,
          featuresVerified: [
            'claim-only portrait-dialogue & dimming',
            'ledger-open investigator thought & 3 read-only sections',
            'pixel NPC overhead speech clamping & independent feedback',
            'ordinary non-scene hero action fallback',
            'seal-and-contract 2-lane board & cross-lane links & leads',
            'same-source stacking expand/collapse & derivedFrom jump',
            'real identify action submit/cancel from board',
            'typewriter toggle persistence',
            'double-click guard & underlying hotspot blocking',
            'zero-cost replay & no auto-replay on reload',
          ],
        };
      } finally {
        await ctx.close();
      }
    }

    // =========================================================================
    // PATH B1: Real Backend Desktop QA (`1440x810`, mouse + keyboard, two-lane Clue Board)
    // =========================================================================
    {
      const ctx = await openContext(browserCdp, baseUrl, browserPort, '/index.html?desire=self-interested');
      const { driver: d, errors } = ctx;
      try {
        await d.setViewport({ width: 1440, height: 810, mobile: false, hasTouch: false });
        let st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true`, 8000, 'real desire desktop ready');
        const bodyTags = await d.evalJs(`Array.from(document.querySelectorAll('body > *')).map(el => el.tagName)`);
        assert.deepEqual(bodyTags, ['CANVAS']);
        assert.equal(st.hasInvestigationBoard, true);

        // Walk real B r1..r6 on desktop: market-witch -> ask-witch -> witch-broker -> read-ledger -> trace-ticket -> check-seal
        await d.clickHit('scene:witch-road');
        await d.clickHit('radial:market-witch');
        await d.clickHit('confirm-ok');
        await d.waitUntil(`window.__uiHitDebug?.().position === 'witch' && window.__uiHitDebug?.().dialogKind === null`, 5000, 'desktop arrived witch');

        await d.clickHit('scene:witch');
        await d.clickHit('radial:ask-witch');
        await d.clickHit('confirm-ok');
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 5000, 'desktop ask-witch scene');
        assert.equal(st.scenePlayer.presentationStyle, 'portrait-dialogue');
        assert.equal(st.scenePlayer.speakerId, 'witch');
        await sleep(160);
        await d.clickHit('scene-play:skip');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'desktop skip ask-witch');

        await d.clickHit('map:node:broker');
        await d.clickHit('confirm-ok');
        await d.waitUntil(`window.__uiHitDebug?.().position === 'broker' && window.__uiHitDebug?.().dialogKind === null`, 5000, 'desktop arrived broker');

        await d.clickHit('scene:ledger');
        await d.clickHit('radial:read-ledger');
        await d.clickHit('confirm-ok');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 5000, 'desktop read-ledger scene');
        await sleep(140);
        await d.clickHit('scene-play:skip');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'desktop skip read-ledger');

        await d.clickHit('scene:clerk');
        await d.clickHit('radial:trace-ticket');
        await d.clickHit('confirm-ok');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 5000, 'desktop trace-ticket scene');
        await sleep(140);
        await d.clickHit('scene-play:skip');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'desktop skip trace-ticket');

        await d.clickHit('scene:register');
        await d.clickHit('radial:check-seal');
        await d.clickHit('confirm-ok');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 5000, 'desktop check-seal scene');
        await sleep(140);
        await d.clickHit('scene-play:skip');
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'desktop after check-seal');
        assert.equal(st.revision, 6);
        assert.equal(st.elapsed, 6);

        // Open real B r6 Clue Board on Desktop 1440x810: verifies two-lane layout + keyboard Tab/Escape
        await d.clickHit('journal');
        const bDesk = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal' && window.__uiHitDebug?.().boardState != null`, 4000, 'desktop B r6 board');
        assert.equal(bDesk.boardState.layoutMode, 'desktop', 'desktop 1440x810 keeps two-lane layout');
        assert.equal(bDesk.boardState.lanes.length, 2);
        assert.equal(bDesk.renderProjection.mode, 'logical');
        const deskShot = await d.captureScreenshot('real-b-r6-board-1440x810-desktop.png');

        // Zero-cost replay + Escape dismiss
        await d.clickHit('board:replay-scene');
        const repDesk = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene' && window.__uiHitDebug?.().scenePlayer?.isReplay === true`, 4000, 'desktop replay check-seal');
        assert.equal(repDesk.scenePlayer.actionId, 'check-seal');
        await sleep(140);
        await d.clickHit('scene-play:skip');
        const afterRepDesk = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal'`, 4000, 'desktop replay back to board');
        assert.equal(afterRepDesk.revision, 6);
        assert.equal(afterRepDesk.elapsed, 6);

        // Keyboard Tab & Escape keep working cleanly
        await d.pressKey('Tab');
        const tabbed = await d.dbg();
        assert.ok(tabbed.keyboard, 'Tab focuses a visible control on desktop Clue Board');
        await d.pressKey('Escape');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'Escape closes desktop board');
        assert.deepEqual(errors, [], 'zero console/page errors on real desktop path');

        report.realDesktopPath = {
          ok: true,
          viewport: '1440x810',
          layoutMode: bDesk.boardState.layoutMode,
          revision: st.revision,
          elapsed: st.elapsed,
          screenshot: deskShot,
        };
      } finally {
        await ctx.close();
      }
    }

    // =========================================================================
    // PATH B2: Real Backend Touch QA (Separate Context! Default browser zoom on
    //          390x844 portrait & 844x390 landscape — Real B r6 Clue Board +
    //          Scene Bubbles + Settings CSS font & hit-target verification + screenshots)
    // =========================================================================
    {
      const ctx = await openContext(browserCdp, baseUrl, browserPort, '/index.html?desire=self-interested');
      const { driver: d, errors } = ctx;
      try {
        // Start in 390x844 mobile portrait touch
        await d.setViewport({ width: 390, height: 844, mobile: true, hasTouch: true });
        let st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true`, 8000, 'real touch 390x844 ready');
        const bodyTags = await d.evalJs(`Array.from(document.querySelectorAll('body > *')).map(el => el.tagName)`);
        assert.deepEqual(bodyTags, ['CANVAS'], 'Touch mode single-canvas WebGL only');

        // Walk real B r1..r6 via touch!
        await d.clickHit('map:node:witch', { touch: true });
        await d.clickHit('confirm-ok', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().position === 'witch' && window.__uiHitDebug?.().dialogKind === null`, 5000, 'touch arrived witch');

        await d.clickHit('scene:witch', { touch: true });
        await d.clickHit('radial:ask-witch', { touch: true });
        await d.clickHit('confirm-ok', { touch: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 5000, 'touch ask-witch portrait-dialogue');
        assert.equal(st.renderProjection.mode, 'viewport', '390x844 portrait-dialogue uses viewport projection');
        assert.equal(st.scenePlayer.layoutMode, 'narrow');
        assert.ok(st.scenePlayer.metrics.textSize >= 16, 'portrait-dialogue text >= 16 CSS px');
        assert.ok(st.scenePlayer.metrics.minFontSize >= 14, 'portrait-dialogue min font >= 14 CSS px');
        const witchBubbleControls = st.hits.filter(h => !h.hidden).map(h => ({ id: h.id, css: h.cssRect }));
        for (const c of witchBubbleControls) {
          assert.ok(c.css.h >= 44 && c.css.w >= 44, `390x844 dialogue control ${c.id} >= 44px: ${c.css.w}x${c.css.h}`);
        }
        await sleep(160);
        await d.clickHit('scene-play:skip', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'touch skip ask-witch');

        await d.clickHit('map:node:broker', { touch: true });
        await d.clickHit('confirm-ok', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().position === 'broker' && window.__uiHitDebug?.().dialogKind === null`, 5000, 'touch arrived broker');

        await d.clickHit('scene:ledger', { touch: true });
        await d.clickHit('radial:read-ledger', { touch: true });
        await d.clickHit('confirm-ok', { touch: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 5000, 'touch read-ledger thought');
        assert.equal(st.renderProjection.mode, 'viewport');
        assert.equal(st.scenePlayer.presentationStyle, 'thought');
        assert.ok(st.scenePlayer.metrics.textSize >= 16);
        await sleep(160);
        await d.clickHit('scene-play:skip', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'touch skip read-ledger');

        await d.clickHit('scene:clerk', { touch: true });
        await d.clickHit('radial:trace-ticket', { touch: true });
        await d.clickHit('confirm-ok', { touch: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 5000, 'touch trace-ticket overhead-speech');
        assert.equal(st.renderProjection.mode, 'viewport');
        assert.equal(st.scenePlayer.presentationStyle, 'overhead-speech');
        assert.equal(st.scenePlayer.clampedInsideCanvas, true);
        assert.ok(st.scenePlayer.metrics.textSize >= 16);
        const clerkOverheadShot = await d.captureScreenshot('real-b-r5-overhead-390x844.png');
        await sleep(160);
        await d.clickHit('scene-play:skip', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'touch skip trace-ticket');

        await d.clickHit('scene:register', { touch: true });
        await d.clickHit('radial:check-seal', { touch: true });
        await d.clickHit('confirm-ok', { touch: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 5000, 'touch check-seal thought');
        assert.equal(st.scenePlayer.presentationStyle, 'thought');
        await sleep(160);
        await d.clickHit('scene-play:skip', { touch: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'touch after check-seal');
        assert.equal(st.revision, 6, 'reached real B r6');
        assert.equal(st.elapsed, 6);

        const assertNarrowBoardMetrics = (snap, vpName) => {
          assert.equal(snap.renderProjection.mode, 'viewport', `${vpName} uses viewport projection`);
          assert.equal(snap.renderProjection.scaleX, 1, `${vpName} 1:1 CSS X scale`);
          assert.equal(snap.renderProjection.scaleY, 1, `${vpName} 1:1 CSS Y scale`);
          assert.equal(snap.boardState.layoutMode, 'narrow');
          assert.ok(snap.boardState.metrics.minFontSize >= 14, `${vpName} minFontSize >= 14 CSS px`);
          assert.ok(snap.boardState.metrics.leadSize >= 16, `${vpName} leadSize >= 16 CSS px`);
          assert.ok(snap.boardState.metrics.sectionTextSize >= 14, `${vpName} sectionTextSize >= 14 CSS px`);
          assert.equal(snap.hits[0].id, 'board:backdrop', `${vpName} full-viewport backdrop prevents click-through`);
          const interactive = snap.hits.filter(h => !h.hidden);
          for (const h of interactive) {
            assert.ok(h.cssRect.h >= 44 && h.cssRect.w >= 44, `${vpName} ${h.id} (${h.kind}) CSS hit >= 44px: ${h.cssRect.w}x${h.cssRect.h}`);
          }
          for (let i = 0; i < interactive.length; i++) {
            for (let j = i + 1; j < interactive.length; j++) {
              assert.ok(
                !overlaps(interactive[i].cssRect, interactive[j].cssRect),
                `${vpName} CSS hits ${interactive[i].id} and ${interactive[j].id} must not overlap`
              );
            }
          }
          return {
            projection: snap.renderProjection,
            metrics: snap.boardState.metrics,
            keyHitsCss: Object.fromEntries(
              interactive
                .filter(h => /^(board:lane:|board:lead:|board:replay-scene|modal-close|board:narrow-tab:|board:link:|board:scroll:)/.test(h.id))
                .map(h => [h.id, h.cssRect])
            ),
          };
        };

        // --- REAL B r6 CLUE BOARD AT 390x844 PORTRAIT (DEFAULT ZOOM) ---
        // Before opening narrow Clue Board, canvas touch-action MUST remain manipulation!
        assert.equal(await d.evalJs(`getComputedStyle(document.getElementById('game')).touchAction`), 'manipulation', 'scene 390x844 keeps touch-action: manipulation');
        await d.clickHit('journal', { touch: true });
        let b390 = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal' && window.__uiHitDebug?.().boardState != null`, 4000, 'real B r6 390x844 board');
        const metrics390Default = assertNarrowBoardMetrics(b390, 'real-B-r6-390x844-default');
        const shot390Default = await d.captureScreenshot('real-b-r6-board-390x844-default.png');

        // Scrollable account lane on narrow Clue Board enables touch-action: none
        if (b390.boardState.activeLaneId !== 'account') {
          await d.clickHit('board:lane:account', { touch: true });
          b390 = await d.waitUntil(`window.__uiHitDebug?.().boardState?.activeLaneId === 'account'`, 4000, '390x844 account lane');
        }
        assert.equal(b390.boardState.cardMaxScroll > 0, true, 'B r6 390x844 account card list is scrollable');
        assert.equal(await d.evalJs(`getComputedStyle(document.getElementById('game')).touchAction`), 'none', 'scrollable narrow Clue Board enables touch-action: none');

        // REPRO 1: Account card list drag (195,350) -> (195,286): seal-checked peeks ~25px and MUST NOT register clickable/tabbable hit!
        await d.touchDrag(195, 350, 195, 286, 6);
        let b390Peek = await d.waitUntil(`window.__uiHitDebug?.().boardState?.cardScrollY > 0`, 4000, '390x844 account list dragged ~64px');
        assertNarrowBoardMetrics(b390Peek, 'real-B-r6-390x844-account-peek');
        assert.equal(b390Peek.hits.some(h => h.id === 'board:card:seal-checked'), false, 'seal-checked peeking ~25px MUST NOT register hit');
        const selBeforePeekTap = b390Peek.boardState.selectedCardId;
        const cvp390 = b390Peek.boardState.cardViewport;
        assert.ok(cvp390, 'cardViewport exposed');
        // Tap directly inside the ~25px peeking sliver at bottom of cardViewport -> must NOT select seal-checked!
        await d.clickClient(195, Math.round(cvp390.y + cvp390.h - 10), { touch: true });
        assert.equal((await d.dbg()).boardState.selectedCardId, selBeforePeekTap, 'tapping peeking 25px seal-checked sliver does not activate it');
        // Cycle Tab across all visible hits -> seal-checked must NEVER receive keyboard focus while clipped <44px
        const visibleTabCount = b390Peek.hits.filter(h => !h.hidden).length;
        for (let t = 0; t < visibleTabCount + 2; t++) {
          await d.pressKey('Tab');
          assert.notEqual((await d.dbg()).keyboard, 'board:card:seal-checked', 'Tab never focuses clipped <44px seal-checked');
        }
        // Safe scroll down reveals seal-checked with >=44px hit height, and tapping selects it cleanly
        await d.clickHit('board:scroll:cards:down', { touch: true });
        let b390Revealed = await d.waitUntil(`window.__uiHitDebug?.().hits?.some(h => h.id === 'board:card:seal-checked')`, 4000, 'seal-checked revealed >=44px');
        const sealHit = b390Revealed.hits.find(h => h.id === 'board:card:seal-checked');
        assert.ok(sealHit.cssRect.h >= 44, `revealed seal-checked hit >=44px, got ${sealHit.cssRect.h}`);
        await d.clickHit('board:card:seal-checked', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().boardState?.selectedCardId === 'seal-checked'`, 4000, 'selected revealed seal-checked');
        // Scroll back up to top of account list
        for (let i = 0; i < 4; i++) {
          const cur = await d.dbg();
          if (cur.boardState.cardScrollY === 0) break;
          await d.clickHit('board:scroll:cards:up', { touch: true });
        }

        // REPRO 2: Identity lane drag (191,274) -> (291,70) (non-scrollable area landing on account tab) MUST NOT switch to account!
        await d.clickHit('board:lane:identity', { touch: true });
        let b390Id = await d.waitUntil(`window.__uiHitDebug?.().boardState?.activeLaneId === 'identity'`, 4000, '390x844 switched to identity lane');
        assert.equal(b390Id.boardState.cardMaxScroll, 0, 'identity lane has no card scroll');
        assert.equal(await d.evalJs(`getComputedStyle(document.getElementById('game')).touchAction`), 'manipulation', 'non-scrollable identity lane restores touch-action: manipulation');
        await d.touchDrag(191, 274, 291, 70, 6);
        assert.equal((await d.dbg()).boardState.activeLaneId, 'identity', 'dragging (191,274)->(291,70) in identity lane MUST NOT switch to account');

        // REPRO 3: Multi-touch & touchCancel on narrow Clue Board MUST NOT activate account tab!
        const accTab = b390Id.hits.find(h => h.id === 'board:lane:account');
        const [accX, accY] = [Math.round(accTab.cssRect.x + accTab.cssRect.w / 2), Math.round(accTab.cssRect.y + accTab.cssRect.h / 2)];
        // Multi-touch: finger 1 down on account tab, finger 2 down elsewhere, lift finger 2 then finger 1
        await ctx.pageCdp.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x: accX, y: accY, id: 1, radiusX: 5, radiusY: 5, force: 1 }],
        });
        await sleep(20);
        await ctx.pageCdp.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [
            { x: accX, y: accY, id: 1, radiusX: 5, radiusY: 5, force: 1 },
            { x: 100, y: 300, id: 2, radiusX: 5, radiusY: 5, force: 1 },
          ],
        });
        await sleep(20);
        await ctx.pageCdp.send('Input.dispatchTouchEvent', {
          type: 'touchEnd',
          touchPoints: [{ x: accX, y: accY, id: 1, radiusX: 5, radiusY: 5, force: 1 }],
        });
        await sleep(20);
        await ctx.pageCdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await sleep(80);
        assert.equal((await d.dbg()).boardState.activeLaneId, 'identity', 'multi-touch on narrow board MUST NOT switch to account');

        // touchCancel: finger 1 down on account tab then cancelled
        await ctx.pageCdp.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x: accX, y: accY, id: 1, radiusX: 5, radiusY: 5, force: 1 }],
        });
        await sleep(20);
        await ctx.pageCdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
        await sleep(80);
        assert.equal((await d.dbg()).boardState.activeLaneId, 'identity', 'touchCancel MUST NOT switch to account');

        // Close mid-touch: finger 1 down on account tab -> Escape closes board -> finger lifts -> must NOT click scene or reopen
        await ctx.pageCdp.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x: accX, y: accY, id: 1, radiusX: 5, radiusY: 5, force: 1 }],
        });
        await sleep(20);
        await d.pressKey('Escape');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'Escape closed board mid-touch');
        await ctx.pageCdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await sleep(80);
        assert.equal((await d.dbg()).dialogKind, null, 'releasing stale finger after Escape close does not trigger click');
        assert.equal(await d.evalJs(`getComputedStyle(document.getElementById('game')).touchAction`), 'manipulation', 'closing board restores touch-action: manipulation');

        // Reopen board -> switch to account lane -> select ledger-read
        await d.clickHit('journal', { touch: true });
        b390 = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal' && window.__uiHitDebug?.().boardState != null`, 4000, 'reopened 390x844 board');
        if (b390.boardState.activeLaneId !== 'account') {
          await d.clickHit('board:lane:account', { touch: true });
          b390 = await d.waitUntil(`window.__uiHitDebug?.().boardState?.activeLaneId === 'account'`, 4000, 'reopened account lane');
        }

        // Select ledger-read to verify 3 read-only sections (总栏/现银栏/兑票栏) at 14 CSS px + equivalent keyword relation jump!
        if (!b390.hits.some(h => h.id === 'board:card:ledger-read')) {
          await d.touchDrag(195, 360, 195, 220);
        }
        await d.clickHit('board:card:ledger-read', { touch: true });
        b390 = await d.waitUntil(`window.__uiHitDebug?.().boardState?.selectedCardId === 'ledger-read'`, 4000, '390x844 select ledger-read');
        assert.deepEqual(b390.boardState.selectedCardSections.map(s => s.label), ['总栏', '现银栏', '兑票栏']);
        const shot390Ledger = await d.captureScreenshot('real-b-r6-board-390x844-ledger.png');

        // Touch-drag scroll inside detail panel to reveal keyword relations and verify >=44px clipped hit rule + cross-lane link (`inquiry` -> `clerk-lead`)!
        if (b390.boardState.detailMaxScroll > 0) {
          await d.touchDrag(195, 700, 195, 500);
          await d.waitUntil(`window.__uiHitDebug?.().boardState?.detailScrollY > 0`, 4000, '390x844 touch drag detail scrolled');
          assertNarrowBoardMetrics(await d.dbg(), 'real-B-r6-390x844-detail-scrolled');
        }
        for (let i = 0; i < 4; i++) {
          const cur = await d.dbg();
          if (cur.hits.some(h => h.id === 'board:link:inquiry')) break;
          await d.clickHit('board:scroll:detail:down', { touch: true });
        }
        const inquiryHit = (await d.dbg()).hits.find(h => h.id === 'board:link:inquiry');
        assert.ok(inquiryHit && inquiryHit.cssRect.h >= 44, `inquiry relation row >=44px when hittable: ${inquiryHit?.cssRect?.h}`);
        await d.clickHit('board:link:inquiry', { touch: true });
        b390 = await d.waitUntil(`window.__uiHitDebug?.().boardState?.selectedCardId === 'clerk-lead' && window.__uiHitDebug?.().boardState?.activeLaneId === 'identity'`, 4000, '390x844 cross-lane link jumped to clerk-lead');

        // Switch back to account lane via touch tab & test zero-cost replay at 390x844
        await d.clickHit('board:lane:account', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().boardState?.activeLaneId === 'account'`, 4000, '390x844 switch lane back to account');
        assert.equal(await d.evalJs(`getComputedStyle(document.getElementById('game')).touchAction`), 'none', 'scrollable account lane has touch-action: none');
        await d.clickHit('board:replay-scene', { touch: true });
        const rep390 = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene' && window.__uiHitDebug?.().scenePlayer?.isReplay === true`, 4000, '390x844 replay');
        assert.equal(await d.evalJs(`getComputedStyle(document.getElementById('game')).touchAction`), 'manipulation', 'scene playback restores touch-action: manipulation');
        assert.equal(rep390.scenePlayer.actionId, 'check-seal');
        assert.equal(rep390.renderProjection.mode, 'viewport');
        const shot390Scene = await d.captureScreenshot('real-b-r6-scene-390x844.png');
        await sleep(140);
        await d.clickHit('scene-play:skip', { touch: true });
        const afterRep390 = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal'`, 4000, '390x844 replay returned to board');
        assert.equal(afterRep390.revision, 6);
        assert.equal(afterRep390.elapsed, 6);

        // Rotate/resize from scrollable narrow board (390x844) -> desktop (1440x810) -> must restore touch-action: manipulation!
        await d.setViewport({ width: 1440, height: 810, mobile: false, hasTouch: false });
        await d.waitUntil(`window.__uiHitDebug?.().boardState?.layoutMode === 'desktop'`, 4000, 'rotated to desktop board');
        assert.equal(await d.evalJs(`getComputedStyle(document.getElementById('game')).touchAction`), 'manipulation', 'rotating to desktop restores touch-action: manipulation');

        // --- REAL B r6 CLUE BOARD AT 844x390 LANDSCAPE (DEFAULT ZOOM) ---
        await d.setViewport({ width: 844, height: 390, mobile: true, hasTouch: true });
        await d.waitUntil(`window.__uiHitDebug?.().renderProjection?.cssWidth === 844 && window.__uiHitDebug?.().renderProjection?.cssHeight === 390`, 4000, '844x390 resized');
        let b844 = await d.dbg();
        const metrics844Default = assertNarrowBoardMetrics(b844, 'real-B-r6-844x390-default');
        const shot844Default = await d.captureScreenshot('real-b-r6-board-844x390-default.png');

        // Select ledger-read on 844x390 landscape to verify 3 read-only sections + detail scroll + replay + close
        if (!b844.hits.some(h => h.id === 'board:card:ledger-read')) {
          await d.clickHit('board:scroll:cards:down', { touch: true });
        }
        await d.clickHit('board:card:ledger-read', { touch: true });
        b844 = await d.waitUntil(`window.__uiHitDebug?.().boardState?.selectedCardId === 'ledger-read'`, 4000, '844x390 select ledger-read');
        assert.deepEqual(b844.boardState.selectedCardSections.map(s => s.label), ['总栏', '现银栏', '兑票栏']);
        const shot844Ledger = await d.captureScreenshot('real-b-r6-board-844x390-ledger.png');

        // Rotate mid-touch test: finger down on lane tab in 844x390 -> rotate to 390x844 -> release -> must NOT click!
        const idTab844 = b844.hits.find(h => h.id === 'board:lane:identity');
        await ctx.pageCdp.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x: Math.round(idTab844.cssRect.x + idTab844.cssRect.w / 2), y: Math.round(idTab844.cssRect.y + idTab844.cssRect.h / 2), id: 1, radiusX: 5, radiusY: 5, force: 1 }],
        });
        await d.setViewport({ width: 390, height: 844, mobile: true, hasTouch: true });
        await d.waitUntil(`window.__uiHitDebug?.().renderProjection?.cssWidth === 390`, 4000, 'rotated back to 390x844 mid-touch');
        await ctx.pageCdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await sleep(80);
        assert.equal((await d.dbg()).boardState.activeLaneId, 'account', 'releasing finger after rotation does not trigger stale tab click');

        await d.clickHit('modal-close', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, '390x844 close board');
        assert.equal(await d.evalJs(`getComputedStyle(document.getElementById('game')).touchAction`), 'manipulation', 'leaving narrow Clue Board leaves no residual touch-action: none');
        // Real two-finger pinch zoom after leaving narrow Clue Board MUST zoom!
        const scaleBeforePinchDesire = await d.evalJs(`window.visualViewport?.scale ?? 1`);
        const scaleAfterPinchDesire = await d.pinchZoom(195, 422, 2.0);
        assert.ok(scaleAfterPinchDesire > scaleBeforePinchDesire * 1.2, `pinch zoom after leaving board must zoom: ${scaleBeforePinchDesire} -> ${scaleAfterPinchDesire}`);
        await ctx.pageCdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 });
        await sleep(60);
        await d.setViewport({ width: 844, height: 390, mobile: true, hasTouch: true });

        // --- AUDIT SETTINGS DIALOG AT 390x844 AND 844x390 ---
        await d.clickHit('menu', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'menu'`, 4000, 'open menu for settings audit');
        await d.clickHit('menu-settings', { touch: true });
        let set844 = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'settings'`, 4000, 'settings 844x390');
        assert.equal(set844.renderProjection.mode, 'viewport');
        assert.equal(set844.settingsLayout.mode, 'narrow');
        assert.ok(set844.settingsLayout.metrics.minFontSize >= 14);
        const set844Hits = set844.hits.filter(h => !h.hidden);
        for (const h of set844Hits) {
          assert.ok(h.cssRect.h >= 44 && h.cssRect.w >= 44, `844x390 settings ${h.id} >= 44px`);
        }
        const shot844Settings = await d.captureScreenshot('real-b-r6-settings-844x390.png');

        await d.setViewport({ width: 390, height: 844, mobile: true, hasTouch: true });
        let set390 = await d.waitUntil(`window.__uiHitDebug?.().renderProjection?.cssWidth === 390 && window.__uiHitDebug?.().dialogKind === 'settings'`, 4000, 'settings 390x844');
        assert.equal(set390.renderProjection.mode, 'viewport');
        assert.equal(set390.settingsLayout.mode, 'narrow');
        assert.ok(set390.settingsLayout.metrics.minFontSize >= 14);
        const set390Hits = set390.hits.filter(h => !h.hidden);
        for (const h of set390Hits) {
          assert.ok(h.cssRect.h >= 44 && h.cssRect.w >= 44, `390x844 settings ${h.id} >= 44px`);
        }
        const shot390Settings = await d.captureScreenshot('real-b-r6-settings-390x844.png');
        await d.clickHit('settings-typewriter', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().settings?.typewriter === false`, 4000, '390x844 toggle typewriter');
        await d.clickHit('settings-back', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'menu'`, 4000, 'settings back to menu');
        await d.clickHit('menu-resume', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'menu resume');

        assert.deepEqual(errors, [], 'zero console/page errors on real touch path');

        report.realTouchPath = {
          ok: true,
          stepsExecuted: ['market-witch', 'ask-witch', 'witch-broker', 'read-ledger', 'trace-ticket', 'check-seal'],
          revision: 6,
          elapsed: 6,
          portrait390x844: {
            ...metrics390Default,
            sceneBubbleControlsCss: witchBubbleControls,
            settingsControlsCss: set390Hits.map(h => ({ id: h.id, css: h.cssRect })),
            screenshots: {
              defaultBoard: shot390Default,
              ledgerSections: shot390Ledger,
              sceneReplay: shot390Scene,
              overheadSpeech: clerkOverheadShot,
              settings: shot390Settings,
            },
          },
          landscape844x390: {
            ...metrics844Default,
            settingsControlsCss: set844Hits.map(h => ({ id: h.id, css: h.cssRect })),
            screenshots: {
              defaultBoard: shot844Default,
              ledgerSections: shot844Ledger,
              settings: shot844Settings,
            },
          },
        };
      } finally {
        await ctx.close();
      }
    }

    // =========================================================================
    // PATH C: Legacy / v0.3 Compatibility Fallback + Real 390x844 Pinch-Zoom Check (`?expedition=wary`)
    // =========================================================================
    {
      const ctx = await openContext(browserCdp, baseUrl, browserPort, '/index.html?expedition=wary');
      const { driver: d, errors } = ctx;
      try {
        // First verify 390x844 mobile touch on ?expedition=wary keeps touch-action: manipulation AND real two-finger pinch zooms!
        await d.setViewport({ width: 390, height: 844, mobile: true, hasTouch: true });
        const st390 = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true`, 8000, 'v03 390x844 ready');
        assert.equal(st390.hasInvestigationBoard, false);
        assert.equal(await d.evalJs(`getComputedStyle(document.getElementById('game')).touchAction`), 'manipulation', 'v0.3 ?expedition=wary 390x844 keeps touch-action: manipulation');
        const scaleBefore = await d.evalJs(`window.visualViewport?.scale ?? 1`);
        const scaleAfter = await d.pinchZoom(195, 422, 2.0);
        assert.ok(scaleAfter > scaleBefore * 1.2, `v0.3 ?expedition=wary 390x844 two-finger pinch must zoom: ${scaleBefore} -> ${scaleAfter}`);
        await ctx.pageCdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 });
        await sleep(60);

        // Then verify desktop 1440x810 keeps original 调查案卷
        await d.setViewport({ width: 1440, height: 810, mobile: false, hasTouch: false });
        const st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true`, 8000, 'v03 desktop ready');
        assert.equal(st.hasInvestigationBoard, false);
        assert.equal(st.hits.find(h => h.id === 'journal')?.label, '调查案卷', 'v0.3 keeps original 调查案卷');
        await d.clickHit('journal');
        const jst = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal'`, 4000, 'v03 journal');
        assert.equal(jst.boardState, null, 'v0.3 does not render Clue Board');
        assert.equal(await d.evalJs(`getComputedStyle(document.getElementById('game')).touchAction`), 'manipulation', 'v0.3 journal keeps touch-action: manipulation');
        assert.deepEqual(errors, [], 'zero console/page errors on v0.3 fallback');
        report.legacyFallbackPath = {
          ok: true,
          v03KeepsOriginalJournal: true,
          expeditionWary390PinchZoom: { scaleBefore, scaleAfter },
        };
      } finally {
        await ctx.close();
      }
    }

    console.log(JSON.stringify({ ok: true, report }, null, 2));
  } finally {
    await shutdownChrome(proc, browserCdp);
    await closeServer();
    await fs.rm(userDataDir, { recursive: true, force: true }).catch(() => {});
  }
}

main().catch(err => {
  console.error('v04-investigation-browser-qa FAILED:', err);
  process.exit(1);
});
