import publishedConfig from './run-config.json' with {type:'json'};
import rules from './run-pool-rules.json' with {type:'json'};
import {localRoomRows,readCatalogPack} from './runtime-entries.mjs';
import {validateCatalogPack} from './v04-shared-runtime-sessions.mjs';
import {sameJSON} from './v03-engine.mjs';
import {fieldRoundConfig,isFieldRoundVersion,sha256} from './run-field-case.mjs';
import expedition from './v04-expedition-case.mjs';
import housing,{roomFieldControl} from './v04-desire-justice-case.mjs';
import {desireAccountRuntimePack as deed,roomFieldControl as deedControl} from './v04-desire-account-runtime-case.mjs';
import {gauge,gaugeExchangePoints,reformPack} from './v04-reform-case.mjs';
import lost,{roomFieldControl as lostControl} from './v04-lost-case.mjs';
import {createRoomEngine} from './run-engine.mjs';
import {createV03SlotCoordinator} from './v03-storage.mjs';

// Pin the published draw order and source identities independently of the
// replaceable JSON (local fixed rounds supply their own file).
const published = [
  {ref:'war-field',builtin:'expedition=self-interested',scriptId:'war.r05',category:'standard',
    pack:expedition,configId:'expedition-self-interested-s1',version:'v04-expedition-s1'},
  {ref:'market-deed',builtin:'desire=self-interested',scriptId:'desire.r05',category:'abnormal',
    pack:deed,fieldControl:deedControl,configId:'desire-account-runtime-slice',version:'v04-desire-account-runtime-slice-6'},
  {ref:'market-housing',builtin:'desire=justice',scriptId:'desire.r04',category:'abnormal',
    pack:housing,fieldControl:roomFieldControl,configId:'desire-justice-s1',version:'v04-desire-justice-s1'},
  {ref:'reform-justice',builtin:'reform=justice',scriptId:'reform.r04',category:'standard',
    pack:reformPack('justice'),configId:'reform-v04-justice',version:'v04-reform-s1'},
  {ref:'lost-justice',builtin:'lost=justice',scriptId:'lost.r04',category:'abnormal',
    pack:lost,fieldControl:lostControl,configId:'lost-justice-s1',version:'v04-lost-justice-s1'},
];

// Historical draws must not follow changes to the published order or chances.
const previousRoom=Object.freeze({version:'room-field-1',itinerary:Object.freeze({
  regular:Object.freeze(['war-field','market-deed','market-housing'].map(caseRef=>Object.freeze({caseRef,weight:1}))),
  chaos:Object.freeze([]),chaosChances:Object.freeze([0,0,.16,.24,.32]),
  avoidConsecutiveChaos:true,replacements:Object.freeze([]),
})});

export function publishedRoomConfig() {
  const cases=Object.fromEntries(published.map(({ref,builtin,scriptId,category})=>[ref,{builtin,scriptId,category}]));
  const regular=published.map(({ref})=>({caseRef:ref,weight:1}));
  return {version:'room-script-pool-1',cases,
    itinerary:{mode:'script-pool',regular,chaos:[],chaosChances:[0,0,.16,.24,.32],avoidConsecutiveChaos:true,replacements:[]},
    ...structuredClone(rules),exchangePoints:{[gauge.itemId]:gaugeExchangePoints}};
}

function loadPublishedRoom(config) {
  if (!sameJSON(config,publishedRoomConfig())) throw new TypeError('未知的房间配置。');
  const packs=new Map();
  for (const {ref,builtin,pack,configId,version,fieldControl} of published) {
    if (pack.id+'='+pack.profile!==builtin || pack.configId!==configId || pack.version!==version)
      throw new TypeError('房间案包身份与登记不符：'+ref);
    packs.set(ref,fieldControl ? {...pack,fieldControl} : pack);
  }
  return createRoomEngine(config,packs,null,{previousRoom});
}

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

async function loadPreviewRoom() {
  const {previewConfig:config,previewBuiltins}=await import('./run-pool-preview.mjs');
  const builtins=new Map(published.map(({builtin,pack})=>[builtin,pack]));
  const packs = new Map();
  for (const [ref,row] of Object.entries(config.cases)) {
    const pack=row.catalog ? await readCatalogPack(row.catalog) : previewBuiltins.get(row.builtin) ?? builtins.get(row.builtin);
    if (!pack) throw new TypeError('未找到整轮案包：'+ref);
    packs.set(ref,pack);
  }
  return createRoomEngine(config,packs);
}

export async function roomSession({preview=false,saveKey=preview?'summoning-prototype-runtime:room:script-pool-preview':'summoning-prototype-runtime:room'}={}) {
  const fieldRound=!preview && isFieldRoundVersion(publishedConfig.version);
  const engine=preview ? await loadPreviewRoom() :
    fieldRound ? await loadFieldRoom(publishedConfig) : loadPublishedRoom(publishedConfig);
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
