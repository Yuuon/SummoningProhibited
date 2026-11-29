import {
  caseId, profile, configId, title, timeLimit, scoring, nodes, edges, evidence, identityProofs,
  oldAccount, interactions, hotspots, inventory, investigationDataVersion,
} from './v04-desire-case.mjs';
import {createInventory} from './v03-inventory.mjs';
import {projectInvestigation, investigationScene} from './v04-investigation.mjs';

export const V04_DESIRE_PROFILES = Object.freeze([profile]);
export function v04DesireSaveKeyForProfile(requested) {
  return requested === profile ? 'summoning-prototype-v04:desire:self-interested' : null;
}

const version = 'v04-desire-s3';
const s2Version = 'v04-desire-s2';
const s1Version = 'v04-desire-s1';
const s1Config = 'desire-s1';
const places = new Map(nodes.map(n => [n.id,n]));
const rules = [
  ...interactions.map(a => ({type:'interact', cost:1, ...a})),
  ...edges.map(e => ({...e, type:'travel', at:e.from, target:e.hotspot ?? 'road', label:'前往'+places.get(e.to).label})),
];
const at = new Map(nodes.map(n => [n.id,rules.filter(a => a.at === n.id)]));
const byId = new Map(rules.map(a => [a.id,a]));
const bag = createInventory({inventory, nodes, actions:rules, evidence:Object.entries(evidence).map(([id,e]) => ({id,...e}))});
const has = (s, id) => s.evidence.includes(id);
const hasAll = (s, ids) => ids.every(id => has(s,id));
const revealed = (s, n) => !n.requires || has(s,n.requires) ||
  (n.id === 'clinic' && s.investigationDataVersion === investigationDataVersion && s.visited.includes('lodging'));
const partyPresent = s => s.attendance.hero && s.attendance.witch;
const reason = (code, text) => ({code,text});
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function createV04DesireRun(seed = 0, requested = profile) {
  if (requested !== profile) throw new RangeError('未开放的欲望性格');
  return {...bag.fields(), ...initialRun(seed,version,configId), investigationDataVersion};
}

function initialRun(seed,version,configId) {
  return {version, configId, caseId, profile, seed:Number.isFinite(seed) ? seed >>> 0 : 0,
    revision:0, elapsed:0, phase:'explore', position:'market', visited:['market'], firstEntrance:null,
    evidence:[], confirmed:false, escort:false, attendance:{weigher:true, hero:false, witch:false},
    contractHolder:'hero', silverReceived:0, returned:false, report:null, history:[]};
}

function lock(s, a) {
  if (s.escort && has(s,'receipt-verified') && a.to && a.to !== 'lodging') {
    return reason('returnTogether','已一起对完原页，请先陪勇者同返落脚处。');
  }
  if ((a.grant && has(s,a.grant) && !a.repeat) || a.type === 'identify' && s.confirmed) {
    return reason('alreadyDone','这项核查已记入案卷。');
  }
  if (a.type === 'identify' && !hasAll(s,identityProofs)) {
    return reason('identityProofRequired','须当面辨貌，并到医棚核实目击经过与双联诊签。');
  }
  if (a.requires && !hasAll(s,a.requires)) return reason('evidenceRequired','请先核对相关原始材料。');
  if (a.id === 'shoot-contract' && s.contractHolder !== 'hero') {
    return reason('contractRequired','须由勇者亲自展示手中的原契。');
  }
  if (a.type === 'use' && s.elapsed + a.cost >= timeLimit) {
    return reason('insufficientTime','剩余时间不足以完成拍摄。');
  }
  if (a.id === 'invite-parties' || a.tier) {
    if (!s.confirmed) return reason('identityRequired','请先回落脚处向本人确认身份。');
    if (!has(s,'contract-terms') || s.contractHolder !== 'hero') {
      return reason('contractRequired','须见过本人展开的原契，并由他携契赴约。');
    }
    if (!s.attendance.weigher) return reason('witnessRequired','须有在岗公秤员见证。');
    if (a.id === 'invite-parties' && partyPresent(s)) return reason('alreadyHere','双方都已到秤前。');
    if (a.tier && !partyPresent(s)) return reason('partiesRequired','请先约齐交易双方。');
    if (a.tier === 'optimal' && (!hasAll(s,oldAccount) || !has(s,'price-agreed'))) {
      return reason('negotiationRequired','须先同本人核清旧账并谈妥议价条件。');
    }
  }
  return null;
}

function accompanies(s, a) {
  return a.id === 'lodging-broker' && hasAll(s,['contract-terms','ledger-read']) && !has(s,'receipt-verified');
}

function actionView(s, a) {
  if (s.phase !== 'explore' || s.position !== a.at || (a.to && !revealed(s,places.get(a.to)))) return null;
  if ((a.since === 3 && s.version !== version) || (a.since === 2 && s.version === s1Version)) return null;
  if (a.dataVersion && a.dataVersion !== s.investigationDataVersion) return null;
  if (a.hiddenIf && has(s,a.hiddenIf)) return null;
  if (a.id === 'equip-camera' && (s.firstEntrance || s.evidence.length)) return null;
  if (a.id === 'verify-receipt' && !s.escort) return null;
  if (a.visibleIf && !has(s,a.visibleIf)) return null;
  // An uninvestigated second price is not a hint, even on a disabled menu row.
  if (a.tier && (!partyPresent(s) || (a.tier === 'optimal' && !has(s,'price-agreed')))) return null;
  const item = bag.inspect(s,a);
  if (!item) return null;
  const {blocked:itemBlock,...itemView} = item;
  const blocked = itemBlock ?? lock(s,a);
  let {label, detail = ''} = a;
  if (a.id === 'read-wrist' && has(s,'clinic-record')) label = '请本人出示腕签，与医棚簿联合核';
  let args = {};
  if (a.type === 'travel') {
    args = {edgeId:a.id};
    if (a.entrance && !s.firstEntrance) label = a.entranceLabel;
    if (accompanies(s,a)) label = '陪勇者到中介所核对原页';
    if (s.escort && a.to === 'lodging') label = '与勇者同返落脚处';
  } else if (a.type === 'identify' && !blocked) {
    args = {suspectId:'hero', evidenceIds:[...identityProofs]};
  } else if (a.tier) {
    detail = a.amount === 1
      ? '魔女愿另付现银一两赎回原契，余款就此了结。' +
        (hasAll(s,oldAccount) ? '比按旧账可争取的二两少拿一两。' : '') +
        '勇者点头：“这一两现在给，我现在走。”'
      : '双方同意按已核旧账另付二两现银赎契。勇者说：“称完我自己收。”';
    detail += '确认后在公秤称足，勇者先收银，再亲手交契，自愿送返。收起报价仍可调查。';
  }
  return {id:a.id, type:a.type, target:a.type === 'travel' ? a.id : a.target,
    label, detail, cost:a.cost, enabled:!blocked, disabledReason:blocked, args, ...itemView,
    ...(a.tier ? {requiresConfirmation:true} : {})};
}

function settle(s, a) {
  const silver = a.amount === 1 ? '一两' : '二两';
  const sum = a.amount === 1 ? '二两' : '三两';
  const verification = s.history.includes('show-ledger-photo') ? '勇者对照付款账页影像复核' : '原账页经本人复核';
  const payment = has(s,'receipt-verified')
    ? verification+'，原先实收一两，本次另收'+silver+'，合计现银'+sum+'。' : '';
  const debt = hasAll(s,oldAccount) ? '据原契、本人核过的账页及本地印鉴簿，旧账短付二两。' : '';
  const baseScore = scoring.base[a.tier];
  const timeAdjustment = (scoring.parTime - s.elapsed) * scoring.pointsPerUnit;
  const report = {caseId, profile, endingId:a.id, endingLabel:a.amount === 1 ? '一两赎契' : '二两赎契',
    ...(has(s,'photo-contract') ? {notes:['已留存契文影像，可供复查']} : {}),
    outcome:{speaker:'勇者', quote:a.amount === 1 ? '银子进了我的袋，余款就此了结。走吧。' : '这回账清了。你说的回家，怎么走？',
      result:'公秤员见证本次称付现银'+silver+'。勇者收足后亲手交契，自愿送返。' +
        (a.amount === 1 ? '双方约定余款就此了结。' : '') + payment + debt + '魔女赎回签名，仍拒认召唤责任。'},
    handoverSteps:['勇者展开原契','公秤员读约款','现银'+silver+'上秤','勇者先收银再交契','自愿送返'],
    witness:{source:'public-scale', amount:a.amount, scope:['当场展开的契文','本次银重','当场收付']},
    breakdown:{policy:'v04-base-time', configId:s.configId, solution:a.label, baseTier:a.tier, baseScore,
      elapsed:s.elapsed, parTime:scoring.parTime, timeAdjustment, total:baseScore+timeAdjustment}};
  return {...s, phase:'complete', silverReceived:a.amount, contractHolder:'witch', returned:true, report};
}

function advance(s, a, args, shown) {
  const delta = a.instanceId && bag.change(s,a,args,shown);
  if (a.instanceId && !delta) return null;
  const elapsed = Math.min(timeLimit,s.elapsed+a.cost);
  const entry = a.type === 'pickup' ? {id:a.id,args:structuredClone(args)} : a.id;
  const next = {...s, elapsed, revision:s.revision+1, history:[...s.history,entry]};
  if (elapsed === timeLimit) return {...next, phase:'failed'};
  if (delta) Object.assign(next,delta);
  if (a.tier) return settle(next,a);
  if (a.to) {
    next.position = a.to;
    if (!s.visited.includes(a.to)) next.visited = [...s.visited,a.to];
    next.firstEntrance = s.firstEntrance ?? a.entrance ?? null;
    next.escort = accompanies(s,a);
    next.attendance = {...s.attendance, hero:false, witch:false};
  }
  if (a.grant && !has(s,a.grant)) next.evidence = [...s.evidence,a.grant];
  if (a.id === 'read-wrist' && has(s,'clinic-record')) next.evidence.push('clinic-match');
  if (a.type === 'identify') next.confirmed = true;
  if (a.id === 'invite-parties') next.attendance = {...s.attendance, hero:true, witch:true};
  return next;
}

export function v04DesireView(s) {
  const visible = nodes.filter(n => revealed(s,n));
  const actions = at.get(s.position).map(a => actionView(s,a)).filter(Boolean);
  const points = hotspots[s.position].map(p => ({...p,
    actions:actions.filter(a => {
      const rule = byId.get(a.id);
      return (rule.hotspot ?? rule.target) === p.id;
    }).map(a => a.id)})).filter(p => p.actions.length);
  const description = s.report ? s.report.outcome.result : s.position === 'market' && partyPresent(s)
    ? '公秤员在秤边。勇者仍握着原契，魔女把银袋放在秤旁：“拿现银赎回我的签名。”'
    : places.get(s.position).description;
  const entries = s.evidence.map(id => ({id, derivedFrom:null, capabilities:identityProofs.includes(id) ? ['identity'] : [],
    ...structuredClone(evidence[id]),
    ...(id === 'wrist-tag' && s.investigationDataVersion === investigationDataVersion && has(s,'clinic-match') ?
      {text:'本人腕签记着初六、乙九、左臂灼伤，已与施救簿联合核。'} : {}),
    ...(id === 'receipt-verified' && s.history.includes('show-ledger-photo') ? {
      sourceLabel:'付款账页，由勇者在落脚处对照影像复核',
      text:'勇者逐项指认影像上的收讫手印和辛七票号：“进袋的是一两银子。这一栏给我的是票。”'} : {})}));
  if (s.report) entries.push({id:'scale-exchange', kind:'fact', source:'public-scale', sourceLabel:'公秤员当场见证',
    sections:[{label:'本次称付',text:s.report.witness.amount === 1 ? '现银一两。' : '现银二两。'}],
    label:'当场称付与交契', text:s.report.handoverSteps.join(' → '), capabilities:[]});
  return {contractVersion:'0.4', revision:s.revision, caseId, configId:s.configId, profile, title, phase:s.phase,
    position:s.position, description, firstEntrance:s.firstEntrance, elapsed:s.elapsed, parTime:scoring.parTime, timeLimit,
    region:{id:'desire-market', nodes:visible.map(({id,label,shortLabel,x,y}) => ({id,label,shortLabel,x,y,
      visited:s.visited.includes(id), description:id === s.position ? description : ''})),
      edges:edges.filter(e => visible.includes(places.get(e.from)) && visible.includes(places.get(e.to))).map(({id,from,to,cost}) => ({id,from,to,cost}))},
    hotspots:points, actions, evidence:entries, box:{width:3,height:3,items:structuredClone(s.items ?? [])},
    identity:{confirmed:s.confirmed, suspectId:s.confirmed ? 'hero' : null,
      verifiedSources:identityProofs.filter(id => has(s,id)).map(id => evidence[id].source)},
    investigation:projectInvestigation(s,entries), report:structuredClone(s.report)};
}

function sameJSON(a,b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && a.length !== b.length) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(k => Object.hasOwn(b,k) && sameJSON(a[k],b[k]));
}

function validArgs(a,args,shown) {
  if (a.type !== 'pickup') return sameJSON(args,shown.args);
  return object(args) && args.instanceId === a.instanceId &&
    Object.keys(args).every(k => ['instanceId','placements','discardInstanceIds'].includes(k));
}

export function v04DesireDispatch(s, command) {
  const reject = why => ({ok:false, state:s, view:v04DesireView(s), reason:why});
  if (!object(command) || command.revision !== s.revision) return reject(reason('staleRevision','请刷新当前操作。'));
  const a = byId.get(command.actionId);
  const shown = a && actionView(s,a);
  if (!shown || command.type !== shown.type) return reject(reason('unavailable','此处当前没有这项操作。'));
  if (!shown.enabled) return reject(shown.disabledReason);
  const args = command.args === undefined ? {} : command.args;
  if (!validArgs(a,args,shown)) {
    return reject(reason('invalidArgs','请使用当前动作所列的目标与核验记录。'));
  }
  const state = advance(s,a,args,shown);
  if (!state) return reject(reason('invalidArgs','请核对箱中物件和落位。'));
  const result = {ok:true, state, view:v04DesireView(state), reason:null};
  const scene = investigationScene(s,state,a.id);
  if (scene) result.scene = scene;
  if (state.phase !== 'failed' && a.repeat && a.grant && has(s,a.grant)) {
    result.message = evidence[a.grant].text;
  }
  return result;
}

function verifiedReplay(raw, expectedProfile, reviewRevision) {
  try {
    const candidate = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!object(candidate) || expectedProfile !== profile || candidate.profile !== profile ||
        candidate.caseId !== caseId ||
        candidate.seed !== (candidate.seed >>> 0) || !Array.isArray(candidate.history) ||
        candidate.history.length !== candidate.revision || candidate.history.length > timeLimit+1) return null;
    const legacy = candidate.version === s1Version || candidate.version === s2Version;
    if ((!legacy && candidate.version !== version) ||
        candidate.configId !== (candidate.version === s1Version ? s1Config : configId)) return null;
    const currentData = Object.hasOwn(candidate,'investigationDataVersion');
    if (currentData && (legacy || candidate.investigationDataVersion !== investigationDataVersion)) return null;
    let state = initialRun(candidate.seed,candidate.version,candidate.configId);
    if (!legacy) state = {...bag.fields(),...state};
    if (currentData) state.investigationDataVersion = investigationDataVersion;
    let scene = null;
    for (const entry of candidate.history) {
      const a = byId.get(object(entry) ? entry.id : entry);
      const shown = a && actionView(state,a);
      if (!shown?.enabled) return null;
      const args = object(entry) ? entry.args : shown.args;
      if (!validArgs(a,args,shown)) return null;
      const before = state;
      state = advance(before,a,args,shown);
      if (!state) return null;
      if (state.revision === reviewRevision) scene = investigationScene(before,state,a.id);
    }
    if (!sameJSON(state,candidate)) return null;
    // Historical reports are already filed. Upgrade an active run only after exact replay.
    if (!currentData) {
      if (state.phase !== 'explore') return {state:structuredClone(candidate), scene:null};
      state = {...bag.fields(),...state,version,configId,investigationDataVersion};
    }
    return {state, scene};
  } catch {
    return null;
  }
}

export function loadV04DesireSave(raw, expectedProfile = profile) {
  return verifiedReplay(raw,expectedProfile)?.state ?? null;
}

export function v04DesireReview(verifiedState, revision) {
  if (!object(verifiedState) || !Number.isInteger(revision) || revision < 1 || revision > verifiedState.revision) return null;
  if (verifiedState.investigationDataVersion !== investigationDataVersion && verifiedState.phase !== 'explore') return null;
  return verifiedReplay(verifiedState,profile,revision)?.scene ?? null;
}
