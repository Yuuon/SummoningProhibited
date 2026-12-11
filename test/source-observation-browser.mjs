import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {serveIsolatedLegacy} from '../tools/isolated-legacy/serve.mjs';
import {createFixedCaseConsumer} from '../tools/fixed-case/consumer.mjs';

const [build,playwright,executablePath] = process.argv.slice(2);
assert(executablePath,'Usage: source-observation-browser.mjs BUILD PLAYWRIGHT_CORE CHROMIUM');
const {chromium} = await import(pathToFileURL(resolve(playwright)));
const {slotKey} = await import(pathToFileURL(resolve(build,'tools/isolated-legacy/slots.mjs')));
const root = join(build,'source-observation');
const readPack = path=>readFile(join(root,path));
const {rows} = JSON.parse(await readPack('catalog.json'));
const manifest = JSON.parse(await readPack('manifest.json'));
const oracle = createFixedCaseConsumer({manifest,readPack});
const profile = await mkdtemp(join(tmpdir(),'source-observation-chromium.'));
let context, server;
try {
  const running = await serveIsolatedLegacy(build,0);
  server = running.server;
  context = await chromium.launchPersistentContext(profile,{executablePath,headless:true,chromiumSandbox:true,serviceWorkers:'block',
    viewport:{width:1440,height:1000},timeout:0,args:['--enable-unsafe-swiftshader','--disable-background-networking']});
  context.setDefaultTimeout(0);
  context.setDefaultNavigationTimeout(0);
  await context.addInitScript(()=>{
    const setItem = Storage.prototype.setItem;
    let writes = 0;
    Storage.prototype.setItem = function(key,value) {
      setItem.call(this,key,value);
      if (key.startsWith('summoning-source-observation:')) writes++;
    };
    Object.defineProperty(window,'observationWrites',{get:()=>writes});
  });
  const errors = [];
  const browser = context.browser()?.version() ?? await context.pages()[0].evaluate(()=>navigator.userAgent);
  const evidence = [];

  async function open(row) {
    const page = await context.newPage();
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(running.url+'?row='+row.rowId);
    await page.locator('#case-row:enabled').waitFor();
    assert.deepEqual(await page.locator('#case-row option').evaluateAll(options=>
      options.map(option=>option.value).filter(Boolean)),rows.map(entry=>entry.rowId));
    return page;
  }
  async function waitProgress(page,revision) {
    await page.waitForFunction(expected=>Boolean(document.querySelector('#message').dataset.code) ||
      document.querySelector('#progress').dataset.revision===String(expected),revision);
    assert.equal(await page.locator('#message').getAttribute('data-code'),'');
  }
  async function clickBoard(page,raw) {
    const offset = await page.evaluate(async raw=>{
      const {SCENE,SAFE_SCENE} = await import('/dist/hud-gl.mjs');
      const {hotspots} = await import('/dist/scene-gl.mjs');
      const {adaptRuntimeView} = await import('/dist/v04-route.mjs');
      const point = hotspots(SAFE_SCENE,adaptRuntimeView(raw)).find(entry=>entry.id==='board');
      const rect = point?.hitRects?.[0] ?? point;
      if (!rect) throw new Error('Board has no canvas bounds');
      const canvas = document.querySelector('#game').getBoundingClientRect();
      return {x:(rect.x+rect.w/2)*canvas.width/SCENE.w,y:(rect.y+rect.h/2)*canvas.height/SCENE.h};
    },raw);
    await page.locator('#game').click({position:offset});
    assert.equal(await page.locator('#target').inputValue(),'board');
    await page.locator('#target-actions [data-action="observe:board"]').click();
  }
  const stored = (page,row)=>page.evaluate(key=>[localStorage.getItem(key),window.observationWrites],slotKey(row));
  for (const row of rows) {
    const {record,site,object} = JSON.parse(await readPack(manifest.find(entry=>entry.caseId===row.binding.caseId).path));
    const initial = await oracle.createRun(row.binding,7);
    let page = await open(row);
    await page.locator('#start').click();
    await waitProgress(page,0);
    assert.equal(await page.locator('#progress').innerText(),site.label);
    assert.deepEqual(await stored(page,row),[initial.raw,1]);
    await page.locator('#journal').click();
    assert.equal(await page.locator('#review-content').innerText(),'暂无已取得的材料。');
    await page.locator('#review button').click();
    await page.locator('#start').click();
    await page.locator('#confirm [value=cancel]').click();
    assert.deepEqual(await stored(page,row),[initial.raw,1]);
    await page.reload();
    await page.locator('#resume').click();
    await waitProgress(page,0);
    assert.deepEqual(await stored(page,row),[initial.raw,0]);
    await page.locator('#journal').click();
    assert.equal(await page.locator('#review-content').innerText(),'暂无已取得的材料。');
    await page.locator('#review button').click();

    const {id:actionId,type,args} = initial.view().actions[0];
    const executed = initial.submit({actionId,type,args,revision:0});
    assert(executed.ok);
    await clickBoard(page,initial.view());
    await waitProgress(page,1);
    assert.deepEqual(await stored(page,row),[executed.session.raw,1]);
    await page.close();

    page = await open(row);
    await page.locator('#resume').click();
    await waitProgress(page,1);
    assert.deepEqual(await stored(page,row),[executed.session.raw,0]);
    await page.locator('#journal').click();
    assert.equal(await page.locator('#review-content details').count(),1);
    await page.locator('#review-content summary').click();
    assert.deepEqual(await page.locator('#review-content details p').allTextContents(),
      [record.text,`${site.label} · ${object.label} · 修订 1`]);
    await page.locator('#review button').click();
    await clickBoard(page,initial.view());
    assert.equal(await page.locator('#review-content').innerText(),record.text);
    assert.deepEqual(await stored(page,row),[executed.session.raw,0]);
    await page.close();
    evidence.push({rowId:row.rowId,packSha256:row.binding.packSha256,revision:1,canvas:true,closedPageColdRead:true,
      observedWrites:1,reviewWrites:0});
  }
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({browser,rows:evidence}));
} finally {
  try { await context?.close(); }
  finally {
    try { if (server) await new Promise(resolve=>server.close(resolve)); }
    finally { await rm(profile,{recursive:true,force:true}); }
  }
}
