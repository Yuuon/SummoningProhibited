import assert from 'node:assert/strict';
import {bind,build,register} from './build.mjs';
import {json} from './producer.mjs';
import {paths} from './paths.mjs';

// Two private overlays on the pinned topic builds. Swap the binding while
// keeping both public points, their order, labels and capabilities unchanged.
const overlays=[
  {participants:['visitor-a','visitor-b'],recipient:0},
  {participants:['visitor-a','visitor-b'],recipient:1},
];

export async function controlSample(source,{swap=false}={}) {
  const parent=await build(source);
  const rows=structuredClone(parent.rows),data=new Map(),routes=new Map();
  assert.equal(rows.length,overlays.length);
  for(const [i,row] of rows.entries()) {
    const base=parent.packs.get(row.id);
    const original=base.world.entities.find(e=>e.summoned).id;
    const {participants,recipient}=overlays[i],index=swap?1-recipient:recipient;
    const real=participants[index],other=participants[1-index];
    // Only exact entity tokens and action references change. Never rewrite prose.
    const remap=id=>id.split(':').map(token=>token===original?real:token).join(':');
    function references(value) {
      if(Array.isArray(value)) return value.map(references);
      if(value&&typeof value==='object')
        return Object.fromEntries(Object.entries(value).map(([k,v])=>[remap(k),references(v)]));
      return typeof value==='string'?remap(value):value;
    }
    const pack=references(base),{world}=pack;
    const pos=world.entities.findIndex(e=>e.id===real);
    const {summoned,...point}=world.entities[pos];
    assert.equal(summoned,true);
    world.entities.splice(pos,1,...participants.map((id,j)=>({...point,id,
      ...(j?{u:.5,v:.28}:{}),...(j===index?{summoned:true}:{})})));
    world.fieldControl={participants};
    world.returnSites[0].policy='voluntary-or-controlled';
    row.binding=bind(pack,{parent:row.binding.bundleSha256,original,participants,index});
    data.set('/'+row.binding.path,Buffer.from(json(pack)));
    const direct=world.links.find(l=>l.from===pack.start&&l.to===point.at);
    routes.set(row.id,{real,other,move:'move:'+direct.id,
      voluntary:paths[row.round.scriptId][0].split(' ').map(remap)});
  }
  return {...await register(rows,data),routes};
}
