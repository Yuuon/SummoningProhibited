import {entrySaveKey,loadRegisteredEntry,saveEntries,boundPreview,resolveEntry,fieldRoundEntry} from './runtime-entries.mjs';
import {importMetadataKeys} from './v03-slot-import-metadata.mjs';
import {formatV03StorageError,withV03SlotLock} from './v03-storage.mjs';

const fieldRound=fieldRoundEntry&&typeof location!=='undefined'&&resolveEntry(new URL(location.href)).entry===fieldRoundEntry;
export const ACTIVE_SAVE_KEY = fieldRound&&fieldRoundEntry.stageCount>2?
  'summoning-prohibited:'+(fieldRoundEntry.ledgerCategories?'field-ledger-':'field-swap-')+fieldRoundEntry.stageCount+':1':
  fieldRound&&fieldRoundEntry.swap?'summoning-prohibited:field-swap:1':
  fieldRound?(fieldRoundEntry.sharedInventory?'summoning-prohibited:field-inventory:1':'summoning-prohibited:field-round:1'):
  boundPreview?'summoning-prohibited:field-preview:1':'summoning-prohibited:single-run:1';
const registered = new Map((fieldRound?[fieldRoundEntry]:saveEntries).map(entry => [entrySaveKey(entry),entry]));
const legacySaves = [...new Set(saveEntries.flatMap(entry => [entrySaveKey(entry),entry.sourceKey].filter(Boolean)))].sort();
const legacyMetadata = [...registered.keys()].map(importMetadataKeys);
const legacyKeys = new Set([
  ...legacySaves.flatMap(key => [key,key+':home']),
  ...legacyMetadata.flatMap(keys => Object.values(keys)),
]);
// Re-imports can leave a sealed selected backup even when the journal is gone.
function isLegacyKey(key) {
  if (legacyKeys.has(key)) return true;
  const suffix = /:v03-import-2:[a-f0-9]{64}$/.exec(key);
  return !!suffix && legacyMetadata.some(({backupKey}) => key.slice(0,suffix.index)===backupKey);
}

const purgeMarker = /^p1([A-Za-z0-9+/]{22})([A-Za-z0-9+/]{22})$/;
// A 16-byte base64 digest cannot end with a zero character.
const emptyLegacySuffix = '0000000000000000000000';
const sameLegacy = (a,b) => a.length===b.length && a.every(([key,value],i) => key===b[i][0] && value===b[i][1]);

// Each marker authorizes the exact remaining suffix before and after one
// deletion. A restart can distinguish both sides without storing any old bytes.
async function legacySuffixes(rows) {
  const encoder=new TextEncoder(), suffixes=Array(rows.length+1);
  let next=emptyLegacySuffix;
  suffixes[rows.length]=next;
  for(let i=rows.length-1;i>=0;i--) {
    const payload=encoder.encode(JSON.stringify([...rows[i],next]));
    const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',payload),0,16);
    next=btoa(String.fromCharCode(...hash)).slice(0,22);
    suffixes[i]=next;
  }
  return suffixes;
}

const empty = () => ({version:1,revision:0,active:null,records:{}});
const missing = {rawSave:null,homeMode:null};
const validSnapshot = row => typeof row?.rawSave==='string' && row.rawSave.length>0 &&
  [null,'saved','idle'].includes(row.homeMode);
const corrupt = () => ({status:'corrupt',error:'本地存档无法核对。原存档已保留，请重新读取。'});
const conflict = () => ({status:'conflict-active',error:'其他标签页已更新对局，请重新读取。'});
const cleanupRequired = () => ({status:'cleanup-required',error:'开始前需要确认清空旧进度。'});

function terminal(view) {
  return view.phase==='failed' || (view.phase==='complete' &&
    !['awaitingTransition','resupply','falseEnding'].includes(view.campaignStatus) &&
    !view.actions?.some(action => action.type==='transition' && action.args?.mode!=='restart'));
}

function recordMode(entry) {
  return entry.room || entry.campaign ? null : 'idle';
}

function isRecord(entry,state,view) {
  if (entry.room) return view.run?.phase==='room' &&
    (!state.revision || ['home','withdraw'].includes(state.history.at(-1)?.actionId));
  return (entry.campaign && state.status==='abandoned') || terminal(view);
}

function verified(entry,rawSave) {
  const {engine,profile} = entry.session;
  const state = engine.loadV03Save(rawSave,profile);
  if (!state || (state.profile && state.profile!==profile)) throw new Error('存档未通过当前入口的冷读校验。');
  return {state,view:engine.v03View(state)};
}

// Gameplay uses one localStorage write for ownership, current progress and all
// affected records. Only the legacy purge needs a separate, recoverable phase.
export function createActiveSaveStore({storage,locks}={}) {
  const disk = () => storage ?? globalThis.localStorage;
  const lock = work => withV03SlotLock(ACTIVE_SAVE_KEY,work,{locks});

  // Match withV03SlotPair order, including slots an old page could still create.
  function lockLegacySaves(work,index=0) {
    if (index===legacySaves.length) return work();
    return withV03SlotLock(legacySaves[index],()=>lockLegacySaves(work,index+1),{locks});
  }

  function readLegacy(store) {
    if(boundPreview) return [];
    const keys = new Set(legacyKeys);
    for (let i=0;i<store.length;i++) {
      const key=store.key(i);
      if (key!==null && isLegacyKey(key)) keys.add(key);
    }
    return [...keys].sort().flatMap(key => {
      const value=store.getItem(key);
      return value===null ? [] : [[key,value]];
    });
  }

  function read() {
    const store=disk(),raw=store.getItem(ACTIVE_SAVE_KEY);
    if (raw===null) return {raw,data:empty(),legacy:readLegacy(store)};
    const purge=purgeMarker.exec(raw)?.slice(1);
    if (purge) return {raw,data:empty(),legacy:readLegacy(store),purge};
    let data;
    try { data=JSON.parse(raw); } catch { return corrupt(); }
    if (data?.version!==1 || !Number.isSafeInteger(data.revision) || data.revision<1 ||
        !data.records || typeof data.records!=='object' || Array.isArray(data.records) ||
        (data.active!==null && (!validSnapshot(data.active) || !registered.has(data.active.key) ||
          ![null,'saved'].includes(data.active.homeMode) || !Number.isSafeInteger(data.active.runId) ||
          data.active.runId<1 || data.active.runId>data.revision)) ||
        Object.entries(data.records).some(([key,row]) => !registered.has(key) || !validSnapshot(row) ||
          row.homeMode!==recordMode(registered.get(key)) || (row.report!==undefined && typeof row.report!=='string'))) {
      return corrupt();
    }
    return {raw,data,legacy:[]};
  }

  function inspect() {
    try { return read(); }
    catch (err) {
      return {status:'storage-unavailable',error:formatV03StorageError(err,'无法读取本地存档，请重新读取。')};
    }
  }

  async function purgeLegacy(expected,{renewScope=false}={}) {
    return lock(() => lockLegacySaves(async () => {
      const current=inspect();
      if (current.status) return current;
      if (current.raw!==expected.raw || !sameLegacy(current.legacy,expected.legacy)) return conflict();
      if (!current.legacy.length && !current.purge) return {status:'ok'};
      const store=disk(),rows=current.legacy;
      const suffixes=await legacySuffixes(rows);
      if (store.getItem(ACTIVE_SAVE_KEY)!==current.raw || !sameLegacy(readLegacy(store),rows)) return conflict();
      if (current.purge && !current.purge.includes(suffixes[0]) && !renewScope) {
        return {status:'legacy-changed',current};
      }
      let marker=current.raw,removed=0,started=false;
      function checkMarker() {
        if (store.getItem(ACTIVE_SAVE_KEY)!==marker) throw new Error('清理期间存档已变化。');
      }
      function moveMarker(next) {
        checkMarker();
        if (marker===next) return;
        if (next===null) store.removeItem(ACTIVE_SAVE_KEY);
        else store.setItem(ACTIVE_SAVE_KEY,next);
        marker=next;
      }
      const stepMarker=i=>'p1'+suffixes[i]+suffixes[i+1];
      try {
        for (const [i,[key,value]] of rows.entries()) {
          moveMarker(stepMarker(i));
          started=true;
          if (store.getItem(key)!==value) throw new Error('旧进度已变化。');
          store.removeItem(key);
          removed++;
        }
        if (readLegacy(store).length) throw new Error('旧进度已变化。');
        moveMarker(JSON.stringify({...empty(),revision:1}));
        return {status:'ok'};
      } catch (err) {
        if (started) {
          try {
            // Roll back in reverse order so every intermediate state is still
            // a suffix the marker can verify. Only bytes held in RAM are used.
            for (let i=removed-1;i>=0;i--) {
              const [key,value]=rows[i];
              moveMarker(stepMarker(i));
              if (store.getItem(key)!==null) throw new Error('旧进度已变化。');
              store.setItem(key,value);
            }
            moveMarker(current.raw);
          } catch {
            return {status:'write-failed',error:'旧进度清理中断。请重新读取后继续清理。',rawError:err};
          }
        }
        return {status:'write-failed',error:'未能完成旧进度清理。请重新读取后重试。',rawError:err};
      }
    }));
  }

  function forEntry(entry) {
    const key=entrySaveKey(entry),{saveKey,homeKey,engine}=entry.session;
    let expected;
    let snapshot=missing;
    const status = current => current.status ?? ((current.purge || current.legacy.length) ? 'cleanup-required' : null);
    function select(current) {
      const active=current.data.active;
      return active?.key===key ? active : current.data.records[key]??missing;
    }

    async function boot(fn) {
      const current=inspect();
      if (status(current)) return current.status ? current : cleanupRequired();
      snapshot=select(current);
      if (snapshot.rawSave!==null && current.data.active?.key!==key) {
        try {
          const {state,view}=verified(entry,snapshot.rawSave);
          if (!isRecord(entry,state,view)) return corrupt();
        } catch { return corrupt(); }
      }
      expected=current;
      return {...await fn(),current};
    }

    async function mutate(operation,approval,fn) {
      const observed=expected;
      return lock(async () => {
        const current=inspect();
        if (current.status) return current;
        if (!observed || current.raw!==observed.raw) return conflict();
        if (status(current)) return cleanupRequired();
        const {data}=current;
        const owner=data.active;
        const foreign=owner && owner.key!==key;
        if (['pause','resume','verify','finish','abandon'].includes(operation) && owner?.key!==key) return conflict();
        if (foreign && (operation==='command' || operation==='reset') && approval!==data.revision) {
          return {status:'active-blocked',current};
        }
        if (foreign && approval!==data.revision) return conflict();
        let other;
        if (foreign) {
          try {
            other=await loadRegisteredEntry(registered.get(owner.key));
          } catch { return corrupt(); }
        }
        snapshot=select(current);

        function persist(update) {
          try {
            const rawSave=update.rawSave===undefined ? snapshot.rawSave : update.rawSave;
            const homeMode=update.homeMode===undefined ? snapshot.homeMode : update.homeMode;
            const candidate=verified(entry,rawSave);
            const records={...data.records};
            const revision=data.revision+1;
            let active=owner;

            function record(item,id,result,raw) {
              if (!isRecord(item,result.state,result.view)) throw new Error('这局仍有未确认的进度。');
              records[id]={rawSave:raw,homeMode:recordMode(item)};
            }

            function release(item,previous,abandon=false) {
              const prior=verified(item,previous.rawSave),id=previous.key;
              if (terminal(prior.view) && !item.room) {
                record(item,id,prior,previous.rawSave);
              } else if (abandon && (item.room || item.campaign)) {
                const revision=prior.view.revision;
                const command=item.room ? {type:'run',actionId:'withdraw',args:{},revision} :
                  {type:'withdraw',actionId:'withdraw-run',args:{},revision};
                const next=item.session.engine.v03Dispatch(prior.state,command);
                if (!next.ok) throw new Error('无法保存当前入口的已获进度。');
                const raw=JSON.stringify(next.state);
                const previousRecord=records[id];
                const report=item.campaign && previousRecord && (previousRecord.report ??
                  (terminal(verified(item,previousRecord.rawSave).view) ? previousRecord.rawSave : null));
                record(item,id,verified(item,raw),raw);
                if (item.campaign && report) records[id].report=report;
              } else if (!abandon) {
                throw new Error('请先确认结案，再结束本轮。');
              }
            }

            if (operation==='finish' || operation==='abandon') {
              if (owner?.key!==key) throw new Error('这局已离开活跃存档。');
              release(entry,owner,operation==='abandon');
              active=null;
            } else if (operation==='command' && isRecord(entry,candidate.state,candidate.view)) {
              // Rooms release on the confirmed home command. Four-case runs
              // release after the confirmed final return or end of the ending.
              if (entry.room || candidate.view.campaignStatus==='finished') {
                record(entry,key,candidate,rawSave);
                active=foreign ? owner : null;
              } else {
                active={key,rawSave,homeMode,runId:owner?.key===key ? owner.runId : revision};
              }
            } else {
              if (foreign) release(other,owner,true);
              if (owner?.key===key && (operation==='reset' ||
                  (entry.campaign && candidate.state.runNumber!==JSON.parse(owner.rawSave).runNumber))) {
                const prior=verified(entry,owner.rawSave);
                if (terminal(prior.view)) record(entry,key,prior,owner.rawSave);
              }
              active={key,rawSave,homeMode,runId:owner?.key===key && operation!=='reset' ? owner.runId : revision};
            }

            const dataNext={version:1,revision,active,records};
            const raw=JSON.stringify(dataNext);
            if (disk().getItem(ACTIVE_SAVE_KEY)!==current.raw) return {ok:false,error:conflict().error};
            disk().setItem(ACTIVE_SAVE_KEY,raw);
            expected={raw,data:dataNext,legacy:[]};
            return {ok:true};
          } catch (err) {
            return {ok:false,rolledBack:true,partialWrite:false,
              error:formatV03StorageError(err,err?.message||'保存失败，原对局仍可继续。'),rawError:err};
          }
        }
        return fn(persist);
      });
    }

    const persistence={
      storage:{getItem(name) { return name===saveKey ? snapshot.rawSave : name===homeKey ? snapshot.homeMode : null; }},
      boot,mutate,
    };
    return {slot:entry.session.createSlot({persistence,locks}),current:()=>expected};
  }

  return {inspect,purgeLegacy,forEntry};
}

export const activeEntry = current => registered.get(current?.data?.active?.key)??null;
