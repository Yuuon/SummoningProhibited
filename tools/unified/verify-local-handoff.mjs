import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {localHandoffMappings} from '../story-migration/local-handoff-comparison.mjs';
import {json} from '../story-migration/producer.mjs';
import {alternateRoutes,primaryRoutes} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,priorRoot,legacyRoot,data] = process.argv.slice(2);
assert(root&&priorRoot&&legacyRoot&&data,
  'Usage: node tools/unified/verify-local-handoff.mjs BUILD_45 BUILD_43 LEGACY_READER_ROOT CANDIDATE_DATA');
const from=(directory,path)=>import(pathToFileURL(resolve(directory,path)));
const [build,prior]=await Promise.all([loadBuild(resolve(root)),loadBuild(resolve(priorRoot))]);
const {directory,buildV03Command:command,read}=build;
const {createFixedCaseConsumer:legacyConsumer}=await from(legacyRoot,'tools/fixed-case/consumer.mjs');
const {createFixedCaseConsumer:worldConsumer}=await from(root,'tools/unified/consumer-core.mjs');
const {buildV03Command:legacyCommand}=await from(legacyRoot,'dist/v03-adapter.mjs');
const ledger=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url)));
const plans={
  'lost.r07':{ready:'do-escort',at:'site1',hotspot:'point-site1-3',role:'companion',material:'record',
    counts:[11,2,9],stages:[7,9,10,11],earlyReady:4,score:102},
  'cult.r10':{ready:'do-ready',at:'site2',hotspot:'point-site2-5',role:'reception-contact',material:'main',
    counts:[12,6,10],stages:[9,11,12,13],earlyReady:7,score:98},
};

const last=session=>snapshot(session).history.at(-1).event;
const score=({report})=>report?.score??report?.breakdown?.total;
const point=({revision,elapsed,position,phase})=>[revision,elapsed,position,phase];
const evidence=session=>session.view().evidence.map(({id,kind})=>[id,kind]);
const readPointer=(object,path)=>path.slice(1).split('/').reduce((value,key)=>value?.[key],object);
const history=session=>snapshot(session).localHandoffState;

function step(session,builder,id) {
  const view=session.view(), action=choose(view,new Map(),id);
  const result=session.submit(builder(view,action));
  assert(result.ok,id+' '+JSON.stringify(result.reason));
  return result.session;
}
function deny(session,builder,id,{template=session,args,code}={}) {
  const before=session.raw;
  const action=template.view().actions.find(action=>action.id===id)??{id};
  const result=session.submit(builder(session.view(),action,args));
  assert.equal(result.ok,false,id);
  assert.equal(result.session,undefined,id);
  assert.equal(session.raw,before,id);
  if(code) assert.equal(result.reason.code,code,id);
}
async function cold(consumer,session) {
  const restored=await consumer().loadSave(session.raw);
  assert.equal(restored.raw,session.raw);
  assert.deepEqual(restored.view(),session.view());
  assert.deepEqual(restored.reviewField(),session.reviewField());
  return restored;
}

async function verifyCase(key,plan) {
  const row=directory.rows.get(key), map=await directory.sourceMap(row);
  const originalBytes=await readFile(join(data,map.source.file)), bytes=await read(row.binding.path);
  assert.equal(sha(originalBytes),map.source.sha256);
  assert.equal(sha(bytes),row.binding.packSha256);
  const source=JSON.parse(originalBytes), pack=JSON.parse(bytes), rule=pack.world.localHandoff;
  const actions=pointers(map), ids=new Map([...actions].map(([id,pointer])=>[pointer.id,id]));
  const runtime=id=>ids.get(id);
  const arrange=runtime(plan.ready), complete=runtime('do-handoff'), agree=runtime('agree'), send=runtime('send');
  assert.deepEqual([Object.keys(map.actions).length,Object.keys(map.edges).length,pack.story.nodes.length],plan.counts);
  for (const [index,action] of source.actions.entries()) {
    assert.equal(actions.get(runtime(action.id)).path,'/actions/'+index);
  }
  for (const [index,edge] of source.edges.entries()) {
    assert.equal(actions.get(runtime(edge.id)).path,'/edges/'+index);
  }
  assert.equal(Object.values(map.actions).filter(item=>item.beats).length,plan.counts[2]);
  assert.deepEqual([rule.at,rule.hotspot,rule.subject,rule.collaborator],[plan.at,plan.hotspot,'subject',plan.role]);
  assert.equal(readPointer(source,map.localHandoff.hotspot).id,plan.hotspot);
  for (const name of ['ready','complete']) {
    const original=readPointer(source,map.localHandoff[name]);
    assert.deepEqual(rule[name],{requires:original.requires??[],excludes:original.visibleWhen.excludes,
      fact:original.grant,cost:original.cost});
  }
  assert.equal(readPointer(source,map.localHandoff.readyRequires),rule.ready.fact);
  if(map.localHandoff.collaboratorBeat) {
    assert.equal(readPointer(source,map.localHandoff.collaborator).role,'field');
    assert.equal(readPointer(source,map.localHandoff.collaboratorBeat)[0],plan.role);
  } else {
    assert.equal(readPointer(source,map.localHandoff.collaborator),readPointer(source,map.localHandoff.hotspot).label);
  }

  const binding={contract:'legacy-v03',readerVersion:'1',bundleSha256:null,caseId:source.id,
    configId:source.configId,packVersion:source.version,packSha256:sha(originalBytes),path:map.source.file};
  const old=()=>legacyConsumer({manifest:[binding],readPack:()=>originalBytes});
  const fresh=directory.consumer;
  async function play(route) {
    let world=await fresh().createRun(row.binding,7), legacy=await old().createRun(binding,7);
    const stages=new Map(), oldStages=new Map();
    for (const id of route) {
      world=step(world,command,runtime(id));
      legacy=step(legacy,legacyCommand,id);
      assert.deepEqual(point(world.view()),point(legacy.view()),id);
      assert.deepEqual(evidence(world),evidence(legacy),id);
      stages.set(id,world);
      oldStages.set(id,legacy);
    }
    return {stages,oldStages};
  }
  const route=primaryRoutes[key], {stages,oldStages}=await play(route);
  const get=id=>cold(fresh,stages.get(id)), oldGet=id=>cold(old,oldStages.get(id));
  const ready=await get(plan.ready), oldReady=await oldGet(plan.ready);
  const done=await get('do-handoff'), oldDone=await oldGet('do-handoff');
  const consent=await get('agree'), oldConsent=await oldGet('agree');
  const final=await get('send'), oldFinal=await oldGet('send');
  const [readyRev,handoffRev,consentRev,finalRev]=plan.stages;
  assert.deepEqual([ready.view().revision,done.view().revision,consent.view().revision,final.view().revision],plan.stages);
  const expectedReady={ruleId:rule.id,collaboratorId:plan.role,at:plan.at,hotspotId:plan.hotspot,
    sourceFact:rule.ready.fact,revision:readyRev};
  const expectedHandoff={ruleId:rule.id,subjectId:'subject',collaboratorId:plan.role,at:plan.at,
    participants:['investigator',plan.role,'subject'],readyRevision:readyRev,revision:handoffRev,sourceFact:'handoff'};
  assert.deepEqual(history(ready),{ready:expectedReady,complete:null});
  assert.deepEqual(last(ready),{type:'collaborator-ready',target:plan.hotspot,variant:rule.id,at:plan.at,
    readiness:expectedReady,facts:[rule.ready.fact]});
  assert.deepEqual(history(done),{ready:expectedReady,complete:expectedHandoff});
  assert.deepEqual(last(done),{type:'local-handoff-completed',target:'subject',variant:rule.id,at:plan.at,
    handoff:expectedHandoff,facts:['handoff']});
  assert.deepEqual(snapshot(ready).actorPositions,snapshot(stages.get('open')).actorPositions);
  assert.deepEqual(snapshot(done).actorPositions,snapshot(ready).actorPositions);
  if(map.localHandoff.collaboratorBeat) {
    assert(done.review(handoffRev).beats.some(beat=>beat.speakerId===plan.role));
  }
  assert.equal(done.view().consentReceipt,null);
  assert.equal(consent.view().consentReceipt.handoffRevision,handoffRev);
  assert.equal(last(consent).handoffRevision,handoffRev);
  assert.equal(consent.view().report,null);
  for (const archive of [final,oldFinal]) {
    const view=archive.view();
    assert.deepEqual([view.revision,view.elapsed,view.phase,score(view),view.report.endingId],
      [finalRev,finalRev-1,'complete',plan.score,'agree']);
  }
  assert.equal(last(final).type,'returned');
  await assert.rejects(fresh().loadSave(oldFinal.raw),{code:'unsupported-reader'});
  await assert.rejects(old().loadSave(final.raw),{code:'unsupported-reader'});

  const preparation=route.slice(0,route.indexOf('do-handoff'));
  const materialOnly=await play(preparation.filter(id=>id!==plan.ready));
  const unarranged=[...materialOnly.stages.values()].at(-1);
  const before=stages.get(route.at(-4)), oldBefore=oldStages.get(route.at(-4));
  for (const stage of [ready,unarranged]) {
    deny(stage,command,complete,{template:before,code:'worldConditionRequired'});
  }
  for (const stage of [oldReady,[...materialOnly.oldStages.values()].at(-1)]) {
    deny(stage,legacyCommand,'do-handoff',{template:oldBefore,code:'evidenceRequired'});
  }
  deny(before,command,complete,{args:{collaboratorId:'wrong-collaborator'}});
  deny(before,command,complete,{args:{targetId:plan.hotspot}});
  deny(await get('open'),command,arrange,{template:stages.get('open'),args:{collaboratorId:'wrong-collaborator'}});
  deny(ready,command,arrange,{code:'alreadyDone'});
  deny(done,command,complete,{code:'alreadyDone'});
  if (rule.ready.requires.length) {
    const missing=await play(route.slice(0,route.indexOf('do-back')));
    deny([...missing.stages.values()].at(-1),command,arrange,{template:stages.get('open'),code:'worldConditionRequired'});
    deny([...missing.oldStages.values()].at(-1),legacyCommand,plan.ready,{template:oldStages.get('open'),code:'evidenceRequired'});
  }
  const away=step(before,command,plan.at==='site1'?'move:go-1-0':'move:go-2-1');
  deny(away,command,complete,{template:before});
  deny(done,command,send,{template:consent});
  deny(oldDone,legacyCommand,'send',{template:oldConsent});
  deny(consent,command,send,{args:{targetId:'wrong-recipient'}});
  deny(oldConsent,legacyCommand,'send',{args:{targetId:'wrong-recipient'},code:'invalidArgs'});

  const refused=await cold(fresh,step(ready,command,runtime('do-refusal0')));
  const oldRefused=await cold(old,step(oldReady,legacyCommand,'do-refusal0'));
  assert.deepEqual(point(refused.view()),point(oldRefused.view()));
  assert.equal(refused.view().revision,readyRev+1);
  assert.deepEqual(history(refused),{ready:expectedReady,complete:null});
  assert.deepEqual(evidence(refused).find(([id])=>id==='refusal0'),['refusal0','claim']);
  for (const id of [arrange,complete,agree,send]) deny(refused,command,id);
  for (const id of [plan.ready,'do-handoff','agree','send']) deny(oldRefused,legacyCommand,id);

  const alternative=await play(alternateRoutes[key]);
  const early=await cold(fresh,alternative.stages.get(plan.ready));
  assert.equal(early.view().revision,plan.earlyReady);
  assert(!early.view().identity.confirmed);
  assert(!evidence(early).some(([id])=>id===plan.material));
  deny(early,command,complete,{template:before});
  const alternate=await cold(fresh,alternative.stages.get('send'));
  assert.equal(history(alternate).complete.readyRevision,plan.earlyReady);
  assert.equal(score(alternate.view()),plan.score);

  const forged=JSON.parse(done.raw);
  forged.state.localHandoffState.complete.readyRevision=1;
  forged.state.history.at(-1).event.handoff.readyRevision=1;
  await assert.rejects(fresh().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
  const changedConsent=JSON.parse(consent.raw);
  changedConsent.state.consentReceipt.handoffRevision=readyRev;
  changedConsent.state.history.at(-1).event.handoffRevision=readyRev;
  await assert.rejects(fresh().loadSave(JSON.stringify(changedConsent)),{code:'invalid-save-state'});
  const sameName=JSON.parse(materialOnly.stages.get('open').raw);
  sameName.state.evidence.push('handoff');
  await assert.rejects(fresh().loadSave(JSON.stringify(sameName)),{code:'invalid-save-state'});
  const unboundOffer=structuredClone(pack);
  delete unboundOffer.world.negotiation.offers[0].localHandoff;
  const unboundBytes=Buffer.from(json(unboundOffer)), unboundBinding={...row.binding,packSha256:sha(unboundBytes)};
  const unboundReader=worldConsumer({manifest:[unboundBinding],readPack:()=>unboundBytes,sha256:sha});
  await assert.rejects(unboundReader.createRun(unboundBinding,7),{code:'invalid-pack'});

  // Retain the original conditions but compile both source actions as material actions.
  const {localHandoff:_,...mapping}=localHandoffMappings[key];
  const counterexample=compileCandidateComparison(originalBytes,key,ledger.rows[key],{
    ...mapping,materialInputs:{'do-handoff':[plan.material]},
    actions:mapping.actions.map(([verb,id])=>[verb==='readyCollaborator'?'read':verb==='completeHandoff'?'present':verb,id]),
  });
  const counterBytes=Buffer.from(json(counterexample.pack));
  const counterBinding={...row.binding,packSha256:sha(counterBytes)};
  const counterReader=worldConsumer({manifest:[counterBinding],readPack:()=>counterBytes,sha256:sha});
  const counterMap=pointers(counterexample.sourceMap);
  let compared=await counterReader.createRun(counterBinding,7);
  for (const id of route) {
    const runtimeId=[...counterMap].find(([,item])=>item.id===id)[0];
    compared=step(compared,command,runtimeId);
    if(id==='do-handoff') assert.equal(last(compared).type,'compared');
  }
  assert.equal(score(compared.view()),plan.score);
  assert.equal(history(compared),undefined);
  await assert.rejects(fresh().loadSave(compared.raw),{code:'pack-not-registered'});
  const relabeled=JSON.parse(compared.raw);
  relabeled.binding=JSON.parse(final.raw).binding;
  await assert.rejects(fresh().loadSave(JSON.stringify(relabeled)),{code:'invalid-save-state'});

  // Add time only with real map actions; do not edit a snapshot's clock.
  function pad(session,time) {
    const pair=plan.at==='site1'?['go-1-0','go-0-1']:['go-2-1','go-1-2'];
    const extra=time-session.view().elapsed;
    if (extra%2) {
      assert.equal(plan.at,'site2');
      for (const id of ['go-2-0','go-0-1','go-1-2']) session=step(session,command,runtime(id));
    }
    while (session.view().elapsed<time) {
      for (const id of pair) session=step(session,command,runtime(id));
    }
    assert.equal(session.view().elapsed,time);
    return session;
  }
  const expiredReady=await cold(fresh,step(pad(unarranged,31),command,arrange));
  assert.equal(expiredReady.view().phase,'failed');
  assert.equal(expiredReady.view().elapsed,32);
  assert.deepEqual(history(expiredReady),{ready:null,complete:null});
  assert(!evidence(expiredReady).some(([id])=>id===rule.ready.fact));
  const lastHandoff=await cold(fresh,step(pad(before,30),command,complete));
  assert.equal(lastHandoff.view().elapsed,31);
  assert.equal(last(lastHandoff).type,'local-handoff-completed');
  const expiredConsent=await cold(fresh,step(lastHandoff,command,agree));
  assert.equal(expiredConsent.view().phase,'failed');
  assert.equal(expiredConsent.view().consentReceipt,null);
  if(plan.at==='site2') {
    const expiredHandoff=await cold(fresh,step(pad(before,31),command,complete));
    assert.equal(expiredHandoff.view().phase,'failed');
    assert.equal(expiredHandoff.view().elapsed,32);
    assert.deepEqual(history(expiredHandoff),{ready:expectedReady,complete:null});
    assert(!evidence(expiredHandoff).some(([id])=>id==='handoff'));
  }

  return {row:key,ready:expectedReady,handoff:expectedHandoff,consentRev,finalRev,score:plan.score,
    archive:sha(final.raw),oldArchive:sha(oldFinal.raw),alternative:sha(alternate.raw),refused:sha(refused.raw),
    readyRefusalRevision:refused.view().revision,lateHandoffRevision:lastHandoff.view().revision};
}

assert.equal(prior.directory.rows.size,43);
assert.equal(directory.rows.size,45);
assert.deepEqual([...directory.rows.keys()].filter(key=>!prior.directory.rows.has(key)).sort(),Object.keys(plans).sort());
for (const [key,previous] of prior.directory.rows) {
  const row=directory.rows.get(key);
  assert.deepEqual(row.binding,previous.binding);
  assert.equal(row.sourceMapSha256,previous.sourceMapSha256);
  assert.deepEqual(await read(row.binding.path),await prior.read(previous.binding.path));
  assert.deepEqual(await read(row.sourceMap),await prior.read(previous.sourceMap));
}
const regressions=[];
for (const key of ['despair.r04','lost.r04']) {
  const old=await execute(prior,prior.directory.rows.get(key),primaryRoutes[key]);
  const current=await execute(build,directory.rows.get(key),primaryRoutes[key]);
  assert.deepEqual(current.steps,old.steps);
  assert.equal(current.session.raw,old.session.raw);
  assert.deepEqual(current.session.reviewField(),old.session.reviewField());
  const state=snapshot(current.session);
  assert.equal(state.localHandoffState,undefined);
  if(key==='despair.r04') assert.notEqual(state.reliefRecords.dispatch.at,state.reliefRecords.takeover.at);
  else assert(state.history.some(entry=>entry.event.type==='acknowledged')&&state.consentReceipt?.consent);
  regressions.push({row:key,archive:sha(current.session.raw)});
}
const cases=await Promise.all(Object.entries(plans).map(([key,plan])=>verifyCase(key,plan)));
console.log(JSON.stringify({directory:[43,45],preserved:43,regressions,cases},null,2));
