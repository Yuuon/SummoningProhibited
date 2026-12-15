import {sameJSON} from './v03-engine.mjs';

// Voluntary sites only. Each transition is evaluated on a replayed
// prefix, including the location, cost and enabled state of every acquisition.
export function createFieldProtocol(world,{assert,only,key,positive,records,facts,entities,subject,at,origins,
  checks,independent,present,openedBySubject,story,basisRevision},custody) {
  const {localPassage:passage,undertaking,negotiation,refusals=[],identityProof}=world;
  const rule=passage??undertaking;
  const personal=undertaking?.kind==='subject-agreement';
  const witness=!!undertaking&&!personal;
  const basis=witness&&negotiation.offers[0]?.basisAction;
  const cooperation=passage?.cooperation;
  const scene=passage?.completionTarget!==undefined;
  const finish=scene?passage.completionTarget:subject;
  const departure=passage?.departure;
  const result=passage?rule.resultFact:rule.receiptFact;
  const list=ids=>records(ids)&&new Set(ids).size===ids.length;
  const output=(id,source)=>facts.get(id)?.kind==='fact'&&facts.get(id).source===source&&!facts.get(id).identifies;
  const claims=refusals.map(r=>r.claim);
  const excludes=ids=>list(ids)&&ids.length===claims.length&&claims.every(id=>ids.includes(id));
  const available=(s,r)=>!r.excludes?.some(id=>s.evidence.includes(id));
  const opened=s=>s.position===at&&s.verified===subject&&present(s,subject)&&openedBySubject(s);

  // Legacy witness packs bind observations to entities and keep an independent
  // source key on each card. A statement may be required, but cannot identify.
  const observations=new Map();
  if(witness) {
    assert((basis||!origins.size)&&!world.inventory.length&&new Set(world.facts.map(f=>f.source)).size===facts.size);
    for(const e of entities.values()) {
      assert(e.reading===undefined&&(e.evidenceSource===undefined||e.id===rule.signer&&key(e.evidenceSource)));
      for(const [field,kind,verb] of [['records','object','observe'],['testimony','person','talk']]) {
        const ids=e[field];
        if(ids===undefined) continue;
        assert(e.kind===kind&&list(ids)&&ids.length===1&&e.id!==rule.signer&&e.id!==subject&&
          facts.get(ids[0]).kind===(verb==='observe'?'fact':'claim')&&!observations.has(ids[0]));
        observations.set(ids[0],verb+':'+e.id);
      }
    }
  }
  // The supported packs have exactly one issuing action per card. In
  // particular no ordinary read may issue a refusal, signature or clearance.
  const direct=[...observations.keys(),...Array.from(origins.values()).flatMap(o=>o.facts),
    ...world.entities.flatMap(e=>e.reading?.records??[])];
  const produced=[...direct,...(basis?[basis.fact]:[]),...claims,...checks.keys(),...(custody?.outputs??[]),result,
    ...(cooperation?[cooperation.resultFact]:[]),...(departure?[departure.resultFact]:[])];
  assert(key(rule.id)&&positive(rule.cost)&&entities.get(subject).at===at&&
    list(identityProof)&&identityProof.length===world.identitySources&&identityProof.every(id=>direct.includes(id))&&
    produced.length===facts.size&&list(produced)&&
    negotiation.opening===undefined&&negotiation.openingOnIdentity===undefined&&
    negotiation.offers.length===1);
  const [offer]=negotiation.offers;
  assert(offer.consent===undefined&&offer.requiredActions===undefined&&
    offer[passage?'passage':'undertaking']===rule.id&&list(offer.requires)&&offer.requires.includes(result)&&
    offer.requires.every(id=>id===result||id===basis?.fact||witness&&observations.has(id))&&
    (witness&&!basis?!offer.excludes?.length:excludes(offer.excludes)));
  for(const r of refusals) {
    assert(entities.get(r.target)?.kind==='person'&&typeof r.afterIdentity==='boolean');
    if(witness&&!basis) assert(!r.requiresOpened&&!r.excludes?.length&&(!r.afterIdentity||r.target===subject));
    else assert(r.target===subject&&r.at===at&&r.requiresOpened&&r.afterIdentity&&r.excludes?.includes(result)&&
      claims.every(id=>r.excludes.includes(id))&&facts.get(r.claim).source===subject);
  }
  if(!witness) assert(rule.at===at&&output(result,finish)&&excludes(rule.excludes)&&claims.length&&
    [...origins.values()].every(o=>o.kind==='read'?entities.get(o.target).kind==='object':
      o.target===subject&&o.requiresIdentity&&o.requiresOpened));

  // A declared action must actually have acquired the fact. Visibility, a
  // matching label, or a second action yielding an empty delta cannot count.
  const revision=(s,action,fact)=>1+s.history.findIndex(({id,event})=>id===action&&event.facts?.includes(fact));
  const compared=fact=>({fact,actionId:['compare',subject,fact].join(':')});
  let sources;
  if(passage) {
    const {blockers,party,fieldChecks}=rule;
    assert(only(rule,['id','at','party','blockers','compared','fieldChecks','excludes','resultFact','cost',
      ...(scene?['completionTarget','departure']:['cooperation'])])&&
      sameJSON(party,['investigator',subject])&&Array.isArray(blockers)&&blockers.length&&
      blockers.every(b=>only(b,['id','participant'])&&key(b.id)&&key(b.participant)&&!party.includes(b.participant))&&
      ['id','participant'].every(k=>new Set(blockers.map(b=>b[k])).size===blockers.length));
    if(fieldChecks!==undefined) {
      assert(rule.compared===undefined&&cooperation===undefined&&Array.isArray(fieldChecks)&&fieldChecks.length&&
        fieldChecks.every(c=>{
          const origin=origins.get(c?.actionId);
          return only(c,['actionId','at','target','fact'])&&origin?.kind==='read'&&origin.target===c.target&&
            origin.at===c.at&&origin.facts.includes(c.fact)&&output(c.fact,c.target);
        }));
      sources=fieldChecks;
    } else {
      assert(checks.has(rule.compared));
      sources=[compared(rule.compared)];
    }
    if(scene) {
      // Static sites only. The object issuing clearance cannot supply its own
      // prerequisites. The other record must come from the person in the party.
      const identity=negotiation.identity;
      assert(entities.get(finish)?.kind==='object'&&entities.get(finish).at===at&&
        identity?.at===at&&only(identity,['at','visibleWith'])&&!identity.visibleWith.length&&
        Array.isArray(offer.visibleWith)&&!offer.visibleWith.length&&negotiation.openingCost===undefined&&
        identityProof.length>=2&&!world.inventory.length&&world.fieldwork.pickups===undefined&&
        world.entities.every(e=>!e.reading&&(e.kind==='object'||e.id===subject))&&
        (fieldChecks===undefined?departure===undefined:only(departure,['resultFact','cost','excludes'])&&
          positive(departure.cost)&&output(departure.resultFact,subject)&&excludes(departure.excludes)&&
          fieldChecks.every(c=>c.at===at&&!identityProof.includes(c.fact)))&&
        refusals.every(r=>list(r.excludes)&&r.excludes.length===claims.length+1+Number(!!departure)&&
          (!departure||r.excludes.includes(departure.resultFact))&&list(r.requires)&&r.requires.every(id=>direct.includes(id)))&&
        story.receipts?.[offer.id]?.steps?.length);
      const stage=(verb,event,target,variant)=>story.choices?.[[verb,target,variant].join(':')]&&
        story.nodes?.filter(n=>sameJSON(n.when,{event,target,variant})).length===1;
      assert(stage('clearPassage','passage-cleared',finish,rule.id)&&
        (departure?stage('beginPassage','passage-departed',subject,rule.id):stage('compare','compared',subject,rule.compared)));
      const topics=world.fieldwork.topics;
      assert(independent(direct)===direct.length&&topics.every(t=>only(t,['id','at','target','kind','records','requires','hideWith','cost'])&&
        t.kind==='read'&&t.target!==finish&&t.records.length===1&&
        facts.get(t.records[0]).kind==='fact'&&list(t.requires)&&
        (identityProof.includes(t.records[0])?!t.hideWith:t.hideWith&&excludes(t.hideWith))));
      // Every read must feed identity, a refusal or the passage. Verify the
      // entire dependency chain, including prerequisites of remote materials.
      const check=checks.get(rule.compared);
      if(check) assert(check.materials.length>=2&&check.materials.every(id=>!identityProof.includes(id)));
      const inputs=fieldChecks?fieldChecks.map(c=>c.fact):[...check.materials,...check.requires];
      const pending=new Map(topics.map(t=>[t.records[0],t.requires])),proved=new Set();
      function prove(id) {
        if(proved.has(id)) return;
        const requires=pending.get(id);
        assert(pending.delete(id));
        requires.forEach(prove);
        proved.add(id);
      }
      [...identityProof,...inputs,...refusals.flatMap(r=>r.requires)].forEach(prove);
      assert(!pending.size);
    }
    if(cooperation!==undefined) {
      assert(only(cooperation,['target','actor','participant','excludes','resultFact','cost'])&&
        cooperation.actor===subject&&entities.get(cooperation.target)?.kind==='object'&&
        entities.get(cooperation.target).at===at&&key(cooperation.participant)&&!party.includes(cooperation.participant)&&
        !blockers.some(b=>b.participant===cooperation.participant)&&excludes(cooperation.excludes)&&
        positive(cooperation.cost)&&output(cooperation.resultFact,cooperation.target));
    }
  } else {
    // A sealed record and a separate reading can come from the same hotspot.
    // In this case the custody reader checks both actions and their revisions.
    assert(list(rule.requires)&&rule.requires.length&&(custody?.signature||independent(rule.requires)===rule.requires.length));
    if(personal) {
      assert(only(rule,['kind','id','signer','at','requires','excludes','receiptFact','cost','sources'])&&
        rule.signer===subject&&rule.cost===1&&Array.isArray(rule.sources)&&rule.sources.length===rule.requires.length&&
        rule.sources.every((src,i)=>{
          if(!only(src,['fact','actionId'])||src.fact!==rule.requires[i]) return false;
          if(custody?.signature.isSeal(src)) return true;
          if(checks.has(src.fact)) return sameJSON(src,compared(src.fact));
          const origin=origins.get(src.actionId);
          return origin?.facts.includes(src.fact)&&output(src.fact,origin.target);
        }));
      sources=rule.sources;
    } else {
      const signer=entities.get(rule.signer);
      if(basis) {
        assert(excludes(rule.excludes)&&claims.length&&rule.at===at);
        observations.set(basis.fact,basis.actionId);
        for(const [id,origin] of origins) observations.set(origin.facts[0],id);
      }
      assert(only(rule,['id','signer','at','requires','receiptFact','cost','subjectOfTransfer',...(basis?['excludes']:[])])&&
        key(rule.subjectOfTransfer)&&rule.signer!==subject&&signer?.kind==='person'&&signer.at===rule.at&&
        output(result,signer.evidenceSource)&&rule.requires.every(id=>observations.has(id)));
      sources=rule.requires.map(fact=>({fact,actionId:observations.get(fact)}));
    }
  }
  assert(new Set(sources.map(src=>src.actionId)).size===sources.length&&list(sources.map(src=>src.fact)));
  // The only indirect comparison path here is comparison -> protocol -> offer.
  if(checks.size) assert(checks.size===1&&sources.length===1&&checks.has(sources[0].fact)&&
    excludes(checks.get(sources[0].fact).excludes));

  const blockers=status=>Object.fromEntries(rule.blockers.map(b=>[b.id,status]));
  const initial=()=>passage?{localPassageState:{blockers:blockers('blocking'),clearance:null,
    ...(departure?{departure:null}:{}),
    ...(cooperation?{cooperation:{interference:'watching',record:null}}:{})}}:{undertakingReceipt:null};
  // The relocation must still hold when signing, even after a round trip.
  const prerequisites=custody?.signature.prerequisites??
    (s=>sources.map(({fact,actionId})=>({fact,actionId,revision:
      fact===basis?.fact?basisRevision(s):revision(s,actionId,fact)})));
  function candidates(s,target,add) {
    const leaving=departure&&target===subject;
    if(target!==(passage?finish:rule.signer)&&target!==cooperation?.target&&!leaving) return;
    // A scene hotspot is visible but locked even before identification.
    const inScope=witness?s.position===rule.at:opened(s);
    if(!inScope&&!(scene&&target===finish)) return;
    const ready=inScope&&prerequisites(s)?.every(src=>src.revision>0);
    if(undertaking) {
      if(available(s,rule)) add('sign',target,{cost:rule.cost,completed:!!s.undertakingReceipt,
        label:personal?'与本人当面签实约定':undefined,blocked:ready?null:
          custody?'尚缺本人签约所需的现场依据。':basis?'尚缺办理签收所需的材料。':'尚缺签收所需的现场依据。'});
      return;
    }
    const state=s.localPassageState;
    const divert=target===cooperation?.target;
    const stage=leaving?departure:divert?cooperation:rule;
    if(!available(s,stage)) return;
    const blocking=sameJSON(state.blockers,blockers('blocking'));
    if(leaving) {
      add('beginPassage',target,{cost:departure.cost,variant:rule.id,completed:!!state.departure,
        blocked:ready&&blocking?null:'尚缺现场带离的依据。'});
      return;
    }
    const supported=departure?state.departure:!cooperation||divert||state.cooperation.interference==='diverted';
    add(divert?'divertPassage':'clearPassage',target,{cost:stage.cost,variant:rule.id,
      ...(scene?{category:'inspect'}:{}),
      completed:divert?!!state.cooperation.record:!!state.clearance,
      blocked:ready&&supported&&blocking?null:scene?'尚无现场通行依据，或阻碍状态已变化。':'尚缺现场通行或协作依据。'});
  }

  function apply(s,next,event,learn) {
    const basis=prerequisites(s);
    const revision=next.revision;
    if(undertaking) {
      Object.assign(event,{type:'signed',undertaking:rule.id});
      if(personal) Object.assign(event,{at,prerequisiteRevisions:basis.map(src=>src.revision)});
      custody?.signature.apply(s,next,event);
      next.undertakingReceipt={undertakingId:rule.id,signerId:rule.signer,at:rule.at,revision,
        ...(personal?{kind:rule.kind,prerequisites:basis}:{})};
    } else {
      const state=s.localPassageState;
      const record={passageId:rule.id,revision,at,party:[...rule.party],
        ...(rule.fieldChecks?{fieldCheckRevisions:basis.map(src=>src.revision)}:{comparedRevision:basis[0].revision})};
      Object.assign(event,{variant:rule.id,at});
      if(scene) record.target=event.target;
      if(departure&&event.target===subject) {
        next.localPassageState={...state,departure:record};
        Object.assign(event,{type:'passage-departed',departure:record});
        return learn([departure.resultFact]);
      }
      if(event.target===cooperation?.target) {
        Object.assign(record,{actor:subject,target:event.target,participant:cooperation.participant});
        next.localPassageState={...state,cooperation:{interference:'diverted',record}};
        Object.assign(event,{type:'passage-cooperated',cooperation:record});
        return learn([cooperation.resultFact]);
      }
      record.blockers=structuredClone(rule.blockers);
      if(departure) record.departureRevision=state.departure.revision;
      if(cooperation) record.cooperationRevision=state.cooperation.record.revision;
      next.localPassageState={...state,blockers:blockers('passed'),clearance:record};
      Object.assign(event,{type:'passage-cleared',clearance:record});
    }
    return learn([result]);
  }

  // Only the reducer above issues these receipts. Both live calls and cold
  // loads rebuild all preceding events before accepting an offer or return.
  const current=s=>opened(s)&&available(s,rule)&&s.evidence.includes(result)&&
    (passage?s.localPassageState.clearance:s.undertakingReceipt);
  const reference=passage?'passageRevision':'undertakingRevision';
  function consent(s,receipt,event) {
    if(!witness) receipt[reference]=event[reference]=current(s).revision;
  }
  function authorized(s,receipt,event) {
    const proof=current(s);
    return proof&&proof.revision<receipt.revision&&
      (witness||receipt[reference]===proof.revision&&event[reference]===proof.revision);
  }
  function view(s) {
    if(!passage) return {undertakingReceipt:structuredClone(s.undertakingReceipt)};
    const clearance=current(s);
    return {localPassage:s.position!==at?null:{id:rule.id,at,status:clearance?'clear':'blocked',
      revision:clearance?.revision??null}};
  }
  return {initial,candidates,apply,current,consent,authorized,view};
}
