import {sameJSON} from './v03-engine.mjs';

// A witness belongs to a single comparison. No persistent actor or attendance
// flag: both the offer and the return reconstruct its basis from this history.
export function createWitnessedCheck(rules,{assert,only,key,text,origins,facts,subject,at}) {
  const selected=rules.filter(rule=>rule.witness!==undefined);
  if(!selected.length) return null;
  assert(selected.length===1);
  const [check]=selected, {witness,resultFact,materials}=check;
  assert(only(witness,['role','sourceAction','conclusion','inputs'])&&text(witness.role)&&key(witness.sourceAction)&&
    check.at===at&&materials.length===1&&check.requires.length===0&&
    Array.isArray(witness.inputs)&&witness.inputs.length>=2);
  const {role,sourceAction,conclusion,inputs}=witness;
  const originActions=new Set();
  function validate(record,requires) {
    const fact=facts.get(record?.fact), origin=origins?.get(record?.actionId);
    assert(only(record,['fact','source','at','actionId'])&&fact?.kind==='fact'&&!fact.derivedFrom&&
      fact.source===record.source&&record.source!==subject&&origin?.kind==='read'&&
      origin.target===record.source&&origin.at===record.at&&sameJSON(origin.facts,[record.fact])&&
      sameJSON(origin.requires,requires));
    originActions.add(record.actionId);
  }
  for(const input of inputs) validate(input,[]);
  validate(conclusion,inputs.map(row=>row.fact));
  assert(conclusion.fact===materials[0]&&conclusion.at===at&&
    new Set(inputs.map(input=>input.source)).size===inputs.length);

  function reading(s,record) {
    const revision=1+s.history.findIndex(({id,args,event})=>id===record.actionId&&args.targetId===record.source&&
      event.type==='researched'&&event.target===record.source&&event.at===record.at&&
      event.variant===origins.get(id).variant&&sameJSON(event.facts,[record.fact]));
    return revision&&s.evidence.includes(record.fact)?{...record,revision}:null;
  }

  function participation(s,revision) {
    if(s.verified!==subject||s.position!==at||check.excludes.some(id=>s.evidence.includes(id))) return null;
    const identityRevision=1+s.history.findIndex(({id,args,event})=>id==='verify:'+subject&&args.targetId===subject&&
      event.type==='identified'&&event.target===subject&&event.outcome==='confirmed');
    const openedRevision=1+s.history.findIndex(({id,args,event})=>id==='negotiate:'+subject&&args.targetId===subject&&
      event.type==='opened'&&event.target===subject);
    if(!identityRevision||identityRevision>=openedRevision||openedRevision>=revision) return null;
    const basis=reading(s,conclusion), upstream=inputs.map(input=>reading(s,input));
    if(!basis||basis.revision>=revision||!upstream.every(r=>r&&r.revision<basis.revision)) return null;
    return {role,sourceAction,subject,at,resultFact,revision,identityRevision,openedRevision,
      conclusion:basis,inputs:upstream};
  }
  function recorded(s,revision) {
    const step=s.history[revision-1];
    if(step?.id!=='compare:'+subject+':'+resultFact||!sameJSON(step.event.facts,[resultFact])) return false;
    const expected=participation(s,revision);
    return !!expected&&sameJSON(expected,step.event.witness);
  }
  return {originActions,resultFact,participation,recorded};
}
