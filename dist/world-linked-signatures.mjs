import {sameJSON} from './v03-engine.mjs';

// One prior acknowledgement followed by an independent, sealed allocation.
// The same ledger reading must support both signatures, even across visits.
export function createLinkedSignatures(world,{assert,only,key,subject,facts,origins,entities,offers,binding,present,
  at,records,independent}) {
  const {undertaking:rule,identityProof,negotiation,fieldwork,refusals}=world;
  const prior=rule.priorSignature;
  const fields=['sourceAction','signer','at','requires','evidenceSource','receiptFact','cost'];
  // The fixed loader has already verified the original bytes and binding.
  assert(only(rule,[...fields,'id','subjectOfTransfer','priorSignature','readings'])&&only(prior,fields)&&
    key(rule.id)&&key(rule.subjectOfTransfer)&&Array.isArray(rule.readings)&&rule.readings.length===2);
  const [list,ledger]=rule.readings;
  const issued=[...fieldwork.topics.flatMap(t=>t.records),prior.receiptFact,rule.receiptFact,...refusals.map(r=>r.claim)];
  assert(!world.inventory.length&&fieldwork.pickups===undefined&&!fieldwork.routes?.length&&
    only(negotiation,['identity','offers'])&&sameJSON(negotiation.identity,{at,visibleWith:[]})&&
    records(issued)&&issued.length===facts.size&&independent(issued)===issued.length&&
    world.entities.every(e=>!e.reading&&(!e.evidenceSource||[prior.signer,rule.signer].includes(e.id)))&&
    fieldwork.topics.every(t=>only(t,['id','at','target','kind','records','requires'])&&
      !t.requires.length&&t.records.length===1&&
      (t.kind==='read'?entities.get(t.target).kind==='object'&&facts.get(t.records[0]).kind==='fact':
        entities.get(t.target).kind==='person'&&facts.get(t.records[0]).kind==='claim'))&&
    identityProof.every(id=>fieldwork.topics.some(t=>t.records.includes(id)))&&
    refusals.every(r=>r.target===subject&&r.at===at&&r.afterIdentity&&!r.requiresOpened&&!r.excludes.length&&
      r.requires.every(id=>fieldwork.topics.some(t=>t.kind==='read'&&t.records.includes(id)))));

  for(const step of [prior,rule]) {
    const signer=entities.get(step.signer), fact=facts.get(step.receiptFact);
    assert(key(step.sourceAction)&&step.signer!==subject&&signer?.kind==='person'&&signer.at===step.at&&
      step.cost===1&&key(step.evidenceSource)&&fact?.kind==='fact'&&!fact.identifies&&!fact.derivedFrom&&
      fact.source===step.evidenceSource&&signer.evidenceSource===fact.source&&
      [...entities.values()].filter(e=>e.evidenceSource===fact.source).length===1);
  }
  const originActions=new Set();
  for(const record of rule.readings) {
    const origin=origins?.get(record?.actionId), fact=facts.get(record?.fact);
    assert(only(record,['fact','actionId','sourceAction','target','at','source'])&&key(record.sourceAction)&&
      fact?.kind==='fact'&&!fact.identifies&&!fact.derivedFrom&&fact.source===record.source&&
      origin?.kind==='read'&&origin.target===record.target&&origin.at===record.at&&
      sameJSON(origin.facts,[record.fact])&&!origin.requires.length);
    originActions.add(record.actionId);
  }
  const [offer]=offers.values();
  assert(prior.signer!==rule.signer&&prior.at!==rule.at&&list.target!==ledger.target&&
    new Set([prior,rule,list,ledger].map(r=>r.sourceAction)).size===4&&
    new Set([list.source,ledger.source,prior.evidenceSource,rule.evidenceSource]).size===4&&
    sameJSON(prior.requires,[ledger.fact])&&sameJSON(rule.requires,[list.fact,ledger.fact,prior.receiptFact])&&
    offers.size===1&&only(offer,['id','requires','undertaking','visibleWith','excludes'])&&
    sameJSON(offer.visibleWith,[])&&sameJSON(offer.excludes,[])&&offer.undertaking===rule.id&&
    sameJSON(offer.requires,[...rule.requires,rule.receiptFact]));

  function reading(s,record,before) {
    const revision=1+s.history.findIndex(({id,args,event})=>id===record.actionId&&args.targetId===record.target&&
      event.type==='researched'&&event.at===record.at&&event.target===record.target&&
      event.variant===origins.get(id).variant&&sameJSON(event.facts,[record.fact]));
    return revision&&revision<before&&s.evidence.includes(record.fact)?{...record,revision}:null;
  }
  function receiptFor(s,step,revision) {
    const allocation=reading(s,ledger,revision);
    if(!allocation) return null;
    const receipt={undertakingId:rule.id,packSha256:binding.packSha256,bundleSha256:binding.bundleSha256,
      sourceAction:step.sourceAction,
      signerId:step.signer,at:step.at,source:step.evidenceSource,receiptFact:step.receiptFact,revision};
    if(step===prior) return {...receipt,prerequisites:[allocation]};
    const shortage=reading(s,list,revision), first=current(s,prior);
    if(!shortage||!first||first.revision>=revision) return null;
    return {...receipt,priorSignatureRevision:first.revision,prerequisites:[shortage,allocation],
      acceptance:{subjectOfTransfer:rule.subjectOfTransfer,received:true,allocationLocked:true,sealed:true}};
  }
  function current(s,step=rule) {
    const receipt=step===prior?s.priorSignatureReceipt:s.undertakingReceipt;
    if(!receipt||!s.evidence.includes(step.receiptFact)) return null;
    const entry=s.history[receipt.revision-1], event=entry?.event;
    return entry?.id==='sign:'+step.signer&&entry.args.targetId===step.signer&&entry.args.undertakingId===rule.id&&
      event.type==='signed'&&event.undertaking===rule.id&&event.target===step.signer&&event.at===step.at&&
      sameJSON(event.facts,[step.receiptFact])&&sameJSON(event.signature,receipt)&&
      sameJSON(receipt,receiptFor(s,step,receipt.revision))?receipt:null;
  }
  function candidates(s,target,add) {
    const step=target===prior.signer?prior:rule;
    if(target!==step.signer||s.position!==step.at||!present(s,target)) return;
    add('sign',target,{cost:step.cost,completed:!!(step===prior?s.priorSignatureReceipt:s.undertakingReceipt),
      blocked:receiptFor(s,step,s.revision+1)?null:'尚缺办理签收所需的材料。'});
  }
  function apply(s,next,event,learn) {
    const step=event.target===prior.signer?prior:rule;
    const receipt=receiptFor(s,step,next.revision);
    assert(receipt&&s.position===step.at&&present(s,step.signer));
    if(step===prior) next.priorSignatureReceipt=receipt;
    else next.undertakingReceipt=receipt;
    event.type='signed';
    event.undertaking=rule.id;
    event.at=step.at;
    event.signature=receipt;
    return learn([step.receiptFact]);
  }
  function consent(s,receipt,event) {
    const final=current(s);
    const link={priorSignatureRevision:final.priorSignatureRevision,undertakingRevision:final.revision};
    Object.assign(receipt,link);
    Object.assign(event,link);
  }
  function authorized(s,receipt,event) {
    const final=current(s);
    return !!final&&final.revision<receipt.revision&&[receipt,event].every(r=>
      r?.priorSignatureRevision===final.priorSignatureRevision&&r.undertakingRevision===final.revision);
  }
  return {originActions,current:s=>current(s),candidates,apply,consent,authorized,
    initial:()=>({undertakingReceipt:null,priorSignatureReceipt:null}),
    view:s=>({undertakingReceipt:structuredClone(s.undertakingReceipt),
      priorSignatureReceipt:structuredClone(s.priorSignatureReceipt)})};
}
