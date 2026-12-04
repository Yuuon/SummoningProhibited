import test from 'node:test';
import assert from 'node:assert/strict';
import { createRun, dispatch, view } from '../dist/game.mjs';
import { hotspots } from '../dist/scene-gl.mjs';
import { SCENE, SAFE_SCENE, LAYOUT } from '../dist/hud-gl.mjs';
import { radialMenuLayout, confirmLayout } from '../dist/ui-logic.mjs';

const act = (s, id) => dispatch(s, { type: 'act', id });
const step = (s, ids) => ids.reduce(act, s);
const identify = (s, suspectId, evidenceId) => dispatch(s, { type: 'identify', suspectId, evidenceId });
const inside = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
const overlaps = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const makeActions = n => Array.from({ length: n }, (_, i) => ({ id: 'a-' + i, label: '行动 ' + (i + 1), cost: i % 3 }));

test('radialMenuLayout keeps all items on a right-side curved arc within canvas across edge cases and long lists', () => {
  const cases = [
    { name: 'center-4', target: { x: 640, y: 360, w: 74, h: 82 }, n: 4 },
    { name: 'top-edge-6', target: { x: 480, y: 4, w: 74, h: 64 }, n: 6 },
    { name: 'bottom-edge-6', target: { x: 480, y: 748, w: 74, h: 58 }, n: 6 },
    { name: 'right-hud-overlap-4', target: { x: 994, y: 562, w: 72, h: 80 }, n: 4 },
    { name: 'extreme-right-5', target: { x: 1360, y: 360, w: 64, h: 72 }, n: 5 },
    { name: 'long-list-12', target: { x: 620, y: 390, w: 74, h: 82 }, n: 12 },
    { name: 'very-long-list-16', target: { x: 620, y: 120, w: 74, h: 82 }, n: 16 },
    { name: 'single-action', target: { x: 420, y: 310, w: 72, h: 80 }, n: 1 },
  ];

  for (const { name, target, n } of cases) {
    const layout = radialMenuLayout(target, makeActions(n), SCENE);
    assert.ok(layout, name + ' produces a layout');
    assert.equal(layout.items.length, n, name + ' preserves all actions');
    assert.ok(inside(layout.header, SCENE), name + ' header inside canvas');
    assert.ok(inside(layout.reasonBox, SCENE), name + ' reasonBox inside canvas');
    for (let i = 0; i < layout.items.length; i++) {
      const r = layout.items[i].rect;
      assert.ok(inside(r, SCENE), `${name} item ${i} inside canvas`);
      if (i > 0) {
        const prev = layout.items[i - 1].rect;
        assert.ok(r.y >= prev.y + prev.h, `${name} items ${i - 1} and ${i} do not vertically overlap`);
      }
    }
    if (n >= 3) {
      const xs = layout.items.map(it => it.rect.x);
      const mid = xs[Math.floor(n / 2)];
      assert.ok(mid > xs[0] && mid > xs[n - 1], `${name} preserves right-curving arc shape`);
    }
    if (name === 'right-hud-overlap-4') {
      assert.ok(layout.items.some(it => overlaps(it.rect, LAYOUT.right)), 'right-side radial menu may overlap right HUD');
      assert.ok(layout.items[0].rect.x > target.x + target.w, 'right-side menu stays anchored to right of hotspot');
    }
  }
  assert.equal(radialMenuLayout({ x: 500, y: 300, w: 70, h: 70 }, [], SCENE), null);
});

test('confirmLayout fits inside canvas for both dialogue and non-dialogue targets', () => {
  for (const target of [
    { x: 600, y: 580, w: 74, h: 112, dialogue: true },
    { x: 994, y: 562, w: 72, h: 80, dialogue: false },
    { x: 420, y: 310, w: 72, h: 80, dialogue: false },
  ]) {
    const c = confirmLayout({ target });
    assert.ok(inside(c.panel, SCENE));
    assert.ok(inside(c.confirm, c.panel));
    assert.ok(inside(c.cancel, c.panel));
    assert.ok(!overlaps(c.confirm, c.cancel));
  }
});

test('visible hotspots show grayed-out reasons, omit completed actions, and keep tool-only objects hidden', () => {
  // Legacy v0.1 route
  let s = createRun(0, 0);
  let targets = hotspots(SAFE_SCENE, view(s), null);
  const miya0 = targets.find(h => h.id === 'miya');
  assert.ok(!miya0.actions.some(a => a.group === 'close'), 'no handoff at Miya before identity');
  const compare0 = miya0.actions.find(a => a.id === 'compare-miya');
  assert.equal(compare0.disabled, true);
  assert.equal(compare0.posture, 'locked');
  assert.ok(compare0.disabledReason.includes('残响'));
  assert.deepEqual(compare0.meta.tools, ['回声夹']);
  assert.deepEqual(compare0.meta.consumes, [], 'clamp is non-consumed tool; no fabricated consumption');

  // Tool-only tower-echo stays hidden without clamp
  s = act(s, 'go-tower');
  assert.equal(hotspots(SAFE_SCENE, view(s), null).find(h => h.id === 'tower-echo'), undefined);
  const echoRevealed = hotspots(SAFE_SCENE, view(s), 'clamp').find(h => h.id === 'tower-echo');
  assert.ok(echoRevealed && echoRevealed.mode === 'tool');
  assert.deepEqual(echoRevealed.actions[0].meta.tools, ['回声夹']);
  assert.deepEqual(echoRevealed.actions[0].meta.consumes, []);

  // After scanning echo, tower-echo is omitted; back on square, compare-miya asks to select clamp when unselected
  s = step(s, ['scan-echo', 'go-square']);
  const miyaAfterEcho = hotspots(SAFE_SCENE, view(s), null).find(h => h.id === 'miya');
  const compareNeedSelect = miyaAfterEcho.actions.find(a => a.id === 'compare-miya');
  assert.equal(compareNeedSelect.disabled, true);
  assert.equal(compareNeedSelect.posture, 'select-tool');
  assert.ok(compareNeedSelect.disabledReason.includes('回声夹'));
  const miyaWithClamp = hotspots(SAFE_SCENE, view(s), 'clamp').find(h => h.id === 'miya');
  assert.equal(miyaWithClamp.actions.find(a => a.id === 'compare-miya').disabled, false);

  // Completed actions are omitted; once both talk-miya and compare-miya are done, miya has no remaining actions
  s = step(s, ['talk-miya', 'compare-miya']);
  assert.equal(hotspots(SAFE_SCENE, view(s), 'clamp').find(h => h.id === 'miya'), undefined);

  // The identified person exposes the blocked closing option at her own hotspot.
  s = identify(s, 'miya', 'match');
  const identifiedSpots = hotspots(SAFE_SCENE, view(s), null);
  assert.equal(identifiedSpots.some(h => h.id === 'case-table'), false);
  const miya = identifiedSpots.find(h => h.id === 'miya');
  const ideal = miya.actions.find(a => a.id === 'ideal');
  assert.equal(ideal.disabled, true);
  assert.ok(ideal.disabledReason.includes('召唤登记簿'));
  assert.deepEqual(ideal.meta.consumes, []);

  // Reform wary -> carry gauge -> pier old-lift visible with grayed-out unselected-tool & locked reasons
  let w = identify(step(createRun(0, 0, 'wary'), ['reform-copy', 'reform-witness']), 'eve', 'witness');
  const eve = hotspots(SAFE_SCENE, view(w), null).find(h => h.id === 'eve');
  const reformIdeal = eve.actions.find(a => a.id === 'ideal');
  assert.equal(reformIdeal.disabled, true);
  assert.match(reformIdeal.disabledReason, /伊芙的顾虑/);
  w = step(w, ['assist-repair', 'continue']);
  const liftUnselected = hotspots(SAFE_SCENE, view(w), null).find(h => h.id === 'old-lift');
  assert.ok(liftUnselected, 'visible old-lift with carried gauge stays interactive when gauge unselected');
  const diag = liftUnselected.actions.find(a => a.id === 'diagnose-lift');
  const ride = liftUnselected.actions.find(a => a.id === 'ride-lift');
  assert.equal(diag.disabled, true);
  assert.equal(diag.posture, 'select-tool');
  assert.ok(diag.disabledReason.includes('旁通标尺'));
  assert.deepEqual(diag.meta.tools, ['旁通标尺']);
  assert.deepEqual(diag.meta.consumes, []);
  assert.equal(ride.disabled, true);
  assert.ok(ride.disabledReason.includes('旧货梯已校准'));

  // Without gauge (refill), old-lift is completely absent
  const withoutGauge = step(identify(step(createRun(0, 0, 'wary'), ['reform-copy', 'reform-witness']), 'eve', 'witness'), ['assist-repair', 'refill']);
  assert.equal(hotspots(SAFE_SCENE, view(withoutGauge), null).find(h => h.id === 'old-lift'), undefined);
});

test('radialMenuLayout accommodates longest wary closure label and 2-line fallback for future long labels', () => {
  // Wary closure (both locked and active) has 13-char label '隔离回路，不登记去向，送返' + '5 时'
  const waryLocked = identify(step(createRun(0, 0, 'wary'), ['reform-copy', 'reform-witness']), 'eve', 'witness');
  const waryReady = step(waryLocked, ['reform-wish', 'go-control', 'reform-condition', 'go-works']);
  for (const [state, disabled] of [[waryLocked, true], [waryReady, false]]) {
    const eve = hotspots(SAFE_SCENE, view(state), null).find(h => h.id === 'eve');
    const layout = radialMenuLayout(eve, eve.actions, SCENE);
    const idealItem = layout.items.find(it => it.action.id === 'ideal');
    assert.ok(idealItem && inside(idealItem.rect, SCENE));
    assert.equal(idealItem.action.disabled, disabled);
    assert.equal(idealItem.action.label, '隔离回路，不登记去向，送返');
    assert.equal(idealItem.action.cost, 5);
    // 195px measured label + >=48px cost/padding reserve must fit without clipping
    assert.ok(idealItem.rect.w >= 260, 'wary closure row widens for longest label + cost column');
    assert.ok(idealItem.rect.w - 58 >= 195, 'label column leaves room for 195px label before 5 时');
  }

  // Future very long label falls back to 2-line row height while staying inside canvas
  const futureLong = [
    { id: 'long-1', label: '这是一条用于测试超长换行的未来自定义行动描述文本', cost: 5 },
    { id: 'short-2', label: '常规确认', cost: 1 },
    { id: 'short-3', label: '立即返回', cost: 0 },
  ];
  const longLayout = radialMenuLayout({ x: 994, y: 562, w: 72, h: 80 }, futureLong, SCENE);
  assert.ok(longLayout.items[0].rect.h >= 48, 'future long label allocates 2-line height');
  for (const it of longLayout.items) assert.ok(inside(it.rect, SCENE));
  assert.ok(longLayout.items[1].rect.x > longLayout.items[0].rect.x, 'arc curve preserved with wider rows');
});
