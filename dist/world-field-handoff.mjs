import {sameJSON} from './v03-engine.mjs';

// Static cooperation, on-site handoff or release. These rules issue records only.
// An item transfer, a moving participant or a second settlement needs its own contract.
export function createFieldHandoff(world,{assert,only,key,positive,records,facts,entities,subject,at,
  checks,present,openedBySubject,comparisonRecords,origins,independent,story}) {
  const {localHandoff:h,obligations,negotiation,refusals=[],identityProof,fieldwork}=world;
  assert(!world.inventory.length&&negotiation.offers.length===1&&negotiation.identity?.at===at&&
    negotiation.opening===undefined&&negotiation.openingOnIdentity===undefined&&refusals.length&&
    (h||Array.isArray(obligations)&&obligations.length===1));
  const [offer]=negotiation.offers, rule=h??obligations[0];
  const {ready,complete,hotspot,collaborator,reviewBasis:basis,dispatchAt,receiverInput,evidenceInputs}=rule;
  const crossSite=dispatchAt!==undefined,contact=receiverInput!==undefined;
  const reviewed=h?.reviewBasis!==undefined;
  const onsite=h?.kind==='hotspot', completionAt=h?.completionAt??at;
  const staffed=h&&!onsite&&!reviewed;
  const id=h?h.id:rule.relationId, result=h?complete.fact:rule.resultFact;
  const claims=refusals.map(r=>r.claim);
  const list=ids=>records(ids)&&new Set(ids).size===ids.length;
  const excludes=ids=>list(ids)&&ids.length===claims.length&&claims.every(f=>ids.includes(f));
  const output=(fact,target)=>facts.get(fact)?.kind==='fact'&&facts.get(fact).source===target&&!facts.get(fact).identifies;
  const object=(target,site=at)=>entities.get(target)?.kind==='object'&&entities.get(target).at===site;
  assert(key(id)&&rule.at===at&&entities.get(subject).at===at&&
    offer[h?'localHandoff':'obligation']===id&&sameJSON(offer.requires,[result])&&excludes(offer.excludes)&&
    offer.consent===undefined&&offer.requiredActions===undefined&&
    refusals.every(r=>r.at===at&&r.target===subject&&r.afterIdentity&&r.requiresOpened&&
      facts.get(r.claim).source===subject&&list(r.excludes)&&r.excludes.length===claims.length+1&&r.excludes.includes(result)&&
      claims.every(f=>r.excludes.includes(f))));

  // Every card has one issuer. The reducer only consumes replayed prefixes,
  // so a direct record necessarily came from its enabled topic at that site.
  const topics=new Map();
  for(const t of fieldwork.topics) {
    const [fact]=t.records;
    assert(t.records.length===1&&!topics.has(fact)&&facts.get(fact).source===t.target&&
      (facts.get(fact).kind==='fact'||(reviewed||crossSite)&&refusals.some(r=>r.requires.includes(fact)))&&
      (t.kind==='read'?entities.get(t.target).kind==='object':
        t.target===subject&&t.requiresIdentity&&t.requiresOpened));
    topics.set(fact,t);
  }
  const produced=[...topics.keys(),...checks.keys(),...claims,result,...(staffed?[ready.fact]:[])];
  const direct=f=>topics.has(f)&&!facts.get(f).identifies;
  assert(list(produced)&&produced.length===facts.size&&identityProof.length===world.identitySources&&
    identityProof.every(f=>topics.get(f)?.kind==='read')&&refusals.every(r=>r.requires.every(direct)));
  if(onsite||reviewed) {
    assert(only(h,reviewed?['kind','id','subject','at','hotspot','complete','reviewBasis']:
      ['kind','id','subject','at','completionAt','hotspot','complete','evidenceInputs','receiverInput'])&&
      h.subject===subject&&(h.completionAt===undefined||key(h.completionAt)&&completionAt!==at)&&
      (onsite?object(hotspot,completionAt):h.kind==='subject'&&hotspot===subject)&&
      only(complete,['cost','requires','excludes','fact'])&&complete.cost===1&&output(result,hotspot)&&
      excludes(complete.excludes)&&list(complete.requires));
  }
  if(onsite||reviewed||crossSite) {
    const target=onsite?hotspot:subject;
    const required=crossSite?complete.requires.filter(f=>f!==ready.fact):complete.requires;
    if(reviewed) {
      assert(only(basis,['inputs','conclusion','completion'])&&Array.isArray(basis.inputs)&&basis.inputs.length===2&&
        sameJSON(offer.excludes,complete.excludes));
      const {inputs,conclusion,completion}=basis;
      assert(only(completion,['actionId','sourceAction','target','at','resultFact'])&&key(completion.sourceAction)&&
        completion.actionId===['completeHandoff',hotspot,id].join(':')&&completion.target===hotspot&&
        completion.at===at&&completion.resultFact===result&&sameJSON(complete.requires,[conclusion.fact]));
      const requires=inputs.map(r=>r.fact);
      assert(list(requires)&&independent(requires)===2&&!requires.includes(conclusion.fact));
      for(const row of [...inputs,conclusion]) {
        const t=topics.get(row.fact);
        assert(only(row,['actionId','fact','source','at'])&&direct(row.fact)&&output(row.fact,row.source)&&
          row.actionId===['read',t.target,t.id].join(':')&&row.source===t.target&&row.at===t.at&&
          sameJSON(t.requires,row===conclusion?requires:[])&&sameJSON(t.hideWith,complete.excludes)&&
          story.choices?.[row.actionId]&&story.nodes?.filter(n=>
            sameJSON(n.when,{event:'researched',target:t.target,variant:t.id})).length===1);
      }
    } else {
      assert(Array.isArray(evidenceInputs)&&evidenceInputs.length===(contact?3:2)&&required.length===evidenceInputs.length);
      if(contact) assert(onsite&&h.completionAt===undefined&&key(receiverInput)&&required[2]===receiverInput&&
        claims.length===1&&sameJSON(offer.excludes,complete.excludes));
      for(const [i,input] of evidenceInputs.entries()) {
        const origin=origins.get(input?.actionId);
        assert(only(input,['actionId','fact'])&&input.fact===required[i]&&direct(input.fact)&&
          origin?.kind==='read'&&sameJSON(origin.facts,[input.fact])&&object(origin.target,origin.at)&&
          output(input.fact,origin.target));
        if(contact||crossSite) assert(!topics.get(input.fact).requires.length);
        if(contact) assert(origin.target!==hotspot&&(input.fact!==receiverInput||origin.at===at));
      }
    }
    if(reviewed||crossSite) assert(refusals.every(r=>r.requires.every(f=>
      facts.get(f).kind==='claim'&&!topics.get(f).requires.length)));
    // Only the conclusion can reuse one of its inputs' objects. It still
    // needs its own action, card and prerequisites.
    const shared=reviewed&&basis.inputs.some(r=>r.source===basis.conclusion.source);
    const sources=[...topics.keys()].filter(f=>!shared||f!==basis.conclusion.fact);
    assert(only(negotiation,['identity','offers'])&&only(negotiation.identity,['at','visibleWith'])&&
      sameJSON(negotiation.identity.visibleWith,[])&&sameJSON(offer.visibleWith,[])&&
      identityProof.length>=2&&fieldwork.pickups===undefined&&world.entities.every(e=>e.kind==='object'||e.id===subject)&&
      independent(sources)===sources.length&&refusals.every(r=>list(r.requires))&&
      story.receipts?.[offer.id]?.steps?.length&&story.choices?.[['completeHandoff',target,id].join(':')]&&
      story.nodes?.filter(n=>sameJSON(n.when,{event:'local-handoff-completed',target,variant:id})).length===1);
    // Identity and field records are disjoint. Check the entire upstream
    // graph so a missing prerequisite cannot be replaced by the result itself.
    const pending=new Set(topics.keys()),checked=new Set();
    function visit(fact) {
      if(checked.has(fact)) return;
      const t=topics.get(fact);
      assert(pending.delete(fact)&&only(t,['id','at','target','kind','records','requires','hideWith','cost'])&&
        t.kind==='read'&&list(t.requires)&&
        (direct(fact)?excludes(t.hideWith)&&t.requires.every(direct):!t.hideWith&&!t.requires.length));
      t.requires.forEach(visit);
      checked.add(fact);
    }
    [...identityProof,...required,...refusals.flatMap(r=>r.requires)].forEach(visit);
    assert(!pending.size);
  }
  if(staffed) {
    const stage=(r,target)=>only(r,['cost','requires','excludes','fact'])&&positive(r.cost)&&
      excludes(r.excludes)&&list(r.requires)&&output(r.fact,target);
    assert(only(h,['id','subject','at','hotspot','collaborator','ready','complete',
      ...(crossSite?['dispatchAt','evidenceInputs']:[])])&&!checks.size&&
      h.subject===subject&&object(hotspot,dispatchAt)&&key(collaborator)&&!entities.has(collaborator)&&
      new Set(['investigator',subject,hotspot,collaborator]).size===4&&
      stage(ready,hotspot)&&stage(complete,subject)&&ready.requires.every(direct)&&
      complete.requires.includes(ready.fact)&&complete.requires.length>1&&
      complete.requires.every(f=>f===ready.fact||direct(f)));
    if(crossSite) assert(key(dispatchAt)&&dispatchAt!==at&&!ready.requires.length);
  } else if(!h) {
    const {scope,target,requires,requiresIdentity,requiresOpened}=rule;
    assert(only(rule,['relationId','scope','at','target','requires','excludes','requiresIdentity','requiresOpened','resultFact','cost'])&&
      ['agreement','mistaken-association'].includes(scope)&&positive(rule.cost)&&output(result,target)&&
      list(requires)&&requires.length&&excludes(rule.excludes));
    if(target===subject) {
      assert(scope==='agreement'&&requiresIdentity===true&&requiresOpened===true&&!checks.size&&
        requires.every(direct)&&requires.some(f=>topics.get(f).kind==='ask')&&requires.some(f=>topics.get(f).kind==='read'));
    } else {
      const check=checks.get(requires[0]);
      assert(object(target)&&requiresIdentity===false&&requiresOpened===false&&requires.length===1&&
        checks.size===1&&check&&excludes(check.excludes)&&!check.requires.length&&
        check.materials.length>=2&&check.materials.every(direct));
    }
  }

  function initial() {
    if(!h) return {obligations:{[id]:'active'}};
    return {localHandoffState:reviewed?{review:null,complete:null}:onsite?{complete:null}:{ready:null,complete:null}};
  }
  const opened=s=>present(s,subject)&&s.verified===subject&&openedBySubject(s);
  const allowed=(s,site=at)=>s.position===site&&!claims.some(f=>s.evidence.includes(f));
  // Rebuild in rule order. Dispatch readings have no event.at in the source
  // history. Their location comes from the replayed topic at its original site.
  const readings=reviewed?basis.inputs:evidenceInputs;
  function inputs(s) {
    const rows=[];
    for(const row of readings) {
      const {actionId,fact}=row;
      const {target,at,variant}=origins.get(actionId);
      const revision=1+s.history.findIndex(entry=>entry.id===actionId&&entry.args.targetId===target&&
        entry.event.type==='researched'&&entry.event.target===target&&(crossSite||entry.event.at===at)&&
        entry.event.variant===variant&&sameJSON(entry.event.facts,[fact]));
      if(!revision||!s.evidence.includes(fact)) return null;
      rows.push(reviewed?{...row,revision}:{actionId,fact,at,target,revision});
    }
    return rows;
  }
  const review=reviewed?{actionId:basis.conclusion.actionId,inputs,record(s,next,event) {
    const record={ruleId:id,...basis.conclusion,inputs:inputs(s),revision:next.revision};
    event.review=record;
    next.localHandoffState={...s.localHandoffState,review:record};
  }}:null;
  function candidates(s,target,add) {
    if(!allowed(s,crossSite&&target===hotspot?dispatchAt:completionAt)) return;
    if(onsite||reviewed) {
      if(!onsite&&!opened(s)) return;
      if(target===hotspot&&present(s,hotspot)) add('completeHandoff',target,{variant:id,cost:complete.cost,
        parameters:{handoffId:id,...(reviewed?{materialIds:[...complete.requires]}:{})},
        category:onsite?'inspect':'talk',completed:!!s.localHandoffState.complete,
        blocked:(reviewed?s.localHandoffState.review:inputs(s))?null:'尚缺现场接续所需的调查记录。'});
    } else if(h) {
      const preparing=target===hotspot;
      if((preparing||!crossSite)&&!present(s,hotspot)) return;
      if(!preparing&&(target!==subject||!opened(s))) return;
      const stage=preparing?ready:complete;
      const {recorded}=comparisonRecords(s);
      const supported=stage.requires.every(f=>f===ready.fact?s.localHandoffState.ready:recorded.has(f))&&
        (!crossSite||preparing||inputs(s));
      add(preparing?'readyCollaborator':'completeHandoff',target,{variant:id,cost:stage.cost,
        parameters:{handoffId:id,collaboratorId:collaborator},
        completed:!!(preparing?s.localHandoffState.ready:s.localHandoffState.complete),
        blocked:supported?null:preparing?'尚缺请协作者就位的现场依据。':'尚缺现场协作者或交接材料。'});
    } else if(target===rule.target&&(!rule.requiresIdentity||s.verified===subject)&&(!rule.requiresOpened||opened(s))) {
      const recorded=comparisonRecords(s).recorded;
      add('releaseObligation',target,{variant:id,cost:rule.cost,parameters:{relationId:id},
        category:target===subject?'talk':'inspect',completed:s.obligations[id]==='released',
        blocked:rule.requires.every(f=>recorded.has(f))?null:'尚缺现场解除所需的材料或依据。'});
    }
  }
  function apply(s,next,event,learn) {
    const {revision}=next;
    if(!h) {
      next.obligations={[id]:'released'};
      Object.assign(event,{type:'obligation-released',relationId:id,scope:rule.scope,at,materials:[...rule.requires],revision});
      return learn([result]);
    }
    const state=next.localHandoffState={...s.localHandoffState};
    if(onsite||reviewed) {
      const proof=reviewed?{kind:h.kind,sourceAction:basis.completion.sourceAction,reviewRevision:state.review.revision,
        ...(!onsite?{
          identityRevision:1+s.history.findIndex(e=>e.id==='verify:'+subject&&e.event.outcome==='confirmed'),
          openedRevision:1+s.history.findIndex(e=>e.id==='negotiate:'+subject&&e.event.type==='opened'),
        }:{})}:{inputs:inputs(s)};
      state.complete={ruleId:id,hotspotId:hotspot,at:completionAt,revision,sourceFact:result,...proof};
      Object.assign(event,{type:'local-handoff-completed',variant:id,at:completionAt,handoff:state.complete});
      return learn([result]);
    }
    const record={ruleId:id,collaboratorId:collaborator,at,revision};
    Object.assign(event,{variant:id,at:s.position});
    if(event.target===hotspot) {
      event.type='collaborator-ready';
      event.readiness=state.ready={...record,hotspotId:hotspot,sourceFact:ready.fact,...(crossSite?{dispatchAt}:{})};
      return learn([ready.fact]);
    }
    event.type='local-handoff-completed';
    event.handoff=state.complete={...record,subjectId:subject,participants:['investigator',collaborator,subject],
      readyRevision:state.ready.revision,sourceFact:result,
      ...(crossSite?{evidenceRevisions:Object.fromEntries(inputs(s).map(r=>[r.fact,r.revision]))}:{})};
    return learn([result]);
  }
  // A remote dispatch stays recorded when the player meets the subject.
  function current(s) {
    if(!allowed(s)||!opened(s)||!s.evidence.includes(result)) return null;
    if(h) return (onsite||crossSite||present(s,hotspot))&&s.localHandoffState.complete;
    return s.obligations[id]==='released'&&s.history.find(({event})=>event.type==='obligation-released'&&
      event.relationId===id&&event.target===rule.target&&event.facts.includes(result))?.event;
  }
  function consent(s,receipt,event) {
    if(!h) return;
    const record=current(s);
    receipt.handoffRevision=event.handoffRevision=record.revision;
    if(reviewed) receipt.reviewRevision=event.reviewRevision=record.reviewRevision;
  }
  function authorized(s,receipt,event) {
    const proof=current(s);
    return proof&&proof.revision<receipt.revision&&
      (!h||receipt.handoffRevision===proof.revision&&event.handoffRevision===proof.revision)&&
      (!reviewed||receipt.reviewRevision===proof.reviewRevision&&event.reviewRevision===proof.reviewRevision);
  }
  return {initial,candidates,apply,current,consent,authorized,review,view:()=>({}),
    originActions:reviewed?new Set([...readings,basis.conclusion].map(r=>r.actionId)):
      onsite?new Set(readings.map(r=>r.actionId)):undefined};
}
