import {collectFieldRecord,createFieldHistory,describeFieldChoice,fieldChoiceKey} from './field-actions.mjs';
import expedition from './v03-expedition.json' with {type: 'json'};

import stageTwo from './v03-stage2.json' with {type:'json'};
import stageThree from './v03-stage3.json' with {type:'json'};
import stageFour from './v03-stage4.json' with {type:'json'};
import {campaignEngine} from './v03-campaign.mjs';
import {createInventory} from './v03-inventory.mjs';
import {createDiceEncounter} from './v03-dice-encounter.mjs';
import {stageThreePack,stageTwoPack} from './v03-overlay.mjs';
import {createFieldNegotiation,createFieldOfferNegotiation} from './v04-confrontation.mjs';
import {createFieldProgression} from './field-progression.mjs';
import {collectEvidenceDialogue, forgetRemovedEvidenceDialogue,investigationScene,prepareInvestigation,projectInvestigation,withSceneContext} from './v04-investigation.mjs';

export const V03_SAVE_KEY = 'summoning-prototype-v03:expedition:wary';
const own = (object, key) => Object.hasOwn(object, key);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const unique = values => [...new Set(values)];
const reason = (code, message) => typeof message === 'string' ? {code,text:message} : {
  code,text:message.text,...(message.requirement ? {requirement:message.requirement} : {}),
};
// When the full reason offers a route to a clue, requirement is its public prerequisite alone.
const defaultHints = {
  entryRequired:'先沿已开放的入口进入，再回来走这条路。',
  evidenceRequired:'先在可到访的地点调查或询问，再回来核对。',
  identityProofRequired:'请先从独立来源核实现场特征，再确认身份。',
  alreadyDone:'这次调查已记入案卷。',
  insufficientTime:'剩余时间不足以完成这项操作。',
  invalidArgs:'操作目标不匹配。',
  invalidPlacement:'请重新核对所选物件、位置或目标。',
};
const gateReason = (action, code, fallback = defaultHints[code]) => reason(code, action.publicHints?.[code] ?? fallback);
const isCost = value => Number.isSafeInteger(value) && value > 0;

// The save contains only JSON values. Object field order has no bearing on validity.
export function sameJSON(left, right) {
  if (left === right) return true;
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object' ||
      Array.isArray(left) !== Array.isArray(right)) return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length &&
    keys.every(key => own(right, key) && sameJSON(left[key], right[key]));
}

export function createV03Engine(pack, previousEngine, restoreCheckpoint) {
  function index(rows) {
    const byId = new Map(rows.map(row => [row.id, row]));
    if (byId.size !== rows.length || rows.some(row => typeof row.id !== 'string' || !row.id)) {
      throw new TypeError('Missing or duplicate case ID');
    }
    return byId;
  }
  const places = index(pack.nodes);
  const clues = index(pack.evidence);
  const actors = index(pack.actors ?? []);
  const rules = [
    ...pack.actions.map(a => ({...a, type:a.type ?? 'interact', target:a.target ?? a.at})),
    ...pack.edges.map(e => ({...e, at:e.from, type:'travel', target:e.id}))
  ];
  const byId = index(rules);
  const retiredEndings = new Map();
  for (const rule of rules.filter(a => a.legacyEndingId !== undefined)) {
    const alias = rule.legacyEndingId;
    if (!rule.ending || rule.type !== 'interact' || typeof alias !== 'string' || !alias ||
        byId.has(alias) || retiredEndings.has(alias)) throw new TypeError('Invalid historical ending: '+alias);
    retiredEndings.set(alias,rule);
  }
  const at = new Map(pack.nodes.map(n => [n.id, rules.filter(a => a.at === n.id)]));
  const version = pack.version ?? 'v03-stage1';
  const encounter = pack.diceEncounter && createDiceEncounter(pack.diceEncounter,places,pack.timeLimit);
  const counters = pack.counters;
  if (counters && (!object(counters) || !Object.values(counters).every(Number.isSafeInteger))) {
    throw new TypeError('Invalid initial counters');
  }
  const camera = pack.camera;
  const inventory = pack.inventory && createInventory(pack);
  const freePickups = inventory ? rules.filter(a => a.type === 'pickup' && a.cost === 0).length : 0;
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
  const authoredReport = Array.isArray(policy.tiers) && (!policy.tiers.length || typeof policy.report === 'function');
  const timeScoring = ['v03-base-time','v04-base-time'].includes(policy.id) &&
    Number.isSafeInteger(policy.base?.optimal) && Number.isSafeInteger(policy.base?.other) &&
    policy.base.optimal > policy.base.other && Number.isSafeInteger(policy.pointsPerUnit) && policy.pointsPerUnit >= 0;
  const endingTiers = authoredReport ? policy.tiers : Object.keys(policy.base ?? {});
  const groups = identity.sourceGroups ?? identity.sources.map(source => [source]);
  const candidateCheck = identity.candidateCheck;
  const singleCandidateProof = candidateCheck && !pack.fieldProgression;
  const byProof = candidateCheck?.anyListedProof === true;
  const validProofMode = byProof
    ? identity.proof.length > 0 && identity.sources.length === 0 && identity.sourceGroups === undefined
    : identity.sources.length > 0 && groups.length > 0;
  const canonicalProof = identity.canonicalProof;
  if (!places.has(pack.start) || !places.has(pack.settlement) || !isCost(pack.timeLimit) ||
      !isCost(pack.parTime) || !(authoredReport || timeScoring)) throw new TypeError('Invalid case configuration');
  if (pack.identityRule && ((canonicalProof !== undefined && typeof canonicalProof !== 'boolean') ||
      !validProofMode || unique(identity.sources).length !== identity.sources.length ||
      !Array.isArray(groups) || groups.some(g => !Array.isArray(g) || !g.length ||
        g.some(source => !identity.sources.includes(source))) ||
      identity.proof.some(id => clues.get(id)?.kind !== 'fact' || clues.get(id).derivedFrom) ||
      identity.sources.some(source => !identity.proof.some(id => clues.get(id).source === source)))) {
    throw new TypeError('Invalid identity proof');
  }
  if (candidateCheck && ((byProof ? candidateCheck.minSources !== undefined :
      !isCost(candidateCheck.minSources) || candidateCheck.minSources > identity.sources.length) ||
      !isCost(candidateCheck.incorrectCost) ||
      index(candidateCheck.candidates).size < 2 ||
      !candidateCheck.candidates.some(p => p.id === identity.suspectId))) {
    throw new TypeError('Invalid identity candidates');
  }
  const validEvidenceRefs = ids => Array.isArray(ids) && ids.every(id => clues.has(id));
  const heldObjects = new Map();
  for (const actor of actors.values()) {
    if (!places.has(actor.at) || !validEvidenceRefs(actor.visibleIf ?? []) ||
        (actor.holds !== undefined && !Array.isArray(actor.holds))) {
      throw new TypeError('Invalid scene actor: ' + actor.id);
    }
    for (const id of actor.holds ?? []) {
      if (typeof id !== 'string' || !id || heldObjects.has(id)) throw new TypeError('Invalid held object: ' + id);
      heldObjects.set(id,actor.id);
    }
  }
  const validHolding = holding => object(holding) && actors.has(holding.actorId) && heldObjects.has(holding.objectId);
  const conditionKeys = ['actorPresent','holding','identified','requires','excludes','beforeInvestigation','completedAction','elapsedAtLeast','opponentDefeated'];
  const validCondition = condition => object(condition) &&
    Object.keys(condition).every(key => conditionKeys.includes(key)) &&
    (!own(condition,'elapsedAtLeast') || isCost(condition.elapsedAtLeast)) &&
    (!own(condition,'opponentDefeated') || (encounter && typeof condition.opponentDefeated === 'boolean')) &&
    (!own(condition,'holding') || validHolding(condition.holding)) &&
    (!own(condition,'identified') || typeof condition.identified === 'boolean') &&
    (!own(condition,'actorPresent') || actors.has(condition.actorPresent)) &&
    (!own(condition,'completedAction') || byId.has(condition.completedAction)) &&
    (!own(condition,'beforeInvestigation') || typeof condition.beforeInvestigation === 'boolean') &&
    [condition.requires,condition.excludes].every(ids => ids === undefined || validEvidenceRefs(ids));
  const hasText = value => typeof value === 'string' && !!value.trim();
  const validRequirement = message => message.requirement === undefined || hasText(message.requirement);
  if (pack.fieldNotices && (!hasText(pack.intro) || !hasText(pack.fieldNotices.expired))) {
    throw new TypeError('Invalid field notices');
  }
  for (const {id,textVariants} of clues.values()) {
    if (textVariants !== undefined && (!Array.isArray(textVariants) ||
        textVariants.some(v => !object(v) || !validCondition(v.when) || !hasText(v.text) ||
          (v.sourceLabel !== undefined && !hasText(v.sourceLabel))))) {
      throw new TypeError('Invalid evidence text variants: ' + id);
    }
  }
  if (pack.fieldNegotiation && pack.fieldOffers) throw new TypeError('Conflicting field negotiations');
  const field = pack.fieldOffers ?
    createFieldOfferNegotiation(pack.fieldOffers,{
      rules,places,actors,clues,identity:pack.identityRule,timeLimit:pack.timeLimit,tiers:policy.base,
      validCondition,matches,actorPresent,
    }) :
    pack.fieldNegotiation && createFieldNegotiation(pack.fieldNegotiation,{
      rules,places,identity:pack.identityRule,tiers:policy.base,timeLimit:pack.timeLimit,actors,actorPresent});
  const passageAction = (pack.fieldNegotiation?.returnRule ??
    pack.fieldOffers?.witnessedExchange?.returnRule)?.passage?.openActionId;
  if ((pack.fieldProgression && (!pack.fieldNegotiation || !timeScoring)) ||
      (!pack.fieldProgression && rules.some(a => a.progression))) throw new TypeError('Invalid field progression configuration');
  const progression = pack.fieldProgression && createFieldProgression(pack.fieldProgression,{
    rules,places,hotspots:pack.hotspots,identity:pack.identityRule,validCondition,matches,
    isPresent:(s,id) => !actors.has(id) || actorPresent(s,actors.get(id)),
  });
  const presentation = prepareInvestigation(pack);
  const actionOrder = new Map(rules.map((rule, order) => [rule.id,order]));
  const confrontation = pack.confrontation;
  const variants = confrontation?.descriptionVariants;
  if (variants !== undefined && (!Array.isArray(variants) || variants.some(v =>
      !object(v) || !validEvidenceRefs(v.requires) || !v.requires.length ||
      typeof v.description !== 'string' || !v.description.trim()))) {
    throw new TypeError('Invalid confrontation description variant');
  }
  for (const place of pack.nodes) {
    const descriptions = place.descriptionVariants;
    if (descriptions !== undefined && (!Array.isArray(descriptions) ||
        descriptions.some(v => !object(v) || !validCondition(v.when) || !hasText(v.description)))) {
      throw new TypeError('Invalid scene descriptions: ' + place.id);
    }
    const points = pack.hotspots[place.id];
    if (!Array.isArray(points) || (place.revealFrom ?? []).some(id => !places.has(id)) ||
        ![place.requires,place.requiresAny].every(ids => validEvidenceRefs(ids ?? [])) ||
        points.some(p => !['visible','hidden','tool'].includes(p.mode) ||
          ![p.u,p.v].every(v => Number.isFinite(v) && v >= 0 && v <= 1) ||
          p.actions.some(id => byId.get(id)?.at !== place.id)) ||
        at.get(place.id).some(a => !points.some(p => p.actions.includes(a.id)))) {
      throw new TypeError('Invalid scene bindings: ' + place.id);
    }
  }
  for (const a of rules) {
    if (a.requireTarget && !pack.hotspots[a.at]?.some(p => p.id === a.target && p.actions.includes(a.id))) {
      throw new TypeError('Missing action target: '+a.id);
    }
    if ((a.adjust !== undefined && (!object(a.adjust) || !counters || Object.entries(a.adjust).some(([id,n]) =>
        !own(counters,id) || !Number.isSafeInteger(n)))) ||
        (a.showWhenTaken !== undefined && (a.type !== 'pickup' || !hasText(a.showWhenTaken))) ||
        (a.requiresHint !== undefined && (!a.requires?.length || typeof a.requiresHint !== 'function')) ||
        (a.encounter !== undefined && (!encounter || !['enter','roll'].includes(a.encounter) ||
          (a.encounter === 'roll' && !isCost(a.cost))))) throw new TypeError('Invalid field effect: '+a.id);
    if (a.publicHints !== undefined && (!object(a.publicHints) ||
        Object.entries(a.publicHints).some(([code,message]) =>
          !own(defaultHints,code) || !(hasText(message) ||
            (object(message) && hasText(message.text) && validRequirement(message)))))) {
      throw new TypeError('Invalid public hint: ' + a.id);
    }
    const holding = a.visibleIfHolding;
    if (a.publicHintVariants !== undefined && (!Array.isArray(a.publicHintVariants) ||
        a.publicHintVariants.some(v => !object(v) || !own(defaultHints,v.code) ||
          !validCondition(v.when) || !hasText(v.text) || !validRequirement(v)))) {
      throw new TypeError('Invalid conditional public hint: ' + a.id);
    }
    const gate = a.blockWhen;
    if ((a.visibleWhen !== undefined && !validCondition(a.visibleWhen)) ||
        (a.conditionalGrants !== undefined && (!Array.isArray(a.conditionalGrants) ||
          a.conditionalGrants.some(effect => !object(effect) || !validCondition(effect.when) || !clues.has(effect.grant)))) ||
        (holding !== undefined && !validHolding(holding)) ||
        (a.actorMoves !== undefined && (!Array.isArray(a.actorMoves) ||
          a.actorMoves.some(move => !object(move) || !actors.has(move.actorId) || !places.has(move.to) ||
            (move.when !== undefined && !validCondition(move.when))) ||
          unique(a.actorMoves.map(move => move.actorId)).length !== a.actorMoves.length)) ||
        (gate !== undefined && (!object(gate) || !validCondition(gate.when) ||
          !hasText(gate.reason?.code) || !hasText(gate.reason?.text))) ||
        (a.labelVariants !== undefined && (!Array.isArray(a.labelVariants) ||
          a.labelVariants.some(variant => !object(variant) || !validCondition(variant.when) ||
            !hasText(variant.label) || (variant.fieldNode !== undefined && !hasText(variant.fieldNode)) ||
            (variant.detail !== undefined && !hasText(variant.detail))))) ||
        (a.entranceLabel !== undefined && (!a.entrance || !hasText(a.entranceLabel))) ||
        (a.receiptFromEvidence !== undefined && !hasText(clues.get(a.receiptFromEvidence)?.text)) ||
        (a.checkPrerequisitesBeforeTime !== undefined &&
          (a.type !== 'use' || !a.instanceId || typeof a.checkPrerequisitesBeforeTime !== 'boolean')) ||
        (a.repeat !== undefined && (typeof a.repeat !== 'boolean' || (a.repeat && !a.grant)))) {
      throw new TypeError('Invalid scene action: ' + a.id);
    }
    if (!places.has(a.at) || !(isCost(a.cost) || (inventory && ['discard','pickup'].includes(a.type) && a.cost === 0) ||
        (progression && a.progression === 'return' && a.cost === 0) ||
        (field && a.negotiation === 'return' && a.cost === 0) ||
        (candidateCheck && a.identify && a.cost === 0) || (a.encounter === 'enter' && a.cost === 0)) ||
        (a.negotiation && !field) ||
        ((a.to !== undefined || a.type === 'travel') && !places.has(a.to)) ||
        (a.departurePeriod !== undefined && !isCost(a.departurePeriod)) ||
        (a.negotiation && !pack.hotspots[a.at].some(p => p.id === a.target && p.actions.includes(a.id))) ||
        (a.type === 'use' && !a.instanceId && (!camera || !clues.get(a.grant)?.derivedFrom)) ||
        (a.grant && !clues.has(a.grant)) ||
        (a.rewardInstanceId !== undefined && !inventory) ||
        ![a.visibleIf,a.requires,a.requiresAny,a.alsoGrant].every(ids => validEvidenceRefs(ids ?? [])) ||
        (a.identify && !pack.identityRule) ||
        (a.identify && candidateCheck && !candidateCheck.candidates.some(p => p.id === a.candidateId)) ||
        (a.ending && (!endingTiers.includes(a.ending) || (pack.identityRule ? !a.afterIdentity : !a.requires?.length)))) {
      throw new TypeError('Invalid authored action: ' + a.id);
    }
  }

  function createV03Run(seed = 0) {
    const bag = inventory?.fields();
    const cameraIssued = camera && (!bag || bag.items.some(i => i.instanceId === camera.instanceId));
    return {version,...bag,...(cameraIssued ? {cameraUsesLeft:camera.maxUses} : {}),
      ...(encounter ? {encounter:encounter.initial(seed)} : {}),...(counters ? {counters:{...counters}} : {}),
      ...(pack.fieldNotices ? {notice:pack.intro} : {}),
      configId:pack.configId, caseId:pack.id, profile:pack.profile,
      seed:Number.isFinite(seed) ? seed >>> 0 : 0, revision:0, phase:'explore',
      position:pack.start, visited:[pack.start], elapsed:0, firstEntrance:null, evidence:[],
      confirmed:false, report:null, history:[],...(field ? {confrontation:field.initial()} : {}),
      ...(progression ? {progression:progression.initial()} : {}),
      ...(actors.size ? {actorPositions:Object.fromEntries([...actors].map(([id,actor]) => [id,actor.at]))} : {}),
      ...(pack.fieldOffers?.witnessedExchange ? {objectHolders:Object.fromEntries(heldObjects)} : {})};
  }

  // Project legacy fixed-slot counters from the authoritative carried instance.
  // Run orchestration only passes the bag and never needs to know their names.
  function enterWithItems(state,items,taken) {
    const next={...state,items,taken};
    if (camera) next.cameraUsesLeft=items.find(i=>i.instanceId===camera.instanceId)?.usesLeft??0;
    return next;
  }

  const hasRequiredEvidence = (s,ids) => ids.every(id => s.evidence.includes(id));
  function actorPresent(s, actor) {
    return s.actorPositions[actor.id] === s.position && hasRequiredEvidence(s,actor.visibleIf ?? []);
  }

  function holdsFor(s, actorId) {
    const holders = s.objectHolders ? Object.entries(s.objectHolders) : heldObjects.entries();
    return [...holders].filter(([,id]) => id === actorId).map(([id]) => id);
  }

  function holdingHere(s, {actorId,objectId}) {
    const holder = s.objectHolders ? s.objectHolders[objectId] : heldObjects.get(objectId);
    return holder === actorId && actorPresent(s,actors.get(actorId));
  }

  function matches(s, condition) {
    const {actorPresent:actorId,holding,identified,requires = [],excludes = [],beforeInvestigation,completedAction} = condition;
    const completed = s.history.length - Number(s.phase === 'failed');
    return (!actorId || actorPresent(s,actors.get(actorId))) &&
      (condition.elapsedAtLeast === undefined || s.elapsed >= condition.elapsedAtLeast) &&
      (condition.opponentDefeated === undefined || (s.encounter.enemyHealth === 0) === condition.opponentDefeated) &&
      (!holding || holdingHere(s,holding)) &&
      (identified === undefined || s.confirmed === identified) &&
      hasRequiredEvidence(s,requires) && !excludes.some(id => s.evidence.includes(id)) &&
      (!beforeInvestigation || (!s.firstEntrance && !s.evidence.length)) &&
      (!completedAction || s.history.some((entry,i) => i < completed && (entry.id ?? entry) === completedAction));
  }

  function evidenceCopy(s, record) {
    const {textVariants,...clue} = record;
    const variant = textVariants?.find(v => matches(s,v.when));
    if (!variant) return clue;
    return {...clue,text:variant.text,...(variant.sourceLabel ? {sourceLabel:variant.sourceLabel} : {})};
  }

  function knownPlace(s, n) {
    if (n.terminal) return s.position === n.id;
    return hasRequiredEvidence(s,n.requires ?? []) &&
      (!n.requiresAny || n.requiresAny.some(id => s.evidence.includes(id))) &&
      (!n.revealFrom || n.revealFrom.some(id => s.visited.includes(id)));
  }

  function acquiredProof(ids) {
    return canonicalProof ? identity.proof.filter(id => ids.includes(id)) : ids.filter(id => identity.proof.includes(id));
  }

  function proofSources(ids) {
    return unique(acquiredProof(ids).map(id => clues.get(id).source).filter(Boolean));
  }

  function sufficientProof(ids) {
    if (byProof) return acquiredProof(ids).length > 0;
    const sources = proofSources(ids);
    if (candidateCheck) return sources.length >= candidateCheck.minSources;
    return groups.every(group => group.some(source => sources.includes(source)));
  }

  function inspect(s, a, earlyConfrontation = false) {
    if (s.phase !== (a.encounter === 'roll' ? 'combat' : 'explore') || a.at !== s.position || (a.afterIdentity && !s.confirmed) ||
        (field && !field.visible(s,a)) ||
        (a.visibleIf?.some(id => !s.evidence.includes(id))) ||
        (a.visibleWhen && !matches(s,a.visibleWhen)) ||
        (a.to && !knownPlace(s, places.get(a.to)))) return null;
    if (progression && ((a.identify && !sufficientProof(s.evidence)) ||
        ((a.negotiation || (a.afterIdentity && !earlyConfrontation)) && progression.busy(s)) ||
        (a.progression && !progression.visible(s,a)))) return null;
    if (a.visibleIfHolding && !holdingHere(s,a.visibleIfHolding)) return null;
    const itemAction = inventory ? inventory.inspect(s,a) : {};
    if (!itemAction) return null;
    const reward = a.rewardInstanceId && inventory.reward(s,a.rewardInstanceId);
    const photo = a.type === 'use' && !a.instanceId;
    if (photo && inventory && !s.items.some(i => i.instanceId === camera.instanceId)) return null;
    const wait = a.departurePeriod ? (a.departurePeriod - s.elapsed % a.departurePeriod) % a.departurePeriod : 0;
    const cost = a.cost + wait;
    const variant = a.labelVariants?.find(variant => matches(s,variant.when));
    const tooLate = (photo || a.instanceId) && !a.allowExpiry && s.elapsed + cost >= pack.timeLimit;
    function timeReason() {
      return gateReason(a,'insufficientTime',photo ? '剩余时间不足以完成拍摄。' : defaultHints.insufficientTime);
    }
    function blockedReason() {
      if (a.checkPrerequisitesBeforeTime && itemAction.blocked) return itemAction.blocked;
      if (a.blockWhen && matches(s,a.blockWhen.when)) return {...a.blockWhen.reason};
      if (a.type !== 'travel' && ((a.grant && !a.repeat && !variant?.fieldNode && s.evidence.includes(a.grant)) || (a.identify && s.confirmed))) {
        return gateReason(a,'alreadyDone');
      }
      if (photo && !s.cameraUsesLeft) return reason('noUsesLeft','相机已用完本次支给的相纸。');
      if (tooLate && !a.checkPrerequisitesBeforeTime) return timeReason();
      if (a.needsAdmission && !s.firstEntrance) return gateReason(a,'entryRequired');
      if (a.requiresHint) {
        const missing = a.requires.filter(id => !s.evidence.includes(id));
        if (missing.length) return reason('evidenceRequired',a.requiresHint(missing));
      }
      if (a.requires?.some(id => !s.evidence.includes(id)) ||
          (a.requiresAny && !a.requiresAny.some(id => s.evidence.includes(id)))) return gateReason(a,'evidenceRequired');
      if (tooLate) return timeReason();
      if (a.identify && !sufficientProof(s.evidence)) return gateReason(a,'identityProofRequired');
      if (a.progression) return progression.blocked(s,a);
      if (a.negotiation === 'return') return field.gate(s,a.target).disabledReason;
      if (a.negotiation && field.blocked) return field.blocked(s,a);
      return itemAction.blocked ?? reward?.blocked ?? null;
    }
    const gate = blockedReason();
    const hint = gate && a.publicHintVariants?.find(v => v.code === gate.code && matches(s,v.when));
    const blocked = hint ? reason(gate.code,hint) : gate;
    const args = a.type === 'travel' ? {edgeId:a.id} : {};
    if (photo) Object.assign(args,{instanceId:camera.instanceId,targetId:a.target});
    if (a.identify && !blocked) {
      const evidenceIds = acquiredProof(s.evidence);
      Object.assign(args,{suspectId:a.candidateId ?? identity.suspectId,
        evidenceIds:singleCandidateProof ? evidenceIds.slice(0,1) : evidenceIds});
    }
    if (a.requireTarget || a.negotiation === 'return') args.targetId = a.target;
    const label = variant?.label ?? (!s.firstEntrance && a.entranceLabel ? a.entranceLabel : a.label);
    const detail = a.grant && blocked?.code === 'alreadyDone' && pack.fieldNotices?.recorded ?
      pack.fieldNotices.recorded : variant?.detail ?? a.detail;
    const requiresConfirmation = a.ending || a.identify ||
      (a.negotiation ? field.requiresConfirmation?.(a) ?? true : a.progression === 'return' || a.requiresConfirmation);
    const fieldChoice = describeFieldChoice(a,variant,presentation,actionOrder.get(a.id));
    if (a.id === passageAction) fieldChoice.repeatable = true;
    if (a.progression && a.progression !== 'return') fieldChoice.repeatable = true;
    if (a.progression === 'return') fieldChoice.publicBlocked = true;
    return {id:a.id, type:a.type, target:a.target, label, cost, enabled:!blocked, fieldChoice,
      ...(a.group ? {group:a.group} : {}),
      disabledReason:blocked, args:itemAction.args ?? args,
      ...(progression && (a.progression === 'return' || a.negotiation === 'return') ? {fieldReturn:true} : {}),
      ...(requiresConfirmation ? {requiresConfirmation:true} : {}),
      ...(a.map === false ? {map:false} : {}),
      ...(a.entry ? {entry:a.entry} : {}),
      ...(a.discoveryHint ? {discoveryHint:a.discoveryHint} : {}),
      ...(detail ? {detail} : {}),
      ...(photo ? {itemId:camera.itemId,targetLabel:a.targetLabel} : {}),
      ...(itemAction.itemId ? {itemId:itemAction.itemId} : {}),
      ...(itemAction.targetLabel ? {targetLabel:itemAction.targetLabel} : {}),
      ...(itemAction.pickupPreview ? {item:itemAction.item,pickupPreview:itemAction.pickupPreview} : {}),
      ...(itemAction.pairOptions ? {pairOptions:itemAction.pairOptions} : {}),
      ...(reward ? {reward:{...reward.item}} : {})};
  }

  function v03View(s) {
    const actions = at.get(s.position).map(a => inspect(s,a)).filter(Boolean);
    const ids = new Set(actions.map(a => a.id));
    const items = inventory ? s.items.map(i => ({...i})) : camera ? [{...camera,usesLeft:s.cameraUsesLeft}] : [];
    if (!inventory && pack.original && s.evidence.includes(pack.original.heldEvidence)) items.push({...pack.original.item});
    function description(n) {
      if (n.id === s.position && n.reportDescription && s.report?.outcome?.result) return s.report.outcome.result;
      if (s.confirmed && n.id === confrontation?.at) {
        const variant = variants?.find(v => hasRequiredEvidence(s,v.requires));
        return variant?.description ?? confrontation.description;
      }
      const localVariants = n.id === s.position ? n.descriptionVariants : undefined;
      const variant = localVariants?.find(v => matches(s,v.when));
      return variant?.description ?? n.description;
    }
    const nodes = pack.nodes.filter(n => knownPlace(s,n)).map(n => ({
      id:n.id, label:n.label, shortLabel:n.shortLabel, x:n.x, y:n.y, visited:s.visited.includes(n.id),
      description:s.visited.includes(n.id) ? description(n) : '', terminal:!!n.terminal,
      ...(n.image ? {image:n.image} : {}),
    }));
    const visible = new Set(nodes.map(n => n.id));
    const edges = pack.edges.filter(e => e.map !== false && visible.has(e.from) && visible.has(e.to)).map(e => ({
      id:e.id, from:e.from, to:e.to, cost:actions.find(a => a.id === e.id)?.cost ?? e.cost
    }));
    const hotspots = pack.hotspots[s.position].map(({confirmedLabel,...p}) => ({...p,
      label:s.confirmed && confirmedLabel ? confirmedLabel : p.label,
      actions:p.actions.filter(id => ids.has(id))}))
      .filter(p => p.actions.length);
    const evidence = s.evidence.map(id => {
      const clue = evidenceCopy(s,clues.get(id));
      return {...structuredClone(clue),derivedFrom:clue.derivedFrom ?? null,
        capabilities:identity.proof.includes(id) ? ['identity'] : [...(clue.capabilities ?? [])]};
    });
    const witnessEvidence = field?.evidence?.(s);
    if (witnessEvidence) evidence.push(witnessEvidence);
    const fieldView = field?.project(s);
    const lastEntry = s.history.at(-1);
    const lastAction = byId.get(lastEntry?.id ?? lastEntry);
    const fieldProgress = !s.confrontation?.receipt && progression?.project(s,lastAction);
    return {contractVersion:pack.contractVersion ?? '0.3', revision:s.revision, caseId:pack.id, configId:pack.configId, profile:pack.profile,
      title:pack.title, publicTitle:pack.publicTitle ?? pack.title, phase:s.phase, position:s.position, description:description(places.get(s.position)),
      ...(encounter ? {encounter:structuredClone(s.encounter)} : {}),...(counters ? {counters:{...s.counters}} : {}),
      ...(pack.fieldNotices ? {notice:s.notice} : {}),
      ...(pack.intro ? {intro:pack.intro} : {}),
      ...(places.get(s.position).image ? {image:places.get(s.position).image} : {}),
      region:{id:pack.regionId,nodes,edges}, hotspots, elapsed:s.elapsed, parTime:progression ? null : pack.parTime,
      timeLimit:pack.timeLimit, firstEntrance:s.firstEntrance, box:{width:3,height:3,items},
      evidence, identity:{confirmed:s.confirmed,verifiedSources:proofSources(s.evidence),
        ...(field || candidateCheck || actors.has(identity.suspectId) ? {suspectId:s.confirmed ? identity.suspectId : null} : {}),
        ...(candidateCheck ? {candidates:structuredClone(candidateCheck.candidates),
          ...(byProof ? {} : {minSources:candidateCheck.minSources}),incorrectCost:candidateCheck.incorrectCost} : {})}, actions,
      ...(fieldView && (!progression || (s.confirmed && !progression.busy(s))) ? {confrontation:fieldView} : {}),
      ...(progression ? {resultOnly:true} : {}),
      ...(fieldProgress ? {fieldProgress,
        ...(s.phase === 'explore' && fieldProgress.feedback ? {notice:fieldProgress.feedback} : {})} : {}),
      ...(actors.size ? {sceneActors:[...actors.values()].filter(actor => actorPresent(s,actor))
        .map(actor => ({id:actor.id,holds:holdsFor(s,actor.id)}))} : {}),
      ...(presentation?.investigationLanes ? {investigation:projectInvestigation(s,evidence,presentation,fieldView?.phase)} : {}),
      report:s.report ? publicReport(s.report) : null, transitionPreview:s.report ? [] : null};
  }

  function publicReport(report) {
    if (!progression) return structuredClone(report);
    const {breakdown,...result} = report;
    return structuredClone({...result,score:breakdown.total});
  }

  function score(a, elapsed) {
    const baseScore = policy.base[a.ending];
    let timeAdjustment = (pack.parTime - elapsed) * policy.pointsPerUnit;
    if (progression) timeAdjustment = a.ending === 'optimal' ? 0 :
      Math.min(timeAdjustment,policy.base.optimal - baseScore - 1);
    return {caseId:pack.id, profile:pack.profile, endingId:a.legacyEndingId ?? a.id,...(a.outcome ? {outcome:{...a.outcome}} : {}),
      ...(a.endingPresentation ? structuredClone(a.endingPresentation) : {}),
      breakdown:{policy:policy.id, configId:pack.configId, solution:a.label, baseTier:a.ending,
        baseScore, elapsed, parTime:pack.parTime, timeAdjustment, total:baseScore+timeAdjustment, cleverBonus:null}};
  }

  function execute(s, a, cost, delta, entry = a.id) {
    // Stage-one trial: spending the last unit exhausts the clock before effects or filing.
    const elapsed = Math.min(pack.timeLimit,s.elapsed+cost);
    const next = {...s, elapsed, revision:s.revision+1, history:[...s.history,entry]};
    if (elapsed === pack.timeLimit) return {...next, phase:'failed',...(pack.fieldNotices ? {notice:pack.fieldNotices.expired} : {})};
    if (pack.fieldNotices) next.notice = a.notice;
    if (a.adjust) {
      next.counters = {...s.counters};
      for (const [name,amount] of Object.entries(a.adjust)) next.counters[name] += amount;
    }
    if (a.encounter) encounter.apply(next,a.encounter);
    const grants = a.grant && (!a.repeat || !s.evidence.includes(a.grant)) ? [a.grant,...(a.alsoGrant ?? [])] : [];
    for (const {grant,when} of a.conditionalGrants ?? []) {
      if (matches(s,when)) grants.push(grant);
    }
    if (grants.length) next.evidence = unique([...s.evidence,...grants]);
    for (const {actorId,to,when} of a.actorMoves ?? []) {
      if (!when || matches(s,when)) next.actorPositions = {...next.actorPositions,[actorId]:to};
    }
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
    if (a.identify) next.confirmed = !candidateCheck || a.candidateId === identity.suspectId;
    if (a.negotiation && a.negotiation !== 'return') {
      Object.assign(next,field.effects?.(next,a) ?? {confrontation:field.record(next,a)});
    }
    const passage = field?.recordPassage?.(next,a);
    if (passage) next.confrontation = passage;
    if (a.to && field?.leave) next.confrontation = field.leave(next);
    if (a.progression) next.progression = progression.record(s,next,a,entry);
    if (a.to && progression) next.progression = progression.leave(next);
    if (a.negotiation === 'return') {
      next.phase = 'complete';
      next.report = field.report(next,score);
      if (progression) next.report.returnAuthorization = {kind:'voluntary',consent:true,
        target:next.confrontation.receipt.recipientId};
    } else if (a.progression === 'return') {
      next.phase = 'complete';
      next.report = progression.result(next,a,score);
    } else if (a.ending) {
      next.phase = 'complete';
      next.report = authoredReport ? policy.report(a,elapsed,next) : score(a,elapsed);
    }
    next.position = next.phase === 'complete' ? pack.settlement : a.to ?? next.position;
    if (!s.visited.includes(next.position)) next.visited = [...s.visited,next.position];
    return next;
  }

  function sceneFor(before,after,action) {
    const oldWitness = field?.evidence?.(before);
    const newWitness = field?.evidence?.(after);
    const acquired = newWitness && newWitness.id !== oldWitness?.id ? [newWitness.id] : [];
    const scene = presentation && investigationScene(before,after,action.id,presentation,acquired);
    const useFeedback = scene && inventory?.useFeedback(before,after,action);
    return useFeedback?.length ? withSceneContext(scene,{feedback:[...scene.feedback,...useFeedback]}) : scene;
  }

  function actionMessage(before,after,action) {
    const progress = !after.confrontation?.receipt && progression?.project(after,action);
    const receiptId = action.receiptFromEvidence;
    return progress?.feedback ?? (receiptId !== undefined && before.evidence.includes(receiptId)
      ? evidenceCopy(before,clues.get(receiptId)).text : pack.fieldNotices ? after.notice : action.notice);
  }

  function fieldRecord(before, after, shown, args, scene) {
    if (after.phase === 'failed' || shown.entry === 'case-file') return null;
    const action = byId.get(shown.id);
    const textReply = shown.fieldChoice.category === 'talk' ||
      (action.progression && action.progression !== 'return');
    const message = !scene && textReply ? actionMessage(before,after,action) : null;
    const feedback = scene ? [] : hasText(message) ? [message.trim()] : inventory?.useFeedback(before,after,action) ?? [];
    if (shown.fieldChoice.repeatable && !scene && !feedback.length) return null;
    const points = pack.hotspots[before.position].filter(p => p.actions.includes(shown.id));
    const target = points.find(p => p.id === args?.targetId) ??
      points.find(p => p.id === shown.target) ?? (points.length === 1 ? points[0] : null);
    const oldWitness = field?.evidence?.(before);
    const newWitness = field?.evidence?.(after);
    let playback = scene;
    if (scene && (!scene.backdrop?.description || !scene.backdrop?.hotspots || !scene.backdrop?.image)) {
      const prior = v03View(before);
      playback = withSceneContext(scene,{backdrop:{
        description:prior.description,
        ...(prior.image ? {image:prior.image} : {}),
        hotspots:prior.hotspots.filter(point=>point.mode==='visible'),
        ...scene.backdrop,
      }});
    }
    return {
      key:fieldChoiceKey(shown), revision:after.revision,
      action:{id:shown.id,label:shown.label,fieldChoice:shown.fieldChoice},
      position:before.position, positionLabel:places.get(before.position).label, targetId:target?.id ?? null,
      targetLabel:target && (before.confirmed ? target.confirmedLabel ?? target.label : target.label),
      scene:playback ?? null, feedback,
      acquired:[...after.evidence.filter(id => !before.evidence.includes(id)),
        ...(newWitness && newWitness.id !== oldWitness?.id ? [newWitness.id] : [])],
    };
  }

  function v03Dispatch(s, command, {recordField = false} = {}) {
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
        (a.identify && canonicalProof && !sameJSON(args,shown.args)) ||
        ((a.requireTarget || a.negotiation === 'return') && args.targetId !== a.target) ||
        (a.type === 'use' && !a.instanceId && (args.instanceId !== camera.instanceId || args.targetId !== a.target)) ||
        Object.keys(args).some(key => !own(shown.args,key) && !optional.includes(key))) return reject(gateReason(a,'invalidArgs'));
    if (a.identify && (args.suspectId !== (a.candidateId ?? identity.suspectId) || !Array.isArray(args.evidenceIds) ||
        !args.evidenceIds.every(id => s.evidence.includes(id) && identity.proof.includes(id)) ||
        (singleCandidateProof ? args.evidenceIds.length !== 1 : !sufficientProof(args.evidenceIds)))) {
      return reject(reason('invalidProof','请使用已取得的独立现场核对记录。'));
    }
    const delta = a.rewardInstanceId ? inventory.acceptReward(s,inventory.reward(s,a.rewardInstanceId)) :
      a.instanceId && inventory?.change(s,a,args,shown);
    if (a.instanceId && !delta) {
      const hint = a.type === 'pickup' && args.instanceId === a.instanceId ? 'invalidPlacement' : 'invalidArgs';
      return reject(reason('invalidArgs',a.publicHints?.[hint] ?? defaultHints.invalidPlacement));
    }
    const entry = a.instanceId || (a.identify && candidateCheck) || a.progression === 'negotiate'
      ? {id:a.id,args:structuredClone(args)} : a.id;
    const cost = a.identify && candidateCheck && a.candidateId !== identity.suspectId
      ? candidateCheck.incorrectCost : shown.cost;
    const state = execute(s,a,cost,delta,entry);
    const scene = sceneFor(s,state,a);
    const view = v03View(state);
    const message = actionMessage(s,state,a);
    return {ok:true, state, view, reason:null,...(scene ? {scene} : {}),
      ...(recordField ? {fieldRecord:fieldRecord(s,state,shown,args,scene)} : {}),
      ...(message && state.phase !== 'failed' ? {message} : {})};
  }

  // Preserve published stage-two layouts, historical costs and terminal last-unit actions.
  function upgrade(old) {
    const items = previousEngine.v03View(old).box.items;
    const taken = items.map(i => i.instanceId).filter(id => !pack.inventory.initial.includes(id));
    return {...old,inventoryVersion:1,items,taken,legacyRevision:old.revision};
  }

  // Retired commands are accepted only by strict save replay, never by live dispatch.
  function replayRetiredEnding(state, entry) {
    const rule = retiredEndings.get(entry);
    const action = rule && inspect(state,rule);
    return action?.enabled ? execute(state,rule,action.cost,undefined,entry) : null;
  }

  function replaySave(raw, reviewRevision) {
    try {
      const candidate = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!object(candidate) || candidate.version !== version || candidate.configId !== pack.configId ||
          !Number.isSafeInteger(candidate.seed) || candidate.seed !== (candidate.seed >>> 0) ||
          !Array.isArray(candidate.history) ||
          candidate.history.length > pack.timeLimit + (encounter ? pack.timeLimit : 0) + (pack.inventory?.discardable.length ?? 0) + freePickups + Number(!!candidateCheck) ||
          candidate.history.length !== candidate.revision) return null;
      if (inventory && !own(candidate,'inventoryVersion')) {
        const old = previousEngine?.loadV03Save(candidate);
        return old ? {state:upgrade(old),scene:null} : null;
      }
      // A checkpoint reader proves its own opening. Only subsequent commands have
      // revisions or review scenes; the ordinary seed-based loader remains strict.
      let s = restoreCheckpoint ? restoreCheckpoint(candidate.checkpoint) : createV03Run(candidate.seed);
      if (!s || s.seed !== candidate.seed || s.revision !== 0 || s.history.length !== 0) return null;
      const fieldHistory = reviewRevision === 'field' ? createFieldHistory() : null;
      let start = 0, legacyScene = null;
      if (own(candidate,'legacyRevision')) {
        start = candidate.legacyRevision;
        if (!previousEngine || !Number.isSafeInteger(start) || start < 0 || start > candidate.revision) return null;
        let old = previousEngine.createV03Run(candidate.seed);
        for (const id of candidate.history.slice(0,start)) {
          const view = previousEngine.v03View(old);
          const action = view.actions.find(a => a.id === id);
          if (!action?.enabled) return null;
          const replay = previousEngine.v03Dispatch(old,{revision:old.revision,type:action.type,actionId:id,args:action.args},
            {recordField:!!fieldHistory});
          if (!replay.ok) return null;
          if (replay.state.revision === reviewRevision) legacyScene = replay.scene ?? null;
          if (fieldHistory) {
            forgetRemovedEvidenceDialogue(fieldHistory.evidence,old.evidence,replay.state.evidence);
            collectEvidenceDialogue(fieldHistory.evidence,replay.scene);
            collectFieldRecord(fieldHistory,replay.fieldRecord);
          }
          old = replay.state;
        }
        s = upgrade(old);
      }
      let scene = legacyScene;
      let early = Boolean(progression), earlyRecognition = false;
      let hasModernNegotiation = false;
      for (const entry of candidate.history.slice(start)) {
        const id = object(entry) ? entry.id : entry;
        const a = byId.get(id);
        if (!a) {
          const next = replayRetiredEnding(s,entry);
          if (!next) return null;
          if (next.revision === reviewRevision) scene = sceneFor(s,next,retiredEndings.get(entry));
          s = next;
          continue;
        }
        if (a.progression === 'negotiate') {
          // Once a negotiation uses the current format, its later entries must too.
          if (hasModernNegotiation && typeof entry === 'string') return null;
          hasModernNegotiation ||= object(entry);
        }
        const earlyConfrontation = early && earlyRecognition && progression.earlyConfrontationAction(id);
        const shown = inspect(s,a,earlyConfrontation);
        if (!shown?.enabled) return null;
        const before = s;
        let actionScene;
        const oldTarget = early && a.identify && progression.earlyRecognitionTarget(a);
        const evidenceIds = entry.args?.evidenceIds;
        if (oldTarget && Array.isArray(evidenceIds) && evidenceIds.length === 1) {
          // This ledger format cited one held item. The action itself still
          // required both independent sources at this point in the replay.
          if (!sameJSON(entry,{id:a.id,args:{suspectId:oldTarget,evidenceIds}}) ||
              !shown.args.evidenceIds.includes(evidenceIds[0]) || !sufficientProof(s.evidence)) return null;
          const cost = a.candidateId === identity.suspectId ? shown.cost : candidateCheck.incorrectCost;
          s = execute(s,a,cost,undefined,entry);
          earlyRecognition = true;
        } else if (a.instanceId || a.rewardInstanceId || (a.identify && candidateCheck) ||
            (a.progression === 'negotiate' && object(entry))) {
          if ((a.instanceId || a.identify) && !object(entry)) return null;
          const result = v03Dispatch(s,{revision:s.revision,type:a.type,actionId:id,args:entry.args});
          if (!result.ok) return null;
          s = result.state;
          actionScene = result.scene ?? null;
          if (object(entry)) early = false;
        } else s = execute(s,a,shown.cost);
        if (s.revision === reviewRevision || fieldHistory) {
          actionScene ??= sceneFor(before,s,a);
          if (fieldHistory) {
            forgetRemovedEvidenceDialogue(fieldHistory.evidence,before.evidence,s.evidence);
            collectEvidenceDialogue(fieldHistory.evidence,actionScene);
            collectFieldRecord(fieldHistory,fieldRecord(before,s,shown,entry.args ?? shown.args,actionScene));
          } else scene = actionScene;
        }
      }
      if (!sameJSON(s,candidate) && !(early && sameJSON(progression.earlySnapshot(s),candidate))) return null;
      return {state:s,scene,fieldHistory};
    } catch { return null; }
  }
  function loadV03Save(raw) {
    return replaySave(raw)?.state ?? null;
  }

  function review(state, revision) {
    if (!Number.isInteger(revision) || revision < 1 || revision > state?.revision) return null;
    return replaySave(state,revision)?.scene ?? null;
  }

  return {createV03Run, enterWithItems, v03View, v03Dispatch, loadV03Save, replayRetiredEnding,fieldRecord,review, reviewField:state => replaySave(state,'field')?.fieldHistory ?? createFieldHistory()};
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


export function reviewField(state) {
  return engineFor(state)?.reviewField(state) ?? createFieldHistory();
}

export function review(state,revision) {
  return engineFor(state)?.review?.(state,revision) ?? null;
}
