import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {cp,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename,extname,join,resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {json,sha256} from '../tools/story-migration/producer.mjs';
import {buildV03Command} from '../dist/v03-adapter.mjs';
import {pinnedConsumers} from './four-regular-pins.mjs';
import {routes} from './four-regular-routes.mjs';

const file=async path=>JSON.parse(await readFile(path,'utf8'));
const types={'.html':'text/html; charset=utf-8','.mjs':'text/javascript','.json':'application/json',
  '.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
const saveKey='summoning-prohibited:single-run:1';

async function play(browser,url,plan,entry,map,consumer) {
  const context=await browser.newContext({viewport:{width:1440,height:810},serviceWorkers:'block'});
  try {
    await context.addInitScript(key=>{
      const set=Storage.prototype.setItem;
      window.activeSaveWrites=0;
      Storage.prototype.setItem=function(name,value) {
        set.call(this,name,value);
        if(name===key) window.activeSaveWrites++;
      };
    },saveKey);
    const page=await context.newPage();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const inspect=()=>page.evaluate(()=>window.__uiHitDebug?.());
    const wait=(condition,value)=>page.waitForFunction(condition,value);
    const snapshot=()=>page.evaluate(key=>({store:localStorage.getItem(key),writes:window.activeSaveWrites}),saveKey);
    const raw=async()=>{
      const stored=JSON.parse((await snapshot()).store);
      return stored.active?.rawSave??stored.records[(await inspect()).saveKey]?.rawSave;
    };
    async function click(id) {
      await wait(id=>{const d=window.__uiHitDebug?.(); return d?.inputReady&&d.hits.some(hit=>hit.id===id&&!hit.disabled);},id);
      const {x,y,w,h}=(await inspect()).hits.find(hit=>hit.id===id).cssRect;
      await page.mouse.click(x+w/2,y+h/2);
    }
    const dialog=kind=>wait(kind=>window.__uiHitDebug?.().dialogKind===kind,kind);
    async function finishScene() {
      if((await inspect()).dialogKind!=='v04-scene') return;
      await wait(()=>window.__uiHitDebug?.().inputReady);
      await page.locator('#game').press('Escape');
      await wait(()=>window.__uiHitDebug?.().dialogKind!=='v04-scene');
    }
    const assertStored=async session=>assert.deepEqual(JSON.parse(await raw()),JSON.parse(session.raw).state);
    async function cold(session,complete=false) {
      const before=await snapshot();
      await page.reload();
      await click(complete?'preview-report':'preview-continue');
      await dialog(complete?'complete':null);
      assert.deepEqual(await snapshot(),{store:before.store,writes:0});
      await assertStored(session);
    }
    async function openAction(session,id) {
      const view=session.view(), action=view.actions.find(action=>action.id===id);
      assert(action?.enabled,id+' disabled in fixed consumer');
      if(action.type==='travel') {
        const edge=view.region.edges.find(edge=>edge.id===action.args.edgeId);
        await click('map:node:'+edge.to);
      } else {
        const hotspot=view.hotspots.find(point=>point.actions.includes(id));
        assert(hotspot,id+' no authored hotspot');
        if(action.type==='use') await click('item:'+action.args.instanceId);
        await click('scene:'+hotspot.id);
        if(action.type!=='use') {
          await click('radial:'+action.fieldChoice.category);
          await wait(id=>window.__uiHitDebug?.().hits.some(hit=>hit.actionId===id&&!hit.disabled),id);
          const option=(await inspect()).hits.find(hit=>hit.actionId===id&&!hit.disabled);
          await click(option.id);
        }
      }
      return action;
    }

    const bookmark=url+'?'+map.target.selector;
    await page.goto(bookmark);
    await click('preview-new');
    await dialog(null);
    const {seed}=JSON.parse(await raw());
    let run=await consumer.createRun(entry,seed);
    await assertStored(run);
    assert((await page.locator('#game').getAttribute('aria-label')).includes(run.view().publicTitle));
    const actions=new Map(Object.entries({...map.actions,...map.edges}).map(([key,value])=>[value.id,key]));
    let openingId, consentRevision, reviewedRevision, cancelled=false;
    const coldMilestones={};
    for(const [index,name] of plan.main.entries()) {
      const id=actions.get(name);
      const action=await openAction(run,id);
      if(id.startsWith('negotiate:')) openingId=id;
      if(action.fieldReturn) {
        await dialog('confirm');
        const before=await snapshot();
        await click('confirm-cancel');
        await dialog('field-choices');
        assert.deepEqual(await snapshot(),before);
        await wait(id=>window.__uiHitDebug?.().hits.some(hit=>hit.actionId===id&&!hit.disabled),id);
        const option=(await inspect()).hits.find(hit=>hit.actionId===id&&!hit.disabled);
        assert(option);
        await click(option.id);
        await dialog('confirm');
        await click('confirm-ok');
        cancelled=true;
      }
      const step=run.submit(buildV03Command(run.view(),action));
      assert(step.ok,name);
      run=step.session;
      await wait(revision=>window.__uiHitDebug?.().revision===revision,run.view().revision);
      await assertStored(run);
      await finishScene();
      if(plan.coldActions?.includes(name)) {
        await cold(run);
        coldMilestones[name]=run.view().revision;
      }
      if(index===plan.main.length-2) {
        consentRevision=run.view().revision;
        assert(run.view().consentReceipt?.consent);
        await cold(run);
        const before=await snapshot();
        const opening=run.reviewField().records.find(record=>record.action.id===openingId);
        assert(opening?.scene?.beats.length);
        await click('journal');
        await click('journal:field-records');
        await wait(id=>window.__uiHitDebug?.().hits.some(hit=>hit.actionId===id&&hit.kind==='field-record'),openingId);
        const option=(await inspect()).hits.find(hit=>hit.actionId===openingId);
        assert(option?.kind==='field-record');
        await click(option.id);
        await wait(()=>window.__uiHitDebug?.().scenePlayer?.isReplay===true);
        const reviewed=(await inspect()).scenePlayer;
        assert.deepEqual([reviewed.revision,reviewed.fullText],[opening.revision,opening.scene.beats[0].text]);
        reviewedRevision=reviewed.revision;
        await finishScene();
        await click('field:close');
        await click('modal-close');
        assert.deepEqual(await snapshot(),before);
      }
    }
    const {revision,elapsed,report}=run.view();
    assert.deepEqual([revision,elapsed,report.score],plan.result);
    await click('v03:finish-home');
    await wait(key=>JSON.parse(localStorage.getItem(key)).active===null,saveKey);
    await page.goto(bookmark);
    await cold(run,true);
    assert((await page.locator('#game').getAttribute('aria-label')).includes(run.view().publicTitle));
    assert.equal((await inspect()).settlementColumns.find(column=>column.id==='totalScore')?.numericValue,report.score);
    assert.deepEqual(errors,[]);
    return {caseId:entry.caseId,title:run.view().publicTitle,seed,result:plan.result,consentRevision,reviewedRevision,
      archiveSha256:sha256(await raw()),cancelled,...(plan.coldActions?{coldMilestones}:{})};
  } finally { await context.close(); }
}

export async function auditComparisons(output,playwright,{loadConsumers=pinnedConsumers,
  scenarios=map=>[[map.row,routes[map.row]]],candidateScope=false}={}) {
  const {chromium}=await import(pathToFileURL(resolve(playwright)));
  const {worldConsumer}=await loadConsumers();
  const temp=await mkdtemp(join(tmpdir(),'four-preview-'));
  let server, browser;
  try {
    const site=join(temp,'site');
    await cp(new URL('../dist',import.meta.url),site,{recursive:true,filter:path=>!basename(path).startsWith('._')});
    const entries=await file(join(output,'comparison-entry.json'));
    const manifest=await file(join(output,'manifest.json'));
    assert.equal(entries.length,candidateScope?0:manifest.length);
    const maps=new Map();
    for(const entry of manifest) {
      const bytes=await readFile(join(output,entry.path));
      assert.equal(sha256(bytes),entry.packSha256);
      await writeFile(join(site,entry.path),bytes,{flag:'wx'});
      const map=await file(join(output,'source-maps',entry.caseId+'.json'));
      maps.set(entry.caseId,map);
      if(candidateScope) {
        assert.equal(map.kind,'candidate-combination');
        assert.equal(map.sourceReference.officialEntry,false);
        const pack=JSON.parse(bytes);
        entries.push({id:entry.caseId,label:pack.publicTitle??pack.title,localPreview:true});
      }
    }
    await writeFile(join(site,'cases','catalog.json'),json(entries));
    server=createServer(async(req,res)=>{
      try {
        const pathname=new URL(req.url,'http://127.0.0.1').pathname;
        const path=resolve(site,'.'+(pathname==='/'?'/index.html':pathname));
        if(!path.startsWith(site+sep)) { res.writeHead(404).end(); return; }
        const bytes=await readFile(path);
        res.writeHead(200,{'Content-Type':types[extname(path)]??'application/octet-stream','Cache-Control':'no-store'}).end(bytes);
      } catch { res.writeHead(404).end(); }
    });
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    const url=`http://127.0.0.1:${server.address().port}/`;
    browser=await chromium.launch({headless:true,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
    const consumer=worldConsumer({manifest,readPack:path=>readFile(join(output,path))});
    const results=[];
    for(const entry of manifest) {
      const map=maps.get(entry.caseId);
      for(const [label,plan] of scenarios(map)) {
        const result=await play(browser,url,plan,entry,map,consumer);
        results.push(candidateScope?{scenario:label,...result}:result);
        process.stderr.write(`Chrome 完成 ${label}\n`);
      }
    }
    return {browser:browser.version(),completed:results.length,results};
  } finally {
    try { await browser?.close(); }
    finally {
      if(server?.listening) await new Promise(resolve=>server.close(resolve));
      await rm(temp,{recursive:true,force:true});
    }
  }
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const [output,playwright]=process.argv.slice(2);
  assert(output&&playwright,'Usage: four-regular-browser.mjs OUTPUT PLAYWRIGHT_MODULE');
  const audited=await auditComparisons(output,playwright);
  assert.equal(audited.completed,Object.keys(routes).length);
  process.stdout.write(json(audited));
}
