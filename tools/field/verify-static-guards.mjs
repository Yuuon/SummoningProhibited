import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {bind} from './build.mjs';
import {json,sha256} from './producer.mjs';
import {createFixedPackLoader} from '../../dist/fixed-pack.mjs';
import {createSystemExploration} from '../../dist/system-exploration.mjs';
import {adaptV03View,buildV03Command} from '../../dist/v03-adapter.mjs';
import {adaptRuntimeView} from '../../dist/v04-route.mjs';
import {fieldOptions} from '../../dist/field-actions.mjs';
import {SAFE_SCENE} from '../../dist/hud-gl.mjs';
import {hotspots,pointInHotspot,renderedSceneObjects} from '../../dist/scene-gl.mjs';

function sceneHits(engine,state) {
  const model=adaptRuntimeView(engine.v03View(state));
  const records=engine.reviewField(state).records.filter(r=>r.position===model.position);
  model.fieldOptionsByTarget=new Map(model.authoredHotspots.map(p=>[p.id,
    fieldOptions(p,model.actions.filter(a=>p.actions.includes(a.id)),records,null)]));
  const hits=hotspots(SAFE_SCENE,model,null);
  const geometry=({id,x,y,w,h,chip})=>({id,x,y,w,h,chip});
  assert.deepEqual(hits.map(geometry),renderedSceneObjects(SAFE_SCENE,model,null).map(geometry));
  assert.deepEqual(hits.map(h=>h.id),model.authoredHotspots.map(p=>p.id));
  for(const h of hits) {
    for(const box of [h,h.chip]) {
      const center={x:box.x+box.w/2,y:box.y+box.h/2};
      assert.deepEqual(hits.filter(p=>pointInHotspot(p,center)).map(p=>p.id),[h.id]);
    }
    for(const a of h.hitRects) {
      const {x,y,w,h:height}=SAFE_SCENE;
      assert(a.x>=x&&a.y>=y&&a.x+a.w<=x+w&&a.y+a.h<=y+height);
      for(const other of hits) if(other!==h) for(const b of other.hitRects)
        assert(a.x+a.w<=b.x||b.x+b.w<=a.x||a.y+a.h<=b.y||b.y+b.h<=a.y,h.id+' overlaps '+other.id);
    }
  }
  return new Map(hits.map(h=>[h.id,h]));
}

const [data,reference,build]=process.argv.slice(2);
assert(data&&reference,'Usage: node tools/field/verify-static-guards.mjs CANDIDATE_DATA REFERENCE_TREE [SOURCE_BUILD]');
assert.equal(execFileSync('git',['-C',reference,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),
  '349f64174051bdd04a3b2cc57083fa6608c671bf');
const load=file=>import(pathToFileURL(resolve(reference,'tools',file+'.mjs')));
const producer=name=>load('story-migration/'+name+'-comparison');
const {compileCandidateComparison}=await producer('candidate-world');
const {instanceAndRecovery}=await producer('instance-and-recovery');
const {fourRegularComparisons}=await producer('four-regular');
const {cultR09Mappings}=await producer('cult-r09');
const {primaryRoutes,alternateRoutes}=await load('unified/routes');
const ledger=await readFile(join(reference,'docs/story-migration/ledger.json'));
assert.equal(sha256(ledger),'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469');
const {rows}=JSON.parse(ledger);
const built=file=>readFile(join(build,'unified',file));
let catalog;
if(build) {
  const bytes=await built('catalog.json');
  assert.equal(sha256(bytes),'c91bb2053b0f79a5ce95c673c2ecdc51e711d6057c39b9fb41257537a28569fb');
  catalog=JSON.parse(bytes).rows;
}

for(const [row,mapping,pin,elapsed,score] of [
  ['royal-mandate.r11',instanceAndRecovery,'00114b9ee59e0b12ef9c873662a752edc5e26c0a9f66399b227823b0d035c9de',13,96],
  ['trend.r09',fourRegularComparisons,'d1cff28929ae313e33cd883630027efa0e40d10d3381f95f280b93d857865cc7',12,98],
  ['cult.r09',cultR09Mappings,'97dd11a9427818b3b7a2f79d51b102bf6edbcc48c3e89d6b96d70af856450bf1',11,100],
  ['pursuit.r07',fourRegularComparisons,'1d2ab4db60bddaff6d233126c833bd85f2915680c032597668ffa8d45d54e8fb',12,98],
]) {
  const record=rows[row],raw=await readFile(join(data,record.candidate.file));
  const compiled=compileCandidateComparison(raw,row,record,mapping[row]);
  const {sourceMap}=compiled,binding=bind(compiled.pack,sourceMap);
  assert.equal(sha256(raw),sourceMap.source.sha256);
  assert.equal(binding.readerVersion,'unified-1');
  assert.equal(binding.bundleSha256,pin);
  if(catalog) {
    const entry=catalog.find(r=>r.rowId===row);
    assert.deepEqual(entry.binding,binding);
    assert.deepEqual(JSON.parse(await built(entry.sourceMap)),sourceMap);
  }
  const read=createFixedPackLoader({manifest:[binding],sha256,
    readPack:build?built:()=>Buffer.from(json(compiled.pack))});
  const {pack}=await read(binding);
  const engine=createSystemExploration(pack,{fixedBinding:binding});
  const names=new Map(Object.entries({...sourceMap.actions,...sourceMap.edges}).map(([id,a])=>[a.id,id]));
  const sourceName=(...parts)=>sourceMap.actions[parts.join(':')].id;
  const {fieldwork,negotiation}=pack.world;
  const [check]=negotiation.materialChecks;
  const comparison=sourceName('compare',check.target,check.resultFact);
  const view=s=>engine.v03View(s);
  const find=(s,name)=>view(s).actions.find(a=>a.id===names.get(name));
  const cold=s=>engine.loadV03Save(JSON.stringify(s));
  const start=()=>engine.createV03Run(7);
  function act(s,id) {
    const v=view(s),a=adaptV03View(v).actions.find(a=>a.id===id);
    assert(a?.enabled,row+' '+id);
    const cmd=buildV03Command(v,a);
    const result=engine.v03Dispatch(s,cmd,{recordField:true});
    assert(result.ok,id);
    assert(!engine.v03Dispatch(result.state,cmd).ok);
    const restored=cold(result.state);
    assert.deepEqual(restored,result.state);
    assert.deepEqual(view(restored),result.view);
    return restored;
  }
  const step=(s,name)=>act(s,names.get(name));
  const walk=(s,route)=>route.reduce(step,s);
  const before=new Map(),commands=new Map();
  let s=start();
  for(const name of primaryRoutes[row]) {
    before.set(name,s);
    commands.set(name,buildV03Command(view(s),find(s,name)));
    if(name==='send') {
      assert.equal(find(s,name).cost,0);
      assert(find(s,name).requiresConfirmation&&s.consentReceipt?.consent);
      assert.equal(s.consentReceipt.revision,s.revision);
    } else assert(!s.consentReceipt&&!find(s,'send'));
    s=step(s,name);
  }
  assert.deepEqual([s.phase,s.elapsed,s.report.score],['complete',elapsed,score]);
  assert.deepEqual(s.report.returnAuthorization,{kind:'voluntary',target:check.target,consent:true});
  assert.deepEqual(s.history.slice(-2).map(h=>h.event.type),['agreed','returned']);
  assert.equal(engine.reviewField(s).evidence.get(check.resultFact).scene.actionId,names.get(comparison));
  const agreed=before.get('send'),ready=before.get('agree'),materials=before.get(comparison);
  const entry=(state,name)=>state.history.find(h=>h.id===names.get(name));
  function reject(state,name,args=commands.get(name).args) {
    const snapshot=JSON.stringify(state);
    const result=engine.v03Dispatch(state,{...commands.get(name),revision:state.revision,args});
    assert(!result.ok&&result.state===state,row+' accepted '+name);
    assert.equal(JSON.stringify(state),snapshot);
  }
  function tamper(state,name,mutate) {
    const bad=structuredClone(state);
    mutate(bad);
    assert.equal(cold(bad),null);
    assert(!find(bad,name)?.enabled);
    reject(bad,name);
  }
  function invalid(change) {
    const bad=structuredClone(pack);
    change(bad.world,bad.world.fieldwork.topics,bad.world.negotiation);
    const fixedBinding=bind(bad,sourceMap);
    assert.throws(()=>createSystemExploration(bad,{fixedBinding}),TypeError);
  }
  function sealed(state) {
    const refused=step(state,'do-refusal0');
    assert(!refused.consentReceipt&&view(refused).blockedResolution);
    assert(view(refused).actions.some(a=>a.id==='closeInquiry:case'&&a.requiresConfirmation));
    for(const name of [comparison,'agree','send']) {
      assert(!find(refused,name));
      reject(refused,name);
    }
    return refused;
  }

  assert(check.materials.every(id=>materials.evidence.includes(id)));
  assert(!find(materials,'agree').enabled);
  reject(materials,'agree');
  reject(materials,comparison,{targetId:check.target,materialIds:check.materials.toReversed()});
  reject(ready,'send');
  reject(agreed,'send',{targetId:'other'});
  reject(s,'send');
  tamper(agreed,'send',b=>b.consentReceipt.revision--);
  tamper(agreed,'send',b=>entry(b,'agree').args.offerId='other');
  tamper(agreed,'send',b=>b.consentReceipt=null);
  tamper(materials,comparison,b=>entry(b,'identify').args.evidenceIds.pop());
  tamper(materials,comparison,b=>entry(b,'open').event.target='other');
  tamper(ready,'agree',b=>entry(b,comparison).event.at=pack.start);
  tamper(agreed,'send',b=>entry(b,comparison).args.materialIds.reverse());
  invalid(w=>w.fieldwork.topics[0].records.push(check.resultFact));
  invalid((w,t,n)=>n.materialChecks[0].witness={});
  invalid((w,t,n)=>n.materialChecks[0].prevention={});
  for(const field of ['actors','routes','anchors','relocations']) invalid(w=>w.fieldwork[field].push({id:'move'}));
  invalid(w=>w.fieldwork.gear={});
  invalid(w=>w.inventory.push({id:'tool',origin:'world',uses:null,label:'Tool',visual:'tool',medium:'tool'}));

  const reply=fieldwork.topics.find(t=>t.kind==='ask');
  if(reply) {
    const name=sourceName('ask',reply.target,reply.id),checked=before.get(name);
    const [answer]=reply.records;
    assert.deepEqual(reply.requires,[check.resultFact]);
    assert.deepEqual(negotiation.offers[0].requires,[answer]);
    assert.deepEqual(entry(ready,name).event,{type:'researched',target:check.target,variant:reply.id,facts:[answer]});
    const response=engine.reviewField(s).records.find(r=>r.action.id===names.get(name));
    assert.deepEqual(response.acquired,[answer]);
    assert.equal(response.scene.actionId,names.get(name));
    assert(!find(before.get('open'),name));
    assert(!find(materials,name).enabled&&!find(checked,'agree').enabled);
    reject(materials,name);
    reject(checked,'agree');
    reject(checked,name,{targetId:'other'});
    reject(ready,name);
    assert(!find(ready,'do-refusal0'));
    tamper(materials,name,b=>b.evidence.push(check.resultFact));
    tamper(checked,'agree',b=>b.evidence.push(answer));
    for(const next of [name,'agree','send']) {
      for(const mutate of [h=>h.id='read:other:fake',h=>h.event.variant='other',h=>h.event.facts=[],
        h=>h.event.at=pack.start,h=>h.args.materialIds.pop(),h=>h.args.extra=true])
        tamper(before.get(next),next,b=>mutate(entry(b,comparison)));
    }
    for(const next of ['agree','send']) {
      for(const mutate of [h=>h.id=h.id.replace('ask:','read:'),h=>h.event.variant='other',h=>h.event.facts=[],
        h=>h.event.target='other',h=>h.args.targetId='other',h=>h.event.at=pack.start])
        tamper(before.get(next),next,b=>mutate(entry(b,name)));
      tamper(before.get(next),next,b=>{
        const i=b.history.indexOf(entry(b,comparison));
        b.history.splice(i,2,entry(b,name),entry(b,comparison));
        b.evidence.splice(b.evidence.indexOf(check.resultFact),2,answer,check.resultFact);
      });
    }
    tamper(agreed,'send',b=>b.history.splice(-2,2,...b.history.slice(-2).reverse()));
    const topic=topics=>topics.find(t=>t.id===reply.id);
    for(const patch of [{requires:[]},{requires:[check.materials[0]]},{requires:[],visibleWith:[check.resultFact]},
      {kind:'read'},{requiresIdentity:undefined,requiresOpened:undefined},{requiresOpened:undefined},
      {at:pack.start},{target:fieldwork.topics[0].target},{records:[answer,answer]}])
      invalid((w,t)=>Object.assign(topic(t),patch));
    invalid((w,t)=>{topic(t).independent=true;t.push({...topic(t),id:'another'})});
    invalid((w,t,n)=>n.opening=answer);
    invalid((w,t,n)=>n.offers[0].consent=answer);
    invalid((w,t,n)=>n.materialChecks[0].requires.push(answer));
    invalid((w,t,n)=>n.materialChecks[0].materials.push(answer));
    invalid((w,t,n)=>n.offers.push({id:'bypass',requires:[check.materials[0]]}));
    if(row==='royal-mandate.r11') {
      assert(s.evidence.includes('refusal0'));
      tamper(ready,'agree',b=>b.history.splice(b.history.indexOf(entry(b,'do-refusal0')),1));
      const direct=walk(start(),primaryRoutes[row].filter(id=>id!=='do-refusal0'));
      assert.deepEqual([direct.phase,direct.elapsed,direct.report.score],['complete',12,98]);
    } else {
      const refused=sealed(checked);
      assert(!find(refused,name));
      reject(refused,name);
      sealed(materials);
    }
  }

  if(row==='cult.r09') {
    const purge='do-purge',unverified=step(before.get('identify'),'go-1-0');
    assert(pack.world.identityProof.every(id=>unverified.evidence.includes(id)));
    assert(!unverified.verified&&!find(unverified,purge));
    reject(unverified,purge);
    tamper(unverified,purge,b=>b.verified=check.target);
    const early=step(before.get('open'),'go-1-0');
    assert(early.verified&&!entry(early,'open')&&find(early,purge).enabled);
    tamper(early,purge,b=>entry(b,'identify').event.outcome='unverified');
    const gathered=walk(before.get('identify'),['do-witness','identify','go-1-0',purge,'go-0-1']);
    assert(check.materials.every(id=>gathered.evidence.includes(id))&&!find(gathered,comparison));
    reject(gathered,comparison);
    const other=walk(start(),alternateRoutes[row]);
    assert.deepEqual([other.phase,other.elapsed,other.report.score],['complete',11,100]);
    const heard=step(start(),'do-hearsay');
    const withClaim=walk(heard,primaryRoutes[row].slice(0,primaryRoutes[row].indexOf(comparison)));
    sealed(withClaim);
    const compared=step(withClaim,comparison);
    assert(!find(compared,'do-refusal0'));
    assert.equal(walk(compared,['agree','send']).phase,'complete');
    for(const patch of [{requiresIdentity:false},{requiresIdentity:1},{requiresOpened:true},{kind:'ask'}])
      invalid((w,t)=>Object.assign(t.find(r=>r.requiresIdentity),patch));
  }
  if(row==='pursuit.r07') {
    const [handler]=fieldwork.topics.find(t=>t.present).present;
    const wrong=act(act(before.get('identify'),'focus:'+handler),'verify:'+handler);
    assert.equal(wrong.history.at(-1).event.outcome,'unverified');
    assert(!wrong.verified&&!find(wrong,'open'));
    assert.equal(step(wrong,'identify').verified,check.target);
    // Same actions and labels, but the control starts with distinct anchors.
    const separate=structuredClone(pack);
    const anchors=new Map([...pack.world.entities,...pack.world.links].map(p=>[p.id,p]));
    const attended=fieldwork.topics.filter(t=>t.present);
    const reads=new Set(attended.map(t=>t.target));
    for(const p of separate.world.entities) if(reads.has(p.id)) p.v-=.2;
    const control=createSystemExploration(separate,{fixedBinding:bind(separate,sourceMap)});
    const positions=new Map();
    for(const state of [...before.values(),wrong]) {
      const v=view(state),other=control.v03View(state);
      const hits=sceneHits(engine,state);
      sceneHits(control,state);
      for(const {target,at,present:[actor]} of attended) if(at===state.position&&!state.verified) {
        assert(hits.has(target)&&hits.has(actor));
        if(state.selected!==actor) assert(hits.get(actor).actions.some(a=>a.id==='focus:'+actor&&a.status==='execute'));
      }
      for(const p of v.hotspots) {
        const {u,v:original}=anchors.get(p.id);
        assert.equal(p.u,u);
        if(reads.has(p.id)) {
          assert.notEqual(p.v,original);
          if(!positions.has(p.id)) positions.set(p.id,hits.get(p.id).hitRects);
          assert.deepEqual(hits.get(p.id).hitRects,positions.get(p.id));
        } else assert.equal(p.v,original);
        assert(!Object.hasOwn(p,'present'));
      }
      assert.deepEqual(other,{...v,hotspots:v.hotspots.map(p=>reads.has(p.id)?{...p,v:anchors.get(p.id).v-.2}:p)});
      for(const a of v.actions.filter(a=>a.enabled&&a.entry==='hotspot')) {
        const option=hits.get(a.target).actions.find(o=>o.id===a.id&&o.status==='execute');
        assert(option,a.id);
        assert.deepEqual(buildV03Command(v,option),buildV03Command(v,a));
      }
    }
    for(const t of attended) {
      const name=sourceName('read',t.target,t.id),state=before.get(name);
      const [actor]=t.present;
      const record=engine.reviewField(s).records.find(r=>r.action.id===names.get(name));
      assert.equal(record.targetId,t.target);
      assert.equal(entry(s,name).event.target,t.target);
      assert.deepEqual(record.scene.backdrop.hotspots,view(state).hotspots);
      assert.equal(state.actorPositions[actor],state.position);
      tamper(state,name,b=>b.actorPositions[actor]=pack.nodes.find(p=>p.id!==t.at).id);
      tamper(state,name,b=>delete b.actorPositions[actor]);
      reject(state,name,{targetId:actor});
      const remote=pack.world.entities.find(e=>e.kind==='person'&&e.at!==t.at);
      for(const present of [null,[],actor,[actor,actor],['missing'],[t.target],[remote.id],[actor,remote.id]])
        invalid((w,topics)=>topics.find(r=>r.id===t.id).present=present);
    }
    reject(before.get('do-id-b'),'do-guarantor');
    reject(before.get('do-record'),'do-filter');
    sealed(materials);
    assert(!find(ready,'do-refusal0'));
    tamper(ready,'agree',b=>entry(b,'do-guarantor').event.variant='id-b');
  }
  console.log(row,s.revision,s.elapsed,s.report.score,s.phase);
}
console.log('Static topic guards, comparison answers, voluntary consent and cold replay passed');
