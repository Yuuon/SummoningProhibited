import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {catalogSession} from '../../dist/v04-shared-runtime-sessions.mjs';
import {digest,json,sha256} from './producer.mjs';

const id = 'lost-r04-comparison';
const fixedSources = {
  'dist/v04-lost-case.mjs':'9c943e99034a657cbbeea39f11536c535f5f83d990307e1809ebaf3070735f60',
  'docs/v04-four-tokens-proposal.md':'7434ff5f8a9f6aa8c624aefbcbe64f3f3ac62e66b6627a37477f9d67e4c2b97c',
};
const sourceURL = path=>new URL('../../'+path,import.meta.url);
const verbs = {
  'read-route-notice':['observe','observed'],
  'inspect-arrival-fold':['observe','observed'],
  'hear-guide':['talk','talked'],
  'match-sole':['compare','compared'],
  'match-cloth':['compare','compared'],
  'confirm-traveler':['verify','identified'],
  'hear-handoff':['request','requested'],
  'reserve-bunk':['reserve','reserved'],
  'receive-guide':['receive','received'],
  'show-handoff':['acknowledge','acknowledged'],
  'return-lost-traveler':['return','returned'],
};

export async function compileLostComparison() {
  for (const [path,expected] of Object.entries(fixedSources)) {
    if (sha256(await readFile(sourceURL(path))) !== expected) throw new Error('《迷途》对照源摘要不符：'+path);
  }
  const path = 'dist/v04-lost-case.mjs';
  const {default:source} = await import(sourceURL(path));
  const actions = new Map(source.actions.map(action=>[action.id,action]));
  const negotiation = source.fieldNegotiation;
  const agreement = negotiation.agreements['show-handoff'];
  const investigation = source.investigation;
  const recipient = source.identityRule.suspectId;
  const comparisons = ['match-sole','match-cloth'].map(id=>{
    const action=actions.get(id);
    return {material:action.requires[0],result:action.grant};
  });
  const handoff = {
    recipient,beneficiary:actions.get('hear-guide').target,attendant:actions.get('receive-guide').target,
    request:actions.get('hear-handoff').grant,reservation:actions.get('reserve-bunk').grant,
    placement:actions.get('receive-guide').grant,consent:actions.get('show-handoff').grant,
    cost:actions.get('receive-guide').cost,
  };
  const grants = (target,verb)=>source.actions
    .filter(action=>action.target===target&&verbs[action.id][0]===verb).map(action=>action.grant);
  const entities = source.nodes.flatMap(({id:at})=>source.hotspots[at]
    .filter(point=>point.actions.some(id=>actions.has(id)))
    .map(({id,label,portraitKind,dialogue,confirmedLabel,u,v})=>{
      const records=grants(id,'observe'), testimony=grants(id,'talk');
      return {id,at,label,u,v,kind:dialogue?'person':'object',
        ...(portraitKind?{portraitKind}:{}),...(confirmedLabel?{confirmedLabel}:{}),
        ...(id===recipient?{summoned:true,comparisons}:{}),
        ...(records.length?{records}:{}),...(testimony.length?{testimony}:{})};
    }));
  const links = source.edges.map(({id,from,to,cost})=>{
    const {u,v}=source.hotspots[from].find(point=>point.actions.includes(id));
    return {id,from,to,cost,u,v};
  });
  const sourceMap = {
    kind:'comparison',authorization:'用户 A 批次，仅限既有运行稿的隔离对照',
    original:{row:'lost.r04',cells:'BG4:BM4',sheet:'剧情节点'},
    source:{path,version:source.version,id:source.id,configId:source.configId,profile:source.profile,
      revision:'da3eec4e921479d5687cc8925eabdbb3093f7003',sha256:fixedSources[path]},
    references:fixedSources,
    target:{mode:'local-preview',selector:'case='+id},
    actions:{},edges:{},
    excluded:['固定四案专属绣带增量（dist/v04-token-nodes.mjs）'],
  };
  const choices={}, nodes=[];
  for (const [index,action] of source.actions.entries()) {
    const [verb,event]=verbs[action.id];
    const when={event,target:action.target};
    if (verb==='compare') when.acquired=action.grant;
    if (verb==='verify') when.outcome='confirmed';
    if (verb==='return') when.basis='voluntary';
    const runtimeId=[verb,action.target,...(verb==='compare'?[action.requires[0]]:[])].join(':');
    sourceMap.actions[runtimeId]={id:action.id,path:'/actions/'+index,story:'/story/nodes/'+nodes.length};
    choices[runtimeId]={label:action.label,...(action.detail?{detail:action.detail}:{})};
    nodes.push({when,lines:investigation.investigationBeats[action.id].map(([speaker,text])=>
      ({...(speaker!==investigation.investigationThoughtSpeaker?{speaker}:{}),text}))});
  }
  for (const [index,edge] of source.edges.entries()) {
    const runtimeId='move:'+edge.id;
    sourceMap.edges[runtimeId]={id:edge.id,path:'/edges/'+index};
    choices[runtimeId]={label:edge.label};
  }

  // The pinned source callback shows the request/receipt descriptions only
  // after the corresponding effects. Identity-only copy is used in the field.
  const locations=source.confrontation.descriptionVariants.map(({requires,description})=>
    ({at:source.confrontation.at,facts:requires,text:description}));
  locations.push({at:source.confrontation.at,verified:true,fieldOnly:true,text:source.confrontation.description});
  const pack = {
    id,profile:source.profile,title:source.title,regionId:source.regionId,
    version:id+'-1',configId:id,start:source.start,settlement:source.settlement,timeLimit:source.timeLimit,
    nodes:source.nodes,
    evaluation:{ordinary:source.scoringPolicy.base.other,optimal:source.scoringPolicy.base.optimal,
      parTime:source.parTime,timeWeight:source.scoringPolicy.pointsPerUnit,
      best:{basis:'voluntary',facts:[handoff.consent],timeWeight:source.scoringPolicy.pointsPerUnit}},
    world:{entities,links,inventory:[],handoff,identitySources:source.identityRule.sources.length,
      facts:source.evidence.map(fact=>({...fact,...(source.identityRule.proof.includes(fact.id)?{identifies:recipient}:{})})),
      returnSites:[{at:negotiation.returnRule.position,policy:'voluntary'}]},
    story:{choices,nodes,locations,receipt:agreement.receipt,
      investigation:Object.fromEntries(['investigationLanes','investigationCards','investigationLeads','investigationLinks']
        .map(key=>[key,investigation[key]])),
      endings:[{when:{event:'returned',target:recipient,basis:'voluntary'},label:agreement.offer.label,
        ...agreement.outcome,handoverSteps:[...agreement.receipt.steps,negotiation.copy.returnedStep]}]},
  };
  catalogSession(pack);
  return {pack,sourceMap,registration:{id,label:source.title,localPreview:true}};
}

async function main(out) {
  if (!out) throw new Error('Usage: lost-r04-comparison.mjs NEW_OUTPUT_DIR');
  const {pack,sourceMap,registration} = await compileLostComparison();
  const output={
    ['cases/'+pack.id+'.json']:pack,'source-map.json':sourceMap,'comparison-entry.json':registration,
  };
  await mkdir(out);
  await mkdir(join(out,'cases'));
  for (const [path,data] of Object.entries(output)) await writeFile(join(out,path),json(data),{flag:'wx'});
  const hashes=Object.fromEntries(Object.entries(output).map(([path,data])=>[path,digest(data)]));
  const manifest={kind:'comparison',files:hashes,bundleSha256:digest(hashes)};
  await writeFile(join(out,'manifest.json'),json(manifest),{flag:'wx'});
  process.stdout.write(json(manifest));
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  main(process.argv[2]).catch(error=>{
    process.stderr.write(error.message+'\n');
    process.exitCode=1;
  });
}
