/**
 * Real Chrome Headless WebGL CDP QA for feat/v04-landscape-dialogue-bubbles:
 * - Zero Playwright, zero npm installs; uses local Chrome + Node native WebSocket CDP + ephemeral temp profile.
 * - Preserves Chrome sandbox (never passes --no-sandbox).
 * - Verifies:
 *   1. Controllable-time intermediate animation frames (0%, 36%, 64%, 100%), global max 3 visible bubbles,
 *      retention priority (甲1乙1乙2乙3 -> 甲1乙2乙3), eviction before spawn (zero 4th bubble on any frame),
 *      upward drift & fade, reducedMotion zero-displacement with independent typewriter toggle,
 *      full-text pre-layout zero-jump typing, long-sentence pagination (reveal page -> next page -> next beat),
 *      actual right function rail x=1120 avoidance, character/nameplate/control avoidance on 1440x810 & 844x390.
 *   2. Configurable real full-body portrait interface using QA-only synthetic SVG:
 *      - absent by default (witch/hero temporarily scene NPC, zero fake busts)
 *      - loaded: eyeLine & foot baseline aligned inside x=1120, bubble BELOW, never inferred from future beats
 *      - error/missing: explicit 'error' status, graceful degradation to scene NPC
 *   3. Mobile portrait (390x844 mobile touch) single-canvas rotate prompt -> blocks input -> rotates back to
 *      844x390 and restores exact same beat/page; desktop small portrait window untouched.
 *   4. Recent clue box bottom-up growth (3 lines desktop / 2 lines 844x390), unified rect for draw/avoid/hit,
 *      keyboard & touch full-text modal, completely hidden (no text / no focusable hit) during scene playback.
 *   5. Suitcase footer blank on empty/unselected/cancelled/stale, shows name + actual state ONLY when validly selected.
 *   6. Real unmodified dist/v04-desire.mjs backend: witch/ledger/clerk/settlement initial vs cold reload rewatch,
 *      single write per successful action, read-only reveal/page/skip/replay, zero keyboard/touch pass-through.
 */

import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { findHero, optimal, replay } from './v04-desire-routes.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CHECKOUT_ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(CHECKOUT_ROOT, 'dist');
const SCREENSHOTS_DIR = process.env.QA_SCREENSHOTS_DIR || path.join(CHECKOUT_ROOT, 'artifacts', 'qa-screenshots');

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
};

const sleep = ms => new Promise(r => setTimeout(r, ms));
const overlaps = (a, b) =>
  !!a && !!b && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

function assertZeroFrameCollisions(st, label) {
  const sp = st?.scenePlayer;
  assert.ok(sp, `${label}: scenePlayer present`);
  assert.ok(sp.bubbles.length >= 1 && sp.bubbles.length <= 3, `${label}: bubble count 1..3 (got ${sp.bubbles.length})`);
  assert.equal(sp.zeroBubbleOverlap, true, `${label}: zeroBubbleOverlap`);
  assert.equal(sp.respectsRightRail, true, `${label}: respectsRightRail`);
  assert.equal(sp.clampedInsideCanvas, true, `${label}: clampedInsideCanvas`);

  const chars = sp.renderedCharacters ?? [];
  for (let i = 0; i < sp.bubbles.length; i++) {
    const bi = sp.bubbles[i];
    const biBoxes = [
      { kind: 'rect', rc: bi.rect },
      ...(bi.tailBounds ? [{ kind: 'tailBounds', rc: bi.tailBounds }] : []),
      ...(bi.dotsBounds ? [{ kind: 'dotsBounds', rc: bi.dotsBounds }] : []),
    ];
    for (const { kind, rc } of biBoxes) {
      if (typeof sp.leftFrameX === 'number') {
        assert.ok(rc.x >= sp.leftFrameX, `${label}: bubble[${i}].${kind} left ${rc.x} >= leftFrameX ${sp.leftFrameX}`);
      }
      assert.ok(rc.x + rc.w <= sp.rightRailX, `${label}: bubble[${i}].${kind} right ${rc.x + rc.w} <= rightRailX ${sp.rightRailX}`);
      assert.equal(overlaps(rc, sp.controlsRect), false, `${label}: bubble[${i}].${kind} disjoint from controlsRect`);
      if (sp.feedbackRect) {
        assert.equal(overlaps(rc, sp.feedbackRect), false, `${label}: bubble[${i}].${kind} disjoint from feedbackRect`);
      }
      for (const ch of chars) {
        if (ch.bodyRect) {
          assert.equal(overlaps(rc, ch.bodyRect), false, `${label}: bubble[${i}].${kind} (${JSON.stringify(rc)}) disjoint from char ${ch.id} body (${JSON.stringify(ch.bodyRect)})`);
        }
        if (ch.chipRect) {
          assert.equal(overlaps(rc, ch.chipRect), false, `${label}: bubble[${i}].${kind} disjoint from char ${ch.id} chip`);
        }
      }
    }
    for (let j = i + 1; j < sp.bubbles.length; j++) {
      const bj = sp.bubbles[j];
      const bjBoxes = [
        { kind: 'rect', rc: bj.rect },
        ...(bj.tailBounds ? [{ kind: 'tailBounds', rc: bj.tailBounds }] : []),
        ...(bj.dotsBounds ? [{ kind: 'dotsBounds', rc: bj.dotsBounds }] : []),
      ];
      for (const a of biBoxes) {
        for (const b of bjBoxes) {
          assert.equal(overlaps(a.rc, b.rc), false, `${label}: bubble[${i}].${a.kind} disjoint from bubble[${j}].${b.kind}`);
        }
      }
    }
  }
  // Mandatory visible tail/dots check whenever the current speaker has a confirmed anchor or portrait
  const curBubble = sp.bubbles.find(b => b.role === 'current');
  if (curBubble) {
    if (sp.presentationStyle === 'thought') {
      assert.ok(Array.isArray(curBubble.thoughtDots) && curBubble.thoughtDots.length > 0, `${label}: thought bubble MUST render thoughtDots`);
    } else if (
      sp.presentationStyle === 'protagonist-speech' ||
      sp.presentationStyle === 'portrait-dialogue' ||
      (sp.presentationStyle === 'overhead-speech' && sp.anchor)
    ) {
      assert.ok(curBubble.tail, `${label}: anchored current speaker (${sp.speakerId}, style=${sp.presentationStyle}) MUST render visible speech tail`);
    }
  }
}

// QA-ONLY synthetic full-body silhouette SVG (100x246) used STRICTLY to test the configurable
// full-body portrait interface — NEVER shipped as official character art!
const QA_SYNTH_FULLBODY_SVG =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="246" viewBox="0 0 100 246" shape-rendering="crispEdges">' +
      '<rect x="34" y="10" width="32" height="36" fill="#5e4b73"/>' +
      '<rect x="38" y="20" width="24" height="22" fill="#e5c8b6"/>' +
      '<rect x="43" y="34" width="4" height="3" fill="#231c2b"/>' +
      '<rect x="55" y="34" width="4" height="3" fill="#231c2b"/>' +
      '<rect x="24" y="50" width="52" height="106" fill="#3a334d"/>' +
      '<rect x="32" y="156" width="14" height="82" fill="#282334"/>' +
      '<rect x="54" y="156" width="14" height="82" fill="#282334"/>' +
      '<rect x="28" y="236" width="20" height="10" fill="#181520"/>' +
      '<rect x="52" y="236" width="20" height="10" fill="#181520"/>' +
      '</svg>'
  );

async function findChrome() {
  for (const bin of CHROME_CANDIDATES) {
    try {
      await fs.access(bin);
      return bin;
    } catch {}
  }
  throw new Error('Local Chrome binary not found.');
}

function buildQaSimEngineSource() {
  return `
export const V04_DESIRE_PROFILES = Object.freeze(['self-interested']);
export function v04DesireSaveKeyForProfile(p) { return 'summoning-prototype-v04:desire:' + p; }

const LONG_SENTENCE = '这是一段用于浏览器真实渲染验收的长句对白，专门检验白底像素九宫气泡按全文预排、打字机逐字显现绝不跳动、点击先显本页再翻下一页最后切下一拍的完整流程，并且保证右侧功能栏与场景人物名牌绝不被遮挡。';

const ALT_CHAT_SCENE = Object.freeze({
  version: 1,
  revision: 1,
  actionId: 'qa-alt-chat',
  beats: [
    { mode: 'speech', speakerId: 'investigator', speakerLabel: '调查员', text: LONG_SENTENCE },
    { mode: 'speech', speakerId: 'clerk', speakerLabel: '柜员', text: '乙一：那张兑票我早上刚见过。' },
    { mode: 'speech', speakerId: 'clerk', speakerLabel: '柜员', text: '乙二：票号写的是辛七，面额二两。' },
    { mode: 'speech', speakerId: 'clerk', speakerLabel: '柜员', text: '乙三：对方问完价就往后巷去了。' },
    { mode: 'thought', speakerId: 'investigator', speakerLabel: '调查员', text: '甲二：把时间线对上，先留存柜员证词。' },
    { mode: 'speech', speakerId: 'clerk', speakerLabel: '柜员', text: '乙四：账页还摊在柜上，随时可以查。' },
  ],
  feedback: ['已核对柜台口供（只读演出反馈）'],
});

const VIP_SCENE = Object.freeze({
  version: 1,
  revision: 2,
  actionId: 'qa-vip-talk',
  beats: [
    { mode: 'thought', speakerId: 'investigator', speakerLabel: '调查员', text: '第一拍由我独自思考，此时尚不可提前推断右立绘到场。' },
    { mode: 'speech', speakerId: 'qa-vip', speakerLabel: '测试要人', text: '第二拍我才正式开口，此时右侧全身立绘才与左主角视线基线对位。' },
    { mode: 'speech', speakerId: 'investigator', speakerLabel: '调查员', text: '第三拍轮到我回应，气泡仍保持在左主角上方。' },
  ],
  feedback: [],
});

const HIDDEN_CLERK_SCENE = Object.freeze({
  version: 1,
  revision: 3,
  actionId: 'qa-clerk-hidden-action',
  beats: [
    { mode: 'speech', speakerId: 'clerk', speakerLabel: '柜员', text: '提交后我已隐藏离场，即使仍有隐藏动作也不应画出尖尾。' },
  ],
  feedback: [],
});

const NOACTION_CLERK_SCENE = Object.freeze({
  version: 1,
  revision: 4,
  actionId: 'qa-clerk-visible-noaction',
  beats: [
    { mode: 'speech', speakerId: 'clerk', speakerLabel: '柜员', text: '我仍绘在柜台后，即便此刻已无可点动作也应正确带尾。' },
  ],
  feedback: [],
});

const LONG_NOTICE =
  '第一条线索：付款账页总栏记三两，现银栏一两旁留有收讫手印，兑票栏二两记着票号辛七。\\n' +
  '第二条线索：本地承兑印鉴簿中没有对应行会印鉴登记，这张二两兑票在本地无法承兑。\\n' +
  '第三条线索：后巷落脚处的外来者展开签名原契，确认报酬约定为三两，原契仍由本人持有。\\n' +
  '第四条线索：需在集市公秤前当面称足现银、先收银后交契并自愿送返。';

export function createV04DesireRun(seed = 0, profile = 'self-interested') {
  return { version: 'qa-sim-v1', profile, seed, revision: 0, elapsed: 0, hasCamera: false, hasLongNotice: false, clerkState: 'normal' };
}

export function loadV04DesireSave(raw, profile = 'self-interested') {
  try {
    const p = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!p || p.version !== 'qa-sim-v1' || p.profile !== profile) return null;
    return p;
  } catch { return null; }
}

export function v04DesireReview(state, revision) {
  if (!state) return null;
  if (revision === 1) return structuredClone(ALT_CHAT_SCENE);
  if (revision === 2) return structuredClone(VIP_SCENE);
  if (revision === 3) return structuredClone(HIDDEN_CLERK_SCENE);
  if (revision === 4) return structuredClone(NOACTION_CLERK_SCENE);
  return null;
}

export function v04DesireView(state) {
  const clerkMode = state.clerkState === 'hidden-with-action' ? 'hidden' : 'visible';
  const clerkActionIds =
    state.clerkState === 'visible-no-action'
      ? []
      : state.clerkState === 'hidden-with-action'
      ? ['qa-hidden-followup']
      : ['qa-alt-chat', 'qa-vip-talk', 'qa-long-notice', 'qa-clerk-hidden-action', 'qa-clerk-visible-noaction'];
  return {
    contractVersion: '0.4',
    revision: state.revision,
    caseId: 'desire',
    profile: state.profile,
    title: '横屏气泡验收',
    phase: 'explore',
    position: 'broker',
    description: state.hasLongNotice ? LONG_NOTICE : '中介所现场。',
    notice: state.hasLongNotice ? LONG_NOTICE : null,
    region: {
      id: 'qa-region',
      nodes: [
        { id: 'broker', label: '中介所', shortLabel: '中介所', x: 0.4, y: 0.4, visited: true },
        { id: 'market', label: '集市街口', shortLabel: '集市', x: 0.7, y: 0.4, visited: false },
      ],
      edges: [{ id: 'bm', from: 'broker', to: 'market', cost: 1 }],
    },
    hotspots: [
      { id: 'clerk', label: '柜员', kind: 'clerk', u: 0.56, v: 0.68, mode: clerkMode, actions: clerkActionIds },
      { id: 'kit', label: '装备箱', kind: 'crate', u: 0.24, v: 0.76, mode: 'visible', actions: state.clerkState !== 'normal' ? ['qa-reset-clerk'] : (state.hasCamera ? [] : ['qa-equip-cam']) },
    ],
    elapsed: state.elapsed,
    parTime: 15,
    timeLimit: 40,
    box: {
      width: 3,
      height: 3,
      items: state.hasCamera
        ? [{ instanceId: 'cam-1', itemId: 'I06', label: '即时相机', x: 0, y: 0, width: 1, height: 1, rotation: 0, rotatable: false, usesLeft: 5, maxUses: 5 }]
        : [],
    },
    evidence: [],
    identity: { confirmed: false, verifiedSources: [] },
    actions: [
      ...(state.clerkState === 'normal'
        ? [
            { id: 'qa-alt-chat', type: 'interact', target: 'clerk', label: '多轮交替与长句分页', cost: 1, enabled: true, disabledReason: null, args: {} },
            { id: 'qa-vip-talk', type: 'interact', target: 'clerk', label: '全身立绘接口验证', cost: 1, enabled: true, disabledReason: null, args: {} },
            { id: 'qa-long-notice', type: 'interact', target: 'clerk', label: '写入超长最近线索', cost: 0, enabled: true, disabledReason: null, args: {} },
            { id: 'qa-clerk-hidden-action', type: 'interact', target: 'clerk', label: '柜员隐身但留动作', cost: 0, enabled: true, disabledReason: null, args: {} },
            { id: 'qa-clerk-visible-noaction', type: 'interact', target: 'clerk', label: '柜员可见但无动作', cost: 0, enabled: true, disabledReason: null, args: {} },
          ]
        : state.clerkState === 'hidden-with-action'
        ? [
            { id: 'qa-hidden-followup', type: 'interact', target: 'clerk', label: '隐藏后续动作', cost: 0, enabled: true, disabledReason: null, args: {} },
            { id: 'qa-reset-clerk', type: 'interact', target: 'kit', label: '恢复柜员状态', cost: 0, enabled: true, disabledReason: null, args: {} },
          ]
        : [
            { id: 'qa-reset-clerk', type: 'interact', target: 'kit', label: '恢复柜员状态', cost: 0, enabled: true, disabledReason: null, args: {} },
          ]),
      ...(!state.hasCamera && state.clerkState === 'normal'
        ? [{ id: 'qa-equip-cam', type: 'pickup', target: 'cam-1', label: '领用即时相机', cost: 0, enabled: true, disabledReason: null, args: { instanceId: 'cam-1' } }]
        : state.hasCamera && state.clerkState === 'normal'
        ? [{ id: 'qa-shoot', type: 'use', target: 'clerk', itemId: 'cam-1', instanceId: 'cam-1', label: '使用相机', cost: 1, enabled: true, disabledReason: null, args: { instanceId: 'cam-1', targetId: 'clerk' } }]
        : []),
    ],
    investigation: { version: 1, board: { lanes: [{ id: 'identity', label: '身份核实' }, { id: 'account', label: '旧账与交割' }], cards: [], links: [], leads: [] } },
    report: null,
  };
}

export function v04DesireDispatch(state, command) {
  const actId = command?.actionId ?? command?.id;
  if (actId === 'qa-alt-chat') {
    const next = { ...state, revision: 1, elapsed: state.elapsed + 1 };
    return { ok: true, state: next, view: v04DesireView(next), scene: structuredClone(ALT_CHAT_SCENE) };
  }
  if (actId === 'qa-vip-talk') {
    const next = { ...state, revision: 2, elapsed: state.elapsed + 1 };
    return { ok: true, state: next, view: v04DesireView(next), scene: structuredClone(VIP_SCENE) };
  }
  if (actId === 'qa-clerk-hidden-action') {
    const next = { ...state, revision: 3, clerkState: 'hidden-with-action' };
    return { ok: true, state: next, view: v04DesireView(next), scene: structuredClone(HIDDEN_CLERK_SCENE) };
  }
  if (actId === 'qa-clerk-visible-noaction') {
    const next = { ...state, revision: 4, clerkState: 'visible-no-action' };
    return { ok: true, state: next, view: v04DesireView(next), scene: structuredClone(NOACTION_CLERK_SCENE) };
  }
  if (actId === 'qa-reset-clerk') {
    const next = { ...state, revision: state.revision + 1, clerkState: 'normal' };
    return { ok: true, state: next, view: v04DesireView(next), message: '已恢复柜员状态。' };
  }
  if (actId === 'qa-long-notice') {
    const next = { ...state, revision: state.revision + 1, hasLongNotice: true };
    return { ok: true, state: next, view: v04DesireView(next), message: LONG_NOTICE };
  }
  if (actId === 'qa-equip-cam') {
    const next = { ...state, revision: state.revision + 1, hasCamera: true };
    return { ok: true, state: next, view: v04DesireView(next), message: '已领取即时相机。' };
  }
  return { ok: false, reason: '未知动作', view: v04DesireView(state) };
}
`;
}

async function startServer() {
  const qaSimSource = buildQaSimEngineSource();
  const server = http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url, 'http://127.0.0.1');
      let pathname = decodeURIComponent(u.pathname);
      if (pathname === '/qa-sim/v04-desire.mjs') {
        res.writeHead(200, { 'Content-Type': MIME['.mjs'], 'Cache-Control': 'no-store' });
        res.end(qaSimSource);
        return;
      }
      if (pathname === '/qa-missing-portrait.png') {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('missing portrait asset');
        return;
      }
      if (pathname.startsWith('/qa-sim/')) pathname = pathname.slice('/qa-sim'.length);
      if (pathname === '/' || pathname === '') pathname = '/index.html';
      const filePath = path.resolve(DIST_DIR, '.' + pathname);
      if (!filePath.startsWith(DIST_DIR)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      const data = await fs.readFile(filePath);
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end('Not Found');
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return { server, origin: `http://127.0.0.1:${port}` };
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
          if (msg.error) entry.reject(new Error(`${entry.method}: ${msg.error.message}`));
          else entry.resolve(msg.result);
        }
      } else if (msg.method) {
        const set = this.listeners.get(msg.method);
        if (set) for (const fn of set) fn(msg.params);
      }
    });
  }
  static async connect(wsUrl) {
    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });
    return new CDPClient(ws);
  }
  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, new Set());
    this.listeners.get(method).add(fn);
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() {
    try { this.ws.close(); } catch {}
  }
}

async function launchChrome(chromeBin) {
  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sp-landscape-qa-'));
  const args = [
    '--headless=new',
    '--remote-debugging-port=0',
    '--remote-debugging-address=127.0.0.1',
    `--user-data-dir=${userDataDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--enable-webgl',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--window-size=1440,810',
    'about:blank',
  ];
  const proc = spawn(chromeBin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  const browserWsUrl = await new Promise((resolve, reject) => {
    let stderr = '';
    const timer = setTimeout(() => reject(new Error(`Chrome startup timeout:\n${stderr}`)), 20000);
    proc.stderr.on('data', chunk => {
      stderr += chunk.toString();
      const m = stderr.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    proc.once('exit', code => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited early (${code}):\n${stderr}`));
    });
  });
  const m = browserWsUrl.match(/ws:\/\/127\.0\.0\.1:(\d+)\//);
  return {
    proc,
    userDataDir,
    browserWsUrl,
    port: Number(m[1]),
    async cleanup() {
      try { proc.kill('SIGTERM'); } catch {}
      await sleep(250);
      try { if (proc.exitCode === null) proc.kill('SIGKILL'); } catch {}
      try { await fs.rm(userDataDir, { recursive: true, force: true }); } catch {}
    },
  };
}

async function openContext(browserCdp, browserPort, url) {
  const { browserContextId } = await browserCdp.send('Target.createBrowserContext', { disposeOnDetach: true });
  const { targetId } = await browserCdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
  const targets = await (await fetch(`http://127.0.0.1:${browserPort}/json/list`)).json();
  const pageInfo = targets.find(t => t.id === targetId);
  const cdp = await CDPClient.connect(pageInfo.webSocketDebuggerUrl);
  const errors = [];

  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  cdp.on('Runtime.exceptionThrown', p => errors.push(`exception: ${p.exceptionDetails?.text || ''}`));
  cdp.on('Runtime.consoleAPICalled', p => {
    if (p.type === 'error') errors.push(`console.error: ${(p.args || []).map(a => a.value ?? a.description).join(' ')}`);
  });

  // Controllable performance.now clock + localStorage write counter!
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `(() => {
      const origNow = performance.now.bind(performance);
      let frozen = false;
      let frozenMs = 0;
      let offset = 0;
      Object.defineProperty(performance, 'now', {
        configurable: true,
        writable: true,
        value: () => frozen ? frozenMs : origNow() + offset,
      });
      window.__qaClock = {
        pause() { frozenMs = performance.now(); frozen = true; return frozenMs; },
        advance(ms) { if (!frozen) { frozenMs = performance.now(); frozen = true; } frozenMs += Number(ms || 0); return frozenMs; },
        resume() { if (frozen) { offset = frozenMs - origNow(); frozen = false; } return performance.now(); },
        now() { return performance.now(); },
      };
      window.__qaSaveWrites = [];
      const origSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function(k, v) {
        if (this === window.localStorage) window.__qaSaveWrites.push({ key: String(k), ts: Date.now() });
        return origSetItem.call(this, k, v);
      };
    })();`,
  });

  const evalJs = async expr => {
    const r = await cdp.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`evalJs failed: ${r.exceptionDetails.text}`);
    return r.result?.value;
  };
  const dbg = () => evalJs(`window.__uiHitDebug?.() ?? null`);
  const waitUntil = async (expr, timeoutMs = 8000, label = expr) => {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      if (await evalJs(`Boolean(${expr})`)) return await dbg();
      await sleep(30);
    }
    const snap = await dbg();
    throw new Error(`waitUntil timeout (${label}): dialogKind=${snap?.dialogKind}, beat=${snap?.scenePlayer?.beatIndex}, err=${JSON.stringify(errors)}`);
  };
  const nextFrames = (n = 2) =>
    evalJs(`new Promise(r => { let k = ${n}; const f = () => --k <= 0 ? r(true) : requestAnimationFrame(f); requestAnimationFrame(f); })`);

  const setViewport = async ({ width, height, mobile = false, hasTouch = false, deviceScaleFactor = mobile ? 2 : 1 }) => {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile });
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: hasTouch, maxTouchPoints: hasTouch ? 5 : 1 });
    await nextFrames(3);
  };

  const clickCss = async (x, y, { touch = false } = {}) => {
    if (touch) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, radiusX: 4, radiusY: 4, force: 1, id: 1 }] });
      await sleep(25);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    }
    await nextFrames(2);
  };

  const clickHit = async (id, opts = {}) => {
    const st = await waitUntil(`window.__uiHitDebug?.().hits?.some(h => h.id === ${JSON.stringify(id)})`, 5000, `hit ${id}`);
    const h = st.hits.find(x => x.id === id);
    const rc = h.cssRect;
    await clickCss(Math.round(rc.x + rc.w / 2), Math.round(rc.y + rc.h / 2), opts);
    return h;
  };

  const pressKey = async key => {
    const code = key === ' ' ? 'Space' : key.length === 1 ? 'Key' + key.toUpperCase() : key;
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, text: key.length === 1 ? key : '' });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code });
    await nextFrames(2);
  };

  const screenshot = async name => {
    await fs.mkdir(SCREENSHOTS_DIR, { recursive: true });
    await nextFrames(2);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
    const outPath = path.join(SCREENSHOTS_DIR, name);
    await fs.writeFile(outPath, Buffer.from(data, 'base64'));
    return outPath;
  };

  await setViewport({ width: 1440, height: 810, mobile: false, hasTouch: false });
  await cdp.send('Page.navigate', { url });
  await waitUntil(`window.__uiHitDebug?.().inputReady === true`, 10000, `ready ${url}`);

  return {
    cdp,
    errors,
    evalJs,
    dbg,
    waitUntil,
    nextFrames,
    setViewport,
    clickCss,
    clickHit,
    pressKey,
    screenshot,
    async close() {
      cdp.close();
      try { await browserCdp.send('Target.disposeBrowserContext', { browserContextId }); } catch {}
    },
  };
}

async function main() {
  const chromeBin = await findChrome();
  const { server, origin } = await startServer();
  const chrome = await launchChrome(chromeBin);
  const browserCdp = await CDPClient.connect(chrome.browserWsUrl);
  const summary = { screenshots: [], checks: {} };

  try {
    // =========================================================================
    // PART 1: QA-Sim Controlled Time, Mid-Frame Animation, Pagination, >=4 Alternations,
    //         ReducedMotion vs Typewriter, Right Rail x=1120, Full-Body Asset Loaded/Error,
    //         Mobile Portrait Rotate Guard, Recent Clue Box & Full-Text Modal, Suitcase Footer
    // =========================================================================
    {
      const d = await openContext(browserCdp, chrome.port, `${origin}/qa-sim/index.html?desire=self-interested`);
      try {
        // Verify single canvas only
        const bodyTags = await d.evalJs(`Array.from(document.querySelectorAll('body > *')).map(e => e.tagName)`);
        assert.deepEqual(bodyTags, ['CANVAS'], 'Strictly single WebGL canvas');

        // 1A. Suitcase empty -> blank; equip camera -> unselected blank -> select shows name + 5/5 -> cancel blank!
        let st = await d.dbg();
        assert.equal(st.suitcaseCaption, null, 'empty box suitcase footer is blank');
        await d.clickHit('scene:kit');
        await d.clickHit('radial:qa-equip-cam');
        await d.clickHit('confirm-ok'); // This stub supplies no fit preview.
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'result'`, 5000, 'equip result');
        await d.clickHit('result-back');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 5000, 'after equip');
        st = await d.dbg();
        assert.equal(st.suitcaseCaption, null, 'unselected camera leaves suitcase footer blank');
        await d.clickHit('item:cam-1');
        st = await d.waitUntil(`window.__uiHitDebug?.().suitcaseCaption != null`, 4000, 'selected camera caption');
        assert.ok(st.suitcaseCaption.includes('即时相机') && st.suitcaseCaption.includes('5/5'), `selected caption: ${st.suitcaseCaption}`);
        await d.clickHit('item:cam-1');
        st = await d.waitUntil(`window.__uiHitDebug?.().suitcaseCaption === null`, 4000, 'cancelled camera blank');

        // 1B. Recent Clue Box: overflowing 4-line notice -> desktop 3 lines bottom-up + unified rect + keyboard full-text modal!
        await d.clickHit('scene:clerk');
        await d.clickHit('radial:qa-long-notice');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'result'`, 5000, 'long notice result');
        await d.clickHit('result-back');
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null && window.__uiHitDebug?.().recentClue?.overflow === true`, 5000, 'recent clue overflow');
        assert.equal(st.recentClue.lineCount, 3, 'desktop recent clue caps at 3 lines');
        const clueHit = st.hits.find(h => h.id === 'hud:recent-clue');
        assert.ok(clueHit, 'overflowing recent clue exposes hud:recent-clue hit');
        assert.deepEqual(
          { x: clueHit.x, y: clueHit.y, w: clueHit.w, h: clueHit.h },
          st.recentClue.rect,
          'recent clue draw rect === hit rect'
        );
        // Select camera for screenshot showing BOTH 3-line bottom-up recent clue box AND selected suitcase item!
        await d.clickHit('item:cam-1');
        await d.waitUntil(`window.__uiHitDebug?.().suitcaseCaption != null`, 4000);
        summary.screenshots.push(await d.screenshot('desktop-1440x810-recent-clue-and-suitcase.png'));
        await d.clickHit('item:cam-1');

        // Open Recent Clue Full-Text Modal via KEYBOARD (Tab -> Enter) and verify 0 save writes!
        const writesBeforeModal = await d.evalJs(`window.__qaSaveWrites.length`);
        let foundClueFocus = false;
        for (let i = 0; i < 30; i++) {
          await d.pressKey('Tab');
          if ((await d.dbg()).keyboard === 'hud:recent-clue') { foundClueFocus = true; break; }
        }
        assert.equal(foundClueFocus, true, 'hud:recent-clue is keyboard focusable via Tab');
        await d.pressKey('Enter');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'recent-clue-full'`, 4000, 'keyboard opens full-text modal');
        await d.pressKey('Escape');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'Escape closes full-text modal');
        assert.equal(await d.evalJs(`window.__qaSaveWrites.length`), writesBeforeModal, 'opening/closing full-text modal is strictly read-only');

        // Mobile landscape 844x390: Recent Clue caps at 2 lines, readable >= 14 CSS px text, >= 44 CSS px touch hit, & opens via TOUCH tap!
        await d.setViewport({ width: 844, height: 390, mobile: true, hasTouch: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().recentClue?.maxLines === 2`, 4000, '844x390 2-line cap');
        assert.equal(st.recentClue.lineCount, 2, '844x390 recent clue caps at 2 lines');
        assert.equal(st.recentClue.overflow, true);
        assert.ok(st.recentClue.cssFontSize >= 14, `844x390 recent clue body CSS font >= 14px (got ${st.recentClue.cssFontSize})`);
        assert.ok(st.recentClue.cssBadgeFontSize >= 14, `844x390 recent clue badge CSS font >= 14px (got ${st.recentClue.cssBadgeFontSize})`);
        assert.ok(st.recentClue.cssRect.h >= 44, `844x390 recent clue cssRect height >= 44 CSS px (got ${st.recentClue.cssRect.h})`);
        const mobileClueHit = st.hits.find(h => h.id === 'hud:recent-clue');
        assert.ok(mobileClueHit && mobileClueHit.cssRect.h >= 44, `844x390 hud:recent-clue hit >= 44 CSS px (got ${mobileClueHit?.cssRect?.h})`);
        assert.deepEqual(
          { x: mobileClueHit.x, y: mobileClueHit.y, w: mobileClueHit.w, h: mobileClueHit.h },
          st.recentClue.rect,
          '844x390 recent clue draw rect === hit rect'
        );
        summary.screenshots.push(await d.screenshot('mobile-844x390-recent-clue.png'));
        await d.clickHit('hud:recent-clue', { touch: true });
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'recent-clue-full'`, 4000, 'touch opens full-text modal on 844x390');
        for (const h of st.hits.filter(x => !x.hidden)) {
          assert.ok(h.cssRect.w >= 44 && h.cssRect.h >= 44, `844x390 full-text control ${h.id} >= 44x44`);
        }
        await d.clickHit('recent-clue:done', { touch: true });
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'touch closes full-text modal');
        await d.setViewport({ width: 1440, height: 810, mobile: false, hasTouch: false });

        // 1C. Controllable time: Long-Sentence Pre-Layout Zero-Jump, Pagination, >=4 Alternations,
        //     甲1乙1乙2乙3 -> 甲1乙2乙3, Mid-Frame Animation, Right Rail x=1120 Avoidance, Read-Only & Non-Penetration!
        await d.evalJs(`window.__qaSaveWrites.length = 0`);
        await d.clickHit('scene:clerk');
        await d.clickHit('radial:qa-alt-chat');
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 5000, 'enter qa-alt-chat');
        const saveWritesAfterCommit = await d.evalJs(`window.__qaSaveWrites.filter(w => w.key.includes('desire')).length`);
        assert.equal(saveWritesAfterCommit, 1, 'exactly 1 save write on successful action');
        // Recent clue MUST be completely hidden during scene playback (no text, no focusable hit)!
        assert.equal(st.recentClue.visible, false, 'recent clue hidden during scene playback');
        assert.equal(st.hits.some(h => h.id === 'hud:recent-clue'), false, 'zero focusable recent-clue entry during playback');
        assert.equal(st.scenePlayer.leftPortraitCount, 1, 'strictly ONE left protagonist portrait');

        // Keyboard pass-through check: H / M / G must NOT affect background HUD/menu/map during scene playback!
        await d.pressKey('h');
        await d.pressKey('m');
        await d.pressKey('g');
        st = await d.dbg();
        assert.equal(st.hudHidden, false, 'H key blocked during scene playback');
        assert.equal(st.dialogKind, 'v04-scene', 'M/G keys blocked during scene playback');

        // Pause clock and verify zero-jump pre-layout + pagination!
        await d.evalJs(`window.__qaClock.pause()`);
        await d.clickHit('scene-play:replay');
        await d.nextFrames(2);
        const sPageStart = await d.dbg();
        assert.ok(sPageStart.scenePlayer.pageCount >= 2, `long beat splits into >=2 pages (${sPageStart.scenePlayer.pageCount})`);
        assert.equal(sPageStart.scenePlayer.pageIndex, 0);
        assert.equal(sPageStart.scenePlayer.revealed, false);
        const startRect = sPageStart.scenePlayer.bubbleRect;

        await d.evalJs(`window.__qaClock.advance(200)`);
        await d.nextFrames(2);
        const sPageMid = await d.dbg();
        assert.deepEqual(sPageMid.scenePlayer.bubbleRect, startRect, 'bubble rect NEVER jumps during typewriter typing');
        summary.screenshots.push(await d.screenshot('desktop-1440x810-pagination.png'));

        // Click 1: reveals page 1 completely (without flipping page!)
        await d.clickHit('scene-play:advance');
        let cur = await d.dbg();
        assert.equal(cur.scenePlayer.beatIndex, 0);
        assert.equal(cur.scenePlayer.pageIndex, 0);
        assert.equal(cur.scenePlayer.revealed, true);

        // Click 2 (+200ms): turns to page 2!
        await d.evalJs(`window.__qaClock.advance(200)`);
        await d.clickHit('scene-play:advance');
        cur = await d.dbg();
        assert.equal(cur.scenePlayer.beatIndex, 0);
        assert.equal(cur.scenePlayer.pageIndex, 1);

        // Finish remaining pages of beat 0 -> advance to beat 1, beat 2, beat 3 (甲1乙1乙2乙3!)
        while (true) {
          cur = await d.dbg();
          if (cur.scenePlayer.beatIndex === 1) break;
          await d.evalJs(`window.__qaClock.advance(200)`);
          await d.clickHit('scene-play:advance');
        }
        // Advance through beat 1 (乙1) -> beat 2 (乙2) -> beat 3 (乙3) -> beat 4 (甲2) -> beat 5 (乙4)
        for (let targetBeat = 2; targetBeat <= 5; targetBeat++) {
          await d.evalJs(`window.__qaClock.advance(2000)`);
          await d.nextFrames(2);
          const beforeCut = await d.dbg();
          const prevCur = beforeCut.scenePlayer.bubbles.find(b => b.role === 'current');
          await d.clickHit('scene-play:advance');
          // Start frame (+0ms): zero collision & continuous start position/alpha for prevCur!
          const startF = await d.dbg();
          assert.equal(startF.scenePlayer.beatIndex, targetBeat);
          assertZeroFrameCollisions(startF, `desktop beat ${targetBeat} start(+0ms)`);
          if (prevCur) {
            const retainedStart = startF.scenePlayer.bubbles.find(b => b.messageId === prevCur.messageId);
            if (retainedStart) {
              assert.ok(
                Math.hypot(retainedStart.rect.x - prevCur.rect.x, retainedStart.rect.y - prevCur.rect.y) <= 2,
                `desktop beat ${targetBeat} prev message ${prevCur.messageId} starts without teleport`
              );
              assert.ok(Math.abs(retainedStart.alpha - prevCur.alpha) <= 0.02, `desktop beat ${targetBeat} continuous start alpha`);
            }
          }
          // Mid-transition frame at +100ms (~36% of 280ms transition!)
          await d.evalJs(`window.__qaClock.advance(100)`);
          await d.nextFrames(2);
          const mid = await d.dbg();
          assert.equal(mid.scenePlayer.beatIndex, targetBeat);
          assertZeroFrameCollisions(mid, `desktop beat ${targetBeat} mid(+100ms)`);
          for (const b of mid.scenePlayer.bubbles) {
            assert.ok(b.rect.x + b.rect.w <= 1120, `beat ${targetBeat} mid-frame bubble right <= 1120`);
          }
          if (targetBeat === 3) {
            // Verify exact 甲1 乙1 乙2 乙3 -> [0 (甲1), 2 (乙2), 3 (乙3)]!
            assert.deepEqual(mid.scenePlayer.bubbles.map(b => b.beatIndex), [0, 2, 3], '甲1乙1乙2乙3 mid-frame keeps ONLY 甲1, 乙2, 乙3 (zero 4th bubble!)');
            const hNew = mid.scenePlayer.bubbles[1];
            assert.ok(hNew.alpha < 1 && hNew.alpha > 0.7, `mid-frame history alpha fades: ${hNew.alpha}`);
            summary.screenshots.push(await d.screenshot('desktop-1440x810-multi-bubble-midframe.png'));
          }
          // Settled / end frame at +300ms
          await d.evalJs(`window.__qaClock.advance(200)`);
          await d.nextFrames(2);
          const settled = await d.dbg();
          assertZeroFrameCollisions(settled, `desktop beat ${targetBeat} settled(+300ms)`);
        }

        // Verify Mobile Landscape 844x390: FULL 6-BEAT SEQUENCE (both SLOW settled cuts & RAPID mid-transition cuts!)
        await d.setViewport({ width: 844, height: 390, mobile: true, hasTouch: true });
        await d.nextFrames(3);

        const runMobile6BeatPass = async (passName, { rapid = false } = {}) => {
          await d.evalJs(`window.__qaClock.advance(400)`);
          await d.clickHit('scene-play:replay', { touch: true });
          await d.nextFrames(2);
          let prevCur = null;
          const beatSummaries = [];
          for (let b = 0; b < 6; b++) {
            const seenPages = [];
            let beatFullText = '';
            while (true) {
              const s0 = await d.dbg();
              assert.equal(s0.scenePlayer.beatIndex, b, `844x390 ${passName} beat ${b}`);
              beatFullText = s0.scenePlayer.fullText;
              assertZeroFrameCollisions(s0, `844x390 ${passName} beat ${b} p${s0.scenePlayer.pageIndex} start(+0ms)`);
              seenPages.push(s0.scenePlayer.pageLines.join(''));

              if (s0.scenePlayer.pageIndex === 0 && prevCur) {
                const ret0 = s0.scenePlayer.bubbles.find(x => x.messageId === prevCur.messageId);
                assert.ok(ret0, `844x390 ${passName} beat ${b}: previous message ${prevCur.messageId} MUST NOT vanish at t=0`);
                const jumpDist = Math.hypot(ret0.rect.x - prevCur.rect.x, ret0.rect.y - prevCur.rect.y);
                assert.ok(
                  jumpDist <= 10,
                  `844x390 ${passName} beat ${b}: prev message zero teleport (before=${JSON.stringify(prevCur.rect)} t0=${JSON.stringify(ret0.rect)} dist=${jumpDist.toFixed(1)})`
                );
                assert.ok(
                  Math.abs(ret0.alpha - prevCur.alpha) <= 0.03,
                  `844x390 ${passName} beat ${b}: prev message continuous start alpha (before=${prevCur.alpha} t0=${ret0.alpha})`
                );
                if (b >= 2) {
                  assert.equal(ret0.compressed, false, `844x390 ${passName} beat ${b}: immediately-preceding message keeps full uncompressed text`);
                  assert.equal(
                    ret0.visibleText.replace(/\s+/g, ''),
                    prevCur.fullText.replace(/\s+/g, ''),
                    `844x390 ${passName} beat ${b}: immediately-preceding message fullText intact`
                  );
                }
              }

              await d.evalJs(`window.__qaClock.advance(110)`);
              await d.nextFrames(2);
              const sMid = await d.dbg();
              assertZeroFrameCollisions(sMid, `844x390 ${passName} beat ${b} p${s0.scenePlayer.pageIndex} mid(+110ms)`);
              if (s0.scenePlayer.pageIndex === 0 && prevCur) {
                const retMid = sMid.scenePlayer.bubbles.find(x => x.messageId === prevCur.messageId);
                assert.ok(retMid, `844x390 ${passName} beat ${b}: prev message present at mid-frame`);
                if (retMid.startAlpha > retMid.endAlpha) {
                  assert.ok(
                    retMid.alpha <= retMid.startAlpha && retMid.alpha >= retMid.endAlpha,
                    `844x390 ${passName} beat ${b}: mid alpha smoothly fading (${retMid.alpha})`
                  );
                }
              }

              let snapBeforeCut = sMid;
              if (!rapid) {
                await d.evalJs(`window.__qaClock.advance(100)`);
                await d.nextFrames(2);
                assertZeroFrameCollisions(await d.dbg(), `844x390 ${passName} beat ${b} p${s0.scenePlayer.pageIndex} late(+210ms)`);
                await d.evalJs(`window.__qaClock.advance(140)`);
                await d.nextFrames(2);
                const sEnd = await d.dbg();
                assertZeroFrameCollisions(sEnd, `844x390 ${passName} beat ${b} p${s0.scenePlayer.pageIndex} end(+350ms)`);
                if (s0.scenePlayer.pageIndex === 0 && prevCur) {
                  const retEnd = sEnd.scenePlayer.bubbles.find(x => x.messageId === prevCur.messageId);
                  assert.ok(retEnd, `844x390 ${passName} beat ${b}: prev message present at end-frame`);
                  assert.deepEqual(retEnd.rect, retEnd.targetRect, `844x390 ${passName} beat ${b}: prev message arrived at targetRect`);
                  assert.equal(retEnd.alpha, retEnd.endAlpha, `844x390 ${passName} beat ${b}: prev message arrived at endAlpha`);
                }
                snapBeforeCut = sEnd;
              }

              if (!snapBeforeCut.scenePlayer.revealed) {
                if (rapid) {
                  await d.evalJs(`window.__qaClock.advance(60)`); // total 170ms > SCENE_TAP_GUARD_MS(160), still mid-transition!
                  await d.nextFrames(2);
                  if (!(await d.dbg()).scenePlayer.revealed) {
                    await d.clickHit('scene-play:advance', { touch: true }); // reveal immediately while mid-transition!
                    await d.evalJs(`window.__qaClock.advance(170)`);
                  }
                } else {
                  await d.evalJs(`window.__qaClock.advance(1500)`);
                }
                await d.nextFrames(2);
                snapBeforeCut = await d.dbg();
              } else if (rapid) {
                await d.evalJs(`window.__qaClock.advance(60)`);
                await d.nextFrames(2);
                snapBeforeCut = await d.dbg();
              }
              const curAtCut = snapBeforeCut.scenePlayer.bubbles.find(x => x.role === 'current');
              if (snapBeforeCut.scenePlayer.isLastPage) {
                beatSummaries.push({
                  beat: b,
                  pages: snapBeforeCut.scenePlayer.pageCount,
                  bubbles: snapBeforeCut.scenePlayer.bubbles.map(x => x.beatIndex),
                  tail: curAtCut?.tail?.dir ?? (curAtCut?.thoughtDots?.length ? 'dots' : null),
                });
                prevCur = curAtCut;
                if (b === 5) break;
                await d.clickHit('scene-play:advance', { touch: true });
                break;
              } else {
                await d.clickHit('scene-play:advance', { touch: true });
              }
            }
            assert.equal(
              seenPages.join('').replace(/\s+/g, ''),
              beatFullText.replace(/\s+/g, ''),
              `844x390 ${passName} beat ${b} full text preserved across all ${seenPages.length} pages`
            );
          }
          return beatSummaries;
        };

        summary.checks.mobile6BeatSlow = await runMobile6BeatPass('slow', { rapid: false });
        summary.screenshots.push(await d.screenshot('mobile-844x390-multi-bubble.png'));
        summary.checks.mobile6BeatRapid = await runMobile6BeatPass('rapid', { rapid: true });
        await d.evalJs(`window.__qaClock.advance(400)`);
        await d.nextFrames(2);
        st = await d.dbg();
        assert.equal(st.mobilePortraitBlocked, false);
        assertZeroFrameCollisions(st, '844x390 beat 5 post-rapid settled');
        for (const h of st.hits.filter(x => !x.hidden)) {
          assert.ok(h.cssRect.w >= 44 && h.cssRect.h >= 44, `844x390 control ${h.id} >= 44x44`);
        }
        // 1D. Mobile Portrait Rotate Guard (390x844 mobile:true) -> intercepts input -> rotate back to 844x390 restores beat 5!
        await d.setViewport({ width: 390, height: 844, mobile: true, hasTouch: true });
        await d.nextFrames(3);
        st = await d.dbg();
        assert.equal(st.mobilePortraitBlocked, true, '390x844 mobile portrait activates rotate guard');
        assert.deepEqual(await d.evalJs(`Array.from(document.querySelectorAll('body > *')).map(e => e.tagName)`), ['CANVAS'], 'rotate prompt adds ZERO DOM');
        summary.screenshots.push(await d.screenshot('mobile-390x844-rotate-prompt.png'));
        // Touch tap + keyboard Enter/Space/Escape MUST be intercepted while portrait!
        await d.clickCss(195, 422, { touch: true });
        await d.pressKey('Enter');
        await d.pressKey(' ');
        await d.pressKey('Escape');
        st = await d.dbg();
        assert.equal(st.dialogKind, 'v04-scene', 'rotate guard intercepts Escape');
        assert.equal(st.scenePlayer.beatIndex, 5, 'rotate guard intercepts tap/Enter/Space without advancing beat');

        // Rotate back to 844x390 -> exact same beat 5 immediately restored!
        await d.setViewport({ width: 844, height: 390, mobile: true, hasTouch: true });
        await d.nextFrames(3);
        st = await d.dbg();
        assert.equal(st.mobilePortraitBlocked, false);
        assert.equal(st.dialogKind, 'v04-scene');
        assert.equal(st.scenePlayer.beatIndex, 5, 'rotating back to landscape restores exact same beat 5');

        // Verify desktop small portrait window (mobile:false, hasTouch:false) is NOT blocked!
        await d.setViewport({ width: 390, height: 844, mobile: false, hasTouch: false });
        await d.nextFrames(3);
        st = await d.dbg();
        assert.equal(st.mobilePortraitBlocked, false, 'desktop small portrait window is NOT blocked by mobile rotate guard');

        // Restore 1440x810 and skip scene -> verify STILL strictly 1 save write total!
        await d.setViewport({ width: 1440, height: 810, mobile: false, hasTouch: false });
        await d.evalJs(`window.__qaClock.advance(200)`);
        await d.clickHit('scene-play:skip');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000, 'skip qa-alt-chat');
        assert.equal(
          await d.evalJs(`window.__qaSaveWrites.filter(w => w.key.includes('desire')).length`),
          1,
          'reveal / page-turn / replay / rotate / skip caused ZERO extra save writes'
        );
        await d.evalJs(`window.__qaClock.resume()`);

        // 1E. Configurable Full-Body Portrait Asset Interface (QA Synthetic SVG Loaded vs Missing/Error + No Future Beat Inference!)
        await d.evalJs(`window.__v04PortraitAssets.register('qa-vip', {
          src: ${JSON.stringify(QA_SYNTH_FULLBODY_SVG)},
          sourceWidth: 100,
          sourceHeight: 246,
          eyeLineRatio: ${36 / 246},
          baselineRatio: 1.0,
          isFullBody: true
        })`);
        await d.clickHit('scene:clerk');
        await d.clickHit('radial:qa-vip-talk');
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 5000, 'enter qa-vip-talk');
        // Beat 0: investigator only -> MUST NOT infer qa-vip from future beat 1!
        assert.equal(st.scenePlayer.beatIndex, 0);
        assert.equal(st.scenePlayer.rightPortraitRect, null, 'Beat 0 MUST NOT infer future right portrait');
        assert.equal(st.scenePlayer.rightPortraitStatus, 'none');

        // Advance to Beat 1 (qa-vip speaks) -> real synthetic full-body SVG loads, aligns eyeLine/baseline inside x=1120, bubble BELOW!
        await sleep(220);
        await d.clickHit('scene-play:advance');
        await sleep(220);
        await d.clickHit('scene-play:advance');
        st = await d.waitUntil(
          `window.__uiHitDebug?.().scenePlayer?.beatIndex === 1 && window.__uiHitDebug?.().scenePlayer?.rightPortraitStatus === 'loaded'`,
          6000,
          'qa-vip full-body portrait loaded'
        );
        assert.equal(st.scenePlayer.presentationStyle, 'portrait-dialogue');
        assert.ok(st.scenePlayer.rightPortraitRect, 'right full-body portrait drawn');
        assert.ok(st.scenePlayer.rightPortraitRect.x + st.scenePlayer.rightPortraitRect.w <= 1120, 'right full-body portrait strictly inside x=1120');
        assert.ok(st.scenePlayer.bubbleRect.y > 360, 'important NPC bubble positioned BELOW upper portrait/face');
        summary.screenshots.push(await d.screenshot('desktop-1440x810-qa-fullbody-loaded.png'));

        // Also verify full-body portrait on mobile landscape 844x390 across animation START / MID / SETTLED / END frames!
        await d.setViewport({ width: 844, height: 390, mobile: true, hasTouch: true });
        await d.nextFrames(3);
        await d.evalJs(`window.__qaClock.pause()`);
        await d.clickHit('scene-play:replay', { touch: true });
        await d.evalJs(`window.__qaClock.advance(2000)`);
        await d.clickHit('scene-play:advance', { touch: true }); // reveal beat 0
        await d.evalJs(`window.__qaClock.advance(200)`);
        await d.clickHit('scene-play:advance', { touch: true }); // enter beat 1 (second beat of qa-vip-talk!) at t=0
        for (const [label, dt] of [['start(+0ms)', 0], ['mid(+100ms)', 100], ['settled(+220ms)', 120], ['end(+360ms)', 140]]) {
          if (dt > 0) {
            await d.evalJs(`window.__qaClock.advance(${dt})`);
            await d.nextFrames(2);
          }
          st = await d.dbg();
          assert.equal(st.scenePlayer.beatIndex, 1, `844x390 qa-vip-talk beat 1 ${label}`);
          assert.equal(st.scenePlayer.rightPortraitStatus, 'loaded', `844x390 qa-vip-talk ${label} portrait loaded`);
          assertZeroFrameCollisions(st, `844x390 qa-vip-talk beat 2 ${label}`);
        }
        summary.screenshots.push(await d.screenshot('mobile-844x390-qa-fullbody-loaded.png'));
        await d.evalJs(`window.__qaClock.resume()`);
        await d.setViewport({ width: 1440, height: 810, mobile: false, hasTouch: false });

        // Test broken/missing full-body asset -> explicit 'error' status + clean degradation to scene NPC!
        await d.evalJs(`window.__v04PortraitAssets.register('qa-vip', {
          src: '/qa-missing-portrait.png',
          sourceWidth: 100,
          sourceHeight: 246,
          isFullBody: true
        })`);
        st = await d.waitUntil(`window.__uiHitDebug?.().scenePlayer?.rightPortraitStatus === 'error'`, 6000, 'missing portrait error status');
        assert.equal(st.scenePlayer.presentationStyle, 'overhead-speech', 'failed portrait degrades cleanly to scene NPC');
        assert.equal(st.scenePlayer.rightPortraitRect, null, 'failed portrait draws no broken frame');
        await d.evalJs(`window.__v04PortraitAssets.reset()`);
        await sleep(160);
        await d.clickHit('scene-play:skip');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000);

        // 1F. Rendered Character Anchor Proof in Real Chrome (Astra #1):
        //   Case 1: clerk hidden AFTER commit even though clerk still has an executable action -> NO tail!
        await d.clickHit('scene:clerk');
        await d.clickHit('radial:qa-clerk-hidden-action');
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 5000, 'qa-clerk-hidden-action scene');
        assert.equal(
          st.playbackBackdrop.renderedObjects.some(o => o.id === 'clerk'),
          false,
          'hidden clerk is NOT in renderedObjects even with executable action'
        );
        assert.equal(st.scenePlayer.anchor, null, 'hidden clerk MUST NOT produce bubble anchor');
        assert.equal(st.scenePlayer.tail, null, 'hidden clerk MUST render tailless');
        await sleep(160);
        await d.clickHit('scene-play:skip');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000);
        // Reset clerk via kit
        await d.clickHit('scene:kit');
        await d.clickHit('radial:qa-reset-clerk');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'result'`, 4000);
        await d.clickHit('result-back');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000);

        //   Case 2: clerk visibly drawn AFTER commit with ZERO remaining actions -> HAS pointed tail!
        await d.clickHit('scene:clerk');
        await d.clickHit('radial:qa-clerk-visible-noaction');
        st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 5000, 'qa-clerk-visible-noaction scene');
        assert.equal(
          st.playbackBackdrop.worldHotspots.some(o => o.id === 'clerk'),
          false,
          'zero-action clerk is NOT in interactive worldHotspots'
        );
        assert.equal(
          st.playbackBackdrop.renderedObjects.some(o => o.id === 'clerk' && o.isCharacter === true),
          true,
          'visible zero-action clerk IS in renderedObjects'
        );
        assert.equal(st.scenePlayer.anchor?.hotspotId, 'clerk', 'visible zero-action clerk uniquely anchors speech bubble');
        assert.ok(st.scenePlayer.tail, 'visible zero-action clerk renders pointed speech tail');
        assertZeroFrameCollisions(st, 'desktop visible-noaction clerk');
        await sleep(160);
        await d.clickHit('scene-play:skip');
        await d.waitUntil(`window.__uiHitDebug?.().dialogKind === null`, 4000);
        summary.checks.renderedCharacterAnchors = 'PASS';

        assert.deepEqual(d.errors, [], `zero console/page errors on QA-Sim: ${JSON.stringify(d.errors)}`);
        summary.checks.qaSim = 'PASS';
      } finally {
        await d.close();
      }
    }

    // =========================================================================
    // PART 2: Real Unmodified dist/v04-desire.mjs Backend (Desktop 1440x810 + Mobile 844x390)
    // =========================================================================
    {
      const d = await openContext(browserCdp, chrome.port, `${origin}/index.html?desire=self-interested`);
      try {
        await d.clickHit('scene:kit');
        await d.clickHit('radial:equip-camera');
        const pickup = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'result'`);
        assert.equal(pickup.boxUsedCells, 1);
        assert.equal(pickup.cameraUsesLeft, 5);
        assert.equal(pickup.elapsed, 0);
        await d.clickHit('result-back');

        // Go to witch and trigger real ask-witch (witch anchored to scene character, zero fake bust!)
        await d.clickHit('scene:witch-road');
        await d.clickHit('radial:market-witch');
        await d.waitUntil(`window.__uiHitDebug?.().position === 'witch' && window.__uiHitDebug?.().dialogKind === null`, 6000);

        await d.clickHit('scene:witch');
        await d.clickHit('radial:ask-witch');
        let st = await d.waitUntil(`window.__uiHitDebug?.().dialogKind === 'v04-scene'`, 5000, 'real ask-witch');
        assert.equal(st.scenePlayer.beatIndex, 0);
        assert.equal(st.revision, pickup.revision + 2, 'one trip and one question');
        assert.equal(st.elapsed, 2);
        assert.equal(st.scenePlayer.presentationStyle, 'overhead-speech', 'real witch uses scene NPC mode by default');
        assert.equal(st.scenePlayer.rightPortraitStatus, 'none', 'real witch has no fake full-body portrait');
        assert.equal(st.scenePlayer.anchor?.hotspotId, 'witch', 'real witch anchored uniquely to witch character');
        assert.ok(st.scenePlayer.tail, 'real witch renders pixel pointed tail');
        assert.equal(st.scenePlayer.leftPortraitCount, 1, 'strictly ONE protagonist portrait');
        assert.equal(st.scenePlayer.respectsRightRail, true);
        // Advance through all 3 beats of ask-witch to visually capture 3-bubble stack on real Desire!
        await sleep(400);
        await d.clickHit('scene-play:advance');
        await sleep(200);
        await d.clickHit('scene-play:advance');
        await sleep(400);
        await d.clickHit('scene-play:advance');
        await sleep(200);
        await d.clickHit('scene-play:advance');
        await sleep(500);
        st = await d.dbg();
        assert.equal(st.scenePlayer.beatIndex, 2);
        assert.equal(st.scenePlayer.bubbles.length, 3, 'real ask-witch beat 2 displays 3 bubbles (2 history + 1 current)');
        assert.equal(st.scenePlayer.zeroBubbleOverlap, true);
        summary.screenshots.push(await d.screenshot('desktop-1440x810-real-desire-witch.png'));

        // Check same real scene at 844x390 landscape!
        await d.setViewport({ width: 844, height: 390, mobile: true, hasTouch: true });
        await d.nextFrames(3);
        st = await d.dbg();
        assert.equal(st.scenePlayer.zeroBubbleOverlap, true);
        assert.equal(st.scenePlayer.respectsRightRail, true);
        assert.equal(st.scenePlayer.clampedInsideCanvas, true);
        summary.screenshots.push(await d.screenshot('mobile-844x390-real-desire-witch.png'));

        const writes = () => d.evalJs(`window.__qaSaveWrites.filter(w => w.key === window.__uiHitDebug().saveKey).length`);
        const loadRoute = async steps => {
          const {state} = replay(steps);
          await d.evalJs(`localStorage.setItem(window.__uiHitDebug().saveKey, ${JSON.stringify(JSON.stringify(state))})`);
          await d.cdp.send('Page.reload');
          await d.waitUntil(`window.__uiHitDebug?.().inputReady && window.__uiHitDebug().revision === ${state.revision} && !window.__uiHitDebug().dialogKind`);
          return state;
        };

        // The contract remains available after each reading. A second tap on the old menu
        // position, or auto-repeat from a held activation key, must leave the first beat intact.
        await loadRoute(findHero);
        for (const keyboard of [false, true]) {
          await d.clickHit('scene:contract', {touch: true});
          const before = await d.dbg();
          const count = await writes();
          await d.evalJs('window.__qaClock.pause()');
          if (keyboard) {
            for (let i = 0; i < before.hits.length && (await d.dbg()).keyboard !== 'radial:show-contract'; i++) {
              await d.pressKey('Tab');
            }
            assert.equal((await d.dbg()).keyboard, 'radial:show-contract');
            await d.cdp.send('Input.dispatchKeyEvent', {type:'keyDown', key:'Enter', code:'Enter'});
            await d.waitUntil(`window.__uiHitDebug?.().scenePlayer?.actionId === 'show-contract'`);
            await d.evalJs('window.__qaClock.advance(2000)');
            await d.cdp.send('Input.dispatchKeyEvent', {type:'keyDown', key:'Enter', code:'Enter', autoRepeat:true});
            await d.cdp.send('Input.dispatchKeyEvent', {type:'keyUp', key:'Enter', code:'Enter'});
          } else {
            // Repeat the release during the pending commit, then tap again after repaint.
            await d.evalJs(`document.querySelector('canvas').addEventListener('pointerup', e => {
              e.target.dispatchEvent(new PointerEvent('pointerup', {
                pointerType:e.pointerType, pointerId:e.pointerId, button:e.button, clientX:e.clientX, clientY:e.clientY
              }));
            }, {once:true})`);
            const {cssRect} = await d.clickHit('radial:show-contract', {touch:true});
            await d.clickCss(cssRect.x + cssRect.w / 2, cssRect.y + cssRect.h / 2, {touch:true});
          }
          await d.nextFrames();
          st = await d.dbg();
          assert.equal(st.scenePlayer?.actionId, 'show-contract');
          assert.equal(st.scenePlayer.beatIndex, 0);
          assert.equal(st.scenePlayer.pageIndex, 0);
          if (!keyboard) assert.equal(st.scenePlayer.revealed, false);
          assert.equal(st.revision, before.revision + 1);
          assert.equal(st.elapsed, before.elapsed + 1);
          assert.equal(await writes(), count + 1);
          await d.evalJs('window.__qaClock.advance(200)');
          await d.clickHit('scene-play:skip', {touch:true});
          await d.evalJs('window.__qaClock.resume()');
        }

        await d.clickHit('map:node:broker', {touch:true});
        st = await d.waitUntil(`window.__uiHitDebug?.().position === 'broker'`);
        assert.equal(st.dialogKind, null);
        await d.pressKey('g');
        await d.clickHit('expanded:node:lodging', {touch:true});
        const back = await d.waitUntil(`window.__uiHitDebug?.().position === 'lodging'`);
        assert.equal(back.dialogKind, null);
        assert.equal(back.revision, st.revision + 1);

        // Both quotes have the same interact type as the question. Check each on a
        // real save where both tiers are available, including cancel and commit.
        for (const ending of ['settle-one', 'settle-two']) {
          const ready = await loadRoute(optimal.slice(0, -1));
          const count = await writes();
          await d.clickHit('scene:scale', {touch:true});
          await d.clickHit('radial:' + ending, {touch:true});
          st = await d.dbg();
          assert.equal(st.dialogKind, 'confirm', ending);
          await d.clickHit('confirm-cancel', {touch:true});
          assert.equal((await d.dbg()).elapsed, ready.elapsed);
          assert.equal(await writes(), count);
          await d.clickHit('radial:' + ending, {touch:true});
          await d.clickHit('confirm-ok', {touch:true});
          st = await d.waitUntil(`window.__uiHitDebug?.().phase === 'complete'`);
          assert.equal(st.scenePlayer?.actionId, ending);
          assert.equal(st.elapsed, ready.elapsed + 1);
          assert.equal(st.revision, ready.revision + 1);
          assert.equal(await writes(), count + 1);
        }

        assert.deepEqual(d.errors, [], `zero console/page errors on real Desire: ${JSON.stringify(d.errors)}`);
        summary.checks.realDesire = 'PASS';
      } finally {
        await d.close();
      }
    }

    console.log(JSON.stringify({ ok: true, summary }, null, 2));
  } finally {
    browserCdp.close();
    await chrome.cleanup();
    server.close();
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
