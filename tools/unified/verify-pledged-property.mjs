import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {pledgedPropertyMappings} from '../story-migration/pledged-property-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {primaryRoutes} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';
import {serveUnified} from './serve.mjs';
import {verifyPledgedReturn} from './verify-pledged-return.mjs';

const [root,normal,baseline,legacy,candidates,playwright,chrome]=process.argv.slice(2);
assert(root&&normal&&baseline&&legacy&&candidates&&!!playwright===!!chrome,
  'Usage: verify-pledged-property.mjs FIXTURE DEFAULT PARENT LEGACY_READER CANDIDATE_DATA [PLAYWRIGHT_MODULE CHROME]');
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
const id='lost.r05', caseId='lost-r05-pledge-witness', mapping=pledgedPropertyMappings[id];
const row=partial.cases.get(caseId), map=await partial.sourceMap(row);
const pack=JSON.parse(await read(row.binding.path));
const original=await readFile(join(candidates,map.source.file)), source=JSON.parse(original);
const ledger=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url))).rows[id];
const oldBinding={contract:'legacy-v03',readerVersion:'1',caseId:source.id,configId:source.configId,
  packVersion:source.version,packSha256:sha(original),bundleSha256:null,path:map.source.file};
const readers=[fresh,()=>old.createFixedCaseConsumer({manifest:[oldBinding],readPack:()=>original})];
const origins=[pointers(map),new Map()];
const start=await Promise.all(readers.map((make,i)=>make().createRun([row.binding,oldBinding][i],7)));
const names=source.actions.map(a=>a.id);
const [identify,open,a,stall,b,promise,sign,redeem,restore,refuse,agree,send]=names;
const out='go-0-1', back='go-1-0';
const first=[a,stall,redeem,out,b,identify,open];
const primary=[...first,restore,promise,sign];
const signedFirst=[...first,promise,sign,restore];
const revisit=[a,stall,out,promise,sign,b,identify,open,back,redeem,out,restore];
const early=[out,promise,sign,back,a,stall,redeem,out,b,identify,open,restore];
const delayed=[...first,restore,back,out,promise,sign];
const dialogue=[a,stall,out,b,identify,open];
const refused=[...dialogue,refuse], late=[...first,promise,refuse];
const {carriedReturn:rule}=pack.world;
assert.deepEqual([row.cells,row.binding.readerVersion,sha(original),digest(pack),row.binding.bundleSha256],
  ['BG5:BM5','unified-36',mapping.sha256,row.binding.packSha256,digest({packSha256:digest(pack),sourceMap:map})]);
assert.deepEqual([map.compiledScope,map.omitted.map(o=>o.id),map.agreements,pack.world.negotiation.offers,
  pack.world.returnSites,pack.story.endings,pack.story.receipts],['pledged-property-only',[agree,send],{},[],[],[],{}]);
assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length],[10,9,2]);
const point=path=>path.slice(1).split('/').reduce((o,key)=>o[key],source);
const entry=name=>Object.values(map.actions).find(p=>p.id===name);
for(const [i,name] of names.entries()) {
  const p=entry(name)??map.omitted.find(o=>o.id===name);
  assert.equal(p.path,'/actions/'+i);
  if(i<5&&i!==3||i>=10) continue;
  assert.deepEqual([point(p.at),point(p.hotspot).id,point(p.source),point(p.beat)[1],point(p.cost)],
    [point(p.path).at,point(p.target),point(p.target),point(p.evidence).text,1]);
}
const signer='point-site1-2', sheet='point-site1-3';
assert.deepEqual([point(entry(sign).signer),point(entry(sign).speaker),point(entry(sign).actionTarget),
  point(entry(sign).condition),point(entry(redeem).origin).id,point(entry(restore).redemption)],
  [signer,signer,sheet,'promise','stall','redeem']);
for(const original of source.hotspots.site1.filter(h=>[signer,sheet].includes(h.id))) {
  const {kind,visualKind,u,v}=pack.world.entities.find(e=>e.id===original.id);
  assert.deepEqual([kind,visualKind,u,v],[original.id===signer?'person':'object',original.kind,original.u,original.v]);
}
const {packSha256,bundleSha256}=row.binding;
const instanceId=[packSha256,source.fieldNegotiation.dispute.id,redeem].join(':');
function noEnding(session) {
  const view=session.view(), s=snapshot(session);
  assert.deepEqual([view.resultOnly,view.consentReceipt,view.report,s.inventory],[true,null,null,{}]);
  assert(!view.actions.some(action=>/^(offer|return|continue):/.test(action.id)));
  const property=s.carriedReturnState;
  assert.deepEqual(view.carriedReturnState,property);
  assert.equal(property.instanceId,instanceId);
  assert.equal(property.phase,property.restoration?'restored':property.redemption?'redeemed':'pledged');
  assert.deepEqual(s.objectHolders,property.restoration?{[instanceId]:'subject'}:{});
}
noEnding(start[0]);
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
    noEnding(pair[0]);
    stages.push(pair);
  }
  return stages;
}
const state=pair=>snapshot(pair[0]);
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

const paths=[primary,signedFirst,revisit,early,delayed,refused,late];
const tracks=await Promise.all(paths.map(path=>walk(path)));
const [main,other,,earlySigned,,earlyRefusal,lateRefusal]=tracks;
assert.deepEqual(tracks.map(path=>state(path.at(-1)).elapsed),[10,10,12,12,12,7,9]);
for(const [i,path] of paths.entries()) {
  const stages=tracks[i], rev=name=>path.indexOf(name)+1, s=state(stages.at(-1));
  const {redemption,restoration}=s.carriedReturnState;
  const base=name=>({sourceAction:name,at:source.actions[names.indexOf(name)].at,target:source.actions[names.indexOf(name)].target,
    revision:rev(name),packSha256,bundleSha256});
  function check(name,record,type,fact,fields) {
    if(!rev(name)) return assert.equal(record,null);
    const event=s.history[rev(name)-1].event;
    assert.deepEqual(record,{...base(name),...fields});
    assert.deepEqual([event.type,event.target,event.at,event.facts,event.receipt],[type,record.target,record.at,[fact],record]);
    assert.equal(s.history[rev(name)-1].args.targetId,record.target);
  }
  check(redeem,redemption,'pledge-redeemed','redeem',{instanceId,originRevision:rev(stall)});
  check(restore,restoration,'property-restored','restored',{instanceId,holderId:'subject',redemptionRevision:rev(redeem),
    identityRevision:rev(identify),openedRevision:rev(open)});
  check(sign,s.undertakingReceipt,'signed','signed',{undertakingId:rule.relation,signerId:signer,promiseRevision:rev(promise)});
  for(const [j,[session]] of stages.entries()) {
    const current=snapshot(session);
    for(const [name,record] of [[redeem,current.carriedReturnState.redemption],
      [restore,current.carriedReturnState.restoration],[sign,current.undertakingReceipt]]) {
      assert.equal(record?.revision??0,rev(name)<=j?rev(name):0);
    }
    const before=path.slice(0,j);
    const expected=before.includes(open)&&![sign,restore,refuse].some(step=>before.includes(step));
    assert.equal(session.view().actions.some(a=>a.id==='raise:subject:refusal0'),
      expected&&session.view().position==='site1');
  }
}

// A can reach both underlying facts, never the original consent or return commands.
for(const track of tracks) for(const [session] of track) {
  for(const actionId of ['offer:subject:agree','return:subject']) {
    const result=session.submit({type:'interact',revision:session.view().revision,actionId,
      args:{targetId:'subject',...(actionId.startsWith('offer:')?{offerId:agree}:{})}});
    assert(!result.ok&&!result.session);
  }
}
deny(start,redeem,true);
deny(earlySigned[1],b,true);
deny(earlySigned[1],sign,true);
deny(earlySigned[3],identify);
deny(main[6],restore);
deny(main[7],sign,true);
deny(earlyRefusal[6],restore,true);
deny(main[8],refuse);
deny(other[9],refuse);
deny(main[3],redeem);
deny(main[10],sign);
deny(main[10],restore);
for(const track of [earlyRefusal,lateRefusal]) {
  const pair=track.at(-1), s=state(pair);
  assert.equal(s.history.at(-1).event.type,'refused');
  assert.equal(s.carriedReturnState.phase,track===lateRefusal?'redeemed':'pledged');
  assert.deepEqual(s.carriedReturnState,state(track.at(-2)).carriedReturnState);
  const [,away,returned]=await walk([back,out],pair);
  deny(away,redeem);
  for(const step of [promise,restore,sign,refuse]) deny(returned,step);
  assert.deepEqual(state(returned).evidence,s.evidence);
}
function pad(prefix,hour=31) {
  const loop=prefix.filter(name=>name===out||name===back).length%2?[back,out]:[out,back];
  assert.equal((hour-prefix.length)%2,0);
  return [...prefix,...Array((hour-prefix.length)/2).fill(loop).flat()];
}
const cutoffs=[
  [[stall],redeem],[[a,out,promise],sign],[first,restore],[first,refuse],
  [signedFirst.slice(0,-1),restore],[primary.slice(0,-1),sign],
].map(([prefix,step])=>[...pad(prefix),step]);
cutoffs.push([...pad(primary,30),back,out]);
const expired=await Promise.all(cutoffs.map(path=>walk(path)));
for(const stages of expired) {
  const before=state(stages[31]), failed=state(stages[32]);
  assert.deepEqual([before.elapsed,failed.elapsed,failed.phase,failed.history.at(-1).event.type],[31,32,'failed','exhausted']);
  for(const key of ['evidence','carriedReturnState','objectHolders','undertakingReceipt','consentReceipt'])
    assert.deepEqual(failed[key],before[key]);
}
console.log('Five orders, two irreversible refusals, six action cutoffs and travel cutoff passed',sha(main[10][0].raw));

const runtime=createSystemExploration(pack,{fixedBinding:row.binding});
function blocked(pair,name,edit,args={}) {
  const s=state(pair), command=commands.get(name)[0];
  edit(s);
  const result=runtime.v03Dispatch(s,{...command,revision:s.revision,args:{...command.args,...args}});
  assert(!result.ok&&result.state===s,name);
}
async function forged(session,edit,code='invalid-save-state') {
  const envelope=JSON.parse(session.raw);
  edit(envelope.state,envelope.binding);
  await assert.rejects(fresh().loadSave(JSON.stringify(envelope)),{code});
}
blocked(main[9],sign,()=>{},{targetId:signer});
blocked(main[7],restore,()=>{},{targetId:signer});
blocked(main[2],redeem,()=>{},{targetId:'point-site0-1'});
blocked(main[1],redeem,s=>s.evidence.push('stall'));
blocked(main[7],sign,s=>s.evidence.push('promise'));
blocked(earlyRefusal[6],restore,s=>s.evidence.push('redeem'));
blocked(main[2],sign,()=>{});
blocked(main[7],redeem,()=>{});
blocked(main[7],restore,s=>{s.verified=null;});
blocked(main[9],sign,s=>{s.actorPositions[signer]='site0';});
blocked(main[9],sign,()=>{},{undertakingId:'other'});
for(const [pair,name,edits] of [
  [main[2],redeem,[s=>{s.history[1].event.target=signer;},s=>{s.history[1].event.type='talked';}]],
  [main[7],restore,[
    s=>{s.carriedReturnState.instanceId='copy';},s=>{s.objectHolders[instanceId]='subject';},
    s=>{s.history[2].event.type='researched';},s=>{s.history[5].event.target=signer;},
    s=>{s.history[6].event.type='researched';},s=>{s.carriedReturnState.redemption=null;},
    s=>{s.carriedReturnState.redemption.originRevision=s.history[2].event.receipt.originRevision=1;},
    s=>{s.carriedReturnState.redemption.instanceId=s.history[2].event.receipt.instanceId='another';},
    s=>{s.carriedReturnState.redemption.packSha256=s.history[2].event.receipt.packSha256=oldBinding.packSha256;},
  ]],
  [main[9],sign,[
    s=>{s.history[8].event.target=sheet;},s=>{s.history[8].event.at='site0';},
    s=>{s.objectHolders.copy='subject';},s=>{delete s.objectHolders[instanceId];},
    s=>{s.history[7].event.type='researched';},
    s=>{s.carriedReturnState.restoration.redemptionRevision=s.history[7].event.receipt.redemptionRevision=2;},
  ]],
  [other[9],restore,[
    s=>{s.undertakingReceipt.signerId=s.history[8].event.receipt.signerId=sheet;},
    s=>{s.undertakingReceipt.target=s.history[8].event.receipt.target=signer;},
    s=>{s.undertakingReceipt.promiseRevision=s.history[8].event.receipt.promiseRevision=5;},
    s=>{s.undertakingReceipt.bundleSha256=s.history[8].event.receipt.bundleSha256=packSha256;},
    s=>{s.history[8].event.type='researched';},
  ]],
]) for(const edit of edits) {
  blocked(pair,name,edit);
  await forged(pair[0],edit);
}
for(const change of [
  s=>{s.carriedReturnState.restoration=state(other[10]).carriedReturnState.restoration;},
  s=>{s.history.splice(2,0,s.history[2]);},s=>{s.objectHolders[instanceId]=signer;},
  s=>{s.undertakingReceipt=state(earlySigned[3]).undertakingReceipt;},
  s=>{s.consentReceipt={recipientId:'subject',consent:true};},
]) await forged(main[10][0],change);
const relabelled={...row.binding,readerVersion:'unified-35'};
const wrong=world.createFixedCaseConsumer({manifest:[relabelled],readPack:()=>read(row.binding.path),sha256:sha});
await assert.rejects(wrong.createRun(relabelled,7),{code:'pack-reader-mismatch'});
for(const key of ['packSha256','bundleSha256','readerVersion']) {
  await forged(main[3][0],(_,binding)=>{binding[key]=key==='readerVersion'?'unified-35':'0'.repeat(64);},'pack-not-registered');
}
await assert.rejects(fresh().loadSave(main[3][1].raw),{code:'unsupported-reader'});
await assert.rejects(readers[1]().loadSave(main[3][0].raw),{code:'unsupported-reader'});
if(prior.partial.cases.has(caseId)) {
  for(const pair of [main[3],main[8],main[10],lateRefusal.at(-1)]) await cold(prior.partial.consumer,pair[0]);
} else await assert.rejects(prior.partial.consumer().loadSave(main[3][0].raw),{code:'unsupported-reader'});
for(const make of [directory.consumer,standard.partial.consumer])
  await assert.rejects(make().loadSave(main[3][0].raw),{code:'pack-not-registered'});

for(const edit of [
  p=>{p.actions[4].requires=[];},p=>{p.actions[6].requires=['id-b'];},
  p=>{p.actions[6].target=signer;},p=>{p.actions[6].afterIdentity=true;},
  p=>{p.actions[7].requires=[];},p=>{p.actions[7].cost=0;},
  p=>{delete p.actions[8].visibleWhen.completedAction;},p=>{p.actions[9].visibleWhen.excludes.shift();},
  p=>{p.actions[10].requires=['signed'];},p=>{p.evidence[4].source=signer;},
  p=>{p.investigation.investigationSpeakers[signer].anchorId=sheet;},
  p=>{p.investigation.investigationBeats[promise][0][0]='me';},
]) {
  const changed=structuredClone(source);
  edit(changed);
  const bytes=Buffer.from(json(changed)), sha256=sha(bytes);
  assert.throws(()=>compileCandidateComparison(bytes,id,{...ledger,candidate:{...ledger.candidate,sha256}},{...mapping,sha256}),/lost\.r05\//);
}
for(const edit of [
  w=>{w.undertaking.actionTarget=signer;},w=>{w.undertaking.signer=sheet;},
  w=>{w.undertaking.excludes=[];},w=>{w.undertaking.requires=['id-b'];},
  w=>{w.carriedReturn.redemption.target=sheet;},w=>{w.carriedReturn.restoration.target=signer;},
  w=>{w.fieldwork.topics.push({id:'copy',at:'site1',target:sheet,kind:'read',records:['signed']});},
  w=>{w.returnSites.push({at:'site1',policy:'voluntary'});},
]) {
  const changed=structuredClone(pack);
  edit(changed.world);
  assert.throws(()=>createSystemExploration(changed,{fixedBinding:row.binding}),TypeError);
}

const weak=compileCandidateComparison(original,id,ledger,{
  cells:mapping.cells,sha256:mapping.sha256,field:mapping.field,
  actions:mapping.actions.map(([verb,name])=>[[sign,redeem].includes(name)?'read':name===restore?'ask':verb,name]),
});
const bytes=Buffer.from(json(weak.pack)), weakHash=sha(bytes);
assert.equal(weakHash,'0cccc23c9d5abac14360c5752777838f027c143b4bd20b26b79e357b117f44c4');
const binding={...row.binding,caseId:weak.pack.id,configId:weak.pack.configId,packVersion:weak.pack.version,
  readerVersion:'unified-1',packSha256:weakHash,bundleSha256:digest({packSha256:weakHash,sourceMap:weak.sourceMap})};
const control=()=>world.createFixedCaseConsumer({manifest:[binding],readPack:()=>bytes,sha256:sha});
let session=await control().createRun(binding,7);
for(const name of primary) {
  const view=session.view(), pick=choose(view,pointers(weak.sourceMap),name);
  session=await cold(control,session.submit(adapters[0](view,pick)).session);
}
const ordinary=snapshot(session);
assert.deepEqual(ordinary.evidence,state(main[10]).evidence);
assert(!ordinary.carriedReturnState&&!ordinary.undertakingReceipt);
for(const index of [2,7,9]) {
  assert.equal(ordinary.history[index].event.type,'researched');
  await forged(main[10][0],s=>{s.history[index]=ordinary.history[index];});
}
blocked(main[7],restore,s=>{s.history[2]=ordinary.history[2];});
await assert.rejects(fresh().loadSave(session.raw),{code:'pack-not-registered'});
console.log('Ordinary readings, wrong signer, changed object, forged receipts and binding controls passed');

await verifyPledgedReturn({build:standard,prior,cold,source,ledger,
  legacy:{make:readers[1],binding:oldBinding,adapter:adapters[1]},
  control:{session,make:control,refs:pointers(weak.sourceMap)},
  createSystemExploration:(await from(normal,'dist/system-exploration.mjs')).createSystemExploration});

const olderFixture='fall-r04-protection-witness';
for(const dir of [standard,prior,build]) {
  assert.equal(dir.directory.rows.size,dir===prior?105:106);
  assert.equal(dir.directory.rows.has(id),dir!==prior);
  const withBoth=dir===build||dir===prior&&prior.partial.cases.has(caseId);
  assert.equal(dir.partial.cases.size,dir===standard?2:withBoth?4:3);
}
for(const next of [standard,build]) {
  for(const [category,list,key] of [['directory','rows','slotKey'],['partial','cases','partialSlotKey']]) {
    for(const [name,oldRow] of prior[category][list]) {
      if([olderFixture,caseId].includes(name)&&next===standard) {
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
for(const name of ['triumph.r06','despair.r07','triumph.r04','cult.r05','fall.r04']) {
  const oldRow=prior.directory.rows.get(name), path=primaryRoutes[name];
  const origins=pointers(await directory.sourceMap(oldRow));
  const {session:end}=await execute(prior,oldRow,path);
  for(const length of [path.length-3,path.length-1]) {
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
console.log('105+2 bindings, bytes and slots, previous witness slice and representative old saves passed');

if(playwright) {
  const {chromium}=await import(pathToFileURL(resolve(playwright)));
  const {server,url}=await serveUnified(root,0);
  const partialUrl=url+'partial/', bookmark=partialUrl+'?case='+caseId, key=slots.partialSlotKey(row);
  const modules=new Map(), pending=[], errors=[];
  let browser;
  try {
    browser=await chromium.launch({executablePath:chrome,headless:true,timeout:0,
      args:['--enable-unsafe-swiftshader','--disable-background-networking','--no-first-run']});
    async function check(path,track,checkpoints) {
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
        assert.equal(await page.locator('#progress').getAttribute('data-phase'),expected.view().phase);
        assert(!/基准|分项|得分/.test(await page.locator('body').innerText()));
        assert.equal(await page.locator('button[data-action^="offer:"],button[data-action^="return:"]').count(),0);
      }
      await enter(url);
      assert.equal(await page.locator('#case-row option').count(),107);
      assert.equal(await page.locator('#case-row option[value="lost.r05"]').count(),1);
      assert.equal(await page.locator('#case-row option[value="'+caseId+'"]').count(),0);
      await page.close();
      await enter(partialUrl);
      assert.equal(await page.locator('#case-row option[value="'+caseId+'"]').count(),1);
      await page.selectOption('#case-row',caseId);
      assert.equal(page.url(),bookmark);
      await page.click('#start');
      await progress(0);
      const button=id=>page.locator('button[data-action='+JSON.stringify(id)+']');
      await page.selectOption('#target',rule.origin.target);
      assert(await button('redeemPledge:'+rule.origin.target).isDisabled());
      for(const [index,name] of path.entries()) {
        const view=track[index][0].view(), action=choose(view,origins[0],name);
        const target=view.hotspots.find(point=>point.actions.includes(action.id)).id;
        assert(await page.locator('#target option').evaluateAll((options,id)=>options.some(o=>o.value===id),target),target);
        await page.selectOption('#target',target);
        assert.equal(await button(action.id).count(),1,action.id);
        assert(await button(action.id).isEnabled(),action.id);
        if(name===sign) {
          assert.equal(target,sheet);
          if(await page.locator('#target option[value="'+signer+'"]').count()) {
            await page.selectOption('#target',signer);
            assert.equal(await page.locator('button[data-action^="sign:"]').count(),0);
            await page.selectOption('#target',sheet);
          }
        }
        await button(action.id).click();
        await progress(index+1);
        if(checkpoints.includes(index+1)) {
          await page.close();
          await enter(bookmark);
          assert(await page.locator('#resume').isEnabled());
          await page.click('#resume');
          await progress(index+1);
        }
      }
      await Promise.all(pending);
      console.log('Chrome',path.length,'steps, cold',checkpoints,sha(await stored()));
      await context.close();
    }
    await check(primary,main,[3,8,10]);
    await check(signedFirst,other,[3,9,10]);
    await check(early,earlySigned,[3,7,12]);
    await check(delayed,tracks[4],[8,12]);
    await check(refused,earlyRefusal,[7]);
    await check(late,lateRefusal,[3,9]);
    await check(cutoffs[4],expired[4],[9,31,32]);
    await check(cutoffs[5],expired[5],[8,31,32]);
    assert.deepEqual(errors,[]);
    for(const file of ['tools/unified/consumer-core.mjs','tools/unified/field.mjs','dist/system-exploration.mjs',
      'dist/world-pledged-property.mjs','dist/world-witnessed-check.mjs','dist/world-fieldwork.mjs']) {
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
