import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {trendR05Mappings} from '../story-migration/trend-r05-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {alternateRoutes,primaryRoutes,trendR05OriginalRoutes} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacyRoot,data]=process.argv.slice(2);
assert(root&&baseline&&legacyRoot&&data,'Usage: node tools/unified/verify-trend-r05.mjs BUILD_58 BUILD_57 LEGACY_READER CANDIDATE_DATA');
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
const rowId='trend.r05', row=directory.rows.get(rowId), map=await directory.sourceMap(row);
const raw=await read(row.binding.path), pack=JSON.parse(raw), rule=pack.world.obligations[0];
const relation=rule.relationId, settlement=rule.contractSettlement, mapping=trendR05Mappings[rowId];
const original=await readFile(join(data,map.source.file)), source=JSON.parse(original);
const ledger=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url))).rows[rowId];
const idsOf=map=>new Map([...pointers(map)].map(([id,p])=>[p.id,id]));
const ids=idsOf(map);
const oldBinding={contract:'legacy-v03',readerVersion:'1',bundleSha256:null,caseId:source.id,
  configId:source.configId,packVersion:source.version,packSha256:sha(original),path:map.source.file};
const old=()=>legacyConsumer({manifest:[oldBinding],readPack:()=>original}), fresh=directory.consumer;
const words=str=>str.split(' ');
const pointer=(object,path)=>path.slice(1).split('/').reduce((value,key)=>value?.[key],object);
const status=session=>['position','phase','revision','elapsed'].map(key=>session.view()[key]);
const evidence=session=>session.view().evidence.map(({id,kind})=>[id,kind]);
const last=session=>snapshot(session).history.at(-1).event;
const stage=session=>snapshot(session).obligations[relation];
const receipt=session=>snapshot(session).contractReceipts[relation];
const result=session=>[session.view().revision,session.view().elapsed,session.view().report?.score??session.view().report?.breakdown.total,
  session.view().report?.endingId];

function step(session,builder,id) {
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
assert.equal(row.binding.readerVersion,'unified-8');
assert.equal(row.binding.packSha256,sha(raw));
assert.deepEqual([Object.keys(map.actions).length,Object.keys(map.edges).length,pack.story.nodes.length],[13,6,11]);
assert.deepEqual(pack.evaluation.best,{basis:'voluntary',offers:['agree','accept'],timeWeight:2});
assert.deepEqual(ledger.candidate.agreements,['accept','agree']);
assert.equal(pointer(source,map.contractSettlement.relation),relation);
for(const [i,action] of source.actions.entries()) assert.equal(map.actions[ids.get(action.id)].path,'/actions/'+i);
for(const [i,edge] of source.edges.entries()) assert.equal(map.edges[ids.get(edge.id)].path,'/edges/'+i);
for(const [key,proof] of Object.entries(map.contractSettlement.origins)) {
  assert.deepEqual(settlement[key],{actionId:proof.actionId,target:pointer(source,proof.target),at:pointer(source,proof.at),
    fact:pointer(source,proof.grant)});
  assert.equal(pointer(source,proof.evidence).source,settlement[key].target);
  if(key!=='contract') assert.deepEqual(pointer(source,proof.requires),['books']);
}
for(const [id,mode,action] of [['agree','settled','do-paid'],['accept','released','do-exit']]) {
  const offer=pack.world.negotiation.offers.find(offer=>offer.id===id), proof=map.actions[ids.get(id)].effect;
  assert.equal(map.agreements[id],'/fieldNegotiation/agreements/'+id);
  assert.deepEqual([offer.obligation,offer.obligationOutcome,proof.actionId,pointer(source,proof.sourceAction)],
    [relation,mode,ids.get(action),action]);
  assert.deepEqual(offer.requires,[pointer(source,proof.resultFact)]);
}
const compile=(mapping,document=source,entry=ledger)=>{
  if(document===source) return compileCandidateComparison(original,rowId,entry,mapping);
  const bytes=Buffer.from(json(document)), sha256=sha(bytes);
  return compileCandidateComparison(bytes,rowId,{...entry,candidate:{...entry.candidate,sha256}},{...mapping,sha256});
};
const reordered=compile({...mapping,actions:[...mapping.actions].reverse()},
  source,{...ledger,candidate:{...ledger.candidate,agreements:['agree','accept']}});
assert.deepEqual(reordered.pack,pack);
assert.deepEqual(reordered.sourceMap,map);
const {agree,accept}=mapping.agreementEffects;
assert.throws(()=>compile({...mapping,agreementEffects:{agree:accept,accept:agree}}),/\/actions\/10\/requires/);
assert.throws(()=>compile({...mapping,agreementEffects:{agree}}),/\/actions\/11\/requires/);
const noExclusion=structuredClone(source);
noExclusion.actions[7].visibleWhen.excludes=['refusal0'];
assert.throws(()=>compile(mapping,noExclusion),/\/actions\/6\/requires/);

const start=await fresh().createRun(row.binding,7), oldStart=await old().createRun(oldBinding,7);
const loadPair=pair=>Promise.all([cold(fresh,pair[0]),cold(old,pair[1])]);
function play(route,pair=[start,oldStart]) {
  let [world,legacy]=pair;
  for(const id of route) {
    world=step(world,command,ids.get(id));
    legacy=step(legacy,oldCommand,id);
    assert.deepEqual(status(world),status(legacy),id);
    assert.deepEqual(evidence(world),evidence(legacy),id);
  }
  return [world,legacy];
}
const near={}, commands={}, completed={};
for(const [route,mode,offerId,action,verificationRevision] of [
  [primaryRoutes[rowId],'settled','agree','do-paid',8],
  [alternateRoutes[rowId],'released','accept','do-exit',3],
]) {
  const before=await loadPair(play(route.slice(0,-3)));
  near[action]=before;
  commands[action]=request(before[0],command,ids.get(action));
  assert.deepEqual([stage(before[0]),receipt(before[0]),before[0].view().consentReceipt],['active',undefined,null]);
  const resultFact=mode==='settled'?'paid':'exit';
  const transacted=await loadPair(play([action],before));
  const [world]=transacted, parsed=snapshot(world), record=receipt(world);
  assert.deepEqual(record,{relationId:relation,target:'subject',at:'site2',mode,received:mode==='settled',revision:9,
    sourceAction:action,resultFact,contractRevision:2,verificationRevision});
  assert.deepEqual([stage(world),world.view().consentReceipt,parsed.inventory,parsed.transaction],[mode,null,{},undefined]);
  assert.equal(last(world).type,mode==='settled'?'obligation-settled':'obligation-released');
  assert.deepEqual(last(world).contractReceipt,record);
  assert(stepScene(before[0],commands[action]),action+' lacks its original beat');
  deny(world,commands[action],'alreadyDone');
  deny(before[0],commands[action],'unavailable',{...commands[action].args,relationId:'wrong-contract'});
  deny(before[0],commands[action],'unavailable',{...commands[action].args,targetId:'point-site2-3'});
  deny(play(['go-2-0'],before)[0],commands[action],'unavailable');
  const withConsent=await loadPair(play([offerId],transacted));
  const consent=withConsent[0].view().consentReceipt;
  assert.deepEqual([consent.offerId,consent.recipientId,consent.consent,consent.revision,consent.obligationRelationId,
    consent.obligationAt,consent.obligationOutcome,consent.obligationRevision],[offerId,'subject',true,10,relation,'site2',mode,9]);
  const send=request(withConsent[0],command,ids.get('send'));
  const offer=request(world,command,ids.get(offerId));
  deny(world,send,'unavailable');
  deny(withConsent[0],send,'unavailable',{...send.args,targetId:'point-site2-3'});
  deny(world,offer,'unavailable',{...offer.args,offerId:offerId==='agree'?'accept':'agree'});
  deny(withConsent[0],offer,'unavailable');
  const archives=await loadPair(play(['send'],withConsent));
  assert.deepEqual(archives.map(result),[[11,10,102,offerId],[11,10,102,offerId]]);
  assert.deepEqual(archives[0].view().report.outcome,source.fieldNegotiation.agreements[offerId].outcome);
  const deferral=await loadPair(play(words('go-2-0 go-0-2 '+offerId+' send'),transacted));
  assert.deepEqual(deferral.map(result),[[13,12,98,offerId],[13,12,98,offerId]]);
  const forged=JSON.parse(world.raw);
  forged.state.contractReceipts[relation].verificationRevision--;
  forged.state.history.at(-1).event.contractReceipt.verificationRevision--;
  await assert.rejects(fresh().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
  const forgedPhase=JSON.parse(world.raw);
  forgedPhase.state.obligations[relation]=mode==='settled'?'released':'settled';
  await assert.rejects(fresh().loadSave(JSON.stringify(forgedPhase)),{code:'invalid-save-state'});
  const forgedConsent=JSON.parse(withConsent[0].raw);
  forgedConsent.state.consentReceipt.obligationRevision--;
  forgedConsent.state.history.at(-1).event.obligationRevision--;
  await assert.rejects(fresh().loadSave(JSON.stringify(forgedConsent)),{code:'invalid-save-state'});
  const crossed=JSON.parse(archives[0].raw);
  crossed.binding.readerVersion='unified-7';
  await assert.rejects(fresh().loadSave(JSON.stringify(crossed)),{code:'pack-not-registered'});
  completed[offerId]={record,consent,archived:result(archives[0])};
  near[offerId]=transacted;
  commands[offerId]=offer;
  commands.send=send;
}
function stepScene(state,command) {
  const response=state.submit(command);
  assert(response.ok);
  return response.scene?.beats?.length>0;
}

deny(near.agree[0],commands['do-exit'],'worldConditionRequired');
deny(near.accept[0],commands['do-paid'],'worldConditionRequired');
deny(near.agree[0],commands.accept,'worldConditionRequired');
deny(near.accept[0],commands.agree,'worldConditionRequired');
const early=words('do-id-b go-0-1 do-id-a go-1-2 identify open');
const noBooks=await loadPair(play(early));
commands['do-money']=request(near['do-paid'][0],command,ids.get('do-money'));
commands['do-empty']=request(near['do-exit'][0],command,ids.get('do-empty'));
for(const id of ['do-money','do-paid','do-exit','agree','accept']) deny(noBooks[0],commands[id],'worldConditionRequired');
const withBooks=await loadPair(play(words('go-2-0 do-books go-0-2'),noBooks));
deny(withBooks[0],commands['do-paid'],'worldConditionRequired');
assert.deepEqual((await loadPair(play(words('do-money do-paid agree send'),withBooks))).map(result),
  [[13,12,98,'agree'],[13,12,98,'agree']]);
const earlyBenefit=words('do-id-b do-books go-0-2 do-money go-2-1 do-id-a go-1-2 identify open do-paid agree send');
assert.deepEqual((await loadPair(play(earlyBenefit))).map(result),[[12,11,100,'agree'],[12,11,100,'agree']]);
for(const [i,route] of trendR05OriginalRoutes.entries()) {
  assert.deepEqual((await loadPair(play(route))).map(result),Array(2).fill([14,13,96,i===0?'agree':'accept']));
}
const moneyBack=await loadPair(play(['go-2-0'],near['do-paid']));
deny(moneyBack[0],commands['do-empty'],'unavailable');
deny(near['do-exit'][0],commands['do-money'],'unavailable');
commands.books=request(play(words('do-id-b'))[0],command,ids.get('do-books'));
for(const before of [noBooks,near['do-paid'],near['do-exit']]) {
  const refused=await loadPair(play(['do-refusal0'],before));
  assert.deepEqual([stage(refused[0]),receipt(refused[0]),refused[0].view().elapsed],
    ['active',undefined,before===noBooks?7:9]);
  for(const id of ['do-money','do-paid','do-exit','agree','accept','send']) deny(refused[0],commands[id],'unavailable');
  const atShop=await loadPair(play(['go-2-0'],refused));
  for(const id of ['books','do-empty']) deny(atShop[0],commands[id],'unavailable');
}
const refusal=request(noBooks[0],command,ids.get('do-refusal0'));
for(const key of ['agree','accept']) deny(near[key][0],refusal,'unavailable');

const expiry={};
for(const id of ['do-paid','do-exit','agree','accept']) {
  for(const elapsed of [30,31]) {
    const before=near[id], delta=elapsed-before[0].view().elapsed;
    const detour=[...(delta%2?words('go-2-0 go-0-1 go-1-2'):[]),
      ...Array.from({length:Math.floor(delta/2)-(delta%2)},()=>['go-2-0','go-0-2']).flat()];
    const pair=await loadPair(play(detour,before));
    assert.equal(pair[0].view().elapsed,elapsed);
    const [after,legacy]=await loadPair(play([id],pair));
    assert.equal(after.view().elapsed,elapsed+1);
    if(elapsed===31) {
      assert.deepEqual([after.view().phase,last(after).type,after.view().consentReceipt],['failed','exhausted',null]);
      assert.deepEqual([stage(after),receipt(after),evidence(after)],[stage(pair[0]),receipt(pair[0]),evidence(pair[0])]);
      assert.equal(snapshot(legacy).confrontation?.receipt??null,null);
    } else if(id.startsWith('do-')) {
      assert.equal(receipt(after).revision,after.view().revision);
      assert.equal(after.view().consentReceipt,null);
    } else assert.deepEqual((await loadPair(play(['send'],[after,legacy]))).map(result).map(x=>x.slice(1)),[[31,60,id],[31,60,id]]);
  }
  expiry[id]=['31 ok','32 failed'];
}

function fixture(variant) {
  const content=Buffer.from(json(variant));
  const binding={...row.binding,readerVersion:readerVersionForPack(variant),packSha256:sha(content),
    bundleSha256:digest({fixture:sha(content)}),path:'fixture.json'};
  const reader=()=>consumer({manifest:[binding],readPack:()=>content,sha256:sha});
  return {reader,binding};
}
for(const [fact,target,at,setup,after,blocked,key] of [
  ['books','point-site0-2','site0','do-id-b','go-0-1 do-id-a go-1-2 identify open do-money','do-paid','contract'],
  ['money','subject','site2','do-id-b do-books go-0-1 do-id-a go-1-2 identify open','','do-paid','benefit'],
  ['empty','point-site0-2','site0','do-id-b do-books','go-0-1 do-id-a go-1-2 identify open','do-exit','shortfall'],
]) {
  const variant=structuredClone(pack), id='decoy-'+fact, actionId=['read',target,id].join(':');
  variant.world.fieldwork.topics.push({id,target,at,kind:'read',records:[fact],requires:fact==='books'?[]:['books']});
  const {reader,binding}=fixture(variant);
  let state=words(setup).reduce((s,id)=>step(s,command,ids.get(id)),await reader().createRun(binding,7));
  state=step(state,command,actionId);
  if(after) state=words(after).reduce((s,id)=>step(s,command,ids.get(id)),state);
  state=await cold(reader,state);
  assert(evidence(state).some(([k])=>k===fact));
  deny(state,commands[blocked],'worldConditionRequired');
  const replacement=variant.world.obligations[0].contractSettlement[key];
  Object.assign(replacement,{actionId,at,target});
  const forged=fixture(variant);
  await assert.rejects(forged.reader().createRun(forged.binding,7),{code:'invalid-pack'});
}
for(const [id,fact] of [['fake-payment','paid'],['fake-release','exit']]) {
  const variant=structuredClone(pack);
  variant.world.fieldwork.topics.push({id,target:'subject',at:'site2',kind:'ask',records:[fact],requires:[]});
  const fake=fixture(variant);
  await assert.rejects(fake.reader().createRun(fake.binding,7),{code:'invalid-pack'});
}
const {obligation:unused1,contractSettlement:unused2,agreementEffects:unused3,...neutral}=mapping;
const plain={...neutral,actions:mapping.actions.map(([verb,id])=>
  ['settleObligation','releaseObligation'].includes(verb)?['ask',id]:[verb,id])};
for(const variant of [plain,{...plain,agreementActions:{agree:['do-paid'],accept:['do-exit']}}]) {
  const comparison=compile(variant), {reader,binding}=fixture(comparison.pack), actions=idsOf(comparison.sourceMap);
  for(const [route,id] of [[primaryRoutes[rowId],'agree'],[alternateRoutes[rowId],'accept']]) {
    const faux=route.reduce((s,id)=>step(s,command,actions.get(id)),await reader().createRun(binding,7));
    assert.deepEqual(result(await cold(reader,faux)),[11,10,102,id]);
    assert.equal(snapshot(faux).contractReceipts,undefined);
    const spoofed=JSON.parse(faux.raw);
    spoofed.binding=start.binding;
    await assert.rejects(fresh().loadSave(JSON.stringify(spoofed)),{code:'invalid-save-state'});
  }
}

const [partial,oldPartial]=await Promise.all([openPartialDirectory(read),openOldPartial(prior.read)]);
assert.deepEqual([prior.directory.rows.size,directory.rows.size,oldPartial.cases.size,partial.cases.size],[57,58,2,2]);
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
  const active=await oldPartial.consumer().createRun(previous.binding,previous.seed);
  const first=active.view().actions.find(action=>action.enabled&&action.id.startsWith('read:'));
  await cold(partial.consumer,step(active,command,first.id));
}
const compatibility={};
for(const [id,route,expected] of [
  ['desire.r05',primaryRoutes['desire.r05'],[13,74]],
  ['outsider.r05',primaryRoutes['outsider.r05'],[13,90]],
  ['desire.r06',primaryRoutes['desire.r06'],[15,92]],
  ['fall.r12',primaryRoutes['fall.r12'],[14,94]],
  ['fall.r12',alternateRoutes['fall.r12'],[12,98]],
]) {
  const {session}=await execute(prior,prior.directory.rows.get(id),route);
  const restored=await cold(fresh,session);
  const check=result(restored).slice(1,3);
  assert.deepEqual(check,expected);
  const state=snapshot(restored);
  assert.equal(state.contractReceipts,undefined);
  if(id==='desire.r05') {
    assert.deepEqual(state.transaction.payment,{kind:'money',amount:1,unit:'两'});
    assert.deepEqual(state.objectHolders,{'held-contract':'witch'});
  }
  if(id==='outsider.r05') assert.deepEqual(state.transaction.payment,
    {kind:'allocation',warrant:'doc_portable_payout_warrant',assets:['silver','red-gold']});
  if(id==='desire.r06') assert.deepEqual(Object.values(state.obligations),['released']);
  (compatibility[id]??=[]).push(check);
}

console.log(json({binding:row.binding,sourceMapSha256:row.sourceMapSha256,runtimeSha256:row.runtimeSha256,completed,expiry,
  preserved:57,partials:2,compatibility}));
