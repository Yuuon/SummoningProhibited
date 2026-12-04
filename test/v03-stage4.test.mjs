import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../dist/v03-engine.mjs';
import calibration from './fixtures/calibration.json' with {type:'json'};
import config from '../dist/v03-stage4.json' with {type:'json'};
import base from '../dist/v03-expedition.json' with {type:'json'};
import stageTwo from '../dist/v03-stage2.json' with {type:'json'};
import {stageTwoPack} from '../dist/v03-overlay.mjs';
import {trialPack} from './v03-stage3-routes.mjs';
import {commandFor} from './v03-routes.mjs';
import {play} from './v03-stage2-routes.mjs';

const expedition=['take-cup','discard-cup-1-at-Z01','read-receipt','shoot-receipt','shoot-rumor','take-original',
  'station-freight','take-wedge','use-wedge','compare-waybill','shoot-waybill','take-cabinet',
  'shed-post','ask-medic','ask-registrar','post-warehouse','shoot-wrist','match-wrist','match-notch','identify','wary-neutral'];
const ledgers=['visit-intake','ask-intake','back-intake','visit-outlet','ask-outlet','back-outlet','link-rows'];
const equipment=['visit-pump','inspect-gauge','back-pump','discuss-handoff','confirm-handoff','operator-handoff'];
const itemIds=items=>items.map(i=>i.itemId);

function commit(engine,state,mode) {
  const view=engine.v03View(state);
  const action=view.transitionPreview.find(a=>a.mode===mode);
  assert.ok(action);
  const command=commandFor(view,action.actionId);
  const original=structuredClone(state);
  const bad=engine.v03Dispatch(state,{...command,args:{...command.args,supplyPoints:990}});
  assert.equal(bad.state,state);
  const result=engine.v03Dispatch(state,command);
  assert.equal(result.ok,true,result.reason?.text);
  assert.deepEqual(original,state);
  assert.equal(result.state.revision,state.revision+1);
  assert.deepEqual(result.view.lastTransition,action);
  assert.deepEqual(engine.loadV03Save(JSON.stringify(result.state)),result.state);
  const stale=engine.v03Dispatch(result.state,command);
  assert.equal(stale.state,result.state);
  assert.equal(stale.reason.code,'staleRevision');
  return result;
}

test('T06/T07 | branch a real filed save; same optimal handoff, separate fieldwork, inventory and books',()=>{
  const source=play(api.createV03Run(73),expedition);
  const saved=JSON.stringify(source);
  const at=api.v03View(source);
  assert.deepEqual(at.transitionPreview.map(p=>p.mode),['direct','resupply']);
  const [carry,exchange]=at.transitionPreview;
  assert.deepEqual(carry.exchange,[]);
  assert.deepEqual(carry.refills,[]);
  assert.deepEqual(itemIds(carry.keep),['I06','I01','I03']);
  assert.deepEqual(itemIds(exchange.exchange),['I01','I03']); // dropped cup and spent wedge have no value
  assert.deepEqual(exchange.refills.map(r=>[r.from,r.to]),[[1,5]]);
  assert.deepEqual(at.reports[0].breakdown,at.report.breakdown);
  assert.equal(at.reports[0].evidence.filter(e=>e.role==='photo').length,4);
  assert.equal(at.supplyPoints,0);
  assert.equal(JSON.stringify(source),saved); // cancellation is just discarding this View
  const durations=[];
  for(const mode of ['direct','resupply']) {
    const next=commit(api,api.loadV03Save(saved),mode);
    const v=next.view;
    assert.equal(v.position,'G01');
    assert.equal(v.caseIndex,1);
    assert.equal(v.totalCaseCount,2);
    assert.equal(v.elapsed,0);
    assert.equal(v.report,null);
    assert.deepEqual(v.reports,at.reports);
    assert.deepEqual(v.evidence,[]);
    assert.deepEqual(v.identity.verifiedSources,[]);
    assert.ok(!v.actions.some(a=>a.id==='shoot-receipt'));
    const direct=mode==='direct';
    if(direct) assert.deepEqual(v.box,at.box);
    else assert.deepEqual(v.box.items,[{...at.box.items[0],usesLeft:5}]);
    assert.equal(v.supplyPoints,direct?0:exchange.supplyPoints);
    assert.equal(v.actions.some(a=>a.id==='compare-batch'),direct);
    if(!direct) {
      const partial=play(next.state,ledgers.slice(0,3));
      assert.equal(api.v03View(partial).actions.find(a=>a.id==='link-rows').enabled,false);
    }
    const linked=play(next.state,direct?['compare-batch']:ledgers);
    const lv=api.v03View(linked);
    assert.ok(lv.evidence.some(e=>e.id==='same-batch'));
    assert.ok(!lv.evidence.some(e=>['device-reading','operator-consent'].includes(e.id)));
    assert.deepEqual(lv.box,v.box);
    assert.deepEqual(lv.identity.verifiedSources,[]);
    const operator=lv.hotspots.find(h=>h.id==='pump-operator');
    assert.deepEqual(operator.actions,['discuss-handoff','confirm-handoff','operator-handoff']);
    assert.ok(!lv.hotspots.find(h=>h.id==='G01-desk').actions.includes('operator-handoff'));
    for(const id of ['confirm-handoff','operator-handoff'])
      assert.equal(lv.actions.find(a=>a.id===id).disabledReason.code,'evidenceRequired');
    const inspected=play(linked,equipment.slice(0,3));
    assert.equal(api.v03View(inspected).actions.find(a=>a.id==='operator-handoff').disabledReason.code,'evidenceRequired');
    const consented=play(inspected,equipment.slice(3,-1));
    const ready=api.v03View(consented);
    assert.equal(ready.report,null);
    const handoff=commandFor(ready,'operator-handoff');
    assert.deepEqual(handoff.args,{targetId:'pump-operator'});
    const wrongTarget=api.v03Dispatch(consented,{...handoff,args:{targetId:'G01-desk'}});
    assert.equal(wrongTarget.reason.code,'invalidArgs');
    assert.equal(wrongTarget.state,consented);
    const result=api.v03Dispatch(consented,handoff);
    assert.equal(result.ok,true,result.reason?.text);
    const done=result.state;
    durations.push(done.elapsed);
    assert.equal(done.report.endingId,'file-handoff');
    assert.equal(done.report.breakdown.baseTier,'optimal');
    const last=api.v03View(done);
    assert.deepEqual(last.transitionPreview.map(p=>p.mode),['finalReturn']);
    assert.deepEqual(last.reports[0],at.reports[0]);
    assert.equal(last.report.breakdown.total,last.report.breakdown.baseScore+last.report.breakdown.timeAdjustment);
    const finish=commit(api,done,'finalReturn');
    assert.equal(finish.view.campaignStatus,'finished');
    assert.deepEqual(finish.view.actions,[]);
    assert.deepEqual(finish.view.transitionPreview,[]);
    assert.equal(finish.view.supplyPoints,exchange.supplyPoints);
    assert.deepEqual(finish.view.reports,last.reports);
    assert.deepEqual(finish.view.box.items,[{...at.box.items[0],usesLeft:5}]);
    assert.deepEqual(itemIds(finish.view.lastTransition.exchange),direct?['I01','I03']:[]);
    assert.equal(api.loadV03Save({...finish.state,campaign:{...finish.state.campaign,supplyPoints:500}}),null);
  }
  assert.ok(durations[0]<durations[1]);
  // Same inventory snapshot as the last case of a one-case author fixture.
  const single=api.createV03Campaign([trialPack()]);
  const final=commit(single,play(single.createV03Run(73),expedition,single),'finalReturn');
  assert.deepEqual(final.view.lastTransition.exchange,exchange.exchange);
  assert.deepEqual(final.view.lastTransition.refills,exchange.refills);
});

function tinyCase(id) {
  const supplies=['pen','meter'].map((instanceId,n)=>({instanceId,itemId:instanceId,label:instanceId,origin:'bureau',
    width:1,height:1,rotatable:false,maxUses:3+n}));
  const parcel={instanceId:'parcel-'+id,itemId:'I02',label:'试走异界件',origin:'world',
    width:1,height:1,rotatable:false,maxUses:null};
  const actions=[...supplies.map(i=>({id:i.instanceId,at:'scene',type:'use',instanceId:i.instanceId,target:i.instanceId,
    grant:'checked-'+i.instanceId})),{id:'pickup',at:'scene',type:'pickup',instanceId:parcel.instanceId,grant:'found'},
    {id:'file',at:'scene',requires:['checked-pen','checked-meter','found'],ending:'optimal'}]
    .map(a=>({...a,label:a.id,cost:1}));
  return {id,configId:id,version:'trial',profile:'test',title:id,regionId:id,start:'scene',settlement:'end',
    parTime:4,timeLimit:5,scoringPolicy:config.casePacks[0].scoringPolicy,
    nodes:[{id:'scene',label:id},{id:'end',label:'结案',terminal:true}],edges:[],actions,
    hotspots:{scene:[{id:'desk',mode:'visible',u:.5,v:.5,actions:actions.map(a=>a.id)}],end:[]},
    evidence:actions.filter(a=>a.grant).map(a=>({id:a.grant,kind:'fact',source:id,label:a.grant})),
    inventory:{items:[...supplies,parcel],initial:supplies.map(i=>i.instanceId),discardable:[],endpoints:[],
      tools:supplies.map(i=>({instanceId:i.instanceId,protocol:i.itemId,removeWhenEmpty:false})),
      targets:supplies.map(i=>({id:i.instanceId,protocol:i.itemId,at:'scene',label:i.label}))}};
}

test('Two local caps of 5 | reload events 3/4/5/7/9/10 with exact history, report, charges and settlement ledger',()=>{
  const engine=api.createV03Campaign(['a','b'].map(tinyCase));
  let s=engine.createV03Run();
  let firstReport;
  const events=['pen','meter','pickup','file','transition-resupply','pen','meter','pickup','file','transition-finalReturn'];
  const expectedHistory=[];
  const transitions=[];
  for (const id of events) {
    const command=commandFor(engine.v03View(s),id);
    const result=engine.v03Dispatch(s,command);
    assert.ok(result.ok);
    s=result.state;
    if(command.type==='transition') transitions.push(command);
    expectedHistory.push(command.type==='transition'?{mode:command.args.mode}:command.type==='interact'?id:{id,args:command.args});
    const raw=JSON.stringify(s);
    const resumed=engine.loadV03Save(raw);
    assert.deepEqual(resumed,s,id);
    assert.deepEqual(resumed.history,expectedHistory);
    const view=engine.v03View(resumed);
    const rev=resumed.revision;
    if(rev===4) firstReport=structuredClone(view.reports[0]);
    if(rev>=4) assert.deepEqual(view.reports[0],firstReport);
    if(rev>=9) {
      assert.deepEqual(view.reports.map(r=>[r.caseId,r.breakdown.elapsed]),[['a',4],['b',4]]);
      assert.ok(view.reports[1].evidence.every(e=>e.source==='b'));
    }
    const balance=rev<5?0:rev<10?1:2;
    assert.equal(view.supplyPoints,balance);
    const charges=view.box.items.filter(i=>i.origin==='bureau').map(i=>i.usesLeft);
    assert.deepEqual(charges,[rev===5||rev===10?3:2,[1,5,6,10].includes(rev)?4:3]);
    for(const stale of transitions) {
      assert.equal(engine.v03Dispatch(resumed,stale).state,resumed);
      assert.equal(JSON.stringify(resumed),raw);
    }
    s=resumed;
  }
  for(const corrupt of [s=>s.history.splice(4,1),s=>s.campaign.reports[0].evidence.pop(),
    s=>s.campaign.lastTransition.refills[1].to++,s=>s.items[0].usesLeft--]) {
    const forged=structuredClone(s); corrupt(forged);
    assert.equal(engine.loadV03Save(forged),null);
  }
});

test('N-case schedule | each intermediate settlement offers both routes; deadline can interrupt final filing',()=>{
  const packs=['a','b','c'].map(tinyCase);
  packs[2].timeLimit=4;
  const engine=api.createV03Campaign(packs);
  let s=engine.createV03Run();
  for(const mode of ['direct','resupply']) {
    s=play(s,['pen','meter','pickup','file'],engine);
    assert.deepEqual(engine.v03View(s).transitionPreview.map(p=>p.mode),['direct','resupply']);
    s=commit(engine,s,mode).state;
  }
  s=play(s,['pen','meter','pickup','file'],engine);
  const v=engine.v03View(s);
  assert.equal(v.phase,'failed');
  assert.equal(v.report,null);
  assert.equal(v.transitionPreview,null);
  assert.deepEqual(v.actions,[]);
  assert.equal(v.reports.length,2);
  assert.equal(v.supplyPoints,2);
  assert.deepEqual(engine.loadV03Save(s),s);
});

test('A published stage-three settlement migrates intact before its first transfer',()=>{
  const old=api.createV03Engine(trialPack());
  const before=play(old.createV03Run(123),expedition,old);
  const s=api.loadV03Save(before);
  assert.deepEqual(s.history,before.history);
  assert.deepEqual(s.report,before.report);
  assert.deepEqual(s.items,before.items);
  const next=commit(api,s,'resupply');
  assert.equal(next.view.caseIndex,1);
  assert.deepEqual(next.view.reports[0].breakdown,before.report.breakdown);
  assert.equal(api.loadV03Save({...before,items:[]}),null);
});

test('Both profiles and both filed endings reach G01 with the published report intact',()=>{
  for (const [profile,routes] of Object.entries(calibration)) {
    for (const tier of ['other','optimal']) {
      const route=routes['gate-'+tier];
      const source=play(api.createV03Run(7,profile),route.actions);
      assert.deepEqual(source.report.breakdown,route.score);
      const {state}=commit(api,source,'resupply');
      const done=play(state,[...ledgers,...equipment,'transition-finalReturn']);
      assert.deepEqual(api.loadV03Save(done,profile),done);
      assert.deepEqual(api.v03View(done).reports[0].breakdown,route.score);
    }
  }
});

test('G01 uses the original last-unit tool lock and terminal filing boundary',()=>{
  const filed=play(api.createV03Run(),expedition);
  let s=commit(api,filed,'direct').state;
  // Nine units spent before the seven-unit short route makes filing land exactly on 16.
  const detour=['visit-intake','ask-intake','back-intake',...Array(3).fill(['visit-outlet','back-outlet']).flat()];
  const late=play(s,detour);
  const ready=play(late,['compare-batch',...equipment.slice(0,-1)]);
  const before=api.v03View(ready);
  assert.equal(before.elapsed,before.timeLimit-1);
  assert.equal(before.report,null);
  const handoff=commandFor(before,'operator-handoff');
  assert.deepEqual(handoff.args,{targetId:'pump-operator'});
  const lastUnit=api.v03Dispatch(ready,handoff);
  assert.equal(lastUnit.ok,true,lastUnit.reason?.text);
  const failed=lastUnit.state;
  const v=api.v03View(failed);
  assert.equal(v.elapsed,v.timeLimit);
  assert.equal(v.phase,'failed');
  assert.deepEqual(v.reports,api.v03View(filed).reports);
  assert.equal(v.report,null);
  assert.equal(v.transitionPreview,null);
  assert.equal(v.supplyPoints,0);
  assert.deepEqual(v.box,api.v03View(s).box);
  assert.deepEqual(api.loadV03Save(failed),failed);
  s=play(late,Array(3).fill(['visit-outlet','back-outlet']).flat());
  const attempt=api.v03View(s).actions.find(a=>a.id==='compare-batch');
  assert.equal(attempt.disabledReason.code,'insufficientTime');
  assert.equal(api.v03Dispatch(s,{type:'use',actionId:attempt.id,revision:s.revision,args:attempt.args}).state,s);
});


test('Published stage-two terminal and stage-three continuation of the same receipt save load independently',()=>{
  const two=api.createV03Engine(stageTwoPack(base,stageTwo,'wary'));
  const three=api.createV03Engine(trialPack(),two);
  const receipt=play(two.createV03Run(17),['read-receipt'],two);
  const route=['take-original','station-gate','sign-gate','register-gate','ask-medic','ask-registrar',
    'post-warehouse','match-wrist','match-notch','identify','wary-neutral'];
  const filedInTwo=play(receipt,route,two);
  const copiedTerminal=three.loadV03Save(JSON.stringify(filedInTwo));
  const migrated=three.loadV03Save(JSON.stringify(receipt));
  const filedInThree=play(migrated,route,three);
  assert.equal(Object.hasOwn(filedInTwo,'inventoryVersion'),false);
  assert.equal(copiedTerminal.legacyRevision,12);
  assert.equal(filedInThree.inventoryVersion,1);
  assert.equal(filedInThree.legacyRevision,1);
  assert.equal(filedInThree.revision,12);

  for(const raw of [filedInTwo,copiedTerminal]) {
    const restored=api.loadV03Save(JSON.stringify(raw),'wary');
    assert.deepEqual(restored,copiedTerminal);
    const view=api.v03View(restored);
    assert.equal(view.phase,'complete');
    assert.deepEqual(view.report,filedInTwo.report);
    assert.deepEqual(view.transitionPreview,[]);
    assert.deepEqual(view.actions,[]);
    const refused=api.v03Dispatch(restored,{type:'transition',actionId:'transition-direct',
      revision:view.revision,args:{mode:'direct'}});
    assert.equal(refused.ok,false);
    assert.equal(refused.state,restored);
  }
  const restored=api.loadV03Save(JSON.stringify(filedInThree),'wary');
  const view=api.v03View(restored);
  assert.equal(view.campaignStatus,'awaitingTransition');
  assert.equal(view.caseIndex,0);
  assert.deepEqual(view.transitionPreview.map(p=>p.mode),['direct','resupply']);
  const {campaign,...local}=restored;
  assert.deepEqual(local,filedInThree);
  assert.deepEqual(view.box,three.v03View(filedInThree).box);
  for(const mode of ['direct','resupply']) {
    const next=commit(api,restored,mode);
    assert.equal(next.view.position,'G01');
    assert.equal(next.view.caseIndex,1);
    assert.deepEqual(next.view.reports[0].breakdown,filedInThree.report.breakdown);
    assert.deepEqual(next.state.history.slice(0,12),filedInThree.history);
  }
  assert.equal(api.loadV03Save({...filedInThree,legacyRevision:12}),null);
  assert.equal(api.loadV03Save({...copiedTerminal,legacyRevision:1}),null);

  let failed=play(migrated,['take-original'],three);
  while(failed.phase==='explore') failed=play(failed,[failed.position==='Z01'?'station-barracks':'barracks-station'],three);
  assert.equal(failed.phase,'failed');
  const restoredFailure=api.loadV03Save(JSON.stringify(failed));
  assert.deepEqual(restoredFailure,failed);
  assert.equal(api.v03View(restoredFailure).transitionPreview,null);
  assert.deepEqual(api.v03View(restoredFailure).actions,[]);
});
