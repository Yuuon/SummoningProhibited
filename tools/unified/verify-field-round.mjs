import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {primaryRoutes} from './routes.mjs';
import {loadBuild,pointers,choose,sha,snapshot} from './verify.mjs';
import {canvasDriver} from './canvas-driver.mjs';
import {serveUnified} from './serve.mjs';

const [root,pw,chrome]=process.argv.slice(2);
assert(root&&Boolean(pw)===Boolean(chrome),'Usage: verify-field-round.mjs BUILD [PLAYWRIGHT_MODULE CHROME]');
const file=path=>join(resolve(root),path);
const runtime=path=>import(pathToFileURL(file(path)));
const {read,buildV03Command}=await loadBuild(resolve(root));
const {openInteractionDirectory}=await runtime('tools/unified/directory.mjs');
const {compileItinerary}=await runtime('dist/run-itinerary.mjs');
const {fieldRoundConfig}=await runtime('dist/run-field-case.mjs');
const {createRoomEngine}=await runtime('dist/run-engine.mjs');
const {fieldRoundEntry,resolveEntry}=await runtime('dist/runtime-entries.mjs');
const directory=await openInteractionDirectory(read);
const bytes=await readFile(file('dist/cases/catalog.json'));
assert.equal(sha(bytes),directory.catalogSha256);
const rows=JSON.parse(bytes);
const defaults=JSON.parse(await readFile(file('dist/run-config.json')));
const config=await fieldRoundConfig(rows,defaults);
const packs=new Map(),bindings=new Map(),sources=new Map(),original=new Map();
for(const {id,binding,round} of rows) {
  const row=directory.rows.get(round.scriptId);
  assert.deepEqual(binding,row.binding);
  packs.set(id,JSON.parse(await read(binding.path)));
  bindings.set(id,binding);
  sources.set(id,pointers(await directory.sourceMap(row)));
  original.set(id,row.rowId);
}
const engine=createRoomEngine(config,packs,bindings);
const urlFor='http://127.0.0.1/?trial=field-round';
assert(fieldRoundEntry&&resolveEntry(new URL(urlFor)).entry===fieldRoundEntry);
for(const url of [urlFor+'&trial=field-round',urlFor.replace('127.0.0.1','example.org'),urlFor.replace('field-round','script-pool')])
  assert(!resolveEntry(new URL(url)).entry);
const planner=compileItinerary(config.itinerary,new Set(packs.keys()),config.cases);
const orders=new Set();
for(let seed=0;seed<4096;seed++) {
  const plan=planner.generate(seed);
  assert.equal(plan.stages.length,2);
  assert.equal(new Set(plan.stages.map(s=>config.cases[s.caseRef].scriptId)).size,2);
  assert.deepEqual(planner.enterNext(plan,1,[]),plan);
  orders.add(plan.stages[0].caseRef);
}
assert.equal(orders.size,2);
assert.throws(()=>createRoomEngine({...config,equipment:defaults.equipment},packs,bindings));
assert.throws(()=>createRoomEngine({...config,inventoryMode:null},packs,bindings));
const dup=structuredClone(config);
Object.values(dup.cases)[1].scriptId=Object.values(dup.cases)[0].scriptId;
assert.throws(()=>createRoomEngine(dup,packs,bindings));
const run=(e,s,actionId)=>e.v03Dispatch(s,{type:'run',actionId,args:{},revision:s.revision});
const cold=(e,s)=>assert.deepEqual(e.loadV03Save(JSON.stringify(s)),s);
const attempt='attempt:subject:pending-subject';
const early=['move:go-0-2','focus:subject',attempt];
const route=(id,fail)=>fail?[...early,'closeInquiry:case']:
  [...early,'move:go-2-0',...primaryRoutes[original.get(id)]];
const find=(view,id,next)=>view.actions.find(a=>a.id===next)??choose(view,sources.get(id),next);
const defaultWallet=reports=>reports.reduce((n,r)=>n+Math.floor(r.breakdown.total/defaults.scorePerCurrency),0);

async function exercise(e,failAt=-1) {
  let state=run(e,e.createV03Run(),'launch').state;
  assert.equal(state.phase,'field');
  for(let stage=0;stage<2;stage++) {
    const {field}=state;
    cold(e,state);
    assert.equal(state.index,stage);
    assert.equal(e.reviewField(state).records.length,0);
    assert.equal(field.revision,0);
    assert.deepEqual(field.evidence,[]);
    assert(!field.selected&&!field.verified&&!field.flags?.length&&!field.consentReceipt);
    assert(!run(e,state,'advance').ok);
    for(const name of route(field.caseId,failAt===stage)) {
      const view=e.v03View(state),action=find(view,field.caseId,name);
      const command=buildV03Command(view,action);
      const result=e.v03Dispatch(state,command);
      assert(result.ok,JSON.stringify([name,result.reason]));
      assert(!e.v03Dispatch(result.state,command).ok);
      state=result.state;
      cold(e,state);
      assert(!state.bag.length&&!state.flags.length&&!state.progressFlags.length);
    }
    if(failAt===stage) {
      assert.equal(state.field.phase,'failed');
      assert.equal(state.reports.length,stage);
      break;
    }
    assert.equal(state.reports.at(-1).breakdown.total,state.field.report.score);
    if(!stage) {
      assert.equal(state.phase,'between');
      assert(!run(e,state,'resupply').ok);
      assert(!run(e,state,'home').ok);
      const first=e.reviewField(state).records;
      assert(first.length>0);
      const advanced=run(e,state,'advance').state;
      assert.deepEqual(advanced.reports,state.reports);
      assert.notEqual(advanced.field.caseId,field.caseId);
      for(const {revision} of first) assert(!e.review(advanced,revision));
      state=advanced;
    }
  }
  assert.equal(state.phase,'settlement');
  assert(!run(e,state,'advance').ok);
  const home=run(e,state,'home').state;
  const second=run(e,home,'launch').state;
  cold(e,second);
  assert.equal(second.round,2);
  assert.equal(second.reports.length,0);
  assert.equal(e.reviewField(second).records.length,0);
  assert.equal(second.wallet,home.wallet);
  cold(e,home);
  assert.equal(home.wallet,defaultWallet(state.reports));
  assert.equal(home.lastSettlement.finished,failAt===-1);
  assert(!run(e,home,'home').ok);
  const forged=structuredClone(state);
  forged.field.flags=['foreign'];
  assert(!e.loadV03Save(forged));
  return home;
}
for(const index of [-1,0,1]) await exercise(engine,index);

// Change actual case/config IDs, bindings, weights and order in memory only.
const renamed=structuredClone(rows).reverse(), others=new Map();
for(const [i,row] of renamed.entries()) {
  const pack=structuredClone(packs.get(row.id)), id='alternate-field-'+i;
  original.set(id,original.get(row.id));
  sources.set(id,sources.get(row.id));
  pack.id=pack.configId=row.id=id;
  row.round={scriptId:'different-'+i,category:i?'abnormal':'standard',weight:i+1};
  row.binding={...row.binding,caseId:id,configId:id,packSha256:sha(JSON.stringify(pack)),
    path:'cases/'+id+'.json',bundleSha256:null};
  others.set(id,pack);
}
const alternate=createRoomEngine(await fieldRoundConfig(renamed,defaults),others,new Map(renamed.map(r=>[r.id,r.binding])));
assert(!engine.loadV03Save(await exercise(alternate)));
console.log('4096 plans, two orders, successful and failed rounds, renamed bindings passed');

// Replay real saves from the parent source tree without reading player storage.
if(process.env.PREVIOUS_ROOM_TREE) {
  const old=await import(pathToFileURL(resolve(process.env.PREVIOUS_ROOM_TREE,'dist/run-session.mjs')));
  const {roomSession}=await import('../../dist/run-session.mjs');
  const published=await import('../../dist/runtime-entries.mjs');
  assert(!published.resolveEntry(new URL(urlFor)).entry);
  for(const preview of [false,true]) {
    const {engine:prior,saveKey}=await old.roomSession({preview});
    const current=await roomSession({preview});
    assert.equal(current.saveKey,saveKey);
    const versions=new Set();
    for(let i=0;i<12;i++) {
      let s=run(prior,prior.createV03Run(),'launch').state;
      versions.add(s.plan.stages[0].caseRef);
      cold(current.engine,s);
      const view=prior.v03View(s);
      assert.deepEqual(current.engine.v03View(s),view);
      const action=view.actions.find(a=>a.enabled&&a.type==='interact')??view.actions.find(a=>a.enabled);
      const command=buildV03Command(view,action);
      const played=prior.v03Dispatch(s,command);
      assert(played.ok,action.id);
      s=played.state;
      cold(current.engine,s);
      assert.deepEqual(current.engine.v03View(s),prior.v03View(s));
      assert(!engine.loadV03Save(s));
      assert(!current.engine.loadV03Save(engine.createV03Run()));
      cold(current.engine,run(prior,s,'withdraw').state);
    }
    console.log(preview?'Old pool':'Old room','36 snapshots', [...versions]);
  }
}

async function browserChecks() {
  const {chromium}=await import(pathToFileURL(resolve(pw)));
  const {server,url}=await serveUnified(resolve(root),0);
  let browser;
  try {
    browser=await chromium.launch({executablePath:chrome,headless:true,timeout:0,
      args:['--enable-unsafe-swiftshader','--disable-background-networking']});
    for(const failAt of [-1,0,1]) {
      const page=await browser.newPage({viewport:{width:1440,height:810}});
      const {debug,idle,click,dismiss,act,seen}=canvasDriver(page);
      const address=new URL('/?trial=field-round',url).href;
      const key='summoning-prohibited:field-round:1';
      const readKey=k=>page.evaluate(k=>localStorage.getItem(k),k);
      const disk=async()=>JSON.parse(await readKey(key));
      const state=async()=>{
        const db=await disk();
        const saved=JSON.parse((db.active??db.records[fieldRoundEntry.saveKey]).rawSave);
        cold(engine,saved);
        return saved;
      };
      async function resume() {
        const before=await readKey(key);
        await page.reload({waitUntil:'networkidle'});
        await idle();
        await click('preview-continue');
        await dismiss();
        assert.equal(await readKey(key),before);
      }
      const ordinary='summoning-prohibited:single-run:1',single='summoning-prohibited:field-preview:1';
      await page.goto(url,{waitUntil:'networkidle'});
      await page.evaluate(k=>localStorage.setItem(k,'untouched'),ordinary);
      // Enter through the menu with a clean single-case slot; the round must
      // subsequently ignore even unreadable saves from unrelated entries.
      await page.goto(new URL('/',url).href,{waitUntil:'networkidle'});
      await idle();
      const menu=(await debug()).hits.find(h=>h.id==='entry-trial=field-round');
      assert(menu);
      const {x,y,w,h}=menu.cssRect;
      await Promise.all([page.waitForURL(address,{waitUntil:'networkidle'}),page.mouse.click(x+w/2,y+h/2)]);
      await idle();
      await page.evaluate(k=>localStorage.setItem(k,'untouched'),single);
      assert.equal(await readKey(key),null);
      await click('run-launch');
      await dismiss();
      const initial=await state();
      assert.equal(new Set(initial.plan.stages.map(s=>s.caseRef)).size,2);
      for(let index=0;index<2;index++) {
        const current=await state();
        const {caseRef,seed}=current.plan.stages[index];
        const binding=bindings.get(caseRef);
        let isolated=await directory.consumer().createRun(binding,seed);
        assert.equal(current.index,index);
        assert.deepEqual(current.field,snapshot(isolated));
        assert.equal(current.reports.length,index);
        assert.equal((await debug()).settings.lowDifficultyHints,false);
        assert(seen.includes('/unified/'+binding.path));
        console.log('Started',index+1,caseRef,'failAt',failAt);
        if(index===1) await resume();
        for(const name of route(caseRef,index===failAt)) {
          const view=isolated.view(),action=find(view,caseRef,name);
          const previous=await readKey(key);
          await act(view,action.id,async()=>assert.equal(await readKey(key),previous));
          await dismiss();
          const result=isolated.submit(buildV03Command(view,action));
          assert(result.ok);
          isolated=result.session;
          const saved=await state();
          assert.equal(saved.index,index);
          assert.deepEqual(saved.field,snapshot(isolated));
          assert.deepEqual(engine.reviewField(saved).records.map(r=>r.action.id),
            isolated.reviewField().records.map(r=>r.action.id));
          if(name===attempt||name==='do-truth') await resume();
        }
        const completed=await state();
        assert.equal((await debug()).dialogKind,'run-panel');
        if(index===failAt) {
          assert.equal(completed.field.phase,'failed');
          assert.equal(completed.reports.length,index);
          assert.match(engine.v03View(completed).notice,/未执行送还/);
          break;
        }
        assert.equal(completed.reports[index].breakdown.total,completed.field.report.score);
        if(!index) {
          assert.equal(completed.phase,'between');
          await resume();
          const before=await readKey(key);
          await click('run-report');
          const report=(await debug()).dialogText;
          assert(report.includes(completed.field.report.outcome.result));
          assert.doesNotMatch(report,/基准|起评分|耗时调整/);
          await page.keyboard.press('Escape');
          await idle();
          assert.equal(await readKey(key),before);
          await click('run-advance');
          await click('run-advance-cancel');
          assert.equal(await readKey(key),before);
          await click('run-advance');
          await resume();
          assert(!(await debug()).hits.some(h=>h.id==='run-advance-ok'));
          await click('run-advance');
          await click('run-advance-ok');
          assert.deepEqual((await state()).reports,completed.reports);
        }
      }
      const final=await state();
      assert.equal(final.phase,'settlement');
      assert.equal(final.wallet,0);
      await resume();
      assert(!(await debug()).hits.some(h=>h.id.startsWith('run-advance')||h.id==='run-resupply'));
      await click('run-home');
      const home=await state();
      assert.equal((await disk()).active,null);
      assert.equal(home.lastSettlement.finished,failAt===-1);
      assert.equal(home.wallet,defaultWallet(final.reports));
      await page.reload({waitUntil:'networkidle'});
      await idle();
      assert.deepEqual(await state(),home);
      assert.equal(await readKey(ordinary),'untouched');
      assert.equal(await readKey(single),'untouched');
      console.log('Canvas settlement',home.lastSettlement.finished,final.reports.length,home.wallet);
      await page.close();
    }
  } finally {
    try {await browser?.close()} finally {server.close()}
  }
}
if(pw) await browserChecks();
