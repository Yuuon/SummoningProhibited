import {sameJSON} from './v03-engine.mjs';

// Readiness records the collaborator's presence for this handoff only.
export function createWorldLocalHandoff(rule,{assert,only,key,positive,records,facts,subject,entities,sites,
  present,openedBySubject,hasComparisonRecords,fieldOrigins}) {
  if(rule===undefined) return null;
  assert(only(rule,['id','at','dispatchAt','hotspot','subject','collaborator','ready','complete','evidenceInputs']));
  const {id,at,hotspot,collaborator,ready,complete,dispatchAt,evidenceInputs}=rule;
  const crossSite=dispatchAt!==undefined;
  const dispatchSite=dispatchAt??at;
  const validStage=(stage,source)=>{
    if(!only(stage,['requires','excludes','fact','cost'])||!positive(stage.cost)||
      !records(stage.requires)||!records(stage.excludes)||stage.requires.includes(stage.fact)||
      stage.excludes.includes(stage.fact)) return false;
    const fact=facts.get(stage.fact);
    return fact?.kind==='fact'&&fact.source===source&&!fact.identifies&&!fact.derivedFrom;
  };
  assert(key(id)&&key(collaborator)&&rule.subject===subject&&
    new Set(['investigator',subject,hotspot,collaborator]).size===4&&
    entities.get(subject)?.at===at&&entities.get(hotspot)?.at===dispatchSite&&entities.get(hotspot)?.kind==='object'&&
    sites.size===1&&sites.get(at)?.policy==='voluntary'&&
    validStage(ready,hotspot)&&validStage(complete,subject)&&ready.fact!==complete.fact&&
    !ready.requires.includes(complete.fact)&&complete.requires.includes(ready.fact));
  assert(crossSite===Array.isArray(evidenceInputs)&&(crossSite||evidenceInputs===undefined));
  if(crossSite) {
    assert(key(dispatchAt)&&dispatchAt!==at&&evidenceInputs.length===2&&
      complete.requires.length===evidenceInputs.length+1);
    const sources=new Set();
    for(const input of evidenceInputs) {
      assert(only(input,['fact','actionId'])&&complete.requires.includes(input.fact)&&input.fact!==ready.fact);
      const origin=fieldOrigins?.get(input.actionId), fact=facts.get(input.fact);
      assert(origin?.kind==='read'&&origin.facts.includes(input.fact)&&
        fact?.kind==='fact'&&fact.source===origin.target&&!fact.derivedFrom);
      sources.add(origin.target);
    }
    assert(sources.size===evidenceInputs.length);
  }

  const readyVerb='readyCollaborator', handoffVerb='completeHandoff';
  const readyArgs={targetId:hotspot,handoffId:id,collaboratorId:collaborator};
  const handoffArgs={targetId:subject,handoffId:id,collaboratorId:collaborator};
  const initial=()=>({ready:null,complete:null});
  const available=(s,stage)=>hasComparisonRecords(s,stage.requires)&&
    !stage.excludes.some(fact=>s.evidence.includes(fact));
  const atDispatch=s=>s.position===dispatchSite&&present(s,hotspot);
  const inScope=s=>s.position===at&&(crossSite||atDispatch(s))&&present(s,subject)&&
    s.verified===subject&&openedBySubject(s);

  function readyRecord(revision) {
    return {ruleId:id,collaboratorId:collaborator,at,hotspotId:hotspot,sourceFact:ready.fact,revision,
      ...(crossSite?{dispatchAt}:{})};
  }
  function handoffRecord(revision,readyRevision,evidenceRevisions) {
    return {ruleId:id,subjectId:subject,collaboratorId:collaborator,at,participants:['investigator',collaborator,subject],
      readyRevision,revision,sourceFact:complete.fact,...(crossSite?{evidenceRevisions}:{})};
  }
  const readinessEvent=record=>({type:'collaborator-ready',target:hotspot,variant:id,at:dispatchSite,
    readiness:record,facts:[ready.fact]});
  const completedEvent=record=>({type:'local-handoff-completed',target:subject,variant:id,at,handoff:record,facts:[complete.fact]});

  function recorded(s,record,actionId,args,expectedEvent) {
    const entry=s.history[record.revision-1];
    return entry?.id===actionId&&sameJSON(entry.args,args)&&sameJSON(entry.event,expectedEvent);
  }
  function fieldEvidence(s) {
    if(!crossSite) return {};
    const revisions={};
    for(const {fact,actionId} of evidenceInputs) {
      const {target,variant}=fieldOrigins.get(actionId);
      const revision=s.history.findIndex(({id,args,event})=>id===actionId&&args.targetId===target&&
        event.type==='researched'&&event.target===target&&event.variant===variant&&event.facts?.includes(fact))+1;
      if(!revision||!s.evidence.includes(fact)) return null;
      revisions[fact]=revision;
    }
    return revisions;
  }
  function currentReady(s) {
    const record=s.localHandoffState.ready;
    return record&&(crossSite||atDispatch(s))&&available(s,ready)&&s.evidence.includes(ready.fact)&&
      sameJSON(record,readyRecord(record.revision))&&
      recorded(s,record,[readyVerb,hotspot,id].join(':'),readyArgs,readinessEvent(record))?record:null;
  }
  function current(s) {
    const readiness=currentReady(s), record=s.localHandoffState.complete;
    const evidence=record&&fieldEvidence(s);
    return readiness&&record&&evidence&&inScope(s)&&available(s,complete)&&s.evidence.includes(complete.fact)&&
      [readiness.revision,...Object.values(evidence)].every(revision=>revision<record.revision)&&
      sameJSON(record,handoffRecord(record.revision,readiness.revision,evidence))&&
      recorded(s,record,[handoffVerb,subject,id].join(':'),handoffArgs,completedEvent(record))?record:null;
  }

  function candidates(s,target,add) {
    if(target===hotspot&&atDispatch(s)&&!ready.excludes.some(fact=>s.evidence.includes(fact))) {
      add(readyVerb,target,{variant:id,parameters:readyArgs,cost:ready.cost,completed:Boolean(currentReady(s)),
        blocked:available(s,ready)&&!s.evidence.includes(ready.fact)?null:'尚缺请协作者就位的现场依据。'});
    }
    if(target===subject&&inScope(s)&&!complete.excludes.some(fact=>s.evidence.includes(fact))) {
      add(handoffVerb,target,{variant:id,parameters:handoffArgs,cost:complete.cost,completed:Boolean(current(s)),
        blocked:currentReady(s)&&available(s,complete)&&fieldEvidence(s)&&!s.evidence.includes(complete.fact)?
          null:'尚缺现场协作者或交接材料。'});
    }
  }

  function apply(s,next,verb,event,learn) {
    if(verb===readyVerb) {
      const record=readyRecord(next.revision);
      next.localHandoffState={...s.localHandoffState,ready:record};
      Object.assign(event,readinessEvent(record));
      return learn([ready.fact]);
    }
    const record=handoffRecord(next.revision,currentReady(s).revision,fieldEvidence(s));
    next.localHandoffState={...s.localHandoffState,complete:record};
    Object.assign(event,completedEvent(record));
    return learn([complete.fact]);
  }
  function authorized(s,receipt,acceptance) {
    const record=current(s);
    return Boolean(record&&receipt.revision>record.revision&&receipt.handoffRevision===record.revision&&
      acceptance?.handoffRevision===record.revision);
  }
  return {at,initial,candidates,apply,current,authorized,outputs:[ready.fact,complete.fact],
    validOffer:offer=>offer.localHandoff===id&&offer.requires.includes(complete.fact)};
}
