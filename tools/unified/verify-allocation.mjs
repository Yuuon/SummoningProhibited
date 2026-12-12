import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {allocationMappings} from '../story-migration/allocation-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {primaryRoutes} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';
import {serveUnified} from './serve.mjs';

const [root,normal,baseline,legacy,candidates,playwright,chrome]=process.argv.slice(2);
assert(root&&normal&&baseline&&legacy&&candidates&&!!playwright===!!chrome,
  'Usage: verify-allocation.mjs FIXTURE DEFAULT PARENT LEGACY_READER CANDIDATE_DATA [PLAYWRIGHT_MODULE CHROME]');
const from=(dir,file)=>import(pathToFileURL(resolve(dir,file)));
async function catalogs(path) {
  const build=await loadBuild(resolve(path));
  const {openPartialDirectory}=await from(path,'tools/unified/directory.mjs');
  const slots=await from(path,'tools/unified/slots.mjs');
  return {...build,slots,partial:await openPartialDirectory(build.read)};
}
const [build,standard,prior]=await Promise.all([root,normal,baseline].map(catalogs));
const {directory,read,partial,slots}=build, fresh=partial.consumer;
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
const id='despair.r05', caseId='despair-r05-allocation-witness', mapping=allocationMappings[id];
const row=partial.cases.get(caseId), map=await partial.sourceMap(row);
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
  ['AI5:AO5','unified-40',mapping.sha256,binding.packSha256,digest({packSha256:digest(pack),sourceMap:map})]);
assert.deepEqual([map.compiledScope,map.omitted.map(o=>o.id),map.agreements,pack.world.negotiation.offers,
  pack.world.returnSites,pack.story.endings,pack.story.receipts],['allocation-only',names.slice(16),{},[],[],[],{}]);
assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length],[16,16,14]);
assert.equal(point(map.allocation.id),rule.id);
assert.deepEqual(point(map.omitted[1].visibleWith),[action(9).grant]);
for(const [i,a] of source.actions.entries()) {
  const p=entry(i)??map.omitted.find(o=>o.id===a.id);
  assert.equal(p.path,'/actions/'+i);
  if(!steps.has(i)) continue;
  const [key]=steps.get(i), step=rule[key];
  assert.deepEqual([point(p.target),point(p.at),point(p.cost),point(p.result),point(p.source),point(p.speaker),
    point(p.anchor),point(p.hotspot).id,p.requires?point(p.requires):[],point(p.excludes)],
  [step.target,step.at,1,step.resultFact,step.source,step.speaker,a.target,a.target,step.requires,step.excludes]);
  assert.notEqual(step.target,step.source);
  assert.equal(p.worldRule,'/world/allocation/'+key);
  assert.deepEqual(point(p.beats).map(([speaker,text])=>[speaker,text]),
    pack.story.nodes[Number(p.story.split('/').at(-1))].lines.map(({speaker,text})=>[speaker,text]));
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
const depot='e-logistics-depot', toBerth='e-depot-berth', walkway='e-berth-walkway';
const runs=[
  [[1,2,6,8,12,13,10],16,12,92],
  [[1,2,6,10,8,12,13],16,13,90],
  [[1,2,depot,8,6,10,12,13],16,13,90],
  [[1,2,depot,9,12,13,11],17,11,74],
  [[1,2,12,14,13,6,15,10,8,walkway],16,16,84],
  [[1,2,depot,9,11,12,14,13],17,12,72],
];
const state=pair=>snapshot(pair[0]);
function verifyState(session,path) {
  const s=snapshot(session), current=s.allocationState, view=session.view();
  assert.deepEqual(current,view.allocationState);
  assert(!s.consentReceipt&&!s.transaction&&!s.report&&!view.actions.some(a=>/^(offer|return|transfer):/.test(a.id)));
  assert.deepEqual(s.inventory,{});
  const done=i=>path.includes(names[i]), records={};
  for(const [i,[key,type]] of steps) {
    if(!done(i)) continue;
    const a=action(i), revision=path.indexOf(a.id)+1;
    const receipt={allocationId:rule.id,packSha256:binding.packSha256,bundleSha256:binding.bundleSha256,
      sourceAction:a.id,at:a.at,target:a.target,speaker:point(entry(i).speaker),source:point(entry(i).source),
      resultFact:a.grant,revision,...(a.requires?{priorRevision:records[i===10?'dispatch':'approve'].revision}:{})};
    const event=s.history[revision-1].event;
    assert.deepEqual([event.type,event.target,event.at,event.facts,event.receipt],[type,a.target,a.at,[a.grant],receipt]);
    records[key]=receipt;
  }
  const stranded=done(11)?{at:action(11).at,source:point(entry(11).source),
    approvalRevision:records.approve.revision,reassignmentRevision:records.divert.revision}:null;
  if(stranded) assert.deepEqual(s.history[records.divert.revision-1].event.stranded,stranded);
  assert.deepEqual(current,{records,stranded,stock:done(10)?'ready':done(6)?'dispatched':'undispatched',
    seats:done(11)?'reassigned':done(9)?'approved':done(8)?'preserved':'unsealed'});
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
  const path=route(sequence);
  const stages=await walk(path);
  assert.equal(path.length,hours-1);
  traces.push({path,stages,offer,score});
}
const [main,inspectFirst,sealFirst,diversion,retry,after]=traces.map(t=>t.stages);
assert.deepEqual([6,8,10].map(i=>traces[0].path.indexOf(names[i])+1),[5,7,11]);
assert.deepEqual([9,11].map(i=>traces[3].path.indexOf(names[i])+1),[6,10]);
assert.equal(state(inspectFirst[7]).allocationState.seats,'unsealed');
assert.equal(state(sealFirst[6]).allocationState.stock,'undispatched');
for(const stages of [retry,after]) assert.equal(state(stages.at(-1)).phase,'explore');
const late=await walk(route([1,2,6,8,12,13,10,15]));
assert.equal(state(late.at(-1)).history.at(-1).event.type,'refused');
assert.deepEqual(state(late.at(-1)).allocationState,state(main.at(-1)).allocationState);

const missing=(await walk(route([1,2,12,13]))).at(-1);
for(const n of [10,11,15]) deny(missing,names[n],true);
for(const [pair,i] of [[main[6],9],[sealFirst[6],9],[diversion[6],8],[diversion[7],10],
  [main[8],11],[diversion[10],10],[main[5],6],[main[7],8],[main[11],10],[diversion[6],9],
  [diversion[10],11],[main[4],8],[main[6],6]]) deny(pair,names[i]);
const noStock=await walk(route([1,2,depot,9,'e-berth-depot']));
deny(noStock.at(-1),names[6]);
const noReceipt=await walk(route([1,2,depot,8,walkway]));
deny(noReceipt.at(-1),names[10],true);
for(const stage of [main[11],diversion[10],missing]) {
  const session=stage[0], raw=session.raw;
  for(const i of [16,17,18]) {
    const a=action(i), offer=i!==18;
    const result=session.submit({type:'interact',revision:session.view().revision,
      actionId:(offer?'offer:':'return:')+a.target+(offer?':'+a.id:''),
      args:{targetId:a.target,...(offer?{offerId:a.id}:{})}});
    assert(!result.ok&&!result.session);
    assert.equal(session.raw,raw);
  }
}

// Time comes only from original moves. Include a failure after actual reassignment.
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
for(const [sequence,i] of [
  [[1,2,depot],6],[[1,2,6,toBerth],8],[[1,2,depot,toBerth],9],
  [[1,2,6,8,walkway],10],[[1,2,depot,9,walkway],11],[[1,2,depot,9,11,12],14],
]) {
  const path=[...pad(sequence,action(i).at,31),names[i]], stages=await walk(path);
  const before=state(stages[31]), failed=state(stages[32]);
  assert.deepEqual([before.elapsed,failed.elapsed,failed.phase,failed.history.at(-1).event.type],[31,32,'failed','exhausted']);
  for(const key of ['evidence','allocationState','consentReceipt']) assert.deepEqual(failed[key],before[key]);
  if(i===14) assert(failed.allocationState.stranded);
  limits.push({path,stages});
}
const lastPath=[...pad([1,2,depot,9,walkway],action(11).at,30),names[11],'e-walkway-berth'];
const last=await walk(lastPath);
assert.equal(state(last[32]).allocationState.stranded.reassignmentRevision,31);
console.log('Two paths, both orders, recoverable refusals, five cutoffs and persistent displacement passed');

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
for(const {path,offer,score,stages} of traces) {
  let sessions=[await control().createRun(testBinding,7),start[1]];
  for(const [i,name] of [...path,names[offer],names[18]].entries()) {
    sessions=await Promise.all(sessions.map((s,j)=>{
      const v=s.view(), result=s.submit(adapters[j](v,choose(v,j?origins[1]:refs,name)));
      assert(result.ok,name);
      return cold(j?readers[1]:control,result.session);
    }));
    assert.deepEqual(...sessions.map(s=>comparable(s.view())),name);
    if(i<path.length) assert.equal(sessions[1].raw,stages[i+1][1].raw);
  }
  for(const session of sessions) {
    const {phase,elapsed,report}=session.view();
    assert.deepEqual([phase,elapsed,report?.score??report?.breakdown?.total],['complete',path.length+1,score]);
  }
  const ordinary=snapshot(sessions[0]);
  assert(!ordinary.allocationState&&!ordinary.transaction);
  for(const [n] of steps) {
    const index=path.indexOf(names[n]);
    if(index<0) continue;
    const entry=ordinary.history[index], raw=JSON.parse(stages.at(-1)[0].raw);
    assert.equal(entry.event.type,'researched');
    assert.deepEqual(entry.event.facts,raw.state.history[index].event.facts);
    raw.state.history[index]=entry;
    await assert.rejects(fresh().loadSave(JSON.stringify(raw)),{code:'invalid-save-state'});
  }
}
console.log('Only legacy and the unregistered weak control settle; all six matched scores rejected as evidence');

const runtime=createSystemExploration(pack,{fixedBinding:binding});
for(const [pair,n,edit] of [
  [missing,10,s=>s.evidence.push(action(6).grant)],
  [missing,11,s=>s.evidence.push(action(9).grant)],
  [main[8],10,s=>{s.history[4].event.type='researched';}],
  [main[8],10,s=>{s.allocationState.records.dispatch.source=s.history[4].event.receipt.source=rule.inspect.source;}],
  [main[8],10,s=>{s.allocationState.records.dispatch.packSha256=s.history[4].event.receipt.packSha256=packSha256;}],
  [main[8],10,s=>{s.history[4].args.targetId=rule.inspect.target;}],
  [main[8],10,s=>{s.history[3].event.target=walkway;}],
  [main[8],10,s=>{s.allocationState.records.preserve.revision=5;}],
  [diversion[7],11,s=>{s.allocationState.records.approve.revision=s.history[5].event.receipt.revision=5;}],
  [diversion[7],11,s=>{s.allocationState.records.dispatch=state(main[5]).allocationState.records.dispatch;}],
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
for(const [pair,edit] of [
  [main[11],s=>{s.allocationState.records.inspect.priorRevision=s.history[10].event.receipt.priorRevision=7;}],
  [main[11],s=>{s.allocationState.stock='received';}],
  [inspectFirst[7],s=>{s.allocationState.seats='preserved';s.evidence.push(action(8).grant);}],
  [diversion[6],s=>{s.allocationState.seats='reassigned';}],
  [diversion[10],s=>{s.allocationState.stranded=null;delete s.history[9].event.stranded;}],
  [diversion[10],s=>{s.allocationState.records.divert.priorRevision=7;}],
  [last[32],s=>{delete s.allocationState.stranded;}],
]) await forged(pair[0],edit);
const relabelled={...row.binding,readerVersion:'unified-39'};
const wrong=world.createFixedCaseConsumer({manifest:[relabelled],readPack:()=>read(row.binding.path),sha256:sha});
await assert.rejects(wrong.createRun(relabelled,7),{code:'pack-reader-mismatch'});
for(const key of ['packSha256','bundleSha256','readerVersion']) {
  await forged(main[3][0],(_,binding)=>{binding[key]=key==='readerVersion'?'unified-39':'0'.repeat(64);},'pack-not-registered');
}
await assert.rejects(fresh().loadSave(main[3][1].raw),{code:'unsupported-reader'});
await assert.rejects(readers[1]().loadSave(main[3][0].raw),{code:'unsupported-reader'});
await assert.rejects(prior.partial.consumer().loadSave(main[11][0].raw),{code:'unsupported-reader'});
for(const make of [directory.consumer,standard.partial.consumer])
  await assert.rejects(make().loadSave(main[11][0].raw),{code:'pack-not-registered'});
for(const edit of [
  s=>{s.actions[6].cost=0;},s=>{s.actions[8].visibleWhen.excludes.pop();},
  s=>{s.actions[9].visibleWhen.excludes.shift();},s=>{s.actions[10].requires=[action(8).grant];},
  s=>{s.actions[11].requires=[];},s=>{s.actions[14].visibleWhen={completedAction:names[13]};},
  s=>{s.actions[15].requires.push(action(10).grant);},s=>{s.actions[17].visibleWhen.requires=[];},
  s=>{s.evidence[9].source=s.evidence[8].source;},s=>{s.investigation.investigationBeats[names[6]][0][0]='investigator';},
  s=>{s.actions[5].grant=action(6).grant;},
]) {
  const modified=structuredClone(source);
  edit(modified);
  assert.throws(()=>project(modified,mapping),/despair\.r05\//);
}
for(const edit of [
  w=>{w.allocation.dispatch.target=rule.inspect.target;},w=>{w.allocation.inspect.requires=[];},
  w=>{w.allocation.divert.source=rule.approve.source;},w=>{w.allocation.preserve.excludes=[];},
  w=>{w.negotiation.offers.push({id:'deliver',requires:[rule.inspect.resultFact]});},
  w=>{w.fieldwork.topics[0].records=[rule.preserve.resultFact];},
]) {
  const modified=structuredClone(pack);
  edit(modified.world);
  assert.throws(()=>createSystemExploration(modified,{fixedBinding:binding}),TypeError);
}

const olderFixtures=['fall-r04-protection-witness','lost-r05-pledge-witness','desire-r10-site-trial'];
for(const dir of [standard,prior,build]) {
  assert.equal(dir.directory.rows.size,dir===prior?107:108);
  assert.equal(dir.directory.rows.has(id),dir!==prior);
  assert.equal(dir.partial.cases.size,dir===standard?2:dir===prior?5:6);
  assert.equal(dir.partial.cases.has(caseId),dir===build);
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
  await cold(fresh,s.submit(prior.buildV03Command(view,action)).session);
}
console.log('107+2 and three technical samples retain bytes, bindings, slots and representative saves');

if(playwright) {
  const {chromium}=await import(pathToFileURL(resolve(playwright)));
  const {server,url}=await serveUnified(root,0);
  const partialUrl=url+'partial/', bookmark=partialUrl+'?case='+caseId, key=slots.partialSlotKey(row);
  const modules=new Map(), pending=[], errors=[];
  let browser;
  try {
    browser=await chromium.launch({executablePath:chrome,headless:true,timeout:0,
      args:['--enable-unsafe-swiftshader','--disable-background-networking','--no-first-run']});
    async function check({path,stages:track},checkpoints) {
      const context=await browser.newContext();
      context.setDefaultTimeout(0);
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
        assert(!/基准|分项|得分/.test(await page.locator('body').innerText()));
        assert.equal(await page.locator('button[data-action^="offer:"],button[data-action^="return:"]').count(),0);
      }
      await enter(url);
      assert.equal(await page.locator('#case-row option').count(),109);
      assert.equal(await page.locator('#case-row option[value="'+id+'"]').count(),1);
      assert.equal(await page.locator('#case-row option[value="'+caseId+'"]').count(),0);
      await page.close();
      await enter(partialUrl);
      assert.equal(await page.locator('#case-row option[value="'+caseId+'"]').count(),1);
      await page.selectOption('#case-row',caseId);
      assert.equal(page.url(),bookmark);
      await page.click('#start');
      await progress(0);
      const button=id=>page.locator('button[data-action='+JSON.stringify(id)+']');
      async function forbidden(n) {
        const a=action(n), id=commands.get(a.id)[0].actionId;
        const values=await page.locator('#target option').evaluateAll(options=>options.map(o=>o.value));
        if(!values.includes(a.target)) return;
        await page.selectOption('#target',a.target);
        assert.equal(await button(id).count(),0,id);
      }
      for(const [index,name] of path.entries()) {
        const view=track[index][0].view(), action=choose(view,origins[0],name);
        const target=view.hotspots.find(point=>point.actions.includes(action.id)).id;
        assert(await page.locator('#target option').evaluateAll((options,id)=>options.some(o=>o.value===id),target),target);
        await page.selectOption('#target',target);
        assert.equal(await button(action.id).count(),1,action.id);
        assert(await button(action.id).isEnabled(),action.id);
        if(name===names[10]) await forbidden(11);
        if(name===names[11]) await forbidden(10);
        if(name===names[8]&&path.slice(0,index).includes(names[6])) await forbidden(9);
        await button(action.id).click();
        await progress(index+1);
        if(checkpoints.includes(index+1)) {
          await page.close();
          await enter(bookmark);
          assert(await page.locator('#resume').isEnabled());
          await page.click('#resume');
          await progress(index+1);
        }
        if(name===names[9]&&index<30) await forbidden(8);
        if(name===names[8]&&index<30) await forbidden(9);
      }
      if(track.at(-1)[0].view().phase==='explore') {
        for(const value of await page.locator('#target option').evaluateAll(opts=>opts.map(o=>o.value).filter(Boolean))) {
          await page.selectOption('#target',value);
          assert.equal(await page.locator('button[data-action^="offer:"],button[data-action^="return:"]').count(),0);
        }
      }
      await Promise.all(pending);
      console.log('Chrome',path.length,'steps, cold',checkpoints,sha(await stored()));
      await context.close();
    }
    for(const trace of traces) {
      const checkpoints=trace.path.flatMap((name,i)=>[6,8,9,10,11,14,15].some(n=>names[n]===name)?[i+1]:[]);
      await check(trace,checkpoints);
    }
    for(const trace of limits) await check(trace,[31,32]);
    await check({path:lastPath,stages:last},[30,31,32]);
    assert.deepEqual(errors,[]);
    for(const file of ['tools/unified/consumer-core.mjs','tools/unified/field.mjs','dist/system-exploration.mjs',
      'dist/world-allocation.mjs','dist/world-fieldwork.mjs']) {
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
