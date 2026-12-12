import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const ledgerSha256='499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469';
export const fourRegularComparisons={
  'triumph.r08':{
    cells:'AA8:AG8',sha256:'acf62c1d54d052b577fdfd735078448b8bdc23ad8b4af63b63241546d5c579af',
    field:{beats:14},sourceAudit:true,
    undertaking:{id:'insider-handover',subjectOfTransfer:'private-handover'},
    actions:[['talk','act_inquire_decoy_cortege'],['observe','act_inspect_dual_contracts'],
      ['observe','act_inspect_secret_detour'],['observe','act_inspect_postwar_registry'],
      ['observe','act_retrieve_neutral_token'],['sign','act_question_fake_insider'],
      ['observe','act_inspect_discarded_invite'],['verify','act_identify_envoy'],['negotiate','act_talk_envoy'],
      ['raise','act_urge_investiture'],['raise','act_retell_south_avenue'],['raise','act_retell_north_postroad'],
      ['offer','act_retell_west_watergate'],['return','act_repatriate_envoy']],
  },
  'pursuit.r07':{
    cells:'DC7:DI7',sha256:'734a73435c33a298205a1572481cc8febd9825906ab45a1158ae101560ad61b8',
    field:{beats:9},
    handlers:{
      'do-id-b':{id:'lao-zhou',at:'site1',target:'point-site1-2'},
      'do-guarantor':{id:'lao-zhou',at:'site1',target:'point-site1-2'},
      'do-filter':{id:'independent-intermediary',at:'site0',target:'point-site0-3'},
    },
    materialInputs:{'do-avoid':['filter','guarantor']},
    actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],['read','do-guarantor'],
      ['read','do-record'],['read','do-filter'],['present','do-avoid'],['raise','do-refusal0'],['offer','agree'],['return','send']],
  },
  'trend.r09':{
    cells:'CU9:DA9',sha256:'fa5cb7acdb4d5cfc681c71b7bbd42ea04d7618d19d33abed0b2fd2d2295ce0e6',
    field:{beats:9},materialInputs:{'do-cross':['id-a','id-b','typo']},identityMaterials:{'do-cross':['id-a','id-b']},
    followup:{comparison:'do-cross',action:'do-warn',offer:'agree'},
    actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],['read','do-first'],
      ['read','do-typo'],['present','do-cross'],['ask','do-warn'],['raise','do-refusal0'],['offer','agree'],['return','send']],
  },
  'royal-mandate.r12':{
    cells:'C12:I12',sha256:'b3c727f7ae88fc3dc30b50ea8cd135a039f2006da1360bc860b2bb3582925474',
    field:{beats:9},sourceAudit:true,version:2,
    itemUse:{action:'do-id-b',instanceId:'stone',requires:[],excludes:[]},fieldClaims:['do-fake'],
    actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['use','do-id-b'],['read','do-front'],['read','do-truth'],
      ['ask','do-fake'],['ask','do-abandon'],['raise','do-refusal0'],['offer','agree'],['return','send']],
  },
};

runCandidateComparison(import.meta.url,fourRegularComparisons,{ledgerSha256});
