/**
 * v0.4 Desire S1 Investigation Presentation (Single-Canvas WebGL, zero HTML UI elements):
 * - Pure contract normalizers (`normalizeInvestigationV1`, `normalizeSceneV1`, `extractSceneFromCommitResult`)
 * - Pure scene playback reducer & typewriter engine (`createScenePlayer`, `getSceneBeatSnapshot`,
 *   `advanceScenePlayer`, `skipScenePlayer`, `replayScenePlayer`)
 * - Pure clamped layout geometry for speech bubbles (pixel NPC overhead), left-right portrait dialogue
 *   (active speaker bright / non-speaker dimmed), and investigator thought bubbles (`sceneOverlayLayout`)
 * - Pure two-lane Clue Board model & layout (`buildInvestigationBoardModel`, `v04BoardLayout`) with
 *   same-source stacking (`stackId`), read-only sections, `derivedFrom` original jump, keyword-anchored
 *   links, backend-only leads, and real public `identify` action binding.
 *
 * Design invariants:
 * - Zero hardcoded plot conclusions; never infers speech/thought from hotspots.
 * - Never solves cases, never fabricates links/leads, never shows premature deficit/unredeemable claims.
 * - Strictly honors backend `investigation.version === 1` and `scene.version === 1` independently.
 */

import {lineBreakUnits} from './webgl.mjs';

const P = Object.freeze({
  bg: '#1c1a26',
  panel: '#24202e',
  card: '#1d1c29',
  cardSel: '#272438',
  laneBg: '#191823',
  woodLo: '#211a23',
  brass: '#e0ae79',
  dim: '#957054',
  line: '#684f46',
  cut: '#524043',
  pale: '#f7e6d2',
  note: '#cbb8a6',
  muted: '#a4958c',
  blue: '#a9c5c8',
  teal: '#8eeadb',
  jade: '#a2c2ae',
  red: '#edaba0',
  amber: '#e4b378',
  plum: '#d7c1d0',
  thoughtBg: '#162130',
  thoughtBorder: '#7ad8cc',
  thoughtChipBg: '#1e3540',
  speechBg: '#252130',
  speechBorder: '#e0ae79',
  speechChipBg: '#3b2c2a',
});

export const SCENE_CHARS_PER_SEC = 34;
export const SCENE_TAP_GUARD_MS = 140;
export const SCENE_EDGE_MARGIN = 16;
export const NARROW_BREAKPOINT_W = 960;
export const NARROW_BREAKPOINT_H = 560;
export const NARROW_MIN_HIT_SIZE = 44;
export const NARROW_DRAG_THRESHOLD_PX = 10;

export function isNarrowViewport(bounds) {
  if (!bounds) return false;
  const w = Number(bounds.w ?? bounds.width ?? 0);
  const h = Number(bounds.h ?? bounds.height ?? 0);
  if (!w || !h) return false;
  return w < NARROW_BREAKPOINT_W || h < NARROW_BREAKPOINT_H;
}

export function createNarrowBoardPointerState() {
  return {
    activePointers: new Set(),
    gesture: null,
    sessionId: 0,
    suppressedUntilAllUp: false,
  };
}

export function invalidateNarrowBoardPointer(pState) {
  if (!pState) return;
  pState.sessionId += 1;
  if (pState.gesture) {
    pState.gesture.invalidated = true;
    pState.gesture = null;
  }
  if (pState.activePointers.size > 0) {
    pState.suppressedUntilAllUp = true;
  }
}

export function handleNarrowBoardPointerDown(
  pState,
  { pointerId, pt, hitId = null, zone = null, isPrimary = true } = {}
) {
  if (!pState || pointerId == null || !pt) return { started: false, multiTouch: false };
  if (pState.activePointers.has(pointerId)) {
    // Recover cleanly if a previous release for the same pointerId was dropped by the OS/browser.
    pState.activePointers.delete(pointerId);
    if (pState.gesture?.pointerId === pointerId) pState.gesture = null;
    if (pState.activePointers.size === 0) pState.suppressedUntilAllUp = false;
  }
  pState.activePointers.add(pointerId);
  if (pState.activePointers.size > 1 || pState.suppressedUntilAllUp || !isPrimary) {
    pState.suppressedUntilAllUp = true;
    if (pState.gesture) {
      pState.gesture.invalidated = true;
      pState.gesture = null;
    }
    return { started: false, multiTouch: pState.activePointers.size > 1 };
  }
  pState.gesture = {
    pointerId,
    startX: pt.x,
    startY: pt.y,
    lastX: pt.x,
    lastY: pt.y,
    maxDist: 0,
    moved: false,
    zone: zone ?? null,
    startHitId: hitId ?? null,
    sessionId: pState.sessionId,
    invalidated: false,
  };
  return { started: true, multiTouch: false };
}

export function handleNarrowBoardPointerMove(
  pState,
  { pointerId, pt, dragThreshold = NARROW_DRAG_THRESHOLD_PX } = {}
) {
  if (!pState || pointerId == null || !pt) {
    return { handled: false, scrolled: false, scrollZone: null, scrollDeltaY: 0, moved: false };
  }
  const g = pState.gesture;
  if (pState.suppressedUntilAllUp || !g || g.invalidated || g.pointerId !== pointerId) {
    return {
      handled: pState.suppressedUntilAllUp || pState.activePointers.size > 1,
      scrolled: false,
      scrollZone: null,
      scrollDeltaY: 0,
      moved: false,
    };
  }
  const dist = Math.hypot(pt.x - g.startX, pt.y - g.startY);
  if (dist > g.maxDist) g.maxDist = dist;
  if (g.maxDist >= dragThreshold) g.moved = true;
  if (g.moved) {
    const dy = pt.y - g.lastY;
    g.lastX = pt.x;
    g.lastY = pt.y;
    const scrolled = Boolean(g.zone && dy !== 0);
    return {
      handled: true,
      scrolled,
      scrollZone: g.zone,
      scrollDeltaY: scrolled ? -dy : 0,
      moved: true,
    };
  }
  return { handled: false, scrolled: false, scrollZone: null, scrollDeltaY: 0, moved: false };
}

export function handleNarrowBoardPointerUp(
  pState,
  { pointerId, pt, endHitId = null, inNarrowBoard = true, dragThreshold = NARROW_DRAG_THRESHOLD_PX } = {}
) {
  if (!pState) return { allowClick: !inNarrowBoard, consumed: false, reason: 'no-state' };
  const wasSuppressed = pState.suppressedUntilAllUp;
  const g = pState.gesture;
  const hadTrackedPointer = pointerId != null && pState.activePointers.has(pointerId);
  if (pointerId != null) pState.activePointers.delete(pointerId);
  if (g && g.pointerId === pointerId) pState.gesture = null;
  if (pState.activePointers.size === 0) {
    pState.suppressedUntilAllUp = false;
    pState.gesture = null;
  }

  if (!inNarrowBoard) {
    if (wasSuppressed || hadTrackedPointer || (g && g.pointerId === pointerId)) {
      return { allowClick: false, consumed: true, reason: 'stale-narrow-gesture' };
    }
    return { allowClick: true, consumed: false, reason: 'outside-narrow-board' };
  }

  if (wasSuppressed) return { allowClick: false, consumed: true, reason: 'suppressed' };
  if (!g || g.invalidated || g.pointerId !== pointerId) {
    return { allowClick: false, consumed: true, reason: 'pointer-mismatch' };
  }
  if (g.sessionId !== pState.sessionId) {
    return { allowClick: false, consumed: true, reason: 'session-changed' };
  }
  if (!pt) return { allowClick: false, consumed: true, reason: 'no-point' };
  const finalDist = Math.hypot(pt.x - g.startX, pt.y - g.startY);
  const maxDist = Math.max(g.maxDist, finalDist);
  if (g.moved || maxDist >= dragThreshold) {
    return { allowClick: false, consumed: true, reason: 'dragged' };
  }
  if (!g.startHitId || !endHitId || endHitId !== g.startHitId) {
    return { allowClick: false, consumed: true, reason: 'target-mismatch' };
  }
  return { allowClick: true, consumed: true, reason: 'matched-tap', hitId: endHitId };
}

export function handleNarrowBoardPointerCancel(pState, { pointerId = null } = {}) {
  if (!pState) return;
  if (pointerId != null) pState.activePointers.delete(pointerId);
  else pState.activePointers.clear();
  if (pState.gesture && (pointerId == null || pState.gesture.pointerId === pointerId)) {
    pState.gesture.invalidated = true;
    pState.gesture = null;
  }
  if (pState.activePointers.size > 0) {
    pState.suppressedUntilAllUp = true;
  } else {
    pState.suppressedUntilAllUp = false;
  }
}

export function computeScrollYToRevealCard(layout, cardId) {
  if (!layout || layout.mode !== 'narrow' || !cardId || !layout.cardViewport) {
    return layout?.cardScrollY ?? 0;
  }
  const match = (layout.cardBoxes ?? []).find(
    cb => cb.card?.id === cardId || cb.entry?.memberCards?.some(mc => mc.id === cardId)
  );
  if (!match) return layout.cardScrollY ?? 0;
  if (match.hitRect && match.hitRect.h >= NARROW_MIN_HIT_SIZE && match.hitRect.w >= NARROW_MIN_HIT_SIZE) {
    return layout.cardScrollY ?? 0;
  }
  const maxScroll = layout.cardMaxScroll ?? 0;
  return clamp(match.rawRect.y, 0, maxScroll);
}

export const HUD_LEFT_PORTRAIT = Object.freeze({
  x: 3,
  y: 149,
  w: 300,
  h: 738,
  sourceWidth: 100,
  sourceHeight: 246,
  eyeLineRatio: 36 / 246,
  baselineRatio: 1.0,
});
export const HUD_RIGHT_RAIL_X = 1120;
export const SCENE_MAX_VISIBLE_BUBBLES = 3;
export const BUBBLE_TRANSITION_MS = 280;

const BUBBLE_PALETTE = Object.freeze({
  speechFill: '#fcfbf7',
  speechHistFill: '#f2efe8',
  speechTrim: '#e4ded0',
  speechBorder: '#1f1c29',
  speechText: '#1c1a24',
  speechBadgeBg: '#262030',
  speechBadgeText: '#f7e6d2',
  thoughtFill: '#f4fbfc',
  thoughtHistFill: '#ebf4f6',
  thoughtTrim: '#cbe4ea',
  thoughtBorder: '#1a3642',
  thoughtText: '#142a34',
  thoughtBadgeBg: '#1c3944',
  thoughtBadgeText: '#9af0e2',
  shadow: '#0c0b12',
});

// Only official full-body assets live here. Witch & Hero currently have NO official
// full-body art, so they default to scene-NPC presentation until official assets exist.
export const SPEAKER_PROFILES = Object.freeze({
  investigator: Object.freeze({
    side: 'left',
    hasPortrait: true,
    isFullBody: true,
    portraitImage: './assets/portrait-investigator.svg',
    sourceWidth: 100,
    sourceHeight: 246,
    eyeLineRatio: 36 / 246,
    baselineRatio: 1.0,
    accent: P.teal,
  }),
  witch: Object.freeze({
    side: 'npc',
    hasPortrait: false,
    isFullBody: false,
    portraitImage: null,
    accent: '#9a5eb5',
  }),
  hero: Object.freeze({
    side: 'npc',
    hasPortrait: false,
    isFullBody: false,
    portraitImage: null,
    accent: '#b57b3c',
  }),
  clerk: Object.freeze({
    side: 'npc',
    hasPortrait: false,
    isFullBody: false,
    portraitImage: null,
    accent: P.amber,
  }),
  medic: Object.freeze({
    side: 'npc',
    hasPortrait: false,
    isFullBody: false,
    portraitImage: null,
    accent: P.jade,
  }),
  weigher: Object.freeze({
    side: 'npc',
    hasPortrait: false,
    isFullBody: false,
    portraitImage: null,
    accent: P.blue,
  }),
});

const registeredFullBodyPortraits = new Map();

function normalizeFullBodyPortraitConfig(speakerId, config) {
  if (typeof speakerId !== 'string' || !speakerId.trim()) return null;
  if (!config || typeof config !== 'object') return null;
  if (config.isFullBody !== true) return null;
  const src = typeof config.src === 'string' ? config.src.trim() : '';
  const sourceWidth = Number(config.sourceWidth);
  const sourceHeight = Number(config.sourceHeight);
  if (!src || !Number.isFinite(sourceWidth) || !Number.isFinite(sourceHeight) || sourceWidth <= 0 || sourceHeight <= 0) {
    return null;
  }
  // Reject half-body/bust aspect ratios so old busts can never be upscaled as full-body portraits.
  if (sourceHeight / sourceWidth < 1.5) return null;
  const eyeLineRatio = Number.isFinite(Number(config.eyeLineRatio))
    ? clamp(Number(config.eyeLineRatio), 0.05, 0.45)
    : 36 / 246;
  const baselineRatio = Number.isFinite(Number(config.baselineRatio))
    ? clamp(Number(config.baselineRatio), 0.7, 1.0)
    : 1.0;
  if (baselineRatio - eyeLineRatio < 0.35) return null;
  return Object.freeze({
    speakerId: speakerId.trim(),
    side: config.side ?? (SPEAKER_PROFILES[speakerId.trim()]?.side === 'left' ? 'left' : 'right'),
    isFullBody: true,
    src,
    sourceWidth,
    sourceHeight,
    eyeLineRatio,
    baselineRatio,
    accent: typeof config.accent === 'string' && config.accent.trim() ? config.accent.trim() : P.brass,
  });
}

export function registerFullBodyPortrait(speakerId, config) {
  const norm = normalizeFullBodyPortraitConfig(speakerId, config);
  if (!norm) return null;
  registeredFullBodyPortraits.set(norm.speakerId, norm);
  return norm;
}

export function unregisterFullBodyPortrait(speakerId) {
  if (typeof speakerId !== 'string') return false;
  return registeredFullBodyPortraits.delete(speakerId.trim());
}

export function resetFullBodyPortraits() {
  registeredFullBodyPortraits.clear();
}

export function getFullBodyPortraitAsset(speakerId, portraitRegistry = null) {
  if (typeof speakerId !== 'string' || !speakerId.trim()) return null;
  const sid = speakerId.trim();
  if (portraitRegistry && typeof portraitRegistry === 'object') {
    const raw = portraitRegistry instanceof Map ? portraitRegistry.get(sid) : portraitRegistry[sid];
    if (raw === null) return null;
    if (raw !== undefined) return normalizeFullBodyPortraitConfig(sid, raw);
  }
  if (registeredFullBodyPortraits.has(sid)) {
    return registeredFullBodyPortraits.get(sid);
  }
  const base = SPEAKER_PROFILES[sid];
  if (base?.hasPortrait && base?.isFullBody && base?.portraitImage) {
    return normalizeFullBodyPortraitConfig(sid, {
      src: base.portraitImage,
      sourceWidth: base.sourceWidth ?? 100,
      sourceHeight: base.sourceHeight ?? 246,
      eyeLineRatio: base.eyeLineRatio ?? 36 / 246,
      baselineRatio: base.baselineRatio ?? 1.0,
      accent: base.accent ?? P.brass,
      isFullBody: true,
    });
  }
  return null;
}

export function resolvePortraitLoadStatus(r, asset, portraitStatuses = null) {
  if (!asset || !asset.src) return 'none';
  if (portraitStatuses && typeof portraitStatuses === 'object') {
    const byId = portraitStatuses[asset.speakerId];
    if (byId === 'loading' || byId === 'loaded' || byId === 'error') return byId;
    const bySrc = portraitStatuses[asset.src];
    if (bySrc === 'loading' || bySrc === 'loaded' || bySrc === 'error') return bySrc;
  }
  if (typeof r?.getImageStatus === 'function') {
    const cur = r.getImageStatus(asset.src);
    if (cur === 'idle' && typeof r.preloadImage === 'function') {
      return r.preloadImage(asset.src, {
        sourceWidth: asset.sourceWidth,
        sourceHeight: asset.sourceHeight,
      });
    }
    return cur === 'idle' ? 'loading' : cur;
  }
  return 'loaded';
}

const rr = (x, y, w, h) => ({ x, y, w, h });
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const overlaps = (a, b) =>
  !!a && !!b && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const inside = (a, b) =>
  !!a && !!b && a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
const fill = (r, b, c, a = 1) => r.rect(b.x, b.y, b.w, b.h, c, a);
const stroke = (r, b, c, t = 1, a = 1) => r.outline(b.x, b.y, b.w, b.h, c, t, a);
const isHot = (ui, id) => ui?.hover === id || ui?.hover?.id === id || ui?.focus === id || ui?.focus?.id === id;
const f = (
  r,
  value,
  x,
  y,
  { size = 15, color = P.pale, weight = 500, align = 'left', maxWidth, lineHeight, maxLines, alpha = 1 } = {}
) => r.text(value == null ? '' : String(value), x, y, { size, color, weight, align, maxWidth, lineHeight, maxLines, alpha });

function textUnits(str) {
  let u = 0;
  for (const ch of String(str ?? '')) {
    u += ch.codePointAt(0) > 0x2e7f ? 1 : 0.58;
  }
  return u;
}

function estimateWrappedLines(str, fontSize, maxWidth) {
  if (!str || maxWidth <= 0 || fontSize <= 0) return 1;
  const unitsPerLine = Math.max(1, Math.floor(maxWidth / (fontSize * 1.04)));
  let total = 0;
  for (const para of String(str).split('\n')) {
    const u = textUnits(para);
    total += Math.max(1, Math.ceil(u / unitsPerLine));
  }
  return Math.max(1, total);
}

function intersectRect(a, b) {
  if (!a || !b) return null;
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const r = Math.min(a.x + a.w, b.x + b.w);
  const bt = Math.min(a.y + a.h, b.y + b.h);
  if (r <= x || bt <= y) return null;
  return rr(x, y, r - x, bt - y);
}

function chipWidth(label, fontSize = 12, padX = 16, minW = 42, maxW = 240) {
  return clamp(Math.ceil(textUnits(label) * fontSize + padX), minW, maxW);
}

function trimCorners(r, b, color = P.brass, t = 2, sz = 12) {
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

function drawBtn(r, b, ui, hit, id, label, { chosen = false, quiet = false, disabled = false, accent = null, size = 14, run = null, props = {} } = {}) {
  const over = !disabled && isHot(ui, id);
  const bg = disabled
    ? '#2b2633'
    : chosen
    ? '#6c503e'
    : over
    ? '#6b4a3a'
    : accent === 'teal'
    ? '#213a40'
    : quiet
    ? '#2e2937'
    : '#482f38';
  const br = disabled
    ? '#4c414d'
    : over || chosen
    ? P.brass
    : accent === 'teal'
    ? P.teal
    : '#9c7350';
  const fg = disabled ? '#8d8187' : accent === 'teal' && !over && !chosen ? P.teal : P.pale;
  fill(r, b, bg);
  stroke(r, b, br, over || chosen ? 2 : 1);
  f(r, label, b.x + b.w / 2, b.y + Math.floor((b.h - size * 1.35) / 2), {
    size,
    color: fg,
    weight: 680,
    align: 'center',
    maxWidth: b.w - 10,
    maxLines: 1,
  });
  if (!disabled) {
    hit?.({ ...b, id, label, kind: 'button', ...(run ? { run } : {}), ...props });
  }
}

// ============================================================================
// 1. Contract Normalizers (Read-Only, Strictly Version-Gated, Zero Inference)
// ============================================================================

function normalizeLanePrompt(rawPrompt) {
  if (!rawPrompt || typeof rawPrompt !== 'object' || Array.isArray(rawPrompt)) return null;
  const question = typeof rawPrompt.question === 'string' ? rawPrompt.question.trim() : '';
  const hint = typeof rawPrompt.hint === 'string' ? rawPrompt.hint.trim() : '';
  if (!question && !hint) return null;
  return Object.freeze({ question, hint });
}

export function normalizeInvestigationV1(rawInvestigation) {
  if (!rawInvestigation || typeof rawInvestigation !== 'object') return null;
  if (rawInvestigation.version !== 1) return null;
  const rawBoard = rawInvestigation.board;
  if (!rawBoard || typeof rawBoard !== 'object') return null;
  if (!Array.isArray(rawBoard.lanes) || !Array.isArray(rawBoard.cards)) return null;

  const lanes = rawBoard.lanes
    .filter(l => l && typeof l === 'object' && typeof l.id === 'string' && l.id.trim())
    .map(l => {
      const hasPromptField = Object.prototype.hasOwnProperty.call(l, 'prompt') && l.prompt !== undefined;
      const normalized = {
        id: l.id.trim(),
        label: String(l.label ?? l.id).trim(),
      };
      if (hasPromptField) {
        normalized.prompt = normalizeLanePrompt(l.prompt);
      }
      return Object.freeze(normalized);
    });
  if (!lanes.length) return null;

  const laneIds = new Set(lanes.map(l => l.id));
  const cards = [];
  const cardById = new Map();
  for (const rawCard of rawBoard.cards) {
    if (!rawCard || typeof rawCard !== 'object') continue;
    const id = typeof rawCard.id === 'string' ? rawCard.id.trim() : '';
    const lane = typeof rawCard.lane === 'string' ? rawCard.lane.trim() : '';
    if (!id || !lane || !laneIds.has(lane) || cardById.has(id)) continue;
    const source = String(rawCard.source ?? id).trim() || id;
    const stackId = String(rawCard.stackId ?? source).trim() || source;
    const keywords = Array.isArray(rawCard.keywords)
      ? rawCard.keywords.filter(k => typeof k === 'string' && k.trim()).map(k => k.trim())
      : [];
    const sections = Array.isArray(rawCard.sections)
      ? rawCard.sections
          .filter(s => s && typeof s === 'object' && (s.label || s.text))
          .map(s =>
            Object.freeze({
              label: String(s.label ?? '').trim(),
              text: String(s.text ?? '').trim(),
              readOnly: true,
            })
          )
      : [];
    const card = Object.freeze({
      id,
      lane,
      kind: rawCard.kind === 'claim' ? 'claim' : 'fact',
      title: String(rawCard.title ?? id).trim(),
      summary: String(rawCard.summary ?? '').trim(),
      source,
      sourceLabel: String(rawCard.sourceLabel ?? source).trim(),
      keywords: Object.freeze(keywords),
      stackId,
      derivedFrom: typeof rawCard.derivedFrom === 'string' && rawCard.derivedFrom.trim() ? rawCard.derivedFrom.trim() : null,
      sections: Object.freeze(sections),
    });
    cards.push(card);
    cardById.set(id, card);
  }

  const links = [];
  if (Array.isArray(rawBoard.links)) {
    for (const rawLink of rawBoard.links) {
      if (!rawLink || typeof rawLink !== 'object') continue;
      const id = typeof rawLink.id === 'string' ? rawLink.id.trim() : '';
      const fromCard = rawLink.from && typeof rawLink.from.cardId === 'string' ? cardById.get(rawLink.from.cardId) : null;
      const toCard = rawLink.to && typeof rawLink.to.cardId === 'string' ? cardById.get(rawLink.to.cardId) : null;
      const fromKw = typeof rawLink.from?.keyword === 'string' ? rawLink.from.keyword.trim() : '';
      const toKw = typeof rawLink.to?.keyword === 'string' ? rawLink.to.keyword.trim() : '';
      const label = typeof rawLink.label === 'string' ? rawLink.label.trim() : '';
      if (!id || !fromCard || !toCard || !fromKw || !toKw || !label) continue;
      links.push(
        Object.freeze({
          id,
          from: Object.freeze({ cardId: fromCard.id, keyword: fromKw }),
          to: Object.freeze({ cardId: toCard.id, keyword: toKw }),
          label,
        })
      );
    }
  }

  const leads = [];
  if (Array.isArray(rawBoard.leads)) {
    for (const rawLead of rawBoard.leads) {
      if (!rawLead || typeof rawLead !== 'object') continue;
      const id = typeof rawLead.id === 'string' ? rawLead.id.trim() : '';
      const lane = typeof rawLead.lane === 'string' ? rawLead.lane.trim() : '';
      const anchorCard = rawLead.anchor && typeof rawLead.anchor.cardId === 'string' ? cardById.get(rawLead.anchor.cardId) : null;
      const anchorKw = typeof rawLead.anchor?.keyword === 'string' ? rawLead.anchor.keyword.trim() : '';
      const text = typeof rawLead.text === 'string' ? rawLead.text.trim() : '';
      if (!id || !lane || !laneIds.has(lane) || !anchorCard || !anchorKw || !text) continue;
      leads.push(
        Object.freeze({
          id,
          lane,
          anchor: Object.freeze({ cardId: anchorCard.id, keyword: anchorKw }),
          text,
        })
      );
    }
  }

  return Object.freeze({
    version: 1,
    board: Object.freeze({
      lanes: Object.freeze(lanes),
      cards: Object.freeze(cards),
      links: Object.freeze(links),
      leads: Object.freeze(leads),
    }),
  });
}

function normalizeSceneBackdrop(rawBackdrop) {
  if (!rawBackdrop || typeof rawBackdrop !== 'object' || Array.isArray(rawBackdrop)) return null;
  const image =
    typeof rawBackdrop.image === 'string' && rawBackdrop.image.trim()
      ? rawBackdrop.image.trim()
      : null;
  const description =
    typeof rawBackdrop.description === 'string' && rawBackdrop.description.trim()
      ? rawBackdrop.description.trim()
      : null;
  const hasHotspots = Array.isArray(rawBackdrop.hotspots);
  const hotspots = [];
  if (hasHotspots) {
    for (const h of rawBackdrop.hotspots) {
      if (!h || typeof h !== 'object') continue;
      const id = typeof h.id === 'string' && h.id.trim() ? h.id.trim() : null;
      const u = Number(h.u);
      const v = Number(h.v);
      if (!id || !Number.isFinite(u) || !Number.isFinite(v)) continue;
      hotspots.push(
        Object.freeze({
          ...h,
          id,
          label: typeof h.label === 'string' ? h.label.trim() : '',
          kind: typeof h.kind === 'string' && h.kind.trim() ? h.kind.trim() : null,
          u: clamp(u, 0, 1),
          v: clamp(v, 0, 1),
          mode: typeof h.mode === 'string' && h.mode.trim() ? h.mode.trim() : 'visible',
          actions: Array.isArray(h.actions) ? [...h.actions] : [],
        })
      );
    }
  }
  if (image === null && description === null && !hasHotspots) return null;
  return Object.freeze({
    ...(image !== null ? { image } : {}),
    ...(description !== null ? { description } : {}),
    ...(hasHotspots ? { hotspots: Object.freeze(hotspots) } : {}),
  });
}

export function normalizeSceneV1(rawScene, { expectedRevision = null, expectedActionId = null } = {}) {
  if (!rawScene || typeof rawScene !== 'object') return null;
  if (rawScene.version !== 1) return null;
  if (!Number.isSafeInteger(rawScene.revision)) return null;
  if (typeof rawScene.actionId !== 'string' || !rawScene.actionId.trim()) return null;
  if (expectedRevision != null && rawScene.revision !== expectedRevision) return null;
  if (expectedActionId != null && rawScene.actionId !== expectedActionId) return null;
  if (!Array.isArray(rawScene.beats) || rawScene.beats.length === 0) return null;

  const beats = [];
  for (const rawBeat of rawScene.beats) {
    if (!rawBeat || typeof rawBeat !== 'object') return null;
    if (rawBeat.mode !== 'speech' && rawBeat.mode !== 'thought') return null;
    const speakerId = typeof rawBeat.speakerId === 'string' ? rawBeat.speakerId.trim() : '';
    const speakerLabel = typeof rawBeat.speakerLabel === 'string' ? rawBeat.speakerLabel.trim() : '';
    const text = typeof rawBeat.text === 'string' ? rawBeat.text.trim() : '';
    if (!speakerId || !speakerLabel || !text) return null;
    beats.push(
      Object.freeze({
        mode: rawBeat.mode,
        speakerId,
        speakerLabel,
        ...(rawBeat.role ? {role:rawBeat.role} : {}),
        ...(rawBeat.anchorId ? {anchorId:rawBeat.anchorId} : {}),
        text,
      })
    );
  }
  if (!beats.length) return null;

  const feedback = Array.isArray(rawScene.feedback)
    ? rawScene.feedback.filter(s => typeof s === 'string' && s.trim()).map(s => s.trim())
    : [];
  const backdrop = normalizeSceneBackdrop(rawScene.backdrop);

  return Object.freeze({
    version: 1,
    revision: rawScene.revision,
    actionId: rawScene.actionId.trim(),
    beats: Object.freeze(beats),
    feedback: Object.freeze(feedback),
    ...(backdrop ? { backdrop } : {}),
    ...(Number.isSafeInteger(rawScene.caseIndex) ? { caseIndex: rawScene.caseIndex } : {}),
    ...(typeof rawScene.caseId === 'string' && rawScene.caseId ? { caseId: rawScene.caseId } : {}),
    ...(typeof rawScene.configId === 'string' && rawScene.configId ? { configId: rawScene.configId } : {}),
    ...(Number.isSafeInteger(rawScene.runNumber) ? { runNumber: rawScene.runNumber } : {}),
  });
}

/**
 * Strictly extract a playable v1 scene from a committed slot operation result.
 * - Never plays on non-'ok' status (rejected, conflict, write-failed, lock-unavailable).
 * - Failed / time-exhausted state ALWAYS takes precedence over playing success beats.
 * - Requires both `revision` and `actionId` to match the committed result.
 */
export function extractSceneFromCommitResult(commitRes, actionId) {
  if (!commitRes || commitRes.status !== 'ok') return null;
  if (commitRes.rawView?.phase === 'failed') return null;
  const expectedRevision = commitRes.rawView?.revision ?? commitRes.state?.revision ?? null;
  return normalizeSceneV1(commitRes.dispatchResult?.scene, {
    expectedRevision,
    expectedActionId: actionId ?? null,
  });
}

// ============================================================================
// 2. Scene Player State Machine (Pure, Deterministic, Double-Click Guarded)
// ============================================================================

export function getSpeakerProfile(speakerId, portraitRegistry = null) {
  const fullBody = getFullBodyPortraitAsset(speakerId, portraitRegistry);
  const base = SPEAKER_PROFILES[speakerId] ?? {
    side: 'npc',
    hasPortrait: false,
    isFullBody: false,
    portraitImage: null,
    accent: P.brass,
  };
  if (fullBody) {
    return {
      ...base,
      side: fullBody.side,
      hasPortrait: true,
      isFullBody: true,
      portraitImage: fullBody.src,
      sourceWidth: fullBody.sourceWidth,
      sourceHeight: fullBody.sourceHeight,
      eyeLineRatio: fullBody.eyeLineRatio,
      baselineRatio: fullBody.baselineRatio,
      accent: fullBody.accent ?? base.accent ?? P.brass,
    };
  }
  return {
    ...base,
    side: base.side,
    hasPortrait: false,
    isFullBody: false,
    portraitImage: null,
  };
}

/**
 * Resolve active right-side full-body portrait strictly from past & current beats (`0 .. activeBeatIndex`).
 * NEVER inspects future beats (`i > activeBeatIndex`) to infer character presence.
 * NEVER uses half-body busts or fake procedural portraits.
 */
function playerSpeaks(beat) {
  return beat.role ? beat.role === 'player' : SPEAKER_PROFILES[beat.speakerId]?.side === 'left';
}

export function usesSceneAnchor(snap) {
  return snap.presentationStyle === 'overhead-speech' ||
    (snap.beat.mode === 'thought' && snap.beat.role === 'field');
}

function usesPlayerPosition(beat) {
  return playerSpeaks(beat) || (!beat.role && beat.mode === 'thought');
}

export function resolveActiveRightPortrait(
  scene,
  activeBeatIndex = 0,
  { portraitRegistry = null, r = null, portraitStatuses = null } = {}
) {
  if (!scene || !Array.isArray(scene.beats) || !scene.beats.length) return null;
  const maxIdx = Number.isInteger(activeBeatIndex)
    ? clamp(activeBeatIndex, 0, scene.beats.length - 1)
    : scene.beats.length - 1;
  for (let i = maxIdx; i >= 0; i--) {
    const b = scene.beats[i];
    if (!b || playerSpeaks(b)) continue;
    const asset = getFullBodyPortraitAsset(b.speakerId, portraitRegistry);
    if (!asset) continue;
    const status = resolvePortraitLoadStatus(r, asset, portraitStatuses);
    return {
      speakerId: b.speakerId,
      speakerLabel: b.speakerLabel,
      asset,
      status,
    };
  }
  return null;
}

export function resolveSceneCounterpartId(scene, activeBeatIndex = null, opts = {}) {
  const right = resolveActiveRightPortrait(scene, activeBeatIndex ?? 0, opts);
  if (!right || right.status === 'error') return null;
  return right.speakerId;
}

/**
 * Global visible-message retention (strictly max 3: 1 current + up to 2 history).
 * Priority for history slots:
 *   1. Current speaker's most recent prior line (`prevSame`)
 *   2. Another speaker's most recent prior line (`prevOther`)
 *   3. Any remaining empty slot filled by most recent prior beat (`recency`)
 * Ordered chronologically so oldest is first and current is last.
 * Evicted slots are reclaimed BEFORE the new bubble appears (never 4 visible on any frame).
 */
export function selectVisibleBeatIndices(beats, currentIndex = 0) {
  if (!Array.isArray(beats) || !beats.length) {
    return { historyIndices: [], currentIndex: -1, visibleIndices: [], evictedIndices: [] };
  }
  const k = clamp(Number.isInteger(currentIndex) ? currentIndex : 0, 0, beats.length - 1);
  const curSpeaker = beats[k]?.speakerId;
  let prevSame = -1;
  let prevOther = -1;
  for (let i = k - 1; i >= 0; i--) {
    if (prevSame < 0 && beats[i]?.speakerId === curSpeaker) prevSame = i;
    else if (prevOther < 0 && beats[i]?.speakerId !== curSpeaker) prevOther = i;
    if (prevSame >= 0 && prevOther >= 0) break;
  }
  const picked = [];
  if (prevSame >= 0) picked.push(prevSame);
  if (prevOther >= 0 && !picked.includes(prevOther)) picked.push(prevOther);
  if (picked.length < SCENE_MAX_VISIBLE_BUBBLES - 1) {
    for (let i = k - 1; i >= 0 && picked.length < SCENE_MAX_VISIBLE_BUBBLES - 1; i--) {
      if (!picked.includes(i)) picked.push(i);
    }
  }
  picked.sort((a, b) => a - b);
  const pickedSet = new Set(picked);
  const evictedIndices = [];
  for (let i = 0; i < k; i++) {
    if (!pickedSet.has(i)) evictedIndices.push(i);
  }
  return {
    historyIndices: picked,
    currentIndex: k,
    visibleIndices: [...picked, k],
    evictedIndices,
  };
}

function measureBubbleTextWidth(str, fontSize, weight = 540, measure = null) {
  if (typeof measure === 'function') {
    return measure(String(str ?? ''), { size: fontSize, weight });
  }
  let w = 0;
  for (const ch of String(str ?? '')) {
    w += ch.codePointAt(0) > 0x2e7f ? fontSize * 1.02 : fontSize * 0.58;
  }
  return w;
}

export function wrapBubbleText(text, maxWidth, fontSize = 18, { weight = 540, measure = null } = {}) {
  const safeW = Math.max(fontSize * 3, maxWidth);
  const lines = [];
  const raw = String(text ?? '');
  for (const paragraph of raw.split('\n')) {
    let cur = '';
    const tokens = lineBreakUnits(paragraph);
    for (const tok of tokens) {
      const next = cur + tok;
      if (cur && measureBubbleTextWidth(next, fontSize, weight, measure) > safeW) {
        lines.push(cur.trimEnd());
        cur = tok.trimStart();
      } else {
        cur = next;
      }
      if (cur && measureBubbleTextWidth(cur, fontSize, weight, measure) > safeW) {
        const big = cur;
        cur = '';
        for (const ch of big) {
          if (cur && measureBubbleTextWidth(cur + ch, fontSize, weight, measure) > safeW) {
            lines.push(cur.trimEnd());
            cur = '';
          }
          cur += ch;
        }
      }
    }
    if (cur.length > 0 || lines.length === 0) lines.push(cur.trimEnd());
  }
  return lines.length ? lines : [''];
}

export function paginateBubbleText(
  fullText,
  { maxWidth = 380, fontSize = 18, maxLinesPerPage = null, maxLines = null, weight = 540, measure = null } = {}
) {
  const allLines = wrapBubbleText(fullText, maxWidth, fontSize, { weight, measure });
  const perPage = Math.max(1, maxLinesPerPage ?? maxLines ?? 3);
  const pages = [];
  for (let i = 0; i < allLines.length; i += perPage) {
    const pageLines = allLines.slice(i, i + perPage);
    const charCount = pageLines.reduce((acc, ln) => acc + [...ln].length, 0);
    pages.push({
      lines: pageLines,
      text: pageLines.join('\n'),
      charCount,
    });
  }
  if (!pages.length) {
    pages.push({ lines: [''], text: '', charCount: 0 });
  }
  return {
    allLines,
    pages,
    pageCount: pages.length,
  };
}

export function sliceLinesByCharCount(lines, visibleCount) {
  let rem = Math.max(0, visibleCount);
  const out = [];
  for (const ln of lines) {
    if (rem <= 0) {
      out.push('');
      continue;
    }
    const chars = [...ln];
    if (rem >= chars.length) {
      out.push(ln);
      rem -= chars.length;
    } else {
      out.push(chars.slice(0, rem).join(''));
      rem = 0;
    }
  }
  return out;
}

export function compressHistoryLine(fullText, { maxWidth = 340, fontSize = 14, weight = 500, measure = null } = {}) {
  const single = String(fullText ?? '').replace(/\s*\n\s*/g, ' ').trim();
  if (measureBubbleTextWidth(single, fontSize, weight, measure) <= maxWidth) {
    return { text: single, truncated: false };
  }
  const chars = [...single];
  while (chars.length > 1 && measureBubbleTextWidth(chars.join('') + '…', fontSize, weight, measure) > maxWidth) {
    chars.pop();
  }
  return { text: chars.join('') + '…', truncated: true };
}

export function getScenePaginationOptions(sceneBounds, r = null) {
  const narrow = isNarrowViewport(sceneBounds);
  const measure = typeof r?.measure === 'function' ? r.measure : null;
  if (narrow) {
    return {
      maxWidth: clamp(Math.floor((sceneBounds?.w ?? 844) * 0.42), 220, 340),
      fontSize: 16,
      lineHeight: 22,
      maxLinesPerPage: 2,
      weight: 560,
      measure,
    };
  }
  return {
    maxWidth: 400,
    fontSize: 18,
    lineHeight: 26,
    maxLinesPerPage: 3,
    weight: 560,
    measure,
  };
}

export function createScenePlayer(
  scene,
  {
    nowMs = 0,
    typewriter = true,
    isReplay = false,
    returnDialog = null,
    afterSceneDialog = null,
    backdropSnapshot = null,
  } = {}
) {
  const normalized = normalizeSceneV1(scene);
  if (!normalized) return null;
  return {
    kind: 'v04-scene',
    scene: normalized,
    revision: normalized.revision,
    actionId: normalized.actionId,
    isReplay: !!isReplay,
    beatIndex: 0,
    pageIndex: 0,
    beatStartedAt: nowMs,
    pageStartedAt: nowMs,
    lastActionAt: nowMs,
    revealed: !typewriter,
    typewriter: !!typewriter,
    returnDialog,
    afterSceneDialog,
    backdropSnapshot,
    transitionFromBubbles: null,
    lastRenderedBubbles: null,
  };
}

/**
 * Capture a strictly read-only neutral backdrop snapshot from an explore-phase view
 * right before committing an action (never mutates state or saves).
 */
export function capturePlaybackBackdropSnapshot(viewModel) {
  if (!viewModel || typeof viewModel !== 'object') return null;
  if (viewModel.phase !== 'explore' || viewModel.settlement || viewModel.currentReport) return null;
  return {
    position: viewModel.position ?? null,
    confrontation: viewModel.confrontation ?? null,
    area: viewModel.area ? { ...viewModel.area } : null,
    authoredHotspots: Array.isArray(viewModel.authoredHotspots)
      ? viewModel.authoredHotspots.map(h => ({
          ...h,
          actions: Array.isArray(h.actions) ? [...h.actions] : [],
        }))
      : [],
  };
}

const NEUTRAL_PLAYBACK_ANCHOR_ACTION = Object.freeze({
  id: '__playback-anchor',
  label: '',
  v03Type: 'interact',
  type: 'interact',
  cost: 0,
  disabled: false,
  enabled: true,
  posture: 'available',
});

const GENERIC_DOOR_SLOTS = Object.freeze([
  Object.freeze({ u: 0.22, v: 0.56 }),
  Object.freeze({ u: 0.78, v: 0.56 }),
  Object.freeze({ u: 0.37, v: 0.49 }),
  Object.freeze({ u: 0.65, v: 0.49 }),
]);

/**
 * Build a strictly read-only, non-leaking backdrop view for rendering the WebGL scene
 * and HUD underneath an active `v04-scene` overlay (both initial playback and terminal rewatch).
 *
 * Invariants:
 * - NEVER mutates engine state, saves, or `liveView`.
 * - NEVER fabricates story descriptions, characters, or stage props from speakerId or beat text.
 * - Suppresses `notice`, `report`, `currentReport`, and `settlement` while beats are playing
 *   so post-action fact summaries and settlement outcomes never leak before playback finishes/skips.
 * - Consumes optional case-declared `scene.backdrop = { description, hotspots }` identically on
 *   initial playback and cold-start rewatch.
 * - For non-terminal explore scenes, preserves all live investigation hotspots & actions while
 *   merging case-declared backdrop anchors by ID (without overwriting existing live actions).
 * - For terminal views when `scene.backdrop` is omitted, uses only neutral text and public
 *   topology exits (or pre-settlement explore snapshot when available).
 */
export function buildPlaybackBackdropView(liveView, player, { priorBackdrop = null } = {}) {
  if (!liveView || typeof liveView !== 'object') return liveView;
  if (!player || player.kind !== 'v04-scene' || !player.scene) return liveView;

  const sceneBackdrop = player.scene.backdrop ?? null;
  const declaredImage =
    typeof sceneBackdrop?.image === 'string' && sceneBackdrop.image.trim()
      ? sceneBackdrop.image.trim()
      : null;
  const declaredDescription =
    typeof sceneBackdrop?.description === 'string' && sceneBackdrop.description.trim()
      ? sceneBackdrop.description.trim()
      : null;
  const hasDeclaredHotspots = Array.isArray(sceneBackdrop?.hotspots);
  const declaredHotspots = hasDeclaredHotspots ? sceneBackdrop.hotspots : [];

  const isTerminalView =
    liveView.phase === 'complete' ||
    liveView.phase === 'failed' ||
    liveView.settlement != null ||
    liveView.currentReport != null ||
    player.afterSceneDialog?.kind === 'complete';

  if (!isTerminalView) {
    // Active explore scene: keep live hotspots & investigation actions intact; merge case-declared
    // backdrop hotspots by ID (updating visual label/coords/props while preserving live actions).
    const baseHotspots = Array.isArray(liveView.authoredHotspots)
      ? liveView.authoredHotspots.map(h => ({ ...h, actions: Array.isArray(h.actions) ? [...h.actions] : [] }))
      : [];
    let needsNeutralAnchorAction = false;
    for (const bh of declaredHotspots) {
      const existingIdx = baseHotspots.findIndex(h => h.id === bh.id);
      if (existingIdx >= 0) {
        const cur = baseHotspots[existingIdx];
        baseHotspots[existingIdx] = {
          ...bh,
          ...cur,
          label: bh.label || cur.label,
          kind: bh.kind ?? cur.kind,
          u: Number.isFinite(bh.u) ? bh.u : cur.u,
          v: Number.isFinite(bh.v) ? bh.v : cur.v,
          mode: cur.mode || bh.mode || 'visible',
          actions: cur.actions,
        };
      } else {
        baseHotspots.push({
          ...bh,
          description: bh.description ?? '',
          mode: bh.mode || 'visible',
          actions: [NEUTRAL_PLAYBACK_ANCHOR_ACTION.id],
        });
        needsNeutralAnchorAction = true;
      }
    }
    const actions = needsNeutralAnchorAction
      ? [...(Array.isArray(liveView.actions) ? liveView.actions : []), NEUTRAL_PLAYBACK_ANCHOR_ACTION]
      : liveView.actions;
    const area =
      (declaredDescription || declaredImage) && liveView.area
        ? {
            ...liveView.area,
            ...(declaredDescription ? { description: declaredDescription } : {}),
            ...(declaredImage ? { image: declaredImage } : {}),
          }
        : liveView.area;
    return {
      ...liveView,
      notice: null,
      area,
      confrontation: priorBackdrop?.confrontation ?? null,
      authoredHotspots: baseHotspots,
      actions,
    };
  }

  // Terminal playback (initial settlement beats OR cold-start active terminal rewatch):
  // Mask all completed outcome descriptions, fact notices, and reports until playback finishes/skips.
  // Both initial playback and cold-start rewatch use the exact same story-free neutral fallback when
  // scene.backdrop or its fields are omitted; an explicit `hotspots: []` is honored verbatim (empty stage).
  const neutralDescription = declaredDescription ?? '现场回放中，按拍次重看当场经过。';

  let neutralHotspots = [];
  if (hasDeclaredHotspots) {
    neutralHotspots = declaredHotspots.map(h => ({
      ...h,
      description: h.description ?? '',
      mode: h.mode || 'visible',
      actions: [NEUTRAL_PLAYBACK_ANCHOR_ACTION.id],
    }));
  } else {
    // Omitted backdrop.hotspots fallback: derive ONLY generic public exits from region topology (never invent props or NPCs).
    const nodesById = new Map((liveView.regionGraph?.nodes ?? []).map(n => [n.id, n]));
    const pos = liveView.position;
    const adjIds = [];
    for (const edge of liveView.regionGraph?.edges ?? []) {
      const other = edge.from === pos ? edge.to : edge.bidirectional && edge.to === pos ? edge.from : null;
      if (other && other !== pos && !adjIds.includes(other)) adjIds.push(other);
    }
    adjIds.slice(0, GENERIC_DOOR_SLOTS.length).forEach((destId, idx) => {
      const destNode = nodesById.get(destId);
      const slot = GENERIC_DOOR_SLOTS[idx];
      neutralHotspots.push({
        id: `playback-exit-${destId}`,
        label: destNode?.label ? `${destNode.label}方向` : '出口',
        description: '',
        kind: 'door',
        u: slot.u,
        v: slot.v,
        mode: 'visible',
        actions: [NEUTRAL_PLAYBACK_ANCHOR_ACTION.id],
      });
    });
  }

  return {
    ...liveView,
    phase: 'explore',
    notice: null,
    report: null,
    currentReport: null,
    settlement: null,
    area: {
      ...(liveView.area ?? { id: liveView.position ?? 'scene', name: liveView.title ?? '外勤现场' }),
      description: neutralDescription,
      ...(declaredImage ? { image: declaredImage } : {}),
    },
    authoredHotspots: neutralHotspots,
    actions: [NEUTRAL_PLAYBACK_ANCHOR_ACTION],
  };
}

function snapshotBubblesMap(bubbles = []) {
  if (!Array.isArray(bubbles) || !bubbles.length) return null;
  const out = {};
  for (const b of bubbles) {
    if (!b || !Number.isInteger(b.beatIndex) || !b.rect) continue;
    out[b.beatIndex] = {
      messageId: b.messageId ?? `beat:${b.beatIndex}`,
      beatIndex: b.beatIndex,
      rect: rr(b.rect.x, b.rect.y, b.rect.w, b.rect.h),
      alpha: typeof b.alpha === 'number' ? b.alpha : 1,
    };
  }
  return Object.keys(out).length ? out : null;
}

export function getSceneBeatSnapshot(
  player,
  nowMs = 0,
  {
    typewriter = player?.typewriter ?? true,
    reducedMotion = false,
    sceneBounds = null,
    r = null,
    pagination = null,
    portraitRegistry = null,
    portraitStatuses = null,
    worldHotspots = null,
    renderedObjects = null,
    anchor = null,
    prevBubbleStates = null,
  } = {}
) {
  if (!player?.scene?.beats?.length) return null;
  const idx = clamp(player.beatIndex ?? 0, 0, player.scene.beats.length - 1);
  const beat = player.scene.beats[idx];

  const speakerProf = getSpeakerProfile(beat.speakerId, portraitRegistry);
  const activeRightPortrait = resolveActiveRightPortrait(player.scene, idx, {
    portraitRegistry,
    r,
    portraitStatuses,
  });
  const rightPortraitLoaded = Boolean(activeRightPortrait && activeRightPortrait.status === 'loaded');
  const rightPortraitStatus = activeRightPortrait ? activeRightPortrait.status : 'none';
  const counterpartId = activeRightPortrait && activeRightPortrait.status !== 'error' ? activeRightPortrait.speakerId : null;
  const counterpartLabel = counterpartId ? activeRightPortrait.speakerLabel : null;

  let presentationStyle = 'overhead-speech';
  if (beat.mode === 'thought') {
    presentationStyle = 'thought';
  } else if (playerSpeaks(beat)) {
    presentationStyle = 'protagonist-speech';
  } else if (activeRightPortrait && activeRightPortrait.speakerId === beat.speakerId && rightPortraitLoaded) {
    presentationStyle = 'portrait-dialogue';
  } else {
    presentationStyle = 'overhead-speech';
  }

  const effectiveBounds = sceneBounds ?? { x: 0, y: 0, w: 1440, h: 810 };
  const stageAnchors = Array.isArray(renderedObjects) ? renderedObjects : Array.isArray(worldHotspots) ? worldHotspots : null;
  const effectivePrevBubbles = prevBubbleStates ?? player.transitionFromBubbles ?? null;
  const selection = selectVisibleBeatIndices(player.scene.beats, idx);
  let pagOpts = pagination ?? getScenePaginationOptions(effectiveBounds, r);
  let adaptiveNarrowed = false;
  if (!pagination && sceneBounds && stageAnchors) {
    const adapted = resolveAdaptiveCurrentPagination(effectiveBounds, beat, {
      presentationStyle,
      activeRightPortrait,
      actionId: player.actionId,
      worldHotspots: stageAnchors,
      anchor,
      r,
      hasFeedback: (player.scene.feedback?.length ?? 0) > 0,
      feedback: player.scene.feedback ?? [],
      isReplay: !!player.isReplay,
      prevBubbleStates: effectivePrevBubbles,
      historyIndices: selection.historyIndices,
      reducedMotion: !!reducedMotion,
    });
    if (adapted?.pagOpts) {
      pagOpts = adapted.pagOpts;
      adaptiveNarrowed = !!adapted.narrowed;
    }
  }
  const pag = paginateBubbleText(beat.text, pagOpts);
  const pageCount = pag.pageCount;
  const pageIndex = clamp(player.pageIndex ?? 0, 0, pageCount - 1);
  const activePage = pag.pages[pageIndex];
  const totalPageChars = activePage.charCount;
  const useTypewriter = typewriter !== false;

  let visibleCount = totalPageChars;
  if (useTypewriter && !player.revealed) {
    const startMs = player.pageStartedAt ?? player.beatStartedAt ?? 0;
    const elapsedSec = Math.max(0, (nowMs - startMs) / 1000);
    visibleCount = Math.min(totalPageChars, Math.max(1, Math.floor(elapsedSec * SCENE_CHARS_PER_SEC) + 1));
  }
  const pageFullyRevealed = visibleCount >= totalPageChars;
  const visibleLines = pageFullyRevealed
    ? activePage.lines
    : sliceLinesByCharCount(activePage.lines, visibleCount);
  const visibleText = visibleLines.join('\n').replace(/\n+$/, '');
  const isLastPage = pageIndex >= pageCount - 1;
  const fullyRevealed = pageFullyRevealed;

  let speakerDimming = { left: false, right: false };
  if (usesPlayerPosition(beat)) {
    speakerDimming = { left: false, right: Boolean(activeRightPortrait) };
  } else if (presentationStyle === 'portrait-dialogue') {
    speakerDimming = { left: true, right: false };
  } else {
    speakerDimming = { left: true, right: Boolean(activeRightPortrait) };
  }

  const rawTransition =
    idx === 0 || reducedMotion
      ? 1
      : clamp((nowMs - (player.beatStartedAt ?? 0)) / BUBBLE_TRANSITION_MS, 0, 1);

  return {
    scene: player.scene,
    actionId: player.actionId,
    beat,
    beatIndex: idx,
    beatCount: player.scene.beats.length,
    isLastBeat: idx >= player.scene.beats.length - 1,
    pageIndex,
    pageCount,
    isLastPage,
    pagOpts,
    adaptiveNarrowed,
    pageLines: activePage.lines,
    visibleLines,
    visibleText,
    pageFullText: activePage.text,
    fullText: beat.text,
    visibleCount,
    totalChars: totalPageChars,
    totalBeatChars: [...beat.text].length,
    pageFullyRevealed,
    fullyRevealed,
    presentationStyle,
    speakerProfile: speakerProf,
    activeRightPortrait,
    rightPortraitStatus,
    counterpartId,
    counterpartLabel,
    speakerDimming,
    visibleBeatSelection: selection,
    transitionProgress: rawTransition,
    transitionFromBubbles: prevBubbleStates ?? player.transitionFromBubbles ?? null,
    reducedMotion: !!reducedMotion,
    feedback: player.scene.feedback ?? [],
    hasFeedback: (player.scene.feedback?.length ?? 0) > 0,
    isReplay: !!player.isReplay,
  };
}

export function advanceScenePlayer(
  player,
  nowMs = 0,
  {
    typewriter = player?.typewriter ?? true,
    reducedMotion = false,
    minIntervalMs = SCENE_TAP_GUARD_MS,
    intent = 'step',
    sceneBounds = null,
    r = null,
    pagination = null,
    portraitRegistry = null,
    portraitStatuses = null,
    worldHotspots = null,
    renderedObjects = null,
    anchor = null,
    prevBubbleStates = null,
  } = {}
) {
  if (!player?.scene?.beats?.length) return { status: 'finished', nextDialog: null };
  if (nowMs - (player.lastActionAt ?? -Infinity) < minIntervalMs) {
    return { status: 'ignored-guard', player };
  }
  const stageAnchors = Array.isArray(renderedObjects) ? renderedObjects : Array.isArray(worldHotspots) ? worldHotspots : null;
  const snap = getSceneBeatSnapshot(player, nowMs, {
    typewriter,
    reducedMotion,
    sceneBounds,
    r,
    pagination,
    portraitRegistry,
    portraitStatuses,
    worldHotspots: stageAnchors,
    anchor,
  });
  if (intent === 'reveal' && snap.pageFullyRevealed) return {status:'shown',player};
  if (intent !== 'advance' && !snap.pageFullyRevealed) {
    return {
      status: 'completed-line',
      player: {
        ...player,
        revealed: true,
        lastActionAt: nowMs,
      },
    };
  }
  if (!snap.isLastPage) {
    return {
      status: 'next-page',
      player: {
        ...player,
        pageIndex: snap.pageIndex + 1,
        pageStartedAt: nowMs,
        lastActionAt: nowMs,
        revealed: typewriter === false,
      },
    };
  }
  if (!snap.isLastBeat) {
    const lastRec = player.lastRenderedBubbles;
    let fromBubbles =
      prevBubbleStates ??
      (lastRec && lastRec.beatIndex === snap.beatIndex && lastRec.map
        ? lastRec.map
        : lastRec && !('beatIndex' in lastRec)
        ? lastRec
        : null);
    if (!fromBubbles && sceneBounds) {
      const preAnchor =
        anchor ??
        (usesSceneAnchor(snap) && stageAnchors
          ? (() => {
              const rawAnc = findSpeakerAnchor(stageAnchors, snap.beat, player.actionId);
              if (!rawAnc) return null;
              return isNarrowViewport(sceneBounds) && typeof r?.logicalToViewportCss === 'function'
                ? projectSpeakerAnchorToViewport(rawAnc, r)
                : rawAnc;
            })()
          : null);
      const preLayout = sceneOverlayLayout(sceneBounds, snap, {
        anchor: preAnchor,
        worldHotspots: stageAnchors ?? [],
        r,
        reducedMotion,
        measure: typeof r?.measure === 'function' ? r.measure : null,
      });
      fromBubbles = snapshotBubblesMap(preLayout?.bubbles);
    }
    return {
      status: 'next-beat',
      player: {
        ...player,
        beatIndex: snap.beatIndex + 1,
        pageIndex: 0,
        beatStartedAt: nowMs,
        pageStartedAt: nowMs,
        lastActionAt: nowMs,
        revealed: typewriter === false,
        transitionFromBubbles: fromBubbles,
      },
    };
  }
  return {
    status: 'finished',
    nextDialog: player.afterSceneDialog ?? player.returnDialog ?? null,
  };
}

export function skipScenePlayer(player, nowMs = 0, { minIntervalMs = 80 } = {}) {
  if (!player) return { status: 'skipped', nextDialog: null };
  if (nowMs - (player.lastActionAt ?? -Infinity) < minIntervalMs) {
    return { status: 'ignored-guard', player };
  }
  return {
    status: 'skipped',
    nextDialog: player.afterSceneDialog ?? player.returnDialog ?? null,
  };
}

export function replayScenePlayer(player, nowMs = 0, { typewriter = player?.typewriter ?? true } = {}) {
  if (!player?.scene) return null;
  return {
    ...player,
    beatIndex: 0,
    pageIndex: 0,
    beatStartedAt: nowMs,
    pageStartedAt: nowMs,
    lastActionAt: nowMs,
    revealed: typewriter === false,
    typewriter: typewriter !== false,
    transitionFromBubbles: null,
    lastRenderedBubbles: null,
  };
}

// ============================================================================
// 3. Scene Overlay Pure Geometry & WebGL Renderer
// ============================================================================

const PROP_HOTSPOT_KINDS = new Set([
  'door',
  'notice',
  'book',
  'folder',
  'plinth',
  'crate',
  'scale',
  'ledger',
  'item',
  'prop',
]);
const CHARACTER_HOTSPOT_KINDS = new Set([
  'official',
  'worker',
  'clerk',
  'guard',
  'npc',
  'character',
  'person',
]);

function hotspotVisualRect(h) {
  let x1 = h.x;
  let y1 = h.y;
  let x2 = h.x + h.w;
  let y2 = h.y + h.h;
  if (h.chip) {
    x1 = Math.min(x1, h.chip.x);
    y1 = Math.min(y1, h.chip.y);
    x2 = Math.max(x2, h.chip.x + h.chip.w);
    y2 = Math.max(y2, h.chip.y + h.chip.h);
  }
  const rx = Math.floor(x1);
  const ry = Math.floor(y1);
  return rr(rx, ry, Math.max(1, Math.ceil(x2) - rx), Math.max(1, Math.ceil(y2) - ry));
}

function isExitHotspot(h) {
  if (!h) return true;
  if (h.spriteKind === 'door' || h.kind === 'door') return true;
  if (Array.isArray(h.actions) && h.actions.length > 0 && h.actions.every(a => a?.v03Type === 'travel')) return true;
  if (typeof h.id === 'string' && /(^road$|-road$|-door$|^playback-exit-)/.test(h.id)) return true;
  return false;
}

export function isCharacterHotspot(h) {
  if (!h || typeof h !== 'object') return false;
  if (h.rendered === false || h.mode === 'hidden') return false;
  if (isExitHotspot(h)) return false;
  const k = h.spriteKind ?? h.kind ?? null;
  if (k && PROP_HOTSPOT_KINDS.has(k)) return false;
  if (h.isCharacter === true || h.dialogue === true || Boolean(h.portraitKind)) return true;
  if (k && CHARACTER_HOTSPOT_KINDS.has(k)) return true;
  // Unit tests sometimes omit `kind`/`dialogue` on synthetic NPC fixtures when id matches a character
  // and no prop kind is set; reject explicit prop ids cleanly.
  if (!k && typeof h.id === 'string' && !/^(scale|ledger|register|contract|kit|table|desk|board|sign|crate|door)/.test(h.id)) {
    return true;
  }
  return false;
}

function unionRects(rects) {
  if (!Array.isArray(rects) || !rects.length) return null;
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  for (const rc of rects) {
    if (!rc) continue;
    x1 = Math.min(x1, rc.x);
    y1 = Math.min(y1, rc.y);
    x2 = Math.max(x2, rc.x + rc.w);
    y2 = Math.max(y2, rc.y + rc.h);
  }
  if (!Number.isFinite(x1)) return null;
  const rx = Math.floor(x1);
  const ry = Math.floor(y1);
  return rr(rx, ry, Math.max(1, Math.ceil(x2) - rx), Math.max(1, Math.ceil(y2) - ry));
}

function pointInBox(px, py, rc) {
  return !!rc && px >= rc.x && px <= rc.x + rc.w && py >= rc.y && py <= rc.y + rc.h;
}

function rectsOverlap(a, b) {
  return !!a && !!b && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function rectOverlapArea(a, b) {
  if (!a || !b) return 0;
  const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return ox * oy;
}

function projectRectWithRenderer(rc, r) {
  if (!rc || typeof r?.logicalToViewportCss !== 'function') return rc;
  const p1 = r.logicalToViewportCss(rc.x, rc.y);
  const p2 = r.logicalToViewportCss(rc.x + rc.w, rc.y + rc.h);
  const x = Math.floor(Math.min(p1.x, p2.x));
  const y = Math.floor(Math.min(p1.y, p2.y));
  const x2 = Math.ceil(Math.max(p1.x, p2.x));
  const y2 = Math.ceil(Math.max(p1.y, p2.y));
  return rr(x, y, Math.max(1, x2 - x), Math.max(1, y2 - y));
}

export function projectSpeakerAnchorToViewport(rawAnchor, r) {
  if (!rawAnchor || typeof r?.logicalToViewportCss !== 'function') return rawAnchor;
  const rect = projectRectWithRenderer(
    rawAnchor.rect ??
      rr(
        rawAnchor.left ?? rawAnchor.anchorX - 1,
        rawAnchor.top,
        Math.max(2, (rawAnchor.right ?? rawAnchor.anchorX + 1) - (rawAnchor.left ?? rawAnchor.anchorX - 1)),
        Math.max(2, rawAnchor.bottom - rawAnchor.top)
      ),
    r
  );
  const bodyRect = projectRectWithRenderer(rawAnchor.bodyRect, r);
  const chipRect = projectRectWithRenderer(rawAnchor.chipRect, r);
  const protectedRects = Array.isArray(rawAnchor.protectedRects)
    ? rawAnchor.protectedRects.map(entry => ({
        ...entry,
        rect: projectRectWithRenderer(entry.rect, r),
        bodyRect: projectRectWithRenderer(entry.bodyRect, r),
        chipRect: projectRectWithRenderer(entry.chipRect, r),
      }))
    : [{ id: rawAnchor.hotspotId, label: '', rect, bodyRect, chipRect, isSpeaker: true }];
  const protectedBounds = unionRects(protectedRects.map(e => e.rect)) ?? rect;
  const anchorPt = r.logicalToViewportCss(rawAnchor.anchorX, rawAnchor.centerY);
  return {
    hotspotId: rawAnchor.hotspotId,
    anchorX: Math.round(anchorPt.x),
    left: rect.x,
    right: rect.x + rect.w,
    top: rect.y,
    bottom: rect.y + rect.h,
    centerY: Math.round(anchorPt.y),
    rect,
    bodyRect,
    chipRect,
    protectedRects,
    protectedBounds,
  };
}

/**
 * Strictly locate a UNIQUELY confirmed scene character hotspot for an NPC speech beat.
 * - ONLY matches scene characters (never props/doors/scales/ledgers/folders).
 * - ONLY matches exact unique `speakerId`/`id` or exact unique trimmed `label`.
 * - NEVER performs fuzzy substring matching (`.includes()`) and NEVER falls back via `actionId` to props.
 * - Returns `null` when no unique character anchor can be confirmed (caller renders tailless named bubble).
 */
export function findSpeakerAnchor(worldHotspots = [], beat = null, actionId = null) {
  if (!Array.isArray(worldHotspots) || !worldHotspots.length || !beat) return null;
  const sid = typeof beat.speakerId === 'string' ? beat.speakerId.trim() : '';
  const slabel = typeof beat.speakerLabel === 'string' ? beat.speakerLabel.trim() : '';
  if (!sid && !slabel) return null;

  const characters = worldHotspots.filter(isCharacterHotspot);
  if (!characters.length) return null;

  let match = null;
  if (beat.anchorId) {
    const anchors = characters.filter(h => h.id === beat.anchorId);
    if (anchors.length !== 1) return null;
    match = anchors[0];
  } else if (sid) {
    const idMatches = characters.filter(h => (h.speakerId && h.speakerId === sid) || h.id === sid);
    if (idMatches.length === 1) match = idMatches[0];
    else if (idMatches.length > 1) return null;
  }
  if (!match && slabel) {
    const labelMatches = characters.filter(h => typeof h.label === 'string' && h.label.trim() === slabel);
    if (labelMatches.length === 1) match = labelMatches[0];
    else if (labelMatches.length > 1) return null;
  }
  if (!match) return null;

  const matchBody = rr(
    Math.floor(match.x),
    Math.floor(match.y),
    Math.max(1, Math.ceil(match.x + match.w) - Math.floor(match.x)),
    Math.max(1, Math.ceil(match.y + match.h) - Math.floor(match.y))
  );
  const matchChip = match.chip
    ? rr(
        Math.floor(match.chip.x),
        Math.floor(match.chip.y),
        Math.max(1, Math.ceil(match.chip.x + match.chip.w) - Math.floor(match.chip.x)),
        Math.max(1, Math.ceil(match.chip.y + match.chip.h) - Math.floor(match.chip.y))
      )
    : null;
  const matchVis = hotspotVisualRect(match);
  const protectedRects = [
    {
      id: match.id,
      label: match.label ?? '',
      rect: matchVis,
      bodyRect: matchBody,
      chipRect: matchChip,
      isSpeaker: true,
    },
  ];

  for (const h of worldHotspots) {
    if (!h || h === match || h.rendered === false || h.mode === 'hidden' || isExitHotspot(h)) continue;
    const hv = hotspotVisualRect(h);
    const sameAction =
      !!actionId &&
      Array.isArray(h.actions) &&
      h.actions.some(a => (typeof a === 'string' ? a === actionId : a?.id === actionId));
    const sharedStageGroup =
      Boolean(h.protected === true || h.protectWithSpeaker === true) ||
      Boolean(match.stageGroup && h.stageGroup && h.stageGroup === match.stageGroup) ||
      Boolean(match.protectGroup && h.protectGroup && h.protectGroup === match.protectGroup);
    const hGap = Math.max(0, Math.max(matchVis.x - (hv.x + hv.w), hv.x - (matchVis.x + matchVis.w)));
    const vGap = Math.max(0, Math.max(matchVis.y - (hv.y + hv.h), hv.y - (matchVis.y + matchVis.h)));
    const adjacentStageProp =
      hGap <= Math.max(matchVis.w, hv.w) * 1.4 && vGap <= Math.min(matchVis.h, hv.h) * 0.45;
    if (sameAction || sharedStageGroup || adjacentStageProp) {
      protectedRects.push({
        id: h.id,
        label: h.label ?? '',
        rect: hv,
        bodyRect: rr(
          Math.floor(h.x),
          Math.floor(h.y),
          Math.max(1, Math.ceil(h.x + h.w) - Math.floor(h.x)),
          Math.max(1, Math.ceil(h.y + h.h) - Math.floor(h.y))
        ),
        chipRect: h.chip
          ? rr(
              Math.floor(h.chip.x),
              Math.floor(h.chip.y),
              Math.max(1, Math.ceil(h.chip.x + h.chip.w) - Math.floor(h.chip.x)),
              Math.max(1, Math.ceil(h.chip.y + h.chip.h) - Math.floor(h.chip.y))
            )
          : null,
        isSpeaker: false,
      });
    }
  }

  const protectedBounds = unionRects(protectedRects.map(e => e.rect)) ?? matchVis;

  return {
    hotspotId: match.id,
    anchorX: Math.round(match.x + match.w / 2),
    left: matchVis.x,
    right: matchVis.x + matchVis.w,
    top: matchVis.y,
    bottom: matchVis.y + matchVis.h,
    centerY: Math.round(match.y + match.h / 2),
    rect: matchVis,
    bodyRect: matchBody,
    chipRect: matchChip,
    protectedRects,
    protectedBounds,
  };
}

/**
 * Align a real full-body right-side important NPC portrait strictly on the inner side of the
 * right function rail (`x + w <= rightRailX - pad`) with exact eye-line AND foot-baseline
 * alignment against the single left protagonist portrait.
 */
export function computeAlignedRightPortraitRect(leftPortraitRect, asset, rightRailX, { padRight = 8 } = {}) {
  if (!leftPortraitRect || !asset || !asset.isFullBody) return null;
  const leftEyeY = leftPortraitRect.y + leftPortraitRect.h * HUD_LEFT_PORTRAIT.eyeLineRatio;
  const leftBaselineY = leftPortraitRect.y + leftPortraitRect.h * HUD_LEFT_PORTRAIT.baselineRatio;
  const spanRatio = Math.max(0.35, (asset.baselineRatio ?? 1.0) - (asset.eyeLineRatio ?? HUD_LEFT_PORTRAIT.eyeLineRatio));
  const h = Math.round((leftBaselineY - leftEyeY) / spanRatio);
  const aspect = asset.sourceWidth / asset.sourceHeight;
  const w = Math.max(48, Math.round(h * aspect));
  const y = Math.round(leftEyeY - h * (asset.eyeLineRatio ?? HUD_LEFT_PORTRAIT.eyeLineRatio));
  const x = Math.round(rightRailX - padRight - w);
  return {
    x,
    y,
    w,
    h,
    eyeLineY: Math.round(y + h * (asset.eyeLineRatio ?? HUD_LEFT_PORTRAIT.eyeLineRatio)),
    baselineY: Math.round(y + h * (asset.baselineRatio ?? 1.0)),
  };
}

function easeOutCubic(t) {
  const c = clamp(t, 0, 1);
  return 1 - (1 - c) ** 3;
}

function inflateRect(rc, pad) {
  if (!rc) return null;
  return rr(rc.x - pad, rc.y - pad, rc.w + pad * 2, rc.h + pad * 2);
}

function tailBounds(tail) {
  if (!tail) return null;
  const hw = tail.halfWidth ?? 8;
  let x1, y1, x2, y2;
  if (tail.dir === 'left' || tail.dir === 'right') {
    x1 = Math.min(tail.baseX, tail.tipX);
    x2 = Math.max(tail.baseX, tail.tipX);
    y1 = Math.min(tail.baseY - hw, tail.tipY - 3);
    y2 = Math.max(tail.baseY + hw, tail.tipY + 3);
  } else {
    x1 = Math.min(tail.baseX - hw, tail.tipX - 3);
    x2 = Math.max(tail.baseX + hw, tail.tipX + 3);
    y1 = Math.min(tail.baseY, tail.tipY);
    y2 = Math.max(tail.baseY, tail.tipY);
  }
  return rr(Math.floor(x1), Math.floor(y1), Math.max(1, Math.ceil(x2) - Math.floor(x1)), Math.max(1, Math.ceil(y2) - Math.floor(y1)));
}

function dotsBounds(dots) {
  if (!Array.isArray(dots) || !dots.length) return null;
  return unionRects(
    dots.map(d => rr(Math.floor(d.x - d.r - 2), Math.floor(d.y - d.r - 2), Math.ceil((d.r + 2) * 2), Math.ceil((d.r + 2) * 2)))
  );
}

function buildTailForDirection(dir, bubbleRect, targetPt, safe, { maxLen = 18 } = {}) {
  if (!dir || !targetPt || !bubbleRect) return null;
  const padBase = Math.min(26, Math.max(14, Math.floor(Math.min(bubbleRect.w, bubbleRect.h) / 4)));
  const halfWidth = 8;
  let tail = null;

  if (dir === 'down') {
    const baseX = Math.round(clamp(targetPt.x, bubbleRect.x + padBase, bubbleRect.x + bubbleRect.w - padBase));
    const baseY = Math.round(bubbleRect.y + bubbleRect.h);
    const minTipY = baseY + 6;
    const maxTipY = Math.min(safe.y + safe.h - 3, baseY + maxLen);
    if (minTipY <= maxTipY && targetPt.y > baseY + 3) {
      const tipX = Math.round(clamp(targetPt.x, baseX - 18, baseX + 18));
      const clampedTipX = clamp(tipX, safe.x + 6, safe.x + safe.w - 6);
      const tipY = Math.round(clamp(Math.min(targetPt.y, baseY + maxLen), minTipY, maxTipY));
      tail = { dir, baseX, baseY, tipX: clampedTipX, tipY, halfWidth };
    }
  } else if (dir === 'up') {
    const baseX = Math.round(clamp(targetPt.x, bubbleRect.x + padBase, bubbleRect.x + bubbleRect.w - padBase));
    const baseY = Math.round(bubbleRect.y);
    const minTipY = Math.max(safe.y + 3, baseY - maxLen);
    const maxTipY = baseY - 6;
    if (minTipY <= maxTipY && targetPt.y < baseY - 3) {
      const tipX = Math.round(clamp(targetPt.x, baseX - 18, baseX + 18));
      const clampedTipX = clamp(tipX, safe.x + 6, safe.x + safe.w - 6);
      const tipY = Math.round(clamp(Math.max(targetPt.y, baseY - maxLen), minTipY, maxTipY));
      tail = { dir, baseX, baseY, tipX: clampedTipX, tipY, halfWidth };
    }
  } else if (dir === 'right') {
    const baseX = Math.round(bubbleRect.x + bubbleRect.w);
    const baseY = Math.round(clamp(targetPt.y, bubbleRect.y + padBase, bubbleRect.y + bubbleRect.h - padBase));
    const minTipX = baseX + 6;
    const maxTipX = Math.min(safe.x + safe.w - 3, baseX + maxLen);
    if (minTipX <= maxTipX && targetPt.x > baseX + 3) {
      const tipX = Math.round(clamp(Math.min(targetPt.x, baseX + maxLen), minTipX, maxTipX));
      const tipY = Math.round(clamp(targetPt.y, baseY - 14, baseY + 14));
      const clampedTipY = clamp(tipY, safe.y + 6, safe.y + safe.h - 6);
      tail = { dir, baseX, baseY, tipX, tipY: clampedTipY, halfWidth };
    }
  } else if (dir === 'left') {
    const baseX = Math.round(bubbleRect.x);
    const baseY = Math.round(clamp(targetPt.y, bubbleRect.y + padBase, bubbleRect.y + bubbleRect.h - padBase));
    const minTipX = Math.max(safe.x + 3, baseX - maxLen);
    const maxTipX = baseX - 6;
    if (minTipX <= maxTipX && targetPt.x < baseX - 3) {
      const tipX = Math.round(clamp(Math.max(targetPt.x, baseX - maxLen), minTipX, maxTipX));
      const tipY = Math.round(clamp(targetPt.y, baseY - 14, baseY + 14));
      const clampedTipY = clamp(tipY, safe.y + 6, safe.y + safe.h - 6);
      tail = { dir, baseX, baseY, tipX, tipY: clampedTipY, halfWidth };
    }
  }

  if (tail && pointInBox(tail.tipX, tail.tipY, bubbleRect)) return null;
  return tail;
}

function buildThoughtDotChain(bubbleRect, targetPt, safe, { narrow = false } = {}) {
  if (!bubbleRect || !targetPt) return [];
  const radii = narrow ? [5, 3.5, 2.5] : [6.5, 4.5, 3];
  const bx = clamp(targetPt.x, bubbleRect.x + 24, bubbleRect.x + bubbleRect.w - 24);
  const by = bubbleRect.y + bubbleRect.h;
  const distDown = targetPt.y - by;
  let sx, sy, ex, ey;
  if (distDown >= 12) {
    sx = bx;
    sy = by + 6;
    ex = clamp(targetPt.x, safe.x + 8, safe.x + safe.w - 8);
    ey = clamp(Math.min(targetPt.y - 4, by + (narrow ? 28 : 42)), sy + 8, safe.y + safe.h - 6);
  } else if (targetPt.x < bubbleRect.x - 10) {
    sx = bubbleRect.x - 6;
    sy = clamp(targetPt.y, bubbleRect.y + 18, bubbleRect.y + bubbleRect.h - 14);
    ex = clamp(Math.max(targetPt.x + 4, bubbleRect.x - (narrow ? 34 : 46)), safe.x + 6, sx - 8);
    ey = clamp(targetPt.y, safe.y + 8, safe.y + safe.h - 8);
  } else {
    sx = bx;
    sy = Math.min(safe.y + safe.h - 16, bubbleRect.y + bubbleRect.h + 5);
    ex = sx;
    ey = Math.min(safe.y + safe.h - 5, sy + (narrow ? 18 : 26));
  }
  const fracs = [0.14, 0.52, 0.88];
  const dots = [];
  for (let i = 0; i < 3; i++) {
    const t = fracs[i];
    const x = Math.round(clamp(sx + (ex - sx) * t, safe.x + radii[i] + 2, safe.x + safe.w - radii[i] - 2));
    const y = Math.round(clamp(sy + (ey - sy) * t, safe.y + radii[i] + 2, safe.y + safe.h - radii[i] - 2));
    if (!pointInBox(x, y, bubbleRect)) {
      dots.push({ x, y, r: radii[i] });
    }
  }
  return dots;
}

// ============================================================================
// White-Background Pixel 9-Slice Bubble Renderers (Two Explicit Interfaces)
// ============================================================================

export function drawPixelNineSliceBox(
  r,
  rect,
  {
    fillColor = BUBBLE_PALETTE.speechFill,
    trimColor = BUBBLE_PALETTE.speechTrim,
    borderColor = BUBBLE_PALETTE.speechBorder,
    shadowColor = BUBBLE_PALETTE.shadow,
    alpha = 1,
    cornerStyle = 'speech',
    pixelSize = 2,
  } = {}
) {
  if (!r || !rect || alpha <= 0) return;
  const x = Math.round(rect.x);
  const y = Math.round(rect.y);
  const w = Math.max(24, Math.round(rect.w));
  const h = Math.max(24, Math.round(rect.h));
  const u = Math.max(1, Math.round(pixelSize));
  const cStep = cornerStyle === 'thought' ? 3 * u : 2 * u;

  // Pixel-stepped shadow
  const sx = x + u * 2;
  const sy = y + u * 2;
  r.rect(sx + cStep, sy, w - cStep * 2, h, shadowColor, 0.24 * alpha);
  r.rect(sx + u, sy + u, w - u * 2, h - u * 2, shadowColor, 0.24 * alpha);
  r.rect(sx, sy + cStep, w, h - cStep * 2, shadowColor, 0.24 * alpha);

  // 9-slice interior white fill (3 horizontal slices forming chamfered/cloud pixel corners)
  r.rect(x + cStep, y + u, w - cStep * 2, h - u * 2, fillColor, alpha);
  r.rect(x + u, y + cStep, w - u * 2, h - cStep * 2, fillColor, alpha);
  if (cornerStyle === 'thought') {
    r.rect(x + 2 * u, y + 2 * u, w - 4 * u, h - 4 * u, fillColor, alpha);
  }

  // Subtle pixel inner bevel along bottom & right interior
  r.rect(x + cStep, y + h - 2 * u, w - cStep * 2, u, trimColor, alpha);
  r.rect(x + w - 2 * u, y + cStep, u, h - cStep * 2, trimColor, alpha);

  // Outer 9-slice pixel border edges
  r.rect(x + cStep, y, w - cStep * 2, u, borderColor, alpha); // top
  r.rect(x + cStep, y + h - u, w - cStep * 2, u, borderColor, alpha); // bottom
  r.rect(x, y + cStep, u, h - cStep * 2, borderColor, alpha); // left
  r.rect(x + w - u, y + cStep, u, h - cStep * 2, borderColor, alpha); // right

  // Dynamic 9-slice pixel corners
  if (cornerStyle === 'thought') {
    // Cloud-stepped pixel corners (2 stairs per corner) + subtle dashed pale-teal inner trim
    const pts = [
      [x + 2 * u, y + u],
      [x + u, y + 2 * u],
      [x + w - 3 * u, y + u],
      [x + w - 2 * u, y + 2 * u],
      [x + 2 * u, y + h - 2 * u],
      [x + u, y + h - 3 * u],
      [x + w - 3 * u, y + h - 2 * u],
      [x + w - 2 * u, y + h - 3 * u],
    ];
    for (const [cx, cy] of pts) r.rect(cx, cy, u, u, borderColor, alpha);
    for (let dx = cStep + u; dx < w - cStep - 8; dx += 12) {
      r.rect(x + dx, y + 2 * u, 6, u, trimColor, 0.9 * alpha);
    }
  } else {
    // Crisp 1-step chamfered pixel corners
    r.rect(x + u, y + u, u, u, borderColor, alpha);
    r.rect(x + w - 2 * u, y + u, u, u, borderColor, alpha);
    r.rect(x + u, y + h - 2 * u, u, u, borderColor, alpha);
    r.rect(x + w - 2 * u, y + h - 2 * u, u, u, borderColor, alpha);
  }
}

function drawPixelSpeechTail(
  r,
  tail,
  { fillColor = BUBBLE_PALETTE.speechFill, borderColor = BUBBLE_PALETTE.speechBorder, alpha = 1, pixelSize = 2 } = {}
) {
  if (!r || !tail || alpha <= 0) return;
  const u = Math.max(1, Math.round(pixelSize));
  const hw = Math.max(u * 2, Math.round(tail.halfWidth ?? 8));

  if (tail.dir === 'down' || tail.dir === 'up') {
    const dirSign = tail.dir === 'down' ? 1 : -1;
    const len = Math.max(u * 3, Math.abs(Math.round(tail.tipY - tail.baseY)));
    const steps = Math.max(3, Math.floor(len / u));
    // Seamless white notch erasing the overlapping border segment
    r.rect(Math.round(tail.baseX - hw + u), Math.round(tail.baseY - (dirSign === 1 ? u : 0)), (hw - u) * 2, u, fillColor, alpha);
    for (let i = 0; i < steps; i++) {
      const t = i / Math.max(1, steps - 1);
      const half = Math.max(0, Math.round(hw * (1 - t)));
      const cx = Math.round(tail.baseX + (tail.tipX - tail.baseX) * t);
      const py = Math.round(tail.baseY + dirSign * i * u) - (dirSign === -1 ? u : 0);
      if (half > u) {
        r.rect(cx - half + u, py, (half - u) * 2, u, fillColor, alpha);
        r.rect(cx - half, py, u, u, borderColor, alpha);
        r.rect(cx + half - u, py, u, u, borderColor, alpha);
      } else {
        r.rect(cx - Math.max(u, half), py, Math.max(u * 2, half * 2), u, borderColor, alpha);
      }
    }
  } else if (tail.dir === 'right' || tail.dir === 'left') {
    const dirSign = tail.dir === 'right' ? 1 : -1;
    const len = Math.max(u * 3, Math.abs(Math.round(tail.tipX - tail.baseX)));
    const steps = Math.max(3, Math.floor(len / u));
    r.rect(Math.round(tail.baseX - (dirSign === 1 ? u : 0)), Math.round(tail.baseY - hw + u), u, (hw - u) * 2, fillColor, alpha);
    for (let i = 0; i < steps; i++) {
      const t = i / Math.max(1, steps - 1);
      const half = Math.max(0, Math.round(hw * (1 - t)));
      const cy = Math.round(tail.baseY + (tail.tipY - tail.baseY) * t);
      const px = Math.round(tail.baseX + dirSign * i * u) - (dirSign === -1 ? u : 0);
      if (half > u) {
        r.rect(px, cy - half + u, u, (half - u) * 2, fillColor, alpha);
        r.rect(px, cy - half, u, u, borderColor, alpha);
        r.rect(px, cy + half - u, u, u, borderColor, alpha);
      } else {
        r.rect(px, cy - Math.max(u, half), u, Math.max(u * 2, half * 2), borderColor, alpha);
      }
    }
  }
}

function drawPixelThoughtDots(r, dots, alpha = 1) {
  if (!r || !Array.isArray(dots) || !dots.length || alpha <= 0) return;
  for (const d of dots) {
    const x = Math.round(d.x);
    const y = Math.round(d.y);
    const rad = Math.max(2, Math.round(d.r));
    const u = 2;
    // Pixel-stepped thought dot (outer dark ink + crisp white interior)
    r.rect(x - rad, y - rad + u, rad * 2, Math.max(u, (rad - u) * 2), BUBBLE_PALETTE.thoughtBorder, alpha);
    r.rect(x - rad + u, y - rad, Math.max(u, (rad - u) * 2), rad * 2, BUBBLE_PALETTE.thoughtBorder, alpha);
    if (rad > u) {
      r.rect(x - rad + u, y - rad + u, (rad - u) * 2, (rad - u) * 2, BUBBLE_PALETTE.thoughtFill, alpha);
    }
  }
}

function drawBubbleInteriorContent(r, spec, { isThought = false } = {}) {
  const b = spec.rect;
  const alpha = spec.alpha ?? 1;
  const padX = spec.padX ?? 14;
  const headerH = spec.headerH ?? 24;
  const fontSize = spec.fontSize ?? 18;
  const lineHeight = spec.lineHeight ?? 24;
  const badgeFont = spec.badgeFontSize ?? 13;

  // Speaker name pill
  const label = spec.speakerLabel || '';
  const pillW = chipWidth(label, badgeFont, 16, 48, Math.max(64, b.w - padX * 2 - 48));
  const pillH = Math.max(20, headerH - 2);
  const pillRect = rr(Math.round(b.x + padX), Math.round(b.y + 8), pillW, pillH);
  fill(r, pillRect, isThought ? BUBBLE_PALETTE.thoughtBadgeBg : BUBBLE_PALETTE.speechBadgeBg, alpha);
  stroke(r, pillRect, isThought ? BUBBLE_PALETTE.thoughtBorder : BUBBLE_PALETTE.speechBorder, 1, alpha);
  f(r, label, pillRect.x + pillRect.w / 2, pillRect.y + Math.floor((pillH - badgeFont * 1.32) / 2), {
    size: badgeFont,
    color: isThought ? BUBBLE_PALETTE.thoughtBadgeText : BUBBLE_PALETTE.speechBadgeText,
    weight: 720,
    align: 'center',
    maxWidth: pillRect.w - 8,
    maxLines: 1,
    alpha,
  });

  const tagSize = badgeFont >= 14 ? 14 : Math.max(12, badgeFont - 1);
  if (isThought) {
    const tagX = pillRect.x + pillRect.w + 8;
    if (tagX + 42 < b.x + b.w - padX) {
      f(r, '思考', tagX, pillRect.y + Math.floor((pillH - tagSize * 1.25) / 2), {
        size: tagSize,
        color: '#2c6674',
        weight: 700,
        alpha,
      });
    }
  }

  // Right-side page indicator (for current multi-page beat) or replay tag
  if (spec.isCurrent && spec.pageCount > 1) {
    const pageStr = `${spec.pageIndex + 1}/${spec.pageCount}页`;
    f(r, pageStr, b.x + b.w - padX, pillRect.y + Math.floor((pillH - tagSize * 1.25) / 2), {
      size: tagSize,
      color: isThought ? '#245866' : '#6c5342',
      weight: 700,
      align: 'right',
      alpha,
    });
  } else if (spec.isCurrent && spec.isReplay) {
    f(r, '重看', b.x + b.w - padX, pillRect.y + Math.floor((pillH - tagSize * 1.25) / 2), {
      size: tagSize,
      color: '#346b5a',
      weight: 700,
      align: 'right',
      alpha,
    });
  }

  // Fixed-position pre-wrapped lines (NEVER re-wraps during typewriter reveal!)
  const textY0 = Math.round(pillRect.y + pillRect.h + (spec.headerGap ?? 6));
  const textColor = isThought ? BUBBLE_PALETTE.thoughtText : BUBBLE_PALETTE.speechText;
  const lines = Array.isArray(spec.visibleLines) ? spec.visibleLines : [];
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    if (!ln) continue;
    f(r, ln, Math.round(b.x + padX), textY0 + i * lineHeight, {
      size: fontSize,
      color: textColor,
      weight: spec.isCurrent ? 580 : 500,
      maxWidth: b.w - padX * 2 + 8,
      lineHeight,
      maxLines: 1,
      alpha,
    });
  }
}

/**
 * Explicit Interface 1: White-background Pixel 9-Slice Speech Bubble with stepped pixel pointed tail
 * (or tailless with speaker name when no unique scene character anchor exists).
 */
export function drawSpeechBubble(r, spec) {
  if (!r || !spec?.rect) return;
  const fillColor = spec.isHistory ? BUBBLE_PALETTE.speechHistFill : BUBBLE_PALETTE.speechFill;
  drawPixelNineSliceBox(r, spec.rect, {
    fillColor,
    trimColor: BUBBLE_PALETTE.speechTrim,
    borderColor: BUBBLE_PALETTE.speechBorder,
    alpha: spec.alpha ?? 1,
    cornerStyle: 'speech',
    pixelSize: 2,
  });
  if (spec.tail) {
    drawPixelSpeechTail(r, spec.tail, {
      fillColor,
      borderColor: BUBBLE_PALETTE.speechBorder,
      alpha: spec.alpha ?? 1,
      pixelSize: 2,
    });
  }
  drawBubbleInteriorContent(r, spec, { isThought: false });
}

/**
 * Explicit Interface 2: White-background Pixel 9-Slice Thought Bubble with cloud-stepped pixel corners
 * and descending pixel thought dot chain.
 */
export function drawThoughtBubble(r, spec) {
  if (!r || !spec?.rect) return;
  const fillColor = spec.isHistory ? BUBBLE_PALETTE.thoughtHistFill : BUBBLE_PALETTE.thoughtFill;
  drawPixelNineSliceBox(r, spec.rect, {
    fillColor,
    trimColor: BUBBLE_PALETTE.thoughtTrim,
    borderColor: BUBBLE_PALETTE.thoughtBorder,
    alpha: spec.alpha ?? 1,
    cornerStyle: 'thought',
    pixelSize: 2,
  });
  if (Array.isArray(spec.thoughtDots) && spec.thoughtDots.length) {
    drawPixelThoughtDots(r, spec.thoughtDots, spec.alpha ?? 1);
  }
  drawBubbleInteriorContent(r, spec, { isThought: true });
}

// ============================================================================
// Unified-Coordinate Multi-Bubble Layout & Collision Avoidance Solver
// ============================================================================

function computeLogicalProjector(sceneBounds, r) {
  const narrow = isNarrowViewport(sceneBounds);
  if (!narrow) {
    return {
      isProjected: false,
      point: (lx, ly) => ({ x: lx, y: ly }),
      rect: rc => (rc ? rr(rc.x, rc.y, rc.w, rc.h) : null),
    };
  }
  if (typeof r?.logicalToViewportCss === 'function') {
    return {
      isProjected: true,
      point: (lx, ly) => r.logicalToViewportCss(lx, ly),
      rect: rc => projectRectWithRenderer(rc, r),
    };
  }
  const scale = Math.min(sceneBounds.w / 1440, sceneBounds.h / 810);
  const vw = Math.round(scale * 1440);
  const vh = Math.round(scale * 810);
  const ox = Math.floor((sceneBounds.w - vw) / 2) + sceneBounds.x;
  const oy = Math.floor((sceneBounds.h - vh) / 2) + sceneBounds.y;
  const point = (lx, ly) => ({ x: ox + (lx / 1440) * vw, y: oy + (ly / 810) * vh });
  return {
    isProjected: true,
    point,
    rect: rc => {
      if (!rc) return null;
      const p1 = point(rc.x, rc.y);
      const p2 = point(rc.x + rc.w, rc.y + rc.h);
      const x = Math.floor(Math.min(p1.x, p2.x));
      const y = Math.floor(Math.min(p1.y, p2.y));
      return rr(x, y, Math.max(1, Math.ceil(Math.max(p1.x, p2.x)) - x), Math.max(1, Math.ceil(Math.max(p1.y, p2.y)) - y));
    },
  };
}

function measurePreLaidBubbleSize(
  lines,
  speakerLabel,
  { fontSize, lineHeight, badgeFontSize, padX, headerH, headerGap, padBottom, minW, maxW, extraHeaderRight = 0, measure = null }
) {
  let maxLineW = 0;
  for (const ln of lines) {
    maxLineW = Math.max(maxLineW, measureBubbleTextWidth(ln, fontSize, 580, measure));
  }
  const headerMinW = chipWidth(speakerLabel, badgeFontSize, 22, 64, maxW) + extraHeaderRight + 16;
  const rawW = Math.ceil(Math.max(maxLineW + padX * 2 + 12, headerMinW + padX * 2));
  const w = clamp(rawW, Math.min(minW, maxW), maxW);
  const h = Math.round(8 + headerH + headerGap + Math.max(1, lines.length) * lineHeight + padBottom);
  return { w, h };
}

const ANIM_SAMPLES = Object.freeze([0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1]);

function scoreCandidateRect(
  rect,
  stage,
  hardObstacles,
  placedRects,
  { extraFootprint = null, preferPt = null, wantsTail = false, hasTail = false, softObstacles = [], softWeight = 500 } = {}
) {
  const fullBox = extraFootprint ? unionRects([rect, extraFootprint]) : rect;
  const inStage = inside(rect, stage) && (!extraFootprint || inside(extraFootprint, stage));
  let obstacleArea = 0;
  for (const ob of hardObstacles) {
    obstacleArea += rectOverlapArea(rect, ob);
    if (extraFootprint) obstacleArea += rectOverlapArea(extraFootprint, ob);
  }
  let siblingArea = 0;
  for (const sib of placedRects) {
    siblingArea += rectOverlapArea(rect, sib);
    if (extraFootprint) siblingArea += rectOverlapArea(extraFootprint, sib);
  }
  let softArea = 0;
  for (const sob of softObstacles) {
    softArea += rectOverlapArea(rect, sob);
    if (extraFootprint) softArea += rectOverlapArea(extraFootprint, sob);
  }
  let distScore = 0;
  if (preferPt) {
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;
    distScore = Math.hypot(cx - preferPt.x, cy - preferPt.y);
  }
  const tailClean = !wantsTail || hasTail;
  // Mandatory visible tail for anchored speakers/portraits strictly outweighs any soft portrait penalty
  const missingTailPenalty = wantsTail && !hasTail ? 5e7 : 0;
  const hardClean = inStage && obstacleArea === 0 && siblingArea === 0 && tailClean;
  return {
    clean: hardClean && softArea === 0,
    hardClean,
    tailClean,
    inStage,
    obstacleArea,
    siblingArea,
    softArea,
    penalty:
      (inStage ? 0 : 1e8) +
      missingTailPenalty +
      siblingArea * 4000 +
      obstacleArea * 2000 +
      softArea * softWeight +
      distScore * 0.01,
    fullBox,
  };
}

function generateFreeSpaceCandidates(w, h, stage, obstacles, { gap = 6, buildTail = null, buildDots = null, preferPt = null, wantsTail = false } = {}) {
  const maxX = Math.max(stage.x, stage.x + stage.w - w);
  const maxY = Math.max(stage.y, stage.y + stage.h - h);
  const xs = new Set([stage.x, maxX, Math.round(stage.x + (maxX - stage.x) * 0.5)]);
  const ys = new Set([stage.y, maxY, Math.round(stage.y + (maxY - stage.y) * 0.5)]);
  for (const f of [0.16, 0.34, 0.66, 0.84]) {
    xs.add(Math.round(stage.x + (maxX - stage.x) * f));
    ys.add(Math.round(stage.y + (maxY - stage.y) * f));
  }
  for (const ob of obstacles) {
    if (!ob) continue;
    xs.add(Math.round(clamp(ob.x - w - gap, stage.x, maxX)));
    xs.add(Math.round(clamp(ob.x + ob.w + gap, stage.x, maxX)));
    xs.add(Math.round(clamp(ob.x, stage.x, maxX)));
    xs.add(Math.round(clamp(ob.x + ob.w - w, stage.x, maxX)));
    ys.add(Math.round(clamp(ob.y - h - gap, stage.y, maxY)));
    ys.add(Math.round(clamp(ob.y + ob.h + gap, stage.y, maxY)));
    ys.add(Math.round(clamp(ob.y, stage.y, maxY)));
  }
  const cands = [];
  for (const y of ys) {
    for (const x of xs) {
      cands.push({
        rect: rr(x, y, w, h),
        preferPt,
        wantsTail,
        ...(buildTail ? { buildTail } : {}),
        ...(buildDots ? { buildDots } : {}),
      });
    }
  }
  return cands;
}

function buildCleanTailForTarget(rc, dirs, targetPtForDir, stage, obstacles, { maxLen = 18 } = {}) {
  for (const dir of dirs) {
    const pt = typeof targetPtForDir === 'function' ? targetPtForDir(dir, rc) : targetPtForDir;
    if (!pt) continue;
    const t = buildTailForDirection(dir, rc, pt, stage, { maxLen });
    if (!t) continue;
    const tb = tailBounds(t);
    if (!tb || !inside(tb, stage)) continue;
    const hitsObs = obstacles.some(ob => rectsOverlap(tb, ob));
    if (!hitsObs) return t;
  }
  return null;
}

function pickBestCandidate(candidates, stage, hardObstacles, placedRects, { softObstacles = [] } = {}) {
  let best = null;
  const seen = new Set();
  for (const cand of candidates) {
    if (!cand?.rect) continue;
    const clampedRect = rr(
      Math.round(clamp(cand.rect.x, stage.x, Math.max(stage.x, stage.x + stage.w - cand.rect.w))),
      Math.round(clamp(cand.rect.y, stage.y, Math.max(stage.y, stage.y + stage.h - cand.rect.h))),
      Math.round(Math.min(cand.rect.w, stage.w)),
      Math.round(Math.min(cand.rect.h, stage.h))
    );
    const key = `${clampedRect.x},${clampedRect.y},${clampedRect.w},${clampedRect.h},${cand.wantsTail ? 1 : 0}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const tail = cand.buildTail ? cand.buildTail(clampedRect) : null;
    const thoughtDots = cand.buildDots ? cand.buildDots(clampedRect) : [];
    const extraFootprint = tail ? tailBounds(tail) : thoughtDots.length ? dotsBounds(thoughtDots) : null;
    const scored = scoreCandidateRect(clampedRect, stage, hardObstacles, placedRects, {
      extraFootprint,
      preferPt: cand.preferPt ?? null,
      wantsTail: !!cand.wantsTail,
      hasTail: Boolean(tail || thoughtDots.length),
      softObstacles,
    });
    const entry = {
      ...cand,
      rect: clampedRect,
      tail,
      thoughtDots,
      extraFootprint,
      ...scored,
    };
    if (!best || entry.penalty < best.penalty) {
      best = entry;
    }
  }
  return best;
}

// Both kinds of link must point along a clear path to the same scene anchor.
function anchoredLink(mode, buildTail) {
  if (mode !== 'thought') return {buildTail};
  return {buildDots:rect => {
    const path = buildTail(rect);
    if (!path) return [];
    const dx = path.tipX-path.baseX, dy = path.tipY-path.baseY;
    if (Math.max(Math.abs(dx),Math.abs(dy)) < 23) return [];
    return [5,3,2].map((r,i) => {
      const t = [0.24,0.62,0.91][i];
      return {x:Math.round(path.baseX+dx*t),y:Math.round(path.baseY+dy*t),r};
    });
  }};
}

function buildCurrentBubbleCandidates(item, stage, ctx) {
  const { w, h, placementKind, beatAnchor } = item;
  const { leftHeadRect, rightPortraitRect, rightFaceRect, narrow, hardObstacles = [] } = ctx;
  const tailGap = narrow ? 12 : 16;
  const cands = [];

  if (placementKind === 'protagonist-above') {
    const headTop = leftHeadRect ? leftHeadRect.y : stage.y + 80;
    const headCenterX = leftHeadRect ? Math.round(leftHeadRect.x + leftHeadRect.w * 0.56) : stage.x + 120;
    const headRight = ctx.leftPortraitVisibleRect
      ? ctx.leftPortraitVisibleRect.x + ctx.leftPortraitVisibleRect.w
      : leftHeadRect
      ? leftHeadRect.x + leftHeadRect.w
      : stage.x + 200;
    const targetPt = { x: headCenterX, y: headTop - 2 };
    const leftSidePt = { x: headRight + 2, y: Math.round(headTop + (leftHeadRect?.h ?? 40) * 0.45) };
    const mkLink = () =>
      item.mode === 'thought'
        ? {
            wantsTail: true,
            buildDots: rc => buildThoughtDotChain(rc, targetPt, stage, { narrow }),
          }
        : {
            wantsTail: true,
            buildTail: rc => {
              const dirs = rc.y + rc.h <= headTop - 4 ? ['down', 'left'] : rc.x >= headRight + 4 ? ['left', 'down'] : ['down', 'left'];
              return buildCleanTailForTarget(
                rc,
                dirs,
                dir => (dir === 'left' ? leftSidePt : targetPt),
                stage,
                hardObstacles,
                { maxLen: narrow ? 16 : 22 }
              );
            },
          };

    const preferPt = { x: headRight + Math.round(w * 0.4), y: stage.y + Math.round(h * 0.5) };
    const aboveY = headTop - tailGap - h;
    const tightAboveY = headTop - 10 - h;
    if (aboveY >= stage.y || tightAboveY >= stage.y) {
      const chosenY = aboveY >= stage.y ? aboveY : tightAboveY;
      cands.push({
        rect: rr(clamp(headCenterX - Math.round(w * 0.35), stage.x, stage.x + stage.w - w), chosenY, w, h),
        preferPt: { x: headCenterX, y: chosenY + h / 2 },
        ...mkLink(),
      });
    }
    const upperX = clamp(headRight + (narrow ? 10 : 20), stage.x, stage.x + stage.w - w);
    cands.push({
      rect: rr(upperX, stage.y + (narrow ? 4 : 18), w, h),
      preferPt,
      ...mkLink(),
    });
    const clearLeft = Math.min(stage.x + stage.w - w, headRight + (narrow ? 8 : 16));
    const clearSpan = Math.max(0, stage.x + stage.w - w - clearLeft);
    for (const frac of [0.15, 0.5, 0.9]) {
      const cx = Math.round(clearLeft + clearSpan * frac);
      cands.push({
        rect: rr(cx, stage.y + (narrow ? 4 : 16), w, h),
        preferPt,
        ...mkLink(),
      });
    }
    cands.push(
      ...generateFreeSpaceCandidates(w, h, stage, hardObstacles, {
        gap: narrow ? 6 : 10,
        preferPt,
        ...mkLink(),
      })
    );
    return cands;
  }

  if (placementKind === 'right-portrait-below' && rightPortraitRect) {
    const faceBottom = rightFaceRect ? rightFaceRect.y + rightFaceRect.h : rightPortraitRect.y + Math.round(rightPortraitRect.h * 0.34);
    const portraitLeft = rightPortraitRect.x;
    const targetPt = {
      x: Math.round(rightPortraitRect.x + rightPortraitRect.w * 0.36),
      y: Math.round(faceBottom + (narrow ? 4 : 10)),
    };
    const rightLink = anchoredLink(item.mode,rc => {
      const dirs = [];
      if (rc.y >= faceBottom + 4) dirs.push('up');
      if (rc.x + rc.w <= portraitLeft - 4) dirs.push('right');
      if (!dirs.includes('up')) dirs.push('up');
      if (!dirs.includes('right')) dirs.push('right');
      return buildCleanTailForTarget(
        rc,
        dirs,
        (dir, box) => {
          if (dir === 'right') {
            return {
              x: portraitLeft - 2,
              y: Math.round(clamp(targetPt.y, box.y + 12, box.y + box.h - 12)),
            };
          }
          return {
            x: Math.round(clamp(rightPortraitRect.x + rightPortraitRect.w * 0.45, box.x + 14, box.x + box.w - 14)),
            y: Math.round(faceBottom + 2),
          };
        },
        stage,
        hardObstacles,
        { maxLen: item.mode === 'thought' ? 34 : narrow ? 16 : 22 }
      );
    });

    // Prefer lower stage BELOW right portrait's face line (compact comic bubble, never giant chat box)
    const lowY = clamp(stage.y + stage.h - h - (narrow ? 4 : 12), Math.max(stage.y, faceBottom + 8), stage.y + stage.h - h);
    const minRightSideX = ctx.leftPortraitVisibleRect
      ? Math.min(stage.x + stage.w - w, ctx.leftPortraitVisibleRect.x + ctx.leftPortraitVisibleRect.w + (narrow ? 8 : 14))
      : stage.x;
    const belowRightX = clamp(stage.x + stage.w - w - (narrow ? 4 : 10), minRightSideX, stage.x + stage.w - w);
    const nearRightX = clamp(portraitLeft - w - (narrow ? 10 : 18), minRightSideX, stage.x + stage.w - w);
    const preferLowRight = { x: Math.round(rightPortraitRect.x - w * 0.25), y: lowY + h / 2 };

    if (narrow || portraitLeft - w - 18 < minRightSideX) {
      cands.push({ rect: rr(belowRightX, lowY, w, h), preferPt: preferLowRight, wantsTail: true, ...rightLink });
      cands.push({ rect: rr(nearRightX, lowY, w, h), preferPt: preferLowRight, wantsTail: true, ...rightLink });
    } else {
      cands.push({ rect: rr(nearRightX, lowY, w, h), preferPt: preferLowRight, wantsTail: true, ...rightLink });
      cands.push({ rect: rr(belowRightX, lowY, w, h), preferPt: preferLowRight, wantsTail: true, ...rightLink });
    }
    for (const frac of [0.5, 0.35, 0.7]) {
      const cx = Math.round(stage.x + (stage.w - w) * frac);
      cands.push({ rect: rr(cx, lowY, w, h), preferPt: preferLowRight, wantsTail: true, ...rightLink });
    }
    // Full obstacle-aligned & 2D free-space sweep across bubbleStage (clears mid-stage NPCs like clerk & leaves room for tail!)
    cands.push(
      ...generateFreeSpaceCandidates(
        w,
        h,
        stage,
        [...hardObstacles, rightPortraitRect, ...(ctx.leftPortraitVisibleRect ? [ctx.leftPortraitVisibleRect] : [])],
        {
          gap: narrow ? 12 : 16,
          preferPt: preferLowRight,
          wantsTail: true,
          ...rightLink,
        }
      )
    );
    return cands;
  }

  if (placementKind === 'npc-anchored' && beatAnchor) {
    const prot = beatAnchor.protectedBounds ?? beatAnchor.rect;
    const guard = inflateRect(prot, narrow ? 4 : 6);
    const spPtTop = { x: beatAnchor.anchorX, y: beatAnchor.top - 2 };
    const spPtBot = { x: beatAnchor.anchorX, y: beatAnchor.bottom + 2 };
    const spPtLeft = { x: beatAnchor.left - 2, y: beatAnchor.centerY };
    const spPtRight = { x: beatAnchor.right + 2, y: beatAnchor.centerY };
    const npcLink = anchoredLink(item.mode,rc => {
      const dirs = [];
      if (beatAnchor.top > rc.y + rc.h + 4) dirs.push('down');
      if (beatAnchor.bottom < rc.y - 4) dirs.push('up');
      if (beatAnchor.left > rc.x + rc.w + 4) dirs.push('right');
      if (beatAnchor.right < rc.x - 4) dirs.push('left');
      return buildCleanTailForTarget(
        rc,
        dirs,
        dir => (dir === 'down' ? spPtTop : dir === 'up' ? spPtBot : dir === 'right' ? spPtLeft : spPtRight),
        stage,
        hardObstacles,
        { maxLen: item.mode === 'thought' ? 34 : narrow ? 16 : 20 }
      );
    });

    const aboveY = guard.y - tailGap - h;
    if (aboveY >= stage.y) {
      const bx = clamp(Math.round(beatAnchor.anchorX - w / 2), stage.x, stage.x + stage.w - w);
      cands.push({ rect: rr(bx, aboveY, w, h), preferPt: spPtTop, wantsTail: true, ...npcLink });
      for (const shift of [-90, 90, -170, 170]) {
        const sx = clamp(bx + shift, stage.x, stage.x + stage.w - w);
        cands.push({ rect: rr(sx, aboveY, w, h), preferPt: spPtTop, wantsTail: true, ...npcLink });
      }
    }
    const leftX = guard.x - tailGap - w;
    if (leftX >= stage.x) {
      const by = clamp(Math.round(beatAnchor.centerY - h / 2), stage.y, stage.y + stage.h - h);
      cands.push({ rect: rr(leftX, by, w, h), preferPt: spPtLeft, wantsTail: true, ...npcLink });
      cands.push({ rect: rr(leftX, stage.y + 6, w, h), preferPt: spPtLeft, wantsTail: true, ...npcLink });
    }
    const rightX = guard.x + guard.w + tailGap;
    if (rightX + w <= stage.x + stage.w) {
      const by = clamp(Math.round(beatAnchor.centerY - h / 2), stage.y, stage.y + stage.h - h);
      cands.push({ rect: rr(rightX, by, w, h), preferPt: spPtRight, wantsTail: true, ...npcLink });
      cands.push({ rect: rr(rightX, stage.y + 6, w, h), preferPt: spPtRight, wantsTail: true, ...npcLink });
    }
    const belowY = guard.y + guard.h + tailGap;
    if (belowY + h <= stage.y + stage.h) {
      const bx = clamp(Math.round(beatAnchor.anchorX - w / 2), stage.x, stage.x + stage.w - w);
      cands.push({ rect: rr(bx, belowY, w, h), preferPt: spPtBot, wantsTail: true, ...npcLink });
    }
    cands.push(
      ...generateFreeSpaceCandidates(w, h, stage, [...hardObstacles, ...(ctx.leftPortraitVisibleRect ? [ctx.leftPortraitVisibleRect] : [])], {
        gap: narrow ? 12 : 16,
        preferPt: spPtTop,
        wantsTail: true,
        ...npcLink,
      })
    );
    return cands;
  }

  // Unanchored speaker: strictly TAILLESS with speaker name!
  const centerPrefer = { x: stage.x + stage.w * 0.56, y: stage.y + stage.h * 0.32 };
  cands.push(
    ...generateFreeSpaceCandidates(w, h, stage, hardObstacles, {
      gap: narrow ? 6 : 10,
      preferPt: centerPrefer,
      wantsTail: false,
    })
  );
  return cands;
}

function buildHistoryBubbleCandidates(item, currentPlacedRect, prevHistPlacedRect, stage, ctx) {
  const { w, h, beatAnchor, placementKind } = item;
  const { leftHeadRect, narrow, hardObstacles = [], prevFromRect = null, driftPx = narrow ? 14 : 24 } = ctx;
  const gap = narrow ? 8 : 12;
  const refRect = prevHistPlacedRect ?? currentPlacedRect;
  const cands = [];

  const anchorCenterX =
    placementKind === 'protagonist-above'
      ? (leftHeadRect ? leftHeadRect.x + leftHeadRect.w + Math.round(w * 0.45) : stage.x + Math.round(w * 0.5))
      : beatAnchor
      ? beatAnchor.anchorX
      : refRect.x + Math.round(refRect.w / 2);

  // If this message already existed on the previous frame, strongly prefer gentle upward drift
  // from its OWN previous position (zero teleport, zero tunneling across obstacles!)
  const preferUp = prevFromRect
    ? { x: prevFromRect.x + w / 2, y: Math.max(stage.y, prevFromRect.y - driftPx) + h / 2 }
    : { x: anchorCenterX, y: Math.max(stage.y, currentPlacedRect.y - h - gap) };

  if (prevFromRect) {
    const px = clamp(prevFromRect.x, stage.x, stage.x + stage.w - w);
    const py = clamp(prevFromRect.y, stage.y, stage.y + stage.h - h);
    const localDys = [
      -driftPx,
      -Math.round(driftPx * 0.6),
      -Math.max(4, Math.round(driftPx * 0.35)),
      0,
      -Math.round(driftPx * 1.8),
      -Math.round(h + gap),
    ];
    for (const dy of localDys) {
      const cy = clamp(py + dy, stage.y, stage.y + stage.h - h);
      cands.push({ rect: rr(px, cy, w, h), preferPt: preferUp, isLocalPrev: true });
      for (const dx of [-24, 24, -60, 60, -120, 120]) {
        const cx = clamp(px + dx, stage.x, stage.x + stage.w - w);
        cands.push({ rect: rr(cx, cy, w, h), preferPt: preferUp, isLocalPrev: true });
      }
    }
  }

  // 1. Directly stacked upward above reference bubble (natural upward-drift history column)
  const stackY = refRect.y - gap - h;
  if (stackY >= stage.y) {
    const stackX = clamp(Math.round(anchorCenterX - w / 2), stage.x, stage.x + stage.w - w);
    cands.push({ rect: rr(stackX, stackY, w, h), preferPt: preferUp });
    const sameColX = clamp(refRect.x, stage.x, stage.x + stage.w - w);
    cands.push({ rect: rr(sameColX, stackY, w, h), preferPt: preferUp });
  }

  // 2. Upper-stage lane + obstacle-aligned free-space scan
  const preferredTopY = Math.max(stage.y + 2, Math.min(stackY >= stage.y ? stackY : stage.y + 4, currentPlacedRect.y - h - gap));
  const yCandidates = [
    preferredTopY,
    stage.y + 4,
    clamp(stage.y + h + gap + 6, stage.y, stage.y + stage.h - h),
    clamp(refRect.y - Math.round(h * 0.5), stage.y, stage.y + stage.h - h),
  ];
  const xCandidates = [
    clamp(Math.round(anchorCenterX - w / 2), stage.x, stage.x + stage.w - w),
    clamp(refRect.x, stage.x, stage.x + stage.w - w),
    clamp(refRect.x - w - gap, stage.x, stage.x + stage.w - w),
    clamp(refRect.x + refRect.w + gap, stage.x, stage.x + stage.w - w),
    stage.x + 6,
    Math.max(stage.x, stage.x + stage.w - w - 6),
    Math.round(stage.x + (stage.w - w) * 0.5),
  ];
  for (const cy of yCandidates) {
    for (const cx of xCandidates) {
      cands.push({ rect: rr(cx, cy, w, h), preferPt: preferUp });
    }
  }
  cands.push(
    ...generateFreeSpaceCandidates(w, h, stage, [...hardObstacles, currentPlacedRect, ...(prevHistPlacedRect ? [prevHistPlacedRect] : [])], {
      gap: narrow ? 6 : 10,
      preferPt: preferUp,
      wantsTail: false,
    })
  );
  return cands;
}

function computeSceneStageGeometry(
  sceneBounds,
  {
    worldHotspots = [],
    renderedObjects = null,
    anchor = null,
    rightPortraitInfo = null,
    hasFeedback = false,
    feedback = [],
    r = null,
  } = {}
) {
  const narrow = isNarrowViewport(sceneBounds);
  const portrait = sceneBounds.w < sceneBounds.h;
  const proj = computeLogicalProjector(sceneBounds, r);

  const pad = narrow ? 8 : SCENE_EDGE_MARGIN;
  const fullSafe = rr(sceneBounds.x + pad, sceneBounds.y + pad, sceneBounds.w - pad * 2, sceneBounds.h - pad * 2);
  const rightRailX = Math.round(proj.point(HUD_RIGHT_RAIL_X, 0).x);
  const leftFrameX = Math.round(proj.point(0, 0).x);
  const stageLeftLimit = portrait
    ? fullSafe.x
    : Math.max(fullSafe.x, leftFrameX + (narrow ? 4 : 8));
  const stageRightLimit = portrait
    ? fullSafe.x + fullSafe.w
    : Math.min(fullSafe.x + fullSafe.w, Math.max(stageLeftLimit + 260, rightRailX - (narrow ? 6 : 10)));
  const stageSafe = rr(stageLeftLimit, fullSafe.y, Math.max(220, stageRightLimit - stageLeftLimit), fullSafe.h);

  const leftPortraitRect = proj.rect(HUD_LEFT_PORTRAIT);
  const leftPortraitVisibleRect = intersectRect(leftPortraitRect, sceneBounds);
  const leftHeadRect = leftPortraitRect
    ? rr(
        Math.round(leftPortraitRect.x + leftPortraitRect.w * 0.24),
        Math.round(leftPortraitRect.y + leftPortraitRect.h * 0.01),
        Math.round(leftPortraitRect.w * 0.64),
        Math.round(leftPortraitRect.h * 0.25)
      )
    : null;

  const showRightPortrait = Boolean(
    rightPortraitInfo && (rightPortraitInfo.status === 'loaded' || rightPortraitInfo.status === 'loading')
  );
  const rightPortraitRect =
    showRightPortrait && leftPortraitRect
      ? computeAlignedRightPortraitRect(leftPortraitRect, rightPortraitInfo.asset, rightRailX, {
          padRight: narrow ? 6 : 10,
        })
      : null;
  const rightPortraitVisibleRect = intersectRect(rightPortraitRect, sceneBounds);
  const rightFaceRect = rightPortraitRect
    ? rr(
        Math.round(rightPortraitRect.x + rightPortraitRect.w * 0.14),
        Math.round(rightPortraitRect.y + rightPortraitRect.h * 0.02),
        Math.round(rightPortraitRect.w * 0.72),
        Math.round(rightPortraitRect.h * 0.34)
      )
    : null;

  const ctrlH = narrow ? NARROW_MIN_HIT_SIZE : 36;
  const ctrlBtnGap = narrow ? 6 : 8;
  const replayW = narrow ? 64 : 74;
  const skipW = narrow ? 64 : 74;
  const advW = narrow ? 120 : 124;
  const revealW = narrow ? 78 : 94;
  const minCtrlBarW = replayW + skipW + revealW + advW + ctrlBtnGap * 3 + (narrow ? 12 : 120);
  const preferredCtrlLeft = leftPortraitVisibleRect
    ? leftPortraitVisibleRect.x + leftPortraitVisibleRect.w + (narrow ? 6 : 14)
    : stageSafe.x;
  const ctrlBarX = stageSafe.x + stageSafe.w - preferredCtrlLeft >= minCtrlBarW ? preferredCtrlLeft : stageSafe.x;
  const ctrlBarW = Math.max(replayW + skipW + revealW + advW + ctrlBtnGap * 3 + 8, stageSafe.x + stageSafe.w - ctrlBarX);
  const ctrlBarY = stageSafe.y + stageSafe.h - ctrlH;
  const controlsRect = rr(ctrlBarX, ctrlBarY, ctrlBarW, ctrlH);
  const advRect = rr(controlsRect.x + controlsRect.w - advW, ctrlBarY, advW, ctrlH);
  const revealRect = rr(advRect.x - ctrlBtnGap - revealW, ctrlBarY, revealW, ctrlH);
  const skipRect = rr(revealRect.x - ctrlBtnGap - skipW, ctrlBarY, skipW, ctrlH);
  const replayRect = rr(skipRect.x - ctrlBtnGap - replayW, ctrlBarY, replayW, ctrlH);

  const stageAnchors = Array.isArray(renderedObjects) ? renderedObjects : worldHotspots ?? [];
  const sceneObstacles = [];
  const renderedCharacters = [];
  for (const h of stageAnchors) {
    if (!h || h.rendered === false || h.mode === 'hidden' || isExitHotspot(h)) continue;
    const body = proj.rect(
      rr(Math.floor(h.x), Math.floor(h.y), Math.max(1, Math.ceil(h.x + h.w) - Math.floor(h.x)), Math.max(1, Math.ceil(h.y + h.h) - Math.floor(h.y)))
    );
    const chip = h.chip
      ? proj.rect(
          rr(
            Math.floor(h.chip.x),
            Math.floor(h.chip.y),
            Math.max(1, Math.ceil(h.chip.x + h.chip.w) - Math.floor(h.chip.x)),
            Math.max(1, Math.ceil(h.chip.y + h.chip.h) - Math.floor(h.chip.y))
          )
        )
      : null;
    if (isCharacterHotspot(h)) {
      if (body) sceneObstacles.push(body);
      if (chip) sceneObstacles.push(chip);
      renderedCharacters.push({
        id: h.id,
        label: h.label ?? '',
        bodyRect: body,
        chipRect: chip,
        rect: unionRects([body, chip]) ?? body,
      });
    }
  }
  if (Array.isArray(anchor?.protectedRects) && anchor.protectedRects.length) {
    for (const pr of anchor.protectedRects) {
      if (pr?.rect) sceneObstacles.push(pr.rect);
    }
  } else if (anchor?.protectedBounds) {
    sceneObstacles.push(anchor.protectedBounds);
  }
  sceneObstacles.push(proj.rect(rr(16, 17, 300, 72)));
  if (leftHeadRect) sceneObstacles.push(leftHeadRect);
  if (rightFaceRect) sceneObstacles.push(rightFaceRect);

  let feedbackRect = null;
  const headerBottom = Math.max(stageSafe.y, proj.point(0, 80).y);
  let bubbleTopLimit = headerBottom;
  let bubbleBottomLimit = controlsRect.y - (narrow ? 6 : 10);
  if (hasFeedback) {
    const fbText = (feedback ?? []).join(' ｜ ');
    const fbW = ctrlBarW;
    const fbFont = narrow ? 14 : 13;
    const fbLines = estimateWrappedLines(fbText, fbFont, Math.max(140, fbW - 108));
    const fbH = narrow ? (fbLines > 1 ? 52 : 40) : 34;
    const botCand = rr(ctrlBarX, Math.max(stageSafe.y, controlsRect.y - 6 - fbH), fbW, fbH);
    const topCand = rr(ctrlBarX, headerBottom, fbW, fbH);
    const botOverlap = sceneObstacles.reduce((acc, ob) => acc + rectOverlapArea(botCand, ob), 0);
    const topOverlap = sceneObstacles.reduce((acc, ob) => acc + rectOverlapArea(topCand, ob), 0);
    if (botOverlap === 0 || botOverlap <= topOverlap) {
      feedbackRect = botCand;
      bubbleBottomLimit = feedbackRect.y - (narrow ? 6 : 10);
    } else {
      feedbackRect = topCand;
      bubbleTopLimit = feedbackRect.y + feedbackRect.h + (narrow ? 6 : 10);
    }
  }

  const bubbleStage = rr(stageSafe.x, bubbleTopLimit, stageSafe.w, Math.max(84, bubbleBottomLimit - bubbleTopLimit));

  // Primary obstacles include full leftPortraitVisibleRect so bubbles stay clear of protagonist coat/body;
  // hardObstacles are non-negotiable (characters, chips, protected props, portrait faces, HUD).
  const hardObstacles = [
    ...sceneObstacles,
    controlsRect,
    ...(feedbackRect ? [feedbackRect] : []),
  ];
  const softPortraitObstacles = leftPortraitVisibleRect ? [leftPortraitVisibleRect] : [];

  return {
    narrow,
    portrait,
    proj,
    stageSafe,
    fullSafe,
    leftFrameX,
    rightRailX,
    leftPortraitRect,
    leftPortraitVisibleRect,
    leftHeadRect,
    rightPortraitRect,
    rightPortraitVisibleRect,
    rightFaceRect,
    controlsRect,
    controls: { reveal: revealRect, advance: advRect, skip: skipRect, replay: replayRect },
    feedbackRect,
    bubbleStage,
    stageAnchors,
    sceneObstacles,
    hardObstacles,
    softPortraitObstacles,
    renderedCharacters,
  };
}

function resolveAdaptiveCurrentPagination(
  sceneBounds,
  beat,
  {
    presentationStyle = 'overhead-speech',
    activeRightPortrait = null,
    actionId = null,
    worldHotspots = [],
    anchor = null,
    r = null,
    hasFeedback = false,
    feedback = [],
    isReplay = false,
    prevBubbleStates = null,
    historyIndices = [],
    reducedMotion = false,
    measure = null,
  } = {}
) {
  const defaultPag = getScenePaginationOptions(sceneBounds, r);
  const defaultMaxLinesPerPage = defaultPag.maxLinesPerPage ?? 3;
  if (!beat?.text) return { pagOpts: defaultPag, narrowed: false };
  const measureFn = measure ?? (typeof r?.measure === 'function' ? r.measure : null);
  const geom = computeSceneStageGeometry(sceneBounds, {
    worldHotspots,
    anchor,
    rightPortraitInfo: activeRightPortrait,
    hasFeedback,
    feedback,
    r,
  });
  const { narrow, stageSafe, bubbleStage, hardObstacles, softPortraitObstacles, leftHeadRect, leftPortraitVisibleRect, rightPortraitRect, rightFaceRect, proj } = geom;

  let placementKind = 'unanchored';
  let beatAnchor = null;
  if (usesPlayerPosition(beat)) {
    placementKind = 'protagonist-above';
  } else if (activeRightPortrait && activeRightPortrait.status === 'loaded' && activeRightPortrait.speakerId === beat.speakerId && rightPortraitRect) {
    placementKind = 'right-portrait-below';
  } else if (anchor) {
    placementKind = 'npc-anchored';
    beatAnchor = anchor;
  } else {
    const rawAnc = findSpeakerAnchor(worldHotspots, beat, actionId);
    if (rawAnc) {
      beatAnchor = proj.isProjected ? projectSpeakerAnchorToViewport(rawAnc, { logicalToViewportCss: proj.point }) : rawAnc;
      placementKind = 'npc-anchored';
    }
  }
  const extraObstacles =
    Array.isArray(beatAnchor?.protectedRects) && beatAnchor.protectedRects.length
      ? [...hardObstacles, ...beatAnchor.protectedRects.map(pr => pr?.rect).filter(Boolean)]
      : beatAnchor?.protectedBounds
      ? [...hardObstacles, beatAnchor.protectedBounds]
      : hardObstacles;

  // Account for ALL retained history bubbles' t=0 start rects when evaluating current bubble fit
  const latestStartRects = [];
  if (!reducedMotion && prevBubbleStates && Array.isArray(historyIndices) && historyIndices.length > 0) {
    for (const hi of historyIndices) {
      const prevRec = prevBubbleStates[hi];
      if (prevRec?.rect) latestStartRects.push(prevRec.rect);
    }
  }

  const defaultBubbleMaxW = narrow
    ? clamp(Math.floor(stageSafe.w * 0.64), 220, 360)
    : clamp(Math.floor(stageSafe.w * 0.43), 300, 448);
  const bubbleMinW = narrow ? 148 : 188;
  const padX = narrow ? 12 : 14;
  const headerH = 24;
  const headerGap = narrow ? 4 : 6;
  const padBottom = narrow ? 10 : 12;
  const badgeFontSize = narrow ? 14 : 13;

  const testConfig = (widthLimit, maxLinesPerPage) => {
    const innerMaxW = Math.max(108, widthLimit - padX * 2 - 12);
    const candidatePag = {
      ...defaultPag,
      maxWidth: innerMaxW,
      maxLinesPerPage,
      bubbleMaxW: widthLimit,
    };
    const pag = paginateBubbleText(beat.text, candidatePag);
    let maxW = 0;
    let maxH = 0;
    const extraHeaderRight = (beat.mode === 'thought' ? 40 : 0) + (pag.pageCount > 1 || isReplay ? 48 : 0);
    for (const p of pag.pages) {
      const sz = measurePreLaidBubbleSize(p.lines, beat.speakerLabel, {
        fontSize: candidatePag.fontSize,
        lineHeight: candidatePag.lineHeight,
        badgeFontSize,
        padX,
        headerH,
        headerGap,
        padBottom,
        minW: Math.min(bubbleMinW, widthLimit),
        maxW: widthLimit,
        extraHeaderRight,
        measure: measureFn,
      });
      if (sz.w > maxW) maxW = sz.w;
      if (sz.h > maxH) maxH = sz.h;
    }
    const cands = buildCurrentBubbleCandidates(
      { w: maxW, h: maxH, placementKind, beatAnchor, mode: beat.mode },
      bubbleStage,
      { leftHeadRect, leftPortraitVisibleRect, rightPortraitRect, rightFaceRect, narrow, hardObstacles: extraObstacles }
    );
    const best = pickBestCandidate(cands, bubbleStage, extraObstacles, latestStartRects, { softObstacles: softPortraitObstacles });
    return { candidatePag, pag, best, maxW, maxH };
  };

  const defRes = testConfig(defaultBubbleMaxW, defaultMaxLinesPerPage);
  if (defRes.best?.clean) {
    return { pagOpts: { ...defaultPag, maxLinesPerPage: defaultMaxLinesPerPage, bubbleMaxW: defaultBubbleMaxW }, narrowed: false };
  }

  // Default size collided or lost mandatory tail (e.g. crowded 844x390 with full-body portrait or mid-stage NPC):
  // try progressively narrower widths and/or fewer lines per page (re-paginating cleanly so zero text is lost!).
  const widthCandidates = Array.from(
    new Set(
      [
        defaultBubbleMaxW,
        Math.round(defaultBubbleMaxW * 0.82),
        Math.round(defaultBubbleMaxW * 0.68),
        Math.round(defaultBubbleMaxW * 0.54),
        narrow ? 196 : 240,
        narrow ? 164 : 204,
      ].filter(w => w >= bubbleMinW && w <= defaultBubbleMaxW)
    )
  );
  const lineCandidates = Array.from(
    new Set([defaultMaxLinesPerPage, ...(defaultMaxLinesPerPage > 2 ? [2] : []), 1])
  );

  const evaluations = [];
  for (const ml of lineCandidates) {
    for (const wl of widthCandidates) {
      if (wl === defaultBubbleMaxW && ml === defaultMaxLinesPerPage) continue;
      evaluations.push(testConfig(wl, ml));
    }
  }
  // Prefer clean (visible tail + 0 overlap with hard + soft portrait), then hardClean (visible tail + 0 hard overlap),
  // then fewest pages, then widest readable width.
  evaluations.sort((a, b) => {
    const ac = a.best?.clean ? 0 : a.best?.hardClean ? 1 : 2;
    const bc = b.best?.clean ? 0 : b.best?.hardClean ? 1 : 2;
    if (ac !== bc) return ac - bc;
    if (a.pag.pageCount !== b.pag.pageCount) return a.pag.pageCount - b.pag.pageCount;
    return (b.candidatePag.bubbleMaxW ?? 0) - (a.candidatePag.bubbleMaxW ?? 0);
  });

  const winner = evaluations[0];
  if (winner && winner.best && (winner.best.clean || winner.best.hardClean || winner.best.penalty < (defRes.best?.penalty ?? Infinity))) {
    return { pagOpts: winner.candidatePag, narrowed: true };
  }
  return { pagOpts: { ...defaultPag, maxLinesPerPage: defaultMaxLinesPerPage, bubbleMaxW: defaultBubbleMaxW }, narrowed: false };
}

function evalPathRect(fromRect, targetRect, waypoint, eased, stage) {
  const w = targetRect.w;
  const h = targetRect.h;
  let x, y;
  if (waypoint) {
    const u = eased;
    const om = 1 - u;
    x = Math.round(om * om * fromRect.x + 2 * om * u * waypoint.x + u * u * targetRect.x);
    y = Math.round(om * om * fromRect.y + 2 * om * u * waypoint.y + u * u * targetRect.y);
  } else {
    x = Math.round(fromRect.x + (targetRect.x - fromRect.x) * eased);
    y = Math.round(fromRect.y + (targetRect.y - fromRect.y) * eased);
  }
  return rr(
    clamp(x, stage.x, Math.max(stage.x, stage.x + stage.w - w)),
    clamp(y, stage.y, Math.max(stage.y, stage.y + stage.h - h)),
    w,
    h
  );
}

function resolveCollisionFreeStartRect(rawFromRect, stage, hardObstacles, otherAtZero = []) {
  const base = rr(
    Math.round(clamp(rawFromRect.x, stage.x, Math.max(stage.x, stage.x + stage.w - rawFromRect.w))),
    Math.round(clamp(rawFromRect.y, stage.y, Math.max(stage.y, stage.y + stage.h - rawFromRect.h))),
    rawFromRect.w,
    rawFromRect.h
  );
  const allObs = [...hardObstacles, ...otherAtZero];
  if (!allObs.some(ob => rectsOverlap(base, ob))) return base;
  // Minimal radial nudge ONLY if a newly appeared obstacle overlaps previous frame rect
  let best = base;
  let bestScore = Infinity;
  for (const rStep of [8, 16, 28, 44, 64, 96]) {
    for (const [dx, dy] of [
      [0, -rStep],
      [0, rStep],
      [-rStep, 0],
      [rStep, 0],
      [-rStep, -rStep],
      [rStep, -rStep],
      [-rStep, rStep],
      [rStep, rStep],
    ]) {
      const cand = rr(
        Math.round(clamp(base.x + dx, stage.x, Math.max(stage.x, stage.x + stage.w - base.w))),
        Math.round(clamp(base.y + dy, stage.y, Math.max(stage.y, stage.y + stage.h - base.h))),
        base.w,
        base.h
      );
      const area = allObs.reduce((acc, ob) => acc + rectOverlapArea(cand, ob), 0);
      const dist = Math.hypot(cand.x - base.x, cand.y - base.y);
      const score = area * 10000 + dist;
      if (score < bestScore) {
        bestScore = score;
        best = cand;
        if (area === 0) return cand;
      }
    }
  }
  return best;
}

function buildContinuousBubblePath(fromRect, targetRect, stage, hardObstacles, siblingEvaluators = []) {
  const maxX = Math.max(stage.x, stage.x + stage.w - targetRect.w);
  const maxY = Math.max(stage.y, stage.y + stage.h - targetRect.h);
  const midX = Math.round((fromRect.x + targetRect.x) / 2);
  const midY = Math.round((fromRect.y + targetRect.y) / 2);

  const waypoints = [
    null, // straight linear interpolation first
    { x: clamp(midX, stage.x, maxX), y: clamp(Math.min(fromRect.y, targetRect.y) - 36, stage.y, maxY) },
    { x: clamp(midX, stage.x, maxX), y: stage.y },
    { x: clamp(Math.min(fromRect.x, targetRect.x) - 64, stage.x, maxX), y: clamp(midY, stage.y, maxY) },
    { x: clamp(Math.max(fromRect.x, targetRect.x) + 64, stage.x, maxX), y: clamp(midY, stage.y, maxY) },
    { x: stage.x, y: clamp(midY - 30, stage.y, maxY) },
    { x: maxX, y: clamp(midY - 30, stage.y, maxY) },
    { x: clamp(midX - 110, stage.x, maxX), y: stage.y },
    { x: clamp(midX + 110, stage.x, maxX), y: stage.y },
    { x: clamp(midX, stage.x, maxX), y: clamp(Math.max(fromRect.y, targetRect.y) + 48, stage.y, maxY) },
  ];

  let best = null;
  for (const wp of waypoints) {
    let totalOverlap = 0;
    const sampledRects = [];
    for (const t of ANIM_SAMPLES) {
      const u = easeOutCubic(t);
      const rc = evalPathRect(fromRect, targetRect, wp, u, stage);
      sampledRects.push(rc);
      for (const ob of hardObstacles) totalOverlap += rectOverlapArea(rc, ob);
      for (const sibFn of siblingEvaluators) {
        const sibBoxes = sibFn(t);
        for (const sb of sibBoxes) totalOverlap += rectOverlapArea(rc, sb);
      }
    }
    const candidate = {
      waypoint: wp,
      clean: totalOverlap === 0,
      totalOverlap,
      trajectoryRect: unionRects(sampledRects) ?? unionRects([fromRect, targetRect]),
      evalAt: t => evalPathRect(fromRect, targetRect, wp, easeOutCubic(t), stage),
    };
    if (candidate.clean) return candidate;
    if (!best || candidate.totalOverlap < best.totalOverlap) best = candidate;
  }
  return best;
}

/**
 * Pure unified-coordinate layout for the entire scene overlay (desktop 1440×810 & mobile landscape 844×390).
 * - Single left protagonist portrait (never duplicated); protagonist bubbles ABOVE.
 * - Right full-body important NPC portrait (ONLY when configured & loaded/loading), aligned by eyeLine &
 *   baseline on the inner side of the actual right function rail (`x = 1120`), bubbles BELOW.
 * - Scene NPCs anchored ONLY to uniquely confirmed ACTUALLY RENDERED scene characters; hidden characters
 *   get NO tail even if they have actions; visible drawn characters WITH zero actions DO get a tail.
 * - Up to 3 globally visible messages (1 current + up to 2 history); evicted slots reclaimed before spawn.
 * - Continuous per-message history transitions preserving previous frame `(rect, alpha)` by message identity.
 * - Full time-synchronized collision avoidance across ALL animation frames (start/mid/settled/end) for
 *   bubbles, tails, dot chains, rendered characters, portrait faces, and HUD.
 * - Cascades gracefully on tight space: full -> compress read history to 1 line -> drop oldest -> current only
 *   (plus adaptive narrowing + re-pagination when needed so colliding candidates are never kept).
 */
export function sceneOverlayLayout(
  sceneBounds,
  snap,
  {
    anchor = null,
    worldHotspots = [],
    renderedObjects = null,
    r = null,
    reducedMotion = snap?.reducedMotion ?? false,
    prevBubbleStates = null,
    measure = null,
  } = {}
) {
  const measureFn = measure ?? (typeof r?.measure === 'function' ? r.measure : null);
  const rightPortraitInfo = snap?.activeRightPortrait ?? null;
  const geom = computeSceneStageGeometry(sceneBounds, {
    worldHotspots,
    renderedObjects,
    anchor,
    rightPortraitInfo,
    hasFeedback: !!snap?.hasFeedback,
    feedback: snap?.feedback ?? [],
    r,
  });
  const {
    narrow,
    portrait,
    proj,
    stageSafe,
    fullSafe,
    leftFrameX,
    rightRailX,
    leftPortraitRect,
    leftPortraitVisibleRect,
    leftHeadRect,
    rightPortraitRect,
    rightPortraitVisibleRect,
    rightFaceRect,
    controlsRect,
    controls,
    feedbackRect,
    bubbleStage,
    stageAnchors,
    sceneObstacles,
    hardObstacles,
    softPortraitObstacles,
    renderedCharacters,
  } = geom;

  const beats = snap?.scene?.beats ?? (snap?.beat ? [snap.beat] : []);
  const selection = snap?.visibleBeatSelection ?? selectVisibleBeatIndices(beats, snap?.beatIndex ?? 0);
  const visibleIndices = selection.visibleIndices.slice(-SCENE_MAX_VISIBLE_BUBBLES);

  const prevBubbleMap = prevBubbleStates ?? snap?.transitionFromBubbles ?? null;
  let pagOpts = snap?.pagOpts ?? getScenePaginationOptions(sceneBounds, r);
  if (!snap?.pagOpts && snap?.beat) {
    const adapted = resolveAdaptiveCurrentPagination(sceneBounds, snap.beat, {
      presentationStyle: snap.presentationStyle,
      activeRightPortrait: rightPortraitInfo,
      actionId: snap.actionId,
      worldHotspots: stageAnchors,
      anchor,
      r,
      hasFeedback: !!snap?.hasFeedback,
      feedback: snap?.feedback ?? [],
      isReplay: !!snap?.isReplay,
      prevBubbleStates: prevBubbleMap,
      historyIndices: selection.historyIndices,
      reducedMotion,
      measure: measureFn,
    });
    if (adapted?.pagOpts) pagOpts = adapted.pagOpts;
  }

  const allHardObstacles = [...hardObstacles];
  const resolveAnchorForBeat = (b, isCurrent) => {
    if (!b) return { placementKind: 'unanchored', beatAnchor: null };
    if (usesPlayerPosition(b)) {
      return { placementKind: 'protagonist-above', beatAnchor: null };
    }
    if (rightPortraitInfo && rightPortraitInfo.status === 'loaded' && rightPortraitInfo.speakerId === b.speakerId && rightPortraitRect) {
      return { placementKind: 'right-portrait-below', beatAnchor: null };
    }
    if (isCurrent && anchor) {
      return { placementKind: 'npc-anchored', beatAnchor: anchor };
    }
    const rawAnc = findSpeakerAnchor(stageAnchors, b, snap?.actionId ?? null);
    if (!rawAnc) return { placementKind: 'unanchored', beatAnchor: null };
    const projectedAnc = proj.isProjected ? projectSpeakerAnchorToViewport(rawAnc, { logicalToViewportCss: proj.point }) : rawAnc;
    if (Array.isArray(projectedAnc?.protectedRects) && projectedAnc.protectedRects.length) {
      for (const pr of projectedAnc.protectedRects) {
        if (pr?.rect) allHardObstacles.push(pr.rect);
      }
    } else if (projectedAnc?.protectedBounds) {
      allHardObstacles.push(projectedAnc.protectedBounds);
    }
    return { placementKind: 'npc-anchored', beatAnchor: projectedAnc };
  };

  const defaultBubbleMaxW = narrow
    ? clamp(Math.floor(stageSafe.w * 0.64), 220, 360)
    : clamp(Math.floor(stageSafe.w * 0.43), 300, 448);
  const curBubbleMaxW = pagOpts.bubbleMaxW ?? defaultBubbleMaxW;
  const bubbleMinW = narrow ? 148 : 188;
  const histMaxW = narrow ? Math.min(defaultBubbleMaxW, 312) : Math.min(defaultBubbleMaxW, 396);
  const curFontSize = pagOpts.fontSize;
  const curLineHeight = pagOpts.lineHeight;
  const histFontSize = narrow ? 14 : 15;
  const histLineHeight = narrow ? 20 : 21;
  const badgeFontSize = narrow ? 14 : 13;
  const padX = narrow ? 12 : 14;
  const headerH = 24;
  const headerGap = narrow ? 4 : 6;
  const padBottom = narrow ? 10 : 12;

  const buildSpecModel = (bi, role, histRank, { compressHistory = false, currentPagOverride = null, histMaxWOverride = null } = {}) => {
    const b = beats[bi];
    const isCurrent = role === 'current';
    const { placementKind, beatAnchor } = resolveAnchorForBeat(b, isCurrent);
    const activePagOpts = isCurrent && currentPagOverride ? currentPagOverride : pagOpts;
    const effHistMaxW = histMaxWOverride != null ? Math.max(bubbleMinW, Math.min(histMaxW, histMaxWOverride)) : histMaxW;
    let fullLines;
    let visibleLines;
    let compressed = false;
    let activePageIndex = isCurrent ? snap.pageIndex ?? 0 : 0;
    let activePageCount = isCurrent ? snap.pageCount ?? 1 : 1;
    if (isCurrent) {
      if (currentPagOverride) {
        const rePag = paginateBubbleText(b.text, activePagOpts);
        activePageCount = rePag.pageCount;
        activePageIndex = clamp(snap.pageIndex ?? 0, 0, activePageCount - 1);
        fullLines = rePag.pages[activePageIndex].lines;
        visibleLines = snap.pageFullyRevealed ? fullLines : sliceLinesByCharCount(fullLines, snap.visibleCount ?? rePag.pages[activePageIndex].charCount);
      } else {
        fullLines = snap.pageLines ?? paginateBubbleText(b.text, activePagOpts).pages[0].lines;
        visibleLines = snap.visibleLines ?? fullLines;
      }
    } else if (compressHistory) {
      const comp = compressHistoryLine(b.text, { maxWidth: effHistMaxW - padX * 2 - 12, fontSize: histFontSize, measure: measureFn });
      fullLines = [comp.text];
      visibleLines = [comp.text];
      compressed = comp.truncated;
    } else {
      const wrapped = wrapBubbleText(b.text, effHistMaxW - padX * 2 - 12, histFontSize, { weight: 500, measure: measureFn });
      if (wrapped.length > 2) {
        const comp = compressHistoryLine(wrapped.slice(1).join(''), { maxWidth: effHistMaxW - padX * 2 - 12, fontSize: histFontSize, measure: measureFn });
        fullLines = [wrapped[0], comp.text];
        compressed = comp.truncated;
      } else {
        fullLines = wrapped;
      }
      visibleLines = fullLines;
    }
    const fontSize = isCurrent ? activePagOpts.fontSize : histFontSize;
    const lineHeight = isCurrent ? activePagOpts.lineHeight : histLineHeight;
    const maxWForSpec = isCurrent ? activePagOpts.bubbleMaxW ?? curBubbleMaxW : effHistMaxW;
    const extraHeaderRight =
      (b.mode === 'thought' ? 40 : 0) + (isCurrent && (activePageCount > 1 || snap.isReplay) ? 48 : 0);
    const sz = measurePreLaidBubbleSize(fullLines, b.speakerLabel, {
      fontSize,
      lineHeight,
      badgeFontSize,
      padX,
      headerH,
      headerGap,
      padBottom,
      minW: Math.min(bubbleMinW, maxWForSpec),
      maxW: maxWForSpec,
      extraHeaderRight,
      measure: measureFn,
    });
    const messageId = b.id || `${snap?.actionId || 'scene'}:beat:${bi}`;
    return {
      messageId,
      beatIndex: bi,
      beat: b,
      role,
      isCurrent,
      isHistory: !isCurrent,
      histRank,
      mode: b.mode,
      speakerId: b.speakerId,
      speakerLabel: b.speakerLabel,
      fullText: b.text,
      fullLines,
      visibleLines,
      visibleText: visibleLines.join('\n'),
      compressed,
      placementKind,
      beatAnchor,
      w: sz.w,
      h: sz.h,
      fontSize,
      lineHeight,
      badgeFontSize,
      padX,
      headerH,
      headerGap,
      pageIndex: activePageIndex,
      pageCount: activePageCount,
      isReplay: isCurrent ? !!snap.isReplay : false,
    };
  };

  const histAll = visibleIndices.filter(i => i !== snap.beatIndex);
  const latestOnly = histAll.length > 0 ? [histAll[histAll.length - 1]] : [];
  // Graceful degradation priority:
  // 0: all visible (<=3), full history text
  // 1: all visible (<=3), compress ONLY oldest history to 1 line (keep latest full!)
  // 2: all visible (<=3), compress all read history to 1 line
  // 3: DROP OLDEST FIRST -> keep immediately-preceding message FULL text (zero loss!)
  // 4: DROP OLDEST -> keep immediately-preceding message 1-line
  // 5: current only (absolute last resort)
  const cascadeConfigs = [
    { histList: histAll, compressMode: 'none' },
    ...(histAll.length > 1 ? [{ histList: histAll, compressMode: 'oldest' }] : []),
    ...(histAll.length > 0 ? [{ histList: histAll, compressMode: 'all' }] : []),
    ...(histAll.length > 1 ? [{ histList: latestOnly, compressMode: 'none' }] : []),
    ...(histAll.length > 1 ? [{ histList: latestOnly, compressMode: 'all' }] : []),
    ...(histAll.length > 0 ? [{ histList: [], compressMode: 'none' }] : []),
  ];

  const transRaw = snap?.transitionProgress ?? 1;
  const eased = reducedMotion ? 1 : easeOutCubic(transRaw);
  const driftPx = narrow ? 14 : 24;
  const settlePx = narrow ? 8 : 14;

  let bestSolution = null;

  for (const cfg of cascadeConfigs) {
    const curModel = buildSpecModel(snap.beatIndex, 'current', 0, { compressHistory: false });
    const histModels = [];
    for (let idx = cfg.histList.length - 1; idx >= 0; idx--) {
      const bi = cfg.histList[idx];
      const histRank = cfg.histList.length - idx; // 1 = immediately preceding, 2 = older
      const compressThis =
        cfg.compressMode === 'all' || (cfg.compressMode === 'oldest' && histRank > 1);
      let hm = buildSpecModel(bi, 'history', histRank, { compressHistory: compressThis });
      // If a previously narrowed bubble grew wider as history and would collide with a hard obstacle
      // at its previous (x, y), cap its history width to prev.rect.w so it transitions from exact prev (x, y) with 0 jump!
      const prevRec = !reducedMotion && snap.beatIndex > 0 ? prevBubbleMap?.[bi] ?? null : null;
      if (prevRec?.rect && hm.w > prevRec.rect.w) {
        const wideAtPrev = rr(prevRec.rect.x, prevRec.rect.y, hm.w, hm.h);
        if (allHardObstacles.some(ob => rectsOverlap(wideAtPrev, ob)) || !inside(wideAtPrev, bubbleStage)) {
          const fitted = buildSpecModel(bi, 'history', histRank, {
            compressHistory: compressThis,
            histMaxWOverride: prevRec.rect.w,
          });
          const fitY = clamp(prevRec.rect.y, bubbleStage.y, Math.max(bubbleStage.y, bubbleStage.y + bubbleStage.h - fitted.h));
          const fitAtPrev = rr(prevRec.rect.x, fitY, fitted.w, fitted.h);
          if (!allHardObstacles.some(ob => rectsOverlap(fitAtPrev, ob)) && inside(fitAtPrev, bubbleStage)) {
            hm = fitted;
          }
        }
      }
      histModels.push(hm);
    }

    // Retained history messages that existed on the previous frame keep their exact start position at t=0
    const retainedStartRects = [];
    const histStartInfo = new Map();
    for (const hModel of histModels) {
      const prev = !reducedMotion && snap.beatIndex > 0 ? prevBubbleMap?.[hModel.beatIndex] ?? null : null;
      if (prev?.rect) {
        const startRc = resolveCollisionFreeStartRect(
          rr(prev.rect.x, prev.rect.y, hModel.w, hModel.h),
          bubbleStage,
          allHardObstacles,
          retainedStartRects
        );
        retainedStartRects.push(startRc);
        histStartInfo.set(hModel.beatIndex, { fromRect: startRc, startAlpha: prev.alpha, hasPrev: true });
      }
    }

    // Place current bubble satisfying mandatory visible tail + hardObstacles + retained history start rects at t=0
    const curCands = buildCurrentBubbleCandidates(curModel, bubbleStage, {
      leftHeadRect,
      leftPortraitVisibleRect,
      rightPortraitRect,
      rightFaceRect,
      narrow,
      hardObstacles: allHardObstacles,
    });
    const curCand = pickBestCandidate(curCands, bubbleStage, allHardObstacles, retainedStartRects, {
      softObstacles: softPortraitObstacles,
    });
    if (!curCand) continue;

    const curTarget = curCand.rect;
    // Choose a 100%-collision-free entry offset for current bubble across ALL animation frames t ∈ [0, 1]
    // while strictly preserving visible tail/dots when anchored!
    const entryOffsets =
      reducedMotion || snap.beatIndex === 0
        ? [[0, 0]]
        : [
            [0, settlePx],
            [0, Math.round(settlePx * 0.5)],
            [0, -Math.round(settlePx * 0.5)],
            [-Math.round(settlePx * 0.6), 0],
            [Math.round(settlePx * 0.6), 0],
            [0, 0],
          ];
    let curFrom = curTarget;
    let curAllFramesClean = false;
    let bestCurOverlap = Infinity;
    for (const [ox, oy] of entryOffsets) {
      const testFrom = rr(
        Math.round(clamp(curTarget.x + ox, bubbleStage.x, Math.max(bubbleStage.x, bubbleStage.x + bubbleStage.w - curTarget.w))),
        Math.round(clamp(curTarget.y + oy, bubbleStage.y, Math.max(bubbleStage.y, bubbleStage.y + bubbleStage.h - curTarget.h))),
        curTarget.w,
        curTarget.h
      );
      let overlap = 0;
      let inBounds = true;
      for (const t of ANIM_SAMPLES) {
        const u = easeOutCubic(t);
        const rc = evalPathRect(testFrom, curTarget, null, u, bubbleStage);
        const tl = curCand.buildTail ? curCand.buildTail(rc) : null;
        const dt = curCand.buildDots ? curCand.buildDots(rc) : [];
        const ex = tl ? tailBounds(tl) : dt.length ? dotsBounds(dt) : null;
        if (curCand.wantsTail && !tl && !dt.length) inBounds = false;
        if (!inside(rc, stageSafe) || (ex && !inside(ex, stageSafe))) inBounds = false;
        for (const ob of allHardObstacles) {
          overlap += rectOverlapArea(rc, ob);
          if (ex) overlap += rectOverlapArea(ex, ob);
        }
        if (t === 0) {
          for (const hs of retainedStartRects) {
            overlap += rectOverlapArea(rc, hs);
            if (ex) overlap += rectOverlapArea(ex, hs);
          }
        }
      }
      if (inBounds && overlap === 0) {
        curFrom = testFrom;
        curAllFramesClean = true;
        bestCurOverlap = 0;
        break;
      }
      if (overlap < bestCurOverlap) {
        bestCurOverlap = overlap;
        curFrom = testFrom;
      }
    }

    const evalCurBoxesAt = t => {
      const rc = reducedMotion || snap.beatIndex === 0 ? curTarget : evalPathRect(curFrom, curTarget, null, easeOutCubic(t), bubbleStage);
      const tl = curCand.buildTail ? curCand.buildTail(rc) : null;
      const dt = curCand.buildDots ? curCand.buildDots(rc) : [];
      const ex = tl ? tailBounds(tl) : dt.length ? dotsBounds(dt) : null;
      return ex ? [rc, ex] : [rc];
    };

    const curRect = evalPathRect(curFrom, curTarget, null, eased, bubbleStage);
    const curTail = curCand.buildTail ? curCand.buildTail(curRect) : null;
    const curDots = curCand.buildDots ? curCand.buildDots(curRect) : [];
    const curExtra = curTail ? tailBounds(curTail) : curDots.length ? dotsBounds(curDots) : null;
    const curSampledBoxes = ANIM_SAMPLES.flatMap(evalCurBoxesAt);
    const curTrajectory = unionRects(curSampledBoxes) ?? curTarget;
    const curAlpha = reducedMotion || snap.beatIndex === 0 ? 1 : Number((0.55 + 0.45 * eased).toFixed(3));

    const targetPlaced = [curTarget, ...(curCand.extraFootprint ? [curCand.extraFootprint] : [])];
    const siblingEvaluators = [evalCurBoxesAt];
    const historyPlaced = [];
    let allFramesClean = curAllFramesClean && curCand.hardClean;
    let totalCollisionArea = bestCurOverlap + curCand.obstacleArea + curCand.siblingArea + (curCand.tailClean ? 0 : 1e7);
    let prevHistRect = null;

    for (const hModel of histModels) {
      const prevInfo = histStartInfo.get(hModel.beatIndex);
      const rawHCands = buildHistoryBubbleCandidates(hModel, curTarget, prevHistRect, bubbleStage, {
        leftHeadRect,
        narrow,
        hardObstacles: allHardObstacles,
        prevFromRect: prevInfo?.hasPrev ? prevInfo.fromRect : null,
        driftPx,
      });

      // When a history message ALREADY started near soft portrait body (still 100% clear of head & characters),
      // keep softWeight gentle so local upward drift is always probed instead of forcing tunneling across stage!
      const prevTouchesSoft =
        prevInfo?.hasPrev && softPortraitObstacles.some(ob => rectsOverlap(prevInfo.fromRect, ob));
      const histSoftWeight = prevTouchesSoft ? 2 : 500;

      const seenH = new Set();
      const scoredHCands = [];
      for (const cand of rawHCands) {
        if (!cand?.rect) continue;
        const clampedRect = rr(
          Math.round(clamp(cand.rect.x, bubbleStage.x, Math.max(bubbleStage.x, bubbleStage.x + bubbleStage.w - cand.rect.w))),
          Math.round(clamp(cand.rect.y, bubbleStage.y, Math.max(bubbleStage.y, bubbleStage.y + bubbleStage.h - cand.rect.h))),
          Math.round(Math.min(cand.rect.w, bubbleStage.w)),
          Math.round(Math.min(cand.rect.h, bubbleStage.h))
        );
        const key = `${clampedRect.x},${clampedRect.y},${clampedRect.w},${clampedRect.h}`;
        if (seenH.has(key)) continue;
        seenH.add(key);
        const scored = scoreCandidateRect(clampedRect, bubbleStage, allHardObstacles, targetPlaced, {
          preferPt: cand.preferPt ?? null,
          softObstacles: softPortraitObstacles,
          softWeight: histSoftWeight,
        });
        scoredHCands.push({ rect: clampedRect, isLocalPrev: !!cand.isLocalPrev, ...scored });
      }
      scoredHCands.sort((a, b) => a.penalty - b.penalty);

      // Probe top global candidates PLUS top local candidates around prevFromRect so clean local drift is never skipped
      const probeList = [];
      const probedKeys = new Set();
      const addProbe = c => {
        const k = `${c.rect.x},${c.rect.y}`;
        if (probedKeys.has(k)) return;
        probedKeys.add(k);
        probeList.push(c);
      };
      for (const c of scoredHCands.slice(0, 28)) addProbe(c);
      for (const c of scoredHCands.filter(x => x.isLocalPrev && x.hardClean).slice(0, 20)) addProbe(c);

      const startAlpha = prevInfo?.hasPrev ? prevInfo.startAlpha : hModel.histRank === 1 ? 1.0 : 0.78;
      const endAlpha = hModel.histRank === 1 ? 0.78 : 0.56;

      let chosenH = null;
      for (const cand of probeList) {
        if (!cand.hardClean) continue;
        const hTarget = cand.rect;
        let hFrom = hTarget;
        if (!reducedMotion && snap.beatIndex > 0) {
          if (prevInfo?.hasPrev) {
            hFrom = prevInfo.fromRect;
          } else {
            const desiredFromY = clamp(hTarget.y + driftPx, bubbleStage.y, bubbleStage.y + bubbleStage.h - hTarget.h);
            const testFrom = rr(hTarget.x, desiredFromY, hTarget.w, hTarget.h);
            const curAt0 = evalCurBoxesAt(0);
            if (!allHardObstacles.some(ob => rectsOverlap(testFrom, ob)) && !curAt0.some(cb => rectsOverlap(testFrom, cb))) {
              hFrom = testFrom;
            }
          }
        }
        const path =
          reducedMotion || snap.beatIndex === 0
            ? { clean: true, totalOverlap: 0, trajectoryRect: hTarget, evalAt: () => hTarget }
            : buildContinuousBubblePath(hFrom, hTarget, bubbleStage, allHardObstacles, siblingEvaluators);
        const entry = { cand, hTarget, hFrom, path };
        if (path.clean) {
          chosenH = entry;
          break;
        }
        if (!chosenH || path.totalOverlap < chosenH.path.totalOverlap) {
          chosenH = entry;
        }
      }

      if (!chosenH || !chosenH.cand.hardClean) {
        allFramesClean = false;
        totalCollisionArea += 1e6;
        break;
      }

      const { hTarget, hFrom, path } = chosenH;
      if (!path.clean) {
        allFramesClean = false;
        totalCollisionArea += path.totalOverlap;
      }

      const hRect = path.evalAt(transRaw);
      const hAlpha = reducedMotion
        ? endAlpha
        : Number((startAlpha + (endAlpha - startAlpha) * eased).toFixed(3));

      targetPlaced.push(hTarget);
      siblingEvaluators.push(t => [path.evalAt(t)]);
      prevHistRect = hTarget;

      historyPlaced.unshift({
        ...hModel,
        rect: hRect,
        targetRect: hTarget,
        fromRect: hFrom,
        trajectoryRect: path.trajectoryRect,
        tail: null,
        tailBounds: null,
        thoughtDots: [],
        dotsBounds: null,
        alpha: hAlpha,
        startAlpha,
        endAlpha,
        transitionProgress: transRaw,
      });
    }

    const currentEntry = {
      ...curModel,
      rect: curRect,
      targetRect: curTarget,
      fromRect: curFrom,
      trajectoryRect: curTrajectory,
      tail: curTail,
      tailBounds: curTail ? tailBounds(curTail) : null,
      thoughtDots: curDots,
      dotsBounds: curDots.length ? dotsBounds(curDots) : null,
      alpha: curAlpha,
      startAlpha: reducedMotion || snap.beatIndex === 0 ? 1 : 0.55,
      endAlpha: 1,
      transitionProgress: transRaw,
    };

    const bubbles = [...historyPlaced, currentEntry];
    const groupBounds = unionRects(bubbles.map(b => b.trajectoryRect));
    const completeHist = historyPlaced.length === histModels.length;
    const solutionClean = allFramesClean && completeHist;

    const solution = {
      bubbles,
      currentEntry,
      groupBounds,
      allClean: solutionClean,
      totalCollisionArea: completeHist ? totalCollisionArea : totalCollisionArea + 1e7,
      compressedHistory: cfg.compressMode !== 'none',
      evictedBySpace: histAll.length - historyPlaced.length,
    };

    if (solutionClean) {
      bestSolution = solution;
      break;
    }
    if (
      !bestSolution ||
      solution.totalCollisionArea < bestSolution.totalCollisionArea ||
      (solution.totalCollisionArea === bestSolution.totalCollisionArea && solution.bubbles.length > bestSolution.bubbles.length)
    ) {
      bestSolution = solution;
    }
  }

  const bubbles = bestSolution?.bubbles ?? [];
  const cur = bestSolution?.currentEntry ?? bubbles[bubbles.length - 1] ?? null;
  const bubbleRect = cur?.rect ?? rr(bubbleStage.x, bubbleStage.y, 260, 88);
  const tail = cur?.tail ?? null;
  const thoughtDots = cur?.thoughtDots ?? [];

  let zeroBubbleOverlap = true;
  for (let i = 0; i < bubbles.length; i++) {
    const biBoxes = [bubbles[i].rect, ...(bubbles[i].tailBounds ? [bubbles[i].tailBounds] : []), ...(bubbles[i].dotsBounds ? [bubbles[i].dotsBounds] : [])];
    for (let j = i + 1; j < bubbles.length; j++) {
      const bjBoxes = [bubbles[j].rect, ...(bubbles[j].tailBounds ? [bubbles[j].tailBounds] : []), ...(bubbles[j].dotsBounds ? [bubbles[j].dotsBounds] : [])];
      if (biBoxes.some(a => bjBoxes.some(b => rectsOverlap(a, b)))) zeroBubbleOverlap = false;
    }
    if (biBoxes.some(a => rectsOverlap(a, controlsRect))) zeroBubbleOverlap = false;
    if (feedbackRect && biBoxes.some(a => rectsOverlap(a, feedbackRect))) zeroBubbleOverlap = false;
    if (biBoxes.some(a => sceneObstacles.some(ob => rectsOverlap(a, ob)))) zeroBubbleOverlap = false;
  }

  const rectsToCheck = [
    ...bubbles.map(b => b.rect),
    ...bubbles.map(b => b.targetRect),
    ...bubbles.filter(b => b.tailBounds).map(b => b.tailBounds),
    ...bubbles.filter(b => b.dotsBounds).map(b => b.dotsBounds),
    ...Object.values(controls),
    ...(feedbackRect ? [feedbackRect] : []),
  ];
  const clampedInsideCanvas = rectsToCheck.every(rc => inside(rc, stageSafe));
  const respectsRightRail = portrait || rectsToCheck.every(rc => rc.x + rc.w <= rightRailX);

  return {
    mode: narrow ? 'narrow' : 'desktop',
    orientation: portrait ? 'portrait' : 'landscape',
    safe: stageSafe,
    fullSafe,
    bubbleStage,
    leftFrameX,
    rightRailX,
    style: snap?.presentationStyle ?? 'overhead-speech',
    leftPortraitRect,
    leftPortraitVisibleRect,
    leftHeadRect,
    rightPortraitRect,
    rightPortraitVisibleRect,
    rightFaceRect,
    rightPortraitStatus: snap?.rightPortraitStatus ?? 'none',
    renderedCharacters,
    bubbles,
    groupBounds: bestSolution?.groupBounds ?? bubbleRect,
    bubbleRect,
    tail,
    thoughtDots,
    feedbackRect,
    controlsRect,
    controls,
    metrics: {
      speakerBadgeSize: badgeFontSize,
      textSize: curFontSize,
      historyTextSize: histFontSize,
      buttonSize: narrow ? 14 : 13,
      feedbackSize: narrow ? 14 : 13,
      minFontSize: Math.min(badgeFontSize, histFontSize, narrow ? 14 : 12),
      minControlHeight: controlsRect.h,
    },
    zeroBubbleOverlap,
    allFramesClean: !!bestSolution?.allClean,
    respectsRightRail,
    clampedInsideCanvas,
    compressedHistory: !!bestSolution?.compressedHistory,
    evictedBySpace: bestSolution?.evictedBySpace ?? 0,
  };
}

function drawFullBodyRightPortrait(r, rect, info, { dimmed = false } = {}) {
  if (!r || !rect || !info) return;
  if (info.status === 'loaded' && info.asset?.src) {
    r.image(info.asset.src, rect.x, rect.y, rect.w, rect.h, {
      fit: 'contain',
      sourceWidth: info.asset.sourceWidth,
      sourceHeight: info.asset.sourceHeight,
      alpha: dimmed ? 0.45 : 1,
    });
    return;
  }
  if (info.status === 'loading') {
    // Explicit non-fake loading indicator (never draws a fake character bust!)
    const badgeW = Math.min(rect.w - 12, 148);
    const badgeH = 34;
    const bx = Math.round(rect.x + (rect.w - badgeW) / 2);
    const by = Math.round(rect.y + Math.min(120, rect.h * 0.22));
    const box = rr(bx, by, badgeW, badgeH);
    fill(r, box, '#191d28', 0.9);
    stroke(r, box, P.blue, 1.5, 0.9);
    f(r, `${info.speakerLabel || '立绘'} · 加载中`, box.x + box.w / 2, box.y + 8, {
      size: 13,
      color: P.blue,
      weight: 680,
      align: 'center',
      maxWidth: box.w - 12,
      maxLines: 1,
    });
  }
}

export function drawV04SceneOverlay(
  r,
  player,
  sceneBounds,
  ui = {},
  hit,
  nowMs = 0,
  {
    worldHotspots = [],
    renderedObjects = null,
    typewriter = true,
    reducedMotion = false,
    portraitRegistry = null,
    portraitStatuses = null,
    callbacks = {},
  } = {}
) {
  const stageAnchors = Array.isArray(renderedObjects) ? renderedObjects : worldHotspots;
  const snap = getSceneBeatSnapshot(player, nowMs, {
    typewriter,
    reducedMotion,
    sceneBounds,
    r,
    portraitRegistry,
    portraitStatuses,
    worldHotspots: stageAnchors,
  });
  if (!snap) return null;

  const currentAnchor =
    usesSceneAnchor(snap)
      ? (() => {
          const rawAnchor = findSpeakerAnchor(stageAnchors, snap.beat, player.actionId);
          if (!rawAnchor) return null;
          if (isNarrowViewport(sceneBounds) && typeof r?.logicalToViewportCss === 'function') {
            return projectSpeakerAnchorToViewport(rawAnchor, r);
          }
          return rawAnchor;
        })()
      : null;

  const layout = sceneOverlayLayout(sceneBounds, snap, {
    anchor: currentAnchor,
    worldHotspots: stageAnchors,
    renderedObjects: stageAnchors,
    r,
    reducedMotion,
    measure: typeof r?.measure === 'function' ? r.measure : null,
  });
  // Persist last rendered per-message bubble rect & alpha tagged with beatIndex for both slow & rapid transitions
  player.lastRenderedBubbles = {
    beatIndex: snap.beatIndex,
    map: snapshotBubblesMap(layout.bubbles),
  };
  const isNarrow = layout.mode === 'narrow';

  // Soft scrim keeping characters, nameplates, and right HUD rail clearly visible
  r.rect(sceneBounds.x, sceneBounds.y, sceneBounds.w, sceneBounds.h, '#0d0c14', 0.26);

  // Full-screen blocker registered FIRST so NO underlying scene hotspot, minimap, or HUD can be clicked!
  hit?.({
    x: sceneBounds.x,
    y: sceneBounds.y,
    w: sceneBounds.w,
    h: sceneBounds.h,
    id: 'scene-play:backdrop',
    label: '显示整句',
    kind: 'scene-backdrop',
    hidden: true,
    tabSkip: true,
    run: () => callbacks.onReveal?.(),
  });

  // SINGLE left protagonist full-body portrait (at exact HUD LAYOUT.left, never duplicated!)
  if (layout.leftPortraitRect) {
    const leftAsset = getFullBodyPortraitAsset('investigator', portraitRegistry);
    const leftSrc = leftAsset?.src ?? './assets/portrait-investigator.svg';
    r.image(leftSrc, layout.leftPortraitRect.x, layout.leftPortraitRect.y, layout.leftPortraitRect.w, layout.leftPortraitRect.h, {
      fit: 'contain',
      sourceWidth: leftAsset?.sourceWidth ?? 100,
      sourceHeight: leftAsset?.sourceHeight ?? 246,
      alpha: snap.speakerDimming.left ? 0.52 : 1,
    });
  }

  // Optional right full-body important NPC portrait (strictly ONLY when registered & loaded/loading!)
  if (layout.rightPortraitRect && snap.activeRightPortrait) {
    drawFullBodyRightPortrait(r, layout.rightPortraitRect, snap.activeRightPortrait, {
      dimmed: snap.speakerDimming.right,
    });
  }

  // Render globally visible bubbles (<= 3: oldest history -> newer history -> current) using the TWO explicit interfaces
  for (const bubbleSpec of layout.bubbles) {
    if (bubbleSpec.mode === 'thought') {
      drawThoughtBubble(r, bubbleSpec);
    } else {
      drawSpeechBubble(r, bubbleSpec);
    }
  }

  // Independent System Feedback Strip (STRICTLY outside character bubbles)
  if (layout.feedbackRect && snap.feedback.length > 0) {
    const fb = layout.feedbackRect;
    fill(r, fb, '#171c26', 0.95);
    stroke(r, fb, '#53737c', 1.2);
    r.rect(fb.x + 1, fb.y + 1, 4, fb.h - 2, P.blue);
    const fbFont = isNarrow ? 14 : 11;
    const fbTagW = isNarrow ? 74 : 66;
    const fbTagH = isNarrow ? 26 : 22;
    const fbTag = rr(fb.x + 10, fb.y + Math.floor((fb.h - fbTagH) / 2), fbTagW, fbTagH);
    fill(r, fbTag, '#222f3c');
    stroke(r, fbTag, P.blue, 1);
    f(r, '现场记录', fbTag.x + fbTag.w / 2, fbTag.y + Math.floor((fbTagH - fbFont * 1.35) / 2), {
      size: fbFont,
      color: P.blue,
      weight: 700,
      align: 'center',
    });
    const fbBodyFont = isNarrow ? 14 : 13;
    const fbTwoLines = isNarrow && fb.h >= 48;
    f(r, snap.feedback.join(' ｜ '), fbTag.x + fbTag.w + 10, fbTwoLines ? fb.y + 6 : fb.y + Math.floor((fb.h - fbBodyFont * 1.35) / 2), {
      size: fbBodyFont,
      color: P.pale,
      maxWidth: fb.w - fbTag.w - 26,
      lineHeight: 19,
      maxLines: fbTwoLines ? 2 : 1,
    });
  }

  // Fixed Playback Control Bar (beat progress + replay / skip / advance)
  const cb = layout.controlsRect;
  fill(r, cb, '#191724', 0.92);
  stroke(r, cb, '#5b484a', 1);

  const counterText = `${snap.beatIndex + 1}/${snap.beatCount}`;
  const availLeft = layout.controls.replay.x - cb.x - 10;
  if (availLeft >= 48) {
    const cy = cb.y + Math.floor(cb.h / 2);
    const counterSize = isNarrow ? 14 : 13;
    f(r, isNarrow ? counterText : `第 ${snap.beatIndex + 1} / ${snap.beatCount} 句`, cb.x + 12, cy - Math.round(counterSize * 0.68), {
      size: counterSize,
      color: P.note,
      weight: 680,
      maxWidth: availLeft - 8,
      maxLines: 1,
    });
    if (!isNarrow && availLeft >= 190) {
      const dotStart = cb.x + 104;
      const dotStep = snap.beatCount > 6 ? 12 : 16;
      for (let i = 0; i < snap.beatCount && dotStart + i * dotStep < layout.controls.replay.x - 12; i++) {
        const isCur = i === snap.beatIndex;
        const isDone = i < snap.beatIndex;
        r.circle(dotStart + i * dotStep, cy, isCur ? 4.5 : 3, isCur ? P.brass : isDone ? P.jade : '#544a58');
      }
    }
  }

  const btnFont = isNarrow ? 14 : 13;
  drawBtn(r, layout.controls.replay, ui, hit, 'scene-play:replay', '重看', {
    quiet: true,
    size: btnFont,
    run: () => callbacks.onReplay?.(),
  });
  drawBtn(r, layout.controls.skip, ui, hit, 'scene-play:skip', '跳过', {
    quiet: true,
    size: btnFont,
    run: () => callbacks.onSkip?.(),
  });
  drawBtn(r, layout.controls.reveal, ui, hit, 'scene-play:reveal', '显示整句', {
    quiet: true, size: btnFont, run: () => callbacks.onReveal?.(),
  });
  const advLabel = !snap.isLastPage
    ? `下一页 (${snap.pageIndex + 1}/${snap.pageCount})`
    : snap.isLastBeat
    ? '继续'
    : '下一句';
  drawBtn(r, layout.controls.advance, ui, hit, 'scene-play:advance', advLabel, {
    chosen: snap.pageFullyRevealed,
    accent: snap.presentationStyle === 'thought' ? 'teal' : null,
    size: isNarrow ? 14 : 13,
    run: () => callbacks.onAdvance?.(),
  });

  return { snap, layout };
}

// ============================================================================
// Mobile Portrait Rotate Prompt (Single-Canvas Only, Zero DOM, Input-Blocked)
// ============================================================================

export function isMobilePortraitRotateBlocked(viewportBounds, { isTouchMobile = false, isV04Scene = false } = {}) {
  if (!isV04Scene || !isTouchMobile || !viewportBounds) return false;
  const w = Number(viewportBounds.w ?? viewportBounds.width ?? 0);
  const h = Number(viewportBounds.h ?? viewportBounds.height ?? 0);
  if (w <= 0 || h <= 0) return false;
  return h > w;
}

export function drawMobilePortraitRotateOverlay(r, viewportBounds, snap, hit) {
  if (!r || !viewportBounds) return null;
  const b = rr(viewportBounds.x ?? 0, viewportBounds.y ?? 0, viewportBounds.w, viewportBounds.h);
  r.rect(b.x, b.y, b.w, b.h, '#110f18', 0.94);

  // Passive full-screen blocker: intercepts all touch/pointer input while portrait, zero game actions!
  hit?.({
    ...b,
    id: 'rotate-guard:backdrop',
    label: '请旋转屏幕至横屏继续',
    kind: 'rotate-guard',
    hidden: true,
    tabSkip: true,
    run: () => {},
  });

  const cardW = Math.min(b.w - 32, 320);
  const cardH = 204;
  const card = rr(Math.round(b.x + (b.w - cardW) / 2), Math.round(b.y + (b.h - cardH) / 2), cardW, cardH);
  drawPixelNineSliceBox(r, card, {
    fillColor: BUBBLE_PALETTE.speechFill,
    trimColor: BUBBLE_PALETTE.speechTrim,
    borderColor: BUBBLE_PALETTE.speechBorder,
    alpha: 1,
    cornerStyle: 'speech',
    pixelSize: 2,
  });

  // Simple pixel phone-rotate icon
  const cx = card.x + Math.round(card.w / 2);
  const iy = card.y + 38;
  r.outline(cx - 26, iy - 12, 18, 28, '#5a5060', 2);
  r.line(cx - 2, iy + 2, cx + 10, iy + 2, '#1f1c29', 2);
  r.line(cx + 6, iy - 3, cx + 10, iy + 2, '#1f1c29', 2);
  r.line(cx + 6, iy + 7, cx + 10, iy + 2, '#1f1c29', 2);
  r.outline(cx + 16, iy - 6, 30, 18, '#1f1c29', 2);
  r.rect(cx + 42, iy - 2, 2, 10, '#1f1c29');

  f(r, '请横屏继续对话', cx, card.y + 84, {
    size: 19,
    color: BUBBLE_PALETTE.speechText,
    weight: 760,
    align: 'center',
    maxWidth: card.w - 28,
  });
  f(r, '将手机旋转为横屏后自动恢复当前拍次', cx, card.y + 116, {
    size: 14,
    color: '#4a4354',
    weight: 540,
    align: 'center',
    maxWidth: card.w - 32,
    lineHeight: 20,
    maxLines: 2,
  });
  if (snap) {
    f(r, `已暂留：第 ${snap.beatIndex + 1} / ${snap.beatCount} 句`, cx, card.y + 166, {
      size: 14,
      color: '#255a66',
      weight: 700,
      align: 'center',
      maxWidth: card.w - 28,
      maxLines: 1,
    });
  }
  return { card, blocked: true };
}

// ============================================================================
// Recent Clue Full-Text Modal (Keyboard & Touch Accessible, Single-Canvas)
// ============================================================================

export function v04RecentClueModalLayout(bounds, text = '', { scrollY = 0, measure = null } = {}) {
  const narrow = isNarrowViewport(bounds);
  const pad = narrow ? 16 : 48;
  const panelW = narrow ? Math.min(bounds.w - pad * 2, 740) : Math.min(bounds.w - pad * 2, 820);
  const panelH = narrow ? Math.min(bounds.h - pad * 2, 344) : Math.min(bounds.h - pad * 2, 520);
  const panel = rr(
    Math.round(bounds.x + (bounds.w - panelW) / 2),
    Math.round(bounds.y + (bounds.h - panelH) / 2),
    panelW,
    panelH
  );
  const headerH = narrow ? 54 : 60;
  const footerH = narrow ? 56 : 58;
  const closeW = narrow ? 96 : 104;
  const closeH = narrow ? 44 : 38;
  const closeBtn = rr(
    panel.x + panel.w - closeW - 14,
    panel.y + Math.floor((headerH - closeH) / 2),
    closeW,
    closeH
  );
  const bottomCloseBtn = rr(
    panel.x + panel.w - 144 - 14,
    panel.y + panel.h - (narrow ? 48 : 48),
    144,
    narrow ? 44 : 38
  );
  const bodyRect = rr(panel.x + 18, panel.y + headerH + 8, panel.w - 36, Math.max(60, panel.h - headerH - footerH - 16));
  const fontSize = narrow ? 16 : 18;
  const lineHeight = narrow ? 24 : 28;
  const lines = wrapBubbleText(text, bodyRect.w - 24, fontSize, { weight: 500, measure });
  const contentH = lines.length * lineHeight + 24;
  const maxScroll = Math.max(0, contentH - bodyRect.h);
  const clampedScrollY = clamp(scrollY, 0, maxScroll);
  const scrollUpBtn = maxScroll > 0 ? rr(panel.x + 14, bottomCloseBtn.y, narrow ? 84 : 88, narrow ? 44 : 38) : null;
  const scrollDownBtn = maxScroll > 0 ? rr(panel.x + 14 + (narrow ? 92 : 96), bottomCloseBtn.y, narrow ? 84 : 88, narrow ? 44 : 38) : null;

  return {
    mode: narrow ? 'narrow' : 'desktop',
    panel,
    closeBtn,
    bottomCloseBtn,
    scrollUpBtn,
    scrollDownBtn,
    bodyRect,
    lines,
    fontSize,
    lineHeight,
    scrollY: clampedScrollY,
    maxScroll,
  };
}

export function drawV04RecentClueModal(
  r,
  bounds,
  text,
  ui = {},
  hit,
  { scrollY = 0, title = '最近线索 · 全文记录', returnLabel = '返回现场', callbacks = {} } = {}
) {
  const layout = v04RecentClueModalLayout(bounds, text, {
    scrollY,
    measure: typeof r?.measure === 'function' ? r.measure : null,
  });
  const isNarrow = layout.mode === 'narrow';
  r.rect(bounds.x, bounds.y, bounds.w, bounds.h, '#0d0b12', 0.72);
  hit?.({
    ...bounds,
    id: 'recent-clue-modal:backdrop',
    label: '关闭全文',
    kind: 'modal-backdrop',
    hidden: true,
    tabSkip: true,
    run: () => callbacks.onClose?.(),
  });

  const p = layout.panel;
  r.rect(p.x + 6, p.y + 8, p.w, p.h, '#08070d', 0.72);
  fill(r, p, '#24202e', 0.98);
  stroke(r, p, P.brass, 2);
  trimCorners(r, p, P.brass, 2.5, 14);
  f(r, title || '最近线索 · 全文记录', p.x + 20, p.y + (isNarrow ? 15 : 18), {
    size: isNarrow ? 18 : 22,
    color: P.pale,
    weight: 740,
    maxWidth: layout.closeBtn.x - p.x - 28,
    maxLines: 1,
  });
  r.rect(p.x + 16, p.y + (isNarrow ? 54 : 60), p.w - 32, 1, P.cut);

  fill(r, layout.bodyRect, '#1a1824', 0.96);
  stroke(r, layout.bodyRect, P.cut, 1);
  if (typeof r.pushClip === 'function') {
    r.pushClip(layout.bodyRect.x + 2, layout.bodyRect.y + 2, layout.bodyRect.w - 4, layout.bodyRect.h - 4);
  }
  layout.lines.forEach((ln, idx) => {
    const ly = layout.bodyRect.y + 10 + idx * layout.lineHeight - layout.scrollY;
    if (ly + layout.lineHeight < layout.bodyRect.y || ly > layout.bodyRect.y + layout.bodyRect.h) return;
    f(r, ln, layout.bodyRect.x + 12, ly, {
      size: layout.fontSize,
      color: P.pale,
      weight: 500,
      maxWidth: layout.bodyRect.w - 20,
      lineHeight: layout.lineHeight,
      maxLines: 1,
    });
  });
  if (typeof r.popClip === 'function') r.popClip();

  drawBtn(r, layout.closeBtn, ui, hit, 'recent-clue:close', '关闭', {
    quiet: true,
    size: isNarrow ? 14 : 14,
    run: () => callbacks.onClose?.(),
  });
  if (layout.scrollUpBtn) {
    drawBtn(r, layout.scrollUpBtn, ui, hit, 'recent-clue:scroll-up', '上翻', {
      quiet: true,
      disabled: layout.scrollY <= 0,
      size: 14,
      run: () => callbacks.onScroll?.(-layout.lineHeight * 3),
    });
  }
  if (layout.scrollDownBtn) {
    drawBtn(r, layout.scrollDownBtn, ui, hit, 'recent-clue:scroll-down', '下翻', {
      quiet: true,
      disabled: layout.scrollY >= layout.maxScroll,
      size: 14,
      run: () => callbacks.onScroll?.(layout.lineHeight * 3),
    });
  }
  drawBtn(r, layout.bottomCloseBtn, ui, hit, 'recent-clue:done', returnLabel || '返回现场', {
    chosen: true,
    size: isNarrow ? 15 : 15,
    run: () => callbacks.onClose?.(),
  });

  return layout;
}

// ============================================================================
// 4. Clue Board Model, Pure Layout & WebGL Renderer
// ============================================================================

export function isPromptDrivenBoard(board) {
  return Boolean(
    board &&
      Array.isArray(board.lanes) &&
      board.lanes.some(l => l && typeof l === 'object' && Object.prototype.hasOwnProperty.call(l, 'prompt'))
  );
}

export function defaultSelectedCardId(board) {
  if (!board) return null;
  if (isPromptDrivenBoard(board)) return null;
  if (Array.isArray(board.leads) && board.leads.length > 0) {
    const lastLead = board.leads[board.leads.length - 1];
    if (lastLead?.anchor?.cardId) return lastLead.anchor.cardId;
  }
  if (Array.isArray(board.cards) && board.cards.length > 0) {
    return board.cards[board.cards.length - 1].id;
  }
  return null;
}

export function createInitialBoardDialogState(investigation) {
  const board = investigation?.board ?? null;
  return {
    kind: 'journal',
    boardMode: true,
    laneFilter: 'all',
    narrowLaneId: null,
    narrowSubView: 'board',
    cardScrollY: 0,
    detailScrollY: 0,
    selectedCardId: defaultSelectedCardId(board),
    selectedLinkId: null,
    expandedStacks: [],
    pageByLane: {},
    selectedIdentifyId: null,
  };
}

const PROMPT_BOARD_REPRESENTATIVE_LIMIT = 3;

function partitionLaneStacks(stacks, laneLead, linkCountByCard, maxCount = PROMPT_BOARD_REPRESENTATIVE_LIMIT) {
  if (!Array.isArray(stacks) || stacks.length <= maxCount) {
    return { primaryStacks: Array.isArray(stacks) ? [...stacks] : [], extraStacks: [] };
  }
  const scored = stacks.map((stack, idx) => {
    const isLeadAnchor = Boolean(
      laneLead?.anchor?.cardId && stack.cards.some(c => c.id === laneLead.anchor.cardId)
    );
    const isLatest = idx === stacks.length - 1;
    const linkDegree = stack.cards.reduce((acc, c) => acc + (linkCountByCard.get(c.id) ?? 0), 0);
    const stackBonus =
      (stack.cards.length > 1 ? 30 : 0) + (stack.cards.some(c => c.sections.length > 0) ? 25 : 0);
    const recency = (idx / Math.max(1, stacks.length)) * 10;
    const score =
      (isLeadAnchor ? 1000 : 0) +
      (isLatest ? 120 : 0) +
      Math.min(linkDegree, 8) * 15 +
      stackBonus +
      recency;
    return { idx, score };
  });
  scored.sort((a, b) => b.score - a.score || b.idx - a.idx);
  const picked = new Set(scored.slice(0, maxCount).map(s => s.idx));
  return {
    primaryStacks: stacks.filter((_, idx) => picked.has(idx)),
    extraStacks: stacks.filter((_, idx) => !picked.has(idx)),
  };
}

function isLaneMoreExpanded(laneId, expandedSet, uiState = {}) {
  if (expandedSet.has(`more:${laneId}`)) return true;
  const extra = uiState.expandedMoreLanes ?? uiState.expandedLanes;
  if (Array.isArray(extra)) return extra.includes(laneId);
  if (extra instanceof Set) return extra.has(laneId);
  if (extra && typeof extra === 'object') return Boolean(extra[laneId]);
  return false;
}

function isAcquiredBoardCard(boardModel, card) {
  if (!boardModel || !card || typeof card.id !== 'string' || !boardModel.cardsById?.has(card.id)) return false;
  if (boardModel.acquiredCardIds instanceof Set) return boardModel.acquiredCardIds.has(card.id);
  return true;
}

export function composeBoardCardFullText(boardModel, card) {
  if (!isAcquiredBoardCard(boardModel, card)) return '';
  const parts = [];
  if (card.sourceLabel) parts.push(`来源：${card.sourceLabel}`);
  const body = (boardModel.evidenceTextById?.get(card.id) || card.summary || '').trim();
  if (body) parts.push(body);
  if (Array.isArray(card.sections)) {
    for (const sec of card.sections) {
      if (!sec) continue;
      const label = String(sec.label ?? '').trim();
      const text = String(sec.text ?? '').trim();
      if (label && text) parts.push(`${label}：${text}`);
      else if (label || text) parts.push(label || text);
    }
  }
  if (card.keywords?.length) parts.push('关键词：' + card.keywords.join('、'));
  for (const link of boardModel.links ?? []) {
    const other = link.from.cardId === card.id ? link.to : link.to.cardId === card.id ? link.from : null;
    if (!other || !isAcquiredBoardCard(boardModel, boardModel.cardsById.get(other.cardId))) continue;
    parts.push(`相关材料：${boardModel.cardsById.get(other.cardId).title}（${link.label}）`);
  }
  return parts.join('\n');
}

function drawBoardDetailFullBtn(r, rect, ui, hit, card, callbacks, size = 12) {
  if (!rect || !card) return;
  drawBtn(r, rect, ui, hit, 'board:detail-full', '查看全文', {
    accent: 'teal',
    size,
    run: () => callbacks.onOpenFullText?.(card),
  });
}

/**
 * Build a strictly read-only Clue Board view model from `investigation` (v1) + runtime context.
 * Works identically on the 3 S0 fixtures (`test/fixtures/v04-investigation.json`) AND live engine views.
 */
export function buildInvestigationBoardModel(rawInvestigation, runtime = {}) {
  const inv = normalizeInvestigationV1(rawInvestigation);
  if (!inv) return null;
  const board = inv.board;

  const promptMode = board.lanes.some(l => Object.prototype.hasOwnProperty.call(l, 'prompt'));
  const promptByLane = new Map();
  for (const lane of board.lanes) {
    if (lane.prompt) {
      promptByLane.set(lane.id, lane.prompt);
    }
  }

  const cardsById = new Map(board.cards.map(c => [c.id, c]));
  const stacksByLane = new Map();
  for (const lane of board.lanes) {
    stacksByLane.set(lane.id, []);
  }

  // Group cards by (lane, stackId) preserving backend card order
  for (const card of board.cards) {
    const laneStacks = stacksByLane.get(card.lane);
    if (!laneStacks) continue;
    let stack = laneStacks.find(s => s.stackId === card.stackId);
    if (!stack) {
      stack = {
        key: `${card.lane}:${card.stackId}`,
        lane: card.lane,
        stackId: card.stackId,
        source: card.source,
        sourceLabel: card.sourceLabel,
        cards: [],
      };
      laneStacks.push(stack);
    }
    stack.cards.push(card);
  }

  const leadByLane = new Map();
  for (const lead of board.leads) {
    if (!leadByLane.has(lead.lane)) {
      leadByLane.set(lead.lane, lead);
    }
  }

  const linkCountByCard = new Map();
  for (const lk of board.links) {
    linkCountByCard.set(lk.from.cardId, (linkCountByCard.get(lk.from.cardId) ?? 0) + 1);
    linkCountByCard.set(lk.to.cardId, (linkCountByCard.get(lk.to.cardId) ?? 0) + 1);
  }

  const lanePartitionByLane = new Map();
  for (const lane of board.lanes) {
    const laneStacks = stacksByLane.get(lane.id) ?? [];
    lanePartitionByLane.set(
      lane.id,
      partitionLaneStacks(laneStacks, leadByLane.get(lane.id) ?? null, linkCountByCard, PROMPT_BOARD_REPRESENTATIVE_LIMIT)
    );
  }

  // Unique sources strictly deduplicated by `card.source`
  const uniqueSources = new Set(board.cards.map(c => c.source));
  const factCount = board.cards.filter(c => c.kind === 'fact').length;
  const claimCount = board.cards.filter(c => c.kind === 'claim').length;

  // Bind ONLY real public `identify` or `entry === 'case-file'` actions from runtime `view.actions` (disabled in prompt-driven read-only mode)
  const runtimeHotspots = Array.isArray(runtime.hotspots) ? runtime.hotspots : null;
  const runtimeIdentity = runtime.v03Identity ?? runtime.identity ?? null;
  const rawCandidates = Array.isArray(runtimeIdentity?.candidates) ? runtimeIdentity.candidates : [];
  const caseFileCandidates = rawCandidates
    .filter(c => c && typeof c === 'object' && typeof c.id === 'string' && c.id)
    .map(c => ({
      id: c.id,
      label: String(c.label ?? c.name ?? c.id),
      detail: String(c.detail ?? ''),
    }));
  const rawIdentifyActions =
    !promptMode && Array.isArray(runtime.actions)
      ? runtime.actions
          .filter(a => a && (a.v03Type === 'identify' || a.type === 'identify' || a.entry === 'case-file'))
          .map(a => {
            const spot = runtimeHotspots
              ? runtimeHotspots.find(
                  h =>
                    h &&
                    ((Array.isArray(h.actions) &&
                      h.actions.some(act => (typeof act === 'string' ? act === a.id : act?.id === a.id))) ||
                      (a.target && h.id === a.target))
                ) ?? null
              : null;
            if (runtimeHotspots && a.entry !== 'case-file' && !spot) return null;
            const matchedCandidate =
              caseFileCandidates.find(
                c =>
                  a.v03Args?.suspectId === c.id ||
                  a.args?.suspectId === c.id ||
                  (typeof a.id === 'string' && a.id.endsWith(`-${c.id}`)) ||
                  (typeof a.label === 'string' && c.label && a.label.includes(c.label))
              ) ?? null;
            const targetHotspotLabel =
              matchedCandidate?.label ||
              spot?.label ||
              a.targetHotspotLabel ||
              a.targetLabel ||
              a.meta?.target ||
              a.label;
            return {
              ...a,
              candidateId: matchedCandidate?.id ?? a.v03Args?.suspectId ?? a.args?.suspectId ?? null,
              candidateLabel: matchedCandidate?.label ?? null,
              targetHotspotId: spot?.id ?? a.target ?? null,
              targetHotspotLabel,
            };
          })
          .filter(Boolean)
      : [];
  const hasCaseFileActions = rawIdentifyActions.some(a => a.entry === 'case-file');
  const caseFileMode = Boolean(!promptMode && hasCaseFileActions && caseFileCandidates.length > 0);
  const identifyActions = caseFileMode
    ? caseFileCandidates
        .map(c => rawIdentifyActions.find(a => a.entry === 'case-file' && a.candidateId === c.id) ?? null)
        .filter(Boolean)
    : rawIdentifyActions;

  const hasRuntimeEvidence = Array.isArray(runtime.evidence);
  const runtimeEvidence = hasRuntimeEvidence ? runtime.evidence : [];
  const acquiredCardIds = hasRuntimeEvidence
    ? new Set(runtimeEvidence.filter(ev => ev && typeof ev.id === 'string' && cardsById.has(ev.id)).map(ev => ev.id))
    : null;
  const identityProofFacts = runtimeEvidence
    .filter(ev => ev && typeof ev.id === 'string' && Array.isArray(ev.capabilities) && ev.capabilities.includes('identity'))
    .map(ev => ({
      id: ev.id,
      title: String(ev.title ?? ev.label ?? ev.id),
      source: ev.source ?? null,
      sourceLabel: String(ev.sourceLabel ?? ev.source ?? ''),
    }));
  const minSources = Number.isSafeInteger(runtimeIdentity?.minSources) ? runtimeIdentity.minSources : null;
  const incorrectCost = Number.isSafeInteger(runtimeIdentity?.incorrectCost) ? runtimeIdentity.incorrectCost : null;

  const identityConfirmed = !!(runtime.v03Identity?.confirmed ?? runtime.identity?.confirmed);
  const verifiedSources = Array.isArray(runtime.v03Identity?.verifiedSources)
    ? [...runtime.v03Identity.verifiedSources]
    : Array.isArray(runtime.identity?.verifiedSources)
    ? [...runtime.identity.verifiedSources]
    : [];
  const verifiedSourceLabels = verifiedSources.map(srcId => {
    const matchCard =
      board.cards.find(c => c.source === srcId && c.lane === 'identity' && c.keywords.includes('身份')) ??
      board.cards.find(c => c.source === srcId);
    return matchCard?.sourceLabel || srcId;
  });

  const evidenceTextEntries =
    runtime.showEvidenceText === false
      ? []
      : runtimeEvidence
          .filter(ev => ev && typeof ev.id === 'string' && cardsById.has(ev.id) && typeof ev.text === 'string' && ev.text.trim())
          .map(ev => [ev.id, ev.text.trim()]);

  return {
    version: 1,
    promptMode,
    caseFileMode,
    caseFileCandidates,
    identityProofFacts,
    evidenceTextById: evidenceTextEntries.length ? new Map(evidenceTextEntries) : null,
    acquiredCardIds,
    minSources,
    incorrectCost,
    lanes: board.lanes,
    cards: board.cards,
    cardsById,
    stacksByLane,
    lanePartitionByLane,
    links: board.links,
    leads: board.leads,
    leadByLane,
    promptByLane,
    uniqueSourceCount: uniqueSources.size,
    factCount,
    claimCount,
    position: runtime.position ?? null,
    areaName: runtime.areaName ?? runtime.position ?? '',
    elapsed: runtime.elapsed ?? null,
    parTime: runtime.parTime ?? null,
    timeLimit: runtime.timeLimit ?? null,
    identifyActions,
    identityConfirmed,
    verifiedSources,
    verifiedSourceLabels,
    canReplay: !!runtime.canReplay,
    replayRevision: runtime.replayRevision ?? null,
  };
}

function buildLaneVisibleEntries(stacks, expandedSet) {
  const entries = [];
  for (const stack of stacks) {
    const isMulti = stack.cards.length > 1;
    const expanded = isMulti && expandedSet.has(stack.key);
    if (!expanded) {
      // Top card of stack (latest card in stack or first card; prefer primary non-derived card if present, else first)
      const primary = stack.cards.find(c => !c.derivedFrom) ?? stack.cards[0];
      entries.push({
        entryId: `stack:${stack.key}`,
        stack,
        card: primary,
        memberCards: stack.cards,
        isStackCollapsed: isMulti,
        isStackExpandedMember: false,
        stackIndex: 0,
        stackTotal: stack.cards.length,
      });
    } else {
      stack.cards.forEach((card, idx) => {
        entries.push({
          entryId: `card:${card.id}`,
          stack,
          card,
          memberCards: [card],
          isStackCollapsed: false,
          isStackExpandedMember: true,
          stackIndex: idx,
          stackTotal: stack.cards.length,
        });
      });
    }
  }
  return entries;
}

/**
 * Pure non-overlapping geometry for the v0.4 Clue Board (`1440×810`).
 * Zero DOM dependency — verifiable directly in Node unit tests across all 3 S0 fixtures and synthetic cases.
 */
export function v04BoardLayout(sceneBounds, boardModel, uiState = {}) {
  if (isNarrowViewport(sceneBounds)) {
    return v04NarrowBoardLayout(sceneBounds, boardModel, uiState);
  }
  const isPromptMode = Boolean(boardModel.promptMode);
  const panel = rr(
    sceneBounds.x + 36,
    sceneBounds.y + 24,
    sceneBounds.w - 72,
    sceneBounds.h - 48
  );
  const headerRect = rr(panel.x, panel.y, panel.w, 64);

  const laneFilter = uiState.laneFilter || 'all';
  const expandedSet = new Set(
    Array.isArray(uiState.expandedStacks)
      ? uiState.expandedStacks
      : uiState.expandedStacks instanceof Set
      ? uiState.expandedStacks
      : []
  );
  const pageByLane = uiState.pageByLane ?? {};

  // Header controls
  const closeBtn = rr(panel.x + panel.w - 132, panel.y + 14, 114, 36);
  const replayBtn = boardModel.canReplay
    ? rr(closeBtn.x - 126, panel.y + 14, 116, 36)
    : null;

  const filterButtons = [];
  const filters = [
    { id: 'all', label: '全部线索' },
    ...boardModel.lanes.map(l => ({
      id: l.id,
      label: `${l.label} (${boardModel.cards.filter(c => c.lane === l.id).length})`,
    })),
  ];
  let fx = panel.x + 486;
  for (const flt of filters) {
    const fw = clamp(chipWidth(flt.label, 13, 24, 96, 152), 96, 152);
    const maxRight = (replayBtn ? replayBtn.x : closeBtn.x) - 12;
    if (fx + fw <= maxRight) {
      filterButtons.push({ ...flt, rect: rr(fx, panel.y + 16, fw, 32) });
      fx += fw + 8;
    }
  }

  // Selected card (promptMode defaults to null/wireless; legacy mode falls back to defaultSelectedCardId)
  const selectedCardId =
    uiState.selectedCardId && boardModel.cardsById.has(uiState.selectedCardId)
      ? uiState.selectedCardId
      : isPromptMode
      ? null
      : defaultSelectedCardId(boardModel);
  const selectedCard = selectedCardId ? boardModel.cardsById.get(selectedCardId) ?? null : null;
  const selectedCardText = boardModel.evidenceTextById?.get(selectedCardId) || null;

  // Swimlanes area
  const lanesTop = panel.y + 72;
  const lanesH = 488;
  const innerX = panel.x + 20;
  const innerW = panel.w - 40;
  const visibleLanes =
    laneFilter === 'all'
      ? boardModel.lanes
      : boardModel.lanes.filter(l => l.id === laneFilter);

  const laneLayouts = [];
  const cardGeomById = new Map(); // maps card.id -> { rect, keywordRects, isCollapsedProxy, laneId, entry }

  // Legacy boards have no relationship pane. Reserve their own rows below the cards.
  const linkShelf = new Map();
  let shelfX = 0, shelfRow = 0;
  if (!isPromptMode) for (const link of boardModel.links) {
    const width = chipWidth(link.label, 11, 18, 72, innerW - 24);
    if (shelfX && shelfX + width > innerW - 24) { shelfX = 0; shelfRow++; }
    linkShelf.set(link.id, rr(innerX + 12 + shelfX, shelfRow * 26, width, 22));
    shelfX += width + 6;
  }
  const shelfHeight = linkShelf.size ? (shelfRow + 1) * 26 : 0;
  for (const box of linkShelf.values()) box.y += lanesTop + lanesH - shelfHeight - 4;

  const gutterW = visibleLanes.length === 2 ? 68 : 0;
  const laneW =
    visibleLanes.length === 1
      ? innerW
      : Math.floor((innerW - gutterW * (visibleLanes.length - 1)) / Math.max(1, visibleLanes.length));

  const allLinkedEndpoints = new Set();
  for (const lk of boardModel.links) {
    allLinkedEndpoints.add(`${lk.from.cardId}::${lk.from.keyword}`);
    allLinkedEndpoints.add(`${lk.to.cardId}::${lk.to.keyword}`);
  }
  const leadAnchors = new Set(boardModel.leads.map(ld => `${ld.anchor.cardId}::${ld.anchor.keyword}`));

  visibleLanes.forEach((lane, laneIdx) => {
    const lx = innerX + laneIdx * (laneW + gutterW);
    const laneRect = rr(lx, lanesTop, laneW, lanesH);
    const laneHeaderRect = rr(lx + 1, lanesTop + 1, laneW - 2, 34);

    const lead = boardModel.leadByLane.get(lane.id) ?? null;
    const prompt = isPromptMode ? boardModel.promptByLane?.get(lane.id) ?? null : null;
    const promptRect = isPromptMode && prompt ? rr(lx + 10, lanesTop + 40, laneW - 20, 94) : null;
    const leadRect = isPromptMode
      ? lead && promptRect
        ? promptRect
        : null
      : lead
      ? rr(lx + 10, lanesTop + 40, laneW - 20, 70)
      : null;

    const stacks = boardModel.stacksByLane.get(lane.id) ?? [];
    const partition = isPromptMode
      ? boardModel.lanePartitionByLane?.get(lane.id) ?? { primaryStacks: stacks, extraStacks: [] }
      : { primaryStacks: stacks, extraStacks: [] };
    const extraStacks = partition.extraStacks ?? [];
    const extraCardCount = extraStacks.reduce((acc, s) => acc + s.cards.length, 0);
    const moreExpanded =
      isPromptMode && extraStacks.length > 0 && isLaneMoreExpanded(lane.id, expandedSet, uiState);
    const activeStacks = isPromptMode && !moreExpanded ? partition.primaryStacks : stacks;
    const entries = buildLaneVisibleEntries(activeStacks, expandedSet);

    const moreToggleRect =
      isPromptMode && extraStacks.length > 0
        ? rr(lx + 10, lanesTop + lanesH - 40, laneW - 20, 32)
        : null;

    const cols =
      visibleLanes.length === 1
        ? 3
        : isPromptMode && moreExpanded && entries.length > 4
        ? 3
        : 2;
    const rows = 2;
    const perPage = cols * rows;
    const totalPages = Math.max(1, Math.ceil(entries.length / perPage));
    const page = clamp(pageByLane[lane.id] ?? 0, 0, totalPages - 1);
    const pageEntries = entries.slice(page * perPage, (page + 1) * perPage);

    const prevPageBtn = totalPages > 1 ? rr(lx + laneW - 114, lanesTop + 5, 50, 24) : null;
    const nextPageBtn = totalPages > 1 ? rr(lx + laneW - 58, lanesTop + 5, 50, 24) : null;

    const gridTop = isPromptMode
      ? promptRect
        ? promptRect.y + promptRect.h + 10
        : lanesTop + 44
      : leadRect
      ? leadRect.y + leadRect.h + 10
      : lanesTop + 44;
    const gridBottom = moreToggleRect ? moreToggleRect.y - 8 : lanesTop + lanesH - 10 - shelfHeight;
    const gridH = Math.max(120, gridBottom - gridTop);
    const compactCols = cols === 3 && visibleLanes.length > 1;
    const padX = compactCols ? 8 : 10;
    const gapX = compactCols ? 8 : 12;
    const gapY = isPromptMode ? 10 : 12;
    const cardW = Math.floor((laneW - padX * 2 - gapX * (cols - 1)) / cols);
    const cardH = Math.floor((gridH - gapY * (rows - 1)) / rows);

    const cardBoxes = [];
    pageEntries.forEach((entry, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cx = lx + padX + col * (cardW + gapX);
      const cy = gridTop + row * (cardH + gapY);
      const rect = rr(cx, cy, cardW, cardH);

      const isCompactCard = cardW < 230;
      const stackToggleRect =
        entry.isStackCollapsed || entry.isStackExpandedMember
          ? isCompactCard
            ? rr(rect.x + rect.w - 66, rect.y + 7, 58, 20)
            : rr(rect.x + rect.w - 86, rect.y + 8, 78, 22)
          : null;

      // Collect keywords (if collapsed stack, merge unique keywords of members so links still anchor cleanly)
      const kwList = [];
      const kwSeen = new Set();
      for (const mc of entry.memberCards) {
        for (const kw of mc.keywords) {
          if (!kwSeen.has(kw)) {
            kwSeen.add(kw);
            kwList.push(kw);
          }
        }
      }

      const keywordRects = [];
      const kwPadX = isCompactCard ? 10 : 12;
      let kx = rect.x + kwPadX;
      const kwH = isCompactCard ? 20 : 22;
      const kwFont = isCompactCard ? 10.5 : 12;
      let ky = Math.max(rect.y + 54, rect.y + rect.h - 2 * kwH - 10);
      for (const kw of kwList) {
        const kwW = chipWidth(kw, kwFont, isCompactCard ? 12 : 16, isCompactCard ? 36 : 44, rect.w - kwPadX * 2);
        if (kx + kwW > rect.x + rect.w - (kwPadX - 2)) {
          kx = rect.x + kwPadX;
          ky += kwH + 5;
        }
        if (ky + kwH <= rect.y + rect.h - 4) {
          const kRect = rr(kx, ky, kwW, kwH);
          const hasKnownLink = entry.memberCards.some(mc => allLinkedEndpoints.has(`${mc.id}::${kw}`));
          const isLeadAnchor = entry.memberCards.some(mc => leadAnchors.has(`${mc.id}::${kw}`));
          keywordRects.push({
            keyword: kw,
            rect: kRect,
            cx: Math.round(kRect.x + kRect.w / 2),
            cy: Math.round(kRect.y + kRect.h / 2),
            hasKnownLink,
            isLinked: isPromptMode ? false : hasKnownLink,
            isLeadAnchor,
          });
          kx += kwW + 5;
        }
      }

      const boxObj = {
        entry,
        card: entry.card,
        rect,
        stackToggleRect,
        keywordRects,
        laneId: lane.id,
        compact: isCompactCard,
      };
      cardBoxes.push(boxObj);
      for (const mc of entry.memberCards) {
        cardGeomById.set(mc.id, {
          ...boxObj,
          isCollapsedProxy: entry.isStackCollapsed && mc.id !== entry.card.id,
        });
      }
    });

    laneLayouts.push({
      lane,
      rect: laneRect,
      headerRect: laneHeaderRect,
      prompt,
      promptRect,
      lead,
      leadRect,
      moreToggleRect,
      moreExpanded,
      primaryStackCount: partition.primaryStacks.length,
      extraStackCount: extraStacks.length,
      extraCardCount,
      extraPreviewTitles: extraStacks.map(s => (s.cards.find(c => !c.derivedFrom) ?? s.cards[0])?.title).filter(Boolean),
      cardBoxes,
      page,
      totalPages,
      prevPageBtn,
      nextPageBtn,
      totalCardCount: boardModel.cards.filter(c => c.lane === lane.id).length,
      totalStackCount: stacks.length,
    });
  });

  // In promptMode: default wireless; show ONLY existing local links & labels of the selected keyword evidence card
  let activeSelectedCardIds = new Set();
  let activeLocalLinks = [];
  if (isPromptMode && selectedCard) {
    const selectedGeom = cardGeomById.get(selectedCard.id) ?? null;
    if (selectedGeom?.entry?.isStackCollapsed) {
      const membersWithKw = selectedGeom.entry.memberCards.filter(mc => mc.keywords.length > 0);
      if (membersWithKw.length > 0) {
        activeSelectedCardIds = new Set(selectedGeom.entry.memberCards.map(mc => mc.id));
      }
    } else if (selectedCard.keywords.length > 0) {
      activeSelectedCardIds = new Set([selectedCard.id]);
    }
    if (activeSelectedCardIds.size > 0) {
      activeLocalLinks = boardModel.links.filter(
        lk => activeSelectedCardIds.has(lk.from.cardId) || activeSelectedCardIds.has(lk.to.cardId)
      );
      const activeEndpoints = new Set();
      for (const lk of activeLocalLinks) {
        activeEndpoints.add(`${lk.from.cardId}::${lk.from.keyword}`);
        activeEndpoints.add(`${lk.to.cardId}::${lk.to.keyword}`);
      }
      for (const ll of laneLayouts) {
        for (const cb of ll.cardBoxes) {
          for (const kw of cb.keywordRects) {
            kw.isLinked = cb.entry.memberCards.some(mc => activeEndpoints.has(`${mc.id}::${kw.keyword}`));
          }
        }
      }
    }
  }

  // Link geometries strictly from boardModel.links (local-only in promptMode, full in legacy mode)
  const linkGeoms = [];
  const gutterCenterX = visibleLanes.length === 2 ? Math.round(innerX + laneW + gutterW / 2) : null;
  const linksForCanvas = isPromptMode ? activeLocalLinks : boardModel.links;

  linksForCanvas.forEach((link, idx) => {
    const fromGeom = cardGeomById.get(link.from.cardId);
    const toGeom = cardGeomById.get(link.to.cardId);
    if (!fromGeom || !toGeom) return;
    if (isPromptMode && fromGeom.entry.entryId === toGeom.entry.entryId) return;

    const fromKw =
      fromGeom.keywordRects.find(k => k.keyword === link.from.keyword) ??
      fromGeom.keywordRects[0] ?? {
        cx: Math.round(fromGeom.rect.x + fromGeom.rect.w / 2),
        cy: Math.round(fromGeom.rect.y + fromGeom.rect.h - 20),
      };
    const toKw =
      toGeom.keywordRects.find(k => k.keyword === link.to.keyword) ??
      toGeom.keywordRects[0] ?? {
        cx: Math.round(toGeom.rect.x + toGeom.rect.w / 2),
        cy: Math.round(toGeom.rect.y + toGeom.rect.h - 20),
      };

    const crossLane = fromGeom.laneId !== toGeom.laneId;
    const p1 = { x: fromKw.cx, y: fromKw.cy };
    const p2 = { x: toKw.cx, y: toKw.cy };
    let points;
    if (crossLane && gutterCenterX != null) {
      const gx = gutterCenterX + ((idx % 3) - 1) * 8;
      points = [p1, { x: gx, y: p1.y }, { x: gx, y: p2.y }, p2];
    } else {
      const mx = Math.round((p1.x + p2.x) / 2);
      points = [p1, { x: mx, y: p1.y }, { x: mx, y: p2.y }, p2];
    }

    linkGeoms.push({
      link,
      crossLane,
      points,
      labelRect: linkShelf.get(link.id) ?? null,
    });
  });

  // Bottom strip: full-width Detail + Local Links in promptMode; Detail (left) + Identity Submission (right) in legacy mode
  const bottomY = lanesTop + lanesH + 10;
  const bottomH = panel.y + panel.h - bottomY - 14;
  const identityW = 438;
  const bottomGap = 12;
  const detailW = isPromptMode ? innerW : innerW - identityW - bottomGap;
  const detailBox = rr(innerX, bottomY, detailW, bottomH);
  const identityBox = isPromptMode ? null : rr(detailBox.x + detailBox.w + bottomGap, bottomY, identityW, bottomH);

  let detailMainBox = detailBox;
  let detailLinksBox = null;
  let clearSelectionBtn = null;
  let detailLinkRows = [];
  if (isPromptMode) {
    const linksColW = clamp(Math.floor(detailBox.w * 0.31), 340, 420);
    detailMainBox = rr(detailBox.x, detailBox.y, detailBox.w - linksColW - 12, detailBox.h);
    detailLinksBox = rr(detailMainBox.x + detailMainBox.w + 12, detailBox.y, linksColW, detailBox.h);
    if (selectedCard) {
      clearSelectionBtn = rr(detailLinksBox.x + detailLinksBox.w - 94, detailLinksBox.y + 8, 84, 24);
      const maxVisibleRows = activeLocalLinks.length >= 4 ? 4 : 3;
      const rowH = maxVisibleRows === 4 ? 30 : 38;
      const rowGap = maxVisibleRows === 4 ? 4 : 6;
      const startY = detailLinksBox.y + 38;
      detailLinkRows = activeLocalLinks.slice(0, maxVisibleRows).map((lk, idx) => {
        const fromInSel = activeSelectedCardIds.has(lk.from.cardId);
        const toInSel = activeSelectedCardIds.has(lk.to.cardId);
        const otherId = fromInSel && !toInSel ? lk.to.cardId : !fromInSel && toInSel ? lk.from.cardId : lk.from.cardId === selectedCard.id ? lk.to.cardId : lk.from.cardId;
        const otherCard = boardModel.cardsById.get(otherId) ?? null;
        const otherGeom = cardGeomById.get(otherId) ?? null;
        const selGeom = cardGeomById.get(selectedCard.id) ?? null;
        const otherInSameStack = Boolean(otherGeom && selGeom && otherGeom.entry.entryId === selGeom.entry.entryId);
        const otherHiddenInMore = !otherGeom;
        return {
          link: lk,
          otherCardId: otherId,
          otherTitle: otherCard?.title ?? otherId,
          otherLane: otherCard?.lane ?? null,
          crossLane: Boolean(otherCard && otherCard.lane !== selectedCard.lane),
          otherInSameStack,
          otherHiddenInMore,
          kwPair: `#${lk.from.keyword} ↔ #${lk.to.keyword}`,
          rect: rr(detailLinksBox.x + 10, startY + idx * (rowH + rowGap), detailLinksBox.w - 20, rowH),
        };
      });
    }
  }

  // Optional full-text button & DerivedFrom jump button inside detailMainBox
  const origCard =
    selectedCard?.derivedFrom && boardModel.cardsById.has(selectedCard.derivedFrom)
      ? boardModel.cardsById.get(selectedCard.derivedFrom)
      : null;
  const detailFullBtn =
    isAcquiredBoardCard(boardModel, selectedCard) && composeBoardCardFullText(boardModel, selectedCard)
      ? rr(detailMainBox.x + detailMainBox.w - 88, detailMainBox.y + 10, 76, 26)
      : null;
  const derivedJumpBtn = origCard
    ? rr((detailFullBtn ? detailFullBtn.x - 8 : detailMainBox.x + detailMainBox.w - 12) - 182, detailMainBox.y + 10, 182, 26)
    : null;

  // Keep the selected evidence body above its read-only sections without overflowing detailMainBox.
  const hasRelatedLinksFooter = Boolean(
    !isPromptMode &&
      selectedCard &&
      !selectedCard.sections?.length &&
      boardModel.links.some(lk => lk.from.cardId === selectedCard.id || lk.to.cardId === selectedCard.id)
  );
  const footerReserve = selectedCard?.sections?.length
    ? 24
    : hasRelatedLinksFooter
    ? 46
    : selectedCard?.derivedFrom
    ? 32
    : 12;
  const rawBodyLines = selectedCardText ? estimateWrappedLines(selectedCardText, 14, detailMainBox.w - 28) : 0;
  const maxBodyLines = selectedCard?.sections?.length
    ? 2
    : Math.max(2, Math.floor((detailMainBox.h - 62 - footerReserve) / 20));
  const bodyLines = selectedCardText ? Math.min(rawBodyLines, maxBodyLines) : 0;
  const bodyLineHeight = selectedCard?.sections?.length && bodyLines >= 2 ? 18 : 20;
  let detailSectionRects = [];
  if (selectedCard?.sections?.length) {
    const secCount = selectedCard.sections.length;
    const secGap = 8;
    const secW = Math.floor((detailMainBox.w - 28 - secGap * (secCount - 1)) / secCount);
    const secY = detailMainBox.y + (bodyLines >= 2 ? 64 : 66) + bodyLines * bodyLineHeight;
    const secH = Math.max(
      48,
      Math.min(72, detailMainBox.y + detailMainBox.h - (bodyLines >= 2 ? 24 : bodyLines ? 28 : 10) - secY)
    );
    detailSectionRects = selectedCard.sections.map((section, idx) => ({
      section,
      rect: rr(detailMainBox.x + 14 + idx * (secW + secGap), secY, secW, secH),
    }));
  }

  // Identity submission controls inside identityBox (strictly omitted in promptMode)
  const isCaseFileMode = Boolean(!isPromptMode && boardModel.caseFileMode);
  const idActions = isPromptMode ? [] : boardModel.identifyActions;
  const identityProofFacts = Array.isArray(boardModel.identityProofFacts) ? boardModel.identityProofFacts : [];
  const selectedProofFact = isCaseFileMode
    ? (uiState.selectedProofId && identityProofFacts.find(f => f.id === uiState.selectedProofId)) ||
      (selectedCard && identityProofFacts.find(f => f.id === selectedCard.id)) ||
      identityProofFacts[identityProofFacts.length - 1] ||
      null
    : null;
  const selectedIdentify =
    !isPromptMode && uiState.selectedIdentifyId
      ? idActions.find(a => a.id === uiState.selectedIdentifyId) ?? null
      : null;
  const activeIdentify = isPromptMode
    ? null
    : selectedIdentify ??
      idActions.find(a => !a.disabled) ??
      idActions[0] ??
      null;
  const canSubmitIdentify = Boolean(
    !isPromptMode &&
      !boardModel.identityConfirmed &&
      selectedIdentify &&
      !selectedIdentify.disabled &&
      (!isCaseFileMode || Boolean(selectedProofFact))
  );

  const identifyTargetButtons = [];
  if (!isPromptMode && identityBox && !boardModel.identityConfirmed && idActions.length > 0) {
    const bw = Math.floor((identityBox.w - 28 - (idActions.length - 1) * 8) / idActions.length);
    idActions.forEach((act, idx) => {
      identifyTargetButtons.push({
        action: act,
        rect: rr(identityBox.x + 14 + idx * (bw + 8), identityBox.y + 56, bw, 28),
      });
    });
  }
  const proofCycleBtn =
    isCaseFileMode && identityBox && !boardModel.identityConfirmed && identityProofFacts.length > 1
      ? rr(identityBox.x + identityBox.w - 110, identityBox.y + 88, 96, 24)
      : null;
  const identifySubmitBtn =
    !isPromptMode && identityBox && !boardModel.identityConfirmed && activeIdentify
      ? rr(identityBox.x + 14, identityBox.y + identityBox.h - 42, identityBox.w - 28, 32)
      : null;

  return {
    mode: 'desktop',
    orientation: 'landscape',
    promptMode: isPromptMode,
    caseFileMode: isCaseFileMode,
    panel,
    headerRect,
    closeBtn,
    replayBtn,
    filterButtons,
    laneLayouts,
    linkGeoms,
    activeLocalLinks,
    detailBox,
    detailMainBox,
    detailLinksBox,
    detailLinkRows,
    clearSelectionBtn,
    selectedCard,
    selectedCardText,
    bodyLines,
    bodyLineHeight,
    origCard,
    detailFullBtn,
    derivedJumpBtn,
    detailSectionRects,
    identityBox,
    selectedIdentify,
    activeIdentify,
    selectedProofFact,
    proofCycleBtn,
    canSubmitIdentify,
    identifyTargetButtons,
    identifySubmitBtn,
  };
}

export function drawV04InvestigationBoard(
  r,
  boardModel,
  sceneBounds,
  ui = {},
  hit,
  uiState = {},
  callbacks = {}
) {
  if (!boardModel) return null;
  if (isNarrowViewport(sceneBounds)) {
    return drawV04NarrowInvestigationBoard(r, boardModel, sceneBounds, ui, hit, uiState, callbacks);
  }
  r.rect(sceneBounds.x, sceneBounds.y, sceneBounds.w, sceneBounds.h, '#0c0b12', 0.8);

  // Full-screen blocker first so underlying scene hotspots cannot be clicked through the board
  hit?.({
    x: sceneBounds.x,
    y: sceneBounds.y,
    w: sceneBounds.w,
    h: sceneBounds.h,
    id: 'board:backdrop',
    label: '线索板背景',
    kind: 'board-backdrop',
    hidden: true,
    tabSkip: true,
    run: () => {},
  });

  const layout = v04BoardLayout(sceneBounds, boardModel, uiState);
  const { panel } = layout;

  // Board Frame
  r.rect(panel.x + 7, panel.y + 10, panel.w, panel.h, '#08070c', 0.78);
  fill(r, panel, P.panel);
  stroke(r, panel, '#9c7350', 2);
  trimCorners(r, panel, P.brass, 3, 18);

  // Header
  f(r, '调查线索板', panel.x + 22, panel.y + 10, { size: 22, color: P.pale, weight: 760 });
  const metaParts = [
    `线索卡 ${boardModel.cards.length} 张`,
    `独立来源 ${boardModel.uniqueSourceCount} 处`,
    `事实 ${boardModel.factCount} · 说法 ${boardModel.claimCount}`,
  ];
  if (boardModel.elapsed != null) metaParts.push(`已耗 ${boardModel.elapsed} 时`);
  f(r, metaParts.join(' · '), panel.x + 22, panel.y + 39, {
    size: 13,
    color: P.note,
    maxWidth: 454,
    maxLines: 1,
  });

  const activeFilter = uiState.laneFilter || 'all';
  for (const fb of layout.filterButtons) {
    drawBtn(r, fb.rect, ui, hit, `board:lane:${fb.id}`, fb.label, {
      chosen: activeFilter === fb.id,
      quiet: activeFilter !== fb.id,
      size: 13,
      run: () => callbacks.onLaneFilter?.(fb.id),
    });
  }
  if (layout.replayBtn) {
    drawBtn(r, layout.replayBtn, ui, hit, 'board:replay-scene', '重看现场', {
      accent: 'teal',
      size: 13,
      run: () => callbacks.onReplayScene?.(),
    });
  }
  drawBtn(r, layout.closeBtn, ui, hit, 'modal-close', '返回现场', {
    quiet: true,
    size: 14,
    run: () => callbacks.onClose?.(),
  });

  r.rect(panel.x + 20, panel.y + 64, panel.w - 40, 1.5, P.cut);

  const selectedId = layout.selectedCard?.id ?? null;
  const highlightedLinkId = uiState.selectedLinkId ?? null;
  const isPromptMode = Boolean(layout.promptMode);

  for (const ll of layout.laneLayouts) {
    fill(r, ll.rect, P.laneBg);
    stroke(r, ll.rect, '#4f4044', 1.5);
  }
  // Route connections underneath the cards so they never obscure a title.
  for (const lg of layout.linkGeoms) {
    const color = highlightedLinkId === lg.link.id ? P.brass : lg.crossLane ? P.teal : P.brass;
    for (let i = 1; i < lg.points.length; i++) {
      const a = lg.points[i - 1], b = lg.points[i];
      r.line(a.x, a.y, b.x, b.y, color, 2, 0.9);
    }
  }
  for (const ll of layout.laneLayouts) {
    fill(r, ll.headerRect, '#241f2d');
    r.rect(ll.headerRect.x, ll.headerRect.y + ll.headerRect.h - 1, ll.headerRect.w, 1, '#4c3e42');
    r.rect(ll.headerRect.x + 10, ll.headerRect.y + 8, 4, 18, ll.lane.id === 'identity' ? P.jade : P.brass);
    f(r, ll.lane.label, ll.headerRect.x + 22, ll.headerRect.y + 7, {
      size: 15,
      color: ll.lane.id === 'identity' ? P.jade : P.brass,
      weight: 740,
    });
    if (isPromptMode && !ll.prompt) {
      const labelW = Math.ceil(textUnits(ll.lane.label) * 15);
      const solvedPill = rr(ll.headerRect.x + 30 + labelW, ll.headerRect.y + 6, 56, 22);
      fill(r, solvedPill, '#1d322c');
      stroke(r, solvedPill, P.jade, 1);
      f(r, '已查清', solvedPill.x + solvedPill.w / 2, solvedPill.y + 3, {
        size: 11,
        color: P.jade,
        weight: 720,
        align: 'center',
      });
    }
    const countLabel =
      isPromptMode && ll.extraStackCount > 0 && !ll.moreExpanded
        ? `共 ${ll.totalCardCount} 份材料`
        : `${ll.totalCardCount} 卡 / ${ll.totalStackCount} 源`;
    f(r, countLabel, ll.headerRect.x + ll.headerRect.w - (ll.totalPages > 1 ? 124 : 14), ll.headerRect.y + 9, {
      size: 12,
      color: P.muted,
      align: 'right',
    });

    if (ll.prevPageBtn && ll.nextPageBtn) {
      drawBtn(r, ll.prevPageBtn, ui, hit, `board:page:${ll.lane.id}:prev`, '上页', {
        quiet: true,
        disabled: ll.page <= 0,
        size: 12,
        run: () => callbacks.onPageLane?.(ll.lane.id, ll.page - 1),
      });
      drawBtn(r, ll.nextPageBtn, ui, hit, `board:page:${ll.lane.id}:next`, '下页', {
        quiet: true,
        disabled: ll.page >= ll.totalPages - 1,
        size: 12,
        run: () => callbacks.onPageLane?.(ll.lane.id, ll.page + 1),
      });
    }

    // Prompt Banner (new promptMode: question + executable hint; solved lanes omit prompt)
    if (isPromptMode && ll.prompt && ll.promptRect) {
      const pr = ll.promptRect;
      const anchorCardId = ll.lead?.anchor?.cardId ?? null;
      const anchorSelected = Boolean(anchorCardId && selectedId === anchorCardId);
      const promptBtnId = ll.lead ? `board:lead:${ll.lead.id}` : `board:prompt:${ll.lane.id}`;
      const over = Boolean(anchorCardId) && isHot(ui, promptBtnId);
      fill(r, pr, over || anchorSelected ? '#2a303e' : '#202431');
      stroke(r, pr, over || anchorSelected ? P.brass : '#c9985e', over || anchorSelected ? 2 : 1.3);
      r.rect(pr.x + 1, pr.y + 1, 5, pr.h - 2, ll.lane.id === 'identity' ? P.jade : P.brass);

      const qPill = rr(pr.x + 12, pr.y + 8, 62, 22);
      fill(r, qPill, '#3a2d24');
      stroke(r, qPill, P.brass, 1);
      f(r, '当前问题', qPill.x + qPill.w / 2, qPill.y + 3, {
        size: 11,
        color: P.brass,
        weight: 720,
        align: 'center',
      });
      const qTextX = qPill.x + qPill.w + 8;
      f(r, ll.prompt.question || ll.lane.label, qTextX, pr.y + 9, {
        size: 14,
        color: P.pale,
        weight: 720,
        maxWidth: pr.x + pr.w - qTextX - 10,
        maxLines: 1,
      });

      const hPill = rr(pr.x + 12, pr.y + 36, 62, 22);
      fill(r, hPill, '#1d3238');
      stroke(r, hPill, P.teal, 1);
      f(r, '行动提示', hPill.x + hPill.w / 2, hPill.y + 3, {
        size: 11,
        color: P.teal,
        weight: 720,
        align: 'center',
      });
      const keywordX = hPill.x + hPill.w + 8;
      if (ll.lead?.anchor?.keyword) {
        const kwText = `#${ll.lead.anchor.keyword}`;
        const kwW = chipWidth(kwText, 11, 12, 42, pr.x + pr.w - keywordX - 10);
        const kwPill = rr(keywordX, pr.y + 36, kwW, 22);
        fill(r, kwPill, '#2c2536');
        stroke(r, kwPill, P.brass, 1);
        f(r, kwText, kwPill.x + kwPill.w / 2, kwPill.y + 3, {
          size: 11,
          color: P.brass,
          weight: 700,
          align: 'center',
        });
      }
      f(r, ll.prompt.hint || ll.lead?.text || '', pr.x + 12, pr.y + 60, {
        size: 13,
        color: P.note,
        weight: 600,
        maxWidth: pr.w - 24,
        lineHeight: 15,
        maxLines: 2,
      });

      if (anchorCardId) {
        hit?.({
          ...pr,
          id: promptBtnId,
          label: ll.prompt.hint || ll.prompt.question,
          kind: 'board-lead',
          run: () => callbacks.onSelectCard?.(anchorSelected ? null : anchorCardId),
        });
      }
    } else if (!isPromptMode && ll.lead && ll.leadRect) {
      // Legacy Highlighted Lead Banner (ONLY from backend `board.leads`)
      const lr = ll.leadRect;
      const leadBtnId = `board:lead:${ll.lead.id}`;
      const over = isHot(ui, leadBtnId);
      fill(r, lr, over ? '#2d323e' : '#212532');
      stroke(r, lr, over ? P.brass : '#c9985e', over ? 2 : 1.3);
      r.rect(lr.x + 1, lr.y + 1, 5, lr.h - 2, P.brass);
      const pill = rr(lr.x + 12, lr.y + 10, 62, 22);
      fill(r, pill, '#3b2e23');
      stroke(r, pill, P.brass, 1);
      f(r, '待查提示', pill.x + pill.w / 2, pill.y + 3, { size: 11, color: P.brass, weight: 720, align: 'center' });

      const kwText = `#${ll.lead.anchor.keyword}`;
      const kwW = chipWidth(kwText, 11, 14, 46, lr.w - pill.w - 30);
      const kwPill = rr(pill.x + pill.w + 6, lr.y + 10, kwW, 22);
      fill(r, kwPill, '#1d3238');
      stroke(r, kwPill, P.teal, 1);
      f(r, kwText, kwPill.x + kwPill.w / 2, kwPill.y + 3, { size: 11, color: P.teal, weight: 700, align: 'center' });

      const textX = lr.x + 12;
      f(r, ll.lead.text, textX, lr.y + 35, {
        size: 13,
        color: P.pale,
        weight: 600,
        maxWidth: lr.w - 24,
        lineHeight: 15,
        maxLines: 2,
      });
      hit?.({
        ...lr,
        id: leadBtnId,
        label: ll.lead.text,
        kind: 'board-lead',
        run: () => callbacks.onSelectCard?.(ll.lead.anchor.cardId),
      });
    }

    if (!ll.cardBoxes.length) {
      f(r, '暂无线索。', ll.rect.x + ll.rect.w / 2, ll.rect.y + 190, {
        size: 14,
        color: P.muted,
        align: 'center',
        maxWidth: ll.rect.w - 40,
      });
      continue;
    }

    // Draw each Card / Stack Box
    for (const cb of ll.cardBoxes) {
      const { entry, card, rect: cr, compact } = cb;
      const isSelected = entry.memberCards.some(mc => mc.id === selectedId);
      const cardBtnId = `board:card:${card.id}`;
      const over = isHot(ui, cardBtnId);

      // Stacked paper layers behind collapsed same-source stack
      if (entry.isStackCollapsed) {
        r.rect(cr.x + 6, cr.y + 6, cr.w, cr.h, '#14131d', 0.9);
        stroke(r, rr(cr.x + 5, cr.y + 5, cr.w, cr.h), '#6c5a52', 1);
        r.rect(cr.x + 3, cr.y + 3, cr.w, cr.h, '#1b1925', 0.95);
        stroke(r, rr(cr.x + 3, cr.y + 3, cr.w, cr.h), '#836c5e', 1);
      }

      const accentColor = card.kind === 'claim' ? P.amber : ll.lane.id === 'identity' ? P.jade : P.teal;
      fill(r, cr, isSelected ? P.cardSel : over ? '#232032' : P.card);
      stroke(r, cr, isSelected ? P.brass : over ? accentColor : '#53454b', isSelected ? 2 : 1.2);
      r.rect(cr.x + 1, cr.y + 1, cr.w - 2, 3, accentColor);

      // Register card body click (before stack toggle so toggle sits on top)
      hit?.({
        ...cr,
        id: cardBtnId,
        label: card.title,
        kind: 'board-card',
        cardId: card.id,
        run: () => callbacks.onSelectCard?.(isPromptMode && isSelected ? null : card.id),
      });

      // Row 1: Kind badge + Source label
      const kindLabel = card.kind === 'claim' ? '说法' : '事实';
      const kb = compact ? rr(cr.x + 8, cr.y + 8, 36, 19) : rr(cr.x + 10, cr.y + 9, 42, 20);
      fill(r, kb, card.kind === 'claim' ? '#3a2926' : '#1b3138');
      stroke(r, kb, accentColor, 1);
      f(r, kindLabel, kb.x + kb.w / 2, kb.y + 2, { size: compact ? 10.5 : 11, color: accentColor, weight: 720, align: 'center' });

      const srcMaxW = (cb.stackToggleRect ? cb.stackToggleRect.x - 4 : cr.x + cr.w - 8) - (kb.x + kb.w + 6);
      f(r, card.sourceLabel, kb.x + kb.w + 6, compact ? cr.y + 10 : cr.y + 11, {
        size: compact ? 10.5 : 11,
        color: P.brass,
        weight: 600,
        maxWidth: Math.max(32, srcMaxW),
        maxLines: 1,
      });

      // Stack expand/collapse toggle button for same-source stacked cards
      if (cb.stackToggleRect) {
        const stId = `board:stack:${entry.stack.key}`;
        const stLabel = entry.isStackCollapsed
          ? compact
            ? `同源×${entry.stackTotal}`
            : `同源 ×${entry.stackTotal}`
          : compact
          ? `收起`
          : `收起 ${entry.stackIndex + 1}/${entry.stackTotal}`;
        drawBtn(r, cb.stackToggleRect, ui, hit, stId, stLabel, {
          chosen: entry.isStackExpandedMember,
          accent: 'teal',
          size: compact ? 10 : 11,
          run: () => callbacks.onToggleStack?.(entry.stack.key),
        });
      }

      // Row 2: Card Title
      f(r, card.title, cr.x + (compact ? 10 : 12), compact ? cr.y + 31 : cr.y + 34, {
        size: compact ? 13 : 15,
        color: P.pale,
        weight: 740,
        maxWidth: cr.w - (compact ? 20 : 24),
        maxLines: 1,
      });

      // Row 3: Summary
      const summaryTop = cr.y + (compact ? 51 : 56);
      const summaryBottom = cb.keywordRects[0]?.rect.y ?? cr.y + cr.h - 5;
      const summaryLines = Math.max(0, Math.min(compact ? 2 : 3, Math.floor((summaryBottom - summaryTop) / (compact ? 15 : 16))));
      f(r, card.summary, cr.x + (compact ? 10 : 12), compact ? cr.y + 51 : cr.y + 56, {
        size: compact ? 11 : 12,
        color: P.note,
        maxWidth: cr.w - (compact ? 20 : 24),
        lineHeight: compact ? 15 : 16,
        maxLines: summaryLines,
      });

      // Row 4: Keyword Chips (link endpoints)
      for (const kw of cb.keywordRects) {
        const activeLinkKw = kw.isLinked;
        const subtleLinkKw = isPromptMode && !selectedId && kw.hasKnownLink;
        const kBg = activeLinkKw
          ? '#1f3b40'
          : kw.isLeadAnchor
          ? '#3a3022'
          : subtleLinkKw
          ? '#232836'
          : '#252333';
        const kBr = activeLinkKw
          ? P.teal
          : kw.isLeadAnchor
          ? P.brass
          : subtleLinkKw
          ? '#6f7e8a'
          : '#5d5364';
        const kFg = activeLinkKw ? P.teal : kw.isLeadAnchor ? P.brass : P.note;
        fill(r, kw.rect, kBg);
        stroke(r, kw.rect, kBr, activeLinkKw || kw.isLeadAnchor ? 1.4 : 1);
        f(r, kw.keyword, kw.rect.x + kw.rect.w / 2, kw.rect.y + (compact ? 2 : 3), {
          size: compact ? 10 : 11,
          color: kFg,
          weight: activeLinkKw || kw.isLeadAnchor ? 700 : 540,
          align: 'center',
        });
      }

      // Small metadata hint at bottom-right if card has read-only sections or derivedFrom (skip if 2nd keyword row fills bottom)
      const bottomRowOccupied = cb.keywordRects.some(
        kw => kw.rect.y + kw.rect.h > cr.y + cr.h - 26 && kw.rect.x + kw.rect.w > cr.x + cr.w - 72
      );
      if (!bottomRowOccupied && (card.sections.length > 0 || card.derivedFrom)) {
        const tag = card.derivedFrom ? '影像派生' : `同页 ${card.sections.length} 栏`;
        f(r, tag, cr.x + cr.w - 10, cr.y + cr.h - 19, {
          size: 10,
          color: card.derivedFrom ? P.teal : P.muted,
          align: 'right',
        });
      }
    }

    // Collapsible "更多材料" bar in promptMode when lane has additional stacks beyond representative cards
    if (isPromptMode && ll.moreToggleRect) {
      const moreId = `board:more:${ll.lane.id}`;
      const previewStr =
        !ll.moreExpanded && ll.extraPreviewTitles.length
          ? `：${ll.extraPreviewTitles.slice(0, 2).join('、')}${ll.extraPreviewTitles.length > 2 ? ' 等' : ''}`
          : '';
      const moreLabel = ll.moreExpanded
        ? '收起更多材料 ▴'
        : `更多材料（+${ll.extraCardCount} 张${previewStr}） ▾`;
      drawBtn(r, ll.moreToggleRect, ui, hit, moreId, moreLabel, {
        chosen: ll.moreExpanded,
        quiet: !ll.moreExpanded,
        accent: ll.moreExpanded ? 'teal' : null,
        size: 12,
        run: () => {
          if (typeof callbacks.onToggleMore === 'function') {
            callbacks.onToggleMore(ll.lane.id);
          } else {
            callbacks.onToggleStack?.(`more:${ll.lane.id}`);
          }
        },
      });
    }
  }

  // Legacy relationship labels use the reserved shelf. Prompt boards use the detail pane.
  for (const lg of layout.linkGeoms) {
    const lk = lg.link;
    const touchesSelected =
      selectedId && (lk.from.cardId === selectedId || lk.to.cardId === selectedId);
    const isFocused = highlightedLinkId === lk.id || isHot(ui, `board:link:${lk.id}`);
    const strong = isPromptMode || isFocused || touchesSelected;
    const lineColor = isFocused ? P.brass : lg.crossLane ? P.teal : strong ? P.brass : '#b59373';
    // Prompt boards have an independent, clickable relationship list below.
    if (isPromptMode) continue;

    const lr = lg.labelRect;
    fill(r, lr, strong ? '#352826' : '#1b1d2a', 0.96);
    stroke(r, lr, lineColor, strong ? 1.8 : 1.1);
    f(r, lk.label, lr.x + lr.w / 2, lr.y + 3, {
      size: 11,
      color: strong ? P.pale : P.note,
      weight: strong ? 720 : 600,
      align: 'center',
      maxWidth: lr.w - 8,
      maxLines: 1,
    });
    hit?.({
      ...lr,
      id: `board:link:${lk.id}`,
      label: lk.label,
      kind: 'board-link',
      linkId: lk.id,
      run: () => callbacks.onSelectLink?.(lk),
    });
  }

  // Bottom Strip: Full-width Read-Only Detail + Local Links (promptMode) OR Detail + Identity Submission (legacy)
  const db = isPromptMode ? layout.detailMainBox : layout.detailBox;
  fill(r, db, '#1a1925');
  stroke(r, db, '#5c4b4e', 1.4);
  if (layout.selectedCard) {
    const sc = layout.selectedCard;
    const isClaim = sc.kind === 'claim';
    r.rect(db.x + 1, db.y + 1, 5, db.h - 2, isClaim ? P.amber : P.teal);
    const kb = rr(db.x + 14, db.y + 10, 48, 22);
    fill(r, kb, isClaim ? '#3b2926' : '#1b3138');
    stroke(r, kb, isClaim ? P.amber : P.teal, 1);
    f(r, isClaim ? '说法' : '事实', kb.x + kb.w / 2, kb.y + 3, {
      size: 12,
      color: isClaim ? P.amber : P.teal,
      weight: 720,
      align: 'center',
    });

    const titleRight = layout.derivedJumpBtn
      ? layout.derivedJumpBtn.x - 10
      : layout.detailFullBtn
      ? layout.detailFullBtn.x - 10
      : db.x + db.w - 18;
    f(r, sc.title, kb.x + kb.w + 10, db.y + 10, {
      size: 17,
      color: P.pale,
      weight: 740,
      maxWidth: Math.max(80, titleRight - (kb.x + kb.w + 10)),
      maxLines: 1,
    });

    // Stack/source summary line
    const stackPeers = boardModel.cards.filter(c => c.stackId === sc.stackId && c.id !== sc.id);
    const srcLine = stackPeers.length
      ? `来源：${sc.sourceLabel}（同源材料：${stackPeers.map(p => p.title).join('、')} · 不重复计源）`
      : `来源：${sc.sourceLabel}`;
    f(r, srcLine, db.x + 14, db.y + 38, {
      size: 12,
      color: P.brass,
      weight: 600,
      maxWidth: db.w - 28,
      maxLines: 1,
    });

    if (layout.derivedJumpBtn && layout.origCard) {
      drawBtn(
        r,
        layout.derivedJumpBtn,
        ui,
        hit,
        `board:jump:${layout.origCard.id}`,
        `查看原件：${layout.origCard.title}`,
        {
          accent: 'teal',
          size: 12,
          run: () => callbacks.onSelectCard?.(layout.origCard.id),
        }
      );
    }
    drawBoardDetailFullBtn(r, layout.detailFullBtn, ui, hit, sc, callbacks, 12);

    const detailText = layout.selectedCardText || (!layout.detailSectionRects.length && sc.summary);
    if (detailText) {
      f(r, detailText, db.x + 14, db.y + 62, {
        size: 14,
        color: P.pale,
        maxWidth: db.w - 28,
        lineHeight: layout.bodyLineHeight ?? 20,
        maxLines: layout.bodyLines || 2,
      });
    }

    if (layout.detailSectionRects.length > 0) {
      for (let i = 0; i < layout.detailSectionRects.length; i++) {
        const { section, rect: sb } = layout.detailSectionRects[i];
        const compactSec = sb.h < 58;
        fill(r, sb, '#141722');
        stroke(r, sb, '#4e6770', 1);
        r.rect(sb.x + 1, sb.y + 1, sb.w - 2, 3, i === 0 ? P.brass : P.teal);
        f(r, section.label, sb.x + 8, sb.y + (compactSec ? 4 : 6), {
          size: 12,
          color: i === 0 ? P.brass : P.teal,
          weight: 720,
          maxWidth: sb.w - 16,
          maxLines: 1,
        });
        f(r, section.text, sb.x + 8, sb.y + (compactSec ? 21 : 26), {
          size: 12,
          color: P.pale,
          maxWidth: sb.w - 16,
          lineHeight: compactSec ? 15 : 16,
          maxLines: 2,
        });
      }
      f(r, '同页只读分栏（共属同一来源，不另增证据出处）', db.x + 14, db.y + db.h - 22, {
        size: 11,
        color: P.muted,
        maxWidth: db.w - 28,
        maxLines: 1,
      });
    } else {
      if (!isPromptMode) {
        const relatedLinks = boardModel.links.filter(
          lk => lk.from.cardId === sc.id || lk.to.cardId === sc.id
        );
        if (relatedLinks.length > 0) {
          const relStr = relatedLinks
            .map(lk => {
              const otherId = lk.from.cardId === sc.id ? lk.to.cardId : lk.from.cardId;
              const otherTitle = boardModel.cardsById.get(otherId)?.title ?? otherId;
              return `「${lk.label}」→ ${otherTitle}`;
            })
            .join(' ｜ ');
          f(r, `已连关系：${relStr}`, db.x + 14, db.y + db.h - 42, {
            size: 12,
            color: P.teal,
            maxWidth: db.w - 28,
            lineHeight: 16,
            maxLines: 2,
          });
        } else if (sc.derivedFrom) {
          f(r, '说明：影像仅供复查纸面内容，不替代原件，也不增加独立来源。', db.x + 14, db.y + db.h - 28, {
            size: 12,
            color: P.muted,
            maxWidth: db.w - 28,
            maxLines: 1,
          });
        }
      } else if (sc.derivedFrom) {
        f(r, '说明：影像仅供复查纸面内容，不替代原件，也不增加独立来源。', db.x + 14, db.y + db.h - 28, {
          size: 12,
          color: P.muted,
          maxWidth: db.w - 28,
          maxLines: 1,
        });
      }
    }
  } else if (isPromptMode) {
    r.rect(db.x + 1, db.y + 1, 5, db.h - 2, P.brass);
    f(r, '选择一份材料', db.x + 18, db.y + 18, {
      size: 16,
      color: P.pale,
      weight: 720,
      maxWidth: db.w - 36,
      maxLines: 1,
    });
    f(
      r,
      '点一份材料，查看来源和关联。',
      db.x + 18,
      db.y + 52,
      {
        size: 13,
        color: P.note,
        maxWidth: db.w - 36,
        lineHeight: 20,
        maxLines: 2,
      }
    );
    f(
      r,
      '要核实身份，请回现场找本人。',
      db.x + 18,
      db.y + db.h - 32,
      {
        size: 12,
        color: P.muted,
        maxWidth: db.w - 36,
        maxLines: 1,
      }
    );
  } else {
    f(r, '点击上方任意线索卡查看来源、摘要、同页分栏与关联关系。', db.x + 18, db.y + 68, {
      size: 14,
      color: P.muted,
      maxWidth: db.w - 36,
    });
  }

  // Bottom Right in promptMode: Read-Only Local Links Panel (NO in-board identity submission)
  if (isPromptMode && layout.detailLinksBox) {
    const lb = layout.detailLinksBox;
    fill(r, lb, '#1a1b27');
    stroke(r, lb, layout.selectedCard ? '#5d7a82' : '#53474d', 1.4);
    r.rect(lb.x + 1, lb.y + 1, lb.w - 2, 3, layout.selectedCard ? P.teal : P.dim);
    f(
      r,
      layout.selectedCard ? `相关材料（${layout.activeLocalLinks.length}）` : '相关材料',
      lb.x + 12,
      lb.y + 10,
      {
        size: 14,
        color: layout.selectedCard ? P.teal : P.brass,
        weight: 740,
        maxWidth: lb.w - (layout.clearSelectionBtn ? 116 : 24),
        maxLines: 1,
      }
    );
    if (layout.clearSelectionBtn && layout.selectedCard) {
      drawBtn(r, layout.clearSelectionBtn, ui, hit, 'board:clear-selection', '取消选择', {
        quiet: true,
        size: 11,
        run: () => callbacks.onSelectCard?.(null),
      });
    }
    if (!layout.selectedCard) {
      const idStatus = boardModel.identityConfirmed
        ? '已在现场核实身份'
        : `核实身份的独立来源：${boardModel.verifiedSources.length} 处`;
      f(r, idStatus, lb.x + 12, lb.y + 44, {
        size: 12,
        color: boardModel.identityConfirmed ? P.jade : P.note,
        weight: 600,
        maxWidth: lb.w - 24,
        maxLines: 1,
      });
      f(
        r,
        '选择材料后，可在这里查看它与其他线索的关系。',
        lb.x + 12,
        lb.y + 74,
        {
          size: 12,
          color: P.muted,
          maxWidth: lb.w - 24,
          lineHeight: 18,
          maxLines: 4,
        }
      );
    } else if (layout.detailLinkRows.length > 0) {
      for (const row of layout.detailLinkRows) {
        const rb = row.rect;
        const rowId = `board:detail-link:${row.link.id}`;
        const over = isHot(ui, rowId) || highlightedLinkId === row.link.id;
        fill(r, rb, over ? '#2b2839' : '#1e2230');
        stroke(r, rb, over ? P.brass : row.crossLane ? P.teal : '#756157', over ? 1.6 : 1);
        r.rect(rb.x + 1, rb.y + 1, 3, rb.h - 2, row.crossLane ? P.teal : P.brass);
        const suffix = row.otherHiddenInMore
          ? '（更多材料）'
          : row.otherInSameStack
          ? '（同源材料）'
          : '';
        if (rb.h <= 32) {
          f(r, row.link.label, rb.x + 10, rb.y + 7, {
            size: 11.5,
            color: P.pale,
            weight: 640,
            maxWidth: rb.w - 16,
            maxLines: 1,
          });
        } else {
          f(r, row.link.label, rb.x + 10, rb.y + 4, {
            size: 12,
            color: P.pale,
            weight: 680,
            maxWidth: rb.w - 16,
            maxLines: 1,
          });
          f(r, `${row.otherTitle}${suffix}`, rb.x + 10, rb.y + 20, {
            size: 10.5,
            color: row.crossLane ? P.teal : P.muted,
            maxWidth: rb.w - 16,
            maxLines: 1,
          });
        }
        hit?.({
          ...rb,
          id: rowId,
          label: row.link.label,
          kind: 'board-link',
          linkId: row.link.id,
          run: () => callbacks.onSelectLink?.(row.link, row.otherCardId, row.otherLane),
        });
      }
      if (layout.activeLocalLinks.length > layout.detailLinkRows.length) {
        f(
          r,
          `另有 ${layout.activeLocalLinks.length - layout.detailLinkRows.length} 条关联，可查看材料全文`,
          lb.x + 12,
          lb.y + lb.h - 18,
          {
            size: 10.5,
            color: P.muted,
            maxWidth: lb.w - 24,
            maxLines: 1,
          }
        );
      }
    } else {
      f(
        r,
        layout.selectedCard.keywords.length
          ? '暂未发现与其他材料的关联。'
          : '这份材料暂无关联。',
        lb.x + 12,
        lb.y + 52,
        {
          size: 12,
          color: P.muted,
          maxWidth: lb.w - 24,
          lineHeight: 19,
          maxLines: 3,
        }
      );
    }
  }

  // Bottom Right (legacy mode ONLY): Identity Submission Box (STRICTLY bound to real public `identify` actions)
  if (!isPromptMode && layout.identityBox) {
    const ib = layout.identityBox;
    fill(r, ib, '#1a1b27');
    stroke(r, ib, boardModel.identityConfirmed ? P.jade : '#6d5753', 1.4);
    r.rect(ib.x + 1, ib.y + 1, ib.w - 2, 3, boardModel.identityConfirmed ? P.jade : P.brass);
    f(r, '身份核实提交', ib.x + 14, ib.y + 10, { size: 15, color: P.brass, weight: 740 });
    f(r, boardModel.identityConfirmed ? '已确认' : '现场门槛', ib.x + ib.w - 14, ib.y + 11, {
      size: 12,
      color: boardModel.identityConfirmed ? P.jade : P.note,
      weight: 700,
      align: 'right',
    });

    const sourcesList =
      boardModel.verifiedSourceLabels?.length
        ? boardModel.verifiedSourceLabels
        : boardModel.verifiedSources;
    const sourcesText = sourcesList.length ? sourcesList.join('、') : '暂无';
    const minSrcTag = boardModel.minSources != null ? `/${boardModel.minSources}` : '';
    f(r, `已核独立来源（${boardModel.verifiedSources.length}${minSrcTag}）：${sourcesText}`, ib.x + 14, ib.y + 34, {
      size: 12,
      color: boardModel.identityConfirmed ? P.jade : P.pale,
      maxWidth: ib.w - 28,
      maxLines: 1,
    });

    if (boardModel.identityConfirmed) {
      f(r, '已完成独立来源核验并确认被召唤者身份，可继续后续调查或选择收尾。', ib.x + 14, ib.y + 66, {
        size: 13,
        color: P.note,
        maxWidth: ib.w - 28,
        lineHeight: 19,
        maxLines: 3,
      });
    } else if (layout.activeIdentify) {
      const selectedAct = layout.selectedIdentify;
      const act = selectedAct ?? layout.activeIdentify;
      for (const tb of layout.identifyTargetButtons) {
        const isChosen = selectedAct?.id === tb.action.id;
        const targetName = tb.action.candidateLabel || tb.action.targetHotspotLabel || tb.action.label;
        const btnText = isChosen ? `已选对象：${targetName}` : `选择对象：${targetName}`;
        drawBtn(r, tb.rect, ui, hit, `board:id-select:${tb.action.id}`, btnText, {
          chosen: isChosen,
          quiet: !isChosen,
          accent: isChosen ? 'teal' : null,
          size: 12,
          run: () => callbacks.onSelectIdentify?.(tb.action.id),
        });
      }
      const hintY = layout.identifyTargetButtons.length ? ib.y + 90 : ib.y + 62;
      if (layout.caseFileMode) {
        const proof = layout.selectedProofFact;
        const proofLine = proof
          ? `所选身份事实：${proof.title}`
          : '尚无含「身份核对」能力的事实卡。';
        f(r, proofLine, ib.x + 14, hintY, {
          size: 12,
          color: proof ? P.teal : P.amber,
          weight: 640,
          maxWidth: layout.proofCycleBtn ? layout.proofCycleBtn.x - (ib.x + 20) : ib.w - 28,
          maxLines: 1,
        });
        if (layout.proofCycleBtn && boardModel.identityProofFacts.length > 1) {
          drawBtn(r, layout.proofCycleBtn, ui, hit, 'board:id-proof-cycle', '切换事实', {
            quiet: true,
            accent: 'teal',
            size: 11,
            run: () => {
              const facts = boardModel.identityProofFacts;
              const curIdx = proof ? facts.findIndex(f => f.id === proof.id) : -1;
              const nextFact = facts[(curIdx + 1) % facts.length];
              if (nextFact) callbacks.onSelectProof?.(nextFact.id);
            },
          });
        }
        const errOrTip = act.disabled
          ? act.disabledReason || '暂不满足身份提交条件。'
          : !selectedAct
          ? `请先选择人选并核对所选身份事实（确认 0 时，误判 ${boardModel.incorrectCost ?? 1} 时）。`
          : !proof
          ? '请先收录至少一条含身份核对能力的事实。'
          : `确认提交 ${selectedAct.candidateLabel || selectedAct.label}（0 时；误判扣 ${boardModel.incorrectCost ?? 1} 时）`;
        f(r, errOrTip, ib.x + 14, hintY + 20, {
          size: 11.5,
          color: act.disabled ? P.red : !selectedAct || !proof ? P.amber : P.note,
          maxWidth: ib.w - 28,
          maxLines: 1,
        });
      } else {
        const evIds = Array.isArray(act.v03Args?.evidenceIds) ? act.v03Args.evidenceIds : [];
        const evNames = evIds.map(eid => boardModel.cardsById.get(eid)?.title ?? eid);
        const statusText = act.disabled
          ? act.disabledReason || '暂不满足身份提交条件。'
          : !selectedAct
          ? '请先在上方选中确认对象（本地操作不耗时），再提交两处核验。'
          : evNames.length
          ? `拟提交核验：${evNames.join('、')}（二次确认后耗时 ${act.cost || 1} 时）`
          : act.detail || '将在二次确认后提交当前公开的身份核验动作。';
        f(r, statusText, ib.x + 14, hintY, {
          size: 12,
          color: act.disabled ? P.red : !selectedAct ? P.amber : P.note,
          maxWidth: ib.w - 28,
          lineHeight: 16,
          maxLines: 2,
        });
      }
      if (layout.identifySubmitBtn) {
        const btnLabel = act.cost > 0 ? `${act.label} · ${act.cost} 时` : act.label;
        drawBtn(r, layout.identifySubmitBtn, ui, hit, `board:id-submit:${act.id}`, btnLabel, {
          disabled: !layout.canSubmitIdentify,
          chosen: !!layout.canSubmitIdentify,
          size: 13,
          run: () => {
            if (!selectedAct || selectedAct.disabled) return;
            if (layout.caseFileMode) {
              if (!layout.selectedProofFact || !selectedAct.candidateId) return;
              callbacks.onIdentifySubmit?.(selectedAct, {
                suspectId: selectedAct.candidateId,
                evidenceIds: [layout.selectedProofFact.id],
              });
              return;
            }
            callbacks.onIdentifySubmit?.(selectedAct);
          },
        });
      }
    } else {
      const idLead = boardModel.leadByLane.get('identity');
      const remoteMsg =
        idLead?.id === 'submit-identity'
          ? `${idLead.text} 当前地点不在本人处，不可跨地点提交。`
          : '当前地点无可用的公开身份提交动作。请前往对应地点当面核实后再提交（支持随时阅读线索板，不可跨地点提交）。';
      f(r, remoteMsg, ib.x + 14, ib.y + 64, {
        size: 12,
        color: P.muted,
        maxWidth: ib.w - 28,
        lineHeight: 18,
        maxLines: 4,
      });
    }
  }

  return layout;
}

// ============================================================================
// 5. Narrow-Screen Viewport-Native Clue Board & Settings (1:1 CSS px WebGL)
// ============================================================================

export function resolveNarrowLaneId(boardModel, uiState = {}) {
  const lanes = boardModel?.lanes ?? [];
  if (!lanes.length) return null;
  if (uiState.laneFilter && uiState.laneFilter !== 'all' && lanes.some(l => l.id === uiState.laneFilter)) {
    return uiState.laneFilter;
  }
  if (uiState.narrowLaneId && lanes.some(l => l.id === uiState.narrowLaneId)) {
    return uiState.narrowLaneId;
  }
  const selId =
    uiState.selectedCardId && boardModel.cardsById.has(uiState.selectedCardId)
      ? uiState.selectedCardId
      : defaultSelectedCardId(boardModel);
  const selCard = selId ? boardModel.cardsById.get(selId) : null;
  if (selCard && lanes.some(l => l.id === selCard.lane)) return selCard.lane;
  const withLead = lanes.find(l => boardModel.leadByLane.has(l.id));
  if (withLead) return withLead.id;
  const withPrompt = lanes.find(l => boardModel.promptByLane?.has(l.id));
  if (withPrompt) return withPrompt.id;
  const withCards = lanes.find(l => (boardModel.stacksByLane.get(l.id)?.length ?? 0) > 0);
  return (withCards ?? lanes[0]).id;
}

function computeNarrowPromptBox(x, y, w, prompt, lead) {
  const qText = String(prompt?.question || '').trim();
  const hText = String(prompt?.hint || lead?.text || '').trim();
  const kwText = lead?.anchor?.keyword ? `#${lead.anchor.keyword}` : '';
  const pillW = 46;
  const kwW = kwText ? chipWidth(kwText, 14, 14, 52, w - 22) : 0;
  const keywordBelow = kwW > w - pillW - 150;
  const qMaxW = Math.max(110, w - 10 - pillW - 8 - (kwW && !keywordBelow ? kwW + 8 : 0) - 10);
  const hMaxW = Math.max(120, w - 10 - pillW - 8 - 10);
  const qLines = qText ? clamp(estimateWrappedLines(qText, 16, qMaxW), 1, 2) : 0;
  const hLines = hText ? clamp(estimateWrappedLines(hText, 16, hMaxW), 1, 2) : 0;
  const qRowH = qLines > 0 ? Math.max(24, qLines * 21) : 0;
  const hRowH = hLines > 0 ? Math.max(24, hLines * 21) : 0;
  const rowGap = qRowH > 0 && hRowH > 0 ? 5 : 0;
  const h = Math.max(44, 7 + qRowH + rowGap + (keywordBelow ? 27 : 0) + hRowH + 7);
  return {
    rect: rr(x, y, w, h),
    qText,
    hText,
    kwText,
    pillW,
    kwW,
    keywordBelow,
    qMaxW,
    hMaxW,
    qRowH,
    hRowH,
    rowGap,
  };
}

/**
 * Pure non-overlapping narrow-screen geometry for the v0.4 Clue Board rendered
 * in 1:1 CSS-pixel WebGL orthographic projection (fills 100% of actual viewport).
 * - Portrait (`w < h`, e.g. 390×844): Header + Single-Lane Tabs + 16px Prompt/Lead + Scrollable Card List + Scrollable Detail/Sections/Relations + Bottom Touch Bar.
 * - Landscape (`w >= h`, e.g. 844×390): Header w/ Single-Lane Tabs + Left (Prompt/Lead + Scrollable Cards) / Right (Scrollable Detail/Sections/Relations or Identity) + Bottom Touch Bar.
 * - All body text >= 14 CSS px, key leads/prompts/titles >= 16 CSS px, interactive controls >= 44 CSS px tall with zero overlap.
 */
export function v04NarrowBoardLayout(sceneBounds, boardModel, uiState = {}) {
  const vw = Math.max(320, Math.round(sceneBounds.w));
  const vh = Math.max(320, Math.round(sceneBounds.h));
  const ox = Math.round(sceneBounds.x || 0);
  const oy = Math.round(sceneBounds.y || 0);
  const portrait = vw < vh;
  const panel = rr(ox, oy, vw, vh);
  const padX = portrait ? 8 : 10;
  const innerW = vw - padX * 2;
  const isPromptMode = Boolean(boardModel.promptMode);

  const activeLaneId = resolveNarrowLaneId(boardModel, uiState);
  const activeLane = boardModel.lanes.find(l => l.id === activeLaneId) ?? boardModel.lanes[0] ?? null;
  const activeSubView = uiState.narrowSubView === 'identity' ? 'identity' : 'board';

  const expandedSet = new Set(
    Array.isArray(uiState.expandedStacks)
      ? uiState.expandedStacks
      : uiState.expandedStacks instanceof Set
      ? uiState.expandedStacks
      : []
  );

  // Selected card: promptMode keeps explicit selection only (no auto-preselect); legacy mode falls back to lane lead/first card
  let selectedCardId =
    uiState.selectedCardId && boardModel.cardsById.has(uiState.selectedCardId)
      ? uiState.selectedCardId
      : null;
  if (!selectedCardId && !isPromptMode && activeLane) {
    const laneLead = boardModel.leadByLane.get(activeLane.id);
    if (laneLead?.anchor?.cardId && boardModel.cardsById.has(laneLead.anchor.cardId)) {
      selectedCardId = laneLead.anchor.cardId;
    } else {
      const firstInLane = boardModel.cards.find(c => c.lane === activeLane.id);
      selectedCardId = firstInLane?.id ?? defaultSelectedCardId(boardModel);
    }
  }
  const selectedCard = selectedCardId ? boardModel.cardsById.get(selectedCardId) ?? null : null;
  const selectedCardText = boardModel.evidenceTextById?.get(selectedCardId) || null;

  // Identity submission bindings (strictly from real public `identify` or `entry === 'case-file'` actions)
  const isCaseFileMode = Boolean(!isPromptMode && boardModel.caseFileMode);
  const idActions = boardModel.identifyActions;
  const identityProofFacts = Array.isArray(boardModel.identityProofFacts) ? boardModel.identityProofFacts : [];
  const selectedProofFact = isCaseFileMode
    ? (uiState.selectedProofId && identityProofFacts.find(f => f.id === uiState.selectedProofId)) ||
      (selectedCard && identityProofFacts.find(f => f.id === selectedCard.id)) ||
      identityProofFacts[identityProofFacts.length - 1] ||
      null
    : null;
  const selectedIdentify = uiState.selectedIdentifyId
    ? idActions.find(a => a.id === uiState.selectedIdentifyId) ?? null
    : null;
  const activeIdentify =
    selectedIdentify ??
    idActions.find(a => !a.disabled) ??
    idActions[0] ??
    null;
  const canSubmitIdentify = Boolean(
    !boardModel.identityConfirmed &&
      selectedIdentify &&
      !selectedIdentify.disabled &&
      (!isCaseFileMode || Boolean(selectedProofFact))
  );

  // Linked & lead metadata
  const linkedEndpoints = new Set();
  const linkCountByCard = new Map();
  for (const lk of boardModel.links) {
    linkedEndpoints.add(`${lk.from.cardId}::${lk.from.keyword}`);
    linkedEndpoints.add(`${lk.to.cardId}::${lk.to.keyword}`);
    linkCountByCard.set(lk.from.cardId, (linkCountByCard.get(lk.from.cardId) ?? 0) + 1);
    linkCountByCard.set(lk.to.cardId, (linkCountByCard.get(lk.to.cardId) ?? 0) + 1);
  }
  const leadAnchors = new Set(boardModel.leads.map(ld => `${ld.anchor.cardId}::${ld.anchor.keyword}`));

  // Top Header & Single-Lane Tabs
  let headerRect;
  let laneTabs = [];
  let bodyTop;
  const footerH = portrait ? 58 : 54;
  const footerRect = rr(ox, oy + vh - footerH, vw, footerH);
  const footerBtnY = footerRect.y + Math.floor((footerH - 44) / 2);

  if (portrait) {
    headerRect = rr(ox, oy, vw, 44);
    const tabY = oy + 48;
    const tabGap = 8;
    const nLanes = Math.max(1, boardModel.lanes.length);
    const tabW = Math.floor((innerW - tabGap * (nLanes - 1)) / nLanes);
    laneTabs = boardModel.lanes.map((lane, idx) => {
      const cnt = boardModel.cards.filter(c => c.lane === lane.id).length;
      return {
        lane,
        id: lane.id,
        label: `${lane.label} (${cnt})`,
        hasLead: isPromptMode
          ? Boolean(boardModel.promptByLane?.has(lane.id) || boardModel.leadByLane.has(lane.id))
          : boardModel.leadByLane.has(lane.id),
        rect: rr(ox + padX + idx * (tabW + tabGap), tabY, tabW, 44),
      };
    });
    bodyTop = tabY + 44 + 6;
  } else {
    headerRect = rr(ox, oy, vw, 50);
    const tabGap = 8;
    const nLanes = Math.max(1, boardModel.lanes.length);
    const tabsStartX = ox + 244;
    const availTabsW = vw - 244 - padX;
    const tabW = clamp(Math.floor((availTabsW - tabGap * (nLanes - 1)) / nLanes), 148, 220);
    laneTabs = boardModel.lanes.map((lane, idx) => {
      const cnt = boardModel.cards.filter(c => c.lane === lane.id).length;
      return {
        lane,
        id: lane.id,
        label: `${lane.label} (${cnt})`,
        hasLead: isPromptMode
          ? Boolean(boardModel.promptByLane?.has(lane.id) || boardModel.leadByLane.has(lane.id))
          : boardModel.leadByLane.has(lane.id),
        rect: rr(tabsStartX + idx * (tabW + tabGap), oy + 3, tabW, 44),
      };
    });
    bodyTop = headerRect.y + headerRect.h + 4;
  }

  const bodyBottom = footerRect.y - 4;
  const bodyH = Math.max(180, bodyBottom - bodyTop);

  // Active lane entries
  const stacks = activeLane ? boardModel.stacksByLane.get(activeLane.id) ?? [] : [];
  const entries = buildLaneVisibleEntries(stacks, expandedSet);
  const activeLead = activeLane ? boardModel.leadByLane.get(activeLane.id) ?? null : null;
  const activePrompt = isPromptMode && activeLane ? boardModel.promptByLane?.get(activeLane.id) ?? null : null;

  // Compute Column / Region Boxes
  let promptBox = null;
  let promptRect = null;
  let leadRect = null;
  let cardPanelRect = null;
  let cardHeaderRect = null;
  let cardViewport = null;
  let detailPanelRect = null;
  let detailHeaderRect = null;
  let detailViewport = null;
  let identityPanelRect = null;

  if (portrait) {
    let cursorY = bodyTop;
    if (activeSubView === 'board') {
      if (isPromptMode && activePrompt) {
        promptBox = computeNarrowPromptBox(ox + padX, cursorY, innerW, activePrompt, activeLead);
        promptRect = promptBox.rect;
        leadRect = activeLead && promptRect ? promptRect : null;
        cursorY += promptRect.h + 6;
      } else if (!isPromptMode && activeLead) {
        const leadLines = clamp(estimateWrappedLines(activeLead.text, 16, innerW - 24), 1, 2);
        const leadH = 34 + leadLines * 22 + 10;
        leadRect = rr(ox + padX, cursorY, innerW, leadH);
        cursorY += leadH + 6;
      }
    }
    const remH = Math.max(180, bodyBottom - cursorY);
    if (activeSubView === 'identity') {
      identityPanelRect = rr(ox + padX, cursorY, innerW, remH);
    } else {
      const listH = clamp(Math.round(remH * 0.42), 184, 268);
      cardPanelRect = rr(ox + padX, cursorY, innerW, listH);
      cardHeaderRect = rr(cardPanelRect.x, cardPanelRect.y, cardPanelRect.w, 46);
      cardViewport = rr(
        cardPanelRect.x + 6,
        cardHeaderRect.y + cardHeaderRect.h + 4,
        cardPanelRect.w - 12,
        Math.max(96, cardPanelRect.h - cardHeaderRect.h - 10)
      );
      const detY = cardPanelRect.y + cardPanelRect.h + 6;
      const detH = Math.max(160, bodyBottom - detY);
      detailPanelRect = rr(ox + padX, detY, innerW, detH);
      detailHeaderRect = rr(detailPanelRect.x, detailPanelRect.y, detailPanelRect.w, 48);
      detailViewport = rr(
        detailPanelRect.x + 8,
        detailHeaderRect.y + detailHeaderRect.h + 4,
        detailPanelRect.w - 16,
        Math.max(88, detailPanelRect.h - detailHeaderRect.h - 10)
      );
    }
  } else {
    // Landscape master-detail
    const colGap = 10;
    const leftW = Math.floor((innerW - colGap) * 0.485);
    const rightW = innerW - colGap - leftW;
    const leftX = ox + padX;
    const rightX = leftX + leftW + colGap;

    let leftY = bodyTop;
    if (isPromptMode && activePrompt) {
      promptBox = computeNarrowPromptBox(leftX, leftY, leftW, activePrompt, activeLead);
      promptRect = promptBox.rect;
      leadRect = activeLead && promptRect ? promptRect : null;
      leftY += promptRect.h + 6;
    } else if (!isPromptMode && activeLead) {
      const leadLines = clamp(estimateWrappedLines(activeLead.text, 16, leftW - 24), 1, 2);
      const leadH = 32 + leadLines * 21 + 8;
      leadRect = rr(leftX, leftY, leftW, leadH);
      leftY += leadH + 6;
    }
    const leftListH = Math.max(120, bodyBottom - leftY);
    cardPanelRect = rr(leftX, leftY, leftW, leftListH);
    cardViewport = rr(cardPanelRect.x + 6, cardPanelRect.y + 6, cardPanelRect.w - 12, Math.max(96, cardPanelRect.h - 12));

    if (activeSubView === 'identity') {
      identityPanelRect = rr(rightX, bodyTop, rightW, bodyH);
    } else {
      detailPanelRect = rr(rightX, bodyTop, rightW, bodyH);
      detailHeaderRect = rr(detailPanelRect.x, detailPanelRect.y, detailPanelRect.w, 46);
      detailViewport = rr(
        detailPanelRect.x + 8,
        detailHeaderRect.y + detailHeaderRect.h + 4,
        detailPanelRect.w - 16,
        Math.max(88, detailPanelRect.h - detailHeaderRect.h - 10)
      );
    }
  }

  // Layout scrollable card items inside cardViewport (leave 8px right gutter for canvas scrollbar)
  const cardGap = 8;
  const cardRawItems = [];
  let cardContentH = 0;
  if (cardViewport) {
    const cw = Math.max(200, cardViewport.w - 8);
    let cy = 0;
    for (const entry of entries) {
      const card = entry.card;
      const hasStackBtn = entry.isStackCollapsed || entry.isStackExpandedMember;
      const sumLines = clamp(estimateWrappedLines(card.summary, 14, cw - (hasStackBtn ? 124 : 24)), 1, 2);
      const ch = Math.max(hasStackBtn ? 116 : 108, 40 + sumLines * 20 + 36);
      const rawRect = rr(cardViewport.x, cy, cw, ch);
      const stackToggleRaw = hasStackBtn ? rr(rawRect.x + rawRect.w - 100, rawRect.y + 8, 92, 44) : null;
      const cardHitRaw = hasStackBtn
        ? rr(rawRect.x, rawRect.y, rawRect.w - 106, rawRect.h)
        : rawRect;

      // Merge keywords for collapsed stacks
      const kwList = [];
      const kwSeen = new Set();
      for (const mc of entry.memberCards) {
        for (const kw of mc.keywords) {
          if (!kwSeen.has(kw)) {
            kwSeen.add(kw);
            kwList.push(kw);
          }
        }
      }
      const totalLinks = entry.memberCards.reduce((acc, mc) => acc + (linkCountByCard.get(mc.id) ?? 0), 0);
      cardRawItems.push({
        entry,
        card,
        rawRect,
        cardHitRaw,
        stackToggleRaw,
        kwList,
        totalLinks,
        linkedEndpoints,
        leadAnchors,
      });
      cy += ch + cardGap;
    }
    cardContentH = Math.max(0, cy - (entries.length ? cardGap : 0));
  }
  const cardMaxScroll = cardViewport ? Math.max(0, cardContentH - cardViewport.h) : 0;
  const cardScrollY = clamp(Number(uiState.cardScrollY ?? 0), 0, cardMaxScroll);
  const cardBoxes = cardRawItems.map(item => {
    const rect = rr(item.rawRect.x, cardViewport.y + item.rawRect.y - cardScrollY, item.rawRect.w, item.rawRect.h);
    const hitRect = intersectRect(
      rr(item.cardHitRaw.x, cardViewport.y + item.cardHitRaw.y - cardScrollY, item.cardHitRaw.w, item.cardHitRaw.h),
      cardViewport
    );
    const stackToggleRect = item.stackToggleRaw
      ? intersectRect(
          rr(item.stackToggleRaw.x, cardViewport.y + item.stackToggleRaw.y - cardScrollY, item.stackToggleRaw.w, item.stackToggleRaw.h),
          cardViewport
        )
      : null;
    return { ...item, rect, hitRect, stackToggleRect };
  });

  // Layout scrollable Detail content (source, derivedFrom jump, read-only sections / summary, keyword relations)
  const origCard =
    selectedCard?.derivedFrom && boardModel.cardsById.has(selectedCard.derivedFrom)
      ? boardModel.cardsById.get(selectedCard.derivedFrom)
      : null;
  const relatedLinks = selectedCard
    ? boardModel.links.filter(lk => lk.from.cardId === selectedCard.id || lk.to.cardId === selectedCard.id)
    : [];

  let detailContentH = 0;
  let detailBlocks = {
    sourceY: 0,
    sourceLines: 1,
    derivedBtnRaw: null,
    summaryY: null,
    summaryLines: 0,
    sections: [],
    sectionNoteY: null,
    relationsHeaderY: 0,
    relationRows: [],
  };
  if (detailViewport && selectedCard) {
    const dw = Math.max(200, detailViewport.w - 8);
    let dy = 2;
    const stackPeers = boardModel.cards.filter(c => c.stackId === selectedCard.stackId && c.id !== selectedCard.id);
    const srcText = stackPeers.length
      ? `来源：${selectedCard.sourceLabel}（同源材料：${stackPeers.map(p => p.title).join('、')} · 不重复计源）`
      : `来源：${selectedCard.sourceLabel}`;
    const srcLines = clamp(estimateWrappedLines(srcText, 14, dw), 1, 3);
    detailBlocks.sourceY = dy;
    detailBlocks.sourceLines = srcLines;
    detailBlocks.sourceText = srcText;
    dy += srcLines * 20 + 8;

    if (origCard) {
      detailBlocks.derivedBtnRaw = rr(detailViewport.x, dy, dw, 44);
      dy += 44 + 8;
    }

    if (selectedCardText || !selectedCard.sections.length) {
      const lines = estimateWrappedLines(selectedCardText || selectedCard.summary, 15, dw);
      detailBlocks.summaryY = dy;
      detailBlocks.summaryLines = selectedCardText ? lines : clamp(lines, 1, 6);
      dy += detailBlocks.summaryLines * 22 + 10;
    }
    if (selectedCard.sections.length > 0) {
      for (let i = 0; i < selectedCard.sections.length; i++) {
        const sec = selectedCard.sections[i];
        const secLines = clamp(estimateWrappedLines(sec.text, 14, dw - 20), 1, 4);
        const secH = 30 + secLines * 20 + 8;
        detailBlocks.sections.push({
          section: sec,
          index: i,
          rawRect: rr(detailViewport.x, dy, dw, secH),
        });
        dy += secH + 6;
      }
      detailBlocks.sectionNoteY = dy;
      dy += 22 + 8;
    }

    detailBlocks.relationsHeaderY = dy;
    dy += 24 + 6;

    if (relatedLinks.length > 0) {
      for (const lk of relatedLinks) {
        const isFrom = lk.from.cardId === selectedCard.id;
        const otherId = isFrom ? lk.to.cardId : lk.from.cardId;
        const otherCard = boardModel.cardsById.get(otherId) ?? null;
        const otherTitle = otherCard?.title ?? otherId;
        const crossLane = otherCard ? otherCard.lane !== selectedCard.lane : false;
        const rowH = 54;
        detailBlocks.relationRows.push({
          link: lk,
          otherCardId: otherId,
          otherTitle,
          otherLane: otherCard?.lane ?? null,
          crossLane,
          kwPair: `#${lk.from.keyword} ↔ #${lk.to.keyword}`,
          rawRect: rr(detailViewport.x, dy, dw, rowH),
        });
        dy += rowH + 8;
      }
    } else {
      dy += 24;
    }
    detailContentH = dy + 4;
  }

  const detailMaxScroll = detailViewport ? Math.max(0, detailContentH - detailViewport.h) : 0;
  const detailScrollY = clamp(Number(uiState.detailScrollY ?? 0), 0, detailMaxScroll);

  const detailSectionRects = detailViewport
    ? detailBlocks.sections.map(s => ({
        section: s.section,
        index: s.index,
        rect: rr(s.rawRect.x, detailViewport.y + s.rawRect.y - detailScrollY, s.rawRect.w, s.rawRect.h),
      }))
    : [];
  const derivedJumpBtn =
    detailViewport && detailBlocks.derivedBtnRaw
      ? intersectRect(
          rr(
            detailBlocks.derivedBtnRaw.x,
            detailViewport.y + detailBlocks.derivedBtnRaw.y - detailScrollY,
            detailBlocks.derivedBtnRaw.w,
            detailBlocks.derivedBtnRaw.h
          ),
          detailViewport
        )
      : null;
  const relationRows = detailViewport
    ? detailBlocks.relationRows.map(row => {
        const rect = rr(row.rawRect.x, detailViewport.y + row.rawRect.y - detailScrollY, row.rawRect.w, row.rawRect.h);
        return { ...row, rect, hitRect: intersectRect(rect, detailViewport) };
      })
    : [];

  // Scroll Buttons (44x44 minimum, strictly non-overlapping)
  let cardScrollUpBtn = null;
  let cardScrollDownBtn = null;
  let detailScrollUpBtn = null;
  let detailScrollDownBtn = null;

  if (portrait) {
    if (cardHeaderRect && cardMaxScroll > 0) {
      cardScrollDownBtn = rr(cardHeaderRect.x + cardHeaderRect.w - 50, cardHeaderRect.y + 1, 46, 44);
      cardScrollUpBtn = rr(cardScrollDownBtn.x - 52, cardHeaderRect.y + 1, 46, 44);
    }
    if (detailHeaderRect && detailMaxScroll > 0) {
      detailScrollDownBtn = rr(detailHeaderRect.x + detailHeaderRect.w - 50, detailHeaderRect.y + 2, 46, 44);
      detailScrollUpBtn = rr(detailScrollDownBtn.x - 52, detailHeaderRect.y + 2, 46, 44);
    }
  } else {
    // Landscape bottom-left scroll controls
    let sx = ox + padX;
    if (cardMaxScroll > 0) {
      cardScrollUpBtn = rr(sx, footerBtnY, 78, 44);
      cardScrollDownBtn = rr(sx + 84, footerBtnY, 78, 44);
      sx += 170;
    }
    if (activeSubView === 'board' && detailMaxScroll > 0) {
      detailScrollUpBtn = rr(sx, footerBtnY, 78, 44);
      detailScrollDownBtn = rr(sx + 84, footerBtnY, 78, 44);
    }
  }

  const detailFullBtn =
    detailHeaderRect &&
    activeSubView === 'board' &&
    isAcquiredBoardCard(boardModel, selectedCard) &&
    composeBoardCardFullText(boardModel, selectedCard)
      ? rr(
          (portrait && detailScrollUpBtn ? detailScrollUpBtn.x - 6 : detailHeaderRect.x + detailHeaderRect.w - 4) - 84,
          detailHeaderRect.y + Math.floor((detailHeaderRect.h - 44) / 2),
          84,
          44
        )
      : null;

  // Bottom Touchable Action Bar Buttons (`身份核实`, `重看现场`, `返回现场`), all 44px tall, zero overlap
  let identityToggleBtn;
  let replayBtn = null;
  let closeBtn;
  const btnGap = 8;
  if (portrait) {
    if (boardModel.canReplay) {
      const bw = Math.floor((innerW - btnGap * 2) / 3);
      identityToggleBtn = rr(ox + padX, footerBtnY, bw, 44);
      replayBtn = rr(identityToggleBtn.x + bw + btnGap, footerBtnY, bw, 44);
      closeBtn = rr(replayBtn.x + bw + btnGap, footerBtnY, innerW - bw * 2 - btnGap * 2, 44);
    } else {
      const bw = Math.floor((innerW - btnGap) / 2);
      identityToggleBtn = rr(ox + padX, footerBtnY, bw, 44);
      closeBtn = rr(identityToggleBtn.x + bw + btnGap, footerBtnY, innerW - bw - btnGap, 44);
    }
  } else {
    const closeW = 114;
    const replayW = 114;
    const idW = 118;
    closeBtn = rr(ox + vw - padX - closeW, footerBtnY, closeW, 44);
    if (boardModel.canReplay) {
      replayBtn = rr(closeBtn.x - btnGap - replayW, footerBtnY, replayW, 44);
      identityToggleBtn = rr(replayBtn.x - btnGap - idW, footerBtnY, idW, 44);
    } else {
      identityToggleBtn = rr(closeBtn.x - btnGap - idW, footerBtnY, idW, 44);
    }
  }

  // Identity Panel Controls (when activeSubView === 'identity')
  const identifyTargetButtons = [];
  let identifySubmitBtn = null;
  let identityBackBtn = null;
  if (identityPanelRect) {
    const ip = identityPanelRect;
    if (!boardModel.identityConfirmed && idActions.length > 0) {
      const bw = Math.floor((ip.w - 24 - (idActions.length - 1) * 8) / idActions.length);
      idActions.forEach((act, idx) => {
        identifyTargetButtons.push({
          action: act,
          rect: rr(ip.x + 12 + idx * (bw + 8), ip.y + 84, bw, 44),
        });
      });
    }
    if (!boardModel.identityConfirmed && activeIdentify) {
      identifySubmitBtn = rr(ip.x + 12, ip.y + ip.h - 58, ip.w - 24, 48);
    } else if (portrait) {
      identityBackBtn = rr(ip.x + 12, ip.y + ip.h - 56, ip.w - 24, 44);
    }
  }

  const cardScrollStep = cardViewport ? clamp(cardViewport.h - 60, 64, 128) : 120;
  const detailScrollStep = detailViewport ? clamp(detailViewport.h - 64, 64, 140) : 130;

  return {
    mode: 'narrow',
    orientation: portrait ? 'portrait' : 'landscape',
    promptMode: isPromptMode,
    panel,
    headerRect,
    footerRect,
    activeLaneId,
    activeLane,
    activeSubView,
    laneTabs,
    prompt: activePrompt,
    promptRect,
    promptBox,
    lead: activeLead,
    leadRect,
    cardPanelRect,
    cardHeaderRect,
    cardViewport,
    cardBoxes,
    cardScrollY,
    cardMaxScroll,
    cardScrollStep,
    cardScrollUpBtn,
    cardScrollDownBtn,
    detailPanelRect,
    detailHeaderRect,
    detailViewport,
    detailBlocks,
    selectedCardText,
    detailSectionRects,
    detailScrollY,
    detailMaxScroll,
    detailScrollStep,
    detailScrollUpBtn,
    detailScrollDownBtn,
    selectedCard,
    origCard,
    detailFullBtn,
    derivedJumpBtn,
    relationRows,
    identityPanelRect,
    caseFileMode: isCaseFileMode,
    selectedProofFact,
    selectedIdentify,
    activeIdentify,
    canSubmitIdentify,
    identifyTargetButtons,
    identifySubmitBtn,
    identityBackBtn,
    identityToggleBtn,
    replayBtn,
    closeBtn,
    // Compatibility mirrors for desktop consumers
    filterButtons: laneTabs,
    laneLayouts: activeLane
      ? [{ lane: activeLane, rect: cardPanelRect ?? panel, prompt: activePrompt, promptRect, lead: activeLead, leadRect, cardBoxes }]
      : [],
    linkGeoms: [],
    detailBox: detailPanelRect,
    identityBox: identityPanelRect,
    metrics: {
      titleSize: portrait ? 18 : 17,
      metaSize: 14,
      laneTabSize: 15,
      leadSize: 16,
      cardTitleSize: 16,
      cardBodySize: 14,
      sectionLabelSize: 14,
      sectionTextSize: 14,
      detailTitleSize: 16,
      detailBodySize: 15,
      relationSize: 14,
      buttonSize: 14,
      minFontSize: 14,
      minControlHeight: 44,
    },
  };
}

export function drawV04NarrowInvestigationBoard(
  r,
  boardModel,
  sceneBounds,
  ui = {},
  hit,
  uiState = {},
  callbacks = {}
) {
  if (!boardModel) return null;
  const layout = v04NarrowBoardLayout(sceneBounds, boardModel, uiState);
  const { panel, orientation } = layout;
  const portrait = orientation === 'portrait';

  // Full-viewport solid dark backing + backdrop click-blocker FIRST (zero click-through!)
  fill(r, panel, P.bg, 0.98);
  hit?.({
    x: panel.x,
    y: panel.y,
    w: panel.w,
    h: panel.h,
    id: 'board:backdrop',
    label: '线索板背景',
    kind: 'board-backdrop',
    hidden: true,
    tabSkip: true,
    run: () => {},
  });

  // Top Header Bar
  fill(r, layout.headerRect, P.panel);
  r.rect(layout.headerRect.x, layout.headerRect.y + layout.headerRect.h - 1, layout.headerRect.w, 1, P.cut);
  const metaShort = `${boardModel.cards.length}卡 · ${boardModel.uniqueSourceCount}源${boardModel.elapsed != null ? ` · ${boardModel.elapsed}时` : ''}`;
  if (portrait) {
    f(r, '调查线索板', panel.x + 10, panel.y + 10, { size: 18, color: P.pale, weight: 760 });
    f(r, metaShort, panel.x + panel.w - 10, panel.y + 13, { size: 14, color: P.note, align: 'right' });
  } else {
    f(r, '调查线索板', panel.x + 12, panel.y + 4, { size: 17, color: P.pale, weight: 760 });
    f(r, metaShort, panel.x + 12, panel.y + 27, { size: 14, color: P.note });
  }

  // Single-Lane Switcher Tabs (44px tall)
  for (const tab of layout.laneTabs) {
    const isSelected = layout.activeLaneId === tab.id && layout.activeSubView === 'board';
    drawBtn(r, tab.rect, ui, hit, `board:lane:${tab.id}`, tab.label, {
      chosen: isSelected,
      quiet: !isSelected,
      accent: tab.id === 'identity' && isSelected ? 'teal' : null,
      size: 15,
      run: () => callbacks.onLaneFilter?.(tab.id),
    });
    if (tab.hasLead) {
      r.circle(tab.rect.x + tab.rect.w - 10, tab.rect.y + 10, 4, P.brass, 0.95);
    }
  }

  // Active Lane Prompt Banner (promptMode: draws question + hint even without anchor card; binds hit ONLY when anchored)
  if (layout.promptMode && layout.prompt && layout.promptRect && layout.promptBox) {
    const pr = layout.promptRect;
    const pb = layout.promptBox;
    const anchorCardId =
      layout.lead?.anchor?.cardId && boardModel.cardsById.has(layout.lead.anchor.cardId)
        ? layout.lead.anchor.cardId
        : null;
    const leadBtnId = anchorCardId && layout.lead ? `board:lead:${layout.lead.id}` : `board:prompt:${layout.activeLaneId}`;
    const over = Boolean(anchorCardId) && isHot(ui, leadBtnId);
    fill(r, pr, over ? '#2d323e' : '#202431');
    stroke(r, pr, over ? P.brass : '#c9985e', over ? 2 : 1.4);
    r.rect(pr.x + 1, pr.y + 1, 5, pr.h - 2, layout.activeLaneId === 'identity' ? P.jade : P.brass);

    let rowY = pr.y + 7;
    if (pb.qText) {
      const qPill = rr(pr.x + 10, rowY, pb.pillW, 22);
      fill(r, qPill, '#3a2d24');
      stroke(r, qPill, P.brass, 1);
      f(r, '问题', qPill.x + qPill.w / 2, qPill.y + 2, {
        size: 14,
        color: P.brass,
        weight: 720,
        align: 'center',
      });
      if (pb.kwText && pb.kwW > 0) {
        const kwPill = pb.keywordBelow
          ? rr(pr.x + 10, rowY + pb.qRowH, pb.kwW, 22)
          : rr(pr.x + pr.w - 10 - pb.kwW, rowY, pb.kwW, 22);
        fill(r, kwPill, '#1d3238');
        stroke(r, kwPill, P.teal, 1);
        f(r, pb.kwText, kwPill.x + kwPill.w / 2, kwPill.y + 2, {
          size: 14,
          color: P.teal,
          weight: 700,
          align: 'center',
        });
      }
      f(r, pb.qText, qPill.x + qPill.w + 8, rowY + 1, {
        size: 16,
        color: P.pale,
        weight: 720,
        maxWidth: pb.qMaxW,
        lineHeight: 21,
        maxLines: 2,
      });
      rowY += pb.qRowH + pb.rowGap + (pb.keywordBelow ? 27 : 0);
    }

    if (pb.hText) {
      const hPill = rr(pr.x + 10, rowY, pb.pillW, 22);
      fill(r, hPill, '#1d3238');
      stroke(r, hPill, P.teal, 1);
      f(r, '提示', hPill.x + hPill.w / 2, hPill.y + 2, {
        size: 14,
        color: P.teal,
        weight: 720,
        align: 'center',
      });
      f(r, pb.hText, hPill.x + hPill.w + 8, rowY + 1, {
        size: 16,
        color: P.note,
        weight: 620,
        maxWidth: pb.hMaxW,
        lineHeight: 21,
        maxLines: 2,
      });
    }

    if (anchorCardId && layout.lead) {
      hit?.({
        ...pr,
        id: leadBtnId,
        label: pb.hText || pb.qText,
        kind: 'board-lead',
        run: () => callbacks.onSelectCard?.(anchorCardId),
      });
    }
  } else if (!layout.promptMode && layout.lead && layout.leadRect) {
    // Legacy Active Lane Lead Banner (16 CSS px key hint!)
    const lr = layout.leadRect;
    const leadBtnId = `board:lead:${layout.lead.id}`;
    const over = isHot(ui, leadBtnId);
    fill(r, lr, over ? '#2d323e' : '#212532');
    stroke(r, lr, over ? P.brass : '#c9985e', over ? 2 : 1.4);
    r.rect(lr.x + 1, lr.y + 1, 5, lr.h - 2, P.brass);

    const pill = rr(lr.x + 10, lr.y + 6, 74, 24);
    fill(r, pill, '#3b2e23');
    stroke(r, pill, P.brass, 1);
    f(r, '待查提示', pill.x + pill.w / 2, pill.y + 3, { size: 14, color: P.brass, weight: 720, align: 'center' });

    const kwText = `#${layout.lead.anchor.keyword}`;
    const kwW = chipWidth(kwText, 14, 16, 56, lr.w - pill.w - 30);
    const kwPill = rr(pill.x + pill.w + 8, lr.y + 6, kwW, 24);
    fill(r, kwPill, '#1d3238');
    stroke(r, kwPill, P.teal, 1);
    f(r, kwText, kwPill.x + kwPill.w / 2, kwPill.y + 3, { size: 14, color: P.teal, weight: 700, align: 'center' });

    f(r, layout.lead.text, lr.x + 12, lr.y + 35, {
      size: 16,
      color: P.pale,
      weight: 620,
      maxWidth: lr.w - 22,
      lineHeight: 22,
      maxLines: 2,
    });
    hit?.({
      ...lr,
      id: leadBtnId,
      label: layout.lead.text,
      kind: 'board-lead',
      run: () => callbacks.onSelectCard?.(layout.lead.anchor.cardId),
    });
  }

  const selectedId = layout.selectedCard?.id ?? null;

  // Scrollable Single-Lane Card List (Canvas-Clipped)
  if (layout.cardPanelRect && layout.cardViewport) {
    const cp = layout.cardPanelRect;
    fill(r, cp, P.laneBg);
    stroke(r, cp, '#4f4044', 1.4);

    if (layout.cardHeaderRect) {
      const ch = layout.cardHeaderRect;
      fill(r, ch, '#241f2d');
      r.rect(ch.x, ch.y + ch.h - 1, ch.w, 1, '#4c3e42');
      const laneName = layout.activeLane?.label ?? '线索卡';
      const cntStr = `${laneName} · ${layout.cardBoxes.length} 项`;
      f(r, cntStr, ch.x + 10, ch.y + 13, {
        size: 15,
        color: layout.activeLaneId === 'identity' ? P.jade : P.brass,
        weight: 720,
        maxWidth: ch.w - (layout.cardScrollUpBtn ? 116 : 20),
        maxLines: 1,
      });
    }

    const cvp = layout.cardViewport;
    if (typeof r.pushClip === 'function') r.pushClip(cvp.x, cvp.y, cvp.w, cvp.h);

    if (!layout.cardBoxes.length) {
      f(r, '暂无线索。', cvp.x + cvp.w / 2, cvp.y + Math.min(48, Math.floor(cvp.h / 3)), {
        size: 15,
        color: P.muted,
        align: 'center',
        maxWidth: cvp.w - 20,
        lineHeight: 22,
      });
    } else {
      for (const cb of layout.cardBoxes) {
        const { entry, card, rect: cr } = cb;
        if (cr.y + cr.h < cvp.y - 4 || cr.y > cvp.y + cvp.h + 4) continue;
        const isSelected = entry.memberCards.some(mc => mc.id === selectedId);
        const cardBtnId = `board:card:${card.id}`;
        const cardHittable = Boolean(
          cb.hitRect && cb.hitRect.h >= NARROW_MIN_HIT_SIZE && cb.hitRect.w >= NARROW_MIN_HIT_SIZE
        );
        const over = cardHittable && isHot(ui, cardBtnId);

        if (entry.isStackCollapsed) {
          r.rect(cr.x + 4, cr.y + 4, cr.w - 4, cr.h - 2, '#14131d', 0.9);
          stroke(r, rr(cr.x + 3, cr.y + 3, cr.w - 3, cr.h - 2), '#836c5e', 1);
        }

        const accentColor = card.kind === 'claim' ? P.amber : layout.activeLaneId === 'identity' ? P.jade : P.teal;
        fill(r, cr, isSelected ? P.cardSel : over ? '#232032' : P.card);
        stroke(r, cr, isSelected ? P.brass : over ? accentColor : '#53454b', isSelected ? 2 : 1.2);
        r.rect(cr.x + 1, cr.y + 1, cr.w - 2, 3, accentColor);

        if (cardHittable) {
          hit?.({
            ...cb.hitRect,
            id: cardBtnId,
            label: card.title,
            kind: 'board-card',
            cardId: card.id,
            run: () => callbacks.onSelectCard?.(layout.promptMode && isSelected ? null : card.id),
          });
        }

        const kindLabel = card.kind === 'claim' ? '说法' : '事实';
        const kb = rr(cr.x + 10, cr.y + 10, 48, 24);
        fill(r, kb, card.kind === 'claim' ? '#3a2926' : '#1b3138');
        stroke(r, kb, accentColor, 1);
        f(r, kindLabel, kb.x + kb.w / 2, kb.y + 3, { size: 14, color: accentColor, weight: 720, align: 'center' });

        const titleMaxW = (cb.stackToggleRaw ? cb.stackToggleRaw.x - 8 : cr.x + cr.w - 10) - (kb.x + kb.w + 8);
        f(r, card.title, kb.x + kb.w + 8, cr.y + 10, {
          size: 16,
          color: P.pale,
          weight: 740,
          maxWidth: Math.max(80, titleMaxW),
          maxLines: 1,
        });

        const sumMaxW = cb.stackToggleRaw ? cr.w - 120 : cr.w - 20;
        f(r, card.summary, cr.x + 10, cr.y + 39, {
          size: 14,
          color: P.note,
          maxWidth: Math.max(100, sumMaxW),
          lineHeight: 20,
          maxLines: 2,
        });

        // Keywords & link count badges along bottom of card
        let kx = cr.x + 10;
        const ky = cr.y + cr.h - 32;
        const kwMaxRight = cr.x + cr.w - 10;
        for (const kw of cb.kwList) {
          const isLinked = entry.memberCards.some(mc => cb.linkedEndpoints.has(`${mc.id}::${kw}`));
          const isLead = entry.memberCards.some(mc => cb.leadAnchors.has(`${mc.id}::${kw}`));
          const kwW = chipWidth(kw, 14, 14, 48, 120);
          if (kx + kwW > kwMaxRight - (cb.totalLinks > 0 ? 74 : 0)) break;
          const kr = rr(kx, ky, kwW, 24);
          fill(r, kr, isLead ? '#3a3022' : isLinked ? '#1f363c' : '#252333');
          stroke(r, kr, isLead ? P.brass : isLinked ? P.teal : '#5d5364', isLinked || isLead ? 1.3 : 1);
          f(r, kw, kr.x + kr.w / 2, kr.y + 3, {
            size: 14,
            color: isLead ? P.brass : isLinked ? P.teal : P.note,
            weight: isLinked || isLead ? 700 : 540,
            align: 'center',
          });
          kx += kwW + 6;
        }
        if (cb.totalLinks > 0) {
          const relTag = `关联×${cb.totalLinks}`;
          f(r, relTag, cr.x + cr.w - 10, ky + 3, { size: 14, color: P.teal, weight: 700, align: 'right' });
        } else if (card.sections.length > 0 || card.derivedFrom) {
          const tag = card.derivedFrom ? '影像' : `${card.sections.length}栏`;
          f(r, tag, cr.x + cr.w - 10, ky + 3, { size: 14, color: card.derivedFrom ? P.teal : P.muted, align: 'right' });
        }

        // Stack expand/collapse button (non-overlapping with cardHitRect, 44px tall; clickable only when clipped height >= 44px)
        if (cb.stackToggleRaw && cb.stackToggleRect) {
          const stackHittable =
            cb.stackToggleRect.h >= NARROW_MIN_HIT_SIZE && cb.stackToggleRect.w >= NARROW_MIN_HIT_SIZE;
          const stRect = rr(cb.stackToggleRaw.x, cvp.y + cb.stackToggleRaw.y - layout.cardScrollY, cb.stackToggleRaw.w, cb.stackToggleRaw.h);
          const stId = `board:stack:${entry.stack.key}`;
          const stLabel = entry.isStackCollapsed ? `同源×${entry.stackTotal}` : `收起`;
          drawBtn(r, stRect, stackHittable ? ui : {}, null, stId, stLabel, {
            chosen: entry.isStackExpandedMember,
            accent: 'teal',
            size: 14,
          });
          if (stackHittable) {
            hit?.({
              ...cb.stackToggleRect,
              id: stId,
              label: stLabel,
              kind: 'button',
              run: () => callbacks.onToggleStack?.(entry.stack.key),
            });
          }
        }
      }
    }

    if (typeof r.popClip === 'function') r.popClip();

    // Subtle canvas scroll indicator bar on right edge of cardViewport
    if (layout.cardMaxScroll > 0) {
      const trackX = cvp.x + cvp.w - 3;
      r.rect(trackX, cvp.y + 2, 3, cvp.h - 4, '#2d2938', 0.8);
      const thumbH = Math.max(24, Math.round((cvp.h / (cvp.h + layout.cardMaxScroll)) * (cvp.h - 4)));
      const thumbY = cvp.y + 2 + Math.round((layout.cardScrollY / layout.cardMaxScroll) * (cvp.h - 4 - thumbH));
      r.rect(trackX, thumbY, 3, thumbH, P.brass, 0.9);
    }
  }

  // Scrollable Selected Card Detail & Equivalent Keyword Relations Panel (Canvas-Clipped)
  if (layout.detailPanelRect && layout.detailHeaderRect && layout.detailViewport) {
    const dp = layout.detailPanelRect;
    const dh = layout.detailHeaderRect;
    const dvp = layout.detailViewport;
    fill(r, dp, '#1a1925');
    stroke(r, dp, '#5c4b4e', 1.4);
    fill(r, dh, '#222030');
    r.rect(dh.x, dh.y + dh.h - 1, dh.w, 1, '#4c3e42');

    if (layout.selectedCard) {
      const sc = layout.selectedCard;
      const isClaim = sc.kind === 'claim';
      r.rect(dp.x + 1, dp.y + 1, 5, dp.h - 2, isClaim ? P.amber : P.teal);
      const kb = rr(dh.x + 12, dh.y + Math.floor((dh.h - 24) / 2), 48, 24);
      fill(r, kb, isClaim ? '#3b2926' : '#1b3138');
      stroke(r, kb, isClaim ? P.amber : P.teal, 1);
      f(r, isClaim ? '说法' : '事实', kb.x + kb.w / 2, kb.y + 3, {
        size: 14,
        color: isClaim ? P.amber : P.teal,
        weight: 720,
        align: 'center',
      });
      const titleRight = layout.detailFullBtn
        ? layout.detailFullBtn.x - 8
        : portrait && layout.detailScrollUpBtn
        ? layout.detailScrollUpBtn.x - 8
        : dh.x + dh.w - 10;
      const titleMaxW = titleRight - (kb.x + kb.w + 8);
      f(r, sc.title, kb.x + kb.w + 8, dh.y + Math.floor((dh.h - 22) / 2), {
        size: 16,
        color: P.pale,
        weight: 740,
        maxWidth: Math.max(80, titleMaxW),
        maxLines: 1,
      });
      drawBoardDetailFullBtn(r, layout.detailFullBtn, ui, hit, sc, callbacks, 14);

      if (typeof r.pushClip === 'function') r.pushClip(dvp.x, dvp.y, dvp.w, dvp.h);
      const baseY = dvp.y - layout.detailScrollY;
      const blk = layout.detailBlocks;

      // Source line (14px)
      f(r, blk.sourceText, dvp.x, baseY + blk.sourceY, {
        size: 14,
        color: P.brass,
        weight: 600,
        maxWidth: dvp.w - 6,
        lineHeight: 20,
        maxLines: blk.sourceLines,
      });

      // DerivedFrom jump button (44px tall; clickable only when clipped height >= 44px)
      if (blk.derivedBtnRaw && layout.origCard) {
        const jumpHittable = Boolean(
          layout.derivedJumpBtn &&
            layout.derivedJumpBtn.h >= NARROW_MIN_HIT_SIZE &&
            layout.derivedJumpBtn.w >= NARROW_MIN_HIT_SIZE
        );
        const btnDrawRect = rr(blk.derivedBtnRaw.x, baseY + blk.derivedBtnRaw.y, blk.derivedBtnRaw.w, blk.derivedBtnRaw.h);
        const jumpId = `board:jump:${layout.origCard.id}`;
        const jumpLabel = `查看原件：${layout.origCard.title}`;
        drawBtn(r, btnDrawRect, jumpHittable ? ui : {}, null, jumpId, jumpLabel, { accent: 'teal', size: 14 });
        if (jumpHittable) {
          hit?.({
            ...layout.derivedJumpBtn,
            id: jumpId,
            label: jumpLabel,
            kind: 'button',
            run: () => callbacks.onSelectCard?.(layout.origCard.id),
          });
        }
      }

      // Read-only sections (`总栏`/`现银栏`/`兑票栏`) at 14 CSS px — zero clickable hits!
      if (layout.detailSectionRects.length > 0) {
        for (const { section, index, rect: sb } of layout.detailSectionRects) {
          if (sb.y + sb.h < dvp.y - 4 || sb.y > dvp.y + dvp.h + 4) continue;
          fill(r, sb, '#141722');
          stroke(r, sb, '#4e6770', 1.2);
          r.rect(sb.x + 1, sb.y + 1, sb.w - 2, 3, index === 0 ? P.brass : P.teal);
          f(r, section.label, sb.x + 10, sb.y + 6, {
            size: 14,
            color: index === 0 ? P.brass : P.teal,
            weight: 740,
            maxWidth: sb.w - 20,
            maxLines: 1,
          });
          f(r, section.text, sb.x + 10, sb.y + 28, {
            size: 14,
            color: P.pale,
            maxWidth: sb.w - 20,
            lineHeight: 20,
            maxLines: 4,
          });
        }
        if (blk.sectionNoteY != null) {
          f(r, '同页只读分栏（共属同一来源，不另增证据出处）', dvp.x, baseY + blk.sectionNoteY, {
            size: 14,
            color: P.muted,
            maxWidth: dvp.w - 6,
            maxLines: 1,
          });
        }
      }
      if (blk.summaryY != null) {
        f(r, layout.selectedCardText || sc.summary, dvp.x, baseY + blk.summaryY, {
          size: 15,
          color: P.pale,
          maxWidth: dvp.w - 6,
          lineHeight: 22,
          maxLines: layout.selectedCardText ? blk.summaryLines : 6,
        });
      }

      // Equivalent Keyword Relations Section (explicit, meaningful, clickable 54px rows)
      f(r, '关键词关联（点击跳转）', dvp.x, baseY + blk.relationsHeaderY, {
        size: 14,
        color: P.brass,
        weight: 720,
        maxWidth: dvp.w - 6,
        maxLines: 1,
      });

      if (layout.relationRows.length > 0) {
        for (const row of layout.relationRows) {
          const rb = row.rect;
          if (rb.y + rb.h < dvp.y - 4 || rb.y > dvp.y + dvp.h + 4) continue;
          const rid = `board:link:${row.link.id}`;
          const rowHittable = Boolean(
            row.hitRect && row.hitRect.h >= NARROW_MIN_HIT_SIZE && row.hitRect.w >= NARROW_MIN_HIT_SIZE
          );
          const isFocused = uiState.selectedLinkId === row.link.id || (rowHittable && isHot(ui, rid));
          fill(r, rb, isFocused ? '#2f2938' : '#1f2331');
          stroke(r, rb, isFocused ? P.brass : row.crossLane ? P.teal : '#8e735c', isFocused ? 2 : 1.3);
          r.rect(rb.x + 1, rb.y + 1, 4, rb.h - 2, row.crossLane ? P.teal : P.brass);
          const line1 = `「${row.link.label}」→ ${row.otherTitle}`;
          const line2 = row.crossLane ? `${row.kwPair} · 另一组线索` : row.kwPair;
          f(r, line1, rb.x + 12, rb.y + 6, {
            size: 14,
            color: P.pale,
            weight: 700,
            maxWidth: rb.w - 22,
            maxLines: 1,
          });
          f(r, line2, rb.x + 12, rb.y + 29, {
            size: 14,
            color: row.crossLane ? P.teal : P.note,
            weight: 600,
            maxWidth: rb.w - 22,
            maxLines: 1,
          });
          if (rowHittable) {
            hit?.({
              ...row.hitRect,
              id: rid,
              label: row.link.label,
              kind: 'board-link',
              linkId: row.link.id,
              run: () => callbacks.onSelectLink?.(row.link, row.otherCardId, row.otherLane),
            });
          }
        }
      } else {
        f(r, '此卡暂无已连关键词关系。', dvp.x, baseY + blk.relationsHeaderY + 28, {
          size: 14,
          color: P.muted,
          maxWidth: dvp.w - 6,
          maxLines: 1,
        });
      }

      if (typeof r.popClip === 'function') r.popClip();

      if (layout.detailMaxScroll > 0) {
        const trackX = dvp.x + dvp.w - 3;
        r.rect(trackX, dvp.y + 2, 3, dvp.h - 4, '#2d2938', 0.8);
        const thumbH = Math.max(24, Math.round((dvp.h / (dvp.h + layout.detailMaxScroll)) * (dvp.h - 4)));
        const thumbY = dvp.y + 2 + Math.round((layout.detailScrollY / layout.detailMaxScroll) * (dvp.h - 4 - thumbH));
        r.rect(trackX, thumbY, 3, thumbH, P.teal, 0.9);
      }
    } else {
      f(
        r,
        portrait
          ? '点击上方线索卡查看来源、摘要、分栏与关键词关联。'
          : '点击左侧线索卡查看来源、摘要、分栏与关键词关联。',
        dvp.x + 4,
        dvp.y + 18,
        {
          size: 15,
          color: P.muted,
          maxWidth: dvp.w - 8,
          lineHeight: 22,
        }
      );
    }
  }

  // Identity Submission Panel (when narrowSubView === 'identity')
  if (layout.identityPanelRect) {
    const ib = layout.identityPanelRect;
    fill(r, ib, '#1a1b27');
    stroke(r, ib, boardModel.identityConfirmed ? P.jade : '#6d5753', 1.6);
    r.rect(ib.x + 1, ib.y + 1, ib.w - 2, 4, boardModel.identityConfirmed ? P.jade : P.brass);
    f(r, '身份核实提交', ib.x + 14, ib.y + 14, { size: 17, color: P.brass, weight: 760 });
    f(r, boardModel.identityConfirmed ? '已确认' : '现场门槛', ib.x + ib.w - 14, ib.y + 16, {
      size: 14,
      color: boardModel.identityConfirmed ? P.jade : P.note,
      weight: 700,
      align: 'right',
    });

    const sourcesList =
      boardModel.verifiedSourceLabels?.length
        ? boardModel.verifiedSourceLabels
        : boardModel.verifiedSources;
    const sourcesText = sourcesList.length ? sourcesList.join('、') : '暂无';
    f(r, `已核独立来源（${boardModel.verifiedSources.length}）：${sourcesText}`, ib.x + 14, ib.y + 42, {
      size: 14,
      color: boardModel.identityConfirmed ? P.jade : P.pale,
      maxWidth: ib.w - 28,
      lineHeight: 19,
      maxLines: 2,
    });

    if (boardModel.identityConfirmed) {
      f(r, '已完成两处独立核验并当面确认身份，可继续后续调查。', ib.x + 14, ib.y + 92, {
        size: 15,
        color: P.note,
        maxWidth: ib.w - 28,
        lineHeight: 22,
        maxLines: 4,
      });
    } else if (layout.activeIdentify) {
      const selectedAct = layout.selectedIdentify;
      const act = selectedAct ?? layout.activeIdentify;
      for (const tb of layout.identifyTargetButtons) {
        const isChosen = selectedAct?.id === tb.action.id;
        const targetName = tb.action.targetHotspotLabel || tb.action.label;
        const btnText = isChosen ? `已选对象：${targetName}` : `选择对象：${targetName}`;
        drawBtn(r, tb.rect, ui, hit, `board:id-select:${tb.action.id}`, btnText, {
          chosen: isChosen,
          quiet: !isChosen,
          accent: isChosen ? 'teal' : null,
          size: 15,
          run: () => callbacks.onSelectIdentify?.(tb.action.id),
        });
      }
      const hintY = layout.identifyTargetButtons.length ? ib.y + 136 : ib.y + 88;
      const evIds = Array.isArray(act.v03Args?.evidenceIds) ? act.v03Args.evidenceIds : [];
      const evNames = evIds.map(eid => boardModel.cardsById.get(eid)?.title ?? eid);
      const statusText = act.disabled
        ? act.disabledReason || '暂不满足身份提交条件。'
        : !selectedAct
        ? '请先点击上方选中确认对象（不耗时），再提交两处核验。'
        : evNames.length
        ? `拟提交核验：${evNames.join('、')}（确认后耗时 ${act.cost || 1} 时）`
        : act.detail || '将在二次确认后提交当前公开的身份核验动作。';
      f(r, statusText, ib.x + 14, hintY, {
        size: 15,
        color: act.disabled ? P.red : !selectedAct ? P.amber : P.note,
        maxWidth: ib.w - 28,
        lineHeight: 20,
        maxLines: 3,
      });
      if (layout.identifySubmitBtn) {
        const btnLabel = act.cost > 0 ? `${act.label} · ${act.cost} 时` : act.label;
        drawBtn(r, layout.identifySubmitBtn, ui, hit, `board:id-submit:${act.id}`, btnLabel, {
          disabled: !layout.canSubmitIdentify,
          chosen: !!layout.canSubmitIdentify,
          size: 15,
          run: () => {
            if (!selectedAct || selectedAct.disabled) return;
            if (layout.caseFileMode) {
              if (!layout.selectedProofFact || !selectedAct.candidateId) return;
              callbacks.onIdentifySubmit?.(selectedAct, {
                suspectId: selectedAct.candidateId,
                evidenceIds: [layout.selectedProofFact.id],
              });
              return;
            }
            callbacks.onIdentifySubmit?.(selectedAct);
          },
        });
      }
    } else {
      const idLead = boardModel.leadByLane.get('identity');
      const remoteMsg =
        idLead?.id === 'submit-identity'
          ? `${idLead.text} 当前地点不在本人处，不可跨地点提交。`
          : '当前地点无可用的公开身份提交动作。请前往对应地点当面核实后再提交（支持随时阅读线索板，不可跨地点提交）。';
      f(r, remoteMsg, ib.x + 14, ib.y + 88, {
        size: 15,
        color: P.muted,
        maxWidth: ib.w - 28,
        lineHeight: 22,
        maxLines: 5,
      });
    }
    if (layout.identityBackBtn) {
      drawBtn(r, layout.identityBackBtn, ui, hit, 'board:narrow-tab:board', '返回线索卡', {
        quiet: true,
        size: 15,
        run: () => callbacks.onNarrowSubView?.('board'),
      });
    }
  }

  // Portrait Header Scroll Buttons (registered AFTER clip regions so never overlapped)
  if (portrait) {
    if (layout.cardScrollUpBtn && layout.cardScrollDownBtn) {
      drawBtn(r, layout.cardScrollUpBtn, ui, hit, 'board:scroll:cards:up', '上', {
        quiet: true,
        disabled: layout.cardScrollY <= 0,
        size: 15,
        props: { keepFocus: true },
        run: () => callbacks.onScrollCards?.(-layout.cardScrollStep),
      });
      drawBtn(r, layout.cardScrollDownBtn, ui, hit, 'board:scroll:cards:down', '下', {
        quiet: true,
        disabled: layout.cardScrollY >= layout.cardMaxScroll,
        size: 15,
        props: { keepFocus: true },
        run: () => callbacks.onScrollCards?.(layout.cardScrollStep),
      });
    }
    if (layout.detailScrollUpBtn && layout.detailScrollDownBtn) {
      drawBtn(r, layout.detailScrollUpBtn, ui, hit, 'board:scroll:detail:up', '上', {
        quiet: true,
        disabled: layout.detailScrollY <= 0,
        size: 15,
        props: { keepFocus: true },
        run: () => callbacks.onScrollDetail?.(-layout.detailScrollStep),
      });
      drawBtn(r, layout.detailScrollDownBtn, ui, hit, 'board:scroll:detail:down', '下', {
        quiet: true,
        disabled: layout.detailScrollY >= layout.detailMaxScroll,
        size: 15,
        props: { keepFocus: true },
        run: () => callbacks.onScrollDetail?.(layout.detailScrollStep),
      });
    }
  }

  // Bottom Touchable Bar (always >= 44 CSS px tall, zero overlap)
  fill(r, layout.footerRect, '#1e1b29');
  r.rect(layout.footerRect.x, layout.footerRect.y, layout.footerRect.w, 1.5, P.cut);

  if (!portrait) {
    if (layout.cardScrollUpBtn && layout.cardScrollDownBtn) {
      drawBtn(r, layout.cardScrollUpBtn, ui, hit, 'board:scroll:cards:up', '卡上翻', {
        quiet: true,
        disabled: layout.cardScrollY <= 0,
        size: 14,
        props: { keepFocus: true },
        run: () => callbacks.onScrollCards?.(-layout.cardScrollStep),
      });
      drawBtn(r, layout.cardScrollDownBtn, ui, hit, 'board:scroll:cards:down', '卡下翻', {
        quiet: true,
        disabled: layout.cardScrollY >= layout.cardMaxScroll,
        size: 14,
        props: { keepFocus: true },
        run: () => callbacks.onScrollCards?.(layout.cardScrollStep),
      });
    }
    if (layout.detailScrollUpBtn && layout.detailScrollDownBtn) {
      drawBtn(r, layout.detailScrollUpBtn, ui, hit, 'board:scroll:detail:up', '详上翻', {
        quiet: true,
        disabled: layout.detailScrollY <= 0,
        size: 14,
        props: { keepFocus: true },
        run: () => callbacks.onScrollDetail?.(-layout.detailScrollStep),
      });
      drawBtn(r, layout.detailScrollDownBtn, ui, hit, 'board:scroll:detail:down', '详下翻', {
        quiet: true,
        disabled: layout.detailScrollY >= layout.detailMaxScroll,
        size: 14,
        props: { keepFocus: true },
        run: () => callbacks.onScrollDetail?.(layout.detailScrollStep),
      });
    }
  }

  const idTabLabel =
    layout.activeSubView === 'identity'
      ? '看线索卡'
      : boardModel.identityConfirmed
      ? '身份已核'
      : '身份核实';
  drawBtn(r, layout.identityToggleBtn, ui, hit, 'board:narrow-tab:identity', idTabLabel, {
    chosen: layout.activeSubView === 'identity',
    quiet: layout.activeSubView !== 'identity',
    accent: boardModel.identityConfirmed ? 'teal' : null,
    size: 14,
    run: () => callbacks.onNarrowSubView?.(layout.activeSubView === 'identity' ? 'board' : 'identity'),
  });
  if (layout.replayBtn) {
    drawBtn(r, layout.replayBtn, ui, hit, 'board:replay-scene', '重看现场', {
      accent: 'teal',
      size: 14,
      run: () => callbacks.onReplayScene?.(),
    });
  }
  drawBtn(r, layout.closeBtn, ui, hit, 'modal-close', '返回现场', {
    quiet: true,
    size: 14,
    run: () => callbacks.onClose?.(),
  });

  return layout;
}

/**
 * Pure non-overlapping narrow-screen geometry for the Settings dialog in 1:1 CSS px WebGL projection.
 */
export function v04NarrowSettingsLayout(sceneBounds) {
  const vw = Math.max(320, Math.round(sceneBounds.w));
  const vh = Math.max(320, Math.round(sceneBounds.h));
  const ox = Math.round(sceneBounds.x || 0);
  const oy = Math.round(sceneBounds.y || 0);
  const portrait = vw < vh;

  const pw = portrait ? Math.min(vw - 24, 380) : Math.min(vw - 60, 680);
  const ph = portrait ? Math.min(vh - 40, 412) : Math.min(vh - 36, 336);
  const px = ox + Math.round((vw - pw) / 2);
  const py = oy + Math.round((vh - ph) / 2);
  const panel = rr(px, py, pw, ph);
  const pad = 16;

  const closeBtn = rr(panel.x + panel.w - pad - 68, panel.y + 12, 68, 44);
  let reducedMotionBtn;
  let typewriterBtn;
  let backBtn;

  if (portrait) {
    const bw = panel.w - pad * 2;
    const by0 = panel.y + 168;
    reducedMotionBtn = rr(panel.x + pad, by0, bw, 52);
    typewriterBtn = rr(panel.x + pad, by0 + 66, bw, 52);
    backBtn = rr(panel.x + pad, by0 + 132, bw, 52);
  } else {
    const gap = 16;
    const bw = Math.floor((panel.w - pad * 2 - gap) / 2);
    const by0 = panel.y + 150;
    reducedMotionBtn = rr(panel.x + pad, by0, bw, 52);
    typewriterBtn = rr(panel.x + pad + bw + gap, by0, bw, 52);
    backBtn = rr(panel.x + pad, panel.y + panel.h - pad - 48, 210, 48);
  }

  return {
    mode: 'narrow',
    orientation: portrait ? 'portrait' : 'landscape',
    panel,
    closeBtn,
    reducedMotionBtn,
    typewriterBtn,
    backBtn,
    metrics: {
      kickerSize: 14,
      titleSize: 20,
      bodySize: 15,
      buttonSize: 16,
      closeSize: 14,
      minFontSize: 14,
      minControlHeight: 44,
    },
  };
}

export function drawV04NarrowSettingsModal(
  r,
  sceneBounds,
  settings = { reducedMotion: false, typewriter: true },
  ui = {},
  hit,
  { error = null, onToggleMotion, onToggleTypewriter, onClose } = {}
) {
  const layout = v04NarrowSettingsLayout(sceneBounds);
  const { panel } = layout;

  r.rect(sceneBounds.x, sceneBounds.y, sceneBounds.w, sceneBounds.h, '#0d0b13', 0.82);
  hit?.({
    x: sceneBounds.x,
    y: sceneBounds.y,
    w: sceneBounds.w,
    h: sceneBounds.h,
    id: 'settings:backdrop',
    label: '设置背景',
    kind: 'settings-backdrop',
    hidden: true,
    tabSkip: true,
    run: () => {},
  });

  r.rect(panel.x + 6, panel.y + 8, panel.w, panel.h, '#08070c', 0.75);
  fill(r, panel, P.panel);
  stroke(r, panel, '#9c7350', 2);
  trimCorners(r, panel, P.brass, 2.5, 14);

  f(r, '时空管理局／外勤档案', panel.x + 16, panel.y + 12, { size: 14, color: P.brass, weight: 700 });
  f(r, '设置', panel.x + 16, panel.y + 34, { size: 20, color: P.pale, weight: 760 });
  r.rect(panel.x + 16, panel.y + 66, panel.w - 32, 1.5, P.cut);

  drawBtn(r, layout.closeBtn, ui, hit, 'modal-close', '关闭', {
    quiet: true,
    size: 14,
    run: () => onClose?.(),
  });

  const body =
    error ||
    '关闭脉动后互动目标仍保留光环与标签；关闭打字机后现场对白与思考整句立即显示。';
  f(r, body, panel.x + 16, panel.y + 80, {
    size: 15,
    color: error ? P.red : P.note,
    maxWidth: panel.w - 32,
    lineHeight: 22,
    maxLines: 3,
  });

  drawBtn(
    r,
    layout.reducedMotionBtn,
    ui,
    hit,
    'settings-reduced-motion',
    `减少光效动画：${settings.reducedMotion ? '开' : '关'}`,
    {
      chosen: !!settings.reducedMotion,
      size: 16,
      run: () => onToggleMotion?.(),
    }
  );
  drawBtn(
    r,
    layout.typewriterBtn,
    ui,
    hit,
    'settings-typewriter',
    `打字机效果：${settings.typewriter !== false ? '开' : '关'}`,
    {
      chosen: settings.typewriter !== false,
      size: 16,
      run: () => onToggleTypewriter?.(),
    }
  );
  drawBtn(r, layout.backBtn, ui, hit, 'settings-back', '返回', {
    quiet: true,
    size: 16,
    run: () => onClose?.(),
  });

  return layout;
}
