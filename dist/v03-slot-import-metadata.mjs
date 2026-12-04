// Only metadata identities and verification live here. Writers and importers
// retain their own lock acquisition and never nest a coordinator call.
const prefix = 'summoning-slot-import:';
const raw = value => value === null || typeof value === 'string';
const nonempty = value => typeof value === 'string' && value.length > 0;
const validSaveKey = key => nonempty(key) && !key.startsWith(prefix) && !key.endsWith(':home');

export function importMetadataKeys(targetSaveKey) {
  const namespace = prefix+JSON.stringify(targetSaveKey);
  return {backupKey:namespace+':backup',journalKey:namespace+':journal',activationKey:namespace+':active'};
}

export function v03ImportKeys(sourceSaveKey,targetSaveKey) {
  if (!validSaveKey(sourceSaveKey) || !validSaveKey(targetSaveKey) || sourceSaveKey === targetSaveKey) return null;
  return {
    source:{saveKey:sourceSaveKey,homeKey:sourceSaveKey+':home'},
    target:{saveKey:targetSaveKey,homeKey:targetSaveKey+':home'},
    ...importMetadataKeys(targetSaveKey),
  };
}

export function backupRecord(keys,source) {
  return {version:2,source:{...keys.source,rawSave:source.rawSave,homeMode:source.homeMode},target:keys.target};
}

const validBackupId = id => typeof id === 'string' && /^v03-import-2:[a-f0-9]{64}$/.test(id);
export const selectedBackupKey = (keys,id) => keys.backupKey+':'+id;

export function journalRecord(keys,target,backupId=null) {
  return {version:backupId ? 3 : 2,...(backupId ? {backupId} : {}),source:keys.source,
    target:{...keys.target,rawSave:target.rawSave,homeMode:target.homeMode}};
}

function validBackup(record,bytes,keys) {
  return nonempty(record?.source?.rawSave) && raw(record.source.homeMode) &&
    bytes === JSON.stringify(backupRecord(keys,record.source));
}

export function decodeImportMetadata(raws,targetSaveKey) {
  if (![raws.backup,raws.journal,raws.activation].every(raw)) return null;
  if (raws.backup === null) return raws.journal === null && raws.activation === null ?
    {backup:null,journal:null} : null;
  try {
    const backup = JSON.parse(raws.backup);
    const keys = v03ImportKeys(backup?.source?.saveKey,targetSaveKey);
    if (!keys || !validBackup(backup,raws.backup,keys)) return null;
    if (raws.journal === null) return raws.activation === null ? {backup,journal:null,baseline:backup.source} : null;
    const journal = JSON.parse(raws.journal);
    const id = journal?.backupId;
    if ((id !== undefined && !validBackupId(id)) || !nonempty(journal?.target?.rawSave) ||
        ![null,'saved','idle'].includes(journal.target.homeMode) ||
        raws.journal !== JSON.stringify(journalRecord(keys,journal.target,id))) return null;
    const selected = id ? JSON.parse(raws.selectedBackup) : backup;
    if (id && !validBackup(selected,raws.selectedBackup,keys)) return null;
    return {backup,journal,baseline:selected.source};
  } catch {
    return null;
  }
}

export async function selectedBackupMatches(journal,bytes) {
  return !journal?.backupId || await importSeal(bytes,null) === journal.backupId;
}

export async function importSeal(backup,journal) {
  const bytes = new TextEncoder().encode(JSON.stringify([backup,journal]));
  const digest = await globalThis.crypto.subtle.digest('SHA-256',bytes);
  return 'v03-import-2:'+Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,'0')).join('');
}

export function readImportMetadata(storage,saveKey) {
  const {backupKey,journalKey,activationKey} = importMetadataKeys(saveKey);
  const journal = storage.getItem(journalKey);
  let id;
  if (journal !== null) {
    try { id = JSON.parse(journal)?.backupId; } catch { /* The decoder rejects invalid journals. */ }
  }
  return {backup:storage.getItem(backupKey),journal,activation:storage.getItem(activationKey),
    selectedBackup:validBackupId(id) ? storage.getItem(selectedBackupKey({backupKey},id)) : null};
}
