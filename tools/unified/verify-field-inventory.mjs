import assert from 'node:assert/strict';
import {readFile,writeFile,mkdtemp,cp,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {loadBuild,pointers,choose} from './verify.mjs';
import {primaryRoutes} from './routes.mjs';
import {canvasDriver} from './canvas-driver.mjs';
import {serveUnified} from './serve.mjs';
import {json,digest} from '../story-migration/producer.mjs';
import {campaignDefinition} from '../../dist/v04-campaign-data.mjs';

const [root,pw,chrome]=process.argv.slice(2);
assert(root&&Boolean(pw)===Boolean(chrome),'Usage: verify-field-inventory.mjs BUILD [PLAYWRIGHT_MODULE CHROME]');
const {items}=campaignDefinition.stages.expedition;
const permit=items.find(i=>i.story),camera=items.find(i=>i.maxUses>0);
const value=campaignDefinition.exchangePoints[permit.itemId];
const r10='royal-mandate.r10',r12='royal-mandate.r12';
const key='summoning-prohibited:field-inventory:1';
const target='point-site1-2',firstTarget='point-site0-2';
const check='survey:'+target+':held',photo=id=>'use:'+id+':'+camera.instanceId;
const pick='takeMaterial:'+firstTarget+':permit';
const load=async path=>JSON.parse(await readFile(path));
const runtime=(dir,file)=>import(pathToFileURL(join(dir,file)));
const fieldItem=(item,x,medium)=>({id:item.instanceId,itemId:item.itemId,label:item.label,
  visual:medium,medium,origin:item.origin,uses:item.maxUses,x,y:0,...(item.story?{story:true}:{})});

// Only the disposable test build gets these data changes. Keep both case
// bindings internally consistent and let the browser verify all directory pins.
async function fixture(dir) {
  await cp(resolve(root),dir,{recursive:true});
  const catalogPath=join(dir,'dist/cases/catalog.json'),catalog=await load(catalogPath);
  const manifestPath=join(dir,'unified/interactions/manifest.json'),manifest=await load(manifestPath);
  const old=digest(manifest);
  for(const row of manifest.rows) {
    const binding=row.binding,path=join(dir,'unified',binding.path),pack=await load(path);
    const {world,interactions}=pack;
    const first=row.rowId===r10;
    world.inventory.push(fieldItem(camera,1,'camera'));
    world.entities.find(e=>e.id===(first?firstTarget:target)).reading={medium:'camera',records:[]};
    if(first) {
      world.inventory.push(fieldItem(permit,2,'warrant'));
      world.fieldwork.pickups=[{id:'permit',target:firstTarget,at:'site0',item:permit.instanceId,
        requires:[],result:'held-permit',cost:1}];
      world.facts.push({id:'held-permit',kind:'fact',source:firstTarget,label:permit.label,text:permit.detail});
      pack.story.investigation.investigationCards['held-permit']={keywords:[permit.label]};
    } else {
      interactions.flags.push('held-check');
      interactions.actions.push({id:'held',verb:'survey',target,at:'site1',visibleWhen:{items:[permit.instanceId]},
        outcomes:[{id:'held',cost:1,set:['held-check']}]});
    }
    binding.packVersion=pack.version+='-inventory-test';
    binding.packSha256=digest(pack);
    const sourceMap=await load(join(dir,'unified',row.sourceMap));
    binding.bundleSha256=digest({packSha256:binding.packSha256,sourceMap});
    catalog.find(c=>c.id===binding.caseId).binding=binding;
    await writeFile(path,json(pack));
  }
  manifest.catalogSha256=digest(catalog);
  await writeFile(catalogPath,json(catalog));
  await writeFile(manifestPath,json(manifest));
  const pins=join(dir,'tools/unified/pins.mjs');
  await writeFile(pins,(await readFile(pins,'utf8')).replace(old,digest(manifest)));
}

async function setup(dir) {
  const {read,buildV03Command}=await loadBuild(dir);
  const {openInteractionDirectory}=await runtime(dir,'tools/unified/directory.mjs');
  const {fieldRoundConfig}=await runtime(dir,'dist/run-field-case.mjs');
  const {createRoomEngine}=await runtime(dir,'dist/run-engine.mjs');
  const {compileItinerary}=await runtime(dir,'dist/run-itinerary.mjs');
  const {fieldRoundEntry}=await runtime(dir,'dist/runtime-entries.mjs');
  assert(fieldRoundEntry.sharedInventory);
  const rows=await load(join(dir,'dist/cases/catalog.json'));
  const defaults=await load(join(dir,'dist/run-config.json'));
  const config=await fieldRoundConfig(rows,defaults);
  const directory=await openInteractionDirectory(read);
  const packs=new Map(),bindings=new Map(),maps=new Map(),ids=new Map();
  for(const row of directory.rows.values()) {
    const id=row.binding.caseId;
    await directory.consumer().createRun(row.binding,7);
    packs.set(id,JSON.parse(await read(row.binding.path)));
    bindings.set(id,row.binding);
    maps.set(id,pointers(await directory.sourceMap(row)));
    ids.set(id,row.rowId);
  }
  const engine=createRoomEngine(config,packs,bindings);
  const planner=compileItinerary(config.itinerary,new Set(packs.keys()),config.cases);
  function seedFor(first) {
    for(let i=0;i<4096;i++) if(ids.get(planner.generate(i).stages[0].caseRef)===first) return i;
    assert.fail('missing order');
  }
  const cold=s=>assert.deepEqual(engine.loadV03Save(JSON.stringify(s)),s);
  const send=(s,c)=>{
    const next=engine.v03Dispatch(s,c);
    assert(next.ok,JSON.stringify([c,next.reason]));
    cold(next.state);
    assert(!engine.v03Dispatch(next.state,c).ok);
    return next.state;
  };
  const run=(s,actionId)=>send(s,{type:'run',actionId,args:{},revision:s.revision});
  const action=(view,name)=>view.actions.find(a=>a.id===name)??choose(view,maps.get(view.caseId),name);
  const play=(s,name)=>{
    const v=engine.v03View(s);
    return send(s,buildV03Command(v,action(v,name)));
  };
  return {config,engine,ids,seedFor,cold,run,action,play,packs,bindings,createRoomEngine};
}
const held=(s,item)=>s.bag.find(i=>i.instanceId===item.instanceId);
const count=(s,item=camera)=>held(s,item)?.usesLeft;
const firstRoute=[pick,photo(firstTarget),...primaryRoutes[r10]];
const secondRoute=primaryRoutes[r12].slice(1);
function transitionChecks(ctx) {
  const {run,play,engine,ids,config,packs,bindings,createRoomEngine}=ctx;
  assert.throws(()=>createRoomEngine({...config,exchangePoints:{}},packs,bindings));
  const variants=structuredClone(packs);
  [...variants.values()][0].world.inventory.find(i=>i.id===camera.instanceId).uses++;
  assert.throws(()=>createRoomEngine(config,variants,bindings));
  const large=structuredClone(packs);
  [...large.values()][0].world.inventory[0].width=2;
  assert.throws(()=>createRoomEngine(config,large,bindings));
  const conflict=structuredClone(packs);
  [...conflict.values()][0].world.inventory.find(i=>i.story).origin='bureau';
  assert.throws(()=>createRoomEngine(config,conflict,bindings));
  let start;
  try {
    globalThis.crypto.getRandomValues=a=>a.fill(ctx.seedFor(r10));
    start=run(engine.createV03Run(),'launch');
  } finally {delete globalThis.crypto.getRandomValues}
  assert.equal(ids.get(start.field.caseId),r10);
  const between=firstRoute.reduce(play,start);
  assert.equal(between.phase,'between');
  assert.equal(count(between),camera.maxUses-1);
  assert(held(between,permit).story);
  const removed=play(play(start,pick),'discardMaterial:'+permit.instanceId);
  assert(!held(removed,permit));
  const due=Math.floor(between.reports[0].breakdown.total/config.scorePerSupplyPoint);
  for(const refill of [false,true]) {
    let s=refill?run(between,'resupply'):between;
    if(refill) {
      assert.equal(s.points,value+due);
      assert.equal(s.wallet,0);
      assert(!runAllowed(s,'resupply'));
    }
    s=run(s,'advance');
    assert.equal(ids.get(s.field.caseId),r12);
    assert.equal(s.field.revision,0);
    assert(!s.field.selected&&!s.field.verified&&!s.field.consentReceipt&&!s.field.flags?.length);
    assert.deepEqual(s.field.evidence,[]);
    assert.equal(count(s),camera.maxUses-Number(!refill));
    assert.equal(!!held(s,permit),!refill);
    const extra=structuredClone(s);
    extra.bag[0].usesLeft=42;
    assert(!engine.loadV03Save(extra));
    assert(!runAllowed(s,'advance')&&!runAllowed(s,'resupply'));
    s=play(s,'go-0-1');
    assert.equal(engine.v03View(s).actions.some(a=>a.id===check&&a.enabled),!refill);
    if(!refill) assert(play(s,check).field.flags.includes('held-check'));
    let exhausted=s;
    for(let j=count(s);j>0;j--) exhausted=play(exhausted,photo(target));
    assert.equal(count(exhausted),0);
    assert(!engine.v03View(exhausted).actions.some(a=>a.id===photo(target)&&a.enabled));
    const late=secondRoute.reduce(play,exhausted);
    const home=run(late,'home');
    assert(!runAllowed(home,'home')&&!held(home,permit));
    assert.equal(count(home),camera.maxUses);
    assert.equal(home.points,value+(refill?due:0));
    assert.equal(home.wallet,late.reports.reduce((n,r)=>n+Math.floor(r.breakdown.total/config.scorePerCurrency),0));
    const second=run(home,'launch');
    assert.equal(second.wallet,home.wallet);
    assert.equal(second.points,0);
    assert(!held(second,permit));
    const forged=structuredClone(home);
    forged.points+=value;
    assert(!engine.loadV03Save(forged));
  }
  function runAllowed(s,actionId) {
    return engine.v03Dispatch(s,{type:'run',actionId,args:{},revision:s.revision}).ok;
  }
  console.log('Cold transitions, discard, exhaustion, duplicate commands and accounting passed');
}

async function browserChecks(dir,ctx,fixtureMode=true) {
  const {chromium}=await import(pathToFileURL(resolve(pw)));
  const {server,url}=await serveUnified(dir,0);
  const address=new URL('/?trial=field-round',url).href;
  const {engine,ids,seedFor,cold,run,action,play,config}=ctx;
  const protectedKeys=['single-run','field-preview','field-round'].map(n=>'summoning-prohibited:'+n+':1');
  let browser;
  try {
    browser=await chromium.launch({executablePath:chrome,headless:true,timeout:0,
      args:['--enable-unsafe-swiftshader','--disable-background-networking']});
    const page=await browser.newPage({viewport:{width:1440,height:810}});
    const {debug,click,idle,act,dismiss}=canvasDriver(page);
    const read=k=>page.evaluate(k=>localStorage.getItem(k),k);
    const saved=async()=>{
      const db=JSON.parse(await read(key));
      assert(db,JSON.stringify((await debug()).hits.map(h=>h.id)));
      const s=JSON.parse((db.active??Object.values(db.records)[0]).rawSave);
      cold(s);
      return s;
    };
    const resume=async()=>{
      const before=await read(key);
      await page.reload({waitUntil:'networkidle'});
      await idle();
      await click('preview-continue');
      await dismiss();
      assert.equal(await read(key),before);
    };
    const press=async(id,command)=>{
      const expected=run(await saved(),command);
      await click('run-'+id);
      const actual=await saved();
      if(command==='home') {
        // Home draws the next seed. Compare results, not the random command.
        for(const k of ['wallet','points','bag','lastSettlement']) assert.deepEqual(actual[k],expected[k]);
      } else assert.deepEqual(actual,expected);
    };
    const step=async name=>{
      const before=await saved(),view=engine.v03View(before);
      const chosen=action(view,name);
      const expected=play(before,name);
      await act(view,chosen.id);
      await dismiss();
      const actual=await saved();
      assert.equal(actual.revision,expected.revision,JSON.stringify([name,(await debug()).dialogKind,(await debug()).hits.map(h=>h.id)]));
      assert.deepEqual(actual,expected);
    };
    const first=fixtureMode?r10:r12;
    await page.goto(url,{waitUntil:'networkidle'});
    await page.evaluate(keys=>keys.forEach(k=>localStorage.setItem(k,'untouched')),protectedKeys);
    await page.goto(address,{waitUntil:'networkidle'});
    await idle();
    // Control just the initial draw. No edits to actions, game state or saves.
    await page.evaluate(seed=>{
      const random=crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues=a=>{
        if(!(a instanceof Uint32Array)||a.length!==1) return random(a);
        delete crypto.getRandomValues;
        return a.fill(seed);
      };
    },seedFor(first));
    await click('run-launch');
    await dismiss();
    assert.equal(ids.get((await saved()).field.caseId),first);
    assert.equal((await debug()).settings.lowDifficultyHints,false);
    for(const name of fixtureMode?firstRoute:primaryRoutes[first]) {
      await step(name);
      if(name===pick||name===photo(firstTarget)) await resume();
    }
    const between=await saved(),checkpoint=await read(key);
    assert.equal(between.phase,'between');
    console.log('Canvas checkpoint',first,between.bag.map(i=>[i.instanceId,i.usesLeft]));
    for(const refill of [false,true]) {
      if(refill) await page.evaluate(([k,raw])=>localStorage.setItem(k,raw),[key,checkpoint]);
      await resume();
      assert.deepEqual(await saved(),between);
      const cmd=refill?'resupply':'advance';
      await click('run-'+cmd);
      await click('run-'+cmd+'-cancel');
      assert.equal(await read(key),checkpoint);
      await click('run-'+cmd);
      await resume();
      assert(!(await debug()).hits.some(h=>h.id==='run-'+cmd+'-ok'));
      await click('run-'+cmd);
      await press(cmd+'-ok',cmd);
      if(refill) {
        await resume();
        const supply=await saved();
        assert.equal(supply.phase,'supply');
        assert.equal(supply.points,Math.floor(between.reports[0].breakdown.total/config.scorePerSupplyPoint)+(fixtureMode?value:0));
        assert.equal(supply.wallet,0);
        assert(!(await debug()).hits.some(h=>h.id==='run-resupply'));
        await press('advance','advance');
      }
      await resume();
      const next=await saved();
      assert.equal(next.index,1);
      assert.deepEqual(next.field.evidence,[]);
      assert(!next.field.selected&&!next.field.verified&&!next.field.flags?.length&&!next.field.consentReceipt);
      assert.equal(engine.reviewField(next).records.length,0);
      assert.equal(engine.v03View(next).box.items.length,next.bag.length);
      if(fixtureMode) {
        assert.equal(count(next),camera.maxUses-Number(!refill));
        assert.equal(!!held(next,permit),!refill);
        await step('go-0-1');
        assert.equal(engine.v03View(await saved()).actions.some(a=>a.id===check),!refill);
        if(!refill) {
          await step(check);
          await resume();
          assert((await saved()).field.flags.includes('held-check'));
        }
        await step(photo(target));
        for(const name of secondRoute) await step(name);
      } else {
        assert.deepEqual(next.bag,between.bag);
        assert(next.bag.some(item=>item.instanceId==='stone'));
        for(const name of primaryRoutes[r10]) await step(name);
      }
      await resume();
      const final=await saved();
      assert.equal(final.phase,'settlement');
      assert.equal(final.wallet,0);
      await press('home','home');
      const home=await saved();
      assert.equal(home.points,final.points+(fixtureMode&&!refill?value:0));
      assert(home.bag.every(i=>i.origin==='bureau'&&i.usesLeft===i.maxUses));
      assert.equal(home.wallet,final.reports.reduce((n,r)=>n+Math.floor(r.breakdown.total/config.scorePerCurrency),0));
      await page.reload({waitUntil:'networkidle'});
      await idle();
      assert.deepEqual(await saved(),home);
      for(const k of protectedKeys) assert.equal(await read(k),'untouched');
      console.log('Canvas',cmd,'returned',home.points,'supply',home.wallet,'currency',home.bag.map(i=>[i.instanceId,i.usesLeft]));
    }
  } finally {
    try {await browser?.close()} finally {server.close()}
  }
}
const dir=await mkdtemp(join(tmpdir(),'field-bag-'));
try {
  await fixture(dir);
  const data=await setup(dir);
  transitionChecks(data);
  if(pw) {
    await browserChecks(dir,data);
    await browserChecks(resolve(root),await setup(resolve(root)),false);
  }
} finally {await rm(dir,{recursive:true,force:true})}
