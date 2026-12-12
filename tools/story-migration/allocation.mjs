import {allocationStages} from '../../dist/world-allocation.mjs';

// Bind each source operation to its own evidence issuer and dialogue anchor.
// Multiple actions at one desk can have different documentary sources.
export function compileAllocation(spec,{source,actionVerbs,facts,check}) {
  const {investigation,actions,fieldNegotiation}=source;
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const rule={id:fieldNegotiation.dispute.id}, pointers=new Map();
  check(same(Object.keys(spec).sort(),allocationStages.map(s=>s.name).sort())&&
    [...actionVerbs.values()].filter(v=>v==='allocate').length===allocationStages.length,
    '/actions','须声明五项原办理');
  for(const {name} of allocationStages) {
    const [sourceAction,at,target,speaker,resultFact,origin]=spec[name];
    const index=actions.findIndex(a=>a.id===sourceAction), a=actions[index], path='/actions/'+index;
    const evidence=facts.get(resultFact), line='/investigation/investigationBeats/'+sourceAction+'/0';
    const hotspot=source.hotspots[at]?.findIndex(point=>point.id===target);
    check(spec[name].length===6&&actionVerbs.get(sourceAction)==='allocate'&&a?.at===at&&a.target===target&&
      a.grant===resultFact&&a.category==='talk'&&a.cost===1&&actions.filter(a=>a.grant===resultFact).length===1&&
      !source.identityRule.proof.includes(resultFact)&&evidence?.kind==='fact'&&evidence.source===origin&&!evidence.derivedFrom&&
      source.hotspots[at][hotspot]?.dialogue===true&&investigation.investigationSpeakers[speaker]?.anchorId===target&&
      investigation.investigationBeats[sourceAction]?.[0]?.[0]===speaker,path,'办理人、现场、原结果或来源不符');
    const fact='/evidence/'+source.evidence.indexOf(evidence);
    rule[name]={sourceAction,at,target,speaker,resultFact,source:origin,cost:a.cost,
      requires:a.requires??[],excludes:a.visibleWhen?.excludes};
    pointers.set(sourceAction,{at:path+'/at',target:path+'/target',cost:path+'/cost',result:path+'/grant',
      hotspot:'/hotspots/'+at+'/'+hotspot,source:fact+'/source',speaker:line+'/0',
      anchor:'/investigation/investigationSpeakers/'+speaker+'/anchorId',
      ...(a.requires?{requires:path+'/requires'}:{}),excludes:path+'/visibleWhen/excludes',worldRule:'/world/allocation/'+name});
  }
  for(const {name,prior,excludes} of allocationStages) {
    const step=rule[name];
    check(same(step.requires,prior?[rule[prior].resultFact]:[])&&
      same(step.excludes,excludes.map(key=>rule[key].resultFact)),pointers.get(step.sourceAction).worldRule,
    '原调拨、席位与执行须保持前置及双向排除');
  }
  const raises=actions.filter(a=>actionVerbs.get(a.id)==='raise');
  check(raises.length===2&&raises.every(a=>a.afterIdentity===true&&!a.visibleWhen?.completedAction)&&
    raises.some(a=>!a.requires&&!a.visibleWhen)&&raises.some(a=>same(a.requires,[rule.dispatch.resultFact])&&
      same(a.visibleWhen?.excludes,rule.dispatch.excludes)),'/actions','须保留认人后两次可补办的拒绝');
  function omittedOffer(a,path) {
    const tier=fieldNegotiation.agreements[a.id].tier, preserve=tier==='optimal';
    const required=preserve?[rule.inspect.resultFact,rule.preserve.resultFact]:[rule.divert.resultFact];
    const visible=preserve?undefined:[rule.approve.resultFact];
    check(a.category==='talk'&&!a.visibleIf&&!a.visibleWhen?.actorPresent&&same(a.requires,required)&&
      same(a.visibleWhen?.requires,visible)&&same(a.visibleWhen?.excludes,preserve?rule.dispatch.excludes:rule.approve.excludes),
    path,'原两种交割的可见和可办条件不符');
    return {id:a.id,path,requires:path+'/requires',excludes:path+'/visibleWhen/excludes',
      ...(visible?{visibleWith:path+'/visibleWhen/requires'}:{}),agreement:'/fieldNegotiation/agreements/'+a.id,
      beats:'/investigation/investigationBeats/'+a.id,reason:'本切片不执行本人实收或同意。'};
  }
  return {rule,pointers,omittedOffer};
}
