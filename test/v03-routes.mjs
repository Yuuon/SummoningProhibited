import * as expeditionEngine from '../dist/v03-engine.mjs';
import expedition from '../dist/v03-expedition.json' with {type:'json'};

export const stageOneRoutes = {
  gate:['read-receipt','station-gate','sign-gate','check-window','register-gate','ask-medic','ask-registrar',
    'post-warehouse','match-wrist','match-notch','identify','wary-neutral'],
  freight:['read-receipt','station-freight','wait-freight','compare-waybill','shed-post','ask-medic',
    'ask-registrar','post-warehouse','match-wrist','match-notch','identify','wary-neutral']
};

export function commandFor(view, id) {
  const action = view.actions.find(a => a.id === id);
  if (!action?.enabled) throw new Error('Cannot replay ' + id + ' at ' + view.position);
  return {type:action.type, actionId:id, revision:view.revision, args:action.args};
}

// Visited places may reveal a route. Only chronology (history/revision) is omitted.
// Earlier arrival dominates at the same departure offsets with the same evidence and flags.
export function searchKey(s, periods) {
  return JSON.stringify([s.profile,s.position,s.phase,s.firstEntrance,s.confirmed,s.report?.endingId,s.cameraUsesLeft,
    [...s.evidence].sort(),[...s.visited].sort(),periods.map(period => s.elapsed % period)]);
}

// Integer, positive elapsed costs permit a bucketed Dijkstra queue. Pop goals at minimum cost.
// Each label contains an ordinary run; successors always go through the production dispatcher.
export function shortestRoutes(engine, pack, targets, start = engine.createV03Run(), allowAction = () => true) {
  const periods = [...new Set(pack.edges.map(e => e.departurePeriod).filter(Boolean))];
  const frontier = Array.from({length:pack.timeLimit+1}, () => []);
  const best = new Map();
  function enqueue(s) {
    const key = searchKey(s,periods);
    if ((best.get(key) ?? Infinity) <= s.elapsed) return;
    best.set(key,s.elapsed);
    frontier[s.elapsed].push({state:s,key});
  }
  enqueue(start);
  const found = new Map();
  for (const bucket of frontier) {
    for (const {state,key} of bucket) {
      if (best.get(key) !== state.elapsed) continue;
      for (const [name,goal] of Object.entries(targets)) {
        if (!found.has(name) && goal(state)) found.set(name,state);
      }
      if (found.size === Object.keys(targets).length) return found;
      if (state.phase !== 'explore') continue;
      const view = engine.v03View(state);
      for (const action of view.actions) {
        if (!action.enabled || !allowAction(action)) continue;
        const result = engine.v03Dispatch(state, {type:action.type,actionId:action.id,
          revision:view.revision,args:action.args});
        if (!result.ok) throw new Error('View/dispatch mismatch: ' + action.id);
        if (result.state.phase !== 'failed') enqueue(result.state);
      }
    }
    bucket.length = 0;
  }
  return found;
}

export function traceRoute(ids, engine = expeditionEngine, seed = 0) {
  let state = engine.createV03Run(seed);
  const initial = engine.v03View(state);
  const steps = [];
  for (const id of ids) {
    const before = engine.v03View(state);
    const command = commandFor(before,id);
    const result = engine.v03Dispatch(state,command);
    if (!result.ok) throw new Error(id + ': ' + result.reason.text);
    const v = result.view;
    const collected = v.evidence.filter(e => !state.evidence.includes(e.id));
    steps.push({command,from:before.position,to:v.position,cost:v.elapsed-before.elapsed,elapsed:v.elapsed,
      newEvidence:collected.map(({id,label,source,sourceLabel}) => ({id,label,source,sourceLabel})),
      verifiedSources:v.identity.verifiedSources,firstEntrance:v.firstEntrance,confirmed:v.identity.confirmed});
    state = result.state;
  }
  const v = engine.v03View(state);
  return {caseId:v.caseId,profile:v.profile,configId:v.configId,seed,initialPosition:initial.position,
    initialBox:initial.box,parTime:v.parTime,timeLimit:v.timeLimit,steps,phase:v.phase,
    firstEntrance:v.firstEntrance,evidence:v.evidence,report:v.report,remaining:v.timeLimit-v.elapsed};
}

export function expeditionMinima(engine = expeditionEngine, pack = expedition, start = engine.createV03Run(), allowAction) {
  const goals = {shared:s => s.phase === 'complete'};
  for (const entrance of Object.keys(stageOneRoutes)) {
    for (const tier of ['other','optimal']) {
      goals[entrance+'-'+tier] = s => s.firstEntrance === entrance && s.report?.breakdown.baseTier === tier;
    }
  }
  return shortestRoutes(engine,pack,goals,start,allowAction);
}
