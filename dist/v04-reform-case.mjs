import {REFORM_ITEMS,reformCases} from './reform.mjs';
import {MAX_TIME} from './game.mjs';

import {gridItem} from './v1-field-data.mjs';
export {gridItem};

export const clamp = gridItem(REFORM_ITEMS.clamp,'bureau');
export const gauge = gridItem(REFORM_ITEMS.gauge,'world');
export const gaugeExchangePoints = REFORM_ITEMS.gauge.tradeIn;
export const reformProfiles = Object.freeze(Object.keys(reformCases));

// Quickest independent proof is the copy plus the field witness. Identification costs zero.
export const reformBaseline = ['reform-copy','reform-witness','identify','reform-wish',
  'go-control','reform-condition','go-works','ideal'];

export function reformPack(profile, wording = {}) {
  const source = reformCases[profile];
  const settlement = 'reform-filed';
  const nodes = Object.entries(source.places).map(([id,p],i) => ({
    id,label:p.name,description:p.description,image:p.image,x:.24+i*.49,y:.46,
  }));
  nodes.push({id:settlement,label:'泵站结案',terminal:true,x:.24,y:.74,
    description:'送返已经完成，泵站交接结果已记入案卷。',image:source.places[source.start].image});
  const evidence = Object.entries(source.evidence).map(([id,{title,...e}]) => ({
    id,label:title,...e,sourceLabel:source.sources[e.source],
  }));
  const candidates = Object.entries(source.people).map(([id,p]) => ({id,label:p.name,detail:p.detail}));
  const hotspots = Object.fromEntries(Object.entries(source.hotspots).map(([at,points]) =>
    [at,points.map(p => ({...p,actions:[...p.actions]}))]));
  hotspots[settlement] = [];
  const actions = [], edges = [], targets = [];
  const proof = source.proof;
  const proofHints = {identityProofRequired:source.identityRule.insufficient};

  for (const [at,list] of Object.entries(source.actions)) {
    for (const a of list) {
      const point = hotspots[at].find(p => p.actions.includes(a.id));
      const action = {id:a.id,at,target:point.id,label:a.label,cost:a.cost,requires:a.requires?.evidence};
      if (a.op === 'travel') {
        const place = source.places[a.to];
        edges.push({id:a.id,from:at,to:a.to,cost:a.cost,label:a.label ?? '前往'+place.name,
          detail:a.detail ?? place.description,...(wording.arrival ? {notice:a.notice ?? wording.arrival(place.name)} : {})});
      } else if (a.op === 'collect') {
        const clue = source.evidence[a.evidence];
        const detail = a.group === 'item' ? (a.requires ? '比对召唤残响。' : '记录现场痕迹。') :
          a.group === 'talk' ? '了解当事人的说法。' : '查看现场记录。';
        const required = a.requires?.evidence;
        const publicHints = required && wording.requiresEvidence ? {
          evidenceRequired:wording.requiresEvidence(required.map(id => source.evidence[id].title)),
        } : undefined;
        actions.push({...action,group:a.group,grant:a.evidence,detail,notice:clue.text,...(publicHints ? {publicHints} : {}),
          ...(a.itemId ? {type:'use',instanceId:a.itemId,allowExpiry:true} : {})});
        if (a.itemId) targets.push({id:point.id,at,label:a.target,protocol:'summoning-echo'});
      } else {
        actions.push({...action,ending:a.optimal ? 'optimal' : 'other',afterIdentity:true,detail:a.detail,
          notice:a.notice,outcome:{result:a.summary},endingPresentation:{
            endingLabel:a.label,summary:a.summary,notice:a.notice,
            localConsequences:{relation:a.deltas?.relation ?? 0,exposure:a.deltas?.exposure ?? 0},
          },
          ...(a.rewards?.length ? {rewardInstanceId:a.rewards[0]} : {})});
      }
    }
    const fileId = 'reform-file-'+at;
    const fileActions = candidates.map(p => ({
      id:'identify-'+at+'-'+p.id,at,target:fileId,label:'提交身份 · '+p.label,cost:0,
      identify:true,candidateId:p.id,entry:'case-file',publicHints:proofHints,
      detail:'选一条身份事实提交。误判消耗 1 时。',
      notice:p.id === source.truth ? (wording.confirmed?.(p.label) ?? '已确认被召唤者：'+p.label+'。请回前庭选择收尾方式。') :
        '身份确认没有通过。现有案卷尚不能支持你把此人列为被召唤者。',
    }));
    const wait = {id:'wait-'+at,at,target:fileId,label:'原地等候',cost:1,wait:true,
      detail:'让当地时间推进。',notice:'你停了一会儿，看看周围动静。'};
    actions.push(...fileActions,wait);
    hotspots[at].push({id:fileId,label:'调查案卷',kind:'folder',u:.08,v:.80,mode:'visible',
      actions:[...fileActions,wait].map(a => a.id)});
  }

  const thought = 'investigator';
  const investigation = {
    investigationThoughtSpeaker:thought,
    investigationSpeakerLabel:id => source.people[id]?.name ?? source.speakerLabels[id] ?? '调查员',
    investigationBeats:Object.fromEntries(actions.map(a => {
      const line = source.dialogue[a.id];
      return [a.id,[[line?.speaker ?? thought,a.outcome?.result ?? a.notice,line?.mode ?? 'thought']]];
    })),
    investigationBackdrops:Object.fromEntries(actions.map(a => {
      const {image,description} = source.places[a.at];
      return [a.id,{image,description,hotspots:hotspots[a.at].map(({actions,...p}) => p)}];
    })),
    investigationBeatVariants:{},investigationFeedback:() => [],
    investigationCards:Object.fromEntries(evidence.map(e => [e.id,{
      lane:proof.includes(e.id) ? 'identity' : 'terms',title:e.label,summary:e.text,keywords:[e.label],
    }])),
    investigationLanes:[{id:'identity',label:'谁被召唤'},{id:'terms',label:'泵站的交接'}],
    investigationLeads:[],investigationLinks:[],
  };

  const costs = new Map([...actions,...edges].map(a => [a.id,a.cost]));
  const parTime = reformBaseline.reduce((elapsed,id) => elapsed+(id === 'identify' ? 0 : costs.get(id)),0);
  return {id:'reform',profile,configId:'reform-v04-'+profile,version:'v04-reform-s1',
    contractVersion:'0.4',title:source.name,regionId:'reform-works',intro:source.intro,
    start:source.start,settlement,timeLimit:MAX_TIME,parTime,
    scoringPolicy:{id:'v04-base-time',base:{other:70,optimal:90},pointsPerUnit:2},
    identityRule:{suspectId:source.truth,proof,sources:[...new Set(proof.map(id => source.evidence[id].source))],
      candidateCheck:{candidates,minSources:source.identityRule.minSources,incorrectCost:1}},
    inventory:{items:[clamp,gauge],initial:[clamp.instanceId],discardable:[],endpoints:[],targets,
      tools:[{instanceId:clamp.instanceId,protocol:'summoning-echo',removeWhenEmpty:false}]},
    nodes,edges,evidence,actions,hotspots,investigation,
  };
}
