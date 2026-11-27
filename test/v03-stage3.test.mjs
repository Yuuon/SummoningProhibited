import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as api from '../dist/v03-engine.mjs';
import base from '../dist/v03-expedition.json' with {type:'json'};
import two from '../dist/v03-stage2.json' with {type:'json'};
import {stageTwoPack} from '../dist/v03-overlay.mjs';
import {packings,pickupPreview,validPlacements} from '../dist/v03-packing.mjs';
import {stageThreeTraces,trialPack,noCameraEngine} from './v03-stage3-routes.mjs';
import {play} from './v03-stage2-routes.mjs';
import {commandFor} from './v03-routes.mjs';

const shape = (instanceId,width,height,rotatable=false) => ({instanceId,width,height,rotatable});
const first = items => packings(items).next().value;
const action = (state,id,engine=api) => engine.v03View(state).actions.find(a => a.id === id);
function dispatch(engine,s,id,args) {
  const cmd = commandFor(engine.v03View(s),id);
  return engine.v03Dispatch(s,{...cmd,args:{...cmd.args,...args}});
}
function rejected(engine,s,id,args) {
  const before = structuredClone(s);
  const result = dispatch(engine,s,id,args);
  assert.equal(result.ok,false);
  assert.equal(result.state,s);
  assert.deepEqual(s,before);
  assert.deepEqual(result.view,engine.v03View(before));
}

test('All rectangular pairs and orientations agree with an independent cell-set oracle', () => {
  function anchors(w,h,rotate) {
    const choices = [];
    for (const [width,height] of rotate ? [[w,h],[h,w]] : [[w,h]]) {
      for (let y=0; y<=3-height; y++) for (let x=0; x<=3-width; x++) {
        const cells = [];
        for (let r=0; r<height; r++) for (let c=0; c<width; c++) cells.push((y+r)*3+x+c);
        choices.push(cells);
      }
    }
    return choices;
  }
  for (let w=1;w<=3;w++) for (let h=1;h<=3;h++)
    for (let v=1;v<=3;v++) for (let k=1;k<=3;k++) for (const rotate of [true,false]) {
      const items = [shape('a',w,h,rotate),shape('b',v,k,true)];
      const count = anchors(w,h,rotate).reduce((n,a) => n+anchors(v,k,true).filter(b =>
        b.every(cell => !a.includes(cell))).length,0);
      const layouts = [...packings(items)];
      assert.equal(layouts.length,count);
      assert.equal(new Set(layouts.map(p => JSON.stringify(p))).size,count);
      assert.ok(layouts.every(p => validPlacements(items,p)));
      assert.deepEqual(first(items),first([...items].reverse()));
    }
});

test('Shape conflicts, global repack, rotation-only fit and all minimal discard sets', () => {
  const cross = [shape('crossbar',3,1),shape('upright',1,3)];
  assert.equal(first(cross),undefined); // six cells by area, but they must intersect
  const forced = [shape('a',3,1),shape('b',3,1),shape('c',1,2,true)];
  assert.equal(first(forced).find(p => p.instanceId === 'c').rotation,90);
  forced[2].rotatable = false;
  assert.equal(first(forced),undefined);
  // The largest rectangle can start unrotated but strand the upright. Revisit that earlier choice.
  const backtrack = [shape('big',3,2,true),shape('upright',1,2),shape('small',1,1)];
  assert.equal(first(backtrack).find(p => p.instanceId === 'big').rotation,90);
  const corners = [[0,0],[2,0],[0,2],[2,2]].map(([x,y],i) => ({...shape(String(i),1,1),x,y,rotation:0}));
  const cabinet = shape('new',2,2);
  const preview = pickupPreview(corners,cabinet,[]);
  assert.equal(preview.fits,true);
  assert.deepEqual(preview.discardOptions,[]);
  assert.ok(validPlacements([...corners,cabinet],preview.placements));
  assert.ok(corners.some(i => preview.placements.some(p => p.instanceId === i.instanceId && (p.x !== i.x || p.y !== i.y))));
  const full = Array.from({length:9},(_,i) => shape(String(i),1,1));
  const repairs = pickupPreview(full,shape('bar',2,1),['1','3','7']);
  assert.deepEqual(repairs.discardOptions.map(o => o.instanceIds),[['1','3'],['1','7'],['3','7']]);
  const empty = pickupPreview([],cabinet,[]);
  assert.deepEqual(empty,{fits:true,placements:[{instanceId:'new',x:0,y:0,rotation:0}],discardOptions:[]});
  assert.deepEqual(pickupPreview(cross.slice(0,1),cross[1],[]),{fits:false,placements:[],discardOptions:[]});
});

test('T04 full no-camera state, cancelled replacement, malformed layouts and explicit alternate placement', () => {
  const e = noCameraEngine();
  const s = play(e.createV03Run(),['take-cup','read-receipt','take-original','station-freight','wait-freight','compare-waybill'],e);
  const before = structuredClone(s);
  const a = action(s,'take-cabinet',e);
  assert.deepEqual(s.items.map(i => i.itemId),['I05','I01']);
  assert.equal(a.enabled,true);
  assert.deepEqual(a.pickupPreview.discardOptions.map(o => o.instanceIds),[['cup-1']]);
  assert.deepEqual(a.item,{...shape('cabinet-1',2,2),itemId:'I03',label:'双联运粮签柜',origin:'world',usesLeft:null,maxUses:null});
  assert.deepEqual(s,before);
  const ids = ['cup-1'];
  const p = a.pickupPreview.discardOptions[0].placements;
  for (const discardInstanceIds of [null,[],['ghost'],['cup-1','cup-1'],['receipt-1'],['cup-1','receipt-1']])
    rejected(e,s,a.id,{discardInstanceIds});
  for (const placements of [null,[],p.slice(1),[p[0],p[0]],
    [{...p[0],x:2},p[1]],[{...p[0],rotation:90},p[1]],[p[0],{...p[1],x:0,y:0}],
    [{...p[0],width:1},p[1]],[{...p[0],x:0.5},p[1]],[p[0],{...p[1],instanceId:'cup-1'}]])
    rejected(e,s,a.id,{discardInstanceIds:ids,placements});
  const placements = [{instanceId:'cabinet-1',x:1,y:1,rotation:0},{instanceId:'receipt-1',x:0,y:0,rotation:0}];
  const accepted = dispatch(e,s,a.id,{discardInstanceIds:ids,placements});
  assert.equal(accepted.ok,true);
  assert.ok(accepted.state.evidence.includes('waybill'));
  assert.deepEqual(accepted.state.items.find(i=>i.itemId==='I03'),{...a.item,x:1,y:1,rotation:0});
  assert.equal(accepted.state.revision,s.revision+1);
  assert.equal(accepted.state.elapsed,s.elapsed+a.cost);
  assert.deepEqual(e.loadV03Save(accepted.state),accepted.state);
  assert.equal(e.loadV03Save({...accepted.state,items:s.items}),null);
  assert.equal(e.v03Dispatch(accepted.state,commandFor(e.v03View(s),a.id)).reason.code,'staleRevision');
});

test('T05 two real contacts in either visiting order; M+S completes without R, and an expired pair costs nothing', () => {
  const s = play(api.createV03Run(),['shoot-receipt','station-warehouse','touch-object','warehouse-station',
    'read-receipt','station-gate','sign-gate','register-gate','take-strip','ask-medic']);
  const id = 'match-residue-at-stone';
  const one = action(s,id);
  assert.equal(one.enabled,false);
  assert.deepEqual(one.pairOptions,{first:[{id:'object-residue',label:'异界物残留'}],second:[{id:'object-residue',label:'异界物残留'}]});
  const ready = play(s,['touch-stone']);
  const args = {firstTargetId:'stone-residue',secondTargetId:'object-residue'};
  for (const bad of [{},{...args,firstTargetId:'photo-receipt'},{...args,secondTargetId:args.firstTargetId},
    {...args,instanceId:'camera-1'},{...args,targetId:'extra'}]) rejected(api,ready,id,bad);
  const done = dispatch(api,ready,id,args);
  assert.equal(done.ok,true);
  assert.deepEqual(done.view.identity.verifiedSources,['S']);
  assert.ok(!done.view.box.items.some(i=>i.itemId==='I04'));
  assert.equal(api.v03Dispatch(done.state,{type:'pairMatch',actionId:id,revision:ready.revision,args}).reason.code,'staleRevision');
  assert.equal(action(done.state,id),undefined);
  assert.equal(action(done.state,'take-strip'),undefined);
  const finish = play(done.state,['post-warehouse','match-wrist','identify','wary-neutral']);
  assert.deepEqual(api.v03View(finish).identity,{confirmed:true,verifiedSources:['S','M']});
  let late = ready;
  while (late.elapsed < base.timeLimit-2) late = play(late,[late.position === 'Z04'?'post-warehouse':'warehouse-post']);
  const pair = action(late,late.position === 'Z04' ? id : 'match-residue');
  assert.equal(pair.disabledReason.code,'insufficientTime');
  const declined = api.v03Dispatch(late,{type:'pairMatch',actionId:pair.id,revision:late.revision,args:{...pair.args,...args}});
  assert.equal(declined.state,late);
  assert.equal(late.items.find(i=>i.itemId==='I04').usesLeft,1);
});

test('Old stage-two runs migrate by verified replay, with original, camera, photos and checked facts intact', () => {
  for (const profile of api.V03_PROFILES) {
    const oldEngine = api.createV03Engine(stageTwoPack(base,two,profile));
    const old = play(oldEngine.createV03Run(),['shoot-receipt','read-receipt','take-original'],oldEngine);
    const migrated = api.loadV03Save(JSON.stringify(old),profile);
    assert.deepEqual(api.v03View(migrated).box,oldEngine.v03View(old).box);
    assert.deepEqual(migrated.evidence,old.evidence);
    assert.deepEqual(api.loadV03Save(migrated),migrated);
    assert.equal(api.loadV03Save({...old,cameraUsesLeft:5}),null);
    const discard = api.v03View(migrated).actions.find(a => a.type === 'discard' && a.args.instanceId === 'receipt-1');
    const dropped = play(migrated,[discard.id]);
    assert.deepEqual(dropped.evidence,['photo-receipt','receipt']);
    assert.equal(dropped.elapsed,migrated.elapsed);
    assert.equal(action(dropped,'take-original'),undefined);
    const after = play(dropped,['take-cup','station-gate','sign-gate','register-gate','ask-medic','ask-registrar',
      'post-warehouse','match-wrist','match-notch','identify']);
    assert.deepEqual(api.loadV03Save(after),after);
    if (profile === 'wary') assert.equal(action(after,'inspect-seal').enabled,false);
  }
});

test('Changing protocol, location or endpoint declarations rejects mismatched author bindings', () => {
  for (const alter of [p => p.inventory.tools[0].protocol='other',p => p.inventory.targets[0].at='Z01',
    p => p.inventory.endpoints[0].contact='photo-receipt',p => p.inventory.endpoints[0].protocol='other',
    p => p.actions.find(a=>a.type==='pairMatch').endpoints.fill('object-residue')]) {
    const p = trialPack();
    alter(p);
    assert.throws(()=>api.createV03Engine(p),/inventory/);
  }
  const p = trialPack();
  const use = p.actions.find(a => a.id==='use-wedge');
  use.target = p.inventory.targets[0].id = 'other-matching-target';
  p.inventory.targets[0].protocol = p.inventory.tools[0].protocol = 'other-mark';
  const e = api.createV03Engine(p);
  const s = play(e.createV03Run(),['read-receipt','station-freight','take-wedge'],e);
  assert.equal(action(s,use.id,e).args.targetId,'other-matching-target');
  rejected(e,s,use.id,{targetId:'marked-cart'});
  assert.equal(play(s,[use.id],e).position,use.to);
});

test('T05 explains the missing bodily feature with R+S and enables confirmation after M', () => {
  const artifact = new URL('./fixtures/trace-stage3.json',import.meta.url);
  const {T05} = JSON.parse(readFileSync(artifact,'utf8'));
  let state = api.createV03Run(T05.seed);
  const expectedReason = {code:'identityProofRequired',
    text:'请分别核对当事人的身体特征和与其相关的物件特征，再确认身份。'};
  const checked = [];
  for (const step of T05.steps) {
    if (!step.command) continue;
    const identify = step.command.actionId === 'identify';
    const view = api.v03View(state);
    const result = api.v03Dispatch(state,step.command);
    assert.equal(result.ok,step.ok);
    if (identify && step.reason === 'identityProofRequired') {
      const action = view.actions.find(a => a.id === 'identify');
      assert.deepEqual(view.identity.verifiedSources,['R','S']);
      assert.equal(action.enabled,false);
      assert.deepEqual(action.disabledReason,expectedReason);
      assert.deepEqual(result.reason,action.disabledReason);
      assert.equal(result.state,state);
      checked.push('blocked');
    }
    if (identify && step.ok) {
      assert.ok(view.identity.verifiedSources.includes('M'));
      assert.equal(view.actions.find(a => a.id === 'identify').enabled,true);
      assert.equal(result.view.identity.confirmed,true);
      checked.push('confirmed');
    }
    state = result.state;
  }
  assert.deepEqual(checked,['blocked','confirmed']);
  assert.equal(state.phase,'complete');
});

test('Published T04, T05 and T09 traces recompute from public commands', () => {
  const trace = stageThreeTraces();
  const artifact = new URL('./fixtures/trace-stage3.json',import.meta.url);
  assert.deepEqual(JSON.parse(JSON.stringify(trace)),JSON.parse(readFileSync(artifact,'utf8')));
  const freight = trace.T09Freight;
  assert.equal(freight.firstEntrance,'freight');
  assert.equal(freight.phase,'complete');
  const fast = freight.steps.find(s => s.command.actionId==='use-wedge' && s.ok);
  assert.ok(fast.added.includes('freight-exception'));
  assert.ok(!fast.items.some(([id])=>id==='wedge-1'));
  assert.ok(freight.steps.find(s=>s.command.actionId==='wait-freight').added.includes('freight-log'));
  assert.equal(trace.T09Gate.firstEntrance,'gate');
  assert.ok(trace.T09Gate.steps.some(s=>s.added.includes('signature')));
  assert.ok(trace.T05.steps.some(s=>s.reason==='identityProofRequired' && s.sources.join()==='R,S'));
});

test('Expired replacement leaves the full box intact; declining the wedge still completes with an empty box', () => {
  const e = noCameraEngine();
  let s = play(e.createV03Run(),['take-cup','read-receipt','take-original','station-freight','wait-freight',
    'compare-waybill'],e);
  // 9 elapsed at the shed. Loops of two bring us back there with one unit remaining.
  assert.equal(s.elapsed,9);
  while (s.elapsed < base.timeLimit-1) s = play(s,['shed-post','post-shed'],e);
  const a = action(s,'take-cabinet',e);
  assert.equal(a.disabledReason.code,'insufficientTime');
  const before = structuredClone(s);
  const r = e.v03Dispatch(s,{type:'pickup',actionId:a.id,revision:s.revision,
    args:{instanceId:'cabinet-1',discardInstanceIds:['cup-1']}});
  assert.equal(r.state,s);
  assert.deepEqual(s,before);
  const freight = play(e.createV03Run(),['read-receipt','station-freight','take-wedge'],e);
  const discard = e.v03View(freight).actions.find(a => a.type==='discard' && a.args.instanceId==='wedge-1');
  const done = play(freight,[discard.id,'wait-freight','compare-waybill','shed-post','ask-medic','ask-registrar',
    'post-warehouse','match-wrist','match-notch','identify','wary-neutral'],e);
  assert.equal(done.phase,'complete');
  assert.deepEqual(e.v03View(done).box.items,[]);
  assert.ok(!done.evidence.includes('freight-exception'));
});

test('Migration preserves a published last-unit pickup failure and a completed report', () => {
  const old = api.createV03Engine(stageTwoPack(base,two,'wary'));
  let late = play(old.createV03Run(),['read-receipt'],old);
  while (late.elapsed < base.timeLimit-1) late = play(late,['station-barracks','barracks-station'],old);
  const failed = play(late,['take-original'],old);
  assert.equal(failed.phase,'failed');
  const complete = play(old.createV03Run(),['read-receipt','take-original','station-gate','sign-gate','register-gate',
    'ask-medic','ask-registrar','post-warehouse','match-wrist','match-notch','identify','wary-neutral'],old);
  for (const previous of [failed,complete]) {
    const s = api.loadV03Save(previous);
    assert.deepEqual(api.loadV03Save(JSON.stringify(s)),s);
    assert.equal(s.phase,previous.phase);
    assert.deepEqual(s.report,previous.report);
    assert.deepEqual(api.v03View(s).box,old.v03View(previous).box);
    assert.deepEqual(api.v03View(s).actions,[]);
  }
});
