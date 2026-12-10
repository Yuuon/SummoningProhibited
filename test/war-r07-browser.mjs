import assert from 'node:assert/strict';
import {auditComparisons} from './four-regular-browser.mjs';
import {pinnedConsumers} from './four-regular-pins.mjs';
import {plans} from './war-r07-routes.mjs';
import {json} from '../tools/story-migration/producer.mjs';

const [output,playwright]=process.argv.slice(2);
assert(output&&playwright,'Usage: war-r07-browser.mjs OUTPUT PLAYWRIGHT_MODULE');
const result=await auditComparisons(output,playwright,{
  candidateScope:true,
  loadConsumers:()=>pinnedConsumers({worldRef:process.env.WAR_WORLD_COMMIT??null}),
  scenarios:()=>[['doctor',plans.doctor],['relocation',plans.relocation]],
});
assert.equal(result.completed,2);
process.stdout.write(json(result));
