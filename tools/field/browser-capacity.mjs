import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {samples} from './capacity-sample.mjs';
import {afterDraws} from './swap-sample.mjs';
import {open} from './local-room.mjs';

const [source,reference,pw,chrome,...options]=process.argv.slice(2);
const baseline=options[0]==='--baseline';
assert.deepEqual(options,baseline?['--baseline']:[]);
const make=await samples(source,reference);
const {chromium}=await import(pathToFileURL(resolve(pw)));
const key='summoning-prohibited:single-run:1';

const actions=['run-advance','run-resupply'];
const item=(s,id)=>s.bag.find(i=>i.instanceId===id);
const inventory=items=>Object.fromEntries(items.map(i=>[i.instanceId,i.usesLeft]));
async function play(browser,held=6,action) {
  const {engine,config,data,routes}=await make({held,spend:!baseline});
  const full=held===6, supply=action==='run-resupply';
  const {page,enter,debug,idle,click,select,dismiss,close}=await open(browser,data);
  const raw=()=>page.evaluate(k=>localStorage.getItem(k),key);
  const hit=async id=>(await debug()).hits.find(h=>h.id===id);
  async function state() {
    const db=JSON.parse(await raw());
    const s=JSON.parse((db.active??db.records['summoning-prototype-runtime:room']).rawSave);
    assert.deepEqual(engine.loadV03Save(s),s);
    return s;
  }
  async function cold() {
    const before=await raw();
    await page.reload({waitUntil:'networkidle'});
    await idle();
    if(await hit('preview-continue')) await click('preview-continue');
    await dismiss();
    assert.equal(await raw(),before);
    return state();
  }
  async function finish(start) {
    let s=start;
    for(const id of routes.get(start.field.caseId)) {
      await select(engine.v03View(s),id);
      if(id==='return:subject') await click('confirm-ok');
      await dismiss();
      const after=await state();
      assert.equal(after.revision,s.revision+1,id);
      assert.equal(after.field.history.at(-1).id,id);
      assert.deepEqual(after.plan,start.plan);
      s=after;
    }
    assert.equal(s.reports.length,start.index+1);
    return cold();
  }
  async function betweenPanel(bytes) {
    for(const id of actions) assert(await hit(id),id);
    assert.equal((await debug()).dialogError,null);
    assert.equal(await raw(),bytes);
  }
  async function cancel(id,bytes) {
    await click(id+'-cancel');
    await betweenPanel(bytes);
    assert.equal((await cold()).phase,'between');
    await betweenPanel(bytes);
  }
  async function refuse(id,bytes) {
    await click(id);
    assert.equal(await raw(),bytes);
    await click(id+'-ok');
    const message=(await debug()).dialogError;
    assert.match(message,baseline?/手提箱装不下/:/调整寄存或取回/);
    assert.equal(await raw(),bytes);
    await cancel(id,bytes);
    console.log('Chrome refused',id,'unchanged after reload');
    return message;
  }
  async function choose(bytes,id) {
    await click(action);
    await click('run-capacity');
    assert(!await hit('run-capacity-ok'));
    await click('run-capacity-item:'+id);
    assert(await hit('run-capacity-ok'));
    assert.equal(await raw(),bytes);
  }
  async function commit(button,before,id) {
    const revision=JSON.parse(await raw()).revision;
    const target=await hit(button);
    assert(target,button);
    const {x,y,w,h}=target.cssRect;
    await click(button);
    const bytes=await raw();
    assert.equal(JSON.parse(bytes).revision,revision+1,button);
    // Repeat the physical click after the next screen has rendered.
    await page.mouse.click(x+w/2,y+h/2);
    await idle();
    assert.equal(await raw(),bytes,button);
    await dismiss();
    const live=await debug();
    const s=await cold();
    assert.equal(s.revision,before.revision+1);
    assert.equal(s.history.at(-1).actionId,id);
    assert.deepEqual(s.history.at(-1).args,button==='run-capacity-ok'?{transfer:['held-0']}:{});
    if(id==='advance') for(const view of [live,await debug()]) {
      assert.equal(view.caseId,s.field.caseId);
      assert.equal(view.revision,s.revision);
      assert.deepEqual(inventory(view.boxSlots),s.field.inventory);
    }
    return s;
  }
  function checkKit(first,s,refill) {
    const arrived=s.phase!=='supply';
    assert.deepEqual(s.bureauHold??[],full?[item(first,'held-0')]:[]);
    assert.equal(s.bag.length,first.bag.length-Number(full)+Number(arrived));
    for(const original of first.bag) {
      const {instanceId:id}=original;
      if(full&&id==='held-0') assert(!item(s,id));
      else assert.deepEqual(item(s,id),{...original,usesLeft:refill?original.maxUses:original.usesLeft});
    }
    if(arrived) assert.equal(item(s,'new-0').usesLeft,null);
    if(s.phase==='field') {
      assert.deepEqual(s.field.inventory,inventory(s.bag));
      assert(Object.hasOwn(s.field.inventory,'held-1'));
    }
  }
  try {
    await enter();
    assert.equal(await raw(),null);
    await click('run-launch');
    await dismiss();
    const start=await state();
    assert.equal(start.phase,'field');
    assert.equal(start.index,0);
    assert(['standard','abnormal'].includes(config.cases[start.field.caseId].category));
    console.log('Natural launch',action??'baseline',held,start.field.caseId);
    const first=await finish(start);
    assert.equal(first.phase,'between');
    assert.deepEqual(first.flags,['ready']);
    const bytes=await raw();
    await betweenPanel(bytes);
    assert.equal(first.bag.length,held+3);
    if(baseline) {
      for(const id of actions) await refuse(id,bytes);
      return;
    }
    const camera=start.bag.find(i=>i.maxUses!==null&&i.instanceId!==config.swapTool.id);
    assert.deepEqual(item(first,camera.instanceId),{...camera,usesLeft:camera.maxUses-1});
    if(full) {
      const message=await refuse(action,bytes);
      await choose(bytes,'held-1');
      await click('run-capacity-ok');
      assert.equal((await debug()).dialogError,message);
      assert.equal(await raw(),bytes);
      await cancel('run-capacity',bytes);
      await choose(bytes,'held-0');
      await cancel('run-capacity',bytes);
      await choose(bytes,'held-0');
    } else {
      await click(action);
      assert.equal(await raw(),bytes);
    }
    let next=await commit(full?'run-capacity-ok':action+'-ok',first,action.slice(4));
    if(supply) {
      assert.equal(next.phase,'supply');
      assert.deepEqual(next.plan,first.plan);
      checkKit(first,next,true);
      next=await commit('run-advance',next,'advance');
    }
    assert.equal(next.phase,'field');
    assert.equal(next.index,1);
    assert.equal(config.cases[next.field.caseId].category,'story');
    assert.equal(next.plan.stages[1].caseRef,next.field.caseId);
    assert.equal(next.plan.stages[1].replacement,true);
    assert.equal(next.plan.cursor,afterDraws(first,2));
    assert.deepEqual(next.reports,first.reports);
    assert.deepEqual(next.field.history,[]);
    checkKit(first,next,supply);
    const end=await finish(next);
    assert.equal(end.phase,'settlement');
    checkKit(first,end,supply);
    await click('run-home');
    const room=await commit('run-home-ok',end,'home');
    assert.equal(room.phase,'room');
    assert.equal(room.lastSettlement.finished,true);
    assert.deepEqual(room.lastSettlement.reports,end.reports);
    checkKit(first,room,true);
    console.log('Chrome settled',action,first.bag.length,'->',next.bag.length,next.field.caseId);
  } finally {await close()}
}
const browser=await chromium.launch({executablePath:chrome,headless:true,timeout:0,
  args:['--enable-unsafe-swiftshader','--disable-background-networking']});
try {
  if(baseline) await play(browser);
  else for(const held of [6,5,4]) for(const action of actions) await play(browser,held,action);
} finally {await browser.close()}
