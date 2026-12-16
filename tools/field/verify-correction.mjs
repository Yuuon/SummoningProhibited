import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {references,cold,command} from './audit-readers.mjs';
import {expected,rounds,checkStep} from './browser-correction.mjs';
import {proof} from './browser-departure.mjs';
import {bind,registerForAdmission} from './build.mjs';
import {sha256} from './producer.mjs';
import {createSystemExploration} from '../../dist/system-exploration.mjs';
import {createV03Engine} from '../../dist/v03-engine.mjs';
import {buildV03Command} from '../../dist/v03-adapter.mjs';

const args=process.argv.slice(2);
const refs=await references(args);
const cases=refs.filter(c=>['unified-2','unified-3'].includes(c.binding.readerVersion));
assert.deepEqual(cases.map(c=>c.rowId),Object.keys(expected));
const ledger=JSON.parse(readFileSync(join(args[1],'docs/story-migration/ledger.json')));
const outline=readFileSync(join(args[1],ledger.outline.file),'utf8').split(/\r?\n/);
const lines={
  'triumph.r09':['AA9:AG9',88,'756f6f77765f39af99ea69e3bf77d6e19c15905dddce5d24ee4faf1d8017831e','public-correction'],
  'reform.r11':['AQ11:AW11',124,'a508dcb6c44a8b87239a4acc2b6995bfda6c6778fc24c797eddb3c68e4540231','public-correction'],
  'cult.r06':['BW6:CC6',187,'303301bd6cb4563498f39e4aae48da70e8b37e63be960bfa34b718d658f65be6','summoning-source'],
  'cult.r11':['BW11:CC11',192,'f5f7981fe1a759f4494eaac70c34f86a4c068fa6c157c73ae4bcb97e7745a09c','summoning-source'],
};
const rows=cases.map(({binding,rowId,category})=>({id:binding.caseId,binding,localPreview:true,roundOnly:true,
  round:{scriptId:rowId,category,weight:1,inventoryMode:'shared-field'}}));
const data=new Map(cases.map(c=>['/'+c.binding.path,c.bytes]));
const routes=new Map(cases.map(c=>[c.pack.id,{...expected[c.rowId],primary:c.routes.primary.map(c.lookup),
  alternate:c.routes.alternate.map(c.lookup)}]));
const samples=await rounds({rows,data:new Map(data),routes});
const totals={steps:0,cold:0,roomCold:0};
// Each engine numbers its verb table separately. Compare the full ordered choices.
const action=({fieldChoice:{order,...fieldChoice},...a})=>({...a,fieldChoice});
const view=v=>({...v,actions:v.actions.map(action)});
const history=v=>({...v,records:v.records.map(r=>({...r,action:action(r.action)}))});
const progress=({position,phase,revision,elapsed,evidence})=>[position,phase,revision,elapsed,evidence.map(e=>[e.id,e.kind])];

for(const c of cases) {
  const {rowId,binding,pack,map,candidate,originals,seed}=c;
  const [cells,line,hash,producer]=lines[rowId],paths=routes.get(pack.id);
  assert.deepEqual([map.cells,sha256(outline[line-1]),c.producer,binding.readerVersion,c.routes.alternate.join(' ')],
    [cells,hash,producer,paths.readerVersion,expected[rowId].alternate]);
  assert.deepEqual(bind(pack,map),binding);
  const {packs}=samples.find(r=>r.round.packs.has(pack.id)).round;
  assert.deepEqual(packs.get(pack.id),pack);
  const {world:w}=pack,{publicCorrection:correction,summoningSource:sourceRule,identityProof,negotiation:{offers:[offer]}}=w;
  const {id:subject,at}=w.entities.find(e=>e.summoned);
  const pointer=(path,o=candidate)=>path.slice(1).split('/').reduce((v,k)=>v[k],o);
  const [agree,send]=paths.primary.slice(-2),open='negotiate:'+subject;
  const proposal=originals.get(agree),agreement=pointer(map.agreements[offer.id]);
  assert.deepEqual(pointer(map.identity),{suspectId:subject,proof:identityProof,
    sources:identityProof.map(id=>w.facts.find(f=>f.id===id).source)});
  assert.deepEqual(w.facts.map(({identifies,...f})=>f),candidate.evidence);
  assert.deepEqual([pack.start,pack.settlement,pack.timeLimit],[candidate.start,candidate.settlement,candidate.timeLimit]);
  const {base,pointsPerUnit}=candidate.scoringPolicy;
  assert.deepEqual(pack.evaluation,{ordinary:base.other,optimal:base.optimal,parTime:candidate.parTime,timeWeight:pointsPerUnit,
    best:{basis:'voluntary',offer:offer.id,timeWeight:pointsPerUnit}});
  assert.deepEqual(candidate.fieldNegotiation.returnRule,{targetId:subject,position:at,actionId:originals.get(send).id});
  assert.deepEqual([originals.get('verify:'+subject).identify,originals.get(open).negotiation,proposal.negotiation,
    originals.get(send).negotiation],[true,'open','agree','return']);
  assert.deepEqual([proposal.id,proposal.requires,proposal.visibleWhen?.excludes??[],pack.story.receipts[offer.id]],
    [offer.id,offer.requires,offer.excludes,agreement.receipt]);
  assert.deepEqual([offer.publicCorrection,offer.summoningSource],[correction?.recordId,sourceRule?true:undefined]);
  for(const r of w.refusals) {
    const a=originals.get(['raise',subject,r.id].join(':'));
    assert.deepEqual([a.at,a.target,a.grant,a.requires??[],a.visibleWhen?.excludes??[],a.afterIdentity,a.visibleWhen?.completedAction],
      [r.at,r.target,r.claim,r.requires,r.excludes,r.afterIdentity,r.requiresOpened?originals.get(open).id:undefined]);
  }
  for(const [id,a] of originals) {
    const p=map.actions[id],point=pointer(p?map.layouts[a.target]:map.edges[id].hotspot);
    assert(point.actions.includes(a.id)&&candidate.hotspots[a.at??a.from].includes(point));
    assert.equal(pack.story.choices[id].label,a.label);
    if(p?.beats) assert.deepEqual(pointer(p.story,pack).lines.map(l=>[l.speaker,l.text]),pointer(p.beats));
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
      [step.at,step.target,step.cost,step.resultFact,step.resultSource??step.target,step.excludes,
        step.inputs.map(i=>i.fact),step.category??'inspect']);
    assert.deepEqual([a.at,a.target,a.cost,a.grant,a.visibleWhen?.excludes??[]],
      [step.at,step.target,step.cost,step.resultFact,step.excludes]);
    if(correction) assert.deepEqual([pointer(p.recordId),pointer(p.category)],[correction.recordId,step.category]);
    else assert.deepEqual([pointer(p.sourceAction),a.id],[step.sourceAction,step.sourceAction]);
    assert.equal(p.inputs.length,step.inputs.length);
    for(const [i,{actionId,fact,source}] of step.inputs.entries()) {
      const input=p.inputs[i];
      assert.deepEqual([input.actionId,pointer(input.requires),pointer(input.grant),pointer(input.source),originals.get(actionId).grant],
        [actionId,fact,fact,source,fact]);
    }
  }
  for(const t of w.fieldwork.topics) {
    const a=originals.get([t.kind,t.target,t.id].join(':'));
    assert.deepEqual([a.at,a.target,a.grant,a.requires??[],a.visibleWhen?.excludes,a.cost],
      [t.at,t.target,t.records[0],t.requires,t.hideWith,t.cost??1]);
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
      assert.deepEqual(progress(v),progress(source.v03View(original)));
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
      const result=source.v03Dispatch(original,command(source.v03View(original),origin.id,buildV03Command));
      const out=engine.v03Dispatch(s,cmd),old=ref.submit(cmd);
      assert(result.ok&&out.ok&&old.ok,id);
      assert.deepEqual(out.scene,old.scene);
      original=source.loadV03Save(JSON.stringify(result.state));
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
      assert.equal(!!engine.v03View(s).blockedResolution,last.event.facts.some(id=>offer.excludes.includes(id)));
      return;
    }
    const {breakdown,endingId,endingLabel,outcome,handoverSteps}=source.v03View(original).report;
    assert.deepEqual(outcome,agreement.outcome);
    assert.deepEqual(s.report,{score:breakdown.total,endingId,endingLabel,outcome,handoverSteps,
      returnAuthorization:{target:subject,kind:'voluntary',consent:true}});
    assert.equal(proof(JSON.parse(ref.raw).state),paths[name+'Hash']);
    console.log(rowId,name,s.revision,s.elapsed,s.report.score);
  }
  for(const name of ['primary','alternate']) await walk(name,paths[name]);
  const opened=paths.primary.slice(0,paths.primary.indexOf(open)+1);
  for(const r of w.refusals) await walk('refusal',[...opened,['raise',subject,r.id].join(':')]);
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
