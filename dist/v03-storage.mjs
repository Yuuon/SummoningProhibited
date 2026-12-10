/**
 * Cross-tab persistence coordinator for expedition and legacy slots.
 *
 * Design invariants:
 * - Coordinates every coordinator mutation (`SAVE_KEY` + `HOME_KEY`) under an exclusive
 *   per-`SAVE_KEY` Web Lock (`navigator.locks.request`), serialized with an in-tab FIFO queue.
 * - Never fakes a cross-tab lock with an in-tab queue when Web Locks is missing or rejects;
 *   refuses all state mutations with no writes and supports read-only inspection of verified saves.
 * - Verifies persisted snapshot (`diskRaw === expectedRawSave`), home marker (`diskHome === expectedHomeMode`),
 *   and optional preview source (`sourceRawSave`, `sourceHomeMode`, `sourceRevision`,
 *   `sourceCaseIndex`, `sourceCampaignStatus`)
 *   inside the lock before any mutation.
 * - Persists candidate state to storage BEFORE returning success so callers never mutate
 *   in-memory state, route, revision, elapsed time, or supplyPoints on `QuotaExceededError`,
 *   lock failure, or unavailable storage.
 * - Conservatively refuses when persistence or Web Locks is unavailable; never pretends to continue or save.
 * - Reads and writes only the supplied slot keys. An invalid or empty save is never reset in place.
 */

import { createV03RunForProfile, isV03AwaitingFirstTransitionRawView } from './v03-adapter.mjs';
import { createRun as createLegacyRun, loadSave as loadLegacySave, view as legacyView, dispatchResult as dispatchLegacyResult } from './game.mjs';
import { decodeImportMetadata, importSeal, readImportMetadata, selectedBackupMatches } from './v03-slot-import-metadata.mjs';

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

export function withV03SlotPair(a,b,fn,options) {
  const [first,second]=[a,b].sort();
  return withV03SlotLock(first,()=>withV03SlotLock(second,fn,options),options);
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

function invalidSaveStatus(rawSave) {
  return rawSave === '' ? 'empty' : 'invalid';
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
  persistence,
  storage,
  locks,
  initializeOnBoot = true,
  requireSourceSnapshot = false,
}) {
  if (!saveKey || !engine) {
    throw new TypeError('createV03SlotCoordinator requires saveKey and engine');
  }

  const createSlotRun =
    typeof createRun === 'function'
      ? (seed, prof, previousState) => createRun(engine, seed, prof, previousState)
      : (seed, prof) => createV03RunForProfile(engine, seed, prof);

  let snapshotRead = false;
  let expectedRawSave = null;
  let expectedHomeMode = null;
  let hasVerifiedSave = false;
  let lastLockFailed = false;

  const getStorage = () => persistence?.storage ?? getDefaultStorage(storage);
  const verifySave = rawSave => {
    if (rawSave === null || rawSave === '') return null;
    const state = engine.loadV03Save(rawSave, profile);
    return state && (!state.profile || state.profile === profile) ? state : null;
  };

  function protectSlot(status,error,rawError) {
    snapshotRead = false;
    expectedRawSave = null;
    expectedHomeMode = null;
    hasVerifiedSave = false;
    return {status,error,readOnly:true,hasVerifiedSave:false,...(rawError ? {rawError} : {})};
  }

  async function prepareSlotReader(store,snapshot) {
    if (!snapshot.ok) return protectSlot('storage-unavailable',snapshot.error,snapshot.rawError);
    try {
      const loading=engine.prepareSave(snapshot.rawSave);
      if (!loading) return;
      await loading;
    } catch (error) { return protectSlot('engine-error',error?.message || '无法加载此档的案包。',error); }
    const latest = readSlotSnapshot(store,saveKey,homeKey);
    if (!latest.ok) return protectSlot('storage-unavailable',latest.error,latest.rawError);
    if (latest.rawSave!==snapshot.rawSave || latest.homeMode!==snapshot.homeMode)
      return protectSlot('conflict-active','加载案包时存档已变化，请重新读取。');
  }

  async function checkImport(store,locked) {
    if (!store || typeof store.getItem !== 'function') return null;
    let raws;
    try { raws = readImportMetadata(store,saveKey); }
    catch (err) {
      return protectSlot('storage-unavailable','无法读取导入标记。恢复本地存储访问后重试。',err);
    }
    const records = decodeImportMetadata(raws,saveKey);
    const invalid = () => protectSlot('import-invalid','导入标记、备份或日志无法核对。请保留原档并进入恢复流程。');
    if (!records) return invalid();
    // An original-only backup does not reserve a target or authorize any target bytes.
    if (!records.journal) return null;
    if (homeKey !== records.journal.target.homeKey) return invalid();
    if (raws.activation === null) return protectSlot('import-pending','目标档尚未启用。请重试导入或另选目标槽。');
    if (!locked) return protectSlot('lock-unavailable','未取得跨标签页存档锁。请在支持 Web Locks 的环境中重读导入档。');
    try {
      if (!await selectedBackupMatches(records.journal,raws.selectedBackup)) return invalid();
      if (raws.activation !== await importSeal(raws.backup,raws.journal)) return invalid();
      const current = readImportMetadata(store,saveKey);
      if (current.backup !== raws.backup || current.journal !== raws.journal || current.activation !== raws.activation ||
          current.selectedBackup !== raws.selectedBackup) {
        return invalid();
      }
    } catch {
      return invalid();
    }
    return {baseline:records.baseline};
  }

  // Export the exact string and the separate (possibly absent) home marker.
  function readBranch(store,saveKey,homeKey) {
    const snapshot=readSlotSnapshot(store,saveKey,homeKey);
    return snapshot.ok ? {saveKey,homeKey,rawSave:snapshot.rawSave,homeMode:snapshot.homeMode} : null;
  }

  function checkSource(store,baseline) {
    if (!baseline) return null;
    const source=readBranch(store,baseline.saveKey,baseline.homeKey);
    if (source && source.rawSave===baseline.rawSave && source.homeMode===baseline.homeMode) return null;
    const target=readBranch(store,saveKey,homeKey);
    const error=!source ? '无法读取迁移来源，已暂停本槽操作。' :
      (source.rawSave!==baseline.rawSave ? '旧存档正文' : '旧存档主页标记')+
      '已在迁移后改变。两份进度已分开，已暂停本槽操作。';
    return {...protectSlot(source?'conflict-import-source':'conflict-import-unreadable',error),
      branches:{source,target}};
  }

  // Discover the sealed source under the target lock. Release it before taking
  // both normal writer locks in import order; authenticate the metadata again.
  let sourceLock=null;
  async function withGuardedTarget(fn) {
    function run(heldSource) {
      const work=async ()=>{
        const store=getStorage();
        const check=await checkImport(store,true);
        if (check?.status) return check;
        const baseline=check?.baseline;
        if (baseline && heldSource!==baseline.saveKey) return {needSource:baseline.saveKey};
        let blocked=checkSource(store,baseline);
        if (blocked) return blocked;
        if (engine.prepareSave) {
          const unavailable=await prepareSlotReader(store,readSlotSnapshot(store,saveKey,homeKey));
          if (unavailable) return unavailable;
        }
        let persisted=false;
        function persist(update) {
          blocked=checkSource(store,baseline);
          if (blocked) return {ok:false,error:blocked.error};
          const result=writeSlotSnapshot(store,saveKey,homeKey,update);
          persisted=result.ok;
          return result;
        }
        const result=await fn(persist);
        // Non-cooperating old pages may write during persistence. Keep a target
        // already on disk and report both branches instead of publishing success.
        const final=blocked ?? checkSource(store,baseline);
        if (final && persisted) return {...final,error:final.error+' 本次操作已写入迁后槽。'};
        return final ?? result;
      };
      return heldSource ? withV03SlotPair(heldSource,saveKey,work,{locks}) : withV03SlotLock(saveKey,work,{locks});
    }
    const result=await run(sourceLock);
    if (!result.needSource) return result;
    sourceLock=result.needSource;
    const retried=await run(sourceLock);
    return retried.needSource ? protectSlot('import-invalid','迁移来源已更换，请重新读取。') : retried;
  }

  const runLockedMutation = async (fn, operation, approval) => {
    try {
      const res = await (persistence ? persistence.mutate(operation,approval,fn) : withGuardedTarget(fn));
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

  function checkHomeMarker(diskRaw,diskHome,status) {
    if ([null,'saved','idle'].includes(diskHome)) return null;
    snapshotRead = true;
    expectedRawSave = diskRaw;
    expectedHomeMode = diskHome;
    hasVerifiedSave = false;
    return {status,saveStatus:'invalid',homeMode:diskHome,hasVerifiedSave:false,readOnly:true,
      error:'本地存档的主页标记损坏，已保留存档正文和标记。请从备份恢复后选择「重新读取」。'};
  }

  const recoverFromDisk = (diskRaw, diskHome, { actionLabel = '操作', prevRevision = null } = {}) => {
    const invalidHome = checkHomeMarker(diskRaw,diskHome,'conflict-corrupt');
    if (invalidHome) return invalidHome;
    snapshotRead = true;
    if (diskRaw === null) {
      expectedRawSave = diskRaw;
      expectedHomeMode = diskHome;
      hasVerifiedSave = false;
      return {
        status: 'conflict-empty',
        saveStatus: 'missing',
        diskRaw,
        homeMode: diskHome,
        hasVerifiedSave: false,
        message: `检测到其他标签页已清空该存档槽，已拒绝此次陈旧${actionLabel}。`,
      };
    }
    const verified = verifySave(diskRaw);
    if (!verified) {
      expectedRawSave = diskRaw;
      expectedHomeMode = diskHome;
      hasVerifiedSave = false;
      return {
        status: 'conflict-corrupt',
        saveStatus: invalidSaveStatus(diskRaw),
        diskRaw,
        homeMode: diskHome,
        hasVerifiedSave: false,
        error: engine.invalidSaveMessage?.(diskRaw) ?? '检测到外部变更导致本地存档损坏或与当前性格槽位不匹配，已保留原槽数据并拒绝覆盖。',
      };
    }
    const rawView = engine.v03View(verified);
    expectedRawSave = diskRaw;
    expectedHomeMode = diskHome;
    hasVerifiedSave = true;
    return {
      status: 'conflict-recovered',
      saveStatus: 'verified',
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

    /**
     * saveStatus describes what boot found on disk: missing, empty, invalid,
     * read-error or verified. A missing-slot preview with hasVerifiedSave=false
     * is for the home screen. It cannot be used to commit an action.
     */
    boot() {
      const read = persistence ? persistence.boot : withGuardedTarget;
      return read(persist => {
        lastLockFailed = false;
        const store = getStorage();
        const snap = readSlotSnapshot(store, saveKey, homeKey);
        snapshotRead = snap.ok;
        if (!snap.ok) {
          return { status: 'storage-unavailable', saveStatus: 'read-error', error: snap.error, rawError: snap.rawError };
        }
        const { rawSave: diskRaw, homeMode: diskHome } = snap;
        const invalidHome = checkHomeMarker(diskRaw,diskHome,'corrupt');
        if (invalidHome) return invalidHome;
        if (diskRaw !== null) {
          const verified = verifySave(diskRaw);
          if (!verified) {
            expectedRawSave = diskRaw;
            expectedHomeMode = diskHome;
            hasVerifiedSave = false;
            return {
              status: 'corrupt',
              saveStatus: invalidSaveStatus(diskRaw),
              homeMode: diskHome,
              hasVerifiedSave: false,
              error: engine.invalidSaveMessage?.(diskRaw) ?? '本地存档损坏、版本不兼容或与当前性格槽位不匹配，无法恢复。',
            };
          }
          const rawView = engine.v03View(verified);
          expectedRawSave = diskRaw;
          expectedHomeMode = diskHome;
          hasVerifiedSave = true;
          return {
            status: 'ok',
            saveStatus: 'verified',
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
        if (initializeOnBoot && diskHome === null) {
          const freshRaw = JSON.stringify(fresh);
          const wrote = persist({
            rawSave: freshRaw,
            prevRawSave: diskRaw,
            prevHomeMode: diskHome,
          });
          if (!wrote.ok) {
            return { status: 'storage-unavailable', saveStatus: 'missing', error: wrote.error, rawError: wrote.rawError };
          }
          expectedRawSave = freshRaw;
          expectedHomeMode = null;
          hasVerifiedSave = true;
          return {
            status: 'ok',
            saveStatus: 'missing',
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
          saveStatus: 'missing',
          state: fresh,
          rawView: engine.v03View(fresh),
          homeMode: diskHome,
          hasVerifiedSave: false,
        };
      }).catch(async err => {
        if (!isV03LockUnavailableError(err)) throw err;
        lastLockFailed = true;
        const lockError = formatV03LockUnavailableError(err);
        const store = getStorage();
        const before = await checkImport(store,false);
        if (before) return before;
        const snap = readSlotSnapshot(store, saveKey, homeKey);
        // Catch a journal created while a read-only fallback captured slot bytes.
        const after = await checkImport(store,false);
        if (after) return after;
        snapshotRead = snap.ok;
        if (!snap.ok) {
          return {
            status: 'lock-unavailable',
            saveStatus: 'read-error',
            readOnly: true,
            hasVerifiedSave: false,
            error: lockError,
            rawError: err,
          };
        }
        const { rawSave: diskRaw, homeMode: diskHome } = snap;
        const invalidHome = checkHomeMarker(diskRaw,diskHome,'corrupt');
        if (invalidHome) return invalidHome;
        if (diskRaw !== null) {
          if (engine.prepareSave) {
            const unavailable=await prepareSlotReader(store,snap);
            if (unavailable) return unavailable;
          }
          const verified = verifySave(diskRaw);
          if (verified) {
            const rawView = engine.v03View(verified);
            expectedRawSave = diskRaw;
            expectedHomeMode = diskHome;
            hasVerifiedSave = true;
            return {
              status: 'read-only',
              readOnly: true,
              saveStatus: 'verified',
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
            saveStatus: invalidSaveStatus(diskRaw),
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
          saveStatus: 'missing',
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
      sourceHomeMode = undefined,
      sourceCaseIndex = null,
      sourceCampaignStatus = null,
      actionLabel = '确认',
      approval,
    }) {
      if (requireSourceSnapshot && (sourceRawSave === undefined || sourceHomeMode === undefined)) {
        return Promise.resolve({
          status: 'rejected',
          reason: { code: 'missingSnapshot', text: '请从当前已保存进度重新选择行动。' },
        });
      }
      return runLockedMutation(persist => {
        const store = getStorage();
        const snap = readSlotSnapshot(store, saveKey, homeKey);
        if (!snap.ok) {
          return { status: 'storage-unavailable', saveStatus: 'read-error', error: snap.error, rawError: snap.rawError };
        }
        const { rawSave: diskRaw, homeMode: diskHome } = snap;
        const previewMatches =
          (sourceRawSave === undefined || sourceRawSave === diskRaw) &&
          (sourceHomeMode === undefined || sourceHomeMode === diskHome);
        const slotMatches =
          hasVerifiedSave &&
          diskRaw !== null &&
          diskRaw !== '' &&
          diskRaw === expectedRawSave &&
          diskHome === expectedHomeMode;

        if (!slotMatches || !previewMatches) {
          return recoverFromDisk(diskRaw, diskHome, { actionLabel, prevRevision: sourceRevision });
        }

        const diskState = verifySave(diskRaw);
        if (!diskState) {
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

        // Match the entry screen: a verified save without a home marker is already playable.
        if (diskHome) {
          return {
            status: 'rejected',
            homeMode: diskHome,
            reason: { code: 'mustContinueFromHome', text: '此存档仍在主菜单，请先选择继续。' },
          };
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
        const nextRawView = res.view ?? engine.v03View(res.state);
        const wrote = persist({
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
        return {
          status: 'ok',
          state: res.state,
          rawView: nextRawView,
          dispatchResult: res,
        };
      }, 'command', approval);
    },

    pauseToHome({ prevRevision = null } = {}) {
      return runLockedMutation(persist => {
        const store = getStorage();
        const snap = readSlotSnapshot(store, saveKey, homeKey);
        if (!snap.ok) {
          return { status: 'storage-unavailable', saveStatus: 'read-error', error: snap.error, rawError: snap.rawError };
        }
        const { rawSave: diskRaw, homeMode: diskHome } = snap;
        if (!hasVerifiedSave || diskRaw === null || diskRaw === '' || diskRaw !== expectedRawSave || diskHome !== expectedHomeMode) {
          return recoverFromDisk(diskRaw, diskHome, { actionLabel: '存返主菜单', prevRevision });
        }
        const verified = verifySave(diskRaw);
        if (!verified) {
          return recoverFromDisk(diskRaw, diskHome, { actionLabel: '存返主菜单', prevRevision });
        }
        const wrote = persist({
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
      }, 'pause');
    },

    finishToHomeIdle({ prevRevision = null } = {}) {
      return runLockedMutation(persist => {
        const store = getStorage();
        const snap = readSlotSnapshot(store, saveKey, homeKey);
        if (!snap.ok) {
          return { status: 'storage-unavailable', saveStatus: 'read-error', error: snap.error, rawError: snap.rawError };
        }
        const { rawSave: diskRaw, homeMode: diskHome } = snap;
        if (!hasVerifiedSave || diskRaw === null || diskRaw === '' || diskRaw !== expectedRawSave || diskHome !== expectedHomeMode) {
          return recoverFromDisk(diskRaw, diskHome, { actionLabel: '返回主菜单', prevRevision });
        }
        const verified = verifySave(diskRaw);
        if (!verified) {
          return recoverFromDisk(diskRaw, diskHome, { actionLabel: '返回主菜单', prevRevision });
        }
        const wrote = persist({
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
      }, 'finish');
    },

    continueFromHome({ prevRevision = null } = {}) {
      return runLockedMutation(persist => {
        const store = getStorage();
        const snap = readSlotSnapshot(store, saveKey, homeKey);
        if (!snap.ok) {
          return { status: 'storage-unavailable', saveStatus: 'read-error', error: snap.error, rawError: snap.rawError };
        }
        const { rawSave: diskRaw, homeMode: diskHome } = snap;
        if (!hasVerifiedSave || diskRaw === null || diskRaw === '' || diskRaw !== expectedRawSave || diskHome !== expectedHomeMode) {
          return recoverFromDisk(diskRaw, diskHome, { actionLabel: '继续征战', prevRevision });
        }
        const verified = verifySave(diskRaw);
        if (!verified) {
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
        const wrote = persist({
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
      }, 'resume');
    },

    // An explicit new run can replace a verified run, never an unreadable one.
    resetRun({ seed = 0, prevRevision = null, requireVerified = false, approval } = {}) {
      return runLockedMutation(persist => {
        const store = getStorage();
        const snap = readSlotSnapshot(store, saveKey, homeKey);
        if (!snap.ok) {
          return { status: 'storage-unavailable', saveStatus: 'read-error', error: snap.error, rawError: snap.rawError };
        }
        const { rawSave: diskRaw, homeMode: diskHome } = snap;
        const invalidHome = checkHomeMarker(diskRaw,diskHome,'conflict-corrupt');
        if (invalidHome) return invalidHome;
        if (!snapshotRead || diskRaw !== expectedRawSave || diskHome !== expectedHomeMode) {
          return recoverFromDisk(diskRaw, diskHome, { actionLabel: '重新开始', prevRevision });
        }
        const verified = verifySave(diskRaw);
        if (!verified && (diskRaw !== null || requireVerified)) {
          return recoverFromDisk(diskRaw, diskHome, { actionLabel: '重新开始', prevRevision });
        }
        let fresh, rawView;
        try {
          fresh = createSlotRun(seed, profile, verified);
          rawView = engine.v03View(fresh);
        } catch (err) {
          return {
            status: 'engine-error',
            error: err?.message || '后端引擎暂未支持当前性格配置。',
          };
        }
        const freshRaw = JSON.stringify(fresh);
        const wrote = persist({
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
          rawView,
          homeMode: null,
          hasVerifiedSave: true,
        };
      }, 'reset', approval);
    },

    abandonRun({ prevRevision = null } = {}) {
      return runLockedMutation(persist => {
        const store = getStorage();
        const snap = readSlotSnapshot(store, saveKey, homeKey);
        if (!snap.ok) {
          return { status: 'storage-unavailable', saveStatus: 'read-error', error: snap.error, rawError: snap.rawError };
        }
        const { rawSave: diskRaw, homeMode: diskHome } = snap;
        if (!hasVerifiedSave || diskRaw === null || diskRaw === '' || diskRaw !== expectedRawSave || diskHome !== expectedHomeMode) {
          return recoverFromDisk(diskRaw, diskHome, { actionLabel: '放弃本轮', prevRevision });
        }
        const verified = verifySave(diskRaw);
        if (!verified) {
          return recoverFromDisk(diskRaw, diskHome, { actionLabel: '放弃本轮', prevRevision });
        }
        let cleared;
        try {
          cleared = persistence ? verified : createSlotRun(0, profile, verified);
        } catch (err) {
          return {
            status: 'engine-error',
            error: err?.message || '未能重置当前试玩进度。',
          };
        }
        const clearedRaw = JSON.stringify(cleared);
        const wrote = persist({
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
      }, 'abandon');
    },

    verifyBeforeLeave({ prevRevision = null } = {}) {
      return runLockedMutation(persist => {
        const store = getStorage();
        const snap = readSlotSnapshot(store, saveKey, homeKey);
        if (!snap.ok) {
          return { status: 'storage-unavailable', saveStatus: 'read-error', error: snap.error, rawError: snap.rawError };
        }
        const { rawSave: diskRaw, homeMode: diskHome } = snap;
        if (!hasVerifiedSave || diskRaw === null || diskRaw === '' || diskRaw !== expectedRawSave || diskHome !== expectedHomeMode) {
          return recoverFromDisk(diskRaw, diskHome, { actionLabel: '离开保存', prevRevision });
        }
        const verified = verifySave(diskRaw);
        if (!verified) {
          return recoverFromDisk(diskRaw, diskHome, { actionLabel: '离开保存', prevRevision });
        }
        const wrote = persist({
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
      }, 'verify');
    },
  };
}

/**
 * Adapt v0.1/v0.2 saves to the shared transaction path without changing their
 * bytes or adding a revision. The caller captures both expected values from
 * getSnapshotMeta() when presenting an action and submits them as
 * sourceRawSave and sourceHomeMode. Delayed confirmations must keep that pair.
 * Only an 'ok' action result contains a newly committed state and outcome.
 * All writers for these keys must participate in this lock protocol.
 */
export function createLegacySlotCoordinator({ profile, initializeOnBoot = profile !== undefined, ...options }) {
  return createV03SlotCoordinator({
    ...options,
    profile,
    initializeOnBoot,
    requireSourceSnapshot: true,
    engine: {
      loadV03Save(raw, expectedProfile) {
        const state = loadLegacySave(raw);
        return state && state.reform === expectedProfile ? state : null;
      },
      v03View: legacyView,
      v03Dispatch: dispatchLegacyResult,
    },
    createRun: (_engine, seed, requestedProfile, previous) =>
      createLegacyRun(seed, previous?.wallet ?? 0, requestedProfile),
  });
}
