import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createFixedCaseConsumer} from '../tools/fixed-case/consumer.mjs';
import {openBatch,candidateReadme} from '../tools/legacy-batch/sources.mjs';
import {firstWitnessAction} from '../tools/legacy-batch/discover.mjs';
import {commandFor} from '../tools/legacy-batch/observations.mjs';
import {json,sha256} from '../tools/story-migration/producer.mjs';
import {serveIsolatedLegacy} from '../tools/isolated-legacy/serve.mjs';
import {slotKey} from '../tools/isolated-legacy/slots.mjs';
import {catalogSha256,manifestSha256,sourceIndexSha256,readerCommit} from '../tools/isolated-legacy/pins.mjs';

const seed = 7;
const essential = {
  'pursuit.r08':[
    {ids:'do-id-a do-invite go-0-1 do-id-b identify open do-silent do-verify agree send',ending:'agree',result:[9,104]},
  ],
  'royal-mandate.r10':[
    {ids:'go-0-1 do-id-a go-1-0 do-id-b go-0-2 identify open go-2-1 do-truth go-1-2 do-safe agree send',ending:'agree',result:[12,98]},
    {ids:'go-0-1 do-id-a go-1-0 do-id-b go-0-2 identify open do-fake do-safe accept send',ending:'accept',result:[10,82]},
  ],
  'war.r07':[
    {ids:'do-id-a pickup-receipt go-0-1 do-id-b go-1-2 identify open do-instructor do-helper do-receipt do-withdraw go-2-0 go-0-2 do-reason agree send',
      ending:'agree',result:[15,92]},
    {ids:'do-id-a go-0-1 do-id-b go-1-2 identify open do-doctor accept send',ending:'accept',result:[8,86]},
  ],
};

async function audit(directory,storyRoot,playwrightPath,saveProtectionOnly) {
  const root = join(directory,'legacy');
  const read = async (path,digest) => {
    const bytes = await readFile(join(root,path));
    assert.equal(sha256(bytes),digest,path);
    return JSON.parse(bytes);
  };
  const manifest = await read('manifest.json',manifestSha256);
  const sourceIndex = await read('source-index.json',sourceIndexSha256);
  const catalog = await read('catalog.json',catalogSha256);
  const batch = await openBatch(manifest,sourceIndex,root);
  const rows = new Map(catalog.rows.map(row => [row.rowId,row]));
  const story = await readFile(join(storyRoot,candidateReadme),'utf8');
  assert.equal(sha256(story),sourceIndex.recordSha256[candidateReadme]);
  const oracle = createFixedCaseConsumer({manifest,readPack:batch.readPack});
  const {chromium} = await import(pathToFileURL(resolve(playwrightPath)));
  const profile = await mkdtemp(join(tmpdir(),'legacy-isolated-browser-'));
  let context, server;
  try {
    const running = await serveIsolatedLegacy(directory,0);
    server = running.server;
    const {url} = running;
    const packPath = rowId => '/legacy/'+batch.rows.find(row => row.rowId === rowId).binding.path;
    context = await chromium.launchPersistentContext(profile,{
      headless:true,chromiumSandbox:true,serviceWorkers:'block',viewport:{width:1440,height:1000},
      args:['--enable-unsafe-swiftshader'],
    });
    await context.addInitScript(() => {
      const original = crypto.getRandomValues.bind(crypto);
      Object.defineProperty(crypto,'getRandomValues',{value(array) {
        if (array instanceof Uint32Array && array.length === 1) { array[0] = 7; return array; }
        return original(array);
      }});
    });
    const page = context.pages()[0];
    const cdp = await context.newCDPSession(page);
    const browser = (await cdp.send('Browser.getVersion')).product;
    const requests = [], pageErrors = [];
    context.on('request',request => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith('/legacy/candidate-data/')) requests.push(path);
    });
    const observePage = page => page.on('pageerror',error => pageErrors.push(error.message));
    observePage(page);
    const save = (page,id) => page.evaluate(key => localStorage.getItem(key),slotKey(rows.get(id)));
    const put = (page,id,value) => page.evaluate(({key,value}) => localStorage.setItem(key,value),
      {key:slotKey(rows.get(id)),value});
    const progress = page => page.locator('#progress').evaluate(node => ({...node.dataset}));
    const code = page => page.locator('#message').getAttribute('data-code');
    async function waitFor(page,revision,error = '') {
      await page.waitForFunction(({revision,error}) => {
        const current = document.querySelector('#progress').dataset.revision;
        const status = document.querySelector('#message').dataset.code;
        return error ? Boolean(status) : Boolean(status) || current === String(revision);
      },{revision,error});
      assert.equal(await code(page),error,await page.locator('#message').innerText());
    }
    async function confirmIfAsked(page) {
      const confirm = page.locator('#confirm');
      if (await confirm.evaluate(node => node.open)) await confirm.locator('[value="confirm"]').click();
    }
    async function published(page,id,expected) {
      const view = expected.view();
      assert.deepEqual(await progress(page),{
        caseId:view.caseId,configId:view.configId,position:view.position,revision:String(view.revision),
        elapsed:String(view.elapsed),phase:view.phase,packVersion:expected.binding.packVersion,
      },id);
      const actual = await save(page,id);
      assert.equal(actual,expected.raw,id+' persisted raw');
      const parsed = JSON.parse(actual);
      assert.deepEqual(parsed.binding,rows.get(id).binding);
      assert.equal(parsed.state.version,rows.get(id).binding.packVersion);
    }
    async function enter(page,id) {
      const before = await save(page,id), reads = requests.length;
      await page.selectOption('#case-row',id);
      assert.equal(await save(page,id),before,id+' changed save on selection');
      assert.equal(requests.length,reads,id+' fetched a pack on selection');
      const expected = await oracle.createRun(rows.get(id).binding,seed);
      await page.click('#start');
      if (before !== null) await page.locator('#confirm:modal [value="confirm"]').click();
      await waitFor(page,0);
      assert.deepEqual(requests.slice(reads),[packPath(id)],id+' lazy opening');
      await published(page,id,expected);
      return expected;
    }
    async function reopen(page,id,expected) {
      const reads = requests.length;
      await page.reload();
      await page.locator('#resume:enabled').waitFor();
      assert.equal(await save(page,id),expected.raw);
      assert.equal(requests.length,reads,id+' fetched before resume');
      await page.click('#resume');
      await waitFor(page,expected.view().revision);
      assert.deepEqual(requests.slice(reads),[packPath(id)],id+' lazy cold read');
      await published(page,id,expected);
    }

    async function press(page,expected,actionId,useCanvas = false,confirmValue = 'confirm') {
      const raw = expected.view();
      const action = raw.actions.find(action => action.id === actionId);
      assert(action?.enabled,actionId+' absent from B1 public view');
      const hotspot = raw.hotspots.find(point => point.actions.includes(actionId));
      assert(hotspot,actionId+' has no authored hotspot');
      if (action.type === 'use') await page.selectOption('#items',action.args.instanceId);
      if (useCanvas) {
        await page.locator('#game').scrollIntoViewIfNeeded();
        const click = await page.evaluate(async({raw,hotspotId}) => {
          const [{hotspots,pointInHotspot},{SAFE_SCENE,SCENE},{adaptRuntimeView}] = await Promise.all([
            import('/dist/scene-gl.mjs'),import('/dist/hud-gl.mjs'),import('/dist/v04-route.mjs'),
          ]);
          const tool = document.querySelector('#items').value;
          const points = hotspots(SAFE_SCENE,adaptRuntimeView(raw,{lowDifficultyHints:false}),tool);
          const target = points.find(point => point.id === hotspotId);
          if (!target) return null;
          for (const rect of target.hitRects) {
            for (const xPct of [.5,.2,.8]) for (const yPct of [.5,.2,.8]) {
              const point = {x:rect.x+rect.w*xPct,y:rect.y+rect.h*yPct};
              if (points.find(entry => pointInHotspot(entry,point))?.id !== hotspotId) continue;
              const bounds = document.querySelector('#game').getBoundingClientRect();
              return {x:bounds.left+point.x*bounds.width/SCENE.w,y:bounds.top+point.y*bounds.height/SCENE.h};
            }
          }
          return null;
        },{raw,hotspotId:hotspot.id});
        assert(click,actionId+' has no selectable canvas hotspot');
        await page.mouse.click(click.x,click.y);
        assert.equal(await page.locator('#target').inputValue(),hotspot.id,actionId+' canvas hit');
      } else await page.selectOption('#target',hotspot.id);
      const button = page.locator(`#target-actions button[data-action=${JSON.stringify(actionId)}]`);
      assert.equal(await button.count(),1,actionId+' is not listed for target '+hotspot.id);
      assert(await button.isEnabled(),actionId+' is not enabled in the UI');
      await button.click();
      if (confirmValue === 'cancel') await page.locator('#confirm [value="cancel"]').click();
      else await confirmIfAsked(page);
      return commandFor(raw,action);
    }
    async function advance(page,id,expected,actionId,useCanvas = false) {
      const command = await press(page,expected,actionId,useCanvas);
      const result = expected.submit(command);
      assert(result.ok,actionId+' rejected by B1');
      assert.notEqual(result.session.view().phase,'failed');
      await waitFor(page,result.session.view().revision);
      await published(page,id,result.session);
      return result.session;
    }

    await page.goto(url);
    await page.locator('#case-row:enabled').waitFor();
    const selectableRows = await page.locator('#case-row option:not([value=""])').count();
    assert.equal(selectableRows,106);
    assert.equal(requests.length,0,'catalog fetched pack bytes up front');
    assert.equal(await page.evaluate(() => localStorage.length),0);
    const officialKey = 'summoning-prohibited:single-run:1';
    await page.evaluate(key => localStorage.setItem(key,'untouched isolated-test sentinel'),officialKey);

    if (saveProtectionOnly) {
      const id = 'lost.r05', row = batch.rows.find(row => row.rowId === id);
      const snapshot = page => page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
      const restart = async () => {
        await page.click('#start');
        await page.locator('#confirm:modal [value="confirm"]').click();
      };
      const rejectReplacement = async (caseName,expectedCode,packReads) => {
        await page.reload();
        const keysAndBytes = await snapshot(page), bookmark = page.url(), reads = requests.length;
        assert.deepEqual(await progress(page),{});
        for (const operation of ['resume','restart']) {
          if (operation === 'resume') await page.click('#resume');
          else await restart();
          await page.locator('#start:enabled').waitFor();
          assert.equal(await code(page),expectedCode,`${caseName}: ${operation}`);
          assert.deepEqual(await snapshot(page),keysAndBytes,`${caseName}: ${operation} changed stored bytes or keys`);
          assert.equal(page.url(),bookmark);
          assert.equal(await page.locator('#case-row').inputValue(),id);
          assert.deepEqual(await progress(page),{});
        }
        assert.deepEqual(requests.slice(reads),Array(packReads).fill(packPath(id)));
        return {case:caseName,code:expectedCode,rawSha256:sha256(keysAndBytes[slotKey(rows.get(id))]),packReads,
          resumeAndRestartUnchanged:true};
      };

      assert.equal(await save(page,id),null);
      const opening = await enter(page,id);
      const first = firstWitnessAction(row,opening,story);
      assert(first,id+' no B1 witness opening');
      const revisionOne = await advance(page,id,opening,first.id);
      assert.equal(revisionOne.view().revision,1);
      await reopen(page,id,revisionOne);

      const rejections = [];
      for (const [field,replacement] of Object.entries({readerVersion:'2',
        packSha256:(row.binding.packSha256[0] === '0' ? '1' : '0')+row.binding.packSha256.slice(1)})) {
        const tampered = JSON.parse(revisionOne.raw);
        tampered.binding[field] = replacement;
        await put(page,id,JSON.stringify(tampered));
        rejections.push(await rejectReplacement(field,'slot-binding-mismatch',0));
      }
      const invalid = JSON.parse(revisionOne.raw);
      invalid.state.elapsed += 1;
      await put(page,id,JSON.stringify(invalid));
      rejections.push(await rejectReplacement('invalid-replay-state','invalid-save-state',2));

      await put(page,id,revisionOne.raw);
      const selected = new URL(packPath(id),url).href;
      await page.route(selected,async route => {
        const response = await route.fetch();
        await route.fulfill({response,body:Buffer.concat([await response.body(),Buffer.from(' ')])});
      });
      rejections.push(await rejectReplacement('one-byte-pack-change','pack-digest-mismatch',2));
      await page.unroute(selected);

      const secondPage = await context.newPage();
      observePage(secondPage);
      await secondPage.goto(page.url());
      await secondPage.click('#resume');
      await waitFor(secondPage,1);
      await page.click('#start');
      await page.locator('#confirm:modal').waitFor();
      const next = revisionOne.view().actions.find(action => action.enabled);
      assert(next,'expected an executable action after the opening witness');
      const winner = await advance(secondPage,id,revisionOne,next.id);
      const winningStorage = await snapshot(page);
      await page.locator('#confirm [value="confirm"]').click();
      await waitFor(page,0,'stale-save');
      assert.deepEqual(await snapshot(page),winningStorage);
      assert.deepEqual(await progress(page),{});
      await secondPage.close();
      rejections.push({case:'stale-restart-confirmation',code:'stale-save',winningRawSha256:sha256(winner.raw)});

      await reopen(page,id,winner);
      const reads = requests.length;
      await restart();
      await waitFor(page,0);
      await published(page,id,opening);
      assert.deepEqual(requests.slice(reads),[packPath(id),packPath(id)],'restart cold-loads before creating a run');
      await reopen(page,id,opening);
      assert.deepEqual(await snapshot(page),{[officialKey]:'untouched isolated-test sentinel',[slotKey(rows.get(id))]:opening.raw});
      assert.deepEqual(pageErrors,[]);
      return {browser,selectableRows,testedRows:[id],emptyStartRevision:0,validColdResumeRevision:1,
        resumedAfterStaleRevision:winner.view().revision,validRestartRevision:0,rejections};
    }

    const entered = [], resumed = [], openings = [];
    for (const row of batch.rows) {
      const id = row.rowId;
      let run = await enter(page,id);
      entered.push(id);
      const first = firstWitnessAction(row,run,story);
      assert(first,id+' no B1 witness opening');
      run = await advance(page,id,run,first.id);
      await reopen(page,id,run);
      resumed.push(id);
      openings.push({rowId:id,...first,position:run.view().position,revision:run.view().revision,rawSha256:sha256(run.raw)});
      if (resumed.length % 25 === 0 || resumed.length === batch.rows.length) {
        process.stderr.write(`浏览器已进入并冷续 ${resumed.length}/${batch.rows.length} 行\n`);
      }
    }
    assert.equal(new Set(requests).size,106);

    const completed = [];
    for (const [id,routes] of Object.entries(essential)) {
      for (const {ids,ending,result} of routes) {
        let run = await enter(page,id);
        const checkpoints = {};
        for (const action of ids.split(' ')) {
          if (action === ending) {
            assert.equal(run.view().report,null);
            assert.equal(run.view().confrontation.exchange,null);
            assert(!run.view().actions.some(choice => choice.id === 'send' && choice.enabled));
            await reopen(page,id,run);
            checkpoints.beforeConsent = {revision:run.view().revision,rawSha256:sha256(run.raw)};
          }
          const previous = run;
          if (id === 'pursuit.r08' && action === 'send') {
            await press(page,run,action,true,'cancel');
            await published(page,id,run);
            checkpoints.cancelledReturn = {revision:run.view().revision,rawSha256:sha256(run.raw)};
          }
          run = await advance(page,id,run,action,true);
          if (action === ending) {
            assert.equal(run.view().report,null);
            assert.deepEqual([run.view().confrontation.exchange.offerId,run.view().confrontation.exchange.consent],[ending,true]);
            await reopen(page,id,run);
            checkpoints.afterConsent = {revision:run.view().revision,rawSha256:sha256(run.raw)};
          }
          if (action === 'pickup-receipt' || action === 'do-receipt') {
            const item = run.view().box.items.find(item => item.instanceId === 'original');
            assert(item);
            assert.equal(item.usesLeft,null);
            if (action === 'do-receipt') {
              assert(previous.view().box.items.some(item => item.instanceId === 'original'));
              assert(run.view().evidence.some(fact => fact.id === 'receipt'));
              checkpoints.item = {instanceId:item.instanceId,usesLeft:item.usesLeft,target:'subject',fact:'receipt'};
            }
          }
          if (action === 'do-withdraw') {
            assert.deepEqual(previous.view().sceneActors.map(actor => actor.id).sort(),['helper','instructor']);
            assert.deepEqual(run.view().sceneActors,[]);
          }
          if (checkpoints.item && action === 'go-2-0') {
            assert.deepEqual(run.view().sceneActors.map(actor => actor.id).sort(),['helper','instructor']);
            checkpoints.actors = {position:run.view().position,ids:run.view().sceneActors.map(actor => actor.id)};
          }
          if (action === 'send') assert.equal(run.view().elapsed,previous.view().elapsed);
        }
        const view = run.view();
        assert.equal(view.phase,'complete');
        assert.equal(view.report.endingId,ending);
        const score = view.report.score ?? view.report.breakdown.total;
        assert.deepEqual([view.elapsed,score],result,id+' outcome');
        await reopen(page,id,run);
        completed.push({rowId:id,caseId:view.caseId,ending,revision:view.revision,elapsed:view.elapsed,score,checkpoints});
      }
    }

    const rejections = await faults({page,context,url,packPath,save,put,waitFor,published,press,oracle,rows,requests,observePage});
    assert.equal(await page.evaluate(key => localStorage.getItem(key),officialKey),'untouched isolated-test sentinel');
    assert.deepEqual((await page.evaluate(() => Object.keys(localStorage))).sort(),
      [officialKey,...[...rows.values()].map(slotKey)].sort());
    assert.deepEqual(pageErrors,[]);
    return {
      browser,selectableRows,browserEnteredRows:entered.length,browserColdResumedRows:resumed.length,
      browserCompletedRoutes:completed.length,browserCompletedRows:new Set(completed.map(row => row.rowId)).size,
      browserVerification:{packFetchesBeforeSelection:0,distinctPackPaths:106,openings,completed,rejections},
      legacyCli:{commit:'b086b9a15b3b157420c39d7ab99264b1e68eb1b9',readerCommit,rows:106,trajectories:515,
        actions:1263,edges:566,agreements:111,
        witnessesSha256:'49cb5ef8025b58c1afc4e10764fa35df58e3ba0ffd4518b1ff5750ddd35ee740',
        coverageSha256:'7c7cdbdecc5a5844df812a8844f97ac164c007bfb9a36e50df22949db1ead60e'},
      world:{reviewedBaseline:19,denominator:130,addedByThisRun:0},catalogSha256,manifestSha256,sourceIndexSha256,
    };
  } finally {
    try { await context?.close(); }
    finally {
      if (server) await new Promise(resolve => server.close(resolve));
      await rm(profile,{recursive:true,force:true});
    }
  }
}

async function faults({page,context,url,packPath,save,put,waitFor,published,press,oracle,rows,requests,observePage}) {
  const results = [];
  const id = 'pursuit.r08', other = 'lost.r05';
  const original = await save(page,id);
  const otherRaw = await save(page,other);
  const selected = new URL(packPath(id),url).href;
  const currentUrl = new URL(url);
  currentUrl.searchParams.set('row',id);

  const damaged = async route => {
    const response = await route.fetch();
    const bytes = await response.body();
    await route.fulfill({response,body:Buffer.concat([bytes,Buffer.from(' ')])});
  };
  await page.route(selected,damaged);
  await page.goto(currentUrl.href);
  await page.click('#resume');
  await waitFor(page,0,'pack-digest-mismatch');
  await page.click('#start');
  await page.locator('#confirm [value="confirm"]').click();
  await waitFor(page,0,'pack-digest-mismatch');
  assert.equal(await save(page,id),original);
  assert.equal(await save(page,other),otherRaw);
  await page.unroute(selected,damaged);
  results.push({case:'one-byte-pack-change',code:'pack-digest-mismatch',resumeAndStartUnchanged:true});

  await page.route(selected,route => route.fulfill({status:404,body:''}));
  await page.reload();
  await page.click('#resume');
  await waitFor(page,0,'pack-not-found');
  assert.equal(await save(page,id),original);
  await page.unroute(selected);
  results.push({case:'missing-pack',code:'pack-not-found',rawUnchanged:true});

  for (const index of ['manifest.json','source-index.json']) {
    const indexUrl = new URL(index,url).href;
    await page.route(indexUrl,damaged);
    await page.reload();
    const beforeIndexFailure = requests.length;
    await page.click('#resume');
    await waitFor(page,0,'index-digest-mismatch');
    assert.equal(requests.length,beforeIndexFailure,'index failure reached pack loading');
    assert.equal(await save(page,id),original);
    await page.unroute(indexUrl);
    results.push({case:index+'-change',code:'index-digest-mismatch',rawUnchanged:true});
  }

  const filed = await oracle.loadSave(original);
  await page.click('#resume');
  await waitFor(page,filed.view().revision);
  await page.click('#journal');
  const recorded = filed.reviewField().records.find(record => !record.acquired.length && record.scene);
  assert(recorded,'known pursuit route has no reviewable interaction');
  await page.getByRole('button',{name:'回顾 · '+recorded.action.label,exact:true}).click();
  for (const beat of filed.review(recorded.revision).beats) {
    assert((await page.locator('#review-content').innerText()).includes(beat.text));
  }
  await page.locator('#review button').last().click();
  assert.equal(await save(page,id),original);
  results.push({case:'dialogue-review',revision:recorded.revision,rawUnchanged:true});

  await page.selectOption('#case-row',other);
  await put(page,other,original);
  const beforeCross = requests.length;
  await page.click('#resume');
  await waitFor(page,0,'slot-binding-mismatch');
  assert.equal(requests.length,beforeCross,'cross-row save reached pack loading');
  assert.equal(await save(page,other),original);
  assert.equal(await save(page,id),original);
  await put(page,other,otherRaw);
  results.push({case:'cross-row-save',code:'slot-binding-mismatch',rawUnchanged:true});

  const badReader = JSON.parse(otherRaw);
  badReader.binding.readerVersion = '2';
  const badReaderRaw = JSON.stringify(badReader);
  await put(page,other,badReaderRaw);
  await page.click('#resume');
  await waitFor(page,0,'slot-binding-mismatch');
  assert.equal(await save(page,other),badReaderRaw);
  assert.equal(requests.length,beforeCross,'unknown reader reached pack loading');
  await put(page,other,otherRaw);
  results.push({case:'unknown-reader-archive',code:'slot-binding-mismatch',rawUnchanged:true});

  let expected = await oracle.loadSave(otherRaw);
  await page.click('#resume');
  await waitFor(page,expected.view().revision);

  const secondPage = await context.newPage();
  observePage(secondPage);
  const otherUrl = new URL(url);
  otherUrl.searchParams.set('row',other);
  await secondPage.goto(otherUrl.href);
  await secondPage.click('#resume');
  await waitFor(secondPage,expected.view().revision);
  const action = expected.view().actions.find(action => action.enabled);
  assert(action,'expected an executable action after the opening witness');
  const command = await press(page,expected,action.id);
  const committed = expected.submit(command);
  assert(committed.ok);
  await waitFor(page,committed.session.view().revision);
  await press(secondPage,expected,action.id);
  await waitFor(secondPage,expected.view().revision,'stale-save');
  assert.equal((await secondPage.locator('#progress').getAttribute('data-revision')),String(expected.view().revision));
  assert.equal(await save(secondPage,other),committed.session.raw);
  await secondPage.close();
  results.push({case:'stale-tab',code:'stale-save',winningRawUnchanged:true});

  expected = committed.session;
  const next = expected.view().actions.find(action => action.enabled);
  assert(next,'expected a writable action for the storage failure test');
  await page.evaluate(key => {
    const normal = Storage.prototype.setItem;
    window.restoreCatalogStorage = () => { Storage.prototype.setItem = normal; delete window.restoreCatalogStorage; };
    Storage.prototype.setItem = function(name,value) {
      if (name === key) throw new DOMException('Test write failure','QuotaExceededError');
      return normal.call(this,name,value);
    };
  },slotKey(rows.get(other)));
  try {
    await press(page,expected,next.id);
    await waitFor(page,expected.view().revision,'QuotaExceededError');
    await published(page,other,expected);
  } finally {
    await page.evaluate(() => window.restoreCatalogStorage());
  }
  results.push({case:'storage-write-failure',code:'QuotaExceededError',viewAndRawUnchanged:true});
  return results;
}

const [directory,storyRoot,playwrightPath,mode] = process.argv.slice(2);
if (!playwrightPath || (mode !== undefined && mode !== '--save-protection')) {
  process.stderr.write('Usage: isolated-legacy-browser.mjs BUILT_DIR STORY_DRAFTS PLAYWRIGHT_MODULE [--save-protection]\n');
  process.exitCode = 1;
} else {
  audit(directory,storyRoot,playwrightPath,mode === '--save-protection').then(result => process.stdout.write(json(result))).catch(error => {
    process.stderr.write(error.stack+'\n');
    process.exitCode = 1;
  });
}
