import assert from 'node:assert/strict';
import {bind,register} from './build.mjs';
import {json} from './producer.mjs';
import {controlSample} from './control-sample.mjs';

// Local mechanics only. Keep the pinned package (including all authored
// proposals, dialogue and identity-dependent endings) as the parent.
export async function consentSample(source,options) {
  const parent=await controlSample(source,options);
  const rows=structuredClone(parent.rows),data=new Map(),routes=new Map();
  for(const row of rows) {
    const pack=structuredClone(parent.packs.get(row.id)),{world,interactions}=pack;
    const {real,other,move,voluntary}=parent.routes.get(row.id);
    const [{at}]=world.returnSites;
    const point=world.entities.find(e=>e.at===at&&e.kind==='object');
    const topic=world.fieldwork.topics.find(t=>t.id==='truth');
    const record=topic.records[0],actionId=[topic.kind,topic.target,topic.id].join(':');
    const flag=interactions.topics.find(t=>t.id===topic.id).set[0];
    assert(world.facts.some(f=>f.id===record&&f.kind==='fact'&&!f.identifies));
    // The survey records preparation only. The alternative needs the real
    // reading (including its original gate) and that reading's local flag.
    const survey={id:'check-site',verb:'survey',target:point.id,at,
      outcomes:[{id:'checked',cost:1,set:['site-checked']}]};
    interactions.flags.push('site-checked');
    interactions.actions.push(survey);
    const publicOffers=world.negotiation.publicOffers=[
      {id:'onsite',label:'说明勘察结果，征求送还同意',resultLabel:'现场说明后本人同意送还',
        requires:[],condition:{flags:['site-checked']},excludes:[record]},
      {id:'documented',label:'出示调查记录，征求送还同意',resultLabel:'出示调查记录后本人同意送还',
        requires:[record],condition:{flags:[flag]},
        requiredActions:[{actionId,at:topic.at,target:topic.target,record}]},
    ];
    if(options?.openingOnIdentity) world.negotiation.openingOnIdentity=true;
    row.binding=bind(pack,{parent:row.binding.bundleSha256,survey,publicOffers});
    data.set('/'+row.binding.path,Buffer.from(json(pack)));
    const readings=voluntary.filter(id=>id.startsWith('read:')&&
      world.fieldwork.topics.some(t=>t.at===topic.at&&id.endsWith(':'+t.id)&&!world.identityProof.includes(t.id)));
    assert(readings.includes(actionId));
    const travel=(from,to)=>'move:'+world.links.find(l=>l.from===from&&l.to===to).id;
    const surveyId='survey:'+point.id+':'+survey.id,verify='verify:'+real;
    const verifyFirst=voluntary.slice(0,voluntary.indexOf(verify)).filter(id=>id!==actionId);
    routes.set(row.id,{real,other,move,voluntary,survey:surveyId,verifyFirst:[...verifyFirst,surveyId,verify],
      evidence:[travel(at,topic.at),...readings,travel(topic.at,at)],back:travel(at,pack.start)});
  }
  return {...await register(rows,data),routes};
}
