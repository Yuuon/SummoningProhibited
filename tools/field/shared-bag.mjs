import assert from 'node:assert/strict';
import {build,register} from './build.mjs';
import {digest,json} from './producer.mjs';
import {paths,early} from './paths.mjs';
import {campaignDefinition} from '../../dist/v04-campaign-data.mjs';

// Disposable capability overlay on the two already compiled inputs. No story,
// rate, production manifest or persistent state is edited.
const stage='expedition';
const definitions=campaignDefinition.stages[stage].items;
const tool=definitions.find(item=>item.maxUses>0), material=definitions.find(item=>item.story);
export const price=campaignDefinition.exchangePoints[material.itemId];
export const full=tool.maxUses;
export const carried=(s,id)=>s.bag.find(i=>i.instanceId===id);
export async function sample(source,{rename=false,noUse=false}={}) {
  const {rows,packs}=await build(source);
  const [first,second]=rows;
  const camera=rename?'alternate-device':tool.instanceId;
  const permit=rename?'alternate-original':material.instanceId;
  const item=(def,id,medium)=>({id,source:stage,itemId:def.itemId,visual:def.itemId,label:def.label,
    medium,uses:def.maxUses,width:def.width,height:def.height,rotatable:def.rotatable,
    ...(def.story?{story:true}:{origin:def.origin})});
  const targets=['point-site0-2','point-site1-2'];
  const data=new Map();
  for(const [index,row] of rows.entries()) {
    const pack=packs.get(row.id),{world,interactions}=pack;
    const target=targets[index],medium=index?'photograph':'camera';
    world.inventory.push(item(tool,camera,medium));
    if(!index||!noUse) world.entities.find(e=>e.id===target).reading={
      medium,instanceId:camera,cost:1,records:[],requires:[],excludes:[],once:true};
    if(!index) {
      world.inventory.push(item(material,permit,'warrant'));
      world.fieldwork.pickups=[{id:'permit',item:permit,target,at:'site0',cost:1,requires:[]}];
    } else {
      interactions.flags.push('checked-material');
      interactions.actions.push({id:'held',verb:'survey',target,at:'site1',visibleWhen:{items:[permit]},
        outcomes:[{id:'held',cost:1,set:['checked-material']}]});
    }
    row.round.inventoryMode='shared-field';
    const {binding}=row;
    const original=binding.bundleSha256;
    binding.packVersion=pack.version+='-bag-check';
    binding.packSha256=digest(pack);
    binding.bundleSha256=digest({original,packSha256:binding.packSha256});
    data.set('/'+binding.path,Buffer.from(json(pack)));
  }
  const room=await register(rows,data);
  const routes=rows.map(row=>[...early,...paths[row.round.scriptId][0].split(' ')]);
  const [one,two]=targets;
  return {...room,camera,permit,first:first.id,second:second.id,routes,
    pickup:'pickup:'+one+':'+permit,photos:targets.map(t=>'use:'+t+':'+camera),check:'survey:'+two+':held'};
}
export function arrival(ctx,s,direct) {
  assert.equal(s.index,1);
  assert.equal(s.phase,'field');
  assert.equal(s.field.caseId,ctx.second);
  assert.deepEqual(s.field.flags??[],[]);
  assert.deepEqual(s.field.evidence,[]);
  assert.deepEqual(s.field.history,[]);
  assert(!s.field.selected&&!s.field.verified&&!s.field.consentReceipt);
  assert.equal(ctx.engine.reviewField(s).records.length,0);
  assert.equal(!!carried(s,ctx.permit),direct);
  assert.equal(s.bag.filter(i=>i.instanceId===ctx.camera).length,1);
  assert.equal(carried(s,ctx.camera).usesLeft,direct?full-1:full);
  assert.equal(s.field.inventory[ctx.camera],direct?full-1:full);
  assert.equal(s.reports.length,1);
  assert.equal(s.wallet,0);
}
export function receipt(ctx,s,mid,direct,from) {
  const r=mid?s.returnReceipt:s.lastSettlement.returnReceipt;
  const exchange=mid||direct;
  assert.deepEqual(r.exchange.map(i=>i.instanceId),exchange?[ctx.permit]:[]);
  assert.equal(r.supplyPoints,exchange?price:0);
  assert(!carried(s,ctx.permit));
  assert.equal(carried(s,ctx.camera).usesLeft,full);
  assert.deepEqual(r.refills.map(({instanceId,from,to})=>[instanceId,from,to]),[[ctx.camera,from,full]]);
  const reports=mid?s.reports:s.lastSettlement.reports;
  const bonus=direct?0:Math.floor(Math.max(0,reports[0].breakdown.total)/ctx.config.scorePerSupplyPoint);
  assert.equal(s.points,price+bonus);
  assert.equal(s.wallet,mid?0:reports.reduce((n,r)=>n+Math.floor(Math.max(0,r.breakdown.total)/ctx.config.scorePerCurrency),0));
}
