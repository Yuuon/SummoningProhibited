import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const allocationMappings={
  'despair.r05':{
    cells:'AI5:AO5',sha256:'a2356a8feab891bee020ec9acd4ad952fba4465cb28b70045bacd5105984ba70',
    scope:'allocation-only',field:{beats:19},sourceAudit:true,
    allocation:{
      dispatch:['act_dispatch_spot_bounty','reg-depot','hs_depot_quartermaster','depot-quartermaster',
        'rec_spot_bounty_dispatched','depot-quartermaster-dispatch'],
      preserve:['act_verify_non_refugee_seat','reg-berth','hs_berth_allocator','berth-allocator',
        'state_non_refugee_seat_tag','berth-non-refugee-tag'],
      approve:['act_divert_refugee_seat','reg-berth','hs_berth_allocator','berth-allocator',
        'rec_seat_diversion_order','berth-diversion-order'],
      inspect:['act_verify_spot_bounty_walkway','reg-walkway','hs_walkway_handover_post','walkway-warden',
        'state_spot_bounty_verified','walkway-spot-verification'],
      divert:['act_execute_seat_diversion_walkway','reg-walkway','hs_walkway_handover_post','walkway-warden',
        'state_seat_diverted_stranded','walkway-seat-diversion'],
    },
    actions:[
      ['ask','act_ask_empty_voucher'],['read','act_inspect_empty_voucher_stub'],
      ['read','act_inspect_bounty_transcript'],['read','act_inspect_shortage_ledger'],
      ['read','act_inspect_depot_reserve_log'],['ask','act_ask_depot_spot_procedure'],
      ['allocate','act_dispatch_spot_bounty'],['ask','act_ask_berth_roster'],
      ['allocate','act_verify_non_refugee_seat'],['allocate','act_divert_refugee_seat'],
      ['allocate','act_verify_spot_bounty_walkway'],['allocate','act_execute_seat_diversion_walkway'],
      ['verify','act_identify_hero'],['negotiate','act_talk_hero'],
      ['raise','act_persuade_empty_iou'],['raise','act_persuade_partial_hero'],
      ['offer','act_handover_spot_preserve_seats'],['offer','act_deal_diverted_seat_hero'],['return','act_repatriate_hero'],
    ],
  },
};
runCandidateComparison(import.meta.url,allocationMappings,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
