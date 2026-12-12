import {sameJSON} from './v03-engine.mjs';
import {createMaterialTrace} from './world-witnessed-check.mjs';

// A closed sequence. A shared boundary is visited twice, then a distinct
// site is checked. None of these encounters needs the subject's presence.
export const siteTrialStages=[
  {key:'release',verb:'releaseTracking',type:'tracking-released'},
  {key:'rangeCheck',verb:'checkContractRange',type:'contract-range-checked'},
  {key:'siteCheck',verb:'checkReturnSite',type:'return-site-checked'},
];

export function createSiteTrial(rule,context) {
  const {assert,only,key,subject,at,facts,entities,refusals,present,binding,pack}=context;
  const {world,story}=pack;
  const {id,operation,action,previewSite,inputs}=rule;
  const refusal=refusals.get(rule.refusal);
  const {settlement}=rule;
  const full=settlement!==undefined;
  // The preview-only binding cannot acquire an executable destination by
  // adding an offer or changing the reader on a saved envelope.
  assert(only(rule,['id','operation','at','subject','previewSite','inputs','release','rangeCheck','siteCheck','action','refusal','settlement'])&&
    key(id)&&rule.subject===subject&&rule.at===at&&operation==='site-return-preview'&&
    sameJSON(previewSite,{recipientId:subject,at,policy:'voluntary'})&&
    only(world,['entities','links','inventory','facts','negotiation','identitySources','identityProof',
      'fieldwork','refusals','fieldTrial','returnSites'])&&world.inventory.length===0&&
    only(world.negotiation,['offers','identity'])&&
    (full?only(settlement,['agreement','departure'])&&key(settlement.agreement)&&key(settlement.departure)&&
      settlement.agreement!==settlement.departure&&world.negotiation.offers.length===1&&
      sameJSON(world.returnSites,[{at,policy:'voluntary'}])&&
      sameJSON(Object.keys(story.receipts),[settlement.agreement])&&story.endings?.length===1&&
      sameJSON(story.endings[0].when,{event:'returned',target:subject,basis:'voluntary',offer:settlement.agreement}):
      !world.returnSites.length&&!world.negotiation.offers.length&&!story.endings?.length&&!Object.keys(story.receipts??{}).length)&&
    only(world.fieldwork,['topics','actors','routes','anchors','relocations'])&&
    ['actors','routes','anchors','relocations'].every(k=>!world.fieldwork[k]?.length)&&
    binding?.contract==='system-exploration'&&binding.readerVersion===(full?'unified-39':'unified-38')&&
    binding.caseId===pack.id&&binding.configId===pack.configId&&binding.packVersion===pack.version&&
    [binding.packSha256,binding.bundleSha256].every(hash=>/^[0-9a-f]{64}$/.test(hash)));
  assert(refusals.size===1&&refusal?.claim===rule.refusal&&refusal.at===at&&refusal.target===subject&&
    refusal.afterIdentity&&refusal.requiresOpened&&!refusal.requires.length&&
    sameJSON(refusal.excludes,[action?.resultFact,rule.refusal])&&
    world.identitySources===2&&world.identityProof?.length===2&&world.fieldwork.topics.length===2&&
    Array.isArray(inputs)&&inputs.length===2);
  const trace=createMaterialTrace({materials:world.identityProof},{inputs},context,{direct:true});
  const stages=siteTrialStages.map(({key})=>rule[key]);
  const all=[...stages,action];
  for(const [i,step] of all.entries()) {
    assert(only(step,['sourceAction','target','at','cost','requires','excludes','resultFact']));
    const entity=entities.get(step.target), fact=facts.get(step.resultFact);
    assert(key(step.sourceAction)&&entity?.at===step.at&&step.cost===1&&
      (step===action?step.target===subject&&step.at===at:entity.kind==='object'&&entity.visualKind==='ledger')&&
      fact?.kind==='fact'&&fact.source===step.target&&!fact.derivedFrom&&!fact.identifies&&
      sameJSON(step.requires,i?[all[i-1].resultFact]:[])&&sameJSON(step.excludes,[rule.refusal]));
  }
  const [release,range,site]=stages;
  assert(release.target===range.target&&release.at!==at&&site.at===at&&
    ['sourceAction','resultFact'].every(k=>new Set(all.map(step=>step[k])).size===4));
  const {packSha256,bundleSha256}=binding;
  const identity={trialId:id,packSha256,bundleSha256};
  const initial=()=>({release:null,rangeCheck:null,siteCheck:null});
  function record(i,revision,prior) {
    const {sourceAction,target,at,resultFact}=stages[i];
    return {...identity,sourceAction,target,at,resultFact,revision,
      ...(i===0?{released:true}:i===1?{releaseRevision:prior.release.revision}:
        {rangeRevision:prior.rangeCheck.revision})};
  }
  const outcome=(i,receipt)=>({type:siteTrialStages[i].type,target:receipt.target,at:receipt.at,
    variant:receipt.resultFact,facts:[receipt.resultFact],receipt});

  // Replay the preceding prefix, including the exact action at each revision.
  // The two receipts from the same target must never stand in for each other.
  function prefix(s,count,before) {
    const prior=s.fieldTrialState?.environment;
    if(!prior||s.history.length!==s.revision||s.evidence.includes(rule.refusal)) return null;
    let previous=0;
    for(let i=0;i<count;i++) {
      const {key,verb}=siteTrialStages[i], receipt=prior[key], {target,resultFact}=stages[i];
      const revision=receipt?.revision;
      if(!Number.isSafeInteger(revision)||revision<=previous||revision>=before||revision>s.revision) return null;
      const expected=record(i,revision,prior), entry=s.history[revision-1];
      if(!sameJSON(receipt,expected)||entry?.id!==[verb,target,resultFact].join(':')||
        !sameJSON(entry.args,{targetId:target,trialId:id})||!sameJSON(entry.event,outcome(i,expected))||
        !s.evidence.includes(resultFact)) return null;
      previous=revision;
    }
    return prior;
  }
  function environmentCandidates(s,target,add) {
    if(s.evidence.includes(rule.refusal)) return;
    for(const [i,step] of stages.entries()) {
      if(target!==step.target||s.position!==step.at) continue;
      const {verb,key}=siteTrialStages[i];
      add(verb,target,{cost:step.cost,variant:step.resultFact,parameters:{trialId:id},
        completed:!!s.fieldTrialState.environment[key]||s.evidence.includes(step.resultFact),
        blocked:prefix(s,i,s.revision+1)?null:'尚缺现场核验依据。'});
    }
  }
  function applyEnvironment(s,next,verb,event,learn) {
    const i=siteTrialStages.findIndex(step=>step.verb===verb), step=stages[i];
    const prior=prefix(s,i,next.revision);
    assert(prior&&step.target===event.target&&step.at===s.position&&present(s,step.target));
    const receipt=record(i,next.revision,prior);
    next.fieldTrialState={...s.fieldTrialState,environment:{...prior,[siteTrialStages[i].key]:receipt}};
    Object.assign(event,outcome(i,receipt));
    return learn(event.facts);
  }
  function trialRecord(s,revision) {
    const prior=prefix(s,stages.length,revision), dialogue=trace.opening(s,revision);
    if(!prior||!dialogue||!present(s,subject)||s.position!==previewSite.at) return null;
    const proof=trace.upstream(s,dialogue.identityRevision);
    if(!proof||!sameJSON(s.history[dialogue.identityRevision-1].args.evidenceIds,world.identityProof)) return null;
    return {...identity,operation,sourceAction:action.sourceAction,subject,at,...dialogue,
      releaseRevision:prior.release.revision,rangeRevision:prior.rangeCheck.revision,
      siteRevision:prior.siteCheck.revision,preview:{...previewSite,stopped:true,returned:false},
      resultFact:action.resultFact,revision};
  }
  function validOffer(offer) {
    return full&&sameJSON(offer,{id:settlement.agreement,fieldTrial:id,requires:[action.resultFact],
      visibleWith:[],excludes:[rule.refusal]});
  }
  function consentBasis(trial) {
    const {releaseRevision,rangeRevision,siteRevision,identityRevision,openedRevision}=trial;
    return {trialRevision:trial.revision,siteBasis:{...identity,subject,at,sourceAction:action.sourceAction,
      releaseRevision,rangeRevision,siteRevision,identityRevision,openedRevision}};
  }
  function accepted(s,receipt,event,result) {
    const entry=s.history[receipt.revision-1];
    return full&&entry?.id==='offer:'+subject+':'+settlement.agreement&&
      sameJSON(entry.args,{targetId:subject,offerId:settlement.agreement})&&
      [receipt,event].every(r=>sameJSON(r?.siteBasis,result.siteBasis));
  }
  return {originActions:trace.originActions,outputs:all.map(step=>step.resultFact),initial,
    trialRecord,environmentCandidates,applyEnvironment,validOffer,accepted,...(full?{consentBasis}:{})};
}
