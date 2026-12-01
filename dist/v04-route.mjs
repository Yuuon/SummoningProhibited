/**
 * v0.4 Desire (《欲望》利己线) Frontend Route, Save Isolation, Dynamic Engine Loader & View Adapter.
 *
 * Independent module minimizing edits to shared v0.3 core (`app.mjs`, `hud-gl.mjs`, `scene-gl.mjs`)
 * so future Stage-4 transition merges stay clean.
 *
 * Design invariants:
 * - Zero hardcoded story names, node IDs, ending IDs, or score/grade formulas.
 * - Strictly isolates save keys: `summoning-prototype-v04:desire:self-interested` & `:home`.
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
export const V04_KNOWN_DESIRE_PROFILES = Object.freeze([V04_DESIRE_SELF_INTERESTED_PROFILE]);

export const V04_DESIRE_ENGINE_MODULES = Object.freeze([
  './v04-desire.mjs',
  './v04-desire-engine.mjs',
]);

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

const KNOWN_SELECTOR_KEYS = Object.freeze([V04_DESIRE_URL_PARAM, 'expedition', 'reform']);

function readParamValues(searchParams, key) {
  if (!searchParams) return [];
  if (typeof searchParams.getAll === 'function') return searchParams.getAll(key);
  const v = typeof searchParams.get === 'function' ? searchParams.get(key) : null;
  return v !== null ? [v] : [];
}

function unknownRouteResult({ desireParam = null, expeditionParam = null, routeError }) {
  return {
    mode: 'unknown',
    isContractRoute: false,
    isV03Expedition: false,
    isV04Desire: false,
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
 * Unified URL route resolver across legacy v0.1, v0.2 Reform, v0.3 Expedition, and v0.4 Desire.
 * Rejects unknown selector keys/values and co-occurring or duplicate selectors without writing to any save key.
 */
export function resolveCaseRoute(
  searchParams,
  { isKnownExpedition, saveKeyForExpedition, knownProfile, saveKeyForProfile } = {}
) {
  const desireValues = readParamValues(searchParams, V04_DESIRE_URL_PARAM);
  const expeditionValues = readParamValues(searchParams, 'expedition');
  const reformValues = readParamValues(searchParams, 'reform');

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
      desireParam,
      expeditionParam,
      routeError: '检测到未识别的路径选择参数；为保护既有存档，未写入任何存档键。',
    });
  }

  const totalSelectorOccurrences =
    desireValues.length + expeditionValues.length + reformValues.length;
  if (totalSelectorOccurrences > 1) {
    return unknownRouteResult({
      desireParam,
      expeditionParam,
      routeError: '检测到冲突或重复的试玩路径参数；为保护既有存档，未写入任何存档键。',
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
      desireParam,
      expeditionParam: null,
      routeError: '未识别的试玩参数；为保护既有存档，未写入默认存档键。',
    });
  }

  if (expeditionParam !== null) {
    if (typeof isKnownExpedition === 'function' && isKnownExpedition(expeditionParam)) {
      const saveKey = typeof saveKeyForExpedition === 'function' ? saveKeyForExpedition(expeditionParam) : null;
      return {
        mode: 'v03',
        isContractRoute: true,
        isV03Expedition: true,
        isV04Desire: false,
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
    desireParam: null,
    expeditionParam: null,
    routeProfile: undefined,
    unknownRouteParam: false,
    routeError: null,
    saveKey,
    homeKey: saveKey ? `${saveKey}:home` : null,
  };
}

function normalizeEngineExports(mod, modulePath) {
  const createFn =
    mod?.createV04DesireRun ??
    mod?.createDesireRun ??
    mod?.createV04Run ??
    mod?.createV03Run ??
    null;
  const viewFn =
    mod?.v04DesireView ??
    mod?.desireView ??
    mod?.v04View ??
    mod?.v03View ??
    null;
  const dispatchFn =
    mod?.v04DesireDispatch ??
    mod?.desireDispatch ??
    mod?.v04Dispatch ??
    mod?.v03Dispatch ??
    null;
  const loadSaveFn =
    mod?.loadV04DesireSave ??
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
      error: `v0.4《欲望》后端引擎（${modulePath}）缺少导出接口：${missing.join('、')}`,
    };
  }

  const saveKeyFn =
    typeof mod?.v04DesireSaveKeyForProfile === 'function'
      ? mod.v04DesireSaveKeyForProfile
      : typeof mod?.desireSaveKeyForProfile === 'function'
      ? mod.desireSaveKeyForProfile
      : typeof mod?.v04SaveKeyForProfile === 'function'
      ? mod.v04SaveKeyForProfile
      : typeof mod?.v03SaveKeyForProfile === 'function'
      ? mod.v03SaveKeyForProfile
      : null;

  const reviewFn =
    typeof mod?.v04DesireReview === 'function'
      ? mod.v04DesireReview
      : typeof mod?.desireReview === 'function'
      ? mod.desireReview
      : typeof mod?.v04Review === 'function'
      ? mod.v04Review
      : null;

  const profiles = Array.isArray(mod?.V04_DESIRE_PROFILES)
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
  let lastError = null;
  for (const modulePath of candidates) {
    try {
      const mod = await import(modulePath);
      return normalizeEngineExports(mod, modulePath);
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

function normalizeReportNotes(rawView) {
  const raw = rawView?.report?.notes;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(item => typeof item === 'string' && item.trim())
    .map(item => item.trim());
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

/**
 * Adapt backend v0.4 Desire `view(state)` snapshot into the unified WebGL view model,
 * preserving full compatibility with v0.3 mesh minimap, radial menus, confirm dialogs, and HUD.
 */
export function adaptV04DesireView(
  rawView,
  { saveNamespace = V04_DESIRE_SELF_INTERESTED_KEY, noticeOverride = null } = {}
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
    let meta = act.meta;
    if (
      act.v03Type === 'use' &&
      raw?.itemId === 'I06' &&
      !Array.isArray(raw?.meta?.consumes) &&
      act.toolUsesLeft != null
    ) {
      meta = {
        ...act.meta,
        consumes: [
          {
            label: `${act.toolName || '即时相机'}相纸`,
            amount: 1,
            unit: ` 张（当前剩 ${act.toolUsesLeft}${act.toolMaxUses != null ? '/' + act.toolMaxUses : ''}）`,
          },
        ],
      };
    }
    return detail !== act.detail || meta !== act.meta ? { ...act, detail, meta } : act;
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
    let capabilityNote =
      ev.capabilityNote ||
      (isClaim ? '仅作当事人／证人说法，不计作身份核验或历史付款事实。' : '');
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
      kicker: '时空管理局／v0.4 结案明细',
      notes,
      handoverSteps,
      entryContext: {
        ...settlement.entryContext,
        entryLabel: `独立试玩入口 · v0.4${rawView?.profile ? ' · ' + rawView.profile : ''}`,
        saveNamespace,
        isolationNote: '独立存档空间：读写独立于 v0.3《征战》及既有旧档与各自 :home 键，不混写旧版存档。',
      },
    };
  }

  const investigation = normalizeInvestigationV1(rawView?.investigation);

  return {
    ...base,
    isV04: true,
    routeKind: 'v04-desire',
    contractVersion: rawView?.contractVersion ?? '0.4',
    configId: rawView?.configId ?? null,
    firstEntrance: rawView?.firstEntrance ?? null,
    investigation,
    headerLabel: `v0.4 试玩  ·  ${base.title}`,
    clockBadge: base.parTime != null ? `基准 ${base.parTime}` : 'v0.4',
    walletBadge: base.parTime != null ? `基准 ${base.parTime} 时 · 独立档` : 'v0.4 独立档',
    actions,
    evidence,
    v03EvidenceSummary,
    settlement,
  };
}

/**
 * Synthesize user-facing discovery notice for v0.4 Desire, clearly marking [说法] vs [事实].
 */
export function synthesizeV04Notice(prior, nextRaw, action, dispatchResult = null) {
  const parts = [];
  if (typeof dispatchResult?.message === 'string' && dispatchResult.message.trim()) {
    parts.push(dispatchResult.message.trim());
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
              ? `${it.itemId === 'I06' ? '相纸 ' : '剩 '}${it.usesLeft}${it.maxUses != null ? '/' + it.maxUses : ''}`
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
      const exchangeLead =
        authoredSummary ||
        `已当面完成交割${amt ? '（' + amt + '）' : ''}。`;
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
      parts.push(
        `${stageText}：${offerLabel}${offer.detail ? '（' + offer.detail + '）' : ''}。尚未完成交割，尚不可送还。`
      );
    }
  }
  if (parts.length) return parts.join('\n');
  if (nextRaw?.position && nextRaw.position !== prior?.position) {
    const dest = (nextRaw.region?.nodes ?? []).find(n => n.id === nextRaw.position);
    return `已到达${dest?.label ?? nextRaw.position}。${nextRaw.description ?? ''}`;
  }
  return nextRaw?.notice || reasonText(dispatchResult?.reason) || `已完成：${action?.label ?? action?.id}`;
}
