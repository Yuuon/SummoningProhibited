import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {cp,readFile,writeFile} from 'node:fs/promises';
import {extname,join,resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {buildV03Command} from '../dist/v03-adapter.mjs';
import {json,sha256} from '../tools/story-migration/producer.mjs';

const saveKey='summoning-prohibited:single-run:1';
const types={'.html':'text/html; charset=utf-8','.mjs':'text/javascript','.json':'application/json',
  '.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};

async function play(browser,url,plan,entry,map,consumer) {
  const context=await browser.newContext({viewport:{width:1440,height:810},serviceWorkers:'block'});
  try {
    await context.addInitScript(key=>{
      const set=Storage.prototype.setItem;
      window.comparisonWrites=0;
      Storage.prototype.setItem=function(name,value) {
        set.call(this,name,value);
        if(name===key) window.comparisonWrites++;
      };
    },saveKey);
    const page=await context.newPage(), errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const debug=()=>page.evaluate(()=>window.__uiHitDebug?.());
    const snapshot=()=>page.evaluate(key=>({store:localStorage.getItem(key),writes:window.comparisonWrites}),saveKey);
    const dialog=kind=>page.waitForFunction(kind=>window.__uiHitDebug?.().dialogKind===kind,kind);
    async function click(id) {
      await page.waitForFunction(id=>{const v=window.__uiHitDebug?.(); return v?.inputReady&&v.hits.some(hit=>hit.id===id&&!hit.disabled);},id);
      const {x,y,w,h}=(await debug()).hits.find(hit=>hit.id===id).cssRect;
      await page.mouse.click(x+w/2,y+h/2);
    }
    async function clickAction(id) {
      await page.waitForFunction(id=>window.__uiHitDebug?.().hits.some(hit=>hit.actionId===id&&!hit.disabled),id);
      await click((await debug()).hits.find(hit=>hit.actionId===id&&!hit.disabled).id);
    }
    const caseKey='summoning-prototype-runtime:catalog:'+entry.caseId;
    async function raw(archive=false) {
      const stored=JSON.parse((await snapshot()).store);
      if(!archive) return stored.active.rawSave;
      assert.equal(stored.active,null);
      assert.deepEqual(Object.keys(stored.records),[caseKey]);
      return stored.records[caseKey].rawSave;
    }
    const assertStored=async(run,archive)=>assert.deepEqual(JSON.parse(await raw(archive)),JSON.parse(run.raw).state);
    async function cold(run,archive=false) {
      const before=await snapshot();
      await page.reload();
      await click(archive?'preview-report':'preview-continue');
      await dialog(archive?'complete':null);
      assert.deepEqual(await snapshot(),{store:before.store,writes:0});
      await assertStored(run,archive);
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
    let coldCheckpoint,coldConsent,cancelled=false,scenes=0;
    for(const name of plan.main) {
      const id=actions.get(name), view=run.view();
      const action=view.actions.find(action=>action.id===id);
      assert(action?.enabled,name);
      if(action.type==='travel') {
        const edge=view.region.edges.find(edge=>edge.id===action.args.edgeId);
        await click('map:node:'+edge.to);
      } else {
        const hotspot=view.hotspots.find(point=>point.actions.includes(id));
        assert(hotspot,name);
        await click('scene:'+hotspot.id);
        await click('radial:'+action.fieldChoice.category);
        await clickAction(id);
      }
      if(action.fieldReturn) {
        await dialog('confirm');
        const before=await snapshot();
        await click('confirm-cancel');
        await dialog('field-choices');
        assert.deepEqual(await snapshot(),before);
        await clickAction(id);
        await dialog('confirm');
        await click('confirm-ok');
        cancelled=true;
      }
      const dispatched=run.submit(buildV03Command(view,action));
      assert(dispatched.ok,name);
      run=dispatched.session;
      const revision=run.view().revision;
      await page.waitForFunction(revision=>window.__uiHitDebug?.().revision===revision,revision);
      await assertStored(run);
      if(dispatched.scene) {
        await page.waitForFunction(revision=>{const d=window.__uiHitDebug?.(); return d?.inputReady&&d.scenePlayer?.revision===revision;},revision);
        const shown=(await debug()).scenePlayer, beat=dispatched.scene.beats[0];
        assert.deepEqual([shown.fullText,shown.speakerId,shown.mode],[beat.text,beat.speakerId,beat.mode],name);
        scenes++;
        await page.locator('#game').press('Escape');
        await page.waitForFunction(()=>window.__uiHitDebug?.().dialogKind!=='v04-scene');
      }
      if(name===plan.checkpoint) {
        await cold(run);
        coldCheckpoint=revision;
      }
      if(view.phase==='explore'&&!view.consentReceipt&&run.view().consentReceipt) {
        await cold(run);
        coldConsent=revision;
      }
    }
    const {revision,elapsed,report,publicTitle}=run.view();
    assert.deepEqual([revision,elapsed,report.score],plan.result);
    assert(coldCheckpoint&&coldConsent&&cancelled);
    await click('v03:finish-home');
    await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).active===null,saveKey);
    await page.waitForURL(new URL('#trials',url).href);
    await page.goto(bookmark);
    await cold(run,true);
    assert((await page.locator('#game').getAttribute('aria-label')).includes(publicTitle));
    assert.equal((await debug()).settlementColumns.find(column=>column.id==='totalScore')?.numericValue,report.score);
    assert.deepEqual(errors,[]);
    return {row:plan.row,title:publicTitle,seed,result:plan.result,coldCheckpoint,coldConsent,scenes,
      cancelled,archiveSha256:sha256(await raw(true))};
  } finally { await context.close(); }
}

export async function browserAudit(playwright,dist,output,manifest,entries,plans,worldConsumer) {
  const {chromium}=await import(pathToFileURL(playwright));
  const site=join(dist,'..','local-preview');
  await cp(dist,site,{recursive:true});
  for(const entry of manifest) await cp(join(output,entry.path),join(site,entry.path),{force:false,errorOnExist:true});
  await writeFile(join(site,'cases','catalog.json'),json(entries));
  const server=createServer(async(req,res)=>{
    try {
      const pathname=new URL(req.url,'http://127.0.0.1').pathname;
      const path=resolve(site,'.'+(pathname==='/'?'/index.html':pathname));
      if(!path.startsWith(site+sep)) { res.writeHead(404).end(); return; }
      const bytes=await readFile(path);
      res.writeHead(200,{'Content-Type':types[extname(path)]??'application/octet-stream','Cache-Control':'no-store'}).end(bytes);
    } catch { res.writeHead(404).end(); }
  });
  let browser;
  try {
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    const url=`http://127.0.0.1:${server.address().port}/`;
    browser=await chromium.launch({headless:true,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
    const consumer=worldConsumer({manifest,readPack:path=>readFile(join(output,path))});
    const results=[];
    for(const [index,plan] of plans.entries()) {
      const entry=manifest[index];
      const map=JSON.parse(await readFile(join(output,'source-maps',entry.caseId+'.json')));
      results.push(await play(browser,url,plan,entry,map,consumer));
      process.stderr.write(`Chromium 完成 ${plan.row}\n`);
    }
    return {version:browser.version(),results};
  } finally {
    try { await browser?.close(); }
    finally { if(server.listening) await new Promise(resolve=>server.close(resolve)); }
  }
}
