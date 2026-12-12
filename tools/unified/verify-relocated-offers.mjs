import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {relocatedOffers} from '../story-migration/relocated-offer-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {primaryRoutes,alternateRoutes,relocationFirst,relocationRevisits,relocationLimits} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacy,candidates]=process.argv.slice(2);
assert(root&&baseline&&legacy&&candidates,'Usage: verify-relocated-offers.mjs BUILD BUILD_91 LEGACY_READER CANDIDATE_DATA');
const from=(dir,file)=>import(pathToFileURL(resolve(dir,file)));
const build=await loadBuild(root), prior=await loadBuild(baseline);
const {directory,read}=build, fresh=directory.consumer;
const world=await from(root,'tools/unified/consumer-core.mjs');
const {createSystemExploration}=await from(root,'dist/system-exploration.mjs');
const old=await from(legacy,'tools/fixed-case/consumer.mjs');
const legacyCommand=(await from(legacy,'dist/v03-adapter.mjs')).buildV03Command;
const {rows}=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url)));
const score=s=>[s.view().revision,s.view().elapsed,s.view().report?.score??s.view().report?.breakdown.total,s.view().report?.endingId];
const progress=({revision,position,phase,elapsed,evidence})=>[revision,position,phase,elapsed,evidence.map(e=>[e.id,e.kind])];
async function cold(make,session) {
  const restored=await make().loadSave(session.raw);
  assert.equal(restored.raw,session.raw);
  assert.deepEqual(restored.view(),session.view());
  assert.deepEqual(restored.reviewField(),session.reviewField());
  return restored;
}

async function verify(id,scores) {
  const row=directory.rows.get(id), mapping=relocatedOffers[id], ledger=rows[id];
  const map=await directory.sourceMap(row), actions=pointers(map), pack=JSON.parse(await read(row.binding.path));
  const bytes=await readFile(join(candidates,map.source.file)), source=JSON.parse(bytes);
  const oldBinding={contract:'legacy-v03',readerVersion:'1',caseId:source.id,configId:source.configId,
    packVersion:source.version,packSha256:sha(bytes),bundleSha256:null,path:map.source.file};
  const readers=[fresh,()=>old.createFixedCaseConsumer({manifest:[oldBinding],readPack:()=>bytes})];
  const start=await Promise.all(readers.map((make,i)=>make().createRun([row.binding,oldBinding][i],7)));
  const escort=id==='trend.r07', {action:move,followup:finish}=mapping.departure;
  const {departure:trace}=map, {entities,fieldwork,negotiation,undertaking}=pack.world;
  const who=escort?'subject':'point-site2-4', to=escort?'site2':'offscene', fromSite=escort?'site0':'site2';
  const target=escort?'point-site0-3':who, handler=escort?target:'point-site2-5';
  const materialIds=['id-a','id-b','schedule'];
  const lookup=path=>path.slice(1).split('/').reduce((obj,key)=>obj[key],source);
  assert.deepEqual([row.cells,row.binding.readerVersion,sha(bytes),digest(pack),row.binding.bundleSha256],
    [mapping.cells,escort?'unified-4':'unified-24',mapping.sha256,row.binding.packSha256,digest({packSha256:digest(pack),sourceMap:map})]);
  assert.deepEqual(map.target,{caseId:pack.id});
  assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length],escort?[11,9,6]:[10,8,6]);
  const original=lookup(trace.action), next=lookup(trace.followup), [offer]=negotiation.offers;
  const fact=original.grant, movedId='relocate:'+target+':'+fact;
  assert.deepEqual(fieldwork.relocations,[{id:fact,at:fromSite,target,actors:[who],to,requires:original.requires??[],
    excludes:['refusal0'],resultFact:fact,cost:1}]);
  assert.deepEqual(offer.basisAction,{actionId:movedId,at:fromSite,target,fact});
  assert.deepEqual([original.id,next.id,lookup(trace.followupRequires),lookup(trace.evidence).source,
    lookup(trace.followEvidence).source,lookup(trace.offer).requires],[move,finish,fact,target,next.target,[next.grant]]);
  assert.deepEqual([lookup(trace.excludes),lookup(trace.followupExcludes)],[['refusal0'],['refusal0']]);
  assert.deepEqual(lookup(trace.refusalExcludes),escort?['leave']:['joint','refusal0','quiet']);
  const entity=id=>entities.find(row=>row.id===id);
  assert.equal(lookup(trace.participants[who]),entity(who).label);
  assert.deepEqual([entity(handler).kind,entity(handler).visualKind,entity(handler).label],['person','ledger',lookup(trace.handler)]);
  assert(!fieldwork.topics.some(t=>t.records.some(f=>[fact,next.grant].includes(f))));
  if(escort) {
    assert.deepEqual([lookup(trace.identityCondition),lookup(trace.destinationSource)],['leave','site2']);
    assert.deepEqual(negotiation.identity.visibleWith,['leave']);
    assert.deepEqual(map.actions['compare:subject:show'].materials.map(lookup),materialIds);
    assert.deepEqual(map.actions['compare:subject:show'].dependencies.map(lookup),['leave']);
  } else {
    assert.deepEqual(undertaking,{id:'joint-signature',subjectOfTransfer:'seal',signer:handler,at:'site2',
      requires:['quiet','seal'],excludes:['refusal0'],receiptFact:'joint',cost:1});
    assert.equal(lookup(map.actions['sign:'+handler].signer),handler);
    assert.equal(entity(handler).evidenceSource,lookup(trace.followEvidence).source);
  }
  const commands=new Map();
  async function walk(route,run=start) {
    const stages=[run];
    for(const name of route) {
      const requests=run.map((s,i)=>{
        const view=s.view();
        return (i?legacyCommand:build.buildV03Command)(view,choose(view,i?new Map():actions,name));
      });
      if(!commands.has(name)) commands.set(name,requests);
      run=await Promise.all(run.map((s,i)=>{
        const next=s.submit(requests[i]);
        assert(next.ok,name+' '+JSON.stringify(next.reason));
        return cold(readers[i],next.session);
      }));
      assert.deepEqual(...run.map(s=>progress(s.view())),name);
      stages.push(run);
    }
    return stages;
  }
  function deny(pair,name,missing=false,hidden=false) {
    for(const [i,s] of pair.entries()) {
      const raw=s.raw, view=s.view(), original=commands.get(name)[i];
      // Use the actual blocked command, including any binding parameters.
      const candidate=view.actions.find(a=>a.id===original.actionId);
      if(hidden) assert.equal(candidate,undefined,name);
      if(missing&&!i) assert.equal(candidate?.enabled,false,name);
      const args=candidate?.args??original.args;
      const result=s.submit({...original,args,revision:view.revision});
      assert(!result.ok&&!result.session,name);
      if(hidden) assert.equal(result.reason.code,'unavailable',name);
      if(missing) assert.equal(result.reason.code,i?'evidenceRequired':'worldConditionRequired',name);
      assert.equal(s.raw,raw);
    }
  }
  const state=pair=>snapshot(pair[0]);
  const route=primaryRoutes[id], routes=[route,alternateRoutes[id],relocationFirst[id],relocationRevisits[id]];
  let main,alternate;
  for(const [i,steps] of routes.entries()) {
    const stages=await walk(steps);
    if(!i) main=stages;
    if(i===1) alternate=stages;
    for(const session of stages.at(-1)) assert.deepEqual(score(session),[steps.length,steps.length-1,scores[i],'agree']);
    const at=name=>steps.indexOf(name)+1;
    const r=at(move), c=at(finish), a=at('agree');
    if(!i) assert.deepEqual([r,c,a,steps.length],escort?[3,10,11,12]:[8,9,10,11]);
    const {history,inventory,actorPositions,consentReceipt,undertakingReceipt}=state(stages.at(-1));
    const moved=state(stages[r]), before=state(stages[r-1]);
    assert.deepEqual([before.actorPositions[who],before.position,moved.position],[fromSite,fromSite,fromSite]);
    assert.deepEqual(moved.actorPositions,{...before.actorPositions,[who]:to});
    assert.equal(actorPositions[handler],fromSite);
    assert.equal(actorPositions.subject,'site2');
    assert.deepEqual(inventory,{});
    assert.deepEqual(history[r-1].event,{type:'relocated',target,variant:fact,from:fromSite,to,actors:[who],facts:[fact]});
    assert(!stages[r][0].view().actions.some(action=>action.id.startsWith('raise:')));
    assert(!stages[r][0].view().region.nodes.some(node=>node.id==='offscene'));
    const {event,args}=history[c-1];
    if(escort) {
      assert.deepEqual([event.type,event.at,event.target,args.materialIds],['compared','site2','subject',materialIds]);
      assert(!state(stages[r]).verified);
      assert(stages[c-1][0].view().sceneActors.some(actor=>actor.id==='subject'));
    } else {
      assert.deepEqual(undertakingReceipt,{undertakingId:undertaking.id,signerId:handler,at:'site2',revision:c});
      assert.deepEqual([event.type,event.target,event.facts],['signed',handler,['joint']]);
      if(i===2) assert.equal(state(stages[c]).verified,null);
    }
    assert.equal(state(stages[c]).consentReceipt,null);
    assert.deepEqual([consentReceipt.basisRevision,history[a-1].event.basisRevision,consentReceipt.recipientId],[r,r,'subject']);
    assert.deepEqual(history.slice(-2).map(h=>h.event.type),['agreed','returned']);
    assert.deepEqual(stages[a][0].view().actions.filter(x=>x.enabled).map(x=>x.id),['return:subject']);
    deny(stages[r],move);
    deny(stages[c],finish);
    deny(stages[a-1],'send');
    deny(stages.at(-1),'send');
  }
  const at=name=>route.indexOf(name)+1, r=at(move), c=at(finish), accepted=at('agree');
  if(escort) {
    deny(start,move,true);
    deny(alternate[6],move,true); // Both identity facts and the schedule, no letter.
    deny(alternate[5],'identify',false,true);
    deny((await walk(['identify','open'],main[6])).at(-1),finish,true);
  } else {
    deny(main[r-1],finish,true);
    deny(alternate[6],finish,true);
  }
  const refusal='do-refusal0';
  for(const [pair,time] of [[escort?start:alternate[5],escort?1:6],[main[r-1],escort?3:8]]) {
    const refused=(await walk([refusal],pair)).at(-1);
    assert.equal(state(refused).elapsed,time);
    assert.deepEqual(state(refused).actorPositions,state(pair).actorPositions);
    assert.equal(refused[0].view().evidence.find(f=>f.id==='refusal0').kind,'claim');
    assert.equal(state(refused).consentReceipt,null);
    deny(refused,move,false,true);
    deny(refused,finish,false,true);
    deny(refused,'agree');
    deny(refused,'send');
  }
  deny(main[r],refusal,false,true);
  const limits=relocationLimits(id);
  for(const {path,last} of limits.exhausted) {
    const delayed=(await walk(path)).at(-1), exhausted=(await walk([last],delayed)).at(-1);
    assert.deepEqual([state(exhausted).elapsed,state(exhausted).phase,state(exhausted).history.at(-1).event.type],
      [32,'failed','exhausted']);
    for(const key of ['actorPositions','undertakingReceipt','evidence','consentReceipt'])
      assert.deepEqual(state(exhausted)[key],state(delayed)[key]);
    deny(exhausted,'send');
  }
  const boundary=await walk(limits.success);
  for(const session of boundary.at(-1)) assert.deepEqual(score(session),[32,31,60,'agree']);
  const engine=createSystemExploration(pack,{fixedBinding:row.binding});
  function reject(pair,name,edit,args) {
    const s=state(pair), command=commands.get(name)[0];
    edit(s);
    const result=engine.v03Dispatch(s,{...command,revision:s.revision,args:{...command.args,...args}});
    assert(!result.ok&&result.state===s,name);
  }
  reject(main[r-1],move,()=>{},{targetId:'subject'});
  reject(main[c-1],finish,()=>{},{targetId:who===next.target?handler:who});
  reject(main[accepted],'send',()=>{},{targetId:handler});
  if(escort) reject(main[c-1],finish,()=>{},{materialIds:['schedule']});
  reject(main[c-1],'agree',s=>s.evidence.push(next.grant));
  const tamper=[
    s=>{s.actorPositions[who]=fromSite;},
    s=>{s.history[r-1].event.type='researched';},
    s=>{s.history[r-1].event.actors=[];},
    s=>{s.history[r-1].event.to=fromSite;},
    s=>{s.history[r-1].args.targetId=handler===target?who:handler;},
    s=>{s.history[c-1].event.type='researched';},
    s=>{s.evidence.push('refusal0');},
  ];
  if(escort) tamper.push(s=>{s.history[c-1].args.materialIds=['schedule'];});
  else tamper.push(s=>{s.undertakingReceipt.signerId='subject';},s=>{s.history[c-1].event.target='subject';});
  for(const edit of tamper) reject(main[accepted-1],'agree',edit);
  tamper.push(s=>{s.consentReceipt.basisRevision--;},s=>{s.history[accepted-1].event.basisRevision--;});
  for(const edit of tamper) {
    reject(main[accepted],'send',edit);
    const forged=JSON.parse(main[accepted][0].raw);
    edit(forged.state);
    await assert.rejects(fresh().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
  }
  for(const [i,s] of main[accepted].entries()) {
    for(const edit of [s=>s.history.splice(r-1,1),s=>s.evidence.push('refusal0')]) {
      const forged=JSON.parse(s.raw);
      edit(forged.state);
      await assert.rejects(readers[i]().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
    }
  }
  const legacyOnWorld=old.createFixedCaseConsumer({manifest:[row.binding],readPack:()=>read(row.binding.path)});
  const worldOnLegacy=world.createFixedCaseConsumer({manifest:[oldBinding],readPack:()=>bytes,sha256:sha});
  await assert.rejects(legacyOnWorld.loadSave(main[r][0].raw),{code:'unsupported-reader'});
  await assert.rejects(worldOnLegacy.loadSave(main[r][1].raw),{code:'unsupported-reader'});
  for(const key of ['readerVersion','packSha256']) {
    const forged=JSON.parse(main[r][0].raw);
    forged.binding[key]=key==='readerVersion'?'unified-22':'0'.repeat(64);
    await assert.rejects(fresh().loadSave(JSON.stringify(forged)),{code:'pack-not-registered'});
  }

  function fixture(pack,map,readerVersion=world.readerVersionForPack(pack)) {
    const bytes=Buffer.from(json(pack)),packSha256=sha(bytes);
    const binding={...row.binding,readerVersion,packSha256,bundleSha256:digest({packSha256,sourceMap:map})};
    return {binding,make:()=>world.createFixedCaseConsumer({manifest:[binding],readPack:()=>bytes,sha256:sha})};
  }
  const previousReader=await from(baseline,'tools/unified/consumer-core.mjs');
  const parent=previousReader.createFixedCaseConsumer({manifest:[row.binding],readPack:()=>read(row.binding.path),sha256:sha});
  if(escort) await cold(()=>parent,main[accepted][0]);
  else {
    await assert.rejects(parent.loadSave(main[r][0].raw),{code:'unsupported-reader'});
    // Reproduce the disabled-but-visible signature with the old contract.
    const weak=structuredClone(pack);
    delete weak.world.undertaking.excludes;
    const control=fixture(weak,map);
    assert.equal(control.binding.readerVersion,'unified-4');
    const priorReader=previousReader.createFixedCaseConsumer({manifest:[control.binding],readPack:()=>Buffer.from(json(weak)),sha256:sha});
    let session=await priorReader.createRun(control.binding,7);
    for(const name of [...route.slice(0,r-1),refusal]) {
      const view=session.view();
      session=session.submit(build.buildV03Command(view,choose(view,actions,name))).session;
    }
    const retained=await cold(control.make,session);
    assert.equal(retained.view().actions.find(a=>a.id==='sign:'+handler)?.enabled,false);
    assert.equal(retained.submit({...commands.get(finish)[0],revision:retained.view().revision}).reason.code,'worldConditionRequired');
    const wrong=fixture(pack,map,'unified-4');
    await assert.rejects(wrong.make().createRun(wrong.binding,7),{code:'pack-reader-mismatch'});
  }

  for(const change of [p=>{p.actions[5].cost=2;},p=>{p.actions[5].visibleWhen.excludes=[];},
    p=>{p.actions[escort?7:6].requires=p.actions[escort?7:6].requires.filter(x=>x!==fact);},
    p=>{p.actions[escort?7:6].visibleWhen.excludes=[];},p=>{p.actions[4].grant=fact;},
    p=>{p.actions[escort?8:7].visibleWhen.excludes=[];},p=>{p.evidence.find(e=>e.id===fact).kind='claim';}]) {
    const altered=structuredClone(source);change(altered);
    const data=Buffer.from(json(altered)),sha256=sha(data);
    assert.throws(()=>compileCandidateComparison(data,id,{...ledger,candidate:{...ledger.candidate,sha256}},
      {...mapping,sha256}),/\/actions\//);
  }
  for(const change of [d=>{delete d.actorSource;},d=>{d.to='site1';},d=>{d.actors=[handler];},
    d=>{d.handlerSource=d.actorSource;},d=>{d.target='subject';}]) {
    const invalid=structuredClone(mapping);
    change(invalid.departure);
    assert.throws(()=>compileCandidateComparison(bytes,id,ledger,invalid),/\/actions\//);
  }
  console.log(id,scores,'old and new routes, refusal visibility, deadlines, relocation and cold replay passed');
}

await verify('trend.r07',[100,96,100,96]);
await verify('despair.r07',[102,100,96,98]);

async function catalogs(build,root) {
  const {openPartialDirectory}=await from(root,'tools/unified/directory.mjs');
  const {slotKey,partialSlotKey}=await from(root,'tools/unified/slots.mjs');
  return [[build.directory.rows,slotKey],[(await openPartialDirectory(build.read)).cases,partialSlotKey]];
}
const before=await catalogs(prior,baseline),after=await catalogs(build,root);
assert.deepEqual(before.map(([entries])=>entries.size),[91,2]);
assert.deepEqual(after.map(([entries])=>entries.size),[93,2]);
for(const id of Object.keys(relocatedOffers)) assert(!prior.directory.rows.has(id));
for(const [index,[entries,key]] of before.entries()) for(const [id,previous] of entries) {
  const [next,keyFor]=after[index],current=next.get(id);
  assert.deepEqual({...current,runtimeSha256:null},{...previous,runtimeSha256:null},id);
  assert.equal(keyFor(current),key(previous));
  for(const path of [previous.binding.path,previous.sourceMap]) assert.deepEqual(await read(path),await prior.read(path));
}
const older=['cult.r07','fall.r07','desire.r07','triumph.r06','triumph.r07','reform.r12','fall.r05'];
for(const id of older) {
  const record=prior.directory.rows.get(id),route=primaryRoutes[id];
  const {session:archive,source}=await execute(prior,record,route);
  for(const offset of [4,3,2,1,0]) {
    const {session}=await execute(prior,record,route.slice(0,route.length-offset));
    let restored=await cold(fresh,session);
    for(const step of route.slice(route.length-offset)) {
      const view=restored.view();
      restored=restored.submit(build.buildV03Command(view,choose(view,source,step))).session;
    }
    assert.equal(restored.raw,archive.raw,id);
  }
}
console.log('91+2 bindings, source maps, slot keys and old saves passed',older);
