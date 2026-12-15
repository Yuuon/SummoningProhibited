import assert from 'node:assert/strict';
import {bind,build,register,registerForAdmission,registerIsolatedPreview} from './build.mjs';
import {json} from './producer.mjs';
import {samples,pass} from './swap-sample.mjs';
import {campaignDefinition} from '../../dist/v04-campaign-data.mjs';

const make=await samples(...process.argv.slice(2));
const base=await make({stages:2,story:'ready'});
const [first,issuer,other,single,pair]=base.rows.map(row=>row.id);
const stone=base.packs.get(issuer).world.inventory.find(i=>i.id==='stone');
const gate=(id='sample-0')=>({id,requires:{items:[stone.id]}});

// Only the two single-site fixtures are changed. Use a fresh, unpublished
// Map for every check so a rejected build cannot inherit a catalog.
function sample() {
  const rows=structuredClone(base.rows);
  const data=new Map(rows.map(r=>['/'+r.binding.path,base.data.get('/'+r.binding.path)]));
  const row=id=>rows.find(r=>r.id===id);
  const routing=rows[0].round.routing;
  const rule=(stage,id,flags=[])=>({stage,flags,pool:[{caseRef:id,weight:1}]});
  function edit(id,change) {
    const r=row(id),path='/'+r.binding.path,pack=JSON.parse(data.get(path));
    change(pack);
    r.binding=bind(pack,{parent:r.binding.bundleSha256});
    data.set(path,Buffer.from(json(pack)));
  }
  for(const r of rows) r.round.events=[];
  row(issuer).round.events=[{flag:'issued'}];
  row(single).round.category='story';
  row(pair).round.category='abnormal';
  routing.replacements=[rule(2,single)];
  edit(single,p=>{p.interactions={flags:[],actions:[],topics:[gate()]}});
  return {rows,data,row,edit,rule,routing};
}

function play({engine},seed) {
  const view=s=>engine.v03View(s);
  function send(s,actionId,args={}) {
    const a=view(s).actions?.find(a=>a.id===actionId);
    if(a) assert(a.enabled,actionId);
    const result=engine.v03Dispatch(s,{actionId,type:a?.type??'run',args:a?.args??args,revision:s.revision});
    assert(result.ok,JSON.stringify([actionId,result.reason]));
    return result.state;
  }
  function finish(s,route=base.routes.get(s.field.caseId)) {
    for(const action of route) s=send(s,action);
    assert.equal(s.field.phase,'complete');
    assert.deepEqual(engine.loadV03Save(JSON.stringify(s)),s);
    return s;
  }
  let start;
  try {
    crypto.getRandomValues=a=>a.fill(seed);
    start=send(engine.createV03Run(),'launch');
  } finally {delete crypto.getRandomValues}
  return {start,send,finish};
}
function blocked({engine},s) {
  assert.equal(s.field.caseId,single);
  assert(!Object.hasOwn(s.field.inventory,stone.id));
  const actions=engine.v03View(s).actions;
  for(const id of ['read:sample-0:sample-0','verify:subject']) {
    const a=actions.find(a=>a.id===id);
    assert.equal(a.enabled,false);
    const result=engine.v03Dispatch(s,{actionId:id,type:a.type,args:a.args,revision:s.revision});
    assert(!result.ok);
    assert.deepEqual(result.state,s);
  }
  assert(!s.field.verified);
  assert.deepEqual(s.field.evidence,[]);
}

const bad=sample();
const preview=await registerIsolatedPreview(bad.rows,bad.data);
const d=play(preview,7);
assert.equal(d.start.field.caseId,first);
const closed=d.finish(d.start);
for(const s of [closed,d.send(closed,'resupply')]) blocked(preview,d.send(s,'advance'));
console.log('Fresh opener without stone: direct and resupply both reach a blocked sole reading and identity check.');

async function reject({rows,data},stage,caseRef,completed,review=false,item=stone.id) {
  const before=new Map(data);
  for(const call of [
    ()=>build({rows,data,requireCapacityProof:false}),()=>register(rows,data,{requireCapacityProof:false}),
    ()=>registerForAdmission(rows,data),
  ]) {
    await assert.rejects(call(),error=>{
      assert(error instanceof TypeError);
      assert.match(error.message,review?/供给.*复核/:/未配发/);
      assert.equal(error.cause.stage,stage);
      assert.equal(error.cause.caseRef,caseRef);
      assert.deepEqual(error.cause.missing,[].concat(item));
      assert.deepEqual(error.cause.completed,completed);
      return true;
    });
    assert.deepEqual(data,before);
  }
}
await reject(bad,2,single,[first]);
const unmarked=bad.rows.map(({localPreview,roundOnly,...row})=>row);
await reject({rows:unmarked,data:bad.data},2,single,[first]);
await assert.rejects(registerIsolatedPreview(unmarked,bad.data),/隔离预览/);

// Exactly one change: require the issuer's completion flag. Same pack bytes,
// same actions. Both departure modes now end with two completed cases.
const safe=sample();
safe.routing.replacements[0].flags=['issued'];
assert.deepEqual(safe.data,bad.data);
const accepted=await build(safe);
const ok=play(accepted,0);
assert.equal(ok.start.field.caseId,issuer);
const withStone=ok.finish(ok.start);
for(const s of [withStone,ok.send(withStone,'resupply')]) {
  const arrived=ok.send(s,'advance');
  assert.equal(arrived.field.caseId,single);
  assert(Object.hasOwn(arrived.field.inventory,stone.id));
  assert.equal(ok.finish(arrived).phase,'settlement');
}
console.log('Strict build/register/admission refused atomically. One rule change passed both departures and cold replay.');

function ordinary(input) {
  input.row(single).round.category='abnormal';
  input.row(pair).round.category='standard';
  input.routing.replacements=[];
}
const open=sample();
ordinary(open);
await reject(open,1,single,[]);
for(const r of open.rows) {
  delete r.round.routing;
  delete r.round.events;
}
await reject(open,1,single,[]);

// Force an empty opening. An ordinary script can now be either reserved
// for stage two or free for a real swap into the same slot.
const later=sample();
ordinary(later);
later.row(pair).round.category='story';
later.row(other).round.category='standard';
later.routing.replacements=[later.rule(1,pair)];
await reject(later,2,single,[pair]);
const regular=await registerIsolatedPreview(later.rows,later.data);
const modes=new Set();
for(const seed of [0,7,1,4]) {
  const driver=play(regular,seed);
  assert.equal(driver.start.field.caseId,pair);
  const s=driver.finish(driver.start);
  const reserved=s.plan.stages[1].caseRef===single;
  modes.add(reserved);
  blocked(regular,reserved?driver.send(s,'advance'):driver.send(s,'swap',{category:'abnormal',id:pass.id}));
}
assert.equal(modes.size,2);
later.edit(pair,p=>p.world.inventory.push(stone));
await build(later);
console.log('Ordinary first draw, reserved and swapped arrivals, and guaranteed opening supply passed.');

const chain=sample();
chain.row(pair).round.category='story';
chain.routing.chaosChances.push(0);
chain.routing.replacements=[chain.rule(2,pair),chain.rule(3,single)];
chain.edit(pair,p=>p.world.inventory.push(stone));
await build(chain);
chain.routing.replacements[0].flags=['issued'];
await reject(chain,3,single,[first,other].sort());

const masked=sample();
masked.row(pair).round.category='story';
masked.routing.replacements.unshift(masked.rule(2,pair));
await build(masked);
masked.routing.replacements.reverse();
await reject(masked,2,single,[first]);
const uncertain=sample();
uncertain.row(first).round.events=[{flag:'maybe',evidence:['truth']}];
uncertain.routing.replacements[0].flags=['maybe'];
// A concrete completion takes priority over the unresolved summary.
await reject(uncertain,2,single,[first]);
uncertain.row(first).round.events[0].evidence=['truth','fake'];
await reject(uncertain,2,single,[first],true);
uncertain.routing.challenge=true;
await build(uncertain);
const shadow=sample();
shadow.row(pair).round.category='story';
shadow.row(first).round.events=['truth','fake'].map(flag=>({flag,evidence:[flag]}));
shadow.routing.replacements=[shadow.rule(2,pair,['truth','fake']),shadow.rule(2,single,['fake','truth'])];
await build(shadow);
shadow.routing.replacements.reverse();
await reject(shadow,2,single,[first],true);
console.log('Priority masking, witnessed and unresolved flags, and challenge routing passed.');

// Local pickup must be obtainable before the gated record. Its declaration
// alone, or a pickup in another case that can be exchanged, cannot suffice.
const {itemId,instanceId,label,maxUses,width,height,rotatable}=campaignDefinition.stages.expedition.items.find(i=>i.story);
function pickup(pack,requires=[]) {
  pack.world.inventory.push({id:instanceId,itemId,label,visual:itemId,medium:'paper',source:'expedition',
    uses:maxUses,width,height,rotatable,story:true});
  pack.world.fieldwork.pickups=[{id:'collect',item:instanceId,at:pack.start,target:'sample-0',cost:1,requires}];
}
for(const location of ['here','cycle','earlier']) {
  const input=sample();
  input.edit(single,p=>{
    p.interactions.topics[0].requires.items=[instanceId];
    if(location!=='earlier') pickup(p,location==='cycle'?['sample-0']:[]);
  });
  if(location==='earlier') {
    input.row(pair).round.category='story';
    input.routing.replacements.unshift(input.rule(1,pair));
    input.edit(pair,p=>pickup(p));
  }
  if(location!=='here') await reject(input,2,single,[location==='earlier'?pair:first],false,instanceId);
  else {
    const driver=play(await build(input),7);
    const next=driver.send(driver.finish(driver.start),'advance');
    assert(!Object.hasOwn(next.field.inventory,instanceId));
    assert.equal(driver.finish(driver.send(next,'pickup:sample-0:'+instanceId)).phase,'settlement');
  }
}
const local=sample();
local.edit(single,p=>p.world.inventory.push(stone));
await build(local);
const multiple=sample();
multiple.edit(pair,p=>p.world.inventory.push(...['second','optional'].map(id=>({...stone,id}))));
multiple.edit(single,p=>{
  p.interactions.topics[0].requires.items.push('second');
  p.interactions.actions.push({id:'optional',verb:'survey',target:'sample-0',at:p.start,
    requires:{items:['optional']},outcomes:[{id:'seen',cost:1}]});
});
await reject(multiple,2,single,[first],false,['stone','second']);
console.log('Same-stage issue and independent pickup passed. Circular and prior world pickup dependencies refused.');

// Two records from the same source cannot count twice. A second record
// from the missing source can substitute, unless an exact action is required.
for(const source of ['sample-0','sample-1']) {
  const input=sample();
  input.row(single).round.category='standard';
  input.row(pair).round.category='story';
  input.routing.replacements=[input.rule(2,pair)];
  input.edit(single,p=>{delete p.interactions});
  input.edit(pair,p=>{
    const {world:w}=p;
    p.interactions={actions:[],flags:[],topics:[gate()]};
    w.facts.push({...w.facts[0],source,id:'extra'});
    w.identityProof.push('extra');
    w.fieldwork.topics.push({...w.fieldwork.topics[0],id:'extra',target:source,records:['extra']});
    w.negotiation.offers[0].requires=[];
  });
  if(source==='sample-1') await reject(input,2,pair,[first]);
  else {
    const driver=play(await build(input),7);
    const next=driver.send(driver.finish(driver.start),'advance');
    const route=base.routes.get(pair).slice();
    route[0]='read:sample-0:extra';
    assert.equal(driver.finish(next,route).phase,'settlement');
    input.edit(pair,p=>{
      const offer=p.world.negotiation.offers[0];
      offer.requires=['sample-0'];
      offer.requiredActions=[{actionId:'read:sample-0:sample-0',target:'sample-0',at:p.start,record:'sample-0'}];
    });
    await reject(input,2,pair,[first]);
  }
}
for(const via of ['visibleWhen','requires','when']) {
  const input=sample();
  input.edit(single,p=>{
    const action={id:'observe',verb:'survey',target:'sample-0',at:p.start,
      outcomes:[{id:'ok',cost:1,set:['ready']}]};
    if(via==='when') {
      action.outcomes[0].when={items:[stone.id]};
      action.outcomes.push({id:'other',cost:1});
    } else action[via]={items:[stone.id]};
    p.interactions={flags:['ready'],actions:[action],topics:[{id:'sample-0',visibleWhen:{flags:['ready']}}]};
  });
  await reject(input,2,single,[first]);
  input.edit(single,p=>{p.interactions.topics=[]});
  await build(input);
}
console.log('Alternative proof, source count, mandatory offer action, indirect flags and optional feedback passed.');

// Two independent topics can produce an offer fact. Only an explicit
// receipt requirement can bind the offer to the item-gated origin.
const shared=sample();
shared.edit(single,p=>{
  const {world:w}=p;
  w.facts.push({id:'note',kind:'fact',source:'sample-0',label:'note',text:'note'});
  for(const id of ['primary','alternate'])
    w.fieldwork.topics.push({...w.fieldwork.topics[0],id,records:['note'],independent:true});
  p.interactions.topics=[gate('primary')];
  w.negotiation.offers[0].requires=['note'];
});
await build(shared);
shared.edit(single,p=>{
  p.world.negotiation.offers[0].requiredActions=[
    {actionId:'read:sample-0:primary',target:'sample-0',at:p.start,record:'note'},
  ];
});
await reject(shared,2,single,[first]);
shared.edit(single,p=>p.world.negotiation.offers.push({id:'another',requires:['note']}));
await build(shared);
console.log('Independent fact origins, specific action receipt and alternative offer passed.');
