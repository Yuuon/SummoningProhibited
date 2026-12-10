import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {catalogSession} from '../../dist/v04-shared-runtime-sessions.mjs';
import {emitCandidateComparisons} from './candidate-world-comparison.mjs';
import {sha256} from './producer.mjs';

const row='war.r08', tableLine=53;
const revision='c50b6732462859b19f5c7b1242f884dbd458be6c';
const tableRowSha256='45a023b161a7ad4e779e347c7817d2021bb3b91f2bad4a6fb26c0ffc783960ee';
const ledgerSha256='499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469';
const basePath='dist/v03-expedition.json', additionPath='dist/v03-stage2.json';
const overlayPath='dist/v03-overlay.mjs', tracePath='test/fixtures/trace-camera.json', tablePath='docs/节点大纲.md';
const pins={
  [basePath]:'db63a774c2cbadac9cfddf19ea27341a42a309524218c7308edd3e06a768a606',
  [additionPath]:'2c89d87327d76756b8f1756c891e173c2fee7fbbc85d05d85158440cfa4f026f',
  [overlayPath]:'42e014c124eebaf34a6c6eb10abf58f0da27b1e3e20b299857de0a6ec73ac229',
  [tracePath]:'d136a58b89c6598edaa15066e8968098435ca9aa37381909dc6d09c6d1766840',
  [tablePath]:'fa10308fb074c27c0a7c84513ab0bdf367568821dfe79c66ac8392753bfa44e8',
};
const expect=(condition,path,message)=>{
  if(!condition) throw new Error(row+'/'+path+'：'+message);
};
const atId=id=>id.toLowerCase();
const chainProperties=['dispatch.chain'];

export async function compileExpeditionWitness(root) {
  const pinned=new Map();
  for(const [path,sha] of Object.entries(pins)) {
    const bytes=await readFile(join(root,path));
    expect(sha256(bytes)===sha,path,'固定源 SHA-256 不符');
    pinned.set(path,bytes);
  }
  const ledger=await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url));
  expect(sha256(ledger)===ledgerSha256,'docs/story-migration/ledger.json','固定台账 SHA-256 不符');
  const {rows}=JSON.parse(ledger);
  expect(rows[row]?.status==='running-reference'&&rows[row].references.includes('?expedition=wary')&&
    sha256(pinned.get(tablePath).toString('utf8').split(/\r?\n/)[tableLine-1])===tableRowSha256,
    tablePath+':'+tableLine,'原表行或固定入口不符');
  const base=JSON.parse(pinned.get(basePath)), addition=JSON.parse(pinned.get(additionPath)), overlay=addition.profiles.wary;
  const {stageTwoPack}=await import(pathToFileURL(resolve(root,overlayPath)));
  const source=stageTwoPack(base,addition,'wary');
  const subject=source.identityRule.suspectId;
  const refs=new Map(base.actions.map((action,i)=>[action.id,basePath+'/actions/'+i]));
  for(const [prefix,actions] of [['/common/actions',addition.common.actions],['/profiles/wary/actions',overlay.actions]]) {
    actions.forEach((action,i)=>refs.set(action.id,additionPath+prefix+'/'+i));
  }
  addition.photoTargets.forEach((target,i)=>refs.set('shoot-'+target.evidenceId,additionPath+'/photoTargets/'+i));
  const evidenceRefs=new Map(base.evidence.map((fact,i)=>[fact.id,basePath+'/evidence/'+i]));
  for(const [prefix,evidence] of [['/common/evidence',addition.common.evidence],['/profiles/wary/evidence',overlay.evidence]]) {
    evidence.forEach((fact,i)=>evidenceRefs.set(fact.id,additionPath+prefix+'/'+i));
  }
  addition.photoTargets.forEach((target,i)=>evidenceRefs.set('photo-'+target.evidenceId,additionPath+'/photoTargets/'+i));
  const action=id=>source.actions.find(action=>action.id===id);
  const fact=id=>source.evidence.find(fact=>fact.id===id);
  const mapped={}, choices={};
  function map(action,id,event,outputPointer) {
    expect(refs.has(action.id),String(action.id),'缺原动作指针');
    choices[id]={label:action.label};
    mapped[id]={sourceId:action.id,sourcePointer:refs.get(action.id),event,outputPointer};
  }

  const nodes=source.nodes.map(({id,label,shortLabel,description,x,y,requires,terminal})=>({
    id:atId(id),label,shortLabel,description,x,y,...(requires?{requires}:{}),...(terminal?{terminal}:{}),
  }));
  const links=source.edges.map((edge,i)=>{
    const point=source.hotspots[edge.from].find(point=>point.actions.includes(edge.id));
    expect(point?.kind==='door',basePath+'/edges/'+i,'缺原移动热点');
    const id='move:'+edge.id;
    choices[id]={label:edge.label};
    mapped[id]={sourceId:edge.id,sourcePointer:basePath+'/edges/'+i,event:'moved',outputPointer:'/world/links/'+i};
    return {id:edge.id,from:atId(edge.from),to:atId(edge.to),u:point.u,v:point.v,cost:edge.cost,
      hotspot:{id:atId(point.id),label:point.label},...(edge.requires?{requiresAny:edge.requires}:{}),
      ...(edge.needsAdmission?{requiresVisit:'z04'}:{}),
      ...(edge.departurePeriod?{departure:{period:edge.departurePeriod,record:edge.grant}}:{})};
  });
  const entities=[], hotspots={};
  function entity(id,at,oldPoint,kind,label,extra={}) {
    const point=source.hotspots[at].find(point=>point.id===oldPoint);
    expect(point,basePath+'/hotspots/'+at,'缺原热点 '+oldPoint);
    hotspots[id]=basePath+'/hotspots/'+at+'/'+source.hotspots[at].indexOf(point);
    const entry={id,at:atId(at),label:label??point.label,kind,visualKind:point.kind,u:point.u,v:point.v,...extra};
    entities.push(entry);
    return entry;
  }
  entity('notice','Z01','Z01-0','object');
  entity('courier','Z01','Z01-1','person');
  entity('guard','Z01B','Z01B-0','person');
  entity('gate-window','Z02A','Z02A-0','person');
  entity('shed-clerk','Z03','Z03-0','person');
  entity('medic','Z04','Z04-0','person');
  entity('registrar','Z04','Z04-1','person');
  const guest=entity(subject,'Z05','Z05-0','person',undefined,{summoned:true,comparisons:[]});
  const guestPath='/world/entities/'+entities.indexOf(guest);
  for(const [id,material] of [['match-wrist','medic'],['match-notch','registrar']]) {
    const old=action(id);
    expect(old.requires?.length===1&&old.requires[0]===material&&old.cost===1,refs.get(id),'当面身份比对来源不符');
    guest.comparisons.push({material,result:old.grant});
    map(old,'compare:'+subject+':'+material,'compared',guestPath+'/comparisons/'+(guest.comparisons.length-1));
  }
  const identify=action('identify');
  expect(source.identityRule.proof.join(',')==='wrist-match,notch-match'&&
    source.identityRule.sources.join(',')==='M,R'&&identify.identify,basePath+'/identityRule','独立 M/R 有变');
  map(identify,'verify:'+subject,'identified','/world/negotiation/identity');

  const topics=[];
  for(const [id,target,kind] of [
    ['read-notice','notice','read'],['ask-driver','notice','ask'],['read-receipt','courier','read'],
    ['check-barracks','guard','ask'],
    ['sign-gate','gate-window','ask'],['check-window','gate-window','read'],['compare-waybill','shed-clerk','ask'],
    ['ask-medic','medic','ask'],['ask-registrar','registrar','ask'],['observe-wrist',subject,'read'],
  ]) {
    const old=action(id);
    expect(fact(old.grant)?.source&&entities.some(entity=>entity.id===target&&entity.at===atId(old.at)),
      refs.get(id),'缺现场材料或来源');
    map(old,[kind,target,id].join(':'),'researched','/world/fieldwork/topics/'+topics.length);
    topics.push({id,target,at:atId(old.at),kind,records:[old.grant],requires:old.requires??[],cost:old.cost});
  }
  const shot=action('shoot-receipt');
  expect(shot?.at==='Z01'&&shot.cost===1&&fact(shot.grant)?.derivedFrom==='receipt',
    refs.get('shoot-receipt'),'缺可现场拍摄的回执及来源');
  map(shot,'photograph:courier:'+source.camera.instanceId,'photographed','/world/fieldwork/photos/0');
  const photos=[{id:shot.id,target:'courier',at:atId(shot.at),item:source.camera.instanceId,requires:[],
    result:shot.grant,withoutReading:true}];
  const original=action('take-original'), receiptItem=source.original.item.instanceId;
  expect(original.grant===source.original.heldEvidence&&original.at==='Z01',refs.get(original.id),'缺可携带原件的固定实例');
  const pickups=[{id:original.id,target:'courier',at:atId(original.at),item:receiptItem,requires:original.requires,
    cost:original.cost,result:original.grant}];
  const pickupId=['takeMaterial','courier',original.id].join(':');
  map(original,pickupId,'material-taken','/world/fieldwork/pickups/0');

  const evidence=source.evidence.filter(record=>record.role!=='photo'||record.id===shot.grant).map(record=>({
    ...record,...(source.identityRule.proof.includes(record.id)?{identifies:subject}:{}),
    ...(record.id==='seal'||record.id==='original-seal'?{capabilities:chainProperties}:{}),
    ...(record.id==='medic'?{capabilities:['personal.introduction']}:{}),
    // The old second sentence describes a choice outside this partial.
    ...(record.id==='chains'?{text:record.text.split('。')[0]+'。'}:{}),
  }));
  const input=(id,action,properties,heldItem)=>{
    const factSource=fact(id)?.source;
    expect(factSource&&evidenceRefs.has(id),evidenceRefs.get(id)??id,'缺材料出处');
    return {fact:id,source:factSource,action,properties,...(heldItem?{heldItem}:{})};
  };
  const photo=action('show-receipt-photo'), inspect=action('inspect-seal'), chains=action('compare-chains'),
    courier=action('ask-courier');
  const paper=['paper.number','paper.date'];
  const chainRef=additionPath+'/profiles/wary/actionChanges/compare-chains';
  expect(photo.visibleIf?.join()===shot.grant,refs.get(photo.id),'照片回应缺可见条件');
  expect(courier.requires?.join()==='receipt'&&courier.cost===2&&fact(courier.grant)?.source==='courier',
    refs.get(courier.id),'信使核封缺原回执阅读或有效经手来源');
  expect(inspect.requires?.join()===source.original.heldEvidence&&inspect.afterIdentity,refs.get(inspect.id),'核封缺原件或身份边界');
  expect(chains.requires?.join()==='medic'&&chains.requiresAny?.join()==='seal,original-seal'&&chains.afterIdentity,
    chainRef,'缺医官及两条独立核封来源');
  const show=input('photo-receipt','photograph:courier:'+source.camera.instanceId,paper);
  const read=input('receipt','read:courier:read-receipt',paper);
  const hold=input(source.original.heldEvidence,pickupId,['seal.inspect'],receiptItem);
  const medic=input('medic','ask:medic:ask-medic',['personal.introduction']);
  const seal=input('seal','witnessRead:courier:ask-courier-receipt',chainProperties);
  const wax=input('original-seal','witnessRead:'+subject+':inspect-seal-original',chainProperties);
  const witnessReadings=[
    {id:photo.id,at:atId(photo.at),reader:subject,cost:photo.cost,resultFact:photo.grant,
      resultSource:fact(photo.grant).source,visibleWith:photo.visibleIf,alternatives:[{id:'photo',inputs:[show]}]},
    {id:inspect.id,at:atId(inspect.at),reader:subject,cost:inspect.cost,resultFact:inspect.grant,
      resultSource:fact(inspect.grant).source,requiresIdentity:true,requiresOpened:true,alternatives:[{id:'original',inputs:[hold]}]},
    {id:courier.id,at:atId(courier.at),reader:'courier',cost:courier.cost,resultFact:courier.grant,
      resultSource:fact(courier.grant).source,alternatives:[{id:'receipt',inputs:[read]}]},
    {id:chains.id,at:atId(chains.at),reader:subject,cost:chains.cost,resultFact:chains.grant,
      resultSource:fact(chains.grant).source,requiresIdentity:true,requiresOpened:true,alternatives:[
        {id:'courier',inputs:[medic,seal]},{id:'original',inputs:[medic,wax]},
      ]},
  ];
  for(const [i,rule] of witnessReadings.entries()) for(const [j,variant] of rule.alternatives.entries()) {
    const id=['witnessRead',rule.reader,rule.id+'-'+variant.id].join(':');
    map(action(rule.id),id,'witness-read','/world/witnessReadings/'+i+'/alternatives/'+j);
    if(rule.alternatives.length>1) choices[id].detail=variant.inputs.map(input=>fact(input.fact).label).join('、');
    mapped[id].reception={
      reader:{id:rule.reader,sourcePointer:rule.reader===subject?basePath+'/identityRule/suspectId':hotspots[rule.reader]},
      inputs:variant.inputs.map(input=>({fact:input.fact,source:input.source,
        sourcePointer:evidenceRefs.get(input.fact),acquisitionPointer:mapped[input.action].sourcePointer})),
      result:{fact:rule.resultFact,source:rule.resultSource,sourcePointer:evidenceRefs.get(rule.resultFact)},
      ...(rule.id===chains.id?{overlayPointer:chainRef}:{}),
    };
  }
  const id='war-r08-witness', {base:score,pointsPerUnit}=source.scoringPolicy;
  const inventory=[source.camera,source.original.item].map(item=>({id:item.instanceId,visual:item.itemId,label:item.label,
    origin:item.origin,medium:item.origin==='bureau'?'camera':'original',uses:item.maxUses,x:item.x,y:item.y}));
  const pack={id,configId:id,version:id+'-1',profile:source.profile,title:source.title,publicTitle:source.publicTitle,
    regionId:source.regionId,start:atId(source.start),settlement:atId(source.settlement),timeLimit:source.timeLimit,nodes,
    evaluation:{ordinary:score.other,optimal:score.optimal,parTime:source.parTime,timeWeight:pointsPerUnit},
    world:{entities,links,facts:evidence,inventory,identitySources:2,returnSites:[],fieldwork:{topics,photos,pickups},
      negotiation:{identity:{at:'z05',visibleWith:[],cost:identify.cost},openingOnIdentity:true,offers:[]},witnessReadings},
    story:{choices,locations:[{at:'z05',verified:true,text:overlay.confrontation.description}]},
  };
  const sourceMap={rowId:row,cells:'K8:Q8',compiledScope:'witness-readings-only',source:{revision,files:pins,ledgerSha256,
    selector:'expedition=wary',configId:source.configId,readerVersion:source.version,tableLine,tableRowSha256},
    actions:mapped,hotspots,evidence:Object.fromEntries(evidence.map(record=>[record.id,evidenceRefs.get(record.id)])),
    omitted:[...['wary-neutral','wary-private'].map(id=>({sourceId:id,sourcePointer:refs.get(id),
      reason:'旧动作合并本人决定与送还，局部止于现场核阅'})),
    ...addition.photoTargets.filter(target=>target.evidenceId!=='receipt').map(target=>({
      sourceId:'shoot-'+target.evidenceId,sourcePointer:refs.get('shoot-'+target.evidenceId),reason:'本批仅转换回执核阅涉及的照片',
    }))]};
  try {catalogSession(pack);}
  catch(error) {
    const mapping=error.message.match(/\/world\/witnessReadings\/(\d+)(?:\/alternatives\/(\d+))?/);
    const sourceAction=mapping&&Object.values(mapped).find(entry=>entry.outputPointer===
      '/world/witnessReadings/'+mapping[1]+'/alternatives/'+(mapping[2]??0));
    throw new Error(row+'/'+(sourceAction?.sourcePointer??chainRef)+' '+error.message,{cause:error});
  }
  return {pack,sourceMap,registration:{id,label:source.publicTitle??source.title,localPreview:true}};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const [,,root,out]=process.argv;
  if(!root||!out) throw new Error('Usage: expedition-witness-comparison.mjs FIXED_LEGACY_TREE NEW_OUTPUT_DIR');
  const comparison=await compileExpeditionWitness(root);
  await emitCandidateComparisons(out,[comparison]);
}
