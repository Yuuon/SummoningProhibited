// Pure UI state controller, save-slot persistence wrapper, and atomic dispatch adapter.
// Preserves exact engine save keys (saveKeyForProfile) without mutating game.mjs/reform.mjs/case-data.mjs.

import { createRun, loadSave, dispatch, view, knownProfile, saveKeyForProfile, STORAGE_KEY } from './game.mjs';

export const SHARED_SETTINGS_KEY = STORAGE_KEY + ':settings';
export const LEGACY_EXPERIMENTAL_SETTINGS_KEY = 'summoning-pixel-settings-v02';
export const SETTINGS_KEY = SHARED_SETTINGS_KEY;
export const WALLET_BACKUP_PREFIX = 'summoning-pixel-wallet-v02:';

const PROFILES = ['justice', 'wary', 'legacy'];

const profileArg = p => (knownProfile(p) ? p : undefined);
const storageKey = p => saveKeyForProfile(profileArg(p));
export const homeMarkerKey = p => storageKey(p) + ':home';
const walletKey = p => WALLET_BACKUP_PREFIX + (knownProfile(p) ? p : 'legacy');

export function parseReformQuery(search) {
  if (!search || typeof search !== 'string') return null;
  try {
    const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
    const val = params.get('reform');
    return knownProfile(val) ? val : null;
  } catch {
    return null;
  }
}

export function buildSyncedUrl(currentUrl, profile) {
  const url = new URL(currentUrl || '/', 'http://localhost/');
  if (knownProfile(profile)) {
    url.searchParams.set('reform', profile);
  } else {
    url.searchParams.delete('reform');
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

export function readSettings(storage, defaultReduceMotion = false) {
  // 1. Prioritize shared prior key: summoning-prototype-v01:settings (field reducedMotion)
  try {
    const rawShared = storage?.getItem(SHARED_SETTINGS_KEY);
    if (rawShared) {
      const parsed = JSON.parse(rawShared);
      if (parsed && typeof parsed === 'object') {
        if (typeof parsed.reducedMotion === 'boolean') return { reduceMotion: parsed.reducedMotion };
        if (typeof parsed.reduceMotion === 'boolean') return { reduceMotion: parsed.reduceMotion };
      }
    }
  } catch {}
  // 2. Fallback & migrate experimental key if present
  try {
    const rawExp = storage?.getItem(LEGACY_EXPERIMENTAL_SETTINGS_KEY);
    if (rawExp) {
      const parsed = JSON.parse(rawExp);
      const val = Boolean(parsed?.reducedMotion ?? parsed?.reduceMotion);
      writeSettings(storage, { reduceMotion: val });
      try { storage?.removeItem(LEGACY_EXPERIMENTAL_SETTINGS_KEY); } catch {}
      return { reduceMotion: val };
    }
  } catch {}
  return { reduceMotion: !!defaultReduceMotion };
}

export function writeSettings(storage, settings) {
  try {
    let base = {};
    const existing = storage?.getItem(SHARED_SETTINGS_KEY);
    if (existing) {
      const parsed = JSON.parse(existing);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) base = parsed;
    }
    const reducedMotion = Boolean(settings.reducedMotion ?? settings.reduceMotion);
    const next = { ...base, reducedMotion };
    delete next.reduceMotion;
    storage?.setItem(SHARED_SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function readProfileWallet(storage, profile) {
  let w = 0;
  try {
    const backup = Number(storage?.getItem(walletKey(profile)));
    if (Number.isSafeInteger(backup) && backup >= 0) w = Math.max(w, backup);
  } catch {}
  try {
    const saved = loadSave(storage?.getItem(storageKey(profile)));
    if (saved && Number.isSafeInteger(saved.wallet)) w = Math.max(w, saved.wallet);
  } catch {}
  return w;
}

function persistProfileWallet(storage, profile, wallet) {
  if (!Number.isSafeInteger(wallet) || wallet < 0) return;
  try {
    const current = readProfileWallet(storage, profile);
    storage?.setItem(walletKey(profile), String(Math.max(current, wallet)));
  } catch {}
}

export function readSaveSummary(storage, profile) {
  const wallet = readProfileWallet(storage, profile);
  let state = null;
  try {
    state = loadSave(storage?.getItem(storageKey(profile)));
  } catch {
    state = null;
  }
  if (!state) return { exists: false, canContinue: false, wallet, title: null, phase: null, seed: 0 };
  const v = view(state);
  const canContinue = state.phase !== 'complete' && state.phase !== 'failed';
  return {
    exists: true,
    canContinue,
    wallet: Math.max(wallet, state.wallet),
    title: v.title,
    areaName: v.area.name,
    time: v.time,
    phase: state.phase,
    seed: state.seed,
  };
}

export function readAllSaveSummaries(storage) {
  return Object.fromEntries(PROFILES.map(p => [p, readSaveSummary(storage, p)]));
}

export function createController({ storage = null, defaultReduceMotion = false, search = '', onProfileSelect = null } = {}) {
  const settings = readSettings(storage, defaultReduceMotion);

  const state = {
    screen: 'title',       // 'title' | 'play'
    profile: 'justice',    // 'justice' | 'wary' | 'legacy'
    gameState: null,
    modal: 'none',         // 'none' | 'hotspot' | 'dossier' | 'umbrella' | 'menu' | 'settings' | 'abandon'
    prevModal: 'none',
    activeHotspotId: null,
    pendingActionId: null,
    pendingTitle: null,
    pendingDesc: null,
    resupplyConfirmId: null,
    selectedItemId: null,
    dossierSuspectId: null,
    dossierEvidenceId: null,
    hudHidden: false,
    reduceMotion: settings.reduceMotion,
    toast: '',
    saveError: false,
    saveSummaries: readAllSaveSummaries(storage),
    focusIndex: 0,
  };

  function refreshSummaries() {
    state.saveSummaries = readAllSaveSummaries(storage);
  }

  function hasHomeMarker(profile) {
    try {
      return Boolean(storage?.getItem(homeMarkerKey(profile)));
    } catch {
      return false;
    }
  }

  function setHomeMarker(profile) {
    if (!storage) return true;
    try {
      storage.setItem(homeMarkerKey(profile), '1');
      return true;
    } catch {
      return false;
    }
  }

  function clearHomeMarker(profile) {
    if (!storage) return true;
    try {
      storage.removeItem(homeMarkerKey(profile));
      return true;
    } catch {
      return false;
    }
  }

  function saveGame() {
    if (!state.gameState) return { ok: true };
    if (!storage) return { ok: true };
    try {
      storage.setItem(storageKey(state.profile), JSON.stringify(state.gameState));
    } catch (error) {
      state.saveError = true;
      state.toast = '存档写入失败（浏览器存储受限或空间已满），当前内存进度已完整保留。';
      return { ok: false, error };
    }
    try {
      persistProfileWallet(storage, state.profile, state.gameState.wallet);
    } catch {}
    state.saveError = false;
    refreshSummaries();
    return { ok: true };
  }

  function clearModal() {
    state.modal = 'none';
    state.prevModal = 'none';
    state.activeHotspotId = null;
    state.pendingActionId = null;
    state.pendingTitle = null;
    state.pendingDesc = null;
    state.resupplyConfirmId = null;
  }

  function getView() {
    return state.gameState ? view(state.gameState) : null;
  }

  function startNewRun(profile, seed = 0, { syncUrl = true } = {}) {
    const p = PROFILES.includes(profile) ? profile : 'legacy';
    const wallet = readProfileWallet(storage, p);
    clearHomeMarker(p);
    state.profile = p;
    state.gameState = createRun(seed, wallet, profileArg(p));
    state.screen = 'play';
    state.selectedItemId = null;
    state.dossierSuspectId = null;
    state.dossierEvidenceId = null;
    state.hudHidden = false;
    state.toast = '';
    state.saveError = false;
    clearModal();
    if (syncUrl) onProfileSelect?.(p);
    saveGame();
    return getView();
  }

  function continueRun(profile, { allowTerminal = false, syncUrl = true } = {}) {
    const p = PROFILES.includes(profile) ? profile : 'legacy';
    let loaded = null;
    try {
      loaded = loadSave(storage?.getItem(storageKey(p)));
    } catch {
      loaded = null;
    }
    if (!loaded || (!allowTerminal && (loaded.phase === 'complete' || loaded.phase === 'failed'))) {
      return startNewRun(p, 0, { syncUrl });
    }
    clearHomeMarker(p);
    state.profile = p;
    state.gameState = loaded;
    state.screen = 'play';
    state.selectedItemId = null;
    state.dossierSuspectId = null;
    state.dossierEvidenceId = null;
    state.hudHidden = false;
    state.toast = '';
    state.saveError = false;
    clearModal();
    if (syncUrl) onProfileSelect?.(p);
    refreshSummaries();
    return getView();
  }

  // Honor original known ?reform=justice / ?reform=wary query as direct launch/restore path
  // without erasing any saved game or any :home pause marker.
  // Plain / reloads an un-paused legacy active slot if present; otherwise shows new Title choices.
  const queryProfile = parseReformQuery(search);
  if (queryProfile) {
    state.profile = queryProfile;
    if (!hasHomeMarker(queryProfile)) {
      let existing = null;
      try {
        existing = loadSave(storage?.getItem(storageKey(queryProfile)));
      } catch {
        existing = null;
      }
      if (existing) {
        state.gameState = existing;
        state.screen = 'play';
      } else {
        startNewRun(queryProfile, 0, { syncUrl: false });
      }
    }
  } else if (!hasHomeMarker('legacy')) {
    let existingLegacy = null;
    try {
      existingLegacy = loadSave(storage?.getItem(storageKey('legacy')));
    } catch {
      existingLegacy = null;
    }
    if (existingLegacy && existingLegacy.phase !== 'complete' && existingLegacy.phase !== 'failed') {
      state.profile = 'legacy';
      state.gameState = existingLegacy;
      state.screen = 'play';
    }
  }

  function toggleHudHidden() {
    if (state.screen !== 'play') return false;
    if (state.modal !== 'none') return false;
    const v = getView();
    if (v && v.phase !== 'explore') return false;
    state.hudHidden = !state.hudHidden;
    return state.hudHidden;
  }

  function toggleMenu() {
    if (state.screen === 'title') {
      if (state.modal === 'settings') state.modal = 'none';
      return;
    }
    if (state.modal === 'menu') {
      clearModal();
    } else {
      state.hudHidden = false;
      state.modal = 'menu';
      state.prevModal = 'none';
    }
  }

  function toggleReduceMotion() {
    state.reduceMotion = !state.reduceMotion;
    writeSettings(storage, { reduceMotion: state.reduceMotion });
    return state.reduceMotion;
  }

  function openHotspot(hs) {
    if (!hs || !hs.clickable || !state.gameState) return;
    // If an item is currently selected in the briefcase:
    if (state.selectedItemId) {
      if (hs.matchingItemAction) {
        state.modal = 'hotspot';
        state.activeHotspotId = hs.id;
        state.pendingActionId = hs.matchingItemAction.id;
        state.pendingTitle = `${hs.label} · 使用道具`;
        state.pendingDesc = hs.matchingItemAction.disabled
          ? '当前条件尚未满足或已完成此项操作。'
          : `确认对「${hs.label}」执行：${hs.matchingItemAction.label}？`;
        return;
      }
      // Safe feedback without consuming time if item does not apply to target
      const itemName = getView()?.items.find(i => i.id === state.selectedItemId)?.name ?? '道具';
      state.toast = `「${itemName}」无法直接作用于「${hs.label}」。可再次点击道具取消选中。`;
      return;
    }

    state.modal = 'hotspot';
    state.activeHotspotId = hs.id;
    state.pendingActionId = null;
    state.pendingTitle = hs.label;
    state.pendingDesc = hs.description;
  }

  function openQuickAction(actionId, title, desc) {
    if (!state.gameState) return;
    const v = getView();
    const act = v?.actions.find(a => a.id === actionId);
    if (!act) return;
    state.modal = 'hotspot';
    state.activeHotspotId = '__quick__';
    state.pendingActionId = act.id;
    state.pendingTitle = title ?? act.label;
    state.pendingDesc = desc ?? act.detail;
  }

  function dispatchAction(actionId) {
    if (!state.gameState || !actionId) return false;
    const prev = state.gameState;
    const next = dispatch(prev, { type: 'act', id: actionId });
    if (next === prev) {
      state.toast = '该行动当前无法执行。';
      return false;
    }
    state.gameState = next;
    state.selectedItemId = null;
    state.toast = '';
    clearModal();
    saveGame();
    return true;
  }

  function submitIdentity() {
    if (!state.gameState || !state.dossierSuspectId || !state.dossierEvidenceId) return false;
    const prev = state.gameState;
    const next = dispatch(prev, {
      type: 'identify',
      suspectId: state.dossierSuspectId,
      evidenceId: state.dossierEvidenceId,
    });
    state.gameState = next;
    const saved = saveGame();
    if (next.identity) {
      state.dossierSuspectId = null;
      state.dossierEvidenceId = null;
      if (saved.ok) state.toast = '身份已确认！请返回主区域选择收尾方式。';
    } else if (saved.ok) {
      state.toast = next.notice;
    }
    if (next.phase === 'failed') clearModal();
    return next !== prev;
  }

  function abandonRun() {
    if (state.gameState) {
      persistProfileWallet(storage, state.profile, state.gameState.wallet);
    }
    if (storage) {
      try {
        storage.removeItem(storageKey(state.profile));
        storage.removeItem(homeMarkerKey(state.profile));
      } catch {
        state.saveError = true;
        state.toast = '清除本地存档失败（存储受限），未离开当前调查，内存进度已保留。';
        return;
      }
    }
    state.gameState = null;
    state.screen = 'title';
    state.selectedItemId = null;
    state.hudHidden = false;
    state.saveError = false;
    state.toast = '已放弃本轮出征，已结算局外货币已保留。';
    clearModal();
    refreshSummaries();
  }

  function handleHit(hit) {
    if (!hit) {
      if (state.selectedItemId && state.modal === 'none') {
        state.selectedItemId = null;
        state.toast = '已取消道具选中。';
      }
      return;
    }

    if (hit.type === 'backdrop') {
      if (hit.id === 'modal:close') {
        if (state.modal === 'settings' && state.prevModal === 'menu') {
          state.modal = 'menu';
          state.prevModal = 'none';
        } else if (state.modal === 'abandon') {
          state.modal = 'menu';
        } else {
          clearModal();
        }
      }
      return;
    }

    if (hit.type === 'evidence') {
      state.dossierEvidenceId = state.dossierEvidenceId === hit.id ? null : hit.id;
      return;
    }

    if (hit.type === 'hud') {
      if (hit.id === 'hud:menu') return toggleMenu();
      if (hit.id === 'hud:dossier') {
        state.modal = 'dossier';
        state.selectedItemId = null;
        return;
      }
      if (hit.id === 'hud:umbrella') {
        state.modal = 'umbrella';
        state.selectedItemId = null;
        return;
      }
      if (hit.id === 'hud:wait') {
        openQuickAction('wait', '原地等候', '原地观察周围动静，推进 1 单位行动时间。');
        return;
      }
      return;
    }

    if (hit.type === 'minimap') {
      if (hit.current) {
        state.toast = '你当前正位于此区域。';
        return;
      }
      const goId = `go-${hit.id}`;
      const v = getView();
      const act = v?.actions.find(a => a.id === goId);
      if (act) openQuickAction(act.id, act.label, act.detail);
      else state.toast = '无法直接从此地前往该区域，请先回到中转点。';
      return;
    }

    if (hit.type === 'item') {
      if (state.selectedItemId === hit.id) {
        state.selectedItemId = null;
        state.toast = `已收起「${hit.meta?.name ?? hit.id}」。`;
      } else {
        state.selectedItemId = hit.id;
        state.toast = `已选中「${hit.meta?.name ?? hit.id}」：点击场景中的目标使用，或再次点击取消。`;
      }
      return;
    }

    if (hit.type === 'hotspot') {
      openHotspot(hit.meta);
      return;
    }

    if (hit.type === 'button') {
      if (hit.disabled) return;
      const id = hit.id;

      if (id === 'modal:close') {
        clearModal();
        return;
      }
      if (id === 'modal:back') {
        if (state.prevModal === 'menu' || state.modal === 'abandon') {
          state.modal = 'menu';
          state.prevModal = 'none';
        } else {
          clearModal();
        }
        return;
      }
      if (id === 'menu:resume') {
        clearModal();
        return;
      }
      if (id === 'menu:save-title') {
        const saved = saveGame();
        if (!saved.ok) {
          state.saveError = true;
          state.toast = '存档失败（存储空间不足或受限），未离开当前调查，内存进度已保留。';
          return;
        }
        if (!setHomeMarker(state.profile)) {
          state.saveError = true;
          state.toast = '写入返回标记失败（存储空间不足或受限），未离开当前调查，内存进度已保留。';
          return;
        }
        state.saveError = false;
        state.screen = 'title';
        state.hudHidden = false;
        clearModal();
        refreshSummaries();
        return;
      }
      if (id === 'menu:settings') {
        state.prevModal = state.modal;
        state.modal = 'settings';
        return;
      }
      if (id === 'settings:toggle-motion') {
        toggleReduceMotion();
        return;
      }
      if (id === 'menu:abandon-ask') {
        state.modal = 'abandon';
        return;
      }
      if (id === 'abandon:confirm') {
        abandonRun();
        return;
      }
      if (id.startsWith('title:continue:')) {
        continueRun(id.slice('title:continue:'.length));
        return;
      }
      if (id.startsWith('title:new:')) {
        const [, , profile, seedStr] = id.split(':');
        startNewRun(profile, Number(seedStr) || 0);
        return;
      }
      if (id.startsWith('act:')) {
        dispatchAction(id.slice(4));
        return;
      }
      if (id.startsWith('dossier:suspect:')) {
        const sp = id.slice('dossier:suspect:'.length);
        state.dossierSuspectId = state.dossierSuspectId === sp ? null : sp;
        return;
      }
      if (id === 'dossier:submit') {
        submitIdentity();
        return;
      }
      if (id.startsWith('resupply:pick:')) {
        state.resupplyConfirmId = id.slice('resupply:pick:'.length);
        return;
      }
      if (id === 'resupply:cancel') {
        state.resupplyConfirmId = null;
        return;
      }
      if (id.startsWith('resupply:commit:')) {
        dispatchAction(id.slice('resupply:commit:'.length));
        return;
      }
      if (id === 'ending:restart') {
        startNewRun(state.profile, state.gameState?.seed ?? 0);
        return;
      }
      if (id === 'ending:title') {
        const saved = saveGame();
        if (!saved.ok) {
          state.saveError = true;
          state.toast = '保存结算记录失败（存储空间不足或受限），暂留在结算页。';
          return;
        }
        if (!setHomeMarker(state.profile)) {
          state.saveError = true;
          state.toast = '写入返回标记失败（存储空间不足或受限），暂留在结算页。';
          return;
        }
        state.saveError = false;
        state.screen = 'title';
        state.hudHidden = false;
        clearModal();
        refreshSummaries();
        return;
      }
    }
  }

  function handleKey(key) {
    const k = String(key ?? '').toLowerCase();
    if (k === 'h') {
      toggleHudHidden();
      return true;
    }
    if (k === 'm') {
      toggleMenu();
      return true;
    }
    if (k === 'escape') {
      if (state.resupplyConfirmId) {
        state.resupplyConfirmId = null;
        return true;
      }
      if (state.modal === 'settings' && state.prevModal === 'menu') {
        state.modal = 'menu';
        state.prevModal = 'none';
        return true;
      }
      if (state.modal === 'abandon') {
        state.modal = 'menu';
        return true;
      }
      if (state.modal !== 'none') {
        clearModal();
        return true;
      }
      if (state.selectedItemId) {
        state.selectedItemId = null;
        state.toast = '已取消道具选中。';
        return true;
      }
      return false;
    }
    if (state.screen === 'play' && state.modal === 'none' && getView()?.phase === 'explore') {
      if (k === 'd') {
        state.hudHidden = false;
        state.modal = 'dossier';
        state.selectedItemId = null;
        return true;
      }
      if (k === '1' || k === '2' || k === '3') {
        const items = getView()?.items ?? [];
        const target = items[Number(k) - 1];
        if (target) {
          handleHit({ type: 'item', id: target.id, meta: target });
          return true;
        }
      }
    }
    return false;
  }

  return {
    state,
    getView,
    startNewRun,
    continueRun,
    toggleHudHidden,
    toggleMenu,
    toggleReduceMotion,
    openHotspot,
    openQuickAction,
    dispatchAction,
    submitIdentity,
    abandonRun,
    handleHit,
    handleKey,
    refreshSummaries,
  };
}
