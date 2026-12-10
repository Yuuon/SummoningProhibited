import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import test from 'node:test';
import published from '../dist/run-config.json' with {type:'json'};
import approvals from '../docs/story-migration/comparison-approvals.json' with {type:'json'};
import ferryReference from '../docs/story-migration/ferry-reference.json' with {type:'json'};
import royalReference from '../docs/story-migration/royal-r05-reference.json' with {type:'json'};
import {createFixedRoomSession} from '../tools/fixed-case/room.mjs';
import {createWorldCarryReader,worldCarryReaderVersion} from '../tools/fixed-case/world-carry-reader.mjs';
import {compileExploration,sha256} from '../tools/story-migration/producer.mjs';

const source = '1d73b0faece363220fdfbd498a0e16cc2de4c433';
const roomVersion = 'room-field-4';
const locks = {request:(_name,_options,callback)=>callback()};
const returnFerry = ['observe:sluice','talk:sluice-keeper','use:arrival-ring:echo-clip','focus:lin-lan','verify:lin-lan',
  'persuade:lin-lan','operate:sluice','wait:sluice','wait:sluice','operate:sluice','return:lin-lan'];
const useClip = 'use:hs_exchange_shop:echo-clip';
const note = 'item_foreign_note';

function approvedPack(request,expectedDigest) {
  assert.equal(request.source.revision,source);
  const path = request.source.volume;
  const bytes = execFileSync('/usr/bin/git',['show',source+':'+path],
    {cwd:new URL('../',import.meta.url),stdio:['ignore','pipe','pipe']});
  assert.equal(sha256(bytes),expectedDigest);
  const {diagnostics,provenance} = compileExploration({sourceBytes:bytes,request,approvals});
  assert.deepEqual(diagnostics,[]);
  const {caseId,configId,packVersion} = provenance;
  return {bytes,binding:{path,contract:'system-exploration',caseId,configId,packVersion,
    packSha256:expectedDigest,bundleSha256:null}};
}

function createConfig(ferry,royal,version,readerVersion) {
  const manifest = [ferry,royal].map(({binding})=>({...binding,readerVersion}));
  const cases = {ferry:{scriptId:'ferry',category:'abnormal',fixed:manifest[0]},
    royal:{scriptId:'royal',category:'standard',fixed:manifest[1]}};
  const config = {...published,version,cases,equipment:[],exchangePoints:{'echo-clip':0},
    itinerary:{mode:'script-pool',regular:Object.keys(cases).map(caseRef=>({caseRef,weight:1})),chaos:[],chaosChances:[0,0]}};
  const packs = new Map([ferry,royal].map(({binding,bytes})=>[binding.path,bytes]));
  return {config,manifest,packs};
}

function memoryStorage() {
  const rows = new Map();
  return {writes:0,failWrite:false,getItem:key=>rows.get(key)??null,setItem(key,value) {
    if (this.failWrite) {
      this.failWrite=false;
      throw new DOMException('Isolated write failure','QuotaExceededError');
    }
    rows.set(key,value);
    this.writes++;
  },removeItem(key){rows.delete(key);this.writes++;}};
}

async function boot(setup,storage,{seed,previous}={}) {
  const room = await createFixedRoomSession({config:setup.config,previousConfigs:previous?[previous.config]:[],
    manifest:[...setup.manifest,...(previous?.manifest??[])],storage,locks,slot:'world-carry',
    explorationReadersByRoom:new Map([[roomVersion,new Map([[worldCarryReaderVersion,createWorldCarryReader]])]]),
    drawSeed:()=>{ assert.notEqual(seed,undefined,'Cold replay requested entropy'); return seed; },
    readPack:path=>setup.packs.get(path)??previous?.packs.get(path)});
  const slot = room.createSlot();
  const opened = await slot.boot();
  assert.equal(opened.status,'ok',opened.error);
  return {room,slot,opened,storage,snapshot:()=>[storage.getItem(room.saveKey),storage.getItem(room.homeKey),storage.writes]};
}

function issue({slot},id,run=false,{revision,snapshot=slot.getSnapshotMeta(),original}={}) {
  const {expectedRawSave,expectedHomeMode} = snapshot;
  return slot.commitCommand({sourceRawSave:expectedRawSave,sourceHomeMode:expectedHomeMode,sourceRevision:revision,
    buildCommand(view) {
      const action = run ? {type:'run',args:{}} : original??view.actions.find(row=>row.id===id && row.enabled);
      assert.ok(action,id);
      return {revision:revision??view.revision,actionId:id,type:action.type,args:action.args};
    },
  });
}

async function send(active,id,run=false) {
  const result = await issue(active,id,run);
  assert.equal(result.status,'ok',result.reason?.text??result.error);
  assert.deepEqual(JSON.parse(active.snapshot()[0]),result.state);
  return result;
}

async function depart(setup,storage) {
  const active = await boot(setup,storage,{seed:7});
  assert.equal(active.opened.saveStatus,'missing');
  const started = await active.slot.resetRun({seed:{firstCommand:{type:'run',actionId:'launch',args:{},revision:0}}});
  assert.equal(started.status,'ok',started.error);
  assert.equal(started.state.history[0].draw,7);
  assert.deepEqual(started.state.plan.stages.map(({caseRef,seed})=>[caseRef,seed]),[['ferry',266108690],['royal',3002305430]]);
  let between;
  for (const id of returnFerry) between = await send(active,id);
  assert.deepEqual([between.state.phase,between.state.revision,between.state.reports.length],['between',12,1]);
  assert.deepEqual(between.state.field.report.returnAuthorization,{target:'lin-lan',kind:'voluntary',consent:true});
  return {between,active};
}

async function cold(setup,active,expected,options) {
  const before = active.snapshot();
  const next = await boot(setup,active.storage,options);
  assert.equal(next.opened.saveStatus,'verified');
  assert.deepEqual(next.opened.state,expected.state);
  assert.deepEqual(next.opened.rawView,expected.rawView);
  assert.deepEqual(next.snapshot(),before);
  return next;
}

test('fixed exploration carry across Night Ferry and Royal R05',async t=>{
  const ferry = approvedPack(ferryReference,'e57201ed363eeaa17bfc827708e4ba118a5633e7d877af6b75f4aa57aec9c768');
  const royal = approvedPack(royalReference,'46cb4d753816e240dc0e5fdec6acbd1e646cfa9fc70df4a7cdf1075d94aa0b49');
  const current = createConfig(ferry,royal,roomVersion,worldCarryReaderVersion);
  const {between,active} = await depart(current,memoryStorage());
  const carried = {instanceId:'echo-clip',itemId:'echo-clip',label:'回声夹',medium:'echo',origin:'world',
    width:1,height:1,x:0,y:0,rotation:0,rotatable:false,maxUses:2,usesLeft:1};
  assert.deepEqual(between.state.bag,[carried]);
  let room = await cold(current,active,between);
  const departed = room.snapshot();
  room.storage.failWrite=true;
  const failed = await issue(room,'advance',true);
  assert.equal(failed.status,'write-failed');
  assert.equal(failed.dispatchResult,undefined);
  assert.deepEqual(room.snapshot(),departed);
  room = await cold(current,room,between);

  const arrived = await send(room,'advance',true);
  assert.deepEqual([arrived.state.phase,arrived.state.revision,arrived.state.field.caseId,arrived.state.field.seed,
    arrived.rawView.position,arrived.rawView.elapsed],['field',13,royal.binding.caseId,3002305430,'reg-lower',0]);
  assert.deepEqual(arrived.state.bag,[carried]);
  assert.deepEqual(arrived.state.field.inventory,{'echo-clip':1});
  assert.deepEqual(arrived.rawView.box.items,[{...carried,name:carried.label}]);
  assert.deepEqual(arrived.state.reports,between.state.reports);
  room = await cold(current,room,arrived);
  const arrival = room.snapshot()[0];
  const {saveKey} = room.room;
  await t.test('the carried clip works once after cold read and rejects stale submissions',async()=>{
    const action = arrived.rawView.actions.find(action=>action.id===useClip);
    assert.equal(action?.enabled,true);
    const revision = arrived.state.revision;
    const before = room.snapshot();
    room.storage.failWrite=true;
    const failedUse = await issue(room,useClip);
    assert.equal(failedUse.status,'write-failed');
    assert.equal(failedUse.dispatchResult,undefined);
    assert.deepEqual(room.snapshot(),before);
    room = await cold(current,room,arrived);
    const snapshot = room.slot.getSnapshotMeta();
    const used = await send(room,useClip);
    assert.deepEqual(used.state.bag,[{...carried,usesLeft:0}]);
    assert.deepEqual(used.state.field.inventory,{'echo-clip':0});
    assert.deepEqual(used.state.field.history.at(-1).event.facts,[note]);
    assert.equal(used.rawView.elapsed,1);
    const spent = room.snapshot();
    assert.equal((await issue(room,useClip,false,{snapshot,revision,original:action})).status,'conflict-recovered');
    assert.equal((await issue(room,useClip,false,{original:action})).status,'rejected');
    assert.deepEqual(room.snapshot(),spent);
    await cold(current,room,used);
  });

  await t.test('the time-limit use records only exhaustion and preserves the last charge',async()=>{
    const storage = memoryStorage();
    storage.setItem(saveKey,arrival);
    let room = await boot(current,storage);
    assert.deepEqual(room.opened.state,arrived.state);
    const tick = room.opened.rawView.timeLimit-1;
    let before;
    for (let hour=0;hour<tick;hour++) before = await send(room,hour%2===0?'move:e-lower-court':'move:e-court-lower');
    assert.deepEqual([before.rawView.position,before.rawView.elapsed,before.state.bag[0].usesLeft],['reg-lower',24,1]);
    assert.equal(before.rawView.actions.find(action=>action.id===useClip)?.enabled,true);
    const writes = room.storage.writes;
    const expired = await send(room,useClip);
    assert.equal(room.storage.writes,writes+1);
    assert.deepEqual([expired.rawView.elapsed,expired.rawView.phase,expired.state.phase,expired.state.bag[0].usesLeft],
      [25,'failed','settlement',1]);
    assert.deepEqual(expired.state.field.history.at(-1).event,{type:'exhausted',target:'hs_exchange_shop'});
    assert.equal(expired.state.field.evidence.includes(note),false);
    assert.equal(expired.state.field.report,null);
    assert.deepEqual(expired.state.reports,arrived.state.reports);
    room = await cold(current,room,expired);
    const beforeDuplicate = room.snapshot();
    const original = before.rawView.actions.find(action=>action.id===useClip);
    assert.equal((await issue(room,useClip,false,{original})).status,'rejected');
    assert.deepEqual(room.snapshot(),beforeDuplicate);
  });

  await t.test('same instance ID and name with different tool data rejects before writing',async()=>{
    const variant = JSON.parse(royal.bytes);
    variant.world.inventory[0].medium='different-medium';
    const bytes = Buffer.from(JSON.stringify(variant));
    const mismatch = {bytes,binding:{...royal.binding,path:'synthetic-conflict.json',packSha256:sha256(bytes)}};
    const setup = createConfig(ferry,mismatch,roomVersion,worldCarryReaderVersion);
    const {between,active} = await depart(setup,memoryStorage());
    const room = await cold(setup,active,between);
    const original = room.snapshot();
    const result = await issue(room,'advance',true);
    assert.deepEqual([result.status,result.reason.code,result.dispatchResult],['rejected','arrivalInstanceConflict',undefined]);
    assert.deepEqual(room.snapshot(),original);
    await cold(setup,room,between);
  });

  await t.test('v3 with the original reader keeps its saved binding and admission decision',async()=>{
    const v3 = createConfig(ferry,royal,'room-field-3','1');
    const {between,active} = await depart(v3,memoryStorage());
    const room = await cold(current,active,between,{previous:v3});
    assert.equal(room.opened.state.version,'room-field-3');
    assert.equal(room.opened.state.caseBindings.royal.readerVersion,'1');
    assert.equal(Object.hasOwn(room.opened.state.field,'roomItems'),false);
    const original = room.snapshot();
    const result = await issue(room,'advance',true);
    assert.deepEqual([result.status,result.reason.code],['rejected','arrivalCarryUnsupported']);
    assert.deepEqual(room.snapshot(),original);
  });
});
