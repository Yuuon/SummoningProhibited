/**
 * v0.3 WebGL UI Renderers:
 * - 6-7+ node Mesh Minimap (inside HUD `LAYOUT.map`)
 * - Expanded Region Mesh Map modal (`G` key or `展开` button)
 * - 4-column Settlement Page (`解法 | 起评分 | 耗时调整 | 总分` + `elapsed / parTime`)
 * - v0.3 Explicit 3x3 Box item renderer
 * - Story-agnostic geometric WebGL scene backdrop fallback when an area has no custom SVG
 *
 * Strictly single-canvas WebGL via `dist/webgl.mjs` — zero HTML UI elements.
 */

import { minimapLayout, expandedMapLayout, settlementLayout, usePickerLayout } from './v03-layout.mjs';

const P = Object.freeze({
  ink: '#17202c',
  plate: '#202431',
  wood: '#29212a',
  woodHi: '#432e2e',
  woodLo: '#211a23',
  brass: '#e0ae79',
  dim: '#957054',
  line: '#684f46',
  pale: '#f7e6d2',
  note: '#cbb8a6',
  blue: '#a9c5c8',
  teal: '#8eeadb',
  jade: '#a2c2ae',
  red: '#edaba0',
  lockedBorder: '#a35b56',
  lockedFill: '#2c1c22',
  fogFill: '#191c26',
  fogBorder: '#4e5568',
  fogText: '#8790a6',
});

const BACKDROP_PALETTES = Object.freeze([
  { sky: '#1b2434', wall: '#283142', floor: '#222633', accent: '#c99b63', motif: 'arch' },
  { sky: '#1a2630', wall: '#243540', floor: '#1e2730', accent: '#89b4b8', motif: 'panels' },
  { sky: '#242030', wall: '#322b3d', floor: '#23202e', accent: '#c48f7c', motif: 'chevrons' },
  { sky: '#1d2233', wall: '#2c3045', floor: '#232536', accent: '#dfad72', motif: 'arch' },
  { sky: '#1b2728', wall: '#273838', floor: '#1f2a2b', accent: '#98c2a8', motif: 'chevrons' },
  { sky: '#24222c', wall: '#332e3b', floor: '#25222c', accent: '#b39570', motif: 'panels' },
]);

const rr = (x, y, w, h) => ({ x, y, w, h });
const fill = (r, b, c, a = 1) => r.rect(b.x, b.y, b.w, b.h, c, a);
const stroke = (r, b, c, t = 1, a = 1) => r.outline(b.x, b.y, b.w, b.h, c, t, a);
const f = (r, value, x, y, { size = 18, color = P.pale, weight = 500, align = 'left', maxWidth, lineHeight, maxLines } = {}) =>
  r.text(value == null ? '' : String(value), x, y, { size, color, weight, align, maxWidth, lineHeight, maxLines });
const isHot = (ui, id) => ui.hover === id || ui.hover?.id === id || ui.focus === id || ui.focus?.id === id;
const reg = (hit, b, id, label, kind = 'button', props = {}) => hit?.({ ...b, id, label, kind, ...props });

function hashString(str) {
  let h = 2166136261;
  for (const ch of String(str ?? '')) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function horizontal(r, x, y, w, c = P.line) {
  r.rect(x, y, w, 1, c);
}
function vertical(r, x, y, h, c = P.line) {
  r.rect(x, y, 1, h, c);
}

function dashedLine(r, x1, y1, x2, y2, color, thick = 1.5, dash = 6, gap = 4, alpha = 1) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return;
  const ux = dx / dist;
  const uy = dy / dist;
  for (let d = 0; d < dist; d += dash + gap) {
    const end = Math.min(dist, d + dash);
    r.line(x1 + ux * d, y1 + uy * d, x1 + ux * end, y1 + uy * end, color, thick, alpha);
  }
}

function arrowHead(r, x1, y1, x2, y2, color, size = 6, alpha = 1, t = 0.56) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy) || 1;
  const ux = dx / dist;
  const uy = dy / dist;
  const mx = x1 + dx * t;
  const my = y1 + dy * t;
  const px = -uy;
  const py = ux;
  r.line(mx, my, mx - ux * size + px * (size * 0.65), my - uy * size + py * (size * 0.65), color, 1.8, alpha);
  r.line(mx, my, mx - ux * size - px * (size * 0.65), my - uy * size - py * (size * 0.65), color, 1.8, alpha);
}

function trim(r, b, color = P.dim, t = 2, sz = 10) {
  const { x, y, w, h } = b;
  for (const [a, z, sx, sy] of [
    [x, y, 1, 1],
    [x + w, y, -1, 1],
    [x, y + h, 1, -1],
    [x + w, y + h, -1, -1],
  ]) {
    r.rect(sx === 1 ? a : a - sz, sy === 1 ? z : z - t, sz, t, color);
    r.rect(sx === 1 ? a : a - t, sy === 1 ? z : z - sz, t, sz, color);
  }
}

function woodFrame(r, b, interior = P.plate) {
  fill(r, b, P.woodLo);
  r.rect(b.x + 2, b.y + 2, b.w - 4, b.h - 4, P.woodHi);
  r.rect(b.x + 6, b.y + 6, b.w - 12, b.h - 12, interior);
  stroke(r, rr(b.x + 5, b.y + 5, b.w - 10, b.h - 10), P.line);
  trim(r, b, P.dim, 2, 13);
}

function heading(r, b, left, right) {
  const y = b.y + 13;
  r.rect(b.x + 6, b.y + 6, b.w - 12, 36, P.wood);
  r.rect(b.x + 14, y + 1, 3, 19, P.dim);
  f(r, left, b.x + 29, y, { size: 17, weight: 710, color: P.brass });
  if (right) f(r, right, b.x + b.w - 16, y + 3, { size: 12, color: P.note, align: 'right' });
  horizontal(r, b.x + 7, b.y + 42, b.w - 14);
}

function compactBtn(r, b, ui, hit, id, label, { kind = 'button', accent = false, size = 12, props = {} } = {}) {
  const over = isHot(ui, id);
  fill(r, b, over ? '#755741' : accent ? '#493437' : '#2b2936');
  stroke(r, b, over ? P.brass : accent ? P.dim : P.line);
  if (accent || over) r.rect(b.x + 1, b.y + 1, 3, b.h - 2, over ? P.brass : P.dim);
  f(r, label, b.x + b.w * 0.5, b.y + Math.max(3, Math.floor((b.h - size * 1.35) / 2)), {
    size,
    align: 'center',
    weight: 650,
    color: over ? '#fff1d7' : P.pale,
    maxWidth: b.w - 6,
    maxLines: 1,
  });
  reg(hit, b, id, label, kind, props);
}

function panelFrame(r, a, title, kicker, ui, hit, closable = true) {
  r.rect(a.x + 7, a.y + 10, a.w, a.h, '#0d0b0f', 0.72);
  fill(r, a, '#262230');
  stroke(r, a, '#9c7350', 2);
  trim(r, a, P.brass, 3, 18);
  f(r, kicker, a.x + 26, a.y + 14, { size: 13, color: P.brass, weight: 700 });
  f(r, title, a.x + 26, a.y + 38, { size: 26, color: P.pale, weight: 750, maxWidth: a.w - 120 });
  r.line(a.x + 25, a.y + 78, a.x + a.w - 25, a.y + 78, '#5b4442', 2);
  if (closable) {
    compactBtn(r, rr(a.x + a.w - 71, a.y + 22, 48, 37), ui, hit, 'modal-close', '关闭', {
      size: 14,
      kind: 'modal-close',
    });
  }
}

function modalButton(r, b, ui, hit, id, label, { chosen = false, quiet = false, disabled = false, props = {} } = {}) {
  const over = !disabled && isHot(ui, id);
  fill(r, b, disabled ? '#302936' : chosen ? '#765743' : over ? '#6b4a3a' : quiet ? '#322a37' : '#482f38');
  stroke(r, b, disabled ? '#52414b' : over || chosen ? P.brass : '#9c7350', over || chosen ? 2 : 1);
  f(r, label, b.x + b.w / 2, b.y + Math.floor((b.h - 21) / 2), {
    size: 16,
    color: disabled ? '#ab9b99' : P.pale,
    weight: 650,
    align: 'center',
    maxWidth: b.w - 12,
    maxLines: 1,
  });
  if (!disabled) reg(hit, b, id, label, 'button', props);
}

export function describeV03NodeStatus(node) {
  if (!node) return '点选节点查看状态或前往可通行邻点';
  const name = node.label || node.shortName || node.id;
  if (node.isCurrent) return `${name}：当前所在位置`;
  if (node.canTravel) {
    const visitTag = node.visited ? '已访·可前往' : '未访·可前往';
    const costTag = node.travelCost != null ? `（耗时 ${node.travelCost} 时）` : '';
    return `${name}：${visitTag}${costTag}`;
  }
  if (node.blockedTravel) {
    return `${name}：暂不可前往 · ${node.disabledReason || '条件未满足'}`;
  }
  if (node.hasOutgoingMapEdge) {
    return `${name}：地图通道信息（当前无可执行移动动作）`;
  }
  if (node.visited) return `${name}：已访问 · 当前位置不可直达`;
  return `${name}：已揭示未访问 · 当前位置不可直达`;
}

function nodeVisualStyle(node, over) {
  if (node.isCurrent) {
    return {
      fill: '#544138',
      border: P.brass,
      borderWidth: 2,
      text: P.pale,
      dot: P.jade,
      hollow: false,
      blocked: false,
    };
  }
  if (node.blockedTravel) {
    return {
      fill: over ? '#3b242c' : P.lockedFill,
      border: over ? P.red : P.lockedBorder,
      borderWidth: over ? 2 : 1,
      text: '#d49a95',
      dot: P.red,
      hollow: false,
      blocked: true,
    };
  }
  if (node.canTravel && !node.visited) {
    return {
      fill: over ? '#334857' : '#202c3b',
      border: over ? P.brass : P.teal,
      borderWidth: over ? 2 : 1.5,
      text: over ? P.pale : P.teal,
      dot: P.teal,
      hollow: true,
      blocked: false,
    };
  }
  if (node.canTravel && node.visited) {
    return {
      fill: over ? '#4e3e37' : '#293344',
      border: over ? P.brass : P.blue,
      borderWidth: over ? 2 : 1.5,
      text: over ? P.pale : P.blue,
      dot: P.blue,
      hollow: false,
      blocked: false,
    };
  }
  if (node.visited) {
    return {
      fill: over ? '#343848' : '#232836',
      border: over ? P.dim : '#6b5e54',
      borderWidth: 1,
      text: P.note,
      dot: P.dim,
      hollow: false,
      blocked: false,
    };
  }
  return {
    fill: over ? '#252938' : P.fogFill,
    border: over ? '#7d859c' : P.fogBorder,
    borderWidth: 1,
    text: over ? '#b9c1d4' : P.fogText,
    dot: P.fogText,
    hollow: true,
    blocked: false,
  };
}

function drawGraphEdge(r, item, expanded = false) {
  const { edge, from, to } = item;
  const thick = expanded ? 2.5 : 1.6;
  if (edge.blockedFromCurrent) {
    dashedLine(r, from.cx, from.cy, to.cx, to.cy, P.lockedBorder, thick, expanded ? 8 : 5, expanded ? 6 : 4, 0.9);
    const mx = (from.cx + to.cx) * 0.5;
    const my = (from.cy + to.cy) * 0.5;
    const s = expanded ? 5.5 : 3;
    r.line(mx - s, my - s, mx + s, my + s, P.red, 1.6, 0.9);
    r.line(mx - s, my + s, mx + s, my - s, P.red, 1.6, 0.9);
  } else if (edge.activeFromCurrent) {
    const col = edge.bidirectional ? P.brass : P.teal;
    r.line(from.cx, from.cy, to.cx, to.cy, col, thick + 0.4, 0.95);
    if (!edge.bidirectional) {
      arrowHead(r, from.cx, from.cy, to.cx, to.cy, col, expanded ? 8 : 5, 0.95, expanded ? 0.68 : 0.58);
    }
  } else if (edge.traversed) {
    r.line(from.cx, from.cy, to.cx, to.cy, P.dim, thick, 0.78);
    if (!edge.bidirectional) {
      arrowHead(r, from.cx, from.cy, to.cx, to.cy, P.dim, expanded ? 7 : 4.5, 0.85, expanded ? 0.68 : 0.58);
    }
  } else {
    dashedLine(r, from.cx, from.cy, to.cx, to.cy, '#62697f', thick * 0.85, expanded ? 7 : 4, expanded ? 5 : 3, 0.72);
    if (!edge.bidirectional) {
      arrowHead(r, from.cx, from.cy, to.cx, to.cy, '#757e96', expanded ? 7 : 4.5, 0.8, expanded ? 0.68 : 0.58);
    }
  }

  if (expanded && Number.isFinite(Number(edge.cost))) {
    const mx = Math.round((from.cx + to.cx) * 0.5);
    const my = Math.round((from.cy + to.cy) * 0.5);
    const badge = `${edge.cost}时`;
    const bw = 30;
    r.rect(mx - bw / 2, my - 9, bw, 18, '#171923', 0.92);
    r.outline(mx - bw / 2, my - 9, bw, 18, edge.activeFromCurrent ? P.brass : '#51566a', 1);
    f(r, badge, mx, my - 7, {
      size: 11,
      color: edge.activeFromCurrent ? P.brass : P.note,
      align: 'center',
      weight: 650,
    });
  }
}

function drawMeshNode(r, item, ui, hit, idPrefix, expanded = false) {
  const { node, rect: n } = item;
  const id = idPrefix + node.id;
  const over = isHot(ui, id);
  const st = nodeVisualStyle(node, over);

  fill(r, n, st.fill);
  stroke(r, n, st.border, st.borderWidth);

  const iconX = n.x + (expanded ? 15 : 7);
  const iconY = n.y + Math.round(n.h / 2);
  if (st.blocked) {
    const s = expanded ? 5 : 2.6;
    r.line(iconX - s, iconY - s, iconX + s, iconY + s, P.red, 1.6);
    r.line(iconX - s, iconY + s, iconX + s, iconY - s, P.red, 1.6);
  } else if (st.hollow) {
    r.ring(iconX, iconY, expanded ? 5 : 2.6, st.dot, 1.4);
  } else {
    r.circle(iconX, iconY, expanded ? 4.5 : node.isCurrent ? 3 : 2.2, st.dot);
  }

  if (expanded) {
    f(r, node.label || node.shortName, n.x + 26, n.y + 6, {
      size: 14,
      color: st.text,
      weight: node.isCurrent || node.canTravel ? 720 : 560,
      maxWidth: n.w - 30,
      maxLines: 1,
    });
    const sub = node.isCurrent
      ? '当前所在'
      : node.canTravel
      ? `${node.visited ? '已访' : '未访'} · ${node.travelCost ?? 0}时`
      : node.blockedTravel
      ? '暂不可行'
      : node.visited
      ? '已访 · 不可直达'
      : '未访 · 不可直达';
    f(r, sub, n.x + 26, n.y + 26, {
      size: 11,
      color: node.blockedTravel ? '#d49a95' : node.canTravel ? P.brass : P.note,
      maxWidth: n.w - 30,
      maxLines: 1,
    });
  } else {
    f(r, node.shortName || node.label, n.x + 13, n.y + 4, {
      size: 11,
      color: st.text,
      weight: node.isCurrent || node.canTravel ? 720 : 560,
      maxWidth: n.w - 15,
      maxLines: 1,
    });
  }

  reg(hit, n, id, node.label || node.shortName, 'map-node', {
    nodeId: node.id,
    actionId: node.actionId,
    disabled: node.blockedTravel,
    disabledReason: node.disabledReason,
    mapState: node.displayState,
  });
}

export function drawV03Minimap(r, regionGraph, panelRect, ui = {}, hit) {
  woodFrame(r, panelRect, '#212331');
  heading(r, panelRect, '地区图', null);
  const ml = minimapLayout(regionGraph, panelRect);

  for (let yy = ml.graphArea.y; yy < ml.graphArea.y + ml.graphArea.h; yy += 16) {
    horizontal(r, ml.graphArea.x, yy, ml.graphArea.w, '#2b2e3d');
  }
  for (let xx = ml.graphArea.x; xx < ml.graphArea.x + ml.graphArea.w; xx += 16) {
    vertical(r, xx, ml.graphArea.y, ml.graphArea.h, '#2b2e3d');
  }

  compactBtn(r, ml.expandBtn, ui, hit, 'map:expand', '展开', {
    kind: 'map-expand',
    size: 12,
  });

  for (const edgeItem of ml.edges) drawGraphEdge(r, edgeItem, false);
  for (const nodeItem of ml.nodes) drawMeshNode(r, nodeItem, ui, hit, 'map:node:', false);

  fill(r, ml.statusStrip, '#171924', 0.94);
  stroke(r, ml.statusStrip, '#3e4254', 1);
  const hoverNodeId =
    typeof ui.hover === 'string' && ui.hover.startsWith('map:node:')
      ? ui.hover.slice('map:node:'.length)
      : null;
  const focusNodeId =
    typeof ui.focus === 'string' && ui.focus.startsWith('map:node:')
      ? ui.focus.slice('map:node:'.length)
      : null;
  const inspectId = hoverNodeId || focusNodeId || ui.mapFeedbackNodeId;
  const inspectNode = (regionGraph?.nodes ?? []).find(n => n.id === inspectId) ?? null;
  const statusText =
    ui.mapFeedbackText && !hoverNodeId && !focusNodeId
      ? ui.mapFeedbackText
      : describeV03NodeStatus(inspectNode);
  f(r, statusText, ml.statusStrip.x + 6, ml.statusStrip.y + 2, {
    size: 11,
    color: inspectNode?.blockedTravel ? P.red : inspectNode?.canTravel ? P.teal : P.note,
    maxWidth: ml.statusStrip.w - 10,
    maxLines: 1,
  });
}

export function drawV03ExpandedMapModal(r, viewModel, sceneBounds, ui = {}, hit) {
  r.rect(0, 0, sceneBounds.w, sceneBounds.h, '#0d0b12', 0.72);
  const regionGraph = viewModel.regionGraph;
  const layout = expandedMapLayout(regionGraph, sceneBounds);
  panelFrame(
    r,
    layout.panel,
    `${viewModel.title || '地区网图'} · 已揭示区域`,
    '地区网图 · 行动权限严格以当前可用动作清单为准',
    ui,
    hit,
    true
  );

  fill(r, layout.legendBar, '#1c1e2a');
  stroke(r, layout.legendBar, '#4c4347', 1);
  const legends = [
    { label: '当前所在', color: P.jade, hollow: false, blocked: false },
    { label: '已访·可前往', color: P.blue, hollow: false, blocked: false },
    { label: '未访·可前往', color: P.teal, hollow: true, blocked: false },
    { label: '已揭示未访', color: P.fogText, hollow: true, blocked: false },
    { label: '条件未满足', color: P.red, hollow: false, blocked: true },
    { label: '单向通道', color: P.teal, arrow: true },
  ];
  legends.forEach((item, idx) => {
    const lx = layout.legendBar.x + 16 + idx * 142;
    const ly = layout.legendBar.y + 18;
    if (item.arrow) {
      r.line(lx - 4, ly, lx + 14, ly, item.color, 2);
      arrowHead(r, lx - 4, ly, lx + 14, ly, item.color, 5);
    } else if (item.blocked) {
      r.line(lx, ly - 4, lx + 8, ly + 4, item.color, 1.8);
      r.line(lx, ly + 4, lx + 8, ly - 4, item.color, 1.8);
    } else if (item.hollow) {
      r.ring(lx + 4, ly, 4.5, item.color, 1.5);
    } else {
      r.circle(lx + 4, ly, 4.5, item.color);
    }
    f(r, item.label, lx + 18, layout.legendBar.y + 9, { size: 13, color: P.note });
  });

  fill(r, layout.graphArea, '#1a1d28');
  stroke(r, layout.graphArea, '#544a4c', 1.5);
  for (let yy = layout.graphArea.y + 24; yy < layout.graphArea.y + layout.graphArea.h; yy += 32) {
    horizontal(r, layout.graphArea.x + 2, yy, layout.graphArea.w - 4, '#242838');
  }
  for (let xx = layout.graphArea.x + 24; xx < layout.graphArea.x + layout.graphArea.w; xx += 32) {
    vertical(r, xx, layout.graphArea.y + 2, layout.graphArea.h - 4, '#242838');
  }

  for (const edgeItem of layout.edges) drawGraphEdge(r, edgeItem, true);
  for (const nodeItem of layout.nodes) drawMeshNode(r, nodeItem, ui, hit, 'expanded:node:', true);

  fill(r, layout.infoBar, '#1c1e2a');
  stroke(r, layout.infoBar, '#5a4946', 1);
  const hoveredId =
    typeof ui.hover === 'string' && ui.hover.startsWith('expanded:node:')
      ? ui.hover.slice('expanded:node:'.length)
      : ui.mapFeedbackNodeId || viewModel.position;
  const targetNode = (regionGraph?.nodes ?? []).find(n => n.id === hoveredId) ?? null;
  f(r, describeV03NodeStatus(targetNode), layout.infoBar.x + 16, layout.infoBar.y + 10, {
    size: 16,
    weight: 700,
    color: targetNode?.blockedTravel ? P.red : targetNode?.canTravel ? P.teal : P.brass,
    maxWidth: layout.infoBar.w - 32,
    maxLines: 1,
  });
  f(
    r,
    targetNode?.description || '点击带有可执行移动动作的邻点发起确认；未开放或未相邻节点不消耗行动时间。',
    layout.infoBar.x + 16,
    layout.infoBar.y + 36,
    {
      size: 13,
      color: P.note,
      maxWidth: layout.infoBar.w - 32,
      maxLines: 1,
    }
  );
}

export function drawV03SettlementModal(r, viewModel, sceneBounds, ui = {}, hit) {
  r.rect(0, 0, sceneBounds.w, sceneBounds.h, '#0d0b12', 0.76);
  const s = viewModel.settlement;
  if (!s) return;
  const layout = settlementLayout(sceneBounds, s.transitionActions);
  panelFrame(
    r,
    layout.panel,
    `${s.caseHeader.caseTitle} · 结案报告`,
    '时空管理局／v0.3 结案明细',
    ui,
    hit,
    false
  );

  // 1. Save-isolation banner
  const iso = layout.isolationBanner;
  fill(r, iso, '#1d2730');
  stroke(r, iso, '#5f8b8e', 1.5);
  r.rect(iso.x + 1, iso.y + 1, 5, iso.h - 2, P.teal);
  f(r, '独立试玩存档空间', iso.x + 18, iso.y + 6, { size: 14, weight: 750, color: P.teal });
  f(r, s.entryContext.saveNamespace, iso.x + 162, iso.y + 7, {
    size: 12,
    color: P.blue,
    maxWidth: iso.w - 178,
    maxLines: 1,
  });
  f(r, s.entryContext.isolationNote, iso.x + 18, iso.y + 27, {
    size: 12,
    color: P.pale,
    maxWidth: iso.w - 34,
    maxLines: 1,
  });

  // 2. Case summary & outcome strip (supports multi-line quote + concrete outcome)
  const sum = layout.summaryBox;
  fill(r, sum, '#1e1c28');
  stroke(r, sum, '#55474a', 1);
  f(r, s.caseHeader.caseTitle, sum.x + 16, sum.y + 7, { size: 15, weight: 720, color: P.brass });
  f(r, s.caseHeader.outcomeStatus, sum.x + sum.w - 16, sum.y + 8, {
    size: 13,
    weight: 700,
    color: viewModel.phase === 'failed' ? P.red : P.jade,
    align: 'right',
  });
  const lines = Array.isArray(s.caseHeader.outcomeLines) && s.caseHeader.outcomeLines.length
    ? s.caseHeader.outcomeLines
    : [s.caseHeader.summary];
  if (lines.length >= 2) {
    f(r, lines[0], sum.x + 16, sum.y + 30, {
      size: 14,
      weight: 650,
      color: P.pale,
      maxWidth: sum.w - 32,
      maxLines: 1,
    });
    f(r, lines.slice(1).join(' '), sum.x + 16, sum.y + 52, {
      size: 13,
      color: P.note,
      maxWidth: sum.w - 32,
      lineHeight: 16,
      maxLines: 2,
    });
  } else {
    f(r, lines[0] || '', sum.x + 16, sum.y + 32, {
      size: 13,
      color: P.note,
      maxWidth: sum.w - 32,
      lineHeight: 19,
      maxLines: 2,
    });
  }

  // 3. Four-column Rating / Score section: 解法 | 起评分 | 耗时调整 | 总分
  f(r, '结案评分明细', layout.scoreColumns[0].rect.x, layout.scoreHeaderY, {
    size: 15,
    weight: 740,
    color: P.brass,
  });
  const policyText = s.breakdown?.policy
    ? `策略：${s.breakdown.policy}${s.breakdown.configId ? ' · ' + s.breakdown.configId : ''}`
    : '按后端结案明细原样呈现';
  f(r, policyText, layout.panel.x + layout.panel.w - 28, layout.scoreHeaderY + 1, {
    size: 12,
    color: P.note,
    align: 'right',
  });

  const colAccents = {
    solution: P.blue,
    baseScore: P.brass,
    timeAdjustment: P.teal,
    totalScore: P.jade,
  };
  for (const colLayout of layout.scoreColumns) {
    const colData = s.scoreColumns.find(c => c.id === colLayout.id);
    const box = colLayout.rect;
    const accent = colAccents[colLayout.id] || P.brass;
    fill(r, box, '#1c1d29');
    stroke(r, box, '#5d4d4c', 1.5);
    r.rect(box.x + 1, box.y + 1, box.w - 2, 4, accent);
    f(r, colData?.title || colLayout.id, box.x + 14, box.y + 14, {
      size: 15,
      weight: 740,
      color: accent,
    });
    horizontal(r, box.x + 12, box.y + 40, box.w - 24, '#3d3744');
    const valColor =
      colLayout.id === 'timeAdjustment' && colData?.numericValue != null
        ? colData.numericValue < 0
          ? P.red
          : colData.numericValue > 0
          ? P.jade
          : P.pale
        : P.pale;
    if (colLayout.id === 'solution') {
      const valStr = String(colData?.valueText ?? '--');
      const isLong = valStr.length > 7;
      f(r, valStr, box.x + 14, box.y + (isLong ? 44 : 48), {
        size: isLong ? 14 : 18,
        weight: 740,
        color: P.pale,
        maxWidth: box.w - 28,
        lineHeight: 17,
        maxLines: 2,
      });
    } else {
      f(r, colData?.valueText ?? '--', box.x + 14, box.y + 48, {
        size: 22,
        weight: 780,
        color: valColor,
        maxWidth: box.w - 28,
        maxLines: 1,
      });
    }
    f(r, colData?.subText ?? '', box.x + 14, box.y + 84, {
      size: 12,
      color: P.note,
      maxWidth: box.w - 28,
      lineHeight: 14,
      maxLines: 2,
    });
  }

  // 4. Actual Elapsed Time vs parTime comparison section
  const tb = layout.timeBox;
  const tc = s.timeComparison;
  fill(r, tb, '#1c1d29');
  stroke(r, tb, '#5d4d4c', 1.5);
  f(r, '耗时与 parTime 对比', tb.x + 18, tb.y + 10, { size: 15, weight: 740, color: P.brass });
  f(r, tc.elapsedLabel, tb.x + 195, tb.y + 11, { size: 13, weight: 650, color: P.pale });
  f(r, tc.parLabel, tb.x + tb.w - 18, tb.y + 11, { size: 13, color: P.teal, align: 'right' });

  const bar = layout.timeBar;
  fill(r, bar, '#131520');
  stroke(r, bar, '#484d60', 1);
  const scaleMax = Math.max(tc.timeLimit || 0, tc.elapsedTime || 0, tc.parTime || 0, 1);
  const elapsedRatio = Math.min(1, Math.max(0.02, (tc.elapsedTime || 0) / scaleMax));
  const elapsedW = Math.max(8, Math.round(bar.w * elapsedRatio));
  const overPar = tc.parTime != null && tc.elapsedTime > tc.parTime;
  r.rect(bar.x + 1, bar.y + 1, elapsedW - 2, bar.h - 2, overPar ? '#c47b6c' : P.jade, 0.9);

  if (tc.parTime != null) {
    const parRatio = Math.min(0.98, Math.max(0.02, tc.parTime / scaleMax));
    const parX = Math.round(bar.x + bar.w * parRatio);
    r.line(parX, bar.y - 8, parX, bar.y + bar.h + 8, P.brass, 2.5);
    r.circle(parX, bar.y - 8, 3.5, P.brass);
    const labelX = Math.min(bar.x + bar.w - 94, Math.max(bar.x + 4, parX + 8));
    f(r, `parTime ${tc.parTime}`, labelX, bar.y - 16, {
      size: 11,
      color: P.brass,
      weight: 680,
    });
  }

  f(r, tc.deltaLabel, tb.x + 18, tb.y + 80, {
    size: 13,
    color: overPar ? P.red : P.note,
    maxWidth: tb.w - 36,
    maxLines: 1,
  });

  // 5. Footer actions (transition actions if present + restart + return home)
  for (const item of layout.transitionButtons) {
    modalButton(
      r,
      item.rect,
      ui,
      hit,
      'v03:transition:' + item.action.id,
      item.action.label,
      {
        disabled: item.action.disabled,
        props: { actionId: item.action.id },
      }
    );
  }
  modalButton(r, layout.restartBtn, ui, hit, 'v03:restart', '再次试玩', { quiet: false });
  modalButton(r, layout.returnHomeBtn, ui, hit, 'v03:finish-home', '返回主菜单', { quiet: true });
}

/**
 * Draw v0.3 box items using explicit (x, y, width, height) grid coordinates & usesLeft/maxUses.
 */
export function drawV03BoxItems(r, box, panelRect, ui = {}, hit) {
  const cx = panelRect.x + 20;
  const cy = panelRect.y + 55;
  const dx = 76;
  const dy = 51;
  const cols = Math.min(3, Math.max(1, box?.width || 3));
  const rows = Math.min(3, Math.max(1, box?.height || 3));
  const used = Array(cols * rows).fill(false);

  for (const obj of box?.items ?? []) {
    const tw = Math.min(cols, Math.max(1, obj.width || 1));
    const th = Math.min(rows, Math.max(1, obj.height || 1));
    let gx = obj.x;
    let gy = obj.y;
    if (gx == null || gy == null || gx < 0 || gy < 0 || gx + tw > cols || gy + th > rows) {
      gx = -1;
      gy = -1;
      for (let i = 0; i < cols * rows; i++) {
        const tx = i % cols;
        const ty = Math.floor(i / cols);
        if (tx + tw > cols || ty + th > rows) continue;
        let free = true;
        for (let oy = 0; oy < th && free; oy++) {
          for (let ox = 0; ox < tw; ox++) {
            if (used[(ty + oy) * cols + (tx + ox)]) free = false;
          }
        }
        if (free) {
          gx = tx;
          gy = ty;
          break;
        }
      }
    }
    if (gx < 0 || gy < 0) continue;
    for (let oy = 0; oy < th; oy++) {
      for (let ox = 0; ox < tw; ox++) {
        used[(gy + oy) * cols + (gx + ox)] = true;
      }
    }
    const n = rr(cx + gx * dx, cy + gy * dy, tw * dx - 3, th * dy - 2);
    const id = 'item:' + obj.id;
    const active = ui.selectedItem === obj.id;
    const over = isHot(ui, id);
    const depleted = obj.usesLeft != null && obj.usesLeft <= 0;
    fill(r, n, active ? '#51413d' : depleted ? '#2a222b' : over ? '#433537' : '#37303a');
    stroke(r, n, active ? P.jade : depleted ? P.lockedBorder : over ? P.brass : P.dim, active ? 2 : 1);

    // Compact pixel emblem for consumable-use tools vs carried originals
    if (obj.consumableUses) {
      const ix = n.x + 6;
      const iy = n.y + 5;
      r.rect(ix, iy + 3, 14, 9, active ? P.teal : depleted ? P.dim : P.brass);
      r.rect(ix + 3, iy + 1, 5, 2, active ? P.teal : P.dim);
      r.circle(ix + 7, iy + 7.5, 3, '#1d222e');
      r.circle(ix + 7, iy + 7.5, 1.5, active ? P.jade : P.blue);
    } else if (obj.origin === 'world') {
      const ix = n.x + 6;
      const iy = n.y + 5;
      r.rect(ix, iy + 1, 10, 12, '#cbb58d');
      r.rect(ix + 2, iy + 4, 6, 1.5, '#684f46');
      r.rect(ix + 2, iy + 7, 5, 1.5, '#684f46');
      r.circle(ix + 8, iy + 10, 2.5, '#b65b54');
    }

    const labelY = n.y + (obj.usesLeft != null || obj.origin === 'world' ? 18 : Math.max(6, Math.floor((n.h - 18) / 2)));
    f(r, obj.name, n.x + n.w / 2, labelY, {
      size: tw === 1 ? (obj.name.length > 4 ? 11 : 13) : 15,
      align: 'center',
      weight: 700,
      color: active ? '#d3e6cf' : depleted ? '#b89a97' : P.pale,
      maxWidth: n.w - 6,
      maxLines: 1,
    });
    if (obj.usesLeft != null) {
      const usesStr = obj.maxUses != null ? `${obj.usesLeft}/${obj.maxUses}` : `×${obj.usesLeft}`;
      f(r, usesStr, n.x + n.w - 5, n.y + 4, {
        size: 11,
        align: 'right',
        weight: 720,
        color: depleted ? P.red : active ? P.teal : P.brass,
      });
    } else if (obj.origin === 'world') {
      f(r, '原件', n.x + n.w - 5, n.y + 4, {
        size: 10,
        align: 'right',
        weight: 700,
        color: P.jade,
      });
    }
    reg(hit, n, id, obj.name, 'item', { itemId: obj.id, detail: obj.detail });
  }
}

/**
 * Single-canvas WebGL modal to pick an in-scene subject for a v0.3 `use` tool (e.g., instant camera),
 * showing remaining uses clearly before stepping into confirmation. Cancel deducts nothing.
 */
export function drawV03UsePickerModal(r, viewModel, itemObj, entries, sceneBounds, ui = {}, hit) {
  r.rect(0, 0, sceneBounds.w, sceneBounds.h, '#0d0b12', 0.72);
  const layout = usePickerLayout(sceneBounds, entries);
  const title = itemObj ? `${itemObj.name} · 选择对象` : '选择使用对象';
  panelFrame(
    r,
    layout.panel,
    title,
    '现场道具使用 · 选定对象后需再次确认，取消不扣次数与时间',
    ui,
    hit,
    true
  );

  const sb = layout.statusBar;
  fill(r, sb, '#1c232d');
  stroke(r, sb, '#54787d', 1.2);
  r.rect(sb.x + 1, sb.y + 1, 4, sb.h - 2, P.teal);
  const usesText =
    itemObj && itemObj.usesLeft != null
      ? `剩余次数：${itemObj.usesLeft}${itemObj.maxUses != null ? ' / ' + itemObj.maxUses : ''} 次`
      : '无次数上限';
  const depleted = itemObj && itemObj.usesLeft != null && itemObj.usesLeft <= 0;
  f(r, usesText, sb.x + 16, sb.y + 13, {
    size: 16,
    weight: 750,
    color: depleted ? P.red : P.teal,
  });
  f(r, `当前地点：${viewModel?.area?.name || viewModel?.position || '现场'}`, sb.x + sb.w - 16, sb.y + 14, {
    size: 14,
    color: P.note,
    align: 'right',
  });

  if (!layout.items.length) {
    fill(r, layout.listArea, '#1c1d29');
    stroke(r, layout.listArea, '#4d444b', 1);
    f(r, '当前地点没有可使用该道具的可见对象。', layout.listArea.x + 20, layout.listArea.y + 24, {
      size: 16,
      color: P.note,
    });
  } else {
    for (const { entry, rect: b } of layout.items) {
      const id = 'use-pick:' + entry.key;
      const disabled = !!entry.disabled;
      const over = !disabled && isHot(ui, id);
      fill(r, b, disabled ? '#24202b' : over ? '#344c54' : '#222b36');
      stroke(r, b, disabled ? '#51444e' : over ? P.brass : P.teal, over ? 2 : 1.2);
      r.rect(b.x + 1, b.y + 1, 4, b.h - 2, disabled ? '#6b5962' : over ? P.brass : P.teal);
      const costText = entry.cost > 0 ? `${entry.cost} 时` : '';
      f(r, entry.label, b.x + 14, b.y + 8, {
        size: 15,
        weight: 700,
        color: disabled ? '#9d9093' : P.pale,
        maxWidth: b.w - (costText ? 76 : 24),
        maxLines: 1,
      });
      if (costText) {
        f(r, costText, b.x + b.w - 12, b.y + 9, {
          size: 13,
          weight: 650,
          color: disabled ? '#7f7175' : P.brass,
          align: 'right',
        });
      }
      const subText = disabled
        ? entry.disabledReason || '当前不可使用'
        : `目标：${entry.targetLabel} · 点击进入确认`;
      f(r, subText, b.x + 14, b.y + 31, {
        size: 12,
        color: disabled ? '#c89a95' : P.note,
        maxWidth: b.w - 24,
        maxLines: 1,
      });
      reg(hit, b, id, entry.label, 'use-pick', {
        disabled,
        disabledReason: entry.disabledReason,
        actionId: entry.action.id,
        pickKey: entry.key,
      });
    }
  }

  modalButton(r, layout.cancelBtn, ui, hit, 'use-pick:cancel', '取消（不扣次）', { quiet: true });
}

/**
 * Story-agnostic architectural geometric WebGL backdrop when a v0.3 area does not specify an image.
 */
export function drawV03Backdrop(r, bounds, area, moment) {
  const { x, y, w, h } = bounds;
  const idx = hashString(area?.id || 'default') % BACKDROP_PALETTES.length;
  const palette = BACKDROP_PALETTES[idx];
  const horizon = Math.round(y + h * 0.56);

  r.rect(x, y, w, horizon - y, palette.sky);
  r.rect(x + 280, y + 48, w - 580, horizon - y - 48, palette.wall);
  r.outline(x + 280, y + 48, w - 580, horizon - y - 48, palette.accent, 1.5, 0.35);

  r.rect(x, horizon, w, y + h - horizon, palette.floor);
  r.rect(x, horizon - 2, w, 4, palette.accent, 0.4);
  for (let i = 1; i <= 5; i++) {
    const fy = horizon + Math.round(((y + h - horizon) * i * i) / 28);
    r.line(x, fy, x + w, fy, palette.accent, 1, 0.14);
  }
  const vanishX = x + w * 0.49;
  for (let i = -5; i <= 5; i++) {
    r.line(vanishX + i * 55, horizon, vanishX + i * 195, y + h, palette.accent, 1, 0.14);
  }

  const cx = x + w * 0.49;
  if (palette.motif === 'arch') {
    r.rect(cx - 210, y + 96, 36, horizon - y - 96, '#1a1d28', 0.85);
    r.rect(cx + 174, y + 96, 36, horizon - y - 96, '#1a1d28', 0.85);
    r.ring(cx, y + 230, 96, palette.accent, 2.5, 0.35);
    r.ring(cx, y + 230, 62, palette.accent, 1.5, 0.25);
  } else if (palette.motif === 'chevrons') {
    for (let k = 0; k < 3; k++) {
      const pad = 70 + k * 54;
      r.outline(cx - pad, y + 95 + k * 24, pad * 2, horizon - y - 105 - k * 24, palette.accent, 1.5, 0.28);
    }
  } else {
    for (let py = y + 115; py <= y + 265; py += 50) {
      r.rect(x + 310, py, w - 640, 8, '#191d27', 0.8);
      r.rect(x + 310, py + 2, w - 640, 2, palette.accent, 0.32);
    }
    r.rect(cx - 140, y + 140, 280, 150, '#1e2431', 0.6);
    r.outline(cx - 140, y + 140, 280, 150, palette.accent, 1.5, 0.35);
  }

  // Current location header plate inside safe top band
  const plateW = 580;
  const plateX = Math.round(cx - plateW / 2);
  const plateY = y + 18;
  r.rect(plateX, plateY, plateW, 50, '#161822', 0.9);
  r.outline(plateX, plateY, plateW, 50, palette.accent, 1.5, 0.72);
  r.rect(plateX + 2, plateY + 2, 4, 46, palette.accent, 0.9);
  f(r, area?.name || '外勤现场', plateX + 16, plateY + 6, {
    size: 16,
    weight: 700,
    color: P.pale,
    maxWidth: plateW - 28,
    maxLines: 1,
  });
  if (area?.description) {
    f(r, area.description, plateX + 16, plateY + 28, {
      size: 12,
      color: '#c4b4a4',
      maxWidth: plateW - 28,
      maxLines: 1,
    });
  }

  if (moment === '黄昏') {
    r.rect(x, y, w, h, '#362447', 0.19);
  }
}
