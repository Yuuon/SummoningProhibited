import {runCandidateComparison} from './candidate-world-comparison.mjs';

const opening=[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b']];
const closing=[['raise','do-refusal0'],['offer','agree'],['return','send']];

export const returnMaterialChecks={
  'outsider.r08':{
    cells:'S8:Y8',sha256:'d6340ec257c17dda897a54140b3ea4b8eb1ddb4442fb39d14d483a0c57bcffa4',field:{beats:9},
    materialInputs:{'do-secret':['private','page'],'do-origin':['id-b']},
    actions:[...opening,['read','do-page'],['read','do-private'],['present','do-secret'],['present','do-origin'],...closing],
  },
  'fall.r10':{
    cells:'CM10:CS10',sha256:'cf2d586b2be6a0e9595ef17642514832118000cbbcad6b5ccc51b4a1d648fdbb',field:{beats:9},
    materialInputs:{'do-safe':['route','receive']},
    actions:[...opening,['read','do-patrol'],['read','do-route'],['read','do-receive'],['present','do-safe'],...closing],
  },
};

runCandidateComparison(import.meta.url,returnMaterialChecks,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
