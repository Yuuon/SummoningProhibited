import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {cultR09Mappings} from '../story-migration/cult-r09-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {alternateRoutes,primaryRoutes} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacyRoot,data]=process.argv.slice(2);
assert(root&&baseline&&legacyRoot&&data,'Usage: node tools/unified/verify-cult-r09.mjs BUILD_59 BUILD_58 LEGACY_READER CANDIDATE_DATA');
const from=(dir,path)=>import(pathToFileURL(resolve(dir,path)));
const [build,prior]=await Promise.all([loadBuild(root),loadBuild(baseline)]);
const {directory,read,buildV03Command:command}=build;
const [{createFixedCaseConsumer:consumer,readerVersionForPack},{openPartialDirectory}]=await Promise.all([
  from(root,'tools/unified/consumer-core.mjs'),from(root,'tools/unified/directory.mjs'),
]);
const {openPartialDirectory:openOldPartial}=await from(baseline,'tools/unified/directory.mjs');
const {slotKey,partialSlotKey}=await from(root,'tools/unified/slots.mjs');
const {slotKey:oldSlot,partialSlotKey:oldPartialSlot}=await from(baseline,'tools/unified/slots.mjs');
const {createFixedCaseConsumer:legacyConsumer}=await from(legacyRoot,'tools/fixed-case/consumer.mjs');
const {buildV03Command:oldCommand}=await from(legacyRoot,'dist/v03-adapter.mjs');
const rowId='cult.r09', row=directory.rows.get(rowId), map=await directory.sourceMap(row);
const pack=JSON.parse(await read(row.binding.path));
const original=await readFile(join(data,map.source.file)), source=JSON.parse(original);
const ledger=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url))).rows[rowId];
const mapping=cultR09Mappings[rowId];
const ids=new Map([...pointers(map)].map(([id,entry])=>[entry.id,id]));
const oldBinding={contract:'legacy-v03',readerVersion:'1',bundleSha256:null,caseId:source.id,
  configId:source.configId,packVersion:source.version,packSha256:sha(original),path:map.source.file};
const old=()=>legacyConsumer({manifest:[oldBinding],readPack:()=>original}), fresh=directory.consumer;
const words=str=>str.split(' ');
const pointer=(object,path)=>path.slice(1).split('/').reduce((value,key)=>value?.[key],object);
const status=session=>['position','phase','revision','elapsed'].map(key=>session.view()[key]);
const evidence=session=>session.view().evidence.map(({id,kind})=>[id,kind]);
const last=session=>snapshot(session).history.at(-1).event;
const result=session=>[session.view().revision,session.view().elapsed,session.view().report?.score??session.view().report?.breakdown.total,
  session.view().report?.endingId];

function advance(session,builder,id) {
  const view=session.view(), action=choose(view,new Map(),id);
  const changed=session.submit(builder(view,action));
  assert(changed.ok,id+' '+JSON.stringify(changed.reason));
  return changed.session;
}
function request(session,builder,id) {
  const view=session.view();
  return builder(view,view.actions.find(action=>action.id===id)??{id});
}
function deny(session,original,code,args=original.args) {
  const raw=session.raw;
  const response=session.submit({...original,revision:session.view().revision,args});
  assert.equal(response.ok,false,original.actionId);
  assert.equal(response.session,undefined);
  assert.equal(session.raw,raw);
  if(code) assert.equal(response.reason.code,code,original.actionId);
}
async function cold(make,session) {
  const restored=await make().loadSave(session.raw);
  assert.equal(restored.raw,session.raw);
  assert.deepEqual(restored.view(),session.view());
  assert.deepEqual(restored.reviewField(),session.reviewField());
  return restored;
}

assert.equal(oldBinding.packSha256,mapping.sha256);
assert.equal(sha(await read(row.binding.path)),row.binding.packSha256);
assert.equal(row.binding.readerVersion,'unified-1');
assert.deepEqual([Object.keys(map.actions).length,Object.keys(map.edges).length,pack.story.nodes.length,pack.world.facts.length,
  pack.world.negotiation.offers.length],[11,2,9,7,1]);
for(const [i,action] of source.actions.entries()) assert.equal(map.actions[ids.get(action.id)].path,'/actions/'+i);
for(const [i,edge] of source.edges.entries()) assert.equal(map.edges[ids.get(edge.id)].path,'/edges/'+i);
const purgeMap=map.actions[ids.get('do-purge')];
assert.equal(purgeMap.afterIdentity,'/actions/5/afterIdentity');
assert.equal(pointer(source,purgeMap.afterIdentity),true);
const topic=pack.world.fieldwork.topics.find(({id})=>id==='purge');
assert.deepEqual(topic,{id:'purge',target:'point-site0-2',at:'site0',kind:'read',records:['purge'],requires:[],
  hideWith:['refusal0'],requiresIdentity:true});
assert.equal(pack.world.facts.find(({id})=>id==='hearsay').kind,'claim');
const compareMap=map.actions[ids.get('do-period')];
assert.deepEqual([compareMap.materials,compareMap.dependencies,compareMap.opening,compareMap.result],
  [['/actions/7/requires/0','/actions/7/requires/1'],[],'/actions/7/visibleWhen/completedAction','/actions/7/grant']);
assert.deepEqual(pack.world.negotiation.materialChecks,[{at:'site1',target:'subject',materials:['purge','witness'],requires:[],
  excludes:['refusal0'],requiresOpened:true,resultFact:'period',cost:1}]);
assert.deepEqual(compareMap.materials.map(path=>pointer(source,path)),['purge','witness']);

const compile=doc=>{
  const bytes=Buffer.from(json(doc)), sha256=sha(bytes);
  return compileCandidateComparison(bytes,rowId,{...ledger,candidate:{...ledger.candidate,sha256}},{...mapping,sha256});
};
for(const invalid of ['true',null,1]) {
  const fake=structuredClone(source);
  fake.actions[5].afterIdentity=invalid;
  assert.throws(()=>compile(fake),/\/actions\/5\/afterIdentity/);
}
const unlocked=structuredClone(source);
unlocked.actions[5].afterIdentity=false;
const rebuilt=compile(unlocked);
assert.equal(rebuilt.pack.world.fieldwork.topics.find(({id})=>id==='purge').requiresIdentity,undefined);
assert.equal(rebuilt.sourceMap.actions[ids.get('do-purge')].afterIdentity,purgeMap.afterIdentity);
const overbound=structuredClone(source);
overbound.actions[5].visibleWhen.completedAction='open';
assert.throws(()=>compile(overbound),/\/actions\/5\/visibleWhen\/completedAction/);
const wrongTopic=structuredClone(source);
wrongTopic.actions[5].category='talk';
const wrongTopicBytes=Buffer.from(json(wrongTopic)), wrongTopicSha=sha(wrongTopicBytes);
assert.throws(()=>compileCandidateComparison(wrongTopicBytes,rowId,
  {...ledger,candidate:{...ledger.candidate,sha256:wrongTopicSha}},
  {...mapping,sha256:wrongTopicSha,actions:mapping.actions.map(([verb,id])=>[id==='do-purge'?'ask':verb,id])}),
/\/actions\/5\/afterIdentity/);

const start=await fresh().createRun(row.binding,7), oldStart=await old().createRun(oldBinding,7);
const coldPair=pair=>Promise.all([cold(fresh,pair[0]),cold(old,pair[1])]);
function walk(route,pair=[start,oldStart]) {
  let [world,legacy]=pair;
  const trace=new Map();
  for(const id of route) {
    world=advance(world,command,ids.get(id));
    legacy=advance(legacy,oldCommand,id);
    assert.deepEqual(status(world),status(legacy),id);
    assert.deepEqual(evidence(world),evidence(legacy),id);
    trace.set(id,[world,legacy]);
  }
  return trace;
}
const early=alternateRoutes[rowId], normal=primaryRoutes[rowId];
const runs=walk(normal), earlyRuns=walk(early);
const beforePurge=await coldPair(earlyRuns.get('go-1-0'));
const afterPurge=await coldPair(earlyRuns.get('do-purge'));
assert.equal(snapshot(beforePurge[0]).verified,'subject');
assert(!snapshot(afterPurge[0]).history.some(({event})=>event.type==='opened'));
assert.deepEqual([afterPurge[0].view().position,last(afterPurge[0]).target],['site0','point-site0-2']);
assert.equal(snapshot(earlyRuns.get('do-witness')[0]).verified,null);
assert.deepEqual(snapshot(earlyRuns.get('identify')[0]).history.at(-1).args.evidenceIds,['id-a','id-b']);

const near=await coldPair(runs.get('do-witness')), checked=await coldPair(runs.get('do-period'));
const compare=request(near[0],command,ids.get('do-period'));
const agree=request(checked[0],command,ids.get('agree'));
const send=request(runs.get('agree')[0],command,ids.get('send'));
const purge=request(beforePurge[0],command,ids.get('do-purge'));
const identity=request(runs.get('do-id-a')[0],command,ids.get('identify'));
const unverified=walk(words('do-id-b go-0-1 do-id-a go-1-0')).get('go-1-0');
deny(unverified[0],purge,'unavailable');
deny(unverified[1],request(beforePurge[1],oldCommand,'do-purge'),'unavailable');
const singleProof=walk(words('go-0-1 do-id-a do-witness')).get('do-witness');
deny(singleProof[0],identity);
deny(singleProof[1],request(runs.get('do-id-a')[1],oldCommand,'identify'),'identityProofRequired');
deny(earlyRuns.get('go-0-1')[0],compare,'unavailable');

for(const missing of [
  walk(words('do-id-b go-0-1 do-id-a do-witness identify open')).get('open'),runs.get('go-0-1'),
]) {
  deny(missing[0],compare,'worldConditionRequired');
  deny(missing[1],request(near[1],oldCommand,'do-period'),'evidenceRequired');
}
for(const materialIds of [['hearsay','witness'],['witness','witness'],['id-a','id-b'],['purge'],['witness','purge']]) {
  deny(near[0],compare,'unavailable',{...compare.args,materialIds});
}
assert.deepEqual([last(checked[0]).type,last(checked[0]).target,last(checked[0]).at,last(checked[0]).facts],
  ['compared','subject','site1',['period']]);
assert.deepEqual(snapshot(checked[0]).history.at(-1).args.materialIds,['purge','witness']);
deny(near[0],agree,'worldConditionRequired');
deny(checked[0],send,'unavailable');
const consented=await coldPair(runs.get('agree'));
assert.deepEqual(consented[0].view().actions.filter(action=>action.enabled).map(action=>action.id),[ids.get('send')]);
deny(consented[0],agree,'unavailable');
deny(consented[0],send,'unavailable',{...send.args,targetId:'point-site1-3'});
const archive=await coldPair(runs.get('send'));
assert.equal(last(archive[0]).basis,'voluntary');
deny(archive[0],send,'unavailable');
for(const tracks of [archive,await coldPair(earlyRuns.get('send'))]) {
  assert.deepEqual(tracks.map(result),[[12,11,100,'agree'],[12,11,100,'agree']]);
}
for(const [route,expected] of [
  [['do-hearsay',...early],[13,12,98,'agree']],
  [words('go-0-1 do-witness go-1-0 do-id-b go-0-1 do-id-a identify go-1-0 do-purge go-0-1 open do-period agree send'),[14,13,96,'agree']],
]) assert.deepEqual((await coldPair(walk(route).get('send'))).map(result),[expected,expected]);

const claimOnly=await coldPair(walk(['do-hearsay']).get('do-hearsay'));
assert.deepEqual(evidence(claimOnly[0]),[['hearsay','claim']]);
assert.equal(last(claimOnly[0]).type,'researched');
const refusalRoutes=[
  ['do-hearsay',...normal.slice(0,5),'do-refusal0'],
  ['do-hearsay',...normal.slice(0,-3),'do-refusal0'],
];
const offered=walk(refusalRoutes[0].slice(0,-1)).get('open');
const refuse=request(offered[0],command,ids.get('do-refusal0'));
for(const [route,elapsed] of [[refusalRoutes[0],7],[refusalRoutes[1],11]]) {
  const refused=await coldPair(walk(route).get('do-refusal0'));
  assert.deepEqual(status(refused[0]),['site1','explore',elapsed,elapsed]);
  assert.deepEqual([last(refused[0]).type,refused[0].view().consentReceipt,refused[0].view().report],['refused',null,null]);
  for(const action of [compare,agree,send,request(near[0],command,ids.get('do-witness'))]) deny(refused[0],action,'unavailable');
  deny(walk(['go-1-0'],refused).get('go-1-0')[0],purge,'unavailable');
}
const checkedWithClaim=walk(['do-hearsay',...normal.slice(0,-2)]).get('do-period');
deny(checkedWithClaim[0],refuse,'unavailable');

const detour=Array.from({length:10},()=>['go-0-1','go-1-0']).flat();
for(const extra of [[],['do-hearsay']]) {
  const path=[...detour,...extra,...normal.slice(0,-2)];
  const before=await coldPair(walk(path).get('do-period'));
  const after=await coldPair(walk(['agree'],before).get('agree'));
  if(!extra.length) {
    assert.equal(after[0].view().elapsed,31);
    assert.deepEqual((await coldPair(walk(['send'],after).get('send'))).map(result).map(x=>x.slice(1)),
      [[31,60,'agree'],[31,60,'agree']]);
  } else {
    assert.deepEqual([after[0].view().elapsed,after[0].view().phase,last(after[0]).type,after[0].view().consentReceipt],
      [32,'failed','exhausted',null]);
    assert.equal(snapshot(after[1]).confrontation?.receipt??null,null);
    deny(after[0],send,'unavailable');
  }
}

for(const mutate of [
  state=>{state.history.find(({event})=>event.type==='compared').args.materialIds=['hearsay','witness'];},
  state=>{state.history.splice(state.history.findIndex(({event})=>event.type==='compared'),1);},
  state=>{state.consentReceipt=null;},
]) {
  const bad=JSON.parse(archive[0].raw);
  mutate(bad.state);
  await assert.rejects(fresh().loadSave(JSON.stringify(bad)),{code:'invalid-save-state'});
}
const wrongBinding=JSON.parse(archive[0].raw);
wrongBinding.binding.packSha256='1'.repeat(64);
await assert.rejects(fresh().loadSave(JSON.stringify(wrongBinding)),{code:'pack-not-registered'});

const mixed=structuredClone(pack);
mixed.world.fieldwork.topics.push({id:'fake-period',kind:'read',at:'site1',target:'point-site1-3',records:['period'],requires:[]});
const bytes=Buffer.from(json(mixed));
const binding={...row.binding,readerVersion:readerVersionForPack(mixed),packSha256:sha(bytes),
  bundleSha256:digest({fixture:sha(bytes)}),path:'fixture.json'};
const forged=consumer({manifest:[binding],readPack:()=>bytes,sha256:sha});
await assert.rejects(forged.createRun(binding,7),{code:'invalid-pack'});

const [partial,oldPartial]=await Promise.all([openPartialDirectory(read),openOldPartial(prior.read)]);
assert.deepEqual([prior.directory.rows.size,directory.rows.size,oldPartial.cases.size,partial.cases.size],[58,59,2,2]);
assert.deepEqual([...directory.rows.keys()].filter(id=>!prior.directory.rows.has(id)),[rowId]);
const distPins=fingerprints=>Object.fromEntries(Object.entries(fingerprints.runtime).filter(([path])=>path.startsWith('dist/')));
assert.deepEqual(distPins(directory.fingerprints),distPins(prior.directory.fingerprints));
assert.equal(directory.fingerprints.runtime['tools/unified/consumer-core.mjs'],
  prior.directory.fingerprints.runtime['tools/unified/consumer-core.mjs']);
for(const [id,previous] of prior.directory.rows) {
  const current=directory.rows.get(id);
  assert.deepEqual({...current,runtimeSha256:null},{...previous,runtimeSha256:null},id);
  assert.equal(slotKey(current),oldSlot(previous),id);
  assert.deepEqual(await read(current.binding.path),await prior.read(previous.binding.path),id);
  assert.deepEqual(await read(current.sourceMap),await prior.read(previous.sourceMap),id);
}
for(const [id,previous] of oldPartial.cases) {
  const current=partial.cases.get(id);
  assert.deepEqual({...current,runtimeSha256:null},{...previous,runtimeSha256:null},id);
  assert.equal(partialSlotKey(current),oldPartialSlot(previous),id);
  assert.deepEqual(await read(current.binding.path),await prior.read(previous.binding.path),id);
  assert.deepEqual(await read(current.sourceMap),await prior.read(previous.sourceMap),id);
  const active=await oldPartial.consumer().createRun(previous.binding,previous.seed);
  const first=active.view().actions.find(action=>action.enabled&&action.id.startsWith('read:'));
  await cold(partial.consumer,advance(active,command,first.id));
}
for(const id of ['trend.r05','desire.r04']) {
  const {session}=await execute(prior,prior.directory.rows.get(id),primaryRoutes[id]);
  await cold(fresh,session);
}
console.log(json({binding:row.binding,sourceMapSha256:row.sourceMapSha256,runtimeSha256:row.runtimeSha256,
  routes:[result(archive[0]),result(earlyRuns.get('send')[0])],preserved:58,partials:2,comparison:compare.args}));
