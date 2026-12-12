import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {witnessedChecks} from '../story-migration/witnessed-check-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {primaryRoutes,alternateRoutes} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacy,candidates]=process.argv.slice(2);
assert(root&&baseline&&legacy&&candidates,'Usage: verify-witnessed-check.mjs BUILD_77 BUILD_75 LEGACY_READER CANDIDATE_DATA');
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
  'lost.r11':{role:'向导',action:'do-repair',result:'repair',fact:'order',index:7,evidence:5,inputs:['time','entry'],
    scores:[100,96],revisions:[[7,9,10],[11,5,12]]},
  'fall.r06':{role:'独立证人',action:'do-witness',result:'witness',fact:'timeline',index:9,evidence:6,inputs:['order','clock','civil'],
    scores:[98,92],revisions:[[8,10,11],[13,6,14]]},
};

async function verify(id,{role,action,result,fact,index,evidence,inputs,scores,revisions}) {
  const row=directory.rows.get(id), mapping=witnessedChecks[id];
  const map=await directory.sourceMap(row), origins=[pointers(map),new Map()];
  const pack=JSON.parse(await read(row.binding.path));
  const original=await readFile(join(candidates,map.source.file)), source=JSON.parse(original);
  const ledger=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url))).rows[id];
  const oldBinding={contract:'legacy-v03',readerVersion:'1',caseId:source.id,configId:source.configId,
    packVersion:source.version,packSha256:sha(original),bundleSha256:null,path:map.source.file};
  const readers=[fresh,()=>old.createFixedCaseConsumer({manifest:[oldBinding],readPack:()=>original})];
  const start=await Promise.all(readers.map((make,i)=>make().createRun([row.binding,oldBinding][i],7)));

  const rule=pack.world.negotiation.materialChecks[0], spec=rule.witness;
  const pointer=path=>path.slice(1).split('/').reduce((o,k)=>o[k],source);
  const bySource=new Map([...origins[0]].map(([actionId,entry])=>[entry.id,{actionId,...entry}]));
  assert.deepEqual([row.cells,row.binding.readerVersion,sha(original),digest(pack),row.binding.bundleSha256],
    [mapping.cells,'unified-16',mapping.sha256,row.binding.packSha256,digest({packSha256:digest(pack),sourceMap:map})]);
  assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length],[index+4,index+2,6]);
  assert.deepEqual(map.target,{caseId:pack.id});
  for(const [i,a] of source.actions.entries()) assert.equal(bySource.get(a.id).path,'/actions/'+i);
  for(const [i,a] of source.edges.entries()) assert.equal(bySource.get(a.id).path,'/edges/'+i);
  const link=bySource.get(action).witness;
  assert.equal(bySource.get(action).path,'/actions/'+index);
  assert.deepEqual(pointer(link.excludes),rule.excludes);
  assert.equal(pointer(link.result).kind,'fact');
  assert.deepEqual([link.result,pointer(link.result).id,pointer(link.result).source,pointer(link.at),pointer(link.target),
    pointer(link.identity),pointer(link.opening),pointer(link.action),spec.role,spec.sourceAction,rule.materials],
    ['/evidence/'+evidence,result,'subject','site2','subject',true,'open',action,role,action,[fact]]);
  assert(pointer(link.role).includes(role));
  assert.deepEqual(pointer(link.beats)[0][1],pointer(link.result).text);
  assert.deepEqual(spec.inputs.map(r=>r.fact),inputs);
  for(const [i,p] of [...link.inputs,link.conclusion].entries()) {
    const record=[...spec.inputs,spec.conclusion][i], origin=pointer(p.action);
    assert.deepEqual([pointer(p.grant),pointer(p.requires),pointer(p.source),origin.at,origin.target,bySource.get(origin.id).actionId],
      [record.fact,record.fact,record.source,record.at,record.source,record.actionId]);
    assert(pointer(p.beats).length>0);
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
  for(const [i,stages] of [main,alternate].entries()) {
    const [basis,opened,revision]=revisions[i];
    const state=snapshot(stages[revision][0]), seen=state.history.at(-1).event;
    const locate=record=>({...record,revision:state.history.findIndex(step=>step.id===record.actionId)+1});
    assert.deepEqual(seen,{type:'compared',target:'subject',at:'site2',variant:result,facts:[result],
      witness:{role,sourceAction:action,subject:'subject',at:'site2',resultFact:result,revision,
        identityRevision:opened-1,openedRevision:opened,conclusion:locate(spec.conclusion),inputs:spec.inputs.map(locate)}});
    assert.equal(seen.witness.conclusion.revision,basis);
    assert(seen.witness.inputs.every(r=>r.revision>0&&r.revision<basis));
    assert.equal(state.consentReceipt,null);
    const agreed=snapshot(stages[revision+1][0]);
    assert.deepEqual([agreed.consentReceipt.recipientId,agreed.consentReceipt.consent,agreed.consentReceipt.revision,
      agreed.consentReceipt.witnessRevision,agreed.history.at(-1).event.witnessRevision,agreed.report],
      ['subject',true,revision+1,revision,revision,null]);
    assert.deepEqual(stages.at(-1).map(score),Array(2).fill([revision+2,revision+1,scores[i],'agree']));
    assert.equal(snapshot(stages.at(-1)[0]).history.at(-1).event.type,'returned');
    deny(stages[revision-1],'agree',true);
    deny(stages[revision],'send');
    deny(stages[revision],action);
    deny(stages[revision+2],'send');
  }
  const [basis,open,seen]=revisions[0], prefix=route.slice(0,open), cross=mapping.witnessedCheck.conclusion;
  const extra=id==='fall.r06'?['do-list']:[];
  deny(main[basis],action);
  deny(main[open-1],action);
  const noCross=(await walk(prefix.filter(step=>step!==cross))).at(-1);
  deny(noCross,action,true);
  for(const missing of inputs) {
    const partial=(await walk([...extra,...prefix.filter(step=>step!==cross&&step!=='do-'+missing)])).at(-1);
    deny(partial,cross,true);
    deny(partial,action,true);
  }
  const ready=(await walk([...extra,...prefix])).at(-1);
  const refused=(await walk(['do-refusal0'],ready)).at(-1);
  for(const step of [action,'agree','send']) deny(refused,step);
  assert.deepEqual(snapshot(refused[0]).history.at(-1).event.type,'refused');
  if(extra.length) {
    assert.equal(ready[0].view().evidence.find(e=>e.id==='list').kind,'claim');
    deny(main[open],'do-refusal0',true);
  }
  deny((await walk([action],ready)).at(-1),'do-refusal0');

  for(const [step,index,type] of [[action,open,'compared'],['agree',seen,'agreed']]) {
    for(const elapsed of [30,31]) {
      const moves=(elapsed-index)%2?['go-2-0','go-0-1','go-1-2']:[];
      while(moves.length<elapsed-index) moves.push('go-2-1','go-1-2');
      const before=(await walk(moves,main[index])).at(-1), after=(await walk([step],before)).at(-1);
      const a=snapshot(before[0]), b=snapshot(after[0]);
      assert.deepEqual([before[0].view().elapsed,after[0].view().elapsed],[elapsed,elapsed+1]);
      if(elapsed===30) {
        assert.deepEqual([after[0].view().phase,b.history.at(-1).event.type],['explore',type]);
        if(step==='agree') for(const s of (await walk(['send'],after)).at(-1))
          assert.deepEqual([s.view().elapsed,s.view().phase],[31,'complete']);
      } else {
        assert.deepEqual([after[0].view().phase,b.history.at(-1).event.type,b.consentReceipt],['failed','exhausted',null]);
        assert(!b.history.at(-1).event.witness);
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

  reject(main[open],action,()=>{},{targetId:'point-site2-4'});
  reject(main[open],action,()=>{},{materialIds:inputs});
  reject(main[open],action,s=>{s.position='site0';});
  reject(main[open],'agree',s=>s.evidence.push(result));
  reject(main[seen+1],'send',()=>{},{targetId:'point-site2-4'});
  const originsChanged=[
    s=>{s.history[open-1].id='read:subject:open';},
    s=>{s.history[open-2].event.outcome='unverified';},
    s=>{s.history[basis-1].event.at='site0';},
    s=>{s.history[basis-1].event.target='subject';},
    ...spec.inputs.map(input=>s=>{s.history.find(step=>step.id===input.actionId).event.facts=[];}),
  ];
  for(const change of originsChanged) reject(main[open],action,change);
  const event=s=>s.history[seen-1].event;
  const invalid=[
    ...originsChanged,
    s=>{delete event(s).witness;},
    s=>{event(s).type='researched';},
    s=>{event(s).facts.push('refusal0');},
    s=>{event(s).target='point-site2-4';},
    s=>{event(s).witness.role='subject';},
    s=>{event(s).witness.sourceAction=cross;},
    s=>{event(s).witness.at='site0';},
    s=>{event(s).witness.inputs.pop();},
    s=>{event(s).witness.conclusion.revision=open;},
    s=>{event(s).witness.revision--;},
    s=>{s.history[seen-1].args.materialIds=inputs;},
  ];
  for(const change of invalid) {
    reject(main[seen],'agree',change);
    const bad=JSON.parse(main[seen][0].raw);
    change(bad.state);
    await assert.rejects(fresh().loadSave(JSON.stringify(bad)),{code:'invalid-save-state'});
  }
  for(const change of [...invalid,s=>{s.consentReceipt.witnessRevision=s.history[seen].event.witnessRevision=basis;}]) {
    reject(main[seen+1],'send',change);
    for(const stage of [seen+1,seen+2]) {
      const bad=JSON.parse(main[stage][0].raw);
      change(bad.state);
      await assert.rejects(fresh().loadSave(JSON.stringify(bad)),{code:'invalid-save-state'});
    }
  }

  function fixture(pack,map,readerVersion=world.readerVersionForPack(pack)) {
    const bytes=Buffer.from(json(pack)), packSha256=sha(bytes);
    const binding={...row.binding,readerVersion,packSha256,bundleSha256:digest({packSha256,sourceMap:map})};
    return {binding,make:()=>world.createFixedCaseConsumer({manifest:[binding],readPack:()=>bytes,sha256:sha})};
  }
  const wrong=fixture(pack,map,'unified-1');
  await assert.rejects(wrong.make().createRun(wrong.binding,7),{code:'pack-reader-mismatch'});
  await assert.rejects(fresh().loadSave(main.at(-1)[1].raw),{code:'unsupported-reader'});
  for(const change of [
    c=>{delete c.witness;},
    c=>{c.witness.inputs.pop();},
    c=>{c.witness.inputs[0].source='subject';},
    c=>{c.witness.conclusion.at='site1';},
  ]) {
    const bad=structuredClone(pack);
    change(bad.world.negotiation.materialChecks[0]);
    const invalid=fixture(bad,map);
    await assert.rejects(invalid.make().createRun(invalid.binding,7),{code:'invalid-pack'});
  }
  for(const edit of [{role:'subject'},{inputs:inputs.slice(1)},{conclusion:action}]) {
    assert.throws(()=>compileCandidateComparison(original,id,ledger,
      {...mapping,witnessedCheck:{...mapping.witnessedCheck,...edit}}),/\/actions\//);
  }
  const claim=structuredClone(source);
  claim.evidence.find(e=>e.id===inputs[0]).kind='claim';
  const bytes=Buffer.from(json(claim)), sha256=sha(bytes);
  assert.throws(()=>compileCandidateComparison(bytes,id,{...ledger,candidate:{...ledger.candidate,sha256}},
    {...mapping,sha256}),/见证依据/);

  // The old material-only mapping reaches the same score. Its event and save
  // must both fail as evidence of witnessed participation in this binding.
  const control=compileCandidateComparison(original,id,ledger,{...mapping,witnessedCheck:undefined});
  const weak=fixture(control.pack,control.sourceMap);
  let s=await weak.make().createRun(weak.binding,7);
  for(const step of route) {
    const view=s.view();
    s=s.submit(adapters[0](view,choose(view,pointers(control.sourceMap),step))).session;
    if(step===action) {
      const compared=snapshot(await cold(weak.make,s)).history.at(-1);
      assert.deepEqual([compared.event.type,compared.event.variant,compared.event.witness],['compared',result,undefined]);
      reject(main[seen],'agree',state=>{state.history[seen-1]=compared;});
    }
  }
  assert.deepEqual(score(await cold(weak.make,s)),score(main.at(-1)[0]));
  assert.equal(snapshot(s).consentReceipt.witnessRevision,undefined);
  await assert.rejects(fresh().loadSave(s.raw),{code:'pack-not-registered'});
  await assert.rejects(fresh().loadSave(JSON.stringify({...JSON.parse(s.raw),binding:row.binding})),{code:'invalid-save-state'});
  return {id,results:[main,alternate].map(stages=>score(stages.at(-1)[0])),refused:refused[0].view().revision};
}

const results=[];
for(const [id,plan] of Object.entries(expected)) results.push(await verify(id,plan));

async function catalogs(build,root) {
  const {openPartialDirectory}=await from(root,'tools/unified/directory.mjs');
  const {slotKey,partialSlotKey}=await from(root,'tools/unified/slots.mjs');
  return [[build.directory.rows,slotKey],[(await openPartialDirectory(build.read)).cases,partialSlotKey]];
}
const before=await catalogs(prior,baseline), after=await catalogs(build,root);
assert.deepEqual(before.map(([rows])=>rows.size),[75,2]);
assert.deepEqual(after.map(([rows])=>rows.size),[77,2]);
for(const id of Object.keys(expected)) assert(!prior.directory.rows.has(id));
for(const [index,[rows,key]] of before.entries()) for(const [id,old] of rows) {
  const [next,keyFor]=after[index], current=next.get(id);
  assert.deepEqual({...current,runtimeSha256:null},{...old,runtimeSha256:null},id);
  assert.equal(keyFor(current),key(old));
  for(const path of [old.binding.path,old.sourceMap]) assert.deepEqual(await read(path),await prior.read(path));
}
const older=['outsider.r08','uprising.r12'];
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
