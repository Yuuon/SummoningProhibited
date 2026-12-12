import {sameJSON} from './v03-engine.mjs';

export function createWorldSubjectAgreement(rule,{assert,only,key,records,facts,subject,at,present,
  openedBySubject,comparison,comparisonRevision,fieldOrigins,custody}) {
  if(rule?.kind!=='subject-agreement') return null;
  assert(only(rule,['kind','id','signer','at','requires','excludes','receiptFact','cost','sources'])&&
    key(rule.id)&&rule.signer===subject&&rule.at===at&&rule.cost===1&&
    records(rule.requires)&&rule.requires.length>0&&new Set(rule.requires).size===rule.requires.length&&
    records(rule.excludes)&&rule.excludes.every(id=>facts.get(id).kind==='claim')&&
    !rule.requires.includes(rule.receiptFact)&&facts.get(rule.receiptFact)?.kind==='fact'&&
    facts.get(rule.receiptFact).source===subject&&!facts.get(rule.receiptFact).identifies&&
    Array.isArray(rule.sources)&&rule.sources.length===rule.requires.length);

  for(const [i,source] of rule.sources.entries()) {
    assert(only(source,['fact','actionId'])&&source.fact===rule.requires[i]&&
      facts.get(source.fact).kind==='fact'&&!facts.get(source.fact).derivedFrom);
    if(custody?.isSeal(source)) continue;
    const check=comparison(source.fact), origin=fieldOrigins?.get(source.actionId);
    assert(check?check.target===subject&&check.at===at&&source.actionId===['compare',subject,source.fact].join(':'):
      ['read','ask'].includes(origin?.kind)&&origin.facts.includes(source.fact)&&facts.get(source.fact).source===origin.target);
  }

  function originRevision(s,{fact,actionId}) {
    const check=comparison(fact);
    if(check) {
      const revision=comparisonRevision(s,fact);
      return s.history[revision-1]?.id===actionId?revision:0;
    }
    const origin=fieldOrigins.get(actionId);
    return 1+s.history.findIndex(({id,args,event})=>id===actionId&&args.targetId===origin.target&&
      event.type==='researched'&&event.target===origin.target&&event.variant===origin.variant&&event.facts?.includes(fact));
  }

  function prerequisites(s) {
    if(custody) return custody.prerequisites(s);
    const sources=rule.sources.map(source=>({...source,revision:originRevision(s,source)}));
    return sources.every(source=>source.revision>0&&s.evidence.includes(source.fact))?sources:null;
  }

  const allowed=s=>s.position===at&&present(s,subject)&&s.verified===subject&&openedBySubject(s)&&
    !rule.excludes.some(id=>s.evidence.includes(id));

  function candidates(s,add) {
    if(allowed(s)) add('sign',subject,{label:'与本人当面签实约定',completed:!!s.undertakingReceipt,
      blocked:prerequisites(s)?null:'尚缺本人签约所需的现场依据。'});
  }

  function apply(s,next,event) {
    const sources=prerequisites(s);
    Object.assign(event,{at,prerequisiteRevisions:sources.map(source=>source.revision)});
    custody?.apply(s,next,event);
    return {kind:rule.kind,undertakingId:rule.id,signerId:subject,at,revision:next.revision,prerequisites:sources};
  }

  function current(s) {
    const receipt=s.undertakingReceipt, sources=prerequisites(s);
    if(!receipt||!sources||!allowed(s)||!s.evidence.includes(rule.receiptFact)||
      receipt.kind!==rule.kind||receipt.undertakingId!==rule.id||receipt.signerId!==subject||receipt.at!==at||
      !sameJSON(receipt.prerequisites,sources)||!sources.every(source=>source.revision<receipt.revision)) return null;
    const entry=s.history[receipt.revision-1], event=entry?.event;
    return entry?.id==='sign:'+subject&&entry.args.targetId===subject&&entry.args.undertakingId===rule.id&&
      event.type==='signed'&&event.target===subject&&event.undertaking===rule.id&&event.at===at&&
      event.facts?.includes(rule.receiptFact)&&sameJSON(event.prerequisiteRevisions,sources.map(source=>source.revision))?receipt:null;
  }

  function authorized(s,consent,event) {
    const receipt=current(s);
    return !!receipt&&consent.undertakingRevision===receipt.revision&&event?.undertakingRevision===receipt.revision&&
      consent.revision>receipt.revision;
  }

  return {candidates,apply,current,authorized};
}
