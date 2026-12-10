import assert from 'node:assert/strict';
import test from 'node:test';
import {buildV03Command} from '../dist/v03-adapter.mjs';
import {catalogSession} from '../dist/v04-shared-runtime-sessions.mjs';
import * as source from '../dist/v04-expedition.mjs';
import sourcePack from '../dist/v04-expedition-case.mjs';
import {digest,json} from '../tools/story-migration/producer.mjs';
import {compileExpeditionComparison} from '../tools/story-migration/expedition-r05-comparison.mjs';

const compiled=await compileExpeditionComparison();
const {pack,sourceMap,registration}=compiled;
const world=catalogSession(JSON.parse(json(pack))).engine;
const legacy={createV03Run:source.createV04ExpeditionRun,v03View:source.v04ExpeditionView,
  v03Dispatch:source.v04ExpeditionDispatch,loadV03Save:source.loadV04ExpeditionSave,review:source.v04ExpeditionReview};
const bindings=new Map(Object.entries({...sourceMap.actions,...sourceMap.edges}).map(([key,{id}])=>[id,key]));
const initial=['hear-war-rumor','station-barracks','read-royal-pledge','barracks-post','ask-medic','ask-registrar',
  'post-warehouse','match-wrist','match-notch','confirm-identity'];
const reverse=[...initial.slice(0,4),'ask-registrar','ask-medic','post-warehouse','match-notch','match-wrist','confirm-identity'];
const opening='hear-compensation', ordinary='argue-terms', optimal='present-dismissal', exit='return-guest';
const papers=['warehouse-archive','read-field-order','verify-order-dispatch','archive-warehouse'];
const opened=[...initial,opening];
const afterPapers=[...opened,...papers];
const guest=sourcePack.identityRule.suspectId;

const snapshot=(engine,s)=>engine.v03View(s);
const choice=(s,id,engine=world)=>snapshot(engine,s).actions.find(a=>a.id===bindings.get(id));
function run(engine,state,id) {
  const view=snapshot(engine,state);
  const action=view.actions.find(a=>a.id===id);
  assert(action?.enabled,id+' @ '+state.position);
  assert(view.hotspots.some(h=>h.actions.includes(id)),id+' is a field action');
  const result=engine.v03Dispatch(state,buildV03Command(view,action),{recordField:true});
  assert(result.ok,id+' '+JSON.stringify(result.reason));
  assert.deepEqual(engine.loadV03Save(JSON.stringify(result.state)),result.state);
  return result;
}
const path=(ids,engine=world)=>ids.reduce((s,id)=>run(engine,s,bindings.get(id)).state,engine.createV03Run(7));
const beads=scene=>scene?.beats.map(({speakerId,speakerLabel,mode,text})=>
  [speakerId.toLowerCase(),speakerLabel,mode,text]);

test('field identity, opening and either proposal execute directly, while return still needs confirmation',()=>{
  const proven=path(initial.slice(0,-1));
  const verify=choice(proven,'confirm-identity');
  assert.deepEqual(verify.args,{targetId:guest,evidenceIds:['wrist-match','notch-match']});
  const verified=path(initial), prepared=path(afterPapers);
  for(const action of [verify,choice(verified,opening),choice(prepared,ordinary),choice(prepared,optimal)]) {
    assert.equal(action.enabled,true);
    assert.equal(action.fieldConfirmation,undefined);
    assert.equal(action.requiresConfirmation,undefined);
  }
  for(const offer of [ordinary,optimal]) {
    const pending=path([...afterPapers,offer]);
    assert.deepEqual(choice(pending,exit).args,{targetId:guest});
    assert.equal(choice(pending,exit).fieldReturn,true);
    assert.equal(choice(pending,exit).requiresConfirmation,true);
  }
});

test('pinned producer preserves source row, 13 actions, 10 edges and two visibly different agreements',async()=>{
  assert.equal(digest(await compileExpeditionComparison()),digest(compiled));
  assert.deepEqual(sourceMap.original,{row:'war.r05',cells:'K5:Q5',sheet:'剧情节点'});
  assert.deepEqual(Object.values(sourceMap.actions).map(a=>a.id),sourcePack.actions.map(a=>a.id));
  assert.deepEqual(Object.values(sourceMap.edges).map(e=>e.id),sourcePack.edges.map(e=>e.id));
  assert.equal(pack.actions,undefined);
  assert.equal(pack.world.handoff,undefined);
  assert.equal(registration.localPreview,true);
  assert.deepEqual(snapshot(world,world.createV03Run(7)).region.nodes.map(n=>n.id),[pack.start]);
});

test('each directed route remains usable at its original cost after the entrance is opened',()=>{
  const tour=[...initial.slice(0,3),'barracks-station','station-barracks','barracks-archive','archive-barracks',
    'barracks-post','post-barracks','barracks-post','post-warehouse','warehouse-post','post-warehouse',
    'warehouse-archive','archive-warehouse'];
  assert.deepEqual(new Set(tour.filter(id=>sourcePack.edges.some(edge=>edge.id===id))),
    new Set(sourcePack.edges.map(edge=>edge.id)));
  let current=world.createV03Run(7), old=legacy.createV03Run(7);
  for(const id of tour) {
    current=run(world,current,bindings.get(id)).state;
    old=run(legacy,old,id).state;
    assert.deepEqual([current.position,current.elapsed],[old.position.toLowerCase(),old.elapsed]);
  }
});

for(const [label,ids,total,elapsed] of [
  ['ordinary',[...opened,ordinary,exit],74,12],
  ['optimal',[...afterPapers,optimal,exit],86,16],
  ['all papers but ordinary',[...afterPapers,ordinary,exit],66,16],
  ['reverse witnesses and check the papers before opening',[...reverse,...papers,opening,optimal,exit],86,16],
]) test('fixed JSON and legacy trajectories agree: '+label,()=>{
  let current=world.createV03Run(7), old=legacy.createV03Run(7);
  for(const id of ids) {
    const adapted=run(world,current,bindings.get(id)), original=run(legacy,old,id);
    current=adapted.state;
    old=original.state;
    assert.deepEqual([current.position,current.revision,current.elapsed,current.phase,current.evidence,!!current.verified],
      [old.position.toLowerCase(),old.revision,old.elapsed,old.phase,old.evidence,old.confirmed],id);
    assert.deepEqual(beads(adapted.scene),beads(original.scene),id);
    assert.equal(adapted.scene?.backdrop.description,original.scene?.backdrop.description,id);
    assert.equal(current.report?.score,old.report?.breakdown.total);
    const receipt=adapted.view.consentReceipt;
    if(receipt) {
      const prior=old.confrontation.receipt;
      assert.deepEqual([receipt.offerId,receipt.recipientId,receipt.consent,receipt.revision,receipt.elapsed,receipt.summary,receipt.steps],
        [prior.offerId,prior.recipientId,prior.consent,prior.revision,prior.elapsed,prior.summary,prior.steps]);
      if(id!==exit) {
        assert.equal(adapted.view.report,null);
        assert.deepEqual(adapted.view.actions.map(a=>[a.id,a.cost,a.requiresConfirmation]),[[bindings.get(exit),0,true]]);
      }
    } else assert.equal(old.confrontation.receipt,null);
  }
  assert.deepEqual([current.elapsed,current.report.score,current.report.endingId],[elapsed,total,ids.at(-2)]);
  assert.equal(current.report.endingLabel,old.report.endingLabel);
  assert.deepEqual(current.report.outcome,old.report.outcome);
  assert.deepEqual(current.report.handoverSteps,old.report.handoverSteps);
  assert.deepEqual(current.report.returnAuthorization,{target:guest,kind:'voluntary',consent:true});
  const raw=JSON.stringify(current), restored=world.loadV03Save(raw);
  for(const revision of [ids.length-1,ids.length]) {
    assert.deepEqual(beads(world.review(restored,revision)),beads(legacy.review(old,revision)));
  }
  assert(world.reviewField(restored).evidence.has(current.consentReceipt.evidenceId));
  assert.equal(JSON.stringify(restored),raw);
  assert.equal(world.loadV03Save(JSON.stringify(old)),null);
  assert.equal(legacy.loadV03Save(raw),null);
});

function reject(state,id,args=null,engine=world) {
  const view=snapshot(engine,state);
  const actionId=bindings.get(id)??id;
  const action=view.actions.find(a=>a.id===actionId)??{id:actionId,type:'interact',args:{targetId:guest}};
  const command=buildV03Command(view,action,args);
  const result=engine.v03Dispatch(state,command,{recordField:true});
  assert.equal(result.ok,false,id);
  assert.equal(result.state,state);
  assert.equal(result.scene,undefined);
  assert.equal(result.fieldRecord,undefined);
}

test('site, independent facts, actual dispatch and opening gate authorization',()=>{
  reject(world.createV03Run(7),'station-barracks',{edgeId:'station-barracks'});
  const one=path(initial.slice(0,8)), preIdentity=path(initial.slice(0,9));
  reject(one,'confirm-identity');
  reject(one,opening);
  reject(preIdentity,'confirm-identity',{targetId:'quartermaster'});
  reject(preIdentity,'confirm-identity',{evidenceIds:['wrist-match','wrist-match']});
  reject(preIdentity,'confirm-identity',{evidenceIds:['royal-pledge','notch-match']});
  const known=path(initial);
  assert.deepEqual(snapshot(world,known).identity.verifiedSources,['M','R']);
  assert.equal(choice(known,ordinary),undefined);
  const out=path([...opened,papers[0]]);
  assert.equal(choice(out,'verify-order-dispatch'),undefined);
  reject(out,'verify-order-dispatch',{targetId:'quartermaster',materialId:'sealed-order'});
  reject(out,ordinary);
  const sealed=path([...opened,...papers.slice(0,2)]);
  assert(sealed.evidence.includes('sealed-order'));
  assert(!sealed.evidence.includes('issued-order'));
  assert.deepEqual(world.loadV03Save(JSON.stringify(sealed)),sealed);
  const back=run(world,world.loadV03Save(JSON.stringify(sealed)),bindings.get(papers[3])).state;
  assert(choice(back,ordinary).enabled);
  assert.equal(choice(back,optimal),undefined);
  reject(back,optimal,{offerId:optimal});
  assert.equal(choice(back,opening),undefined);
  const checked=path([...initial,...papers]);
  assert(checked.evidence.includes('issued-order'));
  assert.equal(choice(checked,optimal),undefined);
  assert(choice(checked,opening).enabled);
  assert(choice(path(afterPapers),optimal).enabled);
  reject(path(opened),exit);
  const pending=path([...opened,ordinary]);
  reject(pending,exit,{targetId:'quartermaster'});
  reject({...pending,position:'z06'},exit);
  reject(path([...opened,ordinary,exit]),exit);
});

test('control, invented consent and a last-tick pitch cannot obtain or replace the accepted offer',()=>{
  const unaffirmed=path(afterPapers), pending=path([...afterPapers,ordinary]);
  for(const stance of ['controlled','consented']) {
    const forged={...unaffirmed,people:{[guest]:stance},evidence:[...unaffirmed.evidence,'order-consent'],
      consentReceipt:{...pending.consentReceipt,offerId:optimal,evidenceId:'order-consent'}};
    assert.equal(world.loadV03Save(JSON.stringify(forged)),null);
    reject(forged,exit);
  }
  const switched={...pending,evidence:[...pending.evidence,'order-consent'],
    consentReceipt:{...pending.consentReceipt,offerId:optimal,evidenceId:'order-consent'}};
  assert.equal(world.loadV03Save(JSON.stringify(switched)),null);
  reject(switched,exit);
  const deadline=catalogSession({...pack,timeLimit:12}).engine;
  const prior=path(opened,deadline);
  const expired=run(deadline,prior,bindings.get(ordinary));
  assert.deepEqual([expired.state.elapsed,expired.state.revision,expired.state.phase],[12,12,'failed']);
  assert.deepEqual(expired.state.evidence,prior.evidence);
  assert.equal(expired.state.consentReceipt,null);
  assert.equal(expired.state.report,null);
  assert.equal(expired.scene,undefined);
  assert.equal(deadline.review(expired.state,12),null);
  reject(expired.state,exit,null,deadline);
  const spare=catalogSession({...pack,timeLimit:13}).engine;
  const lastUnit=path([...opened,ordinary,exit],spare);
  assert.deepEqual([lastUnit.elapsed,lastUnit.phase,lastUnit.report.score],[12,'complete',74]);
});

test('renamed world with no story uses the same authority and scores; direct grants cannot forge records',()=>{
  const ids=[...pack.nodes,...pack.world.entities,...pack.world.links,...pack.world.facts,...pack.world.negotiation.offers]
    .map(({id})=>id);
  ids.push('roads',pack.id,pack.version,'M','R');
  const aliases=new Map(ids.map((id,index)=>[id,'alt-'+index]));
  const rename=value=>aliases.get(value)??value;
  function remap(value) {
    if(typeof value==='string') return rename(value);
    if(Array.isArray(value)) return value.map(remap);
    if(value&&typeof value==='object') return Object.fromEntries(Object.entries(value).map(([key,child])=>[key,remap(child)]));
    return value;
  }
  const {story,...worldData}=pack;
  const renamed=catalogSession(remap(worldData)).engine;
  for(const route of [[...opened,ordinary,exit],[...afterPapers,ordinary,exit],[...afterPapers,optimal,exit]]) {
    const renamedRoute=route.map(id=>bindings.get(id).split(':').map(rename).join(':'));
    const result=renamedRoute.reduce((s,id)=>run(renamed,s,id).state,renamed.createV03Run(7));
    const actual=path(route);
    assert.deepEqual([result.report.score,result.elapsed,result.consentReceipt.offerId,result.verified],
      [actual.report.score,actual.elapsed,rename(actual.consentReceipt.offerId),rename(guest)]);
  }
  for(const prohibited of ['issued-order','order-consent','notch-match']) {
    const bad=structuredClone(pack);
    bad.world.entities.find(e=>e.id==='quartermaster').records.push(prohibited);
    assert.throws(()=>catalogSession(bad),TypeError);
  }
  const singleSource=structuredClone(pack);
  for(const id of ['registrar','notch-match']) singleSource.world.facts.find(f=>f.id===id).source='M';
  assert.throws(()=>catalogSession(singleSource),TypeError);
});
