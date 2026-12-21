import test from 'node:test';
import assert from 'node:assert/strict';
import {roomSession} from '../../dist/run-session.mjs';
import {createRoomEngine} from '../../dist/run-engine.mjs';
import {adaptV03View,buildV03Command} from '../../dist/v03-adapter.mjs';
import {fieldOptions} from '../../dist/field-actions.mjs';
import config from '../../dist/run-config.json' with {type:'json'};
import expedition from '../../dist/v04-expedition-case.mjs';
import {desireAccountRuntimePack as deed,roomFieldControl} from '../../dist/v04-desire-account-runtime-case.mjs';
import housing,{roomFieldControl as housingControl} from '../../dist/v04-desire-justice-case.mjs';
import {reformPack} from '../../dist/v04-reform-case.mjs';
import lost,{roomFieldControl as lostControl} from '../../dist/v04-lost-case.mjs';

const {engine}=await roomSession(), cold=(await roomSession()).engine;
function room(pack) {
  return createRoomEngine(config,new Map([
    ['war-field',expedition],['market-deed',pack],['market-housing',{...housing,fieldControl:housingControl}],
    ['reform-justice',reformPack('justice')],['lost-justice',{...lost,fieldControl:lostControl}],
  ]));
}
const parent=room(deed);
const view=s=>engine.v03View(s);
const action=(s,id)=>view(s).actions.find(a=>a.id===id);
const point=(s,id)=>view(s).hotspots.find(p=>p.id===id);
const engage='engage:hero', roll='roll:hero', send='return-hero';
const market=['market-broker','ask-clerk','read-ledger','broker-market','show-contract'];
const broker=[...market,'market-broker'];
const identify=['compare-archive','read-wrist','market-clinic','check-clinic','clinic-market','confirm-identity'];
const two=['verify-receipt','check-seal','broker-market',...identify,'invite-parties','hear-offer','agree-price','settle-two'];
const one=['market-broker','ask-clerk','broker-market',...identify,'show-contract','invite-parties','hear-offer','settle-one'];

function reload(s) {
  const saved=cold.loadV03Save(JSON.stringify(s));
  assert.deepEqual(saved,s);
  return saved;
}
function play(source,s,id) {
  const a=['launch','advance'].includes(id)?{type:'run',args:{},enabled:true}:source.v03View(s).actions.find(a=>a.id===id);
  assert(a?.enabled,id);
  const result=source.v03Dispatch(s,{revision:s.revision,actionId:id,type:a.type,args:a.args});
  assert(result.ok,id+' '+(result.reason?.text??''));
  return result.state;
}
const step=(s,id)=>reload(play(engine,s,id));
function launch(t,seed,source=engine) {
  // Fix only the room draw. No encounter state or field seed is supplied.
  t.mock.method(crypto,'getRandomValues',a=>a.fill(seed),{times:1});
  const s=play(source,source.createV03Run(),'launch');
  assert.equal(s.plan.stages[0].caseRef,'market-deed');
  return reload(s);
}
function reject(s,actionId,args={targetId:'hero'},revision=s.revision) {
  const before=JSON.stringify(s);
  const r=engine.v03Dispatch(s,{revision,type:'interact',actionId,args});
  assert.equal(r.ok,false,actionId);
  assert.equal(JSON.stringify(r.state),before);
}
function noReturn(s) {
  assert(!view(s).actions.some(a=>a.fieldReturn||a.id.startsWith('return:')||a.id===send));
  assert(!view(s).confrontation.returnGate&&!s.field.confrontation.exchange&&!s.field.report&&!s.reports.length);
  assert(!view(s).evidence.some(e=>e.id==='scale-exchange'));
  assert.deepEqual(s.field.objectHolders,{'held-contract':'hero'});
  reject(s,'return:hero');
  reject(s,send);
}
function commandAt(s,hotspot,id) {
  const raw=view(s), ui=adaptV03View(raw), p=ui.authoredHotspots.find(p=>p.id===hotspot);
  const records=cold.reviewField(s).records.filter(r=>r.position===s.field.position);
  const options=fieldOptions(p,ui.actions.filter(a=>p.actions.includes(a.id)),records);
  const live=options.find(a=>a.id===id&&a.status==='execute');
  assert(live?.fieldConfirmation||live?.fieldReturn);
  return buildV03Command(raw,live);
}

test('the room rejects missing, duplicate, split or misdirected bindings',()=>{
  assert(!('fieldControl' in deed));
  function invalid(change) {
    const fieldControl=structuredClone(roomFieldControl);
    change(fieldControl);
    assert.throws(()=>room({...deed,fieldControl}),/无效的现场制伏配置/);
  }
  invalid(c=>c.bindings.pop());
  invalid(c=>c.bindings.push(c.bindings[0]));
  invalid(c=>c.bindings[1].hotspot='ledger');
  invalid(c=>c.bindings[1].at='clinic');
  invalid(c=>{
    c.bindings[1].id='accompanying-hero';
    c.participants.push(c.bindings[1].id);
  });
  invalid(c=>c.controlledReturn=true);
});

test('live field points only, including bystanders and the two locations of one actor',t=>{
  const start=launch(t,12);
  assert(!point(start,'hero')&&!point(start,'contract')&&!action(start,engage));
  assert.equal(view(start).identity.suspectId,null);
  noReturn(start);
  const counter=step(start,'market-broker');
  assert(!point(counter,'accompanying-hero')&&!action(counter,engage));
  const home=step(start,'market-witch'), street=market.reduce(step,start);
  for(const [s,id,spot] of [[start,'weigher','scale'],[home,'witch','witch'],[counter,'clerk','clerk'],
    [step(street,'market-clinic'),'medic','medic']]) {
    const cmd=commandAt(s,spot,'engage:'+id);
    assert.equal(cmd.args.targetId,id);
    const won=[cmd.actionId,'roll:'+id,'roll:'+id].reduce(step,s);
    assert.deepEqual(won.field.control.receipts,[{target:id,at:s.field.position,revision:won.field.revision}]);
    assert.deepEqual(won.field.evidence,s.field.evidence);
    assert(!won.field.confirmed&&!action(won,cmd.actionId));
    noReturn(won);
  }
  assert.equal(point(street,'hero').label,'外来者');
  const here=commandAt(street,'hero',engage);
  const there=step(street,'market-broker'), away=commandAt(there,'accompanying-hero',engage);
  assert.deepEqual(here.args,{targetId:'hero',at:'market',hotspotId:'hero'});
  assert.deepEqual(away.args,{targetId:'hero',at:'broker',hotspotId:'accompanying-hero'});
  reject(start,engage,here.args);
  reject(counter,engage,away.args);
  reject(there,engage,here.args);
  reject(there,engage,{...away.args,at:'market'});
  reject(there,engage,{...away.args,hotspotId:'hero'});
  reject(there,engage,{...away.args,targetId:'clerk'});
  reject(there,engage);
  const left=step(there,'broker-witch');
  assert.equal(left.field.actorPositions.hero,'market');
  assert(!action(left,engage)&&!action(step(left,'witch-broker'),engage));
  reject(left,engage,away.args);
  const back=step(there,'broker-market');
  reject(back,engage,here.args,here.revision);
  assert.deepEqual(action(back,engage).args,here.args);
  const won=[engage,roll,roll].reduce(step,back);
  assert.equal(point(won,'hero').label,'外来者');
  const moved=step(won,'market-broker');
  assert.equal(moved.field.actorPositions.hero,'broker');
  assert(!action(moved,engage)&&action(moved,'verify-receipt').enabled);
  reject(moved,engage,away.args);
  noReturn(moved);
  const metAgain=step(moved,'broker-market');
  assert(!action(metAgain,engage));
  assert.deepEqual(metAgain.field.control.receipts,won.field.control.receipts);
  noReturn(metAgain);
});

test('12 · broker victory stays local, ordinary investigation and witnessed trade remain playable',t=>{
  const s=broker.reduce(step,launch(t,12)), active=step(s,engage);
  assert.deepEqual(view(active).hotspots.map(p=>p.id),['accompanying-hero']);
  assert.deepEqual(view(active).actions.map(a=>a.id),[roll]);
  const cmd=commandAt(active,'accompanying-hero',roll);
  reject(active,roll,{...cmd.args,at:'market'});
  assert(!engine.v03Dispatch(active,{revision:active.revision,actionId:'broker-market',type:'travel',
    args:{edgeId:'broker-market'}}).ok);
  reject(active,'verify-receipt',{});
  reject(active,'engage:clerk',action(s,'engage:clerk').args);
  const first=step(active,roll);
  reject(first,roll,cmd.args,cmd.revision);
  const won=step(first,roll), proof={target:'hero',at:'broker',revision:9};
  assert.deepEqual(won.field.control.receipts,[proof]);
  assert.deepEqual(won.field.evidence,s.field.evidence);
  assert(!won.field.confirmed&&!action(won,engage)&&!action(won,roll));
  assert.doesNotMatch(view(won).notice,/送还/);
  noReturn(won);
  const records=cold.reviewField(won).records.filter(r=>r.action.id===roll);
  assert.equal(records.length,2);
  assert(records.every(r=>r.targetId==='accompanying-hero'&&r.position==='broker'&&!r.acquired.length));
  const back=two.slice(0,3).reduce(step,won);
  assert.deepEqual(back.field.control.receipts,[proof]);
  assert.equal(back.field.actorPositions.hero,'market');
  assert(!action(back,engage)&&!action(back,roll));
  noReturn(back);
  const invited=[...identify,'invite-parties'].reduce(step,back);
  assert(view(invited).sceneActors.some(a=>a.id==='witch'));
  assert(!point(invited,'witch')&&!action(invited,'engage:witch'));
  const offer=step(invited,'hear-offer');
  noReturn(offer);
  assert(action(offer,'settle-one').fieldConfirmation);
  assert(!action(offer,'agree-price').fieldConfirmation);
  const agreed=step(offer,'agree-price');
  assert(action(agreed,'settle-two').fieldConfirmation);
  const traded=step(agreed,'settle-two');
  assert.deepEqual(view(traded).actions.map(a=>a.id),[send]);
  assert.deepEqual(commandAt(traded,'hero',send).args,{targetId:'hero'});
  assert(traded.field.confrontation.exchange.consent&&view(traded).evidence.some(e=>e.id==='scale-exchange'));
  assert.equal(traded.field.objectHolders['held-contract'],'witch');
  reject(traded,send,{targetId:'hero',basisRevision:9});
  reject(traded,'engage:weigher',action(invited,'engage:weigher').args);
  reject(traded,'return:hero');
  const done=step(traded,send), [report]=done.reports;
  assert.equal(done.phase,'between');
  assert.equal(report.witness.amount,2);
  assert.equal(report.breakdown.total,78);
  assert(!report.returnAuthorization);
  reject(done,send);
  for(const [source,change] of [
    [active,x=>delete x.history.at(-1).args.at],[active,x=>x.history.at(-1).replaying=true],
    [first,x=>x.field.actorPositions.hero='market'],[first,x=>x.history.at(-1).args.hotspotId='hero'],
    [won,x=>x.field.history.at(-1).event.attack++],[back,x=>x.field.control.receipts[0].at='market'],
    [back,x=>delete x.field.people.hero],[traded,x=>x.field.confrontation.exchange.consent=false],
    [traded,x=>x.field.objectHolders['held-contract']='hero'],[done,x=>x.reports[0].witness.amount++],
  ]) {
    const fake=structuredClone(source);
    change(fake);
    assert.equal(cold.loadV03Save(fake),null);
    reject(fake,send);
  }
});

test('49 · recovery separates player and holder, returning to the counter resumes real damage',t=>{
  const s=broker.reduce(step,launch(t,49));
  const recovered=[engage,roll,roll,roll,roll].reduce(step,s), f=recovered.field;
  assert.deepEqual(f.history.slice(-4).map(({event:e})=>[e.attack,e.counter,e.outcome]),
    [[4,5,'exchange'],[1,2,'exchange'],[2,5,'exchange'],[2,5,'recovered']]);
  assert.equal(f.elapsed,18);
  assert.equal(recovered.health,3);
  assert.equal(f.position,'market');
  assert.equal(f.actorPositions.hero,'broker');
  assert.deepEqual(f.control.receipts,[]);
  assert.equal(f.control.remaining.hero,2);
  assert(!f.control.active&&!f.confirmed&&!point(recovered,'hero')&&!point(recovered,'contract')&&!action(recovered,engage));
  assert.deepEqual(f.evidence,s.field.evidence);
  noReturn(recovered);
  reject(recovered,engage,action(s,engage).args);
  const again=step(recovered,'market-broker');
  reject(again,engage,action(s,engage).args,s.revision);
  // Taking the holder back before the rematch also preserves the damage.
  const together=step(again,'broker-market');
  assert.equal(step(together,engage).field.control.encounter.enemyHealth,2);
  const retry=step(again,engage);
  assert.deepEqual(retry.field.control.encounter,{...f.control.encounter,starts:2,enemyHealth:2,lastRoll:null});
  const won=step(retry,roll);
  assert.deepEqual(won.field.control.encounter.lastRoll,{attack:6,counter:null,outcome:'victory'});
  assert.equal(won.field.control.receipts.length,1);
  noReturn(won);
  const done=[...two,send].reduce(step,won);
  assert.equal(done.reports[0].breakdown.elapsed,33);
  assert.equal(done.reports[0].breakdown.total,54);
});

test('12 · the last time unit expires before a second hit',t=>{
  let s=broker.reduce(step,launch(t,12));
  while(s.field.elapsed<deed.timeLimit-2) s=step(step(s,'broker-market'),'market-broker');
  const expired=[engage,roll,roll].reduce(step,s);
  assert.equal(expired.phase,'settlement');
  assert.equal(expired.field.history.at(-1).event.type,'exhausted');
  assert.deepEqual(expired.field.control.receipts,[]);
  assert(!expired.field.control.active&&!expired.field.confirmed);
  noReturn(expired);
});

test('pre-registration saves and both trade reports round trip unchanged, including live continuation',t=>{
  for(const [path,total] of [[one,74],[[...broker,...two],82]]) {
    let old=launch(t,12,parent);
    for(const id of [...path,send,'advance']) {
      const next=play(parent,old,id);
      assert.deepEqual(step(reload(old),id),next,id);
      old=next;
      assert(!('control' in old.field)&&!('people' in old.field));
    }
    assert.equal(old.reports[0].breakdown.total,total);
  }
  for(const [seed,id] of [[21,'petition-writer'],[36,'lost-traveler']]) {
    t.mock.method(crypto,'getRandomValues',a=>a.fill(seed),{times:1});
    const old=['launch','engage:'+id,'roll:'+id,'roll:'+id,'return:'+id,'advance'].reduce(play.bind(null,parent),parent.createV03Run());
    assert.equal(old.plan.stages[1].caseRef,'market-deed');
    assert.equal(old.reports[0].returnAuthorization.kind,'controlled');
    assert.equal(step(reload(old),'engage:weigher').field.control.encounter.health,4);
  }
});
