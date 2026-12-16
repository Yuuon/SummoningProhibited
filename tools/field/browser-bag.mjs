import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {open} from './local-room.mjs';
import {sample,full,carried,arrival,receipt} from './shared-bag.mjs';

const [source,pw,chrome]=process.argv.slice(2);
const {chromium}=await import(pathToFileURL(resolve(pw)));
const key='summoning-prohibited:single-run:1';
async function play(browser,ctx,direct) {
  const {engine,permit,camera,photos,routes}=ctx;
  const ui=await open(browser,ctx.data);
  const {page,debug,idle,click,dismiss,select,enter}=ui;
  const raw=()=>page.evaluate(k=>localStorage.getItem(k),key);
  async function state() {
    const db=JSON.parse(await raw());
    const saved=JSON.parse((db.active??db.records['summoning-prototype-runtime:room']).rawSave);
    assert.deepEqual(engine.loadV03Save(saved),saved);
    return saved;
  }
  async function cold() {
    const before=await raw();
    await page.reload({waitUntil:'networkidle'});
    await idle();
    if((await debug()).hits.some(h=>h.id==='preview-continue')) await click('preview-continue');
    await dismiss();
    assert.equal(await raw(),before);
    return state();
  }
  async function step(id) {
    const before=await state();
    const view=engine.v03View(before);
    await select(view,id);
    if(id==='return:subject') await click('confirm-ok');
    await dismiss();
    const after=await state();
    assert.equal(after.revision,before.revision+1,id);
    assert.equal(after.field.history.at(-1).id,id);
    return after;
  }
  async function confirm(id) {
    const before=await raw();
    await click(id);
    await click(id+'-cancel');
    assert.equal(await raw(),before);
    await click(id);
    const {x,y,w,h}=(await debug()).hits.find(hit=>hit.id===id+'-ok').cssRect;
    await click(id+'-ok');
    const after=await raw();
    assert.equal((await state()).revision,JSON.parse(JSON.parse(before).active.rawSave).revision+1);
    if(id!=='run-advance') {
      // A second physical click after the receipt renders must not start a
      // new run, depart prematurely, or exchange the same items again.
      await page.mouse.click(x+w/2,y+h/2);
      await idle();
      assert.equal((await state()).revision,JSON.parse(JSON.parse(before).active.rawSave).revision+1,id);
      assert.equal(await raw(),after);
    }
    await dismiss();
    return cold();
  }
  try {
    await enter();
    assert.equal(await raw(),null);
    await click('run-launch');
    await dismiss();
    const start=await state();
    // Use an unmodified browser draw. The pickup is in the first fixture.
    if(start.field.caseId!==ctx.first) return false;
    assert(!carried(start,permit));
    assert.equal(carried(start,camera).usesLeft,full);
    const got=await step(ctx.pickup);
    assert.equal(carried(got,permit).origin,'world');
    assert.equal(carried(got,permit).story,true);
    await step(photos[0]);
    const used=await cold();
    assert.equal(carried(used,camera).usesLeft,full-1);
    console.log('Chrome acquired',permit,camera,full,'->',full-1);
    for(const id of routes[0]) await step(id);
    const between=await cold();
    assert.equal(between.phase,'between');
    assert(between.field.flags.length&&between.field.evidence.length&&between.field.verified);
    async function hasDetails() {
      const before=await raw();
      await click('run-return-details');
      assert.equal((await debug()).dialogKind,'recent-clue-full');
      await click('recent-clue:done');
      assert.equal(await raw(),before);
    }
    await hasDetails();
    let next;
    if(direct) next=await confirm('run-advance');
    else {
      const supply=await confirm('run-resupply');
      assert.equal(supply.phase,'supply');
      receipt(ctx,supply,true,false,full-1);
      await hasDetails();
      await click('run-advance');
      await dismiss();
      next=await cold();
    }
    arrival(ctx,next,direct);
    assert.deepEqual(next.plan,between.plan);
    assert.deepEqual(next.reports,between.reports);
    if(direct) for(const item of between.bag) assert.deepEqual(carried(next,item.instanceId),item);
    console.log('Chrome arrival',direct?'direct':'resupply',next.bag.map(i=>[i.instanceId,i.usesLeft]),next.points);
    const [move,...remaining]=routes[1].slice(4);
    for(const id of routes[1].slice(0,4)) await step(id);
    const atSite=await step(move);
    const actions=engine.v03View(atSite).actions;
    assert.equal(actions.some(a=>a.id===ctx.check&&a.enabled),direct);
    if(direct) assert((await step(ctx.check)).field.flags.includes('checked-material'));
    await step(photos[1]);
    assert.equal(carried(await cold(),camera).usesLeft,direct?full-2:full-1);
    for(const id of remaining) await step(id);
    const end=await cold();
    assert.equal(end.phase,'settlement');
    assert.equal(end.reports.length,2);
    await hasDetails();
    const home=await confirm('run-home');
    assert.equal(home.phase,'room');
    receipt(ctx,home,false,direct,direct?full-2:full-1);
    await hasDetails();
    console.log('Chrome home',home.lastSettlement.returnReceipt,home.points,home.wallet);
    return true;
  } finally {await ui.close()}
}
const browser=await chromium.launch({executablePath:chrome,headless:true,timeout:0,
  args:['--enable-unsafe-swiftshader','--disable-background-networking']});
try {
  for(const direct of [true,false]) {
    const ctx=await sample(source,{rename:!direct});
    while(!await play(browser,ctx,direct)) console.log('Other natural order, using a fresh isolated launch');
  }
} finally {await browser.close()}
