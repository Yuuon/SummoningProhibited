// A signature has an acting speaker and a distinct document hotspot.
// The pledge and its redemption, in contrast, must refer to the same original site.
export function compilePledgedProperty(source,spec,{actionVerbs,facts,subject,id,check,completion}) {
  const {returnRule,opening,dispute}=source.fieldNegotiation;
  const {investigationBeats,investigationSpeakers}=source.investigation;
  const same=(a,b)=>Array.isArray(a)&&a.length===b.length&&a.every((v,i)=>v===b[i]);
  const pointers={};
  function step(name,verb,category,requires,excludes,opened=false) {
    const index=source.actions.findIndex(a=>a.id===name), a=source.actions[index], path='/actions/'+index;
    check(a&&actionVerbs.get(name)===verb&&a.category===category&&a.cost===1&&
      same(a.requires??[],requires)&&same(a.visibleWhen?.excludes,excludes)&&
      a.afterIdentity===(opened?true:undefined)&&a.visibleWhen.completedAction===(opened?opening.id:undefined)&&
      !a.visibleIf&&!a.visibleWhen.actorPresent,path,'原物手续的来源、成本或条件不符');
    const {at,target,grant:fact}=a;
    const spot=source.hotspots[at]?.find(h=>h.id===target), evidence=facts.get(fact), beat=investigationBeats[name];
    const speaker=verb==='ask'?target:'me';
    check(spot&&spot.actions.includes(name)&&(opened?target===subject&&at===returnRule.position:
      target!==subject&&spot.kind==='ledger'&&!spot.dialogue)&&evidence?.source===target&&
      evidence.kind===(verb==='raise'?'claim':'fact')&&!evidence.derivedFrom&&!source.identityRule.proof.includes(fact)&&
      source.actions.filter(other=>other.grant===fact).length===1&&beat?.length===1&&beat[0][0]===speaker&&
      beat[0][1]===evidence.text,path+'/grant','原热点、短拍与唯一结果来源不符');
    const evidencePath='/evidence/'+source.evidence.indexOf(evidence);
    pointers[name]={cost:path+'/cost',at:path+'/at',target:path+'/target',result:path+'/grant',
      hotspot:'/hotspots/'+at+'/'+source.hotspots[at].indexOf(spot),beat:'/investigation/investigationBeats/'+name+'/0',
      evidence:evidencePath,source:evidencePath+'/source',excludes:path+'/visibleWhen/excludes',
      ...(requires.length?{requires:path+'/requires'}:{}),
      ...(opened?{identity:path+'/afterIdentity',opening:path+'/visibleWhen/completedAction'}:{})};
    return {sourceAction:name,at:id(at),target:id(target),fact:id(fact)};
  }

  check(same(Object.keys(spec).sort(),['origin','promise','redemption','refusal','restoration','signature'])&&
    same([...actionVerbs.values()].sort(),['verify','negotiate','read','read','read','ask','sign',
      'redeemPledge','restoreProperty','raise','offer','return'].sort())&&dispute?.id,
    '/actions','原物切片仅支持原两项身份材料、两项实查及各自办理动作');
  const claim=source.actions.find(a=>a.id===spec.refusal)?.grant;
  const origin=step(spec.origin,'read','inspect',[],[claim]);
  const promise=step(spec.promise,'ask','talk',[],[claim]);
  const sign=step(spec.signature,'sign','inspect',[promise.fact],[claim]);
  const redeem=step(spec.redemption,'redeemPledge','inspect',[origin.fact],[claim]);
  const restore=step(spec.restoration,'restoreProperty','talk',[redeem.fact],[claim],true);
  const refusal=step(spec.refusal,'raise','talk',[],[restore.fact,sign.fact,claim],true);
  const actor=investigationSpeakers[promise.target], signer='/investigation/investigationSpeakers/'+promise.target;
  check(actor?.role==='field'&&actor.mode==='speech'&&actor.anchorId===promise.target&&
    source.hotspots[promise.at].some(h=>h.id===actor.anchorId&&h.label===actor.label)&&
    promise.target!==sign.target&&sign.at===promise.at&&sign.at===restore.at&&
    redeem.at===origin.at&&redeem.target===origin.target&&redeem.at!==restore.at,
    signer,'签署人须来自同地原发言者，办理处须为另一原热点，赎回须在原抵押处');
  const ids=source.identityRule.proof.map(f=>source.actions.find(a=>a.grant===f));
  check(ids.length===2&&ids.every(a=>a&&actionVerbs.get(a.id)==='read'&&!a.visibleWhen&&!a.visibleIf&&
    a.afterIdentity===undefined&&a.target===facts.get(a.grant).source&&
    same(a.requires??[],a.target===promise.target?[origin.fact]:[]))&&
    ids.some(a=>a.target===promise.target&&a.at===promise.at),'/identityRule','须保留原独立身份材料及抵押证词前置');

  const relation=id(dispute.id);
  Object.assign(pointers[spec.signature],{signer:signer+'/anchorId',speaker:pointers[spec.promise].beat+'/0',
    actionTarget:pointers[spec.signature].target,condition:pointers[spec.promise].result,worldRule:'/world/undertaking'});
  Object.assign(pointers[spec.redemption],{origin:pointers[spec.origin].evidence,
    relation:'/fieldNegotiation/dispute/id',worldRule:'/world/carriedReturn/redemption'});
  Object.assign(pointers[spec.restoration],{redemption:pointers[spec.redemption].result,worldRule:'/world/carriedReturn/restoration'});
  const carriedReturn={mode:'pledged',relation,origin,redemption:redeem,restoration:restore,refusal:refusal.fact};
  if(completion!==undefined) {
    const agreement=completion?.agreement, departure=completion?.departure;
    const offer=source.actions.find(a=>a.id===agreement), send=source.actions.find(a=>a.id===departure);
    const base='/fieldNegotiation/agreements/'+agreement;
    const terms=source.fieldNegotiation.agreements[agreement], beat=investigationBeats[agreement];
    check(completion&&same(Object.keys(completion).sort(),['agreement','departure'])&&
      actionVerbs.get(agreement)==='offer'&&actionVerbs.get(departure)==='return'&&
      departure===returnRule.actionId&&[offer,send].every(a=>a.at===returnRule.position&&
        a.target===subject&&a.afterIdentity===true)&&terms?.tier==='optimal'&&
      beat?.length===1&&beat[0][0]==='me'&&beat[0][1]===terms.receipt.summary&&
      terms.receipt.steps.at(-1)===terms.receipt.summary&&terms.outcome.quote===terms.receipt.summary,
      base,'须由原本人协议同次结清及同意，另行当场送还');
    for(const a of [offer,send]) {
      const path='/actions/'+source.actions.indexOf(a);
      pointers[a.id]={at:path+'/at',target:path+'/target',identity:path+'/afterIdentity',cost:path+'/cost',
        agreement:base,signature:pointers[spec.signature].result,restoration:pointers[spec.restoration].result,
        worldRule:'/world/carriedReturn/completion',...(a===offer?{settlement:base+'/receipt/summary',
          requires:path+'/requires',excludes:path+'/visibleWhen/excludes'}:{returnRule:'/fieldNegotiation/returnRule'})};
    }
    carriedReturn.completion={offer:id(agreement),departure:id(departure)};
  }
  return {pointers,carriedReturn,
    undertaking:{id:relation,signer:promise.target,actionTarget:sign.target,sourceAction:sign.sourceAction,
      at:sign.at,promise,requires:[promise.fact],excludes:[claim],receiptFact:sign.fact,cost:1}};
}
