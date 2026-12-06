import {createFieldHistory} from './field-actions.mjs';
import {withSceneContext} from './v04-investigation.mjs';
import {selectionFeedback,investigationWording} from './v1-journal.mjs';
import {createV03Engine,sameJSON} from './v03-engine.mjs';
import {payout,supplyBudget} from './v1-settlement.mjs';

const version = 'v1-two-case-continuation-1';
const finishedField = s => s.phase === 'complete' || s.phase === 'failed';

// The accepted filed snapshots have one acquisition site per clue. Only the
// set of visited places is used by the map; it is not a travel log.
export function filedCheckpointField(engine,pack,source,items) {
  const initial = engine.createV03Run(source.seed);
  const sites = pack.actions.filter(a => source.evidence.includes(a.grant)).map(a => a.at);
  return {...initial,phase:'complete',position:source.area,elapsed:pack.timeLimit-source.time,
    items:items ?? initial.items,visited:[...new Set([pack.start,...sites])],
    evidence:source.evidence,confirmed:source.identity !== null,report:source.reports[source.caseIndex]};
}

// The first field save remains its own replay proof. The crossing starts from
// the exact inventory selected at that handoff, with a fresh per-case clock.
export function createHandoffContinuation(opening,policy,buildCrossing,expiredNotice,parse) {
  const crossings = new Map();
  const fail = code => ({ok:false,code});
  function supply(first) {
    const local = first.items.map(i => policy.items[i.itemId]).find(i => i.tradeIn);
    return {local,budget:supplyBudget(first.report,local?.tradeIn ?? 0)};
  }
  function crossing(first,choice) {
    const carried = choice.issue ?? first.items.map(i => i.itemId);
    const key = JSON.stringify([first.profile,carried]);
    if (!crossings.has(key)) {
      const pack = buildCrossing(first.profile,carried);
      crossings.set(key,{pack,engine:createV03Engine(pack),rules:new Map(
        [...pack.edges,...pack.actions].map(a => [a.id,a]))});
    }
    return crossings.get(key);
  }
  // The archived first case has no replayable commands. Retain only the
  // carried inventory, filed report and account needed by the shared handoff.
  function archive(checkpoint,source,profile) {
    const shell = {profile,seed:source.seed};
    const {engine} = crossing(shell,{issue:source.items});
    return {...shell,archived:true,checkpoint:{...checkpoint},revision:0,
      items:engine.createV03Run(source.seed).items,report:source.reports[0],wallet:source.wallet};
  }
  function fromAnchor(first,source) {
    if (source.caseIndex === 0) return assemble(first);
    const choice = policy.choices.find(c => c.mode === source.resupply);
    const {pack,engine} = crossing(first,choice);
    const field = source.paid ? filedCheckpointField(engine,pack,source) : engine.createV03Run(first.seed);
    return assemble(first,choice,field);
  }
  function assemble(first,choice=null,field=null) {
    const failed = (field ?? first).phase === 'failed';
    const completed = field?.phase === 'complete';
    const reports = [first.report,field?.report].filter(Boolean);
    const anchor = first.archived ? JSON.parse(first.checkpoint.rawSave) : null;
    const handoffRevision = field && anchor?.caseIndex !== 1 ? 1 : 0;
    const account = anchor?.paid ? {wallet:anchor.wallet,award:anchor.award,paid:true} :
      failed || completed ? payout(first.wallet,reports) : {wallet:first.wallet,award:0,paid:false};
    return {version,first,handoff:choice?.id ?? null,field,
      revision:first.revision+handoffRevision+(field?.revision ?? 0),
      phase:failed ? 'failed' : field?.phase ?? 'resupply',reports,...account};
  }
  function restore(value) {
    if (value?.version !== version) {
      const first = opening.restore(value);
      if (!first || !finishedField(first)) return first;
      // Some earlier field-only targets saved a terminal field before they
      // had an outer settlement. New expeditions always save it atomically.
      return opening.acceptFiledField ? assemble(first) : null;
    }
    let first;
    if (value.first?.archived) {
      const proof = opening.convert?.(value.first.checkpoint);
      if (!proof?.anchor) return null;
      first = archive(value.first.checkpoint,proof.anchor,proof.profile);
      if (proof.anchor.paid) {
        const original = fromAnchor(first,proof.anchor);
        return sameJSON(value,original) ? original : null;
      }
      if (proof.anchor.caseIndex === 1 &&
          !policy.choices.some(c => c.mode === proof.anchor.resupply && c.id === value.handoff)) return null;
    } else first = opening.restore(value.first);
    if (!first || (!first.archived && !finishedField(first))) return null;
    let expected;
    if (value.handoff === null) expected = assemble(first);
    else {
      const choice = policy.choices.find(c => c.id === value.handoff);
      if (!choice || !first.report || choice.price > supply(first).budget) return null;
      const field = crossing(first,choice).engine.loadV03Save(value.field);
      if (!field || field.seed !== first.seed) return null;
      expected = assemble(first,choice,field);
    }
    return sameJSON(value,expected) ? expected : null;
  }
  function load(raw) {
    const parsed = parse(raw);
    return parsed.ok ? restore(parsed.value) : null;
  }
  function convert(checkpoint) {
    const proof = opening.convert(checkpoint);
    if (!proof.anchor) return proof;
    const state = fromAnchor(archive(checkpoint,proof.anchor,proof.profile),proof.anchor);
    const raw = JSON.stringify(state);
    return load(raw) ? {ok:true,state,raw} : fail('invalidReadback');
  }
  function choices(first) {
    const {budget,local} = supply(first);
    const info = local ? '交回'+local.name+'；' : '无当地物品上交；';
    return policy.choices.map(c => ({
      id:c.id,type:'transition',label:c.label,cost:0,args:{mode:c.mode},enabled:budget >= c.price,
      detail:c.issue ? info+'健康恢复，'+(c.price ? '消耗 '+c.price+' 补给点兑换。' : '不兑换道具。') :
        local ? '保留'+local.name+'和当前健康，进入渡口。' : '保留当前健康，不兑换装备。',
      disabledReason:budget >= c.price ? null : {code:'insufficientBudget',text:'补给点数不足（需 '+c.price+' 点）'},
    }));
  }
  function view(s) {
    const first = s.first ?? s;
    const source = first.archived ? JSON.parse(first.checkpoint.rawSave) : null;
    const choice = policy.choices.find(c => c.id === s.handoff);
    let current;
    if (choice) {
      const {pack,engine,rules} = crossing(first,choice);
      const last = s.field.history.at(-1);
      const notice = s.phase === 'failed' ? expiredNotice : last ? rules.get(last.id ?? last).notice :
        first.archived && source.caseIndex === 1 ? source.notice : pack.intro;
      const native = engine.v03View(s.field);
      const actions = native.actions.map(a => rules.get(a.id)?.grant && a.disabledReason?.code === 'alreadyDone' ?
        {...a,detail:investigationWording.recorded} : a);
      current = {...native,actions,notice};
    } else current = first.archived ? {...opening.archivedView(source,first.items),notice:source.notice} : opening.view(first);
    const status = opening.fieldStatus(first,source);
    const health = choice?.issue ? policy.health : status.health;
    const reports = s.reports ?? [];
    return {...current,revision:s.revision,phase:s.phase,caseIndex:choice ? 1 : 0,time:current.timeLimit-current.elapsed,
      actions:s.phase === 'resupply' ? choices(first) : current.actions,
      ...status,...(choice ? policy.arrival : {}),
      health,...(policy.healthLabel ? {healthLabel:policy.healthLabel(health)} : {}),
      wallet:s.wallet,paid:s.paid ?? false,award:s.award ?? 0,
      reports:structuredClone(reports),currentReport:structuredClone(reports.at(-1) ?? null),
      resupply:choice?.mode ?? null,budget:s.phase === 'resupply' ? supply(first).budget : 0,
      parTime:null,continuation:s.paid ? 'settled' :
        s.phase === 'resupply' ? 'handoff' : choice ? 'crossing' : current.continuation ?? 'investigation'};
  }
  function advance(state,command) {
    const s = restore(state);
    if (!s) return fail('invalidTarget');
    const reject = (code,text) => ({ok:false,code,reason:{code,text},state:s,view:view(s)});
    if (command?.revision !== s.revision) return reject('staleRevision','请刷新当前操作。');
    if (s.paid) return reject('alreadySettled','本轮已经结算。');
    if (!s.first) {
      const result = opening.advance(s,command);
      if (!result.ok) return {...result,view:view(s)};
      const next = finishedField(result.state) ? assemble(result.state) : result.state;
      return {...result,state:next,view:view(next)};
    }
    if (s.phase === 'resupply') {
      const choice = policy.choices.find(c => c.id === command.actionId);
      if (!choice || command.type !== 'transition' || !sameJSON(command.args,{mode:choice.mode})) return reject('invalidHandoff','请选择当前关间的出发方式。');
      if (choice.price > supply(s.first).budget) return reject('insufficientBudget','补给点数不足（需 '+choice.price+' 点）');
      const field = crossing(s.first,choice).engine.createV03Run(s.first.seed);
      const next = assemble(s.first,choice,field);
      const projected = view(next);
      return {ok:true,state:next,view:projected,message:projected.notice};
    }
    const choice = policy.choices.find(c => c.id === s.handoff);
    const {pack,engine,rules} = crossing(s.first,choice);
    const result = engine.v03Dispatch(s.field,{...command,revision:s.field.revision});
    if (!result.ok) return {...result,state:s,view:view(s),
      reason:selectionFeedback(pack.identityRule,s.field,rules.get(command.actionId),command.args,result.reason)};
    const next = assemble(s.first,choice,result.state);
    const projected = view(next);
    return {...result,state:next,view:projected,message:projected.notice,
      ...(result.scene ? {scene:withSceneContext(result.scene,{revision:next.revision})} : {})};
  }
  function review(state,revision) {
    const s = restore(state);
    if (!s) return null;
    if (s.field && revision > s.revision-s.field.revision) {
      const engine = crossing(s.first,policy.choices.find(c => c.id === s.handoff)).engine;
      return withSceneContext(engine.review(s.field,revision-s.revision+s.field.revision),{revision}) ?? null;
    }
    return s.first?.archived ? null : opening.review?.(s.first ?? s,revision) ?? null;
  }
  function reviewField(state) {
    const s = restore(state);
    if (!s) return createFieldHistory();
    if (!s.field) return s.first?.archived ? createFieldHistory() :
      opening.reviewField?.(s.first ?? s) ?? createFieldHistory();
    const engine = crossing(s.first,policy.choices.find(c => c.id === s.handoff)).engine;
    const history = engine.reviewField(s.field);
    const offset = s.revision-s.field.revision;
    for (const record of history.records) {
      record.revision += offset;
      record.scene = withSceneContext(record.scene,{revision:record.revision}) ?? null;
    }
    for (const clip of history.evidence.values()) {
      clip.scene = withSceneContext(clip.scene,{revision:clip.scene.revision+offset});
    }
    return history;
  }
  return {...(opening.convert ? {convert} : {}),load,view,advance,review,reviewField};
}
