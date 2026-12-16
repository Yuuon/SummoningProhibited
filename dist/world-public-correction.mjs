import {sameJSON} from './v03-engine.mjs';

export function createWorldPublicCorrection(rule,{assert,only,key,records,facts,entities,fieldOrigins}) {
  if(rule===undefined) return null;
  assert(only(rule,['recordId','reconcile','publish'])&&key(rule.recordId));
  const {recordId,reconcile,publish}=rule;
  const steps=[
    {key:'reconcile',verb:'reconcilePublicRecord',event:'public-record-reconciled',data:reconcile},
    {key:'publish',verb:'publishPublicCorrection',event:'public-record-corrected',data:publish},
  ];
  const actionId=({verb,data})=>[verb,data.target,recordId].join(':');
  const args=({data})=>({targetId:data.target,recordId});
  for(const step of steps) {
    const data=step.data;
    assert(only(data,['at','target','category','cost','resultFact','resultSource','excludes','inputs'])&&
      key(data.target)&&key(data.at)&&entities.get(data.target)?.at===data.at&&
      ['talk','inspect'].includes(data.category)&&data.cost===1&&
      records(data.excludes)&&Array.isArray(data.inputs)&&data.inputs.length>0&&
      new Set(data.inputs.map(input=>input?.fact)).size===data.inputs.length);
    const result=facts.get(data.resultFact);
    assert(result?.kind==='fact'&&result.source===data.resultSource&&key(data.resultSource)&&!result.identifies&&!result.derivedFrom);
    for(const input of data.inputs) {
      assert(only(input,['fact','source','actionId'])&&input.fact!==data.resultFact&&key(input.source));
      const fact=facts.get(input.fact), origin=fieldOrigins?.get(input.actionId);
      assert(fact?.kind==='fact'&&fact.source===input.source&&!fact.derivedFrom&&
        (step.key==='publish'&&input.fact===reconcile.resultFact?input.actionId===actionId(steps[0]):
          ['read','ask'].includes(origin?.kind)&&origin.facts.includes(input.fact)));
    }
  }
  assert(reconcile.resultFact!==publish.resultFact&&publish.inputs.some(input=>input.fact===reconcile.resultFact));

  const initial=()=>({reconcile:null,publish:null});
  const allowed=(s,data)=>!data.excludes.some(id=>s.evidence.includes(id));
  function inputRevision(s,input,reconciled) {
    if(input.fact===reconcile.resultFact) return reconciled?.revision??0;
    const origin=fieldOrigins.get(input.actionId);
    return 1+s.history.findIndex(({id,args,event})=>id===input.actionId&&args.targetId===origin.target&&
      event.type==='researched'&&event.target===origin.target&&event.variant===origin.variant&&event.facts?.includes(input.fact));
  }
  function inputsAt(s,step,reconciled) {
    const inputs=step.data.inputs.map(input=>({...input,revision:inputRevision(s,input,reconciled)}));
    return inputs.every(input=>input.revision>0&&s.evidence.includes(input.fact))?inputs:null;
  }
  function record(step,revision,inputs,reconciled) {
    const {at,target,resultFact,resultSource}=step.data;
    return {recordId,at,target,resultFact,resultSource,revision,inputs,
      ...(reconciled?{reconcileRevision:reconciled.revision}:{})};
  }
  const eventFor=(step,receipt)=>({type:step.event,target:receipt.target,variant:recordId,at:receipt.at,
    correction:receipt,facts:[receipt.resultFact]});

  function recorded(s,step,reconciled) {
    const receipt=s.publicCorrectionState[step.key];
    if(!receipt||!s.evidence.includes(step.data.resultFact)) return null;
    const entry=s.history[receipt.revision-1], inputs=inputsAt(s,step,reconciled);
    return inputs?.every(input=>input.revision<receipt.revision)&&
      sameJSON(receipt,record(step,receipt.revision,inputs,reconciled))&&entry?.id===actionId(step)&&
      sameJSON(entry.args,args(step))&&sameJSON(entry.event,eventFor(step,receipt))?receipt:null;
  }
  function current(s) {
    const reconciled=recorded(s,steps[0]);
    return reconciled&&allowed(s,publish)?recorded(s,steps[1],reconciled):null;
  }
  function candidates(s,focus,add) {
    for(const step of steps) {
      const {data}=step;
      if(focus!==data.target||s.position!==data.at||!allowed(s,data)) continue;
      const reconciled=step.key==='publish'?recorded(s,steps[0]):null;
      const complete=!!recorded(s,step,reconciled);
      add(step.verb,focus,{variant:recordId,category:data.category,cost:data.cost,parameters:args(step),completed:complete,
        blocked:inputsAt(s,step,reconciled)&&!s.evidence.includes(data.resultFact)?null:'尚缺办理所需的现场核定记录或材料。'});
    }
  }
  function apply(s,next,verb,event,learn) {
    const step=steps.find(step=>step.verb===verb);
    const reconciled=step.key==='publish'?recorded(s,steps[0]):null;
    const receipt=record(step,next.revision,inputsAt(s,step,reconciled),reconciled);
    next.publicCorrectionState={...s.publicCorrectionState,[step.key]:receipt};
    Object.assign(event,eventFor(step,receipt));
    return learn([step.data.resultFact]);
  }
  function authorized(s,consent,event) {
    const receipt=current(s);
    return !!receipt&&consent.publicCorrectionRevision===receipt.revision&&
      event?.publicCorrectionRevision===receipt.revision&&consent.revision>receipt.revision;
  }
  return {initial,candidates,apply,current,authorized,outputs:[reconcile.resultFact,publish.resultFact],
    validOffer:offer=>offer.publicCorrection===recordId&&offer.requires.includes(publish.resultFact)};
}
