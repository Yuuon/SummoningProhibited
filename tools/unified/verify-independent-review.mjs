import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {independentReviews} from '../story-migration/independent-review-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {primaryRoutes,alternateRoutes,independentReviewPaths} from './routes.mjs';
import {choose,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacy,candidates]=process.argv.slice(2);
assert(root&&baseline&&legacy&&candidates,'Usage: verify-independent-review.mjs BUILD PARENT_WITH_FIXTURE LEGACY_READER CANDIDATE_DATA');
const from=(dir,file)=>import(pathToFileURL(resolve(dir,file)));
const build=await loadBuild(resolve(root)), prior=await loadBuild(resolve(baseline));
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

const id='fall.r04', route=primaryRoutes[id];
async function verify() {
  const row=directory.rows.get(id), mapping=independentReviews[id];
  const map=await directory.sourceMap(row), origins=[pointers(map),new Map()];
  const pack=JSON.parse(await read(row.binding.path));
  const original=await readFile(join(candidates,map.source.file)), source=JSON.parse(original);
  const ledger=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url))).rows[id];
  const oldBinding={contract:'legacy-v03',readerVersion:'1',caseId:source.id,configId:source.configId,
    packVersion:source.version,packSha256:sha(original),bundleSha256:null,path:map.source.file};
  const readers=[fresh,()=>old.createFixedCaseConsumer({manifest:[oldBinding],readPack:()=>original})];
  const start=await Promise.all(readers.map((make,i)=>make().createRun([row.binding,oldBinding][i],7)));
  const rule=pack.world.witnessProtection;
  const pointer=path=>path.slice(1).split('/').reduce((o,k)=>o[k],source);
  const bySource=new Map([...origins[0]].map(([actionId,entry])=>[entry.id,{actionId,...entry}]));
  assert.deepEqual([row.cells,row.binding.readerVersion,sha(original),digest(pack),row.binding.bundleSha256],
    [mapping.cells,'unified-35',mapping.sha256,row.binding.packSha256,digest({packSha256:digest(pack),sourceMap:map})]);
  assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length],[source.actions.length,mapping.field.beats,source.edges.length]);
  assert.deepEqual(map.target,{caseId:pack.id});
  for(const [i,a] of source.actions.entries()) assert.equal(bySource.get(a.id).path,'/actions/'+i);
  for(const [i,a] of source.edges.entries()) assert.equal(bySource.get(a.id).path,'/edges/'+i);
  const [identify,open,a,,safe,voice,scene,judge,refuse,agree,send]=source.actions.map(action=>action.id);
  const p=bySource.get(judge);
  assert.deepEqual([p.path,p.materials,p.identity,p.opening,p.result,p.evidence,p.beat],[
    '/actions/7',['/actions/7/requires/0','/actions/7/requires/1'],'/actions/7/afterIdentity',
    '/actions/7/visibleWhen/completedAction','/actions/7/grant','/evidence/5','/investigation/investigationBeats/do-judge/0']);
  assert.deepEqual([p.materials.map(pointer),pointer(p.identity),pointer(p.opening),pointer(p.result),pointer(p.evidence).source,
    pointer(p.beat)[1]],[['scene','voice'],true,open,'judge','subject',source.evidence[5].text]);
  assert.deepEqual([rule.review.sourceAction,rule.review.actionId,pointer(bySource.get(agree).review)],
    [judge,p.actionId,'judge']);
  const {dialogue,revisit,delayed,early,late,deadlines,success}=independentReviewPaths();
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
  for(const [path,stages,elapsed,points] of [
    [route,main,11,100],[alternateRoutes[id],await walk(alternateRoutes[id]),13,96],
    [revisit,await walk(revisit),13,96],[delayed,await walk(delayed),13,96],[success,await walk(success),31,60],
  ]) {
    const rev=name=>path.indexOf(name)+1, after=name=>stages[rev(name)];
    const reviewed=state(after(judge)), accepted=state(after(agree)), archive=state(after(send));
    assert.equal(state(stages[rev(judge)-1]).independentReviewReceipt,null);
    const receipt=reviewed.independentReviewReceipt;
    const proof=reviewed.history.at(-1);
    assert.deepEqual([proof.event.type,proof.args.materialIds,proof.event.independentReview,reviewed.consentReceipt],
      ['compared',['scene','voice'],receipt,null]);
    assert.deepEqual(receipt,{type:'independent-review-completed',subject:'subject',at:'site2',sourceAction:judge,resultFact:'judge',
      packSha256:row.binding.packSha256,bundleSha256:row.binding.bundleSha256,
      protectionRevision:rev(safe),accountRevision:rev(voice),inspectionRevision:rev(scene),identityRevision:rev(identify),
      openedRevision:rev(open),reviewRevision:rev(judge)});
    assert.deepEqual([reviewed.witnessProtection.account.protectionRevision,reviewed.witnessProtection.account.accountRevision],
      [rev(safe),rev(voice)]);
    assert.deepEqual([accepted.history.at(-1).event.type,accepted.history.at(-1).event.reviewRevision,
      accepted.consentReceipt.reviewRevision,accepted.consentReceipt.revision,accepted.consentReceipt.recipientId],
      ['agreed',rev(judge),rev(judge),rev(agree),'subject']);
    assert.deepEqual([archive.report.outcome,archive.history.at(-1).event.type,archive.elapsed,accepted.elapsed],
      [source.fieldNegotiation.agreements[agree].outcome,'returned',elapsed,elapsed]);
    for(const s of after(send)) assert.deepEqual(score(s),[elapsed+1,elapsed,points,agree]);
    deny(after(judge),send);
    deny(after(judge),judge);
    assert.equal(after(judge)[0].view().resultOnly,true);
  }

  for(const path of [early,late]) {
    const denied=await last(path);
    const returned=await lastFrom(denied,['go-2-0']);
    for(const step of [safe,voice]) deny(returned,step);
    const again=await lastFrom(returned,['go-0-2']);
    for(const step of [scene,refuse,judge,agree,send]) deny(again,step);
    assert.equal(state(denied).elapsed,path===early?7:8);
    assert.deepEqual(state(again).evidence,state(denied).evidence);
    assert.equal(state(again).evidence.includes('scene'),path===late);
    assert.equal(state(again).independentReviewReceipt,null);
  }
  const beforeDialogue=await walk(dialogue);
  deny(beforeDialogue[4],refuse);
  deny(beforeDialogue[5],refuse);
  deny(start,voice,true);
  deny(main[7],judge);
  deny(main[8],judge);
  deny(main[9],agree);
  deny(main[9],refuse);
  const noAccount=await last(route.slice(0,9).filter(name=>name!==voice));
  deny(noAccount,judge,true);
  deny(noAccount,refuse);
  deny(await last(route.slice(0,9).filter(name=>name!==scene)),judge,true);
  for(const path of deadlines) {
    const stages=await walk(path), before=state(stages[31]), failed=state(stages[32]);
    assert.deepEqual([before.elapsed,failed.elapsed,failed.phase,failed.history.at(-1).event.type],[31,32,'failed','exhausted']);
    for(const key of ['witnessProtection','independentReviewReceipt','evidence','consentReceipt'])
      assert.deepEqual(failed[key],before[key],path.at(-1)+' '+key);
    for(const s of stages.at(-1)) assert.equal(s.view().report,null);
  }
  console.log('Matched legacy-v03/1: four orders, two refusals, six cutoffs and 30+1 success',sha(main[12][0].raw));

  function fixture(pack,map,readerVersion=world.readerVersionForPack(pack)) {
    const bytes=Buffer.from(json(pack)), packSha256=sha(bytes);
    const binding={...row.binding,caseId:pack.id,configId:pack.configId,packVersion:pack.version,
      readerVersion,packSha256,bundleSha256:digest({packSha256,sourceMap:map})};
    return {binding,make:()=>world.createFixedCaseConsumer({manifest:[binding],readPack:()=>bytes,sha256:sha})};
  }
  const wrong=fixture(pack,map,'unified-34');
  await assert.rejects(wrong.make().createRun(wrong.binding,7),{code:'pack-reader-mismatch'});
  await assert.rejects(fresh().loadSave(main[11][1].raw),{code:'unsupported-reader'});
  await assert.rejects(readers[1]().loadSave(main[11][0].raw),{code:'unsupported-reader'});
  await assert.rejects(prior.directory.consumer().loadSave(main[11][0].raw),{code:'unsupported-reader'});

  function project(modified,spec=mapping) {
    const bytes=Buffer.from(json(modified)), sha256=sha(bytes);
    return compileCandidateComparison(bytes,id,{...ledger,candidate:{...ledger.candidate,sha256}},{...spec,sha256});
  }
  for(const change of [
    s=>{s.actions[5].requires=[];},s=>{s.actions[6].requires=['voice'];},
    s=>{s.actions[7].requires.reverse();},s=>{s.actions[7].cost=2;},
    s=>{delete s.actions[7].afterIdentity;},s=>{delete s.actions[7].visibleWhen.completedAction;},
    s=>{s.actions[7].visibleWhen.excludes=[];},s=>{s.actions[8].visibleWhen.excludes.pop();},
    s=>{s.actions[9].requires=['scene'];},s=>{s.evidence[5].source=rule.inspection.target;},
    s=>{s.evidence[5].kind='claim';},s=>{s.investigation.investigationBeats[judge][0][1]='';},
  ]) {
    const bad=structuredClone(source);
    change(bad);
    assert.throws(()=>project(bad),/actions|agreements|world|evidence|investigation/);
  }
  for(const change of [
    m=>{delete m.witnessProtection.review;},m=>{m.witnessProtection.review.action=voice;},
    m=>{m.materialInputs[judge].reverse();},m=>{m.witnessProtection.review.outcome='other';},
  ]) {
    const bad=structuredClone(mapping);
    change(bad);
    assert.throws(()=>compileCandidateComparison(original,id,ledger,bad),/actions|world/);
  }
  for(const change of [
    r=>{r.review.at=r.protection.at;},r=>{r.review.subject=r.inspection.target;},
    r=>{r.review.sourceAction=r.inspection.sourceAction;},r=>{r.review.outcome='other';},
    r=>{r.independentAccount.target=r.protection.target;},
  ]) {
    const changed=structuredClone(pack);
    change(changed.world.witnessProtection);
    assert.throws(()=>createSystemExploration(changed,{fixedBinding:row.binding}),TypeError);
  }

  const runtime=createSystemExploration(pack,{fixedBinding:row.binding});
  function reject(pair,step,mutate,args) {
    const s=state(pair), req=commands.get(step)[0];
    mutate(s);
    const result=runtime.v03Dispatch(s,{...req,revision:s.revision,args:{...req.args,...args}});
    assert(!result.ok&&result.state===s,step+' '+mutate);
  }
  async function forged(index,step,mutate) {
    reject(main[index],step,mutate);
    const raw=JSON.parse(main[index][0].raw);
    mutate(raw.state);
    await assert.rejects(fresh().loadSave(JSON.stringify(raw)),{code:'invalid-save-state'});
  }
  for(const materialIds of [['voice','scene'],['safe','voice'],['scene','scene'],['voice'],[]])
    reject(main[9],judge,()=>{},{materialIds});
  for(const [index,step] of [[9,judge],[10,agree],[11,send]])
    reject(main[index],step,()=>{},{targetId:rule.inspection.target});

  // Both independently sourced inputs must survive revalidation at each gate.
  for(const change of [
    s=>{s.history[1].event.type='researched';},s=>{delete s.history[2].event.account;},
    s=>{s.history[2].event.account.protectionRevision=s.witnessProtection.account.protectionRevision=3;},
    s=>{s.history[2].event.target=rule.protection.target;},
    s=>{s.history[6].event.at=rule.protection.at;},s=>{s.history[6].event.target=rule.independentAccount.target;},
    s=>{s.history[8].event.target=rule.inspection.target;},
  ]) for(const [index,step] of [[9,judge],[10,agree],[11,send]]) await forged(index,step,change);

  // Alter event and receipt together to check against the underlying history.
  for(const [index,step] of [[10,agree],[11,send]]) {
    for(const change of [
      s=>{s.independentReviewReceipt=null;},s=>{delete s.history[9].event.independentReview;},
      s=>{s.history[9].args.materialIds.reverse();},s=>{s.history[9].event.type='researched';},
      s=>{s.history[9].event.facts=['scene'];},
    ]) await forged(index,step,change);
    for(const [field,value] of Object.entries({reviewRevision:9,protectionRevision:3,accountRevision:2,inspectionRevision:3,
      identityRevision:9,openedRevision:8,sourceAction:scene,at:rule.protection.at,subject:rule.inspection.target,
      packSha256:oldBinding.packSha256,bundleSha256:oldBinding.packSha256}))
      await forged(index,step,s=>{s.independentReviewReceipt[field]=s.history[9].event.independentReview[field]=value;});
  }
  await forged(11,send,s=>{s.consentReceipt.reviewRevision=s.history[10].event.reviewRevision=9;});
  reject(main[9],agree,s=>s.evidence.push('judge'));
  await forged(10,send,s=>{s.consentReceipt=state(main[11]).consentReceipt;});

  const {openPartialDirectory}=await from(baseline,'tools/unified/directory.mjs');
  const partial=await openPartialDirectory(prior.read), prefix=partial.cases.get('fall-r04-protection-witness');
  const prefixMap=pointers(await partial.sourceMap(prefix));
  let technical=await partial.consumer().createRun(prefix.binding,7);
  for(const step of [a,safe,voice]) {
    const view=technical.view(), pick=choose(view,prefixMap,step);
    technical=await cold(partial.consumer,technical.submit(prior.buildV03Command(view,pick)).session);
  }
  assert.equal(prefix.binding.readerVersion,'unified-34');
  await forged(9,judge,s=>{
    s.witnessProtection=snapshot(technical).witnessProtection;
    s.history[1].event.protection=s.witnessProtection.protection;
  });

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
  // This unregistered projection scores identically with only a comparison.
  const weak=compileCandidateComparison(original,id,ledger,{
    cells:mapping.cells,sha256:mapping.sha256,field:mapping.field,materialInputs:mapping.materialInputs,
    actions:mapping.actions.map(([verb,name])=>[name===safe?'read':verb,name]),
  });
  assert.equal(digest(weak.pack),'59dacc2ed7dd65a3a3eaf36460c6e20a9c197335f0f00d9c4c06bdc0e180fb88');
  const inquiry=await replay(weak,route);
  assert.deepEqual(score(inquiry),[12,11,100,agree]);
  const ordinary=snapshot(inquiry).history[9];
  assert.equal(ordinary.event.type,'compared');
  assert(!ordinary.event.independentReview&&!snapshot(inquiry).independentReviewReceipt);
  for(const [index,step] of [[10,agree],[11,send]])
    await forged(index,step,s=>{s.history[9]=ordinary;});
  for(const control of [technical,inquiry]) {
    await assert.rejects(fresh().loadSave(control.raw),{code:'pack-not-registered'});
    const swapped=JSON.parse(control.raw);
    swapped.binding=row.binding;
    await assert.rejects(fresh().loadSave(JSON.stringify(swapped)),{code:control===technical?'save-identity-mismatch':'invalid-save-state'});
  }
  console.log(id,row.binding.packSha256,row.binding.bundleSha256,'review chain and same-score control passed');
}
await verify();
