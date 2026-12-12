import {witnessedOperations} from '../../dist/world-public-disclosure.mjs';

// The source grants permission and a witness contract independently.
// Only the publication consumes both, and only its original witness may file it.
export function compileWitnessedStatement(source,{actionVerbs,facts,subject,id,check}) {
  const {returnRule,opening,dispute}=source.fieldNegotiation;
  const at=returnRule.position;
  const byVerb=verb=>source.actions.filter(a=>actionVerbs.get(a.id)===verb);
  const same=(list,expected)=>Array.isArray(list)&&list.length===expected.length&&list.every((v,i)=>v===expected[i]);
  const path=a=>'/actions/'+source.actions.indexOf(a);
  function unique(verb) {
    const matches=byVerb(verb);
    check(matches.length===1,'/actions','缺唯一原办理动作 '+verb);
    return matches[0];
  }
  const refusals=byVerb('raise'), claims=refusals.map(a=>a.grant);
  const offer=unique('offer');
  check(typeof dispute?.id==='string'&&claims.length&&new Set(claims).size===claims.length,
    '/fieldNegotiation','缺原约定或互斥拒绝');
  const recordId=id(dispute.id), rule={recordId,method:'witnessed-statement'};
  const steps=new Map(), pointers=new Map();
  const actions=Object.fromEntries(Object.entries(witnessedOperations).map(([stage,{verb}])=>[stage,unique(verb)]));
  const {permit,contract,publish,followup:archive}=actions;
  check(new Set([permit.target,contract.target,subject]).size===3&&contract.target===archive.target,
    path(archive)+'/target','准许、签契、本人须分开，留档须由原见证方办理');
  const dependencies={permit:[],contract:[],publish:[permit,contract],followup:[publish]};
  for(const [stage,a] of Object.entries(actions)) {
    const {verb,event}=witnessedOperations[stage], p=path(a);
    const index=source.hotspots[at].findIndex(point=>point.id===a.target), point=source.hotspots[at][index];
    const fact=facts.get(a.grant), result='/evidence/'+source.evidence.indexOf(fact);
    const beats=source.investigation.investigationBeats[a.id], speaking=a===publish;
    check(a.at===at&&point?.actions.includes(a.id)&&a.cost===1&&same(a.visibleWhen?.excludes,claims)&&
      (speaking?a.target===subject&&a.category==='talk'&&a.afterIdentity===true&&a.visibleWhen.completedAction===opening.id:
        point.kind==='ledger'&&a.category==='inspect'&&a.afterIdentity===undefined&&a.visibleWhen.completedAction===undefined),
      p,'须分别对应同地原办理热点、已认明开谈的本人、原拒绝排除和成本');
    check(fact?.kind==='fact'&&!fact.derivedFrom&&!source.identityRule.proof.includes(a.grant)&&
      fact.source===a.target&&fact.sourceLabel===point.label&&source.actions.filter(b=>b.grant===a.grant).length===1&&
      beats?.length===1&&beats[0][0]==='me'&&beats[0][1]===fact.text,
      p+'/grant','须绑定原结果、唯一原授予者和原短拍');
    const prior=dependencies[stage];
    check(same(a.requires??[],prior.map(b=>b.grant)),p+'/requires','须保留两份独立凭据、发表、留档各自的原前置');
    const inputs=prior.map(b=>({actionId:steps.get(b.id).actionId,fact:id(b.grant),source:b.target}));
    rule[stage]={sourceAction:id(a.id),at:id(at),target:id(a.target),category:a.category,cost:a.cost,
      excludes:claims.map(id),resultFact:id(a.grant),resultSource:fact.source,inputs,
      ...(speaking?{requiresIdentity:true,requiresOpened:true}:{})};
    const actionId=[verb,id(a.target),recordId].join(':');
    steps.set(a.id,{actionId,event});
    pointers.set(a.id,{recordId:'/fieldNegotiation/dispute/id',sourceAction:p+'/id',at:p+'/at',target:p+'/target',
      hotspot:'/hotspots/'+at+'/'+index,cost:p+'/cost',category:p+'/category',result:p+'/grant',resultSource:result+'/source',
      resultBeat:'/investigation/investigationBeats/'+a.id+'/0',excludes:p+'/visibleWhen/excludes',
      ...(speaking?{opening:p+'/visibleWhen/completedAction',identity:p+'/afterIdentity'}:{}),
      ...(a===archive?{witnessContract:path(contract)}:{}),
      inputs:prior.map((b,i)=>({actionId:inputs[i].actionId,requires:p+'/requires/'+i,grant:path(b)+'/grant',
        source:'/evidence/'+source.evidence.indexOf(facts.get(b.grant))+'/source'})),worldRule:'/world/publicDisclosure/'+stage});
  }
  for(const a of [...refusals,offer]) {
    const rejected=a!==offer, p=path(a);
    check(a.target===subject&&a.at===at&&a.afterIdentity===true&&a.category==='talk'&&
      (rejected?a.visibleWhen?.completedAction===opening.id&&facts.get(a.grant)?.source===subject:!a.visibleIf)&&
      same(a.visibleWhen?.excludes,rejected?[archive.grant,...claims]:claims)&&
      same(a.requires??[],rejected?[]:[archive.grant]),p,'原拒绝须保留至留档前，同意仅凭留档');
    pointers.set(a.id,{identity:p+'/afterIdentity',excludes:p+'/visibleWhen/excludes',
      ...(rejected?{opening:p+'/visibleWhen/completedAction'}:{requires:p+'/requires',agreement:'/fieldNegotiation/agreements/'+a.id})});
  }
  return {rule,steps,pointers};
}
