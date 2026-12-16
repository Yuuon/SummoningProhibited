import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {openFieldRoom} from './browser.mjs';
import {consentSample,acceptPath,checkAcceptReceipt} from './consent-sample.mjs';

const [source,pw,chrome]=process.argv.slice(2);
assert(source&&pw&&chrome,'Usage: node tools/field/browser-consent.mjs CANDIDATE_DATA PLAYWRIGHT_MODULE CHROME');
const ordinary=await consentSample(source),mirror=await consentSample(source,{swap:true});
const automatic=await consentSample(source,{openingOnIdentity:true});
const {chromium}=await import(pathToFileURL(resolve(pw)));
const browser=await chromium.launch({executablePath:chrome,headless:true,timeout:0,
  args:['--enable-unsafe-swiftshader','--disable-background-networking']});
const previews=new Map();

async function exercise(sample,route,contact=false) {
  const {engine,rows,routes}=sample;
  const {page,enter,click,idle,select,raw,state,debug,dismiss,resume,seen,close}=await openFieldRoom(browser,sample);
  const escape=async()=>{await page.keyboard.press('Escape');await idle()};
  const hit=async id=>(await debug()).hits.find(h=>h.id===id);
  const choice=async id=>(await debug()).hits.find(h=>h.actionId===id&&!h.label.includes('回顾'));
  async function locked(target,id) {
    const bytes=await raw();
    await click('scene:'+target);
    await click(id.startsWith('return:')?'radial:action':'radial:talk');
    const entry=await choice(id);
    assert(entry?.disabled,id);
    assert.match(entry.disabledReason,/现场条件|同意或制伏/);
    const {x,y,w,h}=entry.cssRect;
    await page.mouse.click(x+w/2,y+h/2);
    await idle();
    assert.equal((await debug()).dialogKind,'field-choices');
    await click('field:back');
    await escape();
    assert.equal(await raw(),bytes);
  }
  async function step(id,compare=false) {
    const before=await state(),bytes=await raw(),v=engine.v03View(before);
    const a=v.actions.find(a=>a.id===id);
    assert(a?.enabled,id);
    await select(v,id);
    if(a.requiresConfirmation) {
      const mode=a.fieldReturn?'field-return':'field-action';
      assert.equal((await debug()).confirmMode,mode,id);
      assert.equal(await raw(),bytes);
      if(a.fieldReturn||id.startsWith('offer:')) {
        await click('confirm-cancel');
        assert.equal(await raw(),bytes);
        const entry=await choice(id);
        assert(entry&&!entry.disabled,id);
        if(compare) {
          const options=(await debug()).hits.filter(h=>h.actionId).map(
            ({actionId,label,disabled,disabledReason})=>({actionId,label,disabled,disabledReason}));
          const preview={options,label:a.label,detail:a.detail,args:a.args,cost:a.cost,mode};
          if(sample===mirror) assert.deepEqual(preview,previews.get(v.caseId));
          else previews.set(v.caseId,preview);
        }
        await click(entry.id);
        assert.equal((await debug()).confirmMode,mode);
      }
      await click('confirm-ok');
    }
    await dismiss();
    const after=await state();
    const expected=engine.v03Dispatch(before,{actionId:id,revision:before.revision,type:a.type,args:a.args});
    assert(expected.ok,id);
    assert.deepEqual(after,expected.state,id);
    assert.equal(after.revision,before.revision+1);
    return after.field;
  }
  try {
    await enter();
    assert.equal(await raw(),null);
    await click('run-launch');
    await dismiss();
    const initial=await state();
    assert.deepEqual(initial.plan.stages.map(r=>r.caseRef).sort(),rows.map(r=>r.id).sort());
    assert(seen.includes('/fixed-pack.mjs')&&rows.every(r=>seen.includes('/'+r.binding.path)));
    if(route==='accept') {
      const test=acceptPath(sample,contact),{caseRef,path,offer,safe,send}=test;
      if(initial.field.caseId!==caseRef) return false;
      for(const id of path.slice(0,-3)) await step(id);
      const asked=await state();
      assert(asked.field.evidence.includes('fake')&&!asked.field.evidence.includes('safe')&&!asked.field.consentReceipt);
      assert.equal(engine.v03View(asked).actions.find(a=>a.id===offer)?.enabled,false);
      await step(safe);
      const ready=await resume();
      assert(engine.v03View(ready).actions.find(a=>a.id===offer)?.enabled);
      await step(offer);
      const agreed=await resume();
      checkAcceptReceipt(agreed.field,test);
      assert.deepEqual(engine.v03View(agreed).actions.map(a=>a.id),[send]);
      await step(send);
      const end=await resume();
      assert.equal(end.phase,'between');
      assert.equal(end.field.report.endingId,'accept');
      assert.deepEqual(end.reports[0].returnAuthorization,{kind:'voluntary',consent:true,target:test.real,
        basisRevision:agreed.field.revision});
      console.log('Chrome',caseRef,route,contact?'contact then automatic':test.automatic?'automatic':'manual');
      return true;
    }
    for(const [i,{caseRef}] of initial.plan.stages.entries()) {
      if(i) {
        const bytes=await raw();
        await click('run-advance');
        await click('run-advance-cancel');
        assert.equal(await raw(),bytes);
        await click('run-advance');
        await click('run-advance-ok');
        await dismiss();
      }
      const start=await state();
      assert.equal(start.reports.length,i);
      assert.equal(start.field.caseId,caseRef);
      assert(!start.field.history.length&&!start.field.consentReceipt&&!start.field.flags&&!start.field.control.receipts.length);
      const {move,real,survey,evidence,verifyFirst}=routes.get(caseRef),send='return:'+real;
      if(sample!==automatic) {
        await step(move);
        await locked(real,send);
      }
      if(sample===automatic) {
        for(const id of verifyFirst) await step(id);
        const {field}=await resume();
        assert.equal(field.verified,real);
        assert.equal(field.history.at(-1).event.opened,true);
        assert(!field.consentReceipt&&!field.report&&!field.evidence.includes('truth'));
        await locked(real,send);
        await step('offer:'+real+':onsite');
      } else if(route==='controlled') {
        for(;;) {
          let f=await step('engage:'+real);
          while(f.control.active) f=await step('roll:'+real);
          if(f.phase==='failed') {
            assert(!f.report&&!f.consentReceipt&&f.elapsed===sample.packs.get(caseRef).timeLimit);
            return false;
          }
          if(f.people[real]==='controlled') break;
          assert.equal(f.control.encounter.lastRoll.outcome,'recovered');
          await step(move);
        }
      } else if(route==='onsite'||route==='unresolved') {
        // The same public target, action history and preview precede a
        // refusal in the original binding and consent in the reversed one.
        const target=ordinary.routes.get(caseRef).other;
        await step('focus:'+target);
        const pending=await step('attempt:'+target+':pending-'+target);
        assert(!pending.verified&&!pending.consentReceipt&&!pending.evidence.length);
        const bytes=await raw();
        await click('field:exit');
        await click('confirm-cancel');
        assert.equal(await raw(),bytes);
        await resume();
        if(route==='unresolved') {
          await click('field:exit');
          await click('confirm-ok');
          await dismiss();
          const failed=await resume();
          assert.equal(failed.phase,'settlement');
          assert.equal(failed.field.history.at(-1).event.type,'closed');
          assert(!failed.field.report&&!failed.field.consentReceipt&&!failed.reports.length);
          console.log('Chrome unresolved inquiry closed without return');
          return true;
        }
        await step('negotiate:'+target);
        await locked(target,'offer:'+target+':onsite');
        await step(survey);
        const reply=await step('offer:'+target+':onsite',true);
        if(target!==real) {
          assert.equal(reply.history.at(-1).event.type,'refused');
          assert(!reply.consentReceipt&&!reply.report&&!reply.verified&&!reply.evidence.length);
          await locked(target,'return:'+target);
          await step('focus:'+real);
          await step('negotiate:'+real);
          await step('offer:'+real+':onsite');
        }
      } else {
        await step('focus:'+real);
        await step('negotiate:'+real);
        const id='offer:'+real+':documented';
        await locked(real,id);
        for(const a of evidence) await step(a);
        const s=await resume();
        assert(s.field.evidence.includes('truth')&&!s.field.consentReceipt);
        assert(!engine.v03View(s).actions.some(a=>a.id==='offer:'+real+':onsite'&&a.enabled));
        await step(id);
      }
      const before=await resume(),f=before.field;
      assert(!f.report&&before.reports.length===i);
      if(sample===automatic) assert.equal(f.verified,real);
      else {
        assert(!f.verified);
        if(route!=='documented') assert.deepEqual(f.evidence,[]);
      }
      if(route==='controlled') assert(!f.consentReceipt&&f.control.receipts.length===1);
      else {
        assert(f.consentReceipt.consent&&f.consentReceipt.recipientId===real&&!f.control.receipts.length);
        assert.equal(f.consentReceipt.offerId,route);
        assert.deepEqual(engine.v03View(before).actions.map(a=>a.id),[send]);
      }
      await step(send);
      const end=await resume(),report=end.reports[i];
      assert.equal(end.phase,i?'settlement':'between');
      assert.equal(end.reports.length,i+1);
      assert.equal(end.field.report.endingId,route);
      assert.equal(report.returnAuthorization.kind,route==='controlled'?'controlled':'voluntary');
      assert.deepEqual(report.returnAuthorization,end.field.report.returnAuthorization);
      assert.equal(report.breakdown.solution,end.field.report.endingLabel);
      assert(!(await hit('confirm-ok')));
      await click(i?'run-report-'+i:'run-report');
      assert((await debug()).dialogText.includes(report.breakdown.solution));
      await escape();
      console.log('Chrome',sample===automatic?'automatic':sample===mirror?'reversed':'original',caseRef,route,report.breakdown.solution);
    }
    const settled=await state();
    await click('run-home');
    const home=await resume();
    assert.equal(home.phase,'room');
    assert(home.lastSettlement.finished&&home.wallet===settled.wallet+home.lastSettlement.earned);
    assert.deepEqual(home.lastSettlement.reports,settled.reports);
    assert.equal(home.history.filter(c=>c.actionId==='home').length,1);
    assert(!(await hit('run-home')));
    return true;
  } finally {await close()}
}
try {
  assert(await exercise(ordinary,'unresolved'));
  assert(await exercise(ordinary,'onsite'));
  assert(await exercise(mirror,'onsite'));
  assert(await exercise(ordinary,'documented'));
  assert(await exercise(automatic,'onsite'));
  for(const [sample,contact] of [[ordinary,false],[automatic,false],[automatic,true]]) {
    while(!await exercise(sample,'accept',contact)) console.log('Retrying for the field with accept first');
  }
  // Natural dice may exhaust the clock. Retry only from a new context.
  while(!await exercise(ordinary,'controlled')) console.log('Clock exhausted, starting a fresh room');
} finally {await browser.close()}
