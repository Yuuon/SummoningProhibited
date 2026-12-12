import {runCandidateComparison} from './candidate-world-comparison.mjs';

const opening=[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b']];
const closing=[['raise','do-refusal0'],['offer','agree'],['return','send']];
export const fieldTrials={
  'lost.r06':{
    cells:'BG6:BM6',sha256:'770444f2a9a59190c28ef8007e9e9e01210cff1fac1c4e95fbe2963f6444561f',
    field:{beats:8},materialInputs:{'do-show':['decay']},
    fieldTrial:{id:'return-demo',operation:'return-preview',comparison:'do-show',action:'do-demo'},
    actions:[...opening,['read','do-decay'],['present','do-show'],['runTrial','do-demo'],...closing],
  },
  'lost.r09':{
    cells:'BG9:BM9',sha256:'708573e515a9c589df58f167aea0c00a0be752b1110aebe1b169768682f300db',
    field:{beats:9},materialInputs:{'do-cross':['id-a','id-b']},
    fieldTrial:{id:'sample-test',operation:'reversible-comparison',comparison:'do-cross',action:'do-trial',
      sample:'do-piece',recovery:'do-recover'},
    actions:[...opening,['present','do-cross'],['read','do-piece'],['runTrial','do-trial'],['recoverTrial','do-recover'],...closing],
  },
};

runCandidateComparison(import.meta.url,fieldTrials,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
