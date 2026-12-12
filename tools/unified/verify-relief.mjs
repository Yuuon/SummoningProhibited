import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {verifiedReliefs} from '../story-migration/verified-relief-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {primaryRoutes,alternateRoutes,reliefRecovery,reliefEarly,reliefRevisits,reliefCycles,reliefPad} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacy,candidates]=process.argv.slice(2);
assert(root&&baseline&&legacy&&candidates,'Usage: verify-relief.mjs BUILD BUILD_93 LEGACY_READER CANDIDATE_DATA');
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
  const row=directory.rows.get(id), mapping=verifiedReliefs[id], ledger=rows[id];
  const map=await directory.sourceMap(row), actions=pointers(map), pack=JSON.parse(await read(row.binding.path));
  const bytes=await readFile(join(candidates,map.source.file)), source=JSON.parse(bytes);
  const oldBinding={contract:'legacy-v03',readerVersion:'1',caseId:source.id,configId:source.configId,
    packVersion:source.version,packSha256:sha(bytes),bundleSha256:null,path:map.source.file};
  const readers=[fresh,()=>old.createFixedCaseConsumer({manifest:[oldBinding],readPack:()=>bytes})];
  const start=await Promise.all(readers.map((make,i)=>make().createRun([row.binding,oldBinding][i],7)));
  const {unit,verification:spec}=mapping.relief, {verification:rule}=pack.world.relief;
  const {inputs,checks,dispatch,onsite,performance}=rule;
  const appointment=id==='reform.r06';
  const trace=map.reliefVerification, lookup=path=>path.slice(1).split('/').reduce((obj,key)=>obj[key],source);
  const [required]=checks, accept=spec.offer, send=source.actions.at(-1).id;
  assert.deepEqual([row.cells,row.binding.readerVersion,sha(bytes),digest(pack),row.binding.bundleSha256],
    [mapping.cells,'unified-25',mapping.sha256,row.binding.packSha256,digest({packSha256:digest(pack),sourceMap:map})]);
  assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length],
    [source.actions.length,mapping.field.beats,source.edges.length]);
  for(const step of [...inputs,...checks,dispatch,onsite]) {
    const entry=map.actions[step.actionId], pointer=Object.values(trace).find(x=>x.action===entry.path);
    const original=lookup(entry.path);
    assert.deepEqual([step.sourceAction,step.target,step.at,step.fact,step.source,entry.beats],
      [original.id,original.target,original.at,original.grant,lookup(pointer.source),pointer.beats]);
    if(step.speaker) assert.deepEqual([lookup(pointer.speaker),lookup(pointer.anchor)],[step.speaker,step.target]);
    assert.equal(lookup(pointer.cost),1);
  }
  assert.equal(lookup(trace.performance.speaker)[0],spec.speaker);
  assert.equal(lookup(trace.performance.consent)[0],performance.subject);
  assert.equal(lookup(trace.performance.action).id,accept);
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
  function deny(pair,name,missing=false) {
    for(const [i,s] of pair.entries()) {
      const raw=s.raw, view=s.view(), original=commands.get(name)[i];
      // Use the actual blocked command, including any binding parameters.
      const candidate=view.actions.find(a=>a.id===original.actionId);
      if(missing&&!i) assert.equal(candidate?.enabled,false,name);
      const args=candidate?.args??original.args;
      const result=s.submit({...original,args,revision:view.revision});
      assert(!result.ok&&!result.session,name);
      if(missing) assert.equal(result.reason.code,i?'evidenceRequired':'worldConditionRequired',name);
      assert.equal(s.raw,raw);
    }
  }
  const state=pair=>snapshot(pair[0]);
  const route=primaryRoutes[id], routes=[route,alternateRoutes[id],reliefEarly[id],reliefRevisits[id]];
  if(appointment) routes.push(reliefRecovery);
  const [verifyId,openId]=['verify','negotiate'].map(v=>mapping.actions.find(([verb])=>verb===v)[1]);
  const name=i=>source.actions[i].id;
  let main;
  for(const [i,steps] of routes.entries()) {
    const stages=await walk(steps);
    if(!i) main=stages;
    const [time,points]=scores[i],revision=time+1;
    for(const session of stages.at(-1)) assert.deepEqual(score(session),[revision,time,points,accept]);
    const at=action=>steps.indexOf(action)+1, before=state(stages[time-1]), end=state(stages.at(-1));
    const {history,reliefRecords:records,consentReceipt}=end, arrival=at(onsite.sourceAction), arranged=at(dispatch.sourceAction);
    assert.equal(before.reliefRecords.performance,null);
    assert.equal(before.consentReceipt,null);
    assert.deepEqual([history[time-1].event.type,history[time].event.type],['agreed','returned']);
    assert.equal(history[arranged-1].event.type,'relief-dispatched');
    assert.equal(history[arrival-1].event.type,'relief-on-post');
    const checked=records.checks[required.fact];
    assert.deepEqual([checked.revision,checked.readings.map(r=>r.revision),records.dispatch.revision,
      records.takeover.revision,records.takeover.recordRevision,records.takeover.dispatchRevision],
      [at(required.sourceAction),inputs.slice(0,appointment?1:2).map(x=>at(x.sourceAction)),arranged,arrival,checked.revision,arranged]);
    if(appointment) {
      assert.equal(records.dispatch.recordRevision,at(inputs[2].sourceAction));
      assert.equal(records.dispatch.stage,'arrived');
      assert.equal(records.takeover.stage,'handover-signed');
      assert.equal(checked.result,'reproducible');
      const failed=records.checks[checks[1].fact];
      if(at(checks[1].sourceAction)) {
        assert.deepEqual(failed.station,checked.station);
        assert.deepEqual([failed.revision,failed.result,failed.readings[0].revision],
          [at(checks[1].sourceAction),'failed',at(inputs[1].sourceAction)]);
        assert.deepEqual(history[failed.revision-1].event.verification,failed);
        assert.notEqual(records.takeover.recordRevision,failed.revision);
      } else assert.equal(failed,undefined);
    }
    assert.equal(history[checked.revision-1].event.type,appointment?'scenario-tested':'records-compared');
    assert.deepEqual(history[checked.revision-1].event.verification,checked);
    const done=records.performance;
    assert.deepEqual(history[time-1].event.performance,done);
    assert.deepEqual([done.operation,done.performer,done.object,done.unit,done.speaker,done.at,done.dispatchRevision,
      done.recordRevision,done.verificationRevision,done.revision,done.consentRevision,consentReceipt.performanceRevision],
      [spec.operation,appointment?performance.subject:unit,appointment?unit:performance.subject,unit,spec.speaker,
        onsite.at,arranged,checked.revision,arrival,time,time,time]);
    assert.equal(state(stages[arranged]).reliefRecords.takeover,null);
    assert.equal(state(stages[arranged]).actorPositions[unit],appointment?onsite.at:null);
    assert.equal(end.actorPositions[unit],onsite.at);
    assert(!Object.hasOwn(end.actorPositions,dispatch.target)&&!Object.hasOwn(end.actorPositions,onsite.target));
    for(const [verb,action] of mapping.actions) if(verb==='raise'&&steps.includes(action)) {
      assert.equal(history[at(action)-1].event.type,'refused');
      if(i===2) assert(at(verifyId)<at(action)&&at(action)<at(openId));
    }
  }
  const accepted=route.indexOf(accept)+1, r=route.indexOf(onsite.sourceAction)+1, d=route.indexOf(dispatch.sourceAction)+1;
  const c=route.indexOf(required.sourceAction)+1;
  assert.deepEqual([c,d,r,accepted],appointment?[9,7,10,13]:[8,9,11,14]);
  deny(main[c],required.sourceAction);
  deny(main[d],dispatch.sourceAction);
  deny(main[r],onsite.sourceAction);
  deny(main[r],accept);
  deny(main[accepted-1],send);
  const run=async indices=>(await walk(indices.map(n=>typeof n==='string'?n:name(n)))).at(-1);
  if(appointment) {
    const wrong=await run([1,'e-gatestall-pumphouse',2,3,'e-pumphouse-dutyroom',4,5,6,'e-dutyroom-demofield',8,10,11]);
    assert.equal(state(wrong).reliefRecords.checks[required.fact],undefined);
    deny(wrong,name(9),true);
    deny(wrong,accept,true);
    deny(main[c-1],name(8),true);
    const noOriginal=await run([1,'e-gatestall-pumphouse',2,'e-pumphouse-demofield']);
    deny(noOriginal,name(7),true);
    const onlyData=await run([1,'e-gatestall-pumphouse',2,3,'e-pumphouse-demofield',7,10,11]);
    deny(onlyData,name(9),true);
    deny(onlyData,accept,true);
    const noRoster=await run([1,'e-gatestall-pumphouse',2,'e-pumphouse-dutyroom']);
    deny(noRoster,name(6),true);
    const noReview=await run([...route.slice(0,r-1),10,11]);
    deny(noReview,accept,true);
    const unopened=await run([...route.slice(0,r),10]);
    deny(unopened,accept);
  } else {
    const desk=[1,'e-poststation-ceremony',2,3];
    const missing=await run([...desk,'e-ceremony-witness']);
    deny(missing,name(5),true);
    deny(missing,name(7),true);
    const withoutOath=await run([1,'e-poststation-outpost',4,'e-outpost-witness']);
    deny(withoutOath,name(5),true);
    const letter=await run([...desk,'e-ceremony-outpost',4,'e-outpost-witness',5,6,
      'e-witness-outpost',9,10,12,13]);
    deny(letter,name(8),true);
    deny(letter,accept,true);
    const noPost=await run([...route.slice(0,r-1),9,10]);
    deny(noPost,accept,true);
    const unopened=await run([...route.slice(0,r),9]);
    deny(unopened,accept);
  }
  const deadlines=[c,d,r,accepted].map(ix=>[route.slice(0,ix-1),state(main[ix-1]).position,route[ix-1]]);
  if(appointment) deadlines.push([reliefRecovery.slice(0,reliefRecovery.indexOf(name(8))),onsite.at,name(8)]);
  for(const [prefix,site,action] of deadlines) {
    const path=reliefPad(prefix,site.slice(4),reliefCycles[id],33);
    const stages=await walk([...path,action]);
    for(const session of stages.at(-1)) assert.deepEqual([session.view().phase,session.view().elapsed],['failed',34]);
    const exhausted=state(stages.at(-1)), prior=state(stages.at(-2));
    assert.equal(exhausted.history.at(-1).event.type,'exhausted');
    for(const key of ['actorPositions','reliefRecords','evidence','consentReceipt']) assert.deepEqual(exhausted[key],prior[key]);
  }
  const success=await walk([...reliefPad(route.slice(0,-2),reliefCycles[id][0],reliefCycles[id],32),accept,send]);
  for(const session of success.at(-1)) assert.deepEqual(score(session),[34,33,56,accept]);
  const engine=createSystemExploration(pack,{fixedBinding:row.binding});
  function reject(pair,name,edit,args) {
    const s=state(pair), command=commands.get(name)[0];
    edit(s);
    const result=engine.v03Dispatch(s,{...command,revision:s.revision,args:{...command.args,...args}});
    assert(!result.ok&&result.state===s,name);
  }
  reject(main[r-1],onsite.sourceAction,s=>{s.history[d-1].event.type='researched';});
  reject(main[r-1],onsite.sourceAction,s=>{s.history[c-1].event.type='researched';});
  reject(main[c-1],required.sourceAction,()=>{},{targetId:onsite.target});
  reject(main[r-1],onsite.sourceAction,()=>{},{unit:'other'});
  if(appointment) reject(main[c-1],required.sourceAction,()=>{},{scenario:'alternate-test'});
  reject(main[accepted],send,()=>{},{targetId:onsite.target});
  const tamper=[
    s=>{s.history[c-1].event.type='researched';},
    s=>{s.history[c-1].event.verification.readings[0].revision++;},
    s=>{s.reliefRecords.checks[required.fact].instance='elsewhere';},
    s=>{s.history[d-1].event.unit='other';},
    s=>{s.reliefRecords.dispatch.recordRevision++;},
    s=>{s.reliefRecords.takeover.dispatchRevision--;},
    s=>{s.history[r-1].event.speaker=unit;},
    s=>{s.history[r-1].event.type='researched';},
    s=>{s.actorPositions[unit]=dispatch.at;},
    ...(appointment?[s=>{s.history[c-1].args.scenario='alternate-test';},
      s=>{s.reliefRecords.checks[required.fact].result='failed';},s=>{s.reliefRecords.takeover.stage='arrived';}]:[]),
  ];
  for(const edit of tamper) reject(main[accepted-1],accept,edit);
  tamper.push(s=>{s.consentReceipt.performanceRevision--;},s=>{delete s.history[accepted-1].event.performance;},
    s=>{s.reliefRecords.performance.verificationRevision++;},s=>{s.reliefRecords.performance.performer='other';});
  for(const edit of tamper) {
    reject(main[accepted],send,edit);
    const forged=JSON.parse(main[accepted][0].raw);
    edit(forged.state);
    await assert.rejects(fresh().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
  }
  for(const [i,s] of main[accepted].entries()) {
    for(const edit of [s=>s.history.splice(d-1,1),s=>s.evidence.push(onsite.fact)]) {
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
  await assert.rejects(parent.loadSave(main[r][0].raw),{code:'unsupported-reader'});
  const wrong=fixture(pack,map,'unified-1');
  await assert.rejects(wrong.make().createRun(wrong.binding,7),{code:'pack-reader-mismatch'});

  // Real, equal-score control using the original relief contract without performance.
  const weak=structuredClone(mapping);
  delete weak.relief.verification;
  for(const pair of weak.actions) if(spec.checks.includes(pair[1])) pair[0]='read';
  const control=compileCandidateComparison(bytes,id,ledger,weak);
  const weakReader=fixture(control.pack,control.sourceMap);
  assert.equal(weakReader.binding.readerVersion,'unified-1');
  assert.equal(weakReader.binding.packSha256,appointment?
    '48efa4df80bdac7dee39829cb2a171f62eb1f6b048a5cd4f7cd49d88fa2e1f0e':
    '3bbc010abece3b4bdbff63b138de20824aff481e078911cd854d1588832a9ffd');
  let session=await weakReader.make().createRun(weakReader.binding,7);
  for(const action of route) {
    const view=session.view();
    session=session.submit(build.buildV03Command(view,choose(view,pointers(control.sourceMap),action))).session;
  }
  session=await cold(weakReader.make,session);
  assert.deepEqual(score(session),score(main.at(-1)[0]));
  assert.equal(snapshot(session).history[c-1].event.type,'researched');
  assert.equal(snapshot(session).reliefRecords.performance,undefined);
  const swapped=JSON.parse(session.raw);
  swapped.binding=JSON.parse(main.at(-1)[0].raw).binding;
  await assert.rejects(fresh().loadSave(JSON.stringify(swapped)),{code:'invalid-save-state'});
  for(const change of [p=>{p.actions.find(a=>a.id===dispatch.sourceAction).cost=2;},
    p=>{p.actions.find(a=>a.id===onsite.sourceAction).requires.reverse();},
    p=>{p.investigation.investigationBeats[accept][1][0]=unit;},
    p=>{p.investigation.investigationSpeakers[spec.speaker].anchorId=dispatch.target;},
    p=>{p.evidence.find(e=>e.id===required.fact).kind='claim';}]) {
    const altered=structuredClone(source);change(altered);
    const data=Buffer.from(json(altered)),sha256=sha(data);
    assert.throws(()=>compileCandidateComparison(data,id,{...ledger,candidate:{...ledger.candidate,sha256}},
      {...mapping,sha256}),/\/actions\/|\/investigation\//);
  }
  console.log(id,row.binding.packSha256,row.binding.bundleSha256,scores,'replay, refusal recovery, cutoff and control passed');
}

await verify('outsider.r06',[[14,94],[18,86],[18,86],[16,90]]);
await verify('reform.r06',[[13,96],[16,90],[19,84],[17,88],[19,84]]);

async function catalogs(build,root) {
  const {openPartialDirectory}=await from(root,'tools/unified/directory.mjs');
  const {slotKey,partialSlotKey}=await from(root,'tools/unified/slots.mjs');
  return [[build.directory.rows,slotKey],[(await openPartialDirectory(build.read)).cases,partialSlotKey]];
}
const before=await catalogs(prior,baseline),after=await catalogs(build,root);
assert.deepEqual(before.map(([entries])=>entries.size),[93,2]);
assert.deepEqual(after.map(([entries])=>entries.size),[93+Object.keys(verifiedReliefs).length,2]);
for(const id of Object.keys(verifiedReliefs)) assert(!prior.directory.rows.has(id));
for(const [index,[entries,key]] of before.entries()) for(const [id,previous] of entries) {
  const [next,keyFor]=after[index],current=next.get(id);
  assert.deepEqual({...current,runtimeSha256:null},{...previous,runtimeSha256:null},id);
  assert.equal(keyFor(current),key(previous));
  for(const path of [previous.binding.path,previous.sourceMap]) assert.deepEqual(await read(path),await prior.read(path));
}
const older=['despair.r04','despair.r06','trend.r07','despair.r07','reform.r12','fall.r05'];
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
console.log('93+2 bindings, source maps, slot keys and old saves passed',older);
