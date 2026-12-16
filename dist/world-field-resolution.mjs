import {createWorldProcedures} from './world-procedures.mjs';
import {createWorldCarriedReturn} from './world-carried-return.mjs';
import {createWorldLocalPublication} from './world-local-publication.mjs';
import {sameJSON} from './v03-engine.mjs';

// Static evidence can be issued by a person or an object. The issuer, the
// documentary source and the person identified by a record are distinct.
export function validateEntityEvidence(world,{assert,only,key,text,records,facts,entities,subject,identityProof,story,places}) {
  const {negotiation:n,identitySources,refusals,links}=world;
  const pairs=entities.get(subject).comparisons;
  const unique=ids=>new Set(ids).size===ids.length;
  const ordinary=id=>facts.get(id)?.kind==='fact'&&!facts.get(id).identifies;
  const issued=[],checks=[],witnesses=new Set(),documents=new Set();
  const choices=['verify:'+subject,'negotiate:'+subject,'return:'+subject];
  const feedback=[{event:'identified',target:subject,outcome:'confirmed'},{event:'opened',target:subject},
    {event:'returned',target:subject,basis:'voluntary'}];
  assert(!world.inventory.length&&identitySources>=2&&identityProof.length===identitySources&&
    only(story,['intro','nodes','endings','locations','choices','investigation','receipts','speakers'])&&
    only(story.investigation?.investigationCards,[...facts.keys()])&&
    (pairs?refusals===undefined:Array.isArray(refusals)&&!refusals.length)&&
    only(n,pairs?['offers','opening']:['offers'])&&
    world.facts.every(f=>text(f.sourceLabel)&&!entities.has(f.source)&&(!facts.has(f.source)||f.source===f.id)));
  for(const e of entities.values()) {
    const person=e.kind==='person';
    assert((person?key(e.portraitKind):e.portraitKind===undefined)&&(e.visualKind===undefined||key(e.visualKind)));
    if(e.id===subject) {
      assert(text(e.confirmedLabel)&&e.testimony===undefined&&e.records===undefined&&e.checks===undefined);
      continue;
    }
    const talk=e.testimony!==undefined,list=talk?e.testimony:e.records;
    assert(e.comparisons===undefined&&e.confirmedLabel===undefined&&e.summoned===undefined&&
      records(list)&&list.length===1&&(talk?person&&e.records===undefined&&!facts.get(list[0]).identifies:
        facts.get(list[0]).kind==='fact'));
    choices.push((talk?'talk:':'observe:')+e.id);
    feedback.push({event:talk?'talked':'observed',target:e.id});
    (talk?witnesses:documents).add(list[0]);
    issued.push(list[0]);
    if(e.checks!==undefined) {
      assert(person&&!talk&&Array.isArray(e.checks)&&e.checks.length===1);
      const [check]=e.checks;
      assert(only(check,['material','result'])&&check.material===list[0]&&ordinary(check.material)&&ordinary(check.result));
      choices.push('compare:'+e.id+':'+check.material);
      feedback.push({event:'compared',target:e.id,acquired:check.result});
      checks.push(check);
    }
  }
  issued.push(...checks.map(c=>c.result));
  if(pairs) {
    assert(unique(pairs.map(p=>p.material))&&pairs.every(p=>only(p,['material','result'])&&
      witnesses.has(p.material)&&ordinary(p.material)&&facts.get(p.material).source===facts.get(p.result).source&&
      facts.get(p.material).sourceLabel===facts.get(p.result).sourceLabel));
    choices.push(...pairs.map(p=>'compare:'+subject+':'+p.material));
    feedback.push(...pairs.map(p=>({event:'compared',target:subject,acquired:p.result})));
    assert(facts.get(n.opening)?.kind==='claim');
    issued.push(n.opening);
  } else assert(identityProof.every(id=>documents.has(id)));
  // Only a comparison inherits its witness's source. A document check
  // needs its own source and cannot count towards identity.
  assert(unique(issued.map(id=>facts.get(id).source))&&unique(issued.map(id=>facts.get(id).sourceLabel)));
  const materials=new Set(pairs?.map(p=>p.material));
  const available=issued.filter(id=>ordinary(id)&&!materials.has(id));
  for(const o of n.offers) {
    assert(unique(o.requires)&&o.requires.every(id=>available.includes(id))&&
      (pairs?only(o,['id','requires','consent'])&&ordinary(o.consent)&&facts.get(o.consent).source===facts.get(n.opening).source:
        only(o,['id','requires','visibleWith'])&&o.requires.length&&Array.isArray(o.visibleWith)&&!o.visibleWith.length));
    assert(story.receipts?.[o.id]?.steps.length);
    choices.push('offer:'+subject+':'+o.id);
    feedback.push({event:'agreed',target:subject,offer:o.id});
  }
  // Check the union of the declared inputs here. At play time each offer
  // is independent, including offers with no material prerequisite.
  assert(available.every(id=>n.offers.some(o=>o.requires.includes(id)))&&
    checks.every(c=>n.offers.every(o=>o.requires.includes(c.result)===o.requires.includes(c.material))));
  if(pairs) issued.push(...identityProof,...n.offers.map(o=>o.consent));
  assert(unique(issued)&&issued.length===facts.size);

  const exits=new Map();
  for(const l of links) {
    const group=l.from+':'+l.hotspot.id,first=exits.get(group);
    assert(l.requiresVisit===undefined&&l.requiresAny===undefined&&
      (!first||first.u===l.u&&first.v===l.v&&first.hotspot.label===l.hotspot.label));
    exits.set(group,l);
    choices.push('move:'+l.id);
  }
  assert(links.length&&unique(links.map(l=>l.from+':'+l.to))&&
    unique([...exits.values()].map(l=>[l.from,l.u,l.v].join(':')))&&
    [...places.values()].every(p=>p.requiresAny===undefined&&(p.requires===undefined||
      p.requires.length&&p.requires.every(id=>witnesses.has(id)||documents.has(id))))&&
    only(story.choices,choices)&&choices.every(id=>Object.hasOwn(story.choices,id))&&
    story.nodes?.length===feedback.length&&feedback.every(when=>story.nodes.some(node=>sameJSON(node.when,when))));
}

// Only static, item-free worlds. Each fact must have exactly one issuing
// action. Identity comparisons preserve their material's provenance.
export function createFieldResolution(world,ctx) {
  const {assert,only,positive,records,facts,entities,subject,at,checks,present,openedBySubject,
    comparisonRecords,story,links,start}=ctx;
  const {handoff:h,procedures,carriedReturn,localPublication,negotiation:n,fieldwork:work,refusals}=world;
  const unique=ids=>new Set(ids).size===ids.length;
  const complete=ids=>records(ids)&&unique(ids)&&ids.length===facts.size;
  const publicFact=id=>facts.get(id)?.kind==='fact'&&!facts.get(id).identifies;
  const topics=work?.topics??[],issued=topics.flatMap(t=>t.records);
  assert(!world.inventory.length&&!work?.pickups&&topics.every(t=>t.records.length===1&&
    only(t,['id','target','at','kind','records','requires','visibleWith','hideWith'])));
  const recipient=entities.get(subject);
  if(h||procedures) {
    assert(world.identityProof===undefined&&refusals===undefined&&world.identitySources===2);
    for(const e of entities.values()) {
      assert(e.comparisons===undefined||e===recipient);
      if(e.records!==undefined||e.testimony!==undefined) {
        const list=e.kind==='person'?e.testimony:e.records;
        assert(h&&records(list)&&list.length===1&&(e.kind==='person'?e.records:e.testimony)===undefined&&
          (e.kind==='person'?e.id===h.beneficiary:publicFact(list[0])));
        issued.push(...list);
      }
    }
    assert(unique(issued.map(id=>facts.get(id).source)));
    const pairs=recipient.comparisons;
    assert(pairs.length===world.identitySources&&unique(pairs.map(p=>p.material))&&pairs.every(p=>
      only(p,['material','result'])&&issued.includes(p.material)&&!facts.get(p.material).identifies&&
      facts.get(p.result)?.identifies===subject&&facts.get(p.material).source===facts.get(p.result).source));
    issued.push(...pairs.map(p=>p.result));
    if(h) {
      assert(work===undefined&&n===undefined&&only(h,['recipient','beneficiary','attendant','request','reservation','placement','consent','cost'])&&
        h.recipient===subject&&positive(h.cost)&&unique([subject,h.beneficiary,h.attendant])&&
        entities.get(h.attendant)?.kind==='person'&&entities.get(h.beneficiary)?.kind==='person'&&
        entities.get(h.attendant).at===entities.get(h.beneficiary).at&&entities.get(h.attendant).at!==at&&
        pairs.some(p=>entities.get(h.beneficiary).testimony?.includes(p.material))&&
        facts.get(h.request)?.kind==='claim'&&[h.reservation,h.placement,h.consent].every(publicFact)&&
        complete([...issued,h.request,h.reservation,h.placement,h.consent])&&
        facts.get(h.request).source===facts.get(h.consent).source&&
        facts.get(h.reservation).source===facts.get(h.placement).source);
      return handoffProtocol(h,present);
    }
  }

  const [offer]=n.offers;
  let rule;
  if(procedures) {
    rule=createWorldProcedures(procedures,ctx);
    const [procedure]=procedures,options=procedure.options,routes=work.routes;
    assert(only(n,['opening','offers'])&&facts.get(n.opening)?.kind==='claim'&&procedures.length===1&&
      routes.length===options.length&&unique(routes.map(r=>r.entrance))&&start===at&&unique(options.map(o=>o.at))&&
      options.every(o=>o.handler!==subject&&o.at!==at&&o.prepareRequires.length&&
        o.prepareRequires.every(id=>topics.some(t=>t.records.includes(id)))&&
        routes.some(r=>links.get(r.id).from===at&&links.get(r.id).to===o.at))&&
      n.offers.length===options.length&&unique(n.offers.map(o=>o.procedure?.optionId))&&
      n.offers.every(o=>only(o,['id','procedure','consent','requires','visibleWith'])&&rule.validOffer(o)&&
        o.requires.length===2&&o.visibleWith.length===1&&
        o.visibleWith[0]===options.find(x=>x.id===o.procedure.optionId).resultFact&&
        publicFact(o.consent)&&facts.get(o.consent).source===facts.get(n.opening).source)&&
      complete([...issued,n.opening,...rule.results,...n.offers.map(o=>o.consent)]));
    validateCopy(story,procedure,n.offers,ctx);
  } else {
    const effect=carriedReturn??localPublication;
    const comparisonRevision=(s,id)=>comparisonRecords(s).recorded.has(id)?
      1+s.history.findIndex(h=>h.event.type==='compared'&&h.event.variant===id):0;
    const create=carriedReturn?createWorldCarriedReturn:createWorldLocalPublication;
    rule=create(effect,{...ctx,comparison:id=>checks.get(id),comparisonRevision});
    const check=checks.get(effect.compared),[refusal]=refusals??[];
    const final=effect.conflict??effect;
    assert(only(n,['identity','offers','materialChecks'])&&only(n.identity,['at','visibleWith'])&&
      world.identitySources===2&&world.identityProof.length===2&&world.identityProof.every(id=>issued.includes(id))&&
      rule.at===at&&checks.size===1&&check.materials.length===2&&!check.requires.length&&
      check.materials.every(id=>!world.identityProof.includes(id)&&
        topics.some(t=>t.records.includes(id)&&t.hideWith?.includes(refusal?.claim)))&&
      refusals?.length===1&&refusal.target===subject&&refusal.at===at&&refusal.afterIdentity&&refusal.requiresOpened&&
      !refusal.requires.length&&facts.get(refusal.claim).source===subject&&refusal.excludes.includes(final.resultFact)&&
      refusal.excludes.includes(refusal.claim)&&[check,offer,effect,final].every(r=>r.excludes.includes(refusal.claim))&&
      n.offers.length===1&&only(offer,['id','requires','visibleWith','excludes','fieldEffect'])&&
      rule.validOffer(offer)&&offer.requires.length===1&&
      complete([...issued,check.resultFact,refusal.claim,...rule.outputs]));
    if(carriedReturn) assert(rule.refusal===refusal.claim&&rule.validatesRefusal(refusal));
    else assert(effect.arrival?.materialId===effect.materialId&&links.get(effect.arrival.edgeId).from===at);
  }
  const revisionKey=procedures?'procedureRevision':'fieldEffectRevision';
  const current=(s,o)=>procedures?s.position===at&&present(s,subject)&&rule.recorded(s,o.procedure):rule.current(s);
  function consent(s,receipt,event) {
    receipt[revisionKey]=event[revisionKey]=current(s,n.offers.find(o=>o.id===event.offer)).revision;
  }
  function authorized(s,receipt,event) {
    const record=current(s,n.offers.find(o=>o.id===receipt.offerId));
    return record&&record.revision<receipt.revision&&record.revision===receipt[revisionKey]&&record.revision===event[revisionKey];
  }
  function apply(s,next,event,learn,choice) {
    if(procedures) return rule.apply(s,next,choice,event,learn);
    if(carriedReturn) return rule.apply(s,next,event,learn);
    return (choice.verb==='haltPublication'?rule.halt:rule.resolve)(s,next,event,learn);
  }
  function view(s,choices) {
    if(procedures) return {firstEntrance:s.firstEntrance,confrontation:negotiationView(s,choices,story,at,subject,openedBySubject)};
    return s.carriedReturnState?.departure?{carriedDeparture:structuredClone(s.carriedReturnState.departure)}:{};
  }
  return {initial:()=>procedures?{procedureRecords:rule.initial()}:carriedReturn?rule.initial():{localPublicationState:rule.initial()},
    candidates:rule.candidates,current,consent,authorized,apply,view,arrive:rule.arrive,refuse:rule.refuse,depart:rule.depart};
}

function handoffProtocol(h,present) {
  const stages={request:['requested',h.request],reserve:['reserved',h.reservation],
    receive:['received',h.placement],acknowledge:['acknowledged',h.consent]};
  function candidates(s,id,add) {
    if(s.verified!==h.recipient) return;
    const has=id=>s.evidence.includes(id);
    if(id===h.attendant&&has(h.request)) {
      add('reserve',id,{completed:has(h.reservation)});
      if(has(h.reservation)&&present(s,h.beneficiary))
        add('receive',id,{cost:h.cost,confirm:true,completed:has(h.placement)});
    }
    if(id===h.recipient) {
      add('request',id,{completed:has(h.request)});
      if(has(h.placement)) add('acknowledge',id,{completed:has(h.consent)});
      add('return',id,{blocked:'尚无本人核交后的送还依据。'});
    }
  }
  function apply(s,next,event,learn,choice) {
    const [type,fact]=stages[choice.verb];
    event.type=type;
    if(choice.verb==='acknowledge') {
      next.people={...s.people,[h.recipient]:'consented'};
      next.consentReceipt={recipientId:h.recipient,consent:true,offerId:choice.id,evidenceId:h.placement,
        elapsed:next.elapsed,revision:next.revision};
    }
    return learn([fact]);
  }
  return {initial:()=>({}),candidates,apply,view:()=>({})};
}

function validateCopy(story,procedure,offers,{only,assert,text}) {
  const {dispute,opening,offers:labels,copy}=story.negotiation;
  const valid=(row,keys)=>only(row,keys)&&Object.values(row).every(text);
  assert(valid(dispute,['id','label'])&&dispute.id===procedure.id&&valid(opening,['id','label','detail'])&&
    only(story.negotiation,['dispute','opening','offers','copy'])&&only(labels,offers.map(o=>o.id))&&
    offers.every(o=>valid(labels[o.id],['label','detail'])&&story.receipts?.[o.id])&&
    only(copy,['offered','away','agreed','returned','returnReasons','returnedStep'])&&text(copy.returnedStep)&&
    ['offered','away','agreed','returned'].every(phase=>valid(copy[phase],['statusTag','statusPill','headline','guidanceLine']))&&
    valid(copy.returnReasons,['returnAlreadyUsed','returnNotAuthorized','returnTargetUnavailable']));
}
function negotiationView(s,choices,story,at,subject,openedBySubject) {
  const {dispute,opening,offers,copy}=story.negotiation;
  const receipt=s.consentReceipt;
  const phase=s.phase==='complete'?'returned':receipt?'agreed':openedBySubject(s)?'offered':'unopened';
  const stage=phase==='returned'?copy.returned:s.phase!=='explore'?{}:copy[phase==='offered'&&s.position!==at?'away':phase];
  const returned=choices.find(choice=>choice.fieldReturn);
  const code=phase==='returned'?'returnAlreadyUsed':s.position!==at?'returnTargetUnavailable':'returnNotAuthorized';
  return {...stage,version:1,phase,dispute:{...dispute},
    offer:receipt?{...offers[receipt.offerId],id:receipt.offerId}:phase==='offered'?{...opening}:null,
    exchange:receipt?{...structuredClone(story.receipts?.[receipt.offerId]),...receipt}:null,
    returnGate:receipt?{targetId:subject,position:at,actionId:'return:'+subject,cost:0,enabled:returned?.enabled===true,
      disabledReason:returned?.enabled?null:{code,text:copy.returnReasons[code]??'目前无法执行现场送还。'}}:null};
}
