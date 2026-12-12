import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {fieldTrials} from '../story-migration/field-trial-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {primaryRoutes,alternateRoutes,trialRevisits} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacy,candidates]=process.argv.slice(2);
assert(root&&baseline&&legacy&&candidates,'Usage: verify-field-trial.mjs BUILD BUILD_83 LEGACY_READER CANDIDATE_DATA');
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
  const row=directory.rows.get(id), mapping=fieldTrials[id], ledger=rows[id];
  const map=await directory.sourceMap(row), actions=pointers(map), pack=JSON.parse(await read(row.binding.path));
  const bytes=await readFile(join(candidates,map.source.file)), source=JSON.parse(bytes);
  const oldBinding={contract:'legacy-v03',readerVersion:'1',caseId:source.id,configId:source.configId,
    packVersion:source.version,packSha256:sha(bytes),bundleSha256:null,path:map.source.file};
  const readers=[fresh,()=>old.createFixedCaseConsumer({manifest:[oldBinding],readPack:()=>bytes})];
  const start=await Promise.all(readers.map((make,i)=>make().createRun([row.binding,oldBinding][i],7)));
  const rule=pack.world.fieldTrial, rev=!!rule.recovery;
  const lookup=path=>path.slice(1).split('/').reduce((obj,key)=>obj[key],source);
  assert.deepEqual([row.cells,row.binding.readerVersion,sha(bytes),digest(pack),row.binding.bundleSha256],
    [mapping.cells,'unified-20',mapping.sha256,row.binding.packSha256,digest({packSha256:digest(pack),sourceMap:map})]);
  assert.deepEqual(map.target,{caseId:pack.id});
  const pointersForTrial=map.fieldTrial;
  for(const key of ['comparison','action',...(rev?['recovery','sample']:[])])
    assert.equal(lookup(pointersForTrial[key]).id,mapping.fieldTrial[key]);
  assert.deepEqual(pointersForTrial.inputs.map(path=>lookup(path).grant),rule.inputs.map(input=>input.fact));
  assert.equal(lookup(pointersForTrial.refusal).grant,rule.refusal);
  assert.equal(lookup(pointersForTrial.returnRule).position,rule.at);
  assert.equal(lookup(pointersForTrial.agreement).tier,'optimal');
  assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length],
    [source.actions.length,mapping.field.beats,source.edges.length]);
  for(const [key,entry] of actions) {
    const a=lookup(entry.path);
    assert.equal(a.id,entry.id);
    if(entry.source) assert.deepEqual([lookup(entry.at),lookup(entry.target),lookup(entry.cost),lookup(entry.source),lookup(entry.result)],
      [a.at,a.target,1,a.target,a.grant],key);
    if(entry.worldRule) {
      assert.deepEqual([lookup(entry.requires),lookup(entry.opening),lookup(entry.identity),lookup(entry.excludes)],
        [a.requires,'open',true,['refusal0']]);
      assert.deepEqual(lookup(entry.beats),source.investigation.investigationBeats[entry.id]);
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
  function deny(pair,name) {
    for(const [i,s] of pair.entries()) {
      const raw=s.raw, result=s.submit({...commands.get(name)[i],revision:s.view().revision});
      assert(!result.ok&&!result.session,name);
      assert.equal(s.raw,raw);
    }
  }
  const state=pair=>snapshot(pair[0]);
  const route=primaryRoutes[id], run=rule.action.sourceAction, finish=rule.recovery?.sourceAction??run;
  const routes=[route,alternateRoutes[id],trialRevisits[id]];
  let main,alternate;
  for(const [i,steps] of routes.entries()) {
    const stages=await walk(steps);
    if(!i) main=stages;
    if(i===1) alternate=stages;
    for(const session of stages.at(-1)) assert.deepEqual(score(session),[steps.length,steps.length-1,scores[i],'agree']);
    const at=name=>steps.indexOf(name)+1;
    const checked=at(mapping.fieldTrial.comparison), tried=at(run), done=at(finish), agreed=at('agree');
    const {trial,recovery,status}=state(stages[done]).fieldTrialState, history=state(stages.at(-1)).history;
    assert.equal(status,'completed');
    assert.equal(state(stages[checked]).fieldTrialState.status,'untried');
    assert.equal(state(stages[tried]).fieldTrialState.status,rev?'pending-recovery':'completed');
    assert.deepEqual([trial.comparisonRevision,trial.revision,trial.subject,trial.at,trial.sourceAction],
      [checked,tried,'subject',rule.at,run]);
    assert.deepEqual(history[checked-1].args.materialIds,rev?['id-a','id-b']:['decay']);
    assert.deepEqual(history[tried-1].event.trial,trial);
    for(const input of [...trial.inputs,...(rev?[trial.object]:[])]) {
      const {event,id:actionId}=history[input.revision-1];
      assert.deepEqual([actionId,event.type,event.at,event.target,event.facts],
        [input.actionId,'researched',input.at,input.source,[input.fact]]);
    }
    if(rev) {
      assert.equal(trial.object.revision,at('do-piece'));
      assert.deepEqual([recovery.trialRevision,recovery.revision,recovery.object],[tried,done,trial.object]);
      assert.deepEqual(history[done-1].event.recovery,recovery);
      deny(stages[tried],'agree');
      deny(stages[checked],finish);
    } else {
      assert.deepEqual(trial.preview,{recipientId:'subject',policy:'voluntary',at:'site1'});
      assert.equal(trial.inputs[0].revision,at('do-decay'));
      assert.notEqual(at('do-id-a'),at('do-decay'));
      assert.equal(history[at('do-id-a')-1].event.target,trial.inputs[0].source);
    }
    assert.deepEqual([state(stages[done]).verified,state(stages[done]).consentReceipt,state(stages[done]).inventory],
      ['subject',null,{}]);
    for(const receipt of [state(stages[agreed]).consentReceipt,history[agreed-1].event])
      assert.deepEqual([receipt.trialRevision,receipt.recoveryRevision],[tried,rev?done:undefined]);
    assert.deepEqual(history.slice(-2).map(e=>e.event.type),['agreed','returned']);
    deny(stages[checked],'agree');
    deny(stages[tried],run);
    deny(stages[done],finish);
    deny(stages[done],'send');
    deny(stages.at(-1),'send');
  }
  const checked=rev?8:7,tried=checked+1,done=rev?10:8,accepted=done+1;
  assert.equal(state(main[checked]).history.at(-1).event.type,'compared');
  assert.equal(state(main[tried]).history.at(-1).event.type,'field-trial');
  if(rev) assert.equal(state(main[done]).history.at(-1).event.type,'trial-recovered');
  const without=await walk(route.slice(0,rev?checked:checked-1).filter(step=>step!==(rev?'do-piece':'do-decay')));
  deny(without.at(-1),rev?run:'do-show');
  deny(main[checked-1],run);
  deny(main[route.indexOf('open')],run);
  const moves=rev?['go-2-1','go-1-2']:['go-1-0','go-0-1'];
  for(const n of new Set([checked,done-1])) deny((await walk(moves.slice(0,1),main[n])).at(-1),n===checked?run:finish);
  for(const n of [route.indexOf('open')+1,done-1]) {
    const refused=(await walk(['do-refusal0'],main[n])).at(-1);
    assert.equal(state(refused).elapsed,n+1);
    assert.deepEqual(state(refused).fieldTrialState,state(main[n]).fieldTrialState);
    for(const action of [run,finish,'agree','send']) deny(refused,action);
  }
  deny(main[done],'do-refusal0');
  const delayed=(await walk(Array(rev?11:12).fill(moves).flat(),main[done-1])).at(-1);
  const exhausted=(await walk([finish],delayed)).at(-1);
  assert.deepEqual([state(exhausted).elapsed,state(exhausted).phase,state(exhausted).history.at(-1).event.type],
    [32,'failed','exhausted']);
  assert.deepEqual(state(exhausted).fieldTrialState,state(delayed).fieldTrialState);
  assert.deepEqual(state(exhausted).evidence,state(delayed).evidence);
  deny(exhausted,'send');

  const engine=createSystemExploration(pack,{fixedBinding:row.binding});
  function reject(pair,name,edit,args) {
    const s=state(pair), command=commands.get(name)[0];
    edit(s);
    const result=engine.v03Dispatch(s,{...command,revision:s.revision,args:{...command.args,...args}});
    assert(!result.ok&&result.state===s,name);
  }
  reject(main[checked],run,()=>{},{targetId:rule.inputs[0].source});
  reject(main[accepted],'send',()=>{},{targetId:rule.inputs[0].source});
  if(rev) reject(main[tried],finish,()=>{},{trialRevision:tried-1});
  const badInputs=[
    s=>{s.history[checked-1].args.materialIds=[];},
    s=>{s.history[checked-1].event.type='researched';},
    s=>{s.history[checked-1].event.at='site0';},
    s=>{s.history[rev?1:3].event.at=rev?'site1':'site0';},
    s=>{s.history[rev?1:3].id=s.history[rev?0:2].id;},
    s=>{s.history[checked-2].event.target='other';},
  ];
  for(const edit of badInputs) reject(main[checked],run,edit);
  const badTrial=[
    ...badInputs,
    s=>{s.fieldTrialState.trial=null;},
    s=>{s.fieldTrialState.trial.comparisonRevision--;},
    s=>{s.history[tried-1].event.type='researched';},
    s=>{s.history[tried-1].event.facts=[];},
    s=>{s.history[tried-1].event.trial.inputs[0].revision++;},
  ];
  if(rev) {
    badTrial.push(s=>{s.fieldTrialState.trial.object.source='other';},s=>{s.fieldTrialState.trial.object.trialRevision++;});
    const other=state(alternate.at(-1)).fieldTrialState;
    badTrial.push(s=>{delete s.fieldTrialState.trial.object;},s=>{s.fieldTrialState.trial.object=other.trial.object;});
    for(const edit of badTrial) reject(main[tried],finish,edit);
    badTrial.push(s=>{s.fieldTrialState.recovery=other.recovery;});
    badTrial.push(s=>{s.fieldTrialState.recovery.trialRevision--;},
      s=>{s.history[done-1].event.recovery.object.revision++;},
      s=>{s.history[done-1].args.trialRevision--;},s=>{s.history[done-1].event.type='researched';});
  } else badTrial.push(s=>{s.fieldTrialState.trial.preview.at='site0';});
  for(const edit of badTrial) reject(main[done],'agree',edit);
  for(const edit of [...badTrial,s=>{s.consentReceipt.trialRevision--;},
    s=>{s.history[accepted-1].event.trialRevision--;},...(rev?[s=>{s.consentReceipt.recoveryRevision--;}]:[])]) {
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
  for(const version of ['unified-1','unified-19']) {
    const wrong=fixture(pack,map,version);
    await assert.rejects(wrong.make().createRun(wrong.binding,7),{code:'pack-reader-mismatch'});
  }
  for(const change of [w=>{w.fieldTrial.inputs[0].source='subject';},w=>{w.fieldTrial.at='site0';},
    w=>{w.fieldTrial.action.requires=[];},w=>{w.refusals[0].excludes=['refusal0'];},
    w=>{w.negotiation.offers[0].requires=[rule.comparison];},
    w=>{if(rev) delete w.fieldTrial.sample; else w.returnSites=[];}]) {
    const changed=structuredClone(pack);
    change(changed.world);
    const invalid=fixture(changed,map);
    await assert.rejects(invalid.make().createRun(invalid.binding,7),{code:'invalid-pack'});
  }
  for(const change of [p=>{p.actions[6].cost=2;},p=>{p.actions[6].requires=[];},
    p=>{p.actions[6].afterIdentity=false;},p=>{p.actions[6].visibleWhen.excludes=[];},
    p=>{p.evidence[rev?3:2].kind='claim';},p=>{p.investigation.investigationBeats[finish]=[];}]) {
    const altered=structuredClone(source);change(altered);
    const data=Buffer.from(json(altered)),sha256=sha(data);
    assert.throws(()=>compileCandidateComparison(data,id,{...ledger,candidate:{...ledger.candidate,sha256}},
      {...mapping,sha256}),/\/actions\//);
  }

  // Weak control: a conversation can grant the same facts and score.
  // Its history still cannot complete a trial or authorize this binding.
  const control=compileCandidateComparison(bytes,id,ledger,{...mapping,fieldTrial:undefined,materialInputs:undefined,
    actions:mapping.actions.map(([verb,key])=>[['present','runTrial','recoverTrial'].includes(verb)?'ask':verb,key])});
  const weak=fixture(control.pack,control.sourceMap);
  for(const [index,steps] of routes.entries()) {
    let s=await weak.make().createRun(weak.binding,7);
    for(const step of steps) {
      const view=s.view();
      s=s.submit(build.buildV03Command(view,choose(view,pointers(control.sourceMap),step))).session;
      if(step===run||step===finish) {
        const entry=snapshot(s).history.at(-1);
        assert.equal(entry.event.type,'researched');
        reject(main[done],'agree',t=>{t.history[(step===run?tried:done)-1]=entry;});
      }
    }
    assert.deepEqual(score(await cold(weak.make,s)),[steps.length,steps.length-1,scores[index],'agree']);
    await assert.rejects(fresh().loadSave(JSON.stringify({...JSON.parse(s.raw),binding:row.binding})),{code:'invalid-save-state'});
  }
  console.log(id,scores,'paired routes, cold, refusals, exhaustion, integrity and weak controls passed');
}

await verify('lost.r06',[104,104,100]);
await verify('lost.r09',[100,96,96]);

async function catalogs(build,root) {
  const {openPartialDirectory}=await from(root,'tools/unified/directory.mjs');
  const {slotKey,partialSlotKey}=await from(root,'tools/unified/slots.mjs');
  return [[build.directory.rows,slotKey],[(await openPartialDirectory(build.read)).cases,partialSlotKey]];
}
const before=await catalogs(prior,baseline),after=await catalogs(build,root);
assert.deepEqual(before.map(([entries])=>entries.size),[83,2]);
assert.deepEqual(after.map(([entries])=>entries.size),[85,2]);
for(const id of Object.keys(fieldTrials)) assert(!prior.directory.rows.has(id));
for(const [index,[entries,key]] of before.entries()) for(const [id,previous] of entries) {
  const [next,keyFor]=after[index],current=next.get(id);
  assert.deepEqual({...current,runtimeSha256:null},{...previous,runtimeSha256:null},id);
  assert.equal(keyFor(current),key(previous));
  for(const path of [previous.binding.path,previous.sourceMap]) assert.deepEqual(await read(path),await prior.read(path));
}
const older=['lost.r08','lost.r11','trend.r04','despair.r10','reform.r09'];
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
console.log('83+2 bindings, source maps, slot keys and old saves passed',older);
