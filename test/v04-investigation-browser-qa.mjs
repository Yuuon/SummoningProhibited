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

function buildS4SyntheticEngineSource() {
  return `
export const V04_DESIRE_PROFILES = Object.freeze(['self-interested']);
export function v04DesireSaveKeyForProfile(p) { return 'summoning-prototype-v04:desire:' + p; }

const REWEIGH_SCENE = Object.freeze({
  version: 1,
  revision: 1,
  actionId: 'reweigh-alone',
  beats: [
    { mode: 'speech', speakerId: 'reweigher', speakerLabel: '当班复秤员', text: '我独自复核过砝码，零点没有偏移。' },
  ],
  feedback: [],
  backdrop: {
    description: '当班复秤员独自在案前复秤。',
    hotspots: [
      { id: 'reweigher', label: '当班复秤员', kind: 'clerk', u: 0.62, v: 0.74, mode: 'visible', dialogue: true, portraitKind: 'clerk' },
    ],
  },
});

const EMPTY_TABLE_SCENE = Object.freeze({
  version: 1,
  revision: 1,
  actionId: 'clear-table',
  beats: [
    { mode: 'thought', speakerId: 'protagonist', speakerLabel: '主角', text: '秤具与人员都已撤离，案台彻底空出。' },
  ],
  feedback: [],
  backdrop: {
    description: '清点已毕，案台空置。',
    hotspots: [],
  },
});

export function createV04DesireRun(seed = 0, profile = 'self-interested') {
  return { version: 's4-synth-v1', profile, seed, revision: 0, elapsed: 0, phase: 'explore', mode: 'empty-steps', ending: 'reweigh-alone' };
}

export function loadV04DesireSave(raw, profile = 'self-interested') {
  try {
    const p = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!p || p.version !== 's4-synth-v1' || p.profile !== profile) return null;
    return p;
  } catch { return null; }
}

export function v04DesireReview(state, revision) {
  if (!state || state.phase !== 'complete' || revision !== 1) return null;
  if (state.ending === 'clear-table') return structuredClone(EMPTY_TABLE_SCENE);
  return structuredClone(REWEIGH_SCENE);
}

export function v04DesireView(state) {
  const complete = state.phase === 'complete';
  const isClearTable = state.ending === 'clear-table';
  const report = complete ? {
    caseId: 'desire',
    profile: state.profile,
    endingId: isClearTable ? 'clear-table' : 'reweigh-alone',
    endingLabel: isClearTable ? '清点空台记录' : '独自复秤记录',
    ...(isClearTable
      ? { handoverSteps: ['校准零点', '记录偏差'] }
      : state.mode === 'empty-steps'
      ? { handoverSteps: [] }
      : {}),
    outcome: isClearTable
      ? {
          speaker: '主角',
          quote: '案台已经清点完并撤空。',
          result: '已完成校准与偏差登记，案台清点完毕。',
        }
      : {
          speaker: '当班复秤员',
          quote: '复秤记录已入册。',
          result: '已完成独立复秤检验，无额外交易步骤。',
        },
    breakdown: {
      policy: 'v04-base-time',
      configId: 's4-synth',
      solution: isClearTable ? '清点案台' : '独自复秤',
      baseTier: 'other',
      baseScore: 70,
      elapsed: 1,
      parTime: 15,
      timeAdjustment: 28,
      total: 98,
    },
  } : null;

  return {
    contractVersion: '0.4',
    revision: state.revision,
    caseId: 'desire',
    profile: state.profile,
    title: '复秤校验',
    phase: state.phase,
    position: 'scale-room',
    description: complete
      ? (isClearTable ? '已完成校准与偏差登记，案台清点完毕。' : '已完成独立复秤检验，无额外交易步骤。')
      : '行动前案台摆着校准秤，当班复秤员守在一旁。',
    region: {
      id: 's4-synth-region',
      nodes: [
        { id: 'scale-room', label: '复秤室', shortLabel: '复秤室', x: 0.3, y: 0.4, visited: true },
        { id: 'side-hall', label: '侧廊', shortLabel: '侧廊', x: 0.7, y: 0.4, visited: false },
      ],
      edges: [
        { id: 'go-hall', from: 'scale-room', to: 'side-hall', cost: 1, bidirectional: true },
      ],
    },
    hotspots: complete ? [] : [
      { id: 'calibration-scale', label: '校准秤', kind: 'scale', u: 0.42, v: 0.74, mode: 'visible', actions: ['clear-table'] },
      { id: 'reweigher', label: '当班复秤员', kind: 'clerk', u: 0.62, v: 0.74, mode: 'visible', actions: ['reweigh-alone'] },
    ],
    elapsed: state.elapsed,
    parTime: 15,
    timeLimit: 40,
    box: { width: 3, height: 3, items: [] },
    evidence: [],
    identity: { confirmed: false, verifiedSources: [] },
    actions: complete ? [] : [
      { id: 'clear-table', type: 'interact', target: 'calibration-scale', label: '清点并清空案台', cost: 1, enabled: true, disabledReason: null, args: {} },
      { id: 'reweigh-alone', type: 'interact', target: 'reweigher', label: '记录独自复秤', cost: 1, enabled: true, disabledReason: null, args: {} },
    ],
    investigation: { version: 1, board: { lanes: [{ id: 'account', label: '复秤核对' }], cards: [], links: [], leads: [] } },
    report,
  };
}

export function v04DesireDispatch(state, command) {
  const actId = command?.actionId ?? command?.id;
  if (actId === 'reweigh-alone' && state.phase === 'explore') {
    const next = { ...state, revision: 1, elapsed: 1, phase: 'complete', ending: 'reweigh-alone' };
    return { ok: true, state: next, view: v04DesireView(next), scene: structuredClone(REWEIGH_SCENE) };
  }
  if (actId === 'clear-table' && state.phase === 'explore') {
    const next = { ...state, revision: 1, elapsed: 1, phase: 'complete', ending: 'clear-table', mode: 'custom-steps' };
    return { ok: true, state: next, view: v04DesireView(next), scene: structuredClone(EMPTY_TABLE_SCENE) };
  }
  return { ok: false, reason: '无效动作', view: v04DesireView(state) };
}
`;
}

function startStaticServer(rootDir, fixtureEngineSource, s4SynthEngineSource) {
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
        if (pathname === '/s4-synth/v04-desire.mjs') {
          res.writeHead(200, { 'Content-Type': MIME['.mjs'], 'Cache-Control': 'no-store' });
          res.end(s4SynthEngineSource);
          return;
        }
        if (pathname.startsWith('/fixture-sim/')) {
          pathname = pathname.slice('/fixture-sim'.length);
        } else if (pathname.startsWith('/s4-synth/')) {
          pathname = pathname.slice('/s4-synth'.length);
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
  globalThis.__qaSaveWrites = {};
  if (globalThis.Storage?.prototype?.setItem) {
    const origSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, val) {
      const k = String(key);
      globalThis.__qaSaveWrites[k] = (globalThis.__qaSaveWrites[k] || 0) + 1;
      return origSetItem.call(this, key, val);
    };
  }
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
  const s4SynthEngineSource = buildS4SyntheticEngineSource();
  const { closeServer, port } = await startStaticServer(DIST_DIR, fixtureEngineSource, s4SynthEngineSource);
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
        assert.equal(st.scenePlayer.presentationStyle, 'overhead-speech');
        assert.equal(st.scenePlayer.speakerId, 'witch');
        assert.equal(st.scenePlayer.leftDimmed, true, 'investigator dimmed while witch speaks');
        assert.equal(st.scenePlayer.rightPortraitStatus, 'none', 'witch uses scene-NPC mode until official full-body asset exists');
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

        // 7. Touch viewport (844x390 mobile landscape): Fixture 3 (show-contract) + Clue Board stacking + identify submission!
        await d.setViewport({ width: 844, height: 390, mobile: true, hasTouch: true });
        await d.clickHit('scene:hero', { touch: true });
        await d.clickHit('radial:show-contract', { touch: true });
        await d.clickHit('confirm-ok', { touch: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 5000, 'touch v04-scene show-contract');
        assert.equal(st.scenePlayer.speakerId, 'hero');
        assert.equal(st.scenePlayer.presentationStyle, 'overhead-speech');
        assert.equal(st.scenePlayer.leftDimmed, true);
        assert.equal(st.scenePlayer.rightPortraitStatus, 'none');
        await sleep(180);
        await d.clickHit('scene-play:advance', { touch: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().scenePlayer?.beatIndex === 1`, 4000, 'touch beat 1 thought');
        assert.equal(st.scenePlayer.mode, 'thought');
        assert.equal(st.scenePlayer.presentationStyle, 'thought');
        assert.equal(st.scenePlayer.leftDimmed, false);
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

        // Ensure account lane is active, scroll with state-driven wait until payment-ledger stack / photo-ledger are clickable, expand & jump derivedFrom photo -> original
        const scrollBoardToHit = async targetId => {
          for (const dir of ['board:scroll:cards:down', 'board:scroll:cards:up']) {
            for (let i = 0; i < 10; i++) {
              const cur = await d.dbg();
              if (cur.hits.some(h => h.id === targetId)) return cur;
              const prevY = cur.boardState?.cardScrollY ?? 0;
              const maxY = cur.boardState?.cardMaxScroll ?? 0;
              if (dir === 'board:scroll:cards:down' && prevY >= maxY) break;
              if (dir === 'board:scroll:cards:up' && prevY <= 0) break;
              if (!cur.hits.some(h => h.id === dir)) break;
              await d.clickHit(dir, { touch: true });
              await d.waitUntil(
                `(() => { const s = window.__uiHitDebug?.(); return s?.hits?.some(h => h.id === ${JSON.stringify(targetId)}) || (s?.boardState?.cardScrollY ?? -1) !== ${prevY}; })()`,
                3000,
                `scroll ${targetId} ${dir} #${i}`
              );
            }
          }
          return d.waitUntil(
            `window.__uiHitDebug?.().hits?.some(h => h.id === ${JSON.stringify(targetId)})`,
            3000,
            `visible ${targetId}`
          );
        };
        if (st.boardState.activeLaneId !== 'account') {
          await d.clickHit('board:lane:account', { touch: true });
          await d.waitUntil(`window.__uiHitDebug?.().boardState?.activeLaneId === 'account'`, 4000, 'switch to account lane');
        }
        await scrollBoardToHit('board:stack:account:payment-ledger');
        await d.clickHit('board:stack:account:payment-ledger', { touch: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().boardState?.expandedStacks?.includes('account:payment-ledger')`, 4000, 'stack expanded');
        await scrollBoardToHit('board:card:photo-ledger');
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
        assert.equal(st.scenePlayer.presentationStyle, 'overhead-speech');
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
        // Start in 844x390 mobile landscape touch (visual acceptance viewport for scenes; 390x844 Clue Board regression kept below!)
        await d.setViewport({ width: 844, height: 390, mobile: true, hasTouch: true });
        let st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true`, 8000, 'real touch 844x390 ready');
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
        await d.setViewport({ width: 390, height: 844, mobile: true, hasTouch: true });
        await d.waitUntil(`window.__uiHitDebug?.().renderProjection?.cssWidth === 390`, 4000, 'switch 390x844 for Clue Board regression');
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
        assert.equal(rep390.mobilePortraitBlocked, true, '390x844 mobile portrait activates single-canvas rotate guard');
        const shot390Scene = await d.captureScreenshot('real-b-r6-scene-390x844.png');
        // Rotate to 844x390 landscape to resume same beat and skip back to board
        await d.setViewport({ width: 844, height: 390, mobile: true, hasTouch: true });
        await d.waitUntil(`window.__uiHitDebug?.().mobilePortraitBlocked === false && window.__uiHitDebug?.().scenePlayer?.actionId === 'check-seal'`, 4000, 'rotate to landscape resumes replay');
        await sleep(140);
        await d.clickHit('scene-play:skip', { touch: true });
        const afterRep390 = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal'`, 4000, 'replay returned to board');
        assert.equal(afterRep390.revision, 6);
        assert.equal(afterRep390.elapsed, 6);
        await d.setViewport({ width: 390, height: 844, mobile: true, hasTouch: true });
        await d.waitUntil(`window.__uiHitDebug?.().renderProjection?.cssWidth === 390`, 4000, 'restore 390x844 for desktop rotate test');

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
      assert.equal(
        cur.playbackBackdrop?.areaDescription,
        '公秤员守在秤旁，勇者持着原契，魔女带着银袋。',
        `${label}: initial and cold rewatch share exact case-declared scene.backdrop.description`
      );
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
          ['hero', '勇者', null],
          ['witch', '魔女', null],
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
            ['hero', 'overhead-speech', null],
            ['weigher', 'overhead-speech', null],
            ['witch', 'overhead-speech', null],
            ['hero', 'overhead-speech', null],
            ['weigher', 'overhead-speech', null],
            ['hero', 'overhead-speech', null],
            ['hero', 'overhead-speech', null],
            ['hero', 'overhead-speech', null],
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
        // Verify mobile portrait rotate guard at 390x844 restores exact beat 1 on landscape!
        await d.setViewport({ width: 390, height: 844, mobile: true, hasTouch: true });
        const rewBeat1Port = await d.waitUntil(
          `window.__uiHitDebug?.().mobilePortraitBlocked === true && window.__uiHitDebug?.().scenePlayer?.beatIndex === 1`,
          4000,
          'D1 settle-one rewatch 390x844 rotate guard'
        );
        const s1RewatchPortraitRect = { mobilePortraitBlocked: rewBeat1Port.mobilePortraitBlocked, beatIndex: rewBeat1Port.scenePlayer.beatIndex };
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
        await d.setViewport({ width: 844, height: 390, mobile: true, hasTouch: true });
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
            ['hero', 'overhead-speech', null],
            ['weigher', 'overhead-speech', null],
            ['witch', 'overhead-speech', null],
            ['weigher', 'overhead-speech', null],
            ['hero', 'overhead-speech', null],
            ['hero', 'overhead-speech', null],
            ['hero', 'overhead-speech', null],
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
        // Verify 390x844 mobile portrait rotate guard preserves beat 1 and restores on 844x390 landscape
        await d.setViewport({ width: 390, height: 844, mobile: true, hasTouch: true });
        const s2RewB1Port = await d.waitUntil(
          `window.__uiHitDebug?.().mobilePortraitBlocked === true && window.__uiHitDebug?.().scenePlayer?.beatIndex === 1`,
          4000,
          'D2 settle-two rewatch 390x844 rotate guard'
        );
        const s2RewatchPortraitB1 = { mobilePortraitBlocked: s2RewB1Port.mobilePortraitBlocked, beatIndex: s2RewB1Port.scenePlayer.beatIndex };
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

    // =========================================================================
    // PATH E: S3 I06 Camera Scenes + Single Write + Historical Replay + Narrow
    //         390x844 / 844x390 Geometry + Fixed-B Comparison (25 / 22 / 23) +
    //         Final-Hour Rejection/Exhaustion + Legacy S3 Active Upgrade
    // =========================================================================
    const readSaveWrites = d => d.evalJs(`window.__qaSaveWrites?.[${JSON.stringify(V04_SAVE_KEY)}] || 0`);
    const resetSaveWrites = d => d.evalJs(`(() => { if (window.__qaSaveWrites) window.__qaSaveWrites[${JSON.stringify(V04_SAVE_KEY)}] = 0; })()`);

    const assertNarrowPortraitOrThoughtScene = async (d, label, { expectStyle, expectSpeakerId, expectBeatText, expectFeedback = null }) => {
      await d.clearTextLog();
      const textLog = await d.readTextLog();
      const st = await d.dbg();
      assert.equal(st.dialogKind, 'v04-scene', `${label}: v04-scene active`);
      assert.equal(st.renderProjection.mode, 'viewport', `${label}: viewport projection`);
      assert.equal(st.scenePlayer.layoutMode, 'narrow', `${label}: narrow layout`);
      assert.equal(st.scenePlayer.presentationStyle, expectStyle, `${label}: style ${expectStyle}`);
      assert.equal(st.scenePlayer.speakerId, expectSpeakerId, `${label}: speaker ${expectSpeakerId}`);
      assert.equal(st.scenePlayer.clampedInsideCanvas, true, `${label}: clampedInsideCanvas`);
      assert.ok(st.scenePlayer.metrics?.textSize >= 16, `${label}: textSize >= 16`);
      assert.ok(st.scenePlayer.metrics?.minFontSize >= 14, `${label}: minFontSize >= 14`);

      const b = st.scenePlayer.bubbleCssRect;
      const fb = st.scenePlayer.feedbackCssRect;
      const lp = st.scenePlayer.leftPortraitCssRect;
      const rp = st.scenePlayer.rightPortraitCssRect;
      if (lp) assert.equal(overlaps(lp, b), false, `${label}: leftPortrait disjoint from bubble`);
      if (rp) assert.equal(overlaps(rp, b), false, `${label}: rightPortrait disjoint from bubble`);
      if (expectFeedback) {
        assert.ok(fb, `${label}: independent feedback strip rendered`);
        assert.equal(overlaps(b, fb), false, `${label}: feedback disjoint from bubble`);
        if (lp) assert.equal(overlaps(lp, fb), false, `${label}: feedback disjoint from leftPortrait`);
        if (rp) assert.equal(overlaps(rp, fb), false, `${label}: feedback disjoint from rightPortrait`);
        assert.deepEqual(st.scenePlayer.feedback, [expectFeedback], `${label}: feedback matches contract`);
        assert.ok(textLog.allRendered.includes(expectFeedback), `${label}: canvas renders "${expectFeedback}"`);
      } else {
        assert.deepEqual(st.scenePlayer.feedback, [], `${label}: empty feedback`);
      }
      assert.ok(st.scenePlayer.fullText.includes(expectBeatText), `${label}: fullText includes "${expectBeatText}"`);
      const interactive = st.hits.filter(h => !h.hidden);
      assert.equal(interactive.length, 3, `${label}: 3 touch scene controls`);
      for (const h of interactive) {
        assert.ok(h.cssRect.w >= 44 && h.cssRect.h >= 44, `${label}: control ${h.id} >= 44x44`);
      }
      for (let i = 0; i < interactive.length; i++) {
        for (let j = i + 1; j < interactive.length; j++) {
          assert.equal(overlaps(interactive[i].cssRect, interactive[j].cssRect), false, `${label}: controls disjoint`);
        }
      }
      return {
        viewport: `${st.renderProjection.cssWidth}x${st.renderProjection.cssHeight}`,
        style: st.scenePlayer.presentationStyle,
        bubbleCssRect: b,
        feedbackCssRect: fb,
        leftPortraitCssRect: lp,
        rightPortraitCssRect: rp,
      };
    };

    // --- E1: Fixed-B Both-Photos (23h / 74pts, WITH note) on 390x844 & 844x390 + Exact Single Write + Historical Replay ---
    {
      const ctx = await openContext(browserCdp, baseUrl, browserPort, '/index.html?desire=self-interested');
      const { driver: d, errors } = ctx;
      try {
        await d.setViewport({ width: 844, height: 390, mobile: true, hasTouch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true`, 8000, 'E1 ready');

        // 1. equip-camera uses legacy result modal (NOT v04-scene), 0h, 5/5 film
        await d.clickHit('scene:kit', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().radialTarget === 'kit'`, 4000, 'E1 kit radial');
        await d.clickHit('radial:equip-camera', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm' && window.__uiHitDebug?.().confirmMode === 'pickup'`, 4000, 'E1 equip confirm');
        await d.clickHit('confirm-ok', { touch: true });
        let st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'result'`, 4000, 'E1 equip legacy result');
        assert.equal(st.dialogKind, 'result', 'equip-camera uses old system feedback modal, not v04-scene');
        assert.equal(st.cameraUsesLeft, 5);
        assert.equal(st.elapsed, 0);
        await d.clickHit('result-back', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'E1 back after equip');

        // 2. Fixed B -> witch -> ask-witch -> broker -> read-ledger (original ledger stays at counter, no pickup!)
        await travelRealMap(d, 'witch', { touch: true });
        await doRealAction(d, 'witch', 'ask-witch', { touch: true });
        await travelRealMap(d, 'broker', { touch: true });
        await doRealAction(d, 'ledger', 'read-ledger', { touch: true });

        // 3. 390x844 Portrait: preview shoot-ledger (shows film 5/5 & target, no pickup) -> cancel (0 writes, 0h, 5/5) -> confirm (EXACTLY 1 write!)
        await d.clickHit('item:camera-1', { touch: true });
        await d.clickHit('scene:ledger', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().radialTarget === 'ledger'`, 4000, 'E1 ledger radial');
        assert.equal((await d.dbg()).hits.some(h => h.id.includes('pickup')), false, 'ledger original cannot be picked up');
        await resetSaveWrites(d);
        await d.clearTextLog();
        await d.clickHit('radial:shoot-ledger', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'E1 confirm shoot-ledger');
        const ledgerConfirmLog = await d.readTextLog();
        assert.ok(ledgerConfirmLog.allRendered.includes('相纸') && ledgerConfirmLog.allRendered.includes('5/5'), 'E1 confirm shows film 5/5 before action');
        assert.ok(ledgerConfirmLog.allRendered.includes('账页的收讫栏和票号'), 'E1 confirm shows target before action');
        await d.clickHit('confirm-cancel', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'E1 cancelled shoot-ledger');
        assert.equal(await readSaveWrites(d), 0, 'cancelling shoot-ledger writes 0 times');
        assert.equal((await d.dbg()).cameraUsesLeft, 5);

        await d.clickHit('radial:shoot-ledger', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'E1 confirm shoot-ledger 2');
        await d.clickHit('confirm-ok', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 5000, 'E1 shoot-ledger scene');
        assert.equal(await readSaveWrites(d), 1, 'shoot-ledger writes localStorage exactly ONCE');
        const ledgerShotGeom390 = await assertNarrowPortraitOrThoughtScene(d, 'E1-shoot-ledger-390x844', {
          expectStyle: 'thought',
          expectSpeakerId: 'investigator',
          expectBeatText: '手印和辛七票号在同一张相片上。',
          expectFeedback: '耗时 1 · 用纸 1 张 · 余 4 张',
        });
        await sleep(320);
        await d.clickHit('scene-play:advance', { touch: true });
        if ((await d.dbg()).dialogKind === 'v04-scene') {
          await sleep(165);
          await d.clickHit('scene-play:advance', { touch: true });
        }
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'E1 finished shoot-ledger');
        assert.equal(await readSaveWrites(d), 1, 'advancing shoot-ledger causes 0 extra writes');
        assert.equal(st.cameraUsesLeft, 4);
        assert.equal(st.elapsed, 5);
        assert.deepEqual(st.verifiedSources, [], 'photo-ledger grants 0 identity sources');
        assert.equal(st.evidenceSummary.photoCount, 1);

        // Immediately replay latest shoot-ledger via generic Clue Board `board:replay-scene` (before next action!): 0 writes, 0 film, preserves 余 4 张!
        await resetSaveWrites(d);
        await d.clickHit('journal', { touch: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal' && window.__uiHitDebug?.().boardState != null`, 4000, 'E1 post-shoot-ledger board');
        assert.equal(st.boardState.canReplay, true, 'latest revision shoot-ledger is replayable via generic board:replay-scene');
        assert.equal(st.hits.some(h => h.id.startsWith('board:replay-card:')), false, 'no hardcoded per-card replay button');
        await d.clickHit('board:replay-scene', { touch: true });
        const ledgerRew = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene' && window.__uiHitDebug?.().scenePlayer?.isReplay === true`, 4000, 'E1 immediate shoot-ledger replay');
        assert.equal(ledgerRew.scenePlayer.actionId, 'shoot-ledger');
        assert.deepEqual(ledgerRew.scenePlayer.feedback, ['耗时 1 · 用纸 1 张 · 余 4 张']);
        await sleep(140);
        await d.clickHit('scene-play:skip', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal'`, 4000, 'E1 back to board after shoot-ledger replay');
        assert.equal(await readSaveWrites(d), 0, 'replaying shoot-ledger writes 0 times');
        assert.equal((await d.dbg()).cameraUsesLeft, 4, 'replaying shoot-ledger spends 0 film');
        await d.clickHit('modal-close', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'E1 closed post-shoot-ledger board');

        // 4. Continue broker -> lodging -> show-contract -> switch to 844x390 landscape -> shoot-contract (EXACTLY 1 write!)
        await doRealAction(d, 'clerk', 'trace-ticket', { touch: true });
        await doRealAction(d, 'register', 'check-seal', { touch: true });
        await travelRealMap(d, 'lodging', { touch: true });
        // Before show-contract, shoot-contract is locked
        await d.clickHit('scene:contract', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().radialTarget === 'contract'`, 4000, 'E1 pre-show contract radial');
        assert.equal((await d.dbg()).hits.find(h => h.id === 'radial:shoot-contract')?.disabled, true, 'cannot shoot contract before hero unfolds it');
        await d.clickHit('radial:dismiss', { touch: true });

        await doRealAction(d, 'contract', 'show-contract', { touch: true });
        await d.setViewport({ width: 844, height: 390, mobile: true, hasTouch: true });
        await d.waitUntil(`window.__uiHitDebug?.().renderProjection?.cssWidth === 844`, 4000, 'E1 switched 844x390');
        await d.clickHit('item:camera-1', { touch: true });
        await d.clickHit('scene:contract', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().radialTarget === 'contract'`, 4000, 'E1 contract radial 844');
        await resetSaveWrites(d);
        await d.clearTextLog();
        await d.clickHit('radial:shoot-contract', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'E1 confirm shoot-contract');
        const contractConfirmLog = await d.readTextLog();
        assert.ok(contractConfirmLog.allRendered.includes('4/5') && contractConfirmLog.allRendered.includes('勇者手中的原契'), 'E1 confirm shows 4/5 & contract target');
        await d.clickHit('confirm-ok', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 5000, 'E1 shoot-contract scene');
        assert.equal(await readSaveWrites(d), 1, 'shoot-contract writes localStorage exactly ONCE');
        const contractShotGeom844 = await assertNarrowPortraitOrThoughtScene(d, 'E1-shoot-contract-844x390', {
          expectStyle: 'thought',
          expectSpeakerId: 'investigator',
          expectBeatText: '他手指旁边，三两的约款和签名都看得清。',
          expectFeedback: '耗时 1 · 用纸 1 张 · 余 3 张',
        });
        await sleep(140);
        await d.clickHit('scene-play:skip', { touch: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'E1 after shoot-contract');
        assert.equal(await readSaveWrites(d), 1, 'skipping shoot-contract causes 0 extra writes');
        assert.equal(st.cameraUsesLeft, 3);
        assert.deepEqual(st.verifiedSources, [], 'both photos still grant 0 identity sources');

        // 5. Reload right after shoot-contract: 0 writes, no auto-replay, film 3/5 preserved -> then open Narrow 844x390 Clue Board:
        //    verify same-source stacking + generic `board:replay-scene` replays latest shoot-contract (`余 3 张`) at 0 writes / 0 film!
        const savedMid = await d.evalJs(`localStorage.getItem(${JSON.stringify(V04_SAVE_KEY)})`);
        await ctx.pageCdp.send('Page.reload', { ignoreCache: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true`, 6000, 'E1 reloaded after shoot-contract');
        assert.equal(st.cameraUsesLeft, 3);
        assert.equal(await d.evalJs(`localStorage.getItem(${JSON.stringify(V04_SAVE_KEY)})`), savedMid, 'reload does not rewrite save');

        await resetSaveWrites(d);
        await d.clickHit('journal', { touch: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal' && window.__uiHitDebug?.().boardState != null`, 4000, 'E1 post-reload narrow 844 board');
        if (st.boardState.activeLaneId !== 'account') {
          await d.clickHit('board:lane:account', { touch: true });
          st = await d.waitUntil(`window.__uiHitDebug?.().boardState?.activeLaneId === 'account'`, 4000, 'E1 account lane');
        }
        assert.equal(st.boardState.cards.some(c => c.id === 'receipt-verified'), false, 'photo-ledger alone does not prove payment');
        const payCardsPre = st.boardState.cards.filter(c => c.stackId === 'payment-ledger');
        assert.deepEqual(payCardsPre.map(c => [c.id, c.derivedFrom]), [['ledger-read', null], ['photo-ledger', 'ledger-read']]);
        const ctrCardsPre = st.boardState.cards.filter(c => c.stackId === 'original-contract');
        assert.deepEqual(ctrCardsPre.map(c => [c.id, c.derivedFrom]), [['contract-terms', null], ['photo-contract', 'contract-terms']]);
        assert.equal(st.boardState.canReplay, true, 'post-reload latest shoot-contract is replayable via generic board:replay-scene');
        await d.clickHit('board:replay-scene', { touch: true });
        const postReloadShotRew = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene' && window.__uiHitDebug?.().scenePlayer?.isReplay === true`, 4000, 'E1 post-reload shoot-contract replay');
        assert.equal(postReloadShotRew.scenePlayer.actionId, 'shoot-contract');
        assert.deepEqual(postReloadShotRew.scenePlayer.feedback, ['耗时 1 · 用纸 1 张 · 余 3 张']);
        assert.equal(postReloadShotRew.cameraUsesLeft, 3, 'live view.box still shows 3/5');
        await sleep(140);
        await d.clickHit('scene-play:skip', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal'`, 4000, 'E1 back to board after post-reload replay');
        assert.equal(await readSaveWrites(d), 0, 'opening board & post-reload replay writes 0 times');
        await d.clickHit('modal-close', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'E1 closed board');

        // 6. Complete identity -> show-ledger-photo (EXACTLY 1 write, 3 hero dialogue beats on 844x390, 0 film cost, never duplicates or adds film!)
        await doRealAction(d, 'hero', 'compare-archive', { touch: true });
        await doRealAction(d, 'hero', 'read-wrist', { touch: true });
        await travelRealMap(d, 'clinic', { touch: true });
        await doRealAction(d, 'medic', 'check-clinic', { touch: true });
        await travelRealMap(d, 'lodging', { touch: true });
        await doRealAction(d, 'hero', 'confirm-identity', { touch: true });

        await resetSaveWrites(d);
        await d.clickHit('scene:hero', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().radialTarget === 'hero'`, 4000, 'E1 hero show-ledger-photo radial');
        await d.clickHit('radial:show-ledger-photo', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'E1 confirm show-ledger-photo');
        await d.clickHit('confirm-ok', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 5000, 'E1 show-ledger-photo scene');
        assert.equal(await readSaveWrites(d), 1, 'show-ledger-photo writes localStorage exactly ONCE');
        const showPhotoGeom844 = await assertNarrowPortraitOrThoughtScene(d, 'E1-show-ledger-photo-844x390-beat0', {
          expectStyle: 'overhead-speech',
          expectSpeakerId: 'hero',
          expectBeatText: '相片里这个收讫手印是我的。',
          expectFeedback: null,
        });
        assert.equal((await d.dbg()).scenePlayer.speakerLabel, '勇者');
        const showBeats = await advanceAllBeats(d, { touch: true });
        assert.deepEqual(showBeats.map(b => b.text), [
          '相片里这个收讫手印是我的。',
          '我拿到一两银子。',
          '辛七那一栏给的是票。',
        ]);
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'E1 after show-ledger-photo');
        assert.equal(await readSaveWrites(d), 1, 'advancing show-ledger-photo causes 0 extra writes');
        assert.equal(st.cameraUsesLeft, 3, 'show-ledger-photo spends 0 film');

        // 8. Finish B both-photos -> 23h, parTime 15, score 74, WITH contract photo note, handover uses paper original!
        await doRealAction(d, 'contract', 'agree-price', { touch: true });
        await travelRealMap(d, 'clinic', { touch: true });
        await travelRealMap(d, 'market', { touch: true });
        await doRealAction(d, 'scale', 'invite-parties', { touch: true });
        await d.clickHit('scene:scale', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().radialTarget === 'scale'`, 4000, 'E1 scale radial');
        await d.clickHit('radial:settle-two', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'E1 settle-two confirm');
        await d.clickHit('confirm-ok', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 5000, 'E1 settle-two scene');
        await sleep(140);
        await d.clickHit('scene-play:skip', { touch: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'complete'`, 5000, 'E1 settle-two complete');
        assert.equal(st.elapsed, 23);
        assert.equal(st.parTime, 15);
        assert.equal(st.cameraUsesLeft, 3);
        assert.equal(st.settlementColumns.find(c => c.id === 'totalScore').valueText, '74');
        assert.deepEqual(st.settlementNotes, ['已留存契文影像，可供复查']);
        assert.deepEqual(st.handoverSteps.slice(0, 2).map(s => s.label), ['勇者展开原契', '公秤员读约款']);
        assert.deepEqual(errors, [], 'zero console/page errors on E1');

        report.s3CameraBothPhotosNarrowAndReplay = {
          ok: true,
          elapsed: st.elapsed,
          parTime: st.parTime,
          score: st.settlementColumns.find(c => c.id === 'totalScore').valueText,
          cameraUsesLeft: st.cameraUsesLeft,
          notes: st.settlementNotes,
          immediateLedgerReplayAndPostReloadContractReplayZeroWrite: true,
          narrowGeoms: {
            shootLedger390x844: ledgerShotGeom390,
            shootContract844x390: contractShotGeom844,
            showLedgerPhoto844x390: showPhotoGeom844,
          },
        };
      } finally {
        await ctx.close();
      }
    }

    // --- E2: Fixed-B Ledger-Photo-Only (22h / 76pts, NO notes, saves 4h travel - 1h photo = net 3h vs 25h empty-handed) ---
    {
      const ctx = await openContext(browserCdp, baseUrl, browserPort, '/index.html?desire=self-interested');
      const { driver: d, errors } = ctx;
      try {
        await d.setViewport({ width: 1440, height: 810, mobile: false, hasTouch: false });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true`, 8000, 'E2 ready');

        await doRealAction(d, 'kit', 'equip-camera');
        await travelRealMap(d, 'witch');
        await doRealAction(d, 'witch', 'ask-witch');
        await travelRealMap(d, 'broker');
        await doRealAction(d, 'ledger', 'read-ledger');
        await d.clickHit('item:camera-1');
        await doRealAction(d, 'ledger', 'shoot-ledger');
        await doRealAction(d, 'clerk', 'trace-ticket');
        await doRealAction(d, 'register', 'check-seal');
        await travelRealMap(d, 'lodging');
        await doRealAction(d, 'contract', 'show-contract');
        await doRealAction(d, 'hero', 'compare-archive');
        await doRealAction(d, 'hero', 'read-wrist');
        await travelRealMap(d, 'clinic');
        await doRealAction(d, 'medic', 'check-clinic');
        await travelRealMap(d, 'lodging');
        await doRealAction(d, 'hero', 'confirm-identity');
        await doRealAction(d, 'hero', 'show-ledger-photo');
        await doRealAction(d, 'contract', 'agree-price');
        await travelRealMap(d, 'clinic');
        await travelRealMap(d, 'market');
        await doRealAction(d, 'scale', 'invite-parties');
        await d.clickHit('scene:scale');
        await d.waitUntil(`window.__uiHitDebug?.().radialTarget === 'scale'`, 4000, 'E2 scale radial');
        await d.clickHit('radial:settle-two');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'E2 settle-two confirm');
        await d.clickHit('confirm-ok');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 5000, 'E2 settle-two scene');
        await sleep(140);
        await d.clickHit('scene-play:skip');
        const st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'complete'`, 5000, 'E2 settle-two complete');
        assert.equal(st.elapsed, 22);
        assert.equal(st.parTime, 15);
        assert.equal(st.cameraUsesLeft, 4);
        assert.equal(st.settlementColumns.find(c => c.id === 'totalScore').valueText, '76');
        assert.deepEqual(st.settlementNotes, [], 'ledger-photo-only omits contract photo note');
        assert.deepEqual(errors, [], 'zero console/page errors on E2');

        report.s3CameraLedgerOnlyDesktop = {
          ok: true,
          elapsed: st.elapsed,
          parTime: st.parTime,
          score: st.settlementColumns.find(c => c.id === 'totalScore').valueText,
          cameraUsesLeft: st.cameraUsesLeft,
          notes: st.settlementNotes,
        };
      } finally {
        await ctx.close();
      }
    }

    // --- E3: S3 Final-Hour (elapsed=39): shoot-contract rejected (insufficientTime, 0 film/time/scene) & show-ledger-photo -> direct failed report ---
    {
      const legacyS3 = JSON.parse(await fs.readFile(LEGACY_S3_FIXTURE_PATH, 'utf8'));
      const buildLateCameraSave = () => {
        let s = loadV04DesireSave(JSON.stringify(legacyS3.active), 'self-interested');
        assert.ok(s);
        const step = id => {
          const raw = v04DesireView(s);
          const act = raw.actions.find(a => a.id === id);
          assert.ok(act && act.enabled, `late camera step ${id}`);
          const res = v04DesireDispatch(s, buildV03Command(raw, act));
          assert.equal(res.ok, true);
          s = res.state;
        };
        step('show-contract');
        while (s.elapsed < 39) step('show-contract');
        assert.equal(s.elapsed, 39);
        assert.equal(s.position, 'lodging');
        return s;
      };
      const lateCamSave = buildLateCameraSave();
      const ctx = await openContext(browserCdp, baseUrl, browserPort, '/index.html');
      const { driver: d, errors } = ctx;
      try {
        await d.setViewport({ width: 1440, height: 810, mobile: false, hasTouch: false });
        await d.waitUntil(`window.__uiHitDebug?.().inputReady === true`, 6000, 'E3 bootstrap');
        await d.evalJs(`(() => {
          localStorage.setItem(${JSON.stringify(V04_SAVE_KEY)}, ${JSON.stringify(JSON.stringify(lateCamSave))});
          localStorage.removeItem(${JSON.stringify(V04_HOME_KEY)});
        })()`);
        await ctx.pageCdp.send('Page.navigate', { url: baseUrl + '/index.html?desire=self-interested' });
        let st = await d.waitUntil(
          `window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().elapsed === 39 && window.__uiHitDebug?.().inputReady === true`,
          8000,
          'E3 loaded late camera save'
        );
        const filmBefore = st.cameraUsesLeft;
        assert.equal(filmBefore, 4);

        // 1. shoot-contract at elapsed=39 is disabled (insufficientTime), preserves film & elapsed, opens no scene
        await resetSaveWrites(d);
        await d.clickHit('item:camera-1');
        await d.clickHit('scene:contract');
        await d.waitUntil(`window.__uiHitDebug?.().radialTarget === 'contract'`, 4000, 'E3 contract radial at 39');
        const deniedShot = (await d.dbg()).hits.find(h => h.id === 'radial:shoot-contract');
        assert.equal(deniedShot?.disabled, true, 'shoot-contract disabled at elapsed=39');
        assert.ok(deniedShot?.disabledReason?.includes('剩余时间不足'), 'shows insufficientTime reason');
        await d.clickHit('radial:dismiss');
        assert.equal(await readSaveWrites(d), 0);
        assert.equal((await d.dbg()).cameraUsesLeft, 4);
        assert.equal((await d.dbg()).elapsed, 39);

        // 2. show-ledger-photo at elapsed=39 -> commits 39->40 -> direct failed report (NO scene, NO receipt-verified, film preserved!)
        await d.clickHit('scene:hero');
        await d.waitUntil(`window.__uiHitDebug?.().radialTarget === 'hero'`, 4000, 'E3 hero radial at 39');
        await d.clickHit('radial:show-ledger-photo');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'E3 confirm show-ledger-photo at 39');
        await d.clickHit('confirm-ok');
        st = await d.waitUntil(
          `window.__uiHitDebug?.().dialogKind === 'failed' || window.__uiHitDebug?.().dialogKind === 'v04-scene'`,
          5000,
          'E3 expired outcome'
        );
        assert.equal(st.dialogKind, 'failed', 'show-ledger-photo exhaustion jumps directly to failed report, never v04-scene');
        assert.equal(st.elapsed, 40);
        assert.equal(st.cameraUsesLeft, 4, 'exhaustion preserves film');
        assert.equal(st.canReplaySettlement, false);
        const savedExp = JSON.parse(await d.evalJs(`localStorage.getItem(${JSON.stringify(V04_SAVE_KEY)})`));
        assert.equal(savedExp.phase, 'failed');
        assert.equal(savedExp.evidence.includes('receipt-verified'), false, 'exhaustion adds no receipt-verified');
        assert.equal(savedExp.report, null);

        // 3. Also verify legacy S3 active save upgrades cleanly, preserves 4/5 film & payment-ledger stack,
        //    and after taking a new shot on the upgraded save, generic `board:replay-scene` replays latest shot at 0 writes!
        await d.evalJs(`(() => {
          localStorage.setItem(${JSON.stringify(V04_SAVE_KEY)}, ${JSON.stringify(JSON.stringify(legacyS3.active))});
          localStorage.removeItem(${JSON.stringify(V04_HOME_KEY)});
        })()`);
        await ctx.pageCdp.send('Page.navigate', { url: baseUrl + '/index.html?desire=self-interested' });
        st = await d.waitUntil(
          `window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().position === 'lodging' && window.__uiHitDebug?.().inputReady === true`,
          8000,
          'E3 legacyS3.active loaded'
        );
        assert.equal(st.cameraUsesLeft, 4);
        await doRealAction(d, 'contract', 'show-contract');
        await d.clickHit('item:camera-1');
        await doRealAction(d, 'contract', 'shoot-contract');
        assert.equal((await d.dbg()).cameraUsesLeft, 3);
        await resetSaveWrites(d);
        await d.clickHit('journal');
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'journal' && window.__uiHitDebug?.().boardState != null`, 4000, 'E3 legacyS3.active board');
        assert.equal(st.boardState.canReplay, true, 'upgraded legacy active save replays latest scene via generic board:replay-scene');
        await d.clickHit('board:replay-scene');
        const legRep = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene' && window.__uiHitDebug?.().scenePlayer?.isReplay === true`, 4000, 'E3 legacy active latest shoot replay');
        assert.equal(legRep.scenePlayer.actionId, 'shoot-contract');
        assert.deepEqual(legRep.scenePlayer.feedback, ['耗时 1 · 用纸 1 张 · 余 3 张']);
        assert.equal(await readSaveWrites(d), 0);
        assert.deepEqual(errors, [], 'zero console/page errors on E3');

        report.s3LateExhaustionAndLegacyActive = {
          ok: true,
          shootContractAt39Denied: true,
          showLedgerPhotoAt39FailedDirect: true,
          legacyActiveUpgradedAndReplayedLatestZeroWrite: true,
        };
      } finally {
        await ctx.close();
      }
    }

    // =========================================================================
    // PATH F: S4 Data-Driven Backdrop & Non-Fabricated Handover Steps in Real Chrome
    //         - Synthetic "当班复秤员"独自复秤: canvas shows ONLY declared text/person, ZERO "双方"/"公秤员"/scale
    //         - Empty (`[]`) & omitted `handoverSteps`: settlement renders ZERO default 5 steps on canvas
    // =========================================================================
    {
      const ctx = await openContext(browserCdp, baseUrl, browserPort, '/s4-synth/index.html?desire=self-interested');
      const { driver: d, errors } = ctx;
      try {
        await d.setViewport({ width: 1440, height: 810, mobile: false, hasTouch: false });
        let st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true`, 8000, 'Path F ready');

        // 1. Trigger reweigh-alone -> initial playback uses declared scene.backdrop ONLY
        await d.clickHit('scene:reweigher');
        await d.waitUntil(`window.__uiHitDebug?.().radialTarget === 'reweigher'`, 4000, 'F reweigher radial');
        await d.clickHit('radial:reweigh-alone');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'F confirm reweigh-alone');
        await d.clickHit('confirm-ok');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 5000, 'F initial reweigh-alone scene');

        const assertSyntheticCanvas = async (label, { narrow = false } = {}) => {
          await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene' && window.__uiHitDebug?.().scenePlayer?.revealed === true`, 4000, `${label}: beat revealed`);
          await d.clearTextLog();
          const log = await d.readTextLog();
          const cur = await d.dbg();
          assert.equal(cur.dialogKind, 'v04-scene', `${label}: v04-scene active`);
          assert.equal(cur.playbackBackdrop?.areaDescription, '当班复秤员独自在案前复秤。', `${label}: declared backdrop description`);
          assert.deepEqual(
            (cur.playbackBackdrop?.worldHotspots ?? []).map(h => h.id),
            ['reweigher'],
            `${label}: ONLY declared hotspot rendered (no invented scale/exits)`
          );
          assert.ok(log.allRendered.includes('当班复秤员独自在案前复秤。'), `${label}: canvas draws declared stage description`);
          assert.ok(log.allRendered.includes('当班复秤员'), `${label}: canvas draws declared speaker nameplate`);
          assert.ok(log.allRendered.includes('我独自复核过砝码'), `${label}: canvas draws beat text`);
          for (const forbidden of ['双方', '公秤员', '公秤与值秤员', '值秤员', '勇者', '魔女', '已完成独立复秤检验']) {
            assert.equal(log.allRendered.includes(forbidden), false, `${label}: canvas MUST NOT invent or leak "${forbidden}"`);
          }
          assertOverheadStageClearance(cur, label, { expectedSpeaker: 'reweigher', requireScale: false, narrow });
        };

        await assertSyntheticCanvas('F-initial-1440x810', { narrow: false });
        // Also verify 844x390 landscape on synthetic custom speaker!
        await d.setViewport({ width: 844, height: 390, mobile: true, hasTouch: true });
        await d.waitUntil(`window.__uiHitDebug?.().renderProjection?.cssWidth === 844`, 4000, 'F 844x390 landscape');
        await assertSyntheticCanvas('F-initial-844x390', { narrow: true });
        await d.setViewport({ width: 1440, height: 810, mobile: false, hasTouch: false });
        await d.waitUntil(`window.__uiHitDebug?.().renderProjection?.mode === 'logical'`, 4000, 'F restore 1440x810');

        // 2. Skip to report (`handoverSteps: []`): MUST NOT render default 5 handover steps!
        await sleep(140);
        await d.clickHit('scene-play:skip');
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'complete'`, 5000, 'F complete empty-steps');
        const assertNoDefaultHandoverStepsOnCanvas = async label => {
          await d.clearTextLog();
          const log = await d.readTextLog();
          const cur = await d.dbg();
          assert.equal(cur.handoverSteps, null, `${label}: handoverSteps is null`);
          assert.equal(cur.settlementLayout?.handoverBox, null, `${label}: handoverBox is null`);
          for (const forbidden of ['展开原契', '读条款', '银子上秤', '先收银后交契', '自愿送返', '公秤当场见证交割顺序']) {
            assert.equal(log.allRendered.includes(forbidden), false, `${label}: canvas MUST NOT fabricate "${forbidden}"`);
          }
        };
        await assertNoDefaultHandoverStepsOnCanvas('F-empty-handoverSteps-array');

        // 3. Reload -> cold-start rewatch still shows ONLY declared "当班复秤员" & "独自在案前复秤" (no 双方/公秤员/scale)
        await ctx.pageCdp.send('Page.reload', { ignoreCache: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'complete' && window.__uiHitDebug?.().inputReady === true`, 6000, 'F reloaded complete');
        await assertNoDefaultHandoverStepsOnCanvas('F-reloaded-empty-handoverSteps');
        await d.clickHit('v04:settlement-replay');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene' && window.__uiHitDebug?.().scenePlayer?.isReplay === true`, 4000, 'F cold rewatch');
        await assertSyntheticCanvas('F-cold-rewatch-1440x810', { narrow: false });
        await sleep(140);
        await d.clickHit('scene-play:skip');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'complete'`, 4000, 'F back to complete');

        // 4. Omitted (missing) `handoverSteps` property in report -> ALSO renders ZERO default 5 steps on canvas!
        await d.evalJs(`(() => {
          const k = ${JSON.stringify(V04_SAVE_KEY)};
          const cur = JSON.parse(localStorage.getItem(k));
          cur.mode = 'missing-steps';
          localStorage.setItem(k, JSON.stringify(cur));
        })()`);
        await ctx.pageCdp.send('Page.reload', { ignoreCache: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'complete' && window.__uiHitDebug?.().inputReady === true`, 6000, 'F reloaded missing-steps');
        await assertNoDefaultHandoverStepsOnCanvas('F-omitted-handoverSteps');

        // 5. Explicit empty `backdrop.hotspots: []` from a pre-action explore scene WITH non-empty 校准秤 + 当班复秤员
        //    AND custom `handoverSteps: ['校准零点', '记录偏差']`:
        //    - Initial playback (with populated pre-action priorBackdrop) & post-reload cold rewatch MUST render ONLY empty table (`worldHotspots: []`)!
        //    - Settled report MUST render generic "现场步骤" + custom steps and NEVER old Desire header copy!
        await d.evalJs(`(() => {
          localStorage.removeItem(${JSON.stringify(V04_SAVE_KEY)});
          localStorage.removeItem(${JSON.stringify(V04_HOME_KEY)});
        })()`);
        await ctx.pageCdp.send('Page.reload', { ignoreCache: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().inputReady === true`, 8000, 'F2 explore ready');
        // Verify pre-action explore scene really renders both 校准秤 and 当班复秤员 so priorBackdrop is non-empty!
        await d.clearTextLog();
        const preExploreLog = await d.readTextLog();
        assert.ok(preExploreLog.allRendered.includes('校准秤'), 'F2 pre-action explore draws 校准秤');
        assert.ok(preExploreLog.allRendered.includes('当班复秤员'), 'F2 pre-action explore draws 当班复秤员');

        await d.clickHit('scene:calibration-scale');
        await d.waitUntil(`window.__uiHitDebug?.().radialTarget === 'calibration-scale'`, 4000, 'F2 calibration-scale radial');
        await d.clickHit('radial:clear-table');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'confirm'`, 4000, 'F2 confirm clear-table');
        await d.clickHit('confirm-ok');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 5000, 'F2 initial clear-table scene');

        const assertEmptyTableCanvas = async label => {
          await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene' && window.__uiHitDebug?.().scenePlayer?.revealed === true`, 4000, `${label}: beat revealed`);
          await d.clearTextLog();
          const log = await d.readTextLog();
          const cur = await d.dbg();
          assert.equal(cur.dialogKind, 'v04-scene', `${label}: v04-scene active`);
          assert.equal(cur.playbackBackdrop?.areaDescription, '清点已毕，案台空置。', `${label}: declared empty-table description`);
          assert.deepEqual(cur.playbackBackdrop?.worldHotspots ?? [], [], `${label}: explicit hotspots: [] draws ZERO props/scale/NPC/exits`);
          assert.ok(log.allRendered.includes('清点已毕，案台空置。'), `${label}: canvas draws empty-table description`);
          assert.ok(log.allRendered.includes('秤具与人员都已撤离，案台彻底空出。'), `${label}: canvas draws beat text`);
          for (const forbidden of ['校准秤', '当班复秤员', '侧廊方向', '出口', '公秤', '双方', '勇者', '魔女', '行动前案台', '已完成校准与偏差登记']) {
            assert.equal(log.allRendered.includes(forbidden), false, `${label}: empty-table canvas MUST NOT draw "${forbidden}"`);
          }
        };

        await assertEmptyTableCanvas('F2-initial-with-priorBackdrop');

        await sleep(140);
        await d.clickHit('scene-play:skip');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'complete'`, 5000, 'F2 complete custom-steps');

        const assertCustomStepsReportCanvas = async label => {
          await d.clearTextLog();
          const log = await d.readTextLog();
          const cur = await d.dbg();
          assert.deepEqual((cur.handoverSteps ?? []).map(s => s.label), ['校准零点', '记录偏差'], `${label}: custom handoverSteps preserved`);
          assert.ok(cur.settlementLayout?.handoverBox != null, `${label}: handoverBox rendered`);
          assert.ok(log.allRendered.includes('现场步骤'), `${label}: canvas draws generic 现场步骤 header`);
          assert.ok(log.allRendered.includes('1. 校准零点'), `${label}: canvas draws custom step 1`);
          assert.ok(log.allRendered.includes('2. 记录偏差'), `${label}: canvas draws custom step 2`);
          for (const forbidden of ['公秤当场见证交割顺序', '原契由本人持至', '收足现银', '不做小游戏', '重看交割现场', '自愿送返']) {
            assert.equal(log.allRendered.includes(forbidden), false, `${label}: custom report MUST NOT draw "${forbidden}"`);
          }
        };

        await assertCustomStepsReportCanvas('F2-initial-custom-steps-report');

        // Reload -> cold-start rewatch from report still draws empty table ONLY & report still uses generic "现场步骤"
        await ctx.pageCdp.send('Page.reload', { ignoreCache: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'complete' && window.__uiHitDebug?.().inputReady === true`, 6000, 'F2 reloaded complete');
        await assertCustomStepsReportCanvas('F2-reloaded-custom-steps-report');
        await d.clickHit('v04:settlement-replay');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene' && window.__uiHitDebug?.().scenePlayer?.isReplay === true`, 4000, 'F2 cold rewatch');
        await assertEmptyTableCanvas('F2-cold-rewatch-empty-table');
        await sleep(140);
        await d.clickHit('scene-play:skip');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'complete'`, 4000, 'F2 back to complete');
        assert.deepEqual(errors, [], 'zero console/page errors on Path F');

        report.s4DataDrivenBackdropAndNoDefaultSteps = {
          ok: true,
          syntheticCustomSpeakerVerifiedOn1440And844: true,
          coldRewatchMatchesInitialDeclaredBackdrop: true,
          emptyAndOmittedHandoverStepsOmitRibbon: true,
          explicitEmptyHotspotsVerifiedInitialAndColdRewatch: true,
          customHandoverStepsUseGenericHeader: true,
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
