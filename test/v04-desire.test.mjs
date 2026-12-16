import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createV04DesireRun as start, v04DesireView as view, v04DesireDispatch as dispatch,
  loadV04DesireSave as load, v04DesireSaveKeyForProfile as key,
} from './v04-desire-investigation-v2.mjs';
import {
  loadV04DesireEngine, createV04DesireRunForProfile, adaptV04DesireView, resolveCaseRoute, synthesizeV04Notice,
} from '../dist/v04-route.mjs';
import {
  replay, regular, optimal, investigate, findHero, inspectHero, verifyIdentity, convene, routeRecord,
} from './v04-desire-routes.mjs';

const play = (ids,s) => replay(ids,s).state;
const bothEndings = ['settle-one','settle-two'];
function denied(s,id,overrides = {}) {
  const before = structuredClone(s);
  const a = view(s).actions.find(row => row.id === id);
  const r = dispatch(s,{type:a?.type ?? 'interact', revision:s.revision, actionId:id, args:a?.args ?? {}, ...overrides});
  assert.equal(r.ok,false,id);
  assert.strictEqual(r.state,s);
  assert.deepEqual(s,before);
  assert.deepEqual(r.view,view(s));
  assert.ok(r.reason.code && r.reason.text);
}
function unexchanged(s) {
  assert.equal(s.contractHolder,'hero');
  assert.equal(s.silverReceived,0);
  assert.equal(s.returned,false);
  assert.equal(s.report,null);
}
function confirmQuote(s,id) {
  const a = view(s).actions.find(row => row.id === id);
  assert.ok(a?.enabled);
  const reportState = play([id],s);
  unexchanged(s);
  assert.equal(reportState.revision,s.revision+1);
  assert.equal(reportState.elapsed,s.elapsed+1);
  assert.equal(reportState.phase,'complete');
  assert.equal(reportState.contractHolder,'witch');
  assert.equal(reportState.returned,true);
  assert.deepEqual(view(reportState).actions,[]);
  assert.deepEqual(load(JSON.stringify(reportState)),reportState);
  return reportState;
}

test('Neon loads the current route, isolated save slot and equal-cost empty-handed entrances',async () => {
  const {ok,engine} = await loadV04DesireEngine();
  assert.ok(ok);
  assert.equal(engine.modulePath,'./v04-desire.mjs');
  const s = createV04DesireRunForProfile(engine,7);
  assert.equal(s.investigationDataVersion,3);
  assert.deepEqual(engine.loadV03Save(JSON.stringify(s)),s);
  const route = resolveCaseRoute(new URLSearchParams('desire=self-interested'),{});
  assert.equal(route.saveKey,'summoning-prototype-v04:desire:self-interested');
  assert.equal(key(s.profile),route.saveKey);
  assert.equal(route.homeKey,route.saveKey+':home');
  assert.equal(key('wary'),null);
  assert.throws(() => start(0,'wary'));
  const ui = adaptV04DesireView(engine.v03View(s));
  assert.equal(ui.isV04,true);
  assert.deepEqual(ui.items,[]);
  assert.deepEqual(ui.regionGraph.nodes.map(n => n.id),['market','broker','witch']);
  assert.deepEqual(ui.actions.filter(a => a.type === 'travel').map(a => a.label),['先找外来者 · 前往中介所','先追问魔女 · 前往魔女住处']);
  for (const id of ['market-clinic','pickup-contract','shoot-ledger','record-witch']) denied(s,id);
  const asked = play(['ask-weigher']);
  assert.equal(view(asked).evidence[0].kind,'claim');
  assert.deepEqual(view(asked).identity.verifiedSources,[]);
  assert.equal(asked.attendance.weigher,true);
  assert.equal(asked.attendance.witch,false);
  for (const id of bothEndings) denied(asked,id);
});

test('Reading the original twice shows its terms once per action and keeps a single filed source',() => {
  const before = play(findHero);
  const read = {type:'interact', actionId:'show-contract', args:{}, revision:before.revision};
  const first = dispatch(before,read);
  assert.ok(first.ok);
  const entry = first.view.evidence.find(e => e.id === 'contract-terms');
  assert.match(entry.text,/签名/);
  assert.match(entry.text,/报酬三两/);
  assert.equal(first.message,undefined);
  const firstNotice = synthesizeV04Notice(adaptV04DesireView(view(before)),first.view,read,first);
  assert.equal(firstNotice.split(entry.text).length,2);

  const restored = load(JSON.stringify(first.state));
  const repeat = dispatch(restored,{...read,revision:restored.revision});
  assert.ok(repeat.ok);
  assert.equal(repeat.message,entry.text);
  assert.equal(synthesizeV04Notice(adaptV04DesireView(first.view),repeat.view,read,repeat),entry.text);
  assert.equal(repeat.state.elapsed,restored.elapsed+1);
  assert.deepEqual(repeat.view.evidence,first.view.evidence);
  assert.deepEqual(repeat.view.identity,first.view.identity);
  assert.equal(Object.hasOwn(repeat.view,'message'),false);
  assert.equal(Object.hasOwn(repeat.state,'message'),false);
  assert.deepEqual(load(JSON.stringify(repeat.state)),repeat.state);
});

test('Cancelled, rejected and expired reads give no evidence receipt',() => {
  const before = play(findHero);
  const read = {type:'interact',actionId:'show-contract',revision:before.revision,args:{}};
  const preview = view(before).actions.find(a => a.id === read.actionId);
  assert.doesNotMatch(JSON.stringify(preview),/报酬三两|魔女签名/);
  for (const command of [{...read,type:'cancel'},{...read,revision:before.revision-1}]) {
    const result = dispatch(before,command);
    assert.equal(result.ok,false);
    assert.strictEqual(result.state,before);
    assert.equal(result.message,undefined);
    assert.doesNotMatch(JSON.stringify(result.view),/报酬三两|魔女签名/);
  }
  const known = play(['show-contract'],before);
  const last = play(Array(view(known).timeLimit-known.elapsed-1).fill('show-contract'),known);
  const expired = dispatch(last,{...read,revision:last.revision});
  assert.equal(expired.state.phase,'failed');
  assert.equal(expired.message,undefined);
});

test('D04 either source alone blocks both prices, revisiting the missing source restores both paths',() => {
  const base = play([...findHero,'show-contract','read-wrist']);
  const archive = play(['compare-archive'],base);
  const clinic = play(['lodging-clinic','check-clinic','clinic-lodging'],base);
  for (const [only,source,missing] of [
    [archive,'missing-archive',['lodging-clinic','check-clinic','clinic-lodging']],
    [clinic,'clinic-rescue',['compare-archive']],
  ]) {
    assert.deepEqual(view(only).identity.verifiedSources,[source]);
    denied(only,'confirm-identity');
    const atScale = play(['lodging-clinic','clinic-market'],only);
    for (const id of ['invite-parties',...bothEndings]) denied(atScale,id);
    unexchanged(atScale);
    const returned = play(['market-clinic','clinic-lodging'],atScale);
    const both = play(missing,returned);
    assert.equal(view(both).identity.confirmed,false);
    const stillUnconfirmed = play(['lodging-clinic','clinic-market'],both);
    denied(stillUnconfirmed,'invite-parties');
    for (const id of bothEndings) denied(stillUnconfirmed,id);
    const confirmed = play(['confirm-identity'],both);
    assert.equal(play([...convene,'settle-one'],confirmed).returned,true);
    const complete = play(['lodging-broker','read-ledger','check-seal','broker-lodging','lodging-broker',
      'verify-receipt','broker-lodging','agree-price',...convene,'settle-two'],confirmed);
    assert.equal(complete.returned,true);
  }
});

test('D05 identity uses two distinct completed checks, excluding wrist alone, testimony and payments',() => {
  const s = play(['ask-weigher','market-broker','ask-clerk','read-ledger','check-seal','broker-lodging',
    'show-contract','read-wrist','lodging-broker','verify-receipt','broker-lodging']);
  assert.deepEqual(view(s).identity.verifiedSources,[]);
  const checked = play(['compare-archive','lodging-clinic','check-clinic','clinic-lodging'],s);
  const entries = view(checked).evidence;
  assert.equal(entries.find(e => e.id === 'clerk-lead').kind,'claim');
  assert.equal(entries.find(e => e.id === 'wrist-tag').source,entries.find(e => e.id === 'clinic-match').source);
  assert.equal(entries.find(e => e.id === 'ledger-read').source,entries.find(e => e.id === 'receipt-verified').source);
  assert.deepEqual(entries.filter(e => e.capabilities.includes('identity')).map(e => e.id),['archive-match','clinic-match']);
  assert.match(entries.find(e => e.id === 'clinic-match').text,/亲眼.*施救簿.*腕签同记初六、乙九、左臂灼伤/);
  for (const proof of [['clerk-lead','witch-claim'],['wrist-tag','clinic-match'],['archive-match','archive-match'],
    ['contract-terms','receipt-verified']]) {
    denied(checked,'confirm-identity',{args:{suspectId:'hero',evidenceIds:proof}});
  }
  denied(checked,'compare-archive');
  const revisited = play(['show-contract','lodging-clinic'],checked);
  denied(revisited,'check-clinic');
  assert.equal(view(revisited).identity.verifiedSources.length,2);
});

test('Only current willing parties, original contract and on-duty witness can transact',() => {
  const missingContract = play([...findHero,'compare-archive','read-wrist',...verifyIdentity,...convene.slice(0,-1)]);
  const ready = play([...investigate,...convene]);
  for (const s of [missingContract, {...ready,contractHolder:'investigator'},
    {...ready,attendance:{...ready.attendance,weigher:false}},
    {...ready,attendance:{...ready.attendance,hero:false}},
    {...ready,attendance:{...ready.attendance,witch:false}}]) {
    for (const id of bothEndings) denied(s,id);
  }
  denied(missingContract,'invite-parties');
  const before = structuredClone(ready);
  for (const id of bothEndings) {
    const quote = adaptV04DesireView(view(ready)).actions.find(a => a.id === id);
    assert.match(quote.detail,/先收银，再亲手交契，自愿送返/);
    denied(ready,id,{revision:ready.revision-1});
    denied(ready,id,{args:{amount:9,force:true}});
  }
  assert.deepEqual(ready,before);
  const back = play(['market-clinic','clinic-market'],ready);
  assert.equal(back.attendance.hero,false);
  for (const id of bothEndings) denied(back,id);
  const invited = play(['invite-parties'],back);
  for (const id of bothEndings) {
    const done = confirmQuote(invited,id);
    for (const retry of bothEndings) denied(done,retry);
    assert.match(done.report.outcome.result,/魔女赎回签名，仍拒认召唤责任/);
    assert.deepEqual(done.report.witness.scope,['当场展开的契文','本次银重','当场收付']);
    assert.deepEqual(done.report.handoverSteps,['勇者展开原契','公秤员读约款',
      '现银'+(id === 'settle-one' ? '一两' : '二两')+'上秤','勇者先收银再交契','自愿送返']);
  }
});

test('D01 one-tael preview and report disclose only verified history; the offer survives full investigation',() => {
  const early = play(regular.slice(0,-1));
  const earlyUI = adaptV04DesireView(view(early));
  const quote = earlyUI.actions.find(a => a.id === 'settle-one');
  assert.match(quote.detail,/另付现银一两赎回原契，余款就此了结/);
  assert.doesNotMatch(JSON.stringify(earlyUI),/短付二两|原先实收一两|辛七|另付二两|少拿一两/);
  denied(early,'settle-two');
  const quick = confirmQuote(early,'settle-one');
  assert.equal(quick.silverReceived,1);
  assert.doesNotMatch(JSON.stringify(quick.report),/原先实收|合计现银|无法兑|短付/);

  const missingSeal = play(investigate.filter(id => !['check-seal','agree-price'].includes(id)));
  denied(missingSeal,'agree-price');
  const partial = play(convene,missingSeal);
  denied(partial,'settle-two');
  const partialReport = confirmQuote(partial,'settle-one').report.outcome.result;
  assert.match(partialReport,/原账页经本人复核，原先实收一两，本次另收一两，合计现银二两/);
  assert.doesNotMatch(partialReport,/短付|无法兑/);

  const checked = play(investigate.slice(0,-1));
  const beforePrice = play(convene,checked);
  denied(beforePrice,'settle-two');
  assert.match(view(beforePrice).actions.find(a => a.id === 'settle-one').detail,/少拿一两/);
  const late = play(['market-clinic','clinic-lodging','agree-price',...convene],beforePrice);
  assert.match(confirmQuote(late,'settle-one').report.outcome.result,/旧账短付二两/);
  const full = confirmQuote(late,'settle-two');
  assert.equal(full.silverReceived,2);
  assert.match(full.report.outcome.result,/原先实收一两，本次另收二两，合计现银三两/);
});

test('Empty-handed reconciliation needs a visit together to the original ledger and a return leg',() => {
  const alone = play(['market-broker','ask-clerk','read-ledger','check-seal']);
  denied(alone,'verify-receipt');
  const accompanied = play(['broker-lodging','show-contract','lodging-broker'],alone);
  assert.equal(accompanied.escort,true);
  const checked = play(['verify-receipt'],accompanied);
  denied(checked,'broker-market');
  const home = play(['broker-lodging'],checked);
  assert.equal(home.elapsed-alone.elapsed,2+1+2+1+2);
  assert.equal(home.escort,false);
  assert.equal(home.contractHolder,'hero');
  assert.deepEqual(view(home).box.items,[]);
  const paper = play([...findHero,...inspectHero,...verifyIdentity,'lodging-broker','read-ledger','check-seal',
    'broker-lodging','lodging-broker','verify-receipt','broker-lodging','agree-price',...convene,'settle-two']);
  assert.equal(paper.elapsed,27);
  assert.equal(paper.report.breakdown.total,66);
});

test('Weighted A and B minima replay through Neon with the global parTime and both score breakdowns',() => {
  const record = routeRecord();
  assert.equal(record.parTime,15);
  assert.deepEqual(record.routes.map(r => [r.firstEntrance,r.endingId,r.elapsed,r.report.breakdown.total]),
    [['A','settle-one',15,70],['A','settle-two',23,74],['B','settle-one',18,64],['B','settle-two',25,70]]);
  assert.deepEqual(record.firstExitMinima.map(r => [r.firstEntrance,r.endingId,r.elapsed]),
    [['A','settle-one',15],['B','settle-one',16],['A','settle-two',23],['B','settle-two',24]]);
  assert.equal(record.parTime,Math.min(...record.firstExitMinima.map(r => r.elapsed)));
  assert.deepEqual(record.crossovers.map(r => r.elapsed),[16,24]);
  for (const r of [...record.routes,...record.crossovers]) {
    const b = r.report.breakdown;
    assert.equal(b.parTime,record.parTime);
    assert.equal(b.baseScore,r.endingId === 'settle-one' ? 70 : 90);
    assert.equal(b.timeAdjustment,2*(record.parTime-r.elapsed));
    assert.equal(r.steps.reduce((sum,step) => sum+step.cost,0),r.elapsed);
    let s = start();
    for (const step of r.steps) {
      const result = dispatch(s,step.command);
      assert.ok(result.ok);
      s = result.state;
      assert.deepEqual(load(JSON.stringify(s)),s);
    }
    assert.equal(s.firstEntrance,r.firstEntrance);
    assert.equal(s.history[0],r.firstEntrance === 'A' ? 'market-broker' : 'market-witch');
    if (r.firstEntrance === 'B' && record.routes.includes(r)) {
      const milestones = s.history.filter(id => ['ask-witch','read-ledger','trace-ticket'].includes(id));
      assert.deepEqual(milestones,['ask-witch','read-ledger','trace-ticket']);
    }
    assert.deepEqual(s.report,r.report);
    const settlement = adaptV04DesireView(view(s)).settlement;
    assert.deepEqual(settlement.scoreColumns.map(c=>c.id),['solution','totalScore']);
    assert.equal(settlement.scoreColumns[1].numericValue,b.total);
    assert.equal(settlement.handoverSteps.length,5);
    assert.deepEqual(settlement.notes,[]);
  }
  assert.equal(play(optimal).elapsed,23);
});

test('Saves reject fabricated history and cross-slot input; exhaustion cannot partially pay or hand over',() => {
  const s = play(regular.slice(0,-1),start(41));
  for (const candidate of [{...s,confirmed:false},{...s,history:[...s.history.slice(1),'settle-two']},
    {...s,silverReceived:1},{...s,contractHolder:'witch'},{...s,version:'v03-stage1'},'{']) {
    assert.equal(load(candidate),null);
  }
  assert.equal(load(s,'wary'),null);
  const hero = play([...findHero,...inspectHero,...verifyIdentity]);
  const extra = Array(view(hero).timeLimit-play(regular).elapsed).fill('show-contract');
  const last = play([...extra,...convene],hero);
  assert.equal(last.elapsed,view(last).timeLimit-1);
  const failed = play(['settle-one'],last);
  assert.equal(failed.phase,'failed');
  unexchanged(failed);
  assert.deepEqual(view(failed).actions,[]);
  assert.deepEqual(load(failed),failed);
  assert.equal(adaptV04DesireView(view(failed)).settlement.handoverSteps,null);
});
