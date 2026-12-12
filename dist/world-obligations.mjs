import {sameJSON} from './v03-engine.mjs';

export const obligationScopes=['agreement','mistaken-association'];

export function createWorldObligations(rules,{assert,only,key,records,positive,places,entities,facts,subject,openedBySubject,
  fieldOrigins,materialChecks,comparisonRevision,releaseInput}) {
  if(rules===undefined) return null;
  assert(Array.isArray(rules)&&rules.length>0&&rules.every(rule=>only(rule,
    ['relationId','scope','at','target','requires','excludes','requiresOpened','requiresIdentity','resultFact','cost','contractSettlement',
      'initialBinding','verifiedBy'])&&
    key(rule.relationId)&&obligationScopes.includes(rule.scope)&&places.has(rule.at)&&entities.get(rule.target)?.at===rule.at&&
    records(rule.requires)&&rule.requires.every(id=>facts.get(id).kind==='fact')&&
    (rule.initialBinding===undefined?rule.requires.length>0&&rule.verifiedBy===undefined:
      rule.initialBinding===true&&rule.scope==='mistaken-association'&&rule.target!==subject&&
      entities.get(rule.target).kind==='object'&&!rule.requires.length&&!rule.requiresOpened&&!rule.requiresIdentity&&
      !rule.contractSettlement&&rule.cost===1&&key(rule.verifiedBy)&&!facts.get(rule.resultFact)?.derivedFrom)&&
    records(rule.excludes)&&!rule.requires.includes(rule.resultFact)&&!rule.excludes.includes(rule.resultFact)&&
    typeof rule.requiresOpened==='boolean'&&typeof rule.requiresIdentity==='boolean'&&
    (!rule.requiresOpened||rule.requiresIdentity)&&positive(rule.cost)&&facts.get(rule.resultFact)?.kind==='fact'&&
    facts.get(rule.resultFact).source===rule.target&&!facts.get(rule.resultFact).identifies));
  const byRelation=new Map(rules.map(rule=>[rule.relationId,rule]));
  const results=rules.flatMap(rule=>rule.contractSettlement?[rule.resultFact,rule.contractSettlement.resultFact]:[rule.resultFact]);
  assert(byRelation.size===rules.length&&new Set(results).size===results.length);
  const originActions=new Set(), verifications=new Map();
  for(const rule of rules) {
    if(rule.initialBinding) {
      const checks=materialChecks?.filter(check=>check.materials.includes(rule.resultFact));
      assert(checks?.length===1&&!verifications.has(rule.verifiedBy));
      const [check]=checks;
      assert(check.resultFact===rule.verifiedBy&&check.target===subject&&check.requiresOpened&&
        check.materials.length===2&&check.materials[0]===rule.resultFact&&!check.requires.length);
      const fact=check.materials[1], sources=[...fieldOrigins].filter(([,origin])=>origin.facts.includes(fact));
      assert(sources.length===1);
      const [[actionId,origin]]=sources;
      assert(origin.kind==='read'&&origin.target!==rule.target&&origin.target!==subject&&
        entities.get(origin.target)?.at===origin.at&&facts.get(fact)?.source===origin.target&&!results.includes(fact));
      originActions.add(actionId);
      verifications.set(rule.verifiedBy,{rule,check,independent:{actionId,fact,at:origin.at,target:origin.target}});
    }
    const settlement=rule.contractSettlement;
    if(settlement===undefined) continue;
    assert(only(settlement,['sourceAction','releaseAction','contract','benefit','shortfall','excludes','resultFact','cost'])&&
      key(settlement.sourceAction)&&key(settlement.releaseAction)&&settlement.sourceAction!==settlement.releaseAction&&
      rule.scope==='agreement'&&rule.target===subject&&rule.requiresIdentity&&rule.requiresOpened&&positive(settlement.cost)&&
      records(settlement.excludes)&&!settlement.excludes.includes(settlement.resultFact)&&
      facts.get(settlement.resultFact)?.kind==='fact'&&facts.get(settlement.resultFact).source===subject&&
      !facts.get(settlement.resultFact).identifies);
    const declared=[settlement.contract,settlement.benefit,settlement.shortfall];
    assert(declared.every(origin=>only(origin,['actionId','fact','target','at']))&&
      new Set(declared.map(origin=>origin.fact)).size===3&&
      new Set(declared.map(origin=>origin.actionId)).size===3);
    const [contract,benefit,shortfall]=declared.map(origin=>{
      const action=fieldOrigins?.get(origin.actionId), fact=facts.get(origin.fact);
      assert(action?.kind==='read'&&action.target===origin.target&&action.at===origin.at&&action.facts.includes(origin.fact)&&
        !action.requiresOpened&&!action.requiresIdentity&&fact?.kind==='fact'&&fact.source===origin.target&&
        !fact.derivedFrom&&!results.includes(origin.fact));
      originActions.add(origin.actionId);
      return action;
    });
    assert(!contract.requires.length&&benefit.requires.includes(settlement.contract.fact)&&shortfall.requires.includes(settlement.contract.fact)&&
      benefit.hideWith.includes(settlement.shortfall.fact)&&shortfall.hideWith.includes(settlement.benefit.fact)&&
      sameJSON(rule.requires,[settlement.shortfall.fact]));
  }

  const initial=()=>Object.fromEntries(rules.map(({relationId})=>[relationId,'active']));
  const initialReceipts=()=>rules.some(rule=>rule.contractSettlement)?{contractReceipts:{}}:{};
  const argsFor=rule=>({targetId:rule.target,relationId:rule.relationId});
  const verbFor=mode=>mode==='settled'?'settleObligation':'releaseObligation';
  const releaseId=rule=>[verbFor('released'),rule.target,rule.relationId].join(':');
  // A handoff can cite one mistaken association released on independent field evidence.
  let handoffRelease, prerequisite;
  if(releaseInput!==undefined) {
    const [rule]=rules;
    assert(fieldOrigins&&rules.length===1&&rule.scope==='mistaken-association'&&rule.resultFact===releaseInput&&
      !rule.initialBinding&&!rule.contractSettlement&&!rule.requiresIdentity&&rule.requires.length===1&&
      entities.get(rule.target).kind==='object'&&!facts.get(releaseInput).derivedFrom);
    const [fact]=rule.requires, origins=[...fieldOrigins].filter(([,origin])=>origin.facts.includes(fact));
    assert(origins.length===1);
    const [[actionId,origin]]=origins;
    assert(origin.kind==='read'&&origin.target!==rule.target&&entities.get(origin.target)?.at===origin.at&&
      facts.get(fact).source===origin.target&&!facts.get(fact).derivedFrom&&!facts.get(fact).identifies);
    originActions.add(actionId);
    prerequisite={actionId,fact,at:origin.at,target:origin.target};
    handoffRelease={actionId:releaseId(rule),relationId:rule.relationId,at:rule.at,target:rule.target,prerequisite,
      revision(s) {
        const prior=investigatedAt(s,prerequisite), revision=releaseRevision(s,rule);
        return prior&&prior<revision&&allowed(s,rule,rule)&&s.evidence.includes(fact)?revision:0;
      }};
  }
  function stepFor(rule,mode) {
    return mode==='settled'?rule.contractSettlement:rule;
  }

  function investigatedAt(s,origin) {
    const source=fieldOrigins.get(origin.actionId);
    return 1+s.history.findIndex(({id,args,event})=>id===origin.actionId&&args.targetId===origin.target&&
      event.type==='researched'&&event.variant===source.variant&&event.target===origin.target&&event.at===origin.at&&
      event.facts?.includes(origin.fact));
  }
  function basis(s,rule,mode) {
    const {contract,benefit,shortfall}=rule.contractSettlement;
    const verification=mode==='settled'?benefit:shortfall;
    const contractRevision=investigatedAt(s,contract), verificationRevision=investigatedAt(s,verification);
    return contractRevision>0&&verificationRevision>contractRevision&&
      s.evidence.includes(contract.fact)&&s.evidence.includes(verification.fact)?{contractRevision,verificationRevision}:null;
  }
  const allowed=(s,rule,step)=>!step.excludes.some(id=>s.evidence.includes(id))&&
    (!rule.requiresIdentity||s.verified===subject)&&(!rule.requiresOpened||openedBySubject(s));
  function candidates(s,target,add,hasPrerequisites) {
    for(const rule of rules) {
      if(rule.at!==s.position||rule.target!==target) continue;
      for(const mode of rule.contractSettlement?['released','settled']:['released']) {
        const step=stepFor(rule,mode);
        if(!allowed(s,rule,step)) continue;
        const status=s.obligations[rule.relationId];
        const ready=status==='active'&&!s.evidence.includes(step.resultFact)&&
          (rule.contractSettlement?basis(s,rule,mode):hasPrerequisites(s,rule.requires)&&
            (!prerequisite||investigatedAt(s,prerequisite)>0));
        add(verbFor(mode),target,{variant:rule.relationId,obligation:rule,parameters:argsFor(rule),cost:step.cost,
          completed:status===mode,blocked:ready?null:mode==='settled'?'尚缺核验合同及可兑现部分的记录。':'尚缺现场解除所需的材料或依据。'});
      }
    }
  }

  function eventFor(rule,mode,revision) {
    return {type:mode==='settled'?'obligation-settled':'obligation-released',relationId:rule.relationId,scope:rule.scope,at:rule.at,
      materials:mode==='settled'?[rule.contractSettlement.benefit.fact]:[...rule.requires],revision};
  }
  function receiptFor(rule,mode,revision,inputs) {
    const {relationId,target,at,contractSettlement}=rule;
    return {relationId,target,at,mode,received:mode==='settled',revision,
      sourceAction:mode==='settled'?contractSettlement.sourceAction:contractSettlement.releaseAction,
      resultFact:stepFor(rule,mode).resultFact,...inputs};
  }
  function apply(s,next,rule,event,verb) {
    const mode=verb==='settleObligation'?'settled':'released';
    next.obligations={...next.obligations,[rule.relationId]:mode};
    Object.assign(event,eventFor(rule,mode,next.revision));
    if(rule.contractSettlement) {
      const receipt=receiptFor(rule,mode,next.revision,basis(s,rule,mode));
      next.contractReceipts={...s.contractReceipts,[rule.relationId]:receipt};
      event.contractReceipt=receipt;
    }
    return stepFor(rule,mode).resultFact;
  }

  function released(s,relationId) {
    const rule=byRelation.get(relationId);
    return !!rule&&s.obligations[relationId]==='released'&&s.evidence.includes(rule.resultFact)&&
      s.history.some(({event,args},i)=>event.type==='obligation-released'&&event.revision===i+1&&
        event.relationId===relationId&&event.scope===rule.scope&&event.at===rule.at&&event.target===rule.target&&
        sameJSON(event.materials,rule.requires)&&sameJSON(args,argsFor(rule))&&event.facts?.includes(rule.resultFact));
  }

  function releaseRevision(s,rule) {
    if(s.obligations[rule.relationId]!=='released'||!s.evidence.includes(rule.resultFact)) return 0;
    return s.history.findIndex(({id,args,event},i)=>id===releaseId(rule)&&sameJSON(args,argsFor(rule))&&
      sameJSON(event,{...eventFor(rule,'released',i+1),target:rule.target,facts:[rule.resultFact]}))+1;
  }

  // A pre-existing mistaken association can be removed before meeting the subject.
  // The release event itself is the receipt. Both it and the other field record must precede comparison.
  function comparisonBasis(s,result) {
    const verification=verifications.get(result);
    if(!verification) return null;
    const {rule,check,independent}=verification;
    if(s.position!==check.at||s.verified!==subject||!openedBySubject(s)||!allowed(s,rule,rule)||
      !s.evidence.includes(independent.fact)) return null;
    const obligationRevision=releaseRevision(s,rule);
    const materialRevision=investigatedAt(s,independent);
    return obligationRevision&&materialRevision?{obligationRelationId:rule.relationId,obligationRevision,materialRevision}:null;
  }

  function consentBasis(s,offer) {
    const rule=byRelation.get(offer.obligation), mode=offer.obligationOutcome;
    if(rule.initialBinding) {
      const inputs=comparisonBasis(s,rule.verifiedBy), revision=comparisonRevision(s,rule.verifiedBy);
      if(!inputs||inputs.obligationRevision>=revision||inputs.materialRevision>=revision) return null;
      const entry=s.history[revision-1];
      return entry.id===['compare',subject,rule.verifiedBy].join(':')&&
        Object.entries(inputs).every(([name,value])=>entry.event[name]===value)?
        {...inputs,obligationOutcome:mode,comparisonRevision:revision}:null;
    }
    const receipt=s.contractReceipts?.[offer.obligation];
    if(!receipt||s.obligations[offer.obligation]!==mode) return null;
    const step=stepFor(rule,mode), inputs=basis(s,rule,mode), entry=s.history[receipt.revision-1];
    return allowed(s,rule,step)&&inputs&&inputs.verificationRevision<receipt.revision&&s.evidence.includes(step.resultFact)&&
      sameJSON(receipt,receiptFor(rule,mode,receipt.revision,inputs))&&
      entry?.id===[verbFor(mode),rule.target,rule.relationId].join(':')&&sameJSON(entry.args,argsFor(rule))&&
      sameJSON(entry.event,{...eventFor(rule,mode,receipt.revision),target:rule.target,contractReceipt:receipt,facts:[step.resultFact]})?
      {obligationRelationId:rule.relationId,obligationOutcome:mode,obligationAt:rule.at,obligationRevision:receipt.revision}:null;
  }
  function authorized(s,offer,consent,event) {
    const matched=consentBasis(s,offer);
    return !!matched&&consent.revision>(matched.comparisonRevision??matched.obligationRevision)&&
      (!matched.comparisonRevision||event?.type==='agreed'&&event.target===subject&&event.offer===offer.id)&&
      Object.entries(matched).every(([key,value])=>consent[key]===value&&event?.[key]===value);
  }
  function validOffer(offer) {
    const chosen=byRelation.get(offer.obligation);
    if(offer.obligation!==undefined&&!chosen) return false;
    if(chosen?.initialBinding) {
      if(offer.obligationOutcome!=='released'||!sameJSON(offer.requires,[chosen.verifiedBy])) return false;
    } else if(chosen?.contractSettlement) {
      const {obligationOutcome:mode}=offer;
      if(mode!=='settled'&&mode!=='released'||!offer.requires.includes(stepFor(chosen,mode).resultFact)) return false;
    } else if(offer.obligationOutcome!==undefined) return false;
    return rules.every(rule=>{
      if(rule.initialBinding) return rule===chosen;
      if(!rule.contractSettlement) return !offer.requires.includes(rule.resultFact)||offer.obligation===rule.relationId;
      return (!offer.requires.includes(rule.resultFact)||rule===chosen&&offer.obligationOutcome==='released')&&
        (!offer.requires.includes(rule.contractSettlement.resultFact)||rule===chosen&&offer.obligationOutcome==='settled');
    });
  }

  return {byRelation,results,originActions,handoffRelease,initial,initialReceipts,candidates,apply,validOffer,consentBasis,authorized,
    comparisonBasis,canCompare:(s,result)=>!verifications.has(result)||!!comparisonBasis(s,result),
    ready:(s,offer)=>offer.obligationOutcome?!!consentBasis(s,offer):released(s,offer.obligation)};
}
