import test from 'node:test';
import assert from 'node:assert/strict';
import {createV04DesireRun as start, v04DesireView as view, v04DesireDispatch as dispatch,
  loadV04DesireSave as load, v04DesireReview as review} from '../dist/v04-desire.mjs';
import {inspectReturnGate} from '../dist/v04-confrontation.mjs';
import {buildV03Command} from '../dist/v03-adapter.mjs';
import {createV03SlotCoordinator} from '../dist/v03-storage.mjs';
import {adaptV04DesireView, loadV04DesireEngine} from '../dist/v04-route.mjs';
import {buildInvestigationBoardModel} from '../dist/v04-investigation-ui.mjs';
import {play, step, sharedSamples, solveEmptyHanded, cameraComparison,
  ledgerTrail, locateHolder, identifyHolder, initialOffer, revisedOffer, firstRoute} from './v04-desire-confrontation-routes.mjs';
import {replay as legacyPlay, investigate as legacyInvestigation, convene as legacyConvene} from './v04-desire-routes.mjs';
import s1 from './fixtures/desire-s1-saves.json' with {type:'json'};
import s2 from './fixtures/desire-s2-saves.json' with {type:'json'};
import s3 from './fixtures/desire-investigation-legacy-s3.json' with {type:'json'};
import samples from './fixtures/v04-desire-confrontation.json' with {type:'json'};
import preReportFix from './fixtures/desire-confrontation-pre-report-fix.json' with {type:'json'};

const board = state => view(state).investigation.board;
const links = state => board(state).links.map(link => link.id);
const actions = state => view(state).actions.map(action => action.id);
const receiptTrail = ['market-broker','verify-receipt','check-seal','broker-market','invite-parties'];
const roundTrip = ['market-clinic','clinic-market'];
const quote = state => view(state).confrontation.offer;

function refuse(state, id, args, type = 'interact') {
  const action = view(state).actions.find(a => a.id === id);
  const res = dispatch(state,buildV03Command(view(state),action ?? {id,type},args));
  assert.equal(res.ok,false,id);
  assert.equal(res.state,state);
  assert.ok(!res.scene);
  return res.reason.code;
}

test('Neon shared snapshots are exact public command outputs, with independent persisted agreement, exchange and return', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(sharedSamples())),samples);
  const {state:done,steps} = play(firstRoute);
  for (const [i,{state,view:snapshot,scene}] of steps.entries()) {
    assert.deepEqual(load(JSON.stringify(state)),state);
    assert.deepEqual(review(done,i+1),scene ?? null);
    for (const lane of snapshot.investigation.board.lanes) {
      assert.ok(snapshot.investigation.board.leads.filter(lead => lead.lane === lane.id).length <= 1);
      if (lane.prompt) {
        assert.match(lane.prompt.question,/？$/);
        assert.ok(lane.prompt.hint);
      }
    }
  }
  const ledger = steps[3].state;
  assert.equal(links(ledger).includes('balance'),false);
  assert.equal(links(ledger).includes('disputed'),false);
  assert.match(board(ledger).lanes.find(l => l.id === 'account').prompt.hint,/把辛七报给柜员/);
  const offered = steps.find(r => r.command.actionId === 'hear-offer');
  assert.deepEqual(offered.scene.beats.map(b => b.speakerId),['witch','hero']);
  assert.equal(quote(offered.state).amount,1);
  assert.equal(refuse(offered.state,'settle-two'),'unavailable');
  assert.equal(refuse(offered.state,'return-hero',{targetId:'hero'}),'unavailable');
  const away = steps.find(r => r.command.actionId === 'verify-receipt').state;
  assert.equal(quote(away).id,quote(offered.state).id);
  assert.ok(!links(away).includes('balance'));
  assert.ok(!links(away).includes('disputed'));
  const verified = steps.find(r => r.command.actionId === 'check-seal').state;
  assert.ok(links(verified).includes('balance'));
  assert.ok(links(verified).includes('disputed'));

  const agreed = steps.at(-3);
  assert.deepEqual(agreed.scene.beats.map(b => b.speakerId),['investigator','hero','witch','hero']);
  assert.match(agreed.scene.beats[2].text,/我还是不认/);
  assert.equal(agreed.view.confrontation.dispute.id,offered.view.confrontation.dispute.id);
  assert.equal(agreed.view.confrontation.offer.amount,2);
  assert.equal(agreed.view.confrontation.exchange,null);
  assert.equal(agreed.view.report,null);
  assert.deepEqual([agreed.state.silverReceived,agreed.state.contractHolder,agreed.state.returned],[0,'hero',false]);
  assert.equal(refuse(agreed.state,'settle-one'),'unavailable');
  const awayAfterAgreement = play(roundTrip,agreed.state).state;
  assert.deepEqual(quote(load(awayAfterAgreement)),quote(agreed.state));
  const reconvened = step(awayAfterAgreement,'invite-parties').state;
  assert.ok(actions(reconvened).includes('settle-two'));
  assert.ok(!actions(reconvened).includes('agree-price'));

  const paid = steps.at(-2);
  assert.deepEqual([paid.state.silverReceived,paid.state.contractHolder,paid.state.returned],[2,'witch',false]);
  assert.equal(paid.view.report,null);
  assert.deepEqual([paid.state.confrontation.exchange.amount,paid.state.confrontation.exchange.unit],[2,'两']);
  assert.deepEqual(paid.scene.beats.slice(-4).map(b => b.text),
    ['现银二两，称足了。','银子进袋了。','原契还你。','这回账清了。我跟你回去，怎么走？']);
  assert.ok(paid.view.evidence.some(item => item.id === 'scale-exchange'));
  assert.deepEqual(actions(paid.state),['return-hero']);
  assert.equal(paid.view.actions[0].entry,'hotspot');
  assert.equal(paid.view.confrontation.returnGate.cost,0);
  assert.equal(refuse(paid.state,'return-hero',{targetId:'witch'}),'invalidArgs');
  assert.equal(refuse(paid.state,'settle-two'),'unavailable');
  assert.equal(done.elapsed,paid.state.elapsed);
  assert.equal(done.returned,true);
  assert.match(done.report.handoverSteps.at(-1),/当面送还/);
  assert.equal(done.report.witness.amount,2);
  assert.equal(done.report.witness.unit,'两');
  assert.equal(done.report.endingLabel,'二两赎契');
  assert.match(done.report.outcome.result,/原先实收一两，本次另收二两，合计现银三两。.*旧账短付二两。/);
  assert.equal(refuse(done,'return-hero',{targetId:'hero'}),'unavailable');
});

test('D02 entrances converge and identity accepts both orders with a local hotspot and two sources', () => {
  const direct = play(['market-broker','ask-clerk','read-ledger']).state;
  assert.equal(refuse(direct,'trace-ticket'),'alreadyDone');
  const traced = play([...ledgerTrail,'trace-ticket']).state;
  assert.equal(refuse(traced,'ask-clerk'),'alreadyDone');
  const first = play([...locateHolder,'compare-archive','market-clinic','inspect-clinic-record']).state;
  assert.equal(first.position,'clinic');
  assert.deepEqual(view(first).identity.verifiedSources,['missing-archive']);
  assert.equal(refuse(first,'confirm-identity',{},'identify'),'unavailable');

  const returned = step(first,'clinic-market').state;
  assert.equal(refuse(returned,'confirm-identity',{suspectId:'hero'}),'identityProofRequired');
  const both = step(returned,'read-wrist').state;
  const publicIdentify = view(both).actions.find(a => a.id === 'confirm-identity');
  assert.equal(publicIdentify.entry,'hotspot');
  assert.equal(publicIdentify.type,'interact');
  assert.equal(publicIdentify.target,'hero');
  assert.ok(view(both).hotspots.find(p => p.id === publicIdentify.target).actions.includes(publicIdentify.id));
  const ui = adaptV04DesireView(view(both));
  assert.deepEqual(buildInvestigationBoardModel(ui.investigation,{actions:ui.actions,hotspots:ui.authoredHotspots}).identifyActions,[]);
  assert.equal(view(both).identity.confirmed,false);
  assert.equal(refuse(both,'confirm-identity',{evidenceIds:['wrist-tag','clinic-match']}),'invalidArgs');
  assert.equal(refuse(both,'confirm-identity',{suspectId:'witch'}),'invalidArgs');
  assert.equal(new Set(board(both).cards.filter(c => c.source === 'clinic-rescue').map(c => c.stackId)).size,1);
  const reverse = step(both,'confirm-identity').state;
  const forward = play([...locateHolder,...identifyHolder]).state;
  assert.deepEqual(view(reverse).identity,view(forward).identity);
  assert.deepEqual(view(reverse).identity.verifiedSources,['missing-archive','clinic-rescue']);
});

test('No debt from partial facts, no contradiction without testimony, and a direct A one-tael exit', () => {
  const base = ['market-broker','ask-clerk','read-ledger','check-seal','broker-market'];
  assert.equal(links(play(base).state).includes('balance'),false);
  assert.equal(links(play([...base,'show-contract']).state).includes('balance'),false);
  const offered = play([...base,...identifyHolder,'invite-parties','hear-offer']).state;
  const settledQuickly = play(['settle-one','return-hero'],offered).state;
  assert.doesNotMatch(settledQuickly.report.outcome.result,/原先实收|合计现银|旧账短付/);
  assert.equal(settledQuickly.report.witness.amount,1);
  assert.equal(settledQuickly.report.witness.unit,'两');
  assert.equal(settledQuickly.report.endingLabel,'一两赎契');
  const verified = play(['market-broker','verify-receipt','broker-market','invite-parties'],offered).state;
  assert.ok(links(verified).includes('balance'));
  assert.ok(!links(verified).includes('disputed'));
  assert.ok(!verified.evidence.includes('witch-claim'));
  assert.ok(actions(verified).includes('agree-price'));
});

test('A verified receipt can appear in a one-tael report before the old debt has been proved', () => {
  const {state:done} = play([...initialOffer,'market-broker','verify-receipt','broker-market',
    'invite-parties','settle-one','return-hero']);
  assert.match(done.report.outcome.result,/双方约定余款就此了结。.*原先实收一两，本次另收一两，合计现银二两。/);
  assert.doesNotMatch(done.report.outcome.result,/旧账短付/);
});

test('A legal exchange at 39 saves a manual no-time return; a timed confirmation at 40 earns nothing', () => {
  const offered = play(initialOffer).state;
  const wait = count => Array.from({length:count},() => 'show-contract');
  const almost = play(wait(38-offered.elapsed),offered).state;
  for (const expected of ['settle-one','settle-two']) {
    const ready = expected === 'settle-one' ? almost :
      play(wait(38-play(revisedOffer).state.elapsed),play(revisedOffer).state).state;
    const paid = step(ready,expected);
    assert.equal(paid.state.elapsed,39);
    assert.equal(paid.view.confrontation.returnGate.enabled,true);
    assert.equal(paid.state.report,null);
    assert.equal(step(load(JSON.stringify(paid.state)),'return-hero').state.elapsed,39);
    const tooLate = step(ready,'show-contract').state;
    const failed = step(tooLate,expected);
    assert.equal(failed.state.phase,'failed');
    assert.equal(failed.state.elapsed,40);
    assert.deepEqual([failed.state.silverReceived,failed.state.contractHolder,failed.state.returned],[0,'hero',false]);
    assert.equal(failed.view.confrontation.exchange,null);
    assert.equal(failed.view.report,null);
    assert.deepEqual(failed.view.actions,[]);
    assert.equal(failed.scene,undefined);
    assert.equal(refuse(failed.state,'return-hero',{targetId:'hero'}),'unavailable');
    assert.deepEqual(load(failed.state),failed.state);
  }
  const last = play(wait(39-offered.elapsed),offered).state;
  const expired = step(last,'show-contract');
  assert.equal(expired.state.phase,'failed');
  assert.equal(expired.scene,undefined);
});

test('A side-door fixture exercises the shared gate with distinct authored target and place', () => {
  const sideDoor = {targetId:'traveller',position:'service-yard',actionId:'guide-out'};
  const atDoor = {at:sideDoor.position,target:sideDoor.targetId,finished:false,timeLimit:12};
  const receipt = {recipientId:'traveller',elapsed:11,consent:true};
  const inspect = state => inspectReturnGate(sideDoor,{...atDoor,receipt,...state});
  assert.deepEqual(inspect(),{...sideDoor,cost:0,enabled:true,code:null});
  assert.equal(inspect({receipt:null}).code,'returnNotAuthorized');
  assert.equal(inspect({receipt:{...receipt,consent:false}}).code,'returnNotAuthorized');
  assert.equal(inspect({receipt:{...receipt,elapsed:12}}).code,'returnNotAuthorized');
  assert.equal(inspect({receipt:{...receipt,recipientId:'other'}}).code,'returnTargetUnavailable');
  assert.equal(inspect({target:'other'}).code,'returnTargetUnavailable');
  assert.equal(inspect({at:'gatehouse'}).code,'returnTargetUnavailable');
  assert.equal(inspect({finished:true}).code,'returnAlreadyUsed');
});

test('Archived reports, camera inventory, old escort and old unilateral agreement survive replay and migration', () => {
  for (const archive of [s1.one,s2.one,s2.two,s2.expired,s3.complete,s3.expired]) {
    const restored = load(archive);
    assert.deepEqual(restored,archive);
    assert.deepEqual(view(restored).actions,[]);
    assert.deepEqual(view(restored).report,archive.report);
  }
  for (const previous of [s1.active,s2.active,s3.active]) {
    const current = load(previous);
    assert.equal(current.position,'market');
    assert.equal(current.elapsed,previous.elapsed);
    assert.equal(current.revision,previous.revision);
    assert.equal(current.firstEntrance,previous.firstEntrance);
    assert.deepEqual(current.evidence,previous.evidence);
    assert.deepEqual(current.items,previous.items ?? []);
    assert.deepEqual(load(current),current);
  }

  const escorted = legacyPlay(legacyInvestigation.slice(0,-3)).state;
  assert.equal(escorted.position,'broker');
  const currentEscort = load(escorted);
  assert.equal(currentEscort.escort,true);
  assert.notEqual(review(currentEscort,escorted.revision),null);
  const read = step(currentEscort,'verify-receipt').state;
  assert.equal(refuse(read,'broker-witch',{},'travel'),'returnTogether');
  assert.equal(step(read,'broker-market').state.position,'market');

  const olderAgreement = legacyPlay(legacyInvestigation).state;
  const archivedV2 = legacyPlay([...legacyConvene,'settle-two'],olderAgreement).state;
  assert.deepEqual(load(archivedV2),archivedV2);
  assert.equal(review(archivedV2,archivedV2.revision).actionId,'settle-two');
  const moved = load(olderAgreement);
  assert.ok(moved.confirmed);
  assert.ok(moved.evidence.includes('price-agreed'));
  assert.match(view(moved).evidence.find(item => item.id === 'price-agreed').sourceLabel,/与勇者逐项核账/);
  assert.equal(view(moved).confrontation.offer,null);
  const invited = step(moved,'invite-parties').state;
  assert.ok(!actions(invited).includes('agree-price'));
  const complete = play(['hear-offer','agree-price','settle-two','return-hero'],invited).state;
  assert.deepEqual(load(complete),complete);
  assert.equal(complete.evidence.filter(id => id === 'price-agreed').length,1);
  assert.equal(review(complete,olderAgreement.revision).actionId,'agree-price');
  assert.equal(load({...complete,legacyPrefix:{...complete.legacyPrefix,revision:0}}),null);
  assert.equal(load({...complete,returned:false}),null);
  assert.equal(load({...complete,confrontation:{...complete.confrontation,exchange:{...complete.confrontation.exchange,consent:false}}}),null);
  assert.equal(load({...complete,investigationDataVersion:99}),null);
});

test('Prior data-version-3 final reports stay exact and an older pending exchange gains its recorded amount and unit', () => {
  for (const saved of [preReportFix.quick,preReportFix.full]) {
    assert.equal(JSON.stringify(load(JSON.stringify(saved))),JSON.stringify(saved));
    assert.deepEqual(view(load(saved)).report,saved.report);
    assert.equal(review(load(saved),saved.revision).actionId,'return-hero');
    assert.equal(load({...saved,report:{...saved.report,endingLabel:'篡改'}}),null);
  }
  const recovered = load(preReportFix.pending);
  assert.equal(recovered.report,null);
  assert.equal(recovered.elapsed,preReportFix.pending.elapsed);
  assert.deepEqual([recovered.confrontation.exchange.amount,recovered.confrontation.exchange.unit],[2,'两']);
  const result = step(recovered,'return-hero').state;
  assert.equal(result.report.witness.unit,'两');
  assert.deepEqual(load(result),result);
  assert.equal(load({...recovered,confrontation:{...recovered.confrontation,
    exchange:{...recovered.confrontation.exchange,unit:'枚'}}}),null);
});

test('The real slot stores offer, agreement, exchange and manual return only once across reloads and retry', async () => {
  const {engine} = await loadV04DesireEngine();
  const before = play(initialOffer.slice(0,-1)).state;
  const saveKey = engine.v03SaveKeyForProfile(before.profile);
  const values = new Map([[saveKey,JSON.stringify(before)]]);
  let failWrite = false;
  const writes = [];
  const slot = () => createV03SlotCoordinator({engine,profile:before.profile,saveKey,homeKey:saveKey+':home',
    locks:{request:(_key,_options,callback) => callback()},
    storage:{getItem:key => values.get(key) ?? null,removeItem:key => values.delete(key),setItem(key,value) {
      if (failWrite) throw Error('quota');
      if (key === saveKey) writes.push(JSON.parse(value));
      values.set(key,value);
    }},
  });
  let session = slot();
  let boot = await session.boot();
  const commit = id => session.commitCommand({sourceRevision:boot.rawView.revision,sourceRawSave:values.get(saveKey),
    buildCommand:current => buildV03Command(current,current.actions.find(a => a.id === id))});
  const advance = async id => {
    const result = await commit(id);
    assert.equal(result.status,'ok',id);
    boot = result;
    return result;
  };
  await advance('hear-offer');
  for (const id of receiptTrail) await advance(id);
  await advance('agree-price');
  session = slot();
  boot = await session.boot();
  assert.equal(boot.rawView.confrontation.phase,'agreed');
  assert.equal(boot.rawView.report,null);
  failWrite = true;
  assert.equal((await commit('settle-two')).status,'write-failed');
  assert.equal(JSON.parse(values.get(saveKey)).silverReceived,0);
  failWrite = false;
  const [ok,stale] = await Promise.all([commit('settle-two'),commit('settle-two')]);
  assert.equal(ok.status,'ok');
  assert.equal(stale.status,'conflict-recovered');
  assert.equal(stale.dispatchResult,undefined);
  assert.equal(writes.filter(s => s.silverReceived && !s.returned).length,1);
  session = slot();
  boot = await session.boot();
  assert.equal(boot.rawView.confrontation.phase,'exchanged');
  assert.equal(boot.rawView.report,null);
  assert.deepEqual(boot.rawView.actions.map(a => a.id),['return-hero']);
  const finished = await advance('return-hero');
  assert.equal(finished.rawView.report.witness.amount,2);
  assert.equal(writes.filter(s => s.returned).length,1);
  assert.equal((await slot().boot()).rawView.confrontation.phase,'returned');

  const oldRaw = JSON.stringify(s3.active);
  values.set(saveKey,oldRaw);
  session = slot();
  boot = await session.boot();
  assert.equal(values.get(saveKey),oldRaw);
  assert.equal(boot.rawView.position,'market');
  const migrated = await advance('show-contract');
  assert.deepEqual(migrated.state.items,s3.active.items);
  assert.equal(JSON.parse(values.get(saveKey)).legacyPrefix.revision,s3.active.revision);
  assert.deepEqual((await slot().boot()).state,migrated.state);
});

test('The solver replays both entrances and payouts, and matched I06 trips save time with only the contract note', () => {
  assert.deepEqual(Object.fromEntries(solveEmptyHanded().map(r => [r.key,r.elapsed])),{
    'A/settle-one':13,'B/settle-one':14,'B-追票/settle-one':16,
    'A/settle-two':19,'B/settle-two':20,'B-追票/settle-two':21,
  });
  const {empty,ledger,both} = cameraComparison();
  assert.deepEqual([empty.elapsed,ledger.elapsed,both.elapsed],[22,20,21]);
  assert.deepEqual([empty.paper,ledger.paper,both.paper],[null,4,3]);
  assert.equal(ledger.report.notes,undefined);
  assert.deepEqual(both.report.notes,['已留存契文影像，可供复查']);
});
