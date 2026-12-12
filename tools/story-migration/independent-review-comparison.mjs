import {runCandidateComparison} from './candidate-world-comparison.mjs';
import {protectionMappings} from './witness-protection-comparison.mjs';

const prefix=protectionMappings['fall.r04'];
export const independentReviews={
  'fall.r04':{
    cells:prefix.cells,sha256:prefix.sha256,field:prefix.field,sourceAudit:true,
    witnessProtection:{...prefix.witnessProtection,review:{action:'do-judge',agreement:'agree'}},
    materialInputs:{'do-judge':['scene','voice']},
    actions:prefix.actions.map(([verb,id])=>[id==='do-judge'?'present':verb,id]),
  },
};

runCandidateComparison(import.meta.url,independentReviews,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
