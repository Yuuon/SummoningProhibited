import {sameJSON} from './v03-engine.mjs';

export const obligationScopes=['agreement','mistaken-association'];

export function createWorldObligations(rules,{assert,only,key,records,positive,places,entities,facts,subject,openedBySubject}) {
  if(rules===undefined) return null;
  assert(Array.isArray(rules)&&rules.length>0&&rules.every(rule=>only(rule,
    ['relationId','scope','at','target','requires','excludes','requiresOpened','requiresIdentity','resultFact','cost'])&&
    key(rule.relationId)&&obligationScopes.includes(rule.scope)&&places.has(rule.at)&&entities.get(rule.target)?.at===rule.at&&
    records(rule.requires)&&rule.requires.length>0&&rule.requires.every(id=>facts.get(id).kind==='fact')&&
    records(rule.excludes)&&!rule.requires.includes(rule.resultFact)&&!rule.excludes.includes(rule.resultFact)&&
    typeof rule.requiresOpened==='boolean'&&typeof rule.requiresIdentity==='boolean'&&
    (!rule.requiresOpened||rule.requiresIdentity)&&positive(rule.cost)&&facts.get(rule.resultFact)?.kind==='fact'&&
    facts.get(rule.resultFact).source===rule.target&&!facts.get(rule.resultFact).identifies));
  const byRelation=new Map(rules.map(rule=>[rule.relationId,rule]));
  const results=rules.map(rule=>rule.resultFact);
  assert(byRelation.size===rules.length&&new Set(results).size===results.length);

  const initial=()=>Object.fromEntries(rules.map(({relationId})=>[relationId,'active']));
  const argsFor=rule=>({targetId:rule.target,relationId:rule.relationId});

  function candidates(s,target,add,hasPrerequisites) {
    for(const rule of rules) {
      if(rule.at!==s.position||rule.target!==target||rule.excludes.some(id=>s.evidence.includes(id))||
        rule.requiresIdentity&&s.verified!==subject||rule.requiresOpened&&!openedBySubject(s)) continue;
      const status=s.obligations[rule.relationId];
      const ready=status==='active'&&!s.evidence.includes(rule.resultFact)&&hasPrerequisites(s,rule.requires);
      add('releaseObligation',target,{variant:rule.relationId,obligation:rule,parameters:argsFor(rule),cost:rule.cost,
        completed:status==='released',blocked:ready?null:'尚缺现场解除所需的材料或依据。'});
    }
  }

  function apply(next,rule,event) {
    next.obligations={...next.obligations,[rule.relationId]:'released'};
    Object.assign(event,{type:'obligation-released',relationId:rule.relationId,scope:rule.scope,
      at:rule.at,materials:[...rule.requires],revision:next.revision});
  }

  function released(s,relationId) {
    const rule=byRelation.get(relationId);
    return !!rule&&s.obligations[relationId]==='released'&&s.evidence.includes(rule.resultFact)&&
      s.history.some(({event,args},i)=>event.type==='obligation-released'&&event.revision===i+1&&
        event.relationId===relationId&&event.scope===rule.scope&&event.at===rule.at&&event.target===rule.target&&
        sameJSON(event.materials,rule.requires)&&sameJSON(args,argsFor(rule))&&event.facts?.includes(rule.resultFact));
  }

  return {byRelation,results,initial,candidates,apply,released};
}
