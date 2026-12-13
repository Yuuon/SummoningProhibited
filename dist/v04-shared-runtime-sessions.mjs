import {sceneImageURL} from './scene-assets.mjs';
import * as expedition from './v03-engine.mjs';
import {createV03Engine} from './v03-engine.mjs';
import {createSystemExploration} from './system-exploration.mjs';
import expeditionPack from './v04-expedition-case.mjs';
import justicePack from './v04-desire-justice-case.mjs';
import {parseSnapshot} from './v1-save-json.mjs';
import {migrateDesireS3Save} from './v04-desire-save-migration.mjs';
import {createV03SlotCoordinator} from './v03-storage.mjs';
import {V04_CAMPAIGN_PROFILES} from './v04-campaign.mjs';
import {createConvertedCampaignEngine,migrateV04CampaignSave} from './v04-campaign-save-migration.mjs';
import {desireAccountRuntimePack} from './v04-desire-account-runtime-case.mjs';

import {createReformCheckpointReader} from './v1-reform-checkpoint.mjs';
import {createRun as createOpening,saveKeyForProfile} from './game.mjs';
import {prototypeExpeditionRuntime,prototypeSourceKey} from './v1-prototype-expedition.mjs';

const namespace = 'summoning-prototype-runtime';
const standalone = createV03Engine(desireAccountRuntimePack);
const {v04Review:reviewCampaign,...campaignMethods} = createConvertedCampaignEngine();
const campaign = {...campaignMethods,review:reviewCampaign};

function session(path,profile,executor,createRun,saveKey=namespace+':'+path+':'+profile) {
  const engine = Object.freeze({...executor,
    createV03Run:seed => executor.createV03Run(seed,profile),
    loadV03Save:raw => executor.loadV03Save(raw,profile),
  });
  const homeKey = saveKey+':home';
  return Object.freeze({saveKey,homeKey,profile,engine,
    createSlot:options => createV03SlotCoordinator({
      ...options,saveKey,homeKey,profile,engine,createRun,initializeOnBoot:false,requireSourceSnapshot:true,
    }),
  });
}

export const catalogSaveKey = id => namespace+':catalog:'+id;

export function validateCatalogPack(pack) {
  if (![pack.profile,pack.configId,pack.version].every(value=>typeof value==='string' && value.trim())) throw new TypeError('案包缺少配置或版本标识。');
  for (const node of pack.nodes) {
    if (node.image != null && node.image !== '' && !sceneImageURL(node.image)) {
      throw new TypeError('案包「'+pack.id+'」地点「'+node.id+'」的图片须位于项目 assets 目录。');
    }
  }
}

export function catalogSession(pack,fixedBinding) {
  validateCatalogPack(pack);
  const engine=pack.world ? createSystemExploration(pack,{fixedBinding,allowHistoricalItemExpiry:!fixedBinding}) : createV03Engine(pack);
  return session('catalog',pack.profile,engine,undefined,catalogSaveKey(pack.id));
}

export const desireRuntimeSession = {
  ...session('case:desire',desireAccountRuntimePack.profile,standalone),convert:migrateDesireS3Save,
};

// These source slots already run authored packs on the common command engine.
// Its released reader validates the command ledger and any supported stage upgrade.
function nativeSession(path,profile,executor) {
  const shared = session(path,profile,executor);
  function convert(original) {
    const parsed = parseSnapshot(original,{allowFractions:true});
    if (!parsed.ok) return parsed;
    const state = shared.engine.loadV03Save(parsed.value);
    if (!state) return {ok:false,code:'invalidHistoryOrProfile'};
    return {ok:true,state,raw:JSON.stringify(state)};
  }
  return {...shared,convert};
}

export const expeditionSessions = [
  ...expedition.V03_PROFILES.map(profile => nativeSession('case:expedition',profile,expedition)),
  nativeSession('case:expedition',expeditionPack.profile,createV03Engine(expeditionPack)),
];
export const justiceDesireSession = nativeSession('case:desire',justicePack.profile,createV03Engine(justicePack));

export const prototypeRuntimeSession = {
  ...session('case:clock','prototype',{...prototypeExpeditionRuntime,createV03Run:seed=>prototypeExpeditionRuntime.createV03Run(seed)},
    (_engine,seed,_profile,previous) => prototypeExpeditionRuntime.createV03Run(seed,previous?.wallet)),
  // At the handoff, the clock case moves under first.
  replaySeed:state => (state.first ?? state).seed,
  convert:(rawSave,homeMode) => prototypeExpeditionRuntime.convert({saveKey:prototypeSourceKey,rawSave,homeMode}),
};

export function campaignRuntimeSessionForProfile(profile) {
  if (!V04_CAMPAIGN_PROFILES.includes(profile)) return null;
  return {...session('campaign',profile,campaign),convert:raw => migrateV04CampaignSave(raw,profile)};
}

export function reformRuntimeSessionForProfile(profile) {
  const reader = createReformCheckpointReader(profile);
  if (!reader) return null;
  const saveKey = saveKeyForProfile(profile);
  const convert = (rawSave,homeMode) => reader.convert({saveKey,rawSave,homeMode});
  function start(seed,wallet=0) {
    const proof = convert(JSON.stringify(createOpening(seed,wallet,profile)),null);
    if (!proof.ok) throw new Error('无法核对新一轮初态。');
    return proof.state;
  }
  const executor = {createV03Run:seed => start(seed),loadV03Save:reader.load,
    v03Dispatch:reader.advance,v03View:reader.view,review:reader.review,reviewField:reader.reviewField};
  return {...session('case:reform',profile,executor,(_engine,seed,_profile,previous) => start(seed,previous?.wallet)),convert};
}
