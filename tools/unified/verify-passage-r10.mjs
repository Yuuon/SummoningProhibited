import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {primaryRoutes} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,priorRoot,legacyRoot,candidateData] = process.argv.slice(2);
assert(root && priorRoot && legacyRoot && candidateData,
  'Usage: node tools/unified/verify-passage-r10.mjs BUILD_40 BUILD_38 LEGACY_READER_ROOT CANDIDATE_DATA');
const from = (directory,path)=>import(pathToFileURL(resolve(directory,path)));
const [build,prior] = await Promise.all([loadBuild(resolve(root)),loadBuild(resolve(priorRoot))]);
const {directory,buildV03Command:command,read} = build;
const {createFixedCaseConsumer:legacyConsumer} = await from(legacyRoot,'tools/fixed-case/consumer.mjs');
const {createFixedCaseConsumer:worldConsumer} = await from(root,'tools/unified/consumer-core.mjs');
const {buildV03Command:legacyCommand} = await from(legacyRoot,'dist/v03-adapter.mjs');

const plans = {
  'pursuit.r10':{pass:'do-escape',requires:'time',refusalRevision:9,checks:[4,6,9]},
  'trend.r10':{pass:'do-leave',requires:'standby',refusalRevision:8,comparison:9},
};

function apply(session,builder,id) {
  const view = session.view();
  const result = session.submit(builder(view,choose(view,new Map(),id)));
  assert(result.ok,id+' '+JSON.stringify(result.reason));
  return result;
}

function deny(session,builder,id,{template=session,args,code}={}) {
  const action = template.view().actions.find(action=>action.id===id) ?? {id};
  const result = session.submit(builder(session.view(),action,args));
  assert.equal(result.ok,false,id);
  assert.equal(result.session,undefined,id);
  if (code) assert.equal(result.reason.code,code,id);
  return result.reason.code;
}

async function reload(consumer,session) {
  const again = await consumer().loadSave(session.raw);
  assert.equal(again.raw,session.raw);
  assert.deepEqual(again.view(),session.view());
  assert.deepEqual(again.reviewField(),session.reviewField());
  return again;
}

const event = session => snapshot(session).history.at(-1).event;
const score = ({report}) => report?.score ?? report?.breakdown?.total ?? null;
const point = ({revision,elapsed,position,phase}) => [revision,elapsed,position,phase];
const has = (session,id) => session.view().evidence.some(fact=>fact.id===id);

async function verifyCase(key,plan) {
  const row = directory.rows.get(key);
  const map = await directory.sourceMap(row);
  const rawPack = await readFile(join(candidateData,map.source.file));
  assert.equal(sha(rawPack),map.source.sha256);
  const source = JSON.parse(rawPack), pack = JSON.parse(await read(row.binding.path));
  const worldRule = pack.world.localPassage;
  const actions = pointers(map);
  const runtimeId = sourceId => {
    const matches = [...actions].filter(([,pointer])=>pointer.id===sourceId);
    assert.equal(matches.length,1,sourceId);
    return matches[0][0];
  };
  const pass = runtimeId(plan.pass), offer = runtimeId('agree'), send = runtimeId('send');
  assert.equal(Object.keys(map.actions).length,11);
  assert.equal(Object.keys(map.edges).length,6);
  assert.equal(Object.values(map.actions).filter(action=>action.beats).length,9);
  assert.equal(pack.story.nodes.length,9);
  assert.deepEqual(map.agreements,{agree:'/fieldNegotiation/agreements/agree'});
  for (const [i,action] of source.actions.entries()) {
    const entry = actions.get(runtimeId(action.id));
    assert.equal(entry.path,'/actions/'+i);
    if (entry.beats) assert(Object.hasOwn(source.investigation.investigationBeats,action.id));
  }
  for (const [i,edge] of source.edges.entries()) assert.equal(actions.get(runtimeId(edge.id)).path,'/edges/'+i);
  const original = {contract:'legacy-v03',readerVersion:'1',bundleSha256:null,caseId:source.id,
    configId:source.configId,packVersion:source.version,packSha256:map.source.sha256,path:map.source.file};
  const old = () => legacyConsumer({manifest:[original],readPack:()=>rawPack});
  let world = await directory.consumer().createRun(row.binding,7), legacy = await old().createRun(original,7);
  const stages = new Map(), oldStages = new Map();
  for (const id of primaryRoutes[key]) {
    const next = apply(world,command,runtimeId(id));
    const before = apply(legacy,legacyCommand,id);
    assert.equal(next.view.elapsed-world.view().elapsed,before.view.elapsed-legacy.view().elapsed,id);
    world = next.session;
    legacy = before.session;
    assert.deepEqual(point(world.view()),point(legacy.view()),id);
    assert.deepEqual(world.view().evidence.map(({id,kind})=>[id,kind]),
      legacy.view().evidence.map(({id,kind})=>[id,kind]),id);
    stages.set(id,world);
    oldStages.set(id,legacy);
  }

  const get = id => reload(directory.consumer,stages.get(id));
  const oldGet = id => reload(old,oldStages.get(id));
  const missing = await get('open'), oldMissing = await oldGet('open');
  const ready = stages.get(primaryRoutes[key].at(-4));
  const oldReady = oldStages.get(primaryRoutes[key].at(-4));
  assert(!has(missing,plan.requires));
  assert.equal(missing.view().localPassage.status,'blocked');
  const missingCheck = runtimeId(plan.comparison?'do-anon':plan.pass);
  deny(missing,command,missingCheck,{template:plan.comparison?stages.get('do-standby'):ready});
  const oldMissingId = plan.comparison?'do-anon':plan.pass;
  deny(oldMissing,legacyCommand,oldMissingId,{template:plan.comparison?oldStages.get('do-standby'):oldReady,code:'evidenceRequired'});
  if (plan.comparison) deny(oldMissing,legacyCommand,plan.pass,{template:oldReady,code:'evidenceRequired'});

  const refusalCases = plan.comparison?['open','do-anon']:['open'];
  for (const start of refusalCases) {
    const refused = await reload(directory.consumer,apply(await get(start),command,runtimeId('do-refusal0')).session);
    const oldRefused = await reload(old,apply(await oldGet(start),legacyCommand,'do-refusal0').session);
    assert.equal(refused.view().revision,start==='open'?plan.refusalRevision:10);
    assert.deepEqual(point(refused.view()),point(oldRefused.view()));
    assert.equal(refused.view().evidence.find(fact=>fact.id==='refusal0').kind,'claim');
    for (const id of [pass,offer,send]) deny(refused,command,id);
    for (const id of [plan.pass,'agree','send']) deny(oldRefused,legacyCommand,id,{code:'unavailable'});
  }

  const beforePass = await reload(directory.consumer,ready);
  assert.equal(beforePass.view().localPassage.status,'blocked');
  assert.deepEqual(Object.values(snapshot(beforePass).localPassageState.blockers),['blocking']);
  deny(beforePass,command,offer,{template:stages.get(plan.pass)});
  deny(beforePass,command,pass,{args:{targetId:'wrong-recipient'}});
  deny(await get('identify'),command,pass,{template:ready});
  if (plan.comparison) {
    const materialsOnly = await get('do-standby');
    deny(materialsOnly,command,pass,{template:ready});
    deny(materialsOnly,command,missingCheck,{args:{materialIds:['alley','alley']}});
    const comparison = event(beforePass);
    assert.deepEqual([comparison.type,comparison.variant,comparison.target,comparison.at],['compared','anon','subject','site2']);
    assert.equal(beforePass.view().revision,plan.comparison);
    assert.deepEqual(snapshot(beforePass).history.at(-1).args.materialIds,['alley','standby']);
    deny(await oldGet('do-anon'),legacyCommand,'agree',{template:oldStages.get(plan.pass),code:'evidenceRequired'});
  }

  // Reuse the actual passage scene at opening without granting any world fact.
  const storyOnly = structuredClone(pack);
  const scene = storyOnly.story.nodes.find(node=>node.when.event==='passage-cleared');
  storyOnly.story.nodes.find(node=>node.when.event==='opened').lines = scene.lines;
  const variantBytes = Buffer.from(JSON.stringify(storyOnly));
  const variantBinding = {...row.binding,packSha256:sha(variantBytes)};
  const variantReader = () => worldConsumer({manifest:[variantBinding],readPack:()=>variantBytes,sha256:sha});
  let variant = await variantReader().createRun(variantBinding,7), spoken;
  for (const id of primaryRoutes[key].slice(0,primaryRoutes[key].indexOf('open')+1)) {
    spoken = apply(variant,command,runtimeId(id));
    variant = spoken.session;
  }
  assert.deepEqual(spoken.scene.beats.map(beat=>beat.text),scene.lines.map(line=>line.text));
  assert.equal(variant.view().localPassage.status,'blocked');
  assert(!has(variant,worldRule.resultFact));
  deny(variant,command,pass,{template:ready});

  const cleared = await get(plan.pass);
  const legacyCleared = await oldGet(plan.pass);
  assert.deepEqual(cleared.view().localPassage,{id:worldRule.id,at:'site2',status:'clear',revision:10});
  assert.equal(cleared.view().consentReceipt,null);
  deny(cleared,command,send,{template:stages.get('agree')});
  deny(legacyCleared,legacyCommand,'send',{template:oldStages.get('agree')});
  assert.equal(event(cleared).type,'passage-cleared');
  const origin = snapshot(cleared), clearance = origin.localPassageState.clearance;
  assert.deepEqual(Object.values(origin.localPassageState.blockers),['passed']);
  assert.deepEqual(clearance,event(cleared).clearance);
  if (plan.checks) {
    assert.deepEqual(clearance.fieldCheckRevisions,plan.checks);
    for (const [i,revision] of clearance.fieldCheckRevisions.entries()) {
      const check = worldRule.fieldChecks[i], actual = origin.history[revision-1];
      assert.deepEqual([actual.id,actual.event.type,actual.event.target,actual.event.facts],
        [check.actionId,'researched',check.target,[check.fact]]);
    }
  } else {
    assert.equal(clearance.comparedRevision,plan.comparison);
  }
  const forged = JSON.parse(cleared.raw);
  for (const record of [forged.state.localPassageState.clearance,forged.state.history.at(-1).event.clearance]) {
    if (plan.checks) record.fieldCheckRevisions[0] = 1;
    else record.comparedRevision = 1;
  }
  await assert.rejects(directory.consumer().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});

  const agreed = await get('agree'), legacyAgreed = await oldGet('agree');
  assert.deepEqual([agreed.view().revision,agreed.view().consentReceipt.passageRevision],[11,10]);
  assert.equal(agreed.view().phase,'explore');
  assert.equal(agreed.view().report,null);
  deny(agreed,command,send,{args:{targetId:'wrong-recipient'}});
  deny(legacyAgreed,legacyCommand,'send',{args:{targetId:'wrong-recipient'},code:'invalidArgs'});
  const archive = await get('send'), oldArchive = await oldGet('send');
  for (const end of [archive,oldArchive]) {
    const view = end.view();
    assert.deepEqual([view.revision,view.elapsed,score(view),view.phase,view.report.endingId],[12,11,100,'complete','agree']);
  }
  await assert.rejects(directory.consumer().loadSave(oldArchive.raw),{code:'unsupported-reader'});
  await assert.rejects(old().loadSave(archive.raw),{code:'unsupported-reader'});
  return {row:key,clearance,refusalStages:refusalCases,world:sha(archive.raw),legacy:sha(oldArchive.raw)};
}

assert.equal(prior.directory.rows.size,38);
assert.equal(directory.rows.size,40);
assert.deepEqual([...directory.rows.keys()].filter(key=>!prior.directory.rows.has(key)).sort(),Object.keys(plans));
for (const [key,row] of prior.directory.rows) {
  const current = directory.rows.get(key);
  assert.deepEqual(current.binding,row.binding);
  assert.equal(current.sourceMapSha256,row.sourceMapSha256);
  assert.deepEqual(await read(current.binding.path),await prior.read(row.binding.path));
  assert.deepEqual(await read(current.sourceMap),await prior.read(row.sourceMap));
}
const {slotKey:oldKey,createSlot:oldSlot} = await from(priorRoot,'tools/unified/slots.mjs');
const {slotKey:newKey,createSlot:newSlot} = await from(root,'tools/unified/slots.mjs');
const priorRow = prior.directory.rows.get('triumph.r10'), currentRow = directory.rows.get('triumph.r10');
const {session:saved} = await execute(prior,priorRow,primaryRoutes[priorRow.rowId]);
const storage = new Map([[oldKey(priorRow),saved.raw]]);
const options = {storage:{getItem:key=>storage.get(key)??null},locks:{request:(_key,_options,task)=>task()}};
assert.notEqual(oldKey(priorRow),newKey(currentRow));
const restored = await oldSlot(priorRow,{...options,consumer:prior.directory.consumer}).resume();
assert.equal(restored.raw,saved.raw);
await assert.rejects(newSlot(currentRow,{...options,consumer:directory.consumer}).resume(),{code:'missing-save'});
assert.equal(storage.get(oldKey(priorRow)),saved.raw);
await reload(directory.consumer,saved);

const shared = 'dist/world-local-passage.mjs';
const runtimeFile = sha(await readFile(join(root,shared)));
assert.equal(runtimeFile,sha(await readFile(join(priorRoot,shared))));
assert.equal(runtimeFile,directory.fingerprints.runtime[shared]);
assert.equal(runtimeFile,prior.directory.fingerprints.runtime[shared]);
console.log(JSON.stringify({rows:[38,40],oldSlotSha256:sha(restored.raw),runtimeFile,
  cases:await Promise.all(Object.entries(plans).map(([key,plan])=>verifyCase(key,plan)))},null,2));
