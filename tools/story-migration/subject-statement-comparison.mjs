import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const subjectStatements={
  'uprising.r12':{
    cells:'AY12:BE12',sha256:'cb74a6626bdc6e7c5cb842dae9fbc85d0b3b38aa43ef125059fde34c8e7ba1de',
    field:{beats:9},publicDisclosure:'subject-statement',
    actions:[
      ['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],
      ['read','do-wire'],['read','do-promise'],['preparePublicDisclosure','do-connect'],['publishDisclosure','do-public'],
      ['raise','do-refusal0'],['offer','agree'],['return','send'],
    ],
  },
};

runCandidateComparison(import.meta.url,subjectStatements,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
