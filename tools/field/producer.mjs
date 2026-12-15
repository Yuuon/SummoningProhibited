import {createHash} from 'node:crypto';
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const sorted = value => Array.isArray(value) ? value.map(sorted) : object(value)
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key,sorted(value[key])])) : value;
export const json = value => JSON.stringify(sorted(value),null,2)+'\n';
export const digest = value => sha256(json(value));

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
