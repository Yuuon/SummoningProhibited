import {sameJSON} from './v03-engine.mjs';

// The unified-5, unified-7 and endorsed revocation actions and receipt formats from 349f641.

const operations={
  prepare:{verb:'preparePublicDisclosure',event:'public-disclosure-prepared'},
  publish:{verb:'publishDisclosure',event:'material-disclosed'},
  followup:{verb:'followPublicDisclosure',event:'public-disclosure-followed-up'},
};

const filedOperations={
  file:{verb:'fileDisclosureDossier',event:'dossier-filed'},
  public:{verb:'publishDossier',event:'dossier-published'},
  hearing:{verb:'verifyDossierHearing',event:'dossier-hearing-verified'},
};

export function createWorldPublicDisclosure(rule,context) {
  if(rule===undefined) return null;
  const {assert,only,key,records,facts,entities,fieldOrigins,subject,openedBySubject,refusals,accountability}=context;
  const {recordId,method,prepare,publish,followup,file,resolutions}=rule;
  const filed=method==='filed';
  assert(key(recordId)&&only(rule,['recordId','method',...(filed?['file','resolutions']:
    method==='hearing'?['prepare','publish']:['publish','followup'])]));
  assert(filed?file&&only(resolutions,['public','hearing'])&&resolutions.public&&resolutions.hearing:
    method==='hearing'?prepare&&publish:method==='materials'&&publish&&followup);
  const declared=filed?{file,...resolutions}:rule;
  const steps=Object.entries(filed?filedOperations:operations).flatMap(([stage,operation])=>
    declared[stage]?[{stage,...operation,data:declared[stage]}]:[]);
  if(method==='hearing') steps.find(step=>step.stage==='publish').event='hearing-dossier-submitted';
  assert(new Set(steps.map(step=>step.data.sourceAction)).size===steps.length);
  const upstream=new Map();
  const actionId=({verb,data})=>[verb,data.target,recordId].join(':');
  const args=({data})=>({targetId:data.target,recordId});
  for(const step of steps) {
    const {stage,data}=step;
    assert(only(data,['sourceAction','at','target','category','cost','resultFact','resultSource',
      'excludes','inputs','requiresIdentity','requiresOpened'])&&
      key(data.sourceAction)&&key(data.at)&&key(data.target)&&entities.get(data.target)?.at===data.at&&
      data.cost===1&&records(data.excludes)&&refusals?.every(r=>data.excludes.includes(r.claim))&&
      data.resultSource===data.target&&
      (data.target===subject?stage==='followup'&&data.category==='talk'&&
        data.requiresIdentity===true&&data.requiresOpened===true:
        data.category==='inspect'&&entities.get(data.target).kind==='object'&&
        data.requiresIdentity===undefined&&data.requiresOpened===undefined)&&
      Array.isArray(data.inputs)&&data.inputs.length>0&&
      new Set(data.inputs.map(input=>input?.fact)).size===data.inputs.length&&
      new Set(data.inputs.map(input=>input?.source)).size===data.inputs.length);
    const result=facts.get(data.resultFact);
    assert(result?.kind==='fact'&&key(data.resultSource)&&result.source===data.resultSource&&
      !result.identifies&&!result.derivedFrom&&!upstream.has(data.resultFact));
    for(const input of data.inputs) {
      assert(only(input,['fact','source','actionId'])&&input.fact!==data.resultFact&&key(input.source));
      const fact=facts.get(input.fact), prior=upstream.get(input.fact), origin=fieldOrigins?.get(input.actionId);
      assert(fact?.kind==='fact'&&fact.source===input.source&&!fact.derivedFrom&&
        (prior?input.actionId===actionId(prior):
          ['read','ask'].includes(origin?.kind)&&origin.target===input.source&&origin.facts.includes(input.fact)));
    }
    upstream.set(data.resultFact,step);
  }
  let originActions=null;
  if(filed) {
    const {public:open,hearing}=resolutions;
    const origins=file.inputs.map(input=>fieldOrigins.get(input.actionId));
    assert(origins.length===2&&origins.some(origin=>origin.kind==='ask'&&origin.target===subject&&origin.at===file.at&&
      origin.requiresIdentity===true&&origin.requiresOpened===true)&&origins.some(origin=>origin.kind==='read'&&origin.target!==subject)&&
      hearing.at===file.at&&hearing.target===file.target&&[open,hearing].every(step=>
        step.inputs.length===1&&step.inputs[0].fact===file.resultFact)&&
      open.excludes.includes(hearing.resultFact)&&hearing.excludes.includes(open.resultFact));
    originActions=new Set(file.inputs.map(input=>input.actionId));
  } else assert(method==='hearing'?prepare.at===publish.at&&prepare.target===publish.target&&
    publish.inputs.some(input=>input.fact===prepare.resultFact):
    followup.inputs.some(input=>input.fact===publish.resultFact));

  const initial=()=>({[recordId]:Object.fromEntries(steps.map(({stage})=>[stage,null]))});
  const allowed=(s,{data})=>!data.excludes.some(fact=>s.evidence.includes(fact));
  function revisionOf(s,input) {
    const prior=upstream.get(input.fact);
    if(prior) return recorded(s,prior)?.revision??0;
    const {target,variant,at}=fieldOrigins.get(input.actionId);
    return 1+s.history.findIndex(({id,args,event})=>id===input.actionId&&args.targetId===target&&
      event.type==='researched'&&event.target===target&&event.variant===variant&&event.facts?.includes(input.fact)&&
      (!originActions||event.at===at));
  }
  function inputsAt(s,step) {
    const inputs=step.data.inputs.map(input=>{
      const revision=revisionOf(s,input);
      if(!filed||step.stage!=='file'||fieldOrigins.get(input.actionId).kind!=='ask') return {...input,revision};
      const openedRevision=1+s.history.findIndex(({event})=>event.type==='opened'&&event.target===subject);
      return {...input,revision,openedRevision};
    });
    return inputs.every(input=>input.revision>0&&s.evidence.includes(input.fact)&&
      (input.openedRevision===undefined||input.openedRevision>0&&input.openedRevision<input.revision))?inputs:null;
  }
  function record(s,{stage,data},revision,inputs) {
    const {sourceAction,at,target,resultFact,resultSource}=data;
    const revocation=accountability&&stage==='publish'?accountability.revoke(s,revision,inputs):undefined;
    if(revocation===null) return null;
    return {recordId,method:filed&&stage!=='file'?stage:method,stage,sourceAction,at,target,resultFact,resultSource,revision,inputs,
      ...(revocation?{accountability:revocation}:{}),
      ...(filed&&stage!=='file'?{fileRevision:inputs[0].revision}:{})};
  }
  const eventFor=(step,receipt)=>({type:step.event,
    target:receipt.target,variant:recordId,at:receipt.at,disclosure:receipt,facts:[receipt.resultFact]});

  function recorded(s,step) {
    const receipt=s.publicDisclosureState[recordId][step.stage];
    if(!receipt||!s.evidence.includes(step.data.resultFact)||
      accountability&&step.stage==='publish'&&(!s.accountability||!sameJSON(s.accountability,receipt.accountability))) return null;
    const entry=s.history[receipt.revision-1], inputs=inputsAt(s,step);
    return inputs?.every(input=>input.revision<receipt.revision)&&
      sameJSON(receipt,record(s,step,receipt.revision,inputs))&&entry?.id===actionId(step)&&
      sameJSON(entry.args,args(step))&&sameJSON(entry.event,eventFor(step,receipt))?receipt:null;
  }
  function consentBasis(s,offer) {
    if(filed) {
      const [filing]=steps;
      const resolution=steps.find(step=>step.stage===offer.disclosureResolution);
      const state=s.publicDisclosureState[recordId];
      if(!resolution||!allowed(s,filing)||!allowed(s,resolution)||
        steps.some(step=>step!==filing&&step!==resolution&&state[step.stage])) return null;
      const accepted=recorded(s,resolution);
      return accepted?{disclosureRecordId:recordId,disclosureMethod:resolution.stage,fileRevision:accepted.fileRevision,
        disclosureRevision:accepted.revision,disclosureBasisRevision:accepted.revision}:null;
    }
    if(!steps.every(step=>allowed(s,step))) return null;
    const basis=recorded(s,steps.at(-1));
    const published=followup?recorded(s,upstream.get(publish.resultFact)):basis;
    return basis&&published?{disclosureRevision:published.revision,disclosureBasisRevision:basis.revision,
      ...(accountability?{accountabilityRevision:published.accountability.revision}:{})}:null;
  }
  function candidates(s,focus,add) {
    for(const step of steps) {
      const {data}=step;
      if(focus!==data.target||s.position!==data.at||!allowed(s,step)||
        data.requiresIdentity&&s.verified!==subject||data.requiresOpened&&!openedBySubject(s)) continue;
      const inputs=inputsAt(s,step);
      const ready=inputs&&(!accountability||step.stage!=='publish'||accountability.revoke(s,s.revision+1,inputs));
      add(step.verb,focus,{variant:recordId,category:data.category,cost:data.cost,parameters:args(step),
        completed:!!recorded(s,step),
        blocked:ready&&!s.evidence.includes(data.resultFact)?null:'尚缺本次办理所需的现场记录或材料。'});
    }
  }
  function apply(s,next,verb,event,learn) {
    const step=steps.find(step=>step.verb===verb);
    const receipt=record(s,step,next.revision,inputsAt(s,step));
    next.publicDisclosureState={[recordId]:{...s.publicDisclosureState[recordId],[step.stage]:receipt}};
    if(receipt.accountability) next.accountability=receipt.accountability;
    Object.assign(event,eventFor(step,receipt));
    return learn([step.data.resultFact]);
  }
  function authorized(s,offer,consent,event) {
    const basis=consentBasis(s,offer);
    return !!basis&&consent.revision>basis.disclosureBasisRevision&&
      Object.entries(basis).every(([field,revision])=>consent[field]===revision&&event?.[field]===revision);
  }

  function validOffer({publicDisclosure,disclosureResolution,requires}) {
    if(publicDisclosure!==recordId) return false;
    if(filed) return Object.hasOwn(resolutions,disclosureResolution)&&
      sameJSON(requires,[resolutions[disclosureResolution].resultFact]);
    return disclosureResolution===undefined&&sameJSON(requires,[steps.at(-1).data.resultFact]);
  }
  return {initial,candidates,apply,consentBasis,authorized,originActions,validOffer,
    events:steps.map(step=>step.event),outputs:[...upstream.keys()]};
}
