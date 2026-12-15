import {sameJSON} from './v03-engine.mjs';
import {createPreventionCheck} from './world-prevention.mjs';

// Reconstruct the source readings and the subject's opening independently:
// either can come first. Only the inputs must precede their own conclusion.
export function createMaterialTrace(check,{conclusion,inputs},{assert,only,origins,facts,subject,at},{direct=false,inputRequirements}={}) {
  const originActions=new Set();
  function validate(record,requires=[]) {
    const fact=facts.get(record?.fact), origin=origins?.get(record?.actionId);
    assert(only(record,['fact','source','at','actionId'])&&fact?.kind==='fact'&&!fact.derivedFrom&&
      fact.source===record.source&&record.source!==subject&&origin?.kind==='read'&&
      origin.target===record.source&&origin.at===record.at&&sameJSON(origin.facts,[record.fact])&&
      sameJSON(origin.requires,requires));
    originActions.add(record.actionId);
  }
  for(const input of inputs) validate(input,inputRequirements?.get(input.fact));
  const ids=inputs.map(row=>row.fact);
  assert(new Set(inputs.map(input=>input.source)).size===inputs.length);
  if(direct) assert(conclusion===undefined&&sameJSON(ids,check.materials));
  else {
    validate(conclusion,ids);
    assert(conclusion.fact===check.materials[0]);
  }

  function reading(s,record) {
    const revision=1+s.history.findIndex(({id,args,event})=>id===record.actionId&&args.targetId===record.source&&
      event.type==='researched'&&event.target===record.source&&event.at===record.at&&
      event.variant===origins.get(id).variant&&sameJSON(event.facts,[record.fact]));
    return revision&&s.evidence.includes(record.fact)?{...record,revision}:null;
  }

  function upstream(s,revision) {
    const records=inputs.map(input=>reading(s,input));
    return records.every(r=>r&&r.revision<revision)?records:null;
  }
  function opening(s,revision) {
    if(s.position!==at||s.verified!==subject) return null;
    const identityRevision=1+s.history.findIndex(({id,args,event})=>id==='verify:'+subject&&args.targetId===subject&&
      event.type==='identified'&&event.target===subject&&event.outcome==='confirmed');
    const openedRevision=1+s.history.findIndex(({id,args,event})=>id==='negotiate:'+subject&&args.targetId===subject&&
      event.type==='opened'&&event.target===subject);
    if(!identityRevision||identityRevision>=openedRevision||openedRevision>=revision) return null;
    return {identityRevision,openedRevision};
  }
  function provenance(s,revision) {
    const dialogue=opening(s,revision);
    if(!dialogue||check.excludes.some(id=>s.evidence.includes(id))) return null;
    const basis=direct?null:reading(s,conclusion);
    if(!direct&&(!basis||basis.revision>=revision)) return null;
    const records=upstream(s,basis?.revision??revision);
    return records?{subject,at,resultFact:check.resultFact,revision,...dialogue,
      ...(basis?{conclusion:basis}:{}),inputs:records}:null;
  }
  return {originActions,validate,reading,upstream,opening,provenance};
}

// These readings may precede identification and opening. Preserve their
// declared order even when the player collects them in reverse.
export function createSiteTrace(rule,{readings,stages,sites},context) {
  const {assert,key,origins,at,subject,refusals,binding}=context;
  const refusal=refusals.get(rule.refusal),last=stages.at(-1);
  assert(key(rule.id)&&key(rule.offer)&&refusals.size===1&&refusal?.target===subject&&refusal.at===at&&
    refusal.afterIdentity&&refusal.requiresOpened&&!refusal.requires.length&&
    sameJSON(refusal.excludes,[last.resultFact,refusal.claim]));
  const {claim}=refusal,steps=[...readings,...stages];
  assert(new Set(steps.map(step=>step.sourceAction)).size===steps.length&&
    new Set(steps.map(step=>step.resultFact)).size===steps.length&&
    steps.every(step=>key(step.sourceAction)&&key(step.target)&&step.cost===1&&sameJSON(step.excludes,[claim])));
  // The loader has verified the binding. S keys each chain by the original
  // pack, mapping, rule, and ordered locations of its physical operations.
  const instanceKey=JSON.stringify([binding.contract,binding.caseId,binding.configId,binding.packVersion,
    binding.packSha256,binding.readerVersion,binding.bundleSha256,rule.id,...sites.flatMap(step=>[step.at,step.target])]);
  const inputs=readings.map(({actionId,resultFact,at,target,requires})=>{
    const origin=origins.get(actionId);
    assert(sameJSON(requires,[])&&origin&&!origin.requiresIdentity&&!origin.requiresOpened&&
      sameJSON(origin.hideWith,[claim]));
    return {actionId,fact:resultFact,at,source:target};
  });
  const materials=inputs.map(input=>input.fact);
  const trace=createMaterialTrace({materials},{inputs},context,{direct:true});
  const validOffer=offer=>offer.id===rule.offer&&sameJSON(offer.requires,[last.resultFact])&&sameJSON(offer.excludes,[claim]);
  return {inputs,materials,trace,instanceKey,claim,validOffer};
}

// One on-site agreement, one refusal and a single issuer per fact.
export function validateComparisonField(world,{assert,only,subject,at,entities,facts},offerKey,outputs) {
  const {negotiation,fieldwork,identityProof,refusals}=world;
  assert(refusals?.length===1);
  const {offers,identity}=negotiation,[{claim}]=refusals;
  const obligation=offerKey==='obligation'&&world.obligations[0];
  const outcome=obligation&&(obligation.arrangement||obligation.initialBinding||obligation.contractSettlement);
  const issued=[...fieldwork.topics.flatMap(t=>t.records),...outputs,claim];
  assert(!world.inventory.length&&fieldwork.pickups===undefined&&world.identitySources===2&&identityProof.length===2&&
    only(negotiation,['identity','offers','materialChecks'])&&only(identity,['at','visibleWith'])&&
    identity.at===at&&entities.get(subject).at===at&&
    offers.length===(obligation?.contractSettlement?2:1)&&offers.every(offer=>only(offer,
      ['id','requires','excludes','visibleWith',...(offerKey?[offerKey]:[]),...(outcome?['obligationOutcome']:[]),
        ...(offerKey==='witnessedCustody'&&world.undertaking?['undertaking']:[])]))&&
    facts.get(claim).source===subject&&
    issued.length===facts.size&&new Set(issued).size===facts.size&&
    fieldwork.topics.every(t=>t.kind==='read'&&t.records.length===1&&entities.get(t.target).kind==='object'&&
      facts.get(t.records[0]).source===t.target));
}

// The witness participates in one comparison and does not become a resident actor.
function createWitnessedCheck(check,trace,{assert,only,text,at}) {
  const {witness,materials}=check,{role,sourceAction,inputs,conclusion}=witness;
  assert(only(witness,['role','sourceAction','conclusion','inputs'])&&text(role)&&
    materials.length===1&&inputs.length>=2&&conclusion.at===at);
  function participation(s,revision) {
    const basis=trace.provenance(s,revision);
    return basis?{role,sourceAction,...basis}:null;
  }
  return {
    initial:()=>({}),
    ready:s=>participation(s,s.revision+1),
    apply(s,next,event) { event.witness=participation(s,next.revision); },
    recorded(s,revision) {
      const expected=participation(s,revision);
      return !!expected&&sameJSON(expected,s.history[revision-1].event.witness);
    },
  };
}

export function createMaterialComparison(world,context) {
  const {assert,key,subject,at,origins,refusals,comparisonRecords}=context;
  const {materialChecks,offers:[offer]}=world.negotiation;
  assert(materialChecks.length===1);
  const [check]=materialChecks,{resultFact,excludes,witness,prevention}=check;
  const rule=witness??prevention,offerKey=witness?'witnessedCheck':'prevention';
  const revisionKey=witness?'witnessRevision':'preventionRevision';
  validateComparisonField(world,context,offerKey,[resultFact]);
  const refusal=refusals.get(excludes[0]);
  assert(rule&&key(rule.sourceAction)&&Array.isArray(rule.inputs)&&!check.requires.length&&
    refusal?.target===subject&&refusal.at===at&&refusal.afterIdentity&&refusal.requiresOpened&&
    sameJSON(excludes,[refusal.claim])&&sameJSON(refusal.excludes,[resultFact,refusal.claim])&&
    offer[offerKey]===resultFact&&sameJSON(offer.requires,[resultFact])&&sameJSON(offer.excludes,excludes));
  const trace=createMaterialTrace(check,rule,context);
  const reader=witness?createWitnessedCheck(check,trace,context):createPreventionCheck(check,trace,context);
  for(const id of trace.originActions) assert(sameJSON(origins.get(id).hideWith,excludes));

  // The field reducer already checks the ordered material IDs and acquired facts.
  // Bind the agreement and subsequent manual return to this comparison's receipt.
  function current(s) {
    const revision=comparisonRecords(s).revisions.get(resultFact);
    return revision&&reader.recorded(s,revision)?revision:0;
  }
  return {
    ...reader,originActions:trace.originActions,current,
    consent(s,receipt,event) { receipt[revisionKey]=event[revisionKey]=current(s); },
    authorized(s,receipt,event) {
      const revision=current(s);
      return revision>0&&revision<receipt.revision&&receipt[revisionKey]===revision&&event?.[revisionKey]===revision;
    },
    view:()=>({}),
  };
}
