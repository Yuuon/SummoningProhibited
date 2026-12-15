import {campaignDefinition} from './v04-campaign-data.mjs';
import {sameJSON} from './v03-engine.mjs';
import {validateExchangeItems} from './v03-campaign.mjs';
import {pickupPreview,validPlacements} from './v03-packing.mjs';

export const fieldExchangePoints=()=>({...campaignDefinition.exchangePoints});
const physical=({itemId,label,origin,width=1,height=1,rotatable=false,maxUses,story=false})=>
  ({itemId,label,origin,width,height,rotatable,maxUses,story});

// Only the physical definition travels. A reading protocol, its targeting
// and counter captions belong exclusively to the currently loaded world.
export function fieldInventory(packs,exchangePoints,tool) {
  if(!sameJSON(exchangePoints,fieldExchangePoints())) throw new TypeError('现场兑换表与既有规则不符。');
  const known=new Map(),definitions=new Map();
  for(const {world} of packs.values()) for(const item of world.inventory) {
    const {id:instanceId,visual,rotation=0,source,uses:maxUses}=item;
    const itemId=item.itemId??instanceId;
    const shape=physical({...item,itemId,maxUses,origin:item.origin??(item.story?'world':undefined)});
    const row={instanceId,...shape,rotation,visual};
    if(typeof shape.story!=='boolean'||item.origin===null||!validPlacements([row],[{instanceId,x:0,y:0,rotation}]))
      throw new TypeError('手提箱物品形状无效。');
    if(source!==undefined) {
      const candidates=typeof source==='string'&&Object.hasOwn(campaignDefinition.stages,source)
        ? campaignDefinition.stages[source].items.filter(i=>i.itemId===itemId) : [];
      if(candidates.length!==1||!sameJSON(physical(candidates[0]),shape)||item.itemId!==itemId||visual!==itemId)
        throw new TypeError('现场物品与登记来源不符。');
    } else if(item.itemId!==undefined||shape.origin!=='bureau'||shape.story||maxUses!==null||
      Object.values(campaignDefinition.stages).some(stage=>stage.items.some(i=>i.itemId===itemId))) {
      throw new TypeError('缺少物品来源。');
    }
    // Unbound, unlimited legacy supplies retain their strict local definition.
    const definition=source===undefined?{...shape,medium:item.medium}:{...shape,source};
    if(definitions.has(itemId)&&!sameJSON(definitions.get(itemId),definition))
      throw new TypeError('物品定义或来源冲突。');
    definitions.set(itemId,definition);
    if(known.has(instanceId)&&(shape.origin!=='bureau'||!sameJSON(known.get(instanceId),row)))
      throw new TypeError('跨关物品实例冲突。');
    known.set(instanceId,row);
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
  const initial=()=>tool?bag({inventory:{[tool.id]:tool.uses}}):[];
  return {bag,initial,view,has:id=>known.has(id)&&id!==tool?.id};
}
