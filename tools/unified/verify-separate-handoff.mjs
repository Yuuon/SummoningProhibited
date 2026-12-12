import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {separateHandoffs} from '../story-migration/separate-handoff-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {alternateRoutes,primaryRoutes,uprisingR04OpenFirst} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacyRoot,candidates]=process.argv.slice(2);
assert(root&&baseline&&legacyRoot&&candidates,
  'Usage: node tools/unified/verify-separate-handoff.mjs BUILD_73 BUILD_72 LEGACY_READER CANDIDATE_DATA');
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

const rowId='uprising.r04', mapping=separateHandoffs[rowId], route=primaryRoutes[rowId];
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
    // The main route visits site2 twice via go-1-2. Keep the original revision for each command.
    stages.set(pair[0].view().revision,pair);
  }
  return stages;
}

function fixture(variant,sourceMap=map,version=world.readerVersionForPack(variant)) {
  const buffer=Buffer.from(json(variant)), packSha256=sha(buffer);
  const binding={...row.binding,caseId:variant.id,configId:variant.configId,packVersion:variant.version,
    readerVersion:version,packSha256,bundleSha256:digest({packSha256,sourceMap})};
  return {binding,reader:()=>world.createFixedCaseConsumer({manifest:[binding],readPack:()=>buffer,sha256:sha})};
}

const rule=pack.world.localHandoff, target='point-site1-4', proof=map.localHandoff;
assert.deepEqual([row.cells,row.binding.readerVersion,sha(original),sha(bytes),row.binding.bundleSha256],
  ['AY4:BE4','unified-13',mapping.sha256,row.binding.packSha256,digest({packSha256:sha(bytes),sourceMap:map})]);
assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length],[12,10,6]);
assert.deepEqual(map.target,{caseId:pack.id});
assert.deepEqual([proof.complete,proof.hotspot,proof.result,proof.completionAt,proof.subjectAt],
  ['/actions/8','/hotspots/site1/2','/evidence/6','/actions/8/at','/fieldNegotiation/returnRule/position']);
assert.deepEqual([pointer(source,proof.hotspot).id,pointer(source,proof.completionAt),pointer(source,proof.subjectAt)],
  [target,'site1','site2']);
assert.equal(pointer(source,proof.resultBeat)[1],pointer(source,proof.result).text);
assert.deepEqual([rule.kind,rule.at,rule.completionAt,rule.hotspot,rule.collaborator,rule.ready,rule.dispatchAt],
  ['hotspot','site2','site1',target,undefined,undefined,undefined]);
assert.deepEqual(rule.complete,{fact:'rescue',cost:1,requires:['trap','receive'],excludes:['refusal0']});
assert.deepEqual(pack.world.negotiation.offers[0].requires,['rescue']);
assert.deepEqual(pack.world.refusals[0].requires,['trap']);
assert.deepEqual(pack.world.refusals[0].excludes,['rescue','refusal0']);
assert.deepEqual(pack.world.returnSites,[{at:'site2',policy:'voluntary'}]);
assert.deepEqual(pack.world.inventory,[]);
assert.deepEqual(pack.world.fieldwork.actors,[]);
assert.deepEqual(pack.world.fieldwork.relocations,[]);
const links=new Map([...mapped.values()].map(r=>[r.id,r]));
for(const [i,a] of source.actions.entries()) assert.equal(links.get(a.id).path,'/actions/'+i);
for(const [i,e] of source.edges.entries()) assert.equal(links.get(e.id).path,'/edges/'+i);
for(const i of [4,5,6,7]) {
  const action=source.actions[i], topic=pack.world.fieldwork.topics.find(t=>t.id===action.grant);
  assert.deepEqual([topic.kind,topic.target,topic.at,topic.requires,topic.hideWith,topic.records],
    ['read',action.target,action.at,action.requires??[],['refusal0'],[action.grant]]);
  assert.equal(action.target,source.evidence[i-2].source);
}
assert.deepEqual(source.actions[6].requires,['hospital','road']);
const origins=proof.evidenceInputs.map((entry,i)=>{
  const fact=['trap','receive'][i], at=['site1','site2'][i], target=['point-site1-4','point-site2-3'][i];
  assert.deepEqual([entry.grant,entry.source,entry.requires],
    ['/actions/'+(i+6)+'/grant','/evidence/'+(i+4)+'/source','/actions/8/requires/'+i]);
  assert.deepEqual([pointer(source,entry.grant),pointer(source,entry.requires),pointer(source,entry.source),
    pointer(source,entry.target),pointer(source,entry.at),entry.actionId],[fact,fact,target,target,at,'read:'+target+':'+fact]);
  return {actionId:entry.actionId,fact,at,target};
});

const main=await walk(route), first=await walk(uprisingR04OpenFirst);
const paths=[
  [main,6,8,10,14,94],
  [await walk(alternateRoutes[rowId]),8,4,9,13,96],
  [first,6,10,12,14,94],
];
for(const [steps,trap,receive,finish,time,points] of paths) {
  const [promise]=steps.get('do-receive'), [done]=steps.get('do-rescue'), [agreed]=steps.get('agree');
  assert.equal(snapshot(promise).localHandoffState.complete,null);
  assert(!snapshot(promise).evidence.includes('rescue'));
  const record={ruleId:'rescue-handoff',hotspotId:target,at:'site1',revision:finish,sourceFact:'rescue',
    inputs:origins.map((input,i)=>({...input,revision:[trap,receive][i]}))};
  const state=snapshot(done);
  assert.deepEqual(state.localHandoffState,{complete:record});
  assert.deepEqual(last(done),{type:'local-handoff-completed',target,variant:rule.id,at:'site1',handoff:record,facts:['rescue']});
  assert.deepEqual([state.position,state.verified,state.consentReceipt],['site1',steps===first?'subject':null,null]);
  for(const input of record.inputs) {
    const entry=state.history[input.revision-1];
    assert.equal(entry.id,input.actionId);
    assert.deepEqual(entry.event,{type:'researched',at:input.at,target:input.target,variant:input.fact,facts:[input.fact]});
  }
  assert.deepEqual(last(agreed),{type:'agreed',target:'subject',offer:'agree',handoffRevision:finish});
  assert.deepEqual(snapshot(agreed).consentReceipt,
    {recipientId:'subject',consent:true,revision:time,elapsed:time,offerId:'agree',handoffRevision:finish});
  assert.deepEqual([agreed.view().position,agreed.view().phase,agreed.view().report],['site2','explore',null]);
  assert.deepEqual(steps.get('send').map(score),Array(2).fill([time+1,time,points,'agree']));
  assert.deepEqual(last(steps.get('send')[0]),{type:'returned',target:'subject',basis:'voluntary',offer:'agree'});
}

const req=(id,i=0)=>{
  const pair=main.get(route.indexOf(id));
  return i?request(pair[i],oldAdapter.buildV03Command,new Map(),id):request(pair[i],command,mapped,id);
};
const [prepared]=main.get('go-2-1'), [done]=main.get('do-rescue'), [opened,oldOpened]=main.get('open');
const [agreed]=main.get('agree'), [archived,oldArchive]=main.get('send');
const [promised,oldPromised]=first.get('do-receive');
assert.equal(choose(prepared.view(),mapped,'do-rescue').fieldChoice.category,'inspect');
assert(!promised.view().actions.some(a=>a.id===req('do-rescue').actionId));
deny(promised,req('do-rescue'),'unavailable');
deny(oldPromised,req('do-rescue',1));
deny(promised,req('agree'),'worldConditionRequired');
deny(oldPromised,req('agree',1),'evidenceRequired');
deny(prepared,req('do-rescue'),'unavailable',{...req('do-rescue').args,targetId:'point-site2-3'});
deny(prepared,req('do-rescue'),'unavailable',{...req('do-rescue').args,handoffId:'other'});
deny(done,req('do-rescue'),'alreadyDone');
deny(first.get('do-rescue')[0],req('agree'),'unavailable');
deny(main.get('identify')[0],req('agree'),'unavailable');
deny(opened,req('send'),'unavailable');
deny(agreed,req('send'),'unavailable',{targetId:'point-site2-3'});
deny(archived,req('send'),'unavailable');
for(const [missing,step] of [['do-hospital','do-trap'],['do-road','do-trap'],['do-trap','do-rescue'],['do-receive','do-rescue']]) {
  const steps=route.slice(0,route.indexOf(step)).filter(id=>id!==missing);
  const [session,original]=(await walk(steps)).get(steps.at(-1));
  deny(session,req(step),'worldConditionRequired');
  deny(original,req(step,1),'evidenceRequired');
  assert.equal(snapshot(session).localHandoffState.complete,null);
}

const refusal=request(promised,command,mapped,'do-refusal0');
deny(opened,refusal,'unavailable');
deny(oldOpened,request(oldPromised,oldAdapter.buildV03Command,new Map(),'do-refusal0'));
const noTrap=await walk(uprisingR04OpenFirst.slice(0,10).filter(id=>id!=='do-trap'));
deny(noTrap.get('do-receive')[0],refusal,'worldConditionRequired');
for(const length of [9,10]) {
  const branch=await walk([...uprisingR04OpenFirst.slice(0,length),'do-refusal0','go-2-1']);
  const [refused,oldRefused]=branch.get('do-refusal0');
  assert.deepEqual([refused.view().elapsed,last(refused).type,refused.view().consentReceipt,refused.view().report],
    [length+1,'refused',null,null]);
  for(const id of ['agree','send']) {
    deny(refused,req(id),'unavailable');
    deny(oldRefused,req(id,1));
  }
  const [back,oldBack]=branch.get('go-2-1');
  deny(back,req('do-rescue'),'unavailable');
  deny(oldBack,req('do-rescue',1));
  assert.equal(snapshot(back).localHandoffState.complete,null);
}

// Legal two-edge and three-edge loops preserve the player's site.
for(const id of ['do-trap','do-receive','do-rescue','agree']) {
  const base=main.get(route.indexOf(id));
  const site=base[0].view().position==='site1'?1:2, other=3-site;
  const loop=['go-'+site+'-0','go-0-'+site];
  for(const time of [30,31]) {
    const extra=time-base[0].view().elapsed;
    const steps=[...(extra%2?['go-'+site+'-0','go-0-'+other,'go-'+other+'-'+site]:[]),
      ...Array.from({length:(extra-(extra%2?3:0))/2},()=>loop).flat()];
    const before=(await walk(steps,base)).get(steps.at(-1));
    assert.equal(before[0].view().elapsed,time);
    const after=(await walk([id],before)).get(id);
    if(time===31) {
      assert.deepEqual([after[0].view().phase,after[0].view().elapsed,last(after[0]).type,after[0].view().consentReceipt],
        ['failed',32,'exhausted',null]);
      assert.deepEqual(snapshot(after[0]).localHandoffState,snapshot(before[0]).localHandoffState);
      assert.deepEqual(after[0].view().evidence,before[0].view().evidence);
      deny(after[0],req('send'));
    } else {
      assert.equal(after[0].view().elapsed,31);
      if(id==='do-rescue') assert.equal(snapshot(after[0]).localHandoffState.complete.revision,31);
      if(id==='agree') for(const session of (await walk(['send'],after)).get('send'))
        assert.deepEqual([session.view().elapsed,session.view().phase],[31,'complete']);
    }
  }
}

const runtime=createSystemExploration(pack);
function rejectForged(session,id,mutate) {
  const state=snapshot(session);
  mutate(state);
  const outcome=runtime.v03Dispatch(state,{...req(id),revision:state.revision});
  assert(!outcome.ok&&outcome.state===state,id);
}
rejectForged(promised,'agree',s=>s.evidence.push('rescue'));
rejectForged(prepared,'do-rescue',s=>{s.position='site2';});
rejectForged(opened,'agree',s=>{s.position='site1';});
rejectForged(agreed,'send',s=>{s.position='site1';});
const sources=[
  s=>{s.history[5].id='read:point-site1-3:road';},
  s=>{s.history[5].event.at='site2';},
  s=>{s.history[7].event.target=target;},
  s=>{s.history[7].event.facts=['trap'];},
];
const handoff=[
  s=>{s.localHandoffState.complete=null;},
  s=>{s.localHandoffState.complete.at='site2';},
  s=>{s.localHandoffState.complete.inputs[0].revision--;},
  s=>{s.localHandoffState.complete.inputs[1].revision=6;},
  s=>{s.history[9].event.type='researched';},
  s=>{s.history[9].event.at='site2';},
];
for(const mutate of sources) rejectForged(prepared,'do-rescue',mutate);
for(const mutate of [...sources,...handoff]) rejectForged(opened,'agree',mutate);
for(const mutate of [...sources,...handoff,s=>{s.consentReceipt.handoffRevision--;},s=>{s.history[13].event.handoffRevision--;}]) {
  rejectForged(agreed,'send',mutate);
  const bad=JSON.parse(archived.raw);
  mutate(bad.state);
  await assert.rejects(fresh().loadSave(JSON.stringify(bad)),{code:'invalid-save-state'});
}
for(const index of [1,4]) {
  const bad=JSON.parse(archived.raw);
  bad.state.history[index].event.facts=[];
  await assert.rejects(fresh().loadSave(JSON.stringify(bad)),{code:'invalid-save-state'});
}
await assert.rejects(fresh().loadSave(oldArchive.raw),{code:'unsupported-reader'});
const priorVersion=fixture(pack,map,'unified-11');
await assert.rejects(priorVersion.reader().createRun(priorVersion.binding,7),{code:'pack-reader-mismatch'});
for(const change of [{completionAt:undefined},{completionAt:'site2'},{completionAt:'site0'},{hotspot:'point-site2-3'},
  {dispatchAt:'site1'},{evidenceInputs:['trap','trap']},{evidenceInputs:['trap','road']}])
  assert.throws(()=>compileCandidateComparison(original,rowId,ledger[rowId],
    {...mapping,localHandoff:{...mapping.localHandoff,...change}}),/\/actions\/8/);
for(const mutate of [
  w=>{w.localHandoff.completionAt='site2';},
  w=>{w.localHandoff.completionAt='site0';},
  w=>{w.localHandoff.at='site1';},
  w=>{w.localHandoff.dispatchAt='site1';},
  w=>{w.localHandoff.evidenceInputs[0].actionId=origins[1].actionId;},
  w=>{w.fieldwork.topics.push({kind:'read',at:'site1',target,id:'rescue',records:['rescue']});},
]) {
  const variant=structuredClone(pack);
  mutate(variant.world);
  const invalid=fixture(variant);
  await assert.rejects(invalid.reader().createRun(invalid.binding,7),{code:'invalid-pack'});
}

const {localHandoff,...plain}=mapping;
const weak=compileCandidateComparison(original,rowId,ledger[rowId],{...plain,
  actions:mapping.actions.map(([verb,id])=>[id==='do-rescue'?'read':verb,id])});
const weaker=fixture(weak.pack,weak.sourceMap);
for(const steps of [route,alternateRoutes[rowId],uprisingR04OpenFirst]) {
  const sameScore=steps.reduce((s,id)=>submit(s,command,pointers(weak.sourceMap),id),
    await weaker.reader().createRun(weaker.binding,7));
  assert.deepEqual(score(await cold(weaker.reader,sameScore)),steps===alternateRoutes[rowId]?[14,13,96,'agree']:score(archived));
  const rebound=JSON.parse(sameScore.raw);
  const entry=rebound.state.history[steps.indexOf('do-rescue')];
  assert.deepEqual([entry.event.type,entry.event.facts,rebound.state.localHandoffState],['researched',['rescue'],undefined]);
  assert.equal(rebound.state.consentReceipt.handoffRevision,undefined);
  rebound.binding=row.binding;
  await assert.rejects(fresh().loadSave(JSON.stringify(rebound)),{code:'invalid-save-state'});
}
console.log(json({rowId,score:score(archived),record:snapshot(done).localHandoffState.complete,
  binding:row.binding,sourceMapSha256:row.sourceMapSha256}));

const [partial,oldPartial]=await Promise.all([directoryModule.openPartialDirectory(read),priorDirectoryModule.openPartialDirectory(prior.read)]);
assert.deepEqual([prior.directory.rows.size,directory.rows.size,oldPartial.cases.size,partial.cases.size],[72,73,2,2]);
assert.deepEqual([...directory.rows.keys()].filter(id=>!prior.directory.rows.has(id)).sort(),['uprising.r04']);
const changed=Object.entries(directory.fingerprints.runtime)
  .filter(([id,digest])=>prior.directory.fingerprints.runtime[id]!==digest).map(([id])=>id).sort();
assert.deepEqual(changed,['dist/world-local-handoff.mjs','tools/unified/consumer-core.mjs','tools/unified/rows.mjs']);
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
const older=['lost.r07','cult.r10','uprising.r06','despair.r09','pursuit.r06','despair.r12','pursuit.r12'];
for(const id of older) {
  const record=prior.directory.rows.get(id), route=primaryRoutes[id];
  const origins=pointers(await directory.sourceMap(directory.rows.get(id)));
  const {session:archive}=await execute(prior,record,route);
  for(const length of [route.length-5,route.length-2,route.length-1,route.length]) {
    const {session}=await execute(prior,record,route.slice(0,length));
    const restored=await cold(fresh,session);
    const finished=route.slice(length).reduce((s,step)=>submit(s,command,origins,step),restored);
    assert.equal(finished.view().phase,'complete');
    assert.equal(finished.raw,archive.raw,id);
  }
}
console.log(json({older,preserved:72,partials:2,runtimeSha256:directory.catalog.runtimeSha256}));
