import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const protectedReviews={
  'outsider.r04':{
    cells:'S4:Y4',sha256:'7a9aef07ebdd8b431c261df0f23bb1548615f55bf574d6299b4724447ece7d67',
    field:{beats:17},sourceAudit:true,
    protectedReview:{
      materials:[{fact:'doc_family_detention_roster',source:'verification-roster-desk'},
        {fact:'doc_gate_defense_dispatch',source:'gate-dispatch-desk'}],
      release:{action:'act_lift_family_detention',source:'muster-detention-guards',beat:1},
      confirmation:{action:'act_confirm_families_evacuated',source:'muster-safe-exit-post',beat:0},
      confrontation:{action:'act_expose_fake_dispatch',source:'muster-minister-confront',beat:2},
      agreement:'act_agree_hero',
    },
    actions:[['ask','act_ask_cloak_colors'],['read','act_inspect_tailor_order'],['read','act_inspect_gate_register'],
      ['read','act_inspect_gate_dispatch'],['ask','act_ask_verification_pretext'],['read','act_inspect_detention_roster'],
      ['liftDetention','act_lift_family_detention'],['confirmEvacuation','act_confirm_families_evacuated'],
      ['raise','act_block_minister_first'],['confrontOrder','act_expose_fake_dispatch'],['verify','act_identify_hero'],
      ['negotiate','act_talk_hero'],['raise','act_urge_hero_missing_proof'],['raise','act_urge_hero_only_dispatch'],
      ['raise','act_urge_hero_only_roster'],['offer','act_agree_hero'],['return','act_repatriate_hero']],
  },
};

runCandidateComparison(import.meta.url,protectedReviews,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
