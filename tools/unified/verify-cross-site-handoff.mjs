import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {crossSiteHandoff} from '../story-migration/cross-site-handoff-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {crossSiteHandoffRoutes,primaryRoutes} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacyRoot,candidates]=process.argv.slice(2);
assert(root&&baseline&&legacyRoot&&candidates,
  'Usage: node tools/unified/verify-cross-site-handoff.mjs BUILD_67 BUILD_66 LEGACY_READER CANDIDATE_DATA');
const from=(dir,path)=>import(pathToFileURL(resolve(dir,path)));
const [build,prior,world,legacy,oldAdapter,slots,oldSlots,directoryModule,priorDirectoryModule]=await Promise.all([
  loadBuild(root),loadBuild(baseline),from(root,'tools/unified/consumer-core.mjs'),
  from(legacyRoot,'tools/fixed-case/consumer.mjs'),from(legacyRoot,'dist/v03-adapter.mjs'),
  from(root,'tools/unified/slots.mjs'),from(baseline,'tools/unified/slots.mjs'),
  from(root,'tools/unified/directory.mjs'),from(baseline,'tools/unified/directory.mjs'),
]);
const rowId='despair.r09', mapping=crossSiteHandoff[rowId];
const {directory,read,buildV03Command:command}=build;
const row=directory.rows.get(rowId), map=await directory.sourceMap(row);
const bytes=await read(row.binding.path), pack=JSON.parse(bytes);
const mapped=pointers(map), ledger=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url))).rows;
const original=await readFile(join(candidates,map.source.file)), source=JSON.parse(original);
const oldBinding={contract:'legacy-v03',readerVersion:'1',bundleSha256:null,caseId:source.id,configId:source.configId,
  packVersion:source.version,packSha256:sha(original),path:map.source.file};
const fresh=directory.consumer, old=()=>legacy.createFixedCaseConsumer({manifest:[oldBinding],readPack:()=>original});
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

assert.deepEqual([row.cells,row.binding.readerVersion,sha(original),sha(bytes),row.binding.bundleSha256],
  ['AI9:AO9','unified-9',mapping.sha256,row.binding.packSha256,digest({packSha256:sha(bytes),sourceMap:map})]);
assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,pack.world.facts.length,
  Object.keys(map.edges).length,pack.world.negotiation.offers.length],[12,10,8,6,1]);
assert.deepEqual(pack.world.returnSites,[{at:'site2',policy:'voluntary'}]);
assert.deepEqual(pack.world.inventory,[]);
assert(!pack.world.entities.some(({id})=>id==='engineer'));
assert.deepEqual(map.agreements,{agree:'/fieldNegotiation/agreements/agree'});
assert.deepEqual(map.target,{caseId:pack.id});
const actionsBySource=new Map([...mapped.values()].map(record=>[record.id,record.path]));
for(const [i,action] of source.actions.entries()) assert.equal(actionsBySource.get(action.id),'/actions/'+i);
for(const [i,edge] of source.edges.entries()) assert.equal(actionsBySource.get(edge.id),'/edges/'+i);
const rule=pack.world.localHandoff, handoffSource=map.localHandoff, dispatch=handoffSource.dispatch;
assert.deepEqual(rule,{id:'engineer-handoff',at:'site2',dispatchAt:'site0',hotspot:'point-site0-3',
  subject:'subject',collaborator:'engineer',ready:{requires:[],excludes:['refusal0'],fact:'engineer',cost:1},
  complete:{requires:['check','capacity','engineer'],excludes:['refusal0'],fact:'transfer',cost:1},
  evidenceInputs:[{fact:'check',actionId:'read:point-site0-3:check'},{fact:'capacity',actionId:'read:point-site2-3:capacity'}]});
assert.deepEqual([pointer(source,dispatch.action),pointer(source,dispatch.at),pointer(source,dispatch.hotspot),
  pointer(source,dispatch.arrivalFact),pointer(source,dispatch.returnSite),pointer(source,dispatch.destination).id],
['do-engineer',rule.dispatchAt,rule.hotspot,rule.ready.fact,rule.at,rule.at]);
assert.equal(dispatch.arrival,'/evidence/4');
assert.equal(pointer(source,dispatch.arrival).text,pointer(source,dispatch.arrivalBeat)[1]);
assert.equal(pointer(source,handoffSource.readyRequires),rule.ready.fact);
for(const [i,{actionId,requires,at,target,grant,source:origin}] of handoffSource.evidenceInputs.entries()) {
  const input=rule.evidenceInputs[i];
  assert.equal(actionId,input.actionId);
  assert.equal(pointer(source,requires),input.fact);
  assert.equal(pointer(source,grant),input.fact);
  assert.equal(pointer(source,at),i===0?'site0':'site2');
  assert.equal(pointer(source,target),pointer(source,origin));
}

const route=primaryRoutes[rowId], initial=await walk(route);
const {dispatchFirst,dispatchAfterOpening,refusal}=crossSiteHandoffRoutes;
const revisit=[...route.slice(0,-2),'go-2-0','go-0-2','agree','send'];
for(const [steps,expected] of [[route,[12,11,100]],[dispatchFirst,[12,11,100]],[dispatchAfterOpening,[16,15,92]],
  [revisit,[14,13,96]],[['do-brief',...route],[13,12,98]]]) {
  const stages=steps===route?initial:await walk(steps);
  const rev=id=>steps.indexOf(id)+1;
  const [arrived]=stages.get('do-engineer'), [completed]=stages.get('do-transfer'), [consented]=stages.get('agree');
  const ready={ruleId:rule.id,collaboratorId:rule.collaborator,dispatchAt:'site0',at:'site2',hotspotId:rule.hotspot,
    sourceFact:'engineer',revision:rev('do-engineer')};
  assert.deepEqual(snapshot(arrived).localHandoffState,{ready,complete:null});
  assert.equal(arrived.view().position,'site0');
  assert.deepEqual(last(arrived),{type:'collaborator-ready',target:rule.hotspot,at:'site0',
    variant:rule.id,readiness:ready,facts:['engineer']});
  const complete={ruleId:rule.id,subjectId:'subject',collaboratorId:'engineer',at:'site2',
    participants:['investigator','engineer','subject'],readyRevision:rev('do-engineer'),revision:rev('do-transfer'),
    sourceFact:'transfer',evidenceRevisions:{check:rev('do-check'),capacity:rev('do-capacity')}};
  assert.deepEqual(snapshot(completed).localHandoffState,{ready,complete});
  assert.deepEqual(last(completed),{type:'local-handoff-completed',target:'subject',at:'site2',
    variant:rule.id,handoff:complete,facts:['transfer']});
  assert.deepEqual(snapshot(completed).actorPositions,{subject:'site2'});
  assert.equal(completed.view().consentReceipt,null);
  assert.deepEqual([consented.view().consentReceipt.handoffRevision,consented.view().consentReceipt.revision,last(consented).handoffRevision],
    [rev('do-transfer'),rev('agree'),rev('do-transfer')]);
  assert.deepEqual(consented.view().actions.filter(action=>action.enabled).map(({id})=>id),['return:subject']);
  assert.deepEqual(stages.get('send').map(score),Array(2).fill([...expected,'agree']));
  assert.equal(last(stages.get('send')[0]).type,'returned');
}

const req=id=>{
  const index=route.indexOf(id), checkpoint=index?initial.get(route[index-1])[0]:start[0];
  return request(checkpoint,command,mapped,id);
};
const prep=route.slice(0,route.indexOf('do-transfer'));
const [opened]=initial.get('open'), [completed]=initial.get('do-transfer'), [consented]=initial.get('agree');
const [archived,oldArchive]=initial.get('send');
deny(start[0],req('do-transfer'),'unavailable');
deny(opened,req('do-engineer'),'unavailable');
deny(initial.get('do-engineer')[0],req('do-engineer'),'alreadyDone');
deny(initial.get('do-capacity')[0],req('do-transfer'),'unavailable');
deny(initial.get('identify')[0],req('do-transfer'),'unavailable');
deny(opened,req('do-transfer'),'unavailable',{...req('do-transfer').args,collaboratorId:'subject'});
deny(opened,req('agree'),'worldConditionRequired');
deny(completed,req('do-transfer'),'alreadyDone');
deny(completed,req('send'),'unavailable');
deny(consented,req('send'),'unavailable',{targetId:rule.hotspot});
deny(archived,req('send'),'unavailable');
const oldRequest=request(initial.get('open')[1],oldAdapter.buildV03Command,new Map(),'do-transfer');
for(const omitted of ['do-check','do-capacity','do-engineer']) {
  const [world,legacy]=(await walk(prep.filter(id=>id!==omitted))).get('open');
  deny(world,req('do-transfer'),'worldConditionRequired');
  deny(legacy,oldRequest,'evidenceRequired');
}
const lateRefusal=['do-brief',...prep,'do-refusal0'], late=await walk(lateRefusal);
const refusalCommand=request(late.get('open')[0],command,mapped,'do-refusal0');
deny(opened,refusalCommand);
deny((await walk(['do-transfer'],late.get('open'))).get('do-transfer')[0],refusalCommand,'unavailable');
for(const steps of [refusal,lateRefusal]) {
  const denied=(steps===lateRefusal?late:await walk(steps)).get('do-refusal0');
  const [world,legacy]=denied;
  assert.deepEqual([world.view().elapsed,legacy.view().elapsed,last(world).type,world.view().report,world.view().consentReceipt],
    [steps.length,steps.length,'refused',null,null]);
  assert.equal(world.view().evidence.find(({id})=>id==='brief').kind,'claim');
  for(const id of ['do-transfer','agree','send']) deny(world,req(id),'unavailable');
  const [back]=(await walk(['go-2-0'],denied)).get('go-2-0');
  for(const id of ['do-check','do-engineer']) deny(back,req(id),'unavailable');
}
assert.equal(refusal.length,8);
assert.equal(lateRefusal.length,11);

for(const id of ['do-transfer','agree']) {
  const near=initial.get(route[route.indexOf(id)-1]);
  for(const time of [30,31]) {
    const extra=time-near[0].view().elapsed;
    const loop=[...(extra%2?['go-2-0','go-0-1','go-1-2']:[]),
      ...Array.from({length:(extra-(extra%2?3:0))/2},()=>['go-2-0','go-0-2']).flat()];
    const before=(await walk(loop,near)).get(loop.at(-1));
    assert.equal(before[0].view().elapsed,time);
    const after=(await walk([id],before)).get(id);
    if(time===31) {
      assert.deepEqual([after[0].view().elapsed,after[0].view().phase,last(after[0]).type,after[0].view().consentReceipt],
        [32,'failed','exhausted',null]);
      assert.deepEqual(snapshot(after[0]).localHandoffState,snapshot(before[0]).localHandoffState);
      assert.deepEqual(after[0].view().evidence,before[0].view().evidence);
    } else if(id==='agree') {
      for(const session of (await walk(['send'],after)).get('send')) assert.deepEqual([session.view().elapsed,session.view().phase],[31,'complete']);
    } else assert.equal(last(after[0]).type,'local-handoff-completed');
  }
}

const tamper=[
  state=>{state.localHandoffState.ready.dispatchAt='site1';},
  state=>{state.localHandoffState.ready.at='site1';},
  state=>{state.localHandoffState.ready.collaboratorId='subject';},
  state=>{state.localHandoffState.ready.hotspotId='point-site0-2';},
  state=>{state.localHandoffState.complete.readyRevision--;},
  state=>{state.localHandoffState.complete.evidenceRevisions.capacity=2;},
  state=>{state.history[1].event.target='point-site0-2';},
  state=>{state.history[6].event.facts=[];},
  state=>{state.history[2].event.type='researched';state.localHandoffState.ready=null;},
  state=>{state.history[9].event.type='researched';state.localHandoffState.complete=null;},
  state=>{state.consentReceipt.handoffRevision--;},
];
for(const mutate of tamper) {
  const bad=JSON.parse(archived.raw);
  mutate(bad.state);
  await assert.rejects(fresh().loadSave(JSON.stringify(bad)),{code:'invalid-save-state'});
}
await assert.rejects(fresh().loadSave(oldArchive.raw),{code:'unsupported-reader'});
const differentVersion=JSON.parse(archived.raw);
differentVersion.binding.readerVersion='unified-1';
await assert.rejects(fresh().loadSave(JSON.stringify(differentVersion)),{code:'pack-not-registered'});

function fixture(variant,sourceMap=map,version=world.readerVersionForPack(variant)) {
  const buffer=Buffer.from(json(variant)), packSha256=sha(buffer);
  const binding={...row.binding,readerVersion:version,packSha256,bundleSha256:digest({packSha256,sourceMap})};
  return {binding,reader:()=>world.createFixedCaseConsumer({manifest:[binding],readPack:()=>buffer,sha256:sha})};
}
const wrongReader=fixture(pack,map,'unified-1');
await assert.rejects(wrongReader.reader().createRun(wrongReader.binding,7),{code:'pack-reader-mismatch'});
for(const mutate of [
  p=>{p.world.localHandoff.dispatchAt='site1';},
  p=>{p.world.localHandoff.dispatchAt=p.world.localHandoff.at;},
  p=>{p.world.localHandoff.evidenceInputs[1].actionId='read:point-site0-3:check';},
  p=>{p.world.localHandoff.evidenceInputs[1]=p.world.localHandoff.evidenceInputs[0];},
  p=>{p.world.entities.find(({id})=>id===rule.hotspot).records=['engineer'];},
  p=>{p.world.fieldwork.topics.push({kind:'read',at:'site2',target:'point-site2-3',id:'transfer',records:['transfer']});},
]) {
  const variant=structuredClone(pack);
  mutate(variant);
  const invalid=fixture(variant);
  await assert.rejects(invalid.reader().createRun(invalid.binding,7),{code:'invalid-pack'});
}
for(const change of [
  {dispatch:{...mapping.localHandoff.dispatch,destination:'site1'}},
  {dispatch:{...mapping.localHandoff.dispatch,arrivalFact:'check'}},
  {evidenceInputs:['check','engineer']},
]) assert.throws(()=>compileCandidateComparison(original,rowId,ledger[rowId],{...mapping,localHandoff:{...mapping.localHandoff,...change}}),
  /despair\.r09\/actions\/[78]/);

const {localHandoff,...plain}=mapping;
const fake=compileCandidateComparison(original,rowId,ledger[rowId],{...plain,actions:mapping.actions.map(([verb,id])=>
  [id==='do-engineer'?'read':id==='do-transfer'?'ask':verb,id])});
const weaker=fixture(fake.pack,fake.sourceMap);
const sameScore=route.reduce((session,id)=>submit(session,command,pointers(fake.sourceMap),id),
  await weaker.reader().createRun(weaker.binding,7));
assert.deepEqual(score(await cold(weaker.reader,sameScore)),score(archived));
assert.equal(snapshot(sameScore).localHandoffState,undefined);
assert.equal(snapshot(sameScore).history[2].event.type,'researched');
assert.equal(snapshot(sameScore).history[9].event.type,'researched');
const rebound=JSON.parse(sameScore.raw);
rebound.binding=row.binding;
await assert.rejects(fresh().loadSave(JSON.stringify(rebound)),{code:'invalid-save-state'});

const [partial,oldPartial]=await Promise.all([directoryModule.openPartialDirectory(read),priorDirectoryModule.openPartialDirectory(prior.read)]);
assert.deepEqual([prior.directory.rows.size,directory.rows.size,oldPartial.cases.size,partial.cases.size],[66,67,2,2]);
assert.deepEqual([...directory.rows.keys()].filter(id=>!prior.directory.rows.has(id)),[rowId]);
const changed=Object.entries(directory.fingerprints.runtime)
  .filter(([id,digest])=>prior.directory.fingerprints.runtime[id]!==digest).map(([id])=>id).sort();
assert.deepEqual(changed,['dist/system-exploration.mjs','dist/world-local-handoff.mjs','tools/unified/consumer-core.mjs','tools/unified/rows.mjs']);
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
const older=['lost.r07','cult.r10','uprising.r06','despair.r04','despair.r06'];
for(const id of older) {
  const record=prior.directory.rows.get(id);
  for(const steps of [primaryRoutes[id].slice(0,-1),primaryRoutes[id]]) {
    const {session}=await execute(prior,record,steps);
    const newSession=await cold(fresh,session);
    assert.deepEqual(snapshot(newSession).localHandoffState,snapshot(session).localHandoffState);
    assert.deepEqual(snapshot(newSession).reliefRecords,snapshot(session).reliefRecords);
  }
}
console.log(json({row:rowId,main:score(archived),records:snapshot(archived).localHandoffState,older,preserved:66,partials:2,
  binding:row.binding,sourceMapSha256:row.sourceMapSha256,runtimeSha256:directory.catalog.runtimeSha256}));
