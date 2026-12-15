import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {references,cold,command} from './audit-readers.mjs';
import {expected,rounds} from './browser-statement.mjs';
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
const {subjectStatements}=await fromSource('tools/story-migration/subject-statement-comparison.mjs');
const ledger=JSON.parse(readFileSync(join(args[1],'docs/story-migration/ledger.json')));
const outline=readFileSync(join(args[1],ledger.outline.file),'utf8').split(/\r?\n/);
const {adaptRuntimeView:adaptSource}=await fromSource('dist/v04-route.mjs');
const {fieldOptions:sourceOptions}=await fromSource('dist/field-actions.mjs');
const lines={
  'triumph.r12':['AA12:AG12',91,'0b10addb870750e56658444a368a18acb22babfc3c6ee091a6cad384d685ed75','witnessed-statement'],
  'uprising.r12':['AY12:BE12',142,'bbb8745ed5af21a590b9d599ba47fdd8040aae35aa65de94bc271b65fe66071f','subject-statement'],
};
const rows=cases.map(({binding,rowId,category})=>({id:binding.caseId,binding,localPreview:true,roundOnly:true,
  round:{scriptId:rowId,category,weight:1,inventoryMode:'shared-field'}}));
const data=new Map(cases.map(c=>['/'+c.binding.path,c.bytes]));
const routes=new Map(cases.map(c=>[c.pack.id,{...expected[c.rowId],primary:c.routes.primary.map(c.lookup),
  alternate:c.routes.alternate.map(c.lookup)}]));
const totals={steps:0,cold:0,roomCold:0};

for(const {rowId,binding,pack,map,candidate,originals,producer,routes:source} of cases) {
  const [cells,line,hash,method]=lines[rowId],paths=routes.get(pack.id);
  const {world:w}=pack,{identityProof,publicDisclosure:rule,negotiation:n}=w;
  const {id:subject,at}=w.entities.find(e=>e.summoned),{offers:[offer]}=n;
  const open='negotiate:'+subject,send='return:'+subject,agreeId=['offer',subject,offer.id].join(':');
  assert.deepEqual([map.cells,sha256(outline[line-1]),producer,binding.readerVersion,rule.method,source.alternate.join(' ')],
    [cells,hash,'subject-statement',paths.readerVersion,method,expected[rowId].alternate]);
  const original=readFileSync(join(args[0],map.source.file));
  const compiled=compileCandidateComparison(original,rowId,ledger.rows[rowId],subjectStatements[rowId]);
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
  assert.deepEqual([rule.recordId,n.identity,offer.publicDisclosure,offer.id,offer.requires,offer.excludes,
    agree.afterIdentity,agree.negotiation],[negotiation.dispute.id,{at,visibleWith:[]},rule.recordId,agree.id,
    agree.requires,agree.visibleWhen.excludes,true,'agree']);
  assert.deepEqual(offer.requires,[(rule.followup??rule.publish).resultFact]);
  assert.deepEqual(pack.story.endings,[{...agreement.outcome,label:agree.label,
    handoverSteps:[...agreement.receipt.steps,negotiation.copy.returnedStep],
    when:{basis:'voluntary',event:'returned',target:subject,offer:offer.id}}]);
  assert.equal(pointer(map.actions[open].story,pack).lines[0].text,negotiation.opening.detail);
  for(const r of w.refusals) {
    const a=originals.get(['raise',subject,r.id].join(':'));
    assert.deepEqual([a.at,a.target,a.grant,a.requires??[],a.visibleWhen?.excludes??[],a.afterIdentity,a.visibleWhen?.completedAction],
      [r.at,r.target,r.claim,r.requires,r.excludes,r.afterIdentity,r.requiresOpened?opening.id:undefined]);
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
    assert.deepEqual([entity.at,entity.id,entity.label,entity.u,entity.v,entity.kind,entity.visualKind],
      [a.at,point.id,point.label,point.u,point.v,point.dialogue?'person':'object',point.kind]);
    if(p.evidenceRequired) assert.equal(pack.story.choices[id].evidenceRequired,pointer(p.evidenceRequired).text);
    if(p.witnessContract) assert.deepEqual([pointer(p.witnessContract).id,pointer(p.witnessContract).target],
      [rule.contract.sourceAction,a.target]);
    if(p.agreement) assert.deepEqual([pointer(p.agreement),pointer(p.identity),pointer(p.requires),pointer(p.excludes)],
      [agreement,true,offer.requires,offer.excludes]);
    if(!p.worldRule) continue;
    const step=pointer(p.worldRule,pack);
    assert.deepEqual([pointer(p.at),pointer(p.target),pointer(p.cost),pointer(p.result),pointer(p.resultSource),
      p.excludes?pointer(p.excludes):[],a.requires??[],a.category],
      [step.at,step.target,step.cost,step.resultFact,step.resultSource,step.excludes,
        step.inputs.map(i=>i.fact),step.category]);
    assert.deepEqual([a.at,a.target,a.cost,a.grant,a.visibleWhen?.excludes??[]],
      [step.at,step.target,step.cost,step.resultFact,step.excludes]);
    assert.deepEqual([pointer(p.recordId),pointer(p.category),pointer(p.sourceAction),a.id,a.afterIdentity,a.visibleWhen.completedAction],
      [rule.recordId,step.category,step.sourceAction,step.sourceAction,step.requiresIdentity,step.requiresOpened?opening.id:undefined]);
    if(step.requiresOpened) assert.deepEqual([pointer(p.identity),pointer(p.opening)],[true,opening.id]);
    const result=w.facts.find(f=>f.id===step.resultFact);
    assert(pointer(p.beats).some(([,text])=>text===result.text));
    if(p.resultBeat) assert.deepEqual(pointer(p.resultBeat),['me',result.text]);
    if(p.hotspot) assert.equal(pointer(p.hotspot),point);
    assert.equal(p.inputs.length,step.inputs.length);
    for(const [i,{actionId,fact,source}] of step.inputs.entries()) {
      const input=p.inputs[i];
      assert.deepEqual([input.actionId,pointer(input.requires),pointer(input.grant),pointer(input.source),originals.get(actionId).grant],
        [actionId,fact,fact,source,fact]);
    }
  }
  for(const t of w.fieldwork.topics) {
    const a=originals.get([t.kind,t.target,t.id].join(':'));
    assert.deepEqual([a.at,a.target,a.grant,a.requires??[],a.visibleWhen?.excludes,a.cost,a.afterIdentity,
      a.visibleWhen?.completedAction],[t.at,t.target,t.records[0],t.requires,t.hideWith,t.cost??1,t.requiresIdentity,
      t.requiresOpened?opening.id:undefined]);
  }
  for(const name of ['primary','alternate']) {
    const route=source[name],index=a=>route.indexOf(a.sourceAction);
    assert.deepEqual(paths[name].map(id=>originals.get(id).id),route);
    assert.deepEqual(route.slice(-2),[agree.id,originals.get(send).id]);
    assert(route.indexOf(opening.id)<index(rule.publish));
    if(rule.contract) {
      assert.equal(index(rule.permit)<index(rule.contract),name==='primary');
      assert(index(rule.publish)<index(rule.followup));
    } else {
      const independent=rule.publish.inputs.find(i=>i.fact!==rule.prepare.resultFact);
      assert(index(rule.prepare)<route.indexOf(originals.get('verify:'+subject).id));
      assert.equal(route.indexOf(originals.get(independent.actionId).id)<route.indexOf(opening.id),name==='primary');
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
    assert.deepEqual(v.evidence.map(e=>[e.id,e.kind]),old.evidence.map(e=>[e.id,e.kind]));
    // The historical world also exposes generic inquiry on visible people.
    // Only mapped actions belong to the original candidate's action table.
    const mapped=v.actions.filter(a=>originals.has(a.id));
    for(const a of v.actions) if(!originals.has(a.id))
      assert.equal(a.id,'focus:'+subject);
    assert.deepEqual(enabled(mapped,id=>originals.get(id).id),enabled(old.actions,id=>id));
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
