import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../dist/run-config.json' with {type:'json'};
import {compileItinerary} from '../../dist/run-itinerary.mjs';
import {createRoomEngine} from '../../dist/run-engine.mjs';
import {roomSession} from '../../dist/run-session.mjs';
import expedition from '../../dist/v04-expedition-case.mjs';
import {desireAccountRuntimePack as deed} from '../../dist/v04-desire-account-runtime-case.mjs';
import housing from '../../dist/v04-desire-justice-case.mjs';

const packs = new Map([['war-field',expedition],['market-deed',deed],['market-housing',housing]]);
const historical = {...config.itinerary,chaosChances:[0,0.08,0.16,0.24,0.32]};
const compile = chaosChances => compileItinerary({...config.itinerary,chaosChances},new Set(packs.keys()));

test('ordinary room accepts zero or a historical second chance, then requires a strict rise', () => {
  assert.equal(config.itinerary.mode,undefined);
  assert.deepEqual(config.itinerary.chaosChances,[0,0,0.16,0.24,0.32]);
  assert.deepEqual(config.itinerary.chaos,[]);
  assert.deepEqual(config.itinerary.replacements,[]);
  assert.deepEqual(config.cases,{
    'war-field':{builtin:'expedition=self-interested'},
    'market-deed':{builtin:'desire=self-interested'},
    'market-housing':{builtin:'desire=justice'},
  });
  assert.deepEqual(config.itinerary.regular,[...packs.keys()].map(caseRef=>({caseRef,weight:1})));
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
  assert.equal(config.version,'room-field-1');
  const old=createRoomEngine({...config,itinerary:historical},packs);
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
});
