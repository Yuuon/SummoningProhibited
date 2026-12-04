import {createV03Engine} from './v03-engine.mjs';
import pack from './v04-desire-justice-case.mjs';

const engine = createV03Engine(pack);
export const V04_DESIRE_PROFILES = Object.freeze([pack.profile]);

export function v04DesireSaveKeyForProfile(profile) {
  return profile === pack.profile ? 'summoning-prototype-v04:desire:'+profile : null;
}

export function createV04DesireRun(seed = 0, profile = pack.profile) {
  if (profile !== pack.profile) throw new RangeError('未开放的欲望正义感性格');
  return engine.createV03Run(seed);
}

const supported = state => state?.caseId === pack.id && state.profile === pack.profile &&
  state.version === pack.version && state.configId === pack.configId;

export function v04DesireView(state) {
  if (!supported(state)) throw new TypeError('存档版本或性格与欲望正义感配置不符');
  return engine.v03View(state);
}

export function v04DesireDispatch(state, command) {
  return supported(state) ? engine.v03Dispatch(state,command) :
    {ok:false,state,view:null,reason:{code:'invalidState',text:'存档版本或性格与案件配置不符。'}};
}

export function loadV04DesireSave(raw, profile = pack.profile) {
  return profile === pack.profile ? engine.loadV03Save(raw) : null;
}

export function v04DesireReview(state, revision) {
  return supported(state) ? engine.review(state,revision) : null;
}
