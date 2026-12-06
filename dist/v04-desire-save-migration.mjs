import {createV03Engine,sameJSON} from './v03-engine.mjs';
import {desireAccountRuntimePack} from './v04-desire-account-runtime-case.mjs';
import {createV04DesireRun,verifyV04DesireSave,v04DesireDispatch,v04DesireView} from './v04-desire.mjs';

const supported = {
  caseId:'desire',profile:'self-interested',version:'v04-desire-s3',configId:'desire-s2',
  investigationDataVersion:3,inventoryVersion:1,
};
const stateFields = ['caseId','profile','seed','position','visited','firstEntrance','phase','elapsed','revision',
  'evidence','confirmed','taken','inventoryVersion','report'];
const viewFields = ['description','evidence','identity','confrontation','investigation','hotspots','report'];
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const nonempty = value => typeof value === 'string' && value.length > 0;
const fail = (code,step) => ({ok:false,code,...step});

function itemFields({useUnit,useLabel,...fields}) {
  return fields;
}

// The field chooser adds presentation metadata to the verified action projection.
function actionFields({disabledReason,detail = '',item,fieldChoice,...fields}) {
  return {...fields,detail,disabledCode:disabledReason?.code,item:item && itemFields(item)};
}

export function sameActionChoices(source,target,hotspots = []) {
  const bound = new Set(hotspots.flatMap(point => point.actions));
  const fields = action => {
    const row = actionFields(action);
    if (row.entry === undefined && bound.has(row.id)) row.entry = 'hotspot';
    return row;
  };
  return sameJSON(source.map(fields),target.map(fields));
}

function regionFields({id,nodes,edges}) {
  return {id,edges,nodes:nodes.map(({description,terminal,...node}) => node)};
}

export function sameDesireCaseState(source,target) {
  // The old runtime derives these locations from escort and scale attendance.
  const convened = source.attendance.hero && source.attendance.witch;
  const actorPositions = {
    hero:source.escort ? 'broker' : 'market',
    witch:source.attendance.witch ? 'market' : 'witch',
    weigher:'market',
  };
  return stateFields.every(key => sameJSON(source[key],target[key])) &&
    source.attendance.hero === source.attendance.witch && source.attendance.weigher === true &&
    sameJSON(target.actorPositions,actorPositions) &&
    sameJSON(target.objectHolders,{'held-contract':source.contractHolder}) &&
    sameJSON(target.confrontation,{...source.confrontation,convened}) &&
    (target.confrontation.exchange?.amount ?? 0) === source.silverReceived &&
    (target.phase === 'complete') === source.returned &&
    sameJSON(source.items,target.items.map(itemFields));
}

function equivalent(old,current) {
  const source = old.state;
  const convened = source.attendance.hero && source.attendance.witch;
  const heroPresent = source.escort || (source.position === 'market' && source.evidence.includes('clerk-lead'));
  const actors = [
    ...(heroPresent ? [{id:'hero',holds:source.contractHolder === 'hero' ? ['held-contract'] : []}] : []),
    ...(source.position === 'witch' || (convened && source.position === 'market') ?
      [{id:'witch',holds:source.contractHolder === 'witch' ? ['held-contract'] : []}] : []),
    ...(source.attendance.weigher && source.position === 'market' ? [{id:'weigher',holds:[]}] : []),
  ];
  return sameDesireCaseState(source,current.state) &&
    viewFields.every(key => sameJSON(old.view[key],current.view[key])) &&
    sameJSON(regionFields(old.view.region),regionFields(current.view.region)) &&
    sameJSON(current.view.sceneActors,actors) &&
    sameJSON(old.view.box,{...current.view.box,items:current.view.box.items.map(itemFields)}) &&
    sameActionChoices(old.view.actions,current.view.actions) &&
    sameJSON(old.scene ?? null,current.scene ?? null) && old.message === current.message;
}

function forwardStep(old,current,entry,engine) {
  const actionId = object(entry) ? entry.id : entry;
  const step = {revision:old.state.revision+1,actionId};
  const rows = old.view.actions.filter(action => action.id === actionId && action.enabled);
  if (rows.length !== 1) return fail(rows.length ? 'ambiguousBinding' : 'missingBinding',step);
  const row = rows[0];
  const args = object(entry) ? entry.args : row.args;
  const inferredUse = typeof entry === 'string' && row.type === 'use';
  if (inferredUse) {
    const held = old.state.items.filter(item => item.instanceId === args?.instanceId);
    if (held.length > 1) return fail('ambiguousBinding',step);
    if (!nonempty(args?.instanceId) || !nonempty(args?.targetId) || args.targetId !== row.target ||
        !sameJSON(args,{instanceId:args.instanceId,targetId:args.targetId}) ||
        held[0]?.itemId !== row.itemId || held.length !== 1) return fail('missingBinding',step);
  }
  const command = {revision:old.state.revision,type:row.type,actionId,args};
  const source = v04DesireDispatch(old.state,command);
  if (!source.ok) return fail('invalidHistory',step);
  const result = engine.v03Dispatch(current.state,command);
  if (!result.ok) return fail('unsupportedStep',step);
  const recorded = inferredUse ? {id:actionId,args} : entry;
  if (!sameJSON(result.state.history.at(-1),recorded) || !equivalent(source,result)) {
    return fail('effectMismatch',step);
  }
  return {ok:true,source,result};
}

/**
 * Verifies the published Desire S3 history and prepares a separate runtime snapshot.
 * This function accepts source JSON text and has no storage or activation effects.
 */
export function migrateDesireS3Save(raw) {
  if (typeof raw !== 'string') return fail('invalidSource');
  let source;
  try { source = JSON.parse(raw); } catch { return fail('invalidSource'); }
  if (!object(source)) return fail('invalidSource');
  if (Object.entries(supported).some(([key,value]) => source[key] !== value)) return fail('unsupportedSource');
  const verified = verifyV04DesireSave(raw);
  if (!verified || !sameJSON(source,verified)) return fail('invalidHistory');
  if (Object.hasOwn(verified,'legacyPrefix')) return fail('unsupportedLegacyPrefix');
  const archived = verified.confrontation.exchange;
  if (archived && (!Object.hasOwn(archived,'amount') || !Object.hasOwn(archived,'unit'))) {
    return fail('unsupportedExchangeArchive');
  }

  try {
    const engine = createV03Engine(desireAccountRuntimePack);
    let old = {state:createV04DesireRun(verified.seed)};
    let current = {state:engine.createV03Run(verified.seed)};
    old.view = v04DesireView(old.state);
    current.view = engine.v03View(current.state);
    if (!equivalent(old,current)) return fail('effectMismatch',{revision:0});
    const scenes = [];
    for (const entry of verified.history) {
      const next = forwardStep(old,current,entry,engine);
      if (!next.ok) return next;
      old = next.source;
      current = next.result;
      scenes.push(old.scene ?? null);
    }
    if (!sameJSON(old.state,verified)) return fail('invalidHistory');

    const targetRaw = JSON.stringify(current.state);
    const fresh = createV03Engine(desireAccountRuntimePack);
    const readback = fresh.loadV03Save(targetRaw);
    if (!readback || !sameJSON(readback,current.state) ||
        !equivalent(old,{...current,state:readback,view:fresh.v03View(readback)})) return fail('invalidReadback');
    const missed = scenes.findIndex((scene,i) => !sameJSON(scene,fresh.review(readback,i+1)));
    if (missed !== -1) return fail('invalidReadback',{revision:missed+1});
    return {ok:true,state:readback,raw:targetRaw};
  } catch {
    return fail('verificationFailed');
  }
}
