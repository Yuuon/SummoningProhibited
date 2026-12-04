import {canImportCurrentSource, formatV03ImportRecovery, importV03Slot, v03ImportKeys} from './v03-slot-import.mjs';
import {parseSnapshot} from './v1-save-json.mjs';

// The URL selects the data/session. The coordinator alone authorizes the target.
export function openRegisteredSlot({sourceKey,session}) {
  const slot = session.createSlot();
  if (!sourceKey) return {session,slot,inspect:async () => ({boot:await slot.boot()})};
  const keys = v03ImportKeys(sourceKey,session.saveKey);

  function readPair(keys) {
    return {rawSave:localStorage.getItem(keys.saveKey),homeMode:localStorage.getItem(keys.homeKey)};
  }

  async function inspect() {
    const boot = await slot.boot();
    if (boot.status === 'ok' && boot.hasVerifiedSave) return {boot};
    if (!['ok','import-pending','import-invalid'].includes(boot.status)) return {boot};
    const expected = {source:readPair(keys.source),target:readPair(keys.target),
      activation:localStorage.getItem(keys.activationKey),backup:localStorage.getItem(keys.backupKey),
      journal:localStorage.getItem(keys.journalKey)};
    return {boot,expected,canUseCurrent:boot.status === 'ok' && canImportCurrentSource(keys,expected)};
  }

  async function importSource(expected,useCurrent=false) {
    const outcome = await importV03Slot({
      sourceSaveKey:keys.source.saveKey,targetSaveKey:session.saveKey,
      expected,targetHomeMode:expected.source.homeMode === 'idle' ? 'idle' : 'saved',storage:localStorage,locks:navigator.locks,
      ...(useCurrent ? {selectedFirstBackup:expected.backup} : {}),
      convert:raw => {
        const home=expected.source.homeMode;
        if (![null,'saved','idle'].includes(home)) return {ok:false,code:'unsupportedHomeMode'};
        const parsed=parseSnapshot(raw,{allowFractions:true});
        return parsed.ok ? session.convert(raw,home) : parsed;
      },
      loadTarget:session.engine.loadV03Save,
    });
    return formatV03ImportRecovery(outcome);
  }

  return {session,slot,inspect,importSource};
}
