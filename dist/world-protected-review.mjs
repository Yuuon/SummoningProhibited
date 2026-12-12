import {sameJSON} from './v03-engine.mjs';

// Fixed roles, not a configurable sequence. Confirmation covers the group as
// a whole. Only the two original readings may support the confrontation.
export const protectedStages=Object.freeze([
  Object.freeze({name:'release',verb:'liftDetention',type:'detention-lifted'}),
  Object.freeze({name:'confirmation',verb:'confirmEvacuation',type:'evacuation-confirmed'}),
  Object.freeze({name:'confrontation',verb:'confrontOrder',type:'order-confronted'}),
]);

export function createProtectedReview(rule,{assert,only,key,subject,at,facts,origins,entities,offers,binding,pack,present}) {
  if(rule===undefined) return null;
  assert(binding?.contract==='system-exploration'&&binding.readerVersion==='unified-30'&&
    binding.caseId===pack.id&&binding.configId===pack.configId&&binding.packVersion===pack.version&&
    [binding.packSha256,binding.bundleSha256].every(hash=>typeof hash==='string'&&/^[0-9a-f]{64}$/.test(hash))&&
    only(rule,['release','confirmation','confrontation','materials','agreement'])&&
    Array.isArray(rule.materials)&&rule.materials.length===2);
  const {release,confirmation,confrontation,materials}=rule;
  const stages=protectedStages.map(({name})=>rule[name]);
  const records=[...materials,...stages], originActions=new Set();
  const fields=['sourceAction','target','at','source','fact','speaker','beat'];
  for(const record of records) {
    const entity=entities.get(record?.target), fact=facts.get(record?.fact);
    assert(key(record?.sourceAction)&&record.target!==subject&&entity?.at===record.at&&
      key(record.source)&&fact?.kind==='fact'&&!fact.identifies&&!fact.derivedFrom&&
      fact.source===record.source&&entity.evidenceSource===record.source&&
      Number.isInteger(record.beat)&&record.beat>=0&&pack.story.speakers[record.speaker]?.anchorId===record.target);
  }
  for(const name of ['sourceAction','target','source','fact'])
    assert(new Set(records.map(record=>record[name])).size===records.length);
  for(const input of materials) {
    const origin=origins?.get(input.actionId);
    const node=pack.story.nodes.find(n=>n.when.event==='researched'&&n.when.target===input.target&&n.when.variant===input.fact);
    assert(only(input,[...fields,'actionId'])&&origin?.kind==='read'&&origin.target===input.target&&
      node?.lines[input.beat]?.speaker===input.speaker&&
      origin.at===input.at&&!origin.requires.length&&sameJSON(origin.facts,[input.fact]));
    originActions.add(input.actionId);
  }
  const [roster,dispatch]=materials;
  const required=[[roster.fact],[roster.fact,release.fact],[roster.fact,dispatch.fact,confirmation.fact]];
  for(const [index,stage] of stages.entries()) {
    const {type}=protectedStages[index];
    const nodes=pack.story.nodes.filter(n=>n.when.event===type&&n.when.target===stage.target);
    assert(only(stage,[...fields,'requires','cost'])&&stage.at===at&&entities.get(stage.target).kind==='person'&&
      stage.cost===1&&sameJSON(stage.requires,required[index])&&nodes.length===1&&
      nodes[0].lines[stage.beat]?.speaker===stage.speaker);
  }
  const offer=offers.get(rule.agreement), outputs=stages.map(r=>r.fact);
  assert(offers.size===1&&sameJSON(offer?.requires,records.map(r=>r.fact))&&!offer.excludes?.length);
  const initial=()=>({release:null,confirmation:null,confrontation:null});

  function reading(s,input,before) {
    const revision=1+s.history.findIndex(({id,args,event})=>id===input.actionId&&args.targetId===input.target&&
      event.type==='researched'&&event.at===input.at&&event.target===input.target&&
      event.variant===origins.get(id).variant&&sameJSON(event.facts,[input.fact]));
    return revision&&revision<before&&s.evidence.includes(input.fact)?{...input,revision}:null;
  }
  const parameters=stage=>({materialIds:stage===confrontation?[roster.fact,dispatch.fact]:[roster.fact]});
  function receiptFor(s,stage,revision) {
    const first=reading(s,roster,revision);
    if(!first) return null;
    const receipt={packSha256:binding.packSha256,bundleSha256:binding.bundleSha256,
      sourceAction:stage.sourceAction,at:stage.at,target:stage.target,source:stage.source,
      speaker:stage.speaker,beat:stage.beat,resultFact:stage.fact,revision,materials:[first]};
    if(stage===release) return receipt;
    const prior=recorded(s,stage===confirmation?0:1);
    if(!prior||prior.revision>=revision||!sameJSON(prior.materials[0],first)) return null;
    if(stage===confirmation) return {...receipt,releaseRevision:prior.revision,groupEvacuated:true};
    const second=reading(s,dispatch,revision);
    if(!second) return null;
    return {...receipt,materials:[first,second],confirmationRevision:prior.revision};
  }
  function recorded(s,index) {
    const {name,verb,type}=protectedStages[index], stage=stages[index], receipt=s.protectedReview?.[name];
    if(!receipt||receipt.revision>s.revision||!s.evidence.includes(stage.fact)) return null;
    const entry=s.history[receipt.revision-1], event=entry?.event;
    return entry?.id===verb+':'+stage.target&&sameJSON(entry.args,{targetId:stage.target,...parameters(stage)})&&
      event.type===type&&event.target===stage.target&&event.at===stage.at&&sameJSON(event.facts,[stage.fact])&&
      sameJSON(event.receipt,receipt)&&sameJSON(receipt,receiptFor(s,stage,receipt.revision))?receipt:null;
  }
  function current(s) {
    const final=recorded(s,2);
    return final?{releaseRevision:s.protectedReview.release.revision,confirmationRevision:final.confirmationRevision,
      confrontationRevision:final.revision}:null;
  }
  function authorized(s,consent,event) {
    const chain=current(s);
    return !!chain&&consent.revision>chain.confrontationRevision&&
      Object.entries(chain).every(([key,value])=>event?.[key]===value&&consent[key]===value);
  }
  function candidates(s,target,add) {
    const index=stages.findIndex(stage=>stage.target===target);
    if(index<0||s.position!==at||!present(s,target)) return;
    const stage=stages[index], {name,verb}=protectedStages[index];
    add(verb,target,{cost:stage.cost,parameters:parameters(stage),completed:!!s.protectedReview[name],
      blocked:!s.evidence.includes(stage.fact)&&receiptFor(s,stage,s.revision+1)?null:'尚缺现场办理依据。'});
  }
  function apply(s,next,verb,event,learn) {
    const index=protectedStages.findIndex(stage=>stage.verb===verb);
    const {name,type}=protectedStages[index], stage=stages[index], receipt=receiptFor(s,stage,next.revision);
    assert(receipt&&!s.protectedReview[name]&&event.target===stage.target&&s.position===at&&present(s,stage.target));
    next.protectedReview={...s.protectedReview,[name]:receipt};
    Object.assign(event,{type,at,receipt});
    return learn([stage.fact]);
  }
  return {originActions,outputs,initial,candidates,apply,current,authorized};
}
