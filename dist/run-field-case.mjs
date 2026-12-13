import {createSystemExploration} from './system-exploration.mjs';
import {pickupPreview,validPlacements} from './v03-packing.mjs';
import {validateExchangeItems} from './v03-campaign.mjs';
import {sameJSON} from './v03-engine.mjs';

// Validate every declaration. Only acquired single-cell instances occupy the box.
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
  validateExchangeItems(Array.from(known.values(),e=>e.row),exchangePoints);

  function bag(field,previous=[]) {
    const held=previous.filter(i=>Object.hasOwn(field.inventory,i.instanceId))
      .map(i=>({...i,usesLeft:field.inventory[i.instanceId]}));
    if(!validPlacements(held,held)) return null;
    for(const [id,usesLeft] of Object.entries(field.inventory)) {
      if(held.some(i=>i.instanceId===id)) continue;
      const entry=known.get(id);
      if(!entry) return null;
      const {fits,placements}=pickupPreview(held,entry.row,[]);
      if(!fits) return null;
      held.push({...entry.row,...placements.find(p=>p.instanceId===id),usesLeft});
    }
    return held;
  }
  const initial=()=>tool?bag({inventory:{[tool.id]:tool.uses}}):[];
  function view(held,v,canDrop) {
    v.box.items=held.map(({visual,...item})=>({...item,name:item.label,itemId:visual}));
    const discards=v.actions.filter(a=>a.type==='discard'&&a.enabled);
    for(const action of v.actions) if(action.pickupPreview&&action.enabled) {
      const id=action.item.instanceId;
      if(held.some(i=>i.instanceId===id)) {
        action.enabled=false;
        action.disabledReason={code:'alreadyHeld',text:'该物品已在手提箱内。'};
        action.pickupPreview={fits:false,placements:[],discardOptions:[]};
        continue;
      }
      const preview=pickupPreview(held,known.get(id).row,discards.map(a=>a.args.instanceId));
      preview.discardOptions=preview.discardOptions.filter(option=>canDrop(action,option,discards));
      const cell=preview.placements.find(p=>p.instanceId===id);
      if(cell) action.item={...action.item,...cell};
      action.pickupPreview=preview;
    }
    return v;
  }

  // Before dynamic packing, a save encoded catalogue coordinates. Verify this
  // exact historical projection only on a replay mismatch, then return the
  // replayed state. Never use these coordinates to admit a pickup or departure.
  function matchesLegacy(saved,state) {
    if(known.size>9||state.history.some(c=>c.type==='pickup'&&c.args?.discardInstanceIds)) return false;
    const ids=[...known.keys()];
    const authored=!tool&&new Set(Array.from(known.values(),({x,y})=>x+3*y)).size===ids.length;
    if(!authored) ids.sort();
    const rank=i=>ids.indexOf(i.instanceId);
    const ordered=list=>list.slice().sort((a,b)=>rank(a)-rank(b));
    const project=list=>ordered(list).map(i=>{
      const n=rank(i),{x,y}=known.get(i.instanceId);
      return {...i,x:authored?x:n%3,y:authored?y:Math.floor(n/3)};
    });
    const old={...state,bag:project(state.bag)};
    const receipt=r=>({...r,keep:project(r.keep),exchange:ordered(r.exchange),refills:ordered(r.refills)});
    if(state.returnReceipt) old.returnReceipt=receipt(state.returnReceipt);
    if(state.lastSettlement?.returnReceipt) old.lastSettlement={...state.lastSettlement,
      returnReceipt:receipt(state.lastSettlement.returnReceipt)};
    return sameJSON(saved,old);
  }
  return {bag,initial,view,matchesLegacy};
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
  const engine=createSystemExploration(pack,{fixedBinding:binding,allowHistoricalItemExpiry:false,dynamicBox:!!inventory});
  // Simulate only an enabled free discard. Recheck pickup requirements after
  // removing its evidence. Neither child state is published until both succeed.
  function drop(field,action,option,discards) {
    const discard=discards.find(d=>sameJSON([d.args.instanceId],option.instanceIds));
    if(!discard||discard.cost!==0||field.elapsed+action.cost>=pack.timeLimit) return null;
    const result=engine.v03Dispatch(field,{type:discard.type,actionId:discard.id,args:discard.args,revision:field.revision});
    return result.ok&&result.view.actions.some(a=>a.id===action.id&&a.enabled)?result.state:null;
  }
  function v03View(field,held) {
    const view=engine.v03View(field);
    return inventory?inventory.view(held,view,(...args)=>!!drop(field,...args)):view;
  }
  function v03Dispatch(field,command,options) {
    if(!inventory||command.type!=='pickup') return engine.v03Dispatch(field,command,options);
    const reject=()=>({ok:false,reason:{code:'invalidPlacement',text:'请重新选择可用的携带方案。'}});
    const view=v03View(field,options.held);
    const action=view.actions.find(a=>a.id===command.actionId);
    if(!action?.pickupPreview||!action.enabled||command.revision!==field.revision) return reject();
    if(action.pickupPreview.fits) return engine.v03Dispatch(field,command,options);
    const option=action.pickupPreview.discardOptions.find(o=>sameJSON(command.args,
      {...action.args,discardInstanceIds:o.instanceIds,placements:o.placements}));
    if(!option) return reject();
    const after=drop(field,action,option,view.actions.filter(a=>a.type==='discard'&&a.enabled));
    if(!after) return reject();
    return engine.v03Dispatch(after,{...command,revision:after.revision,args:action.args},options);
  }
  const fits=(_seed,bag)=>inventory?validPlacements(bag,bag):!bag.length;
  return {
    ...engine,fits,v03View,v03Dispatch,
    enter(seed,bag,health,stored) {
      if(!fits(seed,bag)||health!==null||stored.length) return null;
      const state=engine.createV03Run(seed);
      for(const item of bag) state.inventory[item.instanceId]=item.usesLeft;
      return inventory&&!inventory.bag(state,bag)?null:state;
    },
    carry:(field,previous)=>({bag:inventory?inventory.bag(field,previous.bag):[],health:null}),
    report({report,elapsed}) {
      const {score,endingLabel,outcome,handoverSteps,notes}=report;
      if(!Number.isFinite(score)) throw new TypeError('现场结案缺少评分。');
      return {breakdown:{total:score,solution:endingLabel,elapsed},outcome,
        ...(handoverSteps?{handoverSteps}:{}),...(notes?{notes}:{})};
    },
  };
}
