import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {reviewedHandoffs} from '../story-migration/reviewed-handoff-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {primaryRoutes,alternateRoutes} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacy,candidates]=process.argv.slice(2);
assert(root&&baseline&&legacy&&candidates,'Usage: verify-reviewed-handoff.mjs BUILD BUILD_81 LEGACY_READER CANDIDATE_DATA');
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
  // input revisions, review, handoff, agreement, score
  'despair.r10':[[2,5,6,9,10,102],[8,6,10,11,12,98]],
  'reform.r09':[[2,5,7,8,11,100],[10,8,12,13,14,94]],
};

async function verify(id,paths) {
  const row=directory.rows.get(id), mapping=reviewedHandoffs[id];
  const map=await directory.sourceMap(row), origins=[pointers(map),new Map()];
  const pack=JSON.parse(await read(row.binding.path));
  const original=await readFile(join(candidates,map.source.file)), source=JSON.parse(original);
  const ledger=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url))).rows[id];
  const oldBinding={contract:'legacy-v03',readerVersion:'1',caseId:source.id,configId:source.configId,
    packVersion:source.version,packSha256:sha(original),bundleSha256:null,path:map.source.file};
  const readers=[fresh,()=>old.createFixedCaseConsumer({manifest:[oldBinding],readPack:()=>original})];
  const start=await Promise.all(readers.map((make,i)=>make().createRun([row.binding,oldBinding][i],7)));

  const rule=pack.world.localHandoff, basis=rule.reviewBasis, subject=rule.kind==='subject';
  const pointer=path=>path.slice(1).split('/').reduce((o,k)=>o[k],source);
  const bySource=new Map([...origins[0]].map(([actionId,entry])=>[entry.id,{actionId,...entry}]));
  assert.deepEqual([row.cells,row.binding.readerVersion,sha(original),digest(pack),row.binding.bundleSha256],
    [mapping.cells,'unified-19',mapping.sha256,row.binding.packSha256,digest({packSha256:digest(pack),sourceMap:map})]);
  assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length],[source.actions.length,mapping.field.beats,source.edges.length]);
  assert.deepEqual(map.target,{caseId:pack.id});
  for(const [i,a] of source.actions.entries()) assert.equal(bySource.get(a.id).path,'/actions/'+i);
  for(const [i,a] of source.edges.entries()) assert.equal(bySource.get(a.id).path,'/edges/'+i);
  const {inputs,conclusion,completion}=basis, {reviewBasis:links}=map.localHandoff;
  assert.equal(pointer(links.completion).id,completion.sourceAction);
  const review=pointer(links.conclusion.action).id, finish=completion.sourceAction;
  for(const [i,link] of [...links.inputs,links.conclusion].entries()) {
    const record=[...inputs,conclusion][i];
    assert.deepEqual([pointer(link.at),pointer(link.target),pointer(link.grant),pointer(link.source),pointer(link.requires)],
      [record.at,record.source,record.fact,record.source,record.fact]);
    assert.equal(bySource.get(pointer(link.action).id).actionId,record.actionId);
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
    const [left,right,checked,done,accepted,points]=paths[i];
    const before=state(stages[checked-1]), checkedState=state(stages[checked]);
    const result={ruleId:rule.id,...conclusion,revision:checked,
      inputs:inputs.map((r,index)=>({...r,revision:index?right:left}))};
    assert.deepEqual(before.localHandoffState,{review:null,complete:null});
    assert.deepEqual(checkedState.localHandoffState,{review:result,complete:null});
    assert.deepEqual(checkedState.history.at(-1).event.review,result);
    assert.equal(checkedState.verified,i?'subject':null);
    for(const r of [...result.inputs,result]) {
      const entry=checkedState.history[r.revision-1];
      assert.deepEqual([entry.id,entry.event.type,entry.event.at,entry.event.target,entry.event.facts],
        [r.actionId,'researched',r.at,r.source,[r.fact]]);
    }
    const handed=state(stages[done]), record=handed.localHandoffState.complete;
    const {event,args}=handed.history.at(-1);
    assert.deepEqual([event.type,event.at,event.target,event.handoff,handed.consentReceipt],
      ['local-handoff-completed',rule.at,rule.hotspot,record,null]);
    assert.deepEqual([args.materialIds,record.sourceAction,record.sourceFact,record.kind,record.reviewRevision,record.revision],
      [[conclusion.fact],finish,completion.resultFact,rule.kind,checked,done]);
    if(subject) assert.deepEqual([record.identityRevision,record.openedRevision],i?[4,5]:[7,8]);
    else if(!i) assert.equal(handed.verified,null);
    const agreed=state(stages[accepted]), receipt=agreed.consentReceipt;
    assert.deepEqual([receipt.recipientId,receipt.consent,receipt.revision,receipt.reviewRevision,receipt.handoffRevision,agreed.report],
      ['subject',true,accepted,checked,done,null]);
    assert.deepEqual(stages.at(-1).map(score),Array(2).fill([accepted+1,accepted,points,'agree']));
    assert.equal(state(stages.at(-1)).history.at(-1).event.type,'returned');
    deny(stages[checked],review);
    deny(stages[done],finish);
    deny(stages[accepted-1],'send');
    deny(stages.at(-1),'send');
  }
  const [,,checked,done,accepted]=paths[0];
  const early=subject?5:6, late=paths[1][2], alt=alternateRoutes[id];
  for(const p of links.inputs) {
    const partial=await walk(route.slice(0,checked-1).filter(step=>step!==pointer(p.action).id));
    deny(partial.at(-1),review,true);
  }
  deny((await walk(route.slice(0,done-1).filter(step=>step!==review))).at(-1),finish,true);
  if(subject) {
    deny(main[checked],finish);
    deny(main[checked+1],finish);
  }
  deny(alternate[late],'agree');
  deny((await walk([subject?'go-1-0':'go-2-0'],main[done-1])).at(-1),finish);
  for(const index of [early,late]) {
    const prefix=[...(subject?[]:['do-report']),...alt.slice(0,index)];
    const refused=(await walk([...prefix,'do-refusal0'])).at(-1);
    const r=state(refused);
    if(!subject) {
      deny(alternate[index],'do-refusal0');
      assert.equal(refused[0].view().evidence.find(e=>e.id==='report').kind,'claim');
    }
    assert.equal(r.elapsed,index+(subject?1:2));
    assert.equal(Boolean(r.localHandoffState.review),index===late);
    assert.equal(r.localHandoffState.complete,null);
    for(const step of [review,finish,'agree','send']) deny(refused,step);
  }
  const closed=(await walk([...(subject?[]:['do-report']),...alt.slice(0,late+1)])).at(-1);
  deny(closed,'do-refusal0');

  // The two-site map can only lengthen a route by an even number of moves.
  for(const [step,index] of [[review,checked-1],[finish,done-1],['agree',accepted-1]]) {
    for(const elapsed of [30,31]) {
      const moves=[];
      if((elapsed-index)%2) {
        if(subject) continue;
        moves.push('go-2-0','go-0-1','go-1-2');
      }
      while(moves.length<elapsed-index) moves.push(...(subject?['go-1-0','go-0-1']:['go-2-1','go-1-2']));
      const before=(await walk(moves,main[index])).at(-1), after=(await walk([step],before)).at(-1);
      const a=state(before), b=state(after);
      assert.deepEqual([a.elapsed,b.elapsed],[elapsed,elapsed+1]);
      if(elapsed===31) {
        assert.deepEqual([b.phase,b.history.at(-1).event.type,b.consentReceipt],['failed','exhausted',null]);
        assert.deepEqual(b.localHandoffState,a.localHandoffState);
        assert.deepEqual(b.evidence,a.evidence);
        deny(after,'send');
      } else {
        assert.equal(b.phase,'explore');
        if(step===finish) assert.equal(b.localHandoffState.complete.revision,31);
        if(step==='agree') for(const s of (await walk(['send'],after)).at(-1)) assert.equal(s.view().elapsed,31);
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
  reject(main[done-1],finish,()=>{},{materialIds:[inputs[0].fact]});
  reject(main[done-1],finish,()=>{},{targetId:conclusion.source});
  reject(main[accepted],'send',()=>{},{targetId:conclusion.source});
  const invalidBasis=[
    s=>{s.history[1].event.target=inputs[1].source;},
    s=>{s.history[4].event.at='site0';},
    s=>{s.history[checked-1].event.review.inputs.reverse();},
    s=>{delete s.history[checked-1].event.review;},
    s=>{s.localHandoffState.review=null;},
    s=>{s.localHandoffState.review.inputs[0].revision=checked;},
    s=>{[s.history[checked-1],s.history[1]]=[s.history[1],s.history[checked-1]];},
  ];
  for(const edit of invalidBasis) reject(main[done-1],finish,edit);
  for(const edit of [...invalidBasis,
    s=>{s.localHandoffState.complete.reviewRevision--;},
    s=>{s.history[done-1].event.type=subject?'compared':'researched';},
    s=>{s.history[done-1].event.target=conclusion.source;},
    s=>{s.history[done-1].args.materialIds=[];},
    s=>{s.localHandoffState.complete=null;},
  ]) {
    reject(main[accepted-1],'agree',edit);
    reject(main[accepted],'send',edit);
    const forged=JSON.parse(main[accepted][0].raw);
    edit(forged.state);
    await assert.rejects(fresh().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
  }
  for(const field of ['reviewRevision','handoffRevision']) reject(main[accepted],'send',s=>{s.consentReceipt[field]--;});

  function fixture(pack,map,readerVersion=world.readerVersionForPack(pack)) {
    const bytes=Buffer.from(json(pack)), packSha256=sha(bytes);
    const binding={...row.binding,readerVersion,packSha256,bundleSha256:digest({packSha256,sourceMap:map})};
    return {binding,make:()=>world.createFixedCaseConsumer({manifest:[binding],readPack:()=>bytes,sha256:sha})};
  }
  for(const version of ['unified-1','unified-18']) {
    const wrong=fixture(pack,map,version);
    await assert.rejects(wrong.make().createRun(wrong.binding,7),{code:'pack-reader-mismatch'});
  }
  await assert.rejects(fresh().loadSave(main.at(-1)[1].raw),{code:'unsupported-reader'});
  for(const edit of [
    r=>{r.inputs[1]=r.inputs[0];},r=>{r.inputs.reverse();},r=>{r.inputs.pop();},
    r=>{r.conclusion.source='subject';},r=>{r.completion.target=conclusion.source;},
  ]) {
    const bad=structuredClone(pack);
    edit(bad.world.localHandoff.reviewBasis);
    const invalid=fixture(bad,map);
    await assert.rejects(invalid.make().createRun(invalid.binding,7),{code:'invalid-pack'});
  }
  for(const i of [2,3,4]) {
    const claim=structuredClone(source);
    claim.evidence[i].kind='claim';
    const bytes=Buffer.from(json(claim)), sha256=sha(bytes);
    assert.throws(()=>compileCandidateComparison(bytes,id,{...ledger,candidate:{...ledger.candidate,sha256}},
      {...mapping,sha256}),/\/actions\//);
  }

  // Reproduce the equal-score false positive without a review or a handoff.
  const control=compileCandidateComparison(original,id,ledger,{...mapping,localHandoff:undefined,
    ...(subject?{materialInputs:{[finish]:[conclusion.fact]}}:{}),
    actions:mapping.actions.map(([verb,key])=>[key===finish?(subject?'present':'read'):verb,key])});
  const weak=fixture(control.pack,control.sourceMap);
  const falseBinding=fixture(control.pack,control.sourceMap,'unified-19');
  await assert.rejects(falseBinding.make().createRun(falseBinding.binding,7),{code:'pack-reader-mismatch'});
  let s=await weak.make().createRun(weak.binding,7);
  for(const step of route) {
    const view=s.view();
    s=s.submit(adapters[0](view,choose(view,pointers(control.sourceMap),step))).session;
    if(step===review||step===finish) {
      const entry=snapshot(await cold(weak.make,s)).history.at(-1);
      assert.equal(entry.event.type,subject&&step===finish?'compared':'researched');
      reject(main[accepted-1],'agree',state=>{state.history[(step===review?checked:done)-1]=entry;});
    }
  }
  assert.deepEqual(score(await cold(weak.make,s)),score(main.at(-1)[0]));
  assert.equal(snapshot(s).consentReceipt.handoffRevision,undefined);
  await assert.rejects(fresh().loadSave(s.raw),{code:'pack-not-registered'});
  await assert.rejects(fresh().loadSave(JSON.stringify({...JSON.parse(s.raw),binding:row.binding})),{code:'invalid-save-state'});
  return {id,paths};
}

const results=[];
for(const [id,plan] of Object.entries(expected)) results.push(await verify(id,plan));

async function catalogs(build,root) {
  const {openPartialDirectory}=await from(root,'tools/unified/directory.mjs');
  const {slotKey,partialSlotKey}=await from(root,'tools/unified/slots.mjs');
  return [[build.directory.rows,slotKey],[(await openPartialDirectory(build.read)).cases,partialSlotKey]];
}
const before=await catalogs(prior,baseline), after=await catalogs(build,root);
assert.deepEqual(before.map(([rows])=>rows.size),[81,2]);
assert.deepEqual(after.map(([rows])=>rows.size),[83,2]);
for(const id of Object.keys(expected)) assert(!prior.directory.rows.has(id));
for(const [index,[rows,key]] of before.entries()) for(const [id,old] of rows) {
  const [next,keyFor]=after[index], current=next.get(id);
  assert.deepEqual({...current,runtimeSha256:null},{...old,runtimeSha256:null},id);
  assert.equal(keyFor(current),key(old));
  for(const path of [old.binding.path,old.sourceMap]) assert.deepEqual(await read(path),await prior.read(path));
}
const older=['trend.r04','uprising.r11','despair.r09','lost.r07','pursuit.r06','lost.r11','fall.r11'];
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
