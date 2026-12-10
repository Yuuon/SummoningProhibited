import {sameJSON} from './v03-engine.mjs';

const kinds=['print','dispatch'];

function outputOpen(s,{pathId,materialId,at,target,kind}) {
  const path=s.localPublicationState?.path;
  return Boolean(path&&path.id===pathId&&path.materialId===materialId&&path.at===at&&path.target===target&&
    s.position===at&&kinds.includes(kind)&&path.outputs?.[kind]==='open');
}

export function deliverLocalPublication(s,request,receive) {
  if(!outputOpen(s,request)) return false;
  const {pathId,materialId,kind}=request;
  receive({pathId,materialId,kind});
  return true;
}

export function canPursuePublicationConflict(s,{conflictId,actor,counterpart,materialId,at}) {
  const conflict=s.localPublicationState?.conflict;
  return Boolean(conflict&&conflict.id===conflictId&&conflict.actor===actor&&conflict.counterpart===counterpart&&
    conflict.materialId===materialId&&conflict.at===at&&s.position===at&&conflict.status==='active');
}

export function createWorldLocalPublication(rule,{assert,only,key,positive,records,facts,entities,links,subject,sites,
  present,comparison,comparisonRevision,openedBySubject}) {
  if(rule===undefined) return null;
  assert(only(rule,['id','pathId','materialId','at','target','compared','cost','excludes','resultFact','conflict','arrival']));
  const conflict=rule.conflict;
  const checked=comparison(rule.compared), stopFact=facts.get(rule.resultFact);
  assert(only(conflict,['id','at','actor','counterpart','cost','excludes','resultFact']));
  const releaseFact=facts.get(conflict.resultFact);
  assert([rule.id,rule.pathId,rule.materialId,conflict.id,conflict.counterpart].every(key)&&
    conflict.actor===subject&&conflict.counterpart!==subject&&rule.at!==conflict.at&&
    entities.get(conflict.actor)?.at===conflict.at&&entities.get(rule.target)?.at===rule.at&&
    entities.get(rule.target).kind==='object'&&sites.size===1&&sites.get(conflict.at)?.policy==='voluntary'&&
    checked?.at===conflict.at&&checked.target===subject&&positive(rule.cost)&&positive(conflict.cost)&&
    records(rule.excludes)&&records(conflict.excludes)&&
    stopFact?.kind==='fact'&&stopFact.source===rule.target&&!stopFact.identifies&&!stopFact.derivedFrom&&
    releaseFact?.kind==='fact'&&releaseFact.source===subject&&!releaseFact.identifies&&!releaseFact.derivedFrom&&
    rule.resultFact!==conflict.resultFact);

  const {pathId,materialId,at,target,arrival}=rule;
  assert(arrival===undefined||only(arrival,['edgeId','materialId'])&&key(arrival.materialId)&&
    links.get(arrival.edgeId)?.to===at);
  const outputs=status=>({print:status,dispatch:status});
  const path=status=>({id:pathId,materialId,at,target,outputs:outputs(status)});
  const relation=status=>({id:conflict.id,actor:subject,counterpart:conflict.counterpart,materialId,at:conflict.at,status});
  const initial=()=>({path:path('open'),conflict:relation('active'),stop:null,resolution:null,
    ...(arrival?{received:[]}:{})});
  const stopArgs={targetId:target,publicationId:rule.id}, resolveArgs={targetId:subject,publicationId:rule.id};
  const stopId=['haltPublication',target,rule.id].join(':'), resolveId=['resolvePublicationConflict',subject,rule.id].join(':');
  const allowed=(s,action)=>!action.excludes.some(id=>s.evidence.includes(id));
  const subjectReady=s=>s.verified===subject&&openedBySubject(s);
  const conflictSite=s=>s.position===conflict.at&&present(s,subject)&&subjectReady(s)&&allowed(s,conflict);
  const conflictScope={conflictId:conflict.id,actor:subject,counterpart:conflict.counterpart,materialId,at:conflict.at};
  const stopRecord=(revision,comparedRevision)=>({publicationId:rule.id,pathId,materialId,at,target,revision,comparedRevision,
    outputs:outputs('stopped')});
  const stopEvent=record=>({type:'publication-stopped',target,variant:rule.id,at,stop:record,facts:[rule.resultFact]});
  const resolutionRecord=(revision,stopRevision)=>({...conflictScope,revision,stopRevision});
  const resolutionEvent=record=>({type:'publication-conflict-resolved',target:subject,variant:rule.id,at:conflict.at,
    resolution:record,facts:[conflict.resultFact]});

  function stopped(s) {
    const state=s.localPublicationState, recorded=state.stop;
    const entry=s.history[(recorded?.revision??0)-1], comparedRevision=comparisonRevision(s,rule.compared);
    return comparedRevision&&recorded?.revision>comparedRevision&&s.evidence.includes(rule.resultFact)&&
      sameJSON(state.path,path('stopped'))&&sameJSON(recorded,stopRecord(recorded.revision,comparedRevision))&&
      entry?.id===stopId&&sameJSON(entry.args,stopArgs)&&sameJSON(entry.event,stopEvent(recorded))?recorded:null;
  }
  function current(s) {
    if(!conflictSite(s)) return null;
    const state=s.localPublicationState, recorded=state.resolution, receipt=stopped(s);
    const entry=s.history[(recorded?.revision??0)-1];
    return receipt&&recorded?.revision>receipt.revision&&s.evidence.includes(conflict.resultFact)&&
      sameJSON(state.conflict,relation('resolved'))&&sameJSON(recorded,resolutionRecord(recorded.revision,receipt.revision))&&
      entry?.id===resolveId&&sameJSON(entry.args,resolveArgs)&&sameJSON(entry.event,resolutionEvent(recorded))?recorded:null;
  }
  function candidates(s,focus,add) {
    if(focus===target&&s.position===at&&allowed(s,rule)) {
      const ready=subjectReady(s)&&comparisonRevision(s,rule.compared)>0&&!s.evidence.includes(rule.resultFact)&&
        kinds.every(kind=>outputOpen(s,{pathId,materialId,at,target,kind}));
      add('haltPublication',focus,{variant:rule.id,cost:rule.cost,parameters:stopArgs,confirm:true,completed:Boolean(stopped(s)),
        blocked:ready?null:'尚缺核验记录或有效的现场印发路径。'});
    }
    if(focus===subject&&conflictSite(s)) {
      const ready=stopped(s)&&!s.evidence.includes(conflict.resultFact)&&canPursuePublicationConflict(s,conflictScope);
      add('resolvePublicationConflict',focus,{variant:rule.id,cost:conflict.cost,parameters:resolveArgs,
        completed:Boolean(current(s)),blocked:ready?null:'尚缺本次资料实际停印停发的依据。'});
    }
  }
  function arrive(next,link,event) {
    if(arrival?.edgeId!==link.id||!present(next,target)) return;
    const state=next.localPublicationState;
    const accepted=[];
    const attempts=kinds.map(kind=>{
      const request={pathId,materialId:arrival.materialId,at,target,kind};
      const delivered=deliverLocalPublication(next,request,output=>{
        accepted.push({...output,at,target,edgeId:link.id,revision:next.revision});
      });
      return {...request,delivered};
    });
    if(accepted.length) next.localPublicationState={...state,received:[...state.received,...accepted]};
    event.publicationOutputs=attempts;
  }

  function halt(s,next,event,learn) {
    const record=stopRecord(next.revision,comparisonRevision(s,rule.compared));
    next.localPublicationState={...s.localPublicationState,path:path('stopped'),stop:record};
    Object.assign(event,stopEvent(record));
    return learn([rule.resultFact]);
  }
  function resolve(s,next,event,learn) {
    const record=resolutionRecord(next.revision,stopped(s).revision);
    next.localPublicationState={...s.localPublicationState,conflict:relation('resolved'),resolution:record};
    Object.assign(event,resolutionEvent(record));
    return learn([conflict.resultFact]);
  }
  return {at:conflict.at,initial,candidates,arrive,halt,resolve,current,outputs:[rule.resultFact,conflict.resultFact],
    validOffer:offer=>offer.fieldEffect===rule.id&&offer.requires.includes(conflict.resultFact)};
}
