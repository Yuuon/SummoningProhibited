import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import test from 'node:test';
import published from '../dist/run-config.json' with {type:'json'};
import proposed from '../dist/run-config-v2.json' with {type:'json'};
import ledger from '../docs/story-migration/ledger.json' with {type:'json'};
import {compileItinerary} from '../dist/run-itinerary.mjs';
import {roomSession} from '../dist/run-session.mjs';
import {loadRegisteredEntry,roomEntry} from '../dist/runtime-entries.mjs';
import {ACTIVE_SAVE_KEY,createActiveSaveStore} from '../dist/runtime-slot-entry.mjs';
import {createFixedRoomSession} from '../tools/fixed-case/room.mjs';

const locks = {request:(_name,_options,callback)=>callback()};
const noDraw = () => assert.fail('Cold read requested new room entropy');
const pool = refs => refs.map(caseRef=>({caseRef,weight:1}));
const refs = [...'abcdef'];
const planCases = Object.fromEntries([...refs,'s','t','z'].map(scriptId=>[scriptId,{scriptId,category:'standard'}]));
const technical = {mode:'script-pool',regular:pool(refs),chaos:pool(['z']),chaosChances:[0,0,.7,.8,.9],
  avoidConsecutiveChaos:true,replacements:[{stage:3,flags:['lock'],pool:pool(['s'])},{stage:3,flags:['lock'],pool:pool(['t'])}]};
const compile = (itinerary,cases=planCases,allowShort=false) =>
  compileItinerary(itinerary,new Set(Object.keys(cases)),cases,{roomVersion:proposed.version,allowShort});

test('ordinary and strict planners share the new probability check and the old table stays pinned',()=>{
  assert.deepEqual(published.itinerary.chaosChances,[0,.08,.16,.24,.32]);
  assert.deepEqual(proposed.itinerary.chaosChances,[0,0,.16,.24,.32]);
  for (const mode of [undefined,'script-pool']) {
    const config = {...technical,mode,replacements:[],chaosChances:proposed.itinerary.chaosChances};
    assert.equal(compile(config).generate(0).stages.length,5);
    for (const chances of [[.01,0,.16,.24,.32],[0,.08,.16,.24,.32],[0,0,0,.24,.32],
      [0,0,.16,.16,.32],[0,0,.16,.24,.2],[0,0,.16,.24,1],[0,0,.16,.24,Infinity],
      [0,0,,.24,.32],[0,0,.16,.24],[0,0]]) {
      assert.throws(()=>compile({...config,chaosChances:chances}),/新版五关混沌概率/);
    }
    for (const chances of [[0],[0,0]]) assert.equal(
      compile({...config,chaosChances:chances},planCases,true).generate(0).stages.length,chances.length);
    assert.throws(()=>compile({...config,chaosChances:[0,.08]},planCases,true),/新版五关混沌概率/);
  }
  assert.throws(()=>compile({...published.itinerary,...proposed.itinerary,mode:'script-pool'},published.cases),
    /需要 5 个不同剧本，只有 3 个/);
});

test('seed 0 exercises precedence, unentered reservations and the nonempty technical chaos pool',()=>{
  const planner = compile(technical);
  const original = planner.generate(0);
  assert.deepEqual(original.stages.map(stage=>stage.caseRef),['b','c','d','e','a']);
  assert.strictEqual(planner.enterNext(original,1,[]),original);
  const rejected = planner.replaceNext(original,2,'standard',['lock']);
  assert.equal(rejected.ok,false);
  assert.equal(rejected.reason.code,'storyRequired');
  assert.strictEqual(rejected.plan,original);

  const story = planner.enterNext(original,2,['lock']);
  const drawStep = 0x6d2b79f5;
  assert.equal(story.cursor,(original.cursor+2*drawStep)>>>0);
  assert.equal(story.stages[2].caseRef,'s');
  assert.deepEqual(story.stages.slice(3),original.stages.slice(3));
  const item = planner.replaceNext(original,2,'standard',[]);
  assert.equal(item.ok,true);
  assert.equal(item.plan.stages[2].caseRef,'f');
  assert.equal(item.plan.cursor,(original.cursor+2*drawStep)>>>0);
  assert.strictEqual(planner.enterNext(item.plan,2,[]),item.plan);
  assert.equal(planner.replaceNext(item.plan,3,'standard',[]).plan.stages[3].caseRef,'d');

  const third = planner.enterNext(original,2,[]);
  assert.equal(third.cursor,(original.cursor+3*drawStep)>>>0);
  assert.equal(third.stages[2].isChaos,true);
  const fourth = planner.enterNext(third,3,[]);
  assert.strictEqual(fourth,third);
  const fifth = planner.enterNext(fourth,4,[]);
  assert.deepEqual(fifth.stages.slice(2).map(stage=>stage.caseRef),['z','e','z']);
  assert.equal(fifth.stages[4].isChaos,true);

  const withReleased = compile(technical,{...planCases,d:{...planCases.d,category:'abnormal'}});
  assert.equal(withReleased.replaceNext(third,3,'abnormal',[]).plan.stages[3].caseRef,'d');
  const withAlias = compile({...technical,regular:pool([...refs,'b-alias'])},{...planCases,
    b:{...planCases.b,category:'abnormal'},'b-alias':{scriptId:'b',category:'abnormal'}});
  const occupied = withAlias.replaceNext(third,3,'abnormal',[]);
  assert.equal(occupied.ok,false);
  assert.equal(occupied.reason.code,'noEligibleScript');
  assert.strictEqual(occupied.plan,third);
  assert.strictEqual(compile({...technical,chaos:[]}).enterNext(original,2,[]),original);
});

function memoryStorage() {
  const rows = new Map();
  return {
    writes:0,failNextWrite:false,
    get length(){return rows.size;},
    key:index=>[...rows.keys()][index]??null,
    getItem:key=>rows.get(key)??null,
    setItem(key,value) {
      if (this.failNextWrite) {
        this.failNextWrite=false;
        throw new DOMException('Test write failure','QuotaExceededError');
      }
      rows.set(key,value);
      this.writes++;
    },
    removeItem(key){rows.delete(key);this.writes++;},
  };
}

const runCommand = (revision,actionId,args={}) => ({revision,actionId,args,type:'run'});

async function first(slot,id,args) {
  const outcome = await slot.resetRun({seed:{firstCommand:runCommand(0,id,args)}});
  assert.equal(outcome.status,'ok',outcome.error);
  return outcome;
}

function submit(slot,id,args) {
  const {expectedRawSave,expectedHomeMode} = slot.getSnapshotMeta();
  const {revision} = JSON.parse(expectedRawSave);
  return slot.commitCommand({sourceRawSave:expectedRawSave,sourceHomeMode:expectedHomeMode,sourceRevision:revision,
    buildCommand(view) {
      if (args!==undefined) return runCommand(view.revision,id,args);
      const action = view.actions.find(candidate=>candidate.id===id);
      assert(action?.enabled,`${id}: ${JSON.stringify(action?.disabledReason)}`);
      return {revision:view.revision,actionId:id,args:action.args,type:action.type};
    }});
}

async function send(slot,id,args) {
  const result = await submit(slot,id,args);
  assert.equal(result.status,'ok',`${id}: ${JSON.stringify(result.reason??result.error)}`);
  return result;
}

async function play(slot,ids) {
  let result;
  for (const id of ids) result = await send(slot,id);
  return result;
}

const bindActive = (storage,session) => createActiveSaveStore({storage,locks}).forEntry({...roomEntry,session}).slot;
const war = ['hear-war-rumor','station-barracks','read-royal-pledge','barracks-post','ask-medic','ask-registrar',
  'post-warehouse','match-wrist','match-notch','confirm-identity','hear-compensation','argue-terms','return-guest'];
const deed = ['market-broker','read-ledger','trace-ticket','broker-market','show-contract','compare-archive','read-wrist',
  'market-clinic','check-clinic','clinic-market','confirm-identity','invite-parties','hear-offer','settle-one','return-hero'];

test('explicit version routing cold reads the published room and keeps the original active owner and record',async()=>{
  const storage = memoryStorage();
  const deployed = (await loadRegisteredEntry(roomEntry)).session;
  const original = await roomSession({drawSeed:()=>7});
  const blockedEntropy = await roomSession({version:proposed.version,drawSeed:noDraw});
  assert.equal(deployed.engine.createV03Run().version,published.version);
  assert.equal(blockedEntropy.saveKey,deployed.saveKey);
  assert.equal(blockedEntropy.homeKey,deployed.homeKey);
  const slot = bindActive(storage,original);
  assert.equal((await slot.boot()).saveStatus,'missing');

  async function cold(expected,homeMode=null) {
    const bytes = storage.getItem(ACTIVE_SAVE_KEY);
    const writes = storage.writes;
    const fresh = bindActive(storage,blockedEntropy);
    const loaded = await fresh.boot();
    assert.equal(loaded.status,'ok',loaded.error);
    assert.equal(loaded.saveStatus,'verified');
    assert.equal(loaded.homeMode,homeMode);
    assert.deepEqual(loaded.state,expected.state);
    assert.deepEqual(loaded.rawView,expected.rawView);
    assert.deepEqual(loaded.current.data,JSON.parse(bytes));
    assert.equal(storage.getItem(ACTIVE_SAVE_KEY),bytes);
    assert.equal(storage.writes,writes);
    return fresh;
  }

  const prepared = await first(slot,'select',{id:'camera-1'});
  assert.equal(prepared.state.pendingSeed,7);
  const coldPreparation = await cold(prepared);
  const launched = await send(coldPreparation,'launch',{});
  const expected = [['war-field',4195786334],['market-deed',1741702388],['war-field',2376515373],
    ['war-field',669793123],['market-deed',846698085]];
  assert.equal(launched.state.version,published.version);
  assert.deepEqual(launched.state.plan.stages.map(stage=>[stage.caseRef,stage.seed]),expected);
  assert.equal(launched.state.plan.cursor,1703683426);
  const writer = bindActive(storage,original);
  assert.deepEqual((await writer.boot()).state,launched.state);
  const paused = await writer.pauseToHome({prevRevision:launched.state.revision});
  assert.equal(paused.status,'ok');
  await cold(launched,'saved');
  assert.equal((await writer.continueFromHome({prevRevision:launched.state.revision})).status,'ok');

  let result;
  for (const [index,[ref]] of expected.entries()) {
    if (index) await send(writer,'advance',{});
    result = await play(writer,ref==='war-field'?war:deed);
  }
  assert.equal(result.state.phase,'settlement');
  assert.deepEqual(result.state.reports.map(report=>report.breakdown.total),[74,72,74,74,72]);
  await cold(result);
  const returned = await send(writer,'home',{});
  assert.equal(returned.state.wallet,10);
  assert.equal(returned.state.lastSettlement.finished,true);
  assert.equal(JSON.parse(storage.getItem(ACTIVE_SAVE_KEY)).active,null);
  await cold(returned);
  const upgraded = await send(writer,'upgrade',{id:'camera-1'});
  assert.deepEqual([upgraded.state.wallet,upgraded.state.levels],[7,{'camera-1':1}]);
  await cold(upgraded);

  for (const owner of ['active','record']) {
    const foreign = memoryStorage();
    const current = {version:1,revision:1,active:null,records:{}};
    const rawSave = JSON.stringify({...returned.state,version:'room-unreleased'},null,2)+'\n';
    if (owner==='active') current.active={key:roomEntry.saveKey,rawSave,homeMode:'saved',runId:1};
    else current.records[roomEntry.saveKey]={rawSave,homeMode:null};
    const container = JSON.stringify(current);
    foreign.setItem(ACTIVE_SAVE_KEY,container);
    const unreadable = bindActive(foreign,blockedEntropy);
    const outcome = await unreadable.boot();
    assert.equal(outcome.status,'corrupt');
    assert.match(outcome.error,/不支持房间存档版本.*room-unreleased/);
    assert.notEqual((await unreadable.resetRun({seed:{firstCommand:runCommand(0,'launch')}})).status,'ok');
    assert.equal(foreign.getItem(ACTIVE_SAVE_KEY),container);
    assert.equal(foreign.writes,1);
  }

  const empty = memoryStorage();
  const noSave = bindActive(empty,blockedEntropy);
  const initial = await noSave.boot();
  assert.equal(initial.saveStatus,'missing');
  assert.equal(initial.state.version,proposed.version);
  assert.equal(empty.writes,0);
  const freshRoom = await roomSession({version:proposed.version,drawSeed:()=>7});
  const newSlot = bindActive(empty,freshRoom);
  await newSlot.boot();
  const next = await first(newSlot,'launch');
  assert.equal(next.state.version,proposed.version);
  assert.deepEqual(next.state.plan.stages.map(stage=>[stage.caseRef,stage.seed]),expected);
  assert.equal((await bindActive(empty,blockedEntropy).boot()).saveStatus,'verified');
});

const candidateData = process.env.SUMMONING_SCHEDULER_CASES;

async function fixedBinding(row) {
  const source = ledger.rows[row].candidate;
  const path = join(candidateData,source.file);
  const {configId} = JSON.parse(await readFile(path));
  return {path,contract:'legacy-v03',readerVersion:'1',bundleSha256:null,
    caseId:source.id,configId,packVersion:source.version,packSha256:source.sha256};
}

test('fixed room cold boot reads only the slot version and verifies all its bindings', {skip:!candidateData},async()=>{
  const [royal,despair,triumph] = await Promise.all(['royal-mandate.r04','despair.r04','triumph.r07'].map(fixedBinding));
  const config = (version,bindings) => ({...published,version,equipment:[],
    cases:Object.fromEntries(bindings.map(fixed=>[fixed.caseId,{fixed,category:'standard'}])),
    itinerary:{mode:'script-pool',chaos:[],chaosChances:bindings.map(()=>0),regular:pool(bindings.map(fixed=>fixed.caseId))}});
  const previous = config(published.version,[royal]);
  const current = config(proposed.version,[despair,triumph]);
  const manifest = [royal,despair,triumph];
  const saveKey = 'summoning-test-fixed-room:version-packs';
  const homeKey = saveKey+':home';

  async function open(storage,{config=current,previousConfigs=[previous],drawSeed=noDraw,readPack=readFile,slotLocks=locks}={}) {
    const room = await createFixedRoomSession({config,previousConfigs,manifest,readPack,storage,locks:slotLocks,drawSeed,slot:'version-packs'});
    assert.deepEqual([room.saveKey,room.homeKey],[saveKey,homeKey]);
    const slot = room.createSlot();
    return {slot,boot:await slot.boot()};
  }

  const oldStorage = memoryStorage();
  const old = await open(oldStorage,{config:previous,previousConfigs:[],drawSeed:()=>9});
  const oldState = (await first(old.slot,'launch')).state;
  assert.deepEqual([oldState.version,oldState.revision,oldState.field.caseId],[published.version,1,royal.caseId]);
  const newStorage = memoryStorage();
  const fresh = await open(newStorage,{drawSeed:()=>9});
  const newState = (await first(fresh.slot,'launch')).state;
  assert.deepEqual([newState.version,newState.revision,newState.field.caseId],[proposed.version,1,despair.caseId]);

  async function cold(storage,paths,{missing,changed,slotLocks}={}) {
    const raw = storage.getItem(saveKey);
    const home = storage.getItem(homeKey);
    const writes = storage.writes;
    const reads = [];
    const {boot} = await open(storage,{slotLocks,async readPack(path) {
      reads.push(path);
      if (path===missing) throw Object.assign(new Error('Unavailable test pack'),{code:'ENOENT'});
      const bytes = await readFile(path);
      return path===changed ? Buffer.concat([bytes,Buffer.from('\n')]) : bytes;
    }});
    assert.deepEqual(reads.sort(),[...paths].sort());
    assert.equal(storage.writes,writes);
    assert.equal(storage.getItem(saveKey),raw);
    assert.equal(storage.getItem(homeKey),home);
    return boot;
  }

  const oldPaths = [royal.path];
  const newPaths = [despair.path,triumph.path];
  const oldCold = await cold(oldStorage,oldPaths,{missing:despair.path});
  assert.equal(oldCold.saveStatus,'verified');
  assert.deepEqual(oldCold.state,oldState);
  const readOnly = await cold(oldStorage,oldPaths,{missing:despair.path,
    slotLocks:{request(){throw new DOMException('Test locks unavailable','NotSupportedError');}}});
  assert.equal(readOnly.status,'read-only');
  assert.deepEqual(readOnly.state,oldState);
  const newCold = await cold(newStorage,newPaths,{missing:royal.path});
  assert.equal(newCold.saveStatus,'verified');
  assert.deepEqual(newCold.state,newState);
  const empty = await cold(memoryStorage(),newPaths,{missing:royal.path});
  assert.equal(empty.saveStatus,'missing');
  assert.equal(empty.state.version,proposed.version);

  const switching = memoryStorage();
  switching.setItem(saveKey,oldStorage.getItem(saveKey));
  const movedRaw = newStorage.getItem(saveKey);
  const switchingReads = [];
  const switchingRoom = await createFixedRoomSession({config:current,previousConfigs:[previous],manifest,
    storage:switching,locks,drawSeed:noDraw,slot:'version-packs',async readPack(path) {
      switchingReads.push(path);
      if (path===royal.path) switching.setItem(saveKey,movedRaw);
      return readFile(path);
    }});
  assert.deepEqual(switchingReads,[]);
  const switchingSlot = switchingRoom.createSlot();
  assert.equal((await switchingSlot.boot()).status,'conflict-active');
  assert.equal(switching.getItem(saveKey),movedRaw);
  assert.deepEqual(switchingReads,oldPaths);
  assert.deepEqual((await switchingSlot.boot()).state,newState);
  assert.deepEqual(switchingReads.slice(1).sort(),[...newPaths].sort());
  assert.equal(switching.writes,2);

  for (const [storage,paths,missing] of [[oldStorage,oldPaths,royal.path],[newStorage,newPaths,despair.path],
    [newStorage,newPaths,triumph.path],[memoryStorage(),newPaths,despair.path]]) {
    const result = await cold(storage,paths,{missing});
    assert.equal(result.status,'engine-error');
    assert.equal(result.rawError?.code,'pack-not-found');
  }
  const invalidDigest = await cold(newStorage,newPaths,{changed:triumph.path});
  assert.equal(invalidDigest.status,'engine-error');
  assert.equal(invalidDigest.rawError?.code,'pack-digest-mismatch');

  const unknown = memoryStorage();
  unknown.setItem(saveKey,JSON.stringify({...oldState,version:'room-future'},null,2));
  unknown.setItem(homeKey,'saved');
  const unsupported = await cold(unknown,[]);
  assert.equal(unsupported.status,'corrupt');
  assert.match(unsupported.error,/不支持房间存档版本.*room-future/);
  unknown.setItem(saveKey,'');
  const blank = await cold(unknown,[]);
  assert.equal(blank.status,'corrupt');
  assert.equal(blank.saveStatus,'empty');
});

const royal = ['act_check_buckle','act_ask_caravan','e-lower-court','act_read_ledger','act_inspect_survey',
  'e-court-lower','e-lower-yard','act_identify_hero','act_talk_hero','act_persuade_hero','act_repatriate_hero'];
const despair = ['act_inspect_returned_seat_slip','e-camp-ferry','act_rollcall_ferry','e-ferry-command',
  'act_inspect_command_stay_roster','act_dispatch_adjutant','e-command-shelter','act_rollcall_shelter','e-shelter-pass',
  'act_adjutant_takeover_pass','act_identify_hero','act_talk_hero','act_confirm_handover_hero'];

test('seed 9 fixed room records the real ending and cold reads either side of the locked arrival',
  {skip:!candidateData},async()=>{
  const order = ['royal-mandate.r04','despair.r04','despair.r06','triumph.r06','triumph.r07','lost.r05'];
  const manifest = [];
  const cases = {};
  for (const row of order) {
    const fixed = await fixedBinding(row);
    manifest.push(fixed);
    cases[row] = {fixed,scriptId:row,category:'standard'};
  }
  cases['despair.r04'].events = [{on:'complete',flag:'test-stage-lock'}];
  const itinerary = {mode:'script-pool',chaosChances:proposed.itinerary.chaosChances,avoidConsecutiveChaos:true,
    regular:pool(order.slice(0,5)),chaos:[],replacements:[{stage:3,flags:['test-stage-lock'],pool:pool(order.slice(5))}]};
  const config = {...published,version:proposed.version,equipment:[],cases,itinerary};
  const previous = {...config,version:'schedule-check-only',cases:{...cases,
    'royal-mandate.r04':{...cases['royal-mandate.r04'],events:[{on:'complete',scope:'persistent',flag:'test-royal-filed'}]},
  }};

  async function open(config,storage,drawSeed=noDraw,previousConfigs=[]) {
    const session = await createFixedRoomSession({config,previousConfigs,manifest,readPack:readFile,storage,locks,drawSeed,slot:'schedule-contract'});
    const slot = session.createSlot();
    return {slot,session,boot:await slot.boot()};
  }

  const oldStorage = memoryStorage();
  const old = await open(previous,oldStorage,()=>9);
  await first(old.slot,'launch');
  const oldField = await play(old.slot,royal);
  assert.deepEqual(oldField.state.progressFlags,['test-royal-filed']);
  const oldRaw = oldStorage.getItem(old.session.saveKey);
  const oldWrites = oldStorage.writes;
  const recovered = await open(config,oldStorage,noDraw,[previous]);
  assert.equal(recovered.boot.saveStatus,'verified');
  assert.deepEqual(recovered.boot.state,oldField.state);
  assert.deepEqual(recovered.boot.state.caseBindings,oldField.state.caseBindings);
  assert.equal(recovered.session.saveKey,old.session.saveKey);
  assert.equal(recovered.session.homeKey,old.session.homeKey);
  assert.equal(oldStorage.getItem(old.session.saveKey),oldRaw);
  assert.equal(oldStorage.writes,oldWrites);

  const badStorage = memoryStorage();
  const broken = JSON.parse(oldRaw);
  broken.caseBindings[order[0]].packSha256 = '0'.repeat(64);
  const badRaw = JSON.stringify(broken,null,2)+'\n';
  badStorage.setItem(old.session.saveKey,badRaw);
  const rejected = await open(config,badStorage,noDraw,[previous]);
  assert.equal(rejected.boot.status,'corrupt');
  assert.equal(badStorage.getItem(old.session.saveKey),badRaw);
  assert.equal(badStorage.writes,1);

  const storage = memoryStorage();
  let active = await open(config,storage,()=>9,[previous]);
  const started = await first(active.slot,'launch');
  const plan = started.state.plan;
  assert.equal(started.state.version,proposed.version);
  assert.equal(started.state.history[0].draw,9);
  assert.deepEqual(plan.stages.map(stage=>[stage.caseRef,stage.seed]),[
    ['royal-mandate.r04',3655922532],['despair.r04',3529053154],['triumph.r07',2958638087],
    ['despair.r06',3949025947],['triumph.r06',2715667106],
  ]);
  assert.equal(plan.cursor,1135788955);
  await play(active.slot,royal);
  await send(active.slot,'advance',{});
  const consent = await play(active.slot,despair);
  assert.equal(consent.state.field.phase,'explore');
  assert.deepEqual(consent.state.flags,[]);
  const ended = await send(active.slot,'act_repatriate_hero');
  assert.equal(ended.state.field.phase,'complete');
  assert.deepEqual(ended.state.flags,['test-stage-lock']);
  assert.deepEqual(ended.state.plan,plan);

  const before = storage.getItem(active.session.saveKey);
  const writes = storage.writes;
  active = await open(config,storage,noDraw,[previous]);
  assert.deepEqual(active.boot.state,ended.state);
  assert.equal(storage.getItem(active.session.saveKey),before);
  assert.equal(storage.writes,writes);
  storage.failNextWrite=true;
  const failed = await submit(active.slot,'advance',{});
  assert.equal(failed.status,'write-failed');
  assert.equal(failed.dispatchResult,undefined);
  assert.equal(storage.getItem(active.session.saveKey),before);
  assert.equal(storage.writes,writes);
  const arrived = await send(active.slot,'advance',{});
  assert.deepEqual(arrived.state.plan.stages.slice(0,2),plan.stages.slice(0,2));
  assert.deepEqual(arrived.state.plan.stages.slice(3),plan.stages.slice(3));
  assert.deepEqual(arrived.state.plan.stages[2],{caseRef:'lost.r05',seed:2522371549,replacement:true});
  assert.equal(arrived.state.plan.cursor,503953285);
  assert.deepEqual([arrived.state.field.caseId,arrived.state.field.seed,arrived.state.field.elapsed],['lost-r05',2522371549,0]);
  assert.equal(storage.writes,writes+1);

  const after = storage.getItem(active.session.saveKey);
  active = await open(config,storage,noDraw,[previous]);
  assert.deepEqual(active.boot.state,arrived.state);
  assert.equal(storage.getItem(active.session.saveKey),after);
  assert.equal(storage.writes,writes+1);
});
