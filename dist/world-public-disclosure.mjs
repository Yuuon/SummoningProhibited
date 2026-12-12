import {sameJSON} from './v03-engine.mjs';

const operations={
  prepare:{verb:'preparePublicDisclosure',event:'public-disclosure-prepared'},
  publish:{verb:'publishDisclosure',event:'material-disclosed'},
  followup:{verb:'followPublicDisclosure',event:'public-disclosure-followed-up'},
};

export function createWorldPublicDisclosure(rule,{assert,only,key,records,facts,entities,fieldOrigins,subject,openedBySubject}) {
  if(rule===undefined) return null;
  assert(only(rule,['recordId','method','prepare','publish','followup'])&&key(rule.recordId));
  const {recordId,method,prepare,publish,followup}=rule;
  assert(method==='hearing'?!!prepare&&!followup:method==='materials'&&!prepare&&!!followup);
  const steps=Object.entries(operations).flatMap(([stage,operation])=>rule[stage]?[{stage,...operation,data:rule[stage]}]:[]);
  const upstream=new Map();
  const actionId=({verb,data})=>[verb,data.target,recordId].join(':');
  const args=({data})=>({targetId:data.target,recordId});
  for(const step of steps) {
    const {stage,data}=step;
    assert(only(data,['sourceAction','at','target','category','cost','resultFact','resultSource',
      'excludes','inputs','requiresIdentity','requiresOpened'])&&
      key(data.sourceAction)&&key(data.at)&&key(data.target)&&entities.get(data.target)?.at===data.at&&
      ['talk','inspect'].includes(data.category)&&data.cost===1&&records(data.excludes)&&
      (data.requiresIdentity===undefined||data.requiresIdentity===true&&stage==='followup'&&data.target===subject)&&
      (data.requiresOpened===undefined||data.requiresOpened===true&&data.requiresIdentity===true)&&
      Array.isArray(data.inputs)&&data.inputs.length>0&&
      new Set(data.inputs.map(input=>input?.fact)).size===data.inputs.length&&
      new Set(data.inputs.map(input=>input?.source)).size===data.inputs.length);
    const result=facts.get(data.resultFact);
    assert(result?.kind==='fact'&&key(data.resultSource)&&result.source===data.resultSource&&
      !result.identifies&&!result.derivedFrom&&!upstream.has(data.resultFact));
    for(const input of data.inputs) {
      assert(only(input,['fact','source','actionId'])&&input.fact!==data.resultFact&&key(input.source));
      const fact=facts.get(input.fact), prior=upstream.get(input.fact), origin=fieldOrigins?.get(input.actionId);
      assert(fact?.kind==='fact'&&fact.source===input.source&&!fact.derivedFrom&&
        (prior?input.actionId===actionId(prior):
          ['read','ask'].includes(origin?.kind)&&origin.target===input.source&&origin.facts.includes(input.fact)));
    }
    upstream.set(data.resultFact,step);
  }
  assert(method==='hearing'?prepare.at===publish.at&&prepare.target===publish.target&&
    publish.inputs.some(input=>input.fact===prepare.resultFact):
    followup.inputs.some(input=>input.fact===publish.resultFact));

  const initial=()=>({[recordId]:Object.fromEntries(steps.map(({stage})=>[stage,null]))});
  const allowed=(s,{data})=>!data.excludes.some(fact=>s.evidence.includes(fact));
  function revisionOf(s,input) {
    const prior=upstream.get(input.fact);
    if(prior) return recorded(s,prior)?.revision??0;
    const {target,variant}=fieldOrigins.get(input.actionId);
    return 1+s.history.findIndex(({id,args,event})=>id===input.actionId&&args.targetId===target&&
      event.type==='researched'&&event.target===target&&event.variant===variant&&event.facts?.includes(input.fact));
  }
  function inputsAt(s,step) {
    const inputs=step.data.inputs.map(input=>({...input,revision:revisionOf(s,input)}));
    return inputs.every(input=>input.revision>0&&s.evidence.includes(input.fact))?inputs:null;
  }
  function record({stage,data},revision,inputs) {
    const {sourceAction,at,target,resultFact,resultSource}=data;
    return {recordId,method,stage,sourceAction,at,target,resultFact,resultSource,revision,inputs};
  }
  const eventFor=(step,receipt)=>({type:step.stage==='publish'&&method==='hearing'?'hearing-dossier-submitted':step.event,
    target:receipt.target,variant:recordId,at:receipt.at,disclosure:receipt,facts:[receipt.resultFact]});

  function recorded(s,step) {
    const receipt=s.publicDisclosureState[recordId][step.stage];
    if(!receipt||!s.evidence.includes(step.data.resultFact)) return null;
    const entry=s.history[receipt.revision-1], inputs=inputsAt(s,step);
    return inputs?.every(input=>input.revision<receipt.revision)&&
      sameJSON(receipt,record(step,receipt.revision,inputs))&&entry?.id===actionId(step)&&
      sameJSON(entry.args,args(step))&&sameJSON(entry.event,eventFor(step,receipt))?receipt:null;
  }
  function consentBasis(s) {
    if(!steps.every(step=>allowed(s,step))) return null;
    const basis=recorded(s,steps.at(-1));
    const published=recorded(s,upstream.get(publish.resultFact));
    return basis&&published?{disclosureRevision:published.revision,disclosureBasisRevision:basis.revision}:null;
  }
  function candidates(s,focus,add) {
    for(const step of steps) {
      const {data}=step;
      if(focus!==data.target||s.position!==data.at||!allowed(s,step)||
        data.requiresIdentity&&s.verified!==subject||data.requiresOpened&&!openedBySubject(s)) continue;
      add(step.verb,focus,{variant:recordId,category:data.category,cost:data.cost,parameters:args(step),
        completed:!!recorded(s,step),
        blocked:inputsAt(s,step)&&!s.evidence.includes(data.resultFact)?null:'尚缺本次办理所需的现场记录或材料。'});
    }
  }
  function apply(s,next,verb,event,learn) {
    const step=steps.find(step=>step.verb===verb);
    const receipt=record(step,next.revision,inputsAt(s,step));
    next.publicDisclosureState={[recordId]:{...s.publicDisclosureState[recordId],[step.stage]:receipt}};
    Object.assign(event,eventFor(step,receipt));
    return learn([step.data.resultFact]);
  }
  function authorized(s,consent,event) {
    const basis=consentBasis(s);
    return !!basis&&consent.revision>basis.disclosureBasisRevision&&
      Object.entries(basis).every(([field,revision])=>consent[field]===revision&&event?.[field]===revision);
  }

  return {initial,candidates,apply,consentBasis,authorized,outputs:[...upstream.keys()],
    validOffer:offer=>offer.publicDisclosure===recordId&&offer.requires.includes(steps.at(-1).data.resultFact)};
}
