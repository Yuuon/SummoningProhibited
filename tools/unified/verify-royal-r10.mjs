import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {royalR10Mappings} from '../story-migration/royal-r10-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {alternateRoutes,primaryRoutes} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacyRoot,data]=process.argv.slice(2);
assert(root&&baseline&&legacyRoot&&data,'Usage: node tools/unified/verify-royal-r10.mjs BUILD_56 BUILD_55 LEGACY_READER CANDIDATE_DATA');
const from=(dir,path)=>import(pathToFileURL(resolve(dir,path)));
const [build,prior]=await Promise.all([loadBuild(root),loadBuild(baseline)]);
const {directory,read,buildV03Command:command}=build;
const {createFixedCaseConsumer:worldConsumer}=await from(root,'tools/unified/consumer-core.mjs');
const {openPartialDirectory}=await from(root,'tools/unified/directory.mjs');
const {openPartialDirectory:openOldPartial}=await from(baseline,'tools/unified/directory.mjs');
const {slotKey,partialSlotKey}=await from(root,'tools/unified/slots.mjs');
const {slotKey:oldSlot,partialSlotKey:oldPartialSlot}=await from(baseline,'tools/unified/slots.mjs');
const {createFixedCaseConsumer:legacyConsumer}=await from(legacyRoot,'tools/fixed-case/consumer.mjs');
const {buildV03Command:oldCommand}=await from(legacyRoot,'dist/v03-adapter.mjs');
const rowId='royal-mandate.r10', row=directory.rows.get(rowId), map=await directory.sourceMap(row);
const oldBytes=await readFile(join(data,map.source.file)), source=JSON.parse(oldBytes), bytes=await read(row.binding.path);
const pack=JSON.parse(bytes), mapping=royalR10Mappings[rowId];
const ledger=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url))).rows[rowId];
const ids=new Map([...pointers(map)].map(([id,entry])=>[entry.id,id]));
const oldBinding={contract:'legacy-v03',caseId:source.id,configId:source.configId,packVersion:source.version,
  packSha256:sha(oldBytes),readerVersion:'1',bundleSha256:null,path:map.source.file};
const old=()=>legacyConsumer({manifest:[oldBinding],readPack:()=>oldBytes}), fresh=directory.consumer;
const pointer=(object,path)=>path.slice(1).split('/').reduce((value,key)=>value?.[key],object);
const stateFields=session=>['position','phase','revision','elapsed'].map(key=>session.view()[key]);
const evidence=session=>session.view().evidence.map(({id,kind})=>[id,kind]);
const last=session=>snapshot(session).history.at(-1).event;
const receipts=session=>session.view().consentReceipt;
const result=session=>[session.view().revision,session.view().elapsed,session.view().report?.score??session.view().report?.breakdown.total,
  session.view().report?.endingId];

function advance(session,builder,id) {
  const view=session.view(), option=choose(view,new Map(),id);
  const changed=session.submit(builder(view,option));
  assert(changed.ok,id+' '+JSON.stringify(changed.reason));
  return changed.session;
}
function request(session,builder,id) {
  const view=session.view();
  return builder(view,view.actions.find(action=>action.id===id)??{id});
}
function deny(session,original,code,args=original.args) {
  const raw=session.raw;
  const result=session.submit({...original,revision:session.view().revision,args});
  assert.equal(result.ok,false,original.actionId);
  assert.equal(result.session,undefined);
  assert.equal(session.raw,raw);
  if(code) assert.equal(result.reason.code,code,original.actionId);
}
async function cold(make,session) {
  const restored=await make().loadSave(session.raw);
  assert.equal(restored.raw,session.raw);
  assert.deepEqual(restored.view(),session.view());
  assert.deepEqual(restored.reviewField(),session.reviewField());
  return restored;
}

assert.equal(oldBinding.packSha256,mapping.sha256);
assert.equal(row.binding.readerVersion,'unified-6');
assert.equal(row.binding.packSha256,sha(bytes));
assert.deepEqual([Object.keys(map.actions).length,Object.keys(map.edges).length,pack.story.nodes.length],[11,6,9]);
assert.deepEqual(ledger.candidate.agreements,['accept','agree']);
assert.equal(pack.evaluation.best.offer,'agree');
for(const [i,action] of source.actions.entries()) assert.equal(map.actions[ids.get(action.id)].path,'/actions/'+i);
for(const [i,edge] of source.edges.entries()) assert.equal(map.edges[ids.get(edge.id)].path,'/edges/'+i);
for(const [offerId,expected] of [['agree',['truth','safe']],['accept',['fake','safe']]]) {
  const offer=pack.world.negotiation.offers.find(({id})=>id===offerId);
  assert.strictEqual(pointer(source,map.agreements[offerId]),source.fieldNegotiation.agreements[offerId]);
  assert.deepEqual([...offer.requiredActions.map(({record})=>record)],expected);
  assert.deepEqual(offer.requires,expected.filter(fact=>fact!=='fake'));
  assert.deepEqual(offer.visibleWith,[]);
  const entry=map.actions[ids.get(offerId)];
  assert.equal(entry.agreement,map.agreements[offerId]);
  assert.deepEqual(pointer(source,entry.requires),expected);
  assert.deepEqual(pointer(source,entry.excludes),offer.excludes);
  assert.equal(pointer(source,entry.identity),true);
  for(const [i,proof] of entry.requiredActions.entries()) {
    const required=offer.requiredActions[i];
    assert.deepEqual([proof.actionId,pointer(source,proof.target),pointer(source,proof.at),pointer(source,proof.requires)],
      [required.actionId,required.target,required.at,required.record]);
    assert.equal(pointer(source,proof.action),map.actions[required.actionId].id);
    assert.equal(pointer(source,proof.record),required.record);
    assert.equal(pointer(source,proof.source).source,required.target);
    if(required.record==='fake') assert.deepEqual([pointer(source,proof.identity),pointer(source,proof.opening)],[true,'open']);
  }
  const hint=pointer(source,entry.evidenceRequired);
  assert.equal(pack.story.choices[ids.get(offerId)].evidenceRequired,typeof hint==='string'?hint:hint.text);
}

const compile=(mapping,document=source,record=ledger)=>{
  if(document===source) return compileCandidateComparison(oldBytes,rowId,record,mapping);
  const changed=Buffer.from(json(document)), sha256=sha(changed);
  return compileCandidateComparison(changed,rowId,{...record,candidate:{...record.candidate,sha256}},{...mapping,sha256});
};
const shuffled={...mapping,actions:[...mapping.actions].reverse()};
assert.deepEqual(compile(shuffled).pack,pack);
assert.deepEqual(compile(shuffled).sourceMap,map);
const shuffledLedger=structuredClone(ledger);
shuffledLedger.candidate.agreements.reverse();
assert.deepEqual(compile(mapping,source,shuffledLedger).sourceMap,map);
const swapped=structuredClone(source);
[swapped.actions[8],swapped.actions[9]]=[swapped.actions[9],swapped.actions[8]];
const swappedResult=compile(shuffled,swapped);
assert.equal(swappedResult.pack.evaluation.best.offer,'agree');
assert.equal(swappedResult.sourceMap.actions[ids.get('accept')].path,'/actions/8');
assert.equal(swappedResult.sourceMap.actions[ids.get('agree')].path,'/actions/9');
assert.deepEqual(swappedResult.sourceMap.agreements,map.agreements);
assert.throws(()=>compile({...mapping,agreementActions:{agree:['do-truth','do-safe'],accept:['do-safe']}}),/\/actions\/9\/requires/);
assert.throws(()=>compile({...mapping,agreementActions:{...mapping.agreementActions,unknown:['do-safe']}}),/\/fieldNegotiation\/agreements/);
const wrongSource=structuredClone(source);
delete wrongSource.actions[5].visibleWhen.completedAction;
assert.throws(()=>compile(mapping,wrongSource),/\/actions\/5\/grant/);
const duplicate=structuredClone(ledger);
duplicate.candidate.agreements=['agree','agree'];
assert.throws(()=>compile(mapping,source,duplicate),/\/fieldNegotiation\/agreements/);

const start=await fresh().createRun(row.binding,7), oldStart=await old().createRun(oldBinding,7);
const loadPair=pair=>Promise.all([cold(fresh,pair[0]),cold(old,pair[1])]);
function play(route,pair=[start,oldStart]) {
  let [world,legacy]=pair;
  for(const id of route) {
    world=advance(world,command,ids.get(id));
    legacy=advance(legacy,oldCommand,id);
    assert.deepEqual(stateFields(world),stateFields(legacy),id);
    assert.deepEqual(evidence(world),evidence(legacy),id);
  }
  return [world,legacy];
}
const common=['do-id-b','go-0-1','do-id-a','go-1-2','identify','open'];
const truth=primaryRoutes[rowId], claim=alternateRoutes[rowId];
const near={agree:await loadPair(play(truth.slice(0,-2))),accept:await loadPair(play(claim.slice(0,-2)))};
const offerCommand={
  agree:request(near.agree[0],command,ids.get('agree')),accept:request(near.accept[0],command,ids.get('accept')),
  truth:request(play(truth.slice(0,3))[0],command,ids.get('do-truth')),
  claim:request(play(common)[0],command,ids.get('do-fake')),
  safety:request(play(common)[0],command,ids.get('do-safe')),
};

const proofs={};
for(const [id,score,evidenceRevisions] of [['agree',104,[4,8]],['accept',84,[7,8]]]) {
  const other=id==='agree'?'accept':'agree';
  const staged=near[id];
  const [world,legacy]=await loadPair(play([id],staged));
  const receipt=receipts(world);
  assert.deepEqual([receipt.recipientId,receipt.at,receipt.offerId,receipt.consent,receipt.revision],['subject','site2',id,true,9]);
  assert.deepEqual(receipt.actionBasis.map(({revision})=>revision),evidenceRevisions);
  assert.deepEqual(last(world).actionBasis,receipt.actionBasis);
  for(const entry of receipt.actionBasis) {
    const used=snapshot(world).history[entry.revision-1];
    assert.deepEqual([used.id,used.event.target,used.event.at],[entry.actionId,entry.target,entry.at]);
    assert(used.event.facts.includes(entry.record));
    if(entry.record==='fake') assert.equal(entry.openedRevision,6);
  }
  const returnCommand=request(world,command,ids.get('send'));
  deny(staged[0],returnCommand,'unavailable');
  deny(world,returnCommand,'unavailable',{...returnCommand.args,targetId:'point-site2-3'});
  deny(staged[0],offerCommand[id],'unavailable',{...offerCommand[id].args,offerId:other});
  deny(staged[0],offerCommand[other],'worldConditionRequired');
  deny(staged[0],offerCommand[id],'unavailable',{...offerCommand[id].args,targetId:'point-site2-3'});
  deny(world,offerCommand[id],'unavailable');
  deny(world,offerCommand[other],'unavailable');
  const archives=await loadPair(play(['send'],[world,legacy]));
  assert.deepEqual(archives.map(result),[[10,9,score,id],[10,9,score,id]]);
  assert.deepEqual(archives[0].view().report.outcome,source.fieldNegotiation.agreements[id].outcome);
  assert.equal(last(archives[0]).offer,id);
  deny(archives[0],returnCommand,'unavailable');
  const swap=JSON.parse(world.raw);
  swap.state.consentReceipt.offerId=other;
  swap.state.history.at(-1).args.offerId=other;
  swap.state.history.at(-1).event.offer=other;
  await assert.rejects(fresh().loadSave(JSON.stringify(swap)),{code:'invalid-save-state'});
  const wrongRevision=JSON.parse(world.raw);
  wrongRevision.state.consentReceipt.actionBasis[0].revision--;
  wrongRevision.state.history.at(-1).event.actionBasis[0].revision--;
  await assert.rejects(fresh().loadSave(JSON.stringify(wrongRevision)),{code:'invalid-save-state'});
  const wrongPlace=JSON.parse(world.raw);
  wrongPlace.state.consentReceipt.at='site1';
  wrongPlace.state.history.at(-1).event.at='site1';
  await assert.rejects(fresh().loadSave(JSON.stringify(wrongPlace)),{code:'invalid-save-state'});
  await assert.rejects(fresh().loadSave(archives[1].raw),{code:'unsupported-reader'});
  proofs[id]=receipt;
}

const ready=play(common);
const safe=play(['do-safe'],ready);
const onlyClaim=play(['do-fake'],ready);
const onlyTruth=play([...truth.slice(0,7)]);
for(const id of ['agree','accept']) {
  const [blocked]=safe;
  const action=blocked.view().actions.find(action=>action.id===ids.get(id));
  assert.equal(action.enabled,false);
  assert.equal(action.disabledReason.text,pack.story.choices[ids.get(id)].evidenceRequired);
  deny(blocked,offerCommand[id],'worldConditionRequired');
  deny(safe[1],request(near[id][1],oldCommand,id),'evidenceRequired');
}
deny(onlyClaim[0],offerCommand.accept,'worldConditionRequired');
deny(onlyTruth[0],offerCommand.agree,'worldConditionRequired');
deny(onlyClaim[1],request(near.accept[1],oldCommand,'accept'),'evidenceRequired');
deny(onlyTruth[1],request(near.agree[1],oldCommand,'agree'),'evidenceRequired');
deny(onlyClaim[0],offerCommand.claim,'alreadyDone');
assert.deepEqual(evidence(onlyClaim[0]).find(([id])=>id==='fake'),['fake','claim']);
deny(play(['go-2-1'],onlyClaim)[0],offerCommand.truth,'unavailable');
deny(onlyTruth[0],offerCommand.claim,'unavailable');
deny(play(common.slice(0,-1))[0],offerCommand.claim,'unavailable');
deny(play(common.slice(0,-2))[0],offerCommand.claim,'unavailable');
const rejected=await loadPair(play(['do-refusal0'],ready));
assert.deepEqual(stateFields(rejected[0]),['site2','explore',7,7]);
for(const id of ['agree','accept','truth','claim','safety']) deny(rejected[0],offerCommand[id],'unavailable');
for(const id of ['agree','accept','send']) deny(rejected[1],request(near.agree[1],oldCommand,id),'unavailable');
deny(rejected[0],request(near.agree[0],command,ids.get('send')),'unavailable');

for(const [steps,expected] of [
  [[...common,'do-safe','do-fake','accept','send'],[10,9,84,'accept']],
  [[...common.slice(0,-2),'do-safe',...common.slice(-2),'do-fake','accept','send'],[10,9,84,'accept']],
  [[...common.slice(0,-2),'do-safe',...common.slice(-2),'go-2-1','do-truth','go-1-2','agree','send'],[12,11,100,'agree']],
]) assert.deepEqual((await loadPair(play(steps))).map(result),[expected,expected]);

const expiry={};
for(const id of ['agree','accept']) {
  for(const elapsed of [30,31]) {
    const delta=elapsed-near[id][0].view().elapsed;
    const laps=[...(delta%2?['go-2-0','go-0-1','go-1-2']:[]),
      ...Array.from({length:Math.floor(delta/2)-(delta%2)},()=>['go-2-0','go-0-2']).flat()];
    const pair=await loadPair(play(laps,near[id]));
    assert.equal(pair[0].view().elapsed,elapsed);
    const [submitted,oldSubmitted]=await loadPair(play([id],pair));
    if(elapsed===31) {
      assert.deepEqual([submitted.view().phase,submitted.view().elapsed,last(submitted).type,receipts(submitted)],
        ['failed',32,'exhausted',null]);
      assert.deepEqual(evidence(submitted),evidence(pair[0]));
      assert.equal(snapshot(oldSubmitted).confrontation?.receipt??null,null);
    } else {
      assert.equal(submitted.view().elapsed,31);
      const tracks=await loadPair(play(['send'],[submitted,oldSubmitted]));
      assert.deepEqual(tracks.map(item=>result(item).slice(1)),[[31,id==='agree'?60:40,id],[31,id==='agree'?60:40,id]]);
    }
  }
  expiry[id]=[id==='agree'?60:40,'exhausted'];
}

async function memoryRun(variant) {
  const content=Buffer.from(json(variant));
  const binding={...row.binding,packSha256:sha(content),bundleSha256:digest({variant:sha(content)}),path:'fixture.json'};
  const reader=()=>worldConsumer({manifest:[binding],readPack:()=>content,sha256:sha});
  return {reader,binding};
}
for(const [kind,target] of [['read','point-site2-3'],['ask','subject']]) {
  const renamed=structuredClone(pack), badId=kind+':'+target+':decoy-claim';
  renamed.world.fieldwork.topics.push({id:'decoy-claim',target,at:'site2',kind,records:['fake'],requires:[]});
  const {reader,binding}=await memoryRun(renamed);
  const from=common.slice(0,kind==='ask'?-1:common.length);
  let state=from.reduce((s,id)=>advance(s,command,ids.get(id)),await reader().createRun(binding,7));
  state=advance(state,command,badId);
  if(kind==='ask') state=advance(state,command,ids.get('open'));
  state=await cold(reader,advance(state,command,ids.get('do-safe')));
  assert.deepEqual(evidence(state).find(([id])=>id==='fake'),['fake','claim']);
  deny(state,offerCommand.accept,'worldConditionRequired');
  const key=renamed.world.negotiation.offers.find(({id})=>id==='accept').requiredActions[0];
  key.actionId=badId;
  key.target=target;
  const mutated=await memoryRun(renamed);
  await assert.rejects(mutated.reader().createRun(mutated.binding,7),{code:'invalid-pack'});
}

const [partial,oldPartial]=await Promise.all([openPartialDirectory(read),openOldPartial(prior.read)]);
assert.deepEqual([prior.directory.rows.size,directory.rows.size,oldPartial.cases.size,partial.cases.size],[55,56,2,2]);
assert.deepEqual([...directory.rows.keys()].filter(id=>!prior.directory.rows.has(id)),[rowId]);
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
  const before=await oldPartial.consumer().createRun(previous.binding,previous.seed);
  const initial=before.view().actions.find(option=>option.enabled&&option.id.startsWith('read:'));
  await cold(partial.consumer,advance(before,command,initial.id));
}
const cult=prior.directory.rows.get('cult.r12');
const beforeDisclosure=primaryRoutes['cult.r12'].slice(0,6);
assert.equal(last(await cold(fresh,(await execute(prior,cult,beforeDisclosure)).session)).type,'material-disclosed');

const desire=prior.directory.rows.get('desire.r04'), originalShelter=primaryRoutes['desire.r04'];
const transfer=[...originalShelter.slice(0,-6),'market-rent-office','read-head-lease','verify-surety',
  'prepare-transfer','register-transfer','rent-office-market','show-transfer-receipt','return-writer'];
const procedures=[];
for(const [route,offer,evidenceId,elapsed,score,procedureRevision,consentRevision] of [
  [originalShelter,'show-shelter-receipt','shelter-consent',19,70,15,17],[transfer,'show-transfer-receipt','transfer-consent',20,88,17,19],
]) {
  const active=await cold(fresh,(await execute(prior,desire,route.slice(0,-1))).session);
  assert.deepEqual([receipts(active).offerId,receipts(active).evidenceId,receipts(active).revision,receipts(active).procedureRevision],
    [offer,evidenceId,consentRevision,procedureRevision]);
  const ended=await cold(fresh,(await execute(prior,desire,route)).session);
  const {report}=ended.view();
  assert.deepEqual([ended.view().elapsed,report.score,report.endingId],[elapsed,score,offer]);
  assert.equal(snapshot(ended).history[procedureRevision-1].event.type,'procedure-effective');
  procedures.push({offer,elapsed,score,procedureRevision,consentRevision});
}

console.log(json({binding:row.binding,sourceMapSha256:row.sourceMapSha256,runtimeSha256:row.runtimeSha256,proofs,expiry,procedures,
  preserved:55,partials:2}));
