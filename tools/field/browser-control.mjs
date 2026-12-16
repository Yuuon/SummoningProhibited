import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {openFieldRoom} from './browser.mjs';
import {controlSample} from './control-sample.mjs';

const [source,pw,chrome]=process.argv.slice(2);
assert(source&&pw&&chrome,'Usage: node tools/field/browser-control.mjs CANDIDATE_DATA PLAYWRIGHT_MODULE CHROME');
const sample=await controlSample(source);
const {engine,rows,routes}=sample;
const {chromium}=await import(pathToFileURL(resolve(pw)));
const browser=await chromium.launch({executablePath:chrome,headless:true,timeout:0,
  args:['--enable-unsafe-swiftshader','--disable-background-networking']});

async function exercise(route) {
  const {page,raw,state,resume,debug,enter,click,select,dismiss,seen,close,idle}=await openFieldRoom(browser,sample);
  const escape=async()=>{await page.keyboard.press('Escape');await idle()};
  const hit=async id=>(await debug()).hits.find(h=>h.id===id);
  const menu=async target=>{
    await click('scene:'+target);
    await click('radial:action');
    assert.equal((await debug()).dialogKind,'field-choices');
    return (await debug()).hits;
  };
  async function locked(target) {
    const bytes=await raw();
    const option=(await menu(target)).find(h=>h.actionId==='return:'+target);
    assert(option?.disabled);
    assert.match(option.disabledReason,/同意或制伏/);
    const {x,y,w,h}=option.cssRect;
    await page.mouse.click(x+w/2,y+h/2);
    await idle();
    assert.equal((await debug()).dialogKind,'field-choices');
    await click('field:back');
    await escape();
    assert.equal(await raw(),bytes);
  }
  async function step(id,{cancel=false,wrong=false}={}) {
    const before=await state(),bytes=await raw(),v=engine.v03View(before);
    const action=v.actions.find(a=>a.id===id);
    assert(action?.enabled,id);
    await select(v,id);
    if(action.requiresConfirmation) {
      assert.equal((await debug()).confirmMode,action.fieldReturn?'field-return':'field-action',id);
      assert.equal(await raw(),bytes);
      if(cancel) {
        await click('confirm-cancel');
        assert.equal(await raw(),bytes);
        const choice=(await debug()).hits.find(h=>h.actionId===id&&!h.label.includes('回顾'));
        assert(choice,id);
        await click(choice.id);
        assert.equal((await debug()).dialogKind,'confirm');
      }
      if(action.fieldReturn&&!wrong) {
        // Repeat the physical submission at the same point, outside the
        // next panel's controls. Only one filing may reach the ledger.
        const {x,y,w,h}=(await hit('confirm-ok')).cssRect;
        await page.mouse.dblclick(x+w/2,y+h-5);
        await idle();
      } else await click('confirm-ok');
    }
    if(wrong) {
      assert.match((await debug()).dialogText,/不是本案的送还对象/);
      await dismiss();
      assert.equal(await raw(),bytes);
      return before.field;
    }
    await dismiss();
    const after=await state();
    assert.equal(after.revision,before.revision+1,id);
    assert.equal(after.field.history.at(-1).id,id);
    assert.deepEqual(after,engine.v03Dispatch(before,{revision:before.revision,actionId:id,type:action.type,args:action.args}).state);
    return after.field;
  }
  async function fight(target,move) {
    let reviewed=false,recovered=false;
    for(;;) {
      let f=await step('engage:'+target,{cancel:true});
      const roll='roll:'+target;
      while(f.control.active) {
        assert.deepEqual(engine.v03View(await state()).actions.map(a=>a.id),[roll]);
        f=await step(roll,{cancel:!reviewed});
        if(f.control.active&&!reviewed) {
          await resume();
          const choices=(await menu(target)).filter(h=>h.actionId===roll);
          const past=choices.find(h=>h.label.includes('回顾'));
          assert(past&&choices.some(h=>!h.label.includes('回顾')));
          await click(past.id);
          assert.equal((await debug()).dialogText,f.notice);
          await escape();
          await click('field:back');
          await escape();
          assert.deepEqual((await state()).field,f);
          reviewed=true;
        }
      }
      assert(!f.verified&&!f.consentReceipt&&!f.report&&!f.evidence.length&&!f.selected);
      if(f.people[target]==='controlled') {
        assert.equal(f.control.encounter.lastRoll.outcome,'victory');
        assert(reviewed);
        await resume();
        return recovered;
      }
      assert.equal(f.control.encounter.lastRoll.outcome,'recovered');
      assert(!f.control.receipts.some(r=>r.target===target));
      recovered=true;
      await resume();
      await step(move);
    }
  }
  try {
    await enter();
    assert.equal(await raw(),null);
    // Supply only the one Uint32 used by a new launch. The ordinary room
    // generates both field seeds, saves the command and owns all replays.
    const draw=route==='retry'?16:2;
    await page.evaluate(draw=>{
      const original=crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues=a=>{
        if(!(a instanceof Uint32Array&&a.length===1)) return original(a);
        delete crypto.getRandomValues;
        return a.fill(draw);
      };
    },draw);
    await click('run-launch');
    await dismiss();
    const initial=await state();
    assert.equal(initial.history[0].draw,draw);
    assert.deepEqual(initial.plan.stages.map(s=>s.caseRef).sort(),rows.map(r=>r.id).sort());
    assert(seen.includes('/fixed-pack.mjs')&&rows.every(r=>seen.includes('/'+r.binding.path)));
    for(const [i,{caseRef}] of initial.plan.stages.entries()) {
      if(i) {
        await click('run-advance');
        await click('run-advance-ok');
        await dismiss();
      }
      const start=await state(),{real,other,move,voluntary}=routes.get(caseRef);
      assert.equal(start.field.caseId,caseRef);
      assert.deepEqual(start.field.history,[]);
      if(route==='voluntary') {
        for(const id of voluntary.slice(0,-1)) await step(id);
        const f=(await resume()).field;
        assert(f.consentReceipt.consent&&f.verified===real&&!f.control.receipts.length);
      } else {
        await step(move);
        await locked(real);
        if(route==='retry') {
          assert(await fight(other,move));
          await step('return:'+other,{cancel:true,wrong:true});
          await locked(real);
        }
        await fight(real,move);
        const s=await state();
        assert.deepEqual(s.flags,[]);
        assert.equal(s.reports.length,i);
        assert.equal(s.field.people[real],'controlled');
      }
      await step('return:'+real,{cancel:true});
      const end=await resume(),report=end.reports[i];
      assert.equal(end.reports.length,i+1);
      assert.equal(end.phase,i?'settlement':'between');
      assert.equal(report.returnAuthorization.kind,route==='voluntary'?'voluntary':'controlled');
      assert.deepEqual(report.returnAuthorization,end.field.report.returnAuthorization);
      assert(!(await hit('confirm-ok')));
      await click(i?'run-report-'+i:'run-report');
      assert((await debug()).dialogText.includes(report.breakdown.solution));
      await escape();
      console.log('Chrome',route,caseRef,report.breakdown.solution,end.field.elapsed);
    }
    await click('run-home');
    const home=await state();
    assert(home.lastSettlement.finished&&home.lastSettlement.reports.length===2);
  } finally {await close()}
}
try {
  for(const route of ['voluntary','direct','retry']) await exercise(route);
} finally {await browser.close()}
