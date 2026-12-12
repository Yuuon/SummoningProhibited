import {allocationStages} from '../../dist/world-allocation.mjs';

// Bind each source operation to its own evidence issuer and dialogue anchor.
// Multiple actions at one desk can have different documentary sources.
export function compileAllocation(spec,{source,actionVerbs,facts,check,delivery}) {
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
  function validateOffer(a,path) {
    const tier=fieldNegotiation.agreements[a.id].tier, preserve=tier==='optimal';
    const required=preserve?[rule.inspect.resultFact,rule.preserve.resultFact]:[rule.divert.resultFact];
    const visible=preserve?undefined:[rule.approve.resultFact];
    check(a.category==='talk'&&!a.visibleIf&&!a.visibleWhen?.actorPresent&&same(a.requires,required)&&
      same(a.visibleWhen?.requires,visible)&&same(a.visibleWhen?.excludes,preserve?rule.dispatch.excludes:rule.approve.excludes),
    path,'原两种交割的可见和可办条件不符');
    return visible;
  }
  function omittedOffer(a,path) {
    const visible=validateOffer(a,path);
    return {id:a.id,path,requires:path+'/requires',excludes:path+'/visibleWhen/excludes',
      ...(visible?{visibleWith:path+'/visibleWhen/requires'}:{}),agreement:'/fieldNegotiation/agreements/'+a.id,
      beats:'/investigation/investigationBeats/'+a.id,reason:'本切片不执行本人实收或同意。'};
  }
  if(delivery) {
    const {position,targetId,actionId}=fieldNegotiation.returnRule;
    const desk=rule.inspect;
    const full=delivery.returnAction!==undefined;
    const keys=full?['divert','preserve','returnAction']:['divert','preserve'];
    check(same(Object.keys(delivery).sort(),keys)&&desk.at===position&&
      desk.target!==targetId&&investigation.investigationSpeakers[targetId]?.anchorId===targetId,
    '/fieldNegotiation','交割须绑定原交割台及受领本人');
    rule.delivery={at:position,handler:desk.target,recipient:targetId,speaker:desk.speaker};
    for(const name of ['preserve','divert']) {
      const {offer,assets}=delivery[name], agreement=fieldNegotiation.agreements[offer];
      const index=actions.findIndex(a=>a.id===offer), a=actions[index], path='/actions/'+index;
      const base='/fieldNegotiation/agreements/'+offer, lines=investigation.investigationBeats[offer];
      check(actionVerbs.get(offer)==='offer'&&agreement?.tier===(name==='preserve'?'optimal':'other')&&
        a?.at===position&&a.target===targetId&&a.cost===1&&a.afterIdentity===true&&a.negotiation==='agree'&&
        a.label===agreement.offer.label&&lines?.[1]?.[0]===desk.speaker&&lines?.[2]?.[0]===targetId&&
        assets.length===(name==='preserve'?3:2)&&new Set(assets).size===assets.length&&
        assets.every(asset=>asset&&a.detail.includes(asset)&&agreement.offer.detail.includes(asset)),
      path,'原交割协议、角色、资产或成本不符');
      const visible=validateOffer(a,path);
      rule.delivery[name]={offer,assets:[...assets],description:agreement.offer.detail};
      pointers.set(offer,{at:path+'/at',target:path+'/target',cost:path+'/cost',assets:base+'/offer/detail',
        receipt:base+'/receipt/summary',handler:pointers.get(rule[name==='preserve'?'inspect':'divert'].sourceAction).target,
        witness:'/investigation/investigationBeats/'+offer+'/1/0',recipient:'/investigation/investigationBeats/'+offer+'/2/0',
        ...(visible?{visibleWith:path+'/visibleWhen/requires'}:{}),worldRule:'/world/allocation/delivery/'+name});
    }
    const i=actions.findIndex(a=>a.id===actionId), end=actions[i], path='/actions/'+i;
    check(actionVerbs.get(actionId)==='return'&&end.at===position&&end.target===targetId&&end.cost===0&&
      end.afterIdentity===true,path,'须由玩家在原地点向本人手动送还');
    pointers.set(actionId,{at:path+'/at',target:path+'/target',cost:path+'/cost',returnRule:'/fieldNegotiation/returnRule'});
    if(full) {
      check(delivery.returnAction===actionId&&end.negotiation==='return'&&
        investigation.investigationBeats[actionId]?.[0]?.[0]===targetId,path,'须绑定原送还动作及本人短拍');
      rule.delivery.returnRule={actionId,targetId,position,cost:end.cost};
      pointers.get(actionId).worldRule='/world/allocation/delivery/returnRule';
    }
  }
  return {rule,pointers,omittedOffer};
}
