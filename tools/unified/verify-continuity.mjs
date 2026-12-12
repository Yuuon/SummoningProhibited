import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {continuityChecks} from '../story-migration/continuity-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {primaryRoutes,alternateRoutes,continuityFirst,continuityRevisits,continuityDeadlines} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacy,candidates]=process.argv.slice(2);
assert(root&&baseline&&legacy&&candidates,'Usage: verify-continuity.mjs BUILD BUILD_87 LEGACY_READER CANDIDATE_DATA');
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
  const row=directory.rows.get(id), mapping=continuityChecks[id], ledger=rows[id];
  const map=await directory.sourceMap(row), actions=pointers(map), pack=JSON.parse(await read(row.binding.path));
  const bytes=await readFile(join(candidates,map.source.file)), source=JSON.parse(bytes);
  const oldBinding={contract:'legacy-v03',readerVersion:'1',caseId:source.id,configId:source.configId,
    packVersion:source.version,packSha256:sha(bytes),bundleSha256:null,path:map.source.file};
  const readers=[fresh,()=>old.createFixedCaseConsumer({manifest:[oldBinding],readPack:()=>bytes})];
  const start=await Promise.all(readers.map((make,i)=>make().createRun([row.binding,oldBinding][i],7)));
  const rule=pack.world.continuityCheck, trial=id==='despair.r11';
  const {prerequisite,trial:test,isolation,independentEvidence:backup,verification}=rule;
  const isolate=isolation.sourceAction, verify=verification.sourceAction;
  const lookup=path=>path.slice(1).split('/').reduce((obj,key)=>obj[key],source);
  assert.deepEqual([row.cells,row.binding.readerVersion,sha(bytes),digest(pack),row.binding.bundleSha256],
    [mapping.cells,'unified-22',mapping.sha256,row.binding.packSha256,digest({packSha256:digest(pack),sourceMap:map})]);
  assert.deepEqual(map.target,{caseId:pack.id});
  assert.equal(lookup(map.continuityCheck.agreement).tier,'optimal');
  assert.equal(lookup(map.continuityCheck.refusal).grant,'refusal0');
  assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length],[11,9,trial?2:6]);
  for(const slot of ['prerequisite',trial?'trial':'independentEvidence','isolation','verification']) {
    const step=rule[slot], path=map.continuityCheck[slot], a=lookup(path), entry=map.actions[step.actionId];
    assert.equal(path,entry.path);
    assert.deepEqual([step.sourceAction,step.target,step.at,step.resultFact,step.cost,step.requires,step.excludes],
      [a.id,a.target,a.at,a.grant,1,a.requires??[],['refusal0']]);
    assert.deepEqual([lookup(entry.sourceAction),lookup(entry.hotspot).id,lookup(entry.source),lookup(entry.result),
      lookup(entry.excludes),lookup(entry.cost),lookup(entry.at),lookup(entry.target)],
      [a.id,a.target,a.target,a.grant,a.visibleWhen.excludes,a.cost,a.at,a.target]);
    assert.deepEqual(lookup(entry.beats),source.investigation.investigationBeats[a.id]);
    assert.deepEqual(entry.inputs.map(link=>lookup(link.requires)),step.requires);
    for(const link of entry.inputs) {
      assert.equal(lookup(link.grant),lookup(link.requires));
      assert.equal(lookup(link.source),lookup(map.actions[link.actionId].target));
    }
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
  function deny(pair,name,missing=false) {
    for(const [i,s] of pair.entries()) {
      const raw=s.raw, view=s.view(), original=commands.get(name)[i];
      // Use the actual blocked command, including its current isolation revision.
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
  const route=primaryRoutes[id], routes=[route,alternateRoutes[id],continuityFirst[id],continuityRevisits[id]];
  let main,alternate;
  for(const [i,steps] of routes.entries()) {
    const stages=await walk(steps);
    if(!i) main=stages;
    if(i===1) alternate=stages;
    for(const session of stages.at(-1)) assert.deepEqual(score(session),[steps.length,steps.length-1,scores[i],'agree']);
    const at=name=>steps.indexOf(name)+1;
    const p=at(prerequisite.sourceAction), r=at(isolate), v=at(verify), a=at('agree');
    const other=at((test??backup).sourceAction);
    if(!i) assert.deepEqual([p,other,r,v,a,steps.length],trial?[2,5,6,7,10,11]:[4,7,5,8,11,12]);
    const {history,inventory,continuityState:record}=state(stages.at(-1));
    assert.deepEqual(inventory,{});
    assert.deepEqual([record.isolatedTarget,record.retainedTarget,record.status,record.retained],
      [isolation.target,verification.target,'verified','verified']);
    const binding=row.binding;
    assert.deepEqual(JSON.parse(record.instanceKey),[binding.contract,binding.caseId,binding.configId,binding.packVersion,
      binding.packSha256,binding.readerVersion,binding.bundleSha256,rule.id,isolation.at,isolation.target,
      verification.at,verification.target]);
    assert.equal(state(stages[r-1]).continuityState.status,'initial');
    assert.equal(state(stages[r]).continuityState.status,'isolated');
    assert.equal(state(stages[v-1]).continuityState.verification,null);
    assert.equal(state(stages[v]).consentReceipt,null);
    assert.deepEqual([record.verification.isolationRevision,record.isolation.revision,record.verification.revision],[r,r,v]);
    if(trial) {
      assert.equal(record.isolation.trialRevision,other);
      assert.equal(state(stages[other]).continuityState.retained,'tested');
      assert.equal(state(stages[other]).continuityState.isolation,null);
    } else assert.equal(record.trial,null);
    function checkRead(origin,read,revision) {
      assert.deepEqual(read,{actionId:origin.actionId,source:origin.target,fact:origin.resultFact,at:origin.at,revision});
      const {id,event}=history[revision-1];
      assert.deepEqual([id,event.type,event.at,event.target,event.facts],[origin.actionId,'researched',origin.at,origin.target,[origin.resultFact]]);
    }
    checkRead(prerequisite,(record.trial??record.isolation).prerequisite,p);
    if(!trial) checkRead(backup,record.verification.independentEvidence,other);
    const effects=[['isolation',r,'function-isolated'],['verification',v,'continuity-verified']];
    if(trial) effects.push(['trial',other,'continuity-tested']);
    for(const [slot,revision,type] of effects) {
      const step=rule[slot], {id,args,event}=history[revision-1];
      assert.deepEqual([id,args.continuityInstanceKey,event.type,event.at,event.target,event.facts],
        [step.actionId,record.instanceKey,type,step.at,step.target,[step.resultFact]]);
      assert.deepEqual(event.continuity,record[slot]);
      assert.equal(event.continuity.sourceAction,step.sourceAction);
      assert.equal(event.continuity.revision,revision);
    }
    if(i===2) assert.equal(state(stages[v]).verified,null);
    for(const receipt of [state(stages[a]).consentReceipt,history[a-1].event])
      assert.deepEqual([receipt.continuityInstanceKey,receipt.prerequisiteRevision,receipt.trialRevision,
        receipt.isolationRevision,receipt.independentRevision,receipt.verificationRevision],
      [record.instanceKey,p,trial?other:undefined,r,trial?undefined:other,v]);
    assert.deepEqual(history.slice(-2).map(h=>h.event.type),['agreed','returned']);
    assert.deepEqual(stages[a][0].view().actions.filter(x=>x.enabled).map(x=>x.id),['return:subject']);
    deny(stages[r],isolate);
    deny(stages[v],verify);
    deny(stages[a-1],'send');
    deny(stages.at(-1),'send');
  }
  const at=name=>route.indexOf(name)+1, r=at(isolate), v=at(verify), accepted=at('agree');
  const prefix=route.slice(0,v-1);
  const without=async name=>(await walk(prefix.filter(step=>step!==name))).at(-1);
  if(trial) {
    deny(main[4],isolate,true);
    deny((await walk(['do-id-a','go-0-1','do-id-b'])).at(-1),test.sourceAction,true);
    deny(main[5],test.sourceAction);
  } else {
    deny(main[3],isolate,true);
    deny(await without(backup.sourceAction),verify,true);
  }
  deny(await without(isolate),verify,true);
  const move=trial?'go-1-0':'go-2-1';
  deny((await walk([move],main[v-1])).at(-1),verify);
  deny((await walk(['go-1-0'],main[r-1])).at(-1),isolate);
  const early=alternate[trial?5:6], late=(await walk(['identify','open'],main[v-1])).at(-1);
  for(const [pair,time] of [[early,trial?6:7],[late,trial?9:10]]) {
    deny(pair,'agree',true);
    deny(pair,'send');
    const refused=(await walk(['do-refusal0'],pair)).at(-1);
    assert.equal(state(refused).elapsed,time);
    assert.deepEqual(state(refused).continuityState,state(pair).continuityState);
    assert.equal(state(refused).consentReceipt,null);
    assert.equal(refused[0].view().evidence.find(f=>f.id==='refusal0').kind,'claim');
    for(const name of [isolate,verify,'agree','send']) deny(refused,name);
  }
  deny(main[accepted-1],'do-refusal0');
  for(const {path,last} of continuityDeadlines(id)) {
    const delayed=(await walk(path)).at(-1), exhausted=(await walk([last],delayed)).at(-1);
    assert.deepEqual([state(exhausted).elapsed,state(exhausted).phase,state(exhausted).history.at(-1).event.type],
      [32,'failed','exhausted']);
    for(const key of ['continuityState','evidence','consentReceipt']) assert.deepEqual(state(exhausted)[key],state(delayed)[key]);
    deny(exhausted,'send');
  }
  const engine=createSystemExploration(pack,{fixedBinding:row.binding});
  function reject(pair,name,edit,args) {
    const s=state(pair), command=commands.get(name)[0];
    edit(s);
    const result=engine.v03Dispatch(s,{...command,revision:s.revision,args:{...command.args,...args}});
    assert(!result.ok&&result.state===s,name);
  }
  reject(main[r-1],isolate,()=>{},{targetId:verification.target});
  reject(main[v-1],verify,()=>{},{continuityInstanceKey:'different-instance'});
  reject(main[v-1],verify,()=>{},{isolationRevision:r-1});
  reject(main[accepted],'send',()=>{},{targetId:verification.target});
  reject(late,'agree',s=>{s.evidence.push(verification.resultFact);});
  const otherId=trial?'reform.r10':'despair.r11';
  const foreign=snapshot((await execute(build,directory.rows.get(otherId),primaryRoutes[otherId])).session);
  const tamper=[
    s=>{s.continuityState.instanceKey=foreign.continuityState.instanceKey;},
    s=>{s.continuityState.isolation=foreign.continuityState.isolation;},
    s=>{s.continuityState.retainedTarget=isolation.target;},
    s=>{s.history[r-1].event.type='researched';},
    s=>{s.history[r-1].args.targetId='subject';},
    s=>{s.history[r-1].event.continuity.sourceAction=verify;},
    s=>{s.continuityState.isolation.revision--;},
    s=>{s.history[at(prerequisite.sourceAction)-1].event.at='elsewhere';},
  ];
  if(trial) tamper.push(s=>{s.continuityState.isolation.trialRevision--;},
    s=>{s.history[at(test.sourceAction)-1].event.type='researched';},s=>{s.continuityState.trial=null;});
  else tamper.push(s=>{s.history[at(backup.sourceAction)-1].args.targetId=isolation.target;});
  for(const edit of tamper) reject(main[v-1],verify,edit);
  tamper.push(s=>{s.history[v-1].event.facts=[];},s=>{s.history[v-1].event.type='researched';},
    s=>{s.history[v-1].args.isolationRevision--;},s=>{s.continuityState.verification.isolationRevision--;},
    s=>{s.continuityState.retained='pending';},s=>{s.continuityState.status='isolated';},
    s=>{s.continuityState.verification=foreign.continuityState.verification;});
  if(!trial) tamper.push(s=>{s.continuityState.verification.independentEvidence.revision--;});
  for(const edit of tamper) reject(main[accepted-1],'agree',edit);
  for(const key of ['continuityInstanceKey','prerequisiteRevision','isolationRevision','verificationRevision',
    trial?'trialRevision':'independentRevision']) {
    tamper.push(s=>{delete s.consentReceipt[key];},s=>{s.history[accepted-1].event[key]=0;});
  }
  for(const edit of tamper) {
    reject(main[accepted],'send',edit);
    const forged=JSON.parse(main[accepted][0].raw);
    edit(forged.state);
    await assert.rejects(fresh().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
  }

  function fixture(pack,map,readerVersion=world.readerVersionForPack(pack)) {
    const bytes=Buffer.from(json(pack)),packSha256=sha(bytes);
    const binding={...row.binding,readerVersion,packSha256,bundleSha256:digest({packSha256,sourceMap:map})};
    return {binding,make:()=>world.createFixedCaseConsumer({manifest:[binding],readPack:()=>bytes,sha256:sha})};
  }
  for(const version of ['unified-1','unified-20','unified-21']) {
    const wrong=fixture(pack,map,version);
    await assert.rejects(wrong.make().createRun(wrong.binding,7),{code:'pack-reader-mismatch'});
  }
  for(const change of [w=>{w.continuityCheck.isolation.target=verification.target;},
    w=>{w.continuityCheck.verification.requires=[];},w=>{w.refusals[0].excludes=['refusal0'];},
    w=>{w.negotiation.offers[0].requires=[isolation.resultFact];},
    w=>{delete w.continuityCheck[trial?'trial':'independentEvidence'];}]) {
    const changed=structuredClone(pack);
    change(changed.world);
    const invalid=fixture(changed,map);
    await assert.rejects(invalid.make().createRun(invalid.binding,7),{code:'invalid-pack'});
  }
  for(const change of [p=>{p.actions[4].cost=2;},p=>{p.actions[5].requires=[];},
    p=>{p.actions[7].afterIdentity=true;},p=>{p.actions[6].visibleWhen.excludes=[];},
    p=>{p.evidence[2].kind='claim';},p=>{p.investigation.investigationBeats[verify]=[];}]) {
    const altered=structuredClone(source);change(altered);
    const data=Buffer.from(json(altered)),sha256=sha(data);
    assert.throws(()=>compileCandidateComparison(data,id,{...ledger,candidate:{...ledger.candidate,sha256}},
      {...mapping,sha256}),/\/actions\//);
  }

  // Equal scores and even a real handoff do not establish continuity.
  const ordinary=mapping.actions.map(([verb,key])=>[['testContinuity','isolateFunction','verifyContinuity'].includes(verb)?'read':verb,key]);
  const controls=[{...mapping,continuityCheck:undefined,actions:ordinary}];
  if(!trial) controls.push({...controls[0],
    localHandoff:{kind:'hotspot',id:'comparison-only',hotspot:verification.target,evidenceInputs:['separate','backup']},
    actions:ordinary.map(([verb,key])=>[key===verify?'completeHandoff':verb,key])});
  for(const config of controls) {
    const control=compileCandidateComparison(bytes,id,ledger,config);
    const weak=fixture(control.pack,control.sourceMap);
    assert.notEqual(weak.binding.readerVersion,row.binding.readerVersion);
    const mismatched=fixture(control.pack,control.sourceMap,row.binding.readerVersion);
    await assert.rejects(mismatched.make().createRun(mismatched.binding,7),{code:'pack-reader-mismatch'});
    let s=await weak.make().createRun(weak.binding,7);
    for(const step of route) {
      const view=s.view();
      s=s.submit(build.buildV03Command(view,choose(view,pointers(control.sourceMap),step))).session;
      if(step===isolate||step===verify) {
        const entry=snapshot(s).history.at(-1);
        assert.equal(entry.event.type,config.localHandoff&&step===verify?'local-handoff-completed':'researched');
        reject(main[accepted-1],'agree',t=>{t.history[at(step)-1]=entry;});
      }
    }
    assert.deepEqual(score(await cold(weak.make,s)),[route.length,route.length-1,scores[0],'agree']);
    assert.equal(snapshot(s).continuityState,undefined);
    if(config.localHandoff) assert.equal(snapshot(s).consentReceipt.handoffRevision,8);
    await assert.rejects(fresh().loadSave(JSON.stringify({...JSON.parse(s.raw),binding:row.binding})),{code:'invalid-save-state'});
  }
  console.log(id,scores,'paired routes, refusals, exhaustion, receipts, cold and weak controls passed');
}

await verify('despair.r11',[102,98,98,98]);
await verify('reform.r10',[100,96,92,96]);

async function catalogs(build,root) {
  const {openPartialDirectory}=await from(root,'tools/unified/directory.mjs');
  const {slotKey,partialSlotKey}=await from(root,'tools/unified/slots.mjs');
  return [[build.directory.rows,slotKey],[(await openPartialDirectory(build.read)).cases,partialSlotKey]];
}
const before=await catalogs(prior,baseline),after=await catalogs(build,root);
assert.deepEqual(before.map(([entries])=>entries.size),[87,2]);
assert.deepEqual(after.map(([entries])=>entries.size),[89,2]);
for(const id of Object.keys(continuityChecks)) assert(!prior.directory.rows.has(id));
for(const [index,[entries,key]] of before.entries()) for(const [id,previous] of entries) {
  const [next,keyFor]=after[index],current=next.get(id);
  assert.deepEqual({...current,runtimeSha256:null},{...previous,runtimeSha256:null},id);
  assert.equal(keyFor(current),key(previous));
  for(const path of [previous.binding.path,previous.sourceMap]) assert.deepEqual(await read(path),await prior.read(path));
}
const older=['cult.r06','despair.r10','reform.r09','lost.r06','lost.r09','lost.r12','trend.r12'];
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
console.log('87+2 bindings, source maps, slot keys and old saves passed',older);
