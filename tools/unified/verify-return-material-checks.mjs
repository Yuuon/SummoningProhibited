import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {returnMaterialChecks} from '../story-migration/return-material-checks-comparison.mjs';
import {alternateRoutes,primaryRoutes} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacyRoot,sourceRoot]=process.argv.slice(2);
assert(root&&baseline&&legacyRoot&&sourceRoot,
  'Usage: node tools/unified/verify-return-material-checks.mjs BUILD_64 BUILD_62 LEGACY_READER CANDIDATE_DATA');
const from=(dir,path)=>import(pathToFileURL(resolve(dir,path)));
const [build,prior,world,legacy,legacyAdapter,slots,oldSlots,currentDirectory,oldDirectory]=await Promise.all([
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
const score=session=>[session.view().elapsed,session.view().report?.score??session.view().report?.breakdown.total,
  session.view().report?.endingId];
const plans={
  'outsider.r08':{checks:[['secret',['private','page'],[]],['origin',['id-b'],['secret']]],
    missing:['do-private','do-page'],refuseAfter:'do-secret',alternate:[11,100],
    reads:{'id-b':['site1','point-site1-2',3],page:['site0','point-site0-3',4],private:['site2','point-site2-3',5]}},
  'fall.r10':{checks:[['safe',['route','receive'],[]]],missing:['do-route','do-receive'],refuseAfter:'open',alternate:[13,96],
    reads:{patrol:['site0','point-site0-3',4],route:['site0','point-site0-4',5],receive:['site2','point-site2-3',6]}},
};

function submit(session,builder,source,id) {
  const view=session.view();
  const result=session.submit(builder(view,choose(view,source,id)));
  assert(result.ok,id+' '+JSON.stringify(result.reason));
  return result.session;
}

function deny(session,request,reason,args=request.args) {
  const raw=session.raw;
  const response=session.submit({...request,revision:session.view().revision,args});
  assert.equal(response.ok,false,request.actionId);
  if(reason) assert.equal(response.reason.code,reason,request.actionId);
  assert.equal(response.session,undefined);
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
  const row=directory.rows.get(rowId), map=await directory.sourceMap(row);
  const bytes=await read(row.binding.path), pack=JSON.parse(bytes);
  const original=await readFile(join(sourceRoot,map.source.file)), source=JSON.parse(original);
  const oldBinding={contract:'legacy-v03',readerVersion:'1',bundleSha256:null,caseId:source.id,configId:source.configId,
    packVersion:source.version,packSha256:sha(original),path:map.source.file};
  const fresh=directory.consumer, old=()=>legacy.createFixedCaseConsumer({manifest:[oldBinding],readPack:()=>original});
  const mapping=returnMaterialChecks[rowId], mapped=pointers(map);
  const keys=new Map([...mapped].map(([id,{id:sourceId}])=>[sourceId,id]));
  assert.equal(sha(original),mapping.sha256);
  assert.equal(sha(bytes),row.binding.packSha256);
  assert.equal(sha(await read(row.sourceMap)),row.sourceMapSha256);
  assert.equal(row.binding.bundleSha256,digest({packSha256:sha(bytes),sourceMap:map}));
  assert.equal(row.binding.readerVersion,'unified-1');
  assert.deepEqual([row.cells,Object.keys(map.actions).length,Object.keys(map.edges).length,pack.story.nodes.length,
    pack.world.facts.length,pack.world.negotiation.offers.length],[mapping.cells,11,6,9,7,1]);
  assert.deepEqual(pack.world.inventory,[]);
  assert.deepEqual(pack.world.returnSites,[{at:'site2',policy:'voluntary'}]);
  assert.deepEqual(map.agreements,{agree:'/fieldNegotiation/agreements/agree'});
  for(const [i,action] of source.actions.entries()) assert.equal(mapped.get(keys.get(action.id)).path,'/actions/'+i);
  for(const [i,edge] of source.edges.entries()) {
    assert.equal(mapped.get(keys.get(edge.id)).path,'/edges/'+i);
    const {from,to,cost}=pack.world.links.find(({id})=>id===edge.id);
    assert.deepEqual([from,to,cost],[edge.from,edge.to,edge.cost]);
  }
  for(const [fact,[at,target,index]] of Object.entries(plan.reads)) {
    assert.deepEqual([source.actions[index].at,source.actions[index].target,source.actions[index].grant],[at,target,fact]);
    assert.equal(pointer(source,map.evidence[fact]).source,target);
    const readTopic=pack.world.fieldwork.topics.find(({id})=>id===fact);
    assert.deepEqual([readTopic.at,readTopic.target,readTopic.kind,readTopic.requires??[]],
      [at,target,'read',source.actions[index].requires??[]]);
  }
  assert.deepEqual(pack.world.negotiation.materialChecks,plan.checks.map(([resultFact,materials,requires])=>
    ({at:'site2',target:'subject',materials,requires,excludes:['refusal0'],requiresOpened:true,resultFact,cost:1})));
  for(const [fact,materials,depends] of plan.checks) {
    const origin=map.actions['compare:subject:'+fact];
    const originalAction=pointer(source,origin.path);
    assert.deepEqual([originalAction.at,originalAction.target,originalAction.afterIdentity,originalAction.cost,
      originalAction.visibleWhen.excludes,pointer(source,origin.opening),pointer(source,origin.result)],
    ['site2','subject',true,1,['refusal0'],'open',fact]);
    assert.deepEqual(origin.materials.map(path=>pointer(source,path)),materials);
    assert.deepEqual(origin.dependencies.map(path=>pointer(source,path)),depends);
    assert.equal(new Set(materials.map(id=>pointer(source,map.evidence[id]).source)).size,materials.length);
  }
  const finish=plan.checks.at(-1)[0];
  assert.deepEqual(pack.world.negotiation.offers[0].requires,[finish]);
  if(rowId==='outsider.r08') {
    assert.equal(map.evidence['id-b'],'/evidence/1');
    assert.equal(pointer(source,map.relations['link-id-b-origin']).id,'link-id-b-origin');
  } else assert.deepEqual(source.actions[5].requires,['patrol']);

  const starts=await Promise.all([fresh().createRun(row.binding,7),old().createRun(oldBinding,7)]);
  const both=([world,legacy],id)=>[submit(world,command,mapped,id),submit(legacy,oldCommand,new Map(),id)];
  const coldPair=([world,legacy])=>Promise.all([cold(fresh,world),cold(old,legacy)]);
  async function walk(route,start=starts) {
    let pair=start;
    const stages=new Map();
    for(const id of route) {
      pair=await coldPair(both(pair,id));
      const [world,legacy]=pair.map(session=>session.view());
      const summary=view=>[view.revision,view.elapsed,view.phase,view.position,view.evidence.map(({id,kind})=>[id,kind])];
      assert.deepEqual(summary(world),summary(legacy),id);
      stages.set(id,pair);
    }
    return stages;
  }
  const route=primaryRoutes[rowId], stages=await walk(route), alternate=await walk(alternateRoutes[rowId]);
  assert.deepEqual(stages.get('send').map(score),[[11,100,'agree'],[11,100,'agree']]);
  assert.deepEqual(alternate.get('send').map(score),Array(2).fill([...plan.alternate,'agree']));
  const [archived,oldArchive]=stages.get('send'), history=snapshot(archived).history;
  assert.equal(archived.view().revision,12);
  assert.deepEqual(history.slice(-3).map(({event})=>event.type),['compared','agreed','returned']);
  const historyReads=history.filter(({event})=>event.type==='researched').map(({event})=>[event.variant,event.target]);
  for(const [fact,[,target]] of Object.entries(plan.reads)) assert(historyReads.some(entry=>entry[0]===fact&&entry[1]===target));
  const compared=entries=>entries.filter(({event})=>event.type==='compared').map(({event,args})=>
    [event.at,event.target,event.variant,event.facts,args.materialIds]);
  const expectedChecks=plan.checks.map(([fact,materials])=>['site2','subject',fact,[fact],materials]);
  assert.deepEqual(compared(history),expectedChecks);
  assert.deepEqual(compared(snapshot(alternate.get('send')[0]).history),expectedChecks);
  assert.deepEqual(snapshot(archived).inventory,{});
  const [consented]=stages.get('agree'), receipt=consented.view().consentReceipt;
  assert.deepEqual([receipt.recipientId,receipt.offerId,receipt.revision,receipt.consent],['subject','agree',11,true]);
  assert.equal(consented.view().report,null);
  assert.deepEqual(consented.view().actions.filter(action=>action.enabled).map(({id})=>id),['return:subject']);
  const req=id=> {
    const stage=route.indexOf(id), session=stages.get(route[stage-1])[0];
    return command(session.view(),choose(session.view(),mapped,id));
  };
  deny(stages.get('do-'+finish)[0],req('send'),'unavailable');
  deny(consented,req('send'),'unavailable',{targetId:'point-site2-3'});
  deny(consented,req('agree'),'unavailable');
  deny(archived,req('send'),'unavailable');
  const [closed]=stages.get('identify');
  for(const [fact] of plan.checks) deny(closed,req('do-'+fact),'unavailable');
  for(const [fact,materials] of plan.checks) {
    const id='do-'+fact, before=stages.get(route[route.indexOf(id)-1])[0], request=req(id);
    for(const materialIds of [materials.slice(0,-1),[...materials,materials[0]],materials.map(()=> 'id-a')]) {
      deny(before,request,'unavailable',{...request.args,materialIds});
    }
    deny(before,request,'unavailable',{...request.args,targetId:'point-site2-3'});
    deny(stages.get(id)[0],request,'alreadyDone');
  }
  const firstCheck='do-'+plan.checks[0][0], beforeFirst=route.slice(0,route.indexOf(firstCheck));
  deny(stages.get('do-id-b')[0],req(firstCheck),'unavailable');
  const oldReady=stages.get(beforeFirst.at(-1))[1];
  const oldCheck=oldCommand(oldReady.view(),choose(oldReady.view(),new Map(),firstCheck));
  for(const omitted of plan.missing) {
    const [world,legacy]=[...(await walk(beforeFirst.filter(id=>id!==omitted))).values()].at(-1);
    deny(world,req(firstCheck),'worldConditionRequired');
    deny(legacy,oldCheck,'evidenceRequired');
  }
  if(rowId==='outsider.r08') deny(stages.get('open')[0],req('do-origin'),'worldConditionRequired');
  else deny(starts[0],req('do-route'),'worldConditionRequired');
  const [refused,oldRefused]=await coldPair(both(stages.get(plan.refuseAfter),'do-refusal0'));
  assert.deepEqual([last(refused).type,refused.view().consentReceipt,refused.view().report],['refused',null,null]);
  assert.deepEqual([refused.view().elapsed,oldRefused.view().elapsed],[10,10]);
  for(const id of [firstCheck,'do-'+finish,'agree','send']) deny(refused,req(id),'unavailable');
  deny(stages.get('do-'+finish)[0],{actionId:'raise:subject:refusal0',args:{targetId:'subject'}},'unavailable');

  for(const id of [...plan.checks.map(([fact])=>'do-'+fact),'agree']) {
    const near=stages.get(route[route.indexOf(id)-1]);
    for(const elapsed of [30,31]) {
      const delta=elapsed-near[0].view().elapsed;
      const detour=[...(delta%2?['go-2-0','go-0-1','go-1-2']:[]),
        ...Array.from({length:(delta-(delta%2?3:0))/2},()=>['go-2-0','go-0-2']).flat()];
      const before=[...(await walk(detour,near)).values()].at(-1);
      assert.equal(before[0].view().elapsed,elapsed);
      const after=await coldPair(both(before,id));
      assert.equal(after[0].view().elapsed,elapsed+1);
      if(elapsed===31) {
        assert.deepEqual([after[0].view().phase,last(after[0]).type,after[0].view().consentReceipt],['failed','exhausted',null]);
        assert.deepEqual(after[0].view().evidence,before[0].view().evidence);
      } else if(id==='agree') assert.deepEqual((await coldPair(both(after,'send'))).map(score),[[31,60,'agree'],[31,60,'agree']]);
      else assert.equal(last(after[0]).type,'compared');
    }
  }

  const firstIndex=history.findIndex(({event})=>event.type==='compared');
  for(const mutate of [
    state=>{state.history[firstIndex].event.type='researched';},
    state=>{state.history[firstIndex].args.materialIds=['id-a'];},
    state=>{state.history[0].event.facts.push(finish);},
    state=>{state.consentReceipt=null;},
  ]) {
    const bad=JSON.parse(archived.raw);
    mutate(bad.state);
    await assert.rejects(fresh().loadSave(JSON.stringify(bad)),{code:'invalid-save-state'});
  }
  const invalidBinding=JSON.parse(archived.raw);
  invalidBinding.binding.readerVersion='unified-2';
  await assert.rejects(fresh().loadSave(JSON.stringify(invalidBinding)),{code:'pack-not-registered'});
  await assert.rejects(fresh().loadSave(oldArchive.raw),{code:'unsupported-reader'});

  const weakened=rowId==='outsider.r08'?{...mapping,materialInputs:{'do-origin':['id-b']},
    actions:mapping.actions.map(([verb,id])=>[id==='do-secret'?'ask':verb,id])}:
    {...mapping,materialInputs:{'do-safe':['route']}};
  const fake=compileCandidateComparison(original,rowId,ledger[rowId],weakened);
  const fakeBytes=Buffer.from(json(fake.pack)), packSha256=sha(fakeBytes);
  const fakeBinding={...row.binding,packSha256,bundleSha256:digest({packSha256,sourceMap:fake.sourceMap})};
  const weak=()=>world.createFixedCaseConsumer({manifest:[fakeBinding],readPack:()=>fakeBytes,sha256:sha});
  const falsePositive=route.reduce((session,id)=>submit(session,command,pointers(fake.sourceMap),id),
    await weak().createRun(fakeBinding,7));
  assert.deepEqual(score(await cold(weak,falsePositive)),[11,100,'agree']);
  assert.deepEqual(compared(snapshot(falsePositive).history),rowId==='outsider.r08'?expectedChecks.slice(1):
    [['site2','subject','safe',['safe'],['route']]]);
  const wrongHistory=JSON.parse(falsePositive.raw);
  wrongHistory.binding=row.binding;
  await assert.rejects(fresh().loadSave(JSON.stringify(wrongHistory)),{code:'invalid-save-state'});
  return {row:rowId,packSha256:row.binding.packSha256,sourceMapSha256:row.sourceMapSha256,bundleSha256:row.binding.bundleSha256,
    comparisons:expectedChecks,main:score(archived),alternate:score(alternate.get('send')[0]),refusal:refused.view().revision};
}

const [partial,oldPartial]=await Promise.all([currentDirectory.openPartialDirectory(read),oldDirectory.openPartialDirectory(prior.read)]);
assert.deepEqual([prior.directory.rows.size,directory.rows.size,oldPartial.cases.size,partial.cases.size],[62,64,2,2]);
assert.deepEqual([...directory.rows.keys()].filter(id=>!prior.directory.rows.has(id)).sort(),Object.keys(plans).sort());
const runtimePins=({runtime})=>Object.fromEntries(Object.entries(runtime).filter(([id])=>id!=='tools/unified/rows.mjs'));
assert.deepEqual(runtimePins(directory.fingerprints),runtimePins(prior.directory.fingerprints));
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
for(const id of ['cult.r07','outsider.r09']) {
  const {session}=await execute(prior,prior.directory.rows.get(id),primaryRoutes[id].slice(0,-1));
  await cold(directory.consumer,session);
}
const cases=[];
for(const [id,plan] of Object.entries(plans)) cases.push(await verify(id,plan));
console.log(json({cases,preserved:62,partials:2,runtimeSha256:directory.catalog.runtimeSha256}));
