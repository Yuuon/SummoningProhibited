import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {catalogSession} from '../../dist/v04-shared-runtime-sessions.mjs';
import {digest,json,sha256} from './producer.mjs';

const mappings={
  'triumph.r06':{
    cells:'AA6:AG6',sha256:'fb383f4e140f75417aba9d1cba6061bffdb08d4a493805ce8799416a63642b3b',
    undertaking:{id:'banner-custody',subjectOfTransfer:'repaired-banner'},
    actions:[['talk','act_ask_unclaimed_banner'],['observe','act_inspect_repair_crest'],
      ['observe','act_inspect_banner_receipt'],['observe','act_inspect_war_end'],['observe','act_inspect_demob_roster'],
      ['observe','act_inspect_oath_expiry'],['observe','act_inspect_ceremonial_draft'],['sign','act_witness_flag_return'],
      ['verify','act_identify_hero'],['negotiate','act_talk_hero'],['raise','act_urge_leave_hero'],
      ['raise','act_show_draft_hero'],['offer','act_confirm_handover_hero'],['return','act_repatriate_hero']],
  },
  'triumph.r07':{
    cells:'AA7:AG7',sha256:'9132df2d904536a3c607f98fc07a01c0b219a8b5dd23d75e489d360bc12edb84',
    undertaking:{id:'roster-custody',subjectOfTransfer:'roster-and-promises'},
    actions:[['talk','act_ask_ceremonial_proxy'],['observe','act_inspect_proxy_register'],['raise','act_urge_public_leave'],
      ['observe','act_inspect_veteran_imprint'],['observe','act_inspect_fallen_roster'],['sign','act_arrange_roster_handover'],
      ['observe','act_inspect_parting_draft'],['verify','act_identify_captain'],['negotiate','act_talk_captain'],
      ['raise','act_persuade_without_handover'],['offer','act_present_handover_captain'],['return','act_repatriate_captain']],
  },
};

const eventFor={talk:'talked',observe:'observed',sign:'signed',verify:'identified',negotiate:'opened',
  raise:'refused',offer:'agreed',return:'returned'};
const investigationKeys=['investigationLanes','investigationCards','investigationLeads','investigationLinks'];

export function compileTriumphComparison(bytes,row,ledgerRow,mapping) {
  function check(condition,path,message) {
    if(!condition) throw new Error(`${row}${path}：${message}`);
  }
  const {candidate}=ledgerRow??{};
  check(ledgerRow?.status==='isolated-candidate'&&candidate?.sha256===mapping.sha256&&
    sha256(bytes)===mapping.sha256,'/','原包字节与固定台账不符');
  const source=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  check(source.id===candidate.id&&source.version===candidate.version,'/','案包身份与台账不符');
  const {identityRule,fieldNegotiation,investigation}=source;
  const subject=identityRule.suspectId;
  const {opening,returnRule,agreements,copy}=fieldNegotiation;
  const facts=new Map(source.evidence.map(fact=>[fact.id,fact]));
  const names=new Map(), usedIds=new Map();
  function id(value) {
    if(names.has(value)) return names.get(value);
    const normalized=value.toLowerCase().replace(/[^a-z0-9_-]+/g,'-');
    check(/^[a-z][a-z0-9_-]*$/.test(normalized)&&!usedIds.has(normalized),'/','标识无效或转换冲突 '+value);
    names.set(value,normalized);
    usedIds.set(normalized,value);
    return normalized;
  }
  check(source.actions.length===mapping.actions.length&&
    Object.keys(investigation.investigationBeats).length===source.actions.length,'/actions','动作或短拍分母与映射不符');
  const sourceActions=new Map();
  const observations=new Map(), questions=new Map(), refusals=[], offers=[];
  const choices={}, scenes=[], receipts={}, endings=[];
  const mappedActions={}, mappedEdges={};
  let undertaking;
  for(const [index,action] of source.actions.entries()) {
    const [verb,sourceId]=mapping.actions[index];
    const path='/actions/'+index;
    const {target,at,grant,requires=[],negotiation,identify,afterIdentity,label,detail}=action;
    check(action.id===sourceId&&action.cost===(verb==='return'?0:1)&&action.entry==='hotspot'&&
      source.hotspots[at].some(p=>p.id===target&&p.actions.includes(sourceId))&&
      requires.every(fact=>facts.has(fact))&&(!grant||facts.has(grant)),path,'动作、现场、时数或材料不符');
    const common=['id','at','target','cost','entry','label','detail','publicHints'];
    const fields={talk:['category','grant'],observe:['category','grant'],sign:['category','requires','grant'],
      raise:['category','requires','afterIdentity','grant'],verify:['identify'],negotiate:['afterIdentity','negotiation','category'],
      offer:['afterIdentity','negotiation','category','requires'],return:['afterIdentity','negotiation']};
    check(Object.keys(action).every(key=>common.includes(key)||fields[verb].includes(key)),path,'动作含未映射字段');
    if(['verify','negotiate','offer','return'].includes(verb)) check(target===subject&&at===returnRule.position&&
      (verb==='verify'?identify===true:afterIdentity===true),path,'现场本人身份或条件不符');
    const when={event:eventFor[verb],target:id(target)};
    switch(verb) {
      case 'talk':
      case 'observe': {
        check(grant&&action.category===(verb==='talk'?'talk':'inspect'),path,'普通动作类型不符');
        const table=verb==='talk'?questions:observations;
        check(!table.has(target),path,'同一热点有未区分的普通回应');
        table.set(target,[id(grant)]);
        break;
      }
      case 'sign':
        check(!undertaking&&requires.length===2&&facts.get(grant)?.kind==='fact',path,'缺签收材料或签收凭据');
        undertaking={...mapping.undertaking,signer:id(target),at:id(at),requires:requires.map(id),
          receiptFact:id(grant),cost:action.cost};
        break;
      case 'raise':
        check(facts.get(grant)?.kind==='claim',path,'拒绝回应只能记录原陈述');
        refusals.push({id:id(grant),target:id(target),requires:requires.map(id),afterIdentity:afterIdentity===true,claim:id(grant)});
        when.acquired=id(grant);
        break;
      case 'verify':
        when.outcome='confirmed';
        break;
      case 'negotiate':
        check(negotiation==='open'&&sourceId===opening.id,path,'开谈契约不符');
        break;
      case 'offer': {
        const agreement=agreements[sourceId];
        check(negotiation==='agree'&&agreement?.tier==='optimal'&&candidate.agreements.includes(sourceId)&&
          undertaking&&requires.map(id).includes(undertaking.receiptFact),path,'同意缺少实际签收或固定授权');
        when.offer=id(sourceId);
        offers.push({id:when.offer,requires:requires.map(id),visibleWith:[],undertaking:undertaking.id});
        receipts[when.offer]=agreement.receipt;
        endings.push({when:{event:'returned',target:id(subject),basis:'voluntary',offer:when.offer},
          label:agreement.offer.label,...agreement.outcome,handoverSteps:[...agreement.receipt.steps,copy.returnedStep]});
        break;
      }
      case 'return':
        check(negotiation==='return'&&sourceId===returnRule.actionId&&target===returnRule.targetId,path,'送还地点或目标不符');
        when.basis='voluntary';
        break;
    }
    const runtimeId=[verb,id(target),verb==='raise'?id(grant):when.offer].filter(Boolean).join(':');
    const beats=investigation.investigationBeats[sourceId];
    const backdrop=investigation.investigationBackdrops[sourceId];
    check(Array.isArray(beats)&&beats.length>0,path,'缺原短拍');
    mappedActions[runtimeId]={id:sourceId,path,beats:'/investigation/investigationBeats/'+sourceId,
      story:'/story/nodes/'+scenes.length,...(backdrop?{backdrop:'/investigation/investigationBackdrops/'+sourceId}:{})};
    choices[runtimeId]={label,...(detail?{detail}:{})};
    scenes.push({when,lines:beats.map(([speaker,text,mode])=>({speaker:id(speaker),text,...(mode?{mode}:{})})),
      ...(backdrop?{backdrop:{...backdrop,hotspots:backdrop.hotspots.map(point=>({...point,id:id(point.id)}))}}:{})});
    sourceActions.set(sourceId,action);
  }
  check(undertaking&&offers.length===1,'/fieldNegotiation','须有一次签收及一个本人同意方案');
  check(identityRule.proof.length===2&&identityRule.sources.length===2&&
    new Set(identityRule.proof.map(fact=>facts.get(fact)?.source)).size===2&&
    identityRule.proof.every(fact=>facts.get(fact)?.kind==='fact'&&identityRule.sources.includes(facts.get(fact).source)),
  '/identityRule','未取得原两份独立身份材料绑定');

  const layouts={};
  const entities=source.nodes.flatMap(({id:at})=>source.hotspots[at].flatMap((p,index)=>{
    if(!p.actions.some(actionId=>sourceActions.has(actionId))) return [];
    const {id:ref,label,portraitKind,dialogue,confirmedLabel,u,v,kind}=p;
    layouts[id(ref)]='/hotspots/'+at+'/'+index;
    return [{id:id(ref),at:id(at),label,u,v,kind:dialogue?'person':'object',visualKind:kind,
      ...(portraitKind?{portraitKind}:{}),...(confirmedLabel?{confirmedLabel}:{}),
      ...(questions.has(ref)?{testimony:questions.get(ref)}:{}),...(observations.has(ref)?{records:observations.get(ref)}:{}),
      ...(ref===subject?{summoned:true}:{}),
      ...(id(ref)===undertaking.signer?{evidenceSource:facts.get(undertaking.receiptFact).source}:{})}];
  }));
  const links=source.edges.map(({id:ref,from,to,cost,label},index)=>{
    const points=source.hotspots[from].filter(point=>point.actions.includes(ref));
    check(points.length===1,'/edges/'+index,'缺唯一移动热点');
    const [point]=points;
    const runtimeId='move:'+id(ref);
    mappedEdges[runtimeId]={id:ref,path:'/edges/'+index,hotspot:'/hotspots/'+from+'/'+source.hotspots[from].indexOf(point)};
    choices[runtimeId]={label};
    return {id:id(ref),from:id(from),to:id(to),cost,u:point.u,v:point.v,hotspot:{id:id(point.id),label:point.label}};
  });
  const speakers=Object.fromEntries(Object.entries(investigation.investigationSpeakers).map(([ref,speaker])=>
    [id(ref),{...speaker,...(speaker.anchorId?{anchorId:id(speaker.anchorId)}:{})}]));
  // These fixed inputs already use valid evidence IDs, including inside board links.
  check(source.evidence.every(fact=>id(fact.id)===fact.id),'/evidence','证据标识须与案卷引用一致');
  const packId=source.id+'-comparison';
  const weight=source.scoringPolicy.pointsPerUnit;
  const pack={
    id:packId,configId:packId,version:packId+'-1',profile:source.profile,title:source.title,regionId:source.regionId,
    start:id(source.start),settlement:id(source.settlement),timeLimit:source.timeLimit,
    nodes:source.nodes.map(node=>({...node,id:id(node.id)})),
    evaluation:{ordinary:source.scoringPolicy.base.other,optimal:source.scoringPolicy.base.optimal,
      parTime:source.parTime,timeWeight:weight,best:{basis:'voluntary',offer:offers[0].id,timeWeight:weight}},
    world:{entities,links,inventory:[],undertaking,refusals,negotiation:{offers},
      identitySources:identityRule.sources.length,identityProof:identityRule.proof.map(id),
      facts:source.evidence.map(fact=>({...fact,...(identityRule.proof.includes(fact.id)?{identifies:id(subject)}:{})})),
      returnSites:[{at:id(returnRule.position),policy:'voluntary'}]},
    story:{intro:source.intro,choices,nodes:scenes,speakers,receipts,endings,
      investigation:Object.fromEntries(investigationKeys.map(key=>[key,investigation[key]]))},
  };
  try { catalogSession(pack); } catch(error) { throw new Error(`${row}/world：${error.message}`,{cause:error}); }
  const sourceMap={kind:'isolated-comparison',row,cells:mapping.cells,
    source:{file:candidate.file,sha256:candidate.sha256,version:source.version,id:source.id,configId:source.configId},
    target:{caseId:packId,selector:'case='+packId},
    actions:mappedActions,edges:mappedEdges,layouts,
    locations:Object.fromEntries(source.nodes.map((node,index)=>[id(node.id),'/nodes/'+index])),
    identity:'/identityRule',speakers:'/investigation/investigationSpeakers',
    investigation:Object.fromEntries(investigationKeys.map(key=>[key,'/investigation/'+key])),
    agreements:{[offers[0].id]:'/fieldNegotiation/agreements/'+candidate.agreements[0]},
  };
  return {pack,sourceMap,registration:{id:packId,label:pack.title,localPreview:true}};
}

async function main(root,out) {
  if(!root||!out) throw new Error('Usage: triumph-comparison.mjs CANDIDATE_DATA NEW_OUTPUT_DIR');
  const {rows}=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url),'utf8'));
  const manifest=[], registration=[], outputs={};
  for(const [row,mapping] of Object.entries(mappings)) {
    const ledgerRow=rows[row];
    const {pack,sourceMap,registration:entry}=compileTriumphComparison(
      await readFile(join(root,ledgerRow.candidate.file)),row,ledgerRow,mapping);
    const path='cases/'+pack.id+'.json';
    const packSha256=digest(pack);
    manifest.push({contract:'system-exploration',caseId:pack.id,configId:pack.configId,packVersion:pack.version,
      packSha256,readerVersion:'1',bundleSha256:digest({packSha256,sourceMap}),path});
    outputs[path]=pack;
    outputs['source-maps/'+pack.id+'.json']=sourceMap;
    registration.push(entry);
  }
  await mkdir(out);
  for(const sub of ['cases','source-maps']) await mkdir(join(out,sub));
  for(const [path,data] of Object.entries({...outputs,'manifest.json':manifest,'comparison-entry.json':registration})) {
    await writeFile(join(out,path),json(data),{flag:'wx'});
  }
  process.stdout.write(json({kind:'isolated-comparison',manifestSha256:digest(manifest),manifest}));
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  main(process.argv[2],process.argv[3]).catch(error=>{
    process.stderr.write(error.message+'\n');
    process.exitCode=1;
  });
}
