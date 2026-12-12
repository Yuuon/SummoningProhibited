import {sameJSON} from './v03-engine.mjs';
import {createMaterialTrace} from './world-witnessed-check.mjs';

// Witness participation belongs to one action. The seal follows the record,
// without turning a participant into a travelling actor or creating inventory.
export function createWitnessedCustody(rule,context) {
  if(rule===undefined) return null;
  const {assert,only,key,entities,origins,facts,subject,at,refusals,undertaking,binding}=context;
  assert(only(rule,['id','readings','witness','seal','completion','refusal','offer'])&&key(rule.id)&&key(rule.offer)&&
    Array.isArray(rule.readings)&&binding?.contract==='system-exploration'&&key(binding.readerVersion)&&
    [binding.packSha256,binding.bundleSha256].every(hash=>typeof hash==='string'&&/^[0-9a-f]{64}$/.test(hash)));
  const {readings,witness,seal,completion}=rule, refusal=refusals.get(rule.refusal);
  const shared=completion?.mode==='shared-custody';
  assert(refusals.size===1&&refusal?.target===subject&&refusal.at===at&&refusal.afterIdentity&&refusal.requiresOpened&&
    !refusal.requires.length&&sameJSON(refusal.excludes,[completion?.resultFact,refusal.claim])&&
    (shared?readings.length===2&&undertaking===undefined:
      completion?.mode==='subject-agreement'&&readings.length===1&&undertaking?.kind==='subject-agreement'));
  const stages=[witness,seal,completion], steps=[...readings,...stages];
  const verb=step=>step===witness?'witnessCustody':step===seal?'sealCustody':
    step===completion?(shared?'shareCustody':'sign'):'read';
  for(const step of steps) {
    const fact=facts.get(step?.resultFact), signature=step===completion&&!shared;
    const keys=['sourceAction','actionId','at','target','requires','cost','resultFact','excludes'];
    if(step===witness) keys.push('role');
    if(step===seal) keys.push('object');
    if(step===completion) keys.push('mode');
    assert(only(step,keys)&&key(step.sourceAction)&&key(step.target)&&step.cost===1&&
      sameJSON(step.excludes,[refusal.claim])&&entities.get(step.target)?.at===step.at&&
      (signature?step.target===subject:step.target!==subject&&entities.get(step.target).kind==='object')&&
      step.actionId===(signature?'sign:'+subject:[verb(step),step.target,step.resultFact].join(':'))&&
      fact?.kind==='fact'&&!fact.identifies&&!fact.derivedFrom&&fact.source===step.target);
  }
  assert(new Set(steps.map(step=>step.sourceAction)).size===steps.length&&new Set(steps.map(step=>step.resultFact)).size===steps.length&&
    seal.target===witness.target&&seal.at===witness.at&&sameJSON(seal.requires,[witness.resultFact])&&completion.at===at);
  const inputs=readings.map(({actionId,at,target,resultFact,requires})=>{
    const origin=origins?.get(actionId);
    assert(sameJSON(requires,[])&&origin&&!origin.requiresIdentity&&!origin.requiresOpened&&sameJSON(origin.hideWith,[refusal.claim]));
    return {actionId,at,source:target,fact:resultFact};
  });
  const materials=inputs.map(input=>input.fact);
  const trace=createMaterialTrace({materials},{inputs},context,{direct:true});
  const sealSource={fact:seal.resultFact,actionId:seal.actionId};
  if(shared) {
    assert(witness.role==='joint-teams'&&seal.object==='restricted-pages'&&completion.target===seal.target&&
      inputs.every(input=>input.source!==seal.target)&&sameJSON(witness.requires,materials)&&
      sameJSON(completion.requires,[seal.resultFact]));
  } else {
    assert(witness.role==='independent-party'&&seal.object==='token'&&sameJSON(witness.requires,[])&&
      inputs[0].source===seal.target&&sameJSON(completion.requires,[seal.resultFact,inputs[0].fact])&&
      undertaking.receiptFact===completion.resultFact&&sameJSON(undertaking.requires,completion.requires)&&
      sameJSON(undertaking.excludes,completion.excludes)&&
      sameJSON(undertaking.sources,[sealSource,{fact:inputs[0].fact,actionId:inputs[0].actionId}]));
  }
  const instanceKey=JSON.stringify([binding.contract,binding.caseId,binding.configId,binding.packVersion,
    binding.packSha256,binding.readerVersion,binding.bundleSha256,rule.id,seal.at,seal.target]);
  const initial=()=>({instanceKey,witness:null,seal:null,completion:null});
  const available=s=>s.custodyState?.instanceKey===instanceKey&&!s.evidence.includes(refusal.claim);
  const args=step=>step===completion&&!shared?{targetId:subject,undertakingId:undertaking.id}:
    {targetId:step.target,custodyInstanceKey:instanceKey};
  const slot=step=>step===witness?'witness':step===seal?'seal':'completion';
  const roleAt=step=>({role:witness.role,sourceAction:step.sourceAction,at:step.at,target:step.target});
  function recordFor(s,step,revision) {
    const {sourceAction,at,target,resultFact}=step;
    const base={instanceKey,sourceAction,at,target,resultFact,revision};
    if(step===witness) {
      const inputs=shared?trace.upstream(s,revision):[];
      return inputs?{...base,participant:roleAt(witness),inputs}:null;
    }
    const prior=recorded(s,step===seal?witness:seal);
    if(!prior||prior.revision>=revision) return null;
    if(step===seal) return {...base,object:seal.object,witnessRevision:prior.revision,
      ...(shared?{}:{custodySlipStamped:true})};
    const links={witnessRevision:prior.witnessRevision,sealRevision:prior.revision};
    if(shared) {
      // Only the separately verified edition is shared. The sealed record stays intact.
      const [teams,edition]=s.custodyState.witness.inputs;
      return {...base,...links,mode:completion.mode,teams,edition};
    }
    const letter=trace.reading(s,inputs[0]);
    return letter&&letter.revision<revision?{...base,...links,mode:completion.mode,
      letter,participant:roleAt(completion)}:null;
  }
  function eventFor(step,record) {
    const common={at:step.at,target:step.target,facts:[step.resultFact],custody:record};
    if(!shared&&step===completion) return {...common,type:'signed',undertaking:undertaking.id,
      prerequisiteRevisions:[record.sealRevision,record.letter.revision]};
    return {...common,variant:step.resultFact,type:step===witness?'custody-witnessed':step===seal?'custody-sealed':'custody-shared'};
  }
  function recorded(s,step) {
    const record=s.custodyState[slot(step)];
    if(!record||!s.evidence.includes(step.resultFact)) return null;
    const entry=s.history[record.revision-1];
    return entry?.id===step.actionId&&sameJSON(entry.args,args(step))&&
      sameJSON(record,recordFor(s,step,record.revision))&&sameJSON(entry.event,eventFor(step,record))?record:null;
  }
  const signature=shared?undefined:{
    isSeal:source=>sameJSON(source,sealSource),
    prerequisites(s) {
      const record=available(s)&&recordFor(s,completion,s.revision+1);
      return record?[{...sealSource,revision:record.sealRevision},
        {fact:record.letter.fact,actionId:record.letter.actionId,revision:record.letter.revision}]:null;
    },
    apply(s,next,event) {
      const record=recordFor(s,completion,next.revision);
      next.custodyState={...s.custodyState,completion:record};
      event.custody=record;
    },
  };
  const onsite=shared?stages:[witness,seal];
  function candidates(s,focus,add) {
    if(!available(s)) return;
    for(const step of onsite) {
      if(s.position!==step.at||focus!==step.target) continue;
      const ready=!s.evidence.includes(step.resultFact)&&recordFor(s,step,s.revision+1);
      add(verb(step),focus,{variant:step.resultFact,parameters:args(step),cost:step.cost,completed:!!recorded(s,step),
        blocked:ready?null:'尚缺现场见证或保管依据。'});
    }
  }
  function apply(s,next,variant,event,learn) {
    const step=onsite.find(step=>step.resultFact===variant);
    const record=recordFor(s,step,next.revision);
    next.custodyState={...s.custodyState,[slot(step)]:record};
    Object.assign(event,eventFor(step,record));
    return learn([variant]);
  }
  function current(s) {
    const record=available(s)&&recorded(s,completion);
    if(!record||!shared&&s.undertakingReceipt?.revision!==record.revision) return null;
    return {custodyInstanceKey:instanceKey,witnessRevision:record.witnessRevision,
      sealRevision:record.sealRevision,completionRevision:record.revision};
  }
  function authorized(s,consent,event) {
    const links=current(s);
    return !!links&&consent.revision>links.completionRevision&&event?.type==='agreed'&&event.target===subject&&
      event.offer===rule.offer&&Object.entries(links).every(([name,value])=>consent[name]===value&&event[name]===value);
  }
  return {originActions:trace.originActions,outputs:onsite.map(step=>step.resultFact),initial,candidates,apply,signature,current,authorized,
    validOffer:offer=>offer.witnessedCustody===rule.id&&offer.id===rule.offer&&
      sameJSON(offer.requires,[completion.resultFact])&&sameJSON(offer.excludes,[refusal.claim])};
}
