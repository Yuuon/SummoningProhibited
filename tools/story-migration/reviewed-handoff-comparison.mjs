import {runCandidateComparison} from './candidate-world-comparison.mjs';

const opening=[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b']];
const closing=[['raise','do-refusal0'],['offer','agree'],['return','send']];

export const reviewedHandoffs={
  'despair.r10':{
    cells:'AI10:AO10',sha256:'0acb99abeab68cedbdb1e2f3cee52c9aedcb400b690caaca1be9d22c49345220',
    field:{beats:9},sourceAudit:true,
    localHandoff:{kind:'subject',id:'post-handoff',hotspot:'subject',
      reviewBasis:{inputs:['main','reserve'],conclusion:'do-signal'}},
    actions:[...opening,['read','do-main'],['read','do-reserve'],['read','do-signal'],['completeHandoff','do-handoff'],...closing],
  },
  'reform.r09':{
    cells:'AQ9:AW9',sha256:'cead77cea16b45feb5cd55681404bd8fdd35f59a7da15f4dc27cd3e76b73edae',
    field:{beats:10},sourceAudit:true,
    localHandoff:{kind:'hotspot',id:'rules-handoff',hotspot:'point-site2-4',
      reviewBasis:{inputs:['curve','fault'],conclusion:'do-retest'}},
    actions:[['read','do-report'],...opening,['read','do-curve'],['read','do-fault'],['read','do-retest'],
      ['completeHandoff','do-rules'],...closing],
  },
};

runCandidateComparison(import.meta.url,reviewedHandoffs,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
