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

import {
  minimapLayout,
  expandedMapLayout,
  settlementLayout,
  transitionPreviewLayout,
  reportsLedgerLayout,
  usePickerLayout,
  pickupConfirmLayout,
  pairMatchLayout,
  rearrangeLayout,
} from './v03-layout.mjs';
import {
  resolvePreviewGridItems,
  findAlternatePickupRotation,
  getTransitionOption,
} from './v03-adapter.mjs';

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
  let statusText;
  if (ui.mapFeedbackText && !hoverNodeId && !focusNodeId) {
    statusText = ui.mapFeedbackText;
  } else if (inspectNode) {
    statusText = describeV03NodeStatus(inspectNode);
  } else {
    const exits = (regionGraph?.nodes ?? []).filter(n => n.canTravel);
    statusText = exits.length
      ? '可前往：' + exits.map(n => `${n.shortName || n.label}${n.travelCost != null ? `(${n.travelCost}时)` : ''}`).join(' · ')
      : describeV03NodeStatus(null);
  }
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
    targetNode?.description || '点击可达的相邻节点即可前往。点击未开放或不相邻的节点只查看信息，不消耗行动时间。',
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
  const reportsCount = Array.isArray(s.reports) ? s.reports.length : 0;
  const layout = settlementLayout(sceneBounds, s.transitionActions, { reportsCount });
  const caseProgressTag =
    s.totalCaseCount != null ? `第 ${(s.caseIndex ?? 0) + 1} / ${s.totalCaseCount} 案 · ` : '';
  const modalTitle = s.isCampaignFinished
    ? `${s.caseHeader.caseTitle} · 收官结案报告`
    : `${s.caseHeader.caseTitle} · 结案报告`;
  panelFrame(
    r,
    layout.panel,
    modalTitle,
    `时空管理局／v0.3 ${caseProgressTag}结案明细`,
    ui,
    hit,
    false
  );

  // 1. Save-isolation banner
  const iso = layout.isolationBanner;
  fill(r, iso, '#1d2730');
  stroke(r, iso, '#5f8b8e', 1.5);
  r.rect(iso.x + 1, iso.y + 1, 5, iso.h - 2, P.teal);
  f(r, '独立试玩存档空间', iso.x + 18, iso.y + 5, { size: 13, weight: 750, color: P.teal });
  f(r, s.entryContext.saveNamespace, iso.x + 152, iso.y + 6, {
    size: 12,
    color: P.blue,
    maxWidth: iso.w - 168,
    maxLines: 1,
  });
  f(r, s.entryContext.isolationNote, iso.x + 18, iso.y + 24, {
    size: 11,
    color: P.pale,
    maxWidth: iso.w - 34,
    maxLines: 1,
  });

  // 2. Case summary & outcome strip (supports multi-line quote + concrete outcome)
  const sum = layout.summaryBox;
  fill(r, sum, '#1e1c28');
  stroke(r, sum, '#55474a', 1);
  f(r, s.caseHeader.caseTitle, sum.x + 16, sum.y + 6, { size: 15, weight: 720, color: P.brass });
  f(r, s.caseHeader.outcomeStatus, sum.x + sum.w - 16, sum.y + 7, {
    size: 13,
    weight: 700,
    color: viewModel.phase === 'failed' ? P.red : s.isCampaignFinished ? P.teal : P.jade,
    align: 'right',
  });
  const lines = Array.isArray(s.caseHeader.outcomeLines) && s.caseHeader.outcomeLines.length
    ? s.caseHeader.outcomeLines
    : [s.caseHeader.summary];
  if (lines.length >= 2) {
    f(r, lines[0], sum.x + 16, sum.y + 28, {
      size: 13,
      weight: 650,
      color: P.pale,
      maxWidth: sum.w - 32,
      maxLines: 1,
    });
    f(r, lines.slice(1).join(' '), sum.x + 16, sum.y + 48, {
      size: 12,
      color: P.note,
      maxWidth: sum.w - 32,
      lineHeight: 15,
      maxLines: 2,
    });
  } else {
    f(r, lines[0] || '', sum.x + 16, sum.y + 30, {
      size: 13,
      color: P.note,
      maxWidth: sum.w - 32,
      lineHeight: 18,
      maxLines: 2,
    });
  }

  // 3. Four-column Rating / Score section: 解法 | 起评分 | 耗时调整 | 总分 (strictly separate from supplyPoints)
  f(r, '本案结案评分明细（四栏独立核算）', layout.scoreColumns[0].rect.x, layout.scoreHeaderY, {
    size: 14,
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
    f(r, colData?.title || colLayout.id, box.x + 14, box.y + 12, {
      size: 14,
      weight: 740,
      color: accent,
    });
    horizontal(r, box.x + 12, box.y + 36, box.w - 24, '#3d3744');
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
      f(r, valStr, box.x + 14, box.y + (isLong ? 40 : 44), {
        size: isLong ? 13 : 17,
        weight: 740,
        color: P.pale,
        maxWidth: box.w - 28,
        lineHeight: 16,
        maxLines: 2,
      });
    } else {
      f(r, colData?.valueText ?? '--', box.x + 14, box.y + 44, {
        size: 21,
        weight: 780,
        color: valColor,
        maxWidth: box.w - 28,
        maxLines: 1,
      });
    }
    f(r, colData?.subText ?? '', box.x + 14, box.y + 78, {
      size: 11,
      color: P.note,
      maxWidth: box.w - 28,
      lineHeight: 13,
      maxLines: 2,
    });
  }

  // 4. Actual Elapsed Time vs parTime comparison section
  const tb = layout.timeBox;
  const tc = s.timeComparison;
  fill(r, tb, '#1c1d29');
  stroke(r, tb, '#5d4d4c', 1.5);
  f(r, '耗时与 parTime 对比', tb.x + 18, tb.y + 8, { size: 14, weight: 740, color: P.brass });
  f(r, tc.elapsedLabel, tb.x + 188, tb.y + 9, { size: 13, weight: 650, color: P.pale });
  f(r, tc.parLabel, tb.x + tb.w - 18, tb.y + 9, { size: 13, color: P.teal, align: 'right' });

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
    r.line(parX, bar.y - 6, parX, bar.y + bar.h + 6, P.brass, 2.5);
    r.circle(parX, bar.y - 6, 3, P.brass);
    const labelX = Math.min(bar.x + bar.w - 94, Math.max(bar.x + 4, parX + 8));
    f(r, `parTime ${tc.parTime}`, labelX, bar.y - 15, {
      size: 11,
      color: P.brass,
      weight: 680,
    });
  }

  f(r, tc.deltaLabel, tb.x + 18, tb.y + 68, {
    size: 12,
    color: overPar ? P.red : P.note,
    maxWidth: tb.w - 36,
    maxLines: 1,
  });

  // 5. Separate Supply Points & Campaign Ledger band (never mixed with the 4 score columns)
  const spb = layout.supplyBalanceBox;
  fill(r, spb, '#19222b');
  stroke(r, spb, '#568085', 1.5);
  r.rect(spb.x + 1, spb.y + 1, spb.w - 2, 4, P.teal);
  f(r, '补给点账本（与评分分开）', spb.x + 14, spb.y + 12, {
    size: 14,
    weight: 740,
    color: P.teal,
  });
  horizontal(r, spb.x + 12, spb.y + 34, spb.w - 24, '#364d54');
  const spVal = s.supplyPoints != null ? `${s.supplyPoints} 点` : '--';
  f(r, spVal, spb.x + 14, spb.y + 42, {
    size: 26,
    weight: 800,
    color: P.pale,
  });
  const spStatusTag = s.isCampaignFinished
    ? '连关收官余额'
    : s.isAwaitingTransition
    ? '当前已确认余额'
    : s.supplyPoints != null
    ? '本次连关累计'
    : '单案未启用补给点';
  f(r, spStatusTag, spb.x + spb.w - 14, spb.y + 52, {
    size: 12,
    weight: 650,
    color: P.brass,
    align: 'right',
  });
  f(r, '仅经确认的回程兑换入账，不计入本案四栏分数，也不合并旧版局外钱包。', spb.x + 14, spb.y + 84, {
    size: 11,
    color: P.note,
    maxWidth: spb.w - 28,
    lineHeight: 16,
    maxLines: 3,
  });

  const clb = layout.campaignLedgerBox;
  fill(r, clb, '#1c1d29');
  stroke(r, clb, '#5a4c4d', 1.5);
  if (s.isCampaignFinished && s.lastTransition) {
    const lt = s.lastTransition;
    f(r, `收官回程清点 · ${lt.targetLabel || '管理局'}`, clb.x + 16, clb.y + 10, {
      size: 14,
      weight: 740,
      color: P.jade,
    });
    f(r, `末次兑换 +${lt.supplyPoints} 补给点`, clb.x + clb.w - 16, clb.y + 11, {
      size: 13,
      weight: 720,
      color: P.teal,
      align: 'right',
    });
    const exSummary = lt.exchange.length
      ? lt.exchange.map(e => `${e.label}(+${e.points})`).join('、')
      : '无兑换异界件';
    f(r, `回局兑换：${exSummary}`, clb.x + 16, clb.y + 34, {
      size: 12,
      color: P.pale,
      maxWidth: clb.w - 32,
      maxLines: 1,
    });
    const rfSummary = lt.refills.length
      ? lt.refills.map(rf => `${rf.label} ${rf.from}→${rf.to}`).join('、')
      : '无支给补满项';
    f(r, `带回支给：${lt.keep.map(k => k.label).join('、') || '无'}  ·  支给补满：${rfSummary}`, clb.x + 16, clb.y + 56, {
      size: 12,
      color: P.blue,
      maxWidth: clb.w - 32,
      maxLines: 1,
    });
    horizontal(r, clb.x + 14, clb.y + 80, clb.w - 28, '#383444');
    const reportRows = (s.reports ?? []).map(
      (rep, idx) =>
        `案${(rep.caseIndex ?? idx) + 1}「${rep.caseTitle}」${rep.totalScore != null ? rep.totalScore + '分' : '--'}（证据${rep.evidence?.length ?? 0}）`
    );
    f(
      r,
      reportRows.length ? `连关案卷：${reportRows.join('  |  ')}` : '连关案卷已归档。',
      clb.x + 16,
      clb.y + 90,
      {
        size: 12,
        color: P.brass,
        maxWidth: clb.w - 32,
        lineHeight: 18,
        maxLines: 2,
      }
    );
  } else if (s.isAwaitingTransition && (s.transitionOptions?.length ?? 0) > 0) {
    f(r, '关间转场待确认 · 请先预览清单再提交', clb.x + 16, clb.y + 10, {
      size: 14,
      weight: 740,
      color: P.brass,
    });
    f(
      r,
      `已归档 ${reportsCount} 案`,
      clb.x + clb.w - 16,
      clb.y + 11,
      { size: 12, color: P.note, align: 'right' }
    );
    s.transitionOptions.slice(0, 2).forEach((opt, i) => {
      const destText = opt.targetLabel ? `→ ${opt.targetLabel}` : '';
      const line = `${opt.label} ${destText}：带入 ${opt.keep.length} 件 · 兑换 ${opt.exchange.length} 件（+${opt.supplyPoints} 补给点）· 补满 ${opt.refills.length} 项`;
      f(r, line, clb.x + 16, clb.y + 36 + i * 24, {
        size: 12,
        color: i === 0 ? P.pale : P.teal,
        maxWidth: clb.w - 32,
        maxLines: 1,
      });
    });
    f(
      r,
      '点击下方转场按钮展开完整预览（带入物、单项/合计补给点、支给补满前后）；取消不提交，确认仅执行一次。',
      clb.x + 16,
      clb.y + 92,
      {
        size: 11,
        color: P.note,
        maxWidth: clb.w - 32,
        lineHeight: 16,
        maxLines: 2,
      }
    );
  } else {
    f(r, '连关案卷记录', clb.x + 16, clb.y + 12, { size: 14, weight: 740, color: P.brass });
    const summaryText = reportsCount
      ? (s.reports ?? [])
          .map(
            (rep, idx) =>
              `第 ${(rep.caseIndex ?? idx) + 1} 案 ${rep.caseTitle}：${rep.solutionLabel}（总分 ${rep.totalScore ?? '--'}）`
          )
          .join('\n')
      : '本轮结案明细已归档于独立存档槽，不改动旧版存档键。';
    f(r, summaryText, clb.x + 16, clb.y + 40, {
      size: 12,
      color: P.note,
      maxWidth: clb.w - 32,
      lineHeight: 20,
      maxLines: 4,
    });
  }

  // 6. Footer actions (transition preview triggers + reports review + restart + return home)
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
  if (layout.reportsReviewBtn) {
    modalButton(r, layout.reportsReviewBtn, ui, hit, 'v03:reports-ledger', '案卷回顾', {
      quiet: true,
    });
  }
  modalButton(r, layout.restartBtn, ui, hit, 'v03:restart', '再次试玩', { quiet: false });
  modalButton(
    r,
    layout.returnHomeBtn,
    ui,
    hit,
    'v03:finish-home',
    s.isAwaitingTransition ? '存返主菜单' : '返回主菜单',
    { quiet: true }
  );
}

/**
 * Single-canvas WebGL Stage 4 Transition Preview & Confirmation modal.
 * Shows carried items (`keep`), bureau supply refills before/after (`refills`),
 * return-to-bureau exchange list with per-item points (`exchange`), and total/balance supply points.
 * Switching options or cancelling NEVER dispatches; confirming dispatches strictly once.
 */
export function drawV03TransitionPreviewModal(
  r,
  viewModel,
  currentDialog,
  sceneBounds,
  ui = {},
  hit,
  callbacks = {}
) {
  r.rect(0, 0, sceneBounds.w, sceneBounds.h, '#0d0b12', 0.78);
  const s = viewModel?.settlement;
  const options = Array.isArray(s?.transitionOptions) ? s.transitionOptions : [];
  const active =
    getTransitionOption(viewModel, currentDialog?.actionId || currentDialog?.mode) ??
    options[0] ??
    null;
  if (!active) return;

  const layout = transitionPreviewLayout(sceneBounds, options);
  const confirmedBalance = s?.supplyPoints ?? viewModel?.supplyPoints ?? 0;
  const deltaPoints = active.supplyPoints ?? 0;
  const projectedBalance = confirmedBalance + deltaPoints;

  panelFrame(
    r,
    layout.panel,
    `${active.label} · 转场清点预览`,
    '关间交接预览 · 确认前不提交命令、不扣时间、不改存档',
    ui,
    hit,
    true
  );

  // Mode switcher tabs (zero dispatch on switch) + target badge
  fill(r, layout.modeBar, '#1c1e2a');
  stroke(r, layout.modeBar, '#51464d', 1);
  for (const tab of layout.modeTabs) {
    const id = 'transition-tab:' + tab.option.actionId;
    const chosen = tab.option.actionId === active.actionId;
    const over = isHot(ui, id);
    fill(r, tab.rect, chosen ? '#5a4035' : over ? '#3c3037' : '#252635');
    stroke(r, tab.rect, chosen ? P.brass : over ? P.teal : '#534952', chosen ? 2 : 1);
    f(r, tab.option.label, tab.rect.x + tab.rect.w / 2, tab.rect.y + 8, {
      size: 14,
      weight: chosen ? 740 : 620,
      color: chosen ? '#fff0d6' : P.pale,
      align: 'center',
      maxWidth: tab.rect.w - 12,
      maxLines: 1,
    });
    reg(hit, tab.rect, id, tab.option.label, 'transition-tab', {
      actionId: tab.option.actionId,
      mode: tab.option.mode,
      run: callbacks.onSelectOption ? () => callbacks.onSelectOption(tab.option) : undefined,
    });
  }

  fill(r, layout.targetBadge, '#19262d');
  stroke(r, layout.targetBadge, '#568085', 1.2);
  f(
    r,
    `下一站：${active.targetLabel || '待定'}  ·  耗时 ${active.cost ?? 0} 时`,
    layout.targetBadge.x + layout.targetBadge.w / 2,
    layout.targetBadge.y + 10,
    {
      size: 13,
      weight: 700,
      color: P.teal,
      align: 'center',
      maxWidth: layout.targetBadge.w - 16,
      maxLines: 1,
    }
  );

  // Quadrant 1: 带入物清单 (keep)
  const kb = layout.keepBox;
  fill(r, kb, '#1b1d28');
  stroke(r, kb, '#554a52', 1.2);
  r.rect(kb.x + 1, kb.y + 1, kb.w - 2, 28, '#262332');
  f(r, `带入物清单（共 ${active.keep.length} 件）`, kb.x + 12, kb.y + 6, {
    size: 13,
    weight: 740,
    color: P.brass,
  });
  f(r, '执行前剩次与箱内顺序', kb.x + kb.w - 12, kb.y + 7, {
    size: 11,
    color: P.note,
    align: 'right',
  });
  if (!active.keep.length) {
    f(r, '本次转场无保留带入物件。', kb.x + 14, kb.y + 44, { size: 13, color: P.note });
  } else {
    active.keep.slice(0, 5).forEach((it, idx) => {
      const ry = kb.y + 38 + idx * 27;
      const usesTag =
        it.usesLeft != null
          ? `剩 ${it.usesLeft}${it.maxUses != null ? '/' + it.maxUses : ''} 次`
          : '非消耗';
      const coordTag =
        it.x != null && it.y != null
          ? `(${it.x},${it.y})${it.rotation === 90 ? '·90°' : ''}`
          : '';
      f(r, `${idx + 1}. ${it.label}`, kb.x + 14, ry, {
        size: 13,
        weight: 680,
        color: P.pale,
        maxWidth: kb.w - 165,
        maxLines: 1,
      });
      f(r, [coordTag, usesTag].filter(Boolean).join(' · '), kb.x + kb.w - 14, ry + 1, {
        size: 12,
        color: it.usesLeft != null ? P.teal : P.note,
        align: 'right',
      });
    });
    if (active.keep.length > 5) {
      f(r, `…另含 ${active.keep.length - 5} 件保留物件`, kb.x + 14, kb.y + kb.h - 20, {
        size: 11,
        color: P.note,
      });
    }
  }

  // Quadrant 2: 支给补满前后 (refills)
  const rb = layout.refillsBox;
  fill(r, rb, '#1b1d28');
  stroke(r, rb, '#554a52', 1.2);
  r.rect(rb.x + 1, rb.y + 1, rb.w - 2, 28, '#232b34');
  f(r, `支给补满前后（共 ${active.refills.length} 项）`, rb.x + 12, rb.y + 6, {
    size: 13,
    weight: 740,
    color: P.teal,
  });
  f(r, '含原本已满支给', rb.x + rb.w - 12, rb.y + 7, {
    size: 11,
    color: P.note,
    align: 'right',
  });
  if (!active.refills.length) {
    f(
      r,
      active.mode === 'direct'
        ? '直行不回局：所有支给保留当前剩余次数，不补满。'
        : '箱内暂无有次数上限的支给物件。',
      rb.x + 14,
      rb.y + 44,
      { size: 13, color: P.note, maxWidth: rb.w - 28, lineHeight: 20, maxLines: 3 }
    );
  } else {
    active.refills.slice(0, 5).forEach((rf, idx) => {
      const ry = rb.y + 38 + idx * 27;
      f(r, rf.label, rb.x + 14, ry, {
        size: 13,
        weight: 680,
        color: P.pale,
        maxWidth: rb.w - 170,
        maxLines: 1,
      });
      const changeText = rf.alreadyFull
        ? `${rf.from} → ${rf.to}（原已满）`
        : `${rf.from} → ${rf.to}（补满 +${rf.delta}）`;
      f(r, changeText, rb.x + rb.w - 14, ry + 1, {
        size: 12,
        weight: 700,
        color: rf.alreadyFull ? P.blue : P.jade,
        align: 'right',
      });
    });
  }

  // Quadrant 3: 回局兑换清单（单项补给点）(exchange)
  const eb = layout.exchangeBox;
  fill(r, eb, '#1b1d28');
  stroke(r, eb, '#554a52', 1.2);
  r.rect(eb.x + 1, eb.y + 1, eb.w - 2, 28, '#2f242c');
  f(r, `回局兑换清单（共 ${active.exchange.length} 件）`, eb.x + 12, eb.y + 6, {
    size: 13,
    weight: 740,
    color: P.brass,
  });
  f(r, '单项补给点', eb.x + eb.w - 12, eb.y + 7, {
    size: 11,
    color: P.note,
    align: 'right',
  });
  if (!active.exchange.length) {
    f(
      r,
      active.mode === 'direct'
        ? '直行不兑换异界物件，箱内实物与布局原样带入下一案。'
        : '当前手提箱内无可兑换的异界物件（已消耗或舍弃的不入账）。',
      eb.x + 14,
      eb.y + 44,
      { size: 13, color: P.note, maxWidth: eb.w - 28, lineHeight: 20, maxLines: 3 }
    );
  } else {
    active.exchange.slice(0, 5).forEach((ex, idx) => {
      const ry = eb.y + 38 + idx * 27;
      f(r, `${idx + 1}. ${ex.label}`, eb.x + 14, ry, {
        size: 13,
        weight: 680,
        color: P.pale,
        maxWidth: eb.w - 130,
        maxLines: 1,
      });
      f(r, `+${ex.points} 补给点`, eb.x + eb.w - 14, ry + 1, {
        size: 13,
        weight: 720,
        color: P.brass,
        align: 'right',
      });
    });
    if (active.exchange.length > 5) {
      f(r, `…另含 ${active.exchange.length - 5} 件可兑换物件`, eb.x + 14, eb.y + eb.h - 20, {
        size: 11,
        color: P.note,
      });
    }
  }

  // Quadrant 4: 合计补给点与独立余额 (pointsBox)
  const pb = layout.pointsBox;
  fill(r, pb, '#18222a');
  stroke(r, pb, '#568085', 1.5);
  r.rect(pb.x + 1, pb.y + 1, pb.w - 2, 28, '#20323c');
  f(r, '补给点合计与余额（独立于四栏评分）', pb.x + 12, pb.y + 6, {
    size: 13,
    weight: 740,
    color: P.teal,
  });
  f(r, '本次转场增量', pb.x + 16, pb.y + 42, { size: 13, color: P.note });
  f(r, `+${deltaPoints} 补给点`, pb.x + pb.w - 16, pb.y + 39, {
    size: 18,
    weight: 780,
    color: deltaPoints > 0 ? P.jade : P.pale,
    align: 'right',
  });
  f(r, '当前已确认余额', pb.x + 16, pb.y + 72, { size: 13, color: P.note });
  f(r, `${confirmedBalance} 补给点`, pb.x + pb.w - 16, pb.y + 71, {
    size: 15,
    weight: 700,
    color: P.blue,
    align: 'right',
  });
  horizontal(r, pb.x + 14, pb.y + 98, pb.w - 28, '#36505a');
  f(r, '确认后累计余额', pb.x + 16, pb.y + 108, { size: 14, weight: 720, color: P.pale });
  f(r, `${projectedBalance} 补给点`, pb.x + pb.w - 16, pb.y + 104, {
    size: 20,
    weight: 800,
    color: P.brass,
    align: 'right',
  });
  f(r, '后端按确认时刻箱内实物重新核算；与本案结案四栏评分分开记账。', pb.x + 16, pb.y + 140, {
    size: 11,
    color: P.note,
    maxWidth: pb.w - 32,
    lineHeight: 16,
    maxLines: 2,
  });

  // Notice bar
  const nb = layout.noticeBar;
  const hasDialogErr = typeof currentDialog?.error === 'string' && currentDialog.error.trim().length > 0;
  fill(r, nb, hasDialogErr ? '#2c1c22' : '#1c1d28');
  stroke(r, nb, hasDialogErr ? P.red : '#554950', hasDialogErr ? 1.5 : 1);
  f(
    r,
    hasDialogErr
      ? currentDialog.error
      : active.disabled && active.disabledReason
      ? `暂不可执行：${active.disabledReason}`
      : '切换方案、查看明细或取消返回均不发送操作；确认后将写回当前独立 v0.3 存档槽。',
    nb.x + 14,
    nb.y + 12,
    {
      size: 13,
      color: hasDialogErr || active.disabled ? P.red : P.note,
      maxWidth: nb.w - 28,
      maxLines: 1,
    }
  );

  // Footer buttons
  const canConfirm = !active.disabled && !currentDialog?.committed;
  modalButton(r, layout.confirmBtn, ui, hit, 'transition-confirm-ok', `确认${active.label}`, {
    disabled: !canConfirm,
    props: { actionId: active.actionId, mode: active.mode, run: callbacks.onConfirm },
  });
  modalButton(r, layout.cancelBtn, ui, hit, 'transition-confirm-cancel', '取消返回（不提交）', {
    quiet: true,
    props: { run: callbacks.onCancel },
  });
  f(r, '取消不改动 revision 与余额 · 确认不二次提交', layout.hintRect.x, layout.hintRect.y, {
    size: 12,
    color: P.note,
    maxWidth: layout.hintRect.w,
    maxLines: 1,
  });
}

/**
 * Single-canvas WebGL Closed-Case Reports & Archived Evidence/Photos Ledger modal.
 */
export function drawV03ReportsLedgerModal(
  r,
  viewModel,
  currentDialog,
  sceneBounds,
  ui = {},
  hit,
  callbacks = {}
) {
  r.rect(0, 0, sceneBounds.w, sceneBounds.h, '#0d0b12', 0.78);
  const reports = Array.isArray(viewModel?.reports) ? viewModel.reports : [];
  const layout = reportsLedgerLayout(sceneBounds, reports);
  const caseIdx = reports.length
    ? Math.max(0, Math.min(reports.length - 1, currentDialog?.caseIdx ?? reports.length - 1))
    : 0;
  const rep = reports[caseIdx] ?? null;
  const evList = rep?.evidence ?? [];
  const evIdx = evList.length
    ? Math.max(0, Math.min(evList.length - 1, currentDialog?.evidenceIdx ?? 0))
    : 0;
  const ev = evList[evIdx] ?? null;

  panelFrame(
    r,
    layout.panel,
    '连关案卷与历史证据快照',
    '时空管理局／v0.3 历史案卷（含各案留存照片与来源属性）',
    ui,
    hit,
    true
  );

  for (const tab of layout.caseTabs) {
    const id = 'reports-case:' + tab.index;
    const chosen = tab.index === caseIdx;
    const over = isHot(ui, id);
    fill(r, tab.rect, chosen ? '#5a4035' : over ? '#3b3038' : '#232432');
    stroke(r, tab.rect, chosen ? P.brass : over ? P.teal : '#534952', chosen ? 2 : 1);
    f(
      r,
      `第 ${(tab.report.caseIndex ?? tab.index) + 1} 案 · ${tab.report.caseTitle}`,
      tab.rect.x + tab.rect.w / 2,
      tab.rect.y + 9,
      {
        size: 13,
        weight: chosen ? 740 : 600,
        color: P.pale,
        align: 'center',
        maxWidth: tab.rect.w - 14,
        maxLines: 1,
      }
    );
    reg(hit, tab.rect, id, tab.report.caseTitle, 'reports-case', {
      run: () => callbacks.onSelectCase?.(tab.index),
    });
  }

  const sb = layout.summaryBox;
  fill(r, sb, '#1d1e2b');
  stroke(r, sb, '#56494e', 1.2);
  if (rep) {
    f(r, `${rep.caseTitle} · ${rep.solutionLabel}`, sb.x + 16, sb.y + 12, {
      size: 16,
      weight: 740,
      color: P.brass,
      maxWidth: sb.w - 220,
      maxLines: 1,
    });
    f(r, `总分 ${rep.totalScore ?? '--'}`, sb.x + sb.w - 16, sb.y + 12, {
      size: 18,
      weight: 800,
      color: P.jade,
      align: 'right',
    });
    const statLine = `起评分 ${rep.baseScore ?? '--'} · 耗时调整 ${rep.timeAdjustment ?? '--'} · 耗时 ${rep.elapsed ?? '--'} 时${rep.parTime != null ? ' / parTime ' + rep.parTime + ' 时' : ''}`;
    f(r, statLine, sb.x + 16, sb.y + 42, { size: 13, color: P.pale, maxWidth: sb.w - 32, maxLines: 1 });
    const evSum = rep.evidenceSummary ?? { totalCount: evList.length, photoCount: 0, uniqueSourceCount: 0 };
    f(
      r,
      `结案快照共 ${evSum.totalCount} 条证据（${evSum.uniqueSourceCount} 处来源 · 照片 ${evSum.photoCount} 张）`,
      sb.x + 16,
      sb.y + 70,
      { size: 12, color: P.teal }
    );
  } else {
    f(r, '暂无已结案卷。', sb.x + 16, sb.y + 38, { size: 15, color: P.note });
  }

  const eb = layout.evidenceBox;
  fill(r, eb, '#1b1c28');
  stroke(r, eb, '#4f464e', 1.2);
  if (ev) {
    const badgeW = Math.max(66, (ev.mediaBadge || '记录').length * 14 + 20);
    fill(r, rr(eb.x + 16, eb.y + 14, badgeW, 24), ev.isPhoto ? '#1f3b40' : '#2d2a38');
    stroke(r, rr(eb.x + 16, eb.y + 14, badgeW, 24), ev.isPhoto ? P.teal : P.blue, 1);
    f(r, ev.mediaBadge || '记录', eb.x + 16 + badgeW / 2, eb.y + 18, {
      size: 12,
      weight: 720,
      color: ev.isPhoto ? P.teal : P.blue,
      align: 'center',
    });
    f(r, `来源：${ev.sourceLabel || '现场记录'}`, eb.x + 28 + badgeW, eb.y + 18, {
      size: 13,
      color: P.brass,
      maxWidth: eb.w - badgeW - 120,
      maxLines: 1,
    });
    f(r, `${evIdx + 1} / ${evList.length}`, eb.x + eb.w - 16, eb.y + 18, {
      size: 13,
      color: P.note,
      align: 'right',
    });
    f(r, ev.title, eb.x + 16, eb.y + 50, {
      size: 19,
      weight: 720,
      color: P.pale,
      maxWidth: eb.w - 32,
      maxLines: 1,
    });
    f(r, ev.text || '已归档结案证据。', eb.x + 16, eb.y + 84, {
      size: 15,
      color: P.pale,
      maxWidth: eb.w - 32,
      lineHeight: 22,
      maxLines: 3,
    });
    let my = eb.y + 158;
    if (ev.derivedFromLabel) {
      f(r, `拍自原件：${ev.derivedFromLabel}`, eb.x + 16, my, { size: 13, color: P.teal });
      my += 22;
    }
    if (ev.capabilityNote) {
      f(r, ev.capabilityNote, eb.x + 16, my, {
        size: 13,
        color: ev.cannotVerifySeal ? P.red : P.note,
        maxWidth: eb.w - 32,
        lineHeight: 18,
        maxLines: 2,
      });
    }
  } else {
    f(r, '本案结案快照未收录证据条目。', eb.x + 16, eb.y + 44, { size: 14, color: P.note });
  }

  modalButton(r, layout.prevEvBtn, ui, hit, 'reports-ev-prev', '上一条证据', {
    quiet: true,
    disabled: evIdx <= 0,
    props: { run: () => callbacks.onStepEvidence?.(-1) },
  });
  modalButton(r, layout.nextEvBtn, ui, hit, 'reports-ev-next', '下一条证据', {
    quiet: true,
    disabled: evIdx >= evList.length - 1,
    props: { run: () => callbacks.onStepEvidence?.(1) },
  });
  modalButton(r, layout.backBtn, ui, hit, 'reports-back', '返回结案页', {
    quiet: true,
    props: { run: callbacks.onBack },
  });
}

function drawBoxItemEmblem(r, obj, n, active, depleted) {
  const accent = active ? P.teal : depleted ? P.dim : P.brass;
  const ix = n.x + 6;
  const iy = n.y + 5;
  const itemId = obj.itemId || '';

  if (itemId === 'I06' || (obj.consumableUses && obj.width === 1 && obj.height === 1 && itemId !== 'I04')) {
    // Instant camera glyph
    r.rect(ix, iy + 3, 14, 9, accent);
    r.rect(ix + 3, iy + 1, 5, 2, active ? P.teal : P.dim);
    r.circle(ix + 7, iy + 7.5, 3, '#1d222e');
    r.circle(ix + 7, iy + 7.5, 1.5, active ? P.jade : P.blue);
    return;
  }
  if (itemId === 'I04') {
    // Twin-pad sampling strip glyph
    r.rect(ix + 1, iy + 2, 12, 11, '#263940');
    r.outline(ix + 1, iy + 2, 12, 11, active ? P.jade : P.teal, 1);
    r.rect(ix + 3, iy + 4, 3, 7, P.teal);
    r.rect(ix + 8, iy + 4, 3, 7, P.brass);
    return;
  }
  if (itemId === 'I02' || obj.rotatable) {
    // Rotatable wooden wedge glyph reflecting 0° (vertical) vs 90° (horizontal)
    if (obj.rotation === 90) {
      r.rect(ix, iy + 4, 18, 7, '#a5744f');
      r.rect(ix + 12, iy + 5, 6, 5, '#c99768');
      r.rect(ix + 2, iy + 6, 8, 2, '#5c3c29');
    } else {
      r.rect(ix + 2, iy + 1, 8, 16, '#a5744f');
      r.rect(ix + 3, iy + 11, 6, 6, '#c99768');
      r.rect(ix + 5, iy + 3, 2, 7, '#5c3c29');
    }
    return;
  }
  if (itemId === 'I03') {
    // Twin-drawer filing cabinet (2x2)
    r.rect(ix + 1, iy + 2, 22, 18, '#6f5542');
    r.outline(ix + 1, iy + 2, 22, 18, accent, 1.2);
    r.rect(ix + 4, iy + 5, 16, 5, '#46342c');
    r.rect(ix + 10, iy + 7, 4, 1.5, P.brass);
    r.rect(ix + 4, iy + 12, 16, 5, '#46342c');
    r.rect(ix + 10, iy + 14, 4, 1.5, P.brass);
    return;
  }
  if (itemId === 'I05') {
    // Spill-proof cup inside hard case (2x2)
    r.rect(ix + 1, iy + 2, 22, 18, '#303b49');
    r.outline(ix + 1, iy + 2, 22, 18, P.blue, 1.2);
    r.rect(ix + 7, iy + 6, 10, 12, '#8cb8be');
    r.rect(ix + 6, iy + 5, 12, 3, P.brass);
    r.rect(ix + 11, iy + 2, 2, 4, P.pale);
    return;
  }
  if (itemId === 'I01' || obj.origin === 'world') {
    // Receipt / document with wax seal
    r.rect(ix, iy + 1, 10, 12, '#cbb58d');
    r.rect(ix + 2, iy + 4, 6, 1.5, '#684f46');
    r.rect(ix + 2, iy + 7, 5, 1.5, '#684f46');
    r.circle(ix + 8, iy + 10, 2.5, '#b65b54');
    return;
  }
  // Generic geometric emblem for any synthetic/future item
  r.rect(ix + 2, iy + 3, 10, 10, '#303846');
  r.outline(ix + 2, iy + 3, 10, 10, accent, 1.2);
  r.circle(ix + 7, iy + 8, 2.5, accent);
}

/**
 * Draw v0.3 box items using explicit (x, y, width, height, rotation) grid coordinates & usesLeft/maxUses.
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
    const multiCell = tw * th > 1;
    fill(r, n, active ? '#51413d' : depleted ? '#2a222b' : over ? '#433537' : multiCell ? '#332e3d' : '#37303a');
    stroke(r, n, active ? P.jade : depleted ? P.lockedBorder : over ? P.brass : multiCell ? '#a88362' : P.dim, active ? 2 : 1.2);
    if (active) r.rect(n.x + 1, n.y + 1, 3, n.h - 2, P.jade);

    drawBoxItemEmblem(r, obj, n, active, depleted);

    // Top-right badge: remaining uses or size/origin
    if (obj.usesLeft != null) {
      const usesStr = obj.maxUses != null ? `${obj.usesLeft}/${obj.maxUses}` : `×${obj.usesLeft}`;
      f(r, usesStr, n.x + n.w - 5, n.y + 4, {
        size: 11,
        align: 'right',
        weight: 720,
        color: depleted ? P.red : active ? P.teal : P.brass,
      });
    } else if (multiCell) {
      f(r, `${tw}×${th}`, n.x + n.w - 5, n.y + 4, {
        size: 11,
        align: 'right',
        weight: 700,
        color: active ? P.teal : P.blue,
      });
    } else if (obj.origin === 'world') {
      f(r, '原件', n.x + n.w - 5, n.y + 4, {
        size: 10,
        align: 'right',
        weight: 700,
        color: P.jade,
      });
    }

    // Label placement tailored to 1x1, 2x1, 1x2, and 2x2 footprints
    if (tw >= 2 && th >= 2) {
      f(r, obj.name, n.x + n.w / 2, n.y + 34, {
        size: 14,
        align: 'center',
        weight: 720,
        color: active ? '#d3e6cf' : depleted ? '#b89a97' : P.pale,
        maxWidth: n.w - 12,
        lineHeight: 18,
        maxLines: 2,
      });
      f(r, obj.origin === 'world' ? '异界物件' : '随身装备', n.x + n.w / 2, n.y + n.h - 19, {
        size: 11,
        align: 'center',
        color: P.note,
        maxWidth: n.w - 12,
        maxLines: 1,
      });
    } else if (tw >= 2 && th === 1) {
      f(r, obj.name, n.x + 28, n.y + 16, {
        size: 13,
        align: 'left',
        weight: 700,
        color: active ? '#d3e6cf' : depleted ? '#b89a97' : P.pale,
        maxWidth: n.w - 36,
        maxLines: 1,
      });
      if (obj.rotatable) {
        f(r, `${tw}×${th}·90°`, n.x + n.w - 5, n.y + n.h - 15, {
          size: 10,
          align: 'right',
          color: P.teal,
        });
      }
    } else if (tw === 1 && th >= 2) {
      f(r, obj.name, n.x + n.w / 2, n.y + 32, {
        size: 12,
        align: 'center',
        weight: 700,
        color: active ? '#d3e6cf' : depleted ? '#b89a97' : P.pale,
        maxWidth: n.w - 8,
        lineHeight: 16,
        maxLines: 3,
      });
      const footTag = obj.rotatable ? `${tw}×${th}↻` : `${tw}×${th}`;
      f(r, footTag, n.x + n.w / 2, n.y + n.h - 17, {
        size: 10,
        align: 'center',
        color: obj.rotatable ? P.teal : P.note,
      });
    } else {
      const labelY = n.y + (obj.usesLeft != null || obj.origin === 'world' ? 19 : Math.max(6, Math.floor((n.h - 18) / 2)));
      f(r, obj.name, n.x + n.w / 2, labelY, {
        size: obj.name.length > 4 ? 11 : 13,
        align: 'center',
        weight: 700,
        color: active ? '#d3e6cf' : depleted ? '#b89a97' : P.pale,
        maxWidth: n.w - 6,
        maxLines: 1,
      });
    }

    reg(hit, n, id, obj.name, 'item', {
      itemId: obj.id,
      instanceId: obj.instanceId,
      detail: obj.detail,
    });
  }
}

function drawPreviewGrid(r, gridBox, gridPad, cellSize, gridStep, tiles = []) {
  fill(r, gridBox, '#181a24');
  stroke(r, gridBox, '#64524c', 1.5);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const cRect = rr(gridBox.x + gridPad + col * gridStep, gridBox.y + gridPad + row * gridStep, cellSize, cellSize);
      fill(r, cRect, '#222431');
      stroke(r, cRect, '#3e4154', 1);
      f(r, `${col},${row}`, cRect.x + 5, cRect.y + 4, { size: 10, color: '#585d74' });
    }
  }
  for (const tile of tiles) {
    const tw = Math.min(3, Math.max(1, tile.width || 1));
    const th = Math.min(3, Math.max(1, tile.height || 1));
    const tx = Math.max(0, Math.min(3 - tw, tile.x ?? 0));
    const ty = Math.max(0, Math.min(3 - th, tile.y ?? 0));
    const gap = gridStep - cellSize;
    const b = rr(
      gridBox.x + gridPad + tx * gridStep,
      gridBox.y + gridPad + ty * gridStep,
      tw * cellSize + (tw - 1) * gap,
      th * cellSize + (th - 1) * gap
    );
    const fillCol = tile.isNew ? '#1f4247' : tile.moved || tile.rotated ? '#453629' : '#312c3c';
    const borderCol = tile.isNew ? P.teal : tile.moved || tile.rotated ? P.brass : '#9a7a60';
    fill(r, b, fillCol, 0.96);
    stroke(r, b, borderCol, tile.isNew ? 2.2 : 1.5);
    if (tile.isNew) r.rect(b.x + 1, b.y + 1, 4, b.h - 2, P.teal);
    const badge = tile.isNew
      ? '新入箱'
      : tile.rotated
      ? '转90°'
      : tile.moved
      ? '调位'
      : `${tw}×${th}`;
    f(r, badge, b.x + b.w - 6, b.y + 5, {
      size: 11,
      align: 'right',
      weight: 720,
      color: tile.isNew ? P.teal : tile.moved || tile.rotated ? P.brass : P.note,
    });
    const labelSize = tw >= 2 ? 14 : tile.label.length > 4 ? 11 : 12;
    f(r, tile.label, b.x + b.w / 2, b.y + Math.max(22, Math.floor(b.h * 0.36)), {
      size: labelSize,
      align: 'center',
      weight: 720,
      color: P.pale,
      maxWidth: b.w - 10,
      lineHeight: 16,
      maxLines: th >= 2 ? 3 : 2,
    });
    const subParts = [`${tw}×${th}`];
    if (tile.rotation === 90) subParts.push('90°');
    if (tile.usesLeft != null) subParts.push(`剩${tile.usesLeft}/${tile.maxUses ?? tile.usesLeft}`);
    f(r, subParts.join(' · '), b.x + b.w / 2, b.y + b.h - 18, {
      size: 10,
      align: 'center',
      color: tile.isNew ? '#b9f3ea' : P.note,
      maxWidth: b.w - 8,
      maxLines: 1,
    });
  }
}

/**
 * Single-canvas WebGL Pickup Preview & Atomic Discard-and-Pickup Confirmation modal.
 */
export function drawV03PickupConfirmModal(r, viewModel, currentDialog, sceneBounds, ui = {}, hit, callbacks = {}) {
  r.rect(0, 0, sceneBounds.w, sceneBounds.h, '#0d0b12', 0.74);
  const action = currentDialog?.action;
  const preview = action?.pickupPreview;
  if (!action || !preview) return;
  const layout = pickupConfirmLayout(sceneBounds, preview);
  const selectedIdx =
    !preview.fits && preview.discardOptions.length > 0
      ? Math.max(0, Math.min(preview.discardOptions.length - 1, currentDialog.selectedDiscardIndex ?? 0))
      : null;
  const activeOption = selectedIdx != null ? preview.discardOptions[selectedIdx] : null;
  const basePlacements = preview.fits ? preview.placements : activeOption?.placements ?? [];
  const activePlacements =
    Array.isArray(currentDialog.customPlacements) && currentDialog.customPlacements.length > 0
      ? currentDialog.customPlacements
      : basePlacements;
  const altRotationPlacements = findAlternatePickupRotation(
    viewModel.v03Box,
    action,
    activePlacements,
    activeOption?.instanceIds ?? []
  );
  const previewTiles = resolvePreviewGridItems(viewModel.v03Box, action, activePlacements);

  panelFrame(
    r,
    layout.panel,
    action.label || '拾取确认',
    '随身手提箱 3×3 · 拾取预览与原子确认',
    ui,
    hit,
    true
  );

  // Left: 3x3 grid preview
  f(r, '3×3 落位预览', layout.gridHeader.x, layout.gridHeader.y + 4, {
    size: 15,
    weight: 740,
    color: P.brass,
  });
  f(r, `当前 ${viewModel.v03Box?.usedCells ?? 0}/9 格`, layout.gridHeader.x + layout.gridHeader.w, layout.gridHeader.y + 6, {
    size: 12,
    color: P.note,
    align: 'right',
  });
  drawPreviewGrid(r, layout.gridBox, layout.gridPad, layout.cellSize, layout.gridStep, previewTiles);

  fill(r, layout.gridLegend, '#1c1e2a');
  stroke(r, layout.gridLegend, '#4b4349', 1);
  const legendItems = [
    { label: '新入箱', color: P.teal },
    { label: '调位/旋转', color: P.brass },
    { label: '保留原位', color: '#9a7a60' },
  ];
  legendItems.forEach((it, idx) => {
    const lx = layout.gridLegend.x + 12 + idx * 90;
    const ly = layout.gridLegend.y + 18;
    r.rect(lx, ly - 5, 10, 10, it.color);
    f(r, it.label, lx + 15, ly - 7, { size: 11, color: P.note });
  });
  f(r, '切换方案仅预览，不改动背包与时钟', layout.gridLegend.x + 12, layout.gridLegend.y + 32, {
    size: 11,
    color: '#9fb0b6',
    maxWidth: layout.gridLegend.w - 20,
    maxLines: 1,
  });

  // Right: Status banner
  const sb = layout.statusBanner;
  const canConfirm = !action.disabled && (preview.fits || !!activeOption);
  fill(r, sb, preview.fits ? '#1d2b30' : activeOption ? '#312327' : '#2c1e24');
  stroke(r, sb, preview.fits ? P.teal : activeOption ? P.brass : P.red, 1.5);
  r.rect(sb.x + 1, sb.y + 1, 5, sb.h - 2, preview.fits ? P.teal : activeOption ? P.brass : P.red);
  const statusHeadline = preview.fits
    ? '可直接放入手提箱（无需舍弃）'
    : activeOption
    ? '当前格形放不下 · 需先舍弃旧物再拾取'
    : '当前无法放入手提箱';
  const costText = action.cost > 0 ? `耗时 ${action.cost} 时` : '不消耗时间';
  f(r, statusHeadline, sb.x + 16, sb.y + 10, {
    size: 16,
    weight: 740,
    color: preview.fits ? P.teal : activeOption ? P.brass : P.red,
    maxWidth: sb.w - 110,
    maxLines: 1,
  });
  f(r, costText, sb.x + sb.w - 14, sb.y + 12, {
    size: 14,
    weight: 700,
    color: P.brass,
    align: 'right',
  });
  const statusSub = preview.fits
    ? `确认后装入「${preview.incomingItem?.label || action.label}」，箱内现有物件全部保留。`
    : activeOption
    ? `当前余 ${viewModel.v03Box?.freeCells ?? 0} 格但形状不相容；确认后将原子舍弃所选旧物并装入新件。`
    : action.disabledReason || '没有可用的舍弃方案可腾出相容格形；可直接取消并保留原物。';
  f(r, statusSub, sb.x + 16, sb.y + 36, {
    size: 12,
    color: P.pale,
    maxWidth: sb.w - 28,
    lineHeight: 16,
    maxLines: 2,
  });

  // Right: Options / Placement summary
  const oa = layout.optionsArea;
  fill(r, oa, '#1b1d28');
  stroke(r, oa, '#4c454d', 1);
  if (preview.fits) {
    f(r, '入箱后布局明细', oa.x + 12, oa.y + 8, { size: 13, weight: 700, color: P.brass });
    const lines = previewTiles.map(t => {
      const tag = t.isNew ? '[新] ' : t.rotated ? '[转90°] ' : t.moved ? '[调位] ' : '';
      return `${tag}${t.label}（${t.width}×${t.height}）→ (${t.x}, ${t.y})`;
    });
    if (!lines.length) {
      f(r, '确认后将由引擎自动落位至 3×3 手提箱。', oa.x + 12, oa.y + 36, { size: 13, color: P.note });
    } else {
      lines.slice(0, 6).forEach((ln, i) => {
        f(r, ln, oa.x + 14, oa.y + 34 + i * 27, {
          size: 13,
          color: i === 0 || ln.startsWith('[新]') ? P.teal : P.pale,
          maxWidth: oa.w - 24,
          maxLines: 1,
        });
      });
    }
  } else if (layout.discardButtons.length > 0) {
    f(r, `可选舍弃方案（共 ${layout.discardButtons.length} 种，点击切换预览）`, oa.x + 12, oa.y + 7, {
      size: 13,
      weight: 700,
      color: P.brass,
    });
    for (const btn of layout.discardButtons) {
      const id = 'pickup-discard:' + btn.index;
      const chosen = btn.index === selectedIdx;
      const over = isHot(ui, id);
      const b = btn.rect;
      fill(r, b, chosen ? '#4f3334' : over ? '#3b2c35' : '#252332');
      stroke(r, b, chosen ? P.brass : over ? P.red : '#5b4b53', chosen ? 2 : 1);
      r.rect(b.x + 1, b.y + 1, 4, b.h - 2, chosen ? P.red : '#785a60');
      f(r, `方案 ${btn.index + 1}：舍弃 ${btn.option.summary}`, b.x + 12, b.y + 6, {
        size: 13,
        weight: 720,
        color: chosen ? '#ffe9d2' : P.pale,
        maxWidth: b.w - 22,
        maxLines: 1,
      });
      f(
        r,
        chosen ? '已选中 · 左侧为舍弃并拾取后的 3×3 排格' : '点击预览此舍弃方案',
        b.x + 12,
        b.y + 25,
        {
          size: 11,
          color: chosen ? P.brass : P.note,
          maxWidth: b.w - 22,
          maxLines: 1,
        }
      );
      reg(hit, b, id, `舍弃 ${btn.option.summary}`, 'pickup-discard', {
        discardIndex: btn.index,
        run: callbacks.onSelectDiscard ? () => callbacks.onSelectDiscard(btn.index) : undefined,
      });
    }
  } else {
    f(r, '无可舍弃恢复方案', oa.x + 12, oa.y + 10, { size: 14, weight: 700, color: P.red });
    f(
      r,
      '手提箱内无足够可舍弃物件以腾出该格形。您可以直接取消并保留当前物件，不消耗任何行动时间。',
      oa.x + 12,
      oa.y + 40,
      { size: 13, color: P.note, maxWidth: oa.w - 24, lineHeight: 20, maxLines: 4 }
    );
  }

  // Right: Detail box
  const db = layout.detailBox;
  const hasPickupErr = typeof currentDialog?.error === 'string' && currentDialog.error.trim().length > 0;
  fill(r, db, hasPickupErr ? '#2c1c22' : '#1c1d28');
  stroke(r, db, hasPickupErr ? P.red : '#4a434a', hasPickupErr ? 1.5 : 1);
  f(
    r,
    hasPickupErr
      ? currentDialog.error
      : action.detail || currentDialog?.target?.description || '确认后由后端原子复算背包格形；取消保留原物且不消耗时间。',
    db.x + 12,
    db.y + 10,
    { size: 13, color: hasPickupErr ? P.red : P.note, maxWidth: db.w - 24, lineHeight: 18, maxLines: 3 }
  );

  // Footer
  modalButton(
    r,
    layout.confirmBtn,
    ui,
    hit,
    'confirm-ok',
    preview.fits ? '确认携带' : '舍弃并携带',
    {
      disabled: !canConfirm,
      props: { run: callbacks.onConfirm },
    }
  );
  modalButton(r, layout.cancelBtn, ui, hit, 'confirm-cancel', '取消（保留原物）', {
    quiet: true,
    props: { run: callbacks.onCancel },
  });
  if (altRotationPlacements && callbacks.onToggleRotate) {
    const rotBtn = rr(layout.panel.x + layout.panel.w - 226, layout.confirmBtn.y, 200, 44);
    modalButton(r, rotBtn, ui, hit, 'pickup-rotate', '旋转预览（0°↔90°）', {
      quiet: true,
      props: { run: () => callbacks.onToggleRotate(altRotationPlacements) },
    });
  } else {
    f(r, '取消不发送操作 · 0 耗时', layout.hintRect.x, layout.hintRect.y, {
      size: 12,
      color: P.note,
      maxWidth: layout.hintRect.w,
      maxLines: 1,
    });
  }
}

/**
 * Single-canvas WebGL Dual-Point Sampling (`pairMatch`) picker modal.
 * Only projects player-contacted endpoints from `action.pairOptions`.
 */
export function drawV03PairMatchModal(r, viewModel, action, itemObj, currentDialog, sceneBounds, ui = {}, hit, callbacks = {}) {
  r.rect(0, 0, sceneBounds.w, sceneBounds.h, '#0d0b12', 0.74);
  const pairOptions = action?.pairOptions ?? { first: [], second: [] };
  const layout = pairMatchLayout(sceneBounds, pairOptions);
  const title = `${itemObj?.name || action?.label || '取样配对'} · 双点取样`;

  panelFrame(
    r,
    layout.panel,
    title,
    '双端比对 · 仅列出已接触的合格取样点，确认合法配对后才扣一次',
    ui,
    hit,
    true
  );

  const firstId = currentDialog?.firstTargetId ?? null;
  const secondId = currentDialog?.secondTargetId ?? null;
  const firstOpt = (pairOptions.first ?? []).find(o => o.id === firstId) ?? null;
  const secondOpt = (pairOptions.second ?? []).find(o => o.id === secondId) ?? null;

  // Status bar
  const sb = layout.statusBar;
  fill(r, sb, '#1c232d');
  stroke(r, sb, '#54787d', 1.2);
  r.rect(sb.x + 1, sb.y + 1, 4, sb.h - 2, P.teal);
  const usesText =
    itemObj && itemObj.usesLeft != null
      ? `剩余次数：${itemObj.usesLeft}${itemObj.maxUses != null ? ' / ' + itemObj.maxUses : ''} 次`
      : '次数由后端核验';
  const depleted = itemObj && itemObj.usesLeft != null && itemObj.usesLeft <= 0;
  f(r, usesText, sb.x + 16, sb.y + 8, {
    size: 15,
    weight: 740,
    color: depleted ? P.red : P.teal,
  });
  f(r, action?.cost > 0 ? `配对耗时：${action.cost} 时` : '不消耗时间', sb.x + 16, sb.y + 30, {
    size: 12,
    color: P.brass,
  });
  const pairSummary = `已选：${firstOpt?.label || '未选第一点'}  ↔  ${secondOpt?.label || '未选第二点'}`;
  f(r, pairSummary, sb.x + sb.w - 16, sb.y + 16, {
    size: 14,
    weight: 680,
    color: firstOpt && secondOpt ? P.jade : P.pale,
    align: 'right',
    maxWidth: sb.w - 230,
    maxLines: 1,
  });

  const drawEndpointColumn = (colRect, titleText, items, chosenId, otherChosenId, idPrefix, onSelect) => {
    fill(r, colRect, '#1b1d28');
    stroke(r, colRect, '#4f4650', 1.2);
    r.rect(colRect.x + 1, colRect.y + 1, colRect.w - 2, 28, '#252434');
    f(r, titleText, colRect.x + 12, colRect.y + 6, { size: 13, weight: 740, color: P.brass });
    f(r, `已接触 ${items.length} 处`, colRect.x + colRect.w - 12, colRect.y + 7, {
      size: 11,
      color: P.note,
      align: 'right',
    });

    if (!items.length) {
      f(r, '尚未亲自接触可比对的残留取样点。', colRect.x + 14, colRect.y + 52, {
        size: 13,
        color: P.note,
        maxWidth: colRect.w - 28,
        lineHeight: 20,
        maxLines: 3,
      });
      return;
    }

    for (const { option, rect: b } of items) {
      const id = idPrefix + option.id;
      const isSelected = chosenId === option.id;
      const isDupOther = otherChosenId != null && otherChosenId === option.id;
      const disabled = !!option.disabled || isDupOther;
      const over = !disabled && isHot(ui, id);
      fill(r, b, disabled ? '#231f2a' : isSelected ? '#284a4c' : over ? '#32424d' : '#232836');
      stroke(r, b, disabled ? '#4c424c' : isSelected ? P.jade : over ? P.brass : '#557379', isSelected || over ? 2 : 1.2);
      r.rect(b.x + 1, b.y + 1, 4, b.h - 2, disabled ? '#685762' : isSelected ? P.jade : P.teal);
      f(r, option.label, b.x + 14, b.y + 7, {
        size: 14,
        weight: 700,
        color: disabled ? '#968a92' : isSelected ? '#e7fff6' : P.pale,
        maxWidth: b.w - 60,
        maxLines: 1,
      });
      if (isSelected) {
        f(r, '已选', b.x + b.w - 12, b.y + 8, { size: 12, weight: 740, color: P.jade, align: 'right' });
      }
      const sub = isDupOther
        ? '已选作另一端，不可同端重复配对'
        : option.disabled
        ? option.disabledReason || '当前不可选作采样端点'
        : isSelected
        ? '再次点击可取消此端选择'
        : option.description || '点击选定为采样端点';
      f(r, sub, b.x + 14, b.y + 27, {
        size: 11,
        color: disabled ? '#c89a95' : isSelected ? P.teal : P.note,
        maxWidth: b.w - 24,
        maxLines: 1,
      });
      reg(hit, b, id, option.label, 'pair-option', {
        disabled,
        disabledReason: isDupOther ? '已选作另一端，不可同端重复配对' : option.disabledReason,
        run: disabled ? undefined : () => onSelect?.(option.id),
      });
    }
  };

  drawEndpointColumn(
    layout.firstCol,
    '第一取样点',
    layout.firstItems,
    firstId,
    secondId,
    'pair-first:',
    callbacks.onSelectFirst
  );
  drawEndpointColumn(
    layout.secondCol,
    '第二取样点',
    layout.secondItems,
    secondId,
    firstId,
    'pair-second:',
    callbacks.onSelectSecond
  );

  // Hint bar
  const hb = layout.hintBar;
  const ready = !action?.disabled && !!firstOpt && !!secondOpt && firstId !== secondId;
  fill(r, hb, '#1c1d28');
  stroke(r, hb, action?.disabled ? P.lockedBorder : ready ? P.jade : '#4f464e', 1);
  const hintMsg = action?.disabled && action.disabledReason
    ? action.disabledReason
    : ready
    ? `已选定「${firstOpt.label}」与「${secondOpt.label}」。点击下一步确认后才扣 1 次。`
    : '照片不具备实物残留取样资格。请分别选定两处已亲自接触的不同采样端点。';
  f(r, hintMsg, hb.x + 14, hb.y + 13, {
    size: 13,
    color: action?.disabled ? P.red : ready ? P.jade : P.note,
    maxWidth: hb.w - 28,
    maxLines: 1,
  });

  modalButton(r, layout.proceedBtn, ui, hit, 'pair-proceed', '下一步：确认配对', {
    disabled: !ready,
    props: { run: callbacks.onProceed },
  });
  modalButton(r, layout.cancelBtn, ui, hit, 'pair-cancel', '取消（不扣次）', {
    quiet: true,
    props: { run: callbacks.onCancel },
  });
}

/**
 * Single-canvas WebGL optional zero-cost suitcase rearrange modal.
 */
export function drawV03RearrangeModal(r, viewModel, action, currentDialog, sceneBounds, ui = {}, hit, callbacks = {}) {
  r.rect(0, 0, sceneBounds.w, sceneBounds.h, '#0d0b12', 0.74);
  const candidates = Array.isArray(currentDialog?.candidates) ? currentDialog.candidates : [];
  const layout = rearrangeLayout(sceneBounds, candidates);
  const selectedIdx = candidates.length
    ? Math.max(0, Math.min(candidates.length - 1, currentDialog?.selectedIndex ?? 0))
    : null;
  const activeCand = selectedIdx != null ? candidates[selectedIdx] : null;
  const tiles = activeCand
    ? resolvePreviewGridItems(viewModel.v03Box, null, activeCand.placements)
    : resolvePreviewGridItems(
        viewModel.v03Box,
        null,
        (viewModel.v03Box?.items ?? []).map(it => ({
          instanceId: it.instanceId,
          x: it.x ?? 0,
          y: it.y ?? 0,
          rotation: it.rotation ?? 0,
        }))
      );

  panelFrame(r, layout.panel, '整理手提箱排格', '3×3 合法排格 · 零耗时调整，取消不改动', ui, hit, true);
  drawPreviewGrid(r, layout.gridBox, layout.gridPad, layout.cellSize, layout.gridStep, tiles);

  const hasRearrErr = typeof currentDialog?.error === 'string' && currentDialog.error.trim().length > 0;
  fill(r, layout.infoBar, hasRearrErr ? '#2c1c22' : '#1c232d');
  stroke(r, layout.infoBar, hasRearrErr ? P.red : '#54787d', hasRearrErr ? 1.5 : 1.2);
  f(
    r,
    hasRearrErr
      ? currentDialog.error
      : '可在合法 3×3 格形内调整位置或旋转可转物件（0 行动时间）。',
    layout.infoBar.x + 14,
    layout.infoBar.y + 18,
    {
      size: 13,
      color: hasRearrErr ? P.red : P.pale,
      maxWidth: layout.infoBar.w - 28,
      maxLines: 1,
    }
  );

  fill(r, layout.listArea, '#1b1d28');
  stroke(r, layout.listArea, '#4d454e', 1);
  if (!layout.optionButtons.length) {
    f(r, '当前箱内暂无其他可切换的合法排格方案。', layout.listArea.x + 14, layout.listArea.y + 20, {
      size: 13,
      color: P.note,
    });
  } else {
    for (const btn of layout.optionButtons) {
      const id = 'rearrange-opt:' + btn.index;
      const chosen = btn.index === selectedIdx;
      const over = isHot(ui, id);
      fill(r, btn.rect, chosen ? '#35494d' : over ? '#2f3844' : '#232533');
      stroke(r, btn.rect, chosen ? P.jade : over ? P.brass : '#514a56', chosen ? 2 : 1);
      f(r, btn.option.label, btn.rect.x + 14, btn.rect.y + Math.max(8, Math.floor((btn.rect.h - 16) / 2)), {
        size: 14,
        weight: chosen ? 720 : 600,
        color: P.pale,
        maxWidth: btn.rect.w - 28,
        maxLines: 1,
      });
      reg(hit, btn.rect, id, btn.option.label, 'rearrange-opt', {
        run: () => callbacks.onSelect?.(btn.index),
      });
    }
  }

  modalButton(r, layout.applyBtn, ui, hit, 'rearrange-apply', '确认整理（0 时）', {
    disabled: !activeCand || action?.disabled,
    props: { run: callbacks.onApply },
  });
  modalButton(r, layout.cancelBtn, ui, hit, 'rearrange-cancel', '取消', {
    quiet: true,
    props: { run: callbacks.onCancel },
  });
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

  // Current location header plate inside safe top band (supports 2-line neutral opening brief without modal)
  const plateW = 736;
  const plateH = 60;
  const plateX = Math.round(cx - plateW / 2);
  const plateY = y + 12;
  r.rect(plateX, plateY, plateW, plateH, '#161822', 0.9);
  r.outline(plateX, plateY, plateW, plateH, palette.accent, 1.5, 0.72);
  r.rect(plateX + 2, plateY + 2, 4, plateH - 4, palette.accent, 0.9);
  f(r, area?.name || '外勤现场', plateX + 16, plateY + 5, {
    size: 15,
    weight: 700,
    color: P.pale,
    maxWidth: plateW - 28,
    maxLines: 1,
  });
  if (area?.description) {
    f(r, area.description, plateX + 16, plateY + 25, {
      size: 12,
      color: '#c4b4a4',
      maxWidth: plateW - 28,
      lineHeight: 16,
      maxLines: 2,
    });
  }

  if (moment === '黄昏') {
    r.rect(x, y, w, h, '#362447', 0.19);
  }
}
