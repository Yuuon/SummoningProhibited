import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {samples} from './capacity-guards.mjs';
import {samples as capacitySamples} from './capacity-sample.mjs';
import {open} from './local-room.mjs';

const [source,reference,pw,chrome,...options]=process.argv.slice(2);
const baseline=options[0]==='--baseline';
const priorityBaseline=options[0]==='--priority-baseline';
assert.deepEqual(options,baseline?['--baseline']:priorityBaseline?['--priority-baseline']:[]);
const make=await samples(source,reference);
const raw=page=>page.evaluate(()=>localStorage.getItem('summoning-prohibited:single-run:1'));
const item=(s,id)=>s.bag.find(i=>i.instanceId===id);
const inventory=items=>Object.fromEntries(items.map(i=>[i.instanceId,i.usesLeft]));
const camera='camera-1', incoming='new-0';

function priorityRule(config,priority) {
  const opening=Object.values(config.cases).find(row=>row.scriptId==='royal-mandate.r12');
  assert.deepEqual(opening.events,[{flag:'heavy'},{flag:'lower',evidence:['front']}]);
  const [high,low]=config.itinerary.replacements;
  assert.deepEqual([high.flags,low.flags],priority==='heavy'?[['heavy'],['lower']]:[['lower'],['heavy']]);
  return high;
}

async function rejected(browser,options={}) {
  // register fills this Map before engine creation. Serve those same bytes
  // so the browser independently loads the catalog, bindings and packs.
  let data;
  const capacity=/必要支给无法装入手提箱/;
  await assert.rejects(make({...options,onData:files=>{data=files}}),capacity);
  if(options.priority) priorityRule(JSON.parse(data.get('/run-config.json')),options.priority);
  const {page,enter,debug,close}=await open(browser,data);
  try {
    await enter();
    const {hits,dialogError}=await debug();
    assert.match(dialogError,capacity);
    assert(hits.some(h=>h.id==='entry-retry'));
    assert(!hits.some(h=>h.id==='run-launch'));
    assert.equal(await raw(page),null);
    console.log('Chrome rejected',options.priority?'R12 priority heavy':options.conflict?'conflict':'R10 dual evidence',dialogError);
  } finally {await close()}
}

// open(browser, ...) gives every natural draw its own disposable context.
async function play(browser,{data,engine,config,routes},exercise) {
  const {page,enter,debug,idle,click,select,dismiss,close}=await open(browser,data);
  const hit=async id=>(await debug()).hits.find(h=>h.id===id);
  async function read(cold=false) {
    const bytes=await raw(page);
    if(cold) {
      await page.reload({waitUntil:'networkidle'});
      await idle();
      if(await hit('preview-continue')) await click('preview-continue');
      await dismiss();
      assert.equal(await raw(page),bytes);
    }
    const db=JSON.parse(bytes);
    const s=JSON.parse((db.active??db.records['summoning-prototype-runtime:room']).rawSave);
    assert.deepEqual(engine.loadV03Save(s),s);
    if(cold) {
      const ui=await debug();
      assert.equal(ui.dialogError,null);
      if(s.phase==='field') {
        assert.equal(ui.caseId,s.field.caseId);
        assert.equal(ui.revision,s.revision);
        assert.deepEqual(inventory(ui.boxSlots),s.field.inventory);
      } else assert(await hit({between:'run-advance',settlement:'run-home',room:'run-launch'}[s.phase]));
    }
    return s;
  }
  async function finish(s) {
    for(const id of routes.get(s.field.caseId)) {
      await select(engine.v03View(s),id);
      if(id==='return:subject') await click('confirm-ok');
      await dismiss();
      const after=await read();
      assert.equal(after.revision,s.revision+1,id);
      assert.equal(after.field.history.at(-1).id,id);
      s=after;
    }
    assert.equal(s.field.phase,'complete');
    assert.equal(s.reports.length,s.index+1);
    assert.equal(s.phase,s.reports.length===s.plan.stages.length?'settlement':'between');
    return read(true);
  }
  async function blockedDepartures(closed) {
    const bytes=await raw(page);
    const actions=['run-advance','run-resupply'];
    const supplies=['prior','stone'];
    assert.deepEqual(engine.v03View(closed).run.capacity.map(i=>i.instanceId).sort(),supplies);
    for(const action of actions) for(const transfer of [[],['prior'],['stone'],supplies]) {
      await click(action);
      const panel=transfer.length?'run-capacity':action;
      if(transfer.length) {
        await click(panel);
        for(const id of transfer) await click('run-capacity-item:'+id);
        for(const id of supplies) {
          const option=await hit('run-capacity-item:'+id);
          assert.equal(option.label.startsWith('✓ 寄存'),transfer.includes(id),id);
        }
      }
      assert.equal((await debug()).dialogError,null);
      assert.equal(await raw(page),bytes);
      await click(panel+'-ok');
      assert.match((await debug()).dialogError,/调整寄存或取回/);
      assert.equal(await raw(page),bytes);
      await click(panel+'-cancel');
      for(const id of actions) assert(await hit(id),id);
      assert.equal((await debug()).dialogError,null);
      assert.equal(await raw(page),bytes);
      assert.deepEqual(await read(true),closed);
      console.log('Chrome refused',action,transfer,'unchanged after cancel and reload');
    }
  }
  async function advance(s,...transfer) {
    const bytes=await raw(page);
    await click('run-advance');
    if(transfer.length) {
      await click('run-capacity');
      const option=id=>'run-capacity-item:'+id;
      if(transfer.length===2) {
        assert(await hit(option(incoming)));
        assert(!await hit(option(camera)));
        await click('run-capacity-next');
        assert.match((await hit(option(camera))).label,/已存.*4\/5/);
        await click(option(camera));
        await click('run-capacity-prev');
        await click(option(incoming));
      } else await click(option(camera));
    }
    assert.equal(await raw(page),bytes);
    await click(transfer.length?'run-capacity-ok':'run-advance-ok');
    await dismiss();
    const next=await read(true);
    assert.equal(next.revision,s.revision+1);
    assert.equal(next.history.at(-1).actionId,'advance');
    assert.deepEqual(next.history.at(-1).args,transfer.length?{transfer}:{});
    assert.equal(next.phase,'field');
    assert.equal(next.index,s.index+1);
    assert.equal(next.plan.stages[next.index].caseRef,next.field.caseId);
    assert.deepEqual(next.reports,s.reports);
    assert.deepEqual(next.field.inventory,inventory(next.bag));
    return next;
  }
  async function home(end) {
    assert.equal(end.phase,'settlement');
    await click('run-home');
    await click('run-home-ok');
    await dismiss();
    const room=await read(true);
    assert.equal(room.phase,'room');
    assert.equal(room.lastSettlement.finished,true);
    assert.deepEqual(room.lastSettlement.reports,end.reports);
    return room;
  }
  try {
    await enter();
    assert.equal(await raw(page),null);
    await click('run-launch');
    await dismiss();
    const start=await read();
    assert.equal(start.phase,'field');
    assert.equal(start.index,0);
    const first=config.cases[start.field.caseId];
    assert(['standard','abnormal'].includes(first.category));
    console.log('Natural launch',first.scriptId);
    return await exercise({start,first,config,finish,advance,home,blockedDepartures});
  } finally {await close()}
}

async function priorityRun(browser,priority) {
  const sample=await make({priority});
  const high=priorityRule(sample.config,priority);
  async function exercise({start,first,finish,blockedDepartures,advance,home}) {
    if(first.scriptId!=='royal-mandate.r12') return false;
    const closed=await finish(start);
    assert.equal(closed.phase,'between');
    const proof=closed.field.history.find(step=>step.event.facts?.includes('id-b'));
    assert.equal(proof?.event.type,'used');
    assert.equal(proof.args.instanceId,'stone');
    for(const id of ['id-b','front']) assert(closed.field.evidence.includes(id));
    assert.deepEqual([...closed.flags].sort(),['heavy','lower']);
    console.log('Chrome R12 acquired id-b via',proof.id,'closed with',closed.flags);
    if(priority==='heavy') await blockedDepartures(closed);
    else {
      const next=await advance(closed);
      assert.equal(next.plan.stages[1].replacement,true);
      assert.equal(next.field.caseId,high.pool[0].caseRef);
      assert(item(next,'prior'));
      assert(!item(next,'starter'));
      await home(await finish(next));
      console.log('Chrome settled R12 and priority light',next.field.caseId);
    }
    return true;
  }
  while(!await play(browser,sample,exercise)) continue;
}

async function branches(browser) {
  const sample=await make();
  const royal='royal-mandate.r10';
  const opening=Object.values(sample.config.cases).find(row=>row.scriptId===royal);
  assert.deepEqual(opening.events,[{flag:'light',evidence:['id-a','id-b']}]);
  const needed=new Set(['light','heavy']);
  while(needed.size) await play(browser,sample,async({start,first,config,finish,advance,home})=>{
    const light=first.scriptId===royal, branch=light?'light':'heavy';
    if(!needed.has(branch)) return;
    const closed=await finish(start);
    if(light) for(const id of ['id-a','id-b']) assert(closed.field.evidence.includes(id));
    assert.deepEqual(closed.flags,light?['light']:[]);
    const next=await advance(closed);
    assert.equal(next.plan.stages[1].replacement,true);
    assert.equal(next.field.caseId,config.itinerary.replacements[light?0:1].pool[0].caseRef);
    assert.equal(!!item(next,'prior'),light);
    assert.equal(!!item(next,'starter'),!light);
    await home(await finish(next));
    needed.delete(branch);
    console.log('Chrome settled',branch,first.scriptId,next.field.caseId);
  });
}

async function retrieve({start,finish,advance,home}) {
  const first=await finish(start);
  const original=item(first,camera);
  assert.equal(item(start,camera).usesLeft,5);
  assert.deepEqual(original,{...item(start,camera),usesLeft:4});
  const story=await advance(first,camera);
  assert.equal(story.plan.stages[1].replacement,true);
  assert.deepEqual(story.bureauHold,[original]);
  assert(!item(story,camera));
  const second=await finish(story);
  assert.deepEqual(second.bureauHold,[original]);
  const third=await advance(second,camera,incoming);
  assert.deepEqual(third.bureauHold,[item(second,incoming)]);
  assert(!item(third,incoming));
  assert.equal(third.field.inventory[camera],4);
  assert.deepEqual(third.bag.filter(i=>i.instanceId===camera),[original]);
  if(third.plan.stages[2].isChaos) {
    console.log('Chaos has no camera action. Retrying in a fresh context.');
    return false;
  }
  const end=await finish(third);
  assert.equal(item(end,camera).usesLeft,3);
  const room=await home(end);
  assert.deepEqual(room.bureauHold,third.bureauHold);
  assert.deepEqual(item(room,camera),{...original,usesLeft:5});
  console.log('Chrome settled three stages, retrieved original camera 4/5, used and refilled');
  return true;
}

const {chromium}=await import(pathToFileURL(resolve(pw)));
const browser=await chromium.launch({executablePath:chrome,headless:true,timeout:0,
  args:['--enable-unsafe-swiftshader','--disable-background-networking']});
try {
  if(priorityBaseline) await priorityRun(browser,'heavy');
  else if(baseline) await rejected(browser);
  else {
    await rejected(browser,{priority:'heavy'});
    await priorityRun(browser,'light');
    await rejected(browser,{conflict:true});
    await branches(browser);
    const capacity=await capacitySamples(source,reference);
    const sample=await capacity({stages:3,stage:2,spend:true});
    while(!await play(browser,sample,retrieve)) continue;
  }
} finally {await browser.close()}
