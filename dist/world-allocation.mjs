import {sameJSON} from './v03-engine.mjs';

// One local disposition, two exclusive paths. Inspecting the consignment
// changes only the stock. Only the roster action can preserve the seats.
const preservePath=['dispatch','inspect','preserve'], diversionPath=['approve','divert'];
const allocationStages=[
  {name:'dispatch',type:'stock-dispatched',excludes:diversionPath},
  {name:'preserve',type:'seats-preserved',excludes:diversionPath},
  {name:'approve',type:'diversion-approved',excludes:preservePath},
  {name:'inspect',type:'stock-verified',prior:'dispatch',excludes:diversionPath},
  {name:'divert',type:'seat-reassigned',prior:'approve',excludes:preservePath},
];

export function createAllocation(world,{assert,only,key,entities,links,facts,pack,binding,subject,at,refusals,present}) {
  const {allocation:rule}=world,{story}=pack;
  assert(only(rule,['id','delivery',...allocationStages.map(stage=>stage.name)])&&key(rule.id)&&
    binding?.contract==='system-exploration'&&binding.readerVersion==='unified-42'&&
    binding.caseId===pack.id&&binding.configId===pack.configId&&binding.packVersion===pack.version&&
    [binding.packSha256,binding.bundleSha256].every(hash=>/^[0-9a-f]{64}$/.test(hash))&&
    only(world,['entities','links','inventory','facts','negotiation','identitySources','identityProof',
      'fieldwork','refusals','allocation','returnSites'])&&!world.inventory.length&&
    only(world.negotiation,['identity','offers'])&&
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
  function current(s,received=false) {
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
    if(received&&state.stock==='ready') state.stock='received';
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
  function apply(s,next,event,learn,{args:{stage:name}}) {
    const state=current(s), stage=allocationStages.find(step=>step.name===name);
    assert(state&&stage&&event.target===rule[name].target&&s.position===rule[name].at&&
      !excluded(state,stage)&&!state.records[name]&&(!stage.prior||state.records[stage.prior]));
    Object.assign(event,transition(state,stage,next.revision));
    next.allocationState=state;
    return learn(event.facts);
  }
  const delivery=createDelivery(rule,{assert,only,key,pack,identity,subject,at,present,current});
  return {initial:()=>({allocationState:initial(),transaction:null}),candidates,apply,
    events:allocationStages.map(stage=>stage.type),outputs:steps.map(step=>step.resultFact),confirmOffer:true,
    // Before consent require a fresh handover. Afterwards authorized() replays
    // that handover against the received stock or the recorded stranded party.
    current:(s,offer)=>s.consentReceipt?s.transaction?.offer===offer.id:delivery.ready(s,offer.id),
    consent(s,receipt,event,next) {
      delivery.apply(s,next,event);
      receipt.transferRevision=event.transferRevision;
      receipt.allocationBasis={...next.transaction.basis};
    },
    authorized:delivery.authorized,
    view:({allocationState,transaction})=>structuredClone({allocationState,transaction})};
}

// The local disposition and consent settle in one offer. Neither inspection
// nor reassignment is evidence that the recipient has taken delivery.
function createDelivery(rule,{assert,only,key,pack,identity,subject,at,present,current}) {
  const d=rule.delivery, {world,story}=pack, {offers}=world.negotiation;
  const r=d.returnRule;
  assert(only(r,['actionId','targetId','position','cost'])&&key(r.actionId)&&r.targetId===subject&&
    r.position===at&&r.cost===0&&![d.preserve?.offer,d.divert?.offer,...allocationStages.map(({name})=>rule[name].sourceAction)].includes(r.actionId)&&
    story.nodes.some(n=>n.when.event==='returned'&&n.when.basis==='voluntary'&&
      n.when.target===subject&&n.lines[0]?.speaker===subject));
  assert(only(d,['handler','recipient','at','speaker','preserve','divert','returnRule'])&&d.at===at&&d.recipient===subject&&
    d.handler===rule.inspect.target&&d.speaker===rule.inspect.speaker&&story.speakers[subject]?.anchorId===subject&&
    sameJSON(world.returnSites,[{at,policy:'voluntary'}])&&
    offers.length===2&&story.endings.length===2&&Object.keys(story.receipts).length===2&&
    d.preserve?.offer!==d.divert?.offer&&pack.evaluation.best.offer===d.preserve?.offer);
  for(const name of ['preserve','divert']) {
    const plan=d[name], preserve=name==='preserve';
    assert(only(plan,['offer','assets','description'])&&key(plan.offer)&&typeof plan.description==='string'&&
      Array.isArray(plan.assets)&&plan.assets.length===(preserve?3:2)&&new Set(plan.assets).size===plan.assets.length&&
      plan.assets.every(asset=>typeof asset==='string'&&asset.trim()&&plan.description.includes(asset))&&
      story.receipts[plan.offer]?.summary&&story.endings.some(e=>e.when.offer===plan.offer&&e.when.target===subject)&&
      story.nodes.some(n=>n.when.event==='agreed'&&n.when.offer===plan.offer&&n.when.target===subject&&
        n.lines[1]?.speaker===d.speaker&&n.lines[2]?.speaker===subject)&&
      sameJSON(offers.find(o=>o.id===plan.offer),{id:plan.offer,
        requires:preserve?[rule.inspect.resultFact,rule.preserve.resultFact]:[rule.divert.resultFact],
        visibleWith:preserve?[]:[rule.approve.resultFact],excludes:preserve?rule.dispatch.excludes:rule.approve.excludes,
        present:[d.handler]}));
  }

  function transaction(s,offer,revision,delivered) {
    const preserve=offer===d.preserve.offer, plan=preserve?d.preserve:d.divert;
    if(offer!==plan.offer||s.position!==at||s.verified!==subject||!present(s,subject)||!present(s,d.handler)) return null;
    // A second offer must remain impossible even if both receipt fields
    // have been removed from a live state while its history still exists.
    const before=s.history.slice(0,revision-1);
    if(before.some(h=>h.event.type==='agreed'||h.event.transaction)) return null;
    const identified=before.findIndex(h=>h.id==='verify:'+subject&&h.event.type==='identified'&&
      h.event.target===subject&&h.event.outcome==='confirmed');
    if(identified<0||!before.some((h,i)=>i>identified&&h.id==='negotiate:'+subject&&
      h.event.type==='opened'&&h.event.target===subject)) return null;
    const state=current(s,preserve&&delivered);
    if(!state) return null;
    const path=preserve?preservePath:diversionPath;
    if(path.some(k=>!(state.records[k]?.revision<revision))) return null;
    const basis=Object.fromEntries(path.map(k=>[k,state.records[k].revision]));
    const warrant=state.records[preserve?'inspect':'divert'];
    return {...identity,offer,at,handler:d.handler,speaker:d.speaker,recipient:subject,revision,basis,
      payment:{kind:'allocation',warrant:warrant.resultFact,source:warrant.source,sourceAction:warrant.sourceAction,
        assets:[...plan.assets],description:plan.description},
      ...(preserve?{seatReleased:true}:{stranded:{...state.stranded}})};
  }
  function ready(s,offer) {
    return !s.transaction&&!s.consentReceipt&&transaction(s,offer,s.revision+1,false);
  }
  function apply(s,next,event) {
    const receipt=ready(s,event.offer);
    assert(receipt&&receipt.revision===next.revision&&event.target===subject);
    next.transaction=receipt;
    if(receipt.seatReleased) next.allocationState={...s.allocationState,stock:'received'};
    Object.assign(event,{at,transferRevision:next.revision,transaction:structuredClone(receipt)});
  }
  function authorized(s,receipt,event) {
    const {offerId,revision}=receipt, entry=s.history[revision-1];
    if(revision!==s.revision||receipt.elapsed!==s.elapsed||receipt.transferRevision!==revision||
      event?.transferRevision!==revision||event.at!==at||entry.id!=='offer:'+subject+':'+offerId||
      !sameJSON(entry.args,{targetId:subject,offerId})) return false;
    const expected=transaction(s,offerId,revision,true);
    return !!expected&&sameJSON(s.transaction,expected)&&sameJSON(event.transaction,expected)&&
      sameJSON(receipt.allocationBasis,expected.basis);
  }
  return {ready,apply,authorized};
}
