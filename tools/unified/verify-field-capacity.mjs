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

// SINGLE_CELL_BUILD may point to the previous --field-five output. Chrome
// switches builds on one loopback origin without rewriting the saved slot.
const [root,pw,chrome]=process.argv.slice(2);
assert(root&&Boolean(pw)===Boolean(chrome),'Usage: verify-field-capacity.mjs FIVE_OR_INVENTORY_BUILD [PLAYWRIGHT_MODULE CHROME]');
const runtime=(dir,path)=>import(pathToFileURL(resolve(dir,path)));
const load=async path=>JSON.parse(await readFile(path));
const target='point-site0-2',r10='royal-mandate.r10';
const permit=campaignDefinition.stages.expedition.items.find(i=>i.story);
const ticket=n=>'original-'+n;
const take=n=>'takeMaterial:'+target+':'+ticket(n);
function populate(pack,issued,pickups=0) {
  const {world}=pack;
  const add=item=>{
    const index=world.inventory.length;
    world.inventory.push({...item,x:index%3,y:Math.floor(index/3)%3});
  };
  for(let i=0;i<issued;i++) add({id:'issued-'+i,medium:'sample',label:'试用支给 '+i,origin:'bureau',uses:null,visual:'stone'});
  for(let i=1;i<=pickups;i++) {
    const id=ticket(i),result='held-'+i,label=permit.label+' '+i;
    add({id,label,origin:permit.origin,itemId:permit.itemId,story:true,medium:'warrant',visual:'warrant',uses:null});
    (world.fieldwork.pickups??=[]).push({id,target,at:'site0',item:id,requires:[],result,cost:1});
    world.facts.push({id:result,kind:'fact',source:target,label,text:permit.detail});
    pack.story.investigation.investigationCards[result]={keywords:[label]};
  }
}
// Only re-pin a disposable build. Runtime and source files remain identical.
async function fixture(dir,pages,protectedItems,shape,source=root) {
  await cp(resolve(source),dir,{recursive:true});
  const catalogPath=join(dir,'dist/cases/catalog.json'),catalog=await load(catalogPath);
  const path=join(dir,'unified/interactions/manifest.json'),manifest=await load(path),old=digest(manifest);
  const row=manifest.rows.find(r=>r.rowId===r10),binding=row.binding;
  const file=join(dir,'unified',binding.path),pack=await load(file);
  if(shape==='deadline') populate(pack,0,1);
  else if(shape==='bars') {
    const {directory}=await loadBuild(resolve(root));
    const r=directory.rows.get('reform.r08');
    catalog.push({id:r.binding.caseId,label:r.displayTitle,binding:r.binding,roundOnly:true,localPreview:true,
      round:{...catalog.find(e=>e.round.scriptId===r10).round,scriptId:r.rowId}});
    populate(pack,0,3);
    for(const item of pack.world.inventory) item.width=2;
  } else if(shape==='rotate') {
    populate(pack,0,2);
    pack.world.inventory[0].width=2;
    Object.assign(pack.world.inventory[1],{height:3,rotatable:true});
  } else if(pages) {
    populate(pack,0,10);
    if(protectedItems) pack.world.fieldwork.pickups[9].requires=Array.from({length:9},(_,i)=>'held-'+(i+1));
    for(let n=4;n<=9;n++) {
      const pickup=pack.world.fieldwork.pickups[n-1];
      pickup.at='site1';
      pickup.target=n<=6?'point-site1-2':'point-site1-3';
      pack.world.facts.find(f=>f.id===pickup.result).source=pickup.target;
    }
  } else {
    populate(pack,6,3);
    if(shape==='pair') pack.world.inventory.at(-1).width=2;
  }
  binding.packVersion=pack.version+='-capacity-test';
  binding.packSha256=digest(pack);
  const sourceMap=await load(join(dir,'unified',row.sourceMap));
  binding.bundleSha256=digest({packSha256:binding.packSha256,sourceMap});
  catalog.find(r=>r.id===binding.caseId).binding=binding;
  manifest.catalogSha256=digest(catalog);
  await writeFile(file,json(pack));
  await writeFile(catalogPath,json(catalog));
  await writeFile(path,json(manifest));
  const pins=join(dir,'tools/unified/pins.mjs');
  await writeFile(pins,(await readFile(pins,'utf8')).replace(old,digest(manifest)));
}
async function setup(dir) {
  const {directory,read,buildV03Command}=await loadBuild(resolve(dir));
  const {openInteractionDirectory}=await runtime(dir,'tools/unified/directory.mjs');
  const {fieldRoundConfig}=await runtime(dir,'dist/run-field-case.mjs');
  const {createRoomEngine}=await runtime(dir,'dist/run-engine.mjs');
  const {compileItinerary}=await runtime(dir,'dist/run-itinerary.mjs');
  const {validPlacements}=await runtime(dir,'dist/v03-packing.mjs');
  const local=await openInteractionDirectory(read);
  const rows=await load(join(dir,'dist/cases/catalog.json'));
  assert.equal(digest(rows),local.catalogSha256);
  const config=await fieldRoundConfig(rows,await load(join(dir,'dist/run-config.json')));
  const packs=new Map(),bindings=new Map(),maps=new Map();
  for(const {id,round,roundOnly,binding} of rows) {
    const src=roundOnly?directory:local,row=src.rows.get(round.scriptId);
    assert.deepEqual(row.binding,binding);
    packs.set(id,JSON.parse(await read(binding.path)));
    bindings.set(id,binding);
    maps.set(id,pointers(await src.sourceMap(row)));
  }
  const ref=rows.find(r=>r.round.scriptId===r10).id;
  const make=(data=packs)=>createRoomEngine(config,data,bindings);
  const plan=compileItinerary(config.itinerary,new Set(packs.keys()),config.cases);
  const seed=Array.from({length:256},(_,i)=>i).find(i=>plan.generate(i).stages[0].caseRef===ref);
  function launch(e,n=seed) {
    try {
      crypto.getRandomValues=a=>a.fill(n);
      return e.v03Dispatch(e.createV03Run(),{type:'run',actionId:'launch',args:{},revision:0});
    } finally {delete crypto.getRandomValues}
  }
  const cold=(e,s)=>{
    assert(validPlacements(s.bag,s.bag));
    assert.deepEqual(e.loadV03Save(JSON.stringify(s)),s);
  };
  const act=(e,s,name,option)=>{
    const v=e.v03View(s),a=v.actions.find(a=>a.id===name)??choose(v,maps.get(s.field.caseId),name);
    return buildV03Command(v,a,option&&{discardInstanceIds:option.instanceIds,placements:option.placements});
  };
  return {make,launch,seed,ref,packs,config,bindings,act,cold,plan};
}
function declarations(ctx) {
  const {packs,ref,make,launch,cold}=ctx;
  const many=structuredClone(packs);
  populate(many.get(ref),6,4);
  const local=make(many);
  const start=launch(local).state;
  assert.equal(start.bag.length,7);
  cold(local,start);
  const data=structuredClone(packs);
  populate(data.get(ref),6);
  const nine=make(data),one=launch(nine,1).state;
  assert.equal(one.bag.length,1);
  assert.notEqual(one.field.caseId,ref);
  const added={...data.get(ref).world.inventory[0],id:'another',x:0,y:2};
  data.get(ref).world.inventory.push(added);
  const ten=make(data);
  assert.deepEqual(launch(ten,1).state,one);
  cold(ten,one);
  for(const change of [{width:4},{height:0},{height:1.5},{rotation:90},{rotatable:1},{origin:'other'},{origin:'world',itemId:'absent'}]) {
    const bad=structuredClone(data);
    Object.assign(bad.get(ref).world.inventory.at(-1),change);
    assert.throws(()=>make(bad));
  }
  data.get(ref).world.inventory.push({...added,id:'eighth',x:1});
  assert.equal(launch(make(data)).state.bag.length,9);
  data.get(ref).world.inventory.push({...added,id:'ninth',x:2});
  const full=launch(make(data));
  assert.equal(full.state.phase,'room');
  assert.equal(full.state.round,0);
  assert(!full.state.plan);
  console.log('Nine vs ten declarations, identical one-item snapshot; invalid declarations and arrival overflow rejected');
}
// Compare the last successful pickup with the same action at the limit.
// Reach both states using ordinary movement, never by editing elapsed time.
function deadline(ctx,full) {
  const {make,launch,act,cold}=ctx,e=make(),item=full?take(3):take(1);
  let s=launch(e).state;
  const approach=[];
  function step(id) {
    const c=act(e,s,id),result=e.v03Dispatch(s,c);
    assert(result.ok,id);
    approach.push(c.actionId);
    s=result.state;
  }
  if(full) {step(take(1));step(take(2));}
  for(let i=0;i<(full?14:15);i++) {step('move:go-0-1');step('move:go-1-0');}
  const at30=s;
  assert.equal(s.field.elapsed,30);
  assert.equal(s.bag.length,full?9:1);
  const preview=e.v03View(s).actions.find(a=>a.id===item).pickupPreview;
  assert.equal(preview.fits,!full);
  const command=act(e,s,item,preview.discardOptions[0]);
  const success=e.v03Dispatch(s,command);
  assert(success.ok);
  assert.equal(success.state.field.elapsed,31);
  assert.equal(success.state.phase,'field');
  assert.equal(success.state.bag.length,full?9:2);
  assert(success.state.bag.some(i=>i.instanceId===ticket(full?3:1)));
  if(full) assert(!success.state.bag.some(i=>i.instanceId===ticket(1)));
  cold(e,success.state);
  step('do-id-b');
  const at31=s;
  assert.equal(s.field.elapsed,31);
  cold(e,s);
  const result=e.v03Dispatch(s,{...command,revision:s.revision});
  if(full) {
    // A formerly valid choice cannot be applied once an atomic swap is too late.
    assert.deepEqual(e.v03View(s).actions.find(a=>a.id===item).pickupPreview.discardOptions,[]);
    assert(!result.ok);
    assert.equal(result.state,s);
  } else {
    assert(result.ok,JSON.stringify(result.reason));
    const end=result.state;
    assert.equal(end.phase,'settlement');
    assert.equal(end.field.phase,'failed');
    assert.equal(end.field.elapsed,32);
    assert.equal(end.field.history.at(-1).event.type,'exhausted');
    assert.equal(end.revision,s.revision+1);
    for(const k of ['bag','wallet','points','reports','index','plan']) assert.deepEqual(end[k],s[k]);
    for(const k of ['inventory','evidence']) assert.deepEqual(end.field[k],s.field[k]);
    cold(e,end);
    const home=e.v03Dispatch(end,{type:'run',actionId:'home',args:{},revision:end.revision});
    assert(home.ok);
    assert.equal(home.state.lastSettlement.finished,false);
    assert.equal(home.state.lastSettlement.earned,0);
    assert.equal(home.state.wallet,s.wallet);
    assert.equal(home.state.points,0);
    cold(e,home.state);
  }
  return {e,approach,item,at30,at31,success:success.state,end:result.state};
}

function material(ctx) {
  const {make,launch,cold,act}=ctx;
  const engine=make();
  const send=(s,c)=>{
    const result=engine.v03Dispatch(s,c);
    assert(result.ok,JSON.stringify([c,result.reason]));
    cold(engine,result.state);
    assert(!engine.v03Dispatch(result.state,c).ok);
    return result.state;
  };
  let s=launch(engine).state;
  assert.equal(s.bag.length,7);
  for(const i of [1,2]) s=send(s,act(engine,s,take(i)));
  assert.equal(s.bag.length,9);
  const preview=engine.v03View(s).actions.find(a=>a.id===take(3)).pickupPreview;
  assert(!preview.fits);
  assert.deepEqual(preview.discardOptions.map(o=>o.instanceIds),[[ticket(1)],[ticket(2)]]);
  const choice=preview.discardOptions[1];
  const dependent=structuredClone(ctx.packs);
  const pending=dependent.get(ctx.ref).world.fieldwork.pickups[2];
  pending.requires=['held-2'];
  const partial=make(dependent);
  const options=e=>e.v03View(s).actions.find(a=>a.id===take(3)).pickupPreview.discardOptions;
  assert.deepEqual(options(partial).map(o=>o.instanceIds),[[ticket(1)]]);
  pending.requires.push('held-1');
  const protectedEngine=make(dependent);
  assert.deepEqual(options(protectedEngine),[]);
  assert(!protectedEngine.v03Dispatch(s,act(engine,s,take(3),choice)).ok);
  cold(protectedEngine,s);
  const reject=c=>{
    const result=engine.v03Dispatch(s,c);
    assert(!result.ok);
    assert.equal(result.state,s);
  };
  reject(act(engine,s,take(3)));
  reject(act(engine,s,take(3),{...choice,instanceIds:[ctx.config.swapTool.id]}));
  reject(act(engine,s,take(3),{...choice,placements:[]}));
  const confirmed=act(engine,s,take(3),choice);
  const next=send(s,confirmed);
  assert.equal(next.revision,s.revision+1);
  assert.equal(next.field.elapsed,s.field.elapsed+1);
  assert.equal(next.bag.length,9);
  assert.deepEqual(next.field.evidence,['held-1','held-3']);
  assert(!next.bag.some(i=>i.instanceId===ticket(2)));
  for(const p of choice.placements) {
    const i=next.bag.find(i=>i.instanceId===p.instanceId);
    assert.equal(i.x,p.x);
    assert.equal(i.y,p.y);
  }
  assert(!engine.v03Dispatch(next,{...confirmed,revision:next.revision}).ok);
  assert(!engine.v03Dispatch(next,act(engine,next,take(2))).ok);
  const altered=structuredClone(next);
  altered.bag[0].x=altered.bag[1].x;
  altered.bag[0].y=altered.bag[1].y;
  assert(!engine.loadV03Save(altered));
  let done=next;
  for(const name of primaryRoutes[r10]) done=send(done,act(engine,done,name));
  const supply=send(done,{type:'run',actionId:'resupply',revision:done.revision,args:{}});
  assert.equal(supply.returnReceipt.supplyPoints,2*ctx.config.exchangePoints[permit.itemId]);
  assert.equal(supply.bag.length,7);
  console.log('Only legal discard, single charge, evidence removed, exact layout, no duplicate, two retained originals exchanged');
  return {engine,s,next,confirmed};
}
async function priorChecks(base,dir) {
  const old=await setup(resolve(dir)),before=old.make(),after=base.make();
  assert.deepEqual(old.config,base.config);
  const data=structuredClone(old.packs);
  populate(data.get(old.ref),6);
  assert.equal(old.launch(old.make(data),1).state.bag.length,1);
  data.get(old.ref).world.inventory.push({...data.get(old.ref).world.inventory[0],id:'another',x:0,y:2});
  assert.throws(()=>old.make(data),/无法共同装箱/);
  let n=0;
  const verify=s=>{
    const restored=after.loadV03Save(JSON.stringify(s));
    assert(restored,'parent snapshot '+s.phase+' #'+s.revision);
    base.cold(after,restored);
    assert.deepEqual(restored.history,s.history);
    assert.deepEqual(restored.field,s.field);
    const items=state=>state.bag.map(({x,y,...rest})=>rest).sort((a,b)=>a.instanceId.localeCompare(b.instanceId));
    assert.deepEqual(items(restored),items(s));
    if(s.bag.length) {
      const bad=structuredClone(s);
      bad.bag[0].x=3;
      assert(!after.loadV03Save(bad));
    }
    n++;
    return restored;
  };
  let s=old.launch(before,1).state;
  verify(s);
  function send(command) {
    const actual=before.v03Dispatch(s,command);
    assert(actual.ok);
    s=actual.state;
    verify(s);
  }
  const room=actionId=>send({type:'run',actionId,args:{},revision:s.revision});
  for(let i=0;i<5;i++) {
    for(const name of primaryRoutes[old.config.cases[s.field.caseId].scriptId]) send(old.act(before,s,name));
    if(i===4) break;
    if(i===2) room('resupply');
    room('advance');
  }
  room('home');
  room('launch');
  const resumed=after.loadV03Save(s);
  const name=primaryRoutes[base.config.cases[s.field.caseId].scriptId][0];
  const result=after.v03Dispatch(resumed,base.act(after,resumed,name));
  assert(result.ok);
  base.cold(after,result.state);
  console.log('Parent failure reproduced; verified',n,'parent snapshots and continued next round');
}

function session(page,key,url) {
  const {click,idle,debug,dismiss,act,select}=canvasDriver(page);
  const raw=()=>page.evaluate(k=>localStorage.getItem(k),key);
  const saved=async()=>JSON.parse(JSON.parse(await raw()).active.rawSave);
  async function resume() {
    const before=await raw();
    await page.reload({waitUntil:'networkidle'});
    await idle();
    await click('preview-continue');
    await dismiss();
    assert.equal(await raw(),before);
  }
  async function start(seed) {
    await page.goto(new URL('/?trial=field-round',url).href,{waitUntil:'networkidle'});
    await idle();
    await page.evaluate(seed=>{
      const random=crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues=a=>{
        if(!(a instanceof Uint32Array)||a.length!==1) return random(a);
        delete crypto.getRandomValues;
        return a.fill(seed);
      };
    },seed);
    await click('run-launch');
    await dismiss();
  }
  return {click,idle,debug,dismiss,act,select,raw,saved,resume,start};
}

async function canvas(dir,ctx,{engine,s,next}) {
  const {chromium}=await import(pathToFileURL(resolve(pw)));
  const {server,url}=await serveUnified(dir,0);
  const key='summoning-prohibited:field-swap-5:1';
  let browser;
  try {
    browser=await chromium.launch({executablePath:chrome,headless:true,timeout:0,
      args:['--enable-unsafe-swiftshader','--disable-background-networking']});
    const page=await browser.newPage({viewport:{width:1440,height:810}});
    const {click,debug,dismiss,act,select,raw,saved,resume,start}=session(page,key,url);
    const light=await browser.newPage({viewport:{width:1440,height:810}});
    await session(light,key,url).start(1);
    const disk=JSON.parse(await light.evaluate(k=>localStorage.getItem(k),key));
    const one=JSON.parse(disk.active.rawSave);
    assert.deepEqual(one,ctx.launch(engine,1).state);
    assert.equal(one.bag.length,1);
    await light.close();
    console.log('Chrome launched with a single held instance despite twelve declarations');
    await start(ctx.seed);
    for(const i of [1,2]) {
      await act(engine.v03View(await saved()),take(i));
      await dismiss();
      assert.equal((await saved()).bag.length,7+i);
    }
    assert.deepEqual(await saved(),s);
    const before=await raw();
    async function offer() {
      await select(engine.v03View(s),take(3));
      const pv=(await debug()).pickupPreviewState;
      assert(!pv.fits&&pv.discardOptionCount===2);
      await click('pickup-discard:1');
      assert.equal((await debug()).pickupPreviewState.selectedDiscardIndex,1);
      assert.equal(await raw(),before);
    }
    await offer();
    await click('confirm-cancel');
    assert.equal(await raw(),before);
    await resume();
    await offer();
    await resume();
    assert.deepEqual(await saved(),s);
    await offer();
    await click('confirm-ok');
    await dismiss();
    assert.deepEqual(await saved(),next);
    await resume();
    assert.deepEqual(await saved(),next);
    console.log('Chrome 7→8→9; cancel, refresh, choose second discard, 9 cells and exact cold resume passed');
  } finally {
    try {await browser?.close()} finally {server.close()}
  }
}

// The two-stage inventory build has no issued swap tool. All nine cells
// can therefore be occupied by legally discardable field originals.
async function discardPages(dir,ctx,protectedItems) {
  const {chromium}=await import(pathToFileURL(resolve(pw)));
  const {server,url}=await serveUnified(dir,0);
  const key='summoning-prohibited:field-inventory:1';
  const engine=ctx.make();
  const route=[take(1),take(2),take(3),'move:go-0-1',
    ...[4,5,6,7,8,9].map(i=>take(i).replace(target,i<=6?'point-site1-2':'point-site1-3')),'move:go-1-0'];
  async function exercise(browser,viewport) {
    const page=await browser.newPage({viewport});
    const {click,idle,debug,dismiss,act,select,raw,saved,resume,start}=session(page,key,url);
    await start(ctx.seed);
    for(const id of route) {
      await act(engine.v03View(await saved()),id);
      await dismiss();
    }
    const full=await saved(),before=await raw(),v=engine.v03View(full);
    assert.equal(full.bag.length,9);
    const options=v.actions.find(a=>a.id===take(10)).pickupPreview.discardOptions;
    assert.deepEqual(options.map(o=>o.instanceIds),protectedItems?[]:Array.from({length:9},(_,i)=>[ticket(i+1)]));
    await select(v,take(10));
    const state=async()=>{const d=await debug();return d.pickupPreviewState.selectedDiscardIndex};
    const available=async id=>(await debug()).hits.some(h=>h.id===id&&!h.disabled);
    const blocked=async()=>{
      assert.equal(await state(),null);
      assert(!await available('confirm-ok'));
      assert.equal(await raw(),before);
    };
    async function clickAt(x,y) {
      const h=(await debug()).hits.find(h=>h.id==='confirm-cancel');
      const b=h.cssRect;
      await page.mouse.click(b.x+(x-h.x)*b.w/h.w,b.y+(y-h.y)*b.h/h.h);
      await idle();
    }
    async function checkPage(indexes) {
      const hits=(await debug()).hits.filter(h=>h.id.startsWith('pickup-discard:'));
      assert.deepEqual(hits.map(h=>h.id),indexes.map(i=>'pickup-discard:'+i));
      for(const h of hits) {
        const b=h.cssRect;
        assert(b.x>=0&&b.y>=0&&b.x+b.w<=viewport.width+1&&b.y+b.h<=viewport.height+1);
        assert(h.y+h.h<=513);
      }
    }
    await blocked();
    await clickAt(430,637); // disabled confirm
    await blocked();
    if(protectedItems) {
      await checkPage([]);
      await click('confirm-cancel');
      assert.equal(await raw(),before);
      await resume();
      console.log('Chrome',viewport.width,viewport.height,'all originals required; no discard, cancel and resume passed');
      await page.close();
      return;
    }
    await checkPage([0,1,2,3,4,5]);
    await clickAt(740,532); // old fifth row under detail panel
    await blocked();
    for(const i of [0,1,2,3,4,5]) {
      await click('pickup-discard:'+i);
      assert.equal(await state(),i);
      assert.equal(await raw(),before);
    }
    await click('pickup-next');
    await checkPage([6,7,8]);
    await blocked();
    await clickAt(740,532); // old fifth row under detail panel
    await blocked();
    for(const i of [6,7,8]) {
      await click('pickup-discard:'+i);
      assert.equal(await state(),i);
      assert.equal(await raw(),before);
    }
    await click('pickup-prev');
    await blocked();
    await click('confirm-cancel');
    assert.equal(await raw(),before);
    await resume();
    await select(v,take(10));
    await click('pickup-next');
    await blocked();
    await click('pickup-discard:8');
    assert.equal(await state(),8);
    assert.equal(await raw(),before);
    await click('confirm-ok');
    await dismiss();
    const after=await saved();
    const expected=engine.v03Dispatch(full,ctx.act(engine,full,take(10),options[8]));
    assert(expected.ok);
    assert.deepEqual(after,expected.state);
    assert.equal(after.field.elapsed,full.field.elapsed+1);
    assert.deepEqual(after.bag.map(i=>i.instanceId),[...full.bag.slice(0,8).map(i=>i.instanceId),ticket(10)]);
    await resume();
    assert.deepEqual(await saved(),after);
    console.log('Chrome',viewport.width,viewport.height,'visible options 1–6 / 7–9; detail inert, cancel, explicit 9 → 10, cold resume passed');
    await page.close();
  }
  let browser;
  try {
    browser=await chromium.launch({executablePath:chrome,headless:true,timeout:0,
      args:['--enable-unsafe-swiftshader','--disable-background-networking']});
    for(const [width,height] of [[1440,810],[960,540]]) await exercise(browser,{width,height});
  } finally {
    try {await browser?.close()} finally {server.close()}
  }
}
// Disposable five-stage registrations only. The real source-bound reform
// pack is used unchanged. Other shapes are data-only inventory controls.
async function shapeTrials(dir) {
  const {chromium}=await import(pathToFileURL(resolve(pw)));
  const browser=await chromium.launch({executablePath:chrome,headless:true,timeout:0,
    args:['--enable-unsafe-swiftshader','--disable-background-networking']});
  const key='summoning-prohibited:field-swap-5:1';
  const area=s=>s.bag.reduce((n,i)=>n+i.width*i.height,0);
  const bar=s=>s.bag.find(i=>i.instanceId==='clamp');
  async function exercise(kind) {
    const folder=join(dir,kind);
    await fixture(folder,false,false,kind);
    const ctx=await setup(folder),e=ctx.make();
    const bars=kind==='bars';
    const seed=bars?Array.from({length:4096},(_,i)=>i).find(i=>{
      const [first,next]=ctx.plan.generate(i).stages;
      return ctx.config.cases[first.caseRef].scriptId==='reform.r08'&&next.caseRef===ctx.ref;
    }):ctx.seed;
    assert.notEqual(seed,undefined);
    const {url,server}=await serveUnified(folder,0);
    const page=await browser.newPage({viewport:{width:1440,height:810}});
    const {click,debug,dismiss,act,select,raw,saved,resume,start}=session(page,key,url);
    try {
      await start(seed);
      let s=ctx.launch(e,seed).state;
      async function check(command) {
        await dismiss();
        const out=e.v03Dispatch(s,command);
        assert(out.ok,JSON.stringify([command,out.reason]));
        s=out.state;
        ctx.cold(e,s);
        assert.deepEqual(await saved(),s);
      }
      async function step(name) {
        const c=ctx.act(e,s,name);
        await act(e.v03View(s),c.actionId);
        await check(c);
      }
      if(bars) {
        assert.deepEqual(await saved(),s);
        const item=bar(s);
        assert.deepEqual([item.origin,item.width,item.height,item.rotatable],['bureau',2,1,false]);
        assert.equal(area(s),3);
        const tile=(await debug()).boxSlots.find(i=>i.instanceId===item.instanceId);
        assert.equal(tile.width,2);
        assert.equal(tile.height,1);
        await resume();
        for(const name of primaryRoutes['reform.r08']) await step(name);
        await click('run-resupply');
        await click('run-resupply-ok');
        await check({type:'run',actionId:'resupply',args:{},revision:s.revision});
        assert.deepEqual(bar(s),item);
        assert(!s.returnReceipt.exchange.length);
        await resume();
        await click('run-advance');
        await check({type:'run',actionId:'advance',args:{},revision:s.revision});
        assert.equal(s.field.caseId,ctx.ref);
        assert.deepEqual(bar(s),item);
      }
      await step(take(1));
      if(kind==='rotate') {
        const v=e.v03View(s),pv=v.actions.find(a=>a.id===take(2)).pickupPreview;
        assert(pv.fits);
        const cell=pv.placements.find(p=>p.instanceId===ticket(2));
        assert.equal(cell.rotation,90);
        const original=await raw(),before=s;
        await select(v,take(2));
        await click('pickup-rotate');
        assert.equal(await raw(),original);
        await click('confirm-ok');
        await dismiss();
        const next=await saved();
        ctx.cold(e,next);
        const item=next.bag.find(i=>i.instanceId===ticket(2));
        assert.deepEqual([item.width,item.height,item.rotation],[1,3,0]);
        assert(next.bag.some(i=>before.bag.some(b=>b.instanceId===i.instanceId&&(b.x!==i.x||b.y!==i.y))));
        const command=structuredClone(next.history.at(-1));
        command.args.placements[0].y=3;
        assert(!e.v03Dispatch(before,command).ok);
        await resume();
        console.log('Chrome alternate rotation, full reflow and exact cold resume passed');
        return;
      }
      await step(take(2));
      const v=e.v03View(s),preview=v.actions.find(a=>a.id===take(3)).pickupPreview;
      // Three unrotatable 2x1 bars leave two free cells in different rows.
      // In the full-box control both loose originals must leave together.
      assert.equal(area(s),bars?7:9);
      assert.equal(preview.fits,false);
      assert.deepEqual(preview.discardOptions.map(o=>o.instanceIds),
        bars?[[ticket(1)],[ticket(2)]]:[[ticket(1),ticket(2)]]);
      const option=preview.discardOptions[0],command=ctx.act(e,s,take(3),option);
      const bad=structuredClone(command);
      bad.args.placements[0].x=3;
      assert(!e.v03Dispatch(s,bad).ok);
      const incomplete=structuredClone(command);
      incomplete.args.discardInstanceIds.pop();
      assert(!e.v03Dispatch(s,incomplete).ok);
      if(!bars) {
        // Dropping either required input must block the whole discard set.
        const protectedData=structuredClone(ctx.packs);
        protectedData.get(ctx.ref).world.fieldwork.pickups[2].requires=['held-2'];
        const guarded=ctx.make(protectedData);
        assert.deepEqual(guarded.v03View(s).actions.find(a=>a.id===take(3)).pickupPreview.discardOptions,[]);
        const refused=guarded.v03Dispatch(s,command);
        assert(!refused.ok);
        assert.equal(refused.state,s);
      }
      const before=await raw(),elapsed=s.field.elapsed;
      await select(v,take(3));
      await click('pickup-discard:0');
      await click('confirm-cancel');
      assert.equal(await raw(),before);
      await resume();
      await select(v,take(3));
      assert.equal((await debug()).pickupPreviewState.selectedDiscardIndex,null);
      await click('pickup-discard:0');
      await click('confirm-ok');
      await check(command);
      assert.equal(s.field.elapsed,elapsed+1);
      assert.deepEqual(s.field.evidence,bars?['held-2','held-3']:['held-3']);
      assert.equal(area(s),bars?7:9);
      assert(!e.v03Dispatch(s,command).ok);
      for(const p of option.placements) {
        const item=s.bag.find(i=>i.instanceId===p.instanceId);
        assert.deepEqual([item.x,item.y,item.rotation],[p.x,p.y,p.rotation]);
      }
      await resume();
      console.log('Chrome',kind,'seed',seed,'cancel, exact placements, single charge and cold resume passed');
    } finally {await page.close();server.close()}
  }
  async function deadlineCanvas(folder,ctx,full,parent) {
    const t=deadline(ctx,full);
    const startDir=parent??folder;
    if(parent) {
      const prior=await setup(parent);
      assert.equal(prior.config.version,ctx.config.version);
      const old=deadline(prior,false);
      for(const k of ['at31','end']) {
        ctx.cold(t.e,old[k]);
        assert.deepEqual(t[k],old[k]);
      }
    }
    const first=await serveUnified(startDir,0);
    let server=first.server;
    const page=await browser.newPage({viewport:{width:1440,height:810}});
    const {start,saved,raw,resume,act,select,dismiss,debug,click}=session(page,key,first.url);
    const view=async()=>t.e.v03View(await saved());
    async function play(id) {
      await act(await view(),id);
      await dismiss();
    }
    async function restore(bytes) {
      // Restore an untouched Chrome checkpoint in this temporary profile.
      await page.evaluate(([key,bytes])=>localStorage.setItem(key,bytes),[key,bytes]);
      await resume();
    }
    try {
      await start(ctx.seed);
      for(const id of t.approach.slice(0,-1)) await play(id);
      assert.deepEqual(await saved(),t.at30);
      const before=await raw();
      await play(t.approach.at(-1));
      assert.deepEqual(await saved(),t.at31);
      const late=await raw();
      if(full) {
        await select(await view(),t.item);
        assert.equal((await debug()).pickupPreviewState.discardOptionCount,0);
        assert(!(await debug()).hits.some(h=>h.id==='confirm-ok'&&!h.disabled));
        await click('confirm-cancel');
        assert.equal(await raw(),late);
      } else {
        if(parent) {
          await play(t.item);
          assert.deepEqual(await saved(),t.end);
          const port=server.address().port;
          await new Promise(resolve=>server.close(resolve));
          server=(await serveUnified(folder,port)).server;
          await resume();
          assert.deepEqual(await saved(),t.end);
          await restore(late);
          assert.deepEqual(await saved(),t.at31);
        }
        await play(t.item);
        assert.deepEqual(await saved(),t.end);
        await resume();
      }
      await restore(before);
      if(full) {
        await select(await view(),t.item);
        await click('pickup-discard:0');
        await click('confirm-ok');
        await dismiss();
      } else await play(t.item);
      assert.deepEqual(await saved(),t.success);
      await resume();
      console.log('Chrome seed',ctx.seed,full?'full: 30 swap; 31 no discard':'light: 30 pickup; 31 exhaustion without grant',
        parent?'parent 31/32 cold resumes passed':'');
    } finally {await page.close();server.close()}
  }
  async function parentSlot(parent) {
    const before=await setup(parent),after=await setup(root),e=after.make();
    assert.equal(before.config.version,after.config.version);
    const id='royal-mandate.r12';
    const seed=Array.from({length:256},(_,i)=>i).find(i=>
      before.config.cases[before.plan.generate(i).stages[0].caseRef].scriptId===id);
    assert.notEqual(seed,undefined);
    const page=await browser.newPage({viewport:{width:1440,height:810}});
    const first=await serveUnified(parent,0);
    let server=first.server;
    try {
      const {start,saved,raw,resume,dismiss,act}=session(page,key,first.url);
      await start(seed);
      const original=await saved();
      assert(original.bag.length===2&&original.bag.every(i=>i.width===1&&i.height===1));
      before.cold(before.make(),original);
      after.cold(e,original);
      const bytes=await raw(),port=server.address().port;
      await new Promise(resolve=>server.close(resolve));
      server=(await serveUnified(root,port)).server;
      await resume();
      assert.equal(await raw(),bytes);
      const c=after.act(e,original,primaryRoutes[id][0]);
      await act(e.v03View(original),c.actionId);
      await dismiss();
      const next=e.v03Dispatch(original,c);
      assert(next.ok);
      assert.deepEqual(await saved(),next.state);
      await resume();
      console.log('Chrome resumed parent single-cell slot in place and continued',id,seed);
    } finally {await page.close();server.close()}
  }
  try {
    const light=join(dir,'deadline');
    let parent;
    if(process.env.SINGLE_CELL_BUILD) {
      parent=join(dir,'parent-deadline');
      await fixture(parent,false,false,'deadline',process.env.SINGLE_CELL_BUILD);
      await parentSlot(process.env.SINGLE_CELL_BUILD);
    }
    await deadlineCanvas(light,await setup(light),false,parent);
    await deadlineCanvas(dir,await setup(dir),true);
    await exercise('rotate');
    await exercise('bars');
    await exercise('pair');
  } finally {await browser.close()}
}
const base=await setup(root);
const pages=!base.config.swapTool;
if(pages) assert(pw,'Two-stage discard page test requires Chrome');
else declarations(base);
if(!pages&&process.env.PREVIOUS_FIELD_BUILD) await priorChecks(base,process.env.PREVIOUS_FIELD_BUILD);
const dir=await mkdtemp(join(tmpdir(),'field-capacity-'));
try {
  if(pages) {
    for(const protectedItems of [false,true]) {
      const build=join(dir,protectedItems?'protected':'discardable');
      await fixture(build,pages,protectedItems);
      await discardPages(build,await setup(build),protectedItems);
    }
  } else {
    await fixture(dir,pages);
    const ctx=await setup(dir);
    const result=material(ctx);
    const light=join(dir,'deadline');
    await fixture(light,false,false,'deadline');
    deadline(await setup(light),false);
    deadline(ctx,true);
    if(pw) {
      await canvas(dir,ctx,result);
      await shapeTrials(dir);
    }
  }
} finally {await rm(dir,{recursive:true,force:true})}
