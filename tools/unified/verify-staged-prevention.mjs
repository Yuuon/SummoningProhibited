import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {stagedPreventions} from '../story-migration/staged-prevention-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {primaryRoutes,alternateRoutes,trendR04Revisit,uprisingR11PublishFirst} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacy,candidates]=process.argv.slice(2);
assert(root&&baseline&&legacy&&candidates,'Usage: verify-staged-prevention.mjs BUILD BUILD_79 LEGACY_READER CANDIDATE_DATA');
const from=(dir,file)=>import(pathToFileURL(resolve(dir,file)));
const build=await loadBuild(root), prior=await loadBuild(baseline);
const {directory,read}=build, fresh=directory.consumer;
const world=await from(root,'tools/unified/consumer-core.mjs');
const {createSystemExploration}=await from(root,'dist/system-exploration.mjs');
const old=await from(legacy,'tools/fixed-case/consumer.mjs');
const adapters=[build.buildV03Command,(await from(legacy,'dist/v03-adapter.mjs')).buildV03Command];
async function cold(make,session) {
  const restored=await make().loadSave(session.raw);
  assert.equal(restored.raw,session.raw);
  assert.deepEqual(restored.view(),session.view());
  assert.deepEqual(restored.reviewField(),session.reviewField());
  return restored;
}
const score=s=>[s.view().revision,s.view().elapsed,s.view().report?.score??s.view().report?.breakdown.total,s.view().report?.endingId];
const comparable=({revision,position,phase,elapsed,evidence})=>[revision,position,phase,elapsed,evidence.map(e=>[e.id,e.kind])];

const expected={
  'uprising.r11':{finish:'do-reveal',event:'material-disclosed',third:uprisingR11PublishFirst,
    paths:[[5,8,100],[2,11,98],[3,6,90]]},
  'trend.r04':{finish:'do-takeover',event:'local-handoff-completed',third:trendR04Revisit,
    paths:[[9,10,100],[11,12,96],[11,14,92]]},
};

async function verify(id,{finish,event,third,paths}) {
  const row=directory.rows.get(id), mapping=stagedPreventions[id];
  const map=await directory.sourceMap(row), origins=[pointers(map),new Map()];
  const pack=JSON.parse(await read(row.binding.path));
  const original=await readFile(join(candidates,map.source.file)), source=JSON.parse(original);
  const ledger=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url))).rows[id];
  const oldBinding={contract:'legacy-v03',readerVersion:'1',caseId:source.id,configId:source.configId,
    packVersion:source.version,packSha256:sha(original),bundleSha256:null,path:map.source.file};
  const readers=[fresh,()=>old.createFixedCaseConsumer({manifest:[oldBinding],readPack:()=>original})];
  const start=await Promise.all(readers.map((make,i)=>make().createRun([row.binding,oldBinding][i],7)));

  const pointer=path=>path.slice(1).split('/').reduce((o,k)=>o[k],source);
  const bySource=new Map([...origins[0]].map(([actionId,entry])=>[entry.id,{actionId,...entry}]));
  assert.deepEqual([row.cells,row.binding.readerVersion,sha(original),digest(pack),row.binding.bundleSha256],
    [mapping.cells,'unified-18',mapping.sha256,row.binding.packSha256,digest({packSha256:digest(pack),sourceMap:map})]);
  assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length],[11,9,6]);
  assert.deepEqual(map.target,{caseId:pack.id});
  for(const [i,a] of source.actions.entries()) assert.equal(bySource.get(a.id).path,'/actions/'+i);
  for(const [i,a] of source.edges.entries()) assert.equal(bySource.get(a.id).path,'/edges/'+i);
  const stop='do-stop', final=source.actions[7].grant;
  const stopMap=bySource.get(stop).prevention;
  assert.equal(stopMap.completion,'/actions/7');
  assert.equal(pointer(stopMap.result).id,'stop');
  const disclosure=pack.world.publicDisclosure;
  const publish=s=>s.publicDisclosureState[disclosure.recordId].publish;
  if(disclosure) {
    assert.equal(pointer(stopMap.target),'point-site1-3');
    assert.deepEqual(bySource.get(finish).inputs.map(p=>[pointer(p.requires),pointer(p.source)]),
      [['raw','point-site0-3'],['protect','point-site2-3'],['stop','point-site1-3']]);
  } else {
    assert.deepEqual(stopMap.inputs.map(p=>[pointer(p.requires),pointer(p.source),pointer(p.action).id]),
      [['risk','point-site0-3','do-risk'],['receipt','point-site2-3','do-receipt']]);
    assert.deepEqual(map.localHandoff.preventionInput,{requires:'/actions/7/requires/0',action:'/actions/6',result:'/evidence/4'});
  }

  const commands=new Map();
  async function walk(steps,pair=start) {
    const stages=[pair];
    for(const step of steps) {
      const requests=pair.map((s,i)=>adapters[i](s.view(),choose(s.view(),origins[i],step)));
      if(!commands.has(step)) commands.set(step,requests);
      pair=await Promise.all(pair.map((s,i)=>{
        const result=s.submit(requests[i]);
        assert(result.ok,step+' '+JSON.stringify(result.reason));
        return cold(readers[i],result.session);
      }));
      assert.deepEqual(...pair.map(s=>comparable(s.view())),step);
      stages.push(pair);
    }
    return stages;
  }
  function deny(pair,step) {
    for(const [i,s] of pair.entries()) {
      const raw=s.raw, result=s.submit({...commands.get(step)[i],revision:s.view().revision});
      assert(!result.ok&&!result.session,step);
      assert.equal(s.raw,raw);
    }
  }

  const route=primaryRoutes[id], [main,alternate]=await Promise.all([walk(route),walk(alternateRoutes[id])]);
  const state=pair=>snapshot(pair[0]);
  for(const [i,stages] of [main,alternate,await walk(third)].entries()) {
    const [seen,done,points]=paths[i], before=state(stages[seen-1]), stopped=state(stages[seen]);
    assert.equal(before.preventionState.result,null);
    const record=stopped.preventionState.result;
    assert.deepEqual(record,stopped.history.at(-1).event.prevention);
    assert.deepEqual([record.sourceAction,record.revision,record.resultFact,stopped.preventionState.status],
      [stop,seen,'stop','prevented']);
    const revision=step=>1+state(stages[done]).history.findIndex(({id})=>id===bySource.get(step).actionId);
    if(disclosure) {
      assert.deepEqual(record,{sourceAction:stop,target:'point-site1-3',at:'site1',revision:seen,resultFact:'stop'});
      assert.equal(publish(stopped),null);
      assert.equal(stopped.verified,null);
    } else {
      const spec=pack.world.negotiation.materialChecks[0].prevention;
      assert.deepEqual(record,{sourceAction:stop,at:'site2',subject:'subject',revision:seen,resultFact:'stop',
        identityRevision:revision('identify'),openedRevision:revision('open'),
        inputs:spec.inputs.map(input=>({...input,revision:revision('do-'+input.fact)}))});
      assert.equal(stopped.localHandoffState.complete,null);
    }
    const completed=state(stages[done]), agreed=state(stages.at(-2));
    assert.deepEqual(completed.preventionState,{status:'completed',result:record,completionRevision:done});
    assert.equal(completed.history.at(-1).event.type,event);
    if(disclosure) {
      const published=publish(completed);
      assert.deepEqual(published,completed.history.at(-1).event.disclosure);
      assert.deepEqual([published.target,published.at,published.preventionRevision,published.revision,published.resultFact],
        ['point-site2-3','site2',seen,done,final]);
      assert.deepEqual(published.inputs.map(input=>input.revision),[revision('do-raw'),revision('do-protect'),seen]);
      assert.equal(published.credentialRevision,revision('do-protect'));
      assert.equal(agreed.consentReceipt.disclosureRevision,done);
      assert.equal(completed.verified,i===1?'subject':null);
    } else {
      const handoff=completed.localHandoffState.complete;
      assert.deepEqual([handoff.at,handoff.hotspotId,handoff.preventionRevision,handoff.revision,handoff.sourceFact],
        ['site2','point-site2-3',seen,done,final]);
      assert.deepEqual(handoff,completed.history.at(-1).event.handoff);
      assert.equal(agreed.consentReceipt.handoffRevision,done);
    }
    assert.equal(completed.consentReceipt,null);
    assert.deepEqual([agreed.consentReceipt.recipientId,agreed.consentReceipt.consent,agreed.consentReceipt.revision,
      agreed.consentReceipt.preventionRevision,agreed.history.at(-1).event.preventionRevision,agreed.report],
      ['subject',true,stages.length-2,seen,seen,null]);
    assert.deepEqual(stages.at(-1).map(score),Array(2).fill([stages.length-1,stages.length-2,points,'agree']));
    assert.equal(state(stages.at(-1)).history.at(-1).event.type,'returned');
    deny(stages[seen],stop);
    deny(stages[seen],'agree');
    deny(stages[done],finish);
    deny(stages[done],'send');
    deny(stages.at(-1),'send');
  }
  const [seen,done]=paths[0];
  if(disclosure) {
    for(const missing of ['do-raw','do-protect',stop]) {
      const prefix=route.slice(0,done-1).filter(step=>step!==missing);
      deny((await walk(prefix)).at(-1),finish);
    }
    deny(alternate[10],'agree');
  } else {
    for(const missing of ['do-risk','do-receipt','open','identify']) {
      const prefix=route.slice(0,seen-1).filter(step=>step!==missing&&(missing!=='identify'||step!=='open'));
      deny((await walk(prefix)).at(-1),stop);
    }
  }
  const windows=disclosure?[(await walk('do-id-b go-0-1 do-id-a go-1-2 identify open'.split(' '))).at(-1),
    alternate[9],alternate[10]]:[alternate[6],main[seen-1],main[seen]];
  for(const ready of windows) {
    const refused=(await walk(['do-refusal0'],ready)).at(-1);
    assert.deepEqual(state(refused).preventionState,{...state(ready).preventionState,status:'refused'});
    assert.equal(state(refused).history.at(-1).event.type,'refused');
    for(const step of [stop,finish,'agree','send']) deny(refused,step);
    if(disclosure&&!state(ready).preventionState.result) {
      const back=(await walk(['go-2-1'],refused)).at(-1);
      deny(back,stop);
    }
  }
  deny(main[seen-1],finish);
  deny(main[10],'do-refusal0');
  deny((await walk(['go-2-1'],main[done-1])).at(-1),finish);

  // Exercise real map cycles and both fixed readers on the deadline.
  for(const [step,index,type] of [[stop,seen-1,disclosure?'site-prevented':'compared'],[finish,done-1,event],['agree',10,'agreed']]) {
    const site=state(main[index]).position.slice(-1);
    for(const elapsed of [30,31]) {
      const other=site==='2'?'1':'2';
      const moves=(elapsed-index)%2?['go-'+site+'-0','go-0-'+other,'go-'+other+'-'+site]:[];
      while(moves.length<elapsed-index) moves.push('go-'+site+'-'+other,'go-'+other+'-'+site);
      const before=(await walk(moves,main[index])).at(-1), after=(await walk([step],before)).at(-1);
      const a=state(before), b=state(after);
      assert.deepEqual([a.elapsed,b.elapsed],[elapsed,elapsed+1]);
      if(elapsed===30) {
        assert.deepEqual([b.phase,b.history.at(-1).event.type],['explore',type]);
        if(step===stop) assert.equal(b.preventionState.result.revision,31);
        if(step==='agree') for(const s of (await walk(['send'],after)).at(-1))
          assert.deepEqual([s.view().elapsed,s.view().phase],[31,'complete']);
      } else {
        assert.deepEqual([b.phase,b.history.at(-1).event.type,b.consentReceipt],['failed','exhausted',null]);
        assert.deepEqual(b.preventionState,a.preventionState);
        assert.deepEqual(b.evidence,a.evidence);
        assert.deepEqual(b.localHandoffState,a.localHandoffState);
        assert.deepEqual(b.publicDisclosureState,a.publicDisclosureState);
        deny(after,'send');
      }
    }
  }
  const runtime=createSystemExploration(pack,{fixedBinding:row.binding});
  function reject(pair,step,mutate,args) {
    const state=snapshot(pair[0]), req=commands.get(step)[0];
    mutate(state);
    const result=runtime.v03Dispatch(state,{...req,revision:state.revision,args:{...req.args,...args}});
    assert(!result.ok&&result.state===state,step);
  }
  reject(main[seen-1],stop,()=>{},disclosure?{targetId:'subject'}:{materialIds:['receipt','risk']});
  reject(main[done-1],finish,()=>{},{targetId:'subject'});
  reject(main[done-1],finish,s=>{delete s.history[seen-1].event.prevention;});
  reject(main[done-1],finish,s=>{s.history[seen-1].event.type='researched';});
  reject(main[done-1],finish,s=>{s.preventionState.result.revision--;});
  reject(main[11],'send',()=>{},{targetId:'point-site2-3'});
  const edits=[
    s=>{delete s.history[seen-1].event.prevention;},
    s=>{s.history[seen-1].event.type='researched';},
    s=>{s.history[seen-1].event.prevention.revision--;},
    s=>{s.preventionState.result=null;},
    s=>{s.history[disclosure?6:5].event.target='subject';},
    s=>{s.history[done-1].event.type='researched';},
    ...(disclosure?[
      s=>{publish(s).preventionRevision--;},
      s=>{publish(s).credentialRevision--;},
      s=>{publish(s).inputs.reverse();},
      s=>{publish(s).inputs[0].source='subject';},
    ]:[
      s=>{s.preventionState.result.inputs[1].revision--;},
      s=>{s.localHandoffState.complete.preventionRevision--;},
    ]),
    s=>{s.preventionState.completionRevision--;},
  ];
  for(const change of edits) {
    reject(main[10],'agree',change);
    reject(main[11],'send',change);
    const bad=JSON.parse(main[11][0].raw);
    change(bad.state);
    await assert.rejects(fresh().loadSave(JSON.stringify(bad)),{code:'invalid-save-state'});
  }
  reject(main[11],'send',s=>{s.consentReceipt.preventionRevision--;});
  reject(main[11],'send',s=>{s.consentReceipt[disclosure?'disclosureRevision':'handoffRevision']--;});
  for(const index of [seen,done,11,12]) {
    const forged=JSON.parse(main[index][0].raw);
    if(index===seen) forged.state.history[seen-1].event.at='site0';
    else if(index===done) delete forged.state.history[done-1].event[disclosure?'disclosure':'handoff'];
    else forged.state.consentReceipt.preventionRevision--;
    await assert.rejects(fresh().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
  }

  function fixture(pack,map,readerVersion=world.readerVersionForPack(pack)) {
    const bytes=Buffer.from(json(pack)), packSha256=sha(bytes);
    const binding={...row.binding,readerVersion,packSha256,bundleSha256:digest({packSha256,sourceMap:map})};
    return {binding,make:()=>world.createFixedCaseConsumer({manifest:[binding],readPack:()=>bytes,sha256:sha})};
  }
  for(const version of ['unified-1','unified-17']) {
    const wrong=fixture(pack,map,version);
    await assert.rejects(wrong.make().createRun(wrong.binding,7),{code:'pack-reader-mismatch'});
  }
  await assert.rejects(fresh().loadSave(main.at(-1)[1].raw),{code:'unsupported-reader'});
  for(const change of disclosure?[
    w=>{delete w.publicDisclosure.prevention;},
    w=>{w.publicDisclosure.publish.inputs.reverse();},
    w=>{w.publicDisclosure.prevention.target='subject';},
    w=>{w.publicDisclosure.prevention.at='site2';},
  ]:[
    w=>{delete w.localHandoff.preventionInput;},
    w=>{w.localHandoff.hotspot='subject';},
    w=>{w.negotiation.materialChecks[0].prevention.inputs.reverse();},
    w=>{w.negotiation.materialChecks[0].prevention.completion='stop';},
  ]) {
    const bad=structuredClone(pack);
    change(bad.world);
    const invalid=fixture(bad,map);
    await assert.rejects(invalid.make().createRun(invalid.binding,7),{code:'invalid-pack'});
  }
  for(const i of [2,3]) {
    const claim=structuredClone(source);
    claim.evidence[i].kind='claim';
    const bytes=Buffer.from(json(claim)), sha256=sha(bytes);
    assert.throws(()=>compileCandidateComparison(bytes,id,{...ledger,candidate:{...ledger.candidate,sha256}},
      {...mapping,sha256}),/\/actions\//);
  }

  // The archived score alone cannot distinguish two plain readings from
  // a real stop followed by the separate transaction.
  const control=compileCandidateComparison(original,id,ledger,{cells:mapping.cells,field:mapping.field,sha256:mapping.sha256,
    actions:mapping.actions.map(([verb,key])=>[key===stop&&!disclosure?'ask':[stop,finish].includes(key)?'read':verb,key])});
  const weak=fixture(control.pack,control.sourceMap);
  const falseBinding=fixture(control.pack,control.sourceMap,'unified-18');
  await assert.rejects(falseBinding.make().createRun(falseBinding.binding,7),{code:'pack-reader-mismatch'});
  let s=await weak.make().createRun(weak.binding,7);
  for(const step of route) {
    const view=s.view();
    s=s.submit(adapters[0](view,choose(view,pointers(control.sourceMap),step))).session;
    if(step===stop||step===finish) {
      const read=snapshot(await cold(weak.make,s)).history.at(-1);
      assert.equal(read.event.type,'researched');
      reject(main[10],'agree',state=>{state.history[(step===stop?seen:done)-1]=read;});
    }
  }
  assert.deepEqual(score(await cold(weak.make,s)),score(main.at(-1)[0]));
  assert.equal(snapshot(s).consentReceipt.preventionRevision,undefined);
  await assert.rejects(fresh().loadSave(s.raw),{code:'pack-not-registered'});
  await assert.rejects(fresh().loadSave(JSON.stringify({...JSON.parse(s.raw),binding:row.binding})),{code:'invalid-save-state'});
  return {id,paths,refusalAfterStop:true,exhaustion:true};
}

const results=[];
for(const [id,plan] of Object.entries(expected)) results.push(await verify(id,plan));

async function catalogs(build,root) {
  const {openPartialDirectory}=await from(root,'tools/unified/directory.mjs');
  const {slotKey,partialSlotKey}=await from(root,'tools/unified/slots.mjs');
  return [[build.directory.rows,slotKey],[(await openPartialDirectory(build.read)).cases,partialSlotKey]];
}
const before=await catalogs(prior,baseline), after=await catalogs(build,root);
assert.deepEqual(before.map(([rows])=>rows.size),[79,2]);
assert.deepEqual(after.map(([rows])=>rows.size),[79+Object.keys(expected).length,2]);
for(const id of Object.keys(expected)) assert(!prior.directory.rows.has(id));
for(const [index,[rows,key]] of before.entries()) for(const [id,old] of rows) {
  const [next,keyFor]=after[index], current=next.get(id);
  assert.deepEqual({...current,runtimeSha256:null},{...old,runtimeSha256:null},id);
  assert.equal(keyFor(current),key(old));
  for(const path of [old.binding.path,old.sourceMap]) assert.deepEqual(await read(path),await prior.read(path));
}
const older=['pursuit.r11','fall.r11','pursuit.r06','lost.r11','cult.r12','uprising.r12'];
for(const key of older) {
  const record=prior.directory.rows.get(key), route=primaryRoutes[key];
  const {session:archive,source:oldMap}=await execute(prior,record,route);
  for(const length of [route.length-4,route.length-3,route.length-2,route.length-1,route.length]) {
    const {session}=await execute(prior,record,route.slice(0,length));
    let restored=await cold(fresh,session);
    for(const step of route.slice(length)) {
      const view=restored.view();
      restored=restored.submit(build.buildV03Command(view,choose(view,oldMap,step))).session;
    }
    assert.equal(restored.raw,archive.raw,key);
  }
}
console.log(json({results,older}));
