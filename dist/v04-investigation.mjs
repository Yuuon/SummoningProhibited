// Resolve authored beats once, before a new slot can accept its first command.
export function prepareInvestigation(pack,{validCondition,matches}={}) {
  const data=pack.investigation;
  if (!data?.investigationSpeakers) {
    if (data?.investigationBeats && Object.keys(data.investigationBeats).length &&
        typeof data.investigationSpeakerLabel!=='function') throw new TypeError('案包缺少对白说话者表。');
    return data;
  }
  function scriptFor(actionId,script) {
    const action=pack.actions.find(a=>a.id===actionId) ?? pack.edges.find(e=>e.id===actionId);
    if (!action || !Array.isArray(script) || !script.length) throw new TypeError('对白动作无效：'+actionId);
    return script.map(([id,text,override])=>{
      const speaker=Object.hasOwn(data.investigationSpeakers,id) && data.investigationSpeakers[id];
      const mode=override ?? speaker?.mode ?? 'speech';
      const role=speaker?.role ?? 'field';
      const anchorId=speaker?.anchorId;
      if (!speaker || typeof speaker.label!=='string' || !speaker.label.trim() ||
          (speaker.confirmedLabel!==undefined && !speaker.confirmedLabel?.trim()) ||
          typeof text!=='string' || !text.trim() || !['speech','thought'].includes(mode) ||
          !['field','player'].includes(role)) throw new TypeError('对白说话者或类型无效：'+id);
      if (anchorId!==undefined && !pack.hotspots[action.at ?? action.from]?.some(p=>p.id===anchorId)) {
        throw new TypeError('对白锚点不在行动现场：'+anchorId);
      }
      return {speakerId:id,speakerLabel:speaker.label,mode,role,text,...(anchorId ? {anchorId} : {})};
    });
  }
  const scripts=Object.create(null);
  for (const [id,beats] of Object.entries(data.investigationBeats ?? {})) scripts[id]=scriptFor(id,beats);
  const variants=Object.create(null);
  for (const [id,{when,after=false,beats}] of Object.entries(data.investigationBeatVariants ?? {})) {
    if (!validCondition(when) || typeof after!=='boolean') throw new TypeError('对白条件无效：'+id);
    variants[id]={when:(a,b)=>matches(after?b:a,when),beats:scriptFor(id,beats)};
  }
  const conditions=data.investigationConditions??[];
  for (const {key,at,when} of conditions) {
    if (!key || !pack.nodes.some(n=>n.id===at) || !validCondition(when)) throw new TypeError('调查条件无效');
  }
  return {...data,declaredBeats:scripts,investigationBeatVariants:variants,
    investigationConditions:s=>conditions.filter(c=>c.at===s.position&&matches(s,c.when)).map(c=>c.key)};
}

export function investigationScene(before, after, actionId, data, extraAcquisitions = []) {
  if (after.phase === 'failed') return null;
  const {investigationBackdrops,investigationBeats,investigationBeatVariants,
    investigationFeedback,investigationSpeakerLabel,investigationThoughtSpeaker} = data;
  const variant = investigationBeatVariants?.[actionId];
  const script = variant?.when(before,after) ? variant.beats : (data.declaredBeats ?? investigationBeats)?.[actionId];
  if (!script) return null;
  const beats = data.declaredBeats ? structuredClone(script) : script.map(([speakerId,text,mode]) => ({
    mode:mode ?? (speakerId === investigationThoughtSpeaker ? 'thought' : 'speech'), speakerId,
    speakerLabel:investigationSpeakerLabel(speakerId,before), text,
  }));
  const source = investigationBackdrops?.[actionId];
  const backdrop = structuredClone(typeof source === 'function' ? source(before,after) : source);
  if (data.declaredBeats) {
    if (before.confirmed) for (const beat of beats)
      beat.speakerLabel=data.investigationSpeakers[beat.speakerId].confirmedLabel??beat.speakerLabel;
    for (const point of backdrop?.hotspots??[]) {
      if (before.confirmed && point.confirmedLabel) point.label=point.confirmedLabel;
      delete point.confirmedLabel;
    }
  }
  const scene = {version:1, revision:after.revision, actionId, beats, feedback:investigationFeedback?.(before,after,actionId) ?? [],
    ...(backdrop ? {backdrop} : {})};
  const acquired = [...after.evidence.filter(id => !before.evidence.includes(id)),...extraAcquisitions];
  return associateEvidenceDialogue(scene,acquired,data.evidenceDialogueCuts?.[actionId]);
}

const dialogueSources = new WeakMap();

// Cuts are authored, zero-based, end-exclusive beat ranges. Without cuts the
// verified acquiring event can establish only a shared source for its new cards.
export function associateEvidenceDialogue(scene, acquired, cuts, {includeThoughts=false}={}) {
  if (!scene || !acquired.length) return scene;
  const evidenceDialogue = [...new Set(acquired)].flatMap(id => {
    const range = cuts ? Object.hasOwn(cuts,id) && cuts[id] : [0,scene.beats.length];
    if (!Array.isArray(range) || range.length !== 2) return [];
    const [start,end] = range;
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || end > scene.beats.length) return [];
    if (!includeThoughts && !scene.beats.slice(start,end).some(beat => beat.mode === 'speech')) return [];
    return [{id,start,end}];
  });
  if (evidenceDialogue.length) dialogueSources.set(scene,evidenceDialogue);
  return scene;
}

export function withSceneContext(scene, context) {
  if (!scene) return scene;
  const result = {...scene,...context};
  const sources = dialogueSources.get(scene);
  if (sources) dialogueSources.set(result,sources);
  return result;
}

export function collectEvidenceDialogue(reviews, scene) {
  const sources = dialogueSources.get(scene) ?? [];
  for (const {id,start,end} of sources) {
    if (reviews.has(id)) continue;
    const shared = sources.some(other => other.id !== id && start === other.start && end === other.end);
    // Feedback and backdrops may describe events beyond the clip and aren't replayed.
    reviews.set(id,{scene:{version:scene.version,revision:scene.revision,actionId:scene.actionId,
      beats:scene.beats.slice(start,end),feedback:[]},shared});
  }
}

export function forgetRemovedEvidenceDialogue(reviews, beforeIds = [], afterIds = []) {
  for (const id of beforeIds) {
    if (!afterIds.includes(id)) reviews.delete(id);
  }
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
