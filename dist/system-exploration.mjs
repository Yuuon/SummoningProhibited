import {sameJSON} from './v03-engine.mjs';
import {validPlacements} from './v03-packing.mjs';
import {parseSnapshot} from './v1-save-json.mjs';
import {collectFieldRecord,createFieldHistory,fieldChoiceKey} from './field-actions.mjs';
import {associateEvidenceDialogue,collectEvidenceDialogue,projectInvestigation} from './v04-investigation.mjs';
import {createWorldTransfer} from './world-transfer.mjs';
import {createWitnessedCheck} from './world-witnessed-check.mjs';
import {createWitnessProtection} from './world-witness-protection.mjs';
import {createPledgedProperty} from './world-pledged-property.mjs';
import {createFieldTrial} from './world-field-trial.mjs';
import {siteTrialStages} from './world-site-trial.mjs';
import {allocationStages,createAllocation} from './world-allocation.mjs';
import {createSubjectTestimony} from './world-subject-testimony.mjs';
import {createPrivateReview} from './world-private-review.mjs';
import {createProtectedReview,protectedStages} from './world-protected-review.mjs';
import {createPreventionCheck} from './world-prevention.mjs';
import {createWorldFieldwork} from './world-fieldwork.mjs';
import {createWorldObligations} from './world-obligations.mjs';
import {createWorldProcedures} from './world-procedures.mjs';
import {createWorldDeviceTests} from './world-device-tests.mjs';
import {createWorldReturnChannel} from './world-return-channel.mjs';
import {createWorldLocalPassage} from './world-local-passage.mjs';
import {createWorldLocalHandoff} from './world-local-handoff.mjs';
import {createWorldCarriedReturn} from './world-carried-return.mjs';
import {createWorldLocalPublication} from './world-local-publication.mjs';
import {createWorldWitnessReadings} from './world-witness-readings.mjs';
import {createWorldSubjectAgreement} from './world-subject-agreement.mjs';
import {createLinkedSignatures} from './world-linked-signatures.mjs';
import {createWorldPublicCorrection} from './world-public-correction.mjs';
import {createWorldPublicDisclosure} from './world-public-disclosure.mjs';
import {createWorldSummoningSource} from './world-summoning-source.mjs';
import {createContinuityCheck} from './world-continuity.mjs';
import {createReliefVerification} from './world-relief-verification.mjs';
import {createAccountability} from './world-accountability.mjs';
import {createWitnessedCustody} from './world-custody.mjs';
import {createFieldInteractions,eventTypes} from './field-interactions.mjs';

const verbs = {
  move:{type:'travel',category:'navigate',cost:1},
  observe:{label:'查看现场',category:'inspect',cost:1},
  talk:{label:'当面询问',category:'talk',cost:1},
  focus:{label:'圈定为调查对象',category:'action',cost:1},
  verify:{label:'核对身份',category:'identify',cost:1},
  persuade:{label:'据实交涉',category:'talk',cost:1},
  confront:{label:'开始非致命对峙',category:'action',cost:2},
  secure:{label:'控制现场',category:'action',cost:2},
  withdraw:{label:'停止对峙',category:'action',cost:1},
  operate:{label:'请在场人员开放通道',category:'action',cost:1},
  wait:{label:'等候 1 行动时',category:'wait',cost:1},
  use:{type:'use',category:'item',cost:1},
  return:{label:'现场送还',category:'action',cost:0},
  compare:{label:'当面比对材料',category:'inspect',cost:1},
  request:{label:'询问本人需要的交接',category:'talk',cost:1},
  reserve:{label:'预留接应',category:'talk',cost:1},
  receive:{label:'办理现场交接',category:'action'},
  acknowledge:{label:'向本人核交回联',category:'talk',cost:1},
  negotiate:{label:'询问本人的条件',category:'talk',cost:1},
  offer:{label:'当面提出方案',category:'talk',cost:1},
  sign:{label:'现场办理签收',category:'talk'},
  raise:{label:'当面提出此说法',category:'talk',cost:1},
  dispatch:{label:'现场调派接班',category:'talk'},
  takeover:{label:'核实现场接管',category:'talk'},
  gather:{label:'请当事人到场',category:'talk'},
  quote:{label:'当面议价',category:'talk'},
  transfer:{label:'现场办理交割',category:'action'},
  read:{label:'检查现场材料',category:'inspect',cost:1},
  ask:{label:'当面询问材料',category:'talk',cost:1},
  equip:{type:'pickup',label:'领取装备',category:'pickup',cost:0},
  photograph:{type:'use',label:'拍摄现场材料',category:'item',cost:1},
  relocate:{label:'现场协助转移人员',category:'inspect'},
  releaseObligation:{label:'现场解除约定',category:'inspect'},
  prepareProcedure:{label:'准备办理方案',category:'talk'},
  completeProcedure:{label:'确认并现场办理',category:'talk'},
  testDevice:{label:'执行现场检验',category:'inspect'},
  clearPassage:{label:'与本人协力通过现场阻碍',category:'talk'},
  divertPassage:{label:'按现场协作处理干扰',category:'inspect'},
  authorizeCarry:{label:'准许本人随身携出原物',category:'talk'},
  haltPublication:{label:'在现场停止印制和派发',category:'inspect'},
  resolvePublicationConflict:{label:'向本人核交印发停止结果',category:'talk'},
  witnessRead:{label:'在场核阅材料',category:'talk'},
  takeMaterial:{type:'pickup',label:'携带现场原件',category:'pickup'},
  discardMaterial:{type:'discard',label:'舍弃原件',category:'item',cost:0},
  readyCollaborator:{label:'请现场协作者就位',category:'inspect'},
  completeHandoff:{label:'与在场人员办理交接',category:'talk'},
  reconcilePublicRecord:{label:'现场核定记录',category:'inspect'},
  publishPublicCorrection:{label:'发布公开更正',category:'inspect'},
  confirmSourceProtection:{label:'确认现场保护',category:'inspect'},
  cutSummoningSource:{label:'断开本局召唤源',category:'inspect'},
  verifySummoningSource:{label:'核验召唤源状态',category:'inspect'},
  preparePublicDisclosure:{label:'核定公开材料',category:'inspect'},
  publishDisclosure:{label:'提交公开材料',category:'inspect'},
  followPublicDisclosure:{label:'核实公开后的结果',category:'inspect'},
  fileDisclosureDossier:{label:'将现场材料入卷',category:'inspect'},
  publishDossier:{label:'公开本次卷宗',category:'inspect'},
  verifyDossierHearing:{label:'参加卷宗听证',category:'inspect'},
  settleObligation:{label:'与本人办理合同结清',category:'talk'},
  beginPassage:{label:'陪同本人离开',category:'talk'},
  preventAtSite:{label:'现场叫停',category:'inspect'},
  runTrial:{label:'执行现场试验',category:'talk'},
  recoverTrial:{label:'收回试验对象',category:'talk'},
  issueCredential:{label:'办理现场凭据',category:'inspect'},
  testContinuity:{label:'完成现场试验',category:'inspect'},
  isolateFunction:{label:'确认功能隔离',category:'inspect'},
  verifyContinuity:{label:'完成现场复验',category:'inspect'},
  witnessCustody:{label:'办理现场见证',category:'inspect'},
  sealCustody:{label:'办理封存',category:'inspect'},
  shareCustody:{label:'办理共管',category:'inspect'},
  reviewRecords:{label:'现场比对',category:'inspect'},
  testScenario:{label:'现场检验',category:'inspect'},
  holdIssuer:{label:'核实签发人责任',category:'inspect'},
  destroyReviewRecord:{label:'毁弃查验纸条',category:'talk'},
  liftDetention:{label:'解除扣押',category:'talk'},
  confirmEvacuation:{label:'确认安全撤离',category:'talk'},
  confrontOrder:{label:'当面对质',category:'talk'},
  giveTestimony:{label:'请本人出庭陈述',category:'talk'},
  // Append verbs here to keep the public order of existing actions stable.
  issueDisclosurePermit:{label:'取得公开准许',category:'inspect'},
  signWitnessContract:{label:'签订见证契',category:'inspect'},
  protectWitness:{label:'安置',category:'inspect'},
  redeemPledge:{label:'赎回原物',category:'inspect'},
  restoreProperty:{label:'交还原物',category:'talk'},
  releaseTracking:{category:'inspect'},
  checkContractRange:{category:'inspect'},
  checkReturnSite:{category:'inspect'},
  allocate:{category:'talk'},
  survey:{label:'勘察现场',category:'inspect'},
  inquire:{label:'询问情况',category:'talk'},
  attempt:{label:'尝试核实身份',category:'identify'},
  closeInquiry:{label:'结束本案调查',category:'action',cost:0},
};

const isText = value => typeof value === 'string' && !!value.trim();
const key = value => isText(value) && /^[a-z][a-z0-9_-]*$/.test(value);
const nonnegative = value => Number.isSafeInteger(value) && value >= 0;
const point = value => Number.isFinite(value) && value >= 0 && value <= 1;
const only = (record,keys) => record && typeof record === 'object' && !Array.isArray(record) &&
  Object.keys(record).every(key=>keys.includes(key));
const person = entity => entity.kind === 'person';
const busy = stance => ['engaged','yielded','controlled'].includes(stance);

function requireWorld(condition) {
  if (!condition) throw new TypeError('自由探索世界数据无效。');
}

function index(rows) {
  requireWorld(Array.isArray(rows) && rows.every(row => key(row?.id)));
  const byId=new Map(rows.map(row=>[row.id,row]));
  requireWorld(byId.size===rows.length);
  return byId;
}

export function createSystemExploration(definition,{allowHistoricalItemExpiry=true,fixedBinding,freeInquiry=true,dynamicBox=false}={}) {
  const pack=structuredClone(definition);
  const {world,evaluation,legacySave,story={}}=pack;
  requireWorld(only(world,['entities','facts','links','inventory','identitySources','returnSites','handoff','negotiation',
    'identityProof','undertaking','refusals','relief','transfer','fieldwork','obligations','procedures','deviceTests','returnChannel',
    'localPassage','localHandoff','carriedReturn','localPublication','witnessReadings','publicCorrection','publicDisclosure','accountability','summoningSource','fieldTrial','privateReview','subjectTestimony','protectedReview','continuityCheck','witnessedCustody','witnessProtection','allocation'])&&
    Array.isArray(world.returnSites));
  const places=index(pack.nodes), entities=index(world.entities), facts=index(world.facts);
  const links=index(world.links), items=index(world.inventory);
  const shapes=[...items.values()].map(({id:instanceId,width=1,height=1,rotation=0,rotatable=false,x,y})=>
    ({instanceId,width,height,rotation,rotatable,x,y}));
  const positionOf=(s,id)=>s.actorPositions?.[id]??entities.get(id)?.at;
  const atPlace=(s,id)=>positionOf(s,id)===s.position;
  const travellers=[...entities.values()].filter(e=>person(e)&&e.summoned===true);
  const boundReadings=[...entities.values()].filter(entity=>entity.reading?.instanceId!==undefined);
  const sites=new Map(world.returnSites.map(site=>[site.at,site]));
  const subject=travellers[0]?.id;
  const openedBySubject=s=>s.history?.some(({event})=>event.target===subject&&
    (event.type==='opened'||event.type==='identified'&&event.opened===true))??false;
  const {handoff,negotiation,identityProof,undertaking,relief}=world;
  requireWorld(negotiation===undefined||handoff===undefined&&
    only(negotiation,['opening','offers','identity','materialChecks','openingCost','openingOnIdentity'])&&
    (negotiation.openingOnIdentity===undefined||negotiation.openingOnIdentity===true&&
      negotiation.opening===undefined&&negotiation.openingCost===undefined));
  const offers=negotiation?index(negotiation.offers):new Map();
  const receiptRequired=!!(handoff||negotiation);
  const positive=value=>nonnegative(value)&&value>0;
  const records=ids=>Array.isArray(ids)&&ids.every(id=>facts.has(id));
  const transfer=createWorldTransfer(world.transfer,{assert:requireWorld,only,key,text:isText,positive,index,records,
    places,entities,facts,subject,atPlace});
  const fieldwork=createWorldFieldwork(world.fieldwork,{assert:requireWorld,only,index,records,facts,places,entities,links,
    items,atPlace,positionOf,subject,openedBySubject,timeLimit:pack.timeLimit});
  const fieldItems=new Set([fieldwork?.gear?.item,...[...(fieldwork?.pickups.values()??[])].map(row=>row.item)]);
  const obligations=createWorldObligations(world.obligations,{assert:requireWorld,only,key,records,positive,places,entities,facts,
    subject,openedBySubject,fieldOrigins:fieldwork?.origins,materialChecks:negotiation?.materialChecks,comparisonRevision,
    refusals:world.refusals,releaseInput:world.localHandoff?.releaseInput});
  if(obligations?.originActions.size||obligations?.arrangement) requireWorld(!transfer?.rule.immediate&&fixedBinding?.contract==='system-exploration'&&
    fixedBinding.caseId===pack.id&&fixedBinding.configId===pack.configId&&fixedBinding.packVersion===pack.version);
  const present=(s,id)=>fieldwork?fieldwork.present(s,id):atPlace(s,id);
  const canAttend=(id,at)=>entities.get(id)?.at===at||[...(fieldwork?.relocations.values()??[])].some(rule=>
    rule.to===at&&rule.actors.includes(id));
  const procedures=createWorldProcedures(world.procedures,{assert:requireWorld,only,index,key,text:isText,records,positive,
    facts,entities,subject,places,canAttend,openedBySubject});
  const deviceTests=createWorldDeviceTests(world.deviceTests,{assert:requireWorld,only,index,key,places,entities,facts,positive,
    subject,present,openedBySubject,witnessRecord:(test,revision)=>witnessReadings?.receive(test,revision)});
  const witnessReadings=createWorldWitnessReadings(world.witnessReadings,{only,key,positive,entities,facts,items,places,
    canAttend,present,subject,openedBySubject,deviceTests,origin(action,fact,item){
      const fieldOrigin=fieldwork?.origins.get(action);
      return fieldOrigin?.facts.includes(fact)&&fieldOrigin.item===item||item===undefined&&
        [...(deviceTests?.tests.values()??[])].some(test=>test.outputFact===fact&&
          ['testDevice',test.target,test.id].join(':')===action);
    }});
  const returnChannel=createWorldReturnChannel(world.returnChannel,{assert:requireWorld,only,key,devices:deviceTests,
    subject,present,sites,openedBySubject});
  const pledged=world.carriedReturn?.mode==='pledged';
  const siteTrial=world.fieldTrial?.operation==='site-return-preview';
  const previewOnly=siteTrial&&world.fieldTrial.settlement===undefined;
  const inspectionOnly=Boolean(negotiation&&!offers.size&&!transfer&&!procedures&&!obligations&&!handoff&&!relief&&
    (pledged?undertaking:(world.allocation||previewOnly||deviceTests||witnessReadings||world.witnessProtection)&&!undertaking));
  const participants=ids=>ids===undefined||Array.isArray(ids)&&ids.length>0&&new Set(ids).size===ids.length&&
    ids.every(id=>person(entities.get(id)??{}));
  const identitySite=negotiation?.identity;
  requireWorld(identitySite===undefined||only(identitySite,['at','visibleWith','present','cost'])&&canAttend(subject,identitySite.at)&&
    records(identitySite.visibleWith)&&participants(identitySite.present)&&(identitySite.cost===undefined||nonnegative(identitySite.cost)));
  requireWorld(!returnChannel||negotiation&&offers.size>0&&!transfer&&returnChannel.at===(identitySite?.at??entities.get(subject)?.at));
  requireWorld(!(transfer||obligations||procedures)||negotiation);
  const offerKnown=id=>offers.has(id)||transfer?.quotes.has(id);
  const independent=ids=>new Set(ids.map(id=>facts.get(id).source)).size;
  const validTopicList=topics=>Array.isArray(topics)&&topics.every(key)&&new Set(topics).size===topics.length;
  requireWorld(places.has(pack.start)&&(places.get(pack.settlement)?.terminal===true||pack.settlement===pack.start&&
    transfer?.rule.at===pack.settlement)&&positive(pack.timeLimit)&&
    positive(evaluation?.ordinary)&&positive(evaluation.optimal)&&evaluation.optimal>evaluation.ordinary&&
    nonnegative(evaluation.parTime)&&nonnegative(evaluation.timeWeight)&&
    (evaluation.best===undefined||only(evaluation.best,['basis','facts','offer','offers','timeWeight'])&&
      evaluation.best.basis==='voluntary'&&(negotiation?
        evaluation.best.facts===undefined&&(evaluation.best.offers===undefined?offerKnown(evaluation.best.offer):
          evaluation.best.offer===undefined&&validTopicList(evaluation.best.offers)&&evaluation.best.offers.length>0&&
            evaluation.best.offers.every(offerKnown)):
        evaluation.best.offer===undefined&&evaluation.best.offers===undefined&&records(evaluation.best.facts)&&evaluation.best.facts.length>0&&
          evaluation.best.facts.every(id=>facts.get(id).kind==='fact'))&&
      nonnegative(evaluation.best.timeWeight??0))&&
    travellers.length===1&&positive(world.identitySources)&&world.identitySources<=new Set(
      [...facts.values()].filter(f=>f.identifies===subject).map(f=>f.source)).size&&
    (inspectionOnly?sites.size===0:sites.size>0)&&sites.size===world.returnSites.length&&world.returnSites.every(site=>receiptRequired?
      only(site,['at','policy'])&&canAttend(subject,site.at)&&site.policy==='voluntary':
      ['point','gate'].includes(entities.get(site.passage)?.kind)&&entities.get(site.passage).at===site.at&&
      ['voluntary','pilot-controlled'].includes(site.policy))&&
    [...places.values()].every(place=>isText(place.label)&&point(place.x)&&point(place.y)&&records(place.requires??[])&&
      (place.requiresAny===undefined||records(place.requiresAny)&&place.requiresAny.length>0))&&
    [...links.values()].every(link=>!entities.has(link.id)&&places.has(link.from)&&places.has(link.to)&&link.from!==link.to&&
      !places.get(link.from).terminal&&!places.get(link.to).terminal&&positive(link.cost)&&point(link.u)&&point(link.v)&&
      (link.requiresAny===undefined||records(link.requiresAny)&&link.requiresAny.length>0)&&
      (link.requiresVisit===undefined||places.has(link.requiresVisit))&&
      (link.departure===undefined||only(link.departure,['period','record'])&&positive(link.departure.period)&&
        facts.get(link.departure.record)?.kind==='fact'&&!facts.get(link.departure.record).identifies)&&
      (link.hotspot===undefined||only(link.hotspot,['id','label'])&&key(link.hotspot.id)&&isText(link.hotspot.label)&&
        !entities.has(link.hotspot.id)&&!links.has(link.hotspot.id)))&&
    [...facts.values()].every(f=>isText(f.label)&&isText(f.text)&&isText(f.source)&&
      /^[a-z][a-z0-9_-]*$/i.test(f.source)&&['fact','claim'].includes(f.kind)&&
      (f.identifies===undefined||f.kind==='fact'&&person(entities.get(f.identifies)??{}))&&
      (f.bearing===undefined||f.kind==='fact'&&key(f.bearing.topic)&&positive(f.bearing.weight)))&&
    [...entities.values()].every(entity=>
      ['person','object','point','gate'].includes(entity.kind)&&places.has(entity.at)&&!places.get(entity.at).terminal&&
      isText(entity.label)&&point(entity.u)&&point(entity.v)&&records(entity.records??[])&&records(entity.testimony??[])&&
      (entity.visualKind===undefined||key(entity.visualKind))&&
      (entity.reading===undefined||key(entity.reading.medium)&&records(entity.reading.records)&&records(entity.reading.requires??[])&&
        (entity.reading.cost===undefined||positive(entity.reading.cost))&&
        (entity.reading.once===undefined||typeof entity.reading.once==='boolean'))&&
      (entity.kind!=='point'||typeof entity.stable==='boolean')&&
      (entity.kind!=='gate'||person(entities.get(entity.operator)??{})&&positive(entity.window))&&
      (!person(entity)||receiptRequired||nonnegative(entity.willingness)&&positive(entity.resolve)&&positive(entity.resistance)&&
        validTopicList(entity.concerns))&&
      (entity.offer===undefined||person(entity)&&facts.has(entity.offer.fact)&&
        key(entity.offer.topic)&&positive(entity.offer.threshold)))&&
    [...items.values()].every(item=>isText(item.label)&&isText(item.visual)&&/^[a-z][a-z0-9_-]*$/i.test(item.visual)&&
      key(item.medium)&&(item.uses===null||positive(item.uses))&&
      [item.x,item.y].every(value=>nonnegative(value)&&value<3))&&
    // The shared room owns placement. A standalone case still uses fixed coordinates.
    (dynamicBox?shapes.every(i=>validPlacements([i],[{...i,x:0,y:0}])):validPlacements(shapes,shapes)));

  const boundResults=boundReadings.flatMap(entity=>entity.reading.records);
  requireWorld(new Set(boundResults).size===boundResults.length&&boundReadings.every(({id,reading})=>{
    const item=items.get(reading.instanceId);
    return only(reading,['instanceId','medium','records','requires','excludes','cost','once'])&&
      item?.medium===reading.medium&&item.origin==='bureau'&&item.uses===null&&!fieldItems.has(item.id)&&
      reading.once===true&&positive(reading.cost)&&records(reading.requires)&&records(reading.excludes)&&
      reading.records.length===1&&reading.records.every(id=>!reading.requires.includes(id)&&!reading.excludes.includes(id)&&
        facts.get(id).kind==='fact'&&!facts.get(id).derivedFrom&&
        (!facts.get(id).identifies||identityProof?.includes(id)&&facts.get(id).identifies===subject))&&
      facts.get(reading.records[0]).source===id;
  }));
  const comparisons=[...entities.values()].flatMap(entity=>entity.comparisons??[]);
  const checks=[...entities.values()].flatMap(entity=>entity.checks??[]);
  const materialRules=negotiation?.materialChecks===undefined?[]:negotiation.materialChecks;
  requireWorld(Array.isArray(materialRules)&&materialRules.every(rule=>only(rule,
    ['at','target','materials','requires','excludes','requiresOpened','resultFact','cost','witness','prevention'])&&
    rule.target===subject&&places.has(rule.at)&&canAttend(subject,rule.at)&&rule.requiresOpened===true&&positive(rule.cost)&&
    records(rule.materials)&&rule.materials.length>0&&independent(rule.materials)===rule.materials.length&&
    rule.materials.every(id=>facts.get(id).kind==='fact'&&!facts.get(id).derivedFrom)&&
    records(rule.requires)&&records(rule.excludes)&&!rule.requires.includes(rule.resultFact)&&
    !rule.materials.some(id=>id===rule.resultFact||rule.requires.includes(id))&&key(rule.resultFact)&&
    facts.get(rule.resultFact)?.kind==='fact'&&facts.get(rule.resultFact).source===rule.target&&!facts.get(rule.resultFact).identifies&&
    ![...(entities.get(subject).checks??[]),...(entities.get(subject).comparisons??[])].some(pair=>pair.material===rule.resultFact)));
  const materialChecks=new Map(materialRules.map(rule=>[rule.resultFact,rule]));
  const localPassage=createWorldLocalPassage(world.localPassage,{assert:requireWorld,only,key,positive,records,facts,
    subject,entities,sites,present,comparison:id=>materialChecks.get(id),comparisonRevision,openedBySubject,
    fieldOrigins:fieldwork?.origins});
  const localHandoff=createWorldLocalHandoff(world.localHandoff,{assert:requireWorld,only,key,positive,records,facts,
    subject,entities,sites,present,openedBySubject,hasComparisonRecords,fieldOrigins:fieldwork?.origins,
    links,fieldRules:world.fieldwork,readerVersion:fixedBinding?.readerVersion,
    release:obligations?.handoffRelease,materialChecks,comparisonRevision});
  const reviewEscort=localHandoff?.review?.escort;
  if(localHandoff?.review) requireWorld(!negotiation?.openingOnIdentity&&fixedBinding?.contract==='system-exploration'&&
    fixedBinding.caseId===pack.id&&fixedBinding.configId===pack.configId&&fixedBinding.packVersion===pack.version);
  const carriedReturn=pledged?null:createWorldCarriedReturn(world.carriedReturn,{assert:requireWorld,only,key,positive,records,facts,items,
    entities,subject,sites,present,comparison:id=>materialChecks.get(id),comparisonRevision,openedBySubject});
  const publication=createWorldLocalPublication(world.localPublication,{assert:requireWorld,only,key,positive,records,facts,
    entities,links,subject,sites,present,comparison:id=>materialChecks.get(id),comparisonRevision,openedBySubject});
  const publicCorrection=createWorldPublicCorrection(world.publicCorrection,{assert:requireWorld,only,key,records,facts,entities,
    fieldOrigins:fieldwork?.origins});
  requireWorld(!publicCorrection||negotiation&&offers.size>0&&!transfer?.rule.immediate);
  const refusals=index(world.refusals??[]);
  const accountability=createAccountability(world.accountability,{assert:requireWorld,only,key,facts,entities,
    origins:fieldwork?.origins,subject,offers,binding:fixedBinding,disclosure:world.publicDisclosure,
    obligations,materialChecks,comparisonRevision});
  const issuer=accountability?.issuer;
  if(issuer) requireWorld(fixedBinding.caseId===pack.id&&fixedBinding.configId===pack.configId&&
    fixedBinding.packVersion===pack.version&&!transfer?.rule.immediate);
  const publicDisclosure=createWorldPublicDisclosure(world.publicDisclosure,{assert:requireWorld,only,key,records,facts,
    entities,fieldOrigins:fieldwork?.origins,subject,openedBySubject,refusals,accountability,binding:fixedBinding});
  requireWorld(!publicDisclosure||negotiation&&offers.size>0&&!transfer?.rule.immediate&&
    fixedBinding?.contract==='system-exploration'&&fixedBinding.caseId===pack.id&&
    fixedBinding.configId===pack.configId&&fixedBinding.packVersion===pack.version);
  if(world.publicDisclosure?.method==='witnessed-statement') requireWorld(offers.size===1&&
    !negotiation.openingOnIdentity&&!undertaking&&!transfer&&!relief&&!materialRules.length);
  if(world.publicDisclosure?.method==='filed') requireWorld(offers.size===2&&
    new Set([...offers.values()].map(offer=>offer.disclosureResolution)).size===2);
  const summoningSource=createWorldSummoningSource(world.summoningSource,{assert:requireWorld,only,key,records,facts,
    entities,fieldOrigins:fieldwork?.origins,binding:fixedBinding,subject});
  requireWorld(!summoningSource||negotiation&&offers.size>0&&!transfer?.rule.immediate&&
    fixedBinding.caseId===pack.id&&fixedBinding.configId===pack.configId&&fixedBinding.packVersion===pack.version);
  const fieldEffect=carriedReturn??publication;
  requireWorld(!localPassage||negotiation&&offers.size>0&&!transfer&&!returnChannel&&
    localPassage.at===(identitySite?.at??entities.get(subject)?.at));
  requireWorld(!localHandoff||negotiation&&offers.size>0&&!transfer&&
    localHandoff.at===(identitySite?.at??entities.get(subject)?.at));
  requireWorld(!fieldEffect||negotiation&&offers.size>0&&!(carriedReturn&&publication)&&!transfer&&!returnChannel&&!localPassage&&
    fieldEffect.at===(identitySite?.at??entities.get(subject)?.at));
  const direct=[...entities.values()].flatMap(entity=>
    [...(entity.records??[]),...(entity.testimony??[]),
      ...(entity.reading?.instanceId===undefined?entity.reading?.records??[]:[]),entity.offer?.fact])
    .concat(fieldwork?.derived??[],[...links.values()].flatMap(link=>link.departure?[link.departure.record]:[]));
  const relocationResults=fieldwork?.results??[];
  requireWorld(!relocationResults.some(id=>direct.includes(id))&&
    !boundResults.some(id=>direct.includes(id)||relocationResults.includes(id)||
      [...comparisons,...checks].some(pair=>pair.result===id)));
  requireWorld([...entities.values()].every(entity=>entity.comparisons===undefined||
    receiptRequired&&entity.id===subject&&Array.isArray(entity.comparisons)&&entity.comparisons.every(pair=>
      only(pair,['material','result'])&&facts.has(pair.material)&&!facts.get(pair.material).identifies&&
      facts.get(pair.result)?.identifies===entity.id&&facts.get(pair.result).source===facts.get(pair.material).source)));
  requireWorld([...entities.values()].every(entity=>entity.checks===undefined||negotiation&&
    Array.isArray(entity.checks)&&entity.checks.every(pair=>only(pair,['material','result','showMissing'])&&
      (pair.showMissing===undefined||typeof pair.showMissing==='boolean')&&
      pair.material!==pair.result&&facts.get(pair.material)?.kind==='fact'&&
      facts.get(pair.result)?.kind==='fact'&&!facts.get(pair.result).identifies)&&
    new Set([...(entity.comparisons??[]),...entity.checks].map(pair=>pair.material)).size===
      (entity.comparisons??[]).length+entity.checks.length));
  requireWorld(identityProof===undefined||negotiation&&records(identityProof)&&!comparisons.length&&
    new Set(identityProof).size===identityProof.length&&identityProof.every(id=>facts.get(id).identifies===subject&&
      !facts.get(id).derivedFrom)&&
    independent(identityProof)>=world.identitySources);
  const negotiationPlace=identitySite?.at??entities.get(subject)?.at;
  const traceContext={assert:requireWorld,only,key,text:isText,origins:fieldwork?.origins,facts,subject,at:negotiationPlace};
  const allocation=createAllocation(world.allocation,{...traceContext,entities,links,pack,binding:fixedBinding,refusals,present});
  const property=pledged?createPledgedProperty(world.carriedReturn,
    {...traceContext,entities,pack,undertaking,refusals,direct,present,binding:fixedBinding}):null;
  const custody=createWitnessedCustody(world.witnessedCustody,{...traceContext,entities,refusals,undertaking,binding:fixedBinding});
  if(custody) requireWorld(negotiation&&!negotiation.openingOnIdentity&&offers.size===1&&!transfer&&!materialRules.length&&
    !localHandoff&&!world.continuityCheck&&sites.size===1&&sites.get(negotiationPlace)?.policy==='voluntary'&&
    fixedBinding.caseId===pack.id&&fixedBinding.configId===pack.configId&&fixedBinding.packVersion===pack.version);
  const continuity=createContinuityCheck(world.continuityCheck,{...traceContext,entities,refusals,binding:fixedBinding});
  if(continuity) requireWorld(negotiation&&!negotiation.openingOnIdentity&&offers.size===1&&!transfer&&!summoningSource&&
    !localHandoff&&!world.fieldTrial&&sites.size===1&&sites.get(negotiationPlace)?.policy==='voluntary'&&
    fixedBinding.caseId===pack.id&&fixedBinding.configId===pack.configId&&fixedBinding.packVersion===pack.version);
  const protection=createWitnessProtection(world.witnessProtection,
    {...traceContext,entities,refusals,direct,pack,binding:fixedBinding,comparisonRevision});
  const independentReview=protection?.review;
  if(protection) requireWorld(!items.size&&!deviceTests&&!witnessReadings&&!negotiation.openingOnIdentity&&
    !world.fieldwork.actors?.length&&!world.fieldwork.relocations?.length&&
    (independentReview ? !transfer&&!handoff&&!obligations&&!procedures&&!relief&&!undertaking&&
      sites.size===1&&sites.get(negotiationPlace)?.policy==='voluntary' :
      inspectionOnly&&!materialRules.length&&!story.endings?.length&&!Object.keys(story.receipts??{}).length));
  const witnessedCheck=createWitnessedCheck(materialRules,traceContext);
  const fieldTrial=createFieldTrial(world.fieldTrial,{...traceContext,sites,present,checks:materialChecks,
    comparisonRevision,refusals,entities,pack,binding:fixedBinding});
  if(fieldTrial) requireWorld(!transfer&&!returnChannel&&!localPassage&&
    (previewOnly?inspectionOnly:offers.size===1)&&materialRules.length===(siteTrial?0:1));
  const reviewContext={...traceContext,sites,present,checks:materialChecks,
    comparisonRevision,refusals,identityProof,offers,binding:fixedBinding};
  const privateReview=createPrivateReview(world.privateReview,reviewContext);
  const testimony=createSubjectTestimony(world.subjectTestimony,reviewContext);
  const afterReview=privateReview??testimony;
  if(afterReview) requireWorld(!(privateReview&&testimony)&&!transfer&&!returnChannel&&!localPassage&&!localHandoff&&!fieldTrial&&
    !world.publicDisclosure&&!world.publicCorrection&&!world.localPublication&&!undertaking&&!world.procedures);
  const protectedReview=createProtectedReview(world.protectedReview,{...traceContext,entities,offers,binding:fixedBinding,pack,present});
  if(protectedReview) requireWorld(!transfer&&!undertaking&&!relief&&!materialRules.length&&!negotiation.openingOnIdentity&&
    sites.size===1&&sites.get(negotiationPlace)?.policy==='voluntary');
  const materialPrevention=createPreventionCheck(materialRules,traceContext,refusals);
  if(materialPrevention?.completion) requireWorld(world.localHandoff?.preventionInput===materialPrevention.resultFact);
  requireWorld(!(materialPrevention&&publicDisclosure?.prevention));
  const prevention=materialPrevention??publicDisclosure?.prevention;
  const preventionRevision=s=>prevention.revision?prevention.revision(s):comparisonRevision(s,prevention.resultFact);
  if(witnessedCheck||prevention||(fieldTrial&&!previewOnly)||afterReview) requireWorld(!(witnessedCheck&&prevention)&&offers.size>0&&!negotiation.openingOnIdentity&&
    materialChecks.size===materialRules.length&&!transfer?.rule.immediate&&fixedBinding?.contract==='system-exploration'&&
    fixedBinding.caseId===pack.id&&fixedBinding.configId===pack.configId&&fixedBinding.packVersion===pack.version);
  const requiredActionIds=new Set([...offers.values()].flatMap(offer=>
    Array.isArray(offer.requiredActions)?offer.requiredActions.map(rule=>rule?.actionId):[]));
  if(requiredActionIds.size) requireWorld(!transfer?.rule.immediate&&fixedBinding?.contract==='system-exploration'&&
    fixedBinding.caseId===pack.id&&fixedBinding.configId===pack.configId&&fixedBinding.packVersion===pack.version);
  function validRequiredActions(offer) {
    const rules=offer.requiredActions;
    if(rules===undefined) return true;
    return Array.isArray(rules)&&rules.length>0&&new Set(rules.map(rule=>rule?.record)).size===rules.length&&rules.every(rule=>{
      if(!only(rule,['actionId','target','at','record'])) return false;
      const fact=facts.get(rule.record), origin=fieldwork?.origins.get(rule.actionId);
      return fact&&origin&&fact.source===rule.target&&!fact.derivedFrom&&origin.target===rule.target&&origin.at===rule.at&&
        origin.facts.includes(rule.record)&&(fact.kind==='fact'?offer.requires.includes(rule.record)&&['read','ask'].includes(origin.kind):
          fact.kind==='claim'&&rule.target===subject&&rule.at===negotiationPlace&&origin.kind==='ask'&&
            origin.requiresIdentity===true&&origin.requiresOpened===true);
    });
  }
  const subjectAgreement=createWorldSubjectAgreement(undertaking,{assert:requireWorld,only,key,records,facts,subject,
    at:negotiationPlace,present,openedBySubject,comparison:id=>materialChecks.get(id),comparisonRevision,fieldOrigins:fieldwork?.origins,custody:custody?.signature});
  const linkedSignatures=createLinkedSignatures(undertaking,{...traceContext,entities,offers,binding:fixedBinding,pack,present});
  requireWorld(undertaking===undefined||negotiation&&(property||(subjectAgreement||linkedSignatures)&&offers.size>0&&!transfer?.rule.immediate||
    only(undertaking,
    ['id','subjectOfTransfer','signer','at','requires','receiptFact','cost','excludes'])&&
    (undertaking.excludes===undefined||records(undertaking.excludes)&&undertaking.excludes.length>0&&
      undertaking.excludes.every(fact=>facts.get(fact).kind==='claim'))&&
    key(undertaking.id)&&key(undertaking.subjectOfTransfer)&&undertaking.signer!==subject&&
    person(entities.get(undertaking.signer)??{})&&entities.get(undertaking.signer).at===undertaking.at&&
    positive(undertaking.cost)&&records(undertaking.requires)&&undertaking.requires.length>0&&
    independent(undertaking.requires)===undertaking.requires.length&&
    !undertaking.requires.includes(undertaking.receiptFact)&&facts.get(undertaking.receiptFact)?.kind==='fact'&&
    !facts.get(undertaking.receiptFact).identifies&&
    entities.get(undertaking.signer).evidenceSource===facts.get(undertaking.receiptFact).source&&
    [...entities.values()].filter(e=>e.evidenceSource===facts.get(undertaking.receiptFact).source).length===1));
  requireWorld(relief===undefined||negotiation&&only(relief,['unit','dispatchAt','dispatcher','dispatchRequires',
    'dispatchFact','dispatchCost','postAt','postTarget','takeoverRequires','onPostFact','takeoverCost','verification'])&&
    key(relief.unit)&&relief.dispatchAt!==relief.postAt&&relief.dispatchFact!==relief.onPostFact&&
    records(relief.dispatchRequires)&&records(relief.takeoverRequires)&&
    !relief.dispatchRequires.some(id=>id===relief.dispatchFact||id===relief.onPostFact)&&
    relief.takeoverRequires.includes(relief.dispatchFact)&&!relief.takeoverRequires.includes(relief.onPostFact));
  const reliefSteps=relief?[
    {verb:'dispatch',event:'relief-dispatched',target:relief.dispatcher,at:relief.dispatchAt,
      requires:relief.dispatchRequires,fact:relief.dispatchFact,cost:relief.dispatchCost},
    {verb:'takeover',event:'relief-on-post',target:relief.postTarget,at:relief.postAt,
      requires:relief.takeoverRequires,fact:relief.onPostFact,cost:relief.takeoverCost},
  ]:[];
  requireWorld(reliefSteps.every(step=>{
    const actor=entities.get(step.target), fact=facts.get(step.fact);
    return positive(step.cost)&&person(actor??{})&&actor.id!==subject&&actor.at===step.at&&
      fact?.kind==='fact'&&!fact.identifies&&actor.evidenceSource===fact.source&&
      [...entities.values()].filter(e=>e.evidenceSource===fact.source).length===1;
  }));
  const verifiedRelief=createReliefVerification(relief,{...traceContext,entities,offers,binding:fixedBinding});
  if(verifiedRelief) requireWorld(fixedBinding.caseId===pack.id&&fixedBinding.configId===pack.configId&&
    fixedBinding.packVersion===pack.version);
  requireWorld(!refusals.size||negotiation&&[...refusals.values()].every(topic=>
    only(topic,['id','target','requires','afterIdentity','claim','at','excludes','requiresOpened'])&&
    (person(entities.get(topic.target)??{})||fieldwork?.anchors.has(topic.target))&&
    (topic.at===undefined||canAttend(topic.target,topic.at))&&records(topic.excludes??[])&&
    records(topic.requires)&&typeof topic.afterIdentity==='boolean'&&
    (topic.requiresOpened===undefined||topic.requiresOpened===true&&topic.target===subject&&topic.afterIdentity)&&
    (!topic.afterIdentity||topic.target===subject)&&facts.get(topic.claim)?.kind==='claim'));
  requireWorld(!carriedReturn||carriedReturn.validatesRefusal(refusals.get(carriedReturn.refusal)));
  if(negotiation) {
    const agreementFacts=[negotiation.opening,...[...offers.values()].map(offer=>offer.consent)].filter(id=>id!==undefined);
    const derived=[...agreementFacts,...[...comparisons,...checks].map(pair=>pair.result),
      ...[...refusals.values()].map(topic=>topic.claim),...(undertaking?[undertaking.receiptFact]:[]),
      ...(linkedSignatures?[undertaking.priorSignature.receiptFact]:[]),
      ...(protectedReview?.outputs??[]),
      ...(protection?[protection.resultFact]:[]),
      ...(property?.outputs??[]),
      ...(allocation?.outputs??[]),
      ...(verifiedRelief?.outputs??[]),...reliefSteps.map(step=>step.fact),...(transfer?.derived??[]),...relocationResults,...materialRules.map(rule=>rule.resultFact),
      ...(obligations?.results??[]),...(procedures?.results??[]),...(deviceTests?.outputs??[]),...(localPassage?.outputs??[]),
      ...(fieldEffect?.outputs??[]),...(localHandoff?.outputs??[]),...(publicCorrection?.outputs??[]),
      ...(issuer?[issuer.resultFact]:[]),
      ...(publicDisclosure?.outputs??[]),...(summoningSource?.outputs??[]),...(afterReview?[afterReview.resultFact]:[]),...(fieldTrial?.outputs??[]),...(continuity?.outputs??[]),...(custody?.outputs??[]),...boundResults];
    for(const id of witnessReadings?.outputs??[]) {
      if(direct.includes(id)||derived.includes(id)) {
        const i=world.witnessReadings.findIndex(rule=>rule.resultFact===id);
        throw new TypeError('/world/witnessReadings/'+i+'/resultFact：核阅结果不得由其他动作直接发放。');
      }
      derived.push(id);
    }
    requireWorld((negotiation.opening===undefined||facts.has(negotiation.opening))&&
      (negotiation.openingCost===undefined||positive(negotiation.openingCost))&&(offers.size>0||transfer?.rule.immediate||inspectionOnly)&&
      [...offers.values()].every(offer=>only(offer,['id','requires','consent','visibleWith','undertaking','relief','transfer',
        'present','excludes','obligation','obligationOutcome','procedure','channel','passage','fieldEffect','localHandoff','publicCorrection',
        'publicDisclosure','disclosureResolution','summoningSource','cost','basisAction','requiredActions','witnessedCheck','prevention','fieldTrial','continuityCheck','witnessedCustody'])&&
        records(offer.requires)&&participants(offer.present)&&offer.witnessedCheck===witnessedCheck?.resultFact&&
        (!witnessedCheck||offer.requires.includes(witnessedCheck.resultFact))&&
        offer.prevention===prevention?.resultFact&&(!prevention||offer.requires.includes(prevention.completion??prevention.resultFact))&&
        validRequiredActions(offer)&&
        (offer.cost===undefined||positive(offer.cost))&&
        (offer.basisAction===undefined||only(offer.basisAction,['actionId','target','at','fact'])&&
          offer.requires.includes(offer.basisAction.fact)&&fieldwork?.offerOrigin(offer.basisAction))&&
        records(offer.excludes??[])&&
        (offer.visibleWith===undefined||records(offer.visibleWith))&&
        (offer.undertaking===undefined||undertaking?.id===offer.undertaking&&offer.requires.includes(undertaking.receiptFact))&&
        (!undertaking||!offer.requires.includes(undertaking.receiptFact)||offer.undertaking===undertaking.id)&&
        (!subjectAgreement||offer.undertaking===undertaking.id)&&
        (offer.relief===undefined||relief?.unit===offer.relief&&offer.requires.includes(relief.onPostFact))&&
        (!relief||!offer.requires.includes(relief.onPostFact)||offer.relief===relief.unit)&&
        (offer.transfer===undefined||transfer?.rule.id===offer.transfer&&offer.requires.includes(transfer.rule.receipt))&&
        (!transfer||!offer.requires.includes(transfer.rule.receipt)||offer.transfer===transfer.rule.id)&&
        (obligations?obligations.validOffer(offer):offer.obligation===undefined&&offer.obligationOutcome===undefined)&&
        (procedures?procedures.validOffer(offer):offer.procedure===undefined)&&
        (returnChannel?returnChannel.validOffer(offer):offer.channel===undefined)&&
        (localPassage?localPassage.validOffer(offer):offer.passage===undefined)&&
        (localHandoff?localHandoff.validOffer(offer):offer.localHandoff===undefined)&&
        (fieldTrial?fieldTrial.validOffer(offer):offer.fieldTrial===undefined)&&
        (continuity?continuity.validOffer(offer):offer.continuityCheck===undefined)&&
        (custody?custody.validOffer(offer):offer.witnessedCustody===undefined)&&
        (fieldEffect?fieldEffect.validOffer(offer):offer.fieldEffect===undefined)&&
        (publicCorrection?publicCorrection.validOffer(offer):offer.publicCorrection===undefined)&&
        (publicDisclosure?publicDisclosure.validOffer(offer):offer.publicDisclosure===undefined&&offer.disclosureResolution===undefined)&&
        (summoningSource?summoningSource.validOffer(offer):offer.summoningSource===undefined)&&
        offer.requires.every(id=>facts.get(id).kind==='fact'&&!agreementFacts.includes(id))&&
        (offer.consent===undefined||facts.get(offer.consent)?.kind==='fact'&&!facts.get(offer.consent).identifies))&&
      new Set(derived).size===derived.length&&!direct.some(id=>derived.includes(id))&&
      (identityProof||independent(comparisons.map(pair=>pair.result))>=world.identitySources)&&
      new Set(comparisons.map(pair=>pair.material)).size===comparisons.length);
  }
  requireWorld(!(deviceTests||witnessReadings)||negotiation);
  if(handoff!==undefined) {
    requireWorld(only(handoff,['recipient','beneficiary','attendant','request','reservation','placement','consent','cost'])&&
      handoff.recipient===subject&&positive(handoff.cost)&&
      new Set([subject,handoff.beneficiary,handoff.attendant]).size===3&&
      person(entities.get(handoff.beneficiary)??{})&&person(entities.get(handoff.attendant)??{})&&
      entities.get(handoff.beneficiary).at===entities.get(handoff.attendant).at);
    const stages=[handoff.request,handoff.reservation,handoff.placement,handoff.consent];
    const results=comparisons.map(pair=>pair.result);
    const proof=entities.get(subject).comparisons??[];
    requireWorld(records(stages)&&stages.slice(1).every(id=>facts.get(id).kind==='fact')&&
      new Set([...stages,...results,...relocationResults]).size===stages.length+results.length+relocationResults.length&&
      new Set(proof.map(pair=>pair.material)).size===proof.length&&
      new Set(proof.map(pair=>facts.get(pair.result).source)).size>=world.identitySources&&
      !direct.some(id=>stages.includes(id)||results.includes(id))&&!boundResults.some(id=>stages.includes(id)));
  }

  const allowInquiry=Boolean(freeInquiry&&negotiation&&offers.size&&world.fieldwork&&!transfer?.rule.immediate);
  const interactions=createFieldInteractions(pack.interactions,{assert:requireWorld,only,key,entities,places,facts,
    topics:world.fieldwork?.topics??[],canAttend,allowInquiry});

  // Story nodes describe presentation. A selected reply also identifies what can be reviewed.
  const nodes=story.nodes??[], endings=story.endings??[];
  const locations=story.locations??[], labels=story.choices??{};
  const notices=story.notices??[], legacyNotices=legacySave?.notices??[];
  const speakers=story.speakers??{};
  const {trade,negotiation:negotiationCopy}=story;
  const validContext=value=>only(value,['at','facts','excludes','actors','verified','quote','hasQuote','paid','gathered','seen','entered',
    'opened','consented','flags','without'])&&
    interactions.validFlags(value.flags??[])&&interactions.validFlags(value.without??[])&&
    (value.at===undefined||places.has(value.at))&&records(value.facts??[])&&records(value.excludes??[])&&
    (value.actors===undefined||Array.isArray(value.actors)&&value.actors.every(id=>entities.has(id)))&&
    (value.quote===undefined||transfer?.quotes.has(value.quote))&&
    [value.verified,value.hasQuote,value.paid,value.gathered,value.entered,value.opened,value.consented]
      .every(flag=>flag===undefined||typeof flag==='boolean')&&
    (value.seen===undefined||isText(value.seen));
  function context(s,w={}) {
    return interactions.holds(s,{flags:w.flags,without:w.without})&&(w.at===undefined||s.position===w.at)&&hasFacts(s,w.facts??[])&&!(w.excludes??[]).some(id=>s.evidence.includes(id))&&
      (w.actors??[]).every(id=>present(s,id))&&(w.verified===undefined||Boolean(s.verified)===w.verified)&&
      (w.quote===undefined||s.currentQuote===w.quote)&&(w.hasQuote===undefined||Boolean(s.currentQuote)===w.hasQuote)&&
      (w.paid===undefined||Boolean(s.transaction)===w.paid)&&(w.gathered===undefined||Boolean(s.gathered)===w.gathered)&&
      (w.entered===undefined||Boolean(s.firstEntrance)===w.entered)&&
      (w.opened===undefined||openedBySubject(s)===w.opened)&&
      (w.consented===undefined||Boolean(s.consentReceipt)===w.consented)&&
      (w.seen===undefined||s.history.some(entry=>entry.id===w.seen&&entry.event.type!=='exhausted'));
  }
  const outcomes=[...Object.values(eventTypes),'moved','observed','talked','focused','identified','persuaded','confronted','secured',
    'withdrawn','operated','waited','used','compared','requested','reserved','received','acknowledged','opened','agreed','returned',
    'records-compared',
    'scenario-tested',
    'issuer-held-accountable',
    'signed','refused','relief-dispatched','relief-on-post','gathered','quoted','transferred','researched','equipped','photographed',
    'relocated','obligation-released','credential-issued','obligation-settled','procedure-prepared','procedure-effective','device-tested','passage-cleared','passage-cooperated','passage-departed',
    'carry-authorized','publication-stopped','publication-conflict-resolved','witness-read','material-taken','material-discarded',
    'collaborator-ready','local-handoff-completed','public-record-reconciled','public-record-corrected',
    'field-trial','trial-recovered','review-record-destroyed','subject-testified',
    ...(siteTrial?siteTrialStages.map(step=>step.type):[]),
    ...(allocation?allocationStages.map(step=>step.type):[]),
    ...(protection?['witness-protected']:[]),
    ...(property?['pledge-redeemed','property-restored']:[]),
    ...protectedStages.map(stage=>stage.type),
    'continuity-tested','function-isolated','continuity-verified',
    'custody-witnessed','custody-sealed','custody-shared',
    'public-disclosure-prepared','material-disclosed','hearing-dossier-submitted','public-disclosure-followed-up',
    'disclosure-permitted','witness-contract-signed','statement-published','statement-archived',
    'dossier-filed','dossier-published','dossier-hearing-verified',
    'source-protection-confirmed','summoning-source-cut','summoning-source-verified','site-prevented'];
  const validWhen=when=>only(when,['event','target','outcome','basis','facts','acquired','offer','variant','before','state','reading'])&&
    outcomes.includes(when.event)&&(when.target===undefined||entities.has(when.target)||when.event==='moved'&&links.has(when.target))&&
    records(when.facts??[])&&(when.variant===undefined||key(when.variant))&&
    [when.before,when.state].every(value=>value===undefined||validContext(value))&&
    (when.acquired===undefined||facts.has(when.acquired))&&
    (when.reading===undefined||['device-tested','witness-read'].includes(when.event)&&witnessReadings?.ids.has(when.reading))&&
    (when.offer===undefined||offerKnown(when.offer)&&['agreed','returned','quoted','transferred'].includes(when.event))&&
    (when.outcome===undefined||key(when.outcome))&&(when.basis===undefined||
      ['voluntary','controlled'].includes(when.basis));
  const validNotices=list=>Array.isArray(list)&&list.every(n=>only(n,['when','text'])&&validWhen(n.when)&&isText(n.text));
  const receiptCopy=copy=>only(copy,['summary','steps'])&&isText(copy.summary)&&
    Array.isArray(copy.steps)&&copy.steps.every(isText);
  const validBackdrop=backdrop=>only(backdrop,['description','image','hotspots'])&&isText(backdrop.description)&&
    (backdrop.image===undefined||isText(backdrop.image))&&Array.isArray(backdrop.hotspots)&&backdrop.hotspots.every(point=>
      entities.has(point?.id)||[...links.values()].some(link=>link.id===point?.id||link.hotspot?.id===point?.id));
  const validChoice=row=>only(row,['label','detail','variants','evidenceRequired'])&&isText(row.label)&&
    (row.evidenceRequired===undefined||isText(row.evidenceRequired))&&
    (row.detail===undefined||isText(row.detail))&&(row.variants===undefined||Array.isArray(row.variants)&&row.variants.every(v=>
      only(v,['when','label','detail'])&&validContext(v.when)&&isText(v.label)&&(v.detail===undefined||isText(v.detail))));
  const validCopy=(copy,keys)=>only(copy,keys)&&Object.values(copy).every(isText);
  requireWorld(only(story,['intro','nodes','endings','notices','locations','choices','investigation','receipt','receipts','speakers',
    'facts','trade','negotiation'])&&
    validNotices(notices)&&(story.receipt===undefined||receiptCopy(story.receipt))&&
    only(speakers,Object.keys(speakers))&&Object.entries(speakers).every(([id,speaker])=>key(id)&&
      only(speaker,['label','confirmedLabel','anchorId','role','mode'])&&isText(speaker.label)&&
      (speaker.confirmedLabel===undefined||isText(speaker.confirmedLabel)&&entities.has(id))&&['field','player'].includes(speaker.role)&&
      ['thought','speech'].includes(speaker.mode)&&(speaker.anchorId===undefined||entities.has(speaker.anchorId)))&&
    (story.receipts===undefined||only(story.receipts,[...offers.keys(),...(transfer?.quotes.keys()??[])])&&
      Object.values(story.receipts).every(receiptCopy))&&
    (negotiationCopy===undefined||procedures&&!trade&&only(negotiationCopy,['dispute','opening','offers','copy'])&&
      validCopy(negotiationCopy.dispute,['id','label'])&&validCopy(negotiationCopy.opening,['id','label','detail'])&&
      only(negotiationCopy.offers,[...offers.keys()])&&Object.values(negotiationCopy.offers).every(row=>validCopy(row,['label','detail']))&&
      only(negotiationCopy.copy,['offered','away','agreed','returned','returnReasons','returnedStep'])&&
      isText(negotiationCopy.copy.returnedStep)&&
      ['offered','away','agreed','returned'].every(phase=>validCopy(negotiationCopy.copy[phase],
        ['statusTag','statusPill','headline','guidanceLine']))&&validCopy(negotiationCopy.copy.returnReasons,
        ['returnAlreadyUsed','returnNotAuthorized','returnTargetUnavailable']))&&
    Array.isArray(locations)&&locations.every(row=>only(row,['at','facts','verified','fieldOnly','text','when'])&&
      places.has(row.at)&&records(row.facts??[])&&[row.verified,row.fieldOnly].every(value=>value===undefined||typeof value==='boolean')&&
      isText(row.text)&&(row.when===undefined||validContext(row.when)))&&
    only(labels,Object.keys(labels))&&Object.values(labels).every(validChoice)&&
    (story.facts===undefined||only(story.facts,[...facts.keys()])&&Object.values(story.facts).every(rows=>Array.isArray(rows)&&
      rows.every(row=>only(row,['when','text','sourceLabel'])&&validContext(row.when)&&isText(row.text)&&
        (row.sourceLabel===undefined||isText(row.sourceLabel)))))&&
    (trade===undefined||transfer?.rule.immediate&&only(trade,['dispute','quotes','witness','notes','section'])&&
      only(trade.dispute,['id','label'])&&key(trade.dispute.id)&&isText(trade.dispute.label)&&
      only(trade.quotes,[...transfer.quotes.keys()])&&[...transfer.quotes.keys()].every(id=>
        only(trade.quotes[id],['label','detail','steps'])&&isText(trade.quotes[id].label)&&isText(trade.quotes[id].detail)&&
        Array.isArray(trade.quotes[id].steps)&&trade.quotes[id].steps.every(isText))&&
      only(trade.witness,['source','scope'])&&key(trade.witness.source)&&Array.isArray(trade.witness.scope)&&trade.witness.scope.every(isText)&&
      Array.isArray(trade.notes)&&trade.notes.every(note=>only(note,['evidenceId','text'])&&facts.has(note.evidenceId)&&isText(note.text))&&
      only(trade.section,['label','index'])&&isText(trade.section.label)&&nonnegative(trade.section.index)&&
      Object.values(trade.quotes).every(q=>q.steps.length>trade.section.index))&&
    (legacySave===undefined||only(legacySave,['version','notices'])&&isText(legacySave.version)&&
      legacySave.version!==pack.version&&validNotices(legacyNotices))&&Array.isArray(nodes)&&nodes.every(n=>
    only(n,['when','lines','backdrop'])&&validWhen(n.when)&&(n.backdrop===undefined||validBackdrop(n.backdrop))&&
    Array.isArray(n.lines)&&n.lines.length&&
    n.lines.every(line=>only(line,['speaker','text','mode'])&&isText(line.text)&&
      (line.speaker===undefined||entities.has(line.speaker)||Object.hasOwn(speakers,line.speaker))&&
      (line.mode===undefined||['thought','speech'].includes(line.mode))))&&
    Array.isArray(endings)&&endings.every(r=>only(r,['when','result','label','speaker','quote','handoverSteps'])&&
      validWhen(r.when)&&r.when.event==='returned'&&isText(r.result)&&
      [r.label,r.speaker,r.quote].every(value=>value===undefined||isText(value))&&
      (r.handoverSteps===undefined||Array.isArray(r.handoverSteps)&&r.handoverSteps.every(isText))));

  const investigation=story.investigation??{
    investigationLanes:[{id:'identity',label:'身份材料'},{id:'scene',label:'现场事实'}],
    investigationCards:Object.fromEntries([...facts.values()].map(f=>[f.id,{lane:f.identifies?'identity':'scene',
      title:f.label,summary:f.text,keywords:[]}])),
    investigationLeads:[],investigationLinks:[],
  };
  requireWorld(only(investigation,['investigationLanes','investigationCards','investigationLeads','investigationLinks',
    'showLanePrompts','conditions'])&&
    [investigation.investigationLanes,investigation.investigationLeads,investigation.investigationLinks].every(Array.isArray)&&
    (investigation.showLanePrompts===undefined||typeof investigation.showLanePrompts==='boolean')&&
    (investigation.conditions===undefined||Array.isArray(investigation.conditions)&&investigation.conditions.every(row=>
      only(row,['key','when'])&&isText(row.key)&&validContext(row.when)))&&
    [...facts.keys()].every(id=>Array.isArray(investigation.investigationCards?.[id]?.keywords)));

  function createV03Run(seed=0) {
    return {caseId:pack.id,configId:pack.configId,version:pack.version,profile:pack.profile,
      seed:Number.isFinite(seed)?seed>>>0:0,revision:0,phase:'explore',elapsed:0,position:pack.start,
      visited:[pack.start],selected:null,verified:null,evidence:[],people:{},passages:{},
      ...(receiptRequired ? {consentReceipt:null} : {}),
      ...(prevention?{preventionState:prevention.initial()}:{}),
      ...(undertaking ? {undertakingReceipt:null} : {}),
      ...(linkedSignatures?{priorSignatureReceipt:null}:{}),
      ...(relief ? {reliefRecords:{dispatch:null,takeover:null,...(verifiedRelief?{checks:{},performance:null}:{})}} : {}),
      ...(transfer?transfer.initial():{}),
      ...(obligations?{obligations:obligations.initial(),...obligations.initialReceipts()}:{}),
      ...(procedures?{procedureRecords:procedures.initial()}:{}),
      ...(deviceTests?deviceTests.initial():{}),
      ...(returnChannel?{channelOutputs:returnChannel.initial()}:{}),
      ...(localPassage?{localPassageState:localPassage.initial()}:{}),
      ...(localHandoff?{localHandoffState:localHandoff.initial()}:{}),
      ...(fieldTrial?{fieldTrialState:fieldTrial.initial()}:{}),
      ...(allocation?{allocationState:allocation.initial()}:{}),
      ...(allocation?.delivery?{transaction:null}:{}),
      ...(testimony?{testimonyReceipt:null}:{}),
      ...(privateReview?{privateReviewReceipt:null}:{}),
      ...(protectedReview?{protectedReview:protectedReview.initial()}:{}),
      ...(protection?{witnessProtection:{protection:null,account:null}}:{}),
      ...(independentReview?{independentReviewReceipt:null}:{}),
      ...(continuity?{continuityState:continuity.initial()}:{}),
      ...(custody?{custodyState:custody.initial()}:{}),
      ...(carriedReturn?carriedReturn.initial():{}),
      ...(property?property.initial():{}),
      ...(publication?{localPublicationState:publication.initial()}:{}),
      ...(publicCorrection?{publicCorrectionState:publicCorrection.initial()}:{}),
      ...(publicDisclosure?{publicDisclosureState:publicDisclosure.initial()}:{}),
      ...(accountability?{accountability:null}:{}),
      ...(summoningSource?{summoningSourceState:summoningSource.initial()}:{}),
      ...(transfer?.rule.gather||fieldwork?{actorPositions:(verifiedRelief?.positions??(x=>x))(
        Object.fromEntries([...entities.values()].filter(person).map(e=>[e.id,e.at])))}:{}),
      ...(fieldwork?{firstEntrance:null}:{}),
      inventory:Object.fromEntries([...items].filter(([id])=>!fieldItems.has(id)).map(([id,item])=>[id,item.uses])),history:[],report:null};
  }

  const stance=(s,id)=>s.people[id]??'neutral';
  function support(s,topic) {
    const weights=new Map();
    for(const id of s.evidence) {
      const {bearing,source}=facts.get(id);
      if(bearing?.topic===topic) weights.set(source,Math.max(weights.get(source)??0,bearing.weight));
    }
    return [...weights.values()].reduce((sum,n)=>sum+n,0);
  }
  function talkReply(s,entity) {
    const offer=entity.offer;
    const terms=offer&&support(s,offer.topic)>=offer.threshold?[offer.fact]:[];
    const offered=[...new Set([...(entity.testimony??[]),...terms])];
    const acquired=offered.filter(id=>!s.evidence.includes(id));
    const event={type:'talked',target:entity.id,facts:acquired};
    const {node,notice}=talkPresentation({flags:s.flags,evidence:[...s.evidence,...acquired]},event);
    // The selected branch identifies the reply. Evidence receipts are tracked separately.
    function condition(entry) {
      if(!entry) return null;
      const {target,facts,state,before}=entry.when;
      const branch=[target??null,[...new Set(facts??[])].sort()];
      if([state,before].some(w=>w?.flags||w?.without))
        branch.push(...[state,before].map(w=>[w?.flags??[],w?.without??[]]));
      return branch;
    }
    const visible=node ? ['node',condition(node)] : notice ? ['notice',condition(notice)] : ['default'];
    return {visibleKey:JSON.stringify(visible),recordKey:JSON.stringify([visible,acquired]),
      previousKey:JSON.stringify([condition(node),offered]),node,notice,acquired};
  }
  function hasReadReply(s,entity,reply,key='visibleKey') {
    const known={evidence:[]};
    for(const {event} of s.history) {
      if(event.type==='talked'&&event.target===entity.id&&talkReply(known,entity)[key]===reply[key]) return true;
      interactions.replayFlags(known,event);
      known.evidence.push(...(event.facts??[]));
    }
    return false;
  }
  function identitySources(s,id) {
    const proof=receiptRequired?identityProof??entities.get(id)?.comparisons?.map(pair=>pair.result)??[]:null;
    return new Set(s.evidence.filter(ref=>!proof||proof.includes(ref))
      .map(ref=>facts.get(ref)).filter(f=>f.identifies===id).map(f=>f.source));
  }

  function signed(s) {
    if(property) return property.ready(s);
    if(subjectAgreement) return !!subjectAgreement.current(s);
    if(linkedSignatures) return !!linkedSignatures.current(s);
    const receipt=s.undertakingReceipt;
    const event=s.history[(receipt?.revision??0)-1]?.event;
    return receipt?.undertakingId===undertaking.id&&receipt.signerId===undertaking.signer&&receipt.at===undertaking.at&&
      event?.type==='signed'&&event.target===undertaking.signer&&event.undertaking===undertaking.id&&
      event.facts?.includes(undertaking.receiptFact)&&s.evidence.includes(undertaking.receiptFact);
  }

  function reliefRecorded(s,step) {
    const record=s.reliefRecords[step.verb];
    const event=s.history[(record?.revision??0)-1]?.event;
    return record?.unit===relief.unit&&record.at===step.at&&record.targetId===step.target&&
      record.source===facts.get(step.fact).source&&event?.type===step.event&&event.target===step.target&&
      event.unit===relief.unit&&event.at===step.at&&event.facts?.includes(step.fact)&&s.evidence.includes(step.fact)&&
      (!verifiedRelief||verifiedRelief.recorded(s,step.verb));
  }

  function reliefOnPost(s) {
    const [dispatch,post]=reliefSteps;
    return reliefRecorded(s,dispatch)&&reliefRecorded(s,post)&&
      s.reliefRecords.takeover.dispatchRevision===s.reliefRecords.dispatch.revision&&
      s.reliefRecords.takeover.revision>s.reliefRecords.dispatch.revision;
  }

  const negotiationStarted=s=>negotiation.opening===undefined?openedBySubject(s):s.evidence.includes(negotiation.opening);
  const localConditions=(s,rule)=>(rule.present??[]).every(id=>present(s,id))&&
    !(rule.excludes??[]).some(id=>s.evidence.includes(id));
  function comparisonRevision(s,id) {
    const rule=materialChecks.get(id);
    const revision=rule&&s.evidence.includes(id)?1+s.history.findIndex(({event,args})=>
      event.type==='compared'&&event.variant===id&&event.target===rule.target&&event.at===rule.at&&
      args.targetId===rule.target&&event.facts?.includes(id)&&sameJSON(args.materialIds,rule.materials)):0;
    if(revision&&rule.witness&&!witnessedCheck.recorded(s,revision)) return 0;
    if(revision&&rule.prevention&&!prevention.recorded(s,revision)) return 0;
    if(revision&&independentReview&&!independentReview.recorded(s,revision)) return 0;
    return revision;
  }
  function hasComparisonRecords(s,ids) {
    return hasFacts(s,ids)&&ids.every(id=>!materialChecks.has(id)||comparisonRevision(s,id)>0);
  }
  const procedureReceipt=(s,offer)=>s.position===negotiationPlace&&present(s,subject)?
    procedures.recorded(s,offer.procedure):null;
  function offerBasisRevision(s,offer) {
    const basis=offer.basisAction;
    const {type,variant,relocation}=fieldwork.offerOrigin(basis);
    if(relocation&&!relocation.actors.every(actor=>positionOf(s,actor)===relocation.to)) return 0;
    return s.history.findIndex(({id,args,event})=>id===basis.actionId&&args.targetId===basis.target&&
      event.type===type&&event.target===basis.target&&event.variant===variant&&event.facts?.includes(basis.fact)&&
      (relocation?event.from===basis.at&&event.to===relocation.to&&sameJSON(event.actors,relocation.actors):true))+1;
  }
  function consentActionBasis(s,offer) {
    const basis=[];
    for(const required of offer.requiredActions) {
      const origin=fieldwork.origins.get(required.actionId);
      const revision=1+s.history.findIndex(({id,args,event})=>id===required.actionId&&args.targetId===required.target&&
        event.type==='researched'&&event.target===required.target&&event.at===required.at&&
        event.variant===origin.variant&&event.facts?.includes(required.record));
      if(!revision||!s.evidence.includes(required.record)) return null;
      const isClaim=facts.get(required.record).kind==='claim';
      const openedRevision=isClaim?1+s.history.findIndex(({event})=>event.type==='opened'&&event.target===required.target):0;
      if(isClaim&&(!openedRevision||openedRevision>=revision)) return null;
      basis.push({...required,revision,...(isClaim?{openedRevision}:{})});
    }
    return basis;
  }
  function actionBasedConsent(s,offer,receipt,event) {
    const basis=consentActionBasis(s,offer);
    return !!basis&&receipt.at===negotiationPlace&&event?.at===receipt.at&&
      basis.every(record=>record.revision<receipt.revision)&&
      sameJSON(receipt.actionBasis,basis)&&sameJSON(event.actionBasis,basis);
  }
  const offerReady=(s,offer)=>localConditions(s,offer)&&hasComparisonRecords(s,offer.requires)&&(!offer.undertaking||signed(s))&&
    (!offer.relief||reliefOnPost(s))&&(!offer.transfer||transfer.recorded(s))&&(!offer.obligation||obligations.ready(s,offer))&&
    (!issuer||issuer.current(s))&&
    (!offer.procedure||procedureReceipt(s,offer))&&(!offer.channel||returnChannel.review(s))&&
    (!offer.passage||localPassage.current(s))&&(!offer.localHandoff||localHandoff.current(s))&&
    (!offer.fieldTrial||fieldTrial.completed(s))&&
    (!afterReview||afterReview.completed(s))&&
    (!protectedReview||protectedReview.current(s))&&
    (!offer.continuityCheck||continuity.current(s))&&
    (!offer.witnessedCustody||custody.current(s))&&
    (!offer.publicCorrection||publicCorrection.current(s))&&
    (!offer.publicDisclosure||publicDisclosure.consentBasis(s,offer))&&
    (!offer.summoningSource||summoningSource.current(s))&&
    (!offer.basisAction||offerBasisRevision(s,offer)>0)&&
    (!offer.requiredActions||consentActionBasis(s,offer))&&
    (!offer.fieldEffect||fieldEffect.current(s));
  function returnBlock(s,entity) {
    if(s.verified!==entity.id||entity.id!==subject) return '尚未核实该对象身份。';
    const site=sites.get(s.position);
    if(!site) return '此处没有现场送还通道。';
    if(receiptRequired) {
      const receipt=s.consentReceipt;
      if(negotiation) {
        const offer=offers.get(receipt?.offerId);
        const acceptance=s.history[(receipt?.revision??0)-1]?.event;
        const accepted=receipt?.recipientId===entity.id&&receipt.consent===true&&stance(s,entity.id)==='consented';
        if(transfer?.rule.immediate) return accepted&&transfer.recorded(s)&&acceptance?.type==='transferred'&&
          receipt.offerId===s.transaction.offer&&receipt.revision===s.transaction.revision&&receipt.transferRevision===receipt.revision?
          null:'尚未取得本人在交割后的同意。';
        return offer&&accepted&&(!offer.transfer||receipt.transferRevision===s.transaction?.revision)&&
          (!allocation?.delivery||allocation.delivery.authorized(s,receipt,acceptance))&&
          (!verifiedRelief||verifiedRelief.authorized(s,receipt,acceptance))&&
          (!property||property.authorized(s,receipt,acceptance))&&
          (!subjectAgreement||subjectAgreement.authorized(s,receipt,acceptance))&&
          (!linkedSignatures||linkedSignatures.authorized(s,receipt,acceptance))&&
          (!witnessedCheck||receipt.witnessRevision>0&&receipt.witnessRevision<receipt.revision&&
            receipt.witnessRevision===acceptance?.witnessRevision&&
            receipt.witnessRevision===comparisonRevision(s,offer.witnessedCheck))&&
          (!prevention||receipt.preventionRevision>0&&receipt.preventionRevision<receipt.revision&&
            receipt.preventionRevision===acceptance?.preventionRevision&&
            receipt.preventionRevision===preventionRevision(s))&&
          (!offer.channel||returnChannel.authorized(s,receipt,acceptance))&&
          (!offer.passage||localPassage.authorized(s,receipt,acceptance))&&
          (!offer.localHandoff||localHandoff.authorized(s,receipt,acceptance))&&
          (!offer.fieldTrial||fieldTrial.authorized(s,receipt,acceptance))&&
          (!afterReview||afterReview.authorized(s,receipt,acceptance))&&
          (!independentReview||independentReview.authorized(s,receipt,acceptance))&&
          (!protectedReview||protectedReview.authorized(s,receipt,acceptance))&&
          (!offer.continuityCheck||continuity.authorized(s,receipt,acceptance))&&
          (!offer.witnessedCustody||custody.authorized(s,receipt,acceptance))&&
          (!offer.publicCorrection||publicCorrection.authorized(s,receipt,acceptance))&&
          (!offer.publicDisclosure||publicDisclosure.authorized(s,offer,receipt,acceptance))&&
          (!offer.summoningSource||summoningSource.authorized(s,receipt,acceptance))&&
          (!offer.basisAction||receipt.basisRevision>0&&receipt.basisRevision===offerBasisRevision(s,offer)&&
            receipt.basisRevision===acceptance?.basisRevision&&receipt.revision>receipt.basisRevision)&&
          (!offer.requiredActions||actionBasedConsent(s,offer,receipt,acceptance))&&
          (!offer.obligationOutcome||obligations.authorized(s,offer,receipt,acceptance))&&
          (!issuer||issuer.authorized(s,receipt,acceptance))&&
          (!offer.fieldEffect||receipt.fieldEffectRevision===fieldEffect.current(s)?.revision&&
            receipt.fieldEffectRevision===acceptance?.fieldEffectRevision&&receipt.revision>receipt.fieldEffectRevision)&&
          (!offer.procedure||receipt.procedureRevision===procedureReceipt(s,offer)?.revision&&
            receipt.procedureRevision===acceptance?.procedureRevision&&receipt.revision>receipt.procedureRevision)&&
          acceptance?.type==='agreed'&&acceptance.target===entity.id&&acceptance.offer===offer.id&&
          offer.consent===receipt.evidenceId&&(offer.consent===undefined||acceptance.facts?.includes(offer.consent)&&
            s.evidence.includes(offer.consent))&&negotiationStarted(s)&&offerReady(s,offer)?null:'尚未取得本人对现场方案的同意。';
      }
      return receipt?.recipientId===entity.id&&receipt.consent===true&&receipt.evidenceId===handoff.placement&&
        s.evidence.includes(handoff.placement)&&s.evidence.includes(handoff.consent)?null:'尚无本人核交后的送还依据。';
    }
    const condition=stance(s,entity.id);
    if(condition!=='consented'&&!(condition==='controlled'&&site.policy==='pilot-controlled')) return '尚无送还依据。';
    const passage=entities.get(site.passage);
    const observed=s.passages[passage.id];
    return (passage.kind==='point' ? observed?.verified&&passage.stable : observed?.until>s.elapsed)
      ? null : '送还通道目前不安全。';
  }

  // Refusal claims are permanent. Transient absence, lacking evidence and
  // currently disabled offers are not proof that a case has become unwinnable.
  function sealed(s) {
    if(!freeInquiry||!offers.size||transfer?.rule.immediate||s.consentReceipt||s.phase!=='explore') return false;
    const claims=new Set(s.history.filter(r=>r.event.type==='refused').flatMap(r=>r.event.facts??[]));
    return claims.size>0&&[...offers.values()].every(o=>o.excludes?.some(id=>claims.has(id)&&s.evidence.includes(id)));
  }

  const publicProof=identityProof??comparisons.map(pair=>pair.result);
  function candidates(s,oldAttempt=false) {
    if(s.phase!=='explore') return [];
    const picks=[];
    function add(verb,target,{label,link,item,blocked,reply,comparison,proof,offer,topic,reliefStep,completed=false,
      cost,category,parameters,variant,confirm,tradeQuote,discovery,equipment,repeatable,relocation,materialCheck,obligation,
      procedure,procedureOption,deviceTest,witnessReading,interaction,mustFinishBeforeLimit=false}={}) {
      const spec=verbs[verb], id=[verb,target,item?.id??comparison?.material??offer?.id??topic?.id??variant,
        procedure?.id,procedureOption?.id].filter(Boolean).join(':');
      const args=link?{edgeId:link.id}:item?{targetId:target,instanceId:item.id}:{targetId:target};
      if(comparison) args.materialId=comparison.material;
      if(proof) args.evidenceIds=proof;
      if(offer) args.offerId=offer.id;
      if(topic) args.topicId=topic.id;
      if(verb==='sign') args.undertakingId=undertaking.id;
      if(reliefStep) args.unit=relief.unit;
      Object.assign(args,parameters);
      const gate=(verb==='ask'||verb==='read')&&interactions.gates.get(variant);
      if(gate&&!interactions.holds(s,gate.visibleWhen)) return;
      if(gate&&!interactions.holds(s,gate.requires)) blocked??='须先核查相关材料。';
      const alreadyRead=completed||reply&&!reply.acquired.length&&hasReadReply(s,entities.get(target),reply);
      if(!alreadyRead&&!blocked&&id===protection?.accountId&&!protection.current(s))
        blocked='尚缺本次安置记录。';
      if(!alreadyRead&&!blocked&&id===prevention?.conclusionId&&!prevention.canCheck(s))
        blocked='须先核查相关材料。';
      if(!alreadyRead&&!blocked&&id===localHandoff?.review?.actionId&&!localHandoff.review.canReview(s))
        blocked='须先核实两份独立材料。';
      const tooLate=mustFinishBeforeLimit&&s.elapsed+cost>=pack.timeLimit;
      // A target-specific label or hint can disclose the answer before submission.
      const copy=verb==='verify'&&allowInquiry?null:Object.hasOwn(labels,id)?labels[id]:null;
      const presentation=copy?.variants?.find(row=>context(s,row.when))??copy;
      picks.push({verb,id,type:spec.type??'interact',target,args,reply,comparison,offer,topic,reliefStep,tradeQuote,variant,
        discovery,relocation,materialCheck,obligation,procedure,procedureOption,deviceTest,witnessReading,interaction,
        cost:alreadyRead?0:cost??link?.cost??reliefStep?.cost??(verb==='receive'?handoff.cost:verb==='sign'?undertaking.cost:spec.cost),
        label:verb==='verify'&&interactions.followUp(s,target)&&!blocked?'补交材料并复核身份':presentation?.label??label??spec.label,enabled:!blocked&&!alreadyRead&&!tooLate,
        ...(presentation?.detail?{detail:presentation.detail}:{}),
        disabledReason:alreadyRead?{code:'alreadyDone',text:deviceTest?'该项检验已记录，可回顾。':
          witnessReading?'该项核阅已记录，可回顾。':
          procedure?'该项办理已记录。':'这段问话已记录，可回顾。'}:
          tooLate?{code:'insufficientTime',text:'剩余时间不足以完成这项操作。'}:
            blocked?{code:'worldConditionRequired',text:offer||allocation||siteTrial||reviewEscort||linkedSignatures||afterReview||protectedReview||protection||
              world.publicDisclosure?.method==='witnessed-statement'?presentation?.evidenceRequired??blocked:blocked}:null,
        entry:verb==='closeInquiry'?'case':link?'map':verb==='discardMaterial'?'box':'hotspot',fieldChoice:{category:category??(materialCheck||obligation&&person(entities.get(target))?'talk':spec.category),
          order:Object.keys(verbs).indexOf(verb),
          node:reply?.recordKey??interaction?.id??null,repeatable:repeatable??(!reply&&!receiptRequired),publicBlocked:verb==='return'},
        ...(verb==='return'?{fieldReturn:true,requiresConfirmation:true}:{}),
        ...(verb==='receive'||confirm?{fieldConfirmation:true,requiresConfirmation:true}:{}),
        ...(item?{itemId:item.id,toolName:item.label}:{}),
        ...(equipment?{itemId:equipment.visual,item:boxItem(equipment,equipment.uses),
          pickupPreview:{fits:true,placements:[...(verb==='takeMaterial'?[...items.values()].filter(item=>
            Object.hasOwn(s.inventory,item.id)):[]),equipment].map(item=>({instanceId:item.id,x:item.x,y:item.y,rotation:item.rotation??0})),
          discardOptions:[]}}:{}),
      });
    }
    if(receiptRequired&&s.consentReceipt) {
      const recipient=entities.get(subject);
      if(present(s,recipient.id)) add('return',recipient.id,{blocked:returnBlock(s,recipient)});
      return picks;
    }
    if(sealed(s)) add('closeInquiry','case',{confirm:true});
    else if(interactions.unresolved(s)) add('closeInquiry','case',{confirm:true,label:'放弃本次调查'});
    for(const link of links.values()) if(link.from===s.position&&placeOpen(s,places.get(link.to))) {
      const blocked=link.requiresAny&&!link.requiresAny.some(id=>s.evidence.includes(id))||
        link.requiresVisit&&!s.visited.includes(link.requiresVisit);
      const period=link.departure?.period;
      add('move',link.id,{link,label:'前往'+places.get(link.to).label,
        cost:period?link.cost+(period-s.elapsed%period)%period:undefined,
        blocked:blocked?'尚缺可供通行的记录。':fieldwork?.travelBlock(s,link)});
    }
    for(const pickup of fieldwork?.pickups.values()??[]) if(Object.hasOwn(s.inventory,pickup.item)) {
      add('discardMaterial',pickup.item,{label:'舍弃'+items.get(pickup.item).label,parameters:{instanceId:pickup.item},
        discovery:[pickup.result]});
    }
    for(const entity of entities.values()) if(present(s,entity.id)) {
      const {id}=entity;
      if(!receiptRequired||entity.records?.length) add('observe',id,{completed:receiptRequired&&hasFacts(s,entity.records)});
      if(entity.kind==='gate') {
        if(atPlace(s,entity.operator)&&!busy(stance(s,entity.operator))) add('operate',id);
        add('wait',id);
      }
      const reading=entity.reading;
      for(const item of items.values()) if(reading&&reading.medium===item.medium&&
        (s.inventory[item.id]===null||s.inventory[item.id]>0)&&
        (reading.instanceId===undefined||reading.instanceId===item.id&&s.position===entity.at&&
          !reading.excludes.some(fact=>s.evidence.includes(fact)))) {
        add('use',id,{item,label:'使用'+item.label,cost:reading.cost,completed:reading.once&&hasFacts(s,reading.records),
          mustFinishBeforeLimit:reading.instanceId!==undefined,
          blocked:hasFacts(s,reading.requires??[])?null:'尚缺工具检验的前置记录。'});
      }
      transfer?.candidates(s,id,add);
      fieldwork?.candidates(s,id,add);
      if(!person(entity)) interactions.candidates(s,entity,add);
      verifiedRelief?.candidates(s,id,add);
      obligations?.candidates(s,id,add,issuer?issuer.verified:hasComparisonRecords);
      issuer?.candidates(s,id,add);
      procedures?.candidates(s,id,add);
      deviceTests?.candidates(s,id,add,witnessReadings?.ready);
      witnessReadings?.candidates(s,id,add);
      localPassage?.candidates(s,id,add);
      localHandoff?.candidates(s,id,add);
      carriedReturn?.candidates(s,id,add);
      property?.candidates(s,id,add);
      publication?.candidates(s,id,add);
      publicCorrection?.candidates(s,id,add);
      publicDisclosure?.candidates(s,id,add);
      summoningSource?.candidates(s,id,add);
      continuity?.candidates(s,id,add);
      fieldTrial?.environmentCandidates?.(s,id,add);
      allocation?.candidates(s,id,add);
      protectedReview?.candidates(s,id,add);
      protection?.candidates(s,id,add);
      custody?.candidates(s,id,add);
      for(const comparison of entity.checks??[]) if(comparison.showMissing||s.evidence.includes(comparison.material)) {
        add('compare',id,{comparison,completed:s.evidence.includes(comparison.result),
          blocked:s.evidence.includes(comparison.material)?null:'尚缺用于查验的材料。'});
      }
      if(!person(entity)) {
        if(fieldwork?.anchors.has(id)) refusalChoices(s,id,add);
        continue;
      }
      if(receiptRequired) {
        if(entity.testimony?.length) add('talk',id,{reply:talkReply(s,entity)});
        if(handoff) handoffChoices(s,entity,add);
        else negotiationChoices(s,entity,add,()=>picks.some(p=>p.entry==='hotspot'&&p.target===id));
        const local=picks.filter(p=>p.entry==='hotspot'&&p.target===id);
        const configured=interactions.at(s,id);
        if((allowInquiry&&local.length||configured)&&!s.verified&&s.selected!==id) add('focus',id,{repeatable:true});
        if(local.length||configured) interactions.candidates(s,entity,add,local.find(p=>p.verb==='verify'),oldAttempt);
        continue;
      }
      interactions.candidates(s,entity,add);
      if(!busy(stance(s,id))) add('talk',id,{reply:talkReply(s,entity)});
      if(s.selected!==id) {
        add('focus',id);
        continue;
      }
      if(s.verified!==id) add('verify',id);
      const posture=stance(s,id);
      if(posture==='neutral') {
        add('persuade',id);
        add('confront',id);
      }
      if(['engaged','yielded'].includes(posture)) add('secure',id);
      if(busy(posture)) add('withdraw',id);
      add('return',id,{blocked:returnBlock(s,entity)});
    }
    return picks;
  }

  const hasFacts=(s,ids)=>ids.every(id=>s.evidence.includes(id));
  const placeOpen=(s,place)=>hasFacts(s,place.requires??[])&&(!place.requiresAny||place.requiresAny.some(id=>s.evidence.includes(id)));

  function compareAndIdentify(s,entity,add) {
    const {id,comparisons=[]}=entity;
    for(const comparison of comparisons) add('compare',id,{
      comparison,completed:s.evidence.includes(comparison.result),
      blocked:s.evidence.includes(comparison.material)?null:'还缺用于当面核对的材料。',
    });
    if(s.verified) return;
    const proof=(allowInquiry?publicProof:identityProof??comparisons.map(pair=>pair.result)).filter(ref=>s.evidence.includes(ref));
    const ready=allowInquiry?independent(proof)>=world.identitySources:identitySources(s,id).size>=world.identitySources;
    const cost=identitySite?.cost??verbs.verify.cost;
    const completed=allowInquiry&&s.history.some(({event})=>event.type==='identified'&&event.target===id);
    add('verify',id,{proof,completed,cost:ready&&interactions.followUp(s,id)?Math.max(0,cost-1):cost,
      blocked:ready?null:'尚缺独立的本人核对材料。'});
  }

  function handoffChoices(s,entity,add) {
    const {id}=entity;
    const has=fact=>s.evidence.includes(fact);
    if(id===handoff.attendant) {
      if(has(handoff.request)) add('reserve',id,{completed:has(handoff.reservation)});
      if(has(handoff.reservation)&&atPlace(s,handoff.beneficiary)) add('receive',id,{completed:has(handoff.placement)});
    }
    if(id!==handoff.recipient) return;
    compareAndIdentify(s,entity,add);
    if(s.verified!==id) return;
    add('request',id,{completed:has(handoff.request)});
    if(has(handoff.placement)) add('acknowledge',id,{completed:has(handoff.consent)});
    add('return',id,{blocked:returnBlock(s,entity)});
  }

  function refusalChoices(s,id,add) {
    for(const topic of refusals.values()) if(topic.target===id&&(topic.at===undefined||topic.at===s.position)&&
      (topic===prevention?.refusal?prevention.canRefuse(s):localConditions(s,topic))&&
      (!topic.afterIdentity||s.verified===id)&&(!topic.requiresOpened||openedBySubject(s))) {
      add('raise',id,{topic,completed:s.evidence.includes(topic.claim),
        blocked:hasFacts(s,topic.requires)?null:'尚缺提出此说法所需的材料。'});
    }
  }

  // A witness in a group hotspot or an escort in transit need not have a
  // separate point. Do not create one just by visiting an identity site.
  function independentPoint(s,id) {
    if(!identityProof) return !!entities.get(id).comparisons?.length;
    const {anchors=[],topics,routes=[]}=world.fieldwork;
    return !anchors.some(a=>atPlace(s,a.id)&&a.actors.includes(id))&&
      !topics.some(t=>t.at===s.position&&t.present?.includes(id))&&
      !routes.some(r=>r.moves.some(m=>m.escort&&m.actor===id&&m.to===s.position));
  }
  function negotiationChoices(s,entity,add,hasPoint) {
    const {id}=entity;
    if(linkedSignatures) linkedSignatures.candidates(s,id,add);
    else if(!property&&!subjectAgreement&&id===undertaking?.signer&&localConditions(s,undertaking)) add('sign',id,{completed:!!s.undertakingReceipt,
      blocked:hasFacts(s,undertaking.requires)?null:'尚缺办理签收所需的材料。'});
    for(const step of reliefSteps) if(id===step.target&&s.position===step.at) {
      const ready=hasFacts(s,step.requires)&&(step.verb==='dispatch'||reliefRecorded(s,reliefSteps[0]))&&
        (!verifiedRelief||verifiedRelief.ready(s,step.verb));
      add(step.verb,id,{reliefStep:step,completed:!!s.reliefRecords[step.verb],
        blocked:ready?null:'尚缺本次调派或现场核验的依据。'});
    }
    refusalChoices(s,id,add);
    if(s.position!==negotiationPlace||identitySite&&
      (!hasFacts(s,identitySite.visibleWith)||!localConditions(s,identitySite))) return;
    // Use public capabilities here. Only the reducer can confirm a match.
    if(allowInquiry ? hasPoint()||independentPoint(s,id) : id===subject) compareAndIdentify(s,entity,add);
    if(id!==subject||s.verified!==id) return;
    if(!offers.size&&!inspectionOnly) return;
    if(!negotiationStarted(s)) {
      add('negotiate',id,{cost:negotiation.openingCost});
      return;
    }
    subjectAgreement?.candidates(s,add);
    fieldTrial?.candidates(s,add);
    afterReview?.candidates(s,add);
    for(const rule of materialChecks.values()) if(rule.at===s.position&&rule.target===id&&localConditions(s,rule)&&openedBySubject(s)) {
      const acquired=hasFacts(s,rule.materials)&&rule.materials.every(id=>s.history.some(({event})=>event.facts?.includes(id)))&&
        (!obligations||obligations.canCompare(s,rule.resultFact))&&
        (!issuer||issuer.canCompare(s))&&
        (!rule.witness||witnessedCheck.participation(s,s.revision+1))&&
        (!afterReview||afterReview.basis(s,s.revision+1))&&
        (!independentReview||independentReview.basis(s,s.revision+1))&&
        (!rule.prevention||prevention.ready(s));
      add('compare',id,{variant:rule.resultFact,materialCheck:rule,cost:rule.cost,parameters:{materialIds:[...rule.materials]},
        completed:s.evidence.includes(rule.resultFact),blocked:acquired&&hasComparisonRecords(s,rule.requires)?null:'尚缺现场核对所需的材料或依据。'});
    }
    for(const offer of offers.values()) if(localConditions(s,offer)&&hasFacts(s,offer.visibleWith??offer.requires)) {
      add('offer',id,{offer,cost:offer.cost,confirm:!!allocation?.delivery,
        blocked:offerReady(s,offer)&&(!allocation?.delivery||allocation.delivery.ready(s,offer.id))?null:'尚缺本人核阅所需的事实或有效签收。'});
    }
  }

  function storyMatches(s,event,when,before=s) {
    return when.event===event.type&&['target','outcome','basis','offer','variant'].every(key=>
      when[key]===undefined||when[key]===event[key])&&(when.facts??[]).every(id=>s.evidence.includes(id))&&
      (when.acquired===undefined||(event.facts??[]).includes(when.acquired))&&
      (when.reading===undefined||when.reading===event.reading?.readingId)&&context(s,when.state)&&context(before,when.before);
  }

  function storyNode(s,event,before=s) {
    return nodes.find(node=>storyMatches(s,event,node.when,before));
  }

  function storyNotice(s,event) {
    return event&&notices.find(notice=>storyMatches(s,event,notice.when));
  }

  function talkPresentation(s,event) {
    const node=storyNode(s,event);
    return {node,notice:node ? null : storyNotice(s,event)};
  }

  const isLegacy = s => legacySave!==undefined&&s.version===legacySave.version;
  const gateOutcome = (s,id) => s.passages[id]?.until>s.elapsed?'open':'closed';
  function presentationEvent(s,event) {
    if(event?.type==='observed'&&entities.get(event.target)?.kind==='gate') {
      return {...event,outcome:event.outcome??gateOutcome(s,event.target)};
    }
    return event;
  }
  function passageNotice(event) {
    if(event?.type==='operated') return '通道已开放。';
    if(event?.type==='observed'&&event.outcome==='open') return '通道当前开放。';
    if(event?.type==='observed'&&event.outcome==='closed') return '通道当前关闭。';
  }
  const partialNotice='已核对现有材料，仍无法确认身份。可以继续调查并回访。';
  function noticeFor(s) {
    const event=presentationEvent(s,s.history.at(-1)?.event);
    if(event?.type==='attempted'&&event.outcome==='unverified'&&event.variant==='pending-'+event.target&&
      interactions.hadMaterials(s,event.target)) return partialNotice;
    const notice=event?.type==='talked' ? talkPresentation(s,event).notice : storyNotice(s,event);
    return notice?.text??passageNotice(event)??s.notice;
  }

  function reduce(s,choice) {
    const next={...s,revision:s.revision+1,elapsed:Math.min(pack.timeLimit,s.elapsed+choice.cost)};
    const {verb,target,args}=choice;
    if(next.elapsed>=pack.timeLimit) {
      next.phase='failed';
      next.notice='行动时数已耗尽。';
      next.history=[...s.history,{id:choice.id,args:{...args},event:{type:'exhausted',target}}];
      return {state:next,message:next.notice};
    }
    const entity=entities.get(target);
    const event={type:'',target}, previous=stance(s,target);
    let message;
    function learn(ids) {
      const acquired=ids.filter(id=>!next.evidence.includes(id));
      next.evidence=[...new Set([...next.evidence,...acquired])];
      event.facts=[...new Set(acquired)];
      return event.facts.length ? '已记入案卷：'+event.facts.map(id=>facts.get(id).label).join('、')+'。' : null;
    }
    const posture=value=>{next.people={...next.people,[target]:value};};
    function recordConsent(offerId,evidenceId,transferRevision,recipient=target) {
      next.people={...next.people,[recipient]:'consented'};
      next.consentReceipt={recipientId:recipient,consent:true,offerId,...(evidenceId===undefined?{}:{evidenceId}),
        elapsed:next.elapsed,revision:next.revision,...(transferRevision===undefined?{}:{transferRevision})};
    }
    function release() {
      next.people=Object.fromEntries(Object.entries(next.people).filter(([,value])=>!busy(value)));
    }
    switch(verb) {
      case 'move': {
        const link=links.get(target), {to}=link;
        event.type='moved';
        next.position=to;
        next.visited=[...new Set([...s.visited,to])];
        if(transfer?.rule.gather) next.gathered=false;
        const escort=reviewEscort?.invited(s);
        if(!reviewEscort||escort) fieldwork?.travel(s,next,link,event);
        if(escort&&event.outcome==='escorted') event.escort=escort;
        if(link.departure) learn([link.departure.record]);
        publication?.arrive(next,link,event);
        release();
        message='已到达'+places.get(to).label+'。';
        break;
      }
      case 'observe':
        event.type='observed';
        message=learn(entity.records??[])??'现场没有新增记录。';
        if(person(entity)&&!event.facts.length) {
          message=({
            controlled:'此人仍处于受控状态。',
            yielded:'此人已经停止抵抗。',
            engaged:'对峙仍在进行。',
          })[previous]??(entity.resistance>2?'对方戒备严密，贸然控制容易失败。':'对方没有摆出抵抗姿态。');
        }
        if(entity.kind==='point'&&entity.stable) {
          next.passages={...s.passages,[target]:{verified:true}};
          event.outcome='verified';
          message='现场通道状态已核验。';
        } else if(entity.kind==='gate') {
          const outcome=gateOutcome(next,target);
          if(!isLegacy(s)) event.outcome=outcome;
          message=passageNotice({...event,outcome});
        }
        break;
      case 'talk':
        event.type='talked';
        message=learn(choice.reply.acquired)??'询问结束，未取得新的陈述。';
        break;
      case 'closeInquiry':
        event.type='closed';
        next.phase='failed';
        message=sealed(s)?'调查已结束。可用方案均已被拒绝，未执行送还。':
          '调查已结束。身份未核实，未执行送还。';
        break;
      case 'survey':
      case 'inquire':
      case 'attempt':
        Object.assign(event,{type:eventTypes[verb],at:s.position,variant:choice.variant,outcome:choice.interaction.id});
        interactions.apply(next,choice.interaction);
        message=verb!=='attempt'?'已记录本次调查结果。':
          event.outcome==='partial'?partialNotice:
          '现有材料无法核实身份。已记录本次尝试，可继续调查并回访。';
        break;
      case 'focus':
        event.type='focused';
        release();
        next.selected=target;
        message='已圈定此人为调查对象。';
        break;
      case 'verify': {
        event.type='identified';
        const verified=target===subject&&identitySources(s,target).size>=world.identitySources;
        if(verified) next.verified=target;
        if(verified&&negotiation?.openingOnIdentity) event.opened=true;
        event.outcome=verified?'confirmed':'unverified';
        message=verified?'已用独立材料核实身份。':'现有材料无法确认此人的身份。';
        break;
      }
      case 'persuade': {
        event.type='persuaded';
        const factsScore=entity.concerns.reduce((sum,topic)=>sum+support(s,topic),0);
        const outcome=entity.willingness+factsScore>=4?'consented':factsScore>=entity.resolve?'yielded':'refused';
        event.outcome=outcome;
        if(outcome!=='refused') posture(outcome);
        message={consented:'当事人本人同意送还。',yielded:'对方停止抵抗，现场尚待控制。',refused:'对方拒绝配合。仍可调查或采取其他办法。'}[outcome];
        break;
      }
      case 'confront':
        event.type='confronted';
        posture('engaged');
        message='非致命对峙已开始。可尝试控制现场，或停手撤离。';
        break;
      case 'secure': {
        event.type='secured';
        const controlled=previous==='yielded'||entity.resistance<=2;
        posture(controlled?'controlled':'neutral');
        event.outcome=controlled?'controlled':'resisted';
        message=controlled?'现场已受控。':'对方抵抗，未能控制现场。可重新调查或换一种办法。';
        break;
      }
      case 'withdraw':
        event.type='withdrawn';
        posture('neutral');
        message='已解除对峙，可继续调查。';
        break;
      case 'operate':
        event.type='operated';
        next.passages={...s.passages,[target]:{until:next.elapsed+entity.window}};
        message=passageNotice(event);
        break;
      case 'wait':
        event.type='waited';
        message='等候了一行动时。';
        break;
      case 'use':
        event.type='used';
        if(s.inventory[args.instanceId]!==null) next.inventory={...s.inventory,[args.instanceId]:s.inventory[args.instanceId]-1};
        message=learn(entity.reading.records)??'读数与已有记录相符。';
        break;
      case 'testDevice':
        message=deviceTests.apply(s,next,choice.deviceTest,event,learn);
        returnChannel?.inspected(next,choice.deviceTest);
        break;
      case 'witnessRead':
        message=witnessReadings.apply(s,choice.witnessReading,event,learn);
        break;
      case 'takeMaterial':
        event.type='material-taken';
        next.inventory={...s.inventory,[args.instanceId]:null};
        message=learn(choice.discovery);
        break;
      case 'discardMaterial':
        event.type='material-discarded';
        next.inventory={...s.inventory};
        delete next.inventory[args.instanceId];
        next.evidence=s.evidence.filter(id=>!choice.discovery.includes(id));
        message='已舍弃该原件。';
        break;
      case 'beginPassage':
        message=localPassage.depart(s,next,event,learn);
        break;
      case 'clearPassage':
        message=localPassage.apply(s,next,event,learn);
        break;
      case 'readyCollaborator':
      case 'completeHandoff':
        message=localHandoff.apply(s,next,verb,event,learn);
        if(world.localHandoff.preventionInput) prevention.completed(s,next,event.handoff.preventionRevision);
        break;
      case 'divertPassage':
        message=localPassage.cooperate(s,next,event,learn);
        break;
      case 'authorizeCarry':
        message=carriedReturn.apply(s,next,event,learn);
        break;
      case 'haltPublication':
        message=publication.halt(s,next,event,learn);
        break;
      case 'resolvePublicationConflict':
        message=publication.resolve(s,next,event,learn);
        break;
      case 'reconcilePublicRecord':
      case 'publishPublicCorrection':
        message=publicCorrection.apply(s,next,verb,event,learn);
        break;
      case 'preventAtSite':
      case 'issueDisclosurePermit':
      case 'signWitnessContract':
      case 'preparePublicDisclosure':
      case 'publishDisclosure':
      case 'followPublicDisclosure':
      case 'fileDisclosureDossier':
      case 'publishDossier':
      case 'verifyDossierHearing':
        message=publicDisclosure.apply(s,next,verb,event,learn);
        break;
      case 'confirmSourceProtection':
      case 'cutSummoningSource':
      case 'verifySummoningSource':
        message=summoningSource.apply(s,next,choice.variant,event,learn);
        break;
      case 'witnessCustody':
      case 'sealCustody':
      case 'shareCustody':
        message=custody.apply(s,next,choice.variant,event,learn);
        break;
      case 'testContinuity':
      case 'isolateFunction':
      case 'verifyContinuity':
        message=continuity.apply(s,next,choice.variant,event,learn);
        break;
      case 'reviewRecords':
      case 'testScenario':
        message=verifiedRelief.apply(s,next,choice.variant,event,learn);
        break;
      case 'read':
      case 'ask':
      case 'photograph':
        event.type=verb==='photograph'?'photographed':'researched';
        if(choice.variant) event.variant=choice.variant;
        if(requiredActionIds.has(choice.id)||witnessedCheck?.originActions.has(choice.id)||materialPrevention?.originActions.has(choice.id)||
          publicDisclosure?.originActions?.has(choice.id)||
          accountability?.originActions.has(choice.id)||
          fieldTrial?.originActions.has(choice.id)||
          afterReview?.originActions.has(choice.id)||
          protectedReview?.originActions.has(choice.id)||
          protection?.originActions.has(choice.id)||
          property?.originActions.has(choice.id)||
          continuity?.originActions.has(choice.id)||
          custody?.originActions.has(choice.id)||
          linkedSignatures?.originActions.has(choice.id)||
          verifiedRelief?.originActions.has(choice.id)||
          obligations?.originActions.has(choice.id)||localHandoff?.originActions?.has(choice.id))
          event.at=s.position;
        if(verb==='photograph') next.inventory={...s.inventory,[args.instanceId]:s.inventory[args.instanceId]-1};
        message=learn(choice.discovery)??'现场材料与已有记录相符。';
        if(verb!=='photograph') interactions.apply(next,interactions.gates.get(choice.variant));
        if(choice.id===prevention?.conclusionId) prevention.checked(s,next,event);
        if(choice.id===protection?.accountId) protection.recordAccount(s,next,event);
        if(choice.id===localHandoff?.review?.actionId) localHandoff.review.reviewed(s,next,event);
        break;
      case 'equip':
        event.type='equipped';
        next.inventory={...s.inventory,[args.instanceId]:items.get(args.instanceId).uses};
        message='已领取现场装备。';
        break;
      case 'relocate':
        fieldwork.applyRelocation(next,choice.relocation,event);
        message=learn([choice.relocation.resultFact]);
        break;
      case 'holdIssuer':
        message=issuer.apply(s,next,event,learn);
        break;
      case 'issueCredential':
      case 'releaseObligation':
      case 'settleObligation':
        message=learn([obligations.apply(s,next,choice.obligation,event,verb)]);
        break;
      case 'redeemPledge':
      case 'restoreProperty':
        message=property.apply(s,next,event,learn);
        break;
      case 'protectWitness':
        message=protection.protect(next,event,learn);
        break;
      case 'liftDetention':
      case 'confirmEvacuation':
      case 'confrontOrder':
        message=protectedReview.apply(s,next,verb,event,learn);
        break;
      case 'giveTestimony':
        message=testimony.apply(s,next,event,learn);
        break;
      case 'destroyReviewRecord':
        message=privateReview.apply(s,next,event,learn);
        break;
      case 'releaseTracking':
      case 'checkContractRange':
      case 'checkReturnSite':
        message=fieldTrial.applyEnvironment(s,next,verb,event,learn);
        break;
      case 'allocate':
        message=allocation.apply(s,next,args.stage,event,learn);
        break;
      case 'runTrial':
      case 'recoverTrial':
        message=fieldTrial.apply(s,next,verb,event,learn);
        break;
      case 'compare':
        event.type='compared';
        if(choice.materialCheck) {
          event.variant=choice.materialCheck.resultFact;
          event.at=s.position;
          if(choice.materialCheck.witness) event.witness=witnessedCheck.participation(s,next.revision);
          if(testimony) event.testimonyBasis=testimony.basis(s,next.revision);
          if(privateReview) event.privateReview=privateReview.basis(s,next.revision);
          if(independentReview) {
            event.independentReview=independentReview.basis(s,next.revision);
            next.independentReviewReceipt=event.independentReview;
          }
          if(choice.materialCheck.prevention) prevention.apply(s,next,event);
          Object.assign(event,obligations?.comparisonBasis(s,event.variant,next));
        }
        message=learn([choice.materialCheck?.resultFact??choice.comparison.result]);
        break;
      case 'request':
        event.type='requested';
        message=learn([handoff.request]);
        break;
      case 'reserve':
        event.type='reserved';
        message=learn([handoff.reservation]);
        break;
      case 'receive':
        event.type='received';
        message=learn([handoff.placement]);
        break;
      case 'acknowledge':
        event.type='acknowledged';
        message=learn([handoff.consent]);
        recordConsent(choice.id,handoff.placement);
        break;
      case 'negotiate':
        event.type='opened';
        message=negotiation.opening===undefined?'已听取本人的条件。':learn([negotiation.opening]);
        break;
      case 'offer':
        event.type='agreed';
        event.offer=choice.offer.id;
        message=choice.offer.consent===undefined?'本人已接受方案并同意送还。':learn([choice.offer.consent]);
        verifiedRelief?.perform(s,next,event);
        allocation?.delivery?.apply(s,next,event);
        recordConsent(event.offer,choice.offer.consent,choice.offer.transfer?s.transaction.revision:event.transferRevision);
        if(allocation?.delivery) next.consentReceipt.allocationBasis={...next.transaction.basis};
        property?.settle(s,next,event);
        if(verifiedRelief) next.consentReceipt.performanceRevision=event.performanceRevision;
        if(independentReview) {
          event.reviewRevision=s.independentReviewReceipt.reviewRevision;
          next.consentReceipt.reviewRevision=event.reviewRevision;
        }
        if(choice.offer.witnessedCustody) {
          const revisions=custody.current(s);
          Object.assign(event,revisions);
          Object.assign(next.consentReceipt,revisions);
        }
        if(choice.offer.continuityCheck) {
          const revisions=continuity.current(s);
          Object.assign(event,revisions);
          Object.assign(next.consentReceipt,revisions);
        }
        if(protectedReview) {
          const revisions=protectedReview.current(s);
          Object.assign(event,revisions);
          Object.assign(next.consentReceipt,revisions);
        }
        if(afterReview) {
          const revisions=afterReview.completed(s);
          Object.assign(event,revisions);
          Object.assign(next.consentReceipt,revisions);
        }
        if(choice.offer.fieldTrial) {
          const revisions=fieldTrial.completed(s);
          Object.assign(event,revisions);
          Object.assign(next.consentReceipt,revisions);
        }
        if(witnessedCheck) {
          event.witnessRevision=comparisonRevision(s,choice.offer.witnessedCheck);
          next.consentReceipt.witnessRevision=event.witnessRevision;
        }
        if(prevention) {
          event.preventionRevision=preventionRevision(s);
          next.consentReceipt.preventionRevision=event.preventionRevision;
        }
        if(subjectAgreement) {
          event.undertakingRevision=subjectAgreement.current(s).revision;
          next.consentReceipt.undertakingRevision=event.undertakingRevision;
        }
        linkedSignatures?.consent(s,next.consentReceipt,event);
        if(choice.offer.procedure) {
          event.procedureRevision=procedureReceipt(s,choice.offer).revision;
          next.consentReceipt.procedureRevision=event.procedureRevision;
        }
        if(choice.offer.channel) {
          event.channelReview=returnChannel.review(s);
          next.consentReceipt.channelReview={...event.channelReview};
        }
        if(choice.offer.passage) {
          event.passageRevision=localPassage.current(s).revision;
          next.consentReceipt.passageRevision=event.passageRevision;
        }
        if(choice.offer.localHandoff) {
          const handoffRecord=localHandoff.current(s);
          event.handoffRevision=handoffRecord.revision;
          next.consentReceipt.handoffRevision=event.handoffRevision;
          if(localHandoff.review) next.consentReceipt.reviewRevision=event.reviewRevision=handoffRecord.reviewRevision;
        }
        if(choice.offer.fieldEffect) {
          event.fieldEffectRevision=fieldEffect.current(s).revision;
          next.consentReceipt.fieldEffectRevision=event.fieldEffectRevision;
        }
        if(choice.offer.publicCorrection) {
          event.publicCorrectionRevision=publicCorrection.current(s).revision;
          next.consentReceipt.publicCorrectionRevision=event.publicCorrectionRevision;
        }
        if(issuer) {
          const basis=issuer.current(s);
          Object.assign(event,basis);
          Object.assign(next.consentReceipt,basis);
        }
        if(choice.offer.publicDisclosure) {
          const basis=publicDisclosure.consentBasis(s,choice.offer);
          Object.assign(event,basis);
          Object.assign(next.consentReceipt,basis);
        }
        if(choice.offer.summoningSource) {
          event.sourceCutRevision=summoningSource.current(s).revision;
          next.consentReceipt.sourceCutRevision=event.sourceCutRevision;
        }
        if(choice.offer.obligationOutcome) {
          const basis=obligations.consentBasis(s,choice.offer);
          Object.assign(event,basis);
          Object.assign(next.consentReceipt,basis);
        }
        if(choice.offer.requiredActions) {
          const basis={at:s.position,actionBasis:consentActionBasis(s,choice.offer)};
          Object.assign(event,basis);
          Object.assign(next.consentReceipt,basis);
        }
        if(choice.offer.basisAction) {
          event.basisRevision=offerBasisRevision(s,choice.offer);
          next.consentReceipt.basisRevision=event.basisRevision;
        }
        break;
      case 'prepareProcedure':
      case 'completeProcedure':
        message=procedures.apply(s,next,choice,event,learn);
        break;
      case 'sign':
        event.type='signed';
        event.undertaking=undertaking.id;
        if(linkedSignatures) {
          message=linkedSignatures.apply(s,next,event,learn);
          break;
        }
        message=learn([undertaking.receiptFact]);
        next.undertakingReceipt=property?property.signAt(s,next,event):subjectAgreement?subjectAgreement.apply(s,next,event):
          {undertakingId:undertaking.id,signerId:target,at:s.position,revision:next.revision};
        break;
      case 'raise':
        event.type='refused';
        message=learn([choice.topic.claim]);
        if(choice.topic===prevention?.refusal) next.preventionState={...s.preventionState,status:'refused'};
        carriedReturn?.refuse(s,next,choice.topic,event);
        break;
      case 'dispatch':
      case 'takeover': {
        const step=choice.reliefStep;
        event.type=step.event;
        event.unit=relief.unit;
        event.at=s.position;
        message=learn([step.fact]);
        const record={unit:relief.unit,at:s.position,targetId:target,source:facts.get(step.fact).source,
          revision:next.revision,...(verb==='takeover'?{dispatchRevision:s.reliefRecords.dispatch.revision}:{})};
        next.reliefRecords={...s.reliefRecords,[verb]:record};
        verifiedRelief?.applyStep(s,next,verb,record,event);
        break;
      }
      case 'gather':
      case 'quote':
      case 'transfer': {
        const result=transfer.apply(s,next,choice,event,learn);
        if(result.arrivals) next.actorPositions={...s.actorPositions,
          ...Object.fromEntries(result.arrivals.map(id=>[id,s.position]))};
        if(result.consent) recordConsent(event.offer,undefined,next.revision,transfer.rule.recipient);
        message=result.message;
        break;
      }
      case 'return': {
        event.type='returned';
        event.basis=receiptRequired||previous==='consented'?'voluntary':'controlled';
        if(negotiation) event.offer=s.consentReceipt.offerId;
        returnChannel?.returned(next,event);
        carriedReturn?.depart(s,next,event);
        property?.depart(s,next,event);
        const ending=endings.find(r=>storyMatches(s,event,r.when));
        const ordinary=evaluation.ordinary+(evaluation.parTime-next.elapsed)*evaluation.timeWeight;
        const best=evaluation.best;
        const optimal=best?.basis===event.basis&&(negotiation?(best.offers??[best.offer]).includes(event.offer):hasFacts(s,best.facts));
        const score=optimal?evaluation.optimal+(evaluation.parTime-next.elapsed)*(best.timeWeight??0):
          Math.max(0,Math.min(evaluation.optimal-1,ordinary));
        next.report={score,...(negotiation?{endingId:event.offer}:{}),
          endingLabel:ending?.label??(event.basis==='voluntary'?'本人同意后送还':'受控送还'),
          outcome:{result:ending?.result??'已在现场执行送还。',
            ...(ending?.speaker?{speaker:ending.speaker}:{}),...(ending?.quote?{quote:ending.quote}:{})},
          ...(ending?.handoverSteps?{handoverSteps:[...ending.handoverSteps]}:{}),
          ...(procedures?{breakdown:{configId:pack.configId,baseTier:optimal?'optimal':'other',
            baseScore:optimal?evaluation.optimal:evaluation.ordinary,elapsed:next.elapsed,parTime:evaluation.parTime,
            timeAdjustment:(evaluation.parTime-next.elapsed)*(optimal?(best.timeWeight??0):evaluation.timeWeight),total:score}}:{}),
          ...(trade?{witness:{...structuredClone(trade.witness),amount:s.transaction.payment.amount,unit:s.transaction.payment.unit},
            ...(trade.notes.some(note=>s.evidence.includes(note.evidenceId))?{
              notes:trade.notes.filter(note=>s.evidence.includes(note.evidenceId)).map(note=>note.text)}:{})}:{}),
          returnAuthorization:{target,kind:event.basis,consent:event.basis==='voluntary'}};
        next.phase='complete';
        next.position=pack.settlement;
        message='已执行现场送还。';
        break;
      }
    }
    next.notice=(isLegacy(s)?legacyNotices.find(n=>storyMatches(next,presentationEvent(next,event),n.when))?.text:null)??message;
    next.history=[...s.history,{id:choice.id,args:{...args},event}];
    const feedback=choice.reply ? choice.reply.notice?.text??next.notice : noticeFor(next);
    return {state:next,message:feedback};
  }

  function locationText(s,backdrop=false) {
    const variant=locations.find(row=>row.at===s.position&&(!backdrop||!row.fieldOnly)&&
      (row.verified===undefined||row.verified===!!s.verified)&&(row.facts??[]).every(id=>s.evidence.includes(id))&&context(s,row.when));
    return variant?.text??places.get(s.position).description;
  }

  const entityLabel=(s,entity)=>{
    const label=fieldwork?.layout(entity.id,s.position)?.label??entity.label;
    return s.verified===entity.id?entity.confirmedLabel??label:label;
  };
  const boxItem=(item,uses)=>({instanceId:item.id,itemId:item.visual,name:item.label,label:item.label,
    x:item.x,y:item.y,width:item.width??1,height:item.height??1,usesLeft:uses,maxUses:item.uses,
    ...(fieldwork?{rotation:item.rotation??0,rotatable:item.rotatable??false,...(item.origin?{origin:item.origin}:{})}:{}),
    ...(item.useUnit?{useUnit:item.useUnit,useLabel:item.useLabel}:{})});

  function tradeView(s,choices) {
    const q=transfer.quotes.get(s.currentQuote);
    const receipt=s.consentReceipt, transaction=s.transaction;
    const returned=choices.find(choice=>choice.verb==='return');
    const copy=q&&trade.quotes[q.id];
    return {version:1,dispute:{...trade.dispute},phase:transaction?(s.phase==='complete'?'returned':'exchanged'):
      q?(q.previous?'agreed':'offered'):'unopened',
    offer:q?{id:'transfer:'+transfer.rule.target+':'+q.id,label:copy.label,detail:copy.detail,amount:q.amount,unit:q.unit}:null,
    exchange:transaction?{offerId:transaction.offer,recipientId:transaction.recipient,amount:transaction.payment.amount,
      unit:transaction.payment.unit,contractHolderId:transaction.reverse?.to??null,consent:receipt?.consent===true,
      elapsed:receipt.elapsed,revision:receipt.revision,steps:[...trade.quotes[transaction.offer].steps]}:null,
    returnGate:transaction?{targetId:transaction.recipient,position:transaction.at,actionId:'return:'+transaction.recipient,
      cost:0,enabled:returned?.enabled===true,disabledReason:returned?.disabledReason??null}:null};
  }

  function negotiationView(s,choices) {
    const {dispute,opening,offers,copy}=negotiationCopy;
    const receipt=s.consentReceipt;
    const phase=s.phase==='complete'?'returned':receipt?'agreed':openedBySubject(s)?'offered':'unopened';
    const at=negotiationPlace;
    const stage=phase==='returned'?copy.returned:s.phase!=='explore'?{}:copy[phase==='offered'&&s.position!==at?'away':phase];
    const returned=choices.find(choice=>choice.fieldReturn);
    const code=phase==='returned'?'returnAlreadyUsed':s.position!==at?'returnTargetUnavailable':'returnNotAuthorized';
    return {...stage,version:1,phase,dispute:{...dispute},
      offer:receipt?{...offers[receipt.offerId],id:receipt.offerId}:phase==='offered'?{...opening}:null,
      exchange:receipt?{...structuredClone(story.receipts?.[receipt.offerId]),...receipt}:null,
      returnGate:receipt?{targetId:subject,position:at,actionId:'return:'+subject,cost:0,enabled:returned?.enabled===true,
        disabledReason:returned?.enabled?null:{code,text:copy.returnReasons[code]??'目前无法执行现场送还。'}}:null};
  }

  function v03View(s) {
    const choices=candidates(s);
    const visible=s.phase==='complete' ? new Set([pack.settlement]) :
      new Set([...s.visited,...[...links.values()].filter(link=>s.visited.includes(link.from)&&placeOpen(s,places.get(link.to)))
        .map(link=>link.to)]);
    const local=[...entities.values()].filter(entity=>present(s,entity.id));
    const localLinks=[...links.values()].filter(link=>link.from===s.position&&placeOpen(s,places.get(link.to)));
    const appearance=(entity,label)=>({id:entity.id,label,kind:entity.visualKind??entity.portraitKind??(person(entity)?'person':'object'),
      ...(entity.portraitKind?{portraitKind:entity.portraitKind}:{}),
      ...(person(entity)||fieldwork?.anchors.has(entity.id)?{dialogue:true}:{}),
      u:entity.u,v:entity.v,mode:'visible'});
    const exitGroups=new Map();
    for(const link of localLinks) {
      const {id,label}=link.hotspot??{id:link.id,label:places.get(link.to).label};
      if(!exitGroups.has(id)) exitGroups.set(id,{...appearance({...link,id},label),kind:'exit',actions:[]});
      const choice=choices.find(choice=>choice.target===link.id);
      if(choice) exitGroups.get(id).actions.push(choice.id);
    }
    const hotspots=[
      ...local.map(entity=>({...appearance({...entity,...fieldwork?.layout(entity.id,s.position)},entityLabel(s,entity)),
        actions:choices.filter(choice=>choice.entry==='hotspot'&&choice.target===entity.id).map(choice=>choice.id)})),
      ...exitGroups.values(),
    ].filter(point=>!fieldwork||point.actions.length>0);
    const evidence=s.evidence.map(id=>{
      const {identifies,bearing,...fact}=facts.get(id);
      const variant=story.facts?.[id]?.find(row=>context(s,row.when));
      const steps=trade&&id===transfer.rule.receipt&&s.transaction?trade.quotes[s.transaction.offer].steps:null;
      return {...fact,...(variant?{text:variant.text,...(variant.sourceLabel?{sourceLabel:variant.sourceLabel}:{})}:{}),
        ...(steps?{text:steps.join(' → '),sections:[{label:trade.section.label,text:steps[trade.section.index]}]}:{}),
        capabilities:identifies?['identity']:witnessReadings?fact.capabilities??[]:[]};
    });
    const current=places.get(s.position);
    return {contractVersion:'0.4',caseId:s.caseId,configId:s.configId,profile:s.profile,title:pack.title,
      publicTitle:pack.publicTitle??pack.title,phase:s.phase,position:s.position,elapsed:s.elapsed,revision:s.revision,
      ...(procedures&&fieldwork?{firstEntrance:s.firstEntrance}:{}),
      timeLimit:pack.timeLimit,description:(!negotiationCopy&&s.report?s.report.outcome.result:locationText(s)),
      image:current.image,notice:noticeFor(s),
      intro:story.intro,region:{id:pack.regionId,nodes:pack.nodes.filter(n=>visible.has(n.id))
        .map(n=>({...n,visited:s.visited.includes(n.id)||n.id===s.position})),
      edges:[...links.values()].filter(link=>visible.has(link.from)&&visible.has(link.to))
        .map(({id,from,to,cost})=>({id,from,to,cost}))},
      ...(allowInquiry&&s.selected&&!s.verified?{focused:{id:s.selected,label:entityLabel(s,entities.get(s.selected))}}:{}),
      ...(sealed(s)?{blockedResolution:'所有可用方案均已被拒绝。可以回顾记录或结束本案调查。'}:{}),
      hotspots,actions:choices.map(({verb,reply,comparison,offer,topic,reliefStep,tradeQuote,discovery,variant,relocation,materialCheck,obligation,
        procedure,procedureOption,deviceTest,witnessReading,interaction,...choice})=>choice),
      ...(fieldwork?.relocations.size||reviewEscort?{sceneActors:fieldwork.actorIds.filter(id=>present(s,id)).map(id=>({id,holds:[]}))}:{}),
      ...(verifiedRelief?{sceneActors:s.actorPositions[relief.unit]===s.position?[{id:relief.unit,holds:[]}]:[]}:{}),
      box:{width:3,height:3,items:[...items.values()].filter(item=>Object.hasOwn(s.inventory,item.id))
        .map(item=>boxItem(item,s.inventory[item.id]))},
      evidence,identity:{confirmed:!!s.verified,suspectId:s.verified,
        verifiedSources:s.verified||procedures?[...identitySources(s,s.verified??subject)]:[]},
      investigation:projectInvestigation({...s,confirmed:!!s.verified},evidence,investigation.conditions?{
        ...investigation,investigationConditions:()=>investigation.conditions.filter(row=>context(s,row.when)).map(row=>row.key),
      }:investigation),
      ...(receiptRequired?{consentReceipt:s.consentReceipt?{
        ...structuredClone(negotiation?story.receipts?.[s.consentReceipt.offerId]:story.receipt),...s.consentReceipt}:null}:{}),
      ...(undertaking?{undertakingReceipt:structuredClone(s.undertakingReceipt)}:{}),
      ...(linkedSignatures?{priorSignatureReceipt:structuredClone(s.priorSignatureReceipt)}:{}),
      ...(testimony?{testimonyReceipt:structuredClone(s.testimonyReceipt)}:{}),
      ...(privateReview?{privateReviewReceipt:structuredClone(s.privateReviewReceipt)}:{}),
      ...(protectedReview?{protectedReview:structuredClone(s.protectedReview)}:{}),
      ...(protection?{witnessProtection:structuredClone(s.witnessProtection)}:{}),
      ...(property?{carriedReturnState:structuredClone(s.carriedReturnState)}:{}),
      ...(siteTrial?{fieldTrialState:structuredClone(s.fieldTrialState)}:{}),
      ...(allocation?{allocationState:structuredClone(s.allocationState)}:{}),
      ...(allocation?.delivery?{transaction:structuredClone(s.transaction)}:{}),
      ...(independentReview?{independentReviewReceipt:structuredClone(s.independentReviewReceipt)}:{}),
      ...(relief?{reliefRecords:structuredClone(s.reliefRecords)}:{}),
      ...(transfer?{transaction:s.transaction?structuredClone(s.transaction):null,currentQuote:s.currentQuote}:{}),
      ...(returnChannel?{deviceReceipts:structuredClone(s.channelOutputs.deviceReceipts)}:{}),
      ...(localPassage?{localPassage:localPassage.view(s)}:{}),
      ...(reviewEscort?{groupEvacuation:localHandoff.groupEvacuation(s)}:{}),
      ...((carriedReturn||property)&&s.carriedReturnState.departure?{carriedDeparture:structuredClone(s.carriedReturnState.departure)}:{}),
      ...(trade?{confrontation:tradeView(s,choices)}:{}),
      ...(negotiationCopy?{confrontation:negotiationView(s,choices)}:{}),
      resultOnly:true,report:s.report?structuredClone(s.report):null};
  }

  function sceneFor(before,after,choice) {
    if(after.phase==='failed') return null;
    const event=presentationEvent(after,after.history.at(-1).event);
    const node=choice.reply ? choice.reply.node : storyNode(after,event,before);
    if(!node) return null;
    const previous=node.backdrop?null:v03View(before);
    const scene={version:1,revision:after.revision,actionId:choice.id,feedback:[],
      backdrop:node.backdrop?structuredClone(node.backdrop):
        {description:locationText(before,true),image:previous.image,hotspots:previous.hotspots},
      beats:node.lines.map(line=>{
        const declared=Object.hasOwn(speakers,line.speaker)?speakers[line.speaker]:null;
        if(declared) return {mode:line.mode??declared.mode,role:declared.role,speakerId:line.speaker,
          speakerLabel:before.verified===line.speaker?(declared.confirmedLabel??declared.label):declared.label,
          ...(atPlace(before,declared.anchorId)?{anchorId:declared.anchorId}:{}),text:line.text};
        const speaker=entities.get(line.speaker);
        return {mode:line.mode??(speaker?'speech':'thought'),role:speaker?'field':'player',
          speakerId:speaker?.id??'investigator',speakerLabel:speaker?(receiptRequired?entityLabel(before,speaker):speaker.label):'调查员',
          ...(speaker&&atPlace(before,speaker.id)?{anchorId:speaker.id}:{}),text:line.text};
      })};
    const includeThoughts=choice.verb==='relocate'||Boolean(choice.materialCheck||choice.obligation||choice.deviceTest||choice.topic?.requiresOpened);
    return associateEvidenceDialogue(scene,event.facts??[],undefined,{includeThoughts});
  }

  function dispatch(s,command,recordField,replayEntry) {
    const reject=(code,text)=>({ok:false,state:s,view:v03View(s),reason:{code,text}});
    if(command?.revision!==s.revision) return reject('staleRevision','请刷新当前操作。');
    const choice=candidates(s,interactions.oldAttempt(s,replayEntry)).find(a=>command.actionId===a.id);
    if(!choice&&s.phase==='explore'&&command.type==='interact') {
      const rule=fieldwork?.relocations.get(command.args?.relocationId);
      if(rule?.at===s.position&&command.actionId===['relocate',rule.target,rule.id].join(':')&&
        sameJSON(command.args,{targetId:rule.target,relocationId:rule.id})&&s.evidence.includes(rule.resultFact)) {
        return reject('alreadyDone','这次人员转移已记录。');
      }
    }
    if(!choice||choice.type!==command.type||!sameJSON(choice.args,command.args)) return reject('unavailable','现场没有这项可用操作。');
    // Retain paid actions under the original or previous reply rule only during history replay.
    const oldPaidTalk=replayEntry&&choice.verb==='talk'&&choice.disabledReason?.code==='alreadyDone'&&
      (isLegacy(s)||!hasReadReply(s,entities.get(choice.target),choice.reply,'previousKey'));
    // The previous reader saved this terminal action before applying the item time gate.
    const oldItemExpiry=allowHistoricalItemExpiry&&replayEntry&&choice.verb==='use'&&choice.disabledReason?.code==='insufficientTime'&&
      sameJSON(replayEntry.event,{type:'exhausted',target:choice.target})&&
      hasFacts(s,entities.get(choice.target).reading.requires);
    if(!choice.enabled&&!oldPaidTalk&&!oldItemExpiry) return reject(choice.disabledReason.code,choice.disabledReason.text);
    const result=reduce(s,oldPaidTalk?{...choice,cost:verbs.talk.cost}:choice);
    const scene=sceneFor(s,result.state,choice);
    const entity=entities.get(choice.target);
    return {...result,ok:true,view:v03View(result.state),...(scene?{scene}:{}),
      ...(recordField&&entity&&result.state.phase!=='failed'?
        {fieldRecord:{key:fieldChoiceKey(choice),revision:result.state.revision,
          action:{id:choice.id,label:choice.label,fieldChoice:choice.fieldChoice},
          position:s.position,positionLabel:places.get(s.position).label,targetId:entity.id,
          targetLabel:receiptRequired?entityLabel(s,entity):entity.label,
          scene,feedback:scene?[]:[result.message],acquired:result.state.history.at(-1).event.facts??[]}}:{})};
  }

  // Each person can receive at most one zero-cost verification (including a revisit).
  const maxChecks=[...entities.values()].filter(person).length;
  function replay(raw,revision) {
    const checked=typeof raw==='string'?parseSnapshot(raw):{ok:true,value:raw};
    if(!checked.ok) return null;
    const input=checked.value;
    const legacy=!!input&&isLegacy(input);
    if((!legacy&&input?.version!==pack.version)||input?.configId!==pack.configId||
      !nonnegative(input.seed)||!Array.isArray(input.history)||
      input.history.length>pack.timeLimit+Number(!!fieldwork?.gear)+(allowInquiry?maxChecks:Number(identitySite?.cost===0))+(fieldwork?.pickups.size??0)) return null;
    let state=createV03Run(input.seed), scene=null;
    if(legacy) state.version=legacySave.version;
    const fieldHistory=revision==='field'?createFieldHistory():null;
    for(const entry of input.history) {
      const option=candidates(state,interactions.oldAttempt(state,entry)).find(a=>a.id===entry?.id);
      if(!option) return null;
      const result=dispatch(state,{revision:state.revision,actionId:entry.id,args:entry.args,type:option.type},
        !!fieldHistory,entry);
      if(!result.ok) return null;
      state=result.state;
      if(state.revision===revision) scene=result.scene??null;
      if(fieldHistory) {
        collectEvidenceDialogue(fieldHistory.evidence,result.scene);
        collectFieldRecord(fieldHistory,result.fieldRecord);
      }
    }
    return sameJSON(input,state)?{state,scene,fieldHistory}:null;
  }

  return {createV03Run,v03View,v03Dispatch:(s,command,{recordField=false}={})=>dispatch(s,command,recordField),
    loadV03Save:raw=>replay(raw)?.state??null,
    review:(s,revision)=>replay(s,revision)?.scene??null,
    reviewField:s=>replay(s,'field')?.fieldHistory??createFieldHistory()};
}
