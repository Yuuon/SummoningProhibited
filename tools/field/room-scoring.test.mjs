import test from 'node:test';
import assert from 'node:assert/strict';
import {roomSession} from '../../dist/run-session.mjs';
import {createV03Engine} from '../../dist/v03-engine.mjs';
import config from '../../dist/run-config.json' with {type:'json'};
import housing,{roomFieldControl} from '../../dist/v04-desire-justice-case.mjs';
import lost from '../../dist/v04-lost-case.mjs';
import {desireAccountRuntimePack as deed} from '../../dist/v04-desire-account-runtime-case.mjs';
import {scoringPolicy} from './room-scoring-sample.mjs';

// Only substitute the data while the production session builds its room copies.
async function trial(policy=scoringPolicy,pack=housing,options) {
  const original=pack.scoringPolicy;
  try {
    pack.scoringPolicy=structuredClone(policy);
    return (await roomSession(options)).engine;
  } finally { pack.scoringPolicy=original; }
}
const published=(await roomSession()).engine;
const engine=await trial(),cold=await trial();
const walk=['market-lodging','lodging-market'], fight=['engage:witch','roll:witch','roll:witch'];
const send='return-writer', force='return:petition-writer';
function voluntary(transfer=false) {
  return ['market-lodging','read-lodging-book','read-arrears-notice','lodging-market',
    'market-rent-office','read-delivery-book',...transfer?['read-head-lease','verify-surety']:[],
    'rent-office-market','match-hand','match-clip','confirm-identity','hear-protection',
    ...transfer?['market-rent-office','prepare-transfer','register-transfer','rent-office-market','show-transfer-receipt']:
      ['market-lodging','reserve-shelter','check-in-lodgers','lodging-market','show-shelter-receipt'],send];
}
function play(source,s,...ids) {
  for(const actionId of ids) {
    const a=['launch','advance','resupply','home'].includes(actionId)?{type:'run',args:{},enabled:true}:
      source.v03View(s).actions.find(a=>a.id===actionId);
    assert(a?.enabled,actionId);
    const result=source.v03Dispatch(s,{revision:s.revision,actionId,type:a.type,args:a.args});
    assert(result.ok,actionId+' '+(result.reason?.text??''));
    s=result.state;
  }
  return s;
}
function launch(t,seed=21,source=engine) {
  t.mock.method(crypto,'getRandomValues',a=>a.fill(seed),{times:1});
  const s=play(source,source.createV03Run(),'launch');
  assert.equal(s.plan.stages[0].caseRef,'market-housing');
  return s;
}
function reload(s,source=cold) {
  const saved=source.loadV03Save(JSON.stringify(s));
  assert.deepEqual(saved,s);
  return saved;
}
function reject(s,actionId,args={},type='interact') {
  const before=structuredClone(s);
  const result=cold.v03Dispatch(s,{revision:s.revision,actionId,args,type});
  assert(!result.ok,actionId);
  assert.deepEqual(result.state,before);
}
function report(s) {
  assert.equal(s.phase,'between');
  assert.equal(s.reports.length,1);
  assert.deepEqual(s.field.report,s.reports[0]);
  assert.equal(s.field.elapsed,s.field.report.breakdown.elapsed);
  return s.field.report;
}

test('21 · same voluntary agreement and elapsed time, only actual rolls count once',t=>{
  const start=play(engine,launch(t),'read-petitions'),before=structuredClone(start);
  // Cancelling confirmation submits nothing. Looking again and rejected rolls are inert.
  for(let i=0;i<2;i++) assert(engine.v03View(start).actions.find(a=>a.id===fight[0]).fieldConfirmation);
  reject(start,'roll:witch',{targetId:'witch'});
  assert.deepEqual(start,before);
  const quiet=reload(play(engine,start,...walk,...voluntary()));
  const engaged=reload(play(engine,start,fight[0]));
  assert.equal(engaged.field.history.at(-1).event.type,'engaged');
  assert.equal(engaged.field.elapsed,start.field.elapsed);
  assert(!engaged.reports.length && !engaged.field.control.encounter.lastRoll);
  reject(engaged,send,{targetId:'petition-writer'});
  const first=reload(play(cold,engaged,fight[1]));
  const won=play(cold,first,fight[2]);
  assert.deepEqual(won.field.history.slice(-2).map(({event:e})=>[e.type,e.attack,e.counter,e.outcome]),
    [['rolled',6,3,'exchange'],['rolled',5,null,'victory']]);
  reject(won,'return:witch',{targetId:'witch'});
  const done=reload(play(cold,won,...voluntary()));
  const a=report(quiet),b=report(done);
  assert.deepEqual(quiet.plan,done.plan);
  assert.deepEqual(quiet.field.evidence,done.field.evidence);
  assert.deepEqual(a.outcome,b.outcome);
  assert.deepEqual(a.handoverSteps,b.handoverSteps);
  for(const r of [a,b]) {
    assert.equal(r.returnAuthorization.kind,'voluntary');
    assert.equal(r.breakdown.baseTier,'other');
    assert.equal(r.breakdown.elapsed,21);
    assert.equal(r.breakdown.timeAdjustment,-4);
  }
  assert.equal(a.breakdown.total,66);
  assert.equal(a.breakdown.eventAdjustment,0);
  assert.equal(b.breakdown.eventAdjustment,-scoringPolicy.combatPenalty);
  assert.equal(b.breakdown.total,66-scoringPolicy.combatPenalty);
  assert.equal(done.health,4);
  assert.equal(play(cold,done,'advance').health,4);
  const old=play(published,reload(won,published),...voluntary());
  assert.equal(report(old).breakdown.total,66);
  assert.equal(cold.loadV03Save(old),null);
  assert.equal(published.loadV03Save(quiet),null); // Same total, different policy.
  assert.equal(published.loadV03Save(done),null);
  for(const change of [
    s=>s.field.history[2].event.type='engaged',s=>s.history[3].args.targetId='petition-writer',
    s=>s.field.report.breakdown.total++,s=>s.reports[0].breakdown.total++,
    s=>s.reports[0].returnAuthorization.basisRevision--,
  ]) {
    const fake=JSON.parse(JSON.stringify(done));
    change(fake);
    assert.equal(cold.loadV03Save(fake),null);
    reject(fake,'advance',{},'run');
  }
});

test('11 · recovery without a victory still counts one fight on a voluntary return',t=>{
  let s=play(engine,launch(t,11),fight[0]);
  while(s.field.control.active) s=play(engine,s,fight[1]);
  assert.equal(s.field.history.at(-1).event.outcome,'recovered');
  assert.deepEqual(s.field.control.receipts,[]);
  const done=reload(play(cold,reload(s),'read-petitions',...voluntary()));
  const r=report(done);
  assert.equal(r.returnAuthorization.kind,'voluntary');
  assert.equal(r.breakdown.elapsed,30);
  assert.equal(r.breakdown.total,48-scoringPolicy.combatPenalty);
});

test('21 · authored optimal ignores combat, time and event adjustments but keeps consequences',async t=>{
  const source=await trial({...scoringPolicy,optimalScore:60,adjustments:[
    {actionId:'read-petitions',points:-3},{factId:'transfer-active',points:-5}]});
  const start=play(source,reload(launch(t),source),'read-petitions');
  const done=play(source,start,...fight,...walk,...voluntary(true));
  const r=report(done);
  assert.equal(r.breakdown.baseTier,'optimal');
  assert.equal(r.breakdown.elapsed,24);
  assert.equal(r.breakdown.timeAdjustment,0);
  assert(!Object.hasOwn(r.breakdown,'eventAdjustment'));
  assert.equal(r.breakdown.total,60);
  assert.equal(done.health,4);
  assert.equal(done.field.people.witch,'controlled');
  assert(done.field.evidence.includes('transfer-active') && r.returnAuthorization.consent);
  assert.deepEqual(r.outcome,report(play(published,start,...voluntary(true))).outcome);
  assert.equal(report(play(source,start,...voluntary())).breakdown.total,67);
  const sample=report(reload(play(engine,start,...fight,...voluntary(true))));
  assert.equal(sample.breakdown.elapsed,22);
  assert.equal(sample.breakdown.total,90);
});

test('21 · controlled return shares scoring, resupply and home each credit once',t=>{
  const start=launch(t);
  reject(start,force,{targetId:'petition-writer'});
  const won=play(engine,start,'engage:petition-writer','roll:petition-writer','roll:petition-writer');
  assert(!won.reports.length && !won.field.confirmed);
  const done=reload(play(cold,reload(won),force)),r=report(done);
  assert.deepEqual(r.returnAuthorization,{target:'petition-writer',kind:'controlled',consent:false,basisRevision:3});
  assert(!r.handoverSteps && !done.field.evidence.length);
  assert.equal(r.breakdown.baseTier,'other');
  assert.equal(r.breakdown.total,104-scoringPolicy.combatPenalty);
  assert(r.breakdown.total>scoringPolicy.optimalScore);
  reject(done,force,{targetId:'petition-writer'});
  const supply=reload(play(engine,done,'resupply'));
  assert.equal(supply.points,Math.floor(r.breakdown.total/config.scorePerSupplyPoint));
  reject(supply,'resupply',{},'run');
  let next=play(cold,supply,'advance');
  assert.equal(next.field.configId,deed.configId);
  while(next.phase==='field') next=play(cold,next,next.field.position==='market'?'market-broker':'broker-market');
  assert.equal(next.phase,'settlement');
  assert.equal(next.wallet,0);
  assert.deepEqual(next.reports,[r]);
  const home=reload(play(cold,next,'home'));
  assert.equal(home.wallet,Math.floor(r.breakdown.total/config.scorePerCurrency));
  reject(home,'home',{},'run');
  assert.equal(cold.loadV03Save({...home,wallet:home.wallet+1}),null);
});

test('21 · only completed interaction and acquired fact apply, including before a controlled return',async t=>{
  // Test references only. No narrative significance assigned to either event.
  const source=await trial({...scoringPolicy,adjustments:[
    {actionId:'ask-witch',points:-3},{factId:'petition-lead',points:5}]});
  const start=reload(launch(t),source);
  for(const [id,delta] of [['ask-witch',-3],['read-petitions',5]]) {
    const done=play(source,start,id,'engage:petition-writer','roll:petition-writer','roll:petition-writer',force);
    assert.equal(report(done).breakdown.total,102-scoringPolicy.combatPenalty+delta);
  }
});

for(const origin of ['derivedFrom','photoOf','copiedFrom']) test('reject a scored fact with '+origin,async()=>{
  const evidence=housing.evidence;
  try {
    housing.evidence=evidence.map(e=>e.id==='petition-lead'?{...e,[origin]:'lodging-entry'}:e);
    await assert.rejects(trial({...scoringPolicy,adjustments:[{factId:'petition-lead',points:5}]}),/房间评分配置/);
  } finally { housing.evidence=evidence; }
});

test('21 · temporary preparation and scoring share the same room and replay',async t=>{
  const preparation={targetId:'petition-writer',actionId:'check-in-lodgers',factId:'protection-in-force',enemyHealth:2};
  try {
    roomFieldControl.preparation=preparation;
    const source=await trial(),resume=await trial();
    const ready=play(source,launch(t,21,source),'read-petitions',...voluntary().slice(0,-2));
    const engaged=play(source,ready,'engage:petition-writer');
    assert.equal(engaged.history.at(-1).args.preparationRevision,ready.field.history.indexOf(preparation.actionId)+1);
    assert.equal(engaged.field.control.encounter.enemyHealth,2);
    const won=play(resume,reload(engaged,resume),'roll:petition-writer');
    assert.equal(won.field.history.at(-1).event.outcome,'victory');
    const r=report(reload(play(resume,won,force),source));
    assert.equal(r.returnAuthorization.kind,'controlled');
    assert.equal(r.breakdown.elapsed,19);
    assert.equal(r.breakdown.total,70-scoringPolicy.combatPenalty);
    for(const patch of [{factId:'shelter-active'},{enemyHealth:3}]) {
      roomFieldControl.preparation={...preparation,...patch};
      await assert.rejects(trial(),/现场制伏配置/);
    }
  } finally { delete roomFieldControl.preparation; }
});

test('invalid scope, weights, references and mixed policies fail during construction',async()=>{
  const action={actionId:'ask-witch',points:1};
  for(const patch of [
    {caseRef:'lost-justice'},{configId:lost.configId},{packVersion:lost.version},
    housing.scoringPolicy,{extra:true},{optimalScore:NaN},{combatPenalty:-1},
    {combatPenalty:0.5},{combatPenalty:Number.MAX_SAFE_INTEGER},{timePolicy:{...housing.scoringPolicy,pointsPerUnit:-1}},
    {adjustments:null},{adjustments:[action,action]},{adjustments:[{...action,points:Infinity}]},
    {adjustments:[{...action,factId:'petition-lead'}]},
    ...['witch-denial','missing'].map(factId=>({adjustments:[{factId,points:1}]})),
    ...['missing','market-lodging','roll:witch',send,'confirm-identity'].map(actionId=>({adjustments:[{actionId,points:1}]})),
  ]) await assert.rejects(trial({...scoringPolicy,...patch}),TypeError);
  for(const pack of [lost,deed]) await assert.rejects(trial(scoringPolicy,pack),/房间评分配置/);
  await assert.rejects(trial(scoringPolicy,housing,{preview:true}),/房间评分配置/);
  assert.throws(()=>createV03Engine({...housing,scoringPolicy}),TypeError);
});
