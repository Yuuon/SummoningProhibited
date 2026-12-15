import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {references,cold,command} from './audit-readers.mjs';
import {expected,rounds} from './browser-review-evidence.mjs';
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
const {protectedReviews}=await fromSource('tools/story-migration/protected-review-comparison.mjs');
const {subjectTestimonies}=await fromSource('tools/story-migration/subject-testimony-comparison.mjs');
const ledger=JSON.parse(readFileSync(join(args[1],'docs/story-migration/ledger.json')));
const outline=readFileSync(join(args[1],ledger.outline.file),'utf8').split(/\r?\n/);
const {adaptRuntimeView:adaptSource}=await fromSource('dist/v04-route.mjs');
const {fieldOptions:sourceOptions}=await fromSource('dist/field-actions.mjs');
const lines={
  'outsider.r04':['S4:Y4',66,'b753b22f6af1f1aa7754941d9d773d5d02318c57a1e9cf934b520666146fb42a','protected-review',protectedReviews],
  'fall.r08':['CM8:CS8',215,'7cbc2084655a28be160f6d145ca26fc9ff71020d12d5a7349f805625ca3924f3','subject-testimony',subjectTestimonies],
};
const rows=cases.map(({binding,rowId,category})=>({id:binding.caseId,binding,localPreview:true,roundOnly:true,
  round:{scriptId:rowId,category,weight:1,inventoryMode:'shared-field'}}));
const data=new Map(cases.map(c=>['/'+c.binding.path,c.bytes]));
const routes=new Map(cases.map(c=>[c.pack.id,{...expected[c.rowId],primary:c.routes.primary.map(c.lookup),
  alternate:c.routes.alternate.map(c.lookup)}]));
const totals={steps:0,cold:0,roomCold:0};

for(const {rowId,binding,pack,map,candidate,originals,lookup,producer,routes:source} of cases) {
  const [cells,line,hash,production,mappings]=lines[rowId],paths=routes.get(pack.id);
  const {world:w}=pack,{identityProof,protectedReview:p,subjectTestimony:t,negotiation:n}=w;
  const {id:subject,at}=w.entities.find(e=>e.summoned),{offers:[offer]}=n;
  const open='negotiate:'+subject,send='return:'+subject,agreeId=['offer',subject,offer.id].join(':');
  assert.deepEqual([map.cells,sha256(outline[line-1]),producer,binding.readerVersion,source.alternate.join(' ')],
    [cells,hash,production,paths.readerVersion,expected[rowId].alternate]);
  const original=readFileSync(join(args[0],map.source.file));
  const compiled=compileCandidateComparison(original,rowId,ledger.rows[rowId],mappings[rowId]);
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
  assert.deepEqual([n.identity,offer.id,offer.requires,offer.excludes,agree.afterIdentity,agree.negotiation],
    [{at,visibleWith:[]},agree.id,agree.requires,agree.visibleWhen?.excludes??[],true,'agree']);
  if(p) {
    const {materials,release,confirmation,confrontation}=p;
    const steps=[...materials,release,confirmation,confrontation];
    assert.deepEqual([n.materialChecks,offer.id,offer.requires],[undefined,p.agreement,steps.map(r=>r.fact)]);
    for(const row of steps) {
      const id=lookup(row.sourceAction);
      if(row.actionId) assert.equal(row.actionId,id);
      const a=originals.get(id),mapped=map.actions[id],speaker=pointer(mapped.speaker);
      assert.deepEqual([pointer(mapped.worldRule,pack),a.id,a.target,a.at,a.grant,a.cost,a.requires],
        [row,row.sourceAction,row.target,row.at,row.fact,row.cost??1,row.requires]);
      assert.deepEqual([pointer(mapped.performance),pointer(mapped.source),speaker,speaker.anchorId],
        [pointer(mapped.beats)[row.beat],row.source,pack.story.speakers[row.speaker],row.target]);
      assert.equal(pointer(mapped.performance)[0],row.speaker);
      assert.equal(w.entities.find(e=>e.id===row.target).evidenceSource,row.source);
    }
    assert.deepEqual([release.requires,confirmation.requires,confrontation.requires],
      [[materials[0].fact],[materials[0].fact,release.fact],[...materials.map(r=>r.fact),confirmation.fact]]);
  } else {
    const [check]=n.materialChecks,[r]=w.refusals,refs=map.subjectTestimony;
    const compare=['compare',subject,t.comparison].join(':'),comparison=originals.get(compare);
    const testify=['giveTestimony',subject,t.resultFact].join(':'),court=originals.get(testify);
    assert.deepEqual([refs.identity,refs.opening,...refs.inputs,refs.comparison,refs.testimony,
      refs.refusal,refs.agreement,refs.send].map(path=>pointer(path)),
      ['verify:'+subject,open,...t.inputs.map(i=>i.actionId),compare,testify,
        ['raise',subject,r.id].join(':'),agreeId,send].map(id=>originals.get(id)));
    assert.deepEqual([pointer(map.actions[testify].worldRule,pack),t.subject,t.at,t.comparisonAction,t.sourceAction,
      t.agreement,t.refusal,t.resultFact,t.requires,t.cost,t.excludes],
      [t,subject,at,comparison.id,court.id,agree.id,r.id,court.grant,court.requires,court.cost,court.visibleWhen.excludes]);
    assert.deepEqual([check.target,check.at,check.cost,check.resultFact,check.excludes,check.requiresOpened,check.materials,
      check.requires],[comparison.target,comparison.at,comparison.cost,comparison.grant,comparison.visibleWhen.excludes,
      true,comparison.requires,[]]);
    for(const a of [comparison,court]) assert.deepEqual([a.target,a.at,a.afterIdentity,a.visibleWhen.completedAction],
      [subject,at,true,opening.id]);
    assert.deepEqual([t.inputs.map(i=>i.fact),t.inputs.length,court.requires,pointer(refs.agreementRequires),
      offer.requires,r.excludes],[check.materials,3,[t.comparison],court.grant,[court.grant],[court.grant,r.claim]]);
    for(const input of t.inputs) {
      const a=originals.get(input.actionId);
      assert.deepEqual([a.at,a.target,a.grant,a.visibleWhen.excludes],[input.at,input.source,input.fact,[r.claim]]);
    }
  }
  assert.deepEqual(pack.story.endings,[{...agreement.outcome,label:agree.label,
    handoverSteps:[...agreement.receipt.steps,negotiation.copy.returnedStep],
    when:{basis:'voluntary',event:'returned',target:subject,offer:offer.id}}]);
  for(const r of w.refusals) {
    const id=['raise',r.target,r.id].join(':'),a=originals.get(id);
    assert.deepEqual([a.at,a.target,a.grant,a.requires??[],a.visibleWhen?.excludes??[],!!a.afterIdentity,a.visibleWhen?.completedAction],
      [r.at,r.target,r.claim,r.requires,r.excludes,r.afterIdentity,r.requiresOpened?opening.id:undefined]);
    assert.deepEqual(pointer(map.actions[id].story,pack).when,{event:'refused',target:r.target,acquired:r.claim});
  }
  for(const [id,a] of originals) {
    const mapped=map.actions[id],point=pointer(mapped?map.layouts[a.target]:map.edges[id].hotspot);
    assert(point.actions.includes(a.id)&&candidate.hotspots[a.at??a.from].includes(point));
    assert.equal(pack.story.choices[id].label,a.label);
    if(mapped?.beats) assert.deepEqual(pointer(mapped.story,pack).lines.map(l=>
      [l.speaker,l.text,...(l.mode?[l.mode]:[])]),pointer(mapped.beats));
    if(!mapped) {
      const link=w.links.find(l=>l.id===a.id);
      assert.deepEqual([link.from,link.to,link.cost,link.hotspot?.id??link.id,link.u,link.v],
        [a.from,a.to,a.cost,point.id,point.u,point.v]);
      continue;
    }
    const entity=w.entities.find(e=>e.id===a.target);
    assert.deepEqual([entity.at,entity.id,entity.label,entity.u,entity.v,entity.kind,entity.visualKind],
      [a.at,point.id,point.label,point.u,point.v,point.dialogue?'person':'object',point.kind]);
    if(mapped.source) assert.deepEqual([pointer(mapped.source),pointer(mapped.result),pointer(mapped.target),pointer(mapped.at),pointer(mapped.cost)],
      [candidate.evidence.find(f=>f.id===a.grant).source,a.grant,a.target,a.at,a.cost]);
    if(mapped.inputs) for(const [i,input] of mapped.inputs.entries()) {
      const fact=a.requires[i];
      assert.deepEqual([pointer(input.action).grant,pointer(input.requires),pointer(input.source)],
        [fact,fact,candidate.evidence.find(f=>f.id===fact).source]);
    }
    if(mapped.evidenceRequired) assert.equal(pack.story.choices[id].evidenceRequired,pointer(mapped.evidenceRequired).text);
    if(mapped.hotspot) assert.deepEqual(pointer(mapped.hotspot),point);
  }
  for(const topic of w.fieldwork.topics) {
    const a=originals.get([topic.kind,topic.target,topic.id].join(':'));
    assert.deepEqual([a.at,a.target,a.grant,a.requires??[],a.visibleWhen?.excludes,a.cost,a.afterIdentity,
      a.visibleWhen?.completedAction],[topic.at,topic.target,topic.records[0],topic.requires,topic.hideWith,
      topic.cost??1,topic.requiresIdentity,
      topic.requiresOpened?opening.id:undefined]);
  }
  for(const name of ['primary','alternate']) {
    const route=source[name],index=id=>route.indexOf(id);
    assert.deepEqual(paths[name].map(id=>originals.get(id).id),route);
    assert.deepEqual(route.slice(-2),[agree.id,originals.get(send).id]);
    const verified=index(originals.get('verify:'+subject).id),opened=index(opening.id);
    assert(verified>0&&verified<opened&&opened<index(agree.id));
    if(p) {
      const [roster,dispatch,release,safe,confront]=[...p.materials,p.release,p.confirmation,p.confrontation]
        .map(r=>index(r.sourceAction));
      assert(roster>=0&&roster<release&&release<safe&&safe<confront&&dispatch<confront&&confront<index(agree.id));
      if(name==='primary') assert(dispatch>=0&&dispatch<roster&&confront<verified);
      else {
        const refused=paths[name].findIndex(id=>id.startsWith('raise:'+subject+':'));
        assert(safe<verified&&opened<refused&&refused<dispatch&&dispatch<confront);
      }
    } else {
      const [power,chain,secret]=t.inputs.map(i=>index(originals.get(i.actionId).id));
      const compared=index(t.comparisonAction),testified=index(t.sourceAction);
      assert(opened<compared&&compared<testified&&testified<index(agree.id));
      if(name==='primary') assert(secret>=0&&secret<power&&power<chain&&chain<verified);
      else assert(opened<chain&&chain<power&&power<secret&&secret<compared);
    }
  }
}

// The two verb tables use different numeric offsets. Compare the full list
// and the resulting hotspot menus, including already recorded choices.
function menus(v,reviews,adapt=adaptRuntimeView,options=fieldOptions) {
  if(v.phase!=='explore') return [];
  const {actions,authoredHotspots}=adapt(v);
  const local=reviews.records.filter(r=>r.position===v.position);
  // Room revisions include launch and earlier stages. Compare the distance
  // to the original action so that each review still points to the same step.
  return authoredHotspots.map(h=>({
    id:h.id,label:h.label,mode:h.mode,
    choices:options(h,actions.filter(a=>h.actions.includes(a.id)),local)
      .map(o=>[o.id,o.fieldChoice.category,o.status,o.label,o.cost,o.disabledReason,o.record&&v.revision-o.record.revision]),
  }));
}
function presentation(v,reviews) {
  const strip=({fieldChoice:{order,...fieldChoice},...action})=>({...action,fieldChoice});
  const records=reviews.records.map(r=>({...r,action:strip(r.action)}));
  return [{...v,actions:v.actions.map(strip)},{...reviews,records}];
}
const enabled=(actions,lookup)=>actions.filter(a=>a.enabled)
  .map(a=>[lookup(a.id),a.entry,a.cost,a.fieldChoice.category]).sort();

async function walk(c,{round,checks},name,path,roomStep) {
  const {pack,binding,originals,candidate,seed,rowId}=c;
  const subject=candidate.identityRule.suspectId,send='return:'+subject;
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
    const reviews=engine.reviewField(s),historical=ref.view(),records=ref.reviewField();
    assert.deepEqual(presentation(v,reviews),presentation(historical,records));
    const choices=menus(v,reviews);
    assert.deepEqual(choices,menus(historical,records,adaptSource,sourceOptions));
    assert.deepEqual([s.phase,s.revision,s.position,s.elapsed,s.evidence,s.verified===subject,
      s.history.some(h=>h.id==='negotiate:'+subject)],
      [original.phase,original.revision,original.position,original.elapsed,original.evidence,original.confirmed,
        original.confrontation.opened]);
    assert.deepEqual(v.evidence,old.evidence.map(({derivedFrom,...e})=>e));
    // The historical world also exposes generic inquiry on visible people.
    // Only mapped actions belong to the original candidate's action table.
    const mapped=v.actions.filter(a=>originals.has(a.id));
    for(const a of v.actions) if(!originals.has(a.id)) {
      const {targetId}=a.args;
      assert(pack.world.entities.some(e=>e.id===targetId&&e.kind==='person'&&e.at===s.position));
      assert(!s.verified&&(a.id==='focus:'+targetId||a.id==='verify:'+targetId&&targetId!==subject));
    }
    assert.deepEqual(enabled(mapped,id=>originals.get(id).id),enabled(old.actions,id=>id));
    for(const a of mapped) {
      const hint=originals.get(a.id).publicHints?.evidenceRequired;
      if(hint&&a.disabledReason?.code==='worldConditionRequired') assert.equal(a.disabledReason.text,hint.text);
    }
    const options=choices.flatMap(h=>h.choices);
    for(const [id,category,status,label,cost] of options) {
      if(status!=='execute'||!originals.has(id)) continue;
      const a=originals.get(id);
      // S uses the generic identity action on visible people.
      assert.deepEqual([label,cost,category],[a.identify?'核对身份':a.label,a.cost,
        a.category??(a.identify?'identify':a.from?'navigate':'action')]);
    }
    for(const r of pack.world.refusals) {
      const raise=['raise',r.target,r.id].join(':'),a=originals.get(raise),has=f=>s.evidence.includes(f);
      const visible=s.phase==='explore'&&s.position===r.at&&!s.consentReceipt&&
        (!r.afterIdentity||original.confirmed)&&(!r.requiresOpened||original.confrontation.opened)&&!r.excludes.some(has);
      const ready=visible&&r.requires.every(has)&&!has(r.claim);
      const current=mapped.find(o=>o.id===raise),prior=old.actions.find(o=>o.id===a.id);
      assert.deepEqual([!!current,!!prior,!!current?.enabled,!!prior?.enabled],[visible,visible,ready,ready]);
      const status=options.filter(([id])=>id===raise).map(([,category,status,label])=>[category,status,label]);
      if(ready) assert.deepEqual(status,[['talk','execute',a.label]]);
      // The recorded refusal remains on the local hotspot even after consent.
      else if(s.phase==='explore'&&s.position===r.at&&has(r.claim)) assert.deepEqual(status,[['talk','review',a.label]]);
      else assert.deepEqual(status,[]);
    }
    const [offer]=pack.world.negotiation.offers;
    const canAgree=s.phase==='explore'&&!s.consentReceipt&&s.position===candidate.fieldNegotiation.returnRule.position&&
      original.confrontation.opened&&offer.requires.every(id=>s.evidence.includes(id))&&
      !offer.excludes.some(id=>s.evidence.includes(id));
    assert.equal(options.some(([id,,status])=>id===['offer',subject,offer.id].join(':')&&status==='execute'),canAgree);
    const receipt=s.consentReceipt;
    assert.deepEqual(original.confrontation.receipt,receipt&&{...pack.story.receipts[receipt.offerId],recipientId:subject,
      consent:true,offerId:receipt.offerId,revision:receipt.revision,elapsed:receipt.elapsed});
    if(!receipt) assert(!v.actions.some(a=>a.id===send));
    else if(s.phase==='explore') {
      assert.deepEqual(v.actions.map(a=>a.id),[send]);
      assert(v.actions[0].fieldReturn&&v.actions[0].requiresConfirmation);
    }
    return choices;
  }
  let choices=compare();
  for(const id of path) {
    const v=engine.v03View(s),origin=originals.get(id),a=v.actions.find(a=>a.id===id);
    const cmd=command(v,id,buildV03Command);
    assert.deepEqual(cmd,command(ref.view(),id,c.buildV03Command));
    assert.deepEqual([s.position,a.cost,a.entry],[origin.at??origin.from,origin.cost,origin.entry]);
    if(origin.category) assert.equal(a.fieldChoice.category,origin.category);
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
    await roomStep(id,next,choices);
    s=next;
    choices=compare();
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
    await walk(c,sample,name,path,async(id,next,choices)=>{
      const before=state,v=engine.v03View(state);
      assert.deepEqual(menus(v,engine.reviewField(state)),choices);
      assert(choices.some(h=>h.choices.some(([action,,status])=>action===id&&status==='execute')),id);
      await submit(command(v,id,buildV03Command));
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
