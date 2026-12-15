import {derivedEvidenceSource} from './evidence-origin.mjs';
import {sameJSON} from './v03-engine.mjs';

export function createWorldFieldwork(rule,{assert,only,index,records,facts,places,entities,subject,openedBySubject,
  participants,atPlace,items,shared,world,moving,point,key,links,quoted,channel,timeLimit}) {
  const basis=world.localHandoff?.reviewBasis,escort=basis?.escort;
  assert(only(rule,['topics','actors','anchors','relocations','routes',...(quoted?['gear','photos']:shared?['pickups']:[])])&&
    (rule.routes===undefined||Array.isArray(rule.routes)&&(!rule.routes.length||world.procedures||quoted||escort)));
  const routes=index(rule.routes??[]);
  if(!quoted&&!escort) for(const row of routes.values()) assert(only(row,['id','entrance','moves'])&&links.has(row.id)&&
    key(row.entrance)&&Array.isArray(row.moves)&&!row.moves.length);
  const topics=index(rule.topics);
  const {actors:people=[],anchors:groups=[],relocations:moves=[]}=rule;
  const actors=index(people),anchors=index(groups),relocations=index(moves);
  const [move]=moves;
  const has=(s,list=[])=>list.every(id=>s.evidence.includes(id));
  const layout=(id,at)=>actors.get(id)?.layouts.find(row=>row.at===at);
  const canAttend=(id,at)=>entities.has(id)&&(entities.get(id).at===at||actors.has(id)&&(quoted?layout(id,at):move?.to===at));
  const present=(s,id)=>atPlace(s,id)&&has(s,actors.get(id)?.visibleWith)&&
    (anchors.get(id)?.actors??[]).every(actor=>present(s,actor));
  const independent=(s,id)=>id!==escort?.actor&&!groups.some(g=>atPlace(s,g.id)&&g.actors.includes(id))&&
    !rule.topics.some(t=>t.at===s.position&&t.present?.includes(id));
  const sourceByActor=new Map();
  const photos=index(rule.photos??[]),{gear}=rule;
  const holding=h=>h===undefined||only(h,['actor','object'])&&h.actor===world.transfer.reverse.from&&
    h.object===world.transfer.reverse.object;
  const holds=(s,h)=>!h||s.objectHolders[h.object]===h.actor&&atPlace(s,h.actor);
  if(quoted) {
    assert(!anchors.size&&!relocations.size&&routes.size===links.size&&actors.has(subject)&&
      people.every(a=>only(a,['id','visibleWith','layouts'])&&entities.get(a.id)?.kind==='person'&&
        records(a.visibleWith??[])&&Array.isArray(a.layouts)&&new Set(a.layouts.map(l=>l.at)).size===a.layouts.length&&
        a.layouts.every(l=>only(l,['at','u','v'])&&places.has(l.at)&&!places.get(l.at).terminal&&point(l.u)&&point(l.v))));
    for(const r of routes.values()) {
      const link=links.get(r.id);
      assert(only(r,['id','entrance','moves','blocked'])&&link&&
        (r.entrance===undefined||typeof r.entrance==='string'&&r.entrance.trim())&&
        Array.isArray(r.moves)&&new Set(r.moves.map(m=>m.actor)).size===r.moves.length&&
        r.moves.every(m=>only(m,['actor','to','from','requires','excludes','escort'])&&actors.has(m.actor)&&
          canAttend(m.actor,m.to)&&(m.from===undefined||m.from===link.from)&&records(m.requires??[])&&
          records(m.excludes??[])&&(m.escort===undefined||m.escort===true&&m.to===link.to&&m.from===link.from))&&
        (r.blocked===undefined||only(r.blocked,['actor','requires'])&&actors.has(r.blocked.actor)&&records(r.blocked.requires)));
    }
    assert(only(gear,['target','at','item'])&&entities.get(gear.target)?.kind==='object'&&
      entities.get(gear.target).at===gear.at&&items.size===1&&items.get(gear.item)?.origin==='bureau'&&
      items.get(gear.item).medium==='photograph'&&items.get(gear.item).uses>0&&photos.size&&
      new Set(rule.photos.map(p=>p.target)).size===photos.size);
    for(const shot of photos.values()) {
      const f=facts.get(shot.result);
      assert(only(shot,['id','target','at','item','requires','result','holding','visibleWith'])&&
        entities.get(shot.target)?.at===shot.at&&shot.item===gear.item&&records(shot.requires)&&
        records(shot.visibleWith??[])&&holding(shot.holding)&&f?.kind==='fact'&&!f.identifies&&f.role==='photo'&&
        shot.requires.includes(f.derivedFrom)&&facts.get(f.derivedFrom).source===f.source&&
        rule.topics.some(t=>t.at===shot.at&&t.target===shot.target&&t.records.includes(f.derivedFrom)));
    }
  } else if(escort) {
    const {actor}=escort;
    assert(actor!==subject&&entities.get(actor)?.kind==='person'&&sameJSON(people,[{id:actor,layouts:[]}])&&
      !anchors.size&&!relocations.size&&routes.size===links.size);
    for(const {id,from,to} of links.values()) {
      assert(sameJSON(routes.get(id),{id,moves:[{actor,from,to,escort:true,requires:[basis.inputs[0].fact],
        excludes:[basis.conclusion.fact,...world.localHandoff.complete.excludes]}]}));
    }
  } else if(!moving) assert(!actors.size&&!anchors.size&&!relocations.size);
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
      'independent','requiresOpened','requiresIdentity','present','cost',...(quoted?['holding','repeat','additional']:[])])&&places.has(row.at)&&canAttend(row.target,row.at)&&
      ['read','ask'].includes(row.kind)&&records(row.records)&&row.records.length>0&&
      records(row.requires??[])&&records(row.visibleWith??[])&&records(row.hideWith??[])&&
      (row.present===undefined||objectRead&&participants(row.present)&&row.present.every(id=>canAttend(id,row.at)))&&
      (row.requiresOpened===undefined||row.requiresOpened===true&&row.requiresIdentity===true)&&
      (row.requiresIdentity===undefined||row.requiresIdentity===true&&(row.target===subject||objectRead&&!row.requiresOpened))&&
      (row.cost===undefined||Number.isSafeInteger(row.cost)&&row.cost>0));
    if(quoted) assert(holding(row.holding)&&(row.repeat===undefined||typeof row.repeat==='boolean')&&
      (row.additional===undefined||only(row.additional,['requires','records'])&&records(row.additional.requires)&&
        records(row.additional.records)&&row.additional.records.length));
    if(objectRead&&(row.present||row.requiresIdentity)) guardedReads=true;
    for(const id of row.records) {
      const peers=[...topics.values()].filter(t=>t.records.includes(id));
      const fact=facts.get(id);
      // A projected person can have a separate source key at the departure site.
      if(quoted||channel) {
        assert(row.independent===undefined&&key(fact.source)&&(quoted||peers.length===1));
        continue;
      }
      if(moving&&layout(row.target,row.at)) {
        assert(key(fact.source)&&!entities.has(fact.source)&&
          (!sourceByActor.has(row.target)||sourceByActor.get(row.target)===fact.source));
        sourceByActor.set(row.target,fact.source);
      } else if(world.procedures||world.publicCorrection&&fact.source!==row.target) {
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
    if(gear?.target===target&&gear.at===s.position&&!s.firstEntrance&&!s.evidence.length&&!Object.hasOwn(s.inventory,gear.item))
      add('equip',target,{parameters:{instanceId:gear.item},repeatable:true});
    for(const topic of topics.values()) if(topic.target===target&&topic.at===s.position&&has(s,topic.visibleWith)&&
      (topic.present??[]).every(id=>present(s,id))&&
      (!topic.requiresIdentity||s.verified===subject)&&(!topic.requiresOpened||openedBySubject(s))&&
      !(topic.hideWith??[]).some(id=>s.evidence.includes(id))&&holds(s,topic.holding)) {
      const additional=topic.additional&&has(s,topic.additional.requires)?topic.additional.records:[];
      const collected=[...topic.records,...additional];
      add(topic.kind,target,{variant:topic.id,discovery:collected,repeatable:topic.repeat,cost:topic.cost,
        completed:topic.independent?s.history.some(({event})=>
          event.type==='researched'&&event.target===target&&event.variant===topic.id):!topic.repeat&&has(s,collected),
        blocked:has(s,topic.requires)?null:'须先核查相关材料。'});
    }
    for(const shot of photos.values()) if(shot.at===s.position&&shot.target===target&&Object.hasOwn(s.inventory,shot.item)&&
      has(s,shot.visibleWith)&&holds(s,shot.holding)) {
      add('photograph',target,{item:items.get(shot.item),discovery:[shot.result],repeatable:true,
        completed:s.evidence.includes(shot.result),blocked:!has(s,shot.requires)?'须先查阅拍摄对象。':
          s.inventory[shot.item]<=0?'相纸已用完。':s.elapsed+1>=timeLimit?'剩余行动时不足以完成拍摄。':null});
    }
  }
  function travelBlock(s,link) {
    const b=routes.get(link.id)?.blocked;
    return b&&present(s,b.actor)&&has(s,b.requires)?'请先与同行人返回约定地点。':null;
  }
  function travel(s,next,link,event) {
    const route=routes.get(link.id);
    if(!route) return;
    if(route.entrance&&!s.firstEntrance) next.firstEntrance=route.entrance;
    for(const m of route.moves) if((m.from===undefined||s.actorPositions[m.actor]===m.from)&&
      has(s,m.requires)&&!(m.excludes??[]).some(id=>s.evidence.includes(id))) {
      next.actorPositions={...next.actorPositions,[m.actor]:m.to};
      if(m.escort) event.outcome='escorted';
    }
  }
  const origins=new Map([...topics.values()].map(({kind,target,id,at,records,requires,hideWith,requiresIdentity,requiresOpened})=>
    [[kind,target,id].join(':'),{kind,target,at,variant:id,facts:records,requires,hideWith,requiresIdentity,requiresOpened}]));
  function relocate(next,event,learn) {
    next.actorPositions={...next.actorPositions,...Object.fromEntries(move.actors.map(id=>[id,move.to]))};
    Object.assign(event,{type:'relocated',variant:move.id,from:move.at,to:move.to,actors:[...move.actors]});
    return learn([move.resultFact]);
  }
  return {origins,candidates,travel,travelBlock,gear,guardedReads,present,canAttend,layout,anchors,independent,relocate,move};
}
