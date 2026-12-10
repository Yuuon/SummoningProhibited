import {createHash} from 'node:crypto';
import {createFixedCaseConsumer as createConsumer} from './consumer-core.mjs';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

export function createFixedCaseConsumer({manifest,readPack}) {
  return createConsumer({manifest,readPack,sha256});
}
