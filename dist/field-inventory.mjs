import {verifiedEquipment} from './fixed-pack.mjs';
import {offlineChannel,readSupplies,supplyItem} from './field-sources.mjs';
import {campaignDefinition} from './v04-campaign-data.mjs';
import {sameJSON} from './v03-engine.mjs';
import {validateExchangeItems} from './v03-campaign.mjs';
import {pickupPreview,validPlacements} from './v03-packing.mjs';

export const fieldExchangePoints=()=>({...campaignDefinition.exchangePoints});
const physical=({itemId,label,origin,width=1,height=1,rotatable=false,maxUses,story=false})=>
  ({itemId,label,origin,width,height,rotatable,maxUses,story});

// Resolve the published profile before deciding whether the instance is
// issued on entry or available only through the local gear action.
function originalStage(pack,item,gearItem) {
  const matches=Object.entries(campaignDefinition.stages).filter(([,stage])=>{
    const candidates=stage.items.filter(i=>i.instanceId===item.id);
    if(candidates.length!==1) return false;
    const state=stage.engine.createV03Run(0);
    if(state.profile!==pack.profile||stage.engine.v03View(state).region?.id!==pack.regionId) return false;
    if(gearItem) return candidates[0]===gearItem&&!state.items.some(i=>i.instanceId===item.id);
    return state.items.length===1&&state.items[0].instanceId===item.id&&
      sameJSON(physical(state.items[0]),physical(candidates[0]));
  });
  if(matches.length!==1) throw new TypeError('缺少物品来源。');
  return matches[0][0];
}

// Only the physical definition travels. A reading protocol, its targeting
// and counter captions belong exclusively to the currently loaded world.
export function fieldInventory(packs,exchangePoints,tool,bindings) {
  if(!sameJSON(exchangePoints,fieldExchangePoints())) throw new TypeError('现场兑换表与既有规则不符。');
  const known=new Map(),definitions=new Map();
  const stages=new Map(),sources=new Map();
  for(const [ref,pack] of packs) {
    const binding=bindings?.get(ref),supplies=readSupplies(binding??{});
    if(!supplies) throw new TypeError('支给来源登记无效。');
    const {world}=pack,initial=offlineChannel(world);
    const [supply]=supplies;
    const gearItem=supply&&supplyItem(supply.source);
    if(world.returnChannel!==undefined||supply||world.fieldwork?.gear!==undefined||world.transfer?.immediate===true) {
      if(!binding||!verifiedEquipment(pack,binding)||world.inventory.length!==1||
         supply&&supply.instanceId!==world.inventory[0].id) throw new TypeError('支给来源登记无效。');
    }
    for(const item of world.inventory) {
      const {id:instanceId,visual,rotation=0,uses:maxUses}=item;
      const stage=initial||supply?originalStage(pack,item,gearItem):undefined;
      const source=initial?stage:item.source;
      const itemId=item.itemId??supply?.definition.itemId??instanceId;
      const shape=physical({...item,itemId,maxUses,origin:item.origin??(item.story?'world':undefined)});
      const row={instanceId,...shape,rotation,visual};
      if(typeof shape.story!=='boolean'||item.origin===null||!validPlacements([row],[{instanceId,x:0,y:0,rotation}]))
        throw new TypeError('手提箱物品形状无效。');
      if(supply||initial) {
        if(item.source!==undefined||visual!==itemId||rotation!==0||!validPlacements([row],[{instanceId,x:item.x,y:item.y,rotation}])||
           (supply?item.itemId!==undefined||!sameJSON(physical(supply.definition),shape):
             maxUses!==null||item.origin!=='bureau'||item.width===undefined||item.height===undefined||item.rotatable===undefined))
          throw new TypeError('支给物品与登记定义冲突。');
      }
      let original=gearItem;
      if(source!==undefined) {
        const candidates=typeof source==='string'&&Object.hasOwn(campaignDefinition.stages,source)
          ? campaignDefinition.stages[source].items.filter(i=>i.itemId===itemId) : [];
        if(candidates.length!==1||!sameJSON(physical(candidates[0]),shape)||item.itemId!==itemId||visual!==itemId||
           initial&&candidates[0].instanceId!==instanceId||stages.has(itemId)&&stages.get(itemId)!==source)
          throw new TypeError('现场物品与登记来源不符。');
        stages.set(itemId,source);
        original=candidates[0];
      } else if(!supply&&(item.itemId!==undefined||shape.origin!=='bureau'||shape.story||maxUses!==null||
        Object.values(campaignDefinition.stages).some(stage=>stage.items.some(i=>i.itemId===itemId)))) {
        throw new TypeError('缺少物品来源。');
      }
      // An explicit stage and a file slot may share the very same static
      // item. Equal labels and dimensions alone cannot establish that link.
      if(sources.has(itemId)&&sources.get(itemId)!==original)
        throw new TypeError('现场物品与登记来源不符。');
      sources.set(itemId,original);
      const definition=original?shape:{...shape,medium:item.medium};
      if(definitions.has(itemId)&&!sameJSON(definitions.get(itemId),definition))
        throw new TypeError('物品定义或来源冲突。');
      definitions.set(itemId,definition);
      if(known.has(instanceId)&&(shape.origin!=='bureau'||!sameJSON(known.get(instanceId),row)))
        throw new TypeError('跨关物品实例冲突。');
      known.set(instanceId,row);
    }
  }

  // The room-issued supply is its own pinned definition. It cannot alias a
  // local tool, a campaign definition or a world pickup, even if labels match.
  if(tool!==undefined) {
    if(!tool||Object.keys(tool).some(k=>!['id','label','visual','uses'].includes(k))||
       ![tool.id,tool.label,tool.visual].every(v=>typeof v==='string'&&v.trim()&&v===v.trim())||
       !/^[a-z][a-z0-9_-]*$/.test(tool.id)||!Number.isSafeInteger(tool.uses)||tool.uses<1||
       known.has(tool.id)||definitions.has(tool.id)||Object.values(campaignDefinition.stages)
         .some(stage=>stage.items.some(i=>i.itemId===tool.id||i.instanceId===tool.id)))
      throw new TypeError('换关支给登记无效。');
    const {id,label,visual,uses:maxUses}=tool;
    known.set(id,{instanceId:id,itemId:id,label,visual,origin:'bureau',story:false,
      maxUses,width:1,height:1,rotation:0,rotatable:false});
  }
  validateExchangeItems([...known.values()],exchangePoints);

  function place(items,layout) {
    if(!validPlacements(items,layout)) return null;
    return items.map(item=>{
      const {x,y,rotation}=layout.find(p=>p.instanceId===item.instanceId);
      return {...item,x,y,rotation};
    });
  }
  function bag(field,previous=[],layout) {
    let held=previous.map(i=>({...i,usesLeft:field.inventory[i.instanceId]}));
    if(!validPlacements(held,held)||held.some(i=>i.usesLeft===undefined)) return null;
    for(const [id,usesLeft] of Object.entries(field.inventory)) {
      if(held.some(i=>i.instanceId===id)) continue;
      const row=known.get(id);
      if(!row) return null;
      const next={...row,usesLeft};
      if(layout) held.push(next);
      else {
        const preview=pickupPreview(held,next,[]);
        if(!preview.fits) return null;
        held=place([...held,next],preview.placements);
      }
    }
    return layout?place(held,layout):held;
  }
  function view(held,v) {
    const local=new Map(v.box.items.map(item=>[item.instanceId,item]));
    v.box.items=held.map(({visual,...item})=>{
      const display=local.get(item.instanceId);
      return {...item,name:item.label,itemId:visual,
        ...(display?.useUnit?{useUnit:display.useUnit,useLabel:display.useLabel}:{})};
    });
    for(const action of v.actions) if(action.type==='pickup') {
      const row=known.get(action.args.instanceId);
      const preview=pickupPreview(held,row,[]);
      action.item={...row,itemId:row.visual,usesLeft:row.maxUses,
        ...preview.placements.find(p=>p.instanceId===row.instanceId)};
      action.pickupPreview=preview;
      if(!preview.fits) {
        action.enabled=false;
        action.disabledReason={code:'boxFull',text:'手提箱无法容纳这件物品。'};
      }
    }
    return v;
  }
  function matches(held,counts) {
    return Array.isArray(held)&&validPlacements(held,held)&&held.length===Object.keys(counts).length&&
      held.every(({x,y,usesLeft,rotation,...item})=>{
        const row=known.get(item.instanceId);
        return row&&sameJSON({...item,rotation:row.rotation},row)&&counts[item.instanceId]===usesLeft&&
          (row.maxUses===null?usesLeft===null:Number.isSafeInteger(usesLeft)&&usesLeft>=0&&usesLeft<=row.maxUses);
      });
  }
  const initial=()=>tool?bag({inventory:{[tool.id]:tool.uses}}):[];
  return {bag,initial,view,matches,has:id=>known.has(id)&&id!==tool?.id};
}
