import assert from 'node:assert/strict';
import {previewConfig} from '../../dist/run-pool-preview.mjs';
import {compileItinerary} from '../../dist/run-itinerary.mjs';
import {bind} from './build.mjs';
import {json} from './producer.mjs';
import {samples,afterDraws,pass} from './swap-sample.mjs';

const make=await samples(...process.argv.slice(2));
const command=(s,actionId,args={})=>({type:'run',revision:s.revision,actionId,args});
const use=(s,category,id=pass.id)=>command(s,'swap',{id,category});
const held=(s,id=pass.id)=>s.bag.find(item=>item.instanceId===id);
function driver({engine,config,packs,routes}) {
  const planner=compileItinerary(config.itinerary,new Set(packs.keys()),config.cases);
  const view=s=>engine.v03View(s);
  const cold=s=>{
    const saved=engine.loadV03Save(JSON.stringify(s));
    assert.deepEqual(saved,s);
    return saved;
  };
  const reject=(s,c,code)=>{
    const before=JSON.stringify(s),result=engine.v03Dispatch(s,c);
    assert(!result.ok,c.actionId);
    if(code) assert.equal(result.reason.code,code);
    assert.equal(JSON.stringify(result.state),before);
    assert.equal(JSON.stringify(s),before);
  };
  const send=(s,c)=>{
    const r=engine.v03Dispatch(s,c);
    assert(r.ok,JSON.stringify([c,r.reason]));
    reject(r.state,c);
    return r.state;
  };
  function launch(seed) {
    try {
      globalThis.crypto.getRandomValues=arr=>arr.fill(seed);
      const s=engine.createV03Run();
      return send(s,command(s,'launch'));
    } finally {delete globalThis.crypto.getRandomValues}
  }
  function finish(s) {
    for(const id of routes.get(s.field.caseId)) {
      const a=view(s).actions.find(a=>a.id===id);
      assert(a?.enabled,id);
      s=send(s,{actionId:id,type:a.type,revision:s.revision,args:a.args});
    }
    return cold(s);
  }
  const run=(s,id)=>cold(send(s,command(s,id)));
  const free=s=>config.itinerary.regular.filter(r=>!s.plan.stages.some(t=>t.caseRef===r.caseRef)).map(r=>r.caseRef);
  const category=ref=>config.cases[ref].category;
  const swap=s=>{
    const [ref]=free(s);
    assert.equal(free(s).length,1);
    const id=config.swapTool.id;
    const next=cold(send(s,use(s,category(ref),id)));
    assert.equal(next.field.caseId,ref);
    assert.equal(next.field.inventory[id],held(s,id).usesLeft-1);
    assert.deepEqual(held(next,id),{...held(s,id),usesLeft:held(s,id).usesLeft-1});
    assert.equal(next.plan.cursor,afterDraws(s,2));
    assert.deepEqual(free(next),[s.plan.stages[next.index].caseRef]);
    assert.deepEqual(next.plan.stages.slice(0,next.index),s.plan.stages.slice(0,next.index));
    assert.deepEqual(next.plan.stages.slice(next.index+1),s.plan.stages.slice(next.index+1));
    assert.equal(new Set(next.plan.stages.map(t=>config.cases[t.caseRef].scriptId)).size,next.plan.stages.length);
    return next;
  };
  return {planner,config,engine,run,view,cold,launch,finish,swap,reject,category,free};
}
const room=driver(await make());
const orders=new Map();
for(let seed=0;seed<512;seed++) {
  const ids=room.planner.generate(seed).stages.map(t=>t.caseRef);
  assert.equal(new Set(ids).size,3);
  orders.set(ids.join(','),seed);
}
assert.equal(orders.size,24);
for(const seed of orders.values()) {
  const start=room.launch(seed);
  const file=room.finish(start);
  const reservation=file.plan.stages[1].caseRef;
  const category=room.category(room.free(file)[0]);
  const bytes=JSON.stringify(file);
  room.reject(file,use(file,'story'),'invalidCategory');
  room.reject(file,use(file,category,'unknown'));
  room.reject(file,use(file,category==='standard'?'abnormal':'standard'),'noEligibleScript');
  room.reject(file,{...use(file,category),draw:1});
  const direct=room.run(room.cold(file),'advance');
  assert.equal(direct.field.caseId,reservation);
  assert.deepEqual(direct.plan,file.plan);
  assert.deepEqual(held(direct),held(file));
  const next=room.swap(room.cold(file));
  assert.equal(JSON.stringify(file),bytes);
  const tampered=structuredClone(next);
  tampered.plan.cursor=next.plan.cursor^1;
  assert.equal(room.engine.loadV03Save(tampered),null);
  const done=room.finish(next);
  room.reject(done,use(done,room.category(reservation)),'spent');
  const supply=room.run(done,'resupply');
  assert.equal(held(supply).usesLeft,pass.uses);
  const third=room.swap(supply);
  assert.equal(third.field.caseId,reservation);
}
console.log('24/24 initial orders: both categories, stale, forged draw, spent, cold, release and reuse');
for(const mutate of [
  rows=>rows[1].round.scriptId=rows[0].round.scriptId,
  rows=>rows[1].round.category='group',
  rows=>rows[1].binding.configId=rows[0].binding.configId,
  rows=>rows[0].round.routing.tool.id='stone',
  rows=>rows[0].round.routing.tool.uses=0,
  rows=>rows[1].round.events=[{flag:'a',evidence:['unknown']}],
  rows=>rows[0].round.routing.replacements.push({stage:2,flags:[],pool:[{caseRef:'unknown',weight:1}]}),
  rows=>rows[1].round.routing={...rows[0].round.routing,unknown:true},
]) await assert.rejects(make({mutate}));
await assert.rejects(make({story:'unregistered'}));
await assert.rejects(make({story:'ready',mutate:rows=>rows[0].round.routing.replacements[0].public=true}));
const empty=driver(await make({mutate:rows=>rows.at(-1).round.enabled=false}));
const noTarget=empty.finish(empty.launch(7));
assert.equal(empty.free(noTarget).length,0);
for(const cat of ['standard','abnormal']) empty.reject(noTarget,use(noTarget,cat),'noEligibleScript');
const renamed=driver(await make({mutate:rows=>rows[0].round.routing.tool.id='other-trial'}));
renamed.swap(renamed.finish(renamed.launch(7)));
console.log('Invalid registrations rejected, disabled reserve excluded, alternate instance passed');

// At seed 7 the sole reserve brings its own starter. Eight supplies plus the
// pass fit the first stage. The reserved alternative cannot take all nine.
const packed=driver(await make({mutate:(rows,files)=>{
  const row=rows[0],path='/'+row.binding.path;
  const pack=JSON.parse(files.get(path));
  const template=JSON.parse(files.get('/'+rows[1].binding.path)).world.inventory[0];
  for(let i=0;i<8;i++) pack.world.inventory.push({...template,id:'held-'+i});
  row.binding=bind(pack,{parent:row.binding.bundleSha256});
  files.set(path,Buffer.from(json(pack)));
}}));
const full=packed.finish(packed.launch(7));
assert.equal(full.bag.length,9);
const [target]=packed.free(full);
const selected=packed.category(target);
assert.equal(packed.view(full).run.swap.choices.find(c=>c.category===selected).reason.code,'noEligibleScript');
packed.reject(full,use(full,selected),'noEligibleScript');
assert.deepEqual(packed.run(full,'advance').bag,full.bag);
console.log('Incompatible reserve rejected before sampling, direct departure still available');

const story=driver(await make({story:'ready',chaos:true}));
const other=driver(await make({story:'other',chaos:true}));
const challenge=driver(await make({story:'ready',challenge:true,chaos:true}));
const publicSlot=driver(await make({story:'public',chaos:true}));
const checkpoint=(d,seed)=>d.finish(d.run(d.finish(d.launch(seed)),'advance'));
const roll=(planner,seed)=>planner.enterNext(planner.generate(seed),2,[]).stages[2].isChaos;
for(const hit of [true,false]) {
  let seed=0;
  while(Boolean(roll(challenge.planner,seed))!==hit) seed++;
  const forced=checkpoint(story,seed),unmatched=checkpoint(other,seed),normal=checkpoint(challenge,seed);
  assert.deepEqual(forced.flags,['ready']);
  assert.deepEqual(normal.flags,[]);
  assert.deepEqual(forced.plan,normal.plan);
  const category=story.category(story.free(forced)[0]);
  for(const supply of [false,true]) {
    const a=supply?story.run(forced,'resupply'):forced,b=supply?other.run(unmatched,'resupply'):unmatched;
    // The only changed rule input is the private predicate. No UI hints.
    assert.deepEqual(story.view(a),other.view(b));
    story.reject(a,use(a,category),'storyRequired');
    story.cold(a);
    other.swap(b);
  }
  const required=story.run(forced,'advance');
  assert.equal(story.category(required.field.caseId),'story');
  assert.equal(required.plan.cursor,afterDraws(forced,2));
  assert.deepEqual(held(required),held(forced));
  const fixed=checkpoint(publicSlot,seed);
  assert(publicSlot.view(fixed).run.swap.choices.every(c=>c.reason?.code==='fixedStage'));
  publicSlot.reject(fixed,use(fixed,category),'fixedStage');
  const replaced=challenge.swap(normal);
  assert(!replaced.plan.stages[2].isChaos);
  const fallback=challenge.run(normal,'advance');
  assert.equal(Boolean(fallback.plan.stages[2].isChaos),hit);
  assert.equal(fallback.plan.cursor,afterDraws(normal,hit?3:1));
  if(!hit) assert.deepEqual(fallback.plan.stages[2],normal.plan.stages[2]);
  console.log('Hidden/public story and challenge',seed,hit?'chaos':'reservation','swap draws exactly 2');
}
const opening=driver(await make({story:'public',mutate:rows=>rows[0].round.routing.replacements[0].stage=1}));
const first=opening.launch(7);
assert.equal(opening.category(first.field.caseId),'story');
assert.equal(first.plan.cursor,(7+8*0x6d2b79f5)>>>0);
// Planner-only extra slot to observe two consecutive hits on one test identity.
const rules=structuredClone(challenge.config.itinerary);
rules.chaosChances=previewConfig.itinerary.chaosChances.slice(0,4);
const planner=compileItinerary(rules,new Set(Object.keys(challenge.config.cases)),challenge.config.cases);
let repeated=false;
for(let seed=0;seed<512&&!repeated;seed++) {
  const p=planner.enterNext(planner.generate(seed),2,[]);
  const q=planner.enterNext(p,3,[]);
  repeated=p.stages[2].isChaos&&q.stages[3].isChaos&&p.stages[2].caseRef===q.stages[3].caseRef;
}
assert(repeated);
console.log('Opening, repeated chaos control passed');
