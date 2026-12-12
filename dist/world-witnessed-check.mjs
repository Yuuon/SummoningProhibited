import {sameJSON} from './v03-engine.mjs';

// Reconstruct the source readings and the subject's opening independently:
// either can come first. Only the inputs must precede their own conclusion.
export function createMaterialTrace(check,{conclusion,inputs},{assert,only,origins,facts,subject,at},{direct=false,inputRequirements}={}) {
  const originActions=new Set();
  function validate(record,requires) {
    const fact=facts.get(record?.fact), origin=origins?.get(record?.actionId);
    assert(only(record,['fact','source','at','actionId'])&&fact?.kind==='fact'&&!fact.derivedFrom&&
      fact.source===record.source&&record.source!==subject&&origin?.kind==='read'&&
      origin.target===record.source&&origin.at===record.at&&sameJSON(origin.facts,[record.fact])&&
      sameJSON(origin.requires,requires));
    originActions.add(record.actionId);
  }
  for(const input of inputs) validate(input,inputRequirements?.get(input.fact)??[]);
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
  function openingRecord(s,revision) {
    if(s.verified!==subject) return null;
    const identityRevision=1+s.history.findIndex(({id,args,event})=>id==='verify:'+subject&&args.targetId===subject&&
      event.type==='identified'&&event.target===subject&&event.outcome==='confirmed');
    const openedRevision=1+s.history.findIndex(({id,args,event})=>id==='negotiate:'+subject&&args.targetId===subject&&
      event.type==='opened'&&event.target===subject);
    if(!identityRevision||identityRevision>=openedRevision||openedRevision>=revision) return null;
    return {identityRevision,openedRevision};
  }
  const opening=(s,revision)=>s.position===at?openingRecord(s,revision):null;
  function provenance(s,revision) {
    const dialogue=opening(s,revision);
    if(!dialogue||check.excludes.some(id=>s.evidence.includes(id))) return null;
    const basis=direct?null:reading(s,conclusion);
    if(!direct&&(!basis||basis.revision>=revision)) return null;
    const records=upstream(s,basis?.revision??revision);
    return records?{subject,at,resultFact:check.resultFact,revision,...dialogue,
      ...(basis?{conclusion:basis}:{}),inputs:records}:null;
  }
  return {originActions,validate,reading,upstream,openingRecord,opening,provenance};
}

// A witness participates in just one comparison, without becoming a resident actor.
export function createWitnessedCheck(rules,context) {
  const {assert,only,key,text,subject,at}=context;
  const selected=rules.filter(rule=>rule.witness!==undefined);
  if(!selected.length) return null;
  assert(selected.length===1);
  const [check]=selected, {witness,resultFact,materials}=check;
  assert(only(witness,['role','sourceAction','conclusion','inputs'])&&text(witness.role)&&key(witness.sourceAction)&&
    check.at===at&&materials.length===1&&check.requires.length===0&&
    Array.isArray(witness.inputs)&&witness.inputs.length>=2&&witness.conclusion?.at===at);
  const {role,sourceAction}=witness;
  const {originActions,provenance}=createMaterialTrace(check,witness,context);
  function participation(s,revision) {
    const basis=provenance(s,revision);
    return basis?{role,sourceAction,...basis}:null;
  }
  function recorded(s,revision) {
    const step=s.history[revision-1];
    if(step?.id!=='compare:'+subject+':'+resultFact||!sameJSON(step.event.facts,[resultFact])) return false;
    const expected=participation(s,revision);
    return !!expected&&sameJSON(expected,step.event.witness);
  }
  return {originActions,resultFact,participation,recorded};
}
