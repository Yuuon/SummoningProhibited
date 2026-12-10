import {runCandidateComparison} from './candidate-world-comparison.mjs';

runCandidateComparison(import.meta.url,{
  'outsider.r05':{
    cells:'S5:Y5',sha256:'b8e60ab7e4cad9f33d396797f253dfc118bb66b3c3448c6e637e7b1a9329d04d',
    transfer:{id:'private-summoning-payout',source:'ducal-bond',
      allocation:{warrant:'doc_portable_payout_warrant',assets:['silver','red-gold']}},
    actions:[['talk','act_ask_forger_seals'],['observe','act_inspect_twin_seals'],['observe','act_inspect_ducal_workorder'],
      ['talk','act_ask_registrar_denial'],['check','act_compare_seal_samples'],['observe','act_inspect_private_summon'],
      ['observe','act_inspect_payout_warrant'],['observe','act_inspect_portable_bullion_rule'],['transfer','act_witness_portable_payout'],
      ['verify','act_identify_hero'],['negotiate','act_talk_hero'],['raise','act_empty_promise_urge_hero'],
      ['raise','act_partial_proof_urge_hero'],['offer','act_confirm_settlement_hero'],['return','act_repatriate_hero']],
  },
});
