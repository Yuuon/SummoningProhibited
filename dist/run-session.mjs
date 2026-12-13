import publishedConfig from './run-config.json' with {type:'json'};
import {readCatalogPack} from './runtime-entries.mjs';
import expedition from './v04-expedition-case.mjs';
import housing from './v04-desire-justice-case.mjs';
import {desireAccountRuntimePack as deed} from './v04-desire-account-runtime-case.mjs';
import {fieldRoundConfig} from './run-field-case.mjs';
import {createRoomEngine} from './run-engine.mjs';
import {createV03SlotCoordinator} from './v03-storage.mjs';

// Compatibility bindings for authored content predating the JSON catalog.
const published = new Map([['expedition=self-interested',expedition],['desire=justice',housing],['desire=self-interested',deed]]);
export async function roomSession({preview=false,fieldRows=null,saveKey=preview?'summoning-prototype-runtime:room:script-pool-preview':'summoning-prototype-runtime:room'}={}) {
  const local = preview ? await import('./run-pool-preview.mjs') : null;
  if(fieldRows&&(preview||saveKey==='summoning-prototype-runtime:room')) throw new TypeError('试点需要独立房间。');
  const bindings=fieldRows&&new Map(fieldRows.map(row=>[row.id,row.binding]));
  const config = fieldRows ? await fieldRoundConfig(fieldRows,publishedConfig) : local ? {...publishedConfig,...local.previewConfig} : publishedConfig;
  const packs = new Map();
  for (const [ref,row] of Object.entries(config.cases)) {
    const pack=row.catalog ? await readCatalogPack(row.catalog,!!config.swapTool) : published.get(row.builtin) ?? local?.previewBuiltins.get(row.builtin);
    if (!pack) throw new TypeError('未找到整轮案包：'+ref);
    packs.set(ref,pack);
  }
  const engine=createRoomEngine(config,packs,bindings);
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
