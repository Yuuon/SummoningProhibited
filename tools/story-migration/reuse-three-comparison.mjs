import {runCandidateComparison} from './candidate-world-comparison.mjs';

const opening=[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b']];
const closing=[['raise','do-refusal0'],['offer','agree'],['return','send']];

export const reuseThree={
  'lost.r08':{
    cells:'BG8:BM8',sha256:'fb1fa158a4f23b649d4cb964af11ce49d21b84cb4898957c08e29aad80d2f601',field:{beats:7},
    materialInputs:{'do-private':['sealed','id-a','id-b']},
    actions:[...opening,['read','do-sealed'],['present','do-private'],...closing],
  },
  'desire.r08':{
    cells:'BO8:BU8',sha256:'97deb71df4ba250c45d98a5de2be09b99219087056dc187a607a6259120a774a',field:{beats:9},
    materialInputs:{'do-verify':['detail','resonance']},
    actions:[...opening,['read','do-detail'],['read','do-resonance'],['read','do-private'],['present','do-verify'],...closing],
  },
  'lost.r10':{
    cells:'BG10:BM10',sha256:'e1cb28195cc1772985b3d0b90c6262352f039f0b21d1381129879d646e6584be',field:{beats:9},
    actions:[...opening,['read','do-safe'],['read','do-window'],['read','do-abort'],['read','do-survey'],...closing],
  },
};

runCandidateComparison(import.meta.url,reuseThree,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
