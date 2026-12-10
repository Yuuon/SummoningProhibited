import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {catalogSession} from '../../dist/v04-shared-runtime-sessions.mjs';
import {digest,json,sha256} from './producer.mjs';

const id='expedition-r05-comparison';
const sourcePath='dist/v04-expedition-case.mjs';
const fixedSources={
  [sourcePath]:'c0d54fea24ad3b5ef91ef5c4473389c3cc761c2b803bec4b73a528d150febf68',
  'dist/v03-expedition.json':'db63a774c2cbadac9cfddf19ea27341a42a309524218c7308edd3e06a768a606',
  'docs/v04-expedition-self-interested.md':'1d910461e55ed9ac02c227f293f985a7981e2b67405a5a0250ed866dd7a24cb4',
};
const sourceURL=path=>new URL('../../'+path,import.meta.url);
const normalizeId=value=>value.toLowerCase();
const mapping={
  'hear-war-rumor':{verb:'talk',event:'talked'},
  'read-royal-pledge':{verb:'talk',event:'talked'},
  'ask-medic':{verb:'talk',event:'talked'},
  'ask-registrar':{verb:'talk',event:'talked'},
  'match-wrist':{verb:'compare',event:'compared'},
  'match-notch':{verb:'compare',event:'compared'},
  'confirm-identity':{verb:'verify',event:'identified'},
  'read-field-order':{verb:'observe',event:'observed'},
  'verify-order-dispatch':{verb:'compare',event:'compared'},
  'hear-compensation':{verb:'negotiate',event:'opened'},
  'argue-terms':{verb:'offer',event:'agreed'},
  'present-dismissal':{verb:'offer',event:'agreed'},
  'return-guest':{verb:'return',event:'returned'},
};

export async function compileExpeditionComparison() {
  for(const [path,expected] of Object.entries(fixedSources)) {
    if(sha256(await readFile(sourceURL(path)))!==expected) throw new Error('《征战》对照源摘要不符：'+path);
  }
  const {default:source}=await import(sourceURL(sourcePath));
  const {fieldNegotiation,identityRule,investigation}=source;
  const traveller=identityRule.suspectId;
  const actions=new Map(source.actions.map((action,index)=>[action.id,{...action,index,...mapping[action.id]}]));
  if(actions.size!==Object.keys(mapping).length||[...actions.values()].some(a=>!a.verb||a.cost!==(a.verb==='return'?0:1))) {
    throw new Error('《征战》对照动作或耗时超出已核映射。');
  }
  const nodes=source.nodes.map(node=>({...node,id:normalizeId(node.id),
    ...(node.id===source.settlement?{terminal:true}:{})}));
  const pair=action=>({material:(action.requires??action.visibleIf)[0],result:action.grant});
  const entities=source.nodes.flatMap(({id:at})=>source.hotspots[at]
    .filter(point=>point.actions.some(actionId=>actions.has(actionId)))
    .map(({id,label,portraitKind,dialogue,confirmedLabel,u,v,actions:refs})=>{
      const local=refs.map(ref=>actions.get(ref));
      const grants=verb=>local.filter(action=>action.verb===verb).map(action=>action.grant);
      const records=grants('observe'),testimony=grants('talk');
      const checks=local.filter(action=>action.verb==='compare').map(pair);
      return {id:normalizeId(id),at:normalizeId(at),label,u,v,kind:dialogue?'person':'object',
        ...(portraitKind?{portraitKind}:{}),...(confirmedLabel?{confirmedLabel}:{}),
        ...(records.length?{records}:{}),...(testimony.length?{testimony}:{}),
        ...(id===traveller?{summoned:true,comparisons:checks}:checks.length?{checks}:{})};
    }));
  const links=source.edges.map(({id,from,to,cost})=>{
    const {id:anchor,label,u,v}=source.hotspots[from].find(point=>point.actions.includes(id));
    return {id,from:normalizeId(from),to:normalizeId(to),cost,u,v,hotspot:{id:normalizeId(anchor),label}};
  });
  const sourceMap={
    kind:'comparison',authorization:'本批仅使用既有运行稿进行本机隔离对照',
    original:{row:'war.r05',cells:'K5:Q5',sheet:'剧情节点'},
    source:{path:sourcePath,sha256:fixedSources[sourcePath],revision:'7c52b3fc07f71707f036d1f82440251c1629fba3',
      version:source.version,id:source.id,configId:source.configId,selector:'expedition=self-interested'},
    references:fixedSources,target:{mode:'local-preview',selector:'case='+id},
    locations:Object.fromEntries(source.nodes.map((node,index)=>[normalizeId(node.id),{id:node.id,path:'/nodes/'+index}])),
    entities:Object.fromEntries(source.nodes.flatMap(({id:at})=>source.hotspots[at].flatMap(({id,actions:refs},index)=>
      refs.some(ref=>actions.has(ref))?[[normalizeId(id),{id,at,path:`/hotspots/${at}/${index}`}]]:[]))),
    actions:{},edges:{},agreements:{},
    presentation:{placeVariants:'/confrontation/descriptionVariants',confirmedPlace:'/confrontation/description',
      sceneBackdrops:'/investigation/investigationBackdrops',speakerLabels:'/investigation/investigationSpeakerLabel'},
  };
  const choices={},scenes=[];
  for(const action of actions.values()) {
    const {id,verb,event,target,grant,label,detail,index}=action;
    const when={event,target:normalizeId(target)};
    if(verb==='compare') when.acquired=grant;
    if(verb==='verify') when.outcome='confirmed';
    if(verb==='offer') when.offer=id;
    if(verb==='return') when.basis='voluntary';
    const runtimeId=[verb,when.target,verb==='compare'?pair(action).material:verb==='offer'?id:null].filter(Boolean).join(':');
    sourceMap.actions[runtimeId]={id,path:'/actions/'+index,beats:'/investigation/investigationBeats/'+id,
      backdrop:'/investigation/investigationBackdrops/'+id,story:'/story/nodes/'+scenes.length};
    choices[runtimeId]={label,...(detail?{detail}:{})};
    scenes.push({when,lines:investigation.investigationBeats[id].map(([speaker,text,mode])=>
      ({...(speaker!==investigation.investigationThoughtSpeaker?{speaker:normalizeId(speaker)}:{}),text,...(mode?{mode}:{})}))});
  }
  for(const [index,edge] of source.edges.entries()) {
    const runtimeId='move:'+edge.id;
    sourceMap.edges[runtimeId]={id:edge.id,path:'/edges/'+index};
    choices[runtimeId]={label:edge.label};
  }
  const receipts={},endings=[];
  const offers=Object.entries(fieldNegotiation.agreements).map(([id,agreement])=>{
    const {grant,requires=[]}=actions.get(id);
    sourceMap.agreements[id]={path:'/fieldNegotiation/agreements/'+id,ending:'/story/endings/'+endings.length};
    receipts[id]=agreement.receipt;
    endings.push({when:{event:'returned',target:traveller,basis:'voluntary',offer:id},label:agreement.offer.label,
      ...agreement.outcome,handoverSteps:[...agreement.receipt.steps,fieldNegotiation.copy.returnedStep]});
    return {id,requires,consent:grant};
  });
  const at=normalizeId(fieldNegotiation.returnRule.position);
  const locations=source.confrontation.descriptionVariants.map(({requires,description})=>({at,facts:requires,text:description}));
  locations.push({at,verified:true,text:source.confrontation.description});
  const optimal=Object.entries(fieldNegotiation.agreements).find(([,agreement])=>agreement.tier==='optimal')[0];
  const weight=source.scoringPolicy.pointsPerUnit;
  const pack={
    id,profile:source.profile,title:source.title,regionId:source.regionId,version:id+'-1',configId:id,
    start:normalizeId(source.start),settlement:normalizeId(source.settlement),timeLimit:source.timeLimit,nodes,
    evaluation:{ordinary:source.scoringPolicy.base.other,optimal:source.scoringPolicy.base.optimal,
      parTime:source.parTime,timeWeight:weight,best:{basis:'voluntary',offer:optimal,timeWeight:weight}},
    world:{entities,links,inventory:[],identitySources:identityRule.sources.length,
      facts:source.evidence.map(fact=>({...fact,...(identityRule.proof.includes(fact.id)?{identifies:traveller}:{})})),
      negotiation:{opening:actions.get(fieldNegotiation.opening.id).grant,offers},returnSites:[{at,policy:'voluntary'}]},
    story:{choices,nodes:scenes,locations,receipts,endings,
      investigation:Object.fromEntries(['investigationLanes','investigationCards','investigationLeads','investigationLinks']
        .map(key=>[key,investigation[key]]))},
  };
  catalogSession(pack);
  return {pack,sourceMap,registration:{id,label:source.title,localPreview:true}};
}

async function main(out) {
  if(!out) throw new Error('Usage: expedition-r05-comparison.mjs NEW_OUTPUT_DIR');
  const {pack,sourceMap,registration}=await compileExpeditionComparison();
  const output={['cases/'+pack.id+'.json']:pack,'source-map.json':sourceMap,'comparison-entry.json':registration};
  await mkdir(out);
  await mkdir(join(out,'cases'));
  for(const [path,data] of Object.entries(output)) await writeFile(join(out,path),json(data),{flag:'wx'});
  const hashes=Object.fromEntries(Object.entries(output).map(([path,data])=>[path,digest(data)]));
  const manifest={kind:'comparison',files:hashes,bundleSha256:digest(hashes)};
  await writeFile(join(out,'manifest.json'),json(manifest),{flag:'wx'});
  process.stdout.write(json(manifest));
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  main(process.argv[2]).catch(error=>{
    process.stderr.write(error.message+'\n');
    process.exitCode=1;
  });
}
