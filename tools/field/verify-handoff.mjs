import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build,registerForAdmission} from './build.mjs';
import {digest,sha256} from './producer.mjs';
import {createSystemExploration} from '../../dist/system-exploration.mjs';
import {buildV03Command} from '../../dist/v03-adapter.mjs';
import {adaptRuntimeView} from '../../dist/v04-route.mjs';
import {fieldOptions} from '../../dist/field-actions.mjs';
import {SAFE_SCENE} from '../../dist/hud-gl.mjs';
import {hotspots,pointInHotspot} from '../../dist/scene-gl.mjs';

const [A,S,production]=process.argv.slice(2);
assert(process.argv.length===5&&A&&S&&production,'Usage: node tools/field/verify-handoff.mjs A S SOURCE_BUILD');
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
const {primaryRoutes,alternateRoutes}=await reference('tools/unified/routes.mjs');
const data=new Map(),targets=new Map(),groups=[[],[]];
for(const {rowId,binding,source,sourceMap,sourceMapSha256} of catalog) {
  if(binding.readerVersion!=='unified-1'||source.revision) continue;
  const bytes=pinned(join(root,binding.path),binding.packSha256),{world:w,id,story}=JSON.parse(bytes);
  if(!w.localHandoff&&!w.obligations) continue;
  const map=JSON.parse(pinned(join(root,sourceMap),sourceMapSha256));
  assert.deepEqual([map.row,map.source,map.target.caseId,digest({packSha256:binding.packSha256,sourceMap:map})],
    [rowId,source,id,binding.bundleSha256]);
  const c=JSON.parse(pinned(join(A,source.file),source.sha256));
  assert.deepEqual(w.inventory,[]);
  assert.deepEqual(c.identityRule,{suspectId:w.entities.find(e=>e.summoned).id,proof:w.identityProof,
    sources:w.identityProof.map(f=>w.facts.find(r=>r.id===f).source)});
  const actions=new Map(),ids=new Map(),h=w.localHandoff;
  const issuers=new Map([
    ...w.fieldwork.topics.map(t=>[t.records[0],t]),
    ...w.refusals.map(r=>[r.claim,r]),
    ...(w.negotiation.materialChecks??[]).map(r=>[r.resultFact,r]),
    ...(h?[[h.ready.fact,h.ready],[h.complete.fact,{...h.complete,requiresOpened:true}]]:
      w.obligations.map(r=>[r.resultFact,r])),
  ]);
  for(const [key,{id:name,path}] of Object.entries({...map.actions,...map.edges})) {
    const a=path.split('/').slice(1).reduce((obj,k)=>obj[k],c);
    assert.equal(a.id,name);
    if(a.grant) {
      const r=issuers.get(a.grant);
      assert.equal(w.facts.find(f=>f.id===a.grant).source,a.target);
      assert.deepEqual([story.choices[key].label,r.materials??r.requires,r.excludes??r.hideWith,
        !!r.requiresOpened,!!(r.requiresIdentity||r.afterIdentity||r.requiresOpened)],
        [a.label,a.requires??[],a.visibleWhen?.excludes,a.visibleWhen?.completedAction===c.fieldNegotiation.opening.id,
          !!a.afterIdentity],key);
    }
    actions.set(key,a);
    ids.set(name,key);
  }
  assert.equal(ids.size,c.actions.length+c.edges.length);
  assert.deepEqual(w.negotiation.offers[0].requires,c.actions.find(a=>a.negotiation==='agree').requires);
  const route=names=>names.map(name=>ids.get(name));
  targets.set(id,{rowId,binding,c,actions,primary:route(primaryRoutes[rowId]),alternate:alternateRoutes[rowId]&&route(alternateRoutes[rowId])});
  const category=ledger.templates.find(t=>rowId.startsWith(t.id+'.')).domain;
  groups[w.localHandoff?0:1].push({id,binding,localPreview:true,roundOnly:true,
    round:{scriptId:rowId,category,weight:1,inventoryMode:'shared-field'}});
  data.set('/'+binding.path,bytes);
}
assert.deepEqual(groups.map(g=>g.length),[3,3]);
const {packs}=await build({rows:groups.flat(),data:new Map(data)});
const totals={steps:0,alternate:0,refused:0,exhausted:0,forged:0,invalid:0,rounds:0};
function option(engine,s,id) {
  const v=engine.v03View(s),a=v.actions.find(x=>x.id===id);
  assert(a?.enabled,id);
  return buildV03Command(v,a);
}
function step(engine,s,id) {
  const r=engine.v03Dispatch(s,option(engine,s,id));
  assert(r.ok,id);
  return r.state;
}
for(const [caseId,{rowId,binding,c,actions,primary,alternate}] of targets) {
  const pack=packs.get(caseId),w=pack.world,{localHandoff:h,obligations:[o]=[]}=w;
  const subject=w.entities.find(e=>e.summoned),open='negotiate:'+subject.id;
  const ready=h&&['readyCollaborator',h.hotspot,h.id].join(':');
  const finish=h?['completeHandoff',subject.id,h.id].join(':'):['releaseObligation',o.target,o.relationId].join(':');
  const result=h?h.complete.fact:o.resultFact,offer=primary.at(-2),send=primary.at(-1);
  const create=()=>createSystemExploration(pack,{fixedBinding:binding});
  const engine=create(),ref=original(pack,{fixedBinding:binding});
  const initial=()=>engine.createV03Run(7),cold=s=>create().loadV03Save(JSON.stringify(s));
  const act=(s,id)=>step(engine,s,id),find=(s,id)=>engine.v03View(s).actions.find(a=>a.id===id);
  const before=new Map(),commands=new Map();
  function reject(s,id,patch={}) {
    const raw=JSON.stringify(s);
    assert(commands.has(id));
    const r=engine.v03Dispatch(s,{...commands.get(id),revision:s.revision,...patch});
    assert(!r.ok&&r.state===s&&!r.fieldRecord&&!r.scene,id);
    assert.equal(JSON.stringify(s),raw);
  }
  function tamper(s,id,edit) {
    const bad=structuredClone(s);
    edit(bad);
    assert.equal(cold(bad),null);
    assert.deepEqual(engine.v03View(bad).actions,[]);
    reject(bad,id);
    totals.forged++;
  }
  // Compare the public choices, actual deltas, feedback and replay at each prefix.
  const choices=v=>v.actions.map(({id,cost,enabled,fieldChoice})=>[id,cost,enabled,fieldChoice.category]).sort();
  function play(route) {
    let s=initial(),expected=ref.createV03Run(7);
    for(const id of route) {
      const v=engine.v03View(s),a=find(s,id),source=actions.get(id);
      assert.deepEqual(choices(v),choices(ref.v03View(expected)),rowId+' '+id);
      assert.equal(s.position,source.at??source.from);
      assert.equal(a.cost,source.cost);
      if(source.category) assert.equal(a.fieldChoice.category,source.category);
      assert.deepEqual(a.args.targetId,source.target);
      if(!s.verified) {
        assert(!v.identity.suspectId&&!v.identity.verifiedSources.length&&!find(s,open)&&!find(s,offer));
        const person=v.hotspots.find(t=>t.id===subject.id);
        if(person) assert.equal(person.label,subject.label);
        for(const x of v.actions.filter(x=>x.id.startsWith('verify:'))) assert.deepEqual([x.label,x.detail],['核对身份',undefined]);
      }
      if(!s.history.some(x=>x.id===open)&&(h||o.requiresOpened)) assert(!find(s,finish));
      if(id===send) assert(a.requiresConfirmation&&a.fieldReturn&&s.consentReceipt.consent&&v.actions.length===1);
      else assert(!find(s,send)&&!s.consentReceipt);
      const model=adaptRuntimeView(v),records=engine.reviewField(s).records;
      model.fieldOptionsByTarget=new Map(model.authoredHotspots.map(t=>[t.id,
        fieldOptions(t,model.actions.filter(x=>t.actions.includes(x.id)),records)]));
      const hits=hotspots(SAFE_SCENE,model),hit=hits.find(t=>t.actions.some(x=>x.id===id&&x.status==='execute'));
      assert(hit,id);
      assert.deepEqual(hits.filter(t=>pointInHotspot(t,{x:hit.x+hit.w/2,y:hit.y+hit.h/2})).map(t=>t.id),[hit.id]);
      before.set(id,s);
      const cmd=option(engine,s,id);
      commands.set(id,cmd);
      const actual=engine.v03Dispatch(s,cmd,{recordField:true}),base=ref.v03Dispatch(expected,cmd);
      assert(actual.ok&&base.ok,id);
      assert.deepEqual(actual.state,base.state,id);
      assert.deepEqual(actual.scene,base.scene,id);
      assert.equal(actual.state.elapsed,s.elapsed+source.cost);
      if(source.grant) assert.deepEqual(actual.state.history.at(-1).event.facts,[source.grant]);
      s=cold(actual.state);
      assert.deepEqual(s,actual.state);
      assert.deepEqual(engine.v03View(s),actual.view);
      assert(!engine.v03Dispatch(s,cmd).ok);
      expected=base.state;
      totals.steps++;
    }
    assert.equal(s.phase,'complete');
    assert.deepEqual(s.report.outcome,c.fieldNegotiation.agreements[actions.get(offer).id].outcome);
    assert.deepEqual(s.report.returnAuthorization,{target:subject.id,kind:'voluntary',consent:true});
    const log=engine.reviewField(s);
    assert.deepEqual(log.evidence,ref.reviewField(expected).evidence);
    assert.deepEqual(log.records.find(r=>r.action.id===finish).acquired,[result]);
    return s;
  }
  if(alternate) {play(alternate);totals.alternate++}
  const done=play(primary),issued=before.get(offer),agreed=before.get(send);
  assert(!issued.consentReceipt&&issued.evidence.includes(result));
  reject(done,send);
  reject(issued,send);
  reject(agreed,offer);
  reject(before.get(open),finish);
  reject(before.get(finish),offer);
  tamper(before.get(finish),finish,b=>b.actorPositions[subject.id]=pack.start);
  tamper(before.get(finish),finish,b=>b.history.find(x=>x.id===open).event.target='other');
  const travel=(s,to)=>act(s,'move:'+w.links.find(l=>l.from===s.position&&l.to===to).id);
  for(const id of primary.filter(id=>id===finish||id===ready||id.startsWith('compare:')||id===offer)) {
    const s=before.get(id),args=commands.get(id).args,prefix=primary.slice(0,primary.indexOf(id));
    for(const key of Object.keys(args)) reject(s,id,{args:{...args,[key]:'other'}});
    reject(s,id,{type:'travel'});
    reject(act(s,id),id);
    reject(travel(s,pack.start),id);
    for(const fact of actions.get(id).requires??[]) {
      const missing=prefix.filter(k=>actions.get(k).grant!==fact).reduce(act,initial());
      assert(!missing.evidence.includes(fact)&&missing.position===s.position&&!find(missing,id)?.enabled);
      reject(missing,id);
      tamper(missing,id,b=>b.evidence.push(fact));
    }
    // Spend real time on a focus and/or round trips, keeping the action available.
    let late=s;
    if((pack.timeLimit-s.elapsed)%2===0) late=prefix.reduce((p,k)=>
      act(k==='verify:'+subject.id?act(p,'focus:'+subject.id):p,k),initial());
    while(late.elapsed+1<pack.timeLimit) late=travel(travel(late,pack.start),s.position);
    const failed=act(late,id);
    assert.equal(failed.phase,'failed');
    assert.equal(failed.history.at(-1).event.type,'exhausted');
    assert.deepEqual(failed,step(ref,late,id));
    for(const key of ['evidence','obligations','localHandoffState','inventory']) assert.deepEqual(failed[key],late[key]);
    assert(!failed.consentReceipt&&!failed.report);
    assert.deepEqual(cold(failed),failed);
    reject(failed,send);
    totals.exhausted++;
  }
  for(const r of w.refusals) {
    const id=['raise',r.target,r.id].join(':'),s=before.get(finish);
    assert(!find(issued,id));
    const refused=act(s,id);
    assert.deepEqual(refused,step(ref,s,id));
    assert.deepEqual(cold(refused),refused);
    assert.deepEqual(refused.history.at(-1).event.facts,[r.claim]);
    const back=travel(travel(refused,pack.start),s.position);
    for(const k of [ready,finish,offer,send].filter(Boolean)) {
      assert(!find(back,k));
      reject(back,k);
    }
    assert(!find(back,id)&&find(back,'closeInquiry:case').requiresConfirmation);
    const failed=act(back,'closeInquiry:case');
    assert(failed.phase==='failed'&&!failed.report&&!failed.consentReceipt&&!failed.evidence.includes(result));
    assert.deepEqual(failed,step(ref,back,'closeInquiry:case'));
    assert.deepEqual(cold(failed),failed);
    totals.refused++;
  }
  const index=issued.history.length-1;
  assert.equal(issued.history[index].id,finish);
  const revisit=travel(travel(issued,pack.start),issued.position);
  reject(revisit,finish);
  assert.equal(act(act(revisit,offer),send).phase,'complete');
  for(const [i,x] of agreed.history.entries()) {
    tamper(agreed,send,b=>b.history[i].id='other');
    if(x.event.facts) tamper(agreed,send,b=>b.history[i].event.facts=[]);
  }
  tamper(issued,offer,b=>b.history[index].event.at=pack.start);
  tamper(issued,offer,b=>[b.history[index-1],b.history[index]]=[b.history[index],b.history[index-1]]);
  tamper(issued,offer,b=>b.actorPositions[subject.id]=pack.start);
  tamper(issued,offer,b=>b.elapsed--);
  tamper(agreed,send,b=>b.verified=null);
  tamper(agreed,send,b=>b.consentReceipt.revision--);
  tamper(agreed,send,b=>b.history.at(-1).event.offer='other');
  if(h) {
    tamper(issued,offer,b=>b.localHandoffState.ready.collaboratorId='other');
    tamper(issued,offer,b=>b.localHandoffState.complete.readyRevision++);
    tamper(issued,offer,b=>b.localHandoffState.complete.participants.reverse());
    tamper(agreed,send,b=>b.history.at(-1).event.handoffRevision=--b.consentReceipt.handoffRevision);
  } else {
    tamper(issued,offer,b=>b.obligations[o.relationId]='active');
    for(const key of ['relationId','revision','materials','scope']) tamper(issued,offer,b=>b.history[index].event[key]='other');
  }
  // Constructor-only controls. Never register changed bytes or issue a replacement binding.
  function invalid(edit) {
    const p=structuredClone(pack),world=p.world;
    edit(world,world.localHandoff??world.obligations[0],world.negotiation.offers[0]);
    assert.throws(()=>createSystemExploration(p,{fixedBinding:binding}),TypeError);
    totals.invalid++;
  }
  invalid((w,r)=>r.at=pack.start);
  invalid((w,r)=>r.item='other');
  invalid(w=>w.inventory.push({id:'other',origin:'bureau',medium:'other',label:'other',visual:'other',uses:null,x:0,y:0}));
  invalid(w=>w.undertaking={});
  invalid((w,r)=>delete r[h?'collaborator':'scope']);
  invalid((w,r)=> (r.complete??r).requires=w.identityProof);
  invalid((w,r)=> (r.complete??r).excludes=[]);
  invalid((w,r)=> (r.complete??r).cost=0);
  invalid((w,r,a)=>a.excludes=[]);
  invalid((w,r,a)=>a.requires=w.identityProof);
  invalid((w,r,a)=>a[h?'localHandoff':'obligation']='other');
  invalid(w=>w.facts.find(f=>f.id===result).source=w.facts[0].source);
  invalid(w=>w.fieldwork.topics[0].records.push(result));
  invalid(w=>w.refusals[0].excludes=[]);
  if(h) {
    invalid((w,r)=>r.ready.requires=[result]);
    invalid((w,r)=>r.collaborator=r.subject);
    invalid((w,r)=>r.dispatchAt=pack.start);
    invalid((w,r)=>r.complete.requires=r.complete.requires.filter(f=>f!==r.ready.fact));
  } else {
    invalid((w,r)=>r.requiresOpened=!r.requiresOpened);
    invalid((w,r)=>r.requiresIdentity=!r.requiresIdentity);
    invalid((w,r)=>r.contractSettlement={});
    invalid((w,r)=>w.obligations.push({...r,relationId:'other'}));
    if(w.negotiation.materialChecks) invalid((w,r)=>r.requires=w.negotiation.materialChecks[0].materials);
  }
  assert.throws(()=>createSystemExploration(pack),TypeError);
  assert.throws(()=>createSystemExploration(pack,{fixedBinding:{...binding,caseId:'other'}}),TypeError);
  const aliases=new Map([subject.id,h?.id,h?.hotspot,h?.collaborator,o?.relationId,o?.target,result,h?.ready.fact,
    ...w.identityProof].filter(Boolean).map((k,i)=>[k,'alias-'+i]));
  const rename=value=>value.split(':').map(k=>aliases.get(k)??k).join(':');
  const dictionaries=['speakers','investigationCards','choices','actorPositions','people','obligations'];
  const copy=(x,parent)=>Array.isArray(x)?x.map(v=>copy(v)):x&&typeof x==='object'?
    Object.fromEntries(Object.entries(x).map(([k,v])=>[dictionaries.includes(parent)?rename(k):k,copy(v,k)])):
    typeof x==='string'?rename(x):x;
  const renamed=createSystemExploration(copy(pack),{fixedBinding:binding});
  const replay=primary.map(rename).reduce((s,id)=>step(renamed,s,id),renamed.createV03Run(7));
  assert.deepEqual(replay,copy(done));
  assert.equal(renamed.loadV03Save(done),null);
  console.log(rowId,finish,done.elapsed,done.report.score);
}

// Use both strict entry points. Rebuild from original bytes for each room checkpoint.
for(const [i,first] of groups[0].entries()) {
  const rows=[first,groups[1][i]];
  const {engine}=await build({rows,data:new Map(data)});
  let s=engine.createV03Run(),prior,lastCommands;
  async function commit(command) {
    const r=engine.v03Dispatch(s,command);
    assert(r.ok,command.actionId);
    const {engine:cold}=await registerForAdmission(rows,data);
    s=cold.loadV03Save(JSON.stringify(r.state));
    assert.deepEqual(s,r.state);
    assert.deepEqual(cold.v03View(s),r.view);
  }
  const run=actionId=>commit({type:'run',actionId,revision:s.revision,args:{}});
  for(const action of ['launch','advance']) {
    await run(action);
    assert.equal(s.phase,'field');
    assert.deepEqual([s.field.history,s.field.evidence,s.field.inventory,s.field.consentReceipt,s.bag],[[],[],{},null,[]]);
    assert.deepEqual(engine.reviewField(s).records,[]);
    if(prior) {
      assert.notEqual(prior.caseId,s.field.caseId);
      for(const key of ['consentReceipt',prior.obligations?'obligations':'localHandoffState']) {
        const bad=structuredClone(s);
        bad.field[key]=prior[key];
        assert.equal(engine.loadV03Save(bad),null);
      }
      for(const cmd of lastCommands) {
        const rejected=engine.v03Dispatch(s,{...cmd,revision:s.revision});
        assert(!rejected.ok&&rejected.state===s);
      }
    }
    lastCommands=[];
    for(const id of targets.get(s.field.caseId).primary) {
      const cmd=option(engine,s,id);
      if(/^(readyCollaborator|completeHandoff|releaseObligation|offer|return):/.test(id)) lastCommands.push(cmd);
      await commit(cmd);
    }
    assert.equal(s.phase,prior?'settlement':'between');
    prior=s.field;
  }
  const reports=s.reports;
  await run('home');
  assert.deepEqual([s.phase,s.field,s.lastSettlement.reports],['room',null,reports]);
  totals.rounds++;
}
console.log(totals);
