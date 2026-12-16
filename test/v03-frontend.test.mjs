import test from 'node:test';
import assert from 'node:assert/strict';
import {
  V03_EXPEDITION_WARY_KEY,
  V03_EXPEDITION_WARY_HOME_KEY,
  V03_EXPEDITION_INDECISIVE_KEY,
  V03_EXPEDITION_INDECISIVE_HOME_KEY,
  isKnownExpedition,
  saveKeyForExpedition,
  homeKeyForExpedition,
  createV03RunForProfile,
  getUseActionsForItem,
  getPairMatchActionsForItem,
  getDiscardActionForItem,
  getRearrangeActions,
  getTransitionOption,
  isV03AwaitingFirstTransitionView,
  canResumeV03FromHome,
  resolvePreviewGridItems,
  buildPickupCommandArgs,
  buildPairMatchCommandArgs,
  computeRearrangeCandidates,
  loadV03Engine,
  adaptV03View,
  buildV03Command,
} from '../dist/v03-adapter.mjs';
import { createV03SlotCoordinator } from '../dist/v03-storage.mjs';
import { stageTwoPack, stageThreePack } from '../dist/v03-overlay.mjs';
import expeditionBase from '../dist/v03-expedition.json' with { type: 'json' };
import stageTwoAdd from '../dist/v03-stage2.json' with { type: 'json' };
import stageThreeAdd from '../dist/v03-stage3.json' with { type: 'json' };
import {
  minimapLayout,
  expandedMapLayout,
  settlementLayout,
  transitionPreviewLayout,
  reportsLedgerLayout,
  usePickerLayout,
  pickupConfirmLayout,
  pairMatchLayout,
  rearrangeLayout,
  overlaps,
  inside,
} from '../dist/v03-layout.mjs';
import { drawV03SettlementModal } from '../dist/v03-ui.mjs';
import { SCENE, SAFE_SCENE, LAYOUT } from '../dist/hud-gl.mjs';
import { overlayBounds, mainMenuButton, radialMenuLayout } from '../dist/ui-logic.mjs';
import { hotspots } from '../dist/scene-gl.mjs';
import { createV03Run, v03View, v03Dispatch, loadV03Save, createV03Engine } from '../dist/v03-engine.mjs';

test('v0.3 save namespace is strictly isolated from legacy 6 keys and rejects unknown profiles', () => {
  assert.equal(V03_EXPEDITION_WARY_KEY, 'summoning-prototype-v03:expedition:wary');
  assert.equal(V03_EXPEDITION_WARY_HOME_KEY, 'summoning-prototype-v03:expedition:wary:home');
  assert.equal(V03_EXPEDITION_INDECISIVE_KEY, 'summoning-prototype-v03:expedition:indecisive');
  assert.equal(V03_EXPEDITION_INDECISIVE_HOME_KEY, 'summoning-prototype-v03:expedition:indecisive:home');
  assert.ok(!V03_EXPEDITION_WARY_KEY.startsWith('summoning-prototype-v01'));
  assert.ok(!V03_EXPEDITION_INDECISIVE_KEY.startsWith('summoning-prototype-v01'));
  assert.notEqual(V03_EXPEDITION_WARY_KEY, V03_EXPEDITION_INDECISIVE_KEY);
  assert.equal(isKnownExpedition('wary'), true);
  assert.equal(isKnownExpedition('indecisive'), true);
  assert.equal(isKnownExpedition('unknown'), false);
  assert.equal(saveKeyForExpedition('wary'), V03_EXPEDITION_WARY_KEY);
  assert.equal(saveKeyForExpedition('indecisive'), V03_EXPEDITION_INDECISIVE_KEY);
  assert.equal(homeKeyForExpedition('indecisive'), V03_EXPEDITION_INDECISIVE_HOME_KEY);
  assert.equal(saveKeyForExpedition('unknown'), null);
});

test('mainMenuButton home expedition-wary and expedition-indecisive fit inside home modal without overlapping legacy buttons', () => {
  const home = overlayBounds('home');
  const waryBtn = mainMenuButton('home', 'expedition-wary');
  const indBtn = mainMenuButton('home', 'expedition-indecisive');
  assert.ok(waryBtn && inside(waryBtn, home));
  assert.ok(indBtn && inside(indBtn, home));
  assert.ok(!overlaps(waryBtn, indBtn), 'expedition-wary and expedition-indecisive do not overlap');
  for (const legacyId of ['reform-justice', 'reform-wary', 'new', 'alternate', 'continue', 'settings']) {
    const b = mainMenuButton('home', legacyId);
    assert.ok(b && inside(b, home), `${legacyId} inside home`);
    assert.ok(!overlaps(waryBtn, b), `expedition-wary does not overlap ${legacyId}`);
    assert.ok(!overlaps(indBtn, b), `expedition-indecisive does not overlap ${legacyId}`);
  }
});

test('loadV03Engine loads real dist/v03-engine.mjs and cleanly reports missing module without mock fallback', async () => {
  const okRes = await loadV03Engine('./v03-engine.mjs');
  assert.equal(okRes.ok, true);
  assert.equal(typeof okRes.engine.createV03Run, 'function');
  assert.equal(typeof okRes.engine.v03View, 'function');
  assert.equal(typeof okRes.engine.v03Dispatch, 'function');
  assert.equal(typeof okRes.engine.loadV03Save, 'function');

  const missing = await loadV03Engine('./nonexistent-engine-placeholder.mjs');
  assert.equal(missing.ok, false);
  assert.equal(missing.engine, null);
  assert.ok(missing.error && missing.error.includes('尚未检测到'));
});

test('adaptV03View enforces action gates, separates visited from revealed, and never hardcodes story names', () => {
  // Completely synthetic non-story region/case to prove zero story-name hardcoding
  const syntheticRaw = {
    contractVersion: '0.3',
    revision: 7,
    caseId: 'alien-lighthouse',
    profile: 'custom',
    title: '合成灯塔',
    phase: 'explore',
    position: 'A1',
    description: '雾中的石阶。',
    region: {
      id: 'coast',
      nodes: [
        { id: 'A1', label: '石阶口', shortLabel: '石阶', x: 0.1, y: 0.5, visited: true },
        { id: 'A2', label: '灯室', shortLabel: '灯室', x: 0.45, y: 0.2, visited: false },
        { id: 'A3', label: '储油间', shortLabel: '油间', x: 0.45, y: 0.8, visited: false },
        { id: 'A4', label: '旧栈桥', shortLabel: '栈桥', x: 0.85, y: 0.5, visited: false },
      ],
      edges: [
        { id: 'e-a1-a2', from: 'A1', to: 'A2', cost: 2 },
        { id: 'e-a1-a3', from: 'A1', to: 'A3', cost: 1 },
        { id: 'e-a1-a4', from: 'A1', to: 'A4', cost: 3 }, // Map info ONLY: no travel action in actions[]
      ],
    },
    hotspots: [
      { id: 'h-panel', label: '信号板', kind: 'notice', u: 0.4, v: 0.6, mode: 'normal', actions: ['read-sig'] },
      { id: 'h-secret', label: '暗扣', kind: 'crate', u: 0.6, v: 0.65, mode: 'hidden', actions: ['take-pin'] },
      { id: 'h-lens', label: '显形刻度', kind: 'plinth', u: 0.72, v: 0.55, mode: 'reveal', actions: ['use-lens'] },
    ],
    elapsed: 5,
    parTime: null,
    timeLimit: 20,
    box: {
      width: 3,
      height: 3,
      items: [
        { instanceId: 'lens-1', itemId: 'L1', label: '分光镜', width: 1, height: 1, x: 1, y: 0, rotation: 0, usesLeft: 2, maxUses: 3 },
      ],
    },
    evidence: [
      { id: 'ev1', label: '雾钟记录', kind: 'fact', source: 'bell', derivedFrom: null, capabilities: ['time.check'] },
    ],
    identity: { confirmed: false, verifiedSources: ['bell'] },
    actions: [
      { id: 'go-a2', type: 'travel', target: 'e-a1-a2', label: '上灯室', cost: 4, enabled: true, disabledReason: null, args: { edgeId: 'e-a1-a2' } },
      { id: 'go-a3', type: 'travel', target: 'e-a1-a3', label: '进油间', cost: 1, enabled: false, disabledReason: { code: 'locked', text: '油间门闩尚未打开。' }, args: { edgeId: 'e-a1-a3' } },
      { id: 'read-sig', type: 'interact', target: 'A1', label: '读信号板', cost: 1, enabled: true, disabledReason: null, args: {} },
      { id: 'take-pin', type: 'interact', target: 'A1', label: '摸暗扣', cost: 1, enabled: true, disabledReason: null, args: {} },
      { id: 'use-lens', type: 'use', target: 'h-lens', label: '照刻度', cost: 1, enabled: true, disabledReason: null, itemId: 'lens-1', args: { instanceId: 'lens-1' } },
    ],
    report: null,
    transitionPreview: null,
  };

  const vm = adaptV03View(syntheticRaw);
  assert.equal(vm.isV03, true);
  assert.equal(vm.time, 15);
  assert.equal(vm.parTime, null);

  const byId = new Map(vm.regionGraph.nodes.map(n => [n.id, n]));
  assert.equal(byId.get('A1').visited, true);
  assert.equal(byId.get('A2').visited, false, 'revealed A2 is not treated as visited');
  assert.equal(byId.get('A2').canTravel, true);
  assert.equal(byId.get('A2').travelCost, 4, 'uses real action cost instead of raw edge cost');

  assert.equal(byId.get('A3').canTravel, false);
  assert.equal(byId.get('A3').blockedTravel, true);
  assert.equal(byId.get('A3').disabledReason, '油间门闩尚未打开。');

  // Edge e-a1-a4 has NO matching travel action: must NEVER allow bypassing action gate
  assert.equal(byId.get('A4').canTravel, false);
  assert.equal(byId.get('A4').blockedTravel, false);
  assert.equal(byId.get('A4').hasOutgoingMapEdge, true);
  assert.equal(byId.get('A4').actionId, null);

  // Build command carries revision and args.edgeId
  const cmd = buildV03Command(syntheticRaw, vm.actions.find(a => a.id === 'go-a2'));
  assert.deepEqual(cmd, { type: 'travel', actionId: 'go-a2', revision: 7, args: { edgeId: 'e-a1-a2' } });

  // Declarative hotspots: visible + hidden active without tool; reveal('tool') hidden until lens-1 selected
  const spotsNoTool = hotspots(SAFE_SCENE, vm, null);
  assert.deepEqual(spotsNoTool.map(s => s.id), ['h-panel', 'h-secret']);
  const spotsWithTool = hotspots(SAFE_SCENE, vm, 'lens-1');
  assert.deepEqual(spotsWithTool.map(s => s.id), ['h-panel', 'h-secret', 'h-lens']);
});

test('settlement keeps the solution, final score and budget without publishing scoring inputs', () => {
  const onParView = {
    contractVersion: '0.3',
    revision: 12,
    caseId: 'campaign',
    profile: 'wary',
    title: '征战 · 多疑',
    phase: 'complete',
    position: 'Z07',
    region: { id: 'outer-city', nodes: [{ id: 'Z07', label: '结案', x: 0.8, y: 0.2, visited: true }], edges: [] },
    hotspots: [],
    elapsed: 13,
    parTime: 13,
    timeLimit: 36,
    box: { width: 3, height: 3, items: [] },
    evidence: [],
    identity: { confirmed: true, verifiedSources: ['M', 'R'] },
    actions: [],
    report: {
      caseId: 'campaign',
      profile: 'wary',
      endingId: 'wary-neutral',
      endingLabel: '约医官在中立地作证，确认后送返',
      breakdown: {
        policy: 'v03-base-time',
        configId: 'trial-1',
        solution: 'wary-neutral',
        baseTier: 'other',
        baseScore: 70,
        elapsed: 13,
        parTime: 13,
        timeAdjustment: 0,
        total: 70,
        cleverBonus: null,
      },
    },
    transitionPreview: [],
  };

  const vm = adaptV03View(onParView);
  assert.ok(vm.settlement);
  const cols = vm.settlement.scoreColumns;
  assert.deepEqual(cols.map(c => c.title), ['解法', '总分']);
  assert.equal(cols[0].valueText, '约医官在中立地作证，确认后送返');
  assert.equal(cols[1].valueText, '70');
  assert.equal(onParView.report.breakdown.timeAdjustment, 0);
  assert.deepEqual(vm.settlement.timeComparison, {
    elapsedTime: 13, timeLimit: 36, remainingTime: 23, elapsedLabel: '实际耗时：13 / 预算 36 时',
  });
  assert.doesNotMatch(JSON.stringify(vm.settlement), /breakdown|parTime|baseScore|timeAdjustment|cleverBonus|基准/);
  const texts = [];
  const r = { rect() {}, outline() {}, line() {}, text(value) { texts.push(value); } };
  drawV03SettlementModal(r, vm, SCENE);
  assert.ok(texts.includes('70') && texts.includes(cols[0].valueText));
  assert.ok(texts.includes(vm.settlement.timeComparison.elapsedLabel));
  assert.doesNotMatch(texts.join(' '), /起评分|耗时调整|加分|基准|四栏/);

  const grade = adaptV03View({
    ...onParView, paid: true, wallet: 19, award: 4,
    report: { score: null, grade: 'S', reasons: ['评价依据'] },
  });
  assert.equal(grade.settlement.scoreColumns.at(-1).valueText, 'S 级');
  assert.doesNotMatch(JSON.stringify(grade.settlement), /评价依据/);
  drawV03SettlementModal(r, grade, SCENE);
  assert.ok(texts.includes('本轮入账 4 · 局外货币 19'));
  const expired = adaptV03View({ ...onParView, phase: 'failed', report: null, elapsed: 36 });
  assert.equal(expired.settlement.scoreColumns.at(-1).numericValue, null);
  assert.equal(expired.settlement.timeComparison.remainingTime, 0);
  assert.equal(expired.parTime, null);

  const zero = adaptV03View({...onParView, resultOnly:true, report:{score:0}});
  assert.deepEqual(zero.settlement.scoreColumns.map(c => c.valueText), ['0']);
  const single = settlementLayout(SCENE, [], zero.settlement);
  assert.equal(single.scoreColumns.length, 1);
  assert.equal(single.scoreColumns[0].rect.w, single.summaryBox.w);
  drawV03SettlementModal(r, zero, SCENE);
  assert.ok(texts.includes('0'));

  const sl = settlementLayout(SCENE, vm.settlement.transitionActions);
  assert.deepEqual(sl.scoreColumns.map(c => c.id), cols.map(c => c.id));
  for (let i = 0; i < sl.scoreColumns.length; i++) {
    assert.ok(inside(sl.scoreColumns[i].rect, sl.panel));
    for (let j = i + 1; j < sl.scoreColumns.length; j++) {
      assert.ok(!overlaps(sl.scoreColumns[i].rect, sl.scoreColumns[j].rect));
    }
  }
});

test('real dist/v03-engine.mjs 6-node and 7-node minimap & expanded map place all nodes inside bounds with zero overlap', () => {
  let state = createV03Run(0);
  const initialRaw = v03View(state);
  const readAct = initialRaw.actions.find(a => a.id === 'read-receipt');
  assert.ok(readAct && readAct.enabled);
  const res = v03Dispatch(state, buildV03Command(initialRaw, readAct));
  assert.equal(res.ok, true);
  state = res.state;
  const restored = loadV03Save(JSON.stringify(state));
  assert.deepEqual(restored, state);

  // After reading receipt: 6 nodes revealed
  const vm6 = adaptV03View(res.view);
  assert.equal(vm6.regionGraph.nodes.length, 6, 'reading receipt reveals 6 exploration nodes');
  const ml6 = minimapLayout(vm6.regionGraph, LAYOUT.map);
  assert.equal(ml6.nodes.length, 6);
  for (let i = 0; i < ml6.nodes.length; i++) {
    const a = ml6.nodes[i].rect;
    assert.ok(inside(a, ml6.graphArea));
    assert.ok(inside(a, LAYOUT.map));
    assert.ok(!overlaps(a, ml6.expandBtn));
    assert.ok(!overlaps(a, ml6.statusStrip));
    for (let j = i + 1; j < ml6.nodes.length; j++) {
      assert.ok(!overlaps(a, ml6.nodes[j].rect), `6-node minimap ${ml6.nodes[i].node.id} vs ${ml6.nodes[j].node.id}`);
    }
  }

  // Moving to Z02B reveals Z03 -> 7 exploration nodes revealed
  const goFreight = res.view.actions.find(a => a.id === 'station-freight');
  assert.ok(goFreight && goFreight.enabled);
  const res7 = v03Dispatch(state, buildV03Command(res.view, goFreight));
  assert.equal(res7.ok, true);
  const vm = adaptV03View(res7.view);
  assert.equal(vm.regionGraph.nodes.length, 7, 'reaching Z02B reveals all 7 exploration nodes');

  const ml = minimapLayout(vm.regionGraph, LAYOUT.map);
  assert.equal(ml.nodes.length, 7);
  for (let i = 0; i < ml.nodes.length; i++) {
    const a = ml.nodes[i].rect;
    assert.ok(inside(a, ml.graphArea), `${ml.nodes[i].node.id} inside minimap graphArea`);
    assert.ok(inside(a, LAYOUT.map), `${ml.nodes[i].node.id} inside LAYOUT.map`);
    assert.ok(!overlaps(a, ml.expandBtn));
    assert.ok(!overlaps(a, ml.statusStrip));
    for (let j = i + 1; j < ml.nodes.length; j++) {
      assert.ok(!overlaps(a, ml.nodes[j].rect), `minimap nodes ${ml.nodes[i].node.id} and ${ml.nodes[j].node.id} do not overlap`);
    }
  }

  const el = expandedMapLayout(vm.regionGraph, SCENE);
  assert.equal(el.nodes.length, 7);
  for (let i = 0; i < el.nodes.length; i++) {
    assert.ok(inside(el.nodes[i].rect, el.graphArea));
    for (let j = i + 1; j < el.nodes.length; j++) {
      assert.ok(!overlaps(el.nodes[i].rect, el.nodes[j].rect));
    }
  }

  // Also check missing-coordinate deterministic fallback for 7 nodes
  const missingCoordGraph = {
    nodes: vm.regionGraph.nodes.map(n => ({ ...n, u: null, v: null, x: undefined, y: undefined })),
    edges: vm.regionGraph.edges,
  };
  const fallbackMl = minimapLayout(missingCoordGraph, LAYOUT.map);
  assert.equal(fallbackMl.nodes.length, 7);
  for (let i = 0; i < fallbackMl.nodes.length; i++) {
    assert.ok(inside(fallbackMl.nodes[i].rect, fallbackMl.graphArea));
    for (let j = i + 1; j < fallbackMl.nodes.length; j++) {
      assert.ok(!overlaps(fallbackMl.nodes[i].rect, fallbackMl.nodes[j].rect));
    }
  }
});

function expandDirectedEndpoints(edges) {
  const out = [];
  for (const e of edges) {
    out.push(`${e.from}=>${e.to}`);
    if (e.bidirectional) out.push(`${e.to}=>${e.from}`);
  }
  return out.sort();
}

function assertMapEdgesMatchEngine(rawView, label) {
  const vm = adaptV03View(rawView);
  const ml = minimapLayout(vm.regionGraph, LAYOUT.map);
  const el = expandedMapLayout(vm.regionGraph, SCENE);
  const rawEdges = rawView.region.edges;
  const rawById = new Map(rawEdges.map(e => [e.id, e]));
  const expectedDirected = rawEdges.map(e => `${e.from}=>${e.to}`).sort();

  for (const [surface, visualEdges] of [
    ['adapter', vm.regionGraph.edges],
    ['minimap', ml.edges.map(item => item.edge)],
    ['expandedMap', el.edges.map(item => item.edge)],
  ]) {
    assert.deepEqual(
      expandDirectedEndpoints(visualEdges),
      expectedDirected,
      `${label} [${surface}]: visual edges must cover the exact engine directed endpoint multiset`
    );
    for (const ve of visualEdges) {
      const orig = rawById.get(ve.id);
      assert.ok(orig, `${label} [${surface}]: visual edge ${ve.id} must preserve original edgeId`);
      assert.equal(ve.from, orig.from, `${label} [${surface}]: ${ve.id} from matches raw edge`);
      assert.equal(ve.to, orig.to, `${label} [${surface}]: ${ve.id} to matches raw edge`);
      const touchesCurrent = ve.from === rawView.position || ve.to === rawView.position;
      if (ve.bidirectional && touchesCurrent) {
        assert.equal(
          ve.from,
          rawView.position,
          `${label} [${surface}]: adjacent bidirectional edge ${ve.id} must orient outgoing from ${rawView.position}`
        );
      }
      if (ve.from !== rawView.position) {
        assert.equal(ve.activeFromCurrent, false, `${label} [${surface}]: non-outgoing edge ${ve.id} cannot be active`);
        assert.equal(ve.blockedFromCurrent, false, `${label} [${surface}]: non-outgoing edge ${ve.id} cannot be blocked`);
        assert.equal(ve.infoOnlyFromCurrent, false, `${label} [${surface}]: non-outgoing edge ${ve.id} cannot be infoOnly`);
      }
    }
  }
  return { vm, ml, el };
}

test('P2 regression: engine vs minimap & expanded map preserve full edge endpoint set including non-adjacent Z02A<->Z04 at Z01', () => {
  // 1. Exact P2 repro: new game -> read-receipt (still at Z01)
  let state = createV03Run(0);
  const v0 = v03View(state);
  assertMapEdgesMatchEngine(v0, 'initial Z01 (3 nodes)');

  const readRes = v03Dispatch(state, buildV03Command(v0, v0.actions.find(a => a.id === 'read-receipt')));
  assert.equal(readRes.ok, true);
  assert.equal(readRes.view.position, 'Z01');

  const { vm: vmZ01, ml: mlZ01, el: elZ01 } = assertMapEdgesMatchEngine(readRes.view, 'after read-receipt at Z01');
  // Specifically assert no duplicate Z01->Z02A and that non-adjacent Z02A<->Z04 & Z04<->Z05 & one-way Z01B->Z02A exist
  for (const [surface, edges] of [
    ['adapter', vmZ01.regionGraph.edges],
    ['minimap', mlZ01.edges.map(e => e.edge)],
    ['expandedMap', elZ01.edges.map(e => e.edge)],
  ]) {
    const z01ToZ02A = edges.filter(
      e => (e.from === 'Z01' && e.to === 'Z02A') || (e.from === 'Z02A' && e.to === 'Z01')
    );
    assert.equal(z01ToZ02A.length, 1, `${surface}: exactly one Z01<->Z02A visual edge`);
    assert.equal(z01ToZ02A[0].id, 'station-gate');
    assert.equal(z01ToZ02A[0].from, 'Z01');
    assert.equal(z01ToZ02A[0].to, 'Z02A');
    assert.equal(z01ToZ02A[0].bidirectional, true);
    assert.equal(z01ToZ02A[0].activeFromCurrent, true);

    const z02aZ04 = edges.filter(
      e => (e.from === 'Z02A' && e.to === 'Z04') || (e.from === 'Z04' && e.to === 'Z02A')
    );
    assert.equal(z02aZ04.length, 1, `${surface}: non-adjacent Z02A<->Z04 must not be dropped`);
    assert.equal(z02aZ04[0].id, 'register-gate');
    assert.equal(z02aZ04[0].from, 'Z02A');
    assert.equal(z02aZ04[0].to, 'Z04');
    assert.equal(z02aZ04[0].bidirectional, true);
    assert.equal(z02aZ04[0].activeFromCurrent, false);
    assert.equal(z02aZ04[0].blockedFromCurrent, false);
    assert.equal(z02aZ04[0].infoOnlyFromCurrent, false);

    const z04Z05 = edges.filter(
      e => (e.from === 'Z04' && e.to === 'Z05') || (e.from === 'Z05' && e.to === 'Z04')
    );
    assert.equal(z04Z05.length, 1, `${surface}: non-adjacent Z04<->Z05 preserved`);
    assert.equal(z04Z05[0].bidirectional, true);

    const oneWay = edges.find(e => e.id === 'barracks-gate');
    assert.ok(oneWay, `${surface}: unidirectional Z01B->Z02A preserved`);
    assert.equal(oneWay.from, 'Z01B');
    assert.equal(oneWay.to, 'Z02A');
    assert.equal(oneWay.bidirectional, false);
    assert.equal(oneWay.activeFromCurrent, false);
  }
  // Click gate preserved: Z04 is revealed and connected to Z02A/Z05, but NOT clickable to travel from Z01
  const z04AtZ01 = vmZ01.regionGraph.nodes.find(n => n.id === 'Z04');
  assert.equal(z04AtZ01.canTravel, false);
  assert.equal(z04AtZ01.blockedTravel, false);
  assert.equal(z04AtZ01.actionId, null);

  // 2. Walk across all exploration nodes (Z01B, Z02A, Z04, Z05, Z02B, Z03) and check full edge coverage at every position
  const stepThrough = (startState, actionIds, routeLabel) => {
    let cur = startState;
    for (const actionId of actionIds) {
      const rv = v03View(cur);
      const act = rv.actions.find(a => a.id === actionId);
      assert.ok(act && act.enabled, `${routeLabel}: action ${actionId} enabled at ${rv.position}`);
      const next = v03Dispatch(cur, buildV03Command(rv, act));
      assert.equal(next.ok, true, `${routeLabel}: dispatch ${actionId}`);
      cur = next.state;
      assertMapEdgesMatchEngine(next.view, `${routeLabel} after ${actionId} @ ${next.view.position}`);
    }
    return cur;
  };

  // Detour to Z01B (checks outgoing unidirectional barracks-gate & non-adjacent edges) -> Z02A -> Z04 -> Z05
  const gateState = stepThrough(
    readRes.state,
    ['station-barracks', 'barracks-gate', 'sign-gate', 'register-gate', 'post-warehouse'],
    'gate-walk'
  );
  // At Z05 after admission, Z05->Z04 uses reverse edge `warehouse-post` oriented from Z05 to Z04
  const vmZ05 = adaptV03View(v03View(gateState));
  const z05ToZ04 = vmZ05.regionGraph.edges.find(e => e.from === 'Z05' && e.to === 'Z04');
  assert.ok(z05ToZ04);
  assert.equal(z05ToZ04.id, 'warehouse-post');
  assert.equal(z05ToZ04.bidirectional, true);
  assert.equal(z05ToZ04.activeFromCurrent, true);

  // Freight walk: Z01 -> Z02B -> Z03 -> Z04 (checks 7-node graph from Z02B, Z03, Z04)
  stepThrough(
    readRes.state,
    ['station-freight', 'wait-freight', 'compare-waybill', 'shed-post'],
    'freight-walk'
  );
});

test('adaptV03View edge deduplication pairs true reverse edges 1-to-1, preserves parallel/unidirectional/self-loop edges and click gates', () => {
  const synthetic = {
    contractVersion: '0.3',
    revision: 3,
    caseId: 'graph-edge-cases',
    profile: 'custom',
    title: '边集测试',
    phase: 'explore',
    position: 'P1',
    region: {
      id: 'test-region',
      nodes: [
        { id: 'P1', label: '起点', x: 0.1, y: 0.5, visited: true },
        { id: 'P2', label: '北站', x: 0.4, y: 0.2, visited: false },
        { id: 'P3', label: '南站', x: 0.4, y: 0.8, visited: false },
        { id: 'P4', label: '远港', x: 0.85, y: 0.5, visited: false },
      ],
      edges: [
        // Bidirectional adjacent where position === edge.to (reverse edge appears second)
        { id: 'p2-to-p1', from: 'P2', to: 'P1', cost: 2 },
        { id: 'p1-to-p2', from: 'P1', to: 'P2', cost: 1 },
        // Bidirectional non-adjacent where P1 connects to edge.from (P2) AND edge.to (P3)
        { id: 'p1-to-p3', from: 'P1', to: 'P3', cost: 1 },
        { id: 'p2-to-p3', from: 'P2', to: 'P3', cost: 2 },
        { id: 'p3-to-p2', from: 'P3', to: 'P2', cost: 3 },
        // Parallel edges between P3 and P4 (two P3->P4, one P4->P3): must pair 1-to-1 and keep extra P3->P4
        { id: 'p3-p4-main', from: 'P3', to: 'P4', cost: 2 },
        { id: 'p3-p4-shortcut', from: 'P3', to: 'P4', cost: 1 },
        { id: 'p4-p3-back', from: 'P4', to: 'P3', cost: 2 },
        // Unidirectional incoming edge to position (P4 -> P1): must NOT reverse or become active from P1
        { id: 'p4-to-p1-oneway', from: 'P4', to: 'P1', cost: 4 },
        // Self-loop: must NOT be marked bidirectional
        { id: 'p2-loop', from: 'P2', to: 'P2', cost: 1 },
      ],
    },
    hotspots: [],
    elapsed: 1,
    parTime: 10,
    timeLimit: 20,
    box: { width: 3, height: 3, items: [] },
    evidence: [],
    identity: { confirmed: false, verifiedSources: [] },
    actions: [
      { id: 'p1-to-p2', type: 'travel', target: 'p1-to-p2', label: '去北站', cost: 3, enabled: true, disabledReason: null, args: { edgeId: 'p1-to-p2' } },
      { id: 'p1-to-p3', type: 'travel', target: 'p1-to-p3', label: '去南站', cost: 1, enabled: false, disabledReason: { code: 'locked', text: '封路' }, args: { edgeId: 'p1-to-p3' } },
    ],
    report: null,
    transitionPreview: null,
  };

  const { vm } = assertMapEdgesMatchEngine(synthetic, 'synthetic-edge-cases');
  const edges = vm.regionGraph.edges;

  // Adjacent bidirectional where edge.to === P1 chooses outgoing p1-to-p2 with real action cost 3
  const p1p2 = edges.find(e => e.id === 'p1-to-p2');
  assert.ok(p1p2);
  assert.equal(p1p2.from, 'P1');
  assert.equal(p1p2.to, 'P2');
  assert.equal(p1p2.bidirectional, true);
  assert.equal(p1p2.cost, 3);
  assert.equal(p1p2.activeFromCurrent, true);

  // Non-adjacent bidirectional P2<->P3 keeps exact endpoints (P2, P3) and original edgeId
  const p2p3 = edges.find(e => e.id === 'p2-to-p3');
  assert.ok(p2p3);
  assert.equal(p2p3.from, 'P2');
  assert.equal(p2p3.to, 'P3');
  assert.equal(p2p3.bidirectional, true);
  assert.equal(p2p3.activeFromCurrent, false);

  // Parallel P3->P4: one paired as bidirectional, second preserved as unidirectional with original edgeId
  const p3p4Main = edges.find(e => e.id === 'p3-p4-main');
  const p3p4Shortcut = edges.find(e => e.id === 'p3-p4-shortcut');
  assert.ok(p3p4Main && p3p4Main.bidirectional === true);
  assert.ok(p3p4Shortcut && p3p4Shortcut.bidirectional === false);

  // Incoming unidirectional P4->P1 stays unidirectional and inactive; P4 cannot be clicked to travel from P1
  const p4p1 = edges.find(e => e.id === 'p4-to-p1-oneway');
  assert.ok(p4p1);
  assert.equal(p4p1.from, 'P4');
  assert.equal(p4p1.to, 'P1');
  assert.equal(p4p1.bidirectional, false);
  assert.equal(p4p1.activeFromCurrent, false);

  // Self-loop stays unidirectional
  const loop = edges.find(e => e.id === 'p2-loop');
  assert.ok(loop && loop.bidirectional === false);

  // Click gates strictly reflect actions[]
  const nodesById = new Map(vm.regionGraph.nodes.map(n => [n.id, n]));
  assert.equal(nodesById.get('P2').canTravel, true);
  assert.equal(nodesById.get('P3').canTravel, false);
  assert.equal(nodesById.get('P3').blockedTravel, true);
  assert.equal(nodesById.get('P4').canTravel, false);
  assert.equal(nodesById.get('P4').actionId, null);
});

test('Stage 2 createV03RunForProfile stays compatible with 1-arg wary and rejects mismatched profiles', () => {
  const calls = [];
  const stage1Mock = {
    createV03Run(...args) {
      calls.push(args);
      return { profile: 'wary', seed: args[0] ?? 0 };
    },
  };
  const waryState = createV03RunForProfile(stage1Mock, 7, 'wary');
  assert.equal(waryState.profile, 'wary');
  assert.deepEqual(calls[0], [7], 'wary calls legacy 1-arg createV03Run(seed)');

  assert.throws(
    () => createV03RunForProfile(stage1Mock, 0, 'indecisive'),
    /暂未支持性格/,
    'never silently falls back to wary when indecisive is requested on a Stage-1-only engine'
  );

  // Real Stage-2 engine creates both wary and indecisive strictly by profile
  const realWary = createV03RunForProfile({ createV03Run }, 0, 'wary');
  const realIndecisive = createV03RunForProfile({ createV03Run }, 0, 'indecisive');
  assert.equal(realWary.profile, 'wary');
  assert.equal(realIndecisive.profile, 'indecisive');
});

test('Stage 2 camera use adaptation supports per-target and parameterized contracts, photo vs original evidence, same-source dedup, and generic outcome layout', () => {
  const fixtureRaw = {
    contractVersion: '0.3',
    revision: 4,
    caseId: 'synthetic-stage2',
    profile: 'indecisive',
    title: '合成阶段二',
    phase: 'explore',
    position: 'S1',
    description: '现场有原件与可拍摄对象。',
    region: {
      id: 'synth',
      nodes: [{ id: 'S1', label: '大厅', shortLabel: '大厅', x: 0.5, y: 0.5, visited: true }],
      edges: [],
    },
    hotspots: [
      { id: 'S1-desk', label: '案台', kind: 'book', u: 0.5, v: 0.6, mode: 'visible', actions: ['shoot-doc', 'use-param-cam'] },
    ],
    elapsed: 3,
    parTime: 10,
    timeLimit: 30,
    box: {
      width: 3,
      height: 3,
      items: [
        { itemId: 'I06', instanceId: 'cam-1', label: '即时相机', origin: 'bureau', width: 1, height: 1, x: 0, y: 0, usesLeft: 4, maxUses: 5 },
        { itemId: 'I01', instanceId: 'doc-1', label: '凭据原件', origin: 'world', width: 1, height: 1, x: 2, y: 2, usesLeft: null, maxUses: null },
      ],
    },
    evidence: [
      { id: 'doc', label: '凭据编号', kind: 'fact', source: 'batch-1', sourceLabel: '驿站批次', text: '纸面编号。', derivedFrom: null, capabilities: ['paper.number'] },
      { id: 'doc-orig', label: '持有凭据原件', kind: 'fact', source: 'batch-1', sourceLabel: '驿站批次', text: '原件在手。', derivedFrom: null, capabilities: ['paper.number', 'seal.inspect'] },
      { id: 'photo-doc', label: '凭据照片', kind: 'fact', role: 'photo', source: 'batch-1', sourceLabel: '驿站批次', text: '照片留存纸面。', derivedFrom: 'doc', capabilities: ['paper.number'] },
      { id: 'cue-1', label: '行为观察', kind: 'fact', role: 'traitCue', source: 'observer-a', sourceLabel: '观察员甲', text: '总等别人先说。', derivedFrom: null, capabilities: [] },
    ],
    identity: { confirmed: false, verifiedSources: [] },
    actions: [
      { id: 'shoot-doc', type: 'use', target: 'doc', targetLabel: '凭据', label: '拍下凭据', cost: 1, enabled: true, disabledReason: null, itemId: 'I06', args: { instanceId: 'cam-1', targetId: 'doc' } },
      {
        id: 'use-param-cam',
        type: 'use',
        target: 'S1',
        label: '选拍物件',
        cost: 1,
        enabled: true,
        disabledReason: null,
        itemId: 'I06',
        args: { instanceId: 'cam-1' },
        targets: [
          { id: 'ledger', label: '值班簿', enabled: true, args: { targetId: 'ledger' } },
          { id: 'notice', label: '旧告示', enabled: false, disabledReason: { code: 'alreadyDone', text: '已拍摄过。' }, args: { targetId: 'notice' } },
        ],
      },
    ],
    report: null,
    transitionPreview: null,
  };

  const vm = adaptV03View(fixtureRaw, { saveNamespace: V03_EXPEDITION_INDECISIVE_KEY });
  assert.equal(vm.v03Box.items[0].usesLeft, 4);
  assert.equal(vm.v03Box.items[0].maxUses, 5);
  assert.equal(vm.v03Box.items[0].consumableUses, true);
  assert.equal(vm.v03Box.items[1].origin, 'world');

  // Camera use picker collects both direct `use` action and expanded parameterized targets
  const useEntries = getUseActionsForItem(vm, 'cam-1');
  assert.equal(useEntries.length, 3);
  assert.equal(useEntries[0].action.id, 'shoot-doc');
  assert.deepEqual(
    buildV03Command(fixtureRaw, useEntries[0].action, useEntries[0].extraArgs),
    { type: 'use', actionId: 'shoot-doc', revision: 4, args: { instanceId: 'cam-1', targetId: 'doc' } }
  );
  assert.deepEqual(
    buildV03Command(fixtureRaw, useEntries[1].action, useEntries[1].extraArgs),
    { type: 'use', actionId: 'use-param-cam', revision: 4, args: { instanceId: 'cam-1', targetId: 'ledger' } }
  );
  assert.equal(useEntries[2].disabled, true);
  assert.equal(useEntries[2].disabledReason, '已拍摄过。');

  // Picker modal layout stays inside panel with zero overlap
  const pl = usePickerLayout(SCENE, useEntries);
  assert.ok(inside(pl.statusBar, pl.panel));
  assert.ok(inside(pl.cancelBtn, pl.panel));
  for (let i = 0; i < pl.items.length; i++) {
    assert.ok(inside(pl.items[i].rect, pl.panel));
    assert.ok(!overlaps(pl.items[i].rect, pl.cancelBtn));
    for (let j = i + 1; j < pl.items.length; j++) {
      assert.ok(!overlaps(pl.items[i].rect, pl.items[j].rect));
    }
  }

  // Evidence distinguishes photo vs original, tracks source & same-source dedup, and flags no-seal on photo
  assert.equal(vm.v03EvidenceSummary.totalCount, 4);
  assert.equal(vm.v03EvidenceSummary.uniqueSourceCount, 2, '3 same-source items + 1 observer = 2 unique sources');
  assert.equal(vm.v03EvidenceSummary.photoCount, 1);
  assert.equal(vm.v03EvidenceSummary.originalCount, 1);
  assert.equal(vm.v03EvidenceSummary.traitCueCount, 1);

  const photo = vm.evidence.find(e => e.id === 'photo-doc');
  const orig = vm.evidence.find(e => e.id === 'doc-orig');
  assert.equal(photo.isPhoto, true);
  assert.equal(photo.mediaBadge, '现场照片');
  assert.equal(photo.cannotVerifySeal, true);
  assert.equal(photo.derivedFromLabel, '凭据编号');
  assert.equal(photo.sameSourceCount, 3);
  assert.ok(photo.capabilityNote.includes('火漆') && !photo.capabilityNote.includes('信使'));
  assert.equal(orig.isOriginal, true);
  assert.equal(orig.mediaBadge, '原件');
  assert.equal(orig.cannotVerifySeal, false);

  // Generic settlement outcome lines (non-story synthetic report) fit inside settlement layout without overlap
  const settledRaw = {
    ...fixtureRaw,
    phase: 'complete',
    report: {
      caseId: 'synthetic-stage2',
      profile: 'indecisive',
      endingId: 'custom-optimal',
      outcome: {
        speaker: '当事者',
        quote: '我听明白了双方的话，我想自己决定回去。',
        result: '两方退场后，当事者独立确认并顺利返程。',
      },
      breakdown: {
        policy: 'v03-base-time',
        configId: 'synth-1',
        solution: '当事者独立决定',
        baseTier: 'optimal',
        baseScore: 90,
        elapsed: 10,
        parTime: 10,
        timeAdjustment: 0,
        total: 90,
        cleverBonus: null,
      },
    },
  };
  const settledVm = adaptV03View(settledRaw, { saveNamespace: V03_EXPEDITION_INDECISIVE_KEY });
  assert.equal(settledVm.settlement.caseHeader.outcomeLines.length, 2);
  assert.ok(settledVm.settlement.caseHeader.outcomeLines[0].includes('当事者：'));
  assert.ok(settledVm.settlement.caseHeader.outcomeLines[1].includes('独立确认'));
  const sl = settlementLayout(SCENE, []);
  assert.ok(!overlaps(sl.isolationBanner, sl.summaryBox));
  assert.ok(!overlaps(sl.summaryBox, sl.scoreColumns[0].rect));
  assert.ok(!overlaps(sl.scoreColumns[0].rect, sl.timeBox));
  assert.ok(!overlaps(sl.timeBox, sl.restartBtn));
});

test('Stage 2 real engine integration: camera shoot before read avoids leaking raw derivedFrom id, and Stage 1 wary save remains loadable', () => {
  // Shoot receipt before reading receipt -> derivedFromLabel uses readable label without leaking raw ID
  const s0 = createV03Run(0, 'wary');
  const v0 = v03View(s0);
  const vm0 = adaptV03View(v0);
  const camUse = getUseActionsForItem(vm0, 'camera-1').find(e => e.action.id === 'shoot-receipt');
  assert.ok(camUse && !camUse.disabled);
  const res = v03Dispatch(s0, buildV03Command(v0, camUse.action, camUse.extraArgs));
  assert.equal(res.ok, true);
  const vm1 = adaptV03View(res.view);
  assert.equal(vm1.v03Box.items[0].usesLeft, 4);
  const photo = vm1.evidence.find(e => e.id === 'photo-receipt');
  assert.ok(photo && photo.isPhoto && photo.cannotVerifySeal);
  assert.ok(photo.derivedFromLabel && !photo.derivedFromLabel.includes('receipt'), 'never leaks raw internal evidence ID');

  // Stage 1 wary save compatibility: loadV03Save accepts Stage 1 wary save and renders empty box
  const stage1Save = {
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
    history: ['read-receipt'],
  };
  const loaded = loadV03Save(JSON.stringify(stage1Save), 'wary');
  assert.deepEqual(loaded, stage1Save);
  assert.equal(loadV03Save(JSON.stringify(stage1Save), 'indecisive'), null, 'wary save rejected on indecisive slot');
  const legacyVm = adaptV03View(v03View(loaded));
  assert.equal(legacyVm.v03Box.items.length, 0);
  assert.equal(legacyVm.regionGraph.nodes.length, 6);
});

test('Stage 3 adapter & pure modal layouts handle 3x3 rotation, pickupPreview discard options, pairMatch, discard, and rearrange without hardcoding story names', () => {
  const synthStage3 = {
    contractVersion: '0.3',
    revision: 9,
    caseId: 'synthetic-box-case',
    profile: 'custom',
    title: '合成阶段三',
    phase: 'explore',
    position: 'R1',
    description: '测试真实 3×3 背包与双点配对。',
    region: {
      id: 'synth-reg',
      nodes: [{ id: 'R1', label: '仓库', shortLabel: '仓库', x: 0.5, y: 0.5, visited: true }],
      edges: [],
    },
    hotspots: [
      { id: 'R1-shelf', label: '货架', kind: 'crate', u: 0.5, v: 0.6, mode: 'visible', actions: ['take-big', 'match-pair'] },
      { id: 'R1-bag', label: '随身箱', kind: 'crate', u: 0.85, v: 0.78, mode: 'tool', actions: ['discard-box'] },
    ],
    elapsed: 4,
    parTime: 12,
    timeLimit: 30,
    box: {
      width: 3,
      height: 3,
      items: [
        { instanceId: 'box-a', itemId: 'X05', label: '硬壳方盒', origin: 'world', width: 2, height: 2, x: 0, y: 0, rotation: 0, rotatable: false, usesLeft: null, maxUses: null },
        { instanceId: 'wedge-a', itemId: 'X02', label: '长条木塞', origin: 'world', width: 1, height: 2, x: 0, y: 2, rotation: 90, rotatable: true, usesLeft: 1, maxUses: 1 },
        { instanceId: 'strip-a', itemId: 'X04', label: '双端试纸', origin: 'world', width: 1, height: 1, x: 2, y: 0, rotation: 0, rotatable: false, usesLeft: 1, maxUses: 1 },
      ],
    },
    evidence: [],
    identity: { confirmed: false, verifiedSources: [] },
    actions: [
      {
        id: 'take-big',
        type: 'pickup',
        target: 'box-b',
        label: '携带索引柜',
        cost: 1,
        enabled: true,
        disabledReason: null,
        item: { instanceId: 'box-b', itemId: 'X03', label: '索引柜', origin: 'world', width: 2, height: 2, rotatable: false, usesLeft: null, maxUses: null },
        args: { instanceId: 'box-b' },
        pickupPreview: {
          fits: false,
          placements: [],
          discardOptions: [
            {
              instanceIds: ['box-a'],
              placements: [
                { instanceId: 'box-b', x: 0, y: 0, rotation: 0 },
                { instanceId: 'wedge-a', x: 0, y: 2, rotation: 90 },
                { instanceId: 'strip-a', x: 2, y: 0, rotation: 0 },
              ],
            },
          ],
        },
      },
      {
        id: 'match-pair',
        type: 'pairMatch',
        target: 'R1',
        itemId: 'X04',
        label: '比对两处样本',
        cost: 2,
        enabled: true,
        disabledReason: null,
        args: { instanceId: 'strip-a' },
        pairOptions: {
          first: [
            { id: 'ep-1', label: '端点甲' },
            { id: 'ep-2', label: '端点乙' },
          ],
          second: [
            { id: 'ep-1', label: '端点甲' },
            { id: 'ep-2', label: '端点乙' },
          ],
        },
      },
      {
        id: 'discard-box',
        type: 'discard',
        target: 'box-a',
        instanceId: 'box-a',
        label: '舍弃硬壳方盒',
        cost: 0,
        enabled: true,
        disabledReason: null,
        args: { instanceId: 'box-a' },
      },
      {
        id: 'rearrange-1',
        type: 'rearrange',
        target: 'R1',
        label: '整理排格',
        cost: 0,
        enabled: true,
        disabledReason: null,
        args: {},
      },
    ],
    report: null,
    transitionPreview: null,
  };

  const vm = adaptV03View(synthStage3);
  assert.equal(vm.v03Box.usedCells, 7);
  assert.equal(vm.v03Box.freeCells, 2);

  // Rotated 1x2 item at 90° occupies 2x1 on the grid while retaining baseWidth/baseHeight
  const wedge = vm.v03Box.items.find(it => it.instanceId === 'wedge-a');
  assert.equal(wedge.baseWidth, 1);
  assert.equal(wedge.baseHeight, 2);
  assert.equal(wedge.width, 2);
  assert.equal(wedge.height, 1);
  assert.equal(wedge.rotation, 90);
  assert.equal(wedge.rotatable, true);

  // Bag tool hotspot stays hidden until discardable item is selected
  assert.deepEqual(hotspots(SAFE_SCENE, vm, null).map(h => h.id), ['R1-shelf']);
  assert.deepEqual(hotspots(SAFE_SCENE, vm, 'box-a').map(h => h.id), ['R1-shelf', 'R1-bag']);

  // Pickup preview + atomic discard command builder
  const pickupAct = vm.actions.find(a => a.id === 'take-big');
  assert.equal(pickupAct.pickupPreview.fits, false);
  assert.equal(pickupAct.pickupPreview.discardOptions.length, 1);
  const tiles = resolvePreviewGridItems(vm.v03Box, pickupAct, pickupAct.pickupPreview.discardOptions[0].placements);
  const newTile = tiles.find(t => t.instanceId === 'box-b');
  assert.ok(newTile && newTile.isNew && newTile.width === 2 && newTile.height === 2);
  const pickupArgs = buildPickupCommandArgs(pickupAct, 0);
  const pickupCmd = buildV03Command(synthStage3, pickupAct, pickupArgs);
  assert.deepEqual(pickupCmd, {
    type: 'pickup',
    actionId: 'take-big',
    revision: 9,
    args: {
      instanceId: 'box-b',
      discardInstanceIds: ['box-a'],
      placements: [
        { instanceId: 'box-b', x: 0, y: 0, rotation: 0 },
        { instanceId: 'wedge-a', x: 0, y: 2, rotation: 90 },
        { instanceId: 'strip-a', x: 2, y: 0, rotation: 0 },
      ],
    },
  });

  // PairMatch helper & command builder
  const pairActs = getPairMatchActionsForItem(vm, 'strip-a');
  assert.equal(pairActs.length, 1);
  const pairArgs = buildPairMatchCommandArgs(pairActs[0], 'ep-1', 'ep-2');
  assert.deepEqual(buildV03Command(synthStage3, pairActs[0], pairArgs), {
    type: 'pairMatch',
    actionId: 'match-pair',
    revision: 9,
    args: { instanceId: 'strip-a', firstTargetId: 'ep-1', secondTargetId: 'ep-2' },
  });

  // Discard & rearrange helpers
  assert.equal(getDiscardActionForItem(vm, 'box-a')?.id, 'discard-box');
  assert.equal(getDiscardActionForItem(vm, 'strip-a'), null);
  assert.equal(getRearrangeActions(vm).length, 1);
  const candidates = computeRearrangeCandidates(vm.v03Box);
  assert.ok(candidates.length >= 1, 'rearrange generates at least one alternative valid 3x3 layout');

  // Pure WebGL modal layouts stay inside panel bounds with zero overlap
  const pl = pickupConfirmLayout(SCENE, pickupAct.pickupPreview);
  assert.ok(inside(pl.gridBox, pl.panel));
  assert.ok(inside(pl.statusBanner, pl.panel));
  assert.ok(inside(pl.optionsArea, pl.panel));
  assert.ok(inside(pl.detailBox, pl.panel));
  assert.ok(inside(pl.confirmBtn, pl.panel));
  assert.ok(inside(pl.cancelBtn, pl.panel));
  assert.ok(!overlaps(pl.gridBox, pl.statusBanner));
  assert.ok(!overlaps(pl.gridBox, pl.optionsArea));
  assert.ok(!overlaps(pl.confirmBtn, pl.cancelBtn));
  for (const b of pl.discardButtons) {
    assert.ok(inside(b.rect, pl.optionsArea));
  }

  const pml = pairMatchLayout(SCENE, pairActs[0].pairOptions);
  assert.ok(inside(pml.statusBar, pml.panel));
  assert.ok(inside(pml.firstCol, pml.panel));
  assert.ok(inside(pml.secondCol, pml.panel));
  assert.ok(!overlaps(pml.firstCol, pml.secondCol));
  assert.ok(!overlaps(pml.proceedBtn, pml.cancelBtn));
  for (const it of pml.firstItems) assert.ok(inside(it.rect, pml.firstCol));
  for (const it of pml.secondItems) assert.ok(inside(it.rect, pml.secondCol));

  const rl = rearrangeLayout(SCENE, candidates);
  assert.ok(inside(rl.gridBox, rl.panel));
  assert.ok(inside(rl.listArea, rl.panel));
  assert.ok(!overlaps(rl.gridBox, rl.listArea));
  assert.ok(!overlaps(rl.applyBtn, rl.cancelBtn));
});

test('Stage 3 real engine integration: I05/I01/I02/I03 atomic discard+pickup and I04 M+S dual-point sampling', () => {
  const step = (state, actionId, extraArgs = null) => {
    const raw = v03View(state);
    const vm = adaptV03View(raw);
    const act = vm.actions.find(a => a.id === actionId);
    assert.ok(act && act.enabled, `action ${actionId} enabled at ${raw.position}`);
    const res = v03Dispatch(state, buildV03Command(raw, act, extraArgs));
    assert.equal(res.ok, true, `dispatch ${actionId} succeeded`);
    return res.state;
  };

  let s = createV03Run(0, 'wary');
  s = step(s, 'read-receipt');
  s = step(s, 'take-cup');
  s = step(s, 'take-original');
  s = step(s, 'station-freight');
  // Take I02 wooden wedge (1x2 rotatable) and explicitly choose 90° horizontal rotation via buildPickupCommandArgs
  const rawAtZ02B = v03View(s);
  const vmAtZ02B = adaptV03View(rawAtZ02B);
  const takeWedge = vmAtZ02B.actions.find(a => a.id === 'take-wedge');
  assert.ok(takeWedge && takeWedge.enabled && takeWedge.pickupPreview.fits === true);
  assert.equal(takeWedge.pickupPreview.incomingItem.rotatable, true);
  const rotatedLayout = [
    { instanceId: 'cup-1', x: 0, y: 0, rotation: 0 },
    { instanceId: 'wedge-1', x: 0, y: 2, rotation: 90 },
    { instanceId: 'camera-1', x: 2, y: 0, rotation: 0 },
    { instanceId: 'receipt-1', x: 2, y: 1, rotation: 0 },
  ];
  s = step(s, 'take-wedge', buildPickupCommandArgs(takeWedge, null, rotatedLayout));
  const vmWithWedge = adaptV03View(v03View(s));
  const wedgeItem = vmWithWedge.v03Box.items.find(it => it.instanceId === 'wedge-1');
  assert.ok(wedgeItem && wedgeItem.rotatable && wedgeItem.rotation === 90 && wedgeItem.width === 2 && wedgeItem.height === 1);
  // Use wedge to enter Z03 early
  s = step(s, 'use-wedge');
  const vmAtZ03 = adaptV03View(v03View(s));
  assert.equal(vmAtZ03.position, 'Z03');
  assert.equal(vmAtZ03.v03Box.items.some(it => it.instanceId === 'wedge-1'), false, 'consumed wedge removed');

  // At Z03 holding cup-1 (2x2) + camera-1 (1x1) + receipt-1 (1x1): take-cabinet (2x2) must require discarding cup-1
  const takeCab = vmAtZ03.actions.find(a => a.id === 'take-cabinet');
  assert.ok(takeCab && takeCab.enabled && takeCab.pickupPreview.fits === false);
  assert.equal(takeCab.pickupPreview.discardOptions.length, 1);
  assert.deepEqual(takeCab.pickupPreview.discardOptions[0].instanceIds, ['cup-1']);
  s = step(s, 'take-cabinet', buildPickupCommandArgs(takeCab, 0));
  const vmAfterSwap = adaptV03View(v03View(s));
  assert.equal(vmAfterSwap.v03Box.items.some(it => it.instanceId === 'cup-1'), false);
  assert.equal(vmAfterSwap.v03Box.items.some(it => it.instanceId === 'cabinet-1'), true);
  assert.equal(vmAfterSwap.v03Box.items.some(it => it.instanceId === 'receipt-1'), true);

  // Move to Z04 -> take I04 strip, touch stone, ask medic -> verify single contact blocks pairMatch
  s = step(s, 'compare-waybill');
  s = step(s, 'shed-post');
  s = step(s, 'take-strip');
  s = step(s, 'touch-stone');
  s = step(s, 'ask-medic');
  const vmSingleContact = adaptV03View(v03View(s));
  const pairIncomplete = getPairMatchActionsForItem(vmSingleContact, 'strip-1')[0];
  assert.ok(pairIncomplete && pairIncomplete.disabled && pairIncomplete.disabledCode === 'pairIncomplete');
  assert.equal(pairIncomplete.pairOptions.first.length, 1);

  // Move to Z05 -> touch object -> pairMatch grants S -> M+S identifies without R!
  s = step(s, 'post-warehouse');
  s = step(s, 'match-wrist');
  s = step(s, 'touch-object');
  const vmDualContact = adaptV03View(v03View(s));
  const pairReady = getPairMatchActionsForItem(vmDualContact, 'strip-1')[0];
  assert.ok(pairReady && pairReady.enabled && pairReady.pairOptions.first.length === 2);
  s = step(s, 'match-residue', buildPairMatchCommandArgs(pairReady, 'stone-residue', 'object-residue'));
  const vmMatched = adaptV03View(v03View(s));
  assert.equal(vmMatched.v03Box.items.some(it => it.instanceId === 'strip-1'), false, 'strip consumed after valid pairMatch');
  assert.ok(vmMatched.v03Identity.verifiedSources.includes('M') && vmMatched.v03Identity.verifiedSources.includes('S'));
  s = step(s, 'identify');
  assert.equal(adaptV03View(v03View(s)).v03Identity.confirmed, true, 'M+S confirms identity without R');
});

test('Stage 4 synthetic contract mock: transitionPreview, separate supplyPoints ledger, refills (incl. already full), finale, and pure WebGL layouts', () => {
  const synthAwaiting = {
    contractVersion: '0.3',
    revision: 18,
    caseId: 'synth-case-1',
    profile: 'custom',
    title: '合成首案',
    phase: 'complete',
    caseIndex: 0,
    totalCaseCount: 2,
    campaignStatus: 'awaitingTransition',
    supplyPoints: 0,
    position: 'END1',
    region: { id: 'reg-1', nodes: [{ id: 'END1', label: '首案结案', x: 0.8, y: 0.5, visited: true }], edges: [] },
    hotspots: [],
    elapsed: 11,
    parTime: 12,
    timeLimit: 30,
    box: {
      width: 3,
      height: 3,
      items: [
        { instanceId: 'cam-1', itemId: 'I06', label: '即时相机', origin: 'bureau', width: 1, height: 1, x: 0, y: 0, rotation: 0, usesLeft: 1, maxUses: 5 },
        { instanceId: 'gear-1', itemId: 'B02', label: '测光表', origin: 'bureau', width: 1, height: 1, x: 1, y: 0, rotation: 0, usesLeft: 3, maxUses: 3 },
        { instanceId: 'doc-1', itemId: 'I01', label: '回执原件', origin: 'world', width: 1, height: 1, x: 2, y: 0, rotation: 0, usesLeft: null, maxUses: null },
        { instanceId: 'cab-1', itemId: 'I03', label: '双联签柜', origin: 'world', width: 2, height: 2, x: 0, y: 1, rotation: 0, usesLeft: null, maxUses: null },
      ],
    },
    evidence: [
      { id: 'photo-1', label: '原件照片', kind: 'fact', role: 'photo', source: 'batch-a', sourceLabel: '驿站', derivedFrom: 'doc-read', capabilities: ['paper.number'] },
    ],
    identity: { confirmed: true, verifiedSources: ['M', 'R'] },
    report: {
      caseId: 'synth-case-1',
      profile: 'custom',
      endingId: 'opt-1',
      breakdown: { policy: 'v03-base-time', configId: 'mock-4', solution: '最优结案', baseTier: 'optimal', baseScore: 90, elapsed: 11, parTime: 12, timeAdjustment: 2, total: 92, cleverBonus: null },
    },
    reports: [
      {
        caseIndex: 0,
        caseId: 'synth-case-1',
        profile: 'custom',
        endingId: 'opt-1',
        breakdown: { policy: 'v03-base-time', configId: 'mock-4', solution: '最优结案', baseTier: 'optimal', baseScore: 90, elapsed: 11, parTime: 12, timeAdjustment: 2, total: 92, cleverBonus: null },
        evidence: [
          { id: 'photo-1', label: '原件照片', kind: 'fact', role: 'photo', source: 'batch-a', sourceLabel: '驿站', derivedFrom: 'doc-read', capabilities: ['paper.number'] },
        ],
      },
    ],
    lastTransition: null,
    transitionPreview: [
      {
        mode: 'direct',
        actionId: 'transition-direct',
        label: '带物直行',
        targetLabel: '合成次案',
        keep: [
          { instanceId: 'cam-1', itemId: 'I06', label: '即时相机', x: 0, y: 0, rotation: 0, usesLeft: 1, maxUses: 5 },
          { instanceId: 'gear-1', itemId: 'B02', label: '测光表', x: 1, y: 0, rotation: 0, usesLeft: 3, maxUses: 3 },
          { instanceId: 'doc-1', itemId: 'I01', label: '回执原件', x: 2, y: 0, rotation: 0, usesLeft: null, maxUses: null },
          { instanceId: 'cab-1', itemId: 'I03', label: '双联签柜', x: 0, y: 1, rotation: 0, usesLeft: null, maxUses: null },
        ],
        refills: [],
        exchange: [],
        supplyPoints: 0,
      },
      {
        mode: 'resupply',
        actionId: 'transition-resupply',
        label: '途中回补',
        targetLabel: '合成次案',
        keep: [
          { instanceId: 'cam-1', itemId: 'I06', label: '即时相机', x: 0, y: 0, rotation: 0, usesLeft: 1, maxUses: 5 },
          { instanceId: 'gear-1', itemId: 'B02', label: '测光表', x: 1, y: 0, rotation: 0, usesLeft: 3, maxUses: 3 },
        ],
        refills: [
          { instanceId: 'cam-1', label: '即时相机', from: 1, to: 5 },
          { instanceId: 'gear-1', label: '测光表', from: 3, to: 3 },
        ],
        exchange: [
          { instanceId: 'doc-1', itemId: 'I01', label: '回执原件', points: 1 },
          { instanceId: 'cab-1', itemId: 'I03', label: '双联签柜', points: 2 },
        ],
        supplyPoints: 3,
      },
    ],
    actions: [
      { id: 'transition-direct', type: 'transition', target: 'direct', label: '带物直行', targetLabel: '合成次案', cost: 0, enabled: true, disabledReason: null, args: { mode: 'direct' } },
      { id: 'transition-resupply', type: 'transition', target: 'resupply', label: '途中回补', targetLabel: '合成次案', cost: 0, enabled: true, disabledReason: null, args: { mode: 'resupply' } },
    ],
  };

  const vm = adaptV03View(synthAwaiting);
  assert.equal(vm.caseIndex, 0);
  assert.equal(vm.totalCaseCount, 2);
  assert.equal(vm.campaignStatus, 'awaitingTransition');
  assert.equal(vm.supplyPoints, 0);
  assert.equal(vm.wallet, null, 'v0.3 never mixes supplyPoints into legacy wallet');
  assert.equal(vm.headerLabel, '第 1/2  ·  合成首案');

  // Supply points are separate from the final score.
  assert.deepEqual(vm.settlement.scoreColumns.map(c => c.title), ['解法', '总分']);
  assert.equal(vm.settlement.scoreColumns[1].valueText, '92');
  assert.equal(vm.settlement.supplyPoints, 0);
  assert.equal(vm.settlement.isAwaitingTransition, true);
  assert.equal(vm.settlement.isCampaignFinished, false);
  assert.equal(vm.settlement.transitionOptions.length, 2);

  const resupplyOpt = getTransitionOption(vm, 'transition-resupply');
  assert.ok(resupplyOpt);
  assert.equal(resupplyOpt.keep.length, 2);
  assert.equal(resupplyOpt.keep[0].usesLeft, 1, 'keep reflects pre-execution usesLeft');
  assert.equal(resupplyOpt.refills.length, 2);
  assert.equal(resupplyOpt.refills[0].delta, 4);
  assert.equal(resupplyOpt.refills[0].alreadyFull, false);
  assert.equal(resupplyOpt.refills[1].alreadyFull, true, 'already-full bureau supply preserved in refills');
  assert.equal(resupplyOpt.exchange.length, 2);
  assert.equal(resupplyOpt.exchange[0].points, 1);
  assert.equal(resupplyOpt.exchange[1].points, 2);
  assert.equal(resupplyOpt.supplyPoints, 3);

  // Command matches exact interface.md contract (1-key args: {mode})
  const cmd = buildV03Command(synthAwaiting, resupplyOpt.action);
  assert.deepEqual(cmd, {
    type: 'transition',
    actionId: 'transition-resupply',
    revision: 18,
    args: { mode: 'resupply' },
  });

  // Pure WebGL layouts: settlement, transitionPreview, reportsLedger all stay inside panel with zero overlap
  const sl = settlementLayout(SCENE, vm.settlement.transitionActions, { reportsCount: vm.reports.length });
  const slBoxes = [
    sl.isolationBanner,
    sl.summaryBox,
    ...sl.scoreColumns.map(c => c.rect),
    sl.timeBox,
    sl.supplyBalanceBox,
    sl.campaignLedgerBox,
    ...sl.transitionButtons.map(b => b.rect),
    sl.reportsReviewBtn,
    sl.restartBtn,
    sl.returnHomeBtn,
  ].filter(Boolean);
  for (let i = 0; i < slBoxes.length; i++) {
    assert.ok(inside(slBoxes[i], sl.panel), `settlement box ${i} inside panel`);
    for (let j = i + 1; j < slBoxes.length; j++) {
      assert.ok(!overlaps(slBoxes[i], slBoxes[j]), `settlement box ${i} does not overlap ${j}`);
    }
  }

  const tpl = transitionPreviewLayout(SCENE, vm.settlement.transitionOptions);
  const tplBoxes = [
    tpl.modeBar,
    tpl.keepBox,
    tpl.refillsBox,
    tpl.exchangeBox,
    tpl.pointsBox,
    tpl.noticeBar,
    tpl.confirmBtn,
    tpl.cancelBtn,
  ];
  for (let i = 0; i < tplBoxes.length; i++) {
    assert.ok(inside(tplBoxes[i], tpl.panel), `transitionPreview box ${i} inside panel`);
    for (let j = i + 1; j < tplBoxes.length; j++) {
      assert.ok(!overlaps(tplBoxes[i], tplBoxes[j]), `transitionPreview box ${i} does not overlap ${j}`);
    }
  }
  for (const tab of tpl.modeTabs) {
    assert.ok(inside(tab.rect, tpl.modeBar));
    assert.ok(!overlaps(tab.rect, tpl.targetBadge));
  }

  const rll = reportsLedgerLayout(SCENE, vm.reports);
  const rllBoxes = [...rll.caseTabs.map(t => t.rect), rll.summaryBox, rll.evidenceBox, rll.prevEvBtn, rll.nextEvBtn, rll.backBtn];
  for (let i = 0; i < rllBoxes.length; i++) {
    assert.ok(inside(rllBoxes[i], rll.panel), `reportsLedger box ${i} inside panel`);
    for (let j = i + 1; j < rllBoxes.length; j++) {
      assert.ok(!overlaps(rllBoxes[i], rllBoxes[j]), `reportsLedger box ${i} does not overlap ${j}`);
    }
  }

  // Archived photo in reports preserves derivedFrom, source, capabilities
  assert.equal(vm.reports.length, 1);
  assert.equal(vm.reports[0].evidence[0].isPhoto, true);
  assert.equal(vm.reports[0].evidence[0].derivedFrom, 'doc-read');
  assert.equal(vm.reports[0].evidence[0].source, 'batch-a');
  assert.deepEqual(vm.reports[0].evidence[0].capabilities, ['paper.number']);
});

test('Stage 4 real engine integration: Z07->G01 direct (with cabinet-1) and resupply (without cabinet-1 dual ledgers) both reach optimal ending and finalReturn finale', () => {
  const step = (state, actionId, extraArgs = null) => {
    const raw = v03View(state);
    const vm = adaptV03View(raw);
    const act = vm.actions.find(a => a.id === actionId);
    assert.ok(act && act.enabled, `action ${actionId} enabled at ${raw.position} (case ${raw.caseId})`);
    const res = v03Dispatch(state, buildV03Command(raw, act, extraArgs));
    assert.equal(res.ok, true, `dispatch ${actionId} succeeded`);
    return res.state;
  };

  // Close Case 1 (Z07) holding camera-1 (4/5), receipt-1 (I01), cabinet-1 (I03)
  let s1 = createV03Run(0, 'wary');
  s1 = step(s1, 'read-receipt');
  s1 = step(s1, 'shoot-receipt'); // camera 5 -> 4, photo archived in Case 1 report
  s1 = step(s1, 'take-original');
  s1 = step(s1, 'station-freight');
  s1 = step(s1, 'wait-freight');
  s1 = step(s1, 'compare-waybill');
  s1 = step(s1, 'take-cabinet');
  s1 = step(s1, 'shed-post');
  s1 = step(s1, 'ask-medic');
  s1 = step(s1, 'ask-registrar');
  s1 = step(s1, 'post-warehouse');
  s1 = step(s1, 'match-wrist');
  s1 = step(s1, 'match-notch');
  s1 = step(s1, 'identify');
  s1 = step(s1, 'wary-neutral');

  const rawZ07 = v03View(s1);
  const vmZ07 = adaptV03View(rawZ07);
  assert.equal(vmZ07.campaignStatus, 'awaitingTransition');
  assert.equal(vmZ07.supplyPoints, 0);
  assert.equal(vmZ07.settlement.transitionOptions.length, 2);

  const directOpt = getTransitionOption(vmZ07, 'direct');
  const resupplyOpt = getTransitionOption(vmZ07, 'resupply');
  assert.equal(directOpt.keep.length, 3);
  assert.equal(directOpt.supplyPoints, 0);
  assert.equal(resupplyOpt.keep.length, 1);
  assert.equal(resupplyOpt.refills[0].from, 4);
  assert.equal(resupplyOpt.refills[0].to, 5);
  assert.equal(resupplyOpt.exchange.length, 2);
  assert.equal(resupplyOpt.supplyPoints, 3);

  // Branch A: direct -> G01 with cabinet-1 -> single-canvas use compare-batch + pump device -> optimal -> finalReturn
  let sDirect = step(s1, 'transition-direct');
  // Stale revision rejected without double-settlement
  const staleRes = v03Dispatch(sDirect, buildV03Command(rawZ07, directOpt.action));
  assert.equal(staleRes.ok, false);
  assert.equal(staleRes.reason.code, 'staleRevision');

  const vmG01Direct = adaptV03View(v03View(sDirect));
  assert.equal(vmG01Direct.caseIndex, 1);
  assert.equal(vmG01Direct.position, 'G01');
  assert.equal(vmG01Direct.supplyPoints, 0);
  assert.equal(vmG01Direct.v03Box.items.find(i => i.instanceId === 'camera-1').usesLeft, 4);
  assert.ok(vmG01Direct.v03Box.items.some(i => i.instanceId === 'cabinet-1'));
  // Review the two field menus separately, including their locked rows.
  const g01Spots = hotspots(SAFE_SCENE, vmG01Direct, 'cabinet-1');
  for (const [id, expectedActions] of [
    ['G01-desk', ['compare-batch', 'link-rows', 'visit-intake', 'visit-outlet', 'visit-pump']],
    ['pump-operator', ['discuss-handoff', 'confirm-handoff', 'operator-handoff']],
  ]) {
    const spot = g01Spots.find(h => h.id === id);
    assert.ok(spot, `${id} has a scene hotspot`);
    assert.deepEqual(spot.actions.map(a => a.id), expectedActions);
    const radial = radialMenuLayout(spot, spot.actions, SCENE);
    assert.ok(radial && inside(radial.header, SCENE));
    assert.deepEqual(radial.items.map(it => it.action.id), expectedActions);
    for (const [i, it] of radial.items.entries()) {
      assert.ok(inside(it.rect, SCENE));
      for (const other of radial.items.slice(i + 1)) assert.ok(!overlaps(it.rect, other.rect));
    }
  }
  // Cabinet tool use exposed via getUseActionsForItem (non-consumable)
  const cabUse = getUseActionsForItem(vmG01Direct, 'cabinet-1');
  assert.equal(cabUse.length, 1);
  assert.equal(cabUse[0].action.id, 'compare-batch');
  assert.equal(cabUse[0].action.meta.consumes.length, 0);

  sDirect = step(sDirect, 'compare-batch');
  sDirect = step(sDirect, 'visit-pump');
  sDirect = step(sDirect, 'inspect-gauge');
  sDirect = step(sDirect, 'back-pump');
  sDirect = step(sDirect, 'discuss-handoff');
  sDirect = step(sDirect, 'confirm-handoff');
  const beforeHandoff = v03View(sDirect);
  const handoff = hotspots(SAFE_SCENE, adaptV03View(beforeHandoff), null)
    .find(h => h.id === 'pump-operator').actions.find(a => a.id === 'operator-handoff');
  assert.ok(handoff.enabled && handoff.requiresConfirmation);
  assert.equal(handoff.label, '与值班员当面完成交接');
  assert.deepEqual(buildV03Command(beforeHandoff, handoff).args, { targetId: 'pump-operator' });
  assert.equal(beforeHandoff.report, null);
  sDirect = step(sDirect, 'operator-handoff');

  const vmG01DirectSettled = adaptV03View(v03View(sDirect));
  assert.equal(vmG01DirectSettled.campaignStatus, 'awaitingTransition');
  assert.equal(v03View(sDirect).report.breakdown.baseTier, 'optimal');
  assert.equal(vmG01DirectSettled.settlement.transitionOptions.length, 1);
  const finDirectOpt = getTransitionOption(vmG01DirectSettled, 'finalReturn');
  assert.equal(finDirectOpt.targetLabel, '管理局');
  assert.equal(finDirectOpt.supplyPoints, 3);
  assert.equal(finDirectOpt.refills[0].from, 4);
  assert.equal(finDirectOpt.refills[0].to, 5);

  sDirect = step(sDirect, 'transition-finalReturn');
  const vmDirectDone = adaptV03View(v03View(sDirect));
  assert.equal(vmDirectDone.campaignStatus, 'finished');
  assert.equal(vmDirectDone.supplyPoints, 3);
  assert.equal(vmDirectDone.actions.length, 0);
  assert.equal(vmDirectDone.reports.length, 2);
  assert.ok(vmDirectDone.reports[0].evidence.some(e => e.isPhoto && e.derivedFrom === 'receipt'));
  assert.equal(vmDirectDone.lastTransition.mode, 'finalReturn');
  assert.deepEqual(loadV03Save(JSON.stringify(sDirect), 'wary'), sDirect);

  // Branch B: resupply -> G01 without cabinet-1 -> dual ledgers + pump device -> same optimal ending -> finalReturn
  let sResupply = step(s1, 'transition-resupply');
  const vmG01Resupply = adaptV03View(v03View(sResupply));
  assert.equal(vmG01Resupply.caseIndex, 1);
  assert.equal(vmG01Resupply.supplyPoints, 3);
  assert.equal(vmG01Resupply.v03Box.items.find(i => i.instanceId === 'camera-1').usesLeft, 5);
  assert.equal(vmG01Resupply.v03Box.items.some(i => i.instanceId === 'cabinet-1'), false);
  assert.equal(vmG01Resupply.actions.some(a => a.id === 'compare-batch'), false);

  sResupply = step(sResupply, 'visit-intake');
  sResupply = step(sResupply, 'ask-intake');
  sResupply = step(sResupply, 'back-intake');
  sResupply = step(sResupply, 'visit-outlet');
  sResupply = step(sResupply, 'ask-outlet');
  sResupply = step(sResupply, 'back-outlet');
  sResupply = step(sResupply, 'link-rows');
  sResupply = step(sResupply, 'visit-pump');
  sResupply = step(sResupply, 'inspect-gauge');
  sResupply = step(sResupply, 'back-pump');
  sResupply = step(sResupply, 'discuss-handoff');
  sResupply = step(sResupply, 'confirm-handoff');
  sResupply = step(sResupply, 'operator-handoff');

  const vmG01ResupplySettled = adaptV03View(v03View(sResupply));
  assert.equal(v03View(sResupply).report.breakdown.baseTier, 'optimal');
  assert.equal(vmG01ResupplySettled.settlement.report.endingId, vmG01DirectSettled.settlement.report.endingId);
  const finResupplyOpt = getTransitionOption(vmG01ResupplySettled, 'finalReturn');
  assert.equal(finResupplyOpt.refills[0].from, 5);
  assert.equal(finResupplyOpt.refills[0].to, 5);
  assert.equal(finResupplyOpt.refills[0].alreadyFull, true);
  assert.equal(finResupplyOpt.supplyPoints, 0);

  sResupply = step(sResupply, 'transition-finalReturn');
  const vmResupplyDone = adaptV03View(v03View(sResupply));
  assert.equal(vmResupplyDone.campaignStatus, 'finished');
  assert.equal(vmResupplyDone.supplyPoints, 3);
  assert.equal(vmResupplyDone.reports.length, 2);
  assert.deepEqual(loadV03Save(JSON.stringify(sResupply), 'wary'), sResupply);
});

function createMockWebLocks() {
  const tails = new Map();
  const acquired = [];
  return {
    acquired,
    request(name, options, callback) {
      const fn = typeof options === 'function' ? options : callback;
      const prev = tails.get(name) ?? Promise.resolve();
      const next = prev.then(async () => {
        acquired.push(name);
        await Promise.resolve();
        return fn({ name, mode: options?.mode ?? 'exclusive' });
      });
      tails.set(name, next.catch(() => {}));
      return next;
    },
  };
}

function createMockStorage(initialEntries = {}) {
  const data = new Map(Object.entries(initialEntries));
  return {
    data,
    failGet: null,
    failSet: null,
    failRemove: null,
    getItem(k) {
      if (this.failGet) {
        const err = typeof this.failGet === 'function' ? this.failGet(k) : this.failGet;
        if (err) throw err;
      }
      return data.has(k) ? data.get(k) : null;
    },
    setItem(k, v) {
      if (this.failSet) {
        const err = typeof this.failSet === 'function' ? this.failSet(k, v) : this.failSet;
        if (err) throw err;
      }
      data.set(k, String(v));
    },
    removeItem(k) {
      if (this.failRemove) {
        const err = typeof this.failRemove === 'function' ? this.failRemove(k) : this.failRemove;
        if (err) throw err;
      }
      data.delete(k);
    },
  };
}

function playEngineActions(engine, state, actionIds) {
  let s = state;
  for (const id of actionIds) {
    const raw = engine.v03View(s);
    const act = raw.actions.find(a => a.id === id);
    assert.ok(act && act.enabled, `expected enabled action ${id} at ${raw.position}`);
    const res = engine.v03Dispatch(s, buildV03Command(raw, act));
    assert.equal(res.ok, true, `dispatch ${id} failed: ${res.reason?.text}`);
    s = res.state;
  }
  return s;
}

const REAL_V03_ENGINE = { createV03Run, v03View, v03Dispatch, loadV03Save };

test('Stage 4 review P1: published Stage 3 closed save with home=idle is resumable via view awaitingTransition/caseIndex=0 without affecting Stage 2 closed, Stage 4 finished, or legacy saves', async () => {
  const stage2Pack = stageTwoPack(expeditionBase, stageTwoAdd, 'wary');
  const stage2Engine = createV03Engine(stage2Pack);
  const stage3Engine = createV03Engine(stageThreePack(stage2Pack, stageThreeAdd), stage2Engine);

  const stage2Route = [
    'read-receipt', 'station-gate', 'sign-gate', 'register-gate',
    'ask-medic', 'ask-registrar', 'post-warehouse', 'match-wrist', 'match-notch', 'identify', 'wary-neutral',
  ];
  const stage3Route = [
    'read-receipt', 'shoot-receipt', 'take-original', 'station-freight', 'wait-freight',
    'compare-waybill', 'take-cabinet', 'shed-post', 'ask-medic', 'ask-registrar',
    'post-warehouse', 'match-wrist', 'match-notch', 'identify', 'wary-neutral',
  ];

  // 1. Genuine published Stage 3 closed save (no `campaign` field) with home='idle'
  const stage3Closed = playEngineActions(stage3Engine, stage3Engine.createV03Run(0), stage3Route);
  assert.equal(Object.hasOwn(stage3Closed, 'campaign'), false);
  assert.equal(stage3Closed.phase, 'complete');

  const locks = createMockWebLocks();
  const storage = createMockStorage({
    [V03_EXPEDITION_WARY_KEY]: JSON.stringify(stage3Closed),
    [V03_EXPEDITION_WARY_HOME_KEY]: 'idle',
    'summoning-prototype-v01:home': 'idle',
  });
  const slot = createV03SlotCoordinator({
    saveKey: V03_EXPEDITION_WARY_KEY,
    homeKey: V03_EXPEDITION_WARY_HOME_KEY,
    profile: 'wary',
    engine: REAL_V03_ENGINE,
    storage,
    locks,
  });
  const boot = await slot.boot();
  assert.equal(boot.status, 'ok');
  assert.equal(boot.homeMode, 'idle');
  assert.equal(boot.hasVerifiedSave, true);
  assert.equal(storage.getItem(V03_EXPEDITION_WARY_HOME_KEY), 'idle', 'boot never mutates :home on disk');
  const vmStage3 = adaptV03View(boot.rawView, { saveNamespace: V03_EXPEDITION_WARY_KEY });
  assert.equal(vmStage3.campaignStatus, 'awaitingTransition');
  assert.equal(vmStage3.caseIndex, 0);
  assert.equal(isV03AwaitingFirstTransitionView(vmStage3), true);
  assert.equal(canResumeV03FromHome('idle', vmStage3, true), true);
  assert.equal(canResumeV03FromHome('idle', vmStage3, false), false, 'unverified save must not resume');

  const cont = await slot.continueFromHome({ prevRevision: vmStage3.revision });
  assert.equal(cont.status, 'ok');
  assert.equal(cont.homeMode, null);
  assert.equal(storage.getItem(V03_EXPEDITION_WARY_HOME_KEY), null);
  assert.equal(cont.state.revision, stage3Closed.revision, 'continuing Stage 3 save keeps exact revision without reset');

  // 2. Genuine published Stage 2 closed save with home='idle' stays non-resumable (`重新征战`) and keeps home='idle'
  const stage2Closed = playEngineActions(stage2Engine, stage2Engine.createV03Run(0), stage2Route);
  const storage2 = createMockStorage({
    [V03_EXPEDITION_WARY_KEY]: JSON.stringify(stage2Closed),
    [V03_EXPEDITION_WARY_HOME_KEY]: 'idle',
  });
  const slot2 = createV03SlotCoordinator({
    saveKey: V03_EXPEDITION_WARY_KEY,
    homeKey: V03_EXPEDITION_WARY_HOME_KEY,
    profile: 'wary',
    engine: REAL_V03_ENGINE,
    storage: storage2,
    locks,
  });
  const boot2 = await slot2.boot();
  assert.equal(boot2.status, 'ok');
  assert.equal(storage2.getItem(V03_EXPEDITION_WARY_HOME_KEY), 'idle', 'Stage 2 closed idle never flipped to saved');
  const vmStage2 = adaptV03View(boot2.rawView, { saveNamespace: V03_EXPEDITION_WARY_KEY });
  assert.equal(isV03AwaitingFirstTransitionView(vmStage2), false);
  assert.equal(canResumeV03FromHome('idle', vmStage2, true), false);

  // 3. Stage 4 finished finale save with home='idle' stays non-resumable and keeps home='idle'
  const finishedState = playEngineActions(REAL_V03_ENGINE, createV03Run(0, 'wary'), [
    ...stage3Route,
    'transition-direct',
    'compare-batch',
    'visit-pump',
    'inspect-gauge',
    'back-pump',
    'discuss-handoff',
    'confirm-handoff',
    'operator-handoff',
    'transition-finalReturn',
  ]);
  const storage3 = createMockStorage({
    [V03_EXPEDITION_WARY_KEY]: JSON.stringify(finishedState),
    [V03_EXPEDITION_WARY_HOME_KEY]: 'idle',
  });
  const slot3 = createV03SlotCoordinator({
    saveKey: V03_EXPEDITION_WARY_KEY,
    homeKey: V03_EXPEDITION_WARY_HOME_KEY,
    profile: 'wary',
    engine: REAL_V03_ENGINE,
    storage: storage3,
    locks,
  });
  const boot3 = await slot3.boot();
  assert.equal(boot3.status, 'ok');
  assert.equal(storage3.getItem(V03_EXPEDITION_WARY_HOME_KEY), 'idle', 'finished finale idle never misclassified as saved');
  const vmFinished = adaptV03View(boot3.rawView, { saveNamespace: V03_EXPEDITION_WARY_KEY });
  assert.equal(vmFinished.campaignStatus, 'finished');
  assert.equal(isV03AwaitingFirstTransitionView(vmFinished), false);
  assert.equal(canResumeV03FromHome('idle', vmFinished, true), false);

  // 4. Case 2 (G01, caseIndex=1) awaitingTransition is NOT first transition for idle, only resumes on 'saved'
  const g01Awaiting = playEngineActions(REAL_V03_ENGINE, createV03Run(0, 'wary'), [
    ...stage3Route,
    'transition-direct',
    'compare-batch',
    'visit-pump',
    'inspect-gauge',
    'back-pump',
    'discuss-handoff',
    'confirm-handoff',
    'operator-handoff',
  ]);
  const vmG01Awaiting = adaptV03View(v03View(g01Awaiting), { saveNamespace: V03_EXPEDITION_WARY_KEY });
  assert.equal(vmG01Awaiting.caseIndex, 1);
  assert.equal(isV03AwaitingFirstTransitionView(vmG01Awaiting), false);
  assert.equal(canResumeV03FromHome('idle', vmG01Awaiting, true), false);
  assert.equal(canResumeV03FromHome('saved', vmG01Awaiting, true), true);

  // Legacy key completely untouched
  assert.equal(storage.getItem('summoning-prototype-v01:home'), 'idle');
});

test('Stage 4 review P1: Web Locks cross-tab coordination rejects stale Z07 confirm, protects all v0.3 write paths, serializes simultaneous races, and conservatively refuses unavailable storage', async () => {
  const z07State = playEngineActions(REAL_V03_ENGINE, createV03Run(0, 'wary'), [
    'read-receipt', 'shoot-receipt', 'take-original', 'station-freight', 'wait-freight',
    'compare-waybill', 'take-cabinet', 'shed-post', 'ask-medic', 'ask-registrar',
    'post-warehouse', 'match-wrist', 'match-notch', 'identify', 'wary-neutral',
  ]);
  const z07Raw = JSON.stringify(z07State);
  const z07Rev = z07State.revision;

  const locks = createMockWebLocks();
  const storage = createMockStorage({
    [V03_EXPEDITION_WARY_KEY]: z07Raw,
    [V03_EXPEDITION_INDECISIVE_KEY]: JSON.stringify(createV03Run(0, 'indecisive')),
  });
  const tabA = createV03SlotCoordinator({
    saveKey: V03_EXPEDITION_WARY_KEY,
    homeKey: V03_EXPEDITION_WARY_HOME_KEY,
    profile: 'wary',
    engine: REAL_V03_ENGINE,
    storage,
    locks,
  });
  const tabB = createV03SlotCoordinator({
    saveKey: V03_EXPEDITION_WARY_KEY,
    homeKey: V03_EXPEDITION_WARY_HOME_KEY,
    profile: 'wary',
    engine: REAL_V03_ENGINE,
    storage,
    locks,
  });

  const bootA = await tabA.boot();
  const bootB = await tabB.boot();
  assert.equal(bootA.status, 'ok');
  assert.equal(bootB.status, 'ok');
  assert.equal(tabA.lockMode, 'web-locks');

  // Tab A opens old resupply preview at z07Rev
  const previewMetaA = {
    sourceRevision: bootA.rawView.revision,
    sourceRawSave: tabA.getSnapshotMeta().expectedRawSave,
    sourceCaseIndex: bootA.rawView.caseIndex,
    sourceCampaignStatus: bootA.rawView.campaignStatus,
  };
  const resupplyAction = bootA.rawView.actions.find(a => a.id === 'transition-resupply');

  // Tab B goes direct (z07Rev + 1) and advances inside G01 (z07Rev + 2)
  const directAction = bootB.rawView.actions.find(a => a.id === 'transition-direct');
  const resB1 = await tabB.commitCommand({
    buildCommand: raw => buildV03Command(raw, directAction),
    sourceRevision: z07Rev,
    sourceRawSave: z07Raw,
    actionLabel: '转场确认',
  });
  assert.equal(resB1.status, 'ok');
  assert.equal(resB1.state.revision, z07Rev + 1);

  const cmpAct = resB1.rawView.actions.find(a => a.id === 'compare-batch');
  const resB2 = await tabB.commitCommand({
    buildCommand: raw => buildV03Command(raw, cmpAct),
    sourceRevision: resB1.state.revision,
    sourceRawSave: tabB.getSnapshotMeta().expectedRawSave,
    actionLabel: '行动确认',
  });
  assert.equal(resB2.status, 'ok');
  assert.equal(resB2.state.revision, z07Rev + 2);
  const rawAfterB2 = storage.getItem(V03_EXPEDITION_WARY_KEY);

  // Tab A clicks old confirm for resupply -> MUST reject and recover rev z07Rev + 2 without overwriting!
  const staleA = await tabA.commitCommand({
    buildCommand: raw => buildV03Command(raw, resupplyAction),
    ...previewMetaA,
    actionLabel: '转场确认',
  });
  assert.equal(staleA.status, 'conflict-recovered');
  assert.equal(staleA.state.revision, z07Rev + 2);
  assert.equal(staleA.rawView.caseIndex, 1);
  assert.equal(staleA.rawView.supplyPoints, 0);
  assert.ok(staleA.message.includes('其他标签页') && staleA.message.includes(String(z07Rev + 2)));
  assert.equal(storage.getItem(V03_EXPEDITION_WARY_KEY), rawAfterB2, 'disk save strictly preserved at B latest revision');

  // Now test ALL other v0.3 write paths from a stale Tab C cannot overwrite Tab B's newer progress
  const staleTabC = createV03SlotCoordinator({
    saveKey: V03_EXPEDITION_WARY_KEY,
    homeKey: V03_EXPEDITION_WARY_HOME_KEY,
    profile: 'wary',
    engine: REAL_V03_ENGINE,
    storage,
    locks,
  });
  await staleTabC.boot(); // boots at z07Rev + 2
  // Tab B advances one more step (visit-pump -> z07Rev + 3)
  const visitPump = resB2.rawView.actions.find(a => a.id === 'visit-pump');
  const resB3 = await tabB.commitCommand({
    buildCommand: raw => buildV03Command(raw, visitPump),
    sourceRevision: resB2.state.revision,
    sourceRawSave: tabB.getSnapshotMeta().expectedRawSave,
  });
  assert.equal(resB3.status, 'ok');
  const rawAfterB3 = storage.getItem(V03_EXPEDITION_WARY_KEY);

  for (const opName of ['pauseToHome', 'finishToHomeIdle', 'resetRun', 'abandonRun', 'verifyBeforeLeave', 'continueFromHome']) {
    // Prepare a fresh stale tab pinned to rawAfterB2
    const staleOther = createV03SlotCoordinator({
      saveKey: V03_EXPEDITION_WARY_KEY,
      homeKey: V03_EXPEDITION_WARY_HOME_KEY,
      profile: 'wary',
      engine: REAL_V03_ENGINE,
      storage: createMockStorage({ [V03_EXPEDITION_WARY_KEY]: rawAfterB2 }),
      locks,
    });
    await staleOther.boot();
    // Point to shared storage by booting a coordinator before B3, so test via fresh storage swap:
    const shared = createMockStorage({ [V03_EXPEDITION_WARY_KEY]: rawAfterB2 });
    const tOld = createV03SlotCoordinator({
      saveKey: V03_EXPEDITION_WARY_KEY,
      homeKey: V03_EXPEDITION_WARY_HOME_KEY,
      profile: 'wary',
      engine: REAL_V03_ENGINE,
      storage: shared,
      locks,
    });
    await tOld.boot();
    shared.setItem(V03_EXPEDITION_WARY_KEY, rawAfterB3);
    const out = await tOld[opName]({ prevRevision: z07Rev + 2 });
    assert.equal(out.status, 'conflict-recovered', `${opName} must detect external progress change`);
    assert.equal(out.state.revision, z07Rev + 3, `${opName} recovers latest revision`);
    assert.equal(shared.getItem(V03_EXPEDITION_WARY_KEY), rawAfterB3, `${opName} never overwrites newer save`);
    assert.equal(shared.getItem(V03_EXPEDITION_WARY_HOME_KEY), null, `${opName} never overwrites :home`);
  }

  // Simultaneous concurrent race on same Z07 save via Promise.all
  const raceStorage = createMockStorage({ [V03_EXPEDITION_WARY_KEY]: z07Raw });
  const raceLocks = createMockWebLocks();
  const rA = createV03SlotCoordinator({
    saveKey: V03_EXPEDITION_WARY_KEY,
    homeKey: V03_EXPEDITION_WARY_HOME_KEY,
    profile: 'wary',
    engine: REAL_V03_ENGINE,
    storage: raceStorage,
    locks: raceLocks,
  });
  const rB = createV03SlotCoordinator({
    saveKey: V03_EXPEDITION_WARY_KEY,
    homeKey: V03_EXPEDITION_WARY_HOME_KEY,
    profile: 'wary',
    engine: REAL_V03_ENGINE,
    storage: raceStorage,
    locks: raceLocks,
  });
  await Promise.all([rA.boot(), rB.boot()]);
  const [raceResA, raceResB] = await Promise.all([
    rA.commitCommand({ buildCommand: raw => buildV03Command(raw, resupplyAction), sourceRevision: z07Rev, sourceRawSave: z07Raw }),
    rB.commitCommand({ buildCommand: raw => buildV03Command(raw, directAction), sourceRevision: z07Rev, sourceRawSave: z07Raw }),
  ]);
  const statuses = [raceResA.status, raceResB.status].sort();
  assert.deepEqual(statuses, ['conflict-recovered', 'ok'], 'exactly one concurrent transition wins under Web Lock');
  const winner = raceResA.status === 'ok' ? raceResA : raceResB;
  const loser = raceResA.status === 'ok' ? raceResB : raceResA;
  assert.equal(winner.state.revision, z07Rev + 1);
  assert.equal(loser.state.revision, z07Rev + 1);
  assert.equal(loser.rawView.supplyPoints, winner.rawView.supplyPoints);
  assert.ok(raceLocks.acquired.every(name => name === `v03-slot:${V03_EXPEDITION_WARY_KEY}`));

  // Storage unavailable conservatively refuses all operations without pretending to continue
  const brokenStorage = createMockStorage();
  brokenStorage.failGet = new DOMException('Access denied', 'SecurityError');
  brokenStorage.failSet = new DOMException('Access denied', 'SecurityError');
  const brokenSlot = createV03SlotCoordinator({
    saveKey: V03_EXPEDITION_WARY_KEY,
    homeKey: V03_EXPEDITION_WARY_HOME_KEY,
    profile: 'wary',
    engine: REAL_V03_ENGINE,
    storage: brokenStorage,
    locks,
  });
  assert.equal((await brokenSlot.boot()).status, 'storage-unavailable');
  assert.equal((await brokenSlot.continueFromHome()).status, 'storage-unavailable');
  assert.equal((await brokenSlot.pauseToHome()).status, 'storage-unavailable');
  assert.equal((await brokenSlot.resetRun()).status, 'storage-unavailable');
  assert.equal((await brokenSlot.abandonRun()).status, 'storage-unavailable');
});

test('Stage 4 review P2: QuotaExceededError leaves state/revision/balance untouched, supports single-settlement retry, and rolls back partial two-key writes', async () => {
  const z07State = playEngineActions(REAL_V03_ENGINE, createV03Run(0, 'indecisive'), [
    'read-receipt', 'shoot-receipt', 'take-original', 'station-freight', 'wait-freight',
    'compare-waybill', 'take-cabinet', 'shed-post', 'ask-medic', 'ask-registrar',
    'post-warehouse', 'match-wrist', 'match-notch', 'identify', 'explain-return', 'personal-confirm',
  ]);
  const z07Raw = JSON.stringify(z07State);
  const z07Rev = z07State.revision;

  const locks = createMockWebLocks();
  const warySaved = JSON.stringify(createV03Run(0, 'wary'));
  const storage = createMockStorage({
    [V03_EXPEDITION_INDECISIVE_KEY]: z07Raw,
    [V03_EXPEDITION_WARY_KEY]: warySaved,
  });
  const slot = createV03SlotCoordinator({
    saveKey: V03_EXPEDITION_INDECISIVE_KEY,
    homeKey: V03_EXPEDITION_INDECISIVE_HOME_KEY,
    profile: 'indecisive',
    engine: REAL_V03_ENGINE,
    storage,
    locks,
  });
  const boot = await slot.boot();
  assert.equal(boot.status, 'ok');
  const resupplyAct = boot.rawView.actions.find(a => a.id === 'transition-resupply');

  // Inject QuotaExceededError on SAVE_KEY write
  storage.failSet = key =>
    key === V03_EXPEDITION_INDECISIVE_KEY ? new DOMException('Quota exceeded', 'QuotaExceededError') : null;

  const failed = await slot.commitCommand({
    buildCommand: raw => buildV03Command(raw, resupplyAct),
    sourceRevision: z07Rev,
    sourceRawSave: z07Raw,
    sourceCaseIndex: 0,
    sourceCampaignStatus: 'awaitingTransition',
    actionLabel: '转场确认',
  });
  assert.equal(failed.status, 'write-failed');
  assert.ok(failed.error.includes('QuotaExceededError'));
  assert.equal(storage.getItem(V03_EXPEDITION_INDECISIVE_KEY), z07Raw, 'failed write leaves disk save untouched');
  assert.equal(slot.getSnapshotMeta().expectedRawSave, z07Raw, 'coordinator snapshot meta untouched after failed write');

  // Clear QuotaExceededError and retry -> settles strictly ONCE
  storage.failSet = null;
  const retried = await slot.commitCommand({
    buildCommand: raw => buildV03Command(raw, resupplyAct),
    sourceRevision: z07Rev,
    sourceRawSave: z07Raw,
    sourceCaseIndex: 0,
    sourceCampaignStatus: 'awaitingTransition',
    actionLabel: '转场确认',
  });
  assert.equal(retried.status, 'ok');
  assert.equal(retried.state.revision, z07Rev + 1, 'settled strictly once on retry');
  assert.equal(retried.rawView.caseIndex, 1);
  assert.equal(retried.rawView.position, 'G01');
  assert.equal(retried.rawView.supplyPoints, 3, 'supplyPoints credited strictly once');
  assert.equal(storage.getItem(V03_EXPEDITION_WARY_KEY), warySaved, 'other profile slot untouched');

  // Partial two-key write failure (HOME_KEY throws QuotaExceededError during abandonRun) rolls back SAVE_KEY!
  const g01Raw = storage.getItem(V03_EXPEDITION_INDECISIVE_KEY);
  storage.failSet = key =>
    key === V03_EXPEDITION_INDECISIVE_HOME_KEY ? new DOMException('Quota exceeded', 'QuotaExceededError') : null;
  const failedAbandon = await slot.abandonRun({ prevRevision: retried.state.revision });
  assert.equal(failedAbandon.status, 'write-failed');
  assert.equal(storage.getItem(V03_EXPEDITION_INDECISIVE_KEY), g01Raw, 'SAVE_KEY rolled back when HOME_KEY write failed');
  assert.equal(storage.getItem(V03_EXPEDITION_INDECISIVE_HOME_KEY), null);
});
