import {derivedEvidenceSource} from './evidence-origin.mjs';

export function createWorldFieldwork(rule,{assert,only,index,records,facts,places,entities,subject,openedBySubject,
  participants,atPlace,items,shared,world,moving,point,key,links}) {
  assert(only(rule,['topics','actors','anchors','relocations','routes',...(shared?['pickups']:[])])&&
    (rule.routes===undefined||Array.isArray(rule.routes)&&(!rule.routes.length||world.procedures)));
  const routes=index(rule.routes??[]);
  for(const row of routes.values()) assert(only(row,['id','entrance','moves'])&&links.has(row.id)&&
    key(row.entrance)&&Array.isArray(row.moves)&&!row.moves.length);
  const topics=index(rule.topics);
  const {actors:people=[],anchors:groups=[],relocations:moves=[]}=rule;
  const actors=index(people),anchors=index(groups),relocations=index(moves);
  const [move]=moves;
  const has=(s,list=[])=>list.every(id=>s.evidence.includes(id));
  const layout=(id,at)=>actors.get(id)?.layouts.find(row=>row.at===at);
  const canAttend=(id,at)=>entities.has(id)&&(entities.get(id).at===at||actors.has(id)&&move.to===at);
  const present=(s,id)=>atPlace(s,id)&&has(s,actors.get(id)?.visibleWith)&&
    (anchors.get(id)?.actors??[]).every(actor=>present(s,actor));
  const independent=(s,id)=>!groups.some(g=>atPlace(s,g.id)&&g.actors.includes(id))&&
    !rule.topics.some(t=>t.at===s.position&&t.present?.includes(id));
  const sourceByActor=new Map();
  if(!moving) assert(!actors.size&&!anchors.size&&!relocations.size);
  else {
    // One explicit group departure. Travel never moves a person implicitly.
    const {negotiation:n,refusals,identityProof}=world;
    const party=ids=>Array.isArray(ids)&&participants(ids)&&ids.length===actors.size&&ids.every(id=>actors.has(id));
    assert(moves.length===1&&only(move,['id','at','target','actors','to','requires','excludes','resultFact','cost'])&&
      party(move.actors)&&actors.has(subject)&&entities.get(move.target)?.kind==='object'&&
      entities.get(move.target).at===move.at&&places.has(move.to)&&!places.get(move.to).terminal&&move.to!==move.at&&
      records(move.requires)&&move.requires.length&&records(move.excludes)&&
      ![...move.requires,...move.excludes].includes(move.resultFact)&&facts.get(move.resultFact)?.kind==='fact'&&
      facts.get(move.resultFact).source===move.target&&!facts.get(move.resultFact).identifies&&
      Number.isSafeInteger(move.cost)&&move.cost>0);
    for(const a of people) assert(only(a,['id','visibleWith','layouts'])&&entities.get(a.id).at===move.at&&
      (a.visibleWith===undefined||records(a.visibleWith))&&Array.isArray(a.layouts)&&
      new Set(a.layouts.map(x=>x.at)).size===a.layouts.length&&a.layouts.every(x=>
        only(x,['at','u','v','label'])&&canAttend(a.id,x.at)&&point(x.u)&&point(x.v)&&
        (x.label===undefined||typeof x.label==='string'&&x.label.trim())));
    assert(groups.length===(actors.size>1?1:0)&&groups.every(g=>only(g,['id','actors'])&&
      g.id===move.target&&party(g.actors)));
    const [offer]=n.offers;
    const issued=[...rule.topics.flatMap(t=>t.records),move.resultFact,...refusals.map(r=>r.claim)];
    assert(!items.size&&rule.pickups===undefined&&only(n,['identity','offers'])&&n.identity?.at===move.to&&
      n.offers.length===1&&only(offer,['id','requires','present','visibleWith','excludes'])&&
      records(offer.requires)&&offer.requires.length&&records(offer.excludes)&&
      [n.identity.present,offer.present].every(ids=>ids===undefined||participants(ids)&&ids.every(id=>actors.has(id)))&&
      records(issued)&&issued.length===facts.size&&new Set(issued).size===facts.size&&
      identityProof.every(id=>rule.topics.some(t=>t.records.includes(id)))&&refusals.length&&
      refusals.every(r=>r.at===move.at&&(actors.has(r.target)||anchors.has(r.target))&&
        !r.afterIdentity&&!r.requiresOpened&&move.excludes.includes(r.claim)&&offer.excludes.includes(r.claim)&&
        r.excludes?.includes(move.resultFact)));
  }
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
  let guardedReads=false;
  for(const row of topics.values()) {
    const objectRead=row.kind==='read'&&entities.get(row.target)?.kind==='object';
    assert(only(row,['id','target','at','kind','records','requires','visibleWith','hideWith',
      'independent','requiresOpened','requiresIdentity','present','cost'])&&places.has(row.at)&&canAttend(row.target,row.at)&&
      ['read','ask'].includes(row.kind)&&records(row.records)&&row.records.length>0&&
      records(row.requires??[])&&records(row.visibleWith??[])&&records(row.hideWith??[])&&
      (row.present===undefined||objectRead&&participants(row.present)&&row.present.every(id=>canAttend(id,row.at)))&&
      (row.requiresOpened===undefined||row.requiresOpened===true&&row.requiresIdentity===true)&&
      (row.requiresIdentity===undefined||row.requiresIdentity===true&&(row.target===subject||objectRead&&!row.requiresOpened))&&
      (row.cost===undefined||Number.isSafeInteger(row.cost)&&row.cost>0));
    if(objectRead&&(row.present||row.requiresIdentity)) guardedReads=true;
    for(const id of row.records) {
      const peers=[...topics.values()].filter(t=>t.records.includes(id));
      const fact=facts.get(id);
      // A projected person can have a separate source key at the departure site.
      if(moving&&layout(row.target,row.at)) {
        assert(key(fact.source)&&!entities.has(fact.source)&&
          (!sourceByActor.has(row.target)||sourceByActor.get(row.target)===fact.source));
        sourceByActor.set(row.target,fact.source);
      } else if(world.procedures) {
        // These records name their documentary source separately from the person or object.
        assert(key(fact.source)&&!entities.has(fact.source)&&peers.length===1);
      } else assert(peers.some(t=>t.target===fact.source));
      if(peers.length===1) assert(row.independent===undefined);
      else assert(row.independent===true&&row.records.length===1&&fact.kind==='fact'&&!fact.identifies&&
        derivedEvidenceSource(fact)===null);
    }
  }
  if(moving) for(const r of world.refusals)
    assert(facts.get(r.claim)?.source===(sourceByActor.get(r.target)??r.target));

  function candidates(s,target,add) {
    if(move?.target===target&&move.at===s.position&&!move.excludes.some(id=>s.evidence.includes(id)))
      add('relocate',target,{variant:move.id,cost:move.cost,parameters:{relocationId:move.id},
        completed:s.evidence.includes(move.resultFact),
        blocked:has(s,move.requires)&&move.actors.every(id=>present(s,id))?null:'尚缺现场人员或迁移依据。'});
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
  function relocate(next,event,learn) {
    next.actorPositions={...next.actorPositions,...Object.fromEntries(move.actors.map(id=>[id,move.to]))};
    Object.assign(event,{type:'relocated',variant:move.id,from:move.at,to:move.to,actors:[...move.actors]});
    return learn([move.resultFact]);
  }
  return {origins,candidates,routes,guardedReads,present,canAttend,layout,anchors,independent,relocate,move};
}
