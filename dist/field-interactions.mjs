// Interactions can write case-local flags only. Evidence, identity, agreements and
// departures always go through the owning world action and its original checks.
const verbs = new Map([['survey','object'],['inquire','person'],['attempt','person']]);
export const eventTypes={survey:'surveyed',inquire:'inquired',attempt:'attempted'};
const list = (xs,valid) => Array.isArray(xs) && new Set(xs).size===xs.length && xs.every(valid);
const pending = id => 'pending-'+id;
const supplemented = id => 'supplemented-'+id;
const custom = name => typeof name==='string'&&!/^(pending|supplemented)-/.test(name);

export function createFieldInteractions(config,{assert,only,key,entities,places,facts,items,topics,canAttend}) {
  const people = [...entities.values()].filter(e=>e.kind==='person');
  const data = config===undefined ? {flags:[],actions:[]} : config;
  assert(only(data,['flags','actions','topics']) && list(data.flags,name=>key(name)&&custom(name)) && Array.isArray(data.actions));
  const writable = new Set(data.flags);
  const known = new Set([...writable,...people.flatMap(e=>[pending(e.id),supplemented(e.id)])]);
  const validFlags = names => list(names,id=>known.has(id));
  function validCondition(c) {
    return only(c,['items','flags','without','facts','anyFacts','excludes','selected','verified']) &&
      !Object.values(c).includes(null) &&
      (c.anyFacts===undefined || list(c.anyFacts,id=>facts.has(id))&&c.anyFacts.length>0) &&
      list(c.items??[],id=>items.has(id)) && validFlags(c.flags??[]) && validFlags(c.without??[]) &&
      list(c.facts??[],id=>facts.has(id)) && list(c.excludes??[],id=>facts.has(id)) &&
      (c.selected===undefined || entities.get(c.selected)?.kind==='person') &&
      (c.verified===undefined || typeof c.verified==='boolean');
  }
  const holds = (s,c={}) => (c.items??[]).every(id=>Object.hasOwn(s.inventory,id)&&
    (s.inventory[id]===null||s.inventory[id]>0)) && (c.flags??[]).every(id=>s.flags?.includes(id)) &&
    !(c.without??[]).some(id=>s.flags?.includes(id)) &&
    (!c.anyFacts||c.anyFacts.some(id=>s.evidence.includes(id))) &&
    (c.facts??[]).every(id=>s.evidence.includes(id)) && !(c.excludes??[]).some(id=>s.evidence.includes(id)) &&
    (c.selected===undefined || s.selected===c.selected) &&
    (c.verified===undefined || Boolean(s.verified)===c.verified);
  const validEffects = row => row.set!==null && row.clear!==null && list(row.set??[],id=>writable.has(id)) &&
    list(row.clear??[],id=>writable.has(id)&&!row.set?.includes(id));
  const validGuards = row => row.visibleWhen!==null && row.requires!==null && validCondition(row.visibleWhen??{}) && validCondition(row.requires??{});
  const gates = new Map();
  // An overlay may narrow an existing topic or record flags alongside its facts.
  // It cannot make a hidden, already-read or protected topic executable.
  assert(data.topics===undefined || Array.isArray(data.topics));
  for(const row of data.topics??[]) {
    assert(only(row,['id','visibleWhen','requires','set','clear']) && topics.some(t=>t.id===row.id) &&
      !gates.has(row.id) && validGuards(row) && validEffects(row));
    gates.set(row.id,row);
  }
  const rules = new Map();
  for(const action of data.actions) {
    assert(only(action,['id','verb','target','at','visibleWhen','requires','outcomes']) &&
      key(action.id) && custom(action.id) && !rules.has(action.id) && verbs.has(action.verb) &&
      entities.get(action.target)?.kind===verbs.get(action.verb) &&
      places.has(action.at) && canAttend(action.target,action.at) && validGuards(action) &&
      Array.isArray(action.outcomes) && action.outcomes.length>0);
    const seen=new Set();
    for(const [i,row] of action.outcomes.entries()) {
      assert(only(row,['id','when','cost','set','clear']) && key(row.id) && !seen.has(row.id) &&
        Number.isSafeInteger(row.cost) && row.cost>0 && validEffects(row) &&
        (i===action.outcomes.length-1 ? row.when===undefined :
          validCondition(row.when) && Object.keys(row.when).length>0));
      seen.add(row.id);
    }
    rules.set(action.id,action);
  }
  // A system attempt is a real paid visit, never an identity receipt. Reuse
  // that one unit only for this person's later legal check at the same site.
  // The evidence view exposes the identity capability, never whom it identifies.
  const materials=[...facts.values()].filter(f=>f.identifies).map(f=>f.id);
  for(const person of people) {
    const target=person.id, flag=pending(target);
    const partial=supplemented(target);
    const supplement={id:'partial',cost:1,set:[flag,partial]};
    rules.set(flag,{id:flag,verb:'attempt',target,system:true,
      visibleWhen:{selected:target,verified:false,without:[flag]},
      outcomes:[...(materials.length?[{...supplement,when:{anyFacts:materials}}]:[]),
        {id:'unverified',cost:1,set:[flag]}]});
    if(materials.length) rules.set(partial,{id:partial,verb:'attempt',target,system:true,
      visibleWhen:{selected:target,verified:false,flags:[flag],without:[partial],anyFacts:materials},
      label:'补充材料再核实',outcomes:[supplement]});
  }
  function apply(next,row) {
    if(!row?.set?.length&&!row?.clear?.length) return;
    next.flags=[...new Set([...(next.flags??[]),...(row.set??[])])].filter(f=>!row.clear?.includes(f));
  }
  const unresolved=s=>!s.verified&&s.selected&&s.flags?.includes(pending(s.selected))&&
    s.history.some(({event})=>event.type==='attempted'&&event.target===s.selected&&event.variant===pending(s.selected));
  function followUp(s,id) {
    return s.selected===id && s.flags?.includes(pending(id)) && s.history.some(({event})=>
      event.type==='attempted'&&event.target===id&&event.at===s.position&&[pending(id),supplemented(id)].includes(event.variant));
  }
  function candidates(s,entity,add,atSite) {
    for(const rule of rules.values()) {
      if(rule.target!==entity.id || !holds(s,rule.visibleWhen)) continue;
      if(rule.system ? (atSite?.enabled||atSite?.disabledReason?.code==='alreadyDone') : rule.at!==s.position) continue;
      if(rule.verb==='attempt' && s.selected!==rule.target) continue;
      const outcome=rule.outcomes.find(row=>holds(s,row.when));
      // Review uses the order of actual visits. Never project a prospective
      // outcome name into the public action, button ID or keyboard focus.
      const visits=s.history.filter(({event})=>event.target===rule.target&&event.variant===rule.id&&
        event.type===eventTypes[rule.verb]);
      const prior=visits.findIndex(({event})=>event.outcome===outcome.id);
      add(rule.verb,rule.target,{label:rule.label,variant:rule.id,interaction:outcome,cost:outcome.cost,
        visit:prior<0?visits.length:prior,completed:prior>=0,
        blocked:holds(s,rule.requires)?null:'现场条件不足。'});
    }
  }
  return {candidates,unresolved,followUp,validFlags,validCondition,apply,holds,gates};
}
