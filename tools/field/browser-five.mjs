import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {sample} from './five-sample.mjs';
import {pass,afterDraws} from './swap-sample.mjs';
import {open} from './local-room.mjs';

const [source,reference,pw,chrome]=process.argv.slice(2);
assert(source&&reference&&pw&&chrome,
  'Usage: node tools/field/browser-five.mjs CANDIDATE_DATA REFERENCE_TREE PLAYWRIGHT_MODULE CHROME');
const {config,data,engine,packs,rows,routes}=await sample(source,reference);
const {cases,itinerary,swapTool}=config;
const ids=Object.keys(cases);
const script=id=>cases[id].scriptId;
const title=id=>script(id)+' · '+packs.get(id).title;
const royal12='royal-mandate.r12', royal10='royal-mandate.r10';
const front='read:point-site1-3:front', truth='read:point-site1-4:truth';
const fake='ask:subject:fake', abandon='ask:subject:abandon';
const planned=s=>s.plan.stages.map(slot=>slot.caseRef);
const held=(s,id)=>s.bag.find(item=>item.instanceId===id);
const remaining=s=>held(s,pass.id).usesLeft;
const counts=items=>Object.fromEntries(items.map(i=>[i.instanceId,i.usesLeft]));
const fee=(report,divisor)=>Math.floor(Math.max(0,report.breakdown.total)/divisor);

assert.equal(config.inventoryMode,'shared-field');
assert.deepEqual(swapTool,pass);
assert.equal(itinerary.challenge,false);
assert.deepEqual(itinerary.chaos,[]);
assert.deepEqual(itinerary.replacements,[]);
assert.equal(itinerary.chaosChances.length,5);
assert.equal(ids.length,6);
assert.equal(new Set(ids.map(script)).size,6);
assert(ids.map(script).includes(royal12)&&ids.map(script).includes(royal10));
for(const id of ids) {
  assert(['standard','abnormal'].includes(cases[id].category));
  assert(routes.get(id)?.length&&packs.get(id)?.title,id);
}

function reserve(s) {
  const used=planned(s);
  assert.equal(used.length,5);
  assert.equal(new Set(used.map(script)).size,5);
  assert(s.plan.stages.every(slot=>!slot.isChaos));
  const spare=ids.filter(id=>!used.includes(id));
  assert.equal(spare.length,1);
  return spare[0];
}

async function play(context) {
  const {page,root,enter,click,debug,idle,select,dismiss,seen,close}=await open(context,data);
  const raw=()=>page.evaluate(()=>localStorage.getItem('summoning-prohibited:single-run:1'));
  const hit=async id=>(await debug()).hits.find(h=>h.id===id);
  const owner='summoning-prototype-runtime:room';
  let reloads=0;
  async function read(cold=false) {
    const bytes=await raw();
    const db=JSON.parse(bytes);
    if(db.active) assert.equal(db.active.key,owner);
    const s=JSON.parse((db.active??db.records[owner]).rawSave);
    assert.deepEqual(engine.loadV03Save(s),s);
    if(cold) {
      await page.reload({waitUntil:'networkidle'});
      await idle();
      if(await hit('preview-continue')) await click('preview-continue');
      await dismiss();
      assert.equal(await raw(),bytes);
      reloads++;
    }
    const ui=await debug();
    assert.equal(ui.dialogError,null);
    if(s.phase==='field') {
      assert.equal(ui.settings.lowDifficultyHints,false);
      assert.equal(ui.caseId,s.field.caseId);
      assert.equal(ui.revision,s.revision);
      assert.equal(ui.boxSlots.length,s.bag.length);
      assert.deepEqual(counts(ui.boxSlots),s.field.inventory);
    } else assert(await hit({between:'run-advance',supply:'run-swap',settlement:'run-home',room:'run-launch'}[s.phase]),s.phase);
    if(s.field) assert.deepEqual(counts(s.bag),s.field.inventory);
    return s;
  }

  // Inspect the actual canvas row, including the locked state that select() skips.
  async function option(view,id,enabled) {
    const action=view.actions.find(a=>a.id===id);
    assert.equal(action?.enabled,enabled,id);
    const point=view.hotspots.find(p=>p.actions.includes(id));
    await click('scene:'+point.id);
    await click('radial:'+action.fieldChoice.category);
    const ui=await debug();
    assert.equal(ui.dialogKind,'field-choices');
    const row=ui.hits.find(h=>h.actionId===id);
    assert(row?.label&&!row.hidden,id);
    assert.equal(!!row.disabled,!enabled,id);
    console.log('公开选项',id,row.label,enabled?'可用':'不可用',row.disabledReason??'');
    return row;
  }

  async function step(s,id,inspect=false) {
    const view=engine.v03View(s);
    const action=view.actions.find(a=>a.id===id);
    assert(action?.enabled,JSON.stringify([view.caseId,id,action?.disabledReason]));
    const bytes=action.fieldReturn?await raw():null;
    if(id.startsWith('return:')) assert.equal(action.fieldReturn,true);
    const check=id.startsWith('compare:')&&packs.get(view.caseId).world.negotiation.materialChecks
      .find(r=>id==='compare:'+r.target+':'+r.resultFact);
    if(id.startsWith('compare:')) {
      assert(check,id);
      assert.deepEqual(action.args.materialIds,check.materials);
      for(const fact of check.materials) assert(s.field.evidence.includes(fact),fact);
      assert(!s.field.evidence.includes(check.resultFact));
    }
    if(inspect||check) await click((await option(view,id,true)).id);
    else await select(view,id);
    const ui=await debug();
    assert.equal(ui.dialogKind==='confirm',!!action.fieldReturn,id);
    if(action.fieldReturn) {
      assert.equal(ui.confirmMode,'field-return');
      assert.equal(s.field.verified,s.field.consentReceipt.recipientId);
      assert.equal(s.field.consentReceipt.consent,true);
      assert.equal(await raw(),bytes);
      await click('confirm-cancel');
      assert.equal(await raw(),bytes);
      const choice=(await debug()).hits.find(h=>h.actionId===id);
      assert(choice&&!choice.disabled,id);
      await click(choice.id);
      assert.equal((await debug()).confirmMode,'field-return');
      assert.equal(await raw(),bytes);
      await click('confirm-ok');
    }
    await dismiss();
    const next=await read();
    assert.equal(next.revision,s.revision+1,id);
    const row=next.field.history.at(-1);
    assert.equal(row.id,id);
    assert.equal(next.field.caseId,s.field.caseId);
    assert.equal(remaining(next),remaining(s));
    if(check) {
      assert.equal(row.event.type,'compared');
      assert.deepEqual(row.args.materialIds,check.materials);
      assert.deepEqual(row.event.facts,[check.resultFact]);
      assert(next.field.evidence.includes(check.resultFact));
      console.log('材料对照',check.materials,'→',check.resultFact);
    }
    if(action.type==='use') {
      const instance=action.args.instanceId;
      const old=held(s,instance);
      assert.equal(row.event.type,'used');
      assert.equal(row.args.instanceId,instance);
      assert.deepEqual(held(next,instance),{...old,usesLeft:old.usesLeft===null?null:old.usesLeft-1});
      console.log('使用',instance,old.usesLeft,'→',held(next,instance).usesLeft,row.event.facts);
    }
    if(action.fieldReturn) {
      assert.equal(row.event.type,'returned');
      assert.equal(next.field.report.returnAuthorization.consent,true);
    }
    return next;
  }

  async function finish(s) {
    const {field,index,reports}=s;
    const id=field.caseId, name=script(id);
    const r12=name===royal12, r10=name===royal10;
    assert.equal(s.phase,'field');
    assert.equal(id,planned(s)[index]);
    assert.equal(reports.length,index);
    assert.equal(field.revision,0);
    assert.equal(field.elapsed,0);
    assert.deepEqual(field.visited,[packs.get(id).start]);
    for(const key of ['verified','selected','consentReceipt','report']) assert.equal(field[key],null,key);
    assert.deepEqual(field.history,[]);
    assert.deepEqual(field.evidence,[]);
    assert.deepEqual(field.flags??[],[]);
    assert.deepEqual(field.people,{});
    assert.deepEqual(field.passages,{});
    assert.deepEqual(engine.reviewField(s).records,[]);
    console.log('入场',index+1,title(id),counts(s.bag));
    for(const action of routes.get(id)) {
      const before=s;
      if(r12&&action===front) {
        const bytes=await raw();
        await option(engine.v03View(s),truth,false);
        assert.equal(await raw(),bytes);
        assert.deepEqual(await read(true),s);
      }
      const record=(r12&&[front,truth,fake].includes(action))||(r10&&action.endsWith(':truth'));
      s=await step(s,action,record||(r12&&action===abandon));
      if(record) {
        const fact=action.split(':').at(-1), flag='record-'+fact;
        assert(!before.field.evidence.includes(fact)&&!before.field.flags?.includes(flag));
        assert.deepEqual(s.field.history.at(-1).event.facts,[fact]);
        assert(s.field.evidence.includes(fact)&&s.field.flags.includes(flag));
        console.log(name,action,'→',flag,fact);
        if(action===front) {
          const bytes=await raw();
          await option(engine.v03View(s),truth,true);
          assert.equal(await raw(),bytes);
        }
        assert.deepEqual(await read(true),s);
      }
      if(r10&&action==='negotiate:subject') {
        assert(s.field.flags.includes('record-truth'));
        assert(!engine.v03View(s).actions.some(a=>a.id===fake));
        console.log(name,'交涉后互斥选项已隐藏',fake);
      }
    }
    assert.equal(s.field.phase,'complete');
    assert.equal(s.phase,index===4?'settlement':'between');
    assert.equal(s.reports.length,index+1);
    assert.deepEqual(s.reports.slice(0,index),reports);
    assert.deepEqual(s.reports.at(-1).outcome,s.field.report.outcome);
    assert.equal(s.field.history.at(-1).event.type,'returned');
    if(r12) {
      const chain=[front,truth,fake,abandon];
      assert.deepEqual(s.field.history.map(h=>h.id).filter(a=>chain.includes(a)),chain);
      assert(s.field.evidence.includes('abandon'));
      assert(s.field.history.some(h=>h.event.type==='used'&&h.event.facts.includes('id-b')));
    }
    if(r10) assert(s.field.flags.includes('record-truth'));
    console.log('送还确认并结案',index+1,name,s.field.report.endingId,s.phase,counts(s.bag));
    return read(true);
  }

  async function choices(s) {
    const {category}=cases[reserve(s)];
    const allowed=remaining(s)?[category]:[];
    const choices=engine.v03View(s).run.swap.choices;
    assert.deepEqual(choices.filter(c=>!c.reason).map(c=>c.category),allowed);
    assert((await hit('run-swap')).label.includes('剩余 '+remaining(s)+' 次'));
    await click('run-swap');
    const buttons=(await debug()).hits.filter(h=>/^run-swap-(standard|abnormal)$/.test(h.id));
    assert.deepEqual(buttons.map(h=>h.id),allowed.map(c=>'run-swap-'+c));
    if(allowed.length) {
      console.log('换关可选',buttons[0].label,category,title(reserve(s)));
      await click(buttons[0].id);
    }
  }
  async function confirm(s,action) {
    const panel='run-'+action, bytes=await raw();
    async function preview() {
      if(action==='swap') await choices(s);
      else await click(panel);
      assert(await hit(panel+'-ok'));
      assert.equal(await raw(),bytes);
    }
    await preview();
    await click(panel+'-cancel');
    assert.equal(await raw(),bytes);
    if(action==='swap') assert.deepEqual(await read(true),s);
    await preview();
    await click(panel+'-ok');
    await dismiss();
    const next=await read(true);
    assert.equal(next.revision,s.revision+1,action);
    assert.equal(next.history.at(-1).actionId,action);
    return next;
  }
  async function refill(s,home=false) {
    assert.equal(remaining(s),0);
    if(!home) {
      const bytes=await raw();
      await choices(s);
      assert(!await hit('run-swap-ok'));
      await click('run-swap-cancel');
      assert.equal(await raw(),bytes);
    }
    const preview=engine.v03View(s).run.returnPreview;
    assert(preview.refills.some(r=>r.instanceId===pass.id&&r.from===0&&r.to===pass.uses));
    const next=await confirm(s,home?'home':'resupply');
    assert.equal(next.phase,home?'room':'supply');
    assert.deepEqual((home?next.lastSettlement:next).returnReceipt,preview);
    assert.deepEqual(next.bag,s.bag.filter(i=>i.origin==='bureau').map(i=>({...i,usesLeft:i.maxUses})));
    assert.equal(remaining(next),pass.uses);
    const bonus=home?0:fee(s.reports.at(-1),config.scorePerSupplyPoint);
    assert.equal(next.points,s.points+preview.supplyPoints+bonus);
    if(!home) {
      assert.deepEqual(next.plan,s.plan);
      assert.deepEqual(next.reports,s.reports);
      assert.equal(next.index,s.index);
    }
    console.log(home?'归局':'中途补给',preview.refills,'补给点',next.points);
    return next;
  }
  async function depart(s,swap) {
    const index=s.index+1, original=planned(s)[index];
    const target=swap?reserve(s):original;
    const next=await confirm(s,swap?'swap':'advance');
    assert.equal(next.index,index);
    assert.equal(next.field.caseId,target);
    assert.deepEqual(next.reports,s.reports);
    assert.equal(next.points,s.points);
    for(const old of s.bag) {
      const usesLeft=swap&&old.instanceId===pass.id?old.usesLeft-1:old.usesLeft;
      assert.deepEqual(held(next,old.instanceId),{...old,usesLeft});
    }
    if(swap) {
      assert.equal(remaining(next),0);
      assert.equal(next.plan.cursor,afterDraws(s,2));
      assert.deepEqual(next.history.at(-1).args,{id:pass.id,category:cases[target].category});
      assert.equal(reserve(next),original);
      for(const [i,slot] of s.plan.stages.entries()) if(i!==index) assert.deepEqual(next.plan.stages[i],slot);
      console.log('换入',title(target),'释放',title(original),pass.id,remaining(s),'→',remaining(next));
    } else {
      assert.deepEqual(next.plan,s.plan);
      console.log('带物直行',title(target),counts(next.bag));
    }
    return next;
  }

  async function settlement(end) {
    const bytes=await raw();
    const labels=end.reports.map(({breakdown:b},i)=>'第 '+(i+1)+' 关 · '+b.solution+' · '+b.total+' 分');
    for(const start of [0,3]) {
      const buttons=(await debug()).hits.filter(h=>/^run-report-\d+$/.test(h.id));
      assert.deepEqual(buttons.map(h=>h.label),labels.slice(start,start+3));
      for(const [offset,button] of buttons.entries()) {
        const i=start+offset;
        await click(button.id);
        const modal=await debug();
        assert.equal(modal.dialogKind,'recent-clue-full');
        assert.equal(modal.dialogTitle,'第 '+(i+1)+' 关成果');
        assert(modal.dialogText.includes(end.reports[i].outcome.result));
        console.log('报告',button.label);
        await click('recent-clue:done');
      }
      assert.equal((await hit('run-reports')).label,start?'上一页':'下一页');
      await click('run-reports');
    }
    assert.equal((await hit('run-report-0')).label,labels[0]);
    assert.equal(await raw(),bytes);
    const room=await refill(end,true);
    assert.equal(room.lastSettlement.finished,true);
    assert.deepEqual(room.lastSettlement.reports,end.reports);
    const earned=end.reports.reduce((sum,r)=>sum+fee(r,config.scorePerCurrency),0);
    assert.equal(room.lastSettlement.earned,earned);
    assert.equal(room.wallet,end.wallet+earned);
    const saved=await raw();
    await click('run-last-report');
    assert.equal((await debug()).dialogText,labels.join('\n'));
    await click('recent-clue:done');
    assert.equal(await raw(),saved);
    console.log('归局后冷读并查看上轮记录',labels.length,'份，入账',earned,'冷读次数',reloads);
  }

  try {
    await page.route('**/*',route=>route.request().url().startsWith(root)?route.continue():route.abort());
    await enter();
    assert.equal(await raw(),null);
    for(const row of rows) assert(seen.includes('/'+row.binding.path),row.id);
    await click('run-launch');
    await dismiss();
    let s=await read(true);
    assert.equal(remaining(s),pass.uses);
    const initial=planned(s), spare=reserve(s);
    // Two swaps displace the second target permanently. Keep R12 in play
    // by moving both clicks one stage later only when it occupies that slot.
    const first=script(initial[2])===royal12?2:1;
    const released=initial[first];
    console.log('自然抽选第 1 次，初始',initial.map(title),'替补',title(spare),'首次换关在第',first,'关后');
    const actual=[];
    for(let i=0;i<5;i++) {
      assert.equal(s.index,i);
      actual.push(s.field.caseId);
      assert.equal(new Set(actual.map(script)).size,i+1);
      s=await finish(s);
      if(i===4) break;
      if(i===first) {
        assert.equal(reserve(s),released);
        s=await refill(s);
      }
      s=await depart(s,i+1===first||i===first);
    }
    assert.deepEqual(actual,planned(s));
    assert.equal(actual[first],spare);
    assert.equal(actual[first+1],released);
    assert(actual.map(script).includes(royal12));
    console.log('实际五关',actual.map(title),'未使用',title(reserve(s)));
    await settlement(s);
  } finally {await close()}
}

const {chromium}=await import(pathToFileURL(resolve(pw)));
const browser=await chromium.launch({executablePath:chrome,headless:true,timeout:0,
  args:['--enable-unsafe-swiftshader','--disable-background-networking']});
try {
  const context=await browser.newContext({viewport:{width:1440,height:810},serviceWorkers:'block'});
  try {await play(context)} finally {await context.close()}
} finally {await browser.close()}
