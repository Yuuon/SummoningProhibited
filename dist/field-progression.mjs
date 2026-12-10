// A case that opts in can establish control at one declared site. A lead, a
// verified identity and a safe opportunity to return someone are separate states.
export function createFieldProgression(config, {rules,places,hotspots,identity,validCondition,matches,isPresent}) {
  const {position,targets,submissionWhen,legacySubmissionWhen,legacySnapshot,safeWhen,copy,report} = config;
  const roles = ['select','negotiate','secure','engage','subdue','return'];
  const actions = rules.filter(action => action.progression);
  const checks = rules.filter(action => action.identify);
  const legacyConfrontationActions = legacySnapshot?.confrontationActions ?? [];
  const roleSet = id => actions.filter(action => action.target === id).map(action => action.progression);
  const text = value => typeof value === 'string' && value.trim();
  const condition = value => validCondition(value) &&
    Boolean(value.requires?.length || value.completedAction);
  const outcome = value => text(value?.label) && text(value?.result) &&
    Array.isArray(value.steps) && value.steps.length && value.steps.every(text);
  if (config.allowControlledReturn !== true || !places.has(position) ||
      !Array.isArray(targets) || !targets.length || new Set(targets).size !== targets.length ||
      !targets.includes(identity?.suspectId) || !condition(submissionWhen) || !condition(safeWhen) ||
      (legacySubmissionWhen !== undefined && !condition(legacySubmissionWhen)) ||
      (legacySnapshot !== undefined && (!text(legacySnapshot?.targetId) ||
        targets.includes(legacySnapshot.targetId) || !text(legacySnapshot.refusedFeedback))) ||
      !Array.isArray(legacyConfrontationActions) || legacyConfrontationActions.some(id =>
        !rules.some(a => a.id === id && a.afterIdentity && !a.negotiation && !a.identify)) ||
      !['selected','refused','submitted','engaged','restrained','secured','unverified','unsafe','ready'].every(key => text(copy?.[key])) ||
      !outcome(report?.submission) || !outcome(report?.restraint) ||
      rules.some(action => action.ending) ||
      actions.length !== roles.length * targets.length ||
      targets.some(id => !roles.every(role => roleSet(id).includes(role))) ||
      actions.some(a => a.at !== position || a.type !== 'interact' || a.entry !== 'hotspot' ||
        !a.requireTarget || !hotspots[position].some(point => point.id === a.target && point.actions.includes(a.id)) ||
        !(a.progression === 'return' ? a.cost === 0 : Number.isSafeInteger(a.cost) && a.cost > 0) ||
        !text(a.label) ||
        ['afterIdentity','identify','negotiation','requires','requiresAny','visibleIf','visibleWhen','visibleIfHolding','blockWhen',
          'needsAdmission','instanceId','to','grant','alsoGrant','conditionalGrants','actorMoves','adjust','ending',
          'encounter','departurePeriod','labelVariants','publicHintVariants','rewardInstanceId'].some(key => Object.hasOwn(a,key)))) {
    throw new TypeError('Invalid controlled field progression');
  }
  if (checks.length !== targets.length || identity.candidateCheck?.candidates.length !== targets.length ||
      targets.some(id => !checks.some(a => a.at === position && a.target === id && a.candidateId === id)) ||
      checks.some(a => a.label !== checks[0].label || a.cost !== checks[0].cost ||
        a.cost !== identity.candidateCheck.incorrectCost ||
        ['afterIdentity','visibleIf','visibleWhen','requires','requiresAny','blockWhen','visibleIfHolding',
          'needsAdmission','labelVariants','departurePeriod'].some(key => Object.hasOwn(a,key)))) {
    throw new TypeError('Identity checks must expose the same candidate options');
  }
  for (const role of roles) {
    const options = actions.filter(a => a.progression === role);
    if (options.some(a => a.label !== options[0].label || a.cost !== options[0].cost)) {
      throw new TypeError('Candidate actions must expose the same label and cost');
    }
  }

  const initial = () => ({selected:null,verified:null,stage:'idle',control:null,feedback:null});
  const busy = state => ['submitted','engaged','controlled'].includes(state.progression.stage);

  function visible(state, action) {
    const {selected,stage} = state.progression;
    if (state.confrontation.receipt || !isPresent(state,action.target)) return false;
    if (action.progression === 'select') return selected !== action.target;
    if (selected !== action.target) return false;
    switch (action.progression) {
      case 'negotiate':
      case 'engage': return stage === 'idle';
      case 'secure': return stage === 'submitted';
      case 'subdue': return stage === 'engaged';
      case 'return': return stage === 'controlled';
      default: return false;
    }
  }

  function returnBlock(state, target) {
    const {selected,verified,control} = state.progression;
    if (state.position !== position || target !== selected || selected !== verified ||
        verified !== identity.suspectId || control?.target !== verified || !isPresent(state,verified) ||
        !matches(state,safeWhen)) return {code:'returnConditionsUnmet',text:copy.unsafe};
    return null;
  }

  function blocked(state, action) {
    return action.progression === 'return' ? returnBlock(state,action.target) : null;
  }

  function record(before,after,action,entry) {
    const prior = before.progression;
    const {target,progression:role} = action;
    const result = (changes,key) => ({...prior,...changes,feedback:copy[key]});
    const settleControl = (resolution,key) => result({stage:'controlled',verified:target,
      control:{target,resolution,elapsed:after.elapsed,revision:after.revision}},key);
    switch (role) {
      case 'select': return {...initial(),selected:target,feedback:copy.selected};
      case 'negotiate': {
        // Earlier pilot saves recorded negotiations by ID alone. New commands
        // carry their target in the ledger and use the current evidence rule.
        const requirement = typeof entry === 'string' ? legacySubmissionWhen ?? submissionWhen : submissionWhen;
        if (!matches(before,requirement)) return result({},'refused');
        return target === identity.suspectId
          ? result({stage:'submitted',verified:target},'submitted')
          : result({},'unverified');
      }
      case 'secure': return settleControl('submission','secured');
      case 'engage': return result({stage:'engaged'},'engaged');
      case 'subdue': return target === identity.suspectId
        ? settleControl('restraint','restrained')
        : result({stage:'idle'},'unverified');
      default: return prior;
    }
  }

  function leave(state) {
    return {...initial(),selected:state.progression.selected};
  }

  function project(state,lastAction) {
    const {selected,verified,stage} = state.progression;
    const ready = state.phase === 'explore' && stage === 'controlled' && !returnBlock(state,selected);
    const lastFeedback = lastAction?.progression ? state.progression.feedback : lastAction?.notice;
    return {selected,verified,stage,feedback:ready ? copy.ready : lastFeedback ?? null};
  }

  function earlyRecognitionTarget(action) {
    if (!legacySnapshot) return null;
    return action.candidateId === identity.suspectId ? legacySnapshot.targetId : action.candidateId;
  }

  function earlySnapshot(state) {
    // Render only the old spellings from the verified replay, never from the save
    // being compared. Receipts and reports must still match in full.
    if (!legacySnapshot) return null;
    const {selected,verified,control,feedback} = state.progression;
    const oldTarget = id => id === identity.suspectId ? legacySnapshot.targetId : id;
    const receipt = state.confrontation.receipt;
    const authorization = state.report?.returnAuthorization;
    return {...state,
      progression:{...state.progression,selected:oldTarget(selected),verified:oldTarget(verified),
        control:control && {...control,target:oldTarget(control.target)},
        feedback:feedback === copy.refused ? legacySnapshot.refusedFeedback : feedback},
      ...(receipt ? {confrontation:{...state.confrontation,
        receipt:{...receipt,recipientId:oldTarget(receipt.recipientId)}}} : {}),
      ...(authorization ? {report:{...state.report,
        returnAuthorization:{...authorization,target:oldTarget(authorization.target)}}} : {}),
    };
  }

  function result(state,action,score) {
    const {target,resolution} = state.progression.control;
    const {label,steps,result} = report[resolution];
    return {...score({id:action.id,label,ending:'other'},state.elapsed),
      endingLabel:label,outcome:{result},handoverSteps:[...steps],
      returnAuthorization:{kind:'controlled',resolution,target,consent:false}};
  }

  return {initial,busy,visible,blocked,record,leave,project,earlySnapshot,earlyRecognitionTarget,result,
    earlyConfrontationAction:id => legacyConfrontationActions.includes(id)};
}
