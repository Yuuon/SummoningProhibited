import publishedConfig from './run-config.json' with {type:'json'};
import manifest from './room-manifest.json' with {type:'json'};
import {publishedRoomConfig} from './room-manifest.mjs';
import {createFixedPackLoader,roomActionBinding} from './fixed-pack.mjs';
import rules from './run-pool-rules.json' with {type:'json'};
import {localRoomRows,readCatalogPack} from './runtime-entries.mjs';
import {validateCatalogPack} from './v04-shared-runtime-sessions.mjs';
import {sameJSON} from './v03-engine.mjs';
import {fieldRoundConfig,isFieldRoundVersion,sha256} from './run-field-case.mjs';
import expedition from './v04-expedition-case.mjs';
import housing,{roomFieldControl} from './v04-desire-justice-case.mjs';
import {desireAccountRuntimePack as deed,roomFieldControl as deedControl} from './v04-desire-account-runtime-case.mjs';
import {reformProfiles,reformPack} from './v04-reform-case.mjs';
import lost,{roomFieldControl as lostControl} from './v04-lost-case.mjs';
import {createRoomEngine} from './run-engine.mjs';
import {createV03SlotCoordinator} from './v03-storage.mjs';

export {publishedRoomConfig};

// Static providers expose their own identities and optional room capability.
// Neither a module specifier nor an executor can be supplied by the manifest.
function builtinProviders() {
  const providers=new Map();
  function register(pack,fieldControl) {
    const key=pack.id+'='+pack.profile;
    if(typeof pack.id!=='string'||typeof pack.profile!=='string'||providers.has(key))
      throw new TypeError('房间案包身份与登记不符：'+key);
    providers.set(key,{pack,fieldControl});
  }
  register(deed,deedControl);
  register(expedition);
  register(housing,roomFieldControl);
  register(lost,lostControl);
  for(const profile of reformProfiles) register(reformPack(profile));
  return providers;
}

// Historical draws must not follow changes to the published order or chances.
const previousRoom=Object.freeze({version:'room-field-1',itinerary:Object.freeze({
  regular:Object.freeze(['war-field','market-deed','market-housing'].map(caseRef=>Object.freeze({caseRef,weight:1}))),
  chaos:Object.freeze([]),chaosChances:Object.freeze([0,0,.16,.24,.32]),
  avoidConsecutiveChaos:true,replacements:Object.freeze([]),
})});

async function readPack(path) {
  const response=await fetch(new URL(path,import.meta.url),{cache:'no-store',redirect:'error',mode:'same-origin'});
  if(!response.ok) throw new TypeError('无法读取房间案包。');
  return new Uint8Array(await response.arrayBuffer());
}

export function resolvePublishedProviders(source,expected) {
  const providers=builtinProviders(),packs=new Map(),bindings=new Map();
  const ids=new Set([...providers.values()].map(({pack})=>pack.id));
  const configs=new Set([...providers.values()].map(({pack})=>pack.configId));
  for(const {ref,builtin,configId,version} of source.cases) {
    const {binding}=expected.cases[ref];
    if(binding) {
      if(ids.has(ref)||roomActionBinding(binding)&&configs.has(binding.configId))
        throw new TypeError('房间案包身份冲突：'+ref);
      bindings.set(ref,binding);
      continue;
    }
    const {pack,fieldControl}=providers.get(builtin)??{};
    if(!pack||pack.configId!==configId||pack.version!==version||pack.contractVersion!=='0.4'||
       !Array.isArray(pack.actions)||Object.hasOwn(pack,'world')||Object.hasOwn(pack,'fieldControl'))
      throw new TypeError('房间案包身份与登记不符：'+ref);
    packs.set(ref,fieldControl?{...pack,fieldControl}:pack);
  }
  return {packs,bindings};
}

async function loadPublishedRoom(config) {
  const expected=publishedRoomConfig();
  if(!sameJSON(config,expected)) throw new TypeError('未知的房间配置。');
  const {packs,bindings}=resolvePublishedProviders(manifest,expected);
  if(!bindings.size) {
    const historical=previousRoom.itinerary.regular.every(({caseRef})=>packs.has(caseRef));
    return createRoomEngine(expected,packs,null,historical?{previousRoom}:undefined);
  }
  const manifestHash=await sha256(new TextEncoder().encode(JSON.stringify(manifest)));
  const load=createFixedPackLoader({manifest:[...bindings.values()],sha256,readPack,room:true});
  for(const [ref,binding] of bindings) {
    const {pack}=await load(binding);
    validateCatalogPack(pack);
    packs.set(ref,pack);
  }
  return createRoomEngine(expected,packs,null,{publishedBindings:bindings,manifestHash});
}

async function loadFieldRoom(config) {
  if (!isFieldRoundVersion(config.version)) throw new TypeError('未知的房间配置。');
  const rows=localRoomRows(config);
  if (!sameJSON(await fieldRoundConfig(rows,rules),config)) throw new TypeError('现场房间配置与登记不符。');
  const loadPack=createFixedPackLoader({manifest:rows.map(row=>row.binding),sha256,readPack});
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
  const builtins=builtinProviders();
  const packs = new Map();
  for (const [ref,row] of Object.entries(config.cases)) {
    const pack=row.catalog ? await readCatalogPack(row.catalog) : previewBuiltins.get(row.builtin) ?? builtins.get(row.builtin)?.pack;
    if (!pack) throw new TypeError('未找到整轮案包：'+ref);
    packs.set(ref,pack);
  }
  return createRoomEngine(config,packs);
}

export async function roomSession({preview=false,saveKey=preview?'summoning-prototype-runtime:room:script-pool-preview':'summoning-prototype-runtime:room'}={}) {
  const fieldRound=!preview && isFieldRoundVersion(publishedConfig.version);
  const engine=preview ? await loadPreviewRoom() :
    fieldRound ? await loadFieldRoom(publishedConfig) : await loadPublishedRoom(publishedConfig);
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
