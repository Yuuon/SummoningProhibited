import publishedConfig from './run-config.json' with {type:'json'};
import rules from './run-pool-rules.json' with {type:'json'};
import {localRoomRows,readCatalogPack} from './runtime-entries.mjs';
import {validateCatalogPack} from './v04-shared-runtime-sessions.mjs';
import {sameJSON} from './v03-engine.mjs';
import {fieldRoundConfig,isFieldRoundVersion,sha256} from './run-field-case.mjs';
import expedition from './v04-expedition-case.mjs';
import housing from './v04-desire-justice-case.mjs';
import {desireAccountRuntimePack as deed} from './v04-desire-account-runtime-case.mjs';
import {createRoomEngine} from './run-engine.mjs';
import {createV03SlotCoordinator} from './v03-storage.mjs';

// Compatibility bindings for authored content predating the JSON catalog.
const published = new Map([['expedition=self-interested',expedition],['desire=justice',housing],['desire=self-interested',deed]]);

async function loadFieldRoom(config) {
  if (!isFieldRoundVersion(config.version)) throw new TypeError('未知的房间配置。');
  const rows=localRoomRows(config);
  if (!sameJSON(await fieldRoundConfig(rows,rules),config)) throw new TypeError('现场房间配置与登记不符。');
  const {createFixedPackLoader}=await import('./fixed-pack.mjs');
  const loadPack=createFixedPackLoader({
    manifest:rows.map(row=>row.binding),sha256,
    async readPack(path) {
      const response=await fetch(new URL(path,import.meta.url),{cache:'no-store',redirect:'error',mode:'same-origin'});
      if (!response.ok) throw new TypeError('无法读取房间案包。');
      return new Uint8Array(await response.arrayBuffer());
    },
  });
  const packs=new Map(),bindings=new Map();
  for (const {id,binding} of rows) {
    const {pack}=await loadPack(binding);
    validateCatalogPack(pack);
    packs.set(id,pack);
    bindings.set(id,binding);
  }
  return createRoomEngine(config,packs,bindings);
}

async function loadPublishedRoom(config,local) {
  const packs = new Map();
  for (const [ref,row] of Object.entries(config.cases)) {
    const pack=row.catalog ? await readCatalogPack(row.catalog) : published.get(row.builtin) ?? local?.previewBuiltins.get(row.builtin);
    if (!pack) throw new TypeError('未找到整轮案包：'+ref);
    packs.set(ref,pack);
  }
  return createRoomEngine(config,packs);
}

export async function roomSession({preview=false,saveKey=preview?'summoning-prototype-runtime:room:script-pool-preview':'summoning-prototype-runtime:room'}={}) {
  const local = preview ? await import('./run-pool-preview.mjs') : null;
  const config = local?.previewConfig ?? publishedConfig;
  // Only a bound round can replace the published itinerary on localhost.
  // A registration may never reuse the original room save version.
  const fieldRound=!preview && (config.version!=='room-field-1'||config.itinerary?.mode==='script-pool'||
    Object.values(config.cases).some(row=>row.scriptId!==undefined));
  const engine=fieldRound ? await loadFieldRoom(config) : await loadPublishedRoom(config,local);
  const homeKey=saveKey+':home';
  return {engine,saveKey,homeKey,fieldRound,createSlot:opts=>createV03SlotCoordinator({...opts,engine,saveKey,homeKey,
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
