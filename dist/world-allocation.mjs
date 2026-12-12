import {sameJSON} from './v03-engine.mjs';

// One local disposition, two exclusive paths. Inspecting the consignment
// changes only the stock. Only the roster action can preserve the seats.
const preservePath=['dispatch','inspect','preserve'], diversionPath=['approve','divert'];
export const allocationStages=[
  {name:'dispatch',type:'stock-dispatched',excludes:diversionPath},
  {name:'preserve',type:'seats-preserved',excludes:diversionPath},
  {name:'approve',type:'diversion-approved',excludes:preservePath},
  {name:'inspect',type:'stock-verified',prior:'dispatch',excludes:diversionPath},
  {name:'divert',type:'seat-reassigned',prior:'approve',excludes:preservePath},
];

export function createAllocation(rule,{assert,only,key,entities,links,facts,pack,binding,subject,at,refusals}) {
  if(rule===undefined) return null;
  const {world,story}=pack;
  assert(only(rule,['id',...allocationStages.map(stage=>stage.name)])&&key(rule.id)&&
    binding?.contract==='system-exploration'&&binding.readerVersion==='unified-40'&&
    binding.caseId===pack.id&&binding.configId===pack.configId&&binding.packVersion===pack.version&&
    [binding.packSha256,binding.bundleSha256].every(hash=>/^[0-9a-f]{64}$/.test(hash))&&
    only(world,['entities','links','inventory','facts','negotiation','identitySources','identityProof',
      'fieldwork','refusals','allocation','returnSites'])&&!world.inventory.length&&!world.returnSites.length&&
    only(world.negotiation,['identity','offers'])&&!world.negotiation.offers.length&&
    !story.endings.length&&!Object.keys(story.receipts).length&&
    only(world.fieldwork,['topics','actors','routes','anchors','relocations'])&&
    ['actors','routes','anchors','relocations'].every(k=>!world.fieldwork[k]?.length));
  const steps=allocationStages.map(({name})=>rule[name]);
  for(const {name,prior,excludes,type} of allocationStages) {
    const step=rule[name];
    assert(only(step,['sourceAction','at','target','speaker','source','resultFact','cost','requires','excludes']));
    const handler=entities.get(step.target), fact=facts.get(step.resultFact);
    assert(key(step.sourceAction)&&step.cost===1&&handler?.kind==='person'&&handler.at===step.at&&handler.id!==subject&&
      key(step.speaker)&&story.speakers[step.speaker]?.anchorId===step.target&&
      fact?.kind==='fact'&&!fact.identifies&&!fact.derivedFrom&&fact.source===step.source&&
      sameJSON(step.requires,prior?[rule[prior]?.resultFact]:[])&&
      sameJSON(step.excludes,excludes.map(other=>rule[other]?.resultFact))&&
      story.nodes.some(node=>node.when.event===type&&node.when.acquired===step.resultFact&&
        node.when.target===step.target&&node.lines[0].speaker===step.speaker));
  }
  const {dispatch,preserve,approve,inspect,divert}=rule;
  const sameDesk=(a,b)=>['at','target','speaker'].every(k=>a[k]===b[k]);
  assert(['sourceAction','source','resultFact'].every(k=>new Set(steps.map(step=>step[k])).size===steps.length)&&
    ['at','target','speaker'].every(k=>new Set([dispatch[k],preserve[k],inspect[k]]).size===3)&&
    sameDesk(preserve,approve)&&sameDesk(inspect,divert)&&inspect.at===at&&
    refusals.size===2&&[...refusals.values()].every(r=>r.target===subject&&r.at===at&&r.afterIdentity&&!r.requiresOpened)&&
    [...refusals.values()].some(r=>!r.requires.length&&!r.excludes.length)&&
    [...refusals.values()].some(r=>sameJSON(r.requires,[dispatch.resultFact])&&sameJSON(r.excludes,dispatch.excludes)));
  const identity={allocationId:rule.id,packSha256:binding.packSha256,bundleSha256:binding.bundleSha256};
  const initial=()=>({stock:'undispatched',seats:'unsealed',stranded:null,records:{}});
  const args=name=>({targetId:rule[name].target,allocationId:rule.id,stage:name});
  const actionId=step=>'allocate:'+step.target+':'+step.resultFact;
  const excluded=(state,stage)=>stage.excludes.some(other=>state.records[other]);
  function transition(state,{name,type,prior},revision) {
    const {sourceAction,target,at,speaker,source,resultFact}=rule[name];
    const receipt={...identity,sourceAction,at,target,speaker,source,resultFact,revision,
      ...(prior?{priorRevision:state.records[prior].revision}:{})};
    const event={type,at,target,variant:resultFact,facts:[resultFact],receipt};
    state.records[name]=receipt;
    switch(name) {
      case 'dispatch': state.stock='dispatched'; break;
      case 'inspect': state.stock='ready'; break;
      case 'preserve': state.seats='preserved'; break;
      case 'approve': state.seats='approved'; break;
      case 'divert':
        state.seats='reassigned';
        state.stranded={at,source,approvalRevision:receipt.priorRevision,reassignmentRevision:revision};
        event.stranded={...state.stranded};
        break;
    }
    return event;
  }

  // Rebuild from actual commands, including location and predecessor order.
  // A matching fact, or an edited record paired with an ordinary reading, cannot advance the path.
  function current(s) {
    if(s.history.length!==s.revision) return null;
    const state=initial();
    let position=pack.start;
    for(const [index,entry] of s.history.entries()) {
      if(entry.event.type==='moved') {
        const edge=links.get(entry.event.target);
        if(edge?.from!==position||entry.id!=='move:'+edge.id||entry.args.edgeId!==edge.id) return null;
        position=edge.to;
      }
      const stage=allocationStages.find(({name})=>entry.id===actionId(rule[name]));
      if(!stage) {
        if(allocationStages.some(({type,name})=>entry.event.type===type||entry.event.facts?.includes(rule[name].resultFact))) return null;
        continue;
      }
      const {name,prior}=stage;
      if(entry.event.type==='exhausted'&&s.phase==='failed'&&index===s.revision-1) continue;
      if(position!==rule[name].at||!sameJSON(entry.args,args(name))||state.records[name]||excluded(state,stage)||
        prior&&!state.records[prior]||!sameJSON(entry.event,transition(state,stage,index+1))) return null;
    }
    if(position!==s.position||!sameJSON(state,s.allocationState)||
      allocationStages.some(({name})=>!!state.records[name]!==s.evidence.includes(rule[name].resultFact))) return null;
    return state;
  }

  function candidates(s,target,add) {
    const available=allocationStages.filter(({name})=>rule[name].target===target&&rule[name].at===s.position);
    if(!available.length) return;
    const state=current(s);
    if(!state) return;
    for(const stage of available) {
      const {name,prior}=stage, step=rule[name];
      if(excluded(state,stage)) continue;
      add('allocate',target,{variant:step.resultFact,parameters:args(name),cost:step.cost,
        completed:!!state.records[name],blocked:prior&&!state.records[prior]?'尚缺前序办理记录。':null});
    }
  }
  function apply(s,next,name,event,learn) {
    const state=current(s), stage=allocationStages.find(step=>step.name===name);
    assert(state&&stage&&event.target===rule[name].target&&s.position===rule[name].at&&
      !excluded(state,stage)&&!state.records[name]&&(!stage.prior||state.records[stage.prior]));
    Object.assign(event,transition(state,stage,next.revision));
    next.allocationState=state;
    return learn(event.facts);
  }
  return {initial,candidates,apply,outputs:steps.map(step=>step.resultFact)};
}
