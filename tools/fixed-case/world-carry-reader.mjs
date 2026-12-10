import {createSystemExploration} from '../../dist/system-exploration.mjs';
import {sameJSON} from '../../dist/v03-engine.mjs';
import {validPlacements} from '../../dist/v03-packing.mjs';

export const worldCarryReaderVersion = 'world-carry-1';

const itemDefinition = ({x,y,rotation,usesLeft,...definition}) => definition;
const unsupported = () => ({reason:{code:'arrivalCarryUnsupported',text:'此关暂不支持带入这些物品。'}});
const conflict = id => ({reason:{code:'arrivalInstanceConflict',text:`此关物品实例「${id}」与已有物品冲突。`}});

// This reader runs only as a child of the fixed room. The room rebuilds the
// arrival kit from the preceding field on replay and verifies the whole save.
export function createWorldCarryReader(pack) {
  const reader = createSystemExploration(pack);
  const items = pack.world.inventory.map(({id,visual,label,medium,uses,x,y})=>({
    instanceId:id,itemId:visual,label,medium,origin:'world',maxUses:uses,x,y,width:1,height:1,rotation:0,rotatable:false,
  }));
  const defaults = new Map(items.map(item=>[item.instanceId,item]));

  function arrival(carry,stored) {
    const reserved = stored.find(item=>defaults.has(item.instanceId));
    if (reserved) return conflict(reserved.instanceId);
    const carried = new Map();
    for (const item of carry) {
      const expected = defaults.get(item.instanceId);
      if (!expected) return unsupported();
      if (carried.has(item.instanceId) || !sameJSON(itemDefinition(item),itemDefinition(expected))) {
        return conflict(item.instanceId);
      }
      if (!Number.isSafeInteger(item.usesLeft) || item.usesLeft<0 || item.usesLeft>item.maxUses) return unsupported();
      carried.set(item.instanceId,item);
    }
    const bag = items.map(item=>carried.get(item.instanceId) ?? {...item,usesLeft:item.maxUses});
    return validPlacements(bag,bag) ? {bag} : unsupported();
  }

  const bagFor = field => field.roomItems.map(item=>({...item,usesLeft:field.inventory[item.instanceId]}));
  return {
    v03Dispatch:reader.v03Dispatch,
    v03View(field) {
      const view = reader.v03View(field);
      return {...view,box:{...view.box,items:bagFor(field).map(item=>({...item,name:item.label}))}};
    },
    roomInventory:{
      items,bagFor,
      fits:(_seed,carry,stored)=>Boolean(arrival(carry,stored).bag),
      enter(seed,carry,_health,stored) {
        const result = arrival(carry,stored);
        if (!result.bag) return result;
        const roomItems = result.bag.map(({usesLeft,...item})=>item);
        const inventory = Object.fromEntries(result.bag.map(item=>[item.instanceId,item.usesLeft]));
        const field = {...reader.createV03Run(seed),roomItems,inventory};
        return {field,bag:bagFor(field)};
      },
    },
  };
}
