import {sameJSON} from './v03-engine.mjs';
import {createMaterialTrace,validateComparisonField} from './world-witnessed-check.mjs';

// The shelter and the account are distinct sources. No shared person or travel is implied.
export function createWitnessProtection(world,context) {
  const {assert,only,key,facts,entities,refusals,subject,at,binding,comparisonRecords}=context;
  const {witnessProtection:rule,negotiation}=world;
  assert(only(rule,['protection','independentAccount','inspection','refusal','review'])&&rule.review);
  const {review,protection,independentAccount:account,inspection,refusal}=rule;
  validateComparisonField(world,context,null,[protection.fact,review.resultFact]);
  assert(sameJSON(negotiation.identity.visibleWith,[]));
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

  const {materialChecks,offers}=negotiation;
  assert(materialChecks?.length===1);
  const [check]=materialChecks,[offer]=offers;
  const inputs=[inspection,account].map(({fact,target:source,at,actionId})=>({fact,source,at,actionId}));
  const trace=createMaterialTrace(check,{inputs},context,
    {direct:true,inputRequirements:new Map([[account.fact,[protection.fact]]])});
  for(const input of inputs) {
    const topic=world.fieldwork.topics.find(t=>t.id===input.fact);
    assert(input.actionId==='read:'+input.source+':'+input.fact&&
      only(topic,['id','target','at','kind','records','requires','hideWith'])&&sameJSON(topic.hideWith,[refusal]));
  }

  function receipt(protectionRevision) {
    const {sourceAction,target,at,fact:resultFact}=protection;
    return {sourceAction,target,at,resultFact,protectionRevision,
      packSha256:binding.packSha256,bundleSha256:binding.bundleSha256};
  }
  function hasProtection(s) {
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
  function apply(s,next,event,learn) {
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
    assert(hasProtection(s)&&event.target===account.target&&event.at===account.at&&sameJSON(event.facts,[account.fact]));
    event.account=accountReceipt(s.witnessProtection.protection.protectionRevision,next.revision);
    next.witnessProtection={...s.witnessProtection,account:event.account};
  }
  // The comparison and the completed review share one revision. No new actor or discretionary outcome.
  assert(only(review,['sourceAction','actionId','at','subject','resultFact','agreement'])&&
    key(review.sourceAction)&&!steps.some(s=>s.sourceAction===review.sourceAction)&&
    review.subject===subject&&review.at===at&&inspection.at===at&&review.resultFact===check.resultFact&&
    review.actionId==='compare:'+subject+':'+check.resultFact&&
    check.cost===1&&!check.requires.length&&sameJSON(check.excludes,[refusal])&&
    sameJSON(rejected.excludes,[review.resultFact,refusal,protection.fact])&&
    offer.id===review.agreement&&
    sameJSON(offer.requires,[review.resultFact])&&sameJSON(offer.excludes,[refusal])&&sameJSON(offer.visibleWith,[]));

  function basis(s,reviewRevision) {
    if(!hasProtection(s)) return null;
    const proof=trace.provenance(s,reviewRevision);
    if(!proof) return null;
    const {identityRevision,openedRevision,inputs:[{revision:inspectionRevision},{revision:accountRevision}]}=proof;
    const {protectionRevision,packSha256,bundleSha256}=s.witnessProtection.protection;
    const expected=accountReceipt(protectionRevision,accountRevision);
    if(protectionRevision>=accountRevision||!sameJSON(s.witnessProtection.account,expected)||
      !sameJSON(s.history[accountRevision-1].event.account,expected)) return null;
    return {type:'independent-review-completed',subject,at,sourceAction:review.sourceAction,resultFact:review.resultFact,
      packSha256,bundleSha256,protectionRevision,accountRevision,inspectionRevision,identityRevision,openedRevision,reviewRevision};
  }

  function recorded(s,revision) {
    const step=s.history[revision-1];
    if(step?.id!==review.actionId||!sameJSON(step.event.facts,[review.resultFact])) return false;
    const expected=basis(s,revision);
    return !!expected&&sameJSON(s.independentReviewReceipt,expected)&&sameJSON(step.event.independentReview,expected);
  }
  function current(s) {
    const revision=comparisonRecords(s).revisions.get(review.resultFact);
    return revision&&recorded(s,revision)?revision:0;
  }
  return {
    events:['witness-protected'],originActions:trace.originActions,
    initial:()=>({witnessProtection:{protection:null,account:null},independentReviewReceipt:null}),
    candidates,apply,review:{actionId:account.actionId,canReview:hasProtection,record:recordAccount,
      blocked:'尚缺本次安置记录。'},
    ready:s=>basis(s,s.revision+1),
    confirm(s,next,event) {
      event.independentReview=basis(s,next.revision);
      next.independentReviewReceipt=event.independentReview;
    },
    current,
    consent(s,receipt,event) { receipt.reviewRevision=event.reviewRevision=current(s); },
    authorized(s,receipt,event) {
      const revision=current(s);
      return revision>0&&revision<receipt.revision&&receipt.reviewRevision===revision&&
        event?.reviewRevision===revision&&receipt.offerId===review.agreement;
    },
    view:s=>({witnessProtection:structuredClone(s.witnessProtection),
      independentReviewReceipt:structuredClone(s.independentReviewReceipt)}),
  };
}
