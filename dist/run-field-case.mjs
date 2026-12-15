import {createSystemExploration} from './system-exploration.mjs';
import {validPlacements} from './v03-packing.mjs';
import {fieldExchangePoints} from './field-inventory.mjs';
export {fieldInventory} from './field-inventory.mjs';
import {ordinaryCategories} from './run-itinerary.mjs';
import {sameJSON} from './v03-engine.mjs';

export const isFieldRoundVersion=version=>typeof version==='string'&&/^field-round-1-[a-f0-9]{64}$/.test(version);

export async function sha256(bytes) {
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}

// No registration change means the original PR #8 version and case-local behaviour.
export async function fieldRoundConfig(rows,defaults) {
  const shared=rows.some(r=>r.round.inventoryMode==='shared-field');
  const cases=Object.fromEntries(rows.map(({id,round,binding})=>{
    const {scriptId,category,weight,inventoryMode,exchangePoints={},...extra}=round;
    if(typeof id!=='string'||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)||binding?.caseId!==id||
       typeof scriptId!=='string'||!scriptId.trim()||scriptId.trim()!==scriptId||
       !ordinaryCategories.includes(category)||!Number.isSafeInteger(weight)||weight<1||
       inventoryMode!==(shared?'shared-field':undefined)||!sameJSON(exchangePoints,{})||Object.keys(extra).length)
      throw new TypeError('现场关卡登记无效。');
    return [id,{catalog:id,scriptId,category}];
  }));
  if(Object.keys(cases).length!==rows.length||new Set(rows.map(r=>r.round.scriptId)).size<2)
    throw new TypeError('整轮现场登记不完整。');
  const config={
    cases,equipment:[],...(shared?{inventoryMode:'shared-field'}:{}),exchangePoints:shared?fieldExchangePoints():{},costLimit:defaults.costLimit,
    scorePerCurrency:defaults.scorePerCurrency,scorePerSupplyPoint:defaults.scorePerSupplyPoint,
    itinerary:{mode:'script-pool',regular:rows.map(({id,round})=>({caseRef:id,weight:round.weight})),
      chaos:[],chaosChances:[0,0],replacements:[]},
  };
  const bytes=new TextEncoder().encode(JSON.stringify([config,rows.map(row=>row.binding)]));
  return {...config,version:'field-round-1-'+await sha256(bytes)};
}

export function prepareFieldCase(pack,binding,inventory) {
  if(!pack.world||Object.hasOwn(pack,'actions')||binding?.contract!=='system-exploration'||
     binding.caseId!==pack.id||binding.configId!==pack.configId||binding.packVersion!==pack.version)
    throw new TypeError('整轮现场绑定不符。');
  const engine=createSystemExploration(pack,{fixedBinding:binding,inventory});
  function v03View(field,held) {
    const view=engine.v03View(field);
    return inventory?inventory.view(held,view):view;
  }
  function v03Dispatch(field,command,options) {
    if(!inventory||command.type!=='pickup') return engine.v03Dispatch(field,command,options);
    const reject=()=>({ok:false,reason:{code:'invalidPlacement',text:'请重新选择可用的携带方案。'}});
    const action=v03View(field,options.held).actions.find(a=>a.id===command.actionId);
    if(!action?.pickupPreview?.fits||!action.enabled||command.revision!==field.revision) return reject();
    const layout=command.args?.placements??action.pickupPreview.placements;
    const expected={...action.args};
    if(command.args?.placements!==undefined) expected.placements=layout;
    if(!sameJSON(command.args,expected)||!sameJSON(layout,action.pickupPreview.placements)&&
      (!action.item.rotatable||!validPlacements([...options.held,action.item],layout)||
       layout.some(p=>Object.keys(p).some(k=>!['instanceId','x','y','rotation'].includes(k))))) return reject();
    const result=engine.v03Dispatch(field,{...command,args:action.args},options);
    // An exhausted turn was committed but the pickup itself was not.
    return result.ok&&Object.hasOwn(result.state.inventory,action.item.instanceId)?{...result,layout}:result;
  }
  function enter(seed,bag,health,stored=[]) {
    if(health!==null||stored.length||!inventory&&bag.length||!validPlacements(bag,bag)) return null;
    const state=engine.createV03Run(seed);
    for(const item of bag) state.inventory[item.instanceId]=item.usesLeft;
    return inventory&&!inventory.bag(state,bag)?null:state;
  }
  // Starter kits are static here. Reject impossible first arrivals before
  // the player can trigger a draw. Unacquired world items cost no slots.
  if(inventory&&!enter(0,[],null)) throw new TypeError('现场初始支给无法装入手提箱。');
  return {
    ...engine,v03View,v03Dispatch,enter,
    fits:(seed,bag)=>!!enter(seed,bag,null),
    carry:(field,previous,layout)=>({bag:inventory?inventory.bag(field,previous.bag,layout):[],health:null}),
    report({report,elapsed}) {
      const {score,endingLabel,outcome,handoverSteps,notes}=report;
      if(!Number.isFinite(score)) throw new TypeError('现场结案缺少评分。');
      return {breakdown:{total:score,solution:endingLabel,elapsed},outcome,
        ...(handoverSteps?{handoverSteps}:{}),...(notes?{notes}:{})};
    },
  };
}
