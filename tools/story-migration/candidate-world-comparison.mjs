import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {basename,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {catalogSession} from '../../dist/v04-shared-runtime-sessions.mjs';
import {digest,json,sha256} from './producer.mjs';

const eventFor={talk:'talked',observe:'observed',sign:'signed',verify:'identified',negotiate:'opened',
  raise:'refused',offer:'agreed',return:'returned',dispatch:'relief-dispatched',takeover:'relief-on-post',
  check:'compared',transfer:'transferred'};
const investigationKeys=['investigationLanes','investigationCards','investigationLeads','investigationLinks'];

export function compileCandidateComparison(bytes,row,ledgerRow,mapping) {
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
  const observations=new Map(), questions=new Map(), checks=new Map(), refusals=[], offers=[];
  const choices={}, scenes=[], receipts={}, endings=[];
  const mappedActions={}, mappedEdges={};
  let undertaking, relief, transfer;
  for(const [index,action] of source.actions.entries()) {
    const [verb,sourceId]=mapping.actions[index];
    const path='/actions/'+index;
    const {target,at,grant,requires=[],negotiation,identify,afterIdentity,label,detail}=action;
    const validCost=['dispatch','takeover'].includes(verb)?Number.isSafeInteger(action.cost)&&action.cost>0:
      action.cost===(verb==='return'?0:1);
    check(action.id===sourceId&&validCost&&action.entry==='hotspot'&&
      source.hotspots[at].some(p=>p.id===target&&p.actions.includes(sourceId))&&
      requires.every(fact=>facts.has(fact))&&(!grant||facts.has(grant)),path,'动作、现场、时数或材料不符');
    const common=['id','at','target','cost','entry','label','detail','publicHints'];
    const fields={talk:['category','grant'],observe:['category','grant'],sign:['category','requires','grant'],
      raise:['category','requires','afterIdentity','grant'],verify:['identify'],negotiate:['afterIdentity','negotiation','category'],
      offer:['afterIdentity','negotiation','category','requires'],return:['afterIdentity','negotiation'],
      dispatch:['category','requires','grant'],takeover:['category','requires','grant'],
      check:['category','requires','grant'],transfer:['category','requires','grant']};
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
      case 'dispatch':
        check(mapping.relief&&!relief&&action.category==='talk'&&facts.get(grant)?.kind==='fact',
          path,'缺独立调派来源');
        relief={unit:mapping.relief.unit,dispatchAt:id(at),dispatcher:id(target),dispatchRequires:requires.map(id),
          dispatchFact:id(grant),dispatchCost:action.cost};
        break;
      case 'takeover':
        check(relief&&!relief.postAt&&action.category==='talk'&&facts.get(grant)?.kind==='fact'&&
          requires.map(id).includes(relief.dispatchFact),path,'岗位核验须绑定原调派');
        Object.assign(relief,{postAt:id(at),postTarget:id(target),takeoverRequires:requires.map(id),onPostFact:id(grant),
          takeoverCost:action.cost});
        break;
      case 'check':
        check(!checks.has(target)&&action.category==='inspect'&&requires.length===1&&facts.get(grant)?.kind==='fact',
          path,'缺现场比对材料或结果');
        checks.set(target,[{material:id(requires[0]),result:id(grant),showMissing:true}]);
        when.acquired=id(grant);
        break;
      case 'transfer':
        check(mapping.transfer&&!transfer&&facts.get(grant)?.kind==='fact'&&requires.includes(mapping.transfer.allocation.warrant),
          path,'兑付须引用原核拨与实收事实');
        transfer={...mapping.transfer,at:id(at),target:id(target),handler:id(target),recipient:id(subject),
          present:[id(target),id(subject)],requires:requires.map(id),receipt:id(grant),cost:action.cost,immediate:false};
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
          (!mapping.undertaking||undertaking&&requires.map(id).includes(undertaking.receiptFact))&&
          (!mapping.relief||relief?.postAt&&requires.map(id).includes(relief.onPostFact))&&
          (!mapping.transfer||transfer&&requires.map(id).includes(transfer.receipt)),
        path,'同意缺少原包授权或前置步骤');
        when.offer=id(sourceId);
        offers.push({id:when.offer,requires:requires.map(id),visibleWith:[],
          ...(undertaking?{undertaking:undertaking.id}:{}),...(relief?{relief:relief.unit}:{}),
          ...(transfer?{transfer:transfer.id}:{})});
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
    const runtimeId=[verb==='check'?'compare':verb,id(target),
      verb==='raise'?id(grant):verb==='check'?id(requires[0]):when.offer].filter(Boolean).join(':');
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
  check(Boolean(undertaking)===Boolean(mapping.undertaking)&&Boolean(relief?.postAt)===Boolean(mapping.relief)&&
    Boolean(transfer)===Boolean(mapping.transfer)&&offers.length===1,'/fieldNegotiation','现场处置与映射不符');
  check(identityRule.proof.length===2&&identityRule.sources.length===2&&
    new Set(identityRule.proof.map(fact=>facts.get(fact)?.source)).size===2&&
    identityRule.proof.every(fact=>facts.get(fact)?.kind==='fact'&&identityRule.sources.includes(facts.get(fact).source)),
  '/identityRule','未取得原两份独立身份材料绑定');

  const layouts={};
  const provenance=new Map();
  if(undertaking) provenance.set(undertaking.signer,facts.get(undertaking.receiptFact).source);
  if(relief) {
    provenance.set(relief.dispatcher,facts.get(relief.dispatchFact).source);
    provenance.set(relief.postTarget,facts.get(relief.onPostFact).source);
  }
  const entities=source.nodes.flatMap(({id:at})=>source.hotspots[at].flatMap((p,index)=>{
    if(!p.actions.some(actionId=>sourceActions.has(actionId))) return [];
    const {id:ref,label,portraitKind,dialogue,confirmedLabel,u,v,kind}=p;
    layouts[id(ref)]='/hotspots/'+at+'/'+index;
    return [{id:id(ref),at:id(at),label,u,v,kind:dialogue?'person':'object',visualKind:kind,
      ...(portraitKind?{portraitKind}:{}),...(confirmedLabel?{confirmedLabel}:{}),
      ...(questions.has(ref)?{testimony:questions.get(ref)}:{}),...(observations.has(ref)?{records:observations.get(ref)}:{}),
      ...(checks.has(ref)?{checks:checks.get(ref)}:{}),
      ...(ref===subject?{summoned:true}:{}),
      ...(provenance.has(id(ref))?{evidenceSource:provenance.get(id(ref))}:{})}];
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
    world:{entities,links,inventory:[],...(undertaking?{undertaking}:{}),...(relief?{relief}:{}),
      ...(transfer?{transfer}:{}),refusals,negotiation:{offers},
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
    ...(mapping.draftDifferences?{draftDifferences:mapping.draftDifferences}:{}),
  };
  return {pack,sourceMap,registration:{id:packId,label:pack.title,localPreview:true}};
}

export async function writeCandidateComparisons(root,out,mappings) {
  const outline=await readFile(new URL('../../docs/节点大纲.md',import.meta.url));
  if(sha256(outline)!=='fa10308fb074c27c0a7c84513ab0bdf367568821dfe79c66ac8392753bfa44e8') {
    throw new Error('原表摘要不符：docs/节点大纲.md');
  }
  const {rows}=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url),'utf8'));
  const comparisons=[];
  for(const [row,mapping] of Object.entries(mappings)) {
    const ledgerRow=rows[row];
    comparisons.push(compileCandidateComparison(await readFile(join(root,ledgerRow.candidate.file)),row,ledgerRow,mapping));
  }
  return emitCandidateComparisons(out,comparisons);
}

export async function emitCandidateComparisons(out,comparisons) {
  const manifest=[], registration=[], outputs={};
  for(const {pack,sourceMap,registration:entry} of comparisons) {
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

export function runCandidateComparison(url,mappings) {
  if(!process.argv[1]||pathToFileURL(resolve(process.argv[1])).href!==url) return;
  const [, , root,out]=process.argv;
  if(!root||!out) {
    process.stderr.write(`Usage: ${basename(fileURLToPath(url))} CANDIDATE_DATA NEW_OUTPUT_DIR\n`);
    process.exitCode=1;
    return;
  }
  writeCandidateComparisons(root,out,mappings).catch(error=>{
    process.stderr.write(error.message+'\n');
    process.exitCode=1;
  });
}
