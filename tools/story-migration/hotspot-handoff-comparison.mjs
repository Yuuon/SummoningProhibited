import {runCandidateComparison} from './candidate-world-comparison.mjs';

const opening=[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b']];
const closing=[['raise','do-refusal0'],['offer','agree'],['return','send']];

export const hotspotHandoffs={
  'pursuit.r06':{
    cells:'DC6:DI6',sha256:'90c5d416e3edab74967c83afcfba96171dd2f158422a7a5a5579446f11d6471d',field:{beats:8},
    localHandoff:{kind:'hotspot',id:'protection-handoff',hotspot:'point-site1-3',evidenceInputs:['person','proof']},
    actions:[...opening,['read','do-proof'],['read','do-person'],['completeHandoff','do-transfer'],...closing],
  },
  'despair.r12':{
    cells:'AI12:AO12',sha256:'08e5e068cf5c8e715f65a45ec3233afcca798b5ebf93ed515e2b9d13bfd3db30',field:{beats:8},
    localHandoff:{kind:'hotspot',id:'transport-handoff',hotspot:'point-site1-3',evidenceInputs:['survey','capacity']},
    actions:[...opening,['read','do-survey'],['read','do-capacity'],['completeHandoff','do-receive'],...closing],
  },
};

runCandidateComparison(import.meta.url,hotspotHandoffs,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
