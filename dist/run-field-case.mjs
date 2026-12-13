import {createSystemExploration} from './system-exploration.mjs';

// The room owns the draw, transitions, currency and replay ledger. A bound
// field owns all evidence, flags, equipment, receipts and scoring for its stage.
export async function fieldRoundConfig(rows,defaults) {
  const cases=Object.fromEntries(rows.map(({id,round})=>[id,
    {catalog:id,scriptId:round.scriptId,category:round.category}]));
  if(Object.keys(cases).length!==rows.length||rows.length<2) throw new TypeError('整轮试点登记不完整。');
  const config={
    cases,inventoryMode:'case-local',equipment:[],exchangePoints:{},costLimit:defaults.costLimit,
    scorePerCurrency:defaults.scorePerCurrency,scorePerSupplyPoint:defaults.scorePerSupplyPoint,
    itinerary:{mode:'script-pool',regular:rows.map(({id,round})=>({caseRef:id,weight:round.weight})),
      chaos:[],chaosChances:[0,0],replacements:[]},
  };
  const bytes=new TextEncoder().encode(JSON.stringify([config,rows.map(r=>r.binding)]));
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  const version='field-round-1-'+Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
  return {...config,version};
}

export function prepareFieldCase(pack,binding) {
  if(!pack.world||pack.actions||binding?.contract!=='system-exploration'||binding.caseId!==pack.id||
    binding.configId!==pack.configId||binding.packVersion!==pack.version) throw new TypeError('整轮现场绑定不符。');
  const engine=createSystemExploration(pack,{fixedBinding:binding,allowHistoricalItemExpiry:false});
  const fits=(_seed,bag)=>!bag.length;
  return {
    ...engine,fits,
    enter(seed,bag,health,stored) {
      if(!fits(seed,bag)||health!==null||stored.length) return null;
      return engine.createV03Run(seed);
    },
    carry:()=>({bag:[],health:null}),
    report({report,elapsed}) {
      const {score,endingLabel,outcome,handoverSteps,notes}=report;
      if(!Number.isFinite(score)) throw new TypeError('现场结案缺少评分。');
      return {breakdown:{total:score,solution:endingLabel,elapsed},outcome,
        ...(handoverSteps?{handoverSteps}:{}),...(notes?{notes}:{})};
    },
  };
}
