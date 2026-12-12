import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const linkedSignatures={
  'triumph.r04':{
    cells:'AA4:AG4',sha256:'825ea97502a074aa40cb2452ca0543740251e992681cd2fa4359f4a928bc9994',
    field:{beats:14},sourceAudit:true,
    undertaking:{id:'allocation-handover',subjectOfTransfer:'allocated-supplies',
      priorSignature:{action:'act_complete_kin_signoff',beat:0},
      completion:{action:'act_execute_clinic_handover',beat:1}},
    actions:[['ask','act_ask_cloth_delay'],['read','act_inspect_army_seal'],['read','act_inspect_shortage_list'],
      ['read','act_inspect_modest_merit'],['read','act_inspect_allotment_ledger'],['sign','act_complete_kin_signoff'],
      ['read','act_inspect_withheld_copy'],['sign','act_execute_clinic_handover'],['verify','act_identify_hero'],
      ['negotiate','act_talk_hero'],['raise','act_urge_leave_hero'],['raise','act_incite_accountability_hero'],
      ['offer','act_confirm_handover_hero'],['return','act_repatriate_hero']],
  },
};

runCandidateComparison(import.meta.url,linkedSignatures,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
