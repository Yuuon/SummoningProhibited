import {sameJSON} from './v03-engine.mjs';

export function createAccountability(rule,{assert,only,key,facts,entities,origins,subject,offers,binding,disclosure,obligations,materialChecks,comparisonRevision}) {
  if(rule===undefined) return null;
  const issuer=rule?.mode==='issuer-after-release';
  assert(only(rule,['id','mode','inputs','responsibleSource','step','excludes','offer',
    ...(issuer?['comparison','release']:[])])&&key(rule.id)&&
    binding?.contract==='system-exploration'&&binding.readerVersion==='unified-26');
  const {id,mode,inputs,responsibleSource,step,excludes}=rule;
  const {contract,caseId,configId,packVersion,packSha256,readerVersion,bundleSha256}=binding;
  const instance=JSON.stringify([contract,caseId,configId,packVersion,packSha256,readerVersion,bundleSha256,id]);
  const valid=(x,personal=false)=>only(x,['actionId','sourceAction','target','at','fact'])&&key(x.sourceAction)&&
    (x.target===subject)===personal&&entities.get(x.target)?.at===x.at&&facts.get(x.fact)?.kind==='fact'&&
    !facts.get(x.fact).identifies&&!facts.get(x.fact).derivedFrom&&facts.get(x.fact).source===x.target;
  const offer=offers.get(rule.offer);
  assert(offers.size===1&&offer&&sameJSON(offer.excludes,excludes)&&excludes.length&&valid(step)&&
    Array.isArray(inputs)&&inputs.length===2&&inputs.every(x=>{
      const origin=origins.get(x.actionId);
      return valid(x)&&origin?.kind==='read'&&origin.target===x.target&&origin.at===x.at&&
        sameJSON(origin.facts,[x.fact])&&!origin.requires.length&&!origin.requiresIdentity&&
        !origin.requiresOpened&&sameJSON(origin.hideWith,excludes);
    }));
  const [original,other]=inputs;
  assert(responsibleSource===original.target&&original.target!==other.target&&
    new Set([...inputs,step].map(x=>x.sourceAction)).size===3);
  const originActions=new Set(inputs.map(x=>x.actionId));
  function evidence(s,revision) {
    const records=inputs.map(input=>{
      const n=1+s.history.findIndex(({id,args,event})=>id===input.actionId&&args.targetId===input.target&&
        event.type==='researched'&&event.target===input.target&&event.at===input.at&&
        event.variant===input.fact&&sameJSON(event.facts,[input.fact]));
      return {...input,revision:n};
    });
    return records.every(x=>x.revision>0&&x.revision<revision&&s.evidence.includes(x.fact))?records:null;
  }
  const record=(readings,revision)=>({instance,id,mode,...step,responsibleSource,inputs:readings,revision});

  if(issuer) {
    const {comparison,release}=rule, obligation=obligations?.byRelation.get(id);
    const materials=inputs.map(x=>x.fact), check=materialChecks.get(comparison?.fact);
    assert(!disclosure&&obligations?.byRelation.size===1&&obligation?.scope==='agreement'&&
      !obligation.contractSettlement&&obligation.cost===1&&!obligation.requiresIdentity&&!obligation.requiresOpened&&
      valid(release)&&release.actionId===['releaseObligation',responsibleSource,id].join(':')&&
      release.fact===obligation.resultFact&&release.target===obligation.target&&release.at===obligation.at&&
      valid(comparison,true)&&comparison.actionId===['compare',subject,comparison.fact].join(':')&&
      materialChecks.size===1&&check?.target===subject&&check.at===comparison.at&&check.requiresOpened&&
      !check.requires.length&&sameJSON(check.materials,materials)&&sameJSON(obligation.requires,[comparison.fact])&&
      [check,obligation].every(x=>sameJSON(x.excludes,excludes))&&step.target===responsibleSource&&
      step.actionId===['holdIssuer',step.target,id].join(':')&&release.target===step.target&&
      [original,comparison,release].every(x=>x.at===step.at)&&offer.obligation===id&&
      sameJSON(offer.requires,[step.fact])&&new Set([...inputs,comparison,release,step].map(x=>x.sourceAction)).size===5);

    function verified(s) {
      const revision=comparisonRevision(s,comparison.fact);
      const entry=s.history[revision-1], readings=evidence(s,revision);
      if(!revision||!readings||entry.id!==comparison.actionId||
        !sameJSON(entry.event.facts,[comparison.fact])) return null;
      return {readings,comparisonRevision:revision};
    }
    function audit(s,revision) {
      const prior=verified(s), releaseRevision=obligations.releaseRevision(s,obligation);
      if(!prior||releaseRevision<=prior.comparisonRevision||releaseRevision>=revision) return null;
      return {...record(prior.readings,revision),comparison,comparisonRevision:prior.comparisonRevision,
        release,releaseRevision,accountableParty:'issuer',signatureRevision:prior.readings[0].revision,
        deliveryRevision:prior.readings[1].revision};
    }
    const args={targetId:step.target,relationId:id};
    const eventFor=receipt=>({type:'issuer-held-accountable',target:step.target,at:step.at,
      variant:id,accountability:receipt,facts:[step.fact]});
    function current(s) {
      const receipt=s.accountability;
      if(!receipt||!s.evidence.includes(step.fact)||excludes.some(x=>s.evidence.includes(x))) return null;
      const entry=s.history[receipt.revision-1];
      if(entry?.id!==step.actionId||!sameJSON(entry.args,args)||!sameJSON(entry.event,eventFor(receipt))||
        !sameJSON(receipt,audit(s,receipt.revision))) return null;
      return {accountabilityRevision:receipt.revision,releaseRevision:receipt.releaseRevision,
        comparisonRevision:receipt.comparisonRevision};
    }
    function candidates(s,target,add) {
      if(target!==step.target||s.position!==step.at||excludes.some(x=>s.evidence.includes(x))) return;
      add('holdIssuer',target,{variant:id,parameters:args,cost:1,completed:!!current(s),
        blocked:!s.evidence.includes(step.fact)&&audit(s,s.revision+1)?null:'尚缺本次核对与解除记录。'});
    }
    function apply(s,next,event,learn) {
      next.accountability=audit(s,next.revision);
      Object.assign(event,eventFor(next.accountability));
      return learn([step.fact]);
    }
    function authorized(s,receipt,event) {
      const basis=current(s);
      return !!basis&&receipt.revision>basis.accountabilityRevision&&
        Object.entries(basis).every(([name,n])=>receipt[name]===n&&event?.[name]===n);
    }
    return {originActions,issuer:{current,authorized,apply,candidates,verified,
      canCompare:s=>!!evidence(s,s.revision+1),resultFact:step.fact}};
  }
  const {publish,followup}=disclosure??{};
  assert(mode==='endorsed-revocation'&&disclosure?.method==='materials'&&id===disclosure.recordId&&
    step.target===other.target&&step.at===other.at&&step.actionId===['publishDisclosure',step.target,id].join(':')&&
    publish.target===step.target&&publish.at===step.at&&publish.sourceAction===step.sourceAction&&
    publish.resultFact===step.fact&&sameJSON(publish.inputs,inputs.map(({fact,target,actionId})=>({fact,source:target,actionId})))&&
    followup.target===subject&&followup.requiresIdentity&&followup.requiresOpened&&followup.at===step.at&&
    sameJSON(followup.inputs,[{fact:step.fact,source:step.target,actionId:step.actionId}])&&
    [publish,followup].every(x=>sameJSON(x.excludes,excludes))&&sameJSON(offer.requires,[followup.resultFact]));
  function revoke(s,revision,disclosed) {
    const readings=evidence(s,revision);
    if(!readings||!readings.every((x,i)=>x.revision===disclosed[i].revision)) return null;
    return {...record(readings,revision),disclosureRevision:revision,endorsementRevision:readings[1].revision,
      commandAuthority:'revoked',summoningOrder:'invalidated'};
  }
  return {originActions,revoke};
}
