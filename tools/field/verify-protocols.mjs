import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {bind,build} from './build.mjs';
import {sha256} from './producer.mjs';
import {createSystemExploration} from '../../dist/system-exploration.mjs';
import {prepareFieldCase} from '../../dist/run-field-case.mjs';
import {buildV03Command} from '../../dist/v03-adapter.mjs';
import {adaptRuntimeView} from '../../dist/v04-route.mjs';
import {fieldOptions} from '../../dist/field-actions.mjs';
import {SAFE_SCENE} from '../../dist/hud-gl.mjs';
import {hotspots,pointInHotspot} from '../../dist/scene-gl.mjs';

const [A,S,production]=process.argv.slice(2);
assert(A&&S&&production,'Usage: node tools/field/verify-protocols.mjs A S SOURCE_BUILD');
const root=join(production,'unified');
function pinned(file,hash) {
  const bytes=readFileSync(file);
  assert.equal(sha256(bytes),hash,file);
  return bytes;
}
const {rows:catalog}=JSON.parse(pinned(join(root,'catalog.json'),'c91bb2053b0f79a5ce95c673c2ecdc51e711d6057c39b9fb41257537a28569fb'));
const {runtime}=JSON.parse(pinned(join(root,'fingerprints.json'),'c4ba65d656aa1b111b50e442bba75c1683aec33eb8deff9bde19b131f29a9404'));
const ledger=JSON.parse(pinned(join(S,'docs/story-migration/ledger.json'),'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'));
// Only the fixed reference tree supplies executable comparison code.
for(const [file,hash] of Object.entries(runtime)) if(file.endsWith('.mjs')) pinned(join(S,file),hash);
pinned(join(S,'tools/unified/routes.mjs'),'85206302e597f6854b27a1b52e347ec91b2c12a3aebb969ff3d857d5f6044250');
const reference=file=>import(pathToFileURL(resolve(S,file)));
const {createSystemExploration:original}=await reference('dist/system-exploration.mjs');
const {primaryRoutes,alternateRoutes}=await reference('tools/unified/routes.mjs');
const data=new Map(),rows=[],targets=[];
for(const entry of catalog) {
  const {rowId,binding,source,sourceMap,sourceMapSha256}=entry;
  if(binding.readerVersion!=='unified-1'||source.revision) continue;
  const bytes=pinned(join(root,binding.path),binding.packSha256),pack=JSON.parse(bytes);
  if(!pack.world.localPassage&&!pack.world.undertaking) continue;
  const map=JSON.parse(pinned(join(root,sourceMap),sourceMapSha256));
  assert.deepEqual(bind(pack,map),binding);
  assert.deepEqual(map.source,source);
  const candidate=JSON.parse(pinned(join(A,source.file),source.sha256));
  assert.deepEqual(candidate.identityRule.proof,pack.world.identityProof);
  assert.deepEqual(candidate.identityRule.sources,pack.world.identityProof.map(id=>pack.world.facts.find(f=>f.id===id).source));
  const category=ledger.templates.find(t=>rowId.startsWith(t.id+'.')).domain;
  rows.push({id:pack.id,binding,localPreview:true,roundOnly:true,
    round:{scriptId:rowId,category,weight:1,inventoryMode:'shared-field'}});
  data.set('/'+binding.path,bytes);
  targets.push({rowId,binding,candidate,map});
}
assert.equal(targets.length,13);
const {packs}=await build({rows,data});
const totals={field:0,compared:0,cooperation:0,witness:0,personal:0,alternate:0,steps:0,forged:0,invalid:0};
for(const {rowId,binding,candidate,map} of targets) {
  const pack=packs.get(binding.caseId),w=pack.world,{localPassage:passage,undertaking}=w;
  const rule=passage??undertaking, result=passage?.resultFact??undertaking.receiptFact;
  const subject=w.entities.find(e=>e.summoned),witness=!!undertaking?.subjectOfTransfer;
  const kind=passage?(passage.fieldChecks?'field':'compared'):(witness?'witness':'personal');
  totals[kind]++;
  if(passage?.cooperation) totals.cooperation++;
  const paths={...map.actions,...map.edges};
  const resolveId=name=>Object.keys(paths).find(id=>paths[id].id===name||id===name);
  const source=id=>[...candidate.actions,...candidate.edges].find(a=>a.id===paths[id]?.id);
  const route=primaryRoutes[rowId].map(resolveId);
  const finish=passage?'clearPassage:'+subject.id+':'+rule.id:'sign:'+rule.signer;
  const divert=passage?.cooperation&&'divertPassage:'+passage.cooperation.target+':'+rule.id;
  const offer=route.at(-2),send=route.at(-1),open='negotiate:'+subject.id;
  const create=()=>createSystemExploration(pack,{fixedBinding:binding});
  const engine=create(),baseline=original(pack,{fixedBinding:binding});
  const find=(s,id)=>engine.v03View(s).actions.find(a=>a.id===id);
  const cold=s=>create().loadV03Save(JSON.stringify(s));
  const commands=new Map(),before=new Map();
  function reject(s,id,patch={}) {
    const raw=JSON.stringify(s),cmd=commands.get(id);
    assert(cmd,id);
    const r=engine.v03Dispatch(s,{...cmd,revision:s.revision,...patch});
    assert(!r.ok&&r.state===s,rowId+' '+id);
    assert.equal(JSON.stringify(s),raw);
  }
  function tamper(s,id,change) {
    const bad=structuredClone(s);
    change(bad);
    assert.equal(cold(bad),null);
    assert(!engine.v03View(bad).actions.some(a=>a.enabled));
    reject(bad,id);
    totals.forged++;
  }
  function invalid(change) {
    const bad=structuredClone(pack);
    change(bad.world,bad.world.localPassage??bad.world.undertaking,bad.world.negotiation.offers[0]);
    assert.throws(()=>createSystemExploration(bad,{fixedBinding:bind(bad,map)}),TypeError);
    totals.invalid++;
  }
  function act(s,id) {
    const view=engine.v03View(s),a=find(s,id);
    assert(a?.enabled,rowId+' '+id);
    const r=engine.v03Dispatch(s,buildV03Command(view,a));
    assert(r.ok,id);
    return r.state;
  }
  function play(sequence) {
    let state=engine.createV03Run(7),expected=baseline.createV03Run(7);
    for(const id of sequence) {
      const view=engine.v03View(state),model=adaptRuntimeView(view);
      const a=model.actions.find(a=>a.id===id);
      assert(a?.enabled,rowId+' '+id);
      assert.equal(a.cost,source(id).cost);
      assert.equal(state.position,source(id).at??source(id).from);
      if(!state.verified) {
        assert(!view.identity.suspectId&&!view.identity.verifiedSources.length);
        assert(!find(state,open)&&!find(state,offer));
        const local=view.hotspots.find(h=>h.id===subject.id);
        if(local) assert.equal(local.label,subject.label);
        for(const check of view.actions.filter(x=>x.id.startsWith('verify:'))) {
          assert.equal(check.label,'核对身份');
          assert.equal(check.detail,undefined);
        }
      }
      if(!state.history.some(h=>h.id===open)&&!witness) {
        assert(!find(state,finish));
        if(divert) assert(!find(state,divert));
      }
      if(id===send) {
        assert(a.requiresConfirmation&&a.fieldReturn&&state.consentReceipt.consent);
        assert.equal(view.actions.length,1);
      } else assert(!find(state,send)&&!state.consentReceipt);
      const records=engine.reviewField(state).records;
      model.fieldOptionsByTarget=new Map(model.authoredHotspots.map(h=>[h.id,
        fieldOptions(h,model.actions.filter(x=>h.actions.includes(x.id)),records,a.itemId)]));
      const hits=hotspots(SAFE_SCENE,model,a.itemId);
      const hit=hits.find(h=>h.actions.some(x=>x.id===id&&x.status==='execute'));
      assert(hit,id);
      const center={x:hit.x+hit.w/2,y:hit.y+hit.h/2};
      assert.deepEqual(hits.filter(h=>pointInHotspot(h,center)).map(h=>h.id),[hit.id]);
      const cmd=buildV03Command(view,a);
      before.set(id,state);
      commands.set(id,cmd);
      const r=engine.v03Dispatch(state,cmd,{recordField:true});
      const ref=baseline.v03Dispatch(expected,cmd);
      assert(r.ok&&ref.ok,id);
      assert.deepEqual(r.state,ref.state,rowId+' '+id);
      assert.equal(r.state.elapsed,state.elapsed+a.cost);
      if(source(id).grant) assert.deepEqual(r.state.history.at(-1).event.facts,[source(id).grant]);
      assert(!engine.v03Dispatch(r.state,cmd).ok);
      state=cold(r.state);
      assert.deepEqual(state,r.state);
      assert.deepEqual(engine.v03View(state),r.view);
      expected=ref.state;
      totals.steps++;
    }
    assert.equal(state.phase,'complete');
    assert.deepEqual(state.report.outcome,candidate.fieldNegotiation.agreements[source(offer).id].outcome);
    assert.deepEqual(state.report.returnAuthorization,{target:subject.id,kind:'voluntary',consent:true});
    assert.equal(engine.reviewField(state).evidence.get(result).scene.actionId,finish);
    return state;
  }
  if(alternateRoutes[rowId]) {
    play(alternateRoutes[rowId].map(resolveId));
    totals.alternate++;
  }
  const done=play(route),ready=before.get(finish),issued=before.get(offer),agreed=before.get(send);
  assert(issued.evidence.includes(result)&&!issued.consentReceipt);
  assert.equal(done.consentReceipt?.consent,true);
  reject(done,send);
  reject(ready,offer);
  reject(issued,send);
  reject(agreed,send,{args:{targetId:'other'}});
  for(const id of [finish,...(divert?[divert]:[])]) {
    const s=before.get(id),args=commands.get(id).args;
    // Omit each actual source action in turn, without editing the state.
    for(const fact of source(id).requires) {
      const prefix=route.slice(0,route.indexOf(id)).filter(step=>source(step).grant!==fact);
      const missing=prefix.reduce(act,engine.createV03Run(7));
      assert(!missing.evidence.includes(fact)&&missing.position===s.position);
      const locked=find(missing,id);
      assert(locked&&!locked.enabled);
      reject(missing,id);
      tamper(missing,id,b=>b.evidence.push(fact));
    }
    reject(s,id,{args:{...args,[passage?'passageId':'undertakingId']:'other'}});
    reject(s,id,{args:{...args,targetId:'other'}});
    reject(s,id,{type:'travel'});
    reject(act(s,id),id);
    const away=act(s,engine.v03View(s).actions.find(a=>a.type==='travel').id);
    reject(away,id);
    tamper(s,id,b=>b.evidence.push(result));
    tamper(s,id,b=>b.position=away.position);
    tamper(s,id,b=>b.elapsed--);
    // Spend real travel time until this action itself exhausts the clock.
    let late=s;
    const travel=to=>{late=act(late,'move:'+w.links.find(l=>l.from===late.position&&l.to===to).id)};
    const others=pack.nodes.filter(n=>!n.terminal&&n.id!==s.position);
    if((pack.timeLimit-late.elapsed)%2===0) {
      if(others.length>1) {travel(others[0].id);travel(others[1].id);travel(s.position)}
      else late=route.slice(0,route.indexOf(id)).reduce((b,step)=>
        act(step==='verify:'+subject.id?act(b,'focus:'+subject.id):b,step),engine.createV03Run(7));
    }
    while(late.elapsed+1<pack.timeLimit) {travel(others[0].id);travel(s.position)}
    const failed=act(late,id);
    assert.equal(failed.phase,'failed');
    assert.equal(failed.history.at(-1).event.type,'exhausted');
    assert.deepEqual(failed.evidence,late.evidence);
    assert.deepEqual(failed.localPassageState,late.localPassageState);
    assert(!failed.undertakingReceipt&&!failed.consentReceipt&&!failed.report);
    assert.deepEqual(cold(failed),failed);
    reject(failed,offer);
  }
  // An otherwise identical prefix with a swapped action, site or receipt
  // must fail at the public reducer as well as on a fresh cold read.
  const receipt=s=>passage?s.localPassageState.clearance:s.undertakingReceipt;
  const index=receipt(issued).revision-1;
  assert.equal(issued.history[index].id,finish);
  for(const [i,h] of agreed.history.entries()) {
    tamper(agreed,send,b=>b.history[i].id='other:'+h.id);
    if(h.event.facts?.length) tamper(agreed,send,b=>b.history[i].event.facts=[]);
  }
  tamper(issued,offer,b=>receipt(b).revision--);
  tamper(issued,offer,b=>b.history[index].args.targetId='other');
  tamper(issued,offer,b=>[b.history[index-1],b.history[index]]=[b.history[index],b.history[index-1]]);
  tamper(agreed,send,b=>b.consentReceipt.revision--);
  tamper(agreed,send,b=>b.history.at(-1).event.offer='other');
  tamper(agreed,send,b=>b.verified='other');
  tamper(agreed,send,b=>b.caseId='other');
  if(!witness) {
    const key=passage?'passageRevision':'undertakingRevision';
    assert.equal(agreed.consentReceipt[key],index+1);
    tamper(agreed,send,b=>b.history.at(-1).event[key]=--b.consentReceipt[key]);
    tamper(ready,finish,b=>b.actorPositions[subject.id]=pack.settlement);
    reject(before.get(open),finish);
    assert(!w.refusals.some(r=>find(issued,'raise:'+r.target+':'+r.id)));
    // Refuse while still possible, including after cooperation. A closed
    // negotiation cannot be reopened by collecting a remaining material.
    const choices=s=>engine.v03View(s).actions.filter(a=>a.enabled&&a.id.startsWith('raise:'));
    const branches=[...before.values()].filter(s=>choices(s).length);
    const optional=w.fieldwork.topics.filter(t=>!route.includes([t.kind,t.target,t.id].join(':')));
    for(const t of optional) {
      const extra=[t.kind,t.target,t.id].join(':');
      const prefix=route.slice(0,route.indexOf(open)+1);
      prefix.splice(prefix.findIndex(id=>find(before.get(id),extra)?.enabled),0,extra);
      branches.push(prefix.reduce(act,engine.createV03Run(7)));
    }
    assert.equal(new Set(branches.flatMap(s=>choices(s).map(a=>a.id))).size,w.refusals.length);
    for(const s of branches) for(const action of choices(s)) {
      const refused=act(s,action.id);
      assert.deepEqual(cold(refused),refused);
      assert(!refused.consentReceipt&&!choices(refused).length);
      for(const id of [finish,offer,send,...(divert?[divert]:[])]) {
        assert(!find(refused,id));
        reject(refused,id);
      }
      const close=find(refused,'closeInquiry:case');
      assert(close?.requiresConfirmation);
      const failed=act(refused,close.id);
      assert(failed.phase==='failed'&&!failed.report&&!failed.consentReceipt);
    }
    invalid((w,r)=>r.excludes=[]);
    invalid((w,r,o)=>o.excludes=[]);
    invalid(w=>w.refusals[0].excludes=[]);
    invalid(w=>w.fieldwork.topics[0].records.push(result));
    invalid(w=>{
      const t=w.fieldwork.topics.find(t=>!w.identityProof.includes(t.records[0]));
      t.independent=true;
      w.fieldwork.topics.push({...t,id:'another'});
    });
  }
  invalid((w,r,o)=>delete o[passage?'passage':'undertaking']);
  invalid((w,r,o)=>o.requires=w.identityProof);
  invalid((w,r)=>r.at=pack.settlement);
  invalid((w,r)=>r.cost=0);
  invalid(w=>w.facts.find(f=>f.id===result).source=w.facts[0].source);
  invalid(w=>w.facts.find(f=>f.id===result).derivedFrom=w.identityProof[0]);
  invalid(w=>w.facts.find(f=>f.id===w.identityProof[0]).copiedFrom=w.identityProof[1]);
  invalid(w=>w.facts.find(f=>f.id===w.identityProof[1]).source=w.facts.find(f=>f.id===w.identityProof[0]).source);
  assert.throws(()=>createSystemExploration(pack,{fixedBinding:{...binding,readerVersion:'unified-6'}}),TypeError);
  assert.throws(()=>createSystemExploration(pack,{fixedBinding:{...binding,caseId:'other'}}),TypeError);
  if(passage) {
    assert.equal(engine.v03View(issued).localPassage.status,'clear');
    tamper(issued,offer,b=>receipt(b).party.reverse());
    tamper(issued,offer,b=>b.localPassageState.blockers[rule.blockers[0].id]='blocking');
    invalid((w,r)=>r.party.reverse());
    invalid((w,r)=>r.blockers.push({...r.blockers[0]}));
    invalid((w,r)=>r.blockers[0].participant=subject.id);
    invalid((w,r)=>r.completionTarget=subject.id);
    if(rule.fieldChecks) {
      tamper(issued,offer,b=>receipt(b).fieldCheckRevisions.reverse());
      invalid((w,r)=>r.fieldChecks[0].actionId=r.fieldChecks[1].actionId);
      invalid((w,r)=>r.fieldChecks[0].at=pack.settlement);
      invalid((w,r)=>r.fieldChecks[0].target=subject.id);
      invalid((w,r)=>r.compared=result);
    } else {
      tamper(issued,offer,b=>receipt(b).comparedRevision--);
      invalid((w,r)=>r.compared=result);
    }
    if(divert) {
      reject(before.get(divert),finish);
      tamper(ready,finish,b=>b.localPassageState.cooperation.record.comparedRevision--);
      tamper(issued,offer,b=>receipt(b).cooperationRevision--);
      invalid((w,r)=>r.cooperation.participant=r.blockers[0].participant);
      invalid((w,r)=>r.cooperation.actor='investigator');
      invalid((w,r)=>r.cooperation.resultFact=result);
    }
  } else {
    tamper(issued,offer,b=>receipt(b).signerId='other');
    invalid((w,r)=>r.signer=w.entities.find(e=>e.kind==='object').id);
    invalid((w,r)=>r.requires=[result]);
    if(witness) {
      const required=w.negotiation.offers[0].requires;
      const item=w.entities.flatMap(e=>e.records??[]).find(id=>
        !w.identityProof.includes(id)&&!required.includes(id)&&!rule.requires.includes(id));
      assert(item&&required.includes(result),rowId);
      const preview=prepareFieldCase(pack,binding);
      assert.deepEqual(preview.completionFlags([{evidence:[item],flag:'optional'},
        {evidence:[result],flag:'required'}],[]),
        [{known:new Set(['required']),unknown:new Set(['optional'])}],rowId);
      invalid((w,r)=>w.entities.find(e=>e.id===r.signer).evidenceSource='other');
      invalid((w,r)=>w.entities.find(e=>e.id===subject.id).evidenceSource=w.entities.find(e=>e.id===r.signer).evidenceSource);
      invalid((w,r)=>w.entities.find(e=>e.records).records=[r.receiptFact]);
      invalid(w=>w.links[0].hotspot.id=subject.id);
      invalid(w=>delete w.undertaking);
      if(rule.at!==subject.at) assert(!ready.verified&&issued.position!==rule.at);
      // At a shared site all people have the same public verify operation.
      const early=before.get('verify:'+subject.id);
      if(rule.at===subject.at) {
        const wrong=act(early,'verify:'+rule.signer);
        assert(!wrong.verified&&!find(wrong,open));
        assert.equal(act(wrong,'verify:'+subject.id).verified,subject.id);
      }
    } else {
      tamper(issued,offer,b=>receipt(b).prerequisites[0].revision--);
      invalid((w,r)=>r.sources[0].actionId='other');
      invalid((w,r)=>r.sources[0].fact=result);
      invalid((w,r)=>r.kind='linked-signatures');
    }
  }
  console.log(rowId,kind,done.elapsed,done.report.score);
}
assert.deepEqual([totals.field,totals.compared,totals.cooperation,totals.witness,totals.personal,totals.alternate],[3,4,1,3,3,2]);
console.log(totals);
