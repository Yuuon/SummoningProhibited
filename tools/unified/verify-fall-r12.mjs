import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {fallR12Mappings} from '../story-migration/fall-r12-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {alternateRoutes,primaryRoutes} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacyRoot,data]=process.argv.slice(2);
assert(root&&baseline&&legacyRoot&&data,'Usage: node tools/unified/verify-fall-r12.mjs BUILD_57 BUILD_56 LEGACY_READER CANDIDATE_DATA');
const from=(dir,path)=>import(pathToFileURL(resolve(dir,path)));
const [build,prior]=await Promise.all([loadBuild(root),loadBuild(baseline)]);
const {directory,read,buildV03Command:command}=build;
const {createFixedCaseConsumer:consumer,readerVersionForPack}=await from(root,'tools/unified/consumer-core.mjs');
const {openPartialDirectory}=await from(root,'tools/unified/directory.mjs');
const {openPartialDirectory:openOldPartial}=await from(baseline,'tools/unified/directory.mjs');
const {slotKey,partialSlotKey}=await from(root,'tools/unified/slots.mjs');
const {slotKey:oldSlot,partialSlotKey:oldPartialSlot}=await from(baseline,'tools/unified/slots.mjs');
const {createFixedCaseConsumer:legacyConsumer}=await from(legacyRoot,'tools/fixed-case/consumer.mjs');
const {buildV03Command:oldCommand}=await from(legacyRoot,'dist/v03-adapter.mjs');
const rowId='fall.r12', row=directory.rows.get(rowId), map=await directory.sourceMap(row);
const oldBytes=await readFile(join(data,map.source.file)), source=JSON.parse(oldBytes), bytes=await read(row.binding.path);
const pack=JSON.parse(bytes), rule=pack.world.publicDisclosure, mapping=fallR12Mappings[rowId];
const ledger=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url))).rows[rowId];
const ids=new Map([...pointers(map)].map(([id,entry])=>[entry.id,id]));
const oldBinding={contract:'legacy-v03',readerVersion:'1',bundleSha256:null,caseId:source.id,
  configId:source.configId,packVersion:source.version,packSha256:sha(oldBytes),path:map.source.file};
const old=()=>legacyConsumer({manifest:[oldBinding],readPack:()=>oldBytes}), fresh=directory.consumer;
const pointer=(object,path)=>path.slice(1).split('/').reduce((value,key)=>value?.[key],object);
const status=session=>['position','phase','revision','elapsed'].map(key=>session.view()[key]);
const evidence=session=>session.view().evidence.map(({id,kind})=>[id,kind]);
const last=session=>snapshot(session).history.at(-1).event;
const record=session=>snapshot(session).publicDisclosureState[rule.recordId];
const result=session=>[session.view().revision,session.view().elapsed,session.view().report?.score??session.view().report?.breakdown.total,
  session.view().report?.endingId];
const words=s=>s.split(' ');

function step(session,builder,id) {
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
  const result=session.submit({...original,revision:session.view().revision,args});
  assert.equal(result.ok,false,original.actionId);
  assert.equal(result.session,undefined);
  assert.equal(session.raw,raw);
  if(code) assert.equal(result.reason.code,code,original.actionId);
}
async function cold(make,session) {
  const restored=await make().loadSave(session.raw);
  assert.equal(restored.raw,session.raw);
  assert.deepEqual(restored.view(),session.view());
  assert.deepEqual(restored.reviewField(),session.reviewField());
  return restored;
}

assert.equal(oldBinding.packSha256,mapping.sha256);
assert.equal(row.binding.readerVersion,'unified-7');
assert.equal(row.binding.packSha256,sha(bytes));
assert.deepEqual([Object.keys(map.actions).length,Object.keys(map.edges).length,pack.story.nodes.length],[14,6,12]);
assert.deepEqual(ledger.candidate.agreements,['accept','agree']);
assert.deepEqual(pack.evaluation.best,{basis:'voluntary',offers:['agree','accept'],timeWeight:2});
for(const [i,action] of source.actions.entries()) assert.equal(map.actions[ids.get(action.id)].path,'/actions/'+i);
for(const [i,edge] of source.edges.entries()) assert.equal(map.edges[ids.get(edge.id)].path,'/edges/'+i);
for(const [method,stage] of [['file',rule.file],...Object.entries(rule.resolutions)]) {
  const entry=map.actions[ids.get(stage.sourceAction)];
  assert.deepEqual(pointer(pack,entry.worldRule),stage);
  assert.equal(pointer(source,entry.recordId),rule.recordId);
  for(const [field,origin] of [['sourceAction','sourceAction'],['at','at'],['target','target'],['excludes','excludes'],
    ['cost','cost'],['resultFact','result'],['resultSource','resultSource']]) assert.deepEqual(stage[field],pointer(source,entry[origin]));
  for(const [i,input] of stage.inputs.entries()) {
    const trace=entry.inputs[i];
    assert.deepEqual([trace.actionId,pointer(source,trace.requires),pointer(source,trace.grant),pointer(source,trace.source)],
      [input.actionId,input.fact,input.fact,input.source]);
    if(input.source==='subject') assert.deepEqual([pointer(source,trace.identity),pointer(source,trace.opening)],[true,'open']);
  }
  if(method!=='file') assert.equal(stage.inputs[0].actionId,ids.get('do-file'));
}
for(const [id,method] of [['agree','public'],['accept','hearing']]) {
  assert.equal(map.agreements[id],'/fieldNegotiation/agreements/'+id);
  assert.deepEqual(pointer(pack,map.actions[ids.get(id)].resolution),rule.resolutions[method]);
  const offer=pack.world.negotiation.offers.find(offer=>offer.id===id);
  assert.deepEqual([offer.disclosureResolution,offer.requires],[method,[rule.resolutions[method].resultFact]]);
}
const reordered={...ledger,candidate:{...ledger.candidate,agreements:['agree','accept']}};
const again=compileCandidateComparison(oldBytes,rowId,reordered,{...mapping,actions:[...mapping.actions].reverse()});
assert.deepEqual(again.pack,pack);
assert.deepEqual(again.sourceMap,map);

const start=await fresh().createRun(row.binding,7), oldStart=await old().createRun(oldBinding,7);
const loadPair=pair=>Promise.all([cold(fresh,pair[0]),cold(old,pair[1])]);
function play(route,pair=[start,oldStart]) {
  let [world,legacy]=pair;
  for(const id of route) {
    world=step(world,command,ids.get(id));
    legacy=step(legacy,oldCommand,id);
    assert.deepEqual(status(world),status(legacy),id);
    assert.deepEqual(evidence(world),evidence(legacy),id);
  }
  return [world,legacy];
}
const main=primaryRoutes[rowId], prefix=main.slice(0,10);
const beforeFile=await loadPair(play(prefix.slice(0,-1)));
const filed=await loadPair(play(['do-file'],beforeFile));
assert.deepEqual(record(filed[0]).file.inputs.map(({fact,revision,openedRevision})=>[fact,revision,openedRevision]),
  [['statement',8,7],['proof',9,undefined]]);
assert.equal(record(filed[0]).file.revision,10);
assert.deepEqual([record(filed[0]).public,record(filed[0]).hearing],[null,null]);
const openSide=await loadPair(play(['go-2-0'],filed));
const atPublic=await loadPair(play(['do-public'],openSide));
const published=await loadPair(play(['go-0-2'],atPublic));
const heard=await loadPair(play(['do-hearing'],filed));
const actions={
  file:request(beforeFile[0],command,ids.get('do-file')), hearing:request(filed[0],command,ids.get('do-hearing')),
  public:request(openSide[0],command,ids.get('do-public')), agree:request(published[0],command,ids.get('agree')),
  accept:request(heard[0],command,ids.get('accept')),
};
for(const blocked of [published,heard]) {
  const path=blocked===published?'public':'hearing';
  const other=path==='public'?'hearing':'public';
  const attempt=path==='public'?blocked:await loadPair(play(['go-2-0'],blocked));
  deny(attempt[0],actions[other],'unavailable');
  deny(attempt[1],request((other==='hearing'?filed:openSide)[1],oldCommand,'do-'+other),'unavailable');
  assert.equal(record(attempt[0])[path].fileRevision,10);
  assert.equal(record(attempt[0])[other],null);
}
deny(heard[0],actions.agree,'worldConditionRequired');
deny(published[0],actions.accept,'worldConditionRequired');
deny(heard[0],actions.accept,'unavailable',{...actions.accept.args,offerId:'agree'});
deny(published[0],actions.agree,'unavailable',{...actions.agree.args,targetId:'point-site2-5'});
deny(beforeFile[0],actions.file,'unavailable',{...actions.file.args,recordId:'other-dossier'});
deny(filed[0],actions.public,'unavailable');
deny(filed[0],actions.file,'alreadyDone');
deny(atPublic[0],actions.public,'alreadyDone');
deny(heard[0],actions.hearing,'alreadyDone');

const withoutStatement=await loadPair(play([...prefix.slice(0,7),'do-proof']));
deny(withoutStatement[0],actions.file,'worldConditionRequired');
deny(withoutStatement[1],request(beforeFile[1],oldCommand,'do-file'),'evidenceRequired');
const withoutProof=await loadPair(play(prefix.slice(0,8)));
deny(withoutProof[0],actions.file,'worldConditionRequired');
deny(withoutProof[1],request(beforeFile[1],oldCommand,'do-file'),'evidenceRequired');
const statement=request(play(prefix.slice(0,7))[0],command,ids.get('do-statement'));
deny(play(prefix.slice(0,6))[0],statement,'unavailable');
deny(play(prefix.slice(0,5))[0],statement,'unavailable');
const refused=await loadPair(play(['do-refusal0'],filed));
assert.deepEqual(status(refused[0]),['site2','explore',11,11]);
assert.deepEqual(record(refused[0]),record(filed[0]));
for(const action of ['file','hearing','public','agree','accept']) deny(refused[0],actions[action],'unavailable');
deny(play(['go-2-0'],refused)[0],actions.public,'unavailable');

const completed={};
for(const [id,method,near,rev,score] of [['agree','public',published,15,94],['accept','hearing',heard,13,98]]) {
  const [consent,legacy]=await loadPair(play([id],near));
  const receipt=consent.view().consentReceipt, resolution=record(consent)[method];
  assert.deepEqual([receipt.recipientId,receipt.offerId,receipt.consent,receipt.revision,receipt.disclosureRecordId,
    receipt.disclosureMethod,receipt.fileRevision,receipt.disclosureRevision],
  ['subject',id,true,rev-1,rule.recordId,method,10,method==='public'?12:11]);
  assert.deepEqual([last(consent).fileRevision,last(consent).disclosureRevision],[10,resolution.revision]);
  const send=request(consent,command,ids.get('send'));
  deny(near[0],send,'unavailable');
  deny(refused[0],send,'unavailable');
  deny(consent,send,'unavailable',{...send.args,targetId:'point-site2-5'});
  deny(consent,actions[id],'unavailable');
  const archives=await loadPair(play(['send'],[consent,legacy]));
  assert.deepEqual(archives.map(result),[[rev,rev-1,score,id],[rev,rev-1,score,id]]);
  assert.deepEqual(archives[0].view().report.outcome,source.fieldNegotiation.agreements[id].outcome);
  assert.equal(last(archives[0]).offer,id);
  deny(archives[0],send,'unavailable');
  for(const [key,value] of Object.entries({offerId:id==='agree'?'accept':'agree',fileRevision:9,
    disclosureRevision:10,disclosureMethod:method==='public'?'hearing':'public'})) {
    const forged=JSON.parse(consent.raw);
    forged.state.consentReceipt[key]=value;
    forged.state.history.at(-1).event[key==='offerId'?'offer':key]=value;
    await assert.rejects(fresh().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
  }
  const foreign=JSON.parse(archives[0].raw);
  foreign.binding.bundleSha256='1'.repeat(64);
  await assert.rejects(fresh().loadSave(JSON.stringify(foreign)),{code:'pack-not-registered'});
  completed[id]={receipt,archive:result(archives[0])};
}

const identityFirst=words('go-0-1 do-id-a go-1-2 do-id-b identify open go-2-0 do-draft go-0-2 do-statement do-proof do-file');
const evidenceFirst=words('go-0-2 do-proof go-2-0 do-draft go-0-1 do-id-a go-1-2 do-id-b identify open do-statement do-file');
for(const [route,expected] of [
  [[...identityFirst,...main.slice(10)],[17,16,90,'agree']],
  [[...identityFirst,...alternateRoutes[rowId].slice(10)],[15,14,94,'accept']],
  [[...evidenceFirst,...alternateRoutes[rowId].slice(10)],[15,14,94,'accept']],
]) assert.deepEqual((await loadPair(play(route))).map(result),[expected,expected]);

const expiry={};
for(const [id,stage,checkpoint] of [
  ['do-file','file',beforeFile],['do-public','public',openSide],['do-hearing','hearing',filed],
  ['agree',null,published],['accept',null,heard],
]) {
  const at=checkpoint[0].view().position;
  const [a,b]=source.edges.filter(edge=>edge.from===at).map(({to})=>to);
  const link=(from,to)=>source.edges.find(edge=>edge.from===from&&edge.to===to).id;
  const lap=[link(at,a),link(a,at)], triangle=[link(at,a),link(a,b),link(b,at)];
  for(const elapsed of [30,31]) {
    const delta=elapsed-checkpoint[0].view().elapsed;
    const detour=[...(delta%2?triangle:[]),...Array.from({length:Math.floor(delta/2)-(delta%2)},()=>lap).flat()];
    const before=await loadPair(play(detour,checkpoint));
    assert.equal(before[0].view().elapsed,elapsed);
    const [after,oldAfter]=await loadPair(play([id],before));
    assert.equal(after.view().elapsed,elapsed+1);
    if(elapsed===31) {
      assert.deepEqual([after.view().phase,last(after).type,after.view().consentReceipt],['failed','exhausted',null]);
      assert.deepEqual(evidence(after),evidence(before[0]));
      assert.deepEqual(record(after),record(before[0]));
      assert.equal(snapshot(oldAfter).confrontation?.receipt??null,null);
    } else if(stage) {
      assert(record(after)[stage]);
      assert.equal(after.view().consentReceipt,null);
    } else assert.deepEqual((await loadPair(play(['send'],[after,oldAfter]))).map(result).map(x=>x.slice(1)),[[31,60,id],[31,60,id]]);
  }
  expiry[id]=['31 ok','32 failed'];
}

function fixture(variant) {
  const content=Buffer.from(json(variant));
  const binding={...row.binding,readerVersion:readerVersionForPack(variant),packSha256:sha(content),
    bundleSha256:digest({fixture:sha(content)}),path:'fixture.json'};
  const reader=()=>consumer({manifest:[binding],readPack:()=>content,sha256:sha});
  return {reader,binding};
}
for(const [id,kind,target,output,blocked] of [
  ['other-statement','read','point-site2-4','statement','file'],
  ['early-statement','ask','subject','statement','file'],
  ['fake-file','read','point-site2-5','file','hearing'],
]) {
  const variant=structuredClone(pack);
  variant.world.fieldwork.topics.push({id,target,at:'site2',kind,records:[output],requires:[]});
  const {reader,binding}=fixture(variant);
  if(output==='file') {
    await assert.rejects(reader().createRun(binding,7),{code:'invalid-pack'});
    continue;
  }
  const early=kind==='ask';
  const originalRoute=prefix.slice(0,early?6:-1).filter(action=>action!=='do-statement');
  let state=originalRoute.reduce((state,id)=>step(state,command,ids.get(id)),await reader().createRun(binding,7));
  state=step(state,command,[kind,target,id].join(':'));
  if(early) state=step(step(state,command,ids.get('open')),command,ids.get('do-proof'));
  state=await cold(reader,state);
  assert(evidence(state).some(([id])=>id===output));
  deny(state,actions[blocked],'worldConditionRequired');
  const input=variant.world.publicDisclosure.file.inputs[0];
  input.actionId=[kind,target,id].join(':');
  input.source=target;
  const forged=fixture(variant);
  await assert.rejects(forged.reader().createRun(forged.binding,7),{code:'invalid-pack'});
}
const {publicDisclosure:unused,...neutral}=mapping;
const faux=compileCandidateComparison(oldBytes,rowId,ledger,{...neutral,actions:mapping.actions.map(([verb,id])=>
  ['fileDisclosureDossier','publishDossier','verifyDossierHearing'].includes(verb)?['read',id]:[verb,id])});
const fauxIds=new Map([...pointers(faux.sourceMap)].map(([id,entry])=>[entry.id,id]));
const fake=fixture(faux.pack);
const pretense=main.reduce((state,id)=>step(state,command,fauxIds.get(id)),await fake.reader().createRun(fake.binding,7));
assert.deepEqual(result(await cold(fake.reader,pretense)),[15,14,94,'agree']);
const rebinding=JSON.parse(pretense.raw);
rebinding.binding=start.binding;
rebinding.state.publicDisclosureState=snapshot(published[0]).publicDisclosureState;
await assert.rejects(fresh().loadSave(JSON.stringify(rebinding)),{code:'invalid-save-state'});
for(const config of [{offers:[]},{offers:['agree','agree']},{offers:['agree','unknown']},{offers:['agree','accept'],offer:'agree'}]) {
  const invalid=fixture({...pack,evaluation:{...pack.evaluation,best:{basis:'voluntary',...config}}});
  await assert.rejects(invalid.reader().createRun(invalid.binding,7),{code:'invalid-pack'});
}

const [partial,oldPartial]=await Promise.all([openPartialDirectory(read),openOldPartial(prior.read)]);
assert.deepEqual([prior.directory.rows.size,directory.rows.size,oldPartial.cases.size,partial.cases.size],[56,57,2,2]);
assert.deepEqual([...directory.rows.keys()].filter(id=>!prior.directory.rows.has(id)),[rowId]);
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
  const before=await oldPartial.consumer().createRun(previous.binding,previous.seed);
  const first=before.view().actions.find(option=>option.enabled&&option.id.startsWith('read:'));
  await cold(partial.consumer,step(before,command,first.id));
}
for(const [id,disclosure,basis] of [['outsider.r12',9,10],['cult.r12',6,8],['triumph.r11',10,10]]) {
  const {session}=await execute(prior,prior.directory.rows.get(id),primaryRoutes[id]);
  const restored=await cold(fresh,session);
  assert.deepEqual(result(restored),[12,11,100,'agree']);
  assert.deepEqual([restored.view().consentReceipt.disclosureRevision,restored.view().consentReceipt.disclosureBasisRevision],
    [disclosure,basis]);
}
const royal='royal-mandate.r10';
for(const [route,score] of [[primaryRoutes[royal],104],[alternateRoutes[royal],84]]) {
  const {session}=await execute(prior,prior.directory.rows.get(royal),route);
  const restored=await cold(fresh,session);
  assert.deepEqual(result(restored).slice(1,3),[9,score]);
  assert.deepEqual(restored.view().consentReceipt.actionBasis.map(item=>item.revision),[score===104?4:7,8]);
}
const desire='desire.r04', shelter=primaryRoutes[desire];
const transfer=[...shelter.slice(0,-6),'market-rent-office','read-head-lease','verify-surety',
  'prepare-transfer','register-transfer','rent-office-market','show-transfer-receipt','return-writer'];
for(const [route,elapsed,score,revision] of [[shelter,19,70,15],[transfer,20,88,17]]) {
  const {session}=await execute(prior,prior.directory.rows.get(desire),route);
  const restored=await cold(fresh,session);
  assert.deepEqual(result(restored).slice(1,3),[elapsed,score]);
  assert.equal(restored.view().consentReceipt.procedureRevision,revision);
}
const lost='lost.r04', lostCase=prior.directory.rows.get(lost);
const fallback=JSON.parse(await read(directory.rows.get(lost).binding.path));
assert(fallback.evaluation.best.facts.length>0&&!fallback.world.negotiation);
const lostSession=(await execute(prior,lostCase,primaryRoutes[lost])).session;
assert.equal((await cold(fresh,lostSession)).view().phase,'complete');

console.log(json({binding:row.binding,sourceMapSha256:row.sourceMapSha256,runtimeSha256:row.runtimeSha256,
  completed,expiry,preserved:56,partials:2,bestFacts:result(lostSession)}));
