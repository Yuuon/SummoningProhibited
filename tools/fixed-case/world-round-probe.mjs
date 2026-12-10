import {createFixedRoomSession} from './room.mjs';

// Exercise the same isolated slot in Node and in a browser. The runner owns
// the storage, reviewed reader, pack transport, and page reloads.
export function createWorldRoundProbe(data,{storage,locks,readPack,digestPack,worldReader,
  createRoom=createFixedRoomSession}) {
  let room, slot, outcome, lastSubmission, writes, reads, draws, worldReaderUses;
  const instrumentedStorage = {
    getItem: key => storage.getItem(key),
    setItem(key,value) { writes++; storage.setItem(key,value); },
    removeItem(key) { writes++; storage.removeItem(key); },
  };
  function snapshot() {
    return [storage.getItem(room.saveKey),storage.getItem(room.homeKey),writes];
  }
  function summarize(result) {
    const {status,saveStatus,readOnly,state,rawView,reason,rawError,error} = result;
    return {status,saveStatus,readOnly,state,view:rawView,reason,packError:rawError?.code,error};
  }
  return {
    async open({name='round',version,seed,fault,restore}={}) {
      writes=0;
      reads=[];
      draws=0;
      worldReaderUses=0;
      const config = version ? data.previousConfigs.find(room=>room.version===version) : data.config;
      const previousConfigs = version ? [] : data.previousConfigs;
      const explorationReadersByRoom = new Map(worldReader ? [
        [data.config.version,new Map([[data.readerVersion,pack=>{
          worldReaderUses++;
          return worldReader(pack);
        }]])],
      ] : []);
      room = await createRoom({config,previousConfigs,manifest:data.manifest,
        storage:instrumentedStorage,locks,slot:name,digestPack,explorationReadersByRoom,
        drawSeed() {
          draws++;
          if (seed===undefined || draws!==1) throw new Error('Unexpected room entropy');
          return seed;
        },
        readPack(path) {
          reads.push(path);
          return readPack(path,fault?.path===path ? fault.kind : undefined);
        },
      });
      if (restore) {
        storage.setItem(room.saveKey,restore[0]);
        if (restore[1]!==null) storage.setItem(room.homeKey,restore[1]);
      }
      slot = room.createSlot();
      outcome = await slot.boot();
      return summarize(outcome);
    },
    async send(id,args) {
      const view = outcome.rawView;
      const action = args===undefined ? view.actions.find(action=>action.enabled && action.id===id) : {type:'run',args};
      if (!action) throw new Error('Action unavailable in public view: '+id);
      const command = {type:action.type,actionId:id,args:action.args,revision:view.revision};
      if (snapshot()[0]===null) {
        outcome = await slot.resetRun({seed:{firstCommand:command}});
      } else {
        const {expectedRawSave,expectedHomeMode} = slot.getSnapshotMeta();
        lastSubmission = {sourceRevision:command.revision,sourceRawSave:expectedRawSave,
          sourceHomeMode:expectedHomeMode,buildCommand:()=>command};
        outcome = await slot.commitCommand(lastSubmission);
      }
      return summarize(outcome);
    },
    async repeat() {
      return summarize(await slot.commitCommand(lastSubmission));
    },
    stats: () => ({snapshot:snapshot(),reads:[...reads],draws,worldReaderUses}),
  };
}
