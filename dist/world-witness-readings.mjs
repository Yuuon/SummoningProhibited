const unique=values=>new Set(values).size===values.length;
const property=value=>typeof value==='string'&&/^[a-z][a-z0-9.-]*$/.test(value);

export function createWorldWitnessReadings(config,{only,key,positive,entities,facts,items,places,
  canAttend,present,subject,openedBySubject,deviceTests,origin}) {
  if(config===undefined) return null;
  const fail=path=>{throw new TypeError('/world/witnessReadings'+path+'：缺少有效的核阅对象、出处或凭据。');};
  if(!Array.isArray(config)||!config.length||!unique(config.map(rule=>rule?.id))) fail('');
  const tests=new Map();
  const outputs=[];
  const priorResults=new Map();
  const variantKey=(rule,variant)=>rule.id+'-'+variant.id;
  const rules=config.map((rule,i)=>{
    const path='/'+i;
    if(!only(rule,['id','at','reader','testId','visibleWith','requiresIdentity','requiresOpened','resultFact','resultSource',
      'cost','alternatives'])||!key(rule.id)||!places.has(rule.at)||!canAttend(rule.reader,rule.at)||
      entities.get(rule.reader)?.kind!=='person'||!key(rule.resultSource)||
      ![rule.requiresIdentity,rule.requiresOpened].every(v=>v===undefined||v===true)||
      (rule.requiresIdentity&&rule.reader!==subject)||(rule.requiresOpened&&!rule.requiresIdentity)||
      (rule.visibleWith!==undefined&&(!Array.isArray(rule.visibleWith)||!rule.visibleWith.every(id=>facts.has(id)))))
      fail(path);
    const test=rule.testId===undefined?null:deviceTests?.tests.get(rule.testId);
    if(rule.testId!==undefined) {
      if(!test?.recheck||test.at!==rule.at||test.target===rule.reader||
        !test.recheck.witnesses.includes(rule.reader)||tests.has(test.id)||
        rule.cost!==undefined||rule.requiresIdentity||rule.visibleWith!==undefined||rule.resultFact!==undefined||
        rule.resultSource!==rule.reader) fail(path+'/testId');
      tests.set(test.id,rule);
    } else {
      const fact=facts.get(rule.resultFact);
      if(!positive(rule.cost)||fact?.kind!=='fact'||fact.source!==rule.resultSource||fact.identifies||fact.derivedFrom)
        fail(path+'/resultFact');
      outputs.push(rule.resultFact);
    }
    if(!Array.isArray(rule.alternatives)||!rule.alternatives.length||!unique(rule.alternatives.map(row=>row?.id))||
      test&&rule.alternatives.length!==1) fail(path+'/alternatives');
    const sourceSets=[];
    for(const [j,variant] of rule.alternatives.entries()) {
      const alt=path+'/alternatives/'+j;
      if(!only(variant,['id','inputs'])||!key(variant.id)||!Array.isArray(variant.inputs)||!variant.inputs.length)
        fail(alt);
      const sources=[];
      for(const [k,input] of variant.inputs.entries()) {
        const inputPath=alt+'/inputs/'+k;
        const fact=facts.get(input?.fact);
        if(!only(input,['fact','source','action','properties','heldItem'])||fact?.kind!=='fact'||
          fact.source!==input.source||input.fact===rule.resultFact||
          !(origin(input.action,input.fact,input.heldItem)||
            input.heldItem===undefined&&priorResults.get(input.action)===input.fact)||
          !Array.isArray(input.properties)||!input.properties.length||!Array.isArray(fact.capabilities)||
          !unique(input.properties)||!input.properties.every(p=>property(p)&&fact.capabilities.includes(p))||
          fact.derivedFrom&&(!Array.isArray(facts.get(fact.derivedFrom)?.capabilities)||
            !input.properties.every(p=>facts.get(fact.derivedFrom).capabilities.includes(p)))||
          input.heldItem!==undefined&&!items.has(input.heldItem)) fail(inputPath);
        sources.push(input.source);
      }
      const sourceSet=JSON.stringify([...sources].sort());
      if(!unique(sources)||sourceSets.includes(sourceSet)) fail(alt+'/inputs');
      if(test&&(variant.inputs.length!==1||variant.inputs[0].fact!==test.outputFact||
        variant.inputs[0].action!==['testDevice',test.target,test.id].join(':'))) fail(alt+'/inputs');
      sourceSets.push(sourceSet);
    }
    if(!test) for(const variant of rule.alternatives) {
      const action=['witnessRead',rule.reader,variantKey(rule,variant)].join(':');
      if(priorResults.has(action)) fail(path+'/alternatives');
      priorResults.set(action,rule.resultFact);
    }
    return rule;
  });
  if(!unique(outputs)) fail('');

  const args=(rule,variant)=>({targetId:rule.reader,readingId:rule.id,alternativeId:variant.id,
    materialIds:variant.inputs.map(input=>input.fact)});
  const acquired=(s,input)=>{
    if(!s.evidence.includes(input.fact)||input.heldItem&&!Object.hasOwn(s.inventory,input.heldItem)) return null;
    const index=s.history.findIndex(entry=>entry.id===input.action&&entry.event.facts?.includes(input.fact));
    return index<0?null:{...input,revision:index+1};
  };
  const receipt=(s,rule,variant,inputs)=>({readingId:rule.id,alternativeId:variant.id,reader:rule.reader,
    at:s.position,resultSource:rule.resultSource,revision:s.revision+1,inputs});

  function candidates(s,target,add) {
    for(const rule of rules) {
      if(rule.testId||rule.reader!==target||rule.at!==s.position||
        rule.requiresIdentity&&s.verified!==rule.reader||rule.requiresOpened&&!openedBySubject(s)||
        (rule.visibleWith??[]).some(id=>!s.evidence.includes(id))) continue;
      for(const variant of rule.alternatives) {
        const inputs=variant.inputs.map(input=>acquired(s,input));
        add('witnessRead',target,{variant:variantKey(rule,variant),witnessReading:{rule,variant,inputs},cost:rule.cost,
          parameters:args(rule,variant),completed:s.evidence.includes(rule.resultFact),
          blocked:inputs.every(Boolean)?null:'尚缺可在现场核阅的有效凭据。'});
      }
    }
  }

  function apply(s,reading,event,learn) {
    const {rule,variant,inputs}=reading;
    Object.assign(event,{type:'witness-read',variant:rule.id,at:s.position,reading:receipt(s,rule,variant,inputs)});
    return learn([rule.resultFact]);
  }

  function ready(s,test) {
    const rule=tests.get(test.id);
    return !rule||present(s,rule.reader);
  }

  function receive(test,revision) {
    const rule=tests.get(test.id);
    if(!rule) return;
    const [variant]=rule.alternatives;
    return receipt({position:test.at,revision:revision-1},rule,variant,variant.inputs.map(input=>({...input,revision})));
  }

  return {candidates,apply,ready,receive,outputs,ids:new Set(rules.map(rule=>rule.id))};
}
