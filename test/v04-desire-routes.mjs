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

// Dijkstra with integer-cost buckets. All legal A actions, including repeat visits, use the public
// gates. For equal investigation states an earlier arrival dominates: costs are stationary, and
// visited/history/revision affect presentation or command freshness, never a future prerequisite.
function searchKey(s) {
  return JSON.stringify([s.position,[...s.evidence].sort(),s.confirmed,s.escort,s.attendance,s.contractHolder]);
}

export function shortestRoutes() {
  const start = createV04DesireRun();
  const {timeLimit} = v04DesireView(start);
  const buckets = Array.from({length:timeLimit+1},() => []);
  buckets[0].push(start);
  const best = new Map([[searchKey(start),0]]);
  const endings = new Map();
  for (const [elapsed,states] of buckets.entries()) {
    for (const state of states) {
      if (best.get(searchKey(state)) !== elapsed) continue;
      for (const a of v04DesireView(state).actions.filter(a => a.enabled)) {
        const cmd = {revision:state.revision, type:a.type, actionId:a.id, args:a.args};
        const r = v04DesireDispatch(state,cmd);
        if (!r.ok) throw new Error(r.reason.text);
        const next = r.state;
        if (next.report) {
          const id = next.report.endingId;
          if (!endings.has(id) || next.elapsed < endings.get(id).elapsed) endings.set(id,next);
        } else if (next.phase === 'explore') {
          const key = searchKey(next);
          if (next.elapsed >= (best.get(key) ?? Infinity)) continue;
          best.set(key,next.elapsed);
          buckets[next.elapsed].push(next);
        }
      }
    }
  }
  return endings;
}

export function routeRecord() {
  const minima = [...shortestRoutes().values()].sort((a,b) => a.elapsed-b.elapsed);
  const routes = minima.map(minimum => {
    const {state,steps} = replay(minimum.history);
    if (state.elapsed !== minimum.elapsed || state.report.endingId !== minimum.report.endingId) {
      throw new Error('最短路线无法重放');
    }
    return {endingId:state.report.endingId, elapsed:state.elapsed, steps, report:state.report};
  });
  return {caseId:'desire', profile:'self-interested', entry:'A', equipment:[], parTime:routes[0].elapsed, routes};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(routeRecord(),null,2));
}
