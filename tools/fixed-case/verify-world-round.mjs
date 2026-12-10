import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {cpSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const repo = fileURLToPath(new URL('../../',import.meta.url));
const parent = 'ad6ccbdb73b3f59aa25f6d0154fb669754713aec';
const world = '9e490e804e51eddba51768071e4f08c94aab2ce9';
const routesCommit = 'af1a20e2a2e67a0dac75037826882e1761050104';
const readerVersion = 'world-9e490e8';
const worldReaderPath = 'world/dist/system-exploration.mjs';
const roomVersion = 'room-field-3';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const moduleAt = path => import(pathToFileURL(path));
const origin = 'http://localhost:19871/';
const probeModule = 'b2/tools/fixed-case/world-round-probe.mjs';

// Order here is the registration order. The room planner owns the draw order.
const reviewed = [
  ['war','expedition-r05','expedition-r05-comparison',
    '14f7c7eb5d0783a04cdb0155a925ce7e36d020763a5b7d67a8ffd0d3bf9e2b1c','a2d098095b8cca0cfba3f518442d38af0b96f1399e88dbd9a1c33da04f4b5955'],
  ['lost','lost-r04','lost-r04-comparison',
    '0d7e22fff57fd3f3f2edc1e59cc261c9deb5edc035647b487cc002591ca5ecfc','c84a17f8efd855d7370bd5cd6e4f907961790b4f5574424b6e8e71c982fe6a31'],
  ['royal-mandate','royal-r04','royal-mandate-justice-comparison',
    'a10d6475b63eb05277cbe2aa359dfb5ebed637579a11bb5c0247c01136e02823','dd7f88168e67d7bf23c55d4de7cf97474e46096b196c52534a361aee75fc1401'],
  ['despair','despair-relief','despair-r04-comparison',
    '914b1a0fb6b3aee931822c47895224e026f4228e2b79f408ed1d631995a3e258','f7651784412402e41cb9b76a78858be034a5eee3471581793a241cc0f835b0a3'],
  ['triumph','triumph','triumph-r06-comparison',
    'acdbba5f66ce47a13dc81ac3d49936b28903b6f4645716fa8e39a38d83923f47','6f0f367e662125f0aca9eec5ff55fbf78279a8b8484772321edf99e6ea7cc154'],
];
const expected = [
  ['war',266108690,16,86],['triumph',3002305430,13,88],['royal-mandate',1741702388,10,90],
  ['lost',1030470827,17,90],['despair',3134562008,13,92],
];

function extract(root,dir,commit,paths) {
  const archive = join(root,dir+'.tar');
  mkdirSync(join(root,dir));
  execFileSync('/usr/bin/git',['-C',repo,'archive','--output='+archive,commit,...paths],{stdio:['ignore','pipe','pipe']});
  execFileSync('/usr/bin/tar',['-xf',archive,'-C',join(root,dir)]);
  rmSync(archive);
}

async function fixtures(root,drafts) {
  extract(root,'world',world,['dist','docs','tools/story-migration']);
  extract(root,'parent',parent,['dist','tools/fixed-case']);
  extract(root,'routes',routesCommit,['tools/gap-acceptance/routes.mjs']);
  for (const dir of ['b2','b2/tools','packs']) mkdirSync(join(root,dir));
  for (const dir of ['dist','tools/fixed-case']) cpSync(join(repo,dir),join(root,'b2',dir),{recursive:true});
  const json = path => JSON.parse(readFileSync(join(root,path)));
  assert.equal(sha256(readFileSync(join(root,worldReaderPath))),
    '30921644469903b16dc6b5924bf426ef9ad6a4f40e8cd289352ebaae5ea17168');
  const {digest} = await moduleAt(join(root,'world/tools/story-migration/producer.mjs'));
  const {worldRoutes} = await moduleAt(join(root,'routes/tools/gap-acceptance/routes.mjs'));
  const routes = {
    war:worldRoutes['war.r05'].find(route=>route.id==='optimal').actions,
    lost:worldRoutes['lost.r04'].find(route=>route.id==='arch-first').actions,
    'royal-mandate':('act_check_buckle act_ask_caravan e-lower-court act_read_ledger act_inspect_survey '+
      'e-court-lower e-lower-yard act_identify_hero act_talk_hero act_persuade_hero act_repatriate_hero').split(' '),
    despair:('act_inspect_returned_seat_slip e-camp-ferry act_rollcall_ferry e-ferry-command act_inspect_command_stay_roster '+
      'act_dispatch_adjutant e-command-shelter act_rollcall_shelter e-shelter-pass act_adjutant_takeover_pass '+
      'act_identify_hero act_talk_hero act_confirm_handover_hero act_repatriate_hero').split(' '),
    triumph:('act_ask_unclaimed_banner act_inspect_repair_crest e-stall-archive act_inspect_banner_receipt act_inspect_war_end '+
      'e-archive-court act_inspect_oath_expiry e-court-stall act_witness_flag_return act_identify_hero act_urge_leave_hero '+
      'act_talk_hero act_confirm_handover_hero act_repatriate_hero').split(' '),
  };
  const {templates} = json('world/docs/story-migration/ledger.json');
  const published = json('parent/dist/run-config.json');
  const proposed = json('parent/dist/run-config-v2.json');
  const manifest = [], cases = {}, actions = {};
  for (const [scriptId,builder,caseId,packSha256,bundleSha256] of reviewed) {
    const dir = 'packs/'+builder;
    const path = dir+'/cases/'+caseId+'.json';
    const single = scriptId==='war' || scriptId==='lost';
    execFileSync(process.execPath,[join(root,'world/tools/story-migration',builder+'-comparison.mjs'),
      ...(single ? [] : [drafts]),join(root,dir)],{cwd:join(root,'world')});
    const producer = json(dir+'/manifest.json');
    const mapPath = dir+'/'+(single ? 'source-map.json' : 'source-maps/'+caseId+'.json');
    const sourceMap = json(mapPath);
    const pack = json(path);
    const binding = {contract:'system-exploration',caseId,configId:pack.configId,packVersion:pack.version,
      packSha256,readerVersion:'1',bundleSha256};
    assert.equal(sha256(readFileSync(join(root,path))),packSha256,caseId);
    if (single) {
      assert.equal(producer.bundleSha256,bundleSha256);
      assert.equal(digest(producer.files),bundleSha256);
      assert.equal(producer.files['cases/'+caseId+'.json'],packSha256);
      assert.equal(sha256(readFileSync(join(root,mapPath))),producer.files['source-map.json']);
    } else {
      assert.deepEqual(producer.find(row=>row.caseId===caseId),{...binding,path:'cases/'+caseId+'.json'});
      assert.equal(digest({packSha256,sourceMap}),bundleSha256);
    }
    assert.deepEqual(pack.world.inventory,[]);
    const fixed = {...binding,readerVersion};
    manifest.push({...fixed,path});
    cases[scriptId] = {scriptId,category:templates.find(row=>row.id===scriptId).domain,fixed};
    const mapped = new Map(Object.entries({...sourceMap.actions,...sourceMap.edges}).map(([id,ref])=>[ref.id,id]));
    actions[scriptId] = routes[scriptId].map(id=>{
      assert.ok(mapped.has(id),caseId+' source map: '+id);
      return mapped.get(id);
    });
  }
  const config = {...published,version:roomVersion,cases,itinerary:{...proposed.itinerary,mode:'script-pool',
    regular:Object.keys(cases).map(caseRef=>({caseRef,weight:1})),chaos:[],replacements:[],avoidConsecutiveChaos:true}};
  assert.deepEqual(config.itinerary.chaosChances,[0,0,.16,.24,.32]);

  const caseId = 'timed-evacuation-exploration';
  const ferryPath = 'b2/dist/cases/'+caseId+'.json';
  const ferry = {contract:'system-exploration',caseId,configId:caseId,packVersion:caseId+'-2',readerVersion:'1',
    packSha256:'e57201ed363eeaa17bfc827708e4ba118a5633e7d877af6b75f4aa57aec9c768',bundleSha256:null};
  assert.equal(sha256(readFileSync(join(root,'parent/dist/cases',caseId+'.json'))),ferry.packSha256);
  manifest.push({...ferry,path:ferryPath});
  const old = {...published,cases:{ferry:{category:'abnormal',scriptId:'ferry',fixed:ferry}},exchangePoints:{'echo-clip':0},
    itinerary:{mode:'script-pool',regular:[{caseRef:'ferry',weight:1}],chaos:[],chaosChances:[0]}};
  const previousConfigs = [old,{...old,version:proposed.version}];
  const data = {config,previousConfigs,manifest,readerVersion,actions};
  writeFileSync(join(root,'round.json'),JSON.stringify(data));
  return {data,ferryPath};
}

function memory() {
  const rows = new Map();
  return {getItem:key=>rows.get(key)??null,setItem:(key,value)=>rows.set(key,value),removeItem:key=>rows.delete(key)};
}

function ok(result) {
  assert.equal(result.status,'ok',result.error??result.reason?.text);
  return result;
}

async function verify(invoke,reload,data,ferryPath,oldSaves) {
  const open = options => invoke('open',options);
  const send = async (...args) => ok(await invoke('send',...args));
  const stats = () => invoke('stats');
  const newPaths = data.manifest.filter(row=>row.path!==ferryPath).map(row=>row.path).sort();
  async function cold(expected,options={},reads=newPaths) {
    const before = (await stats()).snapshot.slice(0,2);
    await reload();
    const actual = ok(await open(options));
    assert.equal(actual.saveStatus,'verified');
    assert.deepEqual(actual.state,expected.state);
    assert.deepEqual(actual.view,expected.view);
    const after = await stats();
    assert.deepEqual(after.snapshot,[...before,0]);
    assert.deepEqual(after.reads.sort(),reads);
    assert.equal(after.draws,0);
    assert.equal(after.worldReaderUses,expected.state.version===roomVersion?5:0);
  }
  async function blocked({name,path,reads}) {
    const bytes = (await stats()).snapshot.slice(0,2);
    for (const [kind,packError] of [['missing','pack-not-found'],['changed','pack-digest-mismatch']]) {
      await reload();
      const rejected = await open({name,fault:{path,kind}});
      assert.deepEqual([rejected.status,rejected.readOnly,rejected.packError],['engine-error',true,packError]);
      const after = await stats();
      assert.deepEqual(after.snapshot,[...bytes,0]);
      assert.deepEqual(after.reads.sort(),reads);
      assert.equal(after.draws,0);
      assert.equal(after.worldReaderUses,0);
    }
  }

  assert.equal(ok(await open({seed:7})).saveStatus,'missing');
  let current = await send('launch',{});
  assert.deepEqual(current.state.plan.stages,expected.map(([caseRef,seed])=>({caseRef,seed,isChaos:false})));
  assert.equal(current.state.version,roomVersion);
  assert.deepEqual(current.state.caseBindings,Object.fromEntries(Object.entries(data.config.cases).map(([id,row])=>[id,row.fixed])));
  assert.equal((await stats()).draws,1);
  assert.equal((await stats()).worldReaderUses,5);
  for (const [index,[scriptId,seed,elapsed,score]] of expected.entries()) {
    if (index) current = await send('advance',{});
    assert.deepEqual([current.state.index,current.state.field.seed,current.view.elapsed,current.state.bag],[index,seed,0,[]]);
    const route = data.actions[scriptId];
    for (const action of route.slice(0,-1)) current = await send(action);
    const receipt = current.state.field.consentReceipt;
    assert.equal(receipt?.consent,true,scriptId);
    assert.equal(receipt.recipientId,current.state.field.verified);
    assert.deepEqual({...current.view.consentReceipt,...receipt},current.view.consentReceipt);
    assert.equal(current.state.reports.length,index);
    if (index===0) {
      const path = data.manifest.find(row=>row.caseId===current.state.field.caseId).path;
      await blocked({name:'round',path,reads:newPaths});
    }
    await cold(current);
    current = await send(route.at(-1));
    assert.deepEqual(current.state.field.consentReceipt,receipt);
    assert.deepEqual(current.state.field.report.returnAuthorization,{target:receipt.recipientId,kind:'voluntary',consent:true});
    assert.deepEqual([current.state.phase,current.state.field.elapsed,current.state.field.report.score,current.state.bag],
      [index===4?'settlement':'between',elapsed,score,[]]);
    assert.deepEqual(current.state.reports.map(report=>report.breakdown.total),expected.slice(0,index+1).map(row=>row[3]));
    await cold(current,index===4?{seed:31}:{});
  }
  assert.equal(current.state.wallet,0);
  current = await send('home',{});
  const settled = (await stats()).snapshot;
  assert.deepEqual([current.state.phase,current.state.wallet,current.state.revision,current.state.pendingSeed],['room',15,79,31]);
  assert.deepEqual(current.state.lastSettlement.reports.map(report=>report.breakdown.total),expected.map(row=>row[3]));
  assert.equal(current.state.lastSettlement.earned,15);
  assert.equal(current.state.lastSettlement.finished,true);
  assert.equal((await invoke('repeat')).status,'conflict-recovered');
  assert.equal((await invoke('send','home',{})).status,'rejected');
  assert.deepEqual((await stats()).snapshot,settled);
  assert.equal((await stats()).draws,1);
  await cold(current);

  assert.equal(ok(await open({name:'gear',seed:7})).saveStatus,'missing');
  const equipped = await send('select',{id:'camera-1'});
  assert.deepEqual([equipped.state.selected,equipped.state.pendingSeed],[['camera-1'],7]);
  const equippedBytes = (await stats()).snapshot;
  const refused = await invoke('send','launch',{});
  assert.deepEqual([refused.status,refused.reason.code],['rejected','arrivalCarryUnsupported']);
  assert.deepEqual((await stats()).snapshot,equippedBytes);

  for (const [name,prior] of Object.entries(oldSaves)) {
    await reload();
    const loaded = ok(await open({name,restore:prior.snapshot}));
    assert.equal(loaded.saveStatus,'verified');
    assert.deepEqual(loaded.state,prior.outcome.state);
    assert.deepEqual(loaded.view,prior.outcome.view);
    assert.deepEqual(await stats(),{snapshot:[...prior.snapshot,0],reads:[ferryPath],draws:0,worldReaderUses:0});
    await blocked({name,path:ferryPath,reads:[ferryPath]});
    await cold(loaded,{name},[ferryPath]);
  }
  return {stages:expected,wallet:15,revision:79,nextSeed:31,oldRevisions:Object.values(oldSaves).map(row=>row.outcome.state.revision)};
}

async function run(root,drafts,playwright,chromiumPath) {
  const {data,ferryPath} = await fixtures(root,drafts);
  const {createWorldRoundProbe} = await moduleAt(join(root,probeModule));
  const {createSystemExploration:worldReader} = await moduleAt(join(root,worldReaderPath));
  const {createFixedRoomSession:oldCreateRoom} = await moduleAt(join(root,'parent/tools/fixed-case/room.mjs'));
  const locks = {request:(_key,_options,callback)=>callback()};
  const readPack = async (path,fault) => {
    if (fault==='missing') throw Object.assign(new Error('Missing test pack'),{code:'ENOENT'});
    const bytes = await readFile(join(root,path));
    return fault==='changed' ? Buffer.concat([bytes,Buffer.from('\n')]) : bytes;
  };
  const old = createWorldRoundProbe(data,{storage:memory(),locks,createRoom:oldCreateRoom,
    readPack:path=>readPack(path.replace(/^b2\//,'parent/'))});
  const oldSaves = {};
  for (const {version} of data.previousConfigs) {
    const name = 'compat-'+version;
    ok(await old.open({name,version,seed:9}));
    ok(await old.send('launch',{}));
    const outcome = ok(await old.send('use:arrival-ring:echo-clip'));
    const state = outcome.state;
    assert.deepEqual([state.version,state.revision,state.bag[0].usesLeft,state.field.seed,state.caseBindings.ferry.readerVersion],
      [version,2,1,3655922532,'1']);
    oldSaves[name] = {outcome,snapshot:old.stats().snapshot.slice(0,2)};
  }
  const storage = memory();
  let node;
  const reload = () => { node = createWorldRoundProbe(data,{storage,locks,readPack,digestPack:sha256,worldReader}); };
  reload();
  console.log('Node',JSON.stringify(await verify((method,...args)=>node[method](...args),reload,data,ferryPath,oldSaves)));

  const {chromium} = await moduleAt(playwright);
  const browser = await chromium.launchPersistentContext(join(root,'profile'),{executablePath:chromiumPath,
    headless:true,serviceWorkers:'block',timeout:0,args:['--disable-background-networking','--no-first-run']});
  try {
    await browser.route('**/*',async route=>{
      const url = new URL(route.request().url());
      if (url.origin+'/'!==origin) return route.abort();
      const path = url.pathname.slice(1);
      if (!path) return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Fixed world round</title>'});
      if (!/^(?:b2|world|packs)\/(?:[\w-]+\/)*[\w.-]+\.(?:mjs|json)$/.test(path) && path!=='round.json') return route.abort();
      const fault = url.searchParams.get('fault');
      if (fault==='missing') return route.fulfill({status:404});
      const body = await readPack(path,fault);
      return route.fulfill({contentType:path.endsWith('.json')?'application/json':'text/javascript',body});
    });
    const page = await browser.newPage();
    page.setDefaultNavigationTimeout(0);
    await page.goto(origin);
    const invoke = (method,...args) => page.evaluate(async ({method,args,probeModule,worldReaderPath})=>{
      if (!globalThis.roundProbe) {
        const {createWorldRoundProbe} = await import('/'+probeModule);
        const {sha256Pack} = await import('/b2/tools/fixed-case/consumer.mjs');
        const {createSystemExploration:worldReader} = await import('/'+worldReaderPath);
        const data = await (await fetch('/round.json')).json();
        globalThis.roundProbe = createWorldRoundProbe(data,{storage:localStorage,locks:navigator.locks,worldReader,
          digestPack:sha256Pack,async readPack(path,fault) {
            const response = await fetch('/'+path+(fault?'?fault='+fault:''));
            if (!response.ok) throw Object.assign(new Error('Pack HTTP '+response.status),
              {code:response.status===404?'ENOENT':undefined});
            return new Uint8Array(await response.arrayBuffer());
          }});
      }
      return globalThis.roundProbe[method](...args);
    },{method,args,probeModule,worldReaderPath});
    const evidence = await verify(invoke,()=>page.reload(),data,ferryPath,oldSaves);
    console.log('Chromium',await page.evaluate(()=>navigator.userAgent),JSON.stringify(evidence));
  } finally {
    await browser.close();
  }
}

const args = process.argv.slice(2);
assert.equal(args.length,3,'Usage: node tools/fixed-case/verify-world-round.mjs <candidate-data> <playwright-core/index.mjs> <chromium>');
const root = mkdtempSync(join(tmpdir(),'summoning-fixed-world-round.'));
try {
  await run(root,...args.map(path=>resolve(path)));
} finally {
  rmSync(root,{recursive:true,force:true});
}
