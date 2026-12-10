import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {basename,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {catalogSession} from '../../dist/v04-shared-runtime-sessions.mjs';
import {obligationScopes} from '../../dist/world-obligations.mjs';
import {digest,json,sha256} from './producer.mjs';

const eventFor={talk:'talked',observe:'observed',sign:'signed',verify:'identified',negotiate:'opened',
  raise:'refused',offer:'agreed',return:'returned',dispatch:'relief-dispatched',takeover:'relief-on-post',
  check:'compared',present:'compared',transfer:'transferred',read:'researched',ask:'researched',relocate:'relocated',
  use:'used',pickup:'equipped',
  releaseObligation:'obligation-released',clearPassage:'passage-cleared',divertPassage:'passage-cooperated',
  authorizeCarry:'carry-authorized'};
const investigationKeys=['investigationLanes','investigationCards','investigationLeads','investigationLinks'];

export function compileCandidateComparison(bytes,row,ledgerRow,mapping) {
  function check(condition,path,message) {
    if(!condition) throw new Error(`${row}${path}：${message}`);
  }
  const {candidate}=ledgerRow??{};
  check(ledgerRow?.status==='isolated-candidate'&&candidate?.sha256===mapping.sha256&&
    sha256(bytes)===mapping.sha256,'/','原包字节与固定台账不符');
  const source=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  check(source.id===candidate.id&&source.version===candidate.version,'/','案包身份与台账不符');
  const {identityRule,fieldNegotiation,investigation}=source;
  const subject=identityRule.suspectId;
  const {opening,returnRule,agreements,copy}=fieldNegotiation;
  const {field,materialInputs,partial,itemUse,followup,fieldClaims=[],handlers={}}=mapping;
  const materialWitness=mapping.scope==='material-check-witness';
  const combination=mapping.scope==='candidate-combination';
  check(mapping.scope===undefined||materialWitness||combination,'/actions','未知局部对照范围');
  if(combination) {
    check(field&&mapping.sourceReference&&ledgerRow.sourceDifference&&mapping.agreementTiers,
      '/','组合对照须保留来源分歧与独立协议档次');
    const protocols=Object.keys(mapping.agreementTiers).sort();
    check(digest(Object.keys(agreements).sort())===digest(protocols)&&digest([...candidate.agreements].sort())===digest(protocols),
      '/fieldNegotiation/agreements','固定候选与台账的协议集合不符');
  }
  if(materialWitness) check(field&&materialInputs&&!partial&&!mapping.obligation&&
    mapping.omissions&&Object.keys(mapping.omissions).length>0&&
    mapping.actions.every(([verb])=>['read','ask','verify','negotiate','present','raise','offer','return','omit'].includes(verb)),
  '/actions','局部只支持原材料、现场核对及其拒绝分支');
  const actors=field?source.actors??[]:[];
  const actorOrigins=new Map(actors.map(actor=>[actor.id,actor.at]));
  const facts=new Map(source.evidence.map(fact=>[fact.id,fact]));
  const names=new Map(), usedIds=new Map();
  function id(value) {
    if(names.has(value)) return names.get(value);
    const normalized=value.toLowerCase().replace(/[^a-z0-9_-]+/g,'-');
    check(/^[a-z][a-z0-9_-]*$/.test(normalized)&&!usedIds.has(normalized),'/','标识无效或转换冲突 '+value);
    names.set(value,normalized);
    usedIds.set(normalized,value);
    return normalized;
  }
  const targetId=ref=>id(field?.aliases?.[ref]??ref);
  check(source.actions.length===mapping.actions.length&&
    Object.keys(investigation.investigationBeats).length===(field?.beats??source.actions.length),'/actions','动作或短拍分母与映射不符');
  const sourceActions=new Map();
  const observations=new Map(), questions=new Map(), checks=new Map(), refusals=[], offers=[], readings=new Map();
  const attendance=new Map(), inventory=[];
  const topics=[], relocations=[], materialChecks=[], pickups=[];
  const choices={}, scenes=[], receipts={}, endings=[];
  const mappedActions={}, mappedEdges={}, producedFacts={};
  const witnessOmissions=[];
  let undertaking, relief, transfer, identity, obligation, omitted, passage, passageCooperation, carriedReturn;
  let bestOffer;
  for(const [index,action] of source.actions.entries()) {
    const [verb,sourceId]=mapping.actions[index];
    const path='/actions/'+index;
    const {target,at,grant,requires=[],negotiation,identify,afterIdentity,label,detail}=action;
    const local=targetId(target);
    const validCost=['dispatch','takeover'].includes(verb)?Number.isSafeInteger(action.cost)&&action.cost>0:
      action.cost===(verb==='return'?0:1);
    check(action.id===sourceId&&validCost&&action.entry==='hotspot'&&
      source.hotspots[at].some(p=>p.id===target&&p.actions.includes(sourceId))&&
      Array.isArray(requires)&&requires.every(fact=>facts.has(fact))&&(!grant||facts.has(grant)),path,'动作、现场、时数或材料不符');
    for(const [field,expected] of Object.entries(mapping.fixedActions?.[sourceId]??{})) {
      const keys=field.split('.');
      check(digest(keys.reduce((value,key)=>value?.[key],action))===digest(expected),
        path+'/'+keys.join('/'),'固定候选的原条件不符');
    }
    const common=['id','at','target','cost','entry','label','detail','publicHints'];
    const fields={talk:['category','grant'],observe:['category','grant'],sign:['category','requires','grant'],
      raise:['category','requires','afterIdentity','grant'],verify:['identify'],negotiate:['afterIdentity','negotiation','category'],
      offer:['afterIdentity','negotiation','category','requires'],return:['afterIdentity','negotiation'],
      dispatch:['category','requires','grant'],takeover:['category','requires','grant'],
      check:['category','requires','grant'],present:['category','requires','grant','afterIdentity'],transfer:['category','requires','grant'],
      read:['category','grant','requires'],ask:['category','grant','requires','afterIdentity'],
      relocate:['category','requires','grant','actorMoves'],releaseObligation:['category','requires','grant','afterIdentity'],
      clearPassage:['category','requires','grant','afterIdentity'],divertPassage:['category','requires','grant'],
      authorizeCarry:['category','requires','grant','afterIdentity'],
      use:['category','grant','requires','type','instanceId','afterIdentity'],pickup:['type','instanceId'],
      omit:['category','requires','grant']};
    const withConditions=field&&['read','ask','relocate','raise','offer','verify','present','releaseObligation',
      'clearPassage','divertPassage','authorizeCarry','omit','use'].includes(verb);
    const witnessOmit=materialWitness&&verb==='omit';
    for(const name of Object.keys(action)) check(common.includes(name)||fields[verb].includes(name)||
      withConditions&&(name==='visibleWhen'||name==='visibleIf'&&['verify','read','ask'].includes(verb))||
      witnessOmit&&name==='afterIdentity',
    path+'/'+name,'动作含未映射字段');
    const {visibleIf=[],visibleWhen={}}=action;
    check(!withConditions||visibleWhen&&typeof visibleWhen==='object'&&!Array.isArray(visibleWhen),
      path+'/visibleWhen','在场与排除条件须为对象');
    const {excludes=[],actorPresent,completedAction}=visibleWhen;
    if(withConditions) {
      for(const name of Object.keys(visibleWhen)) check(name==='excludes'&&verb!=='verify'||
        name==='actorPresent'&&['read','ask','verify','offer'].includes(verb)||
        name==='completedAction'&&(['raise','present','ask','releaseObligation','clearPassage','authorizeCarry','use'].includes(verb)||
          combination&&['relocate','read'].includes(verb)||witnessOmit),
      path+'/visibleWhen/'+name,'未映射条件');
      check(Array.isArray(visibleIf)&&visibleIf.every(fact=>facts.has(fact)),path+'/visibleIf','未知前置事实');
      check(Array.isArray(excludes)&&excludes.every(fact=>facts.has(fact)),path+'/visibleWhen/excludes','未知排除事实');
      check(actorPresent===undefined||actorOrigins.has(actorPresent),path+'/visibleWhen/actorPresent','未知在场人物');
    }
    if(completedAction!==undefined||['present','clearPassage','authorizeCarry'].includes(verb)) check(completedAction===opening.id&&
      at===returnRule.position&&(target===subject&&afterIdentity===true||combination&&['read','relocate'].includes(verb)&&
        !afterIdentity),path+'/visibleWhen/completedAction','须完成原本人开谈');
    if(afterIdentity!==undefined&&['ask','releaseObligation'].includes(verb)) {
      check(afterIdentity===false||afterIdentity===true&&target===subject&&at===returnRule.position,
        path+'/afterIdentity','身份条件须绑定现场本人');
    }
    const handler=handlers[sourceId];
    if(handler) {
      const hotspot=source.hotspots[at].find(point=>point.id===target);
      check(field&&['read','ask'].includes(verb)&&handler.at===at&&handler.target===target&&actorPresent===undefined&&
        facts.get(grant)?.source===hotspot.id,path,'办理人须随原现场材料绑定');
      const participant={id:id(handler.id),at:id(at),label:hotspot.label,u:hotspot.u,v:hotspot.v,kind:'person'};
      const prior=attendance.get(participant.id);
      check(!prior||prior.at===participant.at&&prior.label===participant.label,path,'办理人的现场来源不一致');
      attendance.set(participant.id,participant);
    }
    const participant=actorPresent??handler?.id;
    const presence=participant===undefined?{}:{present:[id(participant)]};
    const identityMaterials=mapping.identityMaterials?.[sourceId]??[];
    const openingPointer=completedAction?path+'/visibleWhen/completedAction':null;
    if(['verify','negotiate','offer','return'].includes(verb)) check(target===subject&&at===returnRule.position&&
      (verb==='verify'?identify===true:afterIdentity===true),path,'现场本人身份或条件不符');
    const when={event:eventFor[verb],target:local};
    switch(verb) {
      case 'talk':
      case 'observe': {
        check(grant&&action.category===(verb==='talk'?'talk':'inspect'),path,'普通动作类型不符');
        const table=verb==='talk'?questions:observations;
        check(!table.has(target),path,'同一热点有未区分的普通回应');
        table.set(target,[id(grant)]);
        break;
      }
      case 'read':
      case 'ask':
        check(field&&grant&&action.category===(verb==='ask'?'talk':'inspect'),path,'调查主题类型不符');
        if(fieldClaims.includes(sourceId)) check(verb==='ask'&&completedAction&&facts.get(grant).kind==='claim'&&
          facts.get(grant).source===target&&!identityRule.proof.includes(grant),path+'/grant','未核实的现场说法须保留为陈述');
        when.variant=id(grant);
        topics.push({id:when.variant,target:local,at:id(at),kind:verb,records:[id(grant)],requires:requires.map(id),
          ...(visibleIf.length?{visibleWith:visibleIf.map(id)}:{}),...(excludes.length?{hideWith:excludes.map(id)}:{}),...presence,
          ...(completedAction?{requiresOpened:true}:{}),...(afterIdentity||completedAction?{requiresIdentity:true}:{})});
        break;
      case 'use': {
        const kit=source.inventory;
        const [item]=kit?.items??[], [tool]=kit?.tools??[], [endpoint]=kit?.targets??[];
        const fromField=Boolean(itemUse?.pickup);
        check(field&&itemUse?.action===sourceId&&itemUse.instanceId===action.instanceId&&action.type==='use'&&
          action.category==='item'&&facts.get(grant)?.kind==='fact'&&facts.get(grant).source===target&&excludes.length===0&&
          (fromField?completedAction&&afterIdentity===true:!completedAction&&!afterIdentity),
        path+'/instanceId','使用须绑定原实例、地点及相关事实');
        check(kit?.items?.length===1&&item.instanceId===action.instanceId&&item.width===1&&item.height===1&&
          item.rotatable===false&&item.maxUses===null,'/inventory/items/0','原实例须为不可旋转、无限次的单格物品');
        check(item.origin===(fromField?'world':'bureau'),'/inventory/items/0/origin','物品来源与原取得方式不符');
        check(fromField?kit.initial?.length===0:kit.initial?.length===1&&kit.initial[0]===item.instanceId,
          '/inventory/initial','初始携带与原取得方式不符');
        check(kit.tools?.length===1&&tool.instanceId===action.instanceId&&tool.removeWhenEmpty===false&&
          typeof tool.protocol==='string','/inventory/tools/0','缺原实例工具协议');
        check(kit.targets?.length===1&&endpoint.id===target&&endpoint.at===at&&endpoint.protocol===tool.protocol,
          '/inventory/targets/0','工具协议须绑定原现场目标');
        check(kit.endpoints?.length===0,'/inventory/endpoints','不接入此对照外的物品端点');
        check(kit.discardable?.length===0,'/inventory/discardable','原物不可丢弃');
        when.acquired=id(grant);
        readings.set(local,{medium:id(tool.protocol),records:[id(grant)],requires:requires.map(id),once:true,
          ...(fromField?{instanceId:id(item.instanceId),requiresOpened:true}:{})});
        inventory.push({id:id(action.instanceId),visual:item.itemId,label:item.label,origin:item.origin,
          medium:id(tool.protocol),x:0,y:0,uses:item.maxUses});
        break;
      }
      case 'pickup':
        check(combination&&itemUse?.pickup===sourceId&&action.type==='pickup'&&action.instanceId===itemUse.instanceId&&
          !grant,path+'/instanceId','中途拾取只允许指定的原世界实例');
        when.variant=id(action.instanceId);
        pickups.push({id:when.variant,at:id(at),target:local,cost:action.cost});
        break;
      case 'relocate': {
        const moves=action.actorMoves;
        check(field&&action.category==='inspect'&&Array.isArray(moves)&&moves.length>0,path+'/actorMoves','缺现场人员迁移');
        const to=moves[0].to;
        const people=new Set();
        for(const [i,move] of moves.entries()) {
          const pointer=path+'/actorMoves/'+i;
          for(const name of Object.keys(move)) check(['actorId','to'].includes(name),pointer+'/'+name,'未映射人员迁移条件');
          check(actorOrigins.get(move.actorId)===at&&!people.has(move.actorId),pointer+'/actorId','人物须唯一且在原场');
          check(move.to===to&&move.to!==at&&source.nodes.some(n=>n.id===to&&!n.terminal),pointer+'/to','迁移须抵达同一有效地点');
          people.add(move.actorId);
        }
        check(facts.get(grant)?.kind==='fact'&&facts.get(grant).source===target,path+'/grant','迁移事实须来自当前原热点');
        when.variant=id(sourceId);
        relocations.push({id:when.variant,at:id(at),target:local,actors:[...people].map(id),to:id(to),
          requires:requires.map(id),excludes:excludes.map(id),resultFact:id(grant),cost:action.cost,
          ...(completedAction?{requiresOpened:true}:{})});
        break;
      }
      case 'sign':
        check(!undertaking&&requires.length===2&&facts.get(grant)?.kind==='fact',path,'缺签收材料或签收凭据');
        undertaking={...mapping.undertaking,signer:id(target),at:id(at),requires:requires.map(id),
          receiptFact:id(grant),cost:action.cost};
        break;
      case 'dispatch':
        check(mapping.relief&&!relief&&action.category==='talk'&&facts.get(grant)?.kind==='fact',
          path,'缺独立调派来源');
        relief={unit:mapping.relief.unit,dispatchAt:id(at),dispatcher:id(target),dispatchRequires:requires.map(id),
          dispatchFact:id(grant),dispatchCost:action.cost};
        break;
      case 'takeover':
        check(relief&&!relief.postAt&&action.category==='talk'&&facts.get(grant)?.kind==='fact'&&
          requires.map(id).includes(relief.dispatchFact),path,'岗位核验须绑定原调派');
        Object.assign(relief,{postAt:id(at),postTarget:id(target),takeoverRequires:requires.map(id),onPostFact:id(grant),
          takeoverCost:action.cost});
        break;
      case 'check':
        check(!checks.has(target)&&action.category==='inspect'&&requires.length===1&&facts.get(grant)?.kind==='fact',
          path,'缺现场比对材料或结果');
        checks.set(target,[{material:id(requires[0]),result:id(grant),showMissing:true}]);
        when.acquired=id(grant);
        break;
      case 'present': {
        const materials=materialInputs?.[sourceId];
        check(action.category==='talk'&&Array.isArray(materials)&&materials.length>0&&
          identityMaterials.every(id=>identityRule.proof.includes(id)&&materials.includes(id)&&!requires.includes(id))&&
          materials.every(id=>(requires.includes(id)||identityMaterials.includes(id))&&facts.get(id)?.kind==='fact'&&!facts.get(id).derivedFrom)&&
          new Set(materials.map(id=>facts.get(id).source)).size===materials.length,
        path+'/requires','出示材料须有独立的原来源与前置绑定');
        check(facts.get(grant)?.kind==='fact'&&facts.get(grant).source===target,path+'/grant','核对结论须来自现场本人');
        when.variant=id(grant);
        materialChecks.push({at:id(at),target:local,materials:materials.map(id),requires:requires.filter(id=>!materials.includes(id)).map(id),
          excludes:excludes.map(id),requiresOpened:true,resultFact:when.variant,cost:action.cost});
        break;
      }
      case 'divertPassage': {
        const spec=mapping.passage;
        check(field&&spec?.interference&&!passageCooperation&&action.category==='inspect'&&at===returnRule.position&&
          requires.length===1&&requires[0]===spec.compared&&facts.get(grant)?.kind==='fact'&&facts.get(grant).source===target,
        path,'现场协作须绑定原参照热点与本人核对');
        when.variant=id(spec.id);
        passageCooperation={target:local,actor:id(subject),participant:id(spec.interference),excludes:excludes.map(id),
          resultFact:id(grant),cost:action.cost};
        break;
      }
      case 'clearPassage': {
        const spec=mapping.passage;
        check(field&&spec&&!passage&&action.category==='talk'&&Boolean(spec.interference)===Boolean(passageCooperation)&&
          requires.length===1&&requires[0]===(passageCooperation?.resultFact??spec.compared)&&
          facts.get(grant)?.kind==='fact'&&facts.get(grant).source===target,
        path,'缺须由本人核对支持的现场通行裁决');
        when.variant=id(spec.id);
        passage={id:when.variant,at:id(at),party:['investigator',local],blockers:spec.blockers,
          compared:id(spec.compared),excludes:excludes.map(id),resultFact:id(grant),cost:action.cost,
          ...(passageCooperation?{cooperation:passageCooperation}:{})};
        break;
      }
      case 'authorizeCarry': {
        const spec=mapping.carriedReturn;
        check(field&&spec&&!carriedReturn&&action.category==='talk'&&requires.length===1&&requires[0]===spec.compared&&
          excludes.includes(spec.refusal)&&facts.get(grant)?.kind==='fact'&&facts.get(grant).source===target,
        path,'随身放行须绑定原本人、核对记录与扣物拒绝');
        when.variant=id(spec.id);
        carriedReturn={id:when.variant,at:id(at),holder:local,instanceId:id(spec.instanceId),compared:id(spec.compared),
          refusal:id(spec.refusal),excludes:excludes.map(id),resultFact:id(grant),cost:action.cost};
        break;
      }
      case 'releaseObligation': {
        const relation=mapping.obligation;
        check(field&&relation?.action===sourceId&&!obligation&&obligationScopes.includes(relation.scope),path,'缺唯一、有效的源关系范围');
        check(action.category===(target===subject?'talk':'inspect'),path+'/category','解除须绑定原现场交互');
        check(facts.get(grant)?.kind==='fact'&&facts.get(grant).source===target,path+'/grant','解除事实须来自原现场');
        obligation={relationId:id(relation.relationId),scope:relation.scope,at:id(at),target:local,requires:requires.map(id),
          excludes:excludes.map(id),requiresOpened:Boolean(completedAction),requiresIdentity:afterIdentity===true,
          resultFact:id(grant),cost:action.cost};
        when.acquired=obligation.resultFact;
        break;
      }
      case 'omit':
        if(witnessOmit) {
          const reason=mapping.omissions[sourceId];
          check(typeof reason==='string'&&reason.trim()&&['talk','inspect'].includes(action.category)&&
            facts.get(grant)?.kind==='fact'&&facts.get(grant).source===target&&
            (afterIdentity===undefined||afterIdentity===true&&target===subject&&at===returnRule.position),
          path,'局部见证的后续影响缺匹配的原节点或原因');
          const beats='/investigation/investigationBeats/'+sourceId;
          check(Array.isArray(investigation.investigationBeats[sourceId])&&investigation.investigationBeats[sourceId].length>0,
            beats,'待决原动作缺短拍来源');
          witnessOmissions.push({id:sourceId,path,result:path+'/grant',resultFact:grant,requires:path+'/requires',
            ...(openingPointer?{opening:openingPointer}:{}),
            ...(visibleWhen.excludes?{excludes:path+'/visibleWhen/excludes'}:{}),
            beats,reason});
          continue;
        }
        check(field&&mapping.obligation&&partial?.action===sourceId&&partial.resultFact===grant&&!omitted&&
          action.category==='inspect'&&requires.includes(obligation?.resultFact)&&facts.get(grant)?.kind==='fact'&&
          facts.get(grant).source===target,path,'局部对照所缺的后续裁决须有原节点');
        omitted={id:sourceId,path,result:path+'/grant',requires:path+'/requires',excludes:path+'/visibleWhen/excludes',
          beats:'/investigation/investigationBeats/'+sourceId,reason:partial.reason};
        continue;
      case 'transfer':
        check(mapping.transfer&&!transfer&&facts.get(grant)?.kind==='fact'&&requires.includes(mapping.transfer.allocation.warrant),
          path,'兑付须引用原核拨与实收事实');
        transfer={...mapping.transfer,at:id(at),target:id(target),handler:id(target),recipient:id(subject),
          present:[id(target),id(subject)],requires:requires.map(id),receipt:id(grant),cost:action.cost,immediate:false};
        break;
      case 'raise':
        check(facts.get(grant)?.kind==='claim',path,'拒绝回应只能记录原陈述');
        refusals.push({id:id(grant),target:local,requires:requires.map(id),afterIdentity:afterIdentity===true,claim:id(grant),
          ...(field?{at:id(at),excludes:excludes.map(id)}:{}),...(completedAction?{requiresOpened:true}:{})});
        when.acquired=id(grant);
        break;
      case 'verify':
        when.outcome='confirmed';
        if(field) identity={at:id(at),visibleWith:visibleIf.map(id),...presence};
        break;
      case 'negotiate':
        check(negotiation==='open'&&sourceId===opening.id,path,'开谈契约不符');
        break;
      case 'offer': {
        const agreement=agreements[sourceId];
        const expectedTier=combination?mapping.agreementTiers[sourceId]:'optimal';
        check(['optimal','other'].includes(expectedTier)&&agreement?.tier===expectedTier,
          '/fieldNegotiation/agreements/'+sourceId+'/tier','协议档次与固定候选不符');
        check(negotiation==='agree'&&candidate.agreements.includes(sourceId)&&
          (!mapping.undertaking||undertaking&&requires.map(id).includes(undertaking.receiptFact))&&
          (!mapping.relief||relief?.postAt&&requires.map(id).includes(relief.onPostFact))&&
          (!mapping.transfer||transfer&&requires.map(id).includes(transfer.receipt))&&
          (!mapping.passage||passage&&requires.includes(passage.resultFact))&&
          (!mapping.carriedReturn||carriedReturn&&requires.includes(carriedReturn.resultFact))&&
          (!mapping.obligation||obligation&&requires.includes(partial?.resultFact??obligation.resultFact)),
        path,'同意缺少原包授权或前置步骤');
        when.offer=id(sourceId);
        if(agreement.tier==='optimal') {
          check(bestOffer===undefined,'/fieldNegotiation/agreements','须有唯一最优协议');
          bestOffer=when.offer;
        }
        offers.push({id:when.offer,requires:requires.map(id),visibleWith:[],
          ...(field?{excludes:excludes.map(id),...presence}:{}),
          ...(undertaking?{undertaking:undertaking.id}:{}),...(relief?{relief:relief.unit}:{}),
          ...(transfer?{transfer:transfer.id}:{}),...(obligation?{obligation:obligation.relationId}:{})});
        if(passage) offers.at(-1).passage=passage.id;
        if(carriedReturn) offers.at(-1).fieldEffect=carriedReturn.id;
        receipts[when.offer]=agreement.receipt;
        endings.push({when:{event:'returned',target:id(subject),basis:'voluntary',offer:when.offer},
          label:agreement.offer.label,...agreement.outcome,handoverSteps:[...agreement.receipt.steps,copy.returnedStep]});
        break;
      }
      case 'return':
        check(negotiation==='return'&&sourceId===returnRule.actionId&&target===returnRule.targetId,path,'送还地点或目标不符');
        when.basis='voluntary';
        break;
    }
    const runtimeId=[['check','present'].includes(verb)?'compare':verb==='pickup'?'equip':verb,local,
      verb==='use'?id(action.instanceId):verb==='raise'?id(grant):verb==='check'?id(requires[0]):verb==='releaseObligation'?obligation.relationId:
        when.offer??when.variant].filter(Boolean).join(':');
    const beats=investigation.investigationBeats[sourceId];
    const backdrop=investigation.investigationBackdrops?.[sourceId];
    check(Array.isArray(beats)&&beats.length>0||field&&['verify','return','pickup'].includes(verb)&&beats===undefined&&!backdrop,path,'缺原短拍');
    if(combination&&grant) {
      check(!Object.hasOwn(producedFacts,grant),path+'/grant','此事实已有唯一生产动作');
      producedFacts[grant]={action:runtimeId,event:when.event,result:path+'/grant'};
    }
    mappedActions[runtimeId]={id:sourceId,path,...(beats?{beats:'/investigation/investigationBeats/'+sourceId,
      story:'/story/nodes/'+scenes.length}:{}),...(backdrop?{backdrop:'/investigation/investigationBackdrops/'+sourceId}:{}),
      ...(handler?{handler:{id:participant,hotspot:'/hotspots/'+at+'/'+source.hotspots[at].findIndex(point=>point.id===target),
        result:path+'/grant'}}:{}),
      ...(verb==='use'?{instance:path+'/instanceId',item:'/inventory/items/0',initial:itemUse.pickup?'/inventory/initial':'/inventory/initial/0',
        protocol:'/inventory/tools/0/protocol',target:'/inventory/targets/0',result:path+'/grant'}:{}),
      ...(combination?{
        ...(action.visibleWhen&&Object.hasOwn(visibleWhen,'excludes')?{excludes:path+'/visibleWhen/excludes'}:{}),
        ...(openingPointer?{opening:openingPointer}:{}),
        ...(verb==='relocate'?{moves:path+'/actorMoves',requires:path+'/requires'}:{}),
        ...(verb==='pickup'?{instance:path+'/instanceId',item:'/inventory/items/0',initial:'/inventory/initial',
          discardable:'/inventory/discardable'}:{}),
      }:{}),
      ...(verb==='sign'&&field?{signer:path+'/target',location:path+'/at',materials:path+'/requires',receipt:path+'/grant'}:{}),
      ...(verb==='present'?{materials:materialInputs[sourceId].map(id=>identityMaterials.includes(id)?
        '/identityRule/proof/'+identityRule.proof.indexOf(id):path+'/requires/'+requires.indexOf(id)),
        dependencies:requires.flatMap((id,i)=>materialInputs[sourceId].includes(id)?[]:[path+'/requires/'+i]),
        opening:path+'/visibleWhen/completedAction',result:path+'/grant'}:{}),
      ...(['clearPassage','divertPassage'].includes(verb)?{at:path+'/at',target:path+'/target',cost:path+'/cost',requires:path+'/requires',
        excludes:path+'/visibleWhen/excludes',...(openingPointer?{opening:openingPointer}:{}),result:path+'/grant',
        worldRule:'/world/localPassage'+(verb==='divertPassage'?'/cooperation':'')}:{}),
      ...(verb==='authorizeCarry'?{at:path+'/at',target:path+'/target',cost:path+'/cost',requires:path+'/requires',
        excludes:path+'/visibleWhen/excludes',opening:openingPointer,result:path+'/grant',worldRule:'/world/carriedReturn'}:{}),
      ...(mapping.obligation||materialWitness&&verb==='present'?{...Object.fromEntries(['at','target','cost','requires','afterIdentity']
        .filter(name=>Object.hasOwn(action,name)).map(name=>[name,path+'/'+name])),
        ...(action.visibleWhen?.excludes?{excludes:path+'/visibleWhen/excludes'}:{}),...(openingPointer?{opening:openingPointer}:{}),
        ...(verb==='releaseObligation'?{relationId:obligation.relationId,scope:obligation.scope,result:path+'/grant'}:{})}:{})};
    choices[runtimeId]={label,...(detail?{detail}:{})};
    if(beats) scenes.push({when,lines:beats.map(([speaker,text,mode])=>({speaker:id(speaker),text,...(mode?{mode}:{})})),
      ...(backdrop?{backdrop:{...backdrop,hotspots:backdrop.hotspots.map(point=>({...point,id:targetId(point.id)}))}}:{})});
    sourceActions.set(sourceId,action);
  }
  check(!field||identity,'/actions','缺现场身份映射');
  check(!materialInputs||materialChecks.length>0&&materialChecks.length===Object.keys(materialInputs).length,
    '/actions','缺现场材料核对映射');
  check(inventory.length===Number(Boolean(itemUse))&&pickups.length===Number(Boolean(itemUse?.pickup))&&
    [...Object.keys(handlers),...fieldClaims,...Object.keys(mapping.fixedActions??{})].every(id=>sourceActions.has(id)),
    '/actions','缺原物品、办理人或现场陈述映射');
  let comparisonChain;
  check(Boolean(obligation)===Boolean(mapping.obligation)&&Boolean(omitted)===Boolean(partial),'/actions','缺契约关系或局部边界映射');
  if(materialWitness) {
    const missing=new Set(witnessOmissions.map(item=>item.resultFact));
    check(witnessOmissions.length===Object.keys(mapping.omissions).length&&missing.size===witnessOmissions.length&&
      [...sourceActions.values()].every(action=>!missing.has(action.grant)),'/actions','待决事实须只由已省略的原动作产生');
    check(offers.every(offer=>offer.requires.some(fact=>missing.has(fact))),
      '/fieldNegotiation/agreements','局部必须保留至少一项待决的本人同意条件');
  } else if(passage) check(materialChecks.some(rule=>rule.resultFact===passage.compared&&rule.at===passage.at),
    '/actions','通行须回指相同现场的本人核对');
  else if(carriedReturn) check(materialChecks.some(rule=>rule.resultFact===carriedReturn.compared&&rule.at===carriedReturn.at),
    '/actions','随身放行须回指相同现场的本人核对');
  else if(followup) {
    const {comparison,action,offer}=followup;
    const [checked,spoken,agreed]=[comparison,action,offer].map(id=>sourceActions.get(id));
    const pointer=id=>'/actions/'+source.actions.findIndex(action=>action.id===id);
    const singleGrant=grant=>source.actions.filter(action=>action.grant===grant).length===1;
    check(materialChecks.length===1&&checked?.grant===materialChecks[0].resultFact&&singleGrant(checked.grant)&&
      spoken?.grant&&singleGrant(spoken.grant)&&facts.get(spoken.grant).kind==='fact'&&facts.get(spoken.grant).source===subject&&
      topics.some(topic=>topic.id===spoken.grant&&topic.kind==='ask'&&topic.requiresOpened&&topic.at===id(returnRule.position))&&
      spoken.requires?.length===1&&spoken.requires[0]===checked.grant&&offers[0]?.id===offer&&
      agreed?.requires?.length===1&&agreed.requires[0]===spoken.grant,
    '/fieldNegotiation/agreements','同意须沿唯一的现场核对与当面说明取得');
    comparisonChain={comparison:pointer(comparison)+'/grant',statement:pointer(action),
      statementRequires:pointer(action)+'/requires/0',agreementRequires:pointer(offer)+'/requires/0'};
  } else if(materialInputs&&!obligation) check(offers.every(offer=>offer.requires.some(id=>materialChecks.some(rule=>rule.resultFact===id))),
    '/fieldNegotiation/agreements','同意须引用本人的现场核对结论');
  check(Boolean(undertaking)===Boolean(mapping.undertaking)&&Boolean(relief?.postAt)===Boolean(mapping.relief)&&
    Boolean(transfer)===Boolean(mapping.transfer)&&Boolean(passage)===Boolean(mapping.passage)&&
    Boolean(carriedReturn)===Boolean(mapping.carriedReturn)&&bestOffer&&
    offers.length===(combination?Object.keys(mapping.agreementTiers).length:1),
  '/fieldNegotiation','现场处置与映射不符');
  if(combination) check(facts.size===Object.keys(producedFacts).length,'/evidence','每项证据须有唯一实际生产动作');
  const proofCount=field?identityRule.sources.length:2;
  check(proofCount>0&&identityRule.proof.length===proofCount&&identityRule.sources.length===proofCount&&
    new Set(identityRule.proof.map(fact=>facts.get(fact)?.source)).size===proofCount&&
    identityRule.proof.every(fact=>facts.get(fact)?.kind==='fact'&&identityRule.sources.includes(facts.get(fact).source)),
  '/identityRule','身份材料缺独立来源绑定');

  const layouts={}, projections={}, actorLayouts=new Map();
  const provenance=new Map();
  if(undertaking) provenance.set(undertaking.signer,facts.get(undertaking.receiptFact).source);
  if(relief) {
    provenance.set(relief.dispatcher,facts.get(relief.dispatchFact).source);
    provenance.set(relief.postTarget,facts.get(relief.onPostFact).source);
  }
  const entities=source.nodes.flatMap(({id:at})=>source.hotspots[at].flatMap((p,index)=>{
    if(!p.actions.some(actionId=>sourceActions.has(actionId))) return [];
    const {id:ref,label,portraitKind,dialogue,confirmedLabel,u,v,kind}=p;
    const local=targetId(ref);
    layouts[id(ref)]='/hotspots/'+at+'/'+index;
    if(field) {
      projections[id(at)+':'+local]=ref;
      if(field.aliases?.[ref]) {
        check(actorOrigins.get(field.aliases[ref])===at,'/hotspots/'+at+'/'+index,'别名须来自实际人物原场');
        actorLayouts.set(local,[{at:id(at),label,u,v}]);
        return [];
      }
    }
    return [{id:local,at:id(actorOrigins.get(ref)??at),label,u,v,kind:dialogue&&!field?.groups?.[ref]?'person':'object',visualKind:kind,
      ...(portraitKind?{portraitKind}:{}),...(confirmedLabel?{confirmedLabel}:{}),
      ...(questions.has(ref)?{testimony:questions.get(ref)}:{}),...(observations.has(ref)?{records:observations.get(ref)}:{}),
      ...(checks.has(ref)?{checks:checks.get(ref)}:{}),
      ...(readings.has(local)?{reading:readings.get(local)}:{}),
      ...(ref===subject?{summoned:true}:{}),
      ...(provenance.has(id(ref))?{evidenceSource:provenance.get(id(ref))}:{})}];
  }));
  entities.push(...attendance.values());
  const anchors=Object.entries(field?.groups??{}).map(([ref,people])=>{
    const anchor=entities.find(row=>row.id===id(ref));
    check(anchor?.kind==='object'&&people.every(actor=>actorOrigins.has(actor)&&id(actorOrigins.get(actor))===anchor.at),
      '/hotspots/'+ref,'合用热点的人物原场不符');
    for(const actor of people) if(!entities.some(row=>row.id===id(actor))) {
      const speaker=investigation.investigationSpeakers[actor];
      check(speaker?.label,'/actors/'+actor,'无独立热点的人物缺原称谓');
      entities.push({id:id(actor),at:anchor.at,label:speaker.label,u:anchor.u,v:anchor.v,kind:'person'});
    }
    return {id:anchor.id,actors:people.map(id)};
  });
  const links=source.edges.map(({id:ref,from,to,cost,label},index)=>{
    const points=source.hotspots[from].filter(point=>point.actions.includes(ref));
    check(points.length===1,'/edges/'+index,'缺唯一移动热点');
    const [point]=points;
    const runtimeId='move:'+id(ref);
    mappedEdges[runtimeId]={id:ref,path:'/edges/'+index,hotspot:'/hotspots/'+from+'/'+source.hotspots[from].indexOf(point)};
    if(field) {
      layouts[id(point.id)]=mappedEdges[runtimeId].hotspot;
      projections[id(from)+':'+id(point.id)]=point.id;
    }
    choices[runtimeId]={label};
    const customLabel=point.label!==source.nodes.find(node=>node.id===to)?.label;
    check(combination||point.id!==ref||!customLabel,
      mappedEdges[runtimeId].hotspot,'移动热点须有唯一标识或沿用目的地称谓');
    return {id:id(ref),from:id(from),to:id(to),cost,u:point.u,v:point.v,
      ...(point.id===ref&&!customLabel?{}:{hotspot:{id:id(point.id),label:point.label}})};
  });
  const speakers=Object.fromEntries(Object.entries(investigation.investigationSpeakers).map(([ref,speaker])=>
    [id(ref),{...speaker,...(speaker.anchorId?{anchorId:targetId(speaker.anchorId)}:{})}]));
  // These fixed inputs already use valid evidence IDs, including inside board links.
  check(source.evidence.every(fact=>id(fact.id)===fact.id),'/evidence','证据标识须与案卷引用一致');
  const packId=source.id+(combination?'-candidate-combination':partial?'-obligation-partial':materialWitness?'-material-check-witness':'-comparison');
  const weight=source.scoringPolicy.pointsPerUnit;
  const fieldwork=field?{topics,...(pickups.length?{pickups}:{}),...(!obligation||actors.length||relocations.length?{
    actors:actors.map(actor=>({id:id(actor.id),layouts:actorLayouts.get(id(actor.id))??[],
      ...(actor.visibleIf?{visibleWith:actor.visibleIf.map(id)}:{})})),routes:[],anchors,relocations,
  }:{})}:null;
  const pack={
    id:packId,configId:packId,version:packId+'-1',profile:source.profile,title:source.title,regionId:source.regionId,
    ...(typeof source.publicTitle==='string'&&source.publicTitle.trim()?{publicTitle:source.publicTitle}:{}),
    start:id(source.start),settlement:id(source.settlement),timeLimit:source.timeLimit,
    nodes:source.nodes.map(node=>({...node,id:id(node.id)})),
    evaluation:{ordinary:source.scoringPolicy.base.other,optimal:source.scoringPolicy.base.optimal,
      parTime:source.parTime,timeWeight:weight,best:{basis:'voluntary',offer:bestOffer,timeWeight:weight}},
    world:{entities,links,inventory,...(undertaking?{undertaking}:{}),...(relief?{relief}:{}),
      ...(transfer?{transfer}:{}),refusals,negotiation:{offers,...(identity?{identity}:{}),...(materialInputs?{materialChecks}:{})},
      ...(fieldwork?{fieldwork}:{}),...(obligation?{obligations:[obligation]}:{}),
      ...(passage?{localPassage:passage}:{}),
      ...(carriedReturn?{carriedReturn}:{}),
      identitySources:identityRule.sources.length,identityProof:identityRule.proof.map(id),
      facts:source.evidence.map(fact=>({...fact,...(identityRule.proof.includes(fact.id)?{identifies:id(subject)}:{})})),
      returnSites:[{at:id(returnRule.position),policy:'voluntary'}]},
    story:{intro:source.intro,choices,nodes:scenes,speakers,receipts,endings,
      investigation:Object.fromEntries(investigationKeys.map(key=>[key,investigation[key]]))},
  };
  try { catalogSession(pack); } catch(error) { throw new Error(`${row}/world：${error.message}`,{cause:error}); }
  const localOnly=partial||materialWitness||combination;
  const sourceMap={kind:partial?'partial-obligation-witness':mapping.scope??'isolated-comparison',row,cells:mapping.cells,
    source:{file:candidate.file,sha256:candidate.sha256,version:source.version,id:source.id,configId:source.configId},
    target:localOnly&&!combination?{caseId:packId}:{caseId:packId,selector:'case='+packId},
    actions:mappedActions,edges:mappedEdges,layouts,
    locations:Object.fromEntries(source.nodes.map((node,index)=>[id(node.id),'/nodes/'+index])),
    identity:'/identityRule',speakers:'/investigation/investigationSpeakers',
    investigation:Object.fromEntries(investigationKeys.map(key=>[key,'/investigation/'+key])),
    agreements:combination?Object.fromEntries(Object.keys(mapping.agreementTiers).map(id=>[id,'/fieldNegotiation/agreements/'+id])):
      {[offers[0].id]:'/fieldNegotiation/agreements/'+candidate.agreements[0]},
    ...(combination?{sourceDifference:ledgerRow.sourceDifference,producedFacts,
      tiers:Object.fromEntries(Object.keys(mapping.agreementTiers).map(id=>[id,'/fieldNegotiation/agreements/'+id+'/tier']))}:{}),
    ...(comparisonChain?{comparisonChain}:{}),
    ...(field?{projections,actors:Object.fromEntries(actors.map(({id},i)=>[id,'/actors/'+i])),
      evidence:Object.fromEntries(source.evidence.map(({id},i)=>[id,'/evidence/'+i]))}:{}),
    ...(materialInputs||obligation||mapping.sourceAudit?{
      cards:Object.fromEntries(Object.keys(investigation.investigationCards).map(id=>[id,'/investigation/investigationCards/'+id])),
      relations:Object.fromEntries(investigation.investigationLinks.map(({id},i)=>[id,'/investigation/investigationLinks/'+i])),
    }:{}),
    ...(omitted?{omitted:[omitted]}:{}),
    ...(materialWitness?{sourcePresent:true,compiledScope:mapping.scope,omitted:witnessOmissions}:{}),
    ...(mapping.draftDifferences?{draftDifferences:mapping.draftDifferences}:{}),
    ...(mapping.sourceReference?{sourceReference:mapping.sourceReference}:{}),
  };
  return {pack,sourceMap,registration:localOnly?null:{id:packId,label:pack.publicTitle??pack.title,localPreview:true}};
}

export async function writeCandidateComparisons(root,out,mappings,{ledgerSha256}={}) {
  const outline=await readFile(new URL('../../docs/节点大纲.md',import.meta.url));
  if(sha256(outline)!=='fa10308fb074c27c0a7c84513ab0bdf367568821dfe79c66ac8392753bfa44e8') {
    throw new Error('原表摘要不符：docs/节点大纲.md');
  }
  const ledger=await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url));
  if(ledgerSha256&&sha256(ledger)!==ledgerSha256) throw new Error('台账摘要不符：docs/story-migration/ledger.json');
  const {rows}=JSON.parse(ledger);
  const comparisons=[];
  for(const [row,mapping] of Object.entries(mappings)) {
    const ledgerRow=rows[row];
    comparisons.push(compileCandidateComparison(await readFile(join(root,ledgerRow.candidate.file)),row,ledgerRow,mapping));
  }
  return emitCandidateComparisons(out,comparisons);
}

export async function emitCandidateComparisons(out,comparisons) {
  const manifest=[], registration=[], outputs={};
  for(const {pack,sourceMap,registration:entry} of comparisons) {
    const path='cases/'+pack.id+'.json';
    const packSha256=digest(pack);
    manifest.push({contract:'system-exploration',caseId:pack.id,configId:pack.configId,packVersion:pack.version,
      packSha256,readerVersion:'1',bundleSha256:digest({packSha256,sourceMap}),path});
    outputs[path]=pack;
    outputs['source-maps/'+pack.id+'.json']=sourceMap;
    if(entry) registration.push(entry);
  }
  await mkdir(out);
  for(const sub of ['cases','source-maps']) await mkdir(join(out,sub));
  for(const [path,data] of Object.entries({...outputs,'manifest.json':manifest,'comparison-entry.json':registration})) {
    await writeFile(join(out,path),json(data),{flag:'wx'});
  }
  const kind=comparisons.length===1&&comparisons[0].sourceMap.kind==='candidate-combination'?
    'candidate-combination':'isolated-comparison';
  process.stdout.write(json({kind,manifestSha256:digest(manifest),manifest}));
}

export function runCandidateComparison(url,mappings,options) {
  if(!process.argv[1]||pathToFileURL(resolve(process.argv[1])).href!==url) return;
  const [, , root,out]=process.argv;
  if(!root||!out) {
    process.stderr.write(`Usage: ${basename(fileURLToPath(url))} CANDIDATE_DATA NEW_OUTPUT_DIR\n`);
    process.exitCode=1;
    return;
  }
  writeCandidateComparisons(root,out,mappings,options).catch(error=>{
    process.stderr.write(error.message+'\n');
    process.exitCode=1;
  });
}
