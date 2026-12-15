import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {samples,afterDraws} from './swap-sample.mjs';
import {open} from './local-room.mjs';
import {canvasDriver} from './canvas-driver.mjs';

const [source,reference,pw,chrome]=process.argv.slice(2);
const make=await samples(source,reference);
const {chromium}=await import(pathToFileURL(resolve(pw)));
const key='summoning-prohibited:single-run:1';
async function play(browser,{engine,config,data,routes},hidden=false) {
  const context=await browser.newContext({viewport:{width:1440,height:810}});
  const {page,enter,debug,idle,click,select,dismiss,close}=await open(context,data);
  const raw=()=>page.evaluate(key=>localStorage.getItem(key),key);
  const state=async()=>{
    const db=JSON.parse(await raw());
    const s=JSON.parse((db.active??db.records['summoning-prototype-runtime:room']).rawSave);
    assert.deepEqual(engine.loadV03Save(s),s);
    return s;
  };
  const hits=async id=>(await debug()).hits.find(h=>h.id===id);
  async function cold() {
    const before=await raw();
    await page.reload({waitUntil:'networkidle'});
    await idle();
    if(await hits('preview-continue')) await click('preview-continue');
    await dismiss();
    assert.equal(await raw(),before);
    return state();
  }
  async function finish() {
    const current=await state();
    assert.equal(current.phase,'field');
    for(const id of routes.get(current.field.caseId)) {
      const s=await state();
      await select(engine.v03View(s),id);
      if(id==='return:subject') await click('confirm-ok');
      await dismiss();
      const after=await state();
      assert.equal(after.revision,s.revision+1,id);
      assert.equal(after.field.history.at(-1).id,id);
    }
    const saved=await cold();
    assert.equal(saved.reports.length,current.index+1);
    console.log('Chrome closed',saved.field.caseId,saved.phase);
    return saved;
  }
  const held=s=>s.bag.find(i=>i.instanceId===config.swapTool.id);
  const free=s=>Object.keys(config.cases).filter(id=>['standard','abnormal'].includes(config.cases[id].category)&&
    !s.plan.stages.some(slot=>slot.caseRef===id));
  async function tap(hit) {
    const {x,y,w,h}=hit.cssRect;
    await page.mouse.click(x+w/2,y+h/2);
    await idle();
  }
  async function swap(before,blocked=false) {
    const snapshot=await raw();
    const [reserve]=free(before);
    assert.equal(free(before).length,1);
    const category=config.cases[reserve].category;
    const chosen='run-swap-'+category;
    await click('run-swap');
    const other=await hits('run-swap-'+(category==='standard'?'abnormal':'standard'));
    // Disabled controls are painted but never registered in the hit list.
    assert.equal(other,undefined);
    const box=(await hits(chosen)).cssRect;
    await tap({cssRect:{...box,y:box.y+(category==='standard'?104:-104)*box.h/46}});
    assert(!(await hits('run-swap-ok')));
    assert.equal(await raw(),snapshot);
    await click(chosen);
    await click('run-swap-cancel');
    assert.equal(await raw(),snapshot);
    await click('run-swap');
    await click(chosen);
    const ok=await hits('run-swap-ok');
    assert.equal(await raw(),snapshot);
    if(!blocked&&before.phase==='between') {
      // Fail exactly one write to this disposable origin, then re-open the
      // same real checkpoint and try to commit it from two tabs.
      await page.evaluate(key=>{
        const write=Storage.prototype.setItem;
        Storage.prototype.setItem=function(k,value) {
          if(k!==key) return write.call(this,k,value);
          Storage.prototype.setItem=write;
          throw new DOMException('test','QuotaExceededError');
        };
      },key);
      await tap(ok);
      assert.equal(await raw(),snapshot);
      await cold();
      await click('run-swap');
      await click(chosen);
      const otherPage=await context.newPage(),peer=canvasDriver(otherPage);
      try {
        await otherPage.goto(page.url(),{waitUntil:'networkidle'});
        await peer.idle();
        if((await peer.debug()).hits.some(h=>h.id==='preview-continue')) await peer.click('preview-continue');
        await peer.dismiss();
        await peer.click('run-swap');
        await peer.click(chosen);
        assert.equal(await raw(),snapshot);
        await Promise.all([tap(ok),peer.click('run-swap-ok')]);
        assert.equal(JSON.parse(await raw()).revision,JSON.parse(snapshot).revision+1);
        console.log('Write rejection preserved bytes. Two tabs committed once');
      } finally {await otherPage.close()}
    } else {
      await tap(ok);
      await tap(ok);
    }
    if(blocked) {
      assert.equal(await raw(),snapshot);
      await click('run-swap-cancel');
      return cold();
    }
    await dismiss();
    const s=await cold();
    assert.equal(s.field.caseId,reserve);
    assert.equal(s.index,before.index+1);
    assert.deepEqual(s.field.evidence,[]);
    assert.deepEqual(s.field.flags??[],[]);
    assert.equal(s.revision,before.revision+1);
    assert.deepEqual(held(s),{...held(before),usesLeft:held(before).usesLeft-1});
    assert.equal(s.plan.cursor,afterDraws(before,2));
    assert.equal(s.history.at(-1).actionId,'swap');
    assert.deepEqual(free(s),[before.plan.stages[s.index].caseRef]);
    console.log('Chrome swap',category,reserve,held(before).usesLeft,'->',held(s).usesLeft,'released',free(s));
    return s;
  }
  try {
    await enter();
    assert.equal(await raw(),null);
    await click('run-launch');
    await dismiss();
    const start=await state();
    console.log('Natural launch',start.plan.stages.map(x=>x.caseRef));
    const first=await finish();
    if(hidden) {
      const refused=await swap(first,true);
      assert.deepEqual(refused,first);
      await click('run-advance');
      await click('run-advance-ok');
      await dismiss();
      const next=await cold();
      assert.equal(config.cases[next.field.caseId].category,'story');
      assert.deepEqual(held(next),held(first));
      console.log('Hidden refusal unchanged, mandatory slot entered');
    } else {
      await swap(first);
      const second=await finish();
      await click('run-swap');
      for(const c of ['standard','abnormal']) assert.equal(await hits('run-swap-'+c),undefined);
      await click('run-swap-cancel');
      assert.deepEqual(await state(),second);
      await click('run-resupply');
      await click('run-resupply-ok');
      const supply=await cold();
      assert.equal(held(supply).usesLeft,config.swapTool.uses);
      assert.deepEqual(supply.plan,second.plan);
      const third=await swap(supply);
      assert.equal(third.field.caseId,start.plan.stages[1].caseRef);
      assert.equal(new Set(third.plan.stages.map(slot=>config.cases[slot.caseRef].scriptId)).size,3);
    }
    const end=await finish();
    assert.equal(end.phase,'settlement');
    await click('run-home');
    await click('run-home-ok');
    const room=await cold();
    assert.equal(room.lastSettlement.reports.length,start.plan.stages.length);
    assert.equal(held(room).usesLeft,config.swapTool.uses);
    console.log('Chrome settled',room.lastSettlement.reports.length);
  } finally {await close();await context.close()}
}
const browser=await chromium.launch({executablePath:chrome,headless:true,timeout:0,
  args:['--enable-unsafe-swiftshader','--disable-background-networking']});
try {
  await play(browser,await make());
  await play(browser,await make({stages:2,reserve:false,story:'ready'}),true);
} finally {await browser.close()}
