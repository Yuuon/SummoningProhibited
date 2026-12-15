import {createSystemExploration} from './system-exploration.mjs';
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

// A completed voluntary return always has an identity check and ONE
// accepted offer. Only the consent record can be added after its exclusions.
// Use the field engine for unresolved flags. An unproved branch
// cannot justify rejecting a registration. Departure still checks the actual bag.
function completionFlags(world,engine,events,rules) {
  const {negotiation,identityProof,identitySources}=world;
  const {identity,opening}=negotiation;
  const emits=facts=>new Set(events.filter(e=>(e.evidence??[]).every(id=>facts.has(id))).map(e=>e.flag));
  const fixed=emits(new Set());
  if(events.every(e=>fixed.has(e.flag))) return [fixed];
  const records=new Map(world.facts.map(f=>[f.id,f]));
  const subject=world.entities.find(e=>e.summoned);
  const alternatives=[];
  for(const offer of negotiation.offers) {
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
  // Intersect flags, not facts: distinct offers may emit the same flag
  // through different evidence conjunctions. Most cases end here.
  if(alternatives.length&&alternatives.every(a=>events.every(e=>a.flags.has(e.flag))))
    return [alternatives[0].flags];

  // Suggest direct moves and topic dependencies only. The isolated field
  // decides which actions can run and what evidence survives a full return.
  function witness(offer,proof,wanted) {
    let state=engine.createV03Run(0),view=engine.v03View(state);
    const action=id=>view.actions.find(a=>a.id===id);
    function step(actionId) {
      const a=action(actionId);
      if(!a?.enabled) return false;
      const result=engine.v03Dispatch(state,{actionId,type:a.type,args:a.args,revision:state.revision});
      if(!result.ok||result.state.phase==='failed') return false;
      ({state,view}=result);
      return true;
    }
    function reach(to) {
      if(state.position===to) return true;
      const link=world.links.find(l=>l.from===state.position&&l.to===to&&action('move:'+l.id)?.enabled);
      return link&&step('move:'+link.id);
    }
    const pending=new Set();
    function learn(id) {
      if(state.evidence.includes(id)) return true;
      if(pending.has(id)) return false;
      pending.add(id);
      const topic=world.fieldwork.topics.find(t=>t.records.includes(id));
      return topic&&(topic.visibleWith??[]).every(learn)&&(topic.requires??[]).every(learn)&&
        reach(topic.at)&&step([topic.kind,topic.target,topic.id].join(':'));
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
  for(const {offer,required,proofs} of alternatives) {
    const ids=[...proofs];
    function check(extra,available) {
      const sources=new Map();
      for(const id of [...extra,...required,...available]) {
        const source=records.get(id).source;
        if(proofs.has(id)&&!sources.has(source)) sources.set(source,id);
        if(sources.size===identitySources) break;
      }
      if(sources.size<identitySources) return;
      const wanted=[...required,...extra.filter(id=>id!==offer.consent)];
      const facts=witness(offer,[...sources.values()],wanted);
      if(facts) {
        const flags=emits(facts);
        outcomes.set(JSON.stringify([...flags].sort()),flags);
      }
    }
    for(const goal of goals) check(goal,ids);
    // A fallback may need a different subset of independent sources.
    if(ids.length>identitySources) for(const id of ids) check([],ids.filter(other=>other!==id));
  }
  return [...outcomes.values()];
}

// Check declared prefixes only. No seed, reservation or player choice is
// consumed here. Different branches must never pool their issued instances.
export function checkStoryCapacity(itinerary,engines,events) {
  const {challenge,replacements,regular,chaos,chaosChances,avoidConsecutiveChaos}=itinerary;
  if(challenge) return;
  let last=1;
  for(const {stage,pool} of replacements)
    if(stage>last&&pool.some(row=>engines.get(row.caseRef).protectedCarry.length)) last=stage;
  if(last===1) return;
  const relevant=new Set(replacements.filter(r=>r.stage<=last).flatMap(r=>r.flags));
  const visited=new Set(),outcomes=new Map();
  function visit(stage,completed,flags,issued,afterChaos) {
    // With static kits, the completed set also determines all prior supplies.
    const key=JSON.stringify([stage,[...completed].sort(),[...flags].sort(),afterChaos]);
    if(visited.has(key)) return;
    visited.add(key);
    const rule=replacements.find(r=>r.stage===stage&&r.flags.every(f=>flags.has(f)));
    if(!rule&&stage===last) return;
    const canRoll=chaosChances[stage-1]&&!(afterChaos&&avoidConsecutiveChaos);
    const pool=rule?.pool??(canRoll?[...regular,...chaos]:regular);
    for(const row of pool) {
      const ref=row.caseRef,isChaos=chaos.includes(row);
      if(!isChaos&&completed.has(ref)) continue;
      const target=engines.get(ref);
      if(!target.fitsMinimum(issued)) {
        if(rule) throw new TypeError('现场调度配置不兼容，必要支给无法装入手提箱。');
        continue; // An impossible ordinary arrival cannot supply a later slot.
      }
      if(stage===last) continue;
      const next=new Set(completed).add(ref),items={...issued,...target.starters};
      if(!outcomes.has(ref)) {
        const local=events.get(ref).filter(e=>relevant.has(e.flag));
        outcomes.set(ref,target.completionFlags(local,replacements));
      }
      for(const emitted of outcomes.get(ref))
        visit(stage+1,next,new Set([...flags,...emitted]),items,isChaos);
    }
  }
  visit(1,new Set(),new Set(),{},false);
}

export function prepareFieldCase(pack,binding,inventory) {
  if(!pack.world||Object.hasOwn(pack,'actions')||binding?.contract!=='system-exploration'||
     binding.caseId!==pack.id||binding.configId!==pack.configId||binding.packVersion!==pack.version)
    throw new TypeError('整轮现场绑定不符。');
  const engine=createSystemExploration(pack,{fixedBinding:binding,inventory});
  function v03View(field,held) {
    const view=engine.v03View(field);
    return inventory?inventory.view(held,view):view;
  }
  function v03Dispatch(field,command,options) {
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
  for(const rule of [...topics,...actions]) {
    for(const guard of [rule.visibleWhen,rule.requires,...(rule.outcomes??[]).map(o=>o.when)])
      for(const id of guard?.items??[]) required.add(id);
  }
  function enter(seed,bag,health,stored=[]) {
    if(health!==null||(!inventory&&(bag.length||stored.length))||!validPlacements(bag,bag)) return null;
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
    ...engine,v03View,v03Dispatch,enter,starters,protectedCarry,
    completionFlags:(events,rules)=>completionFlags(pack.world,engine,events,rules),
    fitsMinimum(issued) {
      const extra=protectedCarry.filter(id=>Object.hasOwn(issued,id));
      if(!extra.length) return true;
      const carried=Object.fromEntries(extra.map(id=>[id,issued[id]]));
      return !!inventory.bag({inventory:{...starters,...carried}});
    },
    fits:(seed,bag,stored)=>!!enter(seed,bag,null,stored),
    carry:(field,previous,layout)=>({bag:inventory?inventory.bag(field,previous.bag,layout):[],health:null}),
    report({report,elapsed}) {
      const {score,endingLabel,outcome,handoverSteps,notes}=report;
      if(!Number.isFinite(score)) throw new TypeError('现场结案缺少评分。');
      return {breakdown:{total:score,solution:endingLabel,elapsed},outcome,
        ...(handoverSteps?{handoverSteps}:{}),...(notes?{notes}:{})};
    },
  };
}
