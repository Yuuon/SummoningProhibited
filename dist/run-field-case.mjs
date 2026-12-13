import {createSystemExploration} from './system-exploration.mjs';
import {pickupPreview,validPlacements} from './v03-packing.mjs';
import {validateExchangeItems} from './v03-campaign.mjs';
import {sameJSON} from './v03-engine.mjs';

const text=value=>typeof value==='string'&&!!value.trim();

// An item definition can have multiple instances. Each source slot must
// identify a single definition, independently of the order of the packs.
function registerSupplies(registrations,definitions,sources) {
  const supplies=new Map();
  if(registrations===undefined) return supplies;
  if(!Array.isArray(registrations)||!registrations.length) throw new TypeError('支给来源登记无效。');
  for(const registration of registrations) {
    const {instanceId,source,definition}=registration??{};
    if(![instanceId,source?.file,source?.key,source?.sha256,definition?.itemId].every(text)||
       !/^[a-f0-9]{64}$/.test(source.sha256)||definition.origin!=='bureau'||supplies.has(instanceId))
      throw new TypeError('支给来源登记无效。');
    const slot=JSON.stringify([source.file,source.key]);
    const prior=definitions.get(definition.itemId);
    if((sources.has(slot)&&sources.get(slot)!==definition.itemId)||
       (prior&&(!sameJSON(prior.source,source)||!sameJSON(prior.definition,definition))))
      throw new TypeError('支给物品定义或来源冲突。');
    sources.set(slot,definition.itemId);
    definitions.set(definition.itemId,{source,definition});
    supplies.set(instanceId,registration);
  }
  return supplies;
}

// Validate every declaration. Only acquired instances occupy the box.
export function fieldInventory(packs,exchangePoints,tool,bindings) {
  const known=new Map(),definitions=new Map(),sources=new Map();
  for(const [ref,{world}] of packs) {
    const supplies=registerSupplies(bindings?.get(ref)?.supplies,definitions,sources);
    for(const item of world.inventory) {
      const {id:instanceId,visual,label,uses:maxUses,x,y,story=false}=item;
      const origin=item.origin??(story?'world':undefined);
      const {width=1,height=1,rotatable=false,rotation=0}=item;
      const shape={instanceId,width,height,rotatable,rotation};
      if(!validPlacements([shape],[{instanceId,x:0,y:0,rotation}]))
        throw new TypeError('现场物品的形状或朝向无效。');
      if(!['world','bureau'].includes(origin)||typeof story!=='boolean'||(story&&origin!=='world')||
         (origin==='world'&&(typeof item.itemId!=='string'||!item.itemId.trim()||!Object.hasOwn(exchangePoints,item.itemId))))
        throw new TypeError('缺少物品来源或兑换登记。');
      const supply=supplies.get(instanceId);
      supplies.delete(instanceId);
      const itemId=item.itemId??supply?.definition.itemId??instanceId;
      const definition={itemId,label,origin,width,height,rotatable,maxUses};
      if(supply&&(item.itemId===null||visual!==itemId||!sameJSON(supply.definition,definition)||
         (item.useUnit!==undefined&&(maxUses===null||!text(item.useUnit)))||
         (item.useLabel!==undefined&&(!text(item.useLabel)||!text(item.useUnit)))))
        throw new TypeError('支给物品与登记定义冲突。');
      // A verified supply has one physical identity. Its use protocol and
      // counter text are case-local. Unbound legacy rows retain strict equality.
      const row={instanceId,...definition,story,rotation,visual,
        ...(!supply&&item.useUnit?{useUnit:item.useUnit}:{}),
        ...(!supply&&item.useLabel?{useLabel:item.useLabel}:{})};
      const prior=known.get(instanceId);
      if(prior) {
        // A world acquisition cannot be re-issued as a starter in another case.
        if(origin!=='bureau'||!sameJSON(prior.row,row)||!sameJSON(prior.source,supply?.source)||
           (!supply&&prior.medium!==item.medium))
          throw new TypeError('跨关物品实例冲突。');
      } else known.set(instanceId,{row,source:supply?.source,medium:supply?undefined:item.medium,x,y});
    }
    if(supplies.size) throw new TypeError('支给登记缺少对应实例。');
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

  function place(items,layout) {
    if(!validPlacements(items,layout)) return null;
    const cells=new Map(layout.map(p=>[p.instanceId,p]));
    return items.map(item=>{
      const {x,y,rotation}=cells.get(item.instanceId);
      return {...item,x,y,rotation};
    });
  }
  function bag(field,previous=[],layout) {
    let held=previous.filter(i=>Object.hasOwn(field.inventory,i.instanceId))
      .map(i=>({...i,usesLeft:field.inventory[i.instanceId]}));
    if(!validPlacements(held,held)) return null;
    for(const [id,usesLeft] of Object.entries(field.inventory)) {
      if(held.some(i=>i.instanceId===id)) continue;
      const entry=known.get(id);
      if(!entry) return null;
      const next={...entry.row,usesLeft};
      if(layout) held.push(next);
      else {
        const {fits,placements}=pickupPreview(held,next,[]);
        if(!fits) return null;
        // Repacking can move retained items as well as the incoming one.
        held=place([...held,next],placements);
        if(!held) return null;
      }
    }
    return layout?place(held,layout):held;
  }
  const initial=()=>tool?bag({inventory:{[tool.id]:tool.uses}}):[];
  function view(held,v,canDrop) {
    const local=new Map(v.box.items.map(i=>[i.instanceId,i]));
    v.box.items=held.map(({visual,...item})=>{
      const display=local.get(item.instanceId);
      return {...item,name:item.label,itemId:visual,
        ...(display?.useUnit?{useUnit:display.useUnit,useLabel:display.useLabel}:{})};
    });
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
    if(known.size>9||[...known.values()].some(({row})=>row.width!==1||row.height!==1||row.rotatable)||
       state.history.some(c=>c.type==='pickup'&&c.args?.discardInstanceIds)) return false;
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
  // Simulate the set in order against fresh actions. Nothing is published
  // until the pickup and its complete layout are both accepted.
  function drop(field,action,option,discards) {
    if(field.elapsed+action.cost>=pack.timeLimit) return null;
    for(const id of option.instanceIds) {
      const discard=discards.find(d=>d.args.instanceId===id);
      if(!discard||discard.cost!==0) return null;
      const result=engine.v03Dispatch(field,{type:discard.type,actionId:discard.id,args:discard.args,revision:field.revision});
      if(!result.ok||!result.view.actions.some(a=>a.id===action.id&&a.enabled)) return null;
      field=result.state;
      discards=result.view.actions.filter(a=>a.type==='discard'&&a.enabled);
    }
    return field;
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
    const {fits,placements,discardOptions}=action.pickupPreview;
    const option=fits?{placements,instanceIds:[]}:
      discardOptions.find(o=>sameJSON(command.args?.discardInstanceIds,o.instanceIds));
    if(!option) return reject();
    const layout=command.args?.placements??option.placements;
    const expected={...action.args};
    if(!fits) expected.discardInstanceIds=option.instanceIds;
    if(!fits||command.args?.placements!==undefined) expected.placements=layout;
    if(!sameJSON(command.args,expected)) return reject();
    if(!sameJSON(layout,option.placements)) {
      // The rotation control can propose a different legal packing.
      const kept=options.held.filter(i=>!option.instanceIds.includes(i.instanceId));
      if(!action.item.rotatable||!validPlacements([...kept,action.item],layout)||
         layout.some(p=>Object.keys(p).some(k=>!['instanceId','x','y','rotation'].includes(k)))) return reject();
    }
    const after=fits?field:drop(field,action,option,view.actions.filter(a=>a.type==='discard'&&a.enabled));
    if(!after) return reject();
    const result=engine.v03Dispatch(after,{...command,revision:after.revision,args:action.args},options);
    // Exhaustion is a committed turn without a pickup. Its preview cannot
    // place a new item or authorize losing items from a simulated discard.
    if(!result.ok) return result;
    if(!Object.hasOwn(result.state.inventory,action.item.instanceId)) return fits?result:reject();
    return {...result,layout};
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
    carry:(field,previous,layout)=>({bag:inventory?inventory.bag(field,previous.bag,layout):[],health:null}),
    report({report,elapsed}) {
      const {score,endingLabel,outcome,handoverSteps,notes}=report;
      if(!Number.isFinite(score)) throw new TypeError('现场结案缺少评分。');
      return {breakdown:{total:score,solution:endingLabel,elapsed},outcome,
        ...(handoverSteps?{handoverSteps}:{}),...(notes?{notes}:{})};
    },
  };
}
