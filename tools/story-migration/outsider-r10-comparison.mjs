import {runCandidateComparison} from './candidate-world-comparison.mjs';

const ledgerSha256='499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469';

runCandidateComparison(import.meta.url,{
  'outsider.r10':{
    cells:'S10:Y10',sha256:'a21c4daaeec9e7db3e92fc2bbc67ae91e0eb77e842153a540122d2d9b2a03807',
    field:{beats:10},
    actions:[['read','do-paper'],['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],
      ['read','do-cross'],['read','do-meet'],['read','do-backup'],['present','do-window'],
      ['raise','do-refusal0'],['offer','agree'],['return','send']],
    materialInputs:{'do-window':['cross','meet','backup']},
  },
},{ledgerSha256});
