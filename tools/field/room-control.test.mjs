import test from 'node:test';
import assert from 'node:assert/strict';
import {roomSession} from '../../dist/run-session.mjs';

const {engine}=await roomSession(), cold=(await roomSession()).engine;
const writer='petition-writer', other='witch', send='return:'+writer;
const view=s=>engine.v03View(s);
const action=(s,id)=>view(s).actions.find(a=>a.id===id);
function step(s,id) {
  const a=['launch','advance'].includes(id)?{type:'run',args:{},enabled:true}:action(s,id);
  assert(a?.enabled,id);
  const r=engine.v03Dispatch(s,{revision:s.revision,actionId:id,type:a.type,args:a.args});
  assert(r.ok,id+' '+(r.reason?.text??''));
  const saved=cold.loadV03Save(JSON.stringify(r.state));
  assert.deepEqual(saved,r.state,id);
  return saved;
}
function launch(t,seed) {
  // Only the room draw is fixed. All field rolls come from the drawn case seed.
  t.mock.method(crypto,'getRandomValues',a=>a.fill(seed),{times:1});
  const s=step(engine.createV03Run(),'launch');
  assert.equal(s.plan.stages[0].caseRef,'market-housing');
  return s;
}
function reject(s,actionId=send,targetId=writer,revision=s.revision) {
  const before=JSON.stringify(s);
  const r=engine.v03Dispatch(s,{type:'interact',actionId,args:{targetId},revision});
  assert.equal(r.ok,false,actionId);
  assert.equal(JSON.stringify(r.state),before);
  return r.reason.code;
}
function fight(s,id) {
  s=step(s,'engage:'+id);
  while(s.field.control.active) {
    assert.deepEqual(view(s).actions.map(a=>a.id),['roll:'+id]);
    s=step(s,'roll:'+id);
  }
  return s;
}

test('6 · only a real victory authorizes a separate return, replay and direct advance',t=>{
  const start=launch(t,6);
  assert.equal(reject(start),'returnBlocked');
  reject(start,'roll:'+writer);
  const engaged=step(start,'engage:'+writer);
  reject(engaged,'roll:'+writer,other);
  reject(engaged,'engage:'+other,other);
  reject(engaged,'read-petitions');
  const first=step(engaged,'roll:'+writer);
  reject(first);
  reject(first,'roll:'+writer,writer,engaged.revision);
  const won=step(step(first,'roll:'+writer),'roll:'+writer);
  const f=won.field;
  assert.deepEqual(f.history.slice(1).map(({event:e})=>[e.attack,e.counter,e.outcome]),
    [[1,4,'exchange'],[5,3,'exchange'],[5,null,'victory']]);
  assert.deepEqual(f.control.receipts,[{target:writer,at:f.position,revision:4}]);
  assert.equal(cold.reviewField(won).records.filter(r=>r.action.id==='roll:'+writer&&r.feedback.length).length,3);
  assert(!f.confirmed&&!f.confrontation.receipt&&!f.evidence.length&&!f.report&&!won.reports.length);
  reject(won,send,other);
  reject(won,'return-writer');
  reject(won,'engage:'+writer);
  reject(step(step(won,'read-petitions'),'market-lodging'));
  reject(step(won,'engage:'+other));
  for(const change of [x=>x.control.receipts[0].revision--,x=>x.history.at(-1).event.attack++,
    x=>x.control.encounter.rng++,x=>x.elapsed++,x=>x.position='DJ02']) {
    const fake=structuredClone(won);
    change(fake.field);
    assert.equal(cold.loadV03Save(fake),null);
    reject(fake);
  }
  reject({...start,field:f});
  const done=step(won,send),[report]=done.reports;
  assert.equal(done.phase,'between');
  assert.deepEqual(report.returnAuthorization,{target:writer,kind:'controlled',consent:false,basisRevision:4});
  assert.deepEqual(done.field.report,report);
  assert.equal(report.breakdown.baseTier,'other');
  assert.equal(report.breakdown.total,102);
  assert(!report.handoverSteps&&!report.outcome.quote&&!done.field.confirmed&&!done.field.evidence.length);
  assert.doesNotMatch(JSON.stringify([report,view(done).description]),/本人同意|住客|留住|停催/);
  reject(done);
  const next=step(done,'advance');
  assert.equal(next.index,1);
  assert.deepEqual(next.reports,[report]);
  assert(!next.field.control);
  assert.deepEqual(next.plan,start.plan);
});

test('6 · same public choices and rolls for a bystander, rejection only on submission',t=>{
  const start=launch(t,6);
  const choices=(s,id)=>view(s).actions.filter(a=>a.target===id&&(a.fieldConfirmation||a.fieldReturn))
    .map(({target,args,id,...choice})=>choice);
  assert.deepEqual(choices(start,writer),choices(start,other));
  const wrong=fight(start,other),right=fight(start,writer);
  assert.deepEqual(wrong.field.control.encounter,right.field.control.encounter);
  assert.deepEqual(choices(wrong,other),choices(right,writer));
  assert.equal(reject(wrong,'return:'+other,other),'wrongRecipient');
  assert.equal(reject(wrong),'returnBlocked');
  assert(!wrong.field.confirmed&&!wrong.field.confrontation.receipt&&!wrong.reports.length);
});

test('11 · recovery grants no proof and a retry keeps real damage',t=>{
  const lost=fight(launch(t,11),writer),f=lost.field;
  assert.equal(f.control.encounter.lastRoll.outcome,'recovered');
  assert.equal(f.elapsed,11);
  assert.equal(f.control.encounter.health,3);
  assert.deepEqual(f.control.receipts,[]);
  assert(!f.report&&!f.confirmed&&!f.evidence.length);
  assert.equal(reject(lost),'returnBlocked');
  const retry=step(lost,'engage:'+writer);
  assert.equal(retry.field.control.encounter.enemyHealth,2);
  reject(retry);
});

test('6 · reaching the deadline prevents the winning roll',t=>{
  let s=step(launch(t,6),'read-petitions');
  while(s.field.elapsed<view(s).timeLimit-3) s=step(step(s,'market-lodging'),'lodging-market');
  const expired=fight(s,writer);
  assert.equal(expired.field.phase,'failed');
  assert.equal(expired.field.history.at(-1).event.type,'exhausted');
  assert.deepEqual(expired.field.control.receipts,[]);
  assert(!expired.reports.length);
  reject(expired);
});

for(const transfer of [false,true]) test('voluntary · '+(transfer?'transfer':'shelter'),t=>{
  const path=['read-petitions','market-lodging','read-lodging-book','read-arrears-notice','lodging-market',
    'market-rent-office','read-delivery-book',...(transfer?['read-head-lease','verify-surety']:[]),
    'rent-office-market','match-hand','match-clip','confirm-identity','hear-protection',
    ...transfer?['market-rent-office','prepare-transfer','register-transfer','rent-office-market','show-transfer-receipt']:
      ['market-lodging','reserve-shelter','check-in-lodgers','lodging-market','show-shelter-receipt']];
  const agreed=path.reduce(step,launch(t,6));
  assert(agreed.field.confirmed&&agreed.field.confrontation.receipt.consent&&!agreed.reports.length);
  assert.deepEqual(view(agreed).actions.map(a=>a.id),['return-writer']);
  reject(agreed);
  const done=step(agreed,'return-writer'),[report]=done.reports;
  assert.deepEqual(report.returnAuthorization,{target:writer,kind:'voluntary',consent:true,basisRevision:agreed.field.revision});
  assert.equal(report.breakdown.baseTier,transfer?'optimal':'other');
  assert.equal(report.breakdown.total,transfer?88:70);
  assert(report.handoverSteps.length&&report.outcome.quote);
  assert.deepEqual(step(done,'advance').reports,[report]);
});
