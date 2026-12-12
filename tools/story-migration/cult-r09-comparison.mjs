import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const cultR09Mappings={
  'cult.r09':{
    cells:'BW9:CC9',sha256:'072908f2420ba2d4ec712a23ed4da3b46f9690f52fabaac810c6b570abd61e78',
    field:{beats:9},
    materialInputs:{'do-period':['purge','witness']},
    actions:[
      ['read','do-hearsay'],['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],
      ['read','do-purge'],['read','do-witness'],['present','do-period'],['raise','do-refusal0'],
      ['offer','agree'],['return','send'],
    ],
  },
};

runCandidateComparison(import.meta.url,cultR09Mappings,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
