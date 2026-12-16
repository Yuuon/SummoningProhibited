import test from 'node:test';
import assert from 'node:assert/strict';

import {
  V04_DESIRE_SELF_INTERESTED_KEY,
  V04_DESIRE_SELF_INTERESTED_HOME_KEY,
  V04_DESIRE_JUSTICE_KEY,
  V04_DESIRE_JUSTICE_HOME_KEY,
  isKnownDesire,
  saveKeyForDesire,
  homeKeyForDesire,
  resolveCaseRoute,
  loadV04DesireEngine,
  createV04DesireRunForProfile,
  extractHandoverSteps,
  adaptV04DesireView,
  adaptV04CampaignView,
  synthesizeV04Notice,
} from '../dist/v04-route.mjs';
import {
  v04SettlementLayout,
  drawV04SettlementModal,
  drawV04CampaignHubModal,
  v04JournalSectionsLayout,
  v04ResultSectionsLayout,
  v04ConfrontationCardLayout,
  drawV04ConfrontationCard,
} from '../dist/v04-ui.mjs';
import { drawV03ReportsLedgerModal } from '../dist/v03-ui.mjs';
import { createV04CampaignRun, v04CampaignView } from '../dist/v04-campaign.mjs';
import legacySaves from './fixtures/desire-s1-saves.json' with { type: 'json' };
import s2Saves from './fixtures/desire-s2-saves.json' with { type: 'json' };
import confrontationFixtures from './fixtures/v04-desire-confrontation.json' with { type: 'json' };
import { investigationEngine } from './v04-desire-investigation-v2.mjs';
import { firstRoute, play as playConfrontationRoute } from './v04-desire-confrontation-routes.mjs';
import {
  V03_EXPEDITION_WARY_KEY,
  V03_EXPEDITION_INDECISIVE_KEY,
  isKnownExpedition,
  saveKeyForExpedition,
  buildV03Command,
  buildPickupCommandArgs,
  getUseActionsForItem,
} from '../dist/v03-adapter.mjs';
import { createV03SlotCoordinator } from '../dist/v03-storage.mjs';
import { minimapLayout, expandedMapLayout, overlaps, inside } from '../dist/v03-layout.mjs';
import { SCENE, SAFE_SCENE, LAYOUT, drawHud } from '../dist/hud-gl.mjs';
import { overlayBounds, mainMenuButton } from '../dist/ui-logic.mjs';
import { hotspots, drawScene, pointInHotspot, renderedSceneObjects } from '../dist/scene-gl.mjs';
import { knownProfile, saveKeyForProfile } from '../dist/game.mjs';
import { resolveEntry } from '../dist/runtime-entries.mjs';

const routeDeps = { isKnownExpedition, saveKeyForExpedition, knownProfile, saveKeyForProfile };

test('v0.4 Desire save namespace is strictly isolated from v0.1, v0.2 Reform, and v0.3 Expedition', () => {
  assert.equal(V04_DESIRE_SELF_INTERESTED_KEY, 'summoning-prototype-v04:desire:self-interested');
  assert.equal(V04_DESIRE_SELF_INTERESTED_HOME_KEY, 'summoning-prototype-v04:desire:self-interested:home');
  assert.ok(!V04_DESIRE_SELF_INTERESTED_KEY.startsWith('summoning-prototype-v01'));
  assert.ok(!V04_DESIRE_SELF_INTERESTED_KEY.startsWith('summoning-prototype-v03'));
  assert.notEqual(V04_DESIRE_SELF_INTERESTED_KEY, V03_EXPEDITION_WARY_KEY);
  assert.notEqual(V04_DESIRE_SELF_INTERESTED_KEY, V03_EXPEDITION_INDECISIVE_KEY);

  assert.equal(isKnownDesire('self-interested'), true);
  assert.equal(isKnownDesire('justice'), true);
  assert.equal(isKnownDesire('unknown'), false);
  assert.equal(saveKeyForDesire('self-interested'), V04_DESIRE_SELF_INTERESTED_KEY);
  assert.equal(homeKeyForDesire('self-interested'), V04_DESIRE_SELF_INTERESTED_HOME_KEY);
  const justice = resolveEntry(new URL('http://localhost/?desire=justice')).entry;
  const selfInterested = resolveEntry(new URL('http://localhost/?desire=self-interested')).entry;
  assert.equal(justice.session.profile, 'justice');
  assert.equal(justice.sourceKey, V04_DESIRE_JUSTICE_KEY);
  assert.equal(saveKeyForDesire('justice'), 'summoning-prototype-v04:desire:justice');
  assert.equal(homeKeyForDesire('justice'), V04_DESIRE_JUSTICE_HOME_KEY);
  assert.notEqual(justice.session.saveKey, selfInterested.session.saveKey);
  assert.notEqual(justice.session.homeKey, selfInterested.session.homeKey);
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

test('v04SettlementLayout fits handover ribbon, optional notes, solution and final score, and time bar inside 1440x810 with zero overlap', () => {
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
  assert.equal(baseView.report.breakdown.timeAdjustment, 0);
  assert.deepEqual(vmWithNotes.settlement.scoreColumns.map(c => c.valueText), ['当面交割 · 另付一两', '70']);

  const lWith = v04SettlementLayout(SCENE, {
    handoverSteps: vmWithNotes.settlement.handoverSteps,
    notes: vmWithNotes.settlement.notes,
  });
  assert.deepEqual(lWith.scoreColumns.map(c => c.id), ['solution', 'totalScore']);
  const single = v04SettlementLayout(SCENE, {
    ...vmWithNotes.settlement, readingScale: 390 / SCENE.h, resultOnly: true,
  });
  assert.deepEqual(single.scoreColumns.map(c => c.id), ['totalScore']);
  assert.equal(single.scoreColumns[0].rect.w, single.summaryBox.w);
  assert.ok(!overlaps(single.scoreColumns[0].rect, single.notesBox));
  assert.ok(!overlaps(single.timeBox, single.returnHomeBtn));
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

  // Empty array or missing handoverSteps -> strictly null (NEVER fabricates default 5 steps!)
  const emptyStepsView = { ...baseView, report: { ...baseView.report, handoverSteps: [] } };
  assert.equal(extractHandoverSteps(emptyStepsView), null);
  const vmEmptySteps = adaptV04DesireView(emptyStepsView);
  assert.equal(vmEmptySteps.settlement.handoverSteps, null);
  const lEmptySteps = v04SettlementLayout(SCENE, {
    handoverSteps: vmEmptySteps.settlement.handoverSteps,
    notes: vmEmptySteps.settlement.notes,
  });
  assert.equal(lEmptySteps.handoverBox, null);
  assert.deepEqual(lEmptySteps.handoverStepRects, []);

  const missingReport = { ...baseView.report };
  delete missingReport.handoverSteps;
  const missingStepsView = { ...baseView, report: missingReport };
  assert.equal(extractHandoverSteps(missingStepsView), null);
  const vmMissingSteps = adaptV04DesireView(missingStepsView);
  assert.equal(vmMissingSteps.settlement.handoverSteps, null);
  const lMissingSteps = v04SettlementLayout(SCENE, {
    handoverSteps: vmMissingSteps.settlement.handoverSteps,
    notes: [],
  });
  assert.equal(lMissingSteps.handoverBox, null);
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
  assert.ok(vmClerk.regionGraph.nodes.some(n => n.id === 'clinic'));
  assert.equal(vmClerk.regionGraph.nodes.some(n => n.id === 'lodging'), false);
  assert.deepEqual(vmClerk.regionGraph.nodes.map(n => n.id), ['market', 'broker', 'witch', 'clinic']);

  const restored = engine.loadV03Save(JSON.stringify(state), 'self-interested');
  assert.deepEqual(restored, state, 'real save replay validates cleanly');

  // Minimap & expanded map with all 4 v3 nodes revealed (and holder inspected in market)
  step('broker-market');
  step('show-contract');
  step('compare-archive');
  const afterWrist = step('read-wrist');
  const vm4 = adaptV04DesireView(afterWrist);
  assert.equal(vm4.regionGraph.nodes.length, 4);
  for (const graph of [
    vm4.regionGraph,
    (() => {
      let v2State = createV04DesireRunForProfile(investigationEngine, 0, 'self-interested');
      for (const id of ['market-broker', 'ask-clerk', 'broker-lodging', 'show-contract', 'compare-archive', 'read-wrist']) {
        const rv = investigationEngine.v03View(v2State);
        const act = adaptV04DesireView(rv).actions.find(a => a.id === id);
        assert.ok(act && !act.disabled, `expected enabled v2 action ${id}`);
        const res = investigationEngine.v03Dispatch(v2State, buildV03Command(rv, act));
        assert.equal(res.ok, true, `dispatch v2 ${id} succeeded`);
        v2State = res.state;
      }
      const vmV2 = adaptV04DesireView(investigationEngine.v03View(v2State));
      assert.equal(vmV2.regionGraph.nodes.length, 5);
      return vmV2.regionGraph;
    })(),
  ]) {
    const ml = minimapLayout(graph, LAYOUT.map);
    const el = expandedMapLayout(graph, SCENE);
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
  }
});

test('S2 dual-entry opening, witch claim vs fact, read-only ledger sections layout, Route B regular/complete, and S1 save continuation', async () => {
  const engine = investigationEngine;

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
    assert.equal(engine.v03View(s).report.breakdown.baseScore, 70);
    return adaptV04DesireView(engine.v03View(s));
  };
  const vmBReg = runBRegular();
  assert.equal(vmBReg.firstEntrance, 'B');
  assert.equal(vmBReg.elapsed, 18);
  assert.deepEqual(vmBReg.settlement.scoreColumns.map(c => c.id), ['solution', 'totalScore']);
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
  assert.equal(engine.v03View(sFull).report.breakdown.baseScore, 90);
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
  assert.equal(engine.v03View(completedS1).report.breakdown.configId, 'desire-s1');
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

  // Even after clinic and field holder are revealed, all market hotspots (body + chip) remain pairwise disjoint
  const allMarketState = { ...state, evidence: ['clerk-lead', 'wrist-tag'] };
  const allMarketSpots = hotspots(SAFE_SCENE, adaptV04DesireView(engine.v03View(allMarketState)), null);
  assert.equal(allMarketSpots.length, 6);
  assert.deepEqual(
    allMarketSpots.map(s => s.id),
    ['road', 'witch-road', 'clinic-road', 'scale', 'hero', 'contract']
  );
  for (let i = 0; i < allMarketSpots.length; i++) {
    for (const r of allMarketSpots[i].hitRects) {
      assert.ok(inside(r, SAFE_SCENE), `v3 market ${allMarketSpots[i].id} inside SAFE_SCENE`);
    }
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

  // Historical S2/v2 4-hotspot market layout also remains pairwise disjoint
  const v2MarketState = {
    ...createV04DesireRunForProfile(investigationEngine, 0, 'self-interested'),
    evidence: ['clerk-lead', 'wrist-tag'],
  };
  const v2MarketSpots = hotspots(SAFE_SCENE, adaptV04DesireView(investigationEngine.v03View(v2MarketState)), null);
  assert.equal(v2MarketSpots.length, 4);
  for (let i = 0; i < v2MarketSpots.length; i++) {
    for (let j = i + 1; j < v2MarketSpots.length; j++) {
      for (const ra of v2MarketSpots[i].hitRects) {
        for (const rb of v2MarketSpots[j].hitRects) {
          assert.ok(
            !overlaps(ra, rb),
            `v2 market hitRects of ${v2MarketSpots[i].id} and ${v2MarketSpots[j].id} must not overlap`
          );
        }
      }
    }
  }
});

test('S3 I06 optional equip, no frontend tool pre-inference, paper-only photos, matched B routes (25/22/23h), and S2 saves', async () => {
  const engine = investigationEngine;

  // 1. Fresh opening: default empty-handed, kit hotspot visible & non-overlapping in SAFE_SCENE
  let state = createV04DesireRunForProfile(engine, 0, 'self-interested');
  const raw0 = engine.v03View(state);
  const vm0 = adaptV04DesireView(raw0);
  assert.equal(vm0.v03Box.items.length, 0);
  assert.equal(vm0.firstEntrance, null);

  const freshSpots = hotspots(SAFE_SCENE, vm0, null);
  assert.deepEqual(freshSpots.map(s => s.id), ['kit', 'road', 'witch-road', 'scale']);
  for (let i = 0; i < freshSpots.length; i++) {
    for (const r of freshSpots[i].hitRects) {
      assert.ok(inside(r, SAFE_SCENE), `fresh market ${freshSpots[i].id} inside SAFE_SCENE`);
    }
    for (let j = i + 1; j < freshSpots.length; j++) {
      for (const ra of freshSpots[i].hitRects) {
        for (const rb of freshSpots[j].hitRects) {
          assert.ok(!overlaps(ra, rb), `fresh market ${freshSpots[i].id} and ${freshSpots[j].id} disjoint`);
        }
      }
    }
  }

  // 2. Equip I06 1x1 camera at 0 cost with pickupPreview; firstEntrance stays null
  const equipAct = vm0.actions.find(a => a.id === 'equip-camera');
  assert.ok(equipAct && !equipAct.disabled && equipAct.v03Type === 'pickup' && equipAct.cost === 0);
  assert.equal(equipAct.pickupPreview?.fits, true);
  assert.equal(equipAct.pickupPreview?.incomingItem?.itemId, 'I06');
  assert.equal(equipAct.pickupPreview?.incomingItem?.usesLeft, 5);
  assert.equal(equipAct.pickupPreview?.incomingItem?.maxUses, 5);

  const equipRes = engine.v03Dispatch(state, buildV03Command(raw0, equipAct, buildPickupCommandArgs(equipAct)));
  assert.equal(equipRes.ok, true);
  const equipNotice = synthesizeV04Notice(vm0, equipRes.view, equipAct, equipRes);
  assert.match(equipNotice, /已放入手提箱.*即时相机.*1×1.*5\/5/);
  state = equipRes.state;
  const vmEquipped = adaptV04DesireView(equipRes.view);
  assert.equal(vmEquipped.elapsed, 0);
  assert.equal(vmEquipped.firstEntrance, null);
  assert.equal(vmEquipped.v03Box.items.length, 1);
  assert.equal(vmEquipped.v03Box.items[0].itemId, 'I06');
  assert.equal(vmEquipped.v03Box.items[0].usesLeft, 5);
  assert.equal(vmEquipped.v03Box.items[0].maxUses, 5);
  assert.equal(hotspots(SAFE_SCENE, vmEquipped, null).some(s => s.id === 'kit'), false, 'kit hides after equip');

  // 3. Frontend must NEVER pre-infer tool binding for an unbound `use` action
  const unboundRaw = {
    ...equipRes.view,
    hotspots: [{ id: 'synth-spot', label: '测试点', kind: 'book', u: 0.5, v: 0.5, mode: 'visible', actions: ['unbound-use'] }],
    actions: [{ id: 'unbound-use', type: 'use', target: 'synth-target', label: '未绑定道具操作', cost: 1, enabled: true, disabledReason: null, args: {} }],
  };
  const unboundVm = adaptV04DesireView(unboundRaw);
  const unboundAct = unboundVm.actions.find(a => a.id === 'unbound-use');
  assert.equal(unboundAct.itemId, null, 'unbound use action must not speculatively bind to box camera');
  assert.equal(unboundAct.toolName, null);
  assert.deepEqual(getUseActionsForItem(unboundVm, 'camera-1'), []);
  const unboundSpot = hotspots(SAFE_SCENE, unboundVm, null).find(s => s.id === 'synth-spot');
  assert.equal(unboundSpot.actions[0].disabled, true, 'unbound item action never bypasses selection when item is null');

  const step = (s, id) => {
    const rv = engine.v03View(s);
    const act = adaptV04DesireView(rv).actions.find(a => a.id === id);
    assert.ok(act && !act.disabled, `expected enabled action ${id}`);
    const res = engine.v03Dispatch(s, buildV03Command(rv, act));
    assert.equal(res.ok, true, `dispatch ${id} succeeded`);
    return res;
  };

  // 4. Route B to broker: before read-ledger, shoot-ledger exposes backend disabledReason (never overwritten)
  for (const id of ['market-witch', 'ask-witch', 'witch-broker']) state = step(state, id).state;
  const vmBrokerPre = adaptV04DesireView(engine.v03View(state));
  const preLedgerSpot = hotspots(SAFE_SCENE, vmBrokerPre, null).find(s => s.id === 'ledger');
  const preShot = preLedgerSpot.actions.find(a => a.id === 'shoot-ledger');
  assert.ok(preShot && preShot.disabled);
  assert.match(preShot.disabledReason, /原始材料/, 'backend evidenceRequired reason preserved before selection');
  assert.equal(vmBrokerPre.actions.some(a => a.v03Type === 'pickup'), false, 'ledger cannot be picked up');

  // After read-ledger: unselected camera prompts selection; selected camera enables shoot-ledger & shows film consume
  state = step(state, 'read-ledger').state;
  const vmBrokerPost = adaptV04DesireView(engine.v03View(state));
  const unselShot = hotspots(SAFE_SCENE, vmBrokerPost, null).find(s => s.id === 'ledger').actions.find(a => a.id === 'shoot-ledger');
  assert.equal(unselShot.disabled, true);
  assert.match(unselShot.disabledReason, /选中即时相机/);
  const selLedgerSpot = hotspots(SAFE_SCENE, vmBrokerPost, 'camera-1').find(s => s.id === 'ledger');
  assert.equal(selLedgerSpot.mode, 'tool');
  const selShot = selLedgerSpot.actions.find(a => a.id === 'shoot-ledger');
  assert.equal(selShot.disabled, false);
  assert.match(selShot.meta.consumes[0].label, /相纸/);
  assert.match(selShot.meta.consumes[0].unit, /5\/5/);

  // Shoot ledger -> 4/5 film, photo-ledger inherits payment-ledger source, adds 0 sources & 0 identity
  const beforeLedgerPhoto = vmBrokerPost.v03EvidenceSummary.uniqueSourceCount;
  state = step(state, 'shoot-ledger').state;
  const vmLedgerShot = adaptV04DesireView(engine.v03View(state));
  assert.equal(vmLedgerShot.v03Box.items[0].usesLeft, 4);
  assert.equal(vmLedgerShot.v03EvidenceSummary.uniqueSourceCount, beforeLedgerPhoto);
  assert.equal(vmLedgerShot.v03EvidenceSummary.photoCount, 1);
  const photoLedger = vmLedgerShot.evidence.find(e => e.id === 'photo-ledger');
  assert.equal(photoLedger.isPhoto, true);
  assert.equal(photoLedger.source, 'payment-ledger');
  assert.equal(photoLedger.derivedFromLabel, '同一张付款账页');
  assert.match(photoLedger.capabilityNote, /纸面签收栏.*纸面编号.*原持有人/);
  assert.deepEqual(vmLedgerShot.v03Identity.verifiedSources, []);

  // Travel to lodging -> before show-contract, both shoot-contract and show-ledger-photo are disabled with backend reason
  for (const id of ['trace-ticket', 'check-seal', 'broker-lodging']) state = step(state, id).state;
  const vmLodgingPre = adaptV04DesireView(engine.v03View(state));
  assert.equal(vmLodgingPre.actions.some(a => a.v03Type === 'pickup'), false, 'contract cannot be picked up');
  const showPhotoPre = vmLodgingPre.actions.find(a => a.id === 'show-ledger-photo');
  assert.equal(showPhotoPre.group, 'inspect', 'show-ledger-photo is an ordinary interact action, not a tool action');
  assert.equal(showPhotoPre.disabled, true);
  assert.match(showPhotoPre.disabledReason, /原始材料/);
  const shootContractPre = hotspots(SAFE_SCENE, vmLodgingPre, 'camera-1').find(s => s.id === 'contract').actions.find(a => a.id === 'shoot-contract');
  assert.equal(shootContractPre.disabled, true);
  assert.match(shootContractPre.disabledReason, /原始材料/);

  // Show contract -> branch 1: ledger-photo-only (22h / 76pts, NO notes); branch 2: both photos (23h / 74pts, WITH notes)
  state = step(state, 'show-contract').state;
  const finishBPhoto = (s0, adjustment) => {
    let cur = s0;
    for (const id of [
      'compare-archive', 'read-wrist', 'lodging-clinic', 'check-clinic', 'clinic-lodging',
      'confirm-identity', 'show-ledger-photo', 'agree-price', 'lodging-clinic', 'clinic-market',
      'invite-parties', 'settle-two',
    ]) cur = step(cur, id).state;
    const raw = engine.v03View(cur);
    assert.equal(raw.parTime, 15);
    assert.equal(raw.report.breakdown.baseScore, 90);
    assert.equal(raw.report.breakdown.timeAdjustment, adjustment);
    return adaptV04DesireView(raw);
  };

  const vmLedgerOnlyDone = finishBPhoto(state, -14);
  assert.equal(vmLedgerOnlyDone.elapsed, 22);
  assert.equal(vmLedgerOnlyDone.parTime, null);
  assert.equal(vmLedgerOnlyDone.v03Box.items[0].usesLeft, 4);
  assert.deepEqual(vmLedgerOnlyDone.settlement.scoreColumns.map(c => c.id), ['solution', 'totalScore']);
  assert.equal(vmLedgerOnlyDone.settlement.scoreColumns.find(c => c.id === 'totalScore').valueText, '76');
  assert.deepEqual(vmLedgerOnlyDone.settlement.notes, []);
  const layoutNoNotes = v04SettlementLayout(SCENE, {
    handoverSteps: vmLedgerOnlyDone.settlement.handoverSteps,
    notes: vmLedgerOnlyDone.settlement.notes,
  });
  assert.equal(layoutNoNotes.notesBox, null);

  // Branch 2: shoot-contract too -> both photos exist, 3/5 film, 23h / 74pts, notes rendered below solution and final score
  const bothState = step(state, 'shoot-contract').state;
  const vmBothMid = adaptV04DesireView(engine.v03View(bothState));
  assert.equal(vmBothMid.clockBadge, '基准 15');
  assert.equal(vmBothMid.v03Box.items[0].usesLeft, 3);
  assert.equal(vmBothMid.v03EvidenceSummary.photoCount, 2);
  const photoContract = vmBothMid.evidence.find(e => e.id === 'photo-contract');
  assert.equal(photoContract.isPhoto, true);
  assert.equal(photoContract.source, 'original-contract');
  assert.equal(photoContract.derivedFromLabel, '原契约定三两');
  assert.match(photoContract.capabilityNote, /纸面措辞.*纸面签收栏.*原持有人/);
  assert.deepEqual(vmBothMid.v03Identity.verifiedSources, []);

  const vmBothDone = finishBPhoto(bothState, -16);
  assert.equal(vmBothDone.elapsed, 23);
  assert.equal(vmBothDone.parTime, null);
  assert.equal(vmBothDone.v03Box.items[0].usesLeft, 3);
  assert.deepEqual(vmBothDone.settlement.scoreColumns.map(c => c.id), ['solution', 'totalScore']);
  assert.equal(vmBothDone.settlement.scoreColumns.find(c => c.id === 'totalScore').valueText, '74');
  assert.deepEqual(vmBothDone.settlement.notes, ['已留存契文影像，可供复查']);
  const layoutNotes = v04SettlementLayout(SCENE, {
    handoverSteps: vmBothDone.settlement.handoverSteps,
    notes: vmBothDone.settlement.notes,
  });
  assert.ok(layoutNotes.notesBox);
  assert.ok(layoutNotes.notesBox.y > layoutNotes.scoreColumns[0].rect.y + layoutNotes.scoreColumns[0].rect.h);
  assert.ok(layoutNotes.notesBox.y + layoutNotes.notesBox.h < layoutNotes.timeBox.y);
  assert.ok(!overlaps(layoutNotes.summaryBox, layoutNotes.scoreColumns[0].rect));

  // 5. Real S2 saves (`desire-s2-saves.json`): active continues in S3 via `accompanying-hero` (zero overlap); settled/expired preserved
  const s2Active = engine.loadV03Save(JSON.stringify(s2Saves.active), 'self-interested');
  assert.ok(s2Active);
  assert.equal(s2Active.version, 'v04-desire-s3');
  assert.deepEqual(s2Active.items, []);
  const escorted = step(s2Active, 'lodging-broker').state;
  const vmBrokerEscort = adaptV04DesireView(engine.v03View(escorted));
  const escortSpots = hotspots(SAFE_SCENE, vmBrokerEscort, null);
  const accHero = escortSpots.find(s => s.id === 'accompanying-hero');
  assert.ok(accHero && accHero.actions.some(a => a.id === 'verify-receipt' && !a.disabled));
  for (let i = 0; i < escortSpots.length; i++) {
    for (let j = i + 1; j < escortSpots.length; j++) {
      for (const ra of escortSpots[i].hitRects) {
        for (const rb of escortSpots[j].hitRects) {
          assert.ok(!overlaps(ra, rb), `escort broker ${escortSpots[i].id} and ${escortSpots[j].id} disjoint`);
        }
      }
    }
  }
  let s2Done = escorted;
  for (const id of ['verify-receipt', 'broker-lodging', 'agree-price', 'lodging-clinic', 'clinic-market', 'invite-parties', 'settle-two']) {
    s2Done = step(s2Done, id).state;
  }
  const vmS2Done = adaptV04DesireView(engine.v03View(s2Done));
  assert.equal(vmS2Done.elapsed, 25);
  assert.equal(vmS2Done.settlement.scoreColumns.find(c => c.id === 'totalScore').valueText, '70');
  assert.deepEqual(vmS2Done.settlement.notes, []);

  for (const [label, fixture, expectedPhase, expectedTotal] of [
    ['s2.one', s2Saves.one, 'complete', '50'],
    ['s2.two', s2Saves.two, 'complete', '70'],
    ['s2.expired', s2Saves.expired, 'failed', '--'],
  ]) {
    const loaded = engine.loadV03Save(JSON.stringify(fixture), 'self-interested');
    assert.ok(loaded, `${label} loads cleanly`);
    const vmLoaded = adaptV04DesireView(engine.v03View(loaded));
    assert.equal(vmLoaded.phase, expectedPhase, `${label} preserves phase`);
    assert.equal(vmLoaded.settlement.scoreColumns.find(c => c.id === 'totalScore').valueText, expectedTotal);
    assert.deepEqual(vmLoaded.settlement.notes, []);
  }
});

test('resolveCaseRoute rejects duplicate selectors, co-occurring selectors, and unknown selector keys/values fail closed', () => {
  const ambiguousQueries = [
    'desire=self-interested&expedition=wary',
    'desire=self-interested&reform=wary',
    'expedition=wary&reform=justice',
    'desire=self-interested&expedition=wary&reform=wary',
    'desire=self-interested&desire=self-interested',
    'desire=self-interested&desire=other',
    'expedition=wary&expedition=wary',
    'expedition=wary&expedition=indecisive',
    'reform=wary&reform=wary',
    'reform=justice&reform=wary',
  ];
  for (const q of ambiguousQueries) {
    const r = resolveCaseRoute(new URLSearchParams(q), routeDeps);
    assert.equal(r.mode, 'unknown', `ambiguous query must fail closed: ${q}`);
    assert.equal(r.unknownRouteParam, true, `unknownRouteParam true for: ${q}`);
    assert.equal(r.isContractRoute, false, `isContractRoute false for: ${q}`);
    assert.equal(r.saveKey, null, `saveKey null for: ${q}`);
    assert.equal(r.homeKey, null, `homeKey null for: ${q}`);
    assert.ok(r.routeError && r.routeError.includes('未写入'), `clear routeError for: ${q}`);
  }

  const unknownQueries = [
    'desire=unknown',
    'desire=',
    'expedition=nonexistent',
    'expedition=',
    'reform=unknown',
    'reform=',
    'case=desire',
    'mode=v04',
    'expedition=wary&extra=1',
    'desire=self-interested&foo=bar',
  ];
  for (const q of unknownQueries) {
    const r = resolveCaseRoute(new URLSearchParams(q), routeDeps);
    assert.equal(r.mode, 'unknown', `unknown selector must fail closed: ${q}`);
    assert.equal(r.unknownRouteParam, true, `unknownRouteParam true for: ${q}`);
    assert.equal(r.isContractRoute, false, `isContractRoute false for: ${q}`);
    assert.equal(r.saveKey, null, `saveKey null for: ${q}`);
    assert.equal(r.homeKey, null, `homeKey null for: ${q}`);
  }

  // Bare URL preserves legacy v0.1 gameplay and namespace
  const bare = resolveCaseRoute(new URLSearchParams(''), routeDeps);
  assert.equal(bare.mode, 'legacy');
  assert.equal(bare.unknownRouteParam, false);
  assert.equal(bare.saveKey, 'summoning-prototype-v01');
  assert.equal(bare.homeKey, 'summoning-prototype-v01:home');
});

test('v0.4 Desire shares Stage 4 Web Locks slot coordinator isolated by SAVE_KEY/HOME_KEY, rejects stale tabs, and never bypasses missing locks', async () => {
  const { ok, engine } = await loadV04DesireEngine();
  assert.equal(ok, true);

  const createMockStorage = (initial = {}) => {
    const map = new Map(Object.entries(initial));
    return {
      getItem: k => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => { map.set(k, String(v)); },
      removeItem: k => { map.delete(k); },
      dump: () => Object.fromEntries(map.entries()),
    };
  };
  const createMockLocks = () => {
    const acquired = [];
    const queues = new Map();
    return {
      acquired,
      request(name, _opts, cb) {
        const prev = queues.get(name) ?? Promise.resolve();
        const run = async () => {
          acquired.push(name);
          return await cb();
        };
        const next = prev.then(run, run);
        queues.set(name, next.catch(() => {}));
        return next;
      },
    };
  };

  const legacySentinel = JSON.stringify({ sentinel: 'v01-legacy', rev: 7 });
  const v03Sentinel = JSON.stringify({ sentinel: 'v03-wary', rev: 9 });
  const storage = createMockStorage({
    'summoning-prototype-v01': legacySentinel,
    'summoning-prototype-v01:home': 'saved',
    [V03_EXPEDITION_WARY_KEY]: v03Sentinel,
    [V03_EXPEDITION_WARY_KEY + ':home']: 'saved',
  });
  const locks = createMockLocks();
  const makeSlot = customLocks =>
    createV03SlotCoordinator({
      saveKey: V04_DESIRE_SELF_INTERESTED_KEY,
      homeKey: V04_DESIRE_SELF_INTERESTED_HOME_KEY,
      profile: 'self-interested',
      engine,
      createRun: (eng, seed, prof) => createV04DesireRunForProfile(eng, seed, prof),
      storage,
      locks: customLocks,
    });

  // 1. Boot creates Desire save strictly under V04 key under its own Web Lock name
  const tabA = makeSlot(locks);
  const bootA = await tabA.boot();
  assert.equal(bootA.status, 'ok');
  assert.equal(tabA.lockMode, 'web-locks');
  assert.equal(locks.acquired[0], `v03-slot:${V04_DESIRE_SELF_INTERESTED_KEY}`);
  assert.ok(storage.getItem(V04_DESIRE_SELF_INTERESTED_KEY), 'v0.4 Desire save persisted');
  assert.equal(storage.getItem('summoning-prototype-v01'), legacySentinel, 'legacy untouched');
  assert.equal(storage.getItem(V03_EXPEDITION_WARY_KEY), v03Sentinel, 'v0.3 untouched');

  // 2. Two-tab conflict: Tab B advances; Tab A's stale commit/pause/abandon/reset/verify are all rejected without overwriting
  const tabB = makeSlot(locks);
  const bootB = await tabB.boot();
  assert.equal(bootB.status, 'ok');
  const metaA = tabA.getSnapshotMeta();
  const brokerAct = adaptV04DesireView(bootB.rawView).actions.find(a => a.id === 'market-broker');
  const witchAct = adaptV04DesireView(bootA.rawView).actions.find(a => a.id === 'market-witch');

  const resB = await tabB.commitCommand({
    buildCommand: raw => buildV03Command(raw, brokerAct),
    sourceRevision: bootB.rawView.revision,
    sourceRawSave: tabB.getSnapshotMeta().expectedRawSave,
    actionLabel: '行动确认',
  });
  assert.equal(resB.status, 'ok');
  assert.equal(resB.state.revision, 1);
  const diskAfterB = storage.getItem(V04_DESIRE_SELF_INTERESTED_KEY);

  const staleA = await tabA.commitCommand({
    buildCommand: raw => buildV03Command(raw, witchAct),
    sourceRevision: bootA.rawView.revision,
    sourceRawSave: metaA.expectedRawSave,
    actionLabel: '行动确认',
  });
  assert.equal(staleA.status, 'conflict-recovered');
  assert.equal(staleA.state.revision, 1);
  assert.equal(staleA.rawView.position, 'broker');
  assert.equal(storage.getItem(V04_DESIRE_SELF_INTERESTED_KEY), diskAfterB, 'stale tab never overwrote newer Desire save');
  assert.equal(storage.getItem('summoning-prototype-v01'), legacySentinel);
  assert.equal(storage.getItem(V03_EXPEDITION_WARY_KEY), v03Sentinel);

  // 3. Unavailable or rejecting Web Locks MUST NOT bypass or overwrite
  const noLockTab = makeSlot(null);
  const roBoot = await noLockTab.boot();
  assert.equal(roBoot.status, 'read-only');
  assert.equal(roBoot.readOnly, true);
  assert.equal(noLockTab.lockMode, 'unavailable');
  assert.equal(roBoot.state.revision, 1);
  const blockedReset = await noLockTab.resetRun({ seed: 0 });
  assert.equal(blockedReset.status, 'lock-unavailable');
  const blockedPause = await noLockTab.pauseToHome();
  assert.equal(blockedPause.status, 'lock-unavailable');
  assert.equal(storage.getItem(V04_DESIRE_SELF_INTERESTED_KEY), diskAfterB, 'missing Web Locks never overwrites Desire save');
  assert.equal(storage.getItem(V04_DESIRE_SELF_INTERESTED_HOME_KEY), null, 'missing Web Locks never writes Desire :home');

  const rejectingLocks = {
    request() {
      return Promise.reject(new DOMException('Locks disabled', 'SecurityError'));
    },
  };
  const emptyStorage = createMockStorage({ 'summoning-prototype-v01': legacySentinel });
  const lockedEmptyTab = createV03SlotCoordinator({
    saveKey: V04_DESIRE_SELF_INTERESTED_KEY,
    homeKey: V04_DESIRE_SELF_INTERESTED_HOME_KEY,
    profile: 'self-interested',
    engine,
    createRun: (eng, seed, prof) => createV04DesireRunForProfile(eng, seed, prof),
    storage: emptyStorage,
    locks: rejectingLocks,
  });
  const emptyBoot = await lockedEmptyTab.boot();
  assert.equal(emptyBoot.status, 'lock-unavailable');
  assert.equal(emptyBoot.readOnly, true);
  assert.equal(emptyStorage.getItem(V04_DESIRE_SELF_INTERESTED_KEY), null, 'rejected Web Locks never creates default save');
  assert.equal(emptyStorage.getItem('summoning-prototype-v01'), legacySentinel);

  // 4. S2 active save upgrade replays through coordinator cleanly without overwriting before action
  const s2Storage = createMockStorage({
    [V04_DESIRE_SELF_INTERESTED_KEY]: JSON.stringify(s2Saves.active),
    [V04_DESIRE_SELF_INTERESTED_HOME_KEY]: 'saved',
  });
  const s2Slot = createV03SlotCoordinator({
    saveKey: V04_DESIRE_SELF_INTERESTED_KEY,
    homeKey: V04_DESIRE_SELF_INTERESTED_HOME_KEY,
    profile: 'self-interested',
    engine,
    createRun: (eng, seed, prof) => createV04DesireRunForProfile(eng, seed, prof),
    storage: s2Storage,
    locks,
  });
  const s2Boot = await s2Slot.boot();
  assert.equal(s2Boot.status, 'ok');
  assert.equal(s2Boot.state.version, 'v04-desire-s3');
  assert.equal(s2Boot.homeMode, 'saved');
  const s2Cont = await s2Slot.continueFromHome();
  assert.equal(s2Cont.status, 'ok');
  assert.equal(s2Storage.getItem(V04_DESIRE_SELF_INTERESTED_HOME_KEY), null);
});

test('drawHud synthesizes both v0.3 Stage 4 supplyPoints/non-consumable hints and v0.4 Desire walletBadge/zero-uses hints', () => {
  const texts = [];
  const mockR = {
    rect() {},
    outline() {},
    circle() {},
    ring() {},
    line() {},
    image() {},
    measure: s => String(s ?? '').length * 10,
    text(v) { texts.push(String(v ?? '')); },
  };

  // v0.3 Stage 4 keeps the supply points and clock visible.
  texts.length = 0;
  const cabinetView = {
    isV03: true,
    title: '连关测试',
    supplyPoints: 3,
    parTime: 7,
    timeLimit: 16,
    elapsed: 1,
    time: 15,
    actions: [{ id: 'compare-batch', v03Type: 'use', itemId: 'cabinet-1', instanceId: 'cabinet-1', disabled: false }],
    v03Box: {
      width: 3,
      height: 3,
      usedCells: 2,
      items: [{ id: 'cabinet-1', instanceId: 'cabinet-1', itemId: 'I03', name: '签柜', x: 0, y: 0, width: 2, height: 1, usesLeft: null, maxUses: null }],
    },
  };
  drawHud(mockR, cabinetView, { selectedItem: null });
  assert.ok(texts.includes('补给点 3'));
  assert.ok(texts.includes('基准 7'), 'clock still shows the benchmark');
  assert.ok(!texts.some(t => t.includes('基准 7 时')), 'subheader omits the duplicate benchmark');
  assert.deepEqual(texts.filter(t => t.startsWith('签柜')), ['签柜'], 'unselected cabinet shows only its item label');

  texts.length = 0;
  drawHud(mockR, cabinetView, { selectedItem: 'cabinet-1' });
  assert.ok(texts.includes('签柜 · 可使用'), 'selected non-consumable cabinet shows its available use without charges');

  // v0.4 Desire with walletBadge and 0-uses camera:
  // footer stays blank when nothing selected, and displays name + actual state ONLY when validly selected!
  const v04CameraView = {
    isV03: true,
    isV04: true,
    title: '欲望 · 利己',
    walletBadge: '基准 15 时 · 独立档',
    clockBadge: '基准 15',
    supplyPoints: null,
    parTime: 15,
    timeLimit: 40,
    elapsed: 8,
    time: 32,
    actions: [{ id: 'shoot-ledger', v03Type: 'use', itemId: 'camera-1', instanceId: 'camera-1', disabled: true }],
    v03Box: {
      width: 3,
      height: 3,
      usedCells: 1,
      items: [{ id: 'camera-1', instanceId: 'camera-1', itemId: 'I06', name: '即时相机', x: 0, y: 0, width: 1, height: 1, usesLeft: 0, maxUses: 5 }],
    },
  };
  texts.length = 0;
  drawHud(mockR, v04CameraView, { selectedItem: null });
  assert.ok(texts.includes('独立档'), 'unrelated walletBadge text is preserved');
  assert.ok(!texts.some(t => t.includes('基准 15 时')));
  assert.equal(texts.some(t => t.includes('即时相机已用完')), false, 'v0.4 Desire unselected suitcase footer stays blank');

  texts.length = 0;
  drawHud(mockR, v04CameraView, { selectedItem: 'camera-1' });
  assert.ok(texts.some(t => t.includes('即时相机已用完（0/5）')), 'v0.4 Desire selected zero-uses hint preserved');
});

test('drawV04SettlementModal uses generic "现场步骤" header for custom/saved steps and omits section when empty or missing', () => {
  const renderSettlementTexts = (rawReport, { canReplayScene = true } = {}) => {
    const texts = [];
    const mockR = {
      rect() {},
      outline() {},
      circle() {},
      ring() {},
      line() {},
      image() {},
      measure: s => String(s ?? '').length * 10,
      text(v) { texts.push(String(v ?? '')); },
    };
    const mockHit = () => {};
    const vm = adaptV04DesireView({
      contractVersion: '0.4',
      revision: 3,
      caseId: 'synthetic-scale',
      profile: 'self-interested',
      title: '复秤校验',
      phase: 'complete',
      position: 'scale-room',
      region: { id: 'r', nodes: [{ id: 'scale-room', label: '复秤室', x: 0.3, y: 0.4, visited: true }], edges: [] },
      hotspots: [],
      elapsed: 2,
      parTime: 10,
      timeLimit: 30,
      box: { width: 3, height: 3, items: [] },
      evidence: [],
      identity: { confirmed: true, verifiedSources: [] },
      actions: [],
      report: rawReport,
    });
    drawV04SettlementModal(mockR, vm, SCENE, {}, mockHit, { canReplayScene });
    return { texts, joined: texts.join('\n') };
  };

  const baseReport = {
    caseId: 'synthetic-scale',
    profile: 'self-interested',
    endingId: 'clear-table',
    outcome: { speaker: '当班复秤员', quote: '清点已毕。', result: '案台清点完成。' },
    breakdown: {
      policy: 'v04-base-time',
      configId: 's4-synth',
      solution: '清点案台',
      baseTier: 'other',
      baseScore: 70,
      elapsed: 2,
      parTime: 10,
      timeAdjustment: 16,
      total: 86,
    },
  };

  // 1. Custom steps -> generic "现场步骤" header, ZERO Desire-specific copy!
  const custom = renderSettlementTexts({ ...baseReport, handoverSteps: ['校准零点', '记录偏差'] });
  assert.ok(custom.texts.includes('现场步骤'), 'uses generic 现场步骤 header');
  assert.ok(custom.texts.includes('1. 校准零点'));
  assert.ok(custom.texts.includes('2. 记录偏差'));
  assert.ok(custom.texts.includes('重看现场'), 'uses generic 重看现场 replay button label');
  for (const forbidden of ['公秤当场见证交割顺序', '原契由本人持至', '收足现银', '不做小游戏', '重看交割现场']) {
    assert.equal(custom.joined.includes(forbidden), false, `custom report MUST NOT draw "${forbidden}"`);
  }

  // 2. Saved Desire 5-step report retains its own 5 steps verbatim under generic "现场步骤"
  const desireSteps = ['勇者展开原契', '公秤员读约款', '现银一两上秤', '勇者先收银再交契', '自愿送返'];
  const savedDesire = renderSettlementTexts({ ...baseReport, handoverSteps: desireSteps });
  assert.ok(savedDesire.texts.includes('现场步骤'));
  desireSteps.forEach((step, idx) => {
    assert.ok(savedDesire.texts.includes(`${idx + 1}. ${step}`), `preserves saved step ${step}`);
  });
  assert.equal(savedDesire.joined.includes('公秤当场见证交割顺序'), false);

  // 3. Empty [] and omitted handoverSteps draw NO step ribbon or header at all
  const emptySteps = renderSettlementTexts({ ...baseReport, handoverSteps: [] });
  assert.equal(emptySteps.texts.includes('现场步骤'), false);
  assert.equal(emptySteps.joined.includes('公秤当场见证交割顺序'), false);

  const missingSteps = renderSettlementTexts({ ...baseReport });
  assert.equal(missingSteps.texts.includes('现场步骤'), false);
  assert.equal(missingSteps.joined.includes('公秤当场见证交割顺序'), false);
});

test('four-case settlement, bureau and archived reports show only final scores, time and actual proceeds', () => {
  const start = createV04CampaignRun(1216);
  const reports = [74, 68, 92, 80].map((total, caseIndex) => ({
    caseIndex, endingLabel: '处理方式' + caseIndex, outcome:{result:'已完成交接'},
    notes:['交接记录'], localConsequences:{relation:2, exposure:1},
    breakdown:{solution:'交接', baseTier:'other', baseScore:70, parTime:14,
      elapsed:22 + caseIndex, timeAdjustment:-16, cleverBonus:20, total},
  }));
  const original = structuredClone(reports);
  const texts = [];
  const r = { rect() {}, outline() {}, line() {}, circle() {}, text(value) { texts.push(value); } };
  const check = vm => {
    assert.doesNotMatch(JSON.stringify([vm.currentReport, vm.settlement, vm.reports]),
      /breakdown|baseTier|baseScore|parTime|timeAdjustment|cleverBonus|localConsequences|基准/);
    assert.doesNotMatch(texts.join(' '), /基准|起评分|耗时调整|加分|评分明细|当地关系|引人注目|耗时 \d+\//);
    texts.length = 0;
  };

  const first = adaptV04CampaignView(v04CampaignView({
    ...start, status:'awaitingTransition', reports:reports.slice(0, 1),
    local:{...start.local, phase:'complete', elapsed:22, report:reports[0]},
  }));
  assert.equal(first.totalCaseCount, 4);
  assert.deepEqual(first.settlement.transitionOptions.map(o => o.mode), ['direct', 'resupply']);
  drawV04SettlementModal(r, first, SCENE);
  assert.ok(texts.includes('处理方式0') && texts.includes('74'));
  assert.ok(texts.includes('已完成交接') && texts.includes('附注：交接记录'));
  assert.ok(texts.includes('实际耗时：22 / 预算 28 时'));
  assert.equal(first.scoreTotal, 74);
  check(first);

  for (const status of ['resupply', 'finished']) {
    const count = status === 'finished' ? 4 : 2;
    const vm = adaptV04CampaignView(v04CampaignView({
      ...start, status, caseIndex:count - 1, reports:reports.slice(0, count), supplyPoints:7,
    }));
    drawV04CampaignHubModal(r, vm, SCENE);
    assert.ok(texts.includes('案卷总分 ' + (count === 4 ? 314 : 142)));
    assert.match(texts.join(' '), /补给点余额 7 点/);
    for (const {caseIndex, endingLabel, breakdown} of reports.slice(0, count)) {
      assert.ok(texts.includes(breakdown.total + ' 分'));
      assert.ok(texts.some(t => t.includes(endingLabel + ' · 耗时 ' + breakdown.elapsed + ' 时')));
      drawV03ReportsLedgerModal(r, vm, {caseIdx:caseIndex}, SCENE);
      assert.ok(texts.includes('总分 ' + breakdown.total));
      assert.ok(texts.includes('实际耗时 ' + breakdown.elapsed + ' 时'));
    }
    check(vm);
  }
  assert.deepEqual(reports, original);
});

test('v3 Desire confrontation fixtures & live firstRoute: agreed 2-tael has no exchange/return, exchanged has no report with field hero return hotspot, and report appears only after manual return', async () => {
  const { ok, engine } = await loadV04DesireEngine();
  assert.equal(ok, true);

  const makeMockCanvas = () => {
    const texts = [];
    const hits = [];
    const r = {
      rect() {},
      outline() {},
      circle() {},
      ring() {},
      line() {},
      image() {},
      measure: s => String(s ?? '').length * 10,
      text(v) { texts.push(String(v ?? '')); },
    };
    return { r, hit: h => hits.push(h), texts, hits };
  };

  assert.equal(confrontationFixtures.version, 1);
  assert.equal(confrontationFixtures.samples.length, 3);
  const byId = new Map(confrontationFixtures.samples.map(s => [s.id, s]));

  // 1. ledger-open: unopened confrontation, both lane prompts present, no report
  const ledgerSample = byId.get('ledger-open');
  const vmLedger = adaptV04DesireView(ledgerSample.view);
  assert.equal(vmLedger.phase, 'explore');
  assert.equal(vmLedger.currentReport, null);
  assert.equal(vmLedger.settlement, null);
  assert.equal(vmLedger.confrontation?.phase, 'unopened');
  assert.equal(vmLedger.confrontation?.offer, null);
  assert.equal(vmLedger.confrontation?.exchange, null);
  assert.equal(vmLedger.confrontation?.returnGate, null);
  assert.equal(vmLedger.confrontation?.canReturn, false);
  assert.equal(v04ConfrontationCardLayout(vmLedger.confrontation), null);
  assert.equal(vmLedger.investigation?.board?.lanes?.length, 2);
  for (const lane of vmLedger.investigation.board.lanes) {
    assert.ok(lane.prompt?.question && lane.prompt?.hint, `ledger-open lane ${lane.id} preserves prompt`);
  }

  // 2. price-agreed: agreed 2-tael has NO exchange, NO returnGate, NO return-hero action, NO report
  const agreedSample = byId.get('price-agreed');
  const vmAgreed = adaptV04DesireView(agreedSample.view);
  assert.equal(vmAgreed.phase, 'explore');
  assert.equal(vmAgreed.currentReport, null);
  assert.equal(vmAgreed.settlement, null);
  assert.equal(vmAgreed.confrontation?.phase, 'agreed');
  assert.equal(vmAgreed.confrontation?.offer?.id, 'settle-two');
  assert.equal(vmAgreed.confrontation?.offer?.amount, 2);
  assert.equal(vmAgreed.confrontation?.offer?.unit, '两');
  assert.equal(vmAgreed.confrontation?.exchange, null);
  assert.equal(vmAgreed.confrontation?.returnGate, null);
  assert.equal(vmAgreed.confrontation?.hasExchange, false);
  assert.equal(vmAgreed.confrontation?.canReturn, false);
  assert.equal(vmAgreed.confrontation?.exchangePending, true);
  assert.equal(vmAgreed.confrontation?.silverAndContractPending, true);
  assert.equal(vmAgreed.actions.some(a => a.id === 'settle-two' && !a.disabled && a.requiresConfirmation), true);
  assert.equal(vmAgreed.actions.find(a => a.id === 'return-hero'), undefined);
  assert.equal(vmAgreed.actions.find(a => a.id === 'settle-one'), undefined);

  const agreedSpots = hotspots(SAFE_SCENE, vmAgreed, null);
  const agreedScale = agreedSpots.find(s => s.id === 'scale');
  assert.ok(agreedScale && agreedScale.actions.some(a => a.id === 'settle-two' && !a.disabled));
  assert.equal(agreedSpots.some(s => s.id === 'hero'), false, 'the hero has no clickable actions before exchange');
  const agreedHero = renderedSceneObjects(SAFE_SCENE, vmAgreed, null).find(s => s.id === 'hero');
  assert.equal(agreedHero.label, '勇者');
  assert.equal(agreedHero.rendered, true);
  assert.equal(agreedHero.chip, null);
  assert.deepEqual(agreedHero.actions, []);
  assert.equal(agreedSpots.some(s => s.actions.some(a => a.id === 'return-hero')), false);

  const agreedCardRec = makeMockCanvas();
  const agreedCardLayout = drawV04ConfrontationCard(agreedCardRec.r, vmAgreed.confrontation, {}, agreedCardRec.hit);
  assert.ok(agreedCardLayout && inside(agreedCardLayout.rect, SCENE));
  assert.equal(agreedCardLayout.replayExchangeBtn, null);
  assert.deepEqual(agreedCardRec.hits, [], 'agreed status card registers no return/replay bypass hit');
  const agreedCardText = agreedCardRec.texts.join('\n');
  assert.ok(agreedCardText.includes('已议定'));
  assert.ok(agreedCardText.includes('尚未交割 · 不可送还'));
  assert.ok(agreedCardText.includes('尚未当面交割'));
  assert.ok(agreedCardText.includes('二两现银赎契'));
  assert.ok(agreedCardText.includes('2两'));
  for (const spot of agreedSpots) {
    for (const rc of spot.hitRects) {
      assert.equal(overlaps(agreedCardLayout.rect, rc), false, `agreed card avoids hotspot ${spot.id}`);
    }
  }

  // 3. exchange-pending-return: exchanged has NO report yet; field hero character hotspot exposes enabled 0-cost return-hero
  const exchangedSample = byId.get('exchange-pending-return');
  const vmExchanged = adaptV04DesireView(exchangedSample.view);
  assert.equal(vmExchanged.phase, 'explore');
  assert.equal(vmExchanged.currentReport, null);
  assert.equal(vmExchanged.settlement, null);
  assert.equal(vmExchanged.confrontation?.phase, 'exchanged');
  assert.equal(vmExchanged.confrontation?.hasExchange, true);
  assert.equal(vmExchanged.confrontation?.exchange?.amount, 2);
  assert.equal(vmExchanged.confrontation?.exchange?.consent, true);
  assert.equal(vmExchanged.confrontation?.exchange?.revision, 22);
  assert.equal(vmExchanged.confrontation?.exchange?.steps?.length, 5);
  assert.equal(vmExchanged.confrontation?.returnGate?.enabled, true);
  assert.equal(vmExchanged.confrontation?.returnGate?.cost, 0);
  assert.equal(vmExchanged.confrontation?.returnGate?.targetId, 'hero');
  assert.equal(vmExchanged.confrontation?.returnGate?.actionId, 'return-hero');
  assert.equal(vmExchanged.confrontation?.canReturn, true);
  assert.deepEqual(vmExchanged.actions.map(a => a.id), ['return-hero']);
  const returnAct = vmExchanged.actions[0];
  assert.equal(returnAct.v03Type, 'interact');
  assert.equal(returnAct.entry, 'hotspot');
  assert.equal(returnAct.target, 'hero');
  assert.equal(returnAct.cost, 0);
  assert.equal(returnAct.disabled, false);
  assert.equal(returnAct.requiresConfirmation, true);
  assert.deepEqual(returnAct.v03Args, { targetId: 'hero' });

  const exchangedSpots = hotspots(SAFE_SCENE, vmExchanged, null);
  assert.equal(exchangedSpots.length, 1);
  const returnHeroSpot = exchangedSpots[0];
  assert.equal(returnHeroSpot.id, 'hero');
  assert.equal(returnHeroSpot.label, '勇者');
  assert.equal(returnHeroSpot.dialogue, true);
  assert.equal(returnHeroSpot.chip?.label, '勇者 · 可送还');
  assert.deepEqual(returnHeroSpot.actions.map(a => a.id), ['return-hero']);
  assert.equal(returnHeroSpot.actions[0].disabled, false);
  assert.equal(returnHeroSpot.actions[0].cost, 0);
  assert.equal(returnHeroSpot.actions[0].entry, 'hotspot');
  for (const rc of returnHeroSpot.hitRects) {
    assert.ok(inside(rc, SAFE_SCENE), 'pending-return hero hotspot inside SAFE_SCENE');
  }

  const exchangedCardRec = makeMockCanvas();
  const exchangedCardLayout = drawV04ConfrontationCard(
    exchangedCardRec.r,
    vmExchanged.confrontation,
    {},
    exchangedCardRec.hit,
    { canReplayExchange: true }
  );
  assert.ok(exchangedCardLayout && inside(exchangedCardLayout.rect, SCENE));
  assert.ok(exchangedCardLayout.replayExchangeBtn);
  assert.deepEqual(exchangedCardRec.hits.map(h => h.id), ['v04:confrontation-replay-exchange']);
  assert.equal(exchangedCardRec.hits[0].revision, 22);
  const exchangedCardText = exchangedCardRec.texts.join('\n');
  assert.ok(exchangedCardText.includes('可送还'));
  assert.ok(exchangedCardText.includes('交割已完成 · 可送还'));
  assert.ok(exchangedCardText.includes(`「${returnHeroSpot.label}」`));
  assert.ok(returnAct.label && exchangedCardText.includes(`「${returnAct.label}」`));
  assert.ok(exchangedCardText.includes('（零耗时）'));
  assert.ok(exchangedCardText.includes('重看交割'));
  for (const rc of returnHeroSpot.hitRects) {
    assert.equal(overlaps(exchangedCardLayout.rect, rc), false, 'exchanged status card avoids hero hotspot');
  }

  const exchangeNotice = synthesizeV04Notice(
    vmAgreed,
    exchangedSample.view,
    vmAgreed.actions.find(a => a.id === 'settle-two')
  );
  assert.ok(exchangeNotice.includes('已当面完成交割（2两）'));
  assert.ok(exchangeNotice.includes(returnHeroSpot.label) && exchangeNotice.includes('送还'));

  // 4. Live v3 firstRoute progression: report appears ONLY after manual field return-hero
  const { state: doneState, steps } = playConfrontationRoute(firstRoute);
  const offerStep = steps.find(s => s.command.actionId === 'hear-offer');
  const vmOffer = adaptV04DesireView(offerStep.view);
  assert.equal(vmOffer.phase, 'explore');
  assert.equal(vmOffer.currentReport, null);
  assert.equal(vmOffer.settlement, null);
  assert.equal(vmOffer.confrontation?.phase, 'offered');
  assert.equal(vmOffer.confrontation?.offer?.amount, 1);
  assert.equal(vmOffer.confrontation?.exchange, null);
  assert.equal(vmOffer.confrontation?.returnGate, null);
  assert.equal(vmOffer.actions.find(a => a.id === 'settle-two'), undefined);
  assert.equal(vmOffer.actions.find(a => a.id === 'return-hero'), undefined);

  const agreedStep = steps.find(s => s.command.actionId === 'agree-price');
  const vmLiveAgreed = adaptV04DesireView(agreedStep.view);
  assert.equal(vmLiveAgreed.phase, 'explore');
  assert.equal(vmLiveAgreed.currentReport, null);
  assert.equal(vmLiveAgreed.settlement, null);
  assert.equal(vmLiveAgreed.confrontation?.phase, 'agreed');
  assert.equal(vmLiveAgreed.confrontation?.offer?.amount, 2);
  assert.equal(vmLiveAgreed.confrontation?.exchange, null);
  assert.equal(vmLiveAgreed.confrontation?.returnGate, null);
  assert.equal(vmLiveAgreed.actions.find(a => a.id === 'return-hero'), undefined);

  const exchangedStep = steps.at(-2);
  assert.equal(exchangedStep.command.actionId, 'settle-two');
  const vmLiveExchanged = adaptV04DesireView(exchangedStep.view);
  assert.equal(vmLiveExchanged.phase, 'explore');
  assert.equal(vmLiveExchanged.currentReport, null);
  assert.equal(vmLiveExchanged.settlement, null);
  assert.equal(vmLiveExchanged.confrontation?.phase, 'exchanged');
  assert.equal(vmLiveExchanged.confrontation?.canReturn, true);
  assert.deepEqual(hotspots(SAFE_SCENE, vmLiveExchanged, null).map(s => s.id), ['hero']);

  const returnedStep = steps.at(-1);
  assert.equal(returnedStep.command.actionId, 'return-hero');
  assert.equal(returnedStep.state.elapsed, exchangedStep.state.elapsed, 'manual return consumes 0 time');
  const vmDone = adaptV04DesireView(returnedStep.view);
  assert.equal(vmDone.phase, 'complete');
  assert.ok(vmDone.currentReport, 'report exists only after manual return-hero');
  assert.ok(vmDone.settlement, 'settlement model exists only after manual return-hero');
  assert.equal(vmDone.confrontation?.phase, 'returned');
  assert.equal(vmDone.confrontation?.canReturn, false);
  assert.equal(vmDone.confrontation?.visibleInScene, false);
  assert.equal(v04ConfrontationCardLayout(vmDone.confrontation), null);
  assert.deepEqual(vmDone.actions, []);
  assert.deepEqual(hotspots(SAFE_SCENE, vmDone, null), []);
  assert.equal(vmDone.settlement.handoverSteps.length, 6);
  assert.ok(vmDone.settlement.handoverSteps.at(-1).label.includes('当面送还'));
  assert.equal(returnedStep.view.report.breakdown.baseScore, 90);
  assert.equal(returnedStep.view.report.breakdown.timeAdjustment, -14);
  assert.equal(vmDone.settlement.scoreColumns.find(c => c.id === 'totalScore').valueText, '76');

  // Exchange & return scenes remain independently reviewable by revision; settlement modal exposes both replay buttons
  assert.equal(engine.v04Review(doneState, exchangedStep.state.revision)?.actionId, 'settle-two');
  assert.equal(engine.v04Review(doneState, doneState.revision)?.actionId, 'return-hero');
  const doneLayout = v04SettlementLayout(SCENE, {
    handoverSteps: vmDone.settlement.handoverSteps,
    notes: vmDone.settlement.notes,
    canReplayExchange: true,
    canReplayScene: true,
  });
  assert.ok(doneLayout.replayExchangeBtn && inside(doneLayout.replayExchangeBtn, doneLayout.panel));
  assert.ok(doneLayout.replaySceneBtn && inside(doneLayout.replaySceneBtn, doneLayout.panel));
  assert.equal(overlaps(doneLayout.replayExchangeBtn, doneLayout.replaySceneBtn), false);
  assert.equal(overlaps(doneLayout.replaySceneBtn, doneLayout.restartBtn), false);
  const doneModalRec = makeMockCanvas();
  drawV04SettlementModal(doneModalRec.r, vmDone, SCENE, {}, doneModalRec.hit, {
    canReplayExchange: true,
    canReplayScene: true,
  });
  assert.equal(doneModalRec.hits.some(h => h.id === 'v04:settlement-replay-exchange'), true);
  assert.equal(doneModalRec.hits.some(h => h.id === 'v04:settlement-replay'), true);
  assert.ok(doneModalRec.texts.includes('重看交割'));
  assert.ok(doneModalRec.texts.includes('重看送还'));

  // 5. Live v3 migration of S2 active lodging save maps lodging -> market cleanly
  const migratedS2 = engine.loadV03Save(JSON.stringify(s2Saves.active), 'self-interested');
  assert.ok(migratedS2);
  assert.equal(migratedS2.position, 'market');
  assert.equal(migratedS2.elapsed, s2Saves.active.elapsed);
  assert.equal(migratedS2.revision, s2Saves.active.revision);
  assert.equal(migratedS2.confirmed, true);
  const vmMigratedS2 = adaptV04DesireView(engine.v03View(migratedS2));
  assert.equal(vmMigratedS2.position, 'market');
  assert.equal(vmMigratedS2.confrontation?.phase, 'unopened');

  // 6. Generic confrontation card negative case (unfamiliar object: key return) MUST NOT leak silver/contract copy
  const keyAgreedView = {
    contractVersion: '0.4',
    revision: 8,
    caseId: 'synthetic-key-return',
    profile: 'self-interested',
    title: '失匙案',
    phase: 'explore',
    position: 'vault',
    region: { id: 'vault-map', nodes: [{ id: 'vault', label: '库房门厅', x: 0.4, y: 0.5, visited: true }], edges: [] },
    hotspots: [
      { id: 'desk', label: '交接桌', kind: 'ledger', u: 0.45, v: 0.6, mode: 'visible', actions: ['handover-key'] },
      { id: 'keeper', label: '库房看守', kind: 'person', u: 0.65, v: 0.6, mode: 'visible', actions: [] },
    ],
    elapsed: 3,
    parTime: 10,
    timeLimit: 30,
    box: { width: 3, height: 3, items: [] },
    evidence: [],
    identity: { confirmed: true, verifiedSources: ['roster'] },
    actions: [
      { id: 'handover-key', type: 'interact', target: 'desk', label: '当面归还铜钥匙', cost: 1, enabled: true, requiresConfirmation: true, args: {} },
    ],
    confrontation: {
      version: 1,
      phase: 'agreed',
      dispute: { id: 'key-dispute', label: '铜钥匙归还' },
      offer: { id: 'handover-key', label: '退还铜钥匙', detail: '双方当面清点齿纹后归还', amount: 1, unit: '把' },
      exchange: null,
      returnGate: null,
    },
    report: null,
  };
  const vmKeyAgreed = adaptV04DesireView(keyAgreedView);
  assert.equal(vmKeyAgreed.confrontation?.canReturn, false);
  assert.equal(vmKeyAgreed.confrontation?.exchangePending, true);
  const keyAgreedRec = makeMockCanvas();
  drawV04ConfrontationCard(keyAgreedRec.r, vmKeyAgreed.confrontation, {}, keyAgreedRec.hit);
  const keyAgreedText = keyAgreedRec.texts.join('\n');
  assert.ok(keyAgreedText.includes('已议定'));
  assert.ok(keyAgreedText.includes('尚未交割 · 不可送还'));
  assert.ok(keyAgreedText.includes('退还铜钥匙（1把）'));
  for (const forbidden of ['银契', '现银', '赎契', '勇者']) {
    assert.equal(keyAgreedText.includes(forbidden), false, `generic agreed card MUST NOT leak "${forbidden}"`);
  }

  const keyExchangedView = {
    ...keyAgreedView,
    revision: 9,
    hotspots: [
      { id: 'keeper', label: '库房看守', kind: 'person', u: 0.65, v: 0.6, mode: 'visible', actions: ['return-keeper'] },
    ],
    actions: [
      {
        id: 'return-keeper',
        type: 'interact',
        entry: 'hotspot',
        target: 'keeper',
        label: '当面送还看守',
        cost: 0,
        enabled: true,
        requiresConfirmation: true,
        args: { targetId: 'keeper' },
      },
    ],
    confrontation: {
      version: 1,
      phase: 'exchanged',
      dispute: { id: 'key-dispute', label: '铜钥匙归还' },
      offer: { id: 'handover-key', label: '退还铜钥匙', detail: '双方当面清点齿纹后归还', amount: 1, unit: '把' },
      exchange: {
        offerId: 'handover-key',
        recipientId: 'keeper',
        contractHolderId: 'keeper',
        consent: true,
        elapsed: 4,
        revision: 9,
        amount: 1,
        unit: '把',
        steps: ['核对匙齿', '当面交还铜钥匙'],
      },
      returnGate: {
        targetId: 'keeper',
        position: 'vault',
        actionId: 'return-keeper',
        cost: 0,
        enabled: true,
        disabledReason: null,
      },
    },
  };
  const vmKeyExchanged = adaptV04DesireView(keyExchangedView);
  assert.equal(vmKeyExchanged.confrontation?.canReturn, true);
  const keyExchangedRec = makeMockCanvas();
  drawV04ConfrontationCard(keyExchangedRec.r, vmKeyExchanged.confrontation, {}, keyExchangedRec.hit, {
    canReplayExchange: true,
  });
  const keyExchangedText = keyExchangedRec.texts.join('\n');
  assert.ok(keyExchangedText.includes('交割已完成 · 可送还'));
  assert.ok(keyExchangedText.includes('「库房看守」'));
  assert.ok(keyExchangedText.includes('「当面送还看守」'));
  assert.ok(keyExchangedText.includes('核对匙齿 → 当面交还铜钥匙'));
  assert.ok(keyExchangedText.includes('重看交割'));
  for (const forbidden of ['银契', '现银', '赎契', '勇者']) {
    assert.equal(keyExchangedText.includes(forbidden), false, `generic exchanged card MUST NOT leak "${forbidden}"`);
  }
});
