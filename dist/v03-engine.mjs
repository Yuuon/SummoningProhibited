import expedition from './v03-expedition.json' with {type: 'json'};

import stageTwo from './v03-stage2.json' with {type:'json'};
import stageThree from './v03-stage3.json' with {type:'json'};
import stageFour from './v03-stage4.json' with {type:'json'};
import {campaignEngine} from './v03-campaign.mjs';
import {createInventory} from './v03-inventory.mjs';
import {stageThreePack,stageTwoPack} from './v03-overlay.mjs';

export const V03_SAVE_KEY = 'summoning-prototype-v03:expedition:wary';
const own = (object, key) => Object.hasOwn(object, key);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const unique = values => [...new Set(values)];
const reason = (code, text) => ({code, text});
// Only public wording goes in a lock reason. Evidence details are projected from the player's case file.
const defaultHints = {
  entryRequired:'先沿已开放的入口进入，再回来走这条路。',
  evidenceRequired:'先在可到访的地点调查或询问，再回来核对。',
  identityProofRequired:'请先从独立来源核实现场特征，再确认身份。'
};
const gateReason = (action, code) => reason(code, action.publicHints?.[code] ?? defaultHints[code]);
const isCost = value => Number.isSafeInteger(value) && value > 0;

// The save contains only JSON values. Object field order has no bearing on validity.
function sameJSON(left, right) {
  if (left === right) return true;
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object' ||
      Array.isArray(left) !== Array.isArray(right)) return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length &&
    keys.every(key => own(right, key) && sameJSON(left[key], right[key]));
}

export function createV03Engine(pack, previousEngine) {
  function index(rows) {
    const byId = new Map(rows.map(row => [row.id, row]));
    if (byId.size !== rows.length || rows.some(row => typeof row.id !== 'string' || !row.id)) {
      throw new TypeError('Missing or duplicate case ID');
    }
    return byId;
  }
  const places = index(pack.nodes);
  const clues = index(pack.evidence);
  const rules = [
    ...pack.actions.map(a => ({...a, type:a.type ?? 'interact', target:a.target ?? a.at})),
    ...pack.edges.map(e => ({...e, at:e.from, type:'travel', target:e.id}))
  ];
  const byId = index(rules);
  const at = new Map(pack.nodes.map(n => [n.id, rules.filter(a => a.at === n.id)]));
  const version = pack.version ?? 'v03-stage1';
  const camera = pack.camera;
  const inventory = pack.inventory && createInventory(pack);
  // Stage two has fixed authored slots. Validate them once, including the optional original.
  const reserved = new Set();
  for (const item of (inventory ? [] : [camera,pack.original?.item].filter(Boolean))) {
    if (![item.width,item.height].every(isCost) || ![item.x,item.y].every(n => Number.isInteger(n) && n >= 0) ||
        item.x+item.width > 3 || item.y+item.height > 3) throw new TypeError('Invalid fixed item slot');
    for (let y=item.y; y<item.y+item.height; y++) {
      for (let x=item.x; x<item.x+item.width; x++) {
        const cell = y*3+x;
        if (reserved.has(cell)) throw new TypeError('Fixed item slots are overlapping');
        reserved.add(cell);
      }
    }
  }
  if (camera && !isCost(camera.maxUses)) throw new TypeError('Invalid camera use limit');
  const identity = pack.identityRule ?? {sources:[],proof:[]};
  const policy = pack.scoringPolicy;
  const groups = identity.sourceGroups ?? identity.sources.map(source => [source]);
  if (!places.has(pack.start) || !places.has(pack.settlement) || !isCost(pack.timeLimit) ||
      !isCost(pack.parTime) || policy.id !== 'v03-base-time' ||
      !Number.isSafeInteger(policy.base.optimal) || !Number.isSafeInteger(policy.base.other) ||
      policy.base.optimal <= policy.base.other || !Number.isSafeInteger(policy.pointsPerUnit) ||
      policy.pointsPerUnit < 0) throw new TypeError('Invalid case configuration');
  if (pack.identityRule && (!identity.sources.length || unique(identity.sources).length !== identity.sources.length ||
      !Array.isArray(groups) || !groups.length || groups.some(g => !Array.isArray(g) || !g.length ||
        g.some(source => !identity.sources.includes(source))) ||
      identity.proof.some(id => clues.get(id)?.kind !== 'fact' || clues.get(id).derivedFrom) ||
      identity.sources.some(source => !identity.proof.some(id => clues.get(id).source === source)))) {
    throw new TypeError('Invalid identity proof');
  }
  const validEvidenceRefs = ids => Array.isArray(ids) && ids.every(id => clues.has(id));
  const confrontation = pack.confrontation;
  const variants = confrontation?.descriptionVariants;
  if (variants !== undefined && (!Array.isArray(variants) || variants.some(v =>
      !object(v) || !validEvidenceRefs(v.requires) || !v.requires.length ||
      typeof v.description !== 'string' || !v.description.trim()))) {
    throw new TypeError('Invalid confrontation description variant');
  }
  for (const place of pack.nodes) {
    const points = pack.hotspots[place.id];
    if (!Array.isArray(points) || (place.revealFrom ?? []).some(id => !places.has(id)) || !validEvidenceRefs(place.requires ?? []) ||
        points.some(p => !['visible','hidden','tool'].includes(p.mode) ||
          ![p.u,p.v].every(v => Number.isFinite(v) && v >= 0 && v <= 1) ||
          p.actions.some(id => byId.get(id)?.at !== place.id)) ||
        at.get(place.id).some(a => !points.some(p => p.actions.includes(a.id)))) {
      throw new TypeError('Invalid scene bindings: ' + place.id);
    }
  }
  for (const a of rules) {
    if (a.publicHints !== undefined && (!object(a.publicHints) ||
        Object.entries(a.publicHints).some(([code,text]) =>
          !own(defaultHints,code) || typeof text !== 'string' || !text.trim()))) {
      throw new TypeError('Invalid public hint: ' + a.id);
    }
    if (!places.has(a.at) || !(isCost(a.cost) || (inventory && a.type === 'discard' && a.cost === 0)) ||
        ((a.to !== undefined || a.type === 'travel') && !places.has(a.to)) ||
        (a.departurePeriod !== undefined && !isCost(a.departurePeriod)) ||
        (a.type === 'use' && !a.instanceId && (!camera || !clues.get(a.grant)?.derivedFrom)) ||
        (a.grant && !clues.has(a.grant)) ||
        ![a.visibleIf,a.requires,a.requiresAny,a.alsoGrant].every(ids => validEvidenceRefs(ids ?? [])) ||
        (a.identify && !pack.identityRule) ||
        (a.ending && (!own(policy.base, a.ending) || (pack.identityRule ? !a.afterIdentity : !a.requires?.length)))) {
      throw new TypeError('Invalid authored action: ' + a.id);
    }
  }

  function createV03Run(seed = 0) {
    const bag = inventory?.fields();
    const cameraIssued = camera && (!bag || bag.items.some(i => i.instanceId === camera.instanceId));
    return {version,...bag,...(cameraIssued ? {cameraUsesLeft:camera.maxUses} : {}),
      configId:pack.configId, caseId:pack.id, profile:pack.profile,
      seed:Number.isFinite(seed) ? seed >>> 0 : 0, revision:0, phase:'explore',
      position:pack.start, visited:[pack.start], elapsed:0, firstEntrance:null, evidence:[],
      confirmed:false, report:null, history:[]};
  }

  const hasRequiredEvidence = (s,ids) => ids.every(id => s.evidence.includes(id));

  function knownPlace(s, n) {
    if (n.terminal) return s.position === n.id;
    return hasRequiredEvidence(s,n.requires ?? []) &&
      (!n.revealFrom || n.revealFrom.some(id => s.visited.includes(id)));
  }

  function proofSources(ids) {
    return unique(ids.filter(id => identity.proof.includes(id)).map(id => clues.get(id).source));
  }

  function sufficientProof(ids) {
    const sources = proofSources(ids);
    return groups.every(group => group.some(source => sources.includes(source)));
  }

  function inspect(s, a) {
    if (s.phase !== 'explore' || a.at !== s.position || (a.afterIdentity && !s.confirmed) ||
        (a.visibleIf?.some(id => !s.evidence.includes(id))) ||
        (a.to && !knownPlace(s, places.get(a.to)))) return null;
    const itemAction = inventory ? inventory.inspect(s,a) : {};
    if (!itemAction) return null;
    const photo = a.type === 'use' && !a.instanceId;
    if (photo && inventory && !s.items.some(i => i.instanceId === camera.instanceId)) return null;
    const wait = a.departurePeriod ? (a.departurePeriod - s.elapsed % a.departurePeriod) % a.departurePeriod : 0;
    const cost = a.cost + wait;
    let blocked = itemAction.blocked ?? null;
    if (a.type !== 'travel' && ((a.grant && s.evidence.includes(a.grant)) || (a.identify && s.confirmed))) {
      blocked = reason('alreadyDone','这次调查已记入案卷。');
    } else if (photo && !s.cameraUsesLeft) {
      blocked = reason('noUsesLeft','相机已用完本次支给的相纸。');
    } else if ((photo || a.instanceId) && s.elapsed + cost >= pack.timeLimit) {
      blocked = reason('insufficientTime',photo ? '剩余时间不足以完成拍摄。' : '剩余时间不足以完成这项操作。');
    } else if (a.needsAdmission && !s.firstEntrance) {
      blocked = gateReason(a,'entryRequired');
    } else if (a.requires?.some(id => !s.evidence.includes(id)) ||
               (a.requiresAny && !a.requiresAny.some(id => s.evidence.includes(id)))) {
      blocked = gateReason(a,'evidenceRequired');
    } else if (a.identify && !sufficientProof(s.evidence)) {
      blocked = gateReason(a,'identityProofRequired');
    }
    const args = a.type === 'travel' ? {edgeId:a.id} : {};
    if (photo) Object.assign(args,{instanceId:camera.instanceId,targetId:a.target});
    if (a.identify && !blocked) Object.assign(args, {suspectId:identity.suspectId,
      evidenceIds:s.evidence.filter(id => identity.proof.includes(id))});
    return {id:a.id, type:a.type, target:a.target, label:a.label, cost, enabled:!blocked,
      disabledReason:blocked, args:itemAction.args ?? args,
      ...(a.ending || a.identify ? {requiresConfirmation:true} : {}),
      ...(photo ? {itemId:camera.itemId,targetLabel:a.targetLabel} : {}),
      ...(itemAction.itemId ? {itemId:itemAction.itemId} : {}),
      ...(itemAction.targetLabel ? {targetLabel:itemAction.targetLabel} : {}),
      ...(itemAction.pickupPreview ? {item:itemAction.item,pickupPreview:itemAction.pickupPreview} : {}),
      ...(itemAction.pairOptions ? {pairOptions:itemAction.pairOptions} : {})};
  }

  function v03View(s) {
    const actions = at.get(s.position).map(a => inspect(s,a)).filter(Boolean);
    const ids = new Set(actions.map(a => a.id));
    const items = inventory ? s.items.map(i => ({...i})) : camera ? [{...camera,usesLeft:s.cameraUsesLeft}] : [];
    if (!inventory && pack.original && s.evidence.includes(pack.original.heldEvidence)) items.push({...pack.original.item});
    function description(n) {
      if (!s.confirmed || n.id !== confrontation?.at) return n.description;
      const variant = variants?.find(v => hasRequiredEvidence(s,v.requires));
      return variant?.description ?? confrontation.description;
    }
    const nodes = pack.nodes.filter(n => knownPlace(s,n)).map(n => ({
      id:n.id, label:n.label, shortLabel:n.shortLabel, x:n.x, y:n.y, visited:s.visited.includes(n.id),
      description:s.visited.includes(n.id) ? description(n) : '', terminal:!!n.terminal
    }));
    const visible = new Set(nodes.map(n => n.id));
    const edges = pack.edges.filter(e => visible.has(e.from) && visible.has(e.to)).map(e => ({
      id:e.id, from:e.from, to:e.to, cost:actions.find(a => a.id === e.id)?.cost ?? e.cost
    }));
    const hotspots = pack.hotspots[s.position].map(p => ({...p, actions:p.actions.filter(id => ids.has(id))}))
      .filter(p => p.actions.length);
    return {contractVersion:'0.3', revision:s.revision, caseId:pack.id, configId:pack.configId, profile:pack.profile,
      title:pack.title, phase:s.phase, position:s.position, description:description(places.get(s.position)),
      region:{id:pack.regionId,nodes,edges}, hotspots, elapsed:s.elapsed, parTime:pack.parTime,
      timeLimit:pack.timeLimit, firstEntrance:s.firstEntrance, box:{width:3,height:3,items},
      evidence:s.evidence.map(id => {
        const clue = clues.get(id);
        return {...clue,derivedFrom:clue.derivedFrom ?? null,
          capabilities:identity.proof.includes(id) ? ['identity'] : [...(clue.capabilities ?? [])]};
      }),
      identity:{confirmed:s.confirmed,verifiedSources:proofSources(s.evidence)}, actions,
      report:s.report ? structuredClone(s.report) : null, transitionPreview:s.report ? [] : null};
  }

  function score(a, elapsed) {
    const baseScore = policy.base[a.ending];
    const timeAdjustment = (pack.parTime - elapsed) * policy.pointsPerUnit;
    return {caseId:pack.id, profile:pack.profile, endingId:a.id,...(a.outcome ? {outcome:{...a.outcome}} : {}),
      breakdown:{policy:policy.id, configId:pack.configId, solution:a.label, baseTier:a.ending,
        baseScore, elapsed, parTime:pack.parTime, timeAdjustment, total:baseScore+timeAdjustment, cleverBonus:null}};
  }

  function execute(s, a, cost, delta, entry = a.id) {
    // Stage-one trial: spending the last unit exhausts the clock before effects or filing.
    const elapsed = Math.min(pack.timeLimit,s.elapsed+cost);
    const next = {...s, elapsed, revision:s.revision+1, history:[...s.history,entry]};
    if (elapsed === pack.timeLimit) return {...next, phase:'failed'};
    if (a.grant) next.evidence = unique([...s.evidence,a.grant,...(a.alsoGrant ?? [])]);
    if (delta) {
      Object.assign(next,delta);
      if (pack.original && !next.items.some(i => i.instanceId === pack.original.item.instanceId)) {
        next.evidence = next.evidence.filter(id => id !== pack.original.heldEvidence);
      }
    }
    if (a.type === 'use' && !a.instanceId) {
      next.cameraUsesLeft--;
      if (inventory) next.items = s.items.map(i => i.instanceId === camera.instanceId ? {...i,usesLeft:next.cameraUsesLeft} : i);
    }
    if (a.entrance && !s.firstEntrance) next.firstEntrance = a.entrance;
    if (a.identify) next.confirmed = true;
    if (a.ending) {
      next.phase = 'complete';
      next.report = score(a,elapsed);
    }
    next.position = a.ending ? pack.settlement : a.to ?? s.position;
    if (!s.visited.includes(next.position)) next.visited = [...s.visited,next.position];
    return next;
  }

  function v03Dispatch(s, command) {
    const reject = why => ({ok:false, state:s, view:v03View(s), reason:why});
    if (!object(command) || command.revision !== s.revision) return reject(reason('staleRevision','请刷新当前操作。'));
    const a = byId.get(command.actionId);
    const shown = a && inspect(s,a);
    if (!shown || command.type !== a.type) return reject(reason('unavailable','此处当前没有这项操作。'));
    if (!shown.enabled) return reject(shown.disabledReason);
    const args = command.args === undefined ? {} : command.args;
    const optional = a.type === 'pickup' ? ['discardInstanceIds','placements'] :
      a.type === 'pairMatch' ? ['firstTargetId','secondTargetId'] : [];
    if (!object(args) || (a.type === 'travel' && args.edgeId !== a.id) ||
        (a.type === 'use' && !a.instanceId && (args.instanceId !== camera.instanceId || args.targetId !== a.target)) ||
        Object.keys(args).some(key => !own(shown.args,key) && !optional.includes(key))) return reject(reason('invalidArgs','操作目标不匹配。'));
    if (a.identify && (args.suspectId !== identity.suspectId || !Array.isArray(args.evidenceIds) ||
        !args.evidenceIds.every(id => s.evidence.includes(id) && identity.proof.includes(id)) ||
        !sufficientProof(args.evidenceIds))) {
      return reject(reason('invalidProof','请使用已取得的独立现场核对记录。'));
    }
    const delta = a.instanceId && inventory?.change(s,a,args,shown);
    if (a.instanceId && !delta) return reject(reason('invalidArgs','请重新核对所选物件、位置或目标。'));
    const entry = delta ? {id:a.id,args:structuredClone(args)} : a.id;
    const state = execute(s,a,shown.cost,delta,entry);
    return {ok:true, state, view:v03View(state), reason:null};
  }

  // Preserve published stage-two layouts, historical costs and terminal last-unit actions.
  function upgrade(old) {
    const items = previousEngine.v03View(old).box.items;
    const taken = items.map(i => i.instanceId).filter(id => !pack.inventory.initial.includes(id));
    return {...old,inventoryVersion:1,items,taken,legacyRevision:old.revision};
  }

  function loadV03Save(raw) {
    try {
      const candidate = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!object(candidate) || candidate.version !== version || candidate.configId !== pack.configId ||
          !Number.isSafeInteger(candidate.seed) || candidate.seed !== (candidate.seed >>> 0) ||
          !Array.isArray(candidate.history) || candidate.history.length > pack.timeLimit + (pack.inventory?.discardable.length ?? 0) ||
          candidate.history.length !== candidate.revision) return null;
      if (inventory && !own(candidate,'inventoryVersion')) {
        const old = previousEngine?.loadV03Save(candidate);
        return old ? upgrade(old) : null;
      }
      let s = createV03Run(candidate.seed);
      let start = 0;
      if (own(candidate,'legacyRevision')) {
        start = candidate.legacyRevision;
        if (!previousEngine || !Number.isSafeInteger(start) || start < 0 || start > candidate.revision) return null;
        let old = previousEngine.createV03Run(candidate.seed);
        for (const id of candidate.history.slice(0,start)) {
          const view = previousEngine.v03View(old);
          const action = view.actions.find(a => a.id === id);
          if (!action?.enabled) return null;
          const replay = previousEngine.v03Dispatch(old,{revision:old.revision,type:action.type,actionId:id,args:action.args});
          if (!replay.ok) return null;
          old = replay.state;
        }
        s = upgrade(old);
      }
      for (const entry of candidate.history.slice(start)) {
        const id = object(entry) ? entry.id : entry;
        const a = byId.get(id);
        const shown = a && inspect(s,a);
        if (!shown?.enabled) return null;
        if (a.instanceId) {
          if (!object(entry)) return null;
          const result = v03Dispatch(s,{revision:s.revision,type:a.type,actionId:id,args:entry.args});
          if (!result.ok) return null;
          s = result.state;
        } else s = execute(s,a,shown.cost);
      }
      return sameJSON(s,candidate) ? s : null;
    } catch { return null; }
  }
  return {createV03Run, v03View, v03Dispatch, loadV03Save};
}

const legacyEngine = createV03Engine(expedition);
export const V03_PROFILES = Object.freeze(Object.keys(stageTwo.profiles));
const previousPacks = new Map(V03_PROFILES.map(profile => [profile,stageTwoPack(expedition,stageTwo,profile)]));
const previousEngines = new Map([...previousPacks].map(([p,pack]) => [p,createV03Engine(pack)]));
const packs = new Map([...previousPacks].map(([p,pack]) => [p,stageThreePack(pack,stageThree)]));
const engines = new Map([...packs].map(([p,pack]) => [p,createV03Engine(pack,previousEngines.get(p))]));

// Test and author entry point. Supply ordered case packs with globally stable instance IDs.
export function createV03Campaign(casePacks, config=stageFour, firstEngine) {
  return campaignEngine(casePacks,casePacks.map((p,i)=>i===0 && firstEngine ? firstEngine : createV03Engine(p)),config,sameJSON);
}

const campaigns=new Map([...packs].map(([profile,first])=>{
  const registry=new Map([[first.id,first]]);
  for (const definition of stageFour.casePacks) {
    const pack=structuredClone(definition);
    pack.profile=profile;
    // Later cases can bind inherited instances and author additional local pickups.
    const catalogue=new Map(first.inventory.items.map(item=>[item.instanceId,item]));
    for (const item of pack.inventory.items) catalogue.set(item.instanceId,item);
    pack.inventory.items=[...catalogue.values()];
    if (registry.has(pack.id)) throw new TypeError('Duplicate campaign case: '+pack.id);
    registry.set(pack.id,pack);
  }
  const order=stageFour.cases.map(id=>{
    if (!registry.has(id)) throw new TypeError('Unknown campaign case: '+id);
    return registry.get(id);
  });
  return [profile,{order,engine:createV03Campaign(order,stageFour,engines.get(profile))}];
}));

export function v03SaveKeyForProfile(profile) {
  return engines.has(profile) ? 'summoning-prototype-v03:expedition:'+profile : null;
}

export function createV03Run(seed = 0, profile = 'wary') {
  const engine = engines.get(profile);
  if (!engine) throw new RangeError('Unknown v0.3 profile');
  return campaigns.get(profile).engine.createV03Run(seed);
}

function engineFor(s) {
  if (s && own(s,'campaign')) {
    const campaign=campaigns.get(s.profile);
    const pack=campaign?.order[s.campaign?.caseIndex];
    return pack && s.campaign.id===stageFour.id && s.caseId===pack.id &&
      s.configId===pack.configId && s.version===pack.version ? campaign.engine : null;
  }
  if (s?.caseId !== expedition.id) return null;
  if (s.version === 'v03-stage1' && s.profile === expedition.profile && s.configId === expedition.configId) {
    return legacyEngine;
  }
  const pack = packs.get(s.profile);
  if (!pack || s.version !== pack.version || s.configId !== pack.configId) return null;
  if (!own(s,'inventoryVersion')) return previousEngines.get(s.profile);
  return s.inventoryVersion === 1 ? engines.get(s.profile) : null;
}

export function v03View(state) {
  const engine = engineFor(state);
  if (!engine) throw new TypeError('Unknown v0.3 state profile or configuration');
  return engine.v03View(state);
}

export function v03Dispatch(state,command) {
  const engine = engineFor(state);
  return engine ? engine.v03Dispatch(state,command) :
    {ok:false,state,view:null,reason:reason('invalidState','存档版本或性格与案件配置不符。')};
}

export function loadV03Save(raw, expectedProfile) {
  try {
    const state = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (expectedProfile !== undefined && state?.profile !== expectedProfile) return null;
    const engine = engineFor(state);
    if (!engine) return null;
    if (!own(state,'campaign') && (engine === engines.get(state.profile) || engine === previousEngines.get(state.profile))) {
      const verified=engines.get(state.profile).loadV03Save(state);
      if (!verified) return null;
      // After replay, legacyRevision counts the prefix executed under stage-two rules.
      // An equal revision means the case was already filed before the inventory upgrade.
      const filedInStageTwo = verified.phase === 'complete' && verified.legacyRevision === verified.revision;
      const migratedFailure = verified.phase === 'failed' && own(verified,'legacyRevision');
      if (filedInStageTwo || migratedFailure) return verified;
      return campaigns.get(state.profile).engine.adopt(verified);
    }
    return engine.loadV03Save(state);
  } catch { return null; }
}
