import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {hotspotHandoffs} from '../story-migration/hotspot-handoff-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {alternateRoutes,primaryRoutes} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacyRoot,candidates]=process.argv.slice(2);
assert(root&&baseline&&legacyRoot&&candidates,
  'Usage: node tools/unified/verify-hotspot-handoff.mjs BUILD_71 BUILD_69 LEGACY_READER CANDIDATE_DATA');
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

for(const [rowId,mapping] of Object.entries(hotspotHandoffs)) {
  const pursuit=rowId==='pursuit.r06', finish=pursuit?'do-transfer':'do-receive';
  const route=primaryRoutes[rowId], prep=route.slice(0,5);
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

  const rule=pack.world.localHandoff, target='point-site1-3', result=pursuit?'transfer':'receive';
  const inputs=pursuit?['person','proof']:['survey','capacity'];
  assert.deepEqual([row.cells,row.binding.readerVersion,sha(original),sha(bytes),row.binding.bundleSha256],
    [mapping.cells,'unified-11',mapping.sha256,row.binding.packSha256,digest({packSha256:sha(bytes),sourceMap:map})]);
  assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length,
    pack.world.negotiation.offers.length],[10,8,2,1]);
  assert.deepEqual(map.target,{caseId:pack.id});
  assert.deepEqual(pack.world.inventory,[]);
  assert.deepEqual(pack.world.fieldwork.actors,[]);
  assert.deepEqual(pack.world.fieldwork.relocations,[]);
  assert.equal(rule.collaborator,undefined);
  assert.deepEqual(pack.world.returnSites,[{at:'site1',policy:'voluntary'}]);
  assert.deepEqual(map.agreements,{agree:'/fieldNegotiation/agreements/agree'});
  const links=new Map([...mapped.values()].map(r=>[r.id,r]));
  for(const [i,a] of source.actions.entries()) assert.equal(links.get(a.id).path,'/actions/'+i);
  for(const [i,e] of source.edges.entries()) assert.equal(links.get(e.id).path,'/edges/'+i);
  const proof=map.localHandoff, action=pointer(source,proof.complete);
  assert.deepEqual([proof.complete,proof.result,action.id,action.at,action.target,action.category,action.cost,action.requires],
    ['/actions/6','/evidence/4',finish,'site1',target,'inspect',1,inputs]);
  assert.equal(pointer(source,proof.hotspot).id,target);
  assert.equal(pointer(source,proof.resultBeat)[1],pointer(source,proof.result).text);
  assert.deepEqual(rule.complete,{fact:result,cost:1,requires:inputs,excludes:['refusal0']});
  assert.deepEqual(pack.world.refusals[0].excludes,[result,'refusal0']);
  const origins=proof.evidenceInputs.map((entry,i)=>{
    const index=pursuit?5-i:4+i, fact=inputs[i];
    assert.deepEqual([entry.grant,entry.source,entry.requires],
      ['/actions/'+index+'/grant','/evidence/'+(index-2)+'/source','/actions/6/requires/'+i]);
    const at=pointer(source,entry.at), target=pointer(source,entry.target);
    assert.deepEqual([pointer(source,entry.grant),pointer(source,entry.requires),pointer(source,entry.source),entry.actionId],
      [fact,fact,target,'read:'+target+':'+fact]);
    return {actionId:entry.actionId,fact,at,target};
  });
  assert.equal(new Set(origins.map(input=>input.target)).size,2);
  const main=await walk(route), loops=['go-1-0','go-0-1'];
  const revisit=[...prep,finish,...loops,...route.slice(6)];
  for(const [steps,time,points] of [[route,9,104],[alternateRoutes[rowId],pursuit?9:11,pursuit?104:100],[revisit,11,100]]) {
    const stages=steps===route?main:await walk(steps);
    const rev=id=>steps.indexOf(id)+1;
    const [done]=stages.get(finish), [agreed]=stages.get('agree'), state=snapshot(done);
    const record={ruleId:rule.id,hotspotId:target,at:'site1',revision:rev(finish),sourceFact:result,
      inputs:origins.map(input=>({...input,revision:rev('do-'+input.fact)}))};
    assert.deepEqual(state.localHandoffState,{complete:record});
    assert.deepEqual(last(done),{type:'local-handoff-completed',target,variant:rule.id,at:'site1',handoff:record,facts:[result]});
    for(const input of record.inputs) {
      const {id,event}=state.history[input.revision-1];
      assert.equal(id,input.actionId);
      assert.deepEqual(event,{type:'researched',at:input.at,target:input.target,variant:input.fact,facts:[input.fact]});
    }
    assert.deepEqual([state.verified,state.consentReceipt,done.view().phase],[rev(finish)<rev('identify')?null:'subject',null,'explore']);
    assert(!done.view().actions.some(a=>a.id==='raise:subject:refusal0'));
    const receipt=agreed.view().consentReceipt;
    assert.deepEqual([receipt.recipientId,receipt.consent,receipt.revision,receipt.handoffRevision,
      last(agreed).handoffRevision,agreed.view().report,agreed.view().elapsed],
      ['subject',true,rev('agree'),rev(finish),rev(finish),null,time]);
    assert.deepEqual(stages.get('send').map(score),Array(2).fill([time+1,time,points,'agree']));
    assert.deepEqual(last(stages.get('send')[0]),{type:'returned',target:'subject',basis:'voluntary',offer:'agree'});
  }

  const req=(id,i=0)=>{
    const index=route.indexOf(id), checkpoint=index?main.get(route[index-1]):start;
    return i?request(checkpoint[i],oldAdapter.buildV03Command,new Map(),id):request(checkpoint[i],command,mapped,id);
  };
  const [prepared]=main.get(prep.at(-1)), [done]=main.get(finish), [opened]=main.get('open'),
    [consented]=main.get('agree'), [archived,oldArchive]=main.get('send');
  const option=choose(prepared.view(),mapped,finish);
  assert.equal(option.fieldChoice.category,'inspect');
  assert(prepared.view().hotspots.some(h=>h.id===target&&h.actions.includes(option.id)));
  deny(start[0],req(finish),'unavailable');
  deny((await walk(['go-1-0'],main.get(prep.at(-1)))).get('go-1-0')[0],req(finish),'unavailable');
  deny(prepared,req(finish),'unavailable',{...req(finish).args,targetId:'subject'});
  deny(prepared,req(finish),'unavailable',{...req(finish).args,handoffId:'other'});
  deny(done,req(finish),'alreadyDone');
  deny(done,req('agree'),'unavailable');
  deny(main.get('identify')[0],req('agree'),'unavailable');
  deny(opened,req('send'),'unavailable');
  deny(consented,req('send'),'unavailable',{targetId:target});
  deny(archived,req('send'),'unavailable');
  for(const missing of inputs) {
    const partial=prep.filter(id=>id!=='do-'+missing);
    const [current,original]=(await walk(partial)).get(partial.at(-1));
    deny(current,req(finish),'worldConditionRequired');
    deny(original,req(finish,1),'evidenceRequired');
    assert.equal(snapshot(current).localHandoffState.complete,null);
  }

  const denied=await walk([...prep,'identify','open','do-refusal0']);
  const [before,oldBefore]=denied.get('open'), [refused,oldRefused]=denied.get('do-refusal0');
  deny(before,req('agree'),'worldConditionRequired');
  deny(oldBefore,req('agree',1),'evidenceRequired');
  deny(opened,request(before,command,mapped,'do-refusal0'),'unavailable');
  deny(main.get('open')[1],request(oldBefore,oldAdapter.buildV03Command,new Map(),'do-refusal0'));
  assert.deepEqual([refused.view().elapsed,last(refused).type,refused.view().report,snapshot(refused).localHandoffState.complete],
    [8,'refused',null,null]);
  for(const id of [finish,'agree','send']) {
    deny(refused,req(id),'unavailable');
    deny(oldRefused,req(id,1));
  }

  // Two sites, no waiting. Change parity by identifying before the handoff.
  for(const [id,base,time] of [[finish,prep,31],[finish,[...prep,'identify'],30],['agree',route.slice(0,8),30]]) {
    const steps=[...base,...Array.from({length:(time-base.length)/2},()=>loops).flat()];
    const near=(await walk(steps)).get('go-0-1');
    assert.equal(near[0].view().elapsed,time);
    const after=(await walk([id],near)).get(id);
    if(time===31) {
      assert.equal(last(after[0]).type,'exhausted');
      assert.deepEqual([after[0].view().phase,after[0].view().elapsed,after[0].view().consentReceipt],['failed',32,null]);
      assert.equal(snapshot(after[0]).localHandoffState.complete,null);
      assert.deepEqual(after[0].view().evidence,near[0].view().evidence);
      deny(after[0],req('send'));
    } else if(id===finish) {
      assert.equal(snapshot(after[0]).localHandoffState.complete.revision,31);
      const [failed]=(await walk(['open'],after)).get('open');
      assert.deepEqual([failed.view().phase,failed.view().consentReceipt],['failed',null]);
    } else {
      for(const session of (await walk(['send'],after)).get('send'))
        assert.deepEqual([session.view().elapsed,session.view().phase],[31,'complete']);
    }
  }

  const runtime=createSystemExploration(pack);
  function rejectForged(session,id,mutate) {
    const state=snapshot(session);
    mutate(state);
    const outcome=runtime.v03Dispatch(state,{...req(id),revision:state.revision});
    assert(!outcome.ok&&outcome.state===state,id);
  }
  rejectForged(before,'agree',s=>s.evidence.push(result));
  for(const input of snapshot(done).localHandoffState.complete.inputs) {
    rejectForged(prepared,finish,s=>{s.history[input.revision-1].event.at='other';});
    rejectForged(opened,'agree',s=>{s.history[input.revision-1].event.target='subject';});
    rejectForged(consented,'send',s=>{s.history[input.revision-1].id='read:subject:'+input.fact;});
  }
  rejectForged(opened,'agree',s=>{s.history[5].event.type='researched';});
  rejectForged(consented,'send',s=>{s.consentReceipt.handoffRevision--;});
  rejectForged(consented,'send',s=>{s.history.at(-1).event.target=target;});
  rejectForged(consented,'send',s=>{s.history.at(-1).event.offer='other';});
  for(const mutate of [
    s=>{s.localHandoffState.complete=null;},
    s=>{s.localHandoffState.complete.inputs.pop();},
    s=>{s.localHandoffState.complete.inputs[1].target=target;},
    s=>{s.localHandoffState.complete.inputs[0].revision--;},
    s=>{s.history[4].event.at='site0';},
    s=>{s.history[5].event.type='researched';},
    s=>{s.history[5].event.handoff.revision++;},
    s=>{s.consentReceipt.handoffRevision--;},
  ]) {
    const forged=JSON.parse(archived.raw);
    mutate(forged.state);
    await assert.rejects(fresh().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
  }
  await assert.rejects(fresh().loadSave(oldArchive.raw),{code:'unsupported-reader'});
  const wrongReader=fixture(pack,map,'unified-10');
  await assert.rejects(wrongReader.reader().createRun(wrongReader.binding,7),{code:'pack-reader-mismatch'});
  for(const change of [{hotspot:'subject'},{collaborator:'other'},{evidenceInputs:[inputs[0],inputs[0]]}])
    assert.throws(()=>compileCandidateComparison(original,rowId,ledger[rowId],
      {...mapping,localHandoff:{...mapping.localHandoff,...change}}),/\/actions\/6/);
  for(const mutate of [
    s=>{s.actions[6].at='site0';},
    s=>{s.evidence[2].derivedFrom=s.evidence[3].id;},
    s=>{s.evidence[4].text='';},
    s=>{s.actions[6].cost=2;},
    s=>{s.evidence[2].source=s.evidence[3].source;},
  ]) {
    const changed=structuredClone(source);
    mutate(changed);
    const buffer=Buffer.from(json(changed)), sha256=sha(buffer);
    const item=ledger[rowId];
    assert.throws(()=>compileCandidateComparison(buffer,rowId,{...item,candidate:{...item.candidate,sha256}},
      {...mapping,sha256}),/\/actions\/6/);
  }
  for(const mutate of [
    w=>{w.localHandoff.at='site0';},
    w=>{w.localHandoff.evidenceInputs[0].actionId=origins[1].actionId;},
    w=>{w.facts.find(f=>f.id===result).source='subject';},
    w=>{w.entities.find(e=>e.id===target).records=[result];},
    w=>{w.fieldwork.topics.push({kind:'read',at:'site1',target,id:result,records:[result]});},
    w=>{delete w.negotiation.offers[0].localHandoff;},
  ]) {
    const variant=structuredClone(pack);
    mutate(variant.world);
    const invalid=fixture(variant);
    await assert.rejects(invalid.reader().createRun(invalid.binding,7),{code:'invalid-pack'});
  }

  // A read-only comparison can score identically without supplying a handoff.
  const {localHandoff,...plain}=mapping;
  const weak=compileCandidateComparison(original,rowId,ledger[rowId],{...plain,
    actions:mapping.actions.map(([verb,id])=>[id===finish?'read':verb,id])});
  const weaker=fixture(weak.pack,weak.sourceMap);
  const sameScore=route.reduce((session,id)=>submit(session,command,pointers(weak.sourceMap),id),
    await weaker.reader().createRun(weaker.binding,7));
  assert.deepEqual(score(await cold(weaker.reader,sameScore)),score(archived));
  const weakState=snapshot(sameScore);
  assert.equal(weakState.localHandoffState,undefined);
  assert.equal(weakState.consentReceipt.handoffRevision,undefined);
  assert.equal(weakState.history[5].event.type,'researched');
  assert(weakState.evidence.includes(result));
  const rebound=JSON.parse(sameScore.raw);
  rebound.binding=row.binding;
  Object.assign(rebound.state,{caseId:pack.id,configId:pack.configId,version:pack.version});
  await assert.rejects(fresh().loadSave(JSON.stringify(rebound)),{code:'invalid-save-state'});
  rebound.state.history[5].event.type='local-handoff-completed';
  await assert.rejects(fresh().loadSave(JSON.stringify(rebound)),{code:'invalid-save-state'});
  console.log(json({rowId,score:score(archived),record:snapshot(archived).localHandoffState.complete,
    binding:row.binding,sourceMapSha256:row.sourceMapSha256}));
}

const [partial,oldPartial]=await Promise.all([directoryModule.openPartialDirectory(read),priorDirectoryModule.openPartialDirectory(prior.read)]);
assert.deepEqual([prior.directory.rows.size,directory.rows.size,oldPartial.cases.size,partial.cases.size],[69,71,2,2]);
assert.deepEqual([...directory.rows.keys()].filter(id=>!prior.directory.rows.has(id)).sort(),['despair.r12','pursuit.r06']);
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
const older=['lost.r07','cult.r10','uprising.r06','despair.r09','cult.r08','war.r04'];
for(const id of older) {
  const record=prior.directory.rows.get(id), route=primaryRoutes[id];
  const origins=pointers(await directory.sourceMap(directory.rows.get(id)));
  const {session:archive}=await execute(prior,record,route);
  for(const length of [route.length-2,route.length-1,route.length]) {
    const {session}=await execute(prior,record,route.slice(0,length));
    const restored=await cold(fresh,session);
    const finished=route.slice(length).reduce((s,step)=>submit(s,command,origins,step),restored);
    assert.equal(finished.view().phase,'complete');
    assert.equal(finished.raw,archive.raw,id);
  }
}
console.log(json({older,preserved:69,partials:2,runtimeSha256:directory.catalog.runtimeSha256}));
