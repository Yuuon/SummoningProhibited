import {runCandidateComparison} from './candidate-world-comparison.mjs';

// Technical prefix only. No directory row, adjudication, consent or return.
export const protectionMappings={
  'fall.r04':{
    cells:'CM4:CS4',sha256:'2e76a25e1255f8807cdfe6bcc64cc4e6ccd4835781a850424e1c58fb487362e5',
    scope:'witness-protection-only',field:{beats:9},sourceAudit:true,
    witnessProtection:{protection:'do-safe',independentAccount:'do-voice',inspection:'do-scene',refusal:'do-refusal0'},
    omissions:{'do-judge':'本次仅核验安置和独立取证，未办理独立审理。'},
    actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],
      ['protectWitness','do-safe'],['read','do-voice'],['read','do-scene'],['omit','do-judge'],
      ['raise','do-refusal0'],['offer','agree'],['return','send']],
  },
};

runCandidateComparison(import.meta.url,protectionMappings,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
