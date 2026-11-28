import test from 'node:test';
import assert from 'node:assert/strict';
import s1 from './fixtures/desire-s1-saves.json' with {type:'json'};
import s2 from './fixtures/desire-s2-saves.json' with {type:'json'};
import s3 from './fixtures/desire-investigation-legacy-s3.json' with {type:'json'};
import {investigationBackdrops, investigationBeats} from '../dist/v04-desire-case.mjs';
import {createV04DesireRun, v04DesireDispatch, v04DesireView} from '../dist/v04-desire.mjs';
import {loadV04DesireEngine} from '../dist/v04-route.mjs';
import {buildV03Command} from '../dist/v03-adapter.mjs';
import {regular, optimal, replay} from './v04-desire-routes.mjs';

function act(state,id) {
  const raw = v04DesireView(state);
  const action = raw.actions.find(a => a.id === id);
  assert.ok(action?.enabled,id);
  const result = v04DesireDispatch(state,buildV03Command(raw,action));
  assert.ok(result.ok,id);
  return result;
}

test('初问的补充热点不揭示医棚或双方，终局按初问 revision 可重建', async () => {
  const {engine} = await loadV04DesireEngine();
  const asked = act(createV04DesireRun(),'ask-weigher');
  const {backdrop} = asked.scene;
  assert.deepEqual(Object.keys(backdrop).sort(),['description','hotspots']);
  assert.equal(backdrop.description,'公秤员守在集市的公秤旁。');
  const [scale,weigher] = backdrop.hotspots;
  const {actions,...liveScale} = asked.view.hotspots.find(p => p.id === 'scale');
  assert.deepEqual(backdrop.hotspots,[liveScale,{
    id:'weigher',label:'公秤员',kind:'clerk',u:.65,v:.75,mode:'visible',dialogue:true,portraitKind:'clerk',
  }]);
  assert.ok(actions.includes('ask-weigher'));
  assert.ok(asked.view.hotspots.some(p => p.id === 'road' && p.actions.includes('market-broker')));
  assert.ok(!asked.view.hotspots.some(p => p.id === weigher.id || p.id === 'clinic-road'));
  const terminal = replay(regular,asked.state).state;
  const saved = JSON.stringify(terminal);
  assert.doesNotMatch(saved,/"backdrop"/);
  const restored = engine.loadV03Save(saved);
  const cold = () => engine.v04Review(restored,asked.scene.revision);
  assert.deepEqual(cold(),asked.scene);
  scale.u = 0;
  cold().backdrop.hotspots.pop();
  assert.deepEqual(cold().backdrop.hotspots,[liveScale,weigher]);
  assert.equal(JSON.stringify(restored),saved);
});

test('两档交割与邀约共用当时已公开的现场，冷读档可逐字段重建', async () => {
  const {engine} = await loadV04DesireEngine();
  for (const path of [regular,optimal]) {
    const before = replay(path.slice(0,-2)).state;
    const invited = act(before,'invite-parties');
    const settled = act(invited.state,path.at(-1));
    const {backdrop} = settled.scene;
    assert.deepEqual(invited.scene.backdrop,backdrop);
    assert.deepEqual(Object.keys(backdrop).sort(),['description','hotspots']);
    assert.equal(backdrop.description,'公秤员守在秤旁，勇者持着原契，魔女带着银袋。');
    const anchors = invited.view.hotspots.map(({actions,...point}) => point);
    assert.deepEqual(anchors.map(p => p.id),['road','witch-road','clinic-road','scale']);
    assert.deepEqual(backdrop.hotspots.map(p => p.id),[...anchors.map(p => p.id),'weigher']);
    assert.deepEqual(backdrop.hotspots.slice(0,-1),anchors);
    assert.equal(invited.state.report,null);
    assert.deepEqual(settled.view.actions,[]);
    const saved = JSON.stringify(settled.state);
    assert.doesNotMatch(saved,/"backdrop"/);
    const cold = engine.loadV03Save(saved);
    for (const {scene} of [invited,settled]) assert.deepEqual(engine.v04Review(cold,scene.revision),scene);
    assert.equal(JSON.stringify(cold),saved);
  }
});

test('发言人、名牌和文字可换，现场只随案件声明', () => {
  const id = 'ask-weigher';
  const script = investigationBeats[id], backdrop = investigationBackdrops[id];
  try {
    delete investigationBackdrops[id];
    assert.ok(!Object.hasOwn(act(createV04DesireRun(),id).scene,'backdrop'));
    investigationBeats[id] = [['clerk','这张单子交给我。']];
    investigationBackdrops[id] = {description:'临街窗口开着。',hotspots:[
      {id:'clerk',label:'今日值班',kind:'clerk',u:.4,v:.62},
    ]};
    const {scene} = act(createV04DesireRun(),id);
    assert.deepEqual(scene.beats,[{mode:'speech',speakerId:'clerk',speakerLabel:'柜员',text:'这张单子交给我。'}]);
    assert.deepEqual(scene.backdrop,investigationBackdrops[id]);
  } finally {
    investigationBeats[id] = script;
    investigationBackdrops[id] = backdrop;
  }
});

test('五份有效旧结案档自带交割步骤，逐档验证后原样提供报告', async () => {
  const {engine} = await loadV04DesireEngine();
  for (const saved of [s1.one,s1.two,s2.one,s2.two,s3.complete]) {
    const silver = saved.report.endingId === 'settle-one' ? '一两' : '二两';
    assert.deepEqual(saved.report.handoverSteps,['勇者展开原契','公秤员读约款',`现银${silver}上秤`,'勇者先收银再交契','自愿送返']);
    const restored = engine.loadV03Save(JSON.stringify(saved));
    assert.deepEqual(restored,saved);
    assert.deepEqual(engine.v03View(restored).report,saved.report);
    assert.equal(engine.v04Review(restored,restored.revision),null);
  }
});
