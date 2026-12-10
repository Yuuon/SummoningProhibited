import {sameJSON} from './v03-engine.mjs';

const resultsByOperation={
  'pressure-check':'overpressure',
  'offline-loop-test':'maintenance-code',
  'public-pressure-recheck':'overpressure-reproduced',
};

export function createWorldDeviceTests(config,{assert,only,index,places,entities,facts,key,positive,
  subject,present,openedBySubject,witnessRecord}) {
  if(config===undefined) return null;
  assert(only(config,['devices','witnesses','tests']));
  const devices=index(config.devices), witnesses=index(config.witnesses??[]), tests=index(config.tests);
  const location=id=>places.has(id)&&!places.get(id).terminal;
  assert(devices.size>0&&tests.size>0);
  assert([...devices.values()].every(row=>only(row,['id','access'])&&Array.isArray(row.access)&&row.access.length>0&&
    row.access.every(location)));
  assert([...witnesses.values()].every(row=>only(row,['id','at'])&&location(row.at)));
  const outputs=[...tests.values()].map(row=>row.outputFact);
  assert(new Set(outputs).size===outputs.length);
  for(const test of tests.values()) {
    const {deviceId,operation,inputs,outputFact,source,cost,recheck}=test;
    const prior=tests.get(recheck?.testId), fact=facts.get(outputFact);
    assert(only(test,['id','at','target','deviceId','operation','inputs','outputFact','source','cost','recheck'])&&
      Object.hasOwn(resultsByOperation,operation)&&devices.get(deviceId)?.access.includes(test.at)&&
      entities.get(test.target)?.at===test.at&&positive(cost)&&key(source)&&
      fact?.kind==='fact'&&fact.source===source&&!fact.identifies&&!fact.derivedFrom&&
      Array.isArray(inputs)&&new Set(inputs).size===inputs.length&&inputs.every(id=>facts.has(id)&&id!==outputFact)&&
      (operation==='public-pressure-recheck'?
        only(recheck,['testId','witnesses'])&&test.target===subject&&prior?.deviceId===deviceId&&
          prior.operation==='pressure-check'&&inputs.includes(prior.outputFact)&&
          Array.isArray(recheck.witnesses)&&recheck.witnesses.length>0&&
          new Set(recheck.witnesses).size===recheck.witnesses.length&&recheck.witnesses.every(id=>witnesses.has(id)):
        recheck===undefined&&entities.get(test.target)?.kind==='object'));
    assert(inputs.every(id=>!outputs.includes(id)||id===prior?.outputFact));
  }

  const initial=()=>({deviceInspections:{},deviceModes:Object.fromEntries([...devices.keys()].map(id=>[id,{mode:'active'}]))});
  const argsFor=test=>({targetId:test.target,testId:test.id});
  const actionId=test=>['testDevice',test.target,test.id].join(':');
  const hasInputs=(s,test)=>test.inputs.every(id=>s.evidence.includes(id));

  function inspection(test,revision,prior) {
    return {testId:test.id,deviceId:test.deviceId,operation:test.operation,source:test.source,
      result:resultsByOperation[test.operation],revision,
      ...(test.recheck?{priorRevision:prior.revision,actor:test.target,witnesses:[...test.recheck.witnesses]}:{})};
  }

  function recorded(s,testId) {
    const test=tests.get(testId), reading=s.deviceInspections[testId];
    if(!test||!reading||!s.evidence.includes(test.outputFact)) return null;
    const prior=test.recheck?recorded(s,test.recheck.testId):null;
    if(test.recheck&&(!prior||prior.revision>=reading.revision)) return null;
    const entry=s.history[reading.revision-1];
    const reception=witnessRecord(test,reading.revision);
    return entry?.id===actionId(test)&&sameJSON(entry.args,argsFor(test))&&
      sameJSON(reading,inspection(test,reading.revision,prior))&&sameJSON(entry.event,{
        type:'device-tested',target:test.target,variant:test.id,at:test.at,inspection:reading,facts:[test.outputFact],
        ...(reception?{reading:reception}:{}),
      })?reading:null;
  }

  function candidates(s,target,add,witnessReady) {
    for(const test of tests.values()) {
      if(test.target!==target||test.at!==s.position||!present(s,target)) continue;
      const {recheck}=test;
      if(recheck&&(s.verified!==target||!openedBySubject(s))) continue;
      const ready=witnessReady?.(s,test)!==false&&hasInputs(s,test)&&(!recheck||
        recorded(s,recheck.testId)&&recheck.witnesses.every(id=>witnesses.get(id).at===s.position));
      add('testDevice',target,{variant:test.id,deviceTest:test,cost:test.cost,parameters:argsFor(test),
        completed:Boolean(recorded(s,test.id)),blocked:ready?null:'尚缺有效读数、现场人员或检验依据。'});
    }
  }

  function apply(s,next,test,event,learn) {
    const prior=test.recheck?recorded(s,test.recheck.testId):null;
    const reading=inspection(test,next.revision,prior);
    next.deviceInspections={...s.deviceInspections,[test.id]:reading};
    if(test.operation==='offline-loop-test') {
      next.deviceModes={...s.deviceModes,[test.deviceId]:{mode:'isolated',inspectionRevision:next.revision}};
    }
    Object.assign(event,{type:'device-tested',variant:test.id,at:s.position,inspection:reading});
    const reception=witnessRecord(test,next.revision);
    if(reception) event.reading=reception;
    return learn([test.outputFact]);
  }

  return {tests,devices,outputs,initial,candidates,apply,recorded};
}
