import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {catalogSession} from '../../dist/v04-shared-runtime-sessions.mjs';
import {emitCandidateComparisons} from './candidate-world-comparison.mjs';
import {sha256} from './producer.mjs';

const rowId='desire.r04';
const cells='BO4:BU4';
const id='desire-r04-comparison';
const revision='c50b6732462859b19f5c7b1242f884dbd458be6c';
const modulePath='dist/v04-desire-justice-case.mjs';
const wiringPath='docs/v04-desire-justice.md';
const tablePath='docs/节点大纲.md';
const pins={
  [modulePath]:'24e91672e475161b9c972147a456205a91a9f47753a8b856317b7b88765d8b3a',
  [wiringPath]:'656367d5715637fb0d847cbb00a1631d9a22825cfff264d0f9228695afdf9904',
  [tablePath]:'fa10308fb074c27c0a7c84513ab0bdf367568821dfe79c66ac8392753bfa44e8',
};
const rowSha256='71559064d619659a7ad0150c9552c5335b1f1fa701094b7885f8ff0b614547a1';
const tableLine=168;
const invPath='/investigation/';
const taskStages=['D-J01','D-J01','D-J02','D-J02','D-J03','D-J03','D-J03','D-J04','D-J04','D-J04',
  'D-J05','D-J06A','D-J06A','D-J06B','D-J06B','D-J07','D-J07','D-J08'];
const placeStages={DJ01:'D-J01',DJ02:'D-J02',DJ03:'D-J03',DJ04:'D-J08'};
const expectedActions=[
  ['read-petitions','read'],['ask-witch','ask'],['read-lodging-book','ask'],['read-arrears-notice','read'],
  ['read-delivery-book','ask'],['read-head-lease','read'],['verify-surety','read'],
  ['match-hand','compare','lodging-entry'],['match-clip','compare','delivery-entry'],
  ['confirm-identity','verify'],['hear-protection','negotiate'],['reserve-shelter','prepareProcedure','shelter'],
  ['check-in-lodgers','completeProcedure','shelter'],['prepare-transfer','prepareProcedure','transfer'],
  ['register-transfer','completeProcedure','transfer'],['show-shelter-receipt','offer','shelter'],
  ['show-transfer-receipt','offer','transfer'],['return-writer','return'],
];
const eventFor={read:'researched',ask:'researched',compare:'compared',verify:'identified',negotiate:'opened',
  prepareProcedure:'procedure-prepared',completeProcedure:'procedure-effective',offer:'agreed',return:'returned'};
const directions=['market-entries','follow-petitions','follow-denial','find-courier','find-keeper','compare-in-person',
  'read-notice','open-discussion','find-housing','rooms-reserved','surety-check','draft-transfer','file-transfer',
  'resume-discussion','return-shelter-consent','return-transfer-consent'];
const pointer=key=>key.replaceAll('~','~0').replaceAll('/','~1');
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

function expect(condition,path,reason) {
  if(!condition) throw new Error(rowId+path+'：'+reason);
}

async function readFixedSource(root) {
  const sources={};
  for(const [file,digest] of Object.entries(pins)) {
    const bytes=await readFile(join(root,file));
    expect(sha256(bytes)===digest,'/'+file,'固定来源摘要不符');
    sources[file]=bytes;
  }
  const line=sources[tablePath].toString('utf8').split(/\r?\n/)[tableLine-1];
  expect(sha256(line)===rowSha256,'/'+tablePath+':'+tableLine,'原表行摘要不符');
  // This checked module is standalone. Import the exact bytes that were verified above.
  return (await import('data:text/javascript;base64,'+sources[modulePath].toString('base64'))).default;
}

function assertCallbackInventory(source) {
  const expected=new Set([invPath+'investigationSpeakerLabel',invPath+'investigationFeedback',
    ...expectedActions.map(([oldId])=>invPath+'investigationBackdrops/'+oldId)]);
  function visit(value,path) {
    if(typeof value==='function') expect(expected.delete(path),path,'未映射回调');
    else if(value&&typeof value==='object') for(const [key,entry] of Object.entries(value)) visit(entry,path+'/'+pointer(key));
  }
  visit(source,'');
  for(const path of expected) expect(false,path,'固定回调缺失或已换形');
}

function sampleCallback(path,callback,...args) {
  try {
    return callback(...args);
  } catch(error) {
    throw new Error(rowId+path+'：无法展开固定回调',{cause:error});
  }
}

export async function compileDesireJusticeComparison(root) {
  const source=await readFixedSource(root);
  assertCallbackInventory(source);
  const {actions,edges,evidence,fieldNegotiation:field,investigation:inv,identityRule,confrontation}=source;
  const subject=identityRule.suspectId, negotiationSite=field.returnRule.position;
  const actionById=new Map(actions.map(a=>[a.id,a]));
  const hotspotAt=(at,target)=>source.hotspots[at].find(p=>p.id===target);
  const effectiveFact='protection-in-force', openAction=actionById.get(field.opening.id);
  const consentFacts=Object.keys(field.agreements).map(id=>actionById.get(id).grant);
  expect(source.id==='desire'&&source.profile==='justice'&&source.version==='v04-desire-justice-s1'&&
    source.configId==='desire-justice-s1'&&source.publicTitle!==source.title,'/','来源入口身份不符');
  expect(field.returnRule.targetId===subject&&field.returnRule.position===source.start&&confrontation.at===negotiationSite,
    '/fieldNegotiation/returnRule','核交地点或对象与来源不符');
  expect(Object.keys(inv.investigationBeatVariants).length===0,invPath+'investigationBeatVariants','未映射短拍变体');

  const procedure={id:field.dispute.id,beneficiaries:[{id:'acheng',name:'阿澄'},{id:'misha',name:'弥莎'}],effectiveFact,options:[]};
  const offers=[], choices={}, topics=[], comparisons=[], scripts=[], receipts={}, endings=[], speakerRows={};
  const findings={nodes:[],hotspots:[],edges:[],actions:[],evidence:[],cards:[],lanes:[],relations:[],leads:[],offers:[],callbacks:[]};
  function map(kind,stage,oldId,sourcePointer,worldId,outputPointer,extra={}) {
    findings[kind].push({rowId,cells,stage,sourceSha256:pins[modulePath],oldId,sourcePointer,worldId,outputPointer,...extra});
  }

  const knownSpeakers=new Map([[inv.investigationThoughtSpeaker,{label:'调查员'}],...Object.values(source.hotspots)
    .flat().filter(point=>point.dialogue).map(point=>[point.id,point])]);
  const speakerPath=invPath+'investigationSpeakerLabel';
  const feedbackPath=invPath+'investigationFeedback';
  for(const [speaker,point] of knownSpeakers) {
    const label=sampleCallback(speakerPath,inv.investigationSpeakerLabel,speaker,{confirmed:false});
    const confirmed=sampleCallback(speakerPath,inv.investigationSpeakerLabel,speaker,{confirmed:true});
    expect(label===point.label&&confirmed===(point.confirmedLabel??point.label),speakerPath,
      '未覆盖说话者状态：'+speaker);
    const player=speaker===inv.investigationThoughtSpeaker;
    speakerRows[speaker]={label,role:player?'player':'field',mode:player?'thought':'speech',
      ...(player?{}:{anchorId:speaker}),...(point.confirmedLabel?{confirmedLabel:confirmed}:{})};
  }
  map('callbacks','D-J04','investigationSpeakerLabel',speakerPath,'speakers','/story/speakers',
    {reads:['confirmed'],branches:[false,true]});

  function addScript(action,when,stage) {
    const {id:oldId,at}=action;
    const path=invPath+'investigationBackdrops/'+oldId;
    const beats=inv.investigationBeats[oldId];
    expect(Array.isArray(beats)&&beats.length&&beats.every(beat=>beat.length===2&&knownSpeakers.has(beat[0])&&
      typeof beat[1]==='string'),invPath+'investigationBeats/'+oldId,'未覆盖发言格式或说话者');
    const lines=beats.map(([speaker,text])=>({speaker,text}));
    const here=source.nodes.find(node=>node.id===at);
    const states=[];
    for(const verified of [false,true]) for(const opened of [false,true]) for(const consented of [false,true]) {
      const before={confirmed:verified,confrontation:{opened,receipt:consented?{}:null}};
      const backdrop=sampleCallback(path,inv.investigationBackdrops[oldId],before);
      const description=at===negotiationSite&&opened?
        (consented?confrontation.descriptionVariants[0].description:confrontation.descriptionVariants.at(-1).description):
        here.description;
      const hotspots=source.hotspots[at].map(({actions,confirmedLabel,...point})=>({
        ...point,label:verified?(confirmedLabel??point.label):point.label,
      }));
      expect(equal(backdrop,{description,hotspots}),path,'背景超出已列状态：'+JSON.stringify({verified,opened,consented}));
      expect(equal(sampleCallback(feedbackPath,inv.investigationFeedback,action,before,before),[]),feedbackPath,
        '固定反馈不再为空：'+oldId);
      states.push({verified,opened,consented,backdrop});
    }
    const start=scripts.length;
    if(at!==negotiationSite) scripts.push({when,lines,backdrop:states[0].backdrop});
    else for(const {verified,opened,consented,backdrop} of states) {
      if(!opened&&consented) continue;
      scripts.push({when:{...when,before:{verified,opened,...(opened?{consented}:{})}},lines,backdrop});
    }
    map('callbacks',stage,oldId,path,oldId,'/story/nodes/'+start,{
      reads:['confirmed','confrontation.opened','confrontation.receipt'],
      branches:scripts.slice(start).map(node=>node.when.before??{}),
      outputPointers:scripts.slice(start).map((_,i)=>'/story/nodes/'+(start+i)+'/backdrop'),
    });
    return '/story/nodes/'+start;
  }

  expect(actions.length===expectedActions.length,'/actions','固定动作分母不符');
  for(const [i,action] of actions.entries()) {
    const [oldId,verb,parameter]=expectedActions[i], stage=taskStages[i], path='/actions/'+i;
    expect(action.id===oldId,path,'动作缺少固定映射：'+action.id);
    const {target,at,grant,requires=[],visibleIf=[],detail,cost}=action;
    expect(hotspotAt(at,target)?.actions.includes(oldId),path+'/target','动作与热点不符');
    let command=[verb,target].join(':'), outputPointer;
    const when={event:eventFor[verb],target};
    if(verb==='ask'||verb==='read') {
      command+=':'+oldId;
      when.variant=oldId;
      outputPointer='/world/fieldwork/topics/'+topics.length;
      topics.push({id:oldId,target,at:at.toLowerCase(),kind:verb,records:[grant],requires,visibleWith:visibleIf});
    } else if(verb==='compare') {
      expect(equal(requires,[parameter]),path+'/requires','身份材料引用不符');
      command+=':'+parameter;
      when.acquired=grant;
      outputPointer='/world/entities/'+target+'/comparisons/'+comparisons.length;
      comparisons.push({material:parameter,result:grant});
    } else if(verb==='prepareProcedure') {
      expect(equal(visibleIf,[openAction.grant]),path+'/visibleIf','预案可见性未绑定开谈');
      command+=':'+procedure.id+':'+parameter;
      when.acquired=grant;
      outputPointer='/world/procedures/0/options/'+procedure.options.length;
      procedure.options.push({id:parameter,at:at.toLowerCase(),handler:target,prepareRequires:requires,preparedFact:grant,prepareCost:cost});
    } else if(verb==='completeProcedure') {
      const option=procedure.options.find(row=>row.id===parameter);
      expect(option?.handler===target&&option.at===at.toLowerCase()&&equal(visibleIf,[option.preparedFact])&&
        !requires.length&&grant===effectiveFact&&action.alsoGrant?.length===1&&action.requiresConfirmation===true&&detail,
      path,'生效条件、授予顺序或确认条款不符');
      command+=':'+procedure.id+':'+parameter;
      when.acquired=action.alsoGrant[0];
      option.completeCost=cost;
      option.resultFact=when.acquired;
      outputPointer='/world/procedures/0/options/'+procedure.options.indexOf(option);
    } else if(verb==='offer') {
      const option=procedure.options.find(row=>row.id===parameter);
      const agreement=field.agreements[oldId];
      expect(action.afterIdentity&&action.negotiation==='agree'&&equal(requires,[effectiveFact,option.resultFact])&&
        equal(visibleIf,[option.resultFact]),path,'核交必须绑定对应的已生效方案');
      command+=':'+oldId;
      when.offer=oldId;
      outputPointer='/world/negotiation/offers/'+offers.length;
      offers.push({id:oldId,requires,consent:grant,visibleWith:visibleIf,procedure:{procedureId:procedure.id,optionId:parameter}});
      receipts[oldId]=agreement.receipt;
      endings.push({when:{event:'returned',target,basis:'voluntary',offer:oldId},label:agreement.offer.label,...agreement.outcome,
        handoverSteps:[...agreement.receipt.steps,field.copy.returnedStep]});
      map('offers',stage,oldId,'/fieldNegotiation/agreements/'+oldId,oldId,outputPointer,
        {receipt:'/story/receipts/'+oldId,ending:'/story/endings/'+(endings.length-1)});
    } else if(verb==='verify') {
      expect(action.identify===true,path+'/identify','认人未映射');
      when.outcome='confirmed';
      outputPointer='/world/identitySources';
    } else if(verb==='negotiate') {
      expect(action.afterIdentity&&action.negotiation==='open',path,'开谈未绑定本人');
      outputPointer='/world/negotiation/opening';
    } else {
      expect(action.afterIdentity&&action.negotiation==='return'&&oldId===field.returnRule.actionId,path,'送还未绑定本人');
      when.basis='voluntary';
      outputPointer='/world/returnSites/0';
    }
    if(!['prepareProcedure','completeProcedure'].includes(verb)) expect(cost===(verb==='return'?0:1),path+'/cost','费用不符');
    choices[command]={label:action.label,...(detail?{detail}:{})};
    map('actions',stage,oldId,path,command,outputPointer,
      {choice:'/story/choices/'+command,scene:addScript(action,when,stage),beats:invPath+'investigationBeats/'+oldId,
        ...(action.publicHints?{fieldHintSource:path+'/publicHints'}:{})});
  }
  map('callbacks','D-J01–08','investigationFeedback',feedbackPath,'feedback','/story/nodes',
    {reads:[],branches:[[]]});
  expect(equal(comparisons.map(pair=>pair.result),identityRule.proof)&&equal(comparisons.map(pair=>
    evidence.find(row=>row.id===pair.result).source),identityRule.sources),
  '/identityRule','本人比对的独立来源不符');

  const places=source.nodes.map((node,i)=>{
    const at=node.id.toLowerCase();
    map('nodes',placeStages[node.id],node.id,'/nodes/'+i,at,'/nodes/'+i);
    return {...node,id:at};
  });
  const routes=[];
  const links=edges.map((edge,i)=>{
    const p=source.hotspots[edge.from].find(point=>point.actions.includes(edge.id));
    const from=edge.from.toLowerCase(), to=edge.to.toLowerCase();
    expect(p?.kind==='door'&&edge.cost===1,'/edges/'+i,'移动热点或费用不符');
    choices['move:'+edge.id]={label:edge.label};
    if(edge.entrance) routes.push({id:edge.id,moves:[],entrance:edge.entrance});
    map('edges',placeStages[edge.from],edge.id,'/edges/'+i,'move:'+edge.id,'/world/links/'+i,
      {...(edge.requiresAny?{requirements:'/world/links/'+i+'/requiresAny'}:{}),
        ...(edge.entrance?{entrance:'/world/fieldwork/routes/'+(routes.length-1)+'/entrance'}:{})});
    return {id:edge.id,from,to,cost:edge.cost,u:p.u,v:p.v,hotspot:{id:p.id,label:p.label},
      ...(edge.requiresAny?{requiresAny:edge.requiresAny}:{})};
  });
  const entities=[];
  for(const node of source.nodes) for(const [i,p] of source.hotspots[node.id].entries()) {
    const at=node.id.toLowerCase(), pointPath='/hotspots/'+node.id+'/'+i;
    const {id,label,u,v,kind:visualKind,portraitKind,confirmedLabel}=p;
    const edgeIndex=links.findIndex(link=>link.from===at&&link.hotspot.id===id);
    expect((edgeIndex>=0)===(visualKind==='door'),pointPath,'热点未绑定到对应地点的边');
    map('hotspots',placeStages[node.id],id,pointPath,at+':'+id,
      edgeIndex>=0?'/world/links/'+edgeIndex+'/hotspot':'/world/entities/'+entities.length);
    if(edgeIndex<0) entities.push({id,at,label,u,v,visualKind,kind:p.dialogue?'person':'object',
      ...(portraitKind?{portraitKind}:{}),...(confirmedLabel?{confirmedLabel}:{}),
      ...(id===subject?{summoned:true,comparisons}:{}),
    });
  }
  for(const row of findings.actions) {
    row.outputPointer=row.outputPointer.replace('/entities/'+subject+'/',
      '/entities/'+entities.findIndex(entity=>entity.id===subject)+'/');
  }
  const facts=evidence.map((row,i)=>{
    const action=actions.find(action=>action.grant===row.id||action.alsoGrant?.includes(row.id));
    expect(action,'/evidence/'+i,'未映射材料来源：'+row.id);
    const stage=taskStages[actions.indexOf(action)];
    map('evidence',stage,row.id,'/evidence/'+i,row.id,'/world/facts/'+i);
    map('cards',stage,row.id,invPath+'investigationCards/'+row.id,row.id,'/story/investigation/investigationCards/'+row.id);
    return {...row,...(identityRule.proof.includes(row.id)?{identifies:subject}:{})};
  });
  const factStage=id=>findings.evidence.find(row=>row.oldId===id)?.stage;
  for(const [kind,list] of Object.entries({lanes:inv.investigationLanes,links:inv.investigationLinks,leads:inv.investigationLeads})) {
    list.forEach((row,i)=>{
      const name='investigation'+kind[0].toUpperCase()+kind.slice(1);
      const stage=factStage(row.anchor?.cardId??row.to?.cardId)??(row.lane==='housing'?'D-J05':'D-J01');
      const sourcePointer=invPath+name+'/'+i;
      // Relation lines stay distinct from traversable edges in the source map.
      const group=kind==='links'?'relations':kind;
      map(group,stage,row.id,sourcePointer,row.id,'/story/investigation/'+name+'/'+i,
        kind==='leads'&&directions.includes(row.id)?{publicText:'question'}:{});
    });
  }
  const investigations={
    investigationCards:inv.investigationCards,investigationLanes:inv.investigationLanes,
    investigationLinks:inv.investigationLinks,investigationLeads:inv.investigationLeads.map(row=>
      directions.includes(row.id)?{...row,text:row.question}:row),
  };
  const locations=confrontation.descriptionVariants.map(({requires,description})=>({
    at:negotiationSite.toLowerCase(),facts:requires,fieldOnly:true,text:description,
  }));
  locations.push({at:negotiationSite.toLowerCase(),verified:true,fieldOnly:true,text:confrontation.description});
  const {base,pointsPerUnit}=source.scoringPolicy;
  const best=Object.entries(field.agreements).find(([,row])=>row.tier==='optimal')?.[0];
  expect(source.scoringPolicy.id==='v03-base-time'&&best&&base.optimal===90&&base.other===70&&
    pointsPerUnit===2&&source.parTime===19&&source.timeLimit===32,'/scoringPolicy','固定计分配置不符');
  expect(equal(confrontation.descriptionVariants.map(row=>row.requires),[...consentFacts,openAction.grant].map(id=>[id])),
    '/confrontation/descriptionVariants','当前现场背景分支不符');
  const counts={nodes:places.length,edges:links.length,hotspots:findings.hotspots.length,actions:actions.length,
    evidence:facts.length,beats:Object.keys(inv.investigationBeats).length,lines:Object.values(inv.investigationBeats).flat().length,
    cards:Object.keys(inv.investigationCards).length,lanes:inv.investigationLanes.length,relations:inv.investigationLinks.length,
    leads:inv.investigationLeads.length,offers:offers.length,callbacks:findings.callbacks.length};
  const expected={nodes:4,edges:4,hotspots:11,actions:18,evidence:17,beats:18,lines:35,cards:17,lanes:2,relations:8,leads:17,
    offers:2,callbacks:20};
  for(const [key,value] of Object.entries(expected)) expect(counts[key]===value,'/'+key,'固定分母不符');

  const pack={id,configId:id,version:id+'-1',title:source.title,publicTitle:source.publicTitle,profile:source.profile,
    regionId:source.regionId,start:source.start.toLowerCase(),settlement:source.settlement.toLowerCase(),
    timeLimit:source.timeLimit,nodes:places,
    evaluation:{ordinary:base.other,optimal:base.optimal,parTime:source.parTime,timeWeight:pointsPerUnit,
      best:{basis:'voluntary',offer:best,timeWeight:pointsPerUnit}},
    world:{entities,facts,links,inventory:[],identitySources:identityRule.sources.length,fieldwork:{topics,routes},
      returnSites:[{at:negotiationSite.toLowerCase(),policy:'voluntary'}],procedures:[procedure],
      negotiation:{opening:openAction.grant,offers}},
    story:{choices,nodes:scripts,speakers:speakerRows,investigation:investigations,locations,receipts,endings,
      negotiation:{dispute:field.dispute,opening:field.opening,offers:Object.fromEntries(Object.entries(field.agreements)
        .map(([id,row])=>[id,row.offer])),copy:field.copy}},
  };
  catalogSession(pack);
  const sourceMap={rowId,cells,kind:'isolated-comparison',source:{revision,file:modulePath,sha256:pins[modulePath],files:pins,
    tableLine,tableRowSha256:rowSha256,caseId:source.id,profile:source.profile,configId:source.configId,version:source.version,
    selector:'desire=justice'},counts,...findings,fields:{
    '/identityRule':'/world/identitySources','/confrontation':'/story/locations',
    '/fieldNegotiation/dispute':'/story/negotiation/dispute','/fieldNegotiation/opening':'/story/negotiation/opening',
    '/fieldNegotiation/copy':'/story/negotiation/copy','/fieldNegotiation/copy/returnedStep':'/story/endings',
    '/fieldNegotiation/returnRule':'/world/returnSites/0','/scoringPolicy':'/evaluation',
    '/parTime':'/evaluation/parTime','/timeLimit':'/timeLimit',
  }};
  return {pack,sourceMap,registration:{id,label:source.publicTitle,localPreview:true}};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const [,,root,out]=process.argv;
  if(!root||!out) throw new Error('Usage: desire-r04-comparison.mjs FIXED_LEGACY_TREE NEW_OUTPUT_DIR');
  compileDesireJusticeComparison(root).then(result=>emitCandidateComparisons(out,[result])).catch(error=>{
    process.stderr.write(error.message+'\n');
    process.exitCode=1;
  });
}
