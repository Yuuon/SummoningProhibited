import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve,extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createServer} from 'node:http';
import {build} from './build.mjs';
import {paths,early} from './paths.mjs';
import {canvasDriver} from './canvas-driver.mjs';
import defaults from '../../dist/run-config.json' with {type:'json'};
import catalog from '../../dist/cases/catalog.json' with {type:'json'};

const [source,pw,chrome,previous]=process.argv.slice(2);
assert(pw&&chrome,'Usage: node tools/field/browser.mjs CANDIDATE_DATA PLAYWRIGHT_MODULE CHROME [PREVIOUS_TREE]');
const key='summoning-prohibited:single-run:1';
const owner='summoning-prototype-runtime:room';

// Only data varies. Serve the actual release assets unchanged on an ephemeral origin.
async function open(browser,data,previousDist,hasTouch=false) {
  const mime={'.html':'text/html','.json':'application/json','.mjs':'text/javascript','.css':'text/css',
    '.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg'};
  const server=createServer(async(req,res)=>{
    try {
      if(req.headers.host!=='127.0.0.1:'+server.address().port||req.method!=='GET') throw Error();
      const path=new URL(req.url,'http://127.0.0.1').pathname;
      const file=path==='/'?'/index.html':path;
      const type=mime[extname(file)];
      if(!type||file.includes('..')||!/^\/[a-z0-9_.\/-]+$/i.test(file)) throw Error();
      const url=previousDist?join(previousDist,file):new URL('../../dist'+file,import.meta.url);
      const body=data.get(file)??await readFile(url);
      res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'}).end(body);
    } catch {res.writeHead(404).end()}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const root='http://127.0.0.1:'+server.address().port+'/';
  let page;
  try {
    page=await browser.newPage({hasTouch,viewport:{width:1440,height:810}});
  } catch(error) {
    server.close();
    throw error;
  }
  const ui=canvasDriver(page);
  const {debug,idle}=ui;
  async function enter(preview=false) {
    await page.goto(root+'#trials',{waitUntil:'networkidle'});
    await idle();
    const menu=(await debug()).hits;
    assert(!menu.some(h=>h.id==='entry-trial=field-round'));
    const id=preview?'entry-trial=script-pool':'entry-room';
    const target=preview?root+'?runtime-preview=script-pool':root;
    const {x,y,w,h}=menu.find(h=>h.id===id).cssRect;
    await Promise.all([page.waitForURL(target,{waitUntil:'networkidle'}),page.mouse.click(x+w/2,y+h/2)]);
    await idle();
    assert.equal(page.url(),target);
  }
  const close=async()=>{try {await page.close()} finally {server.close()}};
  return {...ui,root,page,enter,close,useCurrent:()=>{previousDist=null}};
}
async function exercise(browser,{data,engine,rows},reverse=false) {
  const {page,debug,idle,enter,click,select,dismiss,seen,close}=await open(browser,data);
  const raw=()=>page.evaluate(key=>localStorage.getItem(key),key);
  const state=async()=>{
    const db=JSON.parse(await raw());
    if(db.active) assert.equal(db.active.key,owner);
    const saved=JSON.parse((db.active??db.records[owner]).rawSave);
    assert.deepEqual(engine.loadV03Save(saved),saved);
    return saved;
  };
  try {
    await page.setViewportSize({width:1440,height:900});
    await enter();
    assert.equal(await raw(),null);
    await click('run-launch');
    await dismiss();
    const initial=await state();
    assert.deepEqual(initial.plan.stages.map(s=>s.caseRef).sort(),rows.map(r=>r.id).sort());
    assert(seen.includes('/fixed-pack.mjs'));
    for(const row of rows) assert(seen.includes('/'+row.binding.path));
    async function resume() {
      const snapshot=await raw();
      await page.reload({waitUntil:'networkidle'});
      await idle();
      const button=(await debug()).hits.find(h=>h.id==='preview-continue');
      if(button) await click(button.id);
      await dismiss();
      assert.equal(await raw(),snapshot);
      await state();
    }
    const view=async()=>engine.v03View(await state());
    const action=async id=>(await view()).actions.find(a=>a.id===id);
    async function step(id) {
      const before=await state();
      const v=engine.v03View(before);
      assert(v.actions.find(a=>a.id===id)?.enabled,JSON.stringify([id,v.actions.map(a=>[a.id,a.enabled])]));
      const inspect=!reverse&&id.endsWith(':truth');
      let hotspot;
      if(inspect) {
        const point=v.hotspots.find(p=>p.actions.includes(id));
        const scene='scene:'+point.id;
        hotspot=(await debug()).hits.find(h=>h.id===scene).cssRect;
        await click(scene);
        await click('radial:inspect');
        assert.equal((await debug()).dialogKind,'field-choices');
        await page.mouse.click(720,170);
        await idle();
        assert.equal((await debug()).dialogKind,'field-choices');
        await click('field:back');
        const back=await debug();
        assert.equal(back.radialTarget,point.id);
        assert.equal(back.keyboard,'radial:inspect');
        assert.deepEqual(await state(),before);
        await click('radial:inspect');
        await click((await debug()).hits.find(h=>h.actionId===id).id);
      } else await select(v,id);
      const protectedAction=v.actions.find(a=>a.id===id).fieldReturn;
      assert.equal((await debug()).dialogKind==='confirm',!!protectedAction,id);
      if(protectedAction) {
        assert.deepEqual(await state(),before);
        await click('confirm-cancel');
        assert.deepEqual(await state(),before);
        const choice=(await debug()).hits.find(h=>h.actionId===id);
        assert(choice);
        await click(choice.id);
        await click('confirm-ok');
      }
      if(inspect) {
        assert.equal((await debug()).scenePlayer.beatCount,1);
        await page.waitForTimeout(180);
        await page.mouse.click(720,44);
        await idle();
        const played=await debug();
        if(played.scenePlayer) {
          assert(played.scenePlayer.revealed);
          await page.waitForTimeout(160);
          await page.mouse.click(hotspot.x+hotspot.w/2,hotspot.y+hotspot.h/2);
          await idle();
        }
        assert(!(await debug()).scenePlayer&&!(await debug()).radialTarget);
        console.log('Field dialogue, return, letterbox',id,played.scenePlayer?'final on hotspot':'final on border');
      }
      await dismiss();
      const after=await state();
      assert.equal(after.revision,before.revision+1,id);
      assert.equal(after.field.history.at(-1).id,id);
      return after.field;
    }
    for(const [index,{caseRef}] of initial.plan.stages.entries()) {
      const current=await state();
      assert.equal(current.index,index);
      assert.equal(current.phase,'field');
      assert.equal(current.reports.length,index);
      assert.equal((await debug()).settings.lowDifficultyHints,false);
      assert.deepEqual(current.field.evidence,[]);
      assert.deepEqual(current.field.flags??[],[]);
      assert(!current.field.selected&&!current.field.verified);
      assert.deepEqual(current.field.history,[]);
      assert.deepEqual(current.flags,[]);
      const script=rows.find(r=>r.id===caseRef).round.scriptId;
      console.log('Start',script,reverse);
      for(const id of early) {
        const s=await step(id);
        assert.deepEqual(s.evidence,[]);
        if(id.startsWith('attempt:')) {
          assert.deepEqual(s.flags,['pending-subject']);
          assert(!s.verified&&!s.consentReceipt);
          assert((await action('closeInquiry:case')).enabled);
          const unchanged=await raw();
          await click('field:exit');
          await click('confirm-cancel');
          await dismiss();
          assert.equal(await raw(),unchanged);
          await resume();
        }
      }
      for(const id of paths[script][Number(reverse)].split(' ')) {
        if(id.endsWith(':front')) assert.equal((await action('read:point-site1-4:truth')).enabled,false);
        const s=await step(id);
        if(id.endsWith(':front')) {
          await resume();
          assert((await action('read:point-site1-4:truth')).enabled);
        }
        if(id==='negotiate:subject'&&script==='royal-mandate.r10') {
          assert.equal(!!await action('ask:subject:fake'),reverse);
        }
        if(id==='ask:subject:fake'||id.endsWith(':truth')) {
          assert(s.flags.includes('record-'+id.split(':').at(-1)));
          await resume();
        }
      }
      const saved=await state();
      assert.equal(saved.field.report.endingId,reverse&&script==='royal-mandate.r10'?'accept':'agree');
      assert.equal(saved.phase,index?'settlement':'between');
      assert.equal(saved.reports.length,index+1);
      console.log('Chrome',caseRef,saved.field.report.endingId,saved.field.flags,saved.field.elapsed,saved.phase);
      await resume();
      if(!index) {
        await click('run-advance');
        await click('run-advance-cancel');
        assert.deepEqual(await state(),saved);
        await click('run-advance');
        await click('run-advance-ok');
        await dismiss();
        const next=await state();
        for(const k of ['reports','bag','plan','round','wallet','points']) assert.deepEqual(next[k],saved[k]);
        await resume();
      }
    }
    await click('run-home');
    const home=await state();
    assert.equal(home.phase,'room');
    assert.equal(home.lastSettlement.finished,true);
    assert.equal(home.lastSettlement.reports.length,2);
    assert.equal(home.wallet,home.lastSettlement.earned);
  } finally {await close()}
}
// Load a real previous distribution on the same origin first. Change server
// inputs only, leaving the active profile and its save untouched throughout.
async function previewEquipment(browser,sample,previous) {
  const oldDist=resolve(previous,'dist');
  const original=JSON.parse(await readFile(join(oldDist,'run-config.json')));
  const {previewConfig}=await import('../../dist/run-pool-preview.mjs');
  for(const k of ['equipment','costLimit','scorePerCurrency','scorePerSupplyPoint'])
    assert.deepEqual(previewConfig[k],original[k],k);
  const item=original.equipment.find(g=>g.cost<=original.costLimit).item;
  const select='run-select-'+item.instanceId;
  const ownerKey=owner+':script-pool-preview';
  const raw=ui=>ui.page.evaluate(key=>localStorage.getItem(key),key);
  const has=async(ui,id)=>(await ui.debug()).hits.some(h=>h.id===id&&!h.disabled);
  async function launch(ui,equipped) {
    await ui.enter(true);
    if(await has(ui,'preview-new')) await ui.click('preview-new');
    assert(await has(ui,select),'missing original loadout control');
    if(equipped) await ui.click(select);
    await ui.click('run-launch');
    await ui.dismiss();
    const snapshot=await raw(ui);
    const {active}=JSON.parse(snapshot);
    assert.equal(active.key,ownerKey);
    const state=JSON.parse(active.rawSave);
    assert.equal(state.phase,'field');
    assert.equal(state.plan.stages.length,5);
    assert.equal(state.selected.includes(item.instanceId),equipped);
    assert.equal(state.bag.some(i=>i.instanceId===item.instanceId&&i.usesLeft===item.maxUses),equipped);
    console.log('Launch',state.version,state.selected);
    return snapshot;
  }
  async function resume(ui,snapshot,equipped) {
    await ui.enter(true);
    assert(await has(ui,'preview-continue'),'cannot resume original preview');
    await ui.click('preview-continue');
    await ui.dismiss();
    assert(await has(ui,'menu'),'preview did not resume the field');
    assert.equal(await has(ui,'item:'+item.instanceId),equipped);
    assert.equal(await raw(ui),snapshot);
  }
  for(const equipped of [true,false]) {
    const data=new Map();
    const ui=await open(browser,data,oldDist);
    try {
      const snapshot=await launch(ui,equipped);
      ui.useCurrent();
      await resume(ui,snapshot,equipped);
      console.log('Previous -> default OK',equipped);
      for(const [path,body] of sample.data) data.set(path,body);
      await resume(ui,snapshot,equipped);
      console.log('Previous -> registered room OK',equipped);
    } finally {await ui.close()}
  }
  const fresh=await open(browser,sample.data);
  try {
    const snapshot=await launch(fresh,true);
    await resume(fresh,snapshot,true);
    console.log('Fresh equipped preview OK');
  } finally {await fresh.close()}
}
async function exerciseMenu(browser,sample) {
  const fallback=await open(browser,new Map(),previous&&resolve(previous,'dist'));
  try {
    await fallback.enter();
    await fallback.click('run-launch');
    await fallback.dismiss();
    const db=await fallback.page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
    const state=JSON.parse(db.active.rawSave);
    assert.equal(db.active.key,owner);
    assert.equal(state.version,defaults.version);
    assert.equal(state.phase,'field');
    assert(!fallback.seen.includes('/fixed-pack.mjs'));
    if(previous) {
      fallback.useCurrent();
      await fallback.page.reload({waitUntil:'networkidle'});
      await fallback.idle();
      if((await fallback.debug()).hits.some(h=>h.id==='preview-continue')) await fallback.click('preview-continue');
      await fallback.dismiss();
      assert((await fallback.debug()).hits.some(h=>h.id==='menu'));
      assert.deepEqual(await fallback.page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key),db);
    }
    console.log('Default launch/resume',state.version,state.plan.stages.length);
  } finally {await fallback.close()}
  for(const mismatch of ['digest','missing','version']) {
    const data=new Map(sample.data);
    const path='/'+sample.rows[0].binding.path;
    if(mismatch==='digest') data.set(path,data.get(path)+' ');
    if(mismatch==='missing') data.set('/cases/catalog.json',JSON.stringify(catalog));
    if(mismatch==='version') data.set('/run-config.json',JSON.stringify({...JSON.parse(data.get('/run-config.json')),version:defaults.version}));
    const ui=await open(browser,data);
    try {
      await ui.enter();
      const hits=(await ui.debug()).hits;
      assert(!hits.some(h=>h.id==='run-launch'));
      assert(hits.some(h=>h.id==='entry-retry'));
      assert.equal(ui.seen.includes(path),mismatch==='digest');
      assert.equal(await ui.page.evaluate(key=>localStorage.getItem(key),key),null);
      console.log('Rejected',mismatch);
    } finally {await ui.close()}
  }
}

async function legacy(browser,width,height,touch=false,timed=false) {
  const {root,page,debug,click,idle,close}=await open(browser,new Map(),null,touch);
  try {
    await page.setViewportSize({width,height});
    await page.goto(root+'#trials',{waitUntil:'networkidle'});
    await idle();
    await click('entry-cases');
    const hit=(d,id)=>d.hits.find(h=>h.id===id);
    const selector=timed?'case=timed-evacuation':'desire=justice';
    if(!hit(await debug(),'entry-'+selector)) await click('entry-next');
    const {x,y,w,h}=hit(await debug(),'entry-'+selector).cssRect;
    await Promise.all([page.waitForURL(root+'?'+selector,{waitUntil:'networkidle'}),page.mouse.click(x+w/2,y+h/2)]);
    await idle();
    await click('preview-new');
    const d=await debug();
    if(timed) {
      const old=JSON.parse(await readFile(new URL('../../dist/cases/timed-evacuation.json',import.meta.url)));
      const action=old.actions.find(a=>a.id==='read-arrival-stub');
      assert.equal(action.requiresConfirmation,true);
      await click('scene:'+action.target);
      await click('radial:inspect');
      await click((await debug()).hits.find(h=>h.actionId===action.id).id);
      const after=await debug();
      assert.notEqual(after.dialogKind,'confirm');
      assert.equal(after.elapsed,d.elapsed+action.cost);
      console.log('Legacy compatibility bit ignored',action.id,after.elapsed);
      return;
    }
    const witch=hit(d,'scene:witch').cssRect;
    const board=hit(d,'journal');
    assert.equal(board.label,'线索板');
    assert(Math.abs(board.cssRect.x-((width-1440*Math.min(width/1440,height/810))/2+157*Math.min(width/1440,height/810)))<1);
    await click('journal');
    assert.equal((await debug()).dialogKind,'journal');
    await page.keyboard.press('Escape');
    await idle();
    await click('scene:witch');
    await click('radial:talk');
    const list=await debug();
    assert.equal(list.dialogKind,'field-choices');
    assert(!hit(list,'field:close'));
    await page.mouse.click(5,5);
    await idle();
    assert.equal((await debug()).dialogKind,'field-choices');
    await click('field:back');
    const back=await debug();
    assert.equal(back.radialTarget,'witch');
    assert.equal(back.keyboard,'radial:talk');
    assert.equal(back.elapsed,d.elapsed);
    assert.equal(back.revision,d.revision);
    await click('radial:talk');
    await click((await debug()).hits.find(h=>h.actionId==='ask-witch').id);
    const after=await debug();
    assert.equal(after.dialogKind,'v04-scene');
    assert.equal(after.scenePlayer.beatIndex,0);
    const tap=async(x,y)=>{await (touch?page.touchscreen.tap(x,y):page.mouse.click(x,y));await idle()};
    const border=width/height<16/9?[width/2,44]:[15,height/2];
    // Wait for the existing opening/tap guard, never inject a scene or an event.
    await page.waitForTimeout(180);
    await tap(...border);
    if((await debug()).scenePlayer.beatIndex===0){
      await page.waitForFunction(()=>globalThis.__uiHitDebug().scenePlayer.revealed);
      await page.waitForTimeout(160);
      await tap(...border);
    }
    assert.equal((await debug()).scenePlayer.beatIndex,1);
    await page.waitForFunction(()=>globalThis.__uiHitDebug().scenePlayer.revealed);
    await page.waitForTimeout(160);
    await tap(witch.x+witch.w/2,witch.y+witch.h/2);
    const done=await debug();
    assert(!done.scenePlayer&&!done.radialTarget);
    assert.equal(done.elapsed,after.elapsed);
    assert.equal(done.revision,after.revision);
    console.log('Legacy HUD, return, letterbox, final hotspot',width,height,touch,back.keyboard,done.elapsed);
  } finally {await close()}
}

const sample=await build(source);
const {chromium}=await import(pathToFileURL(resolve(pw)));
const browser=await chromium.launch({executablePath:chrome,headless:true,timeout:0,
  args:['--enable-unsafe-swiftshader','--disable-background-networking']});
try {
  await exerciseMenu(browser,sample);
  if(previous) await previewEquipment(browser,sample,previous);
  await legacy(browser,1440,900);
  await legacy(browser,1280,600,true);
  await legacy(browser,1440,900,false,true);
  await exercise(browser,sample);
  await exercise(browser,sample,true);
} finally {await browser.close()}
