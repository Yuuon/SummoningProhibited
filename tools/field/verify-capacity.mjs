import assert from 'node:assert/strict';
import {samples} from './capacity-sample.mjs';
import {samples as swapSamples,afterDraws,pass} from './swap-sample.mjs';
import {bind} from './build.mjs';
import {json} from './producer.mjs';
import {validPlacements} from '../../dist/v03-packing.mjs';
import {createV03SlotCoordinator} from '../../dist/v03-storage.mjs';

const args=process.argv.slice(2),make=await samples(...args);
const cmd=(s,actionId,args={})=>({type:'run',actionId,args,revision:s.revision});
const move=(...transfer)=>({transfer});
const all=s=>[...s.bag,...s.bureauHold??[]];
const item=(s,id)=>all(s).find(i=>i.instanceId===id);
const camera='camera-1';
function driver({engine,config,routes}) {
  const view=s=>engine.v03View(s);
  const cold=s=>{
    const raw=JSON.stringify(s),saved=engine.loadV03Save(raw);
    assert.equal(JSON.stringify(saved),raw);
    return saved;
  };
  function send(s,c) {
    const before=JSON.stringify(s),r=engine.v03Dispatch(s,c);
    assert(r.ok,JSON.stringify([c,r.reason]));
    assert.equal(JSON.stringify(s),before);
    assert.equal(r.state.revision,s.revision+1);
    assert(!engine.v03Dispatch(r.state,c).ok);
    assert(validPlacements(r.state.bag,r.state.bag));
    assert.equal(new Set(all(r.state).map(i=>i.instanceId)).size,all(r.state).length);
    return r.state;
  }
  const run=(s,...args)=>cold(send(s,cmd(s,...args)));
  function finish(s) {
    for(const actionId of routes.get(s.field.caseId)) {
      const a=view(s).actions.find(a=>a.id===actionId);
      assert(a?.enabled,actionId);
      s=send(s,{actionId,type:a.type,revision:s.revision,args:a.args});
    }
    return cold(s);
  }
  function reject(s,id,args={},code='arrivalBoxFull') {
    const before=JSON.stringify(s),r=engine.v03Dispatch(s,cmd(s,id,args));
    assert(!r.ok,id);
    assert.equal(r.reason.code,code);
    assert.equal(JSON.stringify(r.state),before);
    assert.equal(JSON.stringify(s),before);
    return r.reason.text;
  }
  // Only control launch entropy for paired runs. Never supply a draw or save.
  function launch(seed) {
    try {
      if(seed!==undefined) crypto.getRandomValues=a=>a.fill(seed);
      return run(engine.createV03Run(),'launch');
    } finally {delete crypto.getRandomValues}
  }
  return {engine,config,view,launch,finish,run,reject,cold};
}

const trial=await swapSamples(...args);
const small=driver(await trial({stages:2,story:'ready'}));
const normal=small.finish(small.launch());
assert.equal(small.config.cases[small.run(normal,'advance').field.caseId].category,'story');
const d=driver(await make());
const full=d.finish(d.launch());
assert.equal(full.phase,'between');
assert.deepEqual(full.flags,['ready']);
assert.equal(full.bag.length,9);
d.reject(full,'advance');
d.reject(full,'resupply');
console.log('Original sample fits. Legal 9 + 1 from fresh launch:',full.field.caseId,'advance and resupply both refuse.');
if(args.includes('--baseline')) process.exit(0);

const incompatible={name:'TypeError',message:'现场调度配置不兼容，必要支给无法装入手提箱。'};
await assert.rejects(make({incoming:7}),incompatible);
await assert.rejects(make({incoming:7,story:'public'}),incompatible);
for(const options of [{challenge:true},{story:'other'}])
  await make({incoming:7,...options});

// On the first draw there is no earlier kit. Change only the topic requirement.
const opener={incoming:7,stage:1,story:'public'};
await assert.rejects(make(opener),{
  name:'TypeError',message:'现场必要物品未配发：held-1',
  cause:{stage:1,caseRef:'local-check-2',completed:[],missing:['held-1']},
});
const issued=driver(await make({...opener,topicItem:'new-0'}));
const opening=issued.launch();
assert.equal(issued.config.cases[opening.field.caseId].category,'story');
assert.deepEqual(opening.bag.map(i=>i.instanceId).sort(),
  [pass.id,'stone',...Array.from({length:7},(_,i)=>'new-'+i)].sort());
assert(Object.hasOwn(opening.field.inventory,'new-0'));
const closed=issued.finish(opening);
assert.equal(closed.field.phase,'complete');
assert.equal(closed.phase,'between');
console.log('Stage 1 refused missing held-1 and closed with issued new-0 in a full box.');

const limit=driver(await make({incoming:6}));
const start=limit.finish(limit.launch(7));
const choices=limit.view(start).run.capacity.map(i=>i.instanceId);
assert.equal(choices.length,8);
const deposit=choices.filter(id=>id!=='held-1'&&id!=='stone');
for(const action of ['advance','resupply']) {
  for(let mask=0;mask<2**choices.length;mask++) {
    const ids=choices.filter((_,i)=>mask&(1<<i));
    if(ids.length===deposit.length&&ids.every(id=>deposit.includes(id))) continue;
    limit.reject(start,action,ids.length?move(...ids):{});
  }
  const committed=limit.run(start,action,move(...deposit));
  const next=action==='advance'?committed:limit.run(committed,'advance');
  assert.equal(limit.config.cases[next.field.caseId].category,'story');
  assert.deepEqual(next.bag.map(i=>i.instanceId).sort(),
    [pass.id,'stone','held-1',...Array.from({length:6},(_,i)=>'new-'+i)].sort());
  assert.equal(limit.finish(next).phase,'settlement');
}
console.log('Impossible load refused at registration, exact load passed 1/256 selections per departure');

// Two 2x2 pieces and the pass total nine cells but cannot tile the box.
// Only the first regular case emits ready. A different source cannot
// precede that story until there is a slot for both cases.
function branch(stages,fromChaos=false) {
  return trial({stages,story:'ready',chaos:true,mutate(rows,files) {
    const read=row=>JSON.parse(files.get('/'+row.binding.path));
    const template=read(rows[1]).world.inventory[0];
    const source=fromChaos?rows.find(r=>r.round.category==='chaos'):rows[1];
    rows[0].round.events[0].evidence=read(rows[0]).world.identityProof;
    for(const row of rows.slice(1)) row.round.events=[];
    for(const row of [source,rows.find(r=>r.round.category==='story')]) {
      const pack=read(row);
      const story=row.round.category==='story';
      pack.world.inventory.push({...template,id:story?'starter':'prior',width:2,height:2});
      if(story) pack.interactions={flags:[],actions:[{id:'observe',verb:'survey',target:'sample-0',at:pack.start,
        outcomes:[{id:'seen',cost:1,when:{items:['prior']}},{id:'other',cost:1}]}]};
      row.binding=bind(pack,{parent:row.binding.bundleSha256});
      files.set('/'+row.binding.path,Buffer.from(json(pack)));
    }
  }});
}
const separate=driver(await branch(2));
const arrival=separate.run(separate.finish(separate.launch(7)),'advance');
assert.equal(separate.config.cases[arrival.field.caseId].category,'story');
assert(!item(arrival,'prior')&&!Object.hasOwn(arrival.field.inventory,'prior'));
await assert.rejects(branch(3),incompatible);
await branch(3,true); // Chaos can first occur at slot three, after this prefix.
await assert.rejects(branch(4,true),incompatible);
console.log('Conditional outcome, mutually exclusive sources, earlier chaos and non-tiling shapes passed');

for(const held of [4,5]) {
  const room=driver(await make({held}));
  const s=room.finish(room.launch());
  for(const from of [s,room.run(s,'resupply')]) {
    const next=room.run(from,'advance');
    assert.equal(next.bag.length,held+4);
    assert(!next.bureauHold);
    assert.equal(next.plan.cursor,afterDraws(s,2));
    assert.equal(room.finish(next).phase,'settlement');
  }
}
const wide=driver(await make({wide:true,held:5,incoming:2}));
const packed=wide.finish(wide.launch());
wide.reject(packed,'advance',move('held-2'));
const fit=wide.run(packed,'advance',move('held-0'));
assert.deepEqual(fit.bureauHold,[item(packed,'held-0')]);
assert.equal(fit.bag.length,9);
console.log('Spare / exact / rotated 2-cell supply, insufficient and exact removal passed');

const world=driver(await make({held:5,material:true,incoming:2}));
const loaded=world.finish(world.launch(7)),permit='royal-warrant';
assert(item(loaded,permit).story);
assert(!world.view(loaded).run.capacity.some(i=>i.instanceId===permit));
for(const action of ['advance','resupply']) world.reject(loaded,action,move('held-0',permit));
const direct=world.run(loaded,'advance',move('held-0','held-2'));
assert.deepEqual(item(direct,permit),item(loaded,permit));
const bureau=world.run(loaded,'resupply',move('held-0'));
assert.deepEqual(bureau.returnReceipt,world.view(loaded).run.returnPreview);
assert.deepEqual(bureau.returnReceipt.exchange.map(i=>i.instanceId),[permit]);
assert(!item(bureau,permit));
assert.equal(world.run(world.finish(world.run(bureau,'advance')),'home').points,bureau.points);
console.log('World pickup protected, retained on direct and exchanged once on return');

// Seed 4 would hit chaos at the third stage. All observations, including
// selectable supplies, must match before the player commits an operation.
const options={stages:3,spend:true};
const [forced,other]=await Promise.all(['ready','other'].map(async story=>driver(await make({...options,story}))));
const checkpoint=d=>d.finish(d.run(d.finish(d.launch(4)),'advance'));
const s=checkpoint(forced),miss=checkpoint(other);
assert.deepEqual(s.flags,['ready']);
assert.deepEqual(forced.view(s),other.view(miss));
assert(other.run(miss,'advance').plan.stages[2].isChaos);
const {run,view,cold,reject,finish}=forced;
const before=JSON.stringify(s);
const preview=view(s).run.capacity;
assert(!JSON.stringify(preview).includes('new-0'));
assert(preview.some(i=>i.instanceId==='held-1'));
assert(!preview.some(i=>i.instanceId===pass.id));
const swap=view(s).run.swap.choices.find(c=>!c.reason);
reject(s,'swap',{id:pass.id,category:swap.category},'storyRequired');
assert.equal(item(s,camera).usesLeft,3);
for(const action of ['advance','resupply']) {
  const refusal=reject(s,action);
  for(const id of [pass.id,'held-1','stone','unknown',camera])
    assert.equal(reject(s,action,move(id,id===camera?camera:'held-0')),refusal);
  reject(s,action,{transfer:[camera],extra:true},'unavailable');
  reject(s,action,{transfer:camera},'unavailable');
  const direct=action==='advance';
  const committed=run(cold(s),action,move(camera));
  assert.deepEqual(committed.bureauHold,[{...item(s,camera),usesLeft:direct?3:5}]);
  if(!direct) {
    assert.deepEqual(committed.plan,s.plan);
    assert.deepEqual(committed.returnReceipt,view(s).run.returnPreview);
    assert.equal(committed.points,s.points+view(s).run.reportPoints);
    reject(committed,'advance',move(camera));
    const retrieved=run(committed,'advance',move(camera,'held-0'));
    assert.equal(retrieved.field.inventory[camera],5);
    assert.deepEqual(retrieved.bureauHold,[item(s,'held-0')]);
  }
  const next=direct?committed:run(committed,'advance');
  assert.equal(next.plan.cursor,afterDraws(s,2));
  assert.deepEqual(next.plan.stages.slice(0,2),s.plan.stages.slice(0,2));
  assert.equal(forced.config.cases[next.field.caseId].category,'story');
  assert(!Object.hasOwn(next.field.inventory,camera));
  assert.deepEqual(item(next,pass.id),item(s,pass.id));
  const end=finish(next),home=run(end,'home'),receipt=home.lastSettlement.returnReceipt;
  assert.deepEqual(receipt,view(end).run.returnPreview);
  assert.equal(receipt.keep.length,10);
  assert.equal(receipt.refills.find(i=>i.instanceId===camera).from,direct?3:5);
  assert.deepEqual(home.bureauHold,[{...item(s,camera),usesLeft:5}]);
  assert.equal(home.points,next.points);
  assert(!run(home,'launch').bureauHold);
  assert.equal(JSON.stringify(s),before);
}
console.log('Private flags, blocked swap, direct / resupply, two story draws, cold retrieval and home passed');

const mid=driver(await make({stages:3,stage:2,spend:true}));
const first=mid.finish(mid.launch(0));
const second=mid.finish(mid.run(first,'advance',move(camera)));
mid.reject(second,'advance');
mid.reject(second,'resupply');
const resumed=mid.run(second,'advance',move(camera,'new-0'));
assert.equal(resumed.field.inventory[camera],4);
assert.equal(mid.finish(resumed).phase,'settlement');
const rest=mid.run(second,'resupply',move(camera,'new-0'));
assert.equal(mid.run(rest,'advance').field.inventory[camera],5);
console.log('Reissued starter requires explicit retrieval, charges preserved until return');

// Exercise the real save coordinator on an empty in-memory slot. Derive all
// commands from a new launch. A cancelled selection never enters the ledger.
const disk=new Map();
let writes=0,fail=false;
const storage={getItem:k=>disk.get(k)??null,removeItem:k=>disk.delete(k),
  setItem(k,v){if(fail) throw Error('write failed'); writes++; disk.set(k,v)}};
const slot=()=>createV03SlotCoordinator({engine:d.engine,storage,saveKey:'test',homeKey:'test-home',
  locks:{request:(_key,_mode,work)=>work()}});
const tab=slot();
const commit=c=>tab.commitCommand({sourceRevision:c.revision,buildCommand:()=>c});
assert.equal((await tab.boot()).status,'ok');
let result=await commit(cmd(d.engine.createV03Run(),'launch'));
for(const c of d.finish(result.state).history.slice(1)) result=await commit(c);
const at=result.state,raw=disk.get('test'),count=writes;
const confirm=cmd(at,'advance',move('held-0'));
try {
  crypto.getRandomValues=()=>assert.fail('unexpected entropy');
  const selected=d.view(at).run.capacity.filter(i=>i.instanceId==='held-0');
  assert.equal(selected.length,1);
  assert.deepEqual((await slot().boot()).state,at);
  assert.equal((await commit(cmd(at,'advance',move('held-1')))).status,'rejected');
  fail=true;
  assert.equal((await commit(confirm)).status,'write-failed');
  fail=false;
  assert.equal(disk.get('test'),raw);
  assert.equal(writes,count);
  const saved=await commit(confirm);
  assert.equal(saved.status,'ok');
  assert.equal(saved.state.revision,at.revision+1);
  assert.notEqual((await commit(confirm)).status,'ok');
  assert.deepEqual((await slot().boot()).state,saved.state);
  assert.equal(writes,count+1);
} finally {delete crypto.getRandomValues}
console.log('Empty slot: preview, cold re-entry, rejection, failed write, retry and stale command passed');
