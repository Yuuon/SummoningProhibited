import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const separateHandoffs={
  'uprising.r04':{
    cells:'AY4:BE4',sha256:'477be41bcbe2c920d9269f4cc1c5556fa36d71623e7b6a2c9d75bbfbdb005c85',field:{beats:10},
    localHandoff:{kind:'hotspot',id:'rescue-handoff',hotspot:'point-site1-4',completionAt:'site1',
      evidenceInputs:['trap','receive']},
    actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],
      ['read','do-hospital'],['read','do-road'],['read','do-trap'],['read','do-receive'],
      ['completeHandoff','do-rescue'],['raise','do-refusal0'],['offer','agree'],['return','send']],
  },
};

runCandidateComparison(import.meta.url,separateHandoffs,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
