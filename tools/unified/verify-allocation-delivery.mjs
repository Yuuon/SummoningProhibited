import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {deliveryMappings} from '../story-migration/allocation-delivery-comparison.mjs';
import {allocationReturnMappings} from '../story-migration/allocation-return-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {primaryRoutes,alternateRoutes} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';
import {serveUnified} from './serve.mjs';

const full=process.argv[2]==='--catalog';
const [fixtures,normal,baseline,legacy,candidates,playwright,chrome]=process.argv.slice(full?3:2);
assert(fixtures&&normal&&baseline&&legacy&&candidates&&!!playwright===!!chrome,
  'Usage: verify-allocation-delivery.mjs [--catalog] FIXTURE DEFAULT PARENT LEGACY_READER CANDIDATE_DATA [PLAYWRIGHT_MODULE CHROME]');
const root=full?normal:fixtures;
const from=(dir,file)=>import(pathToFileURL(resolve(dir,file)));
async function catalogs(path) {
  const build=await loadBuild(resolve(path));
  const {openPartialDirectory}=await from(path,'tools/unified/directory.mjs');
  const slots=await from(path,'tools/unified/slots.mjs');
  return {...build,slots,partial:await openPartialDirectory(build.read)};
}
const [build,standard,prior]=await Promise.all([fixtures,normal,baseline].map(catalogs));
const {partial}=build, {directory,read,slots}=full?standard:build;
const selected=full?directory:partial, fresh=selected.consumer;
const world=await from(root,'tools/unified/consumer-core.mjs');
const {createSystemExploration}=await from(root,'dist/system-exploration.mjs');
const old=await from(legacy,'tools/fixed-case/consumer.mjs');
const adapters=[build.buildV03Command,(await from(legacy,'dist/v03-adapter.mjs')).buildV03Command];
async function cold(make,session) {
  const restored=await make().loadSave(session.raw);
  assert.equal(restored.raw,session.raw);
  assert.deepEqual(restored.view(),session.view());
  assert.deepEqual(restored.reviewField(),session.reviewField());
  return restored;
}
const id='despair.r05', sample='despair-r05-allocation-delivery';
const mapping=(full?allocationReturnMappings:deliveryMappings)[id];
const row=full?directory.rows.get(id):partial.cases.get(sample);
const caseId=row.binding.caseId, map=await selected.sourceMap(row);
const pack=JSON.parse(await read(row.binding.path));
const original=await readFile(join(candidates,map.source.file)), source=JSON.parse(original);
const ledger=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url))).rows[id];
const oldBinding={contract:'legacy-v03',readerVersion:'1',caseId:source.id,configId:source.configId,
  packVersion:source.version,packSha256:sha(original),bundleSha256:null,path:map.source.file};
const readers=[fresh,()=>old.createFixedCaseConsumer({manifest:[oldBinding],readPack:()=>original})];
const origins=[pointers(map),new Map()];
const start=await Promise.all(readers.map((make,i)=>make().createRun([row.binding,oldBinding][i],7)));

const {binding}=row, {allocation:rule}=pack.world;
const names=source.actions.map(a=>a.id), action=n=>source.actions[n];
const steps=new Map([[6,['dispatch','stock-dispatched']],[8,['preserve','seats-preserved']],
  [9,['approve','diversion-approved']],[10,['inspect','stock-verified']],[11,['divert','seat-reassigned']]]);
const entry=i=>Object.values(map.actions).find(a=>a.id===names[i]);
const point=pointer=>pointer.slice(1).split('/').reduce((obj,k)=>obj[k],source);
assert.deepEqual([row.cells,binding.readerVersion,sha(original),digest(pack),binding.bundleSha256],
  ['AI5:AO5',full?'unified-42':'unified-41',mapping.sha256,binding.packSha256,digest({packSha256:digest(pack),sourceMap:map})]);
assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length],[19,19,14]);
if(full) {
  assert.deepEqual([map.kind,map.row,map.compiledScope,map.omitted,row.displayTitle,caseId],
    ['isolated-comparison',id,undefined,undefined,source.title,'despair-r05-comparison']);
  assert.deepEqual(rule.delivery.returnRule,{...point(entry(18).returnRule),cost:0});
  assert.equal(entry(18).worldRule,'/world/allocation/delivery/returnRule');
  assert.deepEqual([pack.evaluation.best.offer,...names.slice(16,18).map(n=>point(map.agreements[n]).tier)],
    [names[16],'optimal','other']);
  const sites=pack.nodes.filter(n=>n.id!==pack.settlement).map(n=>n.id);
  assert.equal(sites.length,5);
  assert.deepEqual(sites,source.nodes.filter(n=>n.id!==source.settlement).map(n=>n.id));
  assert.equal(pack.world.links.length,14);
  for(const {id,from,to,cost} of pack.world.links) {
    const e=point(map.edges['move:'+id].path);
    assert.deepEqual([id,from,to,cost],[e.id,e.from,e.to,e.cost]);
  }
  for(const [i,name] of names.entries()) {
    const p=entry(i), node=pack.story.nodes[Number(p.story.split('/').at(-1))];
    assert.equal(p.path,'/actions/'+i);
    assert.equal(p.beats,'/investigation/investigationBeats/'+name);
    assert.deepEqual(node.lines.map(({speaker,text})=>[speaker,text]),point(p.beats).map(line=>line.slice(0,2)));
  }
  assert.deepEqual(pack.story.investigation.investigationCards,source.investigation.investigationCards);
  assert.deepEqual(pack.story.investigation.investigationLinks,source.investigation.investigationLinks);
} else assert.deepEqual([map.compiledScope,map.omitted],['allocation-delivery',[]]);
const {handler,recipient,at,speaker}=rule.delivery;
assert.deepEqual([handler,recipient,at,speaker],['hs_walkway_handover_post','hs_target_hero','reg-walkway','walkway-warden']);
for(const i of [16,17,18]) {
  const p=entry(i);
  assert.deepEqual([p.path,point(p.target),point(p.at),point(p.cost)],['/actions/'+i,recipient,at,i===18?0:1]);
  if(i===18) continue;
  const plan=rule.delivery[i===16?'preserve':'divert'];
  assert.deepEqual([plan.offer,plan.description,point(p.witness),point(p.handler),point(p.recipient)],
    [names[i],point(p.assets),speaker,handler,recipient]);
  assert.deepEqual(point(p.agreement).receipt,pack.story.receipts[names[i]]);
  assert.equal(point(p.receipt),pack.story.receipts[names[i]].summary);
  const offer=pack.world.negotiation.offers.find(o=>o.id===names[i]);
  assert.deepEqual([offer.requires,offer.excludes,offer.visibleWith],[point(p.requires),point(p.excludes),
    i===16?[]:point(p.visibleWith)]);
}
// Keep the two-hop choice explicit. All other transitions use a single original edge.
function route(sequence) {
  let at=source.start;
  const path=[];
  for(const node of sequence) {
    const a=action(node);
    if(a&&at===a.at) {path.push(a.id);continue;}
    const edge=source.edges.find(e=>e.from===at&&(a?e.to===a.at:e.id===node));
    assert(edge&&edge.cost===1,at+' -> '+node);
    path.push(edge.id);
    at=edge.to;
    if(a) path.push(a.id);
  }
  return path;
}
const depot='e-logistics-depot', walkway='e-berth-walkway';
const runs=[
  [[1,2,6,8,12,13,10],16,12,92],
  [[1,2,6,10,8,12,13],16,13,90],
  [[1,2,depot,8,6,10,12,13],16,13,90],
  [[1,2,depot,9,12,13,11],17,11,74],
  [[1,2,12,14,13,6,15,10,8,walkway],16,16,84],
  [[1,2,depot,9,11,12,14,13],17,12,72],
  [[1,2,6,8,12,13,10,15],16,13,90],
];
const state=pair=>snapshot(pair[0]);
function verifyState(session,path) {
  const s=snapshot(session), {transaction:t,consentReceipt:c,allocationState:a}=s;
  assert.deepEqual(session.view().transaction,t);
  assert.deepEqual(session.view().allocationState,a);
  assert.deepEqual(s.inventory,{});
  const received=path.find(n=>n===names[16]||n===names[17]);
  const preserve=received===names[16];
  assert.equal(a.stock,preserve?'received':path.includes(names[10])?'ready':
    path.includes(names[6])?'dispatched':'undispatched');
  const diverted=path.includes(names[11]);
  assert.equal(a.seats,diverted?'reassigned':path.includes(names[9])?'approved':path.includes(names[8])?'preserved':'unsealed');
  assert.deepEqual(a.stranded,diverted?{at,source:point(entry(11).source),
    approvalRevision:path.indexOf(names[9])+1,reassignmentRevision:path.indexOf(names[11])+1}:null);
  if(!received) {
    assert(!c&&!t);
    return;
  }
  const basis={}, revision=path.indexOf(received)+1, event=s.history[revision-1].event;
  for(const i of preserve?[6,10,8]:[9,11]) {
    const [key,type]=steps.get(i), record=a.records[key], position=path.indexOf(names[i])+1;
    const e=s.history[position-1].event;
    assert(position>0&&position<revision);
    assert.equal(e.type,type);
    assert.deepEqual(e.receipt,record);
    assert.deepEqual([record.sourceAction,record.revision,record.at,record.target,record.source,record.resultFact],
      [names[i],position,action(i).at,action(i).target,point(entry(i).source),action(i).grant]);
    basis[key]=position;
  }
  const warrant=preserve?10:11, p=entry(preserve?16:17);
  assert.deepEqual(t,{allocationId:rule.id,packSha256:binding.packSha256,bundleSha256:binding.bundleSha256,
    offer:received,at,handler,recipient,speaker,revision,basis,
    payment:{kind:'allocation',warrant:action(warrant).grant,source:point(entry(warrant).source),
      sourceAction:names[warrant],assets:preserve?['便携补给','足额酬金现银','可即时兑现契书']:['撤离席位号牌','随席口粮包'],
      description:point(p.assets)},...(preserve?{seatReleased:true}:{stranded:a.stranded})});
  assert.deepEqual(c,{offerId:received,consent:true,recipientId:recipient,elapsed:s.elapsed,revision,
    transferRevision:revision,allocationBasis:basis});
  assert.deepEqual(event,{type:'agreed',offer:received,target:recipient,at,transferRevision:revision,transaction:t});
  if(s.phase==='complete') assert.equal(s.history.at(-1).event.type,'returned');
  else assert.deepEqual(session.view().actions.filter(a=>a.enabled).map(a=>a.id),['return:'+recipient]);
}
const comparable=({revision,position,phase,elapsed,evidence})=>[revision,position,phase,elapsed,evidence.map(e=>[e.id,e.kind])];
const commands=new Map();
async function walk(path,pair=start) {
  const stages=[pair];
  for(const name of path) {
    const requests=pair.map((s,i)=>adapters[i](s.view(),choose(s.view(),origins[i],name)));
    commands.set(name,requests);
    pair=await Promise.all(pair.map((s,i)=>{
      const result=s.submit(requests[i]);
      assert(result.ok,name+' '+JSON.stringify(result.reason));
      return cold(readers[i],result.session);
    }));
    assert.deepEqual(...pair.map(s=>comparable(s.view())),name);
    verifyState(pair[0],path.slice(0,stages.length-(pair[0].view().phase==='failed'?1:0)));
    stages.push(pair);
  }
  return stages;
}

function deny(pair,name,missing=false) {
  for(const [i,s] of pair.entries()) {
    const raw=s.raw, view=s.view(), template=commands.get(name)[i];
    const action=view.actions.find(a=>a.id===template.actionId);
    const result=s.submit(action?adapters[i](view,action):{...template,revision:view.revision});
    assert(!result.ok&&!result.session,name);
    if(missing) assert.equal(result.reason.code,['worldConditionRequired','evidenceRequired'][i]);
    assert.equal(s.raw,raw);
  }
}
const traces=[];
for(const [sequence,offer,hours,score] of runs) {
  const path=route([...sequence,offer,18]), stages=await walk(path);
  for(const session of stages.at(-1)) {
    const {phase,elapsed,revision,report}=session.view();
    assert.deepEqual([phase,elapsed,revision,report.score??report.breakdown.total],['complete',hours,hours+1,score]);
  }
  assert.deepEqual(state(stages.at(-1)).report.outcome,source.fieldNegotiation.agreements[names[offer]].outcome);
  traces.push({path,stages,offer,score});
}
const [main,inspectFirst,sealFirst,diversion,retry,after,late]=traces.map(t=>t.stages);
if(full) {
  assert.deepEqual(primaryRoutes[id],traces[0].path);
  assert.deepEqual(alternateRoutes[id],traces[3].path);
}
assert.deepEqual(state(main[12]).transaction.basis,{dispatch:5,inspect:11,preserve:7});
assert.deepEqual(state(diversion[11]).transaction.basis,{approve:6,divert:10});
assert.equal(state(inspectFirst[7]).allocationState.seats,'unsealed');
assert.equal(state(sealFirst[6]).allocationState.stock,'undispatched');
for(const [track,count] of [[retry,2],[after,1],[late,1]])
  assert.equal(state(track.at(-1)).history.filter(h=>h.event.type==='refused').length,count);
assert.deepEqual(state(late[12]).allocationState,state(main[11]).allocationState);

const last=async seq=>(await walk(route(seq))).at(-1);
const bare=await last([1,2,12,13]);
for(const [pair,n] of [[bare,16],[main[10],16],[await last([1,2,6,10,12,13]),16],[diversion[9],17]])
  deny(pair,names[n],true);
for(const session of bare) assert(!session.view().actions.some(a=>a.id.includes(names[17])));
for(const [i,session] of diversion[9].entries()) {
  const choices=session.view().actions.filter(a=>a.id.includes(names[17]));
  assert.equal(choices.length,1);
  assert(!choices[0].enabled);
  // Locked dialogue has a public placeholder in both readers.
  const {fieldOptions}=await from(i?legacy:root,'dist/field-actions.mjs');
  const [locked]=fieldOptions({id:recipient,mode:'visible'},[{...choices[0],disabled:true}],[],null);
  assert.deepEqual([locked.status,locked.label,locked.redacted],['locked','条件不足',true]);
}
for(const [pair,n] of [[main[6],9],[sealFirst[6],9],[diversion[6],8],[diversion[7],10],
  [await last([1,2,depot,9,'e-berth-depot']),6],[main[8],11]]) deny(pair,names[n]);
for(const [pair,n] of [[main[11],17],[diversion[10],16],[bare,17],[main[11],18],[diversion[10],18],
  [main[12],16],[diversion[11],17],[await last([1,2,6,8,10,12]),16],[await last([1,2,6,8,10,12,13,'e-walkway-berth']),16]])
  deny(pair,names[n]);
console.log('Seven old/new paired routes, including both remedial refusals, offer gating and manual return passed');

function pad(sequence,at,hour) {
  const path=route(sequence);
  const loops=source.edges.filter(e=>e.from===at);
  const two=loops[0], back=source.edges.find(e=>e.from===two.to&&e.to===at);
  if((hour-path.length)%2) {
    const mid=source.edges.find(e=>e.from===two.to&&loops.some(l=>l.to===e.to));
    const end=source.edges.find(e=>e.from===mid.to&&e.to===at);
    path.push(two.id,mid.id,end.id);
  }
  while(path.length<hour) path.push(two.id,back.id);
  assert.equal(path.length,hour);
  return path;
}
const limits=[];
for(const index of [0,3]) for(const hour of [30,31]) {
  const [sequence,offer]=runs[index];
  const path=[...pad(sequence,at,hour),names[offer],...(hour===30?[names[18]]:[])], stages=await walk(path);
  const end=state(stages.at(-1));
  if(hour===30) {
    for(const session of stages.at(-1)) {
      const {phase,elapsed,report}=session.view();
      assert.deepEqual([phase,elapsed,report.score??report.breakdown.total],['complete',31,index===0?54:34]);
    }
  } else {
    assert.deepEqual([end.phase,end.elapsed,end.history.at(-1).event.type],['failed',32,'exhausted']);
    for(const key of ['transaction','consentReceipt','allocationState','evidence']) assert.deepEqual(end[key],state(stages[31])[key]);
  }
  limits.push({path,stages});
}
console.log('Both offers at 30 and 31 passed, including persistence of displacement');

// Negative control only: normalize the legacy visibility syntax in memory and
// let ordinary questions grant the same facts. Never register this projection.
const copy=structuredClone(source);
copy.actions[17].visibleIf=copy.actions[17].visibleWhen.requires;
delete copy.actions[17].visibleWhen.requires;
const project=(data,spec)=>{
  const bytes=Buffer.from(json(data)), sha256=sha(bytes);
  return compileCandidateComparison(bytes,id,{...ledger,candidate:{...ledger.candidate,sha256}},{...spec,sha256});
};
const weak=project(copy,{cells:mapping.cells,field:mapping.field,
  actions:mapping.actions.map(([verb,name])=>[verb==='allocate'?'ask':verb,name])});
const bytes=Buffer.from(json(weak.pack)), packSha256=sha(bytes);
assert.equal(packSha256,'cc1020faeb9da903fa9d50f4b6cc550dfc0402ec6130f50479513386ef60defa');
const testBinding={...binding,caseId:weak.pack.id,configId:weak.pack.configId,packVersion:weak.pack.version,
  packSha256,readerVersion:'unified-1',bundleSha256:digest({packSha256,sourceMap:weak.sourceMap})};
const control=()=>world.createFixedCaseConsumer({manifest:[testBinding],readPack:()=>bytes,sha256:sha});
const refs=pointers(weak.sourceMap);
for(const {path,score,stages} of [traces[0],traces[3]]) {
  let weakSession=await control().createRun(testBinding,7);
  for(const [i,name] of path.entries()) {
    const v=weakSession.view(), result=weakSession.submit(adapters[0](v,choose(v,refs,name)));
    assert(result.ok,name);
    weakSession=await cold(control,result.session);
    assert.deepEqual(comparable(weakSession.view()),comparable(stages[i+1][0].view()));
  }
  const ordinary=snapshot(weakSession);
  assert.equal(ordinary.report.score,score);
  assert(!ordinary.allocationState&&!ordinary.transaction&&!ordinary.consentReceipt.transferRevision);
  for(const [n] of steps) {
    const i=path.indexOf(names[n]);
    if(i<0) continue;
    assert.equal(ordinary.history[i].event.type,'researched');
    const raw=JSON.parse(stages.at(-1)[0].raw);
    raw.state.history[i]=ordinary.history[i];
    await assert.rejects(fresh().loadSave(JSON.stringify(raw)),{code:'invalid-save-state'});
  }
}

const runtime=createSystemExploration(pack,{fixedBinding:binding});
for(const [pair,n,edit] of [
  [main[11],16,s=>{s.allocationState.records.inspect=s.allocationState.records.dispatch;}],
  [main[11],16,s=>{s.allocationState.records.preserve.revision=5;}],
  [main[11],16,s=>{s.history[6].event.type='researched';}],
  [main[11],16,s=>{s.history[10].event.receipt.source=s.allocationState.records.inspect.source=rule.dispatch.source;}],
  [main[11],16,s=>{s.history[8].event.target=handler;}],
  [main[11],16,s=>{s.history[9].id='negotiate:'+handler;}],
  [diversion[9],17,s=>{s.evidence.push(action(11).grant);}],
  [main[11],16,s=>{[s.history[4],s.history[10]]=[s.history[10],s.history[4]];}],
  [diversion[10],17,s=>{[s.history[5],s.history[9]]=[s.history[9],s.history[5]];}],
  [diversion[10],17,s=>{s.allocationState.stranded=null;delete s.history[9].event.stranded;}],
  [diversion[10],17,s=>{s.allocationState.records.divert.priorRevision=10;}],
  [main[12],18,s=>{s.allocationState.stock='ready';}],
  [main[12],18,s=>{s.transaction=state(diversion[11]).transaction;}],
  [main[12],18,s=>{s.transaction.handler=recipient;}],
  [main[12],18,s=>{s.transaction.recipient=handler;}],
  [main[12],18,s=>{s.transaction.packSha256=packSha256;}],
  [main[12],18,s=>{s.consentReceipt.transferRevision--;}],
  [main[12],18,s=>{s.consentReceipt.allocationBasis.inspect=5;}],
  [main[12],18,s=>{s.history.at(-1).event.transaction.payment.assets.pop();}],
  [main[12],18,s=>{s.history.at(-1).args.offerId=names[17];}],
  [diversion[11],18,s=>{s.transaction.payment.source=rule.approve.source;}],
  [diversion[11],18,s=>{s.transaction.basis.divert=s.history.at(-1).event.transaction.basis.divert=
    s.consentReceipt.allocationBasis.divert=6;}],
  [diversion[11],18,s=>{s.consentReceipt.offerId=names[16];}],
  [diversion[11],18,s=>{s.allocationState.stranded=null;}],
  [diversion[11],18,s=>{s.transaction.stranded=null;}],
  [diversion[11],17,s=>{s.transaction=null;s.consentReceipt=null;}],
  [main[12],16,s=>{s.transaction=null;s.consentReceipt=null;s.allocationState.stock='ready';}],
]) {
  const raw=JSON.parse(pair[0].raw), s=raw.state;
  edit(s);
  const result=runtime.v03Dispatch(s,{...commands.get(names[n])[0],revision:s.revision});
  assert(!result.ok&&result.state===s,edit.toString());
  await assert.rejects(fresh().loadSave(JSON.stringify(raw)),{code:'invalid-save-state'});
}
async function forged(session,edit,code='invalid-save-state') {
  const envelope=JSON.parse(session.raw);
  edit(envelope.state,envelope.binding);
  await assert.rejects(fresh().loadSave(JSON.stringify(envelope)),{code});
}
const relabelled={...row.binding,readerVersion:full?'unified-41':'unified-40'};
const wrong=world.createFixedCaseConsumer({manifest:[relabelled],readPack:()=>read(row.binding.path),sha256:sha});
await assert.rejects(wrong.createRun(relabelled,7),{code:'pack-reader-mismatch'});
for(const key of ['packSha256','bundleSha256','readerVersion']) {
  await forged(main[3][0],(_,binding)=>{binding[key]=key==='readerVersion'?'unified-40':'0'.repeat(64);},'pack-not-registered');
}
await assert.rejects(fresh().loadSave(main[3][1].raw),{code:'unsupported-reader'});
await assert.rejects(readers[1]().loadSave(main[3][0].raw),{code:'unsupported-reader'});
await assert.rejects(prior.partial.consumer().loadSave(main[11][0].raw),{code:'unsupported-reader'});
for(const make of [full?partial.consumer:directory.consumer,standard.partial.consumer])
  await assert.rejects(make().loadSave(main[11][0].raw),{code:'pack-not-registered'});
for(const edit of [
  s=>{s.actions[16].cost=0;},s=>{s.actions[17].target=handler;},s=>{s.actions[16].requires.pop();},
  s=>{s.actions[17].requires=[action(9).grant];},s=>{s.actions[17].visibleWhen.requires=[];},
  s=>{s.actions[17].visibleWhen.excludes.pop();},s=>{s.actions[18].cost=1;},
  s=>{s.investigation.investigationBeats[names[16]][1][0]=recipient;},
  s=>{s.fieldNegotiation.agreements[names[17]].offer.detail=rule.delivery.preserve.description;},
]) {
  const modified=structuredClone(source);
  edit(modified);
  assert.throws(()=>project(modified,mapping),/despair\.r05\//);
}
for(const edit of [
  w=>{w.allocation.delivery.handler=recipient;},w=>{w.allocation.delivery.preserve.offer=names[17];},
  w=>{delete w.allocation.delivery;},w=>{w.negotiation.offers[1].visibleWith=[];},
  w=>{w.negotiation.offers[1].requires=[rule.approve.resultFact];},
  ...(full?[w=>{delete w.allocation.delivery.returnRule;},
    w=>{w.allocation.delivery.returnRule.targetId=handler;},w=>{w.allocation.delivery.returnRule.cost=1;}]:[]),
]) {
  const modified=structuredClone(pack);
  edit(modified.world);
  assert.throws(()=>createSystemExploration(modified,{fixedBinding:binding}),TypeError);
}
console.log('Equal-score questions, damaged records, mixed protocols, source and reader substitutions rejected');

const priorSample='despair-r05-allocation-witness';
const olderFixtures=[priorSample,'fall-r04-protection-witness','lost-r05-pledge-witness','desire-r10-site-trial'];
if(full) olderFixtures.push(sample);
for(const dir of [standard,prior,build]) {
  assert.equal(dir.directory.rows.size,dir===prior?107:108);
  assert.equal(dir.directory.rows.has(id),dir!==prior);
  assert.equal(dir.partial.cases.size,dir===standard?2:dir===prior?2+olderFixtures.length:7);
  assert.equal(dir.partial.cases.has(sample),dir===build||full&&dir===prior);
  assert(!dir.partial.cases.has('despair-r05-comparison'));
}
for(const next of [standard,build]) {
  for(const [category,list,key] of [['directory','rows','slotKey'],['partial','cases','partialSlotKey']]) {
    for(const [name,oldRow] of prior[category][list]) {
      if(olderFixtures.includes(name)&&next===standard) {
        assert(!next.partial.cases.has(name));
        continue;
      }
      const current=next[category][list].get(name);
      assert.deepEqual({...current,runtimeSha256:null},{...oldRow,runtimeSha256:null},name);
      assert.equal(next.slots[key](current),prior.slots[key](oldRow));
      for(const path of [oldRow.binding.path,oldRow.sourceMap]) assert.deepEqual(await next.read(path),await prior.read(path));
    }
  }
}
assert.equal(directory.catalog.runtimeSha256,standard.directory.catalog.runtimeSha256);
for(const name of ['outsider.r05','desire.r10']) {
  const oldRow=prior.directory.rows.get(name), path=primaryRoutes[name];
  const origins=pointers(await directory.sourceMap(oldRow));
  const {session:end}=await execute(prior,oldRow,path);
  for(const length of [path.length-4,path.length-1]) {
    const {session:before}=await execute(prior,oldRow,path.slice(0,length));
    let restored=await cold(directory.consumer,before);
    for(const step of path.slice(length)) {
      const view=restored.view(), result=restored.submit(adapters[0](view,choose(view,origins,step)));
      assert(result.ok,step);
      restored=result.session;
    }
    assert.equal(restored.raw,end.raw,name);
  }
}
for(const ref of prior.partial.cases.values()) {
  const s=await prior.partial.consumer().createRun(ref.binding,ref.seed), view=s.view();
  const action=view.actions.find(a=>a.enabled&&a.id.startsWith('read:'));
  assert(action);
  await cold(partial.consumer,s.submit(prior.buildV03Command(view,action)).session);
}
const a=prior.partial.cases.get(priorSample), aMap=pointers(await prior.partial.sourceMap(a));
for(const index of [0,3]) {
  let session=await prior.partial.consumer().createRun(a.binding,7);
  for(const name of traces[index].path.slice(0,-2)) {
    const view=session.view();
    session=session.submit(prior.buildV03Command(view,choose(view,aMap,name))).session;
  }
  const restored=await cold(partial.consumer,session);
  assert.deepEqual(snapshot(restored).allocationState.records.inspect?.revision,index===0?11:undefined);
  assert.equal(snapshot(restored).allocationState.seats,index===0?'preserved':'reassigned');
  assert(!restored.view().actions.some(a=>/^(offer|return):/.test(a.id)));
}
if(full) {
  const b=prior.partial.cases.get(sample), bMap=pointers(await prior.partial.sourceMap(b));
  assert.deepEqual([a.binding.readerVersion,b.binding.readerVersion],['unified-40','unified-41']);
  assert.equal(new Set([slots.partialSlotKey(a),slots.partialSlotKey(b),slots.slotKey(row)]).size,3);
  for(const index of [0,3]) {
    let session=await prior.partial.consumer().createRun(b.binding,7);
    const {path,stages}=traces[index];
    for(const [i,name] of path.entries()) {
      const v=session.view();
      session=session.submit(prior.buildV03Command(v,choose(v,bMap,name))).session;
      const restored=await cold(partial.consumer,session);
      assert.deepEqual(comparable(restored.view()),comparable(stages[i+1][0].view()));
      if(i===path.length-2) {
        await assert.rejects(fresh().loadSave(restored.raw),{code:'pack-not-registered'});
        const raw=JSON.parse(restored.raw);
        raw.binding=JSON.parse(stages[i+1][0].raw).binding;
        await assert.rejects(fresh().loadSave(JSON.stringify(raw)),{code:'save-identity-mismatch'});
        Object.assign(raw.state,{caseId:binding.caseId,configId:binding.configId,version:binding.packVersion});
        await assert.rejects(fresh().loadSave(JSON.stringify(raw)),{code:'invalid-save-state'});
        await forged(stages[i+1][0],s=>{s.transaction=snapshot(restored).transaction;});
      }
    }
  }
}
console.log('107+2 and',olderFixtures.length,'technical samples retain bytes, bindings, slots and representative saves');

if(playwright) {
  const {chromium}=await import(pathToFileURL(resolve(playwright)));
  const {server,url}=await serveUnified(root,0);
  const bookmark=full?url+'?row='+id:url+'partial/?case='+caseId;
  const key=full?slots.slotKey(row):slots.partialSlotKey(row);
  const modules=new Map(), pending=[], errors=[];
  let browser;
  try {
    browser=await chromium.launch({executablePath:chrome,headless:true,timeout:0,
      args:['--enable-unsafe-swiftshader','--disable-background-networking','--no-first-run']});
    async function check({path,stages:track},checkpoints) {
      const context=await browser.newContext();
      context.setDefaultTimeout(0);
      await context.addInitScript(key=>{
        const write=Storage.prototype.setItem;
        window.slotWrites=0;
        Storage.prototype.setItem=function(k,v) {
          if(k===key) window.slotWrites++;
          return write.call(this,k,v);
        };
      },key);
      let page;
      async function enter(address) {
        page=await context.newPage();
        page.on('pageerror',e=>errors.push(e.message));
        page.on('response',response=>{
          const file=new URL(response.url()).pathname.slice(1);
          if(!modules.has(file)&&Object.hasOwn(directory.fingerprints.runtime,file))
            pending.push(response.body().then(bytes=>modules.set(file,sha(bytes))));
        });
        await page.goto(address);
        assert.equal(await page.locator('#message').textContent(),'');
      }
      const stored=()=>page.evaluate(key=>localStorage.getItem(key),key);
      async function progress(i) {
        await page.waitForFunction(revision=>{
          const error=document.querySelector('#message');
          if(error.dataset.code) throw Error(error.textContent);
          return document.querySelector('#progress').dataset.revision===String(revision)&&!document.querySelector('#case-row').disabled;
        },i);
        const expected=track[i][0], raw=await stored();
        assert.equal(sha(raw),sha(expected.raw));
        assert.deepEqual(JSON.parse(raw).state.allocationState,snapshot(expected).allocationState);
        assert.equal(await page.locator('#progress').getAttribute('data-phase'),expected.view().phase);
        assert(!/基准|分项|allocationBasis|transferRevision/.test(await page.locator('body').innerText()));
      }
      await enter(url);
      assert.equal(await page.locator('#case-row option').count(),109);
      assert.equal(await page.locator('#case-row option[value="'+id+'"]').count(),1);
      assert.equal(await page.locator('#case-row option[value="'+sample+'"]').count(),0);
      assert.equal(await page.locator('#case-row option[value="'+priorSample+'"]').count(),0);
      if(!full) {
        await page.close();
        await enter(url+'partial/');
        assert.equal(await page.locator('#case-row option[value="'+caseId+'"]').count(),1);
      }
      await page.selectOption('#case-row',full?id:caseId);
      assert.equal(page.url(),bookmark);
      await page.click('#start');
      await progress(0);
      const button=id=>page.locator('button[data-action='+JSON.stringify(id)+']');
      const writes=()=>page.evaluate(()=>window.slotWrites);
      for(const [index,name] of path.entries()) {
        const view=track[index][0].view(), action=choose(view,origins[0],name);
        const target=view.hotspots.find(point=>point.actions.includes(action.id)).id;
        assert(await page.locator('#target option').evaluateAll((options,id)=>options.some(o=>o.value===id),target),target);
        await page.selectOption('#target',target);
        assert.equal(await button(action.id).count(),1,action.id);
        assert(await button(action.id).isEnabled(),action.id);
        if(name===names[11]&&view.actions.some(a=>a.id.includes(names[17]))) {
          const blocked=view.actions.filter(a=>a.target===recipient&&!a.enabled);
          assert.deepEqual(blocked.map(a=>a.id),[commands.get(names[17])[0].actionId]);
          await page.selectOption('#target',recipient);
          const locked=page.locator('#target-actions button:disabled');
          assert.deepEqual(await locked.allTextContents(),['条件不足']);
          await page.selectOption('#target',target);
        }
        if([16,17,18].some(i=>name===names[i])) {
          const count=await writes();
          await button(action.id).click();
          assert(await page.locator('#confirm').isVisible());
          await page.click('#confirm button[value=cancel]');
          await progress(index);
          assert.equal(await writes(),count);
          await button(action.id).click();
          assert(await page.locator('#confirm').isVisible());
          await page.click('#confirm button[value=confirm]');
          await progress(index+1);
          assert.equal(await writes(),count+1);
        } else {
          await button(action.id).click();
          await progress(index+1);
        }
        if(checkpoints.includes(index+1)) {
          await page.close();
          await enter(bookmark);
          assert(await page.locator('#resume').isEnabled());
          await page.click('#resume');
          await progress(index+1);
        }
      }
      const final=track.at(-1)[0].view();
      if(final.phase==='complete') {
        const labels=await page.evaluate(async raw=>{
          const {readPartialCatalog,readCatalog}=await import('/tools/unified/directory.mjs');
          const {adaptRuntimeView}=await import('/dist/v04-route.mjs');
          const {drawV04SettlementModal}=await import('/dist/v04-ui.mjs');
          const {createRenderer}=await import('/dist/webgl.mjs');
          const {SCENE}=await import('/dist/hud-gl.mjs');
          const directory=await (location.pathname==='/unified/'?readCatalog():readPartialCatalog());
          const view=(await directory.consumer().loadSave(raw)).view();
          const model=adaptRuntimeView(view,{lowDifficultyHints:false});
          const canvas=document.createElement('canvas'), texts=[];
          canvas.width=1440;
          canvas.height=810;
          document.body.append(canvas);
          const renderer=createRenderer(canvas);
          if(!renderer.begin()||!model.settlement.resultOnly) throw Error('Missing result-only settlement');
          drawV04SettlementModal(new Proxy(renderer,{get(target,k){
            return k==='text'?(label,...args)=>{texts.push(label);return target.text(label,...args);}:target[k];
          }}),model,SCENE,{},()=>{});
          renderer.end();
          canvas.remove();
          return [...texts,...Array.from(document.querySelectorAll('[aria-label]'),el=>el.getAttribute('aria-label'))];
        },await stored());
        assert(labels.includes(String(final.report.score))&&labels.some(t=>t.includes('最终评价')));
        assert(!labels.some(t=>/基准|起评分|分项|评分明细|行动步骤|交易修订|transferRevision|bundleSha256|耗时调整|快于|慢于|allocationBasis|packSha256/.test(t)));
      }
      await Promise.all(pending);
      console.log('Chrome',path.length,'steps, cold',checkpoints,sha(await stored()));
      await context.close();
    }
    for(const trace of traces) {
      const checkpoints=trace.path.flatMap((name,i)=>[8,9,10,11,14,15,16,17,18].some(n=>names[n]===name)?[i+1]:[]);
      await check(trace,checkpoints);
    }
    for(const trace of limits) await check(trace,[31,32]);
    assert.deepEqual(errors,[]);
    for(const file of ['tools/unified/consumer-core.mjs','tools/unified/field.mjs','tools/unified/rows.mjs','tools/unified/slots.mjs','dist/system-exploration.mjs',
      'dist/world-allocation.mjs','dist/world-fieldwork.mjs','dist/v04-ui.mjs']) {
      assert(modules.has(file),file);
      assert.equal(modules.get(file),directory.fingerprints.runtime[file],file);
      assert.equal(modules.get(file),sha(await readFile(join(root,file))),file);
    }
    console.log('Chrome',browser.version(),'runtime',directory.catalog.runtimeSha256);
  } finally {
    await browser?.close();
    await new Promise(done=>server.close(done));
  }
}
