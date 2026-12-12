import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const subjectTestimonies={
  'fall.r08':{
    cells:'CM8:CS8',sha256:'ae1ca998e6dcd3e0b59f95ec934ff905011026808115b252aea00d0f09854708',
    field:{beats:10},sourceAudit:true,
    materialInputs:{'do-private':['power','chain','secret']},
    subjectTestimony:{comparison:'do-private',action:'do-court',agreement:'agree',refusal:'do-refusal0'},
    actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],
      ['read','do-power'],['read','do-chain'],['read','do-secret'],['present','do-private'],
      ['giveTestimony','do-court'],['raise','do-refusal0'],['offer','agree'],['return','send']],
  },
};

runCandidateComparison(import.meta.url,subjectTestimonies,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
