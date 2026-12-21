import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../dist/run-config.json' with {type:'json'};
import rules from '../../dist/run-pool-rules.json' with {type:'json'};
import {previewConfig} from '../../dist/run-pool-preview.mjs';
import {compileItinerary} from '../../dist/run-itinerary.mjs';
import {createRoomEngine} from '../../dist/run-engine.mjs';
import {roomSession} from '../../dist/run-session.mjs';
import expedition from '../../dist/v04-expedition-case.mjs';
import {desireAccountRuntimePack as deed} from '../../dist/v04-desire-account-runtime-case.mjs';
import housing from '../../dist/v04-desire-justice-case.mjs';
import {gauge,gaugeExchangePoints} from '../../dist/v04-reform-case.mjs';

const packs = new Map([['war-field',expedition],['market-deed',deed],['market-housing',housing]]);
const regular=refs=>[...refs].map(caseRef=>({caseRef,weight:1}));
const originalRoom={...rules,version:'room-field-1',exchangePoints:{},
  cases:Object.fromEntries([...packs].map(([ref,p])=>[ref,{builtin:p.id+'='+p.profile}])),
  itinerary:{regular:regular(packs.keys()),chaos:[],chaosChances:[0,0,.16,.24,.32],avoidConsecutiveChaos:true,replacements:[]}};
const historical = {...originalRoom.itinerary,chaosChances:[0,0.08,0.16,0.24,0.32]};
const compile = chaosChances => compileItinerary({...originalRoom.itinerary,chaosChances},new Set(packs.keys()));
const plannerFor=room=>compileItinerary(room.itinerary,new Set(Object.keys(room.cases)),room.cases);
function run(engine,state,actionId,args={},type='run') {
  const result=engine.v03Dispatch(state,{type,actionId,args,revision:state.revision});
  assert.ok(result.ok,result.reason?.text);
  return result.state;
}

test('default room draws five distinct original scripts, with no free replacement', async t => {
  assert.equal(config.version,'room-script-pool-1');
  assert.deepEqual(config.itinerary,{...originalRoom.itinerary,mode:'script-pool',regular:regular(Object.keys(config.cases))});
  assert.deepEqual(config.cases,{
    'war-field':{builtin:'expedition=self-interested',scriptId:'war.r05',category:'standard'},
    'market-deed':{builtin:'desire=self-interested',scriptId:'desire.r05',category:'abnormal'},
    'market-housing':{builtin:'desire=justice',scriptId:'desire.r04',category:'abnormal'},
    'reform-justice':{builtin:'reform=justice',scriptId:'reform.r04',category:'standard'},
    'lost-justice':{builtin:'lost=justice',scriptId:'lost.r04',category:'abnormal'},
  });
  const {engine,fieldRound}=await roomSession();
  assert.equal(fieldRound,false);
  const cold=(await roomSession()).engine, planner=plannerFor(config), seen=new Set();
  let seed;
  t.mock.method(crypto,'getRandomValues',array=>array.fill(seed));
  for (seed of [0,1,2,3,4,5,6,7,8,9,1216,0xffffffff]) {
    const selected=run(engine,engine.createV03Run(),'select',{id:'camera-1'});
    const state=run(engine,selected,'launch'), {plan,field}=state;
    assert.equal(state.version,config.version);
    assert.equal(state.bag[0].usesLeft,5);
    assert.deepEqual(plan,planner.generate(seed));
    assert.equal(plan.stages.length,5);
    assert.equal(new Set(plan.stages.map(s=>config.cases[s.caseRef].scriptId)).size,5);
    assert.equal(field.caseId+'='+field.profile,config.cases[plan.stages[0].caseRef].builtin);
    seen.add(field.configId);
    assert.deepEqual(cold.loadV03Save(JSON.stringify(state)),state);
    assert.equal(cold.loadV03Save({...state,plan:{...plan,cursor:plan.cursor+1}}),null);
    for (let i=1;i<5;i++) {
      assert.equal(planner.enterNext(plan,i,[]),plan);
      for (const category of ['standard','abnormal']) {
        const refused=planner.replaceNext(plan,i,category,[]);
        assert.equal(refused.reason.code,'noEligibleScript');
        assert.equal(refused.plan,plan);
      }
    }
  }
  assert.equal(seen.size,5);
});

test('a real intermission keeps the reservation and uses the original gauge exchange', async t => {
  const {engine}=await roomSession();
  t.mock.method(crypto,'getRandomValues',array=>array.fill(1));
  let state=run(engine,engine.createV03Run(),'launch');
  const plan=structuredClone(state.plan);
  for (const actionId of ['reform-copy','reform-witness','identify-works-eve','assist-repair']) {
    const {type,args}=engine.v03View(state).actions.find(a=>a.id===actionId);
    state=run(engine,state,actionId,args,type);
  }
  assert.equal(state.phase,'between');
  assert.equal(engine.v03View(state).run.swap,undefined);
  assert.equal(engine.v03Dispatch(state,{type:'run',actionId:'swap',args:{category:'standard'},revision:state.revision}).ok,false);
  assert.ok(state.bag.some(i=>i.itemId===gauge.itemId));
  const supply=run(engine,state,'resupply');
  assert.equal(supply.points,gaugeExchangePoints+Math.floor(state.reports[0].breakdown.total/rules.scorePerSupplyPoint));
  const next=run(engine,supply,'advance');
  assert.deepEqual(next.plan,plan);
  assert.deepEqual((await roomSession()).engine.loadV03Save(JSON.stringify(next)),next);
});

test('published admission rejects unregistered identities, modes and local rounds', async () => {
  const short=structuredClone(config);
  short.itinerary.regular.pop();
  assert.throws(()=>plannerFor(short),/普通剧本池不足/);
  const original=structuredClone(config);
  for (const change of [
    c=>c.version='room-field-1', c=>c.version='unknown', c=>c.version=previewConfig.version,
    c=>delete c.itinerary.mode, c=>c.itinerary.regular.pop(),
    c=>c.cases['market-housing'].builtin='desire=self-interested',
    c=>c.cases['market-housing'].scriptId='desire.r05',
    c=>c.cases['market-housing'].category='standard',
    c=>c.cases['war-field'].catalog='timed-evacuation',
  ]) {
    try {
      change(config);
      await assert.rejects(roomSession(),/未知的房间配置/);
    } finally { Object.assign(config,structuredClone(original)); }
  }
  try {
    config.version='field-round-1-'+'0'.repeat(64);
    await assert.rejects(roomSession(),/仅限本机/);
  } finally { config.version=original.version; }
  const {configId}=housing;
  try {
    housing.configId=deed.configId;
    await assert.rejects(roomSession(),/案包身份与登记不符/);
  } finally { housing.configId=configId; }
});

test('trial retains its own categories, itinerary and saves', async () => {
  const trial=await roomSession({preview:true}), published=await roomSession();
  assert.equal(trial.fieldRound,false);
  assert.equal(trial.saveKey,published.saveKey+':script-pool-preview');
  assert.deepEqual(Object.entries(previewConfig.cases).map(([ref,row])=>[ref,row.category]),[
    ['expedition-self-interested','standard'],['desire-justice','standard'],['reform-justice','standard'],
    ['lost-justice','abnormal'],['timed-evacuation','abnormal']]);
  const state=run(trial.engine,trial.engine.createV03Run(),'launch');
  assert.equal(state.version,'room-script-pool-preview-1');
  assert.deepEqual(state.plan,plannerFor(previewConfig).generate(state.history[0].draw));
  assert.deepEqual((await roomSession({preview:true})).engine.loadV03Save(JSON.stringify(state)),state);
  assert.equal(published.engine.loadV03Save(state),null);
  assert.equal(trial.engine.loadV03Save(published.engine.createV03Run()),null);
});

test('ordinary room accepts zero or a historical second chance, then requires a strict rise', () => {
  for (const second of [0,0.08,0.159]) compile([0,second,0.16,0.24,0.32]);
  for (const bad of [[],[0.01,0.08],[0,0,0],[0,0.08,0.08],[0,0.08,0.07],
    [0,0,0.16,0.16],[0,0,0.16,0.24,0.23],[0,0,0.16,0.24,1],
    ...[-0.1,1,NaN,Infinity,null,undefined,'0',false].map(p=>[0,p])]) {
    assert.throws(()=>compile(bad),/混沌概率/);
  }
  assert.throws(()=>compileItinerary({...historical,mode:'script-pool'},new Set(packs.keys()),config.cases),
    /前两关混沌概率须为零/);
});

test('empty pools keep the original per-stage draws, room identity and replayable saves', async () => {
  const oldPlan = compile(historical.chaosChances);
  const plan = compile(config.itinerary.chaosChances);
  for (const seed of [0,1216,0xffffffff]) {
    const original = oldPlan.generate(seed);
    let current = plan.generate(seed);
    assert.deepEqual(current,original);
    for (let i=1;i<5;i++) {
      current=plan.enterNext(current,i,[]);
      assert.deepEqual(current,original);
    }
  }
  // Recorded before the probability change, including the roll for every empty slot.
  const expected = {stages:[
    {caseRef:'market-deed',seed:1360685033,isChaos:false},
    {caseRef:'market-housing',seed:3849163009,isChaos:false},
    {caseRef:'market-housing',seed:3486981561,isChaos:false},
    {caseRef:'war-field',seed:127596830,isChaos:false},
    {caseRef:'war-field',seed:4003810722,isChaos:false},
  ],cursor:1703684635};
  assert.deepEqual(plan.generate(1216),expected);
  const {engine,saveKey,homeKey,fieldRound}=await roomSession();
  assert.equal(saveKey,'summoning-prototype-runtime:room');
  assert.equal(homeKey,saveKey+':home');
  assert.equal(fieldRound,false);
  const old=createRoomEngine({...originalRoom,itinerary:historical},packs);
  const pending={...old.createV03Run(),selected:['camera-1'],revision:1,pendingSeed:1216,
    history:[{type:'run',actionId:'select',revision:0,args:{id:'camera-1'},draw:1216}]};
  let state=old.loadV03Save(JSON.stringify(pending));
  assert.deepEqual(state,pending);
  for (const command of [{type:'run',actionId:'launch',revision:1},
    {type:'interact',actionId:'ask-weigher',args:{},revision:2}]) {
    const restored=engine.loadV03Save(JSON.stringify(state));
    assert.deepEqual(restored,state);
    const before=old.v03Dispatch(state,command);
    const after=engine.v03Dispatch(restored,command);
    assert.ok(before.ok && after.ok);
    assert.deepEqual(after.view,before.view);
    assert.deepEqual(after.state.plan,expected);
    assert.equal(JSON.stringify(after.state),JSON.stringify(before.state));
    state=before.state;
    assert.deepEqual(engine.loadV03Save(JSON.stringify(state)),state);
    assert.deepEqual(old.loadV03Save(JSON.stringify(after.state)),state);
  }
  assert.equal(engine.loadV03Save({...state,plan:{...expected,cursor:expected.cursor+1}}),null);
  assert.equal(engine.loadV03Save({...state,version:config.version}),null);
  assert.equal(engine.loadV03Save({...state,version:'unknown'}),null);
  const withdrawn=run(old,state,'withdraw');
  // Exhaust the clock so home pins the next seed, unlike withdraw.
  while (state.phase==='field') {
    const {id,args,type}=old.v03View(state).actions.find(a=>a.enabled && a.type==='travel');
    state=run(old,state,id,args,type);
  }
  for (const record of [withdrawn,run(old,state,'home')]) {
    assert.deepEqual(engine.loadV03Save(record),record);
    const fresh=run(engine,record,'launch');
    assert.equal(fresh.version,config.version);
    assert.deepEqual(fresh.plan,plannerFor(config).generate(record.pendingSeed??fresh.history.at(-1).draw));
    assert.deepEqual(engine.loadV03Save(JSON.stringify(fresh)),fresh);
    assert.equal(engine.loadV03Save({...fresh,legacyRevision:1}),null);
    assert.equal(old.loadV03Save(fresh),null);
  }
});

// Real published actions, no fabricated inventory, endings or receipts.
test('直行携物到通关，预览和归局使用同一份兑换规则，中途已交不再兑',async t=>{
  const {engine}=await roomSession(),cold=(await roomSession()).engine;
  t.mock.method(crypto,'getRandomValues',array=>array.fill(21));
  function play(s,ids) {
    for(const id of ids.split(' ')) {
      const action=engine.v03View(s).actions.find(a=>a.id===id);
      assert.ok(action?.enabled,id);
      s=run(engine,s,id,action.args,action.type);
    }
    return s;
  }
  const ready=run(engine,engine.createV03Run(),'select',{id:'camera-1'});
  const first=play(run(engine,ready,'launch'),'read-petitions market-lodging read-lodging-book read-arrears-notice lodging-market market-rent-office read-delivery-book rent-office-market match-hand match-clip confirm-identity hear-protection market-lodging reserve-shelter check-in-lodgers lodging-market show-shelter-receipt return-writer');
  const second=play(run(engine,first,'advance'),'market-broker ask-clerk read-ledger shoot-ledger broker-market compare-archive read-wrist market-clinic check-clinic clinic-market confirm-identity show-contract invite-parties hear-offer settle-one return-hero');
  const third=play(run(engine,second,'advance'),'reform-copy reform-witness identify-works-eve assist-repair');
  assert.equal(third.bag.find(i=>i.origin==='bureau').usesLeft,4);
  const supplied=run(engine,third,'resupply');
  assert.equal(supplied.points,gaugeExchangePoints+Math.floor(third.reports[2].breakdown.total/rules.scorePerSupplyPoint));
  assert.equal(supplied.bag[0].usesLeft,5);
  for(const start of [third,supplied]) {
    const fourth=play(run(engine,start,'advance'),'read-route-notice square-arch inspect-arrival-fold arch-square square-station hear-guide station-square match-sole match-cloth confirm-traveler hear-handoff square-station reserve-bunk receive-guide station-square show-handoff return-lost-traveler');
    const end=play(run(engine,fourth,'advance'),'hear-war-rumor station-barracks read-royal-pledge barracks-post ask-medic ask-registrar post-warehouse match-wrist match-notch confirm-identity hear-compensation argue-terms return-guest');
    const before=structuredClone(end);
    const {returnPreview,sharedInventory}=engine.v03View(end).run;
    assert.equal(sharedInventory,undefined);
    assert.deepEqual(end,before);
    assert.ok(returnPreview,'缺少通关归局预览');
    assert.deepEqual(returnPreview.exchange.map(row=>row.itemId),start===third?[gauge.itemId]:[]);
    assert.equal(returnPreview.supplyPoints,start===third?gaugeExchangePoints:0);
    assert.equal(returnPreview.refills[0].from,start===third?4:5);
    assert.equal(returnPreview.refills[0].to,5);
    const home=run(engine,end,'home'), loaded=cold.loadV03Save(JSON.stringify(home));
    assert.deepEqual(loaded,home);
    assert.deepEqual(cold.v03View(loaded).run.lastSettlement.returnReceipt,returnPreview);
    assert.equal(home.lastSettlement.supplyPoints,end.points+returnPreview.supplyPoints);
    assert.equal(home.points,home.lastSettlement.supplyPoints);
    assert.equal(home.wallet,end.reports.reduce((n,r)=>n+Math.floor(r.breakdown.total/rules.scorePerCurrency),0));
    assert(!engine.v03Dispatch(home,{type:'run',actionId:'home',args:{},revision:home.revision}).ok);
    const next=run(engine,home,'launch');
    assert.equal(next.points,0);
    assert.deepEqual(next.bag.map(i=>i.usesLeft),[5]);
    assert.deepEqual(cold.loadV03Save(JSON.stringify(next)),next);
  }
  let failed=play(run(engine,third,'advance'),'read-route-notice');
  while(failed.phase==='field') failed=play(failed,failed.field.position==='lost-square'?'square-arch':'arch-square');
  assert.equal(failed.field.phase,'failed');
  assert.equal(engine.v03View(failed).run.returnPreview,undefined);
  const home=run(engine,failed,'home');
  assert.equal(home.lastSettlement.returnReceipt,undefined);
  assert.equal(home.points,0);
  assert.deepEqual(cold.loadV03Save(JSON.stringify(home)),home);
});
