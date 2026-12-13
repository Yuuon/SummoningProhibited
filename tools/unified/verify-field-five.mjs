import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {loadBuild,pointers,choose,sha} from './verify.mjs';
import {primaryRoutes} from './routes.mjs';
import {canvasDriver} from './canvas-driver.mjs';
import {serveUnified} from './serve.mjs';

const [root,pw,chrome]=process.argv.slice(2);
assert(root&&Boolean(pw)===Boolean(chrome),'Usage: verify-field-five.mjs BUILD [PLAYWRIGHT_MODULE CHROME]');
const runtime=path=>import(pathToFileURL(resolve(root,path)));
const {directory,read,buildV03Command}=await loadBuild(resolve(root));
const {openInteractionDirectory}=await runtime('tools/unified/directory.mjs');
const {fieldRoundConfig}=await runtime('dist/run-field-case.mjs');
const {compileItinerary}=await runtime('dist/run-itinerary.mjs');
const {createRoomEngine}=await runtime('dist/run-engine.mjs');
const {fieldRoundEntry,resolveEntry}=await runtime('dist/runtime-entries.mjs');
const {validateCatalogPack}=await runtime('dist/v04-shared-runtime-sessions.mjs');
const local=await openInteractionDirectory(read);
const raw=await readFile(resolve(root,'dist/cases/catalog.json'));
assert.equal(sha(raw),local.catalogSha256);
const rows=JSON.parse(raw),defaults=JSON.parse(await readFile(resolve(root,'dist/run-config.json')));
const config=await fieldRoundConfig(rows,defaults);
const packs=new Map(),bindings=new Map(),maps=new Map();
assert.equal(fieldRoundEntry.stageCount,5);
assert(!resolveEntry(new URL('https://example.org/?trial=field-round')).entry);
for(const {id,binding,round,roundOnly} of rows) {
  const src=roundOnly?directory:local;
  const row=src.rows.get(round.scriptId),origin=directory.rows.get(round.scriptId);
  assert.deepEqual(binding,row.binding);
  assert.equal(row.parent?.caseId??binding.caseId,origin.binding.caseId);
  assert(origin.source.file&&origin.source.sha256&&primaryRoutes[row.rowId]?.length);
  const pack=JSON.parse(await read(binding.path));
  validateCatalogPack(pack);
  await src.consumer().createRun(binding,7);
  if(roundOnly) assert(!resolveEntry(new URL('http://127.0.0.1/?case='+id)).entry);
  packs.set(id,pack);
  bindings.set(id,binding);
  maps.set(id,pointers(await src.sourceMap(row)));
  console.log(row.rowId,origin.cells,origin.source.file,origin.producer,binding.readerVersion,binding.packSha256);
}
const planner=compileItinerary(config.itinerary,new Set(packs.keys()),config.cases);
const engine=createRoomEngine(config,packs,bindings);
const item=config.swapTool.id;
const remaining=s=>s.bag.find(i=>i.instanceId===item).usesLeft;
const script=ref=>config.cases[ref].scriptId;
const labels=plan=>plan.stages.map(stage=>script(stage.caseRef));
const cold=s=>assert.deepEqual(engine.loadV03Save(JSON.stringify(s)),s);
const command=(s,actionId,args={})=>({type:'run',actionId,args,revision:s.revision});
const orders=new Set();
const target=['royal-mandate.r12','outsider.r11','royal-mandate.r10','war.r10','despair.r05'];
let seed;
for(let i=0;i<65536&&orders.size<720;i++) {
  const plan=planner.generate(i),ids=labels(plan);
  assert.equal(new Set(ids).size,5);
  orders.add(ids.join());
  if(ids.join()===target.join()) seed??=i;
  const spare=rows.filter(r=>!ids.includes(r.round.scriptId));
  assert.equal(spare.length,1);
  for(let slot=1;slot<5;slot++) {
    const result=planner.replaceNext(plan,slot,spare[0].round.category,[]);
    assert.equal(result.plan.stages[slot].caseRef,spare[0].id);
    assert.equal(new Set(labels(result.plan)).size,5);
    assert.deepEqual(labels(plan),ids);
  }
}
assert.equal(orders.size,720);
assert.notEqual(seed,undefined);
console.log('All 720 reservations reached and replacement checked at each boundary. Replay seed',seed);

const early=['move:go-0-2','focus:subject','attempt:subject:pending-subject','move:go-2-0'];
async function run(branch,ui) {
  const initial=engine.createV03Run();
  let s;
  try {
    crypto.getRandomValues=a=>a.fill(seed);
    s=engine.v03Dispatch(initial,command(initial,'launch')).state;
  } finally {delete crypto.getRandomValues}
  cold(s);
  assert.deepEqual(labels(s.plan),target);
  await ui?.launch(s);
  const visited=[];
  async function send(c,action) {
    const prev=s,next=engine.v03Dispatch(s,c);
    assert(next.ok,JSON.stringify([c,next.reason]));
    s=next.state;
    assert(!engine.v03Dispatch(s,c).ok);
    if(!action||s.phase!=='field') cold(s);
    await ui?.step(c,action,prev,s);
  }
  for(let i=0;i<5;i++) {
    assert.equal(s.index,i);
    assert.equal(s.field.caseId,s.plan.stages[i].caseRef);
    assert.equal(s.reports.length,i);
    assert.equal(s.field.revision,0);
    assert(!s.field.flags?.length&&!s.field.verified&&!s.field.selected&&!s.field.consentReceipt);
    assert.deepEqual(s.field.evidence,[]);
    assert(!engine.reviewField(s).records.length);
    const id=script(s.field.caseId);
    visited.push(id);
    assert.equal(new Set(visited).size,i+1);
    const route=branch&&i===0?[...early,...primaryRoutes[id]]:primaryRoutes[id];
    for(const name of route) {
      const v=engine.v03View(s);
      const action=v.actions.find(a=>a.id===name)??choose(v,maps.get(v.caseId),name);
      await send(buildV03Command(v,action),{v,id:action.id});
      if(name===early[2]) {
        assert(s.field.selected&&!s.field.verified);
        await ui?.resume();
      }
      if(name==='do-truth'&&packs.get(s.field.caseId).interactions) {
        assert(s.field.flags.includes('record-truth'));
        await ui?.resume();
      }
    }
    assert.equal(s.field.phase,'complete');
    assert.equal(s.reports.length,i+1);
    assert.equal(s.phase,i===4?'settlement':'between');
    console.log(ui?'Chrome':'Node',branch?'swap':'direct',i+1,id,s.revision,s.bag.map(b=>[b.instanceId,b.usesLeft]));
    if(i===4) break;
    await ui?.resume();
    const carry=s.bag;
    if(branch&&i===0) {
      const spare=rows.find(r=>!labels(s.plan).includes(r.round.scriptId));
      await send(command(s,'swap',{id:item,category:spare.round.category}));
      assert.equal(s.field.caseId,spare.id);
      assert.equal(remaining(s),config.swapTool.uses-1);
    } else {
      if(branch&&i===2) {
        assert.equal(remaining(s),0);
        await send(command(s,'resupply'));
        assert.equal(s.phase,'supply');
        assert.equal(remaining(s),config.swapTool.uses);
        assert.equal(s.points,Math.floor(s.reports.at(-1).breakdown.total/config.scorePerSupplyPoint));
        await ui?.resume();
      }
      await send(command(s,'advance'));
    }
    for(const old of carry) {
      assert(s.bag.some(b=>b.instanceId===old.instanceId));
      if(old.instanceId!==item||!branch||![0,2].includes(i)) assert.equal(s.field.inventory[old.instanceId],old.usesLeft);
    }
    await ui?.resume();
  }
  assert.deepEqual(visited,labels(s.plan));
  assert.equal(s.bag.length,3);
  await ui?.resume();
  await ui?.reports(s);
  const reports=s.reports;
  await send(command(s,'home'));
  assert.equal(s.phase,'room');
  assert(s.lastSettlement.finished);
  assert.deepEqual(s.lastSettlement.reports,reports);
  assert.equal(s.wallet,reports.reduce((sum,r)=>sum+Math.floor(r.breakdown.total/config.scorePerCurrency),0));
  assert.equal(remaining(s),config.swapTool.uses);
  console.log('Confirmed',s.wallet,'currency',s.points,'supply points');
  return visited;
}
const direct=await run(false),alternative=await run(true);
assert.equal(new Set([...direct,...alternative]).size,6);

async function canvas(browser,url,branch) {
  const ctx=await browser.newContext({viewport:{width:1440,height:810}});
  try {
    const page=await ctx.newPage();
    const {debug,click,act,idle,dismiss}=canvasDriver(page);
    const key=fieldRoundEntry.ledgerCategories?'summoning-prohibited:field-ledger-5:1':'summoning-prohibited:field-swap-5:1';
    const guards=['single-run','field-preview','field-round','field-inventory','field-swap'].map(k=>'summoning-prohibited:'+k+':1');
    const read=(k=key)=>page.evaluate(k=>localStorage.getItem(k),k);
    const saved=async()=>{
      const db=JSON.parse(await read());
      const state=JSON.parse((db.active??db.records[fieldRoundEntry.saveKey]).rawSave);
      cold(state);
      return state;
    };
    let reloads=0;
    async function resume() {
      const bytes=await read();
      await page.reload({waitUntil:'networkidle'});
      await idle();
      await click('preview-continue');
      await dismiss();
      assert.equal(await read(),bytes);
      reloads++;
    }
    const ui={resume,async launch(expected) {
      await page.goto(new URL('/',url).href,{waitUntil:'networkidle'});
      await idle();
      const hit=(await debug()).hits.find(h=>h.id==='entry-trial=field-round');
      assert(hit&&hit.label===fieldRoundEntry.label);
      const {x,y,w,h}=hit.cssRect;
      await Promise.all([page.waitForURL(new URL('/?trial=field-round',url).href,{waitUntil:'networkidle'}),
        page.mouse.click(x+w/2,y+h/2)]);
      await idle();
      assert.equal(await read(),null);
      await page.evaluate(({seed,guards})=>{
        for(const k of guards) localStorage.setItem(k,'untouched');
        const random=crypto.getRandomValues.bind(crypto);
        crypto.getRandomValues=a=>{
          if(!(a instanceof Uint32Array)||a.length!==1) return random(a);
          delete crypto.getRandomValues;
          return a.fill(seed);
        };
      },{seed,guards});
      await click('run-launch');
      await dismiss();
      assert.equal((await debug()).settings.lowDifficultyHints,false);
      assert.deepEqual(await saved(),expected);
    },async step(c,action,prev,expected) {
      if(action) await act(action.v,action.id);
      else if(c.actionId==='swap') {
        const button='run-swap-'+c.args.category;
        await click(button);
        await click('run-swap-cancel');
        assert.deepEqual(await saved(),prev);
        await click(button);
        await click('run-swap-ok');
      } else {
        await click('run-'+c.actionId);
        if(prev.phase==='between') await click('run-'+c.actionId+'-ok');
      }
      await dismiss();
      if(c.actionId==='home') {
        await page.reload({waitUntil:'networkidle'});
        await idle();
        const actual=await saved();
        // Home captures fresh entropy for a future round.
        for(const k of ['phase','wallet','bag','points','lastSettlement','revision']) assert.deepEqual(actual[k],expected[k]);
        for(const k of guards) assert.equal(await read(k),'untouched');
        console.log('Home reloaded, cold resumes',reloads);
      } else assert.deepEqual(await saved(),expected);
    },async reports(s) {
      const bytes=await read();
      for(let i=0;i<s.reports.length;i++) {
        if(i===3) await click('run-reports');
        await click('run-report-'+(i%3));
        const text=(await debug()).dialogText;
        assert(text.includes(s.reports[i].outcome.result));
        assert.doesNotMatch(text,/基准|起评分|耗时调整/);
        await page.keyboard.press('Escape');
        await idle();
      }
      await click('run-reports');
      assert.equal(await read(),bytes);
    }};
    assert.deepEqual(await run(branch,ui),branch?alternative:direct);
  } finally {await ctx.close()}
}
if(pw) {
  const {chromium}=await import(pathToFileURL(resolve(pw)));
  const {server,url}=await serveUnified(resolve(root),0);
  let browser;
  try {
    browser=await chromium.launch({executablePath:chrome,headless:true,timeout:0,
      args:['--enable-unsafe-swiftshader','--disable-background-networking']});
    for(const branch of [false,true]) await canvas(browser,url,branch);
  } finally {
    try {await browser?.close()} finally {server.close()}
  }
}
