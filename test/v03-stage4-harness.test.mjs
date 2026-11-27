import test from 'node:test';
import assert from 'node:assert/strict';
import {createV03Engine} from '../dist/v03-engine.mjs';
import {validPlacements,packings} from '../dist/v03-packing.mjs';
import * as legacy from '../dist/game.mjs';
import catalogue from '../dist/v03-stage3.json' with {type:'json'};
import {play} from './v03-stage2-routes.mjs';
import {commandFor} from './v03-routes.mjs';

// Test-only case. Each route must speak with the keeper. Without preserved liquid,
// the keeper identifies which feed to check on a return visit to the transfer table.
function altar(withCup) {
  const nodes = [
    {id:'X01',label:'有渗漏水痕的转运台',description:'交接记录要求保留原液。'},
    {id:'keeper',label:'祭坛保管人',description:'保管人能查补原液来源。'}
  ];
  const edges = [
    {id:'visit',from:'X01',to:'keeper',cost:1,label:'走访保管人'},
    {id:'return',from:'keeper',to:'X01',cost:1,label:'回转运台'}
  ];
  const actions = [
    {id:'fill',at:'X01',type:'use',instanceId:'cup-1',target:'liquid',fillWith:'original-liquid',grant:'sealed',label:'用杯保留原液'},
    {id:'residue',at:'X01',grant:'traces',label:'记录现场残渣'},
    {id:'ask',at:'keeper',requiresAny:['sealed','traces'],grant:'account',label:'询问保管人原液来源'},
    {id:'check-feed',at:'X01',requires:['traces','account'],grant:'feed',label:'依证词查补源头'},
    {id:'file',at:'keeper',requires:['account'],requiresAny:['sealed','feed'],grant:'verified',label:'核对来源并记录'}
  ].map(a=>({...a,cost:1}));
  const evidence = actions.map(a=>({id:a.grant,kind:'fact',source:a.at,label:a.label}));
  const items = catalogue.items.filter(i=>['cup-1','strip-1'].includes(i.instanceId));
  const hotspots = Object.fromEntries(nodes.map(n=>[n.id,[{id:n.id+'-desk',label:n.label,mode:'visible',u:0.5,v:0.5,
    actions:[...actions.filter(a=>a.at===n.id),...edges.filter(e=>e.from===n.id)].map(a=>a.id)}]]));
  return createV03Engine({id:'altar-test',configId:'T10',profile:'fixture',start:'X01',settlement:'keeper',
    nodes,hotspots,actions,edges,evidence,timeLimit:16,parTime:6,
    scoringPolicy:{id:'v03-base-time',base:{optimal:90,other:70},pointsPerUnit:2},
    inventory:{items,initial:withCup?['cup-1','strip-1']:['strip-1'],discardable:[],
      tools:[{instanceId:'cup-1',protocol:'preserve-liquid',removeWhenEmpty:false}],
      targets:[{at:'X01',id:'liquid',label:'未干的原液',protocol:'preserve-liquid'}],endpoints:[]}});
}

test('T10 | X01 preserves liquid inside the original 2×2, validates custody by replay and still needs the keeper',()=>{
  const engine = altar(true);
  const start = engine.createV03Run();
  const original = structuredClone(start);
  const cmd = commandFor(engine.v03View(start),'fill');
  assert.equal(engine.v03Dispatch(start,{...cmd,args:{...cmd.args,targetId:'dry'}}).state,start);
  const filled = engine.v03Dispatch(start,cmd);
  assert.ok(filled.ok);
  assert.deepEqual(start,original);
  const items = filled.view.box.items;
  const cup = items.find(i=>i.itemId==='I05');
  assert.equal(cup.contents,'original-liquid');
  assert.equal(cup.width*cup.height,4);
  assert.deepEqual(items.map(({contents,...rest})=>rest),engine.v03View(start).box.items);
  assert.ok(validPlacements(items,items));
  assert.equal(packings([...items,catalogue.items.find(i=>i.itemId==='I03')]).next().done,true);
  assert.equal(engine.v03Dispatch(filled.state,cmd).state,filled.state);
  assert.equal(engine.v03Dispatch(filled.state,{...cmd,revision:filled.state.revision}).state,filled.state);
  assert.deepEqual(engine.loadV03Save(JSON.stringify(filled.state)),filled.state);
  assert.equal(engine.loadV03Save({...filled.state,items:start.items}),null);
  const here = play(filled.state,['visit'],engine);
  assert.equal(engine.v03View(here).actions.find(a=>a.id==='file').enabled,false);
  const short = play(here,['ask','file'],engine);

  const bare = altar(false);
  const begin = bare.createV03Run();
  assert.ok(!bare.v03View(begin).actions.some(a=>a.id==='fill'));
  assert.equal(bare.v03Dispatch(begin,cmd).state,begin);
  const witness = play(begin,['residue','visit','ask'],bare);
  assert.equal(bare.v03View(witness).actions.find(a=>a.id==='file').enabled,false);
  const long = play(witness,['return','check-feed','visit','file'],bare);
  assert.ok(short.elapsed<long.elapsed);
  for (const [e,s] of [[engine,short],[bare,long]]) {
    assert.ok(s.evidence.includes('verified'));
    assert.deepEqual(e.v03View(s).identity,{confirmed:false,verifiedSources:[]});
    assert.deepEqual(e.loadV03Save(JSON.stringify(s)),s);
  }
});

test('Clock and Ferry | borrowed cabinet, cup and strip have no local binding along both original solutions',()=>{
  // Carry a separate, physically valid box through the real hosts. Native saves accept
  // their own inventory catalogue only. Never register a foreign target in either host.
  for(const bulky of ['cabinet-1','cup-1']) {
    const pieces=catalogue.items.filter(i=>[bulky,'strip-1'].includes(i.instanceId));
    const layout=packings(pieces).next().value;
    const box=pieces.map(i=>({...i,...layout.find(p=>p.instanceId===i.instanceId),usesLeft:i.maxUses}));
    const before=structuredClone(box);
    let state=legacy.createRun(0);
    const events=['go-tower','scan-echo','go-square','compare-miya',
      {type:'identify',suspectId:'miya',evidenceId:'match'},'compromise','continue','go-store','scan-echo','go-pier',
      'compare-shipwright',{type:'identify',suspectId:'shipwright',evidenceId:'match'},'compromise'];
    for(const event of events) {
      // Give the host its chance to match foreign IDs while deriving actual local actions.
      // The synthetic projection never reaches the legacy save loader or its exchange UI.
      const projected=state.phase==='explore'?{...state,items:[...state.items,...box.map(i=>i.itemId)]}:state;
      const view=legacy.view(projected);
      assert.deepEqual(view.actions,legacy.view(state).actions);
      for(const i of box) {
        const toolTargets=view.actions.filter(a=>a.itemId===i.itemId || a.meta.tools.includes(i.label));
        assert.deepEqual(toolTargets,[]);
        for (const a of view.actions.filter(a=>a.itemId)) {
          const wrong={type:'use',actionId:a.id,args:{instanceId:i.instanceId,targetId:a.target}};
          assert.equal(legacy.dispatch(projected,wrong),projected);
        }
      }
      const next=legacy.dispatch(state,typeof event==='string'?{type:'act',id:event}:event);
      assert.notEqual(next,state);
      state=legacy.loadSave(JSON.stringify(next));
      assert.ok(state);
    }
    assert.equal(state.phase,'complete');
    assert.deepEqual(state.reports.map(r=>r.grade),['A','A']);
    assert.deepEqual(box,before);
  }
});
