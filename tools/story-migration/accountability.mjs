import {sameJSON} from '../../dist/v03-engine.mjs';

// Build every role from the pinned grant and its evidence, never from a display label.
export function compileAccountability(spec,{source,sourceActions,actionVerbs,mappedActions,facts,offers,subject,publicDisclosure,obligation,materialChecks,check}) {
  if(!spec) return {};
  const {mode,action,inputs:names}=spec;
  const id=source.fieldNegotiation.dispute.id, [offer]=offers;
  check(['endorsed-revocation','issuer-after-release'].includes(mode)&&names?.length===2&&offers.length===1&&offer.excludes.length>0,
    '/fieldNegotiation','问责方式、原材料或本人协议缺失');
  const pointers={id:'/fieldNegotiation/dispute/id',offer:'/fieldNegotiation/agreements/'+offer.id};
  function original(name,verb,slot,requires) {
    const a=sourceActions.get(name);
    const [actionId,entry]=Object.entries(mappedActions).find(([,p])=>p.id===name)??[];
    const path=entry?.path??'/actions', evidence=facts.get(a?.grant);
    check(a&&actionVerbs.get(name)===verb&&entry.beats&&a.cost===1&&
      sameJSON(a.requires??[],requires)&&sameJSON(a.visibleWhen?.excludes,offer.excludes)&&
      evidence?.kind==='fact'&&evidence.source===a.target&&!evidence.derivedFrom&&
      source.actions.filter(x=>x.grant===a.grant).length===1&&
      (a.target===subject?a.afterIdentity===true&&a.visibleWhen.completedAction:
        a.category==='inspect'&&!a.afterIdentity&&!a.visibleWhen.completedAction),path,'问责行动、原始依据或排除不符');
    const base='/evidence/'+source.evidence.indexOf(evidence);
    pointers[slot]={action:path,at:path+'/at',target:path+'/target',result:path+'/grant',
      source:base+'/source',effect:base+'/text',beats:entry.beats,cost:path+'/cost',
      excludes:path+'/visibleWhen/excludes',...(requires.length?{requires:path+'/requires'}:{})};
    return {sourceAction:name,actionId,at:a.at,target:a.target,fact:a.grant};
  }
  const inputs=names.map((name,i)=>original(name,'read','input'+i,[]));
  const [responsible,other]=inputs;
  check(responsible.target!==other.target&&inputs.every(x=>x.target!==subject),
    '/actions','问责须有两项原独立实查');
  const materials=inputs.map(x=>x.fact);
  pointers.responsibleSource=pointers.input0.source;
  const common={id,mode,inputs,responsibleSource:responsible.target,excludes:offer.excludes,offer:offer.id};
  if(mode==='issuer-after-release') {
    const comparison=original(spec.comparison,'present','comparison',materials);
    const release=original(spec.release,'releaseObligation','release',[comparison.fact]);
    const step=original(action,'holdIssuer','action',[release.fact]);
    check(!publicDisclosure&&obligation?.scope==='agreement'&&obligation.relationId===id&&!obligation.contractSettlement&&
      materialChecks.length===1&&materialChecks[0].resultFact===comparison.fact&&sameJSON(materialChecks[0].materials,materials)&&
      comparison.target===subject&&[comparison,step,release].every(x=>x.at===responsible.at)&&
      step.target===responsible.target&&release.target===step.target&&offer.obligation===id&&
      sameJSON(offer.requires,[step.fact]),pointers.action.action,'问责须沿原签署来源追溯本人核对与本次解除');
    return {rule:{...common,comparison,release,step},pointers};
  }
  const step=original(action,'publishDisclosure','action',materials);
  const follow=original(spec.followup,'followPublicDisclosure','followup',[step.fact]);
  check(publicDisclosure?.method==='materials'&&publicDisclosure.recordId===id&&
    publicDisclosure.publish.sourceAction===action&&publicDisclosure.followup.sourceAction===spec.followup&&
    step.target===other.target&&step.at===other.at&&follow.target===subject&&follow.at===step.at&&
    sameJSON(offer.requires,[follow.fact]),pointers.action.action,'须由原附署方公示撤权，并给本人递交回执');
  return {rule:{...common,step},pointers};
}
