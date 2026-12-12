import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const initialAssociations={
  'pursuit.r12':{
    cells:'DC12:DI12',sha256:'f352d85f103caa4cfe8ad2cb8b4c8d85faadf0913e902d24c6a72e5ad3f77091',field:{beats:8},
    actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],
      ['releaseObligation','do-clean'],['read','do-neutral'],['present','do-check'],
      ['raise','do-refusal0'],['offer','agree'],['return','send']],
    obligation:{action:'do-clean',relationId:'pursuit-r12-dispute',scope:'mistaken-association',
      initialBinding:true,verifiedBy:'do-check'},
    materialInputs:{'do-check':['clean','neutral']},
  },
};

runCandidateComparison(import.meta.url,initialAssociations,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
