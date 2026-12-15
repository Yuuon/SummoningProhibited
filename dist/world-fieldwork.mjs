import {derivedEvidenceSource} from './evidence-origin.mjs';

// Static sites only. Movement protocols require their own validated capabilities.
export function createWorldFieldwork(rule,{assert,only,index,records,facts,places,entities,subject,openedBySubject,
  participants,present,items,shared}) {
  assert(only(rule,['topics','actors','anchors','relocations','routes',...(shared?['pickups']:[])])&&
    Object.entries(rule).every(([name,list])=>name==='topics'||name==='pickups'||Array.isArray(list)&&!list.length));
  const topics=index(rule.topics);
  // A world item is never issued on entry, even when it is story material.
  const pickups=index(rule.pickups===undefined?[]:rule.pickups);
  const claimed=new Set();
  for(const row of pickups.values()) {
    const item=items.get(row.item),target=entities.get(row.target);
    assert(only(row,['id','item','target','at','requires','cost'])&&item&&item.origin!=='bureau'&&
      !claimed.has(row.item)&&target?.kind==='object'&&row.at===target.at&&records(row.requires)&&
      Number.isSafeInteger(row.cost)&&row.cost>0);
    claimed.add(row.item);
  }
  if(shared) for(const item of items.values()) assert(item.origin==='bureau'||claimed.has(item.id));
  const has=(s,list=[])=>list.every(id=>s.evidence.includes(id));
  let guardedReads=false;
  for(const row of topics.values()) {
    const objectRead=row.kind==='read'&&entities.get(row.target)?.kind==='object';
    assert(only(row,['id','target','at','kind','records','requires','visibleWith','hideWith',
      'independent','requiresOpened','requiresIdentity','present','cost'])&&places.has(row.at)&&entities.get(row.target)?.at===row.at&&
      ['read','ask'].includes(row.kind)&&records(row.records)&&row.records.length>0&&
      records(row.requires??[])&&records(row.visibleWith??[])&&records(row.hideWith??[])&&
      (row.present===undefined||objectRead&&participants(row.present)&&row.present.every(id=>entities.get(id).at===row.at))&&
      (row.requiresOpened===undefined||row.requiresOpened===true&&row.requiresIdentity===true)&&
      (row.requiresIdentity===undefined||row.requiresIdentity===true&&(row.target===subject||objectRead&&!row.requiresOpened))&&
      (row.cost===undefined||Number.isSafeInteger(row.cost)&&row.cost>0));
    if(objectRead&&(row.present||row.requiresIdentity)) guardedReads=true;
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
    for(const row of pickups.values()) if(row.target===target&&row.at===s.position&&
        !Object.hasOwn(s.inventory,row.item)&&has(s,row.requires)) {
      const item=items.get(row.item);
      add('pickup',target,{item,cost:row.cost,label:'拾取'+item.label});
    }
    for(const topic of topics.values()) if(topic.target===target&&topic.at===s.position&&has(s,topic.visibleWith)&&
      (topic.present??[]).every(id=>present(s,id))&&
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
  return {origins,candidates,guardedReads};
}
