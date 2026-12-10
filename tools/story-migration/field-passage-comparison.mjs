import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const fieldPassages={
  'triumph.r10':{
    cells:'AA10:AG10',sha256:'aa5c32defed56eba300958a3f2f94d7ee3e1f414e82172248366ccc714b46336',field:{beats:8},
    passage:{id:'side-passage',fieldChecks:['do-side','do-window'],
      blockers:[{id:'escort-obstruction',participant:'escort-guards'}]},
    actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],['read','do-window'],
      ['read','do-side'],['clearPassage','do-leave'],['raise','do-refusal0'],['offer','agree'],['return','send']],
  },
  'uprising.r10':{
    cells:'AY10:BE10',sha256:'fd8fdbeb1f5c476a8800c5552d9253c7d94d3ce9d9a68d75cdc8e7a90710f1eb',field:{beats:9},
    passage:{id:'alternate-passage',fieldChecks:['do-main','do-backup','do-sign'],
      blockers:[{id:'corporate-obstruction',participant:'corporation'},{id:'gang-obstruction',participant:'gang'}]},
    actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],['read','do-main'],
      ['read','do-backup'],['read','do-sign'],['clearPassage','do-escape'],['raise','do-refusal0'],['offer','agree'],['return','send']],
  },
};

runCandidateComparison(import.meta.url,fieldPassages,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
