import assert from 'node:assert/strict';
import {references,cold,command} from './audit-readers.mjs';
import {expected,rounds,checkStep} from './browser-review.mjs';
import {proof} from './browser-departure.mjs';
import {bind,registerForAdmission} from './build.mjs';
import {json,sha256} from './producer.mjs';
import {createFixedPackLoader,readerVersionForPack,supportsReaderVersion} from '../../dist/fixed-pack.mjs';
import {createSystemExploration} from '../../dist/system-exploration.mjs';
import {createV03Engine} from '../../dist/v03-engine.mjs';
import {buildV03Command} from '../../dist/v03-adapter.mjs';
import {adaptRuntimeView} from '../../dist/v04-route.mjs';
import {fieldOptions} from '../../dist/field-actions.mjs';
import {SAFE_SCENE} from '../../dist/hud-gl.mjs';
import {hotspots,pointInHotspot} from '../../dist/scene-gl.mjs';

const refs=await references(process.argv.slice(2));
const cases=refs.filter(c=>c.binding.readerVersion==='unified-19');
assert.deepEqual(cases.map(c=>c.rowId).sort(),Object.keys(expected).sort());
const reviews=refs.filter(c=>readerVersionForPack(c.pack)==='unified-19');
assert.deepEqual(reviews.map(c=>c.rowId),cases.map(c=>c.rowId));
const escort=refs.find(c=>c.rowId==='despair.r08');
assert.equal(escort.binding.readerVersion,'unified-27');
assert.equal(readerVersionForPack(escort.pack),escort.binding.readerVersion);
assert.deepEqual(bind(escort.pack,escort.map),escort.binding);
assert(supportsReaderVersion(escort.binding.readerVersion));
const loadEscort=createFixedPackLoader({manifest:[escort.binding],readPack:()=>escort.bytes,sha256});
assert.deepEqual(await loadEscort(escort.binding),{pack:escort.pack,path:escort.binding.path});
const totals={steps:0,cold:0,denied:0,tampered:0,invalid:0,renamed:0,roomCold:0};
for(const [rowId,version] of [['lost.r05','unified-37'],['desire.r10','unified-39']]) {
  const {binding,bytes,pack,map}=refs.find(c=>c.rowId===rowId);
  assert.deepEqual([binding.readerVersion,readerVersionForPack(pack),bind(pack,map)],[version,version,binding]);
  assert(supportsReaderVersion(version));
  const load=createFixedPackLoader({manifest:[binding],readPack:()=>bytes,sha256});
  assert.deepEqual(await load(binding),{pack,path:binding.path});
}
// Actual partial bindings from 349f641 tools/unified/build.mjs. Neither
// historical prefix includes the agreement and departure actions.
for(const [caseId,readerVersion,packSha256,bundleSha256] of [
  ['lost-r05-pledge-witness','unified-36','98d1fd2e0c3ba4c9426943b69379fac1be8f579259643636fb4f93b972d30ea8',
    '4aeaa13517ba5da46d3a800e6ea0c56b890670456485944efd7df87801398790'],
  ['desire-r10-site-trial','unified-38','3f4e386c7de72286d1d24714c60fb6229352cc63bd3983ebe650878976694a3b',
    '69a1b34dea2319e0e045afc05d87cedfa1191d5425769d481b055e777922e725'],
]) {
  const binding={contract:'system-exploration',caseId,configId:caseId,packVersion:caseId+'-1',
    path:'partial/cases/'+caseId+'.json',readerVersion,packSha256,bundleSha256};
  assert(!supportsReaderVersion(readerVersion));
  const load=createFixedPackLoader({manifest:[binding],readPack:()=>assert.fail('Unsupported reader read the pack'),sha256});
  await assert.rejects(load(binding),{code:'unsupported-reader'});
  totals.invalid++;
}
const rows=cases.map(({binding,rowId,category})=>({id:binding.caseId,binding,localPreview:true,roundOnly:true,
  round:{scriptId:rowId,category,weight:1,inventoryMode:'shared-field'}}));
const data=new Map(cases.map(c=>['/'+c.binding.path,c.bytes]));
const routes=new Map(cases.map(c=>[c.pack.id,{...expected[c.rowId],primary:c.routes.primary.map(c.lookup),
  alternate:c.routes.alternate.map(c.lookup)}]));
const samples=await rounds({rows,data:new Map(data),routes});
const {packs,config}=samples[0].round;
assert.deepEqual((await registerForAdmission(rows,data)).config,config);
const start=c=>createSystemExploration(packs.get(c.pack.id),{fixedBinding:c.binding});
const snapshot=s=>JSON.parse(s.raw).state;
const find=(v,id)=>v.actions.find(a=>a.id===id);
// The two verb tables have different numeric indices. Keep the actual action order.
const action=({fieldChoice:{order,...fieldChoice},...a})=>({...a,fieldChoice});
const view=v=>({...v,actions:v.actions.map(action)});
const history=v=>({...v,records:v.records.map(r=>({...r,action:action(r.action)}))});
const progress=({position,phase,revision,elapsed,evidence})=>[position,phase,revision,elapsed,evidence.map(e=>[e.id,e.kind])];

for(const c of cases) {
  const {rowId,candidate,map,binding,pack,originals,seed}=c;
  const {world:w}=pack,{localHandoff:h,identityProof,refusals:[refusal]}=w;
  const {at,kind,subject,hotspot,complete,reviewBasis:{inputs,conclusion,completion}}=h;
  const review=conclusion.actionId,finish=completion.actionId,identify='verify:'+subject,open='negotiate:'+subject;
  const raise=['raise',subject,refusal.id].join(':'),close='closeInquiry:case',focus='focus:'+subject;
  const paths=routes.get(pack.id),{primary,alternate}=paths,[agree,send]=primary.slice(-2);
  const prefix=(path,id)=>path.slice(0,path.indexOf(id));
  const engine=start(c),other=cases.find(x=>x!==c);
  const pointer=path=>path.slice(1).split('/').reduce((o,k)=>o[k],candidate);
  const links=map.localHandoff.reviewBasis;
  assert.deepEqual(bind(pack,map),binding);
  assert.equal(c.routes.alternate.join(' '),expected[rowId].alternate);
  assert.deepEqual([subject,at,identityProof,identityProof.map(id=>w.facts.find(f=>f.id===id).source)],
    [candidate.identityRule.suspectId,candidate.fieldNegotiation.returnRule.position,candidate.identityRule.proof,candidate.identityRule.sources]);
  assert.equal(new Set(candidate.identityRule.sources).size,w.identitySources);
  for(const [i,r] of [...inputs,conclusion].entries()) {
    const p=[...links.inputs,links.conclusion][i],a=originals.get(r.actionId);
    assert.deepEqual([pointer(p.action),pointer(p.at),pointer(p.target),pointer(p.source),pointer(p.grant),pointer(p.requires)],
      [a,r.at,r.source,r.source,r.fact,r.fact]);
    assert(pointer(p.beats).some(([,text])=>text===w.facts.find(f=>f.id===r.fact).text));
    assert.deepEqual(a.requires??[],r===conclusion?inputs.map(x=>x.fact):[]);
  }
  const hand=pointer(links.completion),refuse=originals.get(raise),offer=originals.get(agree);
  assert.deepEqual(hand,originals.get(finish));
  assert.deepEqual([pointer(map.localHandoff.hotspot).id,pointer(map.localHandoff.result).id,
    pointer(map.localHandoff.resultBeat)[1]],[hotspot,complete.fact,w.facts.find(f=>f.id===complete.fact).text]);
  assert.deepEqual([hand.id,hand.at,hand.target,hand.grant,hand.requires,hand.visibleWhen.excludes,hand.cost],
    [completion.sourceAction,at,hotspot,complete.fact,complete.requires,complete.excludes,complete.cost]);
  assert.deepEqual([hand.afterIdentity,hand.visibleWhen.completedAction,hand.category],
    kind==='subject'?[true,originals.get(open).id,'talk']:[undefined,undefined,'inspect']);
  assert.deepEqual([refuse.grant,refuse.requires??[],refuse.visibleWhen.excludes,refuse.afterIdentity,refuse.visibleWhen.completedAction],
    [refusal.claim,refusal.requires,refusal.excludes,true,originals.get(open).id]);
  assert.deepEqual([offer.requires,offer.visibleWhen.excludes],[[complete.fact],complete.excludes]);
  assert.deepEqual(pack.story.receipts[offer.id],candidate.fieldNegotiation.agreements[offer.id].receipt);
  for(const t of w.fieldwork.topics) {
    const a=originals.get([t.kind,t.target,t.id].join(':')),f=candidate.evidence.find(e=>e.id===a.grant);
    assert.deepEqual([t.at,t.target,t.records,t.requires,t.hideWith,f.source,f.kind],
      [a.at,a.target,[a.grant],a.requires??[],a.visibleWhen?.excludes,t.target,w.facts.find(x=>x.id===a.grant).kind]);
  }

  const commands=new Map(),before=new Map();
  function compare({s,ref}) {
    assert.deepEqual(s,snapshot(ref));
    const v=engine.v03View(s);
    assert.deepEqual(view(v),view(ref.view()));
    assert.deepEqual(history(engine.reviewField(s)),history(ref.reviewField()));
    if(s.position!==at||kind==='subject'&&!s.history.some(e=>e.id===open)) assert(!find(v,finish));
    if(!s.consentReceipt) assert(!find(v,send));
    else if(s.phase==='explore') {
      assert.deepEqual(v.actions.map(a=>a.id),[send]);
      assert(v.actions[0].fieldReturn&&v.actions[0].requiresConfirmation);
    }
    if(s.evidence.includes(refusal.claim)) for(const id of [review,finish,agree,raise,...inputs.map(r=>r.actionId)]) assert(!find(v,id));
  }

  // A supplies the original playable actions. S supplies the exact world
  // state, event payloads and scenes, including the negative branches.
  async function walk(path,pair,name) {
    pair??={s:engine.createV03Run(seed),ref:await cold(c,await c.consumer().createRun(binding,seed))};
    compare(pair);
    const source=name&&createV03Engine(candidate);
    let original=source&&source.createV03Run(seed);
    for(const id of path) {
      if(name==='primary') before.set(id,pair);
      const {s,ref}=pair,v=engine.v03View(s),a=find(v,id),origin=originals.get(id);
      const make=(v,builder)=>id===close?builder(v,find(v,id)):command(v,id,builder);
      if(id===close) assert(a.fieldConfirmation&&a.requiresConfirmation);
      else if(id===focus) assert.equal(a.cost,1);
      else {
        assert.deepEqual([s.position,a.cost],[origin.at??origin.from,origin.cost],id);
        if(origin.category) assert.equal(a.fieldChoice.category,origin.category);
      }
      const cmd=make(v,buildV03Command);
      assert.deepEqual(cmd,make(ref.view(),c.buildV03Command));
      commands.set(id,cmd);
      const out=engine.v03Dispatch(s,cmd,{recordField:true}),old=ref.submit(cmd);
      assert(out.ok&&old.ok,id);
      assert.deepEqual(out.scene,old.scene);
      const reader=start(c),next=reader.loadV03Save(JSON.stringify(out.state));
      assert.deepEqual(next,out.state);
      assert.deepEqual(reader.v03View(next),out.view);
      assert.deepEqual(reader.review(next,next.revision),old.session.review(next.revision));
      assert.deepEqual([next.elapsed,next.revision],[s.elapsed+a.cost,s.revision+1]);
      const entry=next.history.at(-1);
      if(entry.event.type!=='exhausted') {
        if(origin?.grant) assert.deepEqual(entry.event.facts,[origin.grant]);
        checkStep(h,next,entry,s);
      }
      pair={s:next,ref:await cold(c,old.session)};
      compare(pair);
      if(source) {
        const result=source.v03Dispatch(original,command(source.v03View(original),origin.id,buildV03Command));
        assert(result.ok,origin.id);
        original=source.loadV03Save(JSON.stringify(result.state));
        assert.deepEqual(original,result.state);
        assert.deepEqual(progress(source.v03View(original)),progress(out.view));
      }
      totals.steps++;
      totals.cold++;
    }
    if(source) {
      const {breakdown,endingId,endingLabel,outcome,handoverSteps}=source.v03View(original).report;
      assert.deepEqual(pair.s.report,{score:breakdown.total,endingId,endingLabel,outcome,handoverSteps,
        returnAuthorization:{target:subject,kind:'voluntary',consent:true}});
      assert.equal(proof(snapshot(pair.ref)),paths[name+'Hash']);
      console.log(rowId,name,pair.s.revision,pair.s.elapsed,pair.s.report.score);
    }
    return pair;
  }
  function deny({s,ref},id,patch={}) {
    assert(commands.has(id),id);
    const cmd={...commands.get(id),revision:s.revision,...patch},raw=JSON.stringify(s);
    const r=engine.v03Dispatch(s,cmd),old=ref.submit(cmd);
    assert(!r.ok&&r.state===s&&!old.ok&&!old.session,id);
    assert.deepEqual(r.reason,old.reason,id);
    assert.equal(JSON.stringify(s),raw);
    assert.deepEqual(s,snapshot(ref));
    totals.denied++;
  }
  for(const {name} of samples) deny(await walk(paths[name],undefined,name),send);
  const ready=before.get(finish),done=before.get(agree),agreed=before.get(send);
  const away=w.links.find(l=>l.from===at),back=w.links.find(l=>l.from===away.to&&l.to===at);
  const loop=['move:'+away.id,'move:'+back.id];
  for(const id of [...inputs.map(r=>r.actionId),review,finish,agree,send]) {
    const pair=before.get(id),{args}=commands.get(id);
    deny(pair,id,{revision:pair.s.revision-1});
    deny(pair,id,{type:'cancel'});
    deny(pair,id,{args:{...args,targetId:'other'}});
    if(id!==send) deny(await walk([id],pair),id);
  }
  for(const materialIds of [[],[inputs[0].fact],inputs.map(r=>r.fact),[conclusion.fact,conclusion.fact]])
    deny(ready,finish,{args:{...commands.get(finish).args,materialIds}});
  deny(ready,finish,{args:{targetId:hotspot,handoffId:h.id}});
  for(const id of [review,finish,agree]) deny(await walk([loop[0]],before.get(id)),id);
  for(const id of [finish,agree,send]) deny(before.get(review),id);
  deny(done,send);
  if(kind==='subject') for(const id of [identify,open]) deny(before.get(id),finish);
  else {
    assert.equal(before.get(identify).s.verified,null);
    const unknown=await walk(prefix(primary,identify).filter(id=>!identityProof.includes(originals.get(id).grant)));
    assert(unknown.s.localHandoffState.complete&&!unknown.s.verified);
    for(const id of [identify,open,agree,send]) deny(unknown,id);
  }
  const opened=await walk(prefix(alternate,finish));
  deny(opened,agree);
  deny(await walk(prefix(alternate,review)),finish);
  for(const fact of identityProof) {
    const missing=await walk(prefix(primary,identify).filter(id=>originals.get(id).grant!==fact));
    deny(missing,identify);
    deny(missing,open);
  }
  for(const row of inputs) {
    const partial=await walk(prefix(alternate,review).filter(id=>id!==row.actionId));
    for(const id of [review,finish,agree,send]) deny(partial,id);
  }

  // The optional claim enables only a refusal, including after review.
  const claims=refusal.requires.map(f=>[...originals].find(([,a])=>a.grant===f)[0]);
  const early=alternate.slice(0,alternate.indexOf(open)+1);
  for(const path of [early,prefix(alternate,finish)]) {
    const refused=await walk([...claims,...path,raise]);
    assert.equal(refused.s.history.at(-1).event.type,'refused');
    assert.equal(!!refused.s.localHandoffState.review,path!==early);
    assert(!refused.s.consentReceipt&&!refused.s.localHandoffState.complete);
    for(const id of [review,finish,agree,send,raise]) deny(refused,id);
    const revisited=await walk(loop,refused),closed=await walk([close],revisited);
    deny(revisited,close,{type:'cancel'});
    assert.deepEqual([closed.s.phase,closed.s.report],['failed',null]);
    deny(closed,send);
  }
  if(claims.length) deny(opened,raise);
  deny(await walk([...claims,...prefix(alternate,agree)]),raise);

  // Reach both sides of the time boundary by travel and a real focus
  // action before identification, preserving the original costs.
  for(const id of [review,finish,agree]) for(const remaining of [1,2]) {
    let pair=before.get(id);
    const extra=pack.timeLimit-pair.s.elapsed-remaining;
    if(extra%2) {
      const from=pair.s.verified?identify:id;
      pair=await walk([focus,...primary.slice(primary.indexOf(from),primary.indexOf(id))],before.get(from));
    }
    const near=await walk(Array.from({length:Math.floor(extra/2)},()=>loop).flat(),pair);
    assert.equal(near.s.elapsed,pack.timeLimit-remaining);
    const after=await walk([id],near),s=after.s;
    if(remaining===1) {
      assert.deepEqual([s.phase,s.history.at(-1).event.type,s.report,s.consentReceipt],['failed','exhausted',null,null]);
      assert.deepEqual(s.localHandoffState,near.s.localHandoffState);
      assert.deepEqual(s.evidence,near.s.evidence);
      deny(after,send);
    } else {
      assert.equal(s.phase,'explore');
      if(id===agree) assert.equal((await walk([send],after)).s.phase,'complete');
    }
  }

  async function tamper({s,ref},id,edit) {
    const envelope=JSON.parse(ref.raw),bad=envelope.state;
    edit(bad);
    assert.notDeepEqual(bad,s);
    const bytes=JSON.stringify(bad);
    assert.equal(start(c).loadV03Save(bytes),null);
    await assert.rejects(c.consumer().loadSave(JSON.stringify(envelope)),{code:'invalid-save-state'});
    const v=engine.v03View(bad);
    assert(!v.actions.length&&!v.evidence.length&&!v.consentReceipt&&!v.report&&!v.identity.suspectId);
    const r=engine.v03Dispatch(bad,{...commands.get(id),revision:bad.revision});
    assert(!r.ok&&r.state===bad);
    assert.equal(JSON.stringify(bad),bytes);
    totals.tampered++;
  }
  const entry=(s,id)=>s.history.find(e=>e.id===id);
  await tamper(before.get(review),finish,s=>s.evidence.push(conclusion.fact));
  await tamper(opened,agree,s=>Object.assign(s,{localHandoffState:done.s.localHandoffState,evidence:[...s.evidence,complete.fact]}));
  await tamper(done,send,s=>s.consentReceipt=agreed.s.consentReceipt);
  for(const {actionId,fact} of [...inputs,conclusion]) {
    for(const change of [e=>delete e.at,e=>e.target=subject,e=>e.variant='wrong',e=>e.facts=[]])
      await tamper(ready,finish,s=>change(entry(s,actionId).event));
    await tamper(ready,finish,s=>s.evidence=s.evidence.filter(x=>x!==fact));
  }
  for(const edit of [
    r=>r.inputs.reverse(),r=>r.inputs[0].revision=r.revision,r=>r.inputs[1]=r.inputs[0],
    r=>r.inputs[0].source=subject,r=>r.actionId=r.inputs[0].actionId,r=>r.revision--,r=>r.at=pack.start,
  ]) await tamper(ready,finish,s=>{
    edit(s.localHandoffState.review);
    entry(s,review).event.review=s.localHandoffState.review;
  });
  for(const edit of [
    r=>r.reviewRevision--,r=>r.revision--,r=>r.sourceAction='wrong',r=>r.hotspotId=conclusion.source,
    r=>r.at=pack.start,r=>r.sourceFact=conclusion.fact,r=>r.identityRevision=0,r=>r.openedRevision=r.revision,
  ]) await tamper(done,agree,s=>{
    edit(s.localHandoffState.complete);
    entry(s,finish).event.handoff=s.localHandoffState.complete;
  });
  for(const edit of [
    s=>delete entry(s,review).event.review,s=>entry(s,finish).args.materialIds=[],
    s=>entry(s,finish).event.type='researched',s=>entry(s,finish).event.at=pack.start,
    s=>entry(s,open).event.type='focused',s=>entry(s,identify).event.outcome='unverified',
    s=>s.localHandoffState.review=null,s=>s.localHandoffState.complete=null,
    s=>s.consentReceipt.reviewRevision--,s=>s.consentReceipt.handoffRevision--,
    s=>entry(s,agree).event.reviewRevision--,s=>entry(s,agree).event.handoffRevision--,
    s=>s.localHandoffState.complete.ruleId=other.pack.world.localHandoff.id,
  ]) await tamper(agreed,send,edit);
  assert.equal(start(other).loadV03Save(agreed.s),null);
  deny(ready,finish,{actionId:other.pack.world.localHandoff.reviewBasis.completion.actionId});

  const checked=packs.get(pack.id);
  assert.throws(()=>createSystemExploration(pack,{fixedBinding:binding}),TypeError);
  assert.throws(()=>createSystemExploration(checked),TypeError);
  assert.throws(()=>createSystemExploration(checked,{fixedBinding:other.binding}),TypeError);
  const load=createFixedPackLoader({manifest:[binding],readPack:()=>c.bytes,sha256});
  await assert.rejects(load({...binding,path:other.binding.path}),{code:'invalid-binding'});
  const copy=(await load(binding)).pack;
  copy.world.localHandoff.complete.cost++;
  assert.throws(()=>createSystemExploration(copy,{fixedBinding:binding}),TypeError);
  for(const patch of [
    ...['unified-1','unified-6','unified-10','unified-11','unified-13','unified-27','unknown'].map(readerVersion=>({readerVersion})),
    {bundleSha256:other.binding.bundleSha256},{bundleSha256:'0'.repeat(64)},{packSha256:other.binding.packSha256},
    {path:other.binding.path},{configId:other.binding.configId},{packVersion:'other'},{contract:'other'},{supplies:[]},{extra:true},
  ]) {
    await assert.rejects(registerForAdmission(rows.map(r=>r.binding===binding?{...r,binding:{...binding,...patch}}:r),data));
    totals.invalid++;
  }
  await assert.rejects(registerForAdmission(rows,new Map(data).set('/'+binding.path,Buffer.concat([c.bytes,Buffer.from(' ')]))),
    {code:'pack-digest-mismatch'});

  // Only separate in-memory fixtures receive new bindings. Rename the
  // identifiers in references and map keys, preserving the subject kind.
  const ids=new Set([pack.id,subject,h.id,at,completion.sourceAction,hotspot,complete.fact,
    ...[...inputs,conclusion].flatMap(r=>[r.source,r.fact])]);
  const names=new Map([...ids].map((id,i)=>[id,'fixture-'+i]));
  const rename=id=>id.split(':').map(k=>names.get(k)??k).join(':');
  function renamed(value) {
    if(typeof value==='string') return rename(value);
    if(Array.isArray(value)) return value.map(renamed);
    if(!value||typeof value!=='object') return value;
    return Object.fromEntries(Object.entries(value).map(([k,v])=>[
      k==='subject'&&value.reviewBasis?k:rename(k),k==='kind'?v:renamed(v)]));
  }
  const twin=renamed(pack),twinMap=renamed(map);
  const escorted=structuredClone(twin);
  escorted.world.localHandoff.reviewBasis.escort={};
  const escortedBinding=bind(escorted,twinMap),mislabeled={...escortedBinding,readerVersion:'unified-19'};
  assert.equal(escortedBinding.readerVersion,'unified-27');
  const loadTwin=createFixedPackLoader({manifest:[escortedBinding,mislabeled],readPack:()=>Buffer.from(json(escorted)),sha256});
  await assert.rejects(loadTwin(mislabeled),{code:'pack-reader-mismatch'});
  totals.invalid++;

  for(const edit of [
    c=>c.sourceAction='do-unrelated',
    (c,m)=>m.actions[c.actionId].id='do-unrelated',
    (c,m)=>m.localHandoff.reviewBasis.completion=m.localHandoff.reviewBasis.conclusion.action,
    (c,m)=>{delete m.localHandoff.reviewBasis.completion;delete m.actions[c.actionId].path;},
  ]) {
    const [p,m]=structuredClone([twin,twinMap]);
    edit(p.world.localHandoff.reviewBasis.completion,m);
    assert.throws(()=>bind(p,m),{name:'TypeError',message:/review completion/i});
    totals.invalid++;
  }
  async function fixture(p) {
    const fixedBinding=bind(p,twinMap),read=createFixedPackLoader({manifest:[fixedBinding],readPack:()=>Buffer.from(json(p)),sha256});
    return createSystemExploration((await read(fixedBinding)).pack,{fixedBinding});
  }
  const reader=await fixture(twin);
  for(const path of [primary,alternate]) {
    let state=reader.createV03Run(seed);
    for(const id of path) {
      const result=reader.v03Dispatch(state,command(reader.v03View(state),rename(id),buildV03Command));
      assert(result.ok,id);
      state=result.state;
    }
    assert.deepEqual(state.report.outcome,candidate.fieldNegotiation.agreements[offer.id].outcome);
    assert.equal(state.localHandoffState.complete.sourceAction,rename(completion.sourceAction));
    assert.deepEqual(reader.loadV03Save(JSON.stringify(state)),state);
    assert.equal(engine.loadV03Save(state),null);
    totals.renamed++;
  }
  for(const mutate of [
    b=>b.inputs.pop(),b=>b.inputs.reverse(),b=>b.inputs[1]=b.inputs[0],
    b=>b.inputs[0].actionId=b.inputs[1].actionId,b=>b.inputs[0].at=b.inputs[1].at,
    b=>b.conclusion.actionId=b.inputs[1].actionId,b=>b.conclusion.source=b.inputs[0].source,
    b=>b.completion.actionId=b.conclusion.actionId,b=>b.completion.target=b.conclusion.source,
    b=>b.completion.resultFact=b.conclusion.fact,b=>b.completion.at=pack.start,b=>delete b.completion.sourceAction,
    b=>b.inputs[0].unknown=true,(b,r)=>delete r.reviewBasis,(b,r)=>r.kind='unknown',
    (b,r)=>r.complete.cost++,(b,r)=>r.complete.requires=[b.inputs[0].fact],(b,r)=>r.complete.excludes=[],
    (b,r)=>r.ready={},(b,r)=>r.completionAt=pack.start,(b,r)=>r.receiverInput=b.conclusion.fact,
    (b,r)=>r.evidenceInputs=b.inputs,(b,r)=>r.releaseInput=b.conclusion.fact,(b,r)=>r.subject=b.conclusion.source,
    (b,r,w)=>w.facts.find(f=>f.id===b.inputs[0].fact).derivedFrom=b.inputs[1].fact,
    (b,r,w)=>w.facts.find(f=>f.id===b.conclusion.fact).kind='claim',
    (b,r,w)=>w.fieldwork.topics.find(t=>t.records.includes(b.conclusion.fact)).requires.reverse(),
    (b,r,w)=>w.fieldwork.topics.find(t=>t.records.includes(b.inputs[0].fact)).requires.push(b.inputs[1].fact),
    (b,r,w)=>w.fieldwork.topics.find(t=>t.records.includes(b.inputs[0].fact)).requiresIdentity=true,
    (b,r,w)=>w.fieldwork.topics.find(t=>t.records.includes(b.conclusion.fact)).hideWith=[],
    (b,r,w)=>w.entities.find(e=>e.id===b.conclusion.source).at=pack.start,
    (b,r,w)=>w.negotiation.openingOnIdentity=true,(b,r,w)=>w.negotiation.offers[0].requires=[b.conclusion.fact],
    (b,r,w)=>w.refusals[0].excludes=[],(b,r,w)=>w.obligations=[],(b,r,w)=>w.localPassage={},
    (b,r,w,p)=>delete p.story.receipts,(b,r,w,p)=>delete p.story.choices[b.conclusion.actionId],
    (b,r,w,p)=>{
      // Keep two distinct actions and facts but put both on one object.
      const [a,d]=b.inputs,t=w.fieldwork.topics.find(t=>t.records.includes(d.fact));
      const node=p.story.nodes.find(n=>n.when.variant===t.id);
      t.at=d.at=a.at;
      node.when.target=t.target=d.source=w.facts.find(f=>f.id===d.fact).source=a.source;
      const id=['read',t.target,t.id].join(':');
      p.story.choices[id]=p.story.choices[d.actionId];
      delete p.story.choices[d.actionId];
      d.actionId=id;
    },
  ]) {
    const p=structuredClone(twin),rule=p.world.localHandoff;
    mutate(rule.reviewBasis,rule,p.world,p);
    await assert.rejects(fixture(p),TypeError,String(mutate));
    totals.invalid++;
  }
}

// Run the same two draws and field choices as the browser, with a new
// strict registration on every cold read, including transitions and home.
for(const {round:{engine:room},name,checks} of samples) {
  let state=room.createV03Run(),previous;
  async function submit(cmd) {
    const result=room.v03Dispatch(state,cmd);
    assert(result.ok,cmd.actionId);
    const fresh=(await registerForAdmission(rows,data)).engine;
    state=fresh.loadV03Save(JSON.stringify(result.state));
    assert.deepEqual(state,result.state);
    totals.roomCold++;
  }
  const run=actionId=>submit({type:'run',actionId,revision:state.revision,args:{}});
  await run('launch');
  assert.deepEqual(state.plan.stages.map(t=>t.caseRef).sort(),rows.map(r=>r.id).sort());
  for(let i=0;i<2;i++) {
    if(i) await run('advance');
    const f=state.field,path=routes.get(f.caseId);
    checks.initial(f);
    assert.deepEqual([state.index,f.revision,f.evidence,f.history,f.consentReceipt,room.reviewField(state).records],
      [i,0,[],[],null,[]]);
    if(previous) for(const key of ['localHandoffState','consentReceipt','evidence','history']) {
      const bad=structuredClone(state);
      bad.field[key]=previous[key];
      assert.equal(room.loadV03Save(bad),null,key);
    }
    for(const id of path[name]) {
      const prior=state,v=room.v03View(state),model=adaptRuntimeView(v),records=room.reviewField(state).records;
      model.fieldOptionsByTarget=new Map(model.authoredHotspots.map(h=>[h.id,
        fieldOptions(h,model.actions.filter(a=>h.actions.includes(a.id)),records)]));
      const points=hotspots(SAFE_SCENE,model),hit=points.find(h=>h.actions.some(a=>a.id===id&&a.status==='execute'));
      assert(hit,id);
      const center={x:hit.x+hit.w/2,y:hit.y+hit.h/2};
      assert.deepEqual(points.filter(p=>pointInHotspot(p,center)).map(p=>p.id),[hit.id]);
      await submit(command(v,id,buildV03Command));
      checks.step(state.field,state.field.history.at(-1),prior.field);
      assert.deepEqual(state.bag,prior.bag);
    }
    assert.equal(proof(state.field),path[name+'Hash']);
    assert.equal(state.phase,i?'settlement':'between');
    assert.deepEqual(state.reports[i].outcome,state.field.report.outcome);
    previous=state.field;
  }
  const {reports}=state;
  await run('home');
  assert.deepEqual([state.phase,state.field,state.lastSettlement.finished,state.lastSettlement.reports],['room',null,true,reports]);
}
console.log(totals);
