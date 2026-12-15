import {sameJSON} from './v03-engine.mjs';
import {createMaterialTrace,validateComparisonField} from './world-witnessed-check.mjs';

// The slip is scoped to one private comparison. Neither the evidence shown
// there nor any entry in the investigation history is consumed.
export function createPrivateReview(world,context) {
  const {privateReview:rule,identityProof,negotiation}=world;
  const {assert,only,key,facts,subject,at,sites,present,checks,comparisonRecords,refusals,
    offers,origins,binding}=context;
  assert(only(rule,['subject','at','comparison','sourceAction','condition','inputs','disposal','refusal','agreement']));
  const {comparison,sourceAction,condition,inputs,disposal}=rule;
  const check=checks.get(comparison), refusal=refusals.get(rule.refusal), offer=offers.get(rule.agreement);
  validateComparisonField(world,context,null,[comparison,disposal?.resultFact]);
  assert(sameJSON(negotiation.identity.visibleWith,[condition?.fact])&&sameJSON(offer?.visibleWith,[])&&
    rule.subject===subject&&rule.at===at&&sites.size===1&&sites.get(at)?.policy==='voluntary'&&
    key(sourceAction)&&checks.size===1&&check?.at===at&&check.cost===1&&!check.witness&&!check.prevention&&
    identityProof?.length===2&&Array.isArray(inputs)&&inputs.length===3&&
    sameJSON(check.materials.slice(0,2),identityProof)&&sameJSON(check.requires,[condition?.fact])&&
    refusals.size===1&&refusal?.target===subject&&refusal.at===at&&refusal.requiresOpened&&refusal.afterIdentity&&
    !refusal.requires.length&&sameJSON(check.excludes,[refusal.claim]));
  const trace=createMaterialTrace(check,{inputs},context,{direct:true,
    inputRequirements:new Map(identityProof.map(fact=>[fact,[condition.fact]]))});
  trace.validate(condition,[]);
  assert(condition.at===at&&inputs.slice(0,2).every(input=>input.at===at)&&
    inputs.every(input=>input.source!==condition.source)&&
    [condition,inputs[2]].every(record=>!facts.get(record.fact).identifies&&
      sameJSON(origins.get(record.actionId).hideWith,check.excludes)));
  assert(only(disposal,['sourceAction','requires','excludes','cost','resultFact'])&&
    key(disposal.sourceAction)&&sourceAction!==disposal.sourceAction&&disposal.cost===1&&
    sameJSON(disposal.requires,[comparison])&&sameJSON(disposal.excludes,check.excludes));
  const {resultFact}=disposal, fact=facts.get(resultFact);
  assert(fact?.source===subject&&fact.kind==='fact'&&!fact.identifies&&!fact.derivedFrom&&
    resultFact!==comparison&&sameJSON(refusal.excludes,[resultFact,refusal.claim])&&
    offers.size===1&&sameJSON(offer?.requires,[resultFact])&&sameJSON(offer.excludes,check.excludes));
  const available=s=>s.position===at&&present(s,subject)&&s.verified===subject&&!s.evidence.includes(refusal.claim);
  function basis(s,revision) {
    const proof=trace.provenance(s,revision), prior=trace.reading(s,condition);
    if(!available(s)||!proof||!prior||!proof.inputs.slice(0,2).every(input=>
      prior.revision<input.revision&&input.revision<proof.identityRevision)) return null;
    return {...proof,condition:prior,sourceAction};
  }
  function receiptFor(s,revision) {
    const compared=comparisonRecords(s).revisions.get(comparison);
    if(!compared||compared>=revision) return null;
    const entry=s.history[compared-1], proof=basis(s,compared);
    if(!proof||entry.id!=='compare:'+subject+':'+comparison||!sameJSON(entry.event.privateReview,proof)||
      !sameJSON(entry.args,{targetId:subject,materialIds:check.materials})||!sameJSON(entry.event.facts,[comparison])) return null;
    return {subject,at,sourceAction:disposal.sourceAction,record:'review-slip',comparison,
      comparisonRevision:compared,packSha256:binding.packSha256,bundleSha256:binding.bundleSha256,
      revision,resultFact,publicRegistration:false};
  }
  const outcome=receipt=>({type:'review-record-destroyed',target:subject,at,variant:resultFact,
    disposal:receipt,facts:[resultFact]});
  function completed(s) {
    const receipt=s.privateReviewReceipt;
    if(!receipt||receipt.revision>s.revision||!s.evidence.includes(resultFact)||
      !sameJSON(receipt,receiptFor(s,receipt.revision))) return null;
    const step=s.history[receipt.revision-1];
    return step?.id==='destroyReviewRecord:'+subject+':'+resultFact&&
      sameJSON(step.args,{targetId:subject,comparisonRevision:receipt.comparisonRevision})&&
      sameJSON(step.event,outcome(receipt))?
      {comparisonRevision:receipt.comparisonRevision,disposalRevision:receipt.revision}:null;
  }
  function authorized(s,consent,event) {
    const chain=completed(s);
    return !!chain&&consent.revision>chain.disposalRevision&&[consent,event].every(r=>
      r?.disposalRevision===chain.disposalRevision&&r.comparisonRevision===chain.comparisonRevision);
  }
  function candidates(s,add) {
    if(!available(s)) return;
    const receipt=receiptFor(s,s.revision+1);
    add('destroyReviewRecord',subject,{cost:disposal.cost,variant:resultFact,
      parameters:{comparisonRevision:receipt?.comparisonRevision??0},completed:!!s.privateReviewReceipt,
      blocked:receipt&&!s.evidence.includes(resultFact)?null:'尚未完成本人私验。'});
  }
  function apply(s,next,event,learn) {
    const receipt=receiptFor(s,next.revision);
    assert(receipt&&!s.privateReviewReceipt);
    next.privateReviewReceipt=receipt;
    Object.assign(event,outcome(receipt));
    return learn(event.facts);
  }
  return {
    events:['review-record-destroyed'],originActions:trace.originActions,
    initial:()=>({privateReviewReceipt:null}),
    ready:s=>basis(s,s.revision+1),
    confirm(s,next,event) { event.privateReview=basis(s,next.revision); },
    negotiationCandidates:candidates,apply,current:completed,authorized,
    consent(s,receipt,event) {
      const revisions=completed(s);
      Object.assign(receipt,revisions);
      Object.assign(event,revisions);
    },
    view:s=>({privateReviewReceipt:structuredClone(s.privateReviewReceipt)}),
  };
}
