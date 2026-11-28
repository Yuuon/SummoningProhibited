import test from 'node:test';
import assert from 'node:assert/strict';
import samples from './fixtures/v04-investigation.json' with {type:'json'};
import legacyS1 from './fixtures/desire-s1-saves.json' with {type:'json'};
import legacyS2 from './fixtures/desire-s2-saves.json' with {type:'json'};
import {
  createV04DesireRun as start, loadV04DesireSave as load, v04DesireView as view,
  v04DesireDispatch as dispatch, v04DesireReview as review,
} from '../dist/v04-desire.mjs';
import {buildV03Command} from '../dist/v03-adapter.mjs';
import {createV03SlotCoordinator} from '../dist/v03-storage.mjs';
import {loadV04DesireEngine} from '../dist/v04-route.mjs';
import {regular, optimal} from './v04-desire-routes.mjs';

const trail = ['market-witch','ask-witch','witch-broker','read-ledger','trace-ticket','check-seal',
  'broker-lodging','show-contract'];
const ids = rows => rows.map(row => row.id);
const board = state => view(state).investigation.board;

function command(raw, id) {
  const action = raw.actions.find(row => row.id === id);
  assert.ok(action?.enabled, id);
  assert.ok(raw.hotspots.some(point => point.actions.includes(id)), id);
  return buildV03Command(raw,action);
}

function act(state, id) {
  const result = dispatch(state,command(view(state),id));
  assert.ok(result.ok, id);
  return result;
}

function play(path, initial = start()) {
  return path.reduce((state,id) => act(state,id).state,initial);
}

test('B 从公开热点写入；三个截面逐字段吻合，提示的后续动作真实可走', () => {
  let state = start();
  const leads = [
    [], ['visit-counter'], ['visit-counter'], ['ask-number'], ['meet-holder','inspect-seal'],
    ['meet-holder','inspect-terms'], ['meet-holder','inspect-terms'], ['meet-holder','check-payment'],
  ];
  for (const [i,id] of trail.entries()) {
    const result = act(state,id);
    state = result.state;
    const {caseId,revision,elapsed,position,investigation} = result.view;
    assert.deepEqual(ids(investigation.board.leads),leads[i]);
    const sample = samples.samples.find(s => s.view.revision === revision);
    if (sample) assert.deepEqual({view:{caseId,revision,elapsed,position,investigation}, scene:result.scene},
      {view:sample.view, scene:sample.scene});
    assert.deepEqual(review(load(JSON.stringify(state)),revision),result.scene ?? null);
    if (id === 'trace-ticket') {
      assert.deepEqual(result.scene.beats.map(b => [b.speakerId,b.text]),[
        ['clerk','辛七？拿这张票的人问过现银价。'],['clerk','你去后巷找他。']]);
      assert.doesNotMatch(JSON.stringify(investigation),/兑不到|没有对应印鉴/);
    }
    if (id === 'check-seal') assert.deepEqual(result.scene.beats.map(b => [b.mode,b.text]),[
      ['thought','辛七这枚印，在本地承兑簿里找不到。'],['thought','这张二两票在这里兑不到现银。']]);
    assert.doesNotMatch(JSON.stringify([investigation,result.scene]),/短付|欠二两|实收一两|合计现银/);
    assert.equal(state.report,null);
  }
  assert.equal(state.elapsed,9);
  const receipt = play(['lodging-broker','verify-receipt'],state);
  assert.ok(ids(board(receipt).links).includes('balance'));
  assert.ok(ids(board(receipt).links).includes('disputed'));
  assert.deepEqual(ids(board(receipt).leads),['meet-holder','negotiate']);
  const negotiated = play(['broker-lodging','agree-price','compare-archive'],receipt);
  assert.deepEqual(ids(board(negotiated).leads),['find-rescue']);
  const market = play(['lodging-broker','broker-market'],negotiated);
  assert.ok(!view(market).actions.some(a => a.id.startsWith('settle-')));
  assert.equal(view(market).actions.find(a => a.id === 'invite-parties').enabled,false);
});

test('A 直接问路与账页留影不补票号追问或魔女口供；核实与查印可反序', () => {
  const early = play(['equip-camera','market-broker','ask-clerk','broker-lodging','show-contract']);
  assert.deepEqual(ids(board(early).leads),['meet-holder','open-page']);
  const photo = play(['lodging-broker','read-ledger','shoot-ledger','broker-lodging','shoot-contract'],early);
  const {cards,links,leads} = board(photo);
  assert.deepEqual(ids(leads),['meet-holder','show-copy']);
  assert.deepEqual(ids(links),['terms-page','ledger-copy','contract-copy']);
  for (const copy of cards.filter(c => c.derivedFrom)) {
    assert.equal(copy.stackId,cards.find(c => c.id === copy.derivedFrom).source);
  }
  assert.deepEqual(view(photo).identity.verifiedSources,[]);
  const verified = play(['show-ledger-photo'],photo);
  assert.ok(board(verified).cards.find(c => c.id === 'receipt-verified').sourceLabel.includes('影像'));
  assert.deepEqual(ids(board(verified).leads),['meet-holder','inspect-seal']);
  assert.ok(!ids(board(verified).links).includes('balance'));
  const checked = play(['lodging-broker','check-seal'],verified);
  assert.deepEqual(ids(board(checked).links),['redemption','terms-page','receipt','balance','ledger-copy','contract-copy']);
  assert.doesNotMatch(JSON.stringify(board(checked)),/witch-claim|魔女|循票号问到去向/);
  assert.equal(checked.contractHolder,'hero');
  assert.deepEqual(review(checked,photo.revision),null); // Camera presentation belongs to S3.
});

test('回看保留当时称谓与知识；可重复展契，只读结果不共享可变内容', () => {
  const early = play(trail);
  const later = play(['compare-archive','read-wrist','lodging-clinic','check-clinic','clinic-lodging',
    'confirm-identity','lodging-broker','verify-receipt','broker-lodging'],early);
  const repeated = act(later,'show-contract');
  assert.equal(repeated.state.elapsed,later.elapsed+1);
  assert.deepEqual(board(repeated.state),board(later));
  assert.equal(repeated.scene.beats[0].speakerLabel,'勇者');
  const rawSave = JSON.stringify(repeated.state);
  const restored = load(rawSave);
  const memory = review(restored,early.revision);
  assert.deepEqual(memory,samples.samples[2].scene);
  assert.equal(review(restored,repeated.state.revision).beats[0].speakerLabel,'勇者');
  for (const invalid of [0,-1,1.5,'2',restored.revision+1]) assert.equal(review(restored,invalid),null);
  assert.equal(review(restored,1),null);
  assert.equal(review({...restored,elapsed:0},early.revision),null);
  memory.beats[0].text = '';
  const raw = view(restored);
  const expected = structuredClone(raw.investigation);
  const projected = raw.investigation.board;
  projected.lanes[0].label = '';
  projected.cards.find(c => c.id === 'ledger-read').sections[0].text = '';
  projected.cards[0].keywords.length = 0;
  projected.links[0].from.keyword = '';
  projected.leads[0].anchor.keyword = '';
  assert.equal(raw.evidence.find(e => e.id === 'ledger-read').sections[0].text,'列账三两。');
  assert.deepEqual(view(restored).investigation,expected);
  assert.deepEqual(review(restored,early.revision),samples.samples[2].scene);
  assert.equal(JSON.stringify(restored),rawSave);
  assert.equal(view(restored).scene,undefined);
});

test('旧档按原历史恢复；登记终态、旧配置和耗尽时的最后一步保持原义', () => {
  for (const fixture of [legacyS1,legacyS2]) {
    const active = load(fixture.active);
    assert.deepEqual(ids(board(active).cards),fixture.active.evidence);
    assert.deepEqual(board(load(JSON.stringify(active))),board(active));
    assert.equal(view(active).scene,undefined);
    for (const saved of [fixture.one,fixture.two,fixture.expired]) {
      const archived = load(saved);
      assert.deepEqual(archived,saved);
      assert.deepEqual(view(archived).actions,[]);
      assert.deepEqual(board(archived).leads,[]);
      assert.equal(review(archived,2),null);
      assert.equal(review(archived,archived.revision),null);
    }
  }
  const active = load(legacyS1.active);
  assert.deepEqual(ids(board(active).cards),['ledger-read','clerk-lead','contract-terms']);
  assert.deepEqual(ids(board(active).links),['terms-page']);
  assert.deepEqual(ids(board(active).leads),['meet-holder','check-payment']);
  assert.ok(play(['lodging-broker','verify-receipt'],active).evidence.includes('receipt-verified'));
  const remaining = view(active).timeLimit-active.elapsed;
  const nearLimit = play([...Array(remaining-3).fill('show-contract'),'lodging-broker'],active);
  assert.equal(nearLimit.elapsed,view(nearLimit).timeLimit-1);
  const expired = act(nearLimit,'check-seal');
  assert.equal(expired.state.phase,'failed');
  assert.equal(expired.scene,undefined);
  assert.equal(review(load(expired.state),expired.state.revision),null);
  assert.deepEqual(board(expired.state).cards,board(nearLimit).cards);
  assert.ok(!ids(board(expired.state).cards).includes('seal-checked'));
  assert.deepEqual(board(expired.state).leads,[]);
  assert.equal(expired.state.report,null);
});

test('交割卡只随已写报告出现，金额取本次见证；腕先仍须核第二联并向本人提交', () => {
  const holder = play(['market-broker','ask-clerk','broker-lodging']);
  assert.ok(view(holder).actions.some(a => a.id === 'lodging-clinic' && a.enabled));
  assert.ok(!view(holder).actions.some(a => a.id === 'inspect-clinic-record'));
  const wrist = play(['read-wrist','lodging-clinic'],holder);
  assert.deepEqual(view(wrist).identity.verifiedSources,[]);
  assert.deepEqual(ids(board(wrist).leads),['find-register']);
  const clinic = play(['check-clinic','clinic-lodging'],wrist);
  assert.deepEqual(view(clinic).identity.verifiedSources,['clinic-rescue']);
  assert.deepEqual(ids(board(clinic).leads),['compare-face']);
  assert.equal(view(clinic).actions.find(a => a.id === 'confirm-identity').enabled,false);
  const face = play(['compare-archive'],clinic);
  assert.deepEqual(ids(board(face).leads),['submit-identity']);
  assert.deepEqual(board(play(['confirm-identity'],face)).leads,[]);
  for (const path of [regular,optimal]) {
    const preview = play(path.slice(0,-1));
    assert.ok(!ids(board(preview).cards).includes('scale-exchange'));
    const done = act(preview,path.at(-1));
    const card = board(done.state).cards.find(c => c.id === 'scale-exchange');
    assert.deepEqual(card.sections,[{label:'本次称付',text:done.state.report.witness.amount === 1 ? '现银一两。' : '现银二两。'}]);
    assert.deepEqual(board(done.state).leads,[]);
    if (path === regular) assert.doesNotMatch(JSON.stringify(board(done.state)),/短付|合计现银|实收一两/);
  }
});

test('取消、拒绝、写档失败及旧确认均无现场；同一预览只有一次写入可播放', async () => {
  const before = play(trail.slice(0,3));
  const {engine} = await loadV04DesireEngine();
  const saveKey = engine.v03SaveKeyForProfile(before.profile);
  const sourceRawSave = JSON.stringify(before);
  const values = new Map([[saveKey,sourceRawSave]]);
  let failWrite = true;
  const storage = {
    getItem:key => values.get(key) ?? null,
    setItem(key,value) {
      if (failWrite) throw new Error('quota');
      values.set(key,value);
    },
    removeItem:key => values.delete(key),
  };
  const slot = createV03SlotCoordinator({engine,profile:before.profile,saveKey,homeKey:saveKey+':home',
    storage,locks:{request:(_key,_options,callback) => callback()}});
  const boot = await slot.boot();
  assert.equal(boot.status,'ok');
  const preview = command(boot.rawView,'read-ledger');
  assert.equal(boot.rawView.scene,undefined);
  for (const bad of [{...preview,type:'cancel'},{...preview,actionId:'check-seal'},{...preview,revision:0}]) {
    const denied = dispatch(before,bad);
    assert.equal(denied.ok,false);
    assert.equal(denied.scene,undefined);
    assert.deepEqual(board(denied.state),board(before));
  }
  const commit = () => slot.commitCommand({sourceRevision:before.revision,sourceRawSave,sourceCaseIndex:0,
    buildCommand:raw => command(raw,'read-ledger')});
  const failed = await commit();
  assert.equal(failed.status,'write-failed');
  assert.equal(failed.dispatchResult,undefined);
  assert.equal(storage.getItem(saveKey),sourceRawSave);
  failWrite = false;
  const [ok,stale] = await Promise.all([commit(),commit()]);
  assert.equal(ok.status,'ok');
  assert.equal(stale.status,'conflict-recovered');
  assert.equal(stale.dispatchResult,undefined);
  assert.deepEqual(ok.dispatchResult.scene,samples.samples[1].scene);
  const persisted = storage.getItem(saveKey);
  assert.doesNotMatch(persisted,/"(?:beats|investigation|scene|keywords)":/);
  const reloaded = await slot.boot();
  assert.equal(reloaded.rawView.scene,undefined);
  assert.equal(reloaded.dispatchResult,undefined);
  assert.deepEqual(reloaded.rawView.investigation,samples.samples[1].view.investigation);
  assert.deepEqual(review(reloaded.state,reloaded.state.revision),ok.dispatchResult.scene);
  assert.equal(storage.getItem(saveKey),persisted);
});
