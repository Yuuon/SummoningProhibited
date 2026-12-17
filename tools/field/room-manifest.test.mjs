import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,stat,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {buildRoom} from './build-room.mjs';
import {bind} from './build.mjs';
import {json} from './producer.mjs';
import {compileSource} from './compile-source.mjs';
import draft from './cold-store.source.json' with {type:'json'};
import {adaptRuntimeView} from '../../dist/v04-route.mjs';
import {buildV03Command} from '../../dist/v03-adapter.mjs';
import {roomSession,publishedRoomConfig} from '../../dist/run-session.mjs';
import original from '../../dist/run-config.json' with {type:'json'};
import catalog from '../../dist/cases/catalog.json' with {type:'json'};

const send='return:carver',offer='offer:carver:handover';
const consent=['move:yard_to_cellar','survey:chute:unclog','move:cellar_to_vault','focus:carver','negotiate:carver',offer];
const firstFight=['engage:petition-writer','roll:petition-writer','roll:petition-writer','return:petition-writer'];

// Import the actual isolated distribution. Node fetch lacks file: support,
// so only adapt the transport and always read the requested bytes from disk.
async function isolated(t,source=draft) {
  const tmp=await mkdtemp('room-test-');
  t.after(()=>rm(tmp,{recursive:true,force:true}));
  const root=join(tmp,'dist');
  await buildRoom(source,root);
  const url=file=>pathToFileURL(join(root,file));
  const data=async name=>(await import(url(name+'.json'),{with:{type:'json'}})).default;
  const manifest=await data('room-manifest'),config=await data('run-config');
  assert.deepEqual(await data('cases/catalog'),catalog);
  assert.deepEqual(manifest.cases.at(-1).binding,compileSource(source).row.binding);
  const fetch=t.mock.method(globalThis,'fetch',async (file,options)=>{
    assert.equal(file.href,url('cases/'+source.编号+'.json').href);
    assert.deepEqual(options,{cache:'no-store',mode:'same-origin',redirect:'error'});
    return new Response(await readFile(file));
  });
  const {roomEntry,loadRegisteredEntry}=await import(url('runtime-entries.mjs'));
  const open=()=>loadRegisteredEntry(roomEntry);
  const entry=await open();
  assert.equal(entry.session.fieldRound,false);
  assert.equal(entry.saveKey,'summoning-prototype-runtime:room');
  assert.equal(fetch.mock.callCount(),1);
  return {open,engine:entry.session.engine,config,manifest,url,fetch};
}

function command(view,id) {
  if(['select','launch','advance','resupply','home'].includes(id))
    return {type:'run',actionId:id,args:id==='select'?{id:'camera-1'}:{},revision:view.revision};
  const action=adaptRuntimeView(view).actions.find(a=>a.id===id);
  assert.ok(action,id);
  return buildV03Command(view,action);
}
function player(engine,cold) {
  return (state,...ids)=>{
    for(const id of ids) {
      const r=engine.v03Dispatch(state,command(engine.v03View(state),id));
      assert.ok(r.ok,id+' '+r.reason?.text);
      state=cold.loadV03Save(JSON.stringify(r.state));
      assert.deepEqual(state,r.state,id);
    }
    return state;
  };
}

test('正式入口与单活跃档逐步冷读，入场余量、交手、送还与后续关卡',async t=>{
  const {open,url,config}=await isolated(t);
  const {createActiveSaveStore,ACTIVE_SAVE_KEY}=await import(url('runtime-slot-entry.mjs'));
  const disk=new Map(),storage={getItem:key=>disk.get(key)??null,setItem:(key,value)=>disk.set(key,value),length:0};
  const locks={request:(_key,_opts,fn)=>fn()};
  t.mock.method(crypto,'getRandomValues',a=>a.fill(92),{times:1});
  let saved;
  async function refresh() {
    const entry=await open(),{slot}=createActiveSaveStore({storage,locks}).forEntry(entry);
    const boot=await slot.boot();
    assert.equal(boot.status,'ok',boot.error);
    if(saved) assert.deepEqual(boot.state,saved);
    return {slot,view:boot.rawView,engine:entry.session.engine};
  }
  async function step(...ids) {
    for(const id of ids) {
      const {slot,view}=await refresh();
      const cmd=command(view,id);
      const {expectedRawSave:sourceRawSave,expectedHomeMode:sourceHomeMode}=slot.getSnapshotMeta();
      const result=saved?await slot.commitCommand({sourceRawSave,sourceHomeMode,sourceRevision:view.revision,buildCommand:()=>cmd}):
        await slot.resetRun({seed:{firstCommand:cmd}});
      assert.equal(result.status,'ok',id+' '+(result.error??result.reason?.text));
      saved=result.state;
      const {active}=JSON.parse(disk.get(ACTIVE_SAVE_KEY));
      assert.equal(active.key,'summoning-prototype-runtime:room');
      assert.deepEqual(JSON.parse(active.rawSave),saved);
    }
  }
  await step('select','launch',...firstFight);
  const bag=structuredClone(saved.bag);
  assert.equal(saved.health,4);
  assert.equal(new Set(saved.plan.stages.map(s=>config.cases[s.caseRef].scriptId)).size,5);
  await step('advance');
  for(let i=0;i<2;i++) {
    const {view,engine}=await refresh();
    assert.equal(view.run.fixedField,true);
    assert.equal(view.title,draft.题名);
    assert.deepEqual(view.box.items,bag);
    assert.equal(saved.field.control.encounter.health,4);
    assert.deepEqual(engine.reviewField(saved).records,[]);
  }
  await step('move:yard_to_vault','engage:carver','roll:carver');
  assert.equal(saved.health,2);
  const {engine}=await refresh();
  for(const change of [s=>s.bag[0].usesLeft--,s=>s.health++,s=>s.field.entryHealth++,
    s=>s.field.control.encounter.health++,s=>s.field.history.at(-1).event.attack++,
    s=>s.manifestHash='0'.repeat(64),s=>s.plan.cursor++,s=>s.history.at(-1).args.targetId='keeper',
    s=>s.history.at(-1).points=5]) {
    const fake=structuredClone(saved);
    change(fake);
    assert.equal(engine.loadV03Save(JSON.stringify(fake)),null);
    assert.equal(engine.v03Dispatch(fake,command(engine.v03View(saved),'roll:carver')).ok,false);
  }
  await step('roll:carver',send);
  assert.equal(saved.phase,'between');
  assert.equal(saved.reports[1].returnAuthorization.kind,'controlled');
  assert.equal(saved.health,2);
  assert.deepEqual(saved.bag,bag);
  await step('advance');
  assert.equal(saved.field.caseId,'expedition');
  assert.equal(saved.health,2);
  assert.deepEqual(saved.bag,bag);
  assert.deepEqual((await refresh()).engine.reviewField(saved).records,[]);
});

test('带异界实物自愿交接，回顾限本关，直行与补给分别核对',async t=>{
  const {open,engine}=await isolated(t),cold=(await open()).session.engine;
  const play=player(engine,cold);
  t.mock.method(crypto,'getRandomValues',a=>a.fill(42));
  const end=play(engine.createV03Run(),'select','launch','reform-copy','reform-witness','identify-works-eve','assist-repair');
  const start=play(end,'advance');
  assert.equal(start.field.caseId,draft.编号);
  assert.deepEqual(start.bag.map(i=>i.itemId),['I06','gauge']);
  assert.deepEqual(engine.v03View(start).box.items,end.bag);
  const direct=play(start,'move:yard_to_vault','focus:carver','negotiate:carver');
  for(const id of [offer,send]) assert(!engine.v03Dispatch(direct,command(engine.v03View(direct),id)).ok);
  const agreed=play(start,...consent);
  assert.equal(agreed.phase,'field');
  const record=cold.reviewField(agreed).records.find(r=>r.action.id===offer);
  assert.equal(record.revision,agreed.revision);
  assert.deepEqual(cold.review(agreed,record.revision),record.scene);
  assert.equal(record.scene.beats[0].text,draft.送还.答复);
  const done=play(agreed,send);
  assert.equal(done.reports[1].returnAuthorization.kind,'voluntary');
  assert.deepEqual(done.bag,end.bag);
  const next=play(done,'advance');
  assert.deepEqual(next.bag,end.bag);
  assert.equal(cold.review(next,record.revision),null);
  assert.deepEqual(cold.reviewField(next).records,[]);
  const supply=play(done,'resupply');
  assert.equal(supply.points,1);
  assert.deepEqual(play(supply,'advance').bag,[end.bag[0]]);
  const fake=structuredClone(done);
  fake.reports[1].breakdown.total++;
  assert.equal(cold.loadV03Save(fake),null);
});

test('拍摄并交割后带余量进入，制伏送还后直行保留耗用，回补才重置',async t=>{
  const {open,engine}=await isolated(t);
  const play=player(engine,(await open()).session.engine);
  t.mock.method(crypto,'getRandomValues',a=>a.fill(127),{times:1});
  const trade=play(engine.createV03Run(),'select','launch','market-broker','ask-clerk','read-ledger',
    'shoot-ledger','broker-market','compare-archive','read-wrist','market-clinic','check-clinic','clinic-market',
    'confirm-identity','show-contract','invite-parties','hear-offer','settle-one','return-hero');
  assert.equal(trade.bag[0].usesLeft,4);
  const start=play(trade,'advance');
  assert.equal(start.field.caseId,draft.编号);
  assert.deepEqual(engine.v03View(start).box.items,trade.bag);
  const done=play(start,'move:yard_to_vault','engage:carver','roll:carver','roll:carver','roll:carver',send);
  assert.deepEqual(done.bag,trade.bag);
  assert.equal(done.health,2);
  const direct=play(done,'advance','engage:lost-traveler');
  assert.deepEqual(direct.bag,trade.bag);
  assert.equal(direct.field.control.encounter.health,2);
  const supplied=play(done,'resupply','advance','engage:lost-traveler');
  assert.equal(supplied.bag[0].usesLeft,5);
  assert.equal(supplied.field.control.encounter.health,6);
});

test('只改稿件编号、条件及数据顺序也能抽取，跨清单拒读',async t=>{
  const source=structuredClone(draft);
  source.编号='another-field';
  source.送还.同意所需='watch-ready';
  const {open,config,manifest,engine}=await isolated(t,source);
  t.mock.method(crypto,'getRandomValues',a=>a.fill(4));
  const start=player(engine,engine)(engine.createV03Run(),'launch');
  assert.equal(start.field.caseId,source.编号);
  assert.equal((await roomSession()).engine.loadV03Save(start),null);
  manifest.cases.unshift(manifest.cases.pop());
  manifest.cases[0].weight=10;
  Object.assign(config,publishedRoomConfig(manifest));
  const changed=(await open()).session.engine;
  assert.equal(changed.loadV03Save(start),null);
  const play=player(changed,(await open()).session.engine);
  const fresh=play(changed.createV03Run(),'launch');
  assert.notEqual(fresh.field.caseId,source.编号);
  t.mock.method(crypto,'getRandomValues',a=>a.fill(1));
  const done=play(changed.createV03Run(),'launch','move:yard_to_cellar','inquire:keeper:relief',...consent.slice(2),send);
  assert.equal(done.phase,'between');
  assert.deepEqual(done.field.flags,['watch-ready']);
});

test('六案仍只抽五关，旧试玩独立，仅换来源绑定也不能沿用已锁签的新档',async t=>{
  const {engine,open,manifest,config,url,fetch}=await isolated(t);
  const {roomSession:session}=await import(url('run-session.mjs'));
  const trial=await session({preview:true});
  assert.equal(trial.saveKey,'summoning-prototype-runtime:room:script-pool-preview');
  assert.deepEqual(trial.engine.createV03Run(),(await roomSession({preview:true})).engine.createV03Run());
  assert.equal(fetch.mock.callCount(),1);
  let seed;
  t.mock.method(crypto,'getRandomValues',a=>a.fill(seed));
  const seen=new Set();
  for(seed=0;seed<16;seed++) {
    const start=player(engine,engine)(engine.createV03Run(),'launch');
    const refs=start.plan.stages.map(s=>s.caseRef);
    assert.equal(refs.length,5);
    assert.equal(new Set(refs).size,5);
    refs.forEach(ref=>seen.add(ref));
    assert.equal(start.field.caseId===draft.编号,refs[0]===draft.编号);
  }
  assert.deepEqual(seen,new Set(Object.keys(config.cases)));
  const pending=player(engine,engine)(engine.createV03Run(),'select');
  const row=manifest.cases.at(-1);
  const {binding}=compileSource({...draft,缘由:draft.缘由+'（核对稿）'}).row;
  assert.equal(binding.packSha256,row.binding.packSha256);
  assert.notEqual(binding.bundleSha256,row.binding.bundleSha256);
  row.binding=binding;
  Object.assign(config,publishedRoomConfig(manifest));
  assert.equal((await open()).session.engine.loadV03Save(pending),null);
});

test('稿件编号与正式提供者冲突时，构建在创建目标目录前拒绝',async t=>{
  const tmp=await mkdtemp('room-test-');
  t.after(()=>rm(tmp,{recursive:true,force:true}));
  const root=join(tmp,'dist');
  await assert.rejects(buildRoom({...draft,编号:'desire'},root),/房间案包身份冲突：desire/);
  await assert.rejects(stat(root),{code:'ENOENT'});
});

test('清单和正式配置分别核对，拒绝别名、路径、入口或规则冲突',async t=>{
  assert.deepEqual(publishedRoomConfig(),original);
  const {open,config,manifest,fetch}=await isolated(t);
  const clean=structuredClone({config,manifest});
  const reset=()=>{
    for(const target of [manifest,config]) for(const k of Object.keys(target)) delete target[k];
    Object.assign(manifest,structuredClone(clean.manifest));
    Object.assign(config,structuredClone(clean.config));
  };
  const rename=(row,ref)=>{
    row.ref=row.binding.caseId=ref;
    row.binding.path='cases/'+ref+'.json';
  };
  for(const change of [
    ()=>manifest.version='room-manifest-2',()=>manifest.localPreview=true,
    ()=>manifest.cases.reverse(),()=>manifest.cases.pop(),
    (r,b)=>r.ref=b.ref,(r,b)=>r.scriptId=b.scriptId,(r,b)=>r.binding.configId=b.configId,
    r=>r.weight=0,r=>r.weight=1.5,r=>r.category='chaos',r=>r.roundOnly=true,
    r=>r.builtin='lost=justice',r=>r.catalog=r.ref,r=>r.module='./unknown.mjs',
    r=>r.binding.contract='builtin',r=>r.binding.readerVersion='unified-43',
    r=>r.binding.path='cases/../cases/'+r.ref+'.json',r=>r.binding.path='https://example.org/a.json',
    r=>rename(r,'catalog'),r=>rename(r,'timed-evacuation'),
    r=>r.binding.caseId='another',r=>delete r.binding.packVersion,r=>r.binding.packSha256='invalid',
    r=>r.binding.bundleSha256='',r=>r.binding.extra=true,
    (_,b)=>b.version='unknown',(_,b)=>b.configId='unknown',(_,b)=>b.path='./module.mjs',
    (_,b)=>b.builtin='./malformed.mjs',
    (_,b)=>manifest.cases.push({...b,ref:'duplicate',scriptId:'duplicate',configId:'fake'}),
    r=>{
      const alias=structuredClone(r);
      rename(alias,'second-copy');
      alias.scriptId=alias.binding.configId='second-copy';
      manifest.cases.push(alias);
    },
    ()=>config.version='unknown',()=>config.itinerary.regular.reverse(),()=>config.swapTool={},
    ()=>config.equipment=[],()=>config.exchangePoints.gauge++,()=>config.cases[draft.编号].localPreview=true,
    ()=>config.cases[draft.编号].binding.packVersion='wrong',
  ]) {
    change(manifest.cases.at(-1),manifest.cases[0]);
    await assert.rejects(open,String(change));
    reset();
  }
  for(const change of [
    (r,b)=>b.builtin='unknown=justice',
    r=>rename(r,'desire'),
  ]) {
    change(manifest.cases.at(-1),manifest.cases[0]);
    Object.assign(config,publishedRoomConfig(manifest));
    await assert.rejects(open,/房间案包/);
    reset();
  }
  assert.equal(fetch.mock.callCount(),1);
});

test('登记与配置一致也须核实原始字节、身份、读者及无物品合同',async t=>{
  const {open,manifest,config,url}=await isolated(t);
  const {pack,row,sourceMap,bytes}=compileSource(draft);
  const file=url(row.binding.path);
  const admit=async(binding,data)=>{
    manifest.cases.at(-1).binding=binding;
    Object.assign(config,publishedRoomConfig(manifest));
    await writeFile(file,data);
    return open();
  };
  await assert.rejects(admit(row.binding,Buffer.concat([bytes,Buffer.from(' ')])),{code:'pack-digest-mismatch'});
  for(const key of ['packVersion','configId'])
    await assert.rejects(admit({...row.binding,[key]:'wrong'},bytes),{code:'pack-identity-mismatch'});
  const invalid=async mutate=>{
    const bad=structuredClone(pack);
    mutate(bad);
    return admit({...bind(bad,sourceMap),caseId:row.id,path:row.binding.path,readerVersion:row.binding.readerVersion},json(bad));
  };
  await assert.rejects(invalid(p=>p.id='other'),{code:'pack-identity-mismatch'});
  await assert.rejects(invalid(p=>p.actions=[]),{code:'pack-contract-mismatch'});
  await assert.rejects(invalid(p=>delete p.world.negotiation.publicOffers),{code:'pack-reader-mismatch'});
  await assert.rejects(invalid(p=>p.world.inventory.push({id:'camera-1'})),/静态现场案包/);
  await assert.rejects(invalid(p=>p.world.fieldwork.relocations=[]),/静态现场案包/);
  await assert.rejects(invalid(p=>p.world.extra=true));
  await admit(row.binding,bytes);
});
