import assert from 'node:assert/strict';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execute,loadBuild,sha,snapshot,choose,pointers} from './verify.mjs';
import {primaryRoutes,alternateRoutes} from './routes.mjs';
import {serveUnified} from './serve.mjs';
import {json,digest} from '../story-migration/producer.mjs';

const [root,pw,chrome]=process.argv.slice(2);
assert(root&&Boolean(pw)===Boolean(chrome),'Usage: verify-topic-interactions.mjs BUILD [PLAYWRIGHT_MODULE CHROME]');
const runtime=file=>import(pathToFileURL(join(resolve(root),file)));
const {directory:base,read,buildV03Command}=await loadBuild(resolve(root));
const {openInteractionDirectory}=await runtime('tools/unified/directory.mjs');
const {slotKey}=await runtime('tools/unified/slots.mjs');
const {createFixedCaseConsumer}=await runtime('tools/unified/consumer-core.mjs');
const directory=await openInteractionDirectory(read);
if(process.env.PREVIOUS_UNIFIED_BUILD) {
  const prior=await loadBuild(resolve(process.env.PREVIOUS_UNIFIED_BUILD));
  let count=0;
  for(const [id,row] of prior.directory.rows) {
    assert.equal(slotKey(row),slotKey(base.rows.get(id)));
    for(const route of [primaryRoutes[id].slice(0,1),primaryRoutes[id],alternateRoutes[id]].filter(Boolean)) {
      const {session}=await execute(prior,row,route);
      const restored=await base.consumer().loadSave(session.raw);
      assert.equal(restored.raw,session.raw);
      assert.deepEqual(restored.view(),session.view());
      count++;
    }
  }
  console.log('Parent saves restored',count);
}
const r10='royal-mandate.r10',r12='royal-mandate.r12';
const damaged=target=>async path=>path===target?Buffer.from('{}'):read(path);
await assert.rejects(openInteractionDirectory(damaged('interactions/manifest.json')),{code:'index-digest-mismatch'});
const testRow=directory.rows.get(r10);
const broken=await openInteractionDirectory(damaged(testRow.binding.path));
await assert.rejects(broken.consumer().createRun(testRow.binding,7),{code:'pack-digest-mismatch'});
const get=(s,id)=>s.view().actions.find(a=>a.id===id);
const step=(s,id)=>{
  const a=get(s,id);
  assert(a?.enabled,id+' '+JSON.stringify(a?.disabledReason));
  const result=s.submit(buildV03Command(s.view(),a));
  assert(result.ok,id);
  return result.session;
};
const create=(entry,dir=directory)=>dir.consumer().createRun(entry.binding,7);
const start=id=>create(directory.rows.get(id));
const active='summoning-prohibited:field-preview:1';
const ordinary='summoning-prohibited:single-run:1';
async function compare(name,path) {
  const row=directory.rows.get(name), original=base.rows.get(name);
  assert.notEqual(slotKey(row),slotKey(original));
  assert.deepEqual(row.parent,original.binding);
  const map=await directory.sourceMap(row), source=pointers(map);
  const bytes=await read(row.binding.path), pack=JSON.parse(bytes);
  assert.equal(sha(bytes),row.binding.packSha256);
  assert.equal(digest({packSha256:sha(bytes),sourceMap:map}),row.binding.bundleSha256);
  assert.deepEqual(pack.story,JSON.parse(await read(original.binding.path)).story);
  let parent=await create(original,base), current=await start(name);
  const ids=[];
  for(const name of path) {
    const view=parent.view(), updated=current.view();
    assert.deepEqual(updated.actions,view.actions);
    assert.deepEqual(updated.hotspots,view.hotspots);
    const id=choose(view,source,name).id;
    ids.push(id);
    parent=step(parent,id);
    const next=step(current,id);
    current=await directory.consumer().loadSave(next.raw);
    assert.equal(current.raw,next.raw);
    const {flags,caseId,configId,version,...actual}=snapshot(current);
    const {caseId:c,configId:k,version:v,...expected}=snapshot(parent);
    assert.deepEqual(actual,expected);
    assert.deepEqual(current.reviewField(),parent.reviewField());
  }
  assert.equal(current.view().phase,'complete');
  assert.deepEqual(current.view().report,parent.view().report);
  await assert.rejects(directory.consumer().loadSave(parent.raw));
  await assert.rejects(base.consumer().loadSave(current.raw));
  const forged=JSON.parse(current.raw);
  forged.state.flags=[];
  await assert.rejects(directory.consumer().loadSave(json(forged)),{code:'invalid-save-state'});
  console.log(name,pack.interactions.flags,snapshot(current).flags,ids.length,current.view().elapsed);
  return ids;
}
const normal=await compare(r10,primaryRoutes[r10]), alternate=await compare(r10,alternateRoutes[r10]);
const chain=await compare(r12,primaryRoutes[r12]);
const front='read:point-site1-3:front',truth='read:point-site1-4:truth',fake='ask:subject:fake';
const after=(path,id)=>{assert(path.includes(id),id);return path.slice(0,path.indexOf(id)+1)};
assert(!get(after(normal,'negotiate:subject').reduce(step,await start(r10)),fake));
assert(!get([...after(alternate,fake),'move:go-2-1'].reduce(step,await start(r10)),'read:point-site1-3:truth'));
const beforeFront=step(await start(r12),'move:go-0-1');
assert(!get(beforeFront,truth).enabled);
assert(get(step(beforeFront,front),truth).enabled);

// Change only legal topic effects in memory. No replacement content or registration.
const row=directory.rows.get(r12);
const variant=JSON.parse(await read(row.binding.path));
const gate=variant.interactions.topics.find(t=>t.id==='front');
gate.set=[];
variant.interactions.topics.push({id:'id-a',set:['record-front']});
const data=Buffer.from(json(variant));
const binding={...row.binding,packSha256:sha(data),bundleSha256:digest({packSha256:sha(data),test:true})};
const control=createFixedCaseConsumer({manifest:[binding],sha256:sha,readPack:()=>data});
const changed=step(await control.createRun(binding,7),'move:go-0-1');
assert(!get(step(changed,front),truth).enabled);
const flipped=step(changed,'read:point-site1-2:id-a');
assert(get(flipped,truth).enabled);
assert(!get(step(beforeFront,'read:point-site1-2:id-a'),truth).enabled);
assert.deepEqual(snapshot(await control.loadSave(flipped.raw)).flags,['record-front']);
assert(!get(step(flipped,'move:go-1-2'),fake));
assert(!snapshot(flipped).verified&&!snapshot(flipped).consentReceipt);
await assert.rejects(directory.consumer().loadSave(flipped.raw));
console.log('Configuration control passed');

const refusal=[...after(alternate,'negotiate:subject'),'raise:subject:refusal0','closeInquiry:case'];
assert.equal(refusal.reduce(step,await start(r10)).view().phase,'failed');

const attempt='attempt:subject:pending-subject';
const early=['move:go-0-2','focus:subject',attempt,'move:go-2-0',...normal];
const pending=after(early,attempt).reduce(step,await start(r10));
assert(!snapshot(pending).verified&&!snapshot(pending).consentReceipt);
assert(get(pending,'closeInquiry:case').enabled);
assert.equal(early.reduce(step,await start(r10)).view().phase,'complete');

async function browserChecks() {
  const {chromium}=await import(pathToFileURL(resolve(pw)));
  const {url,server}=await serveUnified(resolve(root),0);
  let browser;
  try {
    browser=await chromium.launch({executablePath:chrome,headless:true,timeout:0,
      args:['--enable-unsafe-swiftshader','--disable-background-networking']});
    for(const [name,path] of [[r10,early],[r10,normal],[r12,chain],[r10,alternate],[r10,refusal]]) {
      const phase=path===refusal?'failed':'complete';
      const page=await browser.newPage({viewport:{width:1440,height:810}});
      page.setDefaultTimeout(0);
      const errors=[],seen=[];
      page.on('pageerror',err=>errors.push(err.message));
      page.on('response',r=>{if(!r.ok())errors.push(r.status()+' '+r.url());seen.push(new URL(r.url()).pathname)});
      const row=directory.rows.get(name), key=slotKey(row);
      const readKey=k=>page.evaluate(k=>localStorage.getItem(k),k);
      const single=async()=>{
        const db=JSON.parse(await readKey(active));
        return db?.active?.rawSave??Object.values(db?.records??{})[0]?.rawSave;
      };
      const debug=()=>page.evaluate(()=>globalThis.__uiHitDebug());
      const frame=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
      const idle=async()=>{
        await frame();
        while((await debug()).v03Busy) await frame();
        assert.deepEqual(errors,[]);
      };
      async function click(id) {
        const d=await debug();
        const hit=d.hits.find(h=>h.id===id);
        assert(hit&&!hit.disabled,JSON.stringify([id,d.dialogKind,d.hits.map(h=>[h.id,h.label])]));
        const {x,y,w,h}=hit.cssRect;
        await page.mouse.click(x+w/2,y+h/2);
        await idle();
      }
      async function dismiss() {
        for(;;) {
          const d=await debug();
          if(d.dialogKind==='v04-scene') await click('scene-play:advance');
          else if(d.dialogKind==='result') await click('result-back');
          else break;
        }
      }
      const open=async()=>{await page.goto(new URL('/?case='+row.binding.caseId,url).href,{waitUntil:'networkidle'});await idle()};
      await page.goto(url,{waitUntil:'networkidle'});
      await page.evaluate(key=>localStorage.setItem(key,'untouched'),ordinary);
      await page.goto(new URL('/',url).href,{waitUntil:'networkidle'});
      await idle();
      const menu=(await debug()).hits.filter(h=>h.id.startsWith('entry-'));
      assert.equal(menu.length,2,JSON.stringify(menu.map(h=>h.id)));
      const {x,y,w,h}=menu.find(h=>h.id==='entry-case='+row.binding.caseId).cssRect;
      await Promise.all([page.waitForURL(new URL('/?case='+row.binding.caseId,url).href,{waitUntil:'networkidle'}),
        page.mouse.click(x+w/2,y+h/2)]);
      await idle();
      await click('preview-new');
      await dismiss();
      assert.equal((await debug()).settings.lowDifficultyHints,false);
      const initial=JSON.parse(await single());
      let session=await directory.consumer().createRun(row.binding,initial.seed);
      assert.deepEqual(initial,snapshot(session));
      console.log('Canvas started',name);
      for(const id of path) {
        const v=session.view(), action=get(session,id), point=v.hotspots.find(p=>p.actions.includes(id));
        assert(action.enabled&&(point||action.entry==='case'),id);
        if(action.type==='use') {
          const item=(await debug()).hits.find(h=>h.id.startsWith('item:'));
          assert(item);
          await click(item.id);
        }
        if(action.entry==='case') {
          await click('field:exit');
          await click('confirm-cancel');
          await dismiss();
          assert.deepEqual(JSON.parse(await single()),snapshot(session));
          await click('field:exit');
        } else await click('scene:'+point.id);
        if((await debug()).radialTarget) {
          await click('radial:'+action.fieldChoice.category);
          const choice=(await debug()).hits.find(h=>h.actionId===id);
          assert(choice,JSON.stringify([id,(await debug()).hits.map(h=>h.id)]));
          await click(choice.id);
        }
        if((await debug()).dialogKind==='confirm') await click('confirm-ok');
        session=step(session,id);
        await dismiss();
        const persisted=JSON.parse(await single());
        assert.equal(persisted.revision,v.revision+1,id+' '+(await debug()).dialogKind);
        assert.deepEqual(persisted,snapshot(session));
        if(id===attempt||id===truth||id==='read:point-site1-3:truth') {
          await open();
          await click('preview-continue');
          await dismiss();
          assert.equal((await debug()).revision,persisted.revision);
          assert.deepEqual(JSON.parse(await single()),persisted);
        }
      }
      assert.equal((await debug()).phase,phase);
      assert.equal(await readKey(ordinary),'untouched');
      assert.equal(await readKey(key),null);

      await assert.rejects(directory.consumer().loadSave(await single()));
      console.log('Canvas cold route passed',name);
      await open();
      await click('preview-continue');
      const archive=await readKey(active);
      assert.equal((await debug()).phase,phase);
      const result=await debug();
      assert.equal(result.isV04,true);
      assert.equal(result.settlementTime.parTime,null);
      assert.deepEqual(result.settlementColumns.map(c=>c.id),['totalScore']);
      if(path===refusal) assert.match(result.settlementOutcomeLines.join(''),/拒绝.*未执行送还/);
      const browserPath=new URL('/unified/interactions/?row='+name,url).href;
      await page.goto(browserPath,{waitUntil:'networkidle'});
      await page.click('#start');
      await page.waitForSelector('#field:not([hidden])');
      session=await start(name);
      for(const id of path) {
        const v=session.view(), a=get(session,id);
        if(a.type==='use') await page.selectOption('#items',a.args.instanceId);
        if(a.entry!=='case') await page.selectOption('#target',v.hotspots.find(p=>p.actions.includes(id)).id);
        await page.locator('[data-action='+JSON.stringify(id)+']').first().click();
        if(await page.locator('#confirm').isVisible()) await page.click('#confirm button[value=confirm]');
        session=step(session,id);
        await page.waitForFunction(revision=>document.querySelector('#message').textContent||
          document.querySelector('#progress').dataset.revision===String(revision),v.revision+1);
        assert.equal(await readKey(key),session.raw);
        if(id===attempt||id===front||id==='read:point-site1-3:truth') {
          await page.reload({waitUntil:'networkidle'});
          await page.click('#resume');
          await page.waitForSelector('#field:not([hidden])');
          assert.equal(await readKey(key),session.raw);
        }
      }
      assert.equal(await readKey(active),archive);
      assert.equal(await readKey(ordinary),'untouched');
      assert.equal(await page.getAttribute('#progress','data-phase'),phase);
      assert.deepEqual(errors,[]);
      assert(seen.filter(route=>route==='/unified/'+row.binding.path).length>=2);
      assert.doesNotMatch(await page.locator('body').innerText(),/基准|起评分|耗时调整/);
      const raw=session.raw;
      await open();
      assert(await page.evaluate(async raw=>{
        const {resolveEntry,loadRegisteredEntry}=await import('/runtime-entries.mjs');
        const e=await loadRegisteredEntry(resolveEntry(new URL(location.href)).entry);
        return !e.session.engine.loadV03Save(raw)&&!resolveEntry(new URL('/?trial=script-pool',location.href)).entry;
      },raw));
      assert.equal(await readKey(key),raw);
      assert.equal(await readKey(active),archive);
      console.log('Isolated cold route passed',name,phase);
      await page.close();
    }
  } finally {
    try {await browser?.close()} finally {server.close()}
  }
}
if(pw) await browserChecks();
