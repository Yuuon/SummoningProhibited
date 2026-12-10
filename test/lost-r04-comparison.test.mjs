import assert from 'node:assert/strict';
import test from 'node:test';
import lost from '../dist/v04-lost-case.mjs';
import {catalogSession} from '../dist/v04-shared-runtime-sessions.mjs';
import {createV03Engine} from '../dist/v03-engine.mjs';
import {digest,json} from '../tools/story-migration/producer.mjs';
import {compileLostComparison} from '../tools/story-migration/lost-r04-comparison.mjs';

const {pack,sourceMap,registration} = await compileLostComparison();
const legacy=createV03Engine(lost);
const current=catalogSession(JSON.parse(json(pack))).engine;
const commands=new Map(Object.entries({...sourceMap.actions,...sourceMap.edges}).map(([key,value])=>[value.id,key]));
const route=['read-route-notice','square-arch','inspect-arrival-fold','arch-square','square-station','hear-guide',
  'station-square','match-sole','match-cloth','confirm-traveler','hear-handoff','square-station','reserve-bunk',
  'receive-guide','station-square','show-handoff','return-lost-traveler'];
const otherOrder=[route[0],...route.slice(4,7),...route.slice(1,4),'match-cloth','match-sole',...route.slice(9)];
const recipient=lost.identityRule.suspectId;
const available=(engine,s,actionId)=>engine.v03View(s).actions.find(a=>a.id===actionId);
function send(engine,s,actionId,patch={}) {
  const a=available(engine,s,actionId);
  return engine.v03Dispatch(s,{revision:s.revision,actionId,type:a?.type??'interact',args:a?.args??{targetId:recipient},...patch},
    {recordField:true});
}
function apply(engine,s,id) {
  const r=send(engine,s,id);
  assert(r.ok,id+' '+JSON.stringify(r.reason));
  assert.deepEqual(engine.loadV03Save(JSON.stringify(r.state)),r.state);
  return r;
}
const toPoint=(names,engine=current)=>names.reduce((s,name)=>apply(engine,s,commands.get(name)).state,engine.createV03Run(7));
const viewReceipt=(engine,s)=>engine.v03View(s).consentReceipt;
const beats=scene=>scene?.beats.map(({speakerId,speakerLabel,text,mode})=>({speakerId,speakerLabel,text,mode}));

test('fixed comparison data is reproducible and maps all 11 source actions and four source edges',async()=>{
  assert.equal(digest(await compileLostComparison()),digest({pack,sourceMap,registration}));
  assert.deepEqual(Object.values(sourceMap.actions).map(a=>a.id),lost.actions.map(a=>a.id));
  assert.deepEqual(Object.values(sourceMap.edges).map(edge=>edge.id),lost.edges.map(edge=>edge.id));
  assert.equal(pack.actions,undefined);
  assert.equal(pack.world.facts.length,9);
  assert.equal(pack.nodes.length,4);
  assert.deepEqual(pack.world.inventory,[]);
  assert.deepEqual(pack.world.returnSites,[{at:lost.start,policy:'voluntary'}]);
  assert(registration.localPreview);
});

for(const [i,ids] of [route,otherOrder].entries()) test('seed 7 matches the source states and spoken text, investigation order '+(i+1),()=>{
  let old=legacy.createV03Run(7), state=current.createV03Run(7);
  for(const id of ids) {
    const original=apply(legacy,old,id), adapted=apply(current,state,commands.get(id));
    old=original.state;
    state=adapted.state;
    assert.deepEqual([state.revision,state.elapsed,state.position,state.phase,state.evidence,Boolean(state.verified)],
      [old.revision,old.elapsed,old.position,old.phase,old.evidence,old.confirmed],id);
    assert.deepEqual(beats(adapted.scene),beats(original.scene),id);
    assert.equal(adapted.scene?.backdrop.description,original.scene?.backdrop.description,id);
    assert.deepEqual(adapted.view.actions.filter(a=>!a.disabledReason||a.disabledReason.code!=='alreadyDone')
      .map(a=>a.id).filter(actionId=>!commandsHas(actionId)),[],id);
    assert.equal(state.report?.score,old.report?.breakdown.total,id);
    const receipt=adapted.view.consentReceipt;
    if(receipt) {
      const prior=old.confrontation.receipt;
      assert.deepEqual([receipt.recipientId,receipt.consent,receipt.elapsed,receipt.revision,receipt.summary,receipt.steps],
        [prior.recipientId,prior.consent,prior.elapsed,prior.revision,prior.summary,prior.steps]);
    } else assert.equal(old.confrontation.receipt,null);
    if(state.revision===14) {
      assert.equal(state.elapsed,15);
      assert.equal(receipt,null);
      assert(state.evidence.includes('guide-sheltered'));
    }
    if(state.revision===16) {
      assert.equal(state.elapsed,17);
      assert.equal(state.report,null);
      assert.equal(receipt.consent,true);
    }
  }
  assert.deepEqual([state.revision,state.elapsed,state.report.score],[17,17,90]);
  assert.deepEqual(state.report.outcome,old.report.outcome);
  assert.equal(state.report.endingLabel,old.report.endingLabel);
  assert.deepEqual(state.report.handoverSteps,old.report.handoverSteps);
  assert.deepEqual(state.report.returnAuthorization,{target:recipient,kind:'voluntary',consent:true});

  const raw=JSON.stringify(state), restored=current.loadV03Save(raw);
  assert.deepEqual(beats(current.review(restored,14)),beats(legacy.review(old,14)));
  assert.deepEqual(beats(current.review(restored,16)),beats(legacy.review(old,16)));
  assert.deepEqual(beats(current.review(restored,17)),beats(legacy.review(old,17)));
  assert(current.reviewField(restored).evidence.has('guide-sheltered'));
  assert.equal(JSON.stringify(restored),raw);
  assert(!send(current,restored,commands.get('return-lost-traveler')).ok);
});

function commandsHas(id) {
  return Object.hasOwn(sourceMap.actions,id)||Object.hasOwn(sourceMap.edges,id);
}

function doesNotCommit(s,id,patch) {
  const r=send(current,s,id,patch);
  assert.equal(r.ok,false,id);
  assert.strictEqual(r.state,s);
  assert.equal(r.scene,undefined);
  assert.equal(r.fieldRecord,undefined);
}

test('route, identity, handoff and return gates reject direct commands without spending time',()=>{
  const start=current.createV03Run(7);
  assert.deepEqual(current.v03View(start).region.nodes.map(n=>n.id),[lost.start]);
  doesNotCommit(start,'move:square-arch',{type:'travel',args:{edgeId:'square-arch'}});
  for(const [ids,compare,proof] of [
    [route.slice(0,4),'match-sole','sole-verified'],
    [[route[0],...route.slice(4,7)],'match-cloth','cloth-verified'],
  ]) {
    const before=toPoint(ids);
    doesNotCommit(before,commands.get('confirm-traveler'));
    const single=apply(current,before,commands.get(compare)).state;
    doesNotCommit(single,commands.get('confirm-traveler'));
    doesNotCommit(single,commands.get('confirm-traveler'),{args:{targetId:recipient,evidenceIds:[proof,proof]}});
  }
  const proven=toPoint(route.slice(0,9));
  doesNotCommit(proven,commands.get('confirm-traveler'),{args:{targetId:'lost-guide',evidenceIds:lost.identityRule.proof}});
  doesNotCommit(proven,commands.get('receive-guide'));
  const sameSource=structuredClone(pack);
  const facts=new Map(sameSource.world.facts.map(fact=>[fact.id,fact]));
  for(const id of ['guide-witness','cloth-verified']) facts.get(id).source=facts.get('arrival-imprint').source;
  assert.throws(()=>catalogSession(sameSource),TypeError);
  const requested=toPoint(route.slice(0,11));
  doesNotCommit(requested,commands.get('show-handoff'));
  doesNotCommit(requested,commands.get('return-lost-traveler'));
  doesNotCommit(requested,'persuade:'+recipient);
  doesNotCommit(requested,'confront:'+recipient);
  const reserved=toPoint(route.slice(0,13));
  assert(reserved.evidence.includes('bunk-reserved'));
  assert(!reserved.evidence.includes('guide-sheltered'));
  const premature=apply(current,reserved,commands.get('station-square')).state;
  doesNotCommit(premature,commands.get('show-handoff'));
  doesNotCommit(premature,commands.get('return-lost-traveler'));
  for(const stance of ['yielded','controlled','consented']) {
    const forged={...premature,people:{[recipient]:stance}};
    assert.equal(current.loadV03Save(JSON.stringify(forged)),null);
    doesNotCommit(forged,commands.get('return-lost-traveler'));
  }
  const authorized=toPoint(route.slice(0,16));
  doesNotCommit(authorized,commands.get('square-station'),{type:'travel',args:{edgeId:'square-station'}});
  const away={...authorized,position:'lost-station'};
  assert.equal(current.loadV03Save(JSON.stringify(away)),null);
  doesNotCommit(away,commands.get('return-lost-traveler'));
  doesNotCommit(authorized,commands.get('return-lost-traveler'),{args:{targetId:'station-keeper'}});
});

test('exhaustion during the two-unit handoff grants neither placement, consent, scene nor report',()=>{
  const deadline=catalogSession({...pack,timeLimit:15}).engine;
  const reserved=toPoint(route.slice(0,13),deadline);
  assert.equal(available(deadline,reserved,commands.get('receive-guide')).requiresConfirmation,true);
  const expired=apply(deadline,reserved,commands.get('receive-guide'));
  assert.deepEqual([expired.state.revision,expired.state.elapsed,expired.state.phase],[14,15,'failed']);
  assert.deepEqual(expired.state.evidence,reserved.evidence);
  assert.equal(expired.state.consentReceipt,null);
  assert.equal(expired.state.report,null);
  assert.equal(expired.scene,undefined);
  assert.equal(expired.fieldRecord,undefined);
  assert.equal(deadline.review(expired.state,14),null);
  const old=route.slice(0,14).reduce((s,id)=>apply(legacyDeadline,s,id).state,legacyDeadline.createV03Run(7));
  assert.deepEqual([old.revision,old.elapsed,old.phase,old.evidence],[14,15,'failed',expired.state.evidence]);
});
const legacyDeadline=createV03Engine({...lost,timeLimit:15});

test('a detour before consent preserves the source time adjustment',()=>{
  const detour=[...route.slice(0,15),'square-station','station-square',...route.slice(15)];
  const newEnd=toPoint(detour);
  const old=detour.reduce((s,id)=>apply(legacy,s,id).state,legacy.createV03Run(7));
  assert.equal(newEnd.consentReceipt.revision,18);
  assert.deepEqual([newEnd.revision,newEnd.elapsed,newEnd.report.score],[19,19,86]);
  assert.equal(newEnd.report.score,old.report.breakdown.total);
});
