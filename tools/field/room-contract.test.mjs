import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {buildRoom} from './build-room.mjs';
import draft from './market-deed.source.json' with {type:'json'};
import {compileSource} from './compile-source.mjs';
import original from '../../dist/room-manifest.json' with {type:'json'};
import {roomSession,publishedRoomConfig} from '../../dist/run-session.mjs';
import {adaptV03View} from '../../dist/v03-adapter.mjs';
import {fieldOptions} from '../../dist/field-actions.mjs';

const id=draft.编号;
const identify=['compare-archive','read-wrist','market-clinic','check-clinic','clinic-market','confirm-identity'];
const offer=['market-broker','ask-clerk','broker-market',...identify,'show-contract','invite-parties','hear-offer'];
const send='return-hero';

async function isolated(t,source) {
  const tmp=await mkdtemp('room-contract-');
  t.after(()=>rm(tmp,{recursive:true,force:true}));
  await buildRoom(source,tmp+'/dist');
  const url=file=>pathToFileURL(tmp+'/dist/'+file);
  const {roomEntry,loadRegisteredEntry}=await import(url('runtime-entries.mjs'));
  const open=async()=>(await loadRegisteredEntry(roomEntry)).session.engine;
  const manifest=(await import(url('room-manifest.json'),{with:{type:'json'}})).default;
  const config=(await import(url('run-config.json'),{with:{type:'json'}})).default;
  const {row,bytes}=compileSource(source);
  assert.deepEqual(manifest.cases,original.cases.map(c=>c.ref===source.替换?
    {ref:id,scriptId:c.scriptId,category:c.category,weight:c.weight,binding:row.binding}:c));
  assert.deepEqual(await readFile(url(row.binding.path)),bytes);
  t.mock.method(globalThis,'fetch',async file=>{
    assert.equal(file.href,url(row.binding.path).href);
    return new Response(await readFile(file));
  });
  return {engine:await open(),cold:await open(),open,config,manifest};
}

function play(engine,cold=engine) {
  return (s,...ids)=>{
    for(const actionId of ids) {
      const a=['launch','advance'].includes(actionId)?{type:'run',args:{},enabled:true}:
        engine.v03View(s).actions.find(a=>a.id===actionId);
      assert(a?.enabled,actionId);
      const r=engine.v03Dispatch(s,{revision:s.revision,type:a.type,actionId,args:a.args});
      assert(r.ok,actionId+' '+r.reason?.text);
      s=cold.loadV03Save(JSON.stringify(r.state));
      assert.deepEqual(s,r.state,actionId);
    }
    return s;
  };
}
function reject(engine,s,actionId,args={}) {
  const before=structuredClone(s);
  const r=engine.v03Dispatch(s,{revision:s.revision,type:'interact',actionId,args});
  assert.equal(r.ok,false,actionId);
  assert.deepEqual(r.state,before);
  return r.reason.code;
}

test('首抽 12 随行获胜不代替见证交易，原二两路线和手动送还可重演',async t=>{
  const {engine,cold}=await isolated(t,draft), step=play(engine,cold);
  t.mock.method(crypto,'getRandomValues',a=>a.fill(12));
  const start=step(engine.createV03Run(),'launch');
  assert.equal(start.field.caseId,id);
  assert.equal(start.plan.stages.length,5);
  assert(!engine.v03View(start).actions.some(a=>a.id==='engage:hero'));
  const path=['market-broker','ask-clerk','read-ledger','broker-market','show-contract','market-broker'];
  const before=step(start,...path);
  const fight=['engage:hero','roll:hero','roll:hero'];
  const won=step(before,...fight), f=won.field;
  assert.equal(engine.review(before,before.revision).beats[0].speakerLabel,'外来者');
  assert.deepEqual(f.control.receipts,[{at:'broker',target:'hero',revision:9}]);
  assert.deepEqual(f.evidence,before.field.evidence);
  assert.deepEqual(f.actorPositions,before.field.actorPositions);
  assert.deepEqual(f.confrontation,{convened:false,offerId:null,exchange:null});
  assert.deepEqual(f.objectHolders,{'held-contract':'hero'});
  assert(!f.confirmed&&!f.report&&!won.reports.length);
  for(const action of [send,'return:hero']) reject(engine,won,action,{targetId:'hero'});
  const trade=['verify-receipt','check-seal','broker-market',...identify,'invite-parties','hear-offer','agree-price','settle-two'];
  const settled=step(won,...trade);
  assert.equal(settled.reports.length,0);
  assert.equal(cold.reviewField(settled).records.filter(r=>r.acquired.includes('scale-exchange')).length,1);
  assert.equal(settled.field.objectHolders['held-contract'],'witch');
  assert(settled.field.confrontation.exchange.consent);
  assert.deepEqual(engine.v03View(settled).actions.map(a=>a.id),[send]);
  const done=step(settled,send);
  reject(engine,done,send,{targetId:'hero'});
  const old=(await roomSession()).engine;
  const baseline=play(old)(old.createV03Run(),'launch',...path,...fight,...trade,send);
  assert.deepEqual(done.plan.stages.map(s=>s.caseRef===id?{...s,caseRef:draft.替换}:s),baseline.plan.stages);
  const [report]=baseline.reports;
  assert.deepEqual(done.reports,[{...report,caseId:id,breakdown:{...report.breakdown,configId:id+'-local'}}]);
  assert.equal(step(done,'advance').reports.length,1);
  const fake=structuredClone(settled);
  fake.field.confrontation.exchange.amount++;
  assert.equal(cold.loadV03Save(fake),null);
  reject(engine,fake,send,{targetId:'hero'});
});

test('只改交割 requires，拒绝原路径后同局取账页再交割',async t=>{
  const a=await isolated(t,draft);
  const changed=structuredClone(draft);
  changed.actions.find(a=>a.id==='settle-one').requires=['ledger-read'];
  const b=await isolated(t,changed);
  for(const key of ['packSha256','bundleSha256'])
    assert.notEqual(a.config.cases[id].binding[key],b.config.cases[id].binding[key]);
  t.mock.method(crypto,'getRandomValues',a=>a.fill(12));
  const step=play(b.engine,b.cold);
  const done=play(a.engine,a.cold)(a.engine.createV03Run(),'launch',...offer,'settle-one',send);
  assert.equal(done.reports[0].witness.amount,1);
  assert.equal(b.cold.loadV03Save(done),null);
  const waiting=step(b.engine.createV03Run(),'launch',...offer);
  const action=b.engine.v03View(waiting).actions.find(a=>a.id==='settle-one');
  assert.equal(action.enabled,false);
  const ui=adaptV03View(b.engine.v03View(waiting));
  const point=ui.authoredHotspots.find(p=>p.id===action.target);
  assert(fieldOptions(point,ui.actions.filter(a=>a.id===action.id),[]).some(o=>o.status==='locked'));
  assert.equal(reject(b.engine,waiting,action.id),'evidenceRequired');
  reject(b.engine,waiting,send,{targetId:'hero'});
  assert.deepEqual(waiting.field.confrontation,{convened:true,offerId:'settle-one',exchange:null});
  assert.equal(waiting.field.objectHolders['held-contract'],'hero');
  const ready=step(waiting,'market-broker','read-ledger','broker-market','invite-parties');
  const paid=step(ready,'settle-one');
  assert.equal(paid.field.confrontation.exchange.amount,1);
  assert.equal(paid.reports.length,0);
  reject(b.engine,paid,'settle-one');
  const end=step(paid,send);
  assert.equal(end.reports.length,1);
  const records=b.cold.reviewField(end).records.filter(r=>r.action.id==='settle-one');
  assert.equal(records.length,1);
  assert.deepEqual(records[0].acquired,['scale-exchange']);
  assert.deepEqual(b.cold.review(end,records[0].revision).beats,records[0].scene.beats);
  assert.deepEqual(end.reports[0].outcome,done.reports[0].outcome);
});

test('交割动作按 exchange.actionId 核对报价金额、档位和单位',()=>{
  for(const patch of [{amount:2},{tier:'optimal'},{unit:'钱'}]) {
    const bad=structuredClone(draft);
    Object.assign(bad.actions.find(a=>a.id==='settle-one'),patch);
    assert.throws(()=>compileSource(bad),/交割动作与报价不符：settle-one/);
  }
});

test('拒绝无效源稿、冲突登记及与字节不符的绑定',async t=>{
  for(const change of [
    d=>d.actions.find(a=>a.id==='settle-one').requires=['unknown'],
    d=>d.fieldOffers.witnessedExchange.witnessId='hero',
    d=>d.fieldOffers.witnessedExchange.transfer.objectId='unknown',
    d=>d.roomFieldControl.bindings.pop(),d=>d.identityRule.proof=['witness-scope'],
    d=>d.编号=d.替换,d=>d.scene.world={},d=>d.contractVersion='0.3',
  ]) {
    const bad=structuredClone(draft);
    change(bad);
    assert.throws(()=>compileSource(bad),TypeError,String(change));
  }
  const {open,config,manifest}=await isolated(t,draft);
  const row=manifest.cases.find(c=>c.ref===id);
  const clean=structuredClone(row.binding);
  row.scriptId='alias';
  Object.assign(config,publishedRoomConfig(manifest));
  await assert.rejects(open,/剧本登记/);
  row.scriptId=draft.scriptId;
  row.binding={...clean,configId:original.cases.find(c=>c.ref===draft.替换).configId};
  Object.assign(config,publishedRoomConfig(manifest));
  await assert.rejects(open,/身份冲突/);
  for(const patch of [{contract:'system-exploration'},{readerVersion:'unified-44'},{caseId:'wrong'},
    {path:'cases/../cases/'+id+'.json'},{supplies:[]},{executor:'custom'}]) {
    row.binding={...clean,...patch};
    assert.throws(()=>publishedRoomConfig(manifest));
  }
  for(const [key,value,code] of [['packSha256','1'.repeat(64),'pack-digest-mismatch'],
    ['bundleSha256','2'.repeat(64),'invalid-binding'],['packVersion','wrong','pack-identity-mismatch'],
    ['configId','wrong','pack-identity-mismatch']]) {
    row.binding={...clean,[key]:value};
    Object.assign(config,publishedRoomConfig(manifest));
    await assert.rejects(open,{code});
  }
});

// Same engine and room adapter, different authored action and policy.
// Keep the old bit set on the payment as a regression control.
test('现场确认仅读显式声明，不按操作名、分类或旧确认位推断',async t=>{
  const renamed='local-review';
  const sample=JSON.parse(JSON.stringify(draft).replaceAll('"read-ledger"','"'+renamed+'"'));
  const inspect=sample.actions.find(a=>a.id===renamed);
  inspect.category='inspect';
  const payment=sample.actions.find(a=>a.id==='settle-one');
  assert.equal(payment.requiresConfirmation,true);
  t.mock.method(crypto,'getRandomValues',a=>a.fill(12));
  for(const [confirm,protectPayment] of [[false,true],[true,true],[true,false]]) {
    inspect.fieldConfirmation=confirm;
    if(!protectPayment) delete payment.fieldConfirmation;
    const {engine,cold}=await isolated(t,sample);
    const step=play(engine,cold);
    const at=(s,id)=>adaptV03View(engine.v03View(s)).actions.find(a=>a.id===id);
    const start=step(engine.createV03Run(),'launch','market-broker');
    const check=at(start,renamed);
    assert.equal(check.fieldChoice.category,'inspect');
    assert.equal(!!check.fieldConfirmation,confirm);
    assert(!at(start,'ask-clerk').fieldConfirmation);
    const ready=step(start,renamed,'ask-clerk','broker-market',...identify,'show-contract','invite-parties','hear-offer');
    assert.equal(!!at(ready,'settle-one').fieldConfirmation,protectPayment);
    const paid=step(ready,'settle-one');
    assert.equal(paid.field.confrontation.exchange.amount,1);
    assert(at(paid,send).fieldReturn);
    reject(engine,paid,'settle-one');
  }
  inspect.fieldConfirmation='true';
  assert.throws(()=>compileSource(sample),/fieldConfirmation/);
});
