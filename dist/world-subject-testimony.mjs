import {sameJSON} from './v03-engine.mjs';
import {createMaterialTrace,validateComparisonField} from './world-witnessed-check.mjs';

// A personal appearance is evidence of testimony only. Consent and the
// player's voluntary transfer remain separate actions.
export function createSubjectTestimony(world,context) {
  const {subjectTestimony:rule,negotiation}=world;
  const {assert,only,key,subject,at,checks,comparisonRecords,sites,present,refusals,offers,
    facts,origins,binding}=context;
  assert(only(rule,['subject','at','comparison','comparisonAction','inputs','sourceAction','requires',
    'excludes','resultFact','cost','refusal','agreement']));
  const {comparison,comparisonAction,inputs,sourceAction,resultFact}=rule;
  const check=checks.get(comparison), refusal=refusals.get(rule.refusal), offer=offers.get(rule.agreement);
  validateComparisonField(world,context,null,[comparison,resultFact]);
  assert(sameJSON(negotiation.identity.visibleWith,[])&&sameJSON(offer?.visibleWith,[])&&
    rule.subject===subject&&rule.at===at&&sites.size===1&&sites.get(at)?.policy==='voluntary'&&
    key(comparisonAction)&&key(sourceAction)&&comparisonAction!==sourceAction&&
    checks.size===1&&check?.at===at&&check.cost===1&&!check.witness&&!check.prevention&&
    !check.requires.length&&Array.isArray(inputs)&&inputs.length===3&&
    rule.cost===1&&sameJSON(rule.requires,[comparison])&&sameJSON(rule.excludes,check.excludes)&&
    refusals.size===1&&refusal?.target===subject&&refusal.at===at&&refusal.requiresOpened&&refusal.afterIdentity&&
    !refusal.requires.length&&sameJSON(check.excludes,[refusal.claim])&&
    sameJSON(refusal.excludes,[resultFact,refusal.claim])&&offers.size===1&&
    sameJSON(offer?.requires,[resultFact])&&sameJSON(offer.excludes,check.excludes));
  const trace=createMaterialTrace(check,{inputs},context,{direct:true});
  assert(inputs.every(r=>!facts.get(r.fact).identifies&&sameJSON(origins.get(r.actionId).hideWith,check.excludes))&&
    resultFact!==comparison&&[resultFact,comparison].every(id=>{
      const fact=facts.get(id);
      return fact?.kind==='fact'&&fact.source===subject&&!fact.identifies&&!fact.derivedFrom;
    }));

  function basis(s,revision) {
    const proof=trace.provenance(s,revision);
    return proof&&present(s,subject)?{...proof,sourceAction:comparisonAction}:null;
  }
  function receiptFor(s,testimonyRevision) {
    const revision=comparisonRecords(s).revisions.get(comparison);
    if(!revision||revision>=testimonyRevision) return null;
    const proof=basis(s,revision), entry=s.history[revision-1];
    if(!proof||entry.id!=='compare:'+subject+':'+comparison||
      !sameJSON(entry.args,{targetId:subject,materialIds:check.materials})||
      !sameJSON(entry.event.facts,[comparison])||!sameJSON(entry.event.testimonyBasis,proof)) return null;
    return {subject,at,sourceAction,comparisonAction,comparison,comparisonRevision:revision,
      identityRevision:proof.identityRevision,openedRevision:proof.openedRevision,inputs:proof.inputs,
      testimonyRevision,resultFact,packSha256:binding.packSha256,bundleSha256:binding.bundleSha256};
  }
  const outcome=receipt=>({type:'subject-testified',target:subject,at,variant:resultFact,receipt,facts:[resultFact]});
  function completed(s) {
    const receipt=s.testimonyReceipt;
    if(!receipt||receipt.testimonyRevision>s.revision||!s.evidence.includes(resultFact)||
      !sameJSON(receipt,receiptFor(s,receipt.testimonyRevision))) return null;
    const entry=s.history[receipt.testimonyRevision-1];
    return entry?.id==='giveTestimony:'+subject+':'+resultFact&&
      sameJSON(entry.args,{targetId:subject,comparisonRevision:receipt.comparisonRevision})&&
      sameJSON(entry.event,outcome(receipt))?
      {comparisonRevision:receipt.comparisonRevision,testimonyRevision:receipt.testimonyRevision}:null;
  }
  function authorized(s,consent,event) {
    const chain=completed(s);
    return !!chain&&consent.revision>chain.testimonyRevision&&[consent,event].every(r=>
      r?.testimonyRevision===chain.testimonyRevision&&r.comparisonRevision===chain.comparisonRevision);
  }
  function candidates(s,add) {
    if(s.position!==at||!present(s,subject)||s.verified!==subject||s.evidence.includes(refusal.claim)) return;
    const receipt=receiptFor(s,s.revision+1);
    add('giveTestimony',subject,{cost:rule.cost,variant:resultFact,
      parameters:{comparisonRevision:receipt?.comparisonRevision??0},completed:!!s.testimonyReceipt,
      blocked:receipt&&!s.evidence.includes(resultFact)?null:'尚未完成本人私验。'});
  }
  function apply(s,next,event,learn) {
    const receipt=receiptFor(s,next.revision);
    assert(receipt&&!s.testimonyReceipt);
    next.testimonyReceipt=receipt;
    Object.assign(event,outcome(receipt));
    return learn(event.facts);
  }
  return {
    events:['subject-testified'],originActions:trace.originActions,
    initial:()=>({testimonyReceipt:null}),
    ready:s=>basis(s,s.revision+1),
    confirm(s,next,event) { event.testimonyBasis=basis(s,next.revision); },
    negotiationCandidates:candidates,apply,current:completed,authorized,
    consent(s,receipt,event) {
      const revisions=completed(s);
      Object.assign(receipt,revisions);
      Object.assign(event,revisions);
    },
    view:s=>({testimonyReceipt:structuredClone(s.testimonyReceipt)}),
  };
}
