import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {siteTrialMappings} from '../story-migration/site-trial-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {primaryRoutes} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';
import {serveUnified} from './serve.mjs';
import {ordinarySiteTrial,verifySiteReturn} from './verify-site-return.mjs';

const [root,normal,baseline,legacy,candidates,playwright,chrome]=process.argv.slice(2);
assert(root&&normal&&baseline&&legacy&&candidates&&!!playwright===!!chrome,
  'Usage: verify-site-trial.mjs FIXTURE DEFAULT PARENT LEGACY_READER CANDIDATE_DATA [PLAYWRIGHT_MODULE CHROME]');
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
const id='desire.r10', caseId='desire-r10-site-trial', mapping=siteTrialMappings[id];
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
const [identify,open,a,b,release,limit,neutral,trial,refuse,agree,send]=names;
const ab='go-0-1',ba='go-1-0',bc='go-1-2',cb='go-2-1',ac='go-0-2';
const dialogue=[a,ab,b,bc,identify,open];
const primary=[...dialogue,cb,release,limit,bc,neutral,trial];
const early=[a,ab,b,release,limit,bc,neutral,identify,open,trial];
const first=[ab,release,limit,bc,neutral,cb,b,ba,a,ac,identify,open,trial];
const revisit=[...early,cb,bc];
const refused=[...dialogue,refuse], late=[...early.slice(0,-1),refuse];
const {fieldTrial:rule}=pack.world;
assert.deepEqual([row.cells,row.binding.readerVersion,sha(original),digest(pack),row.binding.bundleSha256],
  ['BO10:BU10','unified-38',mapping.sha256,row.binding.packSha256,digest({packSha256:digest(pack),sourceMap:map})]);
assert.deepEqual([map.compiledScope,map.omitted.map(o=>o.id),map.agreements,pack.world.negotiation.offers,
  pack.world.returnSites,pack.story.endings,pack.story.receipts],['site-trial-only',[agree,send],{},[],[],[],{}]);
assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length],[9,8,6]);
const point=path=>path.slice(1).split('/').reduce((o,key)=>o[key],source);
const entry=name=>Object.values(map.actions).find(p=>p.id===name);
for(const [i,name] of names.entries()) {
  const p=entry(name)??map.omitted.find(o=>o.id===name);
  assert.equal(p.path,'/actions/'+i);
  if(i<2||i>8) continue;
  const act=source.actions[i];
  assert.deepEqual([point(p.at),point(p.source),point(p.beat)[1],point(p.cost)],
    [act.at,act.target,source.evidence.find(e=>e.id===act.grant).text,1]);
  if(i>=4&&i<=7) {
    const key=['release','rangeCheck','siteCheck','action'][i-4];
    assert.deepEqual(rule[key],{sourceAction:name,target:act.target,at:act.at,cost:1,requires:act.requires??[],
      excludes:act.visibleWhen.excludes,resultFact:act.grant});
    assert.equal(point(map.fieldTrial[key].hotspot).id,act.target);
    assert.equal(p.worldRule,'/world/fieldTrial/'+key);
  }
}
const {packSha256,bundleSha256}=row.binding;
function noEnding(session) {
  const view=session.view(), s=snapshot(session);
  assert.deepEqual([view.resultOnly,view.consentReceipt,view.report,s.inventory],[true,null,null,{}]);
  assert(!view.actions.some(action=>/^(offer|return|continue):/.test(action.id)));
  assert.deepEqual(view.fieldTrialState,s.fieldTrialState);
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
const routes=[primary,early,first,revisit,refused,late];
const tracks=[];
for(const route of routes) tracks.push(await walk(route));
const [main,beforeIdentity,beforeAll,visit,earlyRefusal,lateRefusal]=tracks;

// The same three environmental actions are valid before or after identification.
for(const [index,path] of routes.slice(0,4).entries()) {
  const stages=tracks[index], s=state(stages.at(-1));
  const rev=name=>path.indexOf(name)+1;
  const {trial:receipt,environment}=s.fieldTrialState;
  const {trialId}=receipt;
  assert.equal(trialId,rule.id);
  for(const [name,key,type,link] of [
    [release,'release','tracking-released',{released:true}],
    [limit,'rangeCheck','contract-range-checked',{releaseRevision:rev(release)}],
    [neutral,'siteCheck','return-site-checked',{rangeRevision:rev(limit)}],
  ]) {
    const {at,target,grant:resultFact}=source.actions.find(a=>a.id===name);
    const record={trialId,packSha256,bundleSha256,sourceAction:name,target,at,resultFact,revision:rev(name),...link};
    assert.deepEqual(environment[key],record);
    assert.deepEqual(s.history[rev(name)-1].event,{type,target,at,variant:resultFact,facts:[resultFact],receipt:record});
    assert.equal(state(stages[rev(name)-1]).fieldTrialState.environment[key],null);
  }
  assert.deepEqual(receipt,{trialId,packSha256,bundleSha256,operation:'site-return-preview',sourceAction:trial,
    subject:'subject',at:'site2',identityRevision:rev(identify),openedRevision:rev(open),
    releaseRevision:rev(release),rangeRevision:rev(limit),siteRevision:rev(neutral),revision:rev(trial),
    resultFact:'trial',preview:{recipientId:'subject',at:'site2',policy:'voluntary',stopped:true,returned:false}});
  assert.deepEqual(s.history[rev(trial)-1].event,{type:'field-trial',target:'subject',at:'site2',variant:'trial',
    facts:['trial'],trial:receipt});
  assert.deepEqual([s.elapsed,s.revision,s.position,s.phase,s.fieldTrialState.status],
    [path.length,path.length,'site2','explore','completed']);
  assert.equal(state(stages[rev(trial)-1]).fieldTrialState.status,'untried');
  assert.equal(state(stages[rev(trial)]).elapsed,rev(trial));
}
assert.deepEqual([state(main[12]).fieldTrialState.trial.releaseRevision,
  state(main[12]).fieldTrialState.trial.rangeRevision,state(main[12]).fieldTrialState.trial.siteRevision],[8,9,11]);
for(const track of tracks) for(const [session] of track) {
  for(const actionId of ['offer:subject:agree','return:subject']) {
    const result=session.submit({type:'interact',revision:session.view().revision,actionId,
      args:{targetId:'subject',...(actionId.startsWith('offer:')?{offerId:agree}:{})}});
    assert(!result.ok&&!result.session);
  }
}
deny(main[7],limit,true);
deny(main[6],neutral,true);
deny(main[6],trial,true);
deny(beforeAll[5],trial);
deny(beforeIdentity[8],trial);
deny(main[8],release);
deny(main[9],limit);
deny(main[11],neutral);
deny(main[12],trial);
deny(main[12],refuse);
deny(main[6],release);
deny(main[9],neutral);
deny(main[9],trial);
for(const track of [earlyRefusal,lateRefusal]) {
  const pair=track.at(-1), s=state(pair);
  assert.equal(s.history.at(-1).event.type,'refused');
  assert.equal(s.elapsed,track===lateRefusal?10:7);
  assert.deepEqual(s.fieldTrialState,state(track.at(-2)).fieldTrialState);
  assert.equal(!!s.fieldTrialState.environment.siteCheck,track===lateRefusal);
  const [,away,returned]=await walk([cb,bc],pair);
  for(const name of [release,limit]) deny(away,name);
  for(const name of [neutral,trial,refuse]) deny(returned,name);
  assert.deepEqual(state(returned).evidence,s.evidence);
  assert.deepEqual(state(returned).fieldTrialState,s.fieldTrialState);
}

// Only original moves: a triangle handles odd differences.
function pad(prefix,hour=31) {
  const site1=prefix.findLast(name=>name.startsWith('go-')).endsWith('1');
  const triangle=site1?[ba,ac,cb]:[cb,ba,ac];
  const path=(hour-prefix.length)%2?[...prefix,...triangle]:prefix;
  return [...path,...Array((hour-path.length)/2).fill(site1?[bc,cb]:[cb,bc]).flat()];
}
const cutoffs=[[7,release],[8,limit],[10,neutral],[11,trial],[11,refuse]]
  .map(([length,step])=>[...pad(primary.slice(0,length)),step]);
const expired=await Promise.all(cutoffs.map(path=>walk(path)));
for(const stages of expired) {
  const before=state(stages[31]), failed=state(stages[32]);
  assert.deepEqual([before.elapsed,failed.elapsed,failed.phase,failed.history.at(-1).event.type],[31,32,'failed','exhausted']);
  for(const key of ['evidence','fieldTrialState','consentReceipt']) assert.deepEqual(failed[key],before[key]);
}
const near=[29,30].map(hour=>[...pad(primary.slice(0,-1),hour),trial]);
const nearTracks=await Promise.all(near.map(path=>walk(path)));
for(const [i,stages] of nearTracks.entries()) {
  const s=state(stages.at(-1));
  assert.deepEqual([s.elapsed,s.fieldTrialState.trial.revision,s.phase],[30+i,30+i,'explore']);
}
console.log('Four trial orders, two refusals, five cutoffs and two late previews passed',sha(main[12][0].raw));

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
blocked(main[7],release,()=>{},{targetId:'point-site1-2'});
blocked(main[11],trial,()=>{},{targetId:'point-site2-3'});
blocked(main[11],trial,()=>{},{trialId:'other'});
for(const [pair,name,edits] of [
  [main[8],limit,[
    s=>{s.fieldTrialState.environment.release.released=false;},
    s=>{s.history[7].event.receipt.sourceAction=s.fieldTrialState.environment.release.sourceAction=limit;},
    s=>{s.history[7].event.receipt.target=s.fieldTrialState.environment.release.target='point-site1-2';},
  ]],
  [main[10],neutral,[
    s=>{s.history[8].event.receipt.releaseRevision=s.fieldTrialState.environment.rangeCheck.releaseRevision=9;},
    s=>{s.history[8].event.receipt.sourceAction=s.fieldTrialState.environment.rangeCheck.sourceAction=release;},
    s=>{s.history[8].event.at='site2';},
  ]],
  [main[11],trial,[
    s=>{delete s.fieldTrialState.environment.siteCheck;},
    s=>{s.fieldTrialState.environment.siteCheck.rangeRevision=s.history[10].event.receipt.rangeRevision=8;},
    s=>{s.fieldTrialState.environment.siteCheck.bundleSha256=s.history[10].event.receipt.bundleSha256=packSha256;},
    s=>{s.history[4].event.outcome='unconfirmed';},
    s=>{s.history[5].event.target='point-site2-3';},
    s=>{s.history[0].event.at='site1';},
    s=>{s.history[7].event.type='researched';},
  ]],
]) for(const edit of edits) {
  blocked(pair,name,edit);
  await forged(pair[0],edit);
}
for(const edit of [
  s=>{s.fieldTrialState.trial.siteRevision=s.history[11].event.trial.siteRevision=9;},
  s=>{s.fieldTrialState.trial.preview.returned=s.history[11].event.trial.preview.returned=true;},
  s=>{s.history[11].event.trial.packSha256=s.fieldTrialState.trial.packSha256=oldBinding.packSha256;},
  s=>{s.fieldTrialState.trial=state(beforeIdentity[10]).fieldTrialState.trial;},
  s=>{s.consentReceipt={trialRevision:12,revision:13};},
]) await forged(main[12][0],edit);
const relabelled={...row.binding,readerVersion:'unified-37'};
const wrong=world.createFixedCaseConsumer({manifest:[relabelled],readPack:()=>read(row.binding.path),sha256:sha});
await assert.rejects(wrong.createRun(relabelled,7),{code:'pack-reader-mismatch'});
for(const key of ['packSha256','bundleSha256','readerVersion']) {
  await forged(main[3][0],(_,binding)=>{binding[key]=key==='readerVersion'?'unified-37':'0'.repeat(64);},'pack-not-registered');
}
await assert.rejects(fresh().loadSave(main[3][1].raw),{code:'unsupported-reader'});
await assert.rejects(readers[1]().loadSave(main[3][0].raw),{code:'unsupported-reader'});
for(const track of tracks) for(const [session] of track) await cold(prior.partial.consumer,session);
for(const make of [directory.consumer,standard.partial.consumer])
  await assert.rejects(make().loadSave(main[3][0].raw),{code:'pack-not-registered'});
for(const edit of [
  p=>{p.actions[4].requires=['id-b'];},p=>{p.actions[4].afterIdentity=true;},
  p=>{p.actions[5].requires=[];},p=>{p.actions[5].target='subject';},
  p=>{p.actions[5].grant='track';},p=>{p.actions[5].at='site2';},
  p=>{p.actions[6].visibleWhen.excludes=[];},p=>{p.actions[6].grant='trial';},
  p=>{p.actions[7].cost=2;},p=>{p.actions[7].requires=['track'];},
  p=>{delete p.actions[7].visibleWhen.completedAction;},p=>{p.actions[8].visibleWhen.excludes.shift();},
  p=>{p.actions[9].requires=['neutral'];},p=>{p.evidence[3].source='point-site2-3';},
  p=>{p.investigation.investigationBeats[trial][0][0]='subject';},
]) {
  const changed=structuredClone(source);
  edit(changed);
  const bytes=Buffer.from(json(changed)), sha256=sha(bytes);
  assert.throws(()=>compileCandidateComparison(bytes,id,{...ledger,candidate:{...ledger.candidate,sha256}},{...mapping,sha256}),/desire\.r10\//);
}
for(const edit of [
  w=>{w.fieldTrial.rangeCheck.sourceAction=release;},w=>{w.fieldTrial.siteCheck.requires=['track'];},
  w=>{w.fieldTrial.previewSite.at='site1';},w=>{w.fieldTrial.action.cost=2;},
  w=>{w.fieldwork.topics.push({id:'copy',at:'site1',target:'point-site1-3',kind:'read',records:['track']});},
  w=>{w.returnSites.push({at:'site2',policy:'voluntary'});},
]) {
  const changed=structuredClone(pack);
  edit(changed.world);
  assert.throws(()=>createSystemExploration(changed,{fixedBinding:row.binding}),TypeError);
}

const {binding,bytes,sourceMap:weakMap}=ordinarySiteTrial(original,ledger);
const weakHash=binding.packSha256;
const control=()=>world.createFixedCaseConsumer({manifest:[binding],readPack:()=>bytes,sha256:sha});

// Only the legacy and intentionally weak control packs can settle here.
let primaryControl;
const controls=[control,readers[1]], controlMaps=[pointers(weakMap),new Map()];
for(const [index,path] of [...routes.slice(0,4),...near].entries()) {
  const expected=[96,100,94,96,60,null][index];
  let sessions=[await control().createRun(binding,7),start[1]];
  for(const name of [...path,agree,...(expected===null?[]:[send])]) {
    sessions=await Promise.all(sessions.map((session,i)=>{
      const view=session.view(), command=adapters[i](view,choose(view,controlMaps[i],name));
      const result=session.submit(command);
      assert(result.ok,name);
      return cold(controls[i],result.session);
    }));
    assert.deepEqual(...sessions.map(s=>comparable(s.view())),name);
  }
  for(const session of sessions) {
    const {elapsed,report,phase}=session.view();
    assert.deepEqual([elapsed,phase,report?.score??report?.breakdown?.total??null],
      [path.length+1,expected===null?'failed':'complete',expected]);
  }
  const ordinary=snapshot(sessions[0]);
  assert(!ordinary.fieldTrialState);
  if(index===0) {
    primaryControl=ordinary;
    assert.deepEqual(ordinary.evidence,state(main[12]).evidence);
    for(const i of [7,8,10,11]) {
      assert.equal(ordinary.history[i].event.type,'researched');
      const edit=s=>{s.history[i]=ordinary.history[i];};
      await forged(main[12][0],edit);
      if(i<11) blocked(main[11],trial,edit);
    }
    await assert.rejects(fresh().loadSave(sessions[0].raw),{code:'pack-not-registered'});
    const altered=JSON.parse(sessions[1].raw);
    altered.state.evidence=altered.state.evidence.filter(e=>e!=='trial');
    await assert.rejects(readers[1]().loadSave(JSON.stringify(altered)),{code:'invalid-save-state'});
  }
}
console.log('Matching old scores without the required environment or preview records rejected',weakHash);

const olderFixtures=['fall-r04-protection-witness','lost-r05-pledge-witness',caseId];
for(const dir of [standard,prior,build]) {
  assert.equal(dir.directory.rows.size,dir===prior?106:107);
  assert.equal(dir.directory.rows.has(id),dir!==prior);
  assert.equal(dir.partial.cases.size,dir===standard?2:5);
  assert.equal(dir.partial.cases.has(caseId),dir!==standard);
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
const full=directory.rows.get(id);
assert.deepEqual(full,standard.directory.rows.get(id));
for(const path of [full.binding.path,full.sourceMap]) assert.deepEqual(await build.read(path),await standard.read(path));
for(const name of ['lost.r06','lost.r09','lost.r05']) {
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
console.log('106+2 bindings, bytes, slots, three prior technical slices and representative saves passed');
await verifySiteReturn({build:standard,prior,source,ledger,createSystemExploration,cold,
  legacy:{adapter:adapters[1],make:readers[1]},preview:{row,pack,tracks,expired,near:nearTracks},ordinary:primaryControl});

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
      assert.equal(await page.locator('#case-row option').count(),108);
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
      for(const [index,name] of path.entries()) {
        const view=track[index][0].view(), action=choose(view,origins[0],name);
        const target=view.hotspots.find(point=>point.actions.includes(action.id)).id;
        assert(await page.locator('#target option').evaluateAll((options,id)=>options.some(o=>o.value===id),target),target);
        await page.selectOption('#target',target);
        assert.equal(await button(action.id).count(),1,action.id);
        assert(await button(action.id).isEnabled(),action.id);
        if(name===release) {
          const next=button(commands.get(limit)[0].actionId);
          assert.equal(await next.count(),1);
          assert(await next.isDisabled());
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
      const current=track.at(-1)[0].view();
      if(current.phase==='explore') {
        assert(!current.actions.some(a=>a.enabled&&/^(runTrial|raise|offer|return):/.test(a.id)));
        // A finished encounter can have no selectable subject on resume.
        // Inspect all remaining targets, allowing historical review buttons.
        for(const value of await page.locator('#target option').evaluateAll(opts=>opts.map(o=>o.value).filter(Boolean))) {
          await page.selectOption('#target',value);
          assert.equal(await page.locator('button[data-action^="offer:"],button[data-action^="return:"]').count(),0);
        }
      }
      await Promise.all(pending);
      console.log('Chrome',path.length,'steps, cold',checkpoints,sha(await stored()));
      await context.close();
    }
    await check(primary,main,[8,9,11,12]);
    await check(early,beforeIdentity,[7,10]);
    await check(first,beforeAll,[5,13]);
    await check(revisit,visit,[10,14]);
    await check(refused,earlyRefusal,[7]);
    await check(late,lateRefusal,[7,10]);
    await check(near[1],nearTracks[1],[30,31]);
    await check(cutoffs[3],expired[3],[31,32]);
    assert.deepEqual(errors,[]);
    for(const file of ['tools/unified/consumer-core.mjs','tools/unified/field.mjs','dist/system-exploration.mjs',
      'dist/world-site-trial.mjs','dist/world-field-trial.mjs','dist/world-witnessed-check.mjs','dist/world-fieldwork.mjs']) {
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
