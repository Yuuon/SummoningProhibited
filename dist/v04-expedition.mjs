import {createV03Engine} from './v03-engine.mjs';
import pack from './v04-expedition-case.mjs';

const engine = createV03Engine(pack);
export const V04_EXPEDITION_PROFILES = Object.freeze([pack.profile]);

export function v04ExpeditionSaveKeyForProfile(profile) {
  return profile === pack.profile ? 'summoning-prototype-v04:expedition:'+profile : null;
}

export function createV04ExpeditionRun(seed = 0, profile = pack.profile) {
  if (profile !== pack.profile) throw new RangeError('未开放的 v0.4 征战性格');
  return engine.createV03Run(seed);
}

const supported = s => s?.caseId === pack.id && s.profile === pack.profile &&
  s.version === pack.version && s.configId === pack.configId;

export function v04ExpeditionView(state) {
  if (!supported(state)) throw new TypeError('存档版本或性格与征战配置不符');
  return engine.v03View(state);
}

export function v04ExpeditionDispatch(state, command) {
  return supported(state) ? engine.v03Dispatch(state,command) :
    {ok:false,state,view:null,reason:{code:'invalidState',text:'存档版本或性格与案件配置不符。'}};
}

export function loadV04ExpeditionSave(raw, expectedProfile = pack.profile) {
  return expectedProfile === pack.profile ? engine.loadV03Save(raw) : null;
}

export function v04ExpeditionReview(state, revision) {
  return supported(state) ? engine.review(state,revision) : null;
}
