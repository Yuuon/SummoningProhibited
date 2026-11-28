import test from 'node:test';
import assert from 'node:assert/strict';
import legacy from './fixtures/desire-investigation-legacy-s3.json' with {type:'json'};
import {createV04DesireRun as start, v04DesireView as view, v04DesireDispatch as dispatch,
  loadV04DesireSave as load, v04DesireReview as review} from '../dist/v04-desire.mjs';
import {buildV03Command} from '../dist/v03-adapter.mjs';
import {createV03SlotCoordinator} from '../dist/v03-storage.mjs';
import {loadV04DesireEngine} from '../dist/v04-route.mjs';
import {createScenePlayer, advanceScenePlayer, skipScenePlayer, extractSceneFromCommitResult} from '../dist/v04-investigation-ui.mjs';
import {replay, verifyIdentity, convene} from './v04-desire-routes.mjs';

const play = (ids, initial) => replay(ids,initial).state;
const identify = ['compare-archive','read-wrist',...verifyIdentity];

function command(raw,id) {
  const action = raw.actions.find(a => a.id === id);
  assert.ok(action && raw.hotspots.some(h => h.actions.includes(id)),id);
  return buildV03Command(raw,action);
}

test('旧 I06 活动档保留实拍余纸；取景、本人核账、交割各有独立出处和时点', () => {
  const active = load(JSON.stringify(legacy.active));
  assert.deepEqual(active,{...legacy.active,investigationDataVersion:2});
  assert.equal(review(active,1),null); // equip-camera
  const shotRevision = active.history.indexOf('shoot-ledger')+1;
  const shot = review(active,shotRevision);
  assert.equal(shot.beats.length,1);
  assert.equal(shot.beats[0].mode,'thought');
  assert.deepEqual(shot.feedback,['耗时 1 · 用纸 1 张 · 余 4 张']);
  const both = play(['show-contract','shoot-contract'],active);
  const held = review(both,both.revision);
  assert.equal(held.beats.length,1);
  assert.equal(held.beats[0].mode,'thought');
  assert.deepEqual(held.feedback,['耗时 1 · 用纸 1 张 · 余 3 张']);
  assert.equal(both.contractHolder,'hero');
  assert.deepEqual(view(both).identity.verifiedSources,[]);
  assert.ok(!both.evidence.includes('receipt-verified'));
  const ready = play(identify,both);
  const early = play([...convene,'settle-one'],ready);
  assert.deepEqual(early.report.notes,['已留存契文影像，可供复查']);
  assert.doesNotMatch(early.report.outcome.result,/原先实收|合计现银|旧账短付/);
  assert.deepEqual(early.report.handoverSteps.slice(0,2),['勇者展开原契','公秤员读约款']);
  for (const state of [both,ready]) {
    const shown = dispatch(state,command(view(state),'show-ledger-photo'));
    assert.ok(shown.ok);
    assert.deepEqual(shown.scene.beats.map(b => [b.mode,b.speakerId,b.speakerLabel]),
      Array(3).fill(['speech','hero',state.confirmed ? '勇者' : '外来者']));
    assert.deepEqual(shown.scene.feedback,[]);
    assert.deepEqual(shown.state.evidence,[...state.evidence,'receipt-verified']);
    assert.deepEqual(shown.state.items,state.items);
    assert.equal(shown.state.elapsed,state.elapsed+1);
    assert.equal(shown.state.report,null);
    assert.equal(shown.state.silverReceived,0);
    const cards = shown.view.investigation.board.cards;
    const stack = id => cards.filter(c => c.stackId === id).map(c => [c.id,c.derivedFrom]);
    assert.deepEqual(stack('payment-ledger'),[['ledger-read',null],['photo-ledger','ledger-read'],['receipt-verified',null]]);
    assert.deepEqual(stack('original-contract'),[['contract-terms',null],['photo-contract','contract-terms']]);
    assert.deepEqual(shown.view.identity,view(state).identity);
    assert.deepEqual(review(load(shown.state),shotRevision),shot);
  }
  for (const archived of [legacy.complete,legacy.expired]) {
    const restored = load(JSON.stringify(archived));
    assert.deepEqual(restored,archived);
    assert.equal(view(restored).scene,undefined);
    assert.equal(review(restored,shotRevision),null);
  }
});

test('最后一时两种取景均拒绝，本人核账耗尽；没有成功短拍、派生卡或附注', () => {
  const hero = play(['equip-camera','market-broker','read-ledger','ask-clerk','broker-lodging','show-contract']);
  const linger = (s,until) => play(Array(until-s.elapsed).fill('show-contract'),s);
  const counter = play(['lodging-broker'],linger(hero,37));
  for (const [id,state] of [['shoot-ledger',counter],['shoot-contract',linger(hero,39)]]) {
    const original = JSON.stringify(state);
    const denied = dispatch(state,command(view(state),id));
    assert.equal(denied.reason.code,'insufficientTime');
    assert.equal(denied.scene,undefined);
    assert.equal(JSON.stringify(denied.state),original);
    assert.equal(review(state,state.revision+1),null);
  }
  const ready = linger(play(['show-contract'],load(legacy.active)),39);
  const expired = dispatch(ready,command(view(ready),'show-ledger-photo'));
  assert.equal(expired.state.phase,'failed');
  assert.equal(expired.scene,undefined);
  assert.equal(expired.state.report,null);
  assert.equal(expired.state.contractHolder,'hero');
  assert.deepEqual(expired.state.items,ready.items);
  assert.deepEqual(expired.state.evidence,ready.evidence);
  assert.deepEqual(expired.view.investigation.board.cards,view(ready).investigation.board.cards);
  assert.equal(review(load(expired.state),expired.state.revision),null);
});

test('实际槽位拍账页：失败重试、双击、主动跳过、重看和重载只写入一次', async () => {
  const before = play(['equip-camera','market-broker','read-ledger'],start());
  const raw = JSON.stringify(before);
  const {engine} = await loadV04DesireEngine();
  const saveKey = engine.v03SaveKeyForProfile(before.profile);
  const values = new Map([[saveKey,raw]]);
  let fail = true, writes = 0;
  const slot = createV03SlotCoordinator({engine,profile:before.profile,saveKey,homeKey:saveKey+':home',
    locks:{request:(_key,_options,callback) => callback()},storage:{
      getItem:key => values.get(key) ?? null,
      removeItem:key => values.delete(key),
      setItem(key,value) {
        if (fail) throw Error('quota');
        if (key === saveKey) writes++;
        values.set(key,value);
      },
    }});
  const boot = await slot.boot();
  assert.equal(boot.status,'ok');
  const id = 'shoot-ledger';
  const request = command(boot.rawView,id);
  const bad = dispatch(before,{...request,args:{...request.args,targetId:'held-contract'}});
  assert.equal(bad.reason.code,'invalidArgs');
  assert.equal(bad.scene,undefined);
  assert.equal(JSON.stringify(bad.state),raw);
  const commit = () => slot.commitCommand({sourceRevision:before.revision,sourceRawSave:raw,
    sourceCaseIndex:0,buildCommand:current => command(current,id)});
  const failed = await commit();
  assert.equal(failed.status,'write-failed');
  assert.equal(extractSceneFromCommitResult(failed,id),null);
  assert.equal(values.get(saveKey),raw);
  fail = false;
  const [ok,stale] = await Promise.all([commit(),commit()]);
  assert.equal(ok.status,'ok');
  assert.equal(stale.status,'conflict-recovered');
  assert.equal(extractSceneFromCommitResult(stale,id),null);
  const scene = extractSceneFromCommitResult(ok,id);
  assert.deepEqual(scene,ok.dispatchResult.scene);
  assert.equal(ok.state.items[0].usesLeft,4);
  assert.equal(ok.state.elapsed,before.elapsed+1);
  assert.deepEqual(ok.state.evidence,[...before.evidence,'photo-ledger']);
  const persisted = values.get(saveKey);
  const duplicate = dispatch(ok.state,command(ok.rawView,id));
  assert.equal(duplicate.reason.code,'alreadyDone');
  assert.equal(duplicate.scene,undefined);
  assert.equal(JSON.stringify(duplicate.state),persisted);
  const player = createScenePlayer(scene,{typewriter:false});
  assert.equal(advanceScenePlayer(player,1000).status,'finished');
  assert.equal(skipScenePlayer(player,1000).status,'skipped');
  const resumed = await slot.boot();
  assert.equal(resumed.rawView.scene,undefined);
  assert.deepEqual(resumed.rawView,ok.rawView);
  assert.equal(resumed.rawView.report,null);
  const memory = review(resumed.state,scene.revision);
  assert.deepEqual(memory,scene);
  memory.feedback.length = 0;
  assert.deepEqual(review(resumed.state,scene.revision),scene);
  assert.equal(values.get(saveKey),persisted);
  assert.equal(writes,1);
});
