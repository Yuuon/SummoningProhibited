import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const accountabilityMappings={
  'desire.r11':{
    cells:'BO11:BU11',sha256:'f0d6b24fe86d64e8e55f883141462396b9631b250a38858f96abd8ba6e4b9bc0',
    field:{beats:10},materialInputs:{'do-compare':['original','chain']},
    obligation:{relationId:'desire-r11-dispute',action:'do-cancel',scope:'agreement'},
    accountability:{mode:'issuer-after-release',inputs:['do-original','do-chain'],
      comparison:'do-compare',release:'do-cancel',action:'do-audit'},
    actions:[
      ['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],
      ['read','do-original'],['read','do-chain'],['present','do-compare'],['releaseObligation','do-cancel'],
      ['holdIssuer','do-audit'],['raise','do-refusal0'],['offer','agree'],['return','send'],
    ],
  },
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
