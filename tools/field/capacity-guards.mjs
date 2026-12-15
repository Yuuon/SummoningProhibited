import {samples as swapSamples} from './swap-sample.mjs';
import {bind} from './build.mjs';
import {json} from './producer.mjs';
import {fieldRoundConfig} from '../../dist/run-field-case.mjs';
import defaults from '../../dist/run-config.json' with {type:'json'};
import catalog from '../../dist/cases/catalog.json' with {type:'json'};

// Four regular draws, then two independent, single-site story destinations.
// The optional outcome reads the prior kit without requiring it for closure.
export async function samples(source,reference,{isolatedPreview=false}={}) {
  const room=await swapSamples(source,reference);
  return function make({conflict=false,priority,onData,mutate}={}) {
    if(priority!==undefined&&!['heavy','light'].includes(priority)) throw new TypeError('Invalid priority');
    let input;
    return room({stages:2,story:'light',chaos:true,isolatedPreview,mutate(rows,files) {
      const [first,second,,,light,heavy]=rows;
      const read=row=>JSON.parse(files.get('/'+row.binding.path));
      const template=read(second).world.inventory[0];
      for(const row of rows) row.round.events=[];
      heavy.round.category='story';
      const rules=light.round.routing.replacements;
      rules.push({stage:2,flags:[],pool:[{caseRef:heavy.id,weight:1}]});
      if(priority) {
        second.round.events=[{flag:'heavy'},{flag:'lower',evidence:['front']}];
        rules[0].flags=['lower'];
        rules[1].flags=['heavy'];
        if(priority==='heavy') rules.reverse();
      } else if(!conflict) first.round.events=[{flag:'light',evidence:['id-a','id-b']}];
      else second.round.events=[{flag:'light'}]; // Keep the priority flag registered.
      const source=priority?second:first;
      for(const row of [source,heavy]) {
        const pack=read(row);
        pack.world.inventory.push({...template,id:row===source?'prior':'starter',width:2,height:2});
        if(row===heavy) pack.interactions={flags:[],actions:[{
          id:'observe',verb:'survey',target:'sample-0',at:pack.start,
          outcomes:[{id:'seen',cost:1,when:{items:['prior']}},{id:'other',cost:1}],
        }]};
        row.binding=bind(pack,{parent:row.binding.bundleSha256});
        files.set('/'+row.binding.path,Buffer.from(json(pack)));
      }
      mutate?.(rows,files);
      if(onData&&isolatedPreview===true&&rows.every(row=>row.localPreview===true&&row.roundOnly===true))
        input={rows:structuredClone(rows),files};
    }}).finally(async()=>{
      // Chrome must independently load a rejected fixture on its temporary origin.
      if(!input) return;
      const {rows,files}=input,data=new Map(files);
      data.set('/run-config.json',JSON.stringify(await fieldRoundConfig(rows,defaults)));
      data.set('/cases/catalog.json',JSON.stringify([...catalog,...rows]));
      onData(data);
    });
  };
}
