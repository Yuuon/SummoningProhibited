import {samples as swapSamples} from './swap-sample.mjs';
import {bind} from './build.mjs';
import {json} from './producer.mjs';
import {campaignDefinition} from '../../dist/v04-campaign-data.mjs';

// The same kit on every ordinary draw. Only the synthetic destination
// adds a new starter and a topic that needs an already held supply.
export async function samples(source,reference) {
  const room=await swapSamples(source,reference);
  return async function make({held=6,incoming=1,stages=2,stage=stages,story='ready',spend=false,
    challenge=false,wide=false,material=false,topicItem='held-1'}={}) {
    const uses=new Map();
    const result=await room({stages,story,challenge,chaos:true,mutate(rows,files) {
      rows[0].round.routing.replacements[0].stage=stage;
      const read=row=>JSON.parse(files.get('/'+row.binding.path));
      const stone=read(rows[1]).world.inventory[0];
      const definitions=campaignDefinition.stages.expedition.items;
      const item=({itemId,instanceId:id,label,maxUses:uses,width,height,rotatable,origin,story},medium)=>
        ({id,source:'expedition',itemId,label,visual:itemId,uses,width,height,rotatable,medium,...(story?{story}:{origin})});
      const camera=item(definitions.find(i=>i.maxUses>0),'camera');
      const supplies=(prefix,n)=>Array.from({length:n},(_,i)=>({...stone,id:prefix+i,label:'试用支给 '+prefix+i}));
      for(const row of rows) {
        if(row.round.category==='chaos') continue;
        const pack=read(row),{world}=pack;
        if(row.round.category==='story') {
          world.inventory.push(stone,...supplies('new-',incoming));
          pack.interactions={flags:[],actions:[],topics:[{id:'sample-0',requires:{items:[topicItem]}}]};
        } else {
          if(!world.inventory.length) world.inventory.push(stone);
          world.inventory.push(camera,...supplies('held-',held));
          if(wide) Object.assign(world.inventory.find(i=>i.id==='held-0'),{width:2,rotatable:true,rotation:90});
          if(spend) {
            const target=world.entities.find(e=>e.kind==='object'&&!e.reading);
            target.reading={medium:camera.medium,instanceId:camera.id,cost:1,records:[],requires:[],excludes:[],once:true};
            uses.set(row.id,'use:'+target.id+':'+camera.id);
          }
          if(material&&row===rows[0]) {
            const permit=item(definitions.find(i=>i.story),'warrant');
            world.inventory.push(permit);
            world.fieldwork.pickups=[{id:'permit',item:permit.id,target:'point-site0-2',at:pack.start,cost:1,requires:[]}];
          }
        }
        row.binding=bind(pack,{parent:row.binding.bundleSha256});
        files.set('/'+row.binding.path,Buffer.from(json(pack)));
      }
    }});
    const routes=new Map(result.routes);
    for(const [id,use] of uses) {
      const path=routes.get(id).slice();
      path.splice(path[0].startsWith('move:')?1:0,0,use);
      routes.set(id,path);
    }
    if(material) {
      const first=result.rows[0].id;
      routes.set(first,['pickup:point-site0-2:royal-warrant',...routes.get(first)]);
    }
    return {...result,routes};
  };
}
