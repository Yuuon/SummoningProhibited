import {runCandidateComparison} from './candidate-world-comparison.mjs';
import {deliveryMappings} from './allocation-delivery-comparison.mjs';

// Keep the technical sample pinned. Both agreements share the original voluntary return.
const {scope,...source}=deliveryMappings['despair.r05'];
export const allocationReturnMappings={
  'despair.r05':{...source,delivery:{...source.delivery,returnAction:'act_repatriate_hero'}},
};

runCandidateComparison(import.meta.url,allocationReturnMappings,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
