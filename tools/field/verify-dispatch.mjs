import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {references,cold,command} from './audit-readers.mjs';
import {expected,rounds,checkStep} from './browser-dispatch.mjs';
import {proof} from './browser-departure.mjs';
import {bind,registerForAdmission} from './build.mjs';
import {sha256} from './producer.mjs';
import {createSystemExploration} from '../../dist/system-exploration.mjs';
import {createV03Engine} from '../../dist/v03-engine.mjs';
import {buildV03Command} from '../../dist/v03-adapter.mjs';

const args=process.argv.slice(2);
const refs=await references(args);
const cases=refs.filter(c=>['unified-9','unified-32'].includes(c.binding.readerVersion));
assert.deepEqual(cases.map(c=>c.rowId),Object.keys(expected));
// references pins the ledger, outline, cells, original candidates and both source maps.
const ledger=JSON.parse(readFileSync(join(args[1],'docs/story-migration/ledger.json')));
const outline=readFileSync(join(args[1],ledger.outline.file),'utf8').split(/\r?\n/);
const lines={
  'despair.r09':['AI9:AO9',105,'f150e0b53e6312ccca5e6dfa68ab6ad5e8d990b46bed5cd8e2014c21b479acd9'],
  'cult.r04':['BW4:CC4',185,'b5889de24952763918c4d48ad19fd8c99636bbb6aecf5696b0cc0bb16cc5fe91'],
};
const rows=cases.map(({binding,rowId,category})=>({id:binding.caseId,binding,localPreview:true,roundOnly:true,
  round:{scriptId:rowId,category,weight:1,inventoryMode:'shared-field'}}));
const data=new Map(cases.map(c=>['/'+c.binding.path,c.bytes]));
const routes=new Map(cases.map(c=>[c.pack.id,{...expected[c.rowId],primary:c.routes.primary.map(c.lookup),
  alternate:c.routes.alternate.map(c.lookup),revisit:expected[c.rowId].revisit.split(' ').map(c.lookup)}]));
const samples=await rounds({rows,data:new Map(data),routes});
const {packs}=samples[0].round;
const totals={steps:0,cold:0,roomCold:0};
// The two verb tables number categories differently. Preserve the actual displayed sequence.
const action=({fieldChoice:{order,...fieldChoice},...a})=>({...a,fieldChoice});
const view=v=>({...v,actions:v.actions.map(action)});
const history=v=>({...v,records:v.records.map(r=>({...r,action:action(r.action)}))});
const progress=({position,phase,revision,elapsed,evidence})=>[position,phase,revision,elapsed,evidence.map(e=>[e.id,e.kind])];

for(const c of cases) {
  const {rowId,binding,pack,map,candidate,originals,seed}=c;
  const [cells,line,hash]=lines[rowId],paths=routes.get(pack.id);
  assert.deepEqual([map.cells,sha256(outline[line-1]),binding.readerVersion,c.routes.alternate.join(' ')],
    [cells,hash,paths.readerVersion,expected[rowId].alternate]);
  assert.deepEqual(bind(pack,map),binding);
  const {world:w}=pack,{localHandoff:h,identityProof,refusals:[refusal]}=w;
  const {at,subject,hotspot,dispatchAt,complete}=h;
  const pointer=path=>path.slice(1).split('/').reduce((o,k)=>o[k],candidate);
  const m=map.localHandoff,hand=pointer(m.complete),target=dispatchAt?subject:hotspot;
  const open=originals.get('negotiate:'+subject),raise=['raise',subject,refusal.id].join(':');
  const refuse=originals.get(raise),finish=['completeHandoff',target,h.id].join(':');
  const [agree,send]=paths.primary.slice(-2),offer=originals.get(agree);
  assert.deepEqual(pointer(map.identity),{suspectId:subject,proof:identityProof,
    sources:identityProof.map(id=>w.facts.find(f=>f.id===id).source)});
  assert.deepEqual(w.facts.map(({identifies,...f})=>f),candidate.evidence);
  assert.equal(pack.timeLimit,candidate.timeLimit);
  assert.deepEqual(candidate.fieldNegotiation.returnRule,{targetId:subject,position:at,actionId:originals.get(send).id});
  assert.deepEqual([hand,pointer(m.hotspot).id,hand.at,hand.target,hand.cost,hand.grant,hand.requires,hand.visibleWhen.excludes],
    [originals.get(finish),hotspot,at,target,complete.cost,complete.fact,complete.requires,complete.excludes]);
  assert.deepEqual([hand.afterIdentity,hand.visibleWhen.completedAction],dispatchAt?[true,open.id]:[undefined,undefined]);
  assert.deepEqual([refuse.grant,refuse.requires??[],refuse.visibleWhen.excludes,refuse.afterIdentity,refuse.visibleWhen.completedAction],
    [refusal.claim,refusal.requires,refusal.excludes,true,open.id]);
  assert.deepEqual([offer.requires,offer.visibleWhen.excludes],[[complete.fact],complete.excludes]);
  assert.deepEqual(pack.story.receipts[offer.id],candidate.fieldNegotiation.agreements[offer.id].receipt);
  for(const [i,{actionId,fact}] of h.evidenceInputs.entries()) {
    const p=m.evidenceInputs[i],a=originals.get(actionId);
    assert.deepEqual([p.actionId,pointer(p.at),pointer(p.target),pointer(p.source),pointer(p.grant),pointer(p.requires)],
      [actionId,a.at,a.target,a.target,fact,fact]);
    assert.deepEqual([a.grant,a.requires??[],a.visibleWhen.excludes],[fact,[],complete.excludes]);
  }
  if(dispatchAt) {
    const d=m.dispatch,ready=pointer(m.ready);
    assert.deepEqual(ready,originals.get(['readyCollaborator',hotspot,h.id].join(':')));
    assert.deepEqual([pointer(d.action),pointer(d.at),pointer(d.hotspot),pointer(d.cost),pointer(d.destination).id,
      pointer(d.returnSite),pointer(d.arrivalFact),pointer(d.arrival).id,pointer(m.readyRequires),ready.requires??[],ready.visibleWhen.excludes],
      [ready.id,dispatchAt,hotspot,h.ready.cost,at,at,h.ready.fact,h.ready.fact,h.ready.fact,h.ready.requires,h.ready.excludes]);
  } else {
    assert.deepEqual([pointer(m.receiverInput),pointer(m.result).id],[h.receiverInput,complete.fact]);
    const sources=h.evidenceInputs.map(r=>originals.get(r.actionId));
    assert.equal(new Set([hotspot,subject,...sources.map(a=>a.target)]).size,5);
    assert.deepEqual([sources[2].at,sources[2].grant],[at,h.receiverInput]);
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
      assert.deepEqual([s.position,a.cost],[origin.at??origin.from,origin.cost]);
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
      checkStep(w,next,entry,s);
      s=next;
      compare();
      totals.steps++;
      totals.cold++;
    }
    if(name==='refusal') {
      assert(s.evidence.includes(refusal.claim)&&!s.consentReceipt&&!s.localHandoffState.complete);
      assert(!engine.v03View(s).actions.some(a=>[finish,agree,send].includes(a.id)));
      return;
    }
    const {breakdown,endingId,endingLabel,outcome,handoverSteps}=source.v03View(original).report;
    assert.deepEqual(s.report,{score:breakdown.total,endingId,endingLabel,outcome,handoverSteps,
      returnAuthorization:{target:subject,kind:'voluntary',consent:true}});
    assert.equal(proof(JSON.parse(ref.raw).state),paths[name+'Hash']);
    console.log(rowId,name,s.revision,s.elapsed,s.report.score);
  }
  for(const {name} of samples) await walk(name,paths[name]);
  const leads=refusal.requires.map(f=>c.lookup(candidate.actions.find(a=>a.grant===f).id));
  await walk('refusal',[...leads,...paths.primary.filter(id=>id.startsWith('move:')||identityProof.includes(originals.get(id).grant)||
    id==='verify:'+subject||id==='negotiate:'+subject),raise]);
}

// Reopen the two-case room after every choice, including settlement and home.
for(const {round:{engine:room},name,checks} of samples) {
  let state=room.createV03Run();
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
    assert.deepEqual(state.reports[i].outcome,state.field.report.outcome);
  }
  const {reports}=state;
  await run('home');
  assert.deepEqual([state.phase,state.field,state.lastSettlement.finished,state.lastSettlement.reports],['room',null,true,reports]);
}
console.log(totals);
