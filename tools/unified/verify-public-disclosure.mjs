import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {publicDisclosureMappings} from '../story-migration/public-disclosure-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {alternateRoutes,primaryRoutes} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,priorRoot,legacyRoot,data]=process.argv.slice(2);
assert(root&&priorRoot&&legacyRoot&&data,
  'Usage: node tools/unified/verify-public-disclosure.mjs BUILD_55 BUILD_52 LEGACY_READER CANDIDATE_DATA');
const from=(dir,path)=>import(pathToFileURL(resolve(dir,path)));
const [build,prior]=await Promise.all([loadBuild(root),loadBuild(priorRoot)]);
const {directory,read,buildV03Command:command}=build;
const {createFixedCaseConsumer:worldConsumer}=await from(root,'tools/unified/consumer-core.mjs');
const {createFixedCaseConsumer:legacyConsumer}=await from(legacyRoot,'tools/fixed-case/consumer.mjs');
const {buildV03Command:oldCommand}=await from(legacyRoot,'dist/v03-adapter.mjs');
const ledger=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url)));
const plans={
  'outsider.r12':{
    counts:[12,6,10],stages:['do-public','do-choice'],events:['material-disclosed','public-disclosure-followed-up'],
    expected:[9,10],inputs:[[2,3],[9]],missing:'do-second',published:'public',
    refusals:[['open','do-refusal0'],['do-public','do-refusal1']],
  },
  'cult.r12':{
    counts:[11,6,9],stages:['do-speak','do-exit'],events:['material-disclosed','public-disclosure-followed-up'],
    expected:[6,8],inputs:[[4,5],[6]],missing:'do-channel',published:'speak',
    refusals:[['do-speak','go-1-2 identify open do-refusal0']],
  },
  'triumph.r11':{
    counts:[11,6,9],stages:['do-match','do-hearing'],events:['public-disclosure-prepared','hearing-dossier-submitted'],
    expected:[9,10],inputs:[[8,2],[9]],missing:'do-order',published:'hearing',
    refusals:[['do-match','do-refusal0']],
  },
};

const last=session=>snapshot(session).history.at(-1).event;
const recorded=session=>Object.values(snapshot(session).publicDisclosureState)[0];
const status=session=>['position','phase','revision','elapsed'].map(key=>session.view()[key]);
const evidence=session=>session.view().evidence.map(({id,kind})=>[id,kind]);
const ending=session=>[session.view().elapsed,session.view().report?.score??session.view().report?.breakdown.total,session.view().report?.endingId];
const pointer=(object,path)=>path.slice(1).split('/').reduce((value,key)=>value?.[key],object);
const bySource=map=>new Map([...pointers(map)].map(([id,p])=>[p.id,id]));

function step(session,builder,id) {
  const view=session.view(), action=choose(view,new Map(),id);
  const submitted=session.submit(builder(view,action));
  assert(submitted.ok,id+' '+JSON.stringify(submitted.reason));
  return submitted.session;
}

function request(session,builder,id) {
  const view=session.view(), action=view.actions.find(action=>action.id===id)??{id};
  return builder(view,action);
}

function deny(session,command,{code,args}={}) {
  const raw=session.raw;
  const result=session.submit({...command,revision:session.view().revision,...(args?{args}:{})});
  assert.equal(result.ok,false,command.actionId);
  assert.equal(result.session,undefined);
  assert.equal(session.raw,raw);
  if(code) assert.equal(result.reason.code,code,command.actionId);
}

async function cold(fresh,session) {
  const restored=await fresh().loadSave(session.raw);
  assert.equal(restored.raw,session.raw);
  assert.deepEqual(restored.view(),session.view());
  assert.deepEqual(restored.reviewField(),session.reviewField());
  return restored;
}

function fixture(pack,map) {
  const bytes=Buffer.from(json(pack)), packSha256=sha(bytes);
  const binding={contract:'system-exploration',caseId:pack.id,configId:pack.configId,packVersion:pack.version,
    readerVersion:pack.world.publicDisclosure?'unified-5':pack.world.publicCorrection?'unified-2':'unified-1',
    packSha256,bundleSha256:digest({packSha256,sourceMap:map}),path:'fixture.json'};
  const fresh=()=>worldConsumer({manifest:[binding],readPack:()=>bytes,sha256:sha});
  return {fresh,binding};
}

async function verifyCase(key,plan) {
  const row=directory.rows.get(key), map=await directory.sourceMap(row), ids=bySource(map);
  const raw=await read(row.binding.path), pack=JSON.parse(raw), rule=pack.world.publicDisclosure;
  const original=await readFile(join(data,map.source.file)), source=JSON.parse(original);
  const oldBinding={contract:'legacy-v03',readerVersion:'1',bundleSha256:null,caseId:source.id,
    configId:source.configId,packVersion:source.version,packSha256:sha(original),path:map.source.file};
  const old=()=>legacyConsumer({manifest:[oldBinding],readPack:()=>original}), fresh=directory.consumer;
  assert.equal(oldBinding.packSha256,ledger.rows[key].candidate.sha256);
  assert.equal(sha(raw),row.binding.packSha256);
  assert.equal(row.binding.readerVersion,'unified-5');
  assert.deepEqual([Object.keys(map.actions).length,Object.keys(map.edges).length,pack.story.nodes.length],plan.counts);
  assert.equal(rule.publish.resultFact,plan.published);
  for(const [i,action] of source.actions.entries()) assert.equal(map.actions[ids.get(action.id)].path,'/actions/'+i);
  for(const [i,edge] of source.edges.entries()) assert.equal(map.edges[ids.get(edge.id)].path,'/edges/'+i);
  const stageNames=rule.method==='materials'?['publish','followup']:['prepare','publish'];
  for(const [i,name] of stageNames.entries()) {
    const witness=map.actions[ids.get(plan.stages[i])], stage=rule[name], oldAction=pointer(source,witness.path);
    assert.equal(pointer(source,witness.recordId),rule.recordId);
    for(const [field,origin] of Object.entries({sourceAction:'sourceAction',at:'at',target:'target',cost:'cost',
      resultFact:'result',resultSource:'resultSource',excludes:'excludes'})) {
      assert.deepEqual(stage[field],pointer(source,witness[origin]),field);
    }
    assert.deepEqual(stage.inputs.map(input=>input.fact),oldAction.requires);
    assert.deepEqual(witness.inputs.map(({actionId,requires,grant,source:origin})=>[
      actionId,pointer(source,requires),pointer(source,grant),pointer(source,origin),
    ]),stage.inputs.map(({actionId,fact,source})=>[actionId,fact,fact,source]));
  }
  const start=await fresh().createRun(row.binding,7), oldStart=await old().createRun(oldBinding,7);
  const coldPair=pair=>Promise.all([cold(fresh,pair[0]),cold(old,pair[1])]);
  function play(route,pair=[start,oldStart]) {
    let [world,legacy]=pair;
    const stages=new Map();
    for(const id of route) {
      world=step(world,command,ids.get(id));
      legacy=step(legacy,oldCommand,id);
      assert.deepEqual(status(world),status(legacy),id);
      assert.deepEqual(evidence(world),evidence(legacy),id);
      stages.set(id,[world,legacy]);
    }
    return stages;
  }

  const route=primaryRoutes[key], runs=play(route);
  const prep=route.slice(0,route.indexOf(plan.stages[0]));
  const before=await coldPair(runs.get(prep.at(-1)));
  const stages=[];
  for(const [i,id] of plan.stages.entries()) {
    const pair=await coldPair(runs.get(id)), state=snapshot(pair[0]), event=last(pair[0]);
    const receipt=recorded(pair[0])[stageNames[i]];
    assert.equal(event.type,plan.events[i]);
    assert.deepEqual(event.disclosure,receipt);
    assert.deepEqual([receipt.target,receipt.at,receipt.revision],[rule[stageNames[i]].target,rule[stageNames[i]].at,plan.expected[i]]);
    assert.deepEqual(receipt.inputs.map(input=>input.revision),plan.inputs[i]);
    assert.equal(state.consentReceipt,null);
    deny(pair[0],request(runs.get('agree')[0],command,'return:subject'));
    const repeat=request(i===0?before[0]:runs.get(route[route.indexOf(id)-1])[0],command,ids.get(id));
    deny(pair[0],repeat,{code:'alreadyDone'});
    const [previous]=runs.get(route[route.indexOf(id)-1]);
    assert.deepEqual(state.actorPositions,snapshot(previous).actorPositions);
    assert.deepEqual(state.inventory,snapshot(previous).inventory);
    stages.push(receipt);
  }
  const [consented]=await coldPair(runs.get('agree')), saved=await coldPair(runs.get('send'));
  assert.deepEqual(saved.map(ending),[[11,100,'agree'],[11,100,'agree']]);
  assert.deepEqual([consented.view().revision,consented.view().consentReceipt.disclosureRevision,
    consented.view().consentReceipt.disclosureBasisRevision],[11,recorded(consented).publish.revision,plan.expected[1]]);
  assert.equal(last(saved[0]).basis,'voluntary');
  const returnCommand=request(consented,command,'return:subject');
  deny(consented,returnCommand,{code:'unavailable',args:{...returnCommand.args,targetId:'point-site0-2'}});
  const alternate=play(alternateRoutes[key]);
  assert.equal(snapshot((await coldPair(alternate.get(plan.stages[0])))[0]).verified,null);
  assert.deepEqual((await coldPair(alternate.get('send'))).map(ending),[[13,96,'agree'],[13,96,'agree']]);

  const missingRoute=prep.filter(id=>id!==plan.missing);
  const [missing,oldMissing]=play(missingRoute).get(missingRoute.at(-1));
  const blocked=request(before[0],command,ids.get(plan.stages[0]));
  deny(missing,blocked,{code:'worldConditionRequired'});
  deny(oldMissing,request(before[1],oldCommand,plan.stages[0]),{code:'evidenceRequired'});
  const exit=source.edges.find(({from})=>from===before[0].view().position);
  const inWrongPlace=step(before[0],command,ids.get(exit.id));
  deny(inWrongPlace,blocked,{code:'unavailable'});
  deny(before[0],blocked,{code:'unavailable',args:{...blocked.args,targetId:'point-site0-2'}});
  deny(before[0],blocked,{code:'unavailable',args:{...blocked.args,recordId:'other-record'}});
  const secondCommand=request(runs.get(route[route.indexOf(plan.stages[1])-1])[0],command,ids.get(plan.stages[1]));
  if(rule.method==='hearing') deny(before[0],secondCommand,{code:'worldConditionRequired'});

  const rejected=[];
  for(const [from,tail] of plan.refusals) {
    const refusal=tail.split(' ').at(-1);
    const [denied,oldDenied]=await coldPair(play(tail.split(' '),runs.get(from)).get(refusal));
    const s=recorded(denied);
    assert.equal(denied.view().evidence.find(({id})=>id===source.actions.find(x=>x.id===refusal).grant)?.kind,'claim');
    assert.equal(s[stageNames[1]],null);
    assert.equal(s[stageNames[0]]===null,from==='open');
    for(const id of [...plan.stages,'agree','send']) {
      const priorId=route[route.indexOf(id)-1];
      deny(denied,request(runs.get(priorId)[0],command,ids.get(id)));
      deny(oldDenied,request(runs.get(priorId)[1],oldCommand,id));
    }
    rejected.push([refusal,denied.view().revision]);
  }

  const expiry=[];
  for(const [i,id] of plan.stages.entries()) {
    const checkpoint=runs.get(route[route.indexOf(id)-1]);
    const valid=request(checkpoint[0],command,ids.get(id));
    const here=checkpoint[0].view().position;
    const [a,b]=source.edges.filter(({from})=>from===here).map(({to})=>to);
    const edge=(from,to)=>source.edges.find(edge=>edge.from===from&&edge.to===to).id;
    const lap=[edge(here,a),edge(a,here)], triangle=[edge(here,a),edge(a,b),edge(b,here)];
    for(const elapsed of [30,31]) {
      const delta=elapsed-checkpoint[0].view().elapsed;
      const detours=[...(delta%2?triangle:[]),...Array.from({length:Math.floor(delta/2)-(delta%2)},()=>lap).flat()];
      const pair=await coldPair(play(detours,checkpoint).get(detours.at(-1)));
      assert.equal(pair[0].view().elapsed,elapsed);
      const result=pair[0].submit({...valid,revision:pair[0].view().revision});
      assert(result.ok);
      const after=await cold(fresh,result.session);
      assert.equal(after.view().elapsed,elapsed+1);
      assert.equal(last(after).type,elapsed===30?plan.events[i]:'exhausted');
      assert.equal(Boolean(recorded(after)[stageNames[i]]),elapsed===30);
      assert.equal(after.view().phase,elapsed===30?'explore':'failed');
      assert.equal(after.view().consentReceipt,null);
      if(elapsed===31) {
        assert.deepEqual(evidence(after),evidence(pair[0]));
        assert.deepEqual(recorded(after),recorded(pair[0]));
      }
      const oldAfter=pair[1].submit(request(pair[1],oldCommand,id));
      assert(oldAfter.ok);
      assert.deepEqual(status(await cold(old,oldAfter.session)),status(after));
      expiry.push([id,elapsed,last(after).type]);
    }
  }

  const bad=JSON.parse(runs.get(plan.stages[1])[0].raw), record=bad.state.publicDisclosureState[rule.recordId][stageNames[1]];
  record.inputs[0].revision--;
  bad.state.history[record.revision-1].event.disclosure.inputs[0].revision--;
  await assert.rejects(fresh().loadSave(JSON.stringify(bad)),{code:'invalid-save-state'});
  const forgedConsent=JSON.parse(consented.raw), consent=forgedConsent.state.consentReceipt;
  consent.disclosureRevision--;
  forgedConsent.state.history.at(-1).event.disclosureRevision--;
  await assert.rejects(fresh().loadSave(JSON.stringify(forgedConsent)),{code:'invalid-save-state'});

  const {publicDisclosure:unused,...base}=publicDisclosureMappings[key];
  const plain={...base,actions:base.actions.map(([verb,id])=>[verb==='followPublicDisclosure'&&id==='do-choice'?'ask':
    stageNames.some(name=>id===rule[name].sourceAction)?'read':verb,id])};
  const variants=[plain];
  if(rule.method==='hearing') variants.push({...base,publicCorrection:true,actions:base.actions.map(([verb,id])=>[
    verb==='preparePublicDisclosure'?'reconcilePublicRecord':verb==='publishDisclosure'?'publishPublicCorrection':verb,id])});
  const spoofEvents=[];
  for(const variant of variants) {
    const comparison=compileCandidateComparison(original,key,ledger.rows[key],variant);
    const {fresh:spoofReader,binding}=fixture(comparison.pack,comparison.sourceMap);
    const fakeIds=bySource(comparison.sourceMap);
    const spoof=route.reduce((state,id)=>step(state,command,fakeIds.get(id)),await spoofReader().createRun(binding,7));
    assert.deepEqual(ending(await cold(spoofReader,spoof)),[11,100,'agree']);
    assert(!snapshot(spoof).publicDisclosureState);
    spoofEvents.push(snapshot(spoof).history[recorded(saved[0]).publish.revision-1].event.type);
    await assert.rejects(fresh().loadSave(spoof.raw),{code:'pack-not-registered'});
    const spoofed=JSON.parse(spoof.raw);
    spoofed.binding=saved[0].binding;
    spoofed.state.publicDisclosureState=snapshot(saved[0]).publicDisclosureState;
    await assert.rejects(fresh().loadSave(JSON.stringify(spoofed)),{code:'invalid-save-state'});
    const mixed=structuredClone(comparison.pack);
    mixed.world.publicDisclosure=rule;
    mixed.world.negotiation.offers[0].publicDisclosure=rule.recordId;
    const fixtureMixed=fixture(mixed,comparison.sourceMap);
    await assert.rejects(fixtureMixed.fresh().createRun(fixtureMixed.binding,7),{code:'invalid-pack'});
  }
  assert.deepEqual(spoofEvents,rule.method==='hearing'?['researched','public-record-corrected']:['researched']);
  const repeatedSource=structuredClone(pack);
  repeatedSource.world.publicDisclosure[stageNames[0]].inputs[1].source=
    rule[stageNames[0]].inputs[0].source;
  const repeated=fixture(repeatedSource,map);
  await assert.rejects(repeated.fresh().createRun(repeated.binding,7),{code:'invalid-pack'});

  return {row:key,binding:row.binding,sourceMapSha256:row.sourceMapSha256,stages,rejected,expiry,spoofEvents,
    baseline:ending(saved[0]),alternate:ending(alternate.get('send')[0])};
}

const {createSlot,createPartialSlot,slotKey,partialSlotKey}=await from(root,'tools/unified/slots.mjs');
const {slotKey:oldSlot,partialSlotKey:oldPartialSlot}=await from(priorRoot,'tools/unified/slots.mjs');
const {openPartialDirectory}=await from(root,'tools/unified/directory.mjs');
const {openPartialDirectory:oldPartialDirectory}=await from(priorRoot,'tools/unified/directory.mjs');
const [partial,oldPartial]=await Promise.all([openPartialDirectory(read),oldPartialDirectory(prior.read)]);
assert.deepEqual([prior.directory.rows.size,directory.rows.size,oldPartial.cases.size,partial.cases.size],[52,55,2,2]);
assert.deepEqual([...directory.rows.keys()].filter(id=>!prior.directory.rows.has(id)).sort(),Object.keys(plans).sort());
for(const [id,oldRow] of prior.directory.rows) {
  const row=directory.rows.get(id);
  assert.deepEqual({...row,runtimeSha256:null},{...oldRow,runtimeSha256:null},id);
  assert.equal(slotKey(row),oldSlot(oldRow));
  assert.deepEqual(await read(row.binding.path),await prior.read(oldRow.binding.path));
  assert.deepEqual(await read(row.sourceMap),await prior.read(oldRow.sourceMap));
}
for(const [id,oldReference] of oldPartial.cases) {
  const reference=partial.cases.get(id);
  assert.deepEqual({...reference,runtimeSha256:null},{...oldReference,runtimeSha256:null},id);
  assert.equal(partialSlotKey(reference),oldPartialSlot(oldReference));
  assert.deepEqual(await read(reference.binding.path),await prior.read(oldReference.binding.path));
  assert.deepEqual(await read(reference.sourceMap),await prior.read(oldReference.sourceMap));
}
async function resumeSlot(open,entry,key,consumer,oldSession) {
  const storage={
    getItem(name) { assert.equal(name,key); return oldSession.raw; },
    setItem() { assert.fail('Resume must not write a save'); },
  };
  const locks={request:(_key,_options,run)=>run()};
  const resumed=await open(entry,{storage,consumer,locks}).resume();
  assert.equal(resumed.raw,oldSession.raw);
  assert.deepEqual(resumed.view(),oldSession.view());
  assert.deepEqual(resumed.reviewField(),oldSession.reviewField());
  return resumed;
}
const preserved=[];
for(const [row,source,lastType] of [
  ['reform.r11','do-public','public-record-corrected'],
  ['triumph.r06','act_witness_flag_return','signed'],
  ['uprising.r05','do-sign','signed'],
  ['cult.r06','do-cut','summoning-source-cut'],
  ['war.r07','personal-confirm','agreed'],
]) {
  const route=primaryRoutes[row], stop=route.indexOf(source);
  assert(stop>=0,row+' '+source);
  const {session}=await execute(prior,prior.directory.rows.get(row),route.slice(0,stop+1));
  const entry=directory.rows.get(row);
  const resumed=await resumeSlot(createSlot,entry,slotKey(entry),directory.consumer,session);
  assert.equal(last(resumed).type,lastType);
  preserved.push([row,sha(resumed.raw)]);
}
for(const [id,ref] of oldPartial.cases) {
  const session=await oldPartial.consumer().createRun(ref.binding,ref.seed);
  const first=session.view().actions.find(action=>action.enabled&&!action.id.startsWith('move:'));
  const entry=partial.cases.get(id);
  const active=step(session,command,first.id);
  const resumed=await resumeSlot(createPartialSlot,entry,partialSlotKey(entry),partial.consumer,active);
  await assert.rejects(directory.consumer().loadSave(resumed.raw),{code:'pack-not-registered'});
  preserved.push([id,sha(resumed.raw)]);
}

const correctionRoute=primaryRoutes['reform.r11'].flatMap(id=>id==='go-1-2'?['go-1-0','go-0-2']:[id]);
const previousCorrection=(await execute(prior,prior.directory.rows.get('reform.r11'),correctionRoute)).session;
const correction=await cold(directory.consumer,previousCorrection);
assert.deepEqual(ending(correction),[12,98,'agree']);
assert.deepEqual(snapshot(correction).history.filter(({event})=>event.type.startsWith('public-record-'))
  .map(({event})=>event.type),['public-record-reconciled','public-record-corrected']);

const result=[];
for(const [key,plan] of Object.entries(plans)) result.push(await verifyCase(key,plan));
console.log(json({rows:55,partial:2,preserved,runtimeSha256:directory.catalog.runtimeSha256,cases:result}));
