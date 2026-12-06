import {prototypeRuntime as field,filedClockView} from './v1-clock-case.mjs';
import {provePrototypeCheckpoint} from './v1-prototype-checkpoint.mjs';
import {ferryCrossingPack,ferryHandoff} from './v1-ferry-crossing.mjs';
import {createHandoffContinuation} from './v1-handoff-continuation.mjs';
import {investigationWording} from './v1-journal.mjs';
import {parseSnapshot} from './v1-save-json.mjs';

export {prototypeSourceKey} from './v1-clock-case.mjs';

const validOpeningWallet = n => Number.isSafeInteger(n) && n >= 0 && n <= Number.MAX_SAFE_INTEGER-8;

function createV03Run(seed=0,wallet=0) {
  const openingWallet = validOpeningWallet(wallet) ? wallet : 0;
  return {...field.createV03Run(seed),openingWallet,wallet:openingWallet};
}

// The opening balance is an input to this new expedition. Field commands
// never pay out. Only the two-case settlement may publish a changed balance.
function restoreFirst(value) {
  if (!value || !validOpeningWallet(value.openingWallet) || value.wallet !== value.openingWallet) return null;
  const {openingWallet,wallet,checkpoint,...native} = value;
  if (Object.hasOwn(value,'checkpoint')) {
    const proof = provePrototypeCheckpoint(checkpoint);
    if (!proof.opening || proof.opening.seed !== native.seed || proof.opening.wallet !== openingWallet) return null;
  }
  const first = field.loadV03Save(native);
  return first && {...first,openingWallet,wallet,...(checkpoint ? {checkpoint:{...checkpoint}} : {})};
}

function fieldStatus(first,archive) {
  if (archive) {
    const {health,rng,guard,fights,exposure,relation} = archive;
    return {health,rng,guard,fights,exposure,relation};
  }
  const {health,rng,enemyHealth,starts} = first.encounter;
  return {health,rng,guard:enemyHealth,fights:starts,...first.counters};
}

function convert(checkpoint) {
  const proof = provePrototypeCheckpoint(checkpoint);
  if (!proof.opening) return proof;
  const state = {...createV03Run(proof.opening.seed,proof.opening.wallet),checkpoint:{...checkpoint}};
  return {ok:true,state,raw:JSON.stringify(state)};
}

const readTarget = raw => typeof raw === 'string' ? parseSnapshot(raw) : {ok:true,value:raw};
const expedition = createHandoffContinuation({
  convert,restore:restoreFirst,advance:field.v03Dispatch,
  reviewField(s) {
    const {openingWallet,wallet,checkpoint,...native} = s;
    return field.reviewField(native);
  },view:field.v03View,fieldStatus,archivedView:filedClockView,
},ferryHandoff,ferryCrossingPack,investigationWording.expired,readTarget);

// Both layouts start here. Import is a separate, source-bound operation.
export const prototypeExpeditionRuntime = {
  createV03Run,loadV03Save:expedition.load,v03Dispatch:expedition.advance,v03View:expedition.view,review:expedition.review,reviewField:expedition.reviewField,
  convert:expedition.convert,
};
