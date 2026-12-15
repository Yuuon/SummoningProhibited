import {sameJSON} from './v03-engine.mjs';

// Static, single-site cooperation or release. These rules issue records only.
// An item transfer, a moving participant or a second settlement needs its own contract.
export function createFieldHandoff(world,{assert,only,key,positive,records,facts,entities,subject,at,
  checks,present,openedBySubject,comparisonRecords}) {
  const {localHandoff:h,obligations,negotiation,refusals=[],identityProof,fieldwork}=world;
  assert(!world.inventory.length&&negotiation.offers.length===1&&negotiation.identity?.at===at&&
    negotiation.opening===undefined&&negotiation.openingOnIdentity===undefined&&refusals.length&&
    (h||Array.isArray(obligations)&&obligations.length===1));
  const [offer]=negotiation.offers, rule=h??obligations[0];
  const {ready,complete,hotspot,collaborator}=rule;
  const id=h?h.id:rule.relationId, result=h?complete.fact:rule.resultFact;
  const claims=refusals.map(r=>r.claim);
  const list=ids=>records(ids)&&new Set(ids).size===ids.length;
  const excludes=ids=>list(ids)&&ids.length===claims.length&&claims.every(f=>ids.includes(f));
  const output=(fact,target)=>facts.get(fact)?.kind==='fact'&&facts.get(fact).source===target&&!facts.get(fact).identifies;
  const object=target=>entities.get(target)?.kind==='object'&&entities.get(target).at===at;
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
      facts.get(fact).kind==='fact'&&(t.kind==='read'?entities.get(t.target).kind==='object':
        t.target===subject&&t.requiresIdentity&&t.requiresOpened));
    topics.set(fact,t);
  }
  const produced=[...topics.keys(),...checks.keys(),...claims,result,...(h?[ready.fact]:[])];
  const direct=f=>topics.has(f)&&!facts.get(f).identifies;
  assert(list(produced)&&produced.length===facts.size&&identityProof.length===world.identitySources&&
    identityProof.every(f=>topics.get(f)?.kind==='read')&&refusals.every(r=>r.requires.every(direct)));
  if(h) {
    const stage=(r,target)=>only(r,['cost','requires','excludes','fact'])&&positive(r.cost)&&
      excludes(r.excludes)&&list(r.requires)&&output(r.fact,target);
    assert(only(h,['id','subject','at','hotspot','collaborator','ready','complete'])&&!checks.size&&
      h.subject===subject&&object(hotspot)&&key(collaborator)&&!entities.has(collaborator)&&
      new Set(['investigator',subject,hotspot,collaborator]).size===4&&
      stage(ready,hotspot)&&stage(complete,subject)&&ready.requires.every(direct)&&
      complete.requires.includes(ready.fact)&&complete.requires.length>1&&
      complete.requires.every(f=>f===ready.fact||direct(f)));
  } else {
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

  const initial=()=>h?{localHandoffState:{ready:null,complete:null}}:{obligations:{[id]:'active'}};
  const opened=s=>present(s,subject)&&s.verified===subject&&openedBySubject(s);
  const allowed=s=>s.position===at&&!claims.some(f=>s.evidence.includes(f));
  function candidates(s,target,add) {
    if(!allowed(s)) return;
    if(h) {
      const preparing=target===hotspot;
      if(!present(s,hotspot)||!preparing&&(target!==subject||!opened(s))) return;
      const stage=preparing?ready:complete;
      const {recorded}=comparisonRecords(s);
      const supported=stage.requires.every(f=>f===ready.fact?s.localHandoffState.ready:recorded.has(f));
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
    const record={ruleId:id,collaboratorId:collaborator,at,revision};
    Object.assign(event,{variant:id,at});
    if(event.target===hotspot) {
      event.type='collaborator-ready';
      event.readiness=state.ready={...record,hotspotId:hotspot,sourceFact:ready.fact};
      return learn([ready.fact]);
    }
    event.type='local-handoff-completed';
    event.handoff=state.complete={...record,subjectId:subject,participants:['investigator',collaborator,subject],
      readyRevision:state.ready.revision,sourceFact:result};
    return learn([result]);
  }
  // Simple release uses the event itself. Only a staffed handoff adds a
  // revision to the subject's separate acceptance and consent receipt.
  function current(s) {
    if(!allowed(s)||!opened(s)||!s.evidence.includes(result)) return null;
    if(h) return present(s,hotspot)&&s.localHandoffState.complete;
    return s.obligations[id]==='released'&&s.history.find(({event})=>event.type==='obligation-released'&&
      event.relationId===id&&event.target===rule.target&&event.facts.includes(result))?.event;
  }
  function consent(s,receipt,event) {
    if(h) receipt.handoffRevision=event.handoffRevision=current(s).revision;
  }
  function authorized(s,receipt,event) {
    const proof=current(s);
    return proof&&proof.revision<receipt.revision&&
      (!h||receipt.handoffRevision===proof.revision&&event.handoffRevision===proof.revision);
  }
  return {initial,candidates,apply,current,consent,authorized,view:()=>({})};
}
