import {runCandidateComparison} from './candidate-world-comparison.mjs';
import {pledgedPropertyMappings} from './pledged-property-comparison.mjs';

// Reuse the audited prefix without changing its scope or its emitted bytes.
const {scope,...source}=pledgedPropertyMappings['lost.r05'];
export const pledgedReturnMappings={
  'lost.r05':{...source,pledgedReturn:{agreement:'agree',departure:'send'}},
};

runCandidateComparison(import.meta.url,pledgedReturnMappings,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
