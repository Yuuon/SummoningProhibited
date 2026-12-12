import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {fieldDepartureMappings} from '../story-migration/field-departure-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {alternateRoutes,primaryRoutes} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacyRoot,data]=process.argv.slice(2);
assert(root&&baseline&&legacyRoot&&data,'Usage: node tools/unified/verify-field-departure.mjs BUILD_62 BUILD_59 LEGACY_READER CANDIDATE_DATA');
const from=(dir,path)=>import(pathToFileURL(resolve(dir,path)));
const [build,prior]=await Promise.all([loadBuild(root),loadBuild(baseline)]);
const {directory,read,buildV03Command:command}=build;
const {createFixedCaseConsumer:consumer,readerVersionForPack}=await from(root,'tools/unified/consumer-core.mjs');
const {openPartialDirectory}=await from(root,'tools/unified/directory.mjs');
const {openPartialDirectory:openOldPartial}=await from(baseline,'tools/unified/directory.mjs');
const {slotKey,partialSlotKey}=await from(root,'tools/unified/slots.mjs');
const {slotKey:oldSlot,partialSlotKey:oldPartialSlot}=await from(baseline,'tools/unified/slots.mjs');
const {createFixedCaseConsumer:legacyConsumer}=await from(legacyRoot,'tools/fixed-case/consumer.mjs');
const {buildV03Command:oldCommand}=await from(legacyRoot,'dist/v03-adapter.mjs');
const ledger=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url))).rows;

const plans={
  'cult.r07':{counts:[11,9],key:'do-alone',follow:'do-trust',materials:['message','map'],absent:'do-map',
    refused:'do-id-a go-0-2 do-id-b identify open do-refusal0',basis:9,score:100},
  'fall.r07':{counts:[11,9],key:'do-clear',follow:'do-statement',materials:['notes','piece'],absent:'do-notes',
    refused:'do-id-a go-0-1 do-id-b go-1-2 identify open do-refusal0',basis:9,score:100},
  'desire.r07':{counts:[12,10],key:'do-quiet',follow:'do-meet',absent:'do-escort',
    refused:'do-id-a go-0-1 do-id-b go-1-2 identify open do-refusal0',basis:10,score:98},
};
const idsOf=map=>new Map([...pointers(map)].map(([id,p])=>[p.id,id]));
const pointer=(object,path)=>path.slice(1).split('/').reduce((value,key)=>value?.[key],object);
const status=session=>['position','phase','revision','elapsed'].map(key=>session.view()[key]);
const evidence=session=>session.view().evidence.map(({id,kind})=>[id,kind]);
const last=session=>snapshot(session).history.at(-1).event;
const result=session=>[session.view().revision,session.view().elapsed,session.view().report?.score??session.view().report?.breakdown.total,
  session.view().report?.endingId];

function advance(session,builder,id) {
  const view=session.view(), action=choose(view,new Map(),id);
  const changed=session.submit(builder(view,action));
  assert(changed.ok,id+' '+JSON.stringify(changed.reason));
  return changed.session;
}
function request(session,builder,id) {
  const view=session.view();
  return builder(view,view.actions.find(action=>action.id===id)??{id});
}
function deny(session,original,code,args=original.args) {
  const raw=session.raw;
  const response=session.submit({...original,revision:session.view().revision,args});
  assert.equal(response.ok,false,original.actionId);
  assert.equal(response.session,undefined);
  assert.equal(session.raw,raw);
  if(code) assert.equal(response.reason.code,code,original.actionId);
}
async function cold(make,session) {
  const restored=await make().loadSave(session.raw);
  assert.equal(restored.raw,session.raw);
  assert.deepEqual(restored.view(),session.view());
  assert.deepEqual(restored.reviewField(),session.reviewField());
  return restored;
}

async function verifyCase(rowId,plan) {
  const row=directory.rows.get(rowId), map=await directory.sourceMap(row), ids=idsOf(map), mapping=fieldDepartureMappings[rowId];
  const bytes=await read(row.binding.path), pack=JSON.parse(bytes);
  const original=await readFile(join(data,map.source.file)), source=JSON.parse(original);
  const oldBinding={contract:'legacy-v03',readerVersion:'1',bundleSha256:null,caseId:source.id,
    configId:source.configId,packVersion:source.version,packSha256:sha(original),path:map.source.file};
  const old=()=>legacyConsumer({manifest:[oldBinding],readPack:()=>original}), fresh=directory.consumer;
  assert.equal(sha(bytes),row.binding.packSha256);
  assert.equal(oldBinding.packSha256,mapping.sha256);
  assert.equal(row.binding.readerVersion,'unified-4');
  assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length],[...plan.counts,6]);
  assert.equal(pack.world.inventory.length,0);
  for(const [i,action] of source.actions.entries()) assert.equal(map.actions[ids.get(action.id)].path,'/actions/'+i);
  for(const [i,edge] of source.edges.entries()) assert.equal(map.edges[ids.get(edge.id)].path,'/edges/'+i);
  const provenance=map.departure;
  const rule=pointer(pack,map.actions[ids.get(plan.key)].worldRule), offer=pack.world.negotiation.offers[0];
  assert.equal(rule.target,pointer(source,provenance.target));
  assert.equal(rule.at,pointer(source,provenance.at));
  assert.equal(rule.cost,pointer(source,provenance.cost));
  assert.equal(rule.resultFact,pointer(source,provenance.grant));
  assert.deepEqual(rule.excludes,pointer(source,provenance.excludes));
  assert.deepEqual(rule.requires,provenance.requires?pointer(source,provenance.requires):[]);
  assert.deepEqual([...rule.actors].sort(),Object.keys(provenance.participants).sort());
  for(const actor of rule.actors) {
    const label=pack.world.entities.find(entity=>entity.id===actor).label;
    assert(pointer(source,provenance.participants[actor]).includes(label));
  }
  assert.equal(pointer(source,provenance.followupRequires),rule.resultFact);
  assert.deepEqual(offer.basisAction,{actionId:ids.get(plan.key),target:rule.target,at:rule.at,fact:rule.resultFact});
  assert(offer.requires.includes(rule.resultFact));
  assert.equal(rule.to,'offscene');
  assert(!pack.world.links.some(link=>link.from===rule.to||link.to===rule.to));
  if(plan.materials) {
    const [comparison]=pack.world.negotiation.materialChecks;
    assert.deepEqual([comparison.materials,comparison.requires,comparison.requiresOpened],[plan.materials,[rule.resultFact],true]);
    assert.equal(new Set(comparison.materials.map(id=>pack.world.facts.find(fact=>fact.id===id).source)).size,2);
  } else {
    const meet=pack.world.fieldwork.topics.find(topic=>topic.id==='meet');
    assert.deepEqual([meet.present,offer.present,meet.requires],[['point-site1-3'],['point-site1-3'],['escort','quiet']]);
    assert.equal(pack.world.negotiation.materialChecks,undefined);
    assert.equal(pointer(source,provenance.escort.requires),'letter');
    assert.equal(pointer(source,provenance.escort.result),'escort');
    assert.deepEqual(pack.world.fieldwork.routes,pack.world.links.map(({id,from,to})=>
      ({id,moves:[{actor:'point-site1-3',from,to,requires:['escort'],escort:true}]})));
  }

  const first=await fresh().createRun(row.binding,7), oldFirst=await old().createRun(oldBinding,7);
  const loadPair=pair=>Promise.all([cold(fresh,pair[0]),cold(old,pair[1])]);
  function walk(route,pair=[first,oldFirst]) {
    let [world,legacy]=pair;
    const stages=new Map();
    for(const id of route) {
      world=advance(world,command,ids.get(id));
      legacy=advance(legacy,oldCommand,id);
      assert.deepEqual(status(world),status(legacy),id);
      assert.deepEqual(evidence(world),evidence(legacy),id);
      stages.set(id,[world,legacy]);
    }
    return stages;
  }
  const route=primaryRoutes[rowId], short=alternateRoutes[rowId];
  const runs=walk(route), alternate=walk(short), stop=route.indexOf(plan.key);
  const before=await loadPair(runs.get(route[stop-1]));
  const [departed]=await loadPair(runs.get(plan.key)), openedAfter=await loadPair(alternate.get(plan.key));
  const event=last(departed), view=departed.view();
  assert.deepEqual([event.type,event.from,event.to,event.actors,event.facts,view.revision,view.consentReceipt],
    ['relocated',rule.at,rule.to,rule.actors,[rule.resultFact],plan.basis,null]);
  assert.equal(snapshot(openedAfter[0]).history.some(({event})=>event.type==='opened'),false);
  assert(rule.actors.every(actor=>snapshot(before[0]).actorPositions[actor]===rule.at));
  assert(rule.actors.every(actor=>snapshot(departed).actorPositions[actor]===rule.to));
  assert(!view.hotspots.some(({id})=>id===rule.target));
  assert(!view.sceneActors.some(({id})=>rule.actors.includes(id)));
  assert.equal(snapshot(departed).inventory&&Object.keys(snapshot(departed).inventory).length,0);
  const archive=await loadPair(runs.get('send'));
  const expected=[plan.basis+3,plan.basis+2,plan.score,'agree'];
  assert.deepEqual(archive.map(result),[expected,expected]);
  assert.deepEqual((await loadPair(alternate.get('send'))).map(result),[expected,expected]);
  const review=departed.review(plan.basis), record=departed.reviewField().evidence.get(rule.resultFact);
  const {backdrop,...dialogue}=review;
  assert(backdrop.hotspots.some(({id})=>id===rule.target));
  assert.deepEqual(record.scene,dialogue);
  assert(review.beats.some(({text})=>text===source.investigation.investigationBeats[plan.key][0][1]));
  const revisit=walk([...route.slice(0,stop+1),'go-2-0','go-0-2',...route.slice(stop+1)]);
  const [returned]=await loadPair(revisit.get('go-0-2'));
  assert(!returned.view().hotspots.some(({id})=>id===rule.target));
  assert.deepEqual(returned.review(plan.basis),review);
  assert(!returned.view().region.nodes.some(({id})=>id===rule.to));
  const revisitExpected=[expected[0]+2,expected[1]+2,plan.score-4,'agree'];
  assert.deepEqual((await loadPair(revisit.get('send'))).map(result),[revisitExpected,revisitExpected]);

  const depart=request(before[0],command,ids.get(plan.key));
  const next=request(departed,command,ids.get(plan.follow));
  const [consented]=await loadPair(runs.get('agree'));
  const agree=request(runs.get(plan.follow)[0],command,ids.get('agree'));
  const send=request(consented,command,ids.get('send'));
  assert.deepEqual([consented.view().consentReceipt.basisRevision,last(consented).basisRevision],[plan.basis,plan.basis]);
  deny(departed,depart,'alreadyDone');
  deny(before[0],depart,'unavailable',{...depart.args,targetId:'subject'});
  deny(departed,agree,'worldConditionRequired');
  deny(runs.get(plan.follow)[0],send,'unavailable');
  deny(consented,send,'unavailable',{...send.args,targetId:rule.target});
  deny(consented,agree,'unavailable');
  deny(archive[0],send,'unavailable');

  const refusal=plan.refused.split(' ');
  const refusalStart=walk(refusal.slice(0,-1)).get('open');
  const refusalCommand=request(refusalStart[0],command,ids.get('do-refusal0'));
  const refused=await loadPair(walk(['do-refusal0'],refusalStart).get('do-refusal0'));
  assert.deepEqual([refused[0].view().elapsed,last(refused[0]).type,refused[0].view().consentReceipt,
    refused[0].view().report],[refusal.length,'refused',null,null]);
  for(const action of [depart,next,agree,send]) deny(refused[0],action);
  deny(departed,refusalCommand,'unavailable');
  const missing=await loadPair(walk(route.slice(0,stop+1).filter(id=>id!==plan.absent)).get(plan.key));
  deny(missing[0],next,plan.materials?'worldConditionRequired':'unavailable');
  deny(missing[1],request(runs.get(plan.key)[1],oldCommand,plan.follow),'evidenceRequired');
  if(plan.materials) {
    for(const materialIds of [[plan.materials[0]], [rule.resultFact,plan.materials[1]], [...plan.materials].reverse()]) {
      deny(departed,next,'unavailable',{...next.args,materialIds});
    }
  } else {
    const escort='point-site1-3';
    assert.equal(snapshot(runs.get('go-1-2')[0]).actorPositions[escort],'site2');
    assert.equal(last(runs.get('go-1-2')[0]).outcome,'escorted');
    assert.deepEqual(view.sceneActors.map(({id})=>id),[escort]);
    assert.equal(snapshot(returned).actorPositions[escort],'site2');
    const beforeInvite=walk(route.slice(0,4)).get('do-id-b');
    deny(beforeInvite[0],request(runs.get('do-letter')[0],command,ids.get('do-escort')),'worldConditionRequired');
    const noRecord=walk(route.slice(0,stop).filter(id=>id!=='do-record')).get('open');
    deny(noRecord[0],depart,'worldConditionRequired');
  }

  for(const [id,near] of [[plan.key,before],['agree',runs.get(plan.follow)]]) {
    for(const elapsed of [30,31]) {
      const delta=elapsed-near[0].view().elapsed;
      const detour=[...(delta%2?['go-2-0','go-0-1','go-1-2']:[]),
        ...Array.from({length:Math.floor(delta/2)-(delta%2)},()=>['go-2-0','go-0-2']).flat()];
      const at=await loadPair(walk(detour,near).get(detour.at(-1)));
      assert.equal(at[0].view().elapsed,elapsed);
      const after=await loadPair(walk([id],at).get(id));
      if(elapsed===31) {
        assert.deepEqual([after[0].view().elapsed,after[0].view().phase,last(after[0]).type,after[0].view().consentReceipt],
          [32,'failed','exhausted',null]);
        assert.deepEqual([snapshot(after[0]).actorPositions,evidence(after[0])],[snapshot(at[0]).actorPositions,evidence(at[0])]);
      } else {
        assert.equal(after[0].view().elapsed,31);
        if(id===plan.key) assert.equal(last(after[0]).type,'relocated');
        else assert.deepEqual((await loadPair(walk(['send'],after).get('send'))).map(result).map(row=>row.slice(1)),
          [[31,60,'agree'],[31,60,'agree']]);
      }
    }
  }

  for(const mutate of [
    s=>{s.actorPositions[rule.actors[0]]=rule.at;},
    s=>{s.history[plan.basis-1].event.type='researched';},
    s=>{s.history[plan.basis-1].event.actors=[];},
    s=>{s.consentReceipt.basisRevision--;s.history.at(-2).event.basisRevision--;},
  ]) {
    const bad=JSON.parse(archive[0].raw);
    mutate(bad.state);
    await assert.rejects(fresh().loadSave(JSON.stringify(bad)),{code:'invalid-save-state'});
  }

  function fixture(variant) {
    const bytes=Buffer.from(json(variant));
    const binding={...row.binding,readerVersion:readerVersionForPack(variant),packSha256:sha(bytes),
      bundleSha256:digest({fixture:sha(bytes)}),path:'fixture.json'};
    return {binding,reader:()=>consumer({manifest:[binding],readPack:()=>bytes,sha256:sha})};
  }
  const missingRelocation=structuredClone(pack);
  missingRelocation.world.fieldwork.relocations=[];
  const invalid=fixture(missingRelocation);
  await assert.rejects(invalid.reader().createRun(invalid.binding,7),{code:'invalid-pack'});

  const {departure:unused,...plain}=mapping;
  const fake=compileCandidateComparison(original,rowId,ledger[rowId],{...plain,actions:plain.actions.map(([verb,id])=>
    [id===plan.key?'read':verb,id])});
  const falseIds=idsOf(fake.sourceMap);
  const falseOffer=fake.pack.world.negotiation.offers[0];
  falseOffer.requires.push(rule.resultFact);
  falseOffer.basisAction={...offer.basisAction,actionId:falseIds.get(plan.key)};
  const readOnly=fixture(fake.pack);
  const fakeStart=await readOnly.reader().createRun(readOnly.binding,7);
  const onlyRead=route.reduce((current,id)=>advance(current,command,falseIds.get(id)),fakeStart);
  assert.deepEqual(result(await cold(readOnly.reader,onlyRead)),expected);
  assert.equal(snapshot(onlyRead).history[plan.basis-1].event.type,'researched');
  assert(!snapshot(onlyRead).history.some(({event})=>event.type==='relocated'));
  const rebound=JSON.parse(onlyRead.raw);
  rebound.binding=archive[0].binding;
  await assert.rejects(fresh().loadSave(JSON.stringify(rebound)),{code:'invalid-save-state'});
  assert.throws(()=>compileCandidateComparison(original,rowId,ledger[rowId],{...mapping,actions:plain.actions.map(([verb,id])=>
    [id===plan.key?'read':verb,id])}),new RegExp(map.departure.action+'：'));
  if(!plan.materials) {
    const noRoutes=structuredClone(pack);
    noRoutes.world.fieldwork.routes=[];
    const stranded=fixture(noRoutes);
    const waiting=route.slice(0,stop+1).reduce((current,id)=>advance(current,command,ids.get(id)),
      await stranded.reader().createRun(stranded.binding,7));
    assert.equal(snapshot(waiting).actorPositions['point-site1-3'],'site1');
    assert(evidence(waiting).some(([id])=>id==='escort'));
    deny(await cold(stranded.reader,waiting),next,'unavailable');
  }
  return {row:rowId,binding:row.binding,sourceMapSha256:row.sourceMapSha256,actors:rule.actors,
    route:expected,revisit:revisitExpected,basisRevision:plan.basis,refused:refusal.length};
}

const [partial,oldPartial]=await Promise.all([openPartialDirectory(read),openOldPartial(prior.read)]);
assert.deepEqual([prior.directory.rows.size,directory.rows.size,oldPartial.cases.size,partial.cases.size],[59,62,2,2]);
assert.deepEqual([...directory.rows.keys()].filter(id=>!prior.directory.rows.has(id)).sort(),Object.keys(plans).sort());
const distPins=value=>Object.fromEntries(Object.entries(value.runtime).filter(([id])=>id.startsWith('dist/')));
assert.deepEqual(distPins(directory.fingerprints),distPins(prior.directory.fingerprints));
assert.equal(directory.fingerprints.runtime['tools/unified/consumer-core.mjs'],
  prior.directory.fingerprints.runtime['tools/unified/consumer-core.mjs']);
for(const [id,previous] of prior.directory.rows) {
  const current=directory.rows.get(id);
  assert.deepEqual({...current,runtimeSha256:null},{...previous,runtimeSha256:null},id);
  assert.equal(slotKey(current),oldSlot(previous),id);
  assert.deepEqual(await read(current.binding.path),await prior.read(previous.binding.path),id);
  assert.deepEqual(await read(current.sourceMap),await prior.read(previous.sourceMap),id);
}
for(const [id,previous] of oldPartial.cases) {
  const current=partial.cases.get(id);
  assert.deepEqual({...current,runtimeSha256:null},{...previous,runtimeSha256:null},id);
  assert.equal(partialSlotKey(current),oldPartialSlot(previous),id);
  assert.deepEqual(await read(current.binding.path),await prior.read(previous.binding.path),id);
  assert.deepEqual(await read(current.sourceMap),await prior.read(previous.sourceMap),id);
  const active=await oldPartial.consumer().createRun(previous.binding,previous.seed);
  const first=active.view().actions.find(action=>action.enabled&&action.id.startsWith('read:'));
  await cold(partial.consumer,advance(active,command,first.id));
}
const preserved=['royal-mandate.r07','uprising.r07','war.r07','cult.r09'];
for(const id of preserved) {
  const {session}=await execute(prior,prior.directory.rows.get(id),primaryRoutes[id]);
  await cold(directory.consumer,session);
}
const cases=[];
for(const [id,plan] of Object.entries(plans)) cases.push(await verifyCase(id,plan));
console.log(json({cases,preserved:59,partials:2,runtimeSha256:directory.catalog.runtimeSha256,coldRegressions:preserved}));
