import {sameJSON} from './v03-engine.mjs';

export function createWorldLocalPassage(rule,{assert,only,key,positive,records,facts,subject,entities,sites,
  present,comparison,comparisonRevision,openedBySubject}) {
  if(rule===undefined) return null;
  assert(only(rule,['id','at','party','blockers','compared','excludes','resultFact','cost']));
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

  const blockers=status=>Object.fromEntries(rule.blockers.map(blocker=>[blocker.id,status]));
  const initial=()=>({blockers:blockers('blocking'),clearance:null});
  const args={targetId:subject,passageId:rule.id};
  const actionId=['clearPassage',subject,rule.id].join(':');
  const inScope=s=>s.position===rule.at&&s.verified===subject&&present(s,subject)&&openedBySubject(s)&&
    !rule.excludes.some(id=>s.evidence.includes(id));
  function record(revision,comparedRevision) {
    return {passageId:rule.id,revision,comparedRevision,at:rule.at,party:[...rule.party],
      blockers:rule.blockers.map(blocker=>({...blocker}))};
  }
  function eventFor(clearance) {
    return {type:'passage-cleared',target:subject,variant:rule.id,at:rule.at,clearance,facts:[rule.resultFact]};
  }

  function current(s) {
    if(!inScope(s)||!s.evidence.includes(rule.resultFact)) return null;
    const {clearance,blockers:status}=s.localPassageState;
    const comparedRevision=comparisonRevision(s,rule.compared);
    const entry=s.history[(clearance?.revision??0)-1];
    return comparedRevision&&clearance?.revision>comparedRevision&&sameJSON(status,blockers('passed'))&&
      sameJSON(clearance,record(clearance.revision,comparedRevision))&&entry?.id===actionId&&sameJSON(entry.args,args)&&
      sameJSON(entry.event,eventFor(clearance))?clearance:null;
  }

  function candidates(s,target,add) {
    if(target!==subject||!inScope(s)) return;
    const ready=!s.evidence.includes(rule.resultFact)&&comparisonRevision(s,rule.compared)&&
      sameJSON(s.localPassageState.blockers,blockers('blocking'));
    add('clearPassage',target,{variant:rule.id,cost:rule.cost,parameters:args,completed:Boolean(current(s)),
      blocked:ready?null:'尚无现场通行依据，或阻碍状态已变化。'});
  }

  function apply(s,next,event,learn) {
    const clearance=record(next.revision,comparisonRevision(s,rule.compared));
    next.localPassageState={blockers:blockers('passed'),clearance};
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
  return {at:rule.at,initial,candidates,apply,current,view,authorized,outputs:[rule.resultFact],
    validOffer:offer=>offer.passage===rule.id&&offer.requires.includes(rule.resultFact)};
}
