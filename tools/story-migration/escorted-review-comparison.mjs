import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const escortedReviews={
  'despair.r08':{
    cells:'AI8:AO8',sha256:'05c5df54ec8f0efa35538ffb61ac1afda964319e66133080865402d9c7f8f6dc',
    field:{beats:10},sourceAudit:true,
    localHandoff:{kind:'subject',id:'group-evacuation',hotspot:'subject',
      reviewBasis:{inputs:['guide','mark'],conclusion:'do-verify',
        escort:{actor:'point-site0-3',invite:'do-guide',requiredAt:'do-verify',completion:'group-evacuation'}}},
    actions:[
      ['read','do-official'],['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],
      ['read','do-mark'],['read','do-guide'],['read','do-verify'],['completeHandoff','do-evacuate'],
      ['raise','do-refusal0'],['offer','agree'],['return','send'],
    ],
  },
};

runCandidateComparison(import.meta.url,escortedReviews,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
