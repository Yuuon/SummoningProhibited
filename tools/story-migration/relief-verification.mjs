// Compile only the source-backed participant, check and performance chain.
export function compileReliefVerification({relief,spec,source,sourceActions,actionVerbs,mappedActions,facts,offers,subject,check}) {
  const pointers={};
  const {investigationBeats:beats,investigationSpeakers:speakers}=source.investigation;
  function step(name,verb,slot,requires,speaker) {
    const action=sourceActions.get(name);
    const [actionId,entry]=Object.entries(mappedActions).find(([,item])=>item.id===name)??[];
    const path=entry?.path??'/actions';
    check(action&&actionVerbs.get(name)===verb&&action.cost===1&&
      JSON.stringify(action.requires??[])===JSON.stringify(requires)&&!action.visibleIf&&!action.visibleWhen&&
      !action.afterIdentity&&entry.beats&&beats[name].length,path,'核验原行动、条件或短拍不符');
    const {grant:fact,at,target}=action, evidence=facts.get(fact);
    check(evidence?.kind==='fact'&&evidence.source&&source.actions.filter(a=>a.grant===fact).length===1&&
      source.evidence.filter(e=>e.source===evidence.source).length===1,path+'/grant','须有唯一原事实和来源');
    if(speaker) check(beats[name][0][0]===speaker&&speakers[speaker]?.anchorId===target,
      entry.beats+'/0','办理人发言与原地点不符');
    pointers[slot]={action:path,at:path+'/at',target:path+'/target',cost:path+'/cost',result:path+'/grant',
      source:'/evidence/'+source.evidence.indexOf(evidence)+'/source',beats:entry.beats,
      ...(requires.length?{requires:path+'/requires'}:{}),...(speaker?{speaker:entry.beats+'/0/0',
        anchor:'/investigation/investigationSpeakers/'+speaker+'/anchorId'}:{})};
    return {actionId,sourceAction:name,at,target,fact,source:evidence.source,...(speaker?{speaker}:{})};
  }
  const {operation,inputs:readings,checks:actions,dispatch:arrange,onsite:attend,offer,speaker}=spec;
  const appointment=operation==='appoint-successor';
  check(appointment?readings.length===3&&actions.length===2:
    operation==='release-obligation'&&readings.length===2&&actions.length===1,
    '/actions','履行方式与实际核验动作不符');
  const inputs=readings.map((name,i)=>step(name,'read','input'+i,[]));
  check(new Set(inputs.map(x=>x.target)).size===inputs.length,'/actions','原始核验材料须各有来源');
  const checks=actions.map((action,i)=>{
    const requires=appointment?[inputs[i].fact]:inputs.map(x=>x.fact);
    const verb=appointment?'testScenario':'reviewRecords';
    const operation=appointment?['original-test','alternate-test'][i]:'compare-records';
    return {...step(action,verb,operation==='compare-records'?'review':operation,requires),requires,operation};
  });
  const required=checks[0].fact;
  const dispatch=step(arrange,'dispatch','dispatch',[appointment?inputs[2].fact:required],relief.unit);
  const onsite=step(attend,'takeover','onsite',[required,dispatch.fact],speaker);
  if(appointment) check(checks[0].target===checks[1].target&&checks.every(x=>x.at===onsite.at)&&
    inputs[2].at===dispatch.at,pointers['alternate-test'].action,'两次检验须绑定同一原现场及各自来源');
  const accepted=sourceActions.get(offer), scene=beats[offer], entry=mappedActions['offer:'+subject+':'+offer];
  check(offers.length===1&&entry?.id===offer&&accepted.cost===1&&accepted.target===subject&&
    accepted.at===onsite.at&&accepted.afterIdentity===true&&scene?.[1]?.[0]===speaker&&scene[2]?.[0]===subject&&
    JSON.stringify(accepted.requires)===JSON.stringify(appointment?[required,dispatch.fact,onsite.fact]:[required,onsite.fact]),entry?.path??'/actions',
    '履行须引用原核验、现场参与者和本人同意');
  pointers.performance={action:entry.path,requires:entry.path+'/requires',at:entry.path+'/at',target:entry.path+'/target',
    cost:entry.path+'/cost',speaker:entry.beats+'/1',consent:entry.beats+'/2',agreement:'/fieldNegotiation/agreements/'+offer};
  relief.verification={inputs,checks,dispatch,onsite,performance:{operation,offer,speaker,subject,at:onsite.at}};
  return pointers;
}
