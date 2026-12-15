import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {references,cold,command} from './audit-readers.mjs';
import {expected,rounds} from './browser-relief.mjs';
import {proof} from './browser-departure.mjs';
import {bind,registerForAdmission} from './build.mjs';
import {sha256} from './producer.mjs';
import {createSystemExploration} from '../../dist/system-exploration.mjs';
import {buildV03Command} from '../../dist/v03-adapter.mjs';
import {adaptRuntimeView} from '../../dist/v04-route.mjs';
import {fieldOptions} from '../../dist/field-actions.mjs';

const args=process.argv.slice(2);
const cases=(await references(args)).filter(c=>Object.hasOwn(expected,c.rowId));
assert.deepEqual(cases.map(c=>c.rowId),Object.keys(expected));
const fromSource=file=>import(pathToFileURL(join(args[1],file)));
const {createV03Engine}=await fromSource('dist/v03-engine.mjs');
const {compileCandidateComparison}=await fromSource('tools/story-migration/candidate-world-comparison.mjs');
const {verifiedReliefs}=await fromSource('tools/story-migration/verified-relief-comparison.mjs');
const ledger=JSON.parse(readFileSync(join(args[1],'docs/story-migration/ledger.json')));
const outline=readFileSync(join(args[1],ledger.outline.file),'utf8').split(/\r?\n/);
const lines={
  'outsider.r06':['S6:Y6',68,'6a390f58535ef2b66aea2c5b25afd37a0d59c42424cde4c2ee4dd70c679b8247','release-obligation'],
  'reform.r06':['AQ6:AW6',119,'2d0a41c94550e72d41ce5283bd097b8ed4c4c0ebaf577bd42c64d2121439ef6c','appoint-successor'],
};
const rows=cases.map(({binding,rowId,category})=>({id:binding.caseId,binding,localPreview:true,roundOnly:true,
  round:{scriptId:rowId,category,weight:1,inventoryMode:'shared-field'}}));
const data=new Map(cases.map(c=>['/'+c.binding.path,c.bytes]));
const routes=new Map(cases.map(c=>[c.pack.id,{...expected[c.rowId],primary:c.routes.primary.map(c.lookup),
  alternate:c.routes.alternate.map(c.lookup)}]));
const totals={steps:0,cold:0,refusals:0,roomCold:0};

for(const {rowId,binding,pack,map,candidate,originals,producer,routes:source} of cases) {
  const [cells,line,hash,operation]=lines[rowId],paths=routes.get(pack.id);
  const {world:w}=pack,{identityProof,relief:r,negotiation:n}=w;
  const {inputs,checks,dispatch,onsite,performance}=r.verification;
  const {subject,at}=performance,{offers:[offer]}=n;
  const m=map.reliefVerification,open='negotiate:'+subject,send='return:'+subject;
  const agreeId=['offer',subject,offer.id].join(':');
  assert.deepEqual([map.cells,sha256(outline[line-1]),producer,binding.readerVersion,source.alternate.join(' '),
    performance.operation],[cells,hash,'verified-relief',paths.readerVersion,expected[rowId].alternate,operation]);
  const original=readFileSync(join(args[0],map.source.file));
  const compiled=compileCandidateComparison(original,rowId,ledger.rows[rowId],verifiedReliefs[rowId]);
  assert.deepEqual([compiled.pack,compiled.sourceMap],[pack,map]);
  assert.deepEqual(bind(compiled.pack,compiled.sourceMap),binding);
  const pointer=(path,o=candidate)=>path.slice(1).split('/').reduce((v,k)=>v[k],o);
  const opening=originals.get(open),{fieldNegotiation:negotiation}=candidate;
  const agree=originals.get(agreeId),agreement=negotiation.agreements[offer.id];
  assert.deepEqual([w.identitySources,w.inventory,w.returnSites],[2,[],[{at,policy:'voluntary'}]]);
  assert.deepEqual([pack.title,pack.story.intro,pack.nodes,pack.start,pack.settlement,pack.timeLimit],
    [candidate.title,candidate.intro,candidate.nodes,candidate.start,candidate.settlement,candidate.timeLimit]);
  assert.deepEqual(pointer(map.identity),{suspectId:subject,proof:identityProof,
    sources:identityProof.map(id=>w.facts.find(f=>f.id===id).source)});
  assert.deepEqual(w.facts.map(({identifies,...f})=>f),candidate.evidence);
  const {base,pointsPerUnit}=candidate.scoringPolicy;
  assert.deepEqual(pack.evaluation,{ordinary:base.other,optimal:base.optimal,parTime:candidate.parTime,timeWeight:pointsPerUnit,
    best:{basis:'voluntary',offer:offer.id,timeWeight:pointsPerUnit}});
  assert.deepEqual([originals.get('verify:'+subject).identify,opening.id,opening.negotiation,opening.afterIdentity,
    originals.get(send).negotiation,originals.get(send).afterIdentity],[true,negotiation.opening.id,'open',true,'return',true]);
  assert.deepEqual(negotiation.returnRule,{targetId:subject,position:at,actionId:originals.get(send).id});
  assert.deepEqual([agreement,agreement.tier,pack.story.receipts[offer.id]],
    [pointer(map.agreements[offer.id]),'optimal',agreement.receipt]);
  assert.deepEqual([n.identity,performance.offer,offer.relief,offer.requires,offer.excludes,agree.afterIdentity,agree.negotiation],
    [{at,visibleWith:[]},agree.id,r.unit,agree.requires,agree.visibleWhen?.excludes??[],true,'agree']);
  assert.deepEqual([pointer(m.performance.action),pointer(m.performance.agreement),pointer(m.performance.target),
    pointer(m.performance.at),pointer(m.performance.requires),pointer(m.performance.cost),
    pointer(m.performance.speaker)[0],pointer(m.performance.consent)[0]],
    [agree,agreement,subject,at,offer.requires,1,performance.speaker,subject]);
  const stages=[...inputs,...checks,dispatch,onsite];
  for(const step of stages) {
    const entry=map.actions[step.actionId],p=Object.values(m).find(p=>p.action===entry.path);
    const a=originals.get(step.actionId);
    assert.deepEqual([pointer(p.action),pointer(p.target),pointer(p.at),pointer(p.result),pointer(p.source),
      pointer(p.cost),p.beats,a.id,a.afterIdentity,a.visibleWhen,a.visibleIf],
      [a,step.target,step.at,step.fact,step.source,1,entry.beats,step.sourceAction,undefined,undefined,undefined]);
    const requires=step===dispatch?r.dispatchRequires:step===onsite?r.takeoverRequires:step.requires??[];
    assert.deepEqual([a.requires??[],p.requires?pointer(p.requires):[]],[requires,requires]);
    if(step.speaker) assert.deepEqual([pointer(p.speaker),pointer(p.anchor)],[step.speaker,step.target]);
  }
  assert.deepEqual([dispatch.speaker,onsite.speaker,r.dispatchCost,r.takeoverCost,r.takeoverRequires],
    [r.unit,performance.speaker,1,1,[checks[0].fact,dispatch.fact]]);
  for(const refusal of w.refusals) {
    const a=originals.get(['raise',subject,refusal.id].join(':'));
    assert.deepEqual([a.target,a.at,a.grant,a.requires??[],a.afterIdentity,a.visibleWhen?.completedAction,a.visibleWhen?.excludes??[]],
      [refusal.target,refusal.at,refusal.claim,refusal.requires,refusal.afterIdentity,
        refusal.requiresOpened?opening.id:undefined,refusal.excludes]);
  }
  for(const t of w.fieldwork.topics) {
    const a=originals.get([t.kind,t.target,t.id].join(':'));
    assert.deepEqual([a.at,a.target,a.grant,a.requires??[],a.cost,a.afterIdentity,a.visibleWhen],
      [t.at,t.target,t.records[0],t.requires,t.cost??1,undefined,undefined]);
  }
  for(const [id,a] of originals) {
    const p=map.actions[id],point=pointer(p?map.layouts[a.target]:map.edges[id].hotspot);
    assert(point.actions.includes(a.id)&&candidate.hotspots[a.at??a.from].includes(point));
    assert.equal(pack.story.choices[id].label,a.label);
    if(p) {
      assert.deepEqual(pointer(p.story,pack).lines.map(l=>[l.speaker,l.text,...(l.mode?[l.mode]:[])]),pointer(p.beats));
      const e=w.entities.find(e=>e.id===a.target);
      assert.deepEqual([e.at,e.id,e.label,e.u,e.v,e.visualKind],[a.at,point.id,point.label,point.u,point.v,point.kind]);
    } else {
      const link=w.links.find(l=>l.id===a.id);
      assert.deepEqual([link.from,link.to,link.cost,link.hotspot.id,link.hotspot.label,link.u,link.v],
        [a.from,a.to,a.cost,point.id,point.label,point.u,point.v]);
    }
  }
  for(const name of ['primary','alternate']) {
    const route=source[name],handed=route.indexOf(onsite.sourceAction);
    for(const step of [dispatch,checks[0]]) {
      const index=route.indexOf(step.sourceAction);
      assert(index>=0&&index<handed);
    }
    assert.equal(handed<route.indexOf(opening.id),name==='primary');
    assert.deepEqual(route.slice(-2),[agree.id,originals.get(send).id]);
  }
}

// The two verb tables use different numeric offsets. Compare the full list
// and the resulting hotspot menus, including already recorded choices.
function presentation(v,reviews) {
  const strip=({fieldChoice:{order,...fieldChoice},...action})=>({...action,fieldChoice});
  const records=reviews.records.map(r=>({...r,action:strip(r.action)}));
  const menus=[];
  if(v.phase==='explore') {
    const {actions,authoredHotspots}=adaptRuntimeView(v);
    for(const h of authoredHotspots) menus.push(fieldOptions(h,actions.filter(a=>h.actions.includes(a.id)),reviews.records)
      .map(o=>[o.id,o.status,o.label,o.record?.revision]));
  }
  return [{...v,actions:v.actions.map(strip)},{...reviews,records},menus];
}
const enabled=(actions,lookup)=>actions.filter(a=>a.enabled)
  .map(a=>[lookup(a.id),a.entry,a.cost,a.fieldChoice.category]).sort();

async function walk(c,{round,checks},name,path,roomStep) {
  const {pack,binding,originals,candidate,seed,rowId}=c;
  const {unit,postTarget}=pack.world.relief,subject=candidate.identityRule.suspectId,send='return:'+subject;
  const loaded=round.packs.get(pack.id);
  assert.deepEqual(loaded,pack);
  const create=()=>createSystemExploration(loaded,{fixedBinding:binding});
  let engine=create(),s=engine.createV03Run(seed);
  let source=createV03Engine(candidate),original=source.createV03Run(seed);
  let ref=await cold(c,await c.consumer().createRun(binding,seed));
  checks.initial(s);
  function compare() {
    const v=engine.v03View(s),old=source.v03View(original);
    assert.deepEqual(s,JSON.parse(ref.raw).state);
    assert.deepEqual(presentation(v,engine.reviewField(s)),presentation(ref.view(),ref.reviewField()));
    assert.deepEqual(v.sceneActors,s.actorPositions[unit]===s.position?[{id:unit,holds:[]}]:[]);
    assert.deepEqual([s.phase,s.revision,s.position,s.elapsed,s.evidence,s.verified===subject,
      s.history.some(h=>h.id==='negotiate:'+subject)],
      [original.phase,original.revision,original.position,original.elapsed,original.evidence,original.confirmed,
        original.confrontation.opened]);
    assert.deepEqual(v.evidence.map(e=>[e.id,e.kind]),old.evidence.map(e=>[e.id,e.kind]));
    // The historical world also exposes generic inquiry on visible people.
    // Only mapped actions belong to the original candidate's action table.
    const mapped=v.actions.filter(a=>originals.has(a.id));
    for(const a of v.actions) if(!originals.has(a.id))
      assert(a.id.startsWith('focus:')||a.id==='verify:'+postTarget);
    assert.deepEqual(enabled(mapped,id=>originals.get(id).id),enabled(old.actions,id=>id));
    const receipt=s.consentReceipt;
    assert.deepEqual(original.confrontation.receipt,receipt&&{...pack.story.receipts[receipt.offerId],recipientId:subject,
      consent:true,offerId:receipt.offerId,revision:receipt.revision,elapsed:receipt.elapsed});
    if(!receipt) assert(!v.actions.some(a=>a.id===send));
    else if(s.phase==='explore') {
      assert.deepEqual(v.actions.map(a=>a.id),[send]);
      assert(v.actions[0].fieldReturn&&v.actions[0].requiresConfirmation);
    }
  }
  compare();
  for(const id of path) {
    const v=engine.v03View(s),origin=originals.get(id),a=v.actions.find(a=>a.id===id);
    const cmd=command(v,id,buildV03Command);
    assert.deepEqual(cmd,command(ref.view(),id,c.buildV03Command));
    assert.deepEqual([s.position,a.cost,a.entry],[origin.at??origin.from,origin.cost,origin.entry]);
    const result=source.v03Dispatch(original,command(source.v03View(original),origin.id,c.buildV03Command));
    const out=engine.v03Dispatch(s,cmd),old=ref.submit(cmd);
    assert(result.ok&&out.ok&&old.ok,id);
    assert.deepEqual(out.scene,old.scene);
    assert.deepEqual(out.scene?.beats,result.scene?.beats);
    source=createV03Engine(candidate);
    original=source.loadV03Save(JSON.stringify(result.state));
    assert.deepEqual(original,result.state);
    ref=await cold(c,old.session);
    engine=create();
    const next=engine.loadV03Save(JSON.stringify(out.state));
    assert.deepEqual(next,out.state);
    assert.deepEqual(engine.review(next,next.revision),ref.review(next.revision));
    const last=next.history.at(-1);
    assert.deepEqual([last.id,last.args,next.elapsed,next.revision],[id,cmd.args,s.elapsed+origin.cost,s.revision+1]);
    if(origin.grant) assert.deepEqual(last.event.facts,[origin.grant]);
    checks.step(next,last,s);
    if(last.event.type==='refused') {
      assert(!engine.v03View(next).blockedResolution);
      totals.refusals++;
    }
    await roomStep(id,next);
    s=next;
    compare();
    totals.steps++;
    totals.cold++;
  }
  const {breakdown,endingId,endingLabel,outcome,handoverSteps}=source.v03View(original).report;
  assert.deepEqual([s.phase,endingId,breakdown.baseTier],['complete',s.consentReceipt.offerId,'optimal']);
  assert.deepEqual(outcome,candidate.fieldNegotiation.agreements[endingId].outcome);
  assert.deepEqual(s.report,{score:breakdown.total,endingId,endingLabel,outcome,handoverSteps,
    returnAuthorization:{target:subject,kind:'voluntary',consent:true}});
  assert.equal(proof(JSON.parse(ref.raw).state),expected[rowId][name+'Hash']);
  console.log(rowId,name,s.revision,s.elapsed,s.report.score);
}

// Obtain the draw through normal room actions. Its seed is independent of
// the reference seed. Compare every other field after each cold registration.
for(const sample of await rounds({rows,data,routes})) {
  const {round,name,checks}=sample;
  let engine=round.engine,state=engine.createV03Run();
  async function submit(cmd) {
    const out=engine.v03Dispatch(state,cmd);
    assert(out.ok,cmd.actionId);
    engine=(await registerForAdmission(round.rows,round.data)).engine;
    state=engine.loadV03Save(JSON.stringify(out.state));
    assert.deepEqual(state,out.state);
    totals.roomCold++;
  }
  const run=actionId=>submit({type:'run',actionId,revision:state.revision,args:{}});
  await run('launch');
  assert.deepEqual(state.plan.stages.map(t=>t.caseRef).sort(),round.rows.map(r=>r.id).sort());
  for(let i=0;i<round.rows.length;i++) {
    if(i) await run('advance');
    const f=state.field,c=cases.find(c=>c.pack.id===f.caseId),path=routes.get(f.caseId)[name];
    checks.initial(f);
    await walk(c,sample,name,path,async(id,next)=>{
      const before=state;
      await submit(command(engine.v03View(state),id,buildV03Command));
      assert.deepEqual(state.bag,before.bag);
      assert.deepEqual(state.field,{...next,seed:f.seed});
    });
    assert.equal(proof(state.field),expected[c.rowId][name+'Hash']);
    assert.equal(state.phase,i?'settlement':'between');
    const {elapsed,report:{score,endingLabel,outcome,handoverSteps}}=state.field;
    assert.deepEqual(state.reports[i],{breakdown:{total:score,solution:endingLabel,elapsed},outcome,handoverSteps});
  }
  const {reports}=state;
  await run('home');
  assert.deepEqual([state.phase,state.field,state.lastSettlement.finished,state.lastSettlement.reports],['room',null,true,reports]);
  assert.equal(state.wallet,reports.reduce((n,r)=>n+Math.floor(r.breakdown.total/round.config.scorePerCurrency),0));
}
console.log(totals);
