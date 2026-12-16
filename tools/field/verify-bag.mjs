import assert from 'node:assert/strict';
import {sample,carried,full,arrival,receipt} from './shared-bag.mjs';
import {createRoomEngine} from '../../dist/run-engine.mjs';
import {fieldRoundConfig} from '../../dist/run-field-case.mjs';

const source=process.argv[2];
const ctx=await sample(source);
const {config,packs,rows,first,second,routes,camera,permit,pickup,photos}=ctx;
const bindings=new Map(rows.map(r=>[r.id,r.binding]));
const alternative=edit=>{
  const copy=structuredClone(packs);
  edit(copy.get(first).world,copy.get(second).world);
  return createRoomEngine(config,copy,bindings);
};
const find=(world,id=camera)=>world.inventory.find(i=>i.id===id);
for(const change of [
  (a,b)=>find(b).source='desire', // same item shape, unproven common source
  (a,b)=>find(b).uses++,
  (a,b)=>find(b).width++,
  (a,b)=>delete find(b).source,
  a=>find(a,permit).origin='bureau',
  a=>find(a,permit).itemId='unknown',
  a=>a.fieldwork.pickups[0].item=camera,
  a=>a.fieldwork.pickups[0].result='id-b',
]) assert.throws(()=>alternative(change),TypeError);
assert.throws(()=>createRoomEngine({...config,exchangePoints:{}},packs,bindings),TypeError);
await assert.rejects(fieldRoundConfig([rows[0],{...rows[1],round:{...rows[1].round,inventoryMode:'other'}}],config));
const cmd=(s,actionId)=>({revision:s.revision,type:'run',actionId,args:{}});
const rejected=(engine,s,c)=>{
  const before=structuredClone(s);
  const result=engine.v03Dispatch(s,c);
  assert(!result.ok,c.actionId);
  assert.deepEqual(result.state,before);
  assert.deepEqual(s,before);
  return result.reason.code;
};
function driver(engine) {
  const send=(s,c)=>{
    const {state,ok,reason}=engine.v03Dispatch(s,c);
    assert(ok,JSON.stringify([c,reason]));
    rejected(engine,state,c);
    assert.deepEqual(engine.loadV03Save(JSON.stringify(state)),state);
    return state;
  };
  const run=(s,id)=>send(s,cmd(s,id));
  const view=s=>engine.v03View(s);
  const play=(s,id)=>{
    const a=view(s).actions.find(a=>a.id===id);
    assert(a?.enabled,id);
    return send(s,{type:a.type,actionId:id,args:a.args,revision:s.revision});
  };
  function launch() {
    // Fix only the initial entropy in Node. Chrome uses natural launches.
    const room=engine.createV03Run();
    let calls=0;
    try {
      globalThis.crypto.getRandomValues=a=>{calls++;return a.fill(7)};
      rejected(engine,room,{...cmd(room,'launch'),args:{unknown:true}});
      rejected(engine,room,{...cmd(room,'launch'),draw:9});
      assert.equal(calls,0);
      const s=run(room,'launch');
      assert.equal(s.field.caseId,first);
      assert.equal(calls,1);
      return s;
    } finally {delete globalThis.crypto.getRandomValues}
  }
  const between=()=>[pickup,photos[0],...routes[0]].reduce(play,launch());
  return {launch,play,run,view,between};
}
const {between,run,play,view}=driver(ctx.engine);
const saved=between();
assert.equal(saved.phase,'between');
assert.equal(carried(saved,camera).usesLeft,full-1);
for(const direct of [true,false]) {
  const start=ctx.engine.loadV03Save(JSON.stringify(saved));
  const departing=direct?start:run(start,'resupply');
  if(!direct) {
    receipt(ctx,departing,true,false,full-1);
    rejected(ctx.engine,departing,cmd(departing,'resupply'));
  }
  const next=run(departing,'advance');
  arrival(ctx,next,direct);
  const site=routes[1].slice(0,5).reduce(play,next);
  assert.equal(view(site).actions.some(a=>a.id===ctx.check),direct);
  const used=play(site,photos[1]);
  const end=routes[1].slice(5).reduce(play,used);
  const room=run(end,'home');
  receipt(ctx,room,false,direct,direct?full-2:full-1);
  rejected(ctx.engine,room,cmd(room,'home'));
  const changed=structuredClone(room);
  carried(changed,camera).usesLeft--;
  assert.equal(ctx.engine.loadV03Save(changed),null);
  console.log('Same save',direct?'direct':'resupply',room.points,room.wallet);
}
const passive=await sample(source,{noUse:true});
const d=driver(passive.engine);
const at=routes[1].slice(0,5).reduce(d.play,d.run(d.between(),'advance'));
assert.equal(carried(at,camera).usesLeft,full-1);
assert(!d.view(at).actions.some(a=>a.args.instanceId===camera));
rejected(passive.engine,at,{type:'use',actionId:photos[1],args:{instanceId:camera,targetId:'point-site1-2'},revision:at.revision});

// Individually legal starting kits can still fail to fit when combined.
// No implicit discard, exchange, refill, or RNG advancement on refusal.
const crowded=alternative((a,b)=>{
  a.inventory.push({...find(a),id:'extra'});
  for(let i=0;i<7;i++) b.inventory.push({...find(b),id:'extra-'+i});
});
const crowdedDriver=driver(crowded),blocked=crowdedDriver.between();
assert.equal(carried(blocked,'extra').usesLeft,full);
assert.equal(carried(blocked,camera).usesLeft,full-1);
for(const id of ['resupply','advance']) {
  assert.equal(rejected(crowded,blocked,cmd(blocked,id)),'arrivalBoxFull');
  assert.deepEqual(crowded.loadV03Save(blocked),blocked);
}
const expired=driver(alternative(a=>a.fieldwork.pickups[0].cost=packs.get(first).timeLimit));
const late=expired.play(expired.launch(),pickup);
assert.equal(late.phase,'settlement');
assert.equal(late.field.phase,'failed');
assert(!carried(late,permit));
assert.equal(expired.run(late,'home').points,0);
console.log('Source, identity, passive use, rejected arrivals, last-turn pickup and replay passed');
// Consume every charge at distinct targets. Zero must not become a fresh
// starter just because the second case binds the same instance again.
const depleted=driver(alternative(a=>{
  const source=a.entities.find(e=>e.reading).reading;
  for(const e of a.entities) e.reading=structuredClone(source);
}));
const photosAt=(s,site)=>packs.get(first).world.entities.filter(e=>e.at===site)
  .map(e=>'use:'+e.id+':'+camera).reduce(depleted.play,s);
let zero=photosAt(depleted.launch(),'site0');
for(const id of routes[0]) {
  zero=depleted.play(zero,id);
  if(id==='move:go-0-1'||id==='move:go-1-2') zero=photosAt(zero,zero.field.position);
}
assert.equal(carried(zero,camera).usesLeft,0);
const next=depleted.play(depleted.run(zero,'advance'),'move:go-0-1');
assert.equal(carried(next,camera).usesLeft,0);
assert(!depleted.view(next).actions.some(a=>a.id===photos[1]));
assert.equal(carried(depleted.run(zero,'resupply'),camera).usesLeft,full);
assert.throws(()=>alternative(a=>{
  for(let i=0;i<9;i++) a.inventory.push({...find(a),id:'overflow-'+i});
}),/初始支给/);
console.log('Zero charges preserved, no use until refill, impossible starter rejected before launch');
