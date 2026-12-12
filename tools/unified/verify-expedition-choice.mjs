import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';
import {primaryRoutes} from './routes.mjs';

const [root,baseline,reference,legacy,training,trainingBuild]=process.argv.slice(2);
assert(root&&baseline&&reference&&legacy&&training&&trainingBuild,
  'Usage: node tools/unified/verify-expedition-choice.mjs BUILD BASELINE REFERENCE LEGACY_READER TRAINING_READER TRAINING_BUILD');
const from=(dir,file)=>import(pathToFileURL(resolve(dir,file)));
const readJson=async filename=>JSON.parse(await readFile(filename));
const [build,prior]=await Promise.all([loadBuild(resolve(root)),loadBuild(resolve(baseline))]);
const {directory,read,buildV03Command:command}=build;
const {createFixedCaseConsumer:oldConsumer}=await from(legacy,'tools/fixed-case/consumer.mjs');
const {createFixedCaseConsumer:trainingConsumer}=await from(training,'tools/fixed-case/consumer.mjs');
const {createFixedCaseConsumer}=await from(root,'tools/unified/consumer-core.mjs');
const {stageTwoPack}=await from(reference,'dist/v03-overlay.mjs');
const {buildV03Command:legacyCommand}=await from(legacy,'dist/v03-adapter.mjs');
const base=await readJson(join(reference,'dist/v03-expedition.json')), stage2=await readJson(join(reference,'dist/v03-stage2.json'));
const oldPack=stageTwoPack(base,stage2,'indecisive'), oldBytes=Buffer.from(JSON.stringify(oldPack));
const oldBinding={contract:'legacy-v03',readerVersion:'1',caseId:oldPack.id,configId:oldPack.configId,
  packVersion:oldPack.version,packSha256:sha(oldBytes),bundleSha256:null,path:'granary.json'};
const old=()=>oldConsumer({manifest:[oldBinding],readPack:()=>oldBytes});
const native=await from(reference,'dist/v03-engine.mjs');
const row=directory.rows.get('war.r07'), sourceMap=await directory.sourceMap(row);
const ids=new Map([...pointers(sourceMap)].map(([id,pointer])=>[pointer.sourceId,id]));
const pack=await readJson(join(root,'unified',row.binding.path));
const fresh=directory.consumer, start=await fresh().createRun(row.binding,row.seed);
const oldStart=await old().createRun(oldBinding,0);
const actorIds=['royal-coach','escort'], last=session=>snapshot(session).history.at(-1).event;
const score=report=>report?.score??report?.breakdown?.total;
const time=session=>session.view().elapsed;

function advance(session,builder,id) {
  const view=session.view();
  const result=session.submit(builder(view,choose(view,new Map(),id)));
  assert(result.ok,id+' '+JSON.stringify(result.reason));
  return result.session;
}
function advanceRoute(session,builder,route) {
  const stages=new Map();
  for(const id of route) {
    session=advance(session,builder,id);
    stages.set(id,session);
  }
  return stages;
}
async function cold(factory,session) {
  const restored=await factory().loadSave(session.raw);
  assert.equal(restored.raw,session.raw);
  assert.deepEqual(restored.view(),session.view());
  assert.deepEqual(restored.reviewField(),session.reviewField());
  return restored;
}
function deny(session,id,template,args) {
  const raw=session.raw;
  const action=(template??session).view().actions.find(action=>action.id===id)??{id};
  const result=session.submit(command(session.view(),action,args));
  assert.equal(result.ok,false,id);
  assert.equal(result.session,undefined,id);
  assert.equal(session.raw,raw,id);
}
function take(session,id) {
  return advance(session,command,ids.get(id));
}
const play=route=>advanceRoute(start,command,route.map(id=>ids.get(id)));
const send=ids.get('manual-return'), normal='personal-confirm', privateChoice='choose-return', explain='explain-return';
const leave='ask-both-to-leave';
const checkEnd=(session,ending,elapsed,points)=>{
  const v=session.view();
  assert.deepEqual([v.phase,v.report.endingId,v.elapsed,score(v.report)],['complete',ending,elapsed,points]);
};

assert.equal(row.seed,0);
assert.equal(row.binding.readerVersion,'unified-4');
assert.equal(sourceMap.source.profilePath,'dist/v03-stage2.json#/profiles/indecisive');
assert(!JSON.stringify(sourceMap.source).includes('war-r07-pack'));
const calibrationBytes=await readFile(join(reference,'test/fixtures/calibration.json'));
assert.equal(sha(calibrationBytes),'f2b26baa9db08ba6529d1cdf63c65ea788599d3b2db717454590a644d26463c9');
const calibration=JSON.parse(calibrationBytes).indecisive;
const routeChecks=[];
async function verifyRoute(name,route,firstEntrance,elapsed,points) {
  const ending=route.at(-1), world=play(route), legacyRuns=advanceRoute(oldStart,legacyCommand,route);
  for(const id of route.slice(0,-1)) {
    assert.equal(time(world.get(ids.get(id))),time(legacyRuns.get(id)),id);
  }
  const identified=world.get(ids.get('identify'));
  const proof=identified.view().identity;
  assert.equal(proof.confirmed,true);
  assert.deepEqual(proof.verifiedSources,['M','R']);
  assert.equal(snapshot(identified).firstEntrance,firstEntrance);
  assert.equal(snapshot(identified).evidence.includes('gate-log'),firstEntrance==='gate');
  assert.equal(snapshot(identified).evidence.includes('freight-log'),firstEntrance==='freight');
  for(const id of [leave,explain].filter(id=>route.includes(id))) {
    const checkpoint=await cold(fresh,world.get(ids.get(id)));
    await cold(old,legacyRuns.get(id));
    const event=last(checkpoint);
    assert.equal(checkpoint.view().consentReceipt,null);
    deny(checkpoint,send);
    if(id===leave) {
      assert.deepEqual([event.type,event.actors,event.from,event.to],['relocated',actorIds,'z05','warehouse-outside']);
      assert(actorIds.every(actor=>snapshot(checkpoint).actorPositions[actor]==='warehouse-outside'));
      assert(!checkpoint.view().sceneActors.some(actor=>actorIds.includes(actor.id)));
      assert(!checkpoint.view().region.nodes.some(node=>node.id==='warehouse-outside'));
      assert(!pack.world.links.some(link=>link.to==='warehouse-outside'||link.from==='warehouse-outside'));
    } else {
      assert.deepEqual([event.type,event.target,event.facts],['researched','granary-medic',['return-explained']]);
      assert.equal(pack.world.facts.find(fact=>fact.id==='return-explained').source,'M');
    }
  }
  const confirmed=await cold(fresh,world.get(ids.get(ending)));
  const oldEnd=await cold(old,legacyRuns.get(ending));
  const {consentReceipt}=confirmed.view(), basis=ending===privateChoice?leave:explain;
  assert.deepEqual([consentReceipt.offerId,consentReceipt.basisRevision,consentReceipt.recipientId,consentReceipt.consent],
    [ending,world.get(ids.get(basis)).view().revision,'warehouse-guest',true]);
  assert.equal(last(confirmed).basisRevision,consentReceipt.basisRevision);
  assert.equal(confirmed.view().report,null);
  assert.equal(confirmed.view().phase,'explore');
  assert.equal(time(confirmed),elapsed);
  assert.equal(confirmed.view().actions.find(action=>action.id===send).cost,0);
  deny(confirmed,send,confirmed,{targetId:'royal-coach'});
  const saved=await cold(fresh,take(confirmed,'manual-return'));
  checkEnd(saved,ending,elapsed,points);
  checkEnd(oldEnd,ending,elapsed,points);
  assert.equal(saved.view().revision,oldEnd.view().revision+1);
  assert.equal(last(saved).type,'returned');
  await assert.rejects(fresh().loadSave(oldEnd.raw),{code:'unsupported-reader'});
  routeChecks.push({name,elapsed,points,revision:saved.view().revision,receipt:consentReceipt,archive:sha(saved.raw)});
  return {world,legacyRuns,confirmed};
}
const verifiedRoutes={};
for(const key of ['gate-other','freight-other','gate-optimal','freight-optimal']) {
  const route=calibration[key];
  verifiedRoutes[key]=await verifyRoute(key,route.actions,route.firstEntrance,route.elapsed,route.score.total);
  let oldState=native.createV03Run(0,'indecisive');
  for(const id of route.actions) {
    const view=native.v03View(oldState);
    const result=native.v03Dispatch(oldState,legacyCommand(view,choose(view,new Map(),id)));
    assert(result.ok,id);
    oldState=result.state;
  }
  assert.deepEqual(native.loadV03Save(JSON.stringify(oldState),'indecisive'),oldState);
  assert.deepEqual([oldState.elapsed,score(oldState.report),oldState.report.endingId],
    [route.elapsed,route.score.total,route.endingId]);
}
const gate=calibration['gate-optimal'].actions.slice(0,-2);
for(const preparation of [[leave,explain],[explain,leave]]) for(const near of [normal,privateChoice]) {
  const ready=play([...gate,...preparation]).get(ids.get(preparation.at(-1)));
  const status=await cold(fresh,ready);
  assert.deepEqual([normal,privateChoice].map(id=>status.view().actions.find(a=>a.id===ids.get(id)&&a.enabled)?.cost),[2,1]);
  await verifyRoute(preparation.join(' → ')+' → '+near,[...gate,...preparation,near],'gate',near===normal?22:21,near===normal?52:74);
}
const readyNormal=verifiedRoutes['gate-other'].world.get(ids.get(explain));
const readyPrivate=verifiedRoutes['gate-optimal'].world.get(ids.get(leave));
const readyNormalOld=verifiedRoutes['gate-other'].legacyRuns.get(explain);
const readyPrivateOld=verifiedRoutes['gate-optimal'].legacyRuns.get(leave);
const scoped=verifiedRoutes['gate-optimal'].world.get(ids.get('post-warehouse'));
deny(scoped,ids.get(leave),readyPrivate);
deny(scoped,ids.get(explain),readyNormal);
deny(verifiedRoutes['gate-optimal'].world.get(ids.get('identify')),ids.get(privateChoice),readyPrivate);
for(const concern of ['ask-coach','ask-escort']) {
  const incomplete=play(gate.filter(id=>id!==concern)).get(ids.get('identify'));
  deny(incomplete,ids.get(leave),readyPrivate);
}
deny(verifiedRoutes['gate-other'].world.get(ids.get('identify')),ids.get(normal),readyNormal);
const ordinaryGate=calibration['gate-other'].actions;
const originalRoute=[ordinaryGate[0],'take-original','ask-courier',...ordinaryGate.slice(1,ordinaryGate.indexOf(explain))];
const withOriginal=await cold(fresh,play(originalRoute).get(ids.get('identify')));
assert(withOriginal.view().box.items.some(item=>item.instanceId==='receipt-1'));
assert(snapshot(withOriginal).evidence.includes('seal'));
deny(withOriginal,ids.get(leave),readyPrivate);
deny(withOriginal,ids.get(privateChoice),readyPrivate);
for(const [key,role] of [['coach-concern','royal-coach'],['receiver-concern','escort']]) {
  assert.deepEqual(pack.world.facts.filter(f=>f.id===key).map(f=>[f.kind,f.source]),[['claim',role]]);
}

function fixture(pack,version='unified-4') {
  const bytes=Buffer.from(JSON.stringify(pack)), packSha256=sha(bytes);
  const binding={...row.binding,packSha256,readerVersion:version};
  return {binding,reader:createFixedCaseConsumer({manifest:[binding],readPack:()=>bytes,sha256:sha})};
}
for(const [ending,fact] of [[normal,'return-explained'],[privateChoice,'both-stepped-out']]) {
  const fake=structuredClone(pack), offer=fake.world.negotiation.offers.find(offer=>offer.id===ending);
  fake.world.fieldwork.topics.push({id:'read-a-copy',target:'granary-medic',at:'z05',kind:'read',records:[fact],requires:[],cost:1});
  if(ending===privateChoice) {
    fake.world.fieldwork.relocations=[];
    const rejected=fixture(fake);
    await assert.rejects(rejected.reader.createRun(rejected.binding,0),{code:'invalid-pack'});
    delete offer.basisAction;
  }
  const probe=fixture(fake);
  let session=await probe.reader.createRun(probe.binding,0);
  for(const id of gate) session=take(session,id);
  session=advance(session,command,'read:granary-medic:read-a-copy');
  assert.deepEqual(last(session).facts,[fact]);
  if(ending===normal) deny(session,ids.get(ending));
  else {
    // The old fact-only policy can accept this. A new reader will not replay it as a bound action.
    const falseConsent=take(session,ending);
    assert(actorIds.every(actor=>snapshot(falseConsent).actorPositions[actor]==='z05'));
    const changed=JSON.parse(falseConsent.raw);
    changed.binding=JSON.parse(start.raw).binding;
    await assert.rejects(fresh().loadSave(JSON.stringify(changed)),{code:'invalid-save-state'});
  }
}
const half=structuredClone(pack);
half.world.facts.push({id:'half-visit',kind:'fact',source:'warehouse',label:'验收记录',text:'验收记录'});
half.world.fieldwork.relocations.push({...half.world.fieldwork.relocations[0],id:'one-person-leaves',
  actors:['royal-coach'],resultFact:'half-visit'});
half.world.negotiation.offers[1].visibleWith=[];
const halfProbe=fixture(half);
let onlyOne=await halfProbe.reader.createRun(halfProbe.binding,0);
for(const id of gate) onlyOne=take(onlyOne,id);
onlyOne=advance(onlyOne,command,'relocate:warehouse-guest:one-person-leaves');
assert.deepEqual(actorIds.map(actor=>snapshot(onlyOne).actorPositions[actor]),['warehouse-outside','z05']);
deny(onlyOne,ids.get(leave),readyPrivate);
deny(onlyOne,ids.get(privateChoice));
const forged=JSON.parse(verifiedRoutes['gate-optimal'].confirmed.raw);
forged.state.actorPositions.escort='z05';
await assert.rejects(fresh().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
const forgedReceipt=JSON.parse(verifiedRoutes['gate-optimal'].confirmed.raw);
forgedReceipt.state.consentReceipt.basisRevision--;
forgedReceipt.state.history.at(-1).event.basisRevision--;
await assert.rejects(fresh().loadSave(JSON.stringify(forgedReceipt)),{code:'invalid-save-state'});
const wrongReader=fixture(pack,'unified-1');
await assert.rejects(wrongReader.reader.createRun(wrongReader.binding,0),{code:'pack-reader-mismatch'});

const expiry=[];
for(const [ending,world,legacyReady,lastGood] of [[normal,readyNormal,readyNormalOld,33],[privateChoice,readyPrivate,readyPrivateOld,34]]) {
  for(const elapsed of [lastGood,lastGood+1]) {
    let session=world, legacySession=legacyReady;
    const move=id=>{
      session=take(session,id);
      legacySession=advance(legacySession,legacyCommand,id);
    };
    if((elapsed-time(session))%2) for(const id of ['warehouse-post','post-gate','gate-station','station-warehouse']) move(id);
    while(time(session)<elapsed) for(const id of ['warehouse-post','post-warehouse']) move(id);
    assert.equal(time(session),elapsed);
    assert.equal(time(legacySession),elapsed);
    session=await cold(fresh,session);
    legacySession=await cold(old,legacySession);
    const result=await cold(fresh,take(session,ending));
    const legacyResult=await cold(old,advance(legacySession,legacyCommand,ending));
    if(elapsed===lastGood) {
      assert.equal(time(result),35);
      assert(result.view().consentReceipt);
      const archive=await cold(fresh,take(result,'manual-return'));
      checkEnd(archive,ending,35,score(legacyResult.view().report));
    } else {
      assert.deepEqual([result.view().phase,time(result),result.view().consentReceipt,last(result).type],['failed',36,null,'exhausted']);
      assert.deepEqual([legacyResult.view().phase,time(legacyResult)],['failed',36]);
    }
    expiry.push({ending,elapsed,after:time(result),phase:result.view().phase});
  }
}

async function compareDirectories() {
  const {slotKey,partialSlotKey}=await from(root,'tools/unified/slots.mjs');
  const oldSlots=await from(baseline,'tools/unified/slots.mjs');
  const {openPartialDirectory}=await from(root,'tools/unified/directory.mjs');
  const oldPartialDirectory=await from(baseline,'tools/unified/directory.mjs');
  const [partial,priorPartial]=await Promise.all([openPartialDirectory(read),oldPartialDirectory.openPartialDirectory(prior.read)]);
  assert.deepEqual([directory.rows.size,prior.directory.rows.size,partial.cases.size,priorPartial.cases.size],[52,51,2,2]);
  async function sameEntry(previous,next,key) {
    assert.deepEqual({...next,runtimeSha256:null},{...previous,runtimeSha256:null});
    assert.deepEqual(await read(next.binding.path),await prior.read(previous.binding.path));
    assert.deepEqual(await read(next.sourceMap),await prior.read(previous.sourceMap));
    assert.equal(key,previous.rowId);
  }
  for(const [id,previous] of prior.directory.rows) {
    const next=directory.rows.get(id);
    await sameEntry(previous,next,id);
    assert.equal(slotKey(next),oldSlots.slotKey(previous));
  }
  for(const [id,previous] of priorPartial.cases) {
    const next=partial.cases.get(id);
    await sameEntry(previous,next,previous.rowId);
    assert.equal(partialSlotKey(next),oldSlots.partialSlotKey(previous));
    const first=previous.rowId==='reform.r04'?'read:reform-copy:arrival-copy':'read:courier:read-receipt';
    const priorRun=advance(await priorPartial.consumer().createRun(previous.binding,previous.seed),command,first);
    await cold(partial.consumer,priorRun);
    const currentRun=advance(await partial.consumer().createRun(next.binding,next.seed),command,first);
    assert.equal(currentRun.raw,priorRun.raw);
  }
  for(const [id,trim] of [['uprising.r05',-1],['reform.r11',-2],['cult.r06',-3]]) {
    const route=primaryRoutes[id].slice(0,trim);
    const historical=await execute(prior,prior.directory.rows.get(id),route);
    await cold(fresh,historical.session);
    const rerun=await execute(build,directory.rows.get(id),route);
    assert.equal(rerun.session.raw,historical.session.raw);
    if(id==='uprising.r05') assert.equal(time(rerun.session)-historical.steps.at(-2).elapsed,1);
  }
}
await compareDirectories();
const [historicalEntry]=await readJson(join(trainingBuild,'manifest.json'));
assert.equal(historicalEntry.packSha256,'0d01bd0ea97e473d53953efca5540c3607b8885e553fd2893d39bd27816a451c');
assert.equal(historicalEntry.bundleSha256,'ae515a3172eca591809ba925b649a96609e46024bef83a1452c9bf51e81cfa8b');
const trainingBytes=await readFile(join(trainingBuild,historicalEntry.path));
const historical=()=>trainingConsumer({manifest:[historicalEntry],readPack:()=>trainingBytes});
const trainingMap=await readJson(join(trainingBuild,'source-maps',historicalEntry.caseId+'.json'));
const formerIds=new Map([...pointers(trainingMap)].map(([id,pointer])=>[pointer.id,id]));
const {plans}=await from(training,'test/war-r07-routes.mjs');
const trainingEnd=advanceRoute(await historical().createRun(historicalEntry,7),legacyCommand,
  plans.private.main.map(id=>formerIds.get(id))).get(formerIds.get('send'));
await cold(historical,trainingEnd);
assert.deepEqual([trainingEnd.view().revision,time(trainingEnd),score(trainingEnd.view().report)],plans.private.result);
await assert.rejects(fresh().loadSave(trainingEnd.raw),{code:'unsupported-reader'});
console.log(JSON.stringify({full:52,fullAdded:1,partial:2,routeChecks,expiry,training:sha(trainingEnd.raw)},null,2));
