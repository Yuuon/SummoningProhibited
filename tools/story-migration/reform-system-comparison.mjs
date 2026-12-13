import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {catalogSession} from '../../dist/v04-shared-runtime-sessions.mjs';
import {emitCandidateComparisons} from './candidate-world-comparison.mjs';
import {sha256} from './producer.mjs';

const revision='c50b6732462859b19f5c7b1242f884dbd458be6c';
const modulePath='dist/v04-reform-case.mjs';
const pins={
  [modulePath]:'b08a4ebed1c092e57a8a9a21d4b62ad860b8537205d8e83a1bb546b2176e21e9',
  'dist/reform.mjs':'7d4a4fb5aeb31fbcc3eeb646554de5506d2063430d82a5178caf60a920b30803',
  'dist/runtime-entries.mjs':'c792d29c21602f6fe10db2766f09af73f2a4da4b07649a2c0707d9fcbe90b2c0',
  'dist/v1-reform-checkpoint.mjs':'f288ec7bef7f261096b01602287e9554c82840afb38ea403950c6944df49c9aa',
  'dist/case-data.mjs':'98d17b54a4a50c011cfc3cfa0a7de53c6aa0d54911f0cbe2e91cb796ecb3eba1',
  'dist/game.mjs':'f6d03b8c3e4f0ba2bcb9dc787e91543ffe34d431b21c51df9997f76ea2e83f0b',
  'dist/v1-field-data.mjs':'f8acbb71bbd13d3dab9fa0fe986109644a97ca23c1ad4ba7a4bb399bacfa5b63',
  'dist/v1-settlement.mjs':'f48a846f3e558803ef0a31dd9d873e7ea3de7def3e1985ec2aa9935713c25374',
  'dist/seeded-dice.mjs':'c3d893e894e02f5976ad982859af82e81b5bc3a94690cb17ff1ce5a8f3e3a496',
  'docs/REFORM.md':'2bfae3baae71815ba3a0749e6ca969e05cd337c3b119d22d6e75f7dd7ee304a9',
  'docs/节点大纲.md':'fa10308fb074c27c0a7c84513ab0bdf367568821dfe79c66ac8392753bfa44e8',
};
const ledgerSha256='499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469';
const references={
  justice:{rowId:'reform.r04',cells:'AQ4:AW4',line:117,coverageLine:92,
    sha256:'8c902189180338c1d12f8c753ed1708c0153fdbcc2ac0347550b6b57de1d191d',
    operation:'pressure-check',inspectionId:'pressure-check',scope:'public-recheck'},
  wary:{rowId:'reform.r08',cells:'AQ8:AW8',line:121,coverageLine:96,
    sha256:'86666ced70692a91ac2544adda902d5d0683daf03675a495872b12536b1b89e9',
    operation:'offline-loop-test',inspectionId:'offline-check',scope:'device-inspection'},
};
const pointer=part=>part.replaceAll('~','~0').replaceAll('/','~1');

function expect(condition,path,message) {
  if(!condition) throw new Error(path+'：'+message);
}

async function loadReference(root) {
  const files=new Map();
  for(const [name,digest] of Object.entries(pins)) {
    const bytes=await readFile(join(root,name));
    expect(sha256(bytes)===digest,name,'固定源 SHA-256 不符');
    files.set(name,bytes);
  }
  const ledger=await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url));
  expect(sha256(ledger)===ledgerSha256,'docs/story-migration/ledger.json','固定台账 SHA-256 不符');
  const {rows}=JSON.parse(ledger);
  const table=files.get('docs/节点大纲.md').toString('utf8').split(/\r?\n/);
  for(const [profile,ref] of Object.entries(references)) {
    expect(sha256(table[ref.line-1])===ref.sha256&&rows[ref.rowId]?.status==='running-reference'&&
      rows[ref.rowId].references.includes('?reform='+profile),'docs/节点大纲.md:'+ref.line,'原表行或旧入口引用不符');
  }
  const {reformPack}=await import(pathToFileURL(join(root,modulePath)));
  return reformPack;
}

function checkCallbacks(source,rowId) {
  const callbacks=new Set(['/investigation/investigationSpeakerLabel','/investigation/investigationFeedback']);
  function visit(value,path) {
    if(typeof value==='function') expect(callbacks.delete(path),rowId+path,'未映射的源回调');
    else if(value&&typeof value==='object') {
      for(const [name,entry] of Object.entries(value)) visit(entry,path+'/'+pointer(name));
    }
  }
  visit(source,'');
  for(const path of callbacks) expect(false,rowId+path,'固定源回调缺失');
}

function compile(source,ref,{offlineReturn,workerReview}) {
  const {rowId,operation,inspectionId}=ref;
  const isolatedReturn=offlineReturn&&operation==='offline-loop-test';
  const scope=isolatedReturn?'isolated-offline-return':ref.scope;
  const workers=workerReview&&scope==='public-recheck';
  const {profile,investigation:inv,identityRule}=source;
  const proof=identityRule.proof, subject=identityRule.suspectId;
  const sourceActions=new Map(source.actions.map((row,index)=>[row.id,{...row,path:'/actions/'+index}]));
  const action=id=>sourceActions.get(id);
  const condition=action('reform-condition'), ideal=action('ideal'), wish=action('reform-wish');
  const oldPaper=source.evidence.find(f=>f.id===condition.grant);
  const proofAction=action('identify-works-'+subject);
  checkCallbacks(source,rowId);
  const check=(ok,path,message)=>expect(ok,rowId+path,message);
  check(source.id==='reform'&&source.configId==='reform-v04-'+profile&&source.timeLimit===30,'/','旧运行身份不符');
  check(oldPaper?.kind==='fact'&&condition.at&&condition.target&&condition.cost>0,
    condition.path,'缺检验的对象、地点、来源或费用');
  check(wish.target===subject&&source.evidence.find(f=>f.id===wish.grant)?.kind==='claim',
    wish.path,'开谈须记录本人原说法');
  check(proofAction?.candidateId===subject&&proofAction.identify&&ideal.at===wish.at&&ideal.target===subject&&
    ideal.afterIdentity&&ideal.requires?.includes(condition.grant)&&ideal.requires?.includes(wish.grant),
  ideal.path,'原本人、检验、开谈和最好方案绑定不符');
  check(Object.keys(inv.investigationBeatVariants).length===0,'/investigation/investigationBeatVariants','未映射变体');

  const mapped={}, visuals={}, choices={}, scenes=[], evidence=[], topics=[], readings=new Map();
  const links=source.edges.map((edge,i)=>{
    const p=source.hotspots[edge.from].find(point=>point.actions.includes(edge.id));
    check(p?.kind==='door','/edges/'+i,'缺原移动热点');
    const id='move:'+edge.id;
    choices[id]={label:edge.label};
    mapped[id]={sourceId:edge.id,sourcePointer:'/edges/'+i,worldEvent:'moved',outputPointer:'/world/links/'+i};
    return {id:edge.id,from:edge.from,to:edge.to,cost:edge.cost,u:p.u,v:p.v,hotspot:{id:p.id,label:p.label}};
  });
  const actors=new Set(identityRule.candidateCheck.candidates.map(actor=>actor.id));
  const entities=source.nodes.flatMap(({id:at})=>source.hotspots[at].flatMap((point,i)=>{
    if(point.kind==='door'||point.actions.every(id=>action(id)?.entry==='case-file'||action(id)?.wait)) return [];
    const {id,label,kind,u,v}=point;
    visuals[id]='/hotspots/'+at+'/'+i;
    return [{id,at,label,kind:actors.has(id)?'person':'object',visualKind:kind,u,v,...(id===subject?{summoned:true}:{})}];
  }));
  const entityIds=new Set(entities.map(row=>row.id));
  const backdropIds=new Set([...entityIds,...links.map(link=>link.hotspot.id)]);
  const speakerKeys=new Set([inv.investigationThoughtSpeaker,...Object.values(inv.investigationBeats).flat().map(([id])=>id)]);
  const speakers={};
  for(const id of speakerKeys) {
    const label=inv.investigationSpeakerLabel(id), player=id===inv.investigationThoughtSpeaker;
    check(typeof label==='string'&&label&&label===inv.investigationSpeakerLabel(id,{confirmed:true}),
      '/investigation/investigationSpeakerLabel','未映射说话者状态：'+id);
    speakers[id]={label,role:player?'player':'field',mode:player?'thought':'speech',
      ...(entityIds.has(id)?{anchorId:id}:{})};
  }

  function addScene(rule,when,lines) {
    const path='/investigation/investigationBeats/'+rule.id;
    check(Array.isArray(lines)&&lines.length>0&&lines.every(line=>line.length===3&&speakerKeys.has(line[0])&&
      typeof line[1]==='string'&&['thought','speech'].includes(line[2])),path,'未映射原短拍');
    const backdrop=inv.investigationBackdrops[rule.id];
    check(backdrop?.description&&Array.isArray(backdrop.hotspots),'/investigation/investigationBackdrops/'+rule.id,'缺原背景');
    check(JSON.stringify(inv.investigationFeedback(rule,{},{}))==='[]',
      '/investigation/investigationFeedback','未映射源反馈');
    scenes.push({when,lines:lines.map(([speaker,text,mode])=>({speaker,text,mode})),
      backdrop:{...backdrop,hotspots:backdrop.hotspots.filter(point=>backdropIds.has(point.id))}});
    return path;
  }
  function mapAction(rule,id,when,outputPointer,{label=rule.label,lines=inv.investigationBeats[rule.id]}={}) {
    choices[id]={label};
    mapped[id]={sourceId:rule.id,sourcePointer:rule.path,worldEvent:when.event,outputPointer,
      beats:addScene(rule,when,lines),...(rule.grant?{fact:rule.path+'/grant'}:{})};
  }
  for(const id of ['reform-poster','reform-repeat','reform-copy','reform-witness','reform-arrival']) {
    const rule=action(id), verb=rule.group==='talk'?'ask':'read';
    check(rule.grant&&rule.cost>0&&entityIds.has(rule.target),rule.path,'缺原阅读或询问来源');
    mapAction(rule,[verb,rule.target,rule.grant].join(':'),{event:'researched',target:rule.target,variant:rule.grant},
      '/world/fieldwork/topics/'+topics.length);
    topics.push({id:rule.grant,target:rule.target,at:rule.at,kind:verb,records:[rule.grant],
      ...(rule.cost===1?{}:{cost:rule.cost})});
  }
  mapAction(wish,'negotiate:'+subject,{event:'opened',target:subject},'/world/negotiation/opening');
  mapAction(proofAction,'verify:'+subject,{event:'identified',target:subject,outcome:'confirmed'},'/world/identityProof');
  const oldTool=source.inventory.items.find(item=>source.inventory.initial.includes(item.instanceId));
  for(const id of ['scan-echo',...Array.from(actors,actor=>'compare-'+actor)]) {
    const rule=action(id);
    check(rule.type==='use'&&rule.instanceId===oldTool?.instanceId&&rule.grant,rule.path,'缺原工具或检验结果');
    readings.set(rule.target,{medium:'echo',records:[rule.grant],cost:rule.cost,requires:rule.requires??[],once:true});
    mapAction(rule,['use',rule.target,oldTool.instanceId].join(':'),{event:'used',target:rule.target,acquired:rule.grant},
      '/world/entities/'+entities.findIndex(entity=>entity.id===rule.target)+'/reading');
  }
  for(const entity of entities) if(readings.has(entity.id)) entity.reading=readings.get(entity.id);
  for(const [index,fact] of source.evidence.entries()) {
    evidence.push({...fact,...(proof.includes(fact.id)?{identifies:subject}:{})});
  }
  const tests=[{id:inspectionId,at:condition.at,target:condition.target,deviceId:'pressure-system',operation,inputs:[],
    outputFact:oldPaper.id,source:oldPaper.source,cost:condition.cost}];
  mapAction(condition,'testDevice:'+condition.target+':'+inspectionId,
    {event:'device-tested',target:condition.target,variant:inspectionId},'/world/deviceTests/tests/0');
  const cards={...inv.investigationCards};
  const witnesses=[];
  let witnessReadings;
  if(scope==='public-recheck') {
    const [first,...rest]=ideal.outcome.result.split('。');
    const label=ideal.label.split('，')[0], text=first+'。';
    check(Boolean(first&&rest.length>1&&label),ideal.path+'/outcome/result','必须能分出原公开复验结果');
    const id='public-recheck';
    witnesses.push({id:'shift-workers',at:ideal.at});
    tests.push({id,at:ideal.at,target:subject,deviceId:'pressure-system',operation:'public-pressure-recheck',
      inputs:[...ideal.requires],outputFact:id,source:subject,cost:1,recheck:{testId:inspectionId,witnesses:['shift-workers']}});
    evidence.push({id,label,text,kind:'fact',source:subject,sourceLabel:speakers[subject].label});
    cards[id]={lane:'terms',title:label,summary:text,keywords:[label]};
    mapAction(ideal,'testDevice:'+subject+':'+id,{event:'device-tested',target:subject,variant:id,
      ...(workers?{reading:'worker-recheck'}:{})},
      '/world/deviceTests/tests/1',{label,lines:[[inv.investigationThoughtSpeaker,text,'thought']]});
    mapped['testDevice:'+subject+':'+id].sourceSlice=ideal.path+'/outcome/result:sentence-1';
    if(workers) {
      const receiver='shift-workers';
      const witnessRequest=source.evidence.findIndex(fact=>fact.id===wish.grant);
      check(source.evidence[witnessRequest]?.text.includes('先让值班工人当场核对超压')&&
        ideal.detail.includes('告知值班工人风险'),ideal.path+'/detail','缺值班工人实际核阅的旧源');
      entities.push({id:receiver,at:ideal.at,kind:'person',label:'值班工人',u:0.82,v:0.68});
      visuals[receiver]='dist/reform.mjs:17,25';
      evidence.at(-1).capabilities=['pressure.reproduction'];
      witnessReadings=[{id:'worker-recheck',at:ideal.at,reader:receiver,testId:id,resultSource:receiver,
        alternatives:[{id:'current-test',inputs:[{fact:id,source:subject,action:'testDevice:'+subject+':'+id,
          properties:['pressure.reproduction']}]}]}];
      mapped['testDevice:'+subject+':'+id].reception={outputPointer:'/world/witnessReadings/0',
        reader:{id:receiver,sourcePointer:'/evidence/'+witnessRequest+'/text'},
        input:{source:subject,sourcePointer:ideal.path+'/outcome/result:sentence-1',
          priorSourcePointer:condition.path},result:{source:receiver,sourcePointer:ideal.path+'/detail'}};
    }
  }
  const offers=[], returnSites=[], endings=[];
  let returnChannel;
  if(isolatedReturn) {
    const receiver=source.evidence.find(fact=>fact.id===action('reform-poster').grant)?.source;
    const [checked,...rest]=ideal.outcome.result.split('，');
    const label=ideal.detail.split('，')[0];
    check(Boolean(receiver&&checked&&rest.length>0&&label),ideal.path+'/outcome/result','缺原核阅、通道或回执依据');
    returnChannel={id:'onsite-offline',at:ideal.at,deviceId:tests[0].deviceId,testId:inspectionId,
      mode:'offline',receiver};
    returnSites.push({at:ideal.at,policy:'voluntary'});
    const offerId='review-paper';
    offers.push({id:offerId,requires:[oldPaper.id],channel:returnChannel.id});
    mapAction(ideal,'offer:'+subject+':'+offerId,{event:'agreed',target:subject,offer:offerId},
      '/world/negotiation/offers/0',{label,lines:[[inv.investigationThoughtSpeaker,checked+'。','thought']]});
    mapped['offer:'+subject+':'+offerId].sourceSlice=ideal.path+'/outcome/result:clause-1';
    mapAction(ideal,'return:'+subject,{event:'returned',target:subject,basis:'voluntary'},
      '/world/returnChannel',{label:'现场送还'});
    mapped['return:'+subject].sourceSlice=ideal.path+'/outcome/result';
    endings.push({when:{event:'returned',target:subject,basis:'voluntary',offer:offerId},label:ideal.label,
      result:ideal.outcome.result});
  }
  const {scoringPolicy}=source;
  const id=rowId.replace('.','-')+(isolatedReturn?'-offline-comparison':workers?'-worker-review':'-inspection');
  const pack={id,configId:id,version:id+(isolatedReturn?'-2':'-1'),profile,title:source.title,regionId:source.regionId,
    start:source.start,settlement:source.settlement,timeLimit:source.timeLimit,nodes:source.nodes,
    evaluation:{ordinary:scoringPolicy.base.other,optimal:scoringPolicy.base.optimal,parTime:source.parTime,
      timeWeight:scoringPolicy.pointsPerUnit,...(isolatedReturn?{
        best:{basis:'voluntary',offer:offers[0].id,timeWeight:scoringPolicy.pointsPerUnit},
      }:{})},
    world:{entities,links,facts:evidence,identityProof:proof,identitySources:identityRule.candidateCheck.minSources,
      inventory:[{id:oldTool.instanceId,label:oldTool.label,visual:oldTool.itemId,medium:'echo',uses:oldTool.maxUses,x:0,y:0,
        // Keep the frozen, incomplete inspection references byte-identical.
        ...(isolatedReturn?{itemId:oldTool.itemId,origin:oldTool.origin,width:oldTool.width,
          height:oldTool.height,rotatable:oldTool.rotatable}:{})}],
      negotiation:{opening:wish.grant,openingCost:wish.cost,identity:{at:proofAction.at,cost:proofAction.cost,visibleWith:[]},offers},
      returnSites,fieldwork:{topics},deviceTests:{devices:[{id:'pressure-system',access:[condition.at,wish.at]}],witnesses,tests},
      ...(witnessReadings?{witnessReadings}:{}),
      ...(returnChannel?{returnChannel}:{})},
    story:{intro:source.intro,nodes:scenes,choices,speakers,...(isolatedReturn?{endings}:{}),investigation:{investigationCards:cards,
      investigationLanes:inv.investigationLanes,investigationLinks:inv.investigationLinks,investigationLeads:inv.investigationLeads}},
  };
  const used=new Set(Object.values(mapped).map(row=>row.sourceId));
  const omitted=source.actions.filter(a=>!used.has(a.id)).map(a=>({sourceId:a.id,sourcePointer:action(a.id).path,
    reason:a.id==='ideal'?'压缩结案尚未转成独立核交及送还':a.ending?'原替代结案未适配':'原案卷就地指认或等候入口未适配'}));
  if(scope==='public-recheck') omitted.push({sourceId:'ideal',sourcePointer:ideal.path+'/outcome/result:sentences-2+',
    reason:'工约生效、工人行权、本人同意和返程留待独立的裁决与验收'});
  const sourceMap={rowId,cells:ref.cells,compiledScope:workers?'worker-recheck-only':scope,source:{revision,module:modulePath,files:pins,ledgerSha256,
    selector:'reform='+profile,profile,configId:source.configId,readerVersion:'v1-reform-checkpoint-1',
    tableLine:ref.line,tableRowSha256:ref.sha256,coverageLine:ref.coverageLine},
  actions:mapped,omitted,hotspots:visuals,evidence:Object.fromEntries(source.evidence.map((e,i)=>[e.id,'/evidence/'+i])),
  callbacks:{'/investigation/investigationSpeakerLabel':'/story/speakers','/investigation/investigationFeedback':[]}};
  try {catalogSession(pack);}
  catch(error) {
    const sourcePointer=workers&&error.message.includes('/world/witnessReadings')?ideal.path:'/world';
    throw new Error(rowId+sourcePointer+'：'+error.message,{cause:error});
  }
  return {pack,sourceMap,registration:{id,label:pack.title,localPreview:true}};
}

export async function compileReformComparisons(root,{offlineReturn=true,workerReview=false}={}) {
  const reformPack=await loadReference(resolve(root));
  return Object.entries(references).filter(([profile])=>!workerReview||profile==='justice')
    .map(([profile,ref])=>compile(reformPack(profile),ref,{offlineReturn,workerReview}));
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const [,,root,out,flag]=process.argv;
  if(!root||!out||(flag!==undefined&&!['--inspection-only','--worker-review'].includes(flag))) {
    throw new Error('Usage: reform-system-comparison.mjs FIXED_LEGACY_TREE NEW_OUTPUT_DIR [--inspection-only | --worker-review]');
  }
  compileReformComparisons(root,{offlineReturn:flag!=='--inspection-only',workerReview:flag==='--worker-review'})
    .then(packs=>emitCandidateComparisons(out,packs)).catch(error=>{
    process.stderr.write(error.message+'\n');
    process.exitCode=1;
  });
}
