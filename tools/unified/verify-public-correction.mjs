import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {publicCorrectionMappings} from '../story-migration/public-correction-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {alternateRoutes,primaryRoutes} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,priorRoot,legacyRoot,data]=process.argv.slice(2);
assert(root&&priorRoot&&legacyRoot&&data,
  'Usage: node tools/unified/verify-public-correction.mjs BUILD_49 BUILD_47 LEGACY_READER_ROOT CANDIDATE_DATA');
const from=(directory,path)=>import(pathToFileURL(resolve(directory,path)));
const [build,prior]=await Promise.all([loadBuild(resolve(root)),loadBuild(resolve(priorRoot))]);
const {directory,buildV03Command:command,read}=build;
const {createFixedCaseConsumer:legacyConsumer}=await from(legacyRoot,'tools/fixed-case/consumer.mjs');
const {createFixedCaseConsumer:worldConsumer,readerVersionForPack}=await from(root,'tools/unified/consumer-core.mjs');
const {buildV03Command:legacyCommand}=await from(legacyRoot,'dist/v03-adapter.mjs');
const ledger=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url)));
const plans={
  'triumph.r09':{
    reconcile:'act_reconcile_rosters',publish:'act_publish_correction',identity:'act_identify_hero',offer:'act_confirm_correction_hero',
    send:'act_repatriate_hero',missing:'act_inspect_war_report',counts:[16,8,16],main:[13,14,15,16,92],
    inputs:[[3,4,6,7],[3,4,6,7,13]],ending:'act_confirm_correction_hero',
    loops:[['e-scribe-archive','e-archive-scribe'],['act_ask_roster_conflict']],
  },
  'reform.r11':{
    reconcile:'do-hearing',publish:'do-public',identity:'identify',offer:'agree',send:'send',missing:'do-clock',
    counts:[11,6,9],main:[9,10,11,12,100],inputs:[[5,2],[9]],ending:'agree',
    loops:[['go-2-0','go-0-2'],['go-2-0','go-0-1','go-1-2']],
  },
};

const last=session=>snapshot(session).history.at(-1).event;
const status=({revision,elapsed,position,phase})=>[revision,elapsed,position,phase];
const evidence=session=>session.view().evidence.map(({id,kind})=>[id,kind]);
const state=session=>snapshot(session).publicCorrectionState;
const pointer=(object,path)=>path.slice(1).split('/').reduce((value,key)=>value?.[key],object);
const bySource=map=>new Map([...pointers(map)].map(([id,p])=>[p.id,id]));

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
  const resumed=await fresh().loadSave(session.raw);
  assert.equal(resumed.raw,session.raw);
  assert.deepEqual(resumed.view(),session.view());
  assert.deepEqual(resumed.reviewField(),session.reviewField());
  return resumed;
}
function archived(session,revision,score,ending) {
  const v=session.view(), report=v.report;
  const result=[v.revision,v.elapsed,v.phase,report?.score??report?.breakdown.total,report?.endingId];
  assert.deepEqual(result,[revision,revision-1,'complete',score,ending]);
}

async function verifyCase(key,plan) {
  const row=directory.rows.get(key), map=await directory.sourceMap(row), ids=bySource(map);
  const original=await readFile(join(data,map.source.file)), source=JSON.parse(original);
  const bytes=await read(row.binding.path), pack=JSON.parse(bytes), rule=pack.world.publicCorrection;
  const {reconcile,publish,identity,offer,send,missing,main,ending}=plan;
  const [reconcileRev,publishRev,consentRev,archiveRev,score]=main;
  const fresh=directory.consumer;
  const oldBinding={contract:'legacy-v03',readerVersion:'1',bundleSha256:null,caseId:source.id,
    configId:source.configId,packVersion:source.version,packSha256:sha(original),path:map.source.file};
  const old=()=>legacyConsumer({manifest:[oldBinding],readPack:()=>original});
  assert.equal(map.source.sha256,oldBinding.packSha256);
  assert.equal(oldBinding.packSha256,ledger.rows[key].candidate.sha256);
  assert.equal(sha(bytes),row.binding.packSha256);
  assert.equal(row.binding.readerVersion,'unified-2');
  assert.deepEqual([Object.keys(map.actions).length,Object.keys(map.edges).length,pack.story.nodes.length],plan.counts);
  for(const [i,action] of source.actions.entries()) assert.equal(map.actions[ids.get(action.id)].path,'/actions/'+i);
  for(const [i,edge] of source.edges.entries()) assert.equal(map.edges[ids.get(edge.id)].path,'/edges/'+i);
  for(const [name,id] of [['reconcile',reconcile],['publish',publish]]) {
    const action=source.actions.find(action=>action.id===id), step=rule[name], witness=map.actions[ids.get(id)];
    assert.equal(pointer(source,witness.recordId),rule.recordId);
    assert.deepEqual([step.at,step.target,step.category,step.cost,step.resultFact,step.resultSource,step.excludes],
      ['at','target','category','cost','result','resultSource','excludes'].map(field=>
        witness[field]?pointer(source,witness[field]):[]));
    assert.equal(step.resultSource,source.evidence.find(fact=>fact.id===action.grant).source);
    assert.deepEqual(step.inputs.map(input=>input.fact),action.requires);
    assert.deepEqual(witness.inputs.map(({actionId,requires,grant,source:origin})=>[
      actionId,pointer(source,requires),pointer(source,grant),pointer(source,origin),
    ]),step.inputs.map(({actionId,fact,source})=>[actionId,fact,fact,source]));
  }

  const start=await fresh().createRun(row.binding,7), oldStart=await old().createRun(oldBinding,7);
  function play(route,pair=[start,oldStart]) {
    let [world,legacy]=pair;
    const stages=new Map();
    for(const id of route) {
      world=step(world,command,ids.get(id));
      legacy=step(legacy,legacyCommand,id);
      assert.deepEqual(status(world.view()),status(legacy.view()),id);
      assert.deepEqual(evidence(world),evidence(legacy),id);
      stages.set(id,[world,legacy]);
    }
    return stages;
  }
  const coldPair=pair=>Promise.all([cold(fresh,pair[0]),cold(old,pair[1])]);
  const route=primaryRoutes[key], runs=play(route), prep=route.slice(0,route.indexOf(reconcile));
  const before=runs.get(prep.at(-1)), checked=await coldPair(runs.get(reconcile));
  const posted=await coldPair(runs.get(publish)), consented=await coldPair(runs.get(offer));
  const finished=await coldPair(runs.get(send));
  for(const complete of finished) archived(complete,archiveRev,score,ending);
  assert.equal(last(finished[0]).type,'returned');
  assert.equal(posted[0].view().consentReceipt,null);
  assert.equal(consented[0].view().report,null);
  assert.equal(consented[0].view().consentReceipt.publicCorrectionRevision,publishRev);
  assert.equal(last(consented[0]).publicCorrectionRevision,publishRev);
  for(const [name,pair,revision,index,eventType] of [
    ['reconcile',checked,reconcileRev,0,'public-record-reconciled'],['publish',posted,publishRev,1,'public-record-corrected'],
  ]) {
    const result=state(pair[0])[name], declaration=rule[name];
    assert.deepEqual(result,{
      recordId:rule.recordId,at:declaration.at,target:declaration.target,resultFact:declaration.resultFact,
      resultSource:declaration.resultSource,revision,
      inputs:declaration.inputs.map((input,i)=>({...input,revision:plan.inputs[index][i]})),
      ...(index?{reconcileRevision:reconcileRev}:{}),
    });
    assert.deepEqual(last(pair[0]),{type:eventType,target:result.target,variant:result.recordId,at:result.at,
      correction:result,facts:[result.resultFact]});
    assert.deepEqual(snapshot(pair[0]).inventory,snapshot(before[0]).inventory);
  }
  const alternate=play(alternateRoutes[key]);
  for(const id of [reconcile,publish]) {
    for(const run of await coldPair(alternate.get(id))) assert.equal(run.view().identity.confirmed,false);
  }
  for(const run of await coldPair(alternate.get(send))) archived(run,archiveRev,score,ending);
  deny(before[0],command,ids.get(publish),{template:checked[0],code:'worldConditionRequired'});
  deny(before[1],legacyCommand,publish,{template:checked[1],code:'evidenceRequired'});
  const missingStages=play(prep.filter(id=>id!==missing));
  const [missingWorld,missingOld]=[...missingStages.values()].at(-1);
  deny(missingWorld,command,ids.get(reconcile),{template:before[0],code:'worldConditionRequired'});
  deny(missingOld,legacyCommand,reconcile,{template:before[1],code:'evidenceRequired'});
  deny(checked[0],command,ids.get(publish),{args:{targetId:rule.reconcile.target===rule.publish.target?
    source.identityRule.suspectId:rule.reconcile.target}});
  if(rule.reconcile.target!==rule.publish.target) {
    deny(checked[0],command,ids.get(publish).replace(rule.publish.target,rule.reconcile.target),
      {args:{targetId:rule.reconcile.target,recordId:rule.recordId}});
  }
  deny(checked[0],command,ids.get(publish),{args:{recordId:'wrong-record'}});
  deny(checked[0],command,ids.get(offer),{template:posted[0]});
  deny(checked[1],legacyCommand,offer,{template:posted[1],code:'evidenceRequired'});
  deny(checked[0],command,ids.get(reconcile),{code:'alreadyDone'});
  deny(posted[0],command,ids.get(publish),{code:'alreadyDone'});
  deny(posted[0],command,ids.get(send),{template:consented[0]});
  deny(posted[1],legacyCommand,send,{template:consented[1]});
  deny(consented[0],command,ids.get(send),{args:{targetId:'wrong-recipient'}});

  const refused=[];
  function cannotConsent(pair) {
    for(const [id,template] of [[offer,posted],[send,consented]]) {
      deny(pair[0],command,ids.get(id),{template:template[0]});
      deny(pair[1],legacyCommand,id,{template:template[1]});
    }
  }
  if(key==='triumph.r09') {
    const unposted='act_urge_unposted_hero', incomplete='act_urge_leave_incomplete';
    const withheld=await coldPair(play([unposted],checked).get(unposted));
    cannotConsent(withheld);
    assert.equal(state(withheld[0]).reconcile.revision,13);
    assert(withheld[0].view().actions.some(action=>action.id===ids.get(publish)&&action.enabled));
    const afterRepair=await coldPair(play([publish,offer,send],withheld).get(send));
    for(const run of afterRepair) archived(run,17,90,ending);
    const short=['act_inspect_errata_handwriting','e-scribe-archive','act_inspect_field_roster','e-archive-clinic',
      'e-clinic-court','act_inspect_eulogy_seal','e-court-scribe',identity,'act_talk_hero',incomplete];
    const incompletePair=await coldPair(play(short).get(incomplete));
    cannotConsent(incompletePair);
    deny(incompletePair[0],command,ids.get(reconcile),{template:before[0],code:'worldConditionRequired'});
    const filled=['e-scribe-archive','act_inspect_war_report','e-archive-clinic','act_inspect_clinic_register',
      'act_inspect_bereaved_verify','e-clinic-court','e-court-scribe',reconcile,publish,offer,send];
    const afterFilling=await coldPair(play(filled,incompletePair).get(send));
    for(const run of afterFilling) archived(run,21,82,ending);
    refused.push({source:unposted,after:withheld[0].view().revision,recovered:17},
      {source:incomplete,after:incompletePair[0].view().revision,recovered:21});
  } else {
    const id='do-refusal0', rejected=await coldPair(play([id],checked).get(id));
    assert.equal(last(rejected[0]).type,'refused');
    assert.equal(state(rejected[0]).publish,null);
    assert.equal(state(rejected[0]).reconcile.revision,9);
    assert(!rejected[0].view().actions.some(action=>action.id===ids.get(publish)&&action.enabled));
    deny(rejected[0],command,ids.get(publish),{template:checked[0]});
    deny(rejected[1],legacyCommand,publish,{template:checked[1]});
    cannotConsent(rejected);
    refused.push({source:id,after:rejected[0].view().revision,recovered:null});
  }

  for(const [pair,tamper] of [
    [checked,s=>{s.publicCorrectionState.reconcile.inputs[0].revision++;s.history.at(-1).event.correction.inputs[0].revision++;}],
    [posted,s=>{s.publicCorrectionState.publish.reconcileRevision--;s.history.at(-1).event.correction.reconcileRevision--;}],
    [consented,s=>{s.consentReceipt.publicCorrectionRevision--;s.history.at(-1).event.publicCorrectionRevision--;}],
  ]) {
    const altered=JSON.parse(pair[0].raw);
    tamper(altered.state);
    await assert.rejects(fresh().loadSave(JSON.stringify(altered)),{code:'invalid-save-state'});
  }

  const {publicCorrection:unused,...mapping}=publicCorrectionMappings[key];
  const fake=compileCandidateComparison(original,key,ledger.rows[key],{...mapping,
    actions:mapping.actions.map(([verb,id])=>[id===reconcile||id===publish?
      source.actions.find(action=>action.id===id).category==='talk'?'ask':'read':verb,id]),
  });
  function fixture(pack,sourceMap=map,readerVersion=readerVersionForPack(pack)) {
    const contents=Buffer.from(json(pack)), packSha256=sha(contents);
    const binding={...row.binding,readerVersion,packSha256,bundleSha256:digest({packSha256,sourceMap})};
    return {binding,reader:worldConsumer({manifest:[binding],readPack:()=>contents,sha256:sha})};
  }
  const plain=fixture(fake.pack,fake.sourceMap), plainIds=bySource(fake.sourceMap);
  let compared=await plain.reader.createRun(plain.binding,7);
  for(const id of route.slice(0,-2)) compared=step(compared,command,plainIds.get(id));
  assert.equal(last(compared).type,'researched');
  assert(last(compared).facts.includes(rule.publish.resultFact));
  assert.equal(state(compared),undefined);
  const plainConsent=step(compared,command,plainIds.get(offer));
  archived(step(plainConsent,command,plainIds.get(send)),archiveRev,score,ending);
  const relabeled=JSON.parse(compared.raw);
  relabeled.binding=JSON.parse(posted[0].raw).binding;
  await assert.rejects(fresh().loadSave(JSON.stringify(relabeled)),{code:'invalid-save-state'});
  fake.pack.world.publicCorrection=rule;
  fake.pack.world.negotiation.offers[0].publicCorrection=rule.recordId;
  const collision=fixture(fake.pack);
  await assert.rejects(collision.reader.createRun(collision.binding,7),{code:'invalid-pack'});
  const missingTarget=structuredClone(pack);
  delete missingTarget.world.publicCorrection.publish.target;
  delete missingTarget.world.publicCorrection.publish.at;
  const incompletePack=fixture(missingTarget);
  await assert.rejects(incompletePack.reader.createRun(incompletePack.binding,7),{code:'invalid-pack'});
  const wrongReader=fixture(pack,map,'unified-1');
  await assert.rejects(wrongReader.reader.createRun(wrongReader.binding,7),{code:'pack-reader-mismatch'});

  const expiry=[];
  for(const [id,pair,name] of [[reconcile,before,'reconcile'],[publish,checked,'publish']]) {
    for(const time of [30,31]) {
      const remaining=time-pair[0].view().elapsed, [even,odd]=plan.loops;
      const extra=remaining%2?odd:[];
      const padding=[...extra,...Array.from({length:(remaining-extra.length)/2},()=>even).flat()];
      const padded=await coldPair(play(padding,pair).get(padding.at(-1)));
      assert.equal(padded[0].view().elapsed,time);
      const [world,legacy]=await coldPair(play([id],padded).get(id));
      assert.equal(world.view().elapsed,time+1);
      if(time===31) {
        assert.equal(world.view().phase,'failed');
        assert.equal(last(world).type,'exhausted');
        assert.equal(state(world)[name],null);
        assert(!world.view().evidence.some(fact=>fact.id===rule[name].resultFact));
        assert.equal(world.view().consentReceipt,null);
        assert.equal(legacy.view().report,null);
      } else {
        assert.equal(world.view().phase,'explore');
        assert.equal(state(world)[name].revision,world.view().revision);
      }
      expiry.push({action:id,from:time,phase:world.view().phase});
    }
  }
  return {row:key,binding:row.binding,sourceMapSha256:row.sourceMapSha256,
    correction:state(posted[0]),refused,expiry,final:sha(finished[0].raw)};
}

assert.deepEqual([prior.directory.rows.size,directory.rows.size],[47,49]);
assert.deepEqual([...directory.rows.keys()].filter(key=>!prior.directory.rows.has(key)).sort(),Object.keys(plans).sort());
for(const [key,previous] of prior.directory.rows) {
  const row=directory.rows.get(key);
  assert.deepEqual(row.binding,previous.binding);
  assert.equal(row.sourceMapSha256,previous.sourceMapSha256);
  assert.deepEqual(await read(row.binding.path),await prior.read(previous.binding.path));
  assert.deepEqual(await read(row.sourceMap),await prior.read(previous.sourceMap));
}
const fixed='uprising.r05', route=primaryRoutes[fixed];
const activity=await execute(prior,prior.directory.rows.get(fixed),route.slice(0,-2));
const baselineArchive=await execute(prior,prior.directory.rows.get(fixed),route);
let resumed=await cold(directory.consumer,activity.session);
assert.equal(resumed.binding.readerVersion,'unified-1');
assert.equal(resumed.view().undertakingReceipt.revision,9);
for(const {command:issued} of baselineArchive.steps.slice(-2)) resumed=step(resumed,command,issued.actionId);
assert.equal((await cold(directory.consumer,resumed)).raw,baselineArchive.session.raw);

const cases=await Promise.all(Object.entries(plans).map(([key,plan])=>verifyCase(key,plan)));
console.log(json({directory:[47,49],preserved:47,legacyUnified:{row:fixed,activity:sha(activity.session.raw),archive:sha(resumed.raw)},cases}));
