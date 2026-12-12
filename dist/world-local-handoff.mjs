import {sameJSON} from './v03-engine.mjs';

// The collaborator is a role at this hotspot. Readiness is local to this
// handoff and does not move or register a world actor.
export function createWorldLocalHandoff(rule,{assert,only,key,positive,records,facts,subject,entities,sites,
  present,openedBySubject,hasComparisonRecords}) {
  if(rule===undefined) return null;
  assert(only(rule,['id','at','hotspot','subject','collaborator','ready','complete']));
  const {id,at,hotspot,collaborator,ready,complete}=rule;
  const validStage=(stage,source)=>{
    if(!only(stage,['requires','excludes','fact','cost'])||!positive(stage.cost)||
      !records(stage.requires)||!records(stage.excludes)||stage.requires.includes(stage.fact)||
      stage.excludes.includes(stage.fact)) return false;
    const fact=facts.get(stage.fact);
    return fact?.kind==='fact'&&fact.source===source&&!fact.identifies&&!fact.derivedFrom;
  };
  assert(key(id)&&key(collaborator)&&rule.subject===subject&&
    new Set(['investigator',subject,hotspot,collaborator]).size===4&&
    entities.get(subject)?.at===at&&entities.get(hotspot)?.at===at&&entities.get(hotspot)?.kind==='object'&&
    sites.size===1&&sites.get(at)?.policy==='voluntary'&&
    validStage(ready,hotspot)&&validStage(complete,subject)&&ready.fact!==complete.fact&&
    !ready.requires.includes(complete.fact)&&complete.requires.includes(ready.fact));

  const readyVerb='readyCollaborator', handoffVerb='completeHandoff';
  const readyArgs={targetId:hotspot,handoffId:id,collaboratorId:collaborator};
  const handoffArgs={targetId:subject,handoffId:id,collaboratorId:collaborator};
  const initial=()=>({ready:null,complete:null});
  const available=(s,stage)=>hasComparisonRecords(s,stage.requires)&&
    !stage.excludes.some(fact=>s.evidence.includes(fact));
  const local=s=>s.position===at&&present(s,hotspot);
  const inScope=s=>local(s)&&present(s,subject)&&s.verified===subject&&openedBySubject(s);

  function readyRecord(revision) {
    return {ruleId:id,collaboratorId:collaborator,at,hotspotId:hotspot,sourceFact:ready.fact,revision};
  }
  function handoffRecord(revision,readyRevision) {
    return {ruleId:id,subjectId:subject,collaboratorId:collaborator,at,participants:['investigator',collaborator,subject],
      readyRevision,revision,sourceFact:complete.fact};
  }
  const readinessEvent=record=>({type:'collaborator-ready',target:hotspot,variant:id,at,readiness:record,facts:[ready.fact]});
  const completedEvent=record=>({type:'local-handoff-completed',target:subject,variant:id,at,handoff:record,facts:[complete.fact]});

  function recorded(s,record,actionId,args,expectedEvent) {
    const entry=s.history[record.revision-1];
    return entry?.id===actionId&&sameJSON(entry.args,args)&&sameJSON(entry.event,expectedEvent);
  }
  function currentReady(s) {
    const record=s.localHandoffState.ready;
    return record&&local(s)&&available(s,ready)&&s.evidence.includes(ready.fact)&&
      sameJSON(record,readyRecord(record.revision))&&
      recorded(s,record,[readyVerb,hotspot,id].join(':'),readyArgs,readinessEvent(record))?record:null;
  }
  function current(s) {
    const readiness=currentReady(s), record=s.localHandoffState.complete;
    return readiness&&record&&inScope(s)&&available(s,complete)&&s.evidence.includes(complete.fact)&&
      record.revision>readiness.revision&&sameJSON(record,handoffRecord(record.revision,readiness.revision))&&
      recorded(s,record,[handoffVerb,subject,id].join(':'),handoffArgs,completedEvent(record))?record:null;
  }

  function candidates(s,target,add) {
    if(!local(s)) return;
    if(target===hotspot&&!ready.excludes.some(fact=>s.evidence.includes(fact))) {
      add(readyVerb,target,{variant:id,parameters:readyArgs,cost:ready.cost,completed:Boolean(currentReady(s)),
        blocked:available(s,ready)&&!s.evidence.includes(ready.fact)?null:'尚缺请协作者就位的现场依据。'});
    }
    if(target===subject&&inScope(s)&&!complete.excludes.some(fact=>s.evidence.includes(fact))) {
      add(handoffVerb,target,{variant:id,parameters:handoffArgs,cost:complete.cost,completed:Boolean(current(s)),
        blocked:currentReady(s)&&available(s,complete)&&!s.evidence.includes(complete.fact)?null:'尚缺现场协作者或交接材料。'});
    }
  }

  function apply(s,next,verb,event,learn) {
    if(verb===readyVerb) {
      const record=readyRecord(next.revision);
      next.localHandoffState={...s.localHandoffState,ready:record};
      Object.assign(event,readinessEvent(record));
      return learn([ready.fact]);
    }
    const record=handoffRecord(next.revision,currentReady(s).revision);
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
