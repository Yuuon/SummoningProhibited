import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import legacy from './fixtures/desire-investigation-legacy-s3.json' with {type:'json'};
import {investigationBackdrops} from '../dist/v04-desire-case.mjs';
import {createV04DesireRun as start, v04DesireView as view, v04DesireDispatch as dispatch,
  loadV04DesireSave as load, v04DesireReview as review} from '../dist/v04-desire.mjs';
import {adaptV04DesireView, loadV04DesireEngine} from '../dist/v04-route.mjs';
import {buildV03Command} from '../dist/v03-adapter.mjs';
import {createV03SlotCoordinator} from '../dist/v03-storage.mjs';
import {findHero, regular, optimal, replay, convene} from './v04-desire-routes.mjs';

const board = s => view(s).investigation.board;
const ids = rows => rows.map(row => row.id);
const leads = s => ids(board(s).leads.filter(row => row.lane === 'identity'));
const proofs = s => view(s).identity.verifiedSources;
const play = (path,s) => replay(path,s).state;
const recordFirst = ['lodging-clinic','inspect-clinic-record','clinic-lodging','read-wrist'];
const both = ['missing-archive','clinic-rescue'];

function command(raw,id) {
  const ui = adaptV04DesireView(raw);
  const action = ui.actions.find(row => row.id === id);
  assert.ok(action && !action.disabled && ui.authoredHotspots.some(p => p.actions.includes(id)),id);
  return buildV03Command(raw,action);
}

function refuse(s,id,type,args) {
  const r = dispatch(s,{revision:s.revision,actionId:id,type,args});
  assert.equal(r.ok,false,id);
  assert.strictEqual(r.state,s);
  assert.equal(r.scene,undefined);
}

test('簿先须到过落脚处；赴医棚、看簿、核腕与板内向本人提交分别确认', () => {
  const located = play(findHero.slice(0,-1));
  assert.ok(!view(located).region.nodes.some(n => n.id === 'clinic'));
  const holder = play(['broker-lodging'],located);
  const street = play(['lodging-broker','broker-market'],holder);
  assert.equal(play(['market-clinic'],street).position,'clinic');
  const arrived = play(['lodging-clinic'],holder);
  assert.deepEqual(arrived.evidence,holder.evidence);
  assert.deepEqual(proofs(arrived),[]);
  refuse(arrived,'check-clinic','interact',{});
  const record = play(['inspect-clinic-record'],arrived);
  assert.deepEqual(record.evidence,[...holder.evidence,'clinic-record']);
  assert.deepEqual(proofs(record),[]);
  assert.deepEqual(leads(record),['find-wrist']);
  assert.deepEqual(board(record).cards.at(-1),{id:'clinic-record',lane:'identity',kind:'fact',title:'医棚的簿联',
    summary:'当班人亲历施救，簿联记着初六、乙九、左臂灼伤。',source:'clinic-rescue',sourceLabel:'当班人亲历及施救簿联',
    keywords:['乙九','簿联'],stackId:'clinic-rescue',derivedFrom:null,sections:[]});
  refuse(record,'inspect-clinic-record','interact',{});
  const back = play(['clinic-lodging'],record);
  const face = play(['compare-archive'],back);
  assert.deepEqual(proofs(face),['missing-archive']);
  assert.deepEqual(leads(face),['find-wrist']);
  refuse(face,'confirm-identity','identify',{suspectId:'hero',evidenceIds:['archive-match','clinic-record']});
  const matched = play(['read-wrist'],face);
  assert.equal(matched.elapsed,face.elapsed+1);
  assert.deepEqual(matched.evidence.slice(-2),['wrist-tag','clinic-match']);
  assert.deepEqual(proofs(matched),both);
  assert.equal(matched.confirmed,false);
  const medical = view(matched).evidence.filter(e => e.source === 'clinic-rescue');
  assert.deepEqual(ids(medical),['clinic-record','wrist-tag','clinic-match']);
  assert.deepEqual(medical.map(e => e.capabilities),[[],[],['identity']]);
  assert.deepEqual(leads(matched),['submit-identity']);
  assert.deepEqual(ids(board(matched).links),['two-proofs','wrist-match','clinic-first']);
  refuse(matched,'confirm-identity','identify',{suspectId:'hero',evidenceIds:['wrist-tag','clinic-record']});
  refuse(matched,'confirm-identity','identify',{suspectId:'witch',evidenceIds:['archive-match','clinic-match']});
  const confirmed = play(['confirm-identity'],matched);
  assert.equal(confirmed.confirmed,true);
  assert.deepEqual(leads(confirmed),[]);
  assert.deepEqual(load(JSON.stringify(confirmed)),confirmed);
  const revisit = play(['lodging-clinic'],confirmed);
  for (const id of ['inspect-clinic-record','check-clinic']) refuse(revisit,id,'interact',{});
});

// Compare the wire scene with the separately reviewed D text for every authored S2 step.
const doc = readFileSync(new URL('../docs/v04-desire-investigation-nodes.md',import.meta.url),'utf8');
const scripts = new Map(doc.split('\n').filter(line => line.startsWith('| D0')).map(line => {
  const [,id,,,script] = line.slice(1,-1).split('|').map(cell => cell.trim());
  return [id,script];
}));
const actors = {'我':'investigator','值班人':'medic','外来者':'hero','公秤员':'weigher','魔女':'witch','柜员':'clerk'};

function expectedScene(id,before,after) {
  const escorted = id === 'lodging-broker' && after.escort || id === 'broker-lodging' && before.escort;
  let script = scripts.get(id);
  if (escorted) script = '外来者：' + script.match(/“(.+?)”/u)[1];
  else if (id === 'inspect-clinic-record') script = scripts.get(id+'（新增）');
  else if (id === 'read-wrist' && before.evidence.includes('clinic-record')) {
    script = scripts.get('read-wrist（上述记录已取得时的替换拍）');
  } else if (!script?.match(/^(我|柜员|外来者|公秤员|值班人|魔女)：/u)) return null;
  const beats = script.split('<br>').map(line => {
    const [actor,text] = line.split('：');
    return {mode:actor === '我' ? 'thought' : 'speech',speakerId:actors[actor],
      speakerLabel:actor === '我' ? '调查员' : actor === '外来者' && before.confirmed ? '勇者' : actor,text};
  });
  return {version:1,revision:after.revision,actionId:id,beats,feedback:[],
    ...(investigationBackdrops[id] ? {backdrop:investigationBackdrops[id]} : {})};
}

test('两档报价及反序公开重放；每拍对照 D 稿，逐步读档，已确认的历史只读', () => {
  for (const [path,elapsed,total] of [
    [regular,15,70], [optimal,23,74],
    [[...findHero,'show-contract',...recordFirst,'compare-archive','confirm-identity',...convene,'settle-one'],15,70],
    [['market-broker','read-ledger','check-seal','ask-clerk','broker-lodging','show-contract',...recordFirst,
      'compare-archive','confirm-identity','lodging-broker','verify-receipt','broker-lodging','agree-price',
      ...convene,'settle-two'],23,74],
    [[...optimal.slice(0,-1),'settle-one'],23,54],
  ]) {
    let state = start();
    const scenes = [];
    for (const id of path) {
      const raw = view(state);
      assert.equal(raw.scene,undefined);
      assert.equal(raw.report,null);
      assert.equal(state.contractHolder,'hero');
      assert.equal(state.silverReceived,0);
      assert.equal(state.returned,false);
      assert.ok(!ids(raw.investigation.board.cards).includes('scale-exchange'));
      if (id.startsWith('settle-')) {
        const offers = raw.actions.filter(a => a.id.startsWith('settle-'));
        assert.deepEqual(ids(offers),state.evidence.includes('price-agreed') ? ['settle-one','settle-two'] : ['settle-one']);
        assert.match(offers[0].detail,/另付现银一两.*余款就此了结.*先收银，再亲手交契，自愿送返/);
        if (offers[1]) assert.match(offers[1].detail,/另付二两现银.*先收银，再亲手交契，自愿送返/);
      }
      const r = dispatch(state,command(raw,id));
      assert.ok(r.ok,id);
      const scene = expectedScene(id,state,r.state);
      assert.deepEqual(r.scene ?? null,scene,id);
      scenes.push(scene);
      const saved = JSON.stringify(r.state);
      state = load(saved);
      assert.equal(JSON.stringify(state),saved);
      assert.deepEqual(review(state,state.revision),scene);
      const links = ids(board(state).links);
      assert.ok(!links.includes('disputed') && !links.includes('inquiry'));
      assert.ok(!state.evidence.includes('witch-claim'));
      assert.equal(links.includes('balance'),['contract-terms','receipt-verified','seal-checked'].every(e => state.evidence.includes(e)));
    }
    assert.equal(state.report.breakdown.parTime,15);
    assert.deepEqual([state.elapsed,state.report.breakdown.total],[elapsed,total]);
    assert.deepEqual(view(state).actions,[]);
    const saved = JSON.stringify(state);
    scenes.forEach((scene,i) => assert.deepEqual(review(state,i+1),scene));
    assert.equal(JSON.stringify(state),saved);
    if (!state.evidence.includes('receipt-verified')) {
      assert.doesNotMatch(JSON.stringify([scenes,state.report,board(state)]),/原先实收|旧账短付|本地兑不到|合计现银|账上三两都结清/);
    }
  }
});

test('fd444eb 相机原档精确重放后升级；原始归档、截止步、错版与假证据', () => {
  const resumed = load(legacy.active);
  assert.deepEqual(resumed,{...legacy.active,investigationDataVersion:2});
  const entered = play(['lodging-clinic'],resumed);
  const record = play(['inspect-clinic-record'],entered);
  const home = play(['clinic-lodging','compare-archive'],record);
  refuse(home,'confirm-identity','identify',{suspectId:'hero',evidenceIds:['archive-match','photo-ledger']});
  const matched = play(['read-wrist'],home);
  assert.deepEqual(proofs(matched),both);
  assert.deepEqual(matched.items,legacy.active.items);
  for (const saved of [legacy.complete,legacy.expired]) {
    const archived = load(JSON.stringify(saved));
    assert.equal(JSON.stringify(archived),JSON.stringify(saved));
    assert.deepEqual(view(archived).actions,[]);
    assert.equal(review(archived,archived.revision),null);
    assert.equal(review(archived,2),null);
  }
  for (const s of [entered,record,matched]) {
    const old = {...s};
    delete old.investigationDataVersion;
    assert.equal(load(old),null);
    assert.equal(load({...s,investigationDataVersion:3}),null);
  }
  for (const fake of [
    {...entered,evidence:record.evidence}, {...record,confirmed:true}, {...home,evidence:matched.evidence},
    {...matched,history:matched.history.map(id => id === 'inspect-clinic-record' ? 'check-clinic' : id)},
    {...legacy.active,visited:[...legacy.active.visited,'clinic']},
    {...legacy.complete,report:{...legacy.complete.report,breakdown:{...legacy.complete.report.breakdown,total:900}}},
  ]) {
    assert.equal(load(fake),null);
    assert.equal(review(fake,2),null);
  }
  const last = play(Array(39-home.elapsed).fill('show-contract'),home);
  const failed = dispatch(last,command(view(last),'read-wrist'));
  assert.equal(failed.state.phase,'failed');
  assert.deepEqual(failed.state.evidence,last.evidence);
  assert.deepEqual(proofs(failed.state),['missing-archive']);
  assert.equal(failed.scene,undefined);
  assert.equal(review(load(failed.state),failed.state.revision),null);
  for (const id of ['settle-one','settle-two']) {
    const ready = play(optimal.slice(0,-convene.length-1));
    const late = play([...Array(39-ready.elapsed-convene.length).fill('show-contract'),...convene],ready);
    const sale = dispatch(late,command(view(late),id));
    assert.equal(sale.state.phase,'failed');
    assert.equal(sale.scene,undefined);
    assert.equal(sale.state.report,null);
    assert.equal(sale.state.silverReceived,0);
    assert.equal(sale.state.contractHolder,'hero');
    assert.equal(sale.state.returned,false);
    assert.equal(review(load(sale.state),sale.state.revision),null);
  }
});

test('公秤写档失败可重试；两档各只交割一次，重开报告和主动回看不写档', async () => {
  const {engine} = await loadV04DesireEngine();
  for (const path of [regular,optimal]) {
    const before = play(path.slice(0,-1));
    const id = path.at(-1);
    const sourceRawSave = JSON.stringify(before);
    const saveKey = engine.v03SaveKeyForProfile(before.profile);
    const values = new Map([[saveKey,sourceRawSave]]);
    let failWrite = true;
    let sales = 0;
    const slot = createV03SlotCoordinator({engine,profile:before.profile,saveKey,homeKey:saveKey+':home',
      locks:{request:(_key,_options,callback) => callback()},storage:{
        getItem:key => values.get(key) ?? null,
        removeItem:key => values.delete(key),
        setItem(key,value) {
          if (failWrite) throw new Error('quota');
          if (key === saveKey && JSON.parse(value).report) sales++;
          values.set(key,value);
        },
      }});
    assert.equal((await slot.boot()).status,'ok');
    const commit = () => slot.commitCommand({sourceRevision:before.revision,sourceRawSave,sourceCaseIndex:0,
      buildCommand:raw => command(raw,id)});
    const failed = await commit();
    assert.equal(failed.status,'write-failed');
    assert.equal(failed.dispatchResult,undefined);
    assert.equal(values.get(saveKey),sourceRawSave);
    failWrite = false;
    const [ok,again] = await Promise.all([commit(),commit()]);
    assert.equal(ok.status,'ok');
    assert.equal(again.status,'conflict-recovered');
    assert.equal(again.dispatchResult,undefined);
    assert.deepEqual(ok.dispatchResult.scene,expectedScene(id,before,ok.state));
    assert.equal(ok.rawView.report.witness.amount,id === 'settle-one' ? 1 : 2);
    const persisted = values.get(saveKey);
    const loaded = await slot.boot();
    assert.equal(loaded.dispatchResult,undefined);
    assert.equal(loaded.rawView.scene,undefined);
    assert.deepEqual(review(loaded.state,loaded.state.revision),ok.dispatchResult.scene);
    assert.equal(values.get(saveKey),persisted);
    assert.equal(sales,1);
  }
});
