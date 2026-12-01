import {pathToFileURL} from 'node:url';
import {createV04DesireRun as start, v04DesireView as view, v04DesireDispatch as dispatch} from '../dist/v04-desire.mjs';
import {buildV03Command} from '../dist/v03-adapter.mjs';
import {adaptV04DesireView} from '../dist/v04-route.mjs';

export const ledgerTrail = ['market-witch','ask-witch','witch-broker','read-ledger'];
export const locateHolder = [...ledgerTrail,'trace-ticket','broker-market'];
export const identifyHolder = ['show-contract','compare-archive','read-wrist','market-clinic','check-clinic',
  'clinic-market','confirm-identity'];
export const initialOffer = [...locateHolder,...identifyHolder,'invite-parties','hear-offer'];
export const revisedOffer = [...initialOffer,'market-broker','verify-receipt','check-seal','broker-market',
  'invite-parties','agree-price'];
export const firstRoute = [...revisedOffer,'settle-two','return-hero'];

export function step(state,id) {
  const raw = view(state);
  const ui = adaptV04DesireView(raw);
  const action = ui.actions.find(a => a.id === id);
  if (!action || action.disabled || !ui.authoredHotspots.some(p => p.actions.includes(id))) {
    throw new Error('无可用现场动作 '+id+' @ '+state.position);
  }
  const command = buildV03Command(raw,action);
  const result = dispatch(state,command);
  if (!result.ok) throw new Error(id+'：'+result.reason.text);
  return {...result,command};
}

export function play(ids, state = start()) {
  const steps = ids.map(id => {
    const result = step(state,id);
    state = result.state;
    return result;
  });
  return {state,steps};
}

export function sharedSamples() {
  const {steps} = play(firstRoute);
  return {version:1,samples:[
    ['ledger-open','read-ledger'],['price-agreed','agree-price'],['exchange-pending-return','settle-two'],
  ].map(([id,actionId]) => {
    const {view,scene} = steps.find(step => step.command.actionId === actionId);
    return {id,view,scene};
  })};
}

const ticketTrail = ['ask-witch','read-ledger','trace-ticket'];
function searchKey(s, trail) {
  return JSON.stringify([trail,s.firstEntrance,s.position,[...s.evidence].sort(),s.confirmed,s.escort,
    s.attendance,s.confrontation.offerId,Boolean(s.confrontation.exchange)]);
}

export function solveEmptyHanded() {
  const initial = start();
  const {timeLimit} = view(initial);
  const buckets = Array.from({length:timeLimit},() => []);
  buckets[0].push([initial,0]);
  const best = new Map([[searchKey(initial,0),0]]);
  const found = new Map();
  function record(key,state) {
    if (!found.has(key) || state.elapsed < found.get(key).elapsed) found.set(key,state);
  }
  for (const [elapsed,entries] of buckets.entries()) {
    for (const [state,trail] of entries) {
      if (best.get(searchKey(state,trail)) !== elapsed) continue;
      const snapshot = view(state);
      for (const action of snapshot.actions.filter(a => a.enabled && a.type !== 'pickup')) {
        const {ok,state:next} = dispatch(state,buildV03Command(snapshot,action));
        if (!ok) throw new Error('求解器收到拒绝 '+action.id);
        const index = next.firstEntrance === 'B' && action.id === ticketTrail[trail] ? trail+1 : trail;
        if (next.report) {
          record(next.firstEntrance+'/'+next.report.endingId,next);
          if (index === ticketTrail.length) record('B-追票/'+next.report.endingId,next);
        } else if (next.phase === 'explore') {
          const key = searchKey(next,index);
          if (next.elapsed >= (best.get(key) ?? Infinity)) continue;
          best.set(key,next.elapsed);
          buckets[next.elapsed].push([next,index]);
        }
      }
    }
  }
  return [...found].map(([key,state]) => {
    const rerun = play(state.history).state;
    if (rerun.elapsed !== state.elapsed || rerun.report?.endingId !== state.report.endingId) throw new Error('最短路不能重放');
    return {key,elapsed:state.elapsed,score:state.report.breakdown.total,actions:state.history};
  });
}

function travelRecord(ids) {
  const {state,steps} = play(ids);
  return {
    elapsed:state.elapsed, report:state.report, paper:state.items[0]?.usesLeft ?? null,
    steps:steps.map(({command,state,view}) => ({id:command.actionId,revision:state.revision,elapsed:state.elapsed,
      position:state.position,stage:view.confrontation.phase,silverReceived:state.silverReceived,
      contractHolder:state.contractHolder,returned:state.returned,report:!!state.report})),
  };
}

export function cameraComparison() {
  // Check the same seal on the first visit in all three variants so only receipt verification differs.
  const arrival = [...ledgerTrail,'trace-ticket','check-seal'];
  const preOffer = ['broker-market',...identifyHolder,'invite-parties','hear-offer'];
  const final = ['agree-price','settle-two','return-hero'];
  const record = mode => {
    const shots = mode === 'empty' ? [] : ['shoot-ledger'];
    const opening = mode === 'empty' ? [] : ['equip-camera'];
    const identity = mode === 'both' ? ['broker-market','show-contract','shoot-contract',...preOffer.slice(2)] : preOffer;
    const verification = mode === 'empty' ? ['market-broker','verify-receipt','broker-market','invite-parties'] : ['show-ledger-photo'];
    return travelRecord([...opening,...arrival,...shots,...identity,...verification,...final]);
  };
  return Object.fromEntries(['empty','ledger','both'].map(mode => [mode,record(mode)]));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify({route:travelRecord(firstRoute),minima:solveEmptyHanded(),camera:cameraComparison()},null,2));
}
