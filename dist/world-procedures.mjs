import {sameJSON} from './v03-engine.mjs';

export function createWorldProcedures(rows,{assert,only,index,key,text,records,positive,facts,entities,subject,
  places,canAttend,openedBySubject}) {
  if(rows===undefined) return null;
  const procedures=index(rows);
  const choices=new Map();
  const publicFact=id=>facts.get(id)?.kind==='fact'&&!facts.get(id).identifies&&!facts.get(id).derivedFrom;
  assert(procedures.size>0);
  for(const [id,rule] of procedures) {
    assert(only(rule,['id','beneficiaries','effectiveFact','options'])&&publicFact(rule.effectiveFact)&&
      Array.isArray(rule.beneficiaries)&&rule.beneficiaries.length>0&&
      new Set(rule.beneficiaries.map(row=>row?.id)).size===rule.beneficiaries.length&&
      rule.beneficiaries.every(row=>only(row,['id','name'])&&key(row.id)&&row.id!==subject&&text(row.name)));
    const options=index(rule.options);
    assert(options.size>0);
    for(const option of options.values()) {
      assert(only(option,['id','at','handler','prepareRequires','preparedFact','resultFact','prepareCost','completeCost'])&&
        places.has(option.at)&&!places.get(option.at).terminal&&entities.get(option.handler)?.kind==='person'&&
        canAttend(option.handler,option.at)&&records(option.prepareRequires)&&option.prepareRequires.every(publicFact)&&
        new Set(option.prepareRequires).size===option.prepareRequires.length&&publicFact(option.preparedFact)&&publicFact(option.resultFact)&&
        positive(option.prepareCost)&&positive(option.completeCost));
    }
    choices.set(id,options);
  }
  const results=[...procedures.values()].flatMap(rule=>[rule.effectiveFact,...rule.options.flatMap(
    option=>[option.preparedFact,option.resultFact])]);
  assert(new Set(results).size===results.length&&[...procedures.values()].every(rule=>
    rule.options.every(option=>option.prepareRequires.every(id=>!results.includes(id)))));
  const has=(s,ids)=>ids.every(id=>s.evidence.includes(id));
  const initial=()=>Object.fromEntries([...procedures.keys()].map(id=>[id,{prepared:{},effective:null}]));
  const params=(rule,option)=>({targetId:option.handler,procedureId:rule.id,optionId:option.id});

  function wasRecorded(s,record,rule,option,type,granted) {
    const entry=s.history[(record?.revision??0)-1];
    const verb=type==='procedure-effective'?'completeProcedure':'prepareProcedure';
    const actionId=[verb,option.handler,rule.id,option.id].join(':');
    return Boolean(entry?.id===actionId&&has(s,granted)&&sameJSON(entry.args,params(rule,option))&&
      sameJSON(entry.event,{type,target:option.handler,at:option.at,procedure:record,facts:granted}));
  }

  function preparation(s,rule,option) {
    const prepared=s.procedureRecords[rule.id].prepared[option.id];
    return prepared&&sameJSON(prepared,{procedureId:rule.id,optionId:option.id,handler:option.handler,at:option.at,
      revision:prepared.revision})&&wasRecorded(s,prepared,rule,option,'procedure-prepared',[option.preparedFact])?
      prepared:null;
  }

  function effectiveRecord(rule,option,prepared,revision) {
    return {...prepared,revision,preparedRevision:prepared.revision,beneficiaries:rule.beneficiaries.map(row=>({...row})),
      basis:{evidenceId:option.resultFact,source:facts.get(option.resultFact).source}};
  }

  function recorded(s,ref) {
    const rule=procedures.get(ref.procedureId), option=choices.get(ref.procedureId)?.get(ref.optionId);
    if(!option||s.verified!==subject||!openedBySubject(s)||!has(s,option.prepareRequires)) return null;
    const effective=s.procedureRecords[rule.id].effective, prepared=preparation(s,rule,option);
    return prepared&&effective?.revision>prepared.revision&&
      sameJSON(effective,effectiveRecord(rule,option,prepared,effective.revision))&&
      wasRecorded(s,effective,rule,option,'procedure-effective',[rule.effectiveFact,option.resultFact])?effective:null;
  }

  function validOffer(offer) {
    const ref=offer.procedure;
    const rule=procedures.get(ref?.procedureId), option=choices.get(ref?.procedureId)?.get(ref?.optionId);
    const prerequisites=offer.requires.filter(id=>results.includes(id));
    if(!ref) return prerequisites.length===0;
    return only(ref,['procedureId','optionId'])&&option&&offer.consent!==undefined&&
      prerequisites.length===2&&prerequisites.includes(rule.effectiveFact)&&prerequisites.includes(option.resultFact);
  }

  function candidates(s,target,add) {
    if(s.verified!==subject||!openedBySubject(s)) return;
    for(const rule of procedures.values()) for(const option of rule.options) {
      if(option.handler!==target||option.at!==s.position) continue;
      const state=s.procedureRecords[rule.id];
      const ready=has(s,option.prepareRequires);
      const shared={procedure:rule,procedureOption:option,parameters:params(rule,option),
        blocked:ready?null:'尚缺办理所需的材料。'};
      const prepared=preparation(s,rule,option);
      add('prepareProcedure',target,{...shared,cost:option.prepareCost,completed:Boolean(prepared)});
      if(prepared) add('completeProcedure',target,{...shared,cost:option.completeCost,confirm:true,
        completed:Boolean(state.effective)});
    }
  }

  function apply(s,next,choice,event,learn) {
    const {procedure:rule,procedureOption:option}=choice;
    const complete=choice.verb==='completeProcedure';
    const current=s.procedureRecords[rule.id];
    const record=complete?effectiveRecord(rule,option,current.prepared[option.id],next.revision):
      {procedureId:rule.id,optionId:option.id,handler:option.handler,at:option.at,revision:next.revision};
    Object.assign(event,{type:complete?'procedure-effective':'procedure-prepared',at:option.at,procedure:record});
    next.procedureRecords={...s.procedureRecords,[rule.id]:complete?{...current,effective:record}:
      {...current,prepared:{...current.prepared,[option.id]:record}}};
    return learn(complete?[rule.effectiveFact,option.resultFact]:[option.preparedFact]);
  }

  return {initial,results,validOffer,candidates,apply,recorded};
}
