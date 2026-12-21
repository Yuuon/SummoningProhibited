import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import investigationFixtures from './fixtures/v04-investigation.json' with { type: 'json' };
import confrontationFixtures from './fixtures/v04-desire-confrontation.json' with { type: 'json' };
import { investigationEngine } from './v04-desire-investigation-v2.mjs';
import { firstRoute, play as playConfrontationRoute } from './v04-desire-confrontation-routes.mjs';
import {
  isNarrowViewport,
  NARROW_MIN_HIT_SIZE,
  HUD_LEFT_PORTRAIT,
  HUD_RIGHT_RAIL_X,
  BUBBLE_TRANSITION_MS,
  registerFullBodyPortrait,
  unregisterFullBodyPortrait,
  resetFullBodyPortraits,
  selectVisibleBeatIndices,
  paginateBubbleText,
  drawSpeechBubble,
  drawThoughtBubble,
  isMobilePortraitRotateBlocked,
  drawMobilePortraitRotateOverlay,
  v04RecentClueModalLayout,
  drawV04RecentClueModal,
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
import { SCENE, SAFE_SCENE, drawHud, computeRecentClueLayout, resolveSuitcaseSelectedCaption } from '../dist/hud-gl.mjs';
import { drawScene, hotspots, pointInHotspot, renderedSceneObjects } from '../dist/scene-gl.mjs';
import { v04SettlementLayout, drawV04SettlementModal } from '../dist/v04-ui.mjs';
import { overlayBounds, mainMenuButton } from '../dist/ui-logic.mjs';
import { overlaps, inside } from '../dist/v03-layout.mjs';
import { actionListLayout, drawActionList } from '../dist/field-action-ui.mjs';

const sceneControlIds = ['scene-play:replay', 'scene-play:skip', 'scene-play:reveal', 'scene-play:advance'];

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

test('all 3 S0 fixture scenes map to correct presentation styles (scene-NPC witch/hero by default, thought, and portrait-dialogue only with registered full-body asset) and stay clamped inside canvas', () => {
  const byId = new Map(investigationFixtures.samples.map(s => [s.id, s]));

  // 1. claim-only -> ask-witch: witch has NO official full-body asset yet, so uses scene-NPC mode by default
  {
    const sample = byId.get('claim-only');
    const player = createScenePlayer(sample.scene, { nowMs: 1000, typewriter: true });
    assert.ok(player);
    const snap = getSceneBeatSnapshot(player, 1000);
    assert.equal(snap.beatCount, 3);
    assert.equal(snap.presentationStyle, 'overhead-speech');
    assert.equal(snap.speakerDimming.left, true, 'investigator dimmed while witch speaks');
    assert.equal(snap.rightPortraitStatus, 'none', 'no fake full-body portrait for witch by default');
    const layout = sceneOverlayLayout(SCENE, snap);
    assert.equal(layout.clampedInsideCanvas, true);
    assert.equal(layout.respectsRightRail, true);
    assert.ok(layout.leftPortraitRect && layout.rightPortraitRect === null);
  }

  // 2. ledger-open -> read-ledger: 3 thought beats from investigator (distinct thought style, thought dots, bubbles ABOVE left portrait)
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
    assert.equal(layout.respectsRightRail, true);
    assert.equal(layout.thoughtDots.length, 3);
    assert.equal(layout.rightPortraitRect, null);
  }

  // 3. seal-and-contract -> show-contract: beat 0 hero speech (scene-NPC default), beat 1 investigator thought (left lit, history retained)
  {
    const sample = byId.get('seal-and-contract');
    let player = createScenePlayer(sample.scene, { nowMs: 1000, typewriter: false });
    const snap0 = getSceneBeatSnapshot(player, 1000);
    assert.equal(snap0.beat.speakerId, 'hero');
    assert.equal(snap0.beat.speakerLabel, '外来者');
    assert.equal(snap0.presentationStyle, 'overhead-speech');
    assert.equal(snap0.speakerDimming.left, true);

    const step1 = advanceScenePlayer(player, 1300, { typewriter: false });
    assert.equal(step1.status, 'next-beat');
    player = step1.player;
    const snap1 = getSceneBeatSnapshot(player, 1300);
    assert.equal(snap1.beat.mode, 'thought');
    assert.equal(snap1.presentationStyle, 'thought');
    assert.equal(snap1.speakerDimming.left, false, 'investigator highlighted during thought');
    const layout1 = sceneOverlayLayout(SCENE, snap1);
    assert.equal(layout1.clampedInsideCanvas, true);
    assert.equal(layout1.respectsRightRail, true);
    assert.equal(layout1.bubbles.length, 2, 'beat 0 retained as read history + beat 1 current');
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
    [{ id: 'clerk', label: '中介所柜员', kind: 'clerk', x: 4, y: 6, w: 60, h: 90 }],
    [{ id: 'clerk', label: '中介所柜员', kind: 'clerk', x: 1370, y: 10, w: 60, h: 90 }],
    [{ id: 'clerk', label: '中介所柜员', kind: 'clerk', x: 8, y: 710, w: 60, h: 90 }],
    [{ id: 'clerk', label: '中介所柜员', kind: 'clerk', x: 1368, y: 710, w: 60, h: 90 }],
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
  assert.ok(allText.includes('现场记录') && allText.includes('相纸剩余 4/5 张'));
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

test('keyboard reveal leaves the scene opening and consecutive pointer tap guards intact', () => {
  const scene = {
    version: 1, revision: 1, actionId: 'talk',
    beats: [
      { mode: 'speech', speakerId: 'hero', speakerLabel: '外来者', text: '先让我把这一段话说完。' },
      { mode: 'speech', speakerId: 'hero', speakerLabel: '外来者', text: '接下来还有一句。' },
    ],
  };
  const start = createScenePlayer(scene);
  const key = advanceScenePlayer(start, 80, { input: 'keyboard' });
  assert.equal(key.status, 'completed-line');
  assert.equal(key.player.beatIndex, 0);
  assert.equal(advanceScenePlayer(key.player, 139).status, 'ignored-guard');
  const tap = advanceScenePlayer(key.player, 141);
  assert.equal(tap.status, 'next-beat', 'the first legal tap works within 140 ms of a key');
  const nextKey = advanceScenePlayer(tap.player, 150, { input: 'keyboard' });
  assert.equal(nextKey.status, 'completed-line');
  assert.equal(advanceScenePlayer(nextKey.player, 280).status, 'ignored-guard');
  assert.equal(advanceScenePlayer(nextKey.player, 281).status, 'finished');
});

test('the last dialogue bubble keeps its full hit area and a pixel triangle when revealed', () => {
  const player = createScenePlayer({
    version: 1, revision: 1, actionId: 'talk',
    beats: [{ mode: 'speech', speakerId: 'hero', speakerLabel: '外来者', text: '这是这次交谈的最后一句。' }],
  });
  const typing = makeRecorder();
  const { snap, layout } = drawV04SceneOverlay(typing.r, player, SCENE, {}, typing.hit, 160, { reducedMotion: true });
  assert.equal(snap.pageFullyRevealed, false);
  const { x, y, w, h } = layout.bubbleRect;
  const textPoint = { x: x + 12, y: y + h / 2 };
  const hitAt = (rec, pt) => rec.hits.findLast(hit => pointInHotspot(hit, pt));
  const measureMarker = rec => rec.rects.filter(rect => rect.color === '#553b2f');
  assert.equal(hitAt(typing, textPoint).label, '显示整句');
  assert.equal(measureMarker(typing).length, 0);

  const reveal = advanceScenePlayer(player, 500, { intent: 'reveal' });
  assert.equal(reveal.status, 'shown', 'a tap held through natural completion stays reveal-only');
  assert.equal(advanceScenePlayer(player, 500, { input: 'keyboard' }).status, 'finished',
    'a key uses the live page even when the last drawn frame still showed typing');
  const shown = makeRecorder();
  drawV04SceneOverlay(shown.r, player, SCENE, {}, shown.hit, 500, { reducedMotion: true });
  assert.equal(hitAt(shown, textPoint).label, '收起对白');
  assert.equal(hitAt(shown, { x: x + w - 2, y: y + 2 }).id, 'scene-play:advance');
  assert.equal(hitAt(shown, { x: 1, y: 1 }).id, 'scene-play:backdrop');
  assert.deepEqual(measureMarker(shown).map(rect => [rect.x, rect.y, rect.w, rect.h]),
    [2, 4, 6, 8, 6, 4, 2].map((width, i) => [x + w - 27, y + h - 21 + i * 2, width, 2]));
});

test('field choices have one Return control while the archive still returns to its caller', () => {
  for (const bounds of [SCENE, { x: 0, y: 0, w: 844, h: 390 }]) {
    for (const archive of [false, true]) {
      const rec = makeRecorder();
      const layout = actionListLayout(rec.r, bounds, [], { archive });
      const toRing = () => {};
      const toJournal = () => {};
      drawActionList(rec.r, bounds, layout,
        { archive, category: 'talk', options: [], scrollY: 0 }, rec.hit,
        { back: toRing, close: toJournal });
      const id = archive ? 'field:close' : 'field:back';
      assert.deepEqual(rec.hits.map(hit => hit.id), [id]);
      assert.equal(rec.hits[0].label, '返回');
      assert.equal(rec.hits[0].run, archive ? toJournal : toRing);
      assert.ok(!rec.texts.some(text => text.value === '关闭'));
    }
  }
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
  assert.deepEqual(recOld.hits.find(h => h.id === 'journal'),
    { id: 'journal', label: '调查案卷', kind: 'journal', x: 22, y: 93, w: 120, h: 38 });

  const recV1 = makeRecorder();
  drawHud(
    recV1.r,
    { isV03: true, isV04: true, parTime: 23, wallet: 0, walletBadge: '基准 23 时', healthLabel: '无碍',
      investigation: investigationFixtures.samples[0].view.investigation },
    {},
    recV1.hit
  );
  assert.deepEqual(recV1.hits.find(h => h.id === 'journal'),
    { id: 'journal', label: '线索板', kind: 'journal', x: 157, y: 67, w: 120, h: 38 });
  assert.ok(recV1.rects.some(b => b.x === 157 && b.y === 67 && b.w === 120 && b.h === 38));
  assert.ok(recV1.texts.some(t => t.value === '线索板' && t.x === 217 && t.y === 73));
  assert.ok(recV1.texts.some(t => t.value === '局外货币 0' && t.x === 22 && t.y === 99));
  assert.ok(recV1.texts.some(t => t.value === '无碍' && t.x === 40 && t.y === 57));
  assert.ok(recV1.texts.some(t => t.value === '基准 23' && t.x > 1120));
  assert.ok(!recV1.texts.some(t => t.value === '基准 23 时'));

  const recNoAccount = makeRecorder();
  drawHud(recNoAccount.r, { isV03: true, walletBadge: '调查中', healthLabel: '调查中' });
  assert.ok(!recNoAccount.texts.some(t => t.value === '调查中'));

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
        worldHotspots: [{ id: 'clerk', label: '中介所柜员', kind: 'clerk', x: vp.bounds.w - 30, y: 20, w: 40, h: 60 }],
        typewriter: false,
      });
      assert.equal(drawn.layout.mode, 'narrow');
      assert.equal(drawn.layout.clampedInsideCanvas, true, `${vp.name} ${label} clamped inside viewport`);
      assert.equal(rec.hits[0].id, 'scene-play:backdrop');

      for (const t of rec.texts) {
        assert.ok((t.opts?.size ?? 15) >= 14, `${vp.name} ${label} text "${t.value}" >= 14px, got ${t.opts?.size}`);
      }
      const interactive = rec.hits.filter(h => !h.hidden);
      assert.deepEqual(interactive.map(h => h.id), sceneControlIds, `${vp.name} ${label} playback controls`);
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
  const { v03View, v03Dispatch, v04Review } = investigationEngine;

  let st = createV04DesireRunForProfile(investigationEngine, 0, 'self-interested');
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
    [{ id: 'medic', label: '当班施救人与簿册', kind: 'clerk', x: 700, y: 400, w: 78, h: 116, actions: ['inspect-clinic-record'] }],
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

  // 7. Strict NPC anchoring: ask-weigher MUST NOT fall back via actionId to prop `scale`; anchors ONLY to character `weigher`!
  step('show-contract');
  step('lodging-clinic');
  step('clinic-market');
  const weigherRes = step('ask-weigher');
  const scaleOnlyAnchor = findSpeakerAnchor(
    [{ id: 'scale', label: '公秤与值秤员', kind: 'scale', x: 640, y: 480, w: 74, h: 82, actions: ['ask-weigher'] }],
    weigherRes.scene.beats[0],
    'ask-weigher'
  );
  assert.equal(scaleOnlyAnchor, null, 'ask-weigher MUST NOT fall back to prop `scale`');
  const weigherCharAnchor = findSpeakerAnchor(
    [
      { id: 'scale', label: '公秤与值秤员', kind: 'scale', x: 640, y: 480, w: 74, h: 82, actions: ['ask-weigher'] },
      { id: 'weigher', label: '公秤员', kind: 'clerk', dialogue: true, x: 740, y: 460, w: 78, h: 116, actions: [] },
    ],
    weigherRes.scene.beats[0],
    'ask-weigher'
  );
  assert.equal(weigherCharAnchor?.hotspotId, 'weigher', 'ask-weigher anchors strictly to unique scene character weigher');

  const invRes = step('invite-parties');
  const invPlayer = createScenePlayer(invRes.scene, { nowMs: 0, typewriter: false });
  assert.equal(getSceneBeatSnapshot(invPlayer, 0).counterpartId, null, 'no fake full-body portrait without official asset');
  const invBeat1 = advanceScenePlayer(invPlayer, 300, { typewriter: false }).player;
  assert.equal(getSceneBeatSnapshot(invBeat1, 300).beat.speakerId, 'witch');

  // Test settle-one beats + settlement rewatch layout (without fake portraits, all speakers use scene-NPC mode cleanly)
  const s1Res = step('settle-one');
  assert.equal(s1Res.scene.beats.length, 8);
  let sp = createScenePlayer(s1Res.scene, { nowMs: 0, typewriter: false, afterSceneDialog: { kind: 'complete' } });
  const observed = [];
  for (let i = 0; i < 8; i++) {
    const snap = getSceneBeatSnapshot(sp, i * 300);
    observed.push({ speakerId: snap.beat.speakerId, speakerLabel: snap.beat.speakerLabel, style: snap.presentationStyle, counterpartId: snap.counterpartId, visibleCount: snap.visibleBeatSelection.visibleIndices.length });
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
  assert.equal(observed[0].style, 'overhead-speech');
  assert.equal(observed[1].speakerId, 'weigher');
  assert.equal(observed[1].style, 'overhead-speech');
  assert.equal(observed[2].speakerId, 'witch');
  assert.equal(observed[2].style, 'overhead-speech');
  assert.equal(observed[4].speakerId, 'weigher');
  assert.equal(observed[4].style, 'overhead-speech');
  assert.equal(observed[7].speakerId, 'hero');
  assert.ok(observed.every(o => o.visibleCount >= 1 && o.visibleCount <= 3), 'global visible messages never exceed 3');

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
  const { v03View, v03Dispatch, v04Review } = investigationEngine;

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
    '结案结果',
  ];

  const runRoute = (steps, settleId) => {
    let st = createV04DesireRunForProfile(investigationEngine, 0, 'self-interested');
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
            assert.deepEqual(ctrlHits.map(h => h.id), sceneControlIds);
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
      assert.ok(l.tail && ['down', 'up', 'left', 'right'].includes(l.tail.dir), `${fc.name} renders valid non-overlapping tail in 844x390`);
      assert.equal(l.respectsRightRail, true, `${fc.name} stays strictly left of right function rail x=1120`);
      assert.equal(pointInside(l.tail.tipX, l.tail.tipY, l.bubbleRect), false, `${fc.name} tail tip outside bubble`);
      assert.equal(pointInside(l.tail.tipX, l.tail.tipY, l.feedbackRect), false, `${fc.name} tail tip outside feedback`);
      for (const h of rec.hits.filter(x => !x.hidden)) {
        assert.ok(h.w >= 44 && h.h >= 44, `${fc.name} control ${h.id} >= 44x44`);
      }
    }
  }
});

test('S3 I06 camera scenes (shoot-ledger, shoot-contract, show-ledger-photo) and Clue Board historical photo replay render cleanly across desktop, 390x844, and 844x390 with zero clipping/overlap', async () => {
  const { v03View, v03Dispatch, v04Review } = investigationEngine;

  let st = createV04DesireRunForProfile(investigationEngine, 0, 'self-interested');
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
    { name: 'show-ledger-photo', scene: showPhotoRes.scene, expectStyle: 'overhead-speech', expectFeedback: null },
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
          assert.deepEqual(interactive.map(h => h.id), sceneControlIds);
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

test('landscape dialogue bubbles: global max 3 visible messages, retention priority (甲1乙1乙2乙3 -> 甲1乙2乙3), zero 4th bubble at any frame, upward drift + fade, and reducedMotion independence from typewriter', () => {
  const scene = {
    version: 1,
    revision: 21,
    actionId: 'alt-chat',
    beats: [
      { mode: 'speech', speakerId: 'a', speakerLabel: '甲', text: '甲一：账页上的手印对不上。' },
      { mode: 'speech', speakerId: 'b', speakerLabel: '乙', text: '乙一：那是我亲手记的账。' },
      { mode: 'speech', speakerId: 'b', speakerLabel: '乙', text: '乙二：银子当场点给过他一两。' },
      { mode: 'speech', speakerId: 'b', speakerLabel: '乙', text: '乙三：剩下二两开的是辛七兑票。' },
      { mode: 'speech', speakerId: 'a', speakerLabel: '甲', text: '甲二：可本地印鉴簿查不到辛七。' },
      { mode: 'speech', speakerId: 'b', speakerLabel: '乙', text: '乙四：那是行会外埠的票号。' },
    ],
    feedback: [],
  };

  // 1. Verify exact retention rule: 甲1 乙1 乙2 乙3 -> beat 3 retains [甲1 (0), 乙2 (2), 乙3 (3)] and evicts 乙1 (1) BEFORE spawn!
  const sel3 = selectVisibleBeatIndices(scene.beats, 3);
  assert.deepEqual(sel3.visibleIndices, [0, 2, 3], '甲1乙1乙2乙3 retains 甲1, 乙2, 乙3');
  assert.deepEqual(sel3.evictedIndices, [1], '乙1 evicted before 乙3 spawns');

  // 2. Verify >= 4 alternations never exceed 3 bubbles at ANY intermediate timestamp (0%, 25%, 50%, 75%, 100%)
  let player = createScenePlayer(scene, { nowMs: 1000, typewriter: true });
  for (let bi = 0; bi < scene.beats.length; bi++) {
    const t0 = player.beatStartedAt;
    for (const frac of [0, 0.25, 0.5, 0.75, 1]) {
      const now = t0 + Math.round(BUBBLE_TRANSITION_MS * frac);
      const snap = getSceneBeatSnapshot(player, now, { typewriter: true, reducedMotion: false, sceneBounds: SCENE });
      const lay = sceneOverlayLayout(SCENE, snap, { reducedMotion: false });
      assert.ok(lay.bubbles.length >= 1 && lay.bubbles.length <= 3, `beat ${bi} frac ${frac}: <= 3 bubbles, got ${lay.bubbles.length}`);
      assert.equal(lay.zeroBubbleOverlap, true, `beat ${bi} frac ${frac}: zero pairwise bubble overlap`);
      assert.equal(lay.respectsRightRail, true, `beat ${bi} frac ${frac}: all bubbles stay left of x=${HUD_RIGHT_RAIL_X}`);
      assert.equal(lay.clampedInsideCanvas, true, `beat ${bi} frac ${frac}: clamped inside stageSafe`);
      for (const b of lay.bubbles) {
        assert.ok(b.rect.x + b.rect.w <= HUD_RIGHT_RAIL_X, `beat ${bi} bubble stays left of actual right rail x=1120`);
      }
      // At beat 3, verify exact retained speakers & upward drift/fade on history bubbles!
      if (bi === 3 && lay.bubbles.length === 3) {
        assert.deepEqual(lay.bubbles.map(b => b.beatIndex), [0, 2, 3]);
        const histOld = lay.bubbles[0];
        const histNew = lay.bubbles[1];
        assert.equal(histOld.speakerLabel, '甲');
        assert.equal(histNew.speakerLabel, '乙');
        if (frac === 0.5) {
          assert.ok(histNew.alpha < 1 && histNew.alpha > 0.7, 'mid-transition history bubble fades smoothly');
          assert.ok(histOld.alpha < histNew.alpha, 'older history bubble fades further than newer');
          assert.ok(histNew.rect.y <= histNew.fromRect.y && histNew.rect.y >= histNew.targetRect.y, 'mid-transition history bubble drifts upward');
        }
      }
    }

    // Reduced motion cancels displacement while keeping typewriter independent!
    const rmSnap = getSceneBeatSnapshot(player, t0 + 60, { typewriter: true, reducedMotion: true, sceneBounds: SCENE });
    const rmLay = sceneOverlayLayout(SCENE, rmSnap, { reducedMotion: true });
    assert.equal(rmSnap.fullyRevealed, false, 'reducedMotion=true keeps typewriter=true independent (still typing at +60ms)');
    for (const b of rmLay.bubbles) {
      assert.equal(b.rect.y, b.targetRect.y, 'reducedMotion=true cancels vertical drift displacement');
      assert.equal(b.fromRect.y, b.targetRect.y, 'reducedMotion=true has zero start displacement');
    }

    // Advance beat cleanly (complete line -> next beat)
    const c1 = advanceScenePlayer(player, t0 + 300, { typewriter: true, sceneBounds: SCENE });
    if (c1.status === 'completed-line') {
      const c2 = advanceScenePlayer(c1.player, t0 + 500, { typewriter: true, sceneBounds: SCENE });
      if (bi < scene.beats.length - 1) {
        assert.equal(c2.status, 'next-beat');
        player = c2.player;
      } else {
        assert.equal(c2.status, 'finished');
      }
    } else if (c1.status === 'next-beat') {
      player = c1.player;
    }
  }
});

test('white pixel 9-slice explicit speech/thought interfaces, full-text pre-layout zero-jump typing, and long-sentence pagination (reveal page -> next page -> next beat)', () => {
  const longText = '这是一段刻意构造的超长对白句子，用来验证当前长句在白底像素九宫气泡中按全文预先分行分页，并且打字机逐字显现时气泡尺寸与已出现字符位置绝不会跳动，点击第一次先显示本页全文，点击第二次翻到下一页，最后再进入下一拍。';
  const scene = {
    version: 1,
    revision: 31,
    actionId: 'long-beat',
    beats: [
      { mode: 'speech', speakerId: 'investigator', speakerLabel: '调查员', text: longText },
      { mode: 'thought', speakerId: 'investigator', speakerLabel: '调查员', text: '记下要点，再查下一处。' },
    ],
    feedback: [],
  };

  // Pre-layout invariance: bubble width & height MUST stay 100% identical from char 1 to end of page!
  const p0 = createScenePlayer(scene, { nowMs: 0, typewriter: true });
  const snapStart = getSceneBeatSnapshot(p0, 0, { typewriter: true, sceneBounds: SCENE });
  const snapMid = getSceneBeatSnapshot(p0, 300, { typewriter: true, sceneBounds: SCENE });
  const snapEnd = getSceneBeatSnapshot(p0, 10000, { typewriter: true, sceneBounds: SCENE });
  assert.ok(snapStart.pageCount >= 2, `long text splits into >=2 pages, got ${snapStart.pageCount}`);
  assert.equal(snapStart.pageIndex, 0);
  assert.equal(snapStart.fullyRevealed, false);
  const layStart = sceneOverlayLayout(SCENE, snapStart);
  const layMid = sceneOverlayLayout(SCENE, snapMid);
  const layEnd = sceneOverlayLayout(SCENE, snapEnd);
  assert.deepEqual(layStart.bubbleRect, layMid.bubbleRect, 'bubble rect never jumps mid-typing');
  assert.deepEqual(layMid.bubbleRect, layEnd.bubbleRect, 'bubble rect never jumps at page end');
  assert.ok(layStart.bubbleRect.y + layStart.bubbleRect.h <= layStart.leftHeadRect.y + 4 || layStart.bubbleRect.y < layStart.leftHeadRect.y + 40, 'protagonist bubble stays ABOVE');

  // Pagination click sequence: reveal page 1 -> turn to page 2 -> reveal page 2 -> next beat
  const s1 = advanceScenePlayer(p0, 200, { typewriter: true, sceneBounds: SCENE });
  assert.equal(s1.status, 'completed-line');
  assert.equal(s1.player.pageIndex, 0);
  const s2 = advanceScenePlayer(s1.player, 400, { typewriter: true, sceneBounds: SCENE });
  assert.equal(s2.status, 'next-page');
  assert.equal(s2.player.beatIndex, 0);
  assert.equal(s2.player.pageIndex, 1);
  const s3 = advanceScenePlayer(s2.player, 600, { typewriter: true, sceneBounds: SCENE });
  assert.equal(s3.status, 'completed-line');
  const s4 = advanceScenePlayer(s3.player, 800, { typewriter: true, sceneBounds: SCENE });
  assert.equal(s4.status, 'next-beat');
  assert.equal(s4.player.beatIndex, 1);
  assert.equal(s4.player.pageIndex, 0);

  // Explicit interfaces render crisp white 9-slice boxes + pixel tail / pixel thought dots
  const recSpeech = makeRecorder();
  drawSpeechBubble(recSpeech.r, {
    rect: { x: 200, y: 80, w: 320, h: 96 },
    speakerLabel: '调查员',
    visibleLines: ['白底像素九宫测试'],
    tail: { dir: 'down', baseX: 280, baseY: 176, tipX: 270, tipY: 192, halfWidth: 8 },
    alpha: 1,
    isCurrent: true,
    pageIndex: 0,
    pageCount: 1,
  });
  assert.ok(recSpeech.rects.some(rc => rc.color === '#fcfbf7'), 'speech bubble draws crisp white 9-slice fill');
  assert.ok(recSpeech.rects.some(rc => rc.y >= 176 && rc.y <= 194), 'speech bubble draws stepped pixel tail');

  const recThought = makeRecorder();
  drawThoughtBubble(recThought.r, {
    rect: { x: 200, y: 80, w: 320, h: 96 },
    speakerLabel: '调查员',
    visibleLines: ['白底思考气泡测试'],
    thoughtDots: [{ x: 250, y: 184, r: 6 }, { x: 242, y: 196, r: 4 }, { x: 236, y: 206, r: 3 }],
    alpha: 1,
    isCurrent: true,
    pageIndex: 0,
    pageCount: 1,
  });
  assert.ok(recThought.rects.some(rc => rc.color === '#f4fbfc'), 'thought bubble draws crisp white-ice 9-slice fill');
  assert.ok(recThought.rects.some(rc => rc.y >= 180), 'thought bubble draws pixel dot chain');
});

test('configurable full-body portrait registry: rejects busts, aligns loaded right portrait by eyeLine/baseline inside x=1120 with bubble BELOW, never infers from future beats, handles loading & error states', () => {
  resetFullBodyPortraits();
  try {
    // Rejects non-full-body or half-body bust aspect ratios
    assert.equal(registerFullBodyPortrait('qa-bust', { src: 'data:image/svg+xml,<svg/>', sourceWidth: 100, sourceHeight: 100, isFullBody: true }), null);
    assert.equal(registerFullBodyPortrait('qa-flag', { src: 'data:image/svg+xml,<svg/>', sourceWidth: 100, sourceHeight: 240, isFullBody: false }), null);

    // Register QA-only synthetic full-body asset
    const qaAsset = registerFullBodyPortrait('qa-vip', {
      src: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="100" height="246"/>',
      sourceWidth: 100,
      sourceHeight: 246,
      eyeLineRatio: 36 / 246,
      baselineRatio: 1.0,
      isFullBody: true,
    });
    assert.ok(qaAsset && qaAsset.isFullBody);

    const scene = {
      version: 1,
      revision: 41,
      actionId: 'qa-vip-dialogue',
      beats: [
        { mode: 'thought', speakerId: 'investigator', speakerLabel: '调查员', text: '先确认现场，对方尚未开口。' },
        { mode: 'speech', speakerId: 'qa-vip', speakerLabel: '测试要人', text: '我站在右侧功能栏内侧与你平视对谈。' },
      ],
      feedback: [],
    };

    // Beat 0: investigator ONLY -> MUST NOT peek ahead to Beat 1 to show qa-vip portrait!
    const p0 = createScenePlayer(scene, { nowMs: 0, typewriter: false });
    const snap0 = getSceneBeatSnapshot(p0, 0, { typewriter: false, sceneBounds: SCENE });
    assert.equal(snap0.counterpartId, null, 'MUST NOT infer right full-body portrait from future beat 1');
    assert.equal(snap0.rightPortraitStatus, 'none');

    // Beat 1 with status='loaded': aligned eyeLineY & baselineY, strictly left of x=1120, bubble BELOW face!
    const p1 = advanceScenePlayer(p0, 300, { typewriter: false, sceneBounds: SCENE }).player;
    const snapLoaded = getSceneBeatSnapshot(p1, 300, {
      typewriter: false,
      sceneBounds: SCENE,
      portraitStatuses: { 'qa-vip': 'loaded' },
    });
    assert.equal(snapLoaded.presentationStyle, 'portrait-dialogue');
    assert.equal(snapLoaded.rightPortraitStatus, 'loaded');
    const layLoaded = sceneOverlayLayout(SCENE, snapLoaded);
    assert.ok(layLoaded.rightPortraitRect, 'loaded right full-body portrait positioned');
    assert.ok(layLoaded.rightPortraitRect.x + layLoaded.rightPortraitRect.w <= HUD_RIGHT_RAIL_X, 'right portrait stays strictly inside x=1120 right rail');
    const leftEyeY = Math.round(layLoaded.leftPortraitRect.y + layLoaded.leftPortraitRect.h * HUD_LEFT_PORTRAIT.eyeLineRatio);
    const leftBaseY = Math.round(layLoaded.leftPortraitRect.y + layLoaded.leftPortraitRect.h * HUD_LEFT_PORTRAIT.baselineRatio);
    assert.ok(Math.abs(layLoaded.rightPortraitRect.eyeLineY - leftEyeY) <= 2, 'right full-body portrait eyeLine aligns with left protagonist');
    assert.ok(Math.abs(layLoaded.rightPortraitRect.baselineY - leftBaseY) <= 2, 'right full-body portrait baseline aligns with left protagonist');
    assert.ok(layLoaded.bubbleRect.y >= layLoaded.rightFaceRect.y + layLoaded.rightFaceRect.h, 'important NPC bubble sits BELOW upper portrait/face');
    assert.ok(layLoaded.bubbleRect.w < 500, 'uses compact comic bubble, NOT old giant full-width VN chat box');

    // Beat 1 with status='loading': explicit loading state, draws loading badge, zero fake bust
    const snapLoading = getSceneBeatSnapshot(p1, 300, {
      typewriter: false,
      sceneBounds: SCENE,
      portraitStatuses: { 'qa-vip': 'loading' },
    });
    assert.equal(snapLoading.rightPortraitStatus, 'loading');
    const recLoading = makeRecorder();
    drawV04SceneOverlay(recLoading.r, p1, SCENE, {}, recLoading.hit, 300, {
      typewriter: false,
      portraitStatuses: { 'qa-vip': 'loading' },
    });
    assert.ok(recLoading.texts.some(t => t.value.includes('加载中')), 'explicit loading indicator drawn');

    // Beat 1 with status='error': explicit error state, degrades cleanly to scene NPC mode without broken portrait
    const snapError = getSceneBeatSnapshot(p1, 300, {
      typewriter: false,
      sceneBounds: SCENE,
      portraitStatuses: { 'qa-vip': 'error' },
    });
    assert.equal(snapError.rightPortraitStatus, 'error');
    assert.equal(snapError.presentationStyle, 'overhead-speech');
    const layError = sceneOverlayLayout(SCENE, snapError);
    assert.equal(layError.rightPortraitRect, null, 'failed full-body asset does not draw broken portrait box');
  } finally {
    resetFullBodyPortraits();
  }
});

test('strict unique NPC anchoring rejects fuzzy names, duplicate names, and prop fallbacks (renders tailless with speaker name)', () => {
  const worldWithPropAndDup = [
    { id: 'contract', label: '勇者手中的原契', kind: 'folder', x: 760, y: 500, w: 74, h: 82, actions: ['show-contract'] },
    { id: 'scale', label: '公秤与值秤员', kind: 'scale', x: 640, y: 500, w: 74, h: 82, actions: ['ask-weigher'] },
    { id: 'guard-a', label: '值班卫兵', kind: 'clerk', dialogue: true, x: 420, y: 460, w: 78, h: 116, actions: [] },
    { id: 'guard-b', label: '值班卫兵', kind: 'clerk', dialogue: true, x: 560, y: 460, w: 78, h: 116, actions: [] },
  ];
  // Fuzzy name + actionId pointing to prop -> MUST return null!
  assert.equal(
    findSpeakerAnchor(worldWithPropAndDup, { mode: 'speech', speakerId: 'hero', speakerLabel: '勇者', text: '看原契。' }, 'show-contract'),
    null,
    'must not fuzzy-match prop label or fall back via actionId to folder prop'
  );
  assert.equal(
    findSpeakerAnchor(worldWithPropAndDup, { mode: 'speech', speakerId: 'weigher', speakerLabel: '值秤员', text: '秤平了。' }, 'ask-weigher'),
    null,
    'must not fall back to scale prop'
  );
  // Duplicate character label -> ambiguous -> MUST return null!
  assert.equal(
    findSpeakerAnchor(worldWithPropAndDup, { mode: 'speech', speakerId: 'unknown-guard', speakerLabel: '值班卫兵', text: '站住。' }, null),
    null,
    'ambiguous duplicate character labels must return null'
  );
  // Rendering unanchored beat keeps speakerLabel with NO tail
  const unanchoredScene = {
    version: 1,
    revision: 51,
    actionId: 'show-contract',
    beats: [{ mode: 'speech', speakerId: 'hero', speakerLabel: '勇者', text: '契在我手里。' }],
    feedback: [],
  };
  const rec = makeRecorder();
  const drawn = drawV04SceneOverlay(rec.r, createScenePlayer(unanchoredScene, { nowMs: 0, typewriter: false }), SCENE, {}, rec.hit, 0, {
    worldHotspots: worldWithPropAndDup,
    typewriter: false,
  });
  assert.equal(drawn.layout.tail, null, 'unanchored speaker renders NO tail');
  assert.ok(rec.texts.some(t => t.value === '勇者'), 'unanchored speaker still renders speaker name');
});

test('recent clue box grows bottom-up (3 lines desktop / 2 lines mobile landscape), unified rect for draw/avoid/hit, hidden with zero text/hits during playback, and suitcase footer stays blank unless valid item selected', () => {
  const shortText = '已翻看柜上付款账页。';
  const twoLineText = '第一行：已记录账页总栏三两，现银栏一两旁有手印，兑票栏二两票号辛七，原页留柜。\n第二行：柜员指出持票人住在后巷落脚处。';
  const longOverflowText = '第一段：账上总栏三两，现银栏一两旁有收讫手印，兑票栏二两记着票号辛七。\n第二段：本地承兑印鉴簿没有对应行会印鉴，二两兑票在本地兑不到现银。\n第三段：本人展开原契确认约定三两，并在柜前或影像前指认手印与票号。\n第四段：最终前往集市公秤当面称银交契。';

  // Desktop bottom-up growth (1 -> 2 -> 3 lines, same bottom anchor y+h = 794)
  const d1 = computeRecentClueLayout(shortText, { isMobileLandscape: false });
  const d2 = computeRecentClueLayout(twoLineText, { isMobileLandscape: false });
  const d3 = computeRecentClueLayout(longOverflowText, { isMobileLandscape: false });
  assert.equal(d1.lineCount, 1);
  assert.equal(d1.overflow, false);
  assert.ok(d2.lineCount >= 2 && d2.rect.h > d1.rect.h);
  assert.equal(d3.lineCount, 3);
  assert.equal(d3.overflow, true);
  assert.equal(d1.rect.y + d1.rect.h, d2.rect.y + d2.rect.h, 'grows upward from fixed bottom');
  assert.equal(d2.rect.y + d2.rect.h, d3.rect.y + d3.rect.h, 'grows upward from fixed bottom');

  // Mobile landscape caps at 2 lines, flags overflow, and scales to real CSS px (>=14 CSS px text, >=44 CSS px touch hit)
  const mobileScale = 390 / 810;
  const m2 = computeRecentClueLayout(longOverflowText, { isMobileLandscape: true, viewportCssScale: mobileScale });
  assert.equal(m2.maxLines, 2);
  assert.equal(m2.lineCount, 2);
  assert.equal(m2.overflow, true);
  assert.ok(m2.cssFontSize >= 14, `mobile landscape body CSS font >= 14px (got ${m2.cssFontSize})`);
  assert.ok(m2.cssBadgeFontSize >= 14, `mobile landscape badge CSS font >= 14px (got ${m2.cssBadgeFontSize})`);
  assert.ok(m2.cssHeight >= 44, `mobile landscape recent clue expand hit >= 44 CSS px (got ${m2.cssHeight})`);

  // Unified rect: drawHud registers hud:recent-clue on the EXACT SAME rect when overflowing
  const recHud = makeRecorder();
  const hudRes = drawHud(recHud.r, { isV03: true, isV04: true, title: '欲望', notice: longOverflowText, v03Box: { width: 3, height: 3, items: [] } }, {}, recHud.hit);
  const clueHit = recHud.hits.find(h => h.id === 'hud:recent-clue');
  assert.ok(clueHit && hudRes.recentClue);
  assert.deepEqual({ x: clueHit.x, y: clueHit.y, w: clueHit.w, h: clueHit.h }, hudRes.recentClue.rect, 'single rect shared by draw, avoid, and hit');

  // Suppressed during scene playback: ZERO clue text and ZERO focusable entry!
  const recHidden = makeRecorder();
  const hudHiddenRes = drawHud(
    recHidden.r,
    { isV03: true, isV04: true, title: '欲望', notice: longOverflowText, v03Box: { width: 3, height: 3, items: [] } },
    { suppressRecentClue: true, sceneOverlayOwnsLeftPortrait: true },
    recHidden.hit
  );
  assert.equal(hudHiddenRes.recentClue, null);
  assert.equal(recHidden.hits.some(h => h.id === 'hud:recent-clue'), false);
  assert.equal(recHidden.texts.some(t => t.value.includes('查看全文') || t.value.includes('第一段')), false);

  // Recent clue full-text modal renders cleanly on desktop & 844x390 with >= 44px touch buttons
  for (const vp of [SCENE, { x: 0, y: 0, w: 844, h: 390 }]) {
    const recM = makeRecorder();
    recM.r.pushClip = () => {};
    recM.r.popClip = () => {};
    const mLay = drawV04RecentClueModal(recM.r, vp, longOverflowText, {}, recM.hit, { scrollY: 0 });
    assert.ok(inside(mLay.panel, vp));
    assert.equal(recM.hits[0].id, 'recent-clue-modal:backdrop');
    if (vp.w === 844) {
      for (const h of recM.hits.filter(x => !x.hidden)) {
        assert.ok(h.w >= 44 && h.h >= 44, `844x390 full-text modal control ${h.id} >= 44x44`);
      }
    }
  }

  // Suitcase footer: completely blank when empty / unselected / stale selection; shows name + actual state ONLY when valid item selected
  const emptyBoxView = { isV03: true, isV04: true, v03Box: { width: 3, height: 3, items: [] }, actions: [] };
  const camItem = { id: 'cam-1', name: '即时相机', width: 1, height: 1, usesLeft: 4, maxUses: 5 };
  const filledBoxView = {
    isV03: true,
    isV04: true,
    v03Box: { width: 3, height: 3, items: [camItem] },
    actions: [{ id: 'shoot-ledger', v03Type: 'use', itemId: 'cam-1', disabled: false }],
  };
  assert.equal(resolveSuitcaseSelectedCaption(emptyBoxView, null), null, 'empty box -> blank');
  assert.equal(resolveSuitcaseSelectedCaption(emptyBoxView, 'cam-1'), null, 'stale selection in empty box -> blank');
  assert.equal(resolveSuitcaseSelectedCaption(filledBoxView, null), null, 'unselected/cancelled -> blank');
  assert.equal(resolveSuitcaseSelectedCaption(filledBoxView, 'deleted-item'), null, 'invalid selection -> blank');
  const validCap = resolveSuitcaseSelectedCaption(filledBoxView, 'cam-1');
  assert.ok(validCap && validCap.text.includes('即时相机') && validCap.text.includes('4/5'), 'valid selected item shows name + actual state');

  // Verify drawHud draws zero placeholder text in suitcase footer when nothing selected
  const recBlankBag = makeRecorder();
  drawHud(recBlankBag.r, filledBoxView, { selectedItem: null }, recBlankBag.hit);
  const bagTexts = recBlankBag.texts.map(t => t.value).join('\n');
  assert.equal(bagTexts.includes('选择道具后'), false);
  assert.equal(bagTexts.includes('空手出勤中'), false);
  assert.equal(bagTexts.includes('点物件选用'), false);
  assert.equal(bagTexts.includes('已占'), false);
  // Header use button still preserved!
  assert.ok(recBlankBag.hits.some(h => h.id === 'v03:use-picker'), 'suitcase use button preserved');
});

test('mobile portrait rotate guard blocks ONLY mobile touch portrait during v04-scene, never desktop narrow window or landscape, and restores exact beat on rotate back', () => {
  assert.equal(isMobilePortraitRotateBlocked({ w: 390, h: 844 }, { isTouchMobile: true, isV04Scene: true }), true);
  assert.equal(isMobilePortraitRotateBlocked({ w: 844, h: 390 }, { isTouchMobile: true, isV04Scene: true }), false);
  assert.equal(isMobilePortraitRotateBlocked({ w: 390, h: 844 }, { isTouchMobile: false, isV04Scene: true }), false, 'desktop small portrait window untouched');
  assert.equal(isMobilePortraitRotateBlocked({ w: 390, h: 844 }, { isTouchMobile: true, isV04Scene: false }), false, 'non-scene / legacy explore untouched');

  const rec = makeRecorder();
  drawMobilePortraitRotateOverlay(rec.r, { x: 0, y: 0, w: 390, h: 844 }, { beatIndex: 2, beatCount: 5 }, rec.hit);
  assert.equal(rec.hits.length, 1);
  assert.equal(rec.hits[0].id, 'rotate-guard:backdrop');
  assert.equal(rec.hits[0].hidden, true);
  assert.ok(rec.texts.some(t => t.value.includes('横屏')));
  assert.ok(rec.texts.some(t => t.value === '已暂留：第 3 / 5 句'));
});

test('Astra regression 1: bubble anchoring uses rendered characters (hidden with actions -> NO tail; visible with zero actions -> HAS tail)', () => {
  const baseView = {
    isV03: true,
    isV04: true,
    phase: 'explore',
    area: { id: 'broker', name: '中介所' },
  };
  // Case A: clerk is hidden AFTER commit even though clerk still has an executable action
  const hiddenClerkView = {
    ...baseView,
    authoredHotspots: [
      { id: 'clerk', label: '柜员', kind: 'clerk', u: 0.56, v: 0.68, mode: 'hidden', actions: ['still-avail'] },
    ],
    actions: [{ id: 'still-avail', label: '隐藏动作', v03Type: 'interact', disabled: false }],
  };
  const activeA = hotspots(SAFE_SCENE, hiddenClerkView, null);
  const renderedA = renderedSceneObjects(SAFE_SCENE, hiddenClerkView, null);
  assert.equal(activeA.some(h => h.id === 'clerk'), true, 'hidden clerk with action is in interactive hotspots');
  assert.equal(renderedA.some(h => h.id === 'clerk'), false, 'hidden clerk is NOT in renderedSceneObjects');
  const recA = makeRecorder();
  const drawnActiveA = drawScene(recA.r, SCENE, hiddenClerkView, null, 0, null, SAFE_SCENE);
  assert.equal(drawnActiveA.renderedObjects.some(h => h.id === 'clerk'), false, 'drawScene.renderedObjects omits hidden clerk');
  const clerkBeat = { mode: 'speech', speakerId: 'clerk', speakerLabel: '柜员', text: '我已离场，不应出现尖尾。' };
  assert.equal(findSpeakerAnchor(renderedA, clerkBeat), null, 'hidden clerk has NO anchor from renderedSceneObjects');
  assert.equal(findSpeakerAnchor(activeA, clerkBeat), null, 'hidden clerk is also rejected directly by isCharacterHotspot');

  // Case B: clerk is visibly drawn on screen even though ALL clerk actions are completed (zero actions!)
  const visibleNoActionView = {
    ...baseView,
    authoredHotspots: [
      { id: 'clerk', label: '柜员', kind: 'clerk', u: 0.56, v: 0.68, mode: 'visible', actions: ['ask-clerk'] },
    ],
    actions: [],
  };
  const activeB = hotspots(SAFE_SCENE, visibleNoActionView, null);
  const renderedB = renderedSceneObjects(SAFE_SCENE, visibleNoActionView, null);
  assert.equal(activeB.some(h => h.id === 'clerk'), false, 'zero-action clerk is omitted from interactive hotspots');
  assert.equal(renderedB.some(h => h.id === 'clerk' && h.rendered === true && h.isCharacter === true), true, 'visible zero-action clerk IS in renderedSceneObjects');
  const recB = makeRecorder();
  const drawnActiveB = drawScene(recB.r, SCENE, visibleNoActionView, null, 0, null, SAFE_SCENE);
  assert.equal(drawnActiveB.renderedObjects.some(h => h.id === 'clerk'), true, 'drawScene.renderedObjects includes visible zero-action clerk');
  const ancB = findSpeakerAnchor(renderedB, clerkBeat);
  assert.equal(ancB?.hotspotId, 'clerk', 'visible zero-action clerk uniquely anchors speech tail');
  const recOverlayB = makeRecorder();
  const drawnOverlayB = drawV04SceneOverlay(
    recOverlayB.r,
    createScenePlayer({ version: 1, revision: 1, actionId: 'ask-clerk', beats: [clerkBeat], feedback: [] }, { nowMs: 0, typewriter: false }),
    SCENE,
    {},
    recOverlayB.hit,
    0,
    { renderedObjects: drawnActiveB.renderedObjects, typewriter: false }
  );
  assert.ok(drawnOverlayB.layout.tail, 'visible zero-action clerk renders pointed speech tail');
});

test('Astra regressions 2 & 3: 844x390 qa-vip-talk beat 2 has zero collision across all frames (incl. tail & clerk) and 乙1->乙2 transitions continuously without teleport', () => {
  const bounds844 = { x: 0, y: 0, w: 844, h: 390 };
  const sc844 = Math.min(844 / 1440, 390 / 810);
  const vw844 = Math.round(sc844 * 1440);
  const vh844 = Math.round(sc844 * 810);
  const ox844 = Math.floor((844 - vw844) / 2);
  const oy844 = Math.floor((390 - vh844) / 2);
  const proj = {
    logicalToViewportCss: (lx, ly) => ({ x: ox844 + (lx / 1440) * vw844, y: oy844 + (ly / 810) * vh844 }),
  };
  const viewWithClerk = {
    isV03: true,
    isV04: true,
    phase: 'explore',
    area: { id: 'broker', name: '中介所' },
    authoredHotspots: [
      { id: 'clerk', label: '柜员', kind: 'clerk', u: 0.56, v: 0.68, mode: 'visible', actions: [] },
    ],
    actions: [],
  };
  const rendered = renderedSceneObjects(SAFE_SCENE, viewWithClerk, null);
  const clerkProjRect = (() => {
    const c = rendered[0];
    const p1 = proj.logicalToViewportCss(c.x, c.y);
    const p2 = proj.logicalToViewportCss(c.x + c.w, c.y + c.h);
    return { x: Math.floor(p1.x), y: Math.floor(p1.y), w: Math.ceil(p2.x) - Math.floor(p1.x), h: Math.ceil(p2.y) - Math.floor(p1.y) };
  })();

  // Part 2: 844x390 qa-vip-talk beat 2 with synthetic full-body portrait
  const qaReg = {
    'qa-vip': {
      speakerId: 'qa-vip',
      src: 'qa://synth-vip.svg',
      sourceWidth: 100,
      sourceHeight: 246,
      eyeLineRatio: 36 / 246,
      baselineRatio: 1.0,
      isFullBody: true,
    },
  };
  const vipScene = {
    version: 1,
    revision: 2,
    actionId: 'qa-vip-talk',
    beats: [
      { mode: 'thought', speakerId: 'investigator', speakerLabel: '调查员', text: '第一拍独自思考。' },
      { mode: 'speech', speakerId: 'qa-vip', speakerLabel: '测试要人', text: '第二拍我才正式开口，此时右侧全身立绘才与左主角视线基线对位。' },
    ],
    feedback: [],
  };
  let pVip = createScenePlayer(vipScene, { nowMs: 0, typewriter: false });
  const rMock = { logicalToViewportCss: proj.logicalToViewportCss };
  const adv = advanceScenePlayer(pVip, 1000, {
    typewriter: false,
    sceneBounds: bounds844,
    r: rMock,
    portraitRegistry: qaReg,
    portraitStatuses: { 'qa://synth-vip.svg': 'loaded' },
    renderedObjects: rendered,
  });
  assert.equal(adv.status, 'next-beat');
  pVip = adv.player;

  for (const dt of [0, 70, 140, 210, 320]) {
    const snap = getSceneBeatSnapshot(pVip, 1000 + dt, {
      typewriter: false,
      sceneBounds: bounds844,
      r: rMock,
      portraitRegistry: qaReg,
      portraitStatuses: { 'qa://synth-vip.svg': 'loaded' },
      renderedObjects: rendered,
    });
    const lay = sceneOverlayLayout(bounds844, snap, { renderedObjects: rendered, r: rMock });
    assert.equal(lay.zeroBubbleOverlap, true, `vip beat 2 dt=${dt}ms zeroBubbleOverlap`);
    assert.equal(lay.respectsRightRail, true, `vip beat 2 dt=${dt}ms respectsRightRail`);
    for (const b of lay.bubbles) {
      assert.equal(overlaps(b.rect, clerkProjRect), false, `vip beat 2 dt=${dt}ms bubble avoids clerk`);
      if (b.tailBounds) {
        assert.equal(overlaps(b.tailBounds, clerkProjRect), false, `vip beat 2 dt=${dt}ms tail avoids clerk`);
        assert.equal(overlaps(b.tailBounds, lay.controlsRect), false, `vip beat 2 dt=${dt}ms tail avoids controls`);
      }
    }
  }

  // Part 3: 844x390 柜员 乙1 -> 乙2 continuous per-message transition (zero teleport!)
  const clerkChat = {
    version: 1,
    revision: 3,
    actionId: 'qa-alt-chat',
    beats: [
      { mode: 'speech', speakerId: 'investigator', speakerLabel: '调查员', text: '甲一：先问柜员。' },
      { mode: 'speech', speakerId: 'clerk', speakerLabel: '柜员', text: '乙一：那张兑票我早上刚见过。' },
      { mode: 'speech', speakerId: 'clerk', speakerLabel: '柜员', text: '乙二：票号写的是辛七，面额二两。' },
    ],
    feedback: [],
  };
  let pChat = createScenePlayer(clerkChat, { nowMs: 0, typewriter: false });
  pChat = advanceScenePlayer(pChat, 500, { typewriter: false, sceneBounds: bounds844, r: rMock, renderedObjects: rendered }).player;
  // Render beat 1 settled at t=1 (nowMs=1000)
  const rec1 = makeRecorder();
  rec1.r.logicalToViewportCss = proj.logicalToViewportCss;
  const drawn1 = drawV04SceneOverlay(rec1.r, pChat, bounds844, {}, rec1.hit, 1000, { renderedObjects: rendered, typewriter: false });
  const b1Before = drawn1.layout.bubbles.find(b => b.beatIndex === 1);
  assert.ok(b1Before, 'beat 1 current bubble present');

  // Advance beat 1 -> beat 2 at nowMs=1500
  const adv2 = advanceScenePlayer(pChat, 1500, { typewriter: false, sceneBounds: bounds844, r: rMock, renderedObjects: rendered });
  assert.equal(adv2.status, 'next-beat');
  pChat = adv2.player;

  const snapStart = getSceneBeatSnapshot(pChat, 1500, { typewriter: false, sceneBounds: bounds844, r: rMock, renderedObjects: rendered });
  const layStart = sceneOverlayLayout(bounds844, snapStart, { renderedObjects: rendered, r: rMock });
  const b1Start = layStart.bubbles.find(b => b.messageId === b1Before.messageId);
  assert.ok(b1Start, 'same messageId retained at t=0');
  assert.ok(
    Math.hypot(b1Start.rect.x - b1Before.rect.x, b1Start.rect.y - b1Before.rect.y) <= 6,
    `乙1 starts continuously without teleport (before=${b1Before.rect.x},${b1Before.rect.y} start=${b1Start.rect.x},${b1Start.rect.y})`
  );
  assert.equal(b1Start.alpha, b1Before.alpha, '乙1 alpha starts continuously without jump');
  assert.equal(layStart.zeroBubbleOverlap, true, 't=0 has zero overlap');

  const snapMid = getSceneBeatSnapshot(pChat, 1620, { typewriter: false, sceneBounds: bounds844, r: rMock, renderedObjects: rendered });
  const layMid = sceneOverlayLayout(bounds844, snapMid, { renderedObjects: rendered, r: rMock });
  const b1Mid = layMid.bubbles.find(b => b.messageId === b1Before.messageId);
  assert.ok(b1Mid.alpha < b1Start.alpha && b1Mid.alpha > b1Mid.endAlpha, `mid alpha smoothly fades (${b1Mid.alpha})`);
  assert.equal(layMid.zeroBubbleOverlap, true, 'mid frame has zero overlap');

  const snapEnd = getSceneBeatSnapshot(pChat, 1900, { typewriter: false, sceneBounds: bounds844, r: rMock, renderedObjects: rendered });
  const layEnd = sceneOverlayLayout(bounds844, snapEnd, { renderedObjects: rendered, r: rMock });
  const b1End = layEnd.bubbles.find(b => b.messageId === b1Before.messageId);
  assert.deepEqual(b1End.rect, b1End.targetRect, 'end frame arrives at targetRect');
  assert.equal(b1End.alpha, b1End.endAlpha, 'end frame arrives at endAlpha');
  assert.equal(layEnd.zeroBubbleOverlap, true, 'end frame has zero overlap');
});

test('Astra P2 regressions: unified maxLinesPerPage full-text page-by-page reconstruction, 6-beat 844x390 slow & rapid cuts preserving latest history + mandatory tails', () => {
  // 1. Unified maxLinesPerPage pagination reproduces exact full text page-by-page with zero lost/duplicated chars
  const longText =
    '这是一段用于检验分页器统一读取 maxLinesPerPage 且逐页拼接还原完整正文的长句，涵盖中文、标点、数字 123 与英文 token，在 1 行、2 行、3 行降级时都不得丢失任何字符。';
  for (const ml of [1, 2, 3]) {
    const p = paginateBubbleText(longText, { maxWidth: 160, fontSize: 16, maxLinesPerPage: ml });
    assert.ok(p.pageCount >= 2, `maxLinesPerPage=${ml} splits longText into >=2 pages`);
    for (const page of p.pages) {
      assert.ok(page.lines.length >= 1 && page.lines.length <= ml, `page line count <= maxLinesPerPage=${ml}`);
    }
    const reconstructed = p.pages.flatMap(pg => pg.lines).join('').replace(/\s+/g, '');
    assert.equal(reconstructed, longText.replace(/\s+/g, ''), `maxLinesPerPage=${ml} preserves 100% of full text`);
  }

  // 2. Full 6-beat qa-alt-chat on 844x390 (both slow settled cuts and rapid mid-transition cuts)
  const bounds844 = { x: 0, y: 0, w: 844, h: 390 };
  const sc844 = Math.min(844 / 1440, 390 / 810);
  const vw844 = Math.round(sc844 * 1440);
  const vh844 = Math.round(sc844 * 810);
  const ox844 = Math.floor((844 - vw844) / 2);
  const oy844 = Math.floor((390 - vh844) / 2);
  const rMock = {
    logicalToViewportCss: (lx, ly) => ({ x: ox844 + (lx / 1440) * vw844, y: oy844 + (ly / 810) * vh844 }),
  };
  const viewWithClerk = {
    isV03: true,
    isV04: true,
    phase: 'explore',
    area: { id: 'broker', name: '中介所' },
    authoredHotspots: [{ id: 'clerk', label: '柜员', kind: 'clerk', u: 0.56, v: 0.68, mode: 'visible', actions: ['qa-alt-chat'] }],
    actions: [{ id: 'qa-alt-chat', v03Type: 'interact', disabled: false }],
  };
  const rendered = renderedSceneObjects(SAFE_SCENE, viewWithClerk, null);
  const sixBeatScene = {
    version: 1,
    revision: 1,
    actionId: 'qa-alt-chat',
    beats: [
      { mode: 'speech', speakerId: 'investigator', speakerLabel: '调查员', text: longText },
      { mode: 'speech', speakerId: 'clerk', speakerLabel: '柜员', text: '乙一：那张兑票我早上刚见过。' },
      { mode: 'speech', speakerId: 'clerk', speakerLabel: '柜员', text: '乙二：票号写的是辛七，面额二两。' },
      { mode: 'speech', speakerId: 'clerk', speakerLabel: '柜员', text: '乙三：对方问完价就往后巷去了。' },
      { mode: 'thought', speakerId: 'investigator', speakerLabel: '调查员', text: '甲二：把时间线对上，先留存柜员证词。' },
      { mode: 'speech', speakerId: 'clerk', speakerLabel: '柜员', text: '乙四：账页还摊在柜上，随时可以查。' },
    ],
    feedback: ['已核对柜台口供（只读演出反馈）'],
  };

  for (const [modeName, stepMs] of [['slow-settled', 1000], ['rapid-midtransition', 110]]) {
    let p = createScenePlayer(sixBeatScene, { nowMs: 0, typewriter: false });
    let now = 0;
    let prevCur = null;
    for (let b = 0; b < 6; b++) {
      const collectedPages = [];
      while (p.beatIndex === b) {
        const snap0 = getSceneBeatSnapshot(p, now, { typewriter: false, sceneBounds: bounds844, r: rMock, renderedObjects: rendered });
        const lay0 = sceneOverlayLayout(bounds844, snap0, { renderedObjects: rendered, r: rMock });
        const snapMid = getSceneBeatSnapshot(p, now + 110, { typewriter: false, sceneBounds: bounds844, r: rMock, renderedObjects: rendered });
        const layMid = sceneOverlayLayout(bounds844, snapMid, { renderedObjects: rendered, r: rMock });
        const snapEnd = getSceneBeatSnapshot(p, now + 350, { typewriter: false, sceneBounds: bounds844, r: rMock, renderedObjects: rendered });
        const layEnd = sceneOverlayLayout(bounds844, snapEnd, { renderedObjects: rendered, r: rMock });

        collectedPages.push(snap0.pageLines.join(''));
        for (const [tag, lay] of [['t0', lay0], ['mid', layMid], ['end', layEnd]]) {
          assert.equal(lay.zeroBubbleOverlap, true, `${modeName} beat ${b} ${tag} zeroBubbleOverlap`);
          assert.equal(lay.respectsRightRail, true, `${modeName} beat ${b} ${tag} respectsRightRail`);
          for (const bub of lay.bubbles) {
            assert.ok(bub.rect.x >= lay.leftFrameX, `${modeName} beat ${b} ${tag} bubble inside real HUD leftFrameX`);
          }
          const curB = lay.bubbles.find(x => x.role === 'current');
          if (sixBeatScene.beats[b].mode === 'thought') {
            assert.ok(curB.thoughtDots.length > 0, `${modeName} beat ${b} ${tag} thought dots present`);
          } else {
            assert.ok(curB.tail, `${modeName} beat ${b} ${tag} anchored speaker MUST have visible tail`);
          }
        }

        if (snap0.pageIndex === 0 && prevCur) {
          const ret0 = lay0.bubbles.find(x => x.messageId === prevCur.messageId);
          assert.ok(ret0, `${modeName} beat ${b} immediately-preceding message ${prevCur.messageId} MUST NOT vanish at t=0`);
          assert.ok(
            Math.hypot(ret0.rect.x - prevCur.rect.x, ret0.rect.y - prevCur.rect.y) <= 10,
            `${modeName} beat ${b} previous message transitions continuously without teleport`
          );
          assert.ok(Math.abs(ret0.alpha - prevCur.alpha) <= 0.02, `${modeName} beat ${b} previous alpha continuous`);
          if (b >= 2) {
            assert.equal(ret0.compressed, false, `${modeName} beat ${b} previous short line keeps full uncompressed text`);
            assert.equal(ret0.visibleText.replace(/\s+/g, ''), sixBeatScene.beats[b - 1].text.replace(/\s+/g, ''));
          }
        }

        const snapAtCut = modeName === 'rapid-midtransition' ? layMid : layEnd;
        p.lastRenderedBubbles = {
          beatIndex: b,
          map: Object.fromEntries(
            snapAtCut.bubbles.map(x => [x.beatIndex, { messageId: x.messageId, beatIndex: x.beatIndex, rect: x.rect, alpha: x.alpha }])
          ),
        };
        if (snap0.isLastPage) {
          prevCur = snapAtCut.bubbles.find(x => x.role === 'current');
        }
        now += stepMs;
        const adv = advanceScenePlayer(p, now, {
          typewriter: false,
          sceneBounds: bounds844,
          r: rMock,
          renderedObjects: rendered,
          minIntervalMs: 80,
        });
        if (adv.status === 'finished') break;
        p = adv.player;
      }
      assert.equal(
        collectedPages.join('').replace(/\s+/g, ''),
        sixBeatScene.beats[b].text.replace(/\s+/g, ''),
        `${modeName} beat ${b} page-by-page full text preserved verbatim`
      );
    }
  }
});

test('v3 prompt-driven Clue Board (3 confrontation fixtures + live field-identify) has two prompt areas, zero default links, zero in-board identity/settlement interaction, and separate exchange/return scenes', async () => {
  const loaded = await loadV04DesireEngine();
  assert.equal(loaded.ok, true);

  assert.equal(confrontationFixtures.version, 1);
  assert.equal(confrontationFixtures.samples.length, 3);
  const byId = new Map(confrontationFixtures.samples.map(s => [s.id, s]));

  const assertNoBoardSubmissionHits = (hits, label) => {
    assert.equal(
      hits.some(h => h.id.startsWith('board:id-')),
      false,
      `${label}: Clue Board must not register board:id-* identity submission hits`
    );
    assert.equal(
      hits.some(h => /confirm-identity|settle-|return-hero|agree-price|v04:settlement/.test(h.id)),
      false,
      `${label}: Clue Board must not register settlement/return/identity actions`
    );
  };

  // 1. ledger-open: two active prompt areas, zero default links, zero identity/settlement controls
  {
    const sample = byId.get('ledger-open');
    const vm = adaptV04DesireView(sample.view);
    const model = buildInvestigationBoardModel(vm.investigation, {
      position: vm.position,
      areaName: vm.area?.name,
      elapsed: vm.elapsed,
      actions: vm.actions,
      hotspots: vm.authoredHotspots,
      v03Identity: vm.v03Identity,
    });
    assert.ok(model);
    assert.equal(model.promptMode, true);
    assert.deepEqual(model.identifyActions, []);
    assert.equal(model.links.length, 1);

    const rec = makeRecorder();
    const layout = drawV04InvestigationBoard(rec.r, model, SCENE, {}, rec.hit, { laneFilter: 'all' });
    assert.equal(layout.promptMode, true);
    assert.equal(layout.laneLayouts.length, 2);
    const [idLane, accLane] = layout.laneLayouts;
    assert.equal(idLane.prompt?.question, '在哪里能找到询价人？');
    assert.equal(idLane.prompt?.hint, '到中介所问询价窗口的柜员。');
    assert.equal(accLane.prompt?.question, '辛七是谁拿来问过的？');
    assert.equal(accLane.prompt?.hint, '把辛七报给柜员，问问谁来询过价。');
    assert.ok(idLane.promptRect && inside(idLane.promptRect, idLane.rect));
    assert.ok(accLane.promptRect && inside(accLane.promptRect, accLane.rect));
    assert.equal(overlaps(idLane.promptRect, accLane.promptRect), false);
    for (const cb of accLane.cardBoxes) {
      assert.equal(overlaps(accLane.promptRect, cb.rect), false);
    }

    // Default wireless view: no selected card, no link lines, no board-link hits
    assert.equal(layout.selectedCard, null);
    assert.equal(layout.linkGeoms.length, 0);
    assert.equal(layout.activeLocalLinks.length, 0);
    assert.equal(rec.lines.length, 0);
    assert.equal(rec.hits.some(h => h.kind === 'board-link'), false);

    // Strictly read-only: no identity submission box or settlement controls
    assert.equal(layout.identityBox, null);
    assert.deepEqual(layout.identifyTargetButtons, []);
    assert.equal(layout.identifySubmitBtn, null);
    assertNoBoardSubmissionHits(rec.hits, 'ledger-open default');

    const allText = rec.texts.map(t => t.value).join('\n');
    assert.ok(allText.includes('在哪里能找到询价人？'));
    assert.ok(allText.includes('到中介所问询价窗口的柜员。'));
    assert.ok(allText.includes('辛七是谁拿来问过的？'));
    assert.ok(allText.includes('把辛七报给柜员，问问谁来询过价。'));
    assert.equal(allText.includes('身份核实提交'), false);
    assert.equal(allText.includes('印鉴'), false);
    assert.equal(allText.includes('欠二两'), false);
    assert.equal(allText.includes('短付二两'), false);

    // Selecting a keyword card reveals only its existing local links and read-only ledger sections
    const recSel = makeRecorder();
    const layoutSel = drawV04InvestigationBoard(recSel.r, model, SCENE, {}, recSel.hit, {
      laneFilter: 'all',
      selectedCardId: 'ledger-read',
    });
    assert.equal(layoutSel.linkGeoms.length, 1);
    assert.equal(layoutSel.linkGeoms[0].link.id, 'claim-page');
    assert.ok(recSel.lines.length > 0);
    assert.equal(layoutSel.detailSectionRects.length, 3);
    assert.deepEqual(layoutSel.detailSectionRects.map(s => s.section.label), ['总栏', '现银栏', '兑票栏']);
    assert.equal(layoutSel.identityBox, null);
    assertNoBoardSubmissionHits(recSel.hits, 'ledger-open selected');
  }

  // 2. Live v3 pre-identity state: confirm-identity lives ONLY on field hero hotspot; Clue Board keeps 2 prompts, 0 default links, 0 identity controls
  {
    const preIdStep = playConfrontationRoute(firstRoute.slice(0, firstRoute.indexOf('confirm-identity'))).steps.at(-1);
    const vmPre = adaptV04DesireView(preIdStep.view);
    const confirmAct = vmPre.actions.find(a => a.id === 'confirm-identity');
    assert.ok(confirmAct && !confirmAct.disabled);
    assert.equal(confirmAct.entry, 'hotspot');
    assert.equal(confirmAct.v03Type, 'interact');
    assert.equal(confirmAct.target, 'hero');
    const heroSpot = hotspots(SAFE_SCENE, vmPre, null).find(s => s.id === 'hero');
    assert.ok(heroSpot && heroSpot.actions.some(a => a.id === 'confirm-identity' && !a.disabled));

    const preModel = buildInvestigationBoardModel(vmPre.investigation, {
      position: vmPre.position,
      areaName: vmPre.area?.name,
      elapsed: vmPre.elapsed,
      actions: vmPre.actions,
      hotspots: vmPre.authoredHotspots,
      v03Identity: vmPre.v03Identity,
    });
    assert.equal(preModel.promptMode, true);
    assert.deepEqual(preModel.identifyActions, [], 'v3 Clue Board never binds field confirm-identity into board');
    assert.ok(preModel.links.length >= 2);

    const recPre = makeRecorder();
    const layoutPre = drawV04InvestigationBoard(recPre.r, preModel, SCENE, {}, recPre.hit, { laneFilter: 'all' });
    assert.equal(layoutPre.laneLayouts.length, 2);
    assert.ok(layoutPre.laneLayouts[0].promptRect && layoutPre.laneLayouts[0].prompt?.question === '两处核验齐了，怎样确认本人？');
    assert.ok(layoutPre.laneLayouts[1].promptRect && layoutPre.laneLayouts[1].prompt?.question === '谁能带原契到秤前？');
    assert.equal(layoutPre.selectedCard, null);
    assert.equal(layoutPre.linkGeoms.length, 0);
    assert.equal(recPre.lines.length, 0);
    assert.equal(layoutPre.identityBox, null);
    assert.equal(layoutPre.identifySubmitBtn, null);
    assertNoBoardSubmissionHits(recPre.hits, 'live pre-identity');
  }

  // 3. price-agreed: agreed 2-tael has no exchange/return/report; board stays wireless & read-only; agree-price scene renders cleanly
  {
    const sample = byId.get('price-agreed');
    const vm = adaptV04DesireView(sample.view);
    assert.equal(vm.phase, 'explore');
    assert.equal(vm.currentReport, null);
    assert.equal(vm.settlement, null);
    assert.equal(vm.confrontation?.phase, 'agreed');
    assert.equal(vm.confrontation?.exchange, null);
    assert.equal(vm.confrontation?.returnGate, null);
    assert.equal(vm.confrontation?.canReturn, false);

    const model = buildInvestigationBoardModel(vm.investigation, {
      position: vm.position,
      areaName: vm.area?.name,
      elapsed: vm.elapsed,
      actions: vm.actions,
      hotspots: vm.authoredHotspots,
      v03Identity: vm.v03Identity,
    });
    assert.equal(model.promptMode, true);
    assert.equal(model.links.length, 10);

    const rec = makeRecorder();
    const layout = drawV04InvestigationBoard(rec.r, model, SCENE, {}, rec.hit, { laneFilter: 'all' });
    assert.equal(layout.laneLayouts[0].prompt, null);
    assert.equal(layout.laneLayouts[0].promptRect, null);
    assert.equal(layout.laneLayouts[1].prompt?.question, '怎样按双方议定的价交割？');
    assert.equal(layout.laneLayouts[1].prompt?.hint, '在公秤提交已议定的交割。');
    assert.ok(layout.laneLayouts[1].promptRect && inside(layout.laneLayouts[1].promptRect, layout.laneLayouts[1].rect));
    assert.equal(layout.selectedCard, null);
    assert.equal(layout.linkGeoms.length, 0, 'even with 10 data links, default view renders zero links');
    assert.equal(rec.lines.length, 0);
    assert.equal(layout.identityBox, null);
    assertNoBoardSubmissionHits(rec.hits, 'price-agreed');
    assert.equal(overlaps(layout.detailMainBox, layout.detailLinksBox), false);
    const allText = rec.texts.map(t => t.value).join('\n');
    assert.ok(allText.includes('已查清'));
    assert.ok(allText.includes('怎样按双方议定的价交割？'));
    assert.equal(allText.includes('身份核实提交'), false);

    const agreePlayer = createScenePlayer(sample.scene, { nowMs: 0, typewriter: false });
    assert.deepEqual(sample.scene.beats.map(b => b.speakerId), ['investigator', 'hero', 'witch', 'hero']);
    assert.ok(sample.scene.beats[2].text.includes('我还是不认'));
    const recScene = makeRecorder();
    const drawnAgree = drawV04SceneOverlay(recScene.r, agreePlayer, SCENE, {}, recScene.hit, 0, { typewriter: false });
    assert.equal(drawnAgree.layout.clampedInsideCanvas, true);
  }

  // 4. exchange-pending-return: exchanged has no report yet, hero hotspot has 0-cost return-hero, board stays read-only, settle-two scene masks notice & anchors weigher
  {
    const sample = byId.get('exchange-pending-return');
    const vm = adaptV04DesireView(sample.view);
    assert.equal(vm.phase, 'explore');
    assert.equal(vm.currentReport, null);
    assert.equal(vm.settlement, null);
    assert.equal(vm.confrontation?.phase, 'exchanged');
    assert.equal(vm.confrontation?.canReturn, true);

    const fieldSpots = hotspots(SAFE_SCENE, vm, null);
    assert.equal(fieldSpots.length, 1);
    assert.equal(fieldSpots[0].id, 'hero');
    assert.equal(fieldSpots[0].chip?.label, '勇者 · 可送还');
    assert.deepEqual(fieldSpots[0].actions.map(a => a.id), ['return-hero']);
    assert.equal(fieldSpots[0].actions[0].disabled, false);
    assert.equal(fieldSpots[0].actions[0].cost, 0);

    const model = buildInvestigationBoardModel(vm.investigation, {
      position: vm.position,
      areaName: vm.area?.name,
      elapsed: vm.elapsed,
      actions: vm.actions,
      hotspots: vm.authoredHotspots,
      v03Identity: vm.v03Identity,
    });
    const rec = makeRecorder();
    const layout = drawV04InvestigationBoard(rec.r, model, SCENE, {}, rec.hit, { laneFilter: 'all' });
    assert.equal(layout.laneLayouts[0].prompt, null);
    assert.equal(layout.laneLayouts[1].prompt?.question, '交割完成后怎么送还？');
    assert.equal(layout.laneLayouts[1].prompt?.hint, '在秤旁找已同意的本人，确认送还。');
    assert.equal(layout.selectedCard, null);
    assert.equal(layout.linkGeoms.length, 0);
    assert.equal(rec.lines.length, 0);
    assert.equal(layout.identityBox, null);
    assertNoBoardSubmissionHits(rec.hits, 'exchange-pending-return');

    const exchPlayer = createScenePlayer(sample.scene, { nowMs: 0, typewriter: false });
    const backdrop = buildPlaybackBackdropView(vm, exchPlayer);
    assert.equal(backdrop.phase, 'explore');
    assert.equal(backdrop.notice, null);
    assert.equal(backdrop.currentReport, null);
    assert.equal(backdrop.settlement, null);
    const recWorld = makeRecorder();
    const world = drawScene(recWorld.r, SCENE, backdrop, null, 0, null, SAFE_SCENE, {});
    assert.ok(world.some(h => h.id === 'weigher') && world.some(h => h.id === 'scale') && world.some(h => h.id === 'hero'));
    for (const wIdx of [1, 3]) {
      const snap = getSceneBeatSnapshot({ ...exchPlayer, beatIndex: wIdx }, 0, { typewriter: false });
      assert.equal(snap.beat.speakerId, 'weigher');
      assert.equal(findSpeakerAnchor(world, snap.beat, 'settle-two')?.hotspotId, 'weigher');
    }
  }

  // 5. Live v3 manual return-hero produces report, masks terminal outcome during playback, and keeps exchange/return independently reviewable
  {
    const fullRun = playConfrontationRoute(firstRoute);
    const exchangedStep = fullRun.steps.at(-2);
    const returnedStep = fullRun.steps.at(-1);
    assert.equal(exchangedStep.command.actionId, 'settle-two');
    assert.equal(exchangedStep.view.report, null);
    assert.equal(returnedStep.command.actionId, 'return-hero');
    assert.equal(returnedStep.state.elapsed, exchangedStep.state.elapsed);
    assert.ok(returnedStep.view.report, 'report appears only after manual return-hero');

    const vmReturned = adaptV04DesireView(returnedStep.view);
    assert.equal(vmReturned.phase, 'complete');
    assert.ok(vmReturned.currentReport && vmReturned.settlement);
    assert.equal(returnedStep.scene.actionId, 'return-hero');
    assert.deepEqual(returnedStep.scene.beats.map(b => b.speakerId), ['investigator', 'hero']);

    const retPlayer = createScenePlayer(returnedStep.scene, {
      nowMs: 0,
      typewriter: false,
      afterSceneDialog: { kind: 'complete' },
    });
    const retBackdrop = buildPlaybackBackdropView(vmReturned, retPlayer, { priorBackdrop: null });
    assert.equal(retBackdrop.phase, 'explore');
    assert.equal(retBackdrop.notice, null);
    assert.equal(retBackdrop.currentReport, null);
    assert.equal(retBackdrop.settlement, null);

    const a1 = advanceScenePlayer(retPlayer, 300, { typewriter: false });
    assert.equal(a1.status, 'next-beat');
    const a2 = advanceScenePlayer(a1.player, 600, { typewriter: false });
    assert.equal(a2.status, 'finished');
    assert.deepEqual(a2.nextDialog, { kind: 'complete' });

    assert.equal(loaded.engine.v04Review(fullRun.state, exchangedStep.state.revision)?.actionId, 'settle-two');
    assert.equal(loaded.engine.v04Review(fullRun.state, returnedStep.state.revision)?.actionId, 'return-hero');
  }
});
