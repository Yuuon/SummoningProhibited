// Application bootstrap for 《异世界召唤？禁止！》 Native Pixel WebGL v0.2.
// Single visible WebGL canvas, unified pointer/touch/keyboard input,
// and save-free debug layout export for automated browser testing.

import { computeLayout, hitTest, exportDebugRegions } from './layout.mjs';
import { createController, buildSyncedUrl } from './ui-state.mjs';
import { WebGLPixelRenderer } from './gl-renderer.mjs';

const canvas = document.getElementById('game');
if (!canvas) throw new Error('Missing #game canvas element.');

const prefersReduced = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
  : false;

const controller = createController({
  storage: window.localStorage,
  defaultReduceMotion: prefersReduced,
  search: window.location.search,
  onProfileSelect(profile) {
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      const next = buildSyncedUrl(window.location.href, profile);
      const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (next !== current) {
        window.history.replaceState(null, '', next);
      }
    }
  },
});

const renderer = new WebGLPixelRenderer(canvas);

let lastLayout = null;
let hoveredHit = null;
let focusedId = null;
let dirty = true;
let contextLost = false;

const isInputPaused = () => contextLost || renderer.isLost();

function getFocusableTargets(layout) {
  if (!layout) return [];
  const list = [];
  if (layout.overlay) {
    for (const b of layout.overlay.buttons ?? []) {
      if (!b.disabled) list.push({ id: b.id, hit: { type: 'button', id: b.id, disabled: false, rect: b.rect, meta: b } });
    }
    for (const ev of layout.overlay.evidenceCards ?? []) {
      list.push({ id: `evidence:${ev.id}`, hit: { type: 'evidence', id: ev.id, rect: ev.rect, meta: ev } });
    }
    return list;
  }
  if (layout.hud) {
    list.push({ id: 'hud:menu', hit: { type: 'hud', id: 'hud:menu', rect: layout.hud.menuBtn } });
    list.push({ id: 'hud:dossier', hit: { type: 'hud', id: 'hud:dossier', rect: layout.hud.dossierBtn } });
    list.push({ id: 'hud:wait', hit: { type: 'hud', id: 'hud:wait', rect: layout.hud.waitBtn } });
    list.push({ id: 'hud:umbrella', hit: { type: 'hud', id: 'hud:umbrella', rect: layout.hud.umbrellaBtn } });
    for (const bi of layout.hud.briefcaseItems) {
      list.push({ id: `item:${bi.item.id}`, hit: { type: 'item', id: bi.item.id, rect: bi.rect, meta: bi.item } });
    }
  }
  for (const h of layout.hotspots) {
    if (h.showHighlight && h.clickable) {
      list.push({ id: `hotspot:${h.id}`, hit: { type: 'hotspot', id: h.id, rect: h.rect, meta: h } });
    }
  }
  return list;
}

function syncSize() {
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(320, Math.round(rect.width || window.innerWidth));
  const h = Math.max(240, Math.round(rect.height || window.innerHeight));
  renderer.resize(w, h, window.devicePixelRatio || 1);
  dirty = true;
}

function rebuildLayout() {
  lastLayout = computeLayout(renderer.cssW, renderer.cssH, controller.getView(), controller.state);
  return lastLayout;
}

function toCanvasCoords(ev) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ev.clientX - rect.left,
    y: ev.clientY - rect.top,
  };
}

canvas.addEventListener('webglcontextlost', ev => {
  ev.preventDefault();
  contextLost = true;
  hoveredHit = null;
  focusedId = null;
  canvas.style.cursor = 'default';
  renderer.handleContextLost();
}, false);

canvas.addEventListener('webglcontextrestored', () => {
  renderer.handleContextRestored();
  syncSize();
  rebuildLayout();
  hoveredHit = null;
  focusedId = null;
  renderer.render(lastLayout, controller.getView(), controller.state, performance.now() * 0.001, hoveredHit, focusedId);
  contextLost = false;
  dirty = false;
}, false);

canvas.addEventListener('pointermove', ev => {
  if (isInputPaused()) return;
  const layout = lastLayout ?? rebuildLayout();
  const { x, y } = toCanvasCoords(ev);
  const hit = hitTest(layout, x, y);
  const prevId = hoveredHit?.type + ':' + hoveredHit?.id;
  const nextId = hit?.type + ':' + hit?.id;
  hoveredHit = hit;
  canvas.style.cursor = hit?.cursor ? 'pointer' : 'default';
  if (prevId !== nextId) dirty = true;
});

canvas.addEventListener('pointerleave', () => {
  hoveredHit = null;
  canvas.style.cursor = 'default';
  if (!isInputPaused()) dirty = true;
});

canvas.addEventListener('pointerdown', ev => {
  if (isInputPaused()) return;
  if (ev.button !== 0 && ev.pointerType === 'mouse') return;
  ev.preventDefault();
  const layout = rebuildLayout();
  const { x, y } = toCanvasCoords(ev);
  const hit = hitTest(layout, x, y);
  focusedId = null;
  controller.handleHit(hit);
  const nextLayout = rebuildLayout();
  hoveredHit = hitTest(nextLayout, x, y);
  canvas.style.cursor = hoveredHit?.cursor ? 'pointer' : 'default';
  dirty = true;
});

window.addEventListener('keydown', ev => {
  if (isInputPaused()) return;
  if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
  const key = ev.key;
  if (key === 'Tab' || key === 'ArrowDown' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowLeft') {
    ev.preventDefault();
    const layout = rebuildLayout();
    const targets = getFocusableTargets(layout);
    if (targets.length === 0) return;
    const cur = targets.findIndex(t => t.id === focusedId);
    const delta = (key === 'ArrowUp' || key === 'ArrowLeft' || (key === 'Tab' && ev.shiftKey)) ? -1 : 1;
    const nextIdx = cur < 0 ? 0 : (cur + delta + targets.length) % targets.length;
    focusedId = targets[nextIdx].id;
    dirty = true;
    return;
  }
  if (key === 'Enter' || key === ' ') {
    if (focusedId) {
      ev.preventDefault();
      const layout = rebuildLayout();
      const target = getFocusableTargets(layout).find(t => t.id === focusedId);
      if (target) {
        controller.handleHit(target.hit);
        rebuildLayout();
        focusedId = null;
        dirty = true;
      }
    }
    return;
  }
  if (controller.handleKey(key)) {
    ev.preventDefault();
    rebuildLayout();
    focusedId = null;
    dirty = true;
  }
});

window.addEventListener('resize', () => {
  syncSize();
  rebuildLayout();
});

// Clean, save-free debug layout export for coordinate-based browser automation
window.__SP_DEBUG__ = Object.freeze({
  getLayout() {
    return exportDebugRegions(rebuildLayout());
  },
  getHitRegions() {
    const l = rebuildLayout();
    const regions = [];
    if (l.overlay) {
      if (l.overlay.closeBtn) regions.push({ type: 'button', id: 'modal:close', rect: l.overlay.closeBtn, cursor: true });
      for (const b of l.overlay.buttons ?? []) regions.push({ type: 'button', id: b.id, label: b.label, disabled: !!b.disabled, rect: b.rect, cursor: !b.disabled });
      for (const e of l.overlay.evidenceCards ?? []) regions.push({ type: 'evidence', id: e.id, title: e.title, rect: e.rect, cursor: true });
      return regions;
    }
    if (l.hud) {
      regions.push({ type: 'hud', id: 'hud:menu', rect: l.hud.menuBtn, cursor: true });
      regions.push({ type: 'hud', id: 'hud:dossier', rect: l.hud.dossierBtn, cursor: true });
      regions.push({ type: 'hud', id: 'hud:wait', rect: l.hud.waitBtn, cursor: true });
      regions.push({ type: 'hud', id: 'hud:umbrella', rect: l.hud.umbrellaBtn, cursor: true });
      for (const n of l.hud.minimapNodes) regions.push({ type: 'minimap', id: n.id, current: n.current, rect: n.rect, cursor: !n.current });
      for (const i of l.hud.briefcaseItems) regions.push({ type: 'item', id: i.item.id, rect: i.rect, cursor: true });
    }
    for (const h of l.hotspots) {
      regions.push({
        type: 'hotspot',
        id: h.id,
        mode: h.mode,
        revealed: h.revealed,
        clickable: h.clickable,
        showLabel: h.showLabel,
        cursor: h.showCursor,
        rect: h.rect,
        labelRect: h.labelRect,
      });
    }
    return regions;
  },
  getViewSummary() {
    const v = controller.getView();
    return {
      screen: controller.state.screen,
      modal: controller.state.modal,
      hudHidden: controller.state.hudHidden,
      reduceMotion: controller.state.reduceMotion,
      selectedItemId: controller.state.selectedItemId,
      phase: v?.phase ?? null,
      title: v?.title ?? null,
      areaId: v?.area?.id ?? null,
      areaName: v?.area?.name ?? null,
      time: v?.time ?? null,
      moment: v?.moment ?? null,
      healthLabel: v?.healthLabel ?? null,
      identity: v?.identity ?? null,
      evidenceIds: (v?.evidence ?? []).map(e => e.id),
      itemIds: (v?.items ?? []).map(i => i.id),
    };
  },
  getCanvasMetrics() {
    const rect = canvas.getBoundingClientRect();
    return {
      cssWidth: Math.round(rect.width),
      cssHeight: Math.round(rect.height),
      backingWidth: canvas.width,
      backingHeight: canvas.height,
      dpr: renderer.dpr,
      isWebGL: true,
      contextLost: isInputPaused(),
      visibleCanvasCount: document.querySelectorAll('canvas').length,
    };
  },
});

syncSize();
rebuildLayout();

function frame(nowMs) {
  if (!isInputPaused()) {
    const needsAnim = !controller.state.reduceMotion && controller.state.screen === 'play' && !controller.state.hudHidden;
    if (dirty || needsAnim) {
      const layout = lastLayout ?? rebuildLayout();
      renderer.render(layout, controller.getView(), controller.state, nowMs * 0.001, hoveredHit, focusedId);
      dirty = false;
    }
  }
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
