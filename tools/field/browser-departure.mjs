import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {bind,build} from './build.mjs';
import {digest,sha256} from './producer.mjs';
import {open} from './local-room.mjs';
import {buildV03Command} from '../../dist/v03-adapter.mjs';

// Pinned from the two 349f641 routes. verify-departure replays S to check
// these independently of the room and the order in which the cases are drawn.
export const expected={
  'war.r04':{
    alternate:'go-0-1 do-id-a go-1-2 do-id-b identify open do-guard do-leave go-2-0 go-0-2 do-escape go-2-1 go-1-2 agree send',
    primaryHash:'221e6ac393b7483d7b6608c952d3864db26bbeba29b27ab443d993238fa03cbf',
    alternateHash:'1e2e7dfd40ac78cd865fec2abb787cd762faeaa314336f6478eb8f4c21142846',
  },
  'cult.r08':{
    alternate:'do-id-b go-0-1 do-id-a go-1-2 identify open go-2-0 do-patrol go-0-1 do-sign do-watch go-1-2 do-verify do-avoid agree send',
    primaryHash:'e3574fe6201fb774166cb899287f0d2ace6decd4fe6862e243fac93a71851df2',
    alternateHash:'60120aedf1c65ae79ae82cf56beaa8e0df4033d2db961fe4f4740bde1df04f79',
  },
};
export const proof=({history,consentReceipt:receipt,report})=>digest({history,receipt,report});

export function readSample(source,audit,references) {
  const pinned=(file,hash)=>{
    const bytes=readFileSync(join(source,'unified',file));
    assert.equal(sha256(bytes),hash,file);
    return bytes;
  };
  const {rows:catalog}=JSON.parse(pinned('catalog.json','c91bb2053b0f79a5ce95c673c2ecdc51e711d6057c39b9fb41257537a28569fb'));
  const table=readFileSync(audit,'utf8').trim().split(/\r?\n/).map(JSON.parse);
  assert.equal(digest(table.map(r=>[r.rowId,r.scope,r.category,r.cells,r.routeSha256])),
    '40b2cd08f3b5b915075188955eef6565ed36eef55509b6e01792ab1c708f6e3d');
  const rows=[],data=new Map(),routes=new Map();
  for(const [scriptId,ref] of Object.entries(references)) {
    const r=table.find(row=>row.rowId===scriptId),{category,direct:d}=r;
    const {binding,producer,sourceMap,sourceMapSha256,source:origin,cells}=catalog.find(c=>c.rowId===scriptId);
    const bytes=pinned(binding.path,binding.packSha256),pack=JSON.parse(bytes);
    const map=JSON.parse(pinned(sourceMap,sourceMapSha256));
    assert(r.scope==='full'&&r.candidateVerified&&r.categoryVerified&&r.sourceVerified&&r.conversion==='unchanged'&&
      d.passed&&d.settled&&!d.failure&&!r.failure&&binding.readerVersion===ref.readerVersion);
    assert.deepEqual(d.strict,{build:true,registerForAdmission:true});
    assert.deepEqual(r.production,{binding,producer,sourceMap,sourceMapSha256,bundle:'pack-and-map',verified:true});
    assert.deepEqual([r.cells,d.first,d.caseId,r.source],[cells,pack.id,pack.id,{kind:'isolated-candidate',...origin}]);
    assert.deepEqual([map.row,map.source,map.target.caseId,bind(pack,map)],[scriptId,origin,pack.id,binding]);
    assert.equal(digest(d.actions),r.routeSha256);
    const pointers=[...Object.entries(map.edges),...Object.entries(map.actions)];
    const alternate=ref.alternate.split(' ').map(id=>{
      const hits=pointers.filter(([,p])=>p.id===id);
      assert.equal(hits.length,1,id);
      return hits[0][0];
    });
    routes.set(pack.id,{...ref,primary:d.actions,alternate});
    rows.push({id:pack.id,binding,localPreview:true,roundOnly:true,round:{scriptId,category,weight:1,inventoryMode:'shared-field'}});
    data.set('/'+binding.path,bytes);
  }
  return {rows,data,routes};
}

export async function sample(source,audit) {
  const references=Object.fromEntries(Object.entries(expected).map(([id,ref])=>[id,{...ref,readerVersion:'unified-10'}]));
  const {rows,data,routes}=readSample(source,audit,references);
  return {...await build({rows,data}),routes};
}

const departureChecks={
  initial(f) {
    assert(!f.localPassageState.departure&&!f.localPassageState.clearance);
  },
  step(f,last) {
    if(last.event.type==='passage-cleared') assert(!f.consentReceipt&&f.localPassageState.clearance.revision===f.revision);
    if(last.event.type==='agreed') assert.equal(f.consentReceipt.passageRevision,f.localPassageState.clearance.revision);
  },
};

async function playRound(context,{rows,data,engine,routes},name,checks=departureChecks) {
  const {root,page,enter,click,debug,idle,select,dismiss,seen,close}=await open(context,data);
  const raw=()=>page.evaluate(()=>localStorage.getItem('summoning-prohibited:single-run:1'));
  const owner='summoning-prototype-runtime:room';
  let reloads=0;
  async function commit(before,cmd) {
    await dismiss();
    const bytes=await raw(),db=JSON.parse(bytes);
    const s=JSON.parse((db.active??db.records[owner]).rawSave);
    assert.equal(db.revision,before.revision+1);
    assert.equal(s.revision,db.revision);
    if(s.phase==='room') assert.equal(db.active,null);
    else assert.equal(db.active.key,owner);
    const {draw,...sent}=s.history.at(-1);
    assert.deepEqual(sent,cmd);
    assert.deepEqual(s.history.slice(0,-1),before.history);
    if(['launch','home'].includes(cmd.actionId)) assert(Number.isInteger(draw));
    else {
      assert.equal(draw,undefined);
      const result=engine.v03Dispatch(before,cmd);
      assert(result.ok);
      assert.deepEqual(s,result.state);
    }
    assert.deepEqual(engine.loadV03Save(s),s);
    await page.reload({waitUntil:'networkidle'});
    await idle();
    if(db.active) await click('preview-continue');
    await dismiss();
    assert.equal(await raw(),bytes,'刷新改变存档');
    reloads++;
    const ui=await debug();
    assert.equal(ui.dialogError,null);
    assert.equal(ui.settings.lowDifficultyHints,false);
    if(s.phase==='field') assert.deepEqual([ui.caseId,ui.position,ui.elapsed,ui.revision],
      [s.field.caseId,s.field.position,s.field.elapsed,s.revision]);
    else assert(ui.hits.some(h=>h.id===({between:'run-advance',settlement:'run-home',room:'run-launch'})[s.phase]));
    return s;
  }
  async function room(s,id) {
    const button='run-'+id,bytes=await raw();
    await click(button);
    if(id!=='launch') {
      assert.equal(await raw(),bytes);
      await click(button+'-cancel');
      assert.equal(await raw(),bytes);
      await click(button);
      assert.equal(await raw(),bytes);
      await click(button+'-ok');
    }
    return commit(s,{type:'run',actionId:id,revision:s.revision,args:{}});
  }
  async function step(s,id) {
    const view=engine.v03View(s),a=view.actions.find(a=>a.id===id);
    assert(a?.enabled,id);
    const bytes=await raw();
    await select(view,id);
    if(a.fieldReturn||a.fieldConfirmation) {
      const mode=a.fieldReturn?'field-return':'field-action';
      assert.equal((await debug()).confirmMode,mode);
      assert.equal(await raw(),bytes);
      await click('confirm-cancel');
      assert.equal(await raw(),bytes);
      const option=(await debug()).hits.find(h=>h.actionId===id);
      assert(option&&!option.disabled);
      await click(option.id);
      assert.equal((await debug()).confirmMode,mode);
      assert.equal(await raw(),bytes);
      await click('confirm-ok');
    }
    const next=await commit(s,buildV03Command(view,a));
    const f=next.field,last=f.history.at(-1);
    assert.deepEqual([last.id,last.args,f.elapsed,f.revision],[id,a.args,s.field.elapsed+a.cost,s.field.revision+1]);
    assert.deepEqual(f.evidence,[...s.field.evidence,...(last.event.facts??[])]);
    assert.deepEqual(next.bag,s.bag);
    checks.step(f,last,s.field);
    return next;
  }
  try {
    await context.route('**/*',r=>r.request().url().startsWith(root)?r.continue():r.abort());
    await context.routeWebSocket?.('**/*',socket=>socket.close());
    await enter();
    assert.equal(await raw(),null);
    for(const {binding} of rows) assert(seen.includes('/'+binding.path));
    let s=await room(engine.createV03Run(),'launch');
    assert.deepEqual(s.plan.stages.map(t=>t.caseRef).sort(),rows.map(r=>r.id).sort());
    for(let i=0;i<2;i++) {
      if(i) s=await room(s,'advance');
      const f=s.field,route=routes.get(f.caseId);
      assert.deepEqual([s.phase,s.index,s.reports.length,f.revision,f.history,f.evidence],['field',i,i,0,[],[]]);
      assert(!f.verified&&!f.consentReceipt);
      checks.initial(f);
      const path=route.name??name;
      for(const id of route[path]) s=await step(s,id);
      assert.equal(proof(s.field),route[path+'Hash']);
      assert.equal(s.phase,i?'settlement':'between');
      assert.deepEqual(s.reports[i].outcome,s.field.report.outcome);
      console.log(path,f.caseId,s.field.revision,s.field.report.score);
    }
    const home=await room(s,'home');
    assert.deepEqual([home.phase,home.field,home.lastSettlement.finished,home.lastSettlement.reports],['room',null,true,s.reports]);
    console.log(name,'刷新',reloads);
  } finally {await close()}
}

export async function playRounds(pw,chrome,rounds) {
  const {chromium}=await import(pathToFileURL(resolve(pw)));
  const browser=await chromium.launch({executablePath:chrome,headless:true,timeout:0,
    args:['--enable-unsafe-swiftshader','--disable-background-networking','--disable-quic','--no-proxy-server',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
  try {
    for(const {name,round,checks} of rounds) {
      const context=await browser.newContext({viewport:{width:1440,height:810},serviceWorkers:'block'});
      try {await playRound(context,round,name,checks)} finally {await context.close()}
    }
  } finally {await browser.close()}
}

if(import.meta.main) {
  const [source,audit,pw,chrome]=process.argv.slice(2);
  assert(source&&audit&&pw&&chrome,'Expected SOURCE_BUILD AUDIT.jsonl PLAYWRIGHT_MODULE CHROME');
  const round=await sample(source,audit);
  await playRounds(pw,chrome,['primary','alternate'].map(name=>({name,round})));
}
