import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const publicDisclosureMappings={
  'outsider.r12':{
    cells:'S12:Y12',sha256:'022ee3fffc9dfebc9b3524d5fd59ef3bbebd289eb6c64717618ca632901a82af',
    field:{beats:10},publicDisclosure:'materials',
    actions:[
      ['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],
      ['read','do-first'],['read','do-second'],['publishDisclosure','do-public'],['followPublicDisclosure','do-choice'],
      ['raise','do-refusal0'],['raise','do-refusal1'],['offer','agree'],['return','send'],
    ],
  },
  'cult.r12':{
    cells:'BW12:CC12',sha256:'27d870c5009f098334eb89f1d0748de3e9372a0f97430732b4b6018aab5bea4b',
    field:{beats:9},publicDisclosure:'materials',
    actions:[
      ['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],
      ['read','do-proof'],['read','do-channel'],['publishDisclosure','do-speak'],['followPublicDisclosure','do-exit'],
      ['raise','do-refusal0'],['offer','agree'],['return','send'],
    ],
  },
  'triumph.r11':{
    cells:'AA11:AG11',sha256:'e07982a1769bcf16171e237622f3812888dafe6ba08b6c21e2f432d9cac7f409',
    field:{beats:9},publicDisclosure:'hearing',
    actions:[
      ['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],
      ['read','do-order'],['read','do-witness'],['preparePublicDisclosure','do-match'],['publishDisclosure','do-hearing'],
      ['raise','do-refusal0'],['offer','agree'],['return','send'],
    ],
  },
};

runCandidateComparison(import.meta.url,publicDisclosureMappings,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
