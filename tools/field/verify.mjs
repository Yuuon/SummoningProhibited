import assert from 'node:assert/strict';
import {build} from './build.mjs';
import {paths,early} from './paths.mjs';
import {createSystemExploration} from '../../dist/system-exploration.mjs';
import {createFixedPackLoader} from '../../dist/fixed-pack.mjs';
import {fieldRoundConfig} from '../../dist/run-field-case.mjs';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {digest,sha256} from './producer.mjs';
import {compileTopicInteractions} from './topic-interactions.mjs';

const {rows,packs,config,data}=await build(process.argv[2]);
const [choice,chain]=rows;
const base=packs.get(chain.id);
const load=createFixedPackLoader({manifest:rows.map(r=>r.binding),sha256,readPack:path=>data.get('/'+path)});
await assert.rejects(load({...chain.binding,readerVersion:'unknown'}),{code:'unsupported-reader'});
await assert.rejects(load({...chain.binding,unknown:true}),{code:'invalid-binding'});
await assert.rejects(fieldRoundConfig([choice,choice],config));
await assert.rejects(fieldRoundConfig([choice,{...chain,round:{...chain.round,route:[]}}],config));
assert.equal((await build(process.argv[2])).config.version,config.version);

function play(pack,binding) {
  const engine=createSystemExploration(pack,{fixedBinding:binding});
  const view=s=>engine.v03View(s);
  const find=(s,id)=>view(s).actions.find(a=>a.id===id);
  const run=(s,id)=>{
    const a=find(s,id);
    assert(a?.enabled,id);
    const c={type:a.type,actionId:id,args:a.args,revision:s.revision};
    const r=engine.v03Dispatch(s,c);
    assert(r.ok,id);
    assert(!engine.v03Dispatch(r.state,c).ok);
    const restored=engine.loadV03Save(JSON.stringify(r.state));
    assert.deepEqual(restored,r.state,id);
    assert.deepEqual(view(restored),r.view,id);
    return restored;
  };
  const path=ids=>ids.reduce(run,engine.createV03Run(7));
  return {engine,view,find,run,path};
}

for(const row of rows) {
  const pack=packs.get(row.id);
  for(const [index,route] of paths[row.round.scriptId].entries()) {
    const ids=[...early,...route.split(' ')];
    const {path,engine}=play(pack,row.binding);
    const before=path(ids.slice(0,-1)),end=path(ids);
    assert.equal(end.phase,'complete');
    assert.equal(end.report.endingId,row===choice&&index?'accept':'agree');
    assert.deepEqual(end.flags,before.flags);
    assert.deepEqual(end.evidence,before.evidence);
    assert.equal(end.elapsed,before.elapsed);
    assert.equal(end.report.returnAuthorization.consent,true);
    assert.equal(engine.loadV03Save({...end,flags:[]}),null);
    // No title, registration ID or narrative event is needed to issue the same commands.
    const changed={...pack,id:'other',configId:'other',version:'other-1',story:{}};
    const other=play(changed,{...row.binding,caseId:'other',configId:'other',packVersion:'other-1'}).path(ids);
    assert.deepEqual(other.history,end.history);
    assert.deepEqual(other.flags,end.flags);
    assert.equal(other.report.endingId,end.report.endingId);
    console.log(row.round.scriptId,index,end.elapsed,end.flags,end.report.endingId);
  }
}
const fork=play(packs.get(choice.id),choice.binding);
const prefix=paths[choice.round.scriptId][1].split(' ').slice(0,6);
const refused=fork.path([...prefix,'raise:subject:refusal0']);
assert(fork.view(refused).blockedResolution);
assert(!refused.consentReceipt);
assert.equal(fork.run(refused,'closeInquiry:case').phase,'failed');
assert(!fork.find(fork.run(refused,'move:go-2-1'),'read:point-site1-3:truth'));

const front='read:point-site1-3:front',truth='read:point-site1-4:truth',other='read:point-site1-2:id-a';
const site=['move:go-0-1'];
const normal=play(base,chain.binding);
const initial=normal.path(site);
assert(!normal.find(initial,truth).enabled);
const rejected=normal.engine.v03Dispatch(initial,{type:'interact',actionId:truth,
  args:normal.find(initial,truth).args,revision:initial.revision});
assert(!rejected.ok&&rejected.state===initial);
assert(normal.find(normal.run(initial,front),truth).enabled);
assert(!normal.find(normal.run(initial,other),truth).enabled);

// A before/after guard should trigger on the transition, never on a later
// observation with the same final flags. Use existing feedback text unchanged.
const transition=structuredClone(base);
const text=base.world.facts.find(f=>f.id==='front').text;
transition.story.notices=[{when:{event:'researched',before:{without:['record-front']},state:{flags:['record-front']}},text}];
const observed=play(transition);
const triggered=observed.path([...site,front]);
assert.equal(observed.view(triggered).notice,text);
assert.notEqual(observed.view(observed.run(triggered,truth)).notice,text);
assert.deepEqual(triggered.history,normal.run(initial,front).history);

// Change only the flag writer. The same source material alone no longer unlocks the action.
const shifted=structuredClone(base);
shifted.interactions.topics.find(t=>t.id==='front').set=[];
shifted.interactions.topics.push({id:'id-a',set:['record-front']});
const flipped=play(shifted);
assert(!flipped.find(flipped.path([...site,front]),truth).enabled);
assert(flipped.find(flipped.path([...site,other]),truth).enabled);

// Unvisited outcome and guard names must never become a visible or focusable choice key.
const conditional=structuredClone(base);
conditional.interactions.actions.push({id:'check',at:'site1',verb:'survey',target:'point-site1-3',outcomes:[
  {id:'private-a',when:{flags:['record-front']},cost:1},{id:'private-b',cost:1}]});
const probe=play(conditional),survey='survey:point-site1-3:check';
for(const route of [site,[...site,front]]) {
  const s=probe.path(route);
  assert.doesNotMatch(JSON.stringify(probe.view(s)),/private-[ab]|record-front/);
  const visited=probe.run(s,survey);
  assert.equal(visited.history.at(-1).event.outcome,route===site?'private-b':'private-a');
  assert(!probe.find(visited,survey).enabled);
}
for(const invalid of [
  p=>p.interactions.topics[0].set=['undeclared'],
  p=>p.interactions.topics[0].requires={items:['unknown']},
  p=>p.interactions.topics[0].requires={flags:['unknown']},
  p=>p.interactions.actions[0].verb='force',
  p=>p.interactions.actions[0].outcomes[0].grant='id-b',
  p=>p.story.nodes[0].when.state={flags:['unknown']},
  p=>p.story.actions=[],
  p=>p.world.extraProtocol={},
]) {
  const changed=structuredClone(conditional);
  invalid(changed);
  assert.throws(()=>play(changed),TypeError);
}
console.log('Replays, refusal, ID and writer controls, masked outcomes, validation passed');

// In-memory contract control, not a registration. Reuse the same text and
// declare two independent writers of one fact. A second visit is not new proof.
const fixture=async suffix=>JSON.parse(await readFile(new URL('fixtures/r12'+suffix+'.json',import.meta.url)));
const pack=await fixture(''),map=await fixture('.map');
const source=JSON.parse(await readFile(join(process.argv[2],map.source.file)));
const a=source.actions.find(row=>row.id==='do-front');
const b={...a,id:'second',category:'talk',at:'site2',target:'subject'};
const first='read:point-site1-3:'+a.id,second='ask:subject:'+b.id;
map.actions[first]=map.actions[front];
delete map.actions[front];
map.actions[second]={id:b.id,path:'/actions/'+source.actions.length};
source.actions.push(b);
source.hotspots[b.at].find(point=>point.id===b.target).actions.push(b.id);
const beats=source.investigation.investigationBeats;
beats[b.id]=beats[a.id];
const topics=pack.world.fieldwork.topics;
const original=topics.find(t=>t.id==='front');
Object.assign(original,{id:a.id,independent:true});
topics.push({...original,id:b.id,kind:'ask',target:b.target,at:b.at});
const compile=()=>{
  const bytes=Buffer.from(JSON.stringify(source));
  map.source.sha256=sha256(bytes);
  const packSha256=digest(pack);
  return compileTopicInteractions({pack,map,binding:{packSha256,bundleSha256:digest({packSha256,sourceMap:map})}},bytes).pack;
};
assert.throws(compile);
source.sharedTopicFacts=[{fact:'front',sources:[a,b].map(({id,at,target})=>({action:id,at,target}))}];
const shared=compile(),dual=play(shared);
for(const route of [
  ['move:go-0-1',first,'move:go-1-2',second,'move:go-2-1'],
  ['move:go-0-2',second,'move:go-2-1',first],
]) {
  const one=dual.path(route.slice(0,2));
  assert.deepEqual(one.evidence,['front']);
  assert(!one.verified);
  const siteOne=one.position==='site1'?one:dual.run(one,'move:go-2-1');
  assert(dual.find(siteOne,truth).enabled);
  const both=dual.path(route);
  assert.deepEqual(both.evidence,['front']);
  assert.deepEqual([...both.flags].sort(),['origin-do-front','origin-second','record-front']);
  assert(!dual.find(both,first).enabled);
  const returned=dual.run(both,'move:go-1-2');
  assert(!dual.find(returned,second).enabled);
  assert(!dual.find(returned,'verify:subject').enabled);
}
for(const alias of ['derivedFrom','photoOf','copiedFrom']) {
  const item=source.evidence.find(f=>f.id==='front');
  item[alias]='id-a';
  assert.throws(compile);
  delete item[alias];
  const bad=structuredClone(shared);
  bad.world.facts.find(f=>f.id==='front')[alias]='id-a';
  assert.throws(()=>play(bad),TypeError);
}
console.log('Shared fact compilation, both cold replay orders and derivation negatives passed');
