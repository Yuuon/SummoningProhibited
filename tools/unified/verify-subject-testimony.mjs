import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {subjectTestimonies} from '../story-migration/subject-testimony-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {primaryRoutes,alternateRoutes,testimonyPaths} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacy,candidates]=process.argv.slice(2);
assert(root&&baseline&&legacy&&candidates,'Usage: verify-subject-testimony.mjs BUILD BUILD_101 LEGACY_READER CANDIDATE_DATA');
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

const id='fall.r08', route=primaryRoutes[id];
async function verify() {
  const row=directory.rows.get(id), mapping=subjectTestimonies[id];
  const map=await directory.sourceMap(row), origins=[pointers(map),new Map()];
  const pack=JSON.parse(await read(row.binding.path));
  const original=await readFile(join(candidates,map.source.file)), source=JSON.parse(original);
  const ledger=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url))).rows[id];
  const oldBinding={contract:'legacy-v03',readerVersion:'1',caseId:source.id,configId:source.configId,
    packVersion:source.version,packSha256:sha(original),bundleSha256:null,path:map.source.file};
  const readers=[fresh,()=>old.createFixedCaseConsumer({manifest:[oldBinding],readPack:()=>original})];
  const start=await Promise.all(readers.map((make,i)=>make().createRun([row.binding,oldBinding][i],7)));
  const rule=pack.world.subjectTestimony;
  const pointer=path=>path.slice(1).split('/').reduce((o,k)=>o[k],source);
  const bySource=new Map([...origins[0]].map(([actionId,entry])=>[entry.id,{actionId,...entry}]));
  assert.deepEqual([row.cells,row.binding.readerVersion,sha(original),digest(pack),row.binding.bundleSha256],
    [mapping.cells,'unified-31',mapping.sha256,row.binding.packSha256,digest({packSha256:digest(pack),sourceMap:map})]);
  assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length],[source.actions.length,mapping.field.beats,source.edges.length]);
  assert.deepEqual(map.target,{caseId:pack.id});
  for(const [i,a] of source.actions.entries()) assert.equal(bySource.get(a.id).path,'/actions/'+i);
  for(const [i,a] of source.edges.entries()) assert.equal(bySource.get(a.id).path,'/edges/'+i);
  const [identify,open,idA,idB,power,chain,secret,compare,court,refuse,agree,send]=source.actions.map(a=>a.id);
  const refs=map.subjectTestimony, comparison=bySource.get(compare), testimony=bySource.get(court);
  assert.deepEqual([source.actions.length,source.edges.length,pack.story.nodes.length],[12,6,10]);
  assert.deepEqual([refs.identity,refs.opening,...refs.inputs,refs.comparison,refs.testimony,
    refs.refusal,refs.agreement,refs.send].map(path=>pointer(path).id),
    [identify,open,power,chain,secret,compare,court,refuse,agree,send]);
  assert.deepEqual(comparison.materials,[0,1,2].map(i=>'/actions/7/requires/'+i));
  const materials=comparison.materials.map(pointer);
  assert.deepEqual(materials,['power','chain','secret']);
  for(const [i,record] of rule.inputs.entries()) {
    const input=bySource.get(pointer(refs.inputs[i]).id);
    assert.deepEqual([input.source,input.beat],['/evidence/'+(i+2)+'/source','/investigation/investigationBeats/do-'+materials[i]+'/0']);
    assert.deepEqual(record,{actionId:input.actionId,at:pointer(input.at),source:pointer(input.source),fact:materials[i]});
  }
  assert.deepEqual([testimony.source,testimony.beat,refs.agreementRequires],
    ['/evidence/6/source','/investigation/investigationBeats/do-court/0','/actions/10/requires/0']);
  assert.deepEqual(pointer(testimony.beat),['me',source.evidence[6].text]);
  assert.deepEqual([rule.subject,rule.at,rule.sourceAction,rule.requires,rule.resultFact],
    [pointer(testimony.target),pointer(testimony.at),court,['private'],pointer(refs.agreementRequires)]);
  const {early,late,revisit,deadlines,success}=testimonyPaths();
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
  for(const [path,elapsed,points] of [[route,12,98],[alternateRoutes[id],14,94],[revisit,14,94],[success,31,60]]) {
    const stages=path===route?main:await walk(path);
    const rev=step=>path.indexOf(step)+1, a=rev(compare),b=rev(court),c=rev(agree);
    if(path===route) assert.deepEqual([a,b,c,rev(send)],[10,11,12,13]);
    const checked=state(stages[a]), proof=checked.history.at(-1).event.testimonyBasis;
    assert.deepEqual([proof.subject,proof.at,proof.revision,proof.sourceAction,proof.identityRevision,
      proof.openedRevision,proof.resultFact],['subject','site2',a,compare,rev(identify),rev(open),'private']);
    assert.deepEqual(proof.inputs,rule.inputs.map((input,i)=>({...input,revision:rev([power,chain,secret][i])})));
    for(const input of proof.inputs) {
      const step=checked.history[input.revision-1];
      assert.deepEqual([step.id,step.event.type,step.event.at,step.event.target,step.event.facts],
        [input.actionId,'researched',input.at,input.source,[input.fact]]);
    }
    assert.equal(checked.testimonyReceipt,null);
    deny(stages[a],agree,true);
    deny(stages[a],send);
    const testified=state(stages[b]),receipt=testified.testimonyReceipt;
    assert.deepEqual(receipt,{subject:'subject',at:'site2',comparison:'private',comparisonAction:compare,
      comparisonRevision:a,identityRevision:rev(identify),openedRevision:rev(open),inputs:proof.inputs,
      sourceAction:court,testimonyRevision:b,resultFact:'court',
      packSha256:row.binding.packSha256,bundleSha256:row.binding.bundleSha256});
    assert.deepEqual(testified.history.at(-1).event,{type:'subject-testified',target:'subject',at:'site2',
      variant:'court',receipt,facts:['court']});
    assert.deepEqual(testified.evidence,[...checked.evidence,'court']);
    assert.equal(testified.consentReceipt,null);
    assert(!testified.publicDisclosureState);
    deny(stages[b],send);
    deny(stages[b],court);
    assert(!stages[b][0].view().actions.some(x=>x.id===bySource.get(refuse).actionId));
    const accepted=state(stages[c]), consent=accepted.consentReceipt;
    assert.deepEqual([consent.recipientId,consent.offerId,consent.elapsed,consent.revision],['subject',agree,c,c]);
    for(const record of [consent,accepted.history.at(-1).event])
      assert.deepEqual([record.comparisonRevision,record.testimonyRevision],[a,b]);
    assert.deepEqual(stages[c][0].view().actions.filter(x=>x.enabled).map(x=>x.id),['return:subject']);
    assert.equal(state(stages.at(-1)).history.at(-1).event.type,'returned');
    for(const s of stages.at(-1)) assert.deepEqual(score(s),[elapsed+1,elapsed,points,agree]);
  }

  for(const path of [early,late]) {
    const denied=await last(path);
    assert.equal(state(denied).elapsed,path===early?7:11);
    assert.equal(state(denied).evidence.includes('private'),path===late);
    for(const pair of [denied,(await walk(['go-2-1','go-1-2'],denied)).at(-1)]) {
      assert.equal(state(pair).history[path.length-1].event.type,'refused');
      assert.equal(state(pair).testimonyReceipt,null);
      for(const step of [compare,court,agree,send]) deny(pair,step);
    }
  }
  for(const step of [compare,court,refuse]) deny(main[8],step);
  for(const missing of [power,chain,secret]) {
    const partial=await last(route.slice(0,9).filter(id=>id!==missing));
    deny(partial,compare,true);
    const supply=missing===secret?['go-2-1',secret,'go-1-2']:[missing];
    const resumed=(await walk([...supply,...route.slice(9)],partial)).at(-1);
    assert.equal(state(resumed).history.at(-1).event.type,'returned');
  }
  for(const step of [court,refuse,agree]) deny(await last(revisit.slice(0,11)),step);
  deny(main[9],court,true);
  deny(main[11],refuse);
  for(const path of deadlines) {
    const stages=await walk(path), before=state(stages.at(-2)),failed=state(stages.at(-1));
    for(const s of stages.at(-1)) assert.deepEqual([s.view().phase,s.view().elapsed,s.view().report],['failed',32,null]);
    assert.equal(before.elapsed,31);
    assert.equal(failed.history.at(-1).event.type,'exhausted');
    for(const key of ['testimonyReceipt','consentReceipt','evidence','position']) assert.deepEqual(failed[key],before[key]);
    assert.equal(failed.evidence.includes('private'),path.at(-1)!==compare);
    assert.equal(failed.evidence.includes('court'),path.at(-1)===agree);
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
  for(const materialIds of [['power'],['power','power','secret'],['power','chain','id-b'],[...materials].reverse()])
    reject(main[9],compare,intact,{materialIds});
  reject(main[10],court,intact,{targetId:'point-site2-3'});
  reject(main[10],court,intact,{comparisonRevision:9});
  reject(main[12],send,intact,{targetId:'point-site2-3'});
  reject(main[9],court,s=>s.evidence.push('private'),{comparisonRevision:0});
  reject(main[10],agree,s=>s.evidence.push('court'));
  const wrongReview=[
    s=>{s.history[3].event.at='site2';},
    s=>{s.history[5].event.target='point-site2-4';},
    s=>{s.history[6].event.facts=['power'];},
    s=>{s.history[7].event.target='point-site2-3';},
    s=>{s.history[8].event.type='researched';},
    s=>{s.history[9].args.materialIds.reverse();},
    s=>{s.history[9].event.type='researched';},
    s=>{s.history[9].event.target='point-site2-3';},
    s=>{s.history[9].event.at='site1';},
    s=>{s.history[9].event.testimonyBasis.inputs[2].revision=6;},
    s=>{delete s.history[9].event.testimonyBasis;},
  ];
  for(const edit of wrongReview) reject(main[10],court,edit);
  const wrongChain=[...wrongReview,
    s=>{s.testimonyReceipt=null;},
    s=>{s.testimonyReceipt.comparisonRevision=9;},
    s=>{s.testimonyReceipt.testimonyRevision=10;},
    s=>{s.testimonyReceipt.subject='point-site2-3';},
    s=>{s.testimonyReceipt.inputs[0].revision=7;s.history[10].event.receipt=s.testimonyReceipt;},
    s=>{s.testimonyReceipt.packSha256='0'.repeat(64);s.history[10].event.receipt=s.testimonyReceipt;},
    s=>{s.history[10].event.type='researched';},
    s=>{s.history[10].args.comparisonRevision=9;},
    s=>{delete s.history[10].event.receipt;},
  ];
  for(const edit of wrongChain) reject(main[11],agree,edit);
  for(const edit of [...wrongChain,
    s=>{s.consentReceipt.testimonyRevision=10;},
    s=>{s.consentReceipt.comparisonRevision=11;},
    s=>{delete s.history[11].event.testimonyRevision;},
  ]) {
    reject(main[12],send,edit);
    const forged=JSON.parse(main[12][0].raw);
    edit(forged.state);
    await assert.rejects(fresh().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
  }
  for(const [i,s] of main[12].entries()) for(const edit of [
    x=>x.history.splice(9,1),x=>x.history.push(x.history[10]),x=>x.evidence.push('court')]) {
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
  for(const version of ['unified-1','unified-30']) {
    const wrong=fixture(pack,map,version);
    await assert.rejects(wrong.make().createRun(wrong.binding,7),{code:'pack-reader-mismatch'});
  }
  await assert.rejects(fresh().loadSave(main[11][1].raw),{code:'unsupported-reader'});
  await assert.rejects(readers[1]().loadSave(main[11][0].raw),{code:'unsupported-reader'});
  await assert.rejects(prior.directory.consumer().loadSave(main[11][0].raw),{code:'unsupported-reader'});
  const other=fixture(pack,{...map,source:{...map.source,file:'other.json'}});
  assert.equal(other.binding.packSha256,row.binding.packSha256);
  assert.notEqual(other.binding.bundleSha256,row.binding.bundleSha256);
  for(const n of [11,12,13]) {
    const altered=JSON.parse(main[n][0].raw);
    altered.binding.bundleSha256=other.binding.bundleSha256;
    await assert.rejects(fresh().loadSave(JSON.stringify(altered)),{code:'pack-not-registered'});
    await assert.rejects(other.make().loadSave(JSON.stringify(altered)),{code:'invalid-save-state'});
  }
  const followup={comparison:compare,action:court,offer:agree};
  for(const edit of [m=>{m.actions[8][0]='ask';},m=>{m.followup=followup;},
    m=>{m.subjectTestimony.action=compare;},m=>{m.subjectTestimony.agreement=send;},
    m=>{m.materialInputs[compare].reverse();},m=>{m.materialInputs[compare]=['secret'];}]) {
    const bad=structuredClone(mapping);
    edit(bad);
    assert.throws(()=>compileCandidateComparison(original,id,ledger,bad));
  }
  for(const edit of [s=>{s.actions[8].requires=['power'];},s=>{s.actions[8].cost=2;},
    s=>{s.actions[8].visibleWhen.excludes=[];},s=>{s.actions[8].target='point-site2-3';},
    s=>{s.actions[8].at='site1';},s=>{s.actions[10].requires=['private'];},
    s=>{delete s.actions[8].visibleWhen.completedAction;},s=>{s.evidence[6].source='point-site2-3';},
    s=>{s.actions[9].visibleWhen.excludes=['private','refusal0'];},
    s=>{s.actions[7].requires.reverse();},s=>{s.investigation.investigationBeats[court][0][1]=s.evidence[5].text;}]) {
    const bad=structuredClone(source);
    edit(bad);
    const bytes=Buffer.from(json(bad)),sha256=sha(bytes);
    assert.throws(()=>compileCandidateComparison(bytes,id,{...ledger,candidate:{...ledger.candidate,sha256}},
      {...mapping,sha256}),/actions|agreements|world/);
  }
  for(const edit of [r=>{r.requires=['secret'];},r=>{r.excludes=[];},r=>{r.inputs[0]=r.inputs[1];},
    r=>{r.inputs[2].at='site2';},r=>{r.subject='point-site2-3';},r=>{r.judgment=true;}]) {
    const bad=structuredClone(pack);
    edit(bad.world.subjectTestimony);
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
  // The pinned weak case compares the same three inputs and scores 98.
  // Its ordinary inquiry cannot replace the independent appearance.
  const weak=structuredClone(mapping);
  delete weak.subjectTestimony;
  weak.actions[8][0]='ask';
  weak.followup=followup;
  const control=compileCandidateComparison(original,id,ledger,weak);
  assert.equal(digest(control.pack),'7f8c58509ddf2c9576709ef00cb87bea3355ee0b72e754cbfbd59b354ca8784f');
  assert.equal(world.readerVersionForPack(control.pack),'unified-1');
  const weakArchive=await replay(control,route), fake=snapshot(weakArchive);
  assert.deepEqual(score(weakArchive),score(main.at(-1)[0]));
  assert.deepEqual([fake.history[9].event.type,fake.history[10].event.type,fake.history[10].event.facts],
    ['compared','researched',['court']]);
  assert(!fake.testimonyReceipt);
  reject(main[11],agree,s=>{s.history[10]=fake.history[10];});
  const altered=JSON.parse(weakArchive.raw);
  altered.binding=row.binding;
  await assert.rejects(fresh().loadSave(JSON.stringify(altered)),{code:'invalid-save-state'});
  console.log(id,row.binding.packSha256,row.binding.bundleSha256,'4 routes, 2 refusals, 4 cutoffs, weak followup and corruptions passed');
}
await verify();

async function catalogs(build,root) {
  const {openPartialDirectory}=await from(root,'tools/unified/directory.mjs');
  const {slotKey,partialSlotKey}=await from(root,'tools/unified/slots.mjs');
  return [[build.directory.rows,slotKey],[(await openPartialDirectory(build.read)).cases,partialSlotKey]];
}
const before=await catalogs(prior,baseline), after=await catalogs(build,root);
assert.deepEqual(before.map(([rows])=>rows.size),[101,2]);
assert.deepEqual(after.map(([rows])=>rows.size),[102,2]);
assert(!prior.directory.rows.has(id));
for(const [index,[rows,key]] of before.entries()) for(const [id,old] of rows) {
  const [next,keyFor]=after[index], current=next.get(id);
  assert.deepEqual({...current,runtimeSha256:null},{...old,runtimeSha256:null},id);
  assert.equal(keyFor(current),key(old));
  for(const path of [old.binding.path,old.sourceMap]) assert.deepEqual(await read(path),await prior.read(path));
}
const older=['outsider.r04','trend.r08','lost.r09','fall.r06','fall.r10','desire.r08'];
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
console.log('101+2 bindings, slots, original bytes and representative cold saves passed',older);
