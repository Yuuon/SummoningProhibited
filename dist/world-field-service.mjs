// These older worlds issue evidence at fixed entities. The card's source is
// a provenance key, distinct from the hotspot that issued it.
export function createFieldService(world,{assert,only,key,positive,records,facts,entities,subject,at,present}) {
  const {transfer:t,relief:r,negotiation,refusals=[],identityProof}=world;
  const list=ids=>records(ids)&&new Set(ids).size===ids.length;
  const fact=id=>facts.get(id)?.kind==='fact';
  const output=id=>fact(id)&&!facts.get(id).identifies;
  const direct=new Set();
  const checks=[];
  const steps=r?[
    {verb:'dispatch',type:'relief-dispatched',target:r.dispatcher,at:r.dispatchAt,
      requires:r.dispatchRequires,fact:r.dispatchFact,cost:r.dispatchCost},
    {verb:'takeover',type:'relief-on-post',target:r.postTarget,at:r.postAt,
      requires:r.takeoverRequires,fact:r.onPostFact,cost:r.takeoverCost},
  ]:[];
  for(const e of entities.values()) {
    assert(e.evidenceSource===undefined||steps.some(step=>step.target===e.id));
    const ids=e.kind==='person'?e.testimony:e.records;
    assert((e.kind==='person'?e.records:e.testimony)===undefined);
    if(ids!==undefined) {
      assert(list(ids)&&ids.length===1&&e.id!==subject&&e.id!==t?.handler&&!e.evidenceSource&&
        !direct.has(ids[0])&&(e.kind==='person'||fact(ids[0])));
      direct.add(ids[0]);
    }
    if(e.checks!==undefined) {
      assert(t&&e.kind==='object'&&!ids&&Array.isArray(e.checks)&&e.checks.length===1);
      checks.push(...e.checks);
    }
  }
  for(const pair of checks) assert(only(pair,['material','result','showMissing'])&&
    direct.has(pair.material)&&fact(pair.material)&&output(pair.result)&&
    (pair.showMissing===undefined||typeof pair.showMissing==='boolean'));
  const available=new Set([...direct,...checks.map(c=>c.result)]);
  const inputs=ids=>list(ids)&&ids.every(id=>available.has(id)&&fact(id));
  const result=t?t.receipt:r.onPostFact;
  const produced=[...direct,...checks.map(c=>c.result),...refusals.map(f=>f.claim),
    ...(t?[result]:steps.map(s=>s.fact))];
  assert(world.fieldwork===undefined&&!world.inventory.length&&only(negotiation,['offers'])&&
    list(produced)&&produced.length===facts.size&&new Set(world.facts.map(f=>f.source)).size===facts.size&&
    list(identityProof)&&identityProof.length===world.identitySources&&identityProof.every(id=>direct.has(id))&&
    refusals.every(f=>f.afterIdentity===true&&f.target===subject&&inputs(f.requires))&&
    negotiation.offers.length===1);
  const [offer]=negotiation.offers;
  assert(only(offer,['id','requires','visibleWith',t?'transfer':'relief'])&&
    (t?offer.transfer===t.id:offer.relief===r.unit)&&list(offer.requires)&&offer.requires.includes(result)&&
    offer.requires.every(id=>id===result||available.has(id)));
  const personAt=(id,site)=>entities.get(id)?.kind==='person'&&entities.get(id).at===site;
  if(t) {
    const {allocation:a}=t;
    // An external allocation has neither an investigator balance nor a quote.
    assert(only(t,['id','source','handler','recipient','target','present','at','requires','receipt','cost','allocation','immediate'])&&
      key(t.id)&&key(t.source)&&!entities.has(t.source)&&t.target===t.handler&&t.handler!==subject&&
      t.recipient===subject&&t.at===at&&Array.isArray(t.present)&&new Set(t.present).size===t.present.length&&
      t.present.includes(t.handler)&&t.present.includes(subject)&&t.present.every(id=>personAt(id,at))&&
      positive(t.cost)&&t.immediate===false&&inputs(t.requires)&&output(result)&&
      only(a,['warrant','assets'])&&t.requires.includes(a.warrant)&&world.entities.some(e=>e.records?.includes(a.warrant))&&
      Array.isArray(a.assets)&&a.assets.length&&a.assets.every(key)&&new Set(a.assets).size===a.assets.length);
  } else {
    assert(only(r,['unit','dispatchAt','dispatcher','dispatchRequires','dispatchFact','dispatchCost',
      'postAt','postTarget','takeoverRequires','onPostFact','takeoverCost'])&&key(r.unit)&&
      r.postAt===at&&r.dispatchAt!==r.postAt&&inputs(r.dispatchRequires)&&list(r.takeoverRequires)&&
      r.takeoverRequires.includes(r.dispatchFact)&&inputs(r.takeoverRequires.filter(id=>id!==r.dispatchFact))&&
      steps.every(s=>positive(s.cost)&&personAt(s.target,s.at)&&s.target!==subject&&output(s.fact)&&
        entities.get(s.target).evidenceSource===facts.get(s.fact).source));
  }

  const initial=()=>t?{transaction:null,currentQuote:null}:{reliefRecords:{dispatch:null,takeover:null}};
  const has=(s,ids)=>ids.every(id=>s.evidence.includes(id));
  function candidates(s,target,add) {
    if(t&&target===t.target&&s.position===t.at&&!s.transaction&&t.present.every(id=>present(s,id)))
      add('transfer',target,{cost:t.cost,parameters:{transferId:t.id,recipientId:t.recipient},
        blocked:has(s,t.requires)?null:'尚缺现场交割所需的材料或原物。'});
    for(const step of steps) if(target===step.target&&s.position===step.at)
      add(step.verb,target,{cost:step.cost,parameters:{unit:r.unit},completed:!!s.reliefRecords[step.verb],
        blocked:has(s,step.requires)&&(step.verb==='dispatch'||s.reliefRecords.dispatch)?null:'尚缺本次调派或现场核验的依据。'});
  }
  function apply(s,next,event,learn) {
    const revision=next.revision;
    if(t) {
      Object.assign(event,{type:'transferred',at,offer:t.id,trade:t.id});
      next.transaction={id:t.id,source:t.source,handler:t.handler,recipient:t.recipient,at,revision,offer:t.id,
        payment:{kind:'allocation',warrant:t.allocation.warrant,assets:[...t.allocation.assets]}};
      return learn([t.receipt]);
    }
    const step=steps.find(row=>row.target===event.target);
    Object.assign(event,{type:step.type,unit:r.unit,at:step.at});
    const record={unit:r.unit,at:step.at,targetId:step.target,source:facts.get(step.fact).source,revision,
      ...(step.verb==='takeover'?{dispatchRevision:s.reliefRecords.dispatch.revision}:{})};
    next.reliefRecords={...s.reliefRecords,[step.verb]:record};
    return learn([step.fact]);
  }
  // Replay rebuilds the entire record (including payment, sources and args)
  // before this gate, so only events in this case can authorize an offer.
  function current(s) {
    if(!s.evidence.includes(result)) return null;
    if(t) return s.transaction;
    const {dispatch,takeover}=s.reliefRecords;
    return dispatch&&takeover?.dispatchRevision===dispatch.revision&&dispatch.revision<takeover.revision?takeover:null;
  }
  function consent(s,receipt) {
    if(t) receipt.transferRevision=s.transaction.revision;
  }
  function authorized(s,receipt) {
    const proof=current(s);
    return proof&&proof.revision<receipt.revision&&(!t||receipt.transferRevision===proof.revision);
  }
  const view=s=>t?{transaction:structuredClone(s.transaction),currentQuote:null}:{reliefRecords:structuredClone(s.reliefRecords)};
  return {initial,candidates,apply,current,consent,authorized,view};
}
