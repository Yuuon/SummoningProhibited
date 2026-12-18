import {controlVerbs,createFieldControl} from './world-field-control.mjs';
import {derivedEvidenceSource} from './evidence-origin.mjs';
import {fieldChoiceKey} from './field-actions.mjs';
import {sameJSON,scoreFieldEnding} from './v03-engine.mjs';

const only=(row,keys)=>row && typeof row==='object' && !Array.isArray(row) &&
  Object.keys(row).length===keys.length && keys.every(key=>Object.hasOwn(row,key));

// Fixed JSON may use the same witnessed 0.4 contract as builtins.
// createV03Engine and withRoomControl validate the rules and actor bindings.
export function validateRoomActions(pack) {
  const {fieldOffers,actions,identityRule,sourceMap}=pack;
  const exchange=fieldOffers?.witnessedExchange;
  if (!only(pack,['id','configId','version','contractVersion','profile','title','publicTitle','regionId',
      'start','settlement','timeLimit','parTime','scoringPolicy','nodes','edges','hotspots','inventory','evidence',
      'actors','identityRule','fieldControl','actions','fieldOffers','investigation','sourceMap']) ||
      pack.contractVersion!=='0.4' || pack.scoringPolicy?.id!=='v04-base-time' ||
      !only(sourceMap,['row','source']) || !only(sourceMap.source,['id','version','purpose','sha256']) ||
      sourceMap.source.id!==pack.id || sourceMap.source.version!==pack.version ||
      !pack.fieldControl || !pack.investigation?.investigationSpeakers ||
      exchange?.reporting?.configId!==pack.configId || !Array.isArray(actions) ||
      !actions.some(a=>a.identify && a.target===identityRule.suspectId) ||
      !actions.some(a=>a.negotiation==='return' && a.id===exchange.returnRule?.actionId) ||
      actions.some(a=>a.ending || a.negotiation && a.alsoGrant || Object.hasOwn(a,'requires') && !Array.isArray(a.requires)) ||
      pack.evidence.some(e=>identityRule.proof.includes(e.id) && derivedEvidenceSource(e)!==null))
    throw new TypeError('房间动作案包无效。');
  for (const offer of fieldOffers.offers) {
    if (!offer.exchange) continue;
    const {actionId,tier}=offer.exchange;
    const action=actions.find(a=>a.id===actionId);
    if (!action || action.amount!==offer.amount || action.tier!==tier ||
        (Object.hasOwn(action,'unit') && action.unit!==offer.unit))
      throw new TypeError('交割动作与报价不符：'+actionId);
  }
}

// Only the current room has both the complete command ledger and these roll events.
export function compileRoomScoring(config,ref,pack) {
  const policy=pack.scoringPolicy;
  const check=ok=>{if(!ok) throw new TypeError('无效的房间评分配置：'+ref)};
  if(policy?.id!=='room-events-v1') {
    check(!policy || !['timePolicy','optimalScore','combatPenalty','adjustments'].some(k=>Object.hasOwn(policy,k)));
    return null;
  }
  check(only(policy,['id','caseRef','configId','packVersion','timePolicy','optimalScore','combatPenalty','adjustments']) &&
    config.version==='room-script-pool-1' && config.itinerary.mode==='script-pool' && !config.itinerary.challenge &&
    [ref,pack.configId,pack.version].every(key=>typeof key==='string' && key) &&
    policy.caseRef===ref && policy.configId===pack.configId && policy.packVersion===pack.version &&
    config.cases[ref]?.builtin===pack.id+'='+pack.profile && pack.fieldNegotiation &&
    Object.hasOwn(pack,'fieldControl') &&
    (only(pack.fieldControl,['participants']) || only(pack.fieldControl,['participants','preparation'])));
  const {id,timePolicy,optimalScore,combatPenalty,adjustments}=policy;
  const integer=Number.isSafeInteger;
  check(only(timePolicy,['id','base','pointsPerUnit']) && only(timePolicy.base,['optimal','other']) &&
    ['v03-base-time','v04-base-time'].includes(timePolicy.id) && integer(timePolicy.base.other) &&
    integer(timePolicy.base.optimal) && integer(timePolicy.pointsPerUnit) && timePolicy.pointsPerUnit>=0 &&
    integer(optimalScore) && integer(combatPenalty) && combatPenalty>=0 && Array.isArray(adjustments));
  const interactions=pack.actions.filter(a=>(a.type??'interact')==='interact' && !a.repeat &&
    !a.identify && !a.negotiation && !a.ending);
  const actions=new Map(),facts=new Map();
  let bound=Math.abs(timePolicy.base.other)+Math.max(pack.parTime,pack.timeLimit)*timePolicy.pointsPerUnit+combatPenalty;
  for(const row of adjustments) {
    const byAction=only(row,['actionId','points']);
    check((byAction || only(row,['factId','points'])) && integer(row.points));
    const key=byAction?row.actionId:row.factId, entries=byAction?actions:facts;
    check(typeof key==='string' && key && !entries.has(key));
    if(byAction) check(interactions.some(a=>a.id===key));
    else check(pack.evidence.some(e=>e.id===key && e.kind==='fact' && derivedEvidenceSource(e)===null) &&
      interactions.some(a=>a.grant && (a.grant===key || a.alsoGrant?.includes(key))));
    entries.set(key,row.points);
    bound+=Math.abs(row.points);
  }
  check(integer(bound));

  // The return gate has already selected the agreement tier (or controlled 'other').
  // Read only this field's replayed effects. No counters or score inputs in commands.
  function score({report:{breakdown:b},history,evidence}) {
    if(b.baseTier==='optimal') return {...b,policy:id,baseScore:optimalScore,timeAdjustment:0,total:optimalScore};
    let eventAdjustment=history.some(h=>h.event?.type==='rolled') ? -combatPenalty : 0;
    for(const [key,points] of actions) if(history.some(h=>(h.id??h)===key)) eventAdjustment+=points;
    for(const [key,points] of facts) if(evidence.includes(key)) eventAdjustment+=points;
    return {...b,policy:id,eventAdjustment,total:b.total+eventAdjustment};
  }
  return {timePolicy:structuredClone(timePolicy),score};
}

// The room ledger replays the entire field, including its arrival inventory
// and the original draw. A witnessed exchange owns its own return gate.
export function withRoomControl(pack,base,scoring) {
  const assert=ok=>{if(!ok) throw new TypeError('无效的现场制伏配置。')};
  const exchange=pack.fieldOffers?.witnessedExchange;
  const site=(exchange??pack.fieldNegotiation)?.returnRule;
  const subject=pack.identityRule?.suspectId;
  const policy=pack.scoringPolicy;
  const actors=new Set(pack.actors?.map(a=>a.id));
  assert(site && site.targetId===subject && !site.passage && !pack.diceEncounter &&
    (exchange ? !pack.fieldNegotiation && actors.has(subject) : !actors.size) &&
    ['v03-base-time','v04-base-time'].includes(policy.id) &&
    Number.isSafeInteger(policy.base?.other) && Number.isSafeInteger(policy.pointsPerUnit));
  const places=new Map(pack.nodes.map(n=>[n.id,n]));
  const people=new Set(),commands=new Map(),pointsAt=new Map();
  const authored=new Set([...pack.actions,...pack.edges].map(a=>a.id));
  const {bindings,preparation,...rule}=pack.fieldControl;
  function bind(id,at,hotspot) {
    const points=pointsAt.get(at)??new Map();
    assert(places.has(at) && !places.get(at).terminal && typeof id==='string' && id &&
      !points.has(hotspot) && ![...points.values()].includes(id) && (!people.has(id)||actors.has(id)));
    const matches=pack.hotspots[at].filter(p=>p.id===hotspot);
    assert(matches.length===1 && matches[0].mode==='visible');
    const actions=pack.actions.filter(a=>a.at===at && a.target===hotspot && matches[0].actions.includes(a.id));
    assert(actions.length);
    if(exchange) {
      // A held-object interaction and the witness's shared counter can
      // have a different point ID. Neither makes a second participant.
      const owner=at===site.position && hotspot===pack.fieldOffers.target ? exchange.witnessId : hotspot;
      assert(actions.some(a=>!a.negotiation && (a.visibleIfHolding?.actorId??a.visibleWhen?.actorPresent??owner)===id));
    }
    points.set(hotspot,id);
    pointsAt.set(at,points);
    people.add(id);
  }
  if(exchange) {
    assert(only(pack.fieldControl,['participants','bindings']) && Array.isArray(bindings));
    for(const binding of bindings) {
      assert(only(binding,['id','at','hotspot']));
      bind(binding.id,binding.at,binding.hotspot);
    }
  } else {
    assert(!Object.hasOwn(pack.fieldControl,'bindings'));
    for(const [at,points] of Object.entries(pack.hotspots)) for(const p of points)
      if(p.mode==='visible' && p.dialogue) bind(p.id,at,p.id);
  }
  assert(pointsAt.get(site.position)?.get(subject)===subject);
  for(const id of people) for(const verb of [...Object.keys(controlVerbs),'return']) {
    const command=verb+':'+id;
    assert(!authored.has(command));
    if(!exchange||verb!=='return') commands.set(command,verb);
  }
  const present=(s,id)=>actors.has(id) ? s.sceneActors.some(a=>a.id===id) : pointsAt.get(s.position)?.get(id)===id;
  if(Object.hasOwn(pack.fieldControl,'preparation')) {
    assert(only(preparation,['targetId','actionId','factId','enemyHealth']));
    const {targetId,actionId,factId}=preparation;
    const action=pack.actions.find(a=>a.id===actionId);
    assert(targetId===subject && action && (action.type??'interact')==='interact' &&
      !action.repeat && !action.identify && !action.negotiation && !action.ending &&
      action.grant===factId && pack.evidence.some(e=>e.id===factId && e.kind==='fact'));
  }
  const control=createFieldControl(pack,{rule,preparation,places,present,assert,subject,only,controlledReturn:!exchange,
    participants:ids=>Array.isArray(ids)&&ids.length===people.size&&new Set(ids).size===ids.length&&ids.every(id=>people.has(id))});

  // Keep pre-existing room saves byte-compatible until the first encounter.
  function ready(s,health=null) {
    if(s.control) return s;
    const initial=control.initial(s.seed);
    const dice=initial.control.encounter;
    if(health!==null) dice.health=Math.min(health,dice.health);
    return {...s,...initial,people:{}};
  }
  function v03View(state) {
    const view=base.v03View(state);
    if(state.report?.returnAuthorization?.kind==='controlled') {
      view.description=state.report.outcome.result;
      view.region.nodes.find(n=>n.id===state.position).description=view.description;
      delete view.confrontation;
    }
    if(state.notice) view.notice=state.notice;
    if(state.phase!=='explore'||state.elapsed>=pack.timeLimit) return view;
    const {receipt,exchange:traded}=state.confrontation;
    if(receipt||traded) {
      const action=view.actions.find(a=>a.id===site.actionId);
      if(action) {
        action.fieldReturn=true;
        if(receipt) action.args.basisRevision=receipt.revision;
      }
      return view;
    }
    // Only use the live base projection for actors. Never persist sceneActors
    // or restore a point omitted by the original visibility/holding rules.
    const s=ready(state),active=s.control.active;
    const scene=exchange?{...s,sceneActors:view.sceneActors}:s;
    const points=pointsAt.get(s.position);
    if(active) view.actions=[];
    // The base view omits people whose ordinary dialogue is still locked.
    if(!exchange) for(const {confirmedLabel,...p} of pack.hotspots[s.position]) {
      if(control.eligible.has(p.id)&&present(s,p.id)&&!view.hotspots.some(h=>h.id===p.id))
        view.hotspots.push({...p,label:s.confirmed&&confirmedLabel?confirmedLabel:p.label,actions:[]});
    }
    for(const point of view.hotspots) {
      if(active) point.actions=[];
      const person=points?.get(point.id);
      if(!person||active&&active!==person) continue;
      function add(verb,target,{label,blocked,repeatable=false,preparationRevision}) {
        const spec=controlVerbs[verb],id=verb+':'+target;
        const args=preparationRevision?{targetId:target,preparationRevision}:{targetId:target};
        if(exchange) Object.assign(args,{at:s.position,hotspotId:point.id});
        point.actions.push(id);
        view.actions.push({...spec,id,type:'interact',entry:'hotspot',target,args,
          label:label??spec.label,cost:spec?.cost??0,enabled:!blocked,
          disabledReason:blocked?{code:'returnBlocked',text:blocked}:null,requiresConfirmation:true,
          ...(spec?{fieldConfirmation:true}:{fieldReturn:true}),
          fieldChoice:{category:'action',order:authored.size+Number(!spec),node:null,repeatable}});
      }
      control.candidates(scene,person,add);
      if(!exchange&&!active) {
        const proof=control.receipt(s,person);
        add('return',person,{label:proof?'现场送还（已制伏）':'现场送还',
          blocked:!proof?'须先取得本人同意或制伏此人。':s.position!==site.position?'当前地点不允许送还。':null});
      }
    }
    view.hotspots=view.hotspots.filter(p=>p.actions.length);
    return view;
  }

  function dispatch(state,command,options) {
    const reject=(code='unavailable',text='此处当前没有这项操作。')=>({ok:false,state,reason:{code,text}});
    const verb=commands.get(command.actionId);
    if(state.phase!=='explore'||state.elapsed>=pack.timeLimit||command.revision!==state.revision) return reject();
    if(!verb) {
      if(state.control?.active) return reject();
      const returning=!exchange && command.actionId===site.actionId;
      const receipt=state.confrontation.receipt;
      // Historical voluntary commands had just targetId. Their original
      // report must still compare exactly during replay.
      const legacy=returning && options.replaying && command.args?.basisRevision===undefined;
      if(returning&&!legacy) {
        if(!receipt||!sameJSON(command.args,{targetId:subject,basisRevision:receipt.revision})) return reject();
        command={...command,args:{targetId:subject}};
      }
      const result=base.v03Dispatch(state,command,options);
      if(result.ok) {
        delete result.state.notice;
        if(returning&&!legacy) result.state.report.returnAuthorization={
          target:subject,kind:'voluntary',consent:true,basisRevision:receipt.revision};
      }
      return result;
    }
    const view=v03View(state),choice=view.actions.find(a=>a.id===command.actionId);
    if(!choice||command.type!==choice.type) return reject();
    // Old saves recorded only the target, even after completing preparation.
    const prepared=verb==='engage' && choice.args.preparationRevision!==undefined;
    if((exchange||prepared)&&!only(command,['revision','type','actionId','args'])) return reject();
    const legacyEngage=prepared && options.replaying && command.args?.preparationRevision===undefined;
    const args=legacyEngage?{targetId:choice.target}:choice.args;
    if(!sameJSON(args,command.args)) return reject();
    if(!choice.enabled) return reject(choice.disabledReason.code,choice.disabledReason.text);
    const s=ready(state,options.health),{id,label,target,fieldChoice}=choice;
    const event={target,at:s.position};
    const next={...s,revision:s.revision+1,elapsed:Math.min(pack.timeLimit,s.elapsed+choice.cost),
      history:[...s.history,{id,args,event}]};
    if(next.elapsed===pack.timeLimit) {
      event.type='exhausted';
      next.phase='failed';
      next.control={...s.control,active:null};
      next.notice='行动时数已耗尽。';
    } else if(verb==='return') {
      const proof=control.receipt(s,target);
      if(!proof||s.control.active||s.position!==site.position) return reject();
      if(target!==subject) return reject('wrongRecipient','此人不是本案的送还对象。可以继续调查或选择其他人。');
      Object.assign(event,{type:'returned',basis:'controlled',basisRevision:proof.revision});
      next.phase='complete';
      next.position=pack.settlement;
      next.visited=[...s.visited,next.position];
      next.notice='已执行现场送还。';
      next.report={...scoreFieldEnding(pack,{id:'controlled',label,ending:'other'},next.elapsed),
        endingLabel:label,outcome:{result:next.notice},
        returnAuthorization:{target,kind:event.basis,consent:false,basisRevision:proof.revision}};
    } else next.notice=control.apply(s,next,event,verb,legacyEngage);
    const result={ok:true,state:next,message:next.notice};
    const hotspot=args.hotspotId??target;
    if(options.recordField && next.phase!=='failed') result.fieldRecord={
      key:fieldChoiceKey(choice),revision:next.revision,action:{id,label,fieldChoice},
      position:s.position,positionLabel:places.get(s.position).label,targetId:hotspot,
      targetLabel:view.hotspots.find(p=>p.id===hotspot).label,scene:null,feedback:[next.notice],acquired:[]};
    return result;
  }
  return {...base,v03View,v03Dispatch(state,command,options) {
    const result=dispatch(state,command,options);
    if(scoring && result.ok && result.state.phase==='complete')
      result.state.report.breakdown=scoring.score(result.state);
    return result;
  }};
}
