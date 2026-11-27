import * as api from '../dist/v03-engine.mjs';
import base from '../dist/v03-expedition.json' with {type:'json'};
import additions from '../dist/v03-stage2.json' with {type:'json'};
import {stageTwoPack} from '../dist/v03-overlay.mjs';
import {commandFor,expeditionMinima,stageOneRoutes} from './v03-routes.mjs';

export function play(s,ids,engine=api) {
  for (const id of ids) {
    const result = engine.v03Dispatch(s,commandFor(engine.v03View(s),id));
    if (!result.ok) throw new Error(id+': '+result.reason.text);
    s = result.state;
  }
  return s;
}

// Empty-handed calibration excludes taking the original and using the camera.
// Omit optional observations outside the prerequisite closure: all transitions have positive
// cost and the scheduled departure is FIFO, so such an observation cannot improve arrival.
function calibrationActions(pack) {
  const needed = new Set(pack.identityRule.proof);
  const enabled = new Set(pack.edges.map(e => e.id));
  const candidates = pack.actions.filter(a => a.type !== 'use' && a.grant !== pack.original.heldEvidence);
  function requireInputs(rule) {
    for (const id of [...(rule.requires ?? []),...(rule.requiresAny ?? []),...(rule.visibleIf ?? [])]) needed.add(id);
  }
  for (const rule of [...pack.nodes,...pack.edges]) requireInputs(rule);
  let previous;
  do {
    previous = enabled.size;
    for (const a of candidates) {
      if (a.ending || a.identify || [a.grant,...(a.alsoGrant ?? [])].some(id => needed.has(id))) {
        enabled.add(a.id);
        requireInputs(a);
      }
    }
  } while (previous !== enabled.size);
  return a => enabled.has(a.id);
}

export function calibrate(profile) {
  const pack = stageTwoPack(base,additions,profile);
  const minima = expeditionMinima(api,pack,api.createV03Run(0,profile),calibrationActions(pack));
  return Object.fromEntries([...minima].map(([goal,s]) => {
    const replay = play(api.createV03Run(0,profile),s.history);
    if (JSON.stringify(replay) !== JSON.stringify(s)) throw new Error('Unreproducible route '+goal);
    return [goal,{firstEntrance:s.firstEntrance,endingId:s.report.endingId,elapsed:s.elapsed,
      parTime:pack.parTime,timeLimit:pack.timeLimit,score:s.report.breakdown,actions:s.history}];
  }));
}

export function cameraReplay() {
  let s = api.createV03Run();
  const steps = [];
  function dispatch(id,overrides) {
    const view = api.v03View(s);
    const action = view.actions.find(a => a.id === id);
    const command = {type:action.type,actionId:id,revision:view.revision,args:action.args,...overrides};
    const r = api.v03Dispatch(s,command);
    s = r.state;
    steps.push({command,ok:r.ok,reason:r.reason?.code ?? null,position:s.position,
      revision:s.revision,elapsed:s.elapsed,usesLeft:s.cameraUsesLeft,evidence:[...s.evidence],
      verifiedSources:r.view.identity.verifiedSources});
  }
  dispatch('read-receipt');
  dispatch('shoot-receipt',{type:'cancel'});
  dispatch('shoot-receipt',{args:{instanceId:'camera-1',targetId:'missing'}});
  dispatch('shoot-receipt');
  dispatch('shoot-receipt');
  for (const id of stageOneRoutes.gate.slice(1,-1)) dispatch(id);
  dispatch('show-receipt-photo');
  dispatch('inspect-seal');
  dispatch('wary-private');
  for (const id of ['warehouse-station','ask-courier','station-warehouse','compare-chains','wary-private']) dispatch(id);
  return {version:s.version,configId:s.configId,profile:s.profile,seed:s.seed,steps,
    photo:api.v03View(s).evidence.find(e => e.role === 'photo'),report:s.report};
}
