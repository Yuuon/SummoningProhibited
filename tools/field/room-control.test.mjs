import test from 'node:test';
import assert from 'node:assert/strict';
import {roomSession} from '../../dist/run-session.mjs';
import {createRoomEngine} from '../../dist/run-engine.mjs';
import config from '../../dist/run-config.json' with {type:'json'};
import expedition from '../../dist/v04-expedition-case.mjs';
import {desireAccountRuntimePack as deed} from '../../dist/v04-desire-account-runtime-case.mjs';
import housing,{roomFieldControl} from '../../dist/v04-desire-justice-case.mjs';
import {reformPack} from '../../dist/v04-reform-case.mjs';
import lost,{roomFieldControl as lostControl} from '../../dist/v04-lost-case.mjs';

const {engine}=await roomSession(), cold=(await roomSession()).engine;
const writer='petition-writer', other='witch', send='return:'+writer;
const view=s=>engine.v03View(s);
const action=(s,id,source=engine)=>source.v03View(s).actions.find(a=>a.id===id);
function play(source,s,id) {
  const a=['launch','advance','resupply'].includes(id)?{type:'run',args:{},enabled:true}:action(s,id,source);
  assert(a?.enabled,id);
  const r=source.v03Dispatch(s,{revision:s.revision,actionId:id,type:a.type,args:a.args});
  assert(r.ok,id+' '+(r.reason?.text??''));
  const saved=(source===engine?cold:source).loadV03Save(JSON.stringify(r.state));
  assert.deepEqual(saved,r.state,id);
  return saved;
}
const step=play.bind(null,engine);
function launch(t,seed,ref='market-housing',source=engine) {
  // Only the room draw is fixed. All field rolls come from the drawn case seed.
  t.mock.method(crypto,'getRandomValues',a=>a.fill(seed),{times:1});
  const s=play(source,source.createV03Run(),'launch');
  assert.equal(s.plan.stages[0].caseRef,ref);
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

const traveler='lost-traveler', returnTraveler='return:'+traveler, voluntary='return-lost-traveler';
const engage='engage:'+traveler, roll='roll:'+traveler;
const identify=['read-route-notice','square-arch','inspect-arrival-fold','arch-square','square-station',
  'hear-guide','station-square','match-sole','match-cloth','confirm-traveler'];
const reserve=['hear-handoff','square-station','reserve-bunk'];
const prepare=[...identify,...reserve,'receive-guide','station-square'];
test('room registration covers exactly the visible people and leaves the standalone pack untouched',()=>{
  const people=Object.values(lost.hotspots).flat().filter(p=>p.mode==='visible'&&p.dialogue);
  assert.deepEqual(lostControl.participants.toSorted(),people.map(p=>p.id).sort());
  assert(!Object.hasOwn(lost,'fieldControl'));
});

function roomWithLost(pack) {
  return createRoomEngine(config,new Map([
    ['war-field',expedition],['market-deed',deed],['market-housing',{...housing,fieldControl:roomFieldControl}],
    ['reform-justice',reformPack('justice')],['lost-justice',pack],
  ]));
}

test('92 · pre-registration saves carry damage only on direct departure',t=>{
  const parent=roomWithLost(lost);
  const old=play.bind(null,parent);
  const between=['engage:'+writer,'roll:'+writer,'roll:'+writer,send].reduce(old,launch(t,92,'market-housing',parent));
  assert.equal(between.health,4);
  assert.equal(between.reports[0].breakdown.total,104);
  assert.deepEqual(cold.loadV03Save(JSON.stringify(between)),between);
  for(const supply of [false,true]) {
    const arrival=old(supply?old(between,'resupply'):between,'advance');
    assert.equal(arrival.plan.stages[1].caseRef,'lost-justice');
    assert.equal(arrival.health,supply?null:4);
    assert(!parent.v03View(arrival).actions.some(a=>a.fieldConfirmation));
    const saved=cold.loadV03Save(JSON.stringify(arrival));
    assert.deepEqual(saved,arrival);
    const read=step(saved,'read-route-notice');
    assert.deepEqual(read,old(arrival,'read-route-notice'));
    assert(!('control' in read.field)&&!('people' in read.field));
    const fake={...read,health:6};
    assert.equal(cold.loadV03Save(fake),null);
    reject(fake,'engage:'+traveler,traveler);
    const engaged=step(read,'engage:'+traveler);
    assert.equal(engaged.field.control.encounter.health,supply?6:4);
    const won=step(step(engaged,'roll:'+traveler),'roll:'+traveler);
    assert.equal(won.health,supply?4:2);
    assert.deepEqual(step(won,returnTraveler).reports[0],between.reports[0]);
  }
});

test('4 · every person present can engage, only a local victory permits manual return',t=>{
  const start=launch(t,4,'lost-justice');
  assert.equal(reject(start,returnTraveler,traveler),'returnBlocked');
  const station=step(step(start,'read-route-notice'),'square-station');
  assert(!action(station,'reserve-bunk')&&!action(station,'receive-guide'));
  const guide=fight(station,'lost-guide');
  for(const [id,other] of [['lost-guide',guide],['station-keeper',fight(station,'station-keeper')]]) {
    assert(view(station).hotspots.some(p=>p.id===id&&p.actions.includes('engage:'+id)));
    assert.equal(other.field.people[id],'controlled');
    assert.equal(reject(other,'return:'+id,id),'returnBlocked');
    assert.deepEqual(other.field.evidence,['route-notice']);
    assert.equal(reject(step(other,'station-square'),returnTraveler,traveler),'returnBlocked');
  }
  const recovered=fight(guide,'station-keeper');
  assert.equal(recovered.field.control.encounter.lastRoll.outcome,'recovered');
  assert.equal(recovered.field.position,lost.start);
  assert.deepEqual(recovered.field.control.receipts,guide.field.control.receipts);
  assert.equal(reject(recovered,returnTraveler,traveler),'returnBlocked');
  const won=fight(start,traveler);
  assert.equal(won.phase,'field');
  assert(!won.field.report&&!won.reports.length&&!won.field.confirmed&&!won.field.confrontation.receipt);
  assert.deepEqual(won.field.evidence,[]);
  assert(action(won,returnTraveler).requiresConfirmation);
  reject(won,voluntary,traveler);
  const done=step(won,returnTraveler),[report]=done.reports;
  assert.equal(done.phase,'between');
  assert.deepEqual(report.returnAuthorization,{target:traveler,kind:'controlled',consent:false,basisRevision:4});
  assert.equal(report.breakdown.baseTier,'other');
  assert.equal(report.breakdown.total,98);
  assert(!report.handoverSteps&&!report.outcome.quote&&!done.field.confirmed&&!done.field.confrontation.receipt);
  assert.deepEqual(done.field.evidence,[]);
  assert.doesNotMatch(JSON.stringify([report,view(done).description]),/同意|核实|向导|安置|接应|交接/);
  reject(done,returnTraveler,traveler);
});

test('4 · the original investigation, handoff and consent still earn the voluntary ending',t=>{
  const agreed=[...prepare,'show-handoff'].reduce(step,launch(t,4,'lost-justice'));
  assert(agreed.field.confirmed&&agreed.field.confrontation.receipt.consent&&!agreed.field.control);
  assert.deepEqual(view(agreed).actions.map(a=>a.id),[voluntary]);
  reject(agreed,returnTraveler,traveler);
  const [report]=step(agreed,voluntary).reports;
  assert.deepEqual(report.returnAuthorization,{target:traveler,kind:'voluntary',consent:true,basisRevision:16});
  assert.equal(report.breakdown.baseTier,'optimal');
  assert.equal(report.breakdown.total,90);
  assert(report.outcome.quote&&report.handoverSteps.some(s=>s.includes('向导入住')));
});

test('4 · deadline on the third roll grants no victory or return',t=>{
  let s=step(launch(t,4,'lost-justice'),'read-route-notice');
  while(s.field.elapsed<view(s).timeLimit-3) s=step(step(s,'square-arch'),'arch-square');
  const expired=fight(s,traveler);
  assert.equal(expired.field.phase,'failed');
  assert.equal(expired.field.history.at(-1).event.type,'exhausted');
  assert.deepEqual(expired.field.control.receipts,[]);
  assert(!expired.reports.length);
  reject(expired,returnTraveler,traveler);
});

test('preparation binds the subject to an authored action, its own fact and a lower whole hit count',()=>{
  const invalid=change=>assert.throws(()=>roomWithLost({...lost,fieldControl:{...lostControl,
    preparation:{...lostControl.preparation,...change}}}),/无效的现场制伏配置/);
  invalid({targetId:'lost-guide'});
  invalid({actionId:'station-square'});
  invalid({actionId:'reserve-bunk'});
  invalid({factId:'bunk-reserved'});
  invalid({actionId:'hear-guide',factId:'guide-witness'});
  invalid({actionId:'show-handoff',factId:'lost-consent'});
  invalid({health:2});
  for(const enemyHealth of [0,1,3,4,'2']) invalid({enemyHealth});
});

test('4 · only completed reception changes the first opening, still requiring rolls and manual return',t=>{
  const start=launch(t,4,'lost-justice'), identified=identify.reduce(step,start);
  const reserved=reserve.reduce(step,identified), received=step(reserved,'receive-guide');
  const before=step(received,'station-square'), plain={targetId:traveler};
  for(const s of [start,identified,step(reserved,'station-square')]) {
    assert.deepEqual(action(s,engage).args,plain);
    assert.equal(step(s,engage).field.control.encounter.enemyHealth,4);
  }
  for(const id of ['lost-guide','station-keeper']) {
    assert.deepEqual(action(received,'engage:'+id).args,{targetId:id});
    assert.equal(step(received,'engage:'+id).field.control.encounter.enemyHealth,4);
  }
  const afterGuide=fight(reserved,'lost-guide');
  const delayed=step(step(afterGuide,'receive-guide'),'station-square');
  assert.equal(action(delayed,engage).args.preparationRevision,afterGuide.field.revision+1);
  const second=step(delayed,engage);
  assert.deepEqual(second.field.control.encounter,{...afterGuide.field.control.encounter,
    enemyHealth:2,starts:2,lastRoll:null});
  const args={...plain,preparationRevision:received.field.revision};
  assert.deepEqual(action(before,engage),{...action(start,engage),args});
  assert(!before.field.control&&before.field.confirmed&&before.field.evidence.includes('guide-sheltered'));
  assert(!before.field.history.includes('show-handoff')&&!before.field.evidence.includes('lost-consent'));
  assert(action(before,'show-handoff').enabled&&!before.field.confrontation.receipt);
  for(const mutate of [f=>f.history.splice(-2,1),f=>f.evidence.pop(),f=>f.confirmed=false]) {
    const fake=structuredClone(before);
    mutate(fake.field);
    assert.deepEqual(action(fake,engage).args,plain);
    assert.equal(cold.loadV03Save(fake),null);
    reject(fake,engage,traveler);
  }
  const command={revision:before.revision,type:'interact',actionId:engage,args};
  for(const bad of [plain,{...args,preparationRevision:13},{...args,enemyHealth:0},{...args,targetId:'lost-guide'}])
    assert(!engine.v03Dispatch(before,{...command,args:bad}).ok);
  assert(!engine.v03Dispatch(before,{...command,replaying:true,args:plain}).ok);
  const revisited=step(step(before,'square-station'),'station-square');
  assert.deepEqual(action(revisited,engage).args,args);
  assert(!engine.v03Dispatch(revisited,command).ok);
  const opened=step(before,engage);
  assert(!engine.v03Dispatch(opened,command).ok);
  reject(opened,engage,traveler);
  assert.deepEqual(opened.field.control.encounter,{...step(start,engage).field.control.encounter,enemyHealth:2});
  assert.equal(opened.field.elapsed,before.field.elapsed);
  const miss=step(opened,roll);
  assert.deepEqual(miss.field.control.encounter.lastRoll,{attack:1,counter:4,outcome:'exchange'});
  assert.equal(miss.field.control.encounter.enemyHealth,2);
  reject(miss,returnTraveler,traveler);
  const won=step(miss,roll);
  assert.deepEqual(won.field.control.encounter.lastRoll,{attack:5,counter:null,outcome:'victory'});
  assert.equal(won.health,4);
  assert(!won.field.confrontation.receipt&&!won.field.report&&!won.reports.length);
  assert.deepEqual(won.field.evidence,before.field.evidence);
  reject(won,engage,traveler);
  reject(won,voluntary,traveler);
  const done=step(won,returnTraveler), [report]=done.reports;
  assert.deepEqual(report.returnAuthorization,{target:traveler,kind:'controlled',consent:false,basisRevision:18});
  assert.equal(report.breakdown.elapsed,18);
  assert.equal(report.breakdown.total,68);
  const next=step(done,'advance');
  assert(!next.field.control&&!next.field.evidence.includes('guide-sheltered'));
  assert.equal(next.health,4);
});

test('4 · finishing the handoff after recovery cannot prepare a rematch',t=>{
  const station=['read-route-notice','square-station'].reduce(step,launch(t,4,'lost-justice'));
  const recovered=fight(step(fight(station,'lost-guide'),'station-square'),traveler);
  assert.equal(recovered.field.control.encounter.lastRoll.outcome,'recovered');
  assert.equal(recovered.field.control.remaining[traveler],2);
  const late=prepare.slice(1).reduce(step,recovered);
  assert.deepEqual(action(late,engage).args,{targetId:traveler});
  const retry=step(late,engage);
  assert.deepEqual(retry.field.control.encounter,{...recovered.field.control.encounter,starts:3,lastRoll:null});
});

test('4 · exact old opening replays through filing, a pre-fight save uses the new rule live',t=>{
  const parent=roomWithLost({...lost,fieldControl:{participants:lostControl.participants}});
  const old=play.bind(null,parent);
  const before=prepare.reduce(old,launch(t,4,'lost-justice',parent));
  const read=s=>cold.loadV03Save(JSON.stringify(s));
  assert.deepEqual(read(before),before);
  const fresh=step(read(before),engage), original=old(before,engage);
  assert.equal(fresh.field.control.encounter.enemyHealth,2);
  assert.equal(original.field.control.encounter.enemyHealth,4);
  let s=original;
  for(const id of [roll,roll,roll,returnTraveler]) {
    assert.deepEqual(read(s),s);
    const continued=step(read(s),id);
    s=old(s,id);
    assert.deepEqual(continued,s);
  }
  assert.deepEqual(read(s),s);
  assert.equal(s.reports[0].breakdown.total,66);
  for(const [source,mutate] of [
    [fresh,x=>delete x.history.at(-1).args.preparationRevision],
    [fresh,x=>x.history.at(-1).args.preparationRevision--],
    [fresh,x=>x.history.at(-1).extra=true],
    [fresh,x=>x.field.control.encounter.enemyHealth=4],
    [original,x=>x.history.at(-1).args.preparationRevision=14],
    [original,x=>x.history.at(-1).args.extra=true],
    [original,x=>x.history.at(-1).extra=true],
    [s,x=>x.reports[0].breakdown.total++],
  ]) {
    const fake=structuredClone(source);
    mutate(fake);
    assert.equal(read(fake),null);
  }
});
