// Pure, DOM-free layout and hit-region computation module.
// Single source of truth for WebGL rendering, pointer/touch hit-testing,
// keyboard navigation, and automated browser coordinate inspection.

export const LEGACY_HOTSPOTS = Object.freeze({
  square: [
    { id: 'office-door', label: '文书房', description: '半掩的木门后传来旧纸与火漆的味道。', kind: 'door', u: 0.14, v: 0.44, actions: ['go-office'], mode: 'visible', liveOnly: false },
    { id: 'tower-door', label: '钟楼内侧', description: '高塔拱门通往钟楼内部机械室与石台。', kind: 'door', u: 0.86, v: 0.42, actions: ['go-tower'], mode: 'visible', liveOnly: false },
    { id: 'square-board', label: '广场公示架', description: '贴满城中通告的木架，似乎夹着一本移过来的登记簿。', kind: 'notice', u: 0.48, v: 0.36, actions: ['inspect-register'], mode: 'hidden', liveOnly: true },
    { id: 'magistrate', label: '执政官', description: '城中执政官，公开承认请人启动了召唤。', kind: 'official', u: 0.24, v: 0.72, actions: ['talk-official', 'press'], mode: 'visible', liveOnly: false },
    { id: 'miya', label: '弥娅', description: '临时钟匠，袖口沾着修钟用的铜粉。', kind: 'worker', u: 0.50, v: 0.74, actions: ['talk-miya', 'compare-miya'], mode: 'visible', liveOnly: false },
    { id: 'ino', label: '伊诺', description: '城中抄写员，佩着写有「异客」的胸牌。', kind: 'clerk', u: 0.72, v: 0.72, actions: ['talk-ino', 'compare-ino'], mode: 'visible', liveOnly: false },
    { id: 'square-close', label: '结案交接', description: '已查明被召唤者身份，可在此选择收尾方式。', kind: 'folder', u: 0.88, v: 0.80, actions: ['ideal', 'compromise', 'forced', 'fight'], mode: 'visible', liveOnly: true },
  ],
  office: [
    { id: 'square-door', label: '返回广场', description: '回到钟楼广场。', kind: 'door', u: 0.14, v: 0.48, actions: ['go-square'], mode: 'visible', liveOnly: false },
    { id: 'office-desk', label: '文书案台', description: '厚重的木桌上摊着抄录账簿与交接文书。', kind: 'book', u: 0.48, v: 0.56, actions: ['inspect-register', 'inspect-note'], mode: 'visible', liveOnly: false },
    { id: 'office-key', label: '铜纹钥', description: '桌角阴影里静静放着一枚雕纹铜钥匙。', kind: 'crate', u: 0.76, v: 0.62, actions: ['take-key'], mode: 'hidden', liveOnly: false },
  ],
  tower: [
    { id: 'square-door', label: '返回广场', description: '沿石梯回到钟楼广场。', kind: 'door', u: 0.15, v: 0.48, actions: ['go-square'], mode: 'visible', liveOnly: false },
    { id: 'tower-echo', label: '召唤台残响', description: '回声夹使石台上的断续残响显形。', kind: 'plinth', u: 0.56, v: 0.58, actions: ['scan-echo'], mode: 'tool', liveOnly: false },
  ],
  pier: [
    { id: 'store-door', label: '仓房入口', description: '通往渡口仓房。有近门工具可抄近路，否则沿栈桥绕行。', kind: 'door', u: 0.86, v: 0.40, actions: ['go-store'], mode: 'visible', liveOnly: false },
    { id: 'pier-sign', label: '渡口告示', description: '木桩上贴着「异界货主已到」的字条。', kind: 'notice', u: 0.20, v: 0.40, actions: ['inspect-sign'], mode: 'visible', liveOnly: false },
    { id: 'shipwright', label: '修船人', description: '靠在绳桩旁，攥着一袋受潮的修船工具。', kind: 'worker', u: 0.34, v: 0.74, actions: ['talk-shipwright', 'compare-shipwright'], mode: 'visible', liveOnly: false },
    { id: 'merchant', label: '货主', description: '正在清点船货，名册上有他的本地登记。', kind: 'clerk', u: 0.64, v: 0.74, actions: ['compare-merchant'], mode: 'visible', liveOnly: false },
    { id: 'pier-close', label: '渡口结案', description: '身份已核实，决定如何送返被召唤者。', kind: 'folder', u: 0.87, v: 0.80, actions: ['ideal', 'compromise'], mode: 'visible', liveOnly: true },
  ],
  store: [
    { id: 'pier-door', label: '返回渡口', description: '离开仓房回到渡口。', kind: 'door', u: 0.15, v: 0.48, actions: ['go-pier'], mode: 'visible', liveOnly: false },
    { id: 'store-echo', label: '手推车残响', description: '手推车旁残留着微弱的召唤余响，需用回声夹显形。', kind: 'crate', u: 0.50, v: 0.62, actions: ['scan-echo'], mode: 'tool', liveOnly: false },
  ],
});

export const UMBRELLA_CATEGORIES = Object.freeze([
  { id: 'lethal', title: '致命武器攻击', status: '暂未开放', detail: '管理局重型战术形态。本试玩切片未实装，不影响当前战斗。' },
  { id: 'nonlethal', title: '非致命武器攻击', status: '暂未开放', detail: '制式电击与约束形态。本试玩切片未实装，不影响当前战斗。' },
  { id: 'skill', title: '外勤技能', status: '暂未开放', detail: '快速勘验与脱身技巧分类占位。' },
  { id: 'magic', title: '术式与魔法', status: '暂未开放', detail: '时空干涉与反召唤术式分类占位。' },
]);

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const r = (x, y, w, h) => ({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) });
export const pointIn = (rect, x, y) => !!rect && x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
export const rectsOverlap = (a, b) => !!a && !!b && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

export function resolveAreaHotspots(gameView, selectedItemId = null) {
  if (!gameView || gameView.phase !== 'explore') return [];
  const areaId = gameView.area.id;
  const legacy = LEGACY_HOTSPOTS[areaId] ?? [];
  const authored = gameView.authoredHotspots ?? [];
  const merged = [];
  const seen = new Set();
  for (const h of [...legacy, ...authored]) {
    if (seen.has(h.id)) continue;
    seen.add(h.id);
    merged.push(h);
  }
  const actionMap = new Map(gameView.actions.map(a => [a.id, a]));
  const result = [];
  for (const h of merged) {
    const boundActions = h.actions.map(id => actionMap.get(id)).filter(Boolean);
    if (h.liveOnly && boundActions.length === 0) continue;
    if (boundActions.length === 0) continue;

    const toolIds = [...new Set(boundActions.map(a => a.itemId).filter(Boolean))];
    const matchingItemAction = selectedItemId
      ? (boundActions.find(a => a.itemId === selectedItemId && !a.disabled) ??
         boundActions.find(a => a.itemId === selectedItemId) ?? null)
      : null;

    const isToolMode = h.mode === 'tool';
    const isHiddenMode = h.mode === 'hidden';
    const revealed = h.mode === 'visible' || (isToolMode && !!selectedItemId && toolIds.includes(selectedItemId));
    const showHighlight = revealed;
    const showLabel = revealed;
    const showCursor = revealed;
    const clickable = !isToolMode || revealed;
    const completed = boundActions.every(a => a.disabled);

    result.push({
      ...h,
      boundActions,
      matchingItemAction,
      toolIds,
      revealed,
      showHighlight,
      showLabel,
      showCursor,
      clickable,
      completed,
      isHiddenMode,
      isToolMode,
    });
  }
  return result;
}

// 3x3 Briefcase grid packing (clamp is 2x1; all other items 1x1; no rotation)
export function packBriefcase(items) {
  const occupied = Array.from({ length: 3 }, () => [false, false, false]);
  const placed = [];
  for (const item of items ?? []) {
    const iw = item.width ?? 1;
    const ih = item.height ?? 1;
    let found = null;
    for (let row = 0; row <= 3 - ih && !found; row++) {
      for (let col = 0; col <= 3 - iw && !found; col++) {
        let ok = true;
        for (let dy = 0; dy < ih; dy++) {
          for (let dx = 0; dx < iw; dx++) {
            if (occupied[row + dy][col + dx]) ok = false;
          }
        }
        if (ok) {
          for (let dy = 0; dy < ih; dy++) {
            for (let dx = 0; dx < iw; dx++) occupied[row + dy][col + dx] = true;
          }
          found = { item, col, row, w: iw, h: ih };
        }
      }
    }
    if (found) placed.push(found);
  }
  return placed;
}

export function computeLayout(W, H, gameView, ui) {
  const width = Math.max(320, Math.round(W));
  const height = Math.max(240, Math.round(H));
  const hudHidden = !!ui?.hudHidden;
  const screen = ui?.screen ?? 'title';
  const modal = ui?.modal ?? 'none';
  const layoutMode = width < 760 ? 'narrow' : height < 520 ? 'short' : 'desktop';

  // Fullscreen pixel-locked cover rect for 320x180 native scene
  const scaleCover = Math.max(width / 320, height / 180);
  const sceneW = Math.round(320 * scaleCover);
  const sceneH = Math.round(180 * scaleCover);
  const sceneRect = r((width - sceneW) / 2, (height - sceneH) / 2, sceneW, sceneH);

  let portraitRect = null;
  let topBarRect = null;
  let bottomBarRect = null;
  let stageRect = null;
  let hud = null;

  if (layoutMode === 'desktop') {
    // Right HUD brass rail dimensions (unchanged desktop layout)
    const hudW = clamp(Math.round(width * 0.22), 216, 286);
    const hudX = width - hudW;
    const hudRect = hudHidden ? null : r(hudX, 0, hudW, height);

    // Left full-body protagonist portrait (64x128 native, feet & lower calves cropped at bottom)
    const maxPortW = clamp(Math.round(width * 0.18), 116, 224);
    const targetPortH = Math.round(height * 0.84);
    const portScale = Math.max(1.5, Math.min(maxPortW / 64, targetPortH / 128));
    const portW = Math.round(64 * portScale);
    const portH = Math.round(128 * portScale);
    portraitRect = hudHidden ? null : r(10, height - portH, portW, portH);

    // Safe central stage bounds (strictly unobstructed by portrait, HUD, top & bottom bars)
    const stagePad = 14;
    const stageLeft = hudHidden ? 20 : portraitRect.x + portraitRect.w + stagePad;
    const stageRight = hudHidden ? width - 20 : hudRect.x - stagePad;
    const topBarH = hudHidden ? 0 : 48;
    const bottomBarH = hudHidden ? 0 : 62;
    topBarRect = hudHidden ? null : r(stageLeft, 10, Math.max(120, stageRight - stageLeft), topBarH);
    bottomBarRect = hudHidden ? null : r(stageLeft, height - bottomBarH - 10, Math.max(120, stageRight - stageLeft), bottomBarH);
    stageRect = r(
      stageLeft,
      hudHidden ? 20 : topBarRect.y + topBarRect.h + 10,
      Math.max(160, stageRight - stageLeft),
      Math.max(140, (hudHidden ? height - 20 : bottomBarRect.y - 10) - (hudHidden ? 20 : topBarRect.y + topBarRect.h + 10))
    );

    if (hudRect) {
      const pad = 10;
      const innerX = hudRect.x + pad;
      const innerW = hudRect.w - pad * 2;
      let cy = 10;

      const menuBtn = r(innerX, cy, innerW, 32);
      cy += 40;

      const clockH = clamp(Math.round(height * 0.175), 96, 126);
      const clockRect = r(innerX, cy, innerW, clockH);
      cy += clockH + 8;

      const quickH = 32;
      const halfW = Math.floor((innerW - 6) / 2);
      const dossierBtn = r(innerX, cy, halfW + 10, quickH);
      const waitBtn = r(innerX + halfW + 16, cy, innerW - halfW - 16, quickH);
      cy += quickH + 8;

      const remainingH = height - cy - 10;
      const areas = gameView?.areas ?? [];
      const umbrellaH = clamp(Math.round(height * 0.075), 42, 54);
      const minMinimapH = Math.max(72, Math.max(1, areas.length) * 24 + 28);
      const maxGridH = Math.max(96, remainingH - minMinimapH - umbrellaH - 40);
      const cellSize = clamp(Math.floor(Math.min((innerW - 16) / 3, (maxGridH - 8) / 3)), 28, 58);
      const gridPx = cellSize * 3 + 8;
      const briefcaseH = gridPx + 24;
      const minimapH = Math.max(66, remainingH - briefcaseH - umbrellaH - 16);

      const minimapRect = r(innerX, cy, innerW, minimapH);
      const minimapNodes = areas.map((a, idx) => {
        const count = Math.max(1, areas.length);
        const rowH = Math.min(26, Math.floor((minimapH - 28) / count) - 3);
        const ny = minimapRect.y + 24 + idx * (rowH + 3);
        return { ...a, rect: r(minimapRect.x + 8, ny, minimapRect.w - 16, Math.max(18, rowH)) };
      });
      cy += minimapH + 8;

      const umbrellaBtn = r(innerX, cy, innerW, umbrellaH);
      cy += umbrellaH + 8;

      const briefcaseRect = r(innerX, cy, innerW, Math.max(briefcaseH, height - cy - 10));
      const gridX = briefcaseRect.x + Math.floor((briefcaseRect.w - gridPx) / 2);
      const gridY = briefcaseRect.y + 22;
      const briefcaseCells = [];
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 3; col++) {
          briefcaseCells.push({
            row, col,
            rect: r(gridX + col * (cellSize + 4), gridY + row * (cellSize + 4), cellSize, cellSize),
          });
        }
      }
      const packed = packBriefcase(gameView?.items ?? []);
      const briefcaseItems = packed.map(p => ({
        ...p,
        rect: r(
          gridX + p.col * (cellSize + 4),
          gridY + p.row * (cellSize + 4),
          p.w * cellSize + (p.w - 1) * 4,
          p.h * cellSize + (p.h - 1) * 4
        ),
      }));

      hud = {
        frame: hudRect,
        menuBtn,
        clockRect,
        dossierBtn,
        waitBtn,
        minimapRect,
        minimapNodes,
        umbrellaBtn,
        briefcaseRect,
        briefcaseCells,
        briefcaseItems,
      };
    }
  } else if (layoutMode === 'narrow') {
    // Portrait / narrow mobile layout (e.g. 390x844):
    // Full-width unobstructed scene stage on top; portrait + compact brass HUD docked at bottom;
    // Main Menu remains fixed at top-right.
    const menuW = 78;
    const topH = 36;
    const dockH = hudHidden ? 0 : clamp(Math.round(height * 0.35), 244, 296);
    const dockY = height - dockH;
    const bottomBarH = hudHidden ? 0 : 42;

    topBarRect = hudHidden ? null : r(8, 6, Math.max(120, width - menuW - 20), topH);
    bottomBarRect = hudHidden ? null : r(8, dockY - bottomBarH - 6, width - 16, bottomBarH);
    const stageTop = hudHidden ? 16 : topBarRect.y + topBarRect.h + 6;
    const stageBottom = hudHidden ? height - 16 : bottomBarRect.y - 6;
    stageRect = r(8, stageTop, width - 16, Math.max(140, stageBottom - stageTop));

    if (!hudHidden) {
      const portScale = Math.min(Math.min(96, Math.floor(width * 0.24)) / 64, (dockH - 10) / 128);
      const portW = Math.round(64 * portScale);
      const portH = Math.round(128 * portScale);
      portraitRect = r(4, height - portH, portW, portH);

      const hudX = portraitRect.x + portraitRect.w + 4;
      const hudW = width - hudX - 4;
      const hudRect = r(hudX, dockY, hudW, dockH - 4);
      const menuBtn = r(width - menuW - 8, 6, menuW, topH);

      const pad = 6;
      const ix = hudRect.x + pad;
      const iw = hudRect.w - pad * 2;
      const iy = hudRect.y + pad;

      const quickW = Math.min(86, Math.floor(iw * 0.33));
      const clockH = 52;
      const clockRect = r(ix, iy, iw - quickW - 6, clockH);
      const dossierBtn = r(ix + iw - quickW, iy, quickW, 24);
      const waitBtn = r(ix + iw - quickW, iy + 28, quickW, 24);

      const subY = iy + clockH + 6;
      const subH = hudRect.y + hudRect.h - subY - pad;
      const umbrellaH = clamp(Math.round(subH * 0.19), 36, 44);
      const maxBriefcaseH = subH - umbrellaH - 6;
      const cellSize = clamp(Math.floor(Math.min((iw * 0.56 - 16) / 3, (maxBriefcaseH - 30) / 3)), 28, 42);
      const gridPx = cellSize * 3 + 8;
      const rightW = Math.min(iw - 96, gridPx + 14);
      const leftW = iw - rightW - 6;

      const areas = gameView?.areas ?? [];
      const minimapRect = r(ix, subY, leftW, subH);
      const minimapNodes = areas.map((a, idx) => {
        const count = Math.max(1, areas.length);
        const rowH = clamp(Math.floor((subH - 28) / count) - 4, 20, 34);
        const ny = minimapRect.y + 24 + idx * (rowH + 4);
        return { ...a, rect: r(minimapRect.x + 5, ny, minimapRect.w - 10, rowH) };
      });

      const rx = ix + leftW + 6;
      const umbrellaBtn = r(rx, subY, rightW, umbrellaH);
      const briefcaseRect = r(rx, subY + umbrellaH + 6, rightW, maxBriefcaseH);
      const gridX = briefcaseRect.x + Math.floor((briefcaseRect.w - gridPx) / 2);
      const gridY = briefcaseRect.y + 22;
      const briefcaseCells = [];
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 3; col++) {
          briefcaseCells.push({
            row, col,
            rect: r(gridX + col * (cellSize + 4), gridY + row * (cellSize + 4), cellSize, cellSize),
          });
        }
      }
      const packed = packBriefcase(gameView?.items ?? []);
      const briefcaseItems = packed.map(p => ({
        ...p,
        rect: r(
          gridX + p.col * (cellSize + 4),
          gridY + p.row * (cellSize + 4),
          p.w * cellSize + (p.w - 1) * 4,
          p.h * cellSize + (p.h - 1) * 4
        ),
      }));

      hud = {
        frame: hudRect,
        menuBtn,
        clockRect,
        dossierBtn,
        waitBtn,
        minimapRect,
        minimapNodes,
        umbrellaBtn,
        briefcaseRect,
        briefcaseCells,
        briefcaseItems,
      };
    }
  } else {
    // Short landscape viewport (e.g. 844x390):
    // Left cropped portrait, unobstructed central stage, and 2-column compact right brass HUD
    // keeping all 9 briefcase slots, umbrella, clock, minimap, and menu strictly inside viewport.
    const hudW = clamp(Math.round(width * 0.34), 272, 312);
    const hudX = width - hudW;
    const hudRect = hudHidden ? null : r(hudX, 0, hudW, height);

    const maxPortW = clamp(Math.round(width * 0.13), 92, 116);
    const portScale = Math.min(maxPortW / 64, (height * 0.78) / 128);
    const portW = Math.round(64 * portScale);
    const portH = Math.round(128 * portScale);
    portraitRect = hudHidden ? null : r(6, height - portH, portW, portH);

    const stageLeft = hudHidden ? 16 : portraitRect.x + portraitRect.w + 8;
    const stageRight = hudHidden ? width - 16 : hudRect.x - 8;
    const topBarH = hudHidden ? 0 : 34;
    const bottomBarH = hudHidden ? 0 : 36;
    topBarRect = hudHidden ? null : r(stageLeft, 6, Math.max(140, stageRight - stageLeft), topBarH);
    bottomBarRect = hudHidden ? null : r(stageLeft, height - bottomBarH - 6, Math.max(140, stageRight - stageLeft), bottomBarH);
    const stageTop = hudHidden ? 12 : topBarRect.y + topBarRect.h + 4;
    const stageBottom = hudHidden ? height - 12 : bottomBarRect.y - 4;
    stageRect = r(stageLeft, stageTop, Math.max(160, stageRight - stageLeft), Math.max(140, stageBottom - stageTop));

    if (hudRect) {
      const pad = 8;
      const ix = hudRect.x + pad;
      const iw = hudRect.w - pad * 2;
      const topH = 28;
      const menuW = 104;
      const waitW = 62;
      const dossierW = iw - menuW - waitW - 8;
      const dossierBtn = r(ix, 8, dossierW, topH);
      const waitBtn = r(ix + dossierW + 4, 8, waitW, topH);
      const menuBtn = r(ix + iw - menuW, 8, menuW, topH);

      const by = 8 + topH + 6;
      const bh = height - by - 8;
      const umbrellaH = clamp(Math.round(bh * 0.16), 44, 54);
      const maxBriefcaseH = bh - umbrellaH - 6;
      const cellSize = clamp(Math.floor(Math.min((iw * 0.54 - 14) / 3, (maxBriefcaseH - 30) / 3)), 28, 40);
      const gridPx = cellSize * 3 + 8;
      const rightW = Math.min(iw - 110, gridPx + 14);
      const leftW = iw - rightW - 6;

      const clockH = clamp(Math.round(bh * 0.40), 116, 138);
      const clockRect = r(ix, by, leftW, clockH);
      const areas = gameView?.areas ?? [];
      const minimapRect = r(ix, by + clockH + 6, leftW, bh - clockH - 6);
      const minimapNodes = areas.map((a, idx) => {
        const count = Math.max(1, areas.length);
        const rowH = clamp(Math.floor((minimapRect.h - 26) / count) - 4, 18, 30);
        const ny = minimapRect.y + 22 + idx * (rowH + 4);
        return { ...a, rect: r(minimapRect.x + 6, ny, minimapRect.w - 12, rowH) };
      });

      const rx = ix + leftW + 6;
      const umbrellaBtn = r(rx, by, rightW, umbrellaH);
      const briefcaseRect = r(rx, by + umbrellaH + 6, rightW, maxBriefcaseH);
      const gridX = briefcaseRect.x + Math.floor((briefcaseRect.w - gridPx) / 2);
      const gridY = briefcaseRect.y + 22;
      const briefcaseCells = [];
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 3; col++) {
          briefcaseCells.push({
            row, col,
            rect: r(gridX + col * (cellSize + 4), gridY + row * (cellSize + 4), cellSize, cellSize),
          });
        }
      }
      const packed = packBriefcase(gameView?.items ?? []);
      const briefcaseItems = packed.map(p => ({
        ...p,
        rect: r(
          gridX + p.col * (cellSize + 4),
          gridY + p.row * (cellSize + 4),
          p.w * cellSize + (p.w - 1) * 4,
          p.h * cellSize + (p.h - 1) * 4
        ),
      }));

      hud = {
        frame: hudRect,
        menuBtn,
        clockRect,
        dossierBtn,
        waitBtn,
        minimapRect,
        minimapNodes,
        umbrellaBtn,
        briefcaseRect,
        briefcaseCells,
        briefcaseItems,
      };
    }
  }

  // Scene Hotspots mapped strictly inside stageRect (never overlapping HUD or portrait)
  const rawHotspots = (screen === 'play' && gameView?.phase === 'explore')
    ? resolveAreaHotspots(gameView, ui?.selectedItemId ?? null)
    : [];

  const compact = layoutMode !== 'desktop';
  const spriteScale = compact
    ? (stageRect.w < 300 || stageRect.h < 220 ? 1 : 2)
    : clamp(Math.floor(Math.min(stageRect.w / 260, stageRect.h / 180)), 2, 3);
  const hotspots = rawHotspots.map(h => {
    const isNpc = ['official', 'worker', 'clerk', 'guard'].includes(h.kind);
    const sw = 28 * spriteScale;
    const sh = (isNpc ? 40 : 28) * spriteScale;
    const labelW = compact
      ? clamp(h.label.length * 11 + 14, 54, 102)
      : clamp(h.label.length * 14 + 26, 74, 152);
    const labelH = compact ? 20 : 24;

    const cx = stageRect.x + h.u * stageRect.w;
    const cy = stageRect.y + h.v * stageRect.h;

    // Clamp sprite rect strictly inside stageRect (leaving room for label below/above)
    const sx = clamp(Math.round(cx - sw / 2), stageRect.x + 4, stageRect.x + stageRect.w - sw - 4);
    const sy = clamp(Math.round(cy - sh / 2), stageRect.y + 4, stageRect.y + stageRect.h - sh - labelH - 6);
    const rect = r(sx, sy, sw, sh);

    const lx = clamp(Math.round(sx + sw / 2 - labelW / 2), stageRect.x + 4, stageRect.x + stageRect.w - labelW - 4);
    const ly = clamp(sy + sh + (compact ? 2 : 4), stageRect.y + 4, stageRect.y + stageRect.h - labelH - 4);
    const labelRect = r(lx, ly, labelW, labelH);

    return {
      ...h,
      rect,
      labelRect,
    };
  });

  // Pairwise relaxation on visible nameplates so labels never collide with each other
  const visibleLabels = hotspots.filter(h => h.showLabel);
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 0; i < visibleLabels.length; i++) {
      for (let j = i + 1; j < visibleLabels.length; j++) {
        const a = visibleLabels[i].labelRect;
        const b = visibleLabels[j].labelRect;
        if (rectsOverlap(a, b)) {
          const push = Math.ceil((a.y + a.h - b.y) / 2) + 2;
          if (a.y <= b.y) {
            a.y = clamp(a.y - push, stageRect.y + 4, stageRect.y + stageRect.h - a.h - 4);
            b.y = clamp(b.y + push, stageRect.y + 4, stageRect.y + stageRect.h - b.h - 4);
          } else {
            b.y = clamp(b.y - push, stageRect.y + 4, stageRect.y + stageRect.h - b.h - 4);
            a.y = clamp(a.y + push, stageRect.y + 4, stageRect.y + stageRect.h - a.h - 4);
          }
        }
      }
    }
  }

  // Overlays & Modals
  const overlay = computeOverlayLayout(width, height, screen, modal, gameView, ui, hotspots);

  return {
    width,
    height,
    layoutMode,
    screen,
    modal,
    hudHidden,
    sceneRect,
    stageRect,
    portraitRect,
    topBarRect,
    bottomBarRect,
    hud,
    hotspots,
    overlay,
  };
}

function computeOverlayLayout(W, H, screen, modal, gameView, ui, hotspots) {
  const cx = Math.round(W / 2);
  const cy = Math.round(H / 2);

  // 1. Settings Modal (accessible from both Title Screen and In-Game Menu)
  if (modal === 'settings') {
    const mw = clamp(Math.round(W * 0.44), 300, 460);
    const mh = 236;
    const panel = r(cx - mw / 2, cy - mh / 2, mw, mh);
    const buttons = [
      {
        id: 'settings:toggle-motion',
        label: ui?.reduceMotion ? '减少光效与动画：已开启（点击关闭）' : '减少光效与动画：已关闭（点击开启）',
        tone: 'primary',
        rect: r(panel.x + 24, panel.y + 84, panel.w - 48, 44),
      },
      {
        id: 'modal:back',
        label: '返回',
        tone: 'neutral',
        rect: r(panel.x + 24, panel.y + panel.h - 54, panel.w - 48, 36),
      },
    ];
    return { kind: 'settings', panel, closeBtn: r(panel.x + panel.w - 40, panel.y + 12, 28, 28), buttons };
  }

  // 2. Abandon Confirmation Modal
  if (modal === 'abandon') {
    const mw = clamp(Math.round(W * 0.44), 300, 450);
    const mh = 224;
    const panel = r(cx - mw / 2, cy - mh / 2, mw, mh);
    const half = Math.floor((panel.w - 60) / 2);
    const buttons = [
      { id: 'abandon:confirm', label: '确认放弃本轮', tone: 'danger', rect: r(panel.x + 24, panel.y + panel.h - 56, half, 38) },
      { id: 'modal:back', label: '取消返回', tone: 'neutral', rect: r(panel.x + 36 + half, panel.y + panel.h - 56, half, 38) },
    ];
    return { kind: 'abandon', panel, closeBtn: r(panel.x + panel.w - 40, panel.y + 12, 28, 28), buttons };
  }

  // 3. Title / Main Menu Screen
  if (screen === 'title' || modal === 'menu') {
    const inGame = screen === 'play';
    const mw = Math.min(W - 16, clamp(Math.round(W * 0.64), 340, 680));
    const mh = Math.min(H - 16, clamp(Math.round(H * 0.82), 340, 560));
    const panel = r(cx - mw / 2, cy - mh / 2, mw, mh);
    const buttons = [];
    const px = panel.x + 18;
    const pw = panel.w - 36;

    if (inGame) {
      const items = [
        { id: 'menu:resume', label: '继续当前调查', sub: '关闭菜单，不消耗行动时间', tone: 'primary' },
        { id: 'menu:save-title', label: '存档并返回主菜单', sub: '保留当前进度，可切换试玩或原版存档', tone: 'neutral' },
        { id: 'menu:settings', label: '画面与动画设置', sub: ui?.reduceMotion ? '减少动画：已开启' : '减少动画：已关闭', tone: 'neutral' },
        { id: 'menu:abandon-ask', label: '放弃本轮出征', sub: '需要二次确认；已结算的局外货币会保留', tone: 'danger' },
      ];
      const topOff = panel.h < 400 ? 68 : 78;
      const gap = panel.h < 400 ? 8 : 12;
      const btnH = clamp(Math.floor((panel.h - topOff - 16 - gap * (items.length - 1)) / items.length), 42, 54);
      let y = panel.y + topOff;
      for (const it of items) {
        buttons.push({ ...it, rect: r(px, y, pw, btnH) });
        y += btnH + gap;
      }
      return { kind: 'in-game-menu', panel, closeBtn: r(panel.x + panel.w - 40, panel.y + 12, 28, 28), buttons };
    }

    // Full Title Screen (3 modes + v0.1 swapped seed + settings)
    const saves = ui?.saveSummaries ?? {};
    const cards = [
      {
        profile: 'justice',
        title: '试办改革 · 正义感',
        subtitle: 'v0.2《改革：泵站的新规》— 独立试纸复验，公开修订工约',
        save: saves.justice,
      },
      {
        profile: 'wary',
        title: '试办改革 · 多疑',
        subtitle: 'v0.2《改革：泵站的新规》— 离线回路自检，私下无痕返程',
        save: saves.wary,
      },
      {
        profile: 'legacy',
        title: '经典原型 · 钟楼借来的客人',
        subtitle: 'v0.1 原版流程与旧存档（标准版 / 证物换位版）',
        save: saves.legacy,
      },
    ];
    const headerH = panel.h < 420 ? 64 : 92;
    const footerH = 44;
    const cardGap = panel.h < 420 ? 6 : 12;
    const cardH = clamp(Math.floor((panel.h - headerH - footerH - cardGap * 2) / 3), 72, 116);
    let y = panel.y + headerH;
    for (const c of cards) {
      const cardRect = r(px, y, pw, cardH);
      const btnH = cardH < 86 ? 24 : 28;
      const btnY = cardRect.y + cardRect.h - btnH - 6;
      const bw3 = Math.min(120, Math.floor((cardRect.w - 32) / 3));
      const bw2 = Math.min(144, Math.floor((cardRect.w - 28) / 2));
      const cardButtons = [];
      if (c.save?.canContinue) {
        cardButtons.push({ id: `title:continue:${c.profile}`, label: '继续存档', tone: 'primary', rect: r(cardRect.x + 8, btnY, bw3, btnH) });
        if (c.profile === 'legacy') {
          cardButtons.push({ id: 'title:new:legacy:0', label: '新开标准版', tone: 'neutral', rect: r(cardRect.x + 14 + bw3, btnY, bw3, btnH) });
          cardButtons.push({ id: 'title:new:legacy:1', label: '新开换位版', tone: 'neutral', rect: r(cardRect.x + 20 + bw3 * 2, btnY, bw3, btnH) });
        } else {
          cardButtons.push({ id: `title:new:${c.profile}:0`, label: '新开一轮', tone: 'neutral', rect: r(cardRect.x + 14 + bw3, btnY, bw3, btnH) });
        }
      } else if (c.profile === 'legacy') {
        cardButtons.push({ id: 'title:new:legacy:0', label: '开始标准版', tone: 'primary', rect: r(cardRect.x + 8, btnY, bw2, btnH) });
        cardButtons.push({ id: 'title:new:legacy:1', label: '开始证物换位版', tone: 'neutral', rect: r(cardRect.x + 14 + bw2, btnY, bw2, btnH) });
      } else {
        cardButtons.push({ id: `title:new:${c.profile}:0`, label: '开始出征', tone: 'primary', rect: r(cardRect.x + 8, btnY, bw2, btnH) });
      }
      buttons.push(...cardButtons);
      c.rect = cardRect;
      c.buttons = cardButtons;
      y += cardH + cardGap;
    }
    const settingsBtn = r(px, panel.y + panel.h - 38, Math.min(178, pw), 28);
    buttons.push({ id: 'menu:settings', label: ui?.reduceMotion ? '减少动画：开' : '减少动画：关', tone: 'neutral', rect: settingsBtn });
    return { kind: 'title', panel, cards, buttons };
  }

  // 4. Phase-driven full overlays (Combat, Resupply, Ending)
  if (screen === 'play' && gameView?.phase === 'combat') {
    const mw = Math.min(W - 16, clamp(Math.round(W * 0.48), 320, 500));
    const mh = Math.min(H - 16, 310);
    const panel = r(cx - mw / 2, cy - mh / 2, mw, mh);
    const rollAction = gameView.actions.find(a => a.id === 'roll');
    const buttons = [];
    if (rollAction) {
      buttons.push({
        id: 'act:roll',
        label: `${rollAction.label}（耗时 ${rollAction.cost}）`,
        sub: rollAction.detail,
        tone: 'danger',
        disabled: rollAction.disabled,
        rect: r(panel.x + 24, panel.y + panel.h - 68, panel.w - 48, 46),
      });
    }
    return { kind: 'combat', panel, buttons };
  }

  if (screen === 'play' && gameView?.phase === 'resupply') {
    const mw = Math.min(W - 16, clamp(Math.round(W * 0.64), 340, 680));
    const mh = Math.min(H - 16, clamp(Math.round(H * 0.80), 340, 540));
    const panel = r(cx - mw / 2, cy - mh / 2, mw, mh);
    const confirmId = ui?.resupplyConfirmId ?? null;
    const buttons = [];
    const px = panel.x + 20;
    const pw = panel.w - 40;

    if (confirmId) {
      const chosen = gameView.actions.find(a => a.id === confirmId);
      const half = Math.floor((pw - 12) / 2);
      buttons.push({
        id: `resupply:commit:${confirmId}`,
        label: `确认：${chosen?.label ?? ''}`,
        tone: 'primary',
        disabled: !chosen || chosen.disabled,
        rect: r(px, panel.y + panel.h - 54, half, 38),
      });
      buttons.push({
        id: 'resupply:cancel',
        label: '返回重选',
        tone: 'neutral',
        rect: r(px + half + 12, panel.y + panel.h - 54, half, 38),
      });
      return { kind: 'resupply-confirm', panel, chosen, buttons };
    }

    const btnH = panel.h < 420 ? 44 : 52;
    const step = btnH + 6;
    let y = panel.y + panel.h - gameView.actions.length * step - 12;
    for (const a of gameView.actions) {
      buttons.push({
        id: `resupply:pick:${a.id}`,
        actionId: a.id,
        label: a.label,
        sub: a.detail,
        disabled: a.disabled,
        tone: a.id === 'exchange' ? 'accent' : a.id === 'continue' ? 'primary' : 'neutral',
        rect: r(px, y, pw, btnH),
      });
      y += step;
    }
    return { kind: 'resupply', panel, buttons };
  }

  if (screen === 'play' && (gameView?.phase === 'complete' || gameView?.phase === 'failed')) {
    const mw = Math.min(W - 16, clamp(Math.round(W * 0.62), 340, 660));
    const mh = Math.min(H - 16, clamp(Math.round(H * 0.78), 340, 520));
    const panel = r(cx - mw / 2, cy - mh / 2, mw, mh);
    const px = panel.x + 20;
    const pw = panel.w - 40;
    const half = Math.floor((pw - 12) / 2);
    const buttons = [
      { id: 'ending:restart', label: '保留余额，新开一轮', tone: 'primary', rect: r(px, panel.y + panel.h - 54, half, 38) },
      { id: 'ending:title', label: '返回主菜单', tone: 'neutral', rect: r(px + half + 12, panel.y + panel.h - 54, half, 38) },
    ];
    return { kind: 'ending', panel, buttons };
  }

  // 5. Exploration Modals (Umbrella, Dossier, Hotspot/Action Confirm)
  if (modal === 'umbrella') {
    const mw = Math.min(W - 16, clamp(Math.round(W * 0.50), 320, 520));
    const mh = Math.min(H - 16, 340);
    const panel = r(cx - mw / 2, cy - mh / 2, mw, mh);
    const rowStep = Math.min(54, Math.floor((panel.h - 116) / UMBRELLA_CATEGORIES.length));
    const rows = UMBRELLA_CATEGORIES.map((cat, idx) => ({
      ...cat,
      rect: r(panel.x + 18, panel.y + 62 + idx * rowStep, panel.w - 36, Math.max(36, rowStep - 8)),
    }));
    const buttons = [
      { id: 'modal:close', label: '收起万用雨伞', tone: 'neutral', rect: r(panel.x + 18, panel.y + panel.h - 44, panel.w - 36, 32) },
    ];
    return { kind: 'umbrella', panel, closeBtn: r(panel.x + panel.w - 40, panel.y + 12, 28, 28), rows, buttons };
  }

  if (modal === 'dossier') {
    const mw = Math.min(W - 16, clamp(Math.round(W * 0.70), 340, 760));
    const mh = Math.min(H - 16, clamp(Math.round(H * 0.82), 340, 580));
    const panel = r(cx - mw / 2, cy - mh / 2, mw, mh);
    const pad = panel.w < 440 ? 12 : 20;
    const innerW = panel.w - pad * 2;
    const colGap = panel.w < 440 ? 8 : 14;
    const colW = Math.floor((innerW - colGap) / 2);
    const listTop = panel.y + (panel.h < 420 ? 60 : 78);
    const submitAreaH = panel.h < 420 ? 94 : 114;
    const listH = Math.max(96, panel.h - (listTop - panel.y) - submitAreaH - 12);

    const facts = (gameView?.evidence ?? []).filter(e => e.kind === 'fact');
    const claims = (gameView?.evidence ?? []).filter(e => e.kind !== 'fact');
    const evidenceCards = [];

    const maxColCount = Math.max(1, facts.length, claims.length);
    const availH = Math.max(68, listH - 26);
    const gap = maxColCount > 5 || panel.h < 420 ? 4 : 6;
    const cardH = clamp(Math.floor((availH - gap * (maxColCount - 1)) / maxColCount), 30, 54);
    facts.forEach((ev, idx) => {
      const ey = listTop + 24 + idx * (cardH + gap);
      evidenceCards.push({ ...ev, column: 'fact', rect: r(panel.x + pad, ey, colW, cardH) });
    });
    claims.forEach((ev, idx) => {
      const ey = listTop + 24 + idx * (cardH + gap);
      evidenceCards.push({ ...ev, column: 'claim', rect: r(panel.x + pad + colW + colGap, ey, colW, cardH) });
    });

    const submitY = panel.y + panel.h - submitAreaH - 8;
    const buttons = [];
    const suspectBtns = [];
    if (!gameView?.identity) {
      const suspects = gameView?.suspects ?? [];
      const submitW = Math.min(156, Math.floor(innerW * 0.38));
      const sw = Math.min(180, Math.floor((innerW - submitW - 12) / Math.max(1, suspects.length)) - 6);
      suspects.forEach((sp, idx) => {
        const btn = {
          id: `dossier:suspect:${sp.id}`,
          suspectId: sp.id,
          label: sp.name,
          sub: panel.w < 440 ? '' : sp.detail,
          selected: ui?.dossierSuspectId === sp.id,
          rect: r(panel.x + pad + idx * (sw + 6), submitY + 24, sw, 36),
        };
        suspectBtns.push(btn);
        buttons.push(btn);
      });
      buttons.push({
        id: 'dossier:submit',
        label: '提交身份认定',
        tone: 'primary',
        disabled: !ui?.dossierSuspectId || !ui?.dossierEvidenceId,
        rect: r(panel.x + panel.w - pad - submitW, submitY + 24, submitW, 36),
      });
    }
    buttons.push({
      id: 'modal:close',
      label: '合上案卷',
      tone: 'neutral',
      rect: r(panel.x + panel.w - pad - 110, panel.y + panel.h - 38, 110, 28),
    });

    return {
      kind: 'dossier',
      panel,
      closeBtn: r(panel.x + panel.w - 40, panel.y + 12, 28, 28),
      factColRect: r(panel.x + pad, listTop, colW, listH),
      claimColRect: r(panel.x + pad + colW + colGap, listTop, colW, listH),
      submitRect: r(panel.x + pad, submitY, innerW, submitAreaH - 8),
      evidenceCards,
      suspectBtns,
      buttons,
    };
  }

  if (modal === 'hotspot' && ui?.activeHotspotId) {
    const hs = hotspots.find(h => h.id === ui.activeHotspotId) ?? null;
    const actions = ui?.pendingActionId
      ? (gameView?.actions ?? []).filter(a => a.id === ui.pendingActionId)
      : (hs?.boundActions ?? []);
    const mw = Math.min(W - 16, clamp(Math.round(W * 0.48), 320, 500));
    const mh = Math.min(H - 16, clamp(168 + actions.length * 60, 224, Math.round(H * 0.86)));
    const panel = r(cx - mw / 2, cy - mh / 2, mw, mh);
    const px = panel.x + 20;
    const pw = panel.w - 40;
    const topStart = panel.h < 320 ? 86 : 102;
    const btnGap = panel.h < 320 ? 6 : 8;
    const availBtnH = Math.max(40, panel.h - topStart - 54);
    const btnH = clamp(Math.floor((availBtnH - btnGap * Math.max(0, actions.length - 1)) / Math.max(1, actions.length)), 38, 50);
    let y = panel.y + topStart;
    const buttons = [];
    for (const a of actions) {
      buttons.push({
        id: `act:${a.id}`,
        actionId: a.id,
        label: a.cost > 0 ? `${a.label}（-${a.cost} 时）` : `${a.label}（不耗时）`,
        sub: a.detail,
        disabled: a.disabled,
        tone: a.group === 'close' ? 'accent' : a.group === 'item' ? 'cyan' : 'primary',
        rect: r(px, y, pw, btnH),
      });
      y += btnH + btnGap;
    }
    buttons.push({
      id: 'modal:close',
      label: '取消（不扣时间）',
      tone: 'neutral',
      rect: r(px, panel.y + panel.h - 44, pw, 32),
    });
    return {
      kind: 'hotspot',
      panel,
      closeBtn: r(panel.x + panel.w - 40, panel.y + 12, 28, 28),
      title: ui?.pendingTitle ?? hs?.label ?? '确认行动',
      description: ui?.pendingDesc ?? hs?.description ?? '',
      hotspot: hs,
      buttons,
    };
  }

  return null;
}

export function hitTest(layout, x, y) {
  if (!layout) return null;

  // 1. Active modal / overlay always captures pointer first
  const ov = layout.overlay;
  if (ov) {
    if (ov.closeBtn && pointIn(ov.closeBtn, x, y)) {
      return { type: 'button', id: 'modal:close', cursor: true, rect: ov.closeBtn };
    }
    for (const btn of ov.buttons ?? []) {
      if (pointIn(btn.rect, x, y)) {
        return { type: 'button', id: btn.id, disabled: !!btn.disabled, cursor: !btn.disabled, rect: btn.rect, meta: btn };
      }
    }
    for (const ev of ov.evidenceCards ?? []) {
      if (pointIn(ev.rect, x, y)) {
        return { type: 'evidence', id: ev.id, cursor: true, rect: ev.rect, meta: ev };
      }
    }
    if (pointIn(ov.panel, x, y)) {
      return { type: 'modal-body', id: ov.kind, cursor: false, rect: ov.panel };
    }
    // Backdrop click cancels dismissible exploration modals
    const dismissible = ['hotspot', 'dossier', 'umbrella', 'settings', 'abandon', 'in-game-menu'].includes(ov.kind);
    return { type: 'backdrop', id: dismissible ? 'modal:close' : 'noop', cursor: false };
  }

  // 2. HUD controls (check top-right menuBtn first so narrow bottom-dock mode still hits it!)
  const hud = layout.hud;
  if (hud && pointIn(hud.menuBtn, x, y)) {
    return { type: 'hud', id: 'hud:menu', cursor: true, rect: hud.menuBtn };
  }
  if (hud && pointIn(hud.frame, x, y)) {
    if (pointIn(hud.dossierBtn, x, y)) return { type: 'hud', id: 'hud:dossier', cursor: true, rect: hud.dossierBtn };
    if (pointIn(hud.waitBtn, x, y)) return { type: 'hud', id: 'hud:wait', cursor: true, rect: hud.waitBtn };
    if (pointIn(hud.umbrellaBtn, x, y)) return { type: 'hud', id: 'hud:umbrella', cursor: true, rect: hud.umbrellaBtn };
    for (const node of hud.minimapNodes) {
      if (pointIn(node.rect, x, y)) {
        return { type: 'minimap', id: node.id, current: node.current, cursor: !node.current, rect: node.rect };
      }
    }
    for (const bi of hud.briefcaseItems) {
      if (pointIn(bi.rect, x, y)) {
        return { type: 'item', id: bi.item.id, cursor: true, rect: bi.rect, meta: bi.item };
      }
    }
    return { type: 'hud-bg', id: 'hud:bg', cursor: false, rect: hud.frame };
  }

  // 3. Scene Hotspots (topmost / reverse draw order; hidden clues clickable with cursor: false!)
  for (let i = layout.hotspots.length - 1; i >= 0; i--) {
    const hs = layout.hotspots[i];
    if (!hs.clickable) continue;
    const hitBody = pointIn(hs.rect, x, y);
    const hitLabel = hs.showLabel && pointIn(hs.labelRect, x, y);
    if (hitBody || hitLabel) {
      return {
        type: 'hotspot',
        id: hs.id,
        cursor: hs.showCursor,
        mode: hs.mode,
        revealed: hs.revealed,
        rect: hitBody ? hs.rect : hs.labelRect,
        meta: hs,
      };
    }
  }

  return null;
}

// Clean, serialization-free, save-free debug layout summary for browser automation
export function exportDebugRegions(layout) {
  if (!layout) return null;
  return {
    viewport: { width: layout.width, height: layout.height },
    screen: layout.screen,
    modal: layout.modal,
    hudHidden: layout.hudHidden,
    stageRect: layout.stageRect,
    portraitRect: layout.portraitRect,
    hud: layout.hud ? {
      frame: layout.hud.frame,
      menuBtn: layout.hud.menuBtn,
      clockRect: layout.hud.clockRect,
      dossierBtn: layout.hud.dossierBtn,
      waitBtn: layout.hud.waitBtn,
      minimapNodes: layout.hud.minimapNodes.map(n => ({ id: n.id, name: n.name, current: n.current, rect: n.rect })),
      umbrellaBtn: layout.hud.umbrellaBtn,
      briefcaseRect: layout.hud.briefcaseRect,
      briefcaseItems: layout.hud.briefcaseItems.map(i => ({ id: i.item.id, col: i.col, row: i.row, w: i.w, h: i.h, rect: i.rect })),
    } : null,
    hotspots: layout.hotspots.map(h => ({
      id: h.id,
      label: h.label,
      mode: h.mode,
      revealed: h.revealed,
      clickable: h.clickable,
      showLabel: h.showLabel,
      showCursor: h.showCursor,
      rect: h.rect,
      labelRect: h.labelRect,
      actions: h.boundActions.map(a => ({ id: a.id, disabled: a.disabled, cost: a.cost })),
    })),
    overlay: layout.overlay ? {
      kind: layout.overlay.kind,
      panel: layout.overlay.panel,
      closeBtn: layout.overlay.closeBtn ?? null,
      buttons: (layout.overlay.buttons ?? []).map(b => ({ id: b.id, label: b.label, disabled: !!b.disabled, rect: b.rect })),
      evidenceCards: (layout.overlay.evidenceCards ?? []).map(e => ({ id: e.id, title: e.title, kind: e.kind, rect: e.rect })),
    } : null,
  };
}
