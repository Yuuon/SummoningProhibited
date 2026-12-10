import assert from 'node:assert/strict';
import test from 'node:test';
import {choice,comparison,comparisonAvailable,reject,state} from './candidate-world-comparison-qa.mjs';

const output=process.env.OUTSIDER_R05_OUTPUT;
const payout='act_witness_portable_payout', offer='act_confirm_settlement_hero', exit='act_repatriate_hero';
const ready=['act_inspect_ducal_workorder','act_inspect_twin_seals','e-forger-registry','act_ask_registrar_denial',
  'act_compare_seal_samples','e-registry-protocol','act_inspect_private_summon','act_inspect_payout_warrant','e-protocol-forger'];
const identify=['act_identify_hero','act_talk_hero'];
const delayed=['act_inspect_ducal_workorder','act_inspect_twin_seals','e-forger-protocol','act_inspect_private_summon',
  'act_inspect_payout_warrant','e-protocol-forger',...identify,'act_empty_promise_urge_hero','act_partial_proof_urge_hero',
  'e-forger-registry','act_ask_registrar_denial','act_compare_seal_samples','e-registry-forger'];

test('outsider R05 actual allocation, separate acceptance and single voluntary return',
  {skip:!comparisonAvailable(output)},async()=>{
    const {replay,pack,id,checkCoverage,candidate}=await comparison(output,'outsider-r05-comparison');
    const paid=await replay([...ready,payout]);
    const {transaction,consentReceipt,inventory}=state(paid);
    assert.equal(paid.view().elapsed,10);
    assert.deepEqual(transaction.payment,{kind:'allocation',warrant:'doc_portable_payout_warrant',assets:['silver','red-gold']});
    assert.deepEqual(inventory,{});
    assert.equal(consentReceipt,null);
    reject(paid,id(offer));
    reject(paid,id(payout));
    reject(paid,id(exit));
    const first=await replay([...ready,payout,...identify,offer,exit]);
    const retry=await replay([...delayed,payout,offer,exit]);
    assert.deepEqual([first.view().elapsed,first.view().report.score,retry.view().elapsed,retry.view().report.score],[13,90,16,84]);
    await replay(['act_ask_forger_seals','e-forger-protocol','act_inspect_portable_bullion_rule','e-protocol-registry']);
    checkCoverage();
    const noMoney=await replay([...ready,...identify]);
    reject(noMoney,id(offer));
    reject(noMoney,id(payout),{recipientId:pack.world.transfer.handler});
    const forged=JSON.parse(noMoney.raw);
    forged.state.evidence.push(pack.world.transfer.receipt);
    forged.state.transaction=transaction;
    await assert.rejects(candidate.loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
    for(const missing of ['act_ask_registrar_denial','act_compare_seal_samples','act_inspect_private_summon','act_inspect_payout_warrant']) {
      const run=await replay(ready.filter(step=>step!==missing));
      assert.equal(choice(run,id(payout)).enabled,false);
      reject(run,id(payout));
    }
    const prep=[...ready,...Array.from({length:9},()=>['e-forger-registry','e-registry-forger']).flat()];
    const expired=await replay([...prep,payout]);
    assert.equal(expired.view().elapsed,28);
    assert.equal(expired.view().phase,'failed');
    assert.equal(state(expired).transaction,null);
  });
