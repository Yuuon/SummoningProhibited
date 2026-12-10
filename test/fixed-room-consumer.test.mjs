import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync,rmSync,writeFileSync} from 'node:fs';
import {copyFile,cp,mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {promisify} from 'node:util';
import published from '../dist/run-config.json' with {type:'json'};
import {createFixedCaseConsumer} from '../tools/fixed-case/consumer.mjs';
import {createFixedRoomSession} from '../tools/fixed-case/room.mjs';

const runNode = promisify(execFile);
const root = new URL('../',import.meta.url);
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const readJson = async path => JSON.parse(await readFile(path,'utf8'));
const locks = {request:(_name,_options,callback)=>callback()};
const noDraw = () => assert.fail('Cold replay requested new entropy');
const legacyActions = ['read-arrival-stub','landing-to-office','read-watch-log','office-to-landing',
  'identify-traveller','hear-evacuation-terms','agree-to-evacuate','light-safe-passage','wait-one-hour',
  'wait-one-hour','light-safe-passage','return-lin-lan'];
const ferryActions = ['observe:sluice','talk:sluice-keeper','use:arrival-ring:echo-clip','focus:lin-lan','verify:lin-lan',
  'persuade:lin-lan','operate:sluice','wait:sluice','wait:sluice','operate:sluice','return:lin-lan'];
const lostActions = ['read-route-notice','square-arch','inspect-arrival-fold','arch-square','square-station','hear-guide',
  'station-square','match-sole','match-cloth','confirm-traveler','hear-handoff','square-station','reserve-bunk',
  'receive-guide','station-square','show-handoff','return-lost-traveler'];

function diskStorage(directory) {
  const path = key => join(directory,encodeURIComponent(key));
  return {
    writes:0,failNextWrite:false,
    getItem(key) {
      try { return readFileSync(path(key),'utf8'); }
      catch (error) { if (error.code==='ENOENT') return null; throw error; }
    },
    setItem(key,value) {
      if (this.failNextWrite) {
        this.failNextWrite=false;
        throw new DOMException('Isolated test write failure','QuotaExceededError');
      }
      writeFileSync(path(key),value);
      this.writes++;
    },
    removeItem(key) {
      rmSync(path(key),{force:true});
      this.writes++;
    },
  };
}

async function tempDir(t) {
  const directory = await mkdtemp(join(tmpdir(),'summoning-fixed-room-'));
  t.after(() => rm(directory,{recursive:true,force:true}));
  return directory;
}

async function entry(path,contract,output) {
  const bytes = await readFile(path);
  const pack = JSON.parse(bytes);
  const packSha256 = sha256(bytes);
  const summary = output && await readJson(join(output,'manifest.json'));
  if (summary) assert.equal(summary.files[`cases/${pack.id}.json`],packSha256);
  return {path,contract,caseId:pack.id,configId:pack.configId,packVersion:pack.version,
    packSha256,readerVersion:'1',bundleSha256:summary?.bundleSha256??null};
}

async function legacyEntry(directory) {
  const path = join(directory,'timed-evacuation.json');
  await copyFile(new URL('dist/cases/timed-evacuation.json',root),path);
  return entry(path,'legacy-v03');
}

function fixtureConfig(legacy,exploration,events) {
  return {...published,version:'test-fixed-room-1',exchangePoints:{'echo-clip':0},cases:{
    original:{fixed:legacy,category:'standard',events:[
      {on:'action',action:'agree-to-evacuate',flag:'original-agreed',evidence:['arrival-stub']},
      {action:'return-lin-lan',flag:'original-closed'},
    ]},
    exploration:{fixed:exploration,category:'abnormal',events},
  },itinerary:{mode:'script-pool',chaos:[],chaosChances:[0,0],
    regular:[{caseRef:'original',weight:1},{caseRef:'exploration',weight:1}]}};
}

async function open(directory,config,manifest,slot,drawSeed=noDraw) {
  const storage = diskStorage(directory);
  const room = await createFixedRoomSession({config,manifest,readPack:readFile,storage,locks,slot,drawSeed});
  const coordinator = room.createSlot();
  const boot = await coordinator.boot();
  assert.equal(storage.writes,0);
  return {room,storage,coordinator,boot,disk:()=>storage.getItem(room.saveKey)};
}

function command(view,actionId,args) {
  if (args) return {revision:view.revision,type:'run',actionId,args};
  const action = view.actions.find(candidate => candidate.id===actionId);
  assert(action?.enabled,`${actionId}: ${JSON.stringify(action?.disabledReason)}`);
  return {revision:view.revision,type:action.type,actionId,args:action.args};
}

function issue({coordinator,disk},actionId,args,revision=JSON.parse(disk()).revision) {
  const {expectedRawSave,expectedHomeMode} = coordinator.getSnapshotMeta();
  return coordinator.commitCommand({sourceRawSave:expectedRawSave,sourceHomeMode:expectedHomeMode,
    sourceRevision:revision,buildCommand:view => command(view,actionId,args)});
}

async function send(active,id,args) {
  const result = await issue(active,id,args);
  assert.equal(result.status,'ok',`${id}: ${JSON.stringify(result.reason??result.error)}`);
  assert.deepEqual(JSON.parse(active.disk()),result.state);
  return result;
}

async function play(active,ids) {
  let result;
  for (const id of ids) result = await send(active,id);
  return result;
}

async function begin(active,gear=false) {
  assert.equal(active.boot.saveStatus,'missing');
  const firstCommand = gear ? command(active.boot.rawView,'select',{id:'camera-1'}) : command(active.boot.rawView,'launch',{});
  const started = await active.coordinator.resetRun({seed:{firstCommand}});
  assert.equal(started.status,'ok',started.error);
  return gear ? send(active,'launch',{}) : started;
}

const boxItem = (bag,id) => {
  const {instanceId,x,y,rotation,usesLeft,maxUses} = bag.find(item => item.instanceId===id);
  return {instanceId,x,y,rotation,usesLeft,maxUses};
};

const lostOutput = process.env.SUMMONING_LOST_OUTPUT;
const lostTree = process.env.SUMMONING_LOST_TREE;

if (lostTree && !lostOutput) test('produce and run the Lost R04 cross-check from the reviewed commit',async t => {
  const reviewed = '7c52b3fc07f71707f036d1f82440251c1629fba3';
  const directory = await tempDir(t);
  const archive = join(directory,'reviewed.tar');
  const source = join(directory,'reviewed');
  await mkdir(source);
  await runNode('git',['-C',lostTree,'archive','--format=tar','--output='+archive,reviewed,
    'dist','tools/story-migration','docs/v04-four-tokens-proposal.md']);
  await runNode('tar',['-xf',archive,'-C',source]);
  const output = join(directory,'lost');
  await runNode(process.execPath,['tools/story-migration/lost-r04-comparison.mjs',output],{cwd:source});

  const snapshot = join(directory,'snapshot');
  await Promise.all(['dist/cases','tools','test'].map(path => mkdir(join(snapshot,path),{recursive:true})));
  const files = await readdir(new URL('dist/',root));
  const runtimeFiles = files.filter(name=>!name.startsWith('.') && /\.(mjs|json)$/.test(name));
  await Promise.all([
    ...runtimeFiles.map(name => copyFile(new URL('dist/'+name,root),join(snapshot,'dist',name))),
    ...['catalog.json','timed-evacuation.json'].map(name =>
      copyFile(new URL('dist/cases/'+name,root),join(snapshot,'dist/cases',name))),
    cp(new URL('tools/fixed-case/',root),join(snapshot,'tools/fixed-case'),{recursive:true}),
    copyFile(new URL(import.meta.url),join(snapshot,'test/fixed-room-consumer.test.mjs')),
  ]);
  // Only the approved exploration reader enters the temporary B2 snapshot.
  await copyFile(join(source,'dist/system-exploration.mjs'),join(snapshot,'dist/system-exploration.mjs'));
  const env = {...process.env,SUMMONING_LOST_OUTPUT:output};
  delete env.NODE_TEST_CONTEXT;
  const {stdout} = await runNode(process.execPath,['--test',join(snapshot,'test/fixed-room-consumer.test.mjs')],{env});
  assert.match(stdout,/the reviewed Lost R04 bytes tell the same story/);
  t.diagnostic(stdout.trim());
});

if (!lostOutput) test('fixed room loads original and compiled Night Ferry through its public slot',async t => {
  const directory = await tempDir(t);
  const output = join(directory,'compiled');
  await runNode(process.execPath,['tools/story-migration/cli.mjs','compile','dist/cases/timed-evacuation-exploration.json',
    'docs/story-migration/ferry-reference.json','docs/story-migration/comparison-approvals.json',output],{cwd:root});
  const legacy = await legacyEntry(directory);
  const ferry = await entry(join(output,'cases/timed-evacuation-exploration.json'),'system-exploration',output);
  const manifest = [legacy,ferry];
  const config = fixtureConfig(legacy,ferry,[
    {on:'action',action:'operate:sluice',flag:'gate-operated'},
    {action:'return:lin-lan',flag:'exploration-closed',scope:'persistent',evidence:['arrival-stub']},
  ]);

  await t.test('seed 7 crosses empty, resumes the fixed slot and publishes each outcome once',async () => {
    let active = await open(directory,config,manifest,'empty',()=>7);
    const start = await begin(active);
    const {plan} = start.state;
    assert.equal(start.state.history[0].draw,7);
    assert.deepEqual(plan.stages.map(({caseRef,seed})=>[caseRef,seed]),[['original',266108690],['exploration',3002305430]]);
    assert.deepEqual(start.state.bag,[]);
    const first = await play(active,legacyActions);
    assert.deepEqual(first.state.flags,['original-agreed','original-closed']);
    assert.equal(first.state.field.elapsed,11);
    assert.equal(first.rawView.run.phase,'between');
    assert.deepEqual(first.state.reports.map(report=>report.breakdown.total),[64]);

    active = await open(directory,config,manifest,'empty');
    assert.deepEqual(active.boot.state,first.state);
    const second = await send(active,'advance',{});
    assert.deepEqual(second.state.plan,plan);
    assert.deepEqual([second.state.index,second.state.field.seed,second.rawView.elapsed],[1,3002305430,0]);
    assert.equal(second.state.field.caseId,ferry.caseId);
    assert.equal(second.state.field.revision,0);
    const pending = await play(active,ferryActions.slice(0,-1));
    assert.deepEqual(pending.state.flags,['original-agreed','original-closed','gate-operated']);
    assert.equal(pending.state.field.elapsed,10);
    assert.equal(pending.state.bag[0].usesLeft,1);

    active = await open(directory,config,manifest,'empty',()=>7);
    assert.deepEqual(active.boot.state,pending.state);
    const before = active.disk();
    const stale = await issue(active,'return:lin-lan',undefined,pending.state.revision-1);
    assert.equal(stale.status,'conflict-recovered');
    assert.equal(stale.dispatchResult,undefined);
    assert.equal(active.storage.writes,0);
    assert.equal(active.disk(),before);

    active.storage.failNextWrite=true;
    const failed = await issue(active,'return:lin-lan');
    assert.equal(failed.status,'write-failed');
    assert.equal(failed.dispatchResult,undefined);
    assert.equal(active.storage.writes,0);
    assert.equal(active.disk(),before);
    assert.deepEqual(JSON.parse(active.disk()).progressFlags,[]);
    assert.equal(JSON.parse(active.disk()).reports.length,1);

    const complete = await send(active,'return:lin-lan');
    assert.equal(complete.rawView.run.phase,'settlement');
    assert.deepEqual(complete.state.progressFlags,['exploration-closed']);
    assert.deepEqual(complete.rawView.run.reports.map(report=>report.breakdown.total),[64,66]);
    assert.equal(complete.state.field.report.score,66);
    assert.equal(complete.rawView.run.reports[1].breakdown.elapsed,10);
    assert.match(complete.rawView.run.reports[1].outcome.result,/侧闸步道开放/);
    assert.equal(complete.state.wallet,0);

    active = await open(directory,config,manifest,'empty',()=>7);
    assert.deepEqual(active.boot.state,complete.state);
    const home = await send(active,'home',{});
    assert.equal(home.state.wallet,4);
    assert.deepEqual(home.state.lastSettlement.reports,complete.state.reports);
    const settledRaw = active.disk();
    active = await open(directory,config,manifest,'empty');
    const duplicate = await issue(active,'home',{});
    assert.equal(duplicate.status,'rejected');
    assert.equal(duplicate.dispatchResult,undefined);
    assert.equal(active.storage.writes,0);
    assert.equal(active.disk(),settledRaw);
    assert.equal(active.boot.state.wallet,4);
  });

  await t.test('carried camera is preserved on refusal; a used exploration item survives supported arrival',async () => {
    let active = await open(directory,config,manifest,'camera',()=>7);
    const start = await begin(active,true);
    const camera = {instanceId:'camera-1',x:0,y:0,rotation:0,usesLeft:5,maxUses:5};
    assert.deepEqual(boxItem(start.state.bag,'camera-1'),camera);
    await play(active,legacyActions);
    active = await open(directory,config,manifest,'camera');
    assert.deepEqual(boxItem(active.boot.state.field.items,'camera-1'),camera);
    const before = active.disk();
    const blocked = await issue(active,'advance',{});
    assert.equal(blocked.status,'rejected');
    assert.equal(blocked.reason.code,'arrivalCarryUnsupported');
    assert.equal(blocked.dispatchResult,undefined);
    assert.equal(active.storage.writes,0);
    assert.equal(active.disk(),before);

    active = await open(directory,config,manifest,'used-item',()=>1);
    const from = await begin(active);
    assert.equal(from.state.field.caseId,ferry.caseId);
    assert.equal(from.state.bag[0].usesLeft,2);
    const outgoing = await play(active,ferryActions);
    const clip = {instanceId:'echo-clip',x:0,y:0,rotation:0,usesLeft:1,maxUses:2};
    assert.deepEqual(boxItem(outgoing.state.bag,'echo-clip'),clip);
    active = await open(directory,config,manifest,'used-item');
    const arrived = await send(active,'advance',{});
    assert.equal(arrived.state.field.caseId,legacy.caseId);
    assert.deepEqual(boxItem(arrived.state.field.items,'echo-clip'),clip);
    await send(active,legacyActions[0]);
    active = await open(directory,config,manifest,'used-item');
    assert.deepEqual(boxItem(active.boot.state.bag,'echo-clip'),clip);
  });

  await t.test('fixed advance with legacy inventory',async t => {
    const clip = {instanceId:'echo-clip',itemId:'echo-clip',label:'回声夹',origin:'world',
      width:1,height:1,rotatable:false,maxUses:2};
    const parcel = {instanceId:'a-local-parcel',itemId:'local-parcel',label:'本关物件',origin:'world',
      width:1,height:1,rotatable:false,maxUses:null};

    const pickupId = 'collect-local-item';

    async function prepare(slot,item,{pickup=false}={}) {
      const pack = await readJson(legacy.path);
      pack.inventory = {items:[item],initial:pickup?[]:[item.instanceId],tools:[],targets:[],endpoints:[],discardable:[]};
      if (pickup) {
        pack.actions.push({id:pickupId,type:'pickup',instanceId:item.instanceId,at:pack.start,
          target:'arrival-clerk',label:'向登记员领取'+item.label,cost:1,entry:'hotspot'});
        pack.hotspots[pack.start].find(point=>point.id==='arrival-clerk').actions.push(pickupId);
      }
      const path = join(directory,`${slot}-legacy.json`);
      await writeFile(path,JSON.stringify(pack));
      const arrival = await entry(path,'legacy-v03');
      const setup = fixtureConfig(arrival,ferry,config.cases.exploration.events);
      setup.exchangePoints[item.itemId] = 0;
      if (pickup) setup.equipment = [...setup.equipment,{cost:1,points:1,item:{...clip,origin:'bureau'},upgrades:[]}];
      const reopen = (seed=noDraw,save=slot) => open(directory,setup,[arrival,ferry],save,seed);
      const from = await reopen(()=>1);
      await begin(from);
      const outgoing = await play(from,ferryActions);
      assert.equal(outgoing.state.phase,'between');
      const carried = {...clip,x:0,y:0,rotation:0,usesLeft:1};
      assert.deepEqual(outgoing.state.bag,[carried]);
      return {reopen,carried,outgoing:outgoing.state};
    }

    await t.test('anchors the carried clip and puts the local parcel in the next cell',async () => {
      const {reopen,carried,outgoing} = await prepare('fixed-room-parcel',parcel);
      let active = await reopen();
      const before = active.disk();
      active.storage.failNextWrite = true;
      const failed = await issue(active,'advance',{});
      assert.equal(failed.status,'write-failed',JSON.stringify(failed.reason));
      assert.equal(failed.dispatchResult,undefined);
      assert.equal(active.storage.writes,0);
      assert.equal(active.disk(),before);

      const arrived = await send(active,'advance',{});
      const local = {...parcel,x:1,y:0,rotation:0,usesLeft:null};
      assert.deepEqual(arrived.state.plan,outgoing.plan);
      assert.deepEqual(arrived.state.field.items,[carried,local]);
      assert.deepEqual(arrived.rawView.run.bag,[carried,local]);
      assert.equal(arrived.rawView.elapsed,0);
      assert.equal(active.storage.writes,1);

      const saved = active.disk();
      active = await reopen();
      assert.deepEqual(active.boot.state,arrived.state);
      const stale = await issue(active,'advance',{},outgoing.revision);
      assert.equal(stale.status,'conflict-recovered');
      assert.equal(stale.dispatchResult,undefined);
      const repeated = await issue(active,'advance',{});
      assert.equal(repeated.status,'rejected');
      assert.equal(repeated.dispatchResult,undefined);
      assert.equal(active.storage.writes,0);
      assert.equal(active.disk(),saved);

      const empty = await reopen(()=>7,'fixed-room-parcel-empty');
      const emptyArrival = await begin(empty);
      assert.deepEqual(emptyArrival.state.field.items,[{...local,x:0}]);
      assert.deepEqual(emptyArrival.rawView.run.bag,emptyArrival.state.field.items);
    });

    await t.test('rejects different item IDs sharing a name and instance ID before writing',async () => {
      const conflicting = {...clip,itemId:'local-clip'};
      const {reopen} = await prepare('fixed-room-collision',conflicting);
      const alone = await reopen(()=>7,'fixed-room-collision-empty');
      const aloneArrival = await begin(alone);
      assert.deepEqual(aloneArrival.state.field.items,[{...conflicting,x:0,y:0,rotation:0,usesLeft:2}]);

      const active = await reopen();
      const before = active.disk();
      const result = await issue(active,'advance',{});
      assert.equal(result.status,'rejected');
      assert.equal(result.reason.code,'arrivalInstanceConflict');
      assert.match(result.reason.text,/echo-clip/);
      assert.equal(result.dispatchResult,undefined);
      assert.equal(active.storage.writes,0);
      assert.equal(active.disk(),before);
    });

    await t.test('deduplicates a matching definition without refilling the carried instance',async () => {
      const {reopen,carried} = await prepare('fixed-room-same-item',clip);
      const active = await reopen();
      const arrived = await send(active,'advance',{});
      assert.deepEqual(arrived.state.field.items,[carried]);
      assert.deepEqual((await reopen()).boot.state.bag,[carried]);
    });

    await t.test('rejects a pickup instance conflict and leaves the item claimable on empty arrival',async () => {
      const seal = {...clip,itemId:'local-seal',label:'印章',maxUses:null};
      const {reopen,carried,outgoing} = await prepare('fixed-room-pickup-conflict',seal,{pickup:true});
      let active = await reopen();
      const before = active.disk();
      const blocked = await issue(active,'advance',{});
      assert.equal(blocked.status,'rejected',JSON.stringify(blocked.state?.field?.taken));
      assert.equal(blocked.reason.code,'arrivalInstanceConflict');
      assert.equal(blocked.dispatchResult,undefined);
      assert.equal(active.storage.writes,0);
      assert.equal(active.disk(),before);
      active = await reopen();
      assert.deepEqual(active.boot.state,outgoing);
      assert.deepEqual(active.boot.state.bag,[carried]);

      const supply = await send(active,'resupply',{});
      assert.deepEqual(supply.state.bag,[]);
      assert.equal(supply.state.points,1);
      const supplyRaw = active.disk();
      const supplyWrites = active.storage.writes;
      const exchange = await issue(active,'exchange',{id:seal.instanceId});
      assert.equal(exchange.status,'rejected');
      assert.equal(exchange.dispatchResult,undefined);
      assert.equal(active.storage.writes,supplyWrites);
      assert.equal(active.disk(),supplyRaw);

      const arrived = await send(active,'advance',{});
      assert.deepEqual(arrived.state.field.taken,[]);
      assert.deepEqual(arrived.state.field.items,[]);
      active = await reopen();
      assert.deepEqual(active.boot.state,arrived.state);
      const pickup = active.boot.rawView.actions.find(action=>action.id===pickupId);
      assert(pickup?.enabled);
      assert.equal(pickup.itemId,seal.itemId);
      const received = await send(active,pickupId);
      assert.deepEqual(received.state.field.taken,[seal.instanceId]);
      assert.deepEqual(received.state.bag,[{...seal,x:0,y:0,rotation:0,usesLeft:null}]);
      const restored = await reopen();
      assert.deepEqual(restored.boot.state,received.state);
      assert(!restored.boot.rawView.actions.some(action=>action.id===pickupId));
    });

    await t.test('marks a matching pickup as taken and preserves its remaining use',async () => {
      const {reopen,carried} = await prepare('fixed-room-pickup-match',clip,{pickup:true});
      const arrived = await send(await reopen(),'advance',{});
      assert.deepEqual(arrived.state.field.taken,[clip.instanceId]);
      assert.deepEqual(arrived.state.field.items,[carried]);
      assert(!arrived.rawView.actions.some(action=>action.id===pickupId));
      assert.deepEqual((await reopen()).boot.state,arrived.state);
    });

    await t.test('leaves the previous save intact when the box really is full',async () => {
      const {reopen} = await prepare('fixed-room-full',{...parcel,width:3,height:3});
      const active = await reopen();
      const before = active.disk();
      for (let i=0;i<2;i++) {
        const result = await issue(active,'advance',{});
        assert.equal(result.status,'rejected');
        assert.equal(result.reason.code,'arrivalBoxFull');
        assert.equal(result.dispatchResult,undefined);
      }
      assert.equal(active.storage.writes,0);
      assert.equal(active.disk(),before);
    });
  });

  await t.test('a replacement with new bytes and the same version cannot replay the fixed room',async () => {
    const original = diskStorage(directory).getItem('summoning-test-fixed-room:empty');
    const changed = await readJson(ferry.path);
    changed.story.endings[0].result+='（试验改字）';
    const changedPath = join(directory,'changed-ferry.json');
    await writeFile(changedPath,JSON.stringify(changed));
    const replacement = await entry(changedPath,ferry.contract);
    assert.equal(replacement.packVersion,ferry.packVersion);
    const wrong = fixtureConfig(legacy,replacement,config.cases.exploration.events);
    const rejected = await open(directory,wrong,[legacy,replacement],'empty');
    assert.equal(rejected.boot.status,'corrupt');
    assert.equal(rejected.disk(),original);
    assert.equal(rejected.storage.writes,0);
  });
});

if (!lostOutput) test('pending disposition diagnostics reject direct return commands',async t => {
  const directory = await tempDir(t);
  const fixtures = new URL('./fixtures/pending-disposition/',import.meta.url);
  const scene = await readJson(new URL('scene.json',fixtures));
  const ledger = await readJson(new URL('docs/story-migration/ledger.json',root));
  const outline = await readFile(new URL(ledger.outline.file,root));
  assert.equal(sha256(outline),ledger.outline.sha256);

  async function refuse(active,{state,rawView},controlled) {
    assert.equal(state.phase,'field');
    assert.equal(state.field.position,'test-site');
    assert.equal(state.field.selected,'subject');
    assert.deepEqual(rawView.identity,{confirmed:true,suspectId:'subject',verifiedSources:['record-a','record-b']});
    assert.deepEqual(state.field.passages.passage,{verified:true});
    assert.equal(state.field.people.subject,controlled?'controlled':undefined);
    assert.equal(state.field.consentReceipt??null,null);
    assert.equal(state.field.report,null);
    assert.deepEqual(state.reports,[]);

    const original = active.disk();
    const writes = active.storage.writes;
    const {expectedRawSave,expectedHomeMode} = active.coordinator.getSnapshotMeta();
    assert.equal(expectedRawSave,original);
    const result = await active.coordinator.commitCommand({sourceRawSave:expectedRawSave,sourceHomeMode:expectedHomeMode,
      sourceRevision:state.revision,
      buildCommand:()=>({revision:state.revision,type:'interact',actionId:'return:subject',args:{targetId:'subject'}}),
    });
    assert.equal(result.status,'rejected');
    assert.deepEqual(result.reason,{code:'worldConditionRequired',text:'尚无送还依据。'});
    assert.equal(result.dispatchResult,undefined);
    assert.deepEqual(result.rawView,rawView);
    assert.equal(active.storage.writes,writes);
    assert.equal(active.disk(),original);
  }

  for (const name of ['royal-mandate-r06','despair-r13']) await t.test(name,async () => {
    const source = await readJson(new URL(name+'.json',fixtures));
    assert.equal(source.rowId.replace('.','-'),name);
    const [templateId,row] = source.rowId.split('.r');
    const template = ledger.templates.find(item=>item.id===templateId);
    assert.equal(ledger.rows[source.rowId].status,'forced-pending');
    assert.equal(source.cells,template.columns.split(':').map(column=>column+Number(row)).join(':'));
    assert.equal(source.scope,'technical-only');
    assert.equal(source.disposition,'pending');
    // The source digest covers the original Markdown row without its line terminator.
    const section = outline.toString('utf8').split(/(?=^#{2,3} )/m).find(text=>text.startsWith('### '+template.title+'\n'));
    const matching = section.split(/\r?\n/).filter(line=>Number(/^\|\s*(\d+)\s*\|/.exec(line)?.[1])===Number(row));
    assert.equal(matching.length,1);
    assert.equal(sha256(matching[0]),source.sourceSha256);

    const id = 'test-pending-'+name;
    const path = join(directory,id+'.json');
    await writeFile(path,JSON.stringify({...scene,id,configId:id,version:'technical-1',source}));
    const fixed = await entry(path,'system-exploration');
    const manifest = [fixed];
    const consumer = createFixedCaseConsumer({manifest,readPack:readFile});
    const loaded = await consumer.loadCase(fixed);
    assert.deepEqual(loaded.pack.source,source);
    assert.deepEqual(loaded.pack.world,scene.world);
    assert.equal(loaded.pack.story,undefined);

    const config = {...published,version:'test-pending-disposition-1',equipment:[],exchangePoints:{},
      cases:{[id]:{fixed,category:template.domain}},
      itinerary:{mode:'script-pool',chaos:[],chaosChances:[0],regular:[{caseRef:id,weight:1}]}};
    let active = await open(directory,config,manifest,id,()=>7);
    const start = await begin(active);
    assert.equal(start.state.field.caseId,id);
    const ready = await play(active,['observe:record-a','observe:record-b','observe:passage','focus:subject','verify:subject']);
    await refuse(active,ready,false);
    active = await open(directory,config,manifest,id);
    assert.deepEqual(active.boot.state,ready.state);
    await refuse(active,active.boot,false);

    const controlled = await play(active,['confront:subject','secure:subject']);
    await refuse(active,controlled,true);
    active = await open(directory,config,manifest,id);
    assert.deepEqual(active.boot.state,controlled.state);
    await refuse(active,active.boot,true);
  });
});

if (lostOutput) test('the reviewed Lost R04 bytes tell the same story in a fixed room and standalone',async t => {
  const directory = await tempDir(t);
  const legacy = await legacyEntry(directory);
  const lost = await entry(join(lostOutput,'cases/lost-r04-comparison.json'),'system-exploration',lostOutput);
  assert.equal(lost.packSha256,'0d7e22fff57fd3f3f2edc1e59cc261c9deb5edc035647b487cc002591ca5ecfc');
  assert.equal(lost.bundleSha256,'c84a17f8efd855d7370bd5cd6e4f907961790b4f5574424b6e8e71c982fe6a31');
  const map = await readJson(join(lostOutput,'source-map.json'));
  const runtimeIds = new Map(Object.entries({...map.actions,...map.edges}).map(([id,value])=>[value.id,id]));
  const manifest = [legacy,lost];
  const config = fixtureConfig(legacy,lost,[
    {on:'action',action:runtimeIds.get('receive-guide'),flag:'guide-sheltered',evidence:['guide-sheltered']},
    {on:'action',action:runtimeIds.get('show-handoff'),flag:'handoff-accepted',evidence:['lost-consent']},
    {action:runtimeIds.get('return-lost-traveler'),flag:'lost-closed',scope:'persistent'},
  ]);
  let active = await open(directory,config,manifest,'lost',()=>7);
  await begin(active);
  await play(active,legacyActions);
  const arrived = await send(active,'advance',{});
  assert.equal(arrived.state.field.caseId,lost.caseId);
  assert.equal(arrived.rawView.elapsed,0);
  const standalone = createFixedCaseConsumer({manifest,readPack:readFile});
  let single = await standalone.createRun(lost,arrived.state.field.seed);
  const checkpoints = {'receive-guide':[14,15],'show-handoff':[16,17],'return-lost-traveler':[17,17]};
  for (const sourceId of lostActions) {
    const id = runtimeIds.get(sourceId);
    const result = single.submit(command(single.view(),id));
    assert(result.ok,id);
    single = result.session;
    const inRoom = await send(active,id);
    assert.deepEqual(inRoom.state.field,JSON.parse(single.raw).state,sourceId);
    assert.deepEqual(inRoom.rawView.consentReceipt,single.view().consentReceipt,sourceId);
    const text = scene => scene?.beats.map(({speakerId,text})=>({speakerId,text}));
    assert.deepEqual(text(inRoom.dispatchResult.scene),text(result.scene),sourceId);

    if (!Object.hasOwn(checkpoints,sourceId)) continue;
    const [revision,elapsed] = checkpoints[sourceId];
    assert.deepEqual([inRoom.state.field.revision,inRoom.rawView.elapsed],[revision,elapsed]);
    active = await open(directory,config,manifest,'lost');
    single = await standalone.loadSave(single.raw);
    assert.deepEqual(active.boot.state.field,JSON.parse(single.raw).state);
    assert.deepEqual(text(active.room.engine.review(active.boot.state,active.boot.state.revision)),text(single.review(revision)));
    assert.equal(active.storage.writes,0);
    if (sourceId==='receive-guide') {
      assert(active.boot.state.flags.includes('guide-sheltered'));
      assert.equal(active.boot.rawView.consentReceipt,null);
    }
    if (sourceId==='show-handoff') {
      assert(active.boot.state.flags.includes('handoff-accepted'));
      assert.equal(active.boot.rawView.consentReceipt.consent,true);
      assert.equal(active.boot.state.field.report,null);
    }
  }
  assert.deepEqual(active.boot.rawView.run.reports.map(report=>report.breakdown.total),[64,90]);
  assert.deepEqual(active.boot.state.progressFlags,['lost-closed']);
  assert.equal(active.boot.state.field.report.returnAuthorization.kind,'voluntary');
  assert(active.room.engine.reviewField(active.boot.state).evidence.has('guide-sheltered'));
});
