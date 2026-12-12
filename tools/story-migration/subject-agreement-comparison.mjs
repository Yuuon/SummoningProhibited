import {runCandidateComparison} from './candidate-world-comparison.mjs';

const opening=[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b']];
const closing=[['offer','agree'],['return','send']];

export const subjectAgreementMappings={
  'uprising.r05':{
    cells:'AY5:BE5',sha256:'fee92f182e2b6a12ced10be2e55803c161d1d9bbd8987efdfa3fa7fb8c9cd521',field:{beats:10},
    subjectAgreement:{id:'replacement-agreement'},materialInputs:{'do-deal':['list','account']},
    actions:[...opening,['read','do-list'],['read','do-account'],['present','do-deal'],['signSubject','do-sign'],
      ['raise','do-refusal0'],['raise','do-refusal1'],...closing],
  },
  'pursuit.r05':{
    cells:'DC5:DI5',sha256:'2c05469ca043acc82f0df7c9fb0fd3fa7e07bd36944010d6f7a1100bdd6c422e',field:{beats:9},
    subjectAgreement:{id:'departure-agreement'},
    actions:[...opening,['read','do-authority'],['ask','do-empty'],['read','do-guarantee'],['signSubject','do-sign'],
      ['raise','do-refusal0'],...closing],
  },
};

runCandidateComparison(import.meta.url,subjectAgreementMappings,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
