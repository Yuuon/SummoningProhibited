import {
  investigationBackdrops, investigationBeats, investigationBeatVariants, investigationCards, investigationFeedback,
  investigationLanes, investigationLeads, investigationLinks, investigationSpeakerLabel,
} from './v04-desire-case.mjs';

export function investigationScene(before, after, actionId) {
  if (after.phase === 'failed') return null;
  const variant = investigationBeatVariants[actionId];
  const script = variant?.when(before,after) ? variant.beats : investigationBeats[actionId];
  if (!script) return null;
  const beats = script.map(([speakerId,text]) => ({
    mode:speakerId === 'investigator' ? 'thought' : 'speech', speakerId,
    speakerLabel:investigationSpeakerLabel(speakerId,before), text,
  }));
  const backdrop = investigationBackdrops[actionId];
  return {version:1, revision:after.revision, actionId, beats, feedback:investigationFeedback(before,after,actionId),
    ...(backdrop ? {backdrop:structuredClone(backdrop)} : {})};
}

export function projectInvestigation(state, entries) {
  const cards = entries.map(({id,kind,source,sourceLabel,derivedFrom,sections}) => {
    const {lane,title,summary,keywords} = investigationCards[id];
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
      if (visible(rule.anchor) && rule.showWhen.every(acquired) && !rule.hideWhen.some(acquired) &&
          (!best.has(rule.lane) || rule.priority > best.get(rule.lane).priority)) {
        best.set(rule.lane,rule);
      }
    }
  }
  const lanes = investigationLanes.map(lane => ({...lane}));
  const leads = [];
  for (const {id:lane} of lanes) {
    if (best.has(lane)) {
      const {id,anchor,text} = best.get(lane);
      leads.push({id,lane,anchor:{...anchor},text});
    }
  }
  return {version:1, board:{lanes,cards,links,leads}};
}
