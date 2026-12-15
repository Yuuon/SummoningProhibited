import {derivedEvidenceSource} from './evidence-origin.mjs';

// Static sites only. Movement protocols require their own validated capabilities.
export function createWorldFieldwork(rule,{assert,only,index,records,facts,places,entities,subject,openedBySubject}) {
  assert(only(rule,['topics','actors','anchors','relocations','routes'])&&
    Object.entries(rule).every(([name,list])=>name==='topics'||Array.isArray(list)&&!list.length));
  const topics=index(rule.topics);
  const has=(s,list=[])=>list.every(id=>s.evidence.includes(id));
  for(const row of topics.values()) {
    assert(only(row,['id','target','at','kind','records','requires','visibleWith','hideWith',
      'independent','requiresOpened','requiresIdentity','cost'])&&places.has(row.at)&&entities.get(row.target)?.at===row.at&&
      ['read','ask'].includes(row.kind)&&records(row.records)&&row.records.length>0&&
      records(row.requires??[])&&records(row.visibleWith??[])&&records(row.hideWith??[])&&
      (row.requiresOpened===undefined||row.requiresOpened===true&&row.requiresIdentity===true)&&
      (row.requiresIdentity===undefined||row.requiresIdentity===true&&row.target===subject)&&
      (row.cost===undefined||Number.isSafeInteger(row.cost)&&row.cost>0));
    for(const id of row.records) {
      const peers=[...topics.values()].filter(t=>t.records.includes(id));
      const fact=facts.get(id);
      assert(peers.some(t=>t.target===fact.source));
      if(peers.length===1) assert(row.independent===undefined);
      else assert(row.independent===true&&row.records.length===1&&fact.kind==='fact'&&!fact.identifies&&
        derivedEvidenceSource(fact)===null);
    }
  }

  function candidates(s,target,add) {
    for(const topic of topics.values()) if(topic.target===target&&topic.at===s.position&&has(s,topic.visibleWith)&&
      (!topic.requiresIdentity||s.verified===subject)&&(!topic.requiresOpened||openedBySubject(s))&&
      !(topic.hideWith??[]).some(id=>s.evidence.includes(id))) {
      add(topic.kind,target,{variant:topic.id,discovery:topic.records,cost:topic.cost,
        completed:topic.independent?s.history.some(({event})=>
          event.type==='researched'&&event.target===target&&event.variant===topic.id):has(s,topic.records),
        blocked:has(s,topic.requires)?null:'须先核查相关材料。'});
    }
  }
  const origins=new Map([...topics.values()].map(({kind,target,id,at,records,requiresIdentity,requiresOpened})=>
    [[kind,target,id].join(':'),{kind,target,at,variant:id,facts:records,requiresIdentity,requiresOpened}]));
  return {origins,candidates};
}
