function sourceValue(document,path) {
  return typeof path==='string'&&path.startsWith('/')?
    path.slice(1).split('/').reduce((value,part)=>value&&Object.hasOwn(value,part)?value[part]:undefined,document):undefined;
}

export function planFieldDeparture(source,{field,departure:spec,materialInputs},{id,targetId,check,actionVerbs}) {
  if(spec===undefined) return null;
  const actions=new Map(source.actions.map((action,index)=>[action.id,{action,path:'/actions/'+index}]));
  const facts=new Map(source.evidence.map((fact,index)=>[fact.id,{fact,path:'/evidence/'+index}]));
  const {action,path}=actions.get(spec.action)??{};
  const opening=source.fieldNegotiation.opening.id;
  const {target,at,grant,actorMoves,visibleWhen,cost}=action??{};
  const site=source.nodes.find(node=>node.id===at&&!node.terminal);
  const subject=source.identityRule.suspectId, returnSite=source.fieldNegotiation.returnRule.position;
  const hotspot=(at,id)=>{
    const points=source.hotspots[at]??[], index=points.findIndex(point=>point.id===id);
    return {point:points[index],path:'/hotspots/'+at+'/'+index};
  };
  const anchor=hotspot(at,target), evidence=facts.get(grant);
  check(field&&site&&at===spec.at&&at===returnSite&&target===spec.target&&anchor.point&&
    grant===spec.resultFact&&actionVerbs.get(spec.action)==='relocate'&&actorMoves===undefined&&
    action.category==='inspect'&&evidence?.fact.kind==='fact'&&evidence.fact.source===target&&
    source.actions.filter(other=>other.grant===grant).length===1,
  path??'/actions','退场须绑定唯一原行动、现场热点及结果');
  check(!source.nodes.some(node=>node.id==='offscene')&&
    source.edges.every(edge=>edge.from!=='offscene'&&edge.to!=='offscene'),path+'/at','退场内部位置不得接入原地图');
  check(Array.isArray(spec.participants)&&spec.participants.length>0&&
    new Set(spec.participants.map(person=>person.id)).size===spec.participants.length,path,'退场参与者须有明确而独立的原身份');

  const makeActor=(actorId,at,point,label,origin,existing)=>({
    actor:{id:id(actorId),layouts:[]},
    entity:{id:id(actorId),at:id(at),label,u:point.u,v:point.v,kind:'person'},
    provenance:{label:origin,hotspot:point.id},
    existing,
  });
  const actors=spec.participants.map(({id:actorId,label,source:origin})=>{
    const named=sourceValue(source,origin);
    const existing=actorId===target;
    const originalLabel=origin===path+'/label'||
      origin?.startsWith('/investigation/investigationBeats/')&&
        actions.get(origin.split('/')[3])?.action.at===at;
    check(actorId!==subject&&typeof label==='string'&&label.trim()&&typeof named==='string'&&
      (existing?spec.participants.length===1&&origin===anchor.path+'/label'&&named===label:
        originalLabel&&named.includes(label)&&!source.nodes.some(node=>source.hotspots[node.id]?.some(point=>point.id===actorId))&&
        !source.actors?.some(actor=>actor.id===actorId)),path,'参与者须回指原热点称谓或同一现场的原文本');
    return makeActor(actorId,at,anchor.point,label,origin,existing);
  });
  const from=id(at), destination={id:id('offscene'),label:'离开现场',x:site.x,y:site.y};
  const relocation={id:id(grant),at:from,target:targetId(target),actors:actors.map(({actor})=>actor.id),to:destination.id,
    requires:(action.requires??[]).map(id),excludes:(visibleWhen?.excludes??[]).map(id),resultFact:id(grant),cost};
  const anchorRule=actors[0].existing?null:{id:relocation.target,actors:relocation.actors};

  const {action:followup,path:followupPath}=actions.get(spec.followup)??{};
  const {action:offer,path:offerPath}=actions.get(spec.basisOffer)??{};
  check(followup?.at===at&&followup.target===subject&&followup.afterIdentity===true&&
    followup.visibleWhen?.completedAction===opening&&followup.requires?.includes(grant)&&
    actionVerbs.get(spec.followup)===(spec.escort?'ask':'present'),followupPath??path,'本人处理须保留认人、开谈和退场前置');
  check(offer?.target===subject&&offer.at===at&&offer.afterIdentity===true&&offer.negotiation==='agree'&&
    offer.requires?.includes(followup.grant)&&actionVerbs.get(spec.basisOffer)==='offer',
  offerPath??path,'本人同意须使用原处理结果及实际退场');
  const comparison=spec.escort?null:materialInputs?.[spec.followup];
  if(!spec.escort) {
    check(Array.isArray(comparison)&&comparison.length===2&&new Set(comparison).size===2&&
      followup.requires.length===3&&comparison.every(fact=>fact!==grant&&followup.requires.includes(fact)&&facts.get(fact)?.fact.kind==='fact')&&
      facts.get(comparison[0]).fact.source!==facts.get(comparison[1]).fact.source,
    followupPath+'/requires','须核对原双材料，并将实际退场单列为前置');
  }

  let escort;
  if(spec.escort) {
    const {action:invite,path:invitePath}=actions.get(spec.escort.invite)??{};
    const {action:letter,path:letterPath}=actions.get(spec.escort.guarantee)??{};
    const person=hotspot(invite?.at,invite?.target);
    check(person.point&&invite.target===spec.escort.actor&&invite.target!==subject&&invite.at!==at&&
      actionVerbs.get(invite.id)==='read'&&invite.afterIdentity===undefined&&invite.requires?.length===1&&
      invite.requires[0]===letter?.grant&&letter.at===invite.at&&letter.target===invite.target&&
      actionVerbs.get(letter.id)==='read'&&facts.get(letter.grant)?.fact.kind==='fact'&&
      facts.get(invite.grant)?.fact.kind==='fact'&&[letter,invite].every(action=>
        facts.get(action.grant).fact.source===invite.target&&source.actions.filter(other=>other.grant===action.grant).length===1)&&
      followup.requires.length===2&&followup.requires.includes(invite.grant)&&!actors.some(({actor})=>actor.id===id(invite.target)),
    invitePath??path,'陪同须绑定原接应人、独立担保核查和实际会面前置');
    const actor=makeActor(invite.target,invite.at,person.point,person.point.label,person.path+'/label',true);
    actors.push(actor);
    escort={actor:actor.actor.id,fact:id(invite.grant),topic:id(followup.grant),
      source:{actor:person.path,invite:invitePath,guarantee:letterPath,requires:invitePath+'/requires/0',
        result:invitePath+'/grant',meeting:followupPath,offer:offerPath}};
  }
  return {action:spec.action,basisOffer:spec.basisOffer,relocation,destination,actors,anchorRule,escort,
    source:{action:path,at:path+'/at',target:path+'/target',hotspot:anchor.path,grant:path+'/grant',evidence:evidence.path,cost:path+'/cost',
      ...(action.requires?{requires:path+'/requires'}:{}),...(visibleWhen?.excludes?{excludes:path+'/visibleWhen/excludes'}:{}),
      participants:Object.fromEntries(actors.slice(0,relocation.actors.length).map(({actor,provenance})=>[actor.id,provenance.label])),
      followup:followupPath,followupRequires:followupPath+'/requires/'+followup.requires.indexOf(grant),offer:offerPath}};
}
