import {remainingUses} from './v03-adapter.mjs';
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

// A read-only indicator with a fixed position per case. Only a live run projection can draw it.
export function drawV04TokenStrip(r, runTokens, rect = rr(1138, 768, 273, 38)) {
  if (!Array.isArray(runTokens?.slots) || runTokens.slots.length !== 4) return null;
  const slots = runTokens.slots;
  const litCount = slots.filter(slot => slot.lit).length;
  const lampSize = Math.min(rect.h - 8, Math.floor(rect.w * 0.13));
  const gap = Math.max(3, Math.round(lampSize * .20));
  const startX = rect.x + rect.w - 8 - slots.length * lampSize - (slots.length - 1) * gap;
  const lampY = rect.y + (rect.h - lampSize) / 2;
  const fontSize = Math.min(22, Math.round(rect.h * .55));
  fill(r, rect, '#18212a');
  stroke(r, rect, '#52616a', 1);
  f(r, `信物 ${litCount}/${slots.length}`, rect.x + 8, rect.y + (rect.h - fontSize * 1.3) / 2, {
    size: fontSize, color: P.pale, weight: 650, maxWidth: startX - rect.x - 12, maxLines: 1,
  });
  const lamps = slots.map((slot, i) => {
    const rect = rr(startX + i * (lampSize + gap), lampY, lampSize, lampSize);
    const fillColor = slot.lit ? '#f1c281' : '#26313e';
    fill(r, rect, fillColor);
    stroke(r, rect, slot.lit ? '#ffe3b5' : '#788899', slot.lit ? 2 : 1);
    const size = Math.round(lampSize * .67);
    f(r, i + 1, rect.x + lampSize / 2, rect.y + (lampSize - size * 1.3) / 2, {
      size, color: slot.lit ? '#392b25' : '#c1cbd5', align: 'center', weight: slot.lit ? 760 : 500,
    });
    return { id: slot.id, lit: slot.lit, rect, fill: fillColor };
  });
  return { rect, lamps, space: r.getProjection?.()?.mode === 'viewport' ? 'viewport' : 'logical' };
}

function panelFrame(r, a, title, kicker, runTokens = null, titleSize = null) {
  r.rect(a.x + 7, a.y + 10, a.w, a.h, '#0d0b0f', 0.74);
  fill(r, a, '#262230');
  stroke(r, a, '#9c7350', 2);
  trim(r, a, P.brass, 3, 18);
  const slim = a.w < 650;
  const stripW = slim ? Math.min(186, a.w - 140) : 256;
  const tokenStrip = drawV04TokenStrip(r, runTokens, rr(a.x + a.w - stripW - 18, a.y + 8, stripW, slim ? 26 : 40));
  const leftW = tokenStrip ? tokenStrip.rect.x - a.x - 36 : a.w - 60;
  f(r, kicker, a.x + 26, a.y + (titleSize ? 4 : 14), { size: 13, color: P.brass, weight: 700, maxWidth: leftW, maxLines: 1 });
  f(r, title, a.x + 26, a.y + (titleSize ? 76 - titleSize * 1.35 : 38), { size: titleSize ?? 25, color: P.pale, weight: 750, maxWidth: slim ? a.w - 60 : leftW, maxLines: 1 });
  r.line(a.x + 25, a.y + 76, a.x + a.w - 25, a.y + 76, '#5b4442', 2);
  return tokenStrip;
}

function modalButton(r, b, ui, hit, id, label, { chosen = false, quiet = false, disabled = false, props = {} } = {}) {
  const over = !disabled && isHot(ui, id);
  fill(r, b, disabled ? '#302936' : chosen ? '#765743' : over ? '#6b4a3a' : quiet ? '#322a37' : '#482f38');
  stroke(r, b, disabled ? '#52414b' : over || chosen ? P.brass : '#9c7350', over || chosen ? 2 : 1);
  const size = ui.buttonFontSize ?? 16;
  f(r, label, b.x + b.w / 2, b.y + Math.floor((b.h - size * 1.31) / 2), {
    size,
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
  {
    transitionActions = [],
    handoverSteps = null,
    notes = [],
    canReplayScene = false,
    canReplayExchange = false,
    isCampaign = false,
    reportsCount = 0,
    flashbacks = [],
    readingScale = null,
    handoverPage = 0,
    measure = null,
    resultOnly = false,
  } = {}
) {
  const hasHandover = Array.isArray(handoverSteps) && handoverSteps.length > 0;
  const hasNotes = Array.isArray(notes) && notes.length > 0;

  const paged = hasHandover && readingScale > 0;
  const panelW = paged ? sceneBounds.w - 32 : 980;
  const panelH = paged ? sceneBounds.h - 12 : 696;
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
  const flashbackButtons = [];
  if (isCampaign && Array.isArray(flashbacks) && flashbacks.length > 0) {
    let fbx = isolationBanner.x + isolationBanner.w - 10;
    for (const fb of flashbacks.slice(-2).reverse()) {
      const label = `重看闪回·${fb.title || fb.id}`;
      const bw = Math.min(188, Math.max(104, [...label].length * 12 + 22));
      fbx -= bw;
      if (fbx >= isolationBanner.x + Math.floor(isolationBanner.w * 0.48)) {
        flashbackButtons.unshift({ flashback: fb, label, rect: rr(fbx, isolationBanner.y + 8, bw, 30) });
        fbx -= 8;
      }
    }
  }
  cursorY += isolationBanner.h + 8;

  let handoverBox = null;
  let handoverStepRects = [];
  let pager = null;
  if (hasHandover) {
    handoverBox = rr(x, cursorY, w, paged ? 168 : 54);
    if (paged) {
      const size = 16 / readingScale;
      const lineHeight = 20 / readingScale;
      const headerHeight = 29 / readingScale;
      const cardWidth = (w - 36) / 2;
      const cardHeight = handoverBox.h - headerHeight - 6;
      const maxLines = Math.max(1, Math.floor((cardHeight - 6) / lineHeight));
      const cards = [];
      for (const step of handoverSteps) {
        const label = `${step.index}. ${step.label}`;
        let lines = wrapCardLines(label, cardWidth - 24, size, 700, measure);
        if (lines.length === 2 && measureCardWidth(lines[1],size,700,measure) < cardWidth / 3) {
          const balancedWidth = measureCardWidth(label,size,700,measure) / 2 + size;
          const balanced = wrapCardLines(label,balancedWidth,size,700,measure);
          if (balanced.length === 2) lines = balanced;
        }
        for (let i = 0; i < lines.length; i += maxLines) {
          cards.push({step, lines:lines.slice(i,i + maxLines)});
        }
      }
      const pages = Math.max(1, Math.ceil(cards.length / 2));
      const page = Math.max(0, Math.min(pages - 1, handoverPage));
      const buttonW = 62 / readingScale;
      const buttonY = cursorY + 3;
      pager = {page,pages,size,lineHeight,
        prev:rr(x + w - 2 * buttonW - 18, buttonY, buttonW, headerHeight - 6),
        next:rr(x + w - buttonW - 10, buttonY, buttonW, headerHeight - 6)};
      handoverStepRects = cards.slice(page * 2,page * 2 + 2).map((card,col) => ({
        ...card,rect:rr(x + 12 + col * (cardWidth + 12),cursorY + headerHeight,cardWidth,cardHeight),
      }));
    } else {
      const stepCount = handoverSteps.length;
      const innerX = handoverBox.x + 12;
      const innerW = handoverBox.w - 24;
      const arrowGap = 14;
      const stepW = Math.floor((innerW - arrowGap * Math.max(0, stepCount - 1)) / Math.max(1, stepCount));
      handoverStepRects = handoverSteps.map((step, idx) => ({
        step,
        rect: rr(innerX + idx * (stepW + arrowGap), handoverBox.y + 22, stepW, 24),
      }));
    }
    cursorY += handoverBox.h + 8;
  }

  const summaryH = hasHandover && hasNotes ? 104 : hasHandover ? 108 : 112;
  const summaryBox = rr(x, cursorY, w, summaryH);
  cursorY += summaryBox.h + 10;

  const scoreHeaderY = cursorY;
  cursorY += 22;

  const colGap = 14;
  const columns = resultOnly ? ['totalScore'] : ['solution', 'baseScore', 'timeAdjustment', 'totalScore'];
  const colW = Math.floor((w - colGap * (columns.length - 1)) / columns.length);
  const scoreH = 108;
  const scoreColumns = columns.map((id, i) => ({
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
  const btnGap = isCampaign ? 8 : 12;
  let restartBtn = null;
  let returnHomeBtn = null;
  let reportsReviewBtn = null;
  let leftMaxX;

  if (isCampaign) {
    returnHomeBtn = rr(x + w - 134, footerY, 134, 44);
    reportsReviewBtn = reportsCount > 0 ? rr(returnHomeBtn.x - btnGap - 102, footerY, 102, 44) : null;
    leftMaxX = (reportsReviewBtn ? reportsReviewBtn.x : returnHomeBtn.x) - btnGap;
  } else {
    restartBtn = rr(x + w - 384, footerY, 184, 44);
    returnHomeBtn = rr(x + w - 186, footerY, 186, 44);
    leftMaxX = x + w - 392;
  }

  const transitionButtons = [];
  let tx = x;
  for (const act of transitionActions ?? []) {
    const bw = isCampaign
      ? Math.min(184, Math.max(126, [...String(act.label || '')].length * 14 + 34))
      : Math.min(200, Math.max(136, [...String(act.label || '')].length * 14 + 36));
    if (tx + bw <= leftMaxX) {
      transitionButtons.push({ action: act, rect: rr(tx, footerY, bw, 44) });
      tx += bw + btnGap;
    }
  }
  let replayExchangeBtn = null;
  let replaySceneBtn = null;
  const dualW = isCampaign ? 118 : 156;
  const singleW = isCampaign ? 132 : 172;
  if (canReplayExchange && canReplayScene) {
    if (tx + dualW <= leftMaxX) {
      replayExchangeBtn = rr(tx, footerY, dualW, 44);
      tx += dualW + btnGap;
    }
    if (tx + dualW <= leftMaxX) {
      replaySceneBtn = rr(tx, footerY, dualW, 44);
      tx += dualW + btnGap;
    }
  } else if (canReplayExchange) {
    if (tx + singleW <= leftMaxX) {
      replayExchangeBtn = rr(tx, footerY, singleW, 44);
      tx += singleW + btnGap;
    }
  } else if (canReplayScene) {
    if (tx + singleW <= leftMaxX) {
      replaySceneBtn = rr(tx, footerY, singleW, 44);
      tx += singleW + btnGap;
    }
  }

  if (paged) {
    const buttons = [...transitionButtons.map(b => b.rect), replayExchangeBtn, replaySceneBtn,
      reportsReviewBtn, restartBtn, returnHomeBtn].filter(Boolean);
    const buttonWidth = (w - btnGap * (buttons.length - 1)) / buttons.length;
    buttons.forEach((button,index) => {
      button.x = x + index * (buttonWidth + btnGap);
      button.w = buttonWidth;
    });
  }
  return {
    pager,
    panel,
    isolationBanner,
    flashbackButtons,
    handoverBox,
    handoverStepRects,
    summaryBox,
    scoreHeaderY,
    scoreColumns,
    notesBox,
    timeBox,
    timeBar,
    transitionButtons,
    replayExchangeBtn,
    replaySceneBtn,
    reportsReviewBtn,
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
  { canReplayScene = false, canReplayExchange = false, readingScale = null, handoverPage = 0, onHandoverPage } = {}
) {
  r.rect(0, 0, sceneBounds.w, sceneBounds.h, '#0d0b12', 0.78);
  const s = viewModel.settlement;
  if (!s) return;

  const handoverSteps = Array.isArray(s.handoverSteps) && s.handoverSteps.length ? s.handoverSteps : null;
  const notes = Array.isArray(s.notes) && s.notes.length ? s.notes : [];
  const isCampaign = Boolean(viewModel.isV04Campaign);
  const reportsCount = Array.isArray(viewModel.reports) ? viewModel.reports.length : 0;
  const flashbacks = Array.isArray(viewModel.truth?.flashbacks) ? viewModel.truth.flashbacks : [];
  const layout = v04SettlementLayout(sceneBounds, {
    transitionActions: s.transitionActions,
    handoverSteps,
    notes,
    canReplayScene: !!canReplayScene,
    canReplayExchange: !!canReplayExchange,
    isCampaign,
    reportsCount,
    flashbacks, readingScale, handoverPage, measure:r.measure, resultOnly:s.resultOnly,
  });

  const tokenStrip = panelFrame(
    r,
    layout.panel,
    viewModel.phase === 'failed'
      ? `${s.caseHeader.caseTitle} · 本轮中止`
      : `${s.caseHeader.caseTitle} · 结案报告`,
    s.kicker || '时空管理局／结案明细',
    viewModel.runTokens,
    layout.pager ? 16 / readingScale : null
  );

  // 1. Save-isolation & Campaign Progress banner
  const iso = layout.isolationBanner;
  fill(r, iso, '#1d2730');
  stroke(r, iso, '#5f8b8e', 1.5);
  r.rect(iso.x + 1, iso.y + 1, 5, iso.h - 2, P.teal);
  const isoTextRight = layout.flashbackButtons.length ? layout.flashbackButtons[0].rect.x - 10 : iso.x + iso.w - 14;
  if (isCampaign) {
    const fragCount = viewModel.truth?.fragments?.length ?? 0;
    const reqFrag = viewModel.truth?.milestones?.requiredFragmentCount ?? 0;
    const campTop = `${viewModel.campaignLabel || '连关出征'} · 第 ${viewModel.runNumber ?? 1} 轮 · 本轮案卷分 ${viewModel.scoreTotal ?? 0} · 补给点 ${viewModel.supplyPoints ?? 0} · 碎片 ${fragCount}/${reqFrag}`;
    f(r, campTop, iso.x + 16, iso.y + 5, {
      size: 13,
      weight: 750,
      color: P.teal,
      maxWidth: Math.max(120, isoTextRight - (iso.x + 16)),
      maxLines: 1,
    });
    f(r, '本案结果已归入出征案卷。', iso.x + 16, iso.y + 24, {
      size: 11,
      color: P.pale,
      maxWidth: Math.max(120, isoTextRight - (iso.x + 16)),
      maxLines: 1,
    });
    for (const fbBtn of layout.flashbackButtons) {
      const id = `v04:replay-flashback:${fbBtn.flashback.id}`;
      const over = isHot(ui, id);
      fill(r, fbBtn.rect, over ? '#3b565e' : '#1f343c');
      stroke(r, fbBtn.rect, over ? P.brass : P.teal, over ? 1.8 : 1.2);
      f(r, fbBtn.label, fbBtn.rect.x + fbBtn.rect.w / 2, fbBtn.rect.y + 7, {
        size: 12,
        weight: 700,
        color: over ? '#fff1d7' : P.teal,
        align: 'center',
        maxWidth: fbBtn.rect.w - 8,
        maxLines: 1,
      });
      reg(hit, fbBtn.rect, id, fbBtn.label, 'flashback-replay', { flashbackId: fbBtn.flashback.id });
    }
  } else {
    f(r, '本案归档', iso.x + 16, iso.y + 5, { size: 13, weight: 750, color: P.teal });
    f(r, s.caseHeader.caseTitle, iso.x + 150, iso.y + 6, {
      size: 12,
      color: P.blue,
      maxWidth: iso.w - 166,
      maxLines: 1,
    });
    f(r, '可在案卷中回看本案经过。', iso.x + 16, iso.y + 24, {
      size: 11,
      color: P.pale,
      maxWidth: iso.w - 30,
      maxLines: 1,
    });
  }

  // 2. Declared step sequence ribbon (case-provided steps only; never invents case copy)
  if (layout.handoverBox && layout.handoverStepRects.length) {
    const hb = layout.handoverBox;
    fill(r, hb, '#211f2d');
    stroke(r, hb, '#7c624e', 1.2);
    r.rect(hb.x + 1, hb.y + 1, 4, hb.h - 2, P.brass);
    const pg = layout.pager;
    const heading = pg ? `现场步骤　${pg.page + 1} / ${pg.pages}` : '现场步骤';
    f(r, heading, hb.x + 14, hb.y + 4, {
      size: pg ? 15 / readingScale : 11,
      weight: 700,
      color: P.brass,
      maxWidth: hb.w - 28,
      maxLines: 1,
    });
    if (pg && pg.pages > 1) {
      const pageUi = {...ui,buttonFontSize:14 / readingScale};
      modalButton(r,pg.prev,pageUi,hit,'report:steps-prev','上一页',{
        disabled:pg.page === 0,props:{run:() => onHandoverPage(pg.page - 1)},
      });
      modalButton(r,pg.next,pageUi,hit,'report:steps-next','下一页',{
        disabled:pg.page + 1 === pg.pages,props:{run:() => onHandoverPage(pg.page + 1)},
      });
    }
    layout.handoverStepRects.forEach(({ step, rect: sr, lines }, idx) => {
      const isFinal = step === handoverSteps[handoverSteps.length - 1];
      const stepText = `${step.index}. ${step.label}`;
      const stepSize = pg ? pg.size : Math.min(12, (sr.w - 12) / Math.max(1, (r.measure?.(stepText,{size:12,weight:700}) ?? stepText.length * 12)) * 12);
      fill(r, sr, isFinal ? '#243a33' : '#292638');
      stroke(r, sr, isFinal ? P.jade : '#80695b', 1);
      f(r, pg ? lines.join('\n') : stepText, pg ? sr.x + 12 : sr.x + sr.w / 2, sr.y + 4, {
        size: stepSize,
        weight: 700,
        color: isFinal ? P.jade : P.pale,
        align: pg ? 'left' : 'center',
        maxWidth: pg ? undefined : sr.w - 8,
        lineHeight: pg?.lineHeight,
        maxLines: pg ? lines.length : 1,
      });
      if (!pg && idx < layout.handoverStepRects.length - 1) {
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

  if (!s.resultOnly) {
    f(r, '结案评分明细', layout.scoreColumns[0].rect.x, layout.scoreHeaderY, {
      size: 14,
      weight: 740,
      color: P.brass,
    });
  }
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
  const parTime = s.resultOnly ? null : tc.parTime;
  fill(r, tb, '#1c1d29');
  stroke(r, tb, '#5d4d4c', 1.5);
  f(r, s.resultOnly ? '行动时钟' : '用时与基准', tb.x + 18, tb.y + 10, { size: 14, weight: 740, color: P.brass });
  f(r, tc.elapsedLabel, tb.x + 190, tb.y + 11, { size: 13, weight: 650, color: P.pale });
  if (!s.resultOnly) f(r, tc.parLabel, tb.x + tb.w - 18, tb.y + 11, { size: 13, color: P.teal, align: 'right' });

  const bar = layout.timeBar;
  fill(r, bar, '#131520');
  stroke(r, bar, '#484d60', 1);
  const scaleMax = Math.max(tc.timeLimit || 0, tc.elapsedTime || 0, parTime || 0, 1);
  const elapsedRatio = Math.min(1, Math.max(0.02, (tc.elapsedTime || 0) / scaleMax));
  const elapsedW = Math.max(8, Math.round(bar.w * elapsedRatio));
  const overPar = parTime != null && tc.elapsedTime > parTime;
  r.rect(bar.x + 1, bar.y + 1, elapsedW - 2, bar.h - 2, overPar ? '#c47b6c' : P.jade, 0.9);

  if (parTime != null) {
    const parRatio = Math.min(0.98, Math.max(0.02, parTime / scaleMax));
    const parX = Math.round(bar.x + bar.w * parRatio);
    r.line(parX, bar.y - 7, parX, bar.y + bar.h + 7, P.brass, 2.5);
    r.circle(parX, bar.y - 7, 3.5, P.brass);
    const labelX = Math.min(bar.x + bar.w - 94, Math.max(bar.x + 4, parX + 8));
    f(r, `基准 ${parTime}`, labelX, bar.y - 15, {
      size: 11,
      color: P.brass,
      weight: 680,
    });
  }

  f(r, s.resultOnly ? `剩余预算 ${tc.remainingTime} 时` : tc.deltaLabel, tb.x + 18, tb.y + 73, {
    size: 12,
    color: overPar ? P.red : P.note,
    maxWidth: tb.w - 36,
    maxLines: 1,
  });

  // 7. Footer actions (reusing v03 action ids so app.mjs dispatch hooks need zero duplication)
  if (layout.pager) ui = {...ui,buttonFontSize:14 / readingScale};
  for (const item of layout.transitionButtons) {
    modalButton(r, item.rect, ui, hit, 'v03:transition:' + item.action.id, item.action.label, {
      disabled: item.action.disabled,
      props: { actionId: item.action.id },
    });
  }
  if (layout.replayExchangeBtn) {
    const replayExchangeLabel = viewModel?.confrontation?.replayExchangeLabel || '重看交割';
    modalButton(
      r,
      layout.replayExchangeBtn,
      ui,
      hit,
      'v04:settlement-replay-exchange',
      replayExchangeLabel,
      { quiet: true }
    );
  }
  if (layout.replaySceneBtn) {
    modalButton(
      r,
      layout.replaySceneBtn,
      ui,
      hit,
      'v04:settlement-replay',
      layout.replayExchangeBtn ? '重看送还' : '重看现场',
      { quiet: true }
    );
  }
  if (layout.reportsReviewBtn) {
    modalButton(r, layout.reportsReviewBtn, ui, hit, 'v03:reports-ledger', '案卷回顾', { quiet: true });
  }
  if (layout.restartBtn) {
    modalButton(r, layout.restartBtn, ui, hit, 'v03:restart', '再次试玩', { quiet: false });
  }
  modalButton(
    r,
    layout.returnHomeBtn,
    ui,
    hit,
    'v03:finish-home',
    isCampaign ? '存返主菜单' : '返回主菜单',
    { quiet: true }
  );
  return tokenStrip;
}

/**
 * Pure non-overlapping WebGL geometry for the v0.4 Campaign Bureau Hub modal
 * (`campaignStatus === 'resupply'` mid-run Bureau stop & `campaignStatus === 'finished'` end-of-run summary).
 */
export function v04CampaignHubLayout(sceneBounds, viewModel = {}) {
  const panelW = 1020;
  const panelH = 696;
  const panel = rr(
    Math.round((sceneBounds.w - panelW) / 2),
    Math.round((sceneBounds.h - panelH) / 2),
    panelW,
    panelH
  );
  const x = panel.x + 28;
  const w = panel.w - 56;
  const banner = rr(x, panel.y + 84, w, 54);

  const colGap = 16;
  const colW = Math.floor((w - colGap) / 2);
  const row1Y = panel.y + 148;
  const row1H = 224;
  const row2Y = row1Y + row1H + 14;
  const row2H = 224;

  const receiptBox = rr(x, row1Y, colW, row1H);
  const boxCard = rr(x + colW + colGap, row1Y, colW, row1H);
  const reportsBox = rr(x, row2Y, colW, row2H);
  const truthBox = rr(x + colW + colGap, row2Y, colW, row2H);

  const flashbacks = Array.isArray(viewModel?.truth?.flashbacks) ? viewModel.truth.flashbacks : [];
  const flashbackButtons = [];
  if (flashbacks.length > 0) {
    const shown = flashbacks.slice(0, 2);
    const fbGap = 8;
    const bw = Math.floor((truthBox.w - 28 - fbGap * Math.max(0, shown.length - 1)) / shown.length);
    shown.forEach((fb, idx) => {
      flashbackButtons.push({
        flashback: fb,
        label: `重看 · ${fb.title || fb.id}`,
        rect: rr(truthBox.x + 14 + idx * (bw + fbGap), truthBox.y + truthBox.h - 42, bw, 32),
      });
    });
  }

  const footerY = panel.y + 628;
  const returnHomeBtn = rr(x + w - 168, footerY, 168, 46);
  const reportsCount = Array.isArray(viewModel?.reports) ? viewModel.reports.length : 0;
  const reportsReviewBtn =
    reportsCount > 0 ? rr(returnHomeBtn.x - 12 - 140, footerY, 140, 46) : null;
  const leftMaxX = (reportsReviewBtn ? reportsReviewBtn.x : returnHomeBtn.x) - 12;

  const actions = viewModel?.actions ?? [];
  const endingEntry = viewModel?.campaignStatus === 'finished'
    ? actions.find(a => a?.entry === 'campaign' && a.v03Type === 'interact')
    : null;
  const transitionActions = actions.filter(a => a?.v03Type === 'transition');
  const transitionButtons = [];
  let tx = x;
  for (const act of transitionActions) {
    const bw = Math.min(248, Math.max(176, [...String(act.label || '')].length * 15 + 48));
    if (tx + bw <= leftMaxX) {
      transitionButtons.push({ action: act, rect: rr(tx, footerY, bw, 46) });
      tx += bw + 12;
    }
  }

  return {
    panel,
    banner,
    receiptBox,
    boxCard,
    reportsBox,
    truthBox,
    flashbackButtons,
    transitionButtons,
    endingButton: endingEntry ? { action: endingEntry, rect: rr(tx, footerY, Math.min(236, leftMaxX - tx), 46) } : null,
    reportsReviewBtn,
    returnHomeBtn,
  };
}

/**
 * Draw the v0.4 Campaign Bureau Hub modal (`resupply` and `finished`) strictly from backend snapshot data
 * (`lastTransition`, `box`, `reports`, `scoreTotal`, `supplyPoints`, `nextCaseTitle`, `truth`, `actions`).
 */
export function drawV04CampaignHubModal(r, viewModel, sceneBounds, ui = {}, hit) {
  r.rect(0, 0, sceneBounds.w, sceneBounds.h, '#0d0b12', 0.78);
  const layout = v04CampaignHubLayout(sceneBounds, viewModel);
  const isFinished = viewModel?.campaignStatus === 'finished';
  const totalCases = viewModel?.totalCaseCount ?? 3;
  const runNum = viewModel?.runNumber ?? 1;
  const campaignLabel = viewModel?.campaignLabel || '连关出征';

  const tokenStrip = panelFrame(
    r,
    layout.panel,
    isFinished
      ? `${viewModel?.title || '时空管理局'} · ${campaignLabel}结算`
      : `${viewModel?.title || '时空管理局'} · 关间补给与整备`,
    isFinished
      ? `时空管理局／${campaignLabel} · 第 ${runNum} 轮已完成`
      : `时空管理局／${campaignLabel} · 第 ${(viewModel?.caseIndex ?? 0) + 1}/${totalCases} 案后归局 · 第 ${runNum} 轮`,
    viewModel?.runTokens
  );

  // 1. Summary & Save-Isolation Banner
  const bn = layout.banner;
  fill(r, bn, '#1d2730');
  stroke(r, bn, '#5f8b8e', 1.5);
  r.rect(bn.x + 1, bn.y + 1, 5, bn.h - 2, isFinished ? P.jade : P.teal);
  const summary = isFinished
    ? `本轮 ${totalCases} 案已结 · 案卷总分 ${viewModel?.scoreTotal ?? 0} · 本轮补给点余额 ${viewModel?.supplyPoints ?? 0} 点`
    : `已停驻时空管理局 · 补给点余额 ${viewModel?.supplyPoints ?? 0} 点`;
  const ending = viewModel?.falseEnding;
  const endingSummary = isFinished && ending
    ? `${ending.title} · ${ending.description}`
    : layout.endingButton?.action.detail;
  f(
    r,
    endingSummary || summary,
    bn.x + 16,
    bn.y + 7,
    { size: 15, weight: 750, color: isFinished ? P.jade : P.teal, maxWidth: bn.w - 32, maxLines: 1 }
  );
  f(
    r,
    endingSummary ? summary : '已保留本轮案卷。',
    bn.x + 16,
    bn.y + 30,
    { size: 12, color: P.note, maxWidth: bn.w - 32, maxLines: 1 }
  );

  // 2. Top-Left: Actual lastTransition receipt
  const rb = layout.receiptBox;
  fill(r, rb, '#1b1d28');
  stroke(r, rb, '#568085', 1.4);
  r.rect(rb.x + 1, rb.y + 1, rb.w - 2, 30, '#20323c');
  f(r, '归局清点', rb.x + 14, rb.y + 7, { size: 13, weight: 740, color: P.teal });
  const lt = viewModel?.lastTransition ?? null;
  if (lt) {
    const afterPts = lt.supplyPointsAfter ?? viewModel?.supplyPoints ?? 0;
    f(r, `本次 +${lt.supplyPoints ?? 0} 点 · 余额 ${afterPts} 点`, rb.x + rb.w - 14, rb.y + 8, {
      size: 12,
      weight: 720,
      color: P.brass,
      align: 'right',
    });
    const exLines = lt.exchange?.length
      ? lt.exchange.map(e => `${e.label}（+${e.points} 补给点）`)
      : ['无交回兑换的异界物件'];
    f(r, '交回兑换：', rb.x + 14, rb.y + 40, { size: 12, weight: 700, color: P.brass });
    f(r, exLines.join('、'), rb.x + 84, rb.y + 40, {
      size: 12,
      color: P.pale,
      maxWidth: rb.w - 98,
      lineHeight: 18,
      maxLines: 2,
    });
    const rfLines = lt.refills?.length
      ? lt.refills.map(rf => `${rf.label} ${rf.from}→${rf.to}${rf.alreadyFull ? '（原已满）' : ''}`)
      : ['无须补满的支给件'];
    f(r, '支给补满：', rb.x + 14, rb.y + 84, { size: 12, weight: 700, color: P.teal });
    f(r, rfLines.join('、'), rb.x + 84, rb.y + 84, {
      size: 12,
      color: P.jade,
      maxWidth: rb.w - 98,
      lineHeight: 18,
      maxLines: 2,
    });
    const keepLines = lt.keep?.length
      ? lt.keep.map(k => k.label)
      : ['无保留支给件'];
    f(r, '保留支给：', rb.x + 14, rb.y + 128, { size: 12, weight: 700, color: P.blue });
    f(r, keepLines.join('、'), rb.x + 84, rb.y + 128, {
      size: 12,
      color: P.pale,
      maxWidth: rb.w - 98,
      lineHeight: 18,
      maxLines: 2,
    });
    f(
      r,
      viewModel?.area?.description || '管理局已收下本次交回的异界物件，并补满随身支给件的可用次数。',
      rb.x + 14,
      rb.y + 174,
      { size: 11.5, color: P.note, maxWidth: rb.w - 28, lineHeight: 16, maxLines: 2 }
    );
  } else {
    f(r, '当前暂无已记录的转场回执。', rb.x + 14, rb.y + 48, { size: 13, color: P.note });
  }

  // 3. Top-Right: Current Suitcase (`box.items`) + Next Destination
  const bc = layout.boxCard;
  fill(r, bc, '#1b1d28');
  stroke(r, bc, '#5b4c4e', 1.4);
  r.rect(bc.x + 1, bc.y + 1, bc.w - 2, 30, '#272332');
  const boxItems = viewModel?.v03Box?.items ?? [];
  f(r, `整备后随身手提箱（${viewModel?.v03Box?.usedCells ?? 0}/9 格）`, bc.x + 14, bc.y + 7, {
    size: 13,
    weight: 740,
    color: P.brass,
  });
  f(r, `${boxItems.length} 件`, bc.x + bc.w - 14, bc.y + 8, { size: 12, color: P.note, align: 'right' });
  if (!boxItems.length) {
    f(r, '当前手提箱为空。', bc.x + 14, bc.y + 46, { size: 13, color: P.note });
  } else {
    boxItems.slice(0, 4).forEach((it, idx) => {
      const iy = bc.y + 40 + idx * 30;
      const originTag = it.origin === 'world' ? '异界件' : '管理局支给';
      const usesTag =
        it.usesLeft != null
          ? `剩 ${remainingUses(it)}`
          : '不限次';
      f(r, `${idx + 1}. ${it.name}（${originTag}）`, bc.x + 14, iy, {
        size: 13,
        weight: 680,
        color: P.pale,
        maxWidth: bc.w - 180,
        maxLines: 1,
      });
      f(r, usesTag, bc.x + bc.w - 14, iy + 1, {
        size: 12,
        color: it.usesLeft != null ? P.jade : P.blue,
        align: 'right',
      });
    });
  }
  horizontal(r, bc.x + 14, bc.y + bc.h - 54, bc.w - 28, '#3b3646');
  f(
    r,
    isFinished
      ? '开启下一轮出征将重新发放出勤装备，重置本轮报告与补给点，并保留真相进度。'
      : '补给已完成，可携当前手提箱出发。',
    bc.x + 14,
    bc.y + bc.h - 44,
    { size: 12, color: isFinished ? P.note : P.teal, maxWidth: bc.w - 28, lineHeight: 17, maxLines: 2 }
  );

  // 4. Bottom-Left: Archived Case Reports & Score Total
  const repBox = layout.reportsBox;
  fill(r, repBox, '#1b1d28');
  stroke(r, repBox, '#5b4c4e', 1.4);
  r.rect(repBox.x + 1, repBox.y + 1, repBox.w - 2, 30, '#272332');
  const reports = Array.isArray(viewModel?.reports) ? viewModel.reports : [];
  f(r, `本轮已归档案卷（${reports.length}/${totalCases} 案）`, repBox.x + 14, repBox.y + 7, {
    size: 13,
    weight: 740,
    color: P.brass,
  });
  f(r, `案卷总分 ${viewModel?.scoreTotal ?? 0}`, repBox.x + repBox.w - 14, repBox.y + 7, {
    size: 13,
    weight: 760,
    color: P.jade,
    align: 'right',
  });
  if (!reports.length) {
    f(r, '本轮暂无已归档案卷。', repBox.x + 14, repBox.y + 48, { size: 13, color: P.note });
  } else {
    const rowH = Math.min(54, Math.floor((repBox.h - 40) / Math.min(4, reports.length)));
    reports.slice(0, 4).forEach((rep, idx) => {
      const ry = repBox.y + 38 + idx * rowH;
      const row = rr(repBox.x + 12, ry, repBox.w - 24, rowH - 4);
      fill(r, row, '#222230');
      stroke(r, row, '#48404c', 1);
      f(r, `第 ${(rep.caseIndex ?? idx) + 1} 案 · ${rep.caseTitle}`, repBox.x + 22, ry + 5, {
        size: 13,
        weight: 700,
        color: P.pale,
        maxWidth: repBox.w - 130,
        maxLines: 1,
      });
      f(r, `${rep.totalScore ?? '--'} 分`, repBox.x + repBox.w - 22, ry + 5, {
        size: 14,
        weight: 760,
        color: P.jade,
        align: 'right',
      });
      f(
        r,
        `${rep.solutionLabel} · 耗时 ${rep.elapsed ?? '--'}${rep.parTime != null ? '/' + rep.parTime : ''} 时 · 证据 ${rep.evidence?.length ?? 0} 条`,
        repBox.x + 22,
        ry + 25,
        { size: 11.5, color: P.note, maxWidth: repBox.w - 44, maxLines: 1 }
      );
    });
  }

  // 5. Bottom-Right: Truth Progress & Flashback Rewatch (strictly backend-driven)
  const tb = layout.truthBox;
  fill(r, tb, '#1b1d28');
  stroke(r, tb, '#56787e', 1.4);
  r.rect(tb.x + 1, tb.y + 1, tb.w - 2, 30, '#1f2e38');
  const truth = viewModel?.truth ?? null;
  const frags = truth?.fragments ?? [];
  const fbs = truth?.flashbacks ?? [];
  const ms = truth?.milestones ?? {
    requiredFragmentCount: 0,
    allFragmentsCollected: false,
    falseEndingUnlocked: false,
    falseEndingCompleted: false,
  };
  f(r, `已发现的真相线索`, tb.x + 14, tb.y + 7, { size: 13, weight: 740, color: P.teal });
  f(r, `碎片 ${frags.length}/${ms.requiredFragmentCount}`, tb.x + tb.w - 14, tb.y + 8, {
    size: 12,
    weight: 700,
    color: ms.allFragmentsCollected ? P.jade : P.brass,
    align: 'right',
  });
  const fragText = frags.length
    ? frags.map(fr => `${fr.label}（第 ${fr.runNumber ?? 1} 轮）`).join('、')
    : '尚未记录真相碎片。';
  f(r, `已收碎片：${fragText}`, tb.x + 14, tb.y + 40, {
    size: 12.5,
    color: P.pale,
    maxWidth: tb.w - 28,
    lineHeight: 18,
    maxLines: 2,
  });
  if (tokenStrip) {
    const names = viewModel.runTokens.slots.filter(slot => slot.lit).map(slot => slot.label);
    f(r, names.length ? names.join(' · ') : '本轮尚未核对信物', tb.x + 14, tb.y + 126, {
      size: 13, color: P.brass, maxWidth: tb.w - 28, maxLines: 1,
    });
  }
  f(
    r,
    fbs.length ? `已收录闪回 ${fbs.length} 条，可随时点击下方按钮重看：` : '尚未收录闪回记录。',
    tb.x + 14,
    tb.y + 148,
    { size: 12, color: P.brass, maxWidth: tb.w - 28, maxLines: 1 }
  );
  for (const fbBtn of layout.flashbackButtons) {
    modalButton(r, fbBtn.rect, ui, hit, `v04:replay-flashback:${fbBtn.flashback.id}`, fbBtn.label, {
      quiet: true,
      props: { flashbackId: fbBtn.flashback.id },
    });
  }

  // 6. Footer actions
  for (const item of layout.transitionButtons) {
    modalButton(r, item.rect, ui, hit, 'v03:transition:' + item.action.id, item.action.label, {
      disabled: item.action.disabled,
      props: { actionId: item.action.id },
    });
  }
  if (layout.endingButton) {
    const { action, rect } = layout.endingButton;
    modalButton(r, rect, ui, hit, 'v04:ending:' + action.id, action.label, {
      disabled: action.disabled, props: { actionId: action.id },
    });
  }
  if (layout.reportsReviewBtn) {
    modalButton(r, layout.reportsReviewBtn, ui, hit, 'v03:reports-ledger', '案卷回顾', { quiet: true });
  }
  modalButton(r, layout.returnHomeBtn, ui, hit, 'v03:finish-home', '存返主菜单', { quiet: true });
  return tokenStrip;
}

export function drawV04FalseEndingModal(r, viewModel, bounds, ui = {}, hit) {
  const ending = viewModel?.falseEnding;
  if (!ending) return;
  const battle = Boolean(ending.enemyHealthLabel);
  const narrow = bounds.w < 520;
  const compact = bounds.h < 460 || (narrow && bounds.h < 640);
  const w = Math.min(840, bounds.w - 20);
  const preferredH = battle ? (narrow ? 620 : 440) : (narrow ? 360 : 320);
  const h = Math.min(preferredH, bounds.h - 20);
  const panel = rr(bounds.x + (bounds.w - w) / 2, bounds.y + (bounds.h - h) / 2, w, h);
  fill(r, bounds, '#0d0b12', ending.presentation ? 1 : 0.84);
  const heading = ending.presentation === 'home' && viewModel.truth?.milestones?.trueEndingCompleted
    ? '真结局 · 已完成' : ending.presentation ? '终幕' : '第五关替换关';
  const tokenStrip = panelFrame(r, panel, ending.title, heading, viewModel.runTokens);

  const inset = narrow ? 16 : 26;
  const x = panel.x + inset;
  const innerW = panel.w - inset * 2;
  const actions = (viewModel.actions ?? []).filter(a =>
    (a?.entry === 'campaign' && a.v03Type === 'interact') ||
    (a?.v03Type === 'transition' && a.v03Args?.mode === 'restart')
  );
  const gap = 10;
  const buttonH = 46;
  const homeW = narrow ? innerW : 124;
  const homeBtn = rr(x + innerW - homeW, panel.y + panel.h - buttonH - 14, homeW, buttonH);
  const actionY = narrow ? homeBtn.y - actions.length * (gap + buttonH) : homeBtn.y;
  const availableW = narrow ? innerW : innerW - homeW - gap;
  const actionW = narrow ? innerW : Math.min(228, Math.floor((availableW - gap * (actions.length - 1)) / Math.max(1, actions.length)));

  let y = panel.y + (compact ? 82 : 94);
  const lineH = compact ? 18 : 23;
  // Use the actual wrapped height so each paragraph follows the last on a narrow screen.
  const paragraph = (text, color, size) => {
    if (!text) return;
    y += f(r, text, x, y, { size, color, maxWidth: innerW, lineHeight: lineH }) || lineH;
    y += compact ? 4 : 10;
  };
  paragraph(ending.description, P.pale, compact ? 15 : 18);
  if (ending.presentation === 'credits' && ending.credits?.length) {
    const bottom = actionY - 8;
    const space = Math.max(0, bottom - y);
    const rowH = Math.min(compact ? 26 : 32, space / ending.credits.length);
    const top = y + (space - rowH * ending.credits.length) / 2;
    const travel = ui.reducedMotion ? 0 : Math.max(0, 1 - (ui.creditsElapsedMs ?? 0) / 3600);
    const offset = travel * (bottom - top - rowH / 2);
    r.pushClip(x, y, innerW, space);
    ending.credits.forEach((line, i) => {
      f(r, line, x + innerW / 2, top + offset + i * rowH, {
        align: 'center', size: compact ? 15 : 18, color: P.brass, maxWidth: innerW, maxLines: 1,
      });
    });
    r.popClip();
  }
  if (battle) {
    const statusH = narrow ? 60 : (compact ? 32 : 36);
    const status = rr(x, y, innerW, statusH);
    fill(r, status, '#1b2930');
    stroke(r, status, '#496467', 1);
    f(r, `调查员 · ${ending.healthLabel}　对手 · ${ending.enemyHealthLabel}`, x + 10, y + 7, {
      size: 15, color: P.teal, weight: 650, maxWidth: narrow ? innerW - 20 : innerW * 0.56, maxLines: 1,
    });
    f(r, `已交手 ${ending.round} 回合　剩余 ${ending.remainingTime} 时`,
      narrow ? x + 10 : x + innerW - 10, narrow ? y + 33 : y + 7, {
        size: 15, color: P.brass, weight: 650, align: narrow ? 'left' : 'right',
        maxWidth: narrow ? innerW - 20 : innerW * 0.44, maxLines: 1,
      });
    y += statusH + (compact ? 4 : 14);
  }
  paragraph(ending.lastRoundText, P.pale, compact ? 15 : 17);
  paragraph(ending.rulesText, P.note, compact ? 14 : 15);

  actions.forEach((action, i) => {
    const rect = narrow
      ? rr(x, actionY + (buttonH + gap) * i, actionW, buttonH)
      : rr(x + (actionW + gap) * i, actionY, actionW, buttonH);
    const id = (action.v03Type === 'transition' ? 'v03:transition:' : 'v04:ending:') + action.id;
    modalButton(r, rect, ui, hit, id, action.label, {
      disabled: action.disabled, props: { actionId: action.id },
    });
  });
  modalButton(r, homeBtn, ui, hit, 'v03:finish-home', '存返主菜单', { quiet: true });
  return tokenStrip;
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
  const sourcesStr = (idInfo.verifiedSourceLabels ?? idInfo.verifiedSources).join('、') || '暂无';
  const headerMsg = idInfo.confirmed
    ? `身份已确认（独立核对来源：${sourcesStr}）。`
    : `身份待确认 · 已核实独立来源：${sourcesStr}。`;
  r.text(headerMsg, x, a.y + 90, tOptions(16, idInfo.confirmed ? P.jade : COLORS.cream, 650, { maxWidth: w, maxLines: 1 }));

  const photoCount = summary.photoCount ?? 0;
  const claimScopeHint = '说法不作身份核验或查实事实';
  const countMsg = photoCount > 0
    ? `共收录 ${summary.totalCount} 条 · 查实事实 ${summary.factCount ?? 0}（含影像 ${photoCount}）· 人物说法 ${summary.claimCount ?? 0} · 独立来源 ${summary.uniqueSourceCount} 处（影像沿用原件来源）`
    : `共收录 ${summary.totalCount} 条 · 查实事实 ${summary.factCount ?? 0} · 人物说法 ${summary.claimCount ?? 0} · 独立来源 ${summary.uniqueSourceCount} 处（${claimScopeHint}）`;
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
    ? ' · ' + consumables.map(c => `${c.name}剩 ${remainingUses(c)}`).join(' · ')
    : '';
  const summaryText = `累计耗时 ${viewModel.elapsed} 时${viewModel.parTime != null ? ' · 基准 ' + viewModel.parTime + ' 时' : ''}${viewModel.timeLimit != null ? ' · 预算 ' + viewModel.timeLimit + ' 时' : ''}${camText}`;
  para(summaryText, x, a.y + 436, w, 15, COLORS.brass);
}

function measureCardWidth(str, fontSize, weight = 600, measure = null) {
  if (typeof measure === 'function') {
    return measure(String(str ?? ''), { size: fontSize, weight });
  }
  let w = 0;
  for (const ch of String(str ?? '')) {
    w += ch.codePointAt(0) > 0x2e7f ? fontSize : fontSize * 0.58;
  }
  return w;
}

function wrapCardLines(text, maxWidth, fontSize, weight = 600, measure = null) {
  const raw = String(text ?? '').trim();
  if (!raw) return [];
  const maxW = Math.max(40, maxWidth);
  const lines = [];
  for (const para of raw.split('\n')) {
    const trimmed = para.trim();
    if (!trimmed) continue;
    let cur = '';
    const tokens =
      trimmed.match(
        /[\p{Script=Han}\u3000-\u303f\uff00-\uffef]|[^\s\p{Script=Han}\u3000-\u303f\uff00-\uffef]+|\s+/gu
      ) || [trimmed];
    for (const tok of tokens) {
      const next = cur + tok;
      if (cur && measureCardWidth(next, fontSize, weight, measure) > maxW) {
        lines.push(cur.trimEnd());
        cur = tok.trimStart();
      } else {
        cur = next;
      }
      if (cur && measureCardWidth(cur, fontSize, weight, measure) > maxW) {
        const big = cur;
        cur = '';
        for (const ch of big) {
          if (cur && measureCardWidth(cur + ch, fontSize, weight, measure) > maxW) {
            lines.push(cur.trimEnd());
            cur = '';
          }
          cur += ch;
        }
      }
    }
    if (cur.trim()) lines.push(cur.trimEnd());
  }
  return lines;
}

function expandHitRectInside(btnRect, containerRect, cssScale, minCssPx = 40) {
  if (!btnRect || !containerRect) return null;
  const scale = Number.isFinite(cssScale) && cssScale > 0 ? cssScale : 1;
  let minLogical = Math.ceil(minCssPx / scale);
  if (minLogical * scale < minCssPx) minLogical += 1;
  const hitW = Math.min(containerRect.w, Math.max(btnRect.w, minLogical));
  const hitH = Math.min(containerRect.h, Math.max(btnRect.h, minLogical));
  const idealX = Math.floor(btnRect.x + (btnRect.w - hitW) / 2);
  const idealY = Math.floor(btnRect.y + (btnRect.h - hitH) / 2);
  const hitX = Math.max(containerRect.x, Math.min(containerRect.x + containerRect.w - hitW, idealX));
  const hitY = Math.max(containerRect.y, Math.min(containerRect.y + containerRect.h - hitH, idealY));
  return rr(hitX, hitY, hitW, hitH);
}

function rectCssSize(rc, cssScale) {
  return rc
    ? {
        w: Number((rc.w * cssScale).toFixed(2)),
        h: Number((rc.h * cssScale).toFixed(2)),
      }
    : null;
}

/**
 * Pure non-overlapping geometry for the compact WebGL field confrontation status card.
 * Positioned in the top-center band strictly clear of:
 * - left HUD header/portrait (x <= 312)
 * - right HUD rail (x >= 1120)
 * - all authored scene hotspots (top y >= 337) & bottom recent-clue bar.
 * Scales typography, wrapping, and touch targets from real canvas `viewportCssScale` on narrow/mobile landscape
 * so key text stays >= 12 CSS px and interactive buttons stay >= 40 CSS px while preserving normal desktop layout.
 * Returns null when `confrontation` is absent or not visible on the live scene.
 */
export function v04ConfrontationCardLayout(
  confrontation,
  { canReplayExchange = false, isMobileLandscape = false, viewportCssScale = null, measure = null } = {}
) {
  if (!confrontation || !confrontation.visibleInScene) return null;

  const cssScale =
    Number.isFinite(viewportCssScale) && viewportCssScale > 0
      ? viewportCssScale
      : isMobileLandscape
      ? 390 / 810
      : 1;
  const scaledMode = Boolean(isMobileLandscape || cssScale < 0.78);
  const hasReplayBtn = Boolean(
    canReplayExchange && confrontation.hasExchange && confrontation.exchangeRevision != null
  );
  const tagText = String(confrontation.statusTag || '对质');
  const pillText = String(confrontation.statusPill || '').trim();
  const titleText = String(confrontation.headline || '').trim();
  const replayLabel = String(confrontation.replayExchangeLabel || '重看交割');

  if (!scaledMode) {
    const x = 336;
    const w = 756;
    const y = 14;
    const h = 80;
    const rect = rr(x, y, w, h);

    const badgeW = Math.min(116, Math.max(58, [...tagText].length * 13 + 20));
    const badgeRect = rr(rect.x + 12, rect.y + 7, badgeW, 22);

    let rightEdge = rect.x + rect.w - 10;
    let replayExchangeBtn = null;
    if (hasReplayBtn) {
      const bw = 88;
      replayExchangeBtn = rr(rightEdge - bw, rect.y + 6, bw, 24);
      rightEdge -= bw + 8;
    }

    let pillRect = null;
    if (pillText) {
      const pillW = Math.min(210, Math.max(128, [...pillText].length * 12 + 22));
      pillRect = rr(rightEdge - pillW, rect.y + 7, pillW, 22);
      rightEdge -= pillW + 8;
    }

    const titleX = badgeRect.x + badgeRect.w + 10;
    const titleRect = rr(titleX, rect.y + 9, Math.max(80, rightEdge - titleX), 18);
    const dividerY = rect.y + 34;
    const summaryRect = rr(rect.x + 12, rect.y + 39, rect.w - 24, 17);
    const guidanceRect = rr(rect.x + 12, rect.y + 58, rect.w - 24, 17);

    const fontSizes = { badge: 12, title: 14, pill: 11, button: 12, summary: 13, guidance: 12 };
    const cssFontSizes = Object.fromEntries(
      Object.entries(fontSizes).map(([k, v]) => [k, Number((v * cssScale).toFixed(2))])
    );
    const replayExchangeHitRect = expandHitRectInside(replayExchangeBtn, rect, cssScale, 40);
    const replayHitCssSize = rectCssSize(replayExchangeHitRect, cssScale);
    const replayBtnVisualCssSize = rectCssSize(replayExchangeBtn, cssScale);
    return {
      rect,
      badgeRect,
      titleRect,
      pillRect,
      replayExchangeBtn,
      replayExchangeHitRect,
      replayLabel,
      dividerY,
      summaryRect,
      guidanceRect,
      isMobileLandscape: false,
      scaledMode: false,
      cssScale,
      fontSizes,
      cssFontSizes,
      minCssFontSize: Math.min(...Object.values(cssFontSizes)),
      summaryLineHeight: 17,
      guidanceLineHeight: 17,
      summaryMaxLines: 1,
      guidanceMaxLines: 1,
      replayBtnVisualCssSize,
      replayHitCssSize,
      replayBtnCssSize: replayHitCssSize,
    };
  }

  // Scaled / mobile landscape mode: compute logical sizes from real canvas cssScale
  const x = 318;
  const w = 790;
  const y = 14;
  const padX = 14;
  const padY = 10;
  const gap = 10;
  const innerW = w - padX * 2;
  const maxCardBottom = 324; // Strictly clear of all scene hotspots (highest top y ~337)

  const badgeSize = Math.max(12, Math.ceil(12 / cssScale));
  const pillSize = Math.max(11, Math.ceil(12 / cssScale));
  const titleSize = Math.max(14, Math.ceil(12.5 / cssScale));
  const btnSize = Math.max(12, Math.ceil(12 / cssScale));
  const summarySize = Math.max(13, Math.ceil(12 / cssScale));
  const guidanceSize = Math.max(12, Math.ceil(12 / cssScale));

  const minTouchLogical = Math.ceil(42 / cssScale);
  let replayExchangeBtn = null;
  if (hasReplayBtn) {
    const btnW = Math.min(
      240,
      Math.max(minTouchLogical, Math.ceil(measureCardWidth(replayLabel, btnSize, 700, measure) + 28))
    );
    const btnH = minTouchLogical;
    replayExchangeBtn = rr(x + w - padX - btnW, y + padY, btnW, btnH);
  }

  const topRowW = replayExchangeBtn ? replayExchangeBtn.x - (x + padX) - 12 : innerW;
  const badgeH = Math.max(24, Math.ceil(badgeSize * 1.44));
  const badgeW = Math.min(
    Math.floor(topRowW * 0.36),
    Math.max(68, Math.ceil(measureCardWidth(tagText, badgeSize, 740, measure) + 24))
  );
  const pillH = badgeH;
  const pillW = pillText
    ? Math.min(
        Math.max(80, topRowW - badgeW - gap),
        Math.ceil(measureCardWidth(pillText, pillSize, 700, measure) + 24)
      )
    : 0;
  const titleLineH = Math.ceil(titleSize * 1.32);
  const titleEstW = titleText ? Math.ceil(measureCardWidth(titleText, titleSize, 700, measure)) : 0;
  const singleRowTitleAvail = topRowW - badgeW - gap - (pillW ? pillW + gap : 0);
  const useSingleHeaderRow = !replayExchangeBtn && singleRowTitleAvail >= Math.max(180, titleEstW + 8);

  const badgeRect = rr(x + padX, y + padY, badgeW, badgeH);
  let pillRect = null;
  let titleRect;
  let headerBottom;
  if (useSingleHeaderRow) {
    if (pillW) {
      pillRect = rr(x + padX + topRowW - pillW, y + padY, pillW, pillH);
    }
    titleRect = rr(
      badgeRect.x + badgeRect.w + gap,
      y + padY + Math.max(0, Math.floor((badgeH - titleLineH) / 2)),
      singleRowTitleAvail,
      titleLineH
    );
    headerBottom = badgeRect.y + badgeRect.h;
  } else {
    if (pillW) {
      pillRect = rr(badgeRect.x + badgeRect.w + gap, y + padY, pillW, pillH);
    }
    titleRect = rr(x + padX, badgeRect.y + badgeRect.h + 6, topRowW, titleLineH);
    headerBottom = titleRect.y + titleRect.h;
  }

  const topBlockBottom = replayExchangeBtn
    ? Math.max(headerBottom, replayExchangeBtn.y + replayExchangeBtn.h)
    : headerBottom;
  const dividerY = topBlockBottom + 8;

  const summaryLineHeight = Math.ceil(summarySize * 1.24);
  const guidanceLineHeight = Math.ceil(guidanceSize * 1.24);
  const rawSumLines = wrapCardLines(confrontation.summaryLine || '', innerW, summarySize, 600, measure);
  const rawGuidLines = wrapCardLines(
    confrontation.guidanceLine || '',
    innerW,
    guidanceSize,
    confrontation.canReturn ? 680 : 560,
    measure
  );
  let summaryMaxLines = Math.min(2, Math.max(1, rawSumLines.length));
  let guidanceMaxLines = Math.min(2, Math.max(1, rawGuidLines.length));

  const bodyBudget = maxCardBottom - (dividerY + 8) - padY;
  while (
    summaryMaxLines * summaryLineHeight + 6 + guidanceMaxLines * guidanceLineHeight > bodyBudget &&
    (summaryMaxLines > 1 || guidanceMaxLines > 1)
  ) {
    if (summaryMaxLines >= guidanceMaxLines && summaryMaxLines > 1) summaryMaxLines -= 1;
    else if (guidanceMaxLines > 1) guidanceMaxLines -= 1;
  }

  const summaryRect = rr(x + padX, dividerY + 8, innerW, summaryMaxLines * summaryLineHeight);
  const guidanceRect = rr(
    x + padX,
    summaryRect.y + summaryRect.h + 6,
    innerW,
    guidanceMaxLines * guidanceLineHeight
  );
  const h = Math.min(maxCardBottom - y, guidanceRect.y + guidanceRect.h + padY - y);
  const rect = rr(x, y, w, h);

  const fontSizes = {
    badge: badgeSize,
    title: titleSize,
    pill: pillSize,
    button: btnSize,
    summary: summarySize,
    guidance: guidanceSize,
  };
  const cssFontSizes = Object.fromEntries(
    Object.entries(fontSizes).map(([k, v]) => [k, Number((v * cssScale).toFixed(2))])
  );

  const replayExchangeHitRect = expandHitRectInside(replayExchangeBtn, rect, cssScale, 40);
  const replayHitCssSize = rectCssSize(replayExchangeHitRect, cssScale);
  const replayBtnVisualCssSize = rectCssSize(replayExchangeBtn, cssScale);

  return {
    rect,
    badgeRect,
    titleRect,
    pillRect,
    replayExchangeBtn,
    replayExchangeHitRect,
    replayLabel,
    dividerY,
    summaryRect,
    guidanceRect,
    isMobileLandscape: Boolean(isMobileLandscape),
    scaledMode: true,
    cssScale,
    fontSizes,
    cssFontSizes,
    minCssFontSize: Math.min(...Object.values(cssFontSizes)),
    summaryLineHeight,
    guidanceLineHeight,
    summaryMaxLines,
    guidanceMaxLines,
    replayBtnVisualCssSize,
    replayHitCssSize,
    replayBtnCssSize: replayHitCssSize,
  };
}

/**
 * Draw the compact WebGL confrontation status card on the live exploration canvas.
 * Strictly projects data-driven `viewModel.confrontation` fields:
 * - During negotiation (`offered` / `agreed`): warns that exchange has NOT occurred and return is unavailable.
 * - After exchange (`exchanged`): shows "可送还" ONLY when `confrontation.canReturn` is true, and never bypasses hotspot entry.
 */
export function drawV04ConfrontationCard(
  r,
  confrontation,
  ui = {},
  hit = null,
  { canReplayExchange = false, isMobileLandscape = false, viewportCssScale = null } = {}
) {
  const layout = v04ConfrontationCardLayout(confrontation, {
    canReplayExchange,
    isMobileLandscape,
    viewportCssScale,
    measure: typeof r?.measure === 'function' ? r.measure : null,
  });
  if (!layout) return null;

  const {
    rect,
    badgeRect,
    titleRect,
    pillRect,
    replayExchangeBtn,
    replayExchangeHitRect,
    replayLabel,
    dividerY,
    summaryRect,
    guidanceRect,
    fontSizes,
    summaryLineHeight,
    guidanceLineHeight,
    summaryMaxLines,
    guidanceMaxLines,
  } = layout;
  const isReadyReturn = Boolean(confrontation.canReturn);
  const isExchanged = Boolean(confrontation.hasExchange);
  const isPending = Boolean(confrontation.exchangePending ?? confrontation.silverAndContractPending);
  const isAgreed = confrontation.phase === 'agreed';

  const cardBg = isReadyReturn ? '#172324' : isExchanged ? '#1c202c' : '#1b1a26';
  const cardBorder = isReadyReturn ? P.jade : isAgreed ? P.teal : P.brass;
  const accentCol = isReadyReturn ? P.jade : isAgreed ? P.teal : P.amber;

  r.rect(rect.x + 3, rect.y + 4, rect.w, rect.h, '#0d0b0f', 0.62);
  fill(r, rect, cardBg, 0.94);
  stroke(r, rect, cardBorder, 1.5, 0.96);
  r.rect(rect.x + 1, rect.y + 1, 4, rect.h - 2, accentCol);

  const badgeBg = isReadyReturn ? '#203c32' : isAgreed ? '#1f333a' : isExchanged ? '#2d2836' : '#3a2b24';
  const badgeFg = isReadyReturn ? P.jade : isAgreed ? P.teal : isExchanged ? P.brass : P.amber;
  fill(r, badgeRect, badgeBg);
  stroke(r, badgeRect, badgeFg, 1);
  f(
    r,
    confrontation.statusTag || '对质',
    badgeRect.x + badgeRect.w / 2,
    badgeRect.y + Math.max(2, Math.floor((badgeRect.h - fontSizes.badge * 1.32) / 2)),
    {
      size: fontSizes.badge,
      weight: 740,
      color: badgeFg,
      align: 'center',
      maxWidth: badgeRect.w - 8,
      maxLines: 1,
    }
  );

  f(r, confrontation.headline || '', titleRect.x, titleRect.y, {
    size: fontSizes.title,
    weight: 700,
    color: P.pale,
    maxWidth: titleRect.w,
    maxLines: 1,
  });

  if (pillRect && confrontation.statusPill) {
    const pillBg = isReadyReturn ? '#1c352d' : isPending ? '#3c2529' : '#33282c';
    const pillBorder = isReadyReturn ? P.jade : isPending ? P.red : P.amber;
    const pillFg = isReadyReturn ? P.jade : isPending ? '#f6c8bc' : P.amber;
    fill(r, pillRect, pillBg);
    stroke(r, pillRect, pillBorder, 1);
    f(
      r,
      confrontation.statusPill,
      pillRect.x + pillRect.w / 2,
      pillRect.y + Math.max(2, Math.floor((pillRect.h - fontSizes.pill * 1.32) / 2)),
      {
        size: fontSizes.pill,
        weight: 700,
        color: pillFg,
        align: 'center',
        maxWidth: pillRect.w - 8,
        maxLines: 1,
      }
    );
  }

  if (replayExchangeBtn) {
    const id = 'v04:confrontation-replay-exchange';
    const btnLabel = replayLabel || confrontation.replayExchangeLabel || '重看交割';
    const over = isHot(ui, id);
    fill(r, replayExchangeBtn, over ? '#5a4338' : '#2a2a38');
    stroke(r, replayExchangeBtn, over ? P.brass : '#8d7564', over ? 1.5 : 1);
    f(
      r,
      btnLabel,
      replayExchangeBtn.x + replayExchangeBtn.w / 2,
      replayExchangeBtn.y + Math.max(3, Math.floor((replayExchangeBtn.h - fontSizes.button * 1.32) / 2)),
      {
        size: fontSizes.button,
        weight: 700,
        color: over ? '#fff1d7' : P.brass,
        align: 'center',
        maxWidth: replayExchangeBtn.w - 8,
        maxLines: 1,
      }
    );
    reg(hit, replayExchangeHitRect || replayExchangeBtn, id, btnLabel, 'confrontation-replay', {
      revision: confrontation.exchangeRevision,
    });
  }

  horizontal(r, rect.x + 10, dividerY, rect.w - 20, '#3e3a48');

  f(r, confrontation.summaryLine || '', summaryRect.x, summaryRect.y, {
    size: fontSizes.summary,
    weight: 600,
    color: P.pale,
    maxWidth: summaryRect.w,
    lineHeight: summaryLineHeight,
    maxLines: summaryMaxLines,
  });

  const guidanceCol = isReadyReturn ? P.teal : isPending ? P.amber : P.note;
  f(r, confrontation.guidanceLine || '', guidanceRect.x, guidanceRect.y, {
    size: fontSizes.guidance,
    weight: isReadyReturn ? 680 : 560,
    color: guidanceCol,
    maxWidth: guidanceRect.w,
    lineHeight: guidanceLineHeight,
    maxLines: guidanceMaxLines,
  });

  return layout;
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
