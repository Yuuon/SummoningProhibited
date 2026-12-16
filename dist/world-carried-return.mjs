import {sameJSON} from './v03-engine.mjs';
const objectHeldBy=(s,instanceId,actor)=>s.objectHolders?.[instanceId]===actor;

export function createWorldCarriedReturn(rule,{assert,only,key,positive,records,facts,items,entities,subject,sites,
  present,comparison,comparisonRevision,openedBySubject}) {
  if(rule===undefined) return null;
  assert(only(rule,['id','at','holder','instanceId','compared','refusal','excludes','resultFact','cost']));
  const checked=comparison(rule.compared), result=facts.get(rule.resultFact);
  assert(key(rule.id)&&key(rule.instanceId)&&!items.has(rule.instanceId)&&rule.holder===subject&&
    entities.get(subject)?.at===rule.at&&sites.size===1&&sites.get(rule.at)?.policy==='voluntary'&&
    checked?.at===rule.at&&checked.target===subject&&records(rule.excludes)&&positive(rule.cost)&&
    rule.excludes.includes(rule.refusal)&&facts.get(rule.refusal)?.kind==='claim'&&
    result?.kind==='fact'&&result.source===subject&&!result.identifies&&!result.derivedFrom);
  const {at,instanceId}=rule;
  const args={targetId:subject,permitId:rule.id};
  const actionId=['authorizeCarry',subject,rule.id].join(':');
  const initial=()=>({objectHolders:{[instanceId]:subject},carriedReturnState:{permission:null,seizure:null,departure:null}});
  const eligible=s=>s.position===at&&s.verified===subject&&present(s,subject)&&openedBySubject(s)&&
    objectHeldBy(s,instanceId,subject)&&!s.carriedReturnState.seizure&&!rule.excludes.some(id=>s.evidence.includes(id));
  const permission=(revision,comparedRevision)=>({permitId:rule.id,instanceId,holderId:subject,at,revision,comparedRevision});
  const effect=record=>({type:'carry-authorized',target:subject,variant:rule.id,at,permission:record,facts:[rule.resultFact]});

  function current(s) {
    if(!eligible(s)||!s.evidence.includes(rule.resultFact)) return null;
    const record=s.carriedReturnState.permission, comparedRevision=comparisonRevision(s,rule.compared);
    const entry=s.history[(record?.revision??0)-1];
    return comparedRevision&&record?.revision>comparedRevision&&sameJSON(record,permission(record.revision,comparedRevision))&&
      entry?.id===actionId&&sameJSON(entry.args,args)&&sameJSON(entry.event,effect(record))?record:null;
  }
  function candidates(s,target,add) {
    if(target!==subject||!eligible(s)) return;
    const ready=!s.evidence.includes(rule.resultFact)&&comparisonRevision(s,rule.compared)>0;
    add('authorizeCarry',target,{variant:rule.id,parameters:args,cost:rule.cost,confirm:true,
      completed:Boolean(current(s)),blocked:ready?null:'尚缺本人核对与原物持有依据。'});
  }
  function apply(s,next,event,learn) {
    const record=permission(next.revision,comparisonRevision(s,rule.compared));
    next.carriedReturnState={...s.carriedReturnState,permission:record};
    Object.assign(event,effect(record));
    return learn([rule.resultFact]);
  }
  function refuse(s,next,topic,event) {
    if(topic.claim!==rule.refusal||!objectHeldBy(s,instanceId,subject)) return;
    next.objectHolders={...s.objectHolders,[instanceId]:null};
    const seizure={instanceId,formerHolderId:subject,at,revision:next.revision};
    next.carriedReturnState={...s.carriedReturnState,seizure};
    event.seizure={...seizure};
  }
  function depart(s,next,event) {
    const permit=current(s);
    const departure={recipientId:subject,at,revision:next.revision,
      carried:[{instanceId:permit.instanceId,holderId:permit.holderId,permissionRevision:permit.revision}]};
    next.carriedReturnState={...s.carriedReturnState,departure};
    event.departure=departure;
  }
  function validatesRefusal(topic) {
    return topic?.at===at&&topic.target===subject&&topic.afterIdentity&&topic.requiresOpened&&
      topic.excludes?.includes(rule.resultFact);
  }
  return {id:rule.id,at,refusal:rule.refusal,initial,candidates,apply,refuse,depart,current,validatesRefusal,
    outputs:[rule.resultFact],validOffer:offer=>offer.fieldEffect===rule.id&&offer.requires.includes(rule.resultFact)};
}
