import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {catalogSession} from '../../dist/v04-shared-runtime-sessions.mjs';
import {readerVersionForPack} from '../unified/consumer-core.mjs';
import {emitCandidateComparisons} from './candidate-world-comparison.mjs';
import {sha256} from './producer.mjs';

const rowId='war.r07', revision='c50b6732462859b19f5c7b1242f884dbd458be6c';
const basePath='dist/v03-expedition.json', stagePath='dist/v03-stage2.json';
const overlayPath='dist/v03-overlay.mjs', tablePath='docs/节点大纲.md';
const files={
  [basePath]:'db63a774c2cbadac9cfddf19ea27341a42a309524218c7308edd3e06a768a606',
  [stagePath]:'2c89d87327d76756b8f1756c891e173c2fee7fbbc85d05d85158440cfa4f026f',
  [overlayPath]:'42e014c124eebaf34a6c6eb10abf58f0da27b1e3e20b299857de0a6ec73ac229',
  [tablePath]:'fa10308fb074c27c0a7c84513ab0bdf367568821dfe79c66ac8392753bfa44e8',
};
const ledgerSha256='499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469';
const tableLine=[52,270,322];
const tableRowSha256=['9808900a3bdcbb9e04a54cc84be49063c66309007687ed761dc5d01e9614ec30',
  '977366e230c00085e39be4f777cab0999c619d8dac0d6623eb03db9bb887afb2',
  'af6dd05a23a2c924da01e44ada591278a78e0c9350dc5e75a809402c1ac86e3a'];
const profilePath=stagePath+'#/profiles/indecisive', selector='expedition=indecisive';
const check=(ok,path,message)=>{if(!ok) throw new Error(rowId+' '+path+'：'+message);};

export async function compileExpeditionChoice(root) {
  const pinned=new Map();
  for(const [path,digest] of Object.entries(files)) {
    const bytes=await readFile(join(root,path));
    check(sha256(bytes)===digest,path,'固定源字节不符');
    pinned.set(path,bytes);
  }
  const ledger=await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url));
  check(sha256(ledger)===ledgerSha256,'docs/story-migration/ledger.json','固定台账不符');
  const table=pinned.get(tablePath).toString('utf8').split(/\r?\n/);
  check(JSON.parse(ledger).rows[rowId].references.includes('?'+selector)&&
    tableLine.every((line,i)=>sha256(table[line-1])===tableRowSha256[i]),tablePath,'粮仓改稿原表行或旧入口不符');
  const base=JSON.parse(pinned.get(basePath)), additions=JSON.parse(pinned.get(stagePath)), overlay=additions.profiles.indecisive;
  const {stageTwoPack}=await import(pathToFileURL(resolve(root,overlayPath)));
  const source=stageTwoPack(base,additions,'indecisive');
  const {suspectId:subject,proof,sources}=source.identityRule;
  const lower=id=>id.toLowerCase();
  const actions=new Map(source.actions.map(action=>[action.id,action])), facts=new Map(source.evidence.map(fact=>[fact.id,fact]));
  const pointers=new Map(base.actions.map((a,i)=>[a.id,basePath+'#/actions/'+i]));
  additions.common.actions.forEach((action,i)=>pointers.set(action.id,stagePath+'#/common/actions/'+i));
  overlay.actions.forEach((action,i)=>pointers.set(action.id,profilePath+'/actions/'+i));
  const factPointers=new Map(base.evidence.map((fact,i)=>[fact.id,basePath+'#/evidence/'+i]));
  additions.common.evidence.forEach((fact,i)=>factPointers.set(fact.id,stagePath+'#/common/evidence/'+i));
  overlay.evidence.forEach((fact,i)=>factPointers.set(fact.id,profilePath+'/evidence/'+i));
  additions.photoTargets.forEach((target,i)=>{
    const path=stagePath+'#/photoTargets/'+i;
    pointers.set('shoot-'+target.evidenceId,path);
    factPointers.set('photo-'+target.evidenceId,path);
  });
  const choices={}, mapped={}, hotspots={};
  const pointFor=action=>source.hotspots[action.at]?.find(point=>point.actions.includes(action.id));
  function pointPointer(at,point) {
    return basePath+'#/hotspots/'+at+'/'+source.hotspots[at].indexOf(point);
  }
  function bind(old,id,output,detail={}) {
    const point=pointFor(old);
    check(point&&pointers.has(old.id),old.id,'缺原动作与热点');
    choices[id]={label:old.label};
    mapped[id]={sourceId:old.id,sourcePointer:pointers.get(old.id),hotspot:pointPointer(old.at,point),outputPointer:output,...detail};
  }

  const entities=[];
  function entity(id,at,pointId,kind='person',label,offset=0) {
    const point=source.hotspots[at].find(point=>point.id===pointId);
    check(point,pointId,'缺原热点');
    hotspots[id]=pointPointer(at,point);
    const entity={id,at:lower(at),kind,label:label??point.label,visualKind:point.kind,u:point.u+offset,v:point.v};
    entities.push(entity);
    return entity;
  }
  entity('notice','Z01','Z01-0','object');
  entity('courier','Z01','Z01-1');
  entity('guard','Z01B','Z01B-0');
  entity('gate-window','Z02A','Z02A-0');
  entity('shed-clerk','Z03','Z03-0');
  entity('medic','Z04','Z04-0');
  entity('registrar','Z04','Z04-1');
  const guest=entity(subject,'Z05','Z05-1');
  Object.assign(guest,{summoned:true,comparisons:[]});
  entity('granary-traits','Z05','Z05-0','object');
  entity('granary-medic','Z05','Z05-1','person',facts.get('return-explained').sourceLabel,0.13);
  const coach=entity('royal-coach','Z01B','Z01B-0','person',facts.get('coach-concern').sourceLabel,0.14);
  const escort=entity('escort','Z03','Z03-0','person',facts.get('receiver-concern').sourceLabel,0.14);
  const actors=[coach,escort].map((actor,i)=>({id:actor.id,layouts:[{at:'z05',u:0.36+i*0.16,v:0.7}]}));
  const actorIds=actors.map(actor=>actor.id);

  const links=source.edges.map((edge,i)=>{
    const point=source.hotspots[edge.from].find(point=>point.actions.includes(edge.id));
    check(point?.kind==='door',edge.id,'缺原移动热点');
    choices['move:'+edge.id]={label:edge.label};
    mapped['move:'+edge.id]={sourceId:edge.id,sourcePointer:basePath+'#/edges/'+i,hotspot:pointPointer(edge.from,point),
      outputPointer:'/world/links/'+i};
    return {id:edge.id,from:lower(edge.from),to:lower(edge.to),cost:edge.cost,u:point.u,v:point.v,
      hotspot:{id:lower(point.id),label:point.label},...(edge.requires?{requiresAny:edge.requires}:{}),
      ...(edge.needsAdmission?{requiresVisit:'z04'}:{}),...(edge.departurePeriod?{
        departure:{period:edge.departurePeriod,record:edge.grant},
      }:{})};
  });
  const routes=source.edges.filter(edge=>edge.entrance||edge.to==='Z05'||edge.from==='Z05').map(edge=>({
    id:edge.id,...(edge.entrance?{entrance:edge.entrance}:{}),
    moves:edge.to==='Z05'?[coach,escort].map(actor=>({actor:actor.id,from:actor.at,to:'z05',excludes:['both-stepped-out']})):
      edge.from==='Z05'?[coach,escort].map(actor=>({actor:actor.id,from:'z05',to:actor.at})):[],
  }));

  const topics=[];
  for(const [id,target,kind] of [
    ['read-notice','notice','read'],['ask-driver','notice','ask'],['read-receipt','courier','read'],['ask-courier','courier','ask'],
    ['check-barracks','guard','ask'],['sign-gate','gate-window','ask'],['check-window','gate-window','read'],
    ['compare-waybill','shed-clerk','ask'],['ask-medic','medic','ask'],['ask-registrar','registrar','ask'],
    ['observe-wrist','granary-traits','read'],['ask-coach',coach.id,'ask'],['ask-escort',escort.id,'ask'],
    ['explain-return','granary-medic','ask'],
  ]) {
    const old=actions.get(id), runtimeId=[kind,target,id].join(':');
    check(facts.has(old.grant)&&entities.some(e=>e.id===target&&e.at===lower(old.at)),id,'缺现场或材料');
    bind(old,runtimeId,'/world/fieldwork/topics/'+topics.length,{
      evidence:factPointers.get(old.grant),
      ...(old.alsoGrant?{overlay:profilePath+'/actionChanges/'+id+'/alsoGrant'}:{}),
    });
    topics.push({id,target,at:lower(old.at),kind,records:[old.grant],requires:old.requires??[],cost:old.cost,
      ...(old.alsoGrant?{additional:{requires:[],records:old.alsoGrant}}:{}),
      ...(old.visibleIf?{visibleWith:old.visibleIf}:{}),...(old.afterIdentity?{requiresIdentity:true}:{})});
  }
  check(facts.get('coach-concern').kind==='claim'&&facts.get('coach-concern').source===coach.id&&
    facts.get('receiver-concern').kind==='claim'&&facts.get('receiver-concern').source===escort.id&&
    facts.get('return-explained').source==='M',profilePath,'双方顾虑或医官出处不符');
  check(proof.join()==='wrist-match,notch-match'&&sources.join()==='M,R',basePath+'#/identityRule','身份材料不符');
  for(const [id,material] of [['match-wrist','medic'],['match-notch','registrar']]) {
    const old=actions.get(id);
    check(old.requires?.join()===material&&old.cost===1,id,'身份比对前置不符');
    bind(old,'compare:'+subject+':'+material,'/world/entities/'+entities.indexOf(guest)+'/comparisons/'+guest.comparisons.length);
    guest.comparisons.push({material,result:old.grant});
  }
  bind(actions.get('identify'),'verify:'+subject,'/world/negotiation/identity');

  const leave=actions.get('ask-both-to-leave'), outside='warehouse-outside';
  check(leave.at==='Z05'&&leave.afterIdentity&&leave.cost===1&&leave.requires.join()==='coach-concern,receiver-concern'&&
    overlay.confrontation.descriptionVariants.some(item=>item.requires.includes(leave.grant)&&item.description.includes('门外')),
  pointers.get(leave.id),'退场动作或原目的地不符');
  const relocation={id:leave.id,target:subject,at:guest.at,actors:actorIds,to:outside,requires:leave.requires,excludes:[],
    resultFact:leave.grant,cost:leave.cost,requiresIdentity:true};
  const relocateId=['relocate',subject,leave.id].join(':');
  bind(leave,relocateId,'/world/fieldwork/relocations/0',{
    evidence:factPointers.get(leave.grant),destination:profilePath+'/confrontation/descriptionVariants/0/description',
  });
  const endings=[], scenes=[], receipts={};
  const offers=[
    ['personal-confirm','other',2,'return-explained','ask:granary-medic:explain-return','granary-medic'],
    ['choose-return','optimal',1,leave.grant,relocateId,subject],
  ].map(([id,tier,cost,fact,actionId,target],i)=>{
    const old=actions.get(id);
    check(old.at==='Z05'&&old.afterIdentity&&old.ending===tier&&old.cost===cost&&old.requires.join()===fact&&
      old.visibleIf.join()===fact,pointers.get(id),'原同意路线、依据或费用不符');
    bind(old,'offer:'+subject+':'+id,'/world/negotiation/offers/'+i,{
      cost:pointers.get(id)+'/cost',basis:mapped[actionId].sourcePointer,
    });
    choices['offer:'+subject+':'+id].label=old.label.split(id==='personal-confirm'?'后送返':'，依其选择送返')[0];
    receipts[id]={summary:old.outcome.quote,steps:[]};
    scenes.push({when:{event:'agreed',target:subject,offer:id},lines:[{speaker:subject,text:old.outcome.quote}]});
    endings.push({when:{event:'returned',target:subject,basis:'voluntary',offer:id},label:old.label,...old.outcome});
    return {id,cost:old.cost,requires:old.requires,visibleWith:old.visibleIf,basisAction:{actionId,target,at:guest.at,fact}};
  });
  mapped['return:'+subject]={sourceId:'manual-return',sourcePointer:profilePath+'/actions/3/outcome/result',
    alternativeSourcePointer:profilePath+'/actions/5/outcome/result',outputPointer:'/world/returnSites/0'};

  const camera=source.camera, original=source.original.item, pickupAction=actions.get('take-original');
  check(pickupAction.at==='Z01'&&pickupAction.grant===source.original.heldEvidence,'take-original','原件实例或现场不符');
  bind(pickupAction,'takeMaterial:courier:take-original','/world/fieldwork/pickups/0',{evidence:factPointers.get(pickupAction.grant)});
  const pickups=[{id:pickupAction.id,target:'courier',at:'z01',item:original.instanceId,requires:pickupAction.requires,
    result:pickupAction.grant,cost:pickupAction.cost}];
  const photoSubjects=new Map([
    ['receipt','courier'],['signature','gate-window'],
    ['waybill','shed-clerk'],['wrist','granary-traits'],
  ]);
  const photos=additions.photoTargets.filter(target=>facts.get(target.evidenceId)?.kind==='fact').map((original,i)=>{
    const old=actions.get('shoot-'+original.evidenceId), target=photoSubjects.get(original.evidenceId);
    check(target&&pointFor(old)?.id===original.hotspot&&entities.some(entity=>entity.id===target&&entity.at===lower(old.at))&&
      old.cost===1&&facts.get(old.grant)?.derivedFrom===original.evidenceId,old.id,'旧拍摄目标或来源不符');
    bind(old,['photograph',target,camera.instanceId].join(':'),'/world/fieldwork/photos/'+i,{evidence:factPointers.get(old.grant)});
    return {id:old.id,target,at:lower(old.at),item:camera.instanceId,requires:[],withoutReading:true,
      result:old.grant,...(old.visibleIf?{visibleWith:old.visibleIf}:{})};
  });
  const inventory=[camera,original].map(item=>({id:item.instanceId,visual:item.itemId,label:item.label,
    origin:item.origin,medium:item===camera?'camera':'original',uses:item.maxUses,x:item.x,y:item.y}));
  const evidenceIds=new Set([...topics.flatMap(topic=>[...topic.records,...(topic.additional?.records??[])]),...proof,
    ...source.edges.flatMap(edge=>edge.grant?[edge.grant]:[]),...photos.map(photo=>photo.result),pickupAction.grant,leave.grant]);
  const evidence=source.evidence.filter(fact=>evidenceIds.has(fact.id)).map(fact=>
    ({...fact,...(proof.includes(fact.id)?{identifies:subject}:{})}));
  const nodes=source.nodes.map(({id,label,shortLabel,description,x,y,requires,terminal})=>({
    id:lower(id),label,shortLabel,description,x,y,...(requires?{requires}:{}),...(terminal?{terminal}:{}),
  }));
  const warehouse=nodes.find(node=>node.id===guest.at);
  nodes.push({id:outside,label:'粮仓门外',x:warehouse.x,y:warehouse.y});
  const id='war-r07-granary-choice', {base:score,pointsPerUnit}=source.scoringPolicy;
  const pack={id,configId:id,version:id+'-1',profile:source.profile,title:source.title,publicTitle:source.publicTitle,
    regionId:source.regionId,start:lower(source.start),settlement:lower(source.settlement),timeLimit:source.timeLimit,nodes,
    evaluation:{ordinary:score.other,optimal:score.optimal,parTime:source.parTime,timeWeight:pointsPerUnit,
      best:{basis:'voluntary',offer:offers[1].id,timeWeight:pointsPerUnit}},
    world:{entities,links,facts:evidence,inventory,identitySources:sources.length,returnSites:[{at:guest.at,policy:'voluntary'}],
      negotiation:{identity:{at:guest.at,visibleWith:[],cost:actions.get('identify').cost},openingOnIdentity:true,offers},
      fieldwork:{topics,actors,routes,photos,pickups,relocations:[relocation]}},
    story:{choices,nodes:scenes,receipts,endings,
      speakers:{[subject]:{label:actions.get('choose-return').outcome.speaker,role:'field',mode:'speech',anchorId:subject}},
      locations:[...overlay.confrontation.descriptionVariants.map(item=>({at:guest.at,verified:true,facts:item.requires,text:item.description})),
        {at:guest.at,verified:true,text:overlay.confrontation.description}]},
  };
  const mappedIds=new Set(Object.values(mapped).map(action=>action.sourceId));
  const omitted=source.actions.filter(action=>!mappedIds.has(action.id));
  check(omitted.every(action=>facts.get(action.grant)?.role==='photo'&&facts.get(action.grant)?.kind==='claim'),
    profilePath,'仍有路线或事实动作未映射');
  const sourceMap={rowId,cells:'K7:Q7',seed:0,source:{kind:'fixed-legacy-reference',revision,files,ledgerSha256,selector,profilePath,
    configId:source.configId,readerVersion:source.version,tableLine,tableRowSha256,section:'T08'},
  actions:mapped,hotspots,evidence:Object.fromEntries(evidence.map(fact=>[fact.id,factPointers.get(fact.id)])),
  omitted:omitted.map(({id})=>({id,sourcePointer:pointers.get(id),reason:'旧版传闻照片保留在原入口'}))};
  catalogSession(pack);
  return {pack,sourceMap,registration:null,
    supplySources:[{file:stagePath,key:'camera',instanceId:camera.instanceId}]};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const [,,root,out]=process.argv;
  if(!root||!out) throw new Error('Usage: expedition-choice-comparison.mjs FIXED_LEGACY_TREE NEW_OUTPUT_DIR');
  await emitCandidateComparisons(out,[await compileExpeditionChoice(root)],{readerVersion:readerVersionForPack});
}
