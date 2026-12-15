import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build,registerForAdmission} from './build.mjs';
import {prerequisites,protocol} from './browser-protocols.mjs';
import {digest,sha256} from './producer.mjs';
import {createSystemExploration} from '../../dist/system-exploration.mjs';
import {buildV03Command} from '../../dist/v03-adapter.mjs';
import {adaptRuntimeView} from '../../dist/v04-route.mjs';
import {fieldOptions} from '../../dist/field-actions.mjs';
import {SAFE_SCENE} from '../../dist/hud-gl.mjs';
import {hotspots,pointInHotspot} from '../../dist/scene-gl.mjs';

const [A,S,production]=process.argv.slice(2);
assert(process.argv.length===5&&A&&S&&production,'Usage: node tools/field/verify-actors.mjs A S SOURCE_BUILD');
const root=join(production,'unified');
function pinned(file,hash) {
  const bytes=readFileSync(file);
  assert.equal(sha256(bytes),hash,file);
  return bytes;
}
const {rows:catalog}=JSON.parse(pinned(join(root,'catalog.json'),'c91bb2053b0f79a5ce95c673c2ecdc51e711d6057c39b9fb41257537a28569fb'));
const {runtime}=JSON.parse(pinned(join(root,'fingerprints.json'),'c4ba65d656aa1b111b50e442bba75c1683aec33eb8deff9bde19b131f29a9404'));
const ledger=JSON.parse(pinned(join(S,'docs/story-migration/ledger.json'),'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'));
for(const [file,hash] of Object.entries(runtime)) if(file.endsWith('.mjs')) pinned(join(S,file),hash);
pinned(join(S,'tools/unified/routes.mjs'),'85206302e597f6854b27a1b52e347ec91b2c12a3aebb969ff3d857d5f6044250');
const reference=file=>import(pathToFileURL(resolve(S,file)));
const {createSystemExploration:original}=await reference('dist/system-exploration.mjs');
const {primaryRoutes}=await reference('tools/unified/routes.mjs');
const targets=new Map(),data=new Map(),counts={steps:0,invalid:0,forged:0,expired:0,refused:0};
const pairs=[['royal-mandate.r07','outsider.r05'],['despair.r04','uprising.r07'],['triumph.r05','despair.r06']];
function command(engine,s,id) {
  const view=engine.v03View(s),a=view.actions.find(x=>x.id===id);
  assert(a?.enabled,id);
  return buildV03Command(view,a);
}
function checkPoint(engine,s,id) {
  const model=adaptRuntimeView(engine.v03View(s));
  const records=engine.reviewField(s).records.filter(r=>r.position===s.position);
  model.fieldOptionsByTarget=new Map(model.authoredHotspots.map(p=>[p.id,
    fieldOptions(p,model.actions.filter(a=>p.actions.includes(a.id)),records,null)]));
  const hits=hotspots(SAFE_SCENE,model,null);
  assert.equal(hits.filter(h=>h.actions.some(a=>a.id===id&&a.status==='execute')).length,1,id);
  for(const h of hits) for(const b of [h,h.chip]) {
    const {x,y,w,h:height}=SAFE_SCENE;
    assert(b.x>=x&&b.y>=y&&b.x+b.w<=x+w&&b.y+b.h<=y+height,h.id);
    for(const other of hits) if(other!==h) for(const box of other.hitRects)
      assert(b.x+b.w<=box.x||box.x+box.w<=b.x||b.y+b.h<=box.y||box.y+box.h<=b.y,h.id+' / '+other.id);
    const center={x:b.x+b.w/2,y:b.y+b.h/2};
    assert.deepEqual(hits.filter(other=>pointInHotspot(other,center)).map(p=>p.id),[h.id],id);
  }
}
for(const rowId of pairs.flat()) {
  const {binding,source,sourceMap,sourceMapSha256}=catalog.find(c=>c.rowId===rowId);
  const bytes=pinned(join(root,binding.path),binding.packSha256),pack=JSON.parse(bytes);
  const map=JSON.parse(pinned(join(root,sourceMap),sourceMapSha256));
  const c=JSON.parse(pinned(join(A,source.file),source.sha256));
  const {world:w,id}=pack,{transfer:t,relief:r,fieldwork:work}=w,m=work?.relocations[0];
  assert.deepEqual([map.row,map.source,map.target.caseId,binding.readerVersion,w.inventory,
    digest({packSha256:binding.packSha256,sourceMap:map})],[rowId,source,id,'unified-1',[],binding.bundleSha256]);
  const subject=w.entities.find(e=>e.summoned).id;
  assert.deepEqual(c.identityRule,{suspectId:subject,proof:w.identityProof,
    sources:w.identityProof.map(k=>w.facts.find(f=>f.id===k).source)});
  for(const f of w.facts) {
    const src=c.evidence.find(e=>e.id===f.id);
    assert.deepEqual([f.kind,f.source,f.sourceLabel],[src.kind,src.source,src.sourceLabel]);
  }
  const actions=new Map(),ids=new Map();
  for(const [key,{id,path}] of Object.entries({...map.actions,...map.edges})) {
    const a=path.slice(1).split('/').reduce((x,k)=>x[k],c);
    assert.equal(a.id,id);
    actions.set(key,a);
    ids.set(id,key);
  }
  const route=primaryRoutes[rowId].map(k=>ids.get(k)),offer=route.at(-2),send=route.at(-1);
  assert.deepEqual(w.negotiation.offers[0].requires,actions.get(offer).requires);
  if(m) {
    assert.deepEqual(m.actors.map(actorId=>({actorId,to:m.to})),actions.get(['relocate',m.target,m.id].join(':')).actorMoves);
    assert.deepEqual(work.actors.map(({id})=>({id,at:w.entities.find(e=>e.id===id).at})),c.actors);
  }
  const category=ledger.templates.find(t=>rowId.startsWith(t.id+'.')).domain;
  targets.set(rowId,{row:{id,binding,localPreview:true,roundOnly:true,round:{scriptId:rowId,category,weight:1,
    inventoryMode:'shared-field'}},route});
  data.set('/'+binding.path,bytes);
  const create=()=>createSystemExploration(pack,{fixedBinding:binding});
  const e=create(),ref=original(pack,{fixedBinding:binding}),start=e.createV03Run(7);
  const find=(s,id)=>e.v03View(s).actions.find(a=>a.id===id);
  const cold=s=>create().loadV03Save(JSON.stringify(s));
  const rejected=(s,cmd,patch={})=>{
    const before=JSON.stringify(s),result=e.v03Dispatch(s,{...cmd,revision:s.revision,...patch});
    assert(!result.ok&&result.state===s,cmd.actionId);
    assert.equal(JSON.stringify(s),before);
  };
  function forged(s,cmd,change) {
    const bad=structuredClone(s);
    change(bad);
    assert.equal(cold(bad),null);
    assert.deepEqual(e.v03View(bad).actions,[]);
    rejected(bad,cmd);
    counts.forged++;
  }
  const signature=v=>v.actions.map(a=>[a.id,a.args,a.target,a.cost,a.enabled,a.disabledReason?.code,
    a.fieldChoice.category,!!a.requiresConfirmation]).sort(([a],[b])=>a.localeCompare(b));
  function step(s,id,inspect=false) {
    const cmd=command(e,s,id),actual=e.v03Dispatch(s,cmd),expected=ref.v03Dispatch(s,command(ref,s,id));
    assert(actual.ok&&expected.ok,id);
    assert.deepEqual(actual.state,expected.state,rowId+' '+id);
    const next=actual.state;
    if(inspect) {
      assert.deepEqual(signature(actual.view),signature(expected.view),id);
      assert.deepEqual(actual.view.hotspots,expected.view.hotspots,id);
      for(const key of ['sceneActors','identity','evidence','investigation','transaction','reliefRecords','consentReceipt'])
        assert.deepEqual(actual.view[key],expected.view[key],id+' '+key);
      assert.deepEqual(actual.scene,expected.scene,id);
      assert.deepEqual(cold(next),next);
      counts.steps++;
    }
    return next;
  }
  const before=new Map();
  let s=start;
  assert.deepEqual(s,ref.createV03Run(7));
  for(const id of route) {
    const a=find(s,id),src=actions.get(id),v=e.v03View(s);
    assert.deepEqual([s.position,a.cost],[src.at??src.from,src.cost]);
    if(src.at) assert.equal(map.projections?.[src.at+':'+a.target]??a.target,src.target);
    assert((src.requires??[]).every(k=>s.evidence.includes(k)));
    if(src.visibleWhen?.actorPresent) assert.equal(s.actorPositions[src.visibleWhen.actorPresent],s.position);
    assert.equal(!!a.requiresConfirmation,id===send);
    if(!s.verified) {
      assert(!v.identity.suspectId&&!v.identity.verifiedSources.length&&!find(s,offer));
      for(const check of v.actions.filter(a=>a.id.startsWith('verify:'))) assert.equal(check.label,'核对身份');
    }
    checkPoint(e,s,id);
    before.set(id,s);
    const cmd=command(e,s,id),basis=prerequisites(w,s,a,v);
    s=step(s,id,true);
    protocol(w,before.get(id),s,e.v03View(s),basis);
    assert(!e.v03Dispatch(s,cmd).ok);
    if(src.grant) {
      assert.deepEqual(s.history.at(-1).event.facts,[src.grant]);
      assert.deepEqual(e.reviewField(s).evidence,ref.reviewField(s).evidence);
    }
    if(src.actorMoves) for(const {actorId,to} of src.actorMoves) assert.equal(s.actorPositions[actorId],to);
    if(id!==offer&&id!==send) assert(!s.consentReceipt&&!find(s,send));
  }
  assert.equal(s.phase,'complete');
  assert.deepEqual(s.report.outcome,c.fieldNegotiation.agreements[actions.get(offer).id].outcome);
  const done=s,agreed=before.get(send),issued=before.get(offer),ret=command(e,agreed,send);
  assert(agreed.consentReceipt.consent&&agreed.phase==='explore'&&!agreed.report);
  assert.deepEqual(cold(agreed),agreed);
  rejected(issued,ret);
  rejected(agreed,ret,{args:{targetId:'other'}});
  rejected(done,ret);
  forged(agreed,ret,b=>b.consentReceipt.revision--);
  forged(agreed,ret,b=>b.history.at(-1).event.offer='other');
  const play=(seq,s=start)=>seq.reduce((b,k)=>step(b,k),s);
  const key=t?'transaction':m?'actorPositions':'reliefRecords';
  const critical=route.filter(k=>/^(transfer|relocate|dispatch|takeover):/.test(k));
  assert.equal(critical.length,r?2:1);
  const gate=command(e,issued,offer);
  forged(issued,gate,b=>b[key]=null);
  forged(issued,gate,b=>b.evidence.splice(0,1));
  for(const id of critical) {
    const at=before.get(id),cmd=command(e,at,id),src=actions.get(id),after=step(at,id);
    assert.deepEqual(src.requires??[],t?.requires??m?.requires??(id.startsWith('dispatch:')?r.dispatchRequires:r.takeoverRequires));
    assert.equal(after.position,at.position);
    assert.deepEqual(after.inventory,{});
    assert(!after.consentReceipt&&!after.report);
    rejected(at,gate);
    rejected(after,cmd);
    rejected(at,cmd,{args:{...cmd.args,targetId:'other'}});
    rejected(at,cmd,{args:{...cmd.args,[t?'recipientId':m?'relocationId':'unit']:'other'}});
    rejected(at,cmd,{type:'travel'});
    const leave=w.links.find(l=>l.from===at.position);
    rejected(step(at,'move:'+leave.id),cmd);
    forged(after,gate,b=>b.history.at(-1).event.target='other');
    forged(after,gate,b=>b.history.at(-1).args.targetId='other');
    forged(after,gate,b=>b.history.at(-1).event.facts=[]);
    const prefix=route.slice(0,route.indexOf(id));
    for(const missing of src.requires??[]) {
      let partial=start;
      for(const k of prefix) if(actions.get(k).grant!==missing&&find(partial,k)?.enabled) partial=step(partial,k);
      assert(partial.position===at.position&&!partial.evidence.includes(missing));
      rejected(partial,cmd);
      forged(partial,cmd,b=>b.evidence.push(missing));
    }
    // Run out on the action itself, with legal travel and the original costs.
    let late=at;
    if((pack.timeLimit-late.elapsed-1)%2) {
      const detour=w.links.find(l=>l.from===leave.to&&l.to!==leave.from&&
        w.links.some(back=>back.from===l.to&&back.to===leave.from));
      if(detour) late=play([leave,detour,w.links.find(l=>l.from===detour.to&&l.to===leave.from)].map(l=>'move:'+l.id),late);
      else late=play(prefix.slice(1));
    }
    const back=w.links.find(l=>l.from===leave.to&&l.to===leave.from);
    while(late.elapsed<pack.timeLimit-1) late=play(['move:'+leave.id,'move:'+back.id],late);
    const failed=step(late,id,true);
    assert.equal(failed.phase,'failed');
    assert.equal(failed.history.at(-1).event.type,'exhausted');
    for(const k of ['position',key,'evidence','inventory','consentReceipt','report']) assert.deepEqual(failed[k],late[k]);
    rejected(failed,cmd);
    counts.expired++;
  }
  for(const f of w.refusals) {
    const pre=m?before.get(critical[0]):issued,raise='raise:'+f.target+':'+f.id;
    checkPoint(e,pre,raise);
    const refused=step(pre,raise,true);
    assert(!refused.consentReceipt&&refused.evidence.includes(f.claim));
    rejected(refused,command(e,pre,raise));
    if(m) {
      rejected(refused,command(e,pre,critical[0]));
      assert.equal(step(refused,'closeInquiry:case',true).phase,'failed');
    } else assert.equal(play([offer,send],refused).phase,'complete');
    counts.refused++;
  }
  function invalid(change) {
    const copy=structuredClone(pack),x=copy.world;
    change(x.transfer??x.relief??x.fieldwork.relocations[0],x,x.negotiation.offers[0]);
    assert.throws(()=>createSystemExploration(copy,{fixedBinding:binding}),TypeError);
    counts.invalid++;
  }
  assert.throws(()=>createSystemExploration(pack),TypeError);
  invalid(rule=>rule.unknown=true);
  invalid((_,x)=>x.inventory.push({id:'other'}));
  invalid((_,x,o)=>o.requires=[]);
  invalid((_,x,o)=>o.unknown=true);
  invalid((_,x)=>x.entities[0].unknown=true);
  if(t) {
    for(const k of ['source','handler','recipient','present','allocation','immediate']) invalid(rule=>delete rule[k]);
    for(const k of ['quotes','reverse','gather','item','amount','confirm']) invalid(rule=>rule[k]={});
    invalid(rule=>rule.immediate=true);
    invalid(rule=>rule.present=[subject]);
    invalid(rule=>rule.present=[t.handler]);
    invalid(rule=>rule.recipient=t.handler);
    invalid(rule=>rule.target=subject);
    invalid(rule=>rule.source=subject);
    invalid(rule=>rule.handler=subject);
    invalid(rule=>delete rule.allocation.assets);
    invalid(rule=>rule.allocation.assets=[]);
    invalid(rule=>rule.allocation.assets.push(rule.allocation.assets[0]));
    invalid(rule=>delete rule.allocation.warrant);
    invalid(rule=>rule.allocation.item='other');
    invalid(rule=>rule.requires=rule.requires.filter(k=>k!==rule.allocation.warrant));
    invalid((_,x)=>x.entities.find(e=>e.records).records=[t.receipt]);
    invalid((_,x,o)=>delete o.transfer);
    for(const k of ['source','handler','recipient','at','revision','offer','id'])
      forged(issued,gate,b=>b.transaction[k]='other');
    forged(issued,gate,b=>b.transaction.payment.assets.pop());
    forged(issued,gate,b=>b.transaction.payment.warrant='other');
    forged(agreed,ret,b=>b.consentReceipt.transferRevision--);
    // The original routes put one payment before verification and one after opening.
    const order=route.filter(k=>k!==critical[0]);
    order.splice(order.indexOf(offer)-(before.get(critical[0]).verified?2:0),0,critical[0]);
    assert.deepEqual(play(order).report,done.report);
  } else if(r) {
    invalid(rule=>rule.verification={});
    invalid(rule=>rule.postAt=r.dispatchAt);
    invalid(rule=>rule.dispatcher=r.postTarget);
    invalid(rule=>rule.postTarget=subject);
    invalid(rule=>rule.takeoverRequires=[]);
    invalid((_,x)=>x.entities.find(e=>e.id===r.dispatcher).evidenceSource='other');
    invalid((_,x,o)=>delete o.relief);
    for(const k of ['dispatch','takeover']) for(const field of ['unit','targetId','at','source','revision'])
      forged(issued,gate,b=>b.reliefRecords[k][field]='other');
    forged(issued,gate,b=>b.reliefRecords.takeover.dispatchRevision++);
  } else {
    invalid(rule=>rule.to=m.at);
    invalid(rule=>rule.actors.pop());
    invalid(rule=>rule.actors.push(subject));
    invalid(rule=>rule.excludes=[]);
    invalid((_,x)=>x.fieldwork.actors[0].unknown=true);
    if(m.actors.length>1) invalid((_,x)=>x.fieldwork.anchors[0].actors.pop());
    invalid((_,x)=>x.fieldwork.actors[0].layouts.push({at:m.at,u:2,v:0}));
    invalid((_,x)=>x.fieldwork.routes.push({id:'other'}));
    invalid((_,x,o)=>o.present=['other']);
    invalid((_,x)=>x.fieldwork.topics[0].records=[m.resultFact]);
    for(const actor of m.actors) forged(issued,gate,b=>b.actorPositions[actor]=m.at);
    forged(issued,gate,b=>b.history.find(h=>h.event.type==='relocated').event.actors.pop());
    const early=step(start,'move:'+w.links.find(l=>l.from===pack.start&&l.to===m.to).id,true);
    assert(!find(early,'verify:'+subject)&&!find(early,offer));
    for(const t of work.topics.filter(t=>t.present)) assert(!find(early,[t.kind,t.target,t.id].join(':')));
  }
  // Rename internal references only in memory, without registering a replacement bundle.
  const names=[subject,...w.identityProof,...(t?[t.handler,t.source,t.id,t.receipt,t.allocation.warrant,...t.allocation.assets]:
    r?[r.unit,r.dispatcher,r.postTarget,r.onPostFact,r.dispatchFact]:[...m.actors,m.target,m.id,m.resultFact])];
  const aliases=new Map(names.map((k,i)=>[k,'alias-'+i]));
  const rename=v=>v.split(':').map(k=>aliases.get(k)??k).join(':');
  const copy=(x,parent)=>Array.isArray(x)?x.map(v=>copy(v)):x&&typeof x==='object'?
    Object.fromEntries(Object.entries(x).map(([k,v])=>[['speakers','investigationCards','choices','actorPositions','people'].includes(parent)?
      rename(k):k,copy(v,k)])):typeof x==='string'?rename(x):x;
  const other=createSystemExploration(copy(pack),{fixedBinding:binding});
  const changed=route.reduce((s,k)=>other.v03Dispatch(s,command(other,s,rename(k))).state,other.createV03Run(7));
  assert.deepEqual(changed,copy(done));
  assert.equal(other.loadV03Save(done),null);
  console.log(rowId,route.length,done.report.score);
}

for(const pair of pairs) {
  const rows=pair.map(k=>targets.get(k).row);
  const {engine:e,config}=await build({rows,data:new Map(data)});
  let s=e.createV03Run(),previous;
  async function commit(cmd) {
    const next=e.v03Dispatch(s,cmd);
    assert(next.ok,cmd.actionId);
    const {engine:cold}=await registerForAdmission(rows,data);
    s=cold.loadV03Save(JSON.stringify(next.state));
    assert.deepEqual(s,next.state);
    assert.deepEqual(cold.v03View(s),next.view);
  }
  const run=actionId=>commit({type:'run',actionId,revision:s.revision,args:{}});
  for(const action of ['launch','advance']) {
    await run(action);
    assert.deepEqual([s.field.history,s.field.evidence,s.field.inventory,s.bag,e.reviewField(s).records],[[],[],{},[],[]]);
    if(previous) for(const key of ['consentReceipt','actorPositions','transaction','reliefRecords']) if(previous[key]) {
      const bad=structuredClone(s);
      bad.field[key]=previous[key];
      assert.equal(e.loadV03Save(bad),null);
    }
    const {route}=targets.get(config.cases[s.field.caseId].scriptId);
    for(const id of route) {
      const {wallet,points,bag}=s;
      await commit(command(e,s,id));
      assert.deepEqual([s.wallet,s.points,s.bag],[wallet,points,bag]);
    }
    assert.equal(s.phase,previous?'settlement':'between');
    previous=s.field;
  }
  await run('home');
  assert(s.lastSettlement.finished&&s.lastSettlement.reports.length===2);
}
console.log(counts);
