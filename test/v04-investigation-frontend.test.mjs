import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import investigationFixtures from './fixtures/v04-investigation.json' with { type: 'json' };
import {
  isNarrowViewport,
  NARROW_MIN_HIT_SIZE,
  createNarrowBoardPointerState,
  invalidateNarrowBoardPointer,
  handleNarrowBoardPointerDown,
  handleNarrowBoardPointerMove,
  handleNarrowBoardPointerUp,
  handleNarrowBoardPointerCancel,
  computeScrollYToRevealCard,
  normalizeInvestigationV1,
  normalizeSceneV1,
  extractSceneFromCommitResult,
  createScenePlayer,
  capturePlaybackBackdropSnapshot,
  buildPlaybackBackdropView,
  getSceneBeatSnapshot,
  advanceScenePlayer,
  skipScenePlayer,
  replayScenePlayer,
  findSpeakerAnchor,
  projectSpeakerAnchorToViewport,
  sceneOverlayLayout,
  drawV04SceneOverlay,
  buildInvestigationBoardModel,
  v04BoardLayout,
  v04NarrowBoardLayout,
  drawV04InvestigationBoard,
  v04NarrowSettingsLayout,
  drawV04NarrowSettingsModal,
  SCENE_TAP_GUARD_MS,
} from '../dist/v04-investigation-ui.mjs';
import {
  adaptV04DesireView,
  loadV04DesireEngine,
  createV04DesireRunForProfile,
} from '../dist/v04-route.mjs';
import { buildV03Command } from '../dist/v03-adapter.mjs';
import { SCENE, SAFE_SCENE, drawHud } from '../dist/hud-gl.mjs';
import { drawScene } from '../dist/scene-gl.mjs';
import { v04SettlementLayout, drawV04SettlementModal } from '../dist/v04-ui.mjs';
import { overlayBounds, mainMenuButton } from '../dist/ui-logic.mjs';
import { overlaps, inside } from '../dist/v03-layout.mjs';

function makeRecorder() {
  const texts = [];
  const hits = [];
  const lines = [];
  const rects = [];
  const circles = [];
  const r = {
    rect: (x, y, w, h, color, alpha) => rects.push({ x, y, w, h, color, alpha }),
    outline: () => {},
    circle: (x, y, rad, color, alpha) => circles.push({ x, y, rad, color, alpha }),
    ring: () => {},
    line: (x1, y1, x2, y2, color, thick, alpha) => lines.push({ x1, y1, x2, y2, color, thick, alpha }),
    image: () => true,
    measure: s => String(s ?? '').length * 10,
    text: (v, x, y, opts) => {
      texts.push({ value: String(v ?? ''), x, y, opts });
      return 18;
    },
  };
  const hit = h => hits.push(h);
  return { r, hit, texts, hits, lines, rects, circles };
}

test('all 3 S0 contract fixtures render cleanly with exact read-only board cards, links, leads, and zero premature solving', () => {
  assert.equal(investigationFixtures.version, 1);
  assert.equal(investigationFixtures.samples.length, 3);

  const byId = new Map(investigationFixtures.samples.map(s => [s.id, s]));

  // 1. claim-only: only witch claim + visit-counter lead; zero links, zero ticket/seal/deficit leaks
  {
    const sample = byId.get('claim-only');
    const model = buildInvestigationBoardModel(sample.view.investigation, {
      position: sample.view.position,
      elapsed: sample.view.elapsed,
    });
    assert.ok(model);
    assert.deepEqual(model.lanes.map(l => l.id), ['identity', 'account']);
    assert.equal(model.cards.length, 1);
    assert.equal(model.cards[0].id, 'witch-claim');
    assert.equal(model.cards[0].kind, 'claim');
    assert.equal(model.uniqueSourceCount, 1);
    assert.equal(model.links.length, 0);
    assert.equal(model.leads.length, 1);
    assert.equal(model.leads[0].id, 'visit-counter');

    const rec = makeRecorder();
    const layout = drawV04InvestigationBoard(rec.r, model, SCENE, {}, rec.hit, { laneFilter: 'all' });
    const allText = rec.texts.map(t => t.value).join('\n');
    assert.ok(allText.includes('魔女的说法'));
    assert.ok(allText.includes('去中介所翻她说的那天的账页'));
    assert.ok(!allText.includes('辛七'), 'claim-only must never leak ticket number');
    assert.ok(!allText.includes('印鉴'), 'claim-only must never leak seal status');
    assert.ok(!allText.includes('欠二两') && !allText.includes('短付二两'), 'claim-only must never leak deficit');
    assert.ok(inside(layout.panel, SCENE));
    assert.ok(!overlaps(layout.detailBox, layout.identityBox));
  }

  // 2. ledger-open: witch-claim + ledger-read (3 read-only sections), 1 link, 1 lead (ask-number), NO unredeemable/deficit leak
  {
    const sample = byId.get('ledger-open');
    const model = buildInvestigationBoardModel(sample.view.investigation, {
      position: sample.view.position,
      elapsed: sample.view.elapsed,
    });
    assert.ok(model);
    assert.equal(model.cards.length, 2);
    assert.equal(model.uniqueSourceCount, 2);
    assert.equal(model.links.length, 1);
    assert.equal(model.links[0].label, '她指的是这一页');
    assert.equal(model.leads.length, 1);
    assert.equal(model.leads[0].id, 'ask-number');

    const rec = makeRecorder();
    const layout = drawV04InvestigationBoard(rec.r, model, SCENE, {}, rec.hit, {
      laneFilter: 'all',
      selectedCardId: 'ledger-read',
    });
    assert.equal(layout.linkGeoms.length, 1);
    assert.equal(layout.detailSectionRects.length, 3);
    assert.deepEqual(layout.detailSectionRects.map(s => s.section.label), ['总栏', '现银栏', '兑票栏']);

    const allText = rec.texts.map(t => t.value).join('\n');
    assert.ok(allText.includes('她指的是这一页'));
    assert.ok(allText.includes('把辛七报给柜员'));
    assert.ok(!allText.includes('兑不到') && !allText.includes('不可兑'), 'ledger-open must never leak unredeemable conclusion');
    assert.ok(!allText.includes('欠二两') && !allText.includes('短付二两'), 'ledger-open must never leak deficit');
    assert.ok(rec.lines.length > 0, 'link polyline drawn on WebGL canvas');
  }

  // 3. seal-and-contract: 5 cards across 2 lanes, 4 links (including cross-lane inquiry), 2 leads, ZERO deficit/paid leaks
  {
    const sample = byId.get('seal-and-contract');
    const model = buildInvestigationBoardModel(sample.view.investigation, {
      position: sample.view.position,
      elapsed: sample.view.elapsed,
    });
    assert.ok(model);
    assert.equal(model.cards.length, 5);
    assert.equal(model.uniqueSourceCount, 5);
    assert.equal(model.links.length, 4);
    assert.equal(model.leads.length, 2);

    const rec = makeRecorder();
    const layout = drawV04InvestigationBoard(rec.r, model, SCENE, {}, rec.hit, { laneFilter: 'all' });
    assert.equal(layout.linkGeoms.length, 4);
    assert.ok(layout.linkGeoms.some(lg => lg.crossLane && lg.link.id === 'inquiry'), 'cross-lane inquiry link rendered');

    // Verify zero pairwise overlap across cards in each lane, link label pills, and bottom boxes
    for (const ll of layout.laneLayouts) {
      assert.ok(inside(ll.rect, layout.panel));
      for (let i = 0; i < ll.cardBoxes.length; i++) {
        assert.ok(inside(ll.cardBoxes[i].rect, ll.rect));
        for (const kw of ll.cardBoxes[i].keywordRects) {
          assert.ok(inside(kw.rect, ll.cardBoxes[i].rect));
        }
        for (let j = i + 1; j < ll.cardBoxes.length; j++) {
          assert.ok(!overlaps(ll.cardBoxes[i].rect, ll.cardBoxes[j].rect), `cards ${i} and ${j} do not overlap`);
        }
      }
    }
    for (let i = 0; i < layout.linkGeoms.length; i++) {
      assert.ok(inside(layout.linkGeoms[i].labelRect, layout.panel));
      for (let j = i + 1; j < layout.linkGeoms.length; j++) {
        assert.ok(!overlaps(layout.linkGeoms[i].labelRect, layout.linkGeoms[j].labelRect), `link labels ${i} and ${j} disjoint`);
      }
    }

    const allText = rec.texts.map(t => t.value).join('\n');
    assert.ok(allText.includes('循票号问到去向'));
    assert.ok(allText.includes('同号查本地承兑'));
    assert.ok(allText.includes('同笔约款与列账'));
    assert.ok(allText.includes('请本人同去柜前'));
    assert.ok(allText.includes('对照失踪档案'));
    assert.ok(!allText.includes('欠二两') && !allText.includes('短付二两'), 'seal-and-contract without receipt-verified must NEVER show deficit');
    assert.ok(!allText.includes('已实付') && !allText.includes('合计'), 'seal-and-contract without receipt-verified must NEVER show paid/total');
    assert.equal(layout.identifySubmitBtn, null, 'fixture without public identify action never fabricates a submit button');
  }
});

test('all 3 S0 fixture scenes map to correct presentation styles (portrait-dialogue, thought, mixed) and stay clamped inside canvas', () => {
  const byId = new Map(investigationFixtures.samples.map(s => [s.id, s]));

  // 1. claim-only -> ask-witch: 3 speech beats from witch (left investigator dimmed, right witch lit)
  {
    const sample = byId.get('claim-only');
    const player = createScenePlayer(sample.scene, { nowMs: 1000, typewriter: true });
    assert.ok(player);
    const snap = getSceneBeatSnapshot(player, 1000);
    assert.equal(snap.beatCount, 3);
    assert.equal(snap.presentationStyle, 'portrait-dialogue');
    assert.equal(snap.speakerDimming.left, true, 'investigator dimmed while witch speaks');
    assert.equal(snap.speakerDimming.right, false, 'witch highlighted while speaking');
    const layout = sceneOverlayLayout(SCENE, snap);
    assert.equal(layout.clampedInsideCanvas, true);
    assert.ok(layout.leftPortraitRect && layout.rightPortraitRect);
  }

  // 2. ledger-open -> read-ledger: 3 thought beats from investigator (distinct thought style, thought dots, no right portrait)
  {
    const sample = byId.get('ledger-open');
    const player = createScenePlayer(sample.scene, { nowMs: 1000, typewriter: false });
    const snap = getSceneBeatSnapshot(player, 1000);
    assert.equal(snap.beatCount, 3);
    assert.equal(snap.presentationStyle, 'thought');
    assert.equal(snap.fullyRevealed, true, 'typewriter=false shows full text immediately');
    assert.equal(snap.visibleText, '总栏写着三两。');
    const layout = sceneOverlayLayout(SCENE, snap);
    assert.equal(layout.clampedInsideCanvas, true);
    assert.equal(layout.thoughtDots.length, 3);
    assert.equal(layout.rightPortraitRect, null);
  }

  // 3. seal-and-contract -> show-contract: beat 0 hero speech (portrait-dialogue), beat 1 investigator thought (left lit, right dimmed)
  {
    const sample = byId.get('seal-and-contract');
    let player = createScenePlayer(sample.scene, { nowMs: 1000, typewriter: false });
    const snap0 = getSceneBeatSnapshot(player, 1000);
    assert.equal(snap0.beat.speakerId, 'hero');
    assert.equal(snap0.beat.speakerLabel, '外来者');
    assert.equal(snap0.presentationStyle, 'portrait-dialogue');
    assert.equal(snap0.speakerDimming.left, true);
    assert.equal(snap0.speakerDimming.right, false);

    const step1 = advanceScenePlayer(player, 1300, { typewriter: false });
    assert.equal(step1.status, 'next-beat');
    player = step1.player;
    const snap1 = getSceneBeatSnapshot(player, 1300);
    assert.equal(snap1.beat.mode, 'thought');
    assert.equal(snap1.presentationStyle, 'thought');
    assert.equal(snap1.speakerDimming.left, false, 'investigator highlighted during thought');
    assert.equal(snap1.speakerDimming.right, true, 'hero dimmed during investigator thought');
    const layout1 = sceneOverlayLayout(SCENE, snap1);
    assert.equal(layout1.clampedInsideCanvas, true);
  }
});

test('pixel NPC overhead speech bubbles anchor to NPC sprite, clamp cleanly at all 4 canvas edges, and degrade gracefully when resource/hotspot missing', () => {
  const clerkScene = {
    version: 1,
    revision: 5,
    actionId: 'trace-ticket',
    beats: [
      { mode: 'speech', speakerId: 'clerk', speakerLabel: '柜员', text: '辛七？拿这张票的人问过现银价。' },
      { mode: 'speech', speakerId: 'unknown-guest', speakerLabel: '路人甲', text: '无资源绑定时仍正常显示标签与文本。' },
    ],
    feedback: ['相纸剩余 4/5 张'],
  };
  const player = createScenePlayer(clerkScene, { nowMs: 100, typewriter: false });
  const snap0 = getSceneBeatSnapshot(player, 100);
  assert.equal(snap0.presentationStyle, 'overhead-speech');

  // Extreme corner hotspots must still keep bubble + feedback + controls strictly inside canvas
  const extremeSpots = [
    [{ id: 'clerk', label: '中介所柜员', x: 4, y: 6, w: 60, h: 90 }],
    [{ id: 'clerk', label: '中介所柜员', x: 1370, y: 10, w: 60, h: 90 }],
    [{ id: 'clerk', label: '中介所柜员', x: 8, y: 710, w: 60, h: 90 }],
    [{ id: 'clerk', label: '中介所柜员', x: 1368, y: 710, w: 60, h: 90 }],
    [], // missing hotspot fallback
  ];
  for (const world of extremeSpots) {
    const anchor = findSpeakerAnchor(world, snap0.beat, clerkScene.actionId);
    const layout = sceneOverlayLayout(SCENE, snap0, { anchor });
    assert.equal(layout.clampedInsideCanvas, true, 'bubble and feedback strictly clamped inside canvas');
    assert.ok(layout.feedbackRect && !overlaps(layout.bubbleRect, layout.feedbackRect), 'feedback sits outside character bubble');
    assert.ok(!overlaps(layout.controls.advance, layout.controls.skip));
    assert.ok(!overlaps(layout.controls.skip, layout.controls.replay));
  }

  // Unknown speakerId renders speakerLabel & text cleanly without throwing
  const rec = makeRecorder();
  const nextP = advanceScenePlayer(player, 400, { typewriter: false }).player;
  const drawn = drawV04SceneOverlay(rec.r, nextP, SCENE, {}, rec.hit, 400, { worldHotspots: [], typewriter: false });
  assert.ok(drawn && drawn.layout.clampedInsideCanvas);
  const allText = rec.texts.map(t => t.value).join('\n');
  assert.ok(allText.includes('路人甲'));
  assert.ok(allText.includes('无资源绑定时仍正常显示标签与文本'));
  assert.ok(allText.includes('系统反馈') && allText.includes('相纸剩余 4/5 张'));
  // Backdrop hit blocker registered first to block underlying scene hotspots
  assert.equal(rec.hits[0].id, 'scene-play:backdrop');
  assert.equal(rec.hits[0].w, SCENE.w);
  assert.equal(rec.hits[0].h, SCENE.h);
});

test('typewriter click-completes-line-then-advances, double-click guard blocks rapid taps, skip & zero-cost replay work, and settlement defers until after beats', () => {
  const scene = {
    version: 1,
    revision: 12,
    actionId: 'settle-two',
    beats: [
      { mode: 'speech', speakerId: 'hero', speakerLabel: '外来者', text: '我把契展开了，公秤员你照着读吧。' },
      { mode: 'speech', speakerId: 'weigher', speakerLabel: '公秤员', text: '现银二两，称足了。' },
    ],
    feedback: [],
  };
  let p = createScenePlayer(scene, {
    nowMs: 1000,
    typewriter: true,
    afterSceneDialog: { kind: 'complete' },
  });

  // Initially partial under typewriter
  const s0 = getSceneBeatSnapshot(p, 1020);
  assert.equal(s0.fullyRevealed, false);
  assert.ok(s0.visibleCount < s0.totalChars);

  // Double-click within guard window is ignored
  const guarded = advanceScenePlayer(p, 1000 + SCENE_TAP_GUARD_MS - 10, { typewriter: true });
  assert.equal(guarded.status, 'ignored-guard');
  assert.equal(guarded.player.beatIndex, 0);
  assert.equal(guarded.player.revealed, false);

  // First valid click completes current line without skipping to beat 1
  const c1 = advanceScenePlayer(p, 1200, { typewriter: true });
  assert.equal(c1.status, 'completed-line');
  p = c1.player;
  assert.equal(p.beatIndex, 0);
  assert.equal(getSceneBeatSnapshot(p, 1200).fullyRevealed, true);

  // Immediate double-click right after line completion is guarded
  const guarded2 = advanceScenePlayer(p, 1250, { typewriter: true });
  assert.equal(guarded2.status, 'ignored-guard');
  assert.equal(guarded2.player.beatIndex, 0);

  // Next valid click advances to beat 1
  const c2 = advanceScenePlayer(p, 1400, { typewriter: true });
  assert.equal(c2.status, 'next-beat');
  p = c2.player;
  assert.equal(p.beatIndex, 1);

  // Replay resets cleanly to beat 0 at zero cost
  const rep = replayScenePlayer(p, 1600, { typewriter: true });
  assert.equal(rep.beatIndex, 0);
  assert.equal(rep.revealed, false);

  // Skip jumps directly to afterSceneDialog ({ kind: 'complete' })
  const sk = skipScenePlayer(rep, 1800);
  assert.equal(sk.status, 'skipped');
  assert.deepEqual(sk.nextDialog, { kind: 'complete' });

  // Advancing all beats finishes into afterSceneDialog ({ kind: 'complete' })
  p = createScenePlayer(scene, { nowMs: 2000, typewriter: false, afterSceneDialog: { kind: 'complete' } });
  const a1 = advanceScenePlayer(p, 2200, { typewriter: false });
  assert.equal(a1.status, 'next-beat');
  const a2 = advanceScenePlayer(a1.player, 2400, { typewriter: false });
  assert.equal(a2.status, 'finished');
  assert.deepEqual(a2.nextDialog, { kind: 'complete' });
});

test('extractSceneFromCommitResult enforces commit ok, revision/action match, failed precedence, and zero hotspot inference', () => {
  const validScene = {
    version: 1,
    revision: 3,
    actionId: 'ask-witch',
    beats: [{ mode: 'speech', speakerId: 'witch', speakerLabel: '魔女', text: '账上三两都结清了。' }],
    feedback: [],
  };

  assert.ok(
    extractSceneFromCommitResult(
      { status: 'ok', rawView: { revision: 3, phase: 'explore' }, dispatchResult: { scene: validScene } },
      'ask-witch'
    )
  );
  // Missing scene (e.g. camera on hero or ordinary feedback without v1 scene) -> null (NEVER infer from hotspot!)
  assert.equal(
    extractSceneFromCommitResult(
      { status: 'ok', rawView: { revision: 3, phase: 'explore' }, dispatchResult: {} },
      'shoot-contract'
    ),
    null
  );
  // Failed / time-exhausted ALWAYS takes precedence over success beats
  assert.equal(
    extractSceneFromCommitResult(
      { status: 'ok', rawView: { revision: 3, phase: 'failed' }, dispatchResult: { scene: validScene } },
      'ask-witch'
    ),
    null
  );
  // Mismatched revision or actionId rejected
  assert.equal(
    extractSceneFromCommitResult(
      { status: 'ok', rawView: { revision: 4, phase: 'explore' }, dispatchResult: { scene: validScene } },
      'ask-witch'
    ),
    null
  );
  assert.equal(
    extractSceneFromCommitResult(
      { status: 'ok', rawView: { revision: 3, phase: 'explore' }, dispatchResult: { scene: validScene } },
      'read-ledger'
    ),
    null
  );
  // Non-ok statuses (rejected, conflict, write-failed, lock-unavailable) never play
  for (const st of ['rejected', 'conflict-recovered', 'write-failed', 'lock-unavailable']) {
    assert.equal(
      extractSceneFromCommitResult(
        { status: st, rawView: { revision: 3, phase: 'explore' }, dispatchResult: { scene: validScene } },
        'ask-witch'
      ),
      null
    );
  }
  // Independent version detection for investigation and scene
  assert.equal(normalizeInvestigationV1({ version: 2, board: { lanes: [], cards: [] } }), null);
  assert.equal(normalizeSceneV1({ ...validScene, version: 2 }), null);
});

test('same-source stackId collapsing/expanding, derivedFrom original jump, and real public identify action binding', () => {
  const synthInvestigation = {
    version: 1,
    board: {
      lanes: [
        { id: 'identity', label: '身份核实' },
        { id: 'account', label: '旧账与交割' },
      ],
      cards: [
        {
          id: 'archive-match',
          lane: 'identity',
          kind: 'fact',
          title: '当面辨貌',
          summary: '面貌和左耳旧缺口与失踪档案照相符。',
          source: 'missing-archive',
          sourceLabel: '失踪档案',
          keywords: ['辨貌', '身份'],
          stackId: 'missing-archive',
          derivedFrom: null,
          sections: [],
        },
        {
          id: 'wrist-tag',
          lane: 'identity',
          kind: 'fact',
          title: '腕上的诊签',
          summary: '本人腕签记着初六、乙九、左臂灼伤。',
          source: 'clinic-rescue',
          sourceLabel: '医棚施救',
          keywords: ['乙九', '腕签'],
          stackId: 'clinic-rescue',
          derivedFrom: null,
          sections: [],
        },
        {
          id: 'clinic-match',
          lane: 'identity',
          kind: 'fact',
          title: '医棚核合记录',
          summary: '两联日期、编号与伤处相符。',
          source: 'clinic-rescue',
          sourceLabel: '医棚施救',
          keywords: ['乙九', '身份'],
          stackId: 'clinic-rescue',
          derivedFrom: null,
          sections: [],
        },
        {
          id: 'ledger-read',
          lane: 'account',
          kind: 'fact',
          title: '柜上的付款账页',
          summary: '总栏三两。现银栏一两旁有手印，兑票栏二两，票号辛七。',
          source: 'payment-ledger',
          sourceLabel: '中介所付款账页',
          keywords: ['付款账页', '手印', '辛七'],
          stackId: 'payment-ledger',
          derivedFrom: null,
          sections: [],
        },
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
        {
          id: 'ledger-copy',
          from: { cardId: 'ledger-read', keyword: '手印' },
          to: { cardId: 'photo-ledger', keyword: '手印' },
          label: '同一账页留影',
        },
      ],
      leads: [],
    },
  };

  // Locked identify action -> disabled button + verbatim disabledReason
  const lockedModel = buildInvestigationBoardModel(synthInvestigation, {
    v03Identity: { confirmed: false, verifiedSources: ['missing-archive'] },
    actions: [
      {
        id: 'confirm-identity',
        v03Type: 'identify',
        label: '向本人确认身份',
        cost: 1,
        disabled: true,
        disabledReason: '须齐两处独立来源后再向本人确认。',
        v03Args: { suspectId: 'hero' },
      },
    ],
  });
  assert.equal(lockedModel.cards.length, 5);
  assert.equal(lockedModel.uniqueSourceCount, 3, 'same-source cards deduplicate to 3 unique sources');

  // Collapsed stack shows 1 card box for payment-ledger stack; expanded shows 2
  const collapsed = v04BoardLayout(SCENE, lockedModel, { expandedStacks: [] });
  const accLaneCollapsed = collapsed.laneLayouts.find(l => l.lane.id === 'account');
  assert.equal(accLaneCollapsed.cardBoxes.length, 1);
  assert.equal(accLaneCollapsed.cardBoxes[0].entry.isStackCollapsed, true);

  const expanded = v04BoardLayout(SCENE, lockedModel, {
    expandedStacks: ['account:payment-ledger'],
    selectedCardId: 'photo-ledger',
  });
  const accLaneExpanded = expanded.laneLayouts.find(l => l.lane.id === 'account');
  assert.equal(accLaneExpanded.cardBoxes.length, 2);
  assert.ok(expanded.derivedJumpBtn && expanded.origCard?.id === 'ledger-read', 'photo card provides derivedFrom jump to original card');

  const recLocked = makeRecorder();
  drawV04InvestigationBoard(recLocked.r, lockedModel, SCENE, {}, recLocked.hit, {
    expandedStacks: [],
    selectedIdentifyId: 'confirm-identity',
  });
  assert.equal(
    recLocked.hits.some(h => h.id === 'board:id-select:confirm-identity'),
    true,
    'target selector is shown locally in Clue Board'
  );
  assert.equal(
    recLocked.hits.some(h => h.id === 'board:id-submit:confirm-identity'),
    false,
    'disabled identify action registers no clickable hit even after selecting target'
  );
  assert.ok(recLocked.texts.some(t => t.value.includes('须齐两处独立来源')));

  // Enabled identify action -> requires local target selection first, then registers clickable submit hit
  const enabledModel = buildInvestigationBoardModel(synthInvestigation, {
    v03Identity: { confirmed: false, verifiedSources: ['missing-archive', 'clinic-rescue'] },
    hotspots: [{ id: 'hero', label: '外来者', actions: ['confirm-identity'] }],
    actions: [
      {
        id: 'confirm-identity',
        v03Type: 'identify',
        target: 'hero',
        label: '向本人确认身份',
        cost: 1,
        disabled: false,
        disabledReason: null,
        v03Args: { suspectId: 'hero', evidenceIds: ['archive-match', 'clinic-match'] },
      },
    ],
  });
  const recUnselected = makeRecorder();
  drawV04InvestigationBoard(recUnselected.r, enabledModel, SCENE, {}, recUnselected.hit, {});
  assert.equal(
    recUnselected.hits.some(h => h.id === 'board:id-select:confirm-identity'),
    true,
    'enabled identify action exposes target selector button before submit'
  );
  assert.equal(
    recUnselected.hits.some(h => h.id === 'board:id-submit:confirm-identity'),
    false,
    'submit button remains gated until user selects the person in the Clue Board'
  );

  const recEnabled = makeRecorder();
  drawV04InvestigationBoard(recEnabled.r, enabledModel, SCENE, {}, recEnabled.hit, {
    selectedIdentifyId: 'confirm-identity',
  });
  assert.equal(
    recEnabled.hits.some(h => h.id === 'board:id-submit:confirm-identity'),
    true,
    'enabled public identify action is clickable from Clue Board after selecting target'
  );
});

test('settings typewriter button geometry, HUD journal label fallback, and real dist/v04-desire.mjs compatibility', async () => {
  // Settings typewriter button fits cleanly without overlapping reduced-motion or back
  const settingsPanel = overlayBounds('settings');
  const motionBtn = mainMenuButton('settings', 'reduced-motion');
  const typeBtn = mainMenuButton('settings', 'typewriter');
  const backBtn = mainMenuButton('settings', 'back');
  assert.ok(typeBtn && inside(typeBtn, settingsPanel));
  assert.ok(!overlaps(typeBtn, motionBtn));
  assert.ok(!overlaps(typeBtn, backBtn));

  // HUD journal button label adapts cleanly based on investigation.version === 1
  const recOld = makeRecorder();
  drawHud(recOld.r, { isV03: true, isV04: true, title: '旧案', investigation: null }, {}, recOld.hit);
  assert.equal(recOld.hits.find(h => h.id === 'journal')?.label, '调查案卷');

  const recV1 = makeRecorder();
  drawHud(
    recV1.r,
    { isV03: true, isV04: true, title: '欲望 · 利己', investigation: investigationFixtures.samples[0].view.investigation },
    {},
    recV1.hit
  );
  assert.equal(recV1.hits.find(h => h.id === 'journal')?.label, '线索板');

  // Real dist/v04-desire.mjs loads & adapts cleanly regardless of whether backend S1 investigation is present yet
  const loaded = await loadV04DesireEngine();
  assert.equal(loaded.ok, true);
  const st = createV04DesireRunForProfile(loaded.engine, 0, 'self-interested');
  const raw = loaded.engine.v03View(st);
  const vm = adaptV04DesireView(raw);
  if (raw?.investigation?.version === 1) {
    assert.equal(vm.investigation?.version, 1);
  } else {
    assert.equal(vm.investigation, null, 'absent investigation cleanly falls back to original Journal');
  }
});

test('narrow-screen WebGL Clue Board (390x844 portrait & 844x390 landscape) on real B r6 fills viewport with >=14px body, >=16px leads, >=44px non-overlapping touch targets, while desktop keeps two lanes', async () => {
  // Desktop keeps two lanes
  assert.equal(isNarrowViewport({ x: 0, y: 0, w: 1440, h: 810 }), false);
  assert.equal(isNarrowViewport({ x: 0, y: 0, w: 390, h: 844 }), true);
  assert.equal(isNarrowViewport({ x: 0, y: 0, w: 844, h: 390 }), true);

  // Build real B r6 state directly from unmodified dist/v04-desire.mjs
  const loaded = await loadV04DesireEngine();
  assert.equal(loaded.ok, true);
  const { v03View, v03Dispatch, v04Review } = loaded.engine;
  let st = createV04DesireRunForProfile(loaded.engine, 0, 'self-interested');
  const seq = ['market-witch', 'ask-witch', 'witch-broker', 'read-ledger', 'trace-ticket', 'check-seal'];
  for (const actId of seq) {
    const vw = v03View(st);
    const act = vw.actions.find(a => a.id === actId);
    assert.ok(act && act.enabled, `real B step ${actId} enabled`);
    const res = v03Dispatch(st, buildV03Command(vw, act));
    assert.equal(res.ok, true, `real B step ${actId} ok: ${res.reason}`);
    st = res.state;
  }
  const rawR6 = v03View(st);
  assert.equal(rawR6.revision, 6);
  const vmR6 = adaptV04DesireView(rawR6);
  const revScene = v04Review(st, rawR6.revision);
  assert.ok(revScene, 'real B r6 check-seal is reviewable');

  const model = buildInvestigationBoardModel(vmR6.investigation, {
    position: vmR6.position,
    areaName: vmR6.area?.name,
    elapsed: vmR6.elapsed,
    actions: vmR6.actions,
    v03Identity: vmR6.v03Identity,
    canReplay: !!revScene,
    replayRevision: revScene.revision,
  });

  // Verify desktop 1440x810 stays two-lane
  const desktopLayout = v04BoardLayout(SCENE, model, { laneFilter: 'all' });
  assert.equal(desktopLayout.mode, 'desktop');
  assert.equal(desktopLayout.laneLayouts.length, 2, 'desktop keeps 2 swimlanes');

  for (const vp of [
    { name: '390x844-portrait', bounds: { x: 0, y: 0, w: 390, h: 844 }, expectedOrient: 'portrait' },
    { name: '844x390-landscape', bounds: { x: 0, y: 0, w: 844, h: 390 }, expectedOrient: 'landscape' },
  ]) {
    // 1. Default view (selectedCard = seal-checked / account lane) + ledger-read (3 sections) + identity lane + identity subview
    for (const uiState of [
      { laneFilter: 'account', narrowLaneId: 'account', selectedCardId: 'ledger-read', narrowSubView: 'board' },
      { laneFilter: 'account', narrowLaneId: 'account', selectedCardId: 'seal-checked', narrowSubView: 'board' },
      { laneFilter: 'identity', narrowLaneId: 'identity', selectedCardId: 'clerk-lead', narrowSubView: 'board' },
      { laneFilter: 'account', narrowLaneId: 'account', selectedCardId: 'ledger-read', narrowSubView: 'identity' },
    ]) {
      const rec = makeRecorder();
      rec.r.pushClip = () => {};
      rec.r.popClip = () => {};
      const layout = drawV04InvestigationBoard(rec.r, model, vp.bounds, {}, rec.hit, uiState);
      assert.equal(layout.mode, 'narrow', `${vp.name} uses narrow mode`);
      assert.equal(layout.orientation, vp.expectedOrient);
      assert.deepEqual(layout.panel, vp.bounds, `${vp.name} fills 100% viewport`);
      assert.equal(rec.hits[0].id, 'board:backdrop', `${vp.name} registers backdrop blocker first`);
      assert.deepEqual(
        { x: rec.hits[0].x, y: rec.hits[0].y, w: rec.hits[0].w, h: rec.hits[0].h },
        vp.bounds
      );

      // Every single drawn text must be >= 14 CSS px
      for (const t of rec.texts) {
        assert.ok(
          (t.opts?.size ?? 15) >= 14,
          `${vp.name} text "${t.value}" must be >= 14 CSS px, got ${t.opts?.size}`
        );
      }

      // Lead text must be >= 16 CSS px when shown
      if (layout.lead && layout.leadRect) {
        const leadTextRec = rec.texts.find(t => t.value === layout.lead.text);
        assert.ok(leadTextRec, `${vp.name} draws lead text`);
        assert.ok(leadTextRec.opts.size >= 16, `${vp.name} lead text must be >= 16 CSS px, got ${leadTextRec.opts.size}`);
      }

      // When ledger-read is selected in board subview, all 3 read-only sections render >= 14px with zero clickable section hits
      if (uiState.selectedCardId === 'ledger-read' && uiState.narrowSubView === 'board') {
        assert.equal(layout.detailSectionRects.length, 3);
        const allText = rec.texts.map(t => t.value).join('\n');
        assert.ok(allText.includes('总栏') && allText.includes('现银栏') && allText.includes('兑票栏'));
        assert.ok(!rec.hits.some(h => /总栏|现银|兑票/.test(h.label || '')), 'read-only sections have zero hits');
      }

      // Every visible interactive hit must be inside viewport, have >= 44px height/width (including clipped cards & relation rows!) and ZERO pairwise overlap
      const interactive = rec.hits.filter(h => !h.hidden);
      for (const h of interactive) {
        assert.ok(inside(h, vp.bounds), `${vp.name} hit ${h.id} must fit inside viewport`);
        assert.ok(h.h >= 44, `${vp.name} interactive hit ${h.id} (${h.kind}) height must be >= 44 CSS px, got ${h.h}`);
        assert.ok(h.w >= 44, `${vp.name} interactive hit ${h.id} (${h.kind}) width must be >= 44 CSS px, got ${h.w}`);
      }
      for (let i = 0; i < interactive.length; i++) {
        for (let j = i + 1; j < interactive.length; j++) {
          assert.ok(
            !overlaps(interactive[i], interactive[j]),
            `${vp.name} interactive hits ${interactive[i].id} and ${interactive[j].id} must not overlap`
          );
        }
      }
    }
  }
});

test('narrow-screen Scene Playback Bubbles (portrait-dialogue, thought, overhead-speech) and Settings dialog meet >=14px text, >=16px key speech, >=44px non-overlapping buttons on 390x844 and 844x390', () => {
  const byId = new Map(investigationFixtures.samples.map(s => [s.id, s]));
  const clerkScene = {
    version: 1,
    revision: 5,
    actionId: 'trace-ticket',
    beats: [{ mode: 'speech', speakerId: 'clerk', speakerLabel: '柜员', text: '辛七？拿这张票的人问过现银价。' }],
    feedback: ['已记录柜员提供的去向'],
  };

  for (const vp of [
    { name: '390x844', bounds: { x: 0, y: 0, w: 390, h: 844 } },
    { name: '844x390', bounds: { x: 0, y: 0, w: 844, h: 390 } },
  ]) {
    // 1. Scene overlays: witch portrait-dialogue, ledger thought, hero+thought, clerk overhead-speech
    for (const [label, scene] of [
      ['portrait-dialogue', byId.get('claim-only').scene],
      ['thought', byId.get('ledger-open').scene],
      ['overhead-speech', clerkScene],
    ]) {
      const player = createScenePlayer(scene, { nowMs: 0, typewriter: false });
      const rec = makeRecorder();
      const drawn = drawV04SceneOverlay(rec.r, player, vp.bounds, {}, rec.hit, 0, {
        worldHotspots: [{ id: 'clerk', label: '中介所柜员', x: vp.bounds.w - 30, y: 20, w: 40, h: 60 }],
        typewriter: false,
      });
      assert.equal(drawn.layout.mode, 'narrow');
      assert.equal(drawn.layout.clampedInsideCanvas, true, `${vp.name} ${label} clamped inside viewport`);
      assert.equal(rec.hits[0].id, 'scene-play:backdrop');

      for (const t of rec.texts) {
        assert.ok((t.opts?.size ?? 15) >= 14, `${vp.name} ${label} text "${t.value}" >= 14px, got ${t.opts?.size}`);
      }
      const interactive = rec.hits.filter(h => !h.hidden);
      assert.equal(interactive.length, 3, `${vp.name} ${label} exposes replay/skip/advance`);
      for (const h of interactive) {
        assert.ok(inside(h, vp.bounds), `${vp.name} ${label} ${h.id} inside viewport`);
        assert.ok(h.h >= 44 && h.w >= 44, `${vp.name} ${label} ${h.id} >= 44x44, got ${h.w}x${h.h}`);
      }
      for (let i = 0; i < interactive.length; i++) {
        for (let j = i + 1; j < interactive.length; j++) {
          assert.ok(!overlaps(interactive[i], interactive[j]), `${vp.name} ${label} controls disjoint`);
        }
      }
    }

    // 2. Narrow Settings modal
    const recSet = makeRecorder();
    const setLayout = drawV04NarrowSettingsModal(
      recSet.r,
      vp.bounds,
      { reducedMotion: false, typewriter: true },
      {},
      recSet.hit,
      {}
    );
    assert.equal(setLayout.mode, 'narrow');
    assert.ok(inside(setLayout.panel, vp.bounds));
    assert.equal(recSet.hits[0].id, 'settings:backdrop');
    for (const t of recSet.texts) {
      assert.ok((t.opts?.size ?? 15) >= 14, `${vp.name} settings text "${t.value}" >= 14px, got ${t.opts?.size}`);
    }
    const setHits = recSet.hits.filter(h => !h.hidden);
    assert.equal(setHits.length, 4, `${vp.name} settings exposes close/motion/typewriter/back`);
    for (const h of setHits) {
      assert.ok(inside(h, vp.bounds), `${vp.name} settings ${h.id} inside viewport`);
      assert.ok(h.h >= 44 && h.w >= 44, `${vp.name} settings ${h.id} >= 44x44, got ${h.w}x${h.h}`);
    }
    for (let i = 0; i < setHits.length; i++) {
      for (let j = i + 1; j < setHits.length; j++) {
        assert.ok(!overlaps(setHits[i], setHits[j]), `${vp.name} settings buttons disjoint`);
      }
    }
  }
});

test('index.html restores touch-action:manipulation (no global none) and narrow board clipped cards/relations with <44px visible height never register hits at any scroll offset', async () => {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const html = await fs.readFile(path.resolve(__dirname, '../dist/index.html'), 'utf8');
  assert.match(html, /touch-action:\s*manipulation/, 'dist/index.html must default canvas touch-action to manipulation');
  assert.doesNotMatch(html, /touch-action:\s*none/, 'dist/index.html must not set global touch-action: none');

  // Build real B r6 model
  const loaded = await loadV04DesireEngine();
  assert.equal(loaded.ok, true);
  const { v03View, v03Dispatch, v04Review } = loaded.engine;
  let st = createV04DesireRunForProfile(loaded.engine, 0, 'self-interested');
  for (const actId of ['market-witch', 'ask-witch', 'witch-broker', 'read-ledger', 'trace-ticket', 'check-seal']) {
    const vw = v03View(st);
    const act = vw.actions.find(a => a.id === actId);
    const res = v03Dispatch(st, buildV03Command(vw, act));
    assert.equal(res.ok, true);
    st = res.state;
  }
  const vmR6 = adaptV04DesireView(v03View(st));
  const revScene = v04Review(st, vmR6.revision);
  const model = buildInvestigationBoardModel(vmR6.investigation, {
    position: vmR6.position,
    areaName: vmR6.area?.name,
    elapsed: vmR6.elapsed,
    actions: vmR6.actions,
    v03Identity: vmR6.v03Identity,
    canReplay: !!revScene,
    replayRevision: revScene?.revision ?? null,
  });

  // 1) Exact 390x844 B r6 account card-list partial scroll (~64px, matching (195,350)->(195,286)):
  //    seal-checked peeks ~25px into cardViewport and MUST NOT register a hit!
  const vp390 = { x: 0, y: 0, w: 390, h: 844 };
  const recPeek = makeRecorder();
  recPeek.r.pushClip = () => {};
  recPeek.r.popClip = () => {};
  const layoutPeek = drawV04InvestigationBoard(recPeek.r, model, vp390, {}, recPeek.hit, {
    laneFilter: 'account',
    narrowLaneId: 'account',
    selectedCardId: 'witch-claim',
    narrowSubView: 'board',
    cardScrollY: 64,
  });
  const sealBox = layoutPeek.cardBoxes.find(cb => cb.card.id === 'seal-checked');
  assert.ok(
    sealBox?.hitRect && sealBox.hitRect.h > 0 && sealBox.hitRect.h < NARROW_MIN_HIT_SIZE,
    `seal-checked peeks ${sealBox?.hitRect?.h}px (<44px) at cardScrollY=64`
  );
  assert.equal(
    recPeek.hits.some(h => h.id === 'board:card:seal-checked'),
    false,
    'peeking <44px seal-checked card must NOT register hit (blocks click and Tab)'
  );

  // Safe reveal helper scrolls seal-checked into full >=44px view while leaving already-visible cards untouched
  const revealY = computeScrollYToRevealCard(layoutPeek, 'seal-checked');
  assert.ok(revealY > 64, 'computeScrollYToRevealCard scrolls to expose peeking seal-checked card');
  assert.equal(computeScrollYToRevealCard(layoutPeek, 'ledger-read'), 64, 'already >=44px visible card does not jump scroll');

  // 2) Sweep cardScrollY and detailScrollY across BOTH 390x844 and 844x390:
  //    NO interactive hit ever has width < 44 or height < 44, and EVERY card & relation row is reachable via scroll steps!
  for (const vp of [
    { name: '390x844', bounds: { x: 0, y: 0, w: 390, h: 844 } },
    { name: '844x390', bounds: { x: 0, y: 0, w: 844, h: 390 } },
  ]) {
    const base = v04NarrowBoardLayout(vp.bounds, model, {
      laneFilter: 'account',
      narrowLaneId: 'account',
      selectedCardId: 'ledger-read',
      narrowSubView: 'board',
    });
    const seenCardHits = new Set();
    const seenLinkHits = new Set();
    for (let sy = 0; sy <= base.cardMaxScroll + 16; sy += 11) {
      const rec = makeRecorder();
      rec.r.pushClip = () => {};
      rec.r.popClip = () => {};
      drawV04InvestigationBoard(rec.r, model, vp.bounds, {}, rec.hit, {
        laneFilter: 'account',
        narrowLaneId: 'account',
        selectedCardId: 'ledger-read',
        narrowSubView: 'board',
        cardScrollY: Math.min(sy, base.cardMaxScroll),
      });
      for (const h of rec.hits.filter(x => !x.hidden)) {
        assert.ok(
          h.h >= NARROW_MIN_HIT_SIZE && h.w >= NARROW_MIN_HIT_SIZE,
          `${vp.name} cardScrollY=${sy} hit ${h.id} must be >=44x44, got ${h.w}x${h.h}`
        );
        if (h.kind === 'board-card') seenCardHits.add(h.id);
      }
    }
    for (let dy = 0; dy <= base.detailMaxScroll + 16; dy += 11) {
      const rec = makeRecorder();
      rec.r.pushClip = () => {};
      rec.r.popClip = () => {};
      drawV04InvestigationBoard(rec.r, model, vp.bounds, {}, rec.hit, {
        laneFilter: 'account',
        narrowLaneId: 'account',
        selectedCardId: 'ledger-read',
        narrowSubView: 'board',
        detailScrollY: Math.min(dy, base.detailMaxScroll),
      });
      for (const h of rec.hits.filter(x => !x.hidden)) {
        assert.ok(
          h.h >= NARROW_MIN_HIT_SIZE && h.w >= NARROW_MIN_HIT_SIZE,
          `${vp.name} detailScrollY=${dy} hit ${h.id} must be >=44x44, got ${h.w}x${h.h}`
        );
        if (h.kind === 'board-link') seenLinkHits.add(h.id);
      }
    }
    assert.ok(
      seenCardHits.has('board:card:witch-claim') &&
        seenCardHits.has('board:card:ledger-read') &&
        seenCardHits.has('board:card:seal-checked'),
      `${vp.name} all account cards reachable at >=44px`
    );
    assert.ok(seenLinkHits.has('board:link:inquiry'), `${vp.name} ledger-read inquiry relation row reachable at >=44px`);

    // Verify discrete scroll-step button clicks also reach every card & relation row
    const stepCards = new Set();
    for (let sy = 0, guard = 0; guard < 12; guard++) {
      const rec = makeRecorder();
      rec.r.pushClip = () => {};
      rec.r.popClip = () => {};
      const l = drawV04InvestigationBoard(rec.r, model, vp.bounds, {}, rec.hit, {
        laneFilter: 'account',
        narrowLaneId: 'account',
        selectedCardId: 'ledger-read',
        narrowSubView: 'board',
        cardScrollY: sy,
      });
      for (const h of rec.hits) if (h.kind === 'board-card') stepCards.add(h.id);
      if (sy >= l.cardMaxScroll) break;
      sy = Math.min(l.cardMaxScroll, sy + l.cardScrollStep);
    }
    assert.ok(stepCards.has('board:card:seal-checked'), `${vp.name} scroll-down button reaches seal-checked at >=44px`);
  }
});

test('narrow Clue Board pointer gesture state machine strictly matches start pointer/control/movement/end across entire board (non-scrollable drag, multi-touch, cancel, close/rotate)', () => {
  // 1) Normal single tap on same control activates
  {
    const ps = createNarrowBoardPointerState();
    handleNarrowBoardPointerDown(ps, { pointerId: 1, pt: { x: 291, y: 70 }, hitId: 'board:lane:account', zone: null });
    const up = handleNarrowBoardPointerUp(ps, { pointerId: 1, pt: { x: 293, y: 72 }, endHitId: 'board:lane:account', inNarrowBoard: true });
    assert.equal(up.allowClick, true);
    assert.equal(up.hitId, 'board:lane:account');
  }

  // 2) Exact B r6 390x844 identity-lane non-scrollable drag (191,274) -> (291,70) landing on account tab MUST NOT click!
  {
    const ps = createNarrowBoardPointerState();
    handleNarrowBoardPointerDown(ps, { pointerId: 1, pt: { x: 191, y: 274 }, hitId: 'board:card:clerk-lead', zone: null });
    const mv = handleNarrowBoardPointerMove(ps, { pointerId: 1, pt: { x: 240, y: 170 } });
    assert.equal(mv.handled, true);
    assert.equal(mv.moved, true);
    assert.equal(mv.scrolled, false);
    const up = handleNarrowBoardPointerUp(ps, { pointerId: 1, pt: { x: 291, y: 70 }, endHitId: 'board:lane:account', inNarrowBoard: true });
    assert.equal(up.allowClick, false);
    assert.equal(up.reason, 'dragged');
  }

  // 3) Drag out >=10px and return back to the exact same start control MUST NOT click!
  {
    const ps = createNarrowBoardPointerState();
    handleNarrowBoardPointerDown(ps, { pointerId: 1, pt: { x: 195, y: 350 }, hitId: 'board:card:ledger-read', zone: 'cards' });
    const mv1 = handleNarrowBoardPointerMove(ps, { pointerId: 1, pt: { x: 195, y: 286 } });
    assert.equal(mv1.scrolled, true);
    assert.equal(mv1.scrollDeltaY, 64);
    handleNarrowBoardPointerMove(ps, { pointerId: 1, pt: { x: 195, y: 350 } });
    const up = handleNarrowBoardPointerUp(ps, { pointerId: 1, pt: { x: 195, y: 350 }, endHitId: 'board:card:ledger-read', inNarrowBoard: true });
    assert.equal(up.allowClick, false);
    assert.equal(up.reason, 'dragged');
  }

  // 4) Small (<10px) slide from control A onto control B, or from backdrop onto control B MUST NOT click!
  {
    const ps = createNarrowBoardPointerState();
    handleNarrowBoardPointerDown(ps, { pointerId: 1, pt: { x: 189, y: 70 }, hitId: 'board:lane:identity', zone: null });
    const up = handleNarrowBoardPointerUp(ps, { pointerId: 1, pt: { x: 196, y: 70 }, endHitId: 'board:lane:account', inNarrowBoard: true });
    assert.equal(up.allowClick, false);
    assert.equal(up.reason, 'target-mismatch');

    handleNarrowBoardPointerDown(ps, { pointerId: 2, pt: { x: 5, y: 70 }, hitId: null, zone: null });
    const up2 = handleNarrowBoardPointerUp(ps, { pointerId: 2, pt: { x: 10, y: 70 }, endHitId: 'board:lane:identity', inNarrowBoard: true });
    assert.equal(up2.allowClick, false);
  }

  // 5) Multi-touch invalidates gesture until all fingers lift; fresh tap afterwards works
  {
    const ps = createNarrowBoardPointerState();
    handleNarrowBoardPointerDown(ps, { pointerId: 1, pt: { x: 291, y: 70 }, hitId: 'board:lane:account', zone: null });
    const d2 = handleNarrowBoardPointerDown(ps, { pointerId: 2, pt: { x: 100, y: 300 }, hitId: 'board:card:clerk-lead', zone: null, isPrimary: false });
    assert.equal(d2.multiTouch, true);
    const up2 = handleNarrowBoardPointerUp(ps, { pointerId: 2, pt: { x: 100, y: 300 }, endHitId: 'board:card:clerk-lead', inNarrowBoard: true });
    const up1 = handleNarrowBoardPointerUp(ps, { pointerId: 1, pt: { x: 291, y: 70 }, endHitId: 'board:lane:account', inNarrowBoard: true });
    assert.equal(up2.allowClick, false);
    assert.equal(up1.allowClick, false);
    // Fresh tap recovers cleanly
    handleNarrowBoardPointerDown(ps, { pointerId: 3, pt: { x: 291, y: 70 }, hitId: 'board:lane:account', zone: null });
    const up3 = handleNarrowBoardPointerUp(ps, { pointerId: 3, pt: { x: 291, y: 70 }, endHitId: 'board:lane:account', inNarrowBoard: true });
    assert.equal(up3.allowClick, true);
  }

  // 6) Cancel / mismatched pointerId / close or rotate mid-gesture MUST NOT click (even after leaving narrow board)
  {
    const ps = createNarrowBoardPointerState();
    handleNarrowBoardPointerDown(ps, { pointerId: 1, pt: { x: 291, y: 70 }, hitId: 'board:lane:account', zone: null });
    handleNarrowBoardPointerCancel(ps, { pointerId: 1 });
    const upAfterCancel = handleNarrowBoardPointerUp(ps, { pointerId: 1, pt: { x: 291, y: 70 }, endHitId: 'board:lane:account', inNarrowBoard: true });
    assert.equal(upAfterCancel.allowClick, false);

    // Close/rotate mid-touch while finger 1 is down -> lifting finger on scene/rotated board MUST NOT click!
    handleNarrowBoardPointerDown(ps, { pointerId: 1, pt: { x: 291, y: 70 }, hitId: 'board:lane:account', zone: null });
    invalidateNarrowBoardPointer(ps);
    const upAfterClose = handleNarrowBoardPointerUp(ps, { pointerId: 1, pt: { x: 291, y: 70 }, endHitId: 'scene:clerk', inNarrowBoard: false });
    assert.equal(upAfterClose.allowClick, false);
    assert.equal(upAfterClose.consumed, true);
    // Subsequent fresh click outside narrow board works normally
    const normalOutside = handleNarrowBoardPointerUp(ps, { pointerId: 2, pt: { x: 200, y: 200 }, endHitId: 'scene:clerk', inNarrowBoard: false });
    assert.equal(normalOutside.allowClick, true);
  }
});

test('S2 clinic-first reverse identity flow, board target selection (desktop + narrow), multi-speaker settlement beats, settlement rewatch layout, and failed-run precedence', async () => {
  const loaded = await loadV04DesireEngine();
  assert.equal(loaded.ok, true);
  const { v03View, v03Dispatch, v04Review } = loaded.engine;

  let st = createV04DesireRunForProfile(loaded.engine, 0, 'self-interested');
  const step = id => {
    const raw = v03View(st);
    const vm = adaptV04DesireView(raw);
    const act = vm.actions.find(a => a.id === id);
    assert.ok(act && !act.disabled, `expected enabled action ${id}`);
    const res = v03Dispatch(st, buildV03Command(raw, act));
    assert.equal(res.ok, true, `dispatch ${id} ok: ${res.reason}`);
    st = res.state;
    return res;
  };

  // 1. Before visiting lodging, clinic is absent from regionGraph
  step('market-broker');
  step('ask-clerk');
  assert.equal(adaptV04DesireView(v03View(st)).regionGraph.nodes.some(n => n.id === 'clinic'), false);

  // 2. Arriving at lodging reveals clinic on regionGraph (dataVersion 2)
  step('broker-lodging');
  const vmLodging = adaptV04DesireView(v03View(st));
  const clinicNode = vmLodging.regionGraph.nodes.find(n => n.id === 'clinic');
  assert.ok(clinicNode && clinicNode.canTravel && clinicNode.travelCost === 1);

  // 3. Reverse order: lodging -> clinic -> inspect-clinic-record (medic overhead speech + investigator thought)
  step('lodging-clinic');
  const recRes = step('inspect-clinic-record');
  assert.ok(recRes.scene && recRes.scene.beats.length === 2);
  const recPlayer = createScenePlayer(recRes.scene, { nowMs: 0, typewriter: false });
  const recSnap0 = getSceneBeatSnapshot(recPlayer, 0);
  assert.equal(recSnap0.beat.speakerId, 'medic');
  assert.equal(recSnap0.beat.speakerLabel, '值班人');
  assert.equal(recSnap0.presentationStyle, 'overhead-speech');
  const medicAnchor = findSpeakerAnchor(
    [{ id: 'medic', label: '当班施救人与簿册', x: 700, y: 400, w: 78, h: 116, actions: ['inspect-clinic-record'] }],
    recSnap0.beat,
    'inspect-clinic-record'
  );
  assert.equal(medicAnchor?.hotspotId, 'medic');

  // At clinic (away from hero), board shows find-wrist lead and ZERO identify actions
  const vmClinic = adaptV04DesireView(v03View(st));
  const clinicBoard = buildInvestigationBoardModel(vmClinic.investigation, {
    position: vmClinic.position,
    actions: vmClinic.actions,
    hotspots: vmClinic.authoredHotspots,
    v03Identity: vmClinic.v03Identity,
  });
  assert.deepEqual(clinicBoard.verifiedSources, []);
  assert.equal(clinicBoard.identifyActions.length, 0);
  assert.equal(clinicBoard.leadByLane.get('identity')?.id, 'find-wrist');

  // 4. Return to lodging: compare-archive + half-tag (clinic-record only) still locks confirm-identity
  step('clinic-lodging');
  step('compare-archive');
  const vmHalf = adaptV04DesireView(v03View(st));
  const halfBoard = buildInvestigationBoardModel(vmHalf.investigation, {
    position: vmHalf.position,
    actions: vmHalf.actions,
    hotspots: vmHalf.authoredHotspots,
    v03Identity: vmHalf.v03Identity,
  });
  assert.deepEqual(halfBoard.verifiedSources, ['missing-archive']);
  assert.equal(halfBoard.identifyActions.length, 1);
  assert.equal(halfBoard.identifyActions[0].disabled, true);
  assert.equal(halfBoard.identifyActions[0].targetHotspotLabel, '外来者');

  // 5. read-wrist replacement beats merge clinic-record + wrist-tag + clinic-match into ONE clinic-rescue stack
  const wristRes = step('read-wrist');
  assert.ok(wristRes.scene && wristRes.scene.beats[0].text.includes('另一联在我腕上'));
  const vmReady = adaptV04DesireView(v03View(st));
  const readyBoard = buildInvestigationBoardModel(vmReady.investigation, {
    position: vmReady.position,
    actions: vmReady.actions,
    hotspots: vmReady.authoredHotspots,
    v03Identity: vmReady.v03Identity,
  });
  assert.deepEqual(readyBoard.verifiedSources, ['missing-archive', 'clinic-rescue']);
  assert.equal(readyBoard.leadByLane.get('identity')?.id, 'submit-identity');
  const clinicStack = readyBoard.stacksByLane.get('identity').find(s => s.stackId === 'clinic-rescue');
  assert.deepEqual(clinicStack.cards.map(c => c.id), ['clinic-record', 'wrist-tag', 'clinic-match']);

  // Verify board target selection layout on desktop AND narrow (390x844, 844x390)
  for (const vp of [
    { name: 'desktop', bounds: SCENE, minHit: 24, uiBase: {} },
    { name: '390x844', bounds: { x: 0, y: 0, w: 390, h: 844 }, minHit: 44, uiBase: { narrowSubView: 'identity' } },
    { name: '844x390', bounds: { x: 0, y: 0, w: 844, h: 390 }, minHit: 44, uiBase: { narrowSubView: 'identity' } },
  ]) {
    const recPre = makeRecorder();
    recPre.r.pushClip = () => {};
    recPre.r.popClip = () => {};
    drawV04InvestigationBoard(recPre.r, readyBoard, vp.bounds, {}, recPre.hit, vp.uiBase);
    const selHit = recPre.hits.find(h => h.id === 'board:id-select:confirm-identity');
    assert.ok(selHit && selHit.h >= vp.minHit, `${vp.name} exposes target select hit >= ${vp.minHit}px`);
    assert.equal(
      recPre.hits.some(h => h.id === 'board:id-submit:confirm-identity'),
      false,
      `${vp.name} blocks submit until target selected`
    );

    const recSel = makeRecorder();
    recSel.r.pushClip = () => {};
    recSel.r.popClip = () => {};
    drawV04InvestigationBoard(recSel.r, readyBoard, vp.bounds, {}, recSel.hit, {
      ...vp.uiBase,
      selectedIdentifyId: 'confirm-identity',
    });
    const subHit = recSel.hits.find(h => h.id === 'board:id-submit:confirm-identity');
    assert.ok(subHit && subHit.h >= vp.minHit, `${vp.name} enables submit after selecting target`);
    const interactive = recSel.hits.filter(h => !h.hidden);
    for (let i = 0; i < interactive.length; i++) {
      assert.ok(inside(interactive[i], vp.bounds), `${vp.name} ${interactive[i].id} inside viewport`);
      if (vp.minHit >= 44) {
        assert.ok(interactive[i].h >= 44 && interactive[i].w >= 44, `${vp.name} ${interactive[i].id} >= 44x44`);
        for (let j = i + 1; j < interactive.length; j++) {
          assert.ok(!overlaps(interactive[i], interactive[j]), `${vp.name} ${interactive[i].id} & ${interactive[j].id} disjoint`);
        }
      }
    }
    if (vp.minHit < 44) {
      assert.ok(!overlaps(selHit, subHit), 'desktop target select and submit buttons disjoint');
    }
  }

  // 6. Confirm identity -> beats use pre-confirmation 外来者 -> identity leads collapse -> 2 sources
  const idRes = step('confirm-identity');
  assert.equal(idRes.scene.beats[2].speakerLabel, '外来者');
  const vmConfirmed = adaptV04DesireView(v03View(st));
  assert.equal(vmConfirmed.v03Identity.confirmed, true);
  assert.deepEqual(vmConfirmed.v03Identity.verifiedSources, ['missing-archive', 'clinic-rescue']);
  assert.equal(vmConfirmed.investigation.board.leads.filter(l => l.lane === 'identity').length, 0);

  // 7. Settlement multi-speaker beats switch portrait between hero (勇者) & witch (魔女), and weigher uses overhead-speech
  step('show-contract');
  step('lodging-clinic');
  step('clinic-market');
  const weigherRes = step('ask-weigher');
  const weigherAnchor = findSpeakerAnchor(
    [{ id: 'scale', label: '公秤与值秤员', x: 640, y: 480, w: 74, h: 82, actions: ['ask-weigher'] }],
    weigherRes.scene.beats[0],
    'ask-weigher'
  );
  assert.equal(weigherAnchor?.hotspotId, 'scale', 'ask-weigher anchors above public scale hotspot');

  const invRes = step('invite-parties');
  const invPlayer = createScenePlayer(invRes.scene, { nowMs: 0, typewriter: false });
  assert.equal(getSceneBeatSnapshot(invPlayer, 0).counterpartId, 'hero');
  const invBeat1 = advanceScenePlayer(invPlayer, 300, { typewriter: false }).player;
  assert.equal(getSceneBeatSnapshot(invBeat1, 300).counterpartId, 'witch', 'invite-parties beat 1 switches right portrait to witch');

  // Test settle-one beats + settlement rewatch layout
  const s1Res = step('settle-one');
  assert.equal(s1Res.scene.beats.length, 8);
  let sp = createScenePlayer(s1Res.scene, { nowMs: 0, typewriter: false, afterSceneDialog: { kind: 'complete' } });
  const observed = [];
  for (let i = 0; i < 8; i++) {
    const snap = getSceneBeatSnapshot(sp, i * 300);
    observed.push({ speakerId: snap.beat.speakerId, speakerLabel: snap.beat.speakerLabel, style: snap.presentationStyle, counterpartId: snap.counterpartId });
    const adv = advanceScenePlayer(sp, (i + 1) * 300, { typewriter: false });
    if (i < 7) {
      assert.equal(adv.status, 'next-beat');
      sp = adv.player;
    } else {
      assert.equal(adv.status, 'finished');
      assert.deepEqual(adv.nextDialog, { kind: 'complete' });
    }
  }
  assert.equal(observed[0].speakerId, 'hero');
  assert.equal(observed[0].counterpartId, 'hero');
  assert.equal(observed[1].speakerId, 'weigher');
  assert.equal(observed[1].style, 'overhead-speech');
  assert.equal(observed[2].speakerId, 'witch');
  assert.equal(observed[2].counterpartId, 'witch', 'settlement witch beat switches right portrait to witch');
  assert.equal(observed[4].speakerId, 'weigher');
  assert.equal(observed[4].style, 'overhead-speech');
  assert.equal(observed[7].speakerId, 'hero');

  // Settlement modal with canReplayScene: true renders non-overlapping replay button
  const vmSettled = adaptV04DesireView(v03View(st));
  const reviewable = v04Review(st, st.revision);
  assert.deepEqual(reviewable, s1Res.scene);
  const sLayout = v04SettlementLayout(SCENE, {
    handoverSteps: vmSettled.settlement.handoverSteps,
    notes: vmSettled.settlement.notes,
    canReplayScene: true,
  });
  assert.ok(sLayout.replaySceneBtn && inside(sLayout.replaySceneBtn, sLayout.panel));
  assert.ok(!overlaps(sLayout.replaySceneBtn, sLayout.restartBtn));
  assert.ok(!overlaps(sLayout.replaySceneBtn, sLayout.returnHomeBtn));
  assert.ok(!overlaps(sLayout.replaySceneBtn, sLayout.timeBox));

  const recSettle = makeRecorder();
  drawV04SettlementModal(recSettle.r, vmSettled, SCENE, {}, recSettle.hit, { canReplayScene: true });
  assert.equal(recSettle.hits.some(h => h.id === 'v04:settlement-replay'), true);

  const recNoReplay = makeRecorder();
  drawV04SettlementModal(recNoReplay.r, vmSettled, SCENE, {}, recNoReplay.hit, { canReplayScene: false });
  assert.equal(recNoReplay.hits.some(h => h.id === 'v04:settlement-replay'), false);
});

test('settlement scene playback (initial + post-reload active rewatch) masks completed outcome/notice/report and keeps neutral scale + weigher anchors on both settle-one and settle-two', async () => {
  const loaded = await loadV04DesireEngine();
  assert.equal(loaded.ok, true);
  const { v03View, v03Dispatch, v04Review } = loaded.engine;

  const LEAK_PATTERNS = [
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

  const runRoute = (steps, settleId) => {
    let st = createV04DesireRunForProfile(loaded.engine, 0, 'self-interested');
    for (const id of steps) {
      const raw = v03View(st);
      const act = adaptV04DesireView(raw).actions.find(a => a.id === id);
      const res = v03Dispatch(st, buildV03Command(raw, act));
      assert.equal(res.ok, true, `step ${id}`);
      st = res.state;
    }
    const priorVm = adaptV04DesireView(v03View(st));
    const priorBackdrop = capturePlaybackBackdropSnapshot(priorVm);
    assert.ok(priorBackdrop && priorBackdrop.position === 'market');
    const rawPre = v03View(st);
    const settleAct = priorVm.actions.find(a => a.id === settleId);
    const settleRes = v03Dispatch(st, buildV03Command(rawPre, settleAct));
    assert.equal(settleRes.ok, true);
    const settledState = settleRes.state;
    const settledVm = adaptV04DesireView(settleRes.view, {
      noticeOverride: '[事实] 当场称付与交契：勇者展开原契 → 公秤员读约款 → 现银二两上秤 → 勇者先收银再交契 → 自愿送返',
    });
    const reviewScene = v04Review(settledState, settledState.revision);
    assert.deepEqual(reviewScene, settleRes.scene);
    return { settledVm, priorBackdrop, scene: settleRes.scene };
  };

  const cases = [
    {
      name: 'settle-one',
      steps: [
        'market-broker', 'ask-clerk', 'broker-lodging', 'show-contract', 'compare-archive',
        'read-wrist', 'lodging-clinic', 'check-clinic', 'clinic-lodging', 'confirm-identity',
        'lodging-clinic', 'clinic-market', 'invite-parties',
      ],
      settleId: 'settle-one',
      weigherBeatIndices: [1, 4],
    },
    {
      name: 'settle-two',
      steps: [
        'market-broker', 'read-ledger', 'check-seal', 'ask-clerk', 'broker-lodging',
        'show-contract', 'compare-archive', 'read-wrist', 'lodging-clinic', 'check-clinic',
        'clinic-lodging', 'confirm-identity', 'lodging-broker', 'verify-receipt',
        'broker-lodging', 'agree-price', 'lodging-clinic', 'clinic-market', 'invite-parties',
      ],
      settleId: 'settle-two',
      weigherBeatIndices: [1, 3],
    },
  ];

  for (const c of cases) {
    const { settledVm, priorBackdrop, scene } = runRoute(c.steps, c.settleId);
    // Confirm the raw settled view itself WOULD leak without backdrop masking
    assert.ok(settledVm.area.description.includes('公秤员见证本次称付'));
    assert.ok(settledVm.notice.includes('当场称付与交契'));

    for (const [modeLabel, backdropArg] of [
      ['initial', priorBackdrop],
      ['terminal-rewatch-no-prior', null],
    ]) {
      const player = createScenePlayer(scene, {
        nowMs: 0,
        typewriter: false,
        isReplay: modeLabel !== 'initial',
        afterSceneDialog: { kind: 'complete' },
        backdropSnapshot: backdropArg,
      });
      const backdrop = buildPlaybackBackdropView(settledVm, player, { priorBackdrop: backdropArg });

      // Never mutates settledVm
      assert.equal(settledVm.phase, 'complete');
      assert.ok(settledVm.settlement);

      // Backdrop masks terminal outcome, notice, and report
      assert.equal(backdrop.phase, 'explore');
      assert.equal(backdrop.notice, null);
      assert.equal(backdrop.settlement, null);
      assert.equal(backdrop.currentReport, null);

      // Render beat 0 (full drawScene + drawHud + drawV04SceneOverlay) and check EVERY drawn text!
      const rec0 = makeRecorder();
      const world = drawScene(rec0.r, SCENE, backdrop, null, 0, null, SAFE_SCENE, {});
      drawHud(rec0.r, backdrop, { notice: backdrop.notice }, null, 0);
      drawV04SceneOverlay(rec0.r, player, SCENE, {}, rec0.hit, 0, { worldHotspots: world, typewriter: false });

      const drawn0 = rec0.texts.map(t => t.value).join('\n');
      for (const forbidden of LEAK_PATTERNS) {
        assert.equal(
          drawn0.includes(forbidden),
          false,
          `${c.name} (${modeLabel}) Beat 0 MUST NOT leak "${forbidden}" on canvas`
        );
      }
      assert.ok(drawn0.includes('集市街口 · 公秤'), `${c.name} (${modeLabel}) keeps neutral market title`);

      // Both scale AND weigher must be rendered in world hotspots and non-overlapping
      const scaleSpot = world.find(h => h.id === 'scale');
      const weigherSpot = world.find(h => h.id === 'weigher');
      assert.ok(scaleSpot, `${c.name} (${modeLabel}) keeps public scale visible`);
      assert.ok(weigherSpot, `${c.name} (${modeLabel}) keeps weigher visible`);
      assert.ok(!overlaps(scaleSpot, weigherSpot), `${c.name} (${modeLabel}) scale and weigher disjoint`);

      // Check weigher beats anchor directly to weigher hotspot with non-null tail and ZERO overlap against weigher/nameplate/scale across desktop, portrait, and landscape!
      const makeProjector = (vpW, vpH) => {
        const scale = Math.min(vpW / SCENE.w, vpH / SCENE.h);
        const vw = Math.round(scale * SCENE.w);
        const vh = Math.round(scale * SCENE.h);
        const ox = Math.floor((vpW - vw) / 2);
        const oy = Math.floor((vpH - vh) / 2);
        return {
          logicalToViewportCss(lx, ly) {
            return { x: ox + (lx / SCENE.w) * vw, y: oy + (ly / SCENE.h) * vh };
          },
        };
      };
      const pointInside = (px, py, rc) =>
        !!rc && px >= rc.x && px <= rc.x + rc.w && py >= rc.y && py <= rc.y + rc.h;

      for (const wIdx of c.weigherBeatIndices) {
        const wPlayer = { ...player, beatIndex: wIdx };
        const wSnap = getSceneBeatSnapshot(wPlayer, 0, { typewriter: false });
        assert.equal(wSnap.beat.speakerId, 'weigher');
        assert.equal(wSnap.presentationStyle, 'overhead-speech');
        const rawAnchor = findSpeakerAnchor(world, wSnap.beat, c.settleId);
        assert.equal(rawAnchor?.hotspotId, 'weigher', `${c.name} (${modeLabel}) beat ${wIdx} anchors to weigher`);
        assert.ok(
          rawAnchor.protectedRects.some(p => p.id === 'weigher') &&
            rawAnchor.protectedRects.some(p => p.id === 'scale'),
          `${c.name} (${modeLabel}) beat ${wIdx} protects BOTH weigher and scale`
        );

        for (const vp of [
          { name: 'desktop-1440x810', bounds: SCENE, narrow: false },
          { name: 'portrait-390x844', bounds: { x: 0, y: 0, w: 390, h: 844 }, narrow: true },
          { name: 'landscape-844x390', bounds: { x: 0, y: 0, w: 844, h: 390 }, narrow: true },
        ]) {
          const proj = vp.narrow ? makeProjector(vp.bounds.w, vp.bounds.h) : null;
          const anchor = proj ? projectSpeakerAnchorToViewport(rawAnchor, proj) : rawAnchor;
          const recW = makeRecorder();
          if (proj) recW.r.logicalToViewportCss = proj.logicalToViewportCss;
          const drawnW = drawV04SceneOverlay(recW.r, wPlayer, vp.bounds, {}, recW.hit, 0, {
            worldHotspots: world,
            typewriter: false,
          });
          const layout = drawnW.layout;
          assert.equal(layout.clampedInsideCanvas, true, `${c.name} (${modeLabel}) ${vp.name} beat ${wIdx} clamped`);
          assert.ok(layout.tail, `${c.name} (${modeLabel}) ${vp.name} beat ${wIdx} renders speech tail`);
          assert.equal(
            pointInside(layout.tail.tipX, layout.tail.tipY, layout.bubbleRect),
            false,
            `${c.name} (${modeLabel}) ${vp.name} beat ${wIdx} tail tip stays outside bubbleRect`
          );
          assert.equal(
            overlaps(layout.bubbleRect, anchor.protectedBounds),
            false,
            `${c.name} (${modeLabel}) ${vp.name} beat ${wIdx} bubble must not overlap joint weigher+nameplate+scale region`
          );
          for (const pr of anchor.protectedRects) {
            assert.equal(overlaps(layout.bubbleRect, pr.bodyRect), false, `${vp.name} bubble avoids ${pr.id} body`);
            if (pr.chipRect) {
              assert.equal(overlaps(layout.bubbleRect, pr.chipRect), false, `${vp.name} bubble avoids ${pr.id} nameplate`);
            }
          }
          if (vp.narrow) {
            assert.ok(layout.metrics.textSize >= 16, `${vp.name} textSize >= 16`);
            assert.ok(layout.metrics.minFontSize >= 14, `${vp.name} minFontSize >= 14`);
            const ctrlHits = recW.hits.filter(h => !h.hidden);
            assert.equal(ctrlHits.length, 3);
            for (const h of ctrlHits) {
              assert.ok(h.w >= 44 && h.h >= 44, `${vp.name} control ${h.id} >= 44x44`);
            }
          }
        }
      }
    }
  }

  // Also verify landscape 844x390 side stage/subtitle partition when feedback strip prevents placing above (ask-weigher, trace-ticket, inspect-clinic-record)
  {
    const vp844 = { x: 0, y: 0, w: 844, h: 390 };
    const scale = Math.min(844 / SCENE.w, 390 / SCENE.h);
    const vw = Math.round(scale * SCENE.w);
    const vh = Math.round(scale * SCENE.h);
    const ox = Math.floor((844 - vw) / 2);
    const oy = Math.floor((390 - vh) / 2);
    const proj844 = {
      logicalToViewportCss(lx, ly) {
        return { x: ox + (lx / SCENE.w) * vw, y: oy + (ly / SCENE.h) * vh };
      },
    };
    const pointInside = (px, py, rc) =>
      !!rc && px >= rc.x && px <= rc.x + rc.w && py >= rc.y && py <= rc.y + rc.h;

    const fbCases = [
      {
        name: 'ask-weigher-feedback',
        actionId: 'ask-weigher',
        beat: { mode: 'speech', speakerId: 'weigher', speakerLabel: '公秤员', text: '我领的是集市的定俸。' },
        feedback: ['已记录公秤员的见证范围'],
        world: [
          { id: 'scale', label: '公秤与值秤员', x: 700, y: 535, w: 72, h: 79, chip: { x: 688, y: 535, w: 95, h: 22 }, actions: [{ id: 'ask-weigher' }] },
          { id: 'weigher', label: '公秤员', x: 791, y: 489, w: 76, h: 112, chip: { x: 802, y: 489, w: 54, h: 22 }, dialogue: true, actions: [{ id: '__playback_anchor__' }] },
        ],
      },
      {
        name: 'trace-ticket-clerk-feedback',
        actionId: 'trace-ticket',
        beat: { mode: 'speech', speakerId: 'clerk', speakerLabel: '柜员', text: '辛七？拿这张票的人问过现银价。' },
        feedback: ['已记录询价人的去向'],
        world: [
          { id: 'clerk', label: '柜员', x: 597, y: 401, w: 76, h: 112, chip: { x: 608, y: 401, w: 53, h: 22 }, dialogue: true, actions: [{ id: 'trace-ticket' }] },
        ],
      },
      {
        name: 'inspect-clinic-record-medic-feedback',
        actionId: 'inspect-clinic-record',
        beat: { mode: 'speech', speakerId: 'medic', speakerLabel: '值班人', text: '我见他从阵里跌出来，左臂是我包的。' },
        feedback: ['已记录医棚施救簿联'],
        world: [
          { id: 'medic', label: '当班施救人与簿册', x: 775, y: 462, w: 76, h: 112, chip: { x: 752, y: 462, w: 122, h: 22 }, dialogue: true, actions: [{ id: 'inspect-clinic-record' }] },
        ],
      },
    ];

    for (const fc of fbCases) {
      const scene = { version: 1, revision: 1, actionId: fc.actionId, beats: [fc.beat], feedback: fc.feedback };
      const player = createScenePlayer(scene, { nowMs: 0, typewriter: false });
      const rawAnchor = findSpeakerAnchor(fc.world, fc.beat, fc.actionId);
      const anchor = projectSpeakerAnchorToViewport(rawAnchor, proj844);
      const rec = makeRecorder();
      rec.r.logicalToViewportCss = proj844.logicalToViewportCss;
      const drawn = drawV04SceneOverlay(rec.r, player, vp844, {}, rec.hit, 0, { worldHotspots: fc.world, typewriter: false });
      const l = drawn.layout;
      assert.equal(l.clampedInsideCanvas, true, `${fc.name} clamped in 844x390`);
      assert.equal(overlaps(l.bubbleRect, anchor.protectedBounds), false, `${fc.name} bubble avoids protected stage region in 844x390`);
      assert.ok(l.feedbackRect && !overlaps(l.feedbackRect, anchor.protectedBounds), `${fc.name} feedback avoids protected stage region in 844x390`);
      assert.equal(overlaps(l.bubbleRect, l.feedbackRect), false, `${fc.name} feedback disjoint from bubble`);
      assert.ok(l.tail && ['left', 'right'].includes(l.tail.dir), `${fc.name} uses horizontal side partition tail in 844x390`);
      assert.equal(pointInside(l.tail.tipX, l.tail.tipY, l.bubbleRect), false, `${fc.name} tail tip outside bubble`);
      assert.equal(pointInside(l.tail.tipX, l.tail.tipY, l.feedbackRect), false, `${fc.name} tail tip outside feedback`);
      for (const h of rec.hits.filter(x => !x.hidden)) {
        assert.ok(h.w >= 44 && h.h >= 44, `${fc.name} control ${h.id} >= 44x44`);
      }
    }
  }
});

test('S3 I06 camera scenes (shoot-ledger, shoot-contract, show-ledger-photo) and Clue Board historical photo replay render cleanly across desktop, 390x844, and 844x390 with zero clipping/overlap', async () => {
  const loaded = await loadV04DesireEngine();
  assert.equal(loaded.ok, true);
  const { v03View, v03Dispatch, v04Review } = loaded.engine;

  let st = createV04DesireRunForProfile(loaded.engine, 0, 'self-interested');
  const step = id => {
    const raw = v03View(st);
    const vm = adaptV04DesireView(raw);
    const act = vm.actions.find(a => a.id === id);
    assert.ok(act && !act.disabled, `expected enabled action ${id}`);
    const res = v03Dispatch(st, buildV03Command(raw, act));
    assert.equal(res.ok, true, `dispatch ${id} ok: ${res.reason}`);
    st = res.state;
    return res;
  };

  // 1. equip-camera has no scene (uses legacy result feedback)
  const equipRes = step('equip-camera');
  assert.equal(equipRes.scene, undefined, 'equip-camera uses old system feedback without scene');

  // 2. shoot-ledger returns 1-beat investigator thought + independent film feedback (4 left)
  step('market-broker');
  step('read-ledger');
  const ledgerShotRes = step('shoot-ledger');
  const ledgerShotRev = st.revision;
  assert.ok(ledgerShotRes.scene && ledgerShotRes.scene.beats.length === 1);
  assert.equal(ledgerShotRes.scene.beats[0].mode, 'thought');
  assert.deepEqual(ledgerShotRes.scene.feedback, ['耗时 1 · 用纸 1 张 · 余 4 张']);

  // 3. shoot-contract returns 1-beat investigator thought + independent film feedback (3 left)
  step('trace-ticket');
  step('check-seal');
  step('broker-lodging');
  step('show-contract');
  const contractShotRes = step('shoot-contract');
  const contractShotRev = st.revision;
  assert.ok(contractShotRes.scene && contractShotRes.scene.beats.length === 1);
  assert.equal(contractShotRes.scene.beats[0].mode, 'thought');
  assert.deepEqual(contractShotRes.scene.feedback, ['耗时 1 · 用纸 1 张 · 余 3 张']);

  // 4. Historical v04Review of shoot-ledger STILL preserves 4 left even after shoot-contract reduced box to 3
  const histLedgerShot = v04Review(st, ledgerShotRev);
  assert.deepEqual(histLedgerShot.feedback, ['耗时 1 · 用纸 1 张 · 余 4 张']);

  // 5. show-ledger-photo returns 3 hero dialogue beats with empty feedback
  const showPhotoRes = step('show-ledger-photo');
  assert.ok(showPhotoRes.scene && showPhotoRes.scene.beats.length === 3);
  assert.deepEqual(showPhotoRes.scene.feedback, []);

  // 6. Render all 3 new S3 scenes across desktop 1440x810, portrait 390x844, landscape 844x390
  const sceneCases = [
    { name: 'shoot-ledger', scene: ledgerShotRes.scene, expectStyle: 'thought', expectFeedback: '耗时 1 · 用纸 1 张 · 余 4 张' },
    { name: 'shoot-contract', scene: contractShotRes.scene, expectStyle: 'thought', expectFeedback: '耗时 1 · 用纸 1 张 · 余 3 张' },
    { name: 'show-ledger-photo', scene: showPhotoRes.scene, expectStyle: 'portrait-dialogue', expectFeedback: null },
  ];
  const viewports = [
    { name: '1440x810', bounds: SCENE, narrow: false },
    { name: '390x844', bounds: { x: 0, y: 0, w: 390, h: 844 }, narrow: true },
    { name: '844x390', bounds: { x: 0, y: 0, w: 844, h: 390 }, narrow: true },
  ];
  for (const sc of sceneCases) {
    for (const vp of viewports) {
      for (let bi = 0; bi < sc.scene.beats.length; bi++) {
        const player = { ...createScenePlayer(sc.scene, { nowMs: 0, typewriter: false }), beatIndex: bi };
        const rec = makeRecorder();
        const drawn = drawV04SceneOverlay(rec.r, player, vp.bounds, {}, rec.hit, 0, { typewriter: false });
        const l = drawn.layout;
        assert.equal(drawn.snap.presentationStyle, sc.expectStyle);
        assert.equal(l.clampedInsideCanvas, true, `${sc.name} beat ${bi} on ${vp.name} clamped inside viewport`);
        if (l.leftPortraitRect) {
          assert.equal(overlaps(l.leftPortraitRect, l.bubbleRect), false, `${sc.name} ${vp.name} left portrait disjoint from bubble`);
        }
        if (l.rightPortraitRect) {
          assert.equal(overlaps(l.rightPortraitRect, l.bubbleRect), false, `${sc.name} ${vp.name} right portrait disjoint from bubble`);
        }
        const drawnText = rec.texts.map(t => t.value).join('\n');
        assert.ok(drawnText.includes(sc.scene.beats[bi].text), `${sc.name} beat ${bi} on ${vp.name} renders full beat text`);
        if (sc.expectFeedback) {
          assert.ok(l.feedbackRect && !overlaps(l.bubbleRect, l.feedbackRect), `${sc.name} ${vp.name} feedback disjoint from bubble`);
          if (l.leftPortraitRect) {
            assert.equal(overlaps(l.leftPortraitRect, l.feedbackRect), false, `${sc.name} ${vp.name} feedback disjoint from portrait`);
          }
          assert.ok(drawnText.includes(sc.expectFeedback), `${sc.name} ${vp.name} renders feedback "${sc.expectFeedback}"`);
        }
        if (vp.narrow) {
          for (const t of rec.texts) {
            assert.ok((t.opts?.size ?? 14) >= 14, `${sc.name} ${vp.name} text "${t.value}" >= 14px`);
          }
          const interactive = rec.hits.filter(h => !h.hidden);
          assert.equal(interactive.length, 3);
          for (const h of interactive) {
            assert.ok(h.w >= 44 && h.h >= 44, `${sc.name} ${vp.name} control ${h.id} >= 44x44`);
          }
        }
      }
    }
  }

  // 7. Generic Clue Board latest-revision replay (`board:replay-scene`) + `board:jump:ledger-read` stay non-overlapping across desktop & narrow with zero hardcoded card/action coupling!
  const vm = adaptV04DesireView(v03View(st));
  const model = buildInvestigationBoardModel(vm.investigation, {
    position: vm.position,
    areaName: vm.area?.name,
    elapsed: vm.elapsed,
    actions: vm.actions,
    hotspots: vm.authoredHotspots,
    v03Identity: vm.v03Identity,
    canReplay: !!v04Review(st, st.revision),
    replayRevision: st.revision,
  });
  for (const vp of viewports) {
    const rec = makeRecorder();
    rec.r.pushClip = () => {};
    rec.r.popClip = () => {};
    drawV04InvestigationBoard(rec.r, model, vp.bounds, {}, rec.hit, {
      laneFilter: 'account',
      narrowLaneId: 'account',
      selectedCardId: 'photo-ledger',
      expandedStacks: ['account:payment-ledger'],
      narrowSubView: 'board',
    });
    const repHit = rec.hits.find(h => h.id === 'board:replay-scene');
    const jumpHit = rec.hits.find(h => h.id === 'board:jump:ledger-read');
    assert.ok(repHit && jumpHit, `${vp.name} exposes generic board:replay-scene and board:jump:ledger-read`);
    assert.equal(overlaps(repHit, jumpHit), false, `${vp.name} replay-scene and jump-original disjoint`);
    assert.equal(rec.hits.some(h => h.id.startsWith('board:replay-card:')), false, `${vp.name} no hardcoded per-card replay button`);
    if (vp.narrow) {
      assert.ok(repHit.w >= 44 && repHit.h >= 44, `${vp.name} narrow replay-scene >= 44x44`);
      assert.ok(jumpHit.w >= 44 && jumpHit.h >= 44, `${vp.name} narrow jump-original >= 44x44`);
    }
  }
});

test('S4 data-driven scene.backdrop renders case-declared text & anchors without inventing story/objects when omitted or customized, and preserves live explore actions', () => {
  const customScene = {
    version: 1,
    revision: 7,
    actionId: 'reweigh-alone',
    beats: [
      { mode: 'speech', speakerId: 'reweigher', speakerLabel: '当班复秤员', text: '我独自复核过砝码，零点没有偏移。' },
    ],
    feedback: [],
    backdrop: {
      description: '当班复秤员独自在案前复秤。',
      hotspots: [
        { id: 'reweigher', label: '当班复秤员', kind: 'clerk', u: 0.62, v: 0.74, dialogue: true, portraitKind: 'clerk' },
      ],
    },
  };
  const settledVm = {
    isV03: true,
    isV04: true,
    phase: 'complete',
    position: 'scale-room',
    area: { id: 'scale-room', name: '复秤室', description: '终态结果：不应在播放期出现。' },
    notice: '终态通知：不应在播放期出现。',
    settlement: { caseHeader: { caseTitle: '复秤案' }, handoverSteps: null },
    currentReport: { endingId: 'reweigh-alone' },
    authoredHotspots: [],
    actions: [],
    regionGraph: {
      nodes: [
        { id: 'scale-room', label: '复秤室' },
        { id: 'hall', label: '前厅' },
      ],
      edges: [{ from: 'scale-room', to: 'hall', bidirectional: true }],
    },
  };

  // 1. Custom scene.backdrop on both initial & cold rewatch renders ONLY declared text/character — zero "双方" / "公秤员" / "公秤"
  for (const priorArg of [{ position: 'scale-room', area: { id: 'scale-room', name: '复秤室', description: '旧描述' }, authoredHotspots: [] }, null]) {
    const player = createScenePlayer(customScene, {
      nowMs: 0,
      typewriter: false,
      isReplay: priorArg === null,
      afterSceneDialog: { kind: 'complete' },
      backdropSnapshot: priorArg,
    });
    const backdrop = buildPlaybackBackdropView(settledVm, player, { priorBackdrop: priorArg });
    assert.equal(backdrop.area.description, '当班复秤员独自在案前复秤。');
    assert.deepEqual(backdrop.authoredHotspots.map(h => h.id), ['reweigher']);

    const rec = makeRecorder();
    const world = drawScene(rec.r, SCENE, backdrop, null, 0, null, SAFE_SCENE, {});
    drawHud(rec.r, backdrop, { notice: backdrop.notice }, null, 0);
    const drawn = drawV04SceneOverlay(rec.r, player, SCENE, {}, rec.hit, 0, { worldHotspots: world, typewriter: false });
    const text = rec.texts.map(t => t.value).join('\n');
    assert.ok(text.includes('当班复秤员独自在案前复秤。'));
    assert.ok(text.includes('当班复秤员'));
    assert.equal(text.includes('双方'), false, 'never fabricates 双方');
    assert.equal(text.includes('公秤员'), false, 'never fabricates 公秤员');
    assert.equal(text.includes('公秤与值秤员'), false, 'never fabricates scale prop');
    assert.equal(text.includes('终态结果'), false, 'masks terminal description');
    assert.equal(text.includes('终态通知'), false, 'masks terminal notice');
    assert.equal(drawn.layout.clampedInsideCanvas, true);
    assert.ok(drawn.layout.tail);
  }

  // 2. Empty/missing scene.backdrop (even when speakerId === 'weigher') NEVER fabricates scale, weigher, or "双方"!
  const bareWeigherScene = {
    version: 1,
    revision: 8,
    actionId: 'bare-settle',
    beats: [{ mode: 'speech', speakerId: 'weigher', speakerLabel: '见证人', text: '仅按中性背景回放。' }],
    feedback: [],
  };
  const barePlayer = createScenePlayer(bareWeigherScene, { nowMs: 0, typewriter: false, isReplay: true, afterSceneDialog: { kind: 'complete' } });
  const bareBackdrop = buildPlaybackBackdropView(settledVm, barePlayer, { priorBackdrop: null });
  assert.equal(bareBackdrop.area.description, '现场回放中，按拍次重看当场经过。');
  assert.equal(bareBackdrop.area.description.includes('双方'), false);
  assert.equal(bareBackdrop.area.description.includes('值秤员'), false);
  assert.deepEqual(bareBackdrop.authoredHotspots.map(h => h.id), ['playback-exit-hall']);

  // 3. Non-terminal explore scene merges scene.backdrop anchors by ID WITHOUT overwriting existing investigation actions!
  const exploreVm = {
    isV03: true,
    isV04: true,
    phase: 'explore',
    position: 'market',
    area: { id: 'market', name: '集市', description: '原探索描述' },
    notice: '行动后事实提示（播放期应屏蔽）',
    authoredHotspots: [
      { id: 'scale', label: '旧秤名', kind: 'scale', u: 0.5, v: 0.7, mode: 'visible', actions: ['ask-weigher', 'invite-parties'] },
      { id: 'kit', label: '装备箱', kind: 'crate', u: 0.16, v: 0.79, mode: 'visible', actions: ['equip-camera'] },
    ],
    actions: [
      { id: 'ask-weigher', label: '问公秤员', v03Type: 'interact', cost: 1, disabled: false },
      { id: 'equip-camera', label: '领相机', v03Type: 'pickup', cost: 0, disabled: false },
    ],
  };
  const exploreScene = {
    version: 1,
    revision: 2,
    actionId: 'ask-weigher',
    beats: [{ mode: 'speech', speakerId: 'reweigher', speakerLabel: '当班复秤员', text: '独自复秤中。' }],
    feedback: [],
    backdrop: {
      description: '当班复秤员守在秤旁。',
      hotspots: [
        { id: 'scale', label: '复秤台', kind: 'scale', u: 0.53, v: 0.76, stageGroup: 'bench' },
        { id: 'reweigher', label: '当班复秤员', kind: 'clerk', u: 0.65, v: 0.75, stageGroup: 'bench', dialogue: true, portraitKind: 'clerk' },
      ],
    },
  };
  const merged = buildPlaybackBackdropView(exploreVm, createScenePlayer(exploreScene, { nowMs: 0, typewriter: false }));
  assert.equal(merged.notice, null);
  assert.equal(merged.area.description, '当班复秤员守在秤旁。');
  const mergedScale = merged.authoredHotspots.find(h => h.id === 'scale');
  assert.deepEqual(mergedScale.actions, ['ask-weigher', 'invite-parties'], 'live actions strictly preserved when merging by ID');
  assert.equal(mergedScale.label, '复秤台');
  assert.ok(merged.authoredHotspots.some(h => h.id === 'kit'), 'other live explore hotspots preserved');
  assert.ok(merged.authoredHotspots.some(h => h.id === 'reweigher'), 'case-declared backdrop anchor merged');

  // 4. Explicit `backdrop: { description: '清点已毕，案台空置。', hotspots: [] }` MUST render a completely empty stage
  //    (zero props, zero scale, zero NPCs, zero exits) on BOTH initial playback WITH non-empty pre-action priorBackdrop
  //    AND cold-start rewatch (`priorBackdrop: null`)!
  const preActionPriorBackdrop = {
    position: 'scale-room',
    area: { id: 'scale-room', name: '复秤室', description: '行动前案台摆着校准秤，当班复秤员守在一旁。' },
    authoredHotspots: [
      { id: 'calibration-scale', label: '校准秤', kind: 'scale', u: 0.42, v: 0.74, mode: 'visible', actions: ['clear-table'] },
      { id: 'reweigher', label: '当班复秤员', kind: 'clerk', u: 0.62, v: 0.74, mode: 'visible', actions: ['reweigh-alone'] },
    ],
  };
  const emptyTableScene = normalizeSceneV1({
    version: 1,
    revision: 9,
    actionId: 'clear-table',
    beats: [{ mode: 'thought', speakerId: 'protagonist', speakerLabel: '主角', text: '秤具与人员都已撤离，案台彻底空出。' }],
    feedback: [],
    backdrop: {
      description: '清点已毕，案台空置。',
      hotspots: [],
    },
  });
  assert.ok(emptyTableScene && emptyTableScene.backdrop);
  assert.deepEqual(emptyTableScene.backdrop.hotspots, [], 'normalizeSceneV1 preserves explicit empty hotspots array');

  // Also check explicit { hotspots: [] } with omitted description is not dropped to null
  const emptyHotspotsOnly = normalizeSceneV1({
    version: 1,
    revision: 9,
    actionId: 'clear-table-only',
    beats: [{ mode: 'thought', speakerId: 'protagonist', speakerLabel: '主角', text: '空台。' }],
    feedback: [],
    backdrop: { hotspots: [] },
  });
  assert.ok(emptyHotspotsOnly?.backdrop && Array.isArray(emptyHotspotsOnly.backdrop.hotspots));
  assert.equal(emptyHotspotsOnly.backdrop.hotspots.length, 0);

  for (const [label, prior] of [
    ['initial-with-preaction-priorBackdrop', preActionPriorBackdrop],
    ['cold-rewatch-no-priorBackdrop', null],
  ]) {
    const emptyPlayer = createScenePlayer(emptyTableScene, {
      nowMs: 0,
      typewriter: false,
      isReplay: prior == null,
      afterSceneDialog: { kind: 'complete' },
      backdropSnapshot: prior,
    });
    const emptyBackdrop = buildPlaybackBackdropView(settledVm, emptyPlayer, { priorBackdrop: prior });
    assert.equal(emptyBackdrop.area.description, '清点已毕，案台空置。', `${label}: uses declared empty-table description`);
    assert.deepEqual(emptyBackdrop.authoredHotspots, [], `${label}: explicit hotspots: [] leaves ZERO props/NPCs/exits`);

    const rec = makeRecorder();
    const world = drawScene(rec.r, SCENE, emptyBackdrop, null, 0, null, SAFE_SCENE, {});
    drawHud(rec.r, emptyBackdrop, { notice: emptyBackdrop.notice }, null, 0);
    drawV04SceneOverlay(rec.r, emptyPlayer, SCENE, {}, rec.hit, 0, { worldHotspots: world, typewriter: false });
    assert.deepEqual(world, [], `${label}: drawScene yields 0 world hotspots`);
    const text = rec.texts.map(t => t.value).join('\n');
    assert.ok(text.includes('清点已毕，案台空置。'), `${label}: canvas draws declared description`);
    for (const forbidden of ['校准秤', '当班复秤员', '走廊方向', '出口', '公秤', '双方', '终态结果', '终态通知', '行动前案台']) {
      assert.equal(text.includes(forbidden), false, `${label}: canvas MUST NOT draw "${forbidden}"`);
    }
  }

  // 5. Omitted terminal backdrop produces IDENTICAL story-free neutral fallback on BOTH initial playback (with priorBackdrop)
  //    AND cold-start rewatch (priorBackdrop: null) — never sneaks in pre-action props or description!
  const bareInitial = buildPlaybackBackdropView(
    settledVm,
    createScenePlayer(bareWeigherScene, { nowMs: 0, typewriter: false, isReplay: false, afterSceneDialog: { kind: 'complete' }, backdropSnapshot: preActionPriorBackdrop }),
    { priorBackdrop: preActionPriorBackdrop }
  );
  assert.equal(bareInitial.area.description, bareBackdrop.area.description, 'omitted terminal backdrop description matches on initial & cold rewatch');
  assert.deepEqual(
    bareInitial.authoredHotspots.map(h => h.id),
    bareBackdrop.authoredHotspots.map(h => h.id),
    'omitted terminal backdrop hotspots match on initial & cold rewatch (no pre-action leakage)'
  );
  assert.equal(bareInitial.authoredHotspots.some(h => h.id === 'calibration-scale' || h.id === 'reweigher'), false);
});
