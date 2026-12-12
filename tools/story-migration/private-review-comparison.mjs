import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const privateReviews={
  'trend.r08':{
    cells:'CU8:DA8',sha256:'f53749f57aa5471c97168768810825c9570db38569109a893b754760f550f569',
    field:{beats:9},sourceAudit:true,
    materialInputs:{'do-check':['id-a','id-b','copy']},
    identityMaterials:{'do-check':['id-a','id-b']},
    privateReview:{comparison:'do-check',disposal:'do-destroy',agreement:'agree',refusal:'do-refusal0'},
    actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],
      ['read','do-private'],['read','do-copy'],['present','do-check'],['destroyReviewRecord','do-destroy'],
      ['raise','do-refusal0'],['offer','agree'],['return','send']],
  },
};

runCandidateComparison(import.meta.url,privateReviews,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
