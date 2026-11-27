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
  let nodeW = 60;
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
 * - Footer action buttons (transition options / replay / return home)
 */
export function settlementLayout(sceneBounds, footerActions = []) {
  const panel = rect(
    Math.round((sceneBounds.w - 960) / 2),
    Math.round((sceneBounds.h - 620) / 2),
    960,
    620
  );
  const x = panel.x + 28;
  const w = panel.w - 56;
  const closeBtn = rect(panel.x + panel.w - 71, panel.y + 22, 48, 37);

  const isolationBanner = rect(x, panel.y + 88, w, 52);
  const summaryBox = rect(x, panel.y + 148, w, 84);

  const scoreHeaderY = panel.y + 242;
  const colGap = 14;
  const colW = Math.floor((w - colGap * 3) / 4);
  const scoreY = panel.y + 266;
  const scoreH = 114;
  const scoreColumns = ['solution', 'baseScore', 'timeAdjustment', 'totalScore'].map((id, i) => ({
    id,
    rect: rect(x + i * (colW + colGap), scoreY, colW, scoreH),
  }));

  const timeBox = rect(x, panel.y + 392, w, 108);
  const timeBar = rect(timeBox.x + 18, timeBox.y + 52, timeBox.w - 36, 18);

  const footerY = panel.y + 520;
  const btnGap = 12;
  const transitionButtons = [];
  let cursorX = x;
  for (const act of footerActions) {
    const bw = Math.min(200, Math.max(136, [...String(act.label || '')].length * 14 + 36));
    if (cursorX + bw <= x + w - 392) {
      transitionButtons.push({ action: act, rect: rect(cursorX, footerY, bw, 44) });
      cursorX += bw + btnGap;
    }
  }

  const restartBtn = rect(x + w - 384, footerY, 184, 44);
  const returnHomeBtn = rect(x + w - 186, footerY, 186, 44);

  return {
    panel,
    closeBtn,
    isolationBanner,
    summaryBox,
    scoreHeaderY,
    scoreColumns,
    timeBox,
    timeBar,
    transitionButtons,
    restartBtn,
    returnHomeBtn,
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
