// Small declarative vocabulary: content does not receive game-state mutations or callbacks.
export const hotspot=(id,label,description,kind,u,v,actions,mode='visible',liveOnly=false)=>
  ({id,label,description,kind,u,v,actions,mode,liveOnly});
export const collect=(id,label,cost,evidence,options={})=>
  ({op:'collect',id,label,cost,evidence,...options});
export const travel=(to,cost,options={})=>({op:'travel',id:'go-'+to,to,cost,...options});
export const finish=(id,label,cost,detail,summary,notice,options={})=>
  ({op:'finish',id,label,cost,detail,summary,notice,requires:{identity:true},...options});

const nonempty=x=>typeof x==='string'&&x.length>0;
const int=(x,lo,hi)=>Number.isSafeInteger(x)&&x>=lo&&x<=hi;
const owns=(o,k)=>Object.hasOwn(o??{},k);
const allowed=(o,keys)=>Object.keys(o).every(k=>keys.includes(k));
const invariant=(condition,msg)=>{if(!condition)throw new TypeError(msg);};

export function validateCase(c,items) {
  invariant(owns(c.places,c.start)&&owns(c.people,c.truth),'Missing initial area or true person');
  for(const [id,p] of Object.entries(c.places)) invariant(nonempty(p.name)&&nonempty(p.description)&&
    (p.image===undefined||/^[a-z0-9][a-z0-9._-]*\.(svg|png|webp)$/i.test(p.image)),'Invalid area or image: '+id);
  invariant(Array.isArray(c.proof),'Missing identity proof list');
  if(c.identityRule) {
    const facts=c.proof.map(id=>c.evidence[id]);
    invariant(facts.every(e=>e?.kind==='fact'&&owns(c.sources,e.source)),'Identity proof must be an attributed fact');
    invariant(int(c.identityRule.minSources,1,new Set(facts.map(e=>e.source)).size)
      &&nonempty(c.identityRule.insufficient),'Impossible or incomplete identity rule');
  }
  for(const [id,e] of Object.entries(c.evidence)) {
    invariant(nonempty(e.text)&&nonempty(e.title)&&['fact','claim'].includes(e.kind),'Invalid evidence '+id);
    if(e.source!==undefined) invariant(owns(c.sources,e.source),'Unknown source in '+id);
  }
  const authoredAreas=new Set([...Object.keys(c.actions??{}),...Object.keys(c.hotspots??{})]);
  for(const area of authoredAreas) {
    invariant(owns(c.places,area),'Invalid authored area '+area);
    const actions=c.actions?.[area]??[];
    const ids=new Set(), targets=new Set();
    for(const a of actions) {
      invariant(nonempty(a.id)&&!ids.has(a.id)&&int(a.cost,0,29),'Invalid cost or duplicate action: '+area+'/'+a.id);
      ids.add(a.id);
      const requires=a.requires??{};
      const deltas=a.deltas??{};
      for(const guard of [requires,a.visibleIf??{}]) invariant(allowed(guard,['identity','items','evidence'])&&
        (guard.identity===undefined||guard.identity===true)&&
        (guard.items===undefined||(Array.isArray(guard.items)&&guard.items.every(id=>owns(items,id))))&&
        (guard.evidence===undefined||(Array.isArray(guard.evidence)&&guard.evidence.every(id=>owns(c.evidence,id)))),
        'Unknown or invalid prerequisite: '+a.id);
      invariant(allowed(deltas,['relation','exposure'])&&(deltas.relation===undefined||int(deltas.relation,-50,50))&&
        (deltas.exposure===undefined||int(deltas.exposure,0,200)),'Invalid score consequence: '+a.id);
      const common=['op','id','label','cost','requires','visibleIf','hideWhenLocked'];
      invariant(a.hideWhenLocked===undefined||typeof a.hideWhenLocked==='boolean','Invalid visibility: '+a.id);
      if(a.op==='collect') {
        invariant(allowed(a,[...common,'evidence','group','itemId','target'])&&nonempty(a.label)&&owns(c.evidence,a.evidence)&&
          ['inspect','talk','item'].includes(a.group??'inspect')&&
          ((a.group!=='item'&&a.itemId===undefined)||(a.group==='item'&&owns(items,a.itemId))),
          'Invalid clue action: '+a.id);
      } else if(a.op==='travel') {
        invariant(allowed(a,[...common,'to','detail','notice','map'])&&owns(c.places,a.to)&&a.to!==area&&(a.label===undefined||nonempty(a.label))&&
          (a.map===undefined||typeof a.map==='boolean'),'Invalid destination: '+a.id);
      } else if(a.op==='finish') {
        invariant(allowed(a,[...common,'detail','summary','notice','optimal','deltas','rewards'])&&requires.identity===true&&[a.label,a.detail,a.summary,a.notice].every(nonempty)&&
          (a.optimal===undefined||typeof a.optimal==='boolean')&&
          (a.rewards===undefined||(Array.isArray(a.rewards)&&new Set(a.rewards).size===a.rewards.length&&
            a.rewards.every(id=>owns(items,id)))),'Invalid or unguarded ending: '+a.id);
      } else invariant(false,'Unknown action operation: '+a.op);
    }
    const hotspotIds=new Set();
    for(const h of c.hotspots?.[area]??[]) {
      invariant(nonempty(h.id)&&!hotspotIds.has(h.id)&&nonempty(h.label)&&nonempty(h.description)&&
        [h.u,h.v].every(n=>Number.isFinite(n)&&n>=0&&n<=1)&&['visible','hidden','tool'].includes(h.mode)&&
        [null,'official','worker','clerk','guard','door','notice','book','folder','plinth','crate'].includes(h.kind)&&
        (h.liveOnly===undefined||typeof h.liveOnly==='boolean')&&
        Array.isArray(h.actions)&&h.actions.length>0&&h.actions.every(id=>ids.has(id)),
        'Invalid hotspot or unbound action: '+area+'/'+h.id);
      hotspotIds.add(h.id);
      h.actions.forEach(id=>targets.add(id));
    }
    invariant(actions.every(a=>targets.has(a.id)),'Action missing a scene hotspot: '+area);
  }
}

export const meets=(s,r={})=>(!r.identity||!!s.identity)&&
  (r.items??[]).every(id=>s.items.includes(id))&&(r.evidence??[]).every(id=>s.evidence.includes(id));

export function missingRequirements(s,r={},c=null,items={}) {
  const missing=[];
  if(r.identity&&!s.identity) missing.push('需先确认被召唤者身份');
  const needItems=(r.items??[]).filter(id=>!s.items.includes(id));
  if(needItems.length) missing.push('需携带'+needItems.map(id=>items[id]?.name??id).join('、'));
  const needEvidence=(r.evidence??[]).filter(id=>!s.evidence.includes(id));
  if(needEvidence.length) missing.push('需先取得：'+needEvidence.map(id=>c?.evidence?.[id]?.title??id).join('、'));
  return missing;
}

export function availableAt(s,c) {
  return (c.actions?.[s.area]??[]).flatMap(a=>{
    if(!meets(s,a.visibleIf)||(a.op==='finish'&&!s.identity)) return [];
    const ready=meets(s,a.requires);
    return ready||!a.hideWhenLocked?[{...a,ready}]:[];
  });
}
