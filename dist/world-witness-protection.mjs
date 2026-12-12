import {sameJSON} from './v03-engine.mjs';
import {createMaterialTrace} from './world-witnessed-check.mjs';

// The shelter and the account are distinct sources. No shared person or travel is implied.
export function createWitnessProtection(rule,context) {
  if(rule===undefined) return null;
  const {assert,only,key,facts,entities,refusals,subject,at,pack,binding,direct}=context;
  const {review}=rule;
  assert(only(rule,['protection','independentAccount','inspection','refusal','review'])&&
    binding?.contract==='system-exploration'&&binding.readerVersion===(review?'unified-35':'unified-34')&&
    binding.caseId===pack.id&&binding.configId===pack.configId&&binding.packVersion===pack.version&&
    [binding.packSha256,binding.bundleSha256].every(hash=>/^[0-9a-f]{64}$/.test(hash)));
  const {protection,independentAccount:account,inspection,refusal}=rule;
  const steps=[protection,account,inspection];
  for(const step of steps) {
    assert(only(step,['sourceAction','actionId','at','target','fact'])&&key(step.sourceAction));
    const entity=entities.get(step.target), fact=facts.get(step.fact);
    assert(entity?.kind==='object'&&entity.at===step.at&&entity.visualKind==='ledger'&&
      fact?.kind==='fact'&&!fact.identifies&&!fact.derivedFrom&&fact.source===step.target);
  }
  const rejected=refusals.get(refusal);
  assert(steps.every(s=>s.target!==subject)&&['sourceAction','target','fact'].every(k=>new Set(steps.map(s=>s[k])).size===3)&&
    protection.actionId==='protectWitness:'+protection.target&&account.at===protection.at&&
    refusals.size===1&&rejected?.target===subject&&rejected.at===at&&rejected.claim===refusal&&
    rejected.afterIdentity&&rejected.requiresOpened&&!rejected.requires.length&&
    rejected.excludes.includes(protection.fact)&&rejected.excludes.includes(refusal)&&!rejected.excludes.includes(account.fact));

  const inputs=[inspection,account].map(({fact,target:source,at,actionId})=>({fact,source,at,actionId}));
  const trace=createMaterialTrace({materials:inputs.map(input=>input.fact)},{inputs},context,
    {direct:true,inputRequirements:new Map([[account.fact,[protection.fact]]])});
  for(const input of inputs) {
    const topic=pack.world.fieldwork.topics.find(t=>t.id===input.fact);
    assert(input.actionId==='read:'+input.source+':'+input.fact&&direct.filter(id=>id===input.fact).length===1&&
      only(topic,['id','target','at','kind','records','requires','hideWith'])&&sameJSON(topic.hideWith,[refusal]));
  }

  function receipt(protectionRevision) {
    const {sourceAction,target,at,fact:resultFact}=protection;
    return {sourceAction,target,at,resultFact,protectionRevision,
      packSha256:binding.packSha256,bundleSha256:binding.bundleSha256};
  }
  function current(s) {
    const saved=s.witnessProtection?.protection, revision=saved?.protectionRevision;
    const step=s.history[revision-1];
    return Number.isSafeInteger(revision)&&revision>0&&revision<=s.revision&&
      step?.id===protection.actionId&&step.args?.targetId===protection.target&&
      step.event?.type==='witness-protected'&&step.event.at===protection.at&&step.event.target===protection.target&&
      sameJSON(step.event.facts,[protection.fact])&&s.evidence.includes(protection.fact)&&
      sameJSON(saved,receipt(revision))&&sameJSON(saved,step.event.protection);
  }
  function candidates(s,target,add) {
    if(target===protection.target&&s.position===protection.at&&!s.evidence.includes(refusal))
      add('protectWitness',target,{cost:1,completed:!!s.witnessProtection?.protection||s.evidence.includes(protection.fact)});
  }
  function protect(next,event,learn) {
    event.type='witness-protected';
    event.at=next.position;
    event.protection=receipt(next.revision);
    next.witnessProtection={protection:event.protection,account:null};
    return learn([protection.fact]);
  }
  function accountReceipt(protectionRevision,accountRevision) {
    const {sourceAction,target,at,fact:resultFact}=account;
    return {sourceAction,target,at,resultFact,protectionRevision,accountRevision};
  }
  function recordAccount(s,next,event) {
    assert(current(s)&&event.target===account.target&&event.at===account.at&&sameJSON(event.facts,[account.fact]));
    event.account=accountReceipt(s.witnessProtection.protection.protectionRevision,next.revision);
    next.witnessProtection={...s.witnessProtection,account:event.account};
  }
  const prefix={resultFact:protection.fact,accountId:account.actionId,originActions:trace.originActions,
    current,candidates,protect,recordAccount};
  if(review===undefined) return prefix;

  // The comparison and the completed review share one revision. No new actor or discretionary outcome.
  const {materialChecks,offers}=pack.world.negotiation;
  const check=materialChecks?.[0], offer=offers[0], result=facts.get(review?.resultFact);
  assert(only(review,['sourceAction','actionId','at','subject','resultFact','agreement'])&&
    key(review.sourceAction)&&!steps.some(s=>s.sourceAction===review.sourceAction)&&
    review.subject===subject&&review.at===at&&inspection.at===at&&result?.kind==='fact'&&
    result.source===subject&&!result.derivedFrom&&!result.identifies&&
    review.actionId==='compare:'+subject+':'+review.resultFact&&
    materialChecks?.length===1&&only(check,['at','target','materials','requires','excludes','requiresOpened','resultFact','cost'])&&
    check.cost===1&&check.target===subject&&check.at===at&&check.requiresOpened&&check.resultFact===review.resultFact&&
    sameJSON(check.materials,[inspection.fact,account.fact])&&sameJSON(check.requires,[])&&sameJSON(check.excludes,[refusal])&&
    sameJSON(rejected.excludes,[review.resultFact,refusal,protection.fact])&&
    offers.length===1&&only(offer,['id','requires','visibleWith','excludes'])&&offer.id===review.agreement&&
    sameJSON(offer.requires,[review.resultFact])&&sameJSON(offer.excludes,[refusal])&&sameJSON(offer.visibleWith,[]));

  function basis(s,reviewRevision) {
    if(!current(s)||s.evidence.includes(refusal)) return null;
    const opening=trace.opening(s,reviewRevision), readings=trace.upstream(s,reviewRevision);
    if(!opening||!readings) return null;
    const [{revision:inspectionRevision},{revision:accountRevision}]=readings;
    const {protectionRevision,packSha256,bundleSha256}=s.witnessProtection.protection;
    const expected=accountReceipt(protectionRevision,accountRevision);
    if(protectionRevision>=accountRevision||!sameJSON(s.witnessProtection.account,expected)||
      !sameJSON(s.history[accountRevision-1].event.account,expected)) return null;
    return {type:'independent-review-completed',subject,at,sourceAction:review.sourceAction,resultFact:review.resultFact,
      packSha256,bundleSha256,protectionRevision,accountRevision,inspectionRevision,...opening,reviewRevision};
  }

  function recorded(s,revision) {
    const step=s.history[revision-1];
    if(step?.id!==review.actionId||!sameJSON(step.event.facts,[review.resultFact])) return false;
    const expected=basis(s,revision);
    return !!expected&&sameJSON(s.independentReviewReceipt,expected)&&sameJSON(step.event.independentReview,expected);
  }
  function authorized(s,receipt,event) {
    const revision=s.independentReviewReceipt?.reviewRevision;
    return revision>0&&revision<receipt.revision&&receipt.reviewRevision===revision&&event?.reviewRevision===revision&&
      receipt.offerId===review.agreement&&s.history[receipt.revision-1]?.id==='offer:'+subject+':'+review.agreement&&
      context.comparisonRevision(s,review.resultFact)===revision;
  }
  return {...prefix,review:{basis,recorded,authorized}};
}
