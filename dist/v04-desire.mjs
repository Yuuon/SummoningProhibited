import {
  caseId, profile, configId, title, timeLimit, scoring, identityProofs, oldAccount,
} from './v04-desire-case.mjs';
import * as baseline from './v04-desire-case.mjs';
import * as confrontation from './v04-desire-confrontation-case.mjs';
import {createInventory} from './v03-inventory.mjs';
import {inspectReturnGate} from './v04-confrontation.mjs';
import {projectInvestigation, investigationScene} from './v04-investigation.mjs';

export const V04_DESIRE_PROFILES = Object.freeze([profile]);
export function v04DesireSaveKeyForProfile(requested) {
  return requested === profile ? 'summoning-prototype-v04:desire:self-interested' : null;
}

const version = 'v04-desire-s3';
const s2Version = 'v04-desire-s2';
const s1Version = 'v04-desire-s1';
const s1Config = 'desire-s1';
function compile(data) {
  const {nodes,edges,interactions,inventory,evidence} = data;
  const places = new Map(nodes.map(n => [n.id,n]));
  const rules = [
    ...interactions.map(a => ({type:'interact', cost:1, ...a})),
    ...edges.map(e => ({...e, type:'travel', at:e.from, target:e.hotspot ?? 'road', label:'前往'+places.get(e.to).label})),
  ];
  return {...data, places, at:new Map(nodes.map(n => [n.id,rules.filter(a => a.at === n.id)])),
    byId:new Map(rules.map(a => [a.id,a])),
    bag:createInventory({inventory,nodes,actions:rules,evidence:Object.entries(evidence).map(([id,e]) => ({id,...e}))})};
}
const legacyCase = compile(baseline);
const currentCase = compile(confrontation);
const isCurrent = s => s.investigationDataVersion === currentCase.investigationDataVersion;
const caseFor = s => isCurrent(s) ? currentCase : legacyCase;
const has = (s, id) => s.evidence.includes(id);
const hasAll = (s, ids) => ids.every(id => has(s,id));
const confirmsIdentity = a => a.type === 'identify' || a.confirmIdentity;
const revealed = (s, n) => !n.requires || has(s,n.requires) || (n.id === 'clinic' &&
  (isCurrent(s) ? has(s,'clerk-lead') : s.investigationDataVersion === baseline.investigationDataVersion && s.visited.includes('lodging')));
const partyPresent = s => s.attendance.hero && s.attendance.witch;
const reason = (code, text) => ({code,text});
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function createV04DesireRun(seed = 0, requested = profile) {
  if (requested !== profile) throw new RangeError('未开放的欲望性格');
  return startCurrent(seed,currentCase);
}

function startCurrent(seed,data) {
  return {...data.bag.fields(), ...initialRun(seed,version,data.configId ?? configId),
    investigationDataVersion:data.investigationDataVersion, confrontation:{offerId:null,exchange:null}};
}

export function createDesireCaseEngine(definition) {
  const data = compile(definition);
  return {
    createV03Run:seed => startCurrent(seed,data),
    v03View:state => v04DesireView(state,data),
    v03Dispatch:(state,command) => v04DesireDispatch(state,command,data),
  };
}

function initialRun(seed,version,configId) {
  return {version, configId, caseId, profile, seed:Number.isFinite(seed) ? seed >>> 0 : 0,
    revision:0, elapsed:0, phase:'explore', position:'market', visited:['market'], firstEntrance:null,
    evidence:[], confirmed:false, escort:false, attendance:{weigher:true, hero:false, witch:false},
    contractHolder:'hero', silverReceived:0, returned:false, report:null, history:[]};
}

function returnGate(s, target) {
  const {code,...gate} = inspectReturnGate(currentCase.returnRule,{
    receipt:s.confrontation.exchange, at:s.position, target, finished:s.returned, timeLimit,
  });
  return {...gate,disabledReason:code ? reason(code,currentCase.returnReasons[code]) : null};
}

function lock(s, a) {
  const current = isCurrent(s);
  const holderLocation = current ? currentCase.returnRule.position : 'lodging';
  if (s.escort && has(s,'receipt-verified') && a.to && a.to !== holderLocation) {
    return reason('returnTogether',current ? '已一起对完原页，请先陪勇者同返公秤。' : '已一起对完原页，请先陪勇者同返落脚处。');
  }
  if (a.negotiation === 'return') return returnGate(s,a.target).disabledReason;
  const preexistingAgreement = a.negotiation === 'agree' && s.confrontation.offerId !== a.offerId;
  if ((a.grant && has(s,a.grant) && !a.repeat && !preexistingAgreement) || confirmsIdentity(a) && s.confirmed) {
    return reason('alreadyDone','这项核查已记入案卷。');
  }
  if (confirmsIdentity(a) && !hasAll(s,identityProofs)) {
    return reason('identityProofRequired','须当面辨貌，并到医棚核实目击经过与双联诊签。');
  }
  if (a.requires && !hasAll(s,a.requires)) return reason('evidenceRequired','请先核对相关原始材料。');
  if (a.id === 'shoot-contract' && s.contractHolder !== 'hero') {
    return reason('contractRequired','须由勇者亲自展示手中的原契。');
  }
  if (a.type === 'use' && s.elapsed + a.cost >= timeLimit) {
    return reason('insufficientTime',a.timeReason ?? '剩余时间不足以完成拍摄。');
  }
  if (a.id === 'invite-parties' || a.tier || a.negotiation) {
    if (!s.confirmed) return reason('identityRequired',current ? '请在集市向本人确认身份。' : '请先回落脚处向本人确认身份。');
    if (!has(s,'contract-terms') || s.contractHolder !== 'hero') {
      return reason('contractRequired','须见过本人展开的原契，并由他携契赴约。');
    }
    if (!s.attendance.weigher) return reason('witnessRequired','须有在岗公秤员见证。');
    if (a.id === 'invite-parties' && partyPresent(s)) return reason('alreadyHere','双方都已到秤前。');
    if ((a.tier || a.negotiation) && !partyPresent(s)) return reason('partiesRequired','请先约齐交易双方。');
    if (!current && a.tier === 'optimal' && (!hasAll(s,oldAccount) || !has(s,'price-agreed'))) {
      return reason('negotiationRequired','须先同本人核清旧账并谈妥议价条件。');
    }
  }
  return null;
}

function accompanies(s, a) {
  const route = isCurrent(s) ? 'market-broker' : 'lodging-broker';
  return a.id === route && hasAll(s,['contract-terms','ledger-read']) && !has(s,'receipt-verified');
}

function actionView(s, a, data = caseFor(s)) {
  if (s.phase !== 'explore' || s.position !== a.at || (a.to && !revealed(s,data.places.get(a.to)))) return null;
  if ((a.since === 3 && s.version !== version) || (a.since === 2 && s.version === s1Version)) return null;
  if (a.dataVersion && a.dataVersion !== s.investigationDataVersion) return null;
  if (a.hiddenIf && has(s,a.hiddenIf)) return null;
  if (a.id === 'equip-camera' && (s.firstEntrance || s.evidence.length)) return null;
  if (a.id === 'verify-receipt' && !s.escort) return null;
  if (a.visibleIf && !has(s,a.visibleIf)) return null;
  // An uninvestigated second price is not a hint, even on a disabled menu row.
  if (isCurrent(s)) {
    const {offerId,exchange} = s.confrontation;
    if (exchange && a.negotiation !== 'return') return null;
    if (a.negotiation === 'offer' && (!partyPresent(s) || offerId)) return null;
    if (a.negotiation === 'agree' && (!partyPresent(s) || !offerId || offerId === a.offerId || !hasAll(s,oldAccount))) return null;
    if (a.negotiation === 'exchange' && (!partyPresent(s) || offerId !== a.offerId)) return null;
    if (a.negotiation === 'return' && !exchange) return null;
  } else if (a.tier && (!partyPresent(s) || (a.tier === 'optimal' && !has(s,'price-agreed')))) return null;
  const item = data.bag.inspect(s,a);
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
    if (s.escort && a.to === (isCurrent(s) ? data.returnRule.position : 'lodging')) {
      label = isCurrent(s) ? '与勇者同返公秤' : '与勇者同返落脚处';
    }
  } else if (confirmsIdentity(a) && !blocked) {
    args = {suspectId:'hero', evidenceIds:[...identityProofs]};
  } else if (a.negotiation === 'return') {
    args = {targetId:a.target};
  } else if (isCurrent(s) && a.id === 'invite-parties' && s.confrontation.offerId) {
    label = '返回原争点 · 请双方回到公秤';
    detail = '请双方回到原来的秤前，继续上一次的赎契商谈。';
  } else if (a.tier && !isCurrent(s)) {
    detail = a.amount === 1
      ? '魔女愿另付现银一两赎回原契，余款就此了结。' +
        (hasAll(s,oldAccount) ? '比按旧账可争取的二两少拿一两。' : '') +
        '勇者点头：“这一两现在给，我现在走。”'
      : '双方同意按已核旧账另付二两现银赎契。勇者说：“称完我自己收。”';
    detail += '确认后在公秤称足，勇者先收银，再亲手交契，自愿送返。收起报价仍可调查。';
  }
  return {id:a.id, type:a.type, target:a.type === 'travel' ? a.id : a.target,
    label, detail, cost:a.cost, enabled:!blocked, disabledReason:blocked, args, ...itemView,
    ...(a.entry ? {entry:a.entry} : {}),
    ...(a.tier || a.requiresConfirmation ? {requiresConfirmation:true} : {})};
}

function scoreBreakdown(s, a, solution = a.label) {
  const baseScore = scoring.base[a.tier];
  const timeAdjustment = (scoring.parTime - s.elapsed) * scoring.pointsPerUnit;
  return {policy:'v04-base-time', configId:s.configId, solution, baseTier:a.tier, baseScore,
    elapsed:s.elapsed, parTime:scoring.parTime, timeAdjustment, total:baseScore+timeAdjustment};
}

function legacySettlementReport(s, a) {
  const silver = a.amount === 1 ? '一两' : '二两';
  const sum = a.amount === 1 ? '二两' : '三两';
  const verification = s.history.includes('show-ledger-photo') ? '勇者对照付款账页影像复核' : '原账页经本人复核';
  const payment = has(s,'receipt-verified')
    ? verification+'，原先实收一两，本次另收'+silver+'，合计现银'+sum+'。' : '';
  const debt = hasAll(s,oldAccount) ? '据原契、本人核过的账页及本地印鉴簿，旧账短付二两。' : '';
  return {caseId, profile, endingId:a.id, endingLabel:a.amount === 1 ? '一两赎契' : '二两赎契',
    ...(has(s,'photo-contract') ? {notes:['已留存契文影像，可供复查']} : {}),
    outcome:{speaker:'勇者', quote:a.amount === 1 ? '银子进了我的袋，余款就此了结。走吧。' : '这回账清了。你说的回家，怎么走？',
      result:'公秤员见证本次称付现银'+silver+'。勇者收足后亲手交契，自愿送返。' +
        (a.amount === 1 ? '双方约定余款就此了结。' : '') + payment + debt + '魔女赎回签名，仍拒认召唤责任。'},
    handoverSteps:['勇者展开原契','公秤员读约款','现银'+silver+'上秤','勇者先收银再交契','自愿送返'],
    witness:{source:'public-scale', amount:a.amount, scope:['当场展开的契文','本次银重','当场收付']},
    breakdown:scoreBreakdown(s,a)};
}

function exchangeSteps(data, exchange) {
  const paid = data.settlementPresentation.formatMoney(exchange);
  return data.offers[exchange.offerId].steps.map(step => typeof step === 'function' ? step(paid) : step);
}

function confrontationReport(s, returnAction, data) {
  const {exchange} = s.confrontation;
  const sale = data.byId.get(exchange.actionId);
  const copy = data.settlementPresentation;
  const {formatMoney} = copy;
  const knownMoney = fact => fact && has(s,fact.evidenceId) ? fact : null;
  const previous = knownMoney(copy.account.received);
  const promised = knownMoney(copy.account.promised);
  const unredeemable = knownMoney(copy.account.unredeemable);
  const total = previous && previous.unit === exchange.unit
    ? formatMoney({amount:previous.amount+exchange.amount,unit:exchange.unit}) : null;
  const shortfall = previous && promised && unredeemable && previous.unit === promised.unit &&
    previous.unit === unredeemable.unit && promised.amount-previous.amount === unredeemable.amount &&
    unredeemable.amount > 0 ? formatMoney(unredeemable) : null;
  const paid = formatMoney(exchange);
  const [speakerId, quote] = data.investigationBeats[returnAction.id].at(-1);
  const notes = copy.notes.filter(note => has(s,note.evidenceId)).map(note => note.text);
  return {caseId, profile, endingId:sale.id, endingLabel:copy.endingLabel(paid),
    ...(notes.length ? {notes} : {}),
    outcome:{speaker:data.investigationSpeakerLabel(speakerId,s), quote,
      result:copy.result({paid,previous:previous ? formatMoney(previous) : null,total,shortfall,
        terms:copy.terms[exchange.offerId],verifiedFromPhoto:s.history.includes(copy.receiptPhotoAction)})},
    handoverSteps:[...exchangeSteps(data,exchange),data.returnedStep],
    witness:{...structuredClone(copy.witness),amount:exchange.amount,unit:exchange.unit},
    breakdown:scoreBreakdown(s,sale,copy.solutionLabel(paid))};
}

function advance(s, a, args, shown, data = caseFor(s)) {
  const delta = a.instanceId && data.bag.change(s,a,args,shown);
  if (a.instanceId && !delta) return null;
  const elapsed = Math.min(timeLimit,s.elapsed+a.cost);
  const entry = a.type === 'pickup' ? {id:a.id,args:structuredClone(args)} : a.id;
  const next = {...s, elapsed, revision:s.revision+1, history:[...s.history,entry]};
  if (elapsed === timeLimit) return {...next, phase:'failed'};
  if (delta) Object.assign(next,delta);
  if (isCurrent(s)) {
    if (a.negotiation === 'offer' || a.negotiation === 'agree') {
      next.confrontation = {...s.confrontation,offerId:a.offerId};
    }
    if (a.negotiation === 'exchange') {
      const offer = data.offers[a.offerId];
      next.silverReceived = offer.amount;
      next.contractHolder = data.contractRecipientId;
      next.confrontation = {...s.confrontation,exchange:{offerId:offer.id,actionId:a.id,amount:offer.amount,unit:offer.unit,
        recipientId:data.returnRule.targetId,
        contractHolderId:next.contractHolder, consent:true, elapsed, revision:next.revision}};
    }
    if (a.negotiation === 'return') {
      return {...next,phase:'complete',returned:true,report:confrontationReport(next,a,data)};
    }
  } else if (a.tier) {
    return {...next,phase:'complete',silverReceived:a.amount,contractHolder:'witch',returned:true,report:legacySettlementReport(next,a)};
  }
  if (a.to) {
    next.position = a.to;
    if (!s.visited.includes(a.to)) next.visited = [...s.visited,a.to];
    next.firstEntrance = s.firstEntrance ?? a.entrance ?? null;
    next.escort = accompanies(s,a);
    next.attendance = {...s.attendance, hero:false, witch:false};
  }
  if (a.grant && !has(s,a.grant)) next.evidence = [...new Set([...s.evidence,a.grant,...(a.alsoGrant ?? [])])];
  if (a.id === 'read-wrist' && has(s,'clinic-record')) next.evidence.push('clinic-match');
  if (confirmsIdentity(a)) next.confirmed = true;
  if (a.id === 'invite-parties') next.attendance = {...s.attendance, hero:true, witch:true};
  return next;
}

export function v04DesireView(s, data = caseFor(s)) {
  const {nodes,edges,evidence,hotspots,places,at,byId} = data;
  const deal = s.confrontation;
  const exchange = deal?.exchange;
  const offerData = deal?.offerId && data.offers[deal.offerId];
  const {steps:_offerSteps,stage:offerStage,...offer} = offerData || {};
  // Verified older terminal saves did not store the unit in the exchange record.
  const {actionId:_actionId,...publicExchange} = exchange ?? {};
  const paid = exchange ? {...publicExchange,amount:exchange.amount ?? s.silverReceived,unit:exchange.unit ?? offer.unit} : null;
  const steps = paid ? exchangeSteps(data,paid) : [];
  const stage = deal && (s.returned ? 'returned' : exchange ? 'exchanged' : offerStage ?? 'unopened');
  const visible = nodes.filter(n => revealed(s,n));
  const actions = at.get(s.position).map(a => actionView(s,a,data)).filter(Boolean);
  const points = hotspots[s.position].map(p => ({...p,
    ...(deal && p.id === data.returnRule.targetId && s.confirmed ? {label:data.investigationSpeakerLabel(p.id,s)} : {}),
    actions:actions.filter(a => {
      const rule = byId.get(a.id);
      return (rule.hotspot ?? rule.target) === p.id;
    }).map(a => a.id)})).filter(p => p.actions.length);
  let description = places.get(s.position).description;
  if (s.report) description = s.report.outcome.result;
  else if (s.position === 'market') {
    if (exchange) description = data.fieldDescriptions.exchanged;
    else if (partyPresent(s)) description = deal ? data.fieldDescriptions.convened :
      '公秤员在秤边。勇者仍握着原契，魔女把银袋放在秤旁：“拿现银赎回我的签名。”';
    else if (deal && has(s,'clerk-lead')) description = data.fieldDescriptions.holder;
  }
  const entries = s.evidence.map(id => ({id, derivedFrom:null, capabilities:identityProofs.includes(id) ? ['identity'] : [],
    ...structuredClone(id === 'price-agreed' && deal && offerStage !== 'agreed' ?
      baseline.evidence[id] : evidence[id]),
    ...(id === 'wrist-tag' && s.investigationDataVersion && has(s,'clinic-match') ?
      {text:'本人腕签记着初六、乙九、左臂灼伤，已与施救簿联合核。'} : {}),
    ...(id === 'receipt-verified' && s.history.includes('show-ledger-photo') ? {
      sourceLabel:deal ? '付款账页，由勇者在公秤旁对照影像复核' : '付款账页，由勇者在落脚处对照影像复核',
      text:'勇者逐项指认影像上的收讫手印和辛七票号：“进袋的是一两银子。这一栏给我的是票。”'} : {})}));
  if (exchange || (!deal && s.report)) {
    const handoverSteps = exchange ? steps : s.report.handoverSteps;
    entries.push({id:'scale-exchange', kind:'fact', source:'public-scale', sourceLabel:'公秤员当场见证',
      sections:[{label:'本次称付',text:exchange ? steps[2] : s.report.witness.amount === 1 ? '现银一两。' : '现银二两。'}],
      label:'当场称付与交契', text:handoverSteps.join(' → '), capabilities:[]});
  }
  return {contractVersion:'0.4', revision:s.revision, caseId, configId:s.configId, profile, title, phase:s.phase,
    position:s.position, description, firstEntrance:s.firstEntrance, elapsed:s.elapsed, parTime:scoring.parTime, timeLimit,
    region:{id:'desire-market', nodes:visible.map(({id,label,shortLabel,x,y}) => ({id,label,shortLabel,x,y,
      visited:s.visited.includes(id), description:id === s.position ? description : ''})),
      edges:edges.filter(e => visible.includes(places.get(e.from)) && visible.includes(places.get(e.to))).map(({id,from,to,cost}) => ({id,from,to,cost}))},
    hotspots:points, actions, evidence:entries, box:{width:3,height:3,items:structuredClone(s.items ?? [])},
    identity:{confirmed:s.confirmed, suspectId:s.confirmed ? 'hero' : null,
      verifiedSources:[...new Set(identityProofs.filter(id => has(s,id)).map(id => evidence[id].source))]},
    ...(deal ? {confrontation:{version:1,phase:stage,dispute:{...data.dispute},offer:offerData ? offer : null,
      exchange:paid ? {...paid,steps} : null,
      returnGate:exchange ? returnGate(s,data.returnRule.targetId) : null}} : {}),
    investigation:projectInvestigation(s,entries,data,stage), report:structuredClone(s.report)};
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

export function v04DesireDispatch(s, command, data = caseFor(s)) {
  const reject = why => ({ok:false, state:s, view:v04DesireView(s,data), reason:why});
  if (!object(command) || command.revision !== s.revision) return reject(reason('staleRevision','请刷新当前操作。'));
  const a = data.byId.get(command.actionId);
  const shown = a && actionView(s,a,data);
  if (!shown || command.type !== shown.type) return reject(reason('unavailable','此处当前没有这项操作。'));
  if (!shown.enabled) return reject(shown.disabledReason);
  const args = command.args === undefined ? {} : command.args;
  if (!validArgs(a,args,shown)) {
    return reject(reason('invalidArgs','请使用当前动作所列的目标与核验记录。'));
  }
  const state = advance(s,a,args,shown);
  if (!state) return reject(reason('invalidArgs','请核对箱中物件和落位。'));
  const result = {ok:true, state, view:v04DesireView(state,data), reason:null};
  const scene = investigationScene(s,state,a.id,data);
  if (scene) result.scene = scene;
  if (state.phase !== 'failed' && a.repeat && a.grant && has(s,a.grant)) {
    result.message = data.evidence[a.grant].text;
  }
  return result;
}

function legacyStart(seed, saved) {
  const {version:savedVersion,investigationDataVersion:dataVersion} = saved;
  const legacy = savedVersion === s1Version || savedVersion === s2Version;
  if ((!legacy && savedVersion !== version) ||
      (Object.hasOwn(saved,'investigationDataVersion') && (legacy || dataVersion !== baseline.investigationDataVersion))) return null;
  const initial = initialRun(seed,savedVersion,savedVersion === s1Version ? s1Config : configId);
  const state = legacy ? initial : {...legacyCase.bag.fields(),...initial};
  if (dataVersion) state.investigationDataVersion = dataVersion;
  return state;
}

function replay(state, history, reviewRevision) {
  const data = caseFor(state);
  let scene = null;
  for (const entry of history) {
    const a = data.byId.get(object(entry) ? entry.id : entry);
    const shown = a && actionView(state,a,data);
    if (!shown?.enabled) return null;
    const args = object(entry) ? entry.args : shown.args;
    if (!validArgs(a,args,shown)) return null;
    const before = state;
    state = advance(before,a,args,shown,data);
    if (!state) return null;
    if (state.revision === reviewRevision) scene = investigationScene(before,state,a.id,data);
  }
  return {state,scene};
}

function migrate(state) {
  const {revision,version:oldVersion,investigationDataVersion:dataVersion} = state;
  const mapPlace = id => id === 'lodging' ? currentCase.returnRule.position : id;
  return {...createV04DesireRun(state.seed),...state,version,configId,
    investigationDataVersion:currentCase.investigationDataVersion,
    position:mapPlace(state.position), visited:[...new Set(state.visited.map(mapPlace))],
    legacyPrefix:{revision,version:oldVersion,...(dataVersion ? {investigationDataVersion:dataVersion} : {})}};
}

// Rebuild the exact archive written by data version 3 before exchange amounts
// were recorded separately from the headline silver balance.
function preReceiptArchive(state) {
  const {actionId,amount,unit,...exchange} = state.confrontation.exchange;
  let report = null;
  if (state.report) {
    report = legacySettlementReport(state,legacyCase.byId.get(actionId));
    report.outcome.quote = '好，我跟你走。';
    report.handoverSteps.splice(-1,1,'勇者同意送还','调查员经本人同意，当面送还');
  }
  return {...state,confrontation:{...state.confrontation,exchange},report};
}

function verifiedReplay(raw, expectedProfile, reviewRevision, migrateActive = false) {
  try {
    const candidate = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!object(candidate) || expectedProfile !== profile || candidate.profile !== profile ||
        candidate.caseId !== caseId || candidate.seed !== (candidate.seed >>> 0) ||
        !Array.isArray(candidate.history) || candidate.history.length !== candidate.revision ||
        candidate.history.length > timeLimit+1) return null;
    const {seed,history,legacyPrefix} = candidate;
    if (!isCurrent(candidate)) {
      const start = legacyStart(seed,candidate);
      const result = start && replay(start,history,reviewRevision);
      if (!result || !sameJSON(result.state,candidate)) return null;
      if (result.state.phase === 'explore') return migrateActive ? {...result,state:migrate(result.state)} : result;
      return {state:structuredClone(candidate),scene:candidate.investigationDataVersion ? result.scene : null};
    }

    let start = createV04DesireRun(seed);
    let earlierScene = null;
    if (Object.hasOwn(candidate,'legacyPrefix')) {
      if (!object(legacyPrefix) || !Number.isInteger(legacyPrefix.revision) ||
          legacyPrefix.revision < 0 || legacyPrefix.revision > history.length) return null;
      const legacy = legacyStart(seed,legacyPrefix);
      const prefix = legacy && replay(legacy,history.slice(0,legacyPrefix.revision),reviewRevision);
      if (prefix?.state.phase !== 'explore') return null;
      start = migrate(prefix.state);
      earlierScene = prefix.scene;
    }
    const result = replay(start,history.slice(start.revision),reviewRevision);
    if (!result) return null;
    const scene = earlierScene ?? result.scene;
    if (sameJSON(result.state,candidate)) return {...result,scene};
    const priorExchange = candidate.confrontation?.exchange;
    if (!object(priorExchange) || Object.hasOwn(priorExchange,'amount') || Object.hasOwn(priorExchange,'unit') ||
        !result.state.confrontation.exchange || !sameJSON(preReceiptArchive(result.state),candidate)) return null;
    return {state:migrateActive && !candidate.report ? result.state : structuredClone(candidate),scene};
  } catch {
    return null;
  }
}

export function loadV04DesireSave(raw, expectedProfile = profile) {
  return verifiedReplay(raw,expectedProfile,null,true)?.state ?? null;
}

// Exact historical verification for archived contracts and replay tools.
export function verifyV04DesireSave(raw, expectedProfile = profile) {
  return verifiedReplay(raw,expectedProfile)?.state ?? null;
}

export function v04DesireReview(verifiedState, revision) {
  if (!object(verifiedState) || !Number.isInteger(revision) || revision < 1 || revision > verifiedState.revision) return null;
  return verifiedReplay(verifiedState,profile,revision)?.scene ?? null;
}
