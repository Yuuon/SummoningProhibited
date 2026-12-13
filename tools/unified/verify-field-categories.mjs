// Compare two isolated outputs of build.mjs, first --field-five, then
// --field-five --ledger-categories. Neither build needs a new script.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {ledgerCategory} from './build-interactions.mjs';
import {inputPins} from './rows.mjs';
import {loadBuild,sha,pointers,choose} from './verify.mjs';
import {primaryRoutes} from './routes.mjs';
import {serveUnified} from './serve.mjs';
import {canvasDriver} from './canvas-driver.mjs';

const [trial,derived,pw,chrome]=process.argv.slice(2);
assert(trial&&derived&&Boolean(pw)===Boolean(chrome),
  'Usage: node tools/unified/verify-field-categories.mjs FIVE_BUILD LEDGER_BUILD [PLAYWRIGHT_MODULE CHROME]');
const bytes=await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url));
assert.equal(sha(bytes),inputPins.ledger);
const ledger=JSON.parse(bytes);
const keys=['summoning-prohibited:field-swap-5:1','summoning-prohibited:field-ledger-5:1'];
async function setup(root,index) {
  const module=path=>import(pathToFileURL(resolve(root,path)));
  const {directory,read,buildV03Command}=await loadBuild(resolve(root));
  const {openInteractionDirectory}=await module('tools/unified/directory.mjs');
  const {fieldRoundConfig}=await module('dist/run-field-case.mjs');
  const {createRoomEngine}=await module('dist/run-engine.mjs');
  const {fieldRoundEntry,resolveEntry}=await module('dist/runtime-entries.mjs');
  const local=await openInteractionDirectory(read);
  const raw=await readFile(resolve(root,'dist/cases/catalog.json'));
  assert.equal(sha(raw),local.catalogSha256);
  assert.equal(!!fieldRoundEntry.ledgerCategories,!!index);
  assert(!resolveEntry(new URL('https://example.org/?trial=field-round')).entry);
  const rows=JSON.parse(raw),config=await fieldRoundConfig(rows,JSON.parse(await readFile(resolve(root,'dist/run-config.json'))));
  const packs=new Map(),bindings=new Map(),maps=new Map();
  for(const {id,binding,round,roundOnly} of rows) {
    const src=roundOnly?directory:local,row=src.rows.get(round.scriptId);
    assert.deepEqual(row.binding,binding);
    const pack=await read(binding.path);
    assert.equal(sha(pack),binding.packSha256);
    packs.set(id,JSON.parse(pack));
    bindings.set(id,binding);
    maps.set(id,pointers(await src.sourceMap(row)));
  }
  return {root,rows,directory,config,maps,buildV03Command,engine:createRoomEngine(config,packs,bindings),
    key:keys[index],guard:keys[1-index]};
}
const before=await setup(trial,0),after=await setup(derived,1);
assert.deepEqual(after.rows.map(r=>r.round.category),['standard','standard','standard','abnormal','standard','standard']);
assert.deepEqual(before.rows.map(r=>r.round.category),['standard','standard','abnormal','abnormal','standard','abnormal']);
const expected=structuredClone(before.rows);
for(const {round} of expected) {
  const parent=after.directory.rows.get(round.scriptId);
  round.category=ledgerCategory(ledger,parent);
  round.categorySource='ledger';
}
assert.deepEqual(after.rows,expected);
const sample=after.directory.rows.get('desire.r11');
// A data-only change in the resolver must override the former trial label.
// Never rewrite the pinned ledger or publish this synthetic domain.
const alternate=structuredClone(ledger);
alternate.templates.find(t=>t.id==='desire').domain='standard';
assert.equal(ledgerCategory(alternate,sample),'standard');
assert.equal(ledgerCategory(ledger,sample),'abnormal');
for(const bad of [undefined,null,'group','unknown','chaos','story']) {
  const copy=structuredClone(ledger);
  copy.templates.find(t=>t.id==='desire').domain=bad;
  assert.throws(()=>ledgerCategory(copy,sample),/类别/);
}
for(const change of [r=>delete r.source,r=>r.source.sha256='0'.repeat(64),r=>r.source.file='other.json',
  r=>r.source.id='other',r=>delete r.source.version,
  r=>r.cells='C11:I11',r=>r.rowId='unknown.r11',r=>r.binding.caseId='other']) {
  const row=structuredClone(sample);
  change(row);
  assert.throws(()=>ledgerCategory(ledger,row),/候选|单元格|绑定/);
}
console.log('Six pinned rows matched. Invalid categories, origins and bindings rejected.');

function checkpoint(ctx,seed) {
  const {engine,config,maps,buildV03Command}=ctx;
  let s=engine.createV03Run();
  try {
    crypto.getRandomValues=a=>a.fill(seed);
    s=engine.v03Dispatch(s,{type:'run',actionId:'launch',args:{},revision:0}).state;
  } finally {delete crypto.getRandomValues}
  const actions=[];
  for(const step of primaryRoutes[config.cases[s.field.caseId].scriptId]) {
    const view=engine.v03View(s),a=choose(view,maps.get(s.field.caseId),step);
    actions.push([view,a.id]);
    const out=engine.v03Dispatch(s,buildV03Command(view,a));
    assert(out.ok,step);
    s=out.state;
  }
  assert.equal(s.phase,'between');
  return {s,actions};
}
function swap(ctx,s,category,script,seed) {
  const {engine,config}=ctx,id=config.swapTool.id;
  const cmd=category=>({type:'run',actionId:'swap',revision:s.revision,args:{id,category}});
  const other=category==='standard'?'abnormal':'standard';
  const frozen=structuredClone(s),rejected=engine.v03Dispatch(s,cmd(other));
  assert(!rejected.ok);
  assert.equal(rejected.reason.code,'noEligibleScript');
  assert.deepEqual(rejected.state,frozen);
  assert.deepEqual(s,frozen);
  const c=cmd(category),out=engine.v03Dispatch(s,c);
  assert(out.ok);
  const next=out.state;
  assert.equal(config.cases[next.field.caseId].scriptId,script);
  assert.equal(next.index,1);
  assert.equal(next.bag.find(i=>i.instanceId===id).usesLeft,config.swapTool.uses-1);
  assert.deepEqual(next.plan.stages.slice(2),s.plan.stages.slice(2));
  assert.equal(new Set(next.plan.stages.map(t=>config.cases[t.caseRef].scriptId)).size,5);
  assert(!engine.v03Dispatch(next,c).ok);
  assert.deepEqual(engine.loadV03Save(JSON.stringify(next)),next);
  console.log('Node',ctx.key,seed,category,script,'rejected',other);
  return next;
}

async function canvas(browser,ctx,seed,category,{s,actions},expected) {
  const {server,url}=await serveUnified(resolve(ctx.root),0);
  const page=await browser.newPage({viewport:{width:1440,height:810}});
  try {
    const {idle,act,click,debug,dismiss}=canvasDriver(page);
    const raw=(key=ctx.key)=>page.evaluate(k=>localStorage.getItem(k),key);
    const saved=async()=>JSON.parse(JSON.parse(await raw()).active.rawSave);
    async function resume(state) {
      const bytes=await raw();
      await page.reload({waitUntil:'networkidle'});
      await idle();
      await click('preview-continue');
      await dismiss();
      assert.equal(await raw(),bytes);
      assert.deepEqual(await saved(),state);
    }
    await page.goto(new URL('/?trial=field-round',url).href,{waitUntil:'networkidle'});
    await idle();
    await page.evaluate(({seed,guard})=>{
      localStorage.setItem(guard,'untouched');
      const random=crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues=a=>{
        if(!(a instanceof Uint32Array)||a.length!==1) return random(a);
        delete crypto.getRandomValues;
        return a.fill(seed);
      };
    },{seed,guard:ctx.guard});
    await click('run-launch');
    await dismiss();
    for(const [v,id] of actions) {await act(v,id);await dismiss()}
    await resume(s);
    const button='run-swap-'+category;
    assert.deepEqual((await debug()).hits.filter(h=>h.id.startsWith('run-swap-')).map(h=>h.id),[button]);
    const snapshot=await raw();
    await click(button);
    await click('run-swap-cancel');
    assert.equal(await raw(),snapshot);
    await click(button);
    await click('run-swap-ok');
    await dismiss();
    assert.deepEqual(await saved(),expected);
    await resume(expected);
    assert.equal(await raw(ctx.guard),'untouched');
    console.log('Chrome',seed,ctx.key,button,expected.field.caseId);
  } finally {await page.close();server.close()}
}

let browser;
try {
  if(pw) {
    const {chromium}=await import(pathToFileURL(resolve(pw)));
    browser=await chromium.launch({executablePath:chrome,headless:true,timeout:0,
      args:['--enable-unsafe-swiftshader','--disable-background-networking']});
  }
  // The same opening and five reservations leave one spare. Only its category
  // changes for the first two seeds. The third checks an actual abnormal spare.
  for(const [seed,script,category] of [[39,'outsider.r11','standard'],[101,'despair.r05','standard'],[45,'desire.r11','abnormal']]) {
    const a=checkpoint(before,seed),b=checkpoint(after,seed);
    assert.deepEqual({...a.s,version:b.s.version},b.s);
    assert.equal(after.engine.loadV03Save(JSON.stringify(a.s)),null);
    assert.equal(before.engine.loadV03Save(JSON.stringify(b.s)),null);
    const old=swap(before,a.s,'abnormal',script,seed);
    const next=swap(after,b.s,category,script,seed);
    assert.deepEqual(old.plan,next.plan);
    if(browser&&seed===39) await canvas(browser,before,seed,'abnormal',a,old);
    if(browser&&seed!==101) await canvas(browser,after,seed,category,b,next);
  }
} finally {await browser?.close()}
