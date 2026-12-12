import {runCandidateComparison} from './candidate-world-comparison.mjs';
import {siteTrialMappings} from './site-trial-comparison.mjs';

// Preserve the fixed preview package and add only the original two closing actions.
const {scope,...source}=siteTrialMappings['desire.r10'];
export const siteReturnMappings={
  'desire.r10':{...source,fieldTrial:{...source.fieldTrial,settlement:{agreement:'agree',departure:'send'}}},
};

runCandidateComparison(import.meta.url,siteReturnMappings,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
