import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build,bind,register,registerIsolatedPreview} from './build.mjs';
import {json,sha256} from './producer.mjs';
import {paths} from './paths.mjs';
import {previewConfig} from '../../dist/run-pool-preview.mjs';

// Local fixture from the original swap trial. No production item or price.
export const pass={id:'trial-pass',label:'换关券（试用）',uses:1,visual:'pass'};
export const afterDraws=(s,n)=>(s.plan.cursor+n*0x6d2b79f5)>>>0;

// A separate, story-free single-site fixture. No aliases of an existing script.
// Additional sizes below only provide dispatch targets for priority controls.
function fixture(template,count) {
  const id='local-check-'+count;
  const ids=Array.from({length:count},(_,i)=>'sample-'+i);
  const at=template.start,actor='subject';
  const nodes=template.nodes.filter(n=>n.id===at||n.terminal).map(({description,...n})=>({...n,label:n.id,description:n.id}));
  const world={
    entities:[...ids.map((id,i)=>({id,at,kind:'object',label:id,visualKind:'ledger',u:0.15+i*0.19,v:0.6})),
      {id:actor,at,kind:'person',summoned:true,label:actor,u:0.8,v:0.55}],
    facts:ids.map(id=>({id,kind:'fact',label:id,text:id,source:id,identifies:actor})),
    identitySources:count,identityProof:ids,returnSites:[{at,policy:'voluntary'}],
    negotiation:{offers:[{id:'agree',requires:ids}]},inventory:[],links:[],
    fieldwork:{topics:ids.map(id=>({id,at,target:id,kind:'read',records:[id]}))},
  };
  const pack={id,configId:id,title:id,profile:id,version:'local-1',regionId:template.regionId,
    start:at,settlement:template.settlement,timeLimit:template.timeLimit,evaluation:template.evaluation,nodes,world};
  const route=[...ids.map(id=>'read:'+id+':'+id),'verify:subject','negotiate:subject','offer:subject:agree','return:subject'];
  return {pack,route};
}

export async function samples(source,reference) {
  const {rows,data,packs}=await build(source);
  const routes=new Map(rows.map(r=>[r.id,paths[r.round.scriptId][0].split(' ')]));
  // Compile only the existing approved lost.r10 with its pinned producer.
  const load=file=>import(pathToFileURL(resolve(reference,'tools/story-migration',file)));
  const bytes=await readFile(join(reference,'docs/story-migration/ledger.json'));
  assert.equal(sha256(bytes),'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469');
  const {rows:records,templates}=JSON.parse(bytes);
  const {compileCandidateComparison}=await load('candidate-world-comparison.mjs');
  const {reuseThree}=await load('reuse-three-comparison.mjs');
  const row='lost.r10',record=records[row];
  assert.equal(record.status,'isolated-candidate');
  const {pack,sourceMap}=compileCandidateComparison(await readFile(join(source,record.candidate.file)),row,record,reuseThree[row]);
  function add(pack,map,scriptId,category,route) {
    const binding=bind(pack,map);
    rows.push({id:pack.id,localPreview:true,roundOnly:true,binding,round:{scriptId,weight:1,category}});
    data.set('/'+binding.path,Buffer.from(json(pack)));
    routes.set(pack.id,route);
    return binding;
  }
  const category=templates.find(t=>t.id===row.split('.')[0]).domain;
  assert.equal(add(pack,sourceMap,row,category,[
    'read:point-site0-2:id-a','move:go-0-1','read:point-site1-2:id-b','read:point-site1-3:window',
    'move:go-1-2','read:point-site2-3:safe','verify:subject','negotiate:subject',
    'read:point-site2-4:abort','read:point-site2-4:survey','offer:subject:agree','return:subject',
  ]).bundleSha256,'a853212e328634a612cff6209ee14e5a3da658a888acdc6b1e674b16385f2fa1');
  for(const [index,category] of ['abnormal','story','chaos'].entries()) {
    const {pack,route}=fixture(packs.get(rows[0].id),index+1);
    add(pack,{fixture:pack.id},pack.id,category,route);
  }
  async function room({stages=3,story,challenge=false,chaos=false,reserve=true,mutate,isolatedPreview}={}) {
    const selected=structuredClone(rows.slice(0,reserve?4:3));
    const rules=[];
    if(story) {
      const event=structuredClone(rows[4]);
      selected.push(event);
      rules.push({stage:stages,flags:story==='public'?[]:[story],...(story==='public'?{public:true}:{}),
        pool:[{caseRef:event.id,weight:1}]});
      for(const row of selected) row.round.events=[{flag:row===event?'other':'ready'}];
    }
    if(chaos) selected.push(structuredClone(rows[5]));
    const routing={tool:{...pass},challenge,avoidConsecutiveChaos:false,
      chaosChances:previewConfig.itinerary.chaosChances.slice(0,stages),replacements:rules};
    for(const {round} of selected) Object.assign(round,{inventoryMode:'shared-field',routing});
    const files=new Map(selected.map(r=>['/'+r.binding.path,data.get('/'+r.binding.path)]));
    mutate?.(selected,files);
    const load=isolatedPreview===true?registerIsolatedPreview:register;
    return {...await load(selected,files),routes};
  }
  return room;
}
