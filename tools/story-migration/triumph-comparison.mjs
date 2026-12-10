import {runCandidateComparison} from './candidate-world-comparison.mjs';
export {compileCandidateComparison as compileTriumphComparison} from './candidate-world-comparison.mjs';

const mappings={
  'triumph.r06':{
    cells:'AA6:AG6',sha256:'fb383f4e140f75417aba9d1cba6061bffdb08d4a493805ce8799416a63642b3b',
    undertaking:{id:'banner-custody',subjectOfTransfer:'repaired-banner'},
    actions:[['talk','act_ask_unclaimed_banner'],['observe','act_inspect_repair_crest'],
      ['observe','act_inspect_banner_receipt'],['observe','act_inspect_war_end'],['observe','act_inspect_demob_roster'],
      ['observe','act_inspect_oath_expiry'],['observe','act_inspect_ceremonial_draft'],['sign','act_witness_flag_return'],
      ['verify','act_identify_hero'],['negotiate','act_talk_hero'],['raise','act_urge_leave_hero'],
      ['raise','act_show_draft_hero'],['offer','act_confirm_handover_hero'],['return','act_repatriate_hero']],
  },
  'triumph.r07':{
    cells:'AA7:AG7',sha256:'9132df2d904536a3c607f98fc07a01c0b219a8b5dd23d75e489d360bc12edb84',
    undertaking:{id:'roster-custody',subjectOfTransfer:'roster-and-promises'},
    actions:[['talk','act_ask_ceremonial_proxy'],['observe','act_inspect_proxy_register'],['raise','act_urge_public_leave'],
      ['observe','act_inspect_veteran_imprint'],['observe','act_inspect_fallen_roster'],['sign','act_arrange_roster_handover'],
      ['observe','act_inspect_parting_draft'],['verify','act_identify_captain'],['negotiate','act_talk_captain'],
      ['raise','act_persuade_without_handover'],['offer','act_present_handover_captain'],['return','act_repatriate_captain']],
  },
};

runCandidateComparison(import.meta.url,mappings);
