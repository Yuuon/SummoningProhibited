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

// Single on-site release from 349f641. Issuer accountability requires a
// comparison before release. An arrangement requires confirmation afterwards.
export function createWorldObligations(rules,{assert,only,key,records,entities,facts,subject,openedBySubject,
  fieldOrigins,materialChecks,comparisonRevision,refusals}) {
  assert(Array.isArray(rules)&&rules.length===1);
  const [rule]=rules;
  assert(only(rule,['relationId','scope','at','target','requires','excludes','requiresOpened','requiresIdentity',
    'resultFact','cost','arrangement'])&&key(rule.relationId)&&entities.get(rule.target)?.at===rule.at&&
    rule.target!==subject&&entities.get(rule.target).kind==='object'&&rule.cost===1&&
    rule.requiresIdentity===false&&rule.requiresOpened===false&&records(rule.requires)&&records(rule.excludes)&&
    (rule.scope==='arrangement'?rule.arrangement&&!rule.requires.length:
      rule.scope==='agreement'&&rule.arrangement===undefined&&rule.requires.length===1)&&
    facts.get(rule.resultFact)?.kind==='fact'&&facts.get(rule.resultFact).source===rule.target&&
    !facts.get(rule.resultFact).identifies&&!facts.get(rule.resultFact).derivedFrom);
  const byRelation=new Map([[rule.relationId,rule]]), results=[rule.resultFact], originActions=new Set();
  // A signed release and an independent check, or a credential issued by the releasing desk.
  // Only this scope records the subject's subsequent choice. Neither step grants consent.
  const {arrangement}=rule;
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

  const argsFor=rule=>({targetId:rule.target,relationId:rule.relationId});
  const releaseId=rule=>['releaseObligation',rule.target,rule.relationId].join(':');
  const allowed=s=>!rule.excludes.some(id=>s.evidence.includes(id));
  function candidates(s,target,add,verified) {
    if(rule.at!==s.position||rule.target!==target||!allowed(s)) return;
    if(arrangement?.evidence.mode==='issued-after-release') {
      const releaseRevision=actualRelease(s,rule);
      add('issueCredential',target,{variant:rule.relationId,parameters:{...argsFor(rule),releaseRevision},
        cost:arrangement.evidence.cost,completed:!!s.arrangementState.credential,
        blocked:releaseRevision?null:'尚缺本次撤销记录。'});
    }
    const status=s.obligations[rule.relationId];
    const ready=status==='active'&&!s.evidence.includes(rule.resultFact)&&(arrangement||verified(s));
    releaseCandidate(s,rule,add,ready);
  }

  function investigatedAt(s,origin) {
    const source=fieldOrigins.get(origin.actionId);
    return 1+s.history.findIndex(({id,args,event})=>id===origin.actionId&&args.targetId===origin.target&&
      event.type==='researched'&&event.variant===source.variant&&event.target===origin.target&&event.at===origin.at&&
      event.facts?.includes(origin.fact));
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

  function confirm(s,next,event) {
    const confirmation=confirmationFor(arrangementBasis(s),next.revision);
    next.arrangementState={...s.arrangementState,confirmation};
    event.confirmation=confirmation;
  }
  function consentBasis(s,offer) {
    const inputs=arrangementBasis(s), result=arrangement.confirmation.resultFact, revision=comparisonRevision(s,result);
    if(!inputs||inputs.releaseRevision>=revision||inputs.evidenceRevision>=revision) return null;
    const entry=s.history[revision-1], confirmation=confirmationFor(inputs,revision);
    return entry.id===['compare',subject,result].join(':')&&sameJSON(s.arrangementState.confirmation,confirmation)&&
      sameJSON(entry.event.confirmation,confirmation)?
      {...inputs,obligationOutcome:offer.obligationOutcome,comparisonRevision:revision}:null;
  }
  function authorized(s,offer,consent,event) {
    const matched=consentBasis(s,offer);
    return !!matched&&consent.revision>matched.comparisonRevision&&event?.type==='agreed'&&
      event.target===subject&&event.offer===offer.id&&
      Object.entries(matched).every(([key,value])=>consent[key]===value&&event[key]===value);
  }
  function validOffer(offer) {
    return offer.obligation===rule.relationId&&offer.id===arrangement.offer&&offer.obligationOutcome==='released'&&
      sameJSON(offer.requires,[arrangement.confirmation.resultFact])&&sameJSON(offer.excludes,rule.excludes);
  }
  const initial=()=>({obligations:{[rule.relationId]:'active'},
    ...(arrangement?{arrangementState:{release:null,credential:null,confirmation:null}}:{})});
  return {byRelation,results,originActions,releaseRevision,initial,candidates,apply,validOffer,consentBasis,authorized,
    arrangementBasis,confirm};
}
