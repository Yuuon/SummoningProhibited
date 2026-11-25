// Shared logical geometry for canvas drawing and screen hit testing.
import { SAFE_SCENE } from './hud-gl.mjs';

export const rect = (x, y, w, h) => ({x, y, w, h});

export function overlayBounds(kind, {target, eye} = {}) {
  if (kind !== 'inspect' && kind !== 'result') return rect(354, 143, 732, 510);
  if (eye || target?.dialogue) return rect(312, 310, 630, 346);
  return rect(399, target && target.y >= SAFE_SCENE.y + SAFE_SCENE.h * 0.60 ? 180 : 310, 642, 346);
}

const menuSlots = {
  menu: {
    resume: [26, 158, 326, 48],
    'save-home': [380, 158, 326, 48],
    settings: [26, 222, 326, 48],
    abandon: [380, 222, 326, 48],
    legacy: [26, 376, 326, 48],
  },
  settings: {
    'reduced-motion': [26, 194, 348, 48],
    back: [26, 320, 210, 48],
  },
  abandon: {
    confirm: [26, 240, 248, 48],
    cancel: [294, 240, 220, 48],
  },
  home: {
    'reform-justice': [26, 214, 324, 52],
    'reform-wary': [380, 214, 324, 52],
    continue: [26, 304, 324, 52],
    new: [26, 304, 324, 52],
    alternate: [380, 304, 324, 52],
    settings: [26, 384, 236, 48],
  },
};

export function mainMenuButton(kind, action) {
  const a = overlayBounds(kind), slot = menuSlots[kind]?.[action];
  return slot ? rect(a.x + slot[0], a.y + slot[1], slot[2], slot[3]) : null;
}
