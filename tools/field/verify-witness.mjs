import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {references,cold,command} from './audit-readers.mjs';
import {expected,rounds,checkStep} from './browser-witness.mjs';
import {proof} from './browser-departure.mjs';
import {bind,registerForAdmission} from './build.mjs';
import {sha256} from './producer.mjs';
import {createSystemExploration} from '../../dist/system-exploration.mjs';
import {buildV03Command} from '../../dist/v03-adapter.mjs';
import {adaptRuntimeView} from '../../dist/v04-route.mjs';
import {fieldOptions} from '../../dist/field-actions.mjs';

const args=process.argv.slice(2);
const refs=await references(args);
// Use the same pinned S runtime for the original action table and the fixed consumer.
const {createV03Engine}=await import(pathToFileURL(join(args[1],'dist/v03-engine.mjs')));
const cases=refs.filter(c=>['unified-16','unified-17'].includes(c.binding.readerVersion));
assert.deepEqual(cases.map(c=>c.rowId),Object.keys(expected));
const ledger=JSON.parse(readFileSync(join(args[1],'docs/story-migration/ledger.json')));
const outline=readFileSync(join(args[1],ledger.outline.file),'utf8').split(/\r?\n/);
const lines={
  'lost.r11':['BG11:BM11',158,'3b609b95e99c7d9e4dae0b5d7d235d75acacfc02309f61cf7fc0a7cbf71c4d0d','向导',2],
  'fall.r06':['CM6:CS6',213,'fc7dbce2a7b714667111dbb8f1643a53556e7679804cbc2fcf5ac72c087cb848','独立证人',3],
  'fall.r11':['CM11:CS11',218,'8c52b34e383ee9f599f996e615488393638cd0c85767952282c8790048c7ba1d',null,2,true],
  'pursuit.r11':['DC11:DI11',252,'20c8fc3105a288597719727edca51a71a3a8422f322e293a747d02b1bc373567',null,2,false],
};
const rows=cases.map(({binding,rowId,category})=>({id:binding.caseId,binding,localPreview:true,roundOnly:true,
  round:{scriptId:rowId,category,weight:1,inventoryMode:'shared-field'}}));
const data=new Map(cases.map(c=>['/'+c.binding.path,c.bytes]));
const routes=new Map(cases.map(c=>[c.pack.id,{...expected[c.rowId],primary:c.routes.primary.map(c.lookup),
  alternate:c.routes.alternate.map(c.lookup)}]));
const samples=await rounds({rows,data,routes});
const totals={steps:0,cold:0,refusals:0,roomCold:0};
// The indices differ between verb tables. Check both the source order and
// the resulting menus, where live and replay choices are sorted together.
const choice=({fieldChoice:{order,...fieldChoice},...a})=>({...a,fieldChoice});
const view=v=>({...v,actions:v.actions.map(choice)});
const history=v=>({...v,records:v.records.map(r=>({...r,action:choice(r.action)}))});
function menus(v,{records}) {
  if(v.phase!=='explore') return [];
  const {actions,authoredHotspots}=adaptRuntimeView(v);
  return authoredHotspots.map(h=>fieldOptions(h,actions.filter(a=>h.actions.includes(a.id)),records)
    .map(o=>[o.id,o.status,o.label,o.record?.revision]));
}
const progress=({position,phase,revision,elapsed,evidence})=>[position,phase,revision,elapsed,evidence.map(e=>[e.id,e.kind])];

for(const c of cases) {
  const {rowId,binding,pack,map,candidate,originals,seed}=c;
  const [cells,line,hash,role,count,preserve]=lines[rowId],paths=routes.get(pack.id);
  assert.deepEqual([map.cells,sha256(outline[line-1]),c.producer,binding.readerVersion,c.routes.alternate.join(' ')],
    [cells,hash,role?'witnessed-check':'prevention',paths.readerVersion,expected[rowId].alternate]);
  assert.deepEqual(bind(pack,map),binding);
  const {packs}=samples.find(r=>r.round.packs.has(pack.id)).round;
  assert.deepEqual(packs.get(pack.id),pack);
  const {world:w}=pack,{identityProof,refusals:[refusal],negotiation:{offers,materialChecks:[check]}}=w;
  const {target:subject,at,resultFact,witness,prevention}=check,[offer]=offers;
  const {inputs,conclusion,independent,preserveOriginal,sourceAction}=witness??prevention;
  const pointer=(path,o=candidate)=>path.slice(1).split('/').reduce((v,k)=>v[k],o);
  const open='negotiate:'+subject,send='return:'+subject;
  const opening=originals.get(open),{fieldNegotiation:negotiation}=candidate;
  assert.deepEqual([w.identitySources,w.inventory,w.returnSites],[2,[],[{at,policy:'voluntary'}]]);
  assert.deepEqual([pack.title,pack.story.intro,pack.nodes],[candidate.title,candidate.intro,candidate.nodes]);
  assert.deepEqual(pointer(map.identity),{suspectId:subject,proof:identityProof,
    sources:identityProof.map(id=>w.facts.find(f=>f.id===id).source)});
  assert.deepEqual(w.facts.map(({identifies,...f})=>f),candidate.evidence);
  assert.deepEqual([pack.start,pack.settlement,pack.timeLimit],[candidate.start,candidate.settlement,candidate.timeLimit]);
  const {base,pointsPerUnit}=candidate.scoringPolicy;
  const agreement=negotiation.agreements[offer.id],a=originals.get(['offer',subject,offer.id].join(':'));
  assert.deepEqual([agreement,agreement.tier,pack.story.receipts[offer.id]],
    [pointer(map.agreements[offer.id]),'optimal',agreement.receipt]);
  assert.deepEqual([a.negotiation,a.afterIdentity,a.id,a.requires,a.visibleWhen.excludes,offer[role?'witnessedCheck':'prevention']],
    ['agree',true,offer.id,offer.requires,offer.excludes,resultFact]);
  assert.deepEqual(offer.requires,[resultFact]);
  assert.deepEqual(pack.evaluation,{ordinary:base.other,optimal:base.optimal,parTime:candidate.parTime,timeWeight:pointsPerUnit,
    best:{basis:'voluntary',offer:offer.id,timeWeight:pointsPerUnit}});
  assert.deepEqual(negotiation.returnRule,{targetId:subject,position:at,actionId:originals.get(send).id});
  assert.deepEqual([originals.get('verify:'+subject).identify,opening.id,opening.negotiation,opening.afterIdentity,
    originals.get(send).negotiation,originals.get(send).afterIdentity],[true,negotiation.opening.id,'open',true,'return',true]);
  const refuse=['raise',subject,refusal.id].join(':'),denied=originals.get(refuse);
  assert.deepEqual([denied.at,denied.target,denied.grant,denied.requires??[],denied.visibleWhen.excludes,denied.afterIdentity,
    denied.visibleWhen.completedAction],[refusal.at,refusal.target,refusal.claim,refusal.requires,refusal.excludes,true,opening.id]);
  assert.deepEqual([refusal.requiresOpened,refusal.afterIdentity,refusal.excludes],
    [true,true,[resultFact,refusal.claim]]);
  const compareId=c.lookup(sourceAction),comparison=originals.get(compareId),p=map.actions[compareId];
  const m=role?p.witness:p.prevention;
  assert.equal(pointer(m.worldRule,pack),witness??prevention);
  assert.deepEqual([compareId,pointer(m.action),pointer(m.at),pointer(m.target),pointer(m.opening),pointer(m.identity),
    pointer(m.result).id,pointer(m.result).source,pointer(m.excludes),pointer(p.result),comparison.cost,comparison.category],
    [['compare',subject,resultFact].join(':'),sourceAction,at,subject,opening.id,true,resultFact,subject,
      [refusal.claim],resultFact,check.cost,'talk']);
  assert.deepEqual([comparison.requires,p.materials.map(path=>pointer(path)),check.requiresOpened,check.requires,check.excludes],
    [check.materials,[conclusion.fact,...(independent?[independent.fact]:[])],true,[],[refusal.claim]]);
  assert.equal(inputs.length,count);
  assert.equal(m.inputs.length,count);
  function reading(ref,row,requires=[]) {
    const action=pointer(ref.action);
    assert.equal(action,originals.get(row.actionId));
    assert.deepEqual([action.grant,action.target,action.at,action.requires??[],action.afterIdentity,
      pointer(ref.grant),pointer(ref.requires),pointer(ref.source),ref.beats],
      [row.fact,row.source,row.at,requires,undefined,row.fact,row.fact,row.source,map.actions[row.actionId].beats]);
  }
  inputs.forEach((row,i)=>reading(m.inputs[i],row));
  reading(m.conclusion,conclusion,inputs.map(r=>r.fact));
  if(role) {
    assert.equal(witness.role,role);
    assert(pointer(m.role).includes(role));
    assert.equal(conclusion.at,at);
    assert.equal(prevention,undefined);
  } else {
    assert.equal(witness,undefined);
    reading(m.independent,independent);
    assert.equal(new Set([...inputs,conclusion,independent].map(r=>r.source)).size,count+2);
    assert.deepEqual([!!preserveOriginal,!!m.preserveOriginal],[preserve,preserve]);
    if(preserve) {
      assert.deepEqual([pointer(m.preserveOriginal.original),m.preserveOriginal.check,m.preserveOriginal.beats],
        [inputs[0].fact,m.conclusion.action,m.conclusion.beats]);
      assert.equal(preserveOriginal,inputs[0].fact);
    } else assert(conclusion.at!==at&&independent.at!==at);
  }
  for(const [id,a] of originals) {
    const p=map.actions[id],point=pointer(p?map.layouts[a.target]:map.edges[id].hotspot);
    assert(point.actions.includes(a.id)&&candidate.hotspots[a.at??a.from].includes(point));
    assert.equal(pack.story.choices[id].label,a.label);
    if(p?.beats) assert.deepEqual(pointer(p.story,pack).lines.map(l=>
      [l.speaker,l.text,...(l.mode?[l.mode]:[])]),pointer(p.beats));
    if(!p) {
      const link=w.links.find(l=>l.id===a.id);
      assert.deepEqual([link.from,link.to,link.cost,link.hotspot?.id??link.id,link.u,link.v],
        [a.from,a.to,a.cost,point.id,point.u,point.v]);
      continue;
    }
    const entity=w.entities.find(e=>e.id===a.target);
    assert.deepEqual([entity.at,entity.id,entity.u,entity.v,entity.kind,entity.visualKind],
      [a.at,point.id,point.u,point.v,point.dialogue?'person':'object',point.kind]);
  }
  for(const t of w.fieldwork.topics) {
    const a=originals.get([t.kind,t.target,t.id].join(':'));
    assert.deepEqual([a.at,a.target,a.grant,a.requires??[],a.visibleWhen?.excludes,a.cost,a.afterIdentity,
      a.visibleWhen?.completedAction],[t.at,t.target,t.records[0],t.requires,t.hideWith,t.cost??1,t.requiresIdentity,
      t.requiresOpened?opening.id:undefined]);
  }
  const start=()=>createSystemExploration(packs.get(pack.id),{fixedBinding:binding});
  async function walk(name,path) {
    const source=createV03Engine(candidate);
    let engine=start(),s=engine.createV03Run(seed),original=source.createV03Run(seed);
    let ref=await cold(c,await c.consumer().createRun(binding,seed));
    function compare() {
      assert.deepEqual(s,JSON.parse(ref.raw).state);
      const v=engine.v03View(s),old=ref.view(),reviews=engine.reviewField(s),past=ref.reviewField();
      assert.deepEqual(view(v),view(old));
      assert.deepEqual(history(reviews),history(past));
      assert.deepEqual(menus(v,reviews),menus(old,past));
      const candidateView=source.v03View(original);
      assert.deepEqual(progress(v),progress(candidateView));
      assert.deepEqual([s.evidence,s.verified===subject,s.history.some(h=>h.id===open)],
        [original.evidence,original.confirmed,original.confrontation.opened]);
      const receipt=s.consentReceipt;
      assert.deepEqual(original.confrontation.receipt,receipt&&{
        ...pack.story.receipts[receipt.offerId],recipientId:subject,consent:true,offerId:receipt.offerId,
        revision:receipt.revision,elapsed:receipt.elapsed});
      // S adds generic focus and closure. Every enabled candidate action must
      // still be offered at its own cost and entry.
      const choices=(actions,lookup)=>actions.filter(a=>a.enabled).map(a=>
        [lookup(a.id),a.entry,a.cost,a.fieldChoice.category]).sort();
      assert.deepEqual(choices(v.actions.filter(a=>a.id!=='focus:'+subject&&a.id!=='closeInquiry:case'),id=>originals.get(id).id),
        choices(candidateView.actions,id=>id));
      if(!s.consentReceipt) assert(!v.actions.some(a=>a.id===send));
      else if(s.phase==='explore') {
        assert.deepEqual(v.actions.map(a=>a.id),[send]);
        assert(v.actions[0].fieldReturn&&v.actions[0].requiresConfirmation);
      }
    }
    compare();
    for(const id of path) {
      const v=engine.v03View(s),a=v.actions.find(a=>a.id===id),origin=originals.get(id);
      const cmd=command(v,id,buildV03Command);
      assert.deepEqual(cmd,command(ref.view(),id,c.buildV03Command));
      assert.deepEqual([s.position,a.cost,a.entry],[origin.at??origin.from,origin.cost,origin.entry]);
      if(origin.category) assert.equal(a.fieldChoice.category,origin.category);
      const result=source.v03Dispatch(original,command(source.v03View(original),origin.id,c.buildV03Command));
      const out=engine.v03Dispatch(s,cmd),old=ref.submit(cmd);
      assert(result.ok&&out.ok&&old.ok,id);
      assert.deepEqual(out.scene,old.scene);
      assert.deepEqual(out.scene?.beats,result.scene?.beats);
      original=createV03Engine(candidate).loadV03Save(JSON.stringify(result.state));
      assert.deepEqual(original,result.state);
      ref=await cold(c,old.session);
      engine=start();
      const next=engine.loadV03Save(JSON.stringify(out.state));
      assert.deepEqual(next,out.state);
      assert.deepEqual(engine.review(next,next.revision),ref.review(next.revision));
      assert.deepEqual([next.elapsed,next.revision],[s.elapsed+origin.cost,s.revision+1]);
      const entry=next.history.at(-1);
      if(origin.grant) assert.deepEqual(entry.event.facts,[origin.grant]);
      checkStep(pack,next,entry,s);
      s=next;
      compare();
      totals.steps++;
      totals.cold++;
    }
    if(name==='refusal') {
      const last=s.history.at(-1);
      assert.equal(last.event.type,'refused');
      assert(!s.consentReceipt&&!s.report);
      assert(engine.v03View(s).blockedResolution);
      assert(offers.every(offer=>last.event.facts.some(id=>offer.excludes.includes(id))));
      totals.refusals++;
      return;
    }
    const {breakdown,endingId,endingLabel,outcome,handoverSteps}=source.v03View(original).report;
    assert.equal(breakdown.baseTier,'optimal');
    assert.equal(endingId,s.consentReceipt.offerId);
    assert.deepEqual(outcome,negotiation.agreements[endingId].outcome);
    assert.deepEqual(s.report,{score:breakdown.total,endingId,endingLabel,outcome,handoverSteps,
      returnAuthorization:{target:subject,kind:'voluntary',consent:true}});
    assert.equal(proof(JSON.parse(ref.raw).state),paths[name+'Hash']);
    console.log(rowId,name,s.revision,s.elapsed,s.report.score);
  }
  for(const name of ['primary','alternate']) {
    const path=paths[name],cross=path.indexOf(conclusion.actionId);
    assert.equal(cross<path.indexOf(open),name==='primary');
    if(independent) assert.equal(path.indexOf(independent.actionId)<cross,name==='alternate');
    await walk(name,path);
  }
  // Some refusals require a separately read claim at the starting site.
  const claims=refusal.requires.map(fact=>[...originals].find(([,a])=>a.grant===fact)[0]);
  await walk('refusal',[...claims,...paths.primary.slice(0,paths.primary.indexOf(compareId)),refuse]);
}

// Continue from a newly registered room after each action, including settlement and home.
for(const {round:{engine,config,rows,data},name,checks} of samples) {
  let room=engine,state=room.createV03Run();
  async function submit(cmd) {
    const result=room.v03Dispatch(state,cmd);
    assert(result.ok,cmd.actionId);
    room=(await registerForAdmission(rows,data)).engine;
    state=room.loadV03Save(JSON.stringify(result.state));
    assert.deepEqual(state,result.state);
    totals.roomCold++;
  }
  const run=actionId=>submit({type:'run',actionId,revision:state.revision,args:{}});
  await run('launch');
  assert.deepEqual(state.plan.stages.map(t=>t.caseRef).sort(),rows.map(r=>r.id).sort());
  for(let i=0;i<rows.length;i++) {
    if(i) await run('advance');
    const f=state.field,path=routes.get(f.caseId);
    checks.initial(f);
    assert.deepEqual([f.revision,f.evidence,f.history,f.verified,f.consentReceipt],[0,[],[],null,null]);
    for(const id of path[name]) {
      const before=state;
      await submit(command(room.v03View(state),id,buildV03Command));
      checks.step(state.field,state.field.history.at(-1),before.field);
      assert.deepEqual(state.bag,before.bag);
    }
    assert.equal(proof(state.field),path[name+'Hash']);
    assert.equal(state.phase,i?'settlement':'between');
    const {elapsed,report:{score,endingLabel,outcome,handoverSteps}}=state.field;
    assert.deepEqual(state.reports[i],{breakdown:{total:score,solution:endingLabel,elapsed},outcome,handoverSteps});
  }
  const {reports}=state;
  await run('home');
  assert.deepEqual([state.phase,state.field,state.lastSettlement.finished,state.lastSettlement.reports],['room',null,true,reports]);
  assert.equal(state.wallet,reports.reduce((n,r)=>n+Math.floor(r.breakdown.total/config.scorePerCurrency),0));
}
console.log(totals);
