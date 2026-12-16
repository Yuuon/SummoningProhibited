import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {open} from './local-room.mjs';
import {equipment} from './equipment-sample.mjs';
import {buildV03Command} from '../../dist/v03-adapter.mjs';

const [source,audit,pw,chrome]=process.argv.slice(2);
assert(process.argv.length===6&&source&&audit&&pw&&chrome,
  'Usage: node tools/field/browser-equipment.mjs SOURCE_BUILD AUDIT.jsonl PLAYWRIGHT_MODULE CHROME');
const room=await equipment(source,{audit});
const {engine,config,cases,rows}=room;
const owner='summoning-prototype-runtime:room';
const counts=items=>Object.fromEntries(items.map(i=>[i.instanceId,i.usesLeft]));
let stage='entry-room';

async function play(context,kind) {
  const {page,root,enter,debug,idle,click,dismiss,select,close,seen}=await open(context,room.data);
  const raw=()=>page.evaluate(()=>localStorage.getItem('summoning-prohibited:single-run:1'));
  const hit=async id=>(await debug()).hits.find(h=>h.id===id);
  let reloads=0,cancelled=0;
  async function committed(before,cmd) {
    await dismiss();
    const bytes=await raw(),db=JSON.parse(bytes);
    const s=JSON.parse((db.active??db.records[owner]).rawSave);
    assert.equal(s.revision,before.revision+1);
    assert.equal(db.revision,s.revision);
    if(s.phase==='room') assert.equal(db.active,null);
    else assert.equal(db.active.key,owner);
    const {draw,...actual}=s.history.at(-1);
    assert.deepEqual(actual,cmd);
    assert.deepEqual(s.history.slice(0,-1),before.history);
    if(['launch','home'].includes(cmd.actionId)) assert(Number.isInteger(draw));
    else {
      assert.equal(draw,undefined);
      const expected=engine.v03Dispatch(before,cmd);
      assert(expected.ok,cmd.actionId);
      assert.deepEqual(s,expected.state);
    }
    assert.deepEqual(engine.loadV03Save(JSON.stringify(s)),s);
    await page.reload({waitUntil:'networkidle'});
    await idle();
    if(db.active) await click('preview-continue');
    await dismiss();
    assert.equal(await raw(),bytes,'冷续改写了原始字节');
    reloads++;
    const ui=await debug();
    assert.equal(ui.dialogError,null);
    assert.equal(ui.settings.lowDifficultyHints,false);
    if(s.field) assert.deepEqual(counts(s.bag),s.field.inventory);
    if(s.phase==='field') {
      assert.deepEqual([ui.caseId,ui.revision,ui.position,ui.elapsed,counts(ui.boxSlots)],
        [s.field.caseId,s.revision,s.field.position,s.field.elapsed,s.field.inventory]);
      assert.equal(ui.boxUsedCells,s.bag.reduce((n,i)=>n+i.width*i.height,0));
    } else assert(await hit({between:'run-advance',settlement:'run-home',room:'run-launch'}[s.phase]));
    return s;
  }
  async function run(s,actionId) {
    stage=kind+' '+actionId;
    const button='run-'+actionId,bytes=await raw();
    await click(button);
    if(actionId!=='launch') {
      assert.equal(await raw(),bytes);
      await click(button+'-cancel');
      assert.equal(await raw(),bytes);
      cancelled++;
      await click(button);
      assert.equal(await raw(),bytes);
      await click(button+'-ok');
    }
    return committed(s,{type:'run',actionId,revision:s.revision,args:{}});
  }
  async function step(s,id,w) {
    const f=s.field,v=engine.v03View(s),a=v.actions.find(a=>a.id===id);
    stage=[kind,f.caseId,f.revision+1,f.position,id].join(' ');
    assert(a?.enabled,stage);
    const before=await raw();
    const returning=id.startsWith('return:');
    const confirm=id.startsWith('transfer:')||id.startsWith('quote:')&&w.transfer.quotes.find(q=>q.id===a.args.quoteId).confirm;
    assert.deepEqual([!!a.fieldReturn,!!a.fieldConfirmation,!!a.requiresConfirmation],[returning,confirm,returning||confirm]);
    if(a.type==='use') {
      assert(s.bag.some(i=>i.instanceId===a.args.instanceId));
      await click('item:'+a.args.instanceId);
      assert.equal((await debug()).selectedItem,a.args.instanceId);
      assert.equal(await raw(),before);
      const point=v.hotspots.find(p=>p.actions.includes(id));
      await click('scene:'+point.id);
    } else await select(v,id);
    const mode=returning?'field-return':confirm?'field-action':null;
    assert.equal((await debug()).confirmMode,mode);
    if(mode) {
      assert.equal(await raw(),before);
      await click('confirm-cancel');
      assert.equal(await raw(),before,'取消改写了原始字节');
      cancelled++;
      const option=(await debug()).hits.find(h=>h.actionId===id&&!h.disabled);
      assert(option);
      await click(option.id);
      assert.equal((await debug()).confirmMode,mode);
      assert.equal(await raw(),before);
      await click('confirm-ok');
    }
    const next=await committed(s,buildV03Command(v,a)),g=next.field;
    const {event}=g.history.at(-1);
    assert.equal(g.history.at(-1).id,id);
    assert.equal(g.elapsed,f.elapsed+a.cost);
    assert.deepEqual([next.wallet,next.points],[s.wallet,s.points]);
    if(event.type==='equipped') {
      assert(!s.bag.some(i=>i.instanceId===a.args.instanceId));
      assert.equal(g.inventory[a.args.instanceId],w.inventory[0].uses);
    } else assert.deepEqual(next.bag,s.bag.map(i=>event.type==='photographed'&&i.instanceId===a.args.instanceId?
      {...i,usesLeft:i.usesLeft-1}:i));
    if(event.type==='device-tested') {
      assert.equal(g.deviceModes[event.inspection.deviceId].mode,'isolated');
      assert.deepEqual(g.channelOutputs.deviceReceipts[w.returnChannel.receiver],[]);
    }
    if(event.type==='gathered') assert(w.transfer.present.every(actor=>g.actorPositions[actor]===g.position));
    if(event.type==='quoted') assert(g.currentQuote===event.offer&&!g.transaction&&!g.consentReceipt);
    if(event.type==='transferred') {
      const {reverse,recipient,handler,receipt}=w.transfer;
      const q=w.transfer.quotes.find(q=>q.id===event.offer);
      assert.equal(f.objectHolders[reverse.object],reverse.from);
      assert.deepEqual([g.transaction.reverse,g.objectHolders[reverse.object],g.transaction.recipient,g.transaction.handler,
        g.transaction.payment,g.consentReceipt.transferRevision,g.consentReceipt.recipientId,event.facts],
        [reverse,reverse.to,recipient,handler,{kind:'money',amount:q.amount,unit:q.unit},g.revision,recipient,[receipt]]);
    }
    if(g.consentReceipt&&!returning) {
      assert.equal(g.phase,'explore');
      assert.deepEqual(engine.v03View(next).actions.map(a=>a.id),['return:'+g.verified]);
    }
    if(returning) {
      assert(f.consentReceipt?.consent&&f.consentReceipt.recipientId===g.verified);
      assert.equal(g.phase,'complete');
      assert.deepEqual(g.report.returnAuthorization,{target:g.verified,kind:'voluntary',consent:true});
      const ch=w.returnChannel;
      if(ch) assert.deepEqual(g.channelOutputs,{departureRegistry:[],
        deviceReceipts:{[ch.receiver]:[{deviceId:ch.deviceId,result:'deactivated'}]}});
    }
    console.log(stage,event.type,g.inventory);
    return next;
  }
  try {
    await context.route('**/*',route=>route.request().url().startsWith(root)?route.continue():route.abort());
    await context.routeWebSocket?.('**/*',socket=>socket.close());
    await enter();
    assert.equal(await raw(),null);
    for(const r of rows) assert(seen.includes('/'+r.binding.path));
    let s=await run(engine.createV03Run(),'launch');
    assert.deepEqual(s.plan.stages.map(t=>t.caseRef).sort(),rows.map(r=>r.id).sort());
    for(let i=0;i<2;i++) {
      if(i) {
        const prior=s;
        s=await run(s,'advance');
        for(const item of prior.bag) assert.equal(s.field.inventory[item.instanceId],item.usesLeft);
      }
      const c=cases.get(s.field.caseId);
      assert.deepEqual([s.index,s.field.revision,s.field.evidence,s.field.verified,s.field.consentReceipt],[i,0,[],null,null]);
      for(const id of c[kind]) s=await step(s,id,c.pack.world);
      assert.equal(s.phase,i?'settlement':'between');
      assert.deepEqual(s.field.history.map(h=>h.id),c[kind]);
      if(kind==='alternate') {
        const types=s.field.history.map(h=>h.event.type);
        if(c.pack.world.transfer) {
          for(const t of ['equipped','gathered','quoted','transferred','returned']) assert(types.includes(t));
          assert.equal(types.filter(t=>t==='photographed').length,2);
        } else assert.equal(types.filter(t=>t==='used').length,3);
      }
    }
    const labels=s.reports.map(({breakdown:b},i)=>'第 '+(i+1)+' 关 · '+b.solution+' · '+b.total+' 分');
    const bytes=await raw();
    for(const [i,report] of s.reports.entries()) {
      const button=await hit('run-report-'+i);
      assert.equal(button.label,labels[i]);
      await click(button.id);
      const text=(await debug()).dialogText;
      for(const line of [report.outcome.result,...report.handoverSteps??[],...report.notes??[]]) assert(text.includes(line));
      await click('recent-clue:done');
    }
    assert.equal(await raw(),bytes);
    const preview=engine.v03View(s).run.returnPreview;
    const home=await run(s,'home'),last=home.lastSettlement;
    const earned=s.reports.reduce((n,r)=>n+Math.floor(r.breakdown.total/config.scorePerCurrency),0);
    assert.deepEqual([home.phase,home.field,last.finished,last.reports,last.returnReceipt,home.wallet],
      ['room',null,true,s.reports,preview,earned]);
    assert.deepEqual(home.bag,s.bag.map(i=>({...i,usesLeft:i.maxUses})));
    const saved=await raw();
    await click('run-last-report');
    assert.equal((await debug()).dialogText,labels.join('\n'));
    await click('recent-clue:done');
    assert.equal(await raw(),saved);
    console.log(kind,labels,{reloads,cancelled,earned});
  } finally {await close()}
}

process.env.TMPDIR=mkdtempSync(resolve(source,'../equipment-browser-'));
const {chromium}=await import(pathToFileURL(resolve(pw)));
const browser=await chromium.launch({executablePath:chrome,headless:true,timeout:0,
  args:['--enable-unsafe-swiftshader','--disable-background-networking','--disable-quic','--no-proxy-server',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
try {
  for(const kind of ['primary','alternate']) {
    const context=await browser.newContext({viewport:{width:1440,height:810},serviceWorkers:'block'});
    try {
      context.setDefaultTimeout(0);
      await play(context,kind);
    } finally {await context.close()}
  }
} catch(error) {
  console.error('卡点',stage,error.stack.slice(0,1500));
  process.exitCode=1;
} finally {await browser.close()}
