import assert from 'node:assert/strict';
import {references,cold,command} from './audit-readers.mjs';
import {expected,revisit,checkStep,pairedRounds} from './browser-hotspot.mjs';
import {proof} from './browser-departure.mjs';
import {build,bind,registerForAdmission} from './build.mjs';
import {json,sha256} from './producer.mjs';
import {createFixedPackLoader} from '../../dist/fixed-pack.mjs';
import {createSystemExploration} from '../../dist/system-exploration.mjs';
import {buildV03Command} from '../../dist/v03-adapter.mjs';
import {adaptRuntimeView} from '../../dist/v04-route.mjs';
import {fieldOptions} from '../../dist/field-actions.mjs';
import {SAFE_SCENE} from '../../dist/hud-gl.mjs';
import {hotspots,pointInHotspot} from '../../dist/scene-gl.mjs';

const cases=(await references(process.argv.slice(2))).filter(c=>['unified-11','unified-13'].includes(c.binding.readerVersion));
assert.deepEqual(cases.map(c=>c.rowId).sort(),Object.keys(expected).sort());
const rows=cases.map(({binding,rowId,category})=>({id:binding.caseId,binding,localPreview:true,roundOnly:true,
  round:{scriptId:rowId,category,weight:1,inventoryMode:'shared-field'}}));
const data=new Map(cases.map(c=>['/'+c.binding.path,c.bytes]));
const {packs,config}=await build({rows,data:new Map(data)});
assert.deepEqual((await registerForAdmission(rows,data)).config,config);
const totals={steps:0,cold:0,denied:0,tampered:0,invalid:0,renamed:0,roomCold:0};
const snapshot=ref=>JSON.parse(ref.raw).state;
const start=c=>createSystemExploration(packs.get(c.pack.id),{fixedBinding:c.binding});
const find=(view,id)=>view.actions.find(a=>a.id===id);

// Verb tables have different lengths. Compare the complete public view,
// including action order, apart from each verb's internal table index.
const normalized=view=>({...view,actions:view.actions.map(({fieldChoice:{order,...fieldChoice},...a})=>({...a,fieldChoice}))});
function reachable(engine,state,id) {
  const model=adaptRuntimeView(engine.v03View(state)),records=engine.reviewField(state).records;
  model.fieldOptionsByTarget=new Map(model.authoredHotspots.map(h=>[h.id,
    fieldOptions(h,model.actions.filter(a=>h.actions.includes(a.id)),records)]));
  const points=hotspots(SAFE_SCENE,model);
  const hit=points.find(h=>h.actions.some(a=>a.id===id&&a.status==='execute'));
  assert(hit,id);
  const center={x:hit.x+hit.w/2,y:hit.y+hit.h/2};
  assert.deepEqual(points.filter(h=>pointInHotspot(h,center)).map(h=>h.id),[hit.id],id);
}

for(const c of cases) {
  const {rowId,pack,binding,candidate,map,lookup,routes}=c;
  const {world:w}=pack,{localHandoff:h,identityProof,negotiation:n}=w;
  const {hotspot,complete,at,completionAt=at,subject,evidenceInputs}=h;
  const engine=start(c),main=routes.primary;
  const completeId=['completeHandoff',hotspot,h.id].join(':'),finish=map.actions[completeId].id;
  const [agree,send]=main.slice(-2),[refusal]=w.refusals;
  const raise=map.actions[['raise',subject,refusal.id].join(':')].id;
  const src=id=>c.originals.get(lookup(id));
  const sourceId=id=>c.originals.get(id).id;
  const paths={...routes,revisit:revisit(main.map(lookup)).map(sourceId)};
  assert.deepEqual(bind(pack,map),binding);
  assert.equal(binding.readerVersion,expected[rowId].readerVersion);
  assert.equal(routes.alternate.join(' '),expected[rowId].alternate);
  assert.deepEqual([subject,identityProof,identityProof.map(id=>w.facts.find(f=>f.id===id).source)],
    [candidate.identityRule.suspectId,candidate.identityRule.proof,candidate.identityRule.sources]);
  assert.equal(new Set(candidate.identityRule.sources).size,w.identitySources);
  assert.deepEqual(w.inventory,[]);
  for(const {id,source} of candidate.evidence) assert.equal(w.facts.find(f=>f.id===id).source,source);
  for(const t of w.fieldwork.topics) {
    const a=c.originals.get([t.kind,t.target,t.id].join(':'));
    assert.deepEqual([t.at,t.target,t.records,t.requires,t.hideWith],
      [a.at,a.target,[a.grant],a.requires??[],a.visibleWhen?.excludes]);
  }
  assert.deepEqual([completionAt,hotspot,complete.cost,complete.fact,complete.requires,complete.excludes],
    [src(finish).at,src(finish).target,src(finish).cost,src(finish).grant,src(finish).requires,src(finish).visibleWhen.excludes]);
  assert.deepEqual(evidenceInputs.map(r=>c.originals.get(r.actionId).grant),complete.requires);
  assert.equal(new Set(evidenceInputs.map(r=>c.originals.get(r.actionId).target)).size,2);
  assert.deepEqual([refusal.claim,refusal.requires,refusal.excludes,refusal.afterIdentity,refusal.requiresOpened],
    [src(raise).grant,src(raise).requires??[],src(raise).visibleWhen.excludes,src(raise).afterIdentity,src(raise).visibleWhen.completedAction==='open']);
  assert.deepEqual([n.offers[0].requires,n.offers[0].excludes],[src(agree).requires,src(agree).visibleWhen.excludes]);
  assert.deepEqual(pack.story.receipts[agree],candidate.fieldNegotiation.agreements[agree].receipt);

  const commands=new Map(),checkpoints=new Map();
  function views({s,ref}) {
    assert.deepEqual(s,snapshot(ref),rowId);
    const v=engine.v03View(s);
    assert.deepEqual(normalized(v),normalized(ref.view()),rowId);
    assert.deepEqual(s.inventory,{});
    if(!s.verified) {
      assert(!v.identity.suspectId&&!v.identity.verifiedSources.length);
      for(const id of ['open',raise,agree,send]) assert(!find(v,lookup(id)));
    }
    if(s.position!==completionAt) assert(!find(v,completeId));
    if(s.position!==at) for(const id of ['identify','open',raise,agree,send]) assert(!find(v,lookup(id)));
    if(s.evidence.includes(refusal.claim)) {
      assert(!find(v,completeId)&&!find(v,lookup(agree)));
      for(const t of w.fieldwork.topics) if(t.hideWith) assert(!find(v,[t.kind,t.target,t.id].join(':')));
    }
    for(const f of w.facts) if(!s.evidence.includes(f.id)) {
      assert(!v.evidence.some(row=>row.id===f.id));
      assert(!JSON.stringify(v.investigation).includes(f.text));
    }
    if(!s.consentReceipt) assert(!find(v,lookup(send)));
    else if(s.phase==='explore') {
      assert.deepEqual(v.actions.map(a=>a.id),[lookup(send)]);
      assert(v.actions[0].fieldReturn&&v.actions[0].requiresConfirmation);
    }
  }
  async function walk(route,pair,record=false) {
    pair??={s:engine.createV03Run(c.seed),ref:await cold(c,await c.consumer().createRun(binding,c.seed))};
    views(pair);
    for(const name of route) {
      const {s,ref}=pair,close=name==='closeInquiry:case',focus=name==='focus:'+subject;
      const id=close||focus?name:lookup(name),v=engine.v03View(s),a=find(v,id);
      if(record) checkpoints.set(name,pair);
      if(focus) assert.equal(a.cost,1);
      else if(close) assert(a.enabled&&a.requiresConfirmation);
      else {
        assert.equal(src(name).at??src(name).from,s.position,name);
        assert.equal(a.cost,src(name).cost,name);
        if(src(name).category) assert.equal(a.fieldChoice.category,src(name).category);
        if(Object.values(paths).includes(route)) reachable(engine,s,id);
      }
      const make=(view,builder)=>close?builder(view,find(view,id)):command(view,id,builder);
      const cmd=make(v,buildV03Command),historical=make(ref.view(),c.buildV03Command);
      assert.deepEqual(cmd,historical);
      commands.set(name,cmd);
      const next=engine.v03Dispatch(s,cmd,{recordField:true}),old=ref.submit(historical);
      assert(next.ok&&old.ok,name);
      assert.deepEqual(next.scene,old.scene,name);
      assert.equal(next.state.elapsed,s.elapsed+a.cost);
      assert.equal(next.state.revision,s.revision+1);
      assert(!engine.v03Dispatch(next.state,cmd).ok);
      const entry=next.state.history.at(-1);
      checkStep(next.state,entry,s);
      if(!close&&!focus&&src(name).grant&&entry.event.type!=='exhausted') assert.deepEqual(entry.event.facts,[src(name).grant]);
      const reader=start(c),loaded=reader.loadV03Save(JSON.stringify(next.state));
      assert.deepEqual(loaded,next.state);
      assert.deepEqual(reader.v03View(loaded),next.view);
      assert.deepEqual(reader.review(loaded,loaded.revision),old.session.review(loaded.revision));
      assert.deepEqual(reader.reviewField(loaded),engine.reviewField(next.state));
      pair={s:loaded,ref:await cold(c,old.session)};
      views(pair);
      totals.steps++;
      totals.cold++;
    }
    return pair;
  }
  function deny({s,ref},name,patch={}) {
    const original=commands.get(name);
    assert(original,name);
    const cmd={...original,revision:s.revision,...patch},raw=JSON.stringify(s);
    const r=engine.v03Dispatch(s,cmd),old=ref.submit(cmd);
    assert(!r.ok&&!old.ok&&r.state===s&&!old.session,name);
    assert.equal(JSON.stringify(s),raw);
    assert.deepEqual(s,snapshot(ref));
    totals.denied++;
  }
  for(const [name,route] of Object.entries(paths)) {
    const pair=await walk(route,undefined,name==='primary'),{s,ref}=pair;
    assert.equal(proof(snapshot(ref)),expected[rowId][name+'Hash']);
    const revision=id=>route.indexOf(id)+1;
    const inputs=evidenceInputs.map(({actionId,fact})=>{
      const {at,target,id}=c.originals.get(actionId);
      return {actionId,fact,at,target,revision:revision(id)};
    });
    assert.deepEqual(s.localHandoffState,{complete:{ruleId:h.id,hotspotId:hotspot,at:completionAt,
      revision:revision(finish),sourceFact:complete.fact,inputs}});
    assert.deepEqual([s.consentReceipt.handoffRevision,s.consentReceipt.revision,s.phase],
      [revision(finish),revision(agree),'complete']);
    assert.deepEqual(s.report.outcome,candidate.fieldNegotiation.agreements[agree].outcome);
    assert.deepEqual(s.report.returnAuthorization,{target:subject,kind:'voluntary',consent:true});
    deny(pair,send);
    console.log(rowId,name,s.revision,s.elapsed,s.report.score);
  }

  const before=id=>checkpoints.get(id),ready=before(finish),done=before('identify'),opened=before(agree),agreed=before(send);
  const prefix=main.slice(0,main.indexOf(finish)),remote=completionAt!==at;
  const toSubject=remote?['go-1-2']:[],toPoint=remote?['go-2-1']:[];
  const atPoint=['go-1-0','go-0-1'],atSubject=remote?['go-2-1','go-1-2']:atPoint;
  for(const id of [finish,agree,send]) {
    deny(before(main[0]),id);
    deny(before(id),id,{type:'cancel'});
    deny(before(id),id,{revision:before(id).s.revision-1});
    for(const key of Object.keys(commands.get(id).args))
      deny(before(id),id,{args:{...commands.get(id).args,[key]:'other'}});
  }
  deny(ready,finish,{args:{targetId:hotspot,handoffId:h.id,collaboratorId:subject}});
  deny(ready,finish,{args:{targetId:hotspot,handoffId:h.id,materialIds:complete.requires}});
  deny(done,agree);
  deny(done,send);
  deny(before('open'),agree);
  deny(opened,send);
  deny(agreed,agree);
  deny(agreed,send,{args:{targetId:hotspot}});
  const away=await walk(atPoint.slice(0,1),ready);
  deny(away,finish);
  const completed=await walk([atPoint[1],finish],away);
  deny(completed,finish);
  deny(completed,agree);
  const early=await walk([...toSubject,'identify','open'],ready);
  deny(early,agree);
  deny(early,send);
  if(remote) deny(early,finish);
  const back=await walk([...toPoint,finish,...toSubject],early);
  assert(back.s.localHandoffState.complete&&!back.s.consentReceipt);
  await walk([agree,send],back);
  const absent=await walk([atSubject[0]],opened);
  deny(absent,agree);
  deny(absent,send);
  await walk([atSubject[1],agree,send],absent);

  // No identity cards at all are needed to complete the handoff.
  const withoutIdentity=prefix.filter(id=>!identityProof.includes(src(id).grant));
  const unknown=await walk([...withoutIdentity,finish,...toSubject]);
  assert(!unknown.s.verified&&unknown.s.localHandoffState.complete);
  for(const id of ['identify','open',agree,send]) deny(unknown,id);
  for(const fact of identityProof)
    deny(await walk([...prefix.filter(id=>src(id).grant!==fact),...toSubject]),'identify');
  for(const {actionId,fact} of evidenceInputs) {
    const missing=await walk(prefix.filter(id=>src(id).grant!==fact));
    deny(missing,finish);
    deny(await walk([...toSubject,'identify','open'],missing),agree);
    const read=sourceId(actionId),args=commands.get(read).args;
    deny(before(read),read,{args:{...args,targetId:subject}});
    deny(await walk([read],before(read)),read);
    for(const prior of src(read).requires??[])
      deny(await walk(prefix.slice(0,prefix.indexOf(read)).filter(id=>src(id).grant!==prior)),read);
  }

  // Refusal may itself need evidence. Once issued, the claim hides
  // the affected reads on both sides of the trip and the handoff.
  const identityOnly=prefix.filter(id=>!src(id).grant||identityProof.includes(src(id).grant));
  const minimal=await walk([...identityOnly,...toSubject,'identify','open']);
  const refused=await walk([raise],early);
  if(refusal.requires.length) deny(minimal,raise);
  else await walk([raise],minimal);
  deny(opened,raise);
  assert.equal(refused.s.history.at(-1).event.type,'refused');
  assert(!refused.s.consentReceipt&&!refused.s.localHandoffState.complete);
  for(const id of [finish,raise,agree,send]) deny(refused,id);
  const returned=await walk([...toPoint,...atPoint],refused);
  deny(returned,finish);
  const revisited=await walk(toSubject,returned);
  deny(revisited,agree);
  const close='closeInquiry:case',failed=await walk([close],revisited);
  deny(revisited,close,{type:'cancel'});
  assert.deepEqual([failed.s.phase,failed.s.report,failed.s.consentReceipt],['failed',null,null]);
  deny(failed,send);

  // Consume time by real travel. A focus action before identification
  // supplies one extra tick on the two-site maps.
  for(const id of [finish,agree]) for(const remaining of [1,2]) {
    let base=before(id),extra=pack.timeLimit-base.s.elapsed-remaining;
    const loop=id===finish?atPoint:atSubject;
    if(extra%2) {
      if(remote) {
        base=await walk(id===finish?['go-1-0','go-0-2','go-2-1']:['go-2-0','go-0-1','go-1-2'],base);
        extra-=3;
      } else {
        base=await walk(['focus:'+subject,...(id===finish?[]:[finish,'identify','open'])],ready);
        extra--;
      }
    }
    const near=await walk(Array.from({length:extra/2},()=>loop).flat(),base);
    assert.equal(near.s.elapsed,pack.timeLimit-remaining);
    const after=await walk([id],near);
    if(remaining===1) {
      assert.deepEqual([after.s.phase,after.s.elapsed,after.s.history.at(-1).event.type,after.s.report,after.s.consentReceipt],
        ['failed',pack.timeLimit,'exhausted',null,null]);
      assert.deepEqual(after.s.localHandoffState,near.s.localHandoffState);
      assert.deepEqual(after.s.evidence,near.s.evidence);
      deny(after,send);
    } else {
      assert.equal(after.s.phase,'explore');
      if(id===agree) assert.equal((await walk([send],after)).s.phase,'complete');
      else assert(after.s.localHandoffState.complete);
    }
  }

  // Test both cold and live boundaries, including coordinated edits to
  // state and history and forged material provenance on a genuine prefix.
  async function tamper({s,ref},id,change) {
    const bad=JSON.parse(JSON.stringify(s));
    change(bad);
    const bytes=JSON.stringify(bad);
    assert.equal(start(c).loadV03Save(bytes),null);
    await assert.rejects(c.consumer().loadSave(JSON.stringify({...JSON.parse(ref.raw),state:bad})));
    const v=engine.v03View(bad);
    assert(!v.actions.length&&!v.evidence.length&&!v.consentReceipt&&!v.report&&!v.identity.suspectId);
    const out=engine.v03Dispatch(bad,{...commands.get(id),revision:bad.revision});
    assert(!out.ok&&out.state===bad);
    assert.equal(JSON.stringify(bad),bytes);
    totals.tampered++;
  }
  await tamper(early,agree,s=>s.evidence.push(complete.fact));
  await tamper(early,agree,s=>Object.assign(s,{localHandoffState:done.s.localHandoffState,evidence:[...s.evidence,complete.fact]}));
  await tamper(opened,send,s=>s.consentReceipt=agreed.s.consentReceipt);
  await tamper(refused,agree,s=>s.evidence=s.evidence.filter(id=>id!==refusal.claim));
  for(const {actionId,fact} of evidenceInputs) {
    for(const change of [e=>delete e.at,e=>e.target=subject,e=>e.variant='wrong',e=>e.facts=[]])
      await tamper(ready,finish,s=>change(s.history.find(e=>e.id===actionId).event));
    await tamper(ready,finish,s=>s.evidence=s.evidence.filter(id=>id!==fact));
  }
  for(const change of [
    r=>r.inputs.reverse(),r=>r.inputs[1].target=r.inputs[0].target,r=>r.inputs[1].actionId=r.inputs[0].actionId,
    r=>r.inputs[0].fact=r.inputs[1].fact,r=>r.inputs[0].revision=r.revision,r=>r.inputs[0].at=pack.start,
    r=>r.hotspotId=subject,r=>r.at=pack.start,r=>r.revision--,r=>r.sourceFact=identityProof[0],
  ]) await tamper(opened,agree,s=>{
    change(s.localHandoffState.complete);
    s.history.find(e=>e.id===completeId).event.handoff=s.localHandoffState.complete;
  });
  for(const change of [
    s=>s.localHandoffState.ready={},s=>s.history.find(e=>e.id===completeId).event.at=pack.start,
    s=>s.history.at(-1).event.handoffRevision--,s=>s.consentReceipt.handoffRevision--,
    s=>s.consentReceipt.revision--,s=>s.consentReceipt.recipientId=hotspot,
    s=>s.history.at(-1).event.offer='wrong',s=>s.actorPositions[subject]=pack.start,
  ]) await tamper(agreed,send,change);
  const other=cases.find(x=>x!==c&&x.binding.readerVersion===binding.readerVersion)??cases.find(x=>x!==c);
  const foreign=other.pack.world.localHandoff;
  assert.equal(start(other).loadV03Save(JSON.stringify(agreed.s)),null);
  await tamper(agreed,send,s=>s.localHandoffState.complete.ruleId=foreign.id);
  deny(ready,finish,{actionId:['completeHandoff',foreign.hotspot,foreign.id].join(':'),
    args:{targetId:foreign.hotspot,handoffId:foreign.id}});

  const checked=packs.get(pack.id);
  assert.throws(()=>createSystemExploration(pack,{fixedBinding:binding}),TypeError);
  assert.throws(()=>createSystemExploration(checked),TypeError);
  assert.throws(()=>createSystemExploration(checked,{fixedBinding:other.binding}),TypeError);
  const load=createFixedPackLoader({manifest:[binding],readPack:()=>c.bytes,sha256});
  await assert.rejects(load({...binding,path:other.binding.path}),{code:'invalid-binding'});
  const copy=(await load(binding)).pack;
  copy.world.localHandoff.complete.cost++;
  assert.throws(()=>createSystemExploration(copy,{fixedBinding:binding}),TypeError);
  for(const patch of [{readerVersion:'unified-1'},{readerVersion:'unified-6'},{readerVersion:'unified-10'},
    {readerVersion:remote?'unified-11':'unified-13'},{readerVersion:'unknown'}, {contract:'unknown'},
    {bundleSha256:other.binding.bundleSha256},{bundleSha256:'0'.repeat(64)},{packSha256:other.binding.packSha256},
    {path:other.binding.path},{configId:other.binding.configId},{packVersion:'changed'},{supplies:[]},{extra:true}]) {
    const bad=rows.map(r=>r.binding===binding?{...r,binding:{...binding,...patch}}:r);
    await assert.rejects(registerForAdmission(bad,data));
    totals.invalid++;
  }
  const altered=Buffer.concat([c.bytes,Buffer.from(' ')]);
  await assert.rejects(registerForAdmission(rows,new Map(data).set('/'+binding.path,altered)),{code:'pack-digest-mismatch'});

  // Only the separate in-memory fixtures get new bindings. Rename entity,
  // site, rule, card and action references, keeping the schema keys intact.
  const rename=value=>value.replaceAll(pack.id,'fixture').replaceAll(h.id,'relay')
    .replaceAll(hotspot,'relay-point').replaceAll(subject,'traveller').replaceAll(complete.fact,'delivered')
    .replaceAll('site1','courtyard').replaceAll('site2','station').replaceAll('id-a','first-id');
  const synthetic=JSON.parse(rename(JSON.stringify(pack)));
  const syntheticMap=JSON.parse(rename(JSON.stringify(map)));
  const rule=synthetic.world.localHandoff;
  rule.subject=rule.traveller;
  delete rule.traveller;
  async function fixture(definition) {
    const fixedBinding=bind(definition,syntheticMap),bytes=Buffer.from(json(definition));
    const read=createFixedPackLoader({manifest:[fixedBinding],readPack:()=>bytes,sha256});
    const {pack:checked}=await read(fixedBinding);
    return createSystemExploration(checked,{fixedBinding});
  }
  const twin=await fixture(synthetic);
  for(const route of Object.values(routes)) {
    let state=twin.createV03Run(c.seed);
    for(const name of route) {
      const cmd=command(twin.v03View(state),rename(lookup(name)),buildV03Command);
      const next=twin.v03Dispatch(state,cmd);
      assert(next.ok);
      state=next.state;
    }
    assert.deepEqual(state.report.outcome,candidate.fieldNegotiation.agreements[agree].outcome);
    assert.deepEqual(twin.loadV03Save(JSON.stringify(state)),state);
    assert.equal(engine.loadV03Save(JSON.stringify(state)),null);
    totals.renamed++;
  }
  for(const mutate of [
    (w,r)=>r.subject=r.hotspot,(w,r)=>r.kind='unknown',(w,r)=>r.hotspot=r.subject,(w,r)=>r.completionAt=r.at,
    (w,r)=>r.at=pack.start,(w,r)=>r.completionAt=pack.start,(w,r)=>r.collaborator='extra',
    (w,r)=>r.ready={},(w,r)=>r.dispatchAt=pack.start,(w,r)=>r.releaseInput=r.complete.requires[0],
    (w,r)=>r.receiverInput=r.complete.requires[0],(w,r)=>r.reviewBasis={},(w,r)=>r.complete.cost++,
    (w,r)=>r.complete.requires.pop(),(w,r)=>r.complete.excludes=[],(w,r)=>r.complete.unknown=true,
    (w,r)=>delete r.evidenceInputs,(w,r)=>r.evidenceInputs.reverse(),(w,r)=>r.evidenceInputs.pop(),
    (w,r)=>r.evidenceInputs[0].actionId=r.evidenceInputs[1].actionId,(w,r)=>r.evidenceInputs[0].at=pack.start,
    (w,r)=>w.entities.find(e=>e.id===r.hotspot).at=pack.start,
    (w,r)=>w.facts.find(f=>f.id===r.complete.fact).source=r.subject,
    (w,r)=>w.fieldwork.topics[0].records=[r.complete.fact],
    (w,r)=>{
      const [a,b]=r.evidenceInputs,t=w.fieldwork.topics.find(t=>t.records.includes(b.fact));
      t.target=r.hotspot;
      t.at=r.completionAt??r.at;
      b.actionId=['read',r.hotspot,t.id].join(':');
      w.facts.find(f=>f.id===b.fact).source=w.facts.find(f=>f.id===a.fact).source;
    },
    w=>w.fieldwork.topics.find(t=>t.hideWith).hideWith=[],w=>w.fieldwork.topics.find(t=>t.hideWith).requiresIdentity=true,
    w=>w.fieldwork.topics.pop(),w=>w.negotiation.identity.at=pack.start,w=>w.negotiation.offers[0].requires=[],
    w=>w.negotiation.offers[0].localHandoff='other',w=>w.negotiation.offers[0].requiredActions=[],
    w=>w.identityProof.pop(),w=>w.refusals[0].excludes=[],w=>w.obligations=[],w=>w.localPassage={},
    (w,r,p)=>delete p.story.receipts,(w,r,p)=>delete p.story.choices[rename(completeId)],
    ...(remote?[(w,r)=>delete r.completionAt,w=>w.fieldwork.topics.find(t=>t.requires.length).requires.pop()]:[]),
  ]) {
    const bad=structuredClone(synthetic);
    mutate(bad.world,bad.world.localHandoff,bad);
    await assert.rejects(fixture(bad),TypeError,String(mutate));
    totals.invalid++;
  }
}

// Recreate the paired browser rounds from S, without an audit file or a
// chosen draw. Reload every command through a fresh strict registration.
const routes=new Map(cases.map(c=>{
  const primary=c.routes.primary.map(c.lookup);
  return [c.pack.id,{...expected[c.rowId],primary,alternate:c.routes.alternate.map(c.lookup),revisit:revisit(primary)}];
}));
for(const {round,name,checks} of await pairedRounds({rows,data,routes})) {
  const {engine:room,rows:pair}=round;
  let state=room.createV03Run(),previous;
  async function submit(cmd) {
    const result=room.v03Dispatch(state,cmd);
    assert(result.ok,cmd.actionId);
    const fresh=(await registerForAdmission(pair,data)).engine;
    state=fresh.loadV03Save(JSON.stringify(result.state));
    assert.deepEqual(state,result.state);
    totals.roomCold++;
  }
  const run=actionId=>submit({type:'run',actionId,revision:state.revision,args:{}});
  await run('launch');
  assert.deepEqual(state.plan.stages.map(t=>t.caseRef).sort(),pair.map(r=>r.id).sort());
  for(let index=0;index<2;index++) {
    if(index) await run('advance');
    const f=state.field,path=routes.get(f.caseId);
    assert.deepEqual([state.phase,state.index,f.revision,f.history,f.evidence,room.reviewField(state).records],
      ['field',index,0,[],[],[]]);
    assert(!f.verified&&!f.consentReceipt);
    checks.initial(f);
    if(previous) {
      const raw=JSON.stringify(state);
      for(const key of ['localHandoffState','consentReceipt','history','evidence']) {
        const bad=structuredClone(state);
        bad.field[key]=previous[key];
        assert.equal(room.loadV03Save(JSON.stringify(bad)),null,key);
      }
      for(const id of [previous.history.find(e=>e.event.handoff).id,previous.history.at(-1).id]) {
        const entry=previous.history.find(e=>e.id===id);
        const denied=room.v03Dispatch(state,{type:'interact',actionId:id,args:entry.args,revision:state.revision});
        assert(!denied.ok&&denied.state===state);
        assert.equal(JSON.stringify(state),raw);
      }
    }
    for(const id of path[name]) {
      const prior=state;
      await submit(command(room.v03View(state),id,buildV03Command));
      const next=state.field;
      checks.step(next,next.history.at(-1),prior.field);
      assert.deepEqual(state.bag,prior.bag);
      if(previous&&next.consentReceipt) {
        const forged=structuredClone(state);
        forged.field.localHandoffState=previous.localHandoffState;
        assert.equal(room.loadV03Save(forged),null);
      }
    }
    assert.equal(proof(state.field),path[name+'Hash']);
    assert.equal(state.phase,index?'settlement':'between');
    assert.deepEqual(state.reports[index].outcome,state.field.report.outcome);
    previous=state.field;
  }
  const reports=state.reports;
  await run('home');
  assert.deepEqual([state.phase,state.field,state.lastSettlement.finished,state.lastSettlement.reports],['room',null,true,reports]);
}
console.log(totals);
