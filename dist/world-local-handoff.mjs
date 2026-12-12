import {sameJSON} from './v03-engine.mjs';
import {createMaterialTrace} from './world-witnessed-check.mjs';

// Both sources precede the review. Only a subject's own handoff must
// additionally follow identification and negotiation.
function createReview(rule,context) {
  const {assert,only,key,facts,entities,fieldOrigins,present}=context;
  const {id,at,subject,hotspot,kind,complete,reviewBasis}=rule;
  assert(only(reviewBasis,['inputs','conclusion','completion','escort'])&&reviewBasis.inputs?.length===2&&
    Array.isArray(reviewBasis.inputs)&&complete.requires.length===1);
  const {inputs,conclusion,completion}=reviewBasis;
  assert(only(completion,['actionId','sourceAction','target','at','resultFact'])&&key(completion.sourceAction)&&
    completion.actionId===['completeHandoff',hotspot,id].join(':')&&completion.target===hotspot&&
    completion.at===at&&completion.resultFact===complete.fact);
  const trace=createMaterialTrace({materials:complete.requires},reviewBasis,
    {assert,only,origins:fieldOrigins,facts,subject,at});
  assert(trace.originActions.size===3&&[...inputs,conclusion].every(row=>{
    const origin=fieldOrigins.get(row.actionId);
    return !facts.get(row.fact).identifies&&entities.get(row.source)?.at===row.at&&
      !origin.requiresIdentity&&!origin.requiresOpened&&sameJSON(origin.hideWith,complete.excludes);
  }));
  const escort=createReviewEscort(rule,trace,context);
  function basis(s,revision) {
    const sources=trace.upstream(s,revision);
    if(!sources) return null;
    const arrival=escort?.arrival(s,revision);
    return arrival===null?null:{ruleId:id,...conclusion,inputs:sources,revision,...(arrival?{escort:arrival}:{})};
  }
  const canReview=s=>!s.localHandoffState.review&&s.position===conclusion.at&&
    (!escort||present(s,reviewBasis.escort.actor))&&
    !complete.excludes.some(id=>s.evidence.includes(id))&&!!basis(s,s.revision+1);
  function reviewed(s,next,event) {
    const review=basis(s,next.revision);
    assert(review&&sameJSON(event.facts,[conclusion.fact]));
    event.review=review;
    next.localHandoffState={...s.localHandoffState,review};
  }
  function revisions(s,before) {
    const reading=trace.reading(s,conclusion);
    if(!reading||reading.revision>=before) return null;
    const review=basis(s,reading.revision);
    if(!review||!sameJSON(review,s.localHandoffState.review)||
      !sameJSON(review,s.history[reading.revision-1].event.review)) return null;
    const opening=kind==='subject'?(escort?trace.openingRecord:trace.opening)(s,before):{};
    return opening?{reviewRevision:reading.revision,...opening}:null;
  }
  return {originActions:trace.originActions,actionId:conclusion.actionId,canReview,reviewed,revisions,escort};
}

// An invitation activates only the original actor's travel on declared links.
// Reconstruct the journey up to the review, never from later player visits.
function createReviewEscort(rule,trace,{assert,only,links,fieldRules,readerVersion}) {
  const {escort,inputs:[invitation],conclusion}=rule.reviewBasis;
  if(escort===undefined) return null;
  assert(readerVersion==='unified-27'&&only(escort,['actor','invite','requiredAt','completion'])&&
    escort.completion==='group-evacuation'&&rule.kind==='subject'&&conclusion.at===rule.at&&
    escort.invite===invitation.actionId&&escort.actor===invitation.source&&invitation.at!==conclusion.at&&
    escort.requiredAt===conclusion.actionId&&rule.complete.excludes.length>0);
  const {actor}=escort;
  assert(fieldRules.actors?.length===1&&fieldRules.actors[0].id===actor&&!fieldRules.relocations?.length&&
    !fieldRules.topics.find(t=>t.id===conclusion.fact)?.present);
  const routes=new Set();
  for(const route of fieldRules.routes??[]) {
    const edge=links.get(route.id);
    assert(edge&&sameJSON(route.moves,[{actor,from:edge.from,to:edge.to,requires:[invitation.fact],
      excludes:[conclusion.fact,...rule.complete.excludes],escort:true}]));
    routes.add(edge.id);
  }
  function invited(s) {
    const prior=trace.reading(s,invitation);
    return prior?{actor,inviteRevision:prior.revision}:null;
  }
  function arrival(s,revision) {
    const invite=invited(s);
    if(!invite||s.actorPositions?.[actor]!==conclusion.at) return null;
    let at=invitation.at;
    const moveRevisions=[];
    for(let i=invite.inviteRevision;i<revision-1;i++) {
      const entry=s.history[i];
      if(entry.event.type!=='moved') continue;
      const edge=links.get(entry.args.edgeId);
      if(!edge||edge.from!==at||!routes.has(edge.id)||entry.id!=='move:'+edge.id||
        entry.event.target!==edge.id||entry.event.outcome!=='escorted'||!sameJSON(entry.event.escort,invite)) return null;
      moveRevisions.push(i+1);
      at=edge.to;
    }
    return at===conclusion.at?{...invite,moveRevisions,at}:null;
  }
  return {invited,arrival};
}

// Only a staffed handoff has a readiness stage. A hotspot can instead
// consume two field records, optionally with a separate receiver confirmation.
export function createWorldLocalHandoff(rule,context) {
  if(rule===undefined) return null;
  const {assert,only,key,positive,records,facts,subject,entities,sites,
    present,openedBySubject,hasComparisonRecords,fieldOrigins,release,comparisonRevision,materialChecks}=context;
  const onsite=rule?.kind==='hotspot', reviewed=rule?.reviewBasis!==undefined;
  const staffed=!onsite&&!reviewed;
  assert(only(rule,reviewed?['kind','id','at','hotspot','subject','complete','reviewBasis']:
    onsite?['kind','id','at','completionAt','hotspot','subject','complete','evidenceInputs','releaseInput','preventionInput','receiverInput']:
    ['id','at','dispatchAt','hotspot','subject','collaborator','ready','complete','evidenceInputs']));
  const {id,at,hotspot,collaborator,ready,complete,dispatchAt,evidenceInputs,releaseInput}=rule;
  const crossSite=dispatchAt!==undefined;
  // at is always the subject's site. A remote hotspot needs no collaborator or dispatch.
  const completionAt=rule.completionAt??at;
  if(rule.completionAt!==undefined) assert(key(rule.completionAt)&&completionAt!==at);
  const hotspotAt=dispatchAt??completionAt;
  const validStage=(stage,source)=>{
    if(!only(stage,['requires','excludes','fact','cost'])||!positive(stage.cost)||
      !records(stage.requires)||!records(stage.excludes)||stage.requires.includes(stage.fact)||
      stage.excludes.includes(stage.fact)) return false;
    const fact=facts.get(stage.fact);
    return fact?.kind==='fact'&&fact.source===source&&!fact.identifies&&!fact.derivedFrom;
  };
  assert(key(id)&&rule.subject===subject&&entities.get(subject)?.at===at&&entities.get(hotspot)?.at===hotspotAt&&
    (reviewed&&!onsite?rule.kind==='subject'&&hotspot===subject:hotspot!==subject&&entities.get(hotspot)?.kind==='object')&&
    sites.size===1&&sites.get(at)?.policy==='voluntary');
  if(!staffed) assert(validStage(complete,hotspot)&&complete.cost===1);
  else assert(key(collaborator)&&new Set(['investigator',subject,hotspot,collaborator]).size===4&&
    validStage(ready,hotspot)&&validStage(complete,subject)&&ready.fact!==complete.fact&&
    !ready.requires.includes(complete.fact)&&complete.requires.includes(ready.fact));
  if(crossSite) assert(key(dispatchAt)&&dispatchAt!==at);
  const {preventionInput,receiverInput}=rule;
  const contact=receiverInput!==undefined;
  if(contact) assert(context.readerVersion==='unified-32'&&onsite&&!reviewed&&!release&&
    releaseInput===undefined&&preventionInput===undefined&&rule.completionAt===undefined&&
    key(receiverInput)&&complete.requires[2]===receiverInput&&complete.excludes.length===1);
  const review=reviewed?createReview(rule,context):null;
  if(review) assert(!release);
  else if(preventionInput!==undefined) {
    const check=materialChecks.get(preventionInput);
    assert(onsite&&completionAt===at&&!release&&releaseInput===undefined&&evidenceInputs===undefined&&
      check?.prevention?.completion===complete.fact&&check.at===at&&
      check.prevention.inputs?.[1]?.source===hotspot&&check.prevention.inputs[1].at===at&&
      sameJSON(complete.requires,[preventionInput])&&sameJSON(complete.excludes,check.excludes));
  } else if(crossSite||onsite) {
    const count=contact?3:2;
    assert(Array.isArray(evidenceInputs)&&evidenceInputs.length===count&&complete.requires.length===(onsite?count:3));
    if(releaseInput!==undefined) assert(onsite&&release&&complete.requires.includes(releaseInput));
    const sources=new Set();
    for(const [i,input] of evidenceInputs.entries()) {
      assert(only(input,['fact','actionId'])&&complete.requires.includes(input.fact)&&input.fact!==ready?.fact);
      if(onsite) assert(complete.requires[i]===input.fact);
      if(release&&input.fact===releaseInput) {
        assert(input.actionId===release.actionId);
        sources.add(release.target);
        continue;
      }
      const origin=fieldOrigins?.get(input.actionId), fact=facts.get(input.fact);
      assert(origin?.kind==='read'&&origin.facts.includes(input.fact)&&
        fact?.kind==='fact'&&fact.source===origin.target&&!fact.derivedFrom);
      if(release) assert(origin.target!==release.prerequisite.target&&!fact.identifies);
      if(onsite) assert(entities.get(origin.target)?.at===origin.at);
      if(contact) assert(origin.target!==hotspot&&origin.target!==subject&&entities.get(origin.target).kind==='object'&&
        !fact.identifies&&!origin.requires.length&&!origin.requiresIdentity&&!origin.requiresOpened&&
        sameJSON(origin.facts,[input.fact])&&sameJSON(origin.hideWith,complete.excludes)&&
        (input.fact!==receiverInput||origin.at===at));
      sources.add(origin.target);
    }
    assert(sources.size===evidenceInputs.length);
  } else assert(evidenceInputs===undefined);

  const readyVerb='readyCollaborator', handoffVerb='completeHandoff';
  const readyArgs={targetId:hotspot,handoffId:id,collaboratorId:collaborator};
  const targetId=onsite?hotspot:subject;
  const handoffArgs={targetId,handoffId:id,...(staffed?{collaboratorId:collaborator}:review?{materialIds:complete.requires}:{})};
  const initial=()=>review?{review:null,complete:null}:onsite?{complete:null}:{ready:null,complete:null};
  const available=(s,stage)=>hasComparisonRecords(s,stage.requires)&&
    !stage.excludes.some(fact=>s.evidence.includes(fact));
  const atHotspot=s=>s.position===hotspotAt&&present(s,hotspot);
  const inScope=s=>s.position===at&&(hotspotAt!==at||atHotspot(s))&&present(s,subject)&&
    s.verified===subject&&openedBySubject(s);

  function readyRecord(revision) {
    return {ruleId:id,collaboratorId:collaborator,at,hotspotId:hotspot,sourceFact:ready.fact,revision,
      ...(crossSite?{dispatchAt}:{})};
  }
  function handoffRecord(revision,readyRevision,evidenceRevisions) {
    if(review) return {ruleId:id,kind:rule.kind,sourceAction:rule.reviewBasis.completion.sourceAction,
      hotspotId:targetId,at,revision,sourceFact:complete.fact,...evidenceRevisions};
    if(preventionInput) return {ruleId:id,hotspotId:hotspot,at,revision,sourceFact:complete.fact,
      preventionRevision:evidenceRevisions[preventionInput]};
    if(onsite) return {ruleId:id,hotspotId:hotspot,at:completionAt,revision,sourceFact:complete.fact,
      inputs:evidenceInputs.map(({fact,actionId})=>{
        const origin=fact===releaseInput?release:fieldOrigins.get(actionId);
        return {actionId,fact,at:origin.at,target:origin.target,revision:evidenceRevisions[fact]};
      })};
    return {ruleId:id,subjectId:subject,collaboratorId:collaborator,at,participants:['investigator',collaborator,subject],
      readyRevision,revision,sourceFact:complete.fact,...(crossSite?{evidenceRevisions}:{})};
  }
  const readinessEvent=record=>({type:'collaborator-ready',target:hotspot,variant:id,at:hotspotAt,
    readiness:record,facts:[ready.fact]});
  const completedEvent=record=>({type:'local-handoff-completed',target:targetId,variant:id,at:completionAt,handoff:record,facts:[complete.fact]});

  function recorded(s,record,actionId,args,expectedEvent) {
    const entry=s.history[record.revision-1];
    return entry?.id===actionId&&sameJSON(entry.args,args)&&sameJSON(entry.event,expectedEvent);
  }
  function fieldEvidence(s,before=s.revision+1) {
    if(review) return review.revisions(s,before);
    if(preventionInput) {
      const revision=comparisonRevision(s,preventionInput);
      return revision?{[preventionInput]:revision}:null;
    }
    if(!crossSite&&!onsite) return {};
    const revisions={};
    for(const {fact,actionId} of evidenceInputs) {
      if(release&&fact===releaseInput) {
        const revision=release.revision(s);
        if(!revision) return null;
        revisions[fact]=revision;
        continue;
      }
      const {target,variant,at}=fieldOrigins.get(actionId);
      const revision=s.history.findIndex(({id,args,event})=>id===actionId&&args.targetId===target&&
        (!onsite||event.at===at)&&
        event.type==='researched'&&event.target===target&&event.variant===variant&&
        (contact?sameJSON(event.facts,[fact]):event.facts?.includes(fact)))+1;
      if(!revision||!s.evidence.includes(fact)) return null;
      revisions[fact]=revision;
    }
    return revisions;
  }
  function currentReady(s) {
    const record=s.localHandoffState.ready;
    return record&&(crossSite||atHotspot(s))&&available(s,ready)&&s.evidence.includes(ready.fact)&&
      sameJSON(record,readyRecord(record.revision))&&
      recorded(s,record,[readyVerb,hotspot,id].join(':'),readyArgs,readinessEvent(record))?record:null;
  }
  function completion(s) {
    const readiness=staffed?currentReady(s):null, record=s.localHandoffState.complete;
    const evidence=record&&fieldEvidence(s,record.revision);
    return record&&evidence&&(!preventionInput||s.preventionState.completionRevision===record.revision)&&
      (!staffed||readiness&&readiness.revision<record.revision)&&
      available(s,complete)&&s.evidence.includes(complete.fact)&&
      Object.values(evidence).every(revision=>revision<record.revision)&&
      sameJSON(record,handoffRecord(record.revision,readiness?.revision,evidence))&&
      recorded(s,record,[handoffVerb,targetId,id].join(':'),handoffArgs,completedEvent(record))?record:null;
  }
  // A hotspot can be handled before identification. Consent always requires the opened subject.
  const current=s=>inScope(s)?completion(s):null;

  function candidates(s,target,add) {
    if(staffed&&target===hotspot&&atHotspot(s)&&!ready.excludes.some(fact=>s.evidence.includes(fact))) {
      add(readyVerb,target,{variant:id,parameters:readyArgs,cost:ready.cost,completed:Boolean(currentReady(s)),
        blocked:available(s,ready)&&!s.evidence.includes(ready.fact)?null:'尚缺请协作者就位的现场依据。'});
    }
    if(target===targetId&&(onsite?atHotspot(s):inScope(s))&&!complete.excludes.some(fact=>s.evidence.includes(fact))) {
      const canComplete=(!staffed||currentReady(s))&&available(s,complete)&&fieldEvidence(s)&&!s.evidence.includes(complete.fact);
      add(handoffVerb,target,{variant:id,parameters:handoffArgs,cost:complete.cost,completed:Boolean(completion(s)),
        ...(onsite?{category:'inspect',label:'办理现场接续'}:{}),
        blocked:canComplete?null:!staffed?'尚缺现场接续所需的调查记录。':'尚缺现场协作者或交接材料。'});
    }
  }

  function apply(s,next,verb,event,learn) {
    if(verb===readyVerb) {
      const record=readyRecord(next.revision);
      next.localHandoffState={...s.localHandoffState,ready:record};
      Object.assign(event,readinessEvent(record));
      return learn([ready.fact]);
    }
    const record=handoffRecord(next.revision,staffed?currentReady(s).revision:undefined,fieldEvidence(s));
    next.localHandoffState={...s.localHandoffState,complete:record};
    Object.assign(event,completedEvent(record));
    return learn([complete.fact]);
  }
  function authorized(s,receipt,acceptance) {
    const record=current(s);
    return Boolean(record&&receipt.revision>record.revision&&receipt.handoffRevision===record.revision&&
      acceptance?.handoffRevision===record.revision&&
      (!review||receipt.reviewRevision===record.reviewRevision&&acceptance.reviewRevision===record.reviewRevision)&&
      (staffed||acceptance.type==='agreed'&&acceptance.target===subject&&acceptance.offer===receipt.offerId));
  }
  function groupEvacuation(s) {
    const record=completion(s);
    return record?{completed:true,revision:record.revision,reviewRevision:record.reviewRevision}:null;
  }
  return {at,initial,candidates,apply,current,authorized,review,outputs:staffed?[ready.fact,complete.fact]:[complete.fact],
    ...(review?.escort?{groupEvacuation}:{}),
    originActions:review?.originActions??(onsite&&evidenceInputs?new Set(evidenceInputs.map(input=>input.actionId)):undefined),
    validOffer:offer=>offer.localHandoff===id&&offer.requires.includes(complete.fact)&&
      (!(review||contact)||offer.requires.length===1&&sameJSON(offer.excludes,complete.excludes))&&
      (!release||offer.obligation===release.relationId&&offer.requires.length===1)};
}
