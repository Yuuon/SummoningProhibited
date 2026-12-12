import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {privateReviews} from '../story-migration/private-review-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {primaryRoutes,alternateRoutes,privateReviewPaths} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacy,candidates]=process.argv.slice(2);
assert(root&&baseline&&legacy&&candidates,'Usage: verify-private-review.mjs BUILD BUILD_99 LEGACY_READER CANDIDATE_DATA');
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

const id='trend.r08', route=primaryRoutes[id];
async function verify() {
  const row=directory.rows.get(id), mapping=privateReviews[id];
  const map=await directory.sourceMap(row), origins=[pointers(map),new Map()];
  const pack=JSON.parse(await read(row.binding.path));
  const original=await readFile(join(candidates,map.source.file)), source=JSON.parse(original);
  const ledger=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url))).rows[id];
  const oldBinding={contract:'legacy-v03',readerVersion:'1',caseId:source.id,configId:source.configId,
    packVersion:source.version,packSha256:sha(original),bundleSha256:null,path:map.source.file};
  const readers=[fresh,()=>old.createFixedCaseConsumer({manifest:[oldBinding],readPack:()=>original})];
  const start=await Promise.all(readers.map((make,i)=>make().createRun([row.binding,oldBinding][i],7)));
  const rule=pack.world.privateReview;
  const pointer=path=>path.slice(1).split('/').reduce((o,k)=>o[k],source);
  const bySource=new Map([...origins[0]].map(([actionId,entry])=>[entry.id,{actionId,...entry}]));
  assert.deepEqual([row.cells,row.binding.readerVersion,sha(original),digest(pack),row.binding.bundleSha256],
    [mapping.cells,'unified-29',mapping.sha256,row.binding.packSha256,digest({packSha256:digest(pack),sourceMap:map})]);
  assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length],[source.actions.length,mapping.field.beats,source.edges.length]);
  assert.deepEqual(map.target,{caseId:pack.id});
  for(const [i,a] of source.actions.entries()) assert.equal(bySource.get(a.id).path,'/actions/'+i);
  for(const [i,a] of source.edges.entries()) assert.equal(bySource.get(a.id).path,'/edges/'+i);
  const [identify,open,idA,idB,condition,copy,compare,destroy,refuse,agree,send]=source.actions.map(a=>a.id);
  const {privateReview:refs}=map;
  assert.deepEqual([refs.identity,refs.opening,...refs.inputs,refs.condition,refs.comparison,refs.disposal,
    refs.refusal,refs.agreement,refs.send].map(path=>pointer(path).id),
    [identify,open,idA,idB,copy,condition,compare,destroy,refuse,agree,send]);
  const comparison=bySource.get(compare), disposal=bySource.get(destroy);
  assert.deepEqual(comparison.materials,['/identityRule/proof/0','/identityRule/proof/1','/actions/6/requires/1']);
  assert.deepEqual(comparison.dependencies,['/actions/6/requires/0']);
  assert.deepEqual([disposal.source,disposal.beat,refs.agreementRequires],
    ['/evidence/5/source','/investigation/investigationBeats/do-destroy/0','/actions/9/requires/0']);
  assert.equal(pointer(disposal.beat)[1],source.evidence[5].text);
  assert.deepEqual([rule.subject,rule.at,rule.disposal.sourceAction,rule.disposal.requires,rule.disposal.resultFact],
    [pointer(disposal.target),pointer(disposal.at),destroy,['check'],pointer(refs.agreementRequires)]);
  const materials=comparison.materials.map(pointer);
  assert.deepEqual(materials,['id-a','id-b','copy']);
  const {early,late,revisit,deadlines,success}=privateReviewPaths();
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
  for(const [path,elapsed,points] of [[route,10,102],[alternateRoutes[id],12,98],[revisit,12,98],[success,30,62]]) {
    const stages=path===route?main:await walk(path);
    const rev=step=>path.indexOf(step)+1, a=rev(compare),b=rev(destroy),c=rev(agree);
    if(path===route) assert.deepEqual([a,b,c,rev(send)],[8,9,10,11]);
    const checked=state(stages[a]), proof=checked.history.at(-1).event.privateReview;
    assert.deepEqual([proof.subject,proof.at,proof.revision,proof.sourceAction,proof.identityRevision,
      proof.openedRevision,proof.condition.revision],['subject','site1',a,compare,rev(identify),rev(open),rev(condition)]);
    assert.deepEqual(proof.inputs.map(r=>r.revision),[rev(idA),rev(idB),rev(copy)]);
    assert.deepEqual(proof.inputs.map(r=>r.fact),materials);
    for(const r of [proof.condition,...proof.inputs]) {
      const step=checked.history[r.revision-1];
      assert.deepEqual([step.id,step.event.type,step.event.at,step.event.target,step.event.facts],
        [r.actionId,'researched',r.at,r.source,[r.fact]]);
    }
    assert.equal(checked.privateReviewReceipt,null);
    deny(stages[a],agree,true);
    const disposed=state(stages[b]), receipt=disposed.privateReviewReceipt;
    assert.deepEqual(receipt,{subject:'subject',at:'site1',sourceAction:destroy,record:'review-slip',
      comparison:'check',comparisonRevision:a,revision:b,resultFact:'destroy',publicRegistration:false,
      packSha256:row.binding.packSha256,bundleSha256:row.binding.bundleSha256});
    assert.deepEqual([disposed.history.at(-1).event.type,disposed.history.at(-1).event.disposal],
      ['review-record-destroyed',receipt]);
    assert.deepEqual(disposed.history.slice(0,a),checked.history);
    assert.deepEqual(disposed.evidence,[...checked.evidence,'destroy']);
    assert(disposed.evidence.includes('copy')&&!disposed.publicDisclosureState);
    assert.deepEqual(disposed.inventory,{});
    assert.equal(disposed.consentReceipt,null);
    deny(stages[b],send);
    deny(stages[b],destroy);
    assert(!stages[b][0].view().actions.some(x=>x.id===bySource.get(refuse).actionId));
    const accepted=state(stages[c]), consent=accepted.consentReceipt;
    assert.deepEqual([consent.recipientId,consent.offerId,consent.elapsed,consent.revision],['subject',agree,c,c]);
    for(const record of [consent,accepted.history.at(-1).event])
      assert.deepEqual([record.comparisonRevision,record.disposalRevision],[a,b]);
    assert.deepEqual(stages[c][0].view().actions.filter(x=>x.enabled).map(x=>x.id),['return:subject']);
    assert.equal(state(stages.at(-1)).history.at(-1).event.type,'returned');
    for(const s of stages.at(-1)) assert.deepEqual(score(s),[elapsed+1,elapsed,points,agree]);
  }

  for(const step of [idA,idB,identify]) deny(main[2],step);
  deny(main[6],compare);
  deny(main[7],destroy);
  deny(await last(alternateRoutes[id].slice(0,6)),compare,true);
  const away=await last(revisit.slice(0,9));
  deny(away,destroy);
  for(const path of [early,late]) {
    const denied=await last(path);
    assert.equal(state(denied).elapsed,path===early?7:9);
    assert.equal(state(denied).evidence.includes('check'),path===late);
    for(const pair of [denied,(await walk(['go-1-0','go-0-1'],denied)).at(-1)]) {
      assert.equal(state(pair).history[path.length-1].event.type,'refused');
      assert.equal(state(pair).privateReviewReceipt,null);
      for(const step of [compare,destroy,agree,send]) deny(pair,step);
    }
  }
  deny(main[9],refuse);
  for(const path of deadlines) {
    const stages=await walk(path), before=state(stages.at(-2)),failed=state(stages.at(-1));
    for(const s of stages.at(-1)) assert.deepEqual([s.view().phase,s.view().elapsed],['failed',32]);
    assert.equal(before.elapsed,31);
    assert.equal(before.privateReviewReceipt?.revision,path.at(-1)===agree?31:undefined);
    assert.equal(failed.history.at(-1).event.type,'exhausted');
    for(const key of ['privateReviewReceipt','consentReceipt','evidence','position'])
      assert.deepEqual(failed[key],before[key]);
  }

  const runtime=createSystemExploration(pack,{fixedBinding:row.binding});
  function reject(pair,step,mutate,args) {
    const state=snapshot(pair[0]), req=commands.get(step)[0];
    mutate(state);
    const result=runtime.v03Dispatch(state,{...req,revision:state.revision,args:{...req.args,...args}});
    assert(!result.ok&&result.state===state,step);
  }
  const intact=()=>{};
  for(const materialIds of [['copy'],['id-a','id-a','copy'],[...materials].reverse()])
    reject(main[7],compare,intact,{materialIds});
  reject(main[8],destroy,intact,{targetId:'point-site0-1'});
  reject(main[8],destroy,intact,{comparisonRevision:7});
  reject(main[10],send,intact,{targetId:'point-site1-2'});
  reject(main[7],destroy,s=>s.evidence.push('check'),{comparisonRevision:0});
  reject(main[8],agree,s=>s.evidence.push('destroy'));
  const wrongReview=[
    s=>{s.history[0].event.at='site1';},
    s=>{s.history[2].event.type='compared';},
    s=>{s.history[3].event.target='point-site1-3';},
    s=>{s.history[7].args.materialIds.reverse();},
    s=>{s.history[7].event.type='researched';},
    s=>{s.history[7].event.target='point-site0-1';},
    s=>{s.history[7].event.at='site0';},
    s=>{s.history[7].event.privateReview.inputs[2].revision=4;},
    s=>{delete s.history[7].event.privateReview;},
  ];
  for(const edit of wrongReview) reject(main[8],destroy,edit);
  const wrongChain=[...wrongReview,
    s=>{s.privateReviewReceipt=null;},
    s=>{s.privateReviewReceipt.comparisonRevision=7;},
    s=>{s.privateReviewReceipt.record='copy';},
    s=>{s.privateReviewReceipt.publicRegistration=true;},
    s=>{s.privateReviewReceipt.bundleSha256='0'.repeat(64);s.history[8].event.disposal=s.privateReviewReceipt;},
    s=>{s.history[8].event.type='researched';},
    s=>{delete s.history[8].event.disposal;},
    s=>{s.history[8].args.comparisonRevision=4;},
    s=>{s.history[8].event.disposal.revision=7;},
  ];
  for(const edit of wrongChain) reject(main[9],agree,edit);
  for(const edit of [...wrongChain,
    s=>{s.consentReceipt.disposalRevision=8;},
    s=>{s.consentReceipt.comparisonRevision=9;},
    s=>{delete s.history[9].event.disposalRevision;},
  ]) {
    reject(main[10],send,edit);
    const forged=JSON.parse(main[10][0].raw);
    edit(forged.state);
    await assert.rejects(fresh().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
  }
  for(const [i,s] of main[10].entries()) for(const edit of [
    x=>x.history.splice(8,1),x=>x.history.push(x.history[8]),x=>x.evidence.push('destroy')]) {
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
  for(const version of ['unified-1','unified-28']) {
    const wrong=fixture(pack,map,version);
    await assert.rejects(wrong.make().createRun(wrong.binding,7),{code:'pack-reader-mismatch'});
  }
  await assert.rejects(fresh().loadSave(main[9][1].raw),{code:'unsupported-reader'});
  await assert.rejects(readers[1]().loadSave(main[9][0].raw),{code:'unsupported-reader'});
  await assert.rejects(prior.directory.consumer().loadSave(main[9][0].raw),{code:'unsupported-reader'});
  const other=fixture(pack,{...map,source:{...map.source,file:'other.json'}});
  assert.equal(other.binding.packSha256,row.binding.packSha256);
  assert.notEqual(other.binding.bundleSha256,row.binding.bundleSha256);
  for(const n of [9,10,11]) {
    const altered=JSON.parse(main[n][0].raw);
    altered.binding.bundleSha256=other.binding.bundleSha256;
    await assert.rejects(fresh().loadSave(JSON.stringify(altered)),{code:'pack-not-registered'});
    await assert.rejects(other.make().loadSave(JSON.stringify(altered)),{code:'invalid-save-state'});
  }
  const followup={comparison:compare,action:destroy,offer:agree};
  for(const edit of [m=>{m.actions[7][0]='ask';},m=>{m.followup=followup;},
    m=>{m.privateReview.object=copy;},m=>{m.privateReview.disposal=copy;},
    m=>{m.materialInputs[compare].reverse();},m=>{m.materialInputs[compare]=['copy'];}]) {
    const bad=structuredClone(mapping);
    edit(bad);
    assert.throws(()=>compileCandidateComparison(original,id,ledger,bad));
  }
  for(const edit of [s=>{s.actions[7].requires=['copy'];},s=>{s.actions[7].cost=2;},
    s=>{s.actions[7].visibleWhen.excludes=[];},s=>{s.actions[7].target='point-site0-1';},
    s=>{s.actions[7].at='site0';},s=>{s.actions[9].requires=['check'];},
    s=>{delete s.actions[7].visibleWhen.completedAction;},s=>{s.evidence[5].source='point-site0-1';},
    s=>{s.actions[3].requires=[];},s=>{s.investigation.investigationBeats[destroy][0][1]=s.evidence[3].text;}]) {
    const bad=structuredClone(source);
    edit(bad);
    const bytes=Buffer.from(json(bad)),sha256=sha(bytes);
    assert.throws(()=>compileCandidateComparison(bytes,id,{...ledger,candidate:{...ledger.candidate,sha256}},
      {...mapping,sha256}),/actions|agreements|world/);
  }
  for(const edit of [r=>{r.disposal.requires=['copy'];},r=>{r.disposal.excludes=[];},
    r=>{r.inputs[0]=r.inputs[1];},r=>{r.disposal.object='copy';}]) {
    const bad=structuredClone(pack);
    edit(bad.world.privateReview);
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
  // An otherwise complete, equal-score control really compares the materials,
  // then merely asks. Its history cannot authorize disposal or return here.
  const weak=structuredClone(mapping);
  delete weak.privateReview;
  weak.actions[7][0]='ask';
  weak.followup=followup;
  const control=compileCandidateComparison(original,id,ledger,weak);
  const weakArchive=await replay(control,route), fake=snapshot(weakArchive);
  assert.deepEqual(score(weakArchive),score(main.at(-1)[0]));
  assert.deepEqual([fake.history[7].event.type,fake.history[8].event.type,fake.history[8].event.facts],
    ['compared','researched',['destroy']]);
  assert(!fake.privateReviewReceipt);
  reject(main[9],agree,s=>{s.history[8]=fake.history[8];});
  const altered=JSON.parse(weakArchive.raw);
  altered.binding=row.binding;
  await assert.rejects(fresh().loadSave(JSON.stringify(altered)),{code:'invalid-save-state'});
  console.log(id,row.binding.packSha256,row.binding.bundleSha256,'4 routes, 2 refusals, 3 cutoffs, weak followup and corruptions passed');
}
await verify();

async function catalogs(build,root) {
  const {openPartialDirectory}=await from(root,'tools/unified/directory.mjs');
  const {slotKey,partialSlotKey}=await from(root,'tools/unified/slots.mjs');
  return [[build.directory.rows,slotKey],[(await openPartialDirectory(build.read)).cases,partialSlotKey]];
}
const before=await catalogs(prior,baseline), after=await catalogs(build,root);
assert.deepEqual(before.map(([rows])=>rows.size),[99,2]);
assert.deepEqual(after.map(([rows])=>rows.size),[100,2]);
assert(!prior.directory.rows.has(id));
for(const [index,[rows,key]] of before.entries()) for(const [id,old] of rows) {
  const [next,keyFor]=after[index], current=next.get(id);
  assert.deepEqual({...current,runtimeSha256:null},{...old,runtimeSha256:null},id);
  assert.equal(keyFor(current),key(old));
  for(const path of [old.binding.path,old.sourceMap]) assert.deepEqual(await read(path),await prior.read(path));
}
const older=['triumph.r04','despair.r08','lost.r06','lost.r09','trend.r09','desire.r08'];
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
console.log('99+2 bindings, slots, original bytes and representative cold saves passed',older);
