import {sameJSON} from './v03-engine.mjs';

// A comparison can stop a pending outcome. Its independent channel need not
// precede the cross-check, and the cross-check need not be at the subject.
export function createPreventionCheck(check,trace,{assert,only,facts,refusals}) {
  const {prevention,resultFact,materials,excludes}=check;
  assert(only(prevention,['sourceAction','conclusion','inputs','independent','preserveOriginal'])&&
    materials.length===2&&prevention.inputs.length===2);
  const {sourceAction,conclusion,inputs,independent,preserveOriginal}=prevention;
  const refusal=refusals.get(excludes[0]);
  trace.validate(independent);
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
    if(s.preventionState?.status!=='prevented') return false;
    const expected=result(s,revision);
    return !!expected&&sameJSON(expected,step.event.prevention)&&sameJSON(expected,s.preventionState.result);
  }
  return {
    initial:()=>({preventionState:initial()}),
    review:{actionId:conclusion.actionId,canReview:canCheck,record:checked},
    canRefuse,refuse(s,next) { next.preventionState={...s.preventionState,status:'refused'}; },
    ready:s=>pending(s)&&result(s,s.revision+1),apply,recorded,
  };
}
