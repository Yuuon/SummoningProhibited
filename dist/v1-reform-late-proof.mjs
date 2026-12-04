import {createRun,dispatchResult,MAX_TIME} from './game.mjs';
import {sameJSON} from './v03-engine.mjs';

// A reachability witness only. Its commands, including the selected identity
// evidence, are never returned to the player session or stored as history.
const identify = (suspectId,evidenceId) => ({type:'identify',suspectId,evidenceId});
const repair = ['go-control','reform-arrival','scan-echo','go-works','compare-eve',
  identify('eve','arrival'),'assist-repair'];
const returnFromFerry = ['go-store','scan-echo','go-pier','compare-shipwright',
  identify('shipwright','match'),'compromise'];

function walk(state,events) {
  for (const event of events) {
    if (!state) return null;
    const result = dispatchResult(state,typeof event === 'string' ? {type:'act',id:event} : event);
    if (!result.ok) return null;
    state = result.state;
  }
  return state;
}

export function matchesLateReformSnapshot(source) {
  if (source.phase !== 'resupply' && !(source.caseIndex === 1 && source.resupply === 'carry' &&
      (source.phase === 'complete' || source.phase === 'explore' && source.time === MAX_TIME))) return false;
  const opening = createRun(source.seed,source.wallet-source.award,source.reform);
  const earliest = walk(opening,repair);
  if (!earliest?.reports[0]) return false;
  const padding = source.reports[0]?.elapsed-earliest.reports[0].elapsed;
  if (!Number.isInteger(padding) || padding < 0 || padding >= earliest.time) return false;
  let candidate = padding ? walk(opening,[...Array(padding).fill('wait'),...repair]) : earliest;
  if (source.caseIndex === 1) candidate = walk(candidate,['continue']);
  if (source.phase === 'complete') candidate = walk(candidate,returnFromFerry);
  return sameJSON(candidate,source);
}
