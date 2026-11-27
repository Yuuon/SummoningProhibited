import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as api from '../dist/v03-engine.mjs';
import pack from '../dist/v03-expedition.json' with {type:'json'};
import * as legacy from '../dist/game.mjs';
import {commandFor, expeditionMinima, searchKey, shortestRoutes, stageOneRoutes, traceRoute} from './v03-routes.mjs';

function play(state, ids, engine = api) {
  for (const id of ids) {
    const result = engine.v03Dispatch(state,commandFor(engine.v03View(state),id));
    assert.equal(result.ok,true,id);
    state = result.state;
  }
  return state;
}
function reject(state, command, code) {
  const before = structuredClone(state);
  const result = api.v03Dispatch(state,command);
  assert.equal(result.ok,false);
  assert.equal(result.reason.code,code);
  assert.equal(result.state,state);
  assert.deepEqual(result.view,api.v03View(before));
  assert.deepEqual(state,before);
}
const fresh = () => api.createV03Run(0);
// These two frozen files describe pre-camera runs. Resume them through the public version router.
const oldStart = api.createV03Engine(pack).createV03Run;
const stageOne = {...api,createV03Run:seed => api.loadV03Save(oldStart(seed),'wary')};
const regular = stageOneRoutes.gate.filter(id => id !== 'check-window');

for (const [entrance,ids] of Object.entries(stageOneRoutes)) {
  test('T01 / T09: replay checked-in '+entrance+' commands with save/resume at every revision', () => {
    const trace = JSON.parse(readFileSync(new URL('./fixtures/trace-'+entrance+'.json',import.meta.url),'utf8'));
    assert.deepEqual(traceRoute(ids,stageOne),trace);
    let state = stageOne.createV03Run();
    for (const step of trace.steps) {
      const result = api.v03Dispatch(state,step.command);
      assert.equal(result.ok,true);
      assert.equal(result.state.elapsed-state.elapsed,step.cost);
      assert.equal(result.view.position,step.to);
      assert.deepEqual(result.view.box.items,[]);
      assert.deepEqual(result.view.identity.verifiedSources,step.verifiedSources);
      state = api.loadV03Save(JSON.stringify(result.state));
      assert.deepEqual(state,result.state);
    }
    const view = api.v03View(state);
    assert.equal(view.position,'Z07');
    assert.equal(view.phase,'complete');
    assert.deepEqual(view.identity,{confirmed:true,verifiedSources:['M','R']});
    assert.equal(view.firstEntrance,entrance);
    const expected = entrance === 'gate' ? ['gate-log','signature'] : ['freight-log','waybill'];
    for (const id of expected) assert.ok(view.evidence.find(e => e.id === id && e.sourceLabel));
    assert.equal(state.evidence.includes(entrance === 'gate'?'freight-log':'gate-log'),false);
    assert.deepEqual(view.report,trace.report);
    assert.ok(trace.remaining > 0);
    reject(state,{type:'interact',actionId:'wary-neutral',revision:state.revision},'unavailable');
  });
}

test('T02: visit the warehouse first, return with two independent sources; no duplicated wrist votes', () => {
  let state = play(fresh(),['station-warehouse','observe-wrist']);
  let v = api.v03View(state);
  assert.deepEqual(v.identity.verifiedSources,[]);
  assert.ok(!v.actions.find(a => a.id === 'identify').enabled);
  assert.ok(!v.actions.some(a => a.id === 'wary-neutral'));
  reject(state,{type:'interact',actionId:'observe-wrist',revision:v.revision},'alreadyDone');
  state = play(state,['warehouse-station',...regular.slice(0,regular.indexOf('match-notch'))]);
  v = api.v03View(state);
  assert.deepEqual(v.identity.verifiedSources,['M']);
  assert.ok(!v.actions.find(a => a.id === 'identify').enabled);
  state = play(state,['match-notch']);
  const identify = commandFor(api.v03View(state),'identify');
  reject(state,{...identify,args:undefined},'invalidProof');
  for (const bad of [
    {...identify.args,evidenceIds:['wrist-match','wrist-match']},
    {...identify.args,evidenceIds:['medic','registrar']},
    {...identify.args,suspectId:'different-person'}
  ]) reject(state,{...identify,args:bad},'invalidProof');
  state = play(state,['identify','wary-neutral']);
  assert.equal(state.phase,'complete');
  assert.ok(state.elapsed > pack.parTime && state.elapsed < pack.timeLimit);
});

test('P2: first warehouse visit exposes only local observations; rejected matches return the same public hint', () => {
  const s = play(fresh(),['station-warehouse']);
  const v = api.v03View(s);
  assert.deepEqual(v.region.nodes.map(n => n.id),['Z01','Z01B','Z05']);
  assert.deepEqual(v.evidence,[]);
  assert.deepEqual(v.identity.verifiedSources,[]);
  assert.doesNotMatch(JSON.stringify(v),/医官|登记员|主门|运粮道|旧关卡|中转棚|Z02|Z03|Z04|"M"|"R"/);
  for (const [id,observable] of [['match-wrist','左腕'],['match-notch','缺口']]) {
    const action = v.actions.find(a => a.id === id);
    assert.equal(action.enabled,false);
    assert.equal(action.disabledReason.code,'evidenceRequired');
    assert.ok(action.disabledReason.text.includes(observable));
    assert.match(action.disabledReason.text,/问|打听/);
    const result = api.v03Dispatch(s,{type:'interact',actionId:id,revision:v.revision});
    assert.equal(result.ok,false);
    assert.equal(result.state,s);
    assert.deepEqual(result.reason,action.disabledReason);
    assert.deepEqual(result.view,v);
  }
  const medicOnly = play(s,['warehouse-station','read-receipt','station-gate','sign-gate',
    'register-gate','ask-medic','post-warehouse']);
  const partial = api.v03View(medicOnly);
  assert.ok(partial.evidence.some(e => e.source === 'M' && e.label === '医官的私下引介'));
  assert.ok(!partial.evidence.some(e => e.source === 'R'));
  assert.ok(partial.actions.find(a => a.id === 'match-wrist').enabled);
  assert.equal(partial.actions.find(a => a.id === 'match-notch').enabled,false);
  assert.doesNotMatch(partial.actions.find(a => a.id === 'match-notch').disabledReason.text,/登记员/);
});

test('Missing-evidence and admission hints use public copy, including generic defaults for other cases', () => {
  const fixture = synthetic('gate');
  fixture.evidence.find(e => e.id === 'clue').label = '尚未发现的密信';
  const road = fixture.edges.find(e => e.id === 'direct');
  road.needsAdmission = true;
  road.requires = ['clue'];
  const engine = api.createV03Engine(fixture);
  const fallback = engine.v03View(engine.createV03Run()).actions.find(a => a.id === 'direct').disabledReason;
  assert.equal(fallback.code,'entryRequired');
  assert.doesNotMatch(fallback.text,/主门|运粮道|旧关卡|密信/);
  const prepared = play(engine.createV03Run(),['prepare-proof','prepare-identity','around','onward'],engine);
  const locked = engine.v03View(prepared).actions.find(a => a.id === 'ideal').disabledReason;
  assert.equal(locked.code,'evidenceRequired');
  assert.match(locked.text,/调查|询问|查访/);
  assert.doesNotMatch(locked.text,/密信/);
  road.publicHints = {entryRequired:'请先在入口报到。',evidenceRequired:'请先查访沿途的线索。'};
  const authored = api.createV03Engine(fixture);
  const atStart = authored.v03View(authored.createV03Run());
  assert.deepEqual(atStart.actions.find(a => a.id === 'direct').disabledReason,
    {code:'entryRequired',text:road.publicHints.entryRequired});
});

test('T11: reversible barracks detour, hearsay has one source and no proof; ordinary return has slack', () => {
  const detour = ['read-notice','ask-driver','station-barracks','check-barracks','barracks-station'];
  const back = play(fresh(),detour);
  const v = api.v03View(back);
  assert.equal(v.position,'Z01');
  assert.equal(new Set(v.evidence.map(e => e.source)).size,1);
  assert.ok(v.evidence.every(e => e.kind === 'claim'));
  assert.deepEqual(v.identity.verifiedSources,[]);
  const done = play(back,regular);
  assert.equal(done.elapsed,back.elapsed+pack.parTime);
  assert.equal(done.report.breakdown.baseScore,70);
  assert.equal(done.report.breakdown.timeAdjustment,-2*back.elapsed);
  assert.ok(done.elapsed < pack.timeLimit);
});

test('View publishes revealed topology, visited markers, local bindings and current departure cost', () => {
  const start = api.v03View(fresh());
  assert.equal(start.region.nodes.some(n => n.id === 'Z04'),false);
  assert.ok(start.region.nodes.some(n => n.id === 'Z05' && !n.visited));
  assert.ok(!Object.hasOwn(start,'truth'));
  assert.ok(!Object.hasOwn(start,'identityRule'));
  const atGate = play(fresh(),['read-receipt','station-gate']);
  assert.ok(!api.v03View(atGate).actions.find(a => a.id === 'check-window').enabled);
  assert.ok(!api.v03View(atGate).region.nodes.some(n => n.id === 'Z03'));
  const atFreight = play(fresh(),['read-receipt','station-freight']);
  assert.ok(api.v03View(atFreight).region.nodes.some(n => n.id === 'Z03' && !n.visited));
  for (const state of [fresh(),atFreight,play(fresh(),regular)]) {
    const v = api.v03View(state);
    const visible = new Set(v.region.nodes.map(n => n.id));
    assert.ok(v.region.nodes.some(n => n.id === v.position && n.visited));
    for (const edge of v.region.edges) assert.ok(visible.has(edge.from) && visible.has(edge.to));
    for (const a of v.actions) {
      assert.ok(v.hotspots.some(p => p.actions.includes(a.id) && p.u >= 0 && p.u <= 1 && p.v >= 0 && p.v <= 1));
      if (a.type === 'travel') assert.ok(v.region.edges.some(e => e.id === a.target && e.from === v.position && e.cost === a.cost));
    }
  }
  const v = api.v03View(atFreight);
  const wait = v.actions.find(a => a.id === 'wait-freight');
  assert.equal(wait.cost,3);
  const boarded = play(atFreight,[wait.id]);
  assert.equal(boarded.elapsed-atFreight.elapsed,wait.cost);
});

test('Commands reject stale revisions, changed targets, cancellation, unearned and remote actions atomically', () => {
  const s = fresh();
  const receipt = commandFor(api.v03View(s),'read-receipt');
  const read = play(s,['read-receipt']);
  reject(read,receipt,'staleRevision');
  reject(read,{type:'travel',actionId:'station-gate',revision:1},'invalidArgs');
  reject(read,{type:'cancel',actionId:'station-gate',revision:1},'unavailable');
  reject(read,{type:'travel',actionId:'station-gate',revision:1,args:{edgeId:'wait-freight'}},'invalidArgs');
  reject(read,{type:'interact',actionId:'ask-medic',revision:1},'unavailable');
  const known = play(s,regular.slice(0,-1));
  reject(known,{type:'interact',actionId:'wary-private',revision:known.revision},'evidenceRequired');
  const privateRun = play(known,['warehouse-station','ask-courier','station-warehouse','compare-chains','wary-private']);
  assert.equal(privateRun.report.breakdown.baseTier,'optimal');
});

test('Save validation rejects forged history, proof, clock, score and wrong versions; exact exhaustion is terminal', () => {
  const done = play(fresh(),regular);
  for (const patch of [{configId:'other'},{seed:-1},{revision:0},{confirmed:false},{position:'Z05'},
    {history:[...done.history,'wary-neutral']},{elapsed:0},{report:{...done.report,breakdown:{total:999}}}]) {
    assert.equal(api.loadV03Save({...done,...patch}),null);
  }
  assert.equal(api.loadV03Save('{'),null);
  assert.equal(api.loadV03Save({...fresh(),evidence:['wrist-match']}),null);
  let s = fresh();
  while (s.phase === 'explore') s = play(s,[s.position === 'Z01'?'station-barracks':'barracks-station']);
  assert.equal(s.phase,'failed');
  assert.equal(s.elapsed,pack.timeLimit);
  assert.equal(s.report,null);
  assert.deepEqual(api.loadV03Save(s),s);
  assert.deepEqual(api.v03View(s).actions,[]);
  // This path reaches exactly the limit on the closing action itself.
  s = play(fresh(),['read-notice',...Array(11).fill(['station-barracks','barracks-station']).flat(),...regular]);
  assert.equal(s.phase,'failed');
  assert.equal(s.report,null);
});

test('Time-weighted production minima share one par; replay each constrained solution', t => {
  const costs = {};
  for (const [goal,s] of expeditionMinima(stageOne)) {
    costs[goal] = s.elapsed;
    const replayed = play(stageOne.createV03Run(),s.history);
    assert.deepEqual(replayed,s);
    const b = s.report.breakdown;
    assert.equal(b.parTime,pack.parTime);
    assert.equal(b.total,b.baseScore+b.timeAdjustment);
    assert.equal(b.cleverBonus,null);
  }
  assert.deepEqual(costs,{shared:13,'gate-other':13,'gate-optimal':14,'freight-other':16,'freight-optimal':18});
  assert.equal(pack.parTime,costs.shared);
  const b = play(fresh(),regular).report.breakdown;
  assert.equal(b.timeAdjustment,0);
  t.diagnostic(JSON.stringify(costs));
});

function synthetic(start) {
  const ids = ['gate','freight','warehouse','filed'];
  const edges = [
    {id:'direct',from:'gate',to:'warehouse',cost:5},
    {id:'around',from:'gate',to:'freight',cost:1},
    {id:'onward',from:'freight',to:'warehouse',cost:1}
  ];
  const actions = [
    {at:start,id:'prepare-proof',grant:'p',cost:1},
    {at:start,id:'prepare-identity',identify:true,cost:1},
    {at:'warehouse',id:'look',cost:2,grant:'clue'},
    {at:'warehouse',id:'regular',cost:1,afterIdentity:true,ending:'other'},
    {at:'warehouse',id:'ideal',cost:1,afterIdentity:true,requires:['clue'],ending:'optimal'}
  ];
  const hotspots = Object.fromEntries(ids.map(id => [id,[{id:'point',u:.5,v:.5,mode:'visible',
    actions:[...edges.filter(e => e.from === id),...actions.filter(a => a.at === id)].map(a => a.id)}]]));
  return {...pack,id:'weighted-fixture',start,settlement:'filed',nodes:ids.map(id => ({id})),actions,edges,hotspots,
    evidence:['p','clue'].map(id => ({id,kind:'fact',source:id})),identityRule:{proof:['p'],sources:['p'],suspectId:'guest'}};
}

test('UCS fixture: fewer moves cost more; staying at the same node for a clue unlocks a different ending', t => {
  for (const [entrance,expected] of [['gate',[3,5]],['freight',[2,4]]]) {
    const data = synthetic(entrance);
    const engine = api.createV03Engine(data);
    // Measure from each entrance after the identical proof/identity prelude.
    const start = play(engine.createV03Run(),['prepare-proof','prepare-identity'],engine);
    const goals = Object.fromEntries(['regular','ideal'].map(id => [id,s => s.report?.endingId === id]));
    const found = shortestRoutes(engine,data,goals,start);
    assert.deepEqual([...found.values()].map(s => s.elapsed-start.elapsed),expected);
    for (const s of found.values()) assert.deepEqual(play(engine.createV03Run(),s.history,engine),s);
    if (entrance === 'gate') {
      const slow = play(start,['direct','regular'],engine);
      const fast = found.get('regular');
      assert.ok(slow.history.length < fast.history.length);
      assert.ok(slow.elapsed > fast.elapsed);
    }
    const plain = play(start,entrance === 'gate'?['around','onward']:['onward'],engine);
    const clue = play(plain,['look'],engine);
    assert.equal(clue.position,plain.position);
    assert.notEqual(searchKey(clue,[]),searchKey(plain,[]));
    assert.ok(!engine.v03View(plain).actions.find(a => a.id === 'ideal').enabled);
    assert.ok(engine.v03View(clue).actions.find(a => a.id === 'ideal').enabled);
    t.diagnostic(entrance+' ordinary/optimal: '+expected.join('/'));
  }
});

test('Dominance distinguishes admission flags and departure offsets at the same position', () => {
  const a = play(fresh(),['read-receipt','station-freight']);
  const later = play(a,['freight-station','station-freight']);
  assert.equal(a.position,later.position);
  assert.deepEqual(a.evidence,later.evidence);
  assert.notEqual(searchKey(a,[3]),searchKey(later,[3]));
  assert.notEqual(api.v03View(a).actions.find(v=>v.id==='wait-freight').cost,
    api.v03View(later).actions.find(v=>v.id==='wait-freight').cost);
  assert.notEqual(searchKey(a,[3]),searchKey({...a,firstEntrance:'gate'},[3]));
});

test('Case scoring parameters are data; changing trial bases/slope changes only the report', () => {
  const data = structuredClone(pack);
  data.scoringPolicy.base.other = 61;
  data.scoringPolicy.pointsPerUnit = 3;
  const engine = api.createV03Engine(data);
  const tuned = play(engine.createV03Run(),stageOneRoutes.gate,engine);
  const b = tuned.report.breakdown;
  assert.equal(b.baseScore,61);
  assert.equal(b.timeAdjustment,-3);
  assert.equal(b.total,58);
  assert.deepEqual(tuned.evidence,play(fresh(),stageOneRoutes.gate).evidence);
});

test('Save namespaces: three existing slots plus their home markers survive v03, with original loaders and scoring', () => {
  const slots = new Map();
  const profiles = [undefined,'justice','wary'];
  for (const [i,p] of profiles.entries()) {
    const key = legacy.saveKeyForProfile(p);
    const opener = legacy.createRun(i,10+i,p);
    const state = legacy.dispatch(opener,{type:'act',id:p ? 'reform-copy' : 'go-office'});
    assert.ok(state.time < opener.time);
    slots.set(key,JSON.stringify(state));
    slots.set(key+':home','saved');
    assert.equal(api.loadV03Save(state),null);
  }
  const previous = new Map(slots);
  assert.equal(previous.size,6);
  assert.equal(api.V03_SAVE_KEY,'summoning-prototype-v03:expedition:wary');
  const done = play(fresh(),regular);
  slots.set(api.V03_SAVE_KEY,JSON.stringify(done));
  slots.set(api.V03_SAVE_KEY+':home','saved');
  assert.equal(slots.size,8);
  assert.deepEqual(api.loadV03Save(slots.get(api.V03_SAVE_KEY)),done);
  assert.equal(legacy.loadSave(done),null);
  for (const [key,value] of previous) assert.equal(slots.get(key),value);
  for (const [i,p] of profiles.entries()) {
    const key = legacy.saveKeyForProfile(p);
    const old = legacy.loadSave(slots.get(key));
    assert.equal(old.wallet,10+i);
    assert.equal(old.reform,p);
    const action = legacy.view(old).actions.find(a => !a.disabled && a.cost > 0);
    assert.ok(legacy.dispatch(old,{type:'act',id:action.id}).time < old.time);
  }
});
