import {runCandidateComparison} from './candidate-world-comparison.mjs';

const ledgerSha256='499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469';

export const instanceAndRecovery={
  'royal-mandate.r08':{
    cells:'C8:I8',sha256:'272d94c99ea75c516e7960cb05cd82826552a973d9dcd8ad21d8299ff138f36b',field:{beats:9},
    itemUse:{action:'do-origin',instanceId:'foreign',requires:['private'],excludes:['refusal0']},
    actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],
      ['read','do-truth'],['read','do-private'],['use','do-origin'],['present','do-trust'],
      ['raise','do-refusal0'],['offer','agree'],['return','send']],
    materialInputs:{'do-trust':['origin','truth']},
  },
  'war.r10':{
    cells:'K10:Q10',sha256:'6ec7b9037719c2fa88ab72b4344fa95ada1a4e40592063eed3cfc36db43dd209',field:{beats:11},
    itemUse:{action:'do-cloak',instanceId:'verify',requires:[],excludes:['refusal0','refusal1']},
    actions:[['read','do-intelligence'],['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],
      ['use','do-cloak'],['read','do-plot'],['present','do-proof'],['clearPassage','do-escape'],
      ['raise','do-refusal0'],['raise','do-refusal1'],['offer','agree'],['return','send']],
    materialInputs:{'do-proof':['cloak','plot']},
    passage:{id:'dual-blockade-passage',compared:'proof',
      blockers:[{id:'royal-blockade',participant:'royal-forces'},{id:'mage-blockade',participant:'chief-mage'}]},
  },
  'royal-mandate.r11':{
    cells:'C11:I11',sha256:'a42668400835a6915769b9a71173fda0fb3be23fff1c07d30d6f9947f6d0d533',field:{beats:9},
    actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],
      ['read','do-servant'],['read','do-home'],['present','do-reason'],['ask','do-release'],
      ['raise','do-refusal0'],['offer','agree'],['return','send']],
    materialInputs:{'do-reason':['servant','home']},
    followup:{comparison:'do-reason',action:'do-release',offer:'agree'},
  },
};

runCandidateComparison(import.meta.url,instanceAndRecovery,{ledgerSha256});
