import {sameJSON} from './v03-engine.mjs';

// Only a staffed handoff has a readiness stage. A hotspot can instead
// consume two field records or the result of a prior on-site prevention.
export function createWorldLocalHandoff(rule,{assert,only,key,positive,records,facts,subject,entities,sites,
  present,openedBySubject,hasComparisonRecords,fieldOrigins,release,comparisonRevision,materialChecks}) {
  if(rule===undefined) return null;
  const onsite=rule?.kind==='hotspot';
  assert(only(rule,onsite?['kind','id','at','completionAt','hotspot','subject','complete','evidenceInputs','releaseInput','preventionInput']:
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
  assert(key(id)&&rule.subject===subject&&hotspot!==subject&&
    entities.get(subject)?.at===at&&entities.get(hotspot)?.at===hotspotAt&&entities.get(hotspot)?.kind==='object'&&
    sites.size===1&&sites.get(at)?.policy==='voluntary');
  if(onsite) assert(validStage(complete,hotspot)&&complete.cost===1);
  else assert(key(collaborator)&&new Set(['investigator',subject,hotspot,collaborator]).size===4&&
    validStage(ready,hotspot)&&validStage(complete,subject)&&ready.fact!==complete.fact&&
    !ready.requires.includes(complete.fact)&&complete.requires.includes(ready.fact));
  if(crossSite) assert(key(dispatchAt)&&dispatchAt!==at);
  const {preventionInput}=rule;
  if(preventionInput!==undefined) {
    const check=materialChecks.get(preventionInput);
    assert(onsite&&completionAt===at&&!release&&releaseInput===undefined&&evidenceInputs===undefined&&
      check?.prevention?.completion===complete.fact&&check.at===at&&
      check.prevention.inputs?.[1]?.source===hotspot&&check.prevention.inputs[1].at===at&&
      sameJSON(complete.requires,[preventionInput])&&sameJSON(complete.excludes,check.excludes));
  } else if(crossSite||onsite) {
    assert(Array.isArray(evidenceInputs)&&evidenceInputs.length===2&&complete.requires.length===(onsite?2:3));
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
      sources.add(origin.target);
    }
    assert(sources.size===evidenceInputs.length);
  } else assert(evidenceInputs===undefined);

  const readyVerb='readyCollaborator', handoffVerb='completeHandoff';
  const readyArgs={targetId:hotspot,handoffId:id,collaboratorId:collaborator};
  const targetId=onsite?hotspot:subject;
  const handoffArgs={targetId,handoffId:id,...(onsite?{}:{collaboratorId:collaborator})};
  const initial=()=>onsite?{complete:null}:{ready:null,complete:null};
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
  function fieldEvidence(s) {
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
        event.type==='researched'&&event.target===target&&event.variant===variant&&event.facts?.includes(fact))+1;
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
    const readiness=onsite?null:currentReady(s), record=s.localHandoffState.complete;
    const evidence=record&&fieldEvidence(s);
    return record&&evidence&&(!preventionInput||s.preventionState.completionRevision===record.revision)&&
      (onsite||readiness&&readiness.revision<record.revision)&&
      available(s,complete)&&s.evidence.includes(complete.fact)&&
      Object.values(evidence).every(revision=>revision<record.revision)&&
      sameJSON(record,handoffRecord(record.revision,readiness?.revision,evidence))&&
      recorded(s,record,[handoffVerb,targetId,id].join(':'),handoffArgs,completedEvent(record))?record:null;
  }
  // A hotspot can be handled before identification. Consent always requires the opened subject.
  const current=s=>inScope(s)?completion(s):null;

  function candidates(s,target,add) {
    if(!onsite&&target===hotspot&&atHotspot(s)&&!ready.excludes.some(fact=>s.evidence.includes(fact))) {
      add(readyVerb,target,{variant:id,parameters:readyArgs,cost:ready.cost,completed:Boolean(currentReady(s)),
        blocked:available(s,ready)&&!s.evidence.includes(ready.fact)?null:'尚缺请协作者就位的现场依据。'});
    }
    if(target===targetId&&(onsite?atHotspot(s):inScope(s))&&!complete.excludes.some(fact=>s.evidence.includes(fact))) {
      const canComplete=(onsite||currentReady(s))&&available(s,complete)&&fieldEvidence(s)&&!s.evidence.includes(complete.fact);
      add(handoffVerb,target,{variant:id,parameters:handoffArgs,cost:complete.cost,completed:Boolean(completion(s)),
        ...(onsite?{category:'inspect',label:'办理现场接续'}:{}),
        blocked:canComplete?null:onsite?'尚缺现场接续所需的调查记录。':'尚缺现场协作者或交接材料。'});
    }
  }

  function apply(s,next,verb,event,learn) {
    if(verb===readyVerb) {
      const record=readyRecord(next.revision);
      next.localHandoffState={...s.localHandoffState,ready:record};
      Object.assign(event,readinessEvent(record));
      return learn([ready.fact]);
    }
    const record=handoffRecord(next.revision,onsite?undefined:currentReady(s).revision,fieldEvidence(s));
    next.localHandoffState={...s.localHandoffState,complete:record};
    Object.assign(event,completedEvent(record));
    return learn([complete.fact]);
  }
  function authorized(s,receipt,acceptance) {
    const record=current(s);
    return Boolean(record&&receipt.revision>record.revision&&receipt.handoffRevision===record.revision&&
      acceptance?.handoffRevision===record.revision&&
      (!onsite||acceptance.type==='agreed'&&acceptance.target===subject&&acceptance.offer===receipt.offerId));
  }
  return {at,initial,candidates,apply,current,authorized,outputs:onsite?[complete.fact]:[ready.fact,complete.fact],
    originActions:onsite&&evidenceInputs?new Set(evidenceInputs.map(input=>input.actionId)):undefined,
    validOffer:offer=>offer.localHandoff===id&&offer.requires.includes(complete.fact)&&
      (!release||offer.obligation===release.relationId&&offer.requires.length===1)};
}
