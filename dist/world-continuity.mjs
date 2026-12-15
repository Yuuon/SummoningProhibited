import {sameJSON} from './v03-engine.mjs';
import {createSiteTrace} from './world-witnessed-check.mjs';

// A field test may precede isolation, or an independent reading may support
// verification. Neither path depends on meeting the subject first.
export function createContinuityCheck(rule,context) {
  if(rule===undefined) return null;
  const {assert,only,entities,facts,subject,at}=context;
  assert(only(rule,['id','prerequisite','trial','isolation','independentEvidence','verification','refusal','offer']));
  const {prerequisite,trial,isolation,independentEvidence,verification}=rule;
  assert(trial?independentEvidence===undefined:trial===undefined&&independentEvidence);
  const readings=[prerequisite,...(trial?[]:[independentEvidence])];
  const stages=[...(trial?[trial]:[]),isolation,verification];
  const {inputs,trace,instanceKey,claim,validOffer}=createSiteTrace(rule,
    {readings,stages,sites:[isolation,verification]},context);
  for(const step of [...readings,...stages]) {
    const fact=facts.get(step?.resultFact);
    assert(only(step,['actionId','sourceAction','at','target','cost','resultFact','requires','excludes'])&&
      step.target!==subject&&entities.get(step.target)?.kind==='object'&&
      entities.get(step.target).at===step.at&&
      fact?.kind==='fact'&&fact.source===step.target&&!fact.derivedFrom&&!fact.identifies);
  }
  assert(isolation.target!==verification.target&&
    verification.at===at&&sameJSON(isolation.requires,[(trial??prerequisite).resultFact])&&
    sameJSON(verification.requires,trial?[isolation.resultFact]:[isolation.resultFact,independentEvidence.resultFact]));
  if(trial) assert(trial.target===verification.target&&trial.at===isolation.at&&
    ![isolation.target,verification.target].includes(prerequisite.target)&&sameJSON(trial.requires,[prerequisite.resultFact]));
  else assert(prerequisite.target===isolation.target&&independentEvidence.target===verification.target);

  const events={testContinuity:'continuity-tested',isolateFunction:'function-isolated',verifyContinuity:'continuity-verified'};
  const verb=step=>step===trial?'testContinuity':step===isolation?'isolateFunction':'verifyContinuity';
  for(const step of stages) assert(step.actionId===[verb(step),step.target,step.resultFact].join(':'));
  const initial=()=>({instanceKey,status:'initial',isolatedTarget:isolation.target,retainedTarget:verification.target,
    retained:'unchecked',trial:null,isolation:null,verification:null});
  const available=s=>s.continuityState?.instanceKey===instanceKey&&!s.evidence.includes(claim)&&
    (trial||s.continuityState.trial===null)&&s.continuityState.isolatedTarget===isolation.target&&s.continuityState.retainedTarget===verification.target;
  const args=(step,links)=>({targetId:step.target,continuityInstanceKey:instanceKey,
    ...(step===verification?{isolationRevision:links?.isolationRevision??0}:{})});
  function receipt(step,revision,links) {
    const {sourceAction,target,at,resultFact}=step;
    return {instanceKey,sourceAction,target,at,resultFact,revision,...links};
  }
  const eventFor=(step,record)=>({type:events[verb(step)],target:step.target,at:step.at,variant:step.resultFact,
    continuity:record,facts:[step.resultFact]});

  // Reconstruct a short chain from its actual inputs, including their original
  // action and location. The backup can be earlier or later than isolation.
  function basis(s,step,revision) {
    if(step===verification) {
      const isolated=recorded(s,isolation);
      if(!isolated||isolated.revision>=revision) return null;
      const backup=independentEvidence&&trace.reading(s,inputs[1]);
      if(independentEvidence&&(!backup||backup.revision>=revision)) return null;
      return {isolationRevision:isolated.revision,...(backup?{independentEvidence:backup}:{})};
    }
    if(trial&&step===isolation) {
      const tested=recorded(s,trial);
      return tested&&tested.revision<revision?{trialRevision:tested.revision}:null;
    }
    const reading=trace.reading(s,inputs[0]);
    return reading&&reading.revision<revision?{prerequisite:reading}:null;
  }
  function recorded(s,step) {
    const record=step===trial?s.continuityState.trial:
      step===isolation?s.continuityState.isolation:s.continuityState.verification;
    if(!record||!s.evidence.includes(step.resultFact)) return null;
    const entry=s.history[record.revision-1], links=basis(s,step,record.revision);
    return links&&entry?.id===step.actionId&&sameJSON(entry.args,args(step,links))&&
      sameJSON(record,receipt(step,record.revision,links))&&sameJSON(entry.event,eventFor(step,record))?record:null;
  }
  function candidates(s,focus,add) {
    if(!available(s)) return;
    const state=s.continuityState;
    for(const step of stages) {
      if(focus!==step.target||s.position!==step.at) continue;
      const links=basis(s,step,s.revision+1);
      const ready=step===verification?state.status==='isolated'&&state.retained==='pending':
        state.status==='initial'&&state.retained===(step===isolation&&trial?'tested':'unchecked');
      add(verb(step),focus,{variant:step.resultFact,cost:step.cost,parameters:args(step,links),completed:!!recorded(s,step),
        blocked:ready&&links&&!s.evidence.includes(step.resultFact)?null:'尚缺本次现场核验所需的记录。'});
    }
  }
  function apply(s,next,variant,event,learn) {
    const step=stages.find(stage=>stage.resultFact===variant);
    const record=receipt(step,next.revision,basis(s,step,next.revision));
    const change=step===trial?{trial:record,retained:'tested'}:
      step===isolation?{status:'isolated',isolation:record,retained:'pending'}:
      {status:'verified',verification:record,retained:'verified'};
    next.continuityState={...s.continuityState,...change};
    Object.assign(event,eventFor(step,record));
    return learn([variant]);
  }
  function current(s) {
    if(!available(s)||s.continuityState.status!=='verified'||s.continuityState.retained!=='verified') return null;
    const final=recorded(s,verification);
    if(!final) return null;
    const state=s.continuityState;
    return {continuityInstanceKey:instanceKey,prerequisiteRevision:(trial?state.trial:state.isolation).prerequisite.revision,
      ...(trial?{trialRevision:state.trial.revision}:{independentRevision:final.independentEvidence.revision}),
      isolationRevision:final.isolationRevision,verificationRevision:final.revision};
  }
  return {originActions:trace.originActions,initial,candidates,apply,current,outputs:stages.map(step=>step.resultFact),validOffer};
}
