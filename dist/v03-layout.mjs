/**
 * Shared pure geometry for v0.3 WebGL Mesh Minimap, Expanded Map, and Settlement Page.
 * Zero DOM dependency so both WebGL renderer and Node unit tests import the exact same hit boxes.
 */

export const rect = (x, y, w, h) => ({ x, y, w, h });
export const overlaps = (a, b) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
export const inside = (a, b) =>
  a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function nodeCoord(node, index, total) {
  const rawU = Number.isFinite(node?.u) ? node.u : Number.isFinite(node?.x) ? node.x : null;
  const rawV = Number.isFinite(node?.v) ? node.v : Number.isFinite(node?.y) ? node.y : null;
  if (rawU !== null && rawV !== null) {
    return { u: clamp(rawU, 0, 1), v: clamp(rawV, 0, 1) };
  }
  const cols = total <= 2 ? total : total <= 4 ? 2 : total <= 6 ? 3 : 4;
  const rows = Math.max(1, Math.ceil(total / cols));
  const col = index % cols;
  const row = Math.floor(index / cols);
  return {
    u: cols === 1 ? 0.5 : col / (cols - 1),
    v: rows === 1 ? 0.5 : row / (rows - 1),
  };
}

/**
 * Deterministic de-overlap pass for normalized node coordinates inside `area`.
 * Guarantees every node stays strictly inside `area` with zero pairwise overlap.
 */
function resolveNodeRects(nodes, area, nodeW, nodeH, minGap = 4) {
  if (!nodes.length) return [];
  const minCx = area.x + nodeW / 2;
  const maxCx = area.x + area.w - nodeW / 2;
  const minCy = area.y + nodeH / 2;
  const maxCy = area.y + area.h - nodeH / 2;

  const placed = nodes.map((node, index) => {
    const { u, v } = nodeCoord(node, index, nodes.length);
    const cx = Math.round(minCx + u * Math.max(0, maxCx - minCx));
    const cy = Math.round(minCy + v * Math.max(0, maxCy - minCy));
    return { node, cx, cy, targetCx: cx, targetCy: cy };
  });

  const toRect = p => rect(Math.round(p.cx - nodeW / 2), Math.round(p.cy - nodeH / 2), nodeW, nodeH);
  const hasOverlap = list => {
    for (let i = 0; i < list.length; i++) {
      const ra = toRect(list[i]);
      for (let j = i + 1; j < list.length; j++) {
        if (overlaps(ra, toRect(list[j]))) return true;
      }
    }
    return false;
  };

  const needX = nodeW + minGap;
  const needY = nodeH + minGap;
  for (let iter = 0; iter < 48; iter++) {
    let moved = false;
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i];
        const b = placed[j];
        const dx = b.cx - a.cx;
        const dy = b.cy - a.cy;
        const ox = needX - Math.abs(dx);
        const oy = needY - Math.abs(dy);
        if (ox > 0 && oy > 0) {
          moved = true;
          const tryY = oy < ox && Math.abs(dy) > 0;
          if (!tryY) {
            const dir = dx === 0 ? ((i + j) % 2 === 0 ? 1 : -1) : Math.sign(dx);
            const push = Math.ceil(ox / 2);
            a.cx = clamp(a.cx - dir * push, minCx, maxCx);
            b.cx = clamp(b.cx + dir * push, minCx, maxCx);
          } else {
            const dir = dy === 0 ? ((i + j) % 2 === 0 ? 1 : -1) : Math.sign(dy);
            const push = Math.ceil(oy / 2);
            a.cy = clamp(a.cy - dir * push, minCy, maxCy);
            b.cy = clamp(b.cy + dir * push, minCy, maxCy);
          }
        }
      }
    }
    if (!moved) break;
  }

  // Deterministic grid-slot fallback if dense/degenerate coordinates still overlap
  if (hasOverlap(placed)) {
    const cols = Math.max(1, Math.floor((area.w + minGap) / (nodeW + minGap)));
    const rows = Math.max(1, Math.floor((area.h + minGap) / (nodeH + minGap)));
    const slots = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const sx = cols === 1 ? (minCx + maxCx) / 2 : minCx + (col / (cols - 1)) * (maxCx - minCx);
        const sy = rows === 1 ? (minCy + maxCy) / 2 : minCy + (row / (rows - 1)) * (maxCy - minCy);
        slots.push({ cx: Math.round(sx), cy: Math.round(sy), used: false });
      }
    }
    for (const p of placed) {
      let best = null;
      let bestDist = Infinity;
      for (const s of slots) {
        if (s.used) continue;
        const d = Math.hypot(s.cx - p.targetCx, s.cy - p.targetCy);
        if (d < bestDist) {
          bestDist = d;
          best = s;
        }
      }
      if (best) {
        best.used = true;
        p.cx = best.cx;
        p.cy = best.cy;
      }
    }
  }

  return placed.map(p => ({
    node: p.node,
    cx: p.cx,
    cy: p.cy,
    rect: toRect(p),
  }));
}

/**
 * Compact HUD Mesh Minimap inside `LAYOUT.map` ({ x: 1143, y: 238, w: 264, h: 169 }).
 * Supports up to 8 revealed nodes with non-overlapping clickable rects, expand trigger, and footer status strip.
 */
export function minimapLayout(regionGraph, panelRect) {
  const nodes = regionGraph?.nodes ?? [];
  const edges = regionGraph?.edges ?? [];
  const headerRect = rect(panelRect.x + 6, panelRect.y + 6, panelRect.w - 12, 36);
  const expandBtn = rect(panelRect.x + panelRect.w - 64, panelRect.y + 11, 52, 24);
  const statusStrip = rect(panelRect.x + 8, panelRect.y + panelRect.h - 24, panelRect.w - 16, 18);
  const graphArea = rect(
    panelRect.x + 8,
    panelRect.y + 44,
    panelRect.w - 16,
    panelRect.h - 44 - 26
  );

  // Size tiles adaptively so 6-8 nodes always have guaranteed non-overlapping capacity inside 248x99.
  let nodeW = nodes.length === 1 ? Math.min(110, graphArea.w) : 60;
  let nodeH = 22;
  let minGap = 4;
  if (nodes.length >= 8) {
    nodeW = 54;
    nodeH = 21;
    minGap = 4;
  } else if (nodes.length >= 7) {
    nodeW = 56;
    nodeH = 22;
    minGap = 4;
  }

  const placedNodes = resolveNodeRects(nodes, graphArea, nodeW, nodeH, minGap);
  const byId = new Map(placedNodes.map(p => [p.node.id, p]));
  const placedEdges = edges
    .map(edge => {
      const from = byId.get(edge.from);
      const to = byId.get(edge.to);
      if (!from || !to) return null;
      return { edge, from, to };
    })
    .filter(Boolean);

  return {
    panel: panelRect,
    headerRect,
    expandBtn,
    graphArea,
    statusStrip,
    nodes: placedNodes,
    edges: placedEdges,
  };
}

/**
 * Expanded WebGL Mesh Map overlay (opened via HUD `展开` button or `G` key).
 */
export function expandedMapLayout(regionGraph, sceneBounds) {
  const panel = rect(
    Math.round((sceneBounds.w - 920) / 2),
    Math.round((sceneBounds.h - 580) / 2),
    920,
    580
  );
  const closeBtn = rect(panel.x + panel.w - 71, panel.y + 22, 48, 37);
  const legendBar = rect(panel.x + 26, panel.y + 92, panel.w - 52, 36);
  const graphArea = rect(panel.x + 34, panel.y + 142, panel.w - 68, 332);
  const infoBar = rect(panel.x + 26, panel.y + 490, panel.w - 52, 64);

  const nodes = regionGraph?.nodes ?? [];
  const edges = regionGraph?.edges ?? [];
  const nodeW = nodes.length >= 8 ? 124 : 132;
  const placedNodes = resolveNodeRects(nodes, graphArea, nodeW, 48, 14);
  const byId = new Map(placedNodes.map(p => [p.node.id, p]));
  const placedEdges = edges
    .map(edge => {
      const from = byId.get(edge.from);
      const to = byId.get(edge.to);
      if (!from || !to) return null;
      return { edge, from, to };
    })
    .filter(Boolean);

  return {
    panel,
    closeBtn,
    legendBar,
    graphArea,
    infoBar,
    nodes: placedNodes,
    edges: placedEdges,
  };
}

/**
 * Settlement Page (结算页) WebGL geometry:
 * - Independent entry & save-isolation banner
 * - Case summary strip
 * - 4-column Rating/Score section: 解法 | 起评分 | 耗时调整 | 总分
 * - Actual Elapsed Time vs parTime visual comparison block
 * - Separate Supply Points & Campaign Ledger band (never mixed into 4 score columns)
 * - Footer action buttons (transition preview triggers / reports review / replay / return home)
 */
export function settlementLayout(sceneBounds, footerActions = [], options = {}) {
  const panel = rect(
    Math.round((sceneBounds.w - 960) / 2),
    Math.round((sceneBounds.h - 680) / 2),
    960,
    680
  );
  const x = panel.x + 28;
  const w = panel.w - 56;
  const closeBtn = rect(panel.x + panel.w - 71, panel.y + 22, 48, 37);

  const isolationBanner = rect(x, panel.y + 84, w, 46);
  const summaryBox = rect(x, panel.y + 136, w, 78);

  const scoreHeaderY = panel.y + 222;
  const colGap = 14;
  const colW = Math.floor((w - colGap * 3) / 4);
  const scoreY = panel.y + 244;
  const scoreH = 108;
  const scoreColumns = ['solution', 'baseScore', 'timeAdjustment', 'totalScore'].map((id, i) => ({
    id,
    rect: rect(x + i * (colW + colGap), scoreY, colW, scoreH),
  }));

  const timeBox = rect(x, panel.y + 360, w, 94);
  const timeBar = rect(timeBox.x + 18, timeBox.y + 44, timeBox.w - 36, 16);

  const ledgerY = panel.y + 462;
  const ledgerH = 142;
  const supplyBalanceBox = rect(x, ledgerY, 272, ledgerH);
  const campaignLedgerBox = rect(x + 286, ledgerY, w - 286, ledgerH);

  const footerY = panel.y + 616;
  const btnGap = 10;
  const hasReportsReview = (options?.reportsCount ?? 0) > 0;
  const returnHomeW = 146;
  const restartW = 136;
  const reportsW = hasReportsReview ? 128 : 0;

  const returnHomeBtn = rect(x + w - returnHomeW, footerY, returnHomeW, 44);
  const restartBtn = rect(returnHomeBtn.x - btnGap - restartW, footerY, restartW, 44);
  const reportsReviewBtn = hasReportsReview
    ? rect(restartBtn.x - btnGap - reportsW, footerY, reportsW, 44)
    : null;

  const leftLimitX = (reportsReviewBtn ? reportsReviewBtn.x : restartBtn.x) - btnGap;
  const transitionButtons = [];
  let cursorX = x;
  for (const act of footerActions) {
    const bw = Math.min(200, Math.max(132, [...String(act.label || '')].length * 14 + 34));
    if (cursorX + bw <= leftLimitX) {
      transitionButtons.push({ action: act, rect: rect(cursorX, footerY, bw, 44) });
      cursorX += bw + btnGap;
    }
  }

  return {
    panel,
    closeBtn,
    isolationBanner,
    summaryBox,
    scoreHeaderY,
    scoreColumns,
    timeBox,
    timeBar,
    supplyBalanceBox,
    campaignLedgerBox,
    transitionButtons,
    reportsReviewBtn,
    restartBtn,
    returnHomeBtn,
  };
}

/**
 * Single-canvas WebGL layout for Stage 4 Transition Preview & Confirmation modal.
 * Explicitly separates:
 * - Carried items (keep)
 * - Bureau supply refills before/after (refills)
 * - Return-to-bureau exchange list with per-item points (exchange)
 * - Per-transition & cumulative supply points balance (separate from 4 score columns)
 */
export function transitionPreviewLayout(sceneBounds, options = []) {
  const panel = rect(
    Math.round((sceneBounds.w - 980) / 2),
    Math.round((sceneBounds.h - 664) / 2),
    980,
    664
  );
  const x = panel.x + 28;
  const w = panel.w - 56;
  const closeBtn = rect(panel.x + panel.w - 71, panel.y + 22, 48, 37);

  const modeBar = rect(x, panel.y + 88, w, 46);
  const targetBadge = rect(x + w - 300, panel.y + 92, 294, 38);
  const modeTabs = [];
  let tabX = x + 6;
  const maxTabRight = targetBadge.x - 12;
  for (const opt of Array.isArray(options) ? options : []) {
    const tw = Math.min(184, Math.max(118, [...String(opt.label || opt.mode || '')].length * 14 + 36));
    if (tabX + tw <= maxTabRight) {
      modeTabs.push({ option: opt, rect: rect(tabX, panel.y + 93, tw, 36) });
      tabX += tw + 8;
    }
  }

  const colGap = 16;
  const rowGap = 12;
  const colW = Math.floor((w - colGap) / 2);
  const row1Y = panel.y + 144;
  const rowH = 182;
  const row2Y = row1Y + rowH + rowGap;

  const keepBox = rect(x, row1Y, colW, rowH);
  const refillsBox = rect(x + colW + colGap, row1Y, colW, rowH);
  const exchangeBox = rect(x, row2Y, colW, rowH);
  const pointsBox = rect(x + colW + colGap, row2Y, colW, rowH);

  const noticeBar = rect(x, row2Y + rowH + 12, w, 42);
  const fy = panel.y + 594;
  const confirmBtn = rect(x, fy, 256, 46);
  const cancelBtn = rect(x + 272, fy, 224, 46);
  const hintRect = rect(x + 512, fy + 11, w - 512, 24);

  return {
    panel,
    closeBtn,
    modeBar,
    modeTabs,
    targetBadge,
    keepBox,
    refillsBox,
    exchangeBox,
    pointsBox,
    noticeBar,
    confirmBtn,
    cancelBtn,
    hintRect,
  };
}

/**
 * Single-canvas WebGL layout for closed-case Reports & Archived Evidence/Photos Ledger modal.
 */
export function reportsLedgerLayout(sceneBounds, reports = []) {
  const panel = rect(
    Math.round((sceneBounds.w - 920) / 2),
    Math.round((sceneBounds.h - 600) / 2),
    920,
    600
  );
  const x = panel.x + 28;
  const w = panel.w - 56;
  const closeBtn = rect(panel.x + panel.w - 71, panel.y + 22, 48, 37);

  const tabBarY = panel.y + 88;
  const list = Array.isArray(reports) ? reports : [];
  const tabGap = 10;
  const tabW = list.length ? Math.min(260, Math.floor((w - tabGap * Math.max(0, list.length - 1)) / list.length)) : 220;
  const caseTabs = list.map((rep, idx) => ({
    index: idx,
    report: rep,
    rect: rect(x + idx * (tabW + tabGap), tabBarY, tabW, 38),
  }));

  const summaryBox = rect(x, panel.y + 138, w, 108);
  const evidenceBox = rect(x, panel.y + 258, w, 244);

  const fy = panel.y + 522;
  const prevEvBtn = rect(x, fy, 136, 42);
  const nextEvBtn = rect(x + 148, fy, 136, 42);
  const backBtn = rect(x + w - 180, fy, 180, 42);

  return {
    panel,
    closeBtn,
    caseTabs,
    summaryBox,
    evidenceBox,
    prevEvBtn,
    nextEvBtn,
    backBtn,
  };
}

/**
 * Single-canvas WebGL target picker modal for v0.3 `use` tools (e.g. instant camera).
 * Shows remaining uses, selectable visible targets at current location, disabled reasons, and cancel.
 */
export function usePickerLayout(sceneBounds, entries = []) {
  const panel = rect(
    Math.round((sceneBounds.w - 740) / 2),
    Math.round((sceneBounds.h - 490) / 2),
    740,
    490
  );
  const x = panel.x + 26;
  const w = panel.w - 52;
  const closeBtn = rect(panel.x + panel.w - 71, panel.y + 22, 48, 37);
  const statusBar = rect(x, panel.y + 92, w, 46);
  const listArea = rect(x, panel.y + 150, w, 250);
  const cancelBtn = rect(x + w - 168, panel.y + 420, 168, 44);

  const count = Array.isArray(entries) ? entries.length : 0;
  const cols = count > 3 ? 2 : 1;
  const colGap = 12;
  const rowGap = 10;
  const rows = Math.max(1, Math.ceil(count / cols));
  const rowH = Math.min(64, Math.max(46, Math.floor((listArea.h - (rows - 1) * rowGap) / rows)));
  const itemW = cols === 1 ? w : Math.floor((w - colGap) / 2);

  const items = (entries || []).map((entry, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    return {
      entry,
      rect: rect(listArea.x + col * (itemW + colGap), listArea.y + row * (rowH + rowGap), itemW, rowH),
    };
  });

  return {
    panel,
    closeBtn,
    statusBar,
    listArea,
    items,
    cancelBtn,
  };
}

/**
 * Single-canvas WebGL layout for Stage 3 Pickup Preview & Atomic Discard-and-Pickup Confirmation.
 * Displays real 3x3 grid preview on the left and status / discard options / confirmation on the right.
 */
export function pickupConfirmLayout(sceneBounds, pickupPreview = null, page = 0) {
  const panel = rect(
    Math.round((sceneBounds.w - 860) / 2),
    Math.round((sceneBounds.h - 560) / 2),
    860,
    560
  );
  const closeBtn = rect(panel.x + panel.w - 71, panel.y + 22, 48, 37);
  const lx = panel.x + 26;
  const gridHeader = rect(lx, panel.y + 92, 282, 28);
  const gridBox = rect(lx, panel.y + 124, 282, 282);
  const gridPad = 6;
  const cellSize = 86;
  const gridStep = 92;
  const gridCells = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      gridCells.push({
        x: col,
        y: row,
        rect: rect(gridBox.x + gridPad + col * gridStep, gridBox.y + gridPad + row * gridStep, cellSize, cellSize),
      });
    }
  }
  const gridLegend = rect(lx, panel.y + 414, 282, 52);

  const rx = lx + 304;
  const rw = panel.w - 52 - 304;
  const statusBanner = rect(rx, panel.y + 92, rw, 74);
  const optionsArea = rect(rx, panel.y + 176, rw, 212);
  const detailBox = rect(rx, panel.y + 398, rw, 68);

  const discardOpts = Array.isArray(pickupPreview?.discardOptions) ? pickupPreview.discardOptions : [];
  const pageSize = 6;
  const pageCount = Math.max(1, Math.ceil(discardOpts.length / pageSize));
  const current = Number.isInteger(page) && page >= 0 && page < pageCount ? page : 0;
  const offset = current * pageSize;
  const visible = discardOpts.slice(offset, offset + pageSize);
  const count = visible.length;
  const cols = count > 3 ? 2 : 1;
  const pager = pageCount > 1 ? {
    current, pageCount,
    prev: rect(rx + rw - 194, optionsArea.y + 6, 88, 36),
    next: rect(rx + rw - 98, optionsArea.y + 6, 88, 36),
  } : null;
  const colGap = 10;
  const rowGap = 8;
  const headerInset = pager ? 50 : 28;
  const innerY = optionsArea.y + headerInset;
  const innerH = Math.max(40, optionsArea.h - headerInset - 8);
  const rows = Math.max(1, Math.ceil(Math.max(1, count) / cols));
  const rowH = Math.min(54, Math.max(38, Math.floor((innerH - (rows - 1) * rowGap) / rows)));
  const itemW = cols === 1 ? optionsArea.w - 20 : Math.floor((optionsArea.w - 20 - colGap) / 2);

  const discardButtons = visible.map((option, slot) => {
    const col = slot % cols;
    const row = Math.floor(slot / cols);
    return {
      index: offset + slot,
      option,
      rect: rect(optionsArea.x + 10 + col * (itemW + colGap), innerY + row * (rowH + rowGap), itemW, rowH),
    };
  });

  const fy = panel.y + 490;
  const confirmBtn = rect(panel.x + 26, fy, 236, 44);
  const cancelBtn = rect(panel.x + 278, fy, 200, 44);
  const hintRect = rect(panel.x + 494, fy + 10, panel.w - 520, 26);

  return {
    panel,
    closeBtn,
    gridHeader,
    gridBox,
    gridPad,
    cellSize,
    gridStep,
    gridCells,
    gridLegend,
    statusBanner,
    optionsArea,
    discardButtons,
    pager,
    detailBox,
    confirmBtn,
    cancelBtn,
    hintRect,
  };
}

/**
 * Single-canvas WebGL layout for Stage 3 Dual-Point Sampling (`pairMatch`) picker modal.
 * Shows remaining uses, two side-by-side endpoint columns (first & second), and confirm/cancel footer.
 */
export function pairMatchLayout(sceneBounds, pairOptions = null) {
  const panel = rect(
    Math.round((sceneBounds.w - 860) / 2),
    Math.round((sceneBounds.h - 560) / 2),
    860,
    560
  );
  const x = panel.x + 26;
  const w = panel.w - 52;
  const closeBtn = rect(panel.x + panel.w - 71, panel.y + 22, 48, 37);
  const statusBar = rect(x, panel.y + 92, w, 54);

  const colGap = 18;
  const colW = Math.floor((w - colGap) / 2);
  const firstCol = rect(x, panel.y + 158, colW, 258);
  const secondCol = rect(x + colW + colGap, panel.y + 158, colW, 258);

  const layoutColumnItems = (colRect, list) => {
    const arr = Array.isArray(list) ? list : [];
    const headerH = 34;
    const padX = 10;
    const gapY = 8;
    const availH = colRect.h - headerH - 12;
    const rows = Math.max(1, arr.length);
    const rowH = Math.min(54, Math.max(38, Math.floor((availH - (rows - 1) * gapY) / rows)));
    return arr.map((option, idx) => ({
      option,
      rect: rect(colRect.x + padX, colRect.y + headerH + idx * (rowH + gapY), colRect.w - padX * 2, rowH),
    }));
  };

  const firstItems = layoutColumnItems(firstCol, pairOptions?.first);
  const secondItems = layoutColumnItems(secondCol, pairOptions?.second);

  const hintBar = rect(x, panel.y + 426, w, 44);
  const fy = panel.y + 490;
  const proceedBtn = rect(x, fy, 240, 44);
  const cancelBtn = rect(x + w - 188, fy, 188, 44);

  return {
    panel,
    closeBtn,
    statusBar,
    firstCol,
    secondCol,
    firstItems,
    secondItems,
    hintBar,
    proceedBtn,
    cancelBtn,
  };
}

/**
 * Single-canvas WebGL layout for optional zero-cost suitcase rearrange modal.
 */
export function rearrangeLayout(sceneBounds, options = []) {
  const panel = rect(
    Math.round((sceneBounds.w - 820) / 2),
    Math.round((sceneBounds.h - 520) / 2),
    820,
    520
  );
  const closeBtn = rect(panel.x + panel.w - 71, panel.y + 22, 48, 37);
  const lx = panel.x + 26;
  const gridBox = rect(lx, panel.y + 104, 258, 258);
  const gridPad = 6;
  const cellSize = 78;
  const gridStep = 84;
  const rx = lx + 276;
  const rw = panel.w - 52 - 276;
  const infoBar = rect(rx, panel.y + 104, rw, 56);
  const listArea = rect(rx, panel.y + 172, rw, 232);

  const arr = Array.isArray(options) ? options : [];
  const gapY = 8;
  const rows = Math.max(1, arr.length);
  const rowH = Math.min(50, Math.max(36, Math.floor((listArea.h - 16 - (rows - 1) * gapY) / rows)));
  const optionButtons = arr.map((option, index) => ({
    index,
    option,
    rect: rect(listArea.x + 10, listArea.y + 8 + index * (rowH + gapY), listArea.w - 20, rowH),
  }));

  const fy = panel.y + 448;
  const applyBtn = rect(panel.x + 26, fy, 230, 44);
  const cancelBtn = rect(panel.x + 272, fy, 176, 44);

  return {
    panel,
    closeBtn,
    gridBox,
    gridPad,
    cellSize,
    gridStep,
    infoBar,
    listArea,
    optionButtons,
    applyBtn,
    cancelBtn,
  };
}
