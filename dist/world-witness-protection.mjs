import {sameJSON} from './v03-engine.mjs';
import {createMaterialTrace} from './world-witnessed-check.mjs';

// The shelter and the account are distinct sources. No shared person or travel is implied.
export function createWitnessProtection(rule,context) {
  if(rule===undefined) return null;
  const {assert,only,key,facts,entities,refusals,subject,at,pack,binding,direct}=context;
  assert(only(rule,['protection','independentAccount','inspection','refusal'])&&
    binding?.contract==='system-exploration'&&binding.readerVersion==='unified-34'&&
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
  function recordAccount(s,next,event) {
    assert(current(s)&&event.target===account.target&&event.at===account.at&&sameJSON(event.facts,[account.fact]));
    const {sourceAction,target,at,fact:resultFact}=account;
    event.account={sourceAction,target,at,resultFact,protectionRevision:s.witnessProtection.protection.protectionRevision,
      accountRevision:next.revision};
    next.witnessProtection={...s.witnessProtection,account:event.account};
  }
  return {resultFact:protection.fact,accountId:account.actionId,originActions:trace.originActions,
    current,candidates,protect,recordAccount};
}
