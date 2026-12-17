import {createSystemExploration} from './system-exploration.mjs';
import {fieldConsentReaderVersion} from './fixed-pack.mjs';
import {validPlacements} from './v03-packing.mjs';
import {fieldExchangePoints} from './field-inventory.mjs';
export {fieldInventory} from './field-inventory.mjs';
import {compileItinerary,ordinaryCategories} from './run-itinerary.mjs';
import {sameJSON} from './v03-engine.mjs';

export const isFieldRoundVersion=version=>typeof version==='string'&&/^field-round-1-[a-f0-9]{64}$/.test(version);

export async function sha256(bytes) {
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}

const exact=(object,keys)=>object&&typeof object==='object'&&!Array.isArray(object)&&
  Object.keys(object).every(k=>keys.includes(k));
const token=s=>typeof s==='string'&&!!s&&s.trim()===s;
const unique=ids=>new Set(ids).size===ids.length;
const names=ids=>Array.isArray(ids)&&unique(ids)&&ids.every(token);
const positive=n=>Number.isSafeInteger(n)&&n>0;
const ordinary=category=>ordinaryCategories.includes(category);

function routedItinerary(rows,routing) {
  if(!routing.tool||!exact(routing,['tool','challenge','avoidConsecutiveChaos','chaosChances','replacements'])||
     !Array.isArray(routing.chaosChances)||routing.chaosChances.length<2||
     !Array.isArray(routing.replacements)||typeof routing.challenge!=='boolean'||
     typeof routing.avoidConsecutiveChaos!=='boolean'||!unique(rows.map(r=>r.round.scriptId))||
     !unique(rows.map(r=>r.binding.configId))||!unique(rows.map(r=>r.binding.packSha256)))
    throw new TypeError('换关调度配置无效。');
  const pool=accept=>rows.filter(r=>accept(r.round.category)).map(({id,round})=>({caseRef:id,weight:round.weight}));
  const story=new Map(pool(c=>c==='story').map(r=>[r.caseRef,r.weight]));
  // This local registration only emits run flags on completion. There is no
  // persistent authoring input from which an unknown predicate could arise.
  const emitted=new Set(rows.flatMap(r=>(r.round.events??[]).map(e=>e.flag)));
  const assigned=new Set();
  for(const rule of routing.replacements) {
    if(!exact(rule,['stage','flags','pool','public'])||!Number.isInteger(rule.stage)||!names(rule.flags)||
       rule.flags.some(flag=>!emitted.has(flag))||
       (rule.public!==undefined&&(typeof rule.public!=='boolean'||rule.public&&rule.flags.length))||
       !Array.isArray(rule.pool)||!rule.pool.every(r=>exact(r,['caseRef','weight'])&&
         story.has(r.caseRef)&&story.get(r.caseRef)===r.weight)||!unique(rule.pool.map(r=>r.caseRef)))
      throw new TypeError('剧情关卡未登记或条件无效。');
    for(const r of rule.pool) assigned.add(r.caseRef);
  }
  if(assigned.size!==story.size) throw new TypeError('剧情关卡缺少关次。');
  const {tool,...policy}=routing;
  return {mode:'script-pool',regular:pool(ordinary),chaos:pool(c=>c==='chaos'),...policy};
}

// A disabled row participates in neither the initial draw nor the reserve.
// Keep the old registration byte-for-byte when routing is absent.
export async function fieldRoundConfig(rows,defaults) {
  const active=rows.filter(r=>r.round.enabled!==false);
  const routing=active[0]?.round.routing;
  const shared=active.some(r=>r.round.inventoryMode==='shared-field');
  if(!unique(rows.map(r=>r.id))||active.length<2||routing!==undefined&&(!routing||!shared)||
     !routing&&rows.some(r=>Object.hasOwn(r.round,'enabled')))
    throw new TypeError('整轮现场登记不完整。');
  const cases=Object.fromEntries(active.map(({id,round,binding})=>{
    const {scriptId,category,weight,inventoryMode,exchangePoints={},events,enabled,routing:policy,...extra}=round;
    if(typeof id!=='string'||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)||binding?.caseId!==id||
       !token(scriptId)||!positive(weight)||(!ordinary(category)&&!(routing&&['chaos','story'].includes(category)))||
       (enabled!==undefined&&enabled!==true)||!sameJSON(policy,routing)||
       (events!==undefined&&(!routing||!Array.isArray(events)))||
       inventoryMode!==(shared?'shared-field':undefined)||!sameJSON(exchangePoints,{})||Object.keys(extra).length)
      throw new TypeError('现场关卡登记无效。');
    return [id,{catalog:id,scriptId,category,...(events?{events}:{})}];
  }));
  const config={
    cases,equipment:[],...(shared?{inventoryMode:'shared-field'}:{}),exchangePoints:shared?fieldExchangePoints():{},costLimit:defaults.costLimit,
    scorePerCurrency:defaults.scorePerCurrency,scorePerSupplyPoint:defaults.scorePerSupplyPoint,
    ...(routing?{swapTool:routing.tool}:{}),
    itinerary:routing?routedItinerary(active,routing):{mode:'script-pool',regular:active.map(({id,round})=>({caseRef:id,weight:round.weight})),
      chaos:[],chaosChances:[0,0],replacements:[]},
  };
  compileItinerary(config.itinerary,new Set(Object.keys(cases)),cases);
  const bytes=new TextEncoder().encode(JSON.stringify([config,active.map(row=>row.binding)]));
  return {...config,version:'field-round-1-'+await sha256(bytes)};
}

export function fieldEvents(row,world,challenge) {
  const events=row.events===undefined?[]:row.events;
  if(!Array.isArray(events)||!events.every(e=>exact(e,['flag','evidence'])&&token(e.flag)&&
    (e.evidence===undefined||names(e.evidence)&&e.evidence.every(id=>world.facts.some(f=>f.id===id)))))
    throw new TypeError('现场结案事件无效。');
  return challenge?[]:events;
}

// Search only travel actions offered by the engine. During a walk only
// requiresVisit can distinguish arrivals at the same place with equal time.
// Keep the cheapest pending move per such state and dispatch it on removal.
function witnessActions(engine,links) {
  const destinations=new Map(links.map(l=>[l.id,l.to]));
  const gates=[...new Set(links.map(l=>l.requiresVisit).filter(Boolean))];
  const key=(at,visited)=>gates.length?JSON.stringify([at,...gates.filter(id=>id===at||visited.includes(id))]):at;
  function take(state,action) {
    if(!action?.enabled) return;
    const {id:actionId,type,args}=action;
    const result=engine.v03Dispatch(state,{actionId,type,args,revision:state.revision});
    if(result.ok&&result.state.phase!=='failed') return result;
  }
  function walk(state,view,to) {
    const settled=new Set(),pending=new Map();
    while(state.position!==to) {
      settled.add(key(state.position,state.visited));
      for(const action of view.actions) {
        if(action.type!=='travel'||!action.enabled) continue;
        const elapsed=state.elapsed+action.cost;
        if(elapsed>=view.timeLimit) continue;
        const at=destinations.get(action.args.edgeId),id=key(at,state.visited);
        if(settled.has(id)||pending.get(id)?.elapsed<=elapsed) continue;
        pending.set(id,{id,at,elapsed,state,action});
      }
      let result;
      while(!result) {
        let next;
        for(const edge of pending.values())
          if(!next||edge.elapsed<next.elapsed||edge.elapsed===next.elapsed&&edge.at===to) next=edge;
        if(!next) return;
        pending.delete(next.id);
        result=take(next.state,next.action);
      }
      ({state,view}=result);
    }
    return {state,view};
  }
  return {take,walk};
}

// Only the original verified offers imply independent identity evidence.
// Control and public agreements share the site requirements alone.
// Use the field engine for unresolved flags. An unproved branch cannot
// establish a conflict. Departure still checks the actual bag.
function completionFlags({world,interactions},engine,events,rules) {
  const {negotiation,identityProof,identitySources}=world;
  const {identity,opening}=negotiation;
  const emits=facts=>new Set(events.filter(e=>(e.evidence??[]).every(id=>facts.has(id))).map(e=>e.flag));
  const siteFacts=world.fieldControl?world.returnSites[0].requires??[]:[];
  const known=emits(new Set(siteFacts));
  const exactFlags=known=>({known,unknown:new Set()});
  if(events.every(e=>known.has(e.flag))) return [exactFlags(known)];
  const records=new Map(world.facts.map(f=>[f.id,f]));
  const subject=world.entities.find(e=>e.summoned);
  const alternatives=[];
  for(const offer of identityProof?negotiation.offers:[]) {
    const required=[...offer.requires,...(offer.visibleWith??[]),...(offer.requiredActions??[]).map(r=>r.record)];
    const must=new Set([...required,...(identity?.visibleWith??[])]);
    if(opening!==undefined) must.add(opening);
    if(offer.excludes?.some(id=>must.has(id))) continue;
    const proofs=new Set(identityProof.filter(id=>!offer.excludes?.includes(id)));
    const groups=new Map();
    for(const id of proofs) {
      const {source}=records.get(id);
      groups.set(source,groups.has(source)?null:id);
    }
    if(groups.size<identitySources) continue;
    // A particular record is indispensable only if removing it drops
    // the number of distinct available sources below the threshold.
    if(groups.size===identitySources)
      for(const id of groups.values()) if(id!==null) must.add(id);
    if(offer.consent!==undefined) must.add(offer.consent);
    alternatives.push({offer,required,proofs,flags:emits(must)});
  }
  // Intersect flags, not facts: distinct offers may emit the same flag.
  // Only exclusions that survive consent can rule an event out. Failure
  // to reconstruct a completion says nothing about its optional evidence.
  const unknown=new Set();
  for(const {flag,evidence=[]} of events) {
    if(known.has(flag)) continue;
    // A refusal or a missing identity record need not prevent control.
    // Only a real completion below can prove an optional combination.
    if(world.fieldControl) unknown.add(flag);
    else if(alternatives.length&&alternatives.every(a=>a.flags.has(flag))) known.add(flag);
    else if(!alternatives.length||alternatives.some(({offer})=>
      evidence.every(id=>id===offer.consent||!offer.excludes?.includes(id)))) unknown.add(flag);
  }
  const summary={known,unknown};
  if(!unknown.size) return [summary];

  // Follow declared positive dependencies only. A topic that sets a local
  // flag is a suggestion, never proof that the action or flag is available.
  const topics=world.fieldwork?.topics??[];
  const gates=new Map(interactions?.topics?.map(g=>[g.id,g]));
  const setters=new Map();
  for(const topic of topics) for(const flag of gates.get(topic.id)?.set??[])
    if(!setters.has(flag)) setters.set(flag,topic);
  const entities=new Map(world.entities.map(e=>[e.id,e]));
  const {take,walk}=witnessActions(engine,world.links);
  function witness(offer,proof,wanted) {
    let state=engine.createV03Run(0),view=engine.v03View(state);
    const action=id=>view.actions.find(a=>a.id===id);
    function accept(result) {
      if(!result) return false;
      ({state,view}=result);
      return true;
    }
    const dispatch=a=>accept(take(state,a));
    const step=id=>dispatch(action(id));
    const reach=to=>accept(walk(state,view,to));
    const pending=new Set();
    function prerequisites(guard) {
      return (guard?.facts??[]).every(learn)&&(guard?.flags??[]).every(flag=>
        state.flags?.includes(flag)||setters.has(flag)&&learn(setters.get(flag).records[0]));
    }
    function learn(id) {
      if(state.evidence.includes(id)) return true;
      if(pending.has(id)) return false;
      pending.add(id);
      const topic=topics.find(t=>t.records.includes(id));
      if(topic) {
        const gate=gates.get(topic.id);
        return (topic.visibleWith??[]).every(learn)&&(topic.requires??[]).every(learn)&&
          prerequisites(gate?.visibleWhen)&&prerequisites(gate?.requires)&&
          reach(topic.at)&&step([topic.kind,topic.target,topic.id].join(':'));
      }
      // Only the current action list can authorize a reading. Dispatch
      // consumes any charge and enforces exclusions, location and time.
      const source=entities.get(records.get(id).source),reading=source?.reading;
      return reading?.records.includes(id)&&reading.requires.every(learn)&&reach(source.at)&&
        dispatch(view.actions.find(a=>a.type==='use'&&a.args.targetId===source.id&&
          a.args.instanceId===reading.instanceId))&&state.evidence.includes(id);
    }
    if(!siteFacts.every(learn)) return;
    if(!offer) {
      if(!wanted.every(learn)||!reach(subject.at)||!step('engage:'+subject.id)) return;
      while(state.control.active) if(!step('roll:'+subject.id)) return;
      if(step('return:'+subject.id)&&state.phase==='complete') return new Set(state.evidence);
      return;
    }
    if(!proof.every(learn)||!(identity?.visibleWith??[]).every(learn)||!reach(subject.at)||
       !step('verify:'+subject.id)) return;
    const negotiate='negotiate:'+subject.id;
    if(action(negotiate)&&!step(negotiate)) return;
    if(wanted.every(learn)&&reach(subject.at)&&step('offer:'+subject.id+':'+offer.id)&&
       step('return:'+subject.id)&&state.phase==='complete') return new Set(state.evidence);
  }

  // Try one minimal proof per alternative and the declared event conjunctions,
  // not the power set of facts. Re-evaluate ALL events on each same-case witness.
  const goals=[[],...events.map(e=>e.evidence??[])];
  for(const {flags} of rules) if(flags.length>1)
    goals.push(events.filter(e=>flags.includes(e.flag)).flatMap(e=>e.evidence??[]));
  const outcomes=new Map();
  function record(facts) {
    if(!facts) return;
    const flags=emits(facts);
    outcomes.set(JSON.stringify([...flags].sort()),exactFlags(flags));
  }
  if(world.fieldControl) for(const goal of goals) record(witness(null,[],goal));
  for(const {offer,required,proofs} of alternatives) {
    const ids=[...proofs],tried=new Set();
    function check(extra,available) {
      const sources=new Map();
      for(const id of [...extra,...required,...available]) {
        const source=records.get(id).source;
        if(proofs.has(id)&&!sources.has(source)) sources.set(source,id);
        if(sources.size===identitySources) break;
      }
      if(sources.size<identitySources) return;
      const wanted=[...required,...extra.filter(id=>id!==offer.consent)];
      const proof=[...sources.values()],plan=JSON.stringify([proof,wanted]);
      if(tried.has(plan)) return;
      tried.add(plan);
      record(witness(offer,proof,wanted));
    }
    for(const goal of goals) check(goal,ids);
    // A fallback may need a different subset of independent sources.
    if(ids.length>identitySources) for(const id of ids) check([],ids.filter(other=>other!==id));
  }
  return [summary,...outcomes.values()];
}

// A flag-dependent reading needs one coherent history. Let the field engine
// choose the first matching outcome, apply clears and enforce per-outcome
// visits. Only interactions that can affect a topic guard need dispatch.
function flagSupply(engine,world,interactions,carry) {
  const flags=new Set(),rules=new Set(),maskingItems=new Set();
  let outcomes=0;
  const publicOffers=world.negotiation?.publicOffers??[];
  let focus=publicOffers.length>0;
  function depend(g) {
    for(const id of g?.flags??[]) flags.add(id);
    for(const id of g?.without??[]) flags.add(id);
    if(g?.selected) focus=true;
  }
  for(const g of interactions?.topics??[]) {
    depend(g.visibleWhen);
    depend(g.requires);
  }
  for(const offer of publicOffers) depend(offer.condition);
  if(!flags.size&&!world.fieldControl) return {maskingItems};
  let before;
  do {
    before=flags.size;
    for(const a of interactions?.actions??[]) {
      const key=[a.verb,a.target,a.id].join(':');
      if(rules.has(key)||!a.outcomes.some(o=>o.set?.some(id=>flags.has(id))||o.clear?.some(id=>flags.has(id)))) continue;
      rules.add(key);
      outcomes+=a.outcomes.length;
      if(a.verb==='attempt') focus=true;
      depend(a.visibleWhen);
      depend(a.requires);
      for(const o of a.outcomes) {
        depend(o.when);
        for(const id of o.when?.items??[]) if(carry.includes(id)) maskingItems.add(id);
      }
    }
  } while(flags.size!==before);
  const system=[...flags].some(id=>!interactions?.flags.includes(id));
  const subject=world.entities.find(e=>e.summoned).id;
  function relevant({id}) {
    if(world.fieldControl&&/^(engage|return):/.test(id)) return id.endsWith(':'+subject);
    if(id.startsWith('focus:')) return focus||system;
    if(id.startsWith('verify:')) return id==='verify:'+subject;
    if(id.startsWith('attempt:')) return system||rules.has(id);
    if(id.startsWith('survey:')||id.startsWith('inquire:')) return rules.has(id);
    return id!=='closeInquiry:case';
  }
  // Try finishing and local progress before making detours. Backtracking
  // still allows a different action to change the next matching outcome.
  function rank(a) {
    if(a.type==='travel') return 3;
    if(rules.has(a.id)) return 2;
    return /^(verify|negotiate|offer|return):/.test(a.id)?0:1;
  }
  const {take}=witnessActions(engine,world.links);
  function witness(inventory) {
    const start=engine.createV03Run(0);
    start.inventory=inventory;
    // Bound proof work by declaration size, not the power set of histories.
    // An unfinished search or a time failure cannot diagnose missing supply.
    let remaining=8*(world.entities.length+world.links.length+world.facts.length+outcomes);
    const seen=new Map();
    let uncertain=false;
    function visit(state,view) {
      if(state.phase==='complete') return true;
      const key=JSON.stringify([state.position,[...state.visited].sort(),state.selected,
        state.history.filter(h=>h.event.type!=='moved'&&h.event.type!=='focused')]);
      if(seen.get(key)<=state.elapsed) return false;
      seen.set(key,state.elapsed);
      for(const a of view.actions.filter(relevant).sort((a,b)=>rank(a)-rank(b))) {
        if(!a.enabled) {
          if(a.disabledReason?.code==='insufficientTime') uncertain=true;
          continue;
        }
        if(--remaining<0) return false;
        const result=take(state,a);
        if(!result) uncertain=true;
        else if(visit(result.state,result.view)) return true;
      }
      return false;
    }
    if(visit(start,engine.v03View(start))) return true;
    return uncertain||remaining<0?undefined:false;
  }
  return {witness,maskingItems};
}

// Without a flag consumer, feedback actions cannot supply a prerequisite.
// Keep the fixed point for ordinary evidence and item dependencies.
function supplyCheck({world,interactions,start,nodes},starters,carry,engine) {
  const {identityProof,identitySources,fieldwork,negotiation}=world;
  const gates=new Map(interactions?.topics?.map(g=>[g.id,g]));
  const sources=new Map(world.facts.map(f=>[f.id,f.source]));
  const places=new Map(nodes.map(n=>[n.id,n]));
  const site=world.returnSites[0].at;
  const {witness,maskingItems}=flagSupply(engine,world,interactions,carry);
  function possible(available,offer) {
    const items=new Set(available),facts=new Set(),actions=new Set(),visited=new Set([start]);
    const all=ids=>!ids||ids.every(id=>facts.has(id));
    const any=ids=>!ids||ids.some(id=>facts.has(id));
    let verified=false;
    const holds=g=>!g||((!g.verified||verified)&&all(g.facts)&&any(g.anyFacts)&&
      (g.items??[]).every(id=>items.has(id)));
    const learn=ids=>{for(const id of ids) if(!offer.excludes?.includes(id)) facts.add(id)};
    const size=()=>items.size+facts.size+actions.size+visited.size+Number(verified);
    let before;
    do {
      before=size();
      for(const edge of world.links) {
        const to=places.get(edge.to);
        if(visited.has(edge.from)&&(!edge.requiresVisit||visited.has(edge.requiresVisit))&&
           any(edge.requiresAny)&&all(to.requires)&&any(to.requiresAny)) visited.add(edge.to);
      }
      for(const pickup of fieldwork.pickups??[])
        if(visited.has(pickup.at)&&all(pickup.requires)) items.add(pickup.item);
      for(const {at,reading} of world.entities)
        if(reading&&visited.has(at)&&items.has(reading.instanceId)&&all(reading.requires)) learn(reading.records);
      for(const t of fieldwork.topics) {
        const g=gates.get(t.id);
        if(!visited.has(t.at)||t.requiresIdentity&&!verified||!all(t.visibleWith)||!all(t.requires)||
           !holds(g?.visibleWhen)||!holds(g?.requires)||t.records.some(id=>offer.excludes?.includes(id))) continue;
        learn(t.records);
        actions.add([t.kind,t.target,t.id].join(':'));
      }
      for(const r of world.refusals??[])
        if((!r.afterIdentity||verified)&&all(r.requires)) learn([r.claim]);
      if(visited.has(site)&&all(negotiation.identity?.visibleWith)&&
         new Set(identityProof.filter(id=>facts.has(id)).map(id=>sources.get(id))).size>=identitySources) {
        verified=true;
        if(negotiation.opening!==undefined) learn([negotiation.opening]);
        for(const check of negotiation.materialChecks??[])
          if(all(check.materials)&&all(check.requires)) learn([check.resultFact]);
        if(all(offer.requires)&&all(offer.visibleWith)&&
           (offer.requiredActions??[]).every(r=>actions.has(r.actionId))) return true;
      }
    } while(before!==size());
    return false;
  }
  const cache=new Map();
  function enough(missing) {
    const key=JSON.stringify(missing);
    if(!cache.has(key)) {
      // External instances are tested for presence only. A consumable
      // reading always uses a local starter with its actual charge count.
      const inventory={...starters};
      for(const id of carry) if(!missing.includes(id)) inventory[id]=null;
      cache.set(key,witness?witness(inventory):negotiation.offers.some(o=>possible(Object.keys(inventory),o)));
    }
    return cache.get(key);
  }
  function missingSupply(issued) {
    const missing=carry.filter(id=>!Object.hasOwn(issued,id));
    if(!missing.length&&!maskingItems.size) return;
    const result=enough(missing);
    if(result) return;
    // Neither an incomplete proof nor a blocked full kit identifies a fix.
    if(result===undefined||!enough([])) return {missing,review:true};
    const optional=[];
    for(const id of missing) {
      const reduced=enough([...optional,id]);
      if(reduced===undefined) return {missing,review:true};
      if(reduced) optional.push(id);
    }
    return {missing:missing.filter(id=>!optional.includes(id))};
  }
  return {missingSupply,maskingItems};
}

export function checkStoryCapacity(itinerary,engines,events,{requireCapacityProof=false}={}) {
  const {challenge,replacements,regular,chaosChances}=itinerary;
  const rules=challenge?[]:replacements;
  const lastStory=depends=>rules.reduce((n,r)=>r.stage>n&&r.pool.some(depends)?r.stage:n,0);
  const last=lastStory(row=>engines.get(row.caseRef).protectedCarry.length);
  if(last>1) checkPrefixes(itinerary,engines,events,{last,strict:requireCapacityProof});
  // Only strict registration checks issuance. Keep the packing threshold,
  // its diagnostics and the isolated runtime independent of this pass.
  if(requireCapacityProof) {
    // Extra items can disable a fallback only through an ordered condition.
    // With one such item, test both kits once before expanding any prefixes.
    const opening=rules.some(r=>r.stage===1&&!r.flags.length);
    const needsPrior=row=>engines.get(row.caseRef).missingSupply({});
    const supplied=new Set([...engines.values()].flatMap(e=>Object.keys(e.starters)));
    function laterRisk(row) {
      const target=engines.get(row.caseRef);
      const ids=[...target.maskingItems].filter(id=>supplied.has(id));
      return ids.length>1||ids.length===1&&target.missingSupply({[ids[0]]:null});
    }
    const ordinaryEnd=regular.some(needsPrior)?(opening?chaosChances.length:1):
      regular.some(laterRisk)?chaosChances.length:0;
    const end=Math.max(lastStory(row=>needsPrior(row)||laterRisk(row)),ordinaryEnd);
    if(end) checkPrefixes(itinerary,engines,events,{last:end,strict:true,supply:true});
  }
}

// Check declared prefixes only. No seed, reservation or player choice is
// consumed here. Different branches must never pool their issued instances.
function checkPrefixes(itinerary,engines,events,{last,strict,supply=false}) {
  const {regular,chaos,chaosChances,avoidConsecutiveChaos}=itinerary;
  const replacements=itinerary.challenge?[]:itinerary.replacements;
  const relevant=new Set(replacements.filter(r=>r.stage<=last).flatMap(r=>r.flags));
  const visited=new Set(),outcomes=new Map();
  let firstReview;
  function visit(stage,completed,known,unknown,issued,afterChaos,uncertain) {
    if(uncertain&&firstReview) return;
    // With static kits, the completed set also determines all prior supplies.
    const key=JSON.stringify([stage,[...completed].sort(),[...known].sort(),[...unknown].sort(),afterChaos,uncertain]);
    if(visited.has(key)) return;
    visited.add(key);
    // A possible match leaves both its pool and the remaining choices
    // uncertain. A definite match masks all lower rows, even on such a path.
    const missed=[];
    for(const candidate of replacements) {
      if(candidate.stage!==stage||candidate.flags.some(f=>!known.has(f)&&!unknown.has(f))) continue;
      const unresolved=candidate.flags.filter(f=>unknown.has(f));
      // Even an uncertain higher rule shadows any lower rule requiring
      // all of the same unresolved flags in this slot.
      if(supply&&missed.some(group=>group.every(f=>unresolved.includes(f)))) continue;
      if(!unresolved.length) return follow(candidate);
      if(!strict||firstReview) return;
      uncertain=true;
      follow(candidate);
      // On a miss with just one unresolved conjunct, it must be false
      // until a later completion can emit it again.
      if(unresolved.length===1) {
        unknown=new Set(unknown);
        unknown.delete(unresolved[0]);
      } else if(supply) missed.push(unresolved);
    }
    // Across all pre-draws every unplayed ordinary script may be reserved.
    // Swaps can only substitute another member of that same set.
    if(stage<last||supply) follow(null);

    function follow(rule) {
      const canRoll=!supply&&chaosChances[stage-1]&&!(afterChaos&&avoidConsecutiveChaos);
      const pool=rule?.pool??(canRoll?[...regular,...chaos]:regular);
      for(const row of pool) {
        const ref=row.caseRef,isChaos=chaos.includes(row);
        if(!isChaos&&completed.has(ref)) continue;
        const target=engines.get(ref);
        if(!target.fitsMinimum(issued)) {
          if(supply) continue;
          if(rule&&!uncertain) throw new TypeError('现场调度配置不兼容，必要支给无法装入手提箱。');
          if(rule) firstReview??={stage,caseRef:ref,completed:[...completed].sort()};
          continue; // An impossible arrival cannot supply a later slot.
        }
        if(supply) {
          const issue=target.missingSupply(issued);
          if(issue) {
            const {missing,review}=issue;
            const cause={stage,caseRef:ref,completed:[...completed].sort(),missing};
            if(!uncertain&&!review) throw new TypeError('现场必要物品未配发：'+missing.join('、'),{cause});
            firstReview??=cause;
            continue;
          }
        }
        if(stage===last) continue;
        const next=new Set(completed).add(ref),items={...issued,...target.starters};
        if(!outcomes.has(ref)) {
          const local=events.get(ref).filter(e=>relevant.has(e.flag));
          outcomes.set(ref,target.completionFlags(local,replacements));
        }
        for(const emitted of outcomes.get(ref)) {
          // Even on a speculative match, its own flags hold on this branch.
          const truth=new Set([...known,...(rule?.flags??[]),...emitted.known]);
          const pending=new Set([...unknown,...emitted.unknown].filter(f=>!truth.has(f)));
          visit(stage+1,next,truth,pending,items,isChaos,uncertain);
        }
      }
    }
  }
  visit(1,new Set(),new Set(),new Set(),{},false,false);
  // A complete witness proves that outcome only. Never clear an unresolved
  // risk on another branch, or hide a later proven conflict behind a review.
  if(firstReview) throw new TypeError(supply?'现场必要物品供给尚未证实，入池前须复核。':
    '现场调度容量安全性尚未证实，入池前须复核。',{cause:firstReview});
}

export function prepareFieldCase(pack,binding,inventory,roomCarry=false) {
  if(!pack.world||Object.hasOwn(pack,'actions')||binding?.contract!=='system-exploration'||
     binding.caseId!==pack.id||binding.configId!==pack.configId||binding.packVersion!==pack.version)
    throw new TypeError('整轮现场绑定不符。');
  // In the published room the bag stays with the parent. Only static
  // consent fields without any local item protocol can use this bridge.
  if(roomCarry&&(inventory||binding.readerVersion!==fieldConsentReaderVersion||
     !sameJSON(pack.world.inventory,[])||!sameJSON(pack.world.fieldwork,{topics:[]})||
     !sameJSON(pack.world.negotiation?.offers,[])||!sameJSON(pack.world.facts,[])))
    throw new TypeError('房间仅支持无物品的静态现场案包。');
  const engine=createSystemExploration(pack,{fixedBinding:binding,inventory,roomCarry});
  const optionalGear=pack.world.fieldwork?.gear?.item;
  const equipment=!!(pack.world.returnChannel||optionalGear);
  function v03View(field,held) {
    const view=engine.v03View(field);
    if(roomCarry) return {...view,box:{...view.box,items:held}};
    if(equipment&&!inventory.matches(held,field.inventory)) return {...view,actions:[],hotspots:[],box:{...view.box,items:[]}};
    return inventory?inventory.view(held,view):view;
  }
  function v03Dispatch(field,command,options) {
    if(equipment&&!inventory.matches(options?.held,field.inventory)) return {ok:false,reason:{code:'unavailable',text:'现场记录无效。'}};
    if(!inventory||command.type!=='pickup') return engine.v03Dispatch(field,command,options);
    const reject=()=>({ok:false,reason:{code:'invalidPlacement',text:'请重新选择可用的携带方案。'}});
    const action=v03View(field,options.held).actions.find(a=>a.id===command.actionId);
    if(!action?.pickupPreview?.fits||!action.enabled||command.revision!==field.revision) return reject();
    const layout=command.args?.placements??action.pickupPreview.placements;
    const expected={...action.args};
    if(command.args?.placements!==undefined) expected.placements=layout;
    if(!sameJSON(command.args,expected)||!sameJSON(layout,action.pickupPreview.placements)&&
      (!action.item.rotatable||!validPlacements([...options.held,action.item],layout)||
       layout.some(p=>Object.keys(p).some(k=>!['instanceId','x','y','rotation'].includes(k))))) return reject();
    const result=engine.v03Dispatch(field,{...command,args:action.args},options);
    // An exhausted turn was committed but the pickup itself was not.
    return result.ok&&Object.hasOwn(result.state.inventory,action.item.instanceId)?{...result,layout}:result;
  }
  // Interactions may depend on a carried instance even when it isn't
  // issued here. Include hidden guards and conditional outcomes as well.
  const required=new Set();
  const {topics=[],actions=[]}=pack.interactions??{};
  for(const rule of [...topics,...actions,...(pack.world.negotiation?.publicOffers??[])]) {
    for(const guard of [rule.visibleWhen,rule.requires,rule.condition,...(rule.outcomes??[]).map(o=>o.when)])
      for(const id of guard?.items??[]) required.add(id);
  }
  function enter(seed,bag,health,stored=[]) {
    if(roomCarry) return validPlacements(bag,bag)?engine.createV03Run(seed,health):null;
    if(health!==null||(!inventory&&(bag.length||stored.length))||!validPlacements(bag,bag)) return null;
    if(equipment&&(!inventory.matches(bag,Object.fromEntries(bag.map(i=>[i.instanceId,i.usesLeft])))||
       stored.some(i=>i.instanceId===optionalGear))) return null;
    const state=engine.createV03Run(seed);
    // A stored starter must be retrieved explicitly, never issued afresh.
    if(stored.some(i=>Object.hasOwn(state.inventory,i.instanceId)||required.has(i.instanceId))) return null;
    for(const item of bag) state.inventory[item.instanceId]=item.usesLeft;
    return inventory&&!inventory.bag(state,bag)?null:state;
  }
  // Starter kits are static here. Reject impossible first arrivals before
  // the player can trigger a draw. Unacquired world items cost no slots.
  const starters=inventory&&enter(0,inventory.initial(),null)?.inventory;
  if(inventory&&!starters) throw new TypeError('现场初始支给无法装入手提箱。');
  const protectedCarry=inventory?[...required].filter(id=>!Object.hasOwn(starters,id)):[];
  return {
    ...engine,v03View,v03Dispatch,enter,starters,protectedCarry,optionalGear,
    ...(protectedCarry.length?supplyCheck(pack,starters,protectedCarry,engine):{missingSupply:()=>undefined,maskingItems:[]}),
    completionFlags:(events,rules)=>completionFlags(pack,engine,events,rules),
    fitsMinimum(issued) {
      const extra=protectedCarry.filter(id=>Object.hasOwn(issued,id));
      if(!extra.length) return true;
      const carried=Object.fromEntries(extra.map(id=>[id,issued[id]]));
      return !!inventory.bag({inventory:{...starters,...carried}});
    },
    fits:(seed,bag,stored)=>!!enter(seed,bag,null,stored),
    carry:(field,previous,layout)=>roomCarry?
      {bag:previous.bag,health:field.control.encounter.starts?field.control.encounter.health:previous.health}:
      {bag:inventory?inventory.bag(field,previous.bag,layout):[],health:null},
    report({report,elapsed}) {
      const {score,endingLabel,outcome,handoverSteps,notes}=report;
      if(!Number.isFinite(score)) throw new TypeError('现场结案缺少评分。');
      return {breakdown:{total:score,solution:endingLabel,elapsed},outcome,
        ...(pack.world.fieldControl?{returnAuthorization:{...report.returnAuthorization}}:{}),
        ...(handoverSteps?{handoverSteps}:{}),...(notes?{notes}:{})};
    },
  };
}
