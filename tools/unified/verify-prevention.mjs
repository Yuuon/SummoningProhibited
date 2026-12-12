import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {preventionChecks} from '../story-migration/prevention-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {primaryRoutes,alternateRoutes} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacy,candidates]=process.argv.slice(2);
assert(root&&baseline&&legacy&&candidates,'Usage: verify-prevention.mjs BUILD_79 BUILD_77 LEGACY_READER CANDIDATE_DATA');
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
  'pursuit.r11':{materials:['chain','audit'],inputs:['stamp','order'],at:'site1',preserve:false,
    paths:[[2,5,6,7,10,11,98],[11,9,13,8,6,15,90]]},
  'fall.r11':{materials:['check','appeal'],inputs:['origin','ink'],at:'site2',preserve:true,
    paths:[[2,3,7,8,10,11,98],[10,9,12,7,6,13,94]]},
};

async function verify(id,{materials,inputs,at,preserve,paths}) {
  const row=directory.rows.get(id), mapping=preventionChecks[id];
  const map=await directory.sourceMap(row), origins=[pointers(map),new Map()];
  const pack=JSON.parse(await read(row.binding.path));
  const original=await readFile(join(candidates,map.source.file)), source=JSON.parse(original);
  const ledger=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url))).rows[id];
  const oldBinding={contract:'legacy-v03',readerVersion:'1',caseId:source.id,configId:source.configId,
    packVersion:source.version,packSha256:sha(original),bundleSha256:null,path:map.source.file};
  const readers=[fresh,()=>old.createFixedCaseConsumer({manifest:[oldBinding],readPack:()=>original})];
  const start=await Promise.all(readers.map((make,i)=>make().createRun([row.binding,oldBinding][i],7)));

  const rule=pack.world.negotiation.materialChecks[0], spec=rule.prevention;
  const pointer=path=>path.slice(1).split('/').reduce((o,k)=>o[k],source);
  const bySource=new Map([...origins[0]].map(([actionId,entry])=>[entry.id,{actionId,...entry}]));
  assert.deepEqual([row.cells,row.binding.readerVersion,sha(original),digest(pack),row.binding.bundleSha256],
    [mapping.cells,'unified-17',mapping.sha256,row.binding.packSha256,digest({packSha256:digest(pack),sourceMap:map})]);
  assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length],[12,10,6]);
  assert.deepEqual(map.target,{caseId:pack.id});
  for(const [i,a] of source.actions.entries()) assert.equal(bySource.get(a.id).path,'/actions/'+i);
  for(const [i,a] of source.edges.entries()) assert.equal(bySource.get(a.id).path,'/edges/'+i);
  const action='do-stop', cross='do-'+materials[0], channel='do-'+materials[1];
  const link=bySource.get(action).prevention;
  assert.deepEqual([link.result,pointer(link.result).id,pointer(link.result).source,pointer(link.at),pointer(link.target),
    pointer(link.identity),pointer(link.opening),pointer(link.action),spec.sourceAction,rule.materials,pointer(link.excludes)],
    ['/evidence/6','stop','subject','site2','subject',true,'open',action,action,materials,['refusal0']]);
  assert.equal(pointer(link.beats)[0][1],pointer(link.result).text);
  assert.deepEqual([spec.inputs.map(r=>r.fact),spec.conclusion.at,spec.preserveOriginal],
    [inputs,at,preserve?'origin':undefined]);
  if(preserve) assert.deepEqual([pointer(link.preserveOriginal.original),pointer(link.preserveOriginal.check).id,
    pointer(link.preserveOriginal.beats)[0][1]],['origin',cross,source.evidence[4].text]);
  else assert(!link.preserveOriginal);
  for(const [i,p] of [...link.inputs,link.conclusion,link.independent].entries()) {
    const record=[...spec.inputs,spec.conclusion,spec.independent][i], origin=pointer(p.action);
    assert.deepEqual([p.action,p.source,pointer(p.grant),pointer(p.requires),pointer(p.source),
      origin.at,origin.target,bySource.get(origin.id).actionId,pointer(p.beats)[0][1]],
      ['/actions/'+(i+4),'/evidence/'+(i+2)+'/source',record.fact,record.fact,record.source,
        record.at,record.source,record.actionId,source.evidence[i+2].text]);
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
  function deny(pair,step,missing=false) {
    for(const [i,s] of pair.entries()) {
      const raw=s.raw, result=s.submit({...commands.get(step)[i],revision:s.view().revision});
      assert(!result.ok&&!result.session,step);
      if(missing) assert.equal(result.reason.code,['worldConditionRequired','evidenceRequired'][i],step);
      assert.equal(s.raw,raw);
    }
  }

  const route=primaryRoutes[id], [main,alternate]=await Promise.all([walk(route),walk(alternateRoutes[id])]);
  const state=pair=>snapshot(pair[0]);
  for(const [i,stages] of [main,alternate].entries()) {
    const [first,second,checked,independent,opened,revision,points]=paths[i];
    const before=state(stages[checked-1]), after=state(stages[checked]);
    assert.deepEqual([before.preventionState.status,after.preventionState.status,after.preventionState.result],
      ['pending','pending',null]);
    assert.deepEqual(after.inventory,before.inventory);
    const original={...spec.inputs[0],revision:first};
    if(preserve) {
      assert.equal(before.preventionState.preservation,null);
      const record={original,actionId:spec.conclusion.actionId,at,target:spec.conclusion.source,revision:checked};
      assert.deepEqual(after.preventionState.preservation,record);
      assert.deepEqual(after.history.at(-1).event.preservation,record);
    } else {
      assert(!Object.hasOwn(after.preventionState,'preservation'));
      assert(!Object.hasOwn(after.history.at(-1).event,'preservation'));
    }
    const stopped=state(stages[revision]), agreed=state(stages[revision+1]);
    const record={sourceAction:action,subject:'subject',at:'site2',resultFact:'stop',revision,
      identityRevision:opened-1,openedRevision:opened,conclusion:{...spec.conclusion,revision:checked},
      inputs:[original,{...spec.inputs[1],revision:second}],independent:{...spec.independent,revision:independent},
      ...(preserve?{preservationRevision:checked}:{})};
    assert.deepEqual(stopped.preventionState,{...after.preventionState,status:'prevented',result:record});
    assert.deepEqual(stopped.history.at(-1).event,{type:'compared',target:'subject',at:'site2',variant:'stop',
      facts:['stop'],prevention:record});
    assert.equal(stopped.consentReceipt,null);
    assert.deepEqual([agreed.consentReceipt.recipientId,agreed.consentReceipt.consent,agreed.consentReceipt.revision,
      agreed.consentReceipt.preventionRevision,agreed.history.at(-1).event.preventionRevision,agreed.report],
      ['subject',true,revision+1,revision,revision,null]);
    assert.deepEqual(stages.at(-1).map(score),Array(2).fill([revision+2,revision+1,points,'agree']));
    assert.equal(state(stages.at(-1)).history.at(-1).event.type,'returned');
    deny(stages[revision-1],'agree',true);
    deny(stages[revision],'send');
    deny(stages[revision],action);
    deny(stages[revision+2],'send');
  }
  const [first,,checked,independent,open,seen]=paths[0];
  deny(main[open-2],action);
  deny(main[open-1],action);
  const prefix=route.slice(0,open);
  for(const missing of inputs) {
    const partial=(await walk(route.slice(0,checked-1).filter(step=>step!=='do-'+missing))).at(-1);
    deny(partial,cross,true);
    assert(!state(partial).preventionState.preservation);
  }
  for(const missing of [cross,channel]) {
    const partial=(await walk(prefix.filter(step=>step!==missing))).at(-1);
    deny(partial,action,true);
  }
  for(const ready of [alternate[6],main[open]]) {
    const refused=(await walk(['do-refusal0'],ready)).at(-1);
    assert.deepEqual(state(refused).preventionState,{...state(ready).preventionState,status:'refused'});
    assert.equal(state(refused).history.at(-1).event.type,'refused');
    for(const step of [action,'agree','send']) deny(refused,step);
    if(ready===alternate[6]) {
      const back=preserve?refused:(await walk(['go-2-1'],refused)).at(-1);
      deny(back,cross);
      deny(back,channel);
    }
  }
  deny(main[seen],'do-refusal0');

  // Legal map cycles bring each one-hour operation to exactly 30 or 31.
  for(const [step,index,type] of [[cross,checked-1,'researched'],[action,open,'compared'],['agree',seen,'agreed']]) {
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
        if(step===cross&&preserve) assert.equal(b.preventionState.preservation.revision,31);
        if(step===action) assert.equal(b.preventionState.result.revision,31);
        if(step==='agree') for(const s of (await walk(['send'],after)).at(-1))
          assert.deepEqual([s.view().elapsed,s.view().phase],[31,'complete']);
      } else {
        assert.deepEqual([b.phase,b.history.at(-1).event.type,b.consentReceipt],['failed','exhausted',null]);
        assert.deepEqual(b.preventionState,a.preventionState);
        assert.deepEqual(b.evidence,a.evidence);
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

  reject(main[open],action,()=>{},{targetId:spec.independent.source});
  reject(main[open],action,()=>{},{materialIds:[...materials].reverse()});
  reject(main[open],action,s=>{s.position='site1';});
  reject(main[open],'agree',s=>s.evidence.push('stop'));
  const stillOpen=s=>runtime.v03View(s).actions.some(a=>a.id==='raise:subject:refusal0'&&a.enabled);
  const bare=state(main[open]);
  bare.evidence.push('stop');
  assert(stillOpen(bare));
  const prevented=state(main[seen]);
  prevented.evidence=prevented.evidence.filter(id=>id!=='stop');
  assert(!stillOpen(prevented));
  reject(main[seen+1],'send',()=>{},{targetId:spec.independent.source});
  reject(main[checked-1],cross,s=>{s.history[first-1].event.facts=[];});
  const originsChanged=[
    s=>{s.history[open-1].id='read:subject:open';},
    s=>{s.history[open-2].event.outcome='unverified';},
    s=>{s.history[checked-1].event.at='site0';},
    s=>{s.history[independent-1].event.target=spec.conclusion.source;},
    ...spec.inputs.map(input=>s=>{s.history.find(step=>step.id===input.actionId).event.facts=[];}),
  ];
  if(preserve) originsChanged.push(
    s=>{delete s.preventionState.preservation;},
    s=>{delete s.history[checked-1].event.preservation;},
    s=>{s.preventionState.preservation.original.revision=s.history[checked-1].event.preservation.original.revision=3;},
  );
  for(const change of originsChanged) reject(main[open],action,change);
  const event=s=>s.history[seen-1].event;
  const invalid=[
    ...originsChanged,
    s=>{delete event(s).prevention;},
    s=>{event(s).type='researched';},
    s=>{s.preventionState.result=null;},
    s=>{s.preventionState.status='pending';},
    s=>{event(s).prevention.at='site1';},
    s=>{event(s).prevention.conclusion.revision=s.preventionState.result.conclusion.revision=independent;},
    s=>{event(s).prevention.inputs.reverse();},
    s=>{event(s).prevention.revision--;},
    s=>{s.history[seen-1].args.materialIds.reverse();},
  ];
  if(preserve) invalid.push(s=>{delete s.preventionState.result.preservationRevision;});
  for(const change of invalid) {
    reject(main[seen],'agree',change);
    const bad=JSON.parse(main[seen][0].raw);
    change(bad.state);
    await assert.rejects(fresh().loadSave(JSON.stringify(bad)),{code:'invalid-save-state'});
  }
  for(const change of [...invalid,s=>{s.consentReceipt.preventionRevision=s.history[seen].event.preventionRevision=checked;}]) {
    reject(main[seen+1],'send',change);
    for(const stage of [seen+1,seen+2]) {
      const bad=JSON.parse(main[stage][0].raw);
      change(bad.state);
      await assert.rejects(fresh().loadSave(JSON.stringify(bad)),{code:'invalid-save-state'});
    }
  }
  if(preserve) {
    const bad=JSON.parse(main[checked][0].raw);
    delete bad.state.preventionState.preservation;
    await assert.rejects(fresh().loadSave(JSON.stringify(bad)),{code:'invalid-save-state'});
  }

  function fixture(pack,map,readerVersion=world.readerVersionForPack(pack)) {
    const bytes=Buffer.from(json(pack)), packSha256=sha(bytes);
    const binding={...row.binding,readerVersion,packSha256,bundleSha256:digest({packSha256,sourceMap:map})};
    return {binding,make:()=>world.createFixedCaseConsumer({manifest:[binding],readPack:()=>bytes,sha256:sha})};
  }
  for(const version of ['unified-1','unified-16']) {
    const wrong=fixture(pack,map,version);
    await assert.rejects(wrong.make().createRun(wrong.binding,7),{code:'pack-reader-mismatch'});
  }
  await assert.rejects(fresh().loadSave(main.at(-1)[1].raw),{code:'unsupported-reader'});
  for(const change of [
    c=>{delete c.prevention;},
    c=>{c.materials.reverse();},
    c=>{c.prevention.inputs.pop();},
    c=>{c.prevention.independent=c.prevention.conclusion;},
    c=>{c.prevention.independent.source='subject';},
    c=>{c.prevention.conclusion.at='site0';},
    c=>{c.prevention.preserveOriginal=inputs[1];},
  ]) {
    const bad=structuredClone(pack);
    change(bad.world.negotiation.materialChecks[0]);
    const invalid=fixture(bad,map);
    await assert.rejects(invalid.make().createRun(invalid.binding,7),{code:'invalid-pack'});
  }
  for(const edit of [{inputs:inputs.slice(1)},{inputs:[...inputs].reverse()},{conclusion:channel},
    {independent:cross},{preserveOriginal:inputs[1]}]) {
    assert.throws(()=>compileCandidateComparison(original,id,ledger,
      {...mapping,prevention:{...mapping.prevention,...edit}}),/\/actions\//);
  }
  for(const i of [2,3,5]) {
    const claim=structuredClone(source);
    claim.evidence[i].kind='claim';
    const bytes=Buffer.from(json(claim)), sha256=sha(bytes);
    assert.throws(()=>compileCandidateComparison(bytes,id,{...ledger,candidate:{...ledger.candidate,sha256}},
      {...mapping,sha256}),/\/actions\//);
  }

  // The old material-only mapping reaches the same score. Its event and save
  // must both fail as evidence of prevention in this binding.
  const control=compileCandidateComparison(original,id,ledger,{...mapping,prevention:undefined});
  const weak=fixture(control.pack,control.sourceMap);
  const falseBinding=fixture(control.pack,control.sourceMap,'unified-17');
  await assert.rejects(falseBinding.make().createRun(falseBinding.binding,7),{code:'pack-reader-mismatch'});
  let s=await weak.make().createRun(weak.binding,7);
  for(const step of route) {
    const view=s.view();
    s=s.submit(adapters[0](view,choose(view,pointers(control.sourceMap),step))).session;
    if(step===action) {
      const compared=snapshot(await cold(weak.make,s)).history.at(-1);
      assert.deepEqual([compared.event.type,compared.event.variant,compared.event.prevention],['compared','stop',undefined]);
      reject(main[seen],'agree',state=>{state.history[seen-1]=compared;});
    }
  }
  assert.deepEqual(score(await cold(weak.make,s)),score(main.at(-1)[0]));
  assert.equal(snapshot(s).consentReceipt.preventionRevision,undefined);
  await assert.rejects(fresh().loadSave(s.raw),{code:'pack-not-registered'});
  await assert.rejects(fresh().loadSave(JSON.stringify({...JSON.parse(s.raw),binding:row.binding})),{code:'invalid-save-state'});
  return {id,results:[main,alternate].map(stages=>score(stages.at(-1)[0])),preserve};
}

const results=[];
for(const [id,plan] of Object.entries(expected)) results.push(await verify(id,plan));

async function catalogs(build,root) {
  const {openPartialDirectory}=await from(root,'tools/unified/directory.mjs');
  const {slotKey,partialSlotKey}=await from(root,'tools/unified/slots.mjs');
  return [[build.directory.rows,slotKey],[(await openPartialDirectory(build.read)).cases,partialSlotKey]];
}
const before=await catalogs(prior,baseline), after=await catalogs(build,root);
assert.deepEqual(before.map(([rows])=>rows.size),[77,2]);
assert.deepEqual(after.map(([rows])=>rows.size),[79,2]);
for(const id of Object.keys(expected)) assert(!prior.directory.rows.has(id));
for(const [index,[rows,key]] of before.entries()) for(const [id,old] of rows) {
  const [next,keyFor]=after[index], current=next.get(id);
  assert.deepEqual({...current,runtimeSha256:null},{...old,runtimeSha256:null},id);
  assert.equal(keyFor(current),key(old));
  for(const path of [old.binding.path,old.sourceMap]) assert.deepEqual(await read(path),await prior.read(path));
}
const older=['lost.r11','fall.r06','outsider.r08'];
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
