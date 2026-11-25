import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';

import { STORAGE_KEY, saveKeyForProfile, loadSave, createRun, dispatch } from '../dist/game.mjs';
import { buildAllPixelAssets, PIXEL_MANIFEST } from '../dist/pixel/assets.mjs';
import { computeLayout, hitTest, rectsOverlap, exportDebugRegions } from '../dist/layout.mjs';
import {
  createController,
  SHARED_SETTINGS_KEY,
  LEGACY_EXPERIMENTAL_SETTINGS_KEY,
  homeMarkerKey,
  readSettings,
  writeSettings,
  buildSyncedUrl,
} from '../dist/ui-state.mjs';
import { WebGLPixelRenderer } from '../dist/gl-renderer.mjs';
import { encodePngRgba } from '../scripts/generate-pixel-pngs.mjs';

function makeMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: k => { map.delete(k); },
    dump: () => Object.fromEntries(map.entries()),
  };
}

const centerOf = rect => ({ x: Math.round(rect.x + rect.w / 2), y: Math.round(rect.y + rect.h / 2) });

function clickRect(ctrl, rect, W = 1280, H = 720) {
  const layout = computeLayout(W, H, ctrl.getView(), ctrl.state);
  const pt = centerOf(rect);
  const hit = hitTest(layout, pt.x, pt.y);
  ctrl.handleHit(hit);
  return { layout, hit };
}

function clickButton(ctrl, btnId, W = 1280, H = 720) {
  const layout = computeLayout(W, H, ctrl.getView(), ctrl.state);
  const btn = layout.overlay?.buttons?.find(b => b.id === btnId);
  assert.ok(btn, `Expected button ${btnId} in overlay ${layout.overlay?.kind}`);
  return clickRect(ctrl, btn.rect, W, H);
}

function clickHotspot(ctrl, hotspotId, W = 1280, H = 720) {
  const layout = computeLayout(W, H, ctrl.getView(), ctrl.state);
  const hs = layout.hotspots.find(h => h.id === hotspotId);
  assert.ok(hs, `Expected hotspot ${hotspotId} in area ${ctrl.getView()?.area?.id}`);
  return clickRect(ctrl, hs.rect, W, H);
}

function hashBytes(u8) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < u8.length; i += 7) {
    h ^= u8[i];
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

test('native pixel assets have exact integer grids, distinct scenes/portraits, and valid PNG export', () => {
  const assets = buildAllPixelAssets();
  const sceneHashes = new Set();
  for (const id of PIXEL_MANIFEST.scenes) {
    const a = assets[id];
    assert.equal(a.width, 320, `${id} width`);
    assert.equal(a.height, 180, `${id} height`);
    assert.equal(a.rgba.length, 320 * 180 * 4);
    // Scenes must be opaque and rich (many distinct RGB colors)
    const paletteSet = new Set();
    for (let i = 0; i < a.rgba.length; i += 4) {
      assert.equal(a.rgba[i + 3], 255, `${id} should be opaque`);
      paletteSet.add((a.rgba[i] << 16) | (a.rgba[i + 1] << 8) | a.rgba[i + 2]);
    }
    assert.ok(paletteSet.size >= 10, `${id} should have rich multi-material palette, got ${paletteSet.size}`);
    sceneHashes.add(hashBytes(a.rgba));
  }
  assert.equal(sceneHashes.size, PIXEL_MANIFEST.scenes.length, 'Every area scene (+ dusk variant) must be unique');

  // Protagonist portraits: 64x128 with transparent backdrop AND cropped legs touching bottom row y=127
  const portHashes = new Set();
  for (const id of PIXEL_MANIFEST.portraits) {
    const p = assets[id];
    assert.equal(p.width, 64);
    assert.equal(p.height, 128);
    assert.equal(p.rgba[3], 0, `${id} top-left corner should be transparent`);
    let bottomOpaque = 0;
    for (let x = 0; x < 64; x++) {
      if (p.rgba[(127 * 64 + x) * 4 + 3] > 0) bottomOpaque++;
    }
    assert.ok(bottomOpaque >= 12, `${id} legs should be cleanly cropped at bottom edge`);
    portHashes.add(hashBytes(p.rgba));
  }
  assert.equal(portHashes.size, 3, 'All 3 health portraits must be visually distinct');

  // Briefcase item native grids: clamp 32x16 (2x1), others 16x16 (1x1), umbrella 48x18
  assert.equal(assets.item_clamp.width, 32);
  assert.equal(assets.item_clamp.height, 16);
  for (const id of ['item_key', 'item_lockpick', 'item_gauge']) {
    assert.equal(assets[id].width, 16);
    assert.equal(assets[id].height, 16);
  }
  assert.equal(assets.hud_umbrella.width, 48);
  assert.equal(assets.hud_umbrella.height, 18);

  // PNG encoder produces genuine valid 1x PNGs whose IDAT decompresses back identically
  const sample = assets.scene_works;
  const png = encodePngRgba(sample.width, sample.height, sample.rgba);
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(png.subarray(12, 16).toString('ascii'), 'IHDR');
  assert.equal(png.readUInt32BE(16), 320);
  assert.equal(png.readUInt32BE(20), 180);
  const idatLen = png.readUInt32BE(33);
  assert.equal(png.subarray(37, 41).toString('ascii'), 'IDAT');
  const inflated = inflateSync(png.subarray(41, 41 + idatLen));
  assert.equal(inflated.length, (320 * 4 + 1) * 180);
  assert.equal(inflated[0], 0); // filter none
  assert.deepEqual([...inflated.subarray(1, 17)], [...sample.rgba.subarray(0, 16)]);
});

test('layout invariants: no HUD/portrait obstruction, umbrella above 3x3 briefcase, hidden/tool clue rules', () => {
  const storage = makeMemoryStorage();
  const ctrl = createController({ storage });
  ctrl.startNewRun('justice', 0);

  for (const [W, H] of [[1280, 720], [1024, 600], [800, 600], [1440, 900]]) {
    const l = computeLayout(W, H, ctrl.getView(), ctrl.state);
    assert.ok(l.hud && l.portraitRect && l.stageRect);
    // Umbrella strictly above 3x3 briefcase
    assert.ok(l.hud.umbrellaBtn.y + l.hud.umbrellaBtn.h <= l.hud.briefcaseRect.y, `Umbrella above briefcase at ${W}x${H}`);
    assert.equal(l.hud.briefcaseCells.length, 9, '3x3 briefcase grid');
    const clampEntry = l.hud.briefcaseItems.find(i => i.item.id === 'clamp');
    assert.equal(clampEntry.w, 2);
    assert.equal(clampEntry.h, 1);

    // Zero overlap between any hotspot/nameplate and HUD/portrait/top/bottom bars
    for (const hs of l.hotspots) {
      for (const box of [hs.rect, hs.labelRect]) {
        assert.ok(!rectsOverlap(box, l.portraitRect), `${hs.id} overlaps portrait at ${W}x${H}`);
        assert.ok(!rectsOverlap(box, l.hud.frame), `${hs.id} overlaps HUD at ${W}x${H}`);
        assert.ok(!rectsOverlap(box, l.topBarRect), `${hs.id} overlaps top bar at ${W}x${H}`);
        assert.ok(!rectsOverlap(box, l.bottomBarRect), `${hs.id} overlaps bottom bar at ${W}x${H}`);
      }
    }
    // Debug export is save-free and contains hit geometry
    const dbg = exportDebugRegions(l);
    assert.equal(dbg.hotspots.length, l.hotspots.length);
    assert.ok(!Object.hasOwn(dbg, 'save') && !Object.hasOwn(dbg, 'storage'));
  }

  // H toggles HUD & portrait without spending time (keyboard only, no HUD toggle button)
  const timeBeforeH = ctrl.getView().time;
  assert.equal(ctrl.handleKey('h'), true);
  const hiddenLayout = computeLayout(1280, 720, ctrl.getView(), ctrl.state);
  assert.equal(hiddenLayout.hud, null);
  assert.equal(hiddenLayout.portraitRect, null);
  assert.equal(ctrl.getView().time, timeBeforeH);
  assert.equal(ctrl.handleKey('H'), true);
  assert.ok(computeLayout(1280, 720, ctrl.getView(), ctrl.state).hud !== null);

  // Move to control room: verify tool clue (reform-echo) is hidden until clamp selected
  clickHotspot(ctrl, 'control-door');
  clickButton(ctrl, 'act:go-control');
  assert.equal(ctrl.getView().area.id, 'control');

  let l = computeLayout(1280, 720, ctrl.getView(), ctrl.state);
  let echo = l.hotspots.find(h => h.id === 'reform-echo');
  assert.equal(echo.mode, 'tool');
  assert.equal(echo.revealed, false);
  assert.equal(echo.clickable, false);
  assert.equal(echo.showLabel, false);
  assert.equal(echo.showCursor, false);

  // Select clamp in 3x3 briefcase -> reveals reform-echo!
  const clampItem = l.hud.briefcaseItems.find(i => i.item.id === 'clamp');
  clickRect(ctrl, clampItem.rect);
  assert.equal(ctrl.state.selectedItemId, 'clamp');
  l = computeLayout(1280, 720, ctrl.getView(), ctrl.state);
  echo = l.hotspots.find(h => h.id === 'reform-echo');
  assert.equal(echo.revealed, true);
  assert.equal(echo.clickable, true);
  assert.equal(echo.showLabel, true);
  assert.equal(echo.showCursor, true);

  // Open confirm modal on reform-echo, then CANCEL -> zero time spent!
  const tBeforeCancel = ctrl.getView().time;
  clickRect(ctrl, echo.rect);
  assert.equal(ctrl.state.modal, 'hotspot');
  clickButton(ctrl, 'modal:close');
  assert.equal(ctrl.state.modal, 'none');
  assert.equal(ctrl.getView().time, tBeforeCancel);
});

test('full UI route: Reform justice S-rank -> resupply confirm -> Ferry completion & wallet persistence', () => {
  const storage = makeMemoryStorage();
  const ctrl = createController({ storage });

  // Launch from Title screen via actual button coordinates
  clickButton(ctrl, 'title:new:justice:0');
  assert.equal(ctrl.state.screen, 'play');
  assert.equal(ctrl.getView().title, '改革：泵站的新规');

  // Umbrella opens tactical categories without costing time
  const l0 = computeLayout(1280, 720, ctrl.getView(), ctrl.state);
  clickRect(ctrl, l0.hud.umbrellaBtn);
  assert.equal(ctrl.state.modal, 'umbrella');
  clickButton(ctrl, 'modal:close');
  assert.equal(ctrl.getView().time, 30);

  // Collect 2 independent facts (arrival-copy + witness) + Eve's wish + condition in control
  clickHotspot(ctrl, 'reform-copy');
  clickButton(ctrl, 'act:reform-copy');
  clickHotspot(ctrl, 'reform-witness');
  clickButton(ctrl, 'act:reform-witness');
  clickHotspot(ctrl, 'eve');
  clickButton(ctrl, 'act:reform-wish');
  clickHotspot(ctrl, 'control-door');
  clickButton(ctrl, 'act:go-control');
  clickHotspot(ctrl, 'reform-condition');
  clickButton(ctrl, 'act:reform-condition');
  clickHotspot(ctrl, 'works-door');
  clickButton(ctrl, 'act:go-works');

  // Open Dossier, select witness fact + Eve, submit identity (NO closure button in Dossier!)
  const lHud = computeLayout(1280, 720, ctrl.getView(), ctrl.state);
  clickRect(ctrl, lHud.hud.dossierBtn);
  const lDos = computeLayout(1280, 720, ctrl.getView(), ctrl.state);
  assert.ok(!lDos.overlay.buttons.some(b => b.id.startsWith('act:ideal')), 'Closure must happen in scene, not dossier');
  const witCard = lDos.overlay.evidenceCards.find(c => c.id === 'witness');
  clickRect(ctrl, witCard.rect);
  clickButton(ctrl, 'dossier:suspect:eve');
  clickButton(ctrl, 'dossier:submit');
  assert.equal(ctrl.getView().identity, 'eve');
  clickButton(ctrl, 'modal:close');

  // Now scene closing desk (case-table) is live -> pick ideal S-rank closure
  clickHotspot(ctrl, 'case-table');
  clickButton(ctrl, 'act:ideal');
  assert.equal(ctrl.getView().phase, 'resupply');
  assert.equal(ctrl.getView().currentReport.grade, 'S');

  // Resupply requires explicit confirmation before applying
  clickButton(ctrl, 'resupply:pick:exchange');
  assert.equal(ctrl.state.resupplyConfirmId, 'exchange');
  assert.equal(ctrl.getView().phase, 'resupply');
  clickButton(ctrl, 'resupply:cancel');
  assert.equal(ctrl.state.resupplyConfirmId, null);
  clickButton(ctrl, 'resupply:pick:exchange');
  clickButton(ctrl, 'resupply:commit:exchange');

  // Entered Case 2 (Ferry) with clamp + lockpick
  assert.equal(ctrl.getView().title, '渡口的误召');
  assert.deepEqual(ctrl.getView().items.map(i => i.id), ['clamp', 'lockpick']);

  // Complete Ferry via store echo + shipwright compare + wish + ideal
  clickHotspot(ctrl, 'store-door');
  clickButton(ctrl, 'act:go-store');
  const lStore = computeLayout(1280, 720, ctrl.getView(), ctrl.state);
  clickRect(ctrl, lStore.hud.briefcaseItems.find(i => i.item.id === 'clamp').rect);
  clickHotspot(ctrl, 'store-echo');
  clickButton(ctrl, 'act:scan-echo');
  clickHotspot(ctrl, 'pier-door');
  clickButton(ctrl, 'act:go-pier');
  const lPier = computeLayout(1280, 720, ctrl.getView(), ctrl.state);
  clickRect(ctrl, lPier.hud.briefcaseItems.find(i => i.item.id === 'clamp').rect);
  clickHotspot(ctrl, 'shipwright');
  clickButton(ctrl, 'act:compare-shipwright');
  clickHotspot(ctrl, 'shipwright');
  clickButton(ctrl, 'act:talk-shipwright');

  clickRect(ctrl, computeLayout(1280, 720, ctrl.getView(), ctrl.state).hud.dossierBtn);
  const dFerry = computeLayout(1280, 720, ctrl.getView(), ctrl.state);
  clickRect(ctrl, dFerry.overlay.evidenceCards.find(c => c.id === 'match').rect);
  clickButton(ctrl, 'dossier:suspect:shipwright');
  clickButton(ctrl, 'dossier:submit');
  clickButton(ctrl, 'modal:close');

  clickHotspot(ctrl, 'pier-close');
  clickButton(ctrl, 'act:ideal');
  assert.equal(ctrl.getView().phase, 'complete');
  assert.equal(ctrl.getView().award, 8);
  assert.equal(ctrl.getView().wallet, 8);

  // Verify persisted under exact engine save key and survives reload
  const raw = storage.getItem(saveKeyForProfile('justice'));
  assert.ok(loadSave(raw));
  assert.equal(loadSave(raw).wallet, 8);
});

test('Reform wary assist-repair -> gauge -> calibrated old-lift route in Ferry + legacy hidden clues & abandon', () => {
  const storage = makeMemoryStorage();
  const ctrl = createController({ storage });

  // Wary profile -> assist-repair grants gauge -> carry to Ferry -> calibrate & ride old-lift
  ctrl.startNewRun('wary', 0);
  clickHotspot(ctrl, 'reform-copy'); clickButton(ctrl, 'act:reform-copy');
  clickHotspot(ctrl, 'reform-witness'); clickButton(ctrl, 'act:reform-witness');
  ctrl.state.modal = 'dossier';
  ctrl.state.dossierEvidenceId = 'witness';
  ctrl.state.dossierSuspectId = 'eve';
  ctrl.submitIdentity();
  ctrl.state.modal = 'none';
  clickHotspot(ctrl, 'case-table');
  clickButton(ctrl, 'act:assist-repair');
  assert.ok(ctrl.getView().items.some(i => i.id === 'gauge'));
  clickButton(ctrl, 'resupply:pick:continue');
  clickButton(ctrl, 'resupply:commit:continue');

  // Pier should display authored old-lift hotspot when carrying gauge!
  const lPier = computeLayout(1280, 720, ctrl.getView(), ctrl.state);
  const lift = lPier.hotspots.find(h => h.id === 'old-lift');
  assert.ok(lift, 'old-lift hotspot should appear when carrying gauge');
  const gaugeSlot = lPier.hud.briefcaseItems.find(i => i.item.id === 'gauge');
  clickRect(ctrl, gaugeSlot.rect);
  clickRect(ctrl, lift.rect);
  clickButton(ctrl, 'act:diagnose-lift');
  clickHotspot(ctrl, 'old-lift');
  clickButton(ctrl, 'act:ride-lift');
  assert.equal(ctrl.getView().area.id, 'store');

  // Legacy v0.1 Seed 1: verify hidden clues (office-key & square-board) have no cursor/label yet are clickable!
  ctrl.startNewRun('legacy', 1);
  assert.ok(loadSave(storage.getItem(STORAGE_KEY)), 'Uses exact v0.1 STORAGE_KEY');
  const lSq = computeLayout(1280, 720, ctrl.getView(), ctrl.state);
  const board = lSq.hotspots.find(h => h.id === 'square-board');
  assert.ok(board);
  assert.equal(board.mode, 'hidden');
  assert.equal(board.showCursor, false);
  assert.equal(board.showLabel, false);
  const boardHit = hitTest(lSq, centerOf(board.rect).x, centerOf(board.rect).y);
  assert.equal(boardHit.type, 'hotspot');
  assert.equal(boardHit.id, 'square-board');
  assert.equal(boardHit.cursor, false);

  // Go to office -> hidden office-key clickable without highlight/cursor
  clickHotspot(ctrl, 'office-door');
  clickButton(ctrl, 'act:go-office');
  const lOff = computeLayout(1280, 720, ctrl.getView(), ctrl.state);
  const keyHs = lOff.hotspots.find(h => h.id === 'office-key');
  assert.equal(keyHs.mode, 'hidden');
  assert.equal(keyHs.showCursor, false);
  clickRect(ctrl, keyHs.rect);
  clickButton(ctrl, 'act:take-key');
  assert.ok(ctrl.getView().items.some(i => i.id === 'key'));

  // Abandon via menu (M) requires confirmation and preserves settled wallet
  ctrl.state.gameState = { ...ctrl.state.gameState, wallet: 11 };
  ctrl.handleKey('m');
  assert.equal(ctrl.state.modal, 'menu');
  clickButton(ctrl, 'menu:abandon-ask');
  assert.equal(ctrl.state.modal, 'abandon');
  clickButton(ctrl, 'abandon:confirm');
  assert.equal(ctrl.state.screen, 'title');
  assert.equal(storage.getItem(STORAGE_KEY), null);
  assert.equal(ctrl.state.saveSummaries.legacy.wallet, 11, 'Settled wallet preserved after abandon');
});

test('shared settings compatibility (reducedMotion), ?reform query launch/restore, and :home pause marker', () => {
  // 1. Shared key summoning-prototype-v01:settings with field reducedMotion takes priority
  const s1 = makeMemoryStorage({
    [SHARED_SETTINGS_KEY]: JSON.stringify({ reducedMotion: true, extra: 42 }),
    [LEGACY_EXPERIMENTAL_SETTINGS_KEY]: JSON.stringify({ reduceMotion: false }),
  });
  assert.equal(readSettings(s1).reduceMotion, true);
  writeSettings(s1, { reduceMotion: false });
  const parsedShared = JSON.parse(s1.getItem(SHARED_SETTINGS_KEY));
  assert.equal(parsedShared.reducedMotion, false);
  assert.equal(parsedShared.extra, 42, 'Preserves unrelated fields on shared settings key');

  // 2. Experimental key migrates to shared key with reducedMotion field
  const s2 = makeMemoryStorage({
    [LEGACY_EXPERIMENTAL_SETTINGS_KEY]: JSON.stringify({ reduceMotion: true }),
  });
  assert.equal(readSettings(s2).reduceMotion, true);
  assert.equal(JSON.parse(s2.getItem(SHARED_SETTINGS_KEY)).reducedMotion, true);
  assert.equal(s2.getItem(LEGACY_EXPERIMENTAL_SETTINGS_KEY), null);

  // 3. ?reform=justice with no save launches directly into justice
  const s3 = makeMemoryStorage();
  const cLaunch = createController({ storage: s3, search: '?reform=justice' });
  assert.equal(cLaunch.state.screen, 'play');
  assert.equal(cLaunch.state.profile, 'justice');
  assert.equal(cLaunch.getView().reform, 'justice');
  assert.equal(cLaunch.getView().area.id, 'works');

  // 4. ?reform=wary with an existing save restores it WITHOUT erasing progress
  const progressed = dispatch(createRun(0, 5, 'wary'), { type: 'act', id: 'go-control' });
  const s4 = makeMemoryStorage({
    [saveKeyForProfile('wary')]: JSON.stringify(progressed),
  });
  const cRestore = createController({ storage: s4, search: '?reform=wary' });
  assert.equal(cRestore.state.screen, 'play');
  assert.equal(cRestore.getView().area.id, 'control');
  assert.equal(cRestore.getView().time, 29);
  assert.equal(cRestore.getView().wallet, 5);

  // 5. Save & return to title sets :home pause marker; reloading ?reform=wary keeps Title & preserves save + :home
  cRestore.handleKey('m');
  clickButton(cRestore, 'menu:save-title');
  assert.equal(cRestore.state.screen, 'title');
  assert.ok(s4.getItem(homeMarkerKey('wary')), 'menu:save-title writes :home pause marker');
  assert.ok(loadSave(s4.getItem(saveKeyForProfile('wary'))), 'saved game preserved');

  const cPausedReload = createController({ storage: s4, search: '?reform=wary' });
  assert.equal(cPausedReload.state.screen, 'title', 'Respects :home pause marker on ?reform=wary');
  assert.ok(s4.getItem(homeMarkerKey('wary')), 'Does not erase :home marker');
  assert.equal(loadSave(s4.getItem(saveKeyForProfile('wary'))).area, 'control', 'Does not erase saved game');

  // 6. Plain / shows new title choices without erasing saved game or :home marker
  const cPlain = createController({ storage: s4, search: '' });
  assert.equal(cPlain.state.screen, 'title');
  assert.ok(s4.getItem(homeMarkerKey('wary')));
  assert.equal(loadSave(s4.getItem(saveKeyForProfile('wary'))).area, 'control');

  // Continuing from title clears :home and resumes saved progress
  clickButton(cPlain, 'title:continue:wary');
  assert.equal(cPlain.state.screen, 'play');
  assert.equal(cPlain.getView().area.id, 'control');
  assert.equal(s4.getItem(homeMarkerKey('wary')), null);
});

test('WebGL renderer context loss/restoration recreates all NEAREST native pixel textures identically', () => {
  let lost = false;
  let texCounter = 0;
  let drawCalls = 0;
  const uploads = [];
  const texFilters = new Map();
  let boundTex = null;

  const mockGl = {
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    TEXTURE_2D: 0x0de1,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    NEAREST: 0x2600,
    LINEAR: 0x2601,
    CLAMP_TO_EDGE: 0x812f,
    RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401,
    BLEND: 0x0be2,
    SRC_ALPHA: 0x0302,
    ONE_MINUS_SRC_ALPHA: 0x0303,
    ARRAY_BUFFER: 0x8892,
    STREAM_DRAW: 0x88e0,
    FLOAT: 0x1406,
    TRIANGLES: 0x0004,
    COLOR_BUFFER_BIT: 0x4000,
    isContextLost: () => lost,
    createShader: () => ({}),
    shaderSource: () => {},
    compileShader: () => {},
    getShaderParameter: () => true,
    createProgram: () => ({ id: ++texCounter }),
    attachShader: () => {},
    linkProgram: () => {},
    getProgramParameter: () => true,
    getAttribLocation: () => 0,
    getUniformLocation: () => ({}),
    createBuffer: () => ({ id: ++texCounter }),
    createTexture: () => ({ id: ++texCounter }),
    bindTexture: (_t, tex) => { boundTex = tex; },
    texParameteri: (_t, pname, param) => {
      if (!texFilters.has(boundTex)) texFilters.set(boundTex, {});
      texFilters.get(boundTex)[pname] = param;
    },
    texImage2D: (_t, _l, _i, w, h, _b, _f, _ty, data) => {
      uploads.push({ tex: boundTex, w, h, bytes: data ? new Uint8Array(data) : null });
    },
    enable: () => {},
    blendFunc: () => {},
    viewport: () => {},
    useProgram: () => {},
    uniform2f: () => {},
    uniform1i: () => {},
    uniform4fv: () => {},
    clearColor: () => {},
    clear: () => {},
    bindBuffer: () => {},
    bufferData: () => {},
    enableVertexAttribArray: () => {},
    vertexAttribPointer: () => {},
    drawArrays: () => { drawCalls++; },
  };
  const mockCanvas = { width: 1280, height: 720, getContext: () => mockGl };

  const renderer = new WebGLPixelRenderer(mockCanvas);
  const initialCount = renderer.pixelTextures.size;
  const initialUploads = uploads.slice();
  assert.ok(initialCount >= 28);
  // Every native pixel texture uses gl.NEAREST min & mag
  for (const entry of renderer.pixelTextures.values()) {
    const f = texFilters.get(entry.tex);
    assert.equal(f[mockGl.TEXTURE_MIN_FILTER], mockGl.NEAREST);
    assert.equal(f[mockGl.TEXTURE_MAG_FILTER], mockGl.NEAREST);
  }

  // Open an active run + modal before context loss
  const ctrl = createController({ storage: makeMemoryStorage() });
  ctrl.startNewRun('justice', 0);
  ctrl.state.modal = 'dossier';
  const layout = computeLayout(1280, 720, ctrl.getView(), ctrl.state);

  // Simulate context loss: render pauses, zero draw calls issued, save & modal intact
  lost = true;
  renderer.handleContextLost();
  assert.equal(renderer.isLost(), true);
  assert.equal(renderer.pixelTextures.size, 0);
  drawCalls = 0;
  assert.equal(renderer.render(layout, ctrl.getView(), ctrl.state, 0), false);
  assert.equal(drawCalls, 0);
  assert.equal(ctrl.state.modal, 'dossier');
  assert.equal(ctrl.getView().time, 30);

  // Simulate context restoration: all GPU resources & NEAREST native pixel textures rebuilt identically
  uploads.length = 0;
  lost = false;
  renderer.handleContextRestored();
  assert.equal(renderer.isLost(), false);
  assert.equal(renderer.pixelTextures.size, initialCount);
  assert.equal(uploads.length, initialUploads.length);
  for (let i = 0; i < uploads.length; i++) {
    assert.equal(uploads[i].w, initialUploads[i].w);
    assert.equal(uploads[i].h, initialUploads[i].h);
    assert.deepEqual(uploads[i].bytes, initialUploads[i].bytes);
    const f = texFilters.get(uploads[i].tex);
    assert.equal(f[mockGl.TEXTURE_MIN_FILTER], mockGl.NEAREST);
    assert.equal(f[mockGl.TEXTURE_MAG_FILTER], mockGl.NEAREST);
  }
  assert.equal(renderer.render(layout, ctrl.getView(), ctrl.state, 0), true);
  assert.ok(drawCalls > 0);
  assert.equal(ctrl.state.modal, 'dossier', 'Modal preserved across context loss/restoration');
});

const insideViewport = (rect, W, H) =>
  !!rect && rect.x >= 0 && rect.y >= 0 && rect.x + rect.w <= W && rect.y + rect.h <= H;

test('narrow (390x844) and short (844x390) viewports keep HUD/luggage inside viewport and witness/Eve clickable with zero overlap', () => {
  const storage = makeMemoryStorage();
  const ctrl = createController({ storage });
  ctrl.startNewRun('justice', 0);

  for (const [W, H, expectedMode] of [[390, 844, 'narrow'], [844, 390, 'short']]) {
    const l = computeLayout(W, H, ctrl.getView(), ctrl.state);
    assert.equal(l.layoutMode, expectedMode);
    assert.ok(l.hud && l.portraitRect && l.stageRect && l.topBarRect && l.bottomBarRect);

    // Menu, portrait, HUD frame, umbrella, briefcase, and all 9 luggage slots stay strictly within viewport
    assert.ok(insideViewport(l.hud.menuBtn, W, H), `menuBtn inside ${W}x${H}`);
    assert.ok(insideViewport(l.hud.frame, W, H), `hud.frame inside ${W}x${H}`);
    assert.ok(insideViewport(l.hud.clockRect, W, H), `clockRect inside ${W}x${H}`);
    assert.ok(insideViewport(l.hud.minimapRect, W, H), `minimapRect inside ${W}x${H}`);
    assert.ok(insideViewport(l.hud.umbrellaBtn, W, H), `umbrellaBtn inside ${W}x${H}`);
    assert.ok(insideViewport(l.hud.briefcaseRect, W, H), `briefcaseRect inside ${W}x${H}`);
    assert.ok(insideViewport(l.portraitRect, W, H), `portraitRect inside ${W}x${H}`);
    assert.ok(l.hud.umbrellaBtn.y + l.hud.umbrellaBtn.h <= l.hud.briefcaseRect.y, `umbrella above briefcase at ${W}x${H}`);
    assert.equal(l.hud.briefcaseCells.length, 9);
    for (const cell of l.hud.briefcaseCells) {
      assert.ok(insideViewport(cell.rect, W, H), `briefcase cell (${cell.row},${cell.col}) inside ${W}x${H}`);
    }
    for (const item of l.hud.briefcaseItems) {
      assert.ok(insideViewport(item.rect, W, H), `briefcase item ${item.item.id} inside ${W}x${H}`);
    }

    // Top-right menu button is directly hittable without keyboard
    const menuHit = hitTest(l, centerOf(l.hud.menuBtn).x, centerOf(l.hud.menuBtn).y);
    assert.equal(menuHit?.id, 'hud:menu', `menu clickable at ${W}x${H}`);

    // Every hotspot (including reform-witness & eve) and its nameplate are clear of HUD, portrait, bars & directly hittable
    for (const hs of l.hotspots) {
      for (const box of [hs.rect, hs.labelRect]) {
        assert.ok(insideViewport(box, W, H), `${hs.id} inside ${W}x${H}`);
        assert.ok(!rectsOverlap(box, l.hud.frame), `${hs.id} clear of hud.frame at ${W}x${H}`);
        assert.ok(!rectsOverlap(box, l.hud.menuBtn), `${hs.id} clear of menuBtn at ${W}x${H}`);
        assert.ok(!rectsOverlap(box, l.portraitRect), `${hs.id} clear of portrait at ${W}x${H}`);
        assert.ok(!rectsOverlap(box, l.topBarRect), `${hs.id} clear of topBar at ${W}x${H}`);
        assert.ok(!rectsOverlap(box, l.bottomBarRect), `${hs.id} clear of bottomBar at ${W}x${H}`);
      }
    }

    for (const keyId of ['reform-witness', 'eve']) {
      const hs = l.hotspots.find(h => h.id === keyId);
      assert.ok(hs, `${keyId} present at ${W}x${H}`);
      const hitBody = hitTest(l, centerOf(hs.rect).x, centerOf(hs.rect).y);
      assert.equal(hitBody?.type, 'hotspot');
      assert.equal(hitBody?.id, keyId, `${keyId} sprite directly clickable at ${W}x${H}`);
      const hitLbl = hitTest(l, centerOf(hs.labelRect).x, centerOf(hs.labelRect).y);
      assert.equal(hitLbl?.type, 'hotspot');
      assert.equal(hitLbl?.id, keyId, `${keyId} label directly clickable at ${W}x${H}`);
    }
  }
});

test('storage QuotaExceededError keeps live in-memory progress, blocks leaving until save + :home succeed, and recovers', () => {
  let failWrites = false;
  let failHomeOnly = false;
  const backing = makeMemoryStorage();
  const flakyStorage = {
    getItem: k => backing.getItem(k),
    setItem: (k, v) => {
      if (failWrites || (failHomeOnly && k.endsWith(':home'))) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      backing.setItem(k, v);
    },
    removeItem: k => {
      if (failWrites) throw new Error('QuotaExceededError');
      backing.removeItem(k);
    },
  };

  const ctrl = createController({ storage: flakyStorage });
  ctrl.startNewRun('justice', 0);

  // Trigger storage write failure right before an action that spends time
  failWrites = true;
  clickHotspot(ctrl, 'reform-copy');
  clickButton(ctrl, 'act:reform-copy');
  assert.equal(ctrl.state.screen, 'play');
  assert.equal(ctrl.getView().time, 28, 'Exact post-dispatch time kept in memory');
  assert.ok(ctrl.getView().evidence.some(e => e.id === 'arrival-copy'), 'Exact post-dispatch evidence kept in memory');
  assert.equal(ctrl.state.saveError, true);
  assert.ok(ctrl.state.toast.length > 0, 'Visible storage failure message shown');

  // Attempt save-and-return while storage throws: MUST NOT leave live scene or lose progress!
  ctrl.handleKey('m');
  assert.equal(ctrl.state.modal, 'menu');
  clickButton(ctrl, 'menu:save-title');
  assert.equal(ctrl.state.screen, 'play', 'Must remain in live scene when save fails');
  assert.equal(ctrl.getView().time, 28, 'In-memory progress preserved');
  assert.equal(ctrl.state.saveError, true);

  // Allow main save write, but fail ONLY the :home pause marker write -> STILL must not leave!
  failWrites = false;
  failHomeOnly = true;
  clickButton(ctrl, 'menu:save-title');
  assert.equal(ctrl.state.screen, 'play', 'Must remain in live scene when :home marker write fails');
  assert.equal(ctrl.getView().time, 28);
  assert.equal(ctrl.state.saveError, true);

  // Once storage recovers: save-and-return succeeds, sets :home, and reloading recovers exact live progress!
  failHomeOnly = false;
  clickButton(ctrl, 'menu:save-title');
  assert.equal(ctrl.state.screen, 'title');
  assert.equal(ctrl.state.saveError, false);
  assert.ok(backing.getItem(homeMarkerKey('justice')));
  const saved = loadSave(backing.getItem(saveKeyForProfile('justice')));
  assert.equal(saved.time, 28);
  assert.ok(saved.evidence.includes('arrival-copy'));

  // Continuing recovers the exact same live progress
  clickButton(ctrl, 'title:continue:justice');
  assert.equal(ctrl.state.screen, 'play');
  assert.equal(ctrl.getView().time, 28);
  assert.ok(ctrl.getView().evidence.some(e => e.id === 'arrival-copy'));
});

test('explicit new/continue syncs URL via buildSyncedUrl preserving other query/hash and reloads active slot with :home preserved', () => {
  // Pure URL builder preserves unrelated query parameters and hash while setting/removing only reform
  assert.equal(buildSyncedUrl('http://127.0.0.1:8091/?foo=1#sec', 'justice'), '/?foo=1&reform=justice#sec');
  assert.equal(buildSyncedUrl('http://127.0.0.1:8091/?foo=1&reform=justice#sec', 'wary'), '/?foo=1&reform=wary#sec');
  assert.equal(buildSyncedUrl('http://127.0.0.1:8091/?foo=1&reform=wary#sec', 'legacy'), '/?foo=1#sec');
  assert.equal(buildSyncedUrl('http://127.0.0.1:8091/?reform=justice', 'legacy'), '/');

  // Controller calls onProfileSelect on explicit new/continue and synced URL reloads active slot
  const storage = makeMemoryStorage();
  let currentHref = 'http://127.0.0.1:8091/?keep=yes#panel';
  const replaced = [];
  const syncCb = profile => {
    const next = buildSyncedUrl(currentHref, profile);
    replaced.push(next);
    currentHref = 'http://127.0.0.1:8091' + next;
  };

  const ctrl = createController({ storage, search: '?keep=yes', onProfileSelect: syncCb });
  assert.equal(replaced.length, 0, 'Passive title boot does not mutate URL');

  // Start Reform wary -> URL adds reform=wary, preserving keep=yes & #panel
  clickButton(ctrl, 'title:new:wary:0');
  assert.equal(replaced.at(-1), '/?keep=yes&reform=wary#panel');
  clickHotspot(ctrl, 'control-door');
  clickButton(ctrl, 'act:go-control');

  // Reloading synced URL restores wary active slot
  const reloadWary = createController({ storage, search: new URL(currentHref).search });
  assert.equal(reloadWary.state.screen, 'play');
  assert.equal(reloadWary.state.profile, 'wary');
  assert.equal(reloadWary.getView().area.id, 'control');

  // Pause to home -> :home preserved on reload of synced URL
  reloadWary.handleKey('m');
  clickButton(reloadWary, 'menu:save-title');
  const reloadPaused = createController({ storage, search: new URL(currentHref).search });
  assert.equal(reloadPaused.state.screen, 'title');
  assert.ok(storage.getItem(homeMarkerKey('wary')));

  // Explicitly start legacy from title -> URL removes only reform, preserving keep=yes & #panel; wary save + :home untouched!
  const ctrl2 = createController({ storage, search: new URL(currentHref).search, onProfileSelect: syncCb });
  clickButton(ctrl2, 'title:new:legacy:0');
  assert.equal(replaced.at(-1), '/?keep=yes#panel');
  assert.ok(storage.getItem(homeMarkerKey('wary')), 'Wary pause marker preserved');
  assert.ok(loadSave(storage.getItem(saveKeyForProfile('wary'))), 'Wary save preserved');
  clickHotspot(ctrl2, 'office-door');
  clickButton(ctrl2, 'act:go-office');

  // Reloading synced legacy URL restores active legacy slot
  const reloadLegacy = createController({ storage, search: new URL(currentHref).search });
  assert.equal(reloadLegacy.state.screen, 'play');
  assert.equal(reloadLegacy.state.profile, 'legacy');
  assert.equal(reloadLegacy.getView().area.id, 'office');

  // Pausing legacy sets legacy :home, and reloading synced legacy URL stays on Title with :home preserved
  reloadLegacy.handleKey('m');
  clickButton(reloadLegacy, 'menu:save-title');
  const reloadLegacyPaused = createController({ storage, search: new URL(currentHref).search });
  assert.equal(reloadLegacyPaused.state.screen, 'title');
  assert.ok(storage.getItem(homeMarkerKey('legacy')));
});
