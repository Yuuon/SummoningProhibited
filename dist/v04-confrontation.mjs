// Consent recorded before the deadline authorizes one separate field action.
export function inspectReturnGate({targetId, position, actionId}, {
  receipt,at,target,finished,timeLimit,elapsed,passageOpen = true,
}) {
  let code = null;
  if (finished) code = 'returnAlreadyUsed';
  else if (!receipt?.consent || !Number.isInteger(receipt.elapsed) ||
      receipt.elapsed < 0 || receipt.elapsed >= timeLimit) code = 'returnNotAuthorized';
  else if (elapsed !== undefined && elapsed >= timeLimit) code = 'returnExpired';
  else if (at !== position || target !== targetId || receipt.recipientId !== targetId) code = 'returnTargetUnavailable';
  else if (!passageOpen) code = 'returnPassageClosed';
  return {targetId, position, actionId, cost:0, enabled:code === null, code};
}

function createReturnPassage({position,actionId,passage}, rules, timeLimit, reasons) {
  if (passage === undefined) return null;
  const open = rules.find(a => a.id === passage?.openActionId);
  const handoff = rules.find(a => a.id === actionId);
  if (!Number.isSafeInteger(passage?.duration) || passage.duration <= 0 ||
      open?.at !== position || open.entry !== 'hotspot' || open.type !== 'interact' ||
      open.negotiation || open.to || open.grant || open.identify || open.instanceId ||
      open.actorMoves?.length || open.conditionalGrants?.length ||
      handoff?.entry !== 'hotspot' || handoff.needsAdmission || handoff.requires?.length || handoff.requiresAny ||
      handoff.visibleIf?.length || handoff.visibleWhen || handoff.visibleIfHolding || handoff.blockWhen || handoff.grant ||
      ['returnExpired','returnPassageClosed'].some(code => !reasons?.[code]?.trim())) {
    throw new TypeError('Invalid field passage');
  }

  function project(state) {
    const openedAt = state.confrontation.passageOpenedAt;
    const remaining = state.phase === 'explore' && Number.isSafeInteger(openedAt) && openedAt >= 0 && openedAt <= state.elapsed ?
      Math.max(0,Math.min(passage.duration - (state.elapsed - openedAt),timeLimit - state.elapsed)) : 0;
    return {open:remaining > 0,remaining};
  }

  return {project,openActionId:open.id,
    record:(state,action) => action.id === open.id ? {...state.confrontation,passageOpenedAt:state.elapsed} : null};
}

// For cases where the conversation itself establishes consent.
export function createFieldNegotiation(config, {rules,places,identity,tiers,timeLimit,actors,actorPresent}) {
  const {returnRule, opening, agreements, dispute, copy} = config;
  const {targetId, position, actionId} = returnRule;
  const byId = new Map(Object.entries(agreements));
  const authored = new Map([[opening.id,'open'],[actionId,'return'],
    ...[...byId.keys()].map(id => [id,'agree'])]);
  const fieldRules = rules.filter(a => a.negotiation);
  if (identity?.suspectId !== targetId || !places.has(position) || !byId.size ||
      authored.size !== byId.size+2 || fieldRules.length !== authored.size ||
      fieldRules.some(a => authored.get(a.id) !== a.negotiation || !a.afterIdentity ||
        a.at !== position || a.target !== targetId || a.type !== 'interact' ||
        a.to || a.ending || a.identify || a.instanceId || a.departurePeriod ||
        (a.negotiation === 'return' && a.cost !== 0)) ||
      rules.some(a => a.ending) ||
      [...byId.values()].some(a => !Object.hasOwn(tiers,a.tier) || !a.offer?.label ||
        !a.receipt?.steps?.length || !a.outcome?.result)) {
    throw new TypeError('Invalid field negotiation');
  }

  const passage = createReturnPassage(returnRule,rules,timeLimit,copy.returnReasons);
  const traveller = actors?.get(targetId);

  function gate(state, target) {
    const occupant = traveller && !actorPresent(state,traveller) ? null : target;
    const receipt = !passage || state.confirmed ? state.confrontation.receipt : null;
    const {code,...result} = inspectReturnGate(returnRule,{
      receipt,at:state.position,target:occupant,
      finished:state.phase === 'complete', timeLimit,
      ...(passage ? {elapsed:state.elapsed,passageOpen:passage.project(state).open} : {}),
    });
    return {...result,disabledReason:code ? {code,text:copy.returnReasons[code]} : null};
  }

  function visible(state, action) {
    const {opened,receipt} = state.confrontation;
    if (receipt) return action.negotiation === 'return' || (!!passage && !action.negotiation);
    if (action.id === passage?.openActionId) return false;
    if (action.negotiation === 'open') return !opened;
    if (action.negotiation) return opened && action.negotiation === 'agree';
    return true;
  }

  function record(state, action) {
    if (action.negotiation === 'open') return {opened:true,receipt:null};
    const agreement = byId.get(action.id);
    return {opened:true,receipt:{...structuredClone(agreement.receipt),offerId:action.id,
      recipientId:targetId,consent:true,elapsed:state.elapsed,revision:state.revision}};
  }

  function project(state) {
    const {opened,receipt} = state.confrontation;
    const agreement = byId.get(receipt?.offerId);
    const phase = state.phase === 'complete' ? 'returned' : receipt ? 'agreed' : opened ? 'offered' : 'unopened';
    let stageCopy = {};
    if (phase === 'returned') stageCopy = copy.returned;
    else if (state.phase === 'explore' && receipt) stageCopy = copy.agreed;
    else if (state.phase === 'explore' && opened) stageCopy = state.position === position ? copy.offered : copy.away;
    return {...stageCopy,version:1,phase,dispute:{...dispute},
      offer:agreement ? {...agreement.offer,id:receipt.offerId} : opened ? {...opening} : null,
      ...(passage ? {passage:passage.project(state)} : {}),
      exchange:structuredClone(receipt),returnGate:receipt ? gate(state,targetId) : null};
  }

  function report(state, score) {
    const {receipt} = state.confrontation;
    const agreement = byId.get(receipt.offerId);
    return {...score({id:receipt.offerId,label:agreement.offer.label,ending:agreement.tier},state.elapsed),
      endingLabel:agreement.offer.label,outcome:{...agreement.outcome},
      handoverSteps:[...receipt.steps,copy.returnedStep]};
  }

  return {initial:() => ({opened:false,receipt:null}),visible,gate,record,project,report,recordPassage:passage?.record};
}

// JSON copy uses only the values already computed by witnessedReport. Omit
// a whole fragment when its account evidence is missing.
function prepareReporting(copy) {
  if (!copy?.digits) return copy;
  const {digits,endingLabel,solutionLabel,result,resultVariants=[]}=copy;
  const valid=s=>typeof s==='string' && !!s.trim();
  const invalid=()=>{throw new TypeError('Invalid report text');};
  if (!Array.isArray(digits) || digits.length!==10 || !digits.every(valid) ||
      ![endingLabel,solutionLabel].every(s=>valid(s)&&s.includes('{paid}')) ||
      !Array.isArray(resultVariants)) invalid();
  function render(parts) {
    if (!Array.isArray(parts) || !parts.length || parts.some(s=>!valid(s) ||
        /[{}]/.test(s.replace(/\{(paid|terms|previous|total|shortfall)\}/g,'')))) invalid();
    const fragments=parts.map(text=>({text,keys:[...text.matchAll(/\{(\w+)\}/g)].map(m=>m[1])}));
    return values=>fragments.filter(f=>f.keys.every(key=>values[key]!=null))
      .map(f=>f.text.replace(/\{(\w+)\}/g,(_,key)=>values[key])).join('');
  }
  return {...copy,formatMoney:({amount,unit})=>(digits[amount]??String(amount))+unit,
    endingLabel:paid=>endingLabel.replaceAll('{paid}',paid),solutionLabel:paid=>solutionLabel.replaceAll('{paid}',paid),
    result:render(result),resultVariants:resultVariants.map(v=>({...v,result:render(v.result)}))};
}

function witnessedReport(state, score, offer, copy, matches) {
  const {exchange} = state.confrontation;
  const knownMoney = fact => fact && state.evidence.includes(fact.evidenceId) ? fact : null;
  const previous = knownMoney(copy.account?.received);
  const promised = knownMoney(copy.account?.promised);
  const unredeemable = knownMoney(copy.account?.unredeemable);
  const {formatMoney} = copy;
  const total = previous && previous.unit === exchange.unit ?
    formatMoney({amount:previous.amount+exchange.amount,unit:exchange.unit}) : null;
  const shortfall = previous && promised && unredeemable && previous.unit === promised.unit &&
    previous.unit === unredeemable.unit && promised.amount-previous.amount === unredeemable.amount &&
    unredeemable.amount > 0 ? formatMoney(unredeemable) : null;
  const paid = formatMoney(exchange);
  const renderResult = copy.resultVariants?.find(variant => matches(state,variant.when))?.result ?? copy.result;
  const notes = copy.notes.filter(note => state.evidence.includes(note.evidenceId)).map(note => note.text);
  const {caseId,profile,breakdown:{cleverBonus,...breakdown}} = score({
    id:exchange.actionId,label:copy.solutionLabel(paid),ending:offer.exchange.tier,
  },state.elapsed);
  return {
    caseId,profile,endingId:exchange.actionId,endingLabel:copy.endingLabel(paid),
    ...(notes.length ? {notes} : {}),
    outcome:{speaker:copy.speaker,quote:copy.quote,
      result:renderResult({paid,previous:previous ? formatMoney(previous) : null,total,shortfall,
        terms:copy.terms?.[exchange.offerId]})},
    handoverSteps:[...offer.exchange.steps,copy.returnedStep],
    witness:{...structuredClone(copy.witness),amount:exchange.amount,unit:exchange.unit},
    breakdown:{...breakdown,configId:copy.configId},
  };
}

// Offers can advance to a witnessed exchange. Return is a separate authorization.
export function createFieldOfferNegotiation(config, {
  rules,places,actors,clues,identity,timeLimit,tiers,validCondition,matches,actorPresent,
}) {
  const {at,target,parties,convene,dispute,offers,prerequisites,alreadyHere,witnessedExchange} = config;
  const hasText = value => typeof value === 'string' && !!value.trim();
  const validReason = reason => hasText(reason?.code) && hasText(reason?.text);
  const invalid = () => { throw new TypeError('Invalid field offers'); };
  if (!places.has(at) || !hasText(target) || !hasText(convene) ||
      !hasText(dispute?.id) || !hasText(dispute?.label) ||
      !Array.isArray(parties) || parties.length < 2 || new Set(parties).size !== parties.length ||
      parties.some(id => !actors.has(id)) ||
      !Array.isArray(prerequisites) || prerequisites.some(gate => !gate ||
        !validCondition(gate.when) || !validReason(gate.reason)) ||
      !validReason(alreadyHere) || !Array.isArray(offers) || !offers.length ||
      offers.some(offer => !hasText(offer?.id) || !hasText(offer.actionId) || !hasText(offer.label) ||
        !hasText(offer.detail) || !hasText(offer.unit) || !Number.isSafeInteger(offer.amount) || offer.amount < 1 ||
        !['offered','agreed'].includes(offer.stage) ||
        (offer.when !== undefined && !validCondition(offer.when)) ||
        (offer.exchange !== undefined && (!hasText(offer.exchange?.actionId) ||
          typeof offer.exchange.consent !== 'boolean' || !Array.isArray(offer.exchange.steps) ||
          !offer.exchange.steps.length || !offer.exchange.steps.every(hasText))))) invalid();

  const byOffer = new Map(offers.map(offer => [offer.id,offer]));
  const byAction = new Map(offers.map(offer => [offer.actionId,offer]));
  const executable = offers.filter(offer => offer.exchange);
  const byExchangeAction = new Map(executable.map(offer => [offer.exchange.actionId,offer]));
  const returnRule = witnessedExchange?.returnRule;
  const reporting = prepareReporting(witnessedExchange?.reporting);
  const handoff = returnRule && rules.find(action => action.id === returnRule.actionId);
  const roles = new Map([[convene,'convene'],
    ...offers.map(offer => [offer.actionId,offer.stage === 'offered' ? 'offer' : 'agree']),
    ...executable.map(offer => [offer.exchange.actionId,'exchange']),
    ...(handoff ? [[handoff.id,'return']] : [])]);
  const fieldRules = rules.filter(a => a.negotiation);
  if (byOffer.size !== offers.length || roles.size !== offers.length+executable.length+1+Number(!!handoff) ||
      offers.some(offer => offer.stage === 'offered' ?
        offer.previousOfferId != null : byOffer.get(offer.previousOfferId)?.stage !== 'offered') ||
      fieldRules.length !== roles.size || fieldRules.some(a => roles.get(a.id) !== a.negotiation ||
        a.at !== at || a.target !== (a.negotiation === 'return' ? returnRule.targetId : target) || a.type !== 'interact' ||
        a.to || a.ending || a.identify || a.instanceId || a.departurePeriod ||
        (a.negotiation === 'exchange' && (!a.requiresConfirmation || a.grant ||
          a.conditionalGrants?.length || a.actorMoves?.length)))) invalid();

  if (Boolean(executable.length) !== Boolean(witnessedExchange)) invalid();
  if (witnessedExchange) {
    const {transfer,witnessId,returnReasons,evidence} = witnessedExchange;
    if (!transfer || transfer.fromId === transfer.toId ||
        !parties.includes(transfer.fromId) || !parties.includes(transfer.toId) ||
        !actors.has(witnessId) || parties.includes(witnessId) ||
        identity?.suspectId !== transfer.fromId || returnRule?.targetId !== transfer.fromId ||
        returnRule.position !== at || !hasText(returnRule.actionId) ||
        !['returnAlreadyUsed','returnNotAuthorized','returnTargetUnavailable'].every(code => hasText(returnReasons?.[code])) ||
        !prerequisites.some(({when}) => when.identified === true) ||
        !prerequisites.some(({when}) => when.actorPresent === witnessId) ||
        !prerequisites.some(({when}) => when.holding?.actorId === transfer.fromId &&
          when.holding.objectId === transfer.objectId) ||
        ![evidence?.id,evidence?.label,evidence?.source,evidence?.sourceLabel,evidence?.sectionLabel].every(hasText) ||
        clues.has(evidence.id) ||
        !Number.isSafeInteger(evidence.sectionIndex) || evidence.sectionIndex < 0 ||
        executable.some(offer => evidence.sectionIndex >= offer.exchange.steps.length)) invalid();
    if (handoff && (handoff.cost !== 0 || handoff.entry !== 'hotspot' || !handoff.requiresConfirmation ||
        handoff.needsAdmission || handoff.requires?.length || handoff.requiresAny || handoff.visibleIf?.length ||
        handoff.visibleWhen || handoff.visibleIfHolding || handoff.blockWhen ||
        handoff.grant || handoff.conditionalGrants?.length || handoff.actorMoves?.length ||
        executable.some(offer => !Object.hasOwn(tiers,offer.exchange.tier)) ||
        ![reporting?.configId,reporting?.speaker,reporting?.quote,reporting?.returnedStep].every(hasText) ||
        ![reporting?.formatMoney,reporting?.endingLabel,reporting?.solutionLabel,reporting?.result]
          .every(fn => typeof fn === 'function') ||
        (reporting.resultVariants !== undefined && (!Array.isArray(reporting.resultVariants) ||
          reporting.resultVariants.some(variant => !variant || !validCondition(variant.when) ||
            typeof variant.result !== 'function'))) ||
        !hasText(reporting.witness?.source) || !Array.isArray(reporting.witness.scope) ||
        !Array.isArray(reporting.notes) || reporting.notes.some(note => !clues.has(note?.evidenceId) || !hasText(note.text)) ||
        Object.values(reporting.account ?? {}).some(fact => !clues.has(fact?.evidenceId) ||
          !Number.isSafeInteger(fact.amount) || fact.amount < 0 || !hasText(fact.unit)))) invalid();
  }
  const passage = returnRule ? createReturnPassage(returnRule,rules,timeLimit,witnessedExchange.returnReasons) : null;

  const together = state => state.confrontation.convened && state.position === at &&
    parties.every(id => actorPresent(state,actors.get(id)));

  function visible(state, action) {
    if (state.confrontation.exchange) return action === handoff || (!!passage && !action.negotiation);
    if (action === handoff || action.id === passage?.openActionId) return false;
    if (!action.negotiation || action.id === convene) return true;
    if (!together(state)) return false;
    const exchange = byExchangeAction.get(action.id);
    if (exchange) return state.confrontation.offerId === exchange.id;
    const offer = byAction.get(action.id);
    return state.confrontation.offerId === (offer.previousOfferId ?? null) &&
      (!offer.when || matches(state,offer.when));
  }

  function blocked(state, action) {
    const missing = prerequisites.find(({when}) => !matches(state,when));
    if (missing) return {...missing.reason};
    return action.id === convene && together(state) ? {...alreadyHere} : null;
  }

  function effects(state, action) {
    const {confrontation} = state;
    if (action.id === convene) return {confrontation:{...confrontation,convened:true}};
    const offer = byExchangeAction.get(action.id);
    if (!offer) return {confrontation:{...confrontation,offerId:byAction.get(action.id).id}};
    const {objectId,fromId,toId} = witnessedExchange.transfer;
    const exchange = {
      offerId:offer.id,actionId:action.id,amount:offer.amount,unit:offer.unit,
      recipientId:fromId,contractHolderId:toId,consent:offer.exchange.consent,
      elapsed:state.elapsed,revision:state.revision,
    };
    return {confrontation:{...confrontation,exchange},objectHolders:{...state.objectHolders,[objectId]:toId}};
  }

  function gate(state, target = returnRule.targetId) {
    const {transfer,returnReasons} = witnessedExchange;
    const receipt = state.confrontation.exchange;
    const offer = byOffer.get(state.confrontation.offerId);
    const recorded = receipt && state.history[receipt.revision-1];
    const proven = receipt && offer?.exchange && state.confirmed && receipt.offerId === offer.id &&
      receipt.actionId === offer.exchange.actionId && (recorded?.id ?? recorded) === receipt.actionId &&
      receipt.amount === offer.amount && receipt.unit === offer.unit && receipt.consent === offer.exchange.consent &&
      receipt.contractHolderId === transfer.toId && state.objectHolders[transfer.objectId] === transfer.toId;
    const occupant = target === returnRule.targetId && actorPresent(state,actors.get(target)) ? target : null;
    const {code,...gate} = inspectReturnGate(returnRule,{
      receipt:proven ? receipt : null,at:state.position,target:occupant,finished:state.phase === 'complete',
      timeLimit,elapsed:state.elapsed,passageOpen:passage?.project(state).open,
    });
    const text = code === 'returnExpired' ? returnReasons[code] ?? '行动时数已耗尽，本次未送还。' : returnReasons[code];
    return {...gate,disabledReason:code ? {code,text} : null};
  }

  function evidence(state) {
    const receipt = state.confrontation.exchange;
    if (!receipt) return null;
    const {id,label,source,sourceLabel,sectionLabel,sectionIndex} = witnessedExchange.evidence;
    const steps = byOffer.get(receipt.offerId).exchange.steps;
    return {id,label,kind:'fact',source,sourceLabel,text:steps.join(' → '),capabilities:[],
      sections:[{label:sectionLabel,text:steps[sectionIndex]}]};
  }

  function project(state) {
    const current = byOffer.get(state.confrontation.offerId);
    const receipt = state.confrontation.exchange;
    const offer = current ? {id:current.id,label:current.label,detail:current.detail,
      amount:current.amount,unit:current.unit} : null;
    const {actionId,...exchange} = receipt ?? {};
    const phase = receipt ? (state.phase === 'complete' ? 'returned' : 'exchanged') : current?.stage ?? 'unopened';
    return {version:1,phase,dispute:{...dispute},offer,
      ...(passage ? {passage:passage.project(state)} : {}),
      exchange:receipt ? {...exchange,steps:[...current.exchange.steps]} : null,
      returnGate:receipt ? gate(state) : null};
  }

  return {
    initial:() => ({offerId:null,convened:false,...(witnessedExchange ? {exchange:null} : {})}),
    visible,blocked,effects,project,evidence,gate,recordPassage:passage?.record,
    report:(state,score) => witnessedReport(state,score,byOffer.get(state.confrontation.offerId),reporting,matches),
    requiresConfirmation:action => action.requiresConfirmation === true,
    leave:state => ({...state.confrontation,convened:false}),
  };
}
