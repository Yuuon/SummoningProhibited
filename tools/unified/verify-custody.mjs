import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {witnessedCustodies} from '../story-migration/custody-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {primaryRoutes,alternateRoutes,custodyFirst,custodyRevisits,custodyDeadlines} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacy,candidates]=process.argv.slice(2);
assert(root&&baseline&&legacy&&candidates,'Usage: verify-custody.mjs BUILD BUILD_89 LEGACY_READER CANDIDATE_DATA');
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
  const row=directory.rows.get(id), mapping=witnessedCustodies[id], ledger=rows[id];
  const map=await directory.sourceMap(row), actions=pointers(map), pack=JSON.parse(await read(row.binding.path));
  const bytes=await readFile(join(candidates,map.source.file)), source=JSON.parse(bytes);
  const oldBinding={contract:'legacy-v03',readerVersion:'1',caseId:source.id,configId:source.configId,
    packVersion:source.version,packSha256:sha(bytes),bundleSha256:null,path:map.source.file};
  const readers=[fresh,()=>old.createFixedCaseConsumer({manifest:[oldBinding],readPack:()=>bytes})];
  const start=await Promise.all(readers.map((make,i)=>make().createRun([row.binding,oldBinding][i],7)));
  const rule=pack.world.witnessedCustody, shared=id==='reform.r12';
  const {readings,witness,seal,completion}=rule, origin=map.witnessedCustody;
  const finish=completion.sourceAction;
  const lookup=path=>path.slice(1).split('/').reduce((obj,key)=>obj[key],source);
  assert.deepEqual([row.cells,row.binding.readerVersion,sha(bytes),digest(pack),row.binding.bundleSha256],
    [mapping.cells,'unified-23',mapping.sha256,row.binding.packSha256,digest({packSha256:digest(pack),sourceMap:map})]);
  assert.deepEqual(map.target,{caseId:pack.id});
  assert.equal(lookup(map.witnessedCustody.agreement).tier,'optimal');
  assert.equal(lookup(map.witnessedCustody.refusal).grant,'refusal0');
  assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length],
    shared?[13,11,6]:[11,9,2]);
  assert.equal(origin.roleSource,map.actions[witness.actionId].resultBeat);
  assert.equal(origin.objectSource,origin.seal+'/label');
  if(shared) assert.deepEqual([origin.groupSource,origin.editionSource],readings.map(r=>map.actions[r.actionId].resultBeat));
  else assert.equal(origin.signatureWitness,origin.completion+'/label');
  const stages=[...readings,witness,seal,completion], paths=[...origin.readings,origin.witness,origin.seal,origin.completion];
  for(const [i,step] of stages.entries()) {
    const path=paths[i], a=lookup(path), entry=map.actions[step.actionId];
    assert.deepEqual(entry.custodyRule.slice(1).split('/').reduce((obj,k)=>obj[k],pack),step);
    assert(lookup(entry.resultBeat)[1]===source.evidence.find(e=>e.id===a.grant).text);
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
  const route=primaryRoutes[id], routes=[route,alternateRoutes[id],custodyFirst[id],custodyRevisits[id]];
  let main,alternate;
  for(const [i,steps] of routes.entries()) {
    const stages=await walk(steps);
    if(!i) main=stages;
    if(i===1) alternate=stages;
    for(const session of stages.at(-1)) assert.deepEqual(score(session),[steps.length,steps.length-1,scores[i],'agree']);
    const at=name=>steps.indexOf(name)+1;
    const w=at(witness.sourceAction), r=at(seal.sourceAction), c=at(finish), a=at('agree');
    const inputs=readings.map(input=>at(input.sourceAction));
    if(!i) assert.deepEqual([...inputs,w,r,c,a,steps.length],shared?[5,6,8,9,10,13,14]:[2,3,4,9,10,11]);
    const {history,inventory,custodyState:record,undertakingReceipt}=state(stages.at(-1));
    assert.deepEqual(inventory,{});
    const binding=row.binding;
    assert.deepEqual(JSON.parse(record.instanceKey),[binding.contract,binding.caseId,binding.configId,binding.packVersion,
      binding.packSha256,binding.readerVersion,binding.bundleSha256,rule.id,seal.at,seal.target]);
    for(const [slot,revision,type] of [['witness',w,'custody-witnessed'],['seal',r,'custody-sealed'],
      ['completion',c,shared?'custody-shared':'signed']]) {
      const step=rule[slot], {id,args,event}=history[revision-1];
      assert.deepEqual([id,args.targetId,event.type,event.at,event.target,event.facts],
        [step.actionId,step.target,type,step.at,step.target,[step.resultFact]]);
      assert.equal(state(stages[revision-1]).custodyState[slot],null);
      assert.deepEqual(event.custody,record[slot]);
      assert.deepEqual(state(stages[revision]).custodyState[slot],record[slot]);
      assert.deepEqual([event.custody.instanceKey,event.custody.sourceAction,event.custody.revision],
        [record.instanceKey,step.sourceAction,revision]);
      deny(stages[revision],step.sourceAction);
    }
    assert.equal(state(stages[c]).consentReceipt,null);
    assert.deepEqual(record.witness.participant,{role:shared?'joint-teams':'independent-party',
      sourceAction:'do-witness',at:witness.at,target:witness.target});
    assert.deepEqual([record.seal.witnessRevision,record.completion.witnessRevision,record.completion.sealRevision],[w,w,r]);
    function checkRead(origin,read,revision) {
      assert.deepEqual(read,{actionId:origin.actionId,source:origin.target,fact:origin.resultFact,at:origin.at,revision});
      const {id,event}=history[revision-1];
      assert.deepEqual([id,event.type,event.at,event.target,event.facts],[origin.actionId,'researched',origin.at,origin.target,[origin.resultFact]]);
    }
    if(shared) {
      assert.equal(record.seal.object,'restricted-pages');
      assert.equal(state(stages[c]).verified,at('identify')<c?'subject':null);
      assert.deepEqual([record.completion.teams,record.completion.edition],record.witness.inputs);
      readings.forEach((input,j)=>checkRead(input,record.witness.inputs[j],inputs[j]));
    } else {
      assert.equal(record.seal.object,'token');
      assert.equal(record.seal.custodySlipStamped,true);
      assert.deepEqual(record.completion.participant,{role:'independent-party',sourceAction:finish,at:'site1',target:'subject'});
      checkRead(readings[0],record.completion.letter,inputs[0]);
      assert.deepEqual(undertakingReceipt.prerequisites,[
        {fact:'seal',actionId:seal.actionId,revision:r},{fact:'letter',actionId:readings[0].actionId,revision:inputs[0]}]);
      assert.equal(undertakingReceipt.revision,c);
    }
    for(const receipt of [state(stages[a]).consentReceipt,history[a-1].event])
      assert.deepEqual([receipt.custodyInstanceKey,receipt.witnessRevision,receipt.sealRevision,
        receipt.completionRevision,receipt.undertakingRevision],[record.instanceKey,w,r,c,shared?undefined:c]);
    assert.deepEqual(history.slice(-2).map(h=>h.event.type),['agreed','returned']);
    assert.deepEqual(stages[a][0].view().actions.filter(x=>x.enabled).map(x=>x.id),['return:subject']);
    deny(stages[a-1],'send');
    deny(stages.at(-1),'send');
  }
  const at=name=>route.indexOf(name)+1, w=at('do-witness'), r=at('do-seal'), c=at(finish), accepted=at('agree');
  const missing=async (name,revision)=>(await walk(route.slice(0,revision-1).filter(step=>step!==name))).at(-1);
  deny(main[w-1],'do-seal',true);
  if(shared) {
    for(const name of ['do-joint','do-manual']) deny(await missing(name,w),'do-witness',true);
    deny(main[w],finish,true);
    deny((await walk(['do-id-a','go-0-1'])).at(-1),'do-id-b',true);
  } else {
    deny(await missing('do-letter',c),finish,true);
    deny(await missing('do-seal',c),finish,true);
    deny(main[c-2],finish);
  }
  deny((await walk([shared?'go-2-1':'go-0-1'],main[w])).at(-1),'do-seal');
  const early=alternate[shared?7:5], late=shared?(await walk(['identify','open'],main[r])).at(-1):main[c-1];
  for(const [pair,time] of [[early,shared?8:6],[late,shared?12:9]]) {
    deny(pair,'agree',true);
    deny(pair,'send');
    const refused=(await walk(['do-refusal0'],pair)).at(-1);
    assert.equal(state(refused).elapsed,time);
    assert.deepEqual(state(refused).custodyState,state(pair).custodyState);
    assert.equal(state(refused).consentReceipt,null);
    assert.equal(refused[0].view().evidence.find(f=>f.id==='refusal0').kind,'claim');
    for(const name of ['do-witness','do-seal',finish,'agree','send']) deny(refused,name);
  }
  deny(main[accepted-1],'do-refusal0');
  for(const {path,last} of custodyDeadlines(id)) {
    const delayed=(await walk(path)).at(-1), exhausted=(await walk([last],delayed)).at(-1);
    assert.deepEqual([state(exhausted).elapsed,state(exhausted).phase,state(exhausted).history.at(-1).event.type],
      [32,'failed','exhausted']);
    for(const key of ['custodyState','undertakingReceipt','evidence','consentReceipt']) assert.deepEqual(state(exhausted)[key],state(delayed)[key]);
    deny(exhausted,'send');
  }
  const engine=createSystemExploration(pack,{fixedBinding:row.binding});
  function reject(pair,name,edit,args) {
    const s=state(pair), command=commands.get(name)[0];
    edit(s);
    const result=engine.v03Dispatch(s,{...command,revision:s.revision,args:{...command.args,...args}});
    assert(!result.ok&&result.state===s,name);
  }
  reject(main[w-1],'do-witness',()=>{},{targetId:'subject'});
  reject(main[r-1],'do-seal',()=>{},{custodyInstanceKey:'foreign'});
  reject(main[c-1],finish,()=>{},{targetId:shared?'subject':seal.target});
  reject(main[accepted],'send',()=>{},{targetId:seal.target});
  reject(late,'agree',s=>s.evidence.push(completion.resultFact));
  reject(main[w-1],'do-seal',s=>s.evidence.push(witness.resultFact));
  const otherId=shared?'fall.r05':'reform.r12';
  const foreign=snapshot((await execute(build,directory.rows.get(otherId),primaryRoutes[otherId])).session);
  const tamper=[
    s=>{s.custodyState.instanceKey=foreign.custodyState.instanceKey;},
    s=>{s.custodyState.witness.participant.role=foreign.custodyState.witness.participant.role;},
    s=>{s.history[w-1].event.type='researched';},
    s=>{s.history[w-1].args.targetId='subject';},
    s=>{s.history[w-1].event.custody.participant.sourceAction=finish;},
    s=>{s.custodyState.witness.revision--;},
  ];
  for(const edit of tamper) reject(main[r-1],'do-seal',edit);
  tamper.push(s=>{s.custodyState.seal=foreign.custodyState.seal;},
    s=>{s.history[r-1].event.facts=[];},s=>{s.history[r-1].event.type='researched';},
    s=>{s.history[r-1].event.custody.witnessRevision--;},s=>{s.custodyState.seal.witnessRevision--;});
  for(const input of readings) tamper.push(s=>{s.history[at(input.sourceAction)-1].event.at='elsewhere';});
  if(shared) tamper.push(s=>{s.custodyState.witness.inputs.reverse();});
  else tamper.push(s=>{delete s.custodyState.seal.custodySlipStamped;});
  for(const edit of tamper) reject(main[c-1],finish,edit);
  tamper.push(s=>{s.custodyState.completion.sealRevision--;},
    s=>{s.history[c-1].event.custody.sealRevision--;},s=>{s.history[c-1].event.type='researched';});
  if(shared) tamper.push(s=>{
    // Even a matching history and state must not permit sharing the sealed object.
    s.custodyState.completion.edition=s.custodyState.seal;
    s.history[c-1].event.custody.edition=s.custodyState.seal;
  });
  else tamper.push(s=>{s.undertakingReceipt.prerequisites[0].revision--;},
    s=>{delete s.custodyState.completion.participant;},s=>{s.history[c-1].event.prerequisiteRevisions[0]--;});
  for(const edit of tamper) reject(main[accepted-1],'agree',edit);
  for(const key of ['custodyInstanceKey','witnessRevision','sealRevision','completionRevision',...(shared?[]:['undertakingRevision'])])
    tamper.push(s=>{delete s.consentReceipt[key];},s=>{s.history[accepted-1].event[key]=0;});
  for(const edit of tamper) {
    reject(main[accepted],'send',edit);
    const forged=JSON.parse(main[accepted][0].raw);
    edit(forged.state);
    await assert.rejects(fresh().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
  }
  const previousReader=await from(baseline,'tools/unified/consumer-core.mjs');
  for(const reader of [previousReader,old]) {
    const unsupported=reader.createFixedCaseConsumer({manifest:[row.binding],readPack:()=>read(row.binding.path),sha256:sha});
    await assert.rejects(unsupported.loadSave(main[r][0].raw),{code:'unsupported-reader'});
  }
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
  for(const version of ['unified-1','unified-21','unified-22']) {
    const wrong=fixture(pack,map,version);
    await assert.rejects(wrong.make().createRun(wrong.binding,7),{code:'pack-reader-mismatch'});
  }
  for(const change of [w=>{w.witnessedCustody.witness.role='other';},
    w=>{w.witnessedCustody.completion.requires=[w.witnessedCustody.witness.resultFact];},
    w=>{w.witnessedCustody.seal.actionId='read:'+seal.target+':seal';},
    w=>{w.witnessedCustody.seal.requires=[];},w=>{w.refusals[0].excludes=['refusal0'];},
    w=>{w.negotiation.offers[0].requires=[seal.resultFact];},
    w=>{w.witnessedCustody.seal.object='manual';}]) {
    const changed=structuredClone(pack);
    change(changed.world);
    const invalid=fixture(changed,map);
    await assert.rejects(invalid.make().createRun(invalid.binding,7),{code:'invalid-pack'});
  }
  for(const change of [p=>{p.actions[shared?7:5].cost=2;},p=>{p.actions[shared?8:6].requires=[];},
    p=>{p.actions[shared?9:7].requires=[];},p=>{p.actions[shared?8:6].visibleWhen.excludes=[];},
    p=>{p.evidence.find(e=>e.id===seal.resultFact).kind='claim';},
    p=>{p.investigation.investigationBeats[witness.sourceAction]=[];}]) {
    const altered=structuredClone(source);change(altered);
    const data=Buffer.from(json(altered)),sha256=sha(data);
    assert.throws(()=>compileCandidateComparison(data,id,{...ledger,candidate:{...ledger.candidate,sha256}},
      {...mapping,sha256}),/\/actions\//);
  }

  // Paired controls use the same source bytes. The ordinary signature remains
  // valid in the old model but it does not establish custody.
  const actionsAsReads=mapping.actions.map(([verb,key])=>[
    ['witnessCustody','sealCustody','shareCustody'].includes(verb)?'read':verb,key]);
  const control=compileCandidateComparison(bytes,id,ledger,{...mapping,witnessedCustody:undefined,actions:actionsAsReads});
  const weak=fixture(control.pack,control.sourceMap);
  assert.notEqual(weak.binding.readerVersion,row.binding.readerVersion);
  const mismatch=fixture(control.pack,control.sourceMap,row.binding.readerVersion);
  await assert.rejects(mismatch.make().createRun(mismatch.binding,7),{code:'pack-reader-mismatch'});
  let s=await weak.make().createRun(weak.binding,7);
  for(const step of route) {
    const view=s.view();
    s=s.submit(build.buildV03Command(view,choose(view,pointers(control.sourceMap),step))).session;
    if([witness.sourceAction,seal.sourceAction,finish].includes(step)) {
      const entry=snapshot(s).history.at(-1);
      assert.equal(entry.event.type,!shared&&step===finish?'signed':'researched');
      reject(main[accepted-1],'agree',t=>{t.history[at(step)-1]=entry;});
    }
  }
  assert.deepEqual(score(await cold(weak.make,s)),[route.length,route.length-1,scores[0],'agree']);
  assert.equal(snapshot(s).custodyState,undefined);
  if(!shared) assert.deepEqual(snapshot(s).undertakingReceipt.prerequisites[0],
    {actionId:'read:point-site0-2:seal',fact:'seal',revision:4});
  await assert.rejects(fresh().loadSave(JSON.stringify({...JSON.parse(s.raw),binding:row.binding})),{code:'invalid-save-state'});
  console.log(id,scores,'paired routes, refusals, exhaustion, receipts, cold and weak controls passed');
}

await verify('reform.r12',[96,92,90,92]);
await verify('fall.r05',[102,98,102,98]);

async function catalogs(build,root) {
  const {openPartialDirectory}=await from(root,'tools/unified/directory.mjs');
  const {slotKey,partialSlotKey}=await from(root,'tools/unified/slots.mjs');
  return [[build.directory.rows,slotKey],[(await openPartialDirectory(build.read)).cases,partialSlotKey]];
}
const before=await catalogs(prior,baseline),after=await catalogs(build,root);
assert.deepEqual(before.map(([entries])=>entries.size),[89,2]);
assert.deepEqual(after.map(([entries])=>entries.size),[91,2]);
for(const id of Object.keys(witnessedCustodies)) assert(!prior.directory.rows.has(id));
for(const [index,[entries,key]] of before.entries()) for(const [id,previous] of entries) {
  const [next,keyFor]=after[index],current=next.get(id);
  assert.deepEqual({...current,runtimeSha256:null},{...previous,runtimeSha256:null},id);
  assert.equal(keyFor(current),key(previous));
  for(const path of [previous.binding.path,previous.sourceMap]) assert.deepEqual(await read(path),await prior.read(path));
}
const older=['uprising.r05','pursuit.r05','lost.r11','fall.r06','reform.r09','despair.r11','reform.r10'];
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
console.log('89+2 bindings, source maps, slot keys and old saves passed',older);
