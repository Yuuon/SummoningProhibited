import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {references,cold,command} from './audit-readers.mjs';
import {expected,rounds,checkStep} from './browser-disclosure.mjs';
import {proof} from './browser-departure.mjs';
import {bind,registerForAdmission} from './build.mjs';
import {sha256} from './producer.mjs';
import {createSystemExploration} from '../../dist/system-exploration.mjs';
import {buildV03Command} from '../../dist/v03-adapter.mjs';

const args=process.argv.slice(2);
const refs=await references(args);
// Use the same pinned S runtime for the original action table and the fixed consumer.
const {createV03Engine}=await import(pathToFileURL(join(args[1],'dist/v03-engine.mjs')));
const cases=refs.filter(c=>['unified-5','unified-7'].includes(c.binding.readerVersion));
assert.deepEqual(cases.map(c=>c.rowId),Object.keys(expected));
const ledger=JSON.parse(readFileSync(join(args[1],'docs/story-migration/ledger.json')));
const outline=readFileSync(join(args[1],ledger.outline.file),'utf8').split(/\r?\n/);
const lines={
  'outsider.r12':['S12:Y12',74,'41e7e55fc1b7a23af144ec4f4592b9b42490e2d6160f44a5500c44ea74746fdd','public-disclosure','materials'],
  'triumph.r11':['AA11:AG11',90,'bb05b9fa3e1d7102532dad4e4923b884233460ef20cd3a386f7ee26f8b96fa46','public-disclosure','hearing'],
  'cult.r12':['BW12:CC12',193,'df7e0dea449a8e76ba9cffdb713ee9839bb2b8f16e2654500c9cbaf2ff39cccb','public-disclosure','materials'],
  'fall.r12':['CM12:CS12',219,'a7c1a1ee89e2925cf1fb93f8756dc840ba0920b72aa461a94f605fe351244b0f','fall-r12','filed'],
};
const rows=cases.map(({binding,rowId,category})=>({id:binding.caseId,binding,localPreview:true,roundOnly:true,
  round:{scriptId:rowId,category,weight:1,inventoryMode:'shared-field'}}));
const data=new Map(cases.map(c=>['/'+c.binding.path,c.bytes]));
const routes=new Map(cases.map(c=>[c.pack.id,{...expected[c.rowId],primary:c.routes.primary.map(c.lookup),
  alternate:c.routes.alternate.map(c.lookup)}]));
const samples=await rounds({rows,data,routes});
const totals={steps:0,cold:0,refusals:0,roomCold:0};
// Each engine numbers its verb table separately. Compare the full ordered choices.
const action=({fieldChoice:{order,...fieldChoice},...a})=>({...a,fieldChoice});
const view=v=>({...v,actions:v.actions.map(action)});
const history=v=>({...v,records:v.records.map(r=>({...r,action:action(r.action)}))});
const progress=({position,phase,revision,elapsed,evidence})=>[position,phase,revision,elapsed,evidence.map(e=>[e.id,e.kind])];

for(const c of cases) {
  const {rowId,binding,pack,map,candidate,originals,seed}=c;
  const [cells,line,hash,producer,method]=lines[rowId],paths=routes.get(pack.id);
  assert.deepEqual([map.cells,sha256(outline[line-1]),c.producer,binding.readerVersion,c.routes.alternate.join(' ')],
    [cells,hash,producer,paths.readerVersion,expected[rowId].alternate]);
  assert.deepEqual(bind(pack,map),binding);
  const {packs}=samples.find(r=>r.round.packs.has(pack.id)).round;
  assert.deepEqual(packs.get(pack.id),pack);
  const {world:w}=pack,{publicDisclosure:rule,identityProof,negotiation:{offers}}=w;
  const {id:subject,at}=w.entities.find(e=>e.summoned);
  const pointer=(path,o=candidate)=>path.slice(1).split('/').reduce((v,k)=>v[k],o);
  const open='negotiate:'+subject,send='return:'+subject;
  const opening=originals.get(open),{fieldNegotiation:negotiation}=candidate;
  assert.deepEqual([rule.method,rule.recordId,w.identitySources],[method,negotiation.dispute.id,2]);
  assert.deepEqual(pointer(map.identity),{suspectId:subject,proof:identityProof,
    sources:identityProof.map(id=>w.facts.find(f=>f.id===id).source)});
  assert.deepEqual(w.facts.map(({identifies,...f})=>f),candidate.evidence);
  assert.deepEqual([pack.start,pack.settlement,pack.timeLimit],[candidate.start,candidate.settlement,candidate.timeLimit]);
  const {base,pointsPerUnit}=candidate.scoringPolicy;
  const optimal=Object.keys(negotiation.agreements).filter(id=>negotiation.agreements[id].tier==='optimal');
  assert.deepEqual(offers.map(o=>o.id),optimal);
  assert.deepEqual(pack.evaluation,{ordinary:base.other,optimal:base.optimal,parTime:candidate.parTime,timeWeight:pointsPerUnit,
    best:{basis:'voluntary',...(method==='filed'?{offers:optimal}:{offer:optimal[0]}),timeWeight:pointsPerUnit}});
  assert.deepEqual(negotiation.returnRule,{targetId:subject,position:at,actionId:originals.get(send).id});
  assert.deepEqual([originals.get('verify:'+subject).identify,opening.id,opening.negotiation,opening.afterIdentity,
    originals.get(send).negotiation,originals.get(send).afterIdentity],[true,negotiation.opening.id,'open',true,'return',true]);
  for(const offer of offers) {
    const id=['offer',subject,offer.id].join(':'),a=originals.get(id),p=map.actions[id];
    const agreement=pointer(map.agreements[offer.id]);
    assert.deepEqual([a.negotiation,a.afterIdentity,a.id,a.requires,a.visibleWhen.excludes,pack.story.receipts[offer.id]],
      ['agree',true,offer.id,offer.requires,offer.excludes,agreement.receipt]);
    assert.equal(offer.publicDisclosure,rule.recordId);
    if(method==='filed') {
      const step=pointer(p.resolution,pack),hint=pointer(p.evidenceRequired);
      assert.equal(step,rule.resolutions[offer.disclosureResolution]);
      assert.deepEqual([pointer(p.agreement),pointer(p.identity),pointer(p.requires),pointer(p.excludes),hint.text??hint],
        [agreement,true,[step.resultFact],offer.excludes,pack.story.choices[id].evidenceRequired]);
    } else assert.deepEqual(offer.requires,[(rule.followup??rule.publish).resultFact]);
  }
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
    assert.deepEqual([entity.at,entity.id,entity.u,entity.v,entity.kind,entity.visualKind],
      [a.at,point.id,point.u,point.v,point.dialogue?'person':'object',point.kind]);
    if(!p.worldRule) continue;
    const step=pointer(p.worldRule,pack);
    assert.deepEqual([pointer(p.at),pointer(p.target),pointer(p.cost),pointer(p.result),pointer(p.resultSource),
      p.excludes?pointer(p.excludes):[],a.requires,a.category],
      [step.at,step.target,step.cost,step.resultFact,step.resultSource,step.excludes,
        step.inputs.map(i=>i.fact),step.category]);
    assert.deepEqual([a.at,a.target,a.cost,a.grant,a.visibleWhen?.excludes??[]],
      [step.at,step.target,step.cost,step.resultFact,step.excludes]);
    assert.deepEqual([pointer(p.recordId),pointer(p.category),pointer(p.sourceAction),a.id,a.afterIdentity,a.visibleWhen.completedAction],
      [rule.recordId,step.category,step.sourceAction,step.sourceAction,step.requiresIdentity,step.requiresOpened?opening.id:undefined]);
    if(step.requiresOpened) assert.deepEqual([pointer(p.identity),pointer(p.opening)],[true,opening.id]);
    assert.equal(p.inputs.length,step.inputs.length);
    for(const [i,{actionId,fact,source}] of step.inputs.entries()) {
      const input=p.inputs[i];
      assert.deepEqual([input.actionId,pointer(input.requires),pointer(input.grant),pointer(input.source),originals.get(actionId).grant],
        [actionId,fact,fact,source,fact]);
      if(actionId.startsWith('ask:')) assert.deepEqual([pointer(input.identity),pointer(input.opening)],[true,opening.id]);
    }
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
      const v=engine.v03View(s);
      assert.deepEqual(view(v),view(ref.view()));
      assert.deepEqual(history(engine.reviewField(s)),history(ref.reviewField()));
      const candidateView=source.v03View(original);
      assert.deepEqual(progress(v),progress(candidateView));
      assert.deepEqual([s.evidence,s.verified===subject,s.history.some(h=>h.id===open)],
        [original.evidence,original.confirmed,original.confrontation.opened]);
      const receipt=s.consentReceipt;
      assert.deepEqual(original.confrontation.receipt,receipt&&{
        ...pack.story.receipts[receipt.offerId],recipientId:subject,consent:true,offerId:receipt.offerId,
        revision:receipt.revision,elapsed:receipt.elapsed});
      // S adds generic focus and closure. Every enabled candidate action must
      // still be offered at its own cost and entry, including both resolutions.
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
  for(const name of ['primary','alternate']) await walk(name,paths[name]);
  const opened=paths.primary.slice(0,paths.primary.indexOf(open)+1);
  // A completed follow-up can already close the refusal. Defer it to talk first.
  for(const r of w.refusals) {
    const prefix=opened.filter(id=>!r.excludes.includes(originals.get(id).grant));
    await walk('refusal',[...prefix,['raise',subject,r.id].join(':')]);
  }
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
