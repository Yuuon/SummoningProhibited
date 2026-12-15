import {sameJSON} from './v03-engine.mjs';

// Reconstruct the source readings and the subject's opening independently:
// either can come first. Only the inputs must precede their own conclusion.
function createMaterialTrace(check,inputs,{assert,only,origins,facts,subject,at}) {
  const originActions=new Set();
  function validate(record) {
    const fact=facts.get(record?.fact), origin=origins?.get(record?.actionId);
    assert(only(record,['fact','source','at','actionId'])&&fact?.kind==='fact'&&!fact.derivedFrom&&
      fact.source===record.source&&record.source!==subject&&origin?.kind==='read'&&
      origin.target===record.source&&origin.at===record.at&&sameJSON(origin.facts,[record.fact])&&
      sameJSON(origin.requires,[]));
    originActions.add(record.actionId);
  }
  for(const input of inputs) validate(input);
  assert(new Set(inputs.map(input=>input.source)).size===inputs.length&&
    sameJSON(inputs.map(input=>input.fact),check.materials));

  function reading(s,record) {
    const revision=1+s.history.findIndex(({id,args,event})=>id===record.actionId&&args.targetId===record.source&&
      event.type==='researched'&&event.target===record.source&&event.at===record.at&&
      event.variant===origins.get(id).variant&&sameJSON(event.facts,[record.fact]));
    return revision&&s.evidence.includes(record.fact)?{...record,revision}:null;
  }

  function provenance(s,revision) {
    if(s.position!==at||s.verified!==subject||check.excludes.some(id=>s.evidence.includes(id))) return null;
    const identityRevision=1+s.history.findIndex(({id,args,event})=>id==='verify:'+subject&&args.targetId===subject&&
      event.type==='identified'&&event.target===subject&&event.outcome==='confirmed');
    const openedRevision=1+s.history.findIndex(({id,args,event})=>id==='negotiate:'+subject&&args.targetId===subject&&
      event.type==='opened'&&event.target===subject);
    if(!identityRevision||identityRevision>=openedRevision||openedRevision>=revision) return null;
    const records=inputs.map(input=>reading(s,input));
    return records.every(r=>r&&r.revision<revision)?{identityRevision,openedRevision,inputs:records}:null;
  }
  return {originActions,validate,reading,provenance};
}

// Only a reversible trial has an object. Its identity lasts for this run of
// the trial and is never an inventory item or an independently granted fact.
function comparisonBasis(rule,context) {
  const {assert,only,key,facts,origins,subject,at,sites,present,checks,comparisonRecords,refusals}=context;
  assert(only(rule,['id','at','subject','operation','comparison','inputs','action','sample','recovery','refusal']));
  const {id,operation,comparison,inputs,action,sample,recovery}=rule;
  const reversible=operation==='reversible-comparison';
  const check=checks.get(comparison), refusal=refusals.get(rule.refusal);
  assert(key(id)&&rule.subject===subject&&rule.at===at&&sites.size===1&&sites.get(at)?.policy==='voluntary'&&
    (reversible||operation==='return-preview')&&checks.size===1&&check?.at===at&&check.cost===1&&
    !check.requires.length&&Array.isArray(inputs)&&
    inputs.length===(reversible?2:1)&&refusal?.target===subject&&refusal.at===at&&
    refusal.afterIdentity&&refusal.requiresOpened&&!refusal.requires.length&&sameJSON(check.excludes,[refusal.claim]));
  const trace=createMaterialTrace(check,inputs,context);
  const validStage=(stage,requires)=>{
    if(!only(stage,['sourceAction','requires','excludes','cost','resultFact'])) return false;
    const fact=facts.get(stage.resultFact);
    return key(stage.sourceAction)&&stage.cost===1&&sameJSON(stage.requires,requires)&&sameJSON(stage.excludes,check.excludes)&&
      fact?.source===subject&&fact.kind==='fact'&&!fact.identifies&&!fact.derivedFrom;
  };
  if(reversible) {
    trace.validate(sample);
    assert(inputs.every(input=>facts.get(input.fact).identifies===subject&&input.source!==sample.source)&&
      !facts.get(sample.fact).identifies&&sameJSON(origins.get(sample.actionId).hideWith,check.excludes)&&
      validStage(recovery,[action?.resultFact])&&action?.sourceAction!==recovery.sourceAction);
  } else assert(sample===undefined&&recovery===undefined&&!facts.get(inputs[0].fact).identifies&&
    sameJSON(origins.get(inputs[0].actionId).hideWith,check.excludes));
  const outputs=[action?.resultFact,...(reversible?[recovery.resultFact]:[])];
  assert(validStage(action,reversible?[comparison,sample.fact]:[comparison])&&
    sameJSON(refusal.excludes,[outputs.at(-1),refusal.claim]));
  const available=s=>s.position===at&&present(s,subject)&&!s.evidence.includes(refusal.claim);
  function trialRecord(s,revision) {
    if(!available(s)) return null;
    if(!comparisonRecords(s).recorded.has(comparison)) return null;
    const compared=1+s.history.findIndex(({event})=>event.type==='compared'&&event.variant===comparison);
    if(!compared||compared>=revision) return null;
    const entry=s.history[compared-1], basis=trace.provenance(s,compared);
    if(!basis||entry.id!=='compare:'+subject+':'+comparison||!sameJSON(entry.event.facts,[comparison])||
      !sameJSON(entry.args,{targetId:subject,materialIds:check.materials})) return null;
    const record={trialId:id,operation,sourceAction:action.sourceAction,subject,at,comparisonRevision:compared,
      comparison,inputs:basis.inputs,identityRevision:basis.identityRevision,openedRevision:basis.openedRevision,
      resultFact:action.resultFact,revision};
    if(reversible) {
      const source=trace.reading(s,sample);
      if(!source||source.revision>=revision) return null;
      record.object={...source,trialRevision:revision};
    } else {
      // The existing voluntary return site is independent of the investigated
      // route. Preview its availability without issuing consent or returning.
      const site=sites.get(s.position);
      if(site?.policy!=='voluntary'||s.verified!==subject) return null;
      record.preview={recipientId:subject,at:site.at,policy:site.policy};
    }
    return record;
  }
  return {originActions:trace.originActions,trialRecord,outputs,available,
    validOffer:offer=>offer.fieldTrial===id&&sameJSON(offer.requires,[outputs.at(-1)])&&sameJSON(offer.excludes,check.excludes)};
}

// The unified-20 actions run during the subject's open negotiation. The
// comparison, refusal, consent and final return use the shared field reducer.
export function createFieldTrial(world,context) {
  const {assert,only,subject,at,entities,facts,refusals}=context;
  const {fieldTrial:rule,negotiation,fieldwork,identityProof}=world;
  const {id,action,operation,recovery}=rule;
  const reversible=operation==='reversible-comparison';
  const {trialRecord,originActions,outputs,available,validOffer}=comparisonBasis(rule,context);
  const {offers,identity}=negotiation;
  const {claim}=refusals.get(rule.refusal);
  const issued=[...fieldwork.topics.flatMap(t=>t.records),rule.comparison,...outputs,claim];
  assert(!world.inventory.length&&fieldwork.pickups===undefined&&world.identitySources===2&&identityProof.length===2&&
    only(negotiation,['identity','offers','materialChecks'])&&only(identity,['at','visibleWith'])&&
    identity.at===at&&entities.get(subject).at===at&&
    offers.length===1&&only(offers[0],['id','requires','excludes','visibleWith','fieldTrial'])&&validOffer(offers[0])&&
    refusals.size===1&&facts.get(claim).source===subject&&
    issued.length===facts.size&&new Set(issued).size===facts.size&&
    fieldwork.topics.every(t=>t.kind==='read'&&t.records.length===1&&entities.get(t.target).kind==='object'&&
      facts.get(t.records[0]).source===t.target));
  const parameters=trial=>({trialId:id,...(trial?{trialRevision:trial.revision}:{})});
  const recoveryRecord=(trial,revision)=>({trialId:id,sourceAction:recovery.sourceAction,at,subject,
    trialRevision:trial.revision,object:trial.object,resultFact:recovery.resultFact,revision});
  function outcome(record,returning) {
    return {type:returning?'trial-recovered':'field-trial',target:subject,at,variant:record.resultFact,
      facts:[record.resultFact],[returning?'recovery':'trial']:record};
  }
  function recorded(s,record,trial) {
    const entry=s.history[record.revision-1];
    return entry?.id===[trial?'recoverTrial':'runTrial',subject,record.resultFact].join(':')&&
      sameJSON(entry.args,{targetId:subject,...parameters(trial)})&&sameJSON(entry.event,outcome(record,!!trial))&&
      s.evidence.includes(record.resultFact);
  }
  function priorTrial(s) {
    const {trial}=s.fieldTrialState;
    return trial&&trial.revision<=s.revision&&sameJSON(trial,trialRecord(s,trial.revision))&&recorded(s,trial)?trial:null;
  }
  function completed(s) {
    if(s.fieldTrialState?.status!=='completed') return null;
    const {recovery:restored}=s.fieldTrialState;
    const trial=priorTrial(s);
    if(!trial) return null;
    const result={trialRevision:trial.revision};
    if(!reversible) return restored===null?result:null;
    return restored&&restored.revision>trial.revision&&restored.revision<=s.revision&&
      sameJSON(restored,recoveryRecord(trial,restored.revision))&&recorded(s,restored,trial)?
      {...result,recoveryRevision:restored.revision}:null;
  }
  function candidates(s,add) {
    if(!available(s)||!s.fieldTrialState) return;
    const state=s.fieldTrialState;
    const ready=state.status==='untried'&&!s.evidence.includes(action.resultFact)&&trialRecord(s,s.revision+1);
    add('runTrial',subject,{cost:action.cost,variant:action.resultFact,parameters:parameters(),completed:!!state.trial,
      blocked:ready?null:'尚缺现场核对或试验依据。'});
    if(reversible) {
      const pending=state.status==='pending-recovery'&&!s.evidence.includes(recovery.resultFact)&&priorTrial(s);
      add('recoverTrial',subject,{cost:recovery.cost,variant:recovery.resultFact,parameters:parameters(state.trial),
        completed:!!state.recovery,blocked:pending?null:'尚无待收回的本次试验对象。'});
    }
  }
  function apply(s,next,event,learn,{verb}) {
    const returning=verb==='recoverTrial';
    const trial=returning?priorTrial(s):trialRecord(s,next.revision);
    assert(trial);
    const restored=returning?recoveryRecord(trial,next.revision):null;
    next.fieldTrialState={...s.fieldTrialState,status:reversible&&!returning?'pending-recovery':'completed',trial,recovery:restored};
    Object.assign(event,outcome(restored??trial,returning));
    return learn(event.facts);
  }
  function authorized(s,receipt,event) {
    const result=completed(s);
    return !!result&&receipt.revision>(result.recoveryRevision??result.trialRevision)&&
      [receipt,event].every(r=>r?.trialRevision===result.trialRevision&&r.recoveryRevision===result.recoveryRevision);
  }
  return {
    initial:()=>({fieldTrialState:{status:'untried',trial:null,recovery:null}}),
    events:reversible?['field-trial','trial-recovered']:['field-trial'],
    // Preserve the relative order of live and replay choices in the original menu.
    choiceOrder:['move','focus','verify','return','compare','negotiate','offer','raise','read','runTrial','recoverTrial','closeInquiry'],
    negotiationCandidates:candidates,originActions,apply,current:completed,authorized,
    consent(s,receipt,event) {
      const revisions=completed(s);
      Object.assign(receipt,revisions);
      Object.assign(event,revisions);
    },
    view:()=>({}),
  };
}
