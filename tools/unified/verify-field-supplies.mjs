import assert from 'node:assert/strict';
import {readFile,writeFile,mkdtemp,cp,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {loadBuild,pointers,choose,execute,snapshot} from './verify.mjs';
import {primaryRoutes} from './routes.mjs';
import {canvasDriver} from './canvas-driver.mjs';
import {serveUnified} from './serve.mjs';
import {json,digest} from '../story-migration/producer.mjs';

const [root,pw,chrome]=process.argv.slice(2);
assert(root&&Boolean(pw)===Boolean(chrome),'Usage: verify-field-supplies.mjs FIVE_BUILD [PLAYWRIGHT_MODULE CHROME]');
const runtime=(dir,path)=>import(pathToFileURL(resolve(dir,path)));
const load=async path=>JSON.parse(await readFile(path));
const war='war.r07',desire='desire.r05',id='camera-1';
const build=await loadBuild(resolve(root));
const {fieldInventory,prepareFieldCase}=await runtime(root,'dist/run-field-case.mjs');
const rows=[war,desire].map(k=>build.directory.rows.get(k));
const bindings=new Map(rows.map(r=>[r.binding.caseId,r.binding]));
const packs=new Map(await Promise.all(rows.map(async({binding:b})=>[b.caseId,JSON.parse(await build.read(b.path))])));
const [a,b]=bindings.keys();
const camera=pack=>pack.world.inventory.find(i=>i.id===id);
const pick=bag=>bag.filter(i=>i.itemId==='I06');
const original=['read-receipt','take-original','shoot-receipt'];
function checkOriginal(s) {
  assert.equal(s.inventory[id],4);
  assert.equal(s.inventory['receipt-1'],null);
  assert(s.evidence.includes('receipt-original')&&s.evidence.includes('photo-receipt'));
}
checkOriginal(snapshot((await execute(build,rows[0],original)).session));

async function declarations() {
  const prior=process.env.PARENT_BUILD;
  const legacy=prior&&(await runtime(prior,'dist/run-field-case.mjs')).fieldInventory;
  if(prior) {
    const parent=await loadBuild(resolve(prior));
    const before=await runtime(prior,'tools/unified/slots.mjs'),after=await runtime(root,'tools/unified/slots.mjs');
    for(const [k,row] of parent.directory.rows) {
      const next=build.directory.rows.get(k);
      assert.equal(before.slotKey(row),after.slotKey(next));
      assert.deepEqual(await parent.read(row.binding.path),await build.read(next.binding.path));
    }
    for(const [k,route] of [[war,original],[desire,['equip-camera','market-broker','read-ledger','shoot-ledger']]]) {
      const {session}=await execute(parent,parent.directory.rows.get(k),route);
      await build.cold(session);
    }
  }
  assert.deepEqual(bindings.get(a).supplies,bindings.get(b).supplies);
  assert.deepEqual([a,b].map(k=>camera(packs.get(k)).medium),['camera','photograph']);
  const registered=(p,r=bindings)=>fieldInventory(p,{},null,r);
  for(const order of [packs,new Map([...packs].reverse())]) {
    assert.throws(()=>registered(order),/缺少物品来源或兑换登记/);
    const only=new Map([...order].map(([key,p])=>[key,{world:{inventory:[camera(p)]}}]));
    assert.throws(()=>fieldInventory(only,{}),/跨关物品实例冲突/);
    if(legacy) assert.throws(()=>legacy(only,{}),/跨关物品实例冲突/);
    const inv=registered(only);
    const empty=inv.bag({inventory:{[id]:0}});
    assert.deepEqual(pick(empty).map(i=>i.usesLeft),[0]);
    for(const [key,pack] of order) {
      const scene=prepareFieldCase(pack,bindings.get(key),inv);
      const s=scene.enter(7,empty,null,[]);
      assert.equal(s.inventory[id],0);
      assert(!scene.v03View(s,empty).actions.some(x=>x.enabled&&(x.id==='equip:kit'||x.id.startsWith('photograph:'))));
    }
    for(const change of [
      r=>r.source.key+='-other', r=>r.source.sha256='0'.repeat(64),
      r=>r.definition.itemId='other', r=>r.definition.origin='world',
      r=>r.definition.width=2, r=>r.definition.maxUses=6,
      (r,i)=>delete i.useUnit, (r,i)=>i.itemId='other', (r,i)=>i.uses=6, (r,i)=>i.origin='world',
      (r,i,refs)=>refs.push(r), (r,i,refs)=>refs.pop(),
    ]) {
      const p=structuredClone(only),refs=structuredClone(bindings),list=refs.get(b).supplies;
      change(list[0],camera(p.get(b)),list);
      assert.throws(()=>registered(p,refs),/支给|来源|实例冲突/);
    }
    const unbound=structuredClone(bindings);
    delete unbound.get(b).supplies;
    assert.throws(()=>registered(only,unbound),/实例冲突/);
    const data=structuredClone(only),refs=structuredClone(bindings);
    const rename=k=>camera(data.get(k)).id=refs.get(k).supplies[0].instanceId='second';
    rename(b);
    const both=registered(data,refs).bag({inventory:{[id]:1,second:4}});
    assert.deepEqual(pick(both).map(i=>[i.instanceId,i.usesLeft]),[[id,1],['second',4]]);
    const second=refs.get(b).supplies[0];
    second.definition.itemId=data.get(b).world.inventory[0].visual='other';
    assert.throws(()=>registered(data,refs),/来源冲突/);
    second.source.key='alt';
    const distinct=registered(data,refs).bag({inventory:{[id]:1,second:4}});
    assert.deepEqual(distinct.map(i=>[i.itemId,i.usesLeft]),[['I06',1],['other',4]]);
    rename(a);
    assert.throws(()=>registered(data,refs),/实例冲突/);
    for(const [k,{supplies:[r]}] of refs) {
      r.definition.itemId=data.get(k).world.inventory[0].visual='other';
      r.source.key='alt';
    }
    const renamed=registered(data,refs).bag({inventory:{second:2}});
    assert.deepEqual(renamed.map(i=>[i.itemId,i.instanceId,i.usesLeft]),[['other','second',2]]);
  }
  console.log('Both registration orders, conflicts, distinct instances, renamed definition and zero uses passed', {prior});
}

// Disposable round control only. Omit the unpriced original and its pickup;
// the intact pack above must still fail admission. No exchange value is added.
async function fixture(dir) {
  await cp(resolve(root),dir,{recursive:true});
  const files=['unified/catalog.json','unified/manifest.json','unified/interactions/manifest.json','dist/cases/catalog.json'];
  const data=await Promise.all(files.map(f=>load(join(dir,f))));
  const old=data.map(digest),[catalog,manifest,trial,local]=data;
  for(const name of [war,desire]) {
    const row=catalog.rows.find(r=>r.rowId===name),reg=row.binding;
    if(name===war) {
      const pack=structuredClone(packs.get(a));
      assert.equal(pack.world.fieldwork.pickups[0].item,'receipt-1');
      assert.equal(pack.world.fieldwork.pickups.length,1);
      assert.equal(pack.world.inventory.length,2);
      pack.world.fieldwork.pickups=[];
      pack.world.inventory=[camera(pack)];
      delete pack.story.choices['takeMaterial:courier:take-original'];
      reg.packVersion=pack.version+='-supply-control';
      reg.packSha256=digest(pack);
      const sourceMap=await load(join(dir,'unified',row.sourceMap));
      reg.bundleSha256=digest({packSha256:reg.packSha256,sourceMap});
      Object.assign(manifest.find(r=>r.caseId===a),reg);
      await writeFile(join(dir,'unified',reg.path),json(pack));
    }
    local.push({binding:reg,id:reg.caseId,label:row.displayTitle,roundOnly:true,localPreview:true,
      round:{...local[0].round,scriptId:name,category:name===war?'standard':'abnormal'}});
  }
  trial.catalogSha256=digest(local);
  const path=join(dir,'tools/unified/pins.mjs');
  let pins=await readFile(path,'utf8');
  for(const [n,file] of files.entries()) {
    if(n<3) {
      assert(pins.includes(old[n]));
      pins=pins.replace(old[n],digest(data[n]));
    }
    await writeFile(join(dir,file),json(data[n]));
  }
  await writeFile(path,pins);
}

async function play(dir,order,ui) {
  const {directory,read,buildV03Command}=await loadBuild(dir);
  const {openInteractionDirectory}=await runtime(dir,'tools/unified/directory.mjs');
  const {fieldRoundConfig}=await runtime(dir,'dist/run-field-case.mjs');
  const {createRoomEngine}=await runtime(dir,'dist/run-engine.mjs');
  const {compileItinerary}=await runtime(dir,'dist/run-itinerary.mjs');
  const local=await openInteractionDirectory(read);
  const catalog=await load(join(dir,'dist/cases/catalog.json'));
  assert.equal(digest(catalog),local.catalogSha256);
  const config=await fieldRoundConfig(catalog,await load(join(dir,'dist/run-config.json')));
  const data=new Map(),refs=new Map(),maps=new Map();
  for(const {id,round,roundOnly,binding} of catalog) {
    const src=roundOnly?directory:local,row=src.rows.get(round.scriptId);
    assert.deepEqual(row.binding,binding);
    data.set(id,JSON.parse(await read(binding.path)));
    refs.set(id,binding);
    maps.set(id,pointers(await src.sourceMap(row)));
  }
  const engine=createRoomEngine(config,data,refs);
  const plan=compileItinerary(config.itinerary,new Set(data.keys()),config.cases);
  const seed=Array.from({length:4096},(_,i)=>i).find(i=>plan.generate(i).stages.slice(0,2)
    .every(({caseRef},n)=>caseRef===order[n]));
  assert.notEqual(seed,undefined);
  let s=engine.createV03Run();
  const cmd=actionId=>({type:'run',actionId,args:{},revision:s.revision});
  try {
    crypto.getRandomValues=a=>a.fill(seed);
    s=engine.v03Dispatch(s,cmd('launch')).state;
  } finally {delete crypto.getRandomValues}
  await ui?.start(seed);
  if(ui) assert.deepEqual(await ui.saved(),s);
  async function cold() {
    assert.deepEqual(engine.loadV03Save(JSON.stringify(s)),s);
    await ui?.resume();
  }
  async function step(name,room=false) {
    const v=engine.v03View(s);
    const c=room?cmd(name):buildV03Command(v,choose(v,maps.get(s.field.caseId),name));
    const out=engine.v03Dispatch(s,c);
    assert(out.ok,JSON.stringify([c,out.reason]));
    s=out.state;
    assert(!engine.v03Dispatch(s,c).ok);
    if(ui) {
      if(room) {
        await ui.click('run-'+name);
        await ui.click('run-'+name+'-ok');
      } else await ui.act(v,c.actionId);
      await ui.dismiss();
      assert.deepEqual(await ui.saved(),s,name);
    }
  }
  for(const [n,key] of order.entries()) {
    const row=config.cases[key].scriptId;
    assert.equal(s.field.caseId,key);
    assert.deepEqual(s.field.evidence,[]);
    if(!n&&key===b) await step('equip-camera');
    const check=uses=>{
      assert.equal(s.field.inventory[id],uses);
      assert.deepEqual(pick(s.bag).map(i=>[i.instanceId,i.usesLeft,i.maxUses]),[[id,uses,5]]);
      const [item]=pick(engine.v03View(s).box.items);
      assert.deepEqual([item.useUnit,item.useLabel],key===a?[undefined,undefined]:['张','用纸']);
    };
    check(5-n);
    await ui?.box(5-n);
    if(key===b) {
      assert(!engine.v03View(s).actions.some(x=>x.id==='equip:kit'&&x.enabled));
      await step('market-broker');
      await step('read-ledger');
    }
    await step(key===a?'shoot-receipt':'shoot-ledger');
    assert(s.field.evidence.includes(key===a?'photo-receipt':'photo-ledger'));
    check(4-n);
    await ui?.box(4-n);
    await cold();
    await ui?.box(4-n);
    for(const name of primaryRoutes[row].slice(key===a?0:1)) await step(name);
    assert.equal(s.phase,'between');
    await cold();
    await step(n?'resupply':'advance',true);
    await cold();
  }
  assert.equal(s.phase,'supply');
  assert.deepEqual(pick(s.bag).map(i=>i.usesLeft),[5]);
  console.log(ui?'Chrome':'Node',seed,order.join(' -> '),'5 -> 4 -> 3 -> 5, cold resumes passed');
}

await declarations();
const dir=await mkdtemp(join(tmpdir(),'supply-control-'));
try {
  await fixture(dir);
  for(const order of [[a,b],[b,a]]) await play(dir,order);
  if(pw) await browserCheck(dir);
} finally {await rm(dir,{recursive:true,force:true})}

function session(page,key,url) {
  const {click,idle,dismiss,act,debug}=canvasDriver(page);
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
  async function box(uses) {
    const items=(await debug()).boxSlots.filter(i=>i.instanceId===id);
    assert.deepEqual(items.map(i=>[i.itemId,i.usesLeft,i.maxUses]),[['I06',uses,5]]);
  }
  return {click,dismiss,act,saved,resume,start,box};
}

async function untouched(page,url) {
  const {slotKey}=await runtime(root,'tools/unified/slots.mjs');
  const key=slotKey(rows[0]),raw=()=>page.evaluate(k=>localStorage.getItem(k),key);
  const ready=n=>page.waitForFunction(n=>{
    const msg=document.querySelector('#message');
    if(msg.dataset.code) throw new Error(msg.textContent);
    return document.querySelector('#progress').dataset.revision===String(n)&&!document.querySelector('#case-row').disabled;
  },n);
  await page.goto(url+'?row='+war,{waitUntil:'networkidle'});
  await page.click('#start');
  await ready(0);
  const map=pointers(await build.directory.sourceMap(rows[0]));
  for(const [n,name] of original.entries()) {
    const v=(await build.directory.consumer().loadSave(await raw())).view();
    const action=choose(v,map,name);
    if(name==='shoot-receipt') await page.selectOption('#items',id);
    await page.selectOption('#target',v.hotspots.find(p=>p.actions.includes(action.id)).id);
    const button=page.locator('button[data-action='+JSON.stringify(action.id)+']');
    assert(await button.isVisible(),action.id);
    await button.click();
    if(await page.locator('#confirm').evaluate(node=>node.open)) await page.click('#confirm button[value=confirm]');
    await ready(n+1);
  }
  const before=await raw();
  await page.reload({waitUntil:'networkidle'});
  await page.click('#resume');
  await ready(original.length);
  assert.equal(await raw(),before);
  checkOriginal(JSON.parse(before).state);
  console.log('Chrome intact standalone original + photo resumed');
}

async function browserCheck(dir) {
  const {chromium}=await import(pathToFileURL(resolve(pw)));
  const browser=await chromium.launch({executablePath:chrome,headless:true,timeout:0,
    args:['--enable-unsafe-swiftshader','--disable-background-networking']});
  try {
    for(const order of [null,[a,b],[b,a]]) {
      const {server,url}=await serveUnified(order?dir:root,0);
      try {
        const page=await browser.newPage({viewport:{width:1440,height:810}});
        page.setDefaultTimeout(0);
        if(order) await play(dir,order,session(page,'summoning-prohibited:field-swap-5:1',url));
        else await untouched(page,url);
        await page.close();
      } finally {server.close()}
    }
  } finally {await browser.close()}
}
