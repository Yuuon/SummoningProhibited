import test from 'node:test';
import assert from 'node:assert/strict';

import {
  V04_DESIRE_SELF_INTERESTED_KEY,
  V04_DESIRE_SELF_INTERESTED_HOME_KEY,
  isKnownDesire,
  saveKeyForDesire,
  homeKeyForDesire,
  resolveCaseRoute,
  loadV04DesireEngine,
  createV04DesireRunForProfile,
  extractHandoverSteps,
  adaptV04DesireView,
  synthesizeV04Notice,
} from '../dist/v04-route.mjs';
import { v04SettlementLayout, v04JournalSectionsLayout, v04ResultSectionsLayout } from '../dist/v04-ui.mjs';
import legacySaves from './fixtures/desire-s1-saves.json' with { type: 'json' };
import {
  V03_EXPEDITION_WARY_KEY,
  V03_EXPEDITION_INDECISIVE_KEY,
  isKnownExpedition,
  saveKeyForExpedition,
  buildV03Command,
} from '../dist/v03-adapter.mjs';
import { minimapLayout, expandedMapLayout, overlaps, inside } from '../dist/v03-layout.mjs';
import { SCENE, SAFE_SCENE, LAYOUT } from '../dist/hud-gl.mjs';
import { overlayBounds, mainMenuButton } from '../dist/ui-logic.mjs';
import { hotspots, drawScene, pointInHotspot } from '../dist/scene-gl.mjs';
import { knownProfile, saveKeyForProfile } from '../dist/game.mjs';

const routeDeps = { isKnownExpedition, saveKeyForExpedition, knownProfile, saveKeyForProfile };

test('v0.4 Desire save namespace is strictly isolated from v0.1, v0.2 Reform, and v0.3 Expedition', () => {
  assert.equal(V04_DESIRE_SELF_INTERESTED_KEY, 'summoning-prototype-v04:desire:self-interested');
  assert.equal(V04_DESIRE_SELF_INTERESTED_HOME_KEY, 'summoning-prototype-v04:desire:self-interested:home');
  assert.ok(!V04_DESIRE_SELF_INTERESTED_KEY.startsWith('summoning-prototype-v01'));
  assert.ok(!V04_DESIRE_SELF_INTERESTED_KEY.startsWith('summoning-prototype-v03'));
  assert.notEqual(V04_DESIRE_SELF_INTERESTED_KEY, V03_EXPEDITION_WARY_KEY);
  assert.notEqual(V04_DESIRE_SELF_INTERESTED_KEY, V03_EXPEDITION_INDECISIVE_KEY);

  assert.equal(isKnownDesire('self-interested'), true);
  assert.equal(isKnownDesire('justice'), false);
  assert.equal(isKnownDesire('unknown'), false);
  assert.equal(saveKeyForDesire('self-interested'), V04_DESIRE_SELF_INTERESTED_KEY);
  assert.equal(homeKeyForDesire('self-interested'), V04_DESIRE_SELF_INTERESTED_HOME_KEY);
  assert.equal(saveKeyForDesire('unknown'), null);
  assert.equal(homeKeyForDesire('unknown'), null);
});

test('resolveCaseRoute enforces mutual exclusion and rejects unknown or conflicting params without writing saves', () => {
  const desireRoute = resolveCaseRoute(new URLSearchParams('desire=self-interested'), routeDeps);
  assert.equal(desireRoute.mode, 'v04-desire');
  assert.equal(desireRoute.isV04Desire, true);
  assert.equal(desireRoute.isContractRoute, true);
  assert.equal(desireRoute.unknownRouteParam, false);
  assert.equal(desireRoute.saveKey, V04_DESIRE_SELF_INTERESTED_KEY);
  assert.equal(desireRoute.homeKey, V04_DESIRE_SELF_INTERESTED_HOME_KEY);

  const badDesire = resolveCaseRoute(new URLSearchParams('desire=bogus'), routeDeps);
  assert.equal(badDesire.unknownRouteParam, true);
  assert.equal(badDesire.saveKey, null);
  assert.equal(badDesire.homeKey, null);

  const conflictExp = resolveCaseRoute(new URLSearchParams('desire=self-interested&expedition=wary'), routeDeps);
  assert.equal(conflictExp.unknownRouteParam, true);
  assert.equal(conflictExp.saveKey, null);
  assert.equal(conflictExp.homeKey, null);

  const conflictReform = resolveCaseRoute(new URLSearchParams('desire=self-interested&reform=wary'), routeDeps);
  assert.equal(conflictReform.unknownRouteParam, true);
  assert.equal(conflictReform.saveKey, null);

  const v03Route = resolveCaseRoute(new URLSearchParams('expedition=wary'), routeDeps);
  assert.equal(v03Route.mode, 'v03');
  assert.equal(v03Route.isV04Desire, false);
  assert.equal(v03Route.saveKey, V03_EXPEDITION_WARY_KEY);

  const legacyRoute = resolveCaseRoute(new URLSearchParams(''), routeDeps);
  assert.equal(legacyRoute.mode, 'legacy');
  assert.equal(legacyRoute.saveKey, 'summoning-prototype-v01');
});

test('mainMenuButton home desire-self-interested fits inside home modal without overlapping any v0.1/v0.2/v0.3 buttons', () => {
  const home = overlayBounds('home');
  const desireBtn = mainMenuButton('home', 'desire-self-interested');
  assert.ok(desireBtn && inside(desireBtn, home), 'desire button fits inside home modal');
  assert.ok(inside(home, SCENE), 'home modal fits inside 1440x810 canvas');

  const otherIds = [
    'reform-justice',
    'reform-wary',
    'new',
    'alternate',
    'continue',
    'expedition-wary',
    'expedition-indecisive',
    'settings',
  ];
  for (const id of otherIds) {
    const b = mainMenuButton('home', id);
    assert.ok(b && inside(b, home), `${id} fits inside home modal`);
    assert.ok(!overlaps(desireBtn, b), `desire-self-interested does not overlap ${id}`);
  }
});

test('loadV04DesireEngine loads real dist/v04-desire.mjs and reports missing module without mock fallback', async () => {
  const loaded = await loadV04DesireEngine();
  assert.equal(loaded.ok, true);
  assert.equal(loaded.engine.modulePath, './v04-desire.mjs');
  assert.equal(typeof loaded.engine.createV03Run, 'function');
  assert.equal(typeof loaded.engine.v03View, 'function');
  assert.equal(typeof loaded.engine.v03Dispatch, 'function');
  assert.equal(typeof loaded.engine.loadV03Save, 'function');
  assert.equal(loaded.engine.v03SaveKeyForProfile('self-interested'), V04_DESIRE_SELF_INTERESTED_KEY);

  const missing = await loadV04DesireEngine(['./nonexistent-v04-desire.mjs']);
  assert.equal(missing.ok, false);
  assert.equal(missing.engine, null);
  assert.ok(missing.error && missing.error.includes('尚未检测到'));
});

test('adaptV04DesireView distinguishes claims vs facts, preserves action gates, and builds handover + optional notes without hardcoding story names', () => {
  const syntheticRaw = {
    contractVersion: '0.4',
    revision: 3,
    caseId: 'synthetic-harbor',
    profile: 'self-interested',
    title: '合成港口案',
    phase: 'explore',
    position: 'P1',
    description: '雾中码头。',
    region: {
      id: 'harbor',
      nodes: [
        { id: 'P1', label: '秤台口', shortLabel: '秤台', x: 0.2, y: 0.5, visited: true },
        { id: 'P2', label: '船行柜台', shortLabel: '船行', x: 0.7, y: 0.5, visited: false },
      ],
      edges: [{ id: 'go-p2', from: 'P1', to: 'P2', cost: 1 }],
    },
    hotspots: [
      { id: 'h-scale', label: '公秤', kind: 'scale', u: 0.5, v: 0.6, mode: 'visible', actions: ['act-locked'] },
      { id: 'h-door', label: '去船行', kind: 'door', u: 0.2, v: 0.4, mode: 'visible', actions: ['go-p2'] },
    ],
    elapsed: 4,
    parTime: 12,
    timeLimit: 30,
    box: { width: 3, height: 3, items: [] },
    evidence: [
      { id: 'e-claim', label: '伙计说法', kind: 'claim', source: 'clerk', sourceLabel: '柜台伙计', text: '听说早结清了。' },
      { id: 'e-fact', label: '原件单据', kind: 'fact', source: 'doc', sourceLabel: '原始单据', text: '单据记三两。' },
      { id: 'e-id', label: '档案比对', kind: 'fact', source: 'archive', sourceLabel: '档案', text: '特征一致。', capabilities: ['identity'] },
    ],
    identity: { confirmed: false, verifiedSources: ['archive'] },
    actions: [
      { id: 'go-p2', type: 'travel', target: 'go-p2', label: '去船行', cost: 1, enabled: true, disabledReason: null, args: { edgeId: 'go-p2' } },
      {
        id: 'act-locked',
        type: 'interact',
        target: 'P1',
        label: '当面交割',
        cost: 1,
        enabled: false,
        disabledReason: { code: 'identityProofRequired', text: '须先完成身份核验。' },
        args: {},
      },
    ],
    report: null,
    transitionPreview: null,
  };

  const vm = adaptV04DesireView(syntheticRaw);
  assert.equal(vm.isV04, true);
  assert.equal(vm.isV03, true);
  assert.equal(vm.v03EvidenceSummary.factCount, 2);
  assert.equal(vm.v03EvidenceSummary.claimCount, 1);
  assert.equal(vm.v03EvidenceSummary.identityProofCount, 1);

  const claimEv = vm.evidence.find(e => e.id === 'e-claim');
  const factEv = vm.evidence.find(e => e.id === 'e-fact');
  const idEv = vm.evidence.find(e => e.id === 'e-id');
  assert.equal(claimEv.isClaim, true);
  assert.equal(claimEv.kindBadge, '说法');
  assert.equal(claimEv.mediaBadge, '人物说法');
  assert.ok(claimEv.capabilityNote.includes('不计作身份核验'));

  assert.equal(factEv.isFact, true);
  assert.equal(factEv.kindBadge, '事实');
  assert.equal(factEv.mediaBadge, '查实事实');

  assert.equal(idEv.isIdentityProof, true);
  assert.equal(idEv.mediaBadge, '身份事实');

  // Locked action remains grayed out with public reason and never bypassed
  const spots = hotspots(SAFE_SCENE, vm, null);
  const scaleSpot = spots.find(s => s.id === 'h-scale');
  assert.ok(scaleSpot);
  assert.equal(scaleSpot.actions[0].disabled, true);
  assert.equal(scaleSpot.actions[0].disabledReason, '须先完成身份核验。');

  // Notice tags [说法] vs [事实]
  const notice = synthesizeV04Notice(
    { rawV03: { evidence: [] }, v03Identity: { confirmed: false }, area: { description: '旧' }, position: 'P1' },
    syntheticRaw,
    vm.actions[0]
  );
  assert.ok(notice.includes('[说法] 伙计说法'));
  assert.ok(notice.includes('[事实] 原件单据'));
  assert.ok(notice.includes('[身份事实] 档案比对'));
});

test('v04SettlementLayout fits handover ribbon, optional notes, 4 score columns, and time bar inside 1440x810 with zero overlap', () => {
  const baseView = {
    contractVersion: '0.4',
    revision: 15,
    caseId: 'desire',
    profile: 'self-interested',
    title: '欲望 · 利己',
    phase: 'complete',
    position: 'market',
    region: { id: 'desire-market', nodes: [{ id: 'market', label: '集市', x: 0.2, y: 0.25, visited: true }], edges: [] },
    hotspots: [],
    elapsed: 15,
    parTime: 15,
    timeLimit: 40,
    box: { width: 3, height: 3, items: [] },
    evidence: [],
    identity: { confirmed: true, verifiedSources: ['missing-archive', 'clinic-rescue'] },
    actions: [],
    report: {
      caseId: 'desire',
      profile: 'self-interested',
      endingId: 'settle-one',
      outcome: { speaker: '勇者', quote: '银子进了我的袋，余款就此了结。走吧。', result: '公秤员见证本次称付现银一两。' },
      handoverSteps: ['勇者展开原契', '公秤员读约款', '现银一两上秤', '勇者先收银再交契', '自愿送返'],
      notes: ['已留存契文影像，可供复查'],
      breakdown: {
        policy: 'v04-base-time',
        configId: 'desire-s1',
        solution: '当面交割 · 另付一两',
        baseTier: 'other',
        baseScore: 70,
        elapsed: 15,
        parTime: 15,
        timeAdjustment: 0,
        total: 70,
      },
    },
  };

  const vmWithNotes = adaptV04DesireView(baseView);
  assert.equal(vmWithNotes.settlement.handoverSteps.length, 5);
  assert.deepEqual(
    vmWithNotes.settlement.handoverSteps.map(s => s.label),
    ['勇者展开原契', '公秤员读约款', '现银一两上秤', '勇者先收银再交契', '自愿送返']
  );
  assert.deepEqual(vmWithNotes.settlement.notes, ['已留存契文影像，可供复查']);
  assert.equal(vmWithNotes.settlement.scoreColumns[2].valueText, '0');

  const lWith = v04SettlementLayout(SCENE, {
    handoverSteps: vmWithNotes.settlement.handoverSteps,
    notes: vmWithNotes.settlement.notes,
  });
  assert.ok(inside(lWith.panel, SCENE));
  assert.ok(lWith.handoverBox && inside(lWith.handoverBox, lWith.panel));
  assert.ok(lWith.notesBox && inside(lWith.notesBox, lWith.panel));

  const blocks = [
    lWith.isolationBanner,
    lWith.handoverBox,
    lWith.summaryBox,
    ...lWith.scoreColumns.map(c => c.rect),
    lWith.notesBox,
    lWith.timeBox,
    lWith.restartBtn,
    lWith.returnHomeBtn,
  ];
  for (let i = 0; i < blocks.length; i++) {
    assert.ok(inside(blocks[i], lWith.panel), `settlement block ${i} inside panel`);
    for (let j = i + 1; j < blocks.length; j++) {
      assert.ok(!overlaps(blocks[i], blocks[j]), `settlement block ${i} does not overlap ${j}`);
    }
  }
  for (let i = 0; i < lWith.handoverStepRects.length; i++) {
    assert.ok(inside(lWith.handoverStepRects[i].rect, lWith.handoverBox));
    for (let j = i + 1; j < lWith.handoverStepRects.length; j++) {
      assert.ok(!overlaps(lWith.handoverStepRects[i].rect, lWith.handoverStepRects[j].rect));
    }
  }

  // Without notes -> notesBox is null (zero height)
  const noNotesView = { ...baseView, report: { ...baseView.report, notes: [] } };
  const vmNoNotes = adaptV04DesireView(noNotesView);
  const lNoNotes = v04SettlementLayout(SCENE, {
    handoverSteps: vmNoNotes.settlement.handoverSteps,
    notes: vmNoNotes.settlement.notes,
  });
  assert.equal(lNoNotes.notesBox, null);

  // Failed run -> handoverSteps is null
  const failedSteps = extractHandoverSteps({ ...baseView, phase: 'failed', report: null });
  assert.equal(failedSteps, null);
});

test('real dist/v04-desire.mjs dual entrance map, empty suitcase, non-leaking Entry A gates and save/replay', async () => {
  const { ok, engine } = await loadV04DesireEngine();
  assert.equal(ok, true, 'real dist/v04-desire.mjs loaded');

  let state = createV04DesireRunForProfile(engine, 0, 'self-interested');
  const raw0 = engine.v03View(state);
  const vm0 = adaptV04DesireView(raw0);

  // S2 opening: two equal-cost exits, no premature seal-register leak, empty 3x3 box (no archive-photo slot)
  assert.equal(vm0.position, 'market');
  assert.ok(!String(vm0.area.description).includes('本地印鉴不登记'));
  assert.equal(vm0.v03Box.items.length, 0);
  assert.deepEqual(vm0.regionGraph.nodes.map(n => n.id), ['market', 'broker', 'witch']);

  // Missing-identity invite-parties is disabled with non-leaking reason; no settle-one/settle-two shown yet
  const inviteAct = vm0.actions.find(a => a.id === 'invite-parties');
  assert.ok(inviteAct && inviteAct.disabled);
  assert.ok(!inviteAct.disabledReason.includes('左耳') && !inviteAct.disabledReason.includes('施救簿'));
  assert.equal(vm0.actions.find(a => a.id === 'settle-one'), undefined);
  assert.equal(vm0.actions.find(a => a.id === 'settle-two'), undefined);

  // Step through Entry A to broker and verify save/reload
  const step = id => {
    const rv = engine.v03View(state);
    const act = adaptV04DesireView(rv).actions.find(a => a.id === id);
    assert.ok(act && !act.disabled, `expected enabled action ${id}`);
    const res = engine.v03Dispatch(state, buildV03Command(rv, act));
    assert.equal(res.ok, true, `dispatch ${id} succeeded`);
    state = res.state;
    return res.view;
  };

  step('market-broker');
  const afterClerk = step('ask-clerk');
  const vmClerk = adaptV04DesireView(afterClerk);
  assert.equal(vmClerk.evidence.find(e => e.id === 'clerk-lead').isClaim, true);
  assert.ok(vmClerk.regionGraph.nodes.some(n => n.id === 'lodging'));

  const restored = engine.loadV03Save(JSON.stringify(state), 'self-interested');
  assert.deepEqual(restored, state, 'real save replay validates cleanly');

  // Minimap & expanded map with all 5 nodes revealed
  step('broker-lodging');
  step('show-contract');
  step('compare-archive');
  const afterWrist = step('read-wrist');
  const vm4 = adaptV04DesireView(afterWrist);
  assert.equal(vm4.regionGraph.nodes.length, 5);
  const ml = minimapLayout(vm4.regionGraph, LAYOUT.map);
  const el = expandedMapLayout(vm4.regionGraph, SCENE);
  for (let i = 0; i < ml.nodes.length; i++) {
    assert.ok(inside(ml.nodes[i].rect, ml.graphArea));
    for (let j = i + 1; j < ml.nodes.length; j++) {
      assert.ok(!overlaps(ml.nodes[i].rect, ml.nodes[j].rect));
    }
  }
  for (let i = 0; i < el.nodes.length; i++) {
    assert.ok(inside(el.nodes[i].rect, el.graphArea));
    for (let j = i + 1; j < el.nodes.length; j++) {
      assert.ok(!overlaps(el.nodes[i].rect, el.nodes[j].rect));
    }
  }
});

test('S2 dual-entry opening, witch claim vs fact, read-only ledger sections layout, Route B regular/complete, and S1 save continuation', async () => {
  const { ok, engine } = await loadV04DesireEngine();
  assert.equal(ok, true);

  // 1. Opening neutral 2-sentence clues, both 1-hour exits on scene hotspots and mesh minimap
  let state = createV04DesireRunForProfile(engine, 0, 'self-interested');
  const raw0 = engine.v03View(state);
  const vm0 = adaptV04DesireView(raw0);

  assert.equal(vm0.firstEntrance, null);
  assert.equal(vm0.configId, 'desire-s2');
  assert.match(vm0.area.description, /中介所柜员.*兑票.*魔女.*签名/);
  assert.equal(vm0.regionGraph.nodes.length, 3);
  const brokerNode = vm0.regionGraph.nodes.find(n => n.id === 'broker');
  const witchNode = vm0.regionGraph.nodes.find(n => n.id === 'witch');
  assert.equal(brokerNode.canTravel, true);
  assert.equal(brokerNode.travelCost, 1);
  assert.equal(witchNode.canTravel, true);
  assert.equal(witchNode.travelCost, 1);

  const openSpots = hotspots(SAFE_SCENE, vm0, null);
  const roadSpot = openSpots.find(s => s.id === 'road');
  const witchRoadSpot = openSpots.find(s => s.id === 'witch-road');
  assert.ok(roadSpot && witchRoadSpot, 'both scene exit hotspots are visible simultaneously');
  assert.ok(!overlaps(roadSpot, witchRoadSpot), 'two scene exit hotspots do not overlap');
  assert.equal(roadSpot.actions[0].id, 'market-broker');
  assert.equal(roadSpot.actions[0].cost, 1);
  assert.equal(witchRoadSpot.actions[0].id, 'market-witch');
  assert.equal(witchRoadSpot.actions[0].cost, 1);

  const step = (s, id) => {
    const rv = engine.v03View(s);
    const act = adaptV04DesireView(rv).actions.find(a => a.id === id);
    assert.ok(act && !act.disabled, `expected enabled action ${id}`);
    const res = engine.v03Dispatch(s, buildV03Command(rv, act));
    assert.equal(res.ok, true, `dispatch ${id} succeeded`);
    return res;
  };

  // 2. Entry B -> witch testimony labeled as 说法 (claim), never 事实 (fact)
  let res = step(state, 'market-witch');
  state = res.state;
  assert.equal(adaptV04DesireView(res.view).firstEntrance, 'B');

  const priorWitch = adaptV04DesireView(res.view);
  res = step(state, 'ask-witch');
  state = res.state;
  const vmWitch = adaptV04DesireView(res.view);
  const witchClaim = vmWitch.evidence.find(e => e.id === 'witch-claim');
  assert.ok(witchClaim);
  assert.equal(witchClaim.kind, 'claim');
  assert.equal(witchClaim.isClaim, true);
  assert.equal(witchClaim.isFact, false);
  assert.equal(witchClaim.kindBadge, '说法');
  assert.equal(witchClaim.mediaBadge, '人物说法');
  assert.ok(witchClaim.capabilityNote.includes('不计作身份核验'));
  assert.deepEqual(vmWitch.v03Identity.verifiedSources, []);
  const witchNotice = synthesizeV04Notice(priorWitch, res.view, { id: 'ask-witch', label: '追问结款依据' }, res);
  assert.ok(witchNotice.startsWith('[说法] '));
  assert.ok(!witchNotice.includes('[事实]'));

  // 3. Broker -> read-ledger -> 3 read-only sections without fabricating new evidence sources
  res = step(state, 'witch-broker');
  state = res.state;
  res = step(state, 'read-ledger');
  state = res.state;
  const vmLedger = adaptV04DesireView(res.view);
  const ledgerEv = vmLedger.evidence.find(e => e.id === 'ledger-read');
  assert.ok(ledgerEv);
  assert.equal(ledgerEv.isFact, true);
  assert.equal(ledgerEv.hasSections, true);
  assert.deepEqual(
    ledgerEv.sections.map(s => s.label),
    ['总栏', '现银栏', '兑票栏']
  );
  assert.ok(ledgerEv.sections.every(s => s.readOnly === true));
  assert.equal(vmLedger.v03EvidenceSummary.totalCount, 2, '3 ledger columns do not create extra evidence entries');
  assert.equal(vmLedger.v03EvidenceSummary.uniqueSourceCount, 2, '3 ledger columns do not fabricate extra sources');
  assert.equal(vmLedger.v03EvidenceSummary.factCount, 1);
  assert.equal(vmLedger.v03EvidenceSummary.claimCount, 1);

  // Pure section layouts fit inside journal card & result overlay with zero overlap
  const journalPanel = overlayBounds('journal');
  const cardRect = { x: journalPanel.x + 26, y: journalPanel.y + 140, w: journalPanel.w - 52, h: 232 };
  const jSec = v04JournalSectionsLayout(cardRect, ledgerEv.sections);
  assert.ok(jSec && jSec.columns.length === 3);
  for (let i = 0; i < jSec.columns.length; i++) {
    assert.ok(inside(jSec.columns[i].rect, cardRect), `journal section ${i} inside card`);
    for (let j = i + 1; j < jSec.columns.length; j++) {
      assert.ok(!overlaps(jSec.columns[i].rect, jSec.columns[j].rect), `journal section ${i} and ${j} disjoint`);
    }
  }
  const resultPanel = overlayBounds('result', {});
  const rSec = v04ResultSectionsLayout(resultPanel, ledgerEv.sections);
  assert.ok(rSec && rSec.columns.length === 3);
  const backBtnRect = { x: resultPanel.x + 26, y: resultPanel.y + resultPanel.h - 64, w: 180, h: 42 };
  for (let i = 0; i < rSec.columns.length; i++) {
    assert.ok(inside(rSec.columns[i].rect, resultPanel), `result section ${i} inside result modal`);
    assert.ok(!overlaps(rSec.columns[i].rect, backBtnRect), `result section ${i} does not overlap result-back`);
    for (let j = i + 1; j < rSec.columns.length; j++) {
      assert.ok(!overlaps(rSec.columns[i].rect, rSec.columns[j].rect), `result section ${i} and ${j} disjoint`);
    }
  }

  // 4. Trace ticket -> regular (18h/64) and complete (25h/70) B settlements
  res = step(state, 'trace-ticket');
  state = res.state;
  const runBRegular = () => {
    let s = state;
    for (const id of [
      'broker-lodging', 'show-contract', 'compare-archive', 'read-wrist',
      'lodging-clinic', 'check-clinic', 'clinic-lodging', 'confirm-identity',
      'lodging-clinic', 'clinic-market', 'invite-parties', 'settle-one',
    ]) s = step(s, id).state;
    return adaptV04DesireView(engine.v03View(s));
  };
  const vmBReg = runBRegular();
  assert.equal(vmBReg.firstEntrance, 'B');
  assert.equal(vmBReg.elapsed, 18);
  assert.equal(vmBReg.settlement.scoreColumns.find(c => c.id === 'baseScore').valueText, '70');
  assert.equal(vmBReg.settlement.scoreColumns.find(c => c.id === 'totalScore').valueText, '64');

  let sFull = state;
  for (const id of [
    'check-seal', 'broker-lodging', 'show-contract', 'compare-archive', 'read-wrist',
    'lodging-clinic', 'check-clinic', 'clinic-lodging', 'confirm-identity',
    'lodging-broker', 'verify-receipt',
  ]) sFull = step(sFull, id).state;
  const vmEscort = adaptV04DesireView(engine.v03View(sFull));
  assert.equal(vmEscort.evidence.find(e => e.id === 'ledger-read').sameSourceCount, 2);
  assert.equal(vmEscort.regionGraph.nodes.find(n => n.id === 'witch').blockedTravel, true);
  assert.equal(vmEscort.regionGraph.nodes.find(n => n.id === 'market').blockedTravel, true);
  assert.equal(vmEscort.regionGraph.nodes.find(n => n.id === 'lodging').canTravel, true);

  for (const id of ['broker-lodging', 'agree-price', 'lodging-clinic', 'clinic-market', 'invite-parties', 'settle-two']) {
    sFull = step(sFull, id).state;
  }
  const vmBFull = adaptV04DesireView(engine.v03View(sFull));
  assert.equal(vmBFull.firstEntrance, 'B');
  assert.equal(vmBFull.elapsed, 25);
  assert.equal(vmBFull.settlement.scoreColumns.find(c => c.id === 'baseScore').valueText, '90');
  assert.equal(vmBFull.settlement.scoreColumns.find(c => c.id === 'totalScore').valueText, '70');

  // 5. S1 save fixtures continuation & historical report preservation
  const activeUpgraded = engine.loadV03Save(JSON.stringify(legacySaves.active), 'self-interested');
  assert.ok(activeUpgraded);
  const vmActive = adaptV04DesireView(engine.v03View(activeUpgraded));
  assert.equal(vmActive.configId, 'desire-s2');
  assert.equal(vmActive.position, 'lodging');
  assert.equal(vmActive.firstEntrance, 'A');
  assert.ok(vmActive.regionGraph.nodes.some(n => n.id === 'witch'), 'active S1 save upgrades in place to expose witch');
  assert.deepEqual(
    vmActive.evidence.find(e => e.id === 'ledger-read').sections.map(s => s.label),
    ['总栏', '现银栏', '兑票栏']
  );

  const completedS1 = engine.loadV03Save(JSON.stringify(legacySaves.one), 'self-interested');
  assert.ok(completedS1);
  const vmCompS1 = adaptV04DesireView(engine.v03View(completedS1));
  assert.equal(vmCompS1.configId, 'desire-s1');
  assert.equal(vmCompS1.settlement.breakdown.configId, 'desire-s1');
  assert.equal(vmCompS1.settlement.scoreColumns.find(c => c.id === 'totalScore').valueText, '70');
});

test('S2 market exit chips share exact draw & hit geometry across chip edges and door centers without overlap', async () => {
  const { ok, engine } = await loadV04DesireEngine();
  assert.equal(ok, true);

  const state = createV04DesireRunForProfile(engine, 0, 'self-interested');
  const vm0 = adaptV04DesireView(engine.v03View(state));

  // Record drawScene calls to confirm drawn chip rect === hotspot hit chip rect
  const drawnRects = [];
  const drawnOutlines = [];
  const drawnTexts = [];
  const noop = () => {};
  const recorder = {
    rect: (x, y, w, h, color, alpha) => drawnRects.push({ x, y, w, h, color, alpha }),
    outline: (x, y, w, h, color, line, alpha) => drawnOutlines.push({ x, y, w, h, color, line, alpha }),
    text: (value, x, y, opts) => drawnTexts.push({ value, x, y, opts }),
    circle: noop,
    ring: noop,
    line: noop,
    image: noop,
  };

  const active = drawScene(recorder, SCENE, vm0, null, 0, null, SAFE_SCENE, {});
  const road = active.find(s => s.id === 'road');
  const witchRoad = active.find(s => s.id === 'witch-road');
  assert.ok(road?.chip && witchRoad?.chip, 'both market exits carry shared chip geometry');
  assert.equal(road.chip.label, '中介所方向 · 1时');
  assert.equal(witchRoad.chip.label, '魔女住处方向 · 1时');

  for (const spot of [road, witchRoad]) {
    assert.equal(spot.hitRects.length, 2, `${spot.id} keeps door body + chip rect`);
    assert.deepEqual(spot.hitRects[1], {
      x: spot.chip.x,
      y: spot.chip.y,
      w: spot.chip.w,
      h: spot.chip.h,
    });
    assert.ok(
      drawnRects.some(
        rc => rc.x === spot.chip.x && rc.y === spot.chip.y && rc.w === spot.chip.w && rc.h === spot.chip.h
      ),
      `${spot.id} chip background drawn with exact shared rect`
    );
    assert.ok(
      drawnOutlines.some(
        rc => rc.x === spot.chip.x && rc.y === spot.chip.y && rc.w === spot.chip.w && rc.h === spot.chip.h
      ),
      `${spot.id} chip outline drawn with exact shared rect`
    );
    assert.ok(
      drawnTexts.some(t => t.value === spot.chip.label),
      `${spot.id} chip text drawn with cost label`
    );
  }

  // Exact Astra repro coordinates + left/right chip edges + door centers all hit
  const roadMidY = road.chip.y + road.chip.h / 2;
  const witchMidY = witchRoad.chip.y + witchRoad.chip.h / 2;
  assert.equal(pointInHotspot(road, { x: 536, y: 409 }), true, 'road hits Astra repro (536, 409)');
  assert.equal(pointInHotspot(road, { x: road.chip.x + 2, y: roadMidY }), true, 'road hits left chip edge');
  assert.equal(pointInHotspot(road, { x: road.chip.x + road.chip.w - 2, y: roadMidY }), true, 'road hits right chip edge');
  assert.equal(pointInHotspot(road, { x: road.x + road.w / 2, y: road.y + road.h / 2 }), true, 'road hits door center');
  assert.equal(pointInHotspot(road, { x: road.chip.x - 2, y: roadMidY }), false, 'road misses outside left chip edge');
  assert.equal(pointInHotspot(road, { x: road.chip.x + road.chip.w + 2, y: roadMidY }), false, 'road misses outside right chip edge');
  assert.equal(pointInHotspot(road, { x: road.chip.x + 4, y: road.y + road.h - 6 }), false, 'road misses empty street below chip wing');

  assert.equal(pointInHotspot(witchRoad, { x: 970, y: 409 }), true, 'witch-road hits Astra repro (970, 409)');
  assert.equal(pointInHotspot(witchRoad, { x: witchRoad.chip.x + 2, y: witchMidY }), true, 'witch-road hits left chip edge');
  assert.equal(pointInHotspot(witchRoad, { x: witchRoad.chip.x + witchRoad.chip.w - 2, y: witchMidY }), true, 'witch-road hits right chip edge');
  assert.equal(pointInHotspot(witchRoad, { x: witchRoad.x + witchRoad.w / 2, y: witchRoad.y + witchRoad.h / 2 }), true, 'witch-road hits door center');
  assert.equal(pointInHotspot(witchRoad, { x: witchRoad.chip.x - 2, y: witchMidY }), false, 'witch-road misses outside left chip edge');
  assert.equal(pointInHotspot(witchRoad, { x: witchRoad.chip.x + witchRoad.chip.w + 2, y: witchMidY }), false, 'witch-road misses outside right chip edge');
  assert.equal(pointInHotspot(witchRoad, { x: witchRoad.chip.x + witchRoad.chip.w - 4, y: witchRoad.y + witchRoad.h - 6 }), false, 'witch-road misses empty street below chip wing');

  // Even after clinic is revealed, all market hotspots (body + chip) remain pairwise disjoint
  const allMarketState = { ...state, evidence: ['clerk-lead', 'wrist-tag'] };
  const allMarketSpots = hotspots(SAFE_SCENE, adaptV04DesireView(engine.v03View(allMarketState)), null);
  assert.equal(allMarketSpots.length, 4);
  for (let i = 0; i < allMarketSpots.length; i++) {
    for (let j = i + 1; j < allMarketSpots.length; j++) {
      for (const ra of allMarketSpots[i].hitRects) {
        for (const rb of allMarketSpots[j].hitRects) {
          assert.ok(
            !overlaps(ra, rb),
            `market hitRects of ${allMarketSpots[i].id} and ${allMarketSpots[j].id} must not overlap`
          );
        }
      }
    }
  }
});
