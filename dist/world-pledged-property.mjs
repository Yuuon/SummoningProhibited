import {sameJSON} from './v03-engine.mjs';
import {createMaterialTrace} from './world-witnessed-check.mjs';

// A single pledged object is local to this binding. Redemption doesn't specify
// a custodian. Only restoration makes the subject the recorded holder.
export function createPledgedProperty(world,context) {
  const {carriedReturn:rule,undertaking:sign}=world;
  const {assert,only,key,entities,facts,subject,at,pack,binding,refusals,present}=context;
  const {story}=pack;
  const direct=world.fieldwork.topics.flatMap(t=>t.records);
  const {completion}=rule;
  assert(only(rule,['mode','relation','origin','redemption','restoration','refusal','completion'])&&
    rule.mode==='pledged'&&key(rule.relation)&&binding?.contract==='system-exploration'&&
    binding.readerVersion==='unified-37'&&
    binding.caseId===pack.id&&binding.configId===pack.configId&&binding.packVersion===pack.version&&
    [binding.packSha256,binding.bundleSha256].every(hash=>/^[0-9a-f]{64}$/.test(hash)));
  assert(only(world,['entities','links','inventory','facts','negotiation','identitySources','identityProof',
    'fieldwork','undertaking','refusals','carriedReturn','returnSites'])&&!world.inventory.length&&
    only(world.negotiation,['identity','offers'])&&
    only(world.fieldwork,['topics','routes','anchors','actors','relocations'])&&
    ['routes','anchors','actors','relocations'].every(name=>!world.fieldwork[name]?.length));
  const {origin,redemption,restoration,refusal}=rule;
  const denied=refusals.get(refusal);
  assert(only(completion,['offer','departure'])&&key(completion.offer)&&key(completion.departure)&&
    completion.offer!==completion.departure&&sameJSON(world.returnSites,[{at,policy:'voluntary'}])&&
    sameJSON(world.negotiation.offers,[{id:completion.offer,undertaking:rule.relation,
      requires:[restoration.fact,sign.receiptFact],visibleWith:[],excludes:[refusal]}])&&
    story.endings?.length===1&&story.receipts?.[completion.offer]);
  assert(only(sign,['id','signer','actionTarget','sourceAction','at','promise','requires','excludes','receiptFact','cost'])&&
    sign.id===rule.relation&&sign.at===at&&sign.signer!==subject&&sign.cost===1&&sign.promise?.target===sign.signer&&
    sign.promise.at===at&&sameJSON(sign.requires,[sign.promise.fact])&&sameJSON(sign.excludes,[refusal])&&
    entities.get(sign.signer)?.kind==='person'&&entities.get(sign.actionTarget)?.kind==='object'&&
    story.speakers[sign.signer]?.anchorId===sign.signer&&story.speakers[sign.signer].role==='field'&&
    refusals.size===1&&denied?.claim===refusal&&denied.target===subject&&denied.at===at&&
    denied.afterIdentity&&denied.requiresOpened&&!denied.requires.length&&
    sameJSON(denied.excludes,[restoration.fact,sign.receiptFact,refusal]));
  const {promise,signer,actionTarget}=sign;
  const signature={sourceAction:sign.sourceAction,at,target:actionTarget,fact:sign.receiptFact};
  const steps=[origin,promise,signature,redemption,restoration];
  for(const step of steps) {
    const fact=facts.get(step.fact), entity=entities.get(step.target);
    assert(only(step,['sourceAction','at','target','fact'])&&key(step.sourceAction)&&
      entity?.at===step.at&&fact?.kind==='fact'&&fact.source===step.target&&!fact.identifies&&!fact.derivedFrom);
  }
  assert(['sourceAction','fact'].every(k=>new Set(steps.map(s=>s[k])).size===steps.length)&&
    origin.at!==at&&entities.get(origin.target).kind==='object'&&redemption.at===origin.at&&
    redemption.target===origin.target&&restoration.target===subject&&restoration.at===at&&
    [origin,promise].every(r=>direct.filter(id=>id===r.fact).length===1)&&
    world.identityProof.length===2&&world.identityProof.some(id=>facts.get(id)?.source===signer));
  const stallId='read:'+origin.target+':'+origin.fact, promiseId='ask:'+signer+':'+promise.fact;
  const input={actionId:stallId,source:origin.target,at:origin.at,fact:origin.fact};
  const trace=createMaterialTrace({materials:[origin.fact]},{inputs:[input]},context,{direct:true});
  for(const [step,kind] of [[origin,'read'],[promise,'ask']]) {
    assert(world.fieldwork.topics.some(topic=>sameJSON(topic,{id:step.fact,kind,target:step.target,at:step.at,
      records:[step.fact],requires:[],hideWith:[refusal]})));
  }

  const {packSha256,bundleSha256}=binding;
  const instanceId=[packSha256,rule.relation,redemption.sourceAction].join(':');
  const initial=()=>({undertakingReceipt:null,objectHolders:{},carriedReturnState:{instanceId,phase:'pledged',redemption:null,restoration:null}});
  const stallRevision=s=>trace.reading(s,input)?.revision;
  function promiseRevision(s) {
    return s.evidence.includes(promise.fact)&&1+s.history.findIndex(({id,args,event})=>
      id===promiseId&&args.targetId===signer&&event.type==='researched'&&event.target===signer&&event.at===at&&
      event.variant===promise.fact&&sameJSON(event.facts,[promise.fact]));
  }
  function receipt(s,step,revision) {
    const base={sourceAction:step.sourceAction,target:step.target,at:step.at,revision,packSha256,bundleSha256};
    if(step===signature) {
      const ref=promiseRevision(s);
      return ref&&ref<revision?{...base,undertakingId:sign.id,signerId:signer,promiseRevision:ref}:null;
    }
    if(step===redemption) {
      const ref=stallRevision(s);
      return ref&&ref<revision?{...base,instanceId,originRevision:ref}:null;
    }
    const ref=s.carriedReturnState.redemption?.revision, opening=trace.opening(s,revision);
    return ref&&ref<revision&&opening?{...base,instanceId,holderId:subject,redemptionRevision:ref,...opening}:null;
  }
  function recorded(s,step,verb,type,saved) {
    const id=verb+':'+step.target, index=s.history.findIndex(h=>h.id===id);
    if(index<0) return saved===null&&!s.evidence.includes(step.fact);
    const {args,event}=s.history[index], expected=receipt(s,step,index+1);
    return expected&&sameJSON(saved,expected)&&sameJSON(event.receipt,expected)&&
      args.targetId===step.target&&event.type===type&&event.target===step.target&&event.at===step.at&&
      (step!==signature||event.undertaking===sign.id&&args.undertakingId===sign.id)&&
      s.evidence.includes(step.fact)&&sameJSON(event.facts,[step.fact]);
  }
  function valid(s) {
    const property=s.carriedReturnState;
    if(!property||property.instanceId!==instanceId||
      !only(property,['phase','instanceId','redemption','restoration','settlement'])) return false;
    const {redemption:redeemed,restoration:restored}=property;
    return property.phase===(restored?'restored':redeemed?'redeemed':'pledged')&&
      (restored?sameJSON(s.objectHolders,{[instanceId]:subject}):sameJSON(s.objectHolders,{}))&&
      recorded(s,redemption,'redeemPledge','pledge-redeemed',redeemed)&&
      recorded(s,restoration,'restoreProperty','property-restored',restored)&&
      recorded(s,signature,'sign','signed',s.undertakingReceipt);
  }
  function candidates(s,target,add) {
    if(s.evidence.includes(refusal)) return;
    if(target===actionTarget&&present(s,signer))
      add('sign',target,{cost:sign.cost,completed:!!s.undertakingReceipt,
        blocked:promiseRevision(s)&&valid(s)?null:'尚缺签署依据。'});
    if(target===origin.target)
      add('redeemPledge',target,{cost:1,completed:!!s.carriedReturnState?.redemption,
        blocked:stallRevision(s)&&valid(s)?null:'尚缺抵押依据。'});
    if(target===subject&&trace.opening(s,s.revision+1))
      add('restoreProperty',target,{cost:1,completed:!!s.carriedReturnState?.restoration,
        blocked:valid(s)&&s.carriedReturnState.phase==='redeemed'?null:'尚缺原物赎回记录。'});
  }
  function apply(s,next,event,learn,{verb}) {
    if(verb==='sign') {
      Object.assign(event,{type:'signed',undertaking:sign.id,at:s.position});
      next.undertakingReceipt=event.receipt=receipt(s,signature,next.revision);
      return learn([sign.receiptFact]);
    }
    const redeem=event.target===origin.target;
    const step=redeem?redemption:restoration;
    event.type=redeem?'pledge-redeemed':'property-restored';
    event.at=s.position;
    event.receipt=receipt(s,step,next.revision);
    next.carriedReturnState={...s.carriedReturnState,phase:redeem?'redeemed':'restored',
      [redeem?'redemption':'restoration']:event.receipt};
    if(!redeem) next.objectHolders={[instanceId]:subject};
    return learn([step.fact]);
  }
  // The two histories may interleave. Both must precede the one acceptance
  // command that settles the signed terms, with the original still held.
  function ready(s) {
    return s.history.length===s.revision&&s.position===at&&present(s,subject)&&!s.evidence.includes(refusal)&&
      !!s.undertakingReceipt&&s.carriedReturnState?.phase==='restored'&&valid(s)&&
      (!!s.consentReceipt===!!s.carriedReturnState.settlement);
  }
  function settlement(s,revision) {
    const {redemption,restoration}=s.carriedReturnState;
    const signed=s.undertakingReceipt;
    if(!restoration||revision<=Math.max(signed.revision,restoration.revision)) return null;
    return {relation:rule.relation,sourceAction:completion.offer,subject,at,instanceId,packSha256,bundleSha256,
      signerId:signer,promiseRevision:signed.promiseRevision,undertakingRevision:signed.revision,
      redemptionRevision:redemption.revision,restorationRevision:restoration.revision,revision};
  }
  const references=record=>({redemptionRevision:record.redemptionRevision,undertakingRevision:record.undertakingRevision,
    restorationRevision:record.restorationRevision,settlementRevision:record.revision});
  function consent(s,receipt,event,next) {
    const record=settlement(s,next.revision);
    next.carriedReturnState={...s.carriedReturnState,settlement:record};
    Object.assign(event,{at,settlement:record},references(record));
    Object.assign(receipt,references(record));
  }
  function authorized(s,consent,event) {
    if(!ready(s)||event?.at!==at||consent.offerId!==completion.offer||
      consent.revision!==s.revision||consent.elapsed!==s.elapsed) return false;
    const entry=s.history[consent.revision-1], record=settlement(s,consent.revision);
    return record&&entry?.id==='offer:'+subject+':'+completion.offer&&
      sameJSON(entry.args,{targetId:subject,offerId:completion.offer})&&
      sameJSON(record,s.carriedReturnState.settlement)&&sameJSON(record,event.settlement)&&
      Object.entries(references(record)).every(([key,value])=>consent[key]===value&&event[key]===value);
  }
  function depart(s,next,event) {
    const {revision}=s.consentReceipt;
    const departure={sourceAction:completion.departure,recipientId:subject,at,revision:next.revision,
      consentRevision:revision,settlementRevision:s.carriedReturnState.settlement.revision,
      carried:[{instanceId,holderId:subject,restorationRevision:s.carriedReturnState.restoration.revision}]};
    next.carriedReturnState={...s.carriedReturnState,phase:'departed',departure};
    event.departure=departure;
  }
  return {initial,candidates,apply,current:ready,consent,authorized,depart,
    outputs:[signature.fact,redemption.fact,restoration.fact],
    events:['pledge-redeemed','property-restored'],originActions:new Set([stallId,promiseId]),
    view:({undertakingReceipt,carriedReturnState})=>({
      undertakingReceipt:structuredClone(undertakingReceipt),carriedReturnState:structuredClone(carriedReturnState),
      ...(carriedReturnState.departure?{carriedDeparture:structuredClone(carriedReturnState.departure)}:{}),
    })};
}
