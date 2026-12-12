import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {alternateRoutes,primaryRoutes} from './routes.mjs';
import {choose,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,priorRoot,legacyRoot,candidateData] = process.argv.slice(2);
assert(root && priorRoot && legacyRoot && candidateData,
  'Usage: node tools/unified/verify-reuse-three.mjs BUILD_43 BUILD_40 LEGACY_READER_ROOT CANDIDATE_DATA');
const from = (directory,path)=>import(pathToFileURL(resolve(directory,path)));
const [build,prior] = await Promise.all([loadBuild(resolve(root)),loadBuild(resolve(priorRoot))]);
const {directory,buildV03Command:command,read} = build;
const {createFixedCaseConsumer:legacyConsumer} = await from(legacyRoot,'tools/fixed-case/consumer.mjs');
const {buildV03Command:legacyCommand} = await from(legacyRoot,'dist/v03-adapter.mjs');

const plans = {
  'lost.r08':{
    counts:[9,2,7],pack:'06705ab0b5b05d8cc2caf2b7a72e4063afde0e51be1699b0743cb2d53550ee4e',
    action:'do-private',at:'site1',target:'subject',fact:'private',missing:'sealed',
    materials:['sealed','id-a','id-b'],prerequisites:[],proofRevision:9,refusalRevision:6,
    finish:[11,10,102],alternate:[9,8,106],
  },
  'desire.r08':{
    counts:[11,6,9],pack:'e79c355d8fd1d644e021d64653b650bb080772ddc09146e92a7cad6fd59676a5',
    action:'do-verify',at:'site2',target:'subject',fact:'verify',missing:'private',
    materials:['detail','resonance'],prerequisites:['private'],proofRevision:10,refusalRevision:9,
    finish:[12,11,100],
  },
  'lost.r10':{
    counts:[11,6,9],pack:'17e924b1c5a00788e5654e29f1bd1a73cfb1ba1869a39c4bff28be5a0a1e7229',
    action:'do-survey',at:'site2',target:'point-site2-4',fact:'survey',missing:'abort',
    prerequisites:['safe','window','abort'],proofRevision:10,refusalRevision:9,
    finish:[12,11,100],alternate:[12,11,100],
  },
};

function step(session,builder,id) {
  const view = session.view();
  const action = choose(view,new Map(),id);
  const result = session.submit(builder(view,action));
  assert(result.ok,id+' '+JSON.stringify(result.reason));
  return result.session;
}

function rejected(session,builder,id,{template=session,args,code}={}) {
  const before = session.raw;
  const action = template.view().actions.find(action=>action.id===id) ?? {id};
  const result = session.submit(builder(session.view(),action,args));
  assert.equal(result.ok,false,id);
  assert.equal(result.session,undefined,id);
  assert.equal(session.raw,before,id);
  if (code) assert.equal(result.reason.code,code,id);
}

async function cold(consumer,session) {
  const restored = await consumer().loadSave(session.raw);
  assert.equal(restored.raw,session.raw);
  assert.deepEqual(restored.view(),session.view());
  assert.deepEqual(restored.reviewField(),session.reviewField());
  return restored;
}

const event = session=>snapshot(session).history.at(-1).event;
const point = ({revision,elapsed,position,phase})=>[revision,elapsed,position,phase];
const evidence = session=>session.view().evidence.map(({id,kind})=>[id,kind]);
const resultOf = ({revision,elapsed,report})=>[revision,elapsed,report?.score??report?.breakdown?.total];

async function verifyCase(key,plan) {
  const row = directory.rows.get(key);
  const sourceMap = await directory.sourceMap(row);
  const originalBytes = await readFile(join(candidateData,sourceMap.source.file));
  assert.equal(sha(originalBytes),sourceMap.source.sha256);
  const source = JSON.parse(originalBytes), bytes = await read(row.binding.path), pack = JSON.parse(bytes);
  assert.equal(sha(bytes),plan.pack);
  const actions = pointers(sourceMap);
  const runtimeBySource = new Map([...actions].map(([id,pointer])=>[pointer.id,id]));
  const runtime = id=>runtimeBySource.get(id);
  assert.deepEqual([
    Object.keys(sourceMap.actions).length,Object.keys(sourceMap.edges).length,pack.story.nodes.length,
  ],plan.counts);
  for (const [i,action] of source.actions.entries()) {
    const entry = actions.get(runtime(action.id));
    assert.equal(entry.path,'/actions/'+i);
    if (entry.beats) assert(Object.hasOwn(source.investigation.investigationBeats,action.id));
  }
  for (const [i,edge] of source.edges.entries()) {
    assert.equal(actions.get(runtime(edge.id)).path,'/edges/'+i);
  }
  assert.equal(Object.values(sourceMap.actions).filter(action=>action.beats).length,plan.counts[2]);
  assert.deepEqual(sourceMap.agreements,{agree:'/fieldNegotiation/agreements/agree'});

  const original = {contract:'legacy-v03',readerVersion:'1',bundleSha256:null,caseId:source.id,
    configId:source.configId,packVersion:source.version,packSha256:sha(originalBytes),path:sourceMap.source.file};
  const old = () => legacyConsumer({manifest:[original],readPack:()=>originalBytes});
  const fresh = directory.consumer;
  const proof = runtime(plan.action), agree = runtime('agree'), send = runtime('send');
  const record = plan.materials
    ? pack.world.negotiation.materialChecks.find(rule=>rule.resultFact===plan.fact)
    : pack.world.fieldwork.topics.find(topic=>topic.id===plan.fact);
  assert.deepEqual([record.at,record.target,record.requires],[plan.at,plan.target,plan.prerequisites]);
  if (plan.materials) assert.deepEqual(record.materials,plan.materials);
  else assert.equal(pack.world.fieldwork.topics.find(topic=>topic.id==='abort').target,plan.target);

  async function play(route) {
    let world = await fresh().createRun(row.binding,7), legacy = await old().createRun(original,7);
    const stages = new Map(), oldStages = new Map();
    for (const id of route) {
      world = step(world,command,runtime(id));
      legacy = step(legacy,legacyCommand,id);
      assert.deepEqual(point(world.view()),point(legacy.view()),id);
      assert.deepEqual(evidence(world),evidence(legacy),id);
      stages.set(id,world);
      oldStages.set(id,legacy);
    }
    return {stages,oldStages};
  }

  const route = primaryRoutes[key];
  const {stages,oldStages} = await play(route);
  const get = id=>cold(fresh,stages.get(id));
  const oldGet = id=>cold(old,oldStages.get(id));
  const ready = stages.get(route.at(-4)), oldReady = oldStages.get(route.at(-4));
  const before = await get('open'), oldBefore = await oldGet('open');
  assert(!evidence(before).some(([id])=>id===plan.missing));
  rejected(before,command,proof,{template:ready,code:'worldConditionRequired'});
  rejected(oldBefore,legacyCommand,plan.action,{template:oldReady,code:'evidenceRequired'});
  rejected(ready,command,proof,{args:{targetId:'wrong-recipient'}});
  if (plan.materials) {
    assert(plan.materials.every(id=>evidence(ready).some(([owned])=>owned===id)));
    assert.deepEqual(ready.view().actions.find(action=>action.id===proof).args.materialIds,plan.materials);
    rejected(ready,command,proof,{args:{materialIds:plan.materials.slice(0,-1)}});
  }

  const refused = await cold(fresh,step(before,command,runtime('do-refusal0')));
  const oldRefused = await cold(old,step(oldBefore,legacyCommand,'do-refusal0'));
  assert.deepEqual(point(refused.view()),point(oldRefused.view()));
  assert.equal(refused.view().revision,plan.refusalRevision);
  assert.equal(refused.view().position,plan.at);
  assert.deepEqual(evidence(refused).find(([id])=>id==='refusal0'),['refusal0','claim']);
  for (const id of [proof,agree,send]) rejected(refused,command,id);
  for (const id of [plan.action,'agree','send']) rejected(oldRefused,legacyCommand,id);

  const proved = await get(plan.action), oldProved = await oldGet(plan.action);
  const proofEvent = event(proved);
  assert.deepEqual([proved.view().revision,proved.view().position,proofEvent.type,proofEvent.target,proofEvent.variant],
    [plan.proofRevision,plan.at,plan.materials?'compared':'researched',plan.target,plan.fact]);
  assert.deepEqual(proofEvent.facts,[plan.fact]);
  if (plan.materials) assert.equal(proofEvent.at,plan.at);
  assert.equal(proved.view().consentReceipt,null);
  const accepted = await get('agree'), oldAccepted = await oldGet('agree');
  rejected(proved,command,send,{template:accepted});
  rejected(oldProved,legacyCommand,'send',{template:oldAccepted});
  assert.equal(accepted.view().consentReceipt.recipientId,'subject');
  assert.equal(accepted.view().consentReceipt.consent,true);
  assert.equal(accepted.view().consentReceipt.revision,plan.proofRevision+1);
  assert.equal(accepted.view().report,null);
  rejected(accepted,command,send,{args:{targetId:'wrong-recipient'}});
  rejected(oldAccepted,legacyCommand,'send',{args:{targetId:'wrong-recipient'},code:'invalidArgs'});
  const archive = await get('send'), oldArchive = await oldGet('send');
  for (const complete of [archive,oldArchive]) {
    assert.deepEqual(resultOf(complete.view()),plan.finish);
    assert.equal(complete.view().report.endingId,'agree');
    assert.equal(complete.view().phase,'complete');
  }
  await assert.rejects(fresh().loadSave(oldArchive.raw),{code:'unsupported-reader'});
  await assert.rejects(old().loadSave(archive.raw),{code:'unsupported-reader'});

  let alternate;
  if (plan.alternate) {
    const {stages:other,oldStages:oldOther} = await play(alternateRoutes[key]);
    const ending = await cold(fresh,other.get('send')), oldEnding = await cold(old,oldOther.get('send'));
    assert.deepEqual(resultOf(ending.view()),plan.alternate);
    assert.deepEqual(resultOf(oldEnding.view()),plan.alternate);
    if (plan.materials) assert(!evidence(other.get('do-sealed')).some(([id])=>id==='id-a'));
    else {
      const survey = await cold(fresh,other.get(plan.action));
      assert(!snapshot(survey).history.some(({event})=>['identified','opened'].includes(event.type)));
      assert.equal(survey.view().revision,8);
      assert.equal(event(survey).variant,'survey');
    }
    alternate = {finish:plan.alternate,coldSha256:sha(ending.raw)};
  }
  return {row:key,proof:proofEvent,at:plan.at,proofRevision:plan.proofRevision,refusalRevision:plan.refusalRevision,
    refusalColdSha256:sha(refused.raw),world:sha(archive.raw),legacy:sha(oldArchive.raw),alternate};
}

assert.equal(prior.directory.rows.size,40);
assert.equal(directory.rows.size,43);
assert.deepEqual([...directory.rows.keys()].filter(key=>!prior.directory.rows.has(key)).sort(),Object.keys(plans).sort());
for (const [key,previous] of prior.directory.rows) {
  const current = directory.rows.get(key);
  assert.deepEqual(current.binding,previous.binding);
  assert.equal(current.sourceMapSha256,previous.sourceMapSha256);
  assert.deepEqual(await read(current.binding.path),await prior.read(previous.binding.path));
  assert.deepEqual(await read(current.sourceMap),await prior.read(previous.sourceMap));
}
const runtime = directory.fingerprints.runtime;
const fixedRuntime = Object.keys(runtime).filter(file=>file.startsWith('dist/')||file==='tools/unified/slots.mjs');
for (const file of fixedRuntime) {
  assert.equal(runtime[file],prior.directory.fingerprints.runtime[file],file);
  assert.equal(runtime[file],sha(await readFile(join(root,file))),file);
}
const cases = await Promise.all(Object.entries(plans).map(([key,plan])=>verifyCase(key,plan)));
console.log(JSON.stringify({rows:[40,43],originalBytesPreserved:40,sameRuntimeFiles:fixedRuntime.length,cases},null,2));
