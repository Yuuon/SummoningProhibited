// A bit per occupied cell, row-major from the upper left of the 3 × 3 box.
function validShape(item) {
  return typeof item.instanceId === 'string' && item.instanceId.length > 0 &&
    [item.width,item.height].every(n => Number.isInteger(n) && n >= 1 && n <= 3) &&
    typeof item.rotatable === 'boolean';
}

function mask(item, {x,y,rotation}) {
  if (![x,y].every(n => Number.isInteger(n) && n >= 0) ||
      !(rotation === 0 || (rotation === 90 && item.rotatable))) return 0;
  const width = rotation ? item.height : item.width;
  const height = rotation ? item.width : item.height;
  if (x+width > 3 || y+height > 3) return 0;
  let cells = 0;
  for (let row=y; row<y+height; row++) cells |= ((1 << width)-1) << (row*3+x);
  return cells;
}

export function validPlacements(items, placements) {
  if (!Array.isArray(placements) || placements.length !== items.length || !items.every(validShape)) return false;
  const remaining = new Map(items.map(i => [i.instanceId,i]));
  if (remaining.size !== items.length) return false;
  let occupied = 0;
  for (const p of placements) {
    const item = p && remaining.get(p.instanceId);
    if (!item) return false;
    const cells = mask(item,p);
    if (!cells || (occupied & cells)) return false;
    remaining.delete(item.instanceId);
    occupied |= cells;
  }
  return true;
}

// Search the unoccupied cells in stable shape/ID, row, column and orientation order.
// Callers needing one witness can stop without materializing every layout.
export function* packings(items, fixed = []) {
  if (!items.every(validShape) || items.reduce((n,i) => n+i.width*i.height,0) > 9) return;
  const unplaced = new Map(items.map(item => [item.instanceId,item]));
  if (unplaced.size !== items.length) return;
  const path = [];
  let occupied = 0;
  for (const placement of fixed) {
    const item = unplaced.get(placement?.instanceId);
    if (!item) return;
    const cells = mask(item,placement);
    if (!cells || (occupied & cells)) return;
    occupied |= cells;
    unplaced.delete(item.instanceId);
    const {instanceId,x,y,rotation} = placement;
    path.push({instanceId,x,y,rotation});
  }
  const sorted = [...unplaced.values()].sort((a,b) => b.width*b.height - a.width*a.height ||
    (a.instanceId < b.instanceId ? -1 : Number(a.instanceId > b.instanceId)));
  function* visit(index, occupied) {
    if (index === sorted.length) { yield path.slice(); return; }
    const item = sorted[index];
    for (let y=0; y<3; y++) for (let x=0; x<3; x++) {
      for (const rotation of item.rotatable ? [0,90] : [0]) {
        const p = {instanceId:item.instanceId,x,y,rotation};
        const cells = mask(item,p);
        if (!cells || (occupied & cells)) continue;
        path.push(p);
        yield* visit(index+1,occupied | cells);
        path.pop();
      }
    }
  }
  yield* visit(0,occupied);
}

export function pickupPreview(held, incoming, discardable) {
  function fit(keep) {
    const items = [...keep,incoming];
    if (validPlacements(keep,keep)) {
      const existing = keep.map(({instanceId,x,y,rotation}) => ({instanceId,x,y,rotation}));
      for (const [p] of packings([incoming])) {
        const layout = [p,...existing];
        if (validPlacements(items,layout)) return layout;
      }
    }
    return packings(items).next().value;
  }
  const direct = fit(held);
  if (direct) return {fits:true,placements:direct,discardOptions:[]};
  const ids = held.filter(i => discardable.includes(i.instanceId)).map(i => i.instanceId).sort();
  const options = [];
  // A proper subset always has a smaller bit mask. Skip supersets of a known repair.
  for (let bits=1; bits<(1 << ids.length); bits++) {
    const instanceIds = ids.filter((_,i) => bits & (1 << i));
    if (options.some(o => o.instanceIds.every(id => instanceIds.includes(id)))) continue;
    const placements = fit(held.filter(i => !instanceIds.includes(i.instanceId)));
    if (placements) options.push({instanceIds,placements});
  }
  return {fits:false,placements:[],discardOptions:options};
}
