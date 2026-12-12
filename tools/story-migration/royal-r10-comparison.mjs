import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const royalR10Mappings={
  'royal-mandate.r10':{
    cells:'C10:I10',sha256:'cf2b39c60a248ccdda59eca0445dd9ac4bfa62e582d37fc4d52eaba940647cc1',
    field:{beats:9},fieldClaims:['do-fake'],
    agreementActions:{agree:['do-truth','do-safe'],accept:['do-fake','do-safe']},
    actions:[
      ['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],['read','do-truth'],
      ['ask','do-fake'],['read','do-safe'],['raise','do-refusal0'],['offer','agree'],['offer','accept'],['return','send'],
    ],
  },
};

runCandidateComparison(import.meta.url,royalR10Mappings,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
