/**
 * v0.4 Desire WebGL UI Module (Single-Canvas WebGL, zero HTML UI elements):
 * - Pure layout geometry `v04SettlementLayout` (zero DOM dependency, unit-testable)
 * - `drawV04SettlementModal`:
 *     - Save-isolation banner (`summoning-prototype-v04:desire:self-interested`)
 *     - Ordered 5-step Witness Handover Sequence ribbon (展开原契 → 读条款 → 银子上秤 → 先收银后交契 → 自愿送返)
 *       reusing backend settlement outcome text with zero minigame
 *     - 4-column score breakdown (`解法 | 起评分 | 耗时调整 | 总分`)
 *     - Optional `report.notes[]` strip (zero space when absent/empty)
 *     - Actual `elapsed` vs `parTime` comparison bar
 * - `drawV04Journal`: explicit `查实事实` vs `人物说法` visual distinction, source & same-source dedup display
 * - `drawV04Sprite`: optional pixel-art fallback for v0.4 props/NPCs (e.g. public scale)
 */

const P = Object.freeze({
  plate: '#202431',
  wood: '#29212a',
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
  amber: '#e4b378',
  plum: '#d7c1d0',
});

const rr = (x, y, w, h) => ({ x, y, w, h });
const fill = (r, b, c, a = 1) => r.rect(b.x, b.y, b.w, b.h, c, a);
const stroke = (r, b, c, t = 1, a = 1) => r.outline(b.x, b.y, b.w, b.h, c, t, a);
const f = (
  r,
  value,
  x,
  y,
  { size = 16, color = P.pale, weight = 500, align = 'left', maxWidth, lineHeight, maxLines } = {}
) => r.text(value == null ? '' : String(value), x, y, { size, color, weight, align, maxWidth, lineHeight, maxLines });
const isHot = (ui, id) => ui.hover === id || ui.hover?.id === id || ui.focus === id || ui.focus?.id === id;
const reg = (hit, b, id, label, kind = 'button', props = {}) => hit?.({ ...b, id, label, kind, ...props });

function horizontal(r, x, y, w, c = P.line) {
  r.rect(x, y, w, 1, c);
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

function panelFrame(r, a, title, kicker) {
  r.rect(a.x + 7, a.y + 10, a.w, a.h, '#0d0b0f', 0.74);
  fill(r, a, '#262230');
  stroke(r, a, '#9c7350', 2);
  trim(r, a, P.brass, 3, 18);
  f(r, kicker, a.x + 26, a.y + 14, { size: 13, color: P.brass, weight: 700 });
  f(r, title, a.x + 26, a.y + 38, { size: 25, color: P.pale, weight: 750, maxWidth: a.w - 60, maxLines: 1 });
  r.line(a.x + 25, a.y + 76, a.x + a.w - 25, a.y + 76, '#5b4442', 2);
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

/**
 * Pure non-overlapping geometry for the v0.4 Settlement Modal inside 1440x810.
 * Zero DOM dependency so Node unit tests verify every rect fits inside `panel` with zero overlap.
 */
export function v04SettlementLayout(
  sceneBounds,
  { transitionActions = [], handoverSteps = null, notes = [], canReplayScene = false } = {}
) {
  const hasHandover = Array.isArray(handoverSteps) && handoverSteps.length > 0;
  const hasNotes = Array.isArray(notes) && notes.length > 0;

  const panelW = 980;
  const panelH = 696;
  const panel = rr(
    Math.round((sceneBounds.w - panelW) / 2),
    Math.round((sceneBounds.h - panelH) / 2),
    panelW,
    panelH
  );
  const x = panel.x + 28;
  const w = panel.w - 56;
  let cursorY = panel.y + 84;

  const isolationBanner = rr(x, cursorY, w, 46);
  cursorY += isolationBanner.h + 8;

  let handoverBox = null;
  let handoverStepRects = [];
  if (hasHandover) {
    handoverBox = rr(x, cursorY, w, 54);
    const stepCount = handoverSteps.length;
    const innerX = handoverBox.x + 12;
    const innerW = handoverBox.w - 24;
    const arrowGap = 14;
    const stepW = Math.floor((innerW - arrowGap * Math.max(0, stepCount - 1)) / Math.max(1, stepCount));
    handoverStepRects = handoverSteps.map((step, idx) => ({
      step,
      rect: rr(innerX + idx * (stepW + arrowGap), handoverBox.y + 22, stepW, 24),
    }));
    cursorY += handoverBox.h + 8;
  }

  const summaryH = hasHandover && hasNotes ? 104 : hasHandover ? 108 : 112;
  const summaryBox = rr(x, cursorY, w, summaryH);
  cursorY += summaryBox.h + 10;

  const scoreHeaderY = cursorY;
  cursorY += 22;

  const colGap = 14;
  const colW = Math.floor((w - colGap * 3) / 4);
  const scoreH = 108;
  const scoreColumns = ['solution', 'baseScore', 'timeAdjustment', 'totalScore'].map((id, i) => ({
    id,
    rect: rr(x + i * (colW + colGap), cursorY, colW, scoreH),
  }));
  cursorY += scoreH + 8;

  let notesBox = null;
  if (hasNotes) {
    notesBox = rr(x, cursorY, w, 36);
    cursorY += notesBox.h + 8;
  }

  const timeBox = rr(x, cursorY, w, 100);
  const timeBar = rr(timeBox.x + 18, timeBox.y + 48, timeBox.w - 36, 16);
  cursorY += timeBox.h + 14;

  const footerY = Math.min(panel.y + panel.h - 60, Math.max(cursorY, panel.y + panel.h - 62));
  const btnGap = 12;
  const transitionButtons = [];
  let tx = x;
  for (const act of transitionActions ?? []) {
    const bw = Math.min(200, Math.max(136, [...String(act.label || '')].length * 14 + 36));
    if (tx + bw <= x + w - 392) {
      transitionButtons.push({ action: act, rect: rr(tx, footerY, bw, 44) });
      tx += bw + btnGap;
    }
  }
  const replaySceneBtn =
    canReplayScene && tx + 172 <= x + w - 392 ? rr(tx, footerY, 172, 44) : null;
  const restartBtn = rr(x + w - 384, footerY, 184, 44);
  const returnHomeBtn = rr(x + w - 186, footerY, 186, 44);

  return {
    panel,
    isolationBanner,
    handoverBox,
    handoverStepRects,
    summaryBox,
    scoreHeaderY,
    scoreColumns,
    notesBox,
    timeBox,
    timeBar,
    transitionButtons,
    replaySceneBtn,
    restartBtn,
    returnHomeBtn,
  };
}

/**
 * Draw the v0.4 Desire Settlement Modal on the single WebGL canvas.
 */
export function drawV04SettlementModal(
  r,
  viewModel,
  sceneBounds,
  ui = {},
  hit,
  { canReplayScene = false } = {}
) {
  r.rect(0, 0, sceneBounds.w, sceneBounds.h, '#0d0b12', 0.78);
  const s = viewModel.settlement;
  if (!s) return;

  const handoverSteps = Array.isArray(s.handoverSteps) && s.handoverSteps.length ? s.handoverSteps : null;
  const notes = Array.isArray(s.notes) && s.notes.length ? s.notes : [];
  const layout = v04SettlementLayout(sceneBounds, {
    transitionActions: s.transitionActions,
    handoverSteps,
    notes,
    canReplayScene: !!canReplayScene,
  });

  panelFrame(
    r,
    layout.panel,
    `${s.caseHeader.caseTitle} · 结案报告`,
    s.kicker || '时空管理局／v0.4 结案明细'
  );

  // 1. Save-isolation banner
  const iso = layout.isolationBanner;
  fill(r, iso, '#1d2730');
  stroke(r, iso, '#5f8b8e', 1.5);
  r.rect(iso.x + 1, iso.y + 1, 5, iso.h - 2, P.teal);
  f(r, '独立试玩存档空间', iso.x + 16, iso.y + 5, { size: 13, weight: 750, color: P.teal });
  f(r, s.entryContext.saveNamespace, iso.x + 150, iso.y + 6, {
    size: 12,
    color: P.blue,
    maxWidth: iso.w - 166,
    maxLines: 1,
  });
  f(r, s.entryContext.isolationNote, iso.x + 16, iso.y + 24, {
    size: 11,
    color: P.pale,
    maxWidth: iso.w - 30,
    maxLines: 1,
  });

  // 2. Witness handover sequence ribbon (reuses settlement flow, zero minigame)
  if (layout.handoverBox && layout.handoverStepRects.length) {
    const hb = layout.handoverBox;
    fill(r, hb, '#211f2d');
    stroke(r, hb, '#7c624e', 1.2);
    r.rect(hb.x + 1, hb.y + 1, 4, hb.h - 2, P.brass);
    f(r, '公秤当场见证交割顺序（原契由本人持至收足现银后交出，不做小游戏）', hb.x + 14, hb.y + 4, {
      size: 11,
      weight: 700,
      color: P.brass,
      maxWidth: hb.w - 28,
      maxLines: 1,
    });
    layout.handoverStepRects.forEach(({ step, rect: sr }, idx) => {
      const isFinal = idx === layout.handoverStepRects.length - 1;
      fill(r, sr, isFinal ? '#243a33' : '#292638');
      stroke(r, sr, isFinal ? P.jade : '#80695b', 1);
      f(r, `${step.index}. ${step.label}`, sr.x + sr.w / 2, sr.y + 4, {
        size: 12,
        weight: 700,
        color: isFinal ? P.jade : P.pale,
        align: 'center',
        maxWidth: sr.w - 8,
        maxLines: 1,
      });
      if (idx < layout.handoverStepRects.length - 1) {
        const nextRect = layout.handoverStepRects[idx + 1].rect;
        const ax1 = sr.x + sr.w + 2;
        const ax2 = nextRect.x - 2;
        const ay = sr.y + Math.floor(sr.h / 2);
        r.line(ax1, ay, ax2, ay, P.brass, 1.8);
        r.line(ax2 - 4, ay - 3, ax2, ay, P.brass, 1.5);
        r.line(ax2 - 4, ay + 3, ax2, ay, P.brass, 1.5);
      }
    });
  }

  // 3. Verbatim settlement outcome text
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
  const lines =
    Array.isArray(s.caseHeader.outcomeLines) && s.caseHeader.outcomeLines.length
      ? s.caseHeader.outcomeLines
      : [s.caseHeader.summary];
  if (lines.length >= 2) {
    f(r, lines[0], sum.x + 16, sum.y + 29, {
      size: 14,
      weight: 650,
      color: P.pale,
      maxWidth: sum.w - 32,
      maxLines: 1,
    });
    f(r, lines.slice(1).join(' '), sum.x + 16, sum.y + 49, {
      size: 12,
      color: P.note,
      maxWidth: sum.w - 32,
      lineHeight: 16,
      maxLines: 3,
    });
  } else {
    f(r, lines[0] || '', sum.x + 16, sum.y + 32, {
      size: 13,
      color: P.note,
      maxWidth: sum.w - 32,
      lineHeight: 18,
      maxLines: 3,
    });
  }

  // 4. Four-column score breakdown
  f(r, '结案评分明细', layout.scoreColumns[0].rect.x, layout.scoreHeaderY, {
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
      f(r, valStr, box.x + 14, box.y + (isLong ? 41 : 45), {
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
      lineHeight: 14,
      maxLines: 2,
    });
  }

  // 5. Optional report.notes[] strip (zero height when empty)
  if (layout.notesBox && notes.length) {
    const nb = layout.notesBox;
    fill(r, nb, '#1e2531');
    stroke(r, nb, '#5c7c82', 1);
    r.rect(nb.x + 1, nb.y + 1, 4, nb.h - 2, P.teal);
    f(r, '附注：' + notes.join(' ｜ '), nb.x + 14, nb.y + 9, {
      size: 12,
      color: P.teal,
      weight: 620,
      maxWidth: nb.w - 26,
      maxLines: 1,
    });
  }

  // 6. Elapsed vs parTime bar
  const tb = layout.timeBox;
  const tc = s.timeComparison;
  fill(r, tb, '#1c1d29');
  stroke(r, tb, '#5d4d4c', 1.5);
  f(r, '耗时与 parTime 对比', tb.x + 18, tb.y + 10, { size: 14, weight: 740, color: P.brass });
  f(r, tc.elapsedLabel, tb.x + 190, tb.y + 11, { size: 13, weight: 650, color: P.pale });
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
    r.line(parX, bar.y - 7, parX, bar.y + bar.h + 7, P.brass, 2.5);
    r.circle(parX, bar.y - 7, 3.5, P.brass);
    const labelX = Math.min(bar.x + bar.w - 94, Math.max(bar.x + 4, parX + 8));
    f(r, `parTime ${tc.parTime}`, labelX, bar.y - 15, {
      size: 11,
      color: P.brass,
      weight: 680,
    });
  }

  f(r, tc.deltaLabel, tb.x + 18, tb.y + 73, {
    size: 12,
    color: overPar ? P.red : P.note,
    maxWidth: tb.w - 36,
    maxLines: 1,
  });

  // 7. Footer actions (reusing v03 action ids so app.mjs dispatch hooks need zero duplication)
  for (const item of layout.transitionButtons) {
    modalButton(r, item.rect, ui, hit, 'v03:transition:' + item.action.id, item.action.label, {
      disabled: item.action.disabled,
      props: { actionId: item.action.id },
    });
  }
  if (layout.replaySceneBtn) {
    modalButton(r, layout.replaySceneBtn, ui, hit, 'v04:settlement-replay', '重看交割现场', { quiet: true });
  }
  modalButton(r, layout.restartBtn, ui, hit, 'v03:restart', '再次试玩', { quiet: false });
  modalButton(r, layout.returnHomeBtn, ui, hit, 'v03:finish-home', '返回主菜单', { quiet: true });
}

/**
 * Pure non-overlapping layout for read-only same-page evidence sections (e.g. ledger 总栏 / 现银栏 / 兑票栏)
 * inside the Journal evidence card. Strictly read-only — registers zero hit boxes.
 */
export function v04JournalSectionsLayout(cardRect, sections = []) {
  if (!cardRect || !Array.isArray(sections) || !sections.length) return null;
  const padX = 18;
  const gap = 10;
  const innerX = cardRect.x + padX;
  const innerW = cardRect.w - padX * 2;
  const count = sections.length;
  const colW = Math.floor((innerW - gap * (count - 1)) / count);
  const captionY = cardRect.y + 72;
  const colY = cardRect.y + 92;
  const colH = 74;
  const columns = sections.map((section, idx) => ({
    section,
    rect: rr(innerX + idx * (colW + gap), colY, colW, colH),
  }));
  return {
    captionY,
    columns,
    footerY: colY + colH + 8,
  };
}

/**
 * Pure non-overlapping layout for read-only same-page evidence sections inside the immediate result modal.
 * Strictly read-only — registers zero hit boxes.
 */
export function v04ResultSectionsLayout(panelRect, sections = []) {
  if (!panelRect || !Array.isArray(sections) || !sections.length) return null;
  const padX = 26;
  const gap = 10;
  const innerX = panelRect.x + padX;
  const innerW = panelRect.w - padX * 2;
  const count = sections.length;
  const colW = Math.floor((innerW - gap * (count - 1)) / count);
  const captionY = panelRect.y + 148;
  const colY = panelRect.y + 168;
  const colH = 76;
  const columns = sections.map((section, idx) => ({
    section,
    rect: rr(innerX + idx * (colW + gap), colY, colW, colH),
  }));
  return {
    captionY,
    columns,
    footerY: colY + colH + 8,
  };
}

/**
 * Render read-only same-page evidence sections (zero hit registration, no fabricated evidence sources).
 */
export function drawV04ReadOnlySections(r, secLayout, { sRect, oRect, tOptions, COLORS, sourceLabel } = {}) {
  if (!secLayout || !Array.isArray(secLayout.columns) || !secLayout.columns.length) return;
  const firstRect = secLayout.columns[0].rect;
  const lastRect = secLayout.columns[secLayout.columns.length - 1].rect;
  const totalW = lastRect.x + lastRect.w - firstRect.x;
  const caption = sourceLabel
    ? `同页只读分栏（来源：${sourceLabel} · 共属一源，不另增证据出处）`
    : '同页只读分栏（共属同一来源，不另增证据出处）';
  r.text(caption, firstRect.x, secLayout.captionY, tOptions(12, COLORS.muted, 580, { maxWidth: totalW, maxLines: 1 }));
  for (let i = 0; i < secLayout.columns.length; i++) {
    const { section, rect: box } = secLayout.columns[i];
    sRect(box, '#171b27');
    oRect(box, '#536d73', 1);
    r.rect(box.x + 1, box.y + 1, box.w - 2, 3, i === 0 ? P.brass : P.teal);
    r.text(section.label || `分栏 ${i + 1}`, box.x + 10, box.y + 7, tOptions(13, i === 0 ? P.brass : P.teal, 720, {
      maxWidth: box.w - 20,
      maxLines: 1,
    }));
    r.rect(box.x + 8, box.y + 27, box.w - 16, 1, '#363d4d');
    r.text(section.text || '', box.x + 10, box.y + 33, tOptions(13, COLORS.cream, 520, {
      maxWidth: box.w - 20,
      lineHeight: 17,
      maxLines: 2,
    }));
  }
}

/**
 * Draw the v0.4 Investigation Journal inside the shared journal panel,
 * clearly differentiating 人物说法 (claim) vs 查实事实 / 身份事实 (fact),
 * and rendering read-only same-page sections when provided by the backend.
 */
export function drawV04Journal(r, a, d, viewModel, { button, para, sRect, oRect, tOptions, COLORS, change }) {
  const x = a.x + 26;
  const w = a.w - 52;
  const proof = viewModel.evidence[d.index];
  const idInfo = viewModel.v03Identity;
  const summary = viewModel.v03EvidenceSummary ?? {
    totalCount: viewModel.evidence.length,
    uniqueSourceCount: 0,
    factCount: 0,
    claimCount: 0,
  };
  const sourcesStr = idInfo.verifiedSources.length ? idInfo.verifiedSources.join('、') : '暂无';
  const headerMsg = idInfo.confirmed
    ? `身份已确认（独立核对来源：${sourcesStr}）。`
    : `身份待确认 · 已核实独立来源：${sourcesStr}。`;
  r.text(headerMsg, x, a.y + 90, tOptions(16, idInfo.confirmed ? P.jade : COLORS.cream, 650, { maxWidth: w, maxLines: 1 }));

  const photoCount = summary.photoCount ?? 0;
  const countMsg = photoCount > 0
    ? `共收录 ${summary.totalCount} 条 · 查实事实 ${summary.factCount ?? 0}（含影像 ${photoCount}）· 人物说法 ${summary.claimCount ?? 0} · 独立来源 ${summary.uniqueSourceCount} 处（影像沿用原件来源）`
    : `共收录 ${summary.totalCount} 条 · 查实事实 ${summary.factCount ?? 0} · 人物说法 ${summary.claimCount ?? 0} · 独立来源 ${summary.uniqueSourceCount} 处（说法不作身份或付款证明）`;
  r.text(countMsg, x, a.y + 114, tOptions(13, COLORS.muted, 520, { maxWidth: w, maxLines: 1 }));

  const cardRect = rr(x, a.y + 140, w, 232);
  sRect(cardRect, '#1e1c27');
  const cardBorder = proof
    ? proof.isClaim
      ? '#a87d63'
      : proof.isIdentityProof
      ? P.jade
      : '#648f94'
    : COLORS.cut;
  oRect(cardRect, cardBorder, proof ? 1.5 : 1);

  if (proof) {
    const barColor = proof.isClaim ? P.amber : proof.isIdentityProof ? P.jade : P.teal;
    r.rect(cardRect.x + 1, cardRect.y + 1, 5, cardRect.h - 2, barColor);

    const badgeStyles = {
      photo: { bg: '#1f3b40', border: P.teal, fg: P.teal },
      original: { bg: '#243a2e', border: P.jade, fg: P.jade },
      identityFact: { bg: '#203b31', border: P.jade, fg: P.jade },
      claim: { bg: '#3b2b28', border: P.amber, fg: P.amber },
      fact: { bg: '#1f323b', border: P.teal, fg: P.teal },
      traitCue: { bg: '#383125', border: P.brass, fg: P.brass },
    };
    const bs = badgeStyles[proof.mediaKind] || (proof.isClaim ? badgeStyles.claim : badgeStyles.fact);
    const badgeLabel = proof.mediaBadge || (proof.isClaim ? '人物说法' : '查实事实');
    const badgeW = Math.max(76, badgeLabel.length * 14 + 20);
    sRect(rr(x + 16, a.y + 150, badgeW, 24), bs.bg);
    oRect(rr(x + 16, a.y + 150, badgeW, 24), bs.border, 1.2);
    r.text(badgeLabel, x + 16 + badgeW / 2, a.y + 154, tOptions(13, bs.fg, 720, { align: 'center' }));

    const kindChip = proof.isClaim ? '说法' : '事实';
    const chipX = x + 24 + badgeW;
    sRect(rr(chipX, a.y + 150, 44, 24), proof.isClaim ? '#33242b' : '#1d2d33');
    oRect(rr(chipX, a.y + 150, 44, 24), proof.isClaim ? P.plum : P.blue, 1);
    r.text(kindChip, chipX + 22, a.y + 154, tOptions(12, proof.isClaim ? P.plum : P.blue, 700, { align: 'center' }));

    const source = proof.sourceLabel;
    r.text(
      source ? '来源：' + source : '来源：现场记录',
      chipX + 54,
      a.y + 154,
      tOptions(14, COLORS.brass, 650, { maxWidth: w - badgeW - 160, maxLines: 1 })
    );
    r.text(
      d.index + 1 + '／' + viewModel.evidence.length,
      x + w - 16,
      a.y + 154,
      tOptions(14, COLORS.muted, 650, { align: 'right' })
    );
    r.text(proof.title, x + 18, a.y + 184, tOptions(20, COLORS.cream, 700, { maxWidth: w - 34, maxLines: 1 }));

    const secLayout = v04JournalSectionsLayout(cardRect, proof.sections);
    let metaY = a.y + 290;
    if (secLayout) {
      drawV04ReadOnlySections(r, secLayout, { sRect, oRect, tOptions, COLORS, sourceLabel: proof.sourceLabel });
      metaY = secLayout.footerY;
    } else {
      r.text(
        proof.text || '已记入案卷。',
        x + 18,
        a.y + 214,
        tOptions(16, COLORS.cream, 500, { maxWidth: w - 34, lineHeight: 23, maxLines: 3 })
      );
    }

    if (proof.derivedFromLabel) {
      r.text('拍自原件：' + proof.derivedFromLabel, x + 18, metaY, tOptions(13, P.teal, 650, { maxWidth: w - 34, maxLines: 1 }));
      metaY += 19;
    }
    if (proof.sameSourcePeers?.length) {
      r.text(
        '同源不叠加：与「' + proof.sameSourcePeers.join('、') + '」同属一源',
        x + 18,
        metaY,
        tOptions(13, P.brass, 600, { maxWidth: w - 34, maxLines: 1 })
      );
      metaY += 19;
    }
    if (proof.capabilityNote) {
      r.text(
        proof.capabilityNote,
        x + 18,
        metaY,
        tOptions(13, proof.isClaim ? P.amber : proof.cannotVerifySeal ? '#efb6a8' : COLORS.muted, 560, {
          maxWidth: w - 34,
          lineHeight: 18,
          maxLines: secLayout ? 1 : 2,
        })
      );
      metaY += 19;
    }
    if (secLayout && proof.text && metaY <= cardRect.y + cardRect.h - 20) {
      r.text(proof.text, x + 18, metaY, tOptions(12, COLORS.muted, 500, { maxWidth: w - 34, maxLines: 1 }));
    }
  } else {
    para('还没有收录材料。点击场景目标调查线索，或在右侧地区图前往可通行节点。', x + 18, a.y + 170, w - 36, 18, COLORS.muted);
  }

  button(rr(x, a.y + 384, 120, 38), '上一条', 'proof-prev', () => change({ ...d, index: d.index - 1 }), {
    quiet: true,
    disabled: d.index <= 0,
  });
  button(rr(x + 130, a.y + 384, 120, 38), '下一条', 'proof-next', () => change({ ...d, index: d.index + 1 }), {
    quiet: true,
    disabled: d.index >= viewModel.evidence.length - 1,
  });
  const consumables = (viewModel.v03Box?.items ?? []).filter(it => it.usesLeft != null);
  const camText = consumables.length
    ? ' · ' + consumables.map(c => `${c.name}${c.itemId === 'I06' ? '相纸 ' : '剩 '}${c.usesLeft}/${c.maxUses ?? c.usesLeft}`).join(' · ')
    : '';
  const summaryText = `累计耗时 ${viewModel.elapsed} 时${viewModel.parTime != null ? ' · 基准 parTime ' + viewModel.parTime + ' 时' : ''}${viewModel.timeLimit != null ? ' · 预算 ' + viewModel.timeLimit + ' 时' : ''}${camText}`;
  para(summaryText, x, a.y + 436, w, 15, COLORS.brass);
}

/**
 * Optional pixel-art prop sprite fallback for v0.4 hotspot kinds not built into `scene-gl.mjs`.
 */
export function drawV04Sprite(r, kind, x, y, scale) {
  const rect = (dx, dy, w, h, c, a = 1) => r.rect(x + dx * scale, y + dy * scale, w * scale, h * scale, c, a);
  if (kind === 'scale' || kind === 'balance') {
    // Public market balance scale
    rect(-18, -5, 36, 7, '#5b473b');
    rect(-12, -9, 24, 5, '#8c6e54');
    rect(-2, -44, 4, 36, '#c79c63');
    rect(-24, -40, 48, 3, '#e0ae79');
    rect(-22, -37, 2, 13, '#b89468');
    rect(20, -37, 2, 13, '#b89468');
    rect(-28, -24, 14, 4, '#d9b583');
    rect(14, -24, 14, 4, '#d9b583');
    return true;
  }
  if (kind === 'ledger') {
    // Open broker ledger on wooden counter
    rect(-24, -14, 48, 18, '#554136');
    rect(-26, -16, 52, 5, '#8d6f59');
    rect(-18, -28, 36, 13, '#dfd0b0');
    rect(-1, -28, 2, 13, '#7b624d');
    rect(-14, -24, 10, 2, '#6c5849');
    rect(-14, -20, 9, 2, '#6c5849');
    rect(4, -24, 10, 2, '#6c5849');
    rect(4, -20, 8, 2, '#a3564c');
    return true;
  }
  return false;
}
