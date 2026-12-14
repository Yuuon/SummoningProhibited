import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {emitCandidateComparisons} from '../story-migration/candidate-world-comparison.mjs';
import {createFixedCaseConsumer,readerVersionForPack} from './consumer-core.mjs';
import {fieldRoundConfig} from '../../dist/run-field-case.mjs';
import {createRoomEngine} from '../../dist/run-engine.mjs';
import defaults from '../../dist/run-config.json' with {type:'json'};
import catalog from '../../dist/cases/catalog.json' with {type:'json'};
import {canvasDriver} from './canvas-driver.mjs';

const [pw,chrome,previous]=process.argv.slice(2);
assert(pw&&chrome,'Usage: node tools/unified/verify-room-menu.mjs PLAYWRIGHT_MODULE CHROME [PREVIOUS_TREE]');
const sha256=b=>createHash('sha256').update(b).digest('hex');
const key='summoning-prohibited:single-run:1';
const owner='summoning-prototype-runtime:room';

// No authored ending, route vector or pre-existing save. The two sources
// are independent identity materials. A third fact is deliberately optional.
function fixture(prefix,spoken,subject) {
  const id=prefix+(spoken?'-statement':'-record'), at='site';
  const person=(id,label,u)=>({id,label,at,kind:'person',u,v:0.61,
    willingness:2,resolve:3,resistance:2,concerns:['topic']});
  const fact=(id,label)=>({id,label,text:label,kind:'fact',source:id});
  return {id,configId:id,profile:'justice',version:id+'-1',regionId:id,title:id,start:at,settlement:'end',
    timeLimit:24,evaluation:{ordinary:70,optimal:90,parTime:8,timeWeight:2},
    nodes:[{id:at,label:'现场',x:0.4,y:0.5,description:id},{id:'end',label:'归档',terminal:true,x:0.7,y:0.5}],
    world:{links:[],identitySources:2,returnSites:[{at,passage:'exit',policy:'pilot-controlled'}],
      inventory:[{id:'meter',label:'测试仪',origin:'bureau',medium:'echo',visual:'echo-clip',uses:3,x:0,y:0}],
      entities:[{...person(subject,'对象甲',0.38),summoned:true,confirmedLabel:'已核实甲'},{...person('two','对象乙',0.62),records:['optional']},
        {id:'scan',at,label:'读数',kind:'object',u:0.18,v:0.42,reading:{medium:'echo',records:['alpha']}},
        spoken?{...person('source','证人',0.81),testimony:['beta']}:
          {id:'source',at,label:'记录',kind:'object',u:0.81,v:0.61,records:['beta']},
        {id:'exit',at,label:'出口',kind:'point',stable:true,u:0.52,v:0.34}],
      facts:[{...fact('alpha','独立材料甲'),identifies:subject},
        {...fact('beta','独立材料乙'),identifies:subject,bearing:{topic:'topic',weight:2}},fact('optional','附记')]},
    interactions:{flags:['checked','asked'],actions:[
      {id:'note',verb:'survey',target:'scan',at,requires:{facts:['alpha']},outcomes:[{id:'done',cost:1,set:['checked']}]},
      {id:'follow',verb:'inquire',target:subject,at,visibleWhen:{flags:['checked']},
        outcomes:[{id:'done',cost:1,set:['asked']}]},
    ]},story:{}};
}

async function build(out,prefix,subject='one') {
  const input=[false,true].map(spoken=>({pack:fixture(prefix,spoken,subject),sourceMap:{synthetic:true,spoken}}));
  await emitCandidateComparisons(out,input,{readerVersion:readerVersionForPack});
  const readPack=path=>readFile(join(out,path));
  const manifest=JSON.parse(await readPack('manifest.json'));
  const consumer=createFixedCaseConsumer({manifest,readPack,sha256});
  const rows=[],packs=new Map(),data=new Map();
  for(const binding of manifest) {
    const {caseId:id,path}=binding;
    const bytes=await readPack(path);
    const isolated=await consumer.createRun(binding,7);
    assert.equal((await consumer.loadSave(isolated.raw)).raw,isolated.raw);
    rows.push({id,localPreview:true,roundOnly:true,binding,
      round:{scriptId:id,category:'standard',weight:1,exchangePoints:{}}});
    packs.set(id,JSON.parse(bytes));
    data.set('/'+path,bytes);
  }
  const config=await fieldRoundConfig(rows,defaults);
  data.set('/run-config.json',JSON.stringify(config));
  data.set('/cases/catalog.json',JSON.stringify([...catalog,...rows]));
  const engine=createRoomEngine(config,packs,new Map(rows.map(row=>[row.id,row.binding])));
  const mismatch={...manifest[0],readerVersion:'unified-2'};
  const other=createFixedCaseConsumer({manifest:[mismatch],readPack,sha256});
  await assert.rejects(other.createRun(mismatch,7),{code:'pack-reader-mismatch'});
  return {data,engine,rows,subject};
}

// Only data varies. Serve the actual release assets unchanged on an ephemeral origin.
async function open(browser,data,previousDist) {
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
    page=await browser.newPage({viewport:{width:1440,height:810}});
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
  return {...ui,page,enter,close,useCurrent:()=>{previousDist=null}};
}
async function exercise(browser,{data,engine,rows,subject},reverse=false) {
  const {page,debug,idle,enter,click,act,dismiss,seen,close}=await open(browser,data);
  const raw=()=>page.evaluate(key=>localStorage.getItem(key),key);
  const state=async()=>{
    const db=JSON.parse(await raw());
    if(db.active) assert.equal(db.active.key,owner);
    const saved=JSON.parse((db.active??db.records[owner]).rawSave);
    assert.deepEqual(engine.loadV03Save(saved),saved);
    return saved;
  };
  try {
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
    let response;
    async function step(id) {
      const before=await state();
      const v=engine.v03View(before);
      assert(v.actions.find(a=>a.id===id)?.enabled,JSON.stringify([id,v.actions.map(a=>[a.id,a.enabled])]));
      await act(v,id);
      const ui=await debug();
      response=ui.dialogText??ui.recentClue?.text;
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
      assert.equal(current.field.inventory.meter,3-index);
      assert.equal(current.bag[0].usesLeft,3-index);
      assert(!await action('inquire:'+subject+':follow'));
      assert.equal((await action('survey:scan:note')).enabled,false);
      let first;
      for(const target of ['two',subject]) {
        const focus=await step('focus:'+target);
        assert.equal(focus.selected,target);
        assert.deepEqual(focus.evidence,[]);
        const options=(await view()).actions.filter(a=>a.args.targetId===target)
          .map(a=>[a.type,a.label,a.enabled,a.disabledReason]);
        const failed=await step('verify:'+target);
        assert.equal(failed.history.at(-1).event.outcome,'unverified');
        assert(!failed.verified);
        const visible={options,notice:(await view()).notice,response};
        assert(options.length>2);
        assert(response&&response===visible.notice);
        if(first) assert.deepEqual(visible,first);
        first=visible;
        assert.equal((await action('return:'+target)).enabled,false);
      }
      const refused=await step('persuade:'+subject);
      assert.equal(refused.history.at(-1).event.outcome,'refused');
      assert.equal(refused.phase,'explore');
      assert((await action('confront:'+subject)).enabled);
      const controlled=caseRef.endsWith('-record')!==reverse;
      if(controlled) {
        await step('confront:'+subject);
        assert.equal((await step('secure:'+subject)).people[subject],'controlled');
        assert.equal((await action('return:'+subject)).enabled,false);
      }
      const acquired=await step('use:scan:meter');
      assert.deepEqual(acquired.evidence,['alpha']);
      assert.equal(acquired.inventory.meter,2-index);
      assert((await action('survey:scan:note')).enabled);
      assert.deepEqual((await step('survey:scan:note')).flags,['checked']);
      assert((await action('inquire:'+subject+':follow')).enabled);
      await resume();
      assert.deepEqual((await state()).field.flags,['checked']);
      assert.deepEqual((await state()).field.evidence,['alpha']);
      assert.deepEqual((await step('inquire:'+subject+':follow')).flags,['checked','asked']);
      await step((caseRef.endsWith('-record')?'observe':'talk')+':source');
      assert.equal((await step('verify:'+subject)).verified,subject);
      if(!controlled) assert.equal((await step('persuade:'+subject)).people[subject],'consented');
      await step('observe:exit');
      const end=await step('return:'+subject);
      const kind=controlled?'controlled':'voluntary';
      assert.deepEqual(end.report.returnAuthorization,{kind,target:subject,consent:!controlled});
      assert.deepEqual(end.evidence,['alpha','beta']);
      const saved=await state();
      assert.equal(saved.phase,index?'settlement':'between');
      assert.equal(saved.reports.length,index+1);
      console.log('Chrome',caseRef,kind,end.elapsed,end.inventory,saved.phase);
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
    assert.equal(home.bag[0].usesLeft,3);
    assert.equal(home.wallet,home.lastSettlement.earned);
    assert.equal(await page.evaluate(()=>Object.keys(localStorage).some(k=>k.startsWith('summoning-prohibited:field-'))),false);
    return initial;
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
  const room=await open(browser,sample.data);
  try {
    await room.enter();
    assert(!await has(room,select));
    await room.click('run-launch');
    await room.dismiss();
    const {active}=JSON.parse(await raw(room));
    assert.equal(active.key,owner);
    const state=JSON.parse(active.rawSave);
    assert.equal(state.phase,'field');
    assert.deepEqual(state.selected,[]);
    assert.deepEqual(state.bag.map(i=>i.instanceId),['meter']);
    assert(sample.engine.loadV03Save(state));
    console.log('Registered room keeps its own equipment',state.bag.map(i=>i.instanceId));
  } finally {await room.close()}
}

const temp=await mkdtemp(join(tmpdir(),'menu-'));
let browser;
try {
  const {chromium}=await import(pathToFileURL(resolve(pw)));
  browser=await chromium.launch({executablePath:chrome,headless:true,timeout:0,
    args:['--enable-unsafe-swiftshader','--disable-background-networking']});
  const sample=await build(join(temp,'first'),'pair');
  if(previous) await previewEquipment(browser,sample,previous);
  else await exerciseMenu(browser,sample);
} finally {
  await browser?.close();
  await rm(temp,{recursive:true,force:true});
}

async function exerciseMenu(browser,sample) {
  const fallback=await open(browser,new Map());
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
    console.log('Default launch',state.version,state.plan.stages.length);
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
  const first=await exercise(browser,sample);
  await exercise(browser,sample,true);
  const renamed=await build(join(temp,'renamed'),'changed','another');
  assert(!renamed.engine.loadV03Save(first));
  await exercise(browser,renamed);
  console.log('Main menu, fixed packs, both authorizations, refresh, carry and renamed cases passed');
}
