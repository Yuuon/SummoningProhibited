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
  getSceneBeatSnapshot,
  advanceScenePlayer,
  skipScenePlayer,
  replayScenePlayer,
  findSpeakerAnchor,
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
import { SCENE, drawHud } from '../dist/hud-gl.mjs';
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
  drawV04InvestigationBoard(recLocked.r, lockedModel, SCENE, {}, recLocked.hit, { expandedStacks: [] });
  assert.equal(
    recLocked.hits.some(h => h.id === 'board:id-submit:confirm-identity'),
    false,
    'disabled identify action registers no clickable hit'
  );
  assert.ok(recLocked.texts.some(t => t.value.includes('须齐两处独立来源')));

  // Enabled identify action -> registers clickable hit bound to real action
  const enabledModel = buildInvestigationBoardModel(synthInvestigation, {
    v03Identity: { confirmed: false, verifiedSources: ['missing-archive', 'clinic-rescue'] },
    actions: [
      {
        id: 'confirm-identity',
        v03Type: 'identify',
        label: '向本人确认身份',
        cost: 1,
        disabled: false,
        disabledReason: null,
        v03Args: { suspectId: 'hero' },
      },
    ],
  });
  const recEnabled = makeRecorder();
  drawV04InvestigationBoard(recEnabled.r, enabledModel, SCENE, {}, recEnabled.hit, {});
  assert.equal(
    recEnabled.hits.some(h => h.id === 'board:id-submit:confirm-identity'),
    true,
    'enabled public identify action is clickable from Clue Board'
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
