import publishedConfig from './run-config.json' with {type:'json'};
import {readCatalogPack,localRoomRows} from './runtime-entries.mjs';
import {validateCatalogPack} from './v04-shared-runtime-sessions.mjs';
import {sameJSON} from './v03-engine.mjs';
import expedition from './v04-expedition-case.mjs';
import housing from './v04-desire-justice-case.mjs';
import {desireAccountRuntimePack as deed} from './v04-desire-account-runtime-case.mjs';
import {fieldRoundConfig} from './run-field-case.mjs';
import {createRoomEngine} from './run-engine.mjs';
import {createV03SlotCoordinator} from './v03-storage.mjs';

// Compatibility bindings for authored content predating the JSON catalog.
const published = new Map([['expedition=self-interested',expedition],['desire=justice',housing],['desire=self-interested',deed]]);

async function localRoomLoader(config,rows) {
  // The save version must cover both the itinerary and the ordered bindings.
  if(!sameJSON(await fieldRoundConfig(rows,config),config)) throw new TypeError('现场房间配置与登记不符。');
  const {createFixedPackLoader}=await import('./fixed-pack.mjs');
  return createFixedPackLoader({
    manifest:rows.map(r=>r.binding),
    async readPack(path) {
      const response=await fetch(new URL(path,import.meta.url),{cache:'no-store',redirect:'error',mode:'same-origin'});
      if(!response.ok) throw new TypeError('无法读取房间案包。');
      return new Uint8Array(await response.arrayBuffer());
    },
    async sha256(bytes) {
      const hash=await crypto.subtle.digest('SHA-256',bytes);
      return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
    },
  });
}

export async function roomSession({preview=false,fieldRows=null,saveKey=preview?'summoning-prototype-runtime:room:script-pool-preview':'summoning-prototype-runtime:room'}={}) {
  const local = preview ? await import('./run-pool-preview.mjs') : null;
  if(fieldRows&&(preview||saveKey==='summoning-prototype-runtime:room')) throw new TypeError('试点需要独立房间。');
  const sharedField=!fieldRows&&!preview&&publishedConfig.inventoryMode==='shared-field';
  const rows=sharedField?localRoomRows(publishedConfig):fieldRows;
  const loadPack=sharedField?await localRoomLoader(publishedConfig,rows):null;
  const bindings=rows&&new Map(rows.map(row=>[row.id,row.binding]));
  const config = fieldRows ? await fieldRoundConfig(fieldRows,publishedConfig) : local ? {...publishedConfig,...local.previewConfig} : publishedConfig;
  // A separate legacy pool preview must not inherit the room's field adapter.
  if(local&&publishedConfig.inventoryMode==='shared-field') {
    delete config.inventoryMode;
    delete config.swapTool;
  }
  const packs = new Map();
  for (const [ref,row] of Object.entries(config.cases)) {
    if(loadPack) {
      const {pack}=await loadPack(bindings.get(ref));
      validateCatalogPack(pack);
      packs.set(ref,pack);
      continue;
    }
    const pack=row.catalog ? await readCatalogPack(row.catalog,!!config.swapTool) : published.get(row.builtin) ?? local?.previewBuiltins.get(row.builtin);
    if (!pack) throw new TypeError('未找到整轮案包：'+ref);
    packs.set(ref,pack);
  }
  const engine=createRoomEngine(config,packs,bindings);
  const homeKey=saveKey+':home';
  return {engine,saveKey,homeKey,sharedField,createSlot:opts=>createV03SlotCoordinator({...opts,engine,saveKey,homeKey,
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
