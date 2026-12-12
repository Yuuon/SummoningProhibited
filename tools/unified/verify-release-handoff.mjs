import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {releaseHandoffs} from '../story-migration/release-handoff-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {primaryRoutes,alternateRoutes,pursuitR04RescueFirst} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacy,candidates]=process.argv.slice(2);
assert(root&&baseline&&legacy&&candidates,'Usage: verify-release-handoff.mjs BUILD_74 BUILD_73 LEGACY_READER CANDIDATE_DATA');
const from=(dir,file)=>import(pathToFileURL(resolve(dir,file)));
const build=await loadBuild(root), prior=await loadBuild(baseline);
const {directory,read}=build, fresh=directory.consumer;
const world=await from(root,'tools/unified/consumer-core.mjs');
const {createSystemExploration}=await from(root,'dist/system-exploration.mjs');
const old=await from(legacy,'tools/fixed-case/consumer.mjs');
const adapters=[build.buildV03Command,(await from(legacy,'dist/v03-adapter.mjs')).buildV03Command];
const id='pursuit.r04', row=directory.rows.get(id), mapping=releaseHandoffs[id];
const map=await directory.sourceMap(row), origins=[pointers(map),new Map()];
const pack=JSON.parse(await read(row.binding.path));
const original=await readFile(join(candidates,map.source.file)), source=JSON.parse(original);
const ledger=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url))).rows[id];
const oldBinding={contract:'legacy-v03',readerVersion:'1',caseId:source.id,configId:source.configId,
  packVersion:source.version,packSha256:sha(original),bundleSha256:null,path:map.source.file};
const readers=[fresh,()=>old.createFixedCaseConsumer({manifest:[oldBinding],readPack:()=>original})];
const start=await Promise.all(readers.map((make,i)=>make().createRun([row.binding,oldBinding][i],7)));
const relation='pursuit-r04-dispute', released='releaseObligation:point-site0-3:'+relation;
const inputs=[{fact:'clear',at:'site0',target:'point-site0-3',actionId:released},
  {fact:'rescue',at:'site2',target:'point-site2-4',actionId:'read:point-site2-4:rescue'}];
const {localHandoff:rule,negotiation}=pack.world;
assert.deepEqual([row.cells,row.binding.readerVersion,sha(original),digest(pack),row.binding.bundleSha256],
  ['DC4:DI4','unified-14',mapping.sha256,row.binding.packSha256,digest({packSha256:digest(pack),sourceMap:map})]);
assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length],[11,9,6]);
assert.deepEqual(map.target,{caseId:pack.id});
for(const [index,a] of source.actions.entries()) assert(Object.values(map.actions).some(e=>e.id===a.id&&e.path==='/actions/'+index));
for(const [index,a] of source.edges.entries()) assert(Object.values(map.edges).some(e=>e.id===a.id&&e.path==='/edges/'+index));
const proof=map.localHandoff;
assert.deepEqual(proof.releaseInput,{relation:'/fieldNegotiation/dispute/id',action:'/actions/5',prerequisite:'/actions/5/requires/0',
  investigation:'/actions/4',source:'/evidence/2/source'});
assert.deepEqual([proof.hotspot,proof.complete,proof.result,proof.resultBeat],
  ['/hotspots/site2/3','/actions/7','/evidence/5','/investigation/investigationBeats/do-safe/0']);
for(const [i,input] of inputs.entries()) {
  const path='/actions/'+(i+5);
  assert.deepEqual(proof.evidenceInputs[i],{actionId:input.actionId,at:path+'/at',target:path+'/target',grant:path+'/grant',
    source:'/evidence/'+(i+3)+'/source',requires:'/actions/7/requires/'+i});
}
assert.deepEqual([rule.releaseInput,rule.complete.requires,negotiation.offers[0].requires,pack.world.refusals[0].excludes],
  ['clear',['clear','rescue'],['safe'],['safe','refusal0','clear']]);
assert.deepEqual(pack.world.identityProof,['id-a','id-b']);
assert.deepEqual(pack.world.obligations,[{relationId:relation,scope:'mistaken-association',at:'site0',target:'point-site0-3',
  requires:['local'],requiresOpened:false,requiresIdentity:false,excludes:['refusal0'],cost:1,resultFact:'clear'}]);

async function cold(make,session) {
  const restored=await make().loadSave(session.raw);
  assert.equal(restored.raw,session.raw);
  assert.deepEqual(restored.view(),session.view());
  assert.deepEqual(restored.reviewField(),session.reviewField());
  return restored;
}
const score=s=>[s.view().revision,s.view().elapsed,s.view().report?.score??s.view().report?.breakdown.total,s.view().report?.endingId];
const comparable=({revision,position,phase,elapsed,evidence})=>[revision,position,phase,elapsed,evidence.map(e=>[e.id,e.kind])];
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
    const raw=s.raw, result=s.submit({...commands.get(step)[i],revision:s.view().revision});
    assert(!result.ok&&!result.session,step);
    if(missing) assert.equal(result.reason.code,['worldConditionRequired','evidenceRequired'][i],step);
    assert.equal(s.raw,raw);
  }
}
const paths=[
  {steps:primaryRoutes[id],local:3,clear:5,rescue:8,safe:9,agree:12,points:98},
  {steps:alternateRoutes[id],local:8,clear:10,rescue:6,safe:12,agree:13,points:96},
  {steps:pursuitR04RescueFirst,local:5,clear:7,rescue:3,safe:9,agree:13,points:96},
];
const [main,openFirst,rescueFirst]=await Promise.all(paths.map(async ({steps,local,clear,rescue,safe,agree,points})=>{
  const stages=await walk(steps);
  const releasedState=snapshot(stages[clear][0]), done=snapshot(stages[safe][0]), consent=snapshot(stages[agree][0]);
  assert.deepEqual(releasedState.history[local-1].event,{type:'researched',target:'point-site1-2',variant:'local',at:'site1',facts:['local']});
  assert.deepEqual(releasedState.obligations,{[relation]:'released'});
  assert.deepEqual(releasedState.history[clear-1],{id:released,args:{targetId:'point-site0-3',relationId:relation},
    event:{type:'obligation-released',target:'point-site0-3',at:'site0',scope:'mistaken-association',relationId:relation,
      materials:['local'],facts:['clear'],revision:clear}});
  assert.equal(releasedState.localHandoffState.complete,null);
  assert.deepEqual(done.history[rescue-1].event,{type:'researched',target:'point-site2-4',variant:'rescue',at:'site2',facts:['rescue']});
  const record={ruleId:'patient-handoff',hotspotId:'point-site2-5',at:'site2',revision:safe,sourceFact:'safe',
    inputs:inputs.map((input,i)=>({...input,revision:[clear,rescue][i]}))};
  assert.deepEqual(done.localHandoffState,{complete:record});
  assert.deepEqual(done.history.at(-1).event,{type:'local-handoff-completed',target:record.hotspotId,at:'site2',
    variant:record.ruleId,handoff:record,facts:['safe']});
  assert.deepEqual([done.verified,done.consentReceipt],[safe===12?'subject':null,null]);
  assert.deepEqual(consent.consentReceipt,{consent:true,recipientId:'subject',revision:agree,elapsed:agree,offerId:'agree',handoffRevision:safe});
  assert.deepEqual(consent.history.at(-1).event,{type:'agreed',target:'subject',offer:'agree',handoffRevision:safe});
  assert.equal(stages[agree][0].view().report,null);
  assert.deepEqual(stages.at(-1).map(score),Array(2).fill([agree+1,agree,points,'agree']));
  assert.deepEqual(snapshot(stages.at(-1)[0]).history.at(-1).event,{type:'returned',target:'subject',basis:'voluntary',offer:'agree'});
  return stages;
}));

deny(main[1],'do-clear',true);
deny(main[7],'do-safe',true);
deny(openFirst[6],'do-safe',true);
deny(openFirst[11],'agree',true);
deny(openFirst[12],'send');
deny(main[11],'send');
deny(main[13],'send');
deny(rescueFirst[9],'identify');
deny(rescueFirst[9],'agree');
deny(main[5],'do-clear');
deny(main[9],'do-safe');
for(const local of [false,true]) {
  const branch=await walk([...(local?['do-id-a','go-0-1','do-local','go-1-2','do-id-b','identify','open']:
    alternateRoutes[id].slice(0,5)),'do-refusal0']);
  const refused=branch.at(-1);
  assert.equal(snapshot(refused[0]).history.at(-1).event.type,'refused');
  for(const step of ['do-rescue','do-safe','agree','send']) deny(refused,step);
  const back=await walk([local?'go-2-0':'go-2-1'],refused);
  deny(back.at(-1),local?'do-clear':'do-local');
}
deny(openFirst[11],'do-refusal0');
deny(main[11],'do-refusal0');

// Reach the deadline by moving over real edges and returning to the original site.
for(const [step,index] of [['do-clear',4],['do-rescue',7],['do-safe',8],['agree',11]]) {
  const initial=main[index], home=Number(initial[0].view().position.at(-1)), other=2-home;
  const leg=(a,b)=>'go-'+a+'-'+b;
  for(const elapsed of [30,31]) {
    const extra=elapsed-index;
    const moves=extra%2?[leg(home,1),leg(1,other),leg(other,home)]:[];
    while(moves.length<extra) moves.push(leg(home,1),leg(1,home));
    const before=(await walk(moves,initial)).at(-1), after=(await walk([step],before)).at(-1);
    const a=snapshot(before[0]), b=snapshot(after[0]);
    assert.deepEqual([before[0].view().elapsed,after[0].view().elapsed],[elapsed,elapsed+1]);
    if(elapsed===30) {
      assert.equal(after[0].view().phase,'explore');
      assert.equal(b.history.at(-1).event.type,{'do-clear':'obligation-released','do-rescue':'researched',
        'do-safe':'local-handoff-completed',agree:'agreed'}[step]);
      if(step==='agree') for(const s of (await walk(['send'],after)).at(-1))
        assert.deepEqual([s.view().elapsed,s.view().phase],[31,'complete']);
    } else {
      assert.deepEqual([after[0].view().phase,b.history.at(-1).event.type,b.consentReceipt],['failed','exhausted',null]);
      for(const key of ['obligations','evidence','localHandoffState']) assert.deepEqual(b[key],a[key]);
      deny(after,'send');
    }
  }
}

const runtime=createSystemExploration(pack,{fixedBinding:row.binding});
function reject(pair,step,mutate,args) {
  const state=snapshot(pair[0]), req=commands.get(step)[0];
  mutate(state);
  const result=runtime.v03Dispatch(state,{...req,revision:state.revision,args:{...req.args,...args}});
  assert(!result.ok&&result.state===state,step);
}
reject(main[4],'do-clear',s=>{s.history[2].event.type='compared';});
reject(main[4],'do-clear',()=>{},{relationId:'other'});
reject(main[4],'do-clear',()=>{},{targetId:'point-site2-5'});
reject(main[8],'do-safe',()=>{},{targetId:'point-site2-4'});
reject(main[12],'send',()=>{},{targetId:'point-site2-5'});
const badInputs=[
  s=>{s.history[2].event.at='site2';},
  s=>{s.evidence=s.evidence.filter(id=>id!=='local');},
  s=>{s.obligations[relation]='active';},
  s=>{s.history[4].event.relationId='other';},
  s=>{s.history[4].args.targetId='point-site2-4';},
  s=>{s.history[4].event.target='point-site2-5';},
  s=>{s.history[4].event.revision=3;},
  s=>{s.history[4].event.materials=['id-a'];},
  s=>{s.history[4].id='read:point-site0-3:clear';},
  s=>{s.history[4].event.type='researched';},
  s=>{s.history[7].event.target='point-site0-3';},
];
const badHandoff=[
  s=>{s.localHandoffState.complete.inputs[0].revision=3;},
  s=>{s.localHandoffState.complete.inputs[1].revision=5;},
  s=>{s.history[8].event.type='researched';},
  s=>{s.history[8].event.handoff.inputs[0].actionId='read:point-site0-3:clear';},
];
for(const mutate of badInputs) reject(main[8],'do-safe',mutate);
for(const mutate of [...badInputs,...badHandoff]) reject(main[11],'agree',mutate);
for(const mutate of [...badInputs,...badHandoff,s=>{s.consentReceipt.handoffRevision=5;},s=>{s.history[11].event.handoffRevision=5;}]) {
  reject(main[12],'send',mutate);
  const forged=JSON.parse(main[13][0].raw);
  mutate(forged.state);
  await assert.rejects(fresh().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
}

function fixture(pack,map,readerVersion=world.readerVersionForPack(pack)) {
  const bytes=Buffer.from(json(pack)), packSha256=sha(bytes);
  const binding={...row.binding,readerVersion,packSha256,bundleSha256:digest({packSha256,sourceMap:map})};
  return {binding,make:()=>world.createFixedCaseConsumer({manifest:[binding],readPack:()=>bytes,sha256:sha})};
}
const wrong=fixture(pack,map,'unified-11');
await assert.rejects(wrong.make().createRun(wrong.binding,7),{code:'pack-reader-mismatch'});
await assert.rejects(fresh().loadSave(main[13][1].raw),{code:'unsupported-reader'});
for(const mutate of [
  w=>{delete w.obligations;},
  w=>{delete w.localHandoff.releaseInput;},
  w=>{w.localHandoff.evidenceInputs[0].actionId='read:point-site0-3:clear';},
  w=>{w.obligations[0].requires=['rescue'];},
  w=>{w.obligations[0].scope='agreement';},
  w=>{w.negotiation.offers[0].obligation='other';},
  w=>{w.negotiation.offers[0].requires=['clear'];},
]) {
  const variant=structuredClone(pack);
  mutate(variant.world);
  const invalid=fixture(variant,map);
  await assert.rejects(invalid.make().createRun(invalid.binding,7),{code:'invalid-pack'});
}
const compile=m=>compileCandidateComparison(original,id,ledger,m);
const asRead=step=>mapping.actions.map(([verb,id])=>[id===step?'read':verb,id]);
for(const change of [
  {obligation:{...mapping.obligation,relationId:'other'}},
  {localHandoff:{...mapping.localHandoff,releaseInput:'rescue'}},
  {localHandoff:{...mapping.localHandoff,releaseInput:undefined}},
  {actions:asRead('do-clear')},
]) assert.throws(()=>compile({...mapping,...change}),/\/actions\/7\/requires/);
assert.throws(()=>compile({...mapping,localHandoff:undefined,actions:asRead('do-safe')}),/\/actions\/9/);

// A deliberately weaker, separately bound control can score equally with a genuine handoff but no release.
const control=compile({...mapping,obligation:undefined,localHandoff:{...mapping.localHandoff,releaseInput:undefined},
  actions:asRead('do-clear')});
const weak=fixture(control.pack,control.sourceMap);
for(const {steps,safe,agree,points} of paths) {
  let s=await weak.make().createRun(weak.binding,7);
  for(const step of steps) {
    const view=s.view();
    s=s.submit(adapters[0](view,choose(view,pointers(control.sourceMap),step))).session;
  }
  assert.deepEqual(score(await cold(weak.make,s)),[agree+1,agree,points,'agree']);
  const bad=JSON.parse(s.raw);
  assert.equal(bad.state.obligations,undefined);
  assert.equal(bad.state.history[safe-1].event.handoff.inputs[0].actionId,'read:point-site0-3:clear');
  assert.equal(bad.state.consentReceipt.handoffRevision,safe);
  bad.binding=row.binding;
  await assert.rejects(fresh().loadSave(JSON.stringify(bad)),{code:'invalid-save-state'});
}

async function catalogs(build,root) {
  const {openPartialDirectory}=await from(root,'tools/unified/directory.mjs');
  const {slotKey,partialSlotKey}=await from(root,'tools/unified/slots.mjs');
  return [[build.directory.rows,slotKey],[(await openPartialDirectory(build.read)).cases,partialSlotKey]];
}
const before=await catalogs(prior,baseline), after=await catalogs(build,root);
assert.deepEqual(before.map(([rows])=>rows.size),[73,2]);
assert.deepEqual(after.map(([rows])=>rows.size),[74,2]);
assert(!prior.directory.rows.has(id));
for(const [index,[rows,key]] of before.entries()) for(const [id,old] of rows) {
  const [next,keyFor]=after[index], current=next.get(id);
  assert.deepEqual({...current,runtimeSha256:null},{...old,runtimeSha256:null},id);
  assert.equal(keyFor(current),key(old));
  for(const path of [old.binding.path,old.sourceMap]) assert.deepEqual(await read(path),await prior.read(path));
}
const older=['desire.r09','desire.r12','trend.r05','pursuit.r12','pursuit.r06','despair.r12','uprising.r04','despair.r09','lost.r07'];
for(const key of older) {
  const record=prior.directory.rows.get(key), route=primaryRoutes[key];
  const {session:archive,source:oldMap}=await execute(prior,record,route);
  for(const length of [route.length-5,route.length-2,route.length-1,route.length]) {
    const {session}=await execute(prior,record,route.slice(0,length));
    let restored=await cold(fresh,session);
    for(const step of route.slice(length)) {
      const view=restored.view();
      restored=restored.submit(build.buildV03Command(view,choose(view,oldMap,step))).session;
    }
    assert.equal(restored.raw,archive.raw,key);
  }
}
console.log(json({row,older,results:[main,openFirst,rescueFirst].map(stages=>score(stages.at(-1)[0]))}));
