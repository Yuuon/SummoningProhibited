import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {initialAssociations} from '../story-migration/initial-association-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {alternateRoutes,primaryRoutes,pursuitR12Revisit} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacyRoot,candidates]=process.argv.slice(2);
assert(root&&baseline&&legacyRoot&&candidates,
  'Usage: node tools/unified/verify-initial-association.mjs BUILD_72 BUILD_71 LEGACY_READER CANDIDATE_DATA');
const from=(dir,path)=>import(pathToFileURL(resolve(dir,path)));
const [build,prior,world,legacy,oldAdapter,slots,oldSlots,directoryModule,priorDirectoryModule]=await Promise.all([
  loadBuild(root),loadBuild(baseline),from(root,'tools/unified/consumer-core.mjs'),
  from(legacyRoot,'tools/fixed-case/consumer.mjs'),from(legacyRoot,'dist/v03-adapter.mjs'),
  from(root,'tools/unified/slots.mjs'),from(baseline,'tools/unified/slots.mjs'),
  from(root,'tools/unified/directory.mjs'),from(baseline,'tools/unified/directory.mjs'),
]);
const {directory,read,buildV03Command:command}=build;
const fresh=directory.consumer;
const {createSystemExploration}=await from(root,'dist/system-exploration.mjs');
const ledger=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url))).rows;
const last=session=>snapshot(session).history.at(-1).event;
const score=session=>[session.view().revision,session.view().elapsed,
  session.view().report?.score??session.view().report?.breakdown.total,session.view().report?.endingId];
const pointer=(value,path)=>path.slice(1).split('/').reduce((record,key)=>record[key],value);

async function cold(make,session) {
  const loaded=await make().loadSave(session.raw);
  assert.equal(loaded.raw,session.raw);
  assert.deepEqual(loaded.view(),session.view());
  assert.deepEqual(loaded.reviewField(),session.reviewField());
  return loaded;
}
function request(session,builder,source,id) {
  const view=session.view();
  return builder(view,choose(view,source,id));
}
function deny(session,request,reason,args=request.args) {
  const raw=session.raw;
  const outcome=session.submit({...request,revision:session.view().revision,args});
  assert.equal(outcome.ok,false,request.actionId);
  if(reason) assert.equal(outcome.reason.code,reason,request.actionId);
  assert.equal(outcome.session,undefined);
  assert.equal(session.raw,raw);
}
function submit(session,builder,source,id) {
  const result=session.submit(request(session,builder,source,id));
  assert(result.ok,id+' '+JSON.stringify(result.reason));
  return result.session;
}

const rowId='pursuit.r12', mapping=initialAssociations[rowId], route=primaryRoutes[rowId];
const row=directory.rows.get(rowId), map=await directory.sourceMap(row);
const bytes=await read(row.binding.path), pack=JSON.parse(bytes);
const mapped=pointers(map);
const original=await readFile(join(candidates,map.source.file)), source=JSON.parse(original);
const oldBinding={contract:'legacy-v03',readerVersion:'1',bundleSha256:null,caseId:source.id,configId:source.configId,
  packVersion:source.version,packSha256:sha(original),path:map.source.file};
const old=()=>legacy.createFixedCaseConsumer({manifest:[oldBinding],readPack:()=>original});
const start=await Promise.all([fresh().createRun(row.binding,7),old().createRun(oldBinding,7)]);
async function walk(route,pair=start) {
  const stages=new Map();
  const comparable=session=>{
    const view=session.view();
    return [view.revision,view.elapsed,view.phase,view.position,view.evidence.map(({id,kind})=>[id,kind])];
  };
  for(const id of route) {
    pair=await Promise.all([cold(fresh,submit(pair[0],command,mapped,id)),
      cold(old,submit(pair[1],oldAdapter.buildV03Command,new Map(),id))]);
    assert.deepEqual(comparable(pair[0]),comparable(pair[1]),id);
    stages.set(id,pair);
  }
  return stages;
}

function fixture(variant,sourceMap=map,version=world.readerVersionForPack(variant)) {
  const buffer=Buffer.from(json(variant)), packSha256=sha(buffer);
  const binding={...row.binding,caseId:variant.id,configId:variant.configId,packVersion:variant.version,
    readerVersion:version,packSha256,bundleSha256:digest({packSha256,sourceMap})};
  return {binding,reader:()=>world.createFixedCaseConsumer({manifest:[binding],readPack:()=>buffer,sha256:sha})};
}

const relation='pursuit-r12-dispute', target='point-site0-2', materials=['clean','neutral'];
const [rule]=pack.world.obligations;
assert.deepEqual([row.cells,row.binding.readerVersion,sha(original),sha(bytes),row.binding.bundleSha256],
  ['DC12:DI12','unified-12',mapping.sha256,row.binding.packSha256,digest({packSha256:sha(bytes),sourceMap:map})]);
assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length],[10,8,2]);
assert.deepEqual(map.target,{caseId:pack.id});
assert.deepEqual(map.initialBinding,{relation:'/fieldNegotiation/dispute/id',hotspot:'/hotspots/site0/1',
  release:'/actions/4',independent:'/actions/5',verification:'/actions/6',
  materialSources:['/evidence/2/source','/evidence/3/source']});
assert.equal(pointer(source,map.initialBinding.relation),relation);
assert.equal(pointer(source,map.initialBinding.hotspot).id,target);
assert.deepEqual(map.initialBinding.materialSources.map(path=>pointer(source,path)),[target,'point-site1-3']);
const links=new Map([...mapped.values()].map(r=>[r.id,r]));
for(const [i,a] of source.actions.entries()) assert.equal(links.get(a.id).path,'/actions/'+i);
assert.deepEqual(links.get('do-check').materials.map(path=>pointer(source,path)),materials);
assert.deepEqual(rule,{relationId:relation,initialBinding:true,scope:'mistaken-association',at:'site0',target,
  requires:[],excludes:['refusal0'],requiresOpened:false,requiresIdentity:false,resultFact:'clean',cost:1,verifiedBy:'check'});
assert.deepEqual(pack.world.negotiation.offers[0].requires,['check']);
assert.deepEqual(pack.world.inventory,[]);
assert.deepEqual(snapshot(start[0]).obligations,{[relation]:'active'});

const main=await walk(route);
for(const [steps,release,neutral,check,time,points] of [
  [route,2,5,8,9,104],[alternateRoutes[rowId],1,7,8,9,104],[pursuitR12Revisit,8,6,10,11,100],
]) {
  const path=steps===route?main:await walk(steps);
  const [clean]=path.get('do-clean'), [compared]=path.get('do-check'), [agreed]=path.get('agree');
  assert.deepEqual(snapshot(clean).obligations,{[relation]:'released'});
  assert.equal(snapshot(clean).contractReceipts,undefined);
  assert.deepEqual(last(clean),{type:'obligation-released',target,relationId:relation,scope:'mistaken-association',
    at:'site0',materials:[],revision:release,facts:['clean']});
  const basis={obligationRelationId:relation,obligationRevision:release,materialRevision:neutral};
  assert.deepEqual(last(compared),{type:'compared',target:'subject',at:'site1',variant:'check',facts:['check'],...basis});
  assert.deepEqual(snapshot(compared).history[neutral-1].event,
    {type:'researched',target:'point-site1-3',at:'site1',variant:'neutral',facts:['neutral']});
  assert.deepEqual(snapshot(compared).history.at(-1).args,{targetId:'subject',materialIds:materials});
  assert.equal(compared.view().consentReceipt,null);
  assert(!compared.view().actions.some(a=>a.id==='raise:subject:refusal0'));
  const authorization={...basis,obligationOutcome:'released',comparisonRevision:check};
  assert.deepEqual(last(agreed),{type:'agreed',target:'subject',offer:'agree',...authorization});
  assert.deepEqual(snapshot(agreed).consentReceipt,{recipientId:'subject',offerId:'agree',consent:true,
    revision:check+1,elapsed:time,...authorization});
  assert.deepEqual(agreed.view().consentReceipt,{...source.fieldNegotiation.agreements.agree.receipt,
    ...snapshot(agreed).consentReceipt});
  assert.deepEqual([agreed.view().position,agreed.view().phase,agreed.view().report],['site1','explore',null]);
  assert.deepEqual(path.get('send').map(score),Array(2).fill([time+1,time,points,'agree']));
  assert.deepEqual(last(path.get('send')[0]),{type:'returned',target:'subject',basis:'voluntary',offer:'agree'});
}

const req=(id,i=0)=>{
  const index=route.indexOf(id), pair=index?main.get(route[index-1]):start;
  return i?request(pair[i],oldAdapter.buildV03Command,new Map(),id):request(pair[i],command,mapped,id);
};
const [opened,oldOpened]=main.get('open'), [checked,oldChecked]=main.get('do-check');
const [agreed]=main.get('agree'), [archived,oldArchive]=main.get('send');
assert.equal(main.get('do-clean')[0].submit(req('do-clean')).ok,false);
deny(main.get('do-clean')[0],req('do-clean'),'alreadyDone');
deny(opened,req('do-clean'),'unavailable');
deny(start[0],req('do-clean'),'unavailable',{targetId:'point-site0-1',relationId:relation});
deny(start[0],req('do-clean'),'unavailable',{targetId:target,relationId:'other'});
deny(main.get('identify')[0],req('do-check'),'unavailable');
deny(opened,req('agree'),'worldConditionRequired');
deny(oldOpened,req('agree',1),'evidenceRequired');
deny(checked,req('do-check'),'alreadyDone');
deny(checked,req('send'),'unavailable');
deny(agreed,req('send'),'unavailable',{targetId:target});
deny(archived,req('send'),'unavailable');
for(const materialIds of [['clean'],['clean','clean'],['neutral','clean'],['clean','id-b']])
  deny(opened,req('do-check'),'unavailable',{targetId:'subject',materialIds});
for(const missing of ['do-clean','do-neutral']) {
  const [current,original]=(await walk(route.slice(0,7).filter(id=>id!==missing))).get('open');
  deny(current,req('do-check'),'worldConditionRequired');
  deny(original,req('do-check',1),'evidenceRequired');
}
deny(checked,request(opened,command,mapped,'do-refusal0'),'unavailable');
deny(oldChecked,request(oldOpened,oldAdapter.buildV03Command,new Map(),'do-refusal0'));
for(const release of [false,true]) {
  const prep=route.slice(0,7).filter(id=>release||id!=='do-clean');
  const branch=await walk([...prep,'do-refusal0','go-1-0']);
  const [refused,original]=branch.get('do-refusal0');
  assert.deepEqual([last(refused).type,refused.view().elapsed,refused.view().consentReceipt,refused.view().report],
    ['refused',release?8:7,null,null]);
  for(const id of ['do-check','agree','send']) {
    deny(refused,req(id),'unavailable');
    deny(original,req(id,1));
  }
  const [back,oldBack]=branch.get('go-1-0');
  assert.equal(snapshot(back).obligations[relation],release?'released':'active');
  deny(back,req('do-clean'),'unavailable');
  deny(oldBack,req('do-clean',1));
}

// Each round trip costs two. The comparison starts at odd elapsed times, consent at even ones.
for(const [id,base,time] of [
  ['do-clean',[],30],['do-clean',['do-id-a'],31],['do-check',route.slice(0,7),29],
  ['do-check',route.slice(0,7),31],['agree',route.slice(0,8),30],
]) {
  const loop=id==='do-clean'?['go-0-1','go-1-0']:['go-1-0','go-0-1'];
  const steps=[...base,...Array.from({length:(time-base.length)/2},()=>loop).flat()];
  const before=(await walk(steps)).get(steps.at(-1));
  assert.equal(before[0].view().elapsed,time);
  const after=(await walk([id],before)).get(id);
  if(time===31) {
    assert.deepEqual([after[0].view().phase,after[0].view().elapsed,last(after[0]).type,after[0].view().consentReceipt],
      ['failed',32,'exhausted',null]);
    assert.deepEqual(snapshot(after[0]).obligations,snapshot(before[0]).obligations);
    assert.deepEqual(after[0].view().evidence,before[0].view().evidence);
    deny(after[0],req('send'));
  } else if(id==='do-clean') assert.equal(last(after[0]).revision,31);
  else {
    const finish=id==='agree'?['send']:['agree','send'];
    for(const session of (await walk(finish,after)).get('send')) assert.deepEqual([session.view().elapsed,session.view().phase],[31,'complete']);
  }
}

const runtime=createSystemExploration(pack,{fixedBinding:row.binding});
function rejectForged(session,id,mutate) {
  const state=snapshot(session);
  mutate(state);
  const result=runtime.v03Dispatch(state,{...req(id),revision:state.revision});
  assert(!result.ok&&result.state===state,id);
}
const invalidSources=[
  s=>{s.obligations[relation]='active';},
  s=>{s.history[1].event.type='researched';},
  s=>{s.history[1].event.target='point-site0-1';},
  s=>{s.history[1].event.relationId='wrong';},
  s=>{delete s.history[1].event.revision;},
  s=>{s.history[1].event.revision++;},
  s=>{s.history[4].event.target=target;},
  s=>{s.history[4].event.at='site0';},
];
const invalidChecks=[
  s=>{s.history[7].args.materialIds.reverse();},
  s=>{s.history[7].event.obligationRevision++;},
  s=>{s.history[7].event.materialRevision--;},
  s=>{s.history[7].event.target=target;},
  s=>{s.history[7].event.type='researched';},
];
const invalidReceipts=[
  s=>{delete s.consentReceipt.obligationRevision;},
  s=>{s.consentReceipt.comparisonRevision--;},
  s=>{s.history[8].event.obligationRelationId='other';},
];
for(const mutate of invalidSources) rejectForged(opened,'do-check',mutate);
for(const mutate of [...invalidSources,...invalidChecks]) rejectForged(checked,'agree',mutate);
for(const mutate of [...invalidSources,...invalidChecks,...invalidReceipts]) {
  rejectForged(agreed,'send',mutate);
  const forged=JSON.parse(archived.raw);
  mutate(forged.state);
  await assert.rejects(fresh().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
}
await assert.rejects(fresh().loadSave(oldArchive.raw),{code:'unsupported-reader'});
const wrongReader=fixture(pack,map,'unified-11');
await assert.rejects(wrongReader.reader().createRun(wrongReader.binding,7),{code:'pack-reader-mismatch'});
for(const change of [{scope:'agreement'},{relationId:'other'},{verifiedBy:'do-neutral'},{initialBinding:false},
  {initialBinding:undefined,verifiedBy:undefined}]) {
  assert.throws(()=>compileCandidateComparison(original,rowId,ledger[rowId],
    {...mapping,obligation:{...mapping.obligation,...change}}),/\/actions\/4/);
}
for(const [mutate,path] of [
  [s=>{s.actions[4].requires=['id-a'];},/\/actions\/4/],
  [s=>{s.actions[4].afterIdentity=true;},/\/actions\/4/],
  [s=>{s.actions[4].category='talk';},/\/actions\/4/],
  [s=>{s.evidence[3].source=target;},/\/actions\/6/],
  [s=>{s.actions[8].requires=['clean'];},/\/actions\/8/],
]) {
  const changed=structuredClone(source);
  mutate(changed);
  const buffer=Buffer.from(json(changed)), sha256=sha(buffer), item=ledger[rowId];
  assert.throws(()=>compileCandidateComparison(buffer,rowId,{...item,candidate:{...item.candidate,sha256}},
    {...mapping,sha256}),path);
}
for(const inputs of [['clean'],['neutral','clean'],['clean','clean']]) {
  assert.throws(()=>compileCandidateComparison(original,rowId,ledger[rowId],
    {...mapping,materialInputs:{'do-check':inputs}}),/\/actions\/6/);
}
for(const mutate of [
  w=>{w.obligations[0].scope='agreement';},
  w=>{w.obligations[0].target='subject';},
  w=>{w.obligations[0].requires=['id-a'];},
  w=>{w.obligations[0].requiresIdentity=true;},
  w=>{w.obligations[0].verifiedBy='neutral';},
  w=>{w.negotiation.materialChecks[0].materials.reverse();},
  w=>{w.negotiation.materialChecks[0].materials=['clean','clean'];},
  w=>{w.negotiation.offers[0].requires=['clean'];},
  w=>{delete w.negotiation.offers[0].obligation;},
  w=>{w.fieldwork.topics.push({kind:'read',at:'site0',target,id:'clean',records:['clean']});},
]) {
  const variant=structuredClone(pack);
  mutate(variant.world);
  const invalid=fixture(variant);
  await assert.rejects(invalid.reader().createRun(invalid.binding,7),{code:'invalid-pack'});
}

// A read-only counterexample still scores 104, but cannot provide the release for this binding.
const {obligation,...plain}=mapping;
const weak=compileCandidateComparison(original,rowId,ledger[rowId],{...plain,
  actions:mapping.actions.map(([verb,id])=>[id==='do-clean'?'read':verb,id])});
const weaker=fixture(weak.pack,weak.sourceMap);
for(const steps of [route,alternateRoutes[rowId],pursuitR12Revisit]) {
  const sameScore=steps.reduce((s,id)=>submit(s,command,pointers(weak.sourceMap),id),
    await weaker.reader().createRun(weaker.binding,7));
  assert.deepEqual(score(await cold(weaker.reader,sameScore)),steps===pursuitR12Revisit?[12,11,100,'agree']:score(archived));
  const rebound=JSON.parse(sameScore.raw);
  const entry=rebound.state.history[steps.indexOf('do-clean')];
  assert.deepEqual([entry.event.type,entry.event.facts,rebound.state.obligations],['researched',['clean'],undefined]);
  assert.equal(rebound.state.consentReceipt.obligationRevision,undefined);
  rebound.binding=row.binding;
  await assert.rejects(fresh().loadSave(JSON.stringify(rebound)),{code:'invalid-save-state'});
}
console.log(json({rowId,score:score(archived),receipt:snapshot(archived).consentReceipt,
  binding:row.binding,sourceMapSha256:row.sourceMapSha256}));

const [partial,oldPartial]=await Promise.all([directoryModule.openPartialDirectory(read),priorDirectoryModule.openPartialDirectory(prior.read)]);
assert.deepEqual([prior.directory.rows.size,directory.rows.size,oldPartial.cases.size,partial.cases.size],[71,72,2,2]);
assert.deepEqual([...directory.rows.keys()].filter(id=>!prior.directory.rows.has(id)).sort(),['pursuit.r12']);
const changed=Object.entries(directory.fingerprints.runtime)
  .filter(([id,digest])=>prior.directory.fingerprints.runtime[id]!==digest).map(([id])=>id).sort();
assert.deepEqual(changed,['dist/system-exploration.mjs','dist/world-obligations.mjs','tools/unified/consumer-core.mjs','tools/unified/rows.mjs']);
for(const [oldRows,newRows,oldKey,newKey] of [
  [prior.directory.rows,directory.rows,oldSlots.slotKey,slots.slotKey],
  [oldPartial.cases,partial.cases,oldSlots.partialSlotKey,slots.partialSlotKey],
]) {
  for(const [id,previous] of oldRows) {
    const current=newRows.get(id);
    assert.deepEqual({...current,runtimeSha256:null},{...previous,runtimeSha256:null},id);
    assert.equal(newKey(current),oldKey(previous),id);
    assert.deepEqual(await read(current.binding.path),await prior.read(previous.binding.path),id);
    assert.deepEqual(await read(current.sourceMap),await prior.read(previous.sourceMap),id);
  }
}
const older=['desire.r06','desire.r09','desire.r12','trend.r05','cult.r08','war.r04','pursuit.r06','despair.r12'];
for(const [id,route] of [...older.map(id=>[id,primaryRoutes[id]]),['trend.r05',alternateRoutes['trend.r05']]]) {
  const record=prior.directory.rows.get(id);
  const origins=pointers(await directory.sourceMap(directory.rows.get(id)));
  const {session:archive}=await execute(prior,record,route);
  if(id==='desire.r09') assert.deepEqual(snapshot(archive).history.slice(-4,-2).map(item=>item.event.type),
    ['compared','obligation-released']);
  for(const length of [route.length-3,route.length-2,route.length-1,route.length]) {
    const {session}=await execute(prior,record,route.slice(0,length));
    const restored=await cold(fresh,session);
    const finished=route.slice(length).reduce((s,step)=>submit(s,command,origins,step),restored);
    assert.equal(finished.view().phase,'complete');
    assert.equal(finished.raw,archive.raw,id);
  }
}
console.log(json({older,preserved:71,partials:2,runtimeSha256:directory.catalog.runtimeSha256}));
