import {runCandidateComparison} from './candidate-world-comparison.mjs';

const opening=[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b']];
const closing=[['raise','do-refusal0'],['offer','agree'],['return','send']];

export const summoningSourceMappings={
  'cult.r06':{
    cells:'BW6:CC6',sha256:'5a2d463d8cd3ff530574a61e7fb56bb8a49ca8bb2cc08434af4585692b27ef87',
    field:{beats:10},summoningSource:'verification',
    actions:[...opening,['read','do-order'],['read','do-altar'],['cutSummoningSource','do-cut'],
      ['verifySummoningSource','do-halt'],['verifySummoningSource','do-verify'],...closing],
  },
  'cult.r11':{
    cells:'BW11:CC11',sha256:'f8359b42bd67c8cd5e619ddb2ef020fcb98721f4478321f252544e32cf1d4d6e',
    field:{beats:10},summoningSource:'protection',
    actions:[...opening,['read','do-time'],['read','do-command'],['read','do-safe'],
      ['confirmSourceProtection','do-protect'],['cutSummoningSource','do-cut'],...closing],
  },
};

runCandidateComparison(import.meta.url,summoningSourceMappings,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
