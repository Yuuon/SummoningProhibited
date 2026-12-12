import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {arrangements} from '../story-migration/arrangement-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {primaryRoutes,alternateRoutes,arrangementFirst,arrangementRevisits} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacy,candidates]=process.argv.slice(2);
assert(root&&baseline&&legacy&&candidates,'Usage: verify-arrangement.mjs BUILD BUILD_85 LEGACY_READER CANDIDATE_DATA');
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
  const row=directory.rows.get(id), mapping=arrangements[id], ledger=rows[id];
  const map=await directory.sourceMap(row), actions=pointers(map), pack=JSON.parse(await read(row.binding.path));
  const bytes=await readFile(join(candidates,map.source.file)), source=JSON.parse(bytes);
  const oldBinding={contract:'legacy-v03',readerVersion:'1',caseId:source.id,configId:source.configId,
    packVersion:source.version,packSha256:sha(bytes),bundleSha256:null,path:map.source.file};
  const readers=[fresh,()=>old.createFixedCaseConsumer({manifest:[oldBinding],readPack:()=>bytes})];
  const start=await Promise.all(readers.map((make,i)=>make().createRun([row.binding,oldBinding][i],7)));
  const [rule]=pack.world.obligations, {arrangement,relationId}=rule;
  const issued=id==='trend.r12', release=arrangement.sourceAction, evidence=arrangement.evidence.sourceAction;
  const choice=arrangement.confirmation.sourceAction, materials=issued?['pass']:['waiver','stop'];
  const lookup=path=>path.slice(1).split('/').reduce((obj,key)=>obj[key],source);
  assert.deepEqual([row.cells,row.binding.readerVersion,sha(bytes),digest(pack),row.binding.bundleSha256],
    [mapping.cells,'unified-21',mapping.sha256,row.binding.packSha256,digest({packSha256:digest(pack),sourceMap:map})]);
  assert.deepEqual(map.target,{caseId:pack.id});
  assert.equal(lookup(map.arrangement.relation),relationId);
  assert.equal(lookup(map.arrangement.agreement).tier,'optimal');
  assert.equal(lookup(map.arrangement.refusal).grant,'refusal0');
  for(const [key,name] of Object.entries({release,evidence,confirmation:choice})) {
    const path=map.arrangement[key], a=lookup(path), entry=[...actions.values()].find(e=>e.path===path);
    assert.deepEqual([a.id,lookup(entry.at),lookup(entry.target),lookup(entry.cost),lookup(entry.source),lookup(entry.result)],
      [name,a.at,a.target,1,a.target,a.grant]);
    assert.deepEqual(lookup(entry.excludes),['refusal0']);
    assert.deepEqual(lookup(entry.beats),source.investigation.investigationBeats[name]);
  }
  if(!issued) {
    const signer=lookup(map.arrangement.signedByHotspot.split('/label')[0]);
    assert.equal(signer.id,arrangement.signedByHotspot);
    assert(signer.actions.includes(release)&&signer.label);
  }
  assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length],
    [source.actions.length,mapping.field.beats,source.edges.length]);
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
  const route=primaryRoutes[id], routes=[route,alternateRoutes[id],arrangementFirst[id],arrangementRevisits[id]];
  let main,alternate;
  for(const [i,steps] of routes.entries()) {
    const stages=await walk(steps);
    if(!i) main=stages;
    if(i===1) alternate=stages;
    for(const session of stages.at(-1)) assert.deepEqual(score(session),[steps.length,steps.length-1,scores[i],'agree']);
    const at=name=>steps.indexOf(name)+1;
    const r=at(release), e=at(evidence), c=at(choice), a=at('agree');
    const {history,arrangementState:record,inventory}=state(stages.at(-1));
    const place=issued?'site2':'site1', desk=issued?'point-site2-4':'point-site1-3';
    assert.deepEqual(inventory,{});
    assert.equal(state(stages[r-1]).obligations[relationId],'active');
    assert.equal(state(stages[r]).obligations[relationId],'released');
    assert.deepEqual(record.release,{relationId,sourceAction:release,at:place,target:desk,revision:r,
      resultFact:issued?'cancel':'waiver',...(issued?{method:'cancellation'}:{method:'signed-waiver',signedByHotspot:desk})});
    assert.equal(history[r-1].event.type,'obligation-released');
    assert.deepEqual(history[r-1].event.release,record.release);
    const proof=history[e-1].event;
    if(issued) {
      assert(e>r);
      assert.equal(proof.type,'credential-issued');
      assert.deepEqual(record.credential,{relationId,sourceAction:evidence,at:place,target:desk,resultFact:'pass',releaseRevision:r,revision:e});
      assert.deepEqual(proof.credential,record.credential);
    } else {
      assert.deepEqual([proof.type,proof.target,proof.at,proof.facts],['researched','point-site0-2','site0',['stop']]);
      assert.equal(record.credential,null);
    }
    assert.deepEqual(history[c-1].args.materialIds,materials);
    assert.equal(history[c-1].event.type,'compared');
    const links={relationId,releaseRevision:r,evidenceRevision:e};
    assert.deepEqual(record.confirmation,{...links,target:'subject',sourceAction:choice,at:place,revision:c,
      effect:issued?'anonymous-exit':'personal-timing',resultFact:issued?'leave':'choice'});
    assert.deepEqual(history[c-1].event.confirmation,record.confirmation);
    assert.equal(state(stages[c]).position,place);
    assert.equal(state(stages[c]).consentReceipt,null);
    assert.deepEqual(stages[a][0].view().actions.filter(action=>action.enabled).map(action=>action.id),['return:subject']);
    for(const receipt of [state(stages[a]).consentReceipt,history[a-1].event])
      for(const [key,value] of Object.entries({...links,comparisonRevision:c})) assert.equal(receipt[key],value);
    assert.deepEqual(history.slice(-2).map(h=>h.event.type),['agreed','returned']);
    deny(stages[r],release);
    deny(stages[e],evidence);
    deny(stages[c-1],'agree');
    deny(stages[c],choice);
    deny(stages[c],'send');
    deny(stages.at(-1),'send');
  }
  const checked=issued?9:8, accepted=checked+1;
  const before=main[checked-1], moves=issued?['go-2-1','go-1-2']:['go-1-0','go-0-1'];
  deny(main[route.indexOf('open')],choice);
  deny((await walk([moves[0]],before)).at(-1),choice);
  deny((await walk([moves[0]],main[4])).at(-1),release);
  if(issued) {
    deny(main[4],evidence);
    deny((await walk([moves[0]],main[5])).at(-1),evidence);
  }
  for(const omit of issued?[[release,evidence],[evidence]]:[[release],[evidence]]) {
    const incomplete=(await walk(route.slice(0,checked-1).filter(name=>!omit.includes(name)))).at(-1);
    deny(incomplete,choice);
  }
  for(const [pair,time] of [[alternate[issued?6:5],issued?7:6],[before,issued?9:8]]) {
    const refused=(await walk(['do-refusal0'],pair)).at(-1);
    assert.equal(state(refused).elapsed,time);
    assert.deepEqual(state(refused).arrangementState,state(pair).arrangementState);
    assert.equal(state(refused).consentReceipt,null);
    for(const name of [release,choice,'agree','send']) deny(refused,name);
    if(issued) deny(refused,evidence);
  }
  deny(main[checked],'do-refusal0');
  for(const name of issued?[release,evidence,choice,'agree']:[release,choice]) {
    const path=name===release?[issued?'go-0-2':'go-0-1']:route.slice(0,route.indexOf(name));
    if(path.length%2===0) path.push('go-2-0','go-0-1','go-1-2');
    for(let i=path.length;i<31;i+=2) path.push(...moves);
    const delayed=(await walk(path)).at(-1), exhausted=(await walk([name],delayed)).at(-1);
    assert.deepEqual([state(exhausted).elapsed,state(exhausted).phase,state(exhausted).history.at(-1).event.type],
      [32,'failed','exhausted']);
    for(const key of ['obligations','arrangementState','evidence','consentReceipt'])
      assert.deepEqual(state(exhausted)[key],state(delayed)[key]);
  }
  const engine=createSystemExploration(pack,{fixedBinding:row.binding});
  function reject(pair,name,edit,args) {
    const s=state(pair), command=commands.get(name)[0];
    edit(s);
    const result=engine.v03Dispatch(s,{...command,revision:s.revision,args:{...command.args,...args}});
    assert(!result.ok&&result.state===s,name);
  }
  reject(main[4],release,()=>{},{targetId:'subject'});
  reject(before,choice,()=>{},{targetId:rule.target});
  reject(before,choice,()=>{},{materialIds:materials.slice(1)});
  reject(main[accepted],'send',()=>{},{targetId:rule.target});
  if(issued) {
    reject(main[5],evidence,()=>{},{releaseRevision:4});
    reject(main[5],evidence,()=>{},{targetId:'subject'});
    reject(main[5],evidence,s=>{s.history[4].event.type='researched';});
    // Both runs are valid, but the earlier release in the second run is not this one.
    const other=state((await walk(arrangementFirst[id].slice(0,3))).at(-1));
    reject(before,choice,s=>{
      s.arrangementState.credential=other.arrangementState.credential;
      s.history[5]=other.history[2];
    });
  }
  const tamper=[
    s=>{s.obligations[relationId]='active';},
    s=>{s.history[4].event.type='researched';},
    s=>{s.history[4].args.targetId='subject';},
    s=>{s.arrangementState.release.relationId='unrelated';},
    s=>{s.arrangementState.release.at='site0';},
    s=>{s.history[4].event.release.sourceAction=evidence;},
  ];
  if(issued) tamper.push(s=>{s.arrangementState.credential.releaseRevision--;},
    s=>{s.history[5].event.type='researched';},s=>{s.history[5].args.releaseRevision--;},
    s=>{s.history[5].event.credential.target='subject';});
  else tamper.push(s=>{delete s.arrangementState.release.signedByHotspot;},
    s=>{delete s.history[4].event.release.signedByHotspot;},s=>{s.history[1].event.at='site1';});
  for(const edit of tamper) reject(before,choice,edit);
  tamper.push(s=>{s.history[checked-1].args.materialIds=[];},
    s=>{s.history[checked-1].event.type='researched';},
    s=>{s.arrangementState.confirmation=null;},
    s=>{s.history[checked-1].event.confirmation.effect='unrelated';});
  reject(before,'agree',s=>{s.evidence.push(arrangement.confirmation.resultFact);});
  for(const edit of tamper) reject(main[checked],'agree',edit);
  for(const key of ['relationId','releaseRevision','evidenceRevision','comparisonRevision']) {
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
  for(const version of ['unified-1','unified-20']) {
    const wrong=fixture(pack,map,version);
    await assert.rejects(wrong.make().createRun(wrong.binding,7),{code:'pack-reader-mismatch'});
  }
  for(const change of [w=>{w.obligations[0].arrangement.evidence.target=issued?'point-site2-3':rule.target;},
    w=>{w.obligations[0].arrangement.signedByHotspot='subject';},w=>{w.refusals[0].excludes=['refusal0'];},
    w=>{w.negotiation.offers[0].requires=[rule.resultFact];},
    w=>{delete w.obligations[0].arrangement;}]) {
    const changed=structuredClone(pack);
    change(changed.world);
    const invalid=fixture(changed,map);
    await assert.rejects(invalid.make().createRun(invalid.binding,7),{code:'invalid-pack'});
  }
  for(const change of [p=>{p.actions[4].cost=2;},p=>{p.actions[5].requires=issued?[]:['waiver'];},
    p=>{p.actions[6].afterIdentity=false;},p=>{p.actions[6].visibleWhen.excludes=[];},
    p=>{p.evidence[2].kind='claim';},p=>{p.investigation.investigationBeats[release]=[];}]) {
    const altered=structuredClone(source);change(altered);
    const data=Buffer.from(json(altered)),sha256=sha(data);
    assert.throws(()=>compileCandidateComparison(data,id,{...ledger,candidate:{...ledger.candidate,sha256}},
      {...mapping,sha256}),/\/actions\//);
  }
  // Ordinary readings can give identical scores. Neither that history nor a
  // mistaken-association release can supply this arrangement's receipts.
  const controls=[{...mapping,obligation:undefined,
    actions:mapping.actions.map(([verb,key])=>[['releaseObligation','issueCredential'].includes(verb)?'read':verb,key])}];
  if(!issued) controls.push({...mapping,obligation:{scope:'mistaken-association',action:release,relationId,
    initialBinding:true,verifiedBy:choice}});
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
      if(step===release||issued&&step===evidence) {
        const entry=snapshot(s).history.at(-1);
        assert.equal(entry.event.type,config.obligation?'obligation-released':'researched');
        reject(before,choice,t=>{t.history[route.indexOf(step)]=entry;});
      }
    }
    assert.deepEqual(score(await cold(weak.make,s)),[route.length,route.length-1,scores[0],'agree']);
    assert.equal(snapshot(s).arrangementState,undefined);
    await assert.rejects(fresh().loadSave(JSON.stringify({...JSON.parse(s.raw),binding:row.binding})),{code:'invalid-save-state'});
  }
  console.log(id,scores,'old/new routes, cold, refusals, exhaustion, integrity and weak controls passed');
}

await verify('lost.r12',[104,100,100,100]);
await verify('trend.r12',[102,102,100,98]);

async function catalogs(build,root) {
  const {openPartialDirectory}=await from(root,'tools/unified/directory.mjs');
  const {slotKey,partialSlotKey}=await from(root,'tools/unified/slots.mjs');
  return [[build.directory.rows,slotKey],[(await openPartialDirectory(build.read)).cases,partialSlotKey]];
}
const before=await catalogs(prior,baseline),after=await catalogs(build,root);
assert.deepEqual(before.map(([entries])=>entries.size),[85,2]);
assert.deepEqual(after.map(([entries])=>entries.size),[87,2]);
for(const id of Object.keys(arrangements)) assert(!prior.directory.rows.has(id));
for(const [index,[entries,key]] of before.entries()) for(const [id,previous] of entries) {
  const [next,keyFor]=after[index],current=next.get(id);
  assert.deepEqual({...current,runtimeSha256:null},{...previous,runtimeSha256:null},id);
  assert.equal(keyFor(current),key(previous));
  for(const path of [previous.binding.path,previous.sourceMap]) assert.deepEqual(await read(path),await prior.read(path));
}
const older=['pursuit.r12','trend.r05','desire.r06','despair.r10','lost.r06','lost.r09'];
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
console.log('85+2 bindings, source maps, slot keys and old saves passed',older);
