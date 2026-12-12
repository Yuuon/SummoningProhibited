import {sameJSON} from './v03-engine.mjs';

export function createWorldSummoningSource(rule,{assert,only,key,records,entities,facts,fieldOrigins,binding,subject}) {
  if(rule===undefined) return null;
  assert(only(rule,['cut','protection','checks'])&&Array.isArray(rule.checks));
  const {cut,protection,checks}=rule;
  assert(binding?.contract==='system-exploration'&&key(binding.readerVersion)&&
    [binding.packSha256,binding.bundleSha256].every(hash=>typeof hash==='string'&&/^[0-9a-f]{64}$/.test(hash)));
  const steps=[
    ...(protection?[{verb:'confirmSourceProtection',event:'source-protection-confirmed',data:protection}]:[]),
    {verb:'cutSummoningSource',event:'summoning-source-cut',data:cut},
    ...checks.map(data=>({verb:'verifySummoningSource',event:'summoning-source-verified',data})),
  ];
  const id=({verb,data})=>[verb,data.target,data.resultFact].join(':');
  const upstream=new Map();
  for(const step of steps) {
    const data=step.data;
    assert(only(data,['sourceAction','at','target','cost','excludes','inputs','resultFact'])&&
      key(data.sourceAction)&&key(data.at)&&key(data.target)&&data.target!==subject&&
      entities.get(data.target)?.at===data.at&&entities.get(data.target).kind==='object'&&data.cost===1&&
      records(data.excludes)&&Array.isArray(data.inputs)&&data.inputs.length>0&&
      new Set(data.inputs.map(input=>input?.fact)).size===data.inputs.length);
    const result=facts.get(data.resultFact);
    assert(result?.kind==='fact'&&result.source===data.target&&!result.identifies&&!result.derivedFrom&&
      !upstream.has(data.resultFact));
    for(const input of data.inputs) {
      assert(only(input,['fact','source','actionId'])&&input.fact!==data.resultFact&&key(input.source));
      const fact=facts.get(input.fact), prior=upstream.get(input.fact), origin=fieldOrigins?.get(input.actionId);
      assert(fact?.kind==='fact'&&fact.source===input.source&&!fact.derivedFrom&&
        (prior?input.actionId===id(prior):origin?.kind==='read'&&origin.target===input.source&&origin.facts.includes(input.fact)));
    }
    upstream.set(data.resultFact,step);
  }
  const required=checks.length?checks.map(check=>check.resultFact):[cut.resultFact];
  assert(protection?checks.length===0&&protection.at===cut.at&&protection.target!==cut.target&&
    cut.inputs.some(input=>input.fact===protection.resultFact):
    checks.length===2&&new Set(checks.map(check=>check.target)).size===2&&
      new Set(checks.map(check=>check.at)).size===2&&checks.every(check=>
        check.target!==cut.target&&check.inputs.some(input=>input.fact===cut.resultFact)));

  const instanceKey=JSON.stringify([binding.contract,binding.caseId,binding.configId,binding.packVersion,
    binding.packSha256,binding.readerVersion,binding.bundleSha256,cut.at,cut.target]);
  const initial=()=>({instanceKey,mode:'active',records:{}});
  const args=({data})=>({targetId:data.target,sourceInstanceKey:instanceKey});
  const allowed=(s,{data})=>!data.excludes.some(fact=>s.evidence.includes(fact));
  function revisionOf(s,input) {
    const prior=upstream.get(input.fact);
    if(prior) return recorded(s,prior)?.revision??0;
    const origin=fieldOrigins.get(input.actionId);
    return 1+s.history.findIndex(({id,args,event})=>id===input.actionId&&args.targetId===origin.target&&
      event.type==='researched'&&event.target===origin.target&&event.variant===origin.variant&&event.facts?.includes(input.fact));
  }
  function inputsAt(s,step) {
    const inputs=step.data.inputs.map(input=>({...input,revision:revisionOf(s,input)}));
    return inputs.every(input=>input.revision>0&&s.evidence.includes(input.fact))?inputs:null;
  }
  function evidenceRecord({data},revision,inputs) {
    const {sourceAction,at,target,resultFact}=data;
    return {instanceKey,sourceAction,at,target,resultFact,revision,inputs};
  }
  const eventFor=(step,record)=>({type:step.event,target:record.target,variant:record.resultFact,at:record.at,
    sourceRecord:record,facts:[record.resultFact]});

  function recorded(s,step) {
    const state=s.summoningSourceState, receipt=state.records[step.data.resultFact];
    if(!receipt||state.instanceKey!==instanceKey||!s.evidence.includes(step.data.resultFact)||
      (step.data===cut&&state.mode!=='disconnected')) return null;
    const entry=s.history[receipt.revision-1], inputs=inputsAt(s,step);
    return inputs?.every(input=>input.revision<receipt.revision)&&
      sameJSON(receipt,evidenceRecord(step,receipt.revision,inputs))&&entry?.id===id(step)&&
      sameJSON(entry.args,args(step))&&sameJSON(entry.event,eventFor(step,receipt))?receipt:null;
  }
  function current(s) {
    const operation=upstream.get(cut.resultFact), receipt=allowed(s,operation)&&recorded(s,operation);
    const verified=checks.map(check=>upstream.get(check.resultFact));
    return receipt&&verified.every(step=>allowed(s,step)&&recorded(s,step))?receipt:null;
  }
  function candidates(s,focus,add) {
    for(const step of steps) {
      const {data}=step;
      if(focus!==data.target||s.position!==data.at||!allowed(s,step)) continue;
      const state=s.summoningSourceState;
      const canWrite=state.instanceKey===instanceKey&&!s.evidence.includes(data.resultFact)&&
        (data!==cut||state.mode==='active')&&inputsAt(s,step);
      add(step.verb,focus,{variant:data.resultFact,cost:data.cost,parameters:args(step),completed:!!recorded(s,step),
        blocked:canWrite?null:'尚缺本次现场操作所需的记录。'});
    }
  }
  function apply(s,next,variant,event,learn) {
    const step=upstream.get(variant), receipt=evidenceRecord(step,next.revision,inputsAt(s,step));
    next.summoningSourceState={...s.summoningSourceState,
      ...(step.data===cut?{mode:'disconnected'}:{}),
      records:{...s.summoningSourceState.records,[variant]:receipt}};
    Object.assign(event,eventFor(step,receipt));
    return learn([variant]);
  }
  function authorized(s,consent,event) {
    const receipt=current(s);
    return !!receipt&&consent.sourceCutRevision===receipt.revision&&
      event?.sourceCutRevision===receipt.revision&&consent.revision>receipt.revision;
  }
  return {initial,candidates,apply,current,authorized,outputs:[...upstream.keys()],
    validOffer:offer=>offer.summoningSource===true&&required.every(fact=>offer.requires.includes(fact))};
}
