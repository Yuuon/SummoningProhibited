import {sameJSON} from './v03-engine.mjs';

// The handoff and arrangement readers share the same release action. Each
// reader determines its prerequisites and whether a signed record is needed.
export function releaseCandidate(s,rule,add,ready,category='inspect') {
  const {relationId,target,cost}=rule;
  add('releaseObligation',target,{variant:relationId,cost,parameters:{relationId},category,
    completed:s.obligations[relationId]==='released',blocked:ready?null:'尚缺现场解除所需的材料或依据。'});
}

function releaseEvent({relationId,scope,at,requires},revision,release) {
  return {type:'obligation-released',relationId,scope,at,...(release?{release}:{}),materials:[...requires],revision};
}

export function releaseObligation(next,event,rule,release) {
  next.obligations={[rule.relationId]:'released'};
  Object.assign(event,releaseEvent(rule,next.revision,release));
  if(release) next.arrangementState={...next.arrangementState,release};
  return rule.resultFact;
}

// Single on-site relation from 349f641. A release can itself supply a
// comparison input. A contract instead records which outcome was performed.
export function createWorldObligations(rules,{assert,only,key,positive,records,entities,facts,subject,openedBySubject,
  fieldOrigins,materialChecks,comparisonRevision,refusals,at}) {
  assert(Array.isArray(rules)&&rules.length===1);
  const [rule]=rules;
  const {arrangement,contractSettlement:settlement,initialBinding}=rule;
  const extra=settlement?['contractSettlement']:initialBinding?['initialBinding','verifiedBy']:['arrangement'];
  assert(only(rule,['relationId','scope','at','target','requires','excludes','requiresOpened','requiresIdentity',
    'resultFact','cost',...extra])&&
    key(rule.relationId)&&entities.get(rule.target)?.at===rule.at&&records(rule.requires)&&records(rule.excludes)&&
    facts.get(rule.resultFact)?.kind==='fact'&&facts.get(rule.resultFact).source===rule.target&&
    !facts.get(rule.resultFact).identifies&&!facts.get(rule.resultFact).derivedFrom);
  if(settlement) {
    assert(rule.scope==='agreement'&&rule.target===subject&&rule.at===at&&positive(rule.cost)&&
      rule.requiresIdentity===true&&rule.requiresOpened===true&&materialChecks===undefined);
  } else {
    assert(rule.target!==subject&&entities.get(rule.target).kind==='object'&&rule.cost===1&&
      rule.requiresIdentity===false&&rule.requiresOpened===false);
    if(initialBinding) assert(initialBinding===true&&rule.scope==='mistaken-association'&&!rule.requires.length);
    else if(arrangement) assert(rule.scope==='arrangement'&&!rule.requires.length);
    else assert(rule.scope==='agreement'&&arrangement===undefined&&rule.requires.length===1);
  }
  const byRelation=new Map([[rule.relationId,rule]]), results=[rule.resultFact], originActions=new Set();
  // A signed release and an independent check, or a credential issued by the releasing desk.
  // Neither step grants consent.
  if(arrangement) {
    const {sourceAction,signedByHotspot,evidence,confirmation,offer}=arrangement;
    const check=materialChecks?.[0], refusal=refusals?.[0];
    assert(only(arrangement,['sourceAction','signedByHotspot','evidence','confirmation','offer'])&&key(offer)&&
      only(evidence,['sourceAction','actionId','at','target','fact','mode','cost'])&&
      only(confirmation,['sourceAction','at','target','resultFact','effect'])&&
      [sourceAction,evidence.sourceAction,confirmation.sourceAction].every(key)&&
      new Set([sourceAction,evidence.sourceAction,confirmation.sourceAction]).size===3);
    const issued=evidence.mode==='issued-after-release', fact=facts.get(evidence.fact);
    const materials=issued?[evidence.fact]:[rule.resultFact,evidence.fact];
    assert(materialChecks?.length===1&&check.target===subject&&check.requiresOpened&&!check.requires.length&&
      check.at===rule.at&&check.cost===1&&sameJSON(check.materials,materials)&&sameJSON(check.excludes,rule.excludes)&&
      confirmation.target===subject&&confirmation.at===check.at&&confirmation.resultFact===check.resultFact&&
      refusals?.length===1&&refusal.target===subject&&refusal.at===check.at&&refusal.requiresOpened&&refusal.afterIdentity&&
      !refusal.requires.length&&sameJSON(rule.excludes,[refusal.claim])&&sameJSON(refusal.excludes,[check.resultFact,refusal.claim]));
    assert(fact?.kind==='fact'&&!fact.derivedFrom&&!fact.identifies&&fact.source===evidence.target&&
      evidence.cost===1&&evidence.target!==subject&&entities.get(evidence.target)?.at===evidence.at&&
      new Set([check.resultFact,rule.resultFact,evidence.fact]).size===3);
    if(issued) {
      assert(evidence.target===rule.target&&evidence.at===rule.at&&signedByHotspot===undefined&&
        confirmation.effect==='anonymous-exit'&&evidence.actionId===['issueCredential',rule.target,rule.relationId].join(':'));
      results.push(evidence.fact);
    } else {
      const origin=fieldOrigins?.get(evidence.actionId);
      assert(evidence.mode==='independent'&&signedByHotspot===rule.target&&confirmation.effect==='personal-timing'&&
        evidence.target!==rule.target&&origin?.kind==='read'&&origin.target===evidence.target&&origin.at===evidence.at&&
        sameJSON(origin.facts,[evidence.fact])&&!origin.requires.length&&!origin.requiresOpened&&!origin.requiresIdentity&&
        sameJSON(origin.hideWith,rule.excludes));
      originActions.add(evidence.actionId);
    }
  }

  let independent;
  if(initialBinding) {
    const check=materialChecks?.[0];
    assert(materialChecks?.length===1&&check.resultFact===rule.verifiedBy&&check.target===subject&&
      check.requiresOpened&&check.materials.length===2&&check.materials[0]===rule.resultFact&&
      !check.requires.length&&sameJSON(check.excludes,rule.excludes));
    const fact=check.materials[1],sources=[...fieldOrigins].filter(([,origin])=>origin.facts.includes(fact));
    assert(sources.length===1);
    const [[actionId,origin]]=sources;
    assert(origin.kind==='read'&&origin.target!==rule.target&&origin.target!==subject&&
      entities.get(origin.target)?.at===origin.at&&facts.get(fact).source===origin.target&&!results.includes(fact));
    originActions.add(actionId);
    independent={actionId,fact,at:origin.at,target:origin.target};
  }
  if(settlement) {
    assert(only(settlement,['sourceAction','releaseAction','contract','benefit','shortfall','excludes','resultFact','cost'])&&
      key(settlement.sourceAction)&&key(settlement.releaseAction)&&settlement.sourceAction!==settlement.releaseAction&&
      positive(settlement.cost)&&sameJSON(settlement.excludes,rule.excludes)&&settlement.resultFact!==rule.resultFact&&
      facts.get(settlement.resultFact)?.kind==='fact'&&facts.get(settlement.resultFact).source===subject&&
      !facts.get(settlement.resultFact).identifies);
    results.push(settlement.resultFact);
    const declared=[settlement.contract,settlement.benefit,settlement.shortfall];
    assert(declared.every(origin=>only(origin,['actionId','fact','target','at']))&&
      new Set(declared.map(origin=>origin.fact)).size===3&&new Set(declared.map(origin=>origin.actionId)).size===3);
    const [contract,benefit,shortfall]=declared.map(origin=>{
      const action=fieldOrigins.get(origin.actionId),fact=facts.get(origin.fact);
      assert(action?.kind==='read'&&action.target===origin.target&&action.at===origin.at&&sameJSON(action.facts,[origin.fact])&&
        !action.requiresOpened&&!action.requiresIdentity&&fact?.kind==='fact'&&fact.source===origin.target&&
        !fact.derivedFrom&&!results.includes(origin.fact));
      originActions.add(origin.actionId);
      return action;
    });
    assert(!contract.requires.length&&[benefit,shortfall].every(o=>sameJSON(o.requires,[settlement.contract.fact]))&&
      benefit.hideWith.includes(settlement.shortfall.fact)&&shortfall.hideWith.includes(settlement.benefit.fact)&&
      sameJSON(rule.requires,[settlement.shortfall.fact]));
  }
  const argsFor=rule=>({targetId:rule.target,relationId:rule.relationId});
  const releaseId=rule=>['releaseObligation',rule.target,rule.relationId].join(':');
  const allowed=s=>!rule.excludes.some(id=>s.evidence.includes(id))&&
    (!rule.requiresIdentity||s.verified===subject)&&(!rule.requiresOpened||openedBySubject(s));
  function candidates(s,target,add,verified) {
    if(rule.at!==s.position||rule.target!==target||!allowed(s)) return;
    if(arrangement?.evidence.mode==='issued-after-release') {
      const releaseRevision=actualRelease(s,rule);
      add('issueCredential',target,{variant:rule.relationId,parameters:{...argsFor(rule),releaseRevision},
        cost:arrangement.evidence.cost,completed:!!s.arrangementState.credential,
        blocked:releaseRevision?null:'尚缺本次撤销记录。'});
    }
    const status=s.obligations[rule.relationId];
    const ready=status==='active'&&!s.evidence.includes(rule.resultFact)&&
      (settlement?contractBasis(s,'released'):initialBinding||arrangement||verified(s));
    releaseCandidate(s,rule,add,ready,settlement?'talk':'inspect');
    if(settlement) add('settleObligation',target,{variant:rule.relationId,parameters:argsFor(rule),
      cost:settlement.cost,completed:status==='settled',
      blocked:status==='active'&&!s.evidence.includes(settlement.resultFact)&&contractBasis(s,'settled')?
        null:'尚缺核验合同及可兑现部分的记录。'});
  }

  function investigatedAt(s,origin) {
    const source=fieldOrigins.get(origin.actionId);
    return 1+s.history.findIndex(({id,args,event})=>id===origin.actionId&&args.targetId===origin.target&&
      event.type==='researched'&&event.variant===source.variant&&event.target===origin.target&&event.at===origin.at&&
      event.facts?.includes(origin.fact));
  }
  function contractBasis(s,mode) {
    const {contract,benefit,shortfall}=settlement,verification=mode==='settled'?benefit:shortfall;
    const contractRevision=investigatedAt(s,contract),verificationRevision=investigatedAt(s,verification);
    return contractRevision>0&&verificationRevision>contractRevision&&
      s.evidence.includes(contract.fact)&&s.evidence.includes(verification.fact)?{contractRevision,verificationRevision}:null;
  }
  function contractEvent(mode,revision,inputs) {
    const {relationId,target,at,scope}=rule,received=mode==='settled';
    const resultFact=received?settlement.resultFact:rule.resultFact;
    const contractReceipt={relationId,target,at,mode,received,revision,
      sourceAction:received?settlement.sourceAction:settlement.releaseAction,resultFact,...inputs};
    const event=received?{type:'obligation-settled',relationId,scope,at,materials:[settlement.benefit.fact],revision}:
      releaseEvent(rule,revision);
    return {...event,contractReceipt};
  }
  function arrangementRelease(rule,revision) {
    const {relationId,target,at,resultFact}=rule, {sourceAction,signedByHotspot}=arrangement;
    return {relationId,target,at,resultFact,sourceAction,revision,
      ...(signedByHotspot?{method:'signed-waiver',signedByHotspot}:{method:'cancellation'})};
  }
  function actualRelease(s,rule) {
    const revision=releaseRevision(s,rule);
    return revision&&sameJSON(s.arrangementState?.release,arrangementRelease(rule,revision))?revision:0;
  }
  function credentialFor(rule,releaseRevision,revision) {
    const {sourceAction,target,at,fact}=arrangement.evidence;
    return {relationId:rule.relationId,sourceAction,target,at,resultFact:fact,releaseRevision,revision};
  }
  function apply(s,next,event,verb) {
    if(settlement) {
      const mode=verb==='settleObligation'?'settled':'released';
      Object.assign(event,contractEvent(mode,next.revision,contractBasis(s,mode)));
      next.obligations={[rule.relationId]:mode};
      next.contractReceipts={[rule.relationId]:event.contractReceipt};
      return event.contractReceipt.resultFact;
    }
    if(verb==='issueCredential') {
      const credential=credentialFor(rule,actualRelease(s,rule),next.revision);
      next.arrangementState={...s.arrangementState,credential};
      Object.assign(event,{type:'credential-issued',credential});
      return credential.resultFact;
    }
    return releaseObligation(next,event,rule,arrangement&&arrangementRelease(rule,next.revision));
  }

  function releaseRevision(s,rule) {
    if(s.obligations[rule.relationId]!=='released'||!s.evidence.includes(rule.resultFact)) return 0;
    return s.history.findIndex(({id,args,event},i)=>id===releaseId(rule)&&sameJSON(args,argsFor(rule))&&
      sameJSON(event,{...releaseEvent(rule,i+1,arrangement&&arrangementRelease(rule,i+1)),
        target:rule.target,facts:[rule.resultFact]}))+1;
  }

  function arrangementBasis(s) {
    const {evidence,confirmation}=arrangement;
    if(s.position!==confirmation.at||s.verified!==subject||!openedBySubject(s)||!allowed(s)||
      !s.evidence.includes(evidence.fact)) return null;
    const releaseRevision=actualRelease(s,rule);
    if(!releaseRevision) return null;
    let evidenceRevision;
    if(evidence.mode==='independent') {
      evidenceRevision=investigatedAt(s,evidence);
      if(!evidenceRevision) return null;
    } else {
      evidenceRevision=s.arrangementState.credential?.revision;
      const entry=s.history[evidenceRevision-1], credential=credentialFor(rule,releaseRevision,evidenceRevision);
      if(!(evidenceRevision>releaseRevision)||entry?.id!==evidence.actionId||
        !sameJSON(entry.args,{...argsFor(rule),releaseRevision})||!sameJSON(s.arrangementState.credential,credential)||
        !sameJSON(entry.event,{type:'credential-issued',target:evidence.target,credential,facts:[evidence.fact]})) return null;
    }
    return {relationId:rule.relationId,releaseRevision,evidenceRevision};
  }
  function confirmationFor(inputs,revision) {
    return {...arrangement.confirmation,...inputs,revision};
  }

  // The release event is the receipt. The second source is a separate
  // field reading, which may occur before or after opening the negotiation.
  function associationBasis(s) {
    if(s.position!==at||s.verified!==subject||!openedBySubject(s)||!allowed(s)||
      !s.evidence.includes(independent.fact)) return null;
    const obligationRevision=releaseRevision(s,rule),materialRevision=investigatedAt(s,independent);
    return obligationRevision&&materialRevision?{obligationRelationId:rule.relationId,obligationRevision,materialRevision}:null;
  }
  function confirm(s,next,event) {
    if(initialBinding) return Object.assign(event,associationBasis(s));
    const confirmation=confirmationFor(arrangementBasis(s),next.revision);
    next.arrangementState={...s.arrangementState,confirmation};
    event.confirmation=confirmation;
  }
  function consentBasis(s,offer) {
    const mode=offer.obligationOutcome;
    if(settlement) {
      const receipt=s.contractReceipts[rule.relationId],inputs=contractBasis(s,mode);
      if(!receipt||s.obligations[rule.relationId]!==mode||!allowed(s)||!inputs||
        inputs.verificationRevision>=receipt.revision) return null;
      const entry=s.history[receipt.revision-1],event=contractEvent(mode,receipt.revision,inputs);
      const verb=mode==='settled'?'settleObligation':'releaseObligation';
      return s.evidence.includes(receipt.resultFact)&&sameJSON(receipt,event.contractReceipt)&&
        entry?.id===[verb,rule.target,rule.relationId].join(':')&&sameJSON(entry.args,argsFor(rule))&&
        sameJSON(entry.event,{...event,target:rule.target,facts:[receipt.resultFact]})?
        {obligationRelationId:rule.relationId,obligationOutcome:mode,obligationAt:rule.at,obligationRevision:receipt.revision}:null;
    }
    if(initialBinding) {
      const inputs=associationBasis(s),revision=comparisonRevision(s,rule.verifiedBy);
      if(!inputs||inputs.obligationRevision>=revision||inputs.materialRevision>=revision) return null;
      const entry=s.history[revision-1];
      return entry.id===['compare',subject,rule.verifiedBy].join(':')&&
        Object.entries(inputs).every(([name,value])=>entry.event[name]===value)?
        {...inputs,obligationOutcome:mode,comparisonRevision:revision}:null;
    }
    const inputs=arrangementBasis(s), result=arrangement.confirmation.resultFact, revision=comparisonRevision(s,result);
    if(!inputs||inputs.releaseRevision>=revision||inputs.evidenceRevision>=revision) return null;
    const entry=s.history[revision-1], confirmation=confirmationFor(inputs,revision);
    return entry.id===['compare',subject,result].join(':')&&sameJSON(s.arrangementState.confirmation,confirmation)&&
      sameJSON(entry.event.confirmation,confirmation)?
      {...inputs,obligationOutcome:offer.obligationOutcome,comparisonRevision:revision}:null;
  }
  function authorized(s,offer,consent,event) {
    const matched=consentBasis(s,offer);
    return !!matched&&consent.revision>(matched.comparisonRevision??matched.obligationRevision)&&event?.type==='agreed'&&
      event.target===subject&&event.offer===offer.id&&
      Object.entries(matched).every(([key,value])=>consent[key]===value&&event[key]===value);
  }
  function validOffer(offer) {
    if(offer.obligation!==rule.relationId||!sameJSON(offer.excludes,rule.excludes)) return false;
    if(settlement) return ['settled','released'].includes(offer.obligationOutcome)&&
      sameJSON(offer.requires,[offer.obligationOutcome==='settled'?settlement.resultFact:rule.resultFact]);
    return offer.obligationOutcome==='released'&&(initialBinding?sameJSON(offer.requires,[rule.verifiedBy]):
      offer.id===arrangement.offer&&sameJSON(offer.requires,[arrangement.confirmation.resultFact]));
  }
  const initial=()=>({obligations:{[rule.relationId]:'active'},
    ...(arrangement?{arrangementState:{release:null,credential:null,confirmation:null}}:settlement?{contractReceipts:{}}:{})});
  return {byRelation,results,originActions,releaseRevision,initial,candidates,apply,validOffer,consentBasis,authorized,
    comparisonInputs:initialBinding?s=>({releaseRevision:releaseRevision(s,rule)}):arrangement?arrangementBasis:undefined,
    ready:initialBinding?associationBasis:arrangement?arrangementBasis:undefined,confirm};
}
