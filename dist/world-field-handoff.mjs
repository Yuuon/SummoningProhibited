import {sameJSON} from './v03-engine.mjs';
import {releaseCandidate,releaseObligation} from './world-obligations.mjs';
import {createMaterialTrace} from './world-witnessed-check.mjs';
import {createHandoffPrevention,withStagedPrevention} from './world-prevention.mjs';

// Cooperation, on-site handoff or release. Travel belongs to fieldwork.
export function createFieldHandoff(world,context) {
  const {assert,only,key,positive,records,facts,entities,subject,at,
    checks,present,openedBySubject,comparisonRecords,origins,independent,story,links}=context;
  const {localHandoff:h,obligations,negotiation,refusals=[],identityProof,fieldwork}=world;
  const linked=h?.releaseInput!==undefined;
  assert(!world.inventory.length&&negotiation.offers.length===1&&negotiation.identity?.at===at&&
    negotiation.opening===undefined&&negotiation.openingOnIdentity===undefined&&refusals.length&&
    (h&&!linked?obligations===undefined:Array.isArray(obligations)&&obligations.length===1&&obligations[0]));
  const [offer]=negotiation.offers, release=obligations?.[0], rule=h??release;
  const {ready,complete,hotspot,collaborator,reviewBasis:basis,dispatchAt,receiverInput,evidenceInputs}=rule;
  const escort=basis?.escort;
  const crossSite=dispatchAt!==undefined,contact=receiverInput!==undefined;
  const reviewed=h?.reviewBasis!==undefined;
  const onsite=h?.kind==='hotspot', completionAt=h?.completionAt??at;
  const staffed=h&&!onsite&&!reviewed;
  const id=h?h.id:rule.relationId, result=h?complete.fact:rule.resultFact;
  const claims=refusals.map(r=>r.claim);
  const stops=[result,...claims];
  if(linked) stops.push(h.releaseInput);
  if(escort) stops.push(basis.conclusion.fact);
  const list=ids=>records(ids)&&new Set(ids).size===ids.length;
  const excludes=ids=>list(ids)&&ids.length===claims.length&&claims.every(f=>ids.includes(f));
  const output=(fact,target)=>facts.get(fact)?.kind==='fact'&&facts.get(fact).source===target&&!facts.get(fact).identifies;
  const object=(target,site=at)=>entities.get(target)?.kind==='object'&&entities.get(target).at===site;
  assert(key(id)&&rule.at===at&&entities.get(subject).at===at&&
    offer[h?'localHandoff':'obligation']===id&&sameJSON(offer.requires,[result])&&excludes(offer.excludes)&&
    offer.consent===undefined&&offer.requiredActions===undefined&&
    refusals.every(r=>r.at===at&&r.target===subject&&r.afterIdentity&&r.requiresOpened&&
      facts.get(r.claim).source===subject&&list(r.excludes)&&r.excludes.length===stops.length&&
      stops.every(f=>r.excludes.includes(f))));

  // Every card has one issuer. The reducer only consumes replayed prefixes,
  // so a direct record necessarily came from its enabled topic at that site.
  const topics=new Map();
  for(const t of fieldwork.topics) {
    const [fact]=t.records;
    assert(t.records.length===1&&!topics.has(fact)&&facts.get(fact).source===t.target&&
      (facts.get(fact).kind==='fact'||(reviewed||crossSite)&&refusals.some(r=>r.requires.includes(fact)))&&
      (t.kind==='read'?entities.get(t.target).kind==='object'||escort&&t.target===escort.actor:
        t.target===subject&&t.requiresIdentity&&t.requiresOpened));
    topics.set(fact,t);
  }
  const produced=[...topics.keys(),...checks.keys(),...claims,result,...(staffed?[ready.fact]:[]),...(linked?[h.releaseInput]:[])];
  const direct=f=>topics.has(f)&&!facts.get(f).identifies;
  assert(list(produced)&&produced.length===facts.size&&identityProof.length===world.identitySources&&
    identityProof.every(f=>topics.get(f)?.kind==='read')&&refusals.every(r=>r.requires.every(direct)));
  if(onsite||reviewed) {
    assert(only(h,reviewed?['kind','id','subject','at','hotspot','complete','reviewBasis']:
      ['kind','id','subject','at','completionAt','hotspot','complete','evidenceInputs','receiverInput','releaseInput','preventionInput'])&&
      h.subject===subject&&(h.completionAt===undefined||key(h.completionAt)&&completionAt!==at)&&
      (onsite?object(hotspot,completionAt):h.kind==='subject'&&hotspot===subject)&&
      only(complete,['cost','requires','excludes','fact'])&&complete.cost===1&&output(result,hotspot)&&
      excludes(complete.excludes)&&list(complete.requires));
  }
  let prerequisite;
  if(release) {
    const {relationId,scope,target,requires,requiresIdentity,requiresOpened,resultFact}=release;
    assert(only(release,['relationId','scope','at','target','requires','excludes','requiresIdentity','requiresOpened','resultFact','cost'])&&
      key(relationId)&&offer.obligation===relationId&&['agreement','mistaken-association'].includes(scope)&&
      positive(release.cost)&&output(resultFact,target)&&list(requires)&&requires.length&&excludes(release.excludes));
    if(linked) {
      const [fact]=requires,t=topics.get(fact);
      assert(onsite&&!contact&&h.completionAt===undefined&&scope==='mistaken-association'&&
        resultFact===h.releaseInput&&complete.requires.includes(resultFact)&&object(target,release.at)&&
        !checks.size&&requiresIdentity===false&&requiresOpened===false&&requires.length===1&&direct(fact)&&
        !t.requires.length&&!complete.requires.includes(fact)&&!topics.has(resultFact)&&
        !fieldwork.topics.some(row=>row.target===target)&&sameJSON(release.excludes,complete.excludes));
      prerequisite={actionId:[t.kind,t.target,t.id].join(':'),fact};
    } else if(target===subject) {
      assert(scope==='agreement'&&requiresIdentity===true&&requiresOpened===true&&!checks.size&&
        requires.every(direct)&&requires.some(f=>topics.get(f).kind==='ask')&&requires.some(f=>topics.get(f).kind==='read'));
    } else {
      const check=checks.get(requires[0]);
      assert(object(target)&&requiresIdentity===false&&requiresOpened===false&&requires.length===1&&
        checks.size===1&&check&&excludes(check.excludes)&&!check.requires.length&&
        check.materials.length>=2&&check.materials.every(direct));
    }
  }
  let prevention;
  if(h?.preventionInput!==undefined) {
    const check=checks.get(h.preventionInput);
    assert(onsite&&!reviewed&&!contact&&!release&&evidenceInputs===undefined&&completionAt===at&&checks.size===1&&
      check?.prevention?.completion===result&&check.prevention.inputs?.[1]?.source===hotspot&&
      check.prevention.inputs[1].at===at&&sameJSON(complete.requires,[check.resultFact])&&
      sameJSON(complete.excludes,check.excludes));
    const trace=createMaterialTrace(check,check.prevention,context,{direct:true});
    prevention=createHandoffPrevention(check,trace,context);
  }
  if(onsite||reviewed||crossSite) {
    const target=onsite?hotspot:subject;
    const required=crossSite?complete.requires.filter(f=>f!==ready.fact):complete.requires;
    if(reviewed) {
      assert(only(basis,['inputs','conclusion','completion','escort'])&&Array.isArray(basis.inputs)&&basis.inputs.length===2&&
        sameJSON(offer.excludes,complete.excludes));
      const {inputs,conclusion,completion}=basis;
      if(basis.escort!==undefined) {
        const [invite]=inputs;
        assert(only(escort,['actor','invite','requiredAt','completion'])&&!onsite&&escort.completion===id&&
          escort.actor===invite.source&&escort.invite===invite.actionId&&invite.at!==at&&
          escort.requiredAt===conclusion.actionId&&conclusion.at===at&&conclusion.source!==escort.actor);
      }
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
    } else if(!prevention) {
      assert(Array.isArray(evidenceInputs)&&evidenceInputs.length===(contact?3:2)&&required.length===evidenceInputs.length);
      if(contact) assert(onsite&&h.completionAt===undefined&&key(receiverInput)&&required[2]===receiverInput&&
        claims.length===1&&sameJSON(offer.excludes,complete.excludes));
      for(const [i,input] of evidenceInputs.entries()) {
        assert(only(input,['actionId','fact'])&&input.fact===required[i]);
        if(linked&&input.fact===h.releaseInput) {
          assert(input.actionId===['releaseObligation',release.target,release.relationId].join(':'));
          continue;
        }
        const origin=origins.get(input.actionId);
        assert(direct(input.fact)&&origin?.kind==='read'&&sameJSON(origin.facts,[input.fact])&&
          object(origin.target,origin.at)&&output(input.fact,origin.target));
        if(contact||crossSite||linked) assert(!topics.get(input.fact).requires.length);
        if(contact) assert(origin.target!==hotspot&&(input.fact!==receiverInput||origin.at===at));
      }
    }
    if(reviewed||crossSite) assert(refusals.every(r=>r.requires.every(f=>
      facts.get(f).kind===(escort?'fact':'claim')&&!topics.get(f).requires.length)));
    // Only the conclusion can reuse one of its inputs' objects. It still
    // needs its own action, card and prerequisites.
    const shared=reviewed&&basis.inputs.some(r=>r.source===basis.conclusion.source);
    const sources=[...topics.keys()].filter(f=>!shared||f!==basis.conclusion.fact);
    assert(only(negotiation,['identity','offers',...(prevention?['materialChecks']:[])])&&only(negotiation.identity,['at','visibleWith'])&&
      sameJSON(negotiation.identity.visibleWith,[])&&sameJSON(offer.visibleWith,[])&&
      identityProof.length>=2&&fieldwork.pickups===undefined&&world.entities.every(e=>e.kind==='object'||e.id===subject||e.id===escort?.actor)&&
      independent(sources)===sources.length&&refusals.every(r=>list(r.requires))&&
      story.receipts?.[offer.id]?.steps?.length&&story.choices?.[['completeHandoff',target,id].join(':')]&&
      story.nodes?.filter(n=>sameJSON(n.when,{event:'local-handoff-completed',target,variant:id})).length===1);
    // Identity and field records are disjoint. Check the entire upstream
    // graph so a missing prerequisite cannot be replaced by the result itself.
    const pending=new Set(topics.keys()),checked=new Set();
    function visit(fact) {
      if(prevention&&fact===prevention.resultFact) return checks.get(fact).materials.forEach(visit);
      if(linked&&fact===h.releaseInput) return visit(prerequisite.fact);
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
  }

  function initial() {
    return {...(release?{obligations:{[release.relationId]:'active'}}:{}),
      ...(h?{localHandoffState:reviewed?{review:null,complete:null}:onsite?{complete:null}:{ready:null,complete:null}}:{})};
  }
  const opened=s=>present(s,subject)&&s.verified===subject&&openedBySubject(s);
  const allowed=(s,site=at)=>s.position===site&&!claims.some(f=>s.evidence.includes(f));
  // Rebuild in rule order. Dispatch readings have no event.at in the source
  // history. Their location comes from the replayed topic at its original site.
  const readings=reviewed?basis.inputs:evidenceInputs;
  function readingRevision(s,{actionId,fact}) {
    const {target,at,variant}=origins.get(actionId);
    return 1+s.history.findIndex(entry=>entry.id===actionId&&entry.args.targetId===target&&
      entry.event.type==='researched'&&entry.event.target===target&&(crossSite||entry.event.at===at)&&
      entry.event.variant===variant&&sameJSON(entry.event.facts,[fact]));
  }
  function releaseRecord(s) {
    const {relationId,target,at,resultFact}=release;
    if(s.obligations[relationId]!=='released') return null;
    const record=s.history.find(({event})=>event.type==='obligation-released'&&event.relationId===relationId&&
      event.target===target&&event.at===at&&event.facts.includes(resultFact))?.event;
    if(linked&&record) {
      const prior=readingRevision(s,prerequisite);
      if(!prior||prior>=record.revision) return null;
    }
    return record;
  }
  function inputs(s) {
    const rows=[];
    for(const row of readings) {
      const {actionId,fact}=row;
      const released=linked&&fact===h.releaseInput;
      const {target,at}=released?release:origins.get(actionId);
      const revision=released?releaseRecord(s)?.revision:readingRevision(s,row);
      if(!revision||!s.evidence.includes(fact)) return null;
      rows.push(reviewed?{...row,revision}:{actionId,fact,at,target,revision});
    }
    return rows;
  }
  // Capture the journey at the review. Subsequent visits leave this record intact.
  function arrive(next,link,event) {
    if(escort&&event.outcome==='escorted')
      event.escort={actor:escort.actor,inviteRevision:readingRevision(next,readings[0])};
  }
  function reviewRecord(s) {
    const sources=inputs(s);
    if(!sources||s.position!==basis.conclusion.at) return null;
    const record={ruleId:id,...basis.conclusion,inputs:sources,revision:s.revision+1};
    if(escort) {
      const invite={actor:escort.actor,inviteRevision:sources[0].revision};
      if(!present(s,escort.actor)) return null;
      let site=sources[0].at;
      const moveRevisions=[];
      for(let i=invite.inviteRevision;i<s.history.length;i++) {
        const {event}=s.history[i];
        if(event.type!=='moved') continue;
        const edge=links.get(event.target);
        if(edge.from!==site||event.outcome!=='escorted'||!sameJSON(event.escort,invite)) return null;
        site=edge.to;
        moveRevisions.push(i+1);
      }
      if(site!==at) return null;
      record.escort={...invite,moveRevisions,at};
    }
    return record;
  }
  const review=reviewed?{actionId:basis.conclusion.actionId,canReview:reviewRecord,record(s,next,event) {
    const record=reviewRecord(s);
    event.review=record;
    next.localHandoffState={...s.localHandoffState,review:record};
  }}:null;
  function candidates(s,target,add) {
    if(release&&target===release.target&&allowed(s,release.at)&&
        (!release.requiresIdentity||s.verified===subject)&&(!release.requiresOpened||opened(s))) {
      const {recorded}=comparisonRecords(s);
      const supported=release.requires.every(f=>recorded.has(f))&&(!linked||readingRevision(s,prerequisite));
      releaseCandidate(s,release,add,supported,target===subject?'talk':'inspect');
    }
    if(!allowed(s,crossSite&&target===hotspot?dispatchAt:completionAt)) return;
    if(onsite||reviewed) {
      if(!onsite&&!opened(s)) return;
      if(target===hotspot&&present(s,hotspot)) add('completeHandoff',target,{variant:id,cost:complete.cost,
        parameters:{handoffId:id,...(reviewed?{materialIds:[...complete.requires]}:{})},
        category:onsite?'inspect':'talk',completed:!!s.localHandoffState.complete,
        blocked:(reviewed?s.localHandoffState.review:prevention?prevention.revision(s):inputs(s))?
          null:'尚缺现场接续所需的调查记录。'});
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
    }
  }
  function apply(s,next,event,learn,{verb}) {
    const {revision}=next;
    if(verb==='releaseObligation') return learn([releaseObligation(next,event,release)]);
    const state=next.localHandoffState={...s.localHandoffState};
    if(onsite||reviewed) {
      const proof=reviewed?{kind:h.kind,sourceAction:basis.completion.sourceAction,reviewRevision:state.review.revision,
        ...(!onsite?{
          identityRevision:1+s.history.findIndex(e=>e.id==='verify:'+subject&&e.event.outcome==='confirmed'),
          openedRevision:1+s.history.findIndex(e=>e.id==='negotiate:'+subject&&e.event.type==='opened'),
        }:{})}:prevention?{preventionRevision:prevention.revision(s)}:{inputs:inputs(s)};
      state.complete={ruleId:id,hotspotId:hotspot,at:completionAt,revision,sourceFact:result,...proof};
      Object.assign(event,{type:'local-handoff-completed',variant:id,at:completionAt,handoff:state.complete});
      const message=learn([result]);
      prevention?.completed(s,next,proof.preventionRevision);
      return message;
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
    if(prevention) {
      const revision=s.preventionState.completionRevision,preventionRevision=prevention.revision(s);
      const record={ruleId:id,hotspotId:hotspot,at:completionAt,revision,sourceFact:result,preventionRevision};
      const step=s.history[revision-1];
      if(!preventionRevision||preventionRevision>=revision||!sameJSON(record,s.localHandoffState.complete)||
        step?.id!==['completeHandoff',hotspot,id].join(':')||!sameJSON(step.args,{targetId:hotspot,handoffId:id})||
        !sameJSON(step.event,{type:'local-handoff-completed',target:hotspot,variant:id,at:completionAt,
          handoff:record,facts:[result]})) return null;
    }
    if(h) return (onsite||crossSite||present(s,hotspot))&&s.localHandoffState.complete;
    return releaseRecord(s);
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
  function view(s) {
    if(!escort) return {};
    const record=s.localHandoffState.complete;
    return {groupEvacuation:record?{completed:true,revision:record.revision,reviewRevision:record.reviewRevision}:null};
  }
  const originActions=prevention?prevention.originActions:reviewed?new Set([...readings,basis.conclusion].map(r=>r.actionId)):
    onsite?new Set(readings.map(r=>r.actionId)):undefined;
  if(linked) originActions.add(prerequisite.actionId);
  return withStagedPrevention({initial,candidates,apply,current,consent,authorized,review,view,arrive,originActions,
    ready:prevention?.ready,confirm:prevention?.apply},prevention,world,context);
}
