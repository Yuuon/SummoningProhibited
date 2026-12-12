import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {returnTransactions} from '../story-migration/return-transactions-comparison.mjs';
import {alternateRoutes,primaryRoutes} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacyRoot,candidates]=process.argv.slice(2);
assert(root&&baseline&&legacyRoot&&candidates,
  'Usage: node tools/unified/verify-return-transactions.mjs BUILD_66 BUILD_64 LEGACY_READER CANDIDATE_DATA');
const from=(dir,path)=>import(pathToFileURL(resolve(dir,path)));
const [build,prior,world,legacy,legacyAdapter,slots,priorSlots,currentDirectory,priorDirectory]=await Promise.all([
  loadBuild(root),loadBuild(baseline),from(root,'tools/unified/consumer-core.mjs'),
  from(legacyRoot,'tools/fixed-case/consumer.mjs'),from(legacyRoot,'dist/v03-adapter.mjs'),
  from(root,'tools/unified/slots.mjs'),from(baseline,'tools/unified/slots.mjs'),
  from(root,'tools/unified/directory.mjs'),from(baseline,'tools/unified/directory.mjs'),
]);
const ledger=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url))).rows;
const {directory,read,buildV03Command:command}=build;
const oldCommand=legacyAdapter.buildV03Command;
const pointer=(value,path)=>path.slice(1).split('/').reduce((data,key)=>data[key],value);
const last=session=>snapshot(session).history.at(-1).event;
const result=session=>[session.view().revision,session.view().elapsed,
  session.view().report?.score??session.view().report?.breakdown.total,session.view().report?.endingId];
const plans={
  'uprising.r06':{edges:2,site:'site1',key:'do-handover',first:'do-witness',event:'local-handoff-completed',
    reference:'handoffRevision',score:100,reads:{terms:['site0','point-site0-2',4],paid:['site0','point-site0-3',5],cut:['site1','point-site1-3',6]},
    early:'do-id-a go-0-1 do-id-b identify open do-cut do-refusal0'},
  'fall.r09':{edges:6,site:'site2',key:'do-sign',first:'do-reason',event:'signed',
    reference:'undertakingRevision',score:98,reads:{log:['site2','point-site2-3',4],burn:['site1','point-site1-2',5],cross:['site2','point-site2-4',6]},
    early:'do-id-a do-id-b go-0-2 identify open do-refusal0'},
};

function submitted(session,builder,source,id) {
  const view=session.view(), outcome=session.submit(builder(view,choose(view,source,id)));
  assert(outcome.ok,id+' '+JSON.stringify(outcome.reason));
  return outcome.session;
}
function deny(session,request,reason,args=request.args) {
  const raw=session.raw;
  const outcome=session.submit({...request,revision:session.view().revision,args});
  assert.equal(outcome.ok,false,request.actionId);
  if(reason) assert.equal(outcome.reason.code,reason,request.actionId);
  assert.equal(outcome.session,undefined);
  assert.equal(session.raw,raw);
}
async function cold(make,session) {
  const loaded=await make().loadSave(session.raw);
  assert.equal(loaded.raw,session.raw);
  assert.deepEqual(loaded.view(),session.view());
  assert.deepEqual(loaded.reviewField(),session.reviewField());
  return loaded;
}

async function verify(rowId,plan) {
  const row=directory.rows.get(rowId), map=await directory.sourceMap(row), bytes=await read(row.binding.path);
  const pack=JSON.parse(bytes), mapping=returnTransactions[rowId], mapped=pointers(map);
  const original=await readFile(join(candidates,map.source.file)), source=JSON.parse(original);
  const oldBinding={contract:'legacy-v03',readerVersion:'1',bundleSha256:null,caseId:source.id,configId:source.configId,
    packVersion:source.version,packSha256:sha(original),path:map.source.file};
  const fresh=directory.consumer, old=()=>legacy.createFixedCaseConsumer({manifest:[oldBinding],readPack:()=>original});
  const handoff=rowId==='uprising.r06', required=handoff?['terms','paid','witness','cut']:['reason'];
  const keys=new Map([...mapped].map(([id,{id:sourceId}])=>[sourceId,id]));
  assert.equal(sha(original),mapping.sha256);
  assert.equal(sha(bytes),row.binding.packSha256);
  assert.equal(row.binding.bundleSha256,digest({packSha256:sha(bytes),sourceMap:map}));
  assert.deepEqual([row.cells,row.binding.readerVersion,Object.keys(map.actions).length,Object.keys(map.edges).length,
    pack.story.nodes.length,pack.world.negotiation.offers.length],[mapping.cells,'unified-1',12,plan.edges,10,1]);
  assert.deepEqual(pack.world.inventory,[]);
  assert.deepEqual(pack.world.returnSites,[{at:plan.site,policy:'voluntary'}]);
  assert.deepEqual(map.agreements,{agree:'/fieldNegotiation/agreements/agree'});
  for(const [i,action] of source.actions.entries()) assert.equal(mapped.get(keys.get(action.id)).path,'/actions/'+i);
  for(const [i,edge] of source.edges.entries()) {
    assert.equal(mapped.get(keys.get(edge.id)).path,'/edges/'+i);
    const {from,to,cost}=pack.world.links.find(({id})=>id===edge.id);
    assert.deepEqual([from,to,cost],[edge.from,edge.to,edge.cost]);
  }
  for(const [fact,[at,target,index]] of Object.entries(plan.reads)) {
    const originalRead=source.actions[index], topic=pack.world.fieldwork.topics.find(({id})=>id===fact);
    assert.deepEqual([originalRead.at,originalRead.target,originalRead.grant],[at,target,fact]);
    assert.equal(pointer(source,map.evidence[fact]).source,target);
    assert.deepEqual([topic.at,topic.target,topic.kind,topic.requires??[]],[at,target,'read',originalRead.requires??[]]);
  }
  const origin=mapped.get(keys.get(plan.key)), step=pointer(source,origin.path);
  assert.deepEqual([step.at,step.target,step.cost,step.afterIdentity,step.requires,step.visibleWhen.excludes,
    pointer(source,origin.opening)],[plan.site,'subject',1,true,required,['refusal0'],'open']);
  if(handoff) {
    assert.deepEqual(map.localHandoff,{hotspot:'/hotspots/site1/3',ready:'/actions/7',collaborator:'/evidence/5/sourceLabel',
      complete:'/actions/8',readyRequires:'/actions/8/requires/2'});
    const rule=pack.world.localHandoff;
    assert.deepEqual([rule.hotspot,rule.ready.fact,rule.complete.fact,rule.complete.requires],
      ['point-site1-4','witness','handover',required]);
    assert.equal(pointer(source,map.localHandoff.hotspot).label,pointer(source,map.localHandoff.collaborator));
    assert.equal(pointer(source,map.localHandoff.readyRequires),'witness');
  } else {
    const [check]=pack.world.negotiation.materialChecks;
    assert.deepEqual([check.at,check.target,check.materials,check.requiresOpened],['site2','subject',['cross'],true]);
    assert.deepEqual(source.actions[6].requires,['log','burn']);
    assert.deepEqual(origin.sources,[{actionId:'compare:subject:reason',source:'/actions/7/grant',requires:'/actions/8/requires/0'}]);
    assert.deepEqual(pack.world.undertaking.sources,[{actionId:'compare:subject:reason',fact:'reason'}]);
    assert.deepEqual(mapped.get('compare:subject:reason').materials,['/actions/7/requires/0']);
  }

  const start=await Promise.all([fresh().createRun(row.binding,7),old().createRun(oldBinding,7)]);
  const advance=([world,legacy],id)=>[submitted(world,command,mapped,id),submitted(legacy,oldCommand,new Map(),id)];
  async function walk(route,pair=start) {
    const stages=new Map();
    for(const id of route) {
      const [world,legacy]=advance(pair,id);
      pair=await Promise.all([cold(fresh,world),cold(old,legacy)]);
      const summary=session=>{
        const view=session.view();
        return [view.revision,view.elapsed,view.phase,view.position,view.evidence.map(({id,kind})=>[id,kind])];
      };
      assert.deepEqual(summary(world),summary(legacy),id);
      stages.set(id,pair);
    }
    return stages;
  }
  const normal=primaryRoutes[rowId], alt=alternateRoutes[rowId], runs=await walk(normal), swapped=await walk(alt);
  const [archived,oldArchive]=runs.get('send');
  assert.deepEqual(runs.get('send').map(result),Array(2).fill([normal.length,normal.length-1,plan.score,'agree']));
  assert.deepEqual(swapped.get('send').map(result),Array(2).fill([14,13,96,'agree']));
  for(const [route,stages] of [[normal,runs],[alt,swapped]]) {
    const [before]=stages.get(route[route.indexOf(plan.key)-1]);
    const [done]=stages.get(plan.key), state=snapshot(done), rev=id=>route.indexOf(id)+1;
    assert.equal(last(done).type,plan.event);
    assert.deepEqual([state.inventory,state.actorPositions,state.consentReceipt],
      [{},snapshot(before).actorPositions,null]);
    assert.equal(state.position,plan.site);
    if(handoff) {
      const {ready,complete}=state.localHandoffState;
      assert.deepEqual(ready,{ruleId:'debt-handoff',at:'site1',hotspotId:'point-site1-4',collaboratorId:'witness-contact',
        revision:rev('do-witness'),sourceFact:'witness'});
      assert.deepEqual(complete,{ruleId:'debt-handoff',at:'site1',subjectId:'subject',collaboratorId:'witness-contact',
        participants:['investigator','witness-contact','subject'],readyRevision:ready.revision,revision:rev('do-handover'),
        sourceFact:'handover'});
      assert.deepEqual(snapshot(stages.get('do-witness')[0]).localHandoffState,{ready,complete:null});
    } else {
      const cross=rev('do-cross');
      assert(cross>rev('do-burn')&&cross>rev('do-log'));
      assert.deepEqual([last(stages.get('do-cross')[0]).type,last(stages.get('do-cross')[0]).target],['researched','point-site2-4']);
      const checked=snapshot(stages.get('do-reason')[0]).history.at(-1);
      assert.deepEqual([checked.event.type,checked.event.variant,checked.event.at,checked.event.target,checked.args.materialIds],
        ['compared','reason','site2','subject',['cross']]);
      assert.deepEqual(state.undertakingReceipt,{kind:'subject-agreement',at:'site2',undertakingId:'responsibility-signoff',
        signerId:'subject',revision:rev('do-sign'),prerequisites:[{actionId:'compare:subject:reason',fact:'reason',revision:rev('do-reason')}]});
    }
    const [consented]=stages.get('agree'), receipt=consented.view().consentReceipt;
    assert.deepEqual([receipt.recipientId,receipt.offerId,receipt.consent,receipt[plan.reference]],['subject','agree',true,rev(plan.key)]);
    assert.equal(last(consented)[plan.reference],rev(plan.key));
    assert.deepEqual(consented.view().actions.filter(action=>action.enabled).map(({id})=>id),['return:subject']);
    assert.equal(last(stages.get('send')[0]).type,'returned');
  }

  const req=id=>{
    const session=runs.get(normal[normal.indexOf(id)-1])[0];
    return command(session.view(),choose(session.view(),mapped,id));
  };
  const [done]=runs.get(plan.key), [consented]=runs.get('agree');
  deny(done,req('send'),'unavailable');
  deny(consented,req('send'),'unavailable',{targetId:'point-site1-2'});
  deny(archived,req('send'),'unavailable');
  deny(done,req(plan.key),'alreadyDone');
  deny(runs.get('identify')[0],req(plan.key),'unavailable');
  const beforeKey=normal.slice(0,normal.indexOf(plan.key));
  const late=await walk(['do-refusal0'],runs.get(beforeKey.at(-1)));
  const early=await walk(plan.early.split(' '));
  for(const stages of [early,late]) {
    const [world,legacy]=stages.get('do-refusal0');
    const elapsed=stages===early?plan.early.split(' ').length:beforeKey.length+1;
    assert.deepEqual([world.view().elapsed,legacy.view().elapsed,last(world).type,world.view().consentReceipt],
      [elapsed,elapsed,'refused',null]);
    for(const id of [plan.key,'agree','send']) deny(world,req(id),'unavailable');
  }

  async function missing(before,omitted,id) {
    const kept=before.filter(action=>action!==omitted);
    const [world,legacy]=(await walk(kept)).get(kept.at(-1));
    const full=runs.get(before.at(-1))[1];
    deny(world,req(id),'worldConditionRequired');
    deny(legacy,oldCommand(full.view(),choose(full.view(),new Map(),id)),'evidenceRequired');
  }
  const [priorToKey]=runs.get(beforeKey.at(-1)), request=req(plan.key);
  const priorView=priorToKey.view();
  const refusal=command(priorView,choose(priorView,mapped,'do-refusal0'));
  deny(done,refusal,'unavailable');
  deny(priorToKey,req('agree'),'worldConditionRequired');
  if(handoff) {
    for(const absent of ['do-terms','do-paid','do-cut','do-witness']) await missing(beforeKey,absent,plan.key);
    deny(runs.get('open')[0],refusal);
    deny(priorToKey,request,'unavailable',{...request.args,collaboratorId:'subject'});
  } else {
    const beforeCross=normal.slice(0,normal.indexOf('do-cross'));
    for(const absent of ['do-log','do-burn']) await missing(beforeCross,absent,'do-cross');
    await missing(normal.slice(0,normal.indexOf('do-reason')),'do-cross','do-reason');
    await missing(beforeKey,'do-reason',plan.key);
    deny(priorToKey,request,'unavailable',{...request.args,undertakingId:'wrong-signoff'});
    deny(runs.get('open')[0],req('do-reason'),'unavailable',{targetId:'subject',materialIds:['log']});
  }

  for(const [id,elapsed] of handoff?[[plan.key,31],['agree',30]]:[['agree',30],['agree',31]]) {
    const near=runs.get(normal[normal.indexOf(id)-1]), delta=elapsed-near[0].view().elapsed;
    const other=handoff?'go-1-0 go-0-1':'go-2-0 go-0-2';
    const detour=[...(delta%2?['go-2-0','go-0-1','go-1-2']:[]),
      ...Array.from({length:(delta-(delta%2?3:0))/2},()=>other.split(' ')).flat()];
    const before=(await walk(detour,near)).get(detour.at(-1));
    assert.equal(before[0].view().elapsed,elapsed);
    const after=(await walk([id],before)).get(id);
    if(elapsed===31) {
      assert.deepEqual([after[0].view().elapsed,after[0].view().phase,last(after[0]).type,after[0].view().consentReceipt],
        [32,'failed','exhausted',null]);
      assert.deepEqual(after[0].view().evidence,before[0].view().evidence);
      assert.equal(snapshot(after[0]).localHandoffState?.complete??null,null);
    } else {
      const archivedAtDeadline=(await walk(['send'],after)).get('send');
      for(const session of archivedAtDeadline) assert.deepEqual([session.view().elapsed,session.view().phase],[31,'complete']);
    }
  }

  const txIndex=normal.indexOf(plan.key);
  const tamper=handoff?[
    state=>{state.localHandoffState.complete.readyRevision--;},
    state=>{state.localHandoffState.complete.participants.pop();},
  ]:[
    state=>{state.undertakingReceipt.signerId='point-site2-4';},
    state=>{state.undertakingReceipt.prerequisites[0].revision--;},
  ];
  for(const mutate of [...tamper,state=>{state.history[txIndex].event.type='researched';},
    state=>{state.consentReceipt[plan.reference]--;}]) {
    const bad=JSON.parse(archived.raw);
    mutate(bad.state);
    await assert.rejects(fresh().loadSave(JSON.stringify(bad)),{code:'invalid-save-state'});
  }
  await assert.rejects(fresh().loadSave(oldArchive.raw),{code:'unsupported-reader'});

  const {localHandoff,subjectAgreement,materialInputs,...plain}=mapping;
  const weakVerbs=handoff?{'do-witness':'read','do-handover':'ask'}:{'do-reason':'ask','do-sign':'ask'};
  const fake=compileCandidateComparison(original,rowId,ledger[rowId],{...plain,actions:mapping.actions.map(([verb,id])=>
    [weakVerbs[id]??verb,id])});
  const fakeBytes=Buffer.from(json(fake.pack)), packSha256=sha(fakeBytes);
  const fakeBinding={...row.binding,packSha256,bundleSha256:digest({packSha256,sourceMap:fake.sourceMap})};
  const weak=()=>world.createFixedCaseConsumer({manifest:[fakeBinding],readPack:()=>fakeBytes,sha256:sha});
  const sameScore=normal.reduce((session,id)=>submitted(session,command,pointers(fake.sourceMap),id),
    await weak().createRun(fakeBinding,7));
  assert.deepEqual(result(await cold(weak,sameScore)),result(archived));
  assert.equal(snapshot(sameScore).history[txIndex].event.type,'researched');
  assert.equal(snapshot(sameScore).localHandoffState??snapshot(sameScore).undertakingReceipt??null,null);
  const rebound=JSON.parse(sameScore.raw);
  rebound.binding=row.binding;
  await assert.rejects(fresh().loadSave(JSON.stringify(rebound)),{code:'invalid-save-state'});
  return {row:rowId,main:result(archived),alternate:result(swapped.get('send')[0]),transactionRevision:txIndex+1,
    packSha256:row.binding.packSha256,sourceMapSha256:row.sourceMapSha256,bundleSha256:row.binding.bundleSha256};
}

const [partial,oldPartial]=await Promise.all([currentDirectory.openPartialDirectory(read),priorDirectory.openPartialDirectory(prior.read)]);
assert.deepEqual([prior.directory.rows.size,directory.rows.size,oldPartial.cases.size,partial.cases.size],[64,66,2,2]);
assert.deepEqual([...directory.rows.keys()].filter(id=>!prior.directory.rows.has(id)).sort(),Object.keys(plans).sort());
const runtimePins=({runtime})=>Object.fromEntries(Object.entries(runtime).filter(([id])=>id!=='tools/unified/rows.mjs'));
assert.deepEqual(runtimePins(directory.fingerprints),runtimePins(prior.directory.fingerprints));
for(const [oldRows,newRows,oldKey,newKey] of [
  [prior.directory.rows,directory.rows,priorSlots.slotKey,slots.slotKey],
  [oldPartial.cases,partial.cases,priorSlots.partialSlotKey,slots.partialSlotKey],
]) {
  for(const [id,previous] of oldRows) {
    const current=newRows.get(id);
    assert.deepEqual({...current,runtimeSha256:null},{...previous,runtimeSha256:null},id);
    assert.equal(newKey(current),oldKey(previous),id);
    assert.deepEqual(await read(current.binding.path),await prior.read(previous.binding.path),id);
    assert.deepEqual(await read(current.sourceMap),await prior.read(previous.sourceMap),id);
  }
}
for(const id of ['lost.r07','uprising.r05','fall.r10']) {
  const {session}=await execute(prior,prior.directory.rows.get(id),primaryRoutes[id].slice(0,-1));
  await cold(directory.consumer,session);
}
const cases=[];
for(const [id,plan] of Object.entries(plans)) cases.push(await verify(id,plan));
console.log(json({cases,preserved:64,partials:2,runtimeSha256:directory.catalog.runtimeSha256}));
