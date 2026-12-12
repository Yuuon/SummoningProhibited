import {sameJSON} from './v03-engine.mjs';

export const obligationScopes=['agreement','mistaken-association'];

export function createWorldObligations(rules,{assert,only,key,records,positive,places,entities,facts,subject,openedBySubject,fieldOrigins}) {
  if(rules===undefined) return null;
  assert(Array.isArray(rules)&&rules.length>0&&rules.every(rule=>only(rule,
    ['relationId','scope','at','target','requires','excludes','requiresOpened','requiresIdentity','resultFact','cost','contractSettlement'])&&
    key(rule.relationId)&&obligationScopes.includes(rule.scope)&&places.has(rule.at)&&entities.get(rule.target)?.at===rule.at&&
    records(rule.requires)&&rule.requires.length>0&&rule.requires.every(id=>facts.get(id).kind==='fact')&&
    records(rule.excludes)&&!rule.requires.includes(rule.resultFact)&&!rule.excludes.includes(rule.resultFact)&&
    typeof rule.requiresOpened==='boolean'&&typeof rule.requiresIdentity==='boolean'&&
    (!rule.requiresOpened||rule.requiresIdentity)&&positive(rule.cost)&&facts.get(rule.resultFact)?.kind==='fact'&&
    facts.get(rule.resultFact).source===rule.target&&!facts.get(rule.resultFact).identifies));
  const byRelation=new Map(rules.map(rule=>[rule.relationId,rule]));
  const results=rules.flatMap(rule=>rule.contractSettlement?[rule.resultFact,rule.contractSettlement.resultFact]:[rule.resultFact]);
  assert(byRelation.size===rules.length&&new Set(results).size===results.length);
  const originActions=new Set();
  for(const rule of rules) {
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
  const initialReceipts=()=>originActions.size?{contractReceipts:{}}:{};
  const argsFor=rule=>({targetId:rule.target,relationId:rule.relationId});
  const verbFor=mode=>mode==='settled'?'settleObligation':'releaseObligation';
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
          (rule.contractSettlement?basis(s,rule,mode):hasPrerequisites(s,rule.requires));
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

  function consentBasis(s,offer) {
    const rule=byRelation.get(offer.obligation), mode=offer.obligationOutcome;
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
    return !!matched&&consent.revision>matched.obligationRevision&&
      Object.entries(matched).every(([key,value])=>consent[key]===value&&event?.[key]===value);
  }
  function validOffer(offer) {
    const chosen=byRelation.get(offer.obligation);
    if(offer.obligation!==undefined&&!chosen) return false;
    if(chosen?.contractSettlement) {
      const {obligationOutcome:mode}=offer;
      if(mode!=='settled'&&mode!=='released'||!offer.requires.includes(stepFor(chosen,mode).resultFact)) return false;
    } else if(offer.obligationOutcome!==undefined) return false;
    return rules.every(rule=>{
      if(!rule.contractSettlement) return !offer.requires.includes(rule.resultFact)||offer.obligation===rule.relationId;
      return (!offer.requires.includes(rule.resultFact)||rule===chosen&&offer.obligationOutcome==='released')&&
        (!offer.requires.includes(rule.contractSettlement.resultFact)||rule===chosen&&offer.obligationOutcome==='settled');
    });
  }

  return {byRelation,results,originActions,initial,initialReceipts,candidates,apply,validOffer,consentBasis,authorized,
    ready:(s,offer)=>offer.obligationOutcome?!!consentBasis(s,offer):released(s,offer.obligation)};
}
