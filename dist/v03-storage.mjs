/**
 * Cross-tab atomic persistence coordinator for v0.3 expedition slots.
 *
 * Design invariants:
 * - Coordinates every v0.3 same-slot mutation (`SAVE_KEY` + `HOME_KEY`) under an exclusive
 *   per-`SAVE_KEY` Web Lock (`navigator.locks.request`), serialized with an in-tab FIFO queue.
 * - Never fakes a cross-tab lock with an in-tab queue when Web Locks is missing or rejects;
 *   refuses all state mutations with no writes and supports read-only inspection of verified saves.
 * - Verifies persisted snapshot (`diskRaw === expectedRawSave`), home marker (`diskHome === expectedHomeMode`),
 *   and optional preview source (`sourceRawSave`, `sourceRevision`, `sourceCaseIndex`, `sourceCampaignStatus`)
 *   inside the lock before any mutation.
 * - Persists candidate state to storage BEFORE returning success so callers never mutate
 *   in-memory state, route, revision, elapsed time, or supplyPoints on `QuotaExceededError`,
 *   lock failure, or unavailable storage.
 * - Conservatively refuses when persistence or Web Locks is unavailable; never pretends to continue or save.
 * - Never reads or writes legacy v0.1/v0.2 keys.
 */

import { createV03RunForProfile, isV03AwaitingFirstTransitionRawView } from './v03-adapter.mjs';

const inTabSlotQueues = new Map();

export const V03_LOCK_UNAVAILABLE_CODE = 'V03_LOCK_UNAVAILABLE';

export function isQuotaExceededError(err) {
  if (!err) return false;
  const name = String(err.name ?? '');
  const message = String(err.message ?? '');
  return (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    err.code === 22 ||
    err.code === 1014 ||
    /quota/i.test(message)
  );
}

export function isV03LockUnavailableError(err) {
  return !!err && err.code === V03_LOCK_UNAVAILABLE_CODE;
}

export function formatV03StorageError(err, fallback = '本地存档存储不可用，已保守拒绝此次操作，当前进度未改动。') {
  if (isQuotaExceededError(err)) {
    return '本地存储空间不足（QuotaExceededError），未能写入存档，当前进度、时钟与补给点未改动。清理空间后可重试。';
  }
  return fallback;
}

export function formatV03LockUnavailableError(
  err,
  fallback = '当前浏览器不支持或已禁用跨标签页存档锁（Web Locks），v0.3 存档处于只读保护状态，未写入任何更改。'
) {
  const cause = err?.cause ?? err;
  const name = String(cause?.name ?? '');
  if (name === 'SecurityError' || name === 'NotSupportedError') {
    return `当前环境无法启用跨标签页存档锁（Web Locks：${name}），v0.3 存档处于只读保护状态，未写入任何更改。`;
  }
  return fallback;
}

function createV03LockUnavailableError(cause = null) {
  const err = new Error(formatV03LockUnavailableError(cause));
  err.name = 'V03LockUnavailableError';
  err.code = V03_LOCK_UNAVAILABLE_CODE;
  if (cause) err.cause = cause;
  return err;
}

function getLockManager(customLocks) {
  if (customLocks !== undefined) {
    return customLocks && typeof customLocks.request === 'function' ? customLocks : null;
  }
  try {
    if (typeof navigator !== 'undefined' && navigator?.locks && typeof navigator.locks.request === 'function') {
      return navigator.locks;
    }
  } catch {
    return null;
  }
  return null;
}

function getDefaultStorage(customStorage) {
  if (customStorage !== undefined) return customStorage;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/**
 * Run `fn` exclusively for `saveKey` under cross-tab Web Locks (`navigator.locks.request`),
 * serialized with an in-tab FIFO promise queue.
 * Rejects with `V03_LOCK_UNAVAILABLE` without running `fn` if Web Locks is unavailable or rejects.
 */
export function withV03SlotLock(saveKey, fn, { locks } = {}) {
  if (!saveKey) {
    return Promise.reject(createV03LockUnavailableError(new Error('Missing saveKey')));
  }
  const prev = inTabSlotQueues.get(saveKey) ?? Promise.resolve();
  const run = async () => {
    const lockManager = getLockManager(locks);
    if (!lockManager) {
      throw createV03LockUnavailableError();
    }
    let callbackInvoked = false;
    let callbackFailed = false;
    let result;
    try {
      result = await lockManager.request(`v03-slot:${saveKey}`, { mode: 'exclusive' }, async () => {
        callbackInvoked = true;
        try {
          return await fn();
        } catch (innerErr) {
          callbackFailed = true;
          throw innerErr;
        }
      });
    } catch (err) {
      if (callbackFailed) throw err;
      throw createV03LockUnavailableError(err);
    }
    if (!callbackInvoked) {
      throw createV03LockUnavailableError(new Error('Web Locks request resolved without invoking callback'));
    }
    return result;
  };
  const next = prev.then(run, run);
  const tail = next.then(
    () => {
      if (inTabSlotQueues.get(saveKey) === tail) inTabSlotQueues.delete(saveKey);
    },
    () => {
      if (inTabSlotQueues.get(saveKey) === tail) inTabSlotQueues.delete(saveKey);
    }
  );
  inTabSlotQueues.set(saveKey, tail);
  return next;
}

function readSlotSnapshot(storage, saveKey, homeKey) {
  if (!storage || typeof storage.getItem !== 'function') {
    return {
      ok: false,
      error: '本地存档存储不可用，已保守拒绝此次操作，当前进度未改动。',
      rawError: new Error('Storage unavailable'),
    };
  }
  try {
    const rawSave = storage.getItem(saveKey);
    const homeMode = homeKey ? storage.getItem(homeKey) : null;
    return { ok: true, rawSave, homeMode };
  } catch (err) {
    return {
      ok: false,
      error: formatV03StorageError(err, '无法读取本地存档，已保守拒绝此次操作，当前进度未改动。'),
      rawError: err,
    };
  }
}

function writeSlotSnapshot(storage, saveKey, homeKey, { rawSave, homeMode, prevRawSave, prevHomeMode }) {
  if (!storage || typeof storage.setItem !== 'function' || typeof storage.removeItem !== 'function') {
    return {
      ok: false,
      rolledBack: true,
      partialWrite: false,
      error: '本地存档存储不可用，已保守拒绝此次操作，当前进度未改动。',
      rawError: new Error('Storage unavailable'),
    };
  }
  const writesSave = rawSave !== undefined;
  const writesHome = homeMode !== undefined && !!homeKey;
  // When setting a non-null marker alongside SAVE_KEY (e.g. abandonRun -> 'idle'), write HOME_KEY first
  // so a quota/security failure on the marker never touches SAVE_KEY. When clearing HOME_KEY
  // (e.g. resetRun -> null), write SAVE_KEY first so a quota failure on SAVE_KEY never deletes HOME_KEY.
  const homeFirst = writesSave && writesHome && homeMode !== null;
  let wroteSave = false;
  let wroteHome = false;
  const applySave = () => {
    if (rawSave === null) storage.removeItem(saveKey);
    else storage.setItem(saveKey, rawSave);
    wroteSave = true;
  };
  const applyHome = () => {
    if (homeMode === null) storage.removeItem(homeKey);
    else storage.setItem(homeKey, homeMode);
    wroteHome = true;
  };
  try {
    if (homeFirst) {
      if (writesHome) applyHome();
      if (writesSave) applySave();
    } else {
      if (writesSave) applySave();
      if (writesHome) applyHome();
    }
    return { ok: true, rolledBack: false, partialWrite: false };
  } catch (err) {
    let rollbackAttempted = false;
    let rollbackFailed = false;
    if (wroteSave && rawSave !== prevRawSave) {
      rollbackAttempted = true;
      try {
        if (prevRawSave === null || prevRawSave === undefined) storage.removeItem(saveKey);
        else storage.setItem(saveKey, prevRawSave);
      } catch {
        rollbackFailed = true;
      }
    }
    if (wroteHome && homeMode !== prevHomeMode) {
      rollbackAttempted = true;
      try {
        if (prevHomeMode === null || prevHomeMode === undefined) storage.removeItem(homeKey);
        else storage.setItem(homeKey, prevHomeMode);
      } catch {
        rollbackFailed = true;
      }
    }
    if (rollbackFailed) {
      const quotaTag = isQuotaExceededError(err) ? '（QuotaExceededError）' : '';
      return {
        ok: false,
        rolledBack: false,
        partialWrite: true,
        error: `双键存档写入中断${quotaTag}且未能完成回滚，本地存档与主菜单标记可能已部分变更；当前界面未切换，请刷新页面核对最新可读进度。`,
        rawError: err,
      };
    }
    if (rollbackAttempted) {
      const quotaTag = isQuotaExceededError(err) ? '（QuotaExceededError）' : '';
      return {
        ok: false,
        rolledBack: true,
        partialWrite: false,
        error: `双键存档写入未完成${quotaTag}，已尝试恢复先写入项（浏览器本地存储不保证跨键回滚绝对原子性）；当前界面未切换，请确认空间或刷新后重试。`,
        rawError: err,
      };
    }
    return {
      ok: false,
      rolledBack: true,
      partialWrite: false,
      error: formatV03StorageError(err, '未能写入本地存档，当前进度未改动。'),
      rawError: err,
    };
  }
}

function buildConflictMessage(actionLabel, prevRev, nextRev, diskHome) {
  const revHint =
    prevRev != null && nextRev != null
      ? prevRev !== nextRev
        ? `（版本 ${prevRev} → ${nextRev}）`
        : `（同版本 ${nextRev} 内容已变化）`
      : nextRev != null
      ? `（最新已持久化版本 ${nextRev}）`
      : '';
  const homeHint = diskHome ? '，当前已回到主菜单状态' : '';
  return `检测到其他标签页已更新该存档进度${revHint}，已拒绝此次陈旧${actionLabel}并恢复为最新可读进度${homeHint}。`;
}

/**
 * Create a per-tab, per-slot atomic coordinator bound to a single contract `saveKey` + `homeKey`
 * (shared by v0.3 Expedition and v0.4 Desire slots, strictly isolated per `saveKey`).
 */
export function createV03SlotCoordinator({
  saveKey,
  homeKey,
  profile,
  engine,
  createRun,
  storage,
  locks,
}) {
  if (!saveKey || !engine) {
    throw new TypeError('createV03SlotCoordinator requires saveKey and engine');
  }

  const createSlotRun =
    typeof createRun === 'function'
      ? (seed, prof) => createRun(engine, seed, prof)
      : (seed, prof) => createV03RunForProfile(engine, seed, prof);

  let expectedRawSave = null;
  let expectedHomeMode = null;
  let hasVerifiedSave = false;
  let lastLockFailed = false;

  const getStorage = () => getDefaultStorage(storage);

  const runLockedMutation = async (fn) => {
    try {
      const res = await withV03SlotLock(saveKey, fn, { locks });
      lastLockFailed = false;
      return res;
    } catch (err) {
      if (isV03LockUnavailableError(err)) {
        lastLockFailed = true;
        return {
          status: 'lock-unavailable',
          readOnly: true,
          error: formatV03LockUnavailableError(err),
          rawError: err,
        };
      }
      throw err;
    }
  };

  const recoverFromDisk = (diskRaw, diskHome, { actionLabel = '操作', prevRevision = null } = {}) => {
    if (diskRaw === null || diskRaw === '') {
      expectedRawSave = diskRaw;
      expectedHomeMode = diskHome;
      hasVerifiedSave = false;
      return {
        status: 'conflict-empty',
        diskRaw,
        homeMode: diskHome,
        hasVerifiedSave: false,
        message: `检测到其他标签页已清空该存档槽，已拒绝此次陈旧${actionLabel}。`,
      };
    }
    const verified = engine.loadV03Save(diskRaw, profile);
    if (!verified || (verified.profile && verified.profile !== profile)) {
      expectedRawSave = diskRaw;
      expectedHomeMode = diskHome;
      hasVerifiedSave = false;
      return {
        status: 'conflict-corrupt',
        diskRaw,
        homeMode: diskHome,
        hasVerifiedSave: false,
        error: '检测到外部变更导致本地存档损坏或与当前性格槽位不匹配，已保留原槽数据并拒绝覆盖。',
      };
    }
    const rawView = engine.v03View(verified);
    expectedRawSave = diskRaw;
    expectedHomeMode = diskHome;
    hasVerifiedSave = true;
    return {
      status: 'conflict-recovered',
      state: verified,
      rawView,
      diskRaw,
      homeMode: diskHome,
      hasVerifiedSave: true,
      message: buildConflictMessage(actionLabel, prevRevision, rawView?.revision ?? verified.revision, diskHome),
    };
  };

  return {
    get lockMode() {
      return !lastLockFailed && getLockManager(locks) ? 'web-locks' : 'unavailable';
    },
    getSnapshotMeta() {
      return {
        expectedRawSave,
        expectedHomeMode,
        hasVerifiedSave,
      };
    },

    boot() {
      return withV03SlotLock(
        saveKey,
        () => {
          lastLockFailed = false;
          const store = getStorage();
          const snap = readSlotSnapshot(store, saveKey, homeKey);
          if (!snap.ok) {
            return { status: 'storage-unavailable', error: snap.error, rawError: snap.rawError };
          }
          const { rawSave: diskRaw, homeMode: diskHome } = snap;
          if (diskRaw !== null && diskRaw !== '') {
            const verified = engine.loadV03Save(diskRaw, profile);
            if (!verified || (verified.profile && verified.profile !== profile)) {
              expectedRawSave = diskRaw;
              expectedHomeMode = diskHome;
              hasVerifiedSave = false;
              return {
                status: 'corrupt',
                homeMode: diskHome,
                hasVerifiedSave: false,
                error: '本地存档损坏、版本不兼容或与当前性格槽位不匹配，无法恢复。',
              };
            }
            const rawView = engine.v03View(verified);
            expectedRawSave = diskRaw;
            expectedHomeMode = diskHome;
            hasVerifiedSave = true;
            return {
              status: 'ok',
              state: verified,
              rawView,
              homeMode: diskHome,
              hasVerifiedSave: true,
            };
          }

          let fresh;
          try {
            fresh = createSlotRun(0, profile);
          } catch (err) {
            return {
              status: 'engine-error',
              error: err?.message || '后端引擎暂未支持当前性格配置。',
            };
          }
          if (!diskHome) {
            const freshRaw = JSON.stringify(fresh);
            const wrote = writeSlotSnapshot(store, saveKey, homeKey, {
              rawSave: freshRaw,
              prevRawSave: diskRaw,
              prevHomeMode: diskHome,
            });
            if (!wrote.ok) {
              return { status: 'storage-unavailable', error: wrote.error, rawError: wrote.rawError };
            }
            expectedRawSave = freshRaw;
            expectedHomeMode = null;
            hasVerifiedSave = true;
            return {
              status: 'ok',
              state: fresh,
              rawView: engine.v03View(fresh),
              homeMode: null,
              hasVerifiedSave: true,
            };
          }

          expectedRawSave = diskRaw;
          expectedHomeMode = diskHome;
          hasVerifiedSave = false;
          return {
            status: 'ok',
            state: fresh,
            rawView: engine.v03View(fresh),
            homeMode: diskHome,
            hasVerifiedSave: false,
          };
        },
        { locks }
      ).catch(err => {
        if (!isV03LockUnavailableError(err)) throw err;
        lastLockFailed = true;
        const lockError = formatV03LockUnavailableError(err);
        const store = getStorage();
        const snap = readSlotSnapshot(store, saveKey, homeKey);
        if (!snap.ok) {
          return {
            status: 'lock-unavailable',
            readOnly: true,
            hasVerifiedSave: false,
            error: lockError,
            rawError: err,
          };
        }
        const { rawSave: diskRaw, homeMode: diskHome } = snap;
        if (diskRaw !== null && diskRaw !== '') {
          const verified = engine.loadV03Save(diskRaw, profile);
          if (verified && (!verified.profile || verified.profile === profile)) {
            const rawView = engine.v03View(verified);
            expectedRawSave = diskRaw;
            expectedHomeMode = diskHome;
            hasVerifiedSave = true;
            return {
              status: 'read-only',
              readOnly: true,
              state: verified,
              rawView,
              homeMode: diskHome,
              hasVerifiedSave: true,
              error: lockError,
              rawError: err,
            };
          }
          expectedRawSave = diskRaw;
          expectedHomeMode = diskHome;
          hasVerifiedSave = false;
          return {
            status: 'lock-unavailable',
            readOnly: true,
            corrupt: true,
            homeMode: diskHome,
            hasVerifiedSave: false,
            error: `${lockError}（且当前存档槽数据未通过校验，已保持只读未改动。）`,
            rawError: err,
          };
        }
        expectedRawSave = diskRaw;
        expectedHomeMode = diskHome;
        hasVerifiedSave = false;
        return {
          status: 'lock-unavailable',
          readOnly: true,
          hasVerifiedSave: false,
          homeMode: diskHome,
          error: lockError,
          rawError: err,
        };
      });
    },

    commitCommand({
      buildCommand,
      sourceRevision = null,
      sourceRawSave = undefined,
      sourceCaseIndex = null,
      sourceCampaignStatus = null,
      actionLabel = '确认',
    }) {
      return runLockedMutation(() => {
        const store = getStorage();
        const snap = readSlotSnapshot(store, saveKey, homeKey);
        if (!snap.ok) {
          return { status: 'storage-unavailable', error: snap.error, rawError: snap.rawError };
        }
        const { rawSave: diskRaw, homeMode: diskHome } = snap;
        const previewMatches = sourceRawSave === undefined || sourceRawSave === diskRaw;
        const slotMatches =
          hasVerifiedSave &&
          diskRaw !== null &&
          diskRaw !== '' &&
          diskRaw === expectedRawSave &&
          diskHome === expectedHomeMode;

        if (!slotMatches || !previewMatches) {
          return recoverFromDisk(diskRaw, diskHome, { actionLabel, prevRevision: sourceRevision });
        }

        const diskState = engine.loadV03Save(diskRaw, profile);
        if (!diskState || (diskState.profile && diskState.profile !== profile)) {
          return recoverFromDisk(diskRaw, diskHome, { actionLabel, prevRevision: sourceRevision });
        }
        const diskRawView = engine.v03View(diskState);
        if (
          (sourceRevision != null && (diskRawView?.revision ?? diskState.revision) !== sourceRevision) ||
          (sourceCaseIndex != null && (diskRawView?.caseIndex ?? 0) !== sourceCaseIndex) ||
          (sourceCampaignStatus != null &&
            diskRawView?.campaignStatus != null &&
            diskRawView.campaignStatus !== sourceCampaignStatus)
        ) {
          return recoverFromDisk(diskRaw, diskHome, { actionLabel, prevRevision: sourceRevision });
        }

        const cmd = buildCommand(diskRawView);
        const res = engine.v03Dispatch(diskState, cmd);
        if (!res || !res.ok) {
          return {
            status: 'rejected',
            reason: res?.reason ?? null,
            rawView: res?.view ?? diskRawView,
          };
        }

        const candidateRaw = JSON.stringify(res.state);
        const wrote = writeSlotSnapshot(store, saveKey, homeKey, {
          rawSave: candidateRaw,
          prevRawSave: diskRaw,
          prevHomeMode: diskHome,
        });
        if (!wrote.ok) {
          return {
            status: 'write-failed',
            error: wrote.error,
            rawError: wrote.rawError,
            rolledBack: wrote.rolledBack,
            partialWrite: wrote.partialWrite,
          };
        }

        expectedRawSave = candidateRaw;
        hasVerifiedSave = true;
        const nextRawView = res.view ?? engine.v03View(res.state);
        return {
          status: 'ok',
          state: res.state,
          rawView: nextRawView,
          dispatchResult: res,
        };
      });
    },

    pauseToHome({ prevRevision = null } = {}) {
      return runLockedMutation(() => {
        const store = getStorage();
        const snap = readSlotSnapshot(store, saveKey, homeKey);
        if (!snap.ok) {
          return { status: 'storage-unavailable', error: snap.error, rawError: snap.rawError };
        }
        const { rawSave: diskRaw, homeMode: diskHome } = snap;
        if (!hasVerifiedSave || diskRaw === null || diskRaw === '' || diskRaw !== expectedRawSave || diskHome !== expectedHomeMode) {
          return recoverFromDisk(diskRaw, diskHome, { actionLabel: '存返主菜单', prevRevision });
        }
        const verified = engine.loadV03Save(diskRaw, profile);
        if (!verified || (verified.profile && verified.profile !== profile)) {
          return recoverFromDisk(diskRaw, diskHome, { actionLabel: '存返主菜单', prevRevision });
        }
        const wrote = writeSlotSnapshot(store, saveKey, homeKey, {
          homeMode: 'saved',
          prevRawSave: diskRaw,
          prevHomeMode: diskHome,
        });
        if (!wrote.ok) {
          return {
            status: 'write-failed',
            error: wrote.error,
            rawError: wrote.rawError,
            rolledBack: wrote.rolledBack,
            partialWrite: wrote.partialWrite,
          };
        }
        expectedHomeMode = 'saved';
        return { status: 'ok', homeMode: 'saved' };
      });
    },

    finishToHomeIdle({ prevRevision = null } = {}) {
      return runLockedMutation(() => {
        const store = getStorage();
        const snap = readSlotSnapshot(store, saveKey, homeKey);
        if (!snap.ok) {
          return { status: 'storage-unavailable', error: snap.error, rawError: snap.rawError };
        }
        const { rawSave: diskRaw, homeMode: diskHome } = snap;
        if (!hasVerifiedSave || diskRaw === null || diskRaw === '' || diskRaw !== expectedRawSave || diskHome !== expectedHomeMode) {
          return recoverFromDisk(diskRaw, diskHome, { actionLabel: '返回主菜单', prevRevision });
        }
        const verified = engine.loadV03Save(diskRaw, profile);
        if (!verified || (verified.profile && verified.profile !== profile)) {
          return recoverFromDisk(diskRaw, diskHome, { actionLabel: '返回主菜单', prevRevision });
        }
        const wrote = writeSlotSnapshot(store, saveKey, homeKey, {
          homeMode: 'idle',
          prevRawSave: diskRaw,
          prevHomeMode: diskHome,
        });
        if (!wrote.ok) {
          return {
            status: 'write-failed',
            error: wrote.error,
            rawError: wrote.rawError,
            rolledBack: wrote.rolledBack,
            partialWrite: wrote.partialWrite,
          };
        }
        expectedHomeMode = 'idle';
        return { status: 'ok', homeMode: 'idle' };
      });
    },

    continueFromHome({ prevRevision = null } = {}) {
      return runLockedMutation(() => {
        const store = getStorage();
        const snap = readSlotSnapshot(store, saveKey, homeKey);
        if (!snap.ok) {
          return { status: 'storage-unavailable', error: snap.error, rawError: snap.rawError };
        }
        const { rawSave: diskRaw, homeMode: diskHome } = snap;
        if (!hasVerifiedSave || diskRaw === null || diskRaw === '' || diskRaw !== expectedRawSave || diskHome !== expectedHomeMode) {
          return recoverFromDisk(diskRaw, diskHome, { actionLabel: '继续征战', prevRevision });
        }
        const verified = engine.loadV03Save(diskRaw, profile);
        if (!verified || (verified.profile && verified.profile !== profile)) {
          return recoverFromDisk(diskRaw, diskHome, { actionLabel: '继续征战', prevRevision });
        }
        const rawView = engine.v03View(verified);
        const canResume =
          diskHome === 'saved' ||
          (diskHome === 'idle' && isV03AwaitingFirstTransitionRawView(rawView));
        if (!canResume) {
          return {
            status: 'conflict-recovered',
            state: verified,
            rawView,
            diskRaw,
            homeMode: diskHome,
            hasVerifiedSave: true,
            message: '当前存档状态不可直接继续，已刷新最新主页状态。',
          };
        }
        const wrote = writeSlotSnapshot(store, saveKey, homeKey, {
          homeMode: null,
          prevRawSave: diskRaw,
          prevHomeMode: diskHome,
        });
        if (!wrote.ok) {
          return {
            status: 'write-failed',
            error: wrote.error,
            rawError: wrote.rawError,
            rolledBack: wrote.rolledBack,
            partialWrite: wrote.partialWrite,
          };
        }
        expectedHomeMode = null;
        hasVerifiedSave = true;
        return {
          status: 'ok',
          state: verified,
          rawView,
          homeMode: null,
          hasVerifiedSave: true,
        };
      });
    },

    resetRun({ seed = 0, allowOverwriteCorrupt = false, prevRevision = null } = {}) {
      return runLockedMutation(() => {
        const store = getStorage();
        const snap = readSlotSnapshot(store, saveKey, homeKey);
        if (!snap.ok) {
          return { status: 'storage-unavailable', error: snap.error, rawError: snap.rawError };
        }
        const { rawSave: diskRaw, homeMode: diskHome } = snap;
        if (diskRaw !== expectedRawSave || diskHome !== expectedHomeMode) {
          return recoverFromDisk(diskRaw, diskHome, { actionLabel: '重新开始', prevRevision });
        }
        if (!allowOverwriteCorrupt && diskRaw !== null && diskRaw !== '') {
          const verified = engine.loadV03Save(diskRaw, profile);
          if (!verified || (verified.profile && verified.profile !== profile)) {
            return recoverFromDisk(diskRaw, diskHome, { actionLabel: '重新开始', prevRevision });
          }
        }
        let fresh;
        try {
          fresh = createSlotRun(seed, profile);
        } catch (err) {
          return {
            status: 'engine-error',
            error: err?.message || '后端引擎暂未支持当前性格配置。',
          };
        }
        const freshRaw = JSON.stringify(fresh);
        const wrote = writeSlotSnapshot(store, saveKey, homeKey, {
          rawSave: freshRaw,
          homeMode: null,
          prevRawSave: diskRaw,
          prevHomeMode: diskHome,
        });
        if (!wrote.ok) {
          return {
            status: 'write-failed',
            error: wrote.error,
            rawError: wrote.rawError,
            rolledBack: wrote.rolledBack,
            partialWrite: wrote.partialWrite,
          };
        }
        expectedRawSave = freshRaw;
        expectedHomeMode = null;
        hasVerifiedSave = true;
        return {
          status: 'ok',
          state: fresh,
          rawView: engine.v03View(fresh),
          homeMode: null,
          hasVerifiedSave: true,
        };
      });
    },

    abandonRun({ prevRevision = null } = {}) {
      return runLockedMutation(() => {
        const store = getStorage();
        const snap = readSlotSnapshot(store, saveKey, homeKey);
        if (!snap.ok) {
          return { status: 'storage-unavailable', error: snap.error, rawError: snap.rawError };
        }
        const { rawSave: diskRaw, homeMode: diskHome } = snap;
        if (!hasVerifiedSave || diskRaw === null || diskRaw === '' || diskRaw !== expectedRawSave || diskHome !== expectedHomeMode) {
          return recoverFromDisk(diskRaw, diskHome, { actionLabel: '放弃本轮', prevRevision });
        }
        const verified = engine.loadV03Save(diskRaw, profile);
        if (!verified || (verified.profile && verified.profile !== profile)) {
          return recoverFromDisk(diskRaw, diskHome, { actionLabel: '放弃本轮', prevRevision });
        }
        let cleared;
        try {
          cleared = createSlotRun(0, profile);
        } catch (err) {
          return {
            status: 'engine-error',
            error: err?.message || '未能重置当前试玩进度。',
          };
        }
        const clearedRaw = JSON.stringify(cleared);
        const wrote = writeSlotSnapshot(store, saveKey, homeKey, {
          rawSave: clearedRaw,
          homeMode: 'idle',
          prevRawSave: diskRaw,
          prevHomeMode: diskHome,
        });
        if (!wrote.ok) {
          return {
            status: 'write-failed',
            error: wrote.error,
            rawError: wrote.rawError,
            rolledBack: wrote.rolledBack,
            partialWrite: wrote.partialWrite,
          };
        }
        expectedRawSave = clearedRaw;
        expectedHomeMode = 'idle';
        hasVerifiedSave = true;
        return {
          status: 'ok',
          state: cleared,
          rawView: engine.v03View(cleared),
          homeMode: 'idle',
          hasVerifiedSave: true,
        };
      });
    },

    verifyBeforeLeave({ prevRevision = null } = {}) {
      return runLockedMutation(() => {
        const store = getStorage();
        const snap = readSlotSnapshot(store, saveKey, homeKey);
        if (!snap.ok) {
          return { status: 'storage-unavailable', error: snap.error, rawError: snap.rawError };
        }
        const { rawSave: diskRaw, homeMode: diskHome } = snap;
        if (!hasVerifiedSave || diskRaw === null || diskRaw === '' || diskRaw !== expectedRawSave || diskHome !== expectedHomeMode) {
          return recoverFromDisk(diskRaw, diskHome, { actionLabel: '离开保存', prevRevision });
        }
        const verified = engine.loadV03Save(diskRaw, profile);
        if (!verified || (verified.profile && verified.profile !== profile)) {
          return recoverFromDisk(diskRaw, diskHome, { actionLabel: '离开保存', prevRevision });
        }
        const wrote = writeSlotSnapshot(store, saveKey, homeKey, {
          rawSave: diskRaw,
          prevRawSave: diskRaw,
          prevHomeMode: diskHome,
        });
        if (!wrote.ok) {
          return {
            status: 'write-failed',
            error: wrote.error,
            rawError: wrote.rawError,
            rolledBack: wrote.rolledBack,
            partialWrite: wrote.partialWrite,
          };
        }
        return { status: 'ok' };
      });
    },
  };
}
