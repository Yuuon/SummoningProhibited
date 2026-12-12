import {sameJSON} from './v03-engine.mjs';
import {createHotspotPrevention} from './world-prevention.mjs';

const operations={
  prepare:{verb:'preparePublicDisclosure',event:'public-disclosure-prepared'},
  publish:{verb:'publishDisclosure',event:'material-disclosed'},
  followup:{verb:'followPublicDisclosure',event:'public-disclosure-followed-up'},
};

// These two independent receipts may be obtained in either order. The
// original witness then archives the subject's publication, not a new text.
export const witnessedOperations={
  permit:{verb:'issueDisclosurePermit',event:'disclosure-permitted'},
  contract:{verb:'signWitnessContract',event:'witness-contract-signed'},
  publish:{verb:'publishDisclosure',event:'statement-published'},
  followup:{verb:'followPublicDisclosure',event:'statement-archived'},
};

const filedOperations={
  file:{verb:'fileDisclosureDossier',event:'dossier-filed'},
  public:{verb:'publishDossier',event:'dossier-published'},
  hearing:{verb:'verifyDossierHearing',event:'dossier-hearing-verified'},
};

export function createWorldPublicDisclosure(rule,context) {
  if(rule===undefined) return null;
  const {assert,only,key,records,facts,entities,fieldOrigins,subject,openedBySubject}=context;
  const filed=rule?.method==='filed', independent=rule?.method==='independent-witness';
  const witnessed=rule?.method==='witnessed-statement';
  assert(only(rule,witnessed?['recordId','method',...Object.keys(witnessedOperations)]:filed?['recordId','method','file','resolutions']:independent?
    ['recordId','method','publish','prevention']:['recordId','method','prepare','publish','followup'])&&key(rule.recordId));
  const {recordId,method,prepare,publish,followup,file,resolutions,permit,contract}=rule;
  const statement=method==='subject-statement'||witnessed;
  const {accountability,binding}=context;
  assert(witnessed?permit&&contract&&publish&&followup:
    independent?!!publish&&!!rule.prevention:filed?file&&only(resolutions,['public','hearing'])&&resolutions.public&&resolutions.hearing:
    method==='hearing'||statement?!!prepare&&!!publish&&!followup:method==='materials'&&!prepare&&!!followup);
  const prevention=independent?createHotspotPrevention(rule.prevention,publish,context):null;
  const declared=filed?{file,...resolutions}:rule;
  const steps=Object.entries(witnessed?witnessedOperations:filed?filedOperations:operations).flatMap(([stage,operation])=>
    declared[stage]?[{stage,...operation,data:declared[stage]}]:[]);
  const upstream=new Map();
  const actionId=({verb,data})=>[verb,data.target,recordId].join(':');
  const args=({data})=>({targetId:data.target,recordId});
  for(const step of steps) {
    const {stage,data}=step;
    assert(only(data,['sourceAction','at','target','category','cost','resultFact','resultSource',
      'excludes','inputs','requiresIdentity','requiresOpened'])&&
      key(data.sourceAction)&&key(data.at)&&key(data.target)&&entities.get(data.target)?.at===data.at&&
      ['talk','inspect'].includes(data.category)&&data.cost===1&&records(data.excludes)&&
      (data.requiresIdentity===undefined||data.requiresIdentity===true&&data.target===subject&&
        (stage==='followup'||statement&&stage==='publish'))&&
      (data.requiresOpened===undefined||data.requiresOpened===true&&data.requiresIdentity===true)&&
      Array.isArray(data.inputs)&&(witnessed&&(stage==='permit'||stage==='contract')?data.inputs.length===0:data.inputs.length>0)&&
      new Set(data.inputs.map(input=>input?.fact)).size===data.inputs.length&&
      new Set(data.inputs.map(input=>input?.source)).size===data.inputs.length);
    const result=facts.get(data.resultFact);
    assert(result?.kind==='fact'&&key(data.resultSource)&&result.source===data.resultSource&&
      !result.identifies&&!result.derivedFrom&&!upstream.has(data.resultFact));
    for(const input of data.inputs) {
      assert(only(input,['fact','source','actionId'])&&input.fact!==data.resultFact&&key(input.source));
      const fact=facts.get(input.fact), prior=upstream.get(input.fact), origin=fieldOrigins?.get(input.actionId);
      assert(fact?.kind==='fact'&&fact.source===input.source&&!fact.derivedFrom&&
        (prevention&&input.fact===prevention.resultFact?input.actionId===prevention.actionId&&input.source===prevention.target:
          prior?input.actionId===actionId(prior):
          ['read','ask'].includes(origin?.kind)&&origin.target===input.source&&origin.facts.includes(input.fact)));
    }
    upstream.set(data.resultFact,step);
  }
  let originActions=null;
  if(witnessed) {
    const {refusals}=context, claims=[...refusals.values()].map(r=>r.claim);
    assert(binding?.readerVersion==='unified-33'&&!accountability&&
      [binding.packSha256,binding.bundleSha256].every(hash=>typeof hash==='string'&&/^[0-9a-f]{64}$/.test(hash))&&
      new Set(steps.map(step=>step.data.sourceAction)).size===4&&
      new Set([permit.target,contract.target,subject]).size===3&&
      publish.target===subject&&publish.category==='talk'&&publish.requiresIdentity&&publish.requiresOpened&&
      followup.target===contract.target&&sameJSON(followup.inputs.map(i=>i.fact),[publish.resultFact])&&
      sameJSON(publish.inputs.map(i=>i.fact),[permit.resultFact,contract.resultFact]));
    for(const {data} of steps) assert(data.at===publish.at&&data.resultSource===data.target&&
      sameJSON(data.excludes,claims)&&(data===publish||
        data.category==='inspect'&&entities.get(data.target).kind==='object'&&!data.requiresIdentity&&!data.requiresOpened));
    assert(claims.length>0&&[...refusals.values()].every(r=>r.target===subject&&r.at===publish.at&&
      r.afterIdentity&&r.requiresOpened&&!r.requires.length&&sameJSON(r.excludes,[followup.resultFact,...claims])));
  } else if(independent) {
    const [original,credential,stop]=publish.inputs;
    assert(publish.category==='inspect'&&publish.target!==subject&&publish.resultSource===publish.target&&
      entities.get(publish.target).kind==='object'&&publish.inputs.length===3&&
      credential.source===publish.target&&stop.fact===prevention.resultFact);
    originActions=new Set();
    for(const input of [original,credential]) {
      const origin=fieldOrigins?.get(input.actionId);
      assert(origin?.kind==='read'&&origin.at===entities.get(input.source)?.at&&input.source!==subject&&
        !facts.get(input.fact).identifies&&sameJSON(origin.facts,[input.fact])&&!origin.requires.length);
      originActions.add(input.actionId);
    }
  } else if(statement) {
    // The channel is prepared at its own hotspot. Only the subject can make the statement.
    assert(prepare.category==='inspect'&&prepare.target!==subject&&prepare.resultSource===prepare.target&&
      prepare.inputs.length===1&&prepare.inputs[0].source===prepare.target&&prepare.at===publish.at&&
      publish.target===subject&&publish.resultSource===subject&&publish.category==='talk'&&
      publish.requiresIdentity&&publish.requiresOpened&&publish.sourceAction!==prepare.sourceAction&&
      publish.inputs.length===2&&publish.inputs.some(input=>input.fact===prepare.resultFact));
    const independent=publish.inputs.find(input=>input.fact!==prepare.resultFact);
    assert(independent.source!==subject&&independent.source!==prepare.target);
    originActions=new Set();
    for(const input of [prepare.inputs[0],independent]) {
      const origin=fieldOrigins.get(input.actionId);
      assert(origin?.kind==='read'&&origin.at===entities.get(input.source)?.at&&!facts.get(input.fact).identifies);
      originActions.add(input.actionId);
    }
  } else if(filed) {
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
    if(prevention&&input.fact===prevention.resultFact) return prevention.revision(s);
    const prior=upstream.get(input.fact);
    if(prior) return recorded(s,prior)?.revision??0;
    const {target,variant,at}=fieldOrigins.get(input.actionId);
    return 1+s.history.findIndex(({id,args,event})=>id===input.actionId&&args.targetId===target&&
      event.type==='researched'&&event.target===target&&event.variant===variant&&event.facts?.includes(input.fact)&&
      (!originActions||event.at===at)&&(!independent||sameJSON(event.facts,[input.fact])));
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
  function statementIdentity(s) {
    if(s.verified!==subject) return 0;
    return 1+s.history.findIndex(({id,args,event})=>id==='verify:'+subject&&args.targetId===subject&&
      event.type==='identified'&&event.target===subject&&event.outcome==='confirmed');
  }
  function statementOpening(s,identity=statementIdentity(s)) {
    return identity&&1+s.history.findIndex(({id,args,event},i)=>i>=identity&&id==='negotiate:'+subject&&
      args.targetId===subject&&event.type==='opened'&&event.target===subject);
  }
  function record(s,{stage,data},revision,inputs) {
    const {sourceAction,at,target,resultFact,resultSource}=data;
    const identityRevision=statement&&stage==='publish'?statementIdentity(s):undefined;
    const openedRevision=identityRevision===undefined?undefined:statementOpening(s,identityRevision);
    if(openedRevision!==undefined&&(!openedRevision||openedRevision>=revision)) return null;
    const revocation=accountability&&stage==='publish'?accountability.revoke(s,revision,inputs):undefined;
    if(revocation===null) return null;
    return {recordId,method:filed&&stage!=='file'?stage:method,stage,sourceAction,at,target,resultFact,resultSource,revision,inputs,
      ...(witnessed?{packSha256:binding.packSha256,bundleSha256:binding.bundleSha256,readerVersion:binding.readerVersion}:{}),
      ...(witnessed&&stage==='publish'?{identityRevision,permitRevision:inputs[0].revision,contractRevision:inputs[1].revision}:{}),
      ...(witnessed&&stage==='followup'?{publicationRevision:inputs[0].revision,
        contractRevision:s.publicDisclosureState[recordId].publish.contractRevision}:{}),
      ...(revocation?{accountability:revocation}:{}),
      ...(openedRevision?{openedRevision}:{}),
      ...(independent?{credentialRevision:inputs[1].revision,preventionRevision:inputs[2].revision}:{}),
      ...(filed&&stage!=='file'?{fileRevision:inputs[0].revision}:{})};
  }
  const eventFor=(step,receipt)=>({type:step.stage==='publish'&&method==='hearing'?'hearing-dossier-submitted':step.event,
    target:receipt.target,variant:recordId,at:receipt.at,disclosure:receipt,facts:[receipt.resultFact]});

  function recorded(s,step) {
    const receipt=s.publicDisclosureState[recordId][step.stage];
    if(!receipt||!s.evidence.includes(step.data.resultFact)||
      witnessed&&(!Number.isSafeInteger(receipt.revision)||receipt.revision<1||receipt.revision>s.revision)||
      accountability&&step.stage==='publish'&&(!s.accountability||!sameJSON(s.accountability,receipt.accountability))||
      independent&&s.preventionState.completionRevision!==receipt.revision) return null;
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
      ...(witnessed?{permitRevision:published.permitRevision,contractRevision:published.contractRevision}:{}),
      ...(accountability?{accountabilityRevision:published.accountability.revision}:{})}:null;
  }
  function candidates(s,focus,add) {
    prevention?.candidates(s,focus,add);
    for(const step of steps) {
      const {data}=step;
      if(focus!==data.target||s.position!==data.at||!allowed(s,step)||
        data.requiresIdentity&&s.verified!==subject||data.requiresOpened&&!(statement?statementOpening(s):openedBySubject(s))) continue;
      const inputs=inputsAt(s,step);
      const ready=inputs&&(!accountability||step.stage!=='publish'||accountability.revoke(s,s.revision+1,inputs));
      add(step.verb,focus,{variant:recordId,category:data.category,cost:data.cost,parameters:args(step),
        completed:!!recorded(s,step),
        blocked:ready&&!s.evidence.includes(data.resultFact)?null:'尚缺本次办理所需的现场记录或材料。'});
    }
  }
  function apply(s,next,verb,event,learn) {
    if(verb==='preventAtSite') return prevention.apply(s,next,event,learn);
    const step=steps.find(step=>step.verb===verb);
    const receipt=record(s,step,next.revision,inputsAt(s,step));
    next.publicDisclosureState={[recordId]:{...s.publicDisclosureState[recordId],[step.stage]:receipt}};
    if(receipt.accountability) next.accountability=receipt.accountability;
    Object.assign(event,eventFor(step,receipt));
    const message=learn([step.data.resultFact]);
    prevention?.completed(s,next,receipt.preventionRevision);
    return message;
  }
  function authorized(s,offer,consent,event) {
    const basis=consentBasis(s,offer);
    return !!basis&&consent.revision>basis.disclosureBasisRevision&&
      (!(statement||independent)||event?.type==='agreed'&&event.target===subject&&event.offer===offer.id)&&
      Object.entries(basis).every(([field,revision])=>consent[field]===revision&&event?.[field]===revision);
  }

  return {initial,candidates,apply,consentBasis,authorized,originActions,prevention,
    outputs:[...upstream.keys(),...(prevention?[prevention.resultFact]:[])],
    validOffer:offer=>offer.publicDisclosure===recordId&&(witnessed?
      offer.disclosureResolution===undefined&&sameJSON(offer.requires,[followup.resultFact])&&
        sameJSON(offer.excludes,followup.excludes)&&!offer.visibleWith?.length&&!offer.present&&!offer.cost:
      filed?
      Object.hasOwn(resolutions,offer.disclosureResolution)&&offer.requires.includes(resolutions[offer.disclosureResolution].resultFact)&&
        !Object.entries(resolutions).some(([stage,data])=>stage!==offer.disclosureResolution&&offer.requires.includes(data.resultFact)):
      offer.disclosureResolution===undefined&&offer.requires.includes(steps.at(-1).data.resultFact))};
}
