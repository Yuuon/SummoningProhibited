import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {subjectStatements} from '../story-migration/subject-statement-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {primaryRoutes,alternateRoutes,witnessedStatementCases} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacy,candidates]=process.argv.slice(2);
assert(root&&baseline&&legacy&&candidates,'Usage: verify-witnessed-statement.mjs BUILD BUILD_103 LEGACY_READER CANDIDATE_DATA');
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

const id='triumph.r12', route=primaryRoutes[id];
async function verify() {
  const row=directory.rows.get(id), mapping=subjectStatements[id];
  const map=await directory.sourceMap(row), origins=[pointers(map),new Map()];
  const pack=JSON.parse(await read(row.binding.path));
  const original=await readFile(join(candidates,map.source.file)), source=JSON.parse(original);
  const ledger=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url))).rows[id];
  const oldBinding={contract:'legacy-v03',readerVersion:'1',caseId:source.id,configId:source.configId,
    packVersion:source.version,packSha256:sha(original),bundleSha256:null,path:map.source.file};
  const readers=[fresh,()=>old.createFixedCaseConsumer({manifest:[oldBinding],readPack:()=>original})];
  const start=await Promise.all(readers.map((make,i)=>make().createRun([row.binding,oldBinding][i],7)));
  const rule=pack.world.publicDisclosure;
  const pointer=path=>path.slice(1).split('/').reduce((o,k)=>o[k],source);
  const bySource=new Map([...origins[0]].map(([actionId,entry])=>[entry.id,{actionId,...entry}]));
  assert.deepEqual([row.cells,row.binding.readerVersion,sha(original),digest(pack),row.binding.bundleSha256],
    [mapping.cells,'unified-33',mapping.sha256,row.binding.packSha256,digest({packSha256:digest(pack),sourceMap:map})]);
  assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length],[source.actions.length,mapping.field.beats,source.edges.length]);
  assert.deepEqual(map.target,{caseId:pack.id});
  for(const [i,a] of source.actions.entries()) assert.equal(bySource.get(a.id).path,'/actions/'+i);
  for(const [i,a] of source.edges.entries()) assert.equal(bySource.get(a.id).path,'/edges/'+i);
  const [identify,open,,,permit,contract,publish,archive,refusal0,refusal1,agree,send]=source.actions.map(a=>a.id);
  const clerk='point-site2-4', board='point-site2-3';
  const steps=[permit,contract,publish,archive], stages=['permit','contract','publish','followup'];
  const targets=[board,clerk,'subject',clerk], grants=['permit','clerk','refuse','archive'];
  const types=['disclosure-permitted','witness-contract-signed','statement-published','statement-archived'];
  assert.deepEqual([source.actions.length,source.edges.length,pack.story.nodes.length],[12,6,10]);
  assert.equal(rule.method,'witnessed-statement');
  for(const [i,name] of steps.entries()) {
    const link=bySource.get(name), data=rule[stages[i]];
    assert.equal(link.worldRule,'/world/publicDisclosure/'+stages[i]);
    assert.deepEqual([data.sourceAction,data.resultSource,data.at,data.target,data.cost,data.resultFact],
      [name,targets[i],'site2',targets[i],1,grants[i]]);
    assert.deepEqual([pointer(link.sourceAction),pointer(link.hotspot).id,pointer(link.target),pointer(link.at),
      pointer(link.result),link.resultSource,pointer(link.resultSource),pointer(link.resultBeat)],
      [name,targets[i],targets[i],'site2',grants[i],'/evidence/'+(i+2)+'/source',targets[i],['me',source.evidence[i+2].text]]);
    assert.deepEqual(pointer(link.excludes),['refusal0','refusal1']);
    const requires=[[],[],['permit','clerk'],['refuse']][i];
    assert.deepEqual(data.inputs.map(r=>r.fact),requires);
    for(const [j,input] of link.inputs.entries()) {
      assert.deepEqual([pointer(input.requires),pointer(input.grant),pointer(input.source),input.actionId],
        [requires[j],requires[j],data.inputs[j].source,data.inputs[j].actionId]);
    }
  }
  assert.equal(bySource.get(archive).witnessContract,'/actions/5');
  assert.deepEqual([pointer(bySource.get(publish).identity),pointer(bySource.get(publish).opening)],[true,open]);
  const {first,openFirst,revisit,branches,deadlines,success}=witnessedStatementCases();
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
  const lastFrom=async (pair,path)=>(await walk(path,pair)).at(-1);
  const main=await walk(route);
  for(const step of [refusal0,refusal1]) commands.set(step,main[8].map((s,i)=>
    adapters[i](s.view(),choose(s.view(),origins[i],step))));
  const record=s=>s.publicDisclosureState[rule.recordId];
  const enabled=(pair,name)=>pair[0].view().actions.some(a=>a.enabled&&a.id===bySource.get(name).actionId);
  for(const [path,elapsed,points] of [[route,11,100],[alternateRoutes[id],11,100],[first,13,96],
    [openFirst,13,96],[revisit,13,96],[success,31,60]]) {
    const log=path===route?main:await walk(path);
    const rev=name=>path.indexOf(name)+1, before=name=>log[rev(name)-1], after=name=>log[rev(name)];
    if(path===route) assert.deepEqual([permit,contract,identify,open,publish,archive,agree,send].map(rev),[5,6,7,8,9,10,11,12]);
    for(const [i,name] of steps.entries()) {
      const s=state(after(name)), {event}=s.history.at(-1), receipt=record(s)[stages[i]];
      assert.equal(record(state(before(name)))[stages[i]],null);
      assert.equal(s.consentReceipt,null);
      assert.deepEqual([event.type,event.at,event.target,event.facts,event.disclosure],
        [types[i],'site2',targets[i],[grants[i]],receipt]);
      assert.deepEqual([receipt.stage,receipt.sourceAction,receipt.revision,receipt.resultFact,receipt.resultSource],
        [stages[i],name,rev(name),grants[i],targets[i]]);
      for(const key of ['packSha256','bundleSha256','readerVersion']) assert.equal(receipt[key],row.binding[key]);
      assert.deepEqual(receipt.inputs.map(r=>r.revision),[[],[],[rev(permit),rev(contract)],[rev(publish)]][i]);
      for(const r of receipt.inputs) assert.equal(s.history[r.revision-1].id,r.actionId);
      deny(after(name),name);
    }
    if(path===first) assert.equal(state(after(permit)).verified,null);
    const ready=state(after(archive)), {publish:pub,followup:file}=record(ready);
    assert.deepEqual([pub.permitRevision,pub.contractRevision,pub.identityRevision,pub.openedRevision,
      file.contractRevision,file.publicationRevision],[permit,contract,identify,open,contract,publish].map(rev));
    for(const name of [refusal0,refusal1]) {
      assert(enabled(after(publish),name));
      assert(!enabled(after(archive),name));
      deny(after(archive),name);
    }
    deny(after(publish),agree,true);
    deny(after(publish),send);
    deny(after(archive),send);
    const accepted=state(after(agree));
    for(const r of [accepted.consentReceipt,accepted.history.at(-1).event]) {
      assert.deepEqual([r.permitRevision,r.contractRevision,r.disclosureRevision,r.disclosureBasisRevision],steps.map(rev));
    }
    assert.deepEqual(after(agree)[0].view().actions.filter(a=>a.enabled).map(a=>a.id),['return:subject']);
    assert.deepEqual(state(after(send)).history.at(-1).event,{type:'returned',target:'subject',basis:'voluntary',offer:'agree'});
    for(const s of after(send)) assert.deepEqual(score(s),[elapsed+1,elapsed,points,agree]);
  }
  for(const path of branches) {
    const denied=await last(path), late=path.includes(publish);
    assert.deepEqual([state(denied).elapsed,state(denied).history.at(-1).event.type],[late?10:7,'refused']);
    for(const pair of [denied,await lastFrom(denied,['go-2-1','go-1-2'])]) {
      const s=state(pair);
      assert.deepEqual(record(s),record(state(main[late?9:4])));
      assert.equal(s.evidence.includes('refuse'),late);
      assert.equal(s.consentReceipt,null);
      for(const name of [...steps,refusal0,refusal1,agree,send]) deny(pair,name);
    }
  }
  for(const missing of [permit,contract]) {
    const incomplete=await last(route.slice(0,8).filter(id=>id!==missing));
    deny(incomplete,publish,true);
    assert.equal(state(await lastFrom(incomplete,[missing,...route.slice(8)])).history.at(-1).event.type,'returned');
  }
  for(const pair of [main[6],main[7]]) for(const name of [publish,refusal0,refusal1]) deny(pair,name);
  deny(main[8],archive,true);
  deny(await lastFrom(main[9],['go-2-1']),archive);
  deny(await lastFrom(main[8],['go-2-1']),publish);
  for(const path of deadlines) {
    const stages=await walk(path),before=state(stages.at(-2)),failed=state(stages.at(-1));
    for(const s of stages.at(-1)) assert.deepEqual([s.view().phase,s.view().elapsed,s.view().report],['failed',32,null]);
    assert.equal(before.elapsed,31);
    assert.equal(failed.history.at(-1).event.type,'exhausted');
    for(const key of ['publicDisclosureState','consentReceipt','evidence','position']) assert.deepEqual(failed[key],before[key]);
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

  reject(main[4],permit,intact,{targetId:clerk});
  reject(main[4],contract,intact,{targetId:board});
  reject(main[8],publish,intact,{targetId:clerk});
  reject(main[9],archive,intact,{targetId:'subject'});
  reject(main[9],archive,intact,{targetId:board});
  reject(main[9],archive,intact,{recordId:'other'});
  reject(main[11],send,intact,{targetId:clerk});
  reject(main[6],publish,s=>{s.verified='subject';});
  reject(main[8],archive,s=>s.evidence.push('refuse'));
  reject(main[9],agree,s=>s.evidence.push('archive'));
  // Keep both copies consistent to exercise the event and source checks.
  const edit=(stage,change)=>s=>{
    const receipt=record(s)[stage], entry=s.history[receipt.revision-1];
    change(receipt);
    entry.event.disclosure=receipt;
  };
  const badPreparation=[
    edit('permit',r=>{r.resultSource=clerk;}),
    edit('contract',r=>{r.sourceAction=permit;}),
    edit('contract',r=>{r.target=board;}),
    edit('contract',r=>{r.packSha256='0'.repeat(64);}),
    s=>{s.history[4].event.type='researched';},
    s=>{s.history[5].event.type='signed';},
    s=>{s.history[6].event.outcome='unknown';},
    s=>{s.history[7].event.target=board;},
  ];
  const badPublication=[...badPreparation,
    edit('publish',r=>{r.target=clerk;}),
    edit('publish',r=>{r.contractRevision=5;}),
    edit('publish',r=>{r.inputs.reverse();}),
    edit('publish',r=>{r.identityRevision=8;}),
    edit('publish',r=>{r.openedRevision=7;}),
    s=>{s.history[8].event.type='material-disclosed';},
  ];
  const badArchive=[...badPublication,
    edit('followup',r=>{r.inputs[0].revision=6;}),
    edit('followup',r=>{r.publicationRevision=6;}),
    edit('followup',r=>{r.contractRevision=5;}),
    edit('followup',r=>{r.bundleSha256='f'.repeat(64);}),
    edit('followup',r=>{r.target='subject';}),
    s=>{s.history[9].args.targetId=board;},
    s=>{record(s).followup=null;},
  ];
  for(const change of badPreparation) reject(main[8],publish,change);
  for(const change of badPublication) reject(main[9],archive,change);
  for(const change of badArchive) reject(main[10],agree,change);
  for(const change of [...badArchive,
    s=>{s.consentReceipt.disclosureBasisRevision=9;},
    s=>{s.history[10].event.disclosureRevision=10;},
    s=>{s.history[10].event.contractRevision=5;},
    s=>{s.consentReceipt.permitRevision=6;},
  ]) {
    reject(main[11],send,change);
    const forged=JSON.parse(main[11][0].raw);
    change(forged.state);
    await assert.rejects(fresh().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
  }
  function fixture(pack,map,readerVersion=world.readerVersionForPack(pack)) {
    const bytes=Buffer.from(json(pack)), packSha256=sha(bytes);
    const binding={...row.binding,caseId:pack.id,configId:pack.configId,packVersion:pack.version,
      readerVersion,packSha256,bundleSha256:digest({packSha256,sourceMap:map})};
    return {binding,make:()=>world.createFixedCaseConsumer({manifest:[binding],readPack:()=>bytes,sha256:sha})};
  }
  for(const version of ['unified-1','unified-5','unified-15','unified-32']) {
    const wrong=fixture(pack,map,version);
    await assert.rejects(wrong.make().createRun(wrong.binding,7),{code:'pack-reader-mismatch'});
  }
  await assert.rejects(fresh().loadSave(main[11][1].raw),{code:'unsupported-reader'});
  await assert.rejects(readers[1]().loadSave(main[11][0].raw),{code:'unsupported-reader'});
  await assert.rejects(prior.directory.consumer().loadSave(main[11][0].raw),{code:'unsupported-reader'});

  function project(modified,spec=mapping) {
    const bytes=Buffer.from(json(modified)), sha256=sha(bytes);
    return compileCandidateComparison(bytes,id,{...ledger,candidate:{...ledger.candidate,sha256}},{...spec,sha256});
  }
  for(const change of [
    s=>{s.actions[4].requires=['id-a'];},
    s=>{s.actions[5].requires=['permit'];},
    s=>{s.actions[5].cost=2;},
    s=>{s.actions[6].requires.reverse();},
    s=>{delete s.actions[6].afterIdentity;},
    s=>{delete s.actions[6].visibleWhen.completedAction;},
    s=>{s.actions[7].requires=['clerk'];},
    s=>{s.actions[7].target=board;},
    s=>{s.actions[7].visibleWhen.excludes.pop();},
    s=>{s.actions[8].visibleWhen.excludes[0]='refuse';},
    s=>{s.actions[9].visibleWhen.excludes.pop();},
    s=>{s.actions[10].requires=['refuse'];},
    s=>{s.evidence[3].source=board;},
    s=>{s.evidence[4].kind='claim';},
    s=>{s.investigation.investigationBeats[archive][0][1]=s.evidence[4].text;},
  ]) {
    const bad=structuredClone(source);
    change(bad);
    assert.throws(()=>project(bad),/actions|agreements|world/);
  }
  for(const change of [
    r=>{delete r.contract;},r=>{r.contract.target=board;},r=>{r.permit.resultSource=clerk;},
    r=>{r.contract.inputs.push(r.publish.inputs[0]);},
    r=>{delete r.publish.requiresIdentity;delete r.publish.requiresOpened;},
    r=>{delete r.publish.requiresOpened;},r=>{r.publish.inputs.reverse();},
    r=>{r.followup.target=board;},r=>{r.followup.inputs=[r.publish.inputs[1]];},
    r=>{r.followup.excludes.pop();},
  ]) {
    const variant=structuredClone(pack);
    change(variant.world.publicDisclosure);
    const bad=fixture(variant,map);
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
  const {publicDisclosure,...plain}=mapping;
  const ordinary=compileCandidateComparison(original,id,ledger,{...plain,actions:plain.actions.map(([verb,name])=>
    [steps.includes(name)?name===publish?'ask':'read':verb,name])});
  assert.equal(digest(ordinary.pack),'3033ddb0ae99e07bcba0b3faf740392e31e64843a7c0a9f3b834ebf44a2ad69d');
  const inquiry=await replay(ordinary,route);
  assert.deepEqual(score(inquiry),[12,11,100,agree]);
  for(const name of steps) assert.equal(snapshot(inquiry).history[route.indexOf(name)].event.type,'researched');
  assert(!snapshot(inquiry).publicDisclosureState);
  for(const [i,name] of steps.entries()) {
    const pos=route.indexOf(name);
    reject(main[10],agree,s=>{s.history[pos]=snapshot(inquiry).history[pos];});
    reject(main[10],agree,s=>{record(s)[stages[i]]=null;});
  }
  // A weaker public procedure can publish without identity only if both
  // source gates are stripped. Keep this deliberately invalid projection in memory.
  const weakMapping={...mapping,publicDisclosure:'materials',
    actions:mapping.actions.map(([verb,name])=>[[permit,contract].includes(name)?'read':verb,name])};
  assert.throws(()=>compileCandidateComparison(original,id,ledger,weakMapping),/actions\/6/);
  const withoutOpening=structuredClone(source);
  delete withoutOpening.actions[6].afterIdentity;
  delete withoutOpening.actions[6].visibleWhen.completedAction;
  const weak=project(withoutOpening,weakMapping);
  assert.equal(world.readerVersionForPack(weak.pack),'unified-5');
  const unverified=await replay(weak,['go-0-2',...steps]);
  assert.equal(snapshot(unverified).verified,null);
  assert.equal(record(snapshot(unverified)).followup.revision,5);
  const skipped=await replay(weak,['go-0-2',...steps,'go-2-0',...route.slice(0,4),identify,open,agree,send]);
  assert.deepEqual(score(skipped),[14,13,96,agree]);
  const sameScore=await replay(weak,route);
  assert.deepEqual(score(sameScore),[12,11,100,agree]);
  assert.deepEqual([snapshot(sameScore).consentReceipt.disclosureRevision,
    snapshot(sameScore).consentReceipt.disclosureBasisRevision],[9,10]);
  reject(main[10],agree,s=>{s.publicDisclosureState=snapshot(sameScore).publicDisclosureState;});
  for(const control of [skipped,unverified,sameScore,inquiry]) {
    await assert.rejects(fresh().loadSave(control.raw),{code:'pack-not-registered'});
    const forged=JSON.parse(control.raw);
    forged.binding=row.binding;
    await assert.rejects(fresh().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
  }
  console.log(id,row.binding.packSha256,row.binding.bundleSha256,'6 routes, 4 refusals, 7 cutoffs and both controls passed');
}
await verify();

async function catalogs(build,root) {
  const {openPartialDirectory}=await from(root,'tools/unified/directory.mjs');
  const {slotKey,partialSlotKey}=await from(root,'tools/unified/slots.mjs');
  return [[build.directory.rows,slotKey],[(await openPartialDirectory(build.read)).cases,partialSlotKey]];
}
const before=await catalogs(prior,baseline), after=await catalogs(build,root);
assert.deepEqual(before.map(([rows])=>rows.size),[103,2]);
assert.deepEqual(after.map(([rows])=>rows.size),[104,2]);
assert(!prior.directory.rows.has(id));
for(const [index,[rows,key]] of before.entries()) for(const [id,old] of rows) {
  const [next,keyFor]=after[index], current=next.get(id);
  assert.deepEqual({...current,runtimeSha256:null},{...old,runtimeSha256:null},id);
  assert.equal(keyFor(current),key(old));
  for(const path of [old.binding.path,old.sourceMap]) assert.deepEqual(await read(path),await prior.read(path));
}
const older=['lost.r08','cult.r04','outsider.r12','cult.r12','triumph.r11','fall.r12','uprising.r12','uprising.r11','outsider.r11'];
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
console.log('103+2 bindings, slots, original bytes and representative cold saves passed',older);
