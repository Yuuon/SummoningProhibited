import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {subjectAgreementMappings} from '../story-migration/subject-agreement-comparison.mjs';
import {json} from '../story-migration/producer.mjs';
import {primaryRoutes} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,priorRoot,legacyRoot,data]=process.argv.slice(2);
assert(root&&priorRoot&&legacyRoot&&data,
  'Usage: node tools/unified/verify-subject-agreement.mjs BUILD_47 BUILD_45 LEGACY_READER_ROOT CANDIDATE_DATA');
const from=(directory,path)=>import(pathToFileURL(resolve(directory,path)));
const [build,prior]=await Promise.all([loadBuild(resolve(root)),loadBuild(resolve(priorRoot))]);
const {directory,buildV03Command:command,read}=build;
const {createFixedCaseConsumer:legacyConsumer}=await from(legacyRoot,'tools/fixed-case/consumer.mjs');
const {createFixedCaseConsumer:worldConsumer}=await from(root,'tools/unified/consumer-core.mjs');
const {buildV03Command:legacyCommand}=await from(legacyRoot,'dist/v03-adapter.mjs');
const ledger=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url)));
const plans={
  'uprising.r05':{counts:[12,2,10],prerequisites:['do-deal'],revisions:[8],refusals:['do-refusal0','do-refusal1']},
  'pursuit.r05':{counts:[11,2,9],prerequisites:['do-empty','do-guarantee'],revisions:[7,8],refusals:['do-refusal0']},
};

const last=session=>snapshot(session).history.at(-1).event;
const point=({revision,elapsed,position,phase})=>[revision,elapsed,position,phase];
const evidence=session=>session.view().evidence.map(({id,kind})=>[id,kind]);
const receipt=session=>session.view().undertakingReceipt;
const pointer=(object,path)=>path.slice(1).split('/').reduce((value,key)=>value?.[key],object);
const runtimeIds=map=>new Map([...pointers(map)].map(([id,entry])=>[entry.id,id]));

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
async function cold(fresh,session) {
  const restored=await fresh().loadSave(session.raw);
  assert.equal(restored.raw,session.raw);
  assert.deepEqual(restored.view(),session.view());
  assert.deepEqual(restored.reviewField(),session.reviewField());
  return restored;
}
async function walk(session,builder,ids) {
  const stages=new Map();
  for(const id of ids) {
    session=step(session,builder,id);
    stages.set(id,session);
  }
  return stages;
}
function fixture(binding,pack) {
  const bytes=Buffer.from(json(pack));
  const fixed={...binding,packSha256:sha(bytes),bundleSha256:null};
  return {fixed,fresh:()=>worldConsumer({manifest:[fixed],readPack:()=>bytes,sha256:sha})};
}

async function verifyCase(key,plan) {
  const row=directory.rows.get(key), map=await directory.sourceMap(row), ids=runtimeIds(map);
  const originalBytes=await readFile(join(data,map.source.file)), source=JSON.parse(originalBytes);
  const bytes=await read(row.binding.path), pack=JSON.parse(bytes), rule=pack.world.undertaking;
  const original=source.actions[7], sign=ids.get('do-sign'), agree=ids.get('agree'), send=ids.get('send');
  assert.equal(sha(originalBytes),ledger.rows[key].candidate.sha256);
  assert.equal(map.source.sha256,subjectAgreementMappings[key].sha256);
  assert.equal(sha(bytes),row.binding.packSha256);
  assert.deepEqual([Object.keys(map.actions).length,Object.keys(map.edges).length,pack.story.nodes.length],plan.counts);
  for(const [i,action] of source.actions.entries()) assert.equal(map.actions[ids.get(action.id)].path,'/actions/'+i);
  for(const [i,edge] of source.edges.entries()) assert.equal(map.edges[ids.get(edge.id)].path,'/edges/'+i);
  const proof=map.actions[sign];
  for(const [field,value] of Object.entries({signer:original.target,location:original.at,cost:original.cost,identity:true,
    opening:'open',requires:original.requires,excludes:original.visibleWhen.excludes,receipt:original.grant})) {
    assert.deepEqual(pointer(source,proof[field]),value);
  }
  assert.deepEqual([rule.signer,rule.at,rule.cost,rule.requires,rule.excludes,rule.receiptFact],
    [original.target,original.at,original.cost,original.requires,original.visibleWhen.excludes,original.grant]);
  assert.deepEqual(proof.sources.map(({actionId,source:grant,requires})=>({
    fact:pointer(source,grant),actionId,required:pointer(source,requires),
  })),rule.sources.map(({fact,actionId})=>({fact,actionId,required:fact})));
  assert.deepEqual(rule.sources.map(({actionId})=>actionId),plan.prerequisites.map(id=>ids.get(id)));

  const binding={contract:'legacy-v03',readerVersion:'1',bundleSha256:null,caseId:source.id,
    configId:source.configId,packVersion:source.version,packSha256:sha(originalBytes),path:map.source.file};
  const old=()=>legacyConsumer({manifest:[binding],readPack:()=>originalBytes});
  const fresh=directory.consumer, route=primaryRoutes[key], beforeSign=route.slice(0,-3);
  const start=await fresh().createRun(row.binding,7), oldStart=await old().createRun(binding,7);
  const world=await walk(start,command,route.map(id=>ids.get(id))), legacy=await walk(oldStart,legacyCommand,route);
  for(const id of route) {
    assert.deepEqual(point(world.get(ids.get(id)).view()),point(legacy.get(id).view()),id);
    assert.deepEqual(evidence(world.get(ids.get(id))),evidence(legacy.get(id)),id);
  }
  for(const id of [beforeSign.at(-1),'do-sign','agree','send']) await cold(old,legacy.get(id));
  const before=await cold(fresh,world.get(ids.get(beforeSign.at(-1))));
  const signed=await cold(fresh,world.get(sign)), consent=await cold(fresh,world.get(agree)), final=await cold(fresh,world.get(send));
  const expected={kind:'subject-agreement',undertakingId:rule.id,signerId:'subject',at:'site1',revision:9,
    prerequisites:rule.sources.map((source,i)=>({...source,revision:plan.revisions[i]}))};
  assert.equal(receipt(before),null);
  assert.deepEqual(receipt(signed),expected);
  assert.deepEqual(last(signed),{type:'signed',target:'subject',undertaking:rule.id,at:'site1',
    prerequisiteRevisions:plan.revisions,facts:['sign']});
  assert.equal(signed.view().consentReceipt,null);
  for(const field of ['inventory','actorPositions','position']) assert.deepEqual(snapshot(signed)[field],snapshot(before)[field]);
  assert.deepEqual([consent.view().consentReceipt.consent,consent.view().consentReceipt.revision,
    consent.view().consentReceipt.undertakingRevision,last(consent).undertakingRevision],[true,10,9,9]);
  assert.equal(consent.view().report,null);
  for(const archive of [final,legacy.get('send')]) {
    const view=archive.view();
    assert.deepEqual([view.revision,view.elapsed,view.phase,view.report.score??view.report.breakdown.total,view.report.endingId],
      [11,10,'complete',102,'agree']);
  }
  await assert.rejects(fresh().loadSave(legacy.get('send').raw),{code:'unsupported-reader'});

  for(const missing of plan.prerequisites) {
    const without=beforeSign.filter(id=>id!==missing);
    const stage=[...(await walk(start,command,without.map(id=>ids.get(id)))).values()].at(-1);
    const oldStage=[...(await walk(oldStart,legacyCommand,without)).values()].at(-1);
    deny(stage,command,sign,{template:before,code:'worldConditionRequired'});
    deny(oldStage,legacyCommand,'do-sign',{template:legacy.get(beforeSign.at(-1)),code:'evidenceRequired'});
  }
  deny(world.get(ids.get('identify')),command,sign,{template:before});
  deny(step(before,command,ids.get('go-1-0')),command,sign,{template:before});
  deny(before,command,sign,{args:{targetId:'wrong-person'}});
  deny(before,command,sign,{args:{undertakingId:'wrong-agreement'}});
  deny(before,command,agree,{template:consent});
  deny(signed,command,sign,{code:'alreadyDone'});
  deny(signed,command,send,{template:consent});
  deny(consent,command,send,{args:{targetId:'wrong-person'}});
  const refusals=[];
  for(const id of plan.refusals) {
    const rejected=await cold(fresh,step(world.get(ids.get('open')),command,ids.get(id)));
    const oldRejected=await cold(old,step(legacy.get('open'),legacyCommand,id));
    assert.equal(last(rejected).type,'refused');
    assert.equal(receipt(rejected),null);
    assert.deepEqual(point(rejected.view()),point(oldRejected.view()));
    for(const [follow,template,oldTemplate] of [
      ['do-sign',before,legacy.get(beforeSign.at(-1))],['agree',signed,legacy.get('do-sign')],['send',consent,legacy.get('agree')],
    ]) {
      deny(rejected,command,ids.get(follow),{template});
      deny(oldRejected,legacyCommand,follow,{template:oldTemplate});
    }
    refusals.push({id,revision:rejected.view().revision});
  }

  const forged=JSON.parse(signed.raw);
  forged.state.undertakingReceipt.prerequisites[0].revision--;
  forged.state.history.at(-1).event.prerequisiteRevisions[0]--;
  await assert.rejects(fresh().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
  const forgedConsent=JSON.parse(consent.raw);
  forgedConsent.state.consentReceipt.undertakingRevision--;
  forgedConsent.state.history.at(-1).event.undertakingRevision--;
  await assert.rejects(fresh().loadSave(JSON.stringify(forgedConsent)),{code:'invalid-save-state'});

  // Use the original sources to reproduce the same-score false positive, then test the typed boundary.
  const {subjectAgreement:unused,...mapping}=subjectAgreementMappings[key];
  const negative=compileCandidateComparison(originalBytes,key,ledger.rows[key],{
    ...mapping,materialInputs:{...mapping.materialInputs,'do-sign':original.requires},
    actions:mapping.actions.map(([verb,id])=>[id==='do-sign'?'present':verb,id]),
  });
  const counter=fixture(row.binding,negative.pack);
  const counterIds=runtimeIds(negative.sourceMap);
  const compared=await walk(await counter.fresh().createRun(counter.fixed,7),command,route.map(id=>counterIds.get(id)));
  const comparison=await cold(counter.fresh,compared.get(counterIds.get('do-sign')));
  assert.equal(last(comparison).type,'compared');
  assert(last(comparison).facts.includes('sign'));
  assert.equal(receipt(comparison),undefined);
  assert.equal(compared.get(counterIds.get('send')).view().report.score,102);
  const relabeled=JSON.parse(comparison.raw);
  relabeled.binding=JSON.parse(signed.raw).binding;
  await assert.rejects(fresh().loadSave(JSON.stringify(relabeled)),{code:'invalid-save-state'});
  negative.pack.world.undertaking=rule;
  negative.pack.world.negotiation.offers[0].undertaking=rule.id;
  const conflicting=fixture(row.binding,negative.pack);
  await assert.rejects(conflicting.fresh().createRun(conflicting.fixed,7),{code:'invalid-pack'});

  function pad(session,builder=command,move=id=>ids.get(id)) {
    while(session.view().elapsed<30) {
      for(const id of ['go-1-0','go-0-1']) session=step(session,builder,move(id));
    }
    assert.equal(session.view().elapsed,30);
    return session;
  }
  const late=await cold(fresh,step(await cold(fresh,pad(before)),command,sign));
  assert.deepEqual([late.view().elapsed,last(late).type],[31,'signed']);
  const expiredConsent=await cold(fresh,step(late,command,agree));
  assert.deepEqual(point(expiredConsent.view()).slice(1),[32,'site1','failed']);
  assert.equal(expiredConsent.view().consentReceipt,null);
  const oldLate=await cold(old,step(pad(legacy.get(beforeSign.at(-1)),legacyCommand,id=>id),legacyCommand,'do-sign'));
  const oldExpired=await cold(old,step(oldLate,legacyCommand,'agree'));
  assert.deepEqual(point(oldLate.view()),point(late.view()));
  assert.deepEqual(point(oldExpired.view()),point(expiredConsent.view()));
  // Both fixed maps have a two-step round trip. Use a separate 31-hour fixture to exhaust on signing.
  const shorter=fixture(row.binding,{...pack,timeLimit:31});
  const shortStages=await walk(await shorter.fresh().createRun(shorter.fixed,7),command,beforeSign.map(id=>ids.get(id)));
  const shortBefore=await cold(shorter.fresh,pad([...shortStages.values()].at(-1)));
  const expiredSign=await cold(shorter.fresh,step(shortBefore,command,sign));
  assert.deepEqual(point(expiredSign.view()).slice(1),[31,'site1','failed']);
  assert.equal(last(expiredSign).type,'exhausted');
  assert.equal(receipt(expiredSign),null);
  assert(!snapshot(expiredSign).evidence.includes('sign'));

  return {row:key,binding:row.binding,sourceMapSha256:row.sourceMapSha256,receipt:expected,refusals,
    final:sha(final.raw),legacy:sha(legacy.get('send').raw),expiry:[31,32],signExpiryFixture:31};
}

assert.deepEqual([prior.directory.rows.size,directory.rows.size],[45,47]);
assert.deepEqual([...directory.rows.keys()].filter(key=>!prior.directory.rows.has(key)).sort(),Object.keys(plans).sort());
for(const [key,previous] of prior.directory.rows) {
  const row=directory.rows.get(key);
  assert.deepEqual(row.binding,previous.binding);
  assert.equal(row.sourceMapSha256,previous.sourceMapSha256);
  assert.deepEqual(await read(row.binding.path),await prior.read(previous.binding.path));
  assert.deepEqual(await read(row.sourceMap),await prior.read(previous.sourceMap));
}
const legacyThirdParty=[];
for(const [key,sign] of [
  ['triumph.r06','act_witness_flag_return'],['triumph.r07','act_arrange_roster_handover'],['triumph.r08','act_question_fake_insider'],
]) {
  const route=primaryRoutes[key], stage=route.indexOf(sign)+1;
  assert(stage>0);
  const previous=await execute(prior,prior.directory.rows.get(key),route.slice(0,stage));
  const originalArchive=await execute(prior,prior.directory.rows.get(key),route);
  const resumed=await cold(directory.consumer,previous.session);
  assert.deepEqual(Object.keys(receipt(resumed)).sort(),['at','revision','signerId','undertakingId']);
  const continued=await walk(resumed,command,originalArchive.steps.slice(stage).map(step=>step.command.actionId));
  assert.equal((await cold(directory.consumer,[...continued.values()].at(-1))).raw,originalArchive.session.raw);
  legacyThirdParty.push({row:key,receipt:receipt(resumed),archive:sha(originalArchive.session.raw)});
}

const cases=await Promise.all(Object.entries(plans).map(([key,plan])=>verifyCase(key,plan)));
console.log(json({directory:[45,47],preserved:45,legacyThirdParty,cases}));
