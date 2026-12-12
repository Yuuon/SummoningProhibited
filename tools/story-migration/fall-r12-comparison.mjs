import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const fallR12Mappings={
  'fall.r12':{
    cells:'CM12:CS12',sha256:'64fd25af204f1ba71a7b6d3cc18ab35f8c4b0146a0f0c1c7736a229101aa88be',
    field:{beats:12},publicDisclosure:'filed',
    actions:[
      ['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],
      ['read','do-draft'],['ask','do-statement'],['read','do-proof'],['fileDisclosureDossier','do-file'],
      ['verifyDossierHearing','do-hearing'],['publishDossier','do-public'],['raise','do-refusal0'],
      ['offer','agree'],['offer','accept'],['return','send'],
    ],
  },
};

runCandidateComparison(import.meta.url,fallR12Mappings,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
