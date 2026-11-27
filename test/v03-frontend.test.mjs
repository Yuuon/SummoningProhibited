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
  resolvePreviewGridItems,
  buildPickupCommandArgs,
  buildPairMatchCommandArgs,
  computeRearrangeCandidates,
  loadV03Engine,
  adaptV03View,
  buildV03Command,
} from '../dist/v03-adapter.mjs';
import {
  minimapLayout,
  expandedMapLayout,
  settlementLayout,
  usePickerLayout,
  pickupConfirmLayout,
  pairMatchLayout,
  rearrangeLayout,
  overlaps,
  inside,
} from '../dist/v03-layout.mjs';
import { SCENE, SAFE_SCENE, LAYOUT } from '../dist/hud-gl.mjs';
import { overlayBounds, mainMenuButton } from '../dist/ui-logic.mjs';
import { hotspots } from '../dist/scene-gl.mjs';
import { createV03Run, v03View, v03Dispatch, loadV03Save } from '../dist/v03-engine.mjs';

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

test('settlement model preserves explicit 0 timeAdjustment and never fabricates score or parTime', () => {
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
      breakdown: {
        policy: 'v03-base-time',
        configId: 'trial-1',
        solution: '约医官在中立地作证，确认后送返',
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
  assert.deepEqual(cols.map(c => c.title), ['解法', '起评分', '耗时调整', '总分']);
  assert.equal(cols[0].valueText, '约医官在中立地作证，确认后送返');
  assert.equal(cols[1].valueText, '70');
  assert.equal(cols[2].valueText, '0', 'on-par timeAdjustment must render explicit 0, never folded');
  assert.equal(cols[3].valueText, '70');
  assert.equal(vm.settlement.timeComparison.elapsedTime, 13);
  assert.equal(vm.settlement.timeComparison.parTime, 13);
  assert.equal(vm.settlement.timeComparison.comparisonState, 'on_par');

  const sl = settlementLayout(SCENE, vm.settlement.transitionActions);
  assert.equal(sl.scoreColumns.length, 4);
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
