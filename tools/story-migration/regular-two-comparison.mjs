import {runCandidateComparison} from './candidate-world-comparison.mjs';

const mappings={
  'uprising.r08':{
    cells:'AY8:BE8',sha256:'0c29112afad2d8d70c929c231440a322019c36a5ff711c35b1299c45f70ab5d3',
    field:{beats:9},materialInputs:{'do-verify':['chip','trap']},
    actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],['read','do-chip'],
      ['read','do-trap'],['read','do-quiet'],['present','do-verify'],['raise','do-refusal0'],['offer','agree'],['return','send']],
  },
  'triumph.r05':{
    cells:'AA5:AG5',sha256:'2ee19d866b14f48d5e3ec6d15be5a36a011fae27a27737de0cd93eeb512ecb68',
    transfer:{id:'spoils-redemption',source:'military-depot',
      allocation:{warrant:'doc_spoils_registry',assets:['redeemed-portable-receipt']}},
    actions:[['talk','act_ask_scrip_inquiry'],['observe','act_inspect_scrip_number'],['observe','act_inspect_spoils_registry'],
      ['observe','act_inspect_portable_rule'],['observe','act_inspect_custody_slip'],['observe','act_inspect_fief_ban'],
      ['observe','act_inspect_fair_table'],['transfer','act_settle_hero_spoils_trade'],['verify','act_identify_hero'],
      ['negotiate','act_talk_hero'],['raise','act_hide_limit_urge_hero'],['raise','act_lowball_press_hero'],
      ['offer','act_confirm_trade_hero'],['return','act_repatriate_hero']],
  },
};

runCandidateComparison(import.meta.url,mappings);
