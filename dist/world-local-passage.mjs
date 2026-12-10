import {sameJSON} from './v03-engine.mjs';

export function createWorldLocalPassage(rule,{assert,only,key,positive,records,facts,subject,entities,sites,
  present,comparison,comparisonRevision,openedBySubject}) {
  if(rule===undefined) return null;
  assert(only(rule,['id','at','party','blockers','compared','excludes','resultFact','cost','cooperation']));
  const compared=comparison(rule.compared);
  const result=facts.get(rule.resultFact);
  assert(key(rule.id)&&sameJSON(rule.party,['investigator',subject])&&
    sites.size===1&&sites.get(rule.at)?.policy==='voluntary'&&entities.get(subject)?.at===rule.at&&
    compared?.at===rule.at&&compared.target===subject&&records(rule.excludes)&&positive(rule.cost)&&
    result?.kind==='fact'&&result.source===subject&&!result.identifies&&!result.derivedFrom&&
    Array.isArray(rule.blockers)&&rule.blockers.length>0&&rule.blockers.every(blocker=>
      only(blocker,['id','participant'])&&[blocker.id,blocker.participant].every(key)&&!rule.party.includes(blocker.participant))&&
    new Set(rule.blockers.map(b=>b.id)).size===rule.blockers.length&&
    new Set(rule.blockers.map(b=>b.participant)).size===rule.blockers.length);
  const cooperation=rule.cooperation;
  if(cooperation!==undefined) {
    assert(only(cooperation,['target','actor','participant','excludes','resultFact','cost']));
    const cooperationFact=facts.get(cooperation.resultFact);
    assert(cooperation.actor===subject&&entities.get(cooperation.target)?.kind==='object'&&
      entities.get(cooperation.target).at===rule.at&&key(cooperation.participant)&&
      !rule.party.includes(cooperation.participant)&&!rule.blockers.some(b=>b.participant===cooperation.participant)&&
      records(cooperation.excludes)&&positive(cooperation.cost)&&cooperation.resultFact!==rule.resultFact&&
      cooperationFact?.kind==='fact'&&cooperationFact.source===cooperation.target&&
      !cooperationFact.identifies&&!cooperationFact.derivedFrom);
  }

  const blockers=status=>Object.fromEntries(rule.blockers.map(blocker=>[blocker.id,status]));
  const initial=()=>({blockers:blockers('blocking'),clearance:null,
    ...(cooperation?{cooperation:{interference:'watching',record:null}}:{})});
  const args={targetId:subject,passageId:rule.id};
  const actionId=['clearPassage',subject,rule.id].join(':');
  const cooperationArgs=cooperation?{targetId:cooperation.target,passageId:rule.id}:null;
  const cooperationAction=cooperation?['divertPassage',cooperation.target,rule.id].join(':'):null;
  const inScope=s=>s.position===rule.at&&s.verified===subject&&present(s,subject)&&openedBySubject(s);
  const allowed=(s,stage)=>!stage.excludes.some(id=>s.evidence.includes(id));

  function cooperationRecord(revision,comparedRevision) {
    return {passageId:rule.id,revision,comparedRevision,at:rule.at,actor:cooperation.actor,
      target:cooperation.target,participant:cooperation.participant,party:[...rule.party]};
  }
  function cooperationEvent(record) {
    return {type:'passage-cooperated',target:cooperation.target,variant:rule.id,at:rule.at,cooperation:record,
      facts:[cooperation.resultFact]};
  }
  function cooperationCurrent(s,comparedRevision) {
    if(!allowed(s,cooperation)||!present(s,cooperation.target)||!s.evidence.includes(cooperation.resultFact)) return null;
    const state=s.localPassageState.cooperation, record=state?.record;
    const entry=s.history[(record?.revision??0)-1];
    return comparedRevision&&state?.interference==='diverted'&&record?.revision>comparedRevision&&
      sameJSON(record,cooperationRecord(record.revision,comparedRevision))&&entry?.id===cooperationAction&&
      sameJSON(entry.args,cooperationArgs)&&sameJSON(entry.event,cooperationEvent(record))?record:null;
  }

  function record(revision,comparedRevision,support) {
    return {passageId:rule.id,revision,comparedRevision,at:rule.at,party:[...rule.party],
      blockers:rule.blockers.map(blocker=>({...blocker})),...(support?{cooperationRevision:support.revision}:{})};
  }
  function eventFor(clearance) {
    return {type:'passage-cleared',target:subject,variant:rule.id,at:rule.at,clearance,facts:[rule.resultFact]};
  }

  function current(s) {
    if(!inScope(s)||!allowed(s,rule)||!s.evidence.includes(rule.resultFact)) return null;
    const {clearance,blockers:status}=s.localPassageState;
    const comparedRevision=comparisonRevision(s,rule.compared);
    const support=cooperation?cooperationCurrent(s,comparedRevision):null;
    const entry=s.history[(clearance?.revision??0)-1];
    return comparedRevision&&(!cooperation||support)&&clearance?.revision>(support?.revision??comparedRevision)&&
      sameJSON(status,blockers('passed'))&&sameJSON(clearance,record(clearance.revision,comparedRevision,support))&&
      entry?.id===actionId&&sameJSON(entry.args,args)&&
      sameJSON(entry.event,eventFor(clearance))?clearance:null;
  }

  function candidates(s,target,add) {
    if(!inScope(s)) return;
    const comparedRevision=comparisonRevision(s,rule.compared);
    const allBlocking=sameJSON(s.localPassageState.blockers,blockers('blocking'));
    if(target===subject&&allowed(s,rule)) {
      const ready=!s.evidence.includes(rule.resultFact)&&comparedRevision&&allBlocking&&
        (!cooperation||cooperationCurrent(s,comparedRevision));
      add('clearPassage',target,{variant:rule.id,cost:rule.cost,parameters:args,completed:Boolean(current(s)),
        blocked:ready?null:'尚无现场通行依据，或阻碍状态已变化。'});
    }
    if(target===cooperation?.target&&allowed(s,cooperation)) {
      const ready=!s.evidence.includes(cooperation.resultFact)&&comparedRevision&&allBlocking&&
        s.localPassageState.cooperation?.interference==='watching';
      add('divertPassage',target,{variant:rule.id,cost:cooperation.cost,parameters:cooperationArgs,
        completed:Boolean(cooperationCurrent(s,comparedRevision)),
        blocked:ready?null:'尚无现场协作依据，或阻碍状态已变化。'});
    }
  }

  function cooperate(s,next,event,learn) {
    const record=cooperationRecord(next.revision,comparisonRevision(s,rule.compared));
    next.localPassageState={...s.localPassageState,cooperation:{interference:'diverted',record}};
    Object.assign(event,cooperationEvent(record));
    return learn([cooperation.resultFact]);
  }
  function apply(s,next,event,learn) {
    const comparedRevision=comparisonRevision(s,rule.compared);
    const support=cooperation?cooperationCurrent(s,comparedRevision):null;
    const clearance=record(next.revision,comparedRevision,support);
    next.localPassageState={...s.localPassageState,blockers:blockers('passed'),clearance};
    Object.assign(event,eventFor(clearance));
    return learn([rule.resultFact]);
  }
  function view(s) {
    if(s.position!==rule.at) return null;
    const clearance=current(s);
    return {id:rule.id,at:rule.at,status:clearance?'clear':'blocked',revision:clearance?.revision??null};
  }
  function authorized(s,receipt,acceptance) {
    const clearance=current(s);
    return Boolean(clearance&&receipt.revision>clearance.revision&&receipt.passageRevision===clearance.revision&&
      acceptance?.passageRevision===clearance.revision);
  }
  return {at:rule.at,initial,candidates,apply,cooperate,current,view,authorized,
    outputs:[rule.resultFact,...(cooperation?[cooperation.resultFact]:[])],
    validOffer:offer=>offer.passage===rule.id&&offer.requires.includes(rule.resultFact)};
}
