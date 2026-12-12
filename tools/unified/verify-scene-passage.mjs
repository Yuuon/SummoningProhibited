import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {scenePassages} from '../story-migration/scene-passage-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {alternateRoutes,primaryRoutes} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacyRoot,candidates]=process.argv.slice(2);
assert(root&&baseline&&legacyRoot&&candidates,
  'Usage: node tools/unified/verify-scene-passage.mjs BUILD_69 BUILD_67 LEGACY_READER CANDIDATE_DATA');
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

for(const [rowId,mapping] of Object.entries(scenePassages)) {
  const cult=rowId==='cult.r08', stage=cult?'do-verify':'do-leave', finish=cult?'do-avoid':'do-escape';
  const route=primaryRoutes[rowId], prep=route.slice(0,route.indexOf(stage));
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

  const rule=pack.world.localPassage, target=cult?'point-site2-3':'point-site2-5';
  assert.deepEqual([row.cells,row.binding.readerVersion,sha(original),sha(bytes),row.binding.bundleSha256],
    [mapping.cells,'unified-10',mapping.sha256,row.binding.packSha256,digest({packSha256:sha(bytes),sourceMap:map})]);
  assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length,
    pack.world.negotiation.offers.length],cult?[12,10,6,1]:[11,9,6,1]);
  assert.deepEqual(map.target,{caseId:pack.id});
  assert.deepEqual(pack.world.inventory,[]);
  assert.deepEqual(pack.world.returnSites,[{at:'site2',policy:'voluntary'}]);
  assert.deepEqual(map.agreements,{agree:'/fieldNegotiation/agreements/agree'});
  const links=new Map([...mapped.values()].map(r=>[r.id,r]));
  for(const [i,a] of source.actions.entries()) assert.equal(links.get(a.id).path,'/actions/'+i);
  for(const [i,e] of source.edges.entries()) assert.equal(links.get(e.id).path,'/edges/'+i);
  const p=links.get(finish), input=links.get(stage);
  assert.deepEqual([pointer(source,p.at),pointer(source,p.target),pointer(source,p.source),pointer(source,p.result),
    pointer(source,p.requires),pointer(source,p.excludes),pointer(source,p.cost)],
    ['site2',target,target,rule.resultFact,[cult?'verify':'leave'],['refusal0'],1]);
  assert.equal(rule.completionTarget,target);
  assert.deepEqual(pack.world.refusals[0].excludes,cult?['avoid','refusal0']:['escape','refusal0','leave']);
  if(cult) {
    assert.deepEqual(input.materials.map(path=>pointer(source,path)),['watch','sign']);
    assert.deepEqual(pack.world.fieldwork.topics.find(t=>t.id==='sign').requires,['patrol']);
  } else {
    assert.equal(pointer(source,input.identity),true);
    assert.deepEqual([pointer(source,input.opening),pointer(source,input.target),pointer(source,input.source),
      pointer(source,input.result),pointer(source,input.requires)],['open','subject','subject','leave',['guard']]);
    assert.deepEqual(input.fieldChecks,[{actionId:'read:point-site2-4:guard',action:'/actions/5',
      evidence:'/evidence/2',requires:'/actions/6/requires/0'}]);
  }

  const main=await walk(route), party=['investigator','subject'];
  const loops=['go-2-1','go-1-2'];
  const revisit=[...prep,stage,...loops,finish,...loops,'agree','send'];
  const withArchive=[route[0],'do-archive',...route.slice(1)];
  for(const [steps,time,points] of [[route,cult?12:10,cult?98:102],[alternateRoutes[rowId],cult?15:14,cult?92:94],
    ...(cult?[[revisit,16,90]]:[[withArchive,11,100]])]) {
    const stages=steps===route?main:await walk(steps);
    const rev=id=>steps.indexOf(id)+1;
    const [before]=stages.get(stage), [cleared]=stages.get(finish), [agreed]=stages.get('agree');
    const interim=snapshot(before).localPassageState;
    assert.equal(interim.clearance,null);
    assert.deepEqual(Object.values(interim.blockers),['blocking']);
    assert.equal(before.view().localPassage.status,'blocked');
    if(cult) {
      assert.equal(last(before).type,'compared');
      assert.deepEqual(snapshot(before).history.at(-1).args,{targetId:'subject',materialIds:['watch','sign']});
    } else {
      assert.deepEqual(interim.departure,{passageId:rule.id,at:'site2',target:'subject',revision:rev(stage),
        party,fieldCheckRevisions:[rev('do-guard')]});
      assert.deepEqual(last(before),{type:'passage-departed',target:'subject',variant:rule.id,at:'site2',
        departure:interim.departure,facts:['leave']});
      assert(!before.view().actions.some(a=>a.id==='raise:subject:refusal0'));
    }
    assert.equal(before.view().consentReceipt,null);
    const clearance={at:'site2',target,party,passageId:rule.id,revision:rev(finish),blockers:rule.blockers,
      ...(cult?{comparedRevision:rev(stage)}:{fieldCheckRevisions:[rev('do-guard')],departureRevision:rev(stage)})};
    assert.deepEqual(snapshot(cleared).localPassageState.clearance,clearance);
    assert.deepEqual(last(cleared),{type:'passage-cleared',target,variant:rule.id,at:'site2',clearance,facts:[rule.resultFact]});
    assert.deepEqual(Object.values(snapshot(cleared).localPassageState.blockers),['passed']);
    assert.deepEqual([cleared.view().position,cleared.view().localPassage.status,cleared.view().consentReceipt],['site2','clear',null]);
    const receipt=agreed.view().consentReceipt;
    assert.deepEqual([receipt.recipientId,receipt.consent,receipt.revision,receipt.passageRevision,last(agreed).passageRevision],
      ['subject',true,rev('agree'),rev(finish),rev(finish)]);
    assert.deepEqual(stages.get('send').map(score),Array(2).fill([time+1,time,points,'agree']));
    assert.deepEqual(last(stages.get('send')[0]),{type:'returned',target:'subject',basis:'voluntary',offer:'agree'});
  }

  const req=(id,i=0)=>{
    const index=route.indexOf(id), checkpoint=index?main.get(route[index-1]):start;
    return i?request(checkpoint[i],oldAdapter.buildV03Command,new Map(),id):request(checkpoint[i],command,mapped,id);
  };
  const [opened]=main.get('open'), [prepared]=main.get(stage), [cleared]=main.get(finish),
    [consented]=main.get('agree'), [archived,oldArchive]=main.get('send');
  const [arrived,oldArrived]=main.get('go-1-2');
  const action=arrived.view().actions.find(a=>a.id===req(finish).actionId);
  assert(arrived.view().hotspots.some(h=>h.id===target&&h.actions.includes(action.id)));
  assert.equal(action.fieldChoice.category,'inspect');
  assert.equal(action.enabled,false);
  assert.equal(oldArrived.view().actions.find(a=>a.id===finish).enabled,false);
  deny(arrived,req(finish),'worldConditionRequired');
  deny(oldArrived,req(finish,1),'evidenceRequired');
  deny(start[0],req(finish),'unavailable');
  deny(main.get('identify')[0],req(stage),'unavailable');
  deny(opened,req(finish),'worldConditionRequired');
  deny(prepared,req(stage),'alreadyDone');
  deny(prepared,req(finish),'unavailable',{...req(finish).args,targetId:'subject'});
  deny(prepared,req('agree'),'worldConditionRequired');
  deny(cleared,req(finish),'alreadyDone');
  deny(cleared,req('send'),'unavailable');
  deny(consented,req('send'),'unavailable',{targetId:target});
  deny(archived,req('send'),'unavailable');
  for(const missing of cult?['do-sign','do-watch']:['do-guard']) {
    const [current,original]=(await walk(prep.filter(id=>id!==missing))).get('open');
    deny(current,req(stage),'worldConditionRequired');
    deny(original,req(stage,1),'evidenceRequired');
  }
  if(cult) {
    deny((await walk(['do-id-b','go-0-1','do-id-a'])).get('do-id-a')[0],req('do-sign'),'worldConditionRequired');
    deny(opened,req(stage),'unavailable',{targetId:'subject',materialIds:['watch','patrol']});
  }
  const early=cult?prep.filter(id=>!['do-patrol','do-watch','do-sign'].includes(id)):
    withArchive.slice(0,-4).filter(id=>id!=='do-guard');
  const late=cult?[...prep,stage]:withArchive.slice(0,-4);
  for(const [steps,expectedTime] of [[early,cult?7:8],[late,cult?11:9]]) {
    const denied=await walk([...steps,'do-refusal0']);
    const [refused,original]=denied.get('do-refusal0');
    const refusalCommand=request(denied.get(steps.at(-1))[0],command,mapped,'do-refusal0');
    assert.deepEqual([refused.view().elapsed,last(refused).type,refused.view().report,refused.view().consentReceipt],
      [expectedTime,'refused',null,null]);
    if(!cult) {
      deny(opened,refusalCommand,'worldConditionRequired');
      deny(prepared,refusalCommand,'unavailable');
      const withProof=(await walk(withArchive.slice(0,-3))).get(stage);
      deny(withProof[0],refusalCommand,'unavailable');
      deny(withProof[1],request(denied.get(steps.at(-1))[1],oldAdapter.buildV03Command,new Map(),'do-refusal0'));
    }
    deny(cleared,refusalCommand,'unavailable');
    for(const id of [stage,finish,'agree','send']) {
      deny(refused,req(id),'unavailable');
      deny(original,req(id,1));
    }
  }

  // Approach the limit using legal map moves. A failed step must not grant its effect.
  for(const id of [stage,finish,'agree']) {
    const near=main.get(route[route.indexOf(id)-1]);
    for(const time of [30,31]) {
      const extra=time-near[0].view().elapsed;
      const loop=[...(extra%2?['go-2-0','go-0-1','go-1-2']:[]),
        ...Array.from({length:(extra-(extra%2?3:0))/2},()=>loops).flat()];
      const before=(await walk(loop,near)).get(loop.at(-1));
      assert.equal(before[0].view().elapsed,time);
      const after=(await walk([id],before)).get(id);
      if(time===31) {
        assert.deepEqual([after[0].view().elapsed,after[0].view().phase,last(after[0]).type,after[0].view().consentReceipt],
          [32,'failed','exhausted',null]);
        assert.deepEqual(snapshot(after[0]).localPassageState,snapshot(before[0]).localPassageState);
        assert.deepEqual(after[0].view().evidence,before[0].view().evidence);
        deny(after[0],req('send'));
      } else if(id==='agree') {
        for(const session of (await walk(['send'],after)).get('send')) assert.deepEqual([session.view().elapsed,session.view().phase],[31,'complete']);
      } else assert.equal(after[0].view().elapsed,31);
    }
  }

  const runtime=createSystemExploration(pack);
  function rejectForged(session,id,mutate) {
    const state=snapshot(session);
    mutate(state);
    const result=runtime.v03Dispatch(state,{...req(id),revision:state.revision});
    assert(!result.ok&&result.state===state,id);
  }
  rejectForged(opened,finish,s=>s.evidence.push(cult?'verify':'leave'));
  rejectForged(prepared,'agree',s=>s.evidence.push(rule.resultFact));
  rejectForged(prepared,finish,s=>{s.history.at(-1).event.type='researched';});
  rejectForged(consented,'send',s=>{s.consentReceipt.passageRevision--;});
  if(cult) rejectForged(prepared,finish,s=>{s.history.at(-1).args.materialIds=['watch'];});
  else {
    rejectForged(opened,stage,s=>{s.history[4].event.target='point-site2-5';});
    rejectForged(prepared,finish,s=>{s.localPassageState.departure.fieldCheckRevisions=[3];});
  }
  for(const mutate of [
    s=>{s.localPassageState.blockers={};},
    s=>{s.localPassageState.clearance.party.reverse();},
    s=>{s.localPassageState.clearance.target='subject';},
    s=>{s.localPassageState.clearance[cult?'comparedRevision':'departureRevision']--;},
    s=>{s.history.at(-3).event.type='researched';},
    s=>{s.history.at(-4).event.target=target;},
    s=>{s.consentReceipt.passageRevision--;},
    s=>{if(cult) s.history.at(-4).args.materialIds.reverse(); else s.localPassageState.departure.revision--;},
  ]) {
    const forged=JSON.parse(archived.raw);
    mutate(forged.state);
    await assert.rejects(fresh().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
  }
  await assert.rejects(fresh().loadSave(oldArchive.raw),{code:'unsupported-reader'});
  const wrongReader=fixture(pack,map,'unified-1');
  await assert.rejects(wrongReader.reader().createRun(wrongReader.binding,7),{code:'pack-reader-mismatch'});
  for(const change of [
    {completionTarget:'subject'},cult?{compared:'watch'}:{fieldChecks:['do-id-b']},
    ...(cult?[]:[{departure:{action:'do-leave',resultFact:'guard'}}]),
  ]) assert.throws(()=>compileCandidateComparison(original,rowId,ledger[rowId],
    {...mapping,passage:{...mapping.passage,...change}}),/\/actions\//);
  for(const mutate of [
    w=>{w.localPassage.completionTarget='subject';},
    w=>{w.localPassage.party=['investigator',target];},
    w=>{w.facts.find(f=>f.id===rule.resultFact).source='subject';},
    w=>{w.entities.find(e=>e.id===target).records=[rule.resultFact];},
    w=>{if(cult) w.localPassage.compared='sign'; else w.localPassage.fieldChecks[0].target=target;},
  ]) {
    const variant=structuredClone(pack);
    mutate(variant.world);
    const invalid=fixture(variant);
    await assert.rejects(invalid.reader().createRun(invalid.binding,7),{code:'invalid-pack'});
  }
  // Equal scores in an unregistered comparison fixture cannot establish passage.
  const {passage,materialInputs,...plain}=mapping;
  const weak=compileCandidateComparison(original,rowId,ledger[rowId],{...plain,actions:mapping.actions.map(([verb,id])=>
    [id===stage?'ask':id===finish?'read':verb,id])});
  const weaker=fixture(weak.pack,weak.sourceMap);
  const sameScore=route.reduce((session,id)=>submit(session,command,pointers(weak.sourceMap),id),
    await weaker.reader().createRun(weaker.binding,7));
  assert.deepEqual(score(await cold(weaker.reader,sameScore)),score(archived));
  const weakState=snapshot(sameScore);
  assert.equal(weakState.localPassageState,undefined);
  assert.equal(weakState.consentReceipt.passageRevision,undefined);
  assert.deepEqual(weakState.history.slice(-4,-2).map(h=>h.event.type),['researched','researched']);
  const rebound=JSON.parse(sameScore.raw);
  rebound.binding=row.binding;
  // Even matching the envelope and all internal case identifiers cannot turn reads into passage events.
  Object.assign(rebound.state,{caseId:pack.id,configId:pack.configId,version:pack.version});
  await assert.rejects(fresh().loadSave(JSON.stringify(rebound)),{code:'invalid-save-state'});
  console.log(json({rowId,score:score(archived),passage:snapshot(archived).localPassageState,
    binding:row.binding,sourceMapSha256:row.sourceMapSha256}));
}

const [partial,oldPartial]=await Promise.all([directoryModule.openPartialDirectory(read),priorDirectoryModule.openPartialDirectory(prior.read)]);
assert.deepEqual([prior.directory.rows.size,directory.rows.size,oldPartial.cases.size,partial.cases.size],[67,69,2,2]);
assert.deepEqual([...directory.rows.keys()].filter(id=>!prior.directory.rows.has(id)),['war.r04','cult.r08']);
const changed=Object.entries(directory.fingerprints.runtime)
  .filter(([id,digest])=>prior.directory.fingerprints.runtime[id]!==digest).map(([id])=>id).sort();
assert.deepEqual(changed,['dist/system-exploration.mjs','dist/world-local-passage.mjs','tools/unified/consumer-core.mjs','tools/unified/rows.mjs']);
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
const older={'pursuit.r10':10,'trend.r10':10,'royal-mandate.r09':11,'war.r09':11};
for(const [id,revision] of Object.entries(older)) {
  const record=prior.directory.rows.get(id);
  const origins=pointers(await directory.sourceMap(directory.rows.get(id)));
  for(const length of [revision,revision+1,revision+2]) {
    const steps=primaryRoutes[id].slice(0,length);
    const {session}=await execute(prior,record,steps);
    const restored=await cold(fresh,session);
    assert.equal(snapshot(restored).localPassageState.clearance.revision,revision);
    if(length>revision) {
      const altered=JSON.parse(restored.raw);
      altered.state.consentReceipt.passageRevision--;
      await assert.rejects(fresh().loadSave(JSON.stringify(altered)),{code:'invalid-save-state'});
    }
    if(length===revision) {
      const finished=primaryRoutes[id].slice(length).reduce((s,step)=>submit(s,command,origins,step),restored);
      assert.equal(finished.view().phase,'complete');
    }
  }
}
console.log(json({older,preserved:67,partials:2,runtimeSha256:directory.catalog.runtimeSha256}));
