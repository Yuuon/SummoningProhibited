// Synthetic inputs only. No entry is added to the published or trial catalog.
import assert from 'node:assert/strict';
import {cp,copyFile,mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {serveUnified} from './serve.mjs';
import {canvasDriver} from './canvas-driver.mjs';
import {join,resolve} from 'node:path';
import {compileCandidateComparison,emitCandidateComparisons} from '../story-migration/candidate-world-comparison.mjs';
import {fourRegularComparisons} from '../story-migration/four-regular-comparison.mjs';
import {compileTopicInteractions} from '../story-migration/topic-interactions.mjs';
import {json,digest,sha256} from '../story-migration/producer.mjs';
import {createFixedCaseConsumer,readerVersionForPack} from './consumer-core.mjs';
import {adaptV03View,buildV03Command} from '../../dist/v03-adapter.mjs';
import ferry from '../../dist/cases/timed-evacuation-exploration.json' with {type:'json'};
import {snapshot} from './verify.mjs';

const [root,build,pw,chrome]=process.argv.slice(2);
assert(root&&Boolean(build)===Boolean(pw)&&Boolean(build)===Boolean(chrome),'Usage: node tools/unified/verify-shared-topics.mjs CANDIDATE_DATA [BUILD PLAYWRIGHT_MODULE CHROME]');
const {rows}=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url)));
const row='royal-mandate.r12',record=rows[row];
const original=await readFile(join(root,record.candidate.file));
assert.equal(sha256(original),record.candidate.sha256);
const mapping=fourRegularComparisons[row];
function bind({pack,sourceMap}) {
  const packSha256=digest(pack);
  return {caseId:pack.id,configId:pack.configId,contract:'system-exploration',packVersion:pack.version,
    path:'cases/'+pack.id+'.json',readerVersion:readerVersionForPack(pack),
    packSha256,bundleSha256:digest({packSha256,sourceMap})};
}
function overlay(parent,bytes,requirements) {
  return compileTopicInteractions({pack:parent.pack,map:parent.sourceMap,binding:bind(parent)},bytes,requirements);
}
const control=overlay(compileCandidateComparison(original,row,record,mapping),original);
assert.equal(digest(control.pack),'593da8beac6f8a65f70ddf7d9c7b86122f3518d3e661b6ead20ac51bc9b64053');
assert.equal(digest(control.sourceMap),'e6ab1eae30d1989c778b7cf9a2b274341254b46e97489ea1094d0f5259972fcb');

const enter='move:go-0-1',A='read:point-site1-3:do-front',B='ask:peer:peer-check';
const common='read:point-site1-4:truth',specific='read:point-site1-3:side';
const requirements=[{from:'peer-check',to:'side'}];
function fixture() {
  const source=JSON.parse(original),rules=structuredClone(mapping);
  source.id=source.configId='shared-test';
  const at='site1',target='point-site1-3',action='do-front';
  const base=source.actions.find(a=>a.id===action),beats=source.investigation.investigationBeats;
  source.hotspots[at].push({id:'peer',kind:'traveller',dialogue:true,portraitKind:'traveller',
    mode:'visible',label:'B',u:0.75,v:0.8,actions:['peer-check']});
  source.hotspots[at].find(p=>p.id===target).actions.push('side');
  source.evidence.push({...source.evidence.find(e=>e.id==='front'),id:'side',label:'C',text:'C'});
  source.actions.push({...base,id:'peer-check',label:'B',category:'talk',target:'peer'},
    {...base,id:'side',grant:'side',label:'C',requires:['front']});
  beats['peer-check']=beats[action];
  source.investigation.investigationCards.side={lane:'case',title:'C',summary:'C',keywords:[]};
  beats.side=[['me','C']];
  rules.actions.push(['ask','peer-check'],['read','side']);
  rules.field.beats+=2;
  source.sharedTopicFacts=[{fact:'front',sources:[{action,at,target},{action:'peer-check',at,target:'peer'}]}];
  return {source,rules};
}
function produce(change=()=>{},guards=requirements) {
  const {source,rules}=fixture();
  change(source,rules);
  const bytes=Buffer.from(json(source));
  const candidate={...record.candidate,id:source.id,sha256:sha256(bytes)};
  const parent=compileCandidateComparison(bytes,'fixture',{...record,candidate},{...rules,sha256:candidate.sha256});
  return overlay(parent,bytes,guards);
}
const sample=produce();
const {pack,sourceMap}=sample;
const origins=sourceMap.interactions.origins.filter(o=>o.grant==='front');
assert.deepEqual(origins.map(o=>o.actionId),[A,B]);
assert.deepEqual(sourceMap.interactions.edges.find(e=>e.to==='truth').from,['do-front','peer-check']);
assert(!pack.world.fieldwork.topics.some(t=>t.repeat));
function consumer(data) {
  const binding=bind(data);
  const create=()=>createFixedCaseConsumer({manifest:[binding],readPack:()=>Buffer.from(json(data.pack)),sha256});
  return {start:(seed=7)=>create().createRun(binding,seed),restore:raw=>create().loadSave(raw)};
}
const find=(s,id)=>s.view().actions.find(a=>a.id===id);
const command=(s,id)=>buildV03Command(s.view(),find(s,id)??{id});
async function step(s,id,reader) {
  const result=s.submit(command(s,id));
  assert(result.ok,id+' '+JSON.stringify(result.reason));
  const next=await reader.restore(result.session.raw);
  assert.equal(next.raw,result.session.raw);
  assert.deepEqual(next.view(),result.session.view());
  assert.deepEqual(next.reviewField(),result.session.reviewField());
  return next;
}
// Without explicit opt-in a shared receipt still closes the other route.
const legacyTopics=[
  {kind:'read',target:'arrival-ring',id:'aa'},{kind:'ask',target:'arrival-clerk',id:'bb'},
].map(t=>({...t,at:ferry.start,records:['shared']}));
const legacy={...ferry,story:{},world:{...ferry.world,fieldwork:{topics:legacyTopics},
  facts:[...ferry.world.facts,{id:'shared',kind:'fact',source:'arrival-ring',sourceLabel:'X',text:'X',label:'X'}]},
  interactions:{flags:['aa','bb'],actions:[],topics:legacyTopics.map(({id})=>({id,set:[id]}))}};
const old=consumer({pack:legacy,sourceMap:{}});
for(const [first,second] of [legacyTopics,legacyTopics.slice().reverse()]) {
  const id=t=>[t.kind,t.target,t.id].join(':');
  const s=await step(await old.start(),id(first),old);
  assert.equal(s.submit(command(s,id(second))).reason.code,'alreadyDone');
  assert.deepEqual(snapshot(s).flags,[first.id]);
}

const reader=consumer(sample);
const start=await step(await reader.start(),enter,reader);
assert(!find(start,common).enabled&&!find(start,specific).enabled);
for(const [first,second] of [[A,B],[B,A]]) {
  const after=await step(start,first,reader);
  assert(find(after,second).enabled);
  assert.equal(snapshot(after).elapsed,snapshot(start).elapsed+1);
  assert(!after.reviewField().records.some(r=>r.action.id===second));
  assert(find(after,common).enabled);
  assert.equal(find(after,specific).enabled,first===B);
  assert((await step(after,common,reader)).view().evidence.some(e=>e.id==='truth'));
  const both=await step(after,second,reader),state=snapshot(both);
  assert.equal(state.elapsed,snapshot(after).elapsed+1);
  assert.deepEqual(state.evidence,['front']);
  assert.deepEqual(state.flags.slice().sort(),['origin-do-front','origin-peer-check','record-front']);
  assert.deepEqual(state.history.filter(h=>h.event.type==='researched').map(h=>[h.id,h.event.facts]),
    [[first,['front']],[second,[]]]);
  assert(!state.verified&&!state.consentReceipt);
  assert(find(both,specific).enabled&&find(both,common).enabled);
  for(const id of [A,B]) {
    assert.equal(both.submit(command(both,id)).reason.code,'alreadyDone');
    assert.equal(both.reviewField().records.filter(r=>r.action.id===id).length,1);
  }
  const forged=JSON.parse(both.raw);
  forged.state.history.at(-1).event.variant=forged.state.history.at(-2).event.variant;
  await assert.rejects(reader.restore(json(forged)));
  console.log(first,'then',second,state.evidence,state.flags);
}

const reject=(s,cmd)=>{
  const before=s.view(),result=s.submit(cmd);
  assert(!result.ok);
  assert.deepEqual(s.view(),before);
  return result.reason.code;
};
reject(start,{...command(start,A),args:command(start,B).args});
reject(start,command(start,specific));
const unrelated=await step(start,'read:point-site1-2:id-a',reader);
assert(!find(unrelated,common).enabled&&!snapshot(unrelated).flags?.length);
// Receiving the same fact twice must not make one genuine ID source sufficient.
const withBoth=await step(await step(unrelated,A,reader),B,reader);
const visit=await step(withBoth,'move:go-1-2',reader);
assert(!find(visit,'verify:subject').enabled);
reject(visit,command(visit,'verify:subject'));

// Visibility and explicit exclusions survive the shared-source conversion.
const exclusive=consumer(produce(s=>{
  s.actions.find(a=>a.id==='peer-check').visibleWhen={excludes:['front']};
  s.actions.find(a=>a.id==='side').visibleIf=['front'];
}));
const before=await step(await exclusive.start(),enter,exclusive);
assert(find(before,B).enabled&&!find(before,specific));
const chosen=await step(before,A,exclusive);
assert(!find(chosen,B)&&!find(chosen,specific).enabled);
assert(!chosen.reviewField().records.some(r=>r.action.id===B));
assert.equal(reject(chosen,{...command(before,B),revision:chosen.view().revision}),'unavailable');
const prior=start.submit(command(start,A));
assert(prior.ok);
assert.equal(prior.session.submit(command(start,B)).reason.code,'staleRevision');
const altered=JSON.parse(unrelated.raw);
altered.state.flags=['record-front','origin-do-front'];
await assert.rejects(reader.restore(json(altered)));
const blocked=consumer(produce(s=>s.actions.find(a=>a.id==='peer-check').requires=['id-a']));
const one=await step(await step(await blocked.start(),enter,blocked),A,blocked);
assert(!find(one,B).enabled);
assert.equal(reject(one,command(one,B)),'worldConditionRequired');
assert.deepEqual(snapshot(one).flags,['record-front','origin-do-front']);
const expired=consumer(produce(s=>{s.timeLimit=3;s.parTime=2}));
const end=await step(await step(await step(await expired.start(),enter,expired),A,expired),B,expired);
assert.equal(end.view().phase,'failed');
assert.deepEqual(snapshot(end).flags,['record-front','origin-do-front']);
assert.deepEqual(snapshot(end).evidence,['front']);
const denied=consumer(produce(s=>{s.timeLimit=2;s.parTime=1}));
const empty=await step(await step(await denied.start(),enter,denied),A,denied);
assert.equal(empty.view().phase,'failed');
assert.deepEqual(snapshot(empty).evidence,[]);
assert(!snapshot(empty).flags?.length);
// Exercise both boundaries independently. consumer() computes a fresh digest
// so a stale binding cannot masquerade as rejection of a derived fact.
for(const key of ['derivedFrom','photoOf','copiedFrom']) {
  assert.throws(()=>produce(s=>{s.evidence.find(f=>f.id==='front')[key]='id-a'}),
    /Invalid shared fact: front/);
  const invalid=structuredClone(sample);
  invalid.pack.world.facts.find(f=>f.id==='front')[key]='id-a';
  await assert.rejects(consumer(invalid).start(),{code:'invalid-pack'});

  // Ordinary legacy topics may still collect and display a copy.
  const ordinary=structuredClone(legacy);
  ordinary.world.facts.find(f=>f.id==='shared')[key]='arrival-stub';
  const compatible=consumer({pack:ordinary,sourceMap:{}});
  const s=await step(await compatible.start(),'read:arrival-ring:aa',compatible);
  const copy=adaptV03View(s.view()).evidence.find(f=>f.id==='shared');
  assert.equal(copy.derivedFrom,'arrival-stub');
  assert.equal(copy.isPhoto,true);
  assert.equal(find(s,'ask:arrival-clerk:bb').disabledReason.code,'alreadyDone');
  console.log(key,'shared source rejected at production and load; legacy cold read passed');
}
const aliases={derivedFrom:'first',photoOf:'second',copiedFrom:'third'};
const origin=ev=>adaptV03View({evidence:[{id:'copy',...ev}]}).evidence[0].derivedFrom;
assert.equal(origin(aliases),'first');
assert.equal(origin({...aliases,derivedFrom:null}),'second');
assert.equal(origin({}),null);
for(const change of [
  s=>delete s.sharedTopicFacts,
  s=>s.sharedTopicFacts[0].sources.pop(),
  s=>s.sharedTopicFacts[0].sources.push(s.sharedTopicFacts[0].sources[0]),
  s=>s.sharedTopicFacts[0].sources[1].action='do-truth',
  s=>s.sharedTopicFacts[0].sources[1].target='point-site1-3',
  s=>s.investigation.investigationBeats['peer-check']=[['me','?']],
  s=>s.evidence.push({...s.evidence.find(e=>e.id==='front')}),
  s=>s.identityRule.proof.push('front'),
  s=>s.evidence.find(e=>e.id==='front').kind='claim',
]) assert.throws(()=>produce(change));
assert.throws(()=>produce(undefined,[{from:'peer-check',to:'do-id-a'}]),/Unrelated/);
console.log('Replay, stale/forged origins, missing prerequisites, expiry and single-source pins passed');

if(build) {
  const {chromium}=await import(pathToFileURL(resolve(pw)));
  const dir=await mkdtemp(join(tmpdir(),'shared-topics-'));
  let server,browser;
  try {
    const dist=join(dir,'dist'),input=resolve(build,'dist');
    await cp(input,dist,{recursive:true,filter:path=>path!==join(input,'cases')});
    await cp(resolve(build,'unified'),join(dir,'unified'),{recursive:true});
    const generated=join(dir,'output');
    await emitCandidateComparisons(generated,[{...sample,registration:{id:pack.id,label:'AB',localPreview:true}}],
      {readerVersion:readerVersionForPack});
    await cp(join(generated,'cases'),join(dist,'cases'),{recursive:true});
    await copyFile(join(generated,'comparison-entry.json'),join(dist,'cases/catalog.json'));
    const site=await serveUnified(dir,0);
    server=site.server;
    browser=await chromium.launch({executablePath:chrome,headless:true,timeout:0,
      args:['--enable-unsafe-swiftshader','--disable-background-networking']});
    for(const ids of [[A,B],[B,A]]) {
      const page=await browser.newPage({viewport:{width:1440,height:810}});
      const {debug,idle,click,dismiss,act}=canvasDriver(page);
      const raw=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('summoning-prohibited:single-run:1')).active.rawSave);
      await page.goto(new URL('/?case='+pack.id,site.url).href,{waitUntil:'networkidle'});
      await idle();
      await click('preview-new');
      await dismiss();
      const initial=JSON.parse(await raw());
      let s=await reader.start(initial.seed);
      assert.deepEqual(initial,snapshot(s));
      assert.equal((await debug()).settings.lowDifficultyHints,false);
      for(const id of [enter,...ids,specific,common]) {
        await act(s.view(),id);
        await dismiss();
        s=await step(s,id,reader);
        assert.deepEqual(JSON.parse(await raw()),snapshot(s));
        if(ids.includes(id)) {
          const saved=await raw();
          await page.reload({waitUntil:'networkidle'});
          await idle();
          await click('preview-continue');
          await dismiss();
          assert.equal(await raw(),saved);
        }
      }
      console.log('Chrome cold',ids,snapshot(s).evidence,snapshot(s).flags);
      await page.close();
    }
  } finally {
    await browser?.close();
    server?.close();
    await rm(dir,{recursive:true,force:true});
  }
}
