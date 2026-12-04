import {packings,pickupPreview,validPlacements} from './v03-packing.mjs';

const reason = (code,text) => ({code,text});
const invalid = () => { throw new TypeError('Invalid inventory definition'); };
const sameSet = (a,b) => a.length === b.length && new Set(a).size === a.length && a.every(id => b.includes(id));

function catalogue(rows,key) {
  const map = new Map(rows.map(row => [row[key],row]));
  if (map.size !== rows.length || [...map.keys()].some(k => typeof k !== 'string' || !k)) invalid();
  return map;
}

export function createInventory(pack) {
  const data = pack.inventory;
  const items = catalogue(data.items,'instanceId');
  const tools = catalogue(data.tools,'instanceId');
  const targets = catalogue(data.targets,'id');
  const endpoints = catalogue(data.endpoints,'id');
  const clues = catalogue(pack.evidence,'id');
  const nonempty = value => typeof value === 'string' && value.length > 0;
  const local = id => pack.nodes.some(n => n.id === id);
  for (const item of items.values()) {
    if (!nonempty(item.itemId) || !nonempty(item.label) || !packings([item]).next().value ||
        !(item.maxUses === null || (Number.isSafeInteger(item.maxUses) && item.maxUses > 0)) ||
        (item.useUnit !== undefined && (item.maxUses === null || !nonempty(item.useUnit))) ||
        (item.useLabel !== undefined && (!nonempty(item.useLabel) || !nonempty(item.useUnit)))) invalid();
  }
  for (const list of [data.initial,data.discardable]) {
    if (!Array.isArray(list) || new Set(list).size !== list.length || list.some(id => !items.has(id))) invalid();
  }
  for (const t of tools.values()) {
    if (!items.has(t.instanceId) || (items.get(t.instanceId).maxUses === null && t.removeWhenEmpty) || !nonempty(t.protocol) || typeof t.removeWhenEmpty !== 'boolean') invalid();
  }
  for (const t of targets.values()) if (!local(t.at) || !nonempty(t.protocol)) invalid();
  const observations = new Set();
  for (const e of endpoints.values()) {
    const clue = clues.get(e.contact);
    if (!nonempty(e.protocol) || !nonempty(e.label) || clue?.kind !== 'fact' || clue.derivedFrom ||
        clue.role === 'photo' || observations.has(e.contact)) invalid();
    observations.add(e.contact);
  }
  const pickups = new Set();
  for (const a of pack.actions) {
    if (a.rewardInstanceId !== undefined &&
        (!a.ending || a.instanceId || !items.has(a.rewardInstanceId) ||
         data.initial.includes(a.rewardInstanceId) || items.get(a.rewardInstanceId).origin !== 'world')) invalid();
    if (a.instanceId !== undefined && !['pickup','discard','use','pairMatch'].includes(a.type)) invalid();
    if (['pickup','discard','pairMatch'].includes(a.type) && !items.has(a.instanceId)) invalid();
    if (a.type === 'pickup') {
      if (pickups.has(a.instanceId) || data.initial.includes(a.instanceId)) invalid();
      pickups.add(a.instanceId);
    }
    if (a.type === 'discard' && !data.discardable.includes(a.instanceId)) invalid();
    if (a.fillWith !== undefined && (a.type !== 'use' || !a.instanceId || !nonempty(a.fillWith) ||
        items.get(a.instanceId)?.maxUses !== null)) invalid();
    if (a.type === 'use' && a.instanceId) {
      const target = targets.get(a.target);
      if (!target || target.at !== a.at || tools.get(a.instanceId)?.protocol !== target.protocol) invalid();
    }
    if (a.type === 'pairMatch') {
      const protocol = tools.get(a.instanceId)?.protocol;
      if (!protocol || a.endpoints?.length !== 2 || a.endpoints[0] === a.endpoints[1] ||
          a.endpoints.some(id => endpoints.get(id)?.protocol !== protocol) || !clues.has(a.grant)) invalid();
    }
  }

  function fresh(id) {
    const item = items.get(id);
    return {...item,usesLeft:item.maxUses};
  }

  function placed(list,placements) {
    const byId = new Map(placements.map(p => [p.instanceId,p]));
    return list.map(item => ({...item,...byId.get(item.instanceId)}));
  }
  const initial = data.initial.map(fresh);
  const initialLayout = packings(initial).next().value;
  if (!initialLayout) invalid();

  function fields() {
    return {inventoryVersion:1,items:placed(initial,initialLayout),taken:[]};
  }

  function reward(s, instanceId) {
    const item = fresh(instanceId);
    const {fits,placements} = pickupPreview(s.items,item,[]);
    return {item,placements,blocked:fits ? null : reason('noSpace','手提箱空间不足，无法接收交接物。')};
  }

  function inspect(s,a) {
    if (!a.instanceId) return {};
    const instanceId = a.instanceId;
    const held = s.items.find(i => i.instanceId === instanceId);
    const args = {instanceId};
    const info = {args,itemId:items.get(instanceId).itemId};
    if (a.type === 'pickup') {
      if (s.taken.includes(instanceId)) return a.showWhenTaken ? {...info,blocked:reason('alreadyDone',a.showWhenTaken)} : null;
      const {x,y,rotation,...incoming} = fresh(instanceId);
      info.item = incoming;
      info.pickupPreview = pickupPreview(s.items,incoming,data.discardable);
      if (!info.pickupPreview.fits && !info.pickupPreview.discardOptions.length)
        info.blocked = reason('noSpace','箱中没有可容纳此物件的摆法。');
    } else {
      if (!held) return null;
      if (a.type === 'use') {
        if (a.fillWith && held.contents) info.blocked = reason('containerFull','容器中已有样本。');
        args.targetId = a.target;
        info.targetLabel = targets.get(a.target).label;
      }
      if (a.type === 'pairMatch') {
        const choices = a.endpoints.map(id => endpoints.get(id)).filter(e => s.evidence.includes(e.contact))
          .map(({id,label}) => ({id,label}));
        info.pairOptions = {first:choices,second:choices.map(o => ({...o}))};
        if (choices.length < 2) info.blocked = reason('pairIncomplete','请先亲自接触两处可比较的残留。');
      }
      if (a.type !== 'discard' && held.usesLeft === 0) info.blocked = reason('noUsesLeft','此工具的可用次数已耗尽。');
    }
    return info;
  }

  // Produce the entire transaction on copies. The dispatcher commits only an accepted delta.
  function change(s,a,args,shown) {
    if (args.instanceId !== a.instanceId) return null;
    let nextItems = s.items;
    let taken = s.taken;
    if (a.type === 'pickup') {
      const {fits,placements,discardOptions} = shown.pickupPreview;
      const drop = args.discardInstanceIds === undefined ? [] : args.discardInstanceIds;
      if (!Array.isArray(drop)) return null;
      const option = fits && !drop.length ? {placements} : discardOptions.find(o => sameSet(drop,o.instanceIds));
      if (!option) return null;
      nextItems = [...s.items.filter(i => !drop.includes(i.instanceId)),fresh(a.instanceId)];
      const layout = args.placements === undefined ? option.placements : args.placements;
      if (!validPlacements(nextItems,layout) || layout.some(p =>
          Object.keys(p).some(k => !['instanceId','x','y','rotation'].includes(k)))) return null;
      nextItems = placed(nextItems,layout);
      taken = [...taken,a.instanceId];
    } else if (a.type === 'discard') {
      nextItems = s.items.filter(i => i.instanceId !== a.instanceId);
    } else {
      if (a.type === 'use' && args.targetId !== a.target) return null;
      if (a.type === 'pairMatch' && (args.firstTargetId === args.secondTargetId ||
          !shown.pairOptions.first.some(o => o.id === args.firstTargetId) ||
          !shown.pairOptions.second.some(o => o.id === args.secondTargetId))) return null;
      const tool = tools.get(a.instanceId);
      nextItems = s.items.flatMap(i => {
        if (i.instanceId !== a.instanceId) return [i];
        if (i.usesLeft === null) return [a.fillWith ? {...i,contents:a.fillWith} : i];
        if (i.usesLeft === 1 && tool.removeWhenEmpty) return [];
        return [{...i,usesLeft:i.usesLeft-1}];
      });
    }
    return {items:nextItems,taken};
  }
  function useFeedback(before,after,a) {
    const item = a.type === 'use' && items.get(a.instanceId);
    if (!item?.useLabel) return [];
    const usesBefore = before.items.find(i => i.instanceId === a.instanceId)?.usesLeft;
    const usesAfter = after.items.find(i => i.instanceId === a.instanceId)?.usesLeft ?? 0;
    const spent = usesBefore - usesAfter;
    return spent > 0 ? [
      `耗时 ${after.elapsed-before.elapsed} · ${item.useLabel} ${spent} ${item.useUnit} · 余 ${usesAfter} ${item.useUnit}`,
    ] : [];
  }

  return {fields,inspect,change,reward,useFeedback,
    acceptReward:(s,{item,placements}) => ({
      items:placed([...s.items,item],placements),taken:[...s.taken,item.instanceId],
    }),
  };
}
