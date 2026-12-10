import {enumerate} from '../legacy-batch/sources.mjs';

export const pointerKey = key => key.replaceAll('~','~0').replaceAll('/','~1');
export const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export const has = (value,key) => Object.hasOwn(value ?? {},key);

export function knownFields(value,fields,at,issue) {
  if (!record(value)) {
    issue('expected-record',at);
    return;
  }
  const allowed = new Set(fields.split(' '));
  for (const field of Object.keys(value).sort()) {
    if (!allowed.has(field)) issue('unknown-field',at+'/'+pointerKey(field));
  }
}

function listOf(value,at,lookup,issue) {
  if (!Array.isArray(value)) {
    issue('expected-list',at);
    return;
  }
  for (const [index,id] of value.entries()) {
    if (typeof id !== 'string' || !lookup.has(id)) issue('unknown-reference',at+'/'+index,{id});
  }
}

export function auditSource(row,recoveryIds,issue) {
  const {pack,rowId} = row;
  const entries = enumerate(rowId,pack);
  const index = group => new Map(entries[group].map(entry => [entry.id,entry]));
  const places = index('places'), edges = index('edges'), actions = index('actions'), cards = index('cards');
  const evidence = new Map(pack.evidence.map((fact,i) => [fact.id,{
    ...fact,key:`${rowId}:/evidence/${i}:${fact.id}`,pointer:'/evidence/'+i,
  }]));
  const produced = new Map();
  const known = (value,fields,at) => knownFields(value,fields,at,issue);
  const inspectFacts = (value,at) => listOf(value,at,evidence,issue);
  function each(items,at,check) {
    for (const [i,value] of items.entries()) check(value,at+'/'+i);
  }
  function keyed(items,at,check) {
    for (const [key,value] of Object.entries(items)) check(value,at+'/'+pointerKey(key),key);
  }

  known(pack,'id profile title regionId version configId contractVersion start settlement timeLimit parTime intro scoringPolicy nodes edges hotspots actions evidence identityRule fieldNegotiation investigation','');
  known(pack.scoringPolicy,'id base pointsPerUnit','/scoringPolicy');
  known(pack.scoringPolicy.base,'optimal other','/scoringPolicy/base');
  each(pack.nodes,'/nodes',(node,at) => {
    known(node,'id label shortLabel x y image description terminal descriptionVariants',at);
    each(node.descriptionVariants ?? [],at+'/descriptionVariants',(variant,path) => {
      known(variant,'when description',path);
      known(variant.when,'requires',path+'/when');
      inspectFacts(variant.when.requires,path+'/when/requires');
    });
  });
  each(pack.edges,'/edges',(edge,at) => {
    known(edge,'id from to label cost entry',at);
    for (const field of ['from','to']) {
      if (!places.has(edge[field])) issue('unknown-place',at+'/'+field,{id:edge[field]});
    }
  });

  const {identityRule:identity,fieldNegotiation:field} = pack;
  known(identity,'suspectId sources proof','/identityRule');
  inspectFacts(identity.proof,'/identityRule/proof');
  const proof = identity.proof.map(id => evidence.get(id)).filter(Boolean);
  const independentSources = [...new Set(proof.filter(fact => fact.kind === 'fact').map(fact => fact.source))];
  if (proof.length !== 2 || independentSources.length !== 2 || identity.sources.length !== 2 ||
      !identity.sources.every(id => independentSources.includes(id))) issue('identity-source-conflict','/identityRule');

  known(field,'opening returnRule dispute agreements copy','/fieldNegotiation');
  known(field.opening,'id label detail','/fieldNegotiation/opening');
  known(field.returnRule,'targetId position actionId','/fieldNegotiation/returnRule');
  known(field.dispute,'id label','/fieldNegotiation/dispute');
  const agreements = Object.keys(field.agreements);
  keyed(field.agreements,'/fieldNegotiation/agreements',(agreement,at) => {
    known(agreement,'tier offer receipt outcome',at);
    known(agreement.offer,'label detail',at+'/offer');
    known(agreement.receipt,'summary steps',at+'/receipt');
    known(agreement.outcome,'speaker quote result',at+'/outcome');
  });
  known(field.copy,'offered away agreed returned returnReasons returnedStep','/fieldNegotiation/copy');
  for (const name of ['offered','away','agreed','returned']) {
    known(field.copy[name],'guidanceLine headline statusTag statusPill','/fieldNegotiation/copy/'+name);
  }
  known(field.copy.returnReasons,'returnAlreadyUsed returnNotAuthorized returnTargetUnavailable returnExpired','/fieldNegotiation/copy/returnReasons');
  const agreeId = agreements[0], sendId = field.returnRule.actionId, openId = field.opening.id;
  const authored = new Map(pack.actions.map(action => [action.id,action]));
  const identify = pack.actions.filter(action => action.identify);
  const agree = authored.get(agreeId);
  const send = authored.get(sendId);
  const open = authored.get(openId);
  if (agreements.length !== 1 || identify.length !== 1 || !agree || !send || !open) {
    issue('protocol-action-missing','/fieldNegotiation');
  }
  for (const [name,action] of [['open',open],['agree',agree],['return',send]]) {
    if (!action) continue;
    if (action.negotiation !== name || !action.afterIdentity || action.target !== field.returnRule.targetId ||
        action.at !== field.returnRule.position || (name === 'return' && action.cost !== 0)) {
      issue('protocol-action-conflict',actions.get(action.id).pointer);
    }
  }
  if (identity.suspectId !== field.returnRule.targetId || identify[0]?.target !== identity.suspectId) {
    issue('recipient-conflict','/fieldNegotiation/returnRule/targetId');
  }

  each(pack.actions,'/actions',(action,at) => {
    known(action,'id at target label entry cost identify publicHints afterIdentity category negotiation grant visibleWhen requires visibleIf',at);
    if (!places.has(action.at)) issue('unknown-place',at+'/at',{id:action.at});
    const point = pack.hotspots[action.at]?.find(hotspot => hotspot.id === action.target);
    if (!point?.actions.includes(action.id)) issue('target-conflict',at+'/target',{id:action.target});
    if (!Number.isSafeInteger(action.cost) || action.cost < 0) issue('invalid-action-cost',at+'/cost');
    if (action.visibleWhen !== undefined) {
      known(action.visibleWhen,'excludes completedAction',at+'/visibleWhen');
      if (has(action.visibleWhen,'excludes')) inspectFacts(action.visibleWhen.excludes,at+'/visibleWhen/excludes');
      if (has(action.visibleWhen,'completedAction') && action.visibleWhen.completedAction !== openId) {
        issue('unbound-completed-action',at+'/visibleWhen/completedAction');
      }
    }
    for (const field of ['requires','visibleIf']) {
      if (has(action,field)) inspectFacts(action[field],at+'/'+field);
    }
    if (has(action,'grant')) {
      if (!evidence.has(action.grant) || produced.has(action.grant)) issue('grant-source-conflict',at+'/grant',{id:action.grant});
      produced.set(action.grant,actions.get(action.id));
    }
    if (action.publicHints !== undefined) {
      known(action.publicHints,'identityProofRequired evidenceRequired',at+'/publicHints');
      keyed(action.publicHints,at+'/publicHints',(hint,path) => {
        if (typeof hint !== 'string') known(hint,'text requirement',path);
      });
    }
  });
  each(pack.evidence,'/evidence',(fact,at) => {
    known(fact,'id kind source sourceLabel label text',at);
    if (!produced.has(fact.id) || !cards.has(fact.id)) issue('unbound-evidence',at,{id:fact.id});
  });
  keyed(pack.hotspots,'/hotspots',(points,at,id) => {
    if (!places.has(id)) issue('unknown-place',at,{id});
    each(points,at,(point,path) => {
      known(point,'id label kind mode actions u v dialogue portraitKind',path);
      listOf(point.actions,path+'/actions',new Map([...actions,...edges]),issue);
    });
  });

  const investigation = pack.investigation;
  const ip = '/investigation';
  known(investigation,'investigationSpeakers investigationBeats investigationCards investigationLanes investigationLinks investigationLeads',ip);
  keyed(investigation.investigationSpeakers,ip+'/investigationSpeakers',(speaker,at) =>
    known(speaker,'label role mode anchorId',at));
  keyed(investigation.investigationBeats,ip+'/investigationBeats',(beats,at,id) => {
    if (!actions.has(id)) issue('unknown-beat-action',at,{id});
    each(beats,at,(beat,path) => {
      if (!Array.isArray(beat) || beat.length < 2 || beat.length > 3 ||
          !has(investigation.investigationSpeakers,beat[0]) || typeof beat[1] !== 'string' ||
          (beat.length === 3 && !['speech','thought'].includes(beat[2]))) issue('unknown-beat-shape',path);
    });
  });
  keyed(investigation.investigationCards,ip+'/investigationCards',(card,at,id) => {
    known(card,'lane title summary keywords',at);
    if (!evidence.has(id)) issue('unknown-card-fact',at,{id});
  });
  each(investigation.investigationLanes,ip+'/investigationLanes',(lane,at) => known(lane,'id label',at));
  each(investigation.investigationLinks,ip+'/investigationLinks',(link,at) => {
    known(link,'id from to label requires',at);
    for (const side of ['from','to']) {
      known(link[side],'cardId keyword',at+'/'+side);
      const {cardId,keyword} = link[side];
      if (!investigation.investigationCards[cardId]?.keywords.includes(keyword)) issue('unbound-link-endpoint',at+'/'+side);
    }
    inspectFacts(link.requires,at+'/requires');
  });
  each(investigation.investigationLeads,ip+'/investigationLeads',(_,at) => issue('unbound-investigation-lead',at));
  const noBeat = entries.actions.filter(action => !has(investigation.investigationBeats,action.id));
  if (noBeat.length !== 2 || !noBeat.some(entry => entry.id === identify[0]?.id) ||
      !noBeat.some(entry => entry.id === sendId)) issue('unbound-beats',ip+'/investigationBeats');

  const directExclusions = agree?.visibleWhen?.excludes ?? [];
  const refusals = directExclusions.length ? directExclusions.map(id => produced.get(id)?.id) : recoveryIds;
  if (!refusals?.length || new Set(refusals).size !== refusals.length || refusals.some(id => !authored.get(id)?.grant) ||
      (recoveryIds && directExclusions.length)) issue('unbound-refusal',actions.get(agreeId)?.pointer ?? '/fieldNegotiation');
  return {
    entries,evidence,produced,authored,actions,identify:identify[0],openId,agreeId,sendId,
    directExclusions,refusals:refusals ?? [],noBeat,independentSources,
  };
}
