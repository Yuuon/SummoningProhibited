import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {subjectStatements} from '../story-migration/subject-statement-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {primaryRoutes,alternateRoutes,uprisingR12OpenFirst} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacy,candidates]=process.argv.slice(2);
assert(root&&baseline&&legacy&&candidates,'Usage: verify-subject-statement.mjs BUILD_75 BUILD_74 LEGACY_READER CANDIDATE_DATA');
const from=(dir,file)=>import(pathToFileURL(resolve(dir,file)));
const build=await loadBuild(root), prior=await loadBuild(baseline);
const {directory,read}=build, fresh=directory.consumer;
const world=await from(root,'tools/unified/consumer-core.mjs');
const {createSystemExploration}=await from(root,'dist/system-exploration.mjs');
const old=await from(legacy,'tools/fixed-case/consumer.mjs');
const adapters=[build.buildV03Command,(await from(legacy,'dist/v03-adapter.mjs')).buildV03Command];
const id='uprising.r12', row=directory.rows.get(id), mapping=subjectStatements[id];
const map=await directory.sourceMap(row), origins=[pointers(map),new Map()];
const pack=JSON.parse(await read(row.binding.path));
const original=await readFile(join(candidates,map.source.file)), source=JSON.parse(original);
const ledger=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url))).rows[id];
const oldBinding={contract:'legacy-v03',readerVersion:'1',caseId:source.id,configId:source.configId,
  packVersion:source.version,packSha256:sha(original),bundleSha256:null,path:map.source.file};
const readers=[fresh,()=>old.createFixedCaseConsumer({manifest:[oldBinding],readPack:()=>original})];
const start=await Promise.all(readers.map((make,i)=>make().createRun([row.binding,oldBinding][i],7)));
const key='uprising-r12-dispute', channel='point-site2-3', independent='point-site1-3';
const stateOf=state=>state.publicDisclosureState[key];
const rule=pack.world.publicDisclosure;
assert.deepEqual([row.cells,row.binding.readerVersion,sha(original),digest(pack),row.binding.bundleSha256],
  ['AY12:BE12','unified-15',mapping.sha256,row.binding.packSha256,digest({packSha256:digest(pack),sourceMap:map})]);
assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length],[11,9,6]);
assert.deepEqual(map.target,{caseId:pack.id});
assert.deepEqual([rule.recordId,rule.method,rule.followup,pack.world.negotiation.offers[0].requires],
  [key,'subject-statement',undefined,['public']]);
assert.deepEqual(pack.world.refusals[0].excludes,['public','refusal0']);
const pointer=path=>path.slice(1).split('/').reduce((o,k)=>o[k],source);
const bySource=new Map([...origins[0]].map(([actionId,entry])=>[entry.id,{actionId,...entry}]));
for(const [i,a] of source.actions.entries()) assert.equal(bySource.get(a.id).path,'/actions/'+i);
for(const [i,a] of source.edges.entries()) assert.equal(bySource.get(a.id).path,'/edges/'+i);
for(const stage of [rule.prepare,rule.publish]) {
  const link=bySource.get(stage.sourceAction);
  assert.equal(pointer(link.recordId),key);
  for(const name of ['at','target','category','cost','resultSource','sourceAction','excludes'])
    assert.deepEqual(pointer(link[name]),stage[name]);
  assert.equal(pointer(link.result),stage.resultFact);
  assert.equal(pointer(link.beats)[0][1],source.evidence.find(f=>f.id===stage.resultFact).text);
  assert.deepEqual(link.inputs.map(input=>[input.actionId,pointer(input.requires),pointer(input.grant),pointer(input.source)]),
    stage.inputs.map(input=>[input.actionId,input.fact,input.fact,input.source]));
}
const publish=bySource.get('do-public');
assert.deepEqual([pointer(publish.identity),pointer(publish.opening),rule.publish.requiresIdentity,rule.publish.requiresOpened],
  [true,'open',true,true]);
assert.deepEqual([rule.prepare.requiresIdentity,rule.prepare.requiresOpened],[undefined,undefined]);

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
  {steps:primaryRoutes[id],wire:6,promise:4,connect:7,identify:8,open:9,statement:10,points:100},
  {steps:alternateRoutes[id],wire:2,promise:12,connect:3,identify:9,open:10,statement:14,points:92},
  {steps:uprisingR12OpenFirst,wire:7,promise:10,connect:8,identify:5,open:6,statement:12,points:96},
];
const [main,early,openFirst]=await Promise.all(paths.map(async ({steps,wire,promise,connect,identify,open,statement,points})=>{
  const stages=await walk(steps);
  const state=n=>snapshot(stages[n][0]);
  const channelReady=state(connect), sent=state(statement), agreed=state(statement+1);
  const {prepare}=stateOf(channelReady), {publish}=stateOf(sent);
  assert.equal(channelReady.verified,connect<identify?null:'subject');
  assert.equal(stateOf(channelReady).publish,null);
  assert(!channelReady.evidence.includes('public'));
  assert.equal(channelReady.history.at(-1).event.type,'public-disclosure-prepared');
  assert.deepEqual(prepare,{recordId:key,method:'subject-statement',stage:'prepare',sourceAction:'do-connect',
    at:'site2',target:channel,resultFact:'connect',resultSource:channel,revision:connect,
    inputs:[{actionId:'read:'+channel+':wire',source:channel,fact:'wire',revision:wire}]});
  assert.deepEqual(stateOf(sent).prepare,prepare);
  assert.deepEqual(sent.history[identify-1].event,{type:'identified',target:'subject',outcome:'confirmed'});
  assert.deepEqual(sent.history[open-1].event,{type:'opened',target:'subject'});
  assert.deepEqual(publish,{recordId:key,method:'subject-statement',stage:'publish',sourceAction:'do-public',
    at:'site2',target:'subject',resultFact:'public',resultSource:'subject',revision:statement,openedRevision:open,
    inputs:[{actionId:'preparePublicDisclosure:'+channel+':'+key,fact:'connect',source:channel,revision:connect},
      {actionId:'read:'+independent+':promise',fact:'promise',source:independent,revision:promise}]});
  assert.deepEqual(sent.history.at(-1).event,{type:'material-disclosed',target:'subject',at:'site2',variant:key,
    facts:['public'],disclosure:publish});
  assert.equal(sent.consentReceipt,null);
  assert.deepEqual(agreed.consentReceipt,{recipientId:'subject',consent:true,revision:statement+1,elapsed:statement+1,
    offerId:'agree',disclosureRevision:statement,disclosureBasisRevision:statement});
  assert.equal(stages[statement+1][0].view().report,null);
  assert.deepEqual(stages.at(-1).map(score),Array(2).fill([statement+2,statement+1,points,'agree']));
  assert.equal(state(statement+2).history.at(-1).event.type,'returned');
  return stages;
}));

deny(main[5],'do-connect',true);
deny(main[7],'do-public');
deny(main[8],'do-public');
deny(early[10],'do-public',true);
deny(main[9],'agree',true);
deny(main[10],'send');
deny(main[12],'send');
deny(main[7],'do-connect');
deny(main[10],'do-public');
deny(openFirst[10],'do-public');
const without=await walk(primaryRoutes[id].slice(0,9).filter(step=>step!=='do-connect'));
deny(without.at(-1),'do-public',true);
for(const moments of [openFirst[6],main[9]]) {
  const rejected=(await walk(['do-refusal0'],moments)).at(-1);
  const state=snapshot(rejected[0]);
  assert.deepEqual(stateOf(state),stateOf(snapshot(moments[0])));
  assert.equal(state.history.at(-1).event.type,'refused');
  for(const step of ['do-connect','do-public','agree','send']) deny(rejected,step);
}
deny(main[10],'do-refusal0');

// Return to the original site using real edges at the two deadline boundaries.
for(const [step,index,type] of [['do-connect',6,'public-disclosure-prepared'],['do-public',9,'material-disclosed'],['agree',10,'agreed']]) {
  for(const elapsed of [30,31]) {
    const moves=(elapsed-index)%2?['go-2-0','go-0-1','go-1-2']:[];
    while(moves.length<elapsed-index) moves.push('go-2-1','go-1-2');
    const before=(await walk(moves,main[index])).at(-1), after=(await walk([step],before)).at(-1);
    const a=snapshot(before[0]), b=snapshot(after[0]);
    assert.deepEqual([before[0].view().elapsed,after[0].view().elapsed],[elapsed,elapsed+1]);
    if(elapsed===30) {
      assert.deepEqual([after[0].view().phase,b.history.at(-1).event.type],['explore',type]);
      if(step==='agree') for(const s of (await walk(['send'],after)).at(-1))
        assert.deepEqual([s.view().elapsed,s.view().phase],[31,'complete']);
    } else {
      assert.deepEqual([after[0].view().phase,b.history.at(-1).event.type,b.consentReceipt],['failed','exhausted',null]);
      assert.deepEqual(stateOf(b),stateOf(a));
      assert.deepEqual(b.evidence,a.evidence);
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
reject(main[6],'do-connect',()=>{},{targetId:'subject'});
reject(main[9],'do-public',()=>{},{targetId:channel});
reject(main[9],'do-public',()=>{},{recordId:'other'});
reject(main[11],'send',()=>{},{targetId:channel});
const inputs=[
  s=>{s.history[5].event.at='site0';},
  s=>{s.history[3].event.target=channel;},
  s=>{s.history[3].event.at='site2';},
  s=>{s.history[6].event.type='material-disclosed';},
  s=>{s.history[6].event.target='subject';},
  s=>{stateOf(s).prepare.revision=3;},
  s=>{s.history[7].args.targetId=channel;},
  s=>{s.history[7].event.outcome='unverified';},
  s=>{s.history[8].event.target=channel;},
  s=>{s.history[8].id='read:subject:open';},
];
const publication=[
  s=>{stateOf(s).publish=null;},
  s=>{s.history[9].event.type='researched';},
  s=>{stateOf(s).publish.at='site0';},
  s=>{stateOf(s).publish.target=channel;},
  s=>{stateOf(s).publish.openedRevision=s.history[9].event.disclosure.openedRevision=7;},
  s=>{stateOf(s).publish.inputs[0].revision=s.history[9].event.disclosure.inputs[0].revision=6;},
  s=>{stateOf(s).publish.inputs[1].revision=s.history[9].event.disclosure.inputs[1].revision=6;},
];
reject(main[9],'agree',s=>s.evidence.push('public'));
for(const mutate of inputs) reject(main[9],'do-public',mutate);
for(const mutate of [...inputs,...publication]) reject(main[10],'agree',mutate);
for(const mutate of [...inputs,...publication,
  s=>{s.consentReceipt.disclosureRevision=s.history[10].event.disclosureRevision=7;},
  s=>{s.consentReceipt.disclosureBasisRevision=s.history[10].event.disclosureBasisRevision=7;},
]) {
  reject(main[11],'send',mutate);
  const bad=JSON.parse(main[12][0].raw);
  mutate(bad.state);
  await assert.rejects(fresh().loadSave(JSON.stringify(bad)),{code:'invalid-save-state'});
}

function fixture(pack,map,readerVersion=world.readerVersionForPack(pack)) {
  const bytes=Buffer.from(json(pack)), packSha256=sha(bytes);
  const binding={...row.binding,readerVersion,packSha256,bundleSha256:digest({packSha256,sourceMap:map})};
  return {binding,make:()=>world.createFixedCaseConsumer({manifest:[binding],readPack:()=>bytes,sha256:sha})};
}
const wrong=fixture(pack,map,'unified-5');
await assert.rejects(wrong.make().createRun(wrong.binding,7),{code:'pack-reader-mismatch'});
await assert.rejects(fresh().loadSave(main[12][1].raw),{code:'unsupported-reader'});
for(const change of [
  rule=>{rule.prepare.target='subject';},
  rule=>{rule.publish.target=channel;},
  rule=>{rule.publish.at='site1';},
  rule=>{delete rule.publish.requiresOpened;},
  rule=>{rule.publish.inputs.pop();},
  rule=>{rule.publish.inputs[1]=rule.prepare.inputs[0];},
  rule=>{rule.publish.inputs[0]=rule.prepare.inputs[0];},
  rule=>{rule.method='hearing';},
]) {
  const bad=structuredClone(pack);
  change(bad.world.publicDisclosure);
  const invalid=fixture(bad,map);
  await assert.rejects(invalid.make().createRun(invalid.binding,7),{code:'invalid-pack'});
}
const remap=(prepare,publish)=>mapping.actions.map(([verb,id])=>[id==='do-connect'?prepare:id==='do-public'?publish:verb,id]);
const wrongSequence=remap('publishDisclosure','followPublicDisclosure');
assert.throws(()=>compileCandidateComparison(original,id,ledger,{...mapping,actions:wrongSequence}),/\/actions\/6/);
assert.throws(()=>compileCandidateComparison(original,id,ledger,{...mapping,publicDisclosure:'hearing'}),/\/actions\/7\/afterIdentity/);

// Reproduce the early publication under its original reader identity. Never register these controls.
for(const [method,actions] of [['materials',wrongSequence],[undefined,remap('read','ask')]]) {
  const control=compileCandidateComparison(original,id,ledger,{...mapping,publicDisclosure:method,actions});
  const weak=fixture(control.pack,control.sourceMap);
  const mislabeled=fixture(control.pack,control.sourceMap,row.binding.readerVersion);
  await assert.rejects(mislabeled.make().createRun(mislabeled.binding,7),{code:'pack-reader-mismatch'});
  const source=pointers(control.sourceMap);
  let s=await weak.make().createRun(weak.binding,7);
  for(const step of alternateRoutes[id]) {
    const view=s.view();
    s=s.submit(adapters[0](view,choose(view,source,step))).session;
    if(step==='do-connect') {
      const stage=snapshot(await cold(weak.make,s));
      assert.deepEqual([view.revision+1,stage.verified,stage.history.at(-1).event.type],
        [3,null,method?'material-disclosed':'researched']);
    }
  }
  assert.deepEqual(score(await cold(weak.make,s)),[16,15,92,'agree']);
  const bad=JSON.parse(s.raw), consent=bad.state.consentReceipt;
  if(method) assert.deepEqual([weak.binding.readerVersion,bad.state.history[13].event.type,consent.disclosureRevision,
    consent.disclosureBasisRevision],['unified-5','public-disclosure-followed-up',3,14]);
  else assert.equal(bad.state.publicDisclosureState,undefined);
  await assert.rejects(fresh().loadSave(s.raw),{code:'pack-not-registered'});
  bad.binding=row.binding;
  await assert.rejects(fresh().loadSave(JSON.stringify(bad)),{code:'invalid-save-state'});
}

async function catalogs(build,root) {
  const {openPartialDirectory}=await from(root,'tools/unified/directory.mjs');
  const {slotKey,partialSlotKey}=await from(root,'tools/unified/slots.mjs');
  return [[build.directory.rows,slotKey],[(await openPartialDirectory(build.read)).cases,partialSlotKey]];
}
const before=await catalogs(prior,baseline), after=await catalogs(build,root);
assert.deepEqual(before.map(([rows])=>rows.size),[74,2]);
assert.deepEqual(after.map(([rows])=>rows.size),[75,2]);
assert(!prior.directory.rows.has(id));
for(const [index,[rows,key]] of before.entries()) for(const [id,old] of rows) {
  const [next,keyFor]=after[index], current=next.get(id);
  assert.deepEqual({...current,runtimeSha256:null},{...old,runtimeSha256:null},id);
  assert.equal(keyFor(current),key(old));
  for(const path of [old.binding.path,old.sourceMap]) assert.deepEqual(await read(path),await prior.read(path));
}
const older=['triumph.r11','cult.r12','outsider.r12','fall.r12','pursuit.r04'];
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
console.log(json({row,older,results:[main,early,openFirst].map(stages=>score(stages.at(-1)[0]))}));
