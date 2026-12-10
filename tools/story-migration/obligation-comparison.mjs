import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const obligationMappings={
  'desire.r06':{
    cells:'BO6:BU6',sha256:'703936f17684398aa231b4dd3e4cc5daa7e44616018cec3e4c75421c702ce899',field:{beats:10},
    actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],['read','do-terms'],
      ['read','do-empty'],['read','do-witness'],['present','do-breach'],['releaseObligation','do-cancel'],
      ['raise','do-refusal0'],['offer','agree'],['return','send']],
    materialInputs:{'do-breach':['terms','empty','witness']},
    obligation:{action:'do-cancel',relationId:'witch-original-contract',scope:'agreement'},
  },
  'desire.r09':{
    cells:'BO9:BU9',sha256:'3d65da712d55523535e877636ece597c07a3d37aaffe20d35b7e0c8f0773df63',field:{beats:9},
    actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],['read','do-delivery'],
      ['read','do-guest'],['present','do-match'],['releaseObligation','do-break'],['raise','do-refusal0'],['offer','agree'],['return','send']],
    materialInputs:{'do-match':['delivery','guest']},
    obligation:{action:'do-break',relationId:'same-name-local-misattribution',scope:'mistaken-association'},
  },
  'desire.r12':{
    cells:'BO12:BU12',sha256:'b9c9c5c453fbe9dc8b197d1f7b0ecf2fe8827cece2f1ade679bacaf91a0af9c8',field:{beats:9},
    actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],['read','do-notice'],
      ['ask','do-name'],['read','do-proof'],['releaseObligation','do-cancel'],['raise','do-refusal0'],['offer','agree'],['return','send']],
    obligation:{action:'do-cancel',relationId:'subject-prior-contract',scope:'agreement'},
  },
};

export const partialObligationMappings={
  'desire.r11':{
    cells:'BO11:BU11',sha256:'f0d6b24fe86d64e8e55f883141462396b9631b250a38858f96abd8ba6e4b9bc0',field:{beats:10},
    actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],['read','do-original'],
      ['read','do-chain'],['present','do-compare'],['releaseObligation','do-cancel'],['omit','do-audit'],
      ['raise','do-refusal0'],['offer','agree'],['return','send']],
    materialInputs:{'do-compare':['original','chain']},
    obligation:{action:'do-cancel',relationId:'issuer-original-contract',scope:'agreement'},
    partial:{action:'do-audit',resultFact:'audit',reason:'问责执行者、处置方式与回执尚无可执行契约'},
  },
};

runCandidateComparison(import.meta.url,process.argv[4]==='--partial'?partialObligationMappings:obligationMappings);
