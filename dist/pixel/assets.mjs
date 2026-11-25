// Unified native pixel asset manifest and generator.
// Used identically by WebGL runtime (Uint8Array -> NEAREST texture) and Node PNG exporter.

import { buildAllScenes } from './scenes.mjs';
import { buildAllSprites } from './sprites.mjs';

export const PIXEL_MANIFEST = Object.freeze({
  scenes: [
    'scene_works',
    'scene_control',
    'scene_square',
    'scene_square_dusk',
    'scene_office',
    'scene_tower',
    'scene_pier',
    'scene_store',
  ],
  portraits: [
    'protagonist_healthy',
    'protagonist_injured',
    'protagonist_critical',
  ],
  npcs: [
    'npc_eve',
    'npc_eda',
    'npc_miya',
    'npc_ino',
    'npc_official',
    'npc_shipwright',
    'npc_merchant',
    'npc_guard',
  ],
  props: [
    'prop_door',
    'prop_notice',
    'prop_book',
    'prop_folder',
    'prop_plinth',
    'prop_crate',
    'prop_key',
    'prop_lift',
    'prop_ring',
  ],
  items: [
    'item_clamp',
    'item_key',
    'item_lockpick',
    'item_gauge',
  ],
  hud: [
    'hud_umbrella',
    'hud_dossier',
  ],
});

let cachedAssets = null;

export function buildAllPixelAssets() {
  if (cachedAssets) return cachedAssets;
  const scenes = buildAllScenes();
  const sprites = buildAllSprites();
  const out = {};
  for (const [category, ids] of Object.entries(PIXEL_MANIFEST)) {
    for (const id of ids) {
      const grid = scenes[id] ?? sprites[id];
      if (!grid) throw new Error(`Missing native pixel asset: ${id}`);
      out[id] = {
        id,
        category,
        width: grid.width,
        height: grid.height,
        rgba: grid.rgba,
      };
    }
  }
  cachedAssets = out;
  return out;
}

export function sceneAssetFor(areaId, moment = '日间') {
  if (areaId === 'square' && moment === '黄昏') return 'scene_square_dusk';
  return `scene_${areaId}`;
}

export function portraitAssetFor(health) {
  if (health >= 5) return 'protagonist_healthy';
  if (health >= 4) return 'protagonist_injured';
  return 'protagonist_critical';
}

export function spriteAssetForHotspot(h) {
  const npcMap = {
    eve: 'npc_eve',
    eda: 'npc_eda',
    miya: 'npc_miya',
    ino: 'npc_ino',
    magistrate: 'npc_official',
    shipwright: 'npc_shipwright',
    merchant: 'npc_merchant',
    guard: 'npc_guard',
  };
  if (npcMap[h.id]) return npcMap[h.id];
  if (h.id === 'office-key') return 'prop_key';
  if (h.id === 'old-lift') return 'prop_lift';
  if (h.id === 'reform-echo' || h.id === 'tower-echo') return 'prop_ring';
  const kindMap = {
    official: 'npc_official',
    worker: 'npc_miya',
    clerk: 'npc_ino',
    guard: 'npc_guard',
    door: 'prop_door',
    notice: 'prop_notice',
    book: 'prop_book',
    folder: 'prop_folder',
    plinth: 'prop_plinth',
    crate: 'prop_crate',
  };
  return kindMap[h.kind] ?? 'prop_notice';
}
