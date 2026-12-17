import {sameJSON} from './v03-engine.mjs';
import {validPlacements} from './v03-packing.mjs';
import {parseSnapshot} from './v1-save-json.mjs';
import {collectFieldRecord,createFieldHistory,fieldChoiceKey} from './field-actions.mjs';
import {associateEvidenceDialogue,collectEvidenceDialogue,projectInvestigation} from './v04-investigation.mjs';
import {createFieldInteractions,eventTypes} from './field-interactions.mjs';
import {derivedEvidenceSource} from './evidence-origin.mjs';
import {createWorldFieldwork} from './world-fieldwork.mjs';
import {controlVerbs,createFieldControl} from './world-field-control.mjs';
import {createLinkedSignatures} from './world-linked-signatures.mjs';
import {createFieldProtocol} from './world-field-protocols.mjs';
import {createFieldHandoff} from './world-field-handoff.mjs';
import {createFieldRecords} from './world-field-records.mjs';
import {createFieldArrangement} from './world-field-arrangement.mjs';
import {createFieldContinuity} from './world-field-continuity.mjs';
import {createPledgedProperty} from './world-pledged-property.mjs';
import {createAllocation} from './world-allocation.mjs';
import {createFieldTrial} from './world-field-trial.mjs';
import {createProtectedReview} from './world-protected-review.mjs';
import {createSubjectTestimony} from './world-subject-testimony.mjs';
import {createPrivateReview} from './world-private-review.mjs';
import {createWitnessProtection} from './world-witness-protection.mjs';
import {createMaterialComparison} from './world-witnessed-check.mjs';
import {createFieldService} from './world-field-service.mjs';
import {createFieldResolution,validateEntityEvidence} from './world-field-resolution.mjs';
import {createReturnChannel} from './world-return-channel.mjs';
import {createQuotedTransfer} from './world-quoted-transfer.mjs';
import {verifiedFixedPack,fieldControlReaderVersion,fieldConsentReaderVersion,scenePassageReaderVersion,offerBasisReaderVersion,isHotspotReader,isReviewedReader,isDisclosureReader,
  contractSettlementReaderVersion,initialAssociationReaderVersion,conditionalSignatureReaderVersion,linkedSignatureReaderVersion,
  witnessedCheckReaderVersion,preventionReaderVersion,stagedPreventionReaderVersion,continuityReaderVersion,custodyReaderVersion,
  protectedReviewReaderVersion,subjectTestimonyReaderVersion,pledgedReturnReaderVersion,siteReturnReaderVersion,allocationReturnReaderVersion,
  arrangementReaderVersion,accountabilityReaderVersion,verifiedReliefReaderVersion,privateReviewReaderVersion,independentReviewReaderVersion,
  crossSiteHandoffReaderVersion,publicCorrectionReaderVersion,summoningSourceReaderVersion,fieldTrialReaderVersion} from './fixed-pack.mjs';

const verbs = {
  move:{type:'travel',category:'navigate',cost:1},
  focus:{label:'圈定为调查对象',category:'action',cost:1},
  verify:{label:'核对身份',category:'identify',cost:1},
  use:{type:'use',category:'item',cost:1},
  return:{label:'现场送还',category:'action',cost:0},
  negotiate:{label:'询问本人的条件',category:'talk',cost:1},
  offer:{label:'当面提出方案',category:'talk',cost:1},
  raise:{label:'当面提出此说法',category:'talk',cost:1},
  read:{label:'检查现场材料',category:'inspect',cost:1},
  ask:{label:'当面询问材料',category:'talk',cost:1},
  survey:{label:'勘察现场',category:'inspect'},
  inquire:{label:'询问情况',category:'talk'},
  attempt:{label:'尝试核实身份',category:'identify'},
  closeInquiry:{label:'结束本案调查',category:'action',cost:0},
  pickup:{type:'pickup',category:'pickup'},
  compare:{label:'当面比对材料',category:'talk'},
  observe:{label:'查看现场',category:'inspect',cost:1},
  talk:{label:'当面询问',category:'talk',cost:1},
  sign:{label:'现场办理签收',category:'talk'},
  clearPassage:{label:'与本人协力通过现场阻碍',category:'talk'},
  divertPassage:{label:'按现场协作处理干扰',category:'inspect'},
  readyCollaborator:{label:'请现场协作者就位',category:'inspect'},
  completeHandoff:{label:'与在场人员办理交接',category:'talk'},
  releaseObligation:{label:'现场解除约定',category:'inspect'},
  relocate:{label:'现场协助转移人员',category:'inspect'},
  dispatch:{label:'现场调派接班',category:'talk'},
  takeover:{label:'核实现场接管',category:'talk'},
  transfer:{label:'现场办理交割',category:'action'},
  request:{label:'询问本人需要的交接',category:'talk',cost:1},
  reserve:{label:'预留接应',category:'talk',cost:1},
  receive:{label:'办理现场交接',category:'action'},
  acknowledge:{label:'向本人核交回联',category:'talk',cost:1},
  prepareProcedure:{label:'准备办理方案',category:'talk'},
  completeProcedure:{label:'确认并现场办理',category:'talk'},
  authorizeCarry:{label:'准许本人随身携出原物',category:'talk'},
  haltPublication:{label:'在现场停止印制和派发',category:'inspect'},
  resolvePublicationConflict:{label:'向本人核交印发停止结果',category:'talk'},
  testDevice:{label:'执行现场检验',category:'inspect'},
  equip:{type:'pickup',label:'领取装备',category:'pickup',cost:0},
  photograph:{type:'use',label:'拍摄现场材料',category:'item',cost:1},
  gather:{label:'请当事人到场',category:'talk'},
  quote:{label:'当面议价',category:'talk'},
  beginPassage:{category:'talk'},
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
  runTrial:{label:'执行现场试验',category:'talk'},
  recoverTrial:{label:'收回试验对象',category:'talk'},
  testContinuity:{label:'完成现场试验',category:'inspect'},
  isolateFunction:{label:'确认功能隔离',category:'inspect'},
  verifyContinuity:{label:'完成现场复验',category:'inspect'},
  witnessCustody:{label:'办理现场见证',category:'inspect'},
  sealCustody:{label:'办理封存',category:'inspect'},
  shareCustody:{label:'办理共管',category:'inspect'},
  issueCredential:{label:'办理现场凭据',category:'inspect'},
  holdIssuer:{label:'核实签发人责任',category:'inspect'},
  reviewRecords:{label:'现场比对',category:'inspect'},
  testScenario:{label:'现场检验',category:'inspect'},
  issueDisclosurePermit:{label:'取得公开准许',category:'inspect'},
  signWitnessContract:{label:'签订见证契',category:'inspect'},
  preventAtSite:{label:'现场叫停',category:'inspect'},
  destroyReviewRecord:{label:'毁弃查验纸条',category:'talk'},
  protectWitness:{label:'安置',category:'inspect'},
  settleObligation:{label:'与本人办理合同结清',category:'talk'},
  liftDetention:{label:'解除扣押',category:'talk'},
  confirmEvacuation:{label:'确认安全撤离',category:'talk'},
  confrontOrder:{label:'当面对质',category:'talk'},
  giveTestimony:{label:'请本人出庭陈述',category:'talk'},
  redeemPledge:{label:'赎回原物',category:'inspect'},
  restoreProperty:{label:'交还原物',category:'talk'},
  releaseTracking:{category:'inspect'},
  checkContractRange:{category:'inspect'},
  checkReturnSite:{category:'inspect'},
  allocate:{category:'talk'},
  ...controlVerbs,
};

const isText = value => typeof value === 'string' && !!value.trim();
const key = value => isText(value) && /^[a-z][a-z0-9_-]*$/.test(value);
const nonnegative = value => Number.isSafeInteger(value) && value >= 0;
const point = value => Number.isFinite(value) && value >= 0 && value <= 1;
const only = (record,keys) => record && typeof record === 'object' && !Array.isArray(record) &&
  Object.keys(record).every(key=>keys.includes(key));
const person = entity => entity.kind === 'person';

function requireWorld(condition) {
  if (!condition) throw new TypeError('自由探索世界数据无效。');
}

function index(rows) {
  requireWorld(Array.isArray(rows) && rows.every(row => key(row?.id)));
  const byId=new Map(rows.map(row=>[row.id,row]));
  requireWorld(byId.size===rows.length);
  return byId;
}

// Voluntary return always requires an independent, in-person agreement.
export function createSystemExploration(definition,{fixedBinding,inventory,roomCarry=false}={}) {
  const pack=structuredClone(definition);
  const {world,evaluation,story={}}=pack;
  requireWorld(only(pack,['id','configId','version','title','publicTitle','profile','regionId','start','settlement',
    'timeLimit','nodes','world','evaluation','story','interactions'])&&[pack.id,pack.configId,pack.version,pack.title].every(isText));
  requireWorld(only(world,['entities','facts','links','inventory','identitySources','returnSites','negotiation',
    'identityProof','refusals','fieldwork','localPassage','undertaking','localHandoff','obligations','transfer','relief',
    'handoff','procedures','carriedReturn','localPublication','deviceTests','returnChannel',
    'publicCorrection','summoningSource','publicDisclosure','accountability','fieldTrial','continuityCheck','witnessedCustody',
    'privateReview','witnessProtection','protectedReview','subjectTestimony','allocation','fieldControl'])&&Array.isArray(world.returnSites));
  const hasControl=Object.hasOwn(world,'fieldControl');
  const publicContact=Object.hasOwn(world.negotiation??{},'publicOffers');
  requireWorld(publicContact===(fixedBinding?.readerVersion===fieldConsentReaderVersion)&&
    hasControl===(publicContact||fixedBinding?.readerVersion===fieldControlReaderVersion));
  const {localPassage,undertaking,localHandoff,obligations,transfer,relief,handoff,procedures,carriedReturn,localPublication}=world;
  const channel=world.returnChannel!==undefined;
  const scenePassage=localPassage?.completionTarget!==undefined;
  const reviewed=localHandoff?.reviewBasis!==undefined;
  const escorted=localHandoff?.reviewBasis?.escort!==undefined;
  const releaseHandoff=localHandoff?.releaseInput!==undefined;
  const onsite=localHandoff?.kind==='hotspot',crossSite=localHandoff?.dispatchAt!==undefined;
  const fixedHandoff=reviewed||onsite||crossSite;
  requireWorld(scenePassage===(fixedBinding?.readerVersion===scenePassageReaderVersion));
  requireWorld(reviewed===isReviewedReader(fixedBinding?.readerVersion));
  requireWorld(crossSite===(fixedBinding?.readerVersion===crossSiteHandoffReaderVersion));
  const handoffPrevention=localHandoff?.preventionInput!==undefined;
  const independentDisclosure=world.publicDisclosure?.method==='independent-witness';
  const staged=handoffPrevention||independentDisclosure;
  requireWorld(staged===(fixedBinding?.readerVersion===stagedPreventionReaderVersion));
  requireWorld((onsite&&!reviewed&&!handoffPrevention)===isHotspotReader(fixedBinding?.readerVersion));
  const correction=world.publicCorrection!==undefined,source=world.summoningSource!==undefined;
  const disclosure=world.publicDisclosure!==undefined,filed=world.publicDisclosure?.method==='filed';
  const arrangement=obligations?.[0]?.arrangement!==undefined,accountability=world.accountability!==undefined;
  const contractSettlement=obligations?.[0]?.contractSettlement!==undefined;
  const initialAssociation=obligations?.[0]?.initialBinding===true;
  const obligationOutcome=arrangement||contractSettlement||initialAssociation;
  const multipleBest=filed||contractSettlement;
  requireWorld(contractSettlement===(fixedBinding?.readerVersion===contractSettlementReaderVersion));
  requireWorld(initialAssociation===(fixedBinding?.readerVersion===initialAssociationReaderVersion));
  requireWorld(arrangement===(fixedBinding?.readerVersion===arrangementReaderVersion));
  requireWorld(accountability===(fixedBinding?.readerVersion===accountabilityReaderVersion));
  requireWorld(disclosure===(independentDisclosure||isDisclosureReader(fixedBinding?.readerVersion)||world.accountability?.mode==='endorsed-revocation'));
  requireWorld(correction===(fixedBinding?.readerVersion===publicCorrectionReaderVersion));
  requireWorld(source===(fixedBinding?.readerVersion===summoningSourceReaderVersion));
  const fieldRecords=correction||source||disclosure;
  const trial=world.fieldTrial!==undefined;
  const siteTrial=world.fieldTrial?.operation==='site-return-preview';
  const pledged=carriedReturn?.mode==='pledged',allocation=world.allocation!==undefined;
  const returnProof=pledged||siteTrial||allocation;
  requireWorld((trial&&!siteTrial)===(fixedBinding?.readerVersion===fieldTrialReaderVersion));
  requireWorld(siteTrial===(fixedBinding?.readerVersion===siteReturnReaderVersion));
  requireWorld(pledged===(fixedBinding?.readerVersion===pledgedReturnReaderVersion));
  requireWorld(allocation===(fixedBinding?.readerVersion===allocationReturnReaderVersion));
  const continuity=world.continuityCheck!==undefined,custody=world.witnessedCustody!==undefined;
  requireWorld(continuity===(fixedBinding?.readerVersion===continuityReaderVersion));
  requireWorld(custody===(fixedBinding?.readerVersion===custodyReaderVersion));
  const privateReview=world.privateReview!==undefined,protection=world.witnessProtection!==undefined;
  const protectedReview=world.protectedReview!==undefined,testimony=world.subjectTestimony!==undefined;
  const materialReview=privateReview||protection||protectedReview||testimony;
  requireWorld(protectedReview===(fixedBinding?.readerVersion===protectedReviewReaderVersion));
  requireWorld(testimony===(fixedBinding?.readerVersion===subjectTestimonyReaderVersion));
  requireWorld(privateReview===(fixedBinding?.readerVersion===privateReviewReaderVersion));
  requireWorld(protection===(fixedBinding?.readerVersion===independentReviewReaderVersion));
  const comparisonKind=fixedBinding?.readerVersion===witnessedCheckReaderVersion?'witness':
    fixedBinding?.readerVersion===preventionReaderVersion?'prevention':undefined;
  const relocationBasis=world.negotiation?.offers?.some(o=>o.basisAction!==undefined)??false;
  const conditional=relocationBasis&&undertaking!==undefined,linked=undertaking?.priorSignature!==undefined;
  const fieldSignature=conditional||linked;
  requireWorld(conditional===(fixedBinding?.readerVersion===conditionalSignatureReaderVersion));
  requireWorld(linked===(fixedBinding?.readerVersion===linkedSignatureReaderVersion));
  requireWorld((relocationBasis&&!conditional)===(fixedBinding?.readerVersion===offerBasisReaderVersion));
  const verifiedRelief=relief?.verification!==undefined;
  requireWorld(verifiedRelief===(fixedBinding?.readerVersion===verifiedReliefReaderVersion));
  const fixedScene=hasControl||verifiedRelief||obligationOutcome||accountability||scenePassage||fixedHandoff||fieldRecords||
    pledged||allocation||trial||continuity||custody||materialReview||!!comparisonKind||relocationBasis||linked;
  if(fixedScene) requireWorld(verifiedFixedPack(definition,fixedBinding));
  const quoted=transfer?.immediate===true;
  requireWorld(channel===(world.deviceTests!==undefined)&&quoted===(fixedBinding?.supplies!==undefined));
  if(channel||quoted) {
    requireWorld(inventory&&fixedBinding&&world.fieldwork&&world.refusals===undefined&&
      verifiedFixedPack(definition,fixedBinding)&&world.inventory.every(i=>inventory.has(i.id)));
  }
  const resolution=!!(handoff||procedures||(carriedReturn&&!pledged)||localPublication);
  const negotiation=handoff?{offers:[]}:world.negotiation;
  const service=transfer!==undefined||relief!==undefined;
  // The two relief contacts share a mobile participant and use fieldwork inquiry.
  const fixedService=service&&!verifiedRelief;
  const moving=!!world.fieldwork?.relocations?.length;
  if(relocationBasis) requireWorld(moving);
  // A declared release input binds the obligation to this handoff's evidence chain.
  const protocols=[localPassage,custody||pledged?undefined:undertaking,localHandoff,releaseHandoff?undefined:obligations,transfer,relief,
    handoff,procedures,carriedReturn,localPublication,world.returnChannel,world.publicCorrection,
    world.summoningSource,world.publicDisclosure,world.fieldTrial,world.continuityCheck,world.witnessedCustody,
    world.privateReview,world.witnessProtection,world.protectedReview,world.subjectTestimony,world.allocation,comparisonKind].filter(value=>value!==undefined);
  const hasProtocol=protocols.length>0;
  const entityEvidence=!hasProtocol&&world.fieldwork===undefined&&Array.isArray(world.entities)&&
    world.entities.some(e=>e?.records!==undefined||e?.testimony!==undefined);
  const entityComparisons=entityEvidence&&world.identityProof===undefined;
  const comparisons=!!(handoff||procedures||entityComparisons);
  const guarded=hasProtocol||moving||entityEvidence;
  // Ordinary static fields only. A separate local protocol must explicitly
  // support another basis before it can be combined with control.
  if(hasControl) requireWorld(!guarded&&negotiation.materialChecks===undefined);
  if(carriedReturn&&!pledged) requireWorld(!inventory?.has(carriedReturn.instanceId));
  const witness=!pledged&&undertaking!==undefined&&undertaking?.kind===undefined;
  const legacy=witness&&!fieldSignature||service&&!quoted;
  const entityRecords=legacy||handoff||entityEvidence;
  const namedExits=allocation||protectedReview||linked||legacy||procedures||entityEvidence||channel||quoted||correction&&world.links.some(l=>l.hotspot!==undefined);
  if(guarded) requireWorld((fixedScene||fixedBinding?.readerVersion==='unified-1')&&pack.interactions===undefined);
  if(hasProtocol) requireWorld((!moving||conditional)&&protocols.length===1&&protocols[0]);
  requireWorld(only(negotiation,['identity','offers','opening','openingCost','openingOnIdentity','materialChecks','publicOffers'])&&
    (negotiation.openingOnIdentity===undefined||negotiation.openingOnIdentity===true&&
      negotiation.opening===undefined&&negotiation.openingCost===undefined));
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
  // Omit both fields to declare no independent check. Never turn an empty
  // proof into a successful zero-threshold verification.
  const noCheck=publicContact&&world.identityProof===undefined&&world.identitySources===undefined;
  const identityProof=noCheck?[]:comparisons?travellers[0]?.comparisons?.map(p=>p.result):world.identityProof;
  const subjectOpening=({event})=>event.target===subject&&
    (event.type==='opened'||event.type==='identified'&&event.opened===true);
  const openedBySubject=s=>s.history?.some(subjectOpening)??false;
  const positive=value=>nonnegative(value)&&value>0;
  const records=ids=>Array.isArray(ids)&&ids.every(id=>facts.has(id));
  const offers=index(negotiation.offers);
  const publicOffers=index(publicContact?negotiation.publicOffers:[]);
  const participants=ids=>ids===undefined||Array.isArray(ids)&&ids.length>0&&new Set(ids).size===ids.length&&
    ids.every(id=>person(entities.get(id)??{}));
  const fieldRule=entityRecords&&world.fieldwork===undefined?{topics:[]}:world.fieldwork;
  const fieldwork=createWorldFieldwork(fieldRule,{assert:requireWorld,only,index,records,facts,places,entities,
    subject,openedBySubject,participants,atPlace,items,shared:!!inventory,world,moving,relocationBasis,point,key,links,quoted,channel,timeLimit:pack.timeLimit});
  const {present,canAttend}=fieldwork;
  const control=hasControl?createFieldControl(pack,{places,present,assert:requireWorld,only,participants,subject}):null;
  const offerKnown=id=>offers.has(id)||publicOffers.has(id)||quoted&&transfer.quotes.some(q=>q.id===id);
  const identitySite=negotiation?.identity;
  requireWorld(identitySite===undefined||only(identitySite,['at','visibleWith','present','cost'])&&canAttend(subject,identitySite.at)&&
    records(identitySite.visibleWith)&&participants(identitySite.present)&&(identitySite.cost===undefined||nonnegative(identitySite.cost)));
  const independent=ids=>new Set(ids.map(id=>facts.get(id).source)).size;
  const refusals=index(world.refusals??[]);
  const negotiationPlace=identitySite?.at??entities.get(subject)?.at;
  const requiredActionIds=new Set([...offers.values(),...publicOffers.values()].flatMap(offer=>
    Array.isArray(offer.requiredActions)?offer.requiredActions.map(rule=>rule?.actionId):[]));
  if(guarded||requiredActionIds.size) requireWorld(fixedBinding?.contract==='system-exploration'&&
    fixedBinding.caseId===pack.id&&fixedBinding.configId===pack.configId&&fixedBinding.packVersion===pack.version);
  function validRequiredActions(offer) {
    const rules=offer.requiredActions;
    if(rules===undefined) return true;
    return Array.isArray(rules)&&rules.length>0&&new Set(rules.map(rule=>rule?.record)).size===rules.length&&rules.every(rule=>{
      if(!only(rule,['actionId','target','at','record'])) return false;
      const fact=facts.get(rule.record), origin=fieldwork?.origins.get(rule.actionId);
      return fact&&origin&&fact.source===rule.target&&derivedEvidenceSource(fact)===null&&origin.target===rule.target&&origin.at===rule.at&&
        origin.facts.includes(rule.record)&&(fact.kind==='fact'?offer.requires.includes(rule.record)&&['read','ask'].includes(origin.kind):
          fact.kind==='claim'&&rule.target===subject&&rule.at===negotiationPlace&&origin.kind==='ask'&&
            origin.requiresIdentity===true&&origin.requiresOpened===true);
    });
  }
  requireWorld(places.has(pack.start)&&(quoted?pack.settlement===transfer.at:places.get(pack.settlement)?.terminal===true)&&positive(pack.timeLimit)&&
    only(evaluation,['ordinary','optimal','parTime','timeWeight','best'])&&
    positive(evaluation.ordinary)&&positive(evaluation.optimal)&&evaluation.optimal>evaluation.ordinary&&
    nonnegative(evaluation.parTime)&&nonnegative(evaluation.timeWeight)&&
    (evaluation.best===undefined||only(evaluation.best,['basis',handoff?'facts':multipleBest?'offers':'offer','timeWeight'])&&
      evaluation.best.basis==='voluntary'&&nonnegative(evaluation.best.timeWeight??0)&&
      (handoff?sameJSON(evaluation.best.facts,[handoff.consent]):multipleBest?
        Array.isArray(evaluation.best.offers)&&evaluation.best.offers.length===offers.size&&
          new Set(evaluation.best.offers).size===offers.size&&evaluation.best.offers.every(offerKnown):
        offerKnown(evaluation.best.offer))));
  requireWorld(travellers.length===1&&(noCheck||records(identityProof)&&positive(world.identitySources)&&
    identityProof.every(id=>facts.get(id).identifies===subject)&&independent(identityProof)>=world.identitySources)&&
    sites.size===1&&sites.has(negotiationPlace)&&world.returnSites.length===1&&
    world.returnSites.every(site=>hasControl?
      only(site,['at','policy','requires'])&&site.policy==='voluntary-or-controlled'&&
        entities.get(subject).at===site.at&&(site.requires===undefined||records(site.requires)&&
          site.requires.every(id=>facts.get(id).kind==='fact'&&!facts.get(id).identifies&&
            fieldRule.topics.some(t=>t.records.includes(id)&&t.kind==='read'))):
      only(site,['at','policy'])&&site.policy==='voluntary')&&
    (negotiation.opening===undefined||facts.has(negotiation.opening))&&
    (negotiation.openingCost===undefined||positive(negotiation.openingCost))&&
    (handoff||quoted||offers.size>0||publicContact)&&[...offers.values()].every(o=>only(o,['id','requires','visibleWith','excludes','requiredActions','consent',
      ...(staged?['prevention']:[]),
      ...(relocationBasis?['basisAction',conditional?'undertaking':'present']:
        comparisonKind?[comparisonKind==='witness'?'witnessedCheck':'prevention']:
        continuity?['continuityCheck']:custody?['witnessedCustody',...(undertaking?['undertaking']:[])]:
        trial?['fieldTrial']:correction?['publicCorrection']:source?['summoningSource']:
        obligationOutcome?['obligation','obligationOutcome']:disclosure?['publicDisclosure',...(filed?['disclosureResolution']:[])]:
        releaseHandoff?['localHandoff','obligation']:localPassage?['passage']:undertaking?['undertaking']:localHandoff?['localHandoff']:obligations?['obligation']:
        channel?['channel']:transfer?['transfer']:relief?['relief']:procedures?['procedure']:carriedReturn||localPublication?['fieldEffect']:moving||allocation?['present']:[])])&&
      records(o.requires)&&o.requires.every(id=>facts.get(id).kind==='fact')&&records(o.visibleWith??[])&&
      records(o.excludes??[])&&validRequiredActions(o)&&(o.consent===undefined||facts.has(o.consent)))&&
    [...refusals.values()].every(r=>only(r,['id','target','at','requires','claim','afterIdentity','requiresOpened','excludes'])&&
      (legacy&&r.at===undefined||canAttend(r.target,r.at))&&facts.get(r.claim)?.kind==='claim'&&records(r.requires)&&records(r.excludes??[])&&
      [r.afterIdentity,r.requiresOpened].every(v=>v===undefined||typeof v==='boolean')));
  requireWorld([...places.values()].every(p=>only(p,['id','label','shortLabel','image','x','y','terminal','description','reportDescription','requires','requiresAny',
      ...(scenePassage?['descriptionVariants']:[])])&&
    (p.descriptionVariants===undefined||p.id===localPassage.at&&Array.isArray(p.descriptionVariants)&&
      p.descriptionVariants.length===1&&p.descriptionVariants.every(v=>only(v,['when','description'])&&
        sameJSON(v.when,{requires:[localPassage.resultFact]})&&isText(v.description)))&&
    isText(p.label)&&point(p.x)&&point(p.y)&&records(p.requires??[])&&records(p.requiresAny??[]))&&
    [...links.values()].every(link=>only(link,['id','from','to','u','v','cost','requiresVisit','requiresAny',...(namedExits?['hotspot']:[])])&&
      (!namedExits||only(link.hotspot,['id','label'])&&key(link.hotspot.id)&&isText(link.hotspot.label)&&
        !entities.has(link.hotspot.id)&&!links.has(link.hotspot.id))&&
      !entities.has(link.id)&&places.has(link.from)&&places.has(link.to)&&link.from!==link.to&&
      !places.get(link.from).terminal&&!places.get(link.to).terminal&&positive(link.cost)&&point(link.u)&&point(link.v)&&
      records(link.requiresAny??[])&&(link.requiresVisit===undefined||places.has(link.requiresVisit)))&&
    [...facts.values()].every(f=>only(f,['id','kind','label','text','source','sourceLabel','identifies',
      ...(quoted?['sections','role','derivedFrom','capabilities','limitationText']:[])])&&
      (f.sections===undefined||Array.isArray(f.sections)&&f.sections.every(section=>only(section,['label','text'])&&
        isText(section.label)&&isText(section.text)))&&
      (f.derivedFrom===undefined?f.role===undefined&&f.capabilities===undefined&&f.limitationText===undefined:
        quoted&&fieldRule.photos.some(p=>p.result===f.id)&&Array.isArray(f.capabilities)&&
          f.capabilities.every(isText)&&isText(f.limitationText))&&
      isText(f.label)&&isText(f.text)&&(entityEvidence?isText(f.source)&&/^[a-z][a-z0-9_-]*$/i.test(f.source):
        allocation||protectedReview||legacy||linked||moving||comparisons||channel||quoted||correction?key(f.source):entities.has(f.source))&&['fact','claim'].includes(f.kind)&&
      (f.identifies===undefined||f.kind==='fact'&&identityProof.includes(f.id)))&&
    [...entities.values()].every(e=>only(e,['id','label','confirmedLabel','kind','at','u','v','portraitKind','visualKind','reading','summoned',
      ...(entityRecords?['testimony','records']:[]),...(protectedReview||legacy||fieldSignature?['evidenceSource']:[]),
      ...(comparisons?['comparisons']:[]),...(transfer&&!quoted||entityComparisons?['checks']:[])])&&
      ['person','object'].includes(e.kind)&&places.has(e.at)&&!places.get(e.at).terminal&&isText(e.label)&&point(e.u)&&point(e.v)&&
      (e.summoned===undefined||person(e)&&typeof e.summoned==='boolean')&&
      (e.reading===undefined||!moving&&!service&&!resolution&&!entityEvidence&&(channel||key(e.reading.instanceId))&&records(e.reading.records)))&&
    [...items.values()].every(item=>only(item,['id','label','visual','origin','medium','uses','x','y','width','height','rotation','rotatable',
      ...(inventory?['itemId','source','story','useUnit','useLabel']:[])])&&
      isText(item.label)&&isText(item.visual)&&key(item.medium)&&
      (item.origin==='bureau'||inventory&&item.origin==='world'||inventory&&item.story===true&&item.origin===undefined)&&
      (item.uses===null||inventory&&positive(item.uses))&&
      (item.useUnit===undefined||item.uses!==null&&isText(item.useUnit))&&
      (item.useLabel===undefined||isText(item.useLabel)&&isText(item.useUnit)))&&
    (inventory||validPlacements(shapes,shapes)));
  // A medium-only reading can select one local, unlimited bureau tool.
  // Carried items from other fields never extend this set of targets.
  const readingTools=new Map();
  for(const {id,reading} of entities.values()) if(reading&&reading.instanceId===undefined) {
    const matches=world.inventory.filter(i=>i.medium===reading.medium);
    requireWorld(channel&&only(reading,['medium','records','requires','cost','once'])&&
      matches.length===1&&matches[0].uses===null&&matches[0].origin==='bureau'&&
      positive(reading.cost)&&reading.once===true&&records(reading.requires)&&
      reading.records.length===1&&reading.records.every(ref=>facts.get(ref).kind==='fact'&&
        !reading.requires.includes(ref)&&derivedEvidenceSource(facts.get(ref))===null&&
        (!facts.get(ref).identifies||id===subject)));
    readingTools.set(id,matches[0]);
  }
  const boundResults=boundReadings.flatMap(entity=>entity.reading.records);
  requireWorld(new Set(boundResults).size===boundResults.length&&boundReadings.every(({id,reading})=>{
    const item=items.get(reading.instanceId);
    readingTools.set(id,item);
    if(!only(reading,['instanceId','medium','records','requires','excludes','cost','once'])||
       !item||item.medium!==reading.medium||item.origin!=='bureau'||reading.once!==true||
       !positive(reading.cost)||!records(reading.requires)||!records(reading.excludes)) return false;
    // A finite tool may consume a charge without manufacturing evidence.
    if(!reading.records.length) return !!inventory&&positive(item.uses);
    const [record]=reading.records,fact=facts.get(record);
    return reading.records.length===1&&!reading.requires.includes(record)&&!reading.excludes.includes(record)&&
      fact.kind==='fact'&&derivedEvidenceSource(fact)===null&&fact.source===id&&
      (!fact.identifies||identityProof.includes(record)&&fact.identifies===subject);
  }));
  const {materialChecks:materialRules=[]}=negotiation;
  const topicResults=new Set(fieldRule.topics.flatMap(topic=>topic.records));
  const direct=new Set([...boundResults,...topicResults]);
  // The release or credential can be a comparison input. Its producer
  // and revision are checked by the obligation protocol.
  if(arrangement||initialAssociation) {
    const [{resultFact,arrangement:plan}]=obligations;
    direct.add(resultFact);
    if(plan?.evidence.mode==='issued-after-release') direct.add(plan.evidence.fact);
  }
  const agreementFacts=[negotiation.opening,...negotiation.offers.map(o=>o.consent)];
  requireWorld(Array.isArray(materialRules)&&materialRules.every(rule=>
    only(rule,['at','target','materials','requires','excludes','requiresOpened','resultFact','cost',
      ...(handoffPrevention?['prevention']:comparisonKind?[comparisonKind]:[])])&&
    rule.target===subject&&rule.at===negotiationPlace&&rule.requiresOpened===true&&positive(rule.cost)&&
    records(rule.materials)&&rule.materials.length>0&&independent(rule.materials)===rule.materials.length&&
    records(rule.requires)&&records(rule.excludes)&&!rule.requires.includes(rule.resultFact)&&
    rule.materials.every(id=>direct.has(id)&&facts.get(id).kind==='fact'&&!rule.requires.includes(id))&&
    !direct.has(rule.resultFact)&&!agreementFacts.includes(rule.resultFact)&&facts.get(rule.resultFact)?.kind==='fact'&&
    facts.get(rule.resultFact).source===subject&&!facts.get(rule.resultFact).identifies));
  const materialChecks=new Map(materialRules.map(rule=>[rule.resultFact,rule]));
  const needsComparisonBasis=comparisonKind||materialReview||handoffPrevention||arrangement||initialAssociation||accountability;
  const createProtocol=channel?createReturnChannel:quoted?createQuotedTransfer:resolution?createFieldResolution:service?createFieldService:
    obligationOutcome||accountability?createFieldArrangement:localHandoff||obligations?createFieldHandoff:
    pledged?createPledgedProperty:allocation?createAllocation:fieldRecords?createFieldRecords:trial?createFieldTrial:
    protectedReview?createProtectedReview:testimony?createSubjectTestimony:
    privateReview?createPrivateReview:protection?createWitnessProtection:
    linked?createLinkedSignatures:continuity||custody?createFieldContinuity:comparisonKind?createMaterialComparison:createFieldProtocol;
  const protocol=hasProtocol?createProtocol(world,{assert:requireWorld,only,key,positive,records,facts,entities,
    subject,at:negotiationPlace,offers,origins:fieldwork.origins,checks:materialChecks,independent,present,openedBySubject,
    comparisonRecords,refusals,places,links,sites,items,index,canAttend,text:isText,story,start:pack.start,
    pack,binding:fixedBinding,basisRevision:fieldwork.basisRevision}):null;
  if(returnProof) {
    // A reading, a refusal and a completed operation have distinct issuers.
    // Only the original readings can establish identity.
    const issued=[...fieldRule.topics.flatMap(t=>t.records),...world.refusals.map(r=>r.claim),...protocol.outputs];
    requireWorld(issued.length===facts.size&&new Set(issued).size===facts.size&&
      identityProof.every(id=>direct.has(id))&&sameJSON(identitySite,{at:entities.get(subject).at,visibleWith:[]}));
  }
  // These readers share the original order of live and replay choices.
  const choiceOrder=returnProof?
    ['move','focus','verify','return','negotiate','offer','sign','raise','read','ask','runTrial','redeemPledge',
      'restoreProperty','releaseTracking','checkContractRange','checkReturnSite','allocate','closeInquiry']:
    fieldSignature?
    ['move','focus','verify','return','negotiate','offer','sign','raise','read','ask','relocate','closeInquiry']:
    relocationBasis?
    ['move','focus','verify','return','compare','negotiate','offer','raise','read','ask','relocate','closeInquiry']:
    protectedReview||testimony?
    ['move','focus','verify','return','compare','negotiate','offer','raise','read','ask',
      'liftDetention','confirmEvacuation','confrontOrder','giveTestimony','closeInquiry']:
    trial||comparisonKind||materialReview?
    ['move','focus','verify','return','compare','negotiate','offer','raise','read','runTrial','recoverTrial','closeInquiry',
      'destroyReviewRecord','protectWitness']:
    protocol?.choiceOrder??Object.keys(verbs);
  // Outside a protocol, the only indirect proof is the subject's in-person
  // answer to a required comparison. Visibility is not proof.
  function comparisonAnswer(id) {
    const fact=facts.get(id);
    if(fact.source!==subject||fact.identifies||agreementFacts.includes(id)) return false;
    const producers=fieldRule.topics.filter(t=>t.records.includes(id));
    const [topic]=producers;
    const check=materialChecks.get(topic?.requires?.[0]);
    return producers.length===1&&topic.records.length===1&&topic.kind==='ask'&&
      topic.target===subject&&topic.at===negotiationPlace&&topic.requiresIdentity&&topic.requiresOpened&&
      topic.requires?.length===1&&check&&!check.materials.includes(id)&&!check.requires.includes(id);
  }
  if(materialChecks.size) requireWorld(materialChecks.size===materialRules.length&&
    !boundResults.some(id=>topicResults.has(id))&&
    materialRules.every(rule=>rule.requires.every(id=>direct.has(id)||materialChecks.has(id)||
      relocationBasis&&id===fieldwork.move.resultFact))&&
    (protocol||negotiation.offers.every(offer=>offer.requires.some(id=>materialChecks.has(id)||comparisonAnswer(id)))));
  const guardHistory=hasControl||guarded||fieldwork.guardedReads||fieldRule.topics.some(t=>t.requires?.some(id=>materialChecks.has(id)));
  const interactions=createFieldInteractions(pack.interactions,{assert:requireWorld,only,key,entities,places,facts,
    topics:fieldRule.topics,items:inventory??items,canAttend});
  // Public approaches have their own IDs and cannot issue facts, impersonate
  // an authored agreement or select an outcome by the hidden recipient.
  if(publicContact) requireWorld(publicOffers.size>0&&[...publicOffers.values()].every(o=>
    only(o,['id','label','resultLabel','requires','requiredActions','condition','present','excludes'])&&
    !offers.has(o.id)&&!['controlled','voluntary'].includes(o.id)&&isText(o.label)&&isText(o.resultLabel)&&
    records(o.requires)&&o.requires.every(id=>facts.get(id).kind==='fact')&&validRequiredActions(o)&&
    participants(o.present)&&records(o.excludes??[])&&o.excludes!==null&&
    (o.condition===undefined||interactions.validCondition(o.condition))));

  // Story nodes can select feedback but cannot issue commands or write facts.
  const nodes=story.nodes??[], endings=story.endings??[];
  const locations=story.locations??[], labels=story.choices??{};
  const notices=story.notices??[];
  const speakers=story.speakers??{};
  const validContext=value=>only(value,['at','facts','excludes','actors','verified','seen','opened','consented','flags','without',
      ...(quoted?['quote','hasQuote','paid','gathered','entered']:[])])&&
    (value.quote===undefined||offerKnown(value.quote))&&
    interactions.validFlags(value.flags??[])&&interactions.validFlags(value.without??[])&&
    !Object.values(value).includes(null)&&(value.at===undefined||places.has(value.at))&&records(value.facts??[])&&records(value.excludes??[])&&
    (value.actors===undefined||Array.isArray(value.actors)&&value.actors.every(id=>entities.has(id)))&&
    [value.verified,value.opened,value.consented,value.hasQuote,value.paid,value.gathered,value.entered]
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
  const outcomes=[...Object.values(eventTypes),'moved','focused','identified','used','opened','agreed','returned','refused','researched'];
  if(materialChecks.size) outcomes.push('compared');
  if(undertaking) outcomes.push('signed');
  if(entityRecords) outcomes.push('observed','talked');
  if(comparisons) outcomes.push('compared');
  if(handoff) outcomes.push('requested','reserved','received','acknowledged');
  if(procedures) outcomes.push('procedure-prepared','procedure-effective');
  if(carriedReturn&&!pledged) outcomes.push('carry-authorized');
  if(localPublication) outcomes.push('publication-stopped','publication-conflict-resolved');
  if(moving) outcomes.push('relocated');
  if(channel) outcomes.push('device-tested');
  if(quoted) outcomes.push('equipped','photographed','gathered','quoted','transferred');
  else if(transfer) outcomes.push('transferred','compared');
  if(verifiedRelief) outcomes.push('records-compared','scenario-tested');
  if(relief) outcomes.push('relief-dispatched','relief-on-post');
  if(localPassage) outcomes.push('passage-cleared');
  if(localPassage?.departure) outcomes.push('passage-departed');
  if(localPassage?.cooperation) outcomes.push('passage-cooperated');
  if(localHandoff&&!onsite&&!reviewed) outcomes.push('collaborator-ready');
  if(localHandoff) outcomes.push('local-handoff-completed');
  if(obligations) outcomes.push('obligation-released');
  if(correction) outcomes.push('public-record-reconciled','public-record-corrected');
  if(source) outcomes.push('source-protection-confirmed','summoning-source-cut','summoning-source-verified');
  if(pledged||allocation||disclosure||trial||continuity||custody||obligationOutcome||accountability||materialReview) outcomes.push(...protocol.events);
  const validWhen=when=>only(when,['event','target','outcome','basis','facts','acquired','offer','variant','before','state'])&&
    outcomes.includes(when.event)&&(when.target===undefined||entities.has(when.target)||when.event==='moved'&&links.has(when.target))&&
    records(when.facts??[])&&(when.variant===undefined||key(when.variant))&&
    [when.before,when.state].every(value=>value===undefined||validContext(value))&&
    (when.acquired===undefined||facts.has(when.acquired))&&
    (when.offer===undefined||offerKnown(when.offer)&&(quoted?['quoted','transferred','returned']:['agreed','returned']).includes(when.event))&&
    (when.outcome===undefined||key(when.outcome))&&(when.basis===undefined||
      ['voluntary','controlled'].includes(when.basis));
  const validNotices=list=>Array.isArray(list)&&list.every(n=>only(n,['when','text'])&&validWhen(n.when)&&isText(n.text));
  const receiptCopy=copy=>only(copy,['summary','steps'])&&isText(copy.summary)&&
    Array.isArray(copy.steps)&&copy.steps.every(isText);
  const exitIds=new Set(namedExits?world.links.map(link=>link.hotspot.id):[]);
  if(allocation||protectedReview||legacy||linked||channel||correction&&namedExits) requireWorld(exitIds.size===links.size);
  if(quoted) for(const l of links.values()) requireWorld(world.links.every(other=>
    other.from!==l.from||other.hotspot.id!==l.hotspot.id||
      sameJSON(l.hotspot,other.hotspot)&&l.u===other.u&&l.v===other.v));
  if(procedures) requireWorld(new Set(world.links.map(l=>l.from+':'+l.hotspot.id)).size===links.size);
  const validBackdrop=backdrop=>only(backdrop,['description','image','hotspots'])&&isText(backdrop.description)&&
    (backdrop.image===undefined||isText(backdrop.image))&&Array.isArray(backdrop.hotspots)&&backdrop.hotspots.every(point=>
      entities.has(point?.id)||links.has(point?.id)||exitIds.has(point?.id));
  const validChoice=row=>only(row,['label','detail','variants','evidenceRequired'])&&isText(row.label)&&
    (row.evidenceRequired===undefined||isText(row.evidenceRequired))&&
    (row.detail===undefined||isText(row.detail))&&(row.variants===undefined||Array.isArray(row.variants)&&row.variants.every(v=>
      only(v,['when','label','detail'])&&validContext(v.when)&&isText(v.label)&&(v.detail===undefined||isText(v.detail))));
  requireWorld(only(story,['intro','nodes','endings','notices','locations','choices','investigation','receipts','speakers','facts',
    ...(quoted?['trade']:handoff?['receipt']:procedures?['negotiation']:[])])&&(!handoff||receiptCopy(story.receipt))&&
    validNotices(notices)&&
    only(speakers,Object.keys(speakers))&&Object.entries(speakers).every(([id,speaker])=>key(id)&&
      only(speaker,['label','confirmedLabel','anchorId','role','mode'])&&isText(speaker.label)&&
      (speaker.confirmedLabel===undefined||isText(speaker.confirmedLabel)&&entities.has(id))&&['field','player'].includes(speaker.role)&&
      ['thought','speech'].includes(speaker.mode)&&(speaker.anchorId===undefined||entities.has(speaker.anchorId)))&&
    (story.receipts===undefined||only(story.receipts,[...offers.keys()])&&
      Object.values(story.receipts).every(receiptCopy))&&
    Array.isArray(locations)&&locations.every(row=>only(row,['at','facts','verified','fieldOnly','text','when'])&&
      places.has(row.at)&&records(row.facts??[])&&[row.verified,row.fieldOnly].every(value=>value===undefined||typeof value==='boolean')&&
      isText(row.text)&&(row.when===undefined||validContext(row.when)))&&
    only(labels,Object.keys(labels))&&Object.values(labels).every(validChoice)&&
    (story.facts===undefined||only(story.facts,[...facts.keys()])&&Object.values(story.facts).every(rows=>Array.isArray(rows)&&
      rows.every(row=>only(row,['when','text','sourceLabel'])&&validContext(row.when)&&isText(row.text)&&
        (row.sourceLabel===undefined||isText(row.sourceLabel)))))&&
    Array.isArray(nodes)&&nodes.every(n=>
    only(n,['when','lines','backdrop'])&&validWhen(n.when)&&(n.backdrop===undefined||validBackdrop(n.backdrop))&&
    Array.isArray(n.lines)&&n.lines.length&&
    n.lines.every(line=>only(line,['speaker','text','mode'])&&isText(line.text)&&
      (line.speaker===undefined||entities.has(line.speaker)||Object.hasOwn(speakers,line.speaker))&&
      (line.mode===undefined||['thought','speech'].includes(line.mode))))&&
    Array.isArray(endings)&&endings.every(r=>only(r,['when','result','label','speaker','quote','handoverSteps'])&&
      validWhen(r.when)&&r.when.event==='returned'&&isText(r.result)&&
      [r.label,r.speaker,r.quote].every(value=>value===undefined||isText(value))&&
      (r.handoverSteps===undefined||Array.isArray(r.handoverSteps)&&r.handoverSteps.every(isText))));

  if(entityEvidence) validateEntityEvidence(world,{assert:requireWorld,only,key,text:isText,records,facts,entities,
    subject,identityProof,story,places});
  if(quoted) requireWorld(evaluation.best&&transfer.quotes.every(q=>endings.some(e=>
    e.when.offer===q.id&&e.when.basis==='voluntary'&&e.when.target===subject)));
  if(resolution||entityEvidence||channel||fixedScene) {
    const agrees=handoff?[undefined]:[...offers.keys()];
    requireWorld(evaluation.best&&endings.length===agrees.length&&agrees.every(id=>endings.some(e=>
      sameJSON(e.when,{event:'returned',basis:'voluntary',target:subject,...(handoff?{}:{offer:id})}))));
  }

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

  function createV03Run(seed=0,entryHealth=null) {
    seed=Number.isFinite(seed)?seed>>>0:0;
    const initial=control?.initial(seed);
    if(roomCarry&&entryHealth!==null) {
      const dice=initial.control.encounter;
      requireWorld(positive(entryHealth)&&entryHealth<=dice.health);
      dice.health=entryHealth;
      initial.entryHealth=entryHealth;
    }
    return {caseId:pack.id,configId:pack.configId,version:pack.version,profile:pack.profile,
      seed,revision:0,phase:'explore',elapsed:0,position:pack.start,
      visited:[pack.start],selected:null,verified:null,evidence:[],people:{},passages:{},
      ...initial,
      ...protocol?.initial(),
      consentReceipt:null,...(world.fieldwork?{
        actorPositions:(protocol?.positions??(x=>x))(Object.fromEntries([...entities.values()].filter(person).map(e=>[e.id,e.at]))),
        firstEntrance:null}:{}),
      inventory:Object.fromEntries([...items].filter(([id,item])=>item.origin==='bureau'&&id!==fieldwork.gear?.item).map(([id,item])=>[id,item.uses])),history:[],report:null};
  }

  function identitySources(s,id) {
    return new Set(s.evidence.filter(ref=>identityProof.includes(ref))
      .map(ref=>facts.get(ref)).filter(f=>f.identifies===id).map(f=>f.source));
  }
  const negotiationStarted=s=>negotiation.opening===undefined?openedBySubject(s):s.evidence.includes(negotiation.opening);
  const localConditions=(s,rule)=>(rule.present??[]).every(id=>present(s,id))&&
    !(rule.excludes??[]).some(id=>s.evidence.includes(id));
  function consentActionBasis(s,offer) {
    const basis=[];
    for(const required of offer.requiredActions) {
      const origin=fieldwork.origins.get(required.actionId);
      const revision=1+s.history.findIndex(({id,args,event})=>id===required.actionId&&args.targetId===required.target&&
        event.type==='researched'&&event.target===required.target&&event.at===required.at&&
        event.variant===origin.variant&&event.facts?.includes(required.record));
      if(!revision||!s.evidence.includes(required.record)) return null;
      const isClaim=facts.get(required.record).kind==='claim';
      const openedRevision=isClaim&&required.target===subject?1+s.history.findIndex(subjectOpening):0;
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
  const materialsReady=(recorded,rule)=>rule.materials.every(id=>recorded.has(id))&&rule.requires.every(id=>recorded.has(id));
  // Fold receipts in acquisition order. A result in evidence alone cannot
  // authorize the next comparison, an offer, or a return.
  function comparisonRecords(s) {
    const recorded=new Set(),revisions=new Map();
    const moved=relocationBasis&&fieldwork.basisRevision(s);
    const basis=protocol?.comparisonInputs?.(s);
    let identified=false,opened=false;
    for(const [index,{id,args,event}] of s.history.entries()) {
      if(index+1===moved) recorded.add(fieldwork.move.resultFact);
      if(args?.targetId!==event.target) continue;
      if(event.type==='identified'&&event.target===subject&&id==='verify:'+subject&&event.outcome==='confirmed') {
        const proof=identityProof.filter(ref=>recorded.has(ref));
        identified=independent(proof)>=world.identitySources&&sameJSON(args.evidenceIds,proof);
        opened=identified&&negotiation.openingOnIdentity&&event.opened===true;
      }
      if(identified&&event.type==='opened'&&event.target===subject&&id==='negotiate:'+subject) opened=true;
      if(event.type==='compared') {
        const rule=materialChecks.get(event.variant);
        if(opened&&rule&&id==='compare:'+subject+':'+rule.resultFact&&event.target===subject&&event.at===rule.at&&
          sameJSON(args,{targetId:subject,materialIds:rule.materials})&&sameJSON(event.facts,[rule.resultFact])&&
          materialsReady(recorded,rule)&&s.evidence.includes(rule.resultFact)) {
          recorded.add(rule.resultFact);
          revisions.set(rule.resultFact,index+1);
        }
        continue;
      }
      for(const ref of event.facts??[]) {
        const source=facts.get(ref)?.source;
        if(source!==event.target||!s.evidence.includes(ref)) continue;
        const origin=fieldwork.origins.get(id),reading=entities.get(source)?.reading;
        if(basis&&(index+1===basis.releaseRevision||index+1===basis.evidenceRevision)) recorded.add(ref);
        if(event.type==='researched'&&origin?.target===source&&origin.variant===event.variant&&origin.facts.includes(ref))
          recorded.add(ref);
        if(event.type==='used'&&reading?.records.includes(ref)&&args.instanceId===reading.instanceId&&
          id==='use:'+source+':'+reading.instanceId&&Object.hasOwn(s.inventory,reading.instanceId)) recorded.add(ref);
      }
    }
    return {opened,recorded,revisions};
  }
  // A public conversation belongs to the person actually approached. It
  // never satisfies a topic's requiresOpened or issues an opening record.
  const contacted=(s,id)=>id===subject&&openedBySubject(s)||s.history.some(({event})=>
    event.target===id&&event.type==='contacted'&&event.at===s.position);
  const approachable=(s,id)=>control.eligible.has(id)&&present(s,id)&&s.position===negotiationPlace&&
    (s.verified??s.selected)===id&&s.people[id]!=='controlled'&&
    !s.history.some(({event})=>event.type==='refused'&&event.target===id);
  const offerReady=(s,offer,receipts)=>localConditions(s,offer)&&hasFacts(s,offer.requires)&&
    (!offer.condition||interactions.holds(s,offer.condition))&&
    (!offer.basisAction||fieldwork.basisRevision(s)>0)&&
    (!protocol||protocol.current(s,offer))&&
    (!receipts||offer.requires.every(id=>!materialChecks.has(id)||receipts.recorded.has(id)))&&
    (!offer.requiredActions||!!consentActionBasis(s,offer));
  function siteBlock(s) {
    if(!hasControl) return null;
    const site=sites.get(s.position);
    return site&&hasFacts(s,site.requires??[])?null:'当前地点或现场条件不允许送还。';
  }
  function returnBlock(s,entity) {
    if(hasControl) {
      if(s.elapsed>=pack.timeLimit||!present(s,entity.id)) return '当前无法现场送还。';
      if(!s.consentReceipt&&!control.receipt(s,entity.id)) return '须先取得本人同意或制伏此人。';
      const blocked=siteBlock(s);
      if(blocked||!s.consentReceipt) return blocked;
    }
    const receipt=s.consentReceipt, approach=publicOffers.get(receipt.offerId);
    const offer=approach??offers.get(receipt.offerId);
    const entry=s.history[receipt.revision-1],event=entry?.event;
    if(quoted) return sites.has(s.position)&&s.verified===subject&&receipt.consent&&receipt.recipientId===subject&&
      receipt.revision===s.revision&&receipt.elapsed===s.elapsed&&s.people[subject]==='consented'&&
      protocol.authorized(s,receipt,event)?null:'尚未取得有效的本人同意。';
    if(handoff) return sites.has(s.position)&&s.verified===subject&&receipt.consent&&receipt.recipientId===subject&&
      receipt.revision===s.revision&&receipt.elapsed===s.elapsed&&receipt.evidenceId===handoff.placement&&
      receipt.offerId==='acknowledge:'+subject&&entry?.id===receipt.offerId&&event.type==='acknowledged'&&
      event.target===subject&&hasFacts(s,[handoff.placement,handoff.consent])?null:'尚无本人核交后的送还依据。';
    const authorized=approach?approachable(s,entity.id)&&contacted(s,entity.id):s.verified===entity.id;
    if(!sites.has(s.position)||!authorized||!receipt.consent||receipt.recipientId!==entity.id||
      !offer||event?.type!=='agreed'||event.offer!==offer.id||event.target!==entity.id||
      (protocol&&!protocol.authorized(s,receipt,event))||
      ((hasControl||guarded||materialChecks.size)&&(receipt.revision!==s.revision||receipt.elapsed!==s.elapsed||s.people[subject]!=='consented'||
        entry.id!=='offer:'+subject+':'+offer.id||!sameJSON(entry.args,{targetId:subject,offerId:offer.id})||
        !offerReady(s,offer,materialChecks.size?comparisonRecords(s):null)))||
      (offer.basisAction&&!(receipt.basisRevision>0&&receipt.basisRevision<receipt.revision&&
        receipt.basisRevision===event.basisRevision&&receipt.basisRevision===fieldwork.basisRevision(s)))||
      (offer.requiredActions&&!actionBasedConsent(s,offer,receipt,event))) return '尚未取得有效的本人同意。';
    return null;
  }
  function sealed(s) {
    if(handoff||s.consentReceipt||s.phase!=='explore') return false;
    const claims=new Set(s.history.filter(r=>r.event.type==='refused').flatMap(r=>r.event.facts??[]));
    return claims.size>0&&[...offers.values()].every(o=>o.excludes?.some(id=>claims.has(id)&&s.evidence.includes(id)));
  }

  function candidates(s) {
    if(s.phase!=='explore') return [];
    const picks=[];
    function add(verb,target,{label,link,item,blocked,proof,offer,topic,completed=false,
      cost,variant,parameters,category,confirm,discovery,repeatable,interaction,procedure,procedureOption,visit=null,mustFinishBeforeLimit=false}={}) {
      const spec=verbs[verb], id=[verb,target,item?.id??offer?.id??topic?.id??variant,procedure?.id,procedureOption?.id].filter(Boolean).join(':');
      const args=link?{edgeId:link.id}:verb==='pickup'?{instanceId:item.id}:item?{targetId:target,instanceId:item.id}:{targetId:target};
      if(proof) args.evidenceIds=proof;
      if(offer) args.offerId=offer.id;
      if(topic) args.topicId=topic.id;
      if(verb==='sign') args.undertakingId=undertaking.id;
      if(verb==='clearPassage'||verb==='divertPassage'||verb==='beginPassage') args.passageId=localPassage.id;
      if(verb==='compare'&&!parameters&&!blocked) args.materialIds=[...materialChecks.get(variant).materials];
      if(parameters) Object.assign(args,parameters);
      const gate=(verb==='ask'||verb==='read')&&interactions.gates.get(variant);
      if(gate&&!interactions.holds(s,gate.visibleWhen)) return;
      if(gate&&!interactions.holds(s,gate.requires)) blocked??='须先核查相关材料。';
      if(!completed&&!blocked&&id===protocol?.review?.actionId&&!protocol.review.canReview(s))
        blocked=protocol.review.blocked??(comparisonKind?'须先核查相关材料。':'须先核实两份独立材料。');
      const tooLate=mustFinishBeforeLimit&&s.elapsed+cost>=pack.timeLimit;
      // A target-specific label or hint can disclose the answer before submission.
      const publicReturn=hasControl&&verb==='return'&&!s.consentReceipt;
      const publicOffer=publicOffers.has(offer?.id);
      const generic=publicReturn||publicOffer||publicContact&&!s.verified&&['focus','negotiate','attempt'].includes(verb)||
        Object.hasOwn(controlVerbs,verb)||verb==='verify'||verb==='compare'&&!parameters&&blocked;
      const copy=!generic&&Object.hasOwn(labels,id)?labels[id]:null;
      const presentation=copy?.variants?.find(row=>context(s,row.when))??copy;
      picks.push({verb,id,type:spec.type??'interact',target,args,offer,topic,variant,discovery,interaction,procedure,procedureOption,
        cost:completed?0:cost??link?.cost??spec.cost,
        label:verb==='verify'&&interactions.followUp(s,target)&&!blocked?'补交材料并复核身份':presentation?.label??label??spec.label,enabled:!blocked&&!completed&&!tooLate,
        ...(presentation?.detail||spec.detail?{detail:presentation?.detail??spec.detail}:{}),
        disabledReason:completed?{code:'alreadyDone',text:verb==='testDevice'?'该项检验已记录，可回顾。':procedure?'该项办理已记录。':'这段问话已记录，可回顾。'}:
          tooLate?{code:'insufficientTime',text:'剩余时间不足以完成这项操作。'}:
            blocked?{code:publicReturn?'returnBlocked':publicOffer?'publicOfferBlocked':'worldConditionRequired',text:offer||allocation||siteTrial||linked||escorted||materialReview||world.publicDisclosure?.method==='witnessed-statement'?
              presentation?.evidenceRequired??blocked:blocked}:null,
        entry:verb==='closeInquiry'?'case':link?'map':'hotspot',fieldChoice:{category:category??spec.category,
          order:choiceOrder.indexOf(verb),node:visit,repeatable:repeatable??false,publicBlocked:verb==='return'},
        ...(verb==='return'?{fieldReturn:true,requiresConfirmation:true}:{}),
        ...(confirm?{fieldConfirmation:true,requiresConfirmation:true}:{}),
        ...(spec.type==='use'?{itemId:item.id,toolName:item.label}:{}),
      });
    }
    if(control&&s.control.active) {
      control.candidates(s,s.control.active,add);
      return picks;
    }
    if(s.consentReceipt) {
      const recipient=entities.get(subject);
      if(present(s,recipient.id)) add('return',recipient.id,{blocked:returnBlock(s,recipient)});
      return picks;
    }
    if(sealed(s)) add('closeInquiry','case',{confirm:true});
    else if(interactions.unresolved(s)) add('closeInquiry','case',{confirm:true,label:'放弃本次调查'});
    for(const link of links.values()) if(link.from===s.position&&placeOpen(s,places.get(link.to))) {
      const blocked=link.requiresAny&&!link.requiresAny.some(id=>s.evidence.includes(id))||
        link.requiresVisit&&!s.visited.includes(link.requiresVisit);
      add('move',link.id,{link,label:'前往'+places.get(link.to).label,blocked:blocked?'尚缺可供通行的记录。':fieldwork.travelBlock(s,link)});
    }
    for(const entity of entities.values()) if(present(s,entity.id)) {
      const {id}=entity;
      const reading=entity.reading;
      const tool=readingTools.get(id);
      if(tool&&(s.inventory[tool.id]===null||s.inventory[tool.id]>0)&&s.position===entity.at&&
          !reading.excludes?.some(fact=>s.evidence.includes(fact))) {
        const completed=reading.records.length?hasFacts(s,reading.records):
          s.history.some(h=>h.event.type==='used'&&h.event.target===id&&h.args.instanceId===tool.id);
        add('use',id,{item:tool,label:'使用'+tool.label,cost:reading.cost,completed,mustFinishBeforeLimit:reading.instanceId!==undefined,
          blocked:hasFacts(s,reading.requires)?null:'尚缺工具检验的前置记录。'});
      }
      if(quoted) protocol.candidates(s,id,add);
      fieldwork?.candidates(s,id,add);
      if(entity.records) add('observe',id,{completed:hasFacts(s,entity.records)});
      if(entity.testimony) add('talk',id,{completed:hasFacts(s,entity.testimony)});
      if(handoff&&id===subject) compareAndIdentify(s,entity,add);
      if(!quoted) protocol?.candidates?.(s,id,add);
      for(const check of entity.checks??[]) if(check.showMissing||s.evidence.includes(check.material))
        add('compare',id,{variant:check.material,parameters:{materialId:check.material},category:'inspect',cost:1,
          completed:s.evidence.includes(check.result),blocked:s.evidence.includes(check.material)?null:'尚缺用于查验的材料。'});
      if(!person(entity)) {
        if(fieldwork.anchors.has(id)) refusalChoices(s,id,add);
        interactions.candidates(s,entity,add);
      }
      if(person(entity)) {
        if(control?.eligible.has(id)) {
          control.candidates(s,id,add);
          add('return',id,{blocked:returnBlock(s,entity),label:s.people[id]==='controlled'?'现场送还（已制伏）':undefined});
        }
        const hasPoint=()=>picks.some(p=>p.entry==='hotspot'&&p.target===id);
        if(handoff) continue;
        negotiationChoices(s,entity,add,hasPoint);
        if(!fixedService&&!entityEvidence&&(!(moving||escorted||resolution||verifiedRelief||materialReview)||hasPoint())&&
            !s.verified&&s.selected!==id) add('focus',id,{repeatable:true});
        interactions.candidates(s,entity,add,picks.find(p=>p.target===id&&p.verb==='verify'));
      }
    }
    return picks;
  }

  const hasFacts=(s,ids)=>ids.every(id=>s.evidence.includes(id));
  const placeOpen=(s,place)=>hasFacts(s,place.requires??[])&&(!place.requiresAny||place.requiresAny.some(id=>s.evidence.includes(id)));

  function compareAndIdentify(s,entity,add) {
    const {id}=entity;
    for(const pair of entity.comparisons??[]) add('compare',id,{variant:pair.material,category:'inspect',cost:1,
      parameters:{materialId:pair.material},completed:s.evidence.includes(pair.result),
      blocked:s.evidence.includes(pair.material)?null:'还缺用于当面核对的材料。'});
    if(s.verified||noCheck) return;
    const proof=identityProof.filter(ref=>s.evidence.includes(ref));
    const ready=independent(proof)>=world.identitySources;
    const cost=identitySite?.cost??verbs.verify.cost;
    const completed=s.history.some(({event})=>event.type==='identified'&&event.target===id);
    add('verify',id,{proof,completed,cost:ready&&interactions.followUp(s,id)?Math.max(0,cost-1):cost,
      blocked:ready?null:'尚缺独立的本人核对材料。'});
  }

  function refusalChoices(s,id,add) {
    for(const topic of refusals.values()) if(topic.target===id&&(topic.at===undefined||topic.at===s.position)&&
      (protocol?.canRefuse?protocol.canRefuse(s,topic):localConditions(s,topic))&&
      (!topic.afterIdentity||s.verified===id)&&(!topic.requiresOpened||openedBySubject(s))) {
      add('raise',id,{topic,completed:s.evidence.includes(topic.claim),
        blocked:hasFacts(s,topic.requires)?null:'尚缺提出此说法所需的材料。'});
    }
  }

  function negotiationChoices(s,entity,add,hasPoint) {
    const {id}=entity;
    refusalChoices(s,id,add);
    if(publicContact&&approachable(s,id)) {
      if(!contacted(s,id)) {
        if(!s.verified) add('negotiate',id,{cost:negotiation.openingCost,visit:'contact'});
      } else for(const offer of publicOffers.values()) if(localConditions(s,offer)) {
        const blocked=offerReady(s,offer)?siteBlock(s):'尚未满足这项交涉的现场条件。';
        add('offer',id,{offer,label:offer.label,blocked,confirm:true});
      }
    }
    if(s.position!==negotiationPlace||identitySite&&
      (!hasFacts(s,identitySite.visibleWith)||!localConditions(s,identitySite))) return;
    // Use public capabilities here. Only the reducer can confirm a match.
    const point=fixedService?id===subject:procedures?hasPoint()||!!entity.comparisons:
      !(moving||escorted)||hasPoint()||fieldwork.independent(s,id);
    if(point) compareAndIdentify(s,entity,add);
    if(quoted||s.verified!==id||id!==subject||publicContact&&s.people[id]==='controlled') return;
    if(!negotiationStarted(s)) {
      add('negotiate',id,{cost:negotiation.openingCost});
      return;
    }
    const receipts=materialChecks.size?comparisonRecords(s):null;
    protocol?.negotiationCandidates?.(s,add);
    if(receipts?.opened) for(const rule of materialChecks.values()) if(localConditions(s,rule)) {
      add('compare',id,{variant:rule.resultFact,cost:rule.cost,completed:s.evidence.includes(rule.resultFact),
        parameters:trial||relocationBasis||needsComparisonBasis?{materialIds:[...rule.materials]}:undefined,
        blocked:materialsReady(receipts.recorded,rule)&&(!needsComparisonBasis||protocol.ready(s))?
          null:'尚缺现场核对所需的材料或依据。'});
    }
    for(const offer of offers.values()) if(localConditions(s,offer)&&hasFacts(s,offer.visibleWith??offer.requires)) {
      const blocked=offerReady(s,offer,receipts)?siteBlock(s):'尚缺本人核阅所需的事实或有效签收。';
      add('offer',id,{offer,confirm:protocol?.confirmOffer,blocked});
    }
  }

  function storyMatches(s,event,when,before=s) {
    return when.event===event.type&&['target','outcome','basis','offer','variant'].every(key=>
      when[key]===undefined||when[key]===event[key])&&(when.facts??[]).every(id=>s.evidence.includes(id))&&
      (when.acquired===undefined||(event.facts??[]).includes(when.acquired))&&
      context(s,when.state)&&context(before,when.before);
  }

  function storyNode(s,event,before=s) {
    return nodes.find(node=>storyMatches(s,event,node.when,before));
  }

  const partialNotice='已核对现有材料，仍无法确认身份。可以继续调查并回访。';

  function reduce(s,choice) {
    const next={...s,revision:s.revision+1,elapsed:Math.min(pack.timeLimit,s.elapsed+choice.cost)};
    const {verb,target,args}=choice;
    if(next.elapsed>=pack.timeLimit) {
      next.phase='failed';
      if(hasControl&&s.control.active) next.control={...s.control,active:null};
      next.notice='行动时数已耗尽。';
      next.history=[...s.history,{id:choice.id,args:{...args},event:{type:'exhausted',target}}];
      return {state:next,message:next.notice};
    }
    const entity=entities.get(target);
    const event={type:'',target};
    let message;
    function learn(ids) {
      const acquired=ids.filter(id=>!next.evidence.includes(id));
      next.evidence=[...new Set([...next.evidence,...acquired])];
      event.facts=[...new Set(acquired)];
      return event.facts.length ? '已记入案卷：'+event.facts.map(id=>facts.get(id).label).join('、')+'。' : null;
    }
    switch(verb) {
      case 'engage':
      case 'roll':
        message=control.apply(s,next,event,verb);
        break;
      case 'move': {
        const link=links.get(target), {to}=link;
        event.type='moved';
        next.position=to;
        next.visited=[...new Set([...s.visited,to])];
        if(quoted) next.gathered=false;
        fieldwork.travel(s,next,link,event);
        protocol?.arrive?.(next,link,event);
        message='已到达'+places.get(to).label+'。';
        break;
      }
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
      case 'equip':
      case 'pickup': {
        const incoming=items.get(args.instanceId);
        next.inventory={...s.inventory,[incoming.id]:incoming.uses};
        event.type=verb==='equip'?'equipped':'pickedUp';
        message=verb==='equip'?'已领取现场装备。':'已收取'+incoming.label+'。';
        break;
      }
      case 'use':
        event.type='used';
        if(s.inventory[args.instanceId]!==null) next.inventory={...s.inventory,[args.instanceId]:s.inventory[args.instanceId]-1};
        message=learn(entity.reading.records)??'读数与已有记录相符。';
        break;
      case 'read':
      case 'ask':
      case 'photograph':
        event.type=verb==='photograph'?'photographed':'researched';
        if(choice.variant) event.variant=choice.variant;
        if(verb==='photograph') next.inventory={...s.inventory,[args.instanceId]:s.inventory[args.instanceId]-1};
        if(requiredActionIds.has(choice.id)||protocol?.originActions?.has(choice.id)) event.at=s.position;
        message=learn(choice.discovery)??'现场材料与已有记录相符。';
        if(choice.id===protocol?.review?.actionId) protocol.review.record(s,next,event);
        if(verb!=='photograph') interactions.apply(next,interactions.gates.get(choice.variant));
        break;
      case 'observe':
      case 'talk':
        event.type=verb==='observe'?'observed':'talked';
        message=learn(entity.records??entity.testimony);
        break;
      case 'relocate':
        message=fieldwork.relocate(next,event,learn);
        break;
      case 'request':
      case 'reserve':
      case 'receive':
      case 'acknowledge':
      case 'prepareProcedure':
      case 'completeProcedure':
      case 'authorizeCarry':
      case 'haltPublication':
      case 'resolvePublicationConflict':
      case 'reviewRecords':
      case 'testScenario':
      case 'dispatch':
      case 'takeover':
      case 'gather':
      case 'quote':
      case 'testDevice':
      case 'transfer':
      case 'sign':
      case 'beginPassage':
      case 'clearPassage':
      case 'divertPassage':
      case 'readyCollaborator':
      case 'completeHandoff':
      case 'issueCredential':
      case 'holdIssuer':
      case 'releaseObligation':
      case 'settleObligation':
      case 'reconcilePublicRecord':
      case 'publishPublicCorrection':
      case 'confirmSourceProtection':
      case 'cutSummoningSource':
      case 'verifySummoningSource':
      case 'issueDisclosurePermit':
      case 'signWitnessContract':
      case 'liftDetention':
      case 'confirmEvacuation':
      case 'confrontOrder':
      case 'giveTestimony':
      case 'destroyReviewRecord':
      case 'protectWitness':
      case 'preventAtSite':
      case 'preparePublicDisclosure':
      case 'publishDisclosure':
      case 'followPublicDisclosure':
      case 'fileDisclosureDossier':
      case 'publishDossier':
      case 'verifyDossierHearing':
      case 'redeemPledge':
      case 'restoreProperty':
      case 'allocate':
      case 'releaseTracking':
      case 'checkContractRange':
      case 'checkReturnSite':
      case 'runTrial':
      case 'recoverTrial':
      case 'testContinuity':
      case 'isolateFunction':
      case 'verifyContinuity':
      case 'witnessCustody':
      case 'sealCustody':
      case 'shareCustody':
        message=protocol.apply(s,next,event,learn,choice);
        break;
      case 'negotiate':
        if(publicContact&&!s.verified) {
          Object.assign(event,{type:'contacted',at:s.position});
          message='已当面询问意愿，尚未取得同意。';
          break;
        }
        event.type='opened';
        message=negotiation.opening===undefined?'已听取本人的条件。':learn([negotiation.opening]);
        break;
      case 'compare':
        event.type='compared';
        if(args.materialId) message=learn([(entity.comparisons??entity.checks).find(c=>c.material===args.materialId).result]);
        else {
          Object.assign(event,{variant:choice.variant,at:s.position});
          if(comparisonKind) protocol.apply(s,next,event);
          protocol?.confirm?.(s,next,event);
          message=learn([choice.variant]);
        }
        break;
      case 'offer':
        if(publicOffers.has(choice.offer.id)&&target!==subject) {
          Object.assign(event,{type:'refused',at:s.position});
          message='对方没有同意送还。';
          break;
        }
        event.type='agreed';
        event.offer=choice.offer.id;
        message=choice.offer.consent===undefined?'本人已接受方案并同意送还。':learn([choice.offer.consent]);
        next.people={...s.people,[target]:'consented'};
        next.consentReceipt={recipientId:target,consent:true,offerId:event.offer,elapsed:next.elapsed,revision:next.revision,
          ...(choice.offer.consent===undefined?{}:{evidenceId:choice.offer.consent})};
        protocol?.consent(s,next.consentReceipt,event,next);
        if(choice.offer.basisAction) {
          event.basisRevision=fieldwork.basisRevision(s);
          next.consentReceipt.basisRevision=event.basisRevision;
        }
        if(choice.offer.requiredActions) {
          const basis={at:s.position,actionBasis:consentActionBasis(s,choice.offer)};
          Object.assign(event,basis);
          Object.assign(next.consentReceipt,basis);
        }
        break;
      case 'raise':
        event.type='refused';
        message=learn([choice.topic.claim]);
        protocol?.refuse?.(s,next,choice.topic,event);
        break;
      case 'return': {
        event.type='returned';
        event.basis=s.consentReceipt?'voluntary':'controlled';
        if(hasControl) event.basisRevision=(s.consentReceipt??control.receipt(s,target)).revision;
        if(!handoff&&s.consentReceipt) event.offer=s.consentReceipt.offerId;
        protocol?.depart?.(s,next,event);
        const approach=publicOffers.get(event.offer);
        const ending=approach?{label:approach.resultLabel,result:'本人当面同意，已在现场执行送还。'}:
          endings.find(r=>storyMatches(s,event,r.when));
        const ordinary=evaluation.ordinary+(evaluation.parTime-next.elapsed)*evaluation.timeWeight;
        const best=evaluation.best;
        const optimal=best?.basis===event.basis&&(handoff?hasFacts(s,best.facts):
          multipleBest?best.offers.includes(event.offer):best.offer===event.offer);
        const score=optimal?evaluation.optimal+(evaluation.parTime-next.elapsed)*(best.timeWeight??0):
          Math.max(0,Math.min(evaluation.optimal-1,ordinary));
        next.report={score,...(handoff?{}:{endingId:event.offer??event.basis}),
          ...(procedures?{breakdown:{configId:pack.configId,baseTier:optimal?'optimal':'other',
            baseScore:optimal?evaluation.optimal:evaluation.ordinary,elapsed:next.elapsed,parTime:evaluation.parTime,
            timeAdjustment:(evaluation.parTime-next.elapsed)*(optimal?(best.timeWeight??0):evaluation.timeWeight),total:score}}:{}),
          endingLabel:ending?.label??(event.basis==='voluntary'?'本人同意后送还':'受控送还'),
          outcome:{result:ending?.result??'已在现场执行送还。',
            ...(ending?.speaker?{speaker:ending.speaker}:{}),...(ending?.quote?{quote:ending.quote}:{})},
          ...(ending?.handoverSteps?{handoverSteps:[...ending.handoverSteps]}:{}),
          ...protocol?.report?.(s),
          returnAuthorization:{target,kind:event.basis,consent:event.basis==='voluntary',
            ...(hasControl?{basisRevision:event.basisRevision}:{})}};
        next.phase='complete';
        next.position=pack.settlement;
        message='已执行现场送还。';
        break;
      }
    }
    next.history=[...s.history,{id:choice.id,args:{...args},event}];
    // Resolve feedback with both states while they are available. Replay
    // reconstructs the same result without exposing the guard to the view.
    next.notice=notices.find(n=>storyMatches(next,event,n.when,s))?.text??message;
    return {state:next,message:next.notice};
  }

  function locationText(s,backdrop=false) {
    const variant=locations.find(row=>row.at===s.position&&(!backdrop||!row.fieldOnly)&&
      (row.verified===undefined||row.verified===!!s.verified)&&(row.facts??[]).every(id=>s.evidence.includes(id))&&context(s,row.when));
    return variant?.text??places.get(s.position).description;
  }

  const entityLabel=(s,entity)=>{
    const label=fieldwork.layout(entity.id,s.position)?.label??entity.label;
    return s.verified===entity.id?entity.confirmedLabel??label:label;
  };
  const boxItem=(item,uses)=>({instanceId:item.id,itemId:item.visual,name:item.label,label:item.label,
    x:item.x,y:item.y,width:item.width??1,height:item.height??1,usesLeft:uses,maxUses:item.uses,
    rotation:item.rotation??0,rotatable:item.rotatable??false,origin:item.origin,
    ...(item.useUnit?{useUnit:item.useUnit,useLabel:item.useLabel}:{})});

  // Only object reads can require people at the same site. Reserve space
  // from static anchors so losing a person's actions won't move the read point.
  const readPointV=new Map();
  const clearance=.25; // Clears both sprites and labels in scene-gl's normalized scene.
  for(const {target,present:actors} of fieldRule.topics) {
    if(moving||!actors||readPointV.has(target)) continue;
    const {at,u,v}=entities.get(target);
    if(!actors.some(id=>entities.get(id).u===u&&entities.get(id).v===v)) continue;
    const nearby=[...world.entities,...world.links].filter(p=>(p.at??p.from)===at&&Math.abs(p.u-u)<clearance)
      .map(p=>readPointV.get(p.id)??p.v);
    const row=[v-clearance,v+clearance].find(y=>y>=.2&&y<=.85&&
      nearby.every(other=>y<=other-clearance||y>=other+clearance));
    if(row!==undefined) readPointV.set(target,row);
  }

  function v03View(s,choices=candidates(s)) {
    // A rejected protocol prefix cannot supply identity, story or receipt data.
    if(choices===null) return v03View(createV03Run(),[]);
    const visible=s.phase==='complete' ? new Set([pack.settlement]) :
      new Set([...s.visited,...[...links.values()].filter(link=>s.visited.includes(link.from)&&placeOpen(s,places.get(link.to)))
        .map(link=>link.to)]);
    const local=[...entities.values()].filter(entity=>present(s,entity.id));
    const localLinks=[...links.values()].filter(link=>link.from===s.position&&placeOpen(s,places.get(link.to)));
    const appearance=(entity,label)=>({id:entity.id,label,kind:entity.visualKind??entity.portraitKind??(person(entity)?'person':'object'),
      ...(entity.portraitKind?{portraitKind:entity.portraitKind}:{}),
      ...(person(entity)||fieldwork.anchors.has(entity.id)?{dialogue:true}:{}),
      u:entity.u,v:readPointV.get(entity.id)??entity.v,mode:'visible'});
    const exits=new Map();
    for(const link of localLinks) {
      const {id,label}=link.hotspot??{id:link.id,label:places.get(link.to).label};
      if(!exits.has(id)) exits.set(id,{...appearance({...link,id},label),kind:'exit',actions:[]});
      const choice=choices.find(choice=>choice.target===link.id);
      if(choice) exits.get(id).actions.push(choice.id);
    }
    const hotspots=[
      ...local.map(entity=>({...appearance({...entity,...fieldwork.layout(entity.id,s.position)},entityLabel(s,entity)),
        actions:choices.filter(choice=>choice.entry==='hotspot'&&choice.target===entity.id).map(choice=>choice.id)})),
      ...exits.values(),
    ].filter(point=>fixedService&&!quoted||handoff||entityEvidence||point.actions.length>0);
    const evidence=s.evidence.map(id=>{
      const {identifies,...fact}=facts.get(id);
      const variant=story.facts?.[id]?.find(row=>context(s,row.when));
      return {...fact,...(variant?{text:variant.text,...(variant.sourceLabel?{sourceLabel:variant.sourceLabel}:{})}:{}),
        ...protocol?.evidence?.(s,id),capabilities:identifies?['identity']:[]};
    });
    const current=places.get(s.position);
    return {contractVersion:'0.4',caseId:s.caseId,configId:s.configId,profile:s.profile,title:pack.title,
      publicTitle:pack.publicTitle??pack.title,phase:s.phase,position:s.position,elapsed:s.elapsed,revision:s.revision,
      timeLimit:pack.timeLimit,description:(!procedures&&s.report?s.report.outcome.result:locationText(s)),
      image:current.image,notice:s.notice,
      intro:story.intro,region:{id:pack.regionId,nodes:pack.nodes.filter(n=>visible.has(n.id))
        .map(({descriptionVariants,...n})=>({...n,visited:s.visited.includes(n.id)||n.id===s.position,
          ...(descriptionVariants&&hasFacts(s,descriptionVariants[0].when.requires)?{descriptionVariants}:{})})),
      edges:[...links.values()].filter(link=>visible.has(link.from)&&visible.has(link.to))
        .map(({id,from,to,cost})=>({id,from,to,cost}))},
      ...(s.selected&&!s.verified?{focused:{id:s.selected,label:entityLabel(s,entities.get(s.selected))}}:{}),
      ...(sealed(s)?{blockedResolution:hasControl?'自愿方案已被拒绝，仍可尝试制伏。':'所有可用方案均已被拒绝。可以回顾记录或结束本案调查。'}:{}),
      hotspots,actions:choices.map(({verb,offer,topic,discovery,variant,interaction,procedure,procedureOption,...choice})=>choice),
      box:{width:3,height:3,items:[...items.values()].filter(item=>Object.hasOwn(s.inventory,item.id))
        .map(item=>boxItem(item,s.inventory[item.id]))},
      evidence,identity:{confirmed:!!s.verified,suspectId:s.verified,
        verifiedSources:s.verified?[...identitySources(s,s.verified??subject)]:[]},
      investigation:projectInvestigation({...s,confirmed:!!s.verified},evidence,investigation.conditions?{
        ...investigation,investigationConditions:()=>investigation.conditions.filter(row=>context(s,row.when)).map(row=>row.key),
      }:investigation),
      ...(moving||escorted?{sceneActors:fieldRule.actors.filter(a=>present(s,a.id)).map(({id})=>({id,holds:[]}))}:{}),
      ...protocol?.view(s,choices),
      consentReceipt:s.consentReceipt?{...structuredClone(handoff?story.receipt:story.receipts?.[s.consentReceipt.offerId]),...s.consentReceipt}:null,
      resultOnly:true,report:s.report?structuredClone(s.report):null};
  }

  function sceneFor(before,after,choice) {
    if(after.phase==='failed') return null;
    const event=after.history.at(-1).event;
    const node=storyNode(after,event,before);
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
          speakerId:speaker?.id??'investigator',speakerLabel:speaker?(entityLabel(before,speaker)):'调查员',
          ...(speaker&&atPlace(before,speaker.id)?{anchorId:speaker.id}:{}),text:line.text};
      })};
    const includeThoughts=choice.verb==='compare'?!choice.args.materialId:choice.verb==='sign'?!custody&&!fieldSignature&&!pledged:
      ['testDevice','relocate','clearPassage','divertPassage','releaseObligation','settleObligation','issueCredential'].includes(choice.verb)||Boolean(choice.topic?.requiresOpened);
    return associateEvidenceDialogue(scene,event.facts??[],undefined,{includeThoughts});
  }

  // Keep the private match out of projected choices, even after victory.
  const wrongReturn=choice=>choice.verb==='return'&&choice.target!==subject;
  function dispatch(s,command,recordField,choices=candidates(s)) {
    const reject=(code,text)=>({ok:false,state:s,view:v03View(s,choices),reason:{code,text}});
    if(choices===null) return reject('unavailable','现场记录无效。');
    if(command?.revision!==s.revision) return reject('staleRevision','请刷新当前操作。');
    const choice=choices.find(a=>command.actionId===a.id);
    const move=fieldwork.move;
    if(!choice&&move&&s.phase==='explore'&&command.type==='interact'&&move.at===s.position&&
      command.actionId===['relocate',move.target,move.id].join(':')&&s.evidence.includes(move.resultFact)&&
      sameJSON(command.args,{targetId:move.target,relocationId:move.id})) return reject('alreadyDone','这次人员转移已记录。');
    if(!choice||choice.type!==command.type||!sameJSON(choice.args,command.args)) return reject('unavailable','现场没有这项可用操作。');
    if(!choice.enabled) return reject(choice.disabledReason.code,choice.disabledReason.text);
    if(wrongReturn(choice)) return reject('wrongRecipient','此人不是本案的送还对象。可以继续调查或选择其他人。');
    const result=reduce(s,choice);
    const scene=sceneFor(s,result.state,choice);
    const entity=entities.get(choice.target);
    return {...result,ok:true,view:v03View(result.state),...(scene?{scene}:{}),
      ...(recordField&&entity&&result.state.phase!=='failed'?
        {fieldRecord:{key:fieldChoiceKey(choice),revision:result.state.revision,
          action:{id:choice.id,label:choice.label,fieldChoice:choice.fieldChoice},
          position:s.position,positionLabel:places.get(s.position).label,targetId:entity.id,
          targetLabel:entityLabel(s,entity),
          scene,feedback:scene?[]:[result.message],acquired:result.state.history.at(-1).event.facts??[]}}:{})};
  }

  // Each person can receive at most one zero-cost verification. Every
  // zero-cost engagement except a pending one has at least one paid roll.
  const maxChecks=[...entities.values()].filter(person).length;
  function replay(raw,revision,live=false) {
    const checked=typeof raw==='string'?parseSnapshot(raw):{ok:true,value:raw};
    if(!checked.ok) return null;
    const input=checked.value;
    if(input?.version!==pack.version||input?.configId!==pack.configId||
      !nonnegative(input.seed)||!Array.isArray(input.history)||input.history.length>pack.timeLimit*(hasControl?2:1)+maxChecks+Number(!!fieldwork.gear)) return null;
    // The outer room ledger proves the arrival balance. Only live checks
    // inside that room can use it, never the standalone save reader.
    let state=createV03Run(input.seed,live&&roomCarry?input.entryHealth:null), scene=null;
    // The room owns entry supplies. Undo only this field's successful uses
    // to recover a carried tool's starting balance. Replay checks every use
    // below and must still earn all local pickups.
    if(live&&inventory) for(const [id,uses] of Object.entries(input.inventory)) {
      const item=items.get(id);
      if(id===carriedReturn?.instanceId) return null;
      if(!item) state.inventory[id]=uses;
      else if(item.origin==='bureau'&&item.uses!==null) {
        // Local equipment must be earned again by replay. Only an instance
        // carried into this field can have a non-full starting balance.
        if(fieldwork.gear?.item===id&&input.history.some(h=>h?.event?.type==='equipped')) continue;
        const spent=input.history.filter(h=>['used','photographed'].includes(h?.event?.type)&&h.args?.instanceId===id).length;
        if(!nonnegative(uses)||uses+spent>item.uses) return null;
        state.inventory[id]=uses+spent;
      }
    }
    const fieldHistory=revision==='field'?createFieldHistory():null;
    for(const entry of input.history) {
      const option=candidates(state).find(a=>a.id===entry?.id);
      if(!option) return null;
      if(live) {
        if(!option.enabled||wrongReturn(option)||!sameJSON(option.args,entry.args)) return null;
        state=reduce(state,option).state;
        continue;
      }
      const result=dispatch(state,{revision:state.revision,actionId:entry.id,args:entry.args,type:option.type},
        !!fieldHistory);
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

  // Validate caller-supplied prefixes at the public boundary only. Replay
  // generates its own states, so each gate sees exactly the earlier receipts.
  function liveChoices(s) {
    if(guardHistory&&!replay(s,undefined,true)) return guarded||hasControl?null:[];
    return candidates(s);
  }
  return {createV03Run,v03View:s=>v03View(s,liveChoices(s)),
    v03Dispatch:(s,command,{recordField=false}={})=>dispatch(s,command,recordField,liveChoices(s)),
    loadV03Save:raw=>replay(raw)?.state??null,
    review:(s,revision)=>replay(s,revision)?.scene??null,
    reviewField:s=>replay(s,'field')?.fieldHistory??createFieldHistory()};
}
