import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {protectionMappings} from '../story-migration/witness-protection-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {primaryRoutes} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';
import {serveUnified} from './serve.mjs';

const [root,normal,baseline,legacy,candidates,playwright,chrome]=process.argv.slice(2);
assert(root&&normal&&baseline&&legacy&&candidates&&!!playwright===!!chrome,
  'Usage: verify-witness-protection.mjs FIXTURE DEFAULT PARENT LEGACY_READER CANDIDATE_DATA [PLAYWRIGHT_MODULE CHROME]');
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
const id='fall.r04', caseId='fall-r04-protection-witness', mapping=protectionMappings[id];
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
const [identify,open,a,b,safe,voice,scene,judge,refuse,agree,send]=names;
const primary=[a,safe,voice,'go-0-1',b,'go-1-2',scene,identify,open];
const dialogue=[a,'go-0-1',b,'go-1-2',identify,open];
const revisit=[...dialogue,scene,'go-2-0',safe,voice];
const delayed=[safe,'go-0-2',scene,'go-2-0',voice];
const closed=[...dialogue,'go-2-0',safe,'go-0-2'];
const refused=[...dialogue,scene,refuse,'go-2-0'];
const rule=pack.world.witnessProtection;
assert.deepEqual([row.cells,row.binding.readerVersion,sha(original),digest(pack),row.binding.bundleSha256],
  ['CM4:CS4','unified-34',mapping.sha256,row.binding.packSha256,digest({packSha256:digest(pack),sourceMap:map})]);
assert.deepEqual([map.compiledScope,map.omitted.map(o=>o.id),map.agreements,pack.world.negotiation.offers,
  pack.world.returnSites,pack.story.endings,pack.story.receipts],['witness-protection-only',[judge,agree,send],{},[],[],[],{}]);
assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length],[8,7,6]);
for(const [i,step] of [rule.protection,rule.independentAccount,rule.inspection].entries()) {
  const action=source.actions[i+4], ptr=map.actions[step.actionId];
  assert.deepEqual([step.sourceAction,step.at,step.target,step.fact],[action.id,action.at,action.target,action.grant]);
  assert.deepEqual([ptr.path,ptr.source,ptr.beat],['/actions/'+(i+4),'/evidence/'+(i+2)+'/source',
    '/investigation/investigationBeats/'+action.id+'/0']);
}
function noEnding(session) {
  const view=session.view();
  assert.equal(view.resultOnly,true);
  assert.equal(view.consentReceipt,null);
  assert.equal(view.report,null);
  assert(!view.actions.some(action=>/^(offer|return|compare|continue):/.test(action.id)));
  assert(!snapshot(session).evidence.includes('judge'));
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
const tracks=await Promise.all([primary,revisit,delayed,closed,refused,[...dialogue,refuse]].map(path=>walk(path)));
const [main,late,alone,protectedOnly,afterScene,early]=tracks;
assert.deepEqual(tracks.map(stages=>state(stages.at(-1)).elapsed),[9,10,5,9,9,7]);
const record=s=>s.witnessProtection;
function checkPair(stages,sr,vr,ir) {
  const s=state(stages.at(-1)), {protection,account}=record(s);
  const events=s.history.map(step=>step.event);
  assert.deepEqual(protection,{sourceAction:safe,target:'point-site0-3',at:'site0',resultFact:'safe',
    protectionRevision:sr,packSha256:row.binding.packSha256,bundleSha256:row.binding.bundleSha256});
  assert.deepEqual(events[sr-1].protection,protection);
  assert.equal(events[sr-1].type,'witness-protected');
  assert.deepEqual(account,{sourceAction:voice,target:'point-site0-4',at:'site0',resultFact:'voice',
    protectionRevision:sr,accountRevision:vr});
  assert.deepEqual(events[vr-1].account,account);
  for(const [r,target,at,fact] of [[vr,'point-site0-4','site0','voice'],[ir,'point-site2-3','site2','scene']]) {
    const e=events[r-1];
    assert.deepEqual([e.type,e.target,e.at,e.facts],['researched',target,at,[fact]]);
  }
}
checkPair(main,2,3,7);
checkPair(late,9,10,7);
checkPair(alone,1,5,3);
assert.deepEqual(state(alone[1]).evidence,['safe']);
assert.equal(record(state(alone[4])).account,null);
assert.equal(record(state(protectedOnly.at(-1))).account,null);
deny(protectedOnly.at(-1),refuse);
deny(main.at(-1),refuse);
deny(start,voice,true);
deny(main[2],safe);
deny(main[3],voice);
deny(main[4],safe);
deny(main[4],voice);
deny(main[2],scene);
for(const track of [early,afterScene]) {
  const failed=track.find(pair=>state(pair).evidence.includes('refusal0'));
  assert.equal(state(failed).elapsed,track===early?7:8);
  assert.equal(state(failed).evidence.includes('scene'),track===afterScene);
  deny(failed,scene);
  const returned=(await walk(['go-2-0'],failed)).at(-1);
  for(const step of [safe,voice]) deny(returned,step);
  assert.deepEqual(record(state(returned)),{protection:null,account:null});
  assert(state(returned).evidence.includes('refusal0'));
}
// Every cutoff is reached by travelling over actual directed edges.
function pad(prefix,site) {
  const path=[...prefix];
  const out=(site+1)%3, edge=(a,b)=>'go-'+a+'-'+b;
  if((31-path.length)%2) path.push(edge(site,out),edge(out,(out+1)%3),edge((out+1)%3,site));
  while(path.length<31) path.push(edge(site,out),edge(out,site));
  return path;
}
const limits=[[safe,[],0],[voice,[safe],0],[scene,['go-0-2'],2],[refuse,dialogue,2]];
let voiceCutoff;
for(const [name,prefix,site] of limits) {
  const steps=await walk([...pad(prefix,site),name]);
  if(name===voice) voiceCutoff=steps;
  const before=state(steps[31]), failed=state(steps[32]);
  assert.deepEqual([before.elapsed,failed.elapsed,failed.phase,failed.history.at(-1).event.type],[31,32,'failed','exhausted']);
  assert.deepEqual(failed.evidence,before.evidence);
  assert.deepEqual(record(failed),record(before));
}
console.log('Six prefixes and four real travel cutoffs, fresh legacy and world reads passed',sha(main[3][0].raw));

const runtime=createSystemExploration(pack,{fixedBinding:row.binding});
function blocked(pair,name,edit,args={}) {
  const s=state(pair), command=commands.get(name)[0];
  edit(s);
  const result=runtime.v03Dispatch(s,{...command,revision:s.revision,args:{...command.args,...args}});
  assert(!result.ok&&result.state===s,name);
}
blocked(start,voice,s=>s.evidence.push('safe'));
blocked(start,safe,()=>{},{targetId:rule.independentAccount.target});
blocked(main[2],voice,()=>{},{targetId:rule.protection.target});
const corrupt=[
  s=>{delete s.witnessProtection;},
  s=>{record(s).protection=null;},
  s=>{s.history[1].event.type='researched';},
  s=>{s.history[1].event.at='site2';},
  s=>{s.history[1].args.targetId=rule.independentAccount.target;},
  s=>{delete s.history[1].event.protection;},
  ...Object.entries({sourceAction:voice,target:rule.independentAccount.target,at:'site1',resultFact:'voice',
    protectionRevision:1,packSha256:'0'.repeat(64),bundleSha256:'0'.repeat(64)}).map(([k,value])=>s=>{
    record(s).protection[k]=value;
    s.history[1].event.protection=record(s).protection;
  }),
];
for(const edit of corrupt) blocked(main[2],voice,edit);
async function forged(session,edit,code='invalid-save-state') {
  const envelope=JSON.parse(session.raw);
  edit(envelope.state,envelope.binding);
  await assert.rejects(fresh().loadSave(JSON.stringify(envelope)),{code});
}
for(const edit of [...corrupt,s=>{record(s).account=null;},s=>{s.history[2].event.at='site2';},
  s=>{s.history[6].event.at='site0';},s=>{s.history[2].event.target=rule.protection.target;},
  s=>{s.history.reverse();},s=>{s.evidence.push('judge');},
  s=>{s.history[2].event.account=record(s).account={...record(s).account,accountRevision:2,protectionRevision:3};},
  s=>{s.history[2].event.account=record(s).account={...record(s).account,sourceAction:safe};},
]) await forged(main.at(-1)[0],edit);
for(const key of ['packSha256','bundleSha256','readerVersion']) {
  await forged(main[3][0],(_,binding)=>{binding[key]=key==='readerVersion'?'unified-33':'0'.repeat(64);},'pack-not-registered');
}
await assert.rejects(fresh().loadSave(main[3][1].raw),{code:'unsupported-reader'});
await assert.rejects(readers[1]().loadSave(main[3][0].raw),{code:'unsupported-reader'});
const previousFixture=prior.partial.cases.get(caseId);
if(previousFixture) {
  for(const track of tracks) for(const [s] of track) await cold(prior.partial.consumer,s);
} else await assert.rejects(prior.partial.consumer().loadSave(main[3][0].raw),{code:'unsupported-reader'});
for(const make of [directory.consumer,standard.partial.consumer])
  await assert.rejects(make().loadSave(main[3][0].raw),{code:'pack-not-registered'});

for(const edit of [
  p=>{p.actions[4].requires=['scene'];},p=>{p.actions[4].cost=0;},
  p=>{p.actions[4].afterIdentity=true;},p=>{p.actions[4].visibleWhen.completedAction=open;},
  p=>{p.actions[5].requires=[];},p=>{p.actions[6].requires=['safe'];},
  p=>{p.actions[8].visibleWhen.excludes.pop();},p=>{p.evidence[3].source=rule.protection.target;},
  p=>{p.investigation.investigationBeats[voice]=p.investigation.investigationBeats[safe];},
  p=>{p.actions[2].grant='safe';},p=>{p.actions[9].requires=['voice'];},
]) {
  const changed=structuredClone(source);
  edit(changed);
  const bytes=Buffer.from(json(changed)), sha256=sha(bytes);
  assert.throws(()=>compileCandidateComparison(bytes,id,{...ledger,candidate:{...ledger.candidate,sha256}},{...mapping,sha256}),/fall\.r04\//);
}
for(const edit of [
  w=>{w.witnessProtection.independentAccount.target=rule.protection.target;},
  w=>{w.witnessProtection.protection.at='site1';},
  w=>{w.fieldwork.topics.find(t=>t.id==='voice').requires=[];},
  w=>{w.fieldwork.topics.push({id:'copy',at:'site0',target:'point-site0-3',kind:'read',records:['safe']});},
  w=>{w.returnSites.push({at:'site2',policy:'voluntary'});},
]) {
  const changed=structuredClone(pack);
  edit(changed.world);
  assert.throws(()=>createSystemExploration(changed,{fixedBinding:row.binding}),TypeError);
}

// A private control stops at ordinary readings. No such pack is emitted or registered.
const weak=compileCandidateComparison(original,id,ledger,{
  cells:mapping.cells,sha256:mapping.sha256,field:mapping.field,materialInputs:{[judge]:['scene','voice']},
  actions:mapping.actions.map(([verb,name])=>[name===safe?'read':name===judge?'present':verb,name]),
});
const bytes=Buffer.from(json(weak.pack)), packSha256=sha(bytes);
assert.equal(packSha256,'59dacc2ed7dd65a3a3eaf36460c6e20a9c197335f0f00d9c4c06bdc0e180fb88');
const binding={...row.binding,caseId:weak.pack.id,configId:weak.pack.configId,packVersion:weak.pack.version,
  readerVersion:'unified-1',packSha256,bundleSha256:digest({packSha256,sourceMap:weak.sourceMap})};
const control=()=>world.createFixedCaseConsumer({manifest:[binding],readPack:()=>bytes,sha256:sha});
let session=await control().createRun(binding,7);
for(const name of [a,safe,voice]) {
  const view=session.view(), pick=choose(view,pointers(weak.sourceMap),name);
  session=await cold(control,session.submit(adapters[0](view,pick)).session);
}
assert.equal(snapshot(session).history[1].event.type,'researched');
assert(!snapshot(session).witnessProtection);
blocked(main[2],voice,s=>{s.history[1]=snapshot(session).history[1];});
await forged(main[3][0],s=>{s.history=snapshot(session).history;});
console.log('Ordinary reading, altered source, forged receipt, wrong binding and replay controls passed');

for(const dir of [standard,prior,build]) {
  assert.equal(dir.directory.rows.size,dir===prior?104:105);
  if(dir===prior) assert(!dir.directory.rows.has(id));
  else assert.equal(dir.directory.rows.get(id).binding.caseId,'fall-r04-comparison');
  assert.equal(dir.partial.cases.size,dir===build||dir===prior&&previousFixture?3:2);
}
for(const next of [standard,build]) {
  for(const [category,list,key] of [['directory','rows','slotKey'],['partial','cases','partialSlotKey']]) {
    for(const [name,oldRow] of prior[category][list]) {
      if(name===caseId&&next===standard) {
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
for(const name of ['triumph.r12','fall.r08','cult.r11']) {
  const oldRow=prior.directory.rows.get(name), path=primaryRoutes[name];
  const {session:before}=await execute(prior,oldRow,path.slice(0,-1));
  const restored=await cold(directory.consumer,before), view=restored.view();
  const action=choose(view,pointers(await directory.sourceMap(oldRow)),path.at(-1));
  const returned=restored.submit(adapters[0](view,action));
  assert(returned.ok);
  assert.equal(returned.session.raw,(await execute(prior,oldRow,path)).session.raw);
}
for(const ref of prior.partial.cases.values()) {
  const s=await prior.partial.consumer().createRun(ref.binding,ref.seed), view=s.view();
  const action=view.actions.find(a=>a.enabled&&a.id.startsWith('read:'));
  assert(action);
  await cold(fresh,s.submit(prior.buildV03Command(view,action)).session);
}
console.log('104+2 prior fixed bindings, slots and bytes, three prior endings and both partial saves passed');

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
      assert.equal(await page.locator('#case-row option').count(),106);
      assert.equal(await page.locator('#case-row option[value="fall.r04"]').count(),1);
      assert.equal(await page.locator('#case-row option[value="fall-r04-protection-witness"]').count(),0);
      await page.close();
      await enter(partialUrl);
      await page.selectOption('#case-row',caseId);
      assert.equal(page.url(),bookmark);
      await page.click('#start');
      await progress(0);
      const button=id=>page.locator('button[data-action='+JSON.stringify(id)+']');
      await page.selectOption('#target',rule.independentAccount.target);
      assert.equal(await button(rule.independentAccount.actionId).count(),1);
      assert(await button(rule.independentAccount.actionId).isDisabled());
      for(const [index,name] of path.entries()) {
        const view=track[index][0].view(), action=choose(view,origins[0],name);
        const target=view.hotspots.find(point=>point.actions.includes(action.id)).id;
        assert(await page.locator('#target option').evaluateAll((options,id)=>options.some(o=>o.value===id),target),target);
        await page.selectOption('#target',target);
        assert.equal(await button(action.id).count(),1,action.id);
        assert(await button(action.id).isEnabled(),action.id);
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
      if(path===closed) {
        // Without offers or a refusal, the subject has no remaining interaction.
        assert.equal(await page.locator('#target option[value="subject"]').count(),0);
        assert.equal(await button('raise:subject:refusal0').count(),0);
      }
      if(path===refused) for(const step of [rule.protection,rule.independentAccount]) {
        if(await page.locator('#target option').evaluateAll((options,id)=>options.some(o=>o.value===id),step.target)) {
          await page.selectOption('#target',step.target);
          assert.equal(await button(step.actionId).count(),0);
        }
      }
      await Promise.all(pending);
      console.log('Chrome',path.length,'steps, cold',checkpoints,sha(await stored()));
      await context.close();
    }
    await check(primary,main,[2,3,9]);
    await check(revisit,late,[7,9,10]);
    await check(delayed,alone,[1,3,5]);
    await check(closed,protectedOnly,[8,9]);
    await check(refused,afterScene,[8,9]);
    const cutoff=[...pad([safe],0),voice];
    await check(cutoff,voiceCutoff,[1,31,32]);
    assert.deepEqual(errors,[]);
    for(const file of ['tools/unified/consumer-core.mjs','tools/unified/field.mjs','dist/system-exploration.mjs',
      'dist/world-witness-protection.mjs','dist/world-witnessed-check.mjs','dist/world-fieldwork.mjs']) {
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
