import {createSystemExploration} from './system-exploration.mjs';
import {ordinaryCategories} from './run-itinerary.mjs';
import {sameJSON} from './v03-engine.mjs';

export const isFieldRoundVersion=version=>typeof version==='string'&&/^field-round-1-[a-f0-9]{64}$/.test(version);

export async function sha256(bytes) {
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}

// Each stage starts with its own world inventory. Only reports leave the case.
export async function fieldRoundConfig(rows,defaults) {
  const cases=Object.fromEntries(rows.map(({id,round,binding})=>{
    const {scriptId,category,weight,exchangePoints={},...extra}=round;
    if(typeof id!=='string'||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)||binding?.caseId!==id||
       typeof scriptId!=='string'||!scriptId.trim()||scriptId.trim()!==scriptId||
       !ordinaryCategories.includes(category)||!Number.isSafeInteger(weight)||weight<1||
       !sameJSON(exchangePoints,{})||Object.keys(extra).length)
      throw new TypeError('现场关卡登记无效。');
    return [id,{catalog:id,scriptId,category}];
  }));
  if(Object.keys(cases).length!==rows.length||new Set(rows.map(r=>r.round.scriptId)).size<2)
    throw new TypeError('整轮现场登记不完整。');
  const config={
    cases,equipment:[],exchangePoints:{},costLimit:defaults.costLimit,
    scorePerCurrency:defaults.scorePerCurrency,scorePerSupplyPoint:defaults.scorePerSupplyPoint,
    itinerary:{mode:'script-pool',regular:rows.map(({id,round})=>({caseRef:id,weight:round.weight})),
      chaos:[],chaosChances:[0,0],replacements:[]},
  };
  const bytes=new TextEncoder().encode(JSON.stringify([config,rows.map(row=>row.binding)]));
  return {...config,version:'field-round-1-'+await sha256(bytes)};
}

export function prepareFieldCase(pack,binding) {
  if(!pack.world||Object.hasOwn(pack,'actions')||binding?.contract!=='system-exploration'||
     binding.caseId!==pack.id||binding.configId!==pack.configId||binding.packVersion!==pack.version)
    throw new TypeError('整轮现场绑定不符。');
  const engine=createSystemExploration(pack,{fixedBinding:binding});
  return {
    ...engine,
    enter:seed=>engine.createV03Run(seed),
    carry:()=>({bag:[],health:null}),
    report({report,elapsed}) {
      const {score,endingLabel,outcome,handoverSteps,notes}=report;
      if(!Number.isFinite(score)) throw new TypeError('现场结案缺少评分。');
      return {breakdown:{total:score,solution:endingLabel,elapsed},outcome,
        ...(handoverSteps?{handoverSteps}:{}),...(notes?{notes}:{})};
    },
  };
}
