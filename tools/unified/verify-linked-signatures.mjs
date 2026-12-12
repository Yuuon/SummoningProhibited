import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {linkedSignatures} from '../story-migration/linked-signatures-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {primaryRoutes,alternateRoutes,signAll,signRecovery,signRevisit,signLimits} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacy,candidates]=process.argv.slice(2);
assert(root&&baseline&&legacy&&candidates,'Usage: verify-linked-signatures.mjs BUILD BUILD_98 LEGACY_READER CANDIDATE_DATA');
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

const id='triumph.r04', route=primaryRoutes[id];
async function verify() {
  const row=directory.rows.get(id), mapping=linkedSignatures[id];
  const map=await directory.sourceMap(row), origins=[pointers(map),new Map()];
  const pack=JSON.parse(await read(row.binding.path));
  const original=await readFile(join(candidates,map.source.file)), source=JSON.parse(original);
  const ledger=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url))).rows[id];
  const oldBinding={contract:'legacy-v03',readerVersion:'1',caseId:source.id,configId:source.configId,
    packVersion:source.version,packSha256:sha(original),bundleSha256:null,path:map.source.file};
  const readers=[fresh,()=>old.createFixedCaseConsumer({manifest:[oldBinding],readPack:()=>original})];
  const start=await Promise.all(readers.map((make,i)=>make().createRun([row.binding,oldBinding][i],7)));
  const rule=pack.world.undertaking, priorRule=rule.priorSignature;
  const pointer=path=>path.slice(1).split('/').reduce((o,k)=>o[k],source);
  const bySource=new Map([...origins[0]].map(([actionId,entry])=>[entry.id,{actionId,...entry}]));
  assert.deepEqual([row.cells,row.binding.readerVersion,sha(original),digest(pack),row.binding.bundleSha256],
    [mapping.cells,'unified-28',mapping.sha256,row.binding.packSha256,digest({packSha256:digest(pack),sourceMap:map})]);
  assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length],[source.actions.length,mapping.field.beats,source.edges.length]);
  assert.deepEqual(map.target,{caseId:pack.id});
  for(const [i,a] of source.actions.entries()) assert.equal(bySource.get(a.id).path,'/actions/'+i);
  for(const [i,a] of source.edges.entries()) assert.equal(bySource.get(a.id).path,'/edges/'+i);
  const action=i=>source.actions[i].id, kin=action(5), seal=action(7), agree=action(12), send=action(13);
  for(const [n,step,hotspot,beat] of [[5,priorRule,'/hotspots/reg-commissariat/1',0],[7,rule,'/hotspots/reg-clinic/4',1]]) {
    const ref=bySource.get(action(n)), a=source.actions[n];
    assert.deepEqual([ref.hotspot,ref.source,ref.performance],[hotspot,'/evidence/'+n+'/source',
      '/investigation/investigationBeats/'+a.id+'/'+beat]);
    assert.equal(pointer(ref.speaker).anchorId,step.signer);
    assert.equal(pointer(ref.hotspot).id,step.signer);
    assert.deepEqual([step.sourceAction,step.at,step.signer,step.requires,step.receiptFact,step.cost,step.evidenceSource],
      [a.id,pointer(ref.location),pointer(ref.signer),pointer(ref.materials),pointer(ref.receipt),1,pointer(ref.source)]);
    assert.deepEqual(ref.inputs.map(r=>pointer(r.action).grant),a.requires);
    assert.deepEqual(ref.inputs.map(r=>pointer(r.requires)),a.requires);
    assert.equal(ref.inputs[0].source,'/evidence/'+(n===5?4:2)+'/source');
  }
  assert.deepEqual(pack.world.negotiation.offers[0].requires,source.actions[12].requires);
  assert.equal(source.actions[12].requires.length,4);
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
  const state=pair=>snapshot(pair[0]);
  const last=async path=>(await walk(path)).at(-1);
  const main=await walk(route);
  assert.deepEqual([action(4),kin,seal,action(8),action(9),agree,send].map(k=>route.indexOf(k)+1),[5,7,9,10,11,12,13]);
  for(const [path,elapsed,points] of [[route,12,92],[alternateRoutes[id],12,92],[signRecovery,17,82],
    [signAll,16,84],[signRevisit,14,88]]) {
    const stages=path===route?main:await walk(path);
    const at=i=>path.indexOf(action(i))+1, a=at(5),b=at(7),c=at(12);
    const first=state(stages[a]).priorSignatureReceipt, final=state(stages[b]).undertakingReceipt;
    assert.equal(state(stages[a]).undertakingReceipt,null);
    assert.deepEqual(state(stages[b]).priorSignatureReceipt,first);
    assert.deepEqual([first.revision,final.revision,final.priorSignatureRevision],[a,b,a]);
    for(const [index,receipt] of [[5,first],[7,final]]) {
      const stage=state(stages[at(index)]),event=stage.history.at(-1).event,src=source.actions[index];
      assert.equal(stage.consentReceipt,null);
      assert.deepEqual(event.signature,receipt);
      assert.equal(receipt.bundleSha256,row.binding.bundleSha256);
      assert.deepEqual([event.type,event.target,event.at,event.facts],['signed',src.target,src.at,[src.grant]]);
      assert.deepEqual([receipt.sourceAction,receipt.signerId,receipt.at,receipt.source,receipt.packSha256],
        [src.id,src.target,src.at,source.evidence[index].source,row.binding.packSha256]);
      for(const [i,input] of receipt.prerequisites.entries()) {
        const origin=source.actions[index===7&&i===0?2:4];
        assert.deepEqual([input.sourceAction,input.at,input.target,input.fact,input.revision],
          [origin.id,origin.at,origin.target,origin.grant,path.indexOf(origin.id)+1]);
        assert.equal(stage.history[input.revision-1].event.at,input.at);
      }
      assert.deepEqual(stage.inventory,{});
      deny(stages[at(index)],src.id);
      assert.equal(stages[at(index)][0].view().actions.find(x=>x.id==='sign:'+src.target).disabledReason.code,'alreadyDone');
    }
    assert.deepEqual([first.prerequisites.length,final.prerequisites.length],[1,2]);
    assert.deepEqual(first.prerequisites[0],final.prerequisites[1]);
    assert.deepEqual(final.acceptance,{subjectOfTransfer:'allocated-supplies',received:true,allocationLocked:true,sealed:true});
    assert.deepEqual(state(stages[c-1]).undertakingReceipt,final);
    for(const i of [10,11]) if(at(i)) {
      const s=state(stages[at(i)]);
      assert.equal(s.history.at(-1).event.type,'refused');
      assert(s.evidence.includes(source.actions[i].grant));
      assert.equal(s.consentReceipt,null);
    }
    const accepted=state(stages[c]);
    assert.deepEqual([accepted.consentReceipt.recipientId,accepted.history.at(-1).event.type,accepted.consentReceipt.revision],
      ['hs_target_hero','agreed',c]);
    for(const receipt of [accepted.consentReceipt,accepted.history.at(-1).event])
      assert.deepEqual([receipt.priorSignatureRevision,receipt.undertakingRevision],[a,b]);
    deny(stages[c-1],send);
    assert.equal(state(stages.at(-1)).history.at(-1).event.type,'returned');
    for(const s of stages.at(-1)) assert.deepEqual(score(s),[elapsed+1,elapsed,points,agree]);
  }

  const [toArchive,toOffice]=[route[2],route[5]];
  for(const [index,path] of [[5,[toArchive,toOffice]],[7,route.slice(0,8).filter(x=>x!==action(2))]]) {
    const pair=await last(path), id=action(index);
    deny(pair,id,true);
    const sign=pair[0].view().actions.find(a=>a.id===commands.get(id)[0].actionId);
    assert.equal(sign.disabledReason.text,source.actions[index].publicHints.evidenceRequired.text);
  }
  deny(await last(route.slice(0,8).filter(x=>x!==kin)),seal,true);
  deny(await last([...route.slice(0,8),action(8),action(9)]),agree,true);
  deny(main[10],agree);
  deny(main[10],action(11),true);
  deny(main[6],seal);
  deny(main[8],kin);
  const {deadlines,success}=signLimits();
  for(const path of deadlines) {
    const stages=await walk(path), before=state(stages.at(-2)),failed=state(stages.at(-1));
    for(const s of stages.at(-1)) assert.deepEqual([s.view().phase,s.view().elapsed],['failed',28]);
    assert.equal(failed.history.at(-1).event.type,'exhausted');
    for(const key of ['priorSignatureReceipt','undertakingReceipt','consentReceipt','evidence','position'])
      assert.deepEqual(failed[key],before[key]);
  }
  for(const s of await last(success)) assert.deepEqual(score(s),[28,27,62,agree]);

  const runtime=createSystemExploration(pack,{fixedBinding:row.binding});
  function reject(pair,step,mutate,args) {
    const state=snapshot(pair[0]), req=commands.get(step)[0];
    mutate(state);
    const result=runtime.v03Dispatch(state,{...req,revision:state.revision,args:{...req.args,...args}});
    assert(!result.ok&&result.state===state,step);
  }
  reject(main[6],kin,()=>{},{targetId:rule.signer});
  reject(main[8],seal,()=>{},{targetId:priorRule.signer});
  reject(main[8],seal,()=>{},{undertakingId:'other'});
  reject(main[12],send,()=>{},{targetId:rule.signer});
  const missingFirst=[
    s=>{s.priorSignatureReceipt=null;},
    s=>{s.priorSignatureReceipt.packSha256='0'.repeat(64);},
    s=>{s.priorSignatureReceipt.bundleSha256='0'.repeat(64);s.history[6].event.signature=s.priorSignatureReceipt;},
    s=>{s.priorSignatureReceipt.signerId=rule.signer;},
    s=>{s.priorSignatureReceipt.prerequisites[0].revision=2;},
    s=>{s.history[6].event.type='researched';},
    s=>{s.history[4].event.target=rule.signer;},
    s=>{s.history[6].args.undertakingId='other';},
  ];
  for(const edit of missingFirst) reject(main[8],seal,edit);
  const invalidChain=[...missingFirst,
    s=>{s.undertakingReceipt.priorSignatureRevision=5;},
    s=>{s.undertakingReceipt.acceptance.allocationLocked=false;},
    s=>{s.undertakingReceipt.prerequisites.reverse();},
    s=>{s.history[8].event.type='researched';},
    s=>{s.history[8].event.at=priorRule.at;},
    s=>{[s.priorSignatureReceipt.revision,s.undertakingReceipt.revision]=[9,7];},
    s=>{[s.priorSignatureReceipt.signerId,s.undertakingReceipt.signerId]=[rule.signer,priorRule.signer];},
  ];
  for(const edit of invalidChain) reject(main[11],agree,edit);
  for(const edit of [...invalidChain,
    s=>{s.consentReceipt.priorSignatureRevision=9;},
    s=>{s.history[11].event.undertakingRevision=7;},
    s=>{s.consentReceipt.undertakingRevision=7;},
  ]) {
    reject(main[12],send,edit);
    const forged=JSON.parse(main[12][0].raw);
    edit(forged.state);
    await assert.rejects(fresh().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
  }
  for(const [i,s] of main[12].entries()) for(const edit of [
    x=>x.history.splice(2,1),x=>x.evidence.push(priorRule.receiptFact)]) {
    const forged=JSON.parse(s.raw);
    edit(forged.state);
    await assert.rejects(readers[i]().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
  }
  function fixture(pack,map,readerVersion=world.readerVersionForPack(pack)) {
    const bytes=Buffer.from(json(pack)), packSha256=sha(bytes);
    const binding={...row.binding,caseId:pack.id,configId:pack.configId,packVersion:pack.version,
      readerVersion,packSha256,bundleSha256:digest({packSha256,sourceMap:map})};
    return {binding,make:()=>world.createFixedCaseConsumer({manifest:[binding],readPack:()=>bytes,sha256:sha})};
  }
  for(const version of ['unified-1','unified-27']) {
    const wrong=fixture(pack,map,version);
    await assert.rejects(wrong.make().createRun(wrong.binding,7),{code:'pack-reader-mismatch'});
  }
  await assert.rejects(fresh().loadSave(main[6][1].raw),{code:'unsupported-reader'});
  await assert.rejects(readers[1]().loadSave(main[6][0].raw),{code:'unsupported-reader'});
  await assert.rejects(prior.directory.consumer().loadSave(main[6][0].raw),{code:'unsupported-reader'});
  const other=fixture(pack,{...map,source:{...map.source,file:'other.json'}});
  assert.equal(other.binding.packSha256,row.binding.packSha256);
  assert.notEqual(other.binding.bundleSha256,row.binding.bundleSha256);
  for(const n of [7,9,12,13]) {
    const altered=JSON.parse(main[n][0].raw);
    altered.binding.bundleSha256=other.binding.bundleSha256;
    await assert.rejects(fresh().loadSave(JSON.stringify(altered)),{code:'pack-not-registered'});
    await assert.rejects(other.make().loadSave(JSON.stringify(altered)),{code:'invalid-save-state'});
  }
  for(const edit of [m=>{m.actions[5][0]='ask';},m=>{m.actions[7][0]='ask';},
    m=>{m.undertaking.priorSignature.action=seal;},m=>{m.undertaking.completion.beat=2;},
    m=>{m.undertaking.priorSignature.beat=1;},m=>{m.undertaking.completion.requires=[priorRule.receiptFact];}]) {
    const bad=structuredClone(mapping);
    edit(bad);
    assert.throws(()=>compileCandidateComparison(original,id,ledger,bad),/actions/);
  }
  for(const edit of [s=>{s.actions[12].requires.shift();},s=>{s.actions[7].requires.reverse();},
    s=>{s.actions[5].cost=2;},s=>{s.actions[7].afterIdentity=true;},s=>{s.evidence[4].kind='claim';},
    s=>{s.actions[0].grant=priorRule.receiptFact;},s=>{s.actions[5].target=rule.signer;}]) {
    const bad=structuredClone(source);
    edit(bad);
    const bytes=Buffer.from(json(bad)),sha256=sha(bytes);
    assert.throws(()=>compileCandidateComparison(bytes,id,{...ledger,candidate:{...ledger.candidate,sha256}},
      {...mapping,sha256}),/actions|agreements/);
  }
  for(const edit of [r=>{r.priorSignature.signer=r.signer;},r=>{r.requires.pop();},
    r=>{r.priorSignature.evidenceSource=r.evidenceSource;},r=>{r.readings.reverse();}]) {
    const bad=structuredClone(pack);
    edit(bad.world.undertaking);
    assert.throws(()=>createSystemExploration(bad,{fixedBinding:row.binding}));
  }

  async function replay(control,path) {
    const replay=fixture(control.pack,control.sourceMap);
    let s=await replay.make().createRun(replay.binding,7);
    for(const name of path) {
      const view=s.view(),choice=choose(view,pointers(control.sourceMap),name);
      const result=s.submit(adapters[0](view,choice));
      assert(result.ok,name);
      s=await cold(replay.make,result.session);
    }
    return s;
  }
  // Reproduce the pre-extension controls in memory. All score 92 but none has both receipts.
  const weak=structuredClone(mapping);
  delete weak.undertaking;
  weak.actions[5][0]=weak.actions[7][0]='ask';
  for(const [index,hash] of [
    [null,'90d1391562958746751d37dcd6399b7c3bfd3805e12cf2a65fb1c91418d210b4'],
    [5,'954369ef9c9fc0a6c8bf46f448c0e0479be72468abc0f1e7b2caf2b407e38d1e'],
    [7,'bb8ce66d0a3baf43788c6ddb992504a0d6ed099bbe67d43160becf52beb54244'],
  ]) {
    const control=compileCandidateComparison(original,id,ledger,weak);
    if(index) {
      // Keep the independent control identities used by the original probes.
      control.pack.id=control.pack.configId='probe-'+index;
      control.pack.version=control.pack.id+'-1';
      const {world:w,story}=control.pack, a=source.actions[index];
      const oldId='ask:'+a.target+':'+a.grant, newId='sign:'+a.target;
      const {actions}=control.sourceMap;
      actions[newId]=actions[oldId];
      delete actions[oldId];
      story.choices[newId]=story.choices[oldId];
      delete story.choices[oldId];
      story.nodes.find(n=>n.when.variant===a.grant).when={event:'signed',target:a.target};
      w.fieldwork.topics=w.fieldwork.topics.filter(t=>t.id!==a.grant);
      w.entities.find(e=>e.id===a.target).evidenceSource=source.evidence[index].source;
      w.undertaking={id:'handover-sign',subjectOfTransfer:'allocation',signer:a.target,at:a.at,
        requires:a.requires,receiptFact:a.grant,cost:a.cost};
      w.negotiation.offers[0].undertaking=w.undertaking.id;
    }
    assert.equal(digest(control.pack),hash);
    const session=await replay(control,route);
    assert.deepEqual(score(session),score(main.at(-1)[0]));
    const s=snapshot(session);
    assert.deepEqual(s.history.filter(x=>x.event.type==='signed').map(x=>x.event.target),
      index?[source.actions[index].target]:[]);
    assert(!s.priorSignatureReceipt);
    if(index===7) {
      const prefix=await replay(control,route.slice(0,8));
      assert(snapshot(prefix).evidence.includes(priorRule.receiptFact));
      reject([prefix],seal,()=>{});
    }
    const altered=JSON.parse(session.raw);
    altered.binding=row.binding;
    for(const key of ['caseId','configId','version']) altered.state[key]=snapshot(main.at(-1)[0])[key];
    await assert.rejects(fresh().loadSave(JSON.stringify(altered)),{code:'invalid-save-state'});
  }
  console.log(id,row.binding.packSha256,row.binding.bundleSha256,'5 routes, 2 recoverable refusals, 5 cutoffs, 27h return and 3 controls passed');
}
await verify();

async function catalogs(build,root) {
  const {openPartialDirectory}=await from(root,'tools/unified/directory.mjs');
  const {slotKey,partialSlotKey}=await from(root,'tools/unified/slots.mjs');
  return [[build.directory.rows,slotKey],[(await openPartialDirectory(build.read)).cases,partialSlotKey]];
}
const before=await catalogs(prior,baseline), after=await catalogs(build,root);
assert.deepEqual(before.map(([rows])=>rows.size),[98,2]);
assert.deepEqual(after.map(([rows])=>rows.size),[99,2]);
assert(!prior.directory.rows.has(id));
for(const [index,[rows,key]] of before.entries()) for(const [id,old] of rows) {
  const [next,keyFor]=after[index], current=next.get(id);
  assert.deepEqual({...current,runtimeSha256:null},{...old,runtimeSha256:null},id);
  assert.equal(keyFor(current),key(old));
  for(const path of [old.binding.path,old.sourceMap]) assert.deepEqual(await read(path),await prior.read(path));
}
const older=['triumph.r06','triumph.r07','despair.r07','fall.r05','desire.r11','despair.r08'];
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
console.log('98+2 bindings, slots, original bytes and representative cold saves passed',older);
