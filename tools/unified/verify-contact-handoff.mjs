import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {hotspotHandoffs} from '../story-migration/hotspot-handoff-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {primaryRoutes,alternateRoutes,contactHandoffCases} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacy,candidates]=process.argv.slice(2);
assert(root&&baseline&&legacy&&candidates,'Usage: verify-contact-handoff.mjs BUILD BUILD_102 LEGACY_READER CANDIDATE_DATA');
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

const id='cult.r04', route=primaryRoutes[id];
async function verify() {
  const row=directory.rows.get(id), mapping=hotspotHandoffs[id];
  const map=await directory.sourceMap(row), origins=[pointers(map),new Map()];
  const pack=JSON.parse(await read(row.binding.path));
  const original=await readFile(join(candidates,map.source.file)), source=JSON.parse(original);
  const ledger=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url))).rows[id];
  const oldBinding={contract:'legacy-v03',readerVersion:'1',caseId:source.id,configId:source.configId,
    packVersion:source.version,packSha256:sha(original),bundleSha256:null,path:map.source.file};
  const readers=[fresh,()=>old.createFixedCaseConsumer({manifest:[oldBinding],readPack:()=>original})];
  const start=await Promise.all(readers.map((make,i)=>make().createRun([row.binding,oldBinding][i],7)));
  const rule=pack.world.localHandoff;
  const pointer=path=>path.slice(1).split('/').reduce((o,k)=>o[k],source);
  const bySource=new Map([...origins[0]].map(([actionId,entry])=>[entry.id,{actionId,...entry}]));
  assert.deepEqual([row.cells,row.binding.readerVersion,sha(original),digest(pack),row.binding.bundleSha256],
    [mapping.cells,'unified-32',mapping.sha256,row.binding.packSha256,digest({packSha256:digest(pack),sourceMap:map})]);
  assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length],[source.actions.length,mapping.field.beats,source.edges.length]);
  assert.deepEqual(map.target,{caseId:pack.id});
  for(const [i,a] of source.actions.entries()) assert.equal(bySource.get(a.id).path,'/actions/'+i);
  for(const [i,a] of source.edges.entries()) assert.equal(bySource.get(a.id).path,'/edges/'+i);
  const [identify,open,idA,idB,ration,rotation,meet,rescue,refuse,agree,send]=source.actions.map(a=>a.id);
  const refs=map.localHandoff, inputs=['ration','rotation','meet'], target='point-site2-4';
  assert.deepEqual([source.actions.length,source.edges.length,pack.story.nodes.length],[11,6,9]);
  assert.deepEqual([refs.complete,refs.result,refs.resultBeat,refs.receiverInput],
    ['/actions/7','/evidence/5','/investigation/investigationBeats/do-rescue/0','/actions/7/requires/2']);
  assert.deepEqual([pointer(refs.hotspot).id,pointer(refs.resultBeat)[1],pointer(refs.receiverInput)],
    [target,pointer(refs.result).text,'meet']);
  assert.deepEqual([rule.at,rule.hotspot,rule.receiverInput,rule.complete],
    ['site2',target,'meet',{fact:'rescue',cost:1,requires:inputs,excludes:['refusal0']}]);
  const sources=refs.evidenceInputs.map((link,i)=>{
    const point=pointer(link.hotspot), fact=inputs[i], action=pointer(link.action);
    assert.deepEqual([link.action,link.requires,link.source,link.beat],
      ['/actions/'+(i+4),'/actions/7/requires/'+i,'/evidence/'+(i+2)+'/source','/investigation/investigationBeats/do-'+fact+'/0']);
    assert.deepEqual([point.id,point.kind,pointer(link.sourceLabel),pointer(link.beat)[1],action.id],
      [pointer(link.source),'ledger',point.label,source.evidence[i+2].text,[ration,rotation,meet][i]]);
    assert.deepEqual([pointer(link.grant),pointer(link.requires),pointer(link.target),link.actionId],
      [fact,fact,point.id,'read:'+point.id+':'+fact]);
    return {fact,actionId:link.actionId,at:pointer(link.at),target:point.id};
  });
  assert.deepEqual(sources.map(r=>[r.at,r.target]),[
    ['site0','point-site0-2'],['site1','point-site1-4'],['site2','point-site2-3']]);
  const {early,late,first,revisit,deadlines,success}=contactHandoffCases();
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
      const raw=s.raw, view=s.view(), template=commands.get(step)[i];
      const current=view.actions.find(a=>a.id===template.actionId);
      const result=s.submit(current?adapters[i](view,current):{...template,revision:view.revision});
      assert(!result.ok&&!result.session,step);
      if(missing) assert.equal(result.reason.code,['worldConditionRequired','evidenceRequired'][i],step);
      assert.equal(s.raw,raw);
    }
  }
  const state=pair=>snapshot(pair[0]);
  const last=async path=>(await walk(path)).at(-1);
  const main=await walk(route);
  for(const [path,elapsed,points] of [[route,11,100],[alternateRoutes[id],14,94],[first,13,96],[revisit,13,96],[success,31,60]]) {
    const stages=path===route?main:await walk(path);
    const rev=step=>path.indexOf(step)+1, done=rev(rescue), consent=rev(agree);
    if(path===route) assert.deepEqual([ration,rotation,meet,rescue,identify,open,agree,send].map(rev),[1,5,7,8,9,10,11,12]);
    const before=state(stages[done-1]), after=state(stages[done]);
    assert.deepEqual(before.localHandoffState,{complete:null});
    const record={ruleId:rule.id,hotspotId:target,at:'site2',revision:done,sourceFact:'rescue',
      inputs:sources.map((source,i)=>({...source,revision:rev([ration,rotation,meet][i])}))};
    for(const input of record.inputs) {
      assert(input.revision>0&&input.revision<done);
      const step=after.history[input.revision-1];
      assert.deepEqual([step.id,step.event.type,step.event.at,step.event.target,step.event.facts],
        [input.actionId,'researched',input.at,input.target,[input.fact]]);
    }
    assert.deepEqual(after.localHandoffState,{complete:record});
    assert.deepEqual(after.history.at(-1).event,{type:'local-handoff-completed',at:'site2',target,
      variant:rule.id,handoff:record,facts:['rescue']});
    assert.deepEqual(after.evidence,[...before.evidence,'rescue']);
    assert.equal(after.verified,path===alternateRoutes[id]?'subject':null);
    if(path===first) assert(done<rev(idA)&&done<rev(idB));
    assert.equal(after.consentReceipt,null);
    deny(stages[done],rescue);
    deny(stages[consent-1],send);
    assert(!stages[consent-1][0].view().actions.some(a=>a.id===bySource.get(refuse).actionId));
    const accepted=state(stages[consent]);
    assert.deepEqual(accepted.localHandoffState.complete,record);
    assert.deepEqual([accepted.history.at(-1).event.handoffRevision,accepted.consentReceipt.handoffRevision,
      accepted.consentReceipt.recipientId,accepted.consentReceipt.revision],[done,done,'subject',consent]);
    assert.deepEqual(stages[consent][0].view().actions.filter(a=>a.enabled).map(a=>a.id),['return:subject']);
    assert.equal(state(stages.at(-1)).history.at(-1).event.type,'returned');
    for(const s of stages.at(-1)) assert.deepEqual(score(s),[elapsed+1,elapsed,points,agree]);
  }
  for(const path of [early,late]) {
    const denied=await last(path);
    assert.equal(state(denied).elapsed,path===early?7:10);
    assert.equal(state(denied).evidence.includes('meet'),path===late);
    for(const pair of [denied,(await walk(['go-2-1','go-1-2'],denied)).at(-1)]) {
      assert.equal(state(pair).history[path.length-1].event.type,'refused');
      assert.equal(state(pair).localHandoffState.complete,null);
      assert.equal(pair[0].view().evidence.find(f=>f.id==='refusal0').kind,'claim');
      for(const step of [rescue,agree,send]) deny(pair,step);
    }
  }
  for(const missing of [ration,rotation,meet]) {
    const partial=await last(route.slice(0,7).filter(id=>id!==missing));
    deny(partial,rescue,true);
    const site=missing===ration?'0':'1';
    const supply=missing===meet?[meet]:['go-2-'+site,missing,'go-'+site+'-2'];
    const resumed=(await walk([...supply,...route.slice(7)],partial)).at(-1);
    assert.equal(state(resumed).history.at(-1).event.type,'returned');
  }
  deny((await walk(['go-2-1'],main[7])).at(-1),rescue);
  deny(await last(late.slice(0,-1)),agree,true);
  deny(main[8],agree);
  deny(main[9],agree);
  deny(main[10],refuse);
  for(const path of deadlines) {
    const stages=await walk(path),before=state(stages.at(-2)),failed=state(stages.at(-1));
    for(const s of stages.at(-1)) assert.deepEqual([s.view().phase,s.view().elapsed,s.view().report],['failed',32,null]);
    assert.equal(before.elapsed,31);
    assert.equal(failed.history.at(-1).event.type,'exhausted');
    for(const key of ['localHandoffState','consentReceipt','evidence','position']) assert.deepEqual(failed[key],before[key]);
    assert.equal(failed.evidence.includes('meet'),path.at(-1)!==meet);
    assert.equal(Boolean(failed.localHandoffState.complete),path.at(-1)===agree);
    deny(stages.at(-1),send);
  }

  const runtime=createSystemExploration(pack,{fixedBinding:row.binding});
  function reject(pair,step,mutate,args) {
    const state=snapshot(pair[0]), req=commands.get(step)[0];
    mutate(state);
    const result=runtime.v03Dispatch(state,{...req,revision:state.revision,args:{...req.args,...args}});
    assert(!result.ok&&result.state===state,step);
  }
  const intact=()=>{};
  reject(main[7],rescue,intact,{targetId:'point-site2-3'});
  reject(main[7],rescue,intact,{handoffId:'other'});
  reject(main[11],send,intact,{targetId:target});
  reject(main[6],rescue,s=>s.evidence.push('meet'));
  reject(await last(late.slice(0,-1)),agree,s=>s.evidence.push('rescue'));
  const corruptInput=[
    s=>{s.history[6].id=s.history[0].id;},
    s=>{s.history[6].event.target=target;},
    s=>{s.history[6].event.at='site1';},
    s=>{s.history[6].event.facts=['ration','meet'];},
    s=>{s.history[4].event.facts=['ration'];},
    s=>{s.history[0].event.type='talked';},
  ];
  for(const edit of corruptInput) reject(main[7],rescue,edit);
  const invalid=[...corruptInput,
    s=>{s.history[7].event.type='researched';},
    s=>{s.history[7].event.at='site0';},
    s=>{delete s.history[7].event.handoff;},
    s=>{s.localHandoffState.complete=null;},
    ...[r=>r.inputs.pop(),r=>{r.inputs[2]=r.inputs[0];},r=>{r.inputs[2].revision=9;},
      r=>{r.inputs[2].target=target;},r=>{r.inputs[2].at='site1';},r=>{r.hotspotId='point-site2-3';}]
      .map(change=>s=>{
        const record=s.localHandoffState.complete;
        change(record);
        s.history[7].event.handoff=record;
      }),
  ];
  for(const edit of invalid) reject(main[10],agree,edit);
  for(const edit of [...invalid,
    s=>{s.consentReceipt.handoffRevision=7;},
    s=>{s.history[10].event.handoffRevision=7;},
    s=>{s.history[10].event.offer='other';},
  ]) {
    reject(main[11],send,edit);
    const forged=JSON.parse(main[11][0].raw);
    edit(forged.state);
    await assert.rejects(fresh().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
  }
  function fixture(pack,map,readerVersion=world.readerVersionForPack(pack)) {
    const bytes=Buffer.from(json(pack)), packSha256=sha(bytes);
    const binding={...row.binding,caseId:pack.id,configId:pack.configId,packVersion:pack.version,
      readerVersion,packSha256,bundleSha256:digest({packSha256,sourceMap:map})};
    return {binding,make:()=>world.createFixedCaseConsumer({manifest:[binding],readPack:()=>bytes,sha256:sha})};
  }
  for(const version of ['unified-1','unified-11','unified-31']) {
    const wrong=fixture(pack,map,version);
    await assert.rejects(wrong.make().createRun(wrong.binding,7),{code:'pack-reader-mismatch'});
  }
  await assert.rejects(fresh().loadSave(main[11][1].raw),{code:'unsupported-reader'});
  await assert.rejects(readers[1]().loadSave(main[11][0].raw),{code:'unsupported-reader'});
  await assert.rejects(prior.directory.consumer().loadSave(main[11][0].raw),{code:'unsupported-reader'});

  for(const edit of [h=>{delete h.receiverInput;},h=>{h.receiverInput='rotation';},h=>{h.evidenceInputs.pop();},
    h=>{h.evidenceInputs[2]='ration';},h=>{h.evidenceInputs.reverse();},h=>{h.releaseInput='meet';},
    h=>{h.completionAt='site1';},h=>{h.preventionInput='meet';},h=>{h.reviewBasis={};}]) {
    const variant=structuredClone(mapping);
    edit(variant.localHandoff);
    assert.throws(()=>compileCandidateComparison(original,id,ledger,variant));
  }
  for(const edit of [s=>{s.actions[7].requires.pop();},s=>{s.actions[7].requires.reverse();},
    s=>{s.actions[7].afterIdentity=true;},s=>{s.actions[7].cost=2;},s=>{s.actions[7].visibleWhen.excludes=[];},
    s=>{s.actions[6].visibleWhen.excludes=[];},s=>{s.actions[8].visibleWhen.excludes=['meet','refusal0'];},
    s=>{s.actions[9].requires=['meet'];},s=>{s.evidence[4].kind='claim';},
    s=>{s.evidence[4].source=target;},s=>{s.investigation.investigationBeats[meet][0][1]=s.evidence[3].text;},
    s=>{s.hotspots.site1.push(s.hotspots.site2.splice(1,1)[0]);s.actions[6].at='site1';}]) {
    const bad=structuredClone(source);
    edit(bad);
    const bytes=Buffer.from(json(bad)),sha256=sha(bytes);
    assert.throws(()=>compileCandidateComparison(bytes,id,{...ledger,candidate:{...ledger.candidate,sha256}},
      {...mapping,sha256}),/actions|agreements|world/);
  }
  for(const edit of [h=>{delete h.receiverInput;},h=>{h.receiverInput='ration';},h=>{h.evidenceInputs.pop();},
    h=>{h.evidenceInputs[2]=h.evidenceInputs[0];},h=>{h.releaseInput='meet';},h=>{h.preventionInput='meet';}]) {
    const variant=structuredClone(pack);
    edit(variant.world.localHandoff);
    const bad=fixture(variant);
    await assert.rejects(bad.make().createRun(bad.binding,7),{code:'invalid-pack'});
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
  // Both controls are private fixtures. Neither is a catalog entry.
  const {localHandoff,...plain}=mapping;
  const weak=compileCandidateComparison(original,id,ledger,{...plain,
    actions:mapping.actions.map(([verb,step])=>[step===rescue?'read':verb,step])});
  assert.equal(digest(weak.pack),'57ab572b07c8b266aa8f3440c6381ac5d6bd751e04269812a070fc139f94dfa6');
  const inquiry=await replay(weak,route);
  assert.deepEqual(score(inquiry),[12,11,100,agree]);
  assert.equal(snapshot(inquiry).history[7].event.type,'researched');
  assert(!snapshot(inquiry).localHandoffState);
  reject(main[10],agree,s=>{s.history[7]=snapshot(inquiry).history[7];});

  // Reproduce the old two-input false positive without changing the source.
  const two=structuredClone(pack), handoff=two.world.localHandoff;
  delete handoff.receiverInput;
  handoff.evidenceInputs.pop();
  handoff.complete.requires.pop();
  assert.equal(world.readerVersionForPack(two),'unified-11');
  const skipped=await replay({pack:two,sourceMap:map},route.filter(step=>step!==meet));
  assert.deepEqual(score(skipped),[11,10,102,agree]);
  assert(!snapshot(skipped).evidence.includes('meet'));
  assert.equal(snapshot(skipped).localHandoffState.complete.inputs.length,2);
  reject(main[10],agree,s=>{s.localHandoffState=snapshot(skipped).localHandoffState;});
  for(const control of [skipped,inquiry]) {
    await assert.rejects(fresh().loadSave(control.raw),{code:'pack-not-registered'});
    const forged=JSON.parse(control.raw);
    forged.binding=row.binding;
    await assert.rejects(fresh().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
  }
  console.log(id,row.binding.packSha256,row.binding.bundleSha256,'5 routes, 2 refusal windows, 4 cutoffs and both controls passed');
}
await verify();

async function catalogs(build,root) {
  const {openPartialDirectory}=await from(root,'tools/unified/directory.mjs');
  const {slotKey,partialSlotKey}=await from(root,'tools/unified/slots.mjs');
  return [[build.directory.rows,slotKey],[(await openPartialDirectory(build.read)).cases,partialSlotKey]];
}
const before=await catalogs(prior,baseline), after=await catalogs(build,root);
assert.deepEqual(before.map(([rows])=>rows.size),[102,2]);
assert.deepEqual(after.map(([rows])=>rows.size),[103,2]);
assert(!prior.directory.rows.has(id));
for(const [index,[rows,key]] of before.entries()) for(const [id,old] of rows) {
  const [next,keyFor]=after[index], current=next.get(id);
  assert.deepEqual({...current,runtimeSha256:null},{...old,runtimeSha256:null},id);
  assert.equal(keyFor(current),key(old));
  for(const path of [old.binding.path,old.sourceMap]) assert.deepEqual(await read(path),await prior.read(path));
}
const older=['pursuit.r06','despair.r12','despair.r09','pursuit.r04','trend.r04','despair.r08','fall.r08'];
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
console.log('102+2 bindings, slots, original bytes and representative cold saves passed',older);
