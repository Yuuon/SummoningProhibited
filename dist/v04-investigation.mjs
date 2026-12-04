// Resolve authored beats once, before a new slot can accept its first command.
export function prepareInvestigation(pack) {
  const data=pack.investigation;
  if (!data?.investigationSpeakers) {
    if (data?.investigationBeats && Object.keys(data.investigationBeats).length &&
        typeof data.investigationSpeakerLabel!=='function') throw new TypeError('案包缺少对白说话者表。');
    return data;
  }
  const scripts=Object.create(null);
  for (const [actionId,script] of Object.entries(data.investigationBeats ?? {})) {
    const action=pack.actions.find(a=>a.id===actionId) ?? pack.edges.find(e=>e.id===actionId);
    if (!action || !Array.isArray(script) || !script.length) throw new TypeError('对白动作无效：'+actionId);
    scripts[actionId]=script.map(([id,text,override])=>{
      const speaker=Object.hasOwn(data.investigationSpeakers,id) && data.investigationSpeakers[id];
      const mode=override ?? speaker?.mode ?? 'speech';
      const role=speaker?.role ?? 'field';
      const anchorId=speaker?.anchorId;
      if (!speaker || typeof speaker.label!=='string' || !speaker.label.trim() ||
          typeof text!=='string' || !text.trim() || !['speech','thought'].includes(mode) ||
          !['field','player'].includes(role)) throw new TypeError('对白说话者或类型无效：'+id);
      if (anchorId!==undefined && !pack.hotspots[action.at ?? action.from]?.some(p=>p.id===anchorId)) {
        throw new TypeError('对白锚点不在行动现场：'+anchorId);
      }
      return {speakerId:id,speakerLabel:speaker.label,mode,role,text,...(anchorId ? {anchorId} : {})};
    });
  }
  return {...data,declaredBeats:scripts};
}

export function investigationScene(before, after, actionId, data) {
  if (after.phase === 'failed') return null;
  const {investigationBackdrops,investigationBeats,investigationBeatVariants,
    investigationFeedback,investigationSpeakerLabel,investigationThoughtSpeaker} = data;
  const variant = investigationBeatVariants?.[actionId];
  const declared = data.declaredBeats?.[actionId];
  const script = variant?.when(before,after) ? variant.beats : investigationBeats?.[actionId];
  if (!declared && !script) return null;
  const beats = declared ? structuredClone(declared) : script.map(([speakerId,text,mode]) => ({
    mode:mode ?? (speakerId === investigationThoughtSpeaker ? 'thought' : 'speech'), speakerId,
    speakerLabel:investigationSpeakerLabel(speakerId,before), text,
  }));
  const source = investigationBackdrops?.[actionId];
  const backdrop = typeof source === 'function' ? source(before,after) : source;
  return {version:1, revision:after.revision, actionId, beats, feedback:investigationFeedback?.(before,after,actionId) ?? [],
    ...(backdrop ? {backdrop:structuredClone(backdrop)} : {})};
}

export function projectInvestigation(state, entries, data, stage = null) {
  const {investigationCards,investigationLanes,investigationLeads,investigationLinks} = data;
  const cards = entries.map(({id,kind,source,sourceLabel,derivedFrom,sections}) => {
    const {lane,title,summary,keywords} = data.investigationCard?.(id,state) ?? investigationCards[id];
    return {id,lane,kind,title,summary,source,sourceLabel,keywords:[...keywords],stackId:source,
      derivedFrom:derivedFrom ?? null, sections:(sections ?? []).map(section => ({...section}))};
  });
  const byId = new Map(cards.map(card => [card.id,card]));
  const visible = ({cardId,keyword}) => byId.get(cardId)?.keywords.includes(keyword);
  const known = new Set(byId.keys());
  // The exhausting command is logged for save verification but never completes its action.
  const completed = state.phase === 'failed' ? state.history.slice(0,-1) : state.history;
  for (const step of completed) known.add('@' + (step.id ?? step));
  if (state.confirmed) known.add('#confirmed');
  if (stage) known.add('#' + stage);
  for (const term of data.investigationConditions?.(state) ?? []) known.add(term);
  const acquired = term => known.has(term);

  const links = [];
  for (const {id,from,to,label,requires} of investigationLinks) {
    if (visible(from) && visible(to) && requires.every(acquired)) {
      links.push({id,from:{...from},to:{...to},label});
    }
  }
  const best = new Map();
  if (state.phase === 'explore') {
    for (const rule of investigationLeads) {
      if ((!rule.anchor || visible(rule.anchor)) && rule.showWhen.every(acquired) && !rule.hideWhen.some(acquired) &&
          (!best.has(rule.lane) || rule.priority > best.get(rule.lane).priority)) {
        best.set(rule.lane,rule);
      }
    }
  }
  const lanes = investigationLanes.map(lane => {
    const rule = best.get(lane.id);
    return {...lane,...(stage || data.showLanePrompts ? {prompt:rule ? {question:rule.question,hint:rule.text} : null} : {})};
  });
  const leads = [];
  for (const {id:lane} of lanes) {
    const {id,anchor,text} = best.get(lane) ?? {};
    if (anchor) {
      leads.push({id,lane,anchor:{...anchor},text});
    }
  }
  return {version:1, board:{lanes,cards,links,leads}};
}
