import stage from './v03-stage2.json' with {type:'json'};

const sourceFile='dist/v03-stage2.json';
const sourceHash='2c89d87327d76756b8f1756c891e173c2fee7fbbc85d05d85158440cfa4f026f';
export const offlineChannel=world=>world.returnChannel?.mode==='offline'&&
  world.deviceTests?.tests?.length===1&&world.deviceTests.tests[0]?.operation==='offline-loop-test';
const exact=(row,fields)=>row&&typeof row==='object'&&!Array.isArray(row)&&
  Object.keys(row).length===fields.length&&fields.every(k=>Object.hasOwn(row,k));

// Resolve the slot against the shipped definition. A digest supplied by the
// caller, even if well formed and consistent across packs, is not a trust root.
export function supplyItem(source) {
  if(!exact(source,['file','key','sha256'])||source.file!==sourceFile||source.sha256!==sourceHash||
     typeof source.key!=='string'||!Object.hasOwn(stage,source.key)) return null;
  return stage[source.key];
}

export function readSupplies(binding) {
  if(!Object.hasOwn(binding,'supplies')) return [];
  const {supplies}=binding;
  if(binding.contract!=='system-exploration'||binding.readerVersion!=='unified-1'||
     !Array.isArray(supplies)||!supplies.length) return null;
  const rows=[],seen=new Set();
  for(const row of supplies) {
    if(!exact(row,['source','definition','instanceId'])) return null;
    const {instanceId,source,definition}=row;
    const item=supplyItem(source);
    if(!item||item.origin!=='bureau'||!instanceId||instanceId!==item.instanceId||seen.has(instanceId)) return null;
    const {itemId,label,origin,width,height,rotatable,maxUses}=item;
    const expected={itemId,label,origin,width,height,rotatable,maxUses};
    const keys=Object.keys(expected);
    if(!exact(definition,keys)||!keys.every(k=>definition[k]===expected[k])) return null;
    seen.add(instanceId);
    rows.push(Object.freeze({instanceId,source:Object.freeze({file:sourceFile,key:source.key,sha256:sourceHash}),
      definition:Object.freeze(expected)}));
  }
  return Object.freeze(rows);
}
