import {sameJSON} from './v03-engine.mjs';
import {createMaterialTrace} from './world-witnessed-check.mjs';

// A stop may leave a separate, still refusable transaction outstanding.
// The transaction owns its receipt. Neither result fact closes the window.
function stagedPrevention({assert,refusal,resultFact,completion,result}) {
  const initial=()=>({status:'pending',result:null});
  const ready=s=>s.preventionState.status==='pending'&&!s.evidence.includes(refusal.claim)&&result(s,s.revision+1);
  function apply(s,next,event) {
    const record=ready(s);
    assert(record&&record.revision===next.revision);
    event.prevention=record;
    next.preventionState={status:'prevented',result:record};
  }
  function recorded(s,revision) {
    if(!['prevented','completed'].includes(s.preventionState.status)||!s.evidence.includes(resultFact)) return false;
    const expected=result(s,revision), step=s.history[revision-1];
    return !!expected&&sameJSON(expected,s.preventionState.result)&&sameJSON(expected,step?.event.prevention)&&
      sameJSON(step.event.facts,[resultFact]);
  }
  function completed(s,next,revision) {
    assert(s.preventionState.status==='prevented'&&revision===s.preventionState.result.revision&&
      next.evidence.includes(completion));
    next.preventionState={...s.preventionState,status:'completed',completionRevision:next.revision};
  }
  const canRefuse=s=>['pending','prevented'].includes(s.preventionState.status)&&!s.evidence.includes(refusal.claim);
  return {resultFact,completion,refusal,initial,ready,apply,recorded,completed,canRefuse};
}

// A comparison can stop a pending outcome. Its independent channel need not
// precede the cross-check, and the cross-check need not be at the subject.
export function createPreventionCheck(rules,context,refusals) {
  const selected=rules.filter(rule=>rule.prevention!==undefined);
  if(!selected.length) return null;
  const {assert,only,key,subject,at,facts}=context;
  assert(selected.length===1);
  const [check]=selected, {prevention,resultFact,materials,excludes}=check;
  const {completion}=prevention, direct=completion!==undefined;
  assert(only(prevention,direct?['sourceAction','inputs','completion']:
    ['sourceAction','conclusion','inputs','independent','preserveOriginal'])&&
    key(prevention.sourceAction)&&check.at===at&&materials.length===2&&!check.requires.length&&
    Array.isArray(prevention.inputs)&&prevention.inputs.length===2&&excludes.length===1);
  const {sourceAction,conclusion,inputs,independent,preserveOriginal}=prevention;
  const refusal=refusals.get(excludes[0]);
  assert(refusal?.target===subject&&refusal.at===at&&refusal.requiresOpened&&refusal.claim===excludes[0]&&
    refusal.excludes.includes(completion??resultFact)&&refusal.excludes.includes(refusal.claim));
  const trace=createMaterialTrace(check,prevention,context,{direct});
  if(direct) {
    assert(key(completion)&&completion!==resultFact&&refusal.excludes.length===2&&check.cost===1&&
      inputs.every(input=>!facts.get(input.fact).identifies));
    const result=(s,revision)=>{
      const basis=trace.provenance(s,revision);
      return basis?{sourceAction,...basis}:null;
    };
    return {...stagedPrevention({assert,refusal,resultFact,completion,result}),originActions:trace.originActions};
  }
  trace.validate(independent,[]);
  const records=[...inputs,conclusion,independent];
  assert(independent.fact===materials[1]&&new Set(records.map(r=>r.source)).size===records.length&&
    records.every(r=>!facts.get(r.fact).identifies)&&
    ![...facts.values()].some(f=>f.identifies&&f.source===independent.source)&&
    (preserveOriginal===undefined||preserveOriginal===inputs[0].fact));

  const initial=()=>({status:'pending',result:null,...(preserveOriginal?{preservation:null}:{})});
  const pending=s=>s.preventionState?.status==='pending'&&s.preventionState.result===null;
  // The result exclusion is backed by the actual outcome. A bare fact
  // cannot close this choice; other source exclusions still apply as usual.
  const canRefuse=s=>pending(s)&&!refusal.excludes.some(id=>id!==resultFact&&s.evidence.includes(id));
  function canCheck(s) {
    return pending(s)&&s.position===conclusion.at&&trace.upstream(s,s.revision+1)&&
      (!preserveOriginal||s.preventionState.preservation===null);
  }
  function preservation(original,revision) {
    return {original,actionId:conclusion.actionId,at:conclusion.at,target:conclusion.source,revision};
  }
  function checked(s,next,event) {
    if(!preserveOriginal) return;
    const record=preservation(trace.reading(s,inputs[0]),next.revision);
    event.preservation=record;
    next.preventionState={...s.preventionState,preservation:record};
  }

  function result(s,revision) {
    const basis=trace.provenance(s,revision), channel=trace.reading(s,independent);
    if(!basis||!channel||channel.revision>=revision) return null;
    const cross=basis.conclusion.revision;
    if(preserveOriginal) {
      const record=preservation(basis.inputs[0],cross);
      if(!sameJSON(s.preventionState?.preservation,record)||
        !sameJSON(s.history[cross-1].event.preservation,record)) return null;
    }
    return {sourceAction,...basis,independent:channel,...(preserveOriginal?{preservationRevision:cross}:{})};
  }
  function apply(s,next,event) {
    const record=result(s,next.revision);
    assert(pending(s)&&record);
    event.prevention=record;
    next.preventionState={...s.preventionState,status:'prevented',result:record};
  }
  function recorded(s,revision) {
    const step=s.history[revision-1];
    if(s.preventionState?.status!=='prevented'||step?.id!=='compare:'+subject+':'+resultFact||
      !sameJSON(step.event.facts,[resultFact])) return false;
    const expected=result(s,revision);
    return !!expected&&sameJSON(expected,step.event.prevention)&&sameJSON(expected,s.preventionState.result);
  }
  return {originActions:trace.originActions,resultFact,conclusionId:conclusion.actionId,refusal,initial,canCheck,checked,
    ready:s=>pending(s)&&result(s,s.revision+1),canRefuse,apply,recorded};
}
