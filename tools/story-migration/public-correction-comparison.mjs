import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const publicCorrectionMappings={
  'triumph.r09':{
    cells:'AA9:AG9',sha256:'ce5fb2f2e4fbc1a5afee52e8acf30dbe0894c58c2951466eb08e7ffe2146abf5',
    field:{beats:16},publicCorrection:true,
    actions:[
      ['ask','act_ask_roster_conflict'],['read','act_inspect_errata_handwriting'],['read','act_inspect_war_report'],
      ['read','act_inspect_field_roster'],['read','act_inspect_clinic_register'],['read','act_inspect_bereaved_verify'],
      ['read','act_inspect_eulogy_seal'],['read','act_inspect_access_ban'],['reconcilePublicRecord','act_reconcile_rosters'],
      ['publishPublicCorrection','act_publish_correction'],['verify','act_identify_hero'],['negotiate','act_talk_hero'],
      ['raise','act_urge_leave_incomplete'],['raise','act_urge_unposted_hero'],['offer','act_confirm_correction_hero'],
      ['return','act_repatriate_hero'],
    ],
  },
  'reform.r11':{
    cells:'AQ11:AW11',sha256:'6b9985274d76d88575fc9a965e696bafc2b7dffd79cc54195404789ab94f92f9',
    field:{beats:9},publicCorrection:true,
    actions:[
      ['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],['read','do-clock'],['read','do-ticket'],
      ['reconcilePublicRecord','do-hearing'],['publishPublicCorrection','do-public'],['raise','do-refusal0'],
      ['offer','agree'],['return','send'],
    ],
  },
};

runCandidateComparison(import.meta.url,publicCorrectionMappings,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
