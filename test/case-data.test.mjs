import test from 'node:test';
import assert from 'node:assert/strict';
import {createEngine} from '../dist/game.mjs';
import {collect,travel,finish,hotspot} from '../dist/case-data.mjs';
import {resolveAreaHotspots} from '../dist/layout.mjs';

const h=(id,label,x,actions)=>hotspot(id,label,label,'book',x,.55,actions);
function fixture(){
  // New IDs, proof threshold, route geometry, ending conditions, and effects. No runtime mods.
  return JSON.parse(JSON.stringify({
    name:'合成测试：灯塔的访客',start:'lantern',truth:'guest',intro:'测试工单。',
    places:{lantern:{name:'灯塔',description:'等待访问者。',image:'plaza.svg'},
      gallery:{name:'走道',description:'这里有独立器件。'}},
    people:{guest:{name:'访客',detail:'从水里出现。'},keeper:{name:'看守',detail:'住在灯塔里。'}},
    sources:{g:'访客登记',d:'计数器',p:'同意书'},
    proof:['from-register','from-device'],
    identityRule:{minSources:2,insufficient:'来源不足。'},
    evidence:{
      'from-register':{title:'登记',text:'登记记有访客。',kind:'fact',source:'g'},
      'from-device':{title:'计数器',text:'计数器记录了访客。',kind:'fact',source:'d'},
      permission:{title:'同意书',text:'访客希望等待。',kind:'claim',source:'p'},
    },
    actions:{
      lantern:[
        collect('registry','核对登记',2,'from-register'),
        travel('gallery',3),
        finish('negotiate','等待',4,'需先询问访客。','访客顺利回去。','结案。',{
          requires:{identity:true,evidence:['permission']},optimal:true,deltas:{exposure:6,relation:-3},rewards:['gauge'],
        }),
        finish('send','立即送返',5,'不用协商。','访客回去了。','结案。'),
      ],
      gallery:[
        collect('read-device','读计数器',1,'from-device'),
        collect('ask','询问意愿',2,'permission',{group:'talk',requires:{evidence:['from-device']},hideWhenLocked:true}),
        travel('lantern',1),
      ],
    },
    hotspots:{
      lantern:[h('book','桌上的登记',.20,['registry']),h('arch','连廊',.50,['go-gallery']),h('desk','结案桌',.80,['negotiate','send'])],
      gallery:[h('device','计数器',.20,['read-device']),h('guest-corner','访客',.50,['ask']),h('arch','连廊',.80,['go-lantern'])],
    },
  }));
}

test('serialized new case exercises scene visibility, proof, costs, choice gates and report entirely by data',()=>{
  const api=createEngine({fixture:fixture()});
  const act=(s,id)=>api.dispatch(s,{type:'act',id});
  const identify=(s,id)=>api.dispatch(s,{type:'identify',suspectId:'guest',evidenceId:id});
  const world=s=>resolveAreaHotspots(api.view(s)).filter(h=>!h.completed);
  let s=api.createRun(0,0,'fixture');
  assert.equal(api.view(s).area.image,'plaza.svg');
  assert.deepEqual(world(s).map(h=>h.id),['book','arch']);
  s=act(s,'registry');
  assert.equal(api.view(s).evidence[0].sourceLabel,'访客登记');
  assert.equal(identify(s,'from-register').notice,'来源不足。');
  s=act(s,'go-gallery');assert.equal(s.time,25);
  assert.deepEqual(world(s).map(h=>h.id),['device','arch']);
  assert.equal(act(s,'negotiate'),s);
  s=act(s,'read-device');
  assert.deepEqual(world(s).map(h=>h.id),['guest-corner','arch']);
  s=identify(s,'from-device'); assert.equal(s.identity,'guest');
  const withoutPermission=act(s,'go-lantern');
  assert.equal(act(withoutPermission,'negotiate'),withoutPermission);
  assert.equal(act(withoutPermission,'send').phase,'resupply');
  s=act(act(s,'ask'),'go-lantern');
  s=api.loadSave(JSON.stringify(s));
  assert.equal(world(s).find(h=>h.id==='desk').boundActions.find(a=>a.id==='negotiate').cost,4);
  s=act(s,'negotiate');
  assert.equal(s.phase,'resupply'); assert.equal(s.time,17);
  assert.equal(s.reports[0].grade,'S'); assert.equal(s.exposure,6); assert.equal(s.relation,-3);
  assert.deepEqual(s.items,['clamp','gauge']);
  const next=api.loadSave(JSON.stringify(act(s,'continue')));
  assert.ok(api.view(next).actions.some(a=>a.id==='diagnose-lift'),'standard reward flows through standard handoff');
});

test('invalid authored content is rejected instead of silently producing a blocked case',()=>{
  for(const [change,message] of [
    [c=>c.actions.lantern[0].evidence='typo',/Invalid clue action/],
    [c=>c.proof.push('permission'),/attributed fact/],
    [c=>c.identityRule.minSources=3,/Impossible.*identity rule/],
    [c=>c.actions.lantern[2].requires={},/unguarded ending/],
    [c=>c.actions.gallery[1].requires.flags=['bogus'],/invalid prerequisite/],
    [c=>c.hotspots.gallery[2].actions[0]='unknown',/unbound action/],
    [c=>c.actions.gallery[0].op='callback',/Unknown action operation/],
  ]){
    const c=fixture(); change(c);
    assert.throws(()=>createEngine({fixture:c}),message);
  }
});
