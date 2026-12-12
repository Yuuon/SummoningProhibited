import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {protectedReviews} from '../story-migration/protected-review-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {primaryRoutes,alternateRoutes,protectedReviewPaths} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacy,candidates]=process.argv.slice(2);
assert(root&&baseline&&legacy&&candidates,'Usage: verify-protected-review.mjs BUILD BUILD_100 LEGACY_READER CANDIDATE_DATA');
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

const id='outsider.r04', route=primaryRoutes[id];
async function verify() {
  const row=directory.rows.get(id), mapping=protectedReviews[id];
  const map=await directory.sourceMap(row), origins=[pointers(map),new Map()];
  const pack=JSON.parse(await read(row.binding.path));
  const original=await readFile(join(candidates,map.source.file)), source=JSON.parse(original);
  const ledger=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url))).rows[id];
  const oldBinding={contract:'legacy-v03',readerVersion:'1',caseId:source.id,configId:source.configId,
    packVersion:source.version,packSha256:sha(original),bundleSha256:null,path:map.source.file};
  const readers=[fresh,()=>old.createFixedCaseConsumer({manifest:[oldBinding],readPack:()=>original})];
  const start=await Promise.all(readers.map((make,i)=>make().createRun([row.binding,oldBinding][i],7)));
  const rule=pack.world.protectedReview;
  const pointer=path=>path.slice(1).split('/').reduce((o,k)=>o[k],source);
  const bySource=new Map([...origins[0]].map(([actionId,entry])=>[entry.id,{actionId,...entry}]));
  assert.deepEqual([row.cells,row.binding.readerVersion,sha(original),digest(pack),row.binding.bundleSha256],
    [mapping.cells,'unified-30',mapping.sha256,row.binding.packSha256,digest({packSha256:digest(pack),sourceMap:map})]);
  assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length],[source.actions.length,mapping.field.beats,source.edges.length]);
  assert.deepEqual(map.target,{caseId:pack.id});
  for(const [i,a] of source.actions.entries()) assert.equal(bySource.get(a.id).path,'/actions/'+i);
  for(const [i,a] of source.edges.entries()) assert.equal(bySource.get(a.id).path,'/edges/'+i);
  const action=i=>source.actions[i].id, release=action(6), confirm=action(7), confront=action(9), agree=action(15), send=action(16);
  const roles=[
    [6,'release','detention-lifted','hs_detention_guards','muster-detention-guards',1],
    [7,'confirmation','evacuation-confirmed','hs_safe_exit_post','muster-safe-exit-post',0],
    [9,'confrontation','order-confronted','hs_minister','muster-minister-confront',2],
  ];
  for(const [n,name,,target,sourceId,beat] of [...roles,
    [5,0,null,'hs_detention_roster_desk','verification-roster-desk',0],
    [3,1,null,'hs_gate_dispatch_desk','gate-dispatch-desk',0]]) {
    const record=typeof name==='number'?rule.materials[name]:rule[name], ref=bySource.get(action(n));
    assert.deepEqual([record.sourceAction,record.target,record.source,record.at,record.beat],
      [action(n),target,sourceId,source.actions[n].at,beat]);
    assert.equal(ref.performance,'/investigation/investigationBeats/'+action(n)+'/'+beat);
    assert.equal(ref.source,'/evidence/'+n+'/source');
    assert.deepEqual([pointer(ref.target),pointer(ref.hotspot).id,pointer(ref.source),pointer(ref.speaker).anchorId,
      pointer(ref.performance)[0],pointer(ref.cost),pointer(ref.result)],[target,target,sourceId,target,record.speaker,1,record.fact]);
  }
  for(const n of [6,7,9,15]) {
    const {inputs}=bySource.get(action(n)), required=source.actions[n].requires;
    assert.deepEqual(inputs.map(r=>pointer(r.requires)),required);
    assert.deepEqual(inputs.map(r=>pointer(r.action).grant),required);
    assert.deepEqual(inputs.map(r=>pointer(r.source)),required.map(f=>source.evidence.find(e=>e.id===f).source));
  }
  assert.deepEqual(pack.world.negotiation.offers[0].requires,source.actions[15].requires);
  assert.equal(source.actions[15].requires.length,5);
  assert.equal(pack.timeLimit,36);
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
  const {early,late,beforeTalk,all,deadlines,success}=protectedReviewPaths();
  assert.deepEqual(all.filter(name=>!name.startsWith('e-')),source.actions.map(a=>a.id));
  for(const [path,time,points] of [[route,13,96],[early,17,88],[alternateRoutes[id],16,90],[late,17,88],
    [beforeTalk,17,88],[all,19,84],[success,35,52]]) {
    const stages=path===route?main:await walk(path);
    const at=n=>path.indexOf(action(n))+1;
    if(path===route) assert.deepEqual([5,3,6,7,9,15,16].map(at),[6,4,8,9,10,13,14]);
    for(const [n,name,type,target,origin,beat] of roles) {
      const rev=at(n), s=state(stages[rev]), receipt=s.protectedReview[name], {event}=s.history.at(-1);
      assert.equal(state(stages[rev-1]).protectedReview[name],null);
      assert.deepEqual([event.type,event.target,event.at,event.facts,event.receipt],
        [type,target,'reg-muster',[source.actions[n].grant],receipt]);
      assert.deepEqual([receipt.revision,receipt.sourceAction,receipt.target,receipt.source,receipt.beat,
        receipt.packSha256,receipt.bundleSha256],[rev,action(n),target,origin,beat,row.binding.packSha256,row.binding.bundleSha256]);
      assert.deepEqual(receipt.materials.map(r=>r.revision),n===9?[at(5),at(3)]:[at(5)]);
      for(const [i,r] of receipt.materials.entries()) {
        assert.deepEqual(r,{...rule.materials[i],revision:at(i?3:5)});
        const prior=s.history[r.revision-1];
        assert.deepEqual([prior.id,prior.event.type,prior.event.target,prior.event.at,prior.event.facts],
          [r.actionId,'researched',r.target,r.at,[r.fact]]);
      }
      assert.deepEqual(s.inventory,{});
      assert.equal(s.consentReceipt,null);
      assert.equal(receipt.groupEvacuated,n===7?true:undefined);
      assert.equal(receipt.releaseRevision,n===7?at(6):undefined);
      assert.equal(receipt.confirmationRevision,n===9?at(7):undefined);
      if(path===route) assert(!s.verified);
      deny(stages[rev],action(n));
    }
    for(const n of [8,12,13,14]) if(at(n)) {
      const rev=at(n), s=state(stages[rev]);
      assert.deepEqual(s.protectedReview,state(stages[rev-1]).protectedReview);
      assert.equal(s.history.at(-1).event.type,'refused');
      assert.equal(s.consentReceipt,null);
      assert.equal(stages[rev][0].view().evidence.find(f=>f.id===source.actions[n].grant).kind,'claim');
      if(path===beforeTalk) {
        assert.equal(Boolean(s.verified),n!==8);
        assert(!s.history.some(step=>step.event.type==='opened'));
      }
    }
    const accepted=state(stages[at(15)]);
    for(const proof of [accepted.history.at(-1).event,accepted.consentReceipt])
      assert.deepEqual([proof.releaseRevision,proof.confirmationRevision,proof.confrontationRevision],[at(6),at(7),at(9)]);
    assert.deepEqual([accepted.consentReceipt.recipientId,accepted.consentReceipt.offerId,accepted.consentReceipt.revision,
      accepted.consentReceipt.elapsed,accepted.history.at(-1).event.type],['hs_target_hero',agree,time,time,'agreed']);
    assert.deepEqual(stages[at(15)][0].view().actions.filter(a=>a.enabled).map(a=>a.id),['return:hs_target_hero']);
    deny(stages[at(15)-1],send);
    assert.equal(state(stages.at(-1)).history.at(-1).event.type,'returned');
    for(const s of stages.at(-1)) assert.deepEqual(score(s),[time+1,time,points,agree]);
  }

  const talk=[action(10),action(11)];
  const noRoster=await last([...route.slice(0,4),'e-gatewatch-muster',...talk]);
  for(const step of [release,confirm,confront,action(14),agree]) deny(noRoster,step,true);
  const noDispatch=await last(alternateRoutes[id].slice(0,10));
  for(const step of [action(13),confront,agree]) deny(noDispatch,step,true);
  for(const i of [7,8,9]) {
    const pair=(await walk(talk,main[i])).at(-1);
    deny(pair,agree,true);
    if(i<9) deny(pair,confront,true);
    if(i===7) deny(pair,confirm,true);
  }
  for(const step of [action(12),action(13),action(14)]) deny(main[7],step);
  deny(main[6],release);
  deny(main[11],agree);
  deny(main[12],send);
  for(const path of deadlines) {
    const stages=await walk(path), before=state(stages.at(-2)),failed=state(stages.at(-1));
    assert.equal(before.elapsed,35);
    for(const s of stages.at(-1)) assert.deepEqual([s.view().phase,s.view().elapsed,s.view().report],['failed',36,null]);
    assert.equal(failed.history.at(-1).event.type,'exhausted');
    for(const key of ['protectedReview','consentReceipt','evidence','position']) assert.deepEqual(failed[key],before[key]);
    deny(stages.at(-1),send);
  }

  const runtime=createSystemExploration(pack,{fixedBinding:row.binding});
  function reject(pair,step,mutate,args) {
    const state=snapshot(pair[0]), req=commands.get(step)[0];
    mutate(state);
    const result=runtime.v03Dispatch(state,{...req,revision:state.revision,args:{...req.args,...args}});
    assert(!result.ok&&result.state===state,step);
  }
  for(const [i,step] of [release,confirm,confront].entries()) {
    const original=state(main[i+7]), before=structuredClone(original);
    const success=runtime.v03Dispatch(original,commands.get(step)[0]);
    assert(success.ok);
    assert.deepEqual(original,before);
    assert.deepEqual(success.state.protectedReview,state(main[i+8]).protectedReview);
    reject(main[i+7],step,()=>{},{targetId:roles[(i+1)%3][3]});
    reject(main[i+7],step,()=>{},{materialIds:[]});
  }
  reject(main[9],confront,()=>{},{materialIds:rule.materials.map(m=>m.fact).reverse()});
  reject(main[13],send,()=>{},{targetId:rule.confrontation.target});
  reject(main[7],confirm,s=>s.evidence.push(rule.release.fact));
  reject(main[8],confront,s=>s.evidence.push(rule.confirmation.fact));
  const invalidRelease=[
    s=>{s.history[5].event.target=rule.materials[1].target;},
    s=>{s.history[7].event.target=rule.confirmation.target;},
    s=>{s.history[7].event.type='researched';},
    s=>{s.protectedReview.release=null;},
    s=>{s.protectedReview.release.materials[0].revision=4;},
    s=>{s.protectedReview.release.source=rule.release.target;s.history[7].event.receipt=s.protectedReview.release;},
    s=>{s.protectedReview.release.bundleSha256='0'.repeat(64);s.history[7].event.receipt=s.protectedReview.release;},
  ];
  for(const edit of invalidRelease) reject(main[8],confirm,edit);
  const invalidSafety=[...invalidRelease,
    s=>{s.history[3].event.at=rule.release.at;},
    s=>{s.history[8].event.type='researched';},
    s=>{s.protectedReview.confirmation.releaseRevision=6;},
    s=>{s.protectedReview.confirmation.groupEvacuated=false;s.history[8].event.receipt=s.protectedReview.confirmation;},
    s=>{[s.history[7],s.history[8]]=[s.history[8],s.history[7]];},
    s=>{s.protectedReview.confirmation.speaker=rule.release.speaker;s.history[8].event.receipt=s.protectedReview.confirmation;},
  ];
  for(const edit of invalidSafety) reject(main[9],confront,edit);
  const invalidChain=[...invalidSafety,
    s=>{s.protectedReview.confrontation.confirmationRevision=8;},
    s=>{s.history[9].args.materialIds.reverse();},
    s=>{s.history[9].event.type='researched';},
    s=>{s.history[9].event.receipt.materials.reverse();},
    s=>{s.history[9].event.at=rule.materials[1].at;},
    s=>{s.protectedReview.confrontation=null;},
  ];
  for(const edit of invalidChain) reject(main[12],agree,edit);
  for(const edit of [...invalidChain,s=>{s.consentReceipt.confirmationRevision=8;},
    s=>{s.history[12].event.releaseRevision=9;},s=>{delete s.consentReceipt.confrontationRevision;}]) {
    reject(main[13],send,edit);
    const forged=JSON.parse(main[13][0].raw);
    edit(forged.state);
    await assert.rejects(fresh().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
  }
  for(const [i,s] of main[13].entries()) for(const edit of [
    x=>x.history.splice(7,1),x=>x.evidence.push(rule.confirmation.fact)]) {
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
  for(const version of ['unified-1','unified-29']) {
    const wrong=fixture(pack,map,version);
    await assert.rejects(wrong.make().createRun(wrong.binding,7),{code:'pack-reader-mismatch'});
  }
  await assert.rejects(fresh().loadSave(main[9][1].raw),{code:'unsupported-reader'});
  await assert.rejects(readers[1]().loadSave(main[9][0].raw),{code:'unsupported-reader'});
  await assert.rejects(prior.directory.consumer().loadSave(main[9][0].raw),{code:'unsupported-reader'});
  const other=fixture(pack,{...map,source:{...map.source,file:'other.json'}});
  assert.equal(other.binding.packSha256,row.binding.packSha256);
  assert.notEqual(other.binding.bundleSha256,row.binding.bundleSha256);
  for(const n of [8,9,10,13,14]) {
    const altered=JSON.parse(main[n][0].raw);
    altered.binding.bundleSha256=other.binding.bundleSha256;
    await assert.rejects(fresh().loadSave(JSON.stringify(altered)),{code:'pack-not-registered'});
    await assert.rejects(other.make().loadSave(JSON.stringify(altered)),{code:'invalid-save-state'});
  }
  for(const edit of [m=>{m.actions[7][0]='ask';},m=>{m.protectedReview.release.beat=0;},
    m=>{m.protectedReview.confirmation.source=rule.release.source;},m=>{m.protectedReview.confrontation.action=confirm;},
    m=>{m.protectedReview.materials.reverse();},m=>{m.protectedReview.extra={};}]) {
    const bad=structuredClone(mapping);
    edit(bad);
    assert.throws(()=>compileCandidateComparison(original,id,ledger,bad),/actions/);
  }
  for(const edit of [s=>{s.actions[15].requires.pop();},s=>{s.actions[9].requires.reverse();},
    s=>{s.actions[7].requires.shift();},s=>{s.actions[6].cost=2;},s=>{s.actions[7].afterIdentity=true;},
    s=>{s.evidence[5].kind='claim';},s=>{s.evidence[7].source=rule.confirmation.target;},
    s=>{s.investigation.investigationSpeakers[rule.release.speaker].anchorId=rule.confirmation.target;},
    s=>{s.actions[0].grant=rule.confrontation.fact;},s=>{s.actions[9].target=rule.release.target;}]) {
    const bad=structuredClone(source);
    edit(bad);
    const bytes=Buffer.from(json(bad)),sha256=sha(bytes);
    assert.throws(()=>compileCandidateComparison(bytes,id,{...ledger,candidate:{...ledger.candidate,sha256}},
      {...mapping,sha256}),/actions|agreements/);
  }
  for(const edit of [r=>{r.confirmation.target=r.release.target;},r=>{r.release.source=r.release.target;},
    r=>{r.confrontation.speaker=r.confirmation.speaker;},r=>{r.confrontation.requires.pop();},
    r=>{r.materials.reverse();},r=>{r.confirmation.outcome='extra';}]) {
    const bad=structuredClone(pack);
    edit(bad.world.protectedReview);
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
  // Pin the old all-inquiry projection. It has the same facts and score,
  // but cannot stand in for any of the three live receipts.
  const weak=structuredClone(mapping);
  delete weak.protectedReview;
  for(const [i] of roles) weak.actions[i][0]='ask';
  const control=compileCandidateComparison(original,id,ledger,weak);
  assert.equal(digest(control.pack),'b5ff3753ceaf210932e654804a510166d08f448394f502b45f48ee0594c0b440');
  assert.equal(world.readerVersionForPack(control.pack),'unified-1');
  const session=await replay(control,route), fake=snapshot(session);
  assert.deepEqual(score(session),[14,13,96,agree]);
  assert(!fake.protectedReview);
  for(const [i,[n]] of roles.entries()) {
    const step=fake.history[i+7];
    assert.deepEqual([step.event.type,step.event.facts],['researched',[source.actions[n].grant]]);
    reject(main[[8,9,12][i]],[confirm,confront,agree][i],s=>{s.history[i+7]=step;});
  }
  const altered=JSON.parse(session.raw);
  altered.binding=row.binding;
  await assert.rejects(fresh().loadSave(JSON.stringify(altered)),{code:'invalid-save-state'});
  console.log(id,row.binding.packSha256,row.binding.bundleSha256,'7 successful routes, 4 refusal windows, 6 cutoffs and all-inquiry control passed');
}
await verify();

async function catalogs(build,root) {
  const {openPartialDirectory}=await from(root,'tools/unified/directory.mjs');
  const {slotKey,partialSlotKey}=await from(root,'tools/unified/slots.mjs');
  return [[build.directory.rows,slotKey],[(await openPartialDirectory(build.read)).cases,partialSlotKey]];
}
const before=await catalogs(prior,baseline), after=await catalogs(build,root);
assert.deepEqual(before.map(([rows])=>rows.size),[100,2]);
assert.deepEqual(after.map(([rows])=>rows.size),[101,2]);
assert(!prior.directory.rows.has(id));
for(const [index,[rows,key]] of before.entries()) for(const [id,old] of rows) {
  const [next,keyFor]=after[index], current=next.get(id);
  assert.deepEqual({...current,runtimeSha256:null},{...old,runtimeSha256:null},id);
  assert.equal(keyFor(current),key(old));
  for(const path of [old.binding.path,old.sourceMap]) assert.deepEqual(await read(path),await prior.read(path));
}
const older=['triumph.r04','trend.r08','despair.r08','outsider.r06','reform.r06','desire.r11'];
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
console.log('100+2 bindings, slots, original bytes and representative cold saves passed',older);
