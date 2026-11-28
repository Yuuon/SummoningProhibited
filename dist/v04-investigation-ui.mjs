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

export const SPEAKER_PROFILES = Object.freeze({
  investigator: Object.freeze({
    side: 'left',
    hasPortrait: true,
    portraitImage: './assets/portrait-investigator.svg',
    portraitStyle: 'investigator',
    accent: P.teal,
  }),
  witch: Object.freeze({
    side: 'right',
    hasPortrait: true,
    portraitImage: null,
    portraitStyle: 'witch',
    accent: '#d89ce6',
  }),
  hero: Object.freeze({
    side: 'right',
    hasPortrait: true,
    portraitImage: null,
    portraitStyle: 'hero',
    accent: P.brass,
  }),
  clerk: Object.freeze({
    side: 'npc',
    hasPortrait: false,
    portraitImage: null,
    portraitStyle: null,
    accent: P.amber,
  }),
  medic: Object.freeze({
    side: 'npc',
    hasPortrait: false,
    portraitImage: null,
    portraitStyle: null,
    accent: P.jade,
  }),
});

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

export function normalizeInvestigationV1(rawInvestigation) {
  if (!rawInvestigation || typeof rawInvestigation !== 'object') return null;
  if (rawInvestigation.version !== 1) return null;
  const rawBoard = rawInvestigation.board;
  if (!rawBoard || typeof rawBoard !== 'object') return null;
  if (!Array.isArray(rawBoard.lanes) || !Array.isArray(rawBoard.cards)) return null;

  const lanes = rawBoard.lanes
    .filter(l => l && typeof l === 'object' && typeof l.id === 'string' && l.id.trim())
    .map(l =>
      Object.freeze({
        id: l.id.trim(),
        label: String(l.label ?? l.id).trim(),
      })
    );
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
  if (description === null && !hasHotspots) return null;
  return Object.freeze({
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

export function getSpeakerProfile(speakerId) {
  return (
    SPEAKER_PROFILES[speakerId] ?? {
      side: 'npc',
      hasPortrait: false,
      portraitImage: null,
      portraitStyle: null,
      accent: P.brass,
    }
  );
}

/**
 * Determine if the scene itself involves a right-side portrait counterpart,
 * strictly from explicit `beats[]` data (NEVER from scene hotspots).
 * When an active portrait speaker (e.g. witch vs hero in settlement) is speaking,
 * their portrait is always shown; during investigator thought beats, pick the
 * nearest portrait speaker in the scene.
 */
export function resolveSceneCounterpartId(scene, activeBeatIndex = null) {
  if (!scene || !Array.isArray(scene.beats) || !scene.beats.length) return null;
  if (Number.isInteger(activeBeatIndex) && activeBeatIndex >= 0 && activeBeatIndex < scene.beats.length) {
    const cur = scene.beats[activeBeatIndex];
    if (cur.mode === 'speech' && cur.speakerId !== 'investigator') {
      const prof = getSpeakerProfile(cur.speakerId);
      if (prof.hasPortrait) return cur.speakerId;
    }
    for (let i = activeBeatIndex - 1; i >= 0; i--) {
      const b = scene.beats[i];
      if (b.mode === 'speech' && b.speakerId !== 'investigator' && getSpeakerProfile(b.speakerId).hasPortrait) {
        return b.speakerId;
      }
    }
    for (let i = activeBeatIndex + 1; i < scene.beats.length; i++) {
      const b = scene.beats[i];
      if (b.mode === 'speech' && b.speakerId !== 'investigator' && getSpeakerProfile(b.speakerId).hasPortrait) {
        return b.speakerId;
      }
    }
    return null;
  }
  for (const b of scene.beats) {
    if (b.mode === 'speech' && b.speakerId !== 'investigator') {
      const prof = getSpeakerProfile(b.speakerId);
      if (prof.hasPortrait) return b.speakerId;
    }
  }
  return null;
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
    beatStartedAt: nowMs,
    lastActionAt: nowMs,
    revealed: !typewriter,
    typewriter: !!typewriter,
    returnDialog,
    afterSceneDialog,
    backdropSnapshot,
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
      declaredDescription && liveView.area
        ? { ...liveView.area, description: declaredDescription }
        : liveView.area;
    return {
      ...liveView,
      notice: null,
      area,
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
    },
    authoredHotspots: neutralHotspots,
    actions: [NEUTRAL_PLAYBACK_ANCHOR_ACTION],
  };
}

export function getSceneBeatSnapshot(player, nowMs = 0, { typewriter = player?.typewriter ?? true } = {}) {
  if (!player?.scene?.beats?.length) return null;
  const idx = clamp(player.beatIndex ?? 0, 0, player.scene.beats.length - 1);
  const beat = player.scene.beats[idx];
  const chars = [...beat.text];
  const totalChars = chars.length;
  const useTypewriter = typewriter !== false;

  let visibleCount = totalChars;
  if (useTypewriter && !player.revealed) {
    const elapsedSec = Math.max(0, (nowMs - (player.beatStartedAt ?? 0)) / 1000);
    visibleCount = Math.min(totalChars, Math.max(1, Math.floor(elapsedSec * SCENE_CHARS_PER_SEC) + 1));
  }
  const fullyRevealed = visibleCount >= totalChars;
  const visibleText = fullyRevealed ? beat.text : chars.slice(0, visibleCount).join('');

  const speakerProf = getSpeakerProfile(beat.speakerId);
  const counterpartId = resolveSceneCounterpartId(player.scene, idx);
  const counterpartBeat = counterpartId
    ? (beat.speakerId === counterpartId
        ? beat
        : player.scene.beats.find(b => b.speakerId === counterpartId) ?? null)
    : null;
  const counterpartLabel = counterpartBeat?.speakerLabel ?? null;

  let presentationStyle = 'overhead-speech';
  if (beat.mode === 'thought') {
    presentationStyle = 'thought';
  } else if (speakerProf.hasPortrait) {
    presentationStyle = 'portrait-dialogue';
  } else {
    presentationStyle = 'overhead-speech';
  }

  let speakerDimming = { left: false, right: false };
  if (presentationStyle === 'portrait-dialogue') {
    if (beat.speakerId === 'investigator') {
      speakerDimming = { left: false, right: true };
    } else {
      speakerDimming = { left: true, right: false };
    }
  } else if (presentationStyle === 'thought') {
    speakerDimming = { left: false, right: true };
  }

  return {
    beat,
    beatIndex: idx,
    beatCount: player.scene.beats.length,
    isLastBeat: idx >= player.scene.beats.length - 1,
    visibleText,
    fullText: beat.text,
    visibleCount,
    totalChars,
    fullyRevealed,
    presentationStyle,
    speakerProfile: speakerProf,
    counterpartId,
    counterpartLabel,
    speakerDimming,
    feedback: player.scene.feedback ?? [],
    hasFeedback: (player.scene.feedback?.length ?? 0) > 0,
    isReplay: !!player.isReplay,
  };
}

export function advanceScenePlayer(
  player,
  nowMs = 0,
  { typewriter = player?.typewriter ?? true, minIntervalMs = SCENE_TAP_GUARD_MS } = {}
) {
  if (!player?.scene?.beats?.length) return { status: 'finished', nextDialog: null };
  if (nowMs - (player.lastActionAt ?? -Infinity) < minIntervalMs) {
    return { status: 'ignored-guard', player };
  }
  const snap = getSceneBeatSnapshot(player, nowMs, { typewriter });
  if (!snap.fullyRevealed) {
    return {
      status: 'completed-line',
      player: {
        ...player,
        revealed: true,
        lastActionAt: nowMs,
      },
    };
  }
  if (!snap.isLastBeat) {
    return {
      status: 'next-beat',
      player: {
        ...player,
        beatIndex: snap.beatIndex + 1,
        beatStartedAt: nowMs,
        lastActionAt: nowMs,
        revealed: typewriter === false,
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
    beatStartedAt: nowMs,
    lastActionAt: nowMs,
    revealed: typewriter === false,
    typewriter: typewriter !== false,
  };
}

// ============================================================================
// 3. Scene Overlay Pure Geometry & WebGL Renderer
// ============================================================================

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
    rawAnchor.rect ?? rr(rawAnchor.left ?? rawAnchor.anchorX - 1, rawAnchor.top, Math.max(2, (rawAnchor.right ?? rawAnchor.anchorX + 1) - (rawAnchor.left ?? rawAnchor.anchorX - 1)), Math.max(2, rawAnchor.bottom - rawAnchor.top)),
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
 * Locate the pixel NPC hotspot in the current scene ONLY for anchoring an already-explicit
 * non-portrait `speech` beat (`beat.speakerId` / `beat.speakerLabel`), and collect the
 * joint protected stage rectangle covering speaker body, overhead nameplate, and adjacent
 * or stage-grouped foreground props.
 * Never used to infer whether someone speaks or who speaks.
 */
export function findSpeakerAnchor(worldHotspots = [], beat = null, actionId = null) {
  if (!Array.isArray(worldHotspots) || !worldHotspots.length || !beat) return null;
  const sid = beat.speakerId;
  const slabel = beat.speakerLabel;

  let match = worldHotspots.find(h => h.id === sid || h.speakerId === sid) ?? null;
  if (!match && slabel) {
    match =
      worldHotspots.find(
        h =>
          typeof h.label === 'string' &&
          (h.label === slabel || h.label.includes(slabel) || slabel.includes(h.label))
      ) ?? null;
  }
  if (!match && actionId) {
    match =
      worldHotspots.find(
        h =>
          (h.dialogue || h.portraitKind) &&
          Array.isArray(h.actions) &&
          h.actions.some(a => (typeof a === 'string' ? a === actionId : a?.id === actionId))
      ) ??
      worldHotspots.find(
        h =>
          Array.isArray(h.actions) &&
          h.actions.some(a => (typeof a === 'string' ? a === actionId : a?.id === actionId))
      ) ??
      null;
  }
  if (!match) return null;

  const matchBody = rr(Math.floor(match.x), Math.floor(match.y), Math.max(1, Math.ceil(match.x + match.w) - Math.floor(match.x)), Math.max(1, Math.ceil(match.y + match.h) - Math.floor(match.y)));
  const matchChip = match.chip
    ? rr(Math.floor(match.chip.x), Math.floor(match.chip.y), Math.max(1, Math.ceil(match.chip.x + match.chip.w) - Math.floor(match.chip.x)), Math.max(1, Math.ceil(match.chip.y + match.chip.h) - Math.floor(match.chip.y)))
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
    if (!h || h === match || isExitHotspot(h)) continue;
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
        bodyRect: rr(Math.floor(h.x), Math.floor(h.y), Math.max(1, Math.ceil(h.x + h.w) - Math.floor(h.x)), Math.max(1, Math.ceil(h.y + h.h) - Math.floor(h.y))),
        chipRect: h.chip
          ? rr(Math.floor(h.chip.x), Math.floor(h.chip.y), Math.max(1, Math.ceil(h.chip.x + h.chip.w) - Math.floor(h.chip.x)), Math.max(1, Math.ceil(h.chip.y + h.chip.h) - Math.floor(h.chip.y)))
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

function buildTailForDirection(dir, bubbleRect, feedbackRect, anchor, safe) {
  if (!dir || !anchor || !bubbleRect) return null;
  let tail = null;
  const padBase = Math.min(28, Math.floor(Math.min(bubbleRect.w, bubbleRect.h) / 4));
  if (dir === 'down') {
    const baseX = clamp(anchor.anchorX, bubbleRect.x + padBase, bubbleRect.x + bubbleRect.w - padBase);
    const baseY = bubbleRect.y + bubbleRect.h;
    const minTipY = baseY + 4;
    const maxTipY = safe.y + safe.h - 4;
    if (minTipY <= maxTipY) {
      const targetTipY = Math.min(anchor.top - 2, baseY + 16);
      const tipX = clamp(anchor.anchorX, safe.x + 8, safe.x + safe.w - 8);
      const tipY = clamp(targetTipY, minTipY, maxTipY);
      tail = { dir, baseX, baseY, tipX, tipY };
    }
  } else if (dir === 'up') {
    const baseX = clamp(anchor.anchorX, bubbleRect.x + padBase, bubbleRect.x + bubbleRect.w - padBase);
    const baseY = bubbleRect.y;
    const minTipY = safe.y + 4;
    const maxTipY = baseY - 4;
    if (minTipY <= maxTipY) {
      const targetTipY = Math.max(anchor.bottom + 2, baseY - 16);
      const tipX = clamp(anchor.anchorX, safe.x + 8, safe.x + safe.w - 8);
      const tipY = clamp(targetTipY, minTipY, maxTipY);
      tail = { dir, baseX, baseY, tipX, tipY };
    }
  } else if (dir === 'right') {
    const baseX = bubbleRect.x + bubbleRect.w;
    const baseY = clamp(anchor.centerY, bubbleRect.y + padBase, bubbleRect.y + bubbleRect.h - padBase);
    const minTipX = baseX + 4;
    const maxTipX = safe.x + safe.w - 4;
    if (minTipX <= maxTipX) {
      const targetLeft = anchor.left ?? anchor.anchorX;
      const targetTipX = Math.min(targetLeft - 2, baseX + 16);
      const tipX = clamp(targetTipX, minTipX, maxTipX);
      const tipY = clamp(anchor.centerY, safe.y + 8, safe.y + safe.h - 8);
      tail = { dir, baseX, baseY, tipX, tipY };
    }
  } else if (dir === 'left') {
    const baseX = bubbleRect.x;
    const baseY = clamp(anchor.centerY, bubbleRect.y + padBase, bubbleRect.y + bubbleRect.h - padBase);
    const minTipX = safe.x + 4;
    const maxTipX = baseX - 4;
    if (minTipX <= maxTipX) {
      const targetRight = anchor.right ?? anchor.anchorX;
      const targetTipX = Math.max(targetRight + 2, baseX - 16);
      const tipX = clamp(targetTipX, minTipX, maxTipX);
      const tipY = clamp(anchor.centerY, safe.y + 8, safe.y + safe.h - 8);
      tail = { dir, baseX, baseY, tipX, tipY };
    }
  }
  if (tail && (pointInBox(tail.tipX, tail.tipY, bubbleRect) || pointInBox(tail.tipX, tail.tipY, feedbackRect))) {
    return null;
  }
  return tail;
}

/**
 * General 4-direction stage-aware placement for pixel NPC overhead speech bubbles.
 * Protects the joint bounding box of speaker + nameplate + adjacent stage props without
 * shrinking typography or touch controls, and guarantees tail tip never falls inside the bubble.
 */
function placeOverheadBubble(
  safe,
  anchor,
  { preferredW, minSideW, bh, feedbackH = 0, feedbackGap = 0, guardPad = 4, tailGap = 14, minTailGap = 10, fallbackY = null }
) {
  const hasFeedback = feedbackH > 0;
  const totalH = bh + (hasFeedback ? feedbackGap + feedbackH : 0);

  if (!anchor) {
    const bw = Math.min(preferredW, safe.w);
    const bx = Math.round(safe.x + (safe.w - bw) / 2);
    const by = clamp(fallbackY ?? Math.round(safe.y + (safe.h - totalH) / 2), safe.y, safe.y + safe.h - totalH);
    const bubbleRect = rr(bx, by, bw, bh);
    const feedbackRect = hasFeedback ? rr(bx, by + bh + feedbackGap, bw, feedbackH) : null;
    return { bubbleRect, feedbackRect, tail: null };
  }

  const spLeft = anchor.left ?? anchor.rect?.x ?? anchor.anchorX - 18;
  const spRight = anchor.right ?? (anchor.rect ? anchor.rect.x + anchor.rect.w : anchor.anchorX + 18);
  const protectedBounds =
    anchor.protectedBounds ?? rr(spLeft, anchor.top, Math.max(1, spRight - spLeft), Math.max(1, anchor.bottom - anchor.top));
  const guard = rr(
    protectedBounds.x - guardPad,
    protectedBounds.y - guardPad,
    protectedBounds.w + guardPad * 2,
    protectedBounds.h + guardPad * 2
  );

  const materialize = (bx, by, bw, dir) => {
    const feedbackAbove = hasFeedback && dir === 'down';
    const bubbleY = feedbackAbove ? by + feedbackH + feedbackGap : by;
    const bubbleRect = rr(bx, bubbleY, bw, bh);
    const feedbackRect = hasFeedback
      ? feedbackAbove
        ? rr(bx, by, bw, feedbackH)
        : rr(bx, bubbleY + bh + feedbackGap, bw, feedbackH)
      : null;
    const tail = buildTailForDirection(dir, bubbleRect, feedbackRect, anchor, safe);
    return { bubbleRect, feedbackRect, tail };
  };

  // 1. ABOVE protected stage cluster (preferred: leaves full lower stage & props unobstructed)
  {
    const bw = Math.min(preferredW, safe.w);
    const maxTopY = guard.y - minTailGap - totalH;
    if (maxTopY >= safe.y) {
      const bx = clamp(Math.round(anchor.anchorX - bw / 2), safe.x, safe.x + safe.w - bw);
      const by = clamp(guard.y - tailGap - totalH, safe.y, maxTopY);
      const foot = rr(bx, by, bw, totalH);
      if (inside(foot, safe) && !rectsOverlap(foot, protectedBounds)) {
        return materialize(bx, by, bw, 'down');
      }
    }
  }

  // 2. BELOW protected stage cluster (clean when speaker stands near top edge)
  let belowCand = null;
  {
    const bw = Math.min(preferredW, safe.w);
    const minBotY = guard.y + guard.h + minTailGap;
    if (minBotY + totalH <= safe.y + safe.h) {
      const bx = clamp(Math.round(anchor.anchorX - bw / 2), safe.x, safe.x + safe.w - bw);
      const by = clamp(guard.y + guard.h + tailGap, minBotY, safe.y + safe.h - totalH);
      const foot = rr(bx, by, bw, totalH);
      if (inside(foot, safe) && !rectsOverlap(foot, protectedBounds)) {
        belowCand = materialize(bx, by, bw, 'up');
      }
    }
  }

  // 3. SIDE stage/subtitle partition (LEFT or RIGHT of protected cluster)
  const sideCandidates = [];
  if (totalH <= safe.h) {
    // RIGHT of protected cluster (tail points left toward speaker)
    const minRightX = guard.x + guard.w + minTailGap;
    const availRight = safe.x + safe.w - minRightX;
    if (availRight >= minSideW) {
      const bw = Math.min(preferredW, availRight);
      const bx = clamp(guard.x + guard.w + tailGap, minRightX, safe.x + safe.w - bw);
      const by = clamp(Math.round(anchor.centerY - totalH / 2), safe.y, safe.y + safe.h - totalH);
      const foot = rr(bx, by, bw, totalH);
      if (inside(foot, safe) && !rectsOverlap(foot, protectedBounds)) {
        const directSight = protectedBounds.x + protectedBounds.w - spRight <= 8;
        sideCandidates.push({ bw, directSight, result: materialize(bx, by, bw, 'left') });
      }
    }
    // LEFT of protected cluster (tail points right toward speaker)
    const maxLeftEnd = guard.x - minTailGap;
    const availLeft = maxLeftEnd - safe.x;
    if (availLeft >= minSideW) {
      const bw = Math.min(preferredW, availLeft);
      const bx = clamp(guard.x - tailGap - bw, safe.x, maxLeftEnd - bw);
      const by = clamp(Math.round(anchor.centerY - totalH / 2), safe.y, safe.y + safe.h - totalH);
      const foot = rr(bx, by, bw, totalH);
      if (inside(foot, safe) && !rectsOverlap(foot, protectedBounds)) {
        const directSight = spLeft - protectedBounds.x <= 8;
        sideCandidates.push({ bw, directSight, result: materialize(bx, by, bw, 'right') });
      }
    }
  }

  if (belowCand) return belowCand;
  if (sideCandidates.length > 0) {
    sideCandidates.sort((a, b) => Number(b.directSight) - Number(a.directSight) || b.bw - a.bw);
    return sideCandidates[0].result;
  }

  // 4. Degenerate tight-viewport fallback: minimize overlap with protectedBounds, never emit inside-box tail
  const bw = Math.min(preferredW, safe.w);
  const centeredX = clamp(Math.round(anchor.anchorX - bw / 2), safe.x, safe.x + safe.w - bw);
  const fallbacks = [
    { bx: centeredX, by: safe.y, dir: 'down' },
    { bx: centeredX, by: clamp(safe.y + safe.h - totalH, safe.y, safe.y + safe.h - totalH), dir: 'up' },
    { bx: safe.x, by: clamp(Math.round(anchor.centerY - totalH / 2), safe.y, safe.y + safe.h - totalH), dir: 'right' },
    { bx: safe.x + safe.w - bw, by: clamp(Math.round(anchor.centerY - totalH / 2), safe.y, safe.y + safe.h - totalH), dir: 'left' },
  ];
  let best = fallbacks[0];
  let bestOverlap = Infinity;
  for (const cand of fallbacks) {
    const area = rectOverlapArea(rr(cand.bx, cand.by, bw, totalH), protectedBounds);
    if (area < bestOverlap) {
      bestOverlap = area;
      best = cand;
    }
  }
  const res = materialize(best.bx, best.by, bw, best.dir);
  if (res.tail) {
    // Only keep tail when speaker edge is genuinely outside the chosen bubble direction
    const b = res.bubbleRect;
    const validDir =
      (best.dir === 'down' && anchor.top > b.y + b.h + 3) ||
      (best.dir === 'up' && anchor.bottom < b.y - 3) ||
      (best.dir === 'right' && spLeft > b.x + b.w + 3) ||
      (best.dir === 'left' && spRight < b.x - 3);
    if (!validDir) res.tail = null;
  }
  return res;
}

/**
 * Pure non-overlapping, canvas-clamped geometry for any scene beat presentation style.
 * Guarantees every box fits strictly inside `sceneBounds` inset by `SCENE_EDGE_MARGIN`.
 */
export function sceneOverlayLayout(sceneBounds, snap, { anchor = null } = {}) {
  const narrow = isNarrowViewport(sceneBounds);
  if (narrow) {
    const m = 10;
    const safe = rr(sceneBounds.x + m, sceneBounds.y + m, sceneBounds.w - m * 2, sceneBounds.h - m * 2);
    const portrait = sceneBounds.w < sceneBounds.h;
    const style = snap?.presentationStyle ?? 'overhead-speech';
    const hasFeedback = !!snap?.hasFeedback;
    const fbText = hasFeedback ? (snap?.feedback ?? []).join(' ｜ ') : '';
    const fbEstW = Math.max(180, (portrait ? safe.w : Math.min(620, safe.w)) - 106);
    const feedbackH = hasFeedback ? (estimateWrappedLines(fbText, 14, fbEstW) > 1 ? 58 : 42) : 0;
    const feedbackGap = hasFeedback ? 8 : 0;

    let leftPortraitRect = null;
    let rightPortraitRect = null;
    let bubbleRect = null;
    let feedbackRect = null;
    let tail = null;
    let thoughtDots = [];

    if (style === 'portrait-dialogue') {
      const bw = safe.w;
      const bh = portrait ? (hasFeedback ? 248 : 264) : (hasFeedback ? 160 : 188);
      const totalH = bh + feedbackGap + feedbackH;
      const bx = safe.x;
      const by = clamp(safe.y + safe.h - totalH, safe.y, safe.y + safe.h - totalH);
      bubbleRect = rr(bx, by, bw, bh);

      const availTopH = by - safe.y - 12;
      if (portrait) {
        const pw = Math.min(168, Math.floor((safe.w - 14) / 2));
        const ph = clamp(availTopH, 130, 206);
        const py = Math.max(safe.y, by - ph - 14);
        if (snap?.counterpartId) {
          const totalPW = pw * 2 + 14;
          const px0 = Math.round(safe.x + (safe.w - totalPW) / 2);
          leftPortraitRect = rr(px0, py, pw, ph);
          rightPortraitRect = rr(px0 + pw + 14, py, pw, ph);
        } else {
          leftPortraitRect = rr(safe.x + 12, py, pw, ph);
        }
      } else {
        const ph = clamp(availTopH, 112, 162);
        const pw = clamp(Math.round(ph * 0.84), 108, 142);
        const py = Math.max(safe.y, by - ph - 10);
        leftPortraitRect = rr(safe.x + 12, py, pw, ph);
        rightPortraitRect = snap?.counterpartId ? rr(safe.x + safe.w - 12 - pw, py, pw, ph) : null;
      }
    } else if (style === 'thought') {
      if (portrait) {
        const bw = safe.w;
        const bh = hasFeedback ? 248 : 264;
        const totalH = bh + feedbackGap + feedbackH;
        const bx = safe.x;
        const by = clamp(safe.y + safe.h - totalH, safe.y, safe.y + safe.h - totalH);
        bubbleRect = rr(bx, by, bw, bh);

        const availTopH = by - safe.y - 28;
        const pw = Math.min(162, Math.floor((safe.w - 16) / 2));
        const ph = clamp(availTopH, 128, 198);
        const py = Math.max(safe.y, by - ph - 32);
        leftPortraitRect = rr(safe.x + 10, py, pw, ph);
        if (snap?.counterpartId) {
          rightPortraitRect = rr(safe.x + safe.w - 10 - pw, py, pw, ph);
        }
        const sx = leftPortraitRect.x + Math.round(leftPortraitRect.w * 0.55);
        const sy = leftPortraitRect.y + leftPortraitRect.h + 6;
        const ex = bubbleRect.x + 88;
        const ey = bubbleRect.y - 6;
        thoughtDots = [
          { x: Math.round(sx + (ex - sx) * 0.15), y: Math.round(sy + (ey - sy) * 0.15), r: 4 },
          { x: Math.round(sx + (ex - sx) * 0.5), y: Math.round(sy + (ey - sy) * 0.5), r: 5.5 },
          { x: Math.round(sx + (ex - sx) * 0.85), y: Math.round(sy + (ey - sy) * 0.85), r: 7.5 },
        ];
      } else if (snap?.counterpartId) {
        const bw = safe.w;
        const bh = hasFeedback ? 160 : 188;
        const totalH = bh + feedbackGap + feedbackH;
        const bx = safe.x;
        const by = clamp(safe.y + safe.h - totalH, safe.y, safe.y + safe.h - totalH);
        bubbleRect = rr(bx, by, bw, bh);
        const ph = clamp(by - safe.y - 16, 110, 158);
        const pw = clamp(Math.round(ph * 0.84), 106, 138);
        const py = Math.max(safe.y, by - ph - 14);
        leftPortraitRect = rr(safe.x + 12, py, pw, ph);
        rightPortraitRect = rr(safe.x + safe.w - 12 - pw, py, pw, ph);
        thoughtDots = [
          { x: leftPortraitRect.x + pw + 10, y: leftPortraitRect.y + ph - 26, r: 4 },
          { x: leftPortraitRect.x + pw + 22, y: leftPortraitRect.y + ph - 12, r: 5.5 },
          { x: leftPortraitRect.x + pw + 36, y: by - 4, r: 7 },
        ];
      } else {
        const pw = 148;
        const ph = clamp(safe.h - 110, 160, 210);
        const py = Math.round(safe.y + (safe.h - ph) / 2);
        leftPortraitRect = rr(safe.x + 8, py, pw, ph);
        const bw = clamp(safe.w - pw - 48, 320, 620);
        const bh = hasFeedback ? 186 : 216;
        const totalH = bh + feedbackGap + feedbackH;
        const bx = clamp(leftPortraitRect.x + pw + 38, safe.x, safe.x + safe.w - bw);
        const by = clamp(Math.round(safe.y + (safe.h - totalH) / 2), safe.y, safe.y + safe.h - totalH);
        bubbleRect = rr(bx, by, bw, bh);
        const startX = bubbleRect.x - 10;
        const startY = bubbleRect.y + Math.round(bubbleRect.h * 0.5);
        const endX = leftPortraitRect.x + leftPortraitRect.w + 8;
        const endY = leftPortraitRect.y + Math.round(leftPortraitRect.h * 0.45);
        thoughtDots = [
          { x: Math.round(startX + (endX - startX) * 0.14), y: Math.round(startY + (endY - startY) * 0.14), r: 7.5 },
          { x: Math.round(startX + (endX - startX) * 0.5), y: Math.round(startY + (endY - startY) * 0.5), r: 5.5 },
          { x: Math.round(startX + (endX - startX) * 0.85), y: Math.round(startY + (endY - startY) * 0.85), r: 3.5 },
        ];
      }
    } else {
      // Narrow overhead-speech around pixel NPC & protected stage props (projected into viewport CSS px)
      const placed = placeOverheadBubble(safe, anchor, {
        preferredW: Math.min(portrait ? safe.w : 440, safe.w),
        minSideW: 312,
        bh: portrait ? 230 : 186,
        feedbackH,
        feedbackGap,
        guardPad: 4,
        tailGap: 14,
        minTailGap: 10,
      });
      bubbleRect = placed.bubbleRect;
      feedbackRect = placed.feedbackRect;
      tail = placed.tail;
    }

    // 44px-tall non-overlapping touch controls inside bottom of bubbleRect
    const padX = 12;
    const ctrlH = 44;
    const ctrlY = bubbleRect.y + bubbleRect.h - ctrlH - 10;
    const gap = 8;
    const innerW = bubbleRect.w - padX * 2;
    const replayW = innerW >= 500 ? 96 : 78;
    const skipW = innerW >= 500 ? 96 : 78;
    const advW = innerW >= 500 ? 156 : clamp(innerW - replayW - skipW - gap * 2, 112, 168);
    const advRect = rr(bubbleRect.x + bubbleRect.w - padX - advW, ctrlY, advW, ctrlH);
    const skipRect = rr(advRect.x - gap - skipW, ctrlY, skipW, ctrlH);
    const replayRect = rr(skipRect.x - gap - replayW, ctrlY, replayW, ctrlH);

    if (!feedbackRect && hasFeedback) {
      feedbackRect = rr(bubbleRect.x, bubbleRect.y + bubbleRect.h + feedbackGap, bubbleRect.w, feedbackH);
    }

    const rectsToCheck = [
      bubbleRect,
      advRect,
      skipRect,
      replayRect,
      ...(leftPortraitRect ? [leftPortraitRect] : []),
      ...(rightPortraitRect ? [rightPortraitRect] : []),
      ...(feedbackRect ? [feedbackRect] : []),
    ];
    const clampedInsideCanvas = rectsToCheck.every(rc => inside(rc, safe));

    return {
      mode: 'narrow',
      orientation: portrait ? 'portrait' : 'landscape',
      safe,
      style,
      leftPortraitRect,
      rightPortraitRect,
      bubbleRect,
      tail,
      thoughtDots,
      feedbackRect,
      controls: {
        advance: advRect,
        skip: skipRect,
        replay: replayRect,
      },
      metrics: {
        speakerBadgeSize: 15,
        modeTagSize: 14,
        counterSize: 14,
        textSize: style === 'overhead-speech' ? 16 : 17,
        hintSize: 14,
        buttonSize: 14,
        feedbackSize: 14,
        minFontSize: 14,
        minControlHeight: ctrlH,
      },
      clampedInsideCanvas,
    };
  }

  const m = SCENE_EDGE_MARGIN;
  const safe = rr(sceneBounds.x + m, sceneBounds.y + m, sceneBounds.w - m * 2, sceneBounds.h - m * 2);
  const style = snap?.presentationStyle ?? 'overhead-speech';
  const hasFeedback = !!snap?.hasFeedback;
  const feedbackH = hasFeedback ? 38 : 0;
  const feedbackGap = hasFeedback ? 8 : 0;

  let leftPortraitRect = null;
  let rightPortraitRect = null;
  let bubbleRect = null;
  let feedbackRect = null;
  let tail = null;
  let thoughtDots = [];

  if (style === 'portrait-dialogue') {
    leftPortraitRect = rr(safe.x + 56, safe.y + 136, 236, 336);
    rightPortraitRect = snap?.counterpartId ? rr(safe.x + safe.w - 56 - 236, safe.y + 136, 236, 336) : null;
    const bw = Math.min(960, safe.w - 80);
    const bh = hasFeedback ? 196 : 216;
    const totalH = bh + feedbackGap + feedbackH;
    const bx = Math.round(safe.x + (safe.w - bw) / 2);
    const by = clamp(safe.y + safe.h - totalH - 18, safe.y, safe.y + safe.h - totalH);
    bubbleRect = rr(bx, by, bw, bh);
  } else if (style === 'thought') {
    leftPortraitRect = rr(safe.x + 56, safe.y + 168, 220, 316);
    if (snap?.counterpartId) {
      rightPortraitRect = rr(safe.x + safe.w - 56 - 220, safe.y + 168, 220, 316);
    }
    const bw = Math.min(736, safe.w - 360);
    const bh = 204;
    const totalH = bh + feedbackGap + feedbackH;
    const bx = clamp(leftPortraitRect.x + leftPortraitRect.w + 48, safe.x, safe.x + safe.w - bw);
    const by = clamp(safe.y + 206, safe.y, safe.y + safe.h - totalH);
    bubbleRect = rr(bx, by, bw, bh);
    // 3 descending circular thought bubbles leading from bubble left toward investigator portrait
    const startX = bubbleRect.x - 12;
    const startY = bubbleRect.y + Math.round(bubbleRect.h * 0.56);
    const endX = leftPortraitRect.x + leftPortraitRect.w + 10;
    const endY = leftPortraitRect.y + 112;
    thoughtDots = [
      { x: Math.round(startX + (endX - startX) * 0.12), y: Math.round(startY + (endY - startY) * 0.12), r: 8 },
      { x: Math.round(startX + (endX - startX) * 0.48), y: Math.round(startY + (endY - startY) * 0.48), r: 5.5 },
      { x: Math.round(startX + (endX - startX) * 0.84), y: Math.round(startY + (endY - startY) * 0.84), r: 3.5 },
    ];
  } else {
    // overhead-speech around pixel NPC & protected stage props (or safe center fallback if anchor unavailable)
    const placed = placeOverheadBubble(safe, anchor, {
      preferredW: Math.min(488, safe.w - 24),
      minSideW: 340,
      bh: 166,
      feedbackH,
      feedbackGap,
      guardPad: 6,
      tailGap: 18,
      minTailGap: 12,
      fallbackY: Math.round(safe.y + 186),
    });
    bubbleRect = placed.bubbleRect;
    feedbackRect = placed.feedbackRect;
    tail = placed.tail;
  }

  // Controls strip strictly inside bottom of bubbleRect (zero overlap)
  const ctrlY = bubbleRect.y + bubbleRect.h - 44;
  const ctrlH = 32;
  const advW = style === 'overhead-speech' ? 104 : 124;
  const skipW = 74;
  const replayW = 74;
  const gap = 8;
  const advRect = rr(bubbleRect.x + bubbleRect.w - 14 - advW, ctrlY, advW, ctrlH);
  const skipRect = rr(advRect.x - gap - skipW, ctrlY, skipW, ctrlH);
  const replayRect = rr(skipRect.x - gap - replayW, ctrlY, replayW, ctrlH);

  if (!feedbackRect && hasFeedback) {
    feedbackRect = rr(bubbleRect.x, bubbleRect.y + bubbleRect.h + feedbackGap, bubbleRect.w, feedbackH);
  }

  const rectsToCheck = [
    bubbleRect,
    advRect,
    skipRect,
    replayRect,
    ...(leftPortraitRect ? [leftPortraitRect] : []),
    ...(rightPortraitRect ? [rightPortraitRect] : []),
    ...(feedbackRect ? [feedbackRect] : []),
  ];
  const clampedInsideCanvas = rectsToCheck.every(rc => inside(rc, safe));

  return {
    safe,
    style,
    leftPortraitRect,
    rightPortraitRect,
    bubbleRect,
    tail,
    thoughtDots,
    feedbackRect,
    controls: {
      advance: advRect,
      skip: skipRect,
      replay: replayRect,
    },
    clampedInsideCanvas,
  };
}

function drawWitchBust(r, box, alpha = 1) {
  const cx = box.x + box.w / 2;
  const u = Math.min(box.w / 140, box.h / 190);
  const py = box.y + box.h - 14 * u;
  const px = (dx, dy, w, h, c, a = 1) =>
    r.rect(cx + dx * u, py + dy * u, w * u, h * u, c, a * alpha);

  // Atmospheric moonlit halo behind silhouette
  r.circle(cx, py - 102 * u, 48 * u, '#433052', 0.55 * alpha);
  // Wide-brimmed witch hat
  px(-50, -148, 100, 10, '#231d33');
  px(-40, -154, 80, 7, '#2d2442');
  px(-26, -172, 52, 20, '#2a223d');
  px(-16, -184, 32, 14, '#34294a');
  px(-26, -153, 52, 5, '#c9935a'); // hat band
  px(-6, -154, 12, 7, '#e4b378'); // brass buckle
  // Silver-lavender hair & face
  px(-30, -138, 60, 52, '#a795b8');
  px(-34, -126, 12, 54, '#8d7ca1');
  px(22, -126, 12, 54, '#8d7ca1');
  px(-20, -134, 40, 40, '#ecd3c3');
  // Eyes & expression
  px(-12, -118, 7, 3, '#382538');
  px(5, -118, 7, 3, '#382538');
  px(-10, -116, 4, 3, '#d99e4e');
  px(7, -116, 4, 3, '#d99e4e');
  px(-5, -104, 11, 2, '#9e5363');
  // Neck & crimson collar ribbon
  px(-9, -94, 18, 16, '#dfc1b0');
  px(-14, -82, 28, 8, '#8d3b52');
  px(-4, -76, 8, 16, '#b34b66');
  // Deep plum mantle & cloak
  px(-46, -78, 92, 76, '#33243e');
  px(-36, -78, 72, 76, '#463154');
  px(-44, -76, 14, 72, '#2a1d33');
  px(30, -76, 14, 72, '#2a1d33');
  px(-18, -76, 4, 70, '#c9935a', 0.8);
  px(14, -76, 4, 70, '#c9935a', 0.8);
}

function drawHeroBust(r, box, alpha = 1) {
  const cx = box.x + box.w / 2;
  const u = Math.min(box.w / 140, box.h / 190);
  const py = box.y + box.h - 14 * u;
  const px = (dx, dy, w, h, c, a = 1) =>
    r.rect(cx + dx * u, py + dy * u, w * u, h * u, c, a * alpha);

  // Subtle lantern backdrop halo
  r.circle(cx, py - 104 * u, 46 * u, '#344149', 0.55 * alpha);
  // Messy traveler dark hair
  px(-28, -156, 56, 26, '#2a2630');
  px(-32, -142, 10, 32, '#242029');
  px(22, -142, 10, 32, '#242029');
  px(-18, -162, 34, 8, '#36303d');
  // Face + subtle left-ear notch detail
  px(-22, -138, 44, 44, '#d9ad8e');
  px(-26, -124, 5, 13, '#cfa182'); // right side of portrait = left ear
  px(21, -124, 5, 13, '#cfa182');
  px(23, -121, 3, 3, '#242029'); // subtle old notch on ear rim
  // Brows, eyes, guarded mouth
  px(-14, -124, 9, 2, '#2a2026');
  px(5, -124, 9, 2, '#2a2026');
  px(-12, -119, 6, 3, '#2d242c');
  px(6, -119, 6, 3, '#2d242c');
  px(-6, -104, 13, 2, '#8b5752');
  // Neck & traveler ochre scarf
  px(-10, -94, 20, 14, '#c79a7b');
  px(-34, -84, 68, 16, '#a5794d');
  px(-28, -80, 56, 8, '#c89b66');
  px(10, -70, 14, 28, '#936a43');
  // Weathered dark-teal traveler coat & tucked parchment scroll edge
  px(-48, -70, 96, 68, '#28363e');
  px(-38, -70, 76, 68, '#344751');
  px(-46, -68, 14, 64, '#212d34');
  px(32, -68, 14, 64, '#212d34');
  px(-28, -44, 18, 22, '#dfd0b0'); // rolled contract edge
  px(-26, -40, 14, 2, '#8c6e54');
  px(-26, -34, 12, 2, '#8c6e54');
}

function drawPortraitFrame(r, box, { speakerId, label, dimmed, activeTag, accent = P.brass }) {
  const prof = getSpeakerProfile(speakerId);
  const frameBg = dimmed ? '#181722' : '#242030';
  const frameBorder = dimmed ? '#4e4556' : accent;
  const imgAlpha = dimmed ? 0.44 : 1;

  // Drop shadow
  r.rect(box.x + 5, box.y + 7, box.w, box.h, '#09080d', dimmed ? 0.45 : 0.72);
  fill(r, box, frameBg, dimmed ? 0.92 : 0.98);
  stroke(r, box, frameBorder, dimmed ? 1.5 : 2.5);
  if (!dimmed) trimCorners(r, box, accent, 2.5, 14);

  const compactHeader = box.w < 200;
  const artTopPad = compactHeader ? 36 : 8;
  const artBox = rr(box.x + 8, box.y + artTopPad, box.w - 16, Math.max(48, box.h - artTopPad - 44));
  fill(r, artBox, dimmed ? '#161620' : '#1d1c2b');
  if (prof.portraitImage) {
    const drawn = r.image(prof.portraitImage, artBox.x, artBox.y, artBox.w, artBox.h, {
      fit: 'contain',
      sourceWidth: 100,
      sourceHeight: 246,
      alpha: imgAlpha,
    });
    if (!drawn) {
      // Deterministic silhouette fallback while SVG loads
      r.circle(artBox.x + artBox.w / 2, artBox.y + artBox.h * 0.34, 28, '#4e6372', imgAlpha);
      r.rect(artBox.x + artBox.w / 2 - 36, artBox.y + artBox.h * 0.48, 72, artBox.h * 0.44, '#394654', imgAlpha);
    }
  } else if (prof.portraitStyle === 'witch') {
    drawWitchBust(r, artBox, imgAlpha);
  } else if (prof.portraitStyle === 'hero') {
    drawHeroBust(r, artBox, imgAlpha);
  }

  if (dimmed) {
    r.rect(artBox.x, artBox.y, artBox.w, artBox.h, '#0c0b12', 0.46);
  }

  // Name plate at bottom of portrait frame
  const nameBar = rr(box.x + 6, box.y + box.h - 40, box.w - 12, 34);
  fill(r, nameBar, dimmed ? '#191722' : '#2c222a');
  stroke(r, nameBar, dimmed ? '#403846' : P.dim, 1);
  f(r, label, nameBar.x + nameBar.w / 2, nameBar.y + 7, {
    size: 16,
    color: dimmed ? '#8b818c' : P.pale,
    weight: 720,
    align: 'center',
    maxWidth: nameBar.w - 12,
    maxLines: 1,
  });

  if (!dimmed && activeTag) {
    const tagFont = compactHeader ? 14 : 11;
    const tagH = compactHeader ? 26 : 22;
    const tagW = chipWidth(activeTag, tagFont, 16, 56, box.w - 16);
    const tagY = compactHeader ? box.y + 6 : box.y + 8;
    const tagRect = rr(box.x + box.w - tagW - 8, tagY, tagW, tagH);
    fill(r, tagRect, '#1e2733', 0.94);
    stroke(r, tagRect, accent, 1.2);
    f(r, activeTag, tagRect.x + tagRect.w / 2, tagRect.y + Math.floor((tagH - tagFont * 1.35) / 2), {
      size: tagFont,
      color: accent,
      weight: 720,
      align: 'center',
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
  { worldHotspots = [], typewriter = true, callbacks = {} } = {}
) {
  const snap = getSceneBeatSnapshot(player, nowMs, { typewriter });
  if (!snap) return null;

  const anchor =
    snap.presentationStyle === 'overhead-speech'
      ? (() => {
          const rawAnchor = findSpeakerAnchor(worldHotspots, snap.beat, player.actionId);
          if (!rawAnchor) return null;
          if (isNarrowViewport(sceneBounds) && typeof r.logicalToViewportCss === 'function') {
            return projectSpeakerAnchorToViewport(rawAnchor, r);
          }
          return rawAnchor;
        })()
      : null;
  const layout = sceneOverlayLayout(sceneBounds, snap, { anchor });
  const isNarrow = layout.mode === 'narrow';

  // Soft scrim: lighter for overhead-speech so pixel NPC stays clearly visible
  const scrimAlpha = snap.presentationStyle === 'overhead-speech' ? 0.34 : 0.56;
  r.rect(sceneBounds.x, sceneBounds.y, sceneBounds.w, sceneBounds.h, '#0d0c14', scrimAlpha);

  // Full-screen blocker registered FIRST so NO underlying scene hotspot, minimap, or HUD can be clicked!
  hit?.({
    x: sceneBounds.x,
    y: sceneBounds.y,
    w: sceneBounds.w,
    h: sceneBounds.h,
    id: 'scene-play:backdrop',
    label: snap.fullyRevealed ? (snap.isLastBeat ? '完成本段' : '下一拍') : '显示整句',
    kind: 'scene-backdrop',
    hidden: true,
    tabSkip: true,
    run: () => callbacks.onAdvance?.(),
  });

  // Portraits for portrait-dialogue and thought styles
  if (layout.leftPortraitRect) {
    drawPortraitFrame(r, layout.leftPortraitRect, {
      speakerId: 'investigator',
      label: snap.beat.speakerId === 'investigator' ? snap.beat.speakerLabel : '调查员',
      dimmed: snap.speakerDimming.left,
      activeTag: !snap.speakerDimming.left ? (snap.presentationStyle === 'thought' ? '思考中' : '发言中') : null,
      accent: P.teal,
    });
  }
  if (layout.rightPortraitRect && snap.counterpartId) {
    const rightProf = getSpeakerProfile(snap.counterpartId);
    const rightLabel =
      snap.beat.speakerId === snap.counterpartId ? snap.beat.speakerLabel : snap.counterpartLabel || snap.counterpartId;
    drawPortraitFrame(r, layout.rightPortraitRect, {
      speakerId: snap.counterpartId,
      label: rightLabel,
      dimmed: snap.speakerDimming.right,
      activeTag: !snap.speakerDimming.right ? '发言中' : null,
      accent: rightProf.accent || P.brass,
    });
  }

  // Thought dot trail (distinct investigator thought style)
  if (snap.presentationStyle === 'thought' && layout.thoughtDots.length) {
    for (const dot of layout.thoughtDots) {
      r.circle(dot.x, dot.y, dot.r + 1.5, P.thoughtBorder, 0.88);
      r.circle(dot.x, dot.y, dot.r, P.thoughtBg, 0.96);
    }
  }

  // Overhead speech pointer tail pointing toward pixel NPC (supports all 4 directions)
  if (snap.presentationStyle === 'overhead-speech' && layout.tail) {
    const t = layout.tail;
    if (t.dir === 'left' || t.dir === 'right') {
      r.line(t.baseX, t.baseY - 8, t.tipX, t.tipY, P.speechBorder, 2.2);
      r.line(t.baseX, t.baseY + 8, t.tipX, t.tipY, P.speechBorder, 2.2);
    } else {
      r.line(t.baseX - 8, t.baseY, t.tipX, t.tipY, P.speechBorder, 2.2);
      r.line(t.baseX + 8, t.baseY, t.tipX, t.tipY, P.speechBorder, 2.2);
    }
    r.circle(t.tipX, t.tipY, 3, P.speechBorder);
  }

  // Main Bubble Frame
  const b = layout.bubbleRect;
  const isThought = snap.presentationStyle === 'thought';
  const bubbleBg = isThought ? P.thoughtBg : P.speechBg;
  const bubbleBorder = isThought ? P.thoughtBorder : P.speechBorder;

  r.rect(b.x + 6, b.y + 8, b.w, b.h, '#09080f', 0.72);
  fill(r, b, bubbleBg, 0.97);
  stroke(r, b, bubbleBorder, 2);
  if (isThought) {
    // Inner subtle dashed-feel frame to unmistakably distinguish Thought from Speech
    stroke(r, rr(b.x + 6, b.y + 6, b.w - 12, b.h - 12), '#3c6e78', 1, 0.85);
    for (let dx = 18; dx < b.w - 22; dx += 22) {
      r.rect(b.x + dx, b.y + 2, 10, 2, P.teal, 0.75);
      r.rect(b.x + dx, b.y + b.h - 4, 10, 2, P.teal, 0.75);
    }
  } else {
    trimCorners(r, b, bubbleBorder, 2.5, 14);
  }

  // Header row inside bubble: Speaker badge + Mode chip + Beat counter
  const modeTag = isThought ? '内心思考' : snap.presentationStyle === 'portrait-dialogue' ? '当面对谈' : '现场发言';
  const speakerBadgeText = snap.beat.speakerLabel;
  const badgeFontSize = isNarrow ? 15 : 14;
  const chipFontSize = isNarrow ? 14 : 11;
  const counterFontSize = isNarrow ? 14 : 13;
  const spH = isNarrow ? 28 : 26;
  const spW = chipWidth(speakerBadgeText, badgeFontSize, 22, 64, isNarrow ? 140 : 180);
  const spRect = rr(b.x + 14, b.y + 10, spW, spH);
  fill(r, spRect, isThought ? P.thoughtChipBg : P.speechChipBg);
  stroke(r, spRect, bubbleBorder, 1.3);
  f(r, speakerBadgeText, spRect.x + spRect.w / 2, spRect.y + Math.floor((spH - badgeFontSize * 1.35) / 2), {
    size: badgeFontSize,
    color: isThought ? P.teal : P.brass,
    weight: 740,
    align: 'center',
  });

  const mtH = isNarrow ? 26 : 22;
  const mtW = chipWidth(modeTag, chipFontSize, 16, 62, 112);
  const mtRect = rr(spRect.x + spRect.w + 8, b.y + (isNarrow ? 11 : 14), mtW, mtH);
  const counterText = isNarrow ? `${snap.beatIndex + 1}/${snap.beatCount}` : `第 ${snap.beatIndex + 1} / ${snap.beatCount} 拍`;
  const counterReserve = isNarrow ? 54 : 108;
  if (mtRect.x + mtRect.w < b.x + b.w - counterReserve) {
    fill(r, mtRect, isThought ? '#1a2f3a' : '#2d2432');
    stroke(r, mtRect, isThought ? '#56a3a6' : '#856558', 1);
    f(r, modeTag, mtRect.x + mtRect.w / 2, mtRect.y + Math.floor((mtH - chipFontSize * 1.35) / 2), {
      size: chipFontSize,
      color: isThought ? P.blue : P.note,
      weight: 660,
      align: 'center',
    });
  }

  if (snap.isReplay) {
    const repTag = isNarrow ? '重看' : '重看 · 0耗时';
    const rw = chipWidth(repTag, chipFontSize, 14, 48, 110);
    const rrRect = rr(mtRect.x + mtRect.w + 6, b.y + (isNarrow ? 11 : 14), rw, mtH);
    if (rrRect.x + rrRect.w < b.x + b.w - counterReserve) {
      fill(r, rrRect, '#20302b');
      stroke(r, rrRect, P.jade, 1);
      f(r, repTag, rrRect.x + rrRect.w / 2, rrRect.y + Math.floor((mtH - chipFontSize * 1.35) / 2), {
        size: chipFontSize,
        color: P.jade,
        weight: 680,
        align: 'center',
      });
    }
  }

  f(r, counterText, b.x + b.w - 14, b.y + (isNarrow ? 14 : 16), {
    size: counterFontSize,
    color: P.note,
    weight: 640,
    align: 'right',
  });

  const divY = b.y + (isNarrow ? 44 : 44);
  r.rect(b.x + 14, divY, b.w - 28, 1, isThought ? '#32515f' : '#4f3e42');

  // Beat Text (one beat = one point, typewriter-aware)
  const textSize = isNarrow
    ? (snap.presentationStyle === 'overhead-speech' ? 16 : 17)
    : (snap.presentationStyle === 'overhead-speech' ? 17 : 20);
  const textLH = isNarrow
    ? (snap.presentationStyle === 'overhead-speech' ? 23 : 24)
    : (snap.presentationStyle === 'overhead-speech' ? 25 : 30);
  const quoteText = isThought ? `（${snap.visibleText}）` : snap.visibleText;
  const maxTextLines = isNarrow
    ? Math.max(2, Math.floor((layout.controls.advance.y - (divY + 8) - (layout.orientation === 'portrait' ? 24 : 6)) / textLH))
    : 3;
  f(r, quoteText, b.x + 16, divY + 8, {
    size: textSize,
    color: isThought ? '#d9f2ee' : P.pale,
    weight: isThought ? 520 : 560,
    maxWidth: b.w - 32,
    lineHeight: textLH,
    maxLines: maxTextLines,
  });

  // Beat Progress Dots & hint
  const hintStr = snap.fullyRevealed
    ? snap.isLastBeat
      ? '点击继续'
      : '点击下一拍'
    : '点击补全整句';
  const hintSize = isNarrow ? 14 : 12;
  if (isNarrow && layout.orientation === 'portrait') {
    const rowY = layout.controls.advance.y - 16;
    for (let i = 0; i < snap.beatCount; i++) {
      const dx = b.x + 20 + i * 16;
      const isCur = i === snap.beatIndex;
      const isDone = i < snap.beatIndex;
      r.circle(dx, rowY, isCur ? 4.5 : 3, isCur ? bubbleBorder : isDone ? P.jade : '#544a58');
    }
    const hintX = b.x + 24 + snap.beatCount * 16 + 6;
    f(r, hintStr, hintX, rowY - 10, { size: hintSize, color: P.muted, maxWidth: b.x + b.w - hintX - 14, maxLines: 1 });
  } else {
    const dotY = layout.controls.advance.y + Math.floor(layout.controls.advance.h / 2);
    const availLeftForDots = layout.controls.replay.x - (b.x + 16) - 6;
    const dotStep = snap.beatCount > 1 && availLeftForDots < snap.beatCount * 16 ? 12 : 16;
    const dotsSpan = snap.beatCount > 0 ? (snap.beatCount - 1) * dotStep + 10 : 0;
    if (dotsSpan <= availLeftForDots) {
      for (let i = 0; i < snap.beatCount; i++) {
        const dx = b.x + 20 + i * dotStep;
        const isCur = i === snap.beatIndex;
        const isDone = i < snap.beatIndex;
        r.circle(dx, dotY, isCur ? 4.5 : 3, isCur ? bubbleBorder : isDone ? P.jade : '#544a58');
      }
      const hintX = b.x + 24 + snap.beatCount * dotStep + 6;
      const maxHintW = layout.controls.replay.x - hintX - 8;
      if (maxHintW >= 68) {
        f(r, hintStr, hintX, dotY - Math.round(hintSize * 0.7), { size: hintSize, color: P.muted, maxWidth: maxHintW, maxLines: 1 });
      }
    }
  }

  // Control buttons inside bubble (registered AFTER backdrop so they take click priority)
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
  const advLabel = !snap.fullyRevealed ? '显示整句' : snap.isLastBeat ? '继续' : '下一拍';
  drawBtn(r, layout.controls.advance, ui, hit, 'scene-play:advance', advLabel, {
    chosen: snap.fullyRevealed,
    accent: isThought ? 'teal' : null,
    size: isNarrow ? 15 : 14,
    run: () => callbacks.onAdvance?.(),
  });

  // Independent System Feedback strip (STRICTLY outside character speech/thought)
  if (layout.feedbackRect && snap.feedback.length > 0) {
    const fb = layout.feedbackRect;
    fill(r, fb, '#171c26', 0.96);
    stroke(r, fb, '#53737c', 1.2);
    r.rect(fb.x + 1, fb.y + 1, 4, fb.h - 2, P.blue);
    const fbFont = isNarrow ? 14 : 11;
    const fbTagW = isNarrow ? 76 : 66;
    const fbTagH = isNarrow ? 26 : 22;
    const fbTag = rr(fb.x + 12, fb.y + Math.floor((fb.h - fbTagH) / 2), fbTagW, fbTagH);
    fill(r, fbTag, '#222f3c');
    stroke(r, fbTag, P.blue, 1);
    f(r, '系统反馈', fbTag.x + fbTag.w / 2, fbTag.y + Math.floor((fbTagH - fbFont * 1.35) / 2), {
      size: fbFont,
      color: P.blue,
      weight: 700,
      align: 'center',
    });
    const fbBodyFont = isNarrow ? 14 : 13;
    const fbTwoLines = isNarrow && fb.h >= 54;
    f(r, snap.feedback.join(' ｜ '), fbTag.x + fbTag.w + 10, fbTwoLines ? fb.y + 8 : fb.y + Math.floor((fb.h - fbBodyFont * 1.35) / 2), {
      size: fbBodyFont,
      color: P.pale,
      maxWidth: fb.w - fbTag.w - 30,
      lineHeight: 20,
      maxLines: fbTwoLines ? 2 : 1,
    });
  }

  return { snap, layout };
}

// ============================================================================
// 4. Clue Board Model, Pure Layout & WebGL Renderer
// ============================================================================

export function defaultSelectedCardId(board) {
  if (!board) return null;
  if (Array.isArray(board.leads) && board.leads.length > 0) {
    const lastLead = board.leads[board.leads.length - 1];
    if (lastLead?.anchor?.cardId) return lastLead.anchor.cardId;
  }
  if (Array.isArray(board.cards) && board.cards.length > 0) {
    return board.cards[board.cards.length - 1].id;
  }
  return null;
}

/**
 * Build a strictly read-only Clue Board view model from `investigation` (v1) + runtime context.
 * Works identically on the 3 S0 fixtures (`test/fixtures/v04-investigation.json`) AND live engine views.
 */
export function buildInvestigationBoardModel(rawInvestigation, runtime = {}) {
  const inv = normalizeInvestigationV1(rawInvestigation);
  if (!inv) return null;
  const board = inv.board;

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

  // Unique sources strictly deduplicated by `card.source`
  const uniqueSources = new Set(board.cards.map(c => c.source));
  const factCount = board.cards.filter(c => c.kind === 'fact').length;
  const claimCount = board.cards.filter(c => c.kind === 'claim').length;

  // Bind ONLY real public `identify` actions from runtime `view.actions` (and same-view `hotspots` when provided)
  const runtimeHotspots = Array.isArray(runtime.hotspots) ? runtime.hotspots : null;
  const identifyActions = Array.isArray(runtime.actions)
    ? runtime.actions
        .filter(a => a && (a.v03Type === 'identify' || a.type === 'identify'))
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
          if (runtimeHotspots && !spot) return null;
          const targetHotspotLabel =
            spot?.label || a.targetHotspotLabel || a.targetLabel || a.meta?.target || a.label;
          return {
            ...a,
            targetHotspotId: spot?.id ?? a.target ?? null,
            targetHotspotLabel,
          };
        })
        .filter(Boolean)
    : [];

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

  return {
    version: 1,
    lanes: board.lanes,
    cards: board.cards,
    cardsById,
    stacksByLane,
    links: board.links,
    leads: board.leads,
    leadByLane,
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
    { id: 'all', label: '全部泳道' },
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

  const gutterW = visibleLanes.length === 2 ? 68 : 0;
  const laneW =
    visibleLanes.length === 1
      ? innerW
      : Math.floor((innerW - gutterW * (visibleLanes.length - 1)) / Math.max(1, visibleLanes.length));

  const linkedEndpoints = new Set();
  for (const lk of boardModel.links) {
    linkedEndpoints.add(`${lk.from.cardId}::${lk.from.keyword}`);
    linkedEndpoints.add(`${lk.to.cardId}::${lk.to.keyword}`);
  }
  const leadAnchors = new Set(boardModel.leads.map(ld => `${ld.anchor.cardId}::${ld.anchor.keyword}`));

  visibleLanes.forEach((lane, laneIdx) => {
    const lx = innerX + laneIdx * (laneW + gutterW);
    const laneRect = rr(lx, lanesTop, laneW, lanesH);
    const laneHeaderRect = rr(lx + 1, lanesTop + 1, laneW - 2, 34);

    const lead = boardModel.leadByLane.get(lane.id) ?? null;
    const leadRect = lead ? rr(lx + 10, lanesTop + 40, laneW - 20, 44) : null;

    const stacks = boardModel.stacksByLane.get(lane.id) ?? [];
    const entries = buildLaneVisibleEntries(stacks, expandedSet);

    const cols = visibleLanes.length === 1 ? 3 : 2;
    const rows = 2;
    const perPage = cols * rows;
    const totalPages = Math.max(1, Math.ceil(entries.length / perPage));
    const page = clamp(pageByLane[lane.id] ?? 0, 0, totalPages - 1);
    const pageEntries = entries.slice(page * perPage, (page + 1) * perPage);

    const prevPageBtn = totalPages > 1 ? rr(lx + laneW - 114, lanesTop + 5, 50, 24) : null;
    const nextPageBtn = totalPages > 1 ? rr(lx + laneW - 58, lanesTop + 5, 50, 24) : null;

    const gridTop = leadRect ? leadRect.y + leadRect.h + 10 : lanesTop + 44;
    const gridH = lanesTop + lanesH - gridTop - 10;
    const padX = 10;
    const gapX = 12;
    const gapY = 12;
    const cardW = Math.floor((laneW - padX * 2 - gapX * (cols - 1)) / cols);
    const cardH = Math.floor((gridH - gapY * (rows - 1)) / rows);

    const cardBoxes = [];
    pageEntries.forEach((entry, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cx = lx + padX + col * (cardW + gapX);
      const cy = gridTop + row * (cardH + gapY);
      const rect = rr(cx, cy, cardW, cardH);

      const stackToggleRect =
        entry.isStackCollapsed || entry.isStackExpandedMember
          ? rr(rect.x + rect.w - 86, rect.y + 8, 78, 22)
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
      let kx = rect.x + 12;
      let ky = rect.y + rect.h - 56;
      const kwH = 22;
      for (const kw of kwList) {
        const kwW = chipWidth(kw, 12, 16, 44, rect.w - 24);
        if (kx + kwW > rect.x + rect.w - 10) {
          kx = rect.x + 12;
          ky += kwH + 6;
        }
        if (ky + kwH <= rect.y + rect.h - 6) {
          const kRect = rr(kx, ky, kwW, kwH);
          const isLinked = entry.memberCards.some(mc => linkedEndpoints.has(`${mc.id}::${kw}`));
          const isLeadAnchor = entry.memberCards.some(mc => leadAnchors.has(`${mc.id}::${kw}`));
          keywordRects.push({
            keyword: kw,
            rect: kRect,
            cx: Math.round(kRect.x + kRect.w / 2),
            cy: Math.round(kRect.y + kRect.h / 2),
            isLinked,
            isLeadAnchor,
          });
          kx += kwW + 6;
        }
      }

      const boxObj = {
        entry,
        card: entry.card,
        rect,
        stackToggleRect,
        keywordRects,
        laneId: lane.id,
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
      lead,
      leadRect,
      cardBoxes,
      page,
      totalPages,
      prevPageBtn,
      nextPageBtn,
      totalCardCount: boardModel.cards.filter(c => c.lane === lane.id).length,
      totalStackCount: stacks.length,
    });
  });

  // Link geometries strictly from boardModel.links
  const linkGeoms = [];
  const usedLabelRects = [];
  const gutterCenterX = visibleLanes.length === 2 ? Math.round(innerX + laneW + gutterW / 2) : null;

  boardModel.links.forEach((link, idx) => {
    const fromGeom = cardGeomById.get(link.from.cardId);
    const toGeom = cardGeomById.get(link.to.cardId);
    if (!fromGeom || !toGeom) return;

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
    let mid;
    if (crossLane && gutterCenterX != null) {
      const gx = gutterCenterX + ((idx % 3) - 1) * 8;
      points = [p1, { x: gx, y: p1.y }, { x: gx, y: p2.y }, p2];
      mid = { x: gx, y: Math.round((p1.y + p2.y) / 2) };
    } else {
      const mx = Math.round((p1.x + p2.x) / 2);
      const my = Math.round((p1.y + p2.y) / 2);
      points = [p1, { x: mx, y: p1.y }, { x: mx, y: p2.y }, p2];
      mid = { x: mx, y: my };
    }

    const lw = chipWidth(link.label, 11, 18, 72, 186);
    const lh = 22;
    let lx = clamp(Math.round(mid.x - lw / 2), innerX + 6, innerX + innerW - lw - 6);
    let ly = clamp(Math.round(mid.y - lh / 2), lanesTop + 40, lanesTop + lanesH - lh - 6);
    let labelRect = rr(lx, ly, lw, lh);

    // Deterministic vertical nudging so link label pills do not overlap each other
    for (let attempt = 0; attempt < 8; attempt++) {
      if (!usedLabelRects.some(u => overlaps(u, labelRect))) break;
      const step = (attempt % 2 === 0 ? 1 : -1) * Math.ceil((attempt + 1) / 2) * (lh + 4);
      ly = clamp(Math.round(mid.y - lh / 2) + step, lanesTop + 40, lanesTop + lanesH - lh - 6);
      labelRect = rr(lx, ly, lw, lh);
    }
    usedLabelRects.push(labelRect);

    linkGeoms.push({
      link,
      crossLane,
      points,
      labelRect,
    });
  });

  // Bottom strip: Selected Card Detail (left) + Identity Submission (right)
  const bottomY = lanesTop + lanesH + 10;
  const bottomH = panel.y + panel.h - bottomY - 14;
  const identityW = 438;
  const bottomGap = 12;
  const detailW = innerW - identityW - bottomGap;
  const detailBox = rr(innerX, bottomY, detailW, bottomH);
  const identityBox = rr(detailBox.x + detailBox.w + bottomGap, bottomY, identityW, bottomH);

  // Selected card
  const selectedCardId =
    uiState.selectedCardId && boardModel.cardsById.has(uiState.selectedCardId)
      ? uiState.selectedCardId
      : defaultSelectedCardId(boardModel);
  const selectedCard = selectedCardId ? boardModel.cardsById.get(selectedCardId) ?? null : null;

  // DerivedFrom jump button inside detailBox (only if derivedFrom refers to an existing card)
  const origCard =
    selectedCard?.derivedFrom && boardModel.cardsById.has(selectedCard.derivedFrom)
      ? boardModel.cardsById.get(selectedCard.derivedFrom)
      : null;
  const derivedJumpBtn = origCard
    ? rr(detailBox.x + detailBox.w - 194, detailBox.y + 10, 182, 26)
    : null;

  // Optional read-only sections inside detailBox
  let detailSectionRects = [];
  if (selectedCard?.sections?.length) {
    const secCount = selectedCard.sections.length;
    const secGap = 8;
    const secW = Math.floor((detailBox.w - 28 - secGap * (secCount - 1)) / secCount);
    const secY = detailBox.y + 66;
    const secH = Math.min(72, detailBox.h - 76);
    detailSectionRects = selectedCard.sections.map((section, idx) => ({
      section,
      rect: rr(detailBox.x + 14 + idx * (secW + secGap), secY, secW, secH),
    }));
  }

  // Identity submission controls inside identityBox (bound strictly to real public `identify` actions)
  const idActions = boardModel.identifyActions;
  const selectedIdentify = uiState.selectedIdentifyId
    ? idActions.find(a => a.id === uiState.selectedIdentifyId) ?? null
    : null;
  const activeIdentify =
    selectedIdentify ??
    idActions.find(a => !a.disabled) ??
    idActions[0] ??
    null;
  const canSubmitIdentify = Boolean(
    !boardModel.identityConfirmed && selectedIdentify && !selectedIdentify.disabled
  );

  const identifyTargetButtons = [];
  if (!boardModel.identityConfirmed && idActions.length > 0) {
    const bw = Math.floor((identityBox.w - 28 - (idActions.length - 1) * 8) / idActions.length);
    idActions.forEach((act, idx) => {
      identifyTargetButtons.push({
        action: act,
        rect: rr(identityBox.x + 14 + idx * (bw + 8), identityBox.y + 56, bw, 28),
      });
    });
  }
  const identifySubmitBtn =
    !boardModel.identityConfirmed && activeIdentify
      ? rr(identityBox.x + 14, identityBox.y + identityBox.h - 42, identityBox.w - 28, 32)
      : null;

  return {
    mode: 'desktop',
    orientation: 'landscape',
    panel,
    headerRect,
    closeBtn,
    replayBtn,
    filterButtons,
    laneLayouts,
    linkGeoms,
    detailBox,
    selectedCard,
    origCard,
    derivedJumpBtn,
    detailSectionRects,
    identityBox,
    selectedIdentify,
    activeIdentify,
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

  // Draw Swimlanes & Cards
  for (const ll of layout.laneLayouts) {
    fill(r, ll.rect, P.laneBg);
    stroke(r, ll.rect, '#4f4044', 1.5);
    fill(r, ll.headerRect, '#241f2d');
    r.rect(ll.headerRect.x, ll.headerRect.y + ll.headerRect.h - 1, ll.headerRect.w, 1, '#4c3e42');
    r.rect(ll.headerRect.x + 10, ll.headerRect.y + 8, 4, 18, ll.lane.id === 'identity' ? P.jade : P.brass);
    f(r, ll.lane.label, ll.headerRect.x + 22, ll.headerRect.y + 7, {
      size: 15,
      color: ll.lane.id === 'identity' ? P.jade : P.brass,
      weight: 740,
    });
    f(r, `${ll.totalCardCount} 卡 / ${ll.totalStackCount} 源`, ll.headerRect.x + ll.headerRect.w - (ll.totalPages > 1 ? 124 : 14), ll.headerRect.y + 9, {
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

    // Highlighted Lead Banner (ONLY from backend `board.leads`)
    if (ll.lead && ll.leadRect) {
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
      const kwW = chipWidth(kwText, 11, 14, 46, 108);
      const kwPill = rr(pill.x + pill.w + 6, lr.y + 10, kwW, 22);
      fill(r, kwPill, '#1d3238');
      stroke(r, kwPill, P.teal, 1);
      f(r, kwText, kwPill.x + kwPill.w / 2, kwPill.y + 3, { size: 11, color: P.teal, weight: 700, align: 'center' });

      const textX = kwPill.x + kwPill.w + 8;
      f(r, ll.lead.text, textX, lr.y + 12, {
        size: 13,
        color: P.pale,
        weight: 600,
        maxWidth: lr.x + lr.w - textX - 10,
        maxLines: 1,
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
      f(r, '此泳道暂无线索卡。前往现场调查后自动收录。', ll.rect.x + ll.rect.w / 2, ll.rect.y + 170, {
        size: 14,
        color: P.muted,
        align: 'center',
        maxWidth: ll.rect.w - 40,
      });
      continue;
    }

    // Draw each Card / Stack Box
    for (const cb of ll.cardBoxes) {
      const { entry, card, rect: cr } = cb;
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
        run: () => callbacks.onSelectCard?.(card.id),
      });

      // Row 1: Kind badge + Source label
      const kindLabel = card.kind === 'claim' ? '说法' : '事实';
      const kb = rr(cr.x + 10, cr.y + 9, 42, 20);
      fill(r, kb, card.kind === 'claim' ? '#3a2926' : '#1b3138');
      stroke(r, kb, accentColor, 1);
      f(r, kindLabel, kb.x + kb.w / 2, kb.y + 2, { size: 11, color: accentColor, weight: 720, align: 'center' });

      const srcMaxW = (cb.stackToggleRect ? cb.stackToggleRect.x : cr.x + cr.w - 8) - (kb.x + kb.w + 8);
      f(r, card.sourceLabel, kb.x + kb.w + 8, cr.y + 11, {
        size: 11,
        color: P.brass,
        weight: 600,
        maxWidth: Math.max(40, srcMaxW),
        maxLines: 1,
      });

      // Stack expand/collapse toggle button for same-source stacked cards
      if (cb.stackToggleRect) {
        const stId = `board:stack:${entry.stack.key}`;
        const stLabel = entry.isStackCollapsed
          ? `同源 ×${entry.stackTotal}`
          : `收起 ${entry.stackIndex + 1}/${entry.stackTotal}`;
        drawBtn(r, cb.stackToggleRect, ui, hit, stId, stLabel, {
          chosen: entry.isStackExpandedMember,
          accent: 'teal',
          size: 11,
          run: () => callbacks.onToggleStack?.(entry.stack.key),
        });
      }

      // Row 2: Card Title
      f(r, card.title, cr.x + 12, cr.y + 34, {
        size: 15,
        color: P.pale,
        weight: 740,
        maxWidth: cr.w - 24,
        maxLines: 1,
      });

      // Row 3: Summary
      f(r, card.summary, cr.x + 12, cr.y + 58, {
        size: 12,
        color: P.note,
        maxWidth: cr.w - 24,
        lineHeight: 17,
        maxLines: 3,
      });

      // Row 4: Keyword Chips (link endpoints)
      for (const kw of cb.keywordRects) {
        const kBg = kw.isLeadAnchor ? '#3a3022' : kw.isLinked ? '#1f363c' : '#252333';
        const kBr = kw.isLeadAnchor ? P.brass : kw.isLinked ? P.teal : '#5d5364';
        const kFg = kw.isLeadAnchor ? P.brass : kw.isLinked ? P.teal : P.note;
        fill(r, kw.rect, kBg);
        stroke(r, kw.rect, kBr, kw.isLinked || kw.isLeadAnchor ? 1.4 : 1);
        f(r, kw.keyword, kw.rect.x + kw.rect.w / 2, kw.rect.y + 3, {
          size: 11,
          color: kFg,
          weight: kw.isLinked || kw.isLeadAnchor ? 700 : 540,
          align: 'center',
        });
      }

      // Small metadata hint at bottom-right if card has read-only sections or derivedFrom
      if (card.sections.length > 0 || card.derivedFrom) {
        const tag = card.derivedFrom ? '影像派生' : `同页 ${card.sections.length} 栏`;
        f(r, tag, cr.x + cr.w - 10, cr.y + cr.h - 20, {
          size: 10,
          color: card.derivedFrom ? P.teal : P.muted,
          align: 'right',
        });
      }
    }
  }

  // Draw Relationship Links & Label Pills ON TOP of lanes (strictly from `board.links`)
  for (const lg of layout.linkGeoms) {
    const lk = lg.link;
    const touchesSelected =
      selectedId && (lk.from.cardId === selectedId || lk.to.cardId === selectedId);
    const isFocused = highlightedLinkId === lk.id || isHot(ui, `board:link:${lk.id}`);
    const strong = isFocused || touchesSelected;
    const lineColor = strong ? P.brass : lg.crossLane ? P.teal : '#b59373';
    const lineAlpha = strong ? 0.96 : 0.62;
    const thick = strong ? 2.4 : 1.6;

    for (let i = 0; i < lg.points.length - 1; i++) {
      const a = lg.points[i];
      const b = lg.points[i + 1];
      r.line(a.x, a.y, b.x, b.y, lineColor, thick, lineAlpha);
    }
    const pStart = lg.points[0];
    const pEnd = lg.points[lg.points.length - 1];
    r.circle(pStart.x, pStart.y, strong ? 4 : 3, lineColor, lineAlpha);
    r.circle(pEnd.x, pEnd.y, strong ? 4 : 3, lineColor, lineAlpha);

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

  // Bottom Left: Selected Card Detail Box
  const db = layout.detailBox;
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

    f(r, sc.title, kb.x + kb.w + 10, db.y + 10, {
      size: 17,
      color: P.pale,
      weight: 740,
      maxWidth: db.w - (layout.derivedJumpBtn ? 280 : 90),
      maxLines: 1,
    });

    // Stack/source summary line
    const stackPeers = boardModel.cards.filter(c => c.stackId === sc.stackId && c.id !== sc.id);
    const srcLine = stackPeers.length
      ? `来源：${sc.sourceLabel}（同源叠卡：${stackPeers.map(p => p.title).join('、')} · 不重复计源）`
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

    if (layout.detailSectionRects.length > 0) {
      for (let i = 0; i < layout.detailSectionRects.length; i++) {
        const { section, rect: sb } = layout.detailSectionRects[i];
        fill(r, sb, '#141722');
        stroke(r, sb, '#4e6770', 1);
        r.rect(sb.x + 1, sb.y + 1, sb.w - 2, 3, i === 0 ? P.brass : P.teal);
        f(r, section.label, sb.x + 8, sb.y + 6, {
          size: 12,
          color: i === 0 ? P.brass : P.teal,
          weight: 720,
          maxWidth: sb.w - 16,
          maxLines: 1,
        });
        f(r, section.text, sb.x + 8, sb.y + 26, {
          size: 12,
          color: P.pale,
          maxWidth: sb.w - 16,
          lineHeight: 16,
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
      f(r, sc.summary, db.x + 14, db.y + 62, {
        size: 14,
        color: P.pale,
        maxWidth: db.w - 28,
        lineHeight: 20,
        maxLines: 2,
      });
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
    }
  } else {
    f(r, '点击上方任意线索卡查看来源、摘要、同页分栏与关联关系。', db.x + 18, db.y + 68, {
      size: 14,
      color: P.muted,
      maxWidth: db.w - 36,
    });
  }

  // Bottom Right: Identity Submission Box (STRICTLY bound to real public `identify` actions)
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
  f(r, `已核独立来源（${boardModel.verifiedSources.length}）：${sourcesText}`, ib.x + 14, ib.y + 34, {
    size: 12,
    color: boardModel.identityConfirmed ? P.jade : P.pale,
    maxWidth: ib.w - 28,
    maxLines: 1,
  });

  if (boardModel.identityConfirmed) {
    f(r, '已完成两处独立核验并当面确认身份，可继续后续调查。', ib.x + 14, ib.y + 66, {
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
      const targetName = tb.action.targetHotspotLabel || tb.action.label;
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
    if (layout.identifySubmitBtn) {
      const btnLabel = act.cost > 0 ? `${act.label} · ${act.cost} 时` : act.label;
      drawBtn(r, layout.identifySubmitBtn, ui, hit, `board:id-submit:${act.id}`, btnLabel, {
        disabled: !layout.canSubmitIdentify,
        chosen: !!layout.canSubmitIdentify,
        size: 13,
        run: () => selectedAct && !selectedAct.disabled && callbacks.onIdentifySubmit?.(selectedAct),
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
  const withCards = lanes.find(l => (boardModel.stacksByLane.get(l.id)?.length ?? 0) > 0);
  return (withCards ?? lanes[0]).id;
}

/**
 * Pure non-overlapping narrow-screen geometry for the v0.4 Clue Board rendered
 * in 1:1 CSS-pixel WebGL orthographic projection (fills 100% of actual viewport).
 * - Portrait (`w < h`, e.g. 390×844): Header + Single-Lane Tabs + 16px Lead + Scrollable Card List + Scrollable Detail/Sections/Relations + Bottom Touch Bar.
 * - Landscape (`w >= h`, e.g. 844×390): Header w/ Single-Lane Tabs + Left (Lead + Scrollable Cards) / Right (Scrollable Detail/Sections/Relations or Identity) + Bottom Touch Bar.
 * - All body text >= 14 CSS px, key leads/titles >= 16 CSS px, interactive controls >= 44 CSS px tall with zero overlap.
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

  // Selected card: prefer explicit selection if valid, else active lane's lead anchor, else first card in active lane, else global default
  let selectedCardId =
    uiState.selectedCardId && boardModel.cardsById.has(uiState.selectedCardId)
      ? uiState.selectedCardId
      : null;
  if (!selectedCardId && activeLane) {
    const laneLead = boardModel.leadByLane.get(activeLane.id);
    if (laneLead?.anchor?.cardId && boardModel.cardsById.has(laneLead.anchor.cardId)) {
      selectedCardId = laneLead.anchor.cardId;
    } else {
      const firstInLane = boardModel.cards.find(c => c.lane === activeLane.id);
      selectedCardId = firstInLane?.id ?? defaultSelectedCardId(boardModel);
    }
  }
  const selectedCard = selectedCardId ? boardModel.cardsById.get(selectedCardId) ?? null : null;

  // Identity submission bindings (strictly from real public `identify` actions)
  const idActions = boardModel.identifyActions;
  const selectedIdentify = uiState.selectedIdentifyId
    ? idActions.find(a => a.id === uiState.selectedIdentifyId) ?? null
    : null;
  const activeIdentify =
    selectedIdentify ??
    idActions.find(a => !a.disabled) ??
    idActions[0] ??
    null;
  const canSubmitIdentify = Boolean(
    !boardModel.identityConfirmed && selectedIdentify && !selectedIdentify.disabled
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
        hasLead: boardModel.leadByLane.has(lane.id),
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
        hasLead: boardModel.leadByLane.has(lane.id),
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

  // Compute Column / Region Boxes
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
    if (activeLead && activeSubView === 'board') {
      const leadLines = clamp(estimateWrappedLines(activeLead.text, 16, innerW - 24), 1, 2);
      const leadH = 34 + leadLines * 22 + 10;
      leadRect = rr(ox + padX, cursorY, innerW, leadH);
      cursorY += leadH + 6;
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
    if (activeLead) {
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
      ? `来源：${selectedCard.sourceLabel}（同源叠卡：${stackPeers.map(p => p.title).join('、')} · 不重复计源）`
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
    } else {
      const sumLines = clamp(estimateWrappedLines(selectedCard.summary, 15, dw), 1, 6);
      detailBlocks.summaryY = dy;
      detailBlocks.summaryLines = sumLines;
      dy += sumLines * 22 + 10;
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
    panel,
    headerRect,
    footerRect,
    activeLaneId,
    activeLane,
    activeSubView,
    laneTabs,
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
    detailSectionRects,
    detailScrollY,
    detailMaxScroll,
    detailScrollStep,
    detailScrollUpBtn,
    detailScrollDownBtn,
    selectedCard,
    origCard,
    derivedJumpBtn,
    relationRows,
    identityPanelRect,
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
      ? [{ lane: activeLane, rect: cardPanelRect ?? panel, lead: activeLead, leadRect, cardBoxes }]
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

  // Active Lane Lead Banner (16 CSS px key hint!)
  if (layout.lead && layout.leadRect) {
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
    const kwW = chipWidth(kwText, 14, 16, 56, 130);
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
      f(r, '此泳道暂无线索卡。前往现场调查后自动收录。', cvp.x + cvp.w / 2, cvp.y + Math.min(48, Math.floor(cvp.h / 3)), {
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
            run: () => callbacks.onSelectCard?.(card.id),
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
      const titleMaxW = (portrait && layout.detailScrollUpBtn ? layout.detailScrollUpBtn.x - 8 : dh.x + dh.w - 10) - (kb.x + kb.w + 8);
      f(r, sc.title, kb.x + kb.w + 8, dh.y + Math.floor((dh.h - 22) / 2), {
        size: 16,
        color: P.pale,
        weight: 740,
        maxWidth: Math.max(80, titleMaxW),
        maxLines: 1,
      });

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
      } else if (blk.summaryY != null) {
        f(r, sc.summary, dvp.x, baseY + blk.summaryY, {
          size: 15,
          color: P.pale,
          maxWidth: dvp.w - 6,
          lineHeight: 22,
          maxLines: 6,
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
          const line2 = row.crossLane ? `${row.kwPair} · 跨泳道` : row.kwPair;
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
      f(r, '点击上方线索卡查看来源、摘要、分栏与关键词关联。', dvp.x + 4, dvp.y + 18, {
        size: 15,
        color: P.muted,
        maxWidth: dvp.w - 8,
        lineHeight: 22,
      });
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
          run: () => selectedAct && !selectedAct.disabled && callbacks.onIdentifySubmit?.(selectedAct),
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
