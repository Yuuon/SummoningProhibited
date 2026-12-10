import {runCandidateComparison} from './candidate-world-comparison.mjs';

runCandidateComparison(import.meta.url,{
  'despair.r04':{
    cells:'AI4:AO4',sha256:'d7c926b454a7a2f64bb742f967c2b1678604176a815a31e541c1b2d6b9f6e6b6',
    relief:{unit:'relief-adjutant'},
    actions:[['talk','act_ask_returned_seat'],['observe','act_inspect_returned_seat_slip'],['talk','act_rollcall_ferry'],
      ['observe','act_inspect_command_stay_roster'],['observe','act_inspect_evac_split_log'],['dispatch','act_dispatch_adjutant'],
      ['talk','act_rollcall_shelter'],['takeover','act_adjutant_takeover_pass'],['verify','act_identify_hero'],
      ['negotiate','act_talk_hero'],['raise','act_urge_leave_hero'],['raise','act_urge_partial_hero'],
      ['offer','act_confirm_handover_hero'],['return','act_repatriate_hero']],
  },
  'despair.r06':{
    cells:'AI6:AO6',sha256:'85b9db37032bb5965f14ef9088bbbcb0793c226071bf7feb6d78b111538714d0',
    relief:{unit:'relief-squad'},
    actions:[['talk','act_ask_reinstalled_bell'],['observe','act_inspect_bell_workorder'],
      ['observe','act_inspect_solo_commission_stub'],['observe','act_inspect_war_handover_rule'],
      ['talk','act_issue_original_handover_order'],['dispatch','act_lead_relief_squad'],['takeover','act_confirm_relief_takeover'],
      ['verify','act_identify_hero'],['negotiate','act_talk_hero'],['raise','act_urge_empty_hero'],['raise','act_lie_truce_hero'],
      ['raise','act_urge_paper_only_hero'],['offer','act_confirm_handover_hero'],['return','act_repatriate_hero']],
  },
});
