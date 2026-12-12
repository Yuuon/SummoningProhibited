import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {choose,execute,loadBuild,sha,snapshot} from './verify.mjs';
import {serveUnified} from './serve.mjs';

const [root,baseline,reformProbe,warProbe,playwright,chrome]=process.argv.slice(2);
assert(root&&baseline&&reformProbe&&warProbe&&Boolean(playwright)===Boolean(chrome),
  'Usage: node tools/unified/verify-partial-references.mjs BUILD BASELINE REFORM_PROBE WAR_PROBE [PLAYWRIGHT_MODULE CHROME]');
const from=(directory,path)=>import(pathToFileURL(resolve(directory,path)));
const [build,prior]=await Promise.all([loadBuild(resolve(root)),loadBuild(resolve(baseline))]);
const {openPartialDirectory}=await from(root,'tools/unified/directory.mjs');
const {createFixedCaseConsumer}=await from(baseline,'tools/unified/consumer-core.mjs');
const {slotKey,partialSlotKey}=await from(root,'tools/unified/slots.mjs');
const {slotKey:priorSlotKey}=await from(baseline,'tools/unified/slots.mjs');
const {directory,read,buildV03Command:command}=build;
const partial=await openPartialDirectory(read);
const plans={
  'reform-r04-worker-review':{
    probe:reformProbe,checkpoint:[4,6],final:[8,11],locked:['testDevice:eve:public-recheck'],
    approach:['read:reform-copy:arrival-copy','read:reform-witness:witness','verify:eve','negotiate:eve'],
    finish:['move:go-control','testDevice:reform-condition:pressure-check','move:go-works','testDevice:eve:public-recheck'],
  },
  'war-r08-witness':{
    probe:warProbe,checkpoint:[13,13],final:[17,20],locked:['witnessRead:warehouse-guest:inspect-seal-original',
      'witnessRead:warehouse-guest:compare-chains-original','witnessRead:warehouse-guest:compare-chains-courier'],
    approach:['read:courier:read-receipt','photograph:courier:camera-1','move:station-gate','ask:gate-window:sign-gate',
      'read:gate-window:check-window','move:register-gate','ask:medic:ask-medic','ask:registrar:ask-registrar',
      'move:post-warehouse','compare:warehouse-guest:medic','compare:warehouse-guest:registrar','verify:warehouse-guest',
      'witnessRead:warehouse-guest:show-receipt-photo-photo'],
    finish:['move:warehouse-station','witnessRead:courier:ask-courier-receipt','move:station-warehouse',
      'witnessRead:warehouse-guest:compare-chains-courier'],
  },
};

function advance(session,id) {
  const view=session.view(), pick=choose(view,new Map(),id);
  const result=session.submit(command(view,pick));
  assert(result.ok,id+' '+JSON.stringify(result.reason));
  return result.session;
}
async function cold(fresh,session) {
  const restored=await fresh().loadSave(session.raw);
  assert.equal(restored.raw,session.raw);
  assert.deepEqual(restored.view(),session.view());
  assert.deepEqual(restored.reviewField(),session.reviewField());
  return restored;
}
function noEnding(session) {
  const view=session.view();
  assert.equal(view.phase,'explore');
  assert.equal(view.consentReceipt,null);
  assert.equal(view.report,null);
  assert(!view.actions.some(({id})=>/^(offer:|return:|acknowledge:|continue)/.test(id)));
  assert(!snapshot(session).history.some(({event})=>['agreed','returned','transitioned'].includes(event.type)));
}
function verifyRejected(session,locked) {
  const view=session.view(), raw=session.raw;
  for(const id of locked) {
    const action=view.actions.find(action=>action.id===id);
    assert.equal(action?.enabled,false,id);
    const result=session.submit(command(view,action));
    assert.equal(result.ok,false,id);
    assert.equal(result.reason.code,'worldConditionRequired',id);
    assert.equal(result.session,undefined);
    assert.equal(session.raw,raw);
  }
}
function verifyResult(reference,session) {
  const {history,...state}=snapshot(session), {id,event}=history.at(-1);
  const last=reference.lastEvent;
  assert(last.actionIds.includes(id));
  assert.equal(event.type,last.type);
  assert.equal(event.target,last.target);
  assert(event.facts.includes(last.fact));
  noEnding(session);
  if(reference.rowId==='reform.r04') {
    assert.deepEqual(state.deviceModes['pressure-system'],{mode:'active'});
    assert.equal(event.inspection.priorRevision,6);
    assert.equal(event.inspection.actor,'eve');
    assert.deepEqual([event.reading.reader,event.reading.at,event.reading.revision],['shift-workers','works',8]);
    assert.deepEqual(event.reading.inputs.map(input=>[input.fact,input.source,input.revision]),[['public-recheck','eve',8]]);
  } else {
    const {event:seal}=history[14];
    assert.deepEqual([seal.type,seal.reading.reader,seal.reading.at],['witness-read','courier','z01']);
    assert.deepEqual(seal.reading.inputs.map(input=>[input.fact,input.source,input.revision]),[['receipt','dispatch-batch',1]]);
    assert.deepEqual([event.reading.reader,event.reading.at,event.reading.revision],['warehouse-guest','z05',17]);
    assert.deepEqual(event.reading.inputs.map(input=>[input.fact,input.source,input.revision]),[['medic','M',7],['seal','courier',15]]);
    assert(!state.evidence.includes('original-seal'));
  }
}

assert.deepEqual([...partial.cases.keys()].sort(),Object.keys(plans).sort());
assert.equal(partial.manifest.runtimeSha256,directory.catalog.runtimeSha256);
assert.deepEqual(partial.fingerprints,directory.fingerprints);
assert.equal(prior.directory.rows.size,51);
assert.deepEqual([...directory.rows.keys()],[...prior.directory.rows.keys()]);
assert.deepEqual(await read('manifest.json'),await prior.read('manifest.json'));
for(const [id,previous] of prior.directory.rows) {
  const row=directory.rows.get(id);
  assert.deepEqual({...row,runtimeSha256:null},{...previous,runtimeSha256:null});
  assert.equal(slotKey(row),priorSlotKey(previous));
  assert.deepEqual(await read(row.binding.path),await prior.read(previous.binding.path));
  assert.deepEqual(await read(row.sourceMap),await prior.read(previous.sourceMap));
}
for(const [path,digest] of Object.entries(prior.directory.fingerprints.runtime).filter(([path])=>path.startsWith('dist/'))) {
  assert.equal(directory.fingerprints.runtime[path],digest,path);
  assert.equal(sha(await readFile(join(root,path))),digest,path);
}
const previousRun=(await execute(prior,prior.directory.rows.get('cult.r06'),['do-id-a'])).session;
await cold(directory.consumer,previousRun);
await assert.rejects(partial.consumer().loadSave(previousRun.raw),{code:'pack-not-registered'});

const results={};
for(const [caseId,plan] of Object.entries(plans)) {
  const reference=partial.cases.get(caseId);
  const [entry]=JSON.parse(await readFile(join(plan.probe,'manifest.json')));
  assert.deepEqual(reference.binding,{...entry,readerVersion:'unified-1',path:'partial/'+entry.path});
  const bytes=await read(reference.binding.path), pack=JSON.parse(bytes);
  assert.deepEqual(bytes,await readFile(join(plan.probe,entry.path)));
  assert.deepEqual(await read(reference.sourceMap),await readFile(join(plan.probe,'source-maps',caseId+'.json')));
  const sourceMap=await partial.sourceMap(reference);
  for(const id of [...plan.approach,...plan.finish,...plan.locked]) assert(Object.hasOwn(sourceMap.actions,id),id);
  assert.deepEqual(pack.world.returnSites,[]);
  assert.deepEqual(pack.world.negotiation.offers,[]);
  assert.equal(pack.story.endings,undefined);
  const fresh=partial.consumer;
  const old=()=>createFixedCaseConsumer({manifest:[{...reference.binding,path:entry.path}],readPack:()=>bytes,sha256:sha});
  let session=await fresh().createRun(reference.binding,reference.seed);
  assert.equal((await old().createRun(reference.binding,reference.seed)).raw,session.raw);
  for(const id of plan.approach) session=advance(session,id);
  const before=await cold(fresh,session);
  await cold(old,before);
  assert.deepEqual([before.view().revision,before.view().elapsed],plan.checkpoint);
  noEnding(before);
  verifyRejected(before,plan.locked);
  session=await cold(fresh,before);
  if(reference.seed===0) {
    const shown=snapshot(session).history.at(-1).event.reading;
    assert.equal(shown.reader,'warehouse-guest');
    assert.deepEqual(shown.inputs[0].properties,['paper.number','paper.date']);
  }
  for(const id of plan.finish) session=advance(session,id);
  const after=await cold(fresh,session);
  await cold(old,after);
  assert.deepEqual([after.view().revision,after.view().elapsed],plan.final);
  verifyResult(reference,after);
  await assert.rejects(directory.consumer().loadSave(after.raw),{code:'pack-not-registered'});
  results[caseId]={checkpoint:sha(before.raw),final:sha(after.raw)};
}

if(playwright) {
  const {chromium}=await import(pathToFileURL(resolve(playwright)));
  const {server,url}=await serveUnified(root,0);
  const profile=await mkdtemp(join(tmpdir(),'partial-chromium-'));
  const partialUrl=new URL('partial/',url);
  const modules=new Map(), pending=[];
  let context;
  try {
    context=await chromium.launchPersistentContext(profile,{executablePath:chrome,headless:true,timeout:0,
      args:['--enable-unsafe-swiftshader','--disable-background-networking','--no-first-run']});
    context.setDefaultTimeout(0);
    context.setDefaultNavigationTimeout(0);
    async function open(url) {
      const page=await context.newPage();
      page.on('response',response=>{
        const path=new URL(response.url()).pathname.slice(1);
        if(Object.hasOwn(directory.fingerprints.runtime,path)&&!modules.has(path)) {
          pending.push(response.body().then(bytes=>modules.set(path,sha(bytes))));
        }
      });
      await page.goto(String(url),{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>{
        if(!document.querySelector('#case-row').disabled) return true;
        const status=document.querySelector('#message');
        if(status.dataset.code) throw new Error(status.textContent);
        return false;
      });
      return page;
    }
    const stored=(page,key)=>page.evaluate(key=>localStorage.getItem(key),key);
    const progress=async(page,revision)=>{
      await page.waitForFunction(revision=>{
        const status=document.querySelector('#message');
        if(status.dataset.code) throw new Error(status.textContent);
        return document.querySelector('#progress').dataset.revision===String(revision)&&!document.querySelector('#case-row').disabled;
      },revision);
      return page.locator('#progress').evaluate(node=>({...node.dataset}));
    };
    const fullKey=slotKey(directory.rows.get('cult.r06'));
    let page=await open(url+'?row=cult.r06');
    assert.equal(await page.locator('#case-row option').count(),52);
    assert.equal(await page.locator('#case-row option[value=reform-r04-worker-review],#case-row option[value=war-r08-witness]').count(),0);
    await page.evaluate(([key,raw])=>localStorage.setItem(key,raw),[fullKey,previousRun.raw]);
    await page.close();
    page=await open(url+'?row=cult.r06');
    assert.equal(await page.locator('#resume').isDisabled(),false);
    await page.locator('#resume').click();
    await progress(page,1);
    await page.close();
    for(const [address,code] of [[url+'?row=reform.r04','unknown-row'],[new URL('?case=cult-r06-comparison',partialUrl),'unknown-reference']]) {
      page=await open(address);
      assert.equal(await page.locator('#message').getAttribute('data-code'),code);
      assert(await page.locator('#start').isDisabled());
      await page.close();
    }
    for(const [caseId,plan] of Object.entries(plans)) {
      const reference=partial.cases.get(caseId), key=partialSlotKey(reference);
      const bookmark=new URL('?case='+encodeURIComponent(caseId),partialUrl);
      page=await open(partialUrl);
      assert.equal(await page.locator('h1').textContent(),'统一隔离局部参照');
      assert.equal(await page.locator('#case-row option').count(),3);
      await page.selectOption('#case-row',caseId);
      assert.equal(page.url(),bookmark.href);
      assert(await page.locator('#resume').isDisabled());
      await page.locator('#start').click();
      await progress(page,0);
      assert.equal(JSON.parse(await stored(page,key)).state.seed,reference.seed);
      async function click(id) {
        const session=await partial.consumer().loadSave(await stored(page,key));
        const view=session.view(), action=choose(view,new Map(),id);
        const hotspot=view.hotspots.find(point=>point.actions.includes(id));
        if(action.args.instanceId) await page.selectOption('#items',action.args.instanceId);
        await page.selectOption('#target',hotspot.id);
        const button=page.locator('button[data-action='+JSON.stringify(id)+']');
        assert.equal(await button.count(),1,id);
        assert.equal(await button.isDisabled(),false,id);
        await button.click();
        const dialog=page.locator('#confirm');
        if(await dialog.evaluate(node=>node.open)) await dialog.locator('button[value=confirm]').click();
        await progress(page,view.revision+1);
      }
      async function resume(expected,revision,elapsed) {
        await page.close();
        page=await open(bookmark);
        assert.equal(await page.locator('#resume').isDisabled(),false);
        await page.locator('#resume').click();
        const state=await progress(page,revision);
        assert.deepEqual([Number(state.elapsed),state.phase],[elapsed,'explore']);
        assert.equal(await stored(page,key),expected);
        assert.equal(await stored(page,fullKey),previousRun.raw);
      }
      for(const id of plan.approach) await click(id);
      const checkpoint=await stored(page,key);
      assert.equal(sha(checkpoint),results[caseId].checkpoint);
      const view=(await partial.consumer().loadSave(checkpoint)).view();
      for(const id of plan.locked) {
        await page.selectOption('#target',view.hotspots.find(point=>point.actions.includes(id)).id);
        assert.equal(await page.locator('button[data-action='+JSON.stringify(id)+']:enabled').count(),0);
      }
      assert.equal(await stored(page,key),checkpoint);
      await resume(checkpoint,...plan.checkpoint);
      for(const id of plan.finish) await click(id);
      const finished=await stored(page,key);
      assert.equal(sha(finished),results[caseId].final);
      await resume(finished,...plan.final);
      await page.close();
    }
    await Promise.all(pending);
    for(const [path,digest] of modules) assert.equal(digest,directory.fingerprints.runtime[path]);
    for(const path of ['tools/unified/consumer-core.mjs','dist/system-exploration.mjs','dist/world-witness-readings.mjs']) {
      assert(modules.has(path),path+' was not served');
    }
    console.log(JSON.stringify({chromium:context.browser()?.version(),publishedModules:modules.size}));
  } finally {
    try {await context?.close();} finally {
      server.close();
      await rm(profile,{recursive:true,force:true});
    }
  }
}

console.log(JSON.stringify({full:51,fullAdded:0,partial:partial.cases.size,cases:results},null,2));
