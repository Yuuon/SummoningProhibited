import {derivedEvidenceSource} from './evidence-origin.mjs';
import itemPresentation from './item-presentation.json' with {type:'json'};
/**
 * v0.3 Frontend Contract Adapter & Dynamic Engine Loader.
 *
 * Strictly adheres to:
 * - artifacts/stage1/interface.md
 * - M0 联调约定 (view(state) / dispatch(state, command))
 * - backend-contract-draft.md
 *
 * Design invariants:
 * - Zero hardcoded story names, node IDs, ending IDs, or score/grade formulas.
 * - Never fabricates traversability from edges or coordinates; travel gates come ONLY from `view.actions[]`.
 * - Never treats "revealed in region.nodes" as "visited"; reads explicit `visited` list/flag.
 * - Never reads or writes legacy v0.1/v0.2 save keys (`summoning-prototype-v01*` except shared `:settings`).
 */

export const V03_EXPEDITION_WARY_KEY = 'summoning-prototype-v03:expedition:wary';
export const V03_EXPEDITION_WARY_HOME_KEY = V03_EXPEDITION_WARY_KEY + ':home';
export const V03_EXPEDITION_INDECISIVE_KEY = 'summoning-prototype-v03:expedition:indecisive';
export const V03_EXPEDITION_INDECISIVE_HOME_KEY = V03_EXPEDITION_INDECISIVE_KEY + ':home';
export const V03_KNOWN_EXPEDITIONS = Object.freeze(['wary', 'indecisive']);

export function isKnownExpedition(profile) {
  return typeof profile === 'string' && V03_KNOWN_EXPEDITIONS.includes(profile);
}

export function saveKeyForExpedition(profile) {
  if (!isKnownExpedition(profile)) return null;
  return `summoning-prototype-v03:expedition:${profile}`;
}

export function homeKeyForExpedition(profile) {
  const key = saveKeyForExpedition(profile);
  return key ? `${key}:home` : null;
}

/**
 * Create a new v0.3 run for the requested profile while staying 100% compatible with
 * Stage-1 single-argument `createV03Run(seed)` for `wary` and Stage-2 `createV03Run(seed, profile)`.
 */
export function createV03RunForProfile(engine, seed = 0, profile = 'wary') {
  if (!engine || typeof engine.createV03Run !== 'function') {
    throw new TypeError('v0.3 后端引擎未就绪');
  }
  const targetProfile = profile || 'wary';
  const state =
    targetProfile === 'wary'
      ? engine.createV03Run(seed)
      : engine.createV03Run(seed, targetProfile);
  if (!state || typeof state !== 'object') {
    throw new TypeError(`v0.3 后端引擎未能为性格 ${targetProfile} 创建有效状态`);
  }
  if (state.profile && state.profile !== targetProfile) {
    throw new RangeError(`v0.3 后端引擎暂未支持性格「${targetProfile}」（当前返回：${state.profile}）`);
  }
  return state;
}

export async function loadV03Engine(modulePath = './v03-engine.mjs') {
  try {
    const mod = await import(modulePath);
    const required = ['createV03Run', 'v03View', 'v03Dispatch', 'loadV03Save'];
    const missing = required.filter(fn => typeof mod?.[fn] !== 'function');
    if (missing.length > 0) {
      return {
        ok: false,
        engine: null,
        error: `v0.3 后端引擎缺少导出接口：${missing.join('、')}`,
      };
    }
    return {
      ok: true,
      engine: {
        createV03Run: mod.createV03Run,
        v03View: mod.v03View,
        v03Dispatch: mod.v03Dispatch,
        loadV03Save: mod.loadV03Save,
        v03SaveKeyForProfile: typeof mod.v03SaveKeyForProfile === 'function' ? mod.v03SaveKeyForProfile : null,
        profiles: Array.isArray(mod.V03_PROFILES) ? [...mod.V03_PROFILES] : ['wary'],
      },
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      engine: null,
      error: `尚未检测到 v0.3 后端引擎（${modulePath}）：${err?.message || '模块未就绪'}`,
    };
  }
}

export function reasonText(reason) {
  if (reason == null) return null;
  if (typeof reason === 'string') return reason || null;
  if (typeof reason === 'object') return reason.text || reason.message || reason.code || null;
  return String(reason);
}

export function reasonCode(reason) {
  if (reason && typeof reason === 'object' && typeof reason.code === 'string') return reason.code;
  return null;
}

function normalizeMode(raw) {
  const m = String(raw ?? 'visible').toLowerCase();
  if (m === 'hidden') return 'hidden';
  if (m === 'tool' || m === 'reveal' || m === 'revealed' || m === 'tool-only') return 'tool';
  return 'visible';
}

function extractNodeCoords(node) {
  const u = Number.isFinite(node?.u)
    ? node.u
    : Number.isFinite(node?.x)
    ? node.x
    : Number.isFinite(node?.layout?.u)
    ? node.layout.u
    : Number.isFinite(node?.layout?.x)
    ? node.layout.x
    : Number.isFinite(node?.pos?.x)
    ? node.pos.x
    : Number.isFinite(node?.coords?.x)
    ? node.coords.x
    : null;
  const v = Number.isFinite(node?.v)
    ? node.v
    : Number.isFinite(node?.y)
    ? node.y
    : Number.isFinite(node?.layout?.v)
    ? node.layout.v
    : Number.isFinite(node?.layout?.y)
    ? node.layout.y
    : Number.isFinite(node?.pos?.y)
    ? node.pos.y
    : Number.isFinite(node?.coords?.y)
    ? node.coords.y
    : null;
  return { u, v };
}

function extractVisitedSet(rawView) {
  const set = new Set();
  const listCandidates = [
    rawView?.visited,
    rawView?.visitedNodeIds,
    rawView?.visitedNodes,
    rawView?.region?.visited,
    rawView?.region?.visitedNodeIds,
    rawView?.location?.visitedNodeIds,
  ];
  for (const list of listCandidates) {
    if (Array.isArray(list)) {
      for (const id of list) {
        if (typeof id === 'string') set.add(id);
      }
    }
  }
  for (const n of rawView?.region?.nodes ?? []) {
    if (n?.visited === true && typeof n.id === 'string') set.add(n.id);
  }
  if (typeof rawView?.position === 'string') set.add(rawView.position);
  return set;
}

function extractHotspots(rawView, currentNode) {
  const position = rawView?.position;
  const sources = [
    rawView?.hotspots,
    rawView?.sceneHotspots,
    rawView?.authoredHotspots,
    rawView?.region?.hotspots,
    currentNode?.hotspots,
  ];
  let list = [];
  for (const src of sources) {
    if (Array.isArray(src)) {
      list = src;
      break;
    }
    if (src && typeof src === 'object' && position && Array.isArray(src[position])) {
      list = src[position];
      break;
    }
  }
  return list
    .map(h => {
      if (!h || typeof h !== 'object') return null;
      const u = Number.isFinite(h.u)
        ? h.u
        : Number.isFinite(h.x)
        ? h.x
        : Number.isFinite(h.pos?.x)
        ? h.pos.x
        : Number.isFinite(h.position?.x)
        ? h.position.x
        : Number.isFinite(h.position?.u)
        ? h.position.u
        : 0.5;
      const v = Number.isFinite(h.v)
        ? h.v
        : Number.isFinite(h.y)
        ? h.y
        : Number.isFinite(h.pos?.y)
        ? h.pos.y
        : Number.isFinite(h.position?.y)
        ? h.position.y
        : Number.isFinite(h.position?.v)
        ? h.position.v
        : 0.6;
      const actionIds = Array.isArray(h.actions)
        ? h.actions
        : Array.isArray(h.actionIds)
        ? h.actionIds
        : typeof h.actionId === 'string'
        ? [h.actionId]
        : [];
      return {
        id: String(h.id ?? ''),
        label: String(h.label ?? h.name ?? h.id ?? '目标'),
        description: String(h.description ?? h.detail ?? ''),
        kind: h.kind ?? h.sprite ?? 'notice',
        u,
        v,
        mode: normalizeMode(h.mode ?? h.visibility ?? h.type),
        actions: actionIds.filter(a => typeof a === 'string'),
        liveOnly: !!h.liveOnly,
        dialogue: h.dialogue,
        portraitKind: h.portraitKind ?? null,
      };
    })
    .filter(h => h && h.id);
}

// Keep the display contract on the instance, including through packing previews.
function itemDisplay(item) {
  // Published saves predate display metadata. Resolve it in the view only.
  const defaults = Object.hasOwn(itemPresentation,item?.itemId) ? itemPresentation[item.itemId] : {};
  return {image:item?.image ?? defaults.image ?? null,emblem:item?.emblem ?? defaults.emblem ?? null,
    useHint:item?.useHint ?? defaults.useHint ?? '',useUnit:item?.useUnit ?? defaults.useUnit ?? null,useLabel:item?.useLabel ?? defaults.useLabel ?? null};
}

export function remainingUses(item) {
  if (item?.usesLeft == null) return '';
  const capacity = item.maxUses == null ? '' : '/' + item.maxUses;
  return String(item.usesLeft) + capacity + (item.useUnit ? ' ' + item.useUnit : '');
}

function normalizeBox(rawBox) {
  if (!rawBox || typeof rawBox !== 'object') {
    return { width: 3, height: 3, items: [], usedCells: 0, freeCells: 9 };
  }
  const width = Number.isSafeInteger(rawBox.width) && rawBox.width > 0 ? rawBox.width : 3;
  const height = Number.isSafeInteger(rawBox.height) && rawBox.height > 0 ? rawBox.height : 3;
  const items = Array.isArray(rawBox.items)
    ? rawBox.items.map(it => {
        const rotation = it?.rotation === 90 ? 90 : 0;
        const baseW = Number.isSafeInteger(it?.width) && it.width > 0 ? it.width : 1;
        const baseH = Number.isSafeInteger(it?.height) && it.height > 0 ? it.height : 1;
        const spanW = rotation === 90 ? baseH : baseW;
        const spanH = rotation === 90 ? baseW : baseH;
        const usesLeft = it?.usesLeft ?? it?.remainingUses ?? it?.charges ?? it?.shotsLeft ?? null;
        const maxUses = it?.maxUses ?? it?.capacity ?? it?.maxCharges ?? it?.maxShots ?? null;
        const instanceId = String(it?.instanceId ?? it?.id ?? it?.itemId ?? '');
        const itemId = String(it?.itemId ?? it?.id ?? '');
        const label = String(it?.label ?? it?.name ?? it?.itemId ?? '物件');
        return {
          instanceId,
          itemId,
          id: instanceId || itemId,
          label,
          name: label,
          detail: String(it?.detail ?? it?.description ?? ''),
          origin: it?.origin ?? null,
          x: Number.isSafeInteger(it?.x) ? it.x : null,
          y: Number.isSafeInteger(it?.y) ? it.y : null,
          ...itemDisplay(it),
          baseWidth: baseW,
          baseHeight: baseH,
          width: spanW,
          height: spanH,
          rotation,
          rotatable: !!it?.rotatable,
          usesLeft: usesLeft != null && Number.isFinite(Number(usesLeft)) ? Number(usesLeft) : null,
          maxUses: maxUses != null && Number.isFinite(Number(maxUses)) ? Number(maxUses) : null,
          consumableUses: usesLeft != null || maxUses != null,
        };
      })
    : [];
  const totalCells = width * height;
  const usedCells = Math.min(
    totalCells,
    items.reduce((sum, it) => sum + (it.width || 1) * (it.height || 1), 0)
  );
  return { width, height, items, usedCells, freeCells: Math.max(0, totalCells - usedCells) };
}

function normalizePlacementsList(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter(p => p && typeof p === 'object' && typeof p.instanceId === 'string' && p.instanceId)
    .map(p => ({
      instanceId: p.instanceId,
      x: Number.isSafeInteger(p.x) ? p.x : 0,
      y: Number.isSafeInteger(p.y) ? p.y : 0,
      rotation: p.rotation === 90 ? 90 : 0,
      ...(Number.isSafeInteger(p.width) && p.width > 0 ? { width: p.width } : {}),
      ...(Number.isSafeInteger(p.height) && p.height > 0 ? { height: p.height } : {}),
      ...(typeof p.label === 'string' && p.label ? { label: p.label } : {}),
      ...(typeof p.itemId === 'string' && p.itemId ? { itemId: p.itemId } : {}),
    }));
}

function normalizePickupPreview(action, box) {
  const raw = action?.pickupPreview;
  if (!raw || typeof raw !== 'object') return null;
  const byInstance = new Map((box?.items ?? []).map(it => [it.instanceId, it]));
  const fits = !!raw.fits;
  const placements = normalizePlacementsList(raw.placements);
  const incomingRaw = raw.item ?? action?.item ?? null;
  const incomingInstanceId = String(
    incomingRaw?.instanceId ?? action?.args?.instanceId ?? action?.target ?? ''
  );
  const incomingBaseW =
    Number.isSafeInteger(incomingRaw?.width) && incomingRaw.width > 0
      ? incomingRaw.width
      : Number.isSafeInteger(action?.width) && action.width > 0
      ? action.width
      : null;
  const incomingBaseH =
    Number.isSafeInteger(incomingRaw?.height) && incomingRaw.height > 0
      ? incomingRaw.height
      : Number.isSafeInteger(action?.height) && action.height > 0
      ? action.height
      : null;
  const incomingItem = {
    instanceId: incomingInstanceId,
    itemId: String(incomingRaw?.itemId ?? action?.itemId ?? ''),
    label: String(
      incomingRaw?.label ??
        incomingRaw?.name ??
        action?.targetLabel ??
        action?.label ??
        incomingInstanceId ??
        '新物件'
    ),
    baseWidth: incomingBaseW,
    baseHeight: incomingBaseH,
    rotatable: !!(incomingRaw?.rotatable ?? action?.rotatable),
    ...itemDisplay(incomingRaw),
    usesLeft: incomingRaw?.usesLeft ?? null,
    maxUses: incomingRaw?.maxUses ?? null,
    origin: incomingRaw?.origin ?? 'world',
  };

  const discardOptions = Array.isArray(raw.discardOptions)
    ? raw.discardOptions
        .filter(opt => opt && typeof opt === 'object' && Array.isArray(opt.instanceIds))
        .map((opt, index) => {
          const instanceIds = opt.instanceIds.filter(id => typeof id === 'string' && id);
          const items = instanceIds.map(id => {
            const found = byInstance.get(id);
            return found
              ? {
                  instanceId: found.instanceId,
                  itemId: found.itemId,
                  label: found.name,
                  width: found.width,
                  height: found.height,
                  baseWidth: found.baseWidth,
                  baseHeight: found.baseHeight,
                  usesLeft: found.usesLeft,
                  maxUses: found.maxUses,
                }
              : { instanceId: id, itemId: '', label: id, width: 1, height: 1, baseWidth: 1, baseHeight: 1, usesLeft: null, maxUses: null };
          });
          const summary = items.map(it => `${it.label}（${it.width}×${it.height}）`).join(' + ');
          return {
            index,
            instanceIds,
            items,
            summary,
            placements: normalizePlacementsList(opt.placements),
          };
        })
    : [];

  return {
    fits,
    placements,
    discardOptions,
    incomingInstanceId,
    incomingItem,
  };
}

function normalizePairOptionList(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map(entry => {
      if (!entry) return null;
      if (typeof entry === 'object') {
        const id = String(entry.id ?? entry.targetId ?? '');
        if (!id) return null;
        const disabled = entry.enabled === false || entry.disabled === true;
        return {
          id,
          label: String(entry.label ?? entry.name ?? id),
          description: String(entry.description ?? entry.detail ?? ''),
          enabled: !disabled,
          disabled,
          disabledReason: reasonText(entry.disabledReason),
        };
      }
      const id = String(entry);
      return { id, label: id, description: '', enabled: true, disabled: false, disabledReason: null };
    })
    .filter(Boolean);
}

function normalizePairOptions(action, rawView) {
  const raw =
    action?.pairOptions ??
    (rawView?.pairOptions && typeof rawView.pairOptions === 'object'
      ? rawView.pairOptions[action?.id] ?? (action?.type === 'pairMatch' ? rawView.pairOptions : null)
      : null);
  if (!raw || typeof raw !== 'object') return null;
  if (!Array.isArray(raw.first) && !Array.isArray(raw.second)) return null;
  return {
    first: normalizePairOptionList(raw.first),
    second: normalizePairOptionList(raw.second),
  };
}

/**
 * Resolve concrete 3x3 preview tiles from a placement list against current box items + incoming pickup item.
 */
export function resolvePreviewGridItems(box, action, placements = []) {
  const byInstance = new Map((box?.items ?? []).map(it => [it.instanceId, it]));
  const preview = action?.pickupPreview ?? null;
  const incoming = preview?.incomingItem ?? null;
  return (placements ?? []).map(p => {
    const existing = byInstance.get(p.instanceId) ?? null;
    const rotation = p.rotation === 90 ? 90 : 0;
    if (existing) {
      const baseW = existing.baseWidth ?? existing.width ?? 1;
      const baseH = existing.baseHeight ?? existing.height ?? 1;
      return {
        instanceId: existing.instanceId,
        itemId: existing.itemId,
        label: existing.name,
        origin: existing.origin,
        x: p.x,
        y: p.y,
        baseWidth: baseW,
        baseHeight: baseH,
        width: rotation === 90 ? baseH : baseW,
        height: rotation === 90 ? baseW : baseH,
        rotation,
        rotatable: existing.rotatable,
        ...itemDisplay(existing),
        usesLeft: existing.usesLeft,
        maxUses: existing.maxUses,
        isNew: false,
        moved: existing.x !== p.x || existing.y !== p.y,
        rotated: existing.rotation !== rotation,
      };
    }
    const baseW = p.width ?? incoming?.baseWidth ?? 1;
    const baseH = p.height ?? incoming?.baseHeight ?? 1;
    return {
      instanceId: p.instanceId,
      itemId: p.itemId ?? incoming?.itemId ?? '',
      label: p.label ?? incoming?.label ?? action?.targetLabel ?? action?.label ?? p.instanceId,
      origin: incoming?.origin ?? 'world',
      x: p.x,
      y: p.y,
      baseWidth: baseW,
      baseHeight: baseH,
      width: rotation === 90 ? baseH : baseW,
      height: rotation === 90 ? baseW : baseH,
      rotation,
      rotatable: !!incoming?.rotatable,
      ...itemDisplay(incoming),
      usesLeft: incoming?.usesLeft ?? null,
      maxUses: incoming?.maxUses ?? null,
      isNew: true,
      moved: false,
      rotated: false,
    };
  });
}

/**
 * Build atomic command args for a Stage 3 `pickup` action.
 */
export function buildPickupCommandArgs(action, selectedDiscardIndex = null, customPlacements = null) {
  const preview = action?.pickupPreview ?? null;
  const instanceId = action?.v03Args?.instanceId ?? preview?.incomingInstanceId ?? action?.target ?? null;
  const args = {};
  if (instanceId) args.instanceId = instanceId;
  if (preview && !preview.fits) {
    const opt =
      selectedDiscardIndex != null && preview.discardOptions?.[selectedDiscardIndex]
        ? preview.discardOptions[selectedDiscardIndex]
        : null;
    if (opt) {
      args.discardInstanceIds = [...opt.instanceIds];
      const pl = customPlacements ?? opt.placements;
      if (Array.isArray(pl) && pl.length > 0) {
        args.placements = pl.map(({ instanceId: id, x, y, rotation }) => ({
          instanceId: id,
          x,
          y,
          rotation: rotation === 90 ? 90 : 0,
        }));
      }
    }
  } else if (Array.isArray(customPlacements) && customPlacements.length > 0) {
    args.placements = customPlacements.map(({ instanceId: id, x, y, rotation }) => ({
      instanceId: id,
      x,
      y,
      rotation: rotation === 90 ? 90 : 0,
    }));
  }
  return args;
}

/**
 * Build command args for a Stage 3 `pairMatch` action.
 */
export function buildPairMatchCommandArgs(action, firstTargetId, secondTargetId) {
  const instanceId = action?.v03Args?.instanceId ?? action?.itemId ?? null;
  return {
    ...(instanceId ? { instanceId } : {}),
    firstTargetId,
    secondTargetId,
  };
}

/**
 * Pure deterministic layout candidate generator for optional zero-cost `rearrange` modal.
 * Only used when backend explicitly exposes a `rearrange` action.
 */
export function computeRearrangeCandidates(box) {
  const items = box?.items ?? [];
  const bw = box?.width || 3;
  const bh = box?.height || 3;
  if (!items.length) return [];

  const fitsMask = (item, x, y, rot) => {
    if (rot !== 0 && !(rot === 90 && item.rotatable)) return 0;
    const w = rot === 90 ? item.baseHeight ?? item.width : item.baseWidth ?? item.width;
    const h = rot === 90 ? item.baseWidth ?? item.height : item.baseHeight ?? item.height;
    if (x < 0 || y < 0 || x + w > bw || y + h > bh) return 0;
    let m = 0;
    for (let r = y; r < y + h; r++) {
      for (let c = x; c < x + w; c++) m |= 1 << (r * bw + c);
    }
    return m;
  };

  const currentKey = items
    .map(it => `${it.instanceId}@${it.x},${it.y},${it.rotation}`)
    .sort()
    .join('|');
  const seen = new Set([currentKey]);
  const results = [];

  const packWithPref = (ordered, preferRotated, scanReversed, label) => {
    const placed = [];
    let found = null;
    const xs = scanReversed ? [2, 1, 0].filter(v => v < bw) : [0, 1, 2].filter(v => v < bw);
    const ys = scanReversed ? [2, 1, 0].filter(v => v < bh) : [0, 1, 2].filter(v => v < bh);
    const dfs = (idx, occ) => {
      if (found) return;
      if (idx === ordered.length) {
        found = placed.slice();
        return;
      }
      const it = ordered[idx];
      const rots = it.rotatable
        ? preferRotated
          ? [it.rotation === 90 ? 0 : 90, it.rotation]
          : [it.rotation, it.rotation === 90 ? 0 : 90]
        : [0];
      for (const rot of rots) {
        for (const y of ys) {
          for (const x of xs) {
            const m = fitsMask(it, x, y, rot);
            if (!m || (occ & m)) continue;
            placed.push({ instanceId: it.instanceId, x, y, rotation: rot });
            dfs(idx + 1, occ | m);
            placed.pop();
            if (found) return;
          }
        }
      }
    };
    dfs(0, 0);
    if (!found) return;
    const key = found
      .map(p => `${p.instanceId}@${p.x},${p.y},${p.rotation}`)
      .sort()
      .join('|');
    if (seen.has(key)) return;
    seen.add(key);
    results.push({ label, placements: found });
  };

  const sorted = [...items].sort((a, b) => (b.width * b.height) - (a.width * a.height) || a.instanceId.localeCompare(b.instanceId));
  if (items.some(it => it.rotatable)) {
    packWithPref(sorted, true, false, '旋转可转物件并紧凑排布');
    packWithPref(sorted, true, true, '旋转可转物件并靠右下排布');
  }
  packWithPref(sorted, false, false, '向左上紧凑整理');
  packWithPref(sorted, false, true, '向右下紧凑整理');
  packWithPref([...sorted].reverse(), false, false, '调整物件次序排布');
  return results;
}

/**
 * Find a valid 3x3 placement array where the incoming rotatable pickup item uses the opposite 0°/90° rotation.
 * Returns null if no valid layout exists with that flipped rotation.
 */
export function findAlternatePickupRotation(box, action, currentPlacements = [], discardInstanceIds = []) {
  const incoming = action?.pickupPreview?.incomingItem;
  if (!incoming?.rotatable || !incoming.instanceId) return null;
  const curEntry = (currentPlacements ?? []).find(p => p.instanceId === incoming.instanceId);
  if (!curEntry) return null;
  const targetRot = curEntry.rotation === 90 ? 0 : 90;
  const bw = box?.width || 3;
  const bh = box?.height || 3;
  const dropSet = new Set(discardInstanceIds ?? []);
  const kept = (box?.items ?? [])
    .filter(it => !dropSet.has(it.instanceId))
    .map(it => ({
      instanceId: it.instanceId,
      baseWidth: it.baseWidth ?? it.width ?? 1,
      baseHeight: it.baseHeight ?? it.height ?? 1,
      rotatable: !!it.rotatable,
      fixedRotation: null,
    }));
  const all = [
    {
      instanceId: incoming.instanceId,
      baseWidth: incoming.baseWidth ?? 1,
      baseHeight: incoming.baseHeight ?? 1,
      rotatable: true,
      fixedRotation: targetRot,
    },
    ...kept,
  ].sort((a, b) => (b.baseWidth * b.baseHeight) - (a.baseWidth * a.baseHeight) || a.instanceId.localeCompare(b.instanceId));

  const maskOf = (it, x, y, rot) => {
    const w = rot === 90 ? it.baseHeight : it.baseWidth;
    const h = rot === 90 ? it.baseWidth : it.baseHeight;
    if (x < 0 || y < 0 || x + w > bw || y + h > bh) return 0;
    let m = 0;
    for (let r = y; r < y + h; r++) {
      for (let c = x; c < x + w; c++) m |= 1 << (r * bw + c);
    }
    return m;
  };

  const placed = [];
  let found = null;
  const dfs = (idx, occ) => {
    if (found) return;
    if (idx === all.length) {
      found = placed.slice();
      return;
    }
    const it = all[idx];
    const rots = it.fixedRotation != null ? [it.fixedRotation] : it.rotatable ? [0, 90] : [0];
    for (let y = 0; y < bh; y++) {
      for (let x = 0; x < bw; x++) {
        for (const rot of rots) {
          const m = maskOf(it, x, y, rot);
          if (!m || (occ & m)) continue;
          placed.push({ instanceId: it.instanceId, x, y, rotation: rot });
          dfs(idx + 1, occ | m);
          placed.pop();
          if (found) return;
        }
      }
    }
  };
  dfs(0, 0);
  return found;
}

const CAPABILITY_LABELS = Object.freeze({
  identity: '身份核对',
  'seal.inspect': '可核验火漆封印',
  'paper.number': '纸面编号',
  'paper.date': '纸面日期',
  'paper.wording': '纸面措辞',
  'paper.signature': '纸面签收栏',
  'appearance.wrist': '外观特征',
});

export function formatCapabilityLabel(cap) {
  const key = String(cap ?? '');
  return CAPABILITY_LABELS[key] || key;
}

function normalizeUseTargets(action) {
  const rawList =
    action?.targets ??
    action?.subjects ??
    action?.options ??
    action?.choices ??
    action?.candidates ??
    action?.targetOptions ??
    null;
  if (!Array.isArray(rawList)) return null;
  return rawList.map(entry => {
    if (entry && typeof entry === 'object') {
      const id = String(entry.id ?? entry.targetId ?? entry.subjectId ?? entry.objectId ?? entry.value ?? '');
      const disabled = entry.enabled === false || entry.disabled === true;
      return {
        id,
        label: String(entry.label ?? entry.name ?? entry.title ?? id),
        description: String(entry.description ?? entry.detail ?? ''),
        disabled,
        disabledReason: reasonText(entry.disabledReason),
        cost: Number.isFinite(Number(entry.cost)) ? Number(entry.cost) : null,
        argKey: action.targetArgKey ?? action.argKey ?? entry.argKey ?? 'targetId',
        args: entry.args && typeof entry.args === 'object' ? { ...entry.args } : null,
      };
    }
    const id = String(entry);
    return {
      id,
      label: id,
      description: '',
      disabled: false,
      disabledReason: null,
      cost: null,
      argKey: action.targetArgKey ?? action.argKey ?? 'targetId',
      args: null,
    };
  });
}

function actionMatchesBoxItem(act, boxItem, queryId) {
  const actInstanceId = act?.v03Args?.instanceId ?? act?.instanceId ?? null;
  if (actInstanceId && boxItem?.instanceId) {
    return actInstanceId === boxItem.instanceId;
  }
  const matchIds = new Set([queryId, boxItem?.id, boxItem?.instanceId, boxItem?.itemId].filter(Boolean));
  const actItemIds = [act.itemId, act.rawItemId, actInstanceId, act.v03Args?.itemId].filter(Boolean);
  return actItemIds.some(id => matchIds.has(id));
}

/**
 * Expand all `use` target choices for a specific box item at the current location.
 * Works identically for per-target `use` actions and parameterized `use` actions.
 */
export function getUseActionsForItem(viewModel, itemId) {
  if (!viewModel || !itemId) return [];
  const boxItem = (viewModel.v03Box?.items ?? []).find(
    it => it.id === itemId || it.instanceId === itemId || it.itemId === itemId
  );
  const out = [];
  for (const act of viewModel.actions ?? []) {
    if (act.v03Type !== 'use') continue;
    if (!actionMatchesBoxItem(act, boxItem, itemId)) continue;
    if (Array.isArray(act.useTargets) && act.useTargets.length > 0) {
      for (const t of act.useTargets) {
        const disabled = act.disabled || t.disabled;
        const extraArgs = t.args ? { ...t.args } : { [t.argKey || 'targetId']: t.id };
        out.push({
          key: `${act.id}::${t.id}`,
          action: act,
          targetId: t.id,
          extraArgs,
          label: t.label || act.label,
          targetLabel: t.label || act.meta?.target || act.label,
          description: t.description || act.detail || '',
          cost: t.cost ?? act.cost,
          disabled,
          disabledReason: t.disabledReason || act.disabledReason,
        });
      }
    } else {
      out.push({
        key: act.id,
        action: act,
        extraArgs: null,
        label: act.label,
        targetLabel: act.meta?.target || act.targetLabel || act.label,
        description: act.detail || '',
        cost: act.cost,
        disabled: act.disabled,
        disabledReason: act.disabledReason,
      });
    }
  }
  return out;
}

/**
 * Return all `pairMatch` actions available (or inspectable when disabled) for a specific box item.
 */
export function getPairMatchActionsForItem(viewModel, itemId = null) {
  if (!viewModel) return [];
  const boxItem = itemId
    ? (viewModel.v03Box?.items ?? []).find(
        it => it.id === itemId || it.instanceId === itemId || it.itemId === itemId
      )
    : null;
  return (viewModel.actions ?? []).filter(act => {
    if (act.v03Type !== 'pairMatch') return false;
    if (!itemId) return true;
    return actionMatchesBoxItem(act, boxItem, itemId);
  });
}

// Build choices from items actually in the box and their public action bindings.
export function suitcaseToolChoices(view,kind,selectedId) {
  const choices = [];
  for (const tool of view.v03Box?.items ?? []) {
    if (selectedId && tool.id !== selectedId) continue;
    if (kind === 'use') {
      if (getUseActionsForItem(view,tool.id).length) choices.push({id:tool.id,tool});
    } else {
      for (const action of getPairMatchActionsForItem(view,tool.id)) {
        choices.push({id:action.id,tool,action});
      }
    }
  }
  return choices;
}

/**
 * Return the independent `discard` action matching a specific box item instance, if exposed.
 */
export function getDiscardActionForItem(viewModel, itemId) {
  if (!viewModel || !itemId) return null;
  const boxItem = (viewModel.v03Box?.items ?? []).find(
    it => it.id === itemId || it.instanceId === itemId || it.itemId === itemId
  );
  return (
    (viewModel.actions ?? []).find(act => {
      if (act.v03Type !== 'discard') return false;
      const targetInst = act.v03Args?.instanceId ?? act.target ?? act.itemId ?? null;
      if (boxItem?.instanceId && targetInst) return targetInst === boxItem.instanceId;
      return actionMatchesBoxItem(act, boxItem, itemId);
    }) ?? null
  );
}

/**
 * Return all zero-cost `rearrange` actions exposed by the backend view.
 */
export function getRearrangeActions(viewModel) {
  if (!viewModel) return [];
  return (viewModel.actions ?? []).filter(act => act.v03Type === 'rearrange');
}

function actionGroupFromV03(a) {
  if (a.group) return a.group;
  if (a.type === 'travel') return 'navigate';
  if (a.type === 'use' || a.type === 'pairMatch' || a.type === 'discard') return 'item';
  if (a.type === 'rearrange') return 'inventory';
  if (a.type === 'wait') return 'wait';
  if (a.type === 'transition') return 'resupply';
  return 'inspect';
}

function formatSignedDelta(value) {
  if (value == null || !Number.isFinite(Number(value))) return '--';
  const n = Number(value);
  if (n === 0) return '0';
  return n > 0 ? `+${n}` : String(n);
}

function formatScoreNumber(value) {
  if (value == null || !Number.isFinite(Number(value))) return '--';
  return String(Number(value));
}

function normalizeEvidenceList(rawList) {
  const rawEvidence = Array.isArray(rawList) ? rawList : [];
  const evLabelById = new Map(rawEvidence.map(ev => [ev.id, ev.label ?? ev.title ?? ev.id]));
  const evBySource = new Map();
  for (const ev of rawEvidence) {
    if (!ev?.source) continue;
    if (!evBySource.has(ev.source)) evBySource.set(ev.source, []);
    evBySource.get(ev.source).push(ev);
  }

  const evidence = rawEvidence.map(ev => {
    const capabilities = Array.isArray(ev.capabilities) ? ev.capabilities : [];
    const mediaRaw = String(ev.media ?? ev.medium ?? ev.format ?? ev.role ?? '').toLowerCase();
    const derivedFrom = derivedEvidenceSource(ev);
    const isPhoto =
      ev.isPhoto === true ||
      ev.role === 'photo' ||
      ev.kind === 'photo' ||
      mediaRaw === 'photo' ||
      Boolean(derivedFrom);
    const hasSealInspect = capabilities.includes('seal.inspect');
    const isTraitCue = ev.role === 'traitCue';
    const isOriginal =
      !isPhoto &&
      (ev.isOriginal === true ||
        mediaRaw === 'original' ||
        hasSealInspect);

    let mediaKind = 'fact';
    let mediaBadge = '确定事实';
    if (isPhoto) {
      mediaKind = 'photo';
      mediaBadge = '现场照片';
    } else if (isOriginal) {
      mediaKind = 'original';
      mediaBadge = '原件';
    } else if (isTraitCue) {
      mediaKind = 'traitCue';
      mediaBadge = '性格线索';
    } else if (ev.kind === 'claim') {
      mediaKind = 'claim';
      mediaBadge = '人物说法';
    }

    const sameSourceGroup = ev.source ? evBySource.get(ev.source) ?? [ev] : [ev];
    const sameSourcePeers = sameSourceGroup
      .filter(other => other.id !== ev.id)
      .map(other => other.label ?? other.title ?? other.id);
    const derivedFromLabel =
      ev.derivedFromLabel ??
      (derivedFrom
        ? evLabelById.get(derivedFrom) ?? `现场原件（${ev.sourceLabel ?? '现场物件'}）`
        : null);
    const capabilityLabels = capabilities.map(formatCapabilityLabel);
    const cannotVerifySeal =
      ev.canVerifySeal === false ||
      ev.sealVerifiable === false ||
      (isPhoto && !hasSealInspect);

    let capabilityNote = ev.limitationText || ev.capabilityNote || '';
    if (!capabilityNote) {
      if (isPhoto) {
        const capText = capabilityLabels.length ? `保留：${capabilityLabels.join('、')}；` : '';
        capabilityNote = `${capText}照片不替代原件，不可核验火漆，也不增加独立来源。`;
      } else if (hasSealInspect) {
        capabilityNote = `原件持有（${capabilityLabels.join('、')}）。`;
      } else if (isTraitCue) {
        capabilityNote = '反映当事人行事特点，不计作身份核对来源。';
      } else if (capabilityLabels.length) {
        capabilityNote = `可证属性：${capabilityLabels.join('、')}`;
      }
    }

    return {
      id: ev.id,
      title: ev.label ?? ev.title ?? ev.id,
      label: ev.label ?? ev.title ?? ev.id,
      text:
        ev.text ??
        ev.detail ??
        (capabilityLabels.length ? `可证属性：${capabilityLabels.join('、')}` : ''),
      kind: ev.kind ?? 'fact',
      role: ev.role ?? null,
      mediaKind,
      mediaBadge,
      isPhoto,
      isOriginal,
      isTraitCue,
      cannotVerifySeal,
      source: ev.source ?? null,
      sourceLabel: ev.sourceLabel ?? ev.source ?? null,
      sameSourceCount: sameSourceGroup.length,
      sameSourcePeers,
      derivedFrom,
      derivedFromLabel,
      capabilities,
      capabilityLabels,
      capabilityNote,
    };
  });

  const summary = {
    totalCount: evidence.length,
    uniqueSourceCount: evBySource.size,
    photoCount: evidence.filter(e => e.isPhoto).length,
    originalCount: evidence.filter(e => e.isOriginal).length,
    claimCount: evidence.filter(e => e.kind === 'claim').length,
    traitCueCount: evidence.filter(e => e.isTraitCue).length,
  };

  return { evidence, summary };
}

function normalizeTransitionManifest(entry, box = null, matchedAction = null) {
  if (!entry || typeof entry !== 'object') return null;
  const boxByInst = new Map((box?.items ?? []).map(it => [it.instanceId, it]));
  const mode = String(entry.mode ?? matchedAction?.v03Args?.mode ?? matchedAction?.target ?? '');
  const actionId = String(entry.actionId ?? matchedAction?.id ?? (mode ? `transition-${mode}` : ''));
  const label = String(entry.label ?? matchedAction?.label ?? mode ?? '转场');
  const targetLabel = String(entry.targetLabel ?? matchedAction?.targetLabel ?? '');

  const keep = Array.isArray(entry.keep)
    ? entry.keep
        .map(item => {
          if (typeof item === 'string') {
            const found = boxByInst.get(item);
            return {
              instanceId: item,
              itemId: found?.itemId ?? '',
              label: found?.name ?? item,
              x: found?.x ?? null,
              y: found?.y ?? null,
              rotation: found?.rotation ?? 0,
              usesLeft: found?.usesLeft ?? null,
              maxUses: found?.maxUses ?? null,
              width: found?.width ?? null,
              height: found?.height ?? null,
            };
          }
          if (!item || typeof item !== 'object') return null;
          const instanceId = String(item.instanceId ?? item.id ?? '');
          const found = boxByInst.get(instanceId);
          return {
            instanceId,
            itemId: String(item.itemId ?? found?.itemId ?? ''),
            label: String(item.label ?? item.name ?? found?.name ?? instanceId),
            x: Number.isSafeInteger(item.x) ? item.x : found?.x ?? null,
            y: Number.isSafeInteger(item.y) ? item.y : found?.y ?? null,
            rotation: item.rotation === 90 ? 90 : 0,
            usesLeft: item.usesLeft != null && Number.isFinite(Number(item.usesLeft)) ? Number(item.usesLeft) : null,
            maxUses: item.maxUses != null && Number.isFinite(Number(item.maxUses)) ? Number(item.maxUses) : null,
            width: found?.width ?? null,
            height: found?.height ?? null,
          };
        })
        .filter(Boolean)
    : [];

  const refills = Array.isArray(entry.refills)
    ? entry.refills
        .filter(rf => rf && typeof rf === 'object')
        .map(rf => {
          const instanceId = String(rf.instanceId ?? '');
          const found = boxByInst.get(instanceId);
          const from = Number.isFinite(Number(rf.from)) ? Number(rf.from) : 0;
          const to = Number.isFinite(Number(rf.to)) ? Number(rf.to) : from;
          return {
            instanceId,
            label: String(rf.label ?? found?.name ?? instanceId),
            from,
            to,
            delta: to - from,
            alreadyFull: from === to,
          };
        })
    : [];

  const exchange = Array.isArray(entry.exchange)
    ? entry.exchange
        .filter(ex => ex && typeof ex === 'object')
        .map(ex => {
          const instanceId = String(ex.instanceId ?? '');
          const found = boxByInst.get(instanceId);
          return {
            instanceId,
            itemId: String(ex.itemId ?? found?.itemId ?? ''),
            label: String(ex.label ?? found?.name ?? instanceId),
            points: Number.isFinite(Number(ex.points)) ? Number(ex.points) : 0,
          };
        })
    : [];

  const supplyPoints = Number.isFinite(Number(entry.supplyPoints))
    ? Number(entry.supplyPoints)
    : exchange.reduce((sum, row) => sum + row.points, 0);
  const supplyPointsAfter =
    entry.supplyPointsAfter != null && Number.isFinite(Number(entry.supplyPointsAfter))
      ? Number(entry.supplyPointsAfter)
      : null;
  const nextCaseTitle =
    typeof entry.nextCaseTitle === 'string' && entry.nextCaseTitle.trim()
      ? entry.nextCaseTitle.trim()
      : null;
  const revision = Number.isSafeInteger(entry.revision) ? entry.revision : null;
  const detail =
    typeof entry.detail === 'string' && entry.detail.trim()
      ? entry.detail.trim()
      : typeof matchedAction?.detail === 'string' && matchedAction.detail.trim()
      ? matchedAction.detail.trim()
      : null;

  return {
    mode,
    actionId,
    label,
    targetLabel,
    nextCaseTitle,
    detail,
    revision,
    cost: matchedAction?.cost ?? 0,
    enabled: matchedAction ? !matchedAction.disabled : true,
    disabled: matchedAction ? !!matchedAction.disabled : false,
    disabledReason: matchedAction?.disabledReason ?? null,
    keep,
    refills,
    exchange,
    supplyPoints,
    supplyPointsAfter,
    action: matchedAction ?? null,
  };
}

function normalizeTruthView(rawTruth) {
  if (!rawTruth || typeof rawTruth !== 'object') return null;
  const fragments = Array.isArray(rawTruth.fragments)
    ? rawTruth.fragments
        .filter(f => f && typeof f === 'object' && typeof f.id === 'string' && f.id)
        .map(f => ({
          id: f.id,
          label: String(f.label ?? f.id),
          runNumber: Number.isSafeInteger(f.runNumber) ? f.runNumber : null,
          caseIndex: Number.isSafeInteger(f.caseIndex) ? f.caseIndex : null,
          revision: Number.isSafeInteger(f.revision) ? f.revision : null,
        }))
    : [];
  const flashbacks = Array.isArray(rawTruth.flashbacks)
    ? rawTruth.flashbacks
        .filter(fb => fb && typeof fb === 'object' && typeof fb.id === 'string' && fb.id)
        .map(fb => ({
          id: fb.id,
          title: String(fb.title ?? fb.id),
          beats: Array.isArray(fb.beats) ? fb.beats.map(b => ({ ...b })) : [],
          fragmentId: typeof fb.fragmentId === 'string' && fb.fragmentId ? fb.fragmentId : null,
          runNumber: Number.isSafeInteger(fb.runNumber) ? fb.runNumber : null,
          caseIndex: Number.isSafeInteger(fb.caseIndex) ? fb.caseIndex : null,
          revision: Number.isSafeInteger(fb.revision) ? fb.revision : null,
        }))
    : [];
  const rawM = rawTruth.milestones && typeof rawTruth.milestones === 'object' ? rawTruth.milestones : {};
  return {
    version: Number.isSafeInteger(rawTruth.version) ? rawTruth.version : 1,
    fragments,
    flashbacks,
    milestones: {
      requiredFragmentCount: Number.isSafeInteger(rawM.requiredFragmentCount) ? rawM.requiredFragmentCount : 0,
      allFragmentsCollected: rawM.allFragmentsCollected === true,
      falseEndingUnlocked: rawM.falseEndingUnlocked === true,
      falseEndingCompleted: rawM.falseEndingCompleted === true,
      tokensUnlocked: rawM.tokensUnlocked === true,
      ...(typeof rawM.trueEndingCompleted === 'boolean' ? { trueEndingCompleted: rawM.trueEndingCompleted } : {}),
    },
  };
}

function normalizeLocalConsequences(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const relation = raw.relation != null && Number.isFinite(Number(raw.relation)) ? Number(raw.relation) : null;
  const exposure = raw.exposure != null && Number.isFinite(Number(raw.exposure)) ? Number(raw.exposure) : null;
  if (relation == null && exposure == null) return null;
  return { relation, exposure };
}

function normalizeClosedReports(rawReports, publicTitles) {
  if (!Array.isArray(rawReports)) return [];
  return rawReports
    .filter(rep => rep && typeof rep === 'object')
    .map((rep, idx) => {
      const { evidence, summary } = normalizeEvidenceList(rep.evidence);
      const b = rep.breakdown ?? null;
      return {
        ...rep,
        caseIndex: Number.isSafeInteger(rep.caseIndex) ? rep.caseIndex : idx,
        caseTitle: publicTitles?.[idx] || rep.title || rep.caseTitle || rep.caseId || `第 ${idx + 1} 案`,
        solutionLabel:
          rep.solutionLabel ||
          rep.endingLabel ||
          b?.solutionLabel ||
          '已结案',
        totalScore: b ? (b.total !== undefined ? b.total : b.totalScore ?? null) : rep.score ?? null,
        baseScore: b?.baseScore ?? null,
        timeAdjustment: b?.timeAdjustment ?? null,
        elapsed: b?.elapsed ?? rep.elapsed ?? null,
        parTime: b?.parTime ?? null,
        evidence,
        evidenceSummary: summary,
      };
    });
}

export function getTransitionOption(viewModel, actionIdOrMode) {
  const list = viewModel?.settlement?.transitionOptions ?? [];
  if (!list.length) return null;
  if (!actionIdOrMode) return list[0];
  return (
    list.find(o => o.actionId === actionIdOrMode || o.mode === actionIdOrMode) ??
    null
  );
}

/**
 * Pure view-based predicate: true ONLY when the verified v0.3 view is explicitly
 * awaiting its first inter-case transition (`campaignStatus === 'awaitingTransition'`,
 * `caseIndex === 0`, no prior `lastTransition`, and at least one enabled transition action).
 * Never inspects raw save shape or internal flags (`campaign`, `legacyRevision`, etc.).
 */
export function isV03AwaitingFirstTransitionRawView(rawView) {
  if (!rawView || typeof rawView !== 'object') return false;
  if (rawView.campaignStatus !== 'awaitingTransition') return false;
  if (rawView.caseIndex !== 0) return false;
  if (rawView.lastTransition != null) return false;
  const actions = Array.isArray(rawView.actions) ? rawView.actions : [];
  return actions.some(a => a && a.type === 'transition' && a.enabled !== false && a.disabled !== true);
}

export function isV03AwaitingFirstTransitionView(viewModel) {
  if (!viewModel?.isV03) return false;
  return (
    isV03AwaitingFirstTransitionRawView(viewModel.rawV03) &&
    Boolean(viewModel.settlement?.isAwaitingTransition) &&
    (viewModel.settlement?.transitionOptions?.length ?? 0) > 0
  );
}

/**
 * Determines whether the current v0.3 slot's Home button should offer "继续征战" instead of "重新征战".
 * - `homeMode === 'saved'` resumes as before.
 * - `homeMode === 'idle'` resumes ONLY when a verified save is awaiting its first transition (e.g. a
 *   published Stage 3 closed save loaded under Stage 4). Finished/abandoned/failed/Stage 1-2 closed
 *   `idle` saves stay non-resumable and never have their `idle` marker changed to `saved`.
 */
export function canResumeV03FromHome(homeMode, viewModel, hasVerifiedSave = false) {
  if (!hasVerifiedSave) return false;
  if (homeMode === 'saved') return true;
  if (homeMode === 'idle' && isV03AwaitingFirstTransitionView(viewModel)) {
    return true;
  }
  return false;
}

function buildSettlementModel(
  rawView,
  saveNamespace,
  { box = null, normalizedActions = [], normalizedReports = [], lastTransition = null, campaignStatus = null, caseIndex = 0, totalCaseCount = null, supplyPoints = null, scoreTotal = null, truth = null, runNumber = null } = {}
) {
  const report = rawView?.report ?? null;
  const resultOnly = rawView?.resultOnly === true;
  const b = report?.breakdown ?? null;
  const elapsed = b?.elapsed ?? rawView?.elapsed ?? 0;
  const parTime = b?.parTime !== undefined ? b.parTime : rawView?.parTime ?? null;
  const timeLimit = rawView?.timeLimit ?? null;
  const remaining = timeLimit != null ? Math.max(0, timeLimit - elapsed) : null;
  const passageExpired = rawView?.phase === 'failed' && rawView.confrontation?.passage && remaining === 0;

  const solutionValue =
    report?.solutionLabel ||
    report?.endingLabel ||
    b?.solutionLabel ||
    (b?.baseTier === 'optimal' ? '优解档' : b?.baseTier === 'other' ? '常规档' : null) ||
    report?.grade ||
    (rawView?.phase === 'failed' ? '未结案' : '--');

  const solutionSub = report?.grade ? `${report.grade} 级` : '';

  const baseScoreVal = b ? b.baseScore : null;
  const timeAdjVal = b ? b.timeAdjustment : null;
  const totalVal = b ? (b.total !== undefined ? b.total : b.totalScore) : report?.score ?? null;

  let timeAdjSub = '按实际耗时与基准核算';
  if (parTime != null && Number.isFinite(Number(parTime))) {
    const diff = elapsed - Number(parTime);
    if (diff === 0) timeAdjSub = '实际耗时等于基准（调整 0）';
    else if (diff < 0) timeAdjSub = `比基准快 ${Math.abs(diff)} 时`;
    else timeAdjSub = `超出基准 ${diff} 时`;
  }

  let deltaLabel = '无时间基准';
  let comparisonState = 'none';
  if (parTime != null && Number.isFinite(Number(parTime))) {
    const diff = elapsed - Number(parTime);
    if (diff === 0) {
      deltaLabel = `实际耗时 ${elapsed} 时，基准 ${parTime} 时（差值 0）`;
      comparisonState = 'on_par';
    } else if (diff < 0) {
      deltaLabel = `实际耗时 ${elapsed} 时，比基准快 ${parTime} 时（提前 ${Math.abs(diff)} 时）`;
      comparisonState = 'faster';
    } else {
      deltaLabel = `实际耗时 ${elapsed} 时，超出基准 ${parTime} 时（延迟 ${diff} 时）`;
      comparisonState = 'slower';
    }
  }
  if (remaining != null) {
    deltaLabel += ` · 剩余预算 ${remaining} 时`;
  }

  const transitionActions = normalizedActions.filter(a => a.v03Type === 'transition');
  const rawPreviews = Array.isArray(rawView?.transitionPreview) ? rawView.transitionPreview : [];
  const transitionOptions = [];
  const usedPreviewKeys = new Set();
  for (const act of transitionActions) {
    const mode = act.v03Args?.mode ?? act.target ?? '';
    const rawPv =
      rawPreviews.find(p => p && (p.actionId === act.id || (mode && p.mode === mode))) ?? null;
    if (rawPv) usedPreviewKeys.add(rawPv);
    const opt = normalizeTransitionManifest(
      rawPv ?? {
        mode,
        actionId: act.id,
        label: act.label,
        targetLabel: act.targetLabel ?? '',
        keep: [],
        refills: [],
        exchange: [],
        supplyPoints: 0,
      },
      box,
      act
    );
    if (opt) transitionOptions.push(opt);
  }
  for (const rawPv of rawPreviews) {
    if (!rawPv || usedPreviewKeys.has(rawPv)) continue;
    const opt = normalizeTransitionManifest(rawPv, box, null);
    if (opt) transitionOptions.push(opt);
  }

  const resolvedCampaignStatus =
    campaignStatus ??
    (rawView?.phase === 'failed'
      ? 'failed'
      : transitionOptions.length > 0
      ? 'awaitingTransition'
      : 'finished');
  const isAwaitingTransition =
    resolvedCampaignStatus === 'awaitingTransition' ||
    (rawView?.phase !== 'failed' && resolvedCampaignStatus !== 'resupply' && resolvedCampaignStatus !== 'finished' && transitionActions.length > 0);
  const isCampaignFinished =
    resolvedCampaignStatus === 'finished' && !isAwaitingTransition && !resultOnly;
  const localConsequences = normalizeLocalConsequences(report?.localConsequences);

  const outcomeLines = [];
  const rawOutcome = report?.outcome;
  if (rawOutcome && typeof rawOutcome === 'object') {
    if (rawOutcome.quote) {
      const speaker = rawOutcome.speaker ? `${rawOutcome.speaker}：` : '';
      outcomeLines.push(`${speaker}“${rawOutcome.quote}”`);
    }
    if (rawOutcome.result) outcomeLines.push(String(rawOutcome.result));
    else if (rawOutcome.summary) outcomeLines.push(String(rawOutcome.summary));
  } else if (typeof rawOutcome === 'string' && rawOutcome.trim()) {
    outcomeLines.push(rawOutcome.trim());
  }
  for (const field of [report?.heroReason, report?.statement, report?.summary, report?.result, report?.narrative]) {
    if (typeof field === 'string' && field.trim() && !outcomeLines.includes(field.trim())) {
      outcomeLines.push(field.trim());
    }
  }
  if (!outcomeLines.length) {
    outcomeLines.push(
      (passageExpired && (reasonText(rawView.confrontation.returnGate?.disabledReason) || '行动时数已耗尽，未生成结案报告。')) ||
        rawView?.notice ||
        '调查已经结束。'
    );
  }

  return {
    report,
    ...(resultOnly ? {resultOnly:true} : {}),
    breakdown: b,
    localConsequences,
    caseIndex,
    totalCaseCount,
    runNumber,
    campaignStatus: resolvedCampaignStatus,
    isAwaitingTransition,
    isCampaignFinished,
    supplyPoints,
    scoreTotal,
    truth,
    lastTransition,
    reports: normalizedReports,
    entryContext: {
      entryLabel: rawView?.wallet != null ? `独立试玩入口 · ${rawView.title}` :
        `独立试玩入口 · v0.3${rawView?.profile ? ' · ' + rawView.profile : ''}`,
      saveNamespace,
      isolationNote: rawView?.wallet != null ? '进度与钱包保存在当前入口的独立存档槽。' :
        '独立存档空间：读写独立于其他性格与既有三份旧档及其 :home 键，不合并旧版钱包。',
    },
    caseHeader: {
      caseTitle: rawView?.publicTitle || rawView?.title || rawView?.caseTitle || report?.caseId || rawView?.caseId || '外勤结案',
      outcomeStatus:
        rawView?.phase === 'failed'
          ? '本轮中止'
          : isCampaignFinished
          ? '连关已收官'
          : isAwaitingTransition
          ? '结案待转场'
          : report?.endingLabel || '已结案',
      summary: outcomeLines.join(' '),
      outcomeLines,
    },
    scoreColumns: resultOnly ? [
      {id:'totalScore',title:'最终评价',numericValue:totalVal,valueText:formatScoreNumber(totalVal)},
    ] : [
      {
        id: 'solution',
        title: '解法',
        valueText: String(solutionValue),
        subText: solutionSub,
      },
      {
        id: 'baseScore',
        title: '起评分',
        numericValue: baseScoreVal ?? null,
        valueText: formatScoreNumber(baseScoreVal),
        subText: '按本案解法评定',
      },
      {
        id: 'timeAdjustment',
        title: '耗时调整',
        numericValue: timeAdjVal ?? null,
        valueText: formatSignedDelta(timeAdjVal),
        subText: timeAdjSub,
      },
      {
        id: 'totalScore',
        title: '总分',
        numericValue: totalVal ?? null,
        valueText: totalVal === null && report?.grade && report.score === null ? report.grade+' 级' : formatScoreNumber(totalVal),
        subText:
          b?.cleverBonus ? `巧解加分 ${b.cleverBonus}` : '',
      },
    ],
    timeComparison: {
      elapsedTime: elapsed,
      parTime: parTime != null && Number.isFinite(Number(parTime)) ? Number(parTime) : null,
      timeLimit,
      remainingTime: remaining,
      elapsedLabel:
        timeLimit != null
          ? `实际耗时：${elapsed} / 预算 ${timeLimit} 时`
          : `实际耗时：${elapsed} 时`,
      parLabel:
        parTime != null && Number.isFinite(Number(parTime))
          ? `基准：${parTime} 时`
          : '基准：未配置',
      deltaLabel,
      comparisonState,
    },
    transitionPreview: Array.isArray(rawView?.transitionPreview) ? rawView.transitionPreview : null,
    transitionOptions,
    transitionActions,
  };
}

/**
 * Build the exact v0.3 dispatch command DTO for a normalized action.
 */
export function buildV03Command(rawView, action, extraArgs = null) {
  const type = action?.v03Type || action?.type || 'interact';
  const baseArgs =
    action?.v03Args && typeof action.v03Args === 'object'
      ? action.v03Args
      : action?.args && typeof action.args === 'object'
      ? action.args
      : {};
  const merged = {
    ...baseArgs,
    ...(extraArgs && typeof extraArgs === 'object' ? extraArgs : {}),
  };
  const args = {};
  for (const [k, v] of Object.entries(merged)) {
    if (v !== undefined) args[k] = v;
  }
  if (type === 'travel' && !args.edgeId) {
    const edgeId = action?.edgeId || action?.target || null;
    if (edgeId) args.edgeId = edgeId;
  }
  if (type === 'transition') {
    const mode = args.mode || action?.mode || action?.target || null;
    return {
      type,
      actionId: action.id ?? action.actionId,
      revision: rawView?.revision ?? 0,
      args: mode ? { mode } : {},
    };
  }
  if ((type === 'pickup' || type === 'discard') && !args.instanceId) {
    const inst = action?.pickupPreview?.incomingInstanceId || action?.target || null;
    if (inst) args.instanceId = inst;
  }
  return {
    type,
    actionId: action.id,
    revision: rawView?.revision ?? 0,
    args,
  };
}

/**
 * Project authored `view.confrontation` fields into a normalized frontend model
 * strictly from snapshot data (zero hardcoded amounts, character names, case IDs, or action IDs).
 * Returns null when `rawConfrontation` is absent (legacy cases / historical saves).
 */
export function normalizeConfrontation(
  rawConfrontation,
  { actions = [], hotspots = [], regionNodes = [], viewPhase = 'explore' } = {}
) {
  if (!rawConfrontation || typeof rawConfrontation !== 'object') return null;

  const version = Number.isSafeInteger(rawConfrontation.version) ? rawConfrontation.version : 1;
  const phase =
    typeof rawConfrontation.phase === 'string' && rawConfrontation.phase
      ? rawConfrontation.phase
      : 'unopened';
  const dispute =
    rawConfrontation.dispute && typeof rawConfrontation.dispute === 'object'
      ? {
          id: String(rawConfrontation.dispute.id ?? ''),
          label: String(rawConfrontation.dispute.label ?? rawConfrontation.dispute.id ?? '').trim(),
        }
      : null;

  const authoredStr = val => (typeof val === 'string' && val.trim() ? val.trim() : '');
  const offer =
    rawConfrontation.offer && typeof rawConfrontation.offer === 'object'
      ? (() => {
          const amount =
            rawConfrontation.offer.amount != null && Number.isFinite(Number(rawConfrontation.offer.amount))
              ? Number(rawConfrontation.offer.amount)
              : null;
          const unit = typeof rawConfrontation.offer.unit === 'string' ? rawConfrontation.offer.unit : '';
          const amountText = amount != null ? `${amount}${unit}` : '';
          return {
            id: String(rawConfrontation.offer.id ?? ''),
            label: String(rawConfrontation.offer.label ?? rawConfrontation.offer.id ?? '').trim(),
            detail: String(rawConfrontation.offer.detail ?? '').trim(),
            statusText: authoredStr(rawConfrontation.offer.statusText),
            amount,
            unit,
            amountText,
          };
        })()
      : null;

  const exchange =
    rawConfrontation.exchange && typeof rawConfrontation.exchange === 'object'
      ? (() => {
          const amount =
            rawConfrontation.exchange.amount != null &&
            Number.isFinite(Number(rawConfrontation.exchange.amount))
              ? Number(rawConfrontation.exchange.amount)
              : null;
          const unit =
            typeof rawConfrontation.exchange.unit === 'string' ? rawConfrontation.exchange.unit : '';
          const amountText = amount != null ? `${amount}${unit}` : '';
          const steps = Array.isArray(rawConfrontation.exchange.steps)
            ? rawConfrontation.exchange.steps
                .filter(s => typeof s === 'string' && s.trim())
                .map(s => s.trim())
            : [];
          return {
            offerId: String(rawConfrontation.exchange.offerId ?? ''),
            recipientId: String(rawConfrontation.exchange.recipientId ?? ''),
            contractHolderId: String(rawConfrontation.exchange.contractHolderId ?? ''),
            consent: rawConfrontation.exchange.consent === true,
            elapsed: Number.isSafeInteger(rawConfrontation.exchange.elapsed)
              ? rawConfrontation.exchange.elapsed
              : null,
            revision: Number.isSafeInteger(rawConfrontation.exchange.revision)
              ? rawConfrontation.exchange.revision
              : null,
            amount,
            unit,
            amountText,
            summary: authoredStr(rawConfrontation.exchange.summary),
            statusText: authoredStr(rawConfrontation.exchange.statusText),
            steps,
          };
        })()
      : null;

  const returnGate =
    rawConfrontation.returnGate && typeof rawConfrontation.returnGate === 'object'
      ? {
          targetId: String(rawConfrontation.returnGate.targetId ?? ''),
          position: String(rawConfrontation.returnGate.position ?? ''),
          actionId: String(rawConfrontation.returnGate.actionId ?? ''),
          cost: Number.isFinite(Number(rawConfrontation.returnGate.cost))
            ? Number(rawConfrontation.returnGate.cost)
            : 0,
          enabled: rawConfrontation.returnGate.enabled === true,
          disabledReason: reasonText(rawConfrontation.returnGate.disabledReason),
          disabledCode: reasonCode(rawConfrontation.returnGate.disabledReason),
        }
      : null;

  const isTerminal = viewPhase === 'complete' || viewPhase === 'failed';
  const rawPassage = rawConfrontation.passage;
  const passage = Number.isSafeInteger(rawPassage?.remaining) && rawPassage.remaining >= 0
    ? {open:!isTerminal && rawPassage.open === true && rawPassage.remaining > 0,remaining:rawPassage.remaining}
    : null;
  const hasOffer = Boolean(offer);
  const hasExchange = Boolean(exchange);
  const hasReturnGate = Boolean(exchange && returnGate && !isTerminal);
  const offerAction = offer?.id ? (actions.find(a => a.id === offer.id) ?? null) : null;
  const offerActionReady = Boolean(offerAction && !offerAction.disabled);
  const returnAction = returnGate?.actionId
    ? (actions.find(a => a.id === returnGate.actionId) ?? null)
    : null;
  const returnTargetHotspot = returnGate?.targetId
    ? (hotspots.find(h => h.id === returnGate.targetId) ?? null)
    : null;
  const returnPositionNode = returnGate?.position
    ? (regionNodes.find(n => n.id === returnGate.position) ?? null)
    : null;
  const returnTargetLabel = returnTargetHotspot?.label || returnAction?.targetLabel || null;
  const returnPositionLabel = returnPositionNode?.label || returnPositionNode?.shortName || null;
  const returnActionLabel = returnAction?.label || null;
  const returnActionCost = returnAction ? returnAction.cost : returnGate?.cost ?? 0;

  const hasAssetOffer = Boolean(offer && (offer.amount != null || Boolean(offer.unit)));
  const hasAssetExchange = Boolean(
    exchange &&
      (exchange.amount != null ||
        Boolean(exchange.unit) ||
        Boolean(exchange.contractHolderId))
  );
  const replayExchangeLabel =
    authoredStr(rawConfrontation.replayExchangeLabel) ||
    (hasAssetExchange ? '重看交割' : '重看交涉');

  // Return is ready ONLY after exchange/consent succeeds, returnGate is enabled, AND the snapshot exposes the enabled action.
  const canReturn = Boolean(
    hasExchange &&
      returnGate &&
      returnGate.enabled &&
      returnAction &&
      !returnAction.disabled &&
      !isTerminal
  );
  const exchangePending = Boolean(
    !hasExchange && !isTerminal && (phase === 'offered' || phase === 'agreed' || hasOffer)
  );
  // `silverAndContractPending` only applies to monetary/asset handover negotiations, not pure consent cases.
  const silverAndContractPending = Boolean(exchangePending && hasAssetOffer);
  const visibleInScene = Boolean(
    !isTerminal && (phase !== 'unopened' || hasOffer || hasExchange || hasReturnGate)
  );

  const offerAmountSuffix =
    offer?.amountText && offer.label && !offer.label.includes(offer.amountText)
      ? `（${offer.amountText}）`
      : '';
  const offerTitle = offer ? `${offer.label || offer.amountText}${offerAmountSuffix}` : '';
  const exchangeAmountText = exchange?.amountText || offer?.amountText || '';

  let statusTag = authoredStr(rawConfrontation.statusTag) || '对质';
  let statusPill = authoredStr(rawConfrontation.statusPill);
  let headline = authoredStr(rawConfrontation.headline) || dispute?.label || '现场对质';
  let summaryLine = authoredStr(rawConfrontation.summaryLine);
  let guidanceLine = authoredStr(rawConfrontation.guidanceLine);

  if (hasExchange) {
    if (!authoredStr(rawConfrontation.statusTag)) {
      statusTag = canReturn ? '可送还' : hasAssetExchange ? '已交割' : '已同意';
    }
    if (!statusPill) {
      statusPill =
        exchange.statusText ||
        (hasAssetExchange
          ? canReturn
            ? '交割已完成 · 可送还'
            : '交割已完成 · 暂不可送还'
          : canReturn
          ? '本人已同意 · 可送还'
          : '本人已同意 · 暂不可送还');
    }
    if (!authoredStr(rawConfrontation.headline)) {
      headline = dispute?.label
        ? `${dispute.label} · ${hasAssetExchange ? '已交割' : '已同意'}`
        : offerTitle
        ? `${hasAssetExchange ? '已交割' : '已同意'}：${offerTitle}`
        : hasAssetExchange
        ? '已完成当面交割'
        : '已取得本人同意';
    }
    if (!summaryLine) {
      summaryLine = exchange.summary
        ? exchange.summary
        : exchange.steps.length
        ? `现场步骤：${exchange.steps.join(' → ')}`
        : hasAssetExchange
        ? `已当面完成交割${exchangeAmountText ? '（' + exchangeAmountText + '）' : ''}。`
        : '本人已当面同意。';
    }
    if (!guidanceLine) {
      if (canReturn) {
        const targetPart = returnTargetLabel ? `「${returnTargetLabel}」` : '现场当事人';
        const actionPart = returnActionLabel ? `「${returnActionLabel}」` : '手动送还';
        const costPart = returnActionCost === 0 ? '（零耗时）' : '';
        guidanceLine = `可送还：请点击${targetPart}执行${actionPart}${costPart}，由本人现场确认。`;
      } else if (returnGate?.disabledReason) {
        const posPart = returnPositionLabel ? `（需在${returnPositionLabel}）` : '';
        guidanceLine = `暂不可送还：${returnGate.disabledReason}${posPart}`;
      } else if (hasReturnGate) {
        const posPart = returnPositionLabel ? `「${returnPositionLabel}」` : '协商现场';
        guidanceLine = hasAssetExchange
          ? `当面交割已完成，请前往${posPart}向已同意的本人手动确认送还。`
          : `本人已当面同意，请前往${posPart}向本人手动确认送还。`;
      } else {
        guidanceLine = hasAssetExchange ? '本次当面交割已入档。' : '本次当面协商已入档。';
      }
    }
  } else if (exchangePending) {
    const isAgreed = phase === 'agreed';
    if (!authoredStr(rawConfrontation.statusTag)) {
      statusTag = isAgreed ? '已议定' : '协商中';
    }
    if (!statusPill) {
      statusPill =
        offer?.statusText || (hasAssetOffer ? '尚未交割 · 不可送还' : '仍在协商 · 暂不可送还');
    }
    if (!authoredStr(rawConfrontation.headline)) {
      headline = dispute?.label ? `争点：${dispute.label}` : isAgreed ? '已议定条件' : '当前条件';
    }
    if (!summaryLine) {
      const prefix = isAgreed ? '已议条件：' : '当前条件：';
      summaryLine = offer
        ? `${prefix}${offerTitle}${offer.detail ? ' — ' + offer.detail : ''}`
        : hasAssetOffer
        ? isAgreed
          ? '双方已达成意向，尚未当面交割。'
          : '已听取当前条件，尚未当面交割。'
        : isAgreed
        ? '双方已达成意向，尚待现场确认。'
        : '已听取当前诉求，尚待现场协商。';
    }
    if (!guidanceLine) {
      if (hasAssetOffer) {
        if (isAgreed) {
          guidanceLine = offerActionReady
            ? '仅达成协议，尚未当面交割，暂不可送还；完成现场交割后才可送还。'
            : '已保留议定条件与原争点，尚未当面交割；返回现场召集后即可交割。';
        } else {
          guidanceLine = offerActionReady
            ? '尚未当面交割，暂不可送还；可继续查证、续谈原争点，或按当前条件交割。'
            : '已保留当前条件与原争点，尚未当面交割；查证完毕后返回现场可续谈。';
        }
      } else {
        guidanceLine = offerActionReady
          ? '尚待当面协商并取得本人同意，暂不可送还；可继续查证或续谈原争点。'
          : '已保留当前诉求与原争点，暂不可送还；查证完毕后返回现场可续谈。';
      }
    }
  }

  return {
    version,
    phase,
    dispute,
    offer,
    exchange,
    returnGate,
    ...(passage ? {passage} : {}),
    isTerminal,
    hasOffer,
    hasExchange,
    hasAssetExchange,
    hasReturnGate,
    offerActionReady,
    canReturn,
    exchangePending,
    silverAndContractPending,
    replayExchangeLabel,
    visibleInScene,
    exchangeRevision: exchange?.revision ?? null,
    returnTargetLabel,
    returnPositionLabel,
    returnActionLabel,
    returnActionCost,
    statusTag,
    statusPill,
    headline,
    summaryLine,
    guidanceLine,
  };
}

/**
 * Resolve confirmation dialog copy strictly from error or explicit authored action/target copy,
 * falling back ONLY to stage-neutral mechanics copy (never fabricates story facts).
 */
export function resolveActionConfirmText(action, { target = null, evidence = [], error = null } = {}) {
  if (typeof error === 'string' && error.trim()) return error.trim();
  const authored =
    (typeof action?.confirmText === 'string' && action.confirmText.trim()) ||
    (typeof action?.detail === 'string' && action.detail.trim()) ||
    (typeof target?.description === 'string' && target.description.trim()) ||
    '';
  if (authored) return authored;

  const consumes = Array.isArray(action?.meta?.consumes) ? action.meta.consumes : [];
  const targetName = action?.meta?.target || target?.label || '现场';
  const evArgIds = Array.isArray(action?.v03Args?.evidenceIds) ? action.v03Args.evidenceIds : [];
  const evArgNames = evArgIds.length
    ? evArgIds.map(eid => (evidence ?? []).find(e => e.id === eid)?.title ?? eid)
    : [];

  if (action?.v03Type === 'use' || action?.v03Type === 'pairMatch') {
    return consumes.length
      ? '确认后使用该道具；取消不扣次数与时间。'
      : '确认后使用该道具（不消耗次数）；取消不消耗时间。';
  }
  if (action?.v03Type === 'discard') {
    return '确认后将移除该物件；取消保留原物，不消耗时间。';
  }
  if (evArgNames.length) {
    return `持已核验记录（${evArgNames.join('、')}）向「${targetName}」提交确认；取消不消耗时间。`;
  }
  return '确认后执行该行动；取消不消耗时间。';
}

/**
 * Adapt backend `v03View(state)` DTO into unified WebGL view model.
 */
export function adaptV03View(rawView, { saveNamespace = V03_EXPEDITION_WARY_KEY, noticeOverride = null } = {}) {
  const position = rawView?.position ?? null;
  const rawNodes = Array.isArray(rawView?.region?.nodes) ? rawView.region.nodes : [];
  const rawEdges = Array.isArray(rawView?.region?.edges) ? rawView.region.edges : [];
  const rawActions = Array.isArray(rawView?.actions) ? rawView.actions : [];
  const visitedSet = extractVisitedSet(rawView);
  const box = normalizeBox(rawView?.box);

  const rawEdgeById = new Map(rawEdges.map(e => [e.id, e]));
  const rawNodeById = new Map(rawNodes.map(n => [n.id, n]));

  // Normalize all actions strictly from backend `rawView.actions`.
  const normalizedActions = rawActions.map(a => {
    const disabled = a.enabled === false || a.disabled === true;
    const dText = reasonText(a.disabledReason);
    const requirement = a.disabledReason?.requirement;
    const dCode = reasonCode(a.disabledReason);
    const isTravel = a.type === 'travel';
    const matchedEdge = isTravel && a.map !== false
      ? rawEdgeById.get(a.target) ||
        (a.edgeId ? rawEdgeById.get(a.edgeId) : null) ||
        (a.args?.edgeId ? rawEdgeById.get(a.args.edgeId) : null) ||
        rawEdges.find(e => e.from === position && e.to === a.target) ||
        null
      : null;
    const destNode = matchedEdge ? rawNodeById.get(matchedEdge.to) : null;
    const explicitInstId = a.args?.instanceId ?? a.instanceId ?? null;
    const toolId = explicitInstId ?? a.itemId ?? a.toolId ?? a.args?.itemId ?? (a.type === 'discard' ? a.target ?? null : null);
    const toolObj =
      explicitInstId ? box.items.find(it => it.instanceId === explicitInstId) :
      (toolId ? box.items.find(it => it.instanceId === toolId || it.itemId === toolId || it.id === toolId) : null);
    const tools = Array.isArray(a.meta?.tools)
      ? a.meta.tools
      : toolObj && (a.type === 'use' || a.type === 'pairMatch')
      ? [toolObj.name]
      : [];
    const consumes = Array.isArray(a.meta?.consumes)
      ? a.meta.consumes
      : (a.type === 'use' || a.type === 'pairMatch') && toolObj?.consumableUses
      ? [
          {
            label: toolObj.name + (toolObj.useLabel || '使用次数'),
            amount: 1,
            unit:
              toolObj.usesLeft != null
                ? ` ${toolObj.useUnit || '次'}（当前剩 ${toolObj.usesLeft}${toolObj.maxUses != null ? '/' + toolObj.maxUses : ''}）`
                : '次',
          },
        ]
      : [];
    const pickupPreview = a.type === 'pickup' ? normalizePickupPreview(a, box) : null;
    const pairOptions = a.type === 'pairMatch' ? normalizePairOptions(a, rawView) : null;
    const targetLabel =
      a.meta?.target ||
      a.targetLabel ||
      (a.type === 'discard' && toolObj ? toolObj.name : null) ||
      (a.type === 'pickup' && pickupPreview?.incomingItem?.label ? pickupPreview.incomingItem.label : null) ||
      (isTravel && destNode ? destNode.label || destNode.name || destNode.id : null) ||
      null;
    const useTargets = a.type === 'use' ? normalizeUseTargets(a) : null;

    return {
      id: a.id,
      v03Type: a.type,
      fieldChoice: a.fieldChoice,
      ...(a.fieldReturn ? {fieldReturn:true} : {}),
      ...(a.fieldConfirmation ? {fieldConfirmation:true} : {}),
      discoveryHint: a.discoveryHint,
      requiresConfirmation: a.requiresConfirmation === true,
      entry: typeof a.entry === 'string' && a.entry ? a.entry : null,
      type: a.type,
      target: a.target ?? null,
      targetLabel,
      edgeId: matchedEdge?.id ?? (isTravel ? a.target ?? null : null),
      toNodeId: matchedEdge?.to ?? null,
      label: a.label ?? a.id,
      cost: Number.isFinite(Number(a.cost)) ? Number(a.cost) : 0,
      confirmText: typeof a.confirmText === 'string' && a.confirmText.trim() ? a.confirmText.trim() : null,
      detail: a.detail ?? a.description ?? (isTravel && destNode?.description ? destNode.description : ''),
      group: actionGroupFromV03(a),
      itemId: toolObj?.id ?? toolId,
      rawItemId: a.itemId ?? toolId,
      instanceId: explicitInstId ?? toolObj?.instanceId ?? null,
      toolName: toolObj?.name ?? a.toolName ?? null,
      toolUsesLeft: toolObj?.usesLeft ?? null,
      toolMaxUses: toolObj?.maxUses ?? null,
      useTargets,
      pickupPreview,
      pairOptions,
      disabled,
      enabled: !disabled,
      posture: disabled ? (dCode === 'alreadyDone' ? 'completed' : 'locked') : 'available',
      disabledReason: requirement ?? dText,
      ...(requirement ? {disabledGuidance:dText} : {}),
      disabledCode: dCode,
      v03Args: a.args ?? null,
      meta: {
        target: targetLabel,
        tools,
        consumes,
      },
    };
  });

  // Map travel actions by edgeId and by destination nodeId (ONLY for edges starting at `position`!).
  const travelByEdgeId = new Map();
  const travelActionsByDest = new Map();
  for (const act of normalizedActions) {
    if (act.v03Type !== 'travel') continue;
    const edge = act.edgeId ? rawEdgeById.get(act.edgeId) : null;
    if (edge) {
      travelByEdgeId.set(edge.id, act);
      if (edge.from === position) {
        if (!travelActionsByDest.has(edge.to)) travelActionsByDest.set(edge.to, []);
        travelActionsByDest.get(edge.to).push(act);
      }
    } else if (act.toNodeId) {
      if (!travelActionsByDest.has(act.toNodeId)) travelActionsByDest.set(act.toNodeId, []);
      travelActionsByDest.get(act.toNodeId).push(act);
    }
  }

  // Group directed edges into visual edges (pairing truly opposing A->B & B->A edges 1-to-1,
  // choosing the outgoing direction ONLY when `position` is an endpoint of that pair).
  const consumed = new Set();
  const visualEdges = [];
  for (let i = 0; i < rawEdges.length; i++) {
    if (consumed.has(i)) continue;
    const edge = rawEdges[i];
    let reverseIndex = -1;
    if (edge.from !== edge.to) {
      for (let j = i + 1; j < rawEdges.length; j++) {
        if (consumed.has(j)) continue;
        const candidate = rawEdges[j];
        if (candidate.from === edge.to && candidate.to === edge.from) {
          reverseIndex = j;
          break;
        }
      }
    }
    if (reverseIndex !== -1) {
      consumed.add(i);
      consumed.add(reverseIndex);
      const reverseEdge = rawEdges[reverseIndex];
      const outFromCurrent =
        edge.from === position
          ? edge
          : edge.to === position
          ? reverseEdge
          : null;
      const chosen = outFromCurrent ?? edge;
      const travelAct = outFromCurrent ? travelByEdgeId.get(outFromCurrent.id) ?? null : null;
      visualEdges.push({
        id: chosen.id,
        from: chosen.from,
        to: chosen.to,
        bidirectional: true,
        cost: travelAct ? travelAct.cost : chosen.cost,
        activeFromCurrent: !!travelAct && !travelAct.disabled,
        blockedFromCurrent: !!travelAct && travelAct.disabled,
        infoOnlyFromCurrent: !!outFromCurrent && !travelAct,
        traversed: visitedSet.has(chosen.from) && visitedSet.has(chosen.to),
      });
    } else {
      consumed.add(i);
      const travelAct = edge.from === position ? travelByEdgeId.get(edge.id) ?? null : null;
      visualEdges.push({
        id: edge.id,
        from: edge.from,
        to: edge.to,
        bidirectional: false,
        cost: travelAct ? travelAct.cost : edge.cost,
        activeFromCurrent: !!travelAct && !travelAct.disabled,
        blockedFromCurrent: !!travelAct && travelAct.disabled,
        infoOnlyFromCurrent: edge.from === position && !travelAct,
        traversed: visitedSet.has(edge.from) && visitedSet.has(edge.to),
      });
    }
  }

  // Build normalized region graph nodes strictly from revealed `rawView.region.nodes`.
  const graphNodes = rawNodes.map(n => {
    const isCurrent = n.id === position;
    const visited = visitedSet.has(n.id);
    const { u, v } = extractNodeCoords(n);
    const shortName = String(n.shortLabel ?? n.shortName ?? n.label ?? n.name ?? n.id);
    const label = String(n.label ?? n.name ?? n.id);
    const travelActions = travelActionsByDest.get(n.id) ?? [];
    const enabledTravel = travelActions.find(a => !a.disabled) ?? null;
    const disabledTravel = !enabledTravel ? travelActions.find(a => a.disabled) ?? null : null;
    const hasOutgoingMapEdge = rawEdges.some(e => e.from === position && e.to === n.id);

    let displayState = visited ? 'visited-far' : 'unvisited-far';
    if (isCurrent) displayState = 'current';
    else if (enabledTravel) displayState = visited ? 'visited-adjacent' : 'unvisited-adjacent';
    else if (disabledTravel) displayState = 'blocked';

    return {
      id: n.id,
      code: n.code ?? n.id,
      shortName,
      label,
      description: String(n.description ?? ''),
      u,
      v,
      terminal: !!n.terminal,
      isCurrent,
      visited,
      canTravel: !!enabledTravel,
      blockedTravel: !!disabledTravel,
      hasOutgoingMapEdge,
      travelActions,
      actionId: enabledTravel?.id ?? disabledTravel?.id ?? null,
      travelCost: enabledTravel?.cost ?? disabledTravel?.cost ?? null,
      disabledReason: disabledTravel?.disabledReason ?? null,
      disabledCode: disabledTravel?.disabledCode ?? null,
      displayState,
    };
  });

  const currentRawNode = rawNodeById.get(position) ?? rawNodes[0] ?? null;
  const currentGraphNode = graphNodes.find(n => n.id === position) ?? graphNodes[0] ?? null;
  const authoredHotspots = extractHotspots(rawView, currentRawNode);

  const elapsed = Number.isFinite(Number(rawView?.elapsed)) ? Number(rawView.elapsed) : 0;
  const timeLimit =
    rawView?.timeLimit != null && Number.isFinite(Number(rawView.timeLimit))
      ? Number(rawView.timeLimit)
      : null;
  const parTime =
    rawView?.parTime != null && Number.isFinite(Number(rawView.parTime))
      ? Number(rawView.parTime)
      : null;
  const remaining = timeLimit != null ? Math.max(0, timeLimit - elapsed) : null;
  const phase = rawView?.report ? 'complete' : rawView?.phase ?? 'explore';

  const { evidence, summary: v03EvidenceSummary } = normalizeEvidenceList(rawView?.evidence);
  const normalizedReports = normalizeClosedReports(rawView?.reports, rawView?.publicReportTitles);
  const lastTransition = normalizeTransitionManifest(rawView?.lastTransition, box, null);
  const caseIndex = Number.isSafeInteger(rawView?.caseIndex) ? rawView.caseIndex : 0;
  const totalCaseCount =
    Number.isSafeInteger(rawView?.totalCaseCount) && rawView.totalCaseCount > 0
      ? rawView.totalCaseCount
      : null;
  const supplyPoints =
    rawView?.supplyPoints != null && Number.isFinite(Number(rawView.supplyPoints))
      ? Number(rawView.supplyPoints)
      : null;
  const scoreTotal =
    rawView?.scoreTotal != null && Number.isFinite(Number(rawView.scoreTotal))
      ? Number(rawView.scoreTotal)
      : null;
  const runNumber = Number.isSafeInteger(rawView?.runNumber) ? rawView.runNumber : null;
  const nextCaseTitle =
    typeof rawView?.nextCaseTitle === 'string' && rawView.nextCaseTitle.trim()
      ? rawView.nextCaseTitle.trim()
      : null;
  const truth = normalizeTruthView(rawView?.truth);
  const campaignStatus =
    typeof rawView?.campaignStatus === 'string' && rawView.campaignStatus
      ? rawView.campaignStatus
      : phase === 'failed'
      ? 'failed'
      : phase === 'complete'
      ? normalizedActions.some(a => a.v03Type === 'transition')
        ? 'awaitingTransition'
        : 'finished'
      : 'active';

  const rawIdentity = rawView?.identity;
  const identityConfirmed =
    typeof rawIdentity === 'boolean'
      ? rawIdentity
      : typeof rawIdentity === 'string'
      ? true
      : !!rawIdentity?.confirmed;
  const verifiedSources = Array.isArray(rawIdentity?.verifiedSources)
    ? rawIdentity.verifiedSources
    : [];
  const identityCandidates = Array.isArray(rawIdentity?.candidates)
    ? rawIdentity.candidates
        .filter(c => c && typeof c === 'object' && typeof c.id === 'string' && c.id)
        .map(c => ({
          id: c.id,
          label: String(c.label ?? c.name ?? c.id),
          detail: String(c.detail ?? ''),
        }))
    : [];
  const identityMinSources = Number.isSafeInteger(rawIdentity?.minSources)
    ? rawIdentity.minSources
    : null;
  const identityIncorrectCost = Number.isSafeInteger(rawIdentity?.incorrectCost)
    ? rawIdentity.incorrectCost
    : null;

  const title = rawView?.publicTitle || rawView?.title || rawView?.caseTitle || rawView?.caseId || 'v0.3 试玩';
  const areaDescription = currentRawNode?.description || rawView?.description || '';
  const notice = noticeOverride ?? rawView?.notice ?? areaDescription;
  const headerLabel =
    totalCaseCount != null
      ? `第 ${caseIndex + 1}/${totalCaseCount}  ·  ${title}`
      : title;

  return {
    isV03: true,
    rawV03: rawView,
    contractVersion: rawView?.contractVersion ?? '0.3',
    revision: rawView?.revision ?? 0,
    caseId: rawView?.caseId ?? null,
    profile: rawView?.profile ?? null,
    campaignVersion: Number.isSafeInteger(rawView?.campaignVersion) ? rawView.campaignVersion : null,
    campaignId: typeof rawView?.campaignId === 'string' && rawView.campaignId ? rawView.campaignId : null,
    campaignProfile: typeof rawView?.campaignProfile === 'string' && rawView.campaignProfile ? rawView.campaignProfile : null,
    campaignTitle: typeof rawView?.campaignTitle === 'string' && rawView.campaignTitle ? rawView.campaignTitle : null,
    phase,
    caseIndex,
    totalCaseCount,
    runNumber,
    nextCaseTitle,
    campaignStatus,
    supplyPoints,
    scoreTotal,
    truth,
    lastTransition,
    title,
    headerLabel,
    area: {
      id: currentRawNode?.id ?? position ?? 'unknown',
      name: currentRawNode?.label ?? currentRawNode?.name ?? position ?? '未知地点',
      shortName: currentGraphNode?.shortName ?? position ?? '',
      description: areaDescription,
      image: currentRawNode?.image ?? rawView?.image ?? null,
    },
    areas: graphNodes.map(n => ({ id: n.id, name: n.shortName, current: n.isCurrent })),
    regionGraph: {
      graphId: rawView?.region?.id ?? 'v03-region',
      nodes: graphNodes,
      edges: visualEdges,
    },
    position,
    elapsed,
    parTime,
    timeLimit,
    time: remaining ?? elapsed,
    moment: rawView?.moment ?? (parTime != null && elapsed >= parTime ? '临近基准' : '调查中'),
    health: rawView?.health ?? 6,
    healthLabel: rawView?.healthLabel ?? (identityConfirmed ? '身份已认' : '调查中'),
    wallet: rawView?.wallet ?? null,
    award: rawView?.award ?? null,
    paid: rawView?.paid ?? null,
    notice,
    authoredHotspots,
    actions: normalizedActions,
    items: box.items,
    v03Box: box,
    evidence,
    v03EvidenceSummary,
    suspects: Array.isArray(rawView?.suspects) ? rawView.suspects : [],
    identity: identityConfirmed ? rawIdentity?.suspectId ?? true : null,
    v03Identity: {
      confirmed: identityConfirmed,
      verifiedSources,
      verifiedSourceLabels:verifiedSources.map(id => evidence.find(e => e.source === id)?.sourceLabel ?? id),
      suspectId: rawIdentity?.suspectId ?? null,
      candidates: identityCandidates,
      minSources: identityMinSources,
      incorrectCost: identityIncorrectCost,
    },
    confrontation: normalizeConfrontation(rawView?.confrontation, {
      actions: normalizedActions,
      hotspots: authoredHotspots,
      regionNodes: graphNodes,
      viewPhase: phase,
    }),
    settlement:
      phase === 'complete' || phase === 'failed' || rawView?.report
        ? buildSettlementModel(rawView, saveNamespace, {
            box,
            normalizedActions,
            normalizedReports,
            lastTransition,
            campaignStatus,
            caseIndex,
            totalCaseCount,
            supplyPoints,
            scoreTotal,
            truth,
            runNumber,
          })
        : null,
    reports: normalizedReports,
    currentReport: rawView?.report ?? null,
    budget: rawView?.budget ?? 0,
    guard: rawView?.guard ?? null,
  };
}
