import assert from 'node:assert/strict';
import test from 'node:test';
import {choice,comparison,comparisonAvailable,fieldRows,reject,state} from './candidate-world-comparison-qa.mjs';

const output=process.env.ROYAL_R04_OUTPUT;
const core=['act_check_buckle','act_ask_caravan','e-lower-court','act_read_ledger','act_inspect_survey',
  'e-court-lower','e-lower-yard','act_identify_hero','act_talk_hero'];
const offer='act_persuade_hero', exit='act_repatriate_hero';

test('royal R04 fixed JSON direct proof and separate persuasion', {skip:!comparisonAvailable(output)},async t=>{
  const qa=await comparison(output,'royal-mandate-justice-comparison');
  const {id,replay,pack,map}=qa;

  await t.test('source pointers and complete route coverage, including court questioning',async()=>{
    assert.deepEqual([map.row,map.cells],['royal-mandate.r04','C4:I4']);
    assert.deepEqual(map.draftDifferences.fields.map(({draft,comparison})=>[draft,comparison]),[[false,true],[1,0]]);
    const finished=await replay([...core,offer,exit]);
    assert.deepEqual([finished.view().elapsed,finished.view().report.score],[10,90]);
    await replay(['act_hear_rumor','e-lower-court','act_meet_guard','e-court-lower','e-lower-yard','e-yard-lower']);
    qa.checkCoverage();
  });

  await t.test('both proof sources, target, opening and four distinct persuasion material sets',async()=>{
    assert.deepEqual(pack.world.identityProof,['ledger','buckle']);
    assert.equal(pack.world.facts.find(fact=>fact.id==='calm').kind,'fact');
    const lone=await replay(['act_check_buckle','e-lower-yard']);
    reject(lone,id('act_identify_hero'));
    const proven=await replay(core.slice(0,-2));
    reject(proven,id('act_identify_hero'),{targetId:'hs_guard_post'});
    reject(proven,id('act_identify_hero'),{evidenceIds:['ledger','ledger']});
    reject(proven,id('act_talk_hero'));
    for(const bits of [0,1,2,3]) {
      const route=core.filter(action=>(action!=='act_ask_caravan'||bits&1)&&(action!=='act_inspect_survey'||bits&2));
      const open=await replay(route);
      assert.equal(choice(open,id(offer)).enabled,bits===3);
      const row=fieldRows(open,'hs_target_hero').find(row=>row.status!=='review');
      assert.deepEqual([row.id,row.status,row.redacted],bits===3?[id(offer),'execute',undefined]:[undefined,'locked',true]);
      assert.equal(state(open).consentReceipt,null);
      if(bits<3) reject(open,id(offer));
      reject(open,id(exit));
    }
  });

  await t.test('real clock permits a last-safe-tick acceptance and rejects an exhausting acceptance',async()=>{
    const loops=Array.from({length:5},()=>['e-yard-lower','e-lower-yard']).flat();
    const safe=await replay([...core,...loops.slice(2),'e-yard-lower','act_hear_rumor','e-lower-yard',offer,exit]);
    assert.equal(safe.view().elapsed,21);
    assert.equal(safe.view().phase,'complete');
    const expired=await replay([...core,...loops,'e-yard-lower','e-lower-yard',offer]);
    assert.equal(expired.view().elapsed,22);
    assert.equal(expired.view().phase,'failed');
    assert.equal(state(expired).consentReceipt,null);
    assert.equal(expired.view().report,null);
    reject(expired,id(exit));
  });
});
