import publishedConfig from './run-config.json' with {type:'json'};
import proposedConfig from './run-config-v2.json' with {type:'json'};
import {readCatalogPack} from './runtime-entries.mjs';
import expedition from './v04-expedition-case.mjs';
import housing from './v04-desire-justice-case.mjs';
import {desireAccountRuntimePack as deed} from './v04-desire-account-runtime-case.mjs';
import {createRoomEngine} from './run-engine.mjs';
import {createV03SlotCoordinator} from './v03-storage.mjs';

// Compatibility bindings for authored content predating the JSON catalog.
const published = new Map([['expedition=self-interested',expedition],['desire=justice',housing],['desire=self-interested',deed]]);
export async function roomSession({preview=false,saveKey=preview?'summoning-prototype-runtime:room:script-pool-preview':'summoning-prototype-runtime:room',
  version,drawSeed}={}) {
  const local = preview ? await import('./run-pool-preview.mjs') : null;
  const config = local ? {...publishedConfig,...local.previewConfig} : publishedConfig;
  const proposed = !preview && version===proposedConfig.version;
  if (!proposed && version!==undefined && version!==config.version) throw new TypeError('无效的房间配置版本。');
  const packs = new Map();
  for (const [ref,row] of Object.entries(config.cases)) {
    const pack=row.catalog ? await readCatalogPack(row.catalog) : published.get(row.builtin) ?? local?.previewBuiltins.get(row.builtin);
    if (!pack) throw new TypeError('未找到整轮案包：'+ref);
    packs.set(ref,pack);
  }
  const engine=createRoomEngine(config,packs,{drawSeed});
  if (!proposed) return createRoomSession(engine,{preview,saveKey});
  const nextConfig={...config,version:proposedConfig.version,itinerary:{...config.itinerary,...proposedConfig.itinerary}};
  const next=createRoomEngine(nextConfig,packs,{drawSeed});
  return createVersionedRoomSession(nextConfig.version,[[config.version,engine],[nextConfig.version,next]],{preview,saveKey});
}

function savedVersion(raw) {
  try { return (typeof raw==='string'?JSON.parse(raw):raw)?.version; }
  catch { return undefined; }
}

// Only a missing slot creates the selected version. Each loaded state retains
// its own reader, planner and command ledger through subsequent room actions.
export function createVersionedRoomSession(version,entries,options) {
  const readers = new Map(entries);
  if (!readers.get(version) || readers.size!==entries.length) throw new TypeError('房间读档版本缺失或重复。');
  const reader = state => readers.get(state.version);
  // A factory is resolved from the snapshot selected by the isolated slot's coordinator.
  const deferred = entries.some(([,entry])=>typeof entry==='function') ? {
    prepareSave(raw) {
      const selected = raw===null ? version : savedVersion(raw);
      const factory = readers.get(selected);
      if (typeof factory==='function') return factory().then(engine=>{readers.set(selected,engine);});
    },
  } : {};
  return createRoomSession({
    ...deferred,
    createV03Run:()=>readers.get(version).createV03Run(),
    loadV03Save:raw=>readers.get(savedVersion(raw))?.loadV03Save?.(raw)??null,
    invalidSaveMessage(raw) {
      const storedVersion = savedVersion(raw);
      if (typeof storedVersion==='string' && !readers.has(storedVersion))
        return `不支持房间存档版本 ${JSON.stringify(storedVersion)}，已保留原存档。`;
    },
    v03View:state=>reader(state).v03View(state),
    v03Dispatch:(state,command)=>reader(state).v03Dispatch(state,command),
    review:(state,revision)=>reader(state).review(state,revision),
    reviewField:state=>reader(state).reviewField(state),
  },options);
}

export function createRoomSession(engine,{preview=false,saveKey}) {
  const homeKey=saveKey+':home';
  return {engine,saveKey,homeKey,createSlot:opts=>createV03SlotCoordinator({...opts,engine,saveKey,homeKey,
    initializeOnBoot:false,requireSourceSnapshot:true,
    createRun:(_engine,request,_profile,previous)=>{
      if (previous && (!preview || opts?.persistence)) throw new Error('请从已有房间存档继续。');
      const state=engine.createV03Run();
      if (!request?.firstCommand) return state;
      const result=engine.v03Dispatch(state,request.firstCommand);
      if (!result.ok) throw new Error(result.reason.text);
      return result.state;
    }})};
}
