import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const trendR05Mappings={
  'trend.r05':{
    cells:'CU5:DA5',sha256:'41d717619a8fe27bf05628f54ca74387a042a53a27c0b4061ec7ec1f5d72a3e4',
    field:{beats:11},
    obligation:{action:'do-exit',relationId:'trend-r05-dispute',scope:'agreement'},
    contractSettlement:{action:'do-paid',contract:'do-books',benefit:'do-money',shortfall:'do-empty'},
    agreementEffects:{
      agree:{kind:'settlement',sourceAction:'do-paid',resultFact:'paid'},
      accept:{kind:'releaseObligation',sourceAction:'do-exit',resultFact:'exit'},
    },
    actions:[
      ['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],['read','do-books'],
      ['read','do-money'],['settleObligation','do-paid'],['read','do-empty'],['releaseObligation','do-exit'],
      ['raise','do-refusal0'],['offer','agree'],['offer','accept'],['return','send'],
    ],
  },
};

runCandidateComparison(import.meta.url,trendR05Mappings,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
