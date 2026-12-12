import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const accountabilityMappings={
  'outsider.r11':{
    cells:'S11:Y11',sha256:'951a88850c9c63e16dbda0ac592ab689987eeae2774245ea99da108566541bd2',
    field:{beats:10},publicDisclosure:'materials',
    accountability:{mode:'endorsed-revocation',inputs:['do-fake','do-audit'],action:'do-strip',followup:'do-receipt'},
    actions:[
      ['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],
      ['read','do-fake'],['read','do-audit'],['publishDisclosure','do-strip'],['followPublicDisclosure','do-receipt'],
      ['raise','do-refusal0'],['raise','do-refusal1'],['offer','agree'],['return','send'],
    ],
  },
};

runCandidateComparison(import.meta.url,accountabilityMappings,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
