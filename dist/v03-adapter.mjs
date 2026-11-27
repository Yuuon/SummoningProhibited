/**
 * v0.3 Frontend Contract Adapter & Dynamic Engine Loader.
 *
 * Strictly adheres to:
 * - artifacts/stage1/interface.md
 * - M0 联调约定 (view(state) / dispatch(state, command))
 * - backend-contract-draft.md
 *
 * Design invariants:
 * - Zero hardcoded story names, node IDs, ending IDs, or score/grade formulas.
 * - Never fabricates traversability from edges or coordinates; travel gates come ONLY from `view.actions[]`.
 * - Never treats "revealed in region.nodes" as "visited"; reads explicit `visited` list/flag.
 * - Never reads or writes legacy v0.1/v0.2 save keys (`summoning-prototype-v01*` except shared `:settings`).
 */

export const V03_EXPEDITION_WARY_KEY = 'summoning-prototype-v03:expedition:wary';
export const V03_EXPEDITION_WARY_HOME_KEY = V03_EXPEDITION_WARY_KEY + ':home';
export const V03_EXPEDITION_INDECISIVE_KEY = 'summoning-prototype-v03:expedition:indecisive';
export const V03_EXPEDITION_INDECISIVE_HOME_KEY = V03_EXPEDITION_INDECISIVE_KEY + ':home';
export const V03_KNOWN_EXPEDITIONS = Object.freeze(['wary', 'indecisive']);

export function isKnownExpedition(profile) {
  return typeof profile === 'string' && V03_KNOWN_EXPEDITIONS.includes(profile);
}

export function saveKeyForExpedition(profile) {
  if (!isKnownExpedition(profile)) return null;
  return `summoning-prototype-v03:expedition:${profile}`;
}

export function homeKeyForExpedition(profile) {
  const key = saveKeyForExpedition(profile);
  return key ? `${key}:home` : null;
}

/**
 * Create a new v0.3 run for the requested profile while staying 100% compatible with
 * Stage-1 single-argument `createV03Run(seed)` for `wary` and Stage-2 `createV03Run(seed, profile)`.
 */
export function createV03RunForProfile(engine, seed = 0, profile = 'wary') {
  if (!engine || typeof engine.createV03Run !== 'function') {
    throw new TypeError('v0.3 后端引擎未就绪');
  }
  const targetProfile = profile || 'wary';
  const state =
    targetProfile === 'wary'
      ? engine.createV03Run(seed)
      : engine.createV03Run(seed, targetProfile);
  if (!state || typeof state !== 'object') {
    throw new TypeError(`v0.3 后端引擎未能为性格 ${targetProfile} 创建有效状态`);
  }
  if (state.profile && state.profile !== targetProfile) {
    throw new RangeError(`v0.3 后端引擎暂未支持性格「${targetProfile}」（当前返回：${state.profile}）`);
  }
  return state;
}

export async function loadV03Engine(modulePath = './v03-engine.mjs') {
  try {
    const mod = await import(modulePath);
    const required = ['createV03Run', 'v03View', 'v03Dispatch', 'loadV03Save'];
    const missing = required.filter(fn => typeof mod?.[fn] !== 'function');
    if (missing.length > 0) {
      return {
        ok: false,
        engine: null,
        error: `v0.3 后端引擎缺少导出接口：${missing.join('、')}`,
      };
    }
    return {
      ok: true,
      engine: {
        createV03Run: mod.createV03Run,
        v03View: mod.v03View,
        v03Dispatch: mod.v03Dispatch,
        loadV03Save: mod.loadV03Save,
        v03SaveKeyForProfile: typeof mod.v03SaveKeyForProfile === 'function' ? mod.v03SaveKeyForProfile : null,
        profiles: Array.isArray(mod.V03_PROFILES) ? [...mod.V03_PROFILES] : ['wary'],
      },
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      engine: null,
      error: `尚未检测到 v0.3 后端引擎（${modulePath}）：${err?.message || '模块未就绪'}`,
    };
  }
}

export function reasonText(reason) {
  if (reason == null) return null;
  if (typeof reason === 'string') return reason || null;
  if (typeof reason === 'object') return reason.text || reason.message || reason.code || null;
  return String(reason);
}

export function reasonCode(reason) {
  if (reason && typeof reason === 'object' && typeof reason.code === 'string') return reason.code;
  return null;
}

function normalizeMode(raw) {
  const m = String(raw ?? 'visible').toLowerCase();
  if (m === 'hidden') return 'hidden';
  if (m === 'tool' || m === 'reveal' || m === 'revealed' || m === 'tool-only') return 'tool';
  return 'visible';
}

function extractNodeCoords(node) {
  const u = Number.isFinite(node?.u)
    ? node.u
    : Number.isFinite(node?.x)
    ? node.x
    : Number.isFinite(node?.layout?.u)
    ? node.layout.u
    : Number.isFinite(node?.layout?.x)
    ? node.layout.x
    : Number.isFinite(node?.pos?.x)
    ? node.pos.x
    : Number.isFinite(node?.coords?.x)
    ? node.coords.x
    : null;
  const v = Number.isFinite(node?.v)
    ? node.v
    : Number.isFinite(node?.y)
    ? node.y
    : Number.isFinite(node?.layout?.v)
    ? node.layout.v
    : Number.isFinite(node?.layout?.y)
    ? node.layout.y
    : Number.isFinite(node?.pos?.y)
    ? node.pos.y
    : Number.isFinite(node?.coords?.y)
    ? node.coords.y
    : null;
  return { u, v };
}

function extractVisitedSet(rawView) {
  const set = new Set();
  const listCandidates = [
    rawView?.visited,
    rawView?.visitedNodeIds,
    rawView?.visitedNodes,
    rawView?.region?.visited,
    rawView?.region?.visitedNodeIds,
    rawView?.location?.visitedNodeIds,
  ];
  for (const list of listCandidates) {
    if (Array.isArray(list)) {
      for (const id of list) {
        if (typeof id === 'string') set.add(id);
      }
    }
  }
  for (const n of rawView?.region?.nodes ?? []) {
    if (n?.visited === true && typeof n.id === 'string') set.add(n.id);
  }
  if (typeof rawView?.position === 'string') set.add(rawView.position);
  return set;
}

function extractHotspots(rawView, currentNode) {
  const position = rawView?.position;
  const sources = [
    rawView?.hotspots,
    rawView?.sceneHotspots,
    rawView?.authoredHotspots,
    rawView?.region?.hotspots,
    currentNode?.hotspots,
  ];
  let list = [];
  for (const src of sources) {
    if (Array.isArray(src)) {
      list = src;
      break;
    }
    if (src && typeof src === 'object' && position && Array.isArray(src[position])) {
      list = src[position];
      break;
    }
  }
  return list
    .map(h => {
      if (!h || typeof h !== 'object') return null;
      const u = Number.isFinite(h.u)
        ? h.u
        : Number.isFinite(h.x)
        ? h.x
        : Number.isFinite(h.pos?.x)
        ? h.pos.x
        : Number.isFinite(h.position?.x)
        ? h.position.x
        : Number.isFinite(h.position?.u)
        ? h.position.u
        : 0.5;
      const v = Number.isFinite(h.v)
        ? h.v
        : Number.isFinite(h.y)
        ? h.y
        : Number.isFinite(h.pos?.y)
        ? h.pos.y
        : Number.isFinite(h.position?.y)
        ? h.position.y
        : Number.isFinite(h.position?.v)
        ? h.position.v
        : 0.6;
      const actionIds = Array.isArray(h.actions)
        ? h.actions
        : Array.isArray(h.actionIds)
        ? h.actionIds
        : typeof h.actionId === 'string'
        ? [h.actionId]
        : [];
      return {
        id: String(h.id ?? ''),
        label: String(h.label ?? h.name ?? h.id ?? '目标'),
        description: String(h.description ?? h.detail ?? ''),
        kind: h.kind ?? h.sprite ?? 'notice',
        u,
        v,
        mode: normalizeMode(h.mode ?? h.visibility ?? h.type),
        actions: actionIds.filter(a => typeof a === 'string'),
        liveOnly: !!h.liveOnly,
        dialogue: h.dialogue,
        portraitKind: h.portraitKind ?? null,
      };
    })
    .filter(h => h && h.id);
}

function normalizeBox(rawBox) {
  if (!rawBox || typeof rawBox !== 'object') {
    return { width: 3, height: 3, items: [] };
  }
  const width = Number.isSafeInteger(rawBox.width) && rawBox.width > 0 ? rawBox.width : 3;
  const height = Number.isSafeInteger(rawBox.height) && rawBox.height > 0 ? rawBox.height : 3;
  const items = Array.isArray(rawBox.items)
    ? rawBox.items.map(it => {
        const rotation = it?.rotation === 90 ? 90 : 0;
        const baseW = Number.isSafeInteger(it?.width) && it.width > 0 ? it.width : 1;
        const baseH = Number.isSafeInteger(it?.height) && it.height > 0 ? it.height : 1;
        const usesLeft = it?.usesLeft ?? it?.remainingUses ?? it?.charges ?? it?.shotsLeft ?? null;
        const maxUses = it?.maxUses ?? it?.capacity ?? it?.maxCharges ?? it?.maxShots ?? null;
        return {
          instanceId: String(it?.instanceId ?? it?.id ?? it?.itemId ?? ''),
          itemId: String(it?.itemId ?? it?.id ?? ''),
          id: String(it?.instanceId ?? it?.itemId ?? it?.id ?? ''),
          name: String(it?.label ?? it?.name ?? it?.itemId ?? '物件'),
          detail: String(it?.detail ?? it?.description ?? ''),
          origin: it?.origin ?? null,
          x: Number.isSafeInteger(it?.x) ? it.x : null,
          y: Number.isSafeInteger(it?.y) ? it.y : null,
          width: rotation === 90 ? baseH : baseW,
          height: rotation === 90 ? baseW : baseH,
          rotation,
          rotatable: !!it?.rotatable,
          usesLeft: usesLeft != null && Number.isFinite(Number(usesLeft)) ? Number(usesLeft) : null,
          maxUses: maxUses != null && Number.isFinite(Number(maxUses)) ? Number(maxUses) : null,
          consumableUses: usesLeft != null || maxUses != null,
        };
      })
    : [];
  return { width, height, items };
}

const CAPABILITY_LABELS = Object.freeze({
  identity: '身份核对',
  'seal.inspect': '可核验火漆封印',
  'paper.number': '纸面编号',
  'paper.date': '纸面日期',
  'paper.wording': '纸面措辞',
  'paper.signature': '纸面签收栏',
  'appearance.wrist': '外观特征',
});

export function formatCapabilityLabel(cap) {
  const key = String(cap ?? '');
  return CAPABILITY_LABELS[key] || key;
}

function normalizeUseTargets(action) {
  const rawList =
    action?.targets ??
    action?.subjects ??
    action?.options ??
    action?.choices ??
    action?.candidates ??
    action?.targetOptions ??
    null;
  if (!Array.isArray(rawList)) return null;
  return rawList.map(entry => {
    if (entry && typeof entry === 'object') {
      const id = String(entry.id ?? entry.targetId ?? entry.subjectId ?? entry.objectId ?? entry.value ?? '');
      const disabled = entry.enabled === false || entry.disabled === true;
      return {
        id,
        label: String(entry.label ?? entry.name ?? entry.title ?? id),
        description: String(entry.description ?? entry.detail ?? ''),
        disabled,
        disabledReason: reasonText(entry.disabledReason),
        cost: Number.isFinite(Number(entry.cost)) ? Number(entry.cost) : null,
        argKey: action.targetArgKey ?? action.argKey ?? entry.argKey ?? 'targetId',
        args: entry.args && typeof entry.args === 'object' ? { ...entry.args } : null,
      };
    }
    const id = String(entry);
    return {
      id,
      label: id,
      description: '',
      disabled: false,
      disabledReason: null,
      cost: null,
      argKey: action.targetArgKey ?? action.argKey ?? 'targetId',
      args: null,
    };
  });
}

/**
 * Expand all `use` target choices for a specific box item at the current location.
 * Works identically for per-target `use` actions and parameterized `use` actions.
 */
export function getUseActionsForItem(viewModel, itemId) {
  if (!viewModel || !itemId) return [];
  const boxItem = (viewModel.v03Box?.items ?? []).find(
    it => it.id === itemId || it.instanceId === itemId || it.itemId === itemId
  );
  const matchIds = new Set([itemId, boxItem?.id, boxItem?.instanceId, boxItem?.itemId].filter(Boolean));
  const out = [];
  for (const act of viewModel.actions ?? []) {
    if (act.v03Type !== 'use') continue;
    const actItemIds = [act.itemId, act.rawItemId, act.v03Args?.instanceId, act.v03Args?.itemId].filter(Boolean);
    if (!actItemIds.some(id => matchIds.has(id))) continue;
    if (Array.isArray(act.useTargets) && act.useTargets.length > 0) {
      for (const t of act.useTargets) {
        const disabled = act.disabled || t.disabled;
        const extraArgs = t.args ? { ...t.args } : { [t.argKey || 'targetId']: t.id };
        out.push({
          key: `${act.id}::${t.id}`,
          action: act,
          extraArgs,
          label: t.label || act.label,
          targetLabel: t.label || act.meta?.target || act.label,
          description: t.description || act.detail || '',
          cost: t.cost ?? act.cost,
          disabled,
          disabledReason: t.disabledReason || act.disabledReason,
        });
      }
    } else {
      out.push({
        key: act.id,
        action: act,
        extraArgs: null,
        label: act.label,
        targetLabel: act.meta?.target || act.targetLabel || act.label,
        description: act.detail || '',
        cost: act.cost,
        disabled: act.disabled,
        disabledReason: act.disabledReason,
      });
    }
  }
  return out;
}

function actionGroupFromV03(a) {
  if (a.group) return a.group;
  if (a.type === 'travel') return 'navigate';
  if (a.type === 'use' || a.type === 'pairMatch') return 'item';
  if (a.type === 'wait') return 'wait';
  if (a.type === 'transition') return 'resupply';
  return 'inspect';
}

function formatSignedDelta(value) {
  if (value == null || !Number.isFinite(Number(value))) return '--';
  const n = Number(value);
  if (n === 0) return '0';
  return n > 0 ? `+${n}` : String(n);
}

function formatScoreNumber(value) {
  if (value == null || !Number.isFinite(Number(value))) return '--';
  return String(Number(value));
}

function buildSettlementModel(rawView, saveNamespace) {
  const report = rawView?.report ?? null;
  const b = report?.breakdown ?? null;
  const elapsed = b?.elapsed ?? rawView?.elapsed ?? 0;
  const parTime = b?.parTime !== undefined ? b.parTime : rawView?.parTime ?? null;
  const timeLimit = rawView?.timeLimit ?? null;
  const remaining = timeLimit != null ? Math.max(0, timeLimit - elapsed) : null;

  const solutionValue =
    report?.solutionLabel ||
    report?.endingLabel ||
    b?.solutionLabel ||
    b?.solution ||
    (b?.baseTier === 'optimal' ? '优解档' : b?.baseTier === 'other' ? '常规档' : b?.baseTier) ||
    report?.endingId ||
    (rawView?.phase === 'failed' ? '未结案' : '--');

  const solutionSub = [
    report?.endingId || null,
    b?.baseTier ? `档位：${b.baseTier}` : null,
  ]
    .filter(Boolean)
    .join(' · ') || '按后端结案记录显示';

  const baseScoreVal = b ? b.baseScore : null;
  const timeAdjVal = b ? b.timeAdjustment : null;
  const totalVal = b ? (b.total !== undefined ? b.total : b.totalScore) : null;

  let timeAdjSub = '按实际耗时与基准核算';
  if (parTime != null && Number.isFinite(Number(parTime))) {
    const diff = elapsed - Number(parTime);
    if (diff === 0) timeAdjSub = '实际耗时等于 parTime（调整 0）';
    else if (diff < 0) timeAdjSub = `快于 parTime ${Math.abs(diff)} 时`;
    else timeAdjSub = `慢于 parTime ${diff} 时`;
  }

  let deltaLabel = '未提供 parTime 基准';
  let comparisonState = 'none';
  if (parTime != null && Number.isFinite(Number(parTime))) {
    const diff = elapsed - Number(parTime);
    if (diff === 0) {
      deltaLabel = `实际耗时 ${elapsed} 时 = parTime ${parTime} 时（差值 0）`;
      comparisonState = 'on_par';
    } else if (diff < 0) {
      deltaLabel = `实际耗时 ${elapsed} 时，快于 parTime ${parTime} 时（提前 ${Math.abs(diff)} 时）`;
      comparisonState = 'faster';
    } else {
      deltaLabel = `实际耗时 ${elapsed} 时，超出 parTime ${parTime} 时（延迟 ${diff} 时）`;
      comparisonState = 'slower';
    }
  }
  if (remaining != null) {
    deltaLabel += ` · 剩余预算 ${remaining} 时`;
  }

  const transitionActions = (rawView?.actions ?? [])
    .filter(a => a.type === 'transition')
    .map(a => ({
      ...a,
      disabled: a.enabled === false || a.disabled === true,
      disabledReason: reasonText(a.disabledReason),
    }));

  const outcomeLines = [];
  const rawOutcome = report?.outcome;
  if (rawOutcome && typeof rawOutcome === 'object') {
    if (rawOutcome.quote) {
      const speaker = rawOutcome.speaker ? `${rawOutcome.speaker}：` : '';
      outcomeLines.push(`${speaker}“${rawOutcome.quote}”`);
    }
    if (rawOutcome.result) outcomeLines.push(String(rawOutcome.result));
    else if (rawOutcome.summary) outcomeLines.push(String(rawOutcome.summary));
  } else if (typeof rawOutcome === 'string' && rawOutcome.trim()) {
    outcomeLines.push(rawOutcome.trim());
  }
  for (const field of [report?.heroReason, report?.statement, report?.summary, report?.result, report?.narrative]) {
    if (typeof field === 'string' && field.trim() && !outcomeLines.includes(field.trim())) {
      outcomeLines.push(field.trim());
    }
  }
  if (!outcomeLines.length) {
    outcomeLines.push(
      rawView?.notice ||
        (b?.policy ? `评分策略：${b.policy}${b.configId ? ' · ' + b.configId : ''}` : '结案明细由后端视图直接提供。')
    );
  }

  return {
    report,
    breakdown: b,
    entryContext: {
      entryLabel: `独立试玩入口 · v0.3${rawView?.profile ? ' · ' + rawView.profile : ''}`,
      saveNamespace,
      isolationNote: '独立存档空间：读写独立于其他性格与既有三份旧档及其 :home 键，不合并旧版钱包。',
    },
    caseHeader: {
      caseTitle: rawView?.title || rawView?.caseTitle || report?.caseId || rawView?.caseId || '外勤结案',
      outcomeStatus:
        rawView?.phase === 'failed'
          ? '本轮中止'
          : report?.endingLabel || report?.endingId || '已结案',
      summary: outcomeLines.join(' '),
      outcomeLines,
    },
    scoreColumns: [
      {
        id: 'solution',
        title: '解法',
        valueText: String(solutionValue),
        subText: solutionSub,
      },
      {
        id: 'baseScore',
        title: '起评分',
        numericValue: baseScoreVal ?? null,
        valueText: formatScoreNumber(baseScoreVal),
        subText: b?.policy ? `策略：${b.policy}` : '后端起评分',
      },
      {
        id: 'timeAdjustment',
        title: '耗时调整',
        numericValue: timeAdjVal ?? null,
        valueText: formatSignedDelta(timeAdjVal),
        subText: timeAdjSub,
      },
      {
        id: 'totalScore',
        title: '总分',
        numericValue: totalVal ?? null,
        valueText: formatScoreNumber(totalVal),
        subText:
          b?.cleverBonus != null
            ? `巧解预留：${b.cleverBonus}`
            : '无额外评级折算（前端不补算）',
      },
    ],
    timeComparison: {
      elapsedTime: elapsed,
      parTime: parTime != null && Number.isFinite(Number(parTime)) ? Number(parTime) : null,
      timeLimit,
      remainingTime: remaining,
      elapsedLabel:
        timeLimit != null
          ? `实际耗时：${elapsed} / 预算 ${timeLimit} 时`
          : `实际耗时：${elapsed} 时`,
      parLabel:
        parTime != null && Number.isFinite(Number(parTime))
          ? `基准 parTime：${parTime} 时`
          : '基准 parTime：未配置',
      deltaLabel,
      comparisonState,
    },
    transitionPreview: Array.isArray(rawView?.transitionPreview) ? rawView.transitionPreview : null,
    transitionActions,
  };
}

/**
 * Build the exact v0.3 dispatch command DTO for a normalized action.
 */
export function buildV03Command(rawView, action, extraArgs = null) {
  const type = action?.v03Type || action?.type || 'interact';
  const args = {
    ...(action?.v03Args && typeof action.v03Args === 'object' ? action.v03Args : {}),
    ...(extraArgs && typeof extraArgs === 'object' ? extraArgs : {}),
  };
  if (type === 'travel' && !args.edgeId) {
    const edgeId = action?.edgeId || action?.target || null;
    if (edgeId) args.edgeId = edgeId;
  }
  if (type === 'transition' && !args.mode) {
    const mode = action?.mode || action?.target || null;
    if (mode) args.mode = mode;
  }
  return {
    type,
    actionId: action.id,
    revision: rawView?.revision ?? 0,
    args,
  };
}

/**
 * Adapt backend `v03View(state)` DTO into unified WebGL view model.
 */
export function adaptV03View(rawView, { saveNamespace = V03_EXPEDITION_WARY_KEY, noticeOverride = null } = {}) {
  const position = rawView?.position ?? null;
  const rawNodes = Array.isArray(rawView?.region?.nodes) ? rawView.region.nodes : [];
  const rawEdges = Array.isArray(rawView?.region?.edges) ? rawView.region.edges : [];
  const rawActions = Array.isArray(rawView?.actions) ? rawView.actions : [];
  const visitedSet = extractVisitedSet(rawView);
  const box = normalizeBox(rawView?.box);

  const rawEdgeById = new Map(rawEdges.map(e => [e.id, e]));
  const rawNodeById = new Map(rawNodes.map(n => [n.id, n]));

  // Normalize all actions strictly from backend `rawView.actions`.
  const normalizedActions = rawActions.map(a => {
    const disabled = a.enabled === false || a.disabled === true;
    const dText = reasonText(a.disabledReason);
    const dCode = reasonCode(a.disabledReason);
    const isTravel = a.type === 'travel';
    const matchedEdge = isTravel
      ? rawEdgeById.get(a.target) ||
        (a.edgeId ? rawEdgeById.get(a.edgeId) : null) ||
        (a.args?.edgeId ? rawEdgeById.get(a.args.edgeId) : null) ||
        rawEdges.find(e => e.from === position && e.to === a.target) ||
        null
      : null;
    const destNode = matchedEdge ? rawNodeById.get(matchedEdge.to) : null;
    const toolId = a.itemId ?? a.instanceId ?? a.toolId ?? a.args?.instanceId ?? a.args?.itemId ?? null;
    const toolObj = toolId
      ? box.items.find(it => it.instanceId === toolId || it.itemId === toolId || it.id === toolId)
      : a.type === 'use'
      ? box.items.find(it => it.consumableUses) ?? null
      : null;
    const tools = Array.isArray(a.meta?.tools)
      ? a.meta.tools
      : toolObj
      ? [toolObj.name]
      : [];
    const consumes = Array.isArray(a.meta?.consumes)
      ? a.meta.consumes
      : a.type === 'use' && toolObj?.consumableUses
      ? [
          {
            label: `${toolObj.name}使用次数`,
            amount: 1,
            unit:
              toolObj.usesLeft != null
                ? `次（当前剩 ${toolObj.usesLeft}${toolObj.maxUses != null ? '/' + toolObj.maxUses : ''}）`
                : '次',
          },
        ]
      : [];
    const targetLabel =
      a.meta?.target ||
      a.targetLabel ||
      (isTravel && destNode ? destNode.label || destNode.name || destNode.id : null) ||
      null;
    const useTargets = a.type === 'use' ? normalizeUseTargets(a) : null;

    return {
      id: a.id,
      v03Type: a.type,
      type: a.type,
      target: a.target ?? null,
      targetLabel,
      edgeId: matchedEdge?.id ?? (isTravel ? a.target ?? null : null),
      toNodeId: matchedEdge?.to ?? null,
      label: a.label ?? a.id,
      cost: Number.isFinite(Number(a.cost)) ? Number(a.cost) : 0,
      detail: a.detail ?? a.description ?? (isTravel && destNode?.description ? destNode.description : ''),
      group: actionGroupFromV03(a),
      itemId: toolObj?.id ?? toolId,
      rawItemId: toolId,
      toolName: toolObj?.name ?? a.toolName ?? null,
      toolUsesLeft: toolObj?.usesLeft ?? null,
      toolMaxUses: toolObj?.maxUses ?? null,
      useTargets,
      disabled,
      enabled: !disabled,
      posture: disabled ? 'locked' : 'available',
      disabledReason: dText,
      disabledCode: dCode,
      v03Args: a.args ?? null,
      meta: {
        target: targetLabel,
        tools,
        consumes,
      },
    };
  });

  // Map travel actions by edgeId and by destination nodeId (ONLY for edges starting at `position`!).
  const travelByEdgeId = new Map();
  const travelActionsByDest = new Map();
  for (const act of normalizedActions) {
    if (act.v03Type !== 'travel') continue;
    const edge = act.edgeId ? rawEdgeById.get(act.edgeId) : null;
    if (edge) {
      travelByEdgeId.set(edge.id, act);
      if (edge.from === position) {
        if (!travelActionsByDest.has(edge.to)) travelActionsByDest.set(edge.to, []);
        travelActionsByDest.get(edge.to).push(act);
      }
    } else if (act.toNodeId) {
      if (!travelActionsByDest.has(act.toNodeId)) travelActionsByDest.set(act.toNodeId, []);
      travelActionsByDest.get(act.toNodeId).push(act);
    }
  }

  // Group directed edges into visual edges (pairing truly opposing A->B & B->A edges 1-to-1,
  // choosing the outgoing direction ONLY when `position` is an endpoint of that pair).
  const consumed = new Set();
  const visualEdges = [];
  for (let i = 0; i < rawEdges.length; i++) {
    if (consumed.has(i)) continue;
    const edge = rawEdges[i];
    let reverseIndex = -1;
    if (edge.from !== edge.to) {
      for (let j = i + 1; j < rawEdges.length; j++) {
        if (consumed.has(j)) continue;
        const candidate = rawEdges[j];
        if (candidate.from === edge.to && candidate.to === edge.from) {
          reverseIndex = j;
          break;
        }
      }
    }
    if (reverseIndex !== -1) {
      consumed.add(i);
      consumed.add(reverseIndex);
      const reverseEdge = rawEdges[reverseIndex];
      const outFromCurrent =
        edge.from === position
          ? edge
          : edge.to === position
          ? reverseEdge
          : null;
      const chosen = outFromCurrent ?? edge;
      const travelAct = outFromCurrent ? travelByEdgeId.get(outFromCurrent.id) ?? null : null;
      visualEdges.push({
        id: chosen.id,
        from: chosen.from,
        to: chosen.to,
        bidirectional: true,
        cost: travelAct ? travelAct.cost : chosen.cost,
        activeFromCurrent: !!travelAct && !travelAct.disabled,
        blockedFromCurrent: !!travelAct && travelAct.disabled,
        infoOnlyFromCurrent: !!outFromCurrent && !travelAct,
        traversed: visitedSet.has(chosen.from) && visitedSet.has(chosen.to),
      });
    } else {
      consumed.add(i);
      const travelAct = edge.from === position ? travelByEdgeId.get(edge.id) ?? null : null;
      visualEdges.push({
        id: edge.id,
        from: edge.from,
        to: edge.to,
        bidirectional: false,
        cost: travelAct ? travelAct.cost : edge.cost,
        activeFromCurrent: !!travelAct && !travelAct.disabled,
        blockedFromCurrent: !!travelAct && travelAct.disabled,
        infoOnlyFromCurrent: edge.from === position && !travelAct,
        traversed: visitedSet.has(edge.from) && visitedSet.has(edge.to),
      });
    }
  }

  // Build normalized region graph nodes strictly from revealed `rawView.region.nodes`.
  const graphNodes = rawNodes.map(n => {
    const isCurrent = n.id === position;
    const visited = visitedSet.has(n.id);
    const { u, v } = extractNodeCoords(n);
    const shortName = String(n.shortLabel ?? n.shortName ?? n.label ?? n.name ?? n.id);
    const label = String(n.label ?? n.name ?? n.id);
    const travelActions = travelActionsByDest.get(n.id) ?? [];
    const enabledTravel = travelActions.find(a => !a.disabled) ?? null;
    const disabledTravel = !enabledTravel ? travelActions.find(a => a.disabled) ?? null : null;
    const hasOutgoingMapEdge = rawEdges.some(e => e.from === position && e.to === n.id);

    let displayState = visited ? 'visited-far' : 'unvisited-far';
    if (isCurrent) displayState = 'current';
    else if (enabledTravel) displayState = visited ? 'visited-adjacent' : 'unvisited-adjacent';
    else if (disabledTravel) displayState = 'blocked';

    return {
      id: n.id,
      code: n.code ?? n.id,
      shortName,
      label,
      description: String(n.description ?? ''),
      u,
      v,
      terminal: !!n.terminal,
      isCurrent,
      visited,
      canTravel: !!enabledTravel,
      blockedTravel: !!disabledTravel,
      hasOutgoingMapEdge,
      travelActions,
      actionId: enabledTravel?.id ?? disabledTravel?.id ?? null,
      travelCost: enabledTravel?.cost ?? disabledTravel?.cost ?? null,
      disabledReason: disabledTravel?.disabledReason ?? null,
      disabledCode: disabledTravel?.disabledCode ?? null,
      displayState,
    };
  });

  const currentRawNode = rawNodeById.get(position) ?? rawNodes[0] ?? null;
  const currentGraphNode = graphNodes.find(n => n.id === position) ?? graphNodes[0] ?? null;
  const authoredHotspots = extractHotspots(rawView, currentRawNode);

  const elapsed = Number.isFinite(Number(rawView?.elapsed)) ? Number(rawView.elapsed) : 0;
  const timeLimit =
    rawView?.timeLimit != null && Number.isFinite(Number(rawView.timeLimit))
      ? Number(rawView.timeLimit)
      : null;
  const parTime =
    rawView?.parTime != null && Number.isFinite(Number(rawView.parTime))
      ? Number(rawView.parTime)
      : null;
  const remaining = timeLimit != null ? Math.max(0, timeLimit - elapsed) : null;
  const phase = rawView?.report ? 'complete' : rawView?.phase ?? 'explore';

  const rawEvidence = Array.isArray(rawView?.evidence) ? rawView.evidence : [];
  const evLabelById = new Map(rawEvidence.map(ev => [ev.id, ev.label ?? ev.title ?? ev.id]));
  const evBySource = new Map();
  for (const ev of rawEvidence) {
    if (!ev?.source) continue;
    if (!evBySource.has(ev.source)) evBySource.set(ev.source, []);
    evBySource.get(ev.source).push(ev);
  }

  const evidence = rawEvidence.map(ev => {
    const capabilities = Array.isArray(ev.capabilities) ? ev.capabilities : [];
    const mediaRaw = String(ev.media ?? ev.medium ?? ev.format ?? ev.role ?? '').toLowerCase();
    const derivedFrom = ev.derivedFrom ?? ev.photoOf ?? ev.copiedFrom ?? null;
    const isPhoto =
      ev.isPhoto === true ||
      ev.role === 'photo' ||
      ev.kind === 'photo' ||
      mediaRaw === 'photo' ||
      Boolean(derivedFrom);
    const hasSealInspect = capabilities.includes('seal.inspect');
    const isTraitCue = ev.role === 'traitCue';
    const isOriginal =
      !isPhoto &&
      (ev.isOriginal === true ||
        mediaRaw === 'original' ||
        hasSealInspect);

    let mediaKind = 'fact';
    let mediaBadge = '确定事实';
    if (isPhoto) {
      mediaKind = 'photo';
      mediaBadge = '现场照片';
    } else if (isOriginal) {
      mediaKind = 'original';
      mediaBadge = '原件';
    } else if (isTraitCue) {
      mediaKind = 'traitCue';
      mediaBadge = '性格线索';
    } else if (ev.kind === 'claim') {
      mediaKind = 'claim';
      mediaBadge = '人物说法';
    }

    const sameSourceGroup = ev.source ? evBySource.get(ev.source) ?? [ev] : [ev];
    const sameSourcePeers = sameSourceGroup
      .filter(other => other.id !== ev.id)
      .map(other => other.label ?? other.title ?? other.id);
    const derivedFromLabel =
      ev.derivedFromLabel ??
      (derivedFrom
        ? evLabelById.get(derivedFrom) ?? `现场原件（${ev.sourceLabel ?? '现场物件'}）`
        : null);
    const capabilityLabels = capabilities.map(formatCapabilityLabel);
    const cannotVerifySeal =
      ev.canVerifySeal === false ||
      ev.sealVerifiable === false ||
      (isPhoto && !hasSealInspect);

    let capabilityNote = ev.limitationText || ev.capabilityNote || '';
    if (!capabilityNote) {
      if (isPhoto) {
        const capText = capabilityLabels.length ? `保留：${capabilityLabels.join('、')}；` : '';
        capabilityNote = `${capText}照片不替代原件，不可核验火漆，也不增加独立来源。`;
      } else if (hasSealInspect) {
        capabilityNote = `原件持有（${capabilityLabels.join('、')}）。`;
      } else if (isTraitCue) {
        capabilityNote = '反映当事人行事特点，不计作身份核对来源。';
      } else if (capabilityLabels.length) {
        capabilityNote = `可证属性：${capabilityLabels.join('、')}`;
      }
    }

    return {
      id: ev.id,
      title: ev.label ?? ev.title ?? ev.id,
      label: ev.label ?? ev.title ?? ev.id,
      text:
        ev.text ??
        ev.detail ??
        (capabilityLabels.length ? `可证属性：${capabilityLabels.join('、')}` : ''),
      kind: ev.kind ?? 'fact',
      role: ev.role ?? null,
      mediaKind,
      mediaBadge,
      isPhoto,
      isOriginal,
      isTraitCue,
      cannotVerifySeal,
      source: ev.source ?? null,
      sourceLabel: ev.sourceLabel ?? ev.source ?? null,
      sameSourceCount: sameSourceGroup.length,
      sameSourcePeers,
      derivedFrom,
      derivedFromLabel,
      capabilities,
      capabilityLabels,
      capabilityNote,
    };
  });

  const v03EvidenceSummary = {
    totalCount: evidence.length,
    uniqueSourceCount: evBySource.size,
    photoCount: evidence.filter(e => e.isPhoto).length,
    originalCount: evidence.filter(e => e.isOriginal).length,
    claimCount: evidence.filter(e => e.kind === 'claim').length,
    traitCueCount: evidence.filter(e => e.isTraitCue).length,
  };

  const rawIdentity = rawView?.identity;
  const identityConfirmed =
    typeof rawIdentity === 'boolean'
      ? rawIdentity
      : typeof rawIdentity === 'string'
      ? true
      : !!rawIdentity?.confirmed;
  const verifiedSources = Array.isArray(rawIdentity?.verifiedSources)
    ? rawIdentity.verifiedSources
    : [];

  const title = rawView?.title || rawView?.caseTitle || rawView?.caseId || 'v0.3 试玩';
  const areaDescription = currentRawNode?.description || rawView?.description || '';
  const notice = noticeOverride ?? rawView?.notice ?? areaDescription;

  return {
    isV03: true,
    rawV03: rawView,
    contractVersion: rawView?.contractVersion ?? '0.3',
    revision: rawView?.revision ?? 0,
    caseId: rawView?.caseId ?? null,
    profile: rawView?.profile ?? null,
    phase,
    caseIndex: 0,
    title,
    headerLabel: `v0.3 试玩  ·  ${title}`,
    area: {
      id: currentRawNode?.id ?? position ?? 'unknown',
      name: currentRawNode?.label ?? currentRawNode?.name ?? position ?? '未知地点',
      shortName: currentGraphNode?.shortName ?? position ?? '',
      description: areaDescription,
      image: currentRawNode?.image ?? null,
    },
    areas: graphNodes.map(n => ({ id: n.id, name: n.shortName, current: n.isCurrent })),
    regionGraph: {
      graphId: rawView?.region?.id ?? 'v03-region',
      nodes: graphNodes,
      edges: visualEdges,
    },
    position,
    elapsed,
    parTime,
    timeLimit,
    time: remaining ?? elapsed,
    moment: rawView?.moment ?? (parTime != null && elapsed >= parTime ? '临近基准' : '调查中'),
    health: 6,
    healthLabel: identityConfirmed ? '身份已认' : '调查中',
    wallet: null,
    notice,
    authoredHotspots,
    actions: normalizedActions,
    items: box.items,
    v03Box: box,
    evidence,
    v03EvidenceSummary,
    suspects: Array.isArray(rawView?.suspects) ? rawView.suspects : [],
    identity: identityConfirmed ? rawIdentity?.suspectId ?? true : null,
    v03Identity: {
      confirmed: identityConfirmed,
      verifiedSources,
      suspectId: rawIdentity?.suspectId ?? null,
    },
    settlement:
      phase === 'complete' || phase === 'failed' || rawView?.report
        ? buildSettlementModel(rawView, saveNamespace)
        : null,
    reports: [],
    currentReport: rawView?.report ?? null,
    budget: 0,
    guard: null,
  };
}
