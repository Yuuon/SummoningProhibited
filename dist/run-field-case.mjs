import {createSystemExploration} from './system-exploration.mjs';
import {packings,validPlacements} from './v03-packing.mjs';
import {validateExchangeItems} from './v03-campaign.mjs';
import {sameJSON} from './v03-engine.mjs';

// World boxes currently describe single-cell instances. Reserve a stable layout
// for the whole pilot, including later pickups. Never drop an item to make room.
export function fieldInventory(packs,exchangePoints,tool) {
  const known=new Map();
  for(const {world} of packs.values()) {
    for(const item of world.inventory) {
      const {id:instanceId,visual,label,uses:maxUses,x,y,story=false}=item;
      const origin=item.origin??(story?'world':undefined);
      if((item.width??1)!==1||(item.height??1)!==1||item.rotatable||item.rotation)
        throw new TypeError('现场试点仅支持单格物品。');
      if(!['world','bureau'].includes(origin)||typeof story!=='boolean'||(story&&origin!=='world')||
         (origin==='world'&&(typeof item.itemId!=='string'||!item.itemId.trim()||!Object.hasOwn(exchangePoints,item.itemId))))
        throw new TypeError('缺少物品来源或兑换登记。');
      const row={instanceId,itemId:item.itemId??instanceId,label,origin,story,maxUses,
        width:1,height:1,rotation:0,rotatable:false,visual,
        ...(item.useUnit?{useUnit:item.useUnit}:{}),...(item.useLabel?{useLabel:item.useLabel}:{})};
      const prior=known.get(instanceId);
      if(prior) {
        // A world acquisition cannot be re-issued as a starter in another case.
        if(origin!=='bureau'||!sameJSON(prior.row,row)||prior.medium!==item.medium)
          throw new TypeError('跨关物品实例冲突。');
      } else known.set(instanceId,{row,medium:item.medium,x,y});
    }
  }
  if(tool) {
    const {id:instanceId,visual,label,uses:maxUses}=tool;
    if(![instanceId,visual,label].every(v=>typeof v==='string'&&v.trim())||
       known.has(instanceId)||!Number.isSafeInteger(maxUses)||maxUses<1)
      throw new TypeError('换关支给登记不符。');
    known.set(instanceId,{row:{instanceId,itemId:instanceId,label,visual,origin:'bureau',story:false,
      maxUses,width:1,height:1,rotation:0,rotatable:false}});
  }
  const all=Array.from(known.values(),({row,x,y})=>({...row,x,y}));
  validateExchangeItems(all,exchangePoints);
  const layout=validPlacements(all,all)?all:packings(all).next().value;
  if(!layout) throw new TypeError('本轮现场物品无法共同装箱。');
  const entries=layout.map(p=>({...known.get(p.instanceId).row,...p}));
  const bag=field=>entries.filter(row=>Object.hasOwn(field.inventory,row.instanceId))
    .map(row=>({...row,usesLeft:field.inventory[row.instanceId]}));
  const initial=()=>tool?bag({inventory:{[tool.id]:tool.uses}}):[];
  return {bag,initial,view(field,view) {
    const held=bag(field);
    view.box.items=held.map(({visual,...item})=>({...item,name:item.label,itemId:visual}));
    for(const action of view.actions) if(action.pickupPreview) {
      const incoming=entries.find(i=>i.instanceId===action.item.instanceId);
      action.item={...action.item,x:incoming.x,y:incoming.y};
      action.pickupPreview.placements=[...held.filter(i=>i.instanceId!==incoming.instanceId),incoming]
        .map(({instanceId,x,y,rotation})=>({instanceId,x,y,rotation}));
    }
    return view;
  }};
}

export async function fieldRoundConfig(rows,defaults) {
  const cases=Object.fromEntries(rows.map(({id,round})=>[id,
    {catalog:id,scriptId:round.scriptId,category:round.category,
      ...(round.routing&&round.events?{events:round.events}:{})}]));
  if(Object.keys(cases).length!==rows.length||rows.length<2) throw new TypeError('整轮试点登记不完整。');
  const policy=rows[0].round.exchangePoints;
  if(rows.some(row=>!sameJSON(row.round.exchangePoints,policy))) throw new TypeError('关间兑换规则不一致。');
  const routing=rows[0].round.routing;
  if(rows.some(r=>!sameJSON(r.round.routing,routing))||routing&&(!policy||!routing.tool))
    throw new TypeError('换关配置不一致。');
  if(routing&&new Set(rows.map(r=>r.round.scriptId)).size!==rows.length)
    throw new TypeError('现场试点须按原表行唯一登记。');
  const pool=selected=>selected.map(({id,round})=>({caseRef:id,weight:round.weight}));
  const config={
    cases,inventoryMode:policy?'shared-field':'case-local',equipment:[],exchangePoints:policy??{},costLimit:defaults.costLimit,
    scorePerCurrency:defaults.scorePerCurrency,scorePerSupplyPoint:defaults.scorePerSupplyPoint,
    ...(routing?{swapTool:routing.tool}:{}),
    itinerary:{mode:'script-pool',regular:pool(rows.filter(r=>!routing||!['chaos','story'].includes(r.round.category))),
      chaos:pool(rows.filter(r=>routing&&r.round.category==='chaos')),chaosChances:routing?.chaosChances??[0,0],
      replacements:routing?.replacements??[],
      ...(routing?{challenge:routing.challenge??false,avoidConsecutiveChaos:routing.avoidConsecutiveChaos??false}:{})},
  };
  const bytes=new TextEncoder().encode(JSON.stringify([config,rows.map(r=>r.binding)]));
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  const version='field-round-1-'+Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
  return {...config,version};
}

export function prepareFieldCase(pack,binding,inventory) {
  if(!pack.world||pack.actions||binding?.contract!=='system-exploration'||binding.caseId!==pack.id||
    binding.configId!==pack.configId||binding.packVersion!==pack.version) throw new TypeError('整轮现场绑定不符。');
  const engine=createSystemExploration(pack,{fixedBinding:binding,allowHistoricalItemExpiry:false});
  const fits=(_seed,bag)=>inventory?validPlacements(bag,bag):!bag.length;
  return {
    ...engine,fits,
    v03View(field) {
      const view=engine.v03View(field);
      return inventory?inventory.view(field,view):view;
    },
    enter(seed,bag,health,stored) {
      if(!fits(seed,bag)||health!==null||stored.length) return null;
      const state=engine.createV03Run(seed);
      for(const item of bag) state.inventory[item.instanceId]=item.usesLeft;
      return state;
    },
    carry:field=>({bag:inventory?inventory.bag(field):[],health:null}),
    report({report,elapsed}) {
      const {score,endingLabel,outcome,handoverSteps,notes}=report;
      if(!Number.isFinite(score)) throw new TypeError('现场结案缺少评分。');
      return {breakdown:{total:score,solution:endingLabel,elapsed},outcome,
        ...(handoverSteps?{handoverSteps}:{}),...(notes?{notes}:{})};
    },
  };
}
