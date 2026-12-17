import {controlVerbs,createFieldControl} from './world-field-control.mjs';
import {fieldChoiceKey} from './field-actions.mjs';
import {sameJSON,scoreFieldEnding} from './v03-engine.mjs';

// Static, visible people in a negotiated builtin. The room ledger replays
// the entire field, including its arrival inventory and the original draw.
export function withRoomControl(pack,base) {
  const assert=ok=>{if(!ok) throw new TypeError('无效的现场制伏配置。')};
  const site=pack.fieldNegotiation?.returnRule;
  const subject=pack.identityRule?.suspectId;
  const policy=pack.scoringPolicy;
  assert(site && site.targetId===subject && !site.passage && !pack.diceEncounter &&
    !pack.actors?.length && ['v03-base-time','v04-base-time'].includes(policy.id) &&
    Number.isSafeInteger(policy.base?.other) && Number.isSafeInteger(policy.pointsPerUnit));
  const places=new Map(pack.nodes.map(n=>[n.id,n]));
  const people=new Map(),commands=new Map();
  const authored=new Set([...pack.actions,...pack.edges].map(a=>a.id));
  for(const [at,points] of Object.entries(pack.hotspots)) for(const p of points) {
    if(p.mode!=='visible'||!p.dialogue) continue;
    assert(places.has(at) && !places.get(at).terminal && typeof p.id==='string' && p.id &&
      !people.has(p.id) && points.filter(q=>q.id===p.id).length===1 &&
      pack.actions.some(a=>a.at===at && a.target===p.id && p.actions.includes(a.id)));
    people.set(p.id,at);
    for(const verb of [...Object.keys(controlVerbs),'return']) {
      const id=verb+':'+p.id;
      assert(!authored.has(id));
      commands.set(id,verb);
    }
  }
  assert(people.get(subject)===site.position);
  const present=(s,id)=>people.get(id)===s.position;
  const only=(row,keys)=>row && typeof row==='object' && !Array.isArray(row) &&
    Object.keys(row).length===keys.length && keys.every(key=>Object.hasOwn(row,key));
  const {preparation,...rule}=pack.fieldControl;
  if(Object.hasOwn(pack.fieldControl,'preparation')) {
    assert(only(preparation,['targetId','actionId','factId','enemyHealth']));
    const {targetId,actionId,factId}=preparation;
    const action=pack.actions.find(a=>a.id===actionId);
    assert(targetId===subject && action && (action.type??'interact')==='interact' &&
      !action.repeat && !action.identify && !action.negotiation && !action.ending &&
      action.grant===factId && pack.evidence.some(e=>e.id===factId && e.kind==='fact'));
  }
  const control=createFieldControl(pack,{rule,preparation,places,present,assert,subject,only,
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
    const consent=state.confrontation.receipt;
    if(consent) {
      const action=view.actions.find(a=>a.id===site.actionId);
      if(action) {
        action.fieldReturn=true;
        action.args.basisRevision=consent.revision;
      }
      return view;
    }
    const s=ready(state),active=s.control.active;
    if(active) view.actions=[];
    // The base view omits people whose ordinary dialogue is still locked.
    for(const {confirmedLabel,...p} of pack.hotspots[s.position]) {
      if(control.eligible.has(p.id)&&present(s,p.id)&&!view.hotspots.some(h=>h.id===p.id))
        view.hotspots.push({...p,label:s.confirmed&&confirmedLabel?confirmedLabel:p.label,actions:[]});
    }
    for(const point of view.hotspots) {
      if(active) point.actions=[];
      if(!control.eligible.has(point.id)||!present(s,point.id)||active&&active!==point.id) continue;
      function add(verb,target,{label,blocked,repeatable=false,preparationRevision}) {
        const spec=controlVerbs[verb],id=verb+':'+target;
        const args=preparationRevision?{targetId:target,preparationRevision}:{targetId:target};
        point.actions.push(id);
        view.actions.push({...spec,id,type:'interact',entry:'hotspot',target,args,
          label:label??spec.label,cost:spec?.cost??0,enabled:!blocked,
          disabledReason:blocked?{code:'returnBlocked',text:blocked}:null,requiresConfirmation:true,
          ...(spec?{fieldConfirmation:true}:{fieldReturn:true}),
          fieldChoice:{category:'action',order:authored.size+Number(!spec),node:null,repeatable}});
      }
      control.candidates(s,point.id,add);
      if(!active) {
        const proof=control.receipt(s,point.id);
        add('return',point.id,{label:proof?'现场送还（已制伏）':'现场送还',
          blocked:!proof?'须先取得本人同意或制伏此人。':s.position!==site.position?'当前地点不允许送还。':null});
      }
    }
    view.hotspots=view.hotspots.filter(p=>p.actions.length);
    return view;
  }

  function v03Dispatch(state,command,options) {
    const reject=(code='unavailable',text='此处当前没有这项操作。')=>({ok:false,state,reason:{code,text}});
    const verb=commands.get(command.actionId);
    if(state.phase!=='explore'||state.elapsed>=pack.timeLimit||command.revision!==state.revision) return reject();
    if(!verb) {
      if(state.control?.active) return reject();
      const returning=command.actionId===site.actionId;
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
    if(prepared&&!only(command,['revision','type','actionId','args'])) return reject();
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
    if(options.recordField && next.phase!=='failed') result.fieldRecord={
      key:fieldChoiceKey(choice),revision:next.revision,action:{id,label,fieldChoice},
      position:s.position,positionLabel:places.get(s.position).label,targetId:target,
      targetLabel:view.hotspots.find(p=>p.id===target).label,scene:null,feedback:[next.notice],acquired:[]};
    return result;
  }
  return {...base,v03View,v03Dispatch};
}
