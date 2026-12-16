import assert from 'node:assert/strict';
import {references,cold,command} from './audit-readers.mjs';
import {expected,proof} from './browser-departure.mjs';
import {build,bind,registerForAdmission} from './build.mjs';
import {json,sha256} from './producer.mjs';
import {createFixedPackLoader} from '../../dist/fixed-pack.mjs';
import {createSystemExploration} from '../../dist/system-exploration.mjs';
import {buildV03Command} from '../../dist/v03-adapter.mjs';
import {adaptRuntimeView} from '../../dist/v04-route.mjs';
import {fieldOptions} from '../../dist/field-actions.mjs';
import {SAFE_SCENE} from '../../dist/hud-gl.mjs';
import {hotspots,pointInHotspot} from '../../dist/scene-gl.mjs';

const cases=(await references(process.argv.slice(2))).filter(c=>c.binding.readerVersion==='unified-10');
assert.deepEqual(cases.map(c=>c.rowId).sort(),Object.keys(expected).sort());
const rows=cases.map(({binding,rowId,category})=>({id:binding.caseId,binding,localPreview:true,roundOnly:true,
  round:{scriptId:rowId,category,weight:1,inventoryMode:'shared-field'}}));
const data=new Map(cases.map(c=>['/'+c.binding.path,c.bytes]));
const {packs,config,engine:room}=await build({rows,data:new Map(data)});
assert.deepEqual((await registerForAdmission(rows,data)).config,config);
const totals={steps:0,cold:0,denied:0,tampered:0,invalid:0,renamed:0,roomCold:0};
const snapshot=ref=>JSON.parse(ref.raw).state;
const start=c=>createSystemExploration(packs.get(c.pack.id),{fixedBinding:c.binding});
const find=(view,id)=>view.actions.find(a=>a.id===id);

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
  const {world:w}=pack,{localPassage:p,identityProof,negotiation:n}=w;
  const {completionTarget:target,departure,at,resultFact}=p;
  const {suspectId:subject,sources}=candidate.identityRule;
  const engine=start(c),main=routes.primary;
  const [prepare,clear,agree,send]=main.slice(-4),raise='do-refusal0';
  const src=id=>c.originals.get(lookup(id));
  assert.deepEqual(bind(pack,map),binding);
  assert.deepEqual(identityProof,candidate.identityRule.proof);
  assert.deepEqual(identityProof.map(id=>w.facts.find(f=>f.id===id).source),sources);
  assert.equal(new Set(sources).size,w.identitySources);
  assert.deepEqual([src(clear).target,src(clear).at,src(clear).requires,src(clear).grant],
    [target,at,[src(prepare).grant],resultFact]);
  // The old passage emits a person-sourced clearance. A plain read at the
  // object would lose the party, blockers and consent's revision reference.
  assert.notEqual(target,subject);
  assert.deepEqual([src(prepare).target,src(prepare).afterIdentity,src(prepare).visibleWhen.completedAction],
    [subject,true,'open']);
  assert.deepEqual(src(clear).visibleWhen.excludes,p.excludes);
  for(const {id,source} of candidate.evidence) assert.equal(w.facts.find(f=>f.id===id).source,source);
  for(const t of w.fieldwork.topics) {
    const original=c.originals.get([t.kind,t.target,t.id].join(':'));
    assert.deepEqual([t.at,t.target,t.records,t.requires,t.hideWith],
      [original.at,original.target,[original.grant],original.requires??[],original.visibleWhen?.excludes]);
  }
  assert.deepEqual(src(prepare).requires,departure?p.fieldChecks.map(r=>r.fact):n.materialChecks[0].materials);
  assert.deepEqual(src(raise).visibleWhen.excludes,w.refusals[0].excludes);
  assert.deepEqual(src(agree).requires,n.offers[0].requires);
  assert.equal(routes.alternate.join(' '),expected[rowId].alternate);
  const commands=new Map(),checkpoints=new Map();
  function views({s,ref}) {
    assert.deepEqual(s,snapshot(ref),rowId);
    const a=engine.v03View(s),b=ref.view();
    for(const key of ['identity','description','evidence','investigation','consentReceipt','localPassage','report'])
      assert.deepEqual(a[key],b[key],key);
    const choices=v=>v.actions.map(x=>[x.id,x.enabled,x.cost,x.fieldChoice.category,x.disabledReason?.code]);
    assert.deepEqual(choices(a),choices(b));
    if(!s.verified) {
      assert(!a.identity.suspectId&&!a.identity.verifiedSources.length);
      assert(!find(a,lookup('open'))&&!find(a,lookup(prepare)));
    }
    if(s.position!==at) assert(!a.localPassage&&!find(a,lookup(clear)));
    if(!s.evidence.includes(resultFact)) assert(!a.region.nodes.some(node=>node.descriptionVariants));
    if(s.evidence.includes(w.refusals[0].claim)) for(const t of w.fieldwork.topics)
      if(t.hideWith) assert(!find(a,[t.kind,t.target,t.id].join(':')));
    for(const f of w.facts) if(!s.evidence.includes(f.id)) {
      assert(!a.evidence.some(row=>row.id===f.id));
      assert(!JSON.stringify(a.investigation).includes(f.text));
    }
    const compare=find(a,lookup(prepare));
    if(!departure&&compare&&!compare.enabled&&!s.evidence.includes(p.compared)) {
      assert(!compare.args.materialIds);
      assert.notEqual(compare.label,pack.story.choices[compare.id].label);
    }
    if(!s.consentReceipt) assert(!find(a,lookup(send)));
    else if(s.phase==='explore') assert.deepEqual(a.actions.map(x=>x.id),[lookup(send)]);
  }
  async function walk(route,pair,record=false) {
    pair??={s:engine.createV03Run(c.seed),ref:await c.consumer().createRun(binding,c.seed)};
    views(pair);
    for(const name of route) {
      const {s,ref}=pair,id=lookup(name),view=engine.v03View(s),a=find(view,id);
      if(record) checkpoints.set(name,pair);
      assert.equal(src(name).at??src(name).from,s.position,name);
      assert.equal(a.cost,src(name).cost,name);
      if(record||route===routes.alternate) reachable(engine,s,id);
      const cmd=command(view,id,buildV03Command),historical=command(ref.view(),id,c.buildV03Command);
      assert.deepEqual(cmd,historical);
      commands.set(name,cmd);
      const next=engine.v03Dispatch(s,cmd,{recordField:true}),old=ref.submit(historical);
      assert(next.ok&&old.ok,name);
      assert.deepEqual(next.scene,old.scene,name);
      assert(!engine.v03Dispatch(next.state,cmd).ok);
      const entry=next.state.history.at(-1);
      if(src(name).grant&&entry.event.type!=='exhausted') assert.deepEqual(entry.event.facts,[src(name).grant]);
      const reader=start(c),loaded=reader.loadV03Save(JSON.stringify(next.state));
      assert.deepEqual(loaded,next.state);
      assert.deepEqual(reader.v03View(loaded),next.view);
      assert.deepEqual(reader.reviewField(loaded),engine.reviewField(next.state));
      pair={s:loaded,ref:await cold(c,old.session)};
      views(pair);
      totals.steps++;
      totals.cold++;
    }
    return pair;
  }
  function deny({s,ref},name,args) {
    const original=commands.get(name);
    assert(original,name);
    const cmd={...original,revision:s.revision,args:args??original.args},raw=JSON.stringify(s);
    const r=engine.v03Dispatch(s,cmd),old=ref.submit(cmd);
    assert(!r.ok&&!old.ok&&r.state===s&&!old.session,name);
    assert.equal(JSON.stringify(s),raw);
    totals.denied++;
  }
  for(const [name,route] of Object.entries(routes)) {
    const {s,ref}=await walk(route,undefined,name==='primary');
    assert.equal(proof(snapshot(ref)),expected[rowId][name+'Hash']);
    assert.equal(s.phase,'complete');
    const {clearance,departure:record}=s.localPassageState;
    assert.deepEqual([clearance.target,clearance.party,clearance.at,clearance.blockers],
      [target,['investigator',subject],at,p.blockers]);
    const revision=id=>route.indexOf(id)+1;
    assert.deepEqual([clearance.revision,clearance.departureRevision??clearance.comparedRevision,
      s.consentReceipt.passageRevision,s.consentReceipt.revision],[revision(clear),revision(prepare),revision(clear),revision(agree)]);
    if(departure) {
      assert.equal(record.revision,revision(prepare));
      assert.deepEqual(record.fieldCheckRevisions,p.fieldChecks.map(x=>revision(map.actions[x.actionId].id)));
      assert.deepEqual(clearance.fieldCheckRevisions,record.fieldCheckRevisions);
    }
    assert.deepEqual(s.report.outcome,candidate.fieldNegotiation.agreements[agree].outcome);
    assert.deepEqual(s.report.returnAuthorization,{target:subject,kind:'voluntary',consent:true});
    deny({s,ref},send);
    console.log(rowId,name,s.revision,s.elapsed,s.report.score);
  }
  const before=id=>checkpoints.get(id),opened=before(prepare),prepared=before(clear),cleared=before(agree),agreed=before(send);
  const prefix=main.slice(0,-4),loop=['go-2-1','go-1-2'];
  for(const id of [prepare,clear,agree,send]) deny(before(main[0]),id);
  deny(before('open'),prepare);
  deny(opened,clear);
  deny(prepared,prepare);
  deny(prepared,agree);
  deny(cleared,clear);
  deny(cleared,send);
  deny(agreed,send,{targetId:target});
  deny(prepared,clear,{targetId:subject,passageId:p.id});
  deny(prepared,clear,{targetId:target,passageId:'other'});
  deny(opened,prepare,departure?{targetId:target,passageId:p.id}:{targetId:subject,materialIds:[...src(prepare).requires].reverse()});
  for(const [checkpoint,id] of [[prepared,clear],[cleared,agree]]) {
    const away=await walk(loop.slice(0,1),checkpoint);
    deny(away,id);
    const back=await walk(loop.slice(1),away);
    assert.deepEqual(back.s.localPassageState,checkpoint.s.localPassageState);
    await walk([id],back);
  }
  for(const id of [...identityProof,...src(prepare).requires]) {
    const missing=prefix.filter(step=>src(step).grant!==id);
    if(identityProof.includes(id)) deny(await walk(missing.slice(0,missing.indexOf('identify'))),'identify');
    else deny(await walk(missing),prepare);
  }
  if(!departure) deny(await walk(['do-id-b','go-0-1','do-id-a']),'do-sign');
  const withArchive=[main[0],'do-archive',...prefix.slice(1)];
  if(departure) await walk([...withArchive,...main.slice(-4)]);
  const early=departure?withArchive.filter(id=>id!=='do-guard'):prefix.filter(id=>!['do-sign','do-watch','do-patrol'].includes(id));
  for(const branch of [early,departure?withArchive:[...prefix,prepare]]) {
    const refused=await walk([...branch,raise]);
    assert.equal(refused.s.history.at(-1).event.type,'refused');
    assert(!refused.s.report&&!refused.s.consentReceipt);
    for(const id of [prepare,clear,agree,send,raise]) deny(refused,id);
    const revisited=await walk(['go-2-0','go-0-1','go-1-2'],refused);
    deny(revisited,clear);
    const view=engine.v03View(revisited.s),close=view.actions.find(a=>a.id==='closeInquiry:case');
    assert(close.enabled&&close.requiresConfirmation);
    const cmd=buildV03Command(view,close),closed=engine.v03Dispatch(revisited.s,cmd);
    assert(closed.ok&&closed.state.phase==='failed'&&!closed.state.report);
    assert.deepEqual(closed.state,snapshot(revisited.ref.submit(cmd).session));
  }
  deny(cleared,raise);
  if(departure) {deny(opened,raise);deny(prepared,raise)}
  // Reach the boundary only through ordinary travel. Never edit elapsed time.
  for(const id of [prepare,clear,agree]) for(const remaining of [1,2]) {
    const checkpoint=before(id),extra=pack.timeLimit-remaining-checkpoint.s.elapsed;
    const pad=[...(extra%2?['go-2-0','go-0-1','go-1-2']:[]),
      ...Array.from({length:(extra-(extra%2?3:0))/2},()=>loop).flat()];
    const near=await walk(pad,checkpoint),after=await walk([id],near);
    if(remaining===1) {
      assert.deepEqual([after.s.phase,after.s.elapsed,after.s.history.at(-1).event.type,after.s.report,after.s.consentReceipt],
        ['failed',pack.timeLimit,'exhausted',null,null]);
      assert.deepEqual(after.s.localPassageState,near.s.localPassageState);
      assert.deepEqual(after.s.evidence,near.s.evidence);
      deny(after,send);
    } else {
      assert.equal(after.s.phase,'explore');
      if(id===agree) assert.equal((await walk([send],after)).s.phase,'complete');
    }
  }

  function tamper(pair,id,change) {
    const bad=structuredClone(pair.s);
    change(bad);
    assert.equal(start(c).loadV03Save(JSON.stringify(bad)),null);
    const view=engine.v03View(bad);
    assert(!view.actions.length&&!view.evidence.length&&!view.consentReceipt&&!view.report);
    const out=engine.v03Dispatch(bad,{...commands.get(id),revision:bad.revision});
    assert(!out.ok&&out.state===bad);
    totals.tampered++;
  }
  tamper(opened,clear,s=>s.evidence.push(src(prepare).grant));
  tamper(prepared,agree,s=>s.evidence.push(resultFact));
  tamper(prepared,clear,s=>s.history.at(-1).event.type='researched');
  tamper(prepared,clear,s=>s.history.find(h=>h.event.facts?.includes(src(prepare).requires[0])).event.target=target);
  tamper(prepared,clear,s=>departure?s.localPassageState.departure.fieldCheckRevisions[0]--:s.history.at(-1).args.materialIds.reverse());
  for(const change of [
    s=>s.localPassageState.clearance.target=subject,s=>s.localPassageState.clearance.party.reverse(),
    s=>s.localPassageState.clearance[departure?'departureRevision':'comparedRevision']--,
    s=>s.localPassageState.blockers={},s=>s.history.at(-1).event.passageRevision--,
    s=>s.consentReceipt.passageRevision--,s=>s.actorPositions[subject]=pack.start,
  ]) tamper(agreed,send,change);
  const other=cases.find(x=>x!==c);
  assert.equal(start(other).loadV03Save(JSON.stringify(agreed.s)),null);
  tamper(agreed,send,s=>s.localPassageState.clearance.passageId=other.pack.world.localPassage.id);
  const foreign=other.lookup(other.routes.primary.at(-3)),foreignRule=other.pack.world.localPassage;
  const borrowed={type:'interact',actionId:foreign,revision:prepared.s.revision,
    args:{targetId:foreignRule.completionTarget,passageId:foreignRule.id}};
  assert(!engine.v03Dispatch(prepared.s,borrowed).ok);
  assert(!prepared.ref.submit(borrowed).ok);
  assert.throws(()=>createSystemExploration(pack,{fixedBinding:binding}),TypeError);
  assert.throws(()=>createSystemExploration(packs.get(pack.id),{fixedBinding:other.binding}),TypeError);
  for(const patch of [{readerVersion:'unified-1'},{readerVersion:'unified-6'},{readerVersion:'unknown'},
    {bundleSha256:other.binding.bundleSha256},{packSha256:other.binding.packSha256},{path:other.binding.path},
    {configId:other.binding.configId},{supplies:[]},{extra:true}]) {
    const bad=rows.map(r=>r.binding===binding?{...r,binding:{...binding,...patch}}:r);
    await assert.rejects(registerForAdmission(bad,data));
    totals.invalid++;
  }
  const altered=Buffer.concat([c.bytes,Buffer.from(' ')]),badData=new Map(data).set('/'+binding.path,altered);
  await assert.rejects(registerForAdmission(rows,badData),{code:'pack-digest-mismatch'});
  await assert.rejects(registerForAdmission(rows.map(r=>r.binding===binding?
    {...r,binding:{...binding,packSha256:sha256(altered)}}:r),badData),{code:'invalid-binding'});
  // Separate synthetic namespace, never replace a production binding or file.
  const rename=value=>value.replaceAll(pack.id,'fixture').replaceAll(p.id,'pathway')
    .replaceAll(target,'exit-object').replaceAll(subject,'traveller').replaceAll(at,'courtyard');
  const synthetic=JSON.parse(rename(JSON.stringify(pack)));
  const syntheticMap=JSON.parse(rename(JSON.stringify(map)));
  async function fixture(definition) {
    const fixedBinding=bind(definition,syntheticMap),bytes=Buffer.from(json(definition));
    const load=createFixedPackLoader({manifest:[fixedBinding],readPack:()=>bytes,sha256});
    const {pack:checked}=await load(fixedBinding);
    return createSystemExploration(checked,{fixedBinding});
  }
  const twin=await fixture(synthetic);
  for(const route of Object.values(routes)) {
    let state=twin.createV03Run(c.seed);
    for(const name of route) {
      const view=twin.v03View(state);
      const next=twin.v03Dispatch(state,command(view,rename(lookup(name)),buildV03Command));
      assert(next.ok);
      state=next.state;
    }
    assert.deepEqual(state.report.outcome,candidate.fieldNegotiation.agreements[agree].outcome);
    assert.deepEqual(twin.loadV03Save(JSON.stringify(state)),state);
    assert.equal(engine.loadV03Save(JSON.stringify(state)),null);
    totals.renamed++;
  }
  for(const mutate of [
    (w,r)=>r.completionTarget='traveller',(w,r)=>r.party.reverse(),(w,r)=>r.blockers=[],
    (w,r)=>r.at=pack.start,(w,r)=>r.cooperation={},(w,r)=>r.unknown=true,
    (w,r)=>w.entities.find(e=>e.id===r.completionTarget).at=pack.start,
    (w,r)=>w.facts.find(f=>f.id===r.resultFact).source='traveller',
    (w,r)=>w.fieldwork.topics[0].records=[r.resultFact],w=>w.negotiation.offers[0].requires=[],
    w=>w.negotiation.offers[0].passage='other',w=>w.negotiation.offers[0].requiredActions=[],
    w=>w.identityProof.pop(),w=>w.refusals[0].excludes=[],w=>w.localHandoff={},
    w=>w.fieldwork.topics.find(t=>t.hideWith).hideWith=[],w=>w.negotiation.identity.at=pack.start,
    w=>w.fieldwork.topics[0].requires=[w.fieldwork.topics[0].records[0]],
    (w,r,copy)=>delete copy.story.receipts,(w,r,copy)=>delete copy.story.choices['clearPassage:'+r.completionTarget+':'+r.id],
    ...(departure?[
      (w,r)=>delete r.departure,(w,r)=>r.departure.resultFact=r.resultFact,(w,r)=>r.fieldChecks=[],
      (w,r)=>r.fieldChecks[0].target=r.completionTarget,(w,r)=>r.fieldChecks[0].actionId='read:wrong:proof',
      (w,r)=>r.departure.excludes=[],(w,r)=>r.compared=r.resultFact,
      w=>w.refusals[0].requires=[],
    ]:[
      (w,r)=>r.departure={},(w,r)=>delete r.compared,(w,r)=>r.fieldChecks=[],
      w=>w.negotiation.materialChecks[0].materials.pop(),w=>w.negotiation.materialChecks[0].requiresOpened=false,
      w=>w.negotiation.materialChecks[0].target='exit-object',
      w=>w.fieldwork.topics.find(t=>t.requires.length).requires=[],
    ]),
  ]) {
    const bad=structuredClone(synthetic);
    mutate(bad.world,bad.world.localPassage,bad);
    await assert.rejects(fixture(bad),TypeError,String(mutate));
    totals.invalid++;
  }
}
// Use natural draws. A failed cross-case replay is never used as a start state.
for(const name of ['primary','alternate']) {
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
  assert.deepEqual(state.plan.stages.map(t=>t.caseRef).sort(),[...packs.keys()].sort());
  for(let index=0;index<2;index++) {
    if(index) await run('advance');
    const {field:f}=state,c=cases.find(c=>c.pack.id===f.caseId);
    assert.deepEqual([state.phase,state.index,f.revision,f.history,f.evidence,room.reviewField(state).records],
      ['field',index,0,[],[],[]]);
    assert(!f.verified&&!f.consentReceipt&&!f.localPassageState.departure&&!f.localPassageState.clearance);
    for(const source of c.routes[name]) {
      if(previous&&state.field.consentReceipt) {
        for(const key of ['localPassageState','consentReceipt','history']) {
          const bad=structuredClone(state);
          bad.field[key]=previous[key];
          assert.equal(room.loadV03Save(JSON.stringify(bad)),null,key);
        }
      }
      await submit(command(room.v03View(state),c.lookup(source),buildV03Command));
    }
    assert.equal(proof(state.field),expected[c.rowId][name+'Hash']);
    assert.equal(state.phase,index?'settlement':'between');
    previous=state.field;
  }
  const reports=state.reports;
  await run('home');
  assert.deepEqual([state.phase,state.field,state.lastSettlement.reports],['room',null,reports]);
}
console.log(totals);
