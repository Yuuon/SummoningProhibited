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
import {
  createV04DesireRun,
  v04DesireView,
  v04DesireDispatch,
  loadV04DesireSave,
} from '../dist/v04-desire.mjs';
import { buildV03Command } from '../dist/v03-adapter.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CHECKOUT_ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(CHECKOUT_ROOT, 'dist');
const FIXTURE_PATH = path.join(CHECKOUT_ROOT, 'test', 'fixtures', 'v04-investigation.json');
const LEGACY_S3_FIXTURE_PATH = path.join(CHECKOUT_ROOT, 'test', 'fixtures', 'desire-investigation-legacy-s3.json');
const V04_SAVE_KEY = 'summoning-prototype-v04:desire:self-interested';
const V04_HOME_KEY = V04_SAVE_KEY + ':home';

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
    hotspots = [{ id: 'hero', label: '外来者', kind: 'worker', u: 0.52, v: 0.68, mode: 'visible', actions: ['show-contract', 'camera-hero', 'confirm-identity'] }];
    actions = [
      { id: 'show-contract', type: 'interact', target: 'hero', label: '请本人展开原契', cost: 1, enabled: true, disabledReason: null, args: {} },
      { id: 'camera-hero', type: 'interact', target: 'hero', label: '核对现场备注（无短拍）', cost: 0, enabled: true, disabledReason: null, args: {} },
      { id: 'confirm-identity', type: 'identify', target: 'hero', label: '向本人确认身份', cost: 1, enabled: false, disabledReason: { code: 'twoSources', text: '须先集齐两处独立身份核验。' }, args: { suspectId: 'hero' } },
    ];
  } else {
    position = 'lodging';
    inv = STACK_BOARD;
    hotspots = [{ id: 'hero', label: '外来者', kind: 'worker', u: 0.52, v: 0.68, mode: 'visible', actions: ['camera-hero', ...(state.identityConfirmed ? [] : ['confirm-identity'])] }];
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

const PAGE_QA_HOOKS = `(() => {
  if (globalThis.__qaHooksInstalled) return;
  globalThis.__qaHooksInstalled = true;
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
  const origNow = performance.now.bind(performance);
  let paused = false;
  let virtualNow = 0;
  let offset = 0;
  performance.now = () => (paused ? virtualNow : origNow() + offset);
  globalThis.__qaClock = {
    pause() {
      if (!paused) {
        virtualNow = origNow() + offset;
        paused = true;
      }
      return virtualNow;
    },
    advance(ms) {
      if (!paused) {
        virtualNow = origNow() + offset;
        paused = true;
      }
      virtualNow += Number(ms) || 0;
      return virtualNow;
    },
    resume() {
      if (paused) {
        offset = virtualNow - origNow();
        paused = false;
      }
      return performance.now();
    },
    now() {
      return performance.now();
    },
  };
})();`;

async function createPageDriver(cdp, errors) {
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: PAGE_QA_HOOKS });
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

  const clearTextLog = () => evalJs(`(() => { window.__qaTextLog = { fill: [], measure: [] }; })()`);
  const readTextLog = async () => {
    await evalJs(`new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))))`);
    return evalJs(`(() => {
      const log = window.__qaTextLog || { fill: [], measure: [] };
      const allFill = log.fill.map(e => e.text).join(' ');
      const allMeasure = log.measure.map(e => e.text).join(' ');
      return { allFill, allMeasure, allRendered: allFill + ' ' + allMeasure };
    })()`);
  };
  const clockPause = () => evalJs(`window.__qaClock.pause()`);
  const clockAdvance = async ms => {
    await evalJs(`window.__qaClock.advance(${Number(ms)})`);
    await evalJs(`new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`);
  };
  const clockResume = () => evalJs(`window.__qaClock.resume()`);

  return {
    evalJs,
    dbg,
    waitUntil,
    clickClient,
    clickLogical,
    clickHit,
    touchDrag,
    pinchZoom,
    pressKey,
    captureScreenshot,
    setViewport,
    clearTextLog,
    readTextLog,
    clockPause,
    clockAdvance,
    clockResume,
  };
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

        // Verify real typewriter progression, tap guard (<140ms), click-to-reveal without skipping,
        // and immediate double-click guard deterministically using controllable browser clock!
        await d.clockPause();
        try {
          await d.clickHit('scene-play:replay');
          st = await d.waitUntil(
            `window.__uiHitDebug?.().scenePlayer?.beatIndex === 0 && window.__uiHitDebug?.().scenePlayer?.revealed === false`,
            4000,
            'deterministic beat 0 start'
          );
          assert.equal(st.scenePlayer.visibleText.length, 1, 'beat 0 starts at 1 char under real typewriter');

          // +80ms (<140ms guard, ~3 chars revealed): real typewriter advances chars, premature tap is guarded!
          await d.clockAdvance(80);
          st = await d.dbg();
          assert.equal(st.scenePlayer.beatIndex, 0);
          assert.equal(st.scenePlayer.revealed, false);
          assert.ok(
            st.scenePlayer.visibleText.length > 1 && st.scenePlayer.visibleText.length < st.scenePlayer.fullText.length,
            `typewriter progressed mid-line: "${st.scenePlayer.visibleText}" / "${st.scenePlayer.fullText}"`
          );
          await d.clickHit('scene-play:advance');
          st = await d.dbg();
          assert.equal(st.scenePlayer.beatIndex, 0, 'tap within <140ms guard does not skip');
          assert.equal(st.scenePlayer.revealed, false, 'tap within <140ms guard does not prematurely reveal');

          // +70ms (total +150ms > 140ms guard, ~6 chars < 9): first valid click completes line WITHOUT skipping beat 0!
          await d.clockAdvance(70);
          st = await d.dbg();
          assert.equal(st.scenePlayer.revealed, false, 'still typing at +150ms before click');
          await d.clickHit('scene-play:advance');
          const afterReveal = await d.waitUntil(
            `window.__uiHitDebug?.().scenePlayer?.beatIndex === 0 && window.__uiHitDebug?.().scenePlayer?.revealed === true`,
            4000,
            'first click reveals full beat 0'
          );
          assert.equal(afterReveal.scenePlayer.beatIndex, 0, 'first click reveals line without skipping beat 0');
          assert.equal(afterReveal.scenePlayer.visibleText, afterReveal.scenePlayer.fullText);

          // Immediate second click at +150ms (0ms after reveal, <140ms guard) MUST be guarded!
          const advHit = afterReveal.hits.find(h => h.id === 'scene-play:advance');
          const [ax, ay] = center(advHit);
          await d.clickLogical(ax, ay);
          assert.equal((await d.dbg()).scenePlayer.beatIndex, 0, 'rapid double-click guarded on beat 0');

          // +150ms (total +300ms > 140ms guard): next click cleanly advances to beat 1 (fresh typing)!
          await d.clockAdvance(150);
          await d.clickHit('scene-play:advance');
          st = await d.waitUntil(`window.__uiHitDebug?.().scenePlayer?.beatIndex === 1`, 4000, 'beat 1');
          assert.equal(st.scenePlayer.beatIndex, 1);
          assert.equal(st.scenePlayer.revealed, false, 'beat 1 begins typing cleanly');

          // Advance past skip guard (+100ms) and skip cleanly to explore scene at 0 cost
          await d.clockAdvance(100);
          await d.clickHit('scene-play:skip');
          st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'skip ask-witch');
          assert.equal(st.elapsed, 2);
        } finally {
          await d.clockResume();
        }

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

        // Real identify submit from narrow board identity tab: requires selecting person first, cancel returns to board (0 cost), confirm commits!
        await d.clickHit('board:narrow-tab:identity', { touch: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().boardState?.narrowSubView === 'identity'`, 4000, 'opened narrow identity tab');
        assert.equal(st.boardState.canSubmitIdentify, false, 'submit disabled until person selected in board');
        assert.equal(st.hits.some(h => h.id === 'board:id-submit:confirm-identity'), false, 'submit hit absent before selecting person');
        await d.clickHit('board:id-select:confirm-identity', { touch: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().boardState?.canSubmitIdentify === true`, 4000, 'selected person in narrow board');
        assert.equal(st.elapsed, 9, 'selecting person locally spends 0 time');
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
        assert.ok(st.scenePlayer.bubbleCssRect && st.scenePlayer.tailCss, '390x844 clerk overhead exposes bubbleCssRect & tailCss');
        {
          const bRect = st.scenePlayer.bubbleCssRect;
          const fbRect = st.scenePlayer.feedbackCssRect;
          const clerkSpot = (st.playbackBackdrop?.worldHotspots ?? []).find(h => h.id === 'clerk');
          assert.ok(clerkSpot?.cssBodyRect, '390x844 clerk hotspot rendered in playbackBackdrop');
          assert.equal(overlaps(bRect, clerkSpot.cssBodyRect), false, '390x844 clerk bubble must not overlap clerk body');
          if (clerkSpot.cssChipRect) {
            assert.equal(overlaps(bRect, clerkSpot.cssChipRect), false, '390x844 clerk bubble must not overlap clerk nameplate');
          }
          if (fbRect) {
            assert.equal(overlaps(fbRect, clerkSpot.cssBodyRect), false, '390x844 clerk feedback must not overlap clerk body');
            assert.equal(overlaps(bRect, fbRect), false, '390x844 clerk feedback disjoint from bubble');
          }
          const t = st.scenePlayer.tailCss;
          const tipInBubble = t.tipX >= bRect.x && t.tipX <= bRect.x + bRect.w && t.tipY >= bRect.y && t.tipY <= bRect.y + bRect.h;
          assert.equal(tipInBubble, false, '390x844 clerk tail tip must stay outside bubble');
        }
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

    // =========================================================================
    // PATH D: Real S2 End-to-End Acceptance in Chrome WebGL
    //   D1 (Desktop 1440x810): Dual-entry opening + Clinic-first reverse order +
    //       half-tag & remote submit gates + Board select person & confirm +
    //       settle-one preview/cancel + full 8-beat playback + report + active
    //       rewatch + reload + reopen (zero extra writes/time/transaction)
    //   D2 (Touch 390x844 & 844x390): Forward wrist-first order + narrow board
    //       target select (>=44px) & confirm + escort beats + two-tier preview/cancel
    //       + settle-two 7-beat narrow playback + report + touch rewatch + reload
    //   D3 (Real Late Synthetic Save elapsed=39, Desktop & Touch): Normal UI
    //       confirm of settle-two & settle-one -> direct failed report (NEVER plays
    //       or rewatches success transaction, reload stays failed)
    //   D4 (Legacy S3 Archive): pre-v2 complete & expired open read-only with no rewatch
    // =========================================================================
    const buildLateMarketSave = () => {
      let s = createV04DesireRun(0, 'self-interested');
      const runStep = id => {
        const raw = v04DesireView(s);
        const act = raw.actions.find(a => a.id === id);
        assert.ok(act && act.enabled, `late save builder step ${id} enabled`);
        const res = v04DesireDispatch(s, buildV03Command(raw, act));
        assert.equal(res.ok, true, `late save builder step ${id} ok`);
        s = res.state;
      };
      for (const id of [
        'market-broker', 'read-ledger', 'check-seal', 'ask-clerk', 'broker-lodging',
        'show-contract', 'compare-archive', 'read-wrist', 'lodging-clinic', 'check-clinic',
        'clinic-lodging', 'confirm-identity', 'lodging-broker', 'verify-receipt',
        'broker-lodging', 'agree-price',
      ]) runStep(id);
      while (s.elapsed < 36) runStep('show-contract');
      for (const id of ['lodging-clinic', 'clinic-market', 'invite-parties']) runStep(id);
      assert.equal(s.elapsed, 39, 'late synthetic save reaches exact elapsed 39');
      assert.equal(s.position, 'market');
      assert.equal(s.phase, 'explore');
      const verified = loadV04DesireSave(JSON.stringify(s), 'self-interested');
      assert.deepEqual(verified, s, 'late synthetic save passes real loadV04DesireSave verification');
      return s;
    };

    const SETTLEMENT_LEAK_TOKENS = [
      '当场称付与交契',
      '勇者展开原契 →',
      '公秤员见证本次称付',
      '收足后亲手交契',
      '自愿送返',
      '双方约定余款就此了结',
      '原先实收一两',
      '本次另收',
      '合计现银',
      '旧账短付二两',
      '仍拒认召唤责任',
      '结案评分明细',
    ];

    const assertNoSettlementLeakOnCanvas = async (d, label) => {
      await d.clearTextLog();
      const textLog = await d.readTextLog();
      const cur = await d.dbg();
      assert.equal(cur.dialogKind, 'v04-scene', `${label}: must be in v04-scene`);
      assert.equal(cur.playbackBackdrop?.notice, null, `${label}: bottom HUD notice suppressed during playback`);
      assert.equal(cur.playbackBackdrop?.hasReport, false, `${label}: report masked in backdrop`);
      assert.equal(cur.playbackBackdrop?.hasSettlement, false, `${label}: settlement masked in backdrop`);
      const spots = cur.playbackBackdrop?.worldHotspots ?? [];
      assert.ok(spots.some(h => h.id === 'scale'), `${label}: public scale visible on canvas`);
      assert.ok(spots.some(h => h.id === 'weigher'), `${label}: weigher visible on canvas`);
      for (const token of SETTLEMENT_LEAK_TOKENS) {
        assert.equal(
          textLog.allRendered.includes(token),
          false,
          `${label}: rendered WebGL canvas MUST NOT leak "${token}"`
        );
      }
      assert.ok(textLog.allRendered.includes('集市街口'), `${label}: neutral market location drawn on canvas`);
      assert.ok(textLog.allRendered.includes('公秤员'), `${label}: weigher label drawn on canvas`);
      return { cur, textLog };
    };

    const pointInsideRect = (px, py, rc) =>
      !!rc && px >= rc.x && px <= rc.x + rc.w && py >= rc.y && py <= rc.y + rc.h;

    const assertOverheadStageClearance = (cur, label, { expectedSpeaker = 'weigher', requireScale = true, narrow = false } = {}) => {
      assert.equal(cur.dialogKind, 'v04-scene', `${label}: expected v04-scene`);
      assert.equal(cur.scenePlayer.presentationStyle, 'overhead-speech', `${label}: expected overhead-speech`);
      assert.equal(cur.scenePlayer.clampedInsideCanvas, true, `${label}: clampedInsideCanvas`);
      assert.equal(cur.scenePlayer.anchor?.hotspotId, expectedSpeaker, `${label}: anchors to ${expectedSpeaker}`);

      const bubble = cur.scenePlayer.bubbleCssRect;
      const fb = cur.scenePlayer.feedbackCssRect ?? null;
      const tail = cur.scenePlayer.tailCss;
      assert.ok(bubble, `${label}: bubbleCssRect present`);
      assert.ok(tail, `${label}: tailCss present`);
      assert.equal(
        pointInsideRect(tail.tipX, tail.tipY, bubble),
        false,
        `${label}: tail tip (${tail.tipX},${tail.tipY}) MUST NOT fall inside bubble ${JSON.stringify(bubble)}`
      );
      if (fb) {
        assert.equal(overlaps(bubble, fb), false, `${label}: feedback disjoint from bubble`);
        assert.equal(pointInsideRect(tail.tipX, tail.tipY, fb), false, `${label}: tail tip outside feedback`);
      }

      const spots = cur.playbackBackdrop?.worldHotspots ?? [];
      const speakerSpot = spots.find(h => h.id === expectedSpeaker);
      assert.ok(speakerSpot?.cssBodyRect, `${label}: speaker ${expectedSpeaker} rendered body rect`);
      assert.equal(
        overlaps(bubble, speakerSpot.cssBodyRect),
        false,
        `${label}: bubble ${JSON.stringify(bubble)} MUST NOT overlap ${expectedSpeaker} body ${JSON.stringify(speakerSpot.cssBodyRect)}`
      );
      if (speakerSpot.cssChipRect) {
        assert.equal(
          overlaps(bubble, speakerSpot.cssChipRect),
          false,
          `${label}: bubble ${JSON.stringify(bubble)} MUST NOT overlap ${expectedSpeaker} nameplate ${JSON.stringify(speakerSpot.cssChipRect)}`
        );
      }
      if (fb) {
        assert.equal(overlaps(fb, speakerSpot.cssBodyRect), false, `${label}: feedback must not overlap speaker body`);
        if (speakerSpot.cssChipRect) {
          assert.equal(overlaps(fb, speakerSpot.cssChipRect), false, `${label}: feedback must not overlap speaker nameplate`);
        }
      }

      let scaleSpot = null;
      if (requireScale) {
        scaleSpot = spots.find(h => h.id === 'scale');
        assert.ok(scaleSpot?.cssBodyRect, `${label}: public scale rendered body rect`);
        assert.equal(
          overlaps(bubble, scaleSpot.cssBodyRect),
          false,
          `${label}: bubble ${JSON.stringify(bubble)} MUST NOT overlap scale body ${JSON.stringify(scaleSpot.cssBodyRect)}`
        );
        if (scaleSpot.cssChipRect) {
          assert.equal(
            overlaps(bubble, scaleSpot.cssChipRect),
            false,
            `${label}: bubble ${JSON.stringify(bubble)} MUST NOT overlap scale nameplate ${JSON.stringify(scaleSpot.cssChipRect)}`
          );
        }
        if (fb) {
          assert.equal(overlaps(fb, scaleSpot.cssBodyRect), false, `${label}: feedback must not overlap scale body`);
          if (scaleSpot.cssChipRect) {
            assert.equal(overlaps(fb, scaleSpot.cssChipRect), false, `${label}: feedback must not overlap scale nameplate`);
          }
        }
      }

      const prot = cur.scenePlayer.anchor?.protectedBounds ?? null;
      if (prot) {
        // In narrow viewport mode, anchor.protectedBounds is already CSS px; in desktop 1440x810 logical == CSS 1:1.
        assert.equal(
          overlaps(bubble, prot),
          false,
          `${label}: bubble ${JSON.stringify(bubble)} MUST NOT overlap joint protectedBounds ${JSON.stringify(prot)}`
        );
      }

      if (narrow) {
        assert.equal(cur.scenePlayer.layoutMode, 'narrow', `${label}: narrow layoutMode`);
        assert.ok(cur.scenePlayer.metrics?.textSize >= 16, `${label}: textSize >= 16 CSS px`);
        assert.ok(cur.scenePlayer.metrics?.minFontSize >= 14, `${label}: minFontSize >= 14 CSS px`);
        const interactive = cur.hits.filter(h => !h.hidden);
        assert.equal(interactive.length, 3, `${label}: 3 narrow scene controls`);
        for (const h of interactive) {
          assert.ok(h.cssRect.w >= 44 && h.cssRect.h >= 44, `${label}: control ${h.id} >= 44x44, got ${h.cssRect.w}x${h.cssRect.h}`);
        }
        for (let i = 0; i < interactive.length; i++) {
          for (let j = i + 1; j < interactive.length; j++) {
            assert.equal(overlaps(interactive[i].cssRect, interactive[j].cssRect), false, `${label}: controls disjoint`);
          }
        }
      }

      return {
        viewport: `${cur.renderProjection.cssWidth}x${cur.renderProjection.cssHeight}`,
        beatIndex: cur.scenePlayer.beatIndex,
        text: cur.scenePlayer.fullText,
        bubbleCssRect: bubble,
        tailCss: tail,
        speakerBodyCss: speakerSpot.cssBodyRect,
        speakerChipCss: speakerSpot.cssChipRect,
        scaleBodyCss: scaleSpot?.cssBodyRect ?? null,
        scaleChipCss: scaleSpot?.cssChipRect ?? null,
        protectedBounds: prot,
      };
    };

    const advanceAllBeats = async (d, { touch = false, onBeat = null } = {}) => {
      const seen = [];
      let cur = await d.dbg();
      assert.equal(cur.dialogKind, 'v04-scene', 'expected v04-scene active');
      const total = cur.scenePlayer.beatCount;
      for (let i = 0; i < total; i++) {
        cur = await d.waitUntil(
          `window.__uiHitDebug?.().dialogKind === 'v04-scene' && window.__uiHitDebug?.().scenePlayer?.beatIndex === ${i}`,
          4000,
          `scene beat ${i}`
        );
        if (onBeat) await onBeat(i, cur);
        seen.push({
          index: cur.scenePlayer.beatIndex,
          mode: cur.scenePlayer.mode,
          speakerId: cur.scenePlayer.speakerId,
          speakerLabel: cur.scenePlayer.speakerLabel,
          counterpartId: cur.scenePlayer.counterpartId,
          style: cur.scenePlayer.presentationStyle,
          anchor: cur.scenePlayer.anchor ?? null,
          tail: cur.scenePlayer.tail ?? null,
          text: cur.scenePlayer.fullText,
        });
        for (let attempt = 0; attempt < 3; attempt++) {
          await sleep(165);
          const beforeClick = await d.dbg();
          if (beforeClick.dialogKind !== 'v04-scene' || beforeClick.scenePlayer?.beatIndex !== i) break;
          await d.clickHit('scene-play:advance', { touch });
          const afterClick = await d.dbg();
          if (afterClick.dialogKind !== 'v04-scene' || afterClick.scenePlayer?.beatIndex !== i) break;
        }
      }
      return seen;
    };

    const doRealAction = async (d, hotspotId, actionId, { touch = false, skip = true } = {}) => {
      await d.clickHit(`scene:${hotspotId}`, { touch });
      await d.waitUntil(`window.__uiHitDebug?.().radialTarget === ${JSON.stringify(hotspotId)}`, 4000, `radial ${hotspotId}`);
      await d.clickHit(`radial:${actionId}`, { touch });
      await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, `confirm ${actionId}`);
      await d.clickHit('confirm-ok', { touch });
      const out = await d.waitUntil(
        `window.__uiHitDebug?.().dialogKind === 'v04-scene' || window.__uiHitDebug?.().dialogKind === 'result'`,
        5000,
        `after ${actionId}`
      );
      if (out.dialogKind === 'v04-scene' && skip) {
        await sleep(140);
        await d.clickHit('scene-play:skip', { touch });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, `closed scene ${actionId}`);
      } else if (out.dialogKind === 'result' && skip) {
        await d.clickHit('result-back', { touch });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, `closed result ${actionId}`);
      }
      return out;
    };

    const travelRealMap = async (d, nodeId, { touch = false } = {}) => {
      await d.clickHit(`map:node:${nodeId}`, { touch });
      await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, `confirm travel ${nodeId}`);
      await d.clickHit('confirm-ok', { touch });
      const out = await d.waitUntil(
        `window.__uiHitDebug?.().position === ${JSON.stringify(nodeId)} && (window.__uiHitDebug?.().dialogKind === null || window.__uiHitDebug?.().dialogKind === 'v04-scene')`,
        5000,
        `arrived ${nodeId}`
      );
      if (out.dialogKind === 'v04-scene') {
        await sleep(140);
        await d.clickHit('scene-play:skip', { touch });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, `closed travel scene ${nodeId}`);
      }
      return out;
    };

    // --- D1: Desktop (1440x810) Clinic-First Reverse Order + Board Target Selection + settle-one 8-beat + Rewatch + Reload + Reopen ---
    {
      const ctx = await openContext(browserCdp, baseUrl, browserPort, '/index.html?desire=self-interested');
      const { driver: d, errors } = ctx;
      try {
        await d.setViewport({ width: 1440, height: 810, mobile: false, hasTouch: false });
        let st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true`, 8000, 'D1 ready');

        // Dual-entry neutral opening & 1h exits
        assert.match(st.areaDescription, /中介所柜员.*兑票.*魔女.*签名/);
        assert.deepEqual(st.minimapNodes.map(n => n.id), ['market', 'broker', 'witch']);
        assert.equal(st.minimapNodes.find(n => n.id === 'broker').travelCost, 1);
        assert.equal(st.minimapNodes.find(n => n.id === 'witch').travelCost, 1);

        // Broker -> ask-clerk: clinic MUST NOT appear before visiting lodging
        await travelRealMap(d, 'broker');
        await doRealAction(d, 'clerk', 'ask-clerk');
        st = await d.dbg();
        assert.equal(st.minimapNodes.some(n => n.id === 'clinic'), false, 'clinic hidden before visiting lodging');
        assert.equal(st.minimapNodes.some(n => n.id === 'lodging'), true);

        // Visit lodging -> clinic NOW appears on minimap (cost 1)
        await travelRealMap(d, 'lodging');
        st = await d.dbg();
        const clinicMm = st.minimapNodes.find(n => n.id === 'clinic');
        assert.ok(clinicMm && clinicMm.canTravel && clinicMm.travelCost === 1, 'visiting lodging reveals clinic on minimap');

        // Reverse order: lodging -> clinic (no evidence) -> inspect-clinic-record (medic overhead + thought)
        await travelRealMap(d, 'clinic');
        const beforeClinicRec = await d.dbg();
        assert.equal(beforeClinicRec.evidenceSummary.totalCount, 1, 'arriving at clinic grants no evidence');
        await doRealAction(d, 'medic', 'inspect-clinic-record', { skip: false });
        const clinicBeats = await advanceAllBeats(d);
        assert.equal(clinicBeats.length, 2);
        assert.equal(clinicBeats[0].speakerId, 'medic');
        assert.equal(clinicBeats[0].speakerLabel, '值班人');
        assert.equal(clinicBeats[0].style, 'overhead-speech');
        assert.equal(clinicBeats[1].mode, 'thought');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'D1 after inspect-clinic-record');

        // Away from hero (at clinic): Clue Board shows find-wrist lead & NO target/submit controls
        await d.clickHit('journal');
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal' && window.__uiHitDebug?.().boardState != null`, 4000, 'D1 clinic board');
        assert.deepEqual(st.boardState.verifiedSources, [], 'clinic-record alone grants 0 identity sources');
        assert.equal(st.boardState.leads.find(l => l.lane === 'identity')?.id, 'find-wrist');
        assert.deepEqual(st.boardState.identifyTargetIds, [], 'cannot select/submit identity away from hero');
        assert.equal(st.hits.some(h => h.id.startsWith('board:id-submit:')), false);
        await d.clickHit('modal-close');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'D1 close clinic board');

        // Back to lodging: compare-archive -> half-tag still blocks submission in Clue Board!
        await travelRealMap(d, 'lodging');
        await doRealAction(d, 'hero', 'compare-archive');
        await d.clickHit('journal');
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal' && window.__uiHitDebug?.().boardState != null`, 4000, 'D1 half-tag board');
        assert.deepEqual(st.boardState.verifiedSources, ['missing-archive']);
        assert.equal(st.boardState.identifyActionEnabled, false, 'half-tag cannot submit identity');
        await d.clickHit('board:id-select:confirm-identity');
        st = await d.waitUntil(`window.__uiHitDebug?.().boardState?.selectedIdentifyId === 'confirm-identity'`, 4000, 'D1 select disabled target');
        assert.equal(st.boardState.canSubmitIdentify, false);
        assert.equal(st.hits.some(h => h.id === 'board:id-submit:confirm-identity'), false, 'half-tag submit remains disabled');
        await d.clickHit('modal-close');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'D1 close half-tag board');

        // read-wrist at lodging (replacement beats!) merges clinic-record + wrist-tag + clinic-match
        await doRealAction(d, 'hero', 'read-wrist', { skip: false });
        const wristBeats = await advanceAllBeats(d);
        assert.equal(wristBeats.length, 2);
        assert.equal(wristBeats[0].speakerId, 'hero');
        assert.equal(wristBeats[0].speakerLabel, '外来者');
        assert.ok(wristBeats[0].text.includes('另一联在我腕上'));
        assert.ok(wristBeats[1].text.includes('簿联对上了'));
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'D1 after reverse read-wrist');

        // Clue Board: 3 clinic cards stacked under clinic-rescue, submit-identity lead, select person -> cancel -> confirm!
        await d.clickHit('journal');
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal' && window.__uiHitDebug?.().boardState != null`, 4000, 'D1 ready board');
        assert.deepEqual(st.boardState.verifiedSources, ['missing-archive', 'clinic-rescue']);
        assert.equal(st.boardState.leads.find(l => l.lane === 'identity')?.id, 'submit-identity');
        const clinicCards = st.boardState.cards.filter(c => c.stackId === 'clinic-rescue');
        assert.deepEqual(clinicCards.map(c => c.id), ['clinic-record', 'wrist-tag', 'clinic-match'], 'all 3 clinic cards share clinic-rescue stack');
        assert.ok(st.hits.some(h => h.id === 'board:stack:identity:clinic-rescue'), 'same-source clinic stack button rendered');
        // Expand clinic stack and verify links
        await d.clickHit('board:stack:identity:clinic-rescue');
        st = await d.waitUntil(`window.__uiHitDebug?.().boardState?.expandedStacks?.includes('identity:clinic-rescue')`, 4000, 'D1 expanded clinic stack');
        assert.ok(st.boardState.links.some(lk => lk.id === 'clinic-first'));
        assert.ok(st.boardState.links.some(lk => lk.id === 'two-proofs'));
        // Must select person locally first (0 cost)
        assert.equal(st.boardState.canSubmitIdentify, false);
        assert.equal(st.hits.some(h => h.id === 'board:id-submit:confirm-identity'), false);
        const preSelElapsed = st.elapsed;
        const preSelRev = st.revision;
        await d.clickHit('board:id-select:confirm-identity');
        st = await d.waitUntil(`window.__uiHitDebug?.().boardState?.canSubmitIdentify === true`, 4000, 'D1 selected person');
        assert.equal(st.elapsed, preSelElapsed, 'selecting person in board spends 0 time');
        assert.equal(st.revision, preSelRev, 'selecting person in board sends 0 commands');
        // Submit -> cancel returns to board at 0 cost
        await d.clickHit('board:id-submit:confirm-identity');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'D1 confirm identify cancel');
        await d.clickHit('confirm-cancel');
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal'`, 4000, 'D1 cancel returns to board');
        assert.equal(st.elapsed, preSelElapsed);
        assert.equal(st.identityConfirmed, false);
        // Submit -> confirm commits real identify command & plays 3 beats (pre-confirmation 外来者)
        await d.clickHit('board:id-submit:confirm-identity');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'D1 confirm identify ok');
        await d.clickHit('confirm-ok');
        const idBeats = await advanceAllBeats(d);
        assert.equal(idBeats.length, 3);
        assert.equal(idBeats[2].speakerId, 'hero');
        assert.equal(idBeats[2].speakerLabel, '外来者', 'confirm-identity beat uses pre-confirmation label');
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'D1 after confirm-identity');
        assert.equal(st.identityConfirmed, true);
        assert.deepEqual(st.verifiedSources, ['missing-archive', 'clinic-rescue']);
        // Verify identity leads collapsed after confirmation
        await d.clickHit('journal');
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal' && window.__uiHitDebug?.().boardState != null`, 4000, 'D1 confirmed board');
        assert.equal(st.boardState.leads.filter(l => l.lane === 'identity').length, 0, 'all identity leads collapsed after confirmation');
        assert.deepEqual(st.boardState.verifiedSources, ['missing-archive', 'clinic-rescue']);
        await d.clickHit('modal-close');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'D1 close confirmed board');

        // Contract -> market -> invite-parties (hero -> witch portrait switch!) -> settle-one preview/cancel -> full 8-beat -> report -> rewatch -> reload -> reopen
        await doRealAction(d, 'contract', 'show-contract');
        await travelRealMap(d, 'clinic');
        await travelRealMap(d, 'market');
        await doRealAction(d, 'scale', 'invite-parties', { skip: false });
        const invBeats = await advanceAllBeats(d);
        assert.deepEqual(invBeats.map(b => [b.speakerId, b.speakerLabel, b.counterpartId]), [
          ['hero', '勇者', 'hero'],
          ['witch', '魔女', 'witch'],
        ]);
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'D1 after invite-parties');

        // Preview settle-one & cancel (0 cost, no transaction)
        const preSettleDbg = await d.dbg();
        await d.clickHit('scene:scale');
        await d.waitUntil(`window.__uiHitDebug?.().radialTarget === 'scale'`, 4000, 'D1 scale radial');
        await d.clickHit('radial:settle-one');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'D1 settle-one preview');
        await d.clickHit('confirm-cancel');
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'D1 settle-one cancelled');
        assert.equal(st.elapsed, preSettleDbg.elapsed, 'cancelling settle-one spends 0 time');
        assert.equal(JSON.parse(await d.evalJs(`localStorage.getItem(${JSON.stringify(V04_SAVE_KEY)})`)).silverReceived, 0);

        // Confirm settle-one -> plays 8 beats BEFORE report (capturing actual canvas text & scale/weigher anchors!) -> advances to already-written report -> rewatch/reload/reopen 0 writes!
        await d.clickHit('radial:settle-one');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'D1 settle-one confirm');
        await d.clickHit('confirm-ok');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 5000, 'D1 settle-one plays scene first');
        const savedAfterSettleOne = await d.evalJs(`localStorage.getItem(${JSON.stringify(V04_SAVE_KEY)})`);
        assert.equal(JSON.parse(savedAfterSettleOne).silverReceived, 1);

        const s1DesktopOverheadRects = [];
        const s1Beats = await advanceAllBeats(d, {
          onBeat: async (idx, curBeat) => {
            if (idx === 0) {
              await assertNoSettlementLeakOnCanvas(d, 'D1-settle-one-initial-beat0');
            } else if (idx === 1 || idx === 4) {
              s1DesktopOverheadRects.push(
                assertOverheadStageClearance(curBeat, `D1-settle-one-desktop-initial-beat${idx}`, {
                  expectedSpeaker: 'weigher',
                  requireScale: true,
                  narrow: false,
                })
              );
            }
          },
        });
        assert.equal(s1Beats.length, 8);
        assert.deepEqual(
          s1Beats.map(b => [b.speakerId, b.style, b.counterpartId]),
          [
            ['hero', 'portrait-dialogue', 'hero'],
            ['weigher', 'overhead-speech', 'hero'],
            ['witch', 'portrait-dialogue', 'witch'],
            ['hero', 'portrait-dialogue', 'hero'],
            ['weigher', 'overhead-speech', 'hero'],
            ['hero', 'portrait-dialogue', 'hero'],
            ['hero', 'portrait-dialogue', 'hero'],
            ['hero', 'portrait-dialogue', 'hero'],
          ]
        );
        assert.ok(s1Beats[0].text.includes('原契'));
        assert.ok(s1Beats[4].text.includes('现银一两'));
        assert.ok(s1Beats[5].text.includes('收好'));
        assert.ok(s1Beats[6].text.includes('契给你'));
        assert.ok(s1Beats[7].text.includes('跟你回去'));

        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'complete'`, 5000, 'D1 settle-one report revealed');
        await d.clearTextLog();
        const s1ReportCanvasText = await d.readTextLog();
        assert.ok(s1ReportCanvasText.allRendered.includes('结案评分明细'), 'report modal renders after playback');
        assert.equal(st.elapsed, 15);
        assert.equal(st.settlementColumns.find(c => c.id === 'totalScore').valueText, '70');
        assert.equal(st.canReplaySettlement, true);
        assert.equal(await d.evalJs(`localStorage.getItem(${JSON.stringify(V04_SAVE_KEY)})`), savedAfterSettleOne, 'playing settle-one beats causes 0 extra writes');

        // Reload & fresh reopen -> directly shows report (NO auto-replay), 0 writes; then test post-reload terminal active rewatch canvas masking + anchors!
        await ctx.pageCdp.send('Page.reload', { ignoreCache: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'complete' && window.__uiHitDebug?.().inputReady === true`, 6000, 'D1 reload settled report');
        assert.equal(st.canReplaySettlement, true);
        assert.equal(await d.evalJs(`localStorage.getItem(${JSON.stringify(V04_SAVE_KEY)})`), savedAfterSettleOne, 'reload causes 0 writes');

        // Post-reload active rewatch from report (priorBackdrop is null -> generic neutral public-scale backdrop!)
        await d.clickHit('v04:settlement-replay');
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene' && window.__uiHitDebug?.().scenePlayer?.isReplay === true`, 4000, 'D1 post-reload settle-one rewatch');
        assert.equal(st.scenePlayer.beatCount, 8);
        await assertNoSettlementLeakOnCanvas(d, 'D1-settle-one-post-reload-rewatch-beat0');
        // Advance to beat 1 (weigher) during post-reload rewatch and verify weigher anchor + tail!
        await sleep(260);
        await d.clickHit('scene-play:advance');
        let rewBeat1 = await d.dbg();
        if (rewBeat1.scenePlayer?.beatIndex === 0) {
          await sleep(165);
          await d.clickHit('scene-play:advance');
          rewBeat1 = await d.waitUntil(`window.__uiHitDebug?.().scenePlayer?.beatIndex === 1`, 4000, 'D1 rewatch beat 1');
        }
        assert.equal(rewBeat1.scenePlayer.speakerId, 'weigher');
        const s1RewatchDesktopRect = assertOverheadStageClearance(rewBeat1, 'D1-settle-one-post-reload-desktop-rewatch-beat1', {
          expectedSpeaker: 'weigher',
          requireScale: true,
          narrow: false,
        });
        // Also verify cold-start settle-one rewatch in 844x390 landscape & 390x844 portrait (no overlap, tail outside, anti-spoiler intact!)
        await d.setViewport({ width: 844, height: 390, mobile: true, hasTouch: true });
        const rewBeat1Land = await d.waitUntil(
          `window.__uiHitDebug?.().renderProjection?.mode === 'viewport' && window.__uiHitDebug?.().renderProjection?.cssWidth === 844 && window.__uiHitDebug?.().scenePlayer?.beatIndex === 1`,
          4000,
          'D1 settle-one rewatch 844x390 landscape'
        );
        const s1RewatchLandscapeRect = assertOverheadStageClearance(rewBeat1Land, 'D1-settle-one-post-reload-844x390-rewatch-beat1', {
          expectedSpeaker: 'weigher',
          requireScale: true,
          narrow: true,
        });
        await d.setViewport({ width: 390, height: 844, mobile: true, hasTouch: true });
        const rewBeat1Port = await d.waitUntil(
          `window.__uiHitDebug?.().renderProjection?.mode === 'viewport' && window.__uiHitDebug?.().renderProjection?.cssWidth === 390 && window.__uiHitDebug?.().scenePlayer?.beatIndex === 1`,
          4000,
          'D1 settle-one rewatch 390x844 portrait'
        );
        const s1RewatchPortraitRect = assertOverheadStageClearance(rewBeat1Port, 'D1-settle-one-post-reload-390x844-rewatch-beat1', {
          expectedSpeaker: 'weigher',
          requireScale: true,
          narrow: true,
        });
        await d.setViewport({ width: 1440, height: 810, mobile: false, hasTouch: false });
        await d.waitUntil(`window.__uiHitDebug?.().renderProjection?.mode === 'logical' && window.__uiHitDebug?.().scenePlayer?.beatIndex === 1`, 4000, 'D1 restore 1440x810');
        await sleep(140);
        await d.clickHit('scene-play:skip');
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'complete'`, 4000, 'D1 rewatch skip back to report');
        assert.equal(st.elapsed, 15);
        assert.equal(await d.evalJs(`localStorage.getItem(${JSON.stringify(V04_SAVE_KEY)})`), savedAfterSettleOne, 'active rewatch causes 0 writes');

        await ctx.pageCdp.send('Page.navigate', { url: baseUrl + '/index.html?desire=self-interested' });
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'complete' && window.__uiHitDebug?.().inputReady === true`, 6000, 'D1 reopen settled report');
        assert.equal(st.elapsed, 15);
        assert.equal(await d.evalJs(`localStorage.getItem(${JSON.stringify(V04_SAVE_KEY)})`), savedAfterSettleOne, 'reopen causes 0 writes');
        assert.deepEqual(errors, [], 'zero console/page errors on D1');

        report.s2DesktopReverseAndSettleOne = {
          ok: true,
          clinicFirstBeats: clinicBeats.length,
          wristMergeBeats: wristBeats.length,
          settleOneBeats: s1Beats.length,
          elapsed: st.elapsed,
          score: st.settlementColumns.find(c => c.id === 'totalScore').valueText,
          rewatchReloadReopenZeroWrite: true,
          overheadRects: {
            desktopInitial: s1DesktopOverheadRects,
            desktopColdRewatch: s1RewatchDesktopRect,
            landscape844x390ColdRewatch: s1RewatchLandscapeRect,
            portrait390x844ColdRewatch: s1RewatchPortraitRect,
          },
        };
      } finally {
        await ctx.close();
      }
    }

    // --- D2: Touch (390x844 & 844x390) Forward Order + Narrow Board Select/Confirm + Escort + settle-two 7-beat + Rewatch + Reload ---
    {
      const ctx = await openContext(browserCdp, baseUrl, browserPort, '/index.html?desire=self-interested');
      const { driver: d, errors } = ctx;
      try {
        await d.setViewport({ width: 390, height: 844, mobile: true, hasTouch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true`, 8000, 'D2 touch ready');

        await travelRealMap(d, 'broker', { touch: true });
        await doRealAction(d, 'ledger', 'read-ledger', { touch: true });
        await doRealAction(d, 'register', 'check-seal', { touch: true });
        await doRealAction(d, 'clerk', 'ask-clerk', { touch: true });
        await travelRealMap(d, 'lodging', { touch: true });
        await doRealAction(d, 'contract', 'show-contract', { touch: true });
        await doRealAction(d, 'hero', 'compare-archive', { touch: true });

        // Forward wrist-first order: read-wrist -> find-register lead, half-tag blocked
        const rwOut = await doRealAction(d, 'hero', 'read-wrist', { touch: true, skip: false });
        assert.ok(rwOut.scenePlayer.fullText.includes('包扎时给我系的'));
        await sleep(140);
        await d.clickHit('scene-play:skip', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'D2 after forward read-wrist');

        await d.clickHit('journal', { touch: true });
        let st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal' && window.__uiHitDebug?.().boardState != null`, 4000, 'D2 half-tag narrow board');
        assert.equal(st.boardState.leads.find(l => l.lane === 'identity')?.id, 'find-register');
        await d.clickHit('board:narrow-tab:identity', { touch: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().boardState?.narrowSubView === 'identity'`, 4000, 'D2 half-tag id tab');
        assert.equal(st.boardState.identifyActionEnabled, false);
        assert.equal(st.hits.some(h => h.id === 'board:id-submit:confirm-identity'), false);
        await d.clickHit('modal-close', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'D2 close half-tag board');

        // Clinic -> check-clinic -> away from hero still cannot submit!
        await travelRealMap(d, 'clinic', { touch: true });
        await doRealAction(d, 'medic', 'check-clinic', { touch: true });
        await d.clickHit('journal', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal'`, 4000, 'D2 clinic board');
        await d.clickHit('board:narrow-tab:identity', { touch: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().boardState?.narrowSubView === 'identity'`, 4000, 'D2 clinic id tab');
        assert.deepEqual(st.boardState.verifiedSources, ['missing-archive', 'clinic-rescue']);
        assert.deepEqual(st.boardState.identifyTargetIds, [], 'away from hero cannot submit even with 2 sources');
        await d.clickHit('modal-close', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'D2 close clinic board');

        // Back to lodging -> narrow 390x844 board target select (>=44px!) -> confirm-identity!
        await travelRealMap(d, 'lodging', { touch: true });
        await d.clickHit('journal', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal'`, 4000, 'D2 lodging narrow board');
        await d.clickHit('board:narrow-tab:identity', { touch: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().boardState?.narrowSubView === 'identity'`, 4000, 'D2 lodging id tab');
        const selTouchHit = st.hits.find(h => h.id === 'board:id-select:confirm-identity');
        assert.ok(selTouchHit && selTouchHit.cssRect.h >= 44 && selTouchHit.cssRect.w >= 44, 'narrow target select >= 44px');
        assert.equal(st.hits.some(h => h.id === 'board:id-submit:confirm-identity'), false, 'submit gated before selection on touch');
        await d.clickHit('board:id-select:confirm-identity', { touch: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().boardState?.canSubmitIdentify === true`, 4000, 'D2 selected target on touch');
        const subTouchHit = st.hits.find(h => h.id === 'board:id-submit:confirm-identity');
        assert.ok(subTouchHit && subTouchHit.cssRect.h >= 44 && subTouchHit.cssRect.w >= 44, 'narrow submit button >= 44px');
        assert.ok(!overlaps(selTouchHit.cssRect, subTouchHit.cssRect), 'narrow target select & submit disjoint');
        await d.clickHit('board:id-submit:confirm-identity', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'D2 touch identify confirm');
        await d.clickHit('confirm-ok', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 5000, 'D2 touch identify scene');
        await sleep(140);
        await d.clickHit('scene-play:skip', { touch: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'D2 after touch confirm-identity');
        assert.equal(st.identityConfirmed, true);

        // Escort to broker (verifies escort beat!) -> verify-receipt -> escort back (verifies return beat!) -> agree-price -> market -> invite-parties
        const escortGo = await travelRealMap(d, 'broker', { touch: true });
        assert.equal(escortGo.dialogKind, 'v04-scene');
        assert.ok(escortGo.scenePlayer.fullText.includes('带我去柜前看看原页'));
        await doRealAction(d, 'accompanying-hero', 'verify-receipt', { touch: true });
        const escortBack = await travelRealMap(d, 'lodging', { touch: true });
        assert.equal(escortBack.dialogKind, 'v04-scene');
        assert.ok(escortBack.scenePlayer.fullText.includes('我跟你回后巷'));
        await doRealAction(d, 'contract', 'agree-price', { touch: true });
        await travelRealMap(d, 'clinic', { touch: true });
        await travelRealMap(d, 'market', { touch: true });
        await doRealAction(d, 'scale', 'invite-parties', { touch: true });

        // Switch to 844x390 landscape touch: preview both tiers & cancel at 0 cost -> confirm settle-two -> full 7-beat narrow playback -> report -> rewatch -> reload
        await d.setViewport({ width: 844, height: 390, mobile: true, hasTouch: true });
        const preTwoElapsed = (await d.dbg()).elapsed;
        await d.clickHit('scene:scale', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().radialTarget === 'scale'`, 4000, 'D2 scale radial');
        for (const tid of ['settle-one', 'settle-two']) {
          await d.clickHit(`radial:${tid}`, { touch: true });
          await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, `D2 preview ${tid}`);
          await d.clickHit('confirm-cancel', { touch: true });
          await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, `D2 cancel ${tid}`);
          assert.equal((await d.dbg()).elapsed, preTwoElapsed, `cancelling ${tid} spends 0 time`);
        }

        await d.clickHit('radial:settle-two', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'D2 confirm settle-two');
        await d.clickHit('confirm-ok', { touch: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 5000, 'D2 settle-two narrow scene');
        assert.equal(st.renderProjection.mode, 'viewport', '844x390 settle-two uses viewport projection');
        assert.equal(st.scenePlayer.layoutMode, 'narrow');
        const savedAfterSettleTwo = await d.evalJs(`localStorage.getItem(${JSON.stringify(V04_SAVE_KEY)})`);
        assert.equal(JSON.parse(savedAfterSettleTwo).silverReceived, 2);

        const s2LandscapeInitialRects = [];
        const s2Beats = await advanceAllBeats(d, {
          touch: true,
          onBeat: async (idx, curBeat) => {
            if (idx === 0) {
              await assertNoSettlementLeakOnCanvas(d, 'D2-settle-two-touch-initial-beat0');
            } else if (idx === 1 || idx === 3) {
              s2LandscapeInitialRects.push(
                assertOverheadStageClearance(curBeat, `D2-settle-two-844x390-initial-beat${idx}`, {
                  expectedSpeaker: 'weigher',
                  requireScale: true,
                  narrow: true,
                })
              );
            }
          },
        });
        assert.equal(s2Beats.length, 7);
        assert.deepEqual(
          s2Beats.map(b => [b.speakerId, b.style, b.counterpartId]),
          [
            ['hero', 'portrait-dialogue', 'hero'],
            ['weigher', 'overhead-speech', 'hero'],
            ['witch', 'portrait-dialogue', 'witch'],
            ['weigher', 'overhead-speech', 'witch'],
            ['hero', 'portrait-dialogue', 'hero'],
            ['hero', 'portrait-dialogue', 'hero'],
            ['hero', 'portrait-dialogue', 'hero'],
          ]
        );
        assert.ok(s2Beats[3].text.includes('现银二两'));
        assert.ok(s2Beats[4].text.includes('银子进袋了'));
        assert.ok(s2Beats[5].text.includes('原契还你'));
        assert.ok(s2Beats[6].text.includes('回家'));

        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'complete'`, 5000, 'D2 settle-two report');
        assert.equal(st.elapsed, 23);
        assert.equal(st.settlementColumns.find(c => c.id === 'totalScore').valueText, '74');
        assert.equal(st.canReplaySettlement, true);
        assert.equal(await d.evalJs(`localStorage.getItem(${JSON.stringify(V04_SAVE_KEY)})`), savedAfterSettleTwo);

        // Reload settled 2-tael save -> verify direct report -> active rewatch (with null priorBackdrop!) masks cumulative/debt/handover on canvas and anchors weigher!
        await ctx.pageCdp.send('Page.reload', { ignoreCache: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'complete' && window.__uiHitDebug?.().inputReady === true`, 6000, 'D2 reload report');
        assert.equal(await d.evalJs(`localStorage.getItem(${JSON.stringify(V04_SAVE_KEY)})`), savedAfterSettleTwo);

        await d.clickHit('v04:settlement-replay', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene' && window.__uiHitDebug?.().scenePlayer?.isReplay === true`, 4000, 'D2 post-reload touch rewatch');
        await assertNoSettlementLeakOnCanvas(d, 'D2-settle-two-post-reload-touch-rewatch-beat0');
        await sleep(260);
        await d.clickHit('scene-play:advance', { touch: true });
        let s2RewB1 = await d.dbg();
        if (s2RewB1.scenePlayer?.beatIndex === 0) {
          await sleep(165);
          await d.clickHit('scene-play:advance', { touch: true });
          s2RewB1 = await d.waitUntil(`window.__uiHitDebug?.().scenePlayer?.beatIndex === 1`, 4000, 'D2 rewatch beat 1');
        }
        assert.equal(s2RewB1.scenePlayer.speakerId, 'weigher');
        assert.ok(s2RewB1.scenePlayer.fullText.includes('契上写的报酬是三两'));
        const s2RewatchLandscapeB1 = assertOverheadStageClearance(s2RewB1, 'D2-settle-two-post-reload-844x390-rewatch-beat1', {
          expectedSpeaker: 'weigher',
          requireScale: true,
          narrow: true,
        });
        // Also verify 390x844 portrait on cold-start settle-two rewatch beat 1, then restore 844x390 and advance to beat 3
        await d.setViewport({ width: 390, height: 844, mobile: true, hasTouch: true });
        const s2RewB1Port = await d.waitUntil(
          `window.__uiHitDebug?.().renderProjection?.cssWidth === 390 && window.__uiHitDebug?.().scenePlayer?.beatIndex === 1`,
          4000,
          'D2 settle-two rewatch 390x844 portrait'
        );
        const s2RewatchPortraitB1 = assertOverheadStageClearance(s2RewB1Port, 'D2-settle-two-post-reload-390x844-rewatch-beat1', {
          expectedSpeaker: 'weigher',
          requireScale: true,
          narrow: true,
        });
        await d.setViewport({ width: 844, height: 390, mobile: true, hasTouch: true });
        await d.waitUntil(`window.__uiHitDebug?.().renderProjection?.cssWidth === 844 && window.__uiHitDebug?.().scenePlayer?.beatIndex === 1`, 4000, 'D2 restore 844x390');
        // Advance through beat 2 to beat 3 (second weigher beat) in cold-start 844x390 rewatch!
        for (const targetIdx of [2, 3]) {
          for (let attempt = 0; attempt < 3; attempt++) {
            await sleep(165);
            const cur = await d.dbg();
            if (cur.scenePlayer?.beatIndex >= targetIdx) break;
            await d.clickHit('scene-play:advance', { touch: true });
          }
        }
        const s2RewB3 = await d.waitUntil(`window.__uiHitDebug?.().scenePlayer?.beatIndex === 3`, 4000, 'D2 rewatch beat 3');
        const s2RewatchLandscapeB3 = assertOverheadStageClearance(s2RewB3, 'D2-settle-two-post-reload-844x390-rewatch-beat3', {
          expectedSpeaker: 'weigher',
          requireScale: true,
          narrow: true,
        });
        await sleep(140);
        await d.clickHit('scene-play:skip', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'complete'`, 4000, 'D2 touch rewatch back');
        await d.clearTextLog();
        const s2ReportCanvasText = await d.readTextLog();
        assert.ok(
          s2ReportCanvasText.allRendered.includes('合计现银三两') && s2ReportCanvasText.allRendered.includes('旧账短付二两'),
          'written 2-tael report renders after rewatch finishes'
        );
        assert.equal(await d.evalJs(`localStorage.getItem(${JSON.stringify(V04_SAVE_KEY)})`), savedAfterSettleTwo);
        assert.deepEqual(errors, [], 'zero console/page errors on D2');

        report.s2TouchForwardAndSettleTwo = {
          ok: true,
          settleTwoBeats: s2Beats.length,
          elapsed: st.elapsed,
          score: st.settlementColumns.find(c => c.id === 'totalScore').valueText,
          touchRewatchAndReloadZeroWrite: true,
          landscapeOverheadRects: {
            initial844x390: s2LandscapeInitialRects,
            coldRewatch844x390Beat1: s2RewatchLandscapeB1,
            coldRewatch844x390Beat3: s2RewatchLandscapeB3,
            coldRewatch390x844Beat1: s2RewatchPortraitB1,
          },
        };
      } finally {
        await ctx.close();
      }
    }

    // --- D3: Real Late Synthetic Save (elapsed=39) -> Normal settle-two (Desktop) & settle-one (Touch) -> Direct Failed Report, NO playback or rewatch ---
    {
      const lateSave = buildLateMarketSave();
      const lateResults = {};
      for (const cfg of [
        { actionId: 'settle-two', name: 'desktop-settle-two', width: 1440, height: 810, mobile: false, touch: false },
        { actionId: 'settle-one', name: 'touch-settle-one', width: 390, height: 844, mobile: true, touch: true },
      ]) {
        const ctx = await openContext(browserCdp, baseUrl, browserPort, '/index.html');
        const { driver: d, errors } = ctx;
        try {
          await d.setViewport({ width: cfg.width, height: cfg.height, mobile: cfg.mobile, hasTouch: cfg.touch });
          await d.waitUntil(`window.__uiHitDebug?.().inputReady === true`, 6000, `D3 ${cfg.name} bootstrap`);
          await d.evalJs(`(() => {
            localStorage.setItem(${JSON.stringify(V04_SAVE_KEY)}, ${JSON.stringify(JSON.stringify(lateSave))});
            localStorage.removeItem(${JSON.stringify(V04_HOME_KEY)});
          })()`);
          await ctx.pageCdp.send('Page.navigate', { url: baseUrl + '/index.html?desire=self-interested' });
          let st = await d.waitUntil(
            `window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().elapsed === 39 && window.__uiHitDebug?.().inputReady === true`,
            8000,
            `D3 ${cfg.name} loaded late save`
          );
          assert.equal(st.position, 'market');

          // Normal player action on final hour 39 -> 40
          await d.clickHit('scene:scale', { touch: cfg.touch });
          await d.waitUntil(`window.__uiHitDebug?.().radialTarget === 'scale'`, 4000, `D3 ${cfg.name} scale radial`);
          await d.clickHit(`radial:${cfg.actionId}`, { touch: cfg.touch });
          await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, `D3 ${cfg.name} confirm`);
          await d.clickHit('confirm-ok', { touch: cfg.touch });

          // Must jump DIRECTLY to failed report (NEVER v04-scene!)
          st = await d.waitUntil(
            `window.__uiHitDebug?.().dialogKind === 'failed' || window.__uiHitDebug?.().dialogKind === 'v04-scene'`,
            5000,
            `D3 ${cfg.name} terminal outcome`
          );
          assert.equal(st.dialogKind, 'failed', `${cfg.name} exhaustion MUST show failed report directly, never v04-scene`);
          assert.equal(st.phase, 'failed');
          assert.equal(st.elapsed, 40);
          assert.equal(st.scenePlayer, null);
          assert.equal(st.handoverSteps, null);
          assert.equal(st.canReplaySettlement, false);
          assert.equal(st.hits.some(h => h.id === 'v04:settlement-replay'), false, 'failed report never exposes rewatch button');

          const savedFailed = JSON.parse(await d.evalJs(`localStorage.getItem(${JSON.stringify(V04_SAVE_KEY)})`));
          assert.equal(savedFailed.phase, 'failed');
          assert.equal(savedFailed.elapsed, 40);
          assert.equal(savedFailed.report, null);
          assert.equal(savedFailed.silverReceived, 0);
          assert.equal(savedFailed.contractHolder, 'hero');
          assert.equal(savedFailed.returned, false);

          // Reload failed save -> stays failed with zero replay option
          await ctx.pageCdp.send('Page.reload', { ignoreCache: true });
          st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'failed' && window.__uiHitDebug?.().inputReady === true`, 6000, `D3 ${cfg.name} reloaded failed`);
          assert.equal(st.canReplaySettlement, false);
          assert.equal(st.hits.some(h => h.id === 'v04:settlement-replay'), false);
          assert.deepEqual(errors, [], `zero console/page errors on D3 ${cfg.name}`);

          lateResults[cfg.name] = {
            ok: true,
            elapsed: st.elapsed,
            phase: st.phase,
            silverReceived: savedFailed.silverReceived,
            canReplaySettlement: st.canReplaySettlement,
          };
        } finally {
          await ctx.close();
        }
      }
      report.s2LateExhaustionFailure = lateResults;
    }

    // --- D4: Legacy S3 Archived Complete & Expired Saves (`desire-investigation-legacy-s3.json`) stay read-only with no rewatch ---
    {
      const legacyS3 = JSON.parse(await fs.readFile(LEGACY_S3_FIXTURE_PATH, 'utf8'));
      const ctx = await openContext(browserCdp, baseUrl, browserPort, '/index.html');
      const { driver: d, errors } = ctx;
      try {
        await d.setViewport({ width: 1440, height: 810, mobile: false, hasTouch: false });
        await d.waitUntil(`window.__uiHitDebug?.().inputReady === true`, 6000, 'D4 bootstrap');
        const archivedResults = {};
        for (const [label, sample, expectedDialog] of [
          ['complete', legacyS3.complete, 'complete'],
          ['expired', legacyS3.expired, 'failed'],
        ]) {
          await d.evalJs(`(() => {
            localStorage.setItem(${JSON.stringify(V04_SAVE_KEY)}, ${JSON.stringify(JSON.stringify(sample))});
            localStorage.removeItem(${JSON.stringify(V04_HOME_KEY)});
          })()`);
          await ctx.pageCdp.send('Page.navigate', { url: baseUrl + '/index.html?desire=self-interested' });
          const st = await d.waitUntil(
            `window.__uiHitDebug?.().dialogKind === ${JSON.stringify(expectedDialog)} && window.__uiHitDebug?.().inputReady === true`,
            6000,
            `D4 legacyS3.${label}`
          );
          assert.equal(st.canReplaySettlement, false, `legacy S3 ${label} archive returns null review and hides rewatch`);
          assert.equal(st.hits.some(h => h.id === 'v04:settlement-replay'), false);
          archivedResults[label] = { dialogKind: st.dialogKind, elapsed: st.elapsed, canReplaySettlement: st.canReplaySettlement };
        }
        assert.deepEqual(errors, [], 'zero console/page errors on D4');
        report.s2LegacyS3Archives = { ok: true, ...archivedResults };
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
