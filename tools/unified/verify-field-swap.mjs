import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {loadBuild,pointers,choose,sha} from './verify.mjs';
import {primaryRoutes} from './routes.mjs';
import {canvasDriver} from './canvas-driver.mjs';
import {serveUnified} from './serve.mjs';

const [root,pw,chrome]=process.argv.slice(2);
assert(root&&Boolean(pw)===Boolean(chrome),'Usage: verify-field-swap.mjs BUILD [PLAYWRIGHT_MODULE CHROME]');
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
assert(fieldRoundEntry.swap);
for(const {id,binding,round,roundOnly} of rows) {
  const src=roundOnly?directory:local;
  const row=src.rows.get(round.scriptId);
  assert.deepEqual(binding,row.binding);
  const pack=JSON.parse(await read(binding.path));
  validateCatalogPack(pack);
  await src.consumer().createRun(binding,7);
  if(roundOnly) assert(!resolveEntry(new URL('http://127.0.0.1/?case='+id)).entry);
  packs.set(id,pack);
  bindings.set(id,binding);
  maps.set(id,pointers(await src.sourceMap(row)));
}
const planner=compileItinerary(config.itinerary,new Set(packs.keys()),config.cases);
const engine=createRoomEngine(config,packs,bindings);
const item=config.swapTool.id;
const remaining=s=>s.bag.find(i=>i.instanceId===item).usesLeft;
const script=ref=>config.cases[ref].scriptId;
const category=ref=>config.cases[ref].category;
const plus=(cursor,n)=>(cursor+n*0x6d2b79f5)>>>0;
const cold=(s,e=engine)=>assert.deepEqual(e.loadV03Save(JSON.stringify(s)),s);
const command=(s,actionId,args={})=>({type:'run',actionId,args,revision:s.revision});
const use=(s,category,id=item)=>command(s,'swap',{id,category});
const action=(s,name,e=engine)=>{
  const v=e.v03View(s),a=choose(v,maps.get(v.caseId),name);
  return {v,a,c:buildV03Command(v,a)};
};
function play(s,c,e=engine) {
  const result=e.v03Dispatch(s,c);
  assert(result.ok,JSON.stringify(result.reason));
  assert(!e.v03Dispatch(result.state,c).ok);
  return result.state;
}
function refuse(s,c,code,e=engine) {
  const copy=structuredClone(s),result=e.v03Dispatch(s,c);
  assert(!result.ok);
  assert.equal(result.reason.code,code);
  assert.deepEqual(result.state,copy);
  assert.deepEqual(s,copy);
}
function launch(seed,e=engine) {
  const s=e.createV03Run();
  try {
    crypto.getRandomValues=a=>a.fill(seed);
    return play(s,command(s,'launch'),e);
  } finally {delete crypto.getRandomValues}
}
function finish(s,e=engine) {
  for(const name of primaryRoutes[script(s.field.caseId)]) s=play(s,action(s,name,e).c,e);
  assert.equal(s.field.phase,'complete');
  return s;
}
const seeds=new Map();
for(let i=0;i<4096;i++) {
  const plan=planner.generate(i),refs=plan.stages.map(r=>r.caseRef);
  assert.equal(new Set(refs.map(script)).size,2);
  const k=refs.join('/');
  if(!seeds.has(k)) seeds.set(k,i);
  for(const cat of ['standard','abnormal']) {
    const candidates=rows.filter(r=>r.round.category===cat&&!refs.includes(r.id));
    const result=planner.replaceNext(plan,1,cat,[]);
    assert.equal(result.ok,!!candidates.length);
    if(result.ok) {
      assert(candidates.some(r=>r.id===result.plan.stages[1].caseRef));
      assert.equal(result.plan.cursor,plus(plan.cursor,2));
    } else assert.equal(result.plan,plan);
  }
}
assert.equal(seeds.size,12);
const sample=[...seeds.values()].find(seed=>planner.generate(seed).stages.every(s=>category(s.caseRef)==='standard'));
assert.notEqual(sample,undefined);
const seedPlan=planner.generate(sample);
for(const seed of seeds.values()) {
  const start=launch(seed);
  refuse(start,use(start,'standard'),'unavailable');
  const s=finish(start);
  cold(s);
  const original=s.plan.stages[1];
  refuse(s,use(s,'standard','absent'),'unavailable');
  refuse(s,use(s,'chaos'),'invalidCategory');
  const normal=play(s,command(s,'advance'));
  assert.deepEqual(normal.plan,s.plan);
  assert.equal(remaining(normal),remaining(s));
  for(const {category:cat,reason} of engine.v03View(s).run.swap.choices) {
    if(reason) {
      refuse(s,use(s,cat),'noEligibleScript');
      continue;
    }
    const next=play(s,use(s,cat));
    assert.equal(next.index,1);
    assert(![s.field.caseId,original.caseRef].includes(next.field.caseId));
    assert.equal(category(next.field.caseId),cat);
    assert.equal(next.field.inventory[item],remaining(s)-1);
    assert.equal(remaining(next),remaining(s)-1);
    assert.deepEqual(next.field.evidence,[]);
    assert.equal(next.plan.cursor,plus(s.plan.cursor,2));
    cold(next);
    for(const mutate of [t=>t.plan.cursor++,t=>t.bag.find(i=>i.instanceId===item).usesLeft++,
        t=>t.plan.stages[0].caseRef=t.field.caseId,t=>t.history.at(-1).args.category='chaos']) {
      const x=structuredClone(next);
      mutate(x);
      assert(!engine.loadV03Save(x));
    }
    cold(finish(next));
  }
}
console.log('4096 plans; all 12 ordered pairs, replacements, depleted categories and replay passed');

// A third slot has one unreserved candidate. The only valid next replacement
// after that draw is the just-released reservation, never an entered script.
const three=structuredClone(config);
three.itinerary.chaosChances=defaults.itinerary.chaosChances.slice(0,3).map((n,i)=>i===1?0:n);
const third=createRoomEngine(three,packs,bindings);
const first=finish(launch(sample,third),third);
const unused=rows.find(r=>!first.plan.stages.some(s=>s.caseRef===r.id));
const released=first.plan.stages[1].caseRef;
const middle=finish(play(first,use(first,unused.round.category),third),third);
assert.equal(middle.field.caseId,unused.id);
refuse(middle,use(middle,category(released)),'spent',third);
const supply=play(middle,command(middle,'resupply'),third);
const final=play(supply,use(supply,category(released)),third);
assert.equal(final.field.caseId,released);
assert.equal(new Set(final.plan.stages.map(s=>script(s.caseRef))).size,3);
cold(final,third);
console.log('Reservation returned, supply refilled and spent once, three distinct scripts passed');

const weight=caseRef=>({caseRef,weight:1});
function priorities() {
  const refs=['a','b','c','d','e','f','alias'];
  const cases=Object.fromEntries([...refs,'intro','ending','random'].map(ref=>[ref,
    {category:'standard',scriptId:ref==='alias'?'a':ref}]));
  const spec={mode:'script-pool',regular:refs.map(weight),chaos:[weight('random')],
    chaosChances:[0,0,...defaults.itinerary.chaosChances.slice(2)],replacements:[
      {stage:1,flags:[],pool:[weight('intro')]},
      {stage:5,flags:['ready'],pool:[weight('ending')]},
    ]};
  const make=extra=>compileItinerary({...spec,...extra},new Set(Object.keys(cases)),cases);
  assert.throws(()=>make({regular:refs.slice(0,3).map(weight)}));
  assert.throws(()=>make({regular:['a','b','c','d','alias'].map(weight)}));
  const regular=make({}),challenge=make({challenge:true}),low=make({avoidConsecutiveChaos:true});
  let repeated=false,miss=false,hit=false;
  for(let i=0;i<4096;i++) {
    const start=regular.generate(i);
    assert.equal(start.stages[0].caseRef,'intro');
    const plain=challenge.generate(i);
    assert.equal(new Set(plain.stages.map(s=>cases[s.caseRef].scriptId)).size,5);
    const before=structuredClone(start);
    const denied=regular.replaceNext(start,4,'standard',['ready']);
    assert.equal(denied.reason.code,'storyRequired');
    assert.deepEqual(start,before);
    const forced=regular.enterNext(start,4,['ready']);
    assert.equal(forced.stages[4].caseRef,'ending');
    assert.equal(forced.cursor,plus(start.cursor,2));
    const used=challenge.replaceNext(plain,4,'standard',['ready']);
    assert(used.ok);
    assert.equal(new Set(used.plan.stages.map(s=>cases[s.caseRef].scriptId)).size,5);
    assert.equal(used.plan.cursor,plus(plain.cursor,2));
    assert.deepEqual(challenge.enterNext(used.plan,4,['ready']),used.plan);
    const entered=regular.enterNext(start,4,[]);
    if(entered.stages[4].isChaos) {
      hit=true;
      assert.equal(entered.cursor,plus(start.cursor,3));
    } else {
      miss=true;
      assert.equal(entered.cursor,plus(start.cursor,1));
      assert.deepEqual(entered.stages,start.stages);
    }
    const third=regular.enterNext(plain,2,[]);
    if(third.stages[2].isChaos) {
      assert.deepEqual(low.enterNext(third,3,[]),third);
      if(regular.enterNext(third,3,[]).stages[3].isChaos) repeated=true;
    }
  }
  assert(hit&&miss&&repeated);
}
priorities();
console.log('Prologue, ending, challenge, alias, chaos hit/miss/repeat, low difficulty and RNG passed');

// Exercise the actual room reducer with two extra temporary roles. The packs
// stand in only for arrival, not authored chaos or an ending.
async function roomPriority() {
  const story=directory.rows.get('despair.r05'),chaos=directory.rows.get('desire.r10');
  const testPacks=new Map(packs),testBindings=new Map(bindings);
  const data=structuredClone(rows);
  for(const [row,category] of [[story,'story'],[chaos,'chaos']]) {
    const {binding,rowId:scriptId}=row,id=binding.caseId;
    testPacks.set(id,JSON.parse(await read(binding.path)));
    testBindings.set(id,binding);
    data.push({id,binding,round:{...data[0].round,scriptId,category}});
  }
  for(const {round} of data) {
    round.routing.chaosChances=three.itinerary.chaosChances;
    round.routing.replacements=[{stage:3,flags:['ready'],pool:[weight(story.binding.caseId)]}];
    if(round.category==='standard') round.events=[{flag:'ready'}];
  }
  const make=async challenge=>{
    for(const {round} of data) round.routing.challenge=challenge;
    const cfg=await fieldRoundConfig(structuredClone(data),defaults);
    return [createRoomEngine(cfg,testPacks,testBindings),compileItinerary(cfg.itinerary,new Set(testPacks.keys()),cfg.cases)];
  };
  const [normal]=await make(false),[challenge,roller]=await make(true);
  for(const {round} of data) round.routing.replacements[0].flags=['other'];
  const [unmatched]=await make(false);
  let seed;
  for(let i=0;i<4096;i++) {
    const plan=roller.generate(i);
    if(category(plan.stages[0].caseRef)==='standard'&&roller.enterNext(plan,2,[]).stages[2].isChaos) {
      seed=i;
      break;
    }
  }
  assert.notEqual(seed,undefined);
  const checkpoint=e=>{
    const one=finish(launch(seed,e),e);
    return finish(play(one,command(one,'advance'),e),e);
  };
  const forced=checkpoint(normal),open=checkpoint(challenge);
  assert.deepEqual(open.plan,forced.plan);
  assert.deepEqual(open.flags,[]);
  assert.deepEqual(forced.flags,['ready']);
  const free=rows.find(r=>!open.plan.stages.some(s=>s.caseRef===r.id));
  // Only the private condition differs. Both public views must offer the
  // same swap, even after resupply. A refusal must leave the whole save intact.
  let blocked=forced,allowed=checkpoint(unmatched);
  for(const phase of ['between','supply']) {
    if(phase==='supply') {
      blocked=play(blocked,command(blocked,'resupply'),normal);
      allowed=play(allowed,command(allowed,'resupply'),unmatched);
    }
    assert.equal(blocked.phase,phase);
    assert.deepEqual(normal.v03View(blocked),unmatched.v03View(allowed));
    assert(normal.v03View(blocked).run.swap.choices.some(c=>c.category===free.round.category&&!c.reason));
    refuse(blocked,use(blocked,free.round.category),'storyRequired',normal);
    cold(blocked,normal);
    const swapped=play(allowed,use(allowed,free.round.category),unmatched);
    assert.equal(swapped.field.caseId,free.id);
  }
  const ending=play(forced,command(forced,'advance'),normal);
  assert.equal(ending.field.caseId,story.binding.caseId);
  assert.equal(ending.plan.cursor,plus(open.plan.cursor,2));
  assert.equal(remaining(ending),remaining(forced));
  cold(ending,normal);
  const changed=play(open,use(open,free.round.category),challenge);
  assert.equal(changed.field.caseId,free.id);
  assert.equal(changed.plan.cursor,plus(open.plan.cursor,2));
  assert.equal(remaining(changed),0);
  cold(changed,challenge);
  const fallback=play(open,command(open,'advance'),challenge);
  assert.equal(fallback.field.caseId,chaos.binding.caseId);
  assert.equal(fallback.plan.cursor,plus(open.plan.cursor,3));
  assert.equal(remaining(fallback),remaining(open));
  cold(fallback,challenge);
  assert(!normal.loadV03Save(changed));
  console.log('Room, same third slot: story blocks use, challenge swaps or rolls chaos');
}
await roomPriority();

async function browserChecks() {
  const {chromium}=await import(pathToFileURL(resolve(pw)));
  const {server,url}=await serveUnified(resolve(root),0);
  const key='summoning-prohibited:field-swap:1',address=new URL('/?trial=field-round',url).href;
  const guards=['single-run','field-preview','field-round','field-inventory'].map(n=>'summoning-prohibited:'+n+':1');
  let browser;
  try {
    browser=await chromium.launch({executablePath:chrome,headless:true,timeout:0,
      args:['--enable-unsafe-swiftshader','--disable-background-networking']});
    const ctx=await browser.newContext({viewport:{width:1440,height:810}});
    const page=await ctx.newPage();
    const {debug,idle,click,act,dismiss}=canvasDriver(page);
    const get=(k=key)=>page.evaluate(k=>localStorage.getItem(k),k);
    const state=async()=>{
      const db=JSON.parse(await get());
      const s=JSON.parse((db.active??db.records[fieldRoundEntry.saveKey]).rawSave);
      cold(s);
      return s;
    };
    async function resume() {
      const raw=await get();
      await page.reload({waitUntil:'networkidle'});
      await idle();
      await click('preview-continue');
      await dismiss();
      assert.equal(await get(),raw);
    }
    async function complete() {
      let s=await state();
      for(const name of primaryRoutes[script(s.field.caseId)]) {
        const {v,a,c}=action(s,name);
        await act(v,a.id);
        await dismiss();
        s=play(s,c);
        assert.deepEqual(await state(),s);
      }
      return s;
    }
    await page.goto(new URL('/',url).href,{waitUntil:'networkidle'});
    await idle();
    const menu=(await debug()).hits.find(h=>h.id==='entry-trial=field-round');
    assert(menu);
    const {x,y,w,h}=menu.cssRect;
    await Promise.all([page.waitForURL(address,{waitUntil:'networkidle'}),page.mouse.click(x+w/2,y+h/2)]);
    await idle();
    // Fix only the first draw and leave all commands, including transition RNG, live.
    await page.evaluate(({sample,guards})=>{
      for(const k of guards) localStorage.setItem(k,'untouched');
      const random=crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues=a=>{
        if(!(a instanceof Uint32Array)||a.length!==1) return random(a);
        delete crypto.getRandomValues;
        return a.fill(sample);
      };
    },{sample,guards});
    await click('run-launch');
    await dismiss();
    assert.deepEqual((await state()).plan,seedPlan);
    const between=await complete(),checkpoint=await get();
    assert.equal(between.phase,'between');
    console.log('Canvas at checkpoint',between.field.caseId,'reserved',seedPlan.stages[1].caseRef);
    const button='run-swap-abnormal',confirm='run-swap-ok';
    const hit=async id=>(await debug()).hits.find(h=>h.id===id);
    const center=({cssRect:{x,y,w,h}})=>[x+w/2,y+h/2];
    assert(!await hit('run-swap-standard'));
    const [u,v]=center(await hit(button)),left=center(await hit('run-advance'))[0];
    await page.mouse.click(left,v);
    await idle();
    assert.equal(await get(),checkpoint);
    assert(await hit(button)&&u>left);
    await click(button);
    await click('run-swap-cancel');
    assert.equal(await get(),checkpoint);
    await click(button);
    await resume();
    assert(!await hit(confirm));
    await click(button);
    // Fail one storage write in the disposable browser, then reload the original bytes.
    await page.evaluate(key=>{
      const write=Storage.prototype.setItem;
      Storage.prototype.setItem=function(k,value) {
        if(k!==key) return write.call(this,k,value);
        Storage.prototype.setItem=write;
        throw new DOMException('test','QuotaExceededError');
      };
    },key);
    await click(confirm);
    assert.equal(await get(),checkpoint);
    await resume();
    console.log('Disabled, cancel, reload and rejected write preserved checkpoint');
    // Two independent pages start with the same persisted source and confirmation.
    const other=await ctx.newPage(),peer=canvasDriver(other);
    await other.goto(address,{waitUntil:'networkidle'});
    await peer.idle();
    await peer.click('preview-continue');
    await peer.dismiss();
    await peer.click(button);
    await click(button);
    const target=center(await hit(confirm));
    const peerTarget=center((await peer.debug()).hits.find(h=>h.id===confirm));
    await Promise.all([page.mouse.click(...target),other.mouse.click(...peerTarget)]);
    await Promise.all([idle(),peer.idle()]);
    const next=play(between,use(between,'abnormal'));
    assert.equal(JSON.parse(await get()).revision,JSON.parse(checkpoint).revision+1);
    assert.deepEqual(await state(),next);
    await other.close();
    await resume();
    assert.equal(remaining(next),0);
    assert.equal(next.field.inventory[item],0);
    assert.equal((await complete()).phase,'settlement');
    await click('run-home');
    const home=await state();
    assert.equal(home.phase,'room');
    assert.equal(remaining(home),config.swapTool.uses);
    console.log('Two tabs committed once; cold continuation, completion and refill passed',next.field.caseId);
    // Branch from the same synthetic checkpoint to exercise supply and normal advance.
    for(const normal of [true,false]) {
      await page.evaluate(([key,s])=>localStorage.setItem(key,s),[key,checkpoint]);
      await resume();
      if(normal) {
        await click('run-advance');
        await click('run-advance-ok');
        assert.deepEqual(await state(),play(between,command(between,'advance')));
      } else {
        await click('run-resupply');
        await click('run-resupply-ok');
        await resume();
        const supply=await state();
        assert.equal(supply.phase,'supply');
        await click(button);
        await click(confirm);
        assert.deepEqual(await state(),play(supply,use(supply,'abnormal')));
      }
      await resume();
      assert.equal(remaining(await state()),Number(normal));
      for(const k of guards) assert.equal(await get(k),'untouched');
    }
    console.log('Normal advance, supply swap and isolated slots passed');
  } finally {
    try {await browser?.close()} finally {server.close()}
  }
}
if(pw) await browserChecks();
