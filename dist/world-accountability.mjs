import {sameJSON} from './v03-engine.mjs';

export function createAccountability(rule,{assert,only,key,facts,entities,origins,subject,offers,binding,disclosure}) {
  if(rule===undefined) return null;
  assert(only(rule,['id','mode','inputs','responsibleSource','step','excludes','offer'])&&key(rule.id)&&
    binding?.contract==='system-exploration'&&binding.readerVersion==='unified-26');
  const {id,mode,inputs,responsibleSource,step,excludes}=rule;
  const {contract,caseId,configId,packVersion,packSha256,readerVersion,bundleSha256}=binding;
  const instance=JSON.stringify([contract,caseId,configId,packVersion,packSha256,readerVersion,bundleSha256,id]);
  const valid=x=>only(x,['actionId','sourceAction','target','at','fact'])&&key(x.sourceAction)&&
    x.target!==subject&&entities.get(x.target)?.at===x.at&&facts.get(x.fact)?.kind==='fact'&&
    !facts.get(x.fact).identifies&&!facts.get(x.fact).derivedFrom&&facts.get(x.fact).source===x.target;
  const offer=offers.get(rule.offer);
  assert(offers.size===1&&offer&&sameJSON(offer.excludes,excludes)&&excludes.length&&valid(step)&&
    Array.isArray(inputs)&&inputs.length===2&&inputs.every(x=>{
      const origin=origins.get(x.actionId);
      return valid(x)&&origin?.kind==='read'&&origin.target===x.target&&origin.at===x.at&&
        sameJSON(origin.facts,[x.fact])&&!origin.requires.length&&!origin.requiresIdentity&&
        !origin.requiresOpened&&sameJSON(origin.hideWith,excludes);
    }));
  const [original,other]=inputs;
  assert(responsibleSource===original.target&&original.target!==other.target&&
    new Set([...inputs,step].map(x=>x.sourceAction)).size===3);
  const originActions=new Set(inputs.map(x=>x.actionId));
  function evidence(s,revision) {
    const records=inputs.map(input=>{
      const n=1+s.history.findIndex(({id,args,event})=>id===input.actionId&&args.targetId===input.target&&
        event.type==='researched'&&event.target===input.target&&event.at===input.at&&
        event.variant===input.fact&&sameJSON(event.facts,[input.fact]));
      return {...input,revision:n};
    });
    return records.every(x=>x.revision>0&&x.revision<revision&&s.evidence.includes(x.fact))?records:null;
  }
  const record=(readings,revision)=>({instance,id,mode,...step,responsibleSource,inputs:readings,revision});

  const {publish,followup}=disclosure??{};
  assert(mode==='endorsed-revocation'&&disclosure?.method==='materials'&&id===disclosure.recordId&&
    step.target===other.target&&step.at===other.at&&step.actionId===['publishDisclosure',step.target,id].join(':')&&
    publish.target===step.target&&publish.at===step.at&&publish.sourceAction===step.sourceAction&&
    publish.resultFact===step.fact&&sameJSON(publish.inputs,inputs.map(({fact,target,actionId})=>({fact,source:target,actionId})))&&
    followup.target===subject&&followup.requiresIdentity&&followup.requiresOpened&&followup.at===step.at&&
    sameJSON(followup.inputs,[{fact:step.fact,source:step.target,actionId:step.actionId}])&&
    [publish,followup].every(x=>sameJSON(x.excludes,excludes))&&sameJSON(offer.requires,[followup.resultFact]));
  function revoke(s,revision,disclosed) {
    const readings=evidence(s,revision);
    if(!readings||!readings.every((x,i)=>x.revision===disclosed[i].revision)) return null;
    return {...record(readings,revision),disclosureRevision:revision,endorsementRevision:readings[1].revision,
      commandAuthority:'revoked',summoningOrder:'invalidated'};
  }
  return {originActions,revoke};
}
