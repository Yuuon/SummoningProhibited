function sourceValue(document,path) {
  return typeof path==='string'&&path.startsWith('/')?
    path.slice(1).split('/').reduce((value,part)=>value&&Object.hasOwn(value,part)?value[part]:undefined,document):undefined;
}

export function planFieldDeparture(source,mapping,helpers) {
  const {field,departure:spec,materialInputs}=mapping, {id,targetId,check,actionVerbs}=helpers;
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
  if(spec.to!==undefined) return planRelocatedOffer(source,mapping,helpers,{actions,facts,hotspot,subject,returnSite,opening});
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

// A source hotspot may move the subject to an existing scene, or be the
// participant who leaves before another hotspot signs. Neither adds a route.
function planRelocatedOffer(source,mapping,helpers,{actions,facts,hotspot,subject,returnSite,opening}) {
  const {id,targetId,check,actionVerbs}=helpers;
  const {departure:spec,field,undertaking,identityMaterials,materialInputs}=mapping;
  const {action:move,path='/actions'}=actions.get(spec.action)??{};
  const {action:follow,path:next='/actions'}=actions.get(spec.followup)??{};
  const {action:offer,path:last='/actions'}=actions.get(spec.basisOffer)??{};
  const {action:refusal,path:reject='/actions'}=actions.get(spec.refusal)??{};
  const {action:verify,path:identity='/actions'}=[...actions.values()].find(({action})=>action.identify)??{};
  const {at,target,grant,cost}=move??{}, site=source.nodes.find(node=>node.id===at&&!node.terminal);
  const point=hotspot(at,target), signer=hotspot(follow?.at,follow?.target);
  const movesSubject=spec.to!=='offscene';
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  function original(action,path,verb) {
    const item=facts.get(action?.grant);
    check(item&&actionVerbs.get(action.id)===verb&&action.cost===1&&item.fact.source===action.target&&
      item.fact.kind===(verb==='raise'?'claim':'fact')&&source.actions.filter(a=>a.grant===action.grant).length===1,
    path,'须绑定唯一原行动、地点来源、时数和结果');
    return item.path;
  }
  const evidence=original(move,path,'relocate'), followEvidence=original(follow,next,movesSubject?'present':'sign');
  original(refusal,reject,'raise');
  check(field&&site&&at===spec.at&&target===spec.target&&grant===spec.resultFact&&target!==subject&&
    point.point?.kind==='ledger'&&move.category==='inspect'&&move.actorMoves===undefined&&
    !source.actors?.length&&!field.aliases&&!field.groups&&!spec.escort&&
    equal(move.visibleWhen?.excludes,[refusal.grant])&&equal(follow.visibleWhen?.excludes,[refusal.grant]),
  path,'位移和后续办理须保留原现场、动作及排除条件');
  const person=movesSubject?subject:target, actorSource=movesSubject?hotspot(returnSite,subject):point;
  const handler=movesSubject?point:signer;
  check(equal(spec.actors,[person])&&spec.actorSource===actorSource.path+'/label'&&
    spec.handlerSource===handler.path+'/label'&&sourceValue(source,spec.actorSource)?.trim()&&
    sourceValue(source,spec.handlerSource)?.trim()&&handler.point?.kind==='ledger',
  path+'/target','参与者与办理人须逐一回指原热点');
  check(follow.at===returnSite&&verify?.at===returnSite&&verify.target===subject&&
    offer?.target===subject&&offer.at===returnSite&&offer.negotiation==='agree'&&offer.afterIdentity===true&&
    actionVerbs.get(offer.id)==='offer'&&equal(offer.requires,[follow.grant])&&equal(offer.visibleWhen?.excludes,[refusal.grant]),
  last,'本人同意须保留实际后续结果与原排除项');
  const requirement=follow.requires?.indexOf(grant);
  check(requirement>=0&&follow.requires.length===2&&!refusal.requires?.length,next+'/requires','后续办理缺少实际位移依据');
  const support=follow.requires[1-requirement];
  function reading(fact,where) {
    const found=[...actions.values()].find(({action})=>action.grant===fact);
    original(found?.action,found?.path??where,'read');
    check(equal(found.action.visibleWhen?.excludes,[refusal.grant]),found.path+'/visibleWhen','缺原拒绝排除');
    return found;
  }
  const basis=reading(support,next+'/requires');
  let destination,sign,identityCondition;
  if(movesSubject) {
    const proof=source.identityRule.proof;
    check(spec.to===returnSite&&at!==returnSite&&actorSource.point?.dialogue&&equal(verify.visibleIf,[grant])&&
      move.requires?.length===1&&reading(move.requires[0],path+'/requires').action.target===target&&
      basis.action.at===returnSite&&follow.target===subject&&follow.afterIdentity===true&&
      follow.visibleWhen.completedAction===opening&&proof.length===2&&!undertaking&&
      equal(identityMaterials?.[follow.id],proof)&&equal(materialInputs?.[follow.id],[...proof,support]),
    path,'本人带离须绑定原到场条件、核身双证和另行实查的材料');
    check(refusal.at===at&&refusal.target===target&&refusal.afterIdentity===false&&!refusal.visibleWhen.completedAction&&
      equal(refusal.visibleWhen.excludes,[grant]),reject,'须保留带离前现场拒绝');
    identityCondition=identity+'/visibleIf/0';
  } else {
    check(at===returnSite&&!move.requires?.length&&!verify.visibleIf&&follow.category==='inspect'&&
      follow.target!==subject&&follow.target!==target&&basis.action.target!==target&&
      undertaking?.subjectOfTransfer===support&&Object.keys(undertaking).every(key=>['id','subjectOfTransfer'].includes(key))&&
      !source.nodes.some(node=>node.id===spec.to)&&source.edges.every(edge=>edge.from!==spec.to&&edge.to!==spec.to),
    next,'签认须回指独立接应依据、原签认人及不接入地图的退场');
    check(refusal.at===at&&refusal.target===subject&&refusal.afterIdentity===true&&
      refusal.visibleWhen?.completedAction===opening&&equal(refusal.visibleWhen.excludes,[follow.grant,refusal.grant,grant]),
    reject,'须保留本人开谈后、实际退场前的拒绝窗口');
    destination={id:id(spec.to),label:'离开现场',x:site.x,y:site.y};
    sign=follow.id;
  }
  const relocation={id:id(grant),at:id(at),target:targetId(target),actors:[id(person)],to:id(spec.to),
    requires:(move.requires??[]).map(id),excludes:move.visibleWhen.excludes.map(id),resultFact:id(grant),cost};
  return {action:move.id,basisOffer:offer.id,relocation,destination,sign,handler:id(handler.point.id),
    actors:[{actor:{id:id(person),layouts:[]},entity:{id:id(person),at:id(at)},existing:true,origin:id(movesSubject?returnSite:at)}],
    source:{action:path,at:path+'/at',target:path+'/target',hotspot:point.path,grant:path+'/grant',cost:path+'/cost',evidence,
      ...(move.requires?{requires:path+'/requires'}:{}),excludes:path+'/visibleWhen/excludes',
      participants:{[person]:spec.actorSource},handler:spec.handlerSource,refusal:reject,refusalExcludes:reject+'/visibleWhen/excludes',
      followup:next,followupRequires:next+'/requires/'+requirement,followEvidence,followupExcludes:next+'/visibleWhen/excludes',
      support:basis.path,offer:last,...(identityCondition?{identityCondition,destinationSource:identity+'/at'}:{})}};
}
