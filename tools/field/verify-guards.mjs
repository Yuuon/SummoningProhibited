import assert from 'node:assert/strict';
import {samples} from './capacity-guards.mjs';
import {paths} from './paths.mjs';
import {bind} from './build.mjs';
import {json} from './producer.mjs';
import {afterDraws,pass} from './swap-sample.mjs';

// Real five-stage follow-up (outside capacity): check each fresh opener
// against a next case whose only identity action needs a never-issued item.
// The optional outcome in this fixture deliberately leaves that action free.
const make=await samples(...process.argv.slice(2));
const incompatible={name:'TypeError',message:'现场调度配置不兼容，必要支给无法装入手提箱。'};
const light='local-check-2',heavy='local-check-3';
function play({engine,config,routes},seed,destination,path) {
  const view=s=>engine.v03View(s);
  function send(s,actionId) {
    const before=JSON.stringify(s);
    const action=view(s).actions?.find(a=>a.id===actionId);
    if(action) assert(action.enabled,actionId);
    const command={actionId,type:action?.type??'run',args:action?.args??{},revision:s.revision};
    const result=engine.v03Dispatch(s,command);
    assert(result.ok,JSON.stringify([command,result.reason]));
    assert.equal(JSON.stringify(s),before);
    return result.state;
  }
  function finish(s,route=routes.get(s.field.caseId)) {
    for(const id of route) s=send(s,id);
    assert.equal(s.field.phase,'complete');
    const raw=JSON.stringify(s);
    assert.equal(JSON.stringify(engine.loadV03Save(raw)),raw);
    return s;
  }
  let start;
  try {
    crypto.getRandomValues=a=>a.fill(seed);
    start=send(engine.createV03Run(),'launch');
  } finally {delete crypto.getRandomValues}
  const closed=finish(start,path);
  assert.equal(closed.phase,'between');
  const before=JSON.stringify(closed),projection=view(closed);
  const choice=projection.run.swap.choices.find(c=>!c.reason);
  const blocked=engine.v03Dispatch(closed,{type:'run',actionId:'swap',revision:closed.revision,
    args:{id:pass.id,category:choice.category}});
  assert.equal(blocked.reason.code,'storyRequired');
  assert.equal(JSON.stringify(blocked.state),before);
  for(const s of [closed,send(closed,'resupply')]) {
    const next=send(s,'advance');
    assert.equal(next.plan.cursor,afterDraws(closed,2));
    assert.equal(next.field.caseId,destination);
    assert.equal(config.cases[destination].category,'story');
    const held=next.bag.map(i=>i.instanceId);
    assert.equal(held.includes('starter'),destination===heavy);
    assert(!held.includes('prior')||!held.includes('starter'));
    assert.equal(finish(next).phase,'settlement');
  }
  assert.equal(JSON.stringify(closed),before);
  return {closed,projection};
}

const sample=await make(),openers=new Set();
const alternate=paths['royal-mandate.r10'][1].split(' ');
for(const seed of [0,1,4,7]) {
  const {closed}=play(sample,seed,seed===7?light:heavy);
  openers.add(closed.field.caseId);
  assert.equal(closed.bag.some(i=>i.instanceId==='prior'),seed===7);
  assert.deepEqual(closed.flags,seed===7?['light']:[]);
}
assert.equal(openers.size,4);
assert.equal(play(sample,7,light,alternate).closed.field.report.endingId,'accept');
let failed;
await assert.rejects(make({conflict:true,onData:data=>{failed=data}}),incompatible);
assert.equal(JSON.parse(failed.get('/run-config.json')).itinerary.replacements.length,2);
assert(JSON.parse(failed.get('/cases/catalog.json')).some(row=>row.id===heavy));
console.log('Four new starts, both offers, direct/resupply, cold settlement, atomic swap refusal and real conflict Map passed');

const event=(...evidence)=>({flag:'light',evidence});
function variant(events,{reverse=false,edit,flags=['light']}={}) {
  return make({mutate(rows,files) {
    const first=rows[0],rules=first.round.routing.replacements;
    first.round.events=events;
    rules[0].flags=flags;
    if(reverse) [rules[0].pool,rules[1].pool]=[rules[1].pool,rules[0].pool];
    if(edit) {
      const pack=JSON.parse(files.get('/'+first.binding.path));
      edit(pack);
      first.binding=bind(pack,{parent:first.binding.bundleSha256});
      files.set('/'+first.binding.path,Buffer.from(json(pack)));
    }
  }});
}
const both=await variant([event('truth','safe'),event('fake','safe')]);
for(const path of [undefined,alternate]) {
  const a=play(both,7,light,path),b=play(sample,7,light,path);
  assert.deepEqual(a.projection,b.projection);
}
for(const proof of ['truth','fake']) {
  await assert.rejects(variant([event(proof)]),incompatible);
  await assert.rejects(variant([event(proof)],{reverse:true}),incompatible);
}
const split=await variant([event('truth','fake'),event('refusal0')],{reverse:true});
assert.deepEqual(play(split,7,light).projection,play(sample,7,light).projection);
const joint=[event('id-a'),{flag:'other',evidence:['safe','id-b']}];
await variant(joint,{flags:['light','other']});
await assert.rejects(variant(joint,{flags:['light','other'],reverse:true}),incompatible);
console.log('Per-offer action records, AND, same-flag OR, mutually hidden facts, excluded claims and private projection passed');

// Add a second record from the same source as id-a. Either can substitute
// for the other, but both together still cannot replace id-b.
function extraTopic(pack,{hidden=false,proof=true}={}) {
  const {world,story}=pack,id='extra';
  const fact={...world.facts.find(f=>f.id==='id-a'),id};
  if(proof) world.identityProof.push(id);
  else delete fact.identifies;
  world.facts.push(fact);
  const cards=story.investigation.investigationCards;
  cards[id]=cards['id-a'];
  world.fieldwork.topics.push({...world.fieldwork.topics.find(t=>t.id==='id-a'),id,records:[id]});
  if(hidden) {
    pack.interactions.flags.push('locked');
    pack.interactions.topics.push({id,visibleWhen:{flags:['locked']}});
  }
}
const alternative=await variant([event('id-a','id-b'),event('extra','id-b')],{edit:extraTopic});
const replaced=alternative.routes.get(alternative.rows[0].id).map(id=>id.replace(':id-a',':extra'));
const proof=play(alternative,7,light,replaced).closed.field.evidence;
assert(proof.includes('extra')&&!proof.includes('id-a'));
await variant([event('id-b')],{edit:extraTopic});
await assert.rejects(variant([event('id-a','id-b')],{edit:extraTopic}),incompatible);
// With three independent sources the last two alone can miss id-a.
function thirdSource(pack) {
  extraTopic(pack);
  const {facts,fieldwork}=pack.world;
  facts.at(-1).source=fieldwork.topics.at(-1).target=facts.find(f=>f.id==='truth').source;
}
await assert.rejects(variant([event('id-a')],{edit:thirdSource}),incompatible);
const optional=pack=>extraTopic(pack,{proof:false});
for(const reverse of [false,true])
  await assert.rejects(variant([event('extra')],{edit:optional,reverse}),incompatible);
const hidden=await variant([event('extra')],{edit:p=>extraTopic(p,{hidden:true,proof:false}),reverse:true});
assert(!play(hidden,7,light).closed.field.evidence.includes('extra'));
console.log('Independent sources, alternative records, collectible optional evidence and a locked topic passed');

// A visible topic can still be blocked or exhaust the run on dispatch.
function gated(pack) {
  optional(pack);
  pack.interactions.topics.push({id:'extra',visibleWhen:{verified:true},requires:{facts:['safe']}});
}
await assert.rejects(variant([event('extra')],{edit:gated,reverse:true}),incompatible);
for(const block of [
  p=>{p.interactions.topics.at(-1).requires.excludes=['id-b']},
  p=>{p.world.fieldwork.topics.at(-1).cost=p.timeLimit-1},
]) {
  const data=await variant([event('extra')],{edit(p){gated(p);block(p)},reverse:true});
  assert(!play(data,7,light).closed.field.evidence.includes('extra'));
}
console.log('Verified topic with a fact prerequisite, blocked reading and time exhaustion passed');

// Visibility is checked before agreement. Consent itself can add a record
// which was excluded until then. None of these records are identity proof.
for(const stage of ['identity','visibleWith','opening','consent']) {
  function edit(pack) {
    optional(pack);
    const {negotiation}=pack.world;
    if(stage==='identity') negotiation.identity.visibleWith=['extra'];
    else if(stage==='opening') negotiation.opening='extra';
    else for(const offer of negotiation.offers) {
      if(stage==='visibleWith') offer.visibleWith=['extra'];
      else {offer.consent='extra';offer.excludes.push('extra')}
    }
  }
  const data=await variant([event('extra')],{edit});
  const route=data.routes.get(data.rows[0].id).slice();
  if(stage==='identity'||stage==='visibleWith') route.splice(3,0,'read:point-site1-2:extra');
  assert(play(data,7,light,route).closed.field.evidence.includes('extra'));
  await assert.rejects(variant([event('extra')],{edit,reverse:true}),incompatible);
}
console.log('Identity visibility, offer visibility, opening and consent after exclusion passed');
