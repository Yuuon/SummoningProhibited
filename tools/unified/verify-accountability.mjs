import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {accountabilityMappings} from '../story-migration/accountability-comparison.mjs';
import {partialObligationMappings} from '../story-migration/obligation-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {primaryRoutes,alternateRoutes,accountabilityRevisits,accountabilityCases} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacy,candidates]=process.argv.slice(2);
assert(root&&baseline&&legacy&&candidates,'Usage: verify-accountability.mjs BUILD BUILD_95 LEGACY_READER CANDIDATE_DATA');
const from=(dir,file)=>import(pathToFileURL(resolve(dir,file)));
const build=await loadBuild(root), prior=await loadBuild(baseline);
const {directory,read}=build, fresh=directory.consumer;
const world=await from(root,'tools/unified/consumer-core.mjs');
const {createSystemExploration}=await from(root,'dist/system-exploration.mjs');
const old=await from(legacy,'tools/fixed-case/consumer.mjs');
const legacyCommand=(await from(legacy,'dist/v03-adapter.mjs')).buildV03Command;
const {rows}=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url)));
const score=s=>[s.view().revision,s.view().elapsed,s.view().report?.score??s.view().report?.breakdown.total,s.view().report?.endingId];
const progress=({revision,position,phase,elapsed,evidence})=>[revision,position,phase,elapsed,evidence.map(e=>[e.id,e.kind])];
async function cold(make,session) {
  const restored=await make().loadSave(session.raw);
  assert.equal(restored.raw,session.raw);
  assert.deepEqual(restored.view(),session.view());
  assert.deepEqual(restored.reviewField(),session.reviewField());
  return restored;
}

function weakIssuer(original,map) {
  // Isolated counterexample only. Keep the real release but replace accountability with reading.
  const pack=structuredClone(original),sourceMap=structuredClone(map);
  const {step,release,excludes}=pack.world.accountability;
  const {at,target,fact,actionId}=step,readId=['read',target,fact].join(':');
  pack.world.fieldwork.topics.push({id:fact,target,at,kind:'read',records:[fact],requires:[release.fact],hideWith:excludes});
  const story=pack.story.nodes.find(n=>n.when.event==='issuer-held-accountable');
  story.when={event:'researched',target,variant:fact};
  for(const obj of [pack.story.choices,sourceMap.actions]) {
    obj[readId]=obj[actionId];
    delete obj[actionId];
  }
  delete pack.world.accountability;
  delete sourceMap.accountability;
  return {pack,sourceMap};
}

async function verify(id,scores) {
  const row=directory.rows.get(id), mapping=accountabilityMappings[id], ledger=rows[id];
  const map=await directory.sourceMap(row), actions=pointers(map), pack=JSON.parse(await read(row.binding.path));
  const bytes=await readFile(join(candidates,map.source.file)), source=JSON.parse(bytes);
  const oldBinding={contract:'legacy-v03',readerVersion:'1',caseId:source.id,configId:source.configId,
    packVersion:source.version,packSha256:sha(bytes),bundleSha256:null,path:map.source.file};
  const readers=[fresh,()=>old.createFixedCaseConsumer({manifest:[oldBinding],readPack:()=>bytes})];
  const start=await Promise.all(readers.map((make,i)=>make().createRun([row.binding,oldBinding][i],7)));
  const {accountability:rule}=pack.world, trace=map.accountability;
  const lookup=path=>path.slice(1).split('/').reduce((obj,key)=>obj[key],source);
  assert.deepEqual([row.cells,row.binding.readerVersion,sha(bytes),digest(pack),row.binding.bundleSha256],
    [mapping.cells,'unified-26',mapping.sha256,row.binding.packSha256,digest({packSha256:digest(pack),sourceMap:map})]);
  assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length],
    [source.actions.length,10,source.edges.length]);
  assert.equal(lookup(trace.id),rule.id);
  assert.equal(lookup(trace.responsibleSource),rule.inputs[0].target);
  const issuer=rule.mode==='issuer-after-release';
  const traced={input0:rule.inputs[0],input1:rule.inputs[1],action:rule.step,
    ...(issuer?{comparison:rule.comparison,release:rule.release}:{})};
  for(const [slot,input] of Object.entries(traced)) {
    const pointer=trace[slot], original=lookup(pointer.action);
    assert.deepEqual([input.sourceAction,input.target,input.at,input.fact,input.target,1,map.actions[input.actionId].beats],
      [original.id,original.target,original.at,original.grant,lookup(pointer.source),lookup(pointer.cost),pointer.beats]);
    assert.equal(lookup(pointer.effect),source.evidence.find(e=>e.id===input.fact).text);
    assert.deepEqual(lookup(pointer.excludes),rule.excludes);
  }
  const commands=new Map();
  async function walk(route,run=start) {
    const stages=[run];
    for(const name of route) {
      const requests=run.map((s,i)=>{
        const view=s.view();
        return (i?legacyCommand:build.buildV03Command)(view,choose(view,i?new Map():actions,name));
      });
      if(!commands.has(name)) commands.set(name,requests);
      run=await Promise.all(run.map((s,i)=>{
        const next=s.submit(requests[i]);
        assert(next.ok,name+' '+JSON.stringify(next.reason));
        return cold(readers[i],next.session);
      }));
      assert.deepEqual(...run.map(s=>progress(s.view())),name);
      stages.push(run);
    }
    return stages;
  }
  function deny(pair,name,missing=false) {
    for(const [i,s] of pair.entries()) {
      const raw=s.raw, view=s.view(), original=commands.get(name)[i];
      // Use the actual blocked command, including any binding parameters.
      const candidate=view.actions.find(a=>a.id===original.actionId);
      if(missing&&!i) assert.equal(candidate?.enabled,false,name);
      const args=candidate?.args??original.args;
      const result=s.submit({...original,args,revision:view.revision});
      assert(!result.ok&&!result.session,name);
      if(missing) assert.equal(result.reason.code,i?'evidenceRequired':'worldConditionRequired',name);
      assert.equal(s.raw,raw);
    }
  }
  const state=pair=>snapshot(pair[0]);
  const route=primaryRoutes[id], {branches,loop,deadlines,success}=accountabilityCases(id);
  const {step,inputs}=rule, finish=route.at(-3);
  const r=route.indexOf(step.sourceAction)+1, accepted=route.length-1;
  let main;
  for(const [i,path] of [route,alternateRoutes[id],accountabilityRevisits[id]].entries()) {
    const stages=await walk(path);
    if(!i) main=stages;
    const [time,points]=scores[i];
    for(const s of stages.at(-1)) assert.deepEqual(score(s),[time+1,time,points,'agree']);
    const at=action=>path.indexOf(action)+1, revision=at(step.sourceAction);
    const {history,accountability:record,consentReceipt}=state(stages.at(-1));
    assert.equal(state(stages[revision-1]).accountability,null);
    assert.deepEqual(state(stages[revision]).accountability,record);
    assert.deepEqual(record.inputs,inputs.map(input=>({...input,revision:at(input.sourceAction)})));
    assert.deepEqual([record.responsibleSource,record.revision,record.target,record.at,record.fact],
      [inputs[0].target,revision,step.target,step.at,step.fact]);
    const event=history[revision-1].event;
    if(issuer) {
      const comparison=at('do-compare'),release=at('do-cancel');
      assert.deepEqual(history[comparison-1].args.materialIds,['original','chain']);
      assert.equal(history[comparison-1].event.type,'compared');
      assert.equal(history[release-1].event.type,'obligation-released');
      assert.equal(state(stages[release]).obligations[rule.id],'released');
      assert.equal(event.type,'issuer-held-accountable');
      assert.deepEqual(event.accountability,record);
      assert.deepEqual([record.accountableParty,record.signatureRevision,record.deliveryRevision,
        record.comparisonRevision,record.releaseRevision],['issuer',at('do-original'),at('do-chain'),comparison,release]);
      for(const receipt of [consentReceipt,history[time-1].event])
        assert.deepEqual([receipt.comparisonRevision,receipt.releaseRevision],[comparison,release]);
    } else {
      assert.equal(event.type,'material-disclosed');
      assert.deepEqual(event.disclosure.accountability,record);
      assert.deepEqual([record.commandAuthority,record.summoningOrder,record.endorsementRevision],
        ['revoked','invalidated',at('do-audit')]);
      const follow=history[at(finish)-1].event;
      assert.deepEqual([follow.type,follow.disclosure.inputs[0].revision],['public-disclosure-followed-up',revision]);
      assert.deepEqual([consentReceipt.disclosureRevision,consentReceipt.disclosureBasisRevision],[revision,at(finish)]);
    }
    assert.deepEqual([history[time-1].event.type,history[time].event.type,history[time-1].event.accountabilityRevision,
      consentReceipt.accountabilityRevision],['agreed','returned',revision,revision]);
    assert.equal(state(stages[time-1]).consentReceipt,null);
  }
  const last=async path=>(await walk(path)).at(-1);
  deny(main[9],'agree',true);
  deny(main[10],'send');
  for(const branch of branches) {
    const stages=await walk([...branch,...loop]), prior=state(stages[branch.length-1]);
    const refused=state(stages.at(-1));
    assert.equal(refused.history[branch.length-1].event.type,'refused');
    assert.deepEqual(refused.accountability,prior.accountability);
    assert.deepEqual(refused.publicDisclosureState,prior.publicDisclosureState);
    assert.deepEqual(refused.obligations,prior.obligations);
    assert.equal(refused.consentReceipt,null);
    for(const name of new Set([step.sourceAction,finish,'agree','send',branch.at(-1),
      ...(issuer?['do-compare','do-cancel']:[])])) deny(stages.at(-1),name);
  }
  for(const claim of rule.excludes) deny(main[10],'do-'+claim);
  if(issuer) {
    for(const input of inputs)
      deny(await last(route.slice(0,7).filter(x=>x!==input.sourceAction)),'do-compare',true);
    deny(main[7],'do-cancel',true);
    deny(main[8],'do-audit',true);
    deny(main[9],'do-cancel');
    deny(main[10],'do-audit');
  } else {
    for(const input of inputs) {
      const pair=await last(route.slice(0,r-1).filter(x=>x!==input.sourceAction));
      deny(pair,step.sourceAction,true);
    }
    deny(main[r],step.sourceAction);
    deny(main[5],step.sourceAction,true);
    deny(main[r],finish);
  }
  deny(main[9], 'send');
  for(const path of deadlines) {
    const stages=await walk(path);
    const prior=state(stages.at(-2)),failed=state(stages.at(-1));
    for(const s of stages.at(-1)) assert.deepEqual([s.view().phase,s.view().elapsed],['failed',32]);
    assert.equal(failed.history.at(-1).event.type,'exhausted');
    for(const key of ['accountability','evidence','publicDisclosureState','obligations','consentReceipt'])
      assert.deepEqual(failed[key],prior[key]);
  }
  for(const s of await last(success)) assert.deepEqual(score(s),[32,31,60,'agree']);
  const engine=createSystemExploration(pack,{fixedBinding:row.binding});
  function reject(pair,name,edit,args) {
    const s=state(pair), command=commands.get(name)[0];
    edit(s);
    const result=engine.v03Dispatch(s,{...command,revision:s.revision,args:{...command.args,...args}});
    assert(!result.ok&&result.state===s,name);
  }
  reject(main[r-1],step.sourceAction,()=>{},{targetId:'subject'});
  reject(main[accepted],'send',()=>{},{targetId:step.target});
  if(issuer) {
    reject(main[7],'do-compare',()=>{},{materialIds:['chain','original']});
    reject(main[8],'do-cancel',s=>{s.history[7].event.type='researched';});
    reject(main[9],'do-audit',s=>{s.history[8].event.type='researched';});
    reject(main[9],'agree',s=>s.evidence.push('audit'));
  }
  const tamper=[
    s=>{s.accountability.instance='another-binding';},
    s=>{s.accountability.responsibleSource=inputs[1].target;},
    s=>{s.accountability.inputs[0].revision++;},
    s=>{s.accountability=null;},
    s=>{s.history[r-1].event.type='researched';},
    s=>{s.history[route.indexOf(inputs[0].sourceAction)].event.at='elsewhere';},
    s=>{s.evidence=s.evidence.filter(f=>f!==inputs[0].fact);},
    ...(issuer?[
      s=>{s.obligations[rule.id]='active';},
      s=>{s.accountability.releaseRevision--;},
      s=>{s.history[7].args.materialIds.reverse();},
      s=>{s.history[8].event.type='researched';},
      s=>{s.history[r-1].event.accountability.accountableParty='intermediary';},
    ]:[
      s=>{s.publicDisclosureState[rule.id].publish.inputs.reverse();},
      s=>{s.accountability.commandAuthority='active';},
      s=>{s.history[r-1].event.disclosure.accountability.summoningOrder='valid';},
    ]),
  ];
  for(const edit of tamper) {
    if(!issuer) reject(main[9],finish,edit);
    reject(main[10],'agree',edit);
  }
  tamper.push(s=>{s.consentReceipt.accountabilityRevision--;},s=>{s.history[10].event.accountabilityRevision++;});
  if(issuer) tamper.push(s=>{s.consentReceipt.releaseRevision--;},s=>{s.history[10].event.comparisonRevision++;});
  for(const edit of tamper) {
    reject(main[11],'send',edit);
    const forged=JSON.parse(main[11][0].raw);
    edit(forged.state);
    await assert.rejects(fresh().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
  }
  for(const [i,s] of main[11].entries()) for(const edit of [
    s=>s.history.splice(r-1,1),s=>s.evidence.push(step.fact)]) {
    const forged=JSON.parse(s.raw);
    edit(forged.state);
    await assert.rejects(readers[i]().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
  }
  const legacyOnWorld=old.createFixedCaseConsumer({manifest:[row.binding],readPack:()=>read(row.binding.path)});
  const worldOnLegacy=world.createFixedCaseConsumer({manifest:[oldBinding],readPack:()=>bytes,sha256:sha});
  await assert.rejects(legacyOnWorld.loadSave(main[r][0].raw),{code:'unsupported-reader'});
  await assert.rejects(worldOnLegacy.loadSave(main[r][1].raw),{code:'unsupported-reader'});
  for(const key of ['readerVersion','packSha256']) {
    const forged=JSON.parse(main[r][0].raw);
    forged.binding[key]=key==='readerVersion'?'unified-25':'0'.repeat(64);
    await assert.rejects(fresh().loadSave(JSON.stringify(forged)),{code:'pack-not-registered'});
  }

  function fixture(pack,map,readerVersion=world.readerVersionForPack(pack)) {
    const bytes=Buffer.from(json(pack)),packSha256=sha(bytes);
    const binding={...row.binding,readerVersion,packSha256,bundleSha256:digest({packSha256,sourceMap:map})};
    return {binding,make:()=>world.createFixedCaseConsumer({manifest:[binding],readPack:()=>bytes,sha256:sha})};
  }
  const previousReader=await from(baseline,'tools/unified/consumer-core.mjs');
  const parent=previousReader.createFixedCaseConsumer({manifest:[row.binding],readPack:()=>read(row.binding.path),sha256:sha});
  await assert.rejects(parent.loadSave(main[r][0].raw),{code:'unsupported-reader'});
  const wrong=fixture(pack,map,'unified-1');
  await assert.rejects(wrong.make().createRun(wrong.binding,7),{code:'pack-reader-mismatch'});
  const weak=structuredClone(mapping);
  delete weak.accountability;
  if(issuer) {
    for(const change of [
      w=>{w.negotiation.offers[0].requires=['cancel'];},
      w=>{w.accountability.responsibleSource=inputs[1].target;},
      w=>{w.obligations[0].requires=['original'];},
      w=>{w.accountability.release.sourceAction=step.sourceAction;},
    ]) {
      const altered=structuredClone(pack);
      change(altered.world);
      assert.throws(()=>createSystemExploration(altered,{fixedBinding:row.binding}),/世界数据无效/);
    }
    weak.actions[8][0]='read';
    assert.throws(()=>compileCandidateComparison(bytes,id,ledger,weak),/actions\/10/);
    const partial=compileCandidateComparison(bytes,id,ledger,partialObligationMappings[id]);
    assert.equal(partial.sourceMap.kind,'partial-obligation-witness');
    assert.equal(partial.registration,null);
  }
  const control=issuer?weakIssuer(pack,map):compileCandidateComparison(bytes,id,ledger,weak);
  const weakReader=fixture(control.pack,control.sourceMap);
  assert.equal(weakReader.binding.readerVersion,issuer?'unified-1':'unified-5');
  assert.equal(weakReader.binding.packSha256,issuer?'99f10b48c44b4e35d49870440926ad71285eb090c13c8ac33d1420c5aed44a00':
    'd4d80648a6d6d7da8d39b01a77e1f830620eb788bbc389dcf60a75612d61ff63');
  let session=await weakReader.make().createRun(weakReader.binding,7);
  for(const action of route) {
    const view=session.view();
    session=session.submit(build.buildV03Command(view,choose(view,pointers(control.sourceMap),action))).session;
  }
  session=await cold(weakReader.make,session);
  assert.deepEqual(score(session),score(main.at(-1)[0]));
  assert.equal(snapshot(session).accountability,undefined);
  if(issuer) {
    const weakState=snapshot(session);
    assert.equal(weakState.obligations[rule.id],'released');
    assert.deepEqual(weakState.history.slice(7,10).map(x=>x.event.type),['compared','obligation-released','researched']);
    assert.equal(weakState.consentReceipt.accountabilityRevision,undefined);
  }
  const swapped=JSON.parse(session.raw);
  swapped.binding=JSON.parse(main.at(-1)[0].raw).binding;
  await assert.rejects(fresh().loadSave(JSON.stringify(swapped)),{code:'invalid-save-state'});
  for(const change of [x=>x.inputs.reverse(),x=>{x.action=x.inputs[0];},x=>{x.mode='unsupported';}]) {
    const altered=structuredClone(mapping);
    change(altered.accountability);
    assert.throws(()=>compileCandidateComparison(bytes,id,ledger,altered));
  }
  console.log(id,row.binding.packSha256,row.binding.bundleSha256,scores,branches.length+' refusals',deadlines.length+' cutoffs passed');
}

await verify('outsider.r11',[[11,100],[13,96],[15,92]]);
await verify('desire.r11',[[11,100],[13,96],[13,96]]);

async function catalogs(build,root) {
  const {openPartialDirectory}=await from(root,'tools/unified/directory.mjs');
  const {slotKey,partialSlotKey}=await from(root,'tools/unified/slots.mjs');
  return [[build.directory.rows,slotKey],[(await openPartialDirectory(build.read)).cases,partialSlotKey]];
}
const before=await catalogs(prior,baseline),after=await catalogs(build,root);
assert.deepEqual(before.map(([entries])=>entries.size),[95,2]);
assert.deepEqual(after.map(([entries])=>entries.size),[95+Object.keys(accountabilityMappings).length,2]);
for(const id of Object.keys(accountabilityMappings)) assert(!prior.directory.rows.has(id));
for(const [index,[entries,key]] of before.entries()) for(const [id,previous] of entries) {
  const [next,keyFor]=after[index],current=next.get(id);
  assert.deepEqual({...current,runtimeSha256:null},{...previous,runtimeSha256:null},id);
  assert.equal(keyFor(current),key(previous));
  for(const path of [previous.binding.path,previous.sourceMap]) assert.deepEqual(await read(path),await prior.read(path));
}
const older=['outsider.r12','cult.r12','triumph.r11','uprising.r12','desire.r06','desire.r09','outsider.r06','reform.r06'];
for(const id of older) {
  const record=prior.directory.rows.get(id),route=primaryRoutes[id];
  const {session:archive,source}=await execute(prior,record,route);
  for(const offset of [4,3,2,1,0]) {
    const {session}=await execute(prior,record,route.slice(0,route.length-offset));
    let restored=await cold(fresh,session);
    for(const step of route.slice(route.length-offset)) {
      const view=restored.view();
      restored=restored.submit(build.buildV03Command(view,choose(view,source,step))).session;
    }
    assert.equal(restored.raw,archive.raw,id);
  }
}
console.log('95+2 bindings, source maps, slot keys and old saves passed',older);
