import assert from 'node:assert/strict';
import test from 'node:test';
import {buildV03Command} from '../dist/v03-adapter.mjs';
import {catalogSession} from '../dist/v04-shared-runtime-sessions.mjs';
import {choice,comparison,comparisonAvailable,fieldRows,reject,state} from './candidate-world-comparison-qa.mjs';

const output=process.env.DESPAIR_RELIEF_OUTPUT;
const offer='act_confirm_handover_hero', exit='act_repatriate_hero';
const plans={
  r04:{cells:'AI4:AO4',time:13,score:92,
    dispatch:'act_dispatch_adjutant',takeover:'act_adjutant_takeover_pass',checkpoints:[6,10],
    base:['act_inspect_returned_seat_slip','e-camp-ferry','act_rollcall_ferry','e-ferry-command',
      'act_inspect_command_stay_roster','act_dispatch_adjutant','e-command-shelter','act_rollcall_shelter','e-shelter-pass',
      'act_adjutant_takeover_pass','act_identify_hero','act_talk_hero'],
    recover:['act_ask_returned_seat','act_inspect_returned_seat_slip','e-camp-pass','e-pass-camp','e-camp-ferry',
      'e-ferry-camp','e-camp-ferry','act_rollcall_ferry','e-ferry-command','act_inspect_command_stay_roster',
      'act_inspect_evac_split_log','e-command-ferry','e-ferry-command','e-command-pass','act_identify_hero','act_talk_hero',
      'act_urge_leave_hero','act_urge_partial_hero','e-pass-command','act_dispatch_adjutant','e-command-pass',
      'e-pass-shelter','act_rollcall_shelter','e-shelter-command','e-command-pass','act_adjutant_takeover_pass'],
    padding:['e-pass-camp','e-camp-pass'],optional:'act_ask_returned_seat',
  },
  r06:{cells:'AI6:AO6',time:11,score:96,
    dispatch:'act_lead_relief_squad',takeover:'act_confirm_relief_takeover',checkpoints:[6,8],
    base:['act_inspect_bell_workorder','e-gatewright-command','act_inspect_solo_commission_stub',
      'act_issue_original_handover_order','e-command-garrison','act_lead_relief_squad','e-garrison-gatehouse',
      'act_confirm_relief_takeover','act_identify_hero','act_talk_hero'],
    recover:['act_ask_reinstalled_bell','act_inspect_bell_workorder','e-gatewright-gatehouse','e-gatehouse-gatewright',
      'e-gatewright-command','act_inspect_solo_commission_stub','act_inspect_war_handover_rule','e-command-gatewright',
      'e-gatewright-command','e-command-gatehouse','act_identify_hero','act_talk_hero','act_urge_empty_hero',
      'act_lie_truce_hero','e-gatehouse-command','act_issue_original_handover_order','e-command-gatehouse',
      'act_urge_paper_only_hero','e-gatehouse-garrison','act_lead_relief_squad','e-garrison-command',
      'e-command-garrison','e-garrison-gatehouse','act_confirm_relief_takeover'],
    padding:['e-gatehouse-gatewright','e-gatewright-gatehouse'],optional:'act_ask_reinstalled_bell',
  },
};

function pad(amount,{padding:[out,back],optional}) {
  const tail=amount%2?[out,optional,back]:[];
  return [...Array.from({length:(amount-tail.length)/2},()=>[out,back]).flat(),...tail];
}

for(const [row,plan] of Object.entries(plans)) test(`despair ${row} issued relief and on-post relief`,
  {skip:!comparisonAvailable(output)},async t=>{
    const {candidate,pack,map,id,replay,checkCoverage}=await comparison(output,`despair-${row}-comparison`);
    const {relief}=pack.world;
    const throughDispatch=plan.base.slice(0,plan.base.indexOf(plan.dispatch)+1);
    const atPost=plan.base.slice(0,plan.base.indexOf(plan.takeover));

    await t.test('fixed baseline, dispatch and takeover cold reads, all branches and directed edges',async()=>{
      assert.deepEqual([map.row,map.cells],[`despair.${row}`,plan.cells]);
      const result=await replay([...plan.base,offer,exit]);
      assert.deepEqual([result.view().elapsed,result.view().report.score],[plan.time,plan.score]);
      const [issuedAt,onPostAt]=plan.checkpoints;
      const dispatched=state(await replay(throughDispatch));
      const onPost=state(await replay([...atPost,plan.takeover]));
      assert.equal(dispatched.reliefRecords.takeover,null);
      assert.deepEqual(dispatched.reliefRecords.dispatch,{unit:relief.unit,at:relief.dispatchAt,targetId:relief.dispatcher,
        source:pack.world.facts.find(f=>f.id===relief.dispatchFact).source,revision:issuedAt});
      assert.deepEqual(onPost.reliefRecords.takeover,{unit:relief.unit,at:relief.postAt,targetId:relief.postTarget,
        source:pack.world.facts.find(f=>f.id===relief.onPostFact).source,revision:onPostAt,dispatchRevision:issuedAt});
      assert.equal(onPost.consentReceipt,null);
      const wrongStories=await replay(plan.recover.slice(0,plan.recover.indexOf(plan.dispatch)));
      assert.equal(state(wrongStories).consentReceipt,null);
      assert(state(wrongStories).evidence.some(fact=>fact.startsWith('note_refuse_')));
      const recovered=await replay([...plan.recover,offer,exit]);
      assert.equal(recovered.view().phase,'complete');
      assert(recovered.view().elapsed>result.view().elapsed);
      checkCoverage();
    });

    await t.test('only a matching dispatch from the correct site can reach the post',async()=>{
      const sent=await replay(throughDispatch);
      reject(sent,id(plan.dispatch),{targetId:relief.dispatcher,unit:relief.unit});
      reject(sent,id(plan.takeover),{targetId:relief.postTarget,unit:relief.unit});
      const arrived=await replay(atPost);
      assert.deepEqual(state(arrived).reliefRecords,state(sent).reliefRecords);
      assert(!state(arrived).evidence.includes(relief.onPostFact));
      for(const args of [{unit:'unregistered-staff'},{targetId:relief.dispatcher},{onPost:true}]) {
        reject(arrived,id(plan.takeover),args);
      }
      const unsent=await replay(atPost.filter(name=>name!==plan.dispatch));
      assert.deepEqual(fieldRows(unsent,relief.postTarget).map(row=>[row.label,row.id,row.redacted]),
        [['条件不足',undefined,true]]);
      assert(fieldRows(arrived,relief.postTarget).some(row=>row.id===id(plan.takeover)&&row.status==='execute'));
      reject(unsent,id(plan.takeover));
      const cold=await candidate.loadSave(arrived.raw);
      assert.equal(cold.raw,arrived.raw);
      const recorded=await replay([...atPost,plan.takeover]);
      reject(recorded,id(plan.takeover));
      reject(recorded,id(exit));
      const forged=JSON.parse(unsent.raw);
      forged.state.evidence.push(relief.onPostFact);
      forged.state.reliefRecords.takeover=state(recorded).reliefRecords.takeover;
      await assert.rejects(candidate.loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
      for(const fact of [relief.dispatchFact,relief.onPostFact]) {
        const fromPickup=structuredClone(pack);
        fromPickup.world.entities.find(e=>e.at===relief.dispatchAt).records=[fact];
        assert.throws(()=>catalogSession(fromPickup),TypeError);
      }
    });

    await t.test('actual requirements of the oral agreement',async()=>{
      if(row==='r04') {
        const requirements=['act_rollcall_ferry','act_rollcall_shelter',plan.takeover];
        for(let bits=0;bits<8;bits++) {
          const route=plan.base.filter(name=>{
            const index=requirements.indexOf(name);
            return index===-1||Boolean(bits&(1<<index));
          });
          const open=await replay(bits===0?[
            ...route.slice(0,route.indexOf(plan.dispatch)),'act_inspect_evac_split_log',...route.slice(route.indexOf(plan.dispatch)),
          ]:route);
          assert.equal(choice(open,id(offer)).enabled,bits===7);
          assert.equal(fieldRows(open,'hs_target_hero').some(row=>row.id===id(offer)),bits===7);
          if(bits!==7) reject(open,id(offer));
          reject(open,id(exit));
        }
      } else {
        const withoutOrder=atPost.filter(name=>name!==plan.dispatch&&name!=='act_issue_original_handover_order');
        const stopped=await replay(withoutOrder.slice(0,-1));
        assert.equal(stopped.view().position,relief.dispatchAt);
        assert.deepEqual(fieldRows(stopped,relief.dispatcher).map(row=>[row.label,row.id,row.redacted]),
          [['条件不足',undefined,true]]);
        reject(stopped,id(plan.dispatch));
        const there=await replay(withoutOrder);
        reject(there,id(plan.takeover));
        const full=await replay([...plan.base,offer,exit]);
        const forged=JSON.parse(full.raw);
        forged.state.evidence=forged.state.evidence.filter(fact=>fact!=='doc_original_handover_order');
        await assert.rejects(candidate.loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
        const orderOnly=await replay(plan.base.filter(name=>name!==plan.dispatch&&name!==plan.takeover));
        assert(state(orderOnly).evidence.includes('doc_original_handover_order'));
        reject(orderOnly,id(offer));
        reject(orderOnly,id(exit));
      }
      const {story,...bare}=pack;
      const engine=catalogSession(bare).engine;
      const cleaned=[...plan.base,offer,exit].reduce((s,name)=>{
        const view=engine.v03View(s), action=view.actions.find(a=>a.id===id(name));
        assert(action?.enabled,name);
        const result=engine.v03Dispatch(s,buildV03Command(view,action));
        assert(result.ok,name);
        return result.state;
      },engine.createV03Run(7));
      assert.deepEqual([cleaned.elapsed,cleaned.report.score],[plan.time,plan.score]);
    });

    await t.test('real deadline commits only valid last-safe-tick events',async()=>{
      const valid=await replay([...atPost,...pad(30-atPost.length,plan),plan.takeover]);
      assert.equal(valid.view().elapsed,31);
      assert.equal(state(valid).reliefRecords.takeover.revision,31);
      const expired=await replay([...atPost,...pad(31-atPost.length,plan),plan.takeover]);
      assert.equal(expired.view().elapsed,32);
      assert.equal(expired.view().phase,'failed');
      assert(state(expired).reliefRecords.dispatch);
      assert.equal(state(expired).reliefRecords.takeover,null);
      assert(!state(expired).evidence.includes(relief.onPostFact));
      assert.equal(expired.view().consentReceipt,null);
      assert.equal(expired.view().report,null);
      assert.equal(expired.review(32),null);
      reject(expired,id(exit));
      const returnAtLimit=await replay([...plan.base,...pad(30-plan.base.length,plan),offer,exit]);
      assert.equal(returnAtLimit.view().elapsed,31);
      assert.equal(returnAtLimit.view().phase,'complete');
    });
  });
