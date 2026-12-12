import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const verifiedReliefs={
  'outsider.r06':{
    cells:'S6:Y6',sha256:'c322d709988d123f736d93d38bffc988f4d76288965395bbbc8edcbc69afd85c',
    field:{beats:16},relief:{unit:'original-witness',verification:{
      operation:'release-obligation',speaker:'onsite-witness',
      inputs:['act_inspect_initial_oath','act_inspect_capital_preorder'],
      checks:['act_verify_oath_order_mismatch'],
      dispatch:'act_arrange_witness_attendance',onsite:'act_complete_onsite_witness',
      offer:'act_witness_resolve_oath_hero',
    }},
    actions:[
      ['ask','act_ask_unclaimed_horse'],
      ['read','act_inspect_dispatch_slip'],
      ['read','act_inspect_ceremony_register'],
      ['read','act_inspect_initial_oath'],
      ['read','act_inspect_capital_preorder'],
      ['reviewRecords','act_verify_oath_order_mismatch'],
      ['read','act_inspect_witness_statement'],
      ['dispatch','act_arrange_witness_attendance'],
      ['takeover','act_complete_onsite_witness'],
      ['verify','act_identify_hero'],
      ['negotiate','act_talk_hero'],
      ['raise','act_accuse_duke_motive_hero'],
      ['raise','act_present_order_without_witness_hero'],
      ['raise','act_present_written_witness_only_hero'],
      ['offer','act_witness_resolve_oath_hero'],
      ['return','act_repatriate_hero'],
    ],
  },
};

runCandidateComparison(import.meta.url,verifiedReliefs,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
