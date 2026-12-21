import test from 'node:test';
import assert from 'node:assert/strict';
import {renderedSceneObjects} from '../../dist/scene-gl.mjs';
import {findSpeakerAnchor,isCharacterHotspot} from '../../dist/v04-investigation-ui.mjs';
import {adaptV03View} from '../../dist/v03-adapter.mjs';
import {prototypeRuntime} from '../../dist/v1-clock-case.mjs';
import {compileSource} from './compile-source.mjs';
import draft from './market-deed.source.json' with {type:'json'};

const frame={x:0,y:0,w:800,h:500};
const objects=view=>renderedSceneObjects(frame,view,null);

test('人物锚点需要明确元数据，身份只在类型判定后用于绑定',()=>{
  for(const id of ['stranger','road','ledger-door','playback-exit-east','desk-road']) {
    const point={id,label:'同名',x:10,y:20,w:50,h:80};
    const beat={speakerId:id,speakerLabel:point.label};
    assert.equal(findSpeakerAnchor([point],beat),null);
    for(const metadata of [{kind:'clerk'},{spriteKind:'guard'},{dialogue:true},{portraitKind:'worker'}]) {
      assert.equal(findSpeakerAnchor([{...point,...metadata}],beat)?.hotspotId,id);
    }
    for(const block of [{mode:'hidden'},{rendered:false},{kind:'door'},{kind:'exit'},
      {spriteKind:'ledger'},{kind:'scale'},{actions:[{v03Type:'travel'}]}]) {
      assert.equal(isCharacterHotspot({...point,dialogue:true,...block}),false);
    }
  }
});

test('旧布局由 liveOnly 限定，借用同名 ID 的无动作热点仍可显示',()=>{
  for(const id of ['register-board','register-desk','transfer-note','other']) {
    const point={id,label:'记录',kind:'clerk',mode:'visible',actions:['read'],u:.5,v:.5};
    const view={phase:'explore',isV03:true,authoredHotspots:[point],actions:[]};
    assert.equal(objects(view)[0].id,id);
    point.liveOnly=true;
    assert.equal(objects(view).length,0);
    view.actions.push({id:'read'});
    assert.equal(objects(view)[0].id,id);
  }
  // The legacy scene lists both layouts together; only the live record should be drawn.
  const office=actions=>objects({phase:'explore',area:{id:'office'},actions}).map(p=>p.id);
  assert.deepEqual(office([]),['square-door']);
  assert.deepEqual(office([{id:'inspect-note'}]),['square-door','transfer-note']);
  assert.deepEqual(office([{id:'inspect-register'}]),['square-door','register-desk']);
  for(const seed of [0,1]) {
    let state=prototypeRuntime.createV03Run(seed);
    const ids=()=>objects(adaptV03View(prototypeRuntime.v03View(state))).map(h=>h.id);
    assert.equal(ids().includes('register-board'),seed===1);
    const action=prototypeRuntime.v03View(state).actions.find(a=>a.id==='travel-square-office');
    const result=prototypeRuntime.v03Dispatch(state,{revision:state.revision,type:action.type,actionId:action.id,args:action.args});
    assert.ok(result.ok);
    state=result.state;
    assert.equal(ids().includes('register-desk'),seed===0);
    assert.equal(ids().includes('transfer-note'),seed===1);
  }
});

test('生产与装载共用的校验拒绝现场与回放中的错误元数据',()=>{
  for(const [key,value] of [['kind',42],['portraitKind',' '],['dialogue','false'],['liveOnly',1]]) {
    for(const playback of [false,true]) {
      const sample=structuredClone(draft);
      const points=playback?Object.values(sample.investigation.investigationBackdrops)[0].hotspots:
        sample.scene.hotspots.broker;
      points[0][key]=value;
      assert.throws(()=>compileSource(sample),new RegExp('Invalid '+key+': '));
    }
  }
});
