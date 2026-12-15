import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {references,cold,command} from './audit-readers.mjs';
import {expected,rounds,checkStep} from './browser-escort.mjs';
import {proof} from './browser-departure.mjs';
import {bind,registerForAdmission} from './build.mjs';
import {sha256} from './producer.mjs';
import {createSystemExploration} from '../../dist/system-exploration.mjs';
import {createV03Engine} from '../../dist/v03-engine.mjs';
import {buildV03Command} from '../../dist/v03-adapter.mjs';

const args=process.argv.slice(2);
const refs=await references(args);
const cases=refs.filter(c=>['unified-14','unified-27'].includes(c.binding.readerVersion));
assert.deepEqual(cases.map(c=>c.rowId),Object.keys(expected));
const ledger=JSON.parse(readFileSync(join(args[1],'docs/story-migration/ledger.json')));
const outline=readFileSync(join(args[1],ledger.outline.file),'utf8').split(/\r?\n/);
const lines={
  'despair.r08':['AI8:AO8',104,'177fd2139fe4f961d89feba3dc05ef6d521d9050b05b134475d75945fcaaff1f','escorted-review'],
  'pursuit.r04':['DC4:DI4',245,'7ed66889034efbeaf82d9dffd86bd00cdb959923586f7c09ad702301aefa2c73','release-handoff'],
};
const revisit={
  'despair.r08':'do-guide do-id-a go-0-2 go-2-0 go-0-1 do-mark go-1-2 do-verify go-2-1 go-1-2 do-id-b identify open do-evacuate go-2-0 go-0-2 agree send',
  'pursuit.r04':'go-0-1 do-local go-1-0 do-clear do-id-a go-0-2 do-rescue do-safe go-2-0 go-0-2 do-id-b identify open agree send',
};
const rows=cases.map(({binding,rowId,category})=>({id:binding.caseId,binding,localPreview:true,roundOnly:true,
  round:{scriptId:rowId,category,weight:1,inventoryMode:'shared-field'}}));
const data=new Map(cases.map(c=>['/'+c.binding.path,c.bytes]));
const routes=new Map(cases.map(c=>[c.pack.id,{...expected[c.rowId],primary:c.routes.primary.map(c.lookup),
  alternate:c.routes.alternate.map(c.lookup)}]));
const samples=await rounds({rows,data:new Map(data),routes});
const {packs}=samples[0].round;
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
  const {world:w}=pack,{localHandoff:h,identityProof,refusals:[refusal],negotiation:{offers:[offer]}}=w;
  const {at,subject,hotspot,complete,reviewBasis:b}=h,m=map.localHandoff;
  const pointer=(path,o=candidate)=>path.slice(1).split('/').reduce((v,k)=>v[k],o);
  const [agree,send]=paths.primary.slice(-2),open=originals.get('negotiate:'+subject);
  const hand=pointer(m.complete),refuse=originals.get(['raise',subject,refusal.id].join(':'));
  assert.deepEqual(pointer(map.identity),{suspectId:subject,proof:identityProof,
    sources:identityProof.map(id=>w.facts.find(f=>f.id===id).source)});
  assert.deepEqual(w.facts.map(({identifies,...f})=>f),candidate.evidence);
  assert.equal(pack.timeLimit,candidate.timeLimit);
  assert.deepEqual(candidate.fieldNegotiation.returnRule,{targetId:subject,position:at,actionId:originals.get(send).id});
  assert.deepEqual([hand,pointer(m.hotspot).id,pointer(m.result).id,hand.at,hand.target,hand.cost,hand.grant,
    hand.requires,hand.visibleWhen.excludes,hand.afterIdentity,hand.visibleWhen.completedAction],
    [originals.get(['completeHandoff',hotspot,h.id].join(':')),hotspot,complete.fact,at,hotspot,complete.cost,
      complete.fact,complete.requires,complete.excludes,b?true:undefined,b?open.id:undefined]);
  assert.deepEqual([refuse.grant,refuse.requires??[],refuse.visibleWhen.excludes,refuse.afterIdentity,refuse.visibleWhen.completedAction],
    [refusal.claim,refusal.requires,refusal.excludes,true,open.id]);
  assert.deepEqual([offer.localHandoff,offer.requires,offer.excludes,originals.get(agree).requires,originals.get(agree).visibleWhen.excludes],
    [h.id,[complete.fact],complete.excludes,offer.requires,offer.excludes]);
  assert.deepEqual(pack.story.receipts[offer.id],candidate.fieldNegotiation.agreements[originals.get(agree).id].receipt);
  for(const [id,a] of originals) {
    const point=pointer(map.layouts[a.target??a.id]),p=map.actions[id];
    assert(point.actions.includes(a.id)&&candidate.hotspots[a.at??a.from].includes(point));
    assert.equal(pack.story.choices[id].label,a.label);
    if(p?.beats) assert.deepEqual(pointer(p.story,pack).lines.map(l=>[l.speaker,l.text]),pointer(p.beats));
    if(!p) {
      const {from,to,cost}=w.links.find(l=>l.id===a.id);
      assert.deepEqual([from,to,cost],[a.from,a.to,a.cost]);
    }
  }
  for(const t of w.fieldwork.topics) {
    const a=originals.get([t.kind,t.target,t.id].join(':'));
    assert.deepEqual([a.at,a.target,a.grant,a.requires??[],a.visibleWhen?.excludes,a.cost],
      [t.at,t.target,t.records[0],t.requires,t.hideWith,t.cost??1]);
  }
  function checkSource(p,{actionId,fact}) {
    const a=originals.get(actionId);
    assert.deepEqual([pointer(p.at),pointer(p.target),pointer(p.source),pointer(p.grant),pointer(p.requires)],
      [a.at,a.target,a.target,a.grant,fact]);
    assert.equal(a.grant,fact);
  }
  if(b) {
    const {escort:e,inputs,conclusion,completion}=b,{escort:p}=m.reviewBasis;
    for(const [i,r] of inputs.entries()) checkSource(m.reviewBasis.inputs[i],r);
    checkSource(m.reviewBasis.conclusion,conclusion);
    assert.deepEqual([pointer(p.actor).id,pointer(p.source),pointer(p.invite),pointer(p.requiredAt),pointer(p.requires),
      pointer(p.excludes),pointer(p.completion),pointer(m.reviewBasis.completion),completion.sourceAction,e.completion],
      [e.actor,e.actor,originals.get(e.invite),originals.get(e.requiredAt),inputs[0].fact,
        complete.excludes,pointer(m.resultBeat),hand,hand.id,h.id]);
    for(const [id,{escort:r}] of Object.entries(map.edges)) {
      const {from,to}=originals.get(id);
      assert.deepEqual([pointer(r.actor).id,pointer(r.invite),pointer(r.from),pointer(r.to),pointer(r.worldRule,pack)],
        [e.actor,pointer(p.invite),from,to,{id:originals.get(id).id,moves:[{actor:e.actor,from,to,escort:true,
          requires:[inputs[0].fact],excludes:[conclusion.fact,...complete.excludes]}]}]);
    }
  } else {
    const [release]=w.obligations,p=m.releaseInput,a=pointer(p.action),lead=pointer(p.investigation);
    for(const [i,r] of h.evidenceInputs.entries()) checkSource(m.evidenceInputs[i],r);
    assert.deepEqual([pointer(p.relation),offer.obligation,pointer(p.prerequisite),pointer(p.source),a.requires,a.grant,
      a.at,a.target,a.cost,a.visibleWhen.excludes,release.requiresIdentity,release.requiresOpened,release.scope],
      [release.relationId,release.relationId,lead.grant,lead.target,release.requires,h.releaseInput,
        release.at,release.target,release.cost,release.excludes,false,false,'mistaken-association']);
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
      assert(s.evidence.includes(refusal.claim)&&!s.consentReceipt&&!s.localHandoffState.complete);
      assert(!engine.v03View(s).actions.some(a=>[c.lookup(hand.id),agree,send].includes(a.id)));
      return;
    }
    const {breakdown,endingId,endingLabel,outcome,handoverSteps}=source.v03View(original).report;
    assert.deepEqual(s.report,{score:breakdown.total,endingId,endingLabel,outcome,handoverSteps,
      returnAuthorization:{target:subject,kind:'voluntary',consent:true}});
    if(name!=='revisit') assert.equal(proof(JSON.parse(ref.raw).state),paths[name+'Hash']);
    console.log(rowId,name,s.revision,s.elapsed,s.report.score);
  }
  for(const {name} of samples) await walk(name,paths[name]);
  await walk('revisit',revisit[rowId].split(' ').map(c.lookup));
  const opened=paths.alternate.indexOf(c.lookup(open.id));
  await walk('refusal',[...paths.alternate.slice(0,opened+1),c.lookup(refuse.id)]);
}

// Continue from a newly registered room after each action, including settlement and home.
for(const {round:{engine,config},name,checks} of samples) {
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
