import {pathToFileURL} from 'node:url';
import {createV04DesireRun, v04DesireDispatch, v04DesireView} from '../dist/v04-desire.mjs';
import {adaptV04DesireView} from '../dist/v04-route.mjs';
import {buildV03Command} from '../dist/v03-adapter.mjs';

export const findHero = ['market-broker','ask-clerk','broker-lodging'];
export const inspectHero = ['show-contract','compare-archive','read-wrist'];
export const verifyIdentity = ['lodging-clinic','check-clinic','clinic-lodging','confirm-identity'];
export const convene = ['lodging-clinic','clinic-market','invite-parties'];
export const regular = [...findHero,...inspectHero,...verifyIdentity,...convene,'settle-one'];
export const investigate = ['market-broker','ask-clerk','read-ledger','check-seal','broker-lodging',
  ...inspectHero,...verifyIdentity,'lodging-broker','verify-receipt','broker-lodging','agree-price'];
export const optimal = [...investigate,...convene,'settle-two'];

// Replay through the same adapter and command builder as the WebGL client.
export function replay(ids, initial = createV04DesireRun()) {
  let state = initial;
  const steps = [];
  for (const id of ids) {
    const raw = v04DesireView(state);
    const ui = adaptV04DesireView(raw);
    const action = ui.actions.find(a => a.id === id);
    if (!action || !ui.authoredHotspots.some(p => p.actions.includes(id))) throw new Error('无场景动作 '+id);
    const command = buildV03Command(raw,action);
    const result = v04DesireDispatch(state,command);
    if (!result.ok) throw new Error(id+'：'+result.reason.text);
    state = result.state;
    steps.push({command, label:action.label, position:state.position, cost:action.cost, elapsed:state.elapsed});
  }
  return {state,steps};
}

// Progress through the authored B investigation is a search dimension, not a gameplay gate.
// This also measures the shorter trips that take the B exit and switch to A's direct inquiry.
const ticketTrail = ['ask-witch','read-ledger','trace-ticket'];

function searchKey(s, trailIndex) {
  return JSON.stringify([s.firstEntrance,trailIndex,s.position,[...s.evidence].sort(),
    s.confirmed,s.escort,s.attendance,s.contractHolder]);
}

function remember(endings, state) {
  const key = state.firstEntrance + '/' + state.report.endingId;
  if (state.elapsed < (endings.get(key)?.elapsed ?? Infinity)) endings.set(key,state);
}

// Dijkstra with integer travel and interaction costs. In each bucket, an earlier arrival with
// the same gates, entrance and trail progress dominates. Every successor is a public command.
export function shortestRoutes() {
  const start = createV04DesireRun();
  const {timeLimit} = v04DesireView(start);
  const buckets = Array.from({length:timeLimit+1},() => []);
  buckets[0].push({state:start,trailIndex:0});
  const best = new Map([[searchKey(start,0),0]]);
  const endings = new Map();
  const ticketEndings = new Map();
  for (const [elapsed,states] of buckets.entries()) {
    for (const {state,trailIndex} of states) {
      if (best.get(searchKey(state,trailIndex)) !== elapsed) continue;
      for (const a of v04DesireView(state).actions.filter(a => a.enabled)) {
        const cmd = {revision:state.revision, type:a.type, actionId:a.id, args:a.args};
        const r = v04DesireDispatch(state,cmd);
        if (!r.ok) throw new Error(r.reason.text);
        const next = r.state;
        const index = next.firstEntrance === 'B' && a.id === ticketTrail[trailIndex] ? trailIndex+1 : trailIndex;
        if (next.report) {
          remember(endings,next);
          if (index === ticketTrail.length) remember(ticketEndings,next);
        } else if (next.phase === 'explore') {
          const key = searchKey(next,index);
          if (next.elapsed >= (best.get(key) ?? Infinity)) continue;
          best.set(key,next.elapsed);
          buckets[next.elapsed].push({state:next,trailIndex:index});
        }
      }
    }
  }
  return {endings,ticketEndings};
}

function replayMinima(endings) {
  return [...endings.values()].sort((a,b) => a.elapsed-b.elapsed).map(minimum => {
    const {state,steps} = replay(minimum.history);
    if (state.elapsed !== minimum.elapsed || state.report.endingId !== minimum.report.endingId ||
        state.firstEntrance !== minimum.firstEntrance) throw new Error('最短路线无法重放');
    return {firstEntrance:state.firstEntrance, endingId:state.report.endingId, elapsed:state.elapsed, steps, report:state.report};
  });
}

export function routeRecord() {
  const {endings,ticketEndings} = shortestRoutes();
  const firstExitRoutes = replayMinima(endings);
  const ticketRoutes = replayMinima(ticketEndings);
  return {caseId:'desire', profile:'self-interested', equipment:[], parTime:firstExitRoutes[0].elapsed,
    routes:[...firstExitRoutes.filter(r => r.firstEntrance === 'A'),...ticketRoutes],
    firstExitMinima:firstExitRoutes.map(({firstEntrance,endingId,elapsed}) => ({firstEntrance,endingId,elapsed})),
    crossovers:firstExitRoutes.filter(r => r.firstEntrance === 'B' && !r.steps.some(s => s.command.actionId === 'trace-ticket'))};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(routeRecord(),null,2));
}
