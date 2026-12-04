import {remainingUses} from './v03-adapter.mjs';
/**
 * v0.4 Desire (《欲望》利己线／正义感) Frontend Route, Save Isolation, Dynamic Engine Loader & View Adapter.
 *
 * Independent module minimizing edits to shared v0.3 core (`app.mjs`, `hud-gl.mjs`, `scene-gl.mjs`)
 * so future Stage-4 transition merges stay clean.
 *
 * Design invariants:
 * - Zero hardcoded story names, node IDs, ending IDs, or score/grade formulas.
 * - Strictly isolates save keys per profile (`summoning-prototype-v04:desire:<profile>` & `:home`).
 * - Never reads or writes legacy v0.1/v0.2 or v0.3 save keys (except shared `:settings`).
 * - Never falls back to mock data in production when the backend engine module is absent.
 * - Never bypasses backend action gates or fabricates unreachable entrances or evidence sources.
 */

import { adaptV03View, reasonText } from './v03-adapter.mjs';
import { normalizeInvestigationV1, normalizeSceneV1 } from './v04-investigation-ui.mjs';

export { normalizeInvestigationV1, normalizeSceneV1 };

export const V04_DESIRE_URL_PARAM = 'desire';
export const V04_DESIRE_SELF_INTERESTED_PROFILE = 'self-interested';
export const V04_DESIRE_SELF_INTERESTED_KEY = 'summoning-prototype-v04:desire:self-interested';
export const V04_DESIRE_SELF_INTERESTED_HOME_KEY = V04_DESIRE_SELF_INTERESTED_KEY + ':home';
export const V04_DESIRE_JUSTICE_PROFILE = 'justice';
export const V04_DESIRE_JUSTICE_KEY = 'summoning-prototype-v04:desire:justice';
export const V04_DESIRE_JUSTICE_HOME_KEY = V04_DESIRE_JUSTICE_KEY + ':home';
export const V04_KNOWN_DESIRE_PROFILES = Object.freeze([
  V04_DESIRE_SELF_INTERESTED_PROFILE,
  V04_DESIRE_JUSTICE_PROFILE,
]);

export const V04_DESIRE_ENGINE_MODULES = Object.freeze([
  './v04-desire.mjs',
  './v04-desire-engine.mjs',
]);
export const V04_DESIRE_JUSTICE_ENGINE_MODULES = Object.freeze([
  './v04-desire-justice.mjs',
]);

export function desireEngineModulesForProfile(profile = V04_DESIRE_SELF_INTERESTED_PROFILE) {
  if (profile === V04_DESIRE_JUSTICE_PROFILE) return V04_DESIRE_JUSTICE_ENGINE_MODULES;
  if (profile === V04_DESIRE_SELF_INTERESTED_PROFILE) return V04_DESIRE_ENGINE_MODULES;
  return [];
}

export const V04_EXPEDITION_URL_PARAM = 'expedition';
export const V04_EXPEDITION_SELF_INTERESTED_PROFILE = 'self-interested';
export const V04_EXPEDITION_SELF_INTERESTED_KEY = 'summoning-prototype-v04:expedition:self-interested';
export const V04_EXPEDITION_SELF_INTERESTED_HOME_KEY = V04_EXPEDITION_SELF_INTERESTED_KEY + ':home';
export const V04_KNOWN_EXPEDITION_PROFILES = Object.freeze([V04_EXPEDITION_SELF_INTERESTED_PROFILE]);

export const V04_EXPEDITION_ENGINE_MODULES = Object.freeze([
  './v04-expedition.mjs',
]);

export const V04_CAMPAIGN_URL_PARAM = 'campaign';
export const V04_CAMPAIGN_DEFAULT_PROFILE = 'justice';
export const V04_CAMPAIGN_JUSTICE_PROFILE = 'justice';
export const V04_CAMPAIGN_WARY_PROFILE = 'wary';
export const V04_CAMPAIGN_JUSTICE_KEY = 'summoning-prototype-v04:campaign:justice';
export const V04_CAMPAIGN_JUSTICE_HOME_KEY = V04_CAMPAIGN_JUSTICE_KEY + ':home';
export const V04_CAMPAIGN_WARY_KEY = 'summoning-prototype-v04:campaign:wary';
export const V04_CAMPAIGN_WARY_HOME_KEY = V04_CAMPAIGN_WARY_KEY + ':home';
export const V04_KNOWN_CAMPAIGN_PROFILES = Object.freeze([
  V04_CAMPAIGN_JUSTICE_PROFILE,
  V04_CAMPAIGN_WARY_PROFILE,
]);
export const V04_CAMPAIGN_ENGINE_MODULES = Object.freeze([
  './v04-campaign.mjs',
]);

export function v04CampaignLabel(caseCount) {
  if (caseCount === 3) return '三案出征';
  if (caseCount === 4) return '四案出征';
  return '连关出征';
}

export function isKnownV04Campaign(profile) {
  return typeof profile === 'string' && V04_KNOWN_CAMPAIGN_PROFILES.includes(profile);
}

export function saveKeyForV04Campaign(profile) {
  if (!isKnownV04Campaign(profile)) return null;
  return `summoning-prototype-v04:campaign:${profile}`;
}

export function homeKeyForV04Campaign(profile) {
  const key = saveKeyForV04Campaign(profile);
  return key ? `${key}:home` : null;
}

export function isKnownDesire(profile) {
  return typeof profile === 'string' && V04_KNOWN_DESIRE_PROFILES.includes(profile);
}

export function saveKeyForDesire(profile) {
  if (!isKnownDesire(profile)) return null;
  return `summoning-prototype-v04:desire:${profile}`;
}

export function homeKeyForDesire(profile) {
  const key = saveKeyForDesire(profile);
  return key ? `${key}:home` : null;
}

export function isKnownV04Expedition(profile) {
  return typeof profile === 'string' && V04_KNOWN_EXPEDITION_PROFILES.includes(profile);
}

export function saveKeyForV04Expedition(profile) {
  if (!isKnownV04Expedition(profile)) return null;
  return `summoning-prototype-v04:expedition:${profile}`;
}

export function homeKeyForV04Expedition(profile) {
  const key = saveKeyForV04Expedition(profile);
  return key ? `${key}:home` : null;
}

const KNOWN_SELECTOR_KEYS = Object.freeze([
  V04_CAMPAIGN_URL_PARAM,
  V04_DESIRE_URL_PARAM,
  V04_EXPEDITION_URL_PARAM,
  'reform',
]);

function readParamValues(searchParams, key) {
  if (!searchParams) return [];
  if (typeof searchParams.getAll === 'function') return searchParams.getAll(key);
  const v = typeof searchParams.get === 'function' ? searchParams.get(key) : null;
  return v !== null ? [v] : [];
}

function unknownRouteResult({ campaignParam = null, desireParam = null, expeditionParam = null, routeError }) {
  return {
    mode: 'unknown',
    isContractRoute: false,
    isV03Expedition: false,
    isV04Desire: false,
    isV04Expedition: false,
    isV04Campaign: false,
    isV04: false,
    campaignParam,
    desireParam,
    expeditionParam,
    routeProfile: undefined,
    unknownRouteParam: true,
    routeError,
    saveKey: null,
    homeKey: null,
  };
}

/**
 * Unified URL route resolver across legacy v0.1, v0.2 Reform, v0.3 Expedition, v0.4 Desire, v0.4 Expedition, and v0.4 Campaign.
 * Rejects unknown selector keys/values and co-occurring or duplicate selectors without writing to any save key.
 */
export function resolveCaseRoute(
  searchParams,
  { isKnownExpedition, saveKeyForExpedition, knownProfile, saveKeyForProfile } = {}
) {
  const campaignValues = readParamValues(searchParams, V04_CAMPAIGN_URL_PARAM);
  const desireValues = readParamValues(searchParams, V04_DESIRE_URL_PARAM);
  const expeditionValues = readParamValues(searchParams, V04_EXPEDITION_URL_PARAM);
  const reformValues = readParamValues(searchParams, 'reform');

  const campaignParam = campaignValues.length ? campaignValues[0] : null;
  const desireParam = desireValues.length ? desireValues[0] : null;
  const expeditionParam = expeditionValues.length ? expeditionValues[0] : null;
  const reformParam = reformValues.length ? reformValues[0] : null;

  const allKeys =
    searchParams && typeof searchParams.keys === 'function'
      ? Array.from(searchParams.keys())
      : [];
  const unknownKeys = allKeys.filter(k => !KNOWN_SELECTOR_KEYS.includes(k));
  if (unknownKeys.length > 0) {
    return unknownRouteResult({
      campaignParam,
      desireParam,
      expeditionParam,
      routeError: '检测到未识别的路径选择参数；为保护既有存档，未写入任何存档键。',
    });
  }

  const totalSelectorOccurrences =
    campaignValues.length + desireValues.length + expeditionValues.length + reformValues.length;
  if (totalSelectorOccurrences > 1) {
    return unknownRouteResult({
      campaignParam,
      desireParam,
      expeditionParam,
      routeError: '检测到冲突或重复的试玩路径参数；为保护既有存档，未写入任何存档键。',
    });
  }

  if (campaignParam !== null) {
    if (isKnownV04Campaign(campaignParam)) {
      const saveKey = saveKeyForV04Campaign(campaignParam);
      return {
        mode: 'v04-campaign',
        isContractRoute: true,
        isV03Expedition: false,
        isV04Desire: false,
        isV04Expedition: false,
        isV04Campaign: true,
        isV04: true,
        campaignParam,
        desireParam: null,
        expeditionParam: null,
        routeProfile: undefined,
        unknownRouteParam: false,
        routeError: null,
        saveKey,
        homeKey: saveKey ? `${saveKey}:home` : null,
      };
    }
    return unknownRouteResult({
      campaignParam,
      desireParam: null,
      expeditionParam: null,
      routeError: '未识别的出征配置参数；为保护既有存档，未写入任何存档键。',
    });
  }

  if (desireParam !== null) {
    if (isKnownDesire(desireParam)) {
      const saveKey = saveKeyForDesire(desireParam);
      return {
        mode: 'v04-desire',
        isContractRoute: true,
        isV03Expedition: false,
        isV04Desire: true,
        isV04Expedition: false,
        isV04Campaign: false,
        isV04: true,
        campaignParam: null,
        desireParam,
        expeditionParam: null,
        routeProfile: undefined,
        unknownRouteParam: false,
        routeError: null,
        saveKey,
        homeKey: saveKey ? `${saveKey}:home` : null,
      };
    }
    return unknownRouteResult({
      campaignParam: null,
      desireParam,
      expeditionParam: null,
      routeError: '未识别的试玩参数；为保护既有存档，未写入默认存档键。',
    });
  }

  if (expeditionParam !== null) {
    if (isKnownV04Expedition(expeditionParam)) {
      const saveKey = saveKeyForV04Expedition(expeditionParam);
      return {
        mode: 'v04-expedition',
        isContractRoute: true,
        isV03Expedition: false,
        isV04Desire: false,
        isV04Expedition: true,
        isV04Campaign: false,
        isV04: true,
        campaignParam: null,
        desireParam: null,
        expeditionParam,
        routeProfile: undefined,
        unknownRouteParam: false,
        routeError: null,
        saveKey,
        homeKey: saveKey ? `${saveKey}:home` : null,
      };
    }
    if (typeof isKnownExpedition === 'function' && isKnownExpedition(expeditionParam)) {
      const saveKey = typeof saveKeyForExpedition === 'function' ? saveKeyForExpedition(expeditionParam) : null;
      return {
        mode: 'v03',
        isContractRoute: true,
        isV03Expedition: true,
        isV04Desire: false,
        isV04Expedition: false,
        isV04Campaign: false,
        isV04: false,
        campaignParam: null,
        desireParam: null,
        expeditionParam,
        routeProfile: undefined,
        unknownRouteParam: false,
        routeError: null,
        saveKey,
        homeKey: saveKey ? `${saveKey}:home` : null,
      };
    }
    return unknownRouteResult({
      campaignParam: null,
      desireParam: null,
      expeditionParam,
      routeError: '未识别的试玩参数；为保护既有存档，未写入默认存档键。',
    });
  }

  if (reformParam !== null) {
    if (typeof knownProfile === 'function' && knownProfile(reformParam)) {
      const saveKey = typeof saveKeyForProfile === 'function' ? saveKeyForProfile(reformParam) : null;
      return {
        mode: 'reform',
        isContractRoute: false,
        isV03Expedition: false,
        isV04Desire: false,
        isV04Expedition: false,
        isV04Campaign: false,
        isV04: false,
        campaignParam: null,
        desireParam: null,
        expeditionParam: null,
        routeProfile: reformParam,
        unknownRouteParam: false,
        routeError: null,
        saveKey,
        homeKey: saveKey ? `${saveKey}:home` : null,
      };
    }
    return unknownRouteResult({
      campaignParam: null,
      desireParam: null,
      expeditionParam: null,
      routeError: '未识别的试玩参数；为保护既有存档，未写入默认存档键。',
    });
  }

  const saveKey = typeof saveKeyForProfile === 'function' ? saveKeyForProfile(undefined) : null;
  return {
    mode: 'legacy',
    isContractRoute: false,
    isV03Expedition: false,
    isV04Desire: false,
    isV04Expedition: false,
    isV04Campaign: false,
    isV04: false,
    campaignParam: null,
    desireParam: null,
    expeditionParam: null,
    routeProfile: undefined,
    unknownRouteParam: false,
    routeError: null,
    saveKey,
    homeKey: saveKey ? `${saveKey}:home` : null,
  };
}

function normalizeEngineExports(mod, modulePath, { caseLabel = 'v0.4《欲望》', kind = 'desire' } = {}) {
  const isExp = kind === 'expedition';
  const isCamp = kind === 'campaign';
  const createFn = isCamp
    ? mod?.createV04CampaignRun ??
      mod?.createCampaignRun ??
      mod?.createV04Run ??
      mod?.createV03Run ??
      null
    : isExp
    ? mod?.createV04ExpeditionRun ??
      mod?.createExpeditionRun ??
      mod?.createV04Run ??
      mod?.createV03Run ??
      null
    : mod?.createV04DesireRun ??
      mod?.createDesireRun ??
      mod?.createV04Run ??
      mod?.createV03Run ??
      null;
  const viewFn = isCamp
    ? mod?.v04CampaignView ??
      mod?.campaignView ??
      mod?.v04View ??
      mod?.v03View ??
      null
    : isExp
    ? mod?.v04ExpeditionView ??
      mod?.expeditionView ??
      mod?.v04View ??
      mod?.v03View ??
      null
    : mod?.v04DesireView ??
      mod?.desireView ??
      mod?.v04View ??
      mod?.v03View ??
      null;
  const dispatchFn = isCamp
    ? mod?.v04CampaignDispatch ??
      mod?.campaignDispatch ??
      mod?.v04Dispatch ??
      mod?.v03Dispatch ??
      null
    : isExp
    ? mod?.v04ExpeditionDispatch ??
      mod?.expeditionDispatch ??
      mod?.v04Dispatch ??
      mod?.v03Dispatch ??
      null
    : mod?.v04DesireDispatch ??
      mod?.desireDispatch ??
      mod?.v04Dispatch ??
      mod?.v03Dispatch ??
      null;
  const loadSaveFn = isCamp
    ? mod?.loadV04CampaignSave ??
      mod?.loadCampaignSave ??
      mod?.loadV04Save ??
      mod?.loadV03Save ??
      null
    : isExp
    ? mod?.loadV04ExpeditionSave ??
      mod?.loadExpeditionSave ??
      mod?.loadV04Save ??
      mod?.loadV03Save ??
      null
    : mod?.loadV04DesireSave ??
      mod?.loadDesireSave ??
      mod?.loadV04Save ??
      mod?.loadV03Save ??
      null;

  const missing = [];
  if (typeof createFn !== 'function') missing.push('createRun');
  if (typeof viewFn !== 'function') missing.push('view');
  if (typeof dispatchFn !== 'function') missing.push('dispatch');
  if (typeof loadSaveFn !== 'function') missing.push('loadSave');

  if (missing.length > 0) {
    return {
      ok: false,
      engine: null,
      error: `${caseLabel}后端引擎（${modulePath}）缺少导出接口：${missing.join('、')}`,
    };
  }

  const saveKeyFn = isCamp
    ? typeof mod?.v04CampaignSaveKeyForProfile === 'function'
      ? mod.v04CampaignSaveKeyForProfile
      : typeof mod?.campaignSaveKeyForProfile === 'function'
      ? mod.campaignSaveKeyForProfile
      : typeof mod?.v04SaveKeyForProfile === 'function'
      ? mod.v04SaveKeyForProfile
      : null
    : isExp
    ? typeof mod?.v04ExpeditionSaveKeyForProfile === 'function'
      ? mod.v04ExpeditionSaveKeyForProfile
      : typeof mod?.expeditionSaveKeyForProfile === 'function'
      ? mod.expeditionSaveKeyForProfile
      : typeof mod?.v04SaveKeyForProfile === 'function'
      ? mod.v04SaveKeyForProfile
      : typeof mod?.v03SaveKeyForProfile === 'function'
      ? mod.v03SaveKeyForProfile
      : null
    : typeof mod?.v04DesireSaveKeyForProfile === 'function'
    ? mod.v04DesireSaveKeyForProfile
    : typeof mod?.desireSaveKeyForProfile === 'function'
    ? mod.desireSaveKeyForProfile
    : typeof mod?.v04SaveKeyForProfile === 'function'
    ? mod.v04SaveKeyForProfile
    : typeof mod?.v03SaveKeyForProfile === 'function'
    ? mod.v03SaveKeyForProfile
    : null;

  const reviewFn = isCamp
    ? typeof mod?.v04CampaignReview === 'function'
      ? mod.v04CampaignReview
      : typeof mod?.campaignReview === 'function'
      ? mod.campaignReview
      : typeof mod?.v04Review === 'function'
      ? mod.v04Review
      : null
    : isExp
    ? typeof mod?.v04ExpeditionReview === 'function'
      ? mod.v04ExpeditionReview
      : typeof mod?.expeditionReview === 'function'
      ? mod.expeditionReview
      : typeof mod?.v04Review === 'function'
      ? mod.v04Review
      : null
    : typeof mod?.v04DesireReview === 'function'
    ? mod.v04DesireReview
    : typeof mod?.desireReview === 'function'
    ? mod.desireReview
    : typeof mod?.v04Review === 'function'
    ? mod.v04Review
    : null;

  const profiles = isCamp
    ? Array.isArray(mod?.V04_CAMPAIGN_PROFILES)
      ? [...mod.V04_CAMPAIGN_PROFILES]
      : [...V04_KNOWN_CAMPAIGN_PROFILES]
    : isExp
    ? Array.isArray(mod?.V04_EXPEDITION_PROFILES)
      ? [...mod.V04_EXPEDITION_PROFILES]
      : Array.isArray(mod?.V04_PROFILES)
      ? [...mod.V04_PROFILES]
      : Array.isArray(mod?.V03_PROFILES)
      ? [...mod.V03_PROFILES]
      : [V04_EXPEDITION_SELF_INTERESTED_PROFILE]
    : Array.isArray(mod?.V04_DESIRE_PROFILES)
    ? [...mod.V04_DESIRE_PROFILES]
    : Array.isArray(mod?.V04_PROFILES)
    ? [...mod.V04_PROFILES]
    : Array.isArray(mod?.V03_PROFILES)
    ? [...mod.V03_PROFILES]
    : [V04_DESIRE_SELF_INTERESTED_PROFILE];

  return {
    ok: true,
    engine: {
      createV03Run: createFn,
      v03View: viewFn,
      v03Dispatch: dispatchFn,
      loadV03Save: loadSaveFn,
      v03SaveKeyForProfile: saveKeyFn,
      v04Review: reviewFn,
      profiles,
      modulePath,
    },
    error: null,
  };
}

/**
 * Dynamically load the real v0.4 Desire backend engine.
 * Strictly refuses to fall back to mock data when the module is unavailable.
 */
export async function loadV04DesireEngine(modulePaths = V04_DESIRE_ENGINE_MODULES) {
  const candidates = Array.isArray(modulePaths) ? modulePaths : [modulePaths];
  if (!candidates.length) {
    return {
      ok: false,
      engine: null,
      error: '未配置该 v0.4《欲望》性格对应的后端引擎模块。',
    };
  }
  let lastError = null;
  for (const modulePath of candidates) {
    try {
      const mod = await import(modulePath);
      return normalizeEngineExports(mod, modulePath, { caseLabel: 'v0.4《欲望》', kind: 'desire' });
    } catch (err) {
      lastError = err;
    }
  }
  const primary = candidates[0] || './v04-desire.mjs';
  return {
    ok: false,
    engine: null,
    error: `尚未检测到 v0.4《欲望》后端引擎（${primary}）：${lastError?.message || '模块未就绪'}`,
  };
}

/**
 * Dynamically load the real v0.4 Expedition backend engine (`dist/v04-expedition.mjs`).
 * Strictly refuses to fall back to mock data when the module is unavailable.
 */
export async function loadV04ExpeditionEngine(modulePaths = V04_EXPEDITION_ENGINE_MODULES) {
  const candidates = Array.isArray(modulePaths) ? modulePaths : [modulePaths];
  let lastError = null;
  for (const modulePath of candidates) {
    try {
      const mod = await import(modulePath);
      return normalizeEngineExports(mod, modulePath, { caseLabel: 'v0.4《征战》', kind: 'expedition' });
    } catch (err) {
      lastError = err;
    }
  }
  const primary = candidates[0] || './v04-expedition.mjs';
  return {
    ok: false,
    engine: null,
    error: `尚未检测到 v0.4《征战》后端引擎（${primary}）：${lastError?.message || '模块未就绪'}`,
  };
}

/**
 * Dynamically load the real v0.4 three-case Campaign backend engine (`dist/v04-campaign.mjs`).
 * Strictly refuses to fall back to mock data when the module is unavailable.
 */
export async function loadV04CampaignEngine(modulePaths = V04_CAMPAIGN_ENGINE_MODULES) {
  const candidates = Array.isArray(modulePaths) ? modulePaths : [modulePaths];
  if (!candidates.length) {
    return {
      ok: false,
      engine: null,
      error: '未配置 v0.4 连关出征后端引擎模块。',
    };
  }
  let lastError = null;
  for (const modulePath of candidates) {
    try {
      const mod = await import(modulePath);
      return normalizeEngineExports(mod, modulePath, { caseLabel: 'v0.4 连关出征', kind: 'campaign' });
    } catch (err) {
      lastError = err;
    }
  }
  const primary = candidates[0] || './v04-campaign.mjs';
  return {
    ok: false,
    engine: null,
    error: `尚未检测到 v0.4 连关出征后端引擎（${primary}）：${lastError?.message || '模块未就绪'}`,
  };
}

export function createV04CampaignRunForProfile(
  engine,
  seed = 0,
  profile = V04_CAMPAIGN_DEFAULT_PROFILE
) {
  if (!engine || typeof engine.createV03Run !== 'function') {
    throw new TypeError('v0.4 连关出征后端引擎未就绪');
  }
  const targetProfile = profile || V04_CAMPAIGN_DEFAULT_PROFILE;
  if (Array.isArray(engine.profiles) && engine.profiles.length > 0 && !engine.profiles.includes(targetProfile)) {
    throw new RangeError(`v0.4 连关出征暂未开放配置「${targetProfile}」`);
  }
  const state = engine.createV03Run(seed, targetProfile);
  if (!state || typeof state !== 'object') {
    throw new TypeError(`v0.4 连关出征后端引擎未能为配置 ${targetProfile} 创建有效状态`);
  }
  if (state.profile && state.profile !== targetProfile) {
    throw new RangeError(`v0.4 连关出征后端引擎暂未支持配置「${targetProfile}」（当前返回：${state.profile}）`);
  }
  return state;
}

export function createV04DesireRunForProfile(
  engine,
  seed = 0,
  profile = V04_DESIRE_SELF_INTERESTED_PROFILE
) {
  if (!engine || typeof engine.createV03Run !== 'function') {
    throw new TypeError('v0.4《欲望》后端引擎未就绪');
  }
  const targetProfile = profile || V04_DESIRE_SELF_INTERESTED_PROFILE;
  const state =
    engine.createV03Run.length <= 1 && targetProfile === V04_DESIRE_SELF_INTERESTED_PROFILE
      ? engine.createV03Run(seed)
      : engine.createV03Run(seed, targetProfile);
  if (!state || typeof state !== 'object') {
    throw new TypeError(`v0.4 后端引擎未能为性格 ${targetProfile} 创建有效状态`);
  }
  if (state.profile && state.profile !== targetProfile) {
    throw new RangeError(`v0.4 后端引擎暂未支持性格「${targetProfile}」（当前返回：${state.profile}）`);
  }
  return state;
}

export function createV04ExpeditionRunForProfile(
  engine,
  seed = 0,
  profile = V04_EXPEDITION_SELF_INTERESTED_PROFILE
) {
  if (!engine || typeof engine.createV03Run !== 'function') {
    throw new TypeError('v0.4《征战》后端引擎未就绪');
  }
  const targetProfile = profile || V04_EXPEDITION_SELF_INTERESTED_PROFILE;
  const state =
    engine.createV03Run.length <= 1 && targetProfile === V04_EXPEDITION_SELF_INTERESTED_PROFILE
      ? engine.createV03Run(seed)
      : engine.createV03Run(seed, targetProfile);
  if (!state || typeof state !== 'object') {
    throw new TypeError(`v0.4《征战》后端引擎未能为性格 ${targetProfile} 创建有效状态`);
  }
  if (state.profile && state.profile !== targetProfile) {
    throw new RangeError(`v0.4《征战》后端引擎暂未支持性格「${targetProfile}」（当前返回：${state.profile}）`);
  }
  return state;
}

/**
 * Extract ordered handover sequence steps strictly from the settled report data.
 * Returns null when the run failed, when `handoverSteps` is missing, or when it is an empty array.
 * Never fabricates default steps.
 */
export function extractHandoverSteps(rawView) {
  const report = rawView?.report ?? null;
  if (!report || rawView?.phase === 'failed') return null;

  let rawSteps = null;
  if (Array.isArray(report.handoverSteps)) {
    rawSteps = report.handoverSteps;
  } else if (Array.isArray(report.witnessSteps)) {
    rawSteps = report.witnessSteps;
  } else if (Array.isArray(report.sequence)) {
    rawSteps = report.sequence;
  } else if (Array.isArray(report.outcome?.steps)) {
    rawSteps = report.outcome.steps;
  }
  if (!rawSteps || rawSteps.length === 0) return null;

  const steps = rawSteps
    .map((step, i) => {
      if (typeof step === 'string' && step.trim()) {
        return { id: `step-${i + 1}`, index: i + 1, label: step.trim() };
      }
      if (step && typeof step === 'object') {
        const label = String(step.label ?? step.title ?? step.text ?? '').trim();
        if (!label) return null;
        return {
          id: String(step.id ?? `step-${i + 1}`),
          index: i + 1,
          label,
          detail: typeof step.detail === 'string' ? step.detail : null,
        };
      }
      return null;
    })
    .filter(Boolean);

  return steps.length > 0 ? steps : null;
}

function formatSignedNumber(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '0';
  return n > 0 ? `+${n}` : String(n);
}

function normalizeReportNotes(rawView) {
  const raw = rawView?.report?.notes;
  const list = Array.isArray(raw)
    ? raw.filter(item => typeof item === 'string' && item.trim()).map(item => item.trim())
    : [];
  const lc = rawView?.report?.localConsequences;
  if (lc && typeof lc === 'object') {
    const parts = [];
    if (lc.relation != null && Number.isFinite(Number(lc.relation))) {
      parts.push(`当地关系 ${formatSignedNumber(lc.relation)}`);
    }
    if (lc.exposure != null && Number.isFinite(Number(lc.exposure))) {
      parts.push(`引人注目 ${formatSignedNumber(lc.exposure)}`);
    }
    if (parts.length) {
      const line = `当地影响：${parts.join(' · ')}`;
      if (!list.includes(line)) list.push(line);
    }
  }
  return list;
}

function normalizeEvidenceSections(rawSections) {
  if (!Array.isArray(rawSections) || !rawSections.length) return [];
  const normalized = [];
  for (const sec of rawSections) {
    if (!sec || typeof sec !== 'object') continue;
    const label = String(sec.label ?? sec.title ?? '').trim();
    const text = String(sec.text ?? sec.detail ?? '').trim();
    if (!label && !text) continue;
    normalized.push(Object.freeze({ label, text, readOnly: true }));
  }
  return Object.freeze(normalized);
}

function adaptV04ViewCore(
  rawView,
  {
    saveNamespace,
    noticeOverride = null,
    routeKind = 'v04-desire',
    claimNote = '仅作当事人／证人说法，不计作身份核验或历史付款事实。',
    entryLabelPrefix = '独立试玩入口 · v0.4',
    isolationNote = '独立存档空间：读写独立于 v0.3《征战》及既有旧档与各自 :home 键，不混写旧版存档。',
  } = {}
) {
  const base = adaptV03View(rawView, { saveNamespace, noticeOverride });
  const rawActionsById = new Map((rawView?.actions ?? []).map(a => [a.id, a]));
  const rawEvidenceById = new Map((rawView?.evidence ?? []).map(e => [e.id, e]));

  const actions = base.actions.map(act => {
    const raw = rawActionsById.get(act.id);
    const detail =
      act.detail ||
      raw?.confirmText ||
      raw?.detail ||
      raw?.description ||
      '';
    return detail !== act.detail ? { ...act, detail } : act;
  });

  const evidence = base.evidence.map(ev => {
    const rawEv = rawEvidenceById.get(ev.id);
    const sections = normalizeEvidenceSections(rawEv?.sections);
    const isClaim = ev.kind === 'claim';
    const isFact = !isClaim;
    const isIdentityProof = Array.isArray(ev.capabilities) && ev.capabilities.includes('identity');
    const kindBadge = isClaim ? '说法' : '事实';
    const kindLabel = isClaim ? '人物说法' : isIdentityProof ? '身份事实' : '查实事实';
    let mediaKind = ev.mediaKind;
    let mediaBadge = ev.mediaBadge;
    if (!ev.isPhoto && !ev.isOriginal && !ev.isTraitCue) {
      if (isClaim) {
        mediaKind = 'claim';
        mediaBadge = '人物说法';
      } else if (isIdentityProof) {
        mediaKind = 'identityFact';
        mediaBadge = '身份事实';
      } else {
        mediaKind = 'fact';
        mediaBadge = '查实事实';
      }
    }
    let capabilityNote = ev.capabilityNote || (isClaim ? claimNote : '');
    if (ev.isPhoto && Array.isArray(ev.capabilityLabels) && ev.capabilityLabels.length) {
      const capPrefix = `纸面可见：${ev.capabilityLabels.join('、')}`;
      if (!capabilityNote) {
        capabilityNote = `${capPrefix}；仅供复查纸面内容，不替代原件，也不增加独立来源。`;
      } else if (!capabilityNote.includes(ev.capabilityLabels[0])) {
        capabilityNote = `${capPrefix}；${capabilityNote}`;
      }
    }

    return {
      ...ev,
      sections,
      hasSections: sections.length > 0,
      isClaim,
      isFact,
      isIdentityProof,
      kindBadge,
      kindLabel,
      mediaKind,
      mediaBadge,
      capabilityNote,
    };
  });

  const factCount = evidence.filter(e => e.isFact).length;
  const claimCount = evidence.filter(e => e.isClaim).length;
  const identityProofCount = evidence.filter(e => e.isIdentityProof).length;

  const v03EvidenceSummary = {
    ...base.v03EvidenceSummary,
    factCount,
    claimCount,
    identityProofCount,
  };

  let settlement = base.settlement;
  if (settlement) {
    const notes = normalizeReportNotes(rawView);
    const handoverSteps = extractHandoverSteps(rawView);
    settlement = {
      ...settlement,
      kicker: '时空管理局／结案明细',
      notes,
      handoverSteps,
      entryContext: {
        ...settlement.entryContext,
        entryLabel: `${entryLabelPrefix}${rawView?.profile ? ' · ' + rawView.profile : ''}`,
        saveNamespace,
        isolationNote,
      },
    };
  }

  const investigation = normalizeInvestigationV1(rawView?.investigation);

  return {
    ...base,
    isV04: true,
    routeKind,
    contractVersion: rawView?.contractVersion ?? '0.4',
    configId: rawView?.configId ?? null,
    firstEntrance: rawView?.firstEntrance ?? null,
    investigation,
    headerLabel: base.title,
    clockBadge: base.parTime != null ? `基准 ${base.parTime}` : '行动时间',
    walletBadge: base.parTime != null ? `基准 ${base.parTime} 时` : '调查中',
    actions,
    evidence,
    v03EvidenceSummary,
    settlement,
  };
}

// Active sessions all publish a field view. The outer settlement, investigation
// board and campaign presentation are projections of the published contracts.
export function adaptRuntimeView(rawView,options) {
  if (rawView.campaignProfile && rawView.campaignId) return adaptV04CampaignView(rawView,options);
  if (rawView.continuation || !rawView.investigation) return adaptV03View(rawView,options);
  return adaptV04ViewCore(rawView,{...options,routeKind:'investigation',
    claimNote:'人物说法，待核实；不计作身份核验或查实事实。',
    entryLabelPrefix:'独立案件',isolationNote:'进度保存在本案的独立槽内。'});
}

/**
 * Adapt backend v0.4 Desire `view(state)` snapshot into the unified WebGL view model,
 * preserving full compatibility with v0.3 mesh minimap, radial menus, confirm dialogs, and HUD.
 */
export function adaptV04DesireView(
  rawView,
  { saveNamespace = null, noticeOverride = null } = {}
) {
  const profile = rawView?.profile ?? null;
  const isJustice = profile === V04_DESIRE_JUSTICE_PROFILE;
  const isSelfInterested = !profile || profile === V04_DESIRE_SELF_INTERESTED_PROFILE;
  const resolvedSaveNamespace =
    saveNamespace ||
    (profile ? saveKeyForDesire(profile) : null) ||
    V04_DESIRE_SELF_INTERESTED_KEY;
  return adaptV04ViewCore(rawView, {
    saveNamespace: resolvedSaveNamespace,
    noticeOverride,
    routeKind: 'v04-desire',
    claimNote: isSelfInterested
      ? '仅作当事人／证人说法，不计作身份核验或历史付款事实。'
      : '人物说法，待核实；不计作身份核验或查实事实。',
    entryLabelPrefix: '独立试玩入口 · v0.4',
    isolationNote: isJustice
      ? '独立存档空间：读写独立于《欲望》利己线、v0.3/v0.4《征战》及既有旧档与各自 :home 键，不混写其他槽位存档。'
      : '独立存档空间：读写独立于 v0.3《征战》及既有旧档与各自 :home 键，不混写旧版存档。',
  });
}

/**
 * Adapt backend v0.4 Expedition (`?expedition=self-interested`) `view(state)` snapshot into
 * the unified WebGL view model, preserving v0.4 clue board, scenes, field negotiation, and report.
 */
export function adaptV04ExpeditionView(
  rawView,
  { saveNamespace = V04_EXPEDITION_SELF_INTERESTED_KEY, noticeOverride = null } = {}
) {
  return adaptV04ViewCore(rawView, {
    saveNamespace,
    noticeOverride,
    routeKind: 'v04-expedition',
    claimNote: '仅作当事人／证人说法，不计作身份核验或查实事实。',
    entryLabelPrefix: '独立试玩入口 · v0.4《征战》',
    isolationNote: '独立存档空间：读写独立于 v0.3《征战》、《欲望》及既有旧档与各自 :home 键，不混写其他槽位存档。',
  });
}

/**
 * Adapt backend v0.4 three-case Campaign (`?campaign=justice|wary`) `view(state)` snapshot into
 * the unified WebGL view model, preserving case-level presentation, campaign totals, transitionPreview,
 * lastTransition, reports, supplyPoints, and truth progress strictly from raw backend data.
 */
export function adaptV04CampaignView(
  rawView,
  { saveNamespace = null, noticeOverride = null } = {}
) {
  const campProfile = rawView?.campaignProfile ?? V04_CAMPAIGN_DEFAULT_PROFILE;
  const campaignLabel = v04CampaignLabel(rawView?.totalCaseCount);
  const resolvedSaveNamespace =
    saveNamespace ||
    saveKeyForV04Campaign(campProfile) ||
    V04_CAMPAIGN_JUSTICE_KEY;
  const adapted = adaptV04ViewCore(rawView, {
    saveNamespace: resolvedSaveNamespace,
    noticeOverride,
    routeKind: 'v04-campaign',
    claimNote: '仅作当事人／证人说法，不计作身份核验或查实事实。',
    entryLabelPrefix: `${campaignLabel} · v0.4${campProfile ? ' · ' + campProfile : ''}`,
    isolationNote: '独立出征存档：读写独立于既有旧档、v0.3 连关及 v0.4 单案槽位，不混写其他存档。',
  });
  const totalCases = adapted.totalCaseCount ?? 3;
  const isBureau = adapted.campaignStatus === 'resupply' || adapted.campaignStatus === 'finished';
  const headerLabel = isBureau || adapted.campaignStatus === 'falseEnding'
    ? `出征 · ${adapted.title}`
    : `出征 ${(adapted.caseIndex ?? 0) + 1}/${totalCases}  ·  ${adapted.title}`;
  return {
    ...adapted,
    isV04Campaign: true,
    campaignLabel,
    ...(rawView?.runTokens ? { runTokens: rawView.runTokens } : {}),
    falseEnding: rawView?.falseEnding ?? null,
    headerLabel,
    settlement: adapted.settlement
      ? {
          ...adapted.settlement,
          kicker: `时空管理局／${campaignLabel} · 第 ${(adapted.caseIndex ?? 0) + 1}/${totalCases} 案`,
          entryContext: {
            ...adapted.settlement.entryContext,
            entryLabel: `${campaignLabel} · 配置 ${campProfile} · 第 ${adapted.runNumber ?? 1} 轮`,
            saveNamespace: resolvedSaveNamespace,
          },
        }
      : null,
  };
}

/**
 * Extract newly emitted flashbacks strictly from a persisted (`status === 'ok'`) commit result.
 * Returns empty array on failed writes, conflicts, rejections, or reloads.
 */
export function extractFlashbacksFromCommitResult(commitRes) {
  if (!commitRes || commitRes.status !== 'ok') return [];
  const list = commitRes.dispatchResult?.flashbacks;
  if (!Array.isArray(list) || !list.length) return [];
  const expectedRev = commitRes.rawView?.revision ?? commitRes.state?.revision ?? null;
  return list.filter(fb => {
    if (!fb || typeof fb !== 'object' || typeof fb.id !== 'string' || !fb.id.trim()) return false;
    if (!Array.isArray(fb.beats) || !fb.beats.length) return false;
    if (expectedRev != null && Number.isSafeInteger(fb.revision) && fb.revision !== expectedRev) return false;
    return true;
  });
}

/**
 * Project a backend campaign flashback entry onto the existing v0.4 scene v1 playback contract
 * so initial post-save playback and explicit rewatch reuse the exact same WebGL short-beat player.
 */
export function flashbackToSceneV1(flashback, { feedback = [] } = {}) {
  if (!flashback || typeof flashback !== 'object') return null;
  if (!Array.isArray(flashback.beats) || !flashback.beats.length) return null;
  const id = typeof flashback.id === 'string' && flashback.id.trim() ? flashback.id.trim() : null;
  if (!id) return null;
  const revision = Number.isSafeInteger(flashback.revision) ? flashback.revision : 0;
  const title = typeof flashback.title === 'string' && flashback.title.trim() ? flashback.title.trim() : id;
  const extra = Array.isArray(feedback)
    ? feedback.filter(s => typeof s === 'string' && s.trim()).map(s => s.trim())
    : [];
  const fbLines = [`闪回 · ${title}`, ...extra];
  return normalizeSceneV1({
    version: 1,
    revision,
    actionId: `flashback:${id}`,
    beats: flashback.beats,
    feedback: fbLines,
  });
}

/**
 * Synthesize user-facing discovery notice for v0.4 Desire / Expedition / Campaign,
 * reporting actual backend transitions, fragments, and [说法] vs [事实] without frontend speculation.
 */
export function synthesizeV04Notice(prior, nextRaw, action, dispatchResult = null) {
  const parts = [];
  if (typeof dispatchResult?.message === 'string' && dispatchResult.message.trim()) {
    parts.push(dispatchResult.message.trim());
  }
  if (action?.v03Type === 'transition' || action?.type === 'transition') {
    const mode = action?.v03Args?.mode ?? action?.args?.mode ?? action?.target ?? null;
    if (mode === 'restart') {
      return `已开启第 ${nextRaw?.runNumber ?? 1} 轮出征（已记录的真相进度已保留）。`;
    }
    if (mode === 'depart') {
      const carried = (nextRaw?.box?.items ?? [])
        .map(it =>
          it.usesLeft != null
            ? `${it.label ?? it.instanceId}（${it.usesLeft}${it.maxUses != null ? '/' + it.maxUses : ''}）`
            : it.label ?? it.instanceId
        )
        .join('、');
      return `已携管理局整备手提箱（${carried || '空箱'}）出发前往「${nextRaw?.publicTitle ?? nextRaw?.title ?? '下一案'}」。`;
    }
    const lt = nextRaw?.lastTransition ?? null;
    if (lt) {
      const exStr =
        Array.isArray(lt.exchange) && lt.exchange.length
          ? `交回兑换：${lt.exchange.map(e => `${e.label ?? e.instanceId}(+${e.points})`).join('、')}`
          : '无异界物件兑换';
      const rfStr =
        Array.isArray(lt.refills) && lt.refills.length
          ? `支给补满：${lt.refills.map(rf => `${rf.label ?? rf.instanceId} ${rf.from}→${rf.to}`).join('、')}`
          : null;
      const keepStr =
        Array.isArray(lt.keep) && lt.keep.length
          ? `保留带入：${lt.keep.map(k => (k.usesLeft != null ? `${k.label ?? k.instanceId}(${k.usesLeft})` : k.label ?? k.instanceId)).join('、')}`
          : '无带入物件';
      const deltaPts = Number.isFinite(Number(lt.supplyPoints)) ? Number(lt.supplyPoints) : 0;
      const afterPts =
        lt.supplyPointsAfter != null && Number.isFinite(Number(lt.supplyPointsAfter))
          ? Number(lt.supplyPointsAfter)
          : nextRaw?.supplyPoints != null
          ? Number(nextRaw.supplyPoints)
          : null;
      const ptsStr = afterPts != null ? `本次补给点 +${deltaPts}，累计余额 ${afterPts}` : `本次补给点 +${deltaPts}`;
      const details = [keepStr, exStr, rfStr, ptsStr].filter(Boolean).join('；');
      if (nextRaw?.campaignStatus === 'finished') {
        return `已完成「${lt.label || '通关归局'}」返回${lt.targetLabel || '时空管理局'}：${details}。`;
      }
      if (nextRaw?.campaignStatus === 'resupply') {
        return `已完成「${lt.label || '回管理局补给'}」停驻${lt.targetLabel || '时空管理局'}：${details}。`;
      }
      return `已完成「${lt.label || '带物直行'}」进入「${nextRaw?.publicTitle || nextRaw?.title || lt.targetLabel || '下一案'}」：${details}。`;
    }
  }
  const priorFragIds = new Set((prior?.truth?.fragments ?? prior?.rawV03?.truth?.fragments ?? []).map(f => f.id));
  const addedFrags = (nextRaw?.truth?.fragments ?? []).filter(f => f && !priorFragIds.has(f.id));
  if (addedFrags.length) {
    parts.push(`已记录真相碎片：${addedFrags.map(f => f.label ?? f.id).join('、')}`);
  }
  const priorBoxMap = new Map((prior?.rawV03?.box?.items ?? []).map(it => [it.instanceId, it]));
  const nextBoxItems = nextRaw?.box?.items ?? [];
  const nextBoxMap = new Map(nextBoxItems.map(it => [it.instanceId, it]));
  const gainedItems = nextBoxItems.filter(it => !priorBoxMap.has(it.instanceId));
  const removedItems = (prior?.rawV03?.box?.items ?? []).filter(it => !nextBoxMap.has(it.instanceId));
  if (removedItems.length && (action?.v03Type === 'pickup' || action?.v03Type === 'discard')) {
    parts.push(`已舍弃：${removedItems.map(it => it.label ?? it.instanceId).join('、')}`);
  }
  if (gainedItems.length) {
    parts.push(
      `已放入手提箱：${gainedItems
        .map(it => {
          const name = it.label ?? it.instanceId;
          const size = it.width && it.height ? `${it.width}×${it.height}` : null;
          const uses =
            it.usesLeft != null
              ? `剩 ${remainingUses(it)}`
              : null;
          const meta = [size, uses].filter(Boolean).join(' · ');
          return meta ? `${name}（${meta}）` : name;
        })
        .join('、')}`
    );
  }
  const priorEvIds = new Set((prior?.rawV03?.evidence ?? []).map(e => e.id));
  const added = (nextRaw?.evidence ?? []).filter(e => !priorEvIds.has(e.id));
  if (added.length) {
    parts.push(
      added
        .map(e => {
          const isPhoto = e.role === 'photo' || Boolean(e.derivedFrom);
          const tag = isPhoto
            ? '[照片] '
            : e.capabilities?.includes('seal.inspect')
            ? '[原件] '
            : e.kind === 'claim'
            ? '[说法] '
            : e.capabilities?.includes('identity')
            ? '[身份事实] '
            : '[事实] ';
          const title = e.label ?? e.title ?? e.id;
          return `${tag}${title}${e.text ? '：' + e.text : ''}`;
        })
        .join('；')
    );
  }
  if (!prior?.v03Identity?.confirmed && nextRaw?.identity?.confirmed) {
    const confLine =
      nextRaw?.description && nextRaw.description !== prior?.area?.description
        ? `身份核对已确认。${nextRaw.description}`
        : '两处独立来源核验完毕，身份已确认。';
    parts.push(confLine);
  } else if (
    nextRaw?.position &&
    nextRaw.position === prior?.position &&
    nextRaw?.description &&
    nextRaw.description !== prior?.area?.description
  ) {
    parts.push(nextRaw.description);
  }
  const priorConf = prior?.rawV03?.confrontation ?? null;
  const nextConf = nextRaw?.confrontation ?? null;
  if (nextConf && typeof nextConf === 'object' && nextRaw?.phase !== 'failed' && nextRaw?.phase !== 'complete') {
    if (!priorConf?.exchange && nextConf.exchange) {
      const gate = nextConf.returnGate ?? null;
      const liveReturnAct = gate?.actionId
        ? (nextRaw?.actions ?? []).find(
            a => a && a.id === gate.actionId && a.enabled !== false && a.disabled !== true
          )
        : null;
      const amt =
        nextConf.exchange.amount != null
          ? `${nextConf.exchange.amount}${nextConf.exchange.unit ?? ''}`
          : nextConf.offer?.label ?? '';
      const readyHint =
        gate?.enabled && liveReturnAct
          ? `可送还：请点击现场目标执行「${liveReturnAct.label}」。`
          : reasonText(gate?.disabledReason) || '';
      const authoredSummary =
        (typeof nextConf.exchange.summary === 'string' && nextConf.exchange.summary.trim()) ||
        (typeof nextConf.summaryLine === 'string' && nextConf.summaryLine.trim()) ||
        '';
      const isAssetExchange =
        nextConf.exchange.amount != null ||
        Boolean(nextConf.exchange.unit) ||
        Boolean(nextConf.exchange.contractHolderId);
      const exchangeLead =
        authoredSummary ||
        (isAssetExchange
          ? `已当面完成交割${amt ? '（' + amt + '）' : ''}。`
          : '本人已当面同意。');
      parts.push(`${exchangeLead}${readyHint}`);
    } else if (
      !nextConf.exchange &&
      nextConf.offer &&
      (nextConf.phase !== priorConf?.phase || nextConf.offer.id !== priorConf?.offer?.id)
    ) {
      const offer = nextConf.offer;
      const offerLabel =
        offer.label || (offer.amount != null ? `${offer.amount}${offer.unit ?? ''}` : '');
      const stageText = nextConf.phase === 'agreed' ? '已议定条件' : '当前条件';
      const isAssetOffer = offer.amount != null || Boolean(offer.unit);
      const authoredGuidance =
        typeof nextConf.guidanceLine === 'string' && nextConf.guidanceLine.trim()
          ? nextConf.guidanceLine.trim()
          : '';
      if (authoredGuidance && !isAssetOffer) {
        parts.push(
          `${offerLabel}${offer.detail ? '（' + offer.detail + '）' : ''}。${authoredGuidance}`
        );
      } else if (isAssetOffer) {
        parts.push(
          `${stageText}：${offerLabel}${offer.detail ? '（' + offer.detail + '）' : ''}。尚未完成交割，尚不可送还。`
        );
      } else {
        parts.push(
          `${stageText}：${offerLabel}${offer.detail ? '（' + offer.detail + '）' : ''}。尚待当面协商，暂不可送还。`
        );
      }
    }
  }
  if (parts.length) return parts.join('\n');
  if (nextRaw?.position && nextRaw.position !== prior?.position) {
    const dest = (nextRaw.region?.nodes ?? []).find(n => n.id === nextRaw.position);
    return `已到达${dest?.label ?? nextRaw.position}。${nextRaw.description ?? ''}`;
  }
  return nextRaw?.notice || reasonText(dispatchResult?.reason) || `已完成：${action?.label ?? action?.id}`;
}
