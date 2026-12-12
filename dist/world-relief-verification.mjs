import {sameJSON} from './v03-engine.mjs';

// The dispatcher and the post are contacts for one practitioner. A dispatch,
// a verified record and the performance in the acceptance turn are distinct.
export function createReliefVerification(relief,{assert,only,key,origins,facts,subject,at,entities,offers,binding}) {
  const rule=relief?.verification;
  if(rule===undefined) return null;
  const {unit,dispatchAt,postAt}=relief;
  assert(only(rule,['inputs','checks','dispatch','onsite','performance'])&&
    binding?.contract==='system-exploration'&&binding.readerVersion==='unified-25'&&!entities.has(unit));
  const {inputs,checks,dispatch,onsite,performance}=rule;
  const {contract,caseId,configId,packVersion,packSha256,readerVersion,bundleSha256}=binding;
  const instance=JSON.stringify([contract,caseId,configId,packVersion,packSha256,readerVersion,bundleSha256,unit]);
  const fields=['actionId','sourceAction','target','at','fact','source'];
  const valid=(step,verb,extra=[])=>only(step,[...fields,...extra])&&key(step.sourceAction)&&
    step.actionId===[verb,step.target,...(['dispatch','takeover'].includes(verb)?[]:[step.fact])].join(':')&&
    step.target!==subject&&entities.get(step.target)?.at===step.at&&facts.get(step.fact)?.kind==='fact'&&
    !facts.get(step.fact).identifies&&facts.get(step.fact).source===step.source;
  const appointment=performance?.operation==='appoint-successor';
  assert(only(performance,['operation','offer','speaker','subject','at'])&&performance.subject===subject&&
    performance.at===at&&postAt===at&&(appointment||performance.operation==='release-obligation')&&
    Array.isArray(inputs)&&inputs.length===(appointment?3:2)&&Array.isArray(checks)&&checks.length===(appointment?2:1));
  const sources=[...inputs,...checks,dispatch,onsite];
  for(const field of ['fact','source','actionId','sourceAction']) assert(new Set(sources.map(x=>x[field])).size===sources.length);
  assert(new Set(inputs.map(x=>x.target)).size===inputs.length&&inputs.every(input=>{
    const origin=origins.get(input.actionId);
    return valid(input,'read')&&origin?.at===input.at&&origin.kind==='read'&&
      sameJSON(origin.facts,[input.fact])&&!origin.requires.length&&!origin.requiresIdentity&&!origin.requiresOpened;
  }));
  const [required,alternate]=checks;
  if(appointment) {
    assert(checks.every((step,i)=>valid(step,'testScenario',['operation','requires'])&&
      step.operation===['original-test','alternate-test'][i]&&sameJSON(step.requires,[inputs[i].fact]))&&
      required.target===alternate.target&&required.at===postAt&&alternate.at===postAt&&
      required.target!==onsite.target&&inputs[2].at===dispatchAt);
  } else assert(valid(required,'reviewRecords',['operation','requires'])&&required.operation==='compare-records'&&
    sameJSON(required.requires,inputs.map(x=>x.fact)));
  const offer=offers.get(performance.offer);
  assert(valid(dispatch,'dispatch',['speaker'])&&dispatch.target===relief.dispatcher&&dispatch.speaker===unit&&
    dispatch.at===dispatchAt&&dispatch.fact===relief.dispatchFact&&relief.dispatchCost===1&&
    sameJSON(relief.dispatchRequires,[appointment?inputs[2].fact:required.fact])&&valid(onsite,'takeover',['speaker'])&&
    onsite.target===relief.postTarget&&onsite.at===postAt&&onsite.fact===relief.onPostFact&&
    key(onsite.speaker)&&onsite.speaker===performance.speaker&&relief.takeoverCost===1&&
    sameJSON(relief.takeoverRequires,[required.fact,dispatch.fact])&&offers.size===1&&
    offer?.relief===unit&&(offer.cost??1)===1&&sameJSON(offer.requires,
      appointment?[required.fact,dispatch.fact,onsite.fact]:[required.fact,onsite.fact]));

  function reading(s,input) {
    const revision=1+s.history.findIndex(({id,args,event})=>id===input.actionId&&args.targetId===input.target&&
      event.type==='researched'&&event.at===input.at&&event.target===input.target&&event.variant===input.fact&&
      sameJSON(event.facts,[input.fact]));
    return revision&&s.evidence.includes(input.fact)?{...input,revision}:null;
  }
  function checkRecord(s,check,revision) {
    const readings=check.requires.map(fact=>reading(s,inputs.find(input=>input.fact===fact)));
    if(!readings.every(r=>r&&r.revision<revision)) return null;
    return {...check,instance,readings,revision,...(appointment?{
      result:check===required?'reproducible':'failed',station:[instance,check.at,check.target]}:{})};
  }
  function checkEvent(record) {
    return {type:appointment?'scenario-tested':'records-compared',target:record.target,at:record.at,variant:record.fact,
      facts:[record.fact],verification:record};
  }
  function currentCheck(s) {
    const record=s.reliefRecords.checks[required.fact];
    if(!record||!s.evidence.includes(required.fact)) return null;
    const entry=s.history[record.revision-1];
    return entry?.id===required.actionId&&entry.args.targetId===required.target&&
      (!appointment||entry.args.scenario===required.operation)&&
      sameJSON(record,checkRecord(s,required,record.revision))&&sameJSON(entry.event,checkEvent(record))?record:null;
  }
  function candidates(s,id,add) {
    for(const check of checks) if(id===check.target&&s.position===check.at) {
      add(appointment?'testScenario':'reviewRecords',id,{variant:check.fact,cost:1,completed:s.evidence.includes(check.fact),
        ...(appointment?{parameters:{scenario:check.operation}}:{}),
        blocked:checkRecord(s,check,s.revision+1)?null:'尚缺现场核验依据。'});
    }
  }
  function apply(s,next,fact,event,learn) {
    const record=checkRecord(s,checks.find(x=>x.fact===fact),next.revision);
    next.reliefRecords={...s.reliefRecords,checks:{...s.reliefRecords.checks,[fact]:record}};
    Object.assign(event,checkEvent(record));
    return learn([fact]);
  }
  function support(s,verb,revision) {
    const source=verb==='dispatch'?dispatch:onsite;
    const basis=appointment&&verb==='dispatch'?reading(s,inputs[2]):currentCheck(s);
    if(!basis||basis.revision>=revision) return null;
    return {instance,sourceAction:source.sourceAction,speaker:source.speaker,recordRevision:basis.revision,
      ...(appointment?{stage:verb==='dispatch'?'arrived':'handover-signed'}:{}),
      ...(verb==='takeover'?{dispatchRevision:s.reliefRecords.dispatch.revision}:{})};
  }
  function ready(s,verb) {
    return s.actorPositions[unit]===(verb==='dispatch'?dispatchAt:dispatchedPosition)&&!!support(s,verb,s.revision+1);
  }
  const dispatchedPosition=appointment?postAt:null;
  function applyStep(s,next,verb,record,event) {
    const proof=support(s,verb,next.revision);
    Object.assign(record,proof);
    Object.assign(event,proof);
    next.actorPositions={...s.actorPositions,[unit]:verb==='dispatch'?dispatchedPosition:postAt};
  }
  function recorded(s,verb) {
    const record=s.reliefRecords[verb], step=verb==='dispatch'?dispatch:onsite;
    const entry=s.history[record.revision-1], proof=support(s,verb,record.revision);
    return !!proof&&entry.id===step.actionId&&entry.args.unit===unit&&entry.args.targetId===step.target&&
      Object.entries(proof).every(([k,v])=>record[k]===v&&entry.event[k]===v)&&
      (verb==='dispatch'||s.actorPositions[unit]===postAt);
  }
  function result(s,revision) {
    const {dispatch,takeover}=s.reliefRecords;
    return {...performance,instance,unit,performer:appointment?subject:unit,object:appointment?unit:subject,recordRevision:takeover.recordRevision,
      dispatchRevision:dispatch.revision,verificationRevision:takeover.revision,revision,consentRevision:revision};
  }
  function perform(s,next,event) {
    const performance=result(s,next.revision);
    next.reliefRecords={...s.reliefRecords,performance};
    event.performance=performance;
    event.performanceRevision=performance.revision;
  }
  function authorized(s,receipt,event) {
    const record=s.reliefRecords.performance;
    return !!record&&!!s.reliefRecords.takeover&&!!s.reliefRecords.dispatch&&
      record.revision===receipt.revision&&record.verificationRevision<record.revision&&
      receipt.performanceRevision===record.revision&&event?.performanceRevision===record.revision&&
      sameJSON(record,event.performance)&&sameJSON(record,result(s,record.revision));
  }
  function positions(initial) {
    delete initial[dispatch.target];
    delete initial[onsite.target];
    return {...initial,[unit]:dispatchAt};
  }
  return {outputs:checks.map(x=>x.fact),originActions:new Set(inputs.map(x=>x.actionId)),
    candidates,apply,ready,recorded,applyStep,perform,authorized,positions};
}
