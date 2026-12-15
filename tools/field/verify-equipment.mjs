import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {registerHooks} from 'node:module';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {equipment,pinned} from './equipment-sample.mjs';
import {bind,build,registerForAdmission} from './build.mjs';
import {json,sha256,digest} from './producer.mjs';
import {buildV03Command,getUseActionsForItem,buildPickupCommandArgs,findAlternatePickupRotation,
  resolvePreviewGridItems} from '../../dist/v03-adapter.mjs';
import {adaptRuntimeView} from '../../dist/v04-route.mjs';
import {fieldOptions} from '../../dist/field-actions.mjs';
import {hotspots,pointInHotspot} from '../../dist/scene-gl.mjs';
import {SAFE_SCENE} from '../../dist/hud-gl.mjs';
import {fieldInventory,prepareFieldCase} from '../../dist/run-field-case.mjs';
import {createSystemExploration} from '../../dist/system-exploration.mjs';
import {validPlacements} from '../../dist/v03-packing.mjs';
import {sample as canonicalSample} from './shared-bag.mjs';

const [A,S,production]=process.argv.slice(2);
assert(process.argv.length===5&&A&&S&&production,'Usage: node tools/field/verify-equipment.mjs A S SOURCE_BUILD');
const baseline='69170af0fcb11402351b451748bc3e3f18cd38b8';
const revision='349f64174051bdd04a3b2cc57083fa6608c671bf';
const git=(dir,...args)=>execFileSync('git',['--no-optional-locks','-C',dir,...args],{stdio:['ignore','pipe','pipe']});
const blob=(dir,rev,path)=>git(dir,'cat-file','blob',rev+':'+path);
assert.equal(git(S,'rev-parse','HEAD').toString().trim(),revision);
const fp=JSON.parse(pinned(join(production,'unified/fingerprints.json'),'c4ba65d656aa1b111b50e442bba75c1683aec33eb8deff9bde19b131f29a9404'));
const ledger=JSON.parse(pinned(join(S,'docs/story-migration/ledger.json'),fp.inputs.ledger));
for(const [path,hash] of Object.entries(ledger.candidateEvidence)) pinned(join(A,'..',path),hash);
for(const [path,hash] of Object.entries({...fp.producers,...fp.runtime})) pinned(join(S,path),hash);
pinned(join(S,'tools/unified/routes.mjs'),'85206302e597f6854b27a1b52e347ec91b2c12a3aebb969ff3d857d5f6044250');
const reference=path=>import(pathToFileURL(resolve(S,path)));
const {primaryRoutes}=await reference('tools/unified/routes.mjs');
const room=await equipment(production,{primaryRoutes});
const {rows,data,config,packs,cases,engine}=room;
const [channel,trade]=cases.values();
const legacy=resolve(production,'../reference');
for(const {entry:{source,rowId,cells},map} of cases.values()) {
  assert.equal(ledger.rows[rowId].status,'running-reference');
  assert(ledger.rows[rowId].references.includes('?'+source.selector));
  assert.equal(map.cells,cells);
  for(const [file,hash] of Object.entries(source.files??source.references)) {
    assert.equal(sha256(blob(S,source.revision,file)),hash);
    pinned(join(source.files?legacy:S,file),hash);
    if(file==='dist/v03-stage2.json'||source.files&&['dist/v04-reform-case.mjs','dist/reform.mjs','dist/v1-field-data.mjs'].includes(file))
      pinned(file,hash);
  }
}
// Execute the fixed producers only after checking their source and imports.
const {compileReformComparisons}=await reference('tools/story-migration/reform-system-comparison.mjs');
const {compileDesireComparison}=await reference('tools/story-migration/desire-r05-comparison.mjs');
const {reformPack}=await import(pathToFileURL(join(legacy,channel.entry.source.module)));
const {loadDesireSource}=await reference('tools/story-migration/desire-transfer-source.mjs');
const [first,second]=[reformPack(channel.entry.source.profile),await loadDesireSource()];
for(const [c,original,output] of [
  [channel,first,(await compileReformComparisons(legacy)).find(r=>r.sourceMap.rowId===channel.entry.rowId)],
  [trade,second,await compileDesireComparison()],
]) {
  const {binding}=c.entry;
  assert.deepEqual(output.pack,c.pack);
  assert.deepEqual(output.sourceMap,c.map);
  assert.equal(json(output.pack),data.get('/'+binding.path).toString());
  assert.equal(digest(output.sourceMap),c.entry.sourceMapSha256);
  for(const ptr of Object.values({...c.map.actions,...c.map.edges})) {
    const action=(ptr.sourcePointer??ptr.path).slice(1).split('/').reduce((v,k)=>v[k],original);
    assert.equal(action.id,ptr.sourceId??ptr.id);
  }
  const supplies=output.supplySources?.map(({file,key,instanceId})=>{
    const hash=c.entry.source.references[file];
    const item=JSON.parse(pinned(join(S,file),hash))[key];
    assert.equal(item.instanceId,instanceId);
    const {itemId,label,origin,width,height,rotatable,maxUses}=item;
    return {instanceId,definition:{itemId,label,origin,width,height,rotatable,maxUses},source:{file,key,sha256:hash}};
  });
  assert.deepEqual(binding.supplies,supplies);
}
const starter=first.inventory.items.find(i=>first.inventory.initial.includes(i.instanceId));
const [local]=channel.pack.world.inventory;
assert.deepEqual([local.id,local.itemId,local.visual,local.label,local.width,local.height,local.origin,local.rotatable,local.uses],
  [starter.instanceId,starter.itemId,starter.itemId,starter.label,starter.width,starter.height,starter.origin,starter.rotatable,starter.maxUses]);
assert.deepEqual([starter.width,starter.height,starter.origin,starter.maxUses],[2,1,'bureau',null]);
const [{instanceId:camera,definition}]=trade.entry.binding.supplies;
assert.equal(definition.itemId,'I06');
const {createSystemExploration:original}=await reference('dist/system-exploration.mjs');
const {buildV03Command:referenceCommand}=await reference('dist/v03-adapter.mjs');
// Give each revision its own module graph, including relative JSON imports.
// No checkout, rewritten module text or executable from SOURCE_BUILD.
async function snapshot(revision,read,files) {
  const prefix='snapshot://'+revision+'/';
  const hooks=registerHooks({
    resolve(spec,ctx,next) {
      if(spec.startsWith(prefix)||ctx.parentURL?.startsWith(prefix)&&spec.startsWith('.'))
        return {shortCircuit:true,url:new URL(spec,ctx.parentURL).href};
      return next(spec,ctx);
    },
    load(url,ctx,next) {
      if(!url.startsWith(prefix)) return next(url,ctx);
      const path=url.slice(prefix.length);
      assert(/^(dist|tools\/field)\/[a-z0-9./-]+\.(mjs|json)$/.test(path),path);
      return {shortCircuit:true,format:path.endsWith('.json')?'json':'module',source:read(path)};
    },
  });
  try {return await Promise.all(files.map(file=>import(prefix+file)))}
  finally {hooks.deregister()}
}
const [old]=await snapshot(baseline,file=>blob('.',baseline,file),['tools/field/build.mjs']);
const peer=await build(A);
function pair(target,other=peer.rows[0],files=peer.data) {
  return {rows:[target,{...other,round:{...other.round,inventoryMode:'shared-field'}}],data:new Map([data,files].flatMap(d=>[...d]))};
}
for(const row of rows) {
  const input=pair(row);
  const failure=row.binding.supplies?{code:'invalid-binding'}:{message:'缺少物品来源。'};
  await assert.rejects(old.build(input),failure);
  await assert.rejects(old.registerForAdmission(input.rows,input.data),failure);
}
console.log('固定历史、原生产字节、来源映射及基线双门反证通过');
const bindings=new Map(rows.map(r=>[r.id,r.binding]));
const inventory=fieldInventory(packs,config.exchangePoints,undefined,bindings);
for(const c of cases.values()) {
  const pack=packs.get(c.pack.id);
  assert.throws(()=>createSystemExploration(pack,{inventory}));
  assert.throws(()=>createSystemExploration(pack,{fixedBinding:c.entry.binding}));
  assert.throws(()=>prepareFieldCase(structuredClone(pack),c.entry.binding,inventory));
}
for(const change of [
  b=>delete b.supplies,b=>b.supplies=[],b=>b.supplies.push(b.supplies[0]),
  b=>b.bundleSha256='0'.repeat(64),b=>b.supplies[0].instanceId=starter.instanceId,
  b=>b.supplies[0].source.sha256='a'.repeat(64),b=>b.supplies[0].source.file='../dist/v03-stage2.json',
  b=>b.supplies[0].source.key='original',b=>b.supplies[0].source.extra=true,
  ...['width','height','maxUses','rotatable','origin','itemId','label','story'].map(k=>b=>b.supplies[0].definition[k]=null),
]) {
  const copy=structuredClone(rows);
  change(copy[1].binding);
  await assert.rejects(registerForAdmission(copy,data),{code:'invalid-binding'});
}
for(const [i,edit] of [[0,b=>b.bundleSha256='a'.repeat(64)],[0,b=>b.supplies=trade.entry.binding.supplies],
  [1,b=>b.readerVersion='unified-6']]) {
  const copy=structuredClone(rows);
  edit(copy[i].binding);
  await assert.rejects(build({rows:copy,data:new Map(data)}));
}
for(const r of rows) {
  const copy=new Map(data),key='/'+r.binding.path;
  copy.set(key,Buffer.concat([data.get(key),Buffer.from(' ')]));
  await assert.rejects(registerForAdmission(rows,copy),{code:'pack-digest-mismatch'});
  const forged=structuredClone(rows);
  forged.find(row=>row.id===r.id).binding.bundleSha256='0'.repeat(64);
  await assert.rejects(registerForAdmission(forged,data),{code:'invalid-binding'});
}
let steps=0,rejections=0,colds=0;
function draw(n,fn) {
  const saved=Object.getOwnPropertyDescriptor(crypto,'getRandomValues');
  try {crypto.getRandomValues=a=>a.fill(n);return fn()}
  finally {if(saved) Object.defineProperty(crypto,'getRandomValues',saved);else delete crypto.getRandomValues}
}
function run(e,s,actionId,seed=7) {
  const result=draw(seed,()=>e.v03Dispatch(s,{type:'run',actionId,revision:s.revision,args:{}}));
  assert(result.ok,JSON.stringify(result.reason));
  return result.state;
}
function cold(e,s) {
  const raw=JSON.stringify(s),restored=e.loadV03Save(raw);
  assert.deepEqual(restored,s);
  assert.deepEqual(e.v03View(restored),e.v03View(s));
  colds++;
  return restored;
}
const find=(e,s,id)=>e.v03View(s).actions.find(a=>a.id===id);
function command(e,s,id) {
  const v=e.v03View(s),a=v.actions.find(a=>a.id===id);
  assert(a?.enabled&&v.hotspots.some(p=>p.actions.includes(id)),id);
  return buildV03Command(v,a);
}
function reject(e,s,cmd) {
  const raw=JSON.stringify(s);
  const r=e.v03Dispatch(s,cmd);
  assert(!r.ok,cmd.actionId);
  assert.equal(JSON.stringify(s),raw);
  assert.equal(JSON.stringify(r.state),raw);
  rejections++;
}
function tamper(s,change) {
  const forged=structuredClone(s);
  change(forged.field,forged);
  assert.equal(engine.loadV03Save(JSON.stringify(forged)),null);
  rejections++;
}
const signature=v=>v.actions.map(a=>[a.id,a.target,a.args,a.type,a.cost,a.enabled,a.disabledReason?.code,
  a.fieldChoice.category,!!a.requiresConfirmation,...(a.id.startsWith('verify:')?[]:[a.label,a.detail])])
  .sort(([a],[b])=>a.localeCompare(b));
function checkUI(s,id) {
  const v=engine.v03View(s),a=v.actions.find(a=>a.id===id);
  const model=adaptRuntimeView(v,{lowDifficultyHints:false});
  const item=a.type==='use'?a.args.instanceId:null;
  const records=engine.reviewField(s).records.filter(r=>r.position===v.position);
  model.fieldOptionsByTarget=new Map(model.authoredHotspots.map(p=>[p.id,
    fieldOptions(p,model.actions.filter(a=>p.actions.includes(a.id)),records,item)]));
  const hits=hotspots(SAFE_SCENE,model,item);
  const targets=hits.filter(h=>h.actions.some(a=>a.id===id&&a.status==='execute'));
  assert.equal(targets.length,1,id);
  const h=targets[0],center={x:h.x+h.w/2,y:h.y+h.h/2};
  assert.deepEqual(hits.filter(other=>pointInHotspot(other,center)).map(p=>p.id),[h.id],id);
  const option=model.actions.find(a=>a.id===id);
  let args=null;
  if(item) {
    const uses=getUseActionsForItem(model,item).filter(u=>!u.disabled&&(!u.targetId||u.targetId===h.id)&&
      h.actions.some(a=>a.id===u.action.id&&a.status==='execute'));
    assert.deepEqual(uses.map(u=>u.action.id),[id]);
    args=uses[0].extraArgs;
    assert.equal(option.meta.consumes.length,s.field.inventory[item]===null?0:1);
  } else if(a.type==='pickup') {
    const {placements,fits}=a.pickupPreview;
    assert(fits&&validPlacements([...v.box.items,a.pickupPreview.item??a.item],placements));
    const tiles=resolvePreviewGridItems(model.v03Box,option,placements);
    assert(!tiles.some(t=>!t.isNew&&(t.moved||t.rotated)));
    assert(!findAlternatePickupRotation(model.v03Box,option,placements));
    args=buildPickupCommandArgs(option);
  }
  assert.deepEqual(buildV03Command(v,option,args),buildV03Command(v,a));
  if(!s.field.verified) {
    assert.equal(v.identity.suspectId,null);
    assert.deepEqual(v.identity.verifiedSources,[]);
    for(const a of v.actions.filter(a=>a.id.startsWith('verify:'))) assert.equal(a.label,'核对身份');
  }
}
const replayEngine=(await registerForAdmission(rows,data)).engine;
function play(s,path,inspect=true) {
  const c=cases.get(s.field.caseId),w=c.pack.world;
  const ref=original(c.pack,{fixedBinding:c.entry.binding});
  let expected=ref.createV03Run(s.field.seed);
  const carried=s.bag.filter(i=>!w.inventory.some(r=>r.id===i.instanceId));
  function compare() {
    const actual=structuredClone(s.field);
    for(const i of carried) {
      assert.equal(actual.inventory[i.instanceId],i.usesLeft);
      delete actual.inventory[i.instanceId];
    }
    assert.deepEqual(actual,expected);
    assert.deepEqual(ref.loadV03Save(JSON.stringify(expected)),expected);
    const v=engine.v03View(s),other=ref.v03View(expected);
    assert.deepEqual(signature(v),signature(other));
    for(const k of ['identity','hotspots','evidence','investigation','consentReceipt','deviceReceipts','region','notice',
      'confrontation','currentQuote','transaction','report','description']) assert.deepEqual(v[k],other[k],k);
    assert(validPlacements(s.bag,s.bag));
    assert.deepEqual(Object.fromEntries(s.bag.map(i=>[i.instanceId,i.usesLeft])),s.field.inventory);
    assert.deepEqual(v.box.items.filter(i=>!carried.some(j=>j.instanceId===i.instanceId))
      .map(i=>[i.instanceId,i.itemId,i.usesLeft]),other.box.items.map(i=>[i.instanceId,i.itemId,i.usesLeft]));
  }
  compare();
  for(const id of path) {
    if(inspect) checkUI(s,id);
    const cmd=command(engine,s,id),v=ref.v03View(expected);
    const prior=ref.v03Dispatch(expected,referenceCommand(v,v.actions.find(a=>a.id===id)));
    assert(prior.ok,id);
    const result=engine.v03Dispatch(s,cmd);
    assert(result.ok,id);
    expected=prior.state;
    s=result.state;
    assert.deepEqual(result.scene,prior.scene&&{...prior.scene,revision:s.revision},id);
    assert.deepEqual([s.wallet,s.points],[0,0]);
    if(inspect) {
      reject(engine,s,cmd);
      s=cold(replayEngine,s);
      assert.deepEqual(engine.review(s,s.revision),result.scene??null);
    }
    compare();
    steps++;
  }
  return s;
}
function start(first) {
  const s=run(engine,engine.createV03Run(),'launch',first===channel?7:10);
  assert.equal(s.field.caseId,first.pack.id);
  return cold(replayEngine,s);
}
for(const [first,kind] of [[channel,'primary'],[trade,'alternate'],[channel,'alternate'],[trade,'primary']]) {
  const between=play(start(first),first[kind]);
  const next=run(engine,between,'advance');
  const last=cases.get(next.field.caseId);
  assert.equal(next.field.revision,0);
  assert.deepEqual(next.field.evidence,[]);
  assert.equal(next.field.consentReceipt,null);
  const end=play(cold(replayEngine,next),last[kind]);
  assert.equal(end.phase,'settlement');
  const home=cold(replayEngine,run(engine,end,'home'));
  assert.deepEqual(home.lastSettlement.reports,end.reports);
  assert.equal(home.wallet,end.reports.reduce((n,r)=>n+Math.floor(r.breakdown.total/config.scorePerCurrency),0));
  assert(home.bag.every(i=>i.usesLeft===i.maxUses));
  const again=cold(replayEngine,run(engine,home,'launch'));
  assert.equal(again.round,2);
  assert.deepEqual(again.bag.map(i=>i.instanceId),again.field.caseId===channel.pack.id?[starter.instanceId]:[]);
  console.log(kind,end.reports.map(r=>r.breakdown.total),end.bag.map(i=>[i.instanceId,i.usesLeft]));
}

// Negative commands are sent at the live revision, including retries with a
// fresh revision. No saved state or production row is used to seed a run.
function send(e,s,id) {
  const cmd=command(e,s,id),result=e.v03Dispatch(s,cmd);
  assert(result.ok,id);
  return result.state;
}

// Only the synthetic identities and their map targets change. Keep the
// audited producer bytes, source pins and physical instances untouched.
function controls(edit=()=>{}) {
  const data=new Map();
  const variants=rows.map((row,index)=>{
    const c=cases.get(row.id),pack=structuredClone(c.pack),map=structuredClone(c.map);
    pack.id='equipment-control-'+index;
    pack.configId='equipment-config-'+index;
    if(map.target) map.target={...map.target,caseId:pack.id,selector:'case='+pack.id};
    edit(pack,index);
    const binding=bind(pack,map);
    if(row.binding.supplies) binding.supplies=structuredClone(row.binding.supplies);
    assert.notEqual(binding.packSha256,row.binding.packSha256);
    data.set('/'+binding.path,Buffer.from(json(pack)));
    return {...row,id:pack.id,binding};
  });
  return {rows:variants,data};
}
for(const reverse of [false,true]) {
  const input=controls(),order=reverse?[trade,channel]:[channel,trade];
  if(reverse) input.rows.reverse();
  const {engine:e,config}=await build(input);
  const admitted=await registerForAdmission(input.rows,input.data);
  assert.deepEqual(admitted.config,config);
  let s=run(e,e.createV03Run(),'launch');
  for(const [index,c] of order.entries()) {
    if(index) s=run(e,s,'advance');
    assert.equal(s.field.caseId,input.rows[index].id);
    assert.equal(s.field.configId,input.rows[index].binding.configId);
    if(c===trade) assert(!Object.hasOwn(s.field.inventory,camera));
    else assert.equal(s.bag.filter(i=>i.instanceId===starter.instanceId).length,1);
    s=cold(admitted.engine,s);
    for(const id of c.alternate) s=cold(admitted.engine,send(e,s,id));
  }
  assert.equal(s.phase,'settlement');
  assert.equal(s.bag.length,2);
  assert.equal(s.bag.find(i=>i.instanceId===camera).usesLeft,definition.maxUses-2);
  const [{id,binding}]=input.rows,pack=admitted.packs.get(id);
  const box=fieldInventory(admitted.packs,config.exchangePoints,undefined,new Map(input.rows.map(r=>[r.id,r.binding])));
  assert.throws(()=>prepareFieldCase(structuredClone(pack),binding,box));
  pack.profile='other';
  assert.throws(()=>prepareFieldCase(pack,binding,box));
}
for(const [index,change] of [
  [0,p=>delete p.world.returnChannel],[0,p=>delete p.world.deviceTests],
  [0,p=>p.profile='unknown'],[0,p=>p.regionId=trade.pack.regionId],
  ...['itemId','origin','height','rotatable'].map(k=>[0,p=>delete p.world.inventory[0][k]]),
  [0,p=>p.world.inventory[0].id='other'],[0,p=>p.world.inventory.push(p.world.inventory[0])],
  [1,p=>p.world.fieldwork.gear.item=starter.instanceId],[1,p=>delete p.world.fieldwork.gear],
  [1,p=>p.profile=channel.pack.profile],[1,p=>p.regionId=channel.pack.regionId],
  [1,p=>p.world.inventory[0].source='expedition'],[1,p=>p.world.inventory[0].uses++],
]) {
  const input=controls((pack,i)=>{if(i===index) change(pack)});
  await assert.rejects(registerForAdmission(input.rows,input.data));
}
for(const change of [([a,b])=>delete b.binding.supplies,([a,b])=>a.binding.supplies=b.binding.supplies,
  ([a,b])=>b.binding.supplies[0].source.sha256='0'.repeat(64)]) {
  const input=controls();
  change(input.rows);
  await assert.rejects(registerForAdmission(input.rows,input.data),{code:'invalid-binding'});
}
console.log('两组等价身份、双向入场存读与来源冒用反证通过');

function walk(s,c,names) {
  return names.split(' ').reduce((state,name)=>send(engine,state,c.id(name)),s);
}
function unavailable(s,c,name,prior) {
  const id=c.id(name);
  assert(!find(engine,s,id)?.enabled,name);
  const a=find(engine,s,id)??(prior&&find(engine,prior,id));
  reject(engine,s,{type:a?.type??'interact',actionId:id,revision:s.revision,args:a?.args??{}});
}
const r=start(channel),d=start(trade);
const before=walk(r,channel,'reform-copy go-control reform-arrival go-works');
unavailable(before,channel,'identify-works-eve');
unavailable(before,channel,'compare-eve');
const scan=walk(before,channel,'go-control scan-echo');
unavailable(scan,channel,'scan-echo');
const inspected=walk(scan,channel,'reform-condition');
unavailable(inspected,channel,'reform-condition');
const wrong=walk(inspected,channel,'go-works compare-eda');
unavailable(wrong,channel,'identify-works-eve');
const both=walk(wrong,channel,'compare-eve');
const other=channel.pack.world.entities.find(e=>e.kind==='person'&&!e.summoned);
const missed=send(engine,both,'verify:'+other.id);
assert.equal(missed.field.verified,null);
assert.equal(missed.field.history.at(-1).event.outcome,'unverified');
const verified=walk(missed,channel,'identify-works-eve');
unavailable(verified,channel,'offer:eve:review-paper');
const accepted=walk(verified,channel,'reform-wish offer:eve:review-paper');
const ch=channel.pack.world.returnChannel;
assert.deepEqual(accepted.field.channelOutputs,{departureRegistry:[],deviceReceipts:{[ch.receiver]:[]}});
for(const change of [f=>f.deviceModes[ch.deviceId].mode='active',f=>f.deviceInspections[ch.testId].source='other',
  f=>f.consentReceipt.channelReview.inspectionRevision++,f=>f.history.at(-1).event.channelReview.deviceId='other',
  f=>f.channelOutputs.departureRegistry.push(f.verified),f=>f.history.find(h=>h.event.type==='used').args.instanceId=camera])
  tamper(accepted,change);
const returned=cold(replayEngine,walk(accepted,channel,'return:eve'));
assert.deepEqual(returned.field.channelOutputs,{departureRegistry:[],
  deviceReceipts:{[ch.receiver]:[{deviceId:ch.deviceId,result:'deactivated'}]}});
assert.equal(returned.field.deviceModes[ch.deviceId].mode,'deactivated');
unavailable(returned,channel,'return:eve',accepted);
const noTest=walk(r,channel,'reform-copy reform-witness identify-works-eve reform-wish');
unavailable(noTest,channel,'offer:eve:review-paper');
unavailable(noTest,channel,'return:eve',accepted);

const equipped=walk(d,trade,'equip-camera');
unavailable(equipped,trade,'equip-camera',d);
const read=walk(equipped,trade,'market-broker read-ledger');
const noGear=walk(d,trade,'market-broker read-ledger');
const shot=command(engine,read,trade.id('shoot-ledger'));
unavailable(noGear,trade,'shoot-ledger',read);
unavailable(walk(d,trade,'market-broker broker-market'),trade,'equip-camera',d);
unavailable(walk(equipped,trade,'market-broker'),trade,'shoot-ledger');
unavailable(d,trade,'invite-parties');
reject(engine,read,{...shot,args:{...shot.args,instanceId:starter.instanceId}});
reject(engine,read,{...shot,args:{...shot.args,targetId:trade.pack.world.transfer.target}});
for(const edit of [s=>s.bag.pop(),s=>s.bag[0].itemId=starter.itemId,s=>s.bag[0].usesLeft--,
  s=>delete s.field.inventory[camera],s=>s.field.inventory[camera]++]) {
  const forged=structuredClone(read);
  edit(forged);
  reject(engine,forged,shot);
  assert.equal(engine.loadV03Save(forged),null);
}
const borrowed=structuredClone(noGear);
borrowed.bag=structuredClone(equipped.bag);
borrowed.field.inventory=structuredClone(equipped.field.inventory);
reject(engine,borrowed,{...shot,revision:borrowed.revision});
assert.equal(engine.loadV03Save(borrowed),null);
const taken=walk(read,trade,'shoot-ledger');
unavailable(taken,trade,'shoot-ledger',read);
assert.equal(taken.bag[0].usesLeft,definition.maxUses-1);
const w=trade.pack.world,t=w.transfer;
const [low,high]=t.quotes;
const firstOffer=play(d,trade.primary.slice(0,-2),false);
unavailable(firstOffer,trade,'agree-price');
unavailable(firstOffer,trade,'settle-two');
unavailable(firstOffer,trade,'return-hero');
const prices=play(d,trade.alternate.slice(0,-2),false);
const transfer=command(engine,prices,trade.id('settle-two'));
assert.equal(prices.field.firstEntrance,'B');
assert.equal(firstOffer.field.firstEntrance,'A');
assert.equal(prices.field.currentQuote,high.id);
assert.equal(prices.field.transaction,null);
assert.equal(prices.field.consentReceipt,null);
for(const args of [{amount:low.amount},{unit:'other'},{recipientId:t.source},{quoteId:low.id},{transferId:'other'}])
  reject(engine,prices,{...transfer,args:{...transfer.args,...args}});
for(const edit of [f=>f.actorPositions[t.handler]='other',f=>f.objectHolders[t.reverse.object]=t.source,
  f=>f.gathered=false,f=>f.currentQuote=low.id,f=>f.firstEntrance='A',f=>f.evidence.pop()]) {
  tamper(prices,edit);
  const forged=structuredClone(prices);
  edit(forged.field);
  reject(engine,forged,transfer);
}
const back=walk(prices,trade,'market-clinic clinic-market');
unavailable(back,trade,'settle-two',prices);
const paid=walk(back,trade,'invite-parties settle-two');
unavailable(paid,trade,'settle-two',prices);
const tx=paid.field.transaction;
assert.deepEqual([tx.source,tx.handler,tx.recipient,tx.payment,tx.reverse,tx.revision],
  [t.source,t.handler,t.recipient,{kind:'money',amount:high.amount,unit:high.unit},t.reverse,paid.field.consentReceipt.transferRevision]);
assert.equal(paid.field.objectHolders[t.reverse.object],t.reverse.to);
assert.deepEqual(engine.v03View(paid).actions.map(a=>a.id),[trade.id('return-hero')]);
for(const edit of [f=>f.transaction.payment.amount=low.amount,f=>f.transaction.reverse.to=t.recipient,
  f=>f.consentReceipt.transferRevision--,f=>f.consentReceipt.recipientId=t.source,
  f=>f.history.at(-1).event.facts=[],f=>f.objectHolders[t.reverse.object]=t.recipient]) tamper(paid,edit);
const done=cold(replayEngine,walk(paid,trade,'return-hero'));
unavailable(done,trade,'return-hero',paid);
assert.equal(done.wallet,0);
assert.deepEqual(done.field.report.notes,trade.pack.story.trade.notes.map(n=>n.text));
assert.equal(done.field.report.witness.amount,high.amount);
const supplied=cold(replayEngine,run(engine,done,'resupply'));
assert.equal(supplied.bag[0].usesLeft,definition.maxUses);
assert.deepEqual(supplied.returnReceipt.refills,[{instanceId:camera,label:definition.label,from:definition.maxUses-2,to:definition.maxUses}]);
const onward=cold(replayEngine,run(engine,supplied,'advance'));
assert.equal(onward.field.inventory[camera],definition.maxUses);
assert(!engine.v03View(onward).box.items.find(i=>i.instanceId===camera).useUnit);
assert(!engine.v03View(onward).actions.some(a=>a.args.instanceId===camera));
reject(engine,onward,{...shot,revision:onward.revision});
const visit=Array(8).fill('market-clinic clinic-market').join(' ');
const exhausted=walk(prices,trade,visit+' ask-weigher show-contract invite-parties settle-two');
assert.deepEqual([exhausted.field.phase,exhausted.field.elapsed,exhausted.field.transaction,
  exhausted.field.consentReceipt,exhausted.field.objectHolders[t.reverse.object]],['failed',trade.pack.timeLimit,null,null,t.reverse.from]);
assert.deepEqual(exhausted.bag,prices.bag);
cold(replayEngine,exhausted);
const late=walk(read,trade,Array(18).fill('broker-market market-broker').join(' ')+' ask-clerk');
assert.equal(late.field.elapsed,trade.pack.timeLimit-1);
unavailable(late,trade,'shoot-ledger');
const escort='market-witch ask-witch witch-broker read-ledger trace-ticket broker-market show-contract compare-archive read-wrist market-clinic check-clinic clinic-market confirm-identity invite-parties hear-offer market-broker verify-receipt';
const withActor=walk(d,trade,escort);
assert.equal(withActor.field.actorPositions[t.recipient],withActor.field.position);
unavailable(withActor,trade,'broker-witch');
play(d,(escort+' check-seal broker-market invite-parties agree-price settle-two return-hero').split(' ').map(trade.id));
play(d,'market-broker ask-clerk broker-market market-clinic inspect-clinic-record clinic-market show-contract compare-archive read-wrist confirm-identity invite-parties hear-offer settle-one return-hero'.split(' ').map(trade.id));

// Existing shared-bag fixture supplies the canonical definition through its
// stage, with a different local medium. Exercise both registration orders.
const canonical=await canonicalSample(A);
const one=canonical.rows[0];
for(const reverse of [false,true]) {
  // The same starter is also present in another published stage. That
  // stage cannot stand in for the offline channel's own initial source.
  const unrelated={world:{inventory:[{...local,source:'expedition'}]}};
  const mixed=[[channel.pack.id,packs.get(channel.pack.id)],[one.id,unrelated]];
  if(reverse) mixed.reverse();
  assert.throws(()=>fieldInventory(new Map(mixed),config.exchangePoints,undefined,bindings),
    {message:'现场物品与登记来源不符。'});

  const input=pair(rows[1],one,canonical.data);
  if(!reverse) input.rows.reverse();
  const {engine:e}=await build(input);
  const enter=run(e,e.createV03Run(),'launch');
  assert.equal(enter.field.caseId,input.rows[0].id);
  const check=(s,n)=>{
    const held=s.bag.filter(i=>i.instanceId===camera);
    assert.equal(held.length,1);
    assert.deepEqual([held[0].itemId,held[0].usesLeft,s.field.inventory[camera]],[definition.itemId,n,n]);
    assert(!Object.hasOwn(held[0],'medium')&&!Object.hasOwn(held[0],'useUnit'));
    const display=e.v03View(s).box.items.find(i=>i.instanceId===camera);
    assert.equal(display.useUnit,s.field.caseId===trade.pack.id?w.inventory[0].useUnit:undefined);
  };
  const use=canonical.photos[0],route=[use,...canonical.routes[0]];
  const finish=(s,ids)=>ids.reduce((state,id)=>send(e,state,id),s);
  const closed=cold(e,finish(enter,reverse?trade.alternate:route));
  check(closed,definition.maxUses-(reverse?2:1));
  for(const refill of [false,true]) {
    const other=cold(e,run(e,refill?run(e,closed,'resupply'):closed,'advance'));
    const uses=refill?definition.maxUses:closed.field.inventory[camera];
    check(other,uses);
    assert.equal(find(e,other,trade.id('equip-camera')),undefined);
    assert.deepEqual(other.field.evidence,[]);
    assert(!find(e,other,reverse?trade.id('shoot-ledger'):use));
    const completed=cold(e,finish(other,reverse?route:trade.alternate.slice(1)));
    check(completed,uses-(reverse?1:2));
    assert.equal(completed.phase,'settlement');
    const home=cold(e,run(e,completed,'home'));
    assert.equal(home.bag.find(i=>i.instanceId===camera).usesLeft,definition.maxUses);
  }
}

// Only registered physical rows may enter a field. Use the existing packing
// fixtures to exercise a genuine nine-cell departure and an optional pickup.
const {samples}=await import('./capacity-sample.mjs');
const make=await samples(A,S);
const full=await make({stage:1,story:'public',incoming:7,topicItem:'stone'});
const opening=run(full.engine,full.engine.createV03Run(),'launch');
assert.equal(opening.bag.length,9);
assert(!opening.bag.some(i=>i.instanceId===camera));
const allPacks=new Map([...packs,...full.packs]);
const box=fieldInventory(allPacks,config.exchangePoints,full.config.swapTool,
  new Map([...bindings,...full.rows.map(r=>[r.id,r.binding])]));
const localEngine=c=>prepareFieldCase(packs.get(c.pack.id),c.entry.binding,box);
assert.equal(localEngine(channel).enter(7,opening.bag,null),null);
const stage=localEngine(trade);
const packed=stage.enter(7,opening.bag,null);
const pickup=stage.v03View(packed,opening.bag).actions.find(a=>a.type==='pickup');
assert.equal(pickup.disabledReason.code,'boxFull');
const bytes=JSON.stringify([packed,opening.bag]);
assert(!stage.v03Dispatch(packed,buildV03Command(packed,pickup),{held:opening.bag}).ok);
assert.equal(JSON.stringify([packed,opening.bag]),bytes);
const equippedCommand=command(engine,d,trade.id('equip-camera'));
reject(engine,d,{...equippedCommand,args:{...equippedCommand.args,placements:[]}});
for(const n of [0,1]) {
  let held=box.bag({inventory:{[camera]:n}});
  let field=stage.enter(7,held,null);
  assert(!stage.v03View(field,held).actions.some(a=>a.type==='pickup'));
  for(const name of ['market-broker','read-ledger','shoot-ledger']) {
    const v=stage.v03View(field,held),a=v.actions.find(a=>a.id===trade.id(name));
    const old=JSON.stringify([field,held]);
    const result=stage.v03Dispatch(field,buildV03Command(v,a),{held});
    assert.equal(JSON.stringify([field,held]),old);
    if(name==='shoot-ledger'&&!n) {
      assert(!a.enabled&&!result.ok);
      assert.equal(field.inventory[camera],0);
    } else {
      assert(result.ok);
      field=result.state;
      held=stage.carry(field,{bag:held}).bag;
    }
  }
  assert.equal(held[0].usesLeft,0);
}
console.log('逐步对照、冷读、伪造、耗尽、同实例与容量通过',{steps,rejections,colds});
