import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {summoningSourceMappings} from '../story-migration/summoning-source-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {alternateRoutes,primaryRoutes} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baselineRoot,legacyRoot,data]=process.argv.slice(2);
assert(root&&baselineRoot&&legacyRoot&&data,
  'Usage: node tools/unified/verify-summoning-source.mjs BUILD_51 BUILD_49 LEGACY_READER_ROOT CANDIDATE_DATA');
const from=(directory,path)=>import(pathToFileURL(resolve(directory,path)));
const [build,prior]=await Promise.all([loadBuild(resolve(root)),loadBuild(resolve(baselineRoot))]);
const {directory,buildV03Command:command,read}=build;
const {createFixedCaseConsumer:legacyConsumer}=await from(legacyRoot,'tools/fixed-case/consumer.mjs');
const {createFixedCaseConsumer:worldConsumer,readerVersionForPack}=await from(root,'tools/unified/consumer-core.mjs');
const {buildV03Command:legacyCommand}=await from(legacyRoot,'dist/v03-adapter.mjs');
const ledger=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url)));
const plans={
  'cult.r06':{revisions:{cut:9,verify:10,halt:12},terms:{cut:[5],verify:[9],halt:[9]},end:[15,94],
    alternate:{cut:9,halt:11,verify:13}},
  'cult.r11':{revisions:{protect:10,cut:11},terms:{protect:[5],cut:[10,9]},end:[13,98],alternate:{protect:7,cut:9}},
};
const last=session=>snapshot(session).history.at(-1).event;
const state=session=>snapshot(session).summoningSourceState;
const position=({revision,elapsed,position,phase})=>[revision,elapsed,position,phase];
const evidence=session=>session.view().evidence.map(({id,kind})=>[id,kind]);
const score=report=>report?.score??report?.breakdown?.total;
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
function archived(session,[revision,points]) {
  const v=session.view();
  assert.deepEqual([v.revision,v.elapsed,v.phase,score(v.report),v.report.endingId],[revision,revision-1,'complete',points,'agree']);
}

async function verifyCase(key,plan) {
  const row=directory.rows.get(key), map=await directory.sourceMap(row), ids=bySource(map);
  const original=await readFile(join(data,map.source.file)), source=JSON.parse(original);
  const bytes=await read(row.binding.path), pack=JSON.parse(bytes), rule=pack.world.summoningSource;
  const oldBinding={contract:'legacy-v03',readerVersion:'1',bundleSha256:null,caseId:source.id,
    configId:source.configId,packVersion:source.version,packSha256:sha(original),path:map.source.file};
  assert.equal(map.source.sha256,oldBinding.packSha256);
  assert.equal(oldBinding.packSha256,ledger.rows[key].candidate.sha256);
  assert.equal(sha(bytes),row.binding.packSha256);
  assert.equal(row.binding.readerVersion,'unified-3');
  assert.deepEqual([Object.keys(map.actions).length,Object.keys(map.edges).length,pack.story.nodes.length],[12,6,10]);
  for(const [i,action] of source.actions.entries()) assert.equal(map.actions[ids.get(action.id)].path,'/actions/'+i);
  for(const [i,edge] of source.edges.entries()) assert.equal(map.edges[ids.get(edge.id)].path,'/edges/'+i);
  const declarations=[...(rule.protection?[rule.protection]:[]),rule.cut,...rule.checks];
  for(const spec of declarations) {
    const witness=map.actions[ids.get(spec.sourceAction)];
    assert.equal(pointer(pack,witness.worldRule),spec);
    assert.deepEqual([spec.sourceAction,spec.at,spec.target,spec.cost,spec.resultFact,spec.excludes,spec.target],
      ['sourceAction','at','target','cost','result','excludes','resultSource'].map(field=>pointer(source,witness[field])));
    assert.deepEqual(witness.inputs.map(({actionId,requires,grant,source:origin})=>[
      actionId,pointer(source,requires),pointer(source,grant),pointer(source,origin),
    ]),spec.inputs.map(({actionId,fact,source})=>[actionId,fact,fact,source]));
  }

  const fresh=directory.consumer, old=()=>legacyConsumer({manifest:[oldBinding],readPack:()=>original});
  const start=await fresh().createRun(row.binding,7), oldStart=await old().createRun(oldBinding,7);
  const instanceKey=state(start).instanceKey;
  const {contract,caseId,configId,packVersion,packSha256,readerVersion,bundleSha256}=row.binding;
  assert.deepEqual(JSON.parse(instanceKey),[contract,caseId,configId,packVersion,packSha256,readerVersion,bundleSha256,
    rule.cut.at,rule.cut.target]);
  assert.deepEqual(state(start),{instanceKey,mode:'active',records:{}});
  function play(route,pair=[start,oldStart]) {
    let [world,legacy]=pair;
    const after=new Map(), before=new Map();
    for(const id of route) {
      before.set(id,[world,legacy]);
      world=step(world,command,ids.get(id));
      legacy=step(legacy,legacyCommand,id);
      assert.deepEqual(position(world.view()),position(legacy.view()),id);
      assert.deepEqual(evidence(world),evidence(legacy),id);
      after.set(id,[world,legacy]);
    }
    return {before,after};
  }
  const coldPair=pair=>Promise.all([cold(fresh,pair[0]),cold(old,pair[1])]);
  const route=primaryRoutes[key], main=play(route), alternate=play(alternateRoutes[key]);
  const beforeCut=await coldPair(main.before.get('do-cut')), afterCut=await coldPair(main.after.get('do-cut'));
  assert.equal(state(beforeCut[0]).mode,'active');
  assert.equal(state(afterCut[0]).mode,'disconnected');
  const live=await coldPair(main.before.get('agree')), consent=await coldPair(main.after.get('agree'));
  function denyPair(pair,id,template,code) {
    deny(pair[0],command,ids.get(id),{template:template?.[0],code});
    deny(pair[1],legacyCommand,id,{template:template?.[1]});
  }
  denyPair(live,'send',consent);
  assert.equal(consent[0].view().report,null);
  assert.deepEqual([consent[0].view().consentReceipt.sourceCutRevision,last(consent[0]).sourceCutRevision],
    [plan.revisions.cut,plan.revisions.cut]);
  for(const run of [main,alternate]) for(const session of await coldPair(run.after.get('send'))) archived(session,plan.end);
  for(const spec of declarations) {
    const {sourceAction,at,target,resultFact,inputs}=spec;
    const [world]=await coldPair(main.after.get(sourceAction));
    const expected={instanceKey,sourceAction,at,target,resultFact,revision:plan.revisions[resultFact],
      inputs:inputs.map((input,i)=>({...input,revision:plan.terms[resultFact][i]}))};
    assert.deepEqual(state(world).records[resultFact],expected);
    const type=resultFact==='cut'?'summoning-source-cut':resultFact==='protect'?'source-protection-confirmed':'summoning-source-verified';
    assert.deepEqual(last(world),{type,target,variant:resultFact,at,sourceRecord:expected,facts:[resultFact]});
    const previous=main.before.get(sourceAction)[0];
    for(const field of ['actorPositions','inventory','verified','people']) assert.deepEqual(snapshot(world)[field],snapshot(previous)[field]);
    assert.equal(world.view().consentReceipt,null);
    const [otherOrder]=await coldPair(alternate.after.get(sourceAction));
    assert.equal(state(otherOrder).records[resultFact].revision,plan.alternate[resultFact]);
    if(rule.protection) assert.equal(otherOrder.view().identity.confirmed,false);
    deny(world,command,ids.get(sourceAction),{code:'alreadyDone'});
  }
  const wrongLocation=step(beforeCut[0],command,ids.get('go-2-0'));
  deny(wrongLocation,command,ids.get('do-cut'),{template:beforeCut[0],code:'unavailable'});
  deny(beforeCut[0],command,ids.get('do-cut'),{args:{targetId:'subject'},code:'unavailable'});
  const cutView=beforeCut[0].view(), cutCommand=command(cutView,choose(cutView,new Map(),ids.get('do-cut')));
  const stale=beforeCut[0].submit({...cutCommand,revision:cutView.revision-1});
  assert.equal(stale.ok,false);
  assert.equal(stale.reason.code,'staleRevision');
  assert.equal(stale.session,undefined);
  deny(consent[0],command,ids.get('send'),{args:{targetId:'point-site2-3'},code:'unavailable'});

  const preparatoryRoute=route.slice(0,route.indexOf('do-cut'));
  const missing=rule.protection?['do-safe','do-protect']:['do-altar'];
  for(const id of missing) {
    const pair=play(preparatoryRoute.filter(other=>other!==id)).after;
    denyPair([...pair.values()].at(-1),'do-cut',beforeCut,'worldConditionRequired');
  }
  let refusal;
  if(rule.protection) {
    const noCommand=play(preparatoryRoute.filter(id=>id!=='do-command'&&id!=='do-protect')).after.get('do-safe');
    denyPair(noCommand,'do-protect',beforeCut,'worldConditionRequired');
    const retained=await coldPair(play(['go-2-1','go-1-2'],beforeCut).after.get('go-1-2'));
    assert.equal(retained[0].view().revision,12);
    assert.deepEqual(state(retained[0]),state(beforeCut[0]));
    assert.equal(last(play(['do-cut'],retained).after.get('do-cut')[0]).type,'summoning-source-cut');
    refusal=await coldPair(play(['go-2-1','go-1-2','do-refusal0'],retained).after.get('do-refusal0'));
    assert.equal(refusal[0].view().revision,15);
    assert.deepEqual(state(refusal[0]).records.protect,state(beforeCut[0]).records.protect);
    assert(evidence(refusal[0]).some(([id,kind])=>id==='protect'&&kind==='fact'));
  } else {
    for(const order of [main,alternate]) {
      const first=order===main?'do-verify':'go-1-2';
      const partial=await coldPair(order.after.get(first));
      assert.deepEqual(Object.keys(state(partial[0]).records),['cut',order===main?'verify':'halt']);
      denyPair(partial,'agree',live);
      assert(!partial[0].view().consentReceipt);
    }
    refusal=await coldPair(play(['do-refusal0'],beforeCut).after.get('do-refusal0'));
  }
  assert.deepEqual(last(refusal[0]),{type:'refused',target:'subject',facts:['refusal0']});
  assert.equal(state(refusal[0]).mode,'active');
  denyPair(refusal,'do-cut',beforeCut);
  denyPair(refusal,'agree',live);
  denyPair(refusal,'send',consent);

  const other=key==='cult.r06'?'cult.r11':'cult.r06';
  const otherNode=directory.rows.get(other);
  const otherStart=await fresh().createRun(otherNode.binding,7);
  assert.notEqual(state(otherStart).instanceKey,instanceKey);
  assert.deepEqual(JSON.parse(state(otherStart).instanceKey).slice(-2),[rule.cut.at,rule.cut.target]);
  deny(beforeCut[0],command,ids.get('do-cut'),{args:{sourceInstanceKey:state(otherStart).instanceKey},code:'unavailable'});
  for(const mutate of [
    s=>{s.summoningSourceState.instanceKey=state(otherStart).instanceKey;},
    s=>{s.summoningSourceState.records.cut.inputs[0].revision++;s.history.at(-1).event.sourceRecord.inputs[0].revision++;},
  ]) {
    const forged=JSON.parse(afterCut[0].raw);
    mutate(forged.state);
    await assert.rejects(fresh().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
  }
  const wrongConsent=JSON.parse(consent[0].raw);
  wrongConsent.state.consentReceipt.sourceCutRevision--;
  wrongConsent.state.history.at(-1).event.sourceCutRevision--;
  await assert.rejects(fresh().loadSave(JSON.stringify(wrongConsent)),{code:'invalid-save-state'});

  const {summoningSource:unused,...mapping}=summoningSourceMappings[key];
  const ordinary=compileCandidateComparison(original,key,ledger.rows[key],{...mapping,
    actions:mapping.actions.map(([verb,id])=>[declarations.some(spec=>spec.sourceAction===id)?'read':verb,id]),
  });
  function fixture(pack,sourceMap,version=readerVersionForPack(pack)) {
    const bytes=Buffer.from(json(pack)), packSha256=sha(bytes);
    const binding={...row.binding,readerVersion:version,packSha256,bundleSha256:digest({packSha256,sourceMap})};
    return {binding,reader:worldConsumer({manifest:[binding],readPack:()=>bytes,sha256:sha})};
  }
  const plain=fixture(ordinary.pack,ordinary.sourceMap), plainIds=bySource(ordinary.sourceMap);
  let readOnly=await plain.reader.createRun(plain.binding,7);
  for(const id of route) {
    readOnly=step(readOnly,command,plainIds.get(id));
    if(id==='do-cut'||id==='do-protect') {
      assert.equal(last(readOnly).type,'researched');
      assert(last(readOnly).facts.includes(id.slice(3)));
      assert.equal(state(readOnly),undefined);
      const relabeled=JSON.parse(readOnly.raw);
      relabeled.binding=JSON.parse(afterCut[0].raw).binding;
      await assert.rejects(fresh().loadSave(JSON.stringify(relabeled)),{code:'invalid-save-state'});
    }
  }
  archived(readOnly,plan.end);
  ordinary.pack.world.summoningSource=rule;
  ordinary.pack.world.negotiation.offers[0].summoningSource=true;
  const collision=fixture(ordinary.pack,ordinary.sourceMap);
  await assert.rejects(collision.reader.createRun(collision.binding,7),{code:'invalid-pack'});
  const wrongReader=fixture(pack,map,'unified-1');
  await assert.rejects(wrongReader.reader.createRun(wrongReader.binding,7),{code:'pack-reader-mismatch'});

  const expiry=[];
  for(const spec of declarations) for(const time of [30,31]) {
    const {sourceAction:id,at,resultFact}=spec, pair=main.before.get(id);
    const remaining=time-pair[0].view().elapsed, other=at==='site2'?'site1':'site2';
    const move=(from,to)=>'go-'+from.at(-1)+'-'+to.at(-1);
    const two=[move(at,other),move(other,at)], three=[move(at,'site0'),move('site0',other),move(other,at)];
    const extra=remaining%2?three:[];
    const padding=[...extra,...Array.from({length:(remaining-extra.length)/2},()=>two).flat()];
    const padded=await coldPair(play(padding,pair).after.get(padding.at(-1)));
    assert.equal(padded[0].view().elapsed,time);
    const [world,legacy]=await coldPair(play([id],padded).after.get(id));
    assert.equal(world.view().elapsed,time+1);
    if(time===31) {
      assert.equal(world.view().phase,'failed');
      assert.equal(last(world).type,'exhausted');
      assert.deepEqual(state(world),state(padded[0]));
      assert(!world.view().evidence.some(fact=>fact.id===resultFact));
      assert.equal(world.view().consentReceipt,null);
      assert.equal(legacy.view().report,null);
    } else {
      assert.equal(world.view().phase,'explore');
      assert.equal(state(world).records[resultFact].revision,world.view().revision);
    }
    expiry.push({id,from:time,phase:world.view().phase});
  }

  return {row:key,binding:row.binding,sourceMapSha256:row.sourceMapSha256,instanceKey,
    refusalRevision:refusal[0].view().revision,expiry,final:sha(main.after.get('send')[0].raw)};
}

assert.deepEqual([prior.directory.rows.size,directory.rows.size],[49,51]);
assert.deepEqual([...directory.rows.keys()].filter(key=>!prior.directory.rows.has(key)).sort(),Object.keys(plans).sort());
for(const [key,previous] of prior.directory.rows) {
  const row=directory.rows.get(key);
  assert.deepEqual(row.binding,previous.binding);
  assert.equal(row.sourceMapSha256,previous.sourceMapSha256);
  assert.deepEqual(await read(row.binding.path),await prior.read(previous.binding.path));
  assert.deepEqual(await read(row.sourceMap),await prior.read(previous.sourceMap));
}
const device=await execute(prior,prior.directory.rows.get('reform.r08'),['move:go-control','testDevice:reform-condition:offline-check']);
const existing=await cold(directory.consumer,device.session);
assert.equal(existing.binding.readerVersion,'unified-1');
assert.deepEqual(snapshot(existing).deviceModes['pressure-system'],{mode:'isolated',inspectionRevision:2});
assert.equal(last(existing).type,'device-tested');
assert.equal(last(existing).inspection.result,'maintenance-code');
assert.deepEqual(last(existing).facts,['condition']);
assert.equal(state(existing),undefined);
const rerun=await execute(build,directory.rows.get('reform.r08'),device.steps.map(({command})=>command.actionId));
assert.equal(rerun.session.raw,existing.raw);
const current=await execute(prior,prior.directory.rows.get('reform.r11'),primaryRoutes['reform.r11'].slice(0,-2));
const resumed=await cold(directory.consumer,current.session);
assert.equal(resumed.binding.readerVersion,'unified-2');
assert.equal(snapshot(resumed).publicCorrectionState.publish.revision,10);

const cases=await Promise.all(Object.entries(plans).map(([key,plan])=>verifyCase(key,plan)));
console.log(json({directory:[49,51],preserved:49,device:sha(existing.raw),publicCorrection:sha(resumed.raw),cases}));
