import {runCandidateComparison} from './candidate-world-comparison.mjs';

// The technical prefix deliberately leaves both downstream actions unavailable.
export const pledgedPropertyMappings={
  'lost.r05':{
    cells:'BG5:BM5',sha256:'a4ea3cd77a942382aec4c99a167572ead6065ca269a23d00166c43fbed1bb4a0',
    scope:'pledged-property-only',field:{beats:10},sourceAudit:true,
    pledgedProperty:{origin:'do-stall',promise:'do-promise',signature:'do-signed',
      redemption:'do-redeem',restoration:'do-restored',refusal:'do-refusal0'},
    actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-stall'],
      ['read','do-id-b'],['ask','do-promise'],['sign','do-signed'],['redeemPledge','do-redeem'],
      ['restoreProperty','do-restored'],['raise','do-refusal0'],['offer','agree'],['return','send']],
  },
};

runCandidateComparison(import.meta.url,pledgedPropertyMappings,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
