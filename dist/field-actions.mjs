export const fieldCategories = {
  talk:'交谈', inspect:'检查', item:'使用道具', navigate:'移动',
  wait:'等待', pickup:'拾取', identify:'指认', action:'行动',
};

export function describeFieldChoice(rule, variant, presentation, order) {
  const declared = presentation?.declaredBeats?.[rule.id];
  const script = presentation?.investigationBeats?.[rule.id];
  const [speaker,, mode] = script?.[0] ?? [];
  const firstMode = declared?.[0]?.mode ?? (speaker && (mode ??
    (speaker === presentation.investigationThoughtSpeaker ? 'thought' : 'speech')));
  const group = variant?.category ?? rule.category ?? rule.group;
  const type = rule.type;
  const tool = type === 'use' || type === 'pairMatch';
  const category = rule.negotiation === 'return' ? 'action' :
    Object.hasOwn(fieldCategories, group) ? group :
    tool ? 'item' : type === 'travel' ? 'navigate' : rule.wait || type === 'wait' ? 'wait' :
    type === 'pickup' ? 'pickup' : rule.identify || type === 'identify' ? 'identify' :
    type === 'talk' ? 'talk' : type === 'inspect' ? 'inspect' :
    firstMode === 'thought' ? 'inspect' : firstMode === 'speech' ? 'talk' : 'action';
  const first = declared?.[0];
  const authoredSpeech = first?.role === 'player' && first.mode === 'speech' ? first.text :
    speaker && speaker === presentation?.investigationThoughtSpeaker && mode === 'speech' ? script[0][1] : null;
  return {
    category, order, node:variant?.fieldNode ?? null,
    repeatable:Boolean(rule.repeat || rule.wait || rule.negotiation === 'convene' || rule.identify ||
      rule.encounter || tool || ['travel','wait','pickup','discard','rearrange','identify'].includes(type)),
    text:variant?.choiceText ?? rule.choiceText ?? (category === 'talk' ? authoredSpeech : null),
  };
}

export const fieldChoiceKey = action => JSON.stringify([action.id,action.fieldChoice?.node ?? null]);
export function fieldCategory(action) {
  const group = action.fieldChoice?.category ?? action.group;
  return Object.hasOwn(fieldCategories,group) ? group : 'action';
}

export function createFieldHistory() {
  return {records:[],evidence:new Map()};
}

export function collectFieldRecord(history, record) {
  if (record) history.records.push(record);
}

export function acquireFieldRecords(state,event,records) {
  const acquired = records.filter(id => !state.evidence.includes(id));
  state.evidence = [...new Set([...state.evidence,...acquired])];
  event.facts = [...new Set(acquired)];
  return event.facts;
}

export function observeFieldObject(state,event,entity) {
  event.type = 'observed';
  return acquireFieldRecords(state,event,entity.records??[]);
}

function replayOption(record) {
  const {action,scene,revision} = record;
  return {
    ...action,
    key:JSON.stringify(['review',revision,action.id]),
    label:action.fieldChoice?.text ?? action.label,
    record,
    status:scene || record.feedback?.length ? 'review' : 'unavailable',
  };
}

export function fieldOptions(target, actions, records, selectedItem) {
  const options = [];
  const added = new Set();
  const publicHistory = target.mode === 'visible' ? records.filter(r=>r.targetId===target.id) : [];
  for (const action of actions) {
    const key = fieldChoiceKey(action);
    if (!action.fieldChoice?.repeatable && records.some(r => r.key === key)) {
      const match = publicHistory.find(r => r.key === key);
      if (match) {
        options.push(replayOption(match));
        added.add(key);
      }
      continue;
    }
    if (action.disabledCode === 'alreadyDone') continue;
    if (target.mode !== 'visible' && (action.disabled || (action.group === 'item' && selectedItem !== action.itemId))) continue;
    const tool = action.v03Type === 'use' || action.v03Type === 'pairMatch';
    if (tool && !action.toolName && !action.itemId) continue;
    const category = fieldCategory(action);
    if (action.disabled && !action.fieldChoice?.publicBlocked && (category === 'talk' || category === 'action')) {
      options.push({
        key:JSON.stringify(['locked',options.length]),
        label:'条件不足',
        fieldChoice:{category,order:action.fieldChoice?.order},
        status:'locked',
        disabled:true,
        redacted:true,
      });
      continue;
    }
    options.push({
      ...action,
      key,
      label:action.fieldChoice?.text ?? action.label,
      ...(tool && action.fieldChoice?.text ? {context:action.label} : {}),
      status:action.disabled ? 'locked' : 'execute',
    });
  }
  for (const record of publicHistory) {
    if (added.has(record.key) || (record.action.fieldChoice?.repeatable && !record.scene && !record.feedback?.length)) continue;
    options.push(replayOption(record));
    if (!record.action.fieldChoice?.repeatable) added.add(record.key);
  }
  return options.sort((left,right) => (left.fieldChoice?.order ?? 0) - (right.fieldChoice?.order ?? 0));
}

export function archiveOptions(records) {
  return records.filter(record => !record.acquired.length &&
    (record.scene?.beats.some(beat => beat.mode === 'speech') ||
      (!record.scene && record.targetId && fieldCategory(record.action) === 'talk' &&
        record.feedback?.some(text => typeof text === 'string' && text.trim()))))
    .map(record => ({...replayOption(record), context:record.targetLabel ?? record.positionLabel}));
}
