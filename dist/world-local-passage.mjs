import {sameJSON} from './v03-engine.mjs';

export function createWorldLocalPassage(rule,{assert,only,key,positive,records,facts,subject,entities,sites,
  present,comparison,comparisonRevision,openedBySubject,fieldOrigins}) {
  if(rule===undefined) return null;
  assert(only(rule,['id','at','party','blockers','compared','fieldChecks','excludes','resultFact','cost','cooperation',
    'completionTarget','departure']));
  const {fieldChecks,cooperation,departure}=rule;
  const scene=rule.completionTarget!==undefined;
  const finish=scene?rule.completionTarget:subject;
  const compared=comparison(rule.compared);
  const result=facts.get(rule.resultFact);
  if(fieldChecks===undefined) assert(compared?.at===rule.at&&compared.target===subject);
  else {
    assert(rule.compared===undefined&&cooperation===undefined&&Array.isArray(fieldChecks)&&fieldChecks.length>0&&
      fieldChecks.every(check=>{
        if(!only(check,['actionId','at','target','fact'])) return false;
        const origin=fieldOrigins?.get(check.actionId), fact=facts.get(check.fact);
        return origin?.kind==='read'&&origin.at===check.at&&origin.target===check.target&&origin.facts.includes(check.fact)&&
          fact?.kind==='fact'&&fact.source===check.target&&!fact.derivedFrom&&check.fact!==rule.resultFact;
      })&&new Set(fieldChecks.map(check=>check.actionId)).size===fieldChecks.length&&
      new Set(fieldChecks.map(check=>check.fact)).size===fieldChecks.length);
  }
  assert(key(rule.id)&&sameJSON(rule.party,['investigator',subject])&&
    sites.size===1&&sites.get(rule.at)?.policy==='voluntary'&&entities.get(subject)?.at===rule.at&&
    records(rule.excludes)&&positive(rule.cost)&&
    result?.kind==='fact'&&result.source===finish&&!result.identifies&&!result.derivedFrom&&
    Array.isArray(rule.blockers)&&rule.blockers.length>0&&rule.blockers.every(blocker=>
      only(blocker,['id','participant'])&&[blocker.id,blocker.participant].every(key)&&!rule.party.includes(blocker.participant))&&
    new Set(rule.blockers.map(b=>b.id)).size===rule.blockers.length&&
    new Set(rule.blockers.map(b=>b.participant)).size===rule.blockers.length);
  if(scene) {
    // A prior personal comparison or an actual departure must link the hotspot to the party.
    assert(entities.get(finish)?.kind==='object'&&entities.get(finish).at===rule.at&&
      cooperation===undefined&&(fieldChecks===undefined?departure===undefined:departure!==undefined));
  }
  if(departure!==undefined) {
    assert(scene&&only(departure,['resultFact','excludes','cost'])&&positive(departure.cost)&&records(departure.excludes));
    const fact=facts.get(departure.resultFact);
    assert(fact?.kind==='fact'&&fact.source===subject&&!fact.identifies&&!fact.derivedFrom&&
      fieldChecks.every(check=>check.fact!==departure.resultFact));
  }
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
    ...(departure?{departure:null}:{}),
    ...(cooperation?{cooperation:{interference:'watching',record:null}}:{})});
  const args={targetId:finish,passageId:rule.id};
  const actionId=['clearPassage',finish,rule.id].join(':');
  const departureArgs={targetId:subject,passageId:rule.id};
  const departureAction=['beginPassage',subject,rule.id].join(':');
  const cooperationArgs=cooperation?{targetId:cooperation.target,passageId:rule.id}:null;
  const cooperationAction=cooperation?['divertPassage',cooperation.target,rule.id].join(':'):null;
  const opened=s=>fieldChecks?s.history.some(({event})=>event.type==='opened'&&event.target===subject):openedBySubject(s);
  const inScope=s=>s.position===rule.at&&s.verified===subject&&present(s,subject)&&opened(s);
  const allowed=(s,stage)=>!stage.excludes.some(id=>s.evidence.includes(id));

  function basis(s) {
    if(fieldChecks===undefined) {
      const comparedRevision=comparisonRevision(s,rule.compared);
      if(!comparedRevision) return null;
      if(scene&&s.history[comparedRevision-1].id!==['compare',subject,rule.compared].join(':')) return null;
      return {comparedRevision};
    }
    // Topic dispatch and save replay enforce its site. Only first-hand acquisitions qualify.
    const fieldCheckRevisions=fieldChecks.map(({actionId,target,fact})=>s.evidence.includes(fact)?
      1+s.history.findIndex(({id,args,event})=>id===actionId&&sameJSON(args,{targetId:target})&&
        event.type==='researched'&&event.target===target&&event.variant===fieldOrigins.get(actionId).variant&&
        event.facts?.includes(fact)):0);
    return fieldCheckRevisions.every(Boolean)?{fieldCheckRevisions}:null;
  }
  const lastBasisRevision=source=>source.comparedRevision??Math.max(...source.fieldCheckRevisions);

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

  function departureRecord(revision,source) {
    return {passageId:rule.id,revision,...source,at:rule.at,target:subject,party:[...rule.party]};
  }
  function departureEvent(record) {
    return {type:'passage-departed',target:subject,variant:rule.id,at:rule.at,departure:record,facts:[departure.resultFact]};
  }
  function departureCurrent(s,source) {
    const record=s.localPassageState.departure;
    const entry=s.history[(record?.revision??0)-1];
    return source&&allowed(s,departure)&&s.evidence.includes(departure.resultFact)&&
      record?.revision>lastBasisRevision(source)&&sameJSON(record,departureRecord(record.revision,source))&&
      entry?.id===departureAction&&sameJSON(entry.args,departureArgs)&&sameJSON(entry.event,departureEvent(record))?record:null;
  }
  function depart(s,next,event,learn) {
    const record=departureRecord(next.revision,basis(s));
    next.localPassageState={...s.localPassageState,departure:record};
    Object.assign(event,departureEvent(record));
    return learn([departure.resultFact]);
  }
  function supportFor(s,source) {
    if(departure) return departureCurrent(s,source);
    return cooperation?cooperationCurrent(s,source.comparedRevision):null;
  }
  function record(revision,source,support) {
    return {passageId:rule.id,revision,...source,at:rule.at,party:[...rule.party],
      ...(scene?{target:finish}:{}),blockers:rule.blockers.map(blocker=>({...blocker})),
      ...(departure?{departureRevision:support.revision}:cooperation?{cooperationRevision:support.revision}:{})};
  }
  function eventFor(clearance) {
    return {type:'passage-cleared',target:finish,variant:rule.id,at:rule.at,clearance,facts:[rule.resultFact]};
  }

  function current(s) {
    if(!inScope(s)||!allowed(s,rule)||!s.evidence.includes(rule.resultFact)) return null;
    const {clearance,blockers:status}=s.localPassageState;
    const source=basis(s);
    if(!source) return null;
    const support=supportFor(s,source);
    const entry=s.history[(clearance?.revision??0)-1];
    return (!(cooperation||departure)||support)&&clearance?.revision>(support?.revision??lastBasisRevision(source))&&
      sameJSON(status,blockers('passed'))&&sameJSON(clearance,record(clearance.revision,source,support))&&
      entry?.id===actionId&&sameJSON(entry.args,args)&&
      sameJSON(entry.event,eventFor(clearance))?clearance:null;
  }

  function candidates(s,target,add) {
    // A scene hotspot can be inspected before the party is ready to pass.
    if(target!==finish&&target!==cooperation?.target&&!(departure&&target===subject)) return;
    const inParty=inScope(s);
    if(!inParty&&(!scene||target!==finish)) return;
    const source=inParty?basis(s):null, comparedRevision=source?.comparedRevision;
    const allBlocking=sameJSON(s.localPassageState.blockers,blockers('blocking'));
    if(departure&&target===subject&&allowed(s,departure)) {
      const ready=source&&allBlocking&&!s.localPassageState.departure&&!s.evidence.includes(departure.resultFact);
      add('beginPassage',target,{variant:rule.id,cost:departure.cost,parameters:departureArgs,
        completed:Boolean(departureCurrent(s,source)),blocked:ready?null:'尚缺现场带离的依据。'});
    }
    if(target===finish&&allowed(s,rule)) {
      const ready=!s.evidence.includes(rule.resultFact)&&source&&allBlocking&&
        (!(cooperation||departure)||supportFor(s,source));
      add('clearPassage',target,{variant:rule.id,cost:rule.cost,parameters:args,completed:Boolean(current(s)),
        ...(scene?{category:'inspect'}:{}),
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
    const source=basis(s);
    const support=supportFor(s,source);
    const clearance=record(next.revision,source,support);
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
  return {at:rule.at,initial,candidates,apply,cooperate,depart,current,view,authorized,
    outputs:[rule.resultFact,...(cooperation?[cooperation.resultFact]:[]),...(departure?[departure.resultFact]:[])],
    validOffer:offer=>offer.passage===rule.id&&offer.requires.includes(rule.resultFact)};
}
