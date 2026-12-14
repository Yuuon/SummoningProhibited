import {derivedEvidenceSource} from './evidence-origin.mjs';
export const objectHeldBy=(s,instanceId,actor)=>s.objectHolders?.[instanceId]===actor;

export function createWorldFieldwork(rule,{assert,only,index,records,facts,places,entities,links,items,atPlace,positionOf,
  subject,openedBySubject,timeLimit}) {
  if(rule===undefined) return null;
  assert(only(rule,['actors','routes','topics','gear','photos','anchors','relocations','pickups']));
  const actors=index(rule.actors??[]), topics=index(rule.topics), routes=index(rule.routes??[]);
  const anchors=index(rule.anchors??[]), relocations=index(rule.relocations??[]);
  const {gear}=rule;
  const pickups=index(rule.pickups??[]);
  const factList=list=>records(list??[]);
  const actor=id=>entities.get(id)?.kind==='person';
  const points=value=>Number.isFinite(value)&&value>=0&&value<=1;
  const actorList=ids=>Array.isArray(ids)&&ids.length>0&&new Set(ids).size===ids.length&&ids.every(actor);
  const holding=value=>value===undefined||only(value,['actor','object'])&&actor(value.actor)&&typeof value.object==='string';
  const has=(s,ids=[])=>ids.every(id=>s.evidence.includes(id));
  const holds=(s,held)=>!held||objectHeldBy(s,held.object,held.actor)&&atPlace(s,held.actor);
  assert([...actors.values()].every(row=>only(row,['id','visibleWith','layouts'])&&actor(row.id)&&factList(row.visibleWith)&&
    Array.isArray(row.layouts)&&new Set(row.layouts.map(layout=>layout.at)).size===row.layouts.length&&
    row.layouts.every(layout=>only(layout,['at','u','v','label'])&&places.has(layout.at)&&[layout.u,layout.v].every(points)&&
      (layout.label===undefined||typeof layout.label==='string'&&!!layout.label.trim()))));
  assert([...anchors.values()].every(row=>only(row,['id','actors'])&&entities.get(row.id)?.kind==='object'&&actorList(row.actors)));
  const results=[...relocations.values()].map(row=>row.resultFact);
  assert(new Set(results).size===results.length&&[...relocations.values()].every(row=>
    only(row,['id','at','target','actors','to','requires','excludes','resultFact','cost','requiresIdentity'])&&
    entities.get(row.target)?.at===row.at&&places.has(row.to)&&!places.get(row.to).terminal&&row.to!==row.at&&
    (row.requiresIdentity===undefined||row.requiresIdentity===true)&&
    actorList(row.actors)&&row.actors.every(id=>actors.has(id))&&records(row.requires)&&records(row.excludes)&&
    ![...row.requires,...row.excludes].includes(row.resultFact)&&facts.get(row.resultFact)?.kind==='fact'&&
    !facts.get(row.resultFact).identifies&&Number.isSafeInteger(row.cost)&&row.cost>0));
  assert([...routes.values()].every(row=>only(row,['id','entrance','moves','blocked'])&&links.has(row.id)&&
    (row.entrance===undefined||typeof row.entrance==='string')&&Array.isArray(row.moves)&&
    new Set(row.moves.map(move=>move.actor)).size===row.moves.length&&row.moves.every(move=>
      only(move,['actor','to','from','requires','excludes','escort'])&&actors.has(move.actor)&&places.has(move.to)&&
      (move.from===undefined||places.has(move.from))&&factList(move.requires)&&factList(move.excludes)&&
      (move.escort===undefined||typeof move.escort==='boolean'))&&
    (row.blocked===undefined||only(row.blocked,['actor','requires'])&&actors.has(row.blocked.actor)&&records(row.blocked.requires))));
  assert([...topics.values()].every(row=>only(row,['id','target','at','kind','records','requires','visibleWith','hideWith',
    'holding','additional','repeat','independent','present','requiresOpened','requiresIdentity','cost'])&&entities.has(row.target)&&places.has(row.at)&&
    ['read','ask'].includes(row.kind)&&records(row.records)&&row.records.length>0&&
    factList(row.requires)&&factList(row.visibleWith)&&factList(row.hideWith)&&holding(row.holding)&&
    (row.present===undefined||actorList(row.present))&&
    (row.requiresOpened===undefined||row.requiresOpened===true&&row.requiresIdentity===true)&&
    (row.requiresIdentity===undefined||row.requiresIdentity===true)&&
    (row.repeat===undefined||typeof row.repeat==='boolean')&&
    (row.cost===undefined||Number.isSafeInteger(row.cost)&&row.cost>0)&&
    (row.additional===undefined||only(row.additional,['requires','records'])&&records(row.additional.requires)&&records(row.additional.records))));
  // Only explicitly independent sources complete by their own successful
  // event. Ordinary, mutually exclusive and repeatable topics keep their rules.
  for(const row of topics.values()) if(row.independent!==undefined) {
    const fact=row.records[0], definition=facts.get(fact);
    const peers=[...topics.values()].filter(t=>t.records.includes(fact)||t.additional?.records.includes(fact));
    assert(row.independent===true&&row.records.length===1&&!row.additional&&!row.repeat&&
      definition.kind==='fact'&&!definition.identifies&&derivedEvidenceSource(definition)===null&&
      peers.length>1&&peers.every(t=>t.independent===true));
  }
  assert(gear===undefined||only(gear,['target','at','item'])&&entities.get(gear.target)?.at===gear.at&&items.has(gear.item));
  assert(new Set([...pickups.values()].map(row=>row.item)).size===pickups.size&&[...pickups.values()].every(row=>
    only(row,['id','target','at','item','requires','result','cost'])&&entities.get(row.target)?.at===row.at&&
    items.get(row.item)?.origin==='world'&&items.get(row.item).uses===null&&row.item!==gear?.item&&
    records(row.requires)&&facts.get(row.result)?.kind==='fact'&&!facts.get(row.result).identifies&&
    Number.isSafeInteger(row.cost)&&row.cost>0));
  const photos=index(rule.photos??[]);
  assert([...photos.values()].every(row=>only(row,['id','target','at','item','requires','result','holding','visibleWith','withoutReading'])&&
    entities.get(row.target)?.at===row.at&&items.has(row.item)&&records(row.requires)&&factList(row.visibleWith)&&
    facts.get(row.result)?.kind==='fact'&&
    (row.withoutReading===undefined?row.requires.includes(facts.get(row.result).derivedFrom):row.withoutReading===true)&&
    facts.get(facts.get(row.result).derivedFrom)?.source===facts.get(row.result).source&&holding(row.holding)));

  function present(s,id) {
    return atPlace(s,id)&&has(s,actors.get(id)?.visibleWith)&&(anchors.get(id)?.actors??[]).every(actor=>present(s,actor));
  }

  function candidates(s,target,add) {
    for(const rule of relocations.values()) if(rule.target===target&&rule.at===s.position&&
      !rule.excludes.some(id=>s.evidence.includes(id))) {
      const ready=(!rule.requiresIdentity||s.verified===subject)&&has(s,rule.requires)&&rule.actors.every(id=>present(s,id));
      add('relocate',target,{variant:rule.id,relocation:rule,cost:rule.cost,parameters:{relocationId:rule.id},
        completed:s.evidence.includes(rule.resultFact),blocked:ready?null:'尚缺现场人员或迁移依据。'});
    }
    if(gear?.target===target&&!s.firstEntrance&&!s.evidence.length&&!Object.hasOwn(s.inventory,gear.item)) {
      const item=items.get(gear.item);
      add('equip',target,{parameters:{instanceId:item.id},equipment:item,repeatable:true});
    }
    for(const pickup of pickups.values()) if(pickup.target===target&&pickup.at===s.position) {
      add('takeMaterial',target,{variant:pickup.id,cost:pickup.cost,equipment:items.get(pickup.item),discovery:[pickup.result],
        parameters:{instanceId:pickup.item},completed:s.history.some(entry=>entry.event.type==='material-taken'&&
          entry.args.instanceId===pickup.item),
        blocked:has(s,pickup.requires)?null:'尚缺辨明原件的现场记录。'});
    }
    for(const topic of topics.values()) if(topic.target===target&&topic.at===s.position&&has(s,topic.visibleWith)&&
      (topic.present??[]).every(id=>present(s,id))&&
      (!topic.requiresIdentity||s.verified===subject)&&(!topic.requiresOpened||openedBySubject(s))&&
      !(topic.hideWith??[]).some(id=>s.evidence.includes(id))&&holds(s,topic.holding)) {
      const additional=topic.additional&&has(s,topic.additional.requires)?topic.additional.records:[];
      const collected=[...topic.records,...additional];
      add(topic.kind,target,{variant:topic.id,discovery:collected,repeatable:topic.repeat===true,cost:topic.cost,
        completed:topic.independent?s.history.some(({event})=>
          event.type==='researched'&&event.target===target&&event.variant===topic.id):
          !topic.repeat&&has(s,collected),
        blocked:has(s,topic.requires)?null:'须先核查相关材料。'});
    }
    for(const shot of photos.values()) if(shot.at===s.position&&shot.target===target&&Object.hasOwn(s.inventory,shot.item)&&
      has(s,shot.visibleWith)&&holds(s,shot.holding)) {
      const item=items.get(shot.item);
      add('photograph',target,{item,discovery:[shot.result],repeatable:true,completed:s.evidence.includes(shot.result),
        blocked:!has(s,shot.requires)?'须先查阅拍摄对象。':s.inventory[shot.item]<=0?'相纸已用完。':
          s.elapsed+1>=timeLimit?'剩余行动时不足以完成拍摄。':null});
    }
  }

  function travelBlock(s,link) {
    const blocked=routes.get(link.id)?.blocked;
    return blocked&&present(s,blocked.actor)&&has(s,blocked.requires)?'请先与同行人返回约定地点。':null;
  }

  function travel(s,next,link,event) {
    const route=routes.get(link.id);
    if(!route) return;
    if(route.entrance&&!s.firstEntrance) next.firstEntrance=route.entrance;
    for(const move of route.moves) if((move.from===undefined||positionOf(s,move.actor)===move.from)&&
      has(s,move.requires)&&!(move.excludes??[]).some(id=>s.evidence.includes(id))) {
      next.actorPositions={...next.actorPositions,[move.actor]:move.to};
      if(move.escort) event.outcome='escorted';
    }
  }

  const derived=[...topics.values()].flatMap(row=>[...row.records,...(row.additional?.records??[])])
    .concat([...photos.values()].map(photo=>photo.result),[...pickups.values()].map(pickup=>pickup.result));
  const origins=new Map([
    ...[...topics.values()].map(({kind,target,id,at,records,requires,hideWith,requiresIdentity,requiresOpened})=>
      [[kind,target,id].join(':'),{kind,target,at,variant:id,facts:records,requires:requires??[],hideWith:hideWith??[],requiresIdentity,requiresOpened}]),
    ...[...photos.values()].map(photo=>[['photograph',photo.target,photo.item].join(':'),{facts:[photo.result]}]),
    ...[...pickups.values()].map(pickup=>[['takeMaterial',pickup.target,pickup.id].join(':'),
      {facts:[pickup.result],item:pickup.item}]),
  ]);
  const relocationOrigins=new Map([...relocations.values()].map(row=>[
    ['relocate',row.target,row.id].join(':'),row,
  ]));
  function offerOrigin({actionId,target,at,fact}) {
    const relocation=relocationOrigins.get(actionId);
    if(relocation) return relocation.target===target&&relocation.at===at&&relocation.resultFact===fact?
      {type:'relocated',variant:relocation.id,relocation}:null;
    const topic=origins.get(actionId);
    return ['ask','read'].includes(topic?.kind)&&topic.target===target&&topic.at===at&&topic.facts.includes(fact)?
      {type:'researched',variant:topic.variant}:null;
  }
  function applyRelocation(next,rule,event) {
    next.actorPositions={...next.actorPositions,...Object.fromEntries(rule.actors.map(id=>[id,rule.to]))};
    Object.assign(event,{type:'relocated',variant:rule.id,from:rule.at,to:rule.to,actors:[...rule.actors]});
  }

  return {present,candidates,travelBlock,travel,derived,gear,anchors,relocations,results,applyRelocation,pickups,origins,offerOrigin,
    actorIds:[...actors.keys()],layout:(id,at)=>actors.get(id)?.layouts.find(x=>x.at===at)};
}
