import {sameJSON} from './v03-engine.mjs';
import {isQuotaExceededError,isV03LockUnavailableError,withV03SlotPair} from './v03-storage.mjs';
import {backupRecord,decodeImportMetadata,importSeal,journalRecord,readImportMetadata,
  selectedBackupKey,v03ImportKeys} from './v03-slot-import-metadata.mjs';

export {v03ImportKeys};

const rawValue = value => value === null || typeof value === 'string';
const nonemptyRaw = value => typeof value === 'string' && value.length > 0;
const homeMode = value => value === null || value === 'saved' || value === 'idle';
const pair = slot => rawValue(slot?.rawSave) && rawValue(slot?.homeMode);
const sameSlot = (a,b) => a.rawSave === b.rawSave && a.homeMode === b.homeMode;
const blank = slot => slot.rawSave === null && slot.homeMode === null;
const fail = (status,key) => ({status,...(key ? {key} : {})});
const reasonCode = code => typeof code === 'string' && /^[A-Za-z][A-Za-z0-9_-]{0,47}$/.test(code);

const recoveryMessages = {
  'invalid-keys':'来源槽和目标槽的键不能冲突。请选择独立目标槽。',
  'invalid-request':'导入缺少完整的原始快照或主页标记。请重新读取后重试。',
  'storage-unavailable':'本地存储不可用。恢复访问后重试。',
  'lock-unavailable':'无法取得两个存档槽的跨标签页锁。请在支持 Web Locks 的环境中重试。',
  'read-error':'无法读取存档或导入标记。恢复本地存储访问后重试。',
  'write-error':'写入未获确认。重新读取原槽、目标槽和导入状态后重试。',
  'quota-exceeded':'本地存储空间不足。清理空间并重新读取导入状态后重试。',
  'stale-source':'来源槽已变化。刷新核对原档后再试。',
  'stale-target':'目标槽已变化。重新读取目标状态后再试。',
  'stale-activation':'导入启用标记已变化。重新读取导入状态后再试。',
  'activation-conflict':'启用标记与备份不一致。请保留两槽，另选目标槽或导出原档。',
  'backup-conflict':'已有备份无法匹配当前导入。请保留备份并另选目标槽。',
  'backup-readback-mismatch':'来源备份读回失败。请保留原档并检查本地存储。',
  'journal-conflict':'目标写入日志无法匹配本次导入。请保留原档并另选目标槽。',
  'activated-source-fork':'旧槽在迁移后已改变，两份进度已分开。可分别导出旧槽和迁后槽。',
  'current-source-unavailable':'导入状态已改变，请重新读取后再选择。',
  'source-changed-since-backup':'旧档与上次备份不同。请保留原档并重新读取可用的恢复操作。',
  'source-missing':'找不到来源存档。请核对原档所在槽。',
  'source-empty':'来源存档为空串。请保留该值并核对备份。',
  'attempt-conflict':'本次转换结果与已挂起的导入不同。请保留原档并另选目标槽。',
  'target-occupied':'目标槽已有内容且无法证明属于本次导入。请选择独立空槽。',
  'conversion-error':'转换过程异常。可重试或导出原档。',
  'conversion-invalid-result':'转换结果无法用于导入。请保留并导出原档。',
  'target-readback-mismatch':'目标存档读回不一致。请重读导入状态或另选空槽。',
  'target-invalid':'目标无法通过运行时冷读核验。请保留并导出原档。',
  'activation-readback-mismatch':'无法确认目标已启用。请重新读取导入状态。',
  'fingerprint-unavailable':'无法核验备份指纹。请在支持安全加密的环境中重试。',
};

export function formatV03ImportRecovery(result) {
  if (result?.status === 'activated' || result?.status === 'already-activated') return null;
  if (result?.status === 'conversion-rejected') {
    const reason = reasonCode(result.reason) ? '（'+result.reason+'）' : '';
    return '来源命令无法证明等价'+reason+'。可导出原档或另开独立档槽。';
  }
  return Object.hasOwn(recoveryMessages,result?.status) ? recoveryMessages[result.status] :
    '导入未获确认。请保留原档并重新读取导入状态。';
}

class ImportAccessError extends Error {
  constructor(status,key) {
    super(status);
    this.status = status;
    this.key = key;
  }
}

function access(storage,keys) {
  function read(key) {
    try {
      const value = storage.getItem(key);
      if (rawValue(value)) return value;
    } catch {}
    throw new ImportAccessError('read-error',key);
  }

  function write(key,value) {
    try {
      storage.setItem(key,value);
    } catch (err) {
      throw new ImportAccessError(isQuotaExceededError(err) ? 'quota-exceeded' : 'write-error',key);
    }
  }

  function readPair(slot) {
    return {rawSave:read(slot.saveKey),homeMode:read(slot.homeKey)};
  }
  return {read,write,snapshot:() => ({
    source:readPair(keys.source),target:readPair(keys.target),
    ...readImportMetadata({getItem:read},keys.target.saveKey),
  })};
}

async function seal(backup,journal) {
  try { return await importSeal(backup,journal); }
  catch { throw new ImportAccessError('fingerprint-unavailable'); }
}

function metadataConflict(expected,actual) {
  if (expected.backup !== actual.backup || expected.selectedBackup !== actual.selectedBackup) return fail('backup-conflict');
  if (expected.journal !== actual.journal) return fail('journal-conflict');
  return null;
}

function conflict(expected,actual) {
  if (!sameSlot(expected.source,actual.source)) return fail('stale-source');
  if (!sameSlot(expected.target,actual.target)) return fail('stale-target');
  if (expected.activation !== actual.activation) return fail('stale-activation');
  return null;
}

function blankOrOwn(actual,owned) {
  if (actual.rawSave === null) return actual.homeMode === null;
  return actual.rawSave === owned.rawSave && (actual.homeMode === null || actual.homeMode === owned.homeMode);
}

// This explicit choice is available only before a target write has been journaled.
export function canImportCurrentSource(keys,observed) {
  if (!nonemptyRaw(observed.source.rawSave) || !blank(observed.target) ||
      observed.journal !== null || observed.activation !== null) return false;
  const first = decodeImportMetadata(observed,keys.target.saveKey)?.backup;
  return !!first && first.source.saveKey === keys.source.saveKey && !sameSlot(first.source,observed.source);
}

async function runImport(keys,{storage,expected,targetHomeMode,convert,loadTarget,selectedFirstBackup}) {
  const disk = access(storage,keys);
  const initial = disk.snapshot();
  const stale = conflict(expected,initial);
  if (stale) return stale;

  const records = decodeImportMetadata(initial,keys.target.saveKey);
  const backup = records?.backup;
  const pending = records?.journal;
  const matching = records && (!backup || backup.source.saveKey === keys.source.saveKey);
  const useCurrent = selectedFirstBackup !== undefined;
  if (useCurrent && (initial.backup !== selectedFirstBackup || !canImportCurrentSource(keys,initial))) {
    return fail('current-source-unavailable');
  }
  if (pending?.backupId && await seal(initial.selectedBackup,null) !== pending.backupId) return fail('backup-conflict');
  if (initial.activation !== null) {
    if (!matching || !pending || initial.activation !== await seal(initial.backup,initial.journal)) {
      return fail('activation-conflict');
    }
    const settled = disk.snapshot();
    const changed=conflict(initial,settled) ?? metadataConflict(initial,settled);
    if (changed) return changed;
    return sameSlot(records.baseline,settled.source) ? {status:'already-activated'} : fail('activated-source-fork');
  }
  if (!matching) return fail(initial.journal === null ? 'backup-conflict' : 'journal-conflict');
  if (backup && !useCurrent && !sameSlot(records.baseline,initial.source)) return fail('source-changed-since-backup');
  if (initial.source.rawSave === null) return fail('source-missing');
  if (initial.source.rawSave === '') return fail('source-empty');
  if (pending && targetHomeMode !== pending.target.homeMode) return fail('attempt-conflict');
  if (pending ? !blankOrOwn(initial.target,pending.target) : !blank(initial.target)) return fail('target-occupied');

  const backupRaw = initial.backup ?? JSON.stringify(backupRecord(keys,initial.source));
  if (!backup) disk.write(keys.backupKey,backupRaw);
  let backupId = pending?.backupId;
  let selectedBytes = initial.selectedBackup;
  if (useCurrent) {
    selectedBytes = JSON.stringify(backupRecord(keys,initial.source));
    backupId = await seal(selectedBytes,null);
    const key = selectedBackupKey(keys,backupId);
    const before = disk.snapshot();
    const changed = conflict(initial,before) ?? metadataConflict(initial,before);
    if (changed) return changed;
    const existing = disk.read(key);
    if (existing === null) disk.write(key,selectedBytes);
    else if (existing !== selectedBytes) return fail('backup-conflict');
    if (disk.read(key) !== selectedBytes) return fail('backup-readback-mismatch');
  }
  const preserved = disk.snapshot();
  const changedBeforeConvert = conflict(initial,preserved);
  if (changedBeforeConvert) return changedBeforeConvert;
  if (preserved.backup !== backupRaw) return fail('backup-readback-mismatch');
  if (preserved.selectedBackup !== initial.selectedBackup) return fail('backup-conflict');
  if (preserved.journal !== initial.journal) return fail('journal-conflict');

  let converted;
  try { converted = await convert(initial.source.rawSave); }
  catch { return fail('conversion-error'); }
  if (converted?.ok !== true) return {status:'conversion-rejected',
    ...(reasonCode(converted?.code) ? {reason:converted.code} : {})};
  if (!nonemptyRaw(converted.raw) || !converted.state || typeof converted.state !== 'object') {
    return fail('conversion-invalid-result');
  }
  const target = {rawSave:converted.raw,homeMode:targetHomeMode};
  if (pending && !sameSlot(target,pending.target)) return fail('attempt-conflict');
  const journal = initial.journal ?? JSON.stringify(journalRecord(keys,target,backupId));
  const marker = await seal(backupRaw,journal);

  const beforeJournal = disk.snapshot();
  const changed = conflict(preserved,beforeJournal) ?? metadataConflict(preserved,beforeJournal);
  if (changed) return changed;
  if (backupId && disk.read(selectedBackupKey(keys,backupId)) !== selectedBytes) return fail('backup-conflict');
  if (!pending) disk.write(keys.journalKey,journal);

  const beforeTarget = disk.snapshot();
  const writtenMetadata = {backup:backupRaw,journal,selectedBackup:selectedBytes};
  const changedBeforeTarget = conflict(initial,beforeTarget) ?? metadataConflict(writtenMetadata,beforeTarget);
  if (changedBeforeTarget) return changedBeforeTarget;
  if (beforeTarget.target.rawSave === null) disk.write(keys.target.saveKey,target.rawSave);
  if (target.homeMode !== null && beforeTarget.target.homeMode === null) {
    const beforeHome = disk.snapshot();
    const changedBeforeHome = conflict({source:initial.source,target:{rawSave:target.rawSave,homeMode:null},activation:null},
      beforeHome);
    if (changedBeforeHome) return changedBeforeHome;
    const metadataChanged = metadataConflict(writtenMetadata,beforeHome);
    if (metadataChanged) return metadataChanged;
    disk.write(keys.target.homeKey,target.homeMode);
  }

  const written = disk.snapshot();
  if (!sameSlot(written.target,target)) return fail('target-readback-mismatch');
  let rebuilt;
  try { rebuilt = await loadTarget(written.target.rawSave); }
  catch { return fail('target-invalid'); }
  if (!rebuilt || !sameJSON(rebuilt,converted.state)) return fail('target-invalid');

  const final = disk.snapshot();
  const changedBeforeCommit = conflict({source:initial.source,target,activation:null},final);
  if (changedBeforeCommit) return changedBeforeCommit;
  const finalMetadataChanged = metadataConflict(writtenMetadata,final);
  if (finalMetadataChanged) return finalMetadataChanged;
  disk.write(keys.activationKey,marker);
  const activated=disk.snapshot();
  if (activated.activation !== marker) return fail('activation-readback-mismatch');
  if (!sameSlot(initial.source,activated.source)) return fail('activated-source-fork');
  if (!sameSlot(target,activated.target)) return fail('target-readback-mismatch');
  return metadataConflict(writtenMetadata,activated) ?? {status:'activated'};
}

/**
 * Prepares a separate slot and commits its activation marker last. Callers supply
 * observed raw values for both slots and the activation marker. No state is
 * published here; future consumers must consult the validated activation marker.
 */
export async function importV03Slot(options) {
  const {sourceSaveKey,targetSaveKey,expected,targetHomeMode,storage,locks,convert,loadTarget} = options ?? {};
  const keys = v03ImportKeys(sourceSaveKey,targetSaveKey);
  if (!keys) return fail('invalid-keys');
  if (!pair(expected?.source) || !pair(expected?.target) || !rawValue(expected?.activation) ||
      !homeMode(targetHomeMode) || typeof convert !== 'function' || typeof loadTarget !== 'function') {
    return fail('invalid-request');
  }
  if (typeof storage?.getItem !== 'function' || typeof storage?.setItem !== 'function') return fail('storage-unavailable');
  const inputs = {
    storage,expected:{source:{...expected.source},target:{...expected.target},activation:expected.activation},
    targetHomeMode,convert,loadTarget,selectedFirstBackup:options.selectedFirstBackup,
  };
  try {
    return await withV03SlotPair(sourceSaveKey,targetSaveKey,() => runImport(keys,inputs),{locks});
  } catch (err) {
    if (isV03LockUnavailableError(err)) return fail('lock-unavailable');
    if (err instanceof ImportAccessError) return fail(err.status,err.key);
    throw err;
  }
}
