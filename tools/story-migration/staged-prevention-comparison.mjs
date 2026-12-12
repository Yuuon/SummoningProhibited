import {runCandidateComparison} from './candidate-world-comparison.mjs';

const start=[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b']];
const finish=[['raise','do-refusal0'],['offer','agree'],['return','send']];

export const stagedPreventions={
  'trend.r04':{
    cells:'CU4:DA4',sha256:'4e42d3bc8b01cc970d28fbbb9f47ed0ebf5941cadab8a3a19efe871f29bd1402',
    field:{beats:9},materialInputs:{'do-stop':['risk','receipt']},
    prevention:{action:'do-stop',directInputs:['risk','receipt'],completion:'do-takeover'},
    localHandoff:{kind:'hotspot',id:'patrol-handoff',hotspot:'point-site2-3',preventionInput:'stop'},
    actions:[...start,['read','do-risk'],['read','do-receipt'],['present','do-stop'],['completeHandoff','do-takeover'],...finish],
  },
};

runCandidateComparison(import.meta.url,stagedPreventions,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
